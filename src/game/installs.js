import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { DIRS, persist, logActivity } from '../store.js';
import { download, extractZip, readZipJSON, flatten, pool, safeJoin, HttpError } from '../util.js';
import { installLoader, runInstaller, detectLaunch, findInstaller } from '../loaders.js';
import { javaFor, ensureJava } from '../java.js';
import * as mr from '../modrinth.js';
import * as cf from '../curseforge.js';
import { rt, setStatus, panelLog, serverDir, start, stop, isRunning, bus } from './process.js';

function progress(s, pct, step) {
  const r = rt(s.id);
  r.install = { pct: Math.round(pct), step };
  bus.emit('install', { id: s.id, ...r.install });
}

const MR_LOADER = { 'fabric-loader': 'fabric', forge: 'forge', neoforge: 'neoforge', 'quilt-loader': 'quilt' };

async function modrinthPack(s, dir, log) {
  const v = await mr.version(s.source.versionId);
  const proj = await mr.project(v.projectId);
  progress(s, 5, 'Downloading the modpack');
  log(`Downloading ${proj.title} ${v.name} from Modrinth`);
  const pack = path.join(DIRS.tmp, `${s.id}.mrpack`);
  await download(v.file.url, pack, { sha1: v.file.hashes?.sha1 });
  const index = readZipJSON(pack, 'modrinth.index.json');
  if (!index) throw new Error('This file is not a Modrinth modpack');
  const deps = index.dependencies || {};
  const mc = deps.minecraft;
  const [depKey, loaderVersion] = Object.entries(deps).find(([k]) => MR_LOADER[k]) || [];
  const loader = MR_LOADER[depKey] || 'vanilla';
  log(`Pack needs Minecraft ${mc} with ${loader}${loaderVersion ? ' ' + loaderVersion : ''}`);
  const files = (index.files || []).filter(f => f.env?.server !== 'unsupported');
  const skipped = (index.files || []).length - files.length;
  log(`Downloading ${files.length} files${skipped ? ` (skipping ${skipped} that only run on players' computers)` : ''}`);
  let done = 0;
  await pool(files, 6, async f => {
    await download(f.downloads[0], safeJoin(dir, f.path), { sha1: f.hashes?.sha1, sha512: f.hashes?.sha512 });
    progress(s, 10 + 60 * (++done / files.length), `Downloading files (${done}/${files.length})`);
  });
  log('Copying the pack’s config files');
  extractZip(pack, dir, 'overrides');
  extractZip(pack, dir, 'server-overrides');
  await fsp.rm(pack, { force: true });
  progress(s, 75, `Installing ${loader}`);
  const { launch, loaderVersion: lv } = await installLoader(dir, loader, mc, loaderVersion, log);
  return { mc, loader: { type: loader, version: lv }, launch, pack: { platform: 'modrinth', projectId: proj.id, versionId: v.id, name: proj.title, version: v.name, icon: proj.icon_url } };
}

async function curseforgePack(s, dir, log) {
  const { projectId, fileId } = s.source;
  const [mod] = await cf.mods([+projectId]);
  const f = await cf.file(projectId, fileId);
  if (!f.downloadUrl) throw new Error('The pack author does not allow downloads through other apps. Download the server pack from CurseForge and use "Import a server pack" instead.');
  progress(s, 5, 'Downloading the modpack');
  log(`Downloading ${mod.name} ${f.name} from CurseForge`);
  const zip = path.join(DIRS.tmp, `${s.id}-client.zip`);
  await download(f.downloadUrl, zip, { sha1: f.sha1 });
  const manifest = readZipJSON(zip, 'manifest.json');
  if (!manifest) throw new Error('The pack has no manifest.json');
  const mc = manifest.minecraft.version;
  const ml = (manifest.minecraft.modLoaders || []).find(l => l.primary) || manifest.minecraft.modLoaders?.[0];
  const [ltype, ...lrest] = (ml?.id || 'vanilla').split('-');
  let loaderVersion = lrest.join('-');
  if (ltype === 'forge' && loaderVersion.startsWith(mc + '-')) loaderVersion = loaderVersion.slice(mc.length + 1);
  log(`Pack needs Minecraft ${mc} with ${ltype} ${loaderVersion}`);
  const pack = { platform: 'curseforge', projectId: mod.id, fileId: f.id, name: mod.name, version: f.name, icon: mod.logo?.thumbnailUrl || null };
  const blocked = [];
  const modsMeta = {};

  // Prefer the author's official server pack: it leaves out mods that only run on players' computers.
  const sp = f.serverPackFileId ? await cf.file(projectId, f.serverPackFileId).catch(() => null) : null;
  if (sp?.downloadUrl) {
    progress(s, 15, 'Downloading the official server pack');
    log(`Using the official server pack (${sp.fileName})`);
    const spz = path.join(DIRS.tmp, `${s.id}-server.zip`);
    await download(sp.downloadUrl, spz, { sha1: sp.sha1 });
    progress(s, 50, 'Unpacking the server pack');
    extractZip(spz, dir);
    await fsp.rm(spz, { force: true });
    await flatten(dir);
    const inst = findInstaller(dir);
    if (inst) { progress(s, 60, `Installing ${ltype}`); await runInstaller(dir, path.join(dir, inst), mc, log); }
  } else {
    if (f.serverPackFileId) log('The official server pack cannot be downloaded by other apps, so the pack is built from its mod list instead');
    const wanted = (manifest.files || []).filter(x => x.required !== false);
    progress(s, 10, 'Reading the mod list');
    const [fileList, modList] = await Promise.all([cf.filesById(wanted.map(x => x.fileID)), cf.mods(wanted.map(x => x.projectID))]);
    const modById = Object.fromEntries(modList.map(m => [m.id, m]));
    const items = fileList.filter(x => (modById[x.modId]?.classId ?? 6) === 6);
    log(`Downloading ${items.length} mods`);
    let done = 0;
    await pool(items, 6, async x => {
      const m = modById[x.modId];
      if (!x.downloadUrl) blocked.push({ name: m?.name || x.fileName, fileName: x.fileName, url: cf.modPage(m, x.id) });
      else {
        await download(x.downloadUrl, path.join(dir, 'mods', path.basename(x.fileName)), { sha1: x.sha1 });
        modsMeta[x.fileName] = { platform: 'curseforge', projectId: x.modId, fileId: x.id, name: m?.name, version: x.name, icon: m?.logo?.thumbnailUrl || null };
      }
      progress(s, 10 + 55 * (++done / items.length), `Downloading mods (${done}/${items.length})`);
    });
    log('Copying the pack’s config files');
    extractZip(zip, dir, manifest.overrides || 'overrides');
  }
  await fsp.rm(zip, { force: true });
  let launch = detectLaunch(dir);
  let lv = loaderVersion;
  const hasLoaderJar = launch && !(launch.jar && /^(server|minecraft_server.*)\.jar$/.test(launch.jar));
  if (!hasLoaderJar && ltype !== 'vanilla') {
    progress(s, 75, `Installing ${ltype}`);
    ({ launch, loaderVersion: lv } = await installLoader(dir, ltype, mc, loaderVersion, log));
  }
  if (!launch) throw new Error('Could not find how to start this pack');
  if (blocked.length) log(`${blocked.length} mods block downloads through other apps. See the Mods tab for links to get them.`);
  return { mc, loader: { type: ltype, version: lv }, launch, pack, blocked, mods: modsMeta };
}

async function zipImport(s, dir, log) {
  const zip = path.join(DIRS.tmp, `${s.id}-import.zip`);
  if (!fs.existsSync(zip)) throw new Error('No zip was uploaded');
  progress(s, 20, 'Unpacking');
  log('Unpacking the uploaded server pack');
  extractZip(zip, dir);
  await fsp.rm(zip, { force: true });
  await flatten(dir);
  const names = fs.readdirSync(dir).join(' ');
  const mc = s.source.mc || (names.match(/(?:forge|minecraft_server|paper|neoforge)[-.](1\.\d+(?:\.\d+)?|2\d\.\d+(?:\.\d+)?)/i) || [])[1] || '';
  const inst = findInstaller(dir);
  if (inst) { progress(s, 50, 'Running the loader installer'); await runInstaller(dir, path.join(dir, inst), mc || '1.20.1', log); }
  const launch = detectLaunch(dir);
  if (!launch) throw new Error('No server jar found in the zip');
  log(`Will start with ${launch.jar || launch.args.join(' ')}`);
  const type = /forge/i.test(names) ? (/neoforge/i.test(names) ? 'neoforge' : 'forge') : /fabric/i.test(names) ? 'fabric' : /paper/i.test(names) ? 'paper' : 'vanilla';
  return { mc, loader: { type, version: '' }, launch, pack: null };
}

/** Install (or reinstall) a server's software. Runs in the background. */
export async function install(s, { autostart = false } = {}) {
  const r = rt(s.id);
  if (r.status === 'installing') throw new HttpError(409, 'Already installing');
  if (isRunning(s)) await stop(s);
  setStatus(s.id, 'installing');
  s.installError = null;
  const dir = serverDir(s.id);
  await fsp.mkdir(dir, { recursive: true });
  const log = t => panelLog(s.id, t);
  progress(s, 1, 'Starting');
  try {
    const t = s.source.type;
    let res;
    if (t === 'modrinth') res = await modrinthPack(s, dir, log);
    else if (t === 'curseforge') res = await curseforgePack(s, dir, log);
    else if (t === 'zip') res = await zipImport(s, dir, log);
    else {
      progress(s, 20, `Installing ${t}`);
      res = { mc: s.source.mc, loader: { type: t }, ...(await installLoader(dir, t, s.source.mc, s.source.loaderVersion, log)) };
      res.loader.version = res.loaderVersion;
    }
    s.mc = res.mc || s.mc;
    s.loader = res.loader;
    s.launch = res.launch;
    s.pack = res.pack || null;
    s.blocked = res.blocked || [];
    s.mods = { ...(s.mods || {}), ...(res.mods || {}) };
    s.java = s.mc ? javaFor(s.mc) : s.java;
    progress(s, 92, `Getting Java ${s.java} ready`);
    await ensureJava(s.java, log);
    persist();
    progress(s, 100, 'Done');
    log('Install finished');
    logActivity(`${s.name} installed`, s.id);
    setStatus(s.id, 'offline');
    r.install = null;
    if (autostart) start(s).catch(e => log('Could not start: ' + e.message));
  } catch (e) {
    s.installError = e.message;
    persist();
    log('Install failed: ' + e.message);
    r.install = { pct: 0, step: 'Failed', error: e.message };
    setStatus(s.id, 'offline');
    bus.emit('install', { id: s.id, ...r.install });
  }
}

/** Clear out pack files before a reinstall, keeping the world and player lists. */
export async function cleanForReinstall(s) {
  const dir = serverDir(s.id);
  const keep = new Set(['world', 'world_nether', 'world_the_end', 'server.properties', 'whitelist.json', 'ops.json', 'banned-players.json', 'banned-ips.json', 'usercache.json', 'eula.txt', 'logs', 'crash-reports', '.zentrix']);
  for (const n of await fsp.readdir(dir)) if (!keep.has(n)) await fsp.rm(path.join(dir, n), { recursive: true, force: true });
  s.mods = {};
  s.blocked = [];
  s.launch = null;
}
