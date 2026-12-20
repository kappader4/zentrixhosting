import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { link } from './link.js';

export const DATA = path.resolve(process.env.ZENTRIX_DATA || 'data');
export const DIRS = {
  servers: path.join(DATA, 'servers'),
  backups: process.env.ZENTRIX_BACKUPS || path.join(DATA, 'backups'),
  java: path.join(DATA, 'java'),
  tmp: path.join(DATA, 'tmp'),
};
const own = [DATA, ...Object.values(DIRS)].filter(d => d !== process.env.ZENTRIX_BACKUPS); // the installer makes that one
for (const d of own) fs.mkdirSync(d, { recursive: true });
if (process.platform !== 'win32' && !process.env.ZENTRIX_AGENT) for (const [d, mode] of [[DATA, 0o711], [DIRS.java, 0o755], [DIRS.servers, 0o700], [DIRS.backups, 0o700], [DIRS.tmp, 0o700]]) if (own.includes(d)) fs.chmodSync(d, mode);

const file = n => path.join(DATA, n + '.json');

function load(name, def) {
  try { return { ...def, ...JSON.parse(fs.readFileSync(file(name), 'utf8')) }; }
  catch (e) {
    if (e.code === 'ENOENT') return structuredClone(def);
    // Never fall back to an empty panel: that would forget every user and offer first-time setup again.
    throw new Error(`Cannot read ${file(name)}: ${e.message}. Repair or restore that file, then start the panel again.`);
  }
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
    registration: true,
    sessionDays: 30,
    friendRam: 4,
    mail: null,
  }),
  data: load('data', { users: [], requests: [], servers: [], invites: [], sessions: {}, activity: [] }),
  insights: load('insights', { visits: [], days: {} }),
};

const timers = {};
/** Save a section soon (coalesces bursts of changes). */
export function persist(name = 'data') {
  if (link.emit) return link.emit({ t: 'meta' });
  clearTimeout(timers[name]);
  timers[name] = setTimeout(() => write(name, db[name]), 200);
}
export function persistNow() {
  for (const n of Object.keys(db)) { clearTimeout(timers[n]); write(n, db[n]); }
}

export function logActivity(text, serverId = null) {
  if (link.emit) return link.emit({ t: 'activity', text });
  db.data.activity.unshift({ text, serverId, at: Date.now() });
  db.data.activity.length = Math.min(db.data.activity.length, 200);
  persist();
}

export const newToken = () => crypto.randomBytes(32).toString('base64url');
