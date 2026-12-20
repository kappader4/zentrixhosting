// Attacks the panel on this machine with made-up accounts. Run: npm test
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';

const PORT = 8195, B = `http://127.0.0.1:${PORT}`;
const ENTRY = path.resolve(import.meta.dirname, '../src/index.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
const pw = n => `dummy-Pw-${n}-x7`;
let data, proc, ownerCookie, ip = 1;

async function boot(dir) {
  const p = spawn(process.execPath, [ENTRY], { env: { ...process.env, ZENTRIX_DATA: dir, ZENTRIX_PORT: PORT, ZENTRIX_HOST: '127.0.0.1', ZENTRIX_ALLOW_SHARED: '1', ZENTRIX_TRUST_PROXY: '1' }, stdio: ['ignore', 'ignore', 'pipe'] });
  p.err = ''; p.stderr.on('data', d => { p.err += d; });
  for (let i = 0; i < 80 && p.exitCode === null; i++) { await wait(100); if (await fetch(B + '/api/state').then(() => 1, () => 0)) break; }
  return p;
}
/** Each call comes from its own address (as the HTTPS proxy would report it) unless one is given. */
async function call(method, url, body, { cookie = '', from = `203.0.113.${ip++ % 250}`, headers } = {}) {
  if (/\/api\/(setup|register|invite\/)/.test(url) && body?.username !== undefined && !('email' in body)) body = { email: 'someone@example.com', ...body };
  const r = await fetch(B + url, { method, headers: { 'X-Zentrix': '1', 'Content-Type': 'application/json', 'X-Forwarded-For': from, cookie, ...headers }, body: body && JSON.stringify(body) });
  return { s: r.status, d: await r.json().catch(() => null), c: (r.headers.get('set-cookie') || '').split(';')[0], h: r.headers };
}
const owner = (m, u, b) => call(m, u, b, { cookie: ownerCookie });
const raw = text => new Promise(r => { let out = ''; const s = net.connect(PORT, '127.0.0.1', () => s.write(text)); s.on('data', d => { out += d; }); s.on('error', () => {}); s.on('close', () => r(out)); setTimeout(() => s.destroy(), 500); });
const alive = async () => { await wait(200); assert.equal(proc.exitCode, null, proc.err); assert.equal((await call('GET', '/api/state')).s, 200); };
function socket(cookie, headers = {}) {
  return new Promise((res, rej) => { const w = new WebSocket(`ws://127.0.0.1:${PORT}/ws`, { headers: { cookie, ...headers } }); w.msgs = []; w.on('message', m => w.msgs.push(JSON.parse(m))); w.on('open', () => res(w)); w.on('error', rej); });
}
async function friend(name, role = 'Player', servers = []) {
  const t = (await owner('POST', '/api/invites', { role, servers })).d.token;
  const r = await call('POST', '/api/invite/' + t, { username: name, password: pw(name.length) });
  assert.equal(r.s, 200, JSON.stringify(r.d));
  return { ...r.d.user, cookie: r.c, password: pw(name.length) };
}
function totp(secret, shift = 0) {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const bits = [...secret].map(c => A.indexOf(c).toString(2).padStart(5, '0')).join('');
  const buf = Buffer.alloc(8); buf.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + shift));
  const h = crypto.createHmac('sha1', Buffer.from(bits.match(/.{8}/g).map(x => parseInt(x, 2)))).update(buf).digest(), o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

