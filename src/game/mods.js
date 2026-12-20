import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { persist } from '../store.js';
import { download, hashFile, HttpError, safeJoin } from '../util.js';
import * as mr from '../modrinth.js';
import * as cf from '../curseforge.js';
import { serverDir } from './process.js';

/** Folder that holds add-ons for this server: plugins for Paper, mods for mod loaders. */
export function addonDir(s) {
  if (s.loader?.type === 'paper') return 'plugins';
  if (s.loader?.type === 'vanilla') throw new HttpError(400, 'Vanilla servers cannot load mods. Make a Fabric, Forge, NeoForge or Paper server instead.');
  return 'mods';
}
const bare = f => f.replace(/\.disabled$/, '');

const hashCache = new Map();
async function sha1Of(file) {
  const st = fs.statSync(file);
  const key = `${file}:${st.size}:${st.mtimeMs}`;
  if (!hashCache.has(key)) hashCache.set(key, await hashFile(file, 'sha1'));
  return hashCache.get(key);
}

/** List add-on jars, naming the ones we know (and looking up unknown ones on Modrinth and CurseForge). */
export async function list(s) {
  const sub = addonDir(s);
  const dir = path.join(serverDir(s.id), sub);
  let names = [];
  try { names = fs.readdirSync(dir).filter(f => /\.jar(\.disabled)?$/.test(f)); } catch { /* no folder yet */ }
  s.mods = s.mods || {};
  const unknown = names.filter(n => !s.mods[bare(n)]);
  if (unknown.length) {
    const hashes = {};
    for (const n of unknown) hashes[await sha1Of(path.join(dir, n))] = n;
    try {
      const found = await mr.identify(Object.keys(hashes));
      const projs = await mr.projects([...new Set(Object.values(found).map(v => v.projectId))]);
      const pById = Object.fromEntries(projs.map(p => [p.id, p]));
      for (const [h, v] of Object.entries(found)) {
        const p = pById[v.projectId];
        s.mods[bare(hashes[h])] = { platform: 'modrinth', projectId: v.projectId, versionId: v.id, name: p?.title, version: v.name, icon: p?.icon_url || null, sha1: h };
      }
    } catch { /* Modrinth unreachable; try again next time */ }
    const still = unknown.filter(n => !s.mods[bare(n)]);
    if (still.length && cf.hasKey()) {
      try {
        const fps = {};
        for (const n of still) fps[cf.fingerprint(path.join(dir, n))] = n;
        const found = await cf.identify(Object.keys(fps).map(Number));
        const modList = await cf.mods([...new Set(Object.values(found).map(x => x.modId))]);
        const mById = Object.fromEntries(modList.map(m => [m.id, m]));
        for (const [fp, x] of Object.entries(found)) {
          const m = mById[x.modId];
          s.mods[bare(fps[fp])] = { platform: 'curseforge', projectId: x.modId, fileId: x.file.id, name: m?.name, version: x.file.name, icon: m?.logo?.thumbnailUrl || null };
        }
      } catch { /* CurseForge unreachable */ }
    }
    for (const n of names) if (!s.mods[bare(n)]) s.mods[bare(n)] = { platform: null, name: bare(n).replace(/\.jar$/, ''), unknown: true };
    persist();
  }
  return names.map(n => ({ file: n, enabled: !n.endsWith('.disabled'), size: fs.statSync(path.join(dir, n)).size, ...s.mods[bare(n)] }))
    .sort((a, b) => (a.name || a.file).localeCompare(b.name || b.file));
}

/** Move a jar into .zentrix/old-mods instead of deleting it. */
async function retire(s, file) {
  const dir = serverDir(s.id);
  const from = safeJoin(dir, path.join(addonDir(s), file));
  const toDir = path.join(dir, '.zentrix', 'old-mods');
  await fsp.mkdir(toDir, { recursive: true });
  await fsp.rename(from, path.join(toDir, `${Date.now()}-${file}`));
}

export async function toggle(s, file) {
  const dir = path.join(serverDir(s.id), addonDir(s));
  const from = safeJoin(dir, file);
  if (!fs.existsSync(from)) throw new HttpError(404, 'No such file');
  const to = file.endsWith('.disabled') ? bare(file) : file + '.disabled';
  await fsp.rename(from, safeJoin(dir, to));
  return to;
}

export async function remove(s, file) {
  await retire(s, file);
  delete s.mods[bare(file)];
  persist();
}

