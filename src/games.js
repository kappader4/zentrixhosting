/**
 * The panel's side of the game servers. Files and processes belong to an agent (src/agent.js) that runs as
 * a separate Linux user per server. Everything an agent says goes through shape.js before we use it.
 */
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fork } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { fileURLToPath } from 'node:url';
import { db, DATA, persist, logActivity } from './store.js';
import { limited } from './auth.js';
import { HttpError, id as newId, sleep } from './util.js';
import { ensureJava, javaFor, JAVA_VERSIONS } from './java.js';
import { notify } from './notify.js';
import { shape, cleanMeta } from './shape.js';
import * as cf from './curseforge.js';

export const bus = new EventEmitter();
bus.setMaxListeners(0);
const DEFAULT_FLAGS = '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20';

/** Folder with one socket per prepared Linux user, set by the installer. Without it agents run as our own user. */
const SOCKETS = process.env.ZENTRIX_GAME_SOCKETS || '';
export const isolated = !!SOCKETS;
const SLOTS = SOCKETS ? +process.env.ZENTRIX_GAME_SLOTS || 20 : 1000;
const WIPE = path.join(DATA, 'wipe');
fs.mkdirSync(WIPE, { recursive: true });

export function get(id) {
  const s = db.data.servers.find(x => x.id === id);
  if (!s) throw new HttpError(404, 'That server does not exist');
  return s;
}

/* ---------- what we know about each server right now ---------- */
const runtime = new Map();
export function rt(id) {
  if (!runtime.has(id)) runtime.set(id, { status: 'offline', log: [], players: new Set(), maxPlayers: 20, cpu: 0, mem: 0, startedAt: null, emptySince: Date.now(), install: null });
  return runtime.get(id);
}
export const isRunning = s => ['starting', 'online', 'stopping'].includes(rt(s.id).status);
function setStatus(id, status, startedAt = null) {
  Object.assign(rt(id), { status, startedAt });
  bus.emit('status', { id, status });
}
function addLog(id, line) {
  const r = rt(id);
  r.log.push(line);
  if (r.log.length > 2000) r.log.splice(0, r.log.length - 2000);
  bus.emit('log', { id, line });
}
export function panelLog(id, text) {
  const s = db.data.servers.find(x => x.id === id);
  if (s) call(s, 'POST', '/log', { text }).catch(() => {});
}
export function summary(s) {
  const r = rt(s.id);
  return {
    id: s.id, name: s.name, source: s.source, mc: s.mc, loader: s.loader, java: s.java, ram: s.ram, port: s.port,
    jvmFlags: s.jvmFlags, autoRestart: s.autoRestart, startOnBoot: s.startOnBoot, pack: s.pack, blocked: s.blocked || [],
    backup: s.backup, installed: !!s.launch, createdAt: s.createdAt, installError: s.installError || null,
    status: r.status, players: [...r.players], maxPlayers: r.maxPlayers, cpu: r.cpu, mem: r.mem, startedAt: r.startedAt, install: r.install,
  };
}

