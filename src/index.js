import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import os from 'node:os';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';

import { db, persist, persistNow, logActivity, newToken } from './store.js';
import { HttpError, VERSION } from './util.js';
import * as auth from './auth.js';
import * as mail from './mail.js';
import * as insights from './insights.js';
import * as srv from './games.js';
import { shape, cleanMod } from './shape.js';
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
// With HTTPS the proxy reaches us over a private socket instead of a port. Mods can connect to any port on
// this machine, so on a port nobody is believed about who they are (X-Forwarded-For).
const SOCKET = process.env.ZENTRIX_SOCKET || '';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', SOCKET || process.env.ZENTRIX_TRUST_PROXY === '1' ? (addr, i) => i === 0 : false);
app.use((req, res, next) => {
  res.set({
    'X-Frame-Options': 'DENY', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin',
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
  });
  if (req.secure) res.set('Strict-Transport-Security', 'max-age=31536000');
  if (req.path.startsWith('/api')) res.set('Cache-Control', 'no-store');
  next();
});
app.use(express.static(path.join(ROOT, 'public'), { index: false }));
app.use('/api', insights.measure, express.json({ limit: '1mb' }));

/* ---------- auth middleware ---------- */
const COOKIE = 'zx_session';
app.use('/api', (req, res, next) => {
  req.body ??= {};
  req.ipKey = auth.ipKey(req.ip);
  req.token = auth.parseCookies(req.headers.cookie)[COOKIE];
  req.user = auth.userFromToken(req.token);
  if (req.user) req.user.lastSeen = Date.now();
  auth.limit(`api|${req.user?.id || req.ipKey}|${Math.floor(Date.now() / 60000)}`, req.user ? 1200 : 240, 1, 'Too many requests. Wait a minute.');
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
  if (req.user) insights.visit(req.token, req.user, req.ip?.replace(/^::ffff:(?=\d+\.)/, '') || '', req.get('user-agent') || '');
  const extra = req.user ? { address: db.config.publicAddress || system.publicIp() || system.info().ips[0] || 'your-server-ip', maxRam: maxRam(req.user), nextPort: srv.nextPort(), curseforge: cf.hasKey(), requests: req.user.role === 'Owner' ? auth.openRequests().length : 0 } : { registration: !!db.config.registration };
  res.json({ needsSetup: !db.data.users.length, user: auth.publicUser(req.user), panelName: db.config.panelName, version: VERSION, ...extra });
});

/** GB of memory this person may give a server. */
function maxRam(u) {
  const all = Math.max(1, Math.floor(os.totalmem() / 1024 ** 3));
  return auth.limited(u) ? Math.min(all, db.config.friendRam) : all;
}

/** Sign u in on this browser. A fresh token every time, so a token planted beforehand is worthless. */
function signIn(req, res, u, remember) {
  auth.dropSession(req.token);
  const { token, maxAge } = auth.createSession(u, remember);
  setCookie(req, res, token, maxAge);
  res.json({ user: auth.publicUser(u) });
}
/** The password is right. Now the email: ask for one if the account has none, then for the code sent to it. */
async function finishLogin(req, res, u, remember) {
  if (!mail.mailOn() && u.email) return signIn(req, res, u, remember);
  const { pass } = u;
  const t = mail.ticket({
    kind: 'login', userId: u.id, fixed: u.emailVerified || (u.emailOk && !!u.email),
    valid: () => db.data.users.includes(u) && u.pass === pass && !u.banned,
    done: (q, r, email) => {
      if (email && !u.emailVerified && !u.emailOk && u.role !== 'Owner') return holdEmail(u, email, q.ipKey);
      if (email) confirmEmail(u, email);
      signIn(q, r, u, remember);
    },
  });
  if (!u.email) return res.json({ ticket: t.id, needEmail: true });
  res.json(await mail.sendCode(t, u.email, req.ipKey));
}
/** Whoever proves they can read an address gets it. Nobody can block one by just typing it in somewhere. */
function confirmEmail(u, email) {
  emailFree(u, email);
  for (const x of db.data.users) if (x !== u && x.email === email) Object.assign(x, { email: '', emailOk: false });
  Object.assign(u, { email, emailVerified: true, emailOk: true });
  delete u.emailAsks;
  persist();
}
function emailFree(u, email) {
  if (db.data.users.some(x => x !== u && x.emailVerified && x.email === email)) throw new HttpError(409, 'Another account already uses that email address');
}
/** Someone with the password adds the first address to an older account. That could be a thief, so the owner decides. */
function holdEmail(u, email, ip) {
  emailFree(u, email);
  const asks = (u.emailAsks || []).filter(a => a.email !== email);
  u.emailAsks = [...asks, { email, ip, at: Date.now() }].slice(-5);
  logActivity(`${u.username} wants to use a new email address. Confirm it under Friends & users.`);
  throw new HttpError(403, 'Almost done. The owner of this panel now has to confirm that this address is yours. Then sign in again.');
}
const signupLimit = req => auth.limit(`signup|${req.ipKey}`, 10, 60);
const notSetUp = () => { if (db.data.users.length) throw new HttpError(409, 'The panel is already set up'); };