/** Install a mod or plugin, plus the mods it requires. Returns the names installed. */
export async function install(s, platform, projectId, fileOrVersionId, seen = new Set()) {
  const sub = addonDir(s);
  const dir = path.join(serverDir(s.id), sub);
  const loader = s.loader.type;
  const key = `${platform}:${projectId}`;
  if (seen.has(key)) return [];
  seen.add(key);
  const have = Object.values(s.mods || {}).some(m => m.platform === platform && String(m.projectId) === String(projectId));
  if (have && seen.size > 1) return [];
  const out = [];
  if (platform === 'modrinth') {
    const v = fileOrVersionId ? await mr.version(fileOrVersionId) : (await mr.versions(projectId, { mc: s.mc, loader }))[0];
    if (!v) throw new HttpError(404, `No version for Minecraft ${s.mc} with ${loader}`);
    const p = await mr.project(v.projectId);
    if (p.server_side === 'unsupported' && seen.size === 1) throw new HttpError(400, `${p.title} only runs on players' computers, not on servers`);
    v.file.filename = path.basename(v.file.filename);
    await download(v.file.url, path.join(dir, v.file.filename), { sha1: v.file.hashes?.sha1 });
    s.mods[v.file.filename] = { platform, projectId: v.projectId, versionId: v.id, name: p.title, version: v.name, icon: p.icon_url || null };
    out.push(p.title);
    for (const d of v.dependencies.filter(d => d.dependency_type === 'required' && d.project_id)) {
      try { out.push(...await install(s, platform, d.project_id, d.version_id, seen)); } catch { /* optional failure */ }
    }
  } else {
    const [m] = await cf.mods([+projectId]);
    const f = fileOrVersionId ? await cf.file(projectId, fileOrVersionId) : (await cf.files(projectId, { mc: s.mc, loader: sub === 'plugins' ? '' : loader }))[0];
    if (!f) throw new HttpError(404, `No file for Minecraft ${s.mc} with ${loader}`);
    if (!f.downloadUrl) throw new HttpError(400, `${m.name}'s author blocks downloads through other apps. Download it from ${cf.modPage(m, f.id)} and upload it in the Files tab under ${sub}/.`);
    f.fileName = path.basename(f.fileName);
    await download(f.downloadUrl, path.join(dir, f.fileName), { sha1: f.sha1 });
    s.mods[f.fileName] = { platform, projectId: m.id, fileId: f.id, name: m.name, version: f.name, icon: m.logo?.thumbnailUrl || null };
    out.push(m.name);
    for (const dep of f.dependencies) {
      try { out.push(...await install(s, platform, dep, null, seen)); } catch { /* skip */ }
    }
  }
  persist();
  return out;
}

/** Find newer compatible files for installed mods. Returns [{ file, version, platform, id }]. */
export async function checkUpdates(s) {
  const all = await list(s);
  const dir = path.join(serverDir(s.id), addonDir(s));
  const res = [];
  const mrMods = all.filter(m => m.platform === 'modrinth');
  if (mrMods.length) {
    const byHash = {};
    for (const m of mrMods) byHash[await sha1Of(path.join(dir, m.file))] = m;
    const latest = await mr.latestFor(Object.keys(byHash), s.loader.type, s.mc);
    for (const [h, v] of Object.entries(latest)) if (v.id !== byHash[h].versionId) res.push({ file: byHash[h].file, name: byHash[h].name, from: byHash[h].version, to: v.name, platform: 'modrinth', id: v.id });
  }
  const cfMods = all.filter(m => m.platform === 'curseforge');
  if (cfMods.length && cf.hasKey()) {
    const list2 = await cf.mods([...new Set(cfMods.map(m => +m.projectId))]);
    const lt = cf.LOADER_ID[s.loader.type];
    for (const m of cfMods) {
      const info = list2.find(x => x.id === +m.projectId);
      const idx = (info?.latestFilesIndexes || []).filter(i => i.gameVersion === s.mc && (!lt || i.modLoader === lt || i.modLoader == null) && i.releaseType === 1).sort((a, b) => b.fileId - a.fileId)[0];
      if (idx && idx.fileId > m.fileId) res.push({ file: m.file, name: m.name, from: m.version, to: idx.filename, platform: 'curseforge', id: idx.fileId });
    }
  }
  return res;
}

export async function update(s, file, platform, id) {
  const m = s.mods[bare(file)];
  if (!m) throw new HttpError(404, 'Unknown mod');
  await retire(s, file);
  delete s.mods[bare(file)];
  try { return await install(s, platform, m.projectId, id); }
  catch (e) {
    const back = fs.readdirSync(path.join(serverDir(s.id), '.zentrix', 'old-mods')).filter(f => f.endsWith('-' + file)).sort().pop();
    if (back) await fsp.rename(path.join(serverDir(s.id), '.zentrix', 'old-mods', back), path.join(serverDir(s.id), addonDir(s), file));
    s.mods[bare(file)] = m;
    throw e;
  }
}
