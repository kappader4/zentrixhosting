import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import AdmZip from 'adm-zip';

export const VERSION = '0.3.0';
export const UA = `kappader4/zentrixhosting/${VERSION} (github.com/kappader4/zentrixhosting)`;

export const sleep = ms => new Promise(r => setTimeout(r, ms));

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function request(url, opts = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...opts, headers: { 'User-Agent': UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 60000) });
      if (res.status >= 500 || res.status === 429) { last = new HttpError(res.status, `${res.status} from ${new URL(url).host}`); await sleep(1000 * (i + 1)); continue; }
      return res;
    } catch (e) { last = e; await sleep(1000 * (i + 1)); }
  }
  throw last;
}

export async function getJSON(url, opts = {}) {
  const res = await request(url, opts);
  if (!res.ok) throw new HttpError(res.status, `${res.status} from ${new URL(url).host}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

export async function postJSON(url, body, opts = {}) {
  return getJSON(url, { ...opts, method: 'POST', body: JSON.stringify(body), headers: { 'Content-Type': 'application/json', ...(opts.headers || {}) } });
}

/** Download url to dest. Verifies sha1 when given. */
export async function download(url, dest, { headers, sha1, sha256, sha512 } = {}) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  for (let i = 0; i < 3; i++) {
    const res = await request(url, { headers, timeout: 15 * 60000 });
    if (!res.ok) throw new HttpError(res.status, `Download failed (${res.status}): ${url}`);
    const tmp = dest + '.part';
    await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
    if (sha1 && (await hashFile(tmp, 'sha1')) !== sha1.toLowerCase()) { await fsp.rm(tmp, { force: true }); continue; }
    if (sha256 && (await hashFile(tmp, 'sha256')) !== sha256.toLowerCase()) { await fsp.rm(tmp, { force: true }); continue; }
    if (sha512 && !sha1 && (await hashFile(tmp, 'sha512')) !== sha512.toLowerCase()) { await fsp.rm(tmp, { force: true }); continue; }
    await fsp.rename(tmp, dest);
    return dest;
  }
  throw new Error(`Checksum did not match after 3 tries: ${url}`);
}

export function hashFile(file, algo = 'sha1') {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash(algo);
    fs.createReadStream(file).on('data', d => h.update(d)).on('end', () => resolve(h.digest('hex'))).on('error', reject);
  });
}

/** Run fn over items with at most n at once. */
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); }
  }));
  return out;
}

/** Join a user-supplied relative path onto root, refusing anything that escapes root. */
export function safeJoin(root, rel = '') {
  const clean = String(rel).replace(/\\/g, '/').replace(/^\/+/, '');
  const full = path.resolve(root, clean);
  const r = path.resolve(root);
  if (full !== r && !full.startsWith(r + path.sep)) throw new HttpError(400, 'Path is outside the server folder');
  return full;
}

/** Run a command, streaming each output line to onLine. Resolves with exit code. */
export function run(cmd, args, { cwd, onLine, env } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, windowsHide: true });
    const feed = d => String(d).split(/\r?\n/).filter(Boolean).forEach(l => onLine?.(l));
    p.stdout.on('data', feed); p.stderr.on('data', feed);
    p.on('error', reject);
    p.on('close', code => resolve(code));
  });
}

/** Extract a zip. With prefix, only entries under that folder are extracted (prefix stripped). */
export function extractZip(zipFile, destDir, prefix = '') {
  const zip = new AdmZip(zipFile);
  let count = 0;
  for (const e of zip.getEntries()) {
    let name = e.entryName.replace(/\\/g, '/');
    if (prefix) { if (!name.startsWith(prefix + '/')) continue; name = name.slice(prefix.length + 1); }
    if (!name || e.isDirectory) continue;
    const out = safeJoin(destDir, name);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, e.getData());
    count++;
  }
  return count;
}

export function readZipJSON(zipFile, name) {
  const zip = new AdmZip(zipFile);
  const e = zip.getEntry(name);
  return e ? JSON.parse(e.getData().toString('utf8')) : null;
}

/** If dir contains exactly one folder and nothing else, move its contents up. */
export async function flatten(dir) {
  const items = (await fsp.readdir(dir)).filter(n => !n.startsWith('__MACOSX'));
  if (items.length !== 1) return;
  const only = path.join(dir, items[0]);
  if (!(await fsp.stat(only)).isDirectory()) return;
  for (const n of await fsp.readdir(only)) await fsp.rename(path.join(only, n), path.join(dir, n));
  await fsp.rm(only, { recursive: true, force: true });
}

export function readProps(file) {
  const props = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
      if (!line || line.startsWith('#')) continue;
      const i = line.indexOf('=');
      if (i > 0) props[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  } catch { /* no file yet */ }
  return props;
}

export function writeProps(file, changes) {
  let lines = [];
  try { lines = fs.readFileSync(file, 'utf8').split(/\r?\n/); } catch { lines = ['#Minecraft server properties']; }
  const left = { ...changes };
  lines = lines.map(l => {
    const i = l.indexOf('=');
    if (l.startsWith('#') || i < 0) return l;
    const k = l.slice(0, i).trim();
    if (k in left) { const v = left[k]; delete left[k]; return `${k}=${v}`; }
    return l;
  });
  for (const [k, v] of Object.entries(left)) lines.push(`${k}=${v}`);
  fs.writeFileSync(file, lines.filter((l, i, a) => l || i < a.length - 1).join('\n') + '\n');
}

export const id = (n = 8) => crypto.randomBytes(n).toString('hex').slice(0, n);

export function dirSize(dir) {
  let total = 0;
  const walk = d => {
    let list = [];
    try { list = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p); else { try { total += fs.statSync(p).size; } catch { /* gone */ } }
    }
  };
  walk(dir);
  return total;
}