app.post('/api/setup', async (req, res) => {
  notSetUp();
  signupLimit(req);
  auth.checkSetupCode(req.body.code);
  const email = mail.validEmail(req.body.email);
  const who = await auth.prepare(req.body);
  notSetUp(); // someone else may have finished while we were hashing
  const u = auth.addUser({ ...who, email, role: 'Owner' });
  auth.dropSetupCode();
  logActivity(`${u.username} set up the panel`);
  signIn(req, res, u, true);
});

app.post('/api/login', async (req, res) => {
  const { username = '', password = '', code, remember } = req.body;
  const name = String(username).trim().toLowerCase().slice(0, 200);
  const byEmail = name.includes('@') ? db.data.users.filter(x => x.email === name) : [];
  const u = db.data.users.find(x => x.username.toLowerCase() === name) || byEmail.find(x => x.emailVerified) || (byEmail.length === 1 ? byEmail[0] : undefined);
  const key = `login|${u?.id || name}|${req.ipKey}`; // the same count for the name and the email
  // Counted before checking, so many tries at once cannot slip past the limit.
  auth.limit(`login|${req.ipKey}`, 30, 15);
  if (db.config.lockAfterFailures) auth.limit(key, 5, 15, 'Too many wrong passwords. Try again in 15 minutes.');
  const waiting = !u && auth.openRequests().find(x => x.username.toLowerCase() === name || x.email === name);
  if (!await auth.checkPassword(password, (u || waiting)?.pass)) throw new HttpError(401, 'Wrong email, username or password');
  auth.clearLimit(key);
  if (waiting) throw new HttpError(403, 'Your account is waiting for the owner to approve it');
  if (u.banned) throw new HttpError(403, 'This account is banned from the panel');
  if (u.totp) {
    if (!code) return res.json({ needCode: true });
    useTotp(u, code);
  }
  if (auth.isOldHash(u.pass)) u.pass = await auth.hashPassword(password);
  await finishLogin(req, res, u, remember !== false);
});
/** Where the rest of any email check happens: at sign-in, when changing the address, and when setting up mail. */
const ticketOf = req => {
  auth.limit(`ticket|${req.ipKey}`, 60, 15);
  const t = mail.find(req.body.ticket);
  if (!['login', 'register'].includes(t.kind) && req.user?.id !== t.userId) throw new HttpError(401, 'Please sign in');
  return t;
};
app.post('/api/code/send', async (req, res) => {
  const t = ticketOf(req);
  let email = t.email || db.data.users.find(u => u.id === t.userId)?.email;
  if (req.body.email !== undefined) {
    // Once an address is proven, a stolen password alone must not be enough to change it.
    if (t.kind !== 'login' || t.fixed) throw new HttpError(403, 'The email address of this account cannot be changed here');
    email = mail.validEmail(req.body.email);
  }
  if (!email) throw new HttpError(400, 'Enter a valid email address');
  if (!mail.mailOn() && t.kind === 'login') {
    mail.close(t);
    const u = db.data.users.find(x => x.id === t.userId);
    if (!u.emailVerified) { u.email = email; persist(); }
    return t.done(req, res);
  }
  res.json(await mail.sendCode(t, email, req.ipKey));
});
app.post('/api/code', (req, res) => {
  const t = ticketOf(req);
  mail.checkCode(t, req.body.code);
  t.done(req, res, t.email);
});
/** Check a two-factor code. Limited per account, and each code works once. */
function useTotp(u, code) {
  auth.limit(`2fa|${u.id}`, 5, 15, 'Too many wrong codes. Try again in 15 minutes.');
  const step = auth.checkTotp(u.totp, code, u.totpStep);
  if (!step) throw new HttpError(401, 'That code is not right. Each code works once, so wait for the next one if you just used it.');
  u.totpStep = step;
  auth.clearLimit(`2fa|${u.id}`);
  persist();
}

app.post('/api/logout', (req, res) => {
  auth.dropSession(req.token);
  res.clearCookie(COOKIE, { path: '/' });
  res.json({ ok: true });
});

app.post('/api/register', async (req, res) => {
  if (!db.config.registration) throw new HttpError(403, 'Registration is turned off. Ask the owner for an invite link.');
  if (!db.data.users.length) throw new HttpError(409, 'The panel is not set up yet');
  signupLimit(req);
  if (auth.requestsFull()) throw new HttpError(503, 'Too many people are waiting for approval. Ask the owner for an invite link.');
  const email = mail.validEmail(req.body.email);
  const who = await auth.prepare(req.body, false);
  const ask = { ...who, email, note: String(req.body.note || '').replace(/\s+/g, ' ').trim().slice(0, 100) };
  if (mail.mailOn()) {
    // Only people who can read their mail get a place in the queue, so made-up requests cannot fill it.
    auth.limit(`regmail|${Math.floor(Date.now() / 36e5)}`, 40, 60, 'Too many people are registering right now. Try again later, or ask the owner for an invite link.');
    const t = mail.ticket({ kind: 'register', userId: `reg|${email}`, fixed: true, why: 'If this was not you, ignore this email. No account is made without the code.', valid: () => db.config.registration, done: (q, r) => { auth.addRequest({ ...ask, emailVerified: true }); r.json({ pending: true }); } });
    return res.json(await mail.sendCode(t, email, req.ipKey));
  }
  auth.addRequest(ask);
  // Deliberately no session: an account exists only once the owner approves it.
  res.json({ pending: true });
});

