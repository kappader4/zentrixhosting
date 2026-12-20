// Insights and bans. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';

test('countries, visits and time on the page', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zx-ins-'));
  process.env.ZENTRIX_DATA = dir;
  const ins = await import('../src/insights.js');
  const { db, persistNow } = await import('../src/store.js');
  t.after(async () => { await new Promise(r => setTimeout(r, 400)); fs.rmSync(dir, { recursive: true, force: true }); });
  const f = path.join(dir, 'c.gz');
  fs.writeFileSync(f, zlib.gzipSync('0.0.0.0,0.255.255.255,ZZ\n1.0.0.0,1.0.0.255,AU\n1.0.1.0,223.255.255.255,CH\n::,1fff:ffff::,ZZ\n2001:db8::,2001:db8:0:ffff::,DE\n2001:db9::,ffff::,FR\n'));
  assert.equal(ins.country('1.0.0.9'), null);
  await ins.loadCountries(f);
  assert.deepEqual(['1.0.0.0', '1.0.0.255', '1.0.1.0', '203.0.113.5', '0.1.1.1', '192.168.1.5', '2001:db8::1', '2001:db9:1::', '::1', 'junk', ''].map(ins.country), ['AU', 'AU', 'CH', 'CH', null, 'home', 'DE', 'FR', 'home', null, null]);

  const u = { id: 'u1', username: 'kim' };
  db.data.users.push(u);
  let now = Date.now();
  t.mock.method(Date, 'now', () => now);
  const ua = 'Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/140.0 Safari/537.36';
  ins.visit('tok', u, '1.0.1.1', ua); ins.visit('tok', u, '1.0.1.1', ua);
  for (let i = 0; i < 100; i++) ins.beat('tok');
  for (let i = 0; i < 3; i++) { now += 30000; ins.beat('tok'); }
  ins.beat('stranger');
  assert.equal(db.insights.visits.length, 1, 'a reload is the same visit');
  assert.equal(db.insights.visits[0].ms, 120000, 'time cannot be inflated');
  now += 60 * 60000; ins.beat('tok');
  const r = ins.report();
  assert.equal(r.people[0].visits, 2);
  assert.deepEqual([r.recent[0].country, r.recent[0].device, r.recent[0].username], ['CH', 'Chrome, Windows', 'kim']);
  ins.forget('u1');
  assert.equal(db.insights.visits.length, 0);
  persistNow();
});
