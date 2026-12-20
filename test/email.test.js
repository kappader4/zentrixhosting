// Signing in with email codes, and ways around them. Uses a pretend mail server on this machine. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';

const ENTRY = path.resolve(import.meta.dirname, '../src/index.js');
const PORT = 8198, B = `http://127.0.0.1:${PORT}`;
const wait = ms => new Promise(r => setTimeout(r, ms));
const pw = 'dummy-Pw-1-x7';

test('email codes at sign-in', { timeout: 120000 }, async t => {
  /* a mail server that keeps what it gets */
  const inbox = [];
  let refuse = false;
  const smtp = net.createServer(c => {
    let data = null, buf = '', to = '';
    c.on('error', () => {});
    c.write('220 test\r\n');
    c.on('data', d => {
      buf += d;
      for (let i; (i = buf.indexOf('\r\n')) >= 0;) {
        const l = buf.slice(0, i); buf = buf.slice(i + 2);
        if (data !== null) { if (l === '.') { inbox.push({ to, text: data }); data = null; c.write('250 ok\r\n'); } else data += l + '\n'; } else if (/^RCPT/i.test(l)) { to = l.match(/<(.*)>/)[1]; c.write(refuse ? '550 no such mailbox\r\n' : '250 ok\r\n'); } else if (/^DATA/i.test(l)) { data = ''; c.write('354 go\r\n'); } else if (/^QUIT/i.test(l)) c.end('221 bye\r\n'); else c.write('250 ok\r\n');
      }
    });
  });
  await new Promise(r => smtp.listen(0, '127.0.0.1', r));
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-mail-'));
  let p;
  const boot = async () => {
    p = spawn(process.execPath, [ENTRY], { env: { ...process.env, ZENTRIX_DATA: data, ZENTRIX_PORT: PORT, ZENTRIX_HOST: '127.0.0.1', ZENTRIX_TRUST_PROXY: '1' }, stdio: ['ignore', 'ignore', 'inherit'] });
    for (let i = 0; i < 80; i++) { await wait(100); if (await fetch(B + '/api/state').then(() => 1, () => 0)) return; }
  };
  await boot();
  t.after(async () => { smtp.close(); p.kill(); await wait(500); fs.rmSync(data, { recursive: true, force: true, maxRetries: 5 }); });
  let ip = 0;
  const call = async (method, url, body, cookie = '') => {
    const r = await fetch(B + url, { method, headers: { 'X-Zentrix': '1', 'Content-Type': 'application/json', 'X-Forwarded-For': `198.51.100.${++ip % 250}`, cookie }, body: body && JSON.stringify(body) });
    return { s: r.status, d: await r.json().catch(() => null), c: (r.headers.get('set-cookie') || '').split(';')[0] };
  };
  const login = (username, password = pw) => call('POST', '/api/login', { username, password });
  const lastCode = () => inbox.at(-1).text.match(/Your code is (\d{6})/)[1];
  const wrong = c => c === '000000' ? '000001' : '000000';

  /* email is needed for every new account */
  const code = fs.readFileSync(path.join(data, 'setup-code'), 'utf8');
  for (const email of [undefined, '', 'x', 'a@b', 'a@b.com\r\nBcc: c@d.com', '<a@b.com>', { a: 1 }]) assert.equal((await call('POST', '/api/setup', { username: 'boss', password: pw, code, email })).s, 400, String(email));
  const boss = (await call('POST', '/api/setup', { username: 'boss', password: pw, code, email: 'Boss@Example.com' })).c;
  assert.ok(boss);
  const invite = async (username, email) => call('POST', '/api/invite/' + (await call('POST', '/api/invites', { role: 'Player' }, boss)).d.token, { username, password: pw, email });
  assert.equal((await invite('kim', '')).s, 400);
  assert.equal((await invite('kim', 'kim@example.com')).s, 200);
  assert.equal((await invite('lee', 'lee@example.com')).s, 200);
  assert.ok((await login('kim@example.com')).c, 'the email works in place of the name');

  /* turning it on: only after a code arrived */
  const port = smtp.address().port, mail = { host: '127.0.0.1', port, from: 'panel@example.com', email: 'boss@example.com', password: pw };
  assert.equal((await call('POST', '/api/settings/mail', { ...mail, password: 'nope' }, boss)).s, 403);
  assert.equal((await call('POST', '/api/settings/mail', { ...mail, port: 1 }, boss)).s, 502);
  let r = await call('POST', '/api/settings/mail', mail, boss);
  assert.equal(r.s, 200, JSON.stringify(r.d));
  assert.equal((await call('GET', '/api/settings', undefined, boss)).d.mailOn, false);
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() })).s, 401, 'a stranger cannot confirm it');
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() }, boss)).s, 200);
  const settings = (await call('GET', '/api/settings', undefined, boss)).d;
  assert.equal(settings.mailOn, true);
  assert.equal('pass' in settings.mail, false);

  /* signing in */
  r = await login('boss');
  assert.equal(r.c, '');
  assert.deepEqual([r.d.sentTo, r.d.canChange, r.d.user], ['b•••@example.com', false, undefined]);
  assert.equal(inbox.at(-1).to, 'boss@example.com');
  const good = lastCode();
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: wrong(good) })).s, 400);
  assert.equal((await call('POST', '/api/code', { ticket: 'x', code: good })).s, 410);
  for (const ticket of [null, {}, ['a'], '__proto__']) assert.equal((await call('POST', '/api/code', { ticket, code: good })).s, 410);
  assert.ok((await call('POST', '/api/code', { ticket: r.d.ticket, code: good })).c);
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: good })).s, 410, 'a code works once');

  /* someone who stole the password */
  r = await login('boss');
  const first = lastCode();
  assert.equal((await call('POST', '/api/code/send', { ticket: r.d.ticket, email: 'thief@example.com' })).s, 403, 'cannot send the code elsewhere');
  const other = await login('boss');
  if (first !== lastCode()) assert.equal((await call('POST', '/api/code', { ticket: other.d.ticket, code: first })).s, 400, 'a code belongs to one sign-in');
  const tries = await Promise.all(Array.from({ length: 30 }, (_, i) => call('POST', '/api/code', { ticket: i % 2 ? r.d.ticket : other.d.ticket, code: wrong(lastCode()) })));
  assert.ok(tries.filter(x => x.s === 400).length <= 10, 'guessing is limited');
  assert.equal((await call('POST', '/api/code', { ticket: other.d.ticket, code: lastCode() })).c, '');
  const before = inbox.length;
  for (let i = 0; i < 12; i++) await login('boss');
  assert.ok(inbox.length - before < 8, 'cannot flood the mailbox');

  /* an account from before emails, and one with a typo in it */
  p.kill(); await wait(800);
  const file = path.join(data, 'data.json'), d = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of ['email', 'emailOk']) delete d.users.find(u => u.username === 'kim')[k];
  fs.writeFileSync(file, JSON.stringify(d));
  await boot();
  r = await login('kim');
  assert.deepEqual([r.d.needEmail, r.c], [true, '']);
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: '' })).s, 400);
  assert.equal((await call('POST', '/api/code/send', { ticket: r.d.ticket, email: 'bad' })).s, 400);
  assert.equal((await call('POST', '/api/code/send', { ticket: r.d.ticket, email: 'boss@example.com' })).s, 200);
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() })).s, 409, 'one address, one account');
  r = await login('kim');
  refuse = true;
  assert.equal((await call('POST', '/api/code/send', { ticket: r.d.ticket, email: 'typo@example.com' })).s, 502);
  refuse = false;
  const sent = await call('POST', '/api/code/send', { ticket: r.d.ticket, email: 'Kim2@example.com' });
  assert.equal(sent.d.canChange, true);
  const held = await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() });
  assert.deepEqual([held.s, held.c], [403, ''], 'a stolen password is not enough to claim an old account');
  assert.equal((await login('kim')).d.needEmail, true);
  const ask = (await call('GET', '/api/users', undefined, boss)).d.emails[0];
  assert.deepEqual([ask.username, ask.email], ['kim', 'kim2@example.com']);
  assert.equal((await call('POST', `/api/users/${ask.id}/email`, { email: ask.email }, boss)).s, 200);
  r = await login('kim');
  assert.equal(r.d.canChange, false);
  const kim = await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() });
  assert.deepEqual([kim.d.user.email, kim.d.user.emailVerified], ['kim2@example.com', true]);
  assert.equal('email' in (await call('GET', '/api/state')).d, false);

  /* changing it later */
  assert.equal((await call('POST', '/api/me/email', { email: 'kim3@example.com', password: 'nope' }, kim.c)).s, 403);
  r = await call('POST', '/api/me/email', { email: 'kim3@example.com', password: pw }, kim.c);
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() }, boss)).s, 401, 'not for another user');
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() }, kim.c)).s, 200);
  await wait(300);
  assert.equal(inbox.at(-1).to, 'kim2@example.com', 'the old address is told');

  /* a password change or removal ends a half-finished sign-in */
  r = await login('kim');
  const half = lastCode();
  assert.equal((await call('POST', '/api/me/password', { current: pw, next: 'dummy-Pw-2-x8' }, kim.c)).s, 200);
  assert.equal((await call('POST', '/api/code', { ticket: r.d.ticket, code: half })).s, 410);

  /* registering needs a working address, and says nothing about taken names */
  const reg = (username, email) => call('POST', '/api/register', { username, password: pw, email });
  r = await reg('boss', 'new@example.com');
  assert.deepEqual([r.s, r.d.sentTo], [200, 'n••@example.com']);
  const requests = async () => (await call('GET', '/api/users', undefined, boss)).d.requests;
  assert.equal((await requests()).length, 0);
  assert.equal((await call('POST', '/api/code/send', { ticket: r.d.ticket, email: 'other@example.com' })).s, 403);
  const done = await call('POST', '/api/code', { ticket: r.d.ticket, code: lastCode() });
  assert.deepEqual([done.s, done.c, done.d], [200, '', { pending: true }]);
  const [q] = await requests();
  assert.deepEqual([q.emailVerified, q.taken], [true, true]);
  assert.equal((await login('new@example.com')).s, 403);
  assert.equal((await call('POST', `/api/requests/${q.id}/approve`, { role: 'Player', username: 'newkim' }, boss)).d.emailVerified, true);
  assert.equal((await login('new@example.com')).s, 200);
  const n = inbox.length;
  for (let i = 0; i < 60; i++) await reg('flood' + i, `victim${i}@example.com`);
  assert.ok(inbox.length - n <= 40, 'the panel cannot be used to spam');

  /* the way back in for whoever has the machine */
  fs.writeFileSync(path.join(data, 'no-email-codes'), '');
  assert.ok((await login('lee')).c);
  fs.rmSync(path.join(data, 'no-email-codes'));
  assert.equal((await login('lee')).c, '');
});
