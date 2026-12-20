import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';

import { db, DIRS, persist, persistNow, logActivity, newToken } from './store.js';
import { HttpError, safeJoin, readProps, writeProps, VERSION } from './util.js';
import * as auth from './auth.js';
import * as srv from './servers.js';
import * as installs from './installs.js';
import * as mods from './mods.js';
import * as backups from './backups.js';
import * as sched from './scheduler.js';
import * as mr from './modrinth.js';
import * as cf from './curseforge.js';
import * as loaders from './loaders.js';
import * as system from './system.js';
import { JAVA_VERSIONS } from './java.js';
import { validWebhook } from './notify.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const PORT = +(process.env.ZENTRIX_PORT || 8080);
const HOST = process.env.ZENTRIX_HOST || '0.0.0.0';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use((req, res, next) => {
  res.set({ 'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  next();
});
app.use(express.static(path.join(ROOT, 'public'), { index: false }));
app.use('/api', express.json({ limit: '1mb' }));

/* ---------- auth middleware ---------- */
const COOKIE = 'zx_session';
app.use('/api', (req, res, next) => {
  req.user = auth.userFromToken(auth.parseCookies(req.headers.cookie)[COOKIE]);
  if (req.user) req.user.lastSeen = Date.now();
  // Writes must carry our header. Other sites cannot add it without a CORS preflight we never allow.
  if (req.method !== 'GET' && req.get('X-Zentrix') !== '1') return next(new HttpError(403, 'Missing request header'));
  next();
});
const signedIn = (req, res, next) => req.user ? next() : next(new HttpError(401, 'Please sign in'));
const owner = (req, res, next) => req.user?.role === 'Owner' ? next() : next(new HttpError(403, 'Only the owner can do that'));
function setCookie(req, res, token, maxAge) {
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'lax', secure: req.secure, maxAge, path: '/' });
}

/** Load :id and check the user may do perm on it. */
const server = perm => (req, res, next) => {
  const s = srv.get(req.params.id);
  auth.need(req.user, perm, s.id);
  req.server = s;
  next();
};

/* ---------- session ---------- */
app.get('/api/state', (req, res) => {
  const extra = req.user ? { address: db.config.publicAddress || system.info().ips[0] || 'your-server-ip', maxRam: Math.floor(os.totalmem() / 1024 ** 3), nextPort: srv.nextPort(), curseforge: cf.hasKey() } : {};
  res.json({ needsSetup: !db.data.users.length, user: auth.publicUser(req.user), panelName: db.config.panelName, version: VERSION, ...extra });
});

app.post('/api/setup', (req, res) => {
  if (db.data.users.length) throw new HttpError(409, 'The panel is already set up');
  const u = auth.createUser({ username: req.body.username, password: req.body.password, role: 'Owner' });
  const { token, maxAge } = auth.createSession(u, true);
  setCookie(req, res, token, maxAge);
  logActivity(`${u.username} set up the panel`);
  res.json({ user: auth.publicUser(u) });
});

app.post('/api/login', (req, res) => {
  const { username = '', password = '', code, remember } = req.body;
  const key = `${String(username).toLowerCase()}|${req.ip}`;
  auth.checkLock(key);
  const u = db.data.users.find(x => x.username.toLowerCase() === String(username).toLowerCase());
  if (!u || !auth.checkPassword(password, u.pass)) { auth.noteFailure(key); throw new HttpError(401, 'Wrong username or password'); }
  if (u.totp) {
    if (!code) return res.json({ needCode: true });
    if (!auth.checkTotp(u.totp, code)) { auth.noteFailure(key); throw new HttpError(401, 'That code is not right'); }
  }
  auth.clearFailures(key);
  const { token, maxAge } = auth.createSession(u, remember !== false);
  setCookie(req, res, token, maxAge);
  res.json({ user: auth.publicUser(u) });
});

