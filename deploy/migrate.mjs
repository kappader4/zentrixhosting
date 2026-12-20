// Run by install.sh as root while everything is stopped: gives each server from before 0.1.2 its own user.
// Safe to run again if it was interrupted.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const [DATA, GAMES, SLOTS] = [process.argv[2], process.argv[3], +process.argv[4]];
const file = path.join(DATA, 'data.json');
if (!fs.existsSync(file)) process.exit(0);
const data = JSON.parse(fs.readFileSync(file, 'utf8'));
const servers = (data.servers || []).filter(s => /^[0-9a-f]{8}$/.test(s.id));
const todo = servers.filter(s => !s.slot);
if (servers.length > SLOTS) { console.error(`You have ${servers.length} servers, but this version can hold ${SLOTS}.`); process.exit(1); }
if (todo.length) {
  fs.copyFileSync(file, file + '.before-isolation', fs.constants.COPYFILE_FICLONE);
  fs.chmodSync(file + '.before-isolation', 0o600);
  const { uid, gid } = fs.statSync(file);
  for (const s of todo) { s.slot = 1; while (servers.some(x => x !== s && x.slot === s.slot)) s.slot++; }
  fs.writeFileSync(file + '.tmp', JSON.stringify(data, null, 2), { mode: 0o600 });
  fs.chownSync(file + '.tmp', uid, gid);
  fs.renameSync(file + '.tmp', file);
}
for (const s of servers) {
  const from = path.join(DATA, 'servers', s.id), user = `zxgame${s.slot}`;
  const to = path.join(GAMES, String(s.slot), 'servers', s.id);
  if (!fs.existsSync(from) || fs.lstatSync(from).isSymbolicLink()) continue;
  if (fs.existsSync(to)) { console.error(`${to} already exists, leaving ${from} alone`); continue; }
  console.log(`    Moving ${s.name} to its own user (${user})`);
  // A file that is also linked from elsewhere (say, the panel's account file) must not change owner with the folder.
  execFileSync('find', [from, '-xdev', '-type', 'f', '-links', '+1', '-exec', 'sh', '-c', 'for f; do cp -p -- "$f" "$f.zxcopy" && mv -f -- "$f.zxcopy" "$f"; done', '_', '{}', '+']);
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
  execFileSync('chown', [`${user}:${user}`, path.dirname(to)]);
  execFileSync('chown', ['-hR', `${user}:${user}`, from]);
  execFileSync('mv', ['-T', '--', from, to]);
}