app.get('/api/invite/:token', (req, res) => {
  const inv = db.data.invites.find(i => i.token === req.params.token && i.expires > Date.now());
  res.json(inv ? { valid: true, role: inv.role, name: inv.name } : { valid: false });
});
app.post('/api/invite/:token', async (req, res) => {
  signupLimit(req);
  const find = () => {
    const inv = db.data.invites.find(i => i.token === req.params.token && i.expires > Date.now());
    if (!inv) throw new HttpError(404, 'This invite link has expired or was already used');
    return inv;
  };
  find();
  const email = mail.validEmail(req.body.email);
  const who = await auth.prepare(req.body);
  const inv = find(); // it works once, also for two people using it at the same moment
  const u = auth.addUser({ ...who, email, role: inv.role, servers: inv.servers.filter(id => db.data.servers.some(s => s.id === id)) });
  db.data.invites = db.data.invites.filter(i => i !== inv);
  logActivity(`${u.username} joined the panel as ${u.role}`);
  await finishLogin(req, res, u, true);
});

app.use('/api', signedIn);

/* ---------- my account ---------- */
app.post('/api/me/password', async (req, res) => {
  const key = `mypw|${req.user.id}`;
  auth.limit(key, 5, 15);
  if (!await auth.checkPassword(req.body.current, req.user.pass)) throw new HttpError(401, 'Your current password is wrong');
  auth.clearLimit(key);
  auth.validPassword(req.body.next, req.user.username);
  req.user.pass = await auth.hashPassword(req.body.next);
  auth.dropSessions(req.user.id, req.token);
  res.json({ ok: true });
});
/** Check the password again before something that could lock the real user out. */
async function samePassword(req) {
  const key = `mypw|${req.user.id}`;
  auth.limit(key, 5, 15);
  if (!await auth.checkPassword(req.body.password, req.user.pass)) throw new HttpError(403, 'Your password is wrong');
  auth.clearLimit(key);
}
app.post('/api/me/email', async (req, res) => {
  const u = req.user, email = mail.validEmail(req.body.email);
  await samePassword(req);
  if (!mail.mailOn()) { Object.assign(u, { email, emailVerified: false, emailOk: false }); persist(); return res.json({ user: auth.publicUser(u) }); }
  const { pass } = u;
  const t = mail.ticket({ kind: 'email', userId: u.id, valid: () => db.data.users.includes(u) && u.pass === pass, done: (q, r, to) => {
    const before = u.emailVerified && u.email;
    confirmEmail(u, to);
    auth.dropSessions(u.id, q.token);
    if (before && before !== to) mail.send(before, `Your ${db.config.panelName} email address was changed`, `The account ${u.username} now uses another email address. If this was not you, tell the owner of the panel.`).catch(() => {});
    r.json({ user: auth.publicUser(u) });
  } });
  res.json(await mail.sendCode(t, email, req.ipKey));
});
const no2fa = req => { if (req.user.totp) throw new HttpError(409, 'Two-factor sign-in is already on. Turn it off first.'); };
app.post('/api/me/2fa/start', (req, res) => {
  no2fa(req);
  req.user.totpPending = auth.newTotpSecret();
  persist();
  const label = encodeURIComponent(`${db.config.panelName}:${req.user.username}`);
  res.json({ secret: req.user.totpPending, url: `otpauth://totp/${label}?secret=${req.user.totpPending}&issuer=${encodeURIComponent(db.config.panelName)}` });
});
app.post('/api/me/2fa/enable', (req, res) => {
  no2fa(req);
  const step = req.user.totpPending && auth.checkTotp(req.user.totpPending, req.body.code);
  if (!step) throw new HttpError(400, 'That code is not right. Check the time on your phone.');
  Object.assign(req.user, { totp: req.user.totpPending, totpStep: step });
  delete req.user.totpPending;
  auth.dropSessions(req.user.id, req.token);
  res.json({ ok: true });
});
app.post('/api/me/2fa/disable', (req, res) => {
  if (!req.user.totp) throw new HttpError(400, 'Two-factor sign-in is already off');
  useTotp(req.user, req.body.code);
  req.user.totp = null;
  persist();
  res.json({ ok: true });
});

/* ---------- servers ---------- */
const visible = u => db.data.servers.filter(s => auth.can(u, 'view', s.id));

