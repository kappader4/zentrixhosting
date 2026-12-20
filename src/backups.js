/** Backups are written and kept by the panel, so a game server cannot read, change or delete them. */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { DIRS, logActivity } from './store.js';
import { HttpError } from './util.js';
import { isRunning, stop, start, panelLog, fetchStream, upload } from './games.js';
import { notify } from './notify.js';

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

const gb = n => (n / 1024 ** 3).toFixed(2) + ' GB';
/** Keep some disk free: a server must not be able to fill up the panel's disk through its backups. */
function checkSpace() {
  if (!fs.existsSync(DIRS.backups)) throw new HttpError(409, 'The drive for backups is not connected');
  const st = fs.statfsSync(DIRS.backups);
  if (st.bavail * st.bsize < 3 * 1024 ** 3) throw new HttpError(409, 'Less than 3 GB of disk space is left. Delete old backups first.');
}

/** Make a .tar.gz of the server folder. kind: auto or manual (or a label). */
export async function create(s, kind = 'manual') {
  if (busy.has(s.id)) throw new HttpError(409, 'A backup is already running for this server');
  busy.add(s.id);
  const name = `${kind}-${stamp()}`;
  const out = path.join(bdir(s.id), name + '.tar.gz');
  try {
    checkSpace();
    await fsp.mkdir(bdir(s.id), { recursive: true });
    panelLog(s.id, `Backup ${name} started`);
    let n = 0;
    await pipeline(await fetchStream(s, '/backup'), async function* (src) {
      for await (const d of src) { if ((n += d.length) > 2 ** 28) { n = 0; checkSpace(); } yield d; }
    }, fs.createWriteStream(out + '.part'));
    await fsp.rename(out + '.part', out);
    const size = fs.statSync(out).size;
    panelLog(s.id, `Backup ${name} finished (${gb(size)})`);
    logActivity(`Backup of ${s.name} finished`, s.id);
    notify('backup', `💾 Backup of ${s.name} finished (${gb(size)})`);
    prune(s);
    return name;
  } catch (e) {
    await fsp.rm(out + '.part', { force: true });
    throw e;
  } finally { busy.delete(s.id); }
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
  await upload(s, '/restore', fs.createReadStream(f));
  panelLog(s.id, `Restored backup ${name}`);
  logActivity(`${s.name} restored from ${name}`, s.id);
  if (wasRunning) await start(s);
}

export async function remove(s, name) { await fsp.rm(file(s, name), { force: true }); }
export const removeAll = s => fsp.rm(bdir(s.id), { recursive: true, force: true });
export const isBusy = s => busy.has(s.id);
