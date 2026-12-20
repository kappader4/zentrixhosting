import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { getJSON, download, run } from './util.js';
import { ensureJava, javaFor } from './java.js';

const cache = new Map();
async function cached(key, ms, fn) {
  const c = cache.get(key);
  if (c && c.t > Date.now() - ms) return c.v;
  const v = await fn();
  cache.set(key, { v, t: Date.now() });
  return v;
}
const HOUR = 3600e3;

/* ---------- version lists for the wizard ---------- */
async function vanillaManifest() {
  return cached('vanilla', HOUR, () => getJSON('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json'));
}
const neoMc = v => {
  const [a, b, c] = v.split('.');
  if (+a >= 26) return c === '0' ? `${a}.${b}` : `${a}.${b}.${c}`;
  return b === '0' ? `1.${a}` : `1.${a}.${b}`;
};
async function neoVersions() {
  return cached('neo', HOUR, async () => (await getJSON('https://maven.neoforged.net/api/maven/versions/releases/net/neoforged/neoforge')).versions.filter(v => /^\d+\.\d+\.\d+/.test(v)));
}
async function forgePromos() {
  return cached('forge', HOUR, async () => (await getJSON('https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json')).promos);
}
const sortMc = list => [...new Set(list)].sort((a, b) => b.localeCompare(a, undefined, { numeric: true }));

/** Minecraft versions a loader supports, newest first. */
export async function mcVersions(type) {
  if (type === 'vanilla') return (await vanillaManifest()).versions.filter(v => v.type === 'release').map(v => v.id);
  if (type === 'paper') {
    const p = await cached('paper', HOUR, () => getJSON('https://fill.papermc.io/v3/projects/paper'));
    return sortMc(Object.values(p.versions).flat().filter(v => /^\d+\.\d+(\.\d+)?$/.test(v)));
  }
  if (type === 'fabric') return (await cached('fabricgame', HOUR, () => getJSON('https://meta.fabricmc.net/v2/versions/game'))).filter(v => v.stable).map(v => v.version);
  if (type === 'forge') return sortMc(Object.keys(await forgePromos()).map(k => k.replace(/-(latest|recommended)$/, '')).filter(v => /^\d+\.\d+(\.\d+)?$/.test(v)));
  if (type === 'neoforge') return sortMc((await neoVersions()).map(neoMc));
  return [];
}

/** Loader versions for one Minecraft version, best first. */
export async function loaderVersions(type, mc) {
  if (type === 'fabric') return (await cached('fabricloader', HOUR, () => getJSON('https://meta.fabricmc.net/v2/versions/loader'))).filter(v => v.stable).slice(0, 15).map(v => v.version);
  if (type === 'forge') {
    const p = await forgePromos();
    return [...new Set([p[`${mc}-recommended`], p[`${mc}-latest`]].filter(Boolean))];
  }
  if (type === 'neoforge') return (await neoVersions()).filter(v => neoMc(v) === mc).reverse().slice(0, 15);
  return [];
}

/* ---------- installing ---------- */
async function paperJar(mc, dest) {
  try {
    const b = await getJSON(`https://fill.papermc.io/v3/projects/paper/versions/${mc}/builds/latest`);
    const d = b.downloads['server:default'];
    await download(d.url, dest, { sha256: d.checksums?.sha256 });
  } catch {
    const v2 = `https://api.papermc.io/v2/projects/paper/versions/${mc}`;
    const builds = (await getJSON(v2 + '/builds')).builds;
    const last = builds[builds.length - 1];
    await download(`${v2}/builds/${last.build}/downloads/${last.downloads.application.name}`, dest, { sha256: last.downloads.application.sha256 });
  }
}

/**
 * Install a server loader into dir. type: vanilla, paper, fabric, forge, neoforge.
 * Returns { launch, loaderVersion }.
 */