app.post('/api/logout', (req, res) => {
  const t = auth.parseCookies(req.headers.cookie)[COOKIE];
  if (t) { delete db.data.sessions[t]; persist(); }
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.get('/api/invite/:token', (req, res) => {
  const inv = db.data.invites.find(i => i.token === req.params.token && i.expires > Date.now());
  res.json(inv ? { valid: true, role: inv.role, name: inv.name } : { valid: false });
});
app.post('/api/invite/:token', (req, res) => {
  const inv = db.data.invites.find(i => i.token === req.params.token && i.expires > Date.now());
  if (!inv) throw new HttpError(404, 'This invite link has expired or was already used');
  const u = auth.createUser({ username: req.body.username, password: req.body.password, role: inv.role, servers: inv.servers.filter(id => db.data.servers.some(s => s.id === id)) });
  db.data.invites = db.data.invites.filter(i => i !== inv);
  persist();
  const { token, maxAge } = auth.createSession(u, true);
  setCookie(req, res, token, maxAge);
  logActivity(`${u.username} joined the panel as ${u.role}`);
  res.json({ user: auth.publicUser(u) });
});

app.use('/api', signedIn);

/* ---------- my account ---------- */
app.post('/api/me/password', (req, res) => {
  if (!auth.checkPassword(req.body.current, req.user.pass)) throw new HttpError(401, 'Your current password is wrong');
  if (String(req.body.next || '').length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
  req.user.pass = auth.hashPassword(req.body.next);
  persist();
  res.json({ ok: true });
});
app.post('/api/me/2fa/start', (req, res) => {
  req.user.totpPending = auth.newTotpSecret();
  persist();
  const label = encodeURIComponent(`${db.config.panelName}:${req.user.username}`);
  res.json({ secret: req.user.totpPending, url: `otpauth://totp/${label}?secret=${req.user.totpPending}&issuer=${encodeURIComponent(db.config.panelName)}` });
});
app.post('/api/me/2fa/enable', (req, res) => {
  if (!req.user.totpPending || !auth.checkTotp(req.user.totpPending, req.body.code)) throw new HttpError(400, 'That code is not right. Check the time on your phone.');
  req.user.totp = req.user.totpPending;
  delete req.user.totpPending;
  persist();
  res.json({ ok: true });
});
app.post('/api/me/2fa/disable', (req, res) => {
  if (!req.user.totp || !auth.checkTotp(req.user.totp, req.body.code)) throw new HttpError(400, 'That code is not right');
  req.user.totp = null;
  persist();
  res.json({ ok: true });
});

/* ---------- servers ---------- */
const visible = u => db.data.servers.filter(s => auth.can(u, 'view', s.id));

app.get('/api/servers', (req, res) => res.json(visible(req.user).map(srv.summary)));

app.post('/api/servers', (req, res) => {
  auth.need(req.user, 'create');
  const b = req.body;
  const t = b.source?.type;
  if (!['modrinth', 'curseforge', 'vanilla', 'paper', 'fabric', 'forge', 'neoforge', 'zip'].includes(t)) throw new HttpError(400, 'Pick where the server comes from');
  const source = { type: t };
  if (t === 'modrinth') { if (!b.source.versionId) throw new HttpError(400, 'Pick a pack version'); Object.assign(source, { projectId: String(b.source.projectId), versionId: String(b.source.versionId) }); }
  else if (t === 'curseforge') { if (!b.source.fileId) throw new HttpError(400, 'Pick a pack version'); Object.assign(source, { projectId: +b.source.projectId, fileId: +b.source.fileId }); }
  else if (t !== 'zip') { if (!/^[\w.-]+$/.test(b.source.mc || '')) throw new HttpError(400, 'Pick a Minecraft version'); Object.assign(source, { mc: b.source.mc, loader: t, loaderVersion: /^[\w.+-]*$/.test(b.source.loaderVersion || '') ? b.source.loaderVersion || '' : '' }); }
  else if (b.source.mc) source.mc = String(b.source.mc).replace(/[^\w.]/g, '');
  const s = srv.create({ name: b.name, source, ram: b.ram, port: b.port, eula: b.eula });
  s.schedules = [sched.clean({ name: 'Backup', when: 'interval', hours: 6, action: 'backup', lastRun: Date.now() })];
  if (req.user.role !== 'Owner') req.user.servers = [...new Set([...(req.user.servers || []), s.id])];
  persist();
  logActivity(`${req.user.username} created ${s.name}`, s.id);
  if (t !== 'zip') installs.install(s, { autostart: !!b.autostart });
  else srv.setStatus(s.id, 'offline');
  res.json({ id: s.id, needsUpload: t === 'zip' });
});

app.put('/api/servers/:id/import', server('config'), async (req, res) => {
  const tmp = path.join(DIRS.tmp, `${req.server.id}-import.zip`);
  await pipeline(req, fs.createWriteStream(tmp));
  installs.install(req.server, { autostart: req.query.autostart === '1' });
  res.json({ ok: true });
});

app.get('/api/servers/:id', server('view'), (req, res) => {
  res.json({ ...srv.summary(req.server), schedules: (req.server.schedules || []).map(x => ({ ...x, text: sched.describe(x) })), disk: srv.diskUsage(req.server.id) });
});

app.patch('/api/servers/:id', server('config'), (req, res) => {
  const s = req.server, b = req.body;
  if (b.name !== undefined) s.name = String(b.name).trim().slice(0, 48) || s.name;
  if (b.ram !== undefined) s.ram = srv.validateRam(b.ram);
  if (b.port !== undefined) s.port = srv.validatePort(b.port, s.id);
  if (b.java !== undefined) { if (!JAVA_VERSIONS.includes(+b.java)) throw new HttpError(400, 'Unknown Java version'); s.java = +b.java; }
  if (b.jvmFlags !== undefined) s.jvmFlags = String(b.jvmFlags).replace(/[\r\n]+/g, ' ').slice(0, 2000);
  if (b.autoRestart !== undefined) s.autoRestart = !!b.autoRestart;
  if (b.startOnBoot !== undefined) s.startOnBoot = !!b.startOnBoot;
  if (b.backup) s.backup = { keep: Math.min(100, Math.max(1, +b.backup.keep || 10)), includeMods: b.backup.includeMods !== false };
  persist();
  res.json(srv.summary(s));
});

app.delete('/api/servers/:id', owner, async (req, res) => {
  const s = srv.get(req.params.id);
  await srv.remove(s);
  logActivity(`${req.user.username} deleted ${s.name}`);
  res.json({ ok: true });
});

app.post('/api/servers/:id/power', (req, res, next) => server(req.body.action === 'start' ? 'start' : 'power')(req, res, next), async (req, res) => {
  const s = req.server, a = req.body.action;
  if (a === 'start') await srv.start(s);
  else if (a === 'stop') srv.stop(s);
  else if (a === 'restart') srv.restart(s).catch(() => {});
  else if (a === 'kill') srv.kill(s);
  else throw new HttpError(400, 'Unknown action');
  logActivity(`${req.user.username}: ${a} ${s.name}`, s.id);
  res.json({ ok: true });
});

app.post('/api/servers/:id/command', server('console'), (req, res) => {
  srv.command(req.server, req.body.command);
  res.json({ ok: true });
});

app.post('/api/servers/:id/reinstall', server('config'), async (req, res) => {
  const s = req.server;
  if (srv.rt(s.id).status === 'installing') throw new HttpError(409, 'Already installing');
  if (req.body.versionId && s.source.type === 'modrinth') s.source.versionId = String(req.body.versionId);
  if (req.body.fileId && s.source.type === 'curseforge') s.source.fileId = +req.body.fileId;
  if (s.source.type === 'zip') throw new HttpError(400, 'Imported servers cannot be reinstalled. Upload a new zip instead.');
  if (srv.isRunning(s)) await srv.stop(s);
  if (s.launch) await backups.create(s, 'before-reinstall').catch(() => {});
  await installs.cleanForReinstall(s);
  persist();
  installs.install(s);
  logActivity(`${req.user.username} reinstalled ${s.name}`, s.id);
  res.json({ ok: true });
});

/* ---------- server.properties ---------- */
const propsFile = s => path.join(srv.serverDir(s.id), 'server.properties');
app.get('/api/servers/:id/properties', server('config'), (req, res) => res.json(readProps(propsFile(req.server))));
app.put('/api/servers/:id/properties', server('config'), (req, res) => {
  const changes = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    if (!/^[a-z0-9.-]+$/.test(k) || k === 'server-port') continue;
    changes[k] = String(v).replace(/[\r\n]/g, ' ');
  }
  writeProps(propsFile(req.server), changes);
  res.json({ ok: true });
});

/* ---------- files ---------- */
const root = s => srv.serverDir(s.id);
app.get('/api/servers/:id/files', server('files'), async (req, res) => {
  const dir = safeJoin(root(req.server), req.query.path);
  const items = await fsp.readdir(dir, { withFileTypes: true }).catch(() => { throw new HttpError(404, 'Folder not found'); });
  const out = await Promise.all(items.map(async e => {
    const st = await fsp.stat(path.join(dir, e.name)).catch(() => null);
    return { name: e.name, dir: e.isDirectory(), size: st?.size || 0, mtime: st?.mtimeMs || 0 };
  }));
  res.json(out.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name)));
});
app.get('/api/servers/:id/files/read', server('files'), async (req, res) => {
  const f = safeJoin(root(req.server), req.query.path);
  const st = await fsp.stat(f).catch(() => { throw new HttpError(404, 'File not found'); });
  if (st.isDirectory()) throw new HttpError(400, 'That is a folder');
  if (st.size > 2 * 1024 * 1024) return res.json({ binary: true, size: st.size });
  const buf = await fsp.readFile(f);
  if (buf.subarray(0, 8000).includes(0)) return res.json({ binary: true, size: st.size });
  res.json({ text: buf.toString('utf8'), size: st.size });
});
app.get('/api/servers/:id/files/download', server('files'), (req, res) => {
  const f = safeJoin(root(req.server), req.query.path);
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) throw new HttpError(404, 'File not found');
  res.download(f);
});
app.put('/api/servers/:id/files/write', server('files'), async (req, res) => {
  const f = safeJoin(root(req.server), req.query.path);
  if (f === root(req.server)) throw new HttpError(400, 'Give a file name');
  await fsp.mkdir(path.dirname(f), { recursive: true });
  await pipeline(req, fs.createWriteStream(f));
  res.json({ ok: true });
});
app.post('/api/servers/:id/files/mkdir', server('files'), async (req, res) => {
  await fsp.mkdir(safeJoin(root(req.server), req.body.path), { recursive: true });
  res.json({ ok: true });
});
app.post('/api/servers/:id/files/delete', server('files'), async (req, res) => {
  const f = safeJoin(root(req.server), req.body.path);
  if (f === root(req.server)) throw new HttpError(400, 'Cannot delete the server folder');
  await fsp.rm(f, { recursive: true, force: true });
  res.json({ ok: true });
});
app.post('/api/servers/:id/files/rename', server('files'), async (req, res) => {
  await fsp.rename(safeJoin(root(req.server), req.body.from), safeJoin(root(req.server), req.body.to));
  res.json({ ok: true });
});

