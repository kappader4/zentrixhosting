import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DIRS } from './store.js';
import { download, run } from './util.js';
import { link } from './link.js';

export const JAVA_VERSIONS = [8, 17, 21, 25];

/** Which Java a Minecraft version needs. */
export function javaFor(mc = '') {
  const m = String(mc).match(/^(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!m) return 21;
  const [maj, min, patch] = [+m[1], +m[2], +(m[3] || 0)];
  if (maj >= 26) return 25;           // new year-based versions (26.1 and later)
  if (min <= 16) return 8;
  if (min < 20 || (min === 20 && patch < 5)) return 17;
  return 21;
}

const dir = v => path.join(DIRS.java, String(v));
const bin = v => path.join(dir(v), 'bin', process.platform === 'win32' ? 'java.exe' : 'java');

export function installedJava() {
  return JAVA_VERSIONS.filter(v => fs.existsSync(bin(v))).map(v => {
    let release = '';
    try { release = (fs.readFileSync(path.join(dir(v), 'release'), 'utf8').match(/JAVA_VERSION="([^"]+)"/) || [])[1] || ''; } catch { /* none */ }
    return { major: v, version: release, path: bin(v) };
  });
}

const pending = new Map();
/** Make sure Eclipse Temurin <v> is installed; returns the java binary path. */
export function ensureJava(v, log = () => {}) {
  if (link.ask) return link.ask('java', v); // the panel installs Java, so no game server can swap it for the others
  if (fs.existsSync(bin(v))) return Promise.resolve(bin(v));
  if (process.platform === 'win32') return Promise.resolve('java'); // development on Windows: use the java on PATH
  if (!pending.has(v)) pending.set(v, installJava(v, log).finally(() => pending.delete(v)));
  return pending.get(v);
}

async function installJava(v, log) {
  const arch = { x64: 'x64', arm64: 'aarch64' }[os.arch()];
  if (!arch) throw new Error(`No Java builds for CPU type ${os.arch()}`);
  log(`Downloading Java ${v} (Eclipse Temurin)`);
  const tgz = path.join(DIRS.tmp, `temurin-${v}-${Date.now()}.tar.gz`);
  const url = `https://api.adoptium.net/v3/binary/latest/${v}/ga/linux/${arch}/jre/hotspot/normal/eclipse`;
  await download(url, tgz);
  const tmp = dir(v) + '.tmp';
  await fsp.rm(tmp, { recursive: true, force: true });
  await fsp.mkdir(tmp, { recursive: true });
  const code = await run('tar', ['-xzf', tgz, '-C', tmp, '--strip-components=1']);
  await fsp.rm(tgz, { force: true });
  if (code !== 0) throw new Error(`Could not unpack Java ${v}`);
  await fsp.rm(dir(v), { recursive: true, force: true });
  await fsp.rename(tmp, dir(v));
  log(`Java ${v} installed`);
  return bin(v);
}
