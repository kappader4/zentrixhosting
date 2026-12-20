import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

export const DATA = path.resolve(process.env.ZENTRIX_DATA || 'data');
export const DIRS = {
  servers: path.join(DATA, 'servers'),
  backups: path.join(DATA, 'backups'),
  java: path.join(DATA, 'java'),
  tmp: path.join(DATA, 'tmp'),
};
for (const d of [DATA, ...Object.values(DIRS)]) fs.mkdirSync(d, { recursive: true });

const file = n => path.join(DATA, n + '.json');

function load(name, def) {
  try { return { ...def, ...JSON.parse(fs.readFileSync(file(name), 'utf8')) }; }
  catch { return structuredClone(def); }
}

function write(name, obj) {
  const tmp = file(name) + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { mode: 0o600 });
  fs.renameSync(tmp, file(name));
}

/** Everything the panel remembers, kept as JSON files in the data folder. */
export const db = {
  config: load('config', {
    panelName: 'ZentrixHosting',
    publicAddress: '',
    curseforgeKey: '',
    discordWebhook: '',
    notify: { crash: true, backup: false, join: false },
    lockAfterFailures: true,
    sessionDays: 30,
  }),
  data: load('data', { users: [], servers: [], invites: [], sessions: {}, activity: [] }),
};

const timers = {};
/** Save a section soon (coalesces bursts of changes). */
export function persist(name = 'data') {
  clearTimeout(timers[name]);
  timers[name] = setTimeout(() => write(name, db[name]), 200);
}
export function persistNow() {
  for (const n of Object.keys(db)) { clearTimeout(timers[n]); write(n, db[n]); }
}

export function logActivity(text, serverId = null) {
  db.data.activity.unshift({ text, serverId, at: Date.now() });
  db.data.activity.length = Math.min(db.data.activity.length, 200);
  persist();
}

export const newToken = () => crypto.randomBytes(32).toString('base64url');
