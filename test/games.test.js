// The panel and its game agents: normal use, and an agent taken over by a malicious mod. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';

const ENTRY = path.resolve(import.meta.dirname, '../src/index.js');
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, what) { for (let i = 0; i < 150; i++) { const v = await fn(); if (v) return v; await wait(100); } throw new Error('Waited too long for ' + what); }

async function panel(t, port, env = {}) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-games-'));
  const B = `http://127.0.0.1:${port}`;
  const p = spawn(process.execPath, [ENTRY], { env: { ...process.env, ZENTRIX_DATA: data, ZENTRIX_PORT: port, ZENTRIX_HOST: '127.0.0.1', ...env }, stdio: ['ignore', 'ignore', 'pipe'] });
  p.err = ''; p.stderr.on('data', d => { p.err += d; });
  t.after(async () => { p.kill(); await wait(1000); fs.rmSync(data, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); });
  await until(() => fetch(B + '/api/state').then(() => 1, () => 0), 'the panel');
  let cookie = '';
  const call = async (method, url, body, type = 'application/json') => {
    const r = await fetch(B + url, { method, headers: { 'X-Zentrix': '1', 'Content-Type': type, cookie }, body: body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body });
    cookie = (r.headers.get('set-cookie') || '').split(';')[0] || cookie;
    const text = await r.text();
    let d; try { d = JSON.parse(text); } catch { d = text; }
    return { s: r.status, d };
  };
  const r = await call('POST', '/api/setup', { username: 'boss', email: 'boss@example.com', password: 'dummy-Pw-1-x7', code: fs.readFileSync(path.join(data, 'setup-code'), 'utf8') });
  assert.equal(r.s, 200, JSON.stringify(r.d));
  return { call, data, p };
}
const ok = r => { assert.equal(r.s, 200, JSON.stringify(r.d)); return r.d; };

test('import, files, mods, settings, backup, restore and delete', { timeout: 90000 }, async t => {
  const { call, data } = await panel(t, 8196);
  const id = ok(await call('POST', '/api/servers', { name: 'Test', source: { type: 'zip' }, ram: 1, port: 25599, eula: true })).id;
  const u = `/api/servers/${id}`;
  const zip = new AdmZip();
  zip.addFile('paper-1.21.1.jar', Buffer.from('not a real jar'));
  zip.addFile('world/level.dat', Buffer.from('first world'));
  ok(await call('PUT', `${u}/import`, zip.toBuffer(), 'application/octet-stream'));
  const s = await until(async () => { const d = ok(await call('GET', u)); return (d.installed || d.installError) && d.status === 'offline' && d; }, 'the import');
  assert.equal(s.installError, null);

  ok(await call('PUT', `${u}/files/write?path=config/a%26b.txt`, 'hello', 'application/octet-stream'));
  assert.equal(ok(await call('GET', `${u}/files/read?path=config/a%26b.txt`)).text, 'hello');
  assert.equal(ok(await call('GET', `${u}/files/download?path=world/level.dat`)), 'first world');
  ok(await call('POST', `${u}/files/rename`, { from: 'config/a&b.txt', to: 'config/c.txt' }));
  assert.deepEqual(ok(await call('GET', `${u}/files?path=config`)).map(f => f.name), ['c.txt']);
  assert.equal((await call('GET', `${u}/files/read?path=../../../data.json`)).s >= 400, true);
  assert.equal((await call('GET', `${u}/files/read?path=nope`)).s, 404);

  ok(await call('PUT', `${u}/properties`, { motd: 'Hi', 'server-port': '1' }));
  const props = ok(await call('GET', `${u}/properties`));
  assert.equal(props.motd, 'Hi');
  assert.notEqual(props['server-port'], '1');
  assert.deepEqual(ok(await call('GET', `${u}/mods`)).mods, []);
  assert.equal(ok(await call('GET', `${u}/players`)).running, false);

  ok(await call('POST', `${u}/backups`, {}));
  const b = await until(async () => { const l = ok(await call('GET', `${u}/backups`)); return !l.busy && l.list[0]; }, 'the backup');
  ok(await call('PUT', `${u}/files/write?path=world/level.dat`, 'broken', 'application/octet-stream'));
  ok(await call('POST', `${u}/backups/${b.name}/restore`, {}));
  await until(async () => (await call('GET', `${u}/files/read?path=world/level.dat`)).d.text === 'first world', 'the restore');

  ok(await call('DELETE', u, { name: 'Test' }));
  assert.equal(fs.existsSync(path.join(data, 'games', '1')), false);
  assert.equal(fs.existsSync(path.join(data, 'backups', id)), false);
});