export async function installLoader(dir, type, mc, version, log) {
  await fsp.mkdir(dir, { recursive: true });
  if (type === 'vanilla') {
    log(`Downloading the Minecraft ${mc} server`);
    const ver = (await vanillaManifest()).versions.find(v => v.id === mc);
    if (!ver) throw new Error(`Unknown Minecraft version ${mc}`);
    const info = await getJSON(ver.url);
    await download(info.downloads.server.url, path.join(dir, 'server.jar'), { sha1: info.downloads.server.sha1 });
    return { launch: { jar: 'server.jar' }, loaderVersion: mc };
  }
  if (type === 'paper') {
    log(`Downloading Paper for Minecraft ${mc}`);
    await paperJar(mc, path.join(dir, 'paper.jar'));
    return { launch: { jar: 'paper.jar' }, loaderVersion: 'latest' };
  }
  if (type === 'fabric') {
    const loader = version || (await loaderVersions('fabric', mc))[0];
    const installer = (await getJSON('https://meta.fabricmc.net/v2/versions/installer')).find(v => v.stable).version;
    log(`Downloading Fabric loader ${loader}`);
    await download(`https://meta.fabricmc.net/v2/versions/loader/${mc}/${loader}/${installer}/server/jar`, path.join(dir, 'fabric-server-launch.jar'));
    return { launch: { jar: 'fabric-server-launch.jar' }, loaderVersion: loader };
  }
  if (type === 'forge' || type === 'neoforge') {
    const ver = version || (await loaderVersions(type, mc))[0];
    if (!ver) throw new Error(`No ${type === 'forge' ? 'Forge' : 'NeoForge'} build for Minecraft ${mc}`);
    const url = type === 'forge'
      ? `https://maven.minecraftforge.net/net/minecraftforge/forge/${mc}-${ver}/forge-${mc}-${ver}-installer.jar`
      : `https://maven.neoforged.net/releases/net/neoforged/neoforge/${ver}/neoforge-${ver}-installer.jar`;
    const inst = path.join(dir, 'loader-installer.jar');
    log(`Downloading the ${type === 'forge' ? 'Forge' : 'NeoForge'} ${ver} installer`);
    await download(url, inst);
    await runInstaller(dir, inst, mc, log);
    const launch = detectLaunch(dir);
    if (!launch) throw new Error('The loader installed, but no server jar was found');
    return { launch, loaderVersion: ver };
  }
  if (type === 'quilt') throw new Error('Quilt packs are not supported yet');
  throw new Error(`Unknown loader ${type}`);
}

/** Run a Forge or NeoForge installer jar in dir, then delete it. */
export async function runInstaller(dir, jar, mc, log) {
  const java = await ensureJava(javaFor(mc), log);
  log('Running the loader installer (this takes a minute or two)');
  let n = 0;
  const code = await run(java, ['-jar', jar, '--installServer'], { cwd: dir, onLine: l => { if (++n % 40 === 0 || /error|exception/i.test(l)) log('  ' + l.slice(0, 200)); } });
  await fsp.rm(jar, { force: true });
  await fsp.rm(jar + '.log', { force: true });
  await fsp.rm(path.join(dir, 'installer.log'), { force: true });
  if (code !== 0) throw new Error(`The loader installer failed (exit code ${code})`);
}

/** Work out how to start the server in dir. Returns { jar } or { args }, or null. */
export function detectLaunch(dir) {
  for (const base of ['libraries/net/minecraftforge/forge', 'libraries/net/neoforged/neoforge', 'libraries/net/neoforged/forge']) {
    const p = path.join(dir, base);
    if (!fs.existsSync(p)) continue;
    for (const v of fs.readdirSync(p).sort().reverse()) {
      const args = path.join(base, v, process.platform === 'win32' ? 'win_args.txt' : 'unix_args.txt');
      if (fs.existsSync(path.join(dir, args))) return { args: ['@' + args.replace(/\\/g, '/')] };
    }
  }
  let jars = [];
  try { jars = fs.readdirSync(dir).filter(f => f.endsWith('.jar')); } catch { return null; }
  const pick = re => jars.find(f => re.test(f));
  const jar = pick(/^fabric-server-launch\.jar$/) || pick(/^fabric-server.*\.jar$/i) || pick(/^quilt-server-launch\.jar$/)
    || pick(/^(?!.*installer)forge-.*\.jar$/i) || pick(/^(paper|purpur|spigot|mohist|arclight).*\.jar$/i)
    || pick(/^server\.jar$/) || jars.find(f => !/installer|minecraft_server/i.test(f)) || pick(/^minecraft_server/);
  return jar ? { jar } : null;
}

/** Guess the loader installer jar a server pack ships, if any. */
export function findInstaller(dir) {
  try { return fs.readdirSync(dir).find(f => /(forge|neoforge).*installer.*\.jar$/i.test(f)) || null; } catch { return null; }
}
