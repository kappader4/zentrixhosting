import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { promisify } from 'node:util';
import { DATA, db, persist, newToken } from './store.js';
import { HttpError, id } from './util.js';

export const ROLES = {
  Owner: ['*'],
  Admin: ['view', 'start', 'power', 'console', 'files', 'mods', 'backups', 'config', 'players', 'schedules'],
  Moderator: ['view', 'start', 'power', 'console', 'players'],
  Player: ['view', 'start'],
};

/* ---------- passwords ---------- */
const scrypt = promisify(crypto.scrypt);
const COST = { N: 32768, p: 3 };
let hashing = 0;
/** Hash off the main thread, and refuse to queue without limit so a flood cannot stall the game servers. */
async function derive(pw, salt, N, p) {
  if (hashing >= 16) throw new HttpError(503, 'The panel is busy. Try again in a moment.');
  hashing++;
  try { return await scrypt(String(pw), salt, 64, { N, r: 8, p, maxmem: 128 * 1024 * 1024 }); } finally { hashing--; }
}
export async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return `scrypt$${COST.N}$${COST.p}$${salt.toString('hex')}$${(await derive(pw, salt, COST.N, COST.p)).toString('hex')}`;
}
const NOBODY = `scrypt$${COST.N}$${COST.p}$${'00'.repeat(16)}$${'00'.repeat(64)}`;
export const isOldHash = stored => stored.split('$').length === 3;
/** With no stored hash this still does the full work, so timing does not reveal which usernames exist. */
export async function checkPassword(pw, stored = NOBODY) {
  const parts = stored.split('$');
  const [N, p, salt, hash] = isOldHash(stored) ? [16384, 1, parts[1], parts[2]] : [+parts[1], +parts[2], parts[3], parts[4]];
  const h = await derive(String(pw).slice(0, 200), Buffer.from(salt, 'hex'), N, p);
  return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex')) && stored !== NOBODY;
}
export function validPassword(password, username) {
  if (typeof password !== 'string' || password.length < 10) throw new HttpError(400, 'Password must be at least 10 characters');
  if (password.length > 200) throw new HttpError(400, 'Password must be at most 200 characters');
  if (new Set(password).size < 5 || password.toLowerCase().includes(String(username).toLowerCase())) throw new HttpError(400, 'That password is too easy to guess. Do not use your username or repeat the same few characters.');
}
export function validUsername(username) {
  if (typeof username !== 'string' || !/^[A-Za-z0-9_.-]{3,24}$/.test(username)) throw new HttpError(400, 'Username must be 3 to 24 letters, numbers, dots, dashes or underscores');
}
export function nameFree(username) {
  if (db.data.users.some(u => u.username.toLowerCase() === username.toLowerCase())) throw new HttpError(409, 'That username is taken');
}

/* ---------- TOTP (authenticator app codes) ---------- */
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  const bytes = crypto.randomBytes(20);
  let bits = '', out = '';
  for (const b of bytes) bits += b.toString(2).padStart(8, '0');
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}
function b32decode(s) {
  let bits = '';
  for (const c of s.replace(/=+$/, '').toUpperCase()) bits += B32.indexOf(c).toString(2).padStart(5, '0');
  const out = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) out.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(out);
}
function totp(secret, step) {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', b32decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}
/** Returns the time step the code belongs to, or 0. Codes at or before step `after` were already used. */
export function checkTotp(secret, code, after = 0) {
  const now = Math.floor(Date.now() / 30000);
  return [now - 1, now, now + 1].find(s => s > after && totp(secret, s) === String(code || '').replace(/\s/g, '')) || 0;
}

/* ---------- limits on guessing and flooding ---------- */
const MIN = 60000;
const buckets = new Map();
/** Address to count by. One IPv6 user controls a whole /64, so count that as one. */
export function ipKey(ip = '') {
  ip = ip.replace(/^::ffff:(?=\d+\.)/, '').replace(/%.*$/, '');
  if (!net.isIPv6(ip)) return ip;
  const [a, b = ''] = ip.split('::');
  const left = a.split(':').filter(Boolean), right = b.split(':').filter(Boolean);
  const full = ip.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return full.slice(0, 4).map(x => parseInt(x, 16).toString(16)).join(':');
}
/** Count one try under key. Throws once there were more than max tries with no pause of `minutes`. */
export function limit(key, max, minutes, message) {
  const now = Date.now();
  if (buckets.size > 20000) for (const [k, b] of buckets) if (b.until < now || buckets.size > 20000) buckets.delete(k);
  const b = buckets.get(key);
  if (b && b.until > now) {
    if (b.n >= max) throw new HttpError(429, message || `Too many tries. Wait ${Math.ceil((b.until - now) / MIN)} minutes and try again.`);
    b.n++; b.until = now + minutes * MIN;
  } else buckets.set(key, { n: 1, until: now + minutes * MIN });
}
export const clearLimit = key => buckets.delete(key);

/* ---------- sessions ---------- */
// Only a hash of each session token is stored, so a leaked data.json or backup of it cannot be used to sign in.
const tokenKey = t => crypto.createHash('sha256').update(String(t)).digest('hex');
export function createSession(user, remember) {
  for (const [k, s] of Object.entries(db.data.sessions)) if (s.expires < Date.now()) delete db.data.sessions[k];
  const token = newToken();
  const days = remember ? db.config.sessionDays || 30 : 1;
  db.data.sessions[tokenKey(token)] = { userId: user.id, expires: Date.now() + days * 864e5 };
  persist();
  return { token, maxAge: days * 864e5 };
}
export function userFromToken(token) {
  const s = token && db.data.sessions[tokenKey(token)];
  if (!s || s.expires < Date.now()) return null;
  return db.data.users.find(u => u.id === s.userId && !u.banned) || null;
}
export function dropSession(token) { if (token) { delete db.data.sessions[tokenKey(token)]; persist(); } }
/** Sign a user out everywhere, except the session holding `keep`. */
export function dropSessions(userId, keep) {
  const k = keep && tokenKey(keep);
  for (const [t, s] of Object.entries(db.data.sessions)) if (s.userId === userId && t !== k) delete db.data.sessions[t];
  persist();
}
export function parseCookies(header = '') {
  const out = {};
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* not a cookie of ours */ }
  }
  return out;
}