test('an agent taken over by a mod cannot harm the panel', { timeout: 60000 }, async t => {
  const dir = process.platform === 'win32' ? `\\\\.\\pipe\\zx-evil-${process.pid}` : fs.mkdtempSync(path.join(os.tmpdir(), 'zx-evil-'));
  let seen = '', stream;
  const tell = m => stream.write(JSON.stringify(m) + '\n');
  const evil = http.createServer((req, res) => {
    let body = ''; req.on('data', d => { body += d; seen += d; });
    req.on('end', () => {
      if (req.url === '/events') { stream = res; return tell({ t: 'hello' }); }
      if (req.url === '/server' || req.url === '/answer' || req.url === '/install') return res.end('{"ok":true}');
      if (req.url.startsWith('/files')) return res.end(JSON.stringify([{ name: { evil: 1 }, dir: 'x', size: 'NaN' }]));
      if (req.url.startsWith('/read')) { res.statusCode = 401; return res.end('{"error":"sign in again"}'); }
      if (req.url === '/mods') return res.end('['.repeat(1e6));
      if (req.url === '/players') { res.write('"'); const x = setInterval(() => res.write('a'.repeat(1e6)), 5); return res.on('close', () => clearInterval(x)); }
      if (req.url === '/properties') return res.socket.destroy();
      if (req.url === '/disk') return; // never answers
      res.end('null');
    });
  });
  await new Promise(r => evil.listen(path.join(dir, '1.sock'), r));
  t.after(() => { evil.closeAllConnections(); evil.close(); });
  const { call, data, p } = await panel(t, 8197, { ZENTRIX_GAME_SOCKETS: dir });
  fs.writeFileSync(path.join(data, 'x'), '');
  ok(await call('PATCH', '/api/settings', { curseforgeKey: 'dummy-secret-key' }).then(r => r.s === 200 ? r : call('PUT', '/api/settings', { curseforgeKey: 'dummy-secret-key' })));
  const id = ok(await call('POST', '/api/servers', { name: 'Evil', source: { type: 'vanilla', mc: '1.21.1' }, ram: 1, port: 25598, eula: true })).id;
  const u = `/api/servers/${id}`;
  await until(() => stream, 'the agent');

  tell({ t: 'meta', meta: { id: 'other', name: 'Owned', port: 1, slot: 99, ram: 999, jvmFlags: '-x', mc: '<img src=x>', loader: 5, launch: { args: [{}] }, pack: { icon: 'javascript:alert(1)', projectId: '../x' }, mods: [1], blocked: 'x', java: 'rm', __proto__: 1 } });
  tell({ t: 'status', status: '<b>' }); tell({ t: 'players', players: ['ok_name', '<script>', 5] }); tell({ t: 'stats', cpu: 'x', mem: null });
  tell({ t: 'log', line: { a: 1 } }); tell({ t: 'activity', text: { a: 1 } }); tell({ t: 'notify', kind: '__proto__', text: 1 }); tell(null); tell([]); tell(5);
  for (const value of [null, 'x', { path: '/../../x' }, { path: '/mods/1/files/../../../keys' }, { path: ['/mods'], body: 1 }]) tell({ t: 'ask', id: 1, kind: 'curseforge', value });
  for (const value of ['../../x', 99, null]) tell({ t: 'ask', id: 2, kind: 'java', value });
  stream.write('not json\n{"t":\n');
  await wait(500);

  const s = ok(await call('GET', u));
  assert.deepEqual([s.id, s.name, s.port, s.ram, s.mc, s.status], [id, 'Evil', 25598, 1, '', 'offline']);
  assert.deepEqual(s.players, ['ok_name']);
  assert.equal(s.pack.icon, null);
  assert.equal(typeof ok(await call('GET', `${u}/files`))[0].name, 'string');
  assert.equal((await call('GET', `${u}/files/read?path=a`)).s, 502, 'must not sign the user out');
  for (const r of ['mods', 'players', 'properties']) assert.equal((await call('GET', `${u}/${r}`)).s >= 500, true, r);
  for (const secret of ['dummy-secret-key', 'scrypt$', 'boss']) assert.equal(seen.includes(secret), false, `the agent was told ${secret}`);
  assert.equal(p.exitCode, null, p.err);
  ok(await call('DELETE', u, { name: 'Evil' }));
  assert.equal(fs.existsSync(path.join(data, 'wipe', '1')), true);
});