/* ---------- connecting to agents ---------- */
const agents = new Map(); // server id -> { socket, child, ready, sent, stream }
const ENTRY = path.join(path.dirname(fileURLToPath(import.meta.url)), 'agent.js');
let sockDir;
function localAgent(s) {
  const win = process.platform === 'win32';
  sockDir ||= win ? `\\\\.\\pipe\\zx-${newId(12)}` : fs.mkdtempSync(path.join(os.tmpdir(), 'zx-'));
  const socket = win ? `${sockDir}-${newId(6)}` : path.join(sockDir, newId(6));
  const child = fork(ENTRY, { env: { ...process.env, ZENTRIX_DATA: path.join(DATA, 'games', String(s.slot)), ZENTRIX_AGENT: '1', ZENTRIX_AGENT_SOCKET: socket }, stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  return { socket, child };
}
function raw(a, method, url, { body, stream } = {}) {
  return new Promise((ok, no) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const req = http.request({ socketPath: a.socket, method, path: url, agent: false, headers: data ? { 'Content-Type': 'application/json', 'Content-Length': data.length } : {} }, ok);
    req.on('error', no);
    if (!stream) return req.end(data);
    stream.on('error', e => req.destroy(e));
    stream.on('close', () => { if (!stream.readableEnded) req.destroy(new Error('The upload was interrupted')); });
    stream.pipe(req);
  });
}
async function readJSON(res, max = 8e6) {
  let n = 0, v;
  const parts = [];
  for await (const d of res) { if ((n += d.length) > max) { res.destroy(); throw new HttpError(502, 'The game server sent too much data'); } parts.push(d); }
  try { v = JSON.parse(Buffer.concat(parts)); } catch { throw new HttpError(502, 'The game server gave an unreadable answer'); }
  // To the browser 401 means "sign in again", so an agent may not say it.
  if (res.statusCode >= 400) throw new HttpError([400, 404, 409, 500].includes(res.statusCode) ? res.statusCode : 502, shape('s', v?.error).slice(0, 500) || 'Something went wrong');
  return v;
}

function connect(s) {
  let a = agents.get(s.id);
  if (a) return a;
  a = SOCKETS ? { socket: path.join(SOCKETS, `${s.slot}.sock`) } : localAgent(s);
  agents.set(s.id, a);
  const lost = () => {
    if (agents.get(s.id) !== a) return;
    agents.delete(s.id);
    a.stream?.destroy();
    if (!db.data.servers.includes(s) || rt(s.id).status === 'offline') return;
    rt(s.id).players.clear();
    setStatus(s.id, 'offline');
    let full = false;
    try { const st = fs.statfsSync(DATA); full = st.bavail * st.bsize < 6 * 1024 ** 3; } catch { /* unknown */ }
    addLog(s.id, full ? '[ZentrixHosting] Stopped, because the drive is almost full. Free up some space first.' : '[ZentrixHosting] The helper for this server stopped');
  };
  a.child?.on('exit', lost);
  a.ready = (async () => {
    for (let i = 0; !a.stream; i++) {
      try { a.stream = await raw(a, 'GET', '/events'); }
      catch (e) {
        if (i > 100 || agents.get(s.id) !== a) { lost(); throw new HttpError(502, `Cannot reach the helper for ${s.name} (${e.code || e.message})`); }
        await sleep(100);
      }
    }
    await new Promise((ok, no) => {
      a.stream.on('error', () => {});
      a.stream.on('close', () => { lost(); no(new HttpError(502, 'The helper for this server stopped')); });
      listen(s, a, ok);
    });
  })();
  a.ready.catch(() => {});
  return a;
}
/** Read one JSON message per line. A mod may try to flood us, so this reads at most about 4 MB a second. */
function listen(s, a, hello) {
  const res = a.stream;
  let buf = '', budget = 4e6;
  const refill = setInterval(() => { budget = 4e6; res.resume(); }, 1000);
  res.on('close', () => clearInterval(refill));
  res.setEncoding('utf8');
  res.on('data', d => {
    if ((budget -= d.length) < 0) res.pause();
    buf += d;
    const lines = buf.split('\n');
    buf = lines.pop();
    if (buf.length > 16e6) return res.destroy();
    for (const l of lines) {
      let m; try { m = JSON.parse(l); } catch { continue; }
      if (m && typeof m === 'object') handle(s, a, m, hello);
    }
  });
}
const STATUS = ['offline', 'starting', 'online', 'stopping', 'installing'];
const names = v => new Set(shape(['s'], v).filter(n => /^[A-Za-z0-9_]{2,16}$/.test(n)).slice(0, 500));
const install = v => v ? shape({ pct: 'n', step: 's', error: 's?' }, v) : null;
function handle(s, a, m, hello) {
  if (!db.data.servers.includes(s)) return;
  const r = rt(s.id);
  const status = STATUS.includes(m.status) ? m.status : 'offline';
  switch (m.t) {
    case 'hello':
      // An agent that kept running while the panel restarted knows more than we do.
      if (m.meta) applyMeta(s, m.meta);
      Object.assign(r, { log: shape(['s'], m.log).slice(-2000), players: names(m.players), install: install(m.install) });
      setStatus(s.id, status, shape('n', m.startedAt) || null);
      hello();
      break;
    case 'log': addLog(s.id, typeof m.line === 'string' ? m.line.slice(0, 4000) : ''); break;
    case 'meta': applyMeta(s, m.meta); break;
    case 'status':
      if (status === 'offline') { r.players.clear(); r.cpu = r.mem = 0; }
      if (status === 'starting') r.emptySince = Date.now();
      if (status !== 'installing' && !r.install?.error) r.install = null;
      setStatus(s.id, status, shape('n', m.startedAt) || null);
      break;
    case 'install': r.install = install(m); bus.emit('install', { id: s.id, ...r.install }); break;
    case 'players':
      r.players = names(m.players);
      r.emptySince = r.players.size ? null : Date.now();
      bus.emit('players', { id: s.id });
      break;
    case 'stats': Object.assign(r, shape({ cpu: 'n', mem: 'n', maxPlayers: 'n' }, m)); break;
    case 'activity': logActivity(shape('s', m.text).slice(0, 200), s.id); break;
    case 'notify': if (['crash', 'join'].includes(m.kind)) notify(m.kind, shape('s', m.text).slice(0, 200)); break;
    case 'ask': answer(s, a, m); break;
  }
}
function applyMeta(s, meta) { Object.assign(s, cleanMeta(meta)); persist(); }
/** The only things an agent can have us do: install a Java version, or look something up on CurseForge. */
async function answer(s, a, m) {
  let out;
  a.asking = (a.asking || 0) + 1;
  try {
    if (a.asking > 8) throw new Error('Too many questions at once');
    if (m.kind === 'java' && JAVA_VERSIONS.includes(m.value)) out = { value: await ensureJava(m.value, t => panelLog(s.id, t)) };
    else if (m.kind === 'curseforge') out = { value: await cf.forAgent(m.value) };
    else throw new Error('Unknown question');
  } catch (e) { out = { error: e.message }; }
  a.asking--;
  raw(a, 'POST', '/answer', { body: { id: shape('n', m.id), ...out } }).then(res => res.resume(), () => {});
}

const FOR_AGENT = ['id', 'name', 'source', 'ram', 'port', 'java', 'jvmFlags', 'autoRestart', 'eula', 'backup', 'mc', 'loader', 'launch', 'pack', 'mods', 'blocked', 'installError'];
/** Connect if needed, and make sure the agent has the current settings. */
async function ready(s) {
  if (!db.data.servers.includes(s)) throw new HttpError(404, 'That server does not exist');
  const a = connect(s);
  await a.ready;
  const spec = JSON.stringify({ ...Object.fromEntries(FOR_AGENT.map(k => [k, s[k] ?? null])), curseforge: cf.hasKey() });
  if (a.sent !== spec) {
    a.sent = spec;
    try { await readJSON(await raw(a, 'PUT', '/server', { body: JSON.parse(spec) })); } catch (e) { a.sent = null; throw e; }
  }
  return a;
}
/** An agent that a mod has frozen must not freeze the panel with it, so every call has a time limit. */
export function call(s, method, url, body, seconds = 600) {
  let t;
  const late = new Promise((_, no) => { t = setTimeout(() => no(new HttpError(504, 'The game server did not answer in time')), seconds * 1000); });
  return Promise.race([late, (async () => readJSON(await raw(await ready(s), method, url, { body })))()]).finally(() => clearTimeout(t));
}
/** Send a stream in (upload, restore). */
export const upload = async (s, url, stream) => readJSON(await raw(await ready(s), 'PUT', url, { stream }));
/** Get a stream out (download, backup). */
export async function fetchStream(s, url) {
  const res = await raw(await ready(s), 'GET', url);
  if (res.statusCode !== 200) { await readJSON(res); throw new HttpError(502, 'The game server gave an unreadable answer'); }
  return res;
}

/* ---------- create and delete ---------- */
export function validatePort(port, exceptId) {
  port = +port;
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new HttpError(400, 'Port must be between 1024 and 65535');
  if (db.data.servers.some(s => s.port === port && s.id !== exceptId)) throw new HttpError(409, `Port ${port} is used by another server`);
  return port;
}
export function validateRam(ram) {
  ram = +ram;
  const max = Math.floor(os.totalmem() / 1024 ** 3);
  if (!Number.isInteger(ram) || ram < 1 || ram > max) throw new HttpError(400, `Memory must be between 1 and ${max} GB`);
  return ram;
}
export function nextPort() {
  let p = 25565;
  while (db.data.servers.some(s => s.port === p)) p++;
  return p;
}
function freeSlot() {
  for (let n = 1; n <= SLOTS; n++) if (!db.data.servers.some(s => s.slot === n) && !fs.existsSync(path.join(WIPE, String(n)))) return n;
  throw new HttpError(409, `This panel can hold ${SLOTS} servers. Delete one first. If you just did, wait a moment.`);
}
/** Memory limits for friends' servers, as lines of "slot bytes". Root reads them every minute (deploy/guard.sh),
 *  so a mod cannot take more than its server was given, whatever Java was told. Java needs some on top of the heap. */
let written;
function writeLimits() {
  const text = db.data.servers.filter(s => { const u = db.data.users.find(x => x.id === s.ownerId); return u && limited(u); })
    .map(s => `${s.slot} ${(s.ram * 1280 + 1024) * 1024 ** 2}\n`).join('');
  if (text === written) return;
  try { fs.writeFileSync(path.join(DATA, 'limits'), text); written = text; } catch (e) { console.error('Could not save the memory limits:', e.message); }
}
if (SOCKETS) { writeLimits(); setInterval(writeLimits, 10000).unref(); }

export function create({ name, source, ram, port, eula, ownerId }) {
  if (!eula) throw new HttpError(400, 'You need to accept the Minecraft EULA');
  name = String(name || '').trim().slice(0, 48);
  if (!name) throw new HttpError(400, 'Give the server a name');
  const s = {
    id: newId(8), ownerId, slot: freeSlot(), name, source, mc: source.mc || '', loader: { type: source.loader || source.type, version: source.loaderVersion || '' },
    java: source.mc ? javaFor(source.mc) : 21, ram: validateRam(ram), port: validatePort(port || nextPort()),
    jvmFlags: DEFAULT_FLAGS, autoRestart: true, startOnBoot: false, eula: true, launch: null, createdAt: Date.now(),
    backup: { keep: 10, includeMods: true }, schedules: [], mods: {}, pack: null, blocked: [],
  };
  db.data.servers.push(s);
  persist();
  return s;
}
export async function remove(s) {
  db.data.servers = db.data.servers.filter(x => x.id !== s.id);
  for (const u of db.data.users) u.servers = (u.servers || []).filter(x => x !== s.id);
  const a = agents.get(s.id);
  agents.delete(s.id);
  runtime.delete(s.id);
  persist();
  if (SOCKETS) {
    // Root stops everything running as that user and empties its folder (zentrix-wipe.service),
    // so nothing a bad mod left behind can touch the next server that gets this user.
    fs.writeFileSync(path.join(WIPE, String(s.slot)), '');
  } else {
    if (a) {
      await a.ready.catch(() => {});
      await raw(a, 'POST', '/kill').then(r => r.resume(), () => {});
      const gone = a.child.exitCode === null && new Promise(r => a.child.on('exit', r));
      a.child.kill('SIGKILL');
      await gone;
    }
    await fs.promises.rm(path.join(DATA, 'games', String(s.slot)), { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
  a?.stream?.destroy();
}

/* ---------- power ---------- */
export const start = s => call(s, 'POST', '/start');
export const stop = async s => isRunning(s) ? call(s, 'POST', '/stop') : undefined;
export const restart = s => call(s, 'POST', '/restart');
export const kill = s => call(s, 'POST', '/kill');
export const command = (s, cmd) => call(s, 'POST', '/command', { command: String(cmd).slice(0, 1000) });

setInterval(() => bus.emit('stats', db.data.servers.map(s => { const r = rt(s.id); return { id: s.id, status: r.status, cpu: r.cpu, mem: r.mem, players: [...r.players] }; })), 2000).unref();

const sizes = new Map();
export async function diskUsage(s) {
  const c = sizes.get(s.id);
  if (c && c.t > Date.now() - 60e3) return c.v;
  const v = shape({ disk: 'n' }, await call(s, 'GET', '/disk', undefined, 5).catch(() => null)).disk;
  sizes.set(s.id, { v, t: Date.now() });
  return v;
}

/** On start: pick up servers that kept running, and start the ones marked for it. */
export function boot() {
  for (const s of db.data.servers) {
    s.slot ||= freeSlot();
    (async () => {
      await ready(s);
      const { status } = rt(s.id);
      if (s.launch && s.startOnBoot && status === 'offline') await start(s);
      if (!s.launch && !s.installError && status !== 'installing') { s.installError = 'The install was interrupted. Use Reinstall in the Config tab.'; persist(); }
    })().catch(e => console.error(`${s.name}: ${e.message}`));
  }
}
/** Under systemd the agents are stopped by systemd itself. */
export async function stopAll() {
  if (!SOCKETS) await Promise.all(db.data.servers.filter(isRunning).map(s => stop(s).catch(() => {})));
}
