/** Sign-in codes by email. Off until the owner has set up a mail account and proved that a code arrives. */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { DATA, db, newToken } from './store.js';
import { limit, clearLimit } from './auth.js';
import { HttpError } from './util.js';

/** Way back in if the mail account stops working. Only someone with access to the machine can make this file. */
const OFF = path.join(DATA, 'no-email-codes');
export const mailOn = () => !!db.config.mail && !fs.existsSync(OFF);

export function validEmail(email) {
  email = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (email.length > 200 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
  return email;
}
const masked = e => e.replace(/^(.)(.*)(@.*)$/, (_, a, b, c) => a + '•'.repeat(Math.max(2, Math.min(b.length, 8))) + c);

export async function send(to, subject, text, m = db.config.mail) {
  const local = ['localhost', '127.0.0.1', '::1'].includes(m.host);
  const t = nodemailer.createTransport({
    host: m.host, port: m.port, secure: m.port === 465,
    // Codes and the mail password never travel unencrypted, except to a mail server on this machine.
    requireTLS: !local, ignoreTLS: local,
    auth: m.user ? { user: m.user, pass: m.pass } : undefined,
    connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  try { await t.sendMail({ from: { name: db.config.panelName, address: m.from }, to: { name: '', address: to }, subject, text }); }
  finally { t.close(); }
}

/* ---------- codes ---------- */
// A ticket remembers, for ten minutes, what happens once the right code is entered. Only its holder can use it.
const tickets = new Map();
const LIFE = 10 * 60000;
const hash = v => crypto.createHash('sha256').update(v).digest();

/** userId: whose limits count. done(req, res, email): what to do after the right code. */
export function ticket(t) {
  for (const [k, x] of tickets) if (x.until < Date.now()) tickets.delete(k);
  const mine = [...tickets.values()].filter(x => x.userId === t.userId);
  if (mine.length >= 10) close(mine[0]);
  if (tickets.size >= 2000) close(tickets.values().next().value);
  const id = newToken();
  tickets.set(id, { ...t, id, until: Date.now() + LIFE, tries: 0 });
  return tickets.get(id);
}
export function find(id) {
  const t = typeof id === 'string' && tickets.get(id);
  if (!t || t.until < Date.now() || !t.valid()) { tickets.delete(id); throw new HttpError(410, 'This took too long. Please start again.'); }
  return t;
}
export const close = t => tickets.delete(t.id);

/** Send a fresh code for this ticket. Older codes stop working. */
export async function sendCode(t, email, ip) {
  limit(`mail|${t.userId}`, 8, 15, 'Too many codes were sent. Wait 15 minutes and try again.');
  limit(`mailto|${email}`, 8, 15, 'Too many codes were sent. Wait 15 minutes and try again.');
  const code = String(crypto.randomInt(1e6)).padStart(6, '0');
  Object.assign(t, { email, code: hash(t.id + code), tries: 0 });
  try {
    await send(email, `${code} is your ${db.config.panelName} code`, `Your code is ${code}\n\nIt works for 10 minutes. Enter it only on the page where you asked for it, and never give it to anyone.\n\n${t.why || 'If this was not you, someone knows your password. Change it under My account.'}\nRequested from ${ip}`, t.mail);
  } catch (e) {
    console.error(`Could not send an email: ${e.message}`);
    throw new HttpError(502, t.mail ? `The mail server said no: ${String(e.response || e.message).slice(0, 300)}` : 'The code could not be sent. Try again in a minute, or ask the owner of this panel.');
  }
  return { ticket: t.id, sentTo: masked(email), canChange: t.kind === 'login' && !t.fixed };
}
export function checkCode(t, code) {
  // Counted before checking, so many tries at once cannot slip past the limit.
  limit(`mailcode|${t.userId}`, 10, 15, 'Too many wrong codes. Try again in 15 minutes.');
  if (!t.code) throw new HttpError(400, 'Ask for a code first');
  if (++t.tries > 5) { close(t); throw new HttpError(410, 'Too many wrong codes. Please start again.'); }
  if (!crypto.timingSafeEqual(hash(t.id + String(code || '').replace(/\D/g, '')), t.code)) throw new HttpError(400, 'That code is not right. Use the one from the newest email.');
  clearLimit(`mailcode|${t.userId}`);
  close(t); // each code works once
}