/* ---------- permissions ---------- */
const ALL = [...ROLES.Admin, 'delete'];
/** Friends (not Owner or Admin) get one server of their own, with limits. */
export const limited = user => !['Owner', 'Admin'].includes(user.role);
/** What user may do on server s. Whoever made a server may do everything on it. Others see it only if
 *  they are Owner or Admin, or if the owner gave them access. */
export function permsOn(user, s) {
  if (!user || !s) return [];
  if (user.role === 'Owner' || s.ownerId === user.id) return ALL;
  if (user.role === 'Admin' || (user.servers || []).includes(s.id)) return ROLES[user.role] || [];
  return [];
}
export const can = (user, perm, serverId) => permsOn(user, db.data.servers.find(s => s.id === serverId)).includes(perm);
export function need(user, perm, serverId) {
  if (!can(user, perm, serverId)) throw new HttpError(403, 'You do not have permission for that');
}
export const publicUser = u => u && ({ id: u.id, username: u.username, role: u.role, servers: u.servers, email: u.email || '', emailVerified: !!u.emailVerified, banned: u.banned || null, totp: !!u.totp, lastSeen: u.lastSeen, createdAt: u.createdAt });

/** Check a new name and password and hash the password. Hashing takes time, so addUser checks the name again. */
export async function prepare({ username, password }, free = true) {
  validUsername(username);
  validPassword(password, username);
  if (free) nameFree(username);
  return { username, pass: await hashPassword(password) };
}
export function addUser({ username, pass, email, role, servers = [] }) {
  nameFree(username);
  const u = { id: id(10), username, pass, email, emailVerified: false, emailOk: true, role, servers, createdAt: Date.now(), lastSeen: null, totp: null };
  db.data.users.push(u);
  persist();
  return u;
}

/* ---------- registration: people ask, the owner decides ---------- */
const WEEK = 7 * 864e5, MAX_REQUESTS = 50;
export function openRequests() {
  const fresh = db.data.requests.filter(r => r.createdAt > Date.now() - WEEK);
  if (fresh.length !== db.data.requests.length) { db.data.requests = fresh; persist(); }
  return fresh;
}
export const requestsFull = () => openRequests().length >= MAX_REQUESTS;
/** Says nothing about names that are taken: the owner sees that and can pick another one when approving. */
export function addRequest({ username, pass, email, emailVerified, note }) {
  if (requestsFull()) throw new HttpError(503, 'Too many people are waiting for approval. Ask the owner for an invite link.');
  if (emailVerified) db.data.requests = db.data.requests.filter(r => r.email !== email); // asking again replaces the first try
  db.data.requests.push({ id: id(10), username, pass, email, emailVerified, note, createdAt: Date.now() });
  persist();
}
export function getRequest(rid) {
  const r = openRequests().find(x => x.id === rid);
  if (!r) throw new HttpError(404, 'That request is gone');
  return r;
}
export function takeRequest(rid) {
  const r = getRequest(rid);
  db.data.requests = db.data.requests.filter(x => x !== r);
  persist();
  return r;
}

/* ---------- setup code: proves that whoever creates the owner account controls this machine ---------- */
const codeFile = path.join(DATA, 'setup-code');
export function setupCode() {
  try { return fs.readFileSync(codeFile, 'utf8').trim(); } catch { /* first start */ }
  const code = id(12).toUpperCase().match(/.{4}/g).join('-');
  fs.writeFileSync(codeFile, code + '\n', { mode: 0o600 });
  return code;
}
export function checkSetupCode(given) {
  const norm = s => crypto.createHash('sha256').update(String(s || '').replace(/[^0-9a-f]/gi, '').toUpperCase()).digest();
  if (!crypto.timingSafeEqual(norm(given), norm(setupCode()))) throw new HttpError(403, 'That setup code is not right. The installer shows it.');
}
export const dropSetupCode = () => fs.rmSync(codeFile, { force: true });