/* ---------- mods ---------- */
app.get('/api/servers/:id/mods', server('mods'), async (req, res) => res.json({ folder: mods.addonDir(req.server), mods: await mods.list(req.server), blocked: req.server.blocked || [] }));
app.post('/api/servers/:id/mods/install', server('mods'), async (req, res) => {
  const { platform, projectId, fileId } = req.body;
  if (!['modrinth', 'curseforge'].includes(platform)) throw new HttpError(400, 'Unknown site');
  const names = await mods.install(req.server, platform, projectId, fileId);
  logActivity(`${names[0]} installed on ${req.server.name}`, req.server.id);
  res.json({ installed: names });
});
app.post('/api/servers/:id/mods/toggle', server('mods'), async (req, res) => res.json({ file: await mods.toggle(req.server, req.body.file) }));
app.post('/api/servers/:id/mods/delete', server('mods'), async (req, res) => { await mods.remove(req.server, req.body.file); res.json({ ok: true }); });
app.post('/api/servers/:id/mods/check', server('mods'), async (req, res) => res.json(await mods.checkUpdates(req.server)));
app.post('/api/servers/:id/mods/update', server('mods'), async (req, res) => res.json({ installed: await mods.update(req.server, req.body.file, req.body.platform, req.body.id) }));

/* ---------- players ---------- */
const readList = (s, f) => { try { return JSON.parse(fs.readFileSync(path.join(root(s), f), 'utf8')).map(x => x.name).filter(Boolean); } catch { return []; } };
app.get('/api/servers/:id/players', server('players'), (req, res) => {
  const s = req.server, p = readProps(propsFile(s));
  res.json({ online: [...srv.rt(s.id).players], max: +(p['max-players'] || 20), whitelistOn: p['white-list'] === 'true', whitelist: readList(s, 'whitelist.json'), ops: readList(s, 'ops.json'), banned: readList(s, 'banned-players.json'), running: srv.isRunning(s) });
});
app.post('/api/servers/:id/players', server('players'), (req, res) => {
  const s = req.server, { action, name = '', reason = '' } = req.body;
  if (name && !/^[A-Za-z0-9_]{2,16}$/.test(name)) throw new HttpError(400, 'That is not a valid Minecraft username');
  const cmds = { op: `op ${name}`, deop: `deop ${name}`, kick: `kick ${name} ${reason}`, ban: `ban ${name} ${reason}`, pardon: `pardon ${name}`, 'whitelist-add': `whitelist add ${name}`, 'whitelist-remove': `whitelist remove ${name}`, 'whitelist-on': 'whitelist on', 'whitelist-off': 'whitelist off' };
  if (!cmds[action]) throw new HttpError(400, 'Unknown action');
  if (!srv.isRunning(s)) {
    if (action === 'whitelist-on' || action === 'whitelist-off') { writeProps(propsFile(s), { 'white-list': action === 'whitelist-on', 'enforce-whitelist': action === 'whitelist-on' }); return res.json({ ok: true }); }
    throw new HttpError(409, 'Start the server first. Minecraft needs to be running to look up the player.');
  }
  srv.command(s, cmds[action].replace(/[\r\n]/g, ' ').trim());
  res.json({ ok: true });
});

