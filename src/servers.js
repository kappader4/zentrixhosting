import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { db, DIRS, persist, logActivity } from './store.js';
import { HttpError, id as newId, writeProps, readProps, dirSize } from './util.js';
import { ensureJava, javaFor } from './java.js';
import { notify } from './notify.js';

export const bus = new EventEmitter();
bus.setMaxListeners(0);

export const DEFAULT_FLAGS = '-XX:+UseG1GC -XX:+ParallelRefProcEnabled -XX:MaxGCPauseMillis=200 -XX:+UnlockExperimentalVMOptions -XX:+DisableExplicitGC -XX:G1NewSizePercent=30 -XX:G1MaxNewSizePercent=40 -XX:G1HeapRegionSize=8M -XX:G1ReservePercent=20';

export const serverDir = id => path.join(DIRS.servers, id);
export const all = () => db.data.servers;
export function get(id) {
  const s = db.data.servers.find(x => x.id === id);
  if (!s) throw new HttpError(404, 'That server does not exist');
  return s;
}

/* ---------- runtime state (not saved) ---------- */
const runtime = new Map();
export function rt(id) {
  if (!runtime.has(id)) runtime.set(id, { status: 'offline', proc: null, log: [], players: new Set(), cpu: 0, mem: 0, startedAt: null, crashes: [], emptySince: Date.now(), install: null, stopping: false, exit: null });
  return runtime.get(id);
}
export function setStatus(id, status) {
  rt(id).status = status;
  bus.emit('status', { id, status });
}
export function addLog(id, line) {
  const r = rt(id);
  r.log.push(line);
  if (r.log.length > 2000) r.log.splice(0, r.log.length - 2000);
  bus.emit('log', { id, line });
}
export const panelLog = (id, text) => addLog(id, `[${new Date().toTimeString().slice(0, 8)}] [ZentrixHosting] ${text}`);

export function summary(s) {
  const r = rt(s.id);
  return {
    id: s.id, name: s.name, source: s.source, mc: s.mc, loader: s.loader, java: s.java, ram: s.ram, port: s.port,
    jvmFlags: s.jvmFlags, autoRestart: s.autoRestart, startOnBoot: s.startOnBoot, pack: s.pack, blocked: s.blocked || [],
    backup: s.backup, installed: !!s.launch, createdAt: s.createdAt, installError: s.installError || null,
    status: r.status, players: [...r.players], maxPlayers: +(readProps(path.join(serverDir(s.id), 'server.properties'))['max-players'] || 20),
    cpu: r.cpu, mem: r.mem, startedAt: r.startedAt, install: r.install,
  };
}

/* ---------- create / delete ---------- */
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

export function create({ name, source, ram, port, eula }) {
  if (!eula) throw new HttpError(400, 'You need to accept the Minecraft EULA');
  name = String(name || '').trim().slice(0, 48);
  if (!name) throw new HttpError(400, 'Give the server a name');
  const s = {
    id: newId(8), name, source, mc: source.mc || '', loader: { type: source.loader || source.type, version: source.loaderVersion || '' },
    java: source.mc ? javaFor(source.mc) : 21, ram: validateRam(ram), port: validatePort(port || nextPort()),
    jvmFlags: DEFAULT_FLAGS, autoRestart: true, startOnBoot: false, eula: true, launch: null, createdAt: Date.now(),
    backup: { keep: 10, includeMods: true }, schedules: [], mods: {}, pack: null, blocked: [],
  };
  fs.mkdirSync(serverDir(s.id), { recursive: true });
  db.data.servers.push(s);
  persist();
  return s;
}

export async function remove(s) {
  const r = rt(s.id);
  if (r.proc) { r.stopping = true; r.proc.kill('SIGKILL'); }
  await fsp.rm(serverDir(s.id), { recursive: true, force: true });
  await fsp.rm(path.join(DIRS.backups, s.id), { recursive: true, force: true });
  db.data.servers = db.data.servers.filter(x => x.id !== s.id);
  for (const u of db.data.users) u.servers = (u.servers || []).filter(x => x !== s.id);
  runtime.delete(s.id);
  persist();
}

/* ---------- power ---------- */
const JOIN = /\]: (?:\[[^\]]*\] )?([A-Za-z0-9_]{2,16}) joined the game/;
const LEFT = /\]: (?:\[[^\]]*\] )?([A-Za-z0-9_]{2,16}) left the game/;

