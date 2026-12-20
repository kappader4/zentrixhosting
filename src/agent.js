/**
 * Game agent: looks after one game server and its files, as a Linux user that can see nothing else.
 * The panel talks to it over a private socket (see src/games.js). Mods run as the same user, so the
 * panel must never trust what comes from here, and nothing secret may be sent here.
 */
import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { link } from './link.js';
import { db, DIRS } from './store.js';
import { HttpError, safeJoin, readProps, writeProps, sleep } from './util.js';
import * as proc from './game/process.js';
import * as installs from './game/installs.js';
import * as mods from './game/mods.js';

const TAR = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
let s = null, spec = {}, panel = null;

/* ---------- talking back to the panel ---------- */
const META = ['mc', 'loader', 'java', 'launch', 'pack', 'mods', 'blocked', 'installError'];
const meta = () => s && Object.fromEntries(META.map(k => [k, s[k]]));
const emit = m => { if (panel && panel.writableLength < 16e6) panel.write(JSON.stringify(m) + '\n'); };
link.emit = m => emit(m.t === 'meta' ? { t: 'meta', meta: meta() } : m);
const asks = new Map();
let askId = 0;
link.ask = (kind, value) => new Promise((ok, no) => {
  if (!panel) return no(new Error('The panel is not connected'));
  const id = ++askId;
  asks.set(id, { ok, no });
  emit({ t: 'ask', id, kind, value });
});
for (const t of ['log', 'status', 'install', 'stats']) proc.bus.on(t, e => emit({ ...e, t, id: undefined }));
proc.bus.on('players', () => emit({ t: 'players', players: [...proc.rt(s.id).players] }));

const app = express();
const json = express.json({ limit: '8mb' });
app.use((req, res, next) => ['/write', '/import', '/restore'].includes(req.path) ? next() : json(req, res, next));
app.use((req, res, next) => { req.body ??= {}; next(); });
const ok = res => res.json({ ok: true });

app.get('/events', (req, res) => {
  panel?.end();
  for (const a of asks.values()) a.no(new Error('The panel restarted'));
  asks.clear();
  panel = res;
  res.on('close', () => { if (panel === res) panel = null; });
  const r = s && proc.rt(s.id);
  res.write(JSON.stringify({ t: 'hello', meta: meta(), ...(r && { status: r.status, log: r.log.slice(-600), players: [...r.players], startedAt: r.startedAt, install: r.install }) }) + '\n');
});
app.post('/answer', (req, res) => {
  const a = asks.get(req.body.id);
  asks.delete(req.body.id);
  if (req.body.error) a?.no(new HttpError(400, req.body.error)); else a?.ok(req.body.value);
  ok(res);
});
app.put('/server', (req, res) => {
  const { curseforge, ...next } = req.body;
  link.curseforge = curseforge;
  if (!s) { s = structuredClone(next); db.data.servers = [s]; fs.mkdirSync(proc.serverDir(s.id), { recursive: true }); }
  // Take only what the panel changed. The rest may have moved on here since the panel last looked.
  else for (const [k, v] of Object.entries(next)) if (JSON.stringify(v) !== JSON.stringify(spec[k])) s[k] = v;
  spec = structuredClone(next);
  ok(res);
});
app.use((req, res, next) => s ? next() : next(new HttpError(409, 'No server here yet')));

/* ---------- power and console ---------- */
app.post('/start', async (req, res) => { await proc.start(s); ok(res); });
app.post('/stop', async (req, res) => { await proc.stop(s); ok(res); });
app.post('/restart', async (req, res) => { await proc.restart(s); ok(res); });
app.post('/kill', (req, res) => { proc.kill(s); ok(res); });
app.post('/command', (req, res) => { proc.command(s, req.body.command); ok(res); });
app.post('/log', (req, res) => { proc.panelLog(s.id, String(req.body.text)); ok(res); });

/* ---------- install ---------- */
app.post('/install', (req, res) => { installs.install(s, req.body).catch(() => {}); ok(res); });
app.put('/import', async (req, res) => {
  await pipeline(req, fs.createWriteStream(path.join(DIRS.tmp, `${s.id}-import.zip`)));
  installs.install(s, { autostart: req.query.autostart === '1' }).catch(() => {});
  ok(res);
});
app.post('/reinstall', async (req, res) => {
  await proc.stop(s);
  await installs.cleanForReinstall(s);
  installs.install(s).catch(() => {});
  ok(res);
});