/* ---------- backups ---------- */
app.get('/api/servers/:id/backups', server('backups'), (req, res) => res.json({ list: backups.list(req.server), busy: backups.isBusy(req.server), settings: req.server.backup }));
app.post('/api/servers/:id/backups', server('backups'), (req, res) => {
  backups.create(req.server, 'manual').catch(e => srv.panelLog(req.server.id, 'Backup failed: ' + e.message));
  res.json({ ok: true });
});
app.post('/api/servers/:id/backups/:name/restore', server('backups'), async (req, res) => {
  await backups.restore(req.server, req.params.name);
  res.json({ ok: true });
});
app.get('/api/servers/:id/backups/:name/download', server('backups'), (req, res) => res.download(backups.file(req.server, req.params.name)));
app.delete('/api/servers/:id/backups/:name', server('backups'), async (req, res) => { await backups.remove(req.server, req.params.name); res.json({ ok: true }); });

/* ---------- schedules ---------- */
app.post('/api/servers/:id/schedules', server('schedules'), (req, res) => {
  const x = sched.clean({ ...req.body, id: undefined, lastRun: Date.now() });
  (req.server.schedules ||= []).push(x);
  persist();
  res.json(x);
});
app.patch('/api/servers/:id/schedules/:sid', server('schedules'), (req, res) => {
  const list = req.server.schedules || [];
  const i = list.findIndex(x => x.id === req.params.sid);
  if (i < 0) throw new HttpError(404, 'No such schedule');
  list[i] = sched.clean({ ...list[i], ...req.body, id: list[i].id });
  persist();
  res.json(list[i]);
});
app.delete('/api/servers/:id/schedules/:sid', server('schedules'), (req, res) => {
  req.server.schedules = (req.server.schedules || []).filter(x => x.id !== req.params.sid);
  persist();
  res.json({ ok: true });
});
app.post('/api/servers/:id/schedules/:sid/run', server('schedules'), (req, res) => {
  const x = (req.server.schedules || []).find(y => y.id === req.params.sid);
  if (!x) throw new HttpError(404, 'No such schedule');
  sched.runAction(req.server, { ...x, warn: false }).catch(e => srv.panelLog(req.server.id, `Schedule failed: ${e.message}`));
  res.json({ ok: true });
});