export async function start(s) {
  const r = rt(s.id);
  if (r.proc || r.status === 'starting') return;
  if (r.status === 'installing') throw new HttpError(409, 'The server is still installing');
  if (!s.launch) throw new HttpError(400, 'This server is not installed yet');
  setStatus(s.id, 'starting');
  let java;
  try { java = await ensureJava(s.java, t => panelLog(s.id, t)); }
  catch (e) { panelLog(s.id, 'Could not install Java: ' + e.message); setStatus(s.id, 'offline'); throw e; }
  const dir = serverDir(s.id);
  if (s.eula) fs.writeFileSync(path.join(dir, 'eula.txt'), '#Accepted in the ZentrixHosting setup wizard\neula=true\n');
  writeProps(path.join(dir, 'server.properties'), { 'server-port': s.port });
  const args = [
    ...String(s.jvmFlags || '').split(/\s+/).filter(Boolean),
    `-Xms${Math.max(1, Math.floor(s.ram / 2))}G`, `-Xmx${s.ram}G`,
    ...(s.launch.jar ? ['-jar', s.launch.jar] : s.launch.args), 'nogui',
  ];
  panelLog(s.id, `Starting with ${s.ram} GB of memory on Java ${s.java}`);
  const p = spawn(java, args, { cwd: dir, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  Object.assign(r, { proc: p, startedAt: Date.now(), stopping: false, cpu: 0, mem: 0, emptySince: Date.now() });
  r.players.clear();
  let buf = '';
  const onData = d => {
    buf += d;
    const lines = buf.split(/\r?\n/);
    buf = lines.pop();
    for (const raw of lines) {
      const line = raw.replace(/\x1b\[[0-9;]*m/g, '');
      addLog(s.id, line);
      if (r.status === 'starting' && /\]: Done \(|^Done \(/.test(line)) { setStatus(s.id, 'online'); logActivity(`${s.name} started`, s.id); }
      if (/This crash report has been saved to|Encountered an unexpected exception/.test(line)) r.crashed = true;
      let m;
      if ((m = line.match(JOIN))) { r.players.add(m[1]); r.emptySince = null; bus.emit('players', { id: s.id }); notify('join', `${m[1]} joined ${s.name}`); }
      if ((m = line.match(LEFT))) { r.players.delete(m[1]); if (!r.players.size) r.emptySince = Date.now(); bus.emit('players', { id: s.id }); }
    }
  };
  p.stdout.on('data', onData);
  p.stderr.on('data', onData);
  p.stdin.on('error', () => {});
  p.on('error', e => { panelLog(s.id, 'Could not start Java: ' + e.message); });
  p.on('close', code => {
    const wasStopping = r.stopping, crashed = r.crashed || code !== 0;
    Object.assign(r, { proc: null, cpu: 0, mem: 0, startedAt: null, stopping: false, crashed: false });
    r.players.clear();
    clearTimeout(r.killTimer);
    setStatus(s.id, 'offline');
    panelLog(s.id, `Server stopped (exit code ${code})`);
    r.exit?.();
    if (!wasStopping && crashed) {
      logActivity(`${s.name} crashed (exit code ${code})`, s.id);
      notify('crash', `⚠️ ${s.name} crashed (exit code ${code})`);
      r.crashes = r.crashes.filter(t => t > Date.now() - 600e3);
      if (s.autoRestart && r.crashes.length < 3) {
        r.crashes.push(Date.now());
        panelLog(s.id, 'Restarting after the crash in 10 seconds');
        setTimeout(() => start(s).catch(() => {}), 10000);
      } else if (s.autoRestart) panelLog(s.id, 'Crashed 3 times in 10 minutes. Not restarting again.');
    }
  });
}

/** Ask the server to stop and wait until it has. */
export function stop(s) {
  const r = rt(s.id);
  if (!r.proc) return Promise.resolve();
  const done = new Promise(res => { const prev = r.exit; r.exit = () => { prev?.(); res(); }; });
  if (r.stopping) return done;
  r.stopping = true;
  setStatus(s.id, 'stopping');
  try { r.proc.stdin.write('stop\n'); } catch { /* closed */ }
  r.killTimer = setTimeout(() => {
    panelLog(s.id, 'Still running after 90 seconds. Forcing it to stop.');
    r.proc?.kill('SIGTERM');
    setTimeout(() => r.proc?.kill('SIGKILL'), 20000);
  }, 90000);
  return done;
}
export async function restart(s) { await stop(s); await start(s); }
export function kill(s) {
  const r = rt(s.id);
  if (!r.proc) return;
  r.stopping = true;
  r.proc.kill('SIGKILL');
}
export function command(s, cmd) {
  const r = rt(s.id);
  if (!r.proc) throw new HttpError(409, 'The server is not running');
  cmd = String(cmd).replace(/^\//, '').replace(/[\r\n]/g, ' ').slice(0, 1000);
  addLog(s.id, '> ' + cmd);
  r.proc.stdin.write(cmd + '\n');
}
export const isRunning = s => !!rt(s.id).proc;

/* ---------- resource usage (Linux /proc) ---------- */
const prev = new Map();
setInterval(() => {
  const out = [];
  for (const s of db.data.servers) {
    const r = rt(s.id);
    if (r.proc?.pid && process.platform === 'linux') {
      try {
        const stat = fs.readFileSync(`/proc/${r.proc.pid}/stat`, 'utf8').split(') ')[1].split(' ');
        const ticks = +stat[11] + +stat[12];
        const now = Date.now();
        const p = prev.get(s.id);
        if (p && p.pid === r.proc.pid) r.cpu = Math.round(((ticks - p.ticks) / 100) / ((now - p.t) / 1000) * 100);
        prev.set(s.id, { ticks, t: now, pid: r.proc.pid });
        const rss = fs.readFileSync(`/proc/${r.proc.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/);
        r.mem = rss ? +rss[1] * 1024 : 0;
      } catch { /* process just exited */ }
    }
    out.push({ id: s.id, status: r.status, cpu: r.cpu, mem: r.mem, players: [...r.players] });
  }
  bus.emit('stats', out);
}, 2000).unref();

/* ---------- disk ---------- */
const sizes = new Map();
export function diskUsage(id) {
  const c = sizes.get(id);
  if (c && c.t > Date.now() - 300e3) return c.v;
  const v = dirSize(serverDir(id));
  sizes.set(id, { v, t: Date.now() });
  return v;
}

/** Stop every running server, for panel shutdown. */
export async function stopAll() {
  await Promise.all(db.data.servers.filter(isRunning).map(s => stop(s)));
}