/** A server as user u may see it. Only Owner and Admins are told whose it is. */
const shown = (u, s) => ({ ...srv.summary(s), perms: auth.permsOn(u, s), mine: s.ownerId === u.id, ...(auth.limited(u) ? {} : { ownerId: s.ownerId || null, ownerName: db.data.users.find(x => x.id === s.ownerId)?.username || '' }) });
/** Friends stay within their memory and the ports the firewall opens for games. now: what the server already has. */
function withinLimits(u, { ram, port }, now = {}) {
  if (!auth.limited(u)) return;
  if (ram !== undefined && +ram !== now.ram && +ram > maxRam(u)) throw new HttpError(403, `Your server can have up to ${maxRam(u)} GB of memory. The owner can give it more.`);
  if (port !== undefined && +port !== now.port && !(+port >= 25565 && +port <= 25600)) throw new HttpError(403, 'Pick a port from 25565 to 25600');
}

app.get('/api/servers', (req, res) => res.json(visible(req.user).map(s => shown(req.user, s))));

app.post('/api/servers', async (req, res) => {
  if (!req.user) throw new HttpError(401, 'Please sign in');
  const b = req.body, u = req.user;
  if (auth.limited(u)) {
    // Mods are code. Without a system user per server, a friend's mod could read the whole panel.
    if (!srv.isolated && !process.env.ZENTRIX_ALLOW_SHARED) throw new HttpError(403, 'Only the owner and admins can create servers on this machine');
    if (db.data.servers.some(s => s.ownerId === u.id)) throw new HttpError(409, 'You already have a server. Delete it first to make a new one.');
    withinLimits(u, { ram: b.ram, port: b.port || undefined });
  }
  const t = b.source?.type;
  if (!['modrinth', 'curseforge', 'vanilla', 'paper', 'fabric', 'forge', 'neoforge', 'zip'].includes(t)) throw new HttpError(400, 'Pick where the server comes from');
  const source = { type: t };
  if (t === 'modrinth') { if (!b.source.versionId) throw new HttpError(400, 'Pick a pack version'); Object.assign(source, { projectId: String(b.source.projectId), versionId: String(b.source.versionId) }); }
  else if (t === 'curseforge') { if (!b.source.fileId) throw new HttpError(400, 'Pick a pack version'); Object.assign(source, { projectId: +b.source.projectId, fileId: +b.source.fileId }); }
  else if (t !== 'zip') { if (!/^[\w.-]+$/.test(b.source.mc || '')) throw new HttpError(400, 'Pick a Minecraft version'); Object.assign(source, { mc: b.source.mc, loader: t, loaderVersion: /^[\w.+-]*$/.test(b.source.loaderVersion || '') ? b.source.loaderVersion || '' : '' }); }
  else if (b.source.mc) source.mc = String(b.source.mc).replace(/[^\w.]/g, '');
  if (auth.limited(u)) auth.limit(`mkserver|${u.id}`, 10, 60, 'You made a lot of servers. Wait an hour.');
  const s = srv.create({ name: b.name, source, ram: b.ram, port: b.port, eula: b.eula, ownerId: u.id });
  s.schedules = [sched.clean({ name: 'Backup', when: 'interval', hours: 6, action: 'backup', lastRun: Date.now() })];
  persist();
  logActivity(`${req.user.username} created ${s.name}`, s.id);
  if (t !== 'zip') await srv.call(s, 'POST', '/install', { autostart: !!b.autostart });
  res.json({ id: s.id, needsUpload: t === 'zip' });
});

app.put('/api/servers/:id/import', server('config'), async (req, res) => {
  await srv.upload(req.server, `/import?autostart=${req.query.autostart === '1' ? 1 : 0}`, req);
  res.json({ ok: true });
});

app.get('/api/servers/:id', server('view'), async (req, res) => {
  res.json({ ...shown(req.user, req.server), schedules: (req.server.schedules || []).map(x => ({ ...x, text: sched.describe(x) })), disk: await srv.diskUsage(req.server) });
});

app.patch('/api/servers/:id', server('config'), (req, res) => {
  const s = req.server, b = req.body;
  withinLimits(req.user, b, s);
  if (b.name !== undefined) s.name = String(b.name).trim().slice(0, 48) || s.name;
  if (b.ram !== undefined) s.ram = srv.validateRam(b.ram);
  if (b.port !== undefined) s.port = srv.validatePort(b.port, s.id);
  if (b.java !== undefined) { if (!JAVA_VERSIONS.includes(+b.java)) throw new HttpError(400, 'Unknown Java version'); s.java = +b.java; }
  if (b.jvmFlags !== undefined) s.jvmFlags = String(b.jvmFlags).replace(/[\r\n]+/g, ' ').slice(0, 2000);
  if (b.autoRestart !== undefined) s.autoRestart = !!b.autoRestart;
  if (b.startOnBoot !== undefined) s.startOnBoot = !!b.startOnBoot;
  if (b.backup) s.backup = { keep: Math.min(auth.limited(req.user) ? 10 : 100, Math.max(1, +b.backup.keep || 10)), includeMods: b.backup.includeMods !== false };
  persist();
  res.json(shown(req.user, s));
});