/* ---------- browsing Modrinth and CurseForge ---------- */
app.get('/api/browse', async (req, res) => {
  const { platform = 'modrinth', kind = 'mod', q = '', mc = '', loader = '', offset = 0 } = req.query;
  const api = platform === 'curseforge' ? cf : mr;
  res.json(await api.search({ kind, q: String(q).slice(0, 100), mc, loader, offset }));
});
app.get('/api/browse/versions', async (req, res) => {
  const { platform, id, mc = '', loader = '' } = req.query;
  if (platform === 'curseforge') res.json((await cf.files(id, { mc, loader })).map(f => ({ id: f.id, name: f.name, mc: f.mc, loaders: f.loaders, date: f.date, serverPack: !!f.serverPackFileId, blocked: !f.downloadUrl })));
  else res.json((await mr.versions(id, { mc, loader })).map(v => ({ id: v.id, name: v.name, mc: v.mc, loaders: v.loaders, date: v.date })));
});
app.get('/api/meta/mc', async (req, res) => res.json(await loaders.mcVersions(String(req.query.type))));
app.get('/api/meta/loader', async (req, res) => res.json(await loaders.loaderVersions(String(req.query.type), String(req.query.mc))));

/* ---------- users ---------- */
app.get('/api/users', owner, (req, res) => res.json({ users: db.data.users.map(auth.publicUser), invites: db.data.invites.filter(i => i.expires > Date.now()).map(i => ({ token: i.token, role: i.role, name: i.name, expires: i.expires })) }));
app.patch('/api/users/:id', owner, (req, res) => {
  const u = db.data.users.find(x => x.id === req.params.id);
  if (!u) throw new HttpError(404, 'No such user');
  if (u.role === 'Owner') throw new HttpError(400, 'The owner cannot be changed');
  if (req.body.role) { if (!auth.ROLES[req.body.role] || req.body.role === 'Owner') throw new HttpError(400, 'Unknown role'); u.role = req.body.role; }
  if (Array.isArray(req.body.servers)) u.servers = req.body.servers.filter(id => db.data.servers.some(s => s.id === id));
  persist();
  res.json(auth.publicUser(u));
});
app.delete('/api/users/:id', owner, (req, res) => {
  const u = db.data.users.find(x => x.id === req.params.id);
  if (!u || u.role === 'Owner') throw new HttpError(400, 'Cannot remove that user');
  db.data.users = db.data.users.filter(x => x !== u);
  auth.dropSessions(u.id);
  logActivity(`${u.username} was removed from the panel`);
  res.json({ ok: true });
});
app.post('/api/invites', owner, (req, res) => {
  const role = req.body.role;
  if (!auth.ROLES[role] || role === 'Owner') throw new HttpError(400, 'Unknown role');
  const inv = { token: newToken().slice(0, 24), role, name: String(req.body.name || '').slice(0, 24), servers: (req.body.servers || []).filter(id => db.data.servers.some(s => s.id === id)), expires: Date.now() + 864e5 };
  db.data.invites.push(inv);
  persist();
  res.json({ token: inv.token });
});
app.delete('/api/invites/:token', owner, (req, res) => {
  db.data.invites = db.data.invites.filter(i => i.token !== req.params.token);
  persist();
  res.json({ ok: true });
});

