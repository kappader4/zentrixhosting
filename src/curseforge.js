import fs from 'node:fs';
import { db } from './store.js';
import { getJSON, postJSON, HttpError } from './util.js';
import { link } from './link.js';

const API = 'https://api.curseforge.com/v1';
const GAME = 432; // Minecraft
const CLASS = { modpack: 4471, mod: 6, plugin: 5 };
export const LOADER_ID = { forge: 1, fabric: 4, quilt: 5, neoforge: 6 };
const LOADER_NAME = { 1: 'forge', 4: 'fabric', 5: 'quilt', 6: 'neoforge' };
const enc = encodeURIComponent;

function headers() {
  if (!db.config.curseforgeKey) throw new HttpError(400, 'Add your CurseForge API key in Settings to use CurseForge');
  return { 'x-api-key': db.config.curseforgeKey, Accept: 'application/json' };
}
// Agents never get the API key. They ask the panel, which only does lookups.
const get = path => link.ask ? link.ask('curseforge', { path }) : getJSON(API + path, { headers: headers() }).then(r => r.data);
const post = (path, body) => link.ask ? link.ask('curseforge', { path, body }) : postJSON(API + path, body, { headers: headers() }).then(r => r.data);
export function forAgent({ path, body } = {}) {
  if (body ? !/^\/(mods|mods\/files|fingerprints\/432)$/.test(path) : !/^\/mods\/\d+\/files(\/\d+|\?[\w=&.%-]*)$/.test(path)) throw new HttpError(400, 'Not allowed');
  return body ? post(path, body) : get(path);
}

export async function search({ kind = 'mod', q = '', mc = '', loader = '', offset = 0 }) {
  const lt = kind === 'plugin' ? null : LOADER_ID[loader];
  const qs = [`gameId=${GAME}`, `classId=${CLASS[kind] || 6}`, `searchFilter=${enc(q)}`, 'sortField=2', 'sortOrder=desc', 'pageSize=20', `index=${+offset || 0}`];
  if (mc) qs.push(`gameVersion=${enc(mc)}`);
  if (lt) qs.push(`modLoaderType=${lt}`);
  const r = await getJSON(`${API}/mods/search?${qs.join('&')}`, { headers: headers() });
  return {
    total: r.pagination?.totalCount || 0,
    hits: r.data.map(m => ({
      platform: 'curseforge', id: m.id, slug: m.slug, name: m.name, summary: m.summary, icon: m.logo?.thumbnailUrl || null,
      downloads: m.downloadCount,
      mc: [...new Set((m.latestFilesIndexes || []).map(i => i.gameVersion))].filter(v => /^\d+\.\d+(\.\d+)?$/.test(v)).sort((a, b) => b.localeCompare(a, undefined, { numeric: true })).slice(0, 4),
      loaders: [...new Set((m.latestFilesIndexes || []).map(i => LOADER_NAME[i.modLoader]).filter(Boolean))],
      categories: (m.categories || []).map(c => c.name).slice(0, 3), clientOnly: false,
      url: m.links?.websiteUrl, blocked: m.allowModDistribution === false,
    })),
  };
}

const mapFile = f => ({
  id: f.id, name: f.displayName, fileName: f.fileName, date: f.fileDate, downloadUrl: f.downloadUrl, modId: f.modId,
  mc: (f.gameVersions || []).filter(v => /^\d+\.\d+(\.\d+)?$/.test(v)),
  loaders: (f.gameVersions || []).map(v => v.toLowerCase()).filter(v => LOADER_ID[v]),
  serverPackFileId: f.serverPackFileId || null, isServerPack: !!f.isServerPack,
  sha1: (f.hashes || []).find(h => h.algo === 1)?.value || null,
  dependencies: (f.dependencies || []).filter(d => d.relationType === 3).map(d => d.modId),
  releaseType: f.releaseType,
});

export async function files(modId, { mc, loader } = {}) {
  const qs = ['pageSize=50'];
  if (mc) qs.push(`gameVersion=${enc(mc)}`);
  if (LOADER_ID[loader]) qs.push(`modLoaderType=${LOADER_ID[loader]}`);
  return (await get(`/mods/${+modId}/files?${qs.join('&')}`)).filter(f => !f.isServerPack).map(mapFile);
}
export const file = async (modId, fileId) => mapFile(await get(`/mods/${+modId}/files/${+fileId}`));
export const filesById = async ids => ids.length ? (await post('/mods/files', { fileIds: ids })).map(mapFile) : [];
export const mods = ids => ids.length ? post('/mods', { modIds: ids }) : Promise.resolve([]);
export const modPage = (mod, fileId) => mod?.links?.websiteUrl ? `${mod.links.websiteUrl}/files/${fileId}` : `https://www.curseforge.com/minecraft/mc-mods/${mod?.slug || ''}`;

/** CurseForge's file fingerprint: murmur2 (seed 1) over the file with whitespace bytes removed. */
export function fingerprint(path) {
  const src = fs.readFileSync(path);
  const b = Buffer.allocUnsafe(src.length);
  let len = 0;
  for (let i = 0; i < src.length; i++) { const x = src[i]; if (x !== 9 && x !== 10 && x !== 13 && x !== 32) b[len++] = x; }
  const m = 0x5bd1e995;
  let h = (1 ^ len) >>> 0, i = 0;
  while (len - i >= 4) {
    let k = b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24);
    k = Math.imul(k, m); k ^= k >>> 24; k = Math.imul(k, m);
    h = Math.imul(h, m) ^ k;
    i += 4;
  }
  switch (len - i) {
    case 3: h ^= b[i + 2] << 16; // falls through
    case 2: h ^= b[i + 1] << 8;  // falls through
    case 1: h ^= b[i]; h = Math.imul(h, m);
  }
  h ^= h >>> 13; h = Math.imul(h, m); h ^= h >>> 15;
  return h >>> 0;
}

/** Match local files by fingerprint. Returns { fingerprint: { modId, file } }. */
export async function identify(fps) {
  if (!fps.length || !hasKey()) return {};
  const r = await post(`/fingerprints/${GAME}`, { fingerprints: fps });
  return Object.fromEntries((r.exactMatches || []).map(x => [x.file.fileFingerprint, { modId: x.id, file: mapFile(x.file) }]));
}

export const hasKey = () => link.ask ? link.curseforge : !!db.config.curseforgeKey;