app.delete('/api/servers/:id', server('delete'), async (req, res) => {
  const s = req.server;
  await srv.remove(s);
  await backups.removeAll(s);
  logActivity(`${req.user.username} deleted ${s.name}`);
  res.json({ ok: true });
});

app.post('/api/servers/:id/power', (req, res, next) => server(req.body.action === 'start' ? 'start' : 'power')(req, res, next), async (req, res) => {
  const s = req.server, a = req.body.action;
  if (a === 'start') await srv.start(s);
  else if (a === 'stop') srv.stop(s).catch(() => {});
  else if (a === 'restart') srv.restart(s).catch(() => {});
  else if (a === 'kill') await srv.kill(s);
  else throw new HttpError(400, 'Unknown action');
  logActivity(`${req.user.username}: ${a} ${s.name}`, s.id);
  res.json({ ok: true });
});

app.post('/api/servers/:id/command', server('console'), async (req, res) => {
  await srv.command(req.server, req.body.command);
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
  persist();
  await srv.call(s, 'POST', '/reinstall');
  logActivity(`${req.user.username} reinstalled ${s.name}`, s.id);
  res.json({ ok: true });
});

/* ---------- server.properties ---------- */
const enc = encodeURIComponent;
app.get('/api/servers/:id/properties', server('config'), async (req, res) => {
  const p = await srv.call(req.server, 'GET', '/properties');
  res.json(Object.fromEntries(Object.entries(p && typeof p === 'object' ? p : {}).slice(0, 500).map(([k, v]) => [k, shape('s', v)])));
});
app.put('/api/servers/:id/properties', server('config'), async (req, res) => {
  const changes = {};
  for (const [k, v] of Object.entries(req.body || {})) {
    if (!/^[a-z0-9.-]+$/.test(k) || k === 'server-port') continue;
    changes[k] = String(v).replace(/[\r\n]/g, ' ');
  }
  await srv.call(req.server, 'PUT', '/properties', changes);
  res.json({ ok: true });
});

/* ---------- files ---------- */
const where = req => `path=${enc(String(req.query.path || ''))}`;
app.get('/api/servers/:id/files', server('files'), async (req, res) => res.json(shape([{ name: 's', dir: 'b', size: 'n', mtime: 'n' }], await srv.call(req.server, 'GET', '/files?' + where(req)))));
app.get('/api/servers/:id/files/read', server('files'), async (req, res) => {
  const f = shape({ text: 'l', size: 'n', binary: 'b' }, await srv.call(req.server, 'GET', '/read?' + where(req)));
  res.json(f.binary ? { binary: true, size: f.size } : { text: f.text, size: f.size });
});
app.get('/api/servers/:id/files/download', server('files'), async (req, res) => {
  const file = await srv.fetchStream(req.server, '/download?' + where(req));
  // Never as a script or page, so an uploaded file cannot run inside the panel.
  res.attachment(path.posix.basename(String(req.query.path || 'file').replace(/\\/g, '/')));
  res.type('application/octet-stream');
  await pipeline(file, res);
});
app.put('/api/servers/:id/files/write', server('files'), async (req, res) => { await srv.upload(req.server, '/write?' + where(req), req); res.json({ ok: true }); });
const fileOp = op => async (req, res) => { const { path: p, from, to } = req.body; await srv.call(req.server, 'POST', op, { path: p, from, to }); res.json({ ok: true }); };
app.post('/api/servers/:id/files/mkdir', server('files'), fileOp('/mkdir'));
app.post('/api/servers/:id/files/delete', server('files'), fileOp('/delete'));
app.post('/api/servers/:id/files/rename', server('files'), fileOp('/rename'));

/* ---------- mods ---------- */
const jar = f => { if (typeof f !== 'string' || !/^[^\\/]+\.jar(\.disabled)?$/.test(f)) throw new HttpError(400, 'That is not a mod file'); return f; };
const installed = v => ({ installed: shape({ installed: ['s'] }, v).installed });
app.get('/api/servers/:id/mods', server('mods'), async (req, res) => {
  const m = await srv.call(req.server, 'GET', '/mods');
  res.json({ ...shape({ folder: 's', blocked: [{ name: 's', fileName: 's', url: 'u' }] }, m), mods: (Array.isArray(m?.mods) ? m.mods : []).slice(0, 5000).map(cleanMod) });
});
app.post('/api/servers/:id/mods/install', server('mods'), async (req, res) => {
  const { platform, projectId, fileId } = req.body;
  if (!['modrinth', 'curseforge'].includes(platform)) throw new HttpError(400, 'Unknown site');
  const out = installed(await srv.call(req.server, 'POST', '/mods/install', { platform, projectId, fileId }));
  logActivity(`${out.installed[0] || 'A mod'} installed on ${req.server.name}`, req.server.id);
  res.json(out);
});
app.post('/api/servers/:id/mods/toggle', server('mods'), async (req, res) => res.json(shape({ file: 's' }, await srv.call(req.server, 'POST', '/mods/toggle', { file: jar(req.body.file) }))));
app.post('/api/servers/:id/mods/delete', server('mods'), async (req, res) => { await srv.call(req.server, 'POST', '/mods/delete', { file: jar(req.body.file) }); res.json({ ok: true }); });
app.post('/api/servers/:id/mods/check', server('mods'), async (req, res) => {
  const list = await srv.call(req.server, 'POST', '/mods/check');
  res.json(shape([{ file: 's', name: 's', from: 's', to: 's', platform: 's', id: 's' }], list));
});
app.post('/api/servers/:id/mods/update', server('mods'), async (req, res) => res.json(installed(await srv.call(req.server, 'POST', '/mods/update', { file: jar(req.body.file), platform: req.body.platform, id: req.body.id }))));

