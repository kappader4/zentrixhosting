import { db, persist } from './store.js';
import { sleep, HttpError, id as newId } from './util.js';
import { rt, isRunning, command, start, stop, restart, panelLog } from './games.js';
import * as backups from './backups.js';

export const ACTIONS = ['restart', 'backup', 'stop', 'start', 'command'];
export const WHEN = ['daily', 'weekly', 'interval', 'empty'];

/** Check and clean a schedule sent by the browser. */
export function clean(b) {
  const x = {
    id: b.id || newId(6), name: String(b.name || 'Schedule').slice(0, 48), enabled: b.enabled !== false,
    when: String(b.when), time: String(b.time || '05:00'), day: +b.day || 0, hours: Math.max(1, +b.hours || 6), minutes: Math.max(5, +b.minutes || 30),
    action: String(b.action), command: String(b.command || '').slice(0, 500), warn: b.warn !== false, lastRun: +b.lastRun || 0,
  };
  if (!WHEN.includes(x.when)) throw new HttpError(400, 'Unknown schedule timing');
  if (!ACTIONS.includes(x.action)) throw new HttpError(400, 'Unknown schedule action');
  if (!/^\d{2}:\d{2}$/.test(x.time)) throw new HttpError(400, 'Time must look like 05:00');
  if (x.action === 'command' && !x.command) throw new HttpError(400, 'Enter a command to run');
  return x;
}

export function describe(x) {
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return { daily: `Every day at ${x.time}`, weekly: `Every ${days[x.day]} at ${x.time}`, interval: `Every ${x.hours} hours`, empty: `After ${x.minutes} minutes with no players` }[x.when];
}

function due(x, s, now) {
  const d = new Date(now), hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  const ranRecently = now - x.lastRun < 65000;
  if (x.when === 'daily') return hm === x.time && !ranRecently;
  if (x.when === 'weekly') return d.getDay() === x.day && hm === x.time && !ranRecently;
  if (x.when === 'interval') return now - (x.lastRun || s.createdAt) >= x.hours * 3600e3;
  if (x.when === 'empty') { const r = rt(s.id); return isRunning(s) && r.status === 'online' && !r.players.size && r.emptySince && now - r.emptySince >= x.minutes * 60e3; }
  return false;
}

async function warn(s, what) {
  if (!isRunning(s) || !rt(s.id).players.size) return;
  await command(s, `say The server will ${what} in 5 minutes`);
  await sleep(4 * 60e3);
  if (isRunning(s)) await command(s, `say The server will ${what} in 1 minute`);
  await sleep(60e3);
}

export async function runAction(s, x) {
  panelLog(s.id, `Schedule "${x.name}" is running`);
  if (x.action === 'restart') { if (x.warn) await warn(s, 'restart'); if (isRunning(s)) await restart(s); else await start(s); }
  if (x.action === 'stop') { if (x.warn && x.when !== 'empty') await warn(s, 'stop'); await stop(s); }
  if (x.action === 'start') await start(s);
  if (x.action === 'backup') await backups.create(s, 'auto');
  if (x.action === 'command' && isRunning(s)) await command(s, x.command);
}

const running = new Set();
setInterval(() => {
  const now = Date.now();
  for (const s of db.data.servers) for (const x of s.schedules || []) {
    if (!x.enabled || running.has(x.id) || rt(s.id).status === 'installing' || !due(x, s, now)) continue;
    x.lastRun = now;
    persist();
    running.add(x.id);
    runAction(s, x).catch(e => panelLog(s.id, `Schedule "${x.name}" failed: ${e.message}`)).finally(() => running.delete(x.id));
  }
}, 20000).unref();