/* ---------- node, settings, activity ---------- */
app.get('/api/node', (req, res) => {
  if (!['Owner', 'Admin'].includes(req.user.role)) throw new HttpError(403, 'Only owners and admins can see the node');
  res.json({ ...system.info(), servers: db.data.servers.map(s => ({ id: s.id, name: s.name, port: s.port, java: s.java, disk: srv.diskUsage(s.id) })) });
});
app.get('/api/settings', owner, (req, res) => {
  const { curseforgeKey, ...rest } = db.config;
  res.json({ ...rest, hasCurseforgeKey: !!curseforgeKey });
});
app.patch('/api/settings', owner, (req, res) => {
  const b = req.body, c = db.config;
  if (b.panelName !== undefined) c.panelName = String(b.panelName).trim().slice(0, 40) || 'ZentrixHosting';
  if (b.publicAddress !== undefined) c.publicAddress = String(b.publicAddress).trim().replace(/[^\w.:-]/g, '').slice(0, 100);
  if (b.curseforgeKey !== undefined) c.curseforgeKey = String(b.curseforgeKey).trim();
  if (b.discordWebhook !== undefined) { if (!validWebhook(b.discordWebhook.trim())) throw new HttpError(400, 'That is not a Discord webhook link'); c.discordWebhook = b.discordWebhook.trim(); }
  if (b.notify) c.notify = { crash: !!b.notify.crash, backup: !!b.notify.backup, join: !!b.notify.join };
  if (b.lockAfterFailures !== undefined) c.lockAfterFailures = !!b.lockAfterFailures;
  if (b.sessionDays !== undefined) c.sessionDays = Math.min(90, Math.max(1, +b.sessionDays || 30));
  persist('config');
  res.json({ ok: true });
});
app.post('/api/settings/test-curseforge', owner, async (req, res) => {
  await cf.search({ kind: 'modpack', q: 'divine journey' });
  res.json({ ok: true });
});
app.get('/api/activity', (req, res) => {
  const ids = new Set(visible(req.user).map(s => s.id));
  res.json(db.data.activity.filter(a => !a.serverId || ids.has(a.serverId) || req.user.role === 'Owner').slice(0, 30));
});