/* ---------- players ---------- */
app.get('/api/servers/:id/players', server('players'), async (req, res) => res.json(shape({ online: ['s'], max: 'n', whitelistOn: 'b', whitelist: ['s'], ops: ['s'], banned: ['s'], running: 'b' }, await srv.call(req.server, 'GET', '/players'))));
app.post('/api/servers/:id/players', server('players'), async (req, res) => {
  const s = req.server, { action, name = '', reason = '' } = req.body;
  if (name && !/^[A-Za-z0-9_]{2,16}$/.test(name)) throw new HttpError(400, 'That is not a valid Minecraft username');
  const cmds = { op: `op ${name}`, deop: `deop ${name}`, kick: `kick ${name} ${reason}`, ban: `ban ${name} ${reason}`, pardon: `pardon ${name}`, 'whitelist-add': `whitelist add ${name}`, 'whitelist-remove': `whitelist remove ${name}`, 'whitelist-on': 'whitelist on', 'whitelist-off': 'whitelist off' };
  if (!Object.hasOwn(cmds, String(action))) throw new HttpError(400, 'Unknown action');
  if (!srv.isRunning(s)) {
    const on = action === 'whitelist-on';
    if (!on && action !== 'whitelist-off') throw new HttpError(409, 'Start the server first. Minecraft needs to be running to look up the player.');
    await srv.call(s, 'PUT', '/properties', { 'white-list': on, 'enforce-whitelist': on });
    return res.json({ ok: true });
  }
  await srv.command(s, cmds[action].replace(/[\r\n]/g, ' ').trim());
  res.json({ ok: true });
});

