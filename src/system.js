import { isIPv4 } from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import { DATA, DIRS } from './store.js';
import { installedJava } from './java.js';
import { VERSION } from './util.js';

let last = os.cpus().map(c => c.times);
let cpuPct = 0;
setInterval(() => {
  const now = os.cpus().map(c => c.times);
  let idle = 0, total = 0;
  now.forEach((t, i) => {
    const p = last[i] || t;
    const sum = x => x.user + x.nice + x.sys + x.idle + x.irq;
    idle += t.idle - p.idle;
    total += sum(t) - sum(p);
  });
  cpuPct = total ? Math.round((1 - idle / total) * 100) : 0;
  last = now;
}, 2000).unref();

function memAvailable() {
  try { return +fs.readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)[1] * 1024; } catch { return os.freemem(); }
}
function osName() {
  try { return fs.readFileSync('/etc/os-release', 'utf8').match(/PRETTY_NAME="([^"]+)"/)[1]; } catch { return `${os.type()} ${os.release()}`; }
}

function space(dir) {
  try { const st = fs.statfsSync(dir), total = st.blocks * st.bsize; return { total, used: total - st.bavail * st.bsize }; } catch { return null; }
}
export function info() {
  const ips = Object.values(os.networkInterfaces()).flat().filter(n => n && n.family === 'IPv4' && !n.internal).map(n => n.address);
  return {
    hostname: os.hostname(), os: osName(), kernel: os.release(), arch: os.arch(),
    cpu: { model: os.cpus()[0]?.model?.trim() || 'Unknown', threads: os.cpus().length, pct: cpuPct, load: os.loadavg() },
    mem: { total: os.totalmem(), used: os.totalmem() - memAvailable() },
    disk: space(DATA) || { total: 0, used: 0 },
    // Only when they are on a drive of their own. missing: that drive is not connected.
    backupDisk: process.env.ZENTRIX_BACKUPS ? { dir: DIRS.backups, ...(space(DIRS.backups) || { missing: true }) } : null,
    uptime: os.uptime(), ips, java: installedJava(), version: VERSION, node: process.version, dataDir: DATA,
  };
}

/* ---------- public address ---------- */
let pub = '';
/** Ask a lookup service which address this network has on the internet. Home connections change it now and then. */
async function findPublicIp() {
  try {
    const ip = (await (await fetch('https://api.ipify.org', { signal: AbortSignal.timeout(10000) })).text()).trim();
    if (isIPv4(ip)) pub = ip;
  } catch { /* offline; keep the last one */ }
}
export function watchPublicIp() { findPublicIp(); setInterval(findPublicIp, 15 * 60000).unref(); }
export const publicIp = () => pub;
