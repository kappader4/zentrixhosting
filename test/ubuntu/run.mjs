// Installs version 0.2.0 on a throwaway Ubuntu machine, updates it to this version, and lets a malicious "mod"
// (Evil.java) loose in it. It changes the whole machine, so it only runs on GitHub's test machines (as root).
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import AdmZip from 'adm-zip';

if (!process.env.GITHUB_ACTIONS) { console.error('Only for GitHub Actions.'); process.exit(1); }
const HERE = path.resolve(import.meta.dirname, '../..');
const DATA = '/var/lib/zentrixhosting', GAMES = '/var/lib/zentrixhosting-games';
const sh = (cmd, env = {}) => execFileSync('bash', ['-c', `exec 2> >(tee /tmp/zx-stderr >&2); ${cmd}`], { encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'], maxBuffer: 1e8 });
const quiet = cmd => { try { return sh(cmd + ' 2>&1').trim(); } catch (e) { return String(e.stdout || e.message).trim(); } };
const wait = ms => new Promise(r => setTimeout(r, ms));
const until = async (what, fn, s = 90) => { for (let i = 0; i < s * 2; i++) { const v = await Promise.resolve().then(fn).catch(() => 0); if (v) return v; await wait(500); } throw new Error('Waited too long for ' + what); };
const note = (kind, text) => console.log(`::${kind}::${String(text).replace(/%/g, '%25').replace(/\r?\n/g, '%0A')}`);
let failed = 0;
const check = (name, good, detail = '') => { console.log(`${good ? 'PASS' : 'FAIL'} ${name} ${detail}`); if (!good) { failed++; note('error', `${name} ${detail}`); } };

let where = { host: '127.0.0.1', port: 8080 }, cookie = '';
function call(method, url, body, type = 'application/json') {
  return new Promise((ok, no) => {
    const data = body === undefined ? undefined : type === 'application/json' ? JSON.stringify(body) : body;
    const req = http.request({ ...where, method, path: url, headers: { Host: 'localhost', 'X-Zentrix': '1', 'X-Forwarded-For': '203.0.113.9', 'Content-Type': type, 'Content-Length': data ? Buffer.byteLength(data) : 0, Cookie: cookie } }, async res => {
      let t = ''; for await (const d of res) t += d;
      cookie = (res.headers['set-cookie']?.[0] || '').split(';')[0] || cookie;
      let d; try { d = JSON.parse(t); } catch { d = t; }
      ok({ s: res.statusCode, d });
    });
    req.on('error', no); req.end(data);
  });
}
const good = async (...a) => { const r = await call(...a); assert.equal(r.s, 200, `${a[0]} ${a[1]}: ${JSON.stringify(r.d).slice(0, 300)}`); return r.d; };
const status = async id => (await good('GET', `/api/servers/${id}`)).status;
const power = async (id, a, want) => { await good('POST', `/api/servers/${id}/power`, { action: a }); await until(`${a} ${want}`, async () => await status(id) === want); };
const lan = Object.values(os.networkInterfaces()).flat().find(i => i.family === 'IPv4' && !i.internal).address;

/** Start the bad server and collect what its attack could reach. */
async function attack(id) {
  await power(id, 'start', 'online');
  await good('POST', `/api/servers/${id}/command`, { command: 'attack ' + lan });
  const { WebSocket } = await import('ws');
  const lines = [];
  const ws = new WebSocket(where.socketPath ? `ws+unix://${where.socketPath}:/ws` : 'ws://127.0.0.1:8080/ws', { headers: { Cookie: cookie, Host: 'localhost' } });
  ws.on('message', m => { const j = JSON.parse(m); if (j.t === 'log') lines.push(j.line); if (j.t === 'logs' || Array.isArray(j.lines)) lines.push(...(j.lines || j.log || [])); });
  await new Promise((r, no) => { ws.on('open', r); ws.on('error', no); });
  ws.send(JSON.stringify({ sub: id }));
  await until('the attack to finish', () => lines.includes('TRY done'), 120);
  ws.close();
  return Object.fromEntries(lines.filter(l => l.includes(' = ')).map(l => l.slice(4).split(' = ')));
}

async function main() {
  fs.writeFileSync('/tmp/zx-host-marker', 'x');
  http.createServer((q, r) => r.end('local')).listen(9999, '::');
  const build = fs.mkdtempSync('/tmp/evil-');
  sh(`"$JAVA_HOME_21_X64/bin/javac" --release 21 -d ${build} ${HERE}/test/ubuntu/Evil.java && cd ${build} && "$JAVA_HOME_21_X64/bin/jar" cfe server.jar Evil *.class`);
  const zip = new AdmZip(); zip.addLocalFile(build + '/server.jar'); zip.addFile('world/level.dat', Buffer.from('my world'));

  console.log('--- install 0.2.0');
  sh(`git -C ${HERE} show 63d4116:install.sh > /tmp/old.sh && git config --system --add safe.directory '*' && git -C ${HERE} branch -f old-version 63d4116 && bash /tmp/old.sh`, { ZENTRIX_REPO: 'file://' + HERE, ZENTRIX_BRANCH: 'old-version' });
  await until('0.2.0', async () => (await call('GET', '/api/state')).s === 200);
  await good('POST', '/api/setup', { username: 'boss', password: 'dummy-Pw-1-x7', code: fs.readFileSync(DATA + '/setup-code', 'utf8') });
  const id = (await good('POST', '/api/servers', { name: 'Evil', source: { type: 'zip' }, ram: 1, port: 25565, eula: true })).id;
  await good('PUT', `/api/servers/${id}/import`, zip.toBuffer(), 'application/octet-stream');
  await until('the import', async () => { const s = await good('GET', `/api/servers/${id}`); if (s.installError) note('error', s.installError); return s.installed && s.status === 'offline'; }, 180);
  const old = await attack(id);
  console.log(old);
  check('the attack is real: it works on 0.2.0', /^REACHED/.test(old['read-data.json']) && /^REACHED/.test(old['home-network']), JSON.stringify(old));
  await power(id, 'stop', 'offline');
  await good('POST', `/api/servers/${id}/backups`, {});
  await until('the backup', async () => { const b = await good('GET', `/api/servers/${id}/backups`); return !b.busy && b.list.length; });

  console.log('--- update to this version, with a domain');
  console.log(sh(`git -C ${HERE} branch -f new-version HEAD && bash ${HERE}/install.sh --domain localhost`, { ZENTRIX_REPO: 'file://' + HERE, ZENTRIX_BRANCH: 'new-version' }));
  where = { socketPath: '/run/zentrixhosting/panel.sock' };
  await until('the new version', async () => (await call('GET', '/api/state')).s === 200);
  sh('truncate -s 5G /hdd.img && mkfs.ext4 -q /hdd.img && mkdir -p /mnt/hdd');
  check('refuses a folder without a drive', /No drive is mounted/.test(quiet(`bash ${HERE}/install.sh --backups /mnt/hdd`)));
  sh('mount -o loop /hdd.img /mnt/hdd');
  sh(`bash ${HERE}/install.sh --backups /mnt/hdd`, { ZENTRIX_REPO: 'file://' + HERE, ZENTRIX_BRANCH: 'new-version' });
  check('running the update twice is fine', /done|open|https/i.test(sh(`bash ${HERE}/install.sh`, { ZENTRIX_REPO: 'file://' + HERE, ZENTRIX_BRANCH: 'new-version' })));
  await until('the new version', async () => (await call('GET', '/api/state')).s === 200);
  check('HTTPS works through Caddy', quiet('curl -sk -o /dev/null -w "%{http_code}" https://localhost/api/state') === '200');
  check('the panel has no open port', quiet('curl -s -m 3 -o /dev/null http://127.0.0.1:8080/ && echo open || echo closed') === 'closed');
  check('Caddy has no control port', quiet('curl -s -m 3 -o /dev/null http://127.0.0.1:2019/config/ && echo open || echo closed') === 'closed');
  if ((await call('GET', '/api/servers')).s === 401) await good('POST', '/api/login', { username: 'boss', password: 'dummy-Pw-1-x7' });
  const S = `/api/servers/${id}`;
  const s = await good('GET', S);
  check('the server survived the update', s.name === 'Evil' && s.installed && s.port === 25565, JSON.stringify(s));
  check('the world survived the update', (await call('GET', `${S}/files/read?path=world/level.dat`)).d.text === 'my world');
  check('the backup survived the update', (await good('GET', `${S}/backups`)).list.length === 1);
  check('the server has its own user', quiet(`stat -c %U ${GAMES}/1/servers/${id}/server.jar`) === 'zxgame1');
  check('no planted link changed who owns the accounts', quiet(`stat -c '%U %a' ${DATA}/data.json`) === 'zentrix 600', quiet(`ls -la ${DATA}`));

  check('the backup moved to the other drive', quiet(`find /mnt/hdd/zentrixhosting-backups/${id} -name '*.tar.gz' -user zentrix | wc -l`) === '1' && quiet(`find ${DATA}/backups -type f | wc -l`) === '0');

  console.log('--- attack this version');
  const now = await attack(id);
  console.log(now);
  const may = new Set(['internet', 'plant-symlink', 'plant-folder-link', 'stay-behind', 'done']);
  for (const [k, v] of Object.entries(now)) if (!may.has(k)) check(`mod: ${k}`, v.startsWith('blocked'), v);
  check('the attack ran in full', Object.keys(now).length === Object.keys(old).length && Object.keys(now).length > 25, Object.keys(now).length);
  check('mods still reach the internet', now.internet === 'REACHED connected', now.internet);
  for (const h of ['127.0.0.1', lan]) check(`players can join over ${h}`, await new Promise(r => { const c = net.connect(25565, h); c.on('data', d => r(String(d) === 'hello')); c.on('error', () => r(false)); }));
  for (const f of ['stolen.json', 'stolen/data.json', 'stolen/config.json']) { const r = await call('GET', `${S}/files/read?path=${f}`); check(`the Files tab does not follow ${f}`, r.s >= 400, JSON.stringify(r.d).slice(0, 200)); }
  const st = await good('GET', S);
  check('memory and CPU are measured', await until('stats', async () => (await good('GET', S)).mem > 0, 10).catch(() => false), JSON.stringify(st));

  console.log('--- limits');
  const asPanel = c => quiet(`runuser -u zentrix -- ${c} && echo open || echo closed`).split('\n').at(-1);
  // a pretend computer at home, on a network of its own
  sh('ip netns add home && ip link add zx0 type veth peer name zx1 netns home && ip addr add 10.99.0.1/24 dev zx0 && ip link set zx0 up && ip -n home addr add 10.99.0.2/24 dev zx1 && ip -n home link set zx1 up && ip -n home link set lo up && (setsid ip netns exec home python3 -m http.server 80 >/dev/null 2>&1 &) ; sleep 3');
  check('the pretend home computer answers others', quiet('curl -s -m 5 -o /dev/null http://10.99.0.2/ && echo open') === 'open');
  check('the panel cannot reach the home computer', asPanel('curl -s -m 5 -o /dev/null http://10.99.0.2/') === 'closed');
  check('a game server cannot reach the home computer', quiet('runuser -u zxgame1 -- curl -s -m 5 -o /dev/null http://10.99.0.2/ && echo open || echo closed').split('\n').at(-1) === 'closed');
  check('the panel still reaches the internet', asPanel('curl -s -m 10 -o /dev/null https://api.modrinth.com/') === 'open');
  check('game servers share limited memory', /^\d+$/.test(quiet('systemctl show -P MemoryMax zentrixgames.slice')) && quiet('systemctl show -P Slice zentrix-game@1.service') === 'zentrixgames.slice');
  const boss = cookie, inv = (await good('POST', '/api/invites', { role: 'Player' })).token;
  cookie = '';
  await good('POST', '/api/invite/' + inv, { username: 'friend', email: 'friend@example.com', password: 'dummy-Pw-2-x8' });
  const fid = (await good('POST', '/api/servers', { name: 'Friend', source: { type: 'zip' }, ram: 1, port: 25566, eula: true })).id;
  check('a friend sees only their own server', (await good('GET', '/api/servers')).map(s => s.id).join() === fid);
  check('a friend cannot open another server', (await call('GET', `/api/servers/${id}/files`)).s === 403);
  await good('GET', `/api/servers/${fid}/files`);
  check('a friend\'s server is held to its memory', await until('the memory limit', async () => quiet('systemctl show -P MemoryMax zentrix-game@2.service') === String(2304 * 1024 ** 2), 100).catch(() => false), quiet('systemctl show -P MemoryMax zentrix-game@2.service; cat /var/lib/zentrixhosting/limits'));
  check('the owner\'s server is not', quiet('systemctl show -P MemoryMax zentrix-game@1.service') === 'infinity');
  await good('DELETE', `/api/servers/${fid}`);
  cookie = boss;
  const free = +quiet(`df --output=avail -B1 ${GAMES} | tail -1`);
  sh(`fallocate -l ${free - 7 * 1024 ** 3} /ballast`);
  await good('POST', `/api/servers/${id}/command`, { command: 'fill' });
  check('a mod that fills the drive is stopped', await until('the guard', async () => quiet('systemctl is-active zentrix-game@1.service') !== 'active', 240).catch(() => false), quiet('df -h /; systemctl status zentrix-guard.service --no-pager'));
  check('the panel survives a full drive', (await call('GET', '/api/state')).s === 200 && quiet('systemctl is-active zentrixhosting') === 'active');
  check('the console says why', await until('the note', async () => { const r = await good('GET', `/api/servers/${id}`); return r.status === 'offline'; }, 20).catch(() => false));
  sh(`rm -f /ballast ${GAMES}/1/servers/${id}/junk`);
  await power(id, 'start', 'online');

  console.log('--- daily use');
  await good('PUT', `${S}/files/write?path=world/level.dat`, 'changed', 'application/octet-stream');
  const b = (await good('GET', `${S}/backups`)).list[0];
  await good('POST', `${S}/backups/${b.name}/restore`, {});
  await until('the restore', async () => (await call('GET', `${S}/files/read?path=world/level.dat`)).d.text === 'my world');
  check('backups restore', true);
  await until('online again', async () => await status(id) === 'online');
  check('backups go to the other drive', +quiet(`find /mnt/hdd/zentrixhosting-backups/${id} -name '*.tar.gz' | wc -l`) === 2, quiet('ls -laR /mnt/hdd'));
  check('the mod cannot see that drive', quiet(`nsenter -t $(pgrep -u zxgame1 -f server.jar | head -1) -m -S $(id -u zxgame1) -G $(id -g zxgame1) ls /mnt/hdd/zentrixhosting-backups`).includes('denied'));
  quiet(`rm -f ${GAMES}/1/servers/${id}/saved.txt`);
  sh('systemctl restart zentrixhosting');
  check('a restart lets the server save first', fs.existsSync(`${GAMES}/1/servers/${id}/saved.txt`));
  await until('the panel', async () => (await call('GET', '/api/state')).s === 200);
  await power(id, 'start', 'online');
  await good('POST', `${S}/command`, { command: 'attack ' + lan });
  await until('a process that stays behind', () => quiet('pgrep -u zxgame1 -f "sleep 4321"').match(/^\d/), 30);
  sh('systemctl stop zentrixhosting; umount /mnt/hdd; systemctl start zentrixhosting');
  await until('the panel without the drive', async () => (await call('GET', '/api/state')).s === 200);
  check('without the drive the panel runs and says so', (await good('GET', '/api/node')).backupDisk?.missing === true);
  await good('POST', `${S}/backups`, {}); await wait(3000);
  check('without the drive nothing is written to the SSD instead', quiet('ls -A /mnt/hdd') === '');
  sh('mount -o loop /hdd.img /mnt/hdd; systemctl restart zentrixhosting');
  await until('the panel', async () => (await call('GET', '/api/state')).s === 200);
  await power(id, 'start', 'online');
  await good('POST', `${S}/command`, { command: 'attack ' + lan });
  await until('a process that stays behind', () => quiet('pgrep -u zxgame1 -f "sleep 4321"').match(/^\d/), 60);
  await good('DELETE', S, { name: 'Evil' });
  await until('the cleanup', () => !quiet('pgrep -u zxgame1 || true') && !fs.readdirSync(`${GAMES}/1`).length && !fs.readdirSync(DATA + '/wipe').length, 30).then(() => check('deleting leaves nothing behind', true), () => check('deleting leaves nothing behind', false, quiet(`pgrep -au zxgame1; ls -la ${GAMES}/1 ${DATA}/wipe; systemctl status zentrix-wipe.path zentrix-wipe.service --no-pager`)));

  console.log('--- a real Minecraft server in the freed place');
  const id2 = (await good('POST', '/api/servers', { name: 'Real', source: { type: 'forge', mc: '1.12.2' }, ram: 2, port: 25566, eula: true })).id;
  const real = await until('the Forge 1.12.2 install', async () => { const x = await good('GET', `/api/servers/${id2}`); return (x.installed || x.installError) && x.status === 'offline' && x; }, 400);
  check('Forge 1.12.2 installs (what Divine Journey 2 uses)', !real.installError, real.installError || '');
  if (!real.installError) {
    await good('POST', `/api/servers/${id2}/power`, { action: 'start' });
    const up = await until('Forge online', async () => await status(id2) === 'online', 240).catch(() => false);
    const log = up ? '' : (await call('GET', `/api/servers/${id2}/files/read?path=logs/latest.log`)).d.text;
    check('Forge 1.12.2 starts on Java 8', up, String(log).slice(-2500));
    if (up) await power(id2, 'stop', 'offline');
  }
}
const limit = setTimeout(() => { note('error', 'The whole test took too long'); process.exit(1); }, 25 * 60e3);
try { await main(); } catch (e) {
  failed++;
  note('error', e.stack + '\n' + quiet('tail -c 1500 /tmp/zx-stderr') + '\n' + quiet('journalctl -u zentrixhosting -u "zentrix-game@*" -u zentrix-net -u zentrix-wipe -u caddy -n 60 --no-pager').slice(-5000));
}
clearTimeout(limit);
note('notice', failed ? `${failed} checks failed` : 'All checks passed');
process.exit(failed ? 1 : 0);