/* ---------- files ---------- */
const root = () => proc.serverDir(s.id);
const props = () => path.join(root(), 'server.properties');
app.get('/disk', (req, res) => res.json({ disk: proc.diskUsage(s.id) }));
app.get('/properties', (req, res) => res.json(readProps(props())));
app.put('/properties', (req, res) => { writeProps(props(), req.body); ok(res); });
app.get('/files', async (req, res) => {
  const dir = safeJoin(root(), req.query.path);
  const items = await fsp.readdir(dir, { withFileTypes: true }).catch(() => { throw new HttpError(404, 'Folder not found'); });
  const out = await Promise.all(items.map(async e => {
    const st = await fsp.stat(path.join(dir, e.name)).catch(() => null);
    return { name: e.name, dir: e.isDirectory(), size: st?.size || 0, mtime: st?.mtimeMs || 0 };
  }));
  res.json(out.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name)));
});
async function plainFile(p) {
  const f = safeJoin(root(), p);
  const st = await fsp.stat(f).catch(() => { throw new HttpError(404, 'File not found'); });
  if (!st.isFile()) throw new HttpError(400, 'That is not a file');
  return { f, size: st.size };
}
app.get('/read', async (req, res) => {
  const { f, size } = await plainFile(req.query.path);
  if (size > 2 * 1024 * 1024) return res.json({ binary: true, size });
  const buf = await fsp.readFile(f);
  if (buf.subarray(0, 8000).includes(0)) return res.json({ binary: true, size });
  res.json({ text: buf.toString('utf8'), size });
});
app.get('/download', async (req, res) => { const { f } = await plainFile(req.query.path); await pipeline(fs.createReadStream(f), res); });
app.put('/write', async (req, res) => {
  const f = safeJoin(root(), req.query.path);
  if (f === root()) throw new HttpError(400, 'Give a file name');
  await fsp.mkdir(path.dirname(f), { recursive: true });
  await pipeline(req, fs.createWriteStream(f));
  ok(res);
});
app.post('/mkdir', async (req, res) => { await fsp.mkdir(safeJoin(root(), req.body.path), { recursive: true }); ok(res); });
app.post('/delete', async (req, res) => {
  const f = safeJoin(root(), req.body.path);
  if (f === root()) throw new HttpError(400, 'Cannot delete the server folder');
  await fsp.rm(f, { recursive: true, force: true });
  ok(res);
});
app.post('/rename', async (req, res) => { await fsp.rename(safeJoin(root(), req.body.from), safeJoin(root(), req.body.to)); ok(res); });

/* ---------- mods and players ---------- */
app.get('/mods', async (req, res) => res.json({ folder: mods.addonDir(s), mods: await mods.list(s), blocked: s.blocked || [] }));
app.post('/mods/install', async (req, res) => res.json({ installed: await mods.install(s, req.body.platform, req.body.projectId, req.body.fileId) }));
app.post('/mods/toggle', async (req, res) => res.json({ file: await mods.toggle(s, req.body.file) }));
app.post('/mods/delete', async (req, res) => { await mods.remove(s, req.body.file); ok(res); });
app.post('/mods/check', async (req, res) => res.json(await mods.checkUpdates(s)));
app.post('/mods/update', async (req, res) => res.json({ installed: await mods.update(s, req.body.file, req.body.platform, req.body.id) }));
const readList = f => { try { return JSON.parse(fs.readFileSync(path.join(root(), f), 'utf8')).map(x => x.name).filter(Boolean); } catch { return []; } };
app.get('/players', (req, res) => {
  const p = readProps(props());
  res.json({ online: [...proc.rt(s.id).players], max: +(p['max-players'] || 20), whitelistOn: p['white-list'] === 'true', whitelist: readList('whitelist.json'), ops: readList('ops.json'), banned: readList('banned-players.json'), running: proc.isRunning(s) });
});

/* ---------- backups: the panel keeps them, out of reach from here ---------- */
const exited = p => new Promise((ok2, no) => { p.on('close', ok2); p.on('error', no); });
app.get('/backup', async (req, res) => {
  const live = proc.isRunning(s);
  try {
    if (live) { proc.command(s, 'save-off'); proc.command(s, 'save-all'); await sleep(5000); }
    const ex = ['--exclude=./.zentrix', '--exclude=./logs', '--exclude=./crash-reports'];
    if (s.backup?.includeMods === false) ex.push('--exclude=./mods', '--exclude=./libraries');
    const p = spawn(TAR, ['-czf', '-', ...ex, '-C', root(), '.'], { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    const exit = exited(p);
    res.on('close', () => p.kill());
    await pipeline(p.stdout, res, { end: false });
    // tar exits 1 when files changed while reading; the archive is still usable
    if (await exit > 1) res.destroy(); else res.end();
  } finally { if (live && proc.isRunning(s)) proc.command(s, 'save-on'); }
});
app.put('/restore', async (req, res) => {
  if (proc.isRunning(s)) throw new HttpError(409, 'Stop the server first');
  for (const n of await fsp.readdir(root())) if (n !== '.zentrix') await fsp.rm(path.join(root(), n), { recursive: true, force: true });
  const p = spawn(TAR, ['-xzf', '-', '-C', root()], { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true });
  const exit = exited(p);
  await pipeline(req, p.stdin).catch(() => {});
  if (await exit !== 0) throw new Error('The backup could not be unpacked');
  ok(res);
});

app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  if (res.headersSent) return res.destroy();
  res.status(err.status || 500).json({ error: err.message || 'Something went wrong' });
});

/* ---------- start and stop ---------- */
const server = http.createServer(app);
server.requestTimeout = 0; // big uploads and backups take as long as they take
server.listen(process.env.LISTEN_FDS ? { fd: 3 } : process.env.ZENTRIX_AGENT_SOCKET);
let quitting = false;
async function quit() {
  if (quitting) return;
  quitting = true;
  if (s) await Promise.race([proc.stop(s), sleep(120000)]);
  process.exit(0);
}
process.on('SIGTERM', quit);
process.on('SIGINT', quit);
// Without systemd the panel starts us, and we go when it goes.
if (process.send) process.on('disconnect', quit);