/* ---------- errors and page ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500 && !(err instanceof HttpError)) console.error(err);
  res.status(status >= 400 ? status : 500).json({ error: err.message || 'Something went wrong' });
});

/* ---------- live updates over WebSocket ---------- */
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ noServer: true });
httpServer.on('upgrade', (req, sock, head) => {
  const user = auth.userFromToken(auth.parseCookies(req.headers.cookie)[COOKIE]);
  if (!req.url.startsWith('/ws') || !user) { sock.write('HTTP/1.1 401 Unauthorized\r\n\r\n'); return sock.destroy(); }
  wss.handleUpgrade(req, sock, head, ws => { ws.user = user; wss.emit('connection', ws); });
});
wss.on('connection', ws => {
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m.sub !== undefined) {
      ws.sub = null;
      if (m.sub && auth.can(ws.user, 'console', m.sub) && db.data.servers.some(s => s.id === m.sub)) {
        ws.sub = m.sub;
        ws.send(JSON.stringify({ t: 'backlog', id: m.sub, lines: srv.rt(m.sub).log.slice(-600) }));
      }
    }
  });
});
const send = (filter, msg) => { const s = JSON.stringify(msg); for (const ws of wss.clients) if (ws.readyState === 1 && filter(ws)) ws.send(s); };
srv.bus.on('log', e => send(ws => ws.sub === e.id, { t: 'log', ...e }));
srv.bus.on('status', e => send(ws => auth.can(ws.user, 'view', e.id), { t: 'status', ...e }));
srv.bus.on('install', e => send(ws => auth.can(ws.user, 'view', e.id), { t: 'install', ...e }));
srv.bus.on('players', e => send(ws => auth.can(ws.user, 'view', e.id), { t: 'players', id: e.id, players: [...srv.rt(e.id).players] }));
srv.bus.on('stats', list => {
  if (!wss.clients.size) return;
  const node = system.info();
  for (const ws of wss.clients) if (ws.readyState === 1) ws.send(JSON.stringify({ t: 'stats', servers: list.filter(x => auth.can(ws.user, 'view', x.id)), node: ['Owner', 'Admin'].includes(ws.user.role) ? node : null }));
});

/* ---------- start and stop ---------- */
for (const s of db.data.servers) if (!s.launch && !s.installError) s.installError = 'The install was interrupted. Use Reinstall in the Config tab.';
httpServer.listen(PORT, HOST, () => {
  console.log(`ZentrixHosting ${VERSION} is running on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
  setTimeout(() => { for (const s of db.data.servers) if (s.startOnBoot && s.launch) srv.start(s).catch(e => srv.panelLog(s.id, 'Could not start: ' + e.message)); }, 3000);
});

let quitting = false;
async function shutdown() {
  if (quitting) return;
  quitting = true;
  console.log('Stopping all servers before exit…');
  await Promise.race([srv.stopAll(), new Promise(r => setTimeout(r, 100000))]);
  persistNow();
  process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