before(async () => { data = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-test-')); proc = await boot(data); });
after(async () => { proc.kill(); await wait(300); fs.rmSync(data, { recursive: true, force: true }); });

test('creating the owner needs the setup code from the machine', async () => {
  const me = { username: 'boss', password: pw(1) };
  assert.equal((await call('POST', '/api/setup', me)).s, 403);
  assert.equal((await call('POST', '/api/setup', { ...me, code: '0000-0000-0000' })).s, 403);
  assert.equal((await call('POST', '/api/register', me)).s, 409);
  const code = fs.readFileSync(path.join(data, 'setup-code'), 'utf8');
  const both = await Promise.all([call('POST', '/api/setup', { ...me, code }), call('POST', '/api/setup', { ...me, code })]);
  assert.deepEqual(both.map(r => r.s).sort(), [200, 409]);
  ownerCookie = both.find(r => r.s === 200).c;
  assert.ok(!fs.existsSync(path.join(data, 'setup-code')));
});

test('registering gives no access until the owner approves', async () => {
  const r = await call('POST', '/api/register', { username: 'newbie', password: pw(2), role: 'Owner', servers: ['x'], note: '<img src=x onerror=alert(1)>' });
  assert.deepEqual([r.s, r.c, r.d], [200, '', { pending: true }]);
  const early = await call('POST', '/api/login', { username: 'newbie', password: pw(2) });
  assert.deepEqual([early.s, early.c], [403, '']);
  assert.equal((await call('POST', '/api/login', { username: 'newbie', password: 'wrong-pass' })).s, 401);
  const { d } = await owner('GET', '/api/users');
  assert.equal(d.requests.length, 1);
  assert.equal(d.requests[0].pass, undefined);
  for (const role of ['Owner', 'constructor', '__proto__', null]) assert.equal((await owner('POST', `/api/requests/${d.requests[0].id}/approve`, { role })).s, 400);
  assert.equal((await owner('POST', `/api/requests/${d.requests[0].id}/approve`, { role: 'Player', servers: ['nope'] })).s, 200);
  const ok = await call('POST', '/api/login', { username: 'newbie', password: pw(2) });
  assert.equal(ok.s, 200);
  assert.deepEqual([ok.d.user.role, ok.d.user.servers], ['Player', []]);
});

test('only the owner can approve or decline', async () => {
  await call('POST', '/api/register', { username: 'waiting1', password: pw(3) });
  const rid = (await owner('GET', '/api/users')).d.requests[0].id;
  const adm = await friend('adminfriend', 'Admin');
  for (const cookie of ['', adm.cookie]) {
    assert.ok([401, 403].includes((await call('POST', `/api/requests/${rid}/approve`, { role: 'Admin' }, { cookie })).s));
    assert.ok([401, 403].includes((await call('DELETE', `/api/requests/${rid}`, null, { cookie })).s));
  }
  assert.equal((await owner('DELETE', `/api/requests/${rid}`)).s, 200);
  assert.equal((await call('POST', '/api/login', { username: 'waiting1', password: pw(3) })).s, 401);
});

test('weak or odd names and passwords are refused', async () => {
  for (const [username, password] of [['ab', pw(1)], ['a b c', pw(1)], ['<b>hi</b>', pw(1)], [['array'], pw(1)], [{ a: 1 }, pw(1)], ['okname', 'short'], ['okname', 'aaaaaaaaaaaaaa'], ['okname', 'okname-12345'], ['okname', ['longenoughpw']], ['okname', 'ab1!x'.repeat(60)]]) {
    const s = (await call('POST', '/api/register', { username, password })).s;
    assert.ok(s === 400 || s === 409, `${JSON.stringify(username)} gave ${s}`);
  }
  assert.equal((await fetch(B + '/api/register', { method: 'POST', headers: { 'X-Zentrix': '1', 'X-Forwarded-For': '198.51.100.9' } })).status, 400);
});

test('the register page does not tell which names exist, and a name still has one owner', async () => {
  const ask = username => call('POST', '/api/register', { username, password: pw(4) });
  const [taken, free, again] = [await ask('boss'), await ask('racer'), await ask('racer')];
  assert.deepEqual([taken.s, taken.d], [free.s, free.d]);
  const list = (await owner('GET', '/api/users')).d.requests;
  const r1 = list.find(r => r.username === 'boss'), [a, b] = list.filter(r => r.username === 'racer');
  assert.equal(r1.taken, true);
  assert.equal((await owner('POST', `/api/requests/${r1.id}/approve`, { role: 'Player' })).s, 409);
  assert.equal((await owner('POST', `/api/requests/${r1.id}/approve`, { role: 'Player', username: '<b>' })).s, 400);
  assert.equal((await owner('POST', `/api/requests/${r1.id}/approve`, { role: 'Player', username: 'boss2' })).s, 200);
  const both = await Promise.all([a, b].map(r => owner('POST', `/api/requests/${r.id}/approve`, { role: 'Player' })));
  assert.deepEqual(both.map(r => r.s).sort(), [200, 409]);
  assert.equal(again.s, 200);
  for (const r of (await owner('GET', '/api/users')).d.requests) await owner('DELETE', '/api/requests/' + r.id);
});

test('one address cannot flood the panel', async () => {
  const r = await Promise.all(Array.from({ length: 300 }, () => call('GET', '/api/state', undefined, { from: '198.51.100.77' })));
  assert.ok(r.some(x => x.s === 429));
  assert.equal((await call('GET', '/api/state')).s, 200);
});

test('an invite works once, also at the same moment', async () => {
  const t = (await owner('POST', '/api/invites', { role: 'Admin', servers: [] })).d.token;
  const r = await Promise.all(['one11', 'two22', 'three33'].map(username => call('POST', '/api/invite/' + t, { username, password: pw(5) })));
  assert.deepEqual(r.map(x => x.s).sort(), [200, 404, 404]);
});

test('registration is limited per address and can be turned off', async () => {
  const codes = [];
  for (let i = 0; i < 12; i++) codes.push((await call('POST', '/api/register', { username: 'x', password: 'y' }, { from: '198.51.100.20' })).s);
  assert.deepEqual(codes.slice(10), [429, 429]);
  const v6 = [];
  for (let i = 0; i < 11; i++) v6.push((await call('POST', '/api/register', {}, { from: `2001:db8:1:2::${i + 1}` })).s);
  assert.equal(v6[10], 429);
  await owner('PATCH', '/api/settings', { registration: false });
  assert.equal((await call('POST', '/api/register', { username: 'late', password: pw(1) })).s, 403);
  assert.equal((await call('GET', '/api/state')).d.registration, false);
  await owner('PATCH', '/api/settings', { registration: true });
});

test('password guessing is blocked, also many at once', async () => {
  const tries = await Promise.all(Array.from({ length: 12 }, (_, i) => call('POST', '/api/login', { username: 'boss', password: 'guess-' + i }, { from: '198.51.100.30' })));
  assert.equal(tries.filter(r => r.s === 401).length, 5);
  assert.equal((await call('POST', '/api/login', { username: 'boss', password: pw(1) }, { from: '198.51.100.30' })).s, 429);
  assert.equal((await call('POST', '/api/login', { username: 'boss', password: pw(1) })).s, 200);
});

test('timing does not reveal which names exist', async () => {
  const time = async username => { const t = []; for (let i = 0; i < 5; i++) { const a = performance.now(); await call('POST', '/api/login', { username, password: 'nope-nope' }); t.push(performance.now() - a); } return t.sort((x, y) => x - y)[2]; };
  const real = await time('boss'), fake = await time('ghost');
  assert.ok(real / fake < 2 && fake / real < 2, `${real} vs ${fake}`);
});

test('broken requests cannot crash the panel', async () => {
  const up = (h, p = '/ws') => `GET ${p} HTTP/1.1\r\nHost: x\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n${h}\r\n\r\n`;
  assert.match(await raw(up('Cookie: a=%; zx_session=%')), /401/);
  await raw(up('Cookie: zx_session=__proto__')); await raw(up('X: y', '/ws%')); await alive();
  const f = await friend('crasher');
  for (const m of ['null', '1', '{', '[]', '{"sub":{}}', '{"sub":"__proto__"}', 'x'.repeat(5000)]) { const w = await socket(f.cookie); w.on('error', () => {}); w.send(m); await wait(30); w.terminate(); }
  const w = await socket(f.cookie); w.on('error', () => {}); w._socket.write(Buffer.from([0xff, 0xff, 0xff, 0xff]));
  await alive();
});

test('other websites cannot use a signed-in browser', async () => {
  assert.equal((await call('POST', '/api/invites', { role: 'Admin' }, { cookie: ownerCookie, headers: { 'X-Zentrix': '' } })).s, 403);
  await assert.rejects(socket(ownerCookie, { Origin: 'https://evil.example' }));
  await assert.rejects(socket(ownerCookie, { Origin: 'null' }));
  (await socket(ownerCookie, { Origin: B })).terminate();
});

test('removing a user or changing a password ends sessions at once', async () => {
  const f = await friend('leaver'), w = await socket(f.cookie), closed = new Promise(r => w.on('close', r));
  await owner('DELETE', `/api/users/${f.id}`);
  assert.equal(await closed, 4401);
  assert.equal((await call('GET', '/api/servers', null, { cookie: f.cookie })).s, 401);
  const g = await friend('changer'), two = (await call('POST', '/api/login', { username: 'changer', password: g.password })).c;
  assert.equal((await call('POST', '/api/me/password', { current: g.password, next: pw(88) }, { cookie: g.cookie })).s, 200);
  assert.equal((await call('GET', '/api/servers', null, { cookie: two })).s, 401);
  assert.equal((await call('GET', '/api/servers', null, { cookie: g.cookie })).s, 200);
});

test('a banned account is out at once and stays out', async () => {
  const f = await friend('bannedguy'), w = await socket(f.cookie);
  const closed = new Promise(r => w.on('close', r));
  assert.equal((await owner('POST', `/api/users/${f.id}/ban`, { banned: true })).s, 200);
  assert.equal((await call('GET', '/api/servers', undefined, { cookie: f.cookie })).s, 401);
  assert.equal(await Promise.race([closed, wait(5000)]), 4401);
  const r = await call('POST', '/api/login', { username: f.username, password: f.password });
  assert.deepEqual([r.s, r.c], [403, '']);
  assert.equal((await owner('POST', `/api/users/${f.id}/ban`, { banned: false })).s, 200);
  assert.equal((await call('POST', '/api/login', { username: f.username, password: f.password })).s, 200);
  const me = (await owner('GET', '/api/state')).d.user.id;
  assert.equal((await owner('POST', `/api/users/${me}/ban`, { banned: true })).s, 400, 'the owner cannot lock themselves out');
  const ins = (await owner('GET', '/api/insights')).d;
  assert.ok(ins.people.find(p => p.username === 'boss').visits > 0);
  assert.ok(ins.days[0].req > 0);
});

test('two-factor codes work once, are limited, and cannot be replaced', async () => {
  const f = await friend('twofactor'), o = { cookie: f.cookie };
  const { secret } = (await call('POST', '/api/me/2fa/start', {}, o)).d;
  assert.equal((await call('POST', '/api/me/2fa/enable', { code: totp(secret, -1) }, o)).s, 200);
  assert.equal((await call('POST', '/api/me/2fa/start', {}, o)).s, 409);
  const login = code => call('POST', '/api/login', { username: 'twofactor', password: f.password, code });
  assert.deepEqual((await login()).d, { needCode: true });
  const code = totp(secret);
  assert.equal((await login(code)).s, 200);
  assert.equal((await login(code)).s, 401);
  for (let i = 0; i < 4; i++) await login('000000');
  assert.equal((await login(totp(secret, 1))).s, 429);
});

test('friends see only what they were given', async () => {
  const sid = (await owner('POST', '/api/servers', { name: 'Zip', source: { type: 'zip' }, ram: 1, port: 25999, eula: true })).d.id;
  const out = await friend('outsider'), inn = await friend('insider', 'Player', [sid]), adm = await friend('srvadmin', 'Admin', [sid]);
  assert.deepEqual((await call('GET', '/api/servers', null, { cookie: out.cookie })).d, []);
  assert.deepEqual((await call('GET', '/api/activity', null, { cookie: out.cookie })).d, []);
  for (const u of [`/api/servers/${sid}`, '/api/users', '/api/settings', '/api/node']) assert.equal((await call('GET', u, null, { cookie: out.cookie })).s, 403, u);
  for (const u of ['files', 'mods', 'backups', 'players', 'properties']) assert.equal((await call('GET', `/api/servers/${sid}/${u}`, null, { cookie: inn.cookie })).s, 403, u);
  for (const p of ['../../data.json', '..\\..\\config.json', '/../../data.json']) assert.equal((await call('GET', `/api/servers/${sid}/files/read?path=${encodeURIComponent(p)}`, null, { cookie: adm.cookie })).s, 400);
  assert.equal((await call('POST', `/api/servers/${sid}/mods/delete`, { file: '../../x.jar' }, { cookie: adm.cookie })).s, 400);
  const w = await socket(inn.cookie); w.send(JSON.stringify({ sub: sid })); await wait(200);
  assert.ok(!w.msgs.some(m => m.t === 'backlog')); w.terminate();
});

test('each account has one private server with full control', async () => {
  const a = await friend('diddyblood'), b = await friend('otherguy'), mod = await friend('amoderator', 'Moderator'), adm = await friend('seesall', 'Admin');
  const as = (f, m, u, body) => call(m, u, body, { cookie: f.cookie });
  const make = (f, over = {}) => as(f, 'POST', '/api/servers', { name: 'Mine', source: { type: 'zip' }, ram: 1, port: 25570, eula: true, ...over });
  assert.equal((await make(a, { ram: 4096 })).s, 403, 'too much memory');
  assert.equal((await make(a, { port: 8080 })).s, 403, 'a port that is not for games');
  const tries = await Promise.all([make(a), make(a, { port: 25571 }), make(a, { port: 25572 })]);
  assert.deepEqual(tries.map(r => r.s).sort(), [200, 409, 409], 'only one each, even at the same moment');
  const id = tries.find(r => r.s === 200).d.id, u = '/api/servers/' + id;

  const mine = (await as(a, 'GET', '/api/servers')).d;
  assert.deepEqual([mine.length, mine[0].mine, mine[0].perms.includes('files'), mine[0].perms.includes('delete'), 'ownerId' in mine[0]], [1, true, true, true, false]);
  assert.equal((await as(a, 'PATCH', u, { name: 'Renamed', ram: 1, jvmFlags: '' })).s, 200);
  assert.equal((await as(a, 'PATCH', u, { ram: 4096 })).s, 403);
  assert.equal((await as(a, 'PATCH', u, { port: 3000 })).s, 403);
  assert.equal((await as(a, 'GET', u + '/backups')).s, 200);

  const w = await socket(b.cookie); w.send(JSON.stringify({ sub: id }));
  for (const f of [b, mod]) {
    assert.ok(!JSON.stringify((await as(f, 'GET', '/api/servers')).d).includes(id));
    assert.ok(!JSON.stringify((await as(f, 'GET', '/api/activity')).d).includes('Renamed'));
    for (const [m, p] of [['GET', ''], ['PATCH', ''], ['DELETE', ''], ['GET', '/files'], ['GET', '/backups'], ['POST', '/power'], ['POST', '/command'], ['POST', '/backups']]) assert.equal((await as(f, m, u + p, m === 'GET' ? undefined : { action: 'start', ram: 1 })).s, 403, m + p);
  }
  await wait(2500);
  assert.ok(!JSON.stringify(w.msgs).includes(id), 'nothing about it over the live connection'); w.terminate();
  for (const body of [{ ownerId: b.id }, { perms: ['delete'] }]) await as(a, 'PATCH', u, body);
  assert.equal((await as(b, 'GET', u)).s, 403);

  const seen = (await as(adm, 'GET', '/api/servers')).d.find(s => s.id === id);
  assert.deepEqual([seen.ownerName, seen.perms.includes('files'), seen.perms.includes('delete')], ['diddyblood', true, false]);
  assert.equal((await as(adm, 'DELETE', u)).s, 403);
  assert.equal((await owner('GET', u)).d.ownerName, 'diddyblood');
  assert.equal((await owner('PATCH', u, { port: 25990 })).s, 200, 'the owner has no such limits');
  assert.equal((await as(a, 'PATCH', u, { port: 25990, name: 'Still mine' })).s, 200, 'and the friend can still save');

  assert.equal((await as(a, 'DELETE', u)).s, 200);
  assert.equal((await make(a)).s, 200);
  const next = (await as(a, 'GET', '/api/servers')).d[0].id;
  assert.equal((await owner('DELETE', '/api/users/' + a.id)).s, 200);
  assert.equal((await owner('GET', '/api/servers')).d.find(s => s.id === next).ownerId, null);
  assert.equal((await owner('DELETE', '/api/servers/' + next)).s, 200);
});

test('every route refuses strangers, and friends without rights', async () => {
  const src = fs.readFileSync(ENTRY, 'utf8');
  const routes = [...src.matchAll(/app\.(get|post|put|patch|delete)\('(\/api\/[^']*)'/g)].map(m => [m[1].toUpperCase(), m[2]]);
  assert.ok(routes.length > 50);
  const sid = (await owner('GET', '/api/servers')).d[0].id, f = await friend('nobodyhere');
  const open = ['/api/state', '/api/setup', '/api/login', '/api/logout', '/api/register', '/api/invite/:token', '/api/code', '/api/code/send'];
  const anyFriend = [...open, '/api/me/password', '/api/me/email', '/api/me/2fa/start', '/api/me/2fa/enable', '/api/me/2fa/disable', '/api/servers', '/api/activity', '/api/browse', '/api/browse/versions', '/api/meta/mc', '/api/meta/loader'];
  for (const [m, r] of routes) {
    const u = r.replace(':id', sid).replace(':sid', 'x').replace(':name', 'x').replace(':token', 'x');
    const body = m === 'GET' ? undefined : {};
    if (!open.includes(r)) assert.equal((await call(m, u, body)).s, 401, `stranger ${m} ${r}`);
    if (!anyFriend.includes(r)) assert.equal((await call(m, u, body, { cookie: f.cookie })).s, 403, `friend ${m} ${r}`);
  }
});

test('nothing public leaks files, secrets or server details', async () => {
  const st = (await call('GET', '/api/state')).d;
  assert.deepEqual(Object.keys(st).sort(), ['needsSetup', 'panelName', 'registration', 'user', 'version']);
  for (const p of ['/data.json', '/config.json', '/.env', '/.git/config', '/package.json', '/src/index.js', '/..%2fpackage.json', '/%2e%2e/package.json', '/..%5cpackage.json', '/api/../data.json']) {
    const out = await raw(`GET ${p} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n`);
    assert.ok(!/"dependencies"|"users"|repositoryformatversion|import express/.test(out), p);
  }
  await owner('PATCH', '/api/settings', { curseforgeKey: 'dummy-secret-key' });
  assert.ok(!JSON.stringify((await owner('GET', '/api/settings')).d).includes('dummy-secret-key'));
  assert.ok(!/scrypt|totpPending|"pass"/.test(JSON.stringify((await owner('GET', '/api/users')).d)));
});

test('headers protect the page, and stored data holds no usable secrets', async () => {
  const r = await call('GET', '/register');
  assert.match(r.h.get('content-security-policy'), /script-src 'self';/);
  const login = await fetch(B + '/api/login', { method: 'POST', headers: { 'X-Zentrix': '1', 'Content-Type': 'application/json', 'X-Forwarded-Proto': 'https', 'X-Forwarded-For': '192.0.2.77' }, body: JSON.stringify({ username: 'boss', password: pw(1) }) });
  assert.match(login.headers.get('set-cookie'), /HttpOnly; Secure; SameSite=Lax/);
  assert.ok(login.headers.get('strict-transport-security'));
  await wait(400);
  const file = fs.readFileSync(path.join(data, 'data.json'), 'utf8');
  assert.ok(!file.includes(ownerCookie.split('=')[1]) && !file.includes(pw(1)));
});

test('accounts from version 0.1.0 still work, and a damaged file never reopens setup', async () => {
  proc.kill(); await wait(400);
  const f = path.join(data, 'data.json'), good = JSON.parse(fs.readFileSync(f, 'utf8')), salt = crypto.randomBytes(16);
  good.users[0].pass = `scrypt$${salt.toString('hex')}$${crypto.scryptSync('oldpass8', salt, 64).toString('hex')}`;
  delete good.requests;
  fs.writeFileSync(f, JSON.stringify(good)); proc = await boot(data);
  for (let i = 0; i < 2; i++) assert.equal((await call('POST', '/api/login', { username: good.users[0].username, password: 'oldpass8' })).s, 200);
  proc.kill(); await wait(400);
  fs.writeFileSync(f, '{"users":[{'); proc = await boot(data);
  await wait(300);
  assert.notEqual(proc.exitCode, null);
  assert.match(proc.err, /Cannot read/);
  assert.equal(fs.readFileSync(f, 'utf8'), '{"users":[{');
});
