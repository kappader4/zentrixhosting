import crypto from 'node:crypto';
import { db, persist, newToken } from './store.js';
import { HttpError, id } from './util.js';

export const ROLES = {
  Owner: ['*'],
  Admin: ['view', 'start', 'power', 'console', 'files', 'mods', 'backups', 'config', 'players', 'schedules', 'create'],
  Moderator: ['view', 'start', 'power', 'console', 'players'],
  Player: ['view', 'start'],
};

/* ---------- passwords ---------- */
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function checkPassword(pw, stored) {
  const [, salt, hash] = String(stored).split('$');
  if (!salt || !hash) return false;
  const h = crypto.scryptSync(String(pw), Buffer.from(salt, 'hex'), 64);
  return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex'));
}
export function validCredentials(username, password) {
  if (!/^[A-Za-z0-9_.-]{3,24}$/.test(username || '')) throw new HttpError(400, 'Username must be 3 to 24 letters, numbers, dots, dashes or underscores');
  if (String(password || '').length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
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
export function checkTotp(secret, code) {
  const step = Math.floor(Date.now() / 30000);
  return [-1, 0, 1].some(d => totp(secret, step + d) === String(code || '').replace(/\s/g, ''));
}

/* ---------- sign-in lockout ---------- */
const failures = new Map();
export function checkLock(key) {
  const f = failures.get(key);
  if (db.config.lockAfterFailures && f && f.until > Date.now()) throw new HttpError(429, 'Too many wrong passwords. Try again in 15 minutes.');
}
export function noteFailure(key) {
  const f = failures.get(key) || { n: 0, until: 0 };
  f.n++;
  if (f.n >= 5) { f.until = Date.now() + 15 * 60000; f.n = 0; }
  failures.set(key, f);
}
export const clearFailures = key => failures.delete(key);

/* ---------- sessions ---------- */
export function createSession(user, remember) {
  const token = newToken();
  const days = remember ? db.config.sessionDays || 30 : 1;
  db.data.sessions[token] = { userId: user.id, expires: Date.now() + days * 864e5 };
  persist();
  return { token, maxAge: days * 864e5 };
}
export function userFromToken(token) {
  const s = token && db.data.sessions[token];
  if (!s) return null;
  if (s.expires < Date.now()) { delete db.data.sessions[token]; persist(); return null; }
  return db.data.users.find(u => u.id === s.userId) || null;
}
export function dropSessions(userId) {
  for (const [t, s] of Object.entries(db.data.sessions)) if (s.userId === userId) delete db.data.sessions[t];
  persist();
}
export function parseCookies(header = '') {
  return Object.fromEntries(header.split(';').map(p => p.trim().split('=')).filter(p => p[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
}

/* ---------- permissions ---------- */
export function can(user, perm, serverId) {
  if (!user) return false;
  if (user.role === 'Owner') return true;
  const perms = ROLES[user.role] || [];
  if (serverId && !(user.servers || []).includes(serverId)) return false;
  return perms.includes(perm);
}
export function need(user, perm, serverId) {
  if (!can(user, perm, serverId)) throw new HttpError(403, 'You do not have permission for that');
}
export const publicUser = u => u && ({ id: u.id, username: u.username, role: u.role, servers: u.servers, totp: !!u.totp, lastSeen: u.lastSeen, createdAt: u.createdAt });

export function createUser({ username, password, role, servers = [] }) {
  validCredentials(username, password);
  const u = { id: id(10), username, pass: hashPassword(password), role, servers, createdAt: Date.now(), lastSeen: null, totp: null };
  db.data.users.push(u);
  persist();
  return u;
}