/* ---------- backups ---------- */
app.get('/api/servers/:id/backups', server('backups'), (req, res) => res.json({ list: backups.list(req.server), busy: backups.isBusy(req.server), settings: req.server.backup }));
app.post('/api/servers/:id/backups', server('backups'), (req, res) => {
  if (auth.limited(req.user) && backups.list(req.server).length >= 15) throw new HttpError(409, 'You have 15 backups. Delete an old one first.');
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
app.use(['/api/browse', '/api/meta'], (req, res, next) => { auth.limit(`browse|${req.user.id}|${Math.floor(Date.now() / 60000)}`, 120, 1); next(); });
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
app.get('/api/users', owner, (req, res) => res.json({ users: db.data.users.map(auth.publicUser), requests: auth.openRequests().map(({ id, username, email, emailVerified, note, createdAt }) => ({ id, username, email, emailVerified: !!emailVerified, note, createdAt, taken: db.data.users.some(u => u.username.toLowerCase() === username.toLowerCase()) })), emails: db.data.users.flatMap(u => (u.emailAsks || []).map(a => ({ id: u.id, username: u.username, ...a }))), invites: db.data.invites.filter(i => i.expires > Date.now()).map(i => ({ token: i.token, role: i.role, name: i.name, expires: i.expires })) }));
const friendRole = role => { if (!Object.hasOwn(auth.ROLES, String(role)) || role === 'Owner') throw new HttpError(400, 'Unknown role'); return role; };
const realServers = list => (Array.isArray(list) ? list : []).filter(id => db.data.servers.some(s => s.id === id));
app.post('/api/requests/:id/approve', owner, (req, res) => {
  const role = friendRole(req.body.role);
  const { pass, email, emailVerified, ...r } = auth.getRequest(req.params.id);
  const username = req.body.username === undefined ? r.username : String(req.body.username).trim();
  auth.validUsername(username);
  auth.nameFree(username);
  if (emailVerified) emailFree(null, email);
  auth.takeRequest(req.params.id);
  const u = auth.addUser({ username, pass, email, role, servers: realServers(req.body.servers) });
  if (emailVerified) confirmEmail(u, email);
  logActivity(`${u.username} was approved as ${u.role}`);
  res.json(auth.publicUser(u));
});
app.delete('/api/requests/:id', owner, (req, res) => { auth.takeRequest(req.params.id); res.json({ ok: true }); });
app.patch('/api/users/:id', owner, (req, res) => {
  const u = db.data.users.find(x => x.id === req.params.id);
  if (!u) throw new HttpError(404, 'No such user');
  if (u.role === 'Owner') throw new HttpError(400, 'The owner cannot be changed');
  if (req.body.role) u.role = friendRole(req.body.role);
  if (Array.isArray(req.body.servers)) u.servers = realServers(req.body.servers);
  persist();
  res.json(auth.publicUser(u));
});
app.delete('/api/users/:id', owner, (req, res) => {
  const u = db.data.users.find(x => x.id === req.params.id);
  if (!u || u.role === 'Owner') throw new HttpError(400, 'Cannot remove that user');
  db.data.users = db.data.users.filter(x => x !== u);
  for (const s of db.data.servers) if (s.ownerId === u.id) s.ownerId = null; // now only Owner and Admins see it
  auth.dropSessions(u.id);
  insights.forget(u.id);
  logActivity(`${u.username} was removed from the panel`);
  res.json({ ok: true });
});
/** The owner sets or confirms the address of an account. With no address, all waiting ones are declined. */
app.post('/api/users/:id/email', owner, (req, res) => {
  const u = db.data.users.find(x => x.id === req.params.id);
  if (!u || u.role === 'Owner') throw new HttpError(400, 'Change your own email under My account');
  if (req.body.email) {
    const email = mail.validEmail(req.body.email);
    emailFree(u, email);
    const proven = (u.emailAsks || []).some(a => a.email === email);
    if (email !== u.email) auth.dropSessions(u.id);
    Object.assign(u, { email, emailOk: true, emailVerified: proven || (u.emailVerified && u.email === email) });
    logActivity(`The email address of ${u.username} was confirmed`);
  }
  delete u.emailAsks;
  persist();
  res.json(auth.publicUser(u));
});
app.post('/api/users/:id/ban', owner, (req, res) => {
  const u = db.data.users.find(x => x.id === req.params.id);
  if (!u || u.role === 'Owner') throw new HttpError(400, 'Cannot ban that user');
  u.banned = req.body.banned === true ? { at: Date.now() } : null;
  if (u.banned) auth.dropSessions(u.id);
  persist();
  logActivity(`${u.username} was ${u.banned ? 'banned' : 'unbanned'}`);
  res.json(auth.publicUser(u));
});
app.get('/api/insights', owner, (req, res) => res.json(insights.report()));
app.post('/api/invites', owner, (req, res) => {
  const role = friendRole(req.body.role);
  const inv = { token: newToken(), role, name: String(req.body.name || '').slice(0, 24), servers: realServers(req.body.servers), expires: Date.now() + 864e5 };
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
app.get('/api/node', async (req, res) => {
  if (!['Owner', 'Admin'].includes(req.user.role)) throw new HttpError(403, 'Only owners and admins can see the node');
  res.json({ ...system.info(), isolated: srv.isolated, servers: await Promise.all(db.data.servers.map(async s => ({ id: s.id, name: s.name, port: s.port, java: s.java, disk: await srv.diskUsage(s) }))) });
});
app.get('/api/settings', owner, (req, res) => {
  const { curseforgeKey, mail: m, ...rest } = db.config;
  res.json({ ...rest, hasCurseforgeKey: !!curseforgeKey, mail: m && { host: m.host, port: m.port, user: m.user, from: m.from }, mailOn: mail.mailOn() });
});
/** Nothing changes until the owner typed in a code that really arrived, so a typo cannot lock everyone out. */
app.post('/api/settings/mail', owner, async (req, res) => {
  const b = req.body, u = req.user, old = db.config.mail;
  const m = { host: String(b.host || '').trim().toLowerCase(), port: +b.port, user: String(b.user || '').trim().slice(0, 200), pass: String(b.pass || '').slice(0, 500), from: mail.validEmail(b.from || b.user) };
  if (!/^[a-z0-9.:-]{1,200}$/.test(m.host)) throw new HttpError(400, 'Enter the mail server, like smtp.example.com');
  if (!Number.isInteger(m.port) || m.port < 1 || m.port > 65535) throw new HttpError(400, 'Enter the port, usually 465 or 587');
  if (!m.pass && old && old.host === m.host && old.port === m.port && old.user === m.user) m.pass = old.pass;
  const email = mail.validEmail(b.email);
  await samePassword(req);
  const t = mail.ticket({ kind: 'setup', userId: u.id, mail: m, valid: () => db.data.users.includes(u), done: (q, r, to) => {
    confirmEmail(u, to);
    db.config.mail = m;
    persist('config');
    logActivity('Email codes at sign-in were turned on');
    r.json({ user: auth.publicUser(u) });
  } });
  res.json(await mail.sendCode(t, email, req.ipKey));
});
app.post('/api/settings/mail/off', owner, async (req, res) => {
  await samePassword(req);
  db.config.mail = null;
  persist('config');
  logActivity('Email codes at sign-in were turned off');
  res.json({ ok: true });
});
app.patch('/api/settings', owner, (req, res) => {
  const b = req.body, c = db.config;
  if (b.panelName !== undefined) c.panelName = String(b.panelName).trim().slice(0, 40) || 'ZentrixHosting';
  if (b.publicAddress !== undefined) c.publicAddress = String(b.publicAddress).trim().replace(/[^\w.:-]/g, '').slice(0, 100);
  if (b.curseforgeKey !== undefined) c.curseforgeKey = String(b.curseforgeKey).trim();
  if (b.discordWebhook !== undefined) { if (!validWebhook(b.discordWebhook.trim())) throw new HttpError(400, 'That is not a Discord webhook link'); c.discordWebhook = b.discordWebhook.trim(); }
  if (b.notify) c.notify = { crash: !!b.notify.crash, backup: !!b.notify.backup, join: !!b.notify.join };
  if (b.lockAfterFailures !== undefined) c.lockAfterFailures = !!b.lockAfterFailures;
  if (b.registration !== undefined) c.registration = !!b.registration;
  if (b.friendRam !== undefined) c.friendRam = Math.min(1024, Math.max(1, Math.floor(+b.friendRam) || 4));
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
  res.json(db.data.activity.filter(a => req.user.role === 'Owner' || ids.has(a.serverId)).slice(0, 30));
});

/* ---------- errors and page ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || err.statusCode || 500;
  if (status >= 500 && !(err instanceof HttpError)) console.error(err);
  // Strangers get no internal details.
  const hide = !req.user && !(err instanceof HttpError);
  res.status(status >= 400 ? status : 500).json({ error: (!hide && err.message) || 'Something went wrong' });
});

/* ---------- live updates over WebSocket ---------- */
const httpServer = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
httpServer.on('upgrade', (req, sock, head) => {
  sock.on('error', () => {}); // a dropped connection must not take the panel down
  const no = status => { sock.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`); };
  const token = auth.parseCookies(req.headers.cookie)[COOKIE];
  const user = auth.userFromToken(token);
  if (req.url !== '/ws' || !user) return no('401 Unauthorized');
  // Browsers always name the page that connects. Only our own may.
  const origin = req.headers.origin;
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return no('403 Forbidden');
  if ([...wss.clients].filter(c => c.userId === user.id).length >= 20) return no('429 Too Many Requests');
  wss.handleUpgrade(req, sock, head, ws => { ws.userId = user.id; ws.token = token; wss.emit('connection', ws); });
});
/** Who this connection belongs to now. Closes it once that session has ended. */
function wsUser(ws) {
  const u = auth.userFromToken(ws.token);
  if (!u) ws.close(4401, 'Signed out');
  return u;
}
wss.on('connection', ws => {
  ws.on('error', () => ws.terminate());
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (m?.here === true) return insights.beat(ws.token);
    if (m?.sub === undefined) return;
    ws.sub = null;
    const user = wsUser(ws);
    if (user && typeof m.sub === 'string' && auth.can(user, 'console', m.sub) && db.data.servers.some(s => s.id === m.sub)) {
      ws.sub = m.sub;
      ws.send(JSON.stringify({ t: 'backlog', id: m.sub, lines: srv.rt(m.sub).log.slice(-600) }));
    }
  });
});
/** Send to everyone `allowed` says yes for. Rights are looked up each time, so changes apply at once. */
function send(allowed, msg) {
  const s = typeof msg === 'function' ? null : JSON.stringify(msg);
  for (const ws of wss.clients) {
    if (ws.readyState !== 1) continue;
    if (ws.bufferedAmount > 8e6) { ws.terminate(); continue; } // not reading; do not fill memory
    const u = wsUser(ws);
    if (u && allowed(u, ws)) ws.send(s ?? JSON.stringify(msg(u)));
  }
}
const sees = id => u => auth.can(u, 'view', id);
srv.bus.on('log', e => send((u, ws) => ws.sub === e.id && auth.can(u, 'console', e.id), { t: 'log', ...e }));
srv.bus.on('status', e => send(sees(e.id), { t: 'status', ...e }));
srv.bus.on('install', e => send(sees(e.id), { t: 'install', ...e }));
srv.bus.on('players', e => send(sees(e.id), { t: 'players', id: e.id, players: [...srv.rt(e.id).players] }));
srv.bus.on('stats', list => {
  if (!wss.clients.size) return;
  const node = system.info();
  send(() => true, u => ({ t: 'stats', servers: list.filter(x => auth.can(u, 'view', x.id)), node: ['Owner', 'Admin'].includes(u.role) ? node : null }));
});

/* ---------- start and stop ---------- */
if (SOCKET) fs.rmSync(SOCKET, { force: true });
httpServer.listen(SOCKET ? { path: SOCKET } : { port: PORT, host: HOST }, () => {
  if (SOCKET) fs.chmodSync(SOCKET, 0o660); // us and the proxy, not the game servers
  system.watchPublicIp();
  insights.start();
  console.log(`ZentrixHosting ${VERSION} is running on ${SOCKET || `http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`}`);
  if (!db.data.users.length) console.log(`Setup code for creating the owner account: ${auth.setupCode()}`);
  srv.boot();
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
