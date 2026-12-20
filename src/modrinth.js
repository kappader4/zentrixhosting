import { getJSON, postJSON } from './util.js';

const API = 'https://api.modrinth.com/v2';
const enc = encodeURIComponent;
const LOADERS = ['forge', 'fabric', 'neoforge', 'quilt', 'paper', 'spigot', 'bukkit', 'purpur', 'folia'];
/** Modrinth loader names that a server of this loader type can use. */
export const mrLoaders = t => t === 'paper' ? ['paper', 'spigot', 'bukkit', 'purpur'] : [t];

export async function search({ kind = 'mod', q = '', mc = '', loader = '', offset = 0 }) {
  const type = kind === 'modpack' ? 'modpack' : kind === 'plugin' ? 'plugin' : 'mod';
  const facets = [[`project_type:${type}`]];
  if (mc) facets.push([`versions:${mc}`]);
  if (loader) facets.push(mrLoaders(loader).map(l => `categories:${l}`));
  const r = await getJSON(`${API}/search?query=${enc(q)}&limit=20&offset=${+offset || 0}&index=${q ? 'relevance' : 'downloads'}&facets=${enc(JSON.stringify(facets))}`);
  return {
    total: r.total_hits,
    hits: r.hits.map(h => ({
      platform: 'modrinth', id: h.project_id, slug: h.slug, name: h.title, summary: h.description, icon: h.icon_url || null,
      downloads: h.downloads, mc: (h.versions || []).filter(v => /^\d+\.\d+(\.\d+)?$/.test(v)).slice(-4).reverse(),
      loaders: (h.categories || []).filter(c => LOADERS.includes(c)),
      categories: (h.display_categories || []).filter(c => !LOADERS.includes(c)).slice(0, 3),
      clientOnly: h.server_side === 'unsupported', url: `https://modrinth.com/${h.project_type}/${h.slug}`,
    })),
  };
}

const mapVersion = v => ({
  id: v.id, name: v.version_number, title: v.name, mc: v.game_versions, loaders: v.loaders, date: v.date_published,
  type: v.version_type, file: v.files.find(f => f.primary) || v.files[0], dependencies: v.dependencies || [], projectId: v.project_id,
});

export async function versions(projectId, { mc, loader } = {}) {
  let url = `${API}/project/${enc(projectId)}/version`;
  const qs = [];
  if (mc) qs.push(`game_versions=${enc(JSON.stringify([mc]))}`);
  if (loader) qs.push(`loaders=${enc(JSON.stringify(mrLoaders(loader)))}`);
  if (qs.length) url += '?' + qs.join('&');
  return (await getJSON(url)).map(mapVersion);
}

export const version = async vid => mapVersion(await getJSON(`${API}/version/${enc(vid)}`));
export const project = pid => getJSON(`${API}/project/${enc(pid)}`);
export const projects = ids => ids.length ? getJSON(`${API}/projects?ids=${enc(JSON.stringify(ids))}`) : [];

/** Look up installed files by sha1. Returns { sha1: version }. */
export async function identify(hashes) {
  if (!hashes.length) return {};
  const r = await postJSON(`${API}/version_files`, { hashes, algorithm: 'sha1' });
  return Object.fromEntries(Object.entries(r).map(([h, v]) => [h, mapVersion(v)]));
}

/** Newest compatible version for each sha1. */
export async function latestFor(hashes, loader, mc) {
  if (!hashes.length) return {};
  const r = await postJSON(`${API}/version_files/update`, { hashes, algorithm: 'sha1', loaders: mrLoaders(loader), game_versions: [mc] });
  return Object.fromEntries(Object.entries(r).map(([h, v]) => [h, mapVersion(v)]));
}
