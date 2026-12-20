/**
 * Agents run next to mods, so whatever they send is treated like input from a stranger.
 * shape(spec, value) keeps only the fields in spec, with the right types.
 * n number, b true/false, s text, s? text or null, u https link or null, l long text, [x] list, { k: x } object.
 */
export function shape(spec, v) {
  if (Array.isArray(spec)) return (Array.isArray(v) ? v : []).slice(0, 20000).map(x => shape(spec[0], x));
  if (typeof spec === 'object') { const o = v && typeof v === 'object' ? v : {}; return Object.fromEntries(Object.entries(spec).map(([k, sp]) => [k, shape(sp, Object.hasOwn(o, k) ? o[k] : undefined)])); }
  switch (spec) {
    case 'n': return typeof v === 'number' && Number.isFinite(v) ? v : 0;
    case 'b': return v === true;
    case 's?': return v === null || v === undefined ? null : text(v, 1000);
    case 'u': return typeof v === 'string' && /^https:\/\/[^\s"'<>]+$/.test(v) ? v.slice(0, 1000) : null;
    case 'l': return text(v, 3e6);
    default: return text(v, 1000);
  }
}
const text = (v, max) => typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '';

const LOADERS = ['vanilla', 'paper', 'fabric', 'forge', 'neoforge', 'quilt'];
const id = v => typeof v === 'number' ? v : /^[\w-]{1,40}$/.test(v) ? v : null;
const mod = m => ({ ...shape({ platform: 's?', name: 's?', version: 's?', icon: 'u', unknown: 'b' }, m), projectId: id(m?.projectId), versionId: id(m?.versionId), fileId: id(m?.fileId) });

/** The part of a server's record that its agent works out by itself. */
export function cleanMeta(v) {
  const o = shape({ mc: 's', loader: { type: 's', version: 's' }, java: 'n', installError: 's?', blocked: [{ name: 's', fileName: 's', url: 'u' }] }, v);
  const L = v?.launch;
  o.mc = /^[\w.-]{0,30}$/.test(o.mc) ? o.mc : '';
  if (!LOADERS.includes(o.loader.type)) o.loader.type = 'vanilla';
  o.launch = L ? (typeof L.jar === 'string' ? { jar: L.jar.slice(0, 300) } : { args: shape(['s'], L.args).slice(0, 20) }) : null;
  const p = v?.pack;
  o.pack = p ? { ...shape({ platform: 's', name: 's', version: 's', icon: 'u' }, p), projectId: id(p.projectId), versionId: id(p.versionId), fileId: id(p.fileId) } : null;
  o.mods = Object.fromEntries(Object.entries(v?.mods && typeof v.mods === 'object' ? v.mods : {}).slice(0, 5000).map(([k, m]) => [k.slice(0, 300), mod(m)]));
  return o;
}
export const cleanMod = m => ({ ...mod(m), ...shape({ file: 's', enabled: 'b', size: 'n' }, m) });
