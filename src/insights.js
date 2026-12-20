/** For the owner: who visits the panel, from where, for how long, and how well it runs. Kept for 90 days, on this machine only. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import readline from 'node:readline';
import zlib from 'node:zlib';
import { DATA, db, persist } from './store.js';
import { download } from './util.js';

const DAY = 864e5, KEEP = 90 * DAY, GAP = 30 * 60000, BEAT = 30000, MAX_VISITS = 5000;
const dayOf = (t = Date.now()) => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };
const I = () => db.insights;

/* ---------- visits ---------- */
const current = new Map(); // session -> its visit
const key = token => crypto.createHash('sha256').update(String(token)).digest('hex');
function device(ua = '') {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'Unknown device';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return br ? `${br}, ${os}` : os;
}
function add(v) {
  const list = I().visits;
  list.push(v);
  if (list.length > MAX_VISITS) list.splice(0, list.length - MAX_VISITS);
  persist('insights');
  return v;
}
/** A signed-in user opened the page. */
export function visit(token, user, ip, ua) {
  const k = key(token), now = Date.now(), v = current.get(k);
  if (v && v.ip === ip && now - v.last < GAP) { v.last = now; return; }
  if (current.size > 1000) current.clear();
  current.set(k, add({ userId: user.id, ip, device: device(String(ua).slice(0, 500)), start: now, last: now, ms: 0 }));
}
/** The page is open and visible right now. The browser says so every 30 seconds; more often does not count. */
export function beat(token) {
  const k = key(token), now = Date.now();
  let v = current.get(k);
  if (!v) return;
  if (now - v.last > GAP) { v = add({ ...v, start: now, last: now, ms: 0 }); current.set(k, v); }
  if (now - (v.beat || 0) < BEAT * 0.9) return;
  Object.defineProperty(v, 'beat', { value: now, writable: true, configurable: true }); // not saved
  v.ms += BEAT; v.last = now;
  persist('insights');
}
export function forget(userId) { I().visits = I().visits.filter(v => v.userId !== userId); persist('insights'); }

/* ---------- how the panel performs ---------- */
export function measure(req, res, next) {
  const t = process.hrtime.bigint(), url = req.originalUrl.split('?')[0];
  res.on('finish', () => {
    const d = I().days[dayOf()] ||= { req: 0, ms: 0, timed: 0, slow: 0, err: 0, badLogins: 0 };
    d.req++;
    if (res.statusCode >= 500) d.err++;
    if (url === '/api/login' && res.statusCode === 401) d.badLogins++;
    // Uploads, downloads and searches on other sites say nothing about how fast this panel is.
    if (!/\/(download|import|write|browse|meta|login|setup|power|restore|install|update|check)\b/.test(url)) {
      const ms = Number(process.hrtime.bigint() - t) / 1e6;
      d.ms += ms; d.timed++;
      if (ms > 1000) d.slow++;
    }
    persist('insights');
  });
  next();
}

/* ---------- countries: looked up in a list on this machine, so no address is sent to anyone ---------- */
let v4 = null, v6 = null;
const num4 = ip => ip.split('.').reduce((a, b) => a * 256 + +b, 0);
/** The first half of an IPv6 address as a number. */
function num6(ip) {
  const [a, b] = ip.split('::'), left = a.split(':').filter(Boolean);
  const right = b === undefined ? [] : b.split(':').filter(Boolean);
  const full = b === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return full.slice(0, 4).reduce((n, x) => n * 65536n + BigInt(parseInt(x, 16) || 0), 0n);
}
const find = (t, n) => { let lo = 0, hi = t.at.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (t.at[m] <= n) lo = m; else hi = m - 1; } return t.cc[lo]; };
export function country(ip) {
  if (/^(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|::1$|f[cde])/i.test(ip)) return 'home';
  const cc = net.isIPv4(ip) ? v4 && find(v4, num4(ip)) : net.isIPv6(ip) ? v6 && find(v6, num6(ip)) : null;
  return /^[A-Z]{2}$/.test(cc) && cc !== 'ZZ' ? cc : null;
}
export async function loadCountries(file) {
  const a4 = [], c4 = [], a6 = [], c6 = [], seen = new Map();
  for await (const l of readline.createInterface({ input: fs.createReadStream(file).pipe(zlib.createGunzip()) })) {
    const [from, , raw] = l.split(',');
    if (!raw) continue;
    if (!seen.has(raw)) seen.set(raw, raw.trim());
    const cc = seen.get(raw);
    if (from.includes(':')) { const n = num6(from); if (a6.at(-1) !== n) { a6.push(n); c6.push(cc); } } else { a4.push(num4(from)); c4.push(cc); }
  }
  if (a4.length) v4 = { at: Uint32Array.from(a4), cc: c4 };
  if (a6.length) v6 = { at: BigUint64Array.from(a6), cc: c6 };
}
async function refresh() {
  const file = path.join(DATA, 'countries.csv.gz');
  try {
    const age = fs.existsSync(file) ? Date.now() - fs.statSync(file).mtimeMs : Infinity;
    if (age > 35 * DAY) {
      const d = new Date(), last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - 1, 1)), ym = x => x.toISOString().slice(0, 7);
      const from = m => download(`https://download.db-ip.com/free/dbip-country-lite-${m}.csv.gz`, file);
      await from(ym(d)).catch(() => from(ym(last))); // on the first of a month the new list can be missing
      v4 = null;
    }
    if (!v4) await loadCountries(file);
  } catch (e) { console.error(`No country list: ${e.message}`); }
}
export function start() {
  const tidy = () => {
    const old = Date.now() - KEEP, first = dayOf(old);
    I().visits = I().visits.filter(v => v.last > old);
    for (const d of Object.keys(I().days)) if (d < first) delete I().days[d];
    persist('insights');
    refresh();
  };
  tidy();
  setInterval(tidy, DAY).unref();
}

/* ---------- what the owner sees ---------- */
export function report() {
  const now = Date.now(), month = I().visits.filter(v => v.last > now - 30 * DAY);
  const people = db.data.users.map(u => {
    const mine = month.filter(v => v.userId === u.id), latest = mine.at(-1);
    return { id: u.id, username: u.username, visits: mine.length, ms: mine.reduce((a, v) => a + v.ms, 0), last: latest?.last || null, country: latest ? country(latest.ip) : null, ip: latest?.ip || '', device: latest?.device || '' };
  });
  const name = new Map(db.data.users.map(u => [u.id, u.username]));
  const recent = I().visits.slice(-100).reverse().map(v => ({ username: name.get(v.userId) || '', ip: v.ip, country: country(v.ip), device: v.device, start: v.start, ms: v.ms, now: now - v.last < 2 * BEAT }));
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = dayOf(now - i * DAY), x = I().days[d] || {}, on = I().visits.filter(v => dayOf(v.start) === d);
    return { day: d, people: new Set(on.map(v => v.userId)).size, visits: on.length, ms: on.reduce((a, v) => a + v.ms, 0), req: x.req || 0, avg: x.timed ? x.ms / x.timed : 0, slow: x.slow || 0, err: x.err || 0, badLogins: x.badLogins || 0 };
  });
  return { people, recent, days, countries: !!v4 };
}
