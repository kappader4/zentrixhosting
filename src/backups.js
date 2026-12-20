import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { DIRS, logActivity } from './store.js';
import { run, sleep, HttpError } from './util.js';
import { serverDir, isRunning, command, stop, start, panelLog } from './servers.js';
import { notify } from './notify.js';

// Git for Windows ships a GNU tar that reads C: as a remote host; use Windows' own tar there.
const TAR = process.platform === 'win32' ? 'C:\\Windows\\System32\\tar.exe' : 'tar';
const bdir = id => path.join(DIRS.backups, id);
const busy = new Set();

export function list(s) {
  try {
    return fs.readdirSync(bdir(s.id)).filter(f => f.endsWith('.tar.gz')).map(f => {
      const st = fs.statSync(path.join(bdir(s.id), f));
      return { name: f.replace(/\.tar\.gz$/, ''), size: st.size, at: st.mtimeMs, auto: f.startsWith('auto-') };
    }).sort((a, b) => b.at - a.at);
  } catch { return []; }
}

export function file(s, name) {
  if (!/^[\w.-]+$/.test(name)) throw new HttpError(400, 'Bad backup name');
  const f = path.join(bdir(s.id), name + '.tar.gz');
  if (!fs.existsSync(f)) throw new HttpError(404, 'No such backup');
  return f;
}

const stamp = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`; };

/** Make a .tar.gz of the server folder. kind: auto or manual (or a label). */
export async function create(s, kind = 'manual') {
  if (busy.has(s.id)) throw new HttpError(409, 'A backup is already running for this server');
  busy.add(s.id);
  const name = `${kind}-${stamp()}`;
  const out = path.join(bdir(s.id), name + '.tar.gz');
  await fsp.mkdir(bdir(s.id), { recursive: true });
  const live = isRunning(s);
  try {
    panelLog(s.id, `Backup ${name} started`);
    if (live) { command(s, 'save-off'); command(s, 'save-all'); await sleep(5000); }
    const ex = ['--exclude=./.zentrix', '--exclude=./logs', '--exclude=./crash-reports'];
    if (s.backup?.includeMods === false) ex.push('--exclude=./mods', '--exclude=./libraries');
    const code = await run(TAR, ['-czf', out, ...ex, '-C', serverDir(s.id), '.']);
    // tar exits 1 when files changed while reading; the archive is still usable
    if (code > 1) { await fsp.rm(out, { force: true }); throw new Error(`tar failed (exit code ${code})`); }
    const size = fs.statSync(out).size;
    panelLog(s.id, `Backup ${name} finished (${(size / 1024 ** 3).toFixed(2)} GB)`);
    logActivity(`Backup of ${s.name} finished`, s.id);
    notify('backup', `💾 Backup of ${s.name} finished (${(size / 1024 ** 3).toFixed(2)} GB)`);
    prune(s);
    return name;
  } finally {
    if (live && isRunning(s)) command(s, 'save-on');
    busy.delete(s.id);
  }
}

function prune(s) {
  const keep = Math.max(1, +(s.backup?.keep || 10));
  for (const b of list(s).filter(b => b.auto).slice(keep)) fs.rmSync(path.join(bdir(s.id), b.name + '.tar.gz'), { force: true });
}

/** Restore a backup. The server is stopped and the current state is backed up first. */
export async function restore(s, name) {
  const f = file(s, name);
  const wasRunning = isRunning(s);
  if (wasRunning) await stop(s);
  await create(s, 'before-restore');
  const dir = serverDir(s.id);
  for (const n of await fsp.readdir(dir)) if (n !== '.zentrix') await fsp.rm(path.join(dir, n), { recursive: true, force: true });
  const code = await run(TAR, ['-xzf', f, '-C', dir]);
  if (code !== 0) throw new Error(`Restore failed (tar exit code ${code})`);
  panelLog(s.id, `Restored backup ${name}`);
  logActivity(`${s.name} restored from ${name}`, s.id);
  if (wasRunning) await start(s);
}

export async function remove(s, name) { await fsp.rm(file(s, name), { force: true }); }
export const isBusy = s => busy.has(s.id);
