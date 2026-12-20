'use strict';
{
/* ================= helpers ================= */
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const enc = encodeURIComponent;
const P = {insights:'M4 20V10M10 20V4M16 20v-7M22 20H2',home:'M3 11l9-8 9 8M5 10v10h14V10',server:'M4 4h16v6H4zM4 14h16v6H4zM8 7h.01M8 17h.01',plus:'M12 5v14M5 12h14',box:'M21 8l-9-5-9 5 9 5 9-5zM3 8v8l9 5 9-5V8M12 13v8',users:'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 20v-1a4 4 0 0 0-3-3.9M16 4.1a3.5 3.5 0 0 1 0 6.8',cpu:'M6 6h12v12H6zM9 9h6v6H9zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',cog:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',terminal:'M4 17l6-6-6-6M12 19h8',folder:'M3 6a2 2 0 0 1 2-2h4l2 3h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',layers:'M12 2l10 5-10 5L2 7l10-5zM2 17l10 5 10-5M2 12l10 5 10-5',user:'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',archive:'M21 8v13H3V8M1 3h22v5H1zM10 12h4',clock:'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 6v6l4 2',sliders:'M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6',play:'M7 4l13 8-13 8z',stop:'M6 6h12v12H6z',refresh:'M23 4v6h-6M1 20v-6h6M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15',search:'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.3-4.3',download:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3',upload:'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12',trash:'M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6',file:'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6',copy:'M9 9h13v13H9zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',check:'M20 6L9 17l-5-5',x:'M18 6L6 18M6 6l12 12',menu:'M3 6h18M3 12h18M3 18h18',out:'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',up:'M12 19V5M5 12l7-7 7 7',back:'M19 12H5M12 19l-7-7 7-7',edit:'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',zap:'M13 2L3 14h9l-1 8 10-12h-9z'};
const ic = n => `<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`;
const hsh = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const FACE = ['HHHHHHHH', 'HHHHHHHH', 'HSSSSSSH', 'SSSSSSSS', 'SWESSEWS', 'SSSNNSSS', 'SSMMMMSS', 'SSSSSSSS'];
/** Pixel face drawn from a name (for panel users). */
const face = (n, z = 32) => { const h = hsh(n), c = { H: `hsl(${h % 360} 40% ${18 + h % 22}%)`, W: '#fff', E: `hsl(${(h >> 4) % 360} 55% 38%)`, N: 'rgba(0,0,0,.13)', M: 'rgba(90,30,20,.55)' }, sk = ['#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#ffdbac'][h % 5]; let r = `<rect width="8" height="8" fill="${sk}"/>`; FACE.forEach((row, y) => [...row].forEach((k, x) => { if (k !== 'S') r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${c[k]}"/>`; })); return `<svg class="hd" width="${z}" height="${z}" viewBox="0 0 8 8" shape-rendering="crispEdges" role="img" aria-label="${esc(n)}">${r}</svg>`; };
/** A Minecraft player's real skin face. */
const head = (n, z = 32) => `<img class="hd" width="${z}" height="${z}" src="https://mc-heads.net/avatar/${enc(n)}/${z * 2}" alt="${esc(n)}" title="${esc(n)}" loading="lazy">`;
const pi = (name, icon) => {
  if (icon) return `<span class="pi img"><img src="${esc(icon)}" alt="" loading="lazy"></span>`;
  const h = hsh(name), t = String(name || '?').split(/\s+/).filter(w => /^[A-Za-z0-9]/.test(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return `<span class="pi" style="background:linear-gradient(135deg,hsl(${h % 360} 62% 46%),hsl(${(h + 50) % 360} 58% 24%))">${esc(t)}</span>`;
};
const PLAT = { modrinth: '<span class="chip mr">Modrinth</span>', curseforge: '<span class="chip cf">CurseForge</span>' };
const LOADER = { vanilla: 'Vanilla', paper: 'Paper', fabric: 'Fabric', forge: 'Forge', neoforge: 'NeoForge', quilt: 'Quilt' };
const ST = { online: 'Online', offline: 'Offline', starting: 'Starting', stopping: 'Stopping', installing: 'Installing' };
const cls = st => st === 'online' ? 'on' : st;
const gb = b => (b / 1024 ** 3).toFixed(1);
const fmtB = b => b >= 1024 ** 3 ? gb(b) + ' GB' : b >= 1024 ** 2 ? (b / 1024 ** 2).toFixed(1) + ' MB' : b >= 1024 ? Math.round(b / 1024) + ' KB' : b + ' B';
const fmtN = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'K' : String(n || 0);
const ago = t => { const s = (Date.now() - t) / 1000; return s < 60 ? 'just now' : s < 3600 ? Math.floor(s / 60) + ' min ago' : s < 86400 ? Math.floor(s / 3600) + ' h ago' : new Date(t).toLocaleDateString(); };
const dur = ms => { const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24); return d ? `${d}d ${h % 24}h` : h ? `${h}h ${m % 60}m` : `${m}m`; };
const loaderText = s => `${LOADER[s.loader?.type] || s.loader?.type || ''}${s.loader?.version && s.loader.type !== 'paper' && s.loader.type !== 'vanilla' ? ' ' + s.loader.version : ''}`;

async function api(method, url, body, raw) {
  const opt = { method, headers: { 'X-Zentrix': '1' } };
  if (body !== undefined) {
    if (raw) { opt.body = body; opt.headers['Content-Type'] = 'application/octet-stream'; }
    else { opt.body = JSON.stringify(body); opt.headers['Content-Type'] = 'application/json'; }
  }
  const r = await fetch(url, opt);
  let d = null;
  try { d = await r.json(); } catch { /* empty */ }
  if (r.status === 401 && S.me && !/login|password|2fa|curseforge|code/.test(url)) { location.reload(); }
  if (!r.ok) throw new Error(d?.error || `Request failed (${r.status})`);
  return d;
}
const GET = u => api('GET', u), POST = (u, b) => api('POST', u, b || {}), PATCH = (u, b) => api('PATCH', u, b), PUT = (u, b) => api('PUT', u, b), DEL = u => api('DELETE', u);
async function attempt(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); return r; }
  catch (e) { toast(e.message, true); return undefined; }
}
function toast(m, bad) { const d = document.createElement('div'); d.className = 'toast'; if (bad) d.style.borderLeftColor = 'var(--bad)'; d.textContent = m; $('#toasts').append(d); setTimeout(() => d.remove(), bad ? 6000 : 3200); }
function copy(t) {
  const done = () => toast('Copied');
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(t).then(done, () => toast('Copy failed', true));
  const a = document.createElement('textarea'); a.value = t; document.body.append(a); a.select();
  try { document.execCommand('copy'); done(); } catch { toast('Select the text and copy it yourself', true); }
  a.remove();
}
function modal(t, b) { $('#mtitle').textContent = t; $('#mbody').innerHTML = b; $('#modal').hidden = false; ($('#mbody').querySelector('input,select,textarea') || $('#mx')).focus(); }
const closeM = () => { $('#modal').hidden = true; };
const confirmBox = (title, text, act, v, label = 'Confirm', danger) => modal(title, `<p class="mu">${text}</p><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b ${danger ? 'd' : 'p'}" data-act="${act}" data-v="${esc(v)}">${label}</button></div>`);

/* ================= state ================= */
const S = {
  st: {}, me: null, servers: [], node: null, activity: [], logs: {}, hist: {}, sub: null,
  srv: null, tab: 'console', detail: null, path: '', files: null, file: null, mods: null, mq: '', updates: null, players: null, backups: null, props: null, packVers: null,
  users: null, settings: null, schf: { when: 'daily', action: 'restart', time: '05:00', day: 0, hours: 6, minutes: 30 },
  br: { platform: 'modrinth', kind: 'modpack', q: '', mc: '', loader: '', target: '', hits: null, total: 0, offset: 0, err: '' },
  wz: null, mcAll: null,
};
const isFriend = () => !['Owner', 'Admin'].includes(S.me?.role);
/* The server sends what you may do on each game server. Friends can make one of their own. */
const can = (perm, id) => !!S.me && (id ? !!byId(id)?.perms?.includes(perm) : perm === 'create' && !(isFriend() && S.servers.some(s => s.mine)));
const byId = id => S.servers.find(s => s.id === id);
const addr = s => `${S.st.address}:${s.port}`;

/* ================= websocket ================= */
// Tell the panel the page is in view, so the owner sees how long people stay.
setInterval(() => { if (ws?.readyState === 1 && !document.hidden) ws.send('{"here":true}'); }, 30000);
let ws, wsTimer;
function connect() {
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
  ws.onopen = () => { if (S.sub) ws.send(JSON.stringify({ sub: S.sub })); };
  ws.onclose = e => { if (e.code === 4401) return location.reload(); clearTimeout(wsTimer); wsTimer = setTimeout(connect, 3000); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.t === 'stats') {
      for (const x of m.servers) {
        const s = byId(x.id); if (!s) continue;
        const changed = s.status !== x.status || s.players.join() !== x.players.join();
        Object.assign(s, x);
        const h = S.hist[x.id] ||= [];
        h.push(x.status === 'online' ? x.cpu : 0); if (h.length > 40) h.shift();
        if (changed) rerender();
      }
      S.node = m.node || S.node;
      live();
    } else if (m.t === 'status') {
      const s = byId(m.id);
      if (!s) { refreshServers().then(rerender); return; }
      if (s) {
        const wasInstalling = s.status === 'installing';
        s.status = m.status;
        if (m.status === 'offline') refreshServers().then(() => { if (wasInstalling && S.srv === m.id && route().page === 's') loadTab(); else rerender(); });
        rerender();
      }
    } else if (m.t === 'install') {
      const s = byId(m.id); if (!s) { refreshServers().then(rerender); return; }
      s.install = m;
      const bar = $('#ipb');
      if (bar && S.srv === m.id) { bar.style.width = m.pct + '%'; $('#ips').textContent = `${m.step} · ${m.pct}%`; }
      else if (S.srv === m.id) rerender();
    } else if (m.t === 'players') {
      const s = byId(m.id); if (s) { s.players = m.players; rerender(); }
    } else if (m.t === 'backlog') {
      S.logs[m.id] = m.lines; fillLog();
    } else if (m.t === 'log') {
      const L = S.logs[m.id] ||= []; L.push(m.line); if (L.length > 2000) L.shift();
      const lg = $('#log');
      if (lg && S.sub === m.id) { const near = lg.scrollHeight - lg.scrollTop - lg.clientHeight < 80; lg.insertAdjacentHTML('beforeend', logLine(m.line)); if (lg.childElementCount > 2000) lg.firstElementChild.remove(); if (near) lg.scrollTop = lg.scrollHeight; }
    }
  };
}
function subscribe(id) {
  if (S.sub === id) return;
  S.sub = id;
  if (ws?.readyState === 1) ws.send(JSON.stringify({ sub: id }));
}
const logLine = l => `<div class="${/\[ZentrixHosting\]/.test(l) ? 'z' : /^> /.test(l) ? 'u' : /ERROR|Exception|FATAL/.test(l) ? 'e' : /WARN/.test(l) ? 'w' : /\]: <[^>]+> /.test(l) ? 'c' : ''}">${esc(l)}</div>`;
/* Tab completion in the console: Tab and Shift+Tab step through the list, Escape closes it. */
let tc = null; // { head, items, hint, i }
function tcDraw() {
  const box = $('#tc'), inp = $('#cmd');
  if (!box || !inp) return;
  box.hidden = !tc;
  inp.setAttribute('aria-expanded', String(!!tc));
  inp.removeAttribute('aria-activedescendant');
  if (!tc) return;
  box.innerHTML = tc.items.length ? `<div role="listbox" aria-label="Suggestions">${tc.items.map((x, i) => `<div role="option" id="tc${i}" aria-selected="${i === tc.i}" data-act="tcpick" data-v="${i}"><b>${esc(x.text)}</b><span>${esc(x.hint)}</span></div>`).join('')}</div>` : `<p>${tc.hint ? 'Next: ' + esc(tc.hint) : 'No matching command. Run help once to teach the panel your modpack’s commands.'}</p>`;
  if (tc.i >= 0) { inp.setAttribute('aria-activedescendant', 'tc' + tc.i); $('#tc' + tc.i)?.scrollIntoView({ block: 'nearest' }); }
}
function tcFind() {
  const v = $('#cmd').value, s = byId(S.srv);
  const key = 'zx-cmds-' + s.id;
  let known = {};
  try { known = JSON.parse(localStorage.getItem(key)) || {}; } catch { /* nothing saved */ }
  const learned = { ...known, ...learnCommands(S.logs[s.id] || []) };
  try { localStorage.setItem(key, JSON.stringify(learned)); } catch { /* storage off */ }
  const r = completeCommand(v, { mc: s.mc, loader: s.loader?.type, players: s.players, learned });
  tc = { head: v.slice(0, r.start), items: r.items, hint: r.hint, i: -1 };
}
function tcPick(i) { tc.i = i; $('#cmd').value = tc.head + tc.items[i].text; }
function tcKey(e) {
  if (e.key === 'Escape' && tc) { tc = null; tcDraw(); e.stopPropagation(); return; }
  if (tc?.items.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) e.preventDefault();
  else if (e.key !== 'Tab' || e.ctrlKey || e.altKey || (!e.target.value && !tc && e.shiftKey)) return;
  e.preventDefault();
  if (!tc) {
    tcFind();
    if (tc.items.length === 1) { e.target.value = tc.head + tc.items[0].text + ' '; tcFind(); if (!tc.items.length && !tc.hint) tc = null; }
  } else if (tc.items.length) {
    const n = tc.items.length, back = e.shiftKey || e.key === 'ArrowUp';
    tcPick(n === 1 ? 0 : back ? (tc.i <= 0 ? n - 1 : tc.i - 1) : (tc.i + 1) % n);
  }
  tcDraw();
}
function fillLog() { const lg = $('#log'); if (!lg) return; lg.innerHTML = (S.logs[S.sub] || []).map(logLine).join(''); lg.scrollTop = lg.scrollHeight; }

/* live numbers update in place every 2 s */
function live() {
  const n = S.node;
  document.querySelectorAll('[data-live]').forEach(el => {
    const k = el.dataset.live, s = byId(el.dataset.s), o = s?.status === 'online' || s?.status === 'starting';
    const cpuMax = (n?.cpu?.threads || 4) * 100;
    switch (k) {
      case 'cpu': el.textContent = o ? s.cpu + '%' : '—'; break;
      case 'cpub': el.style.width = (o ? Math.min(100, s.cpu / cpuMax * 100) : 0) + '%'; break;
      case 'mem': el.textContent = `${o ? gb(s.mem) : '0'} / ${s.ram} GB`; break;
      case 'memb': el.style.width = (o ? Math.min(100, s.mem / (s.ram * 1024 ** 3) * 100) : 0) + '%'; break;
      case 'up': el.textContent = s.startedAt && o ? dur(Date.now() - s.startedAt) : '—'; break;
      case 'pl': el.textContent = `${s.players.length}/${s.maxPlayers}`; break;
      case 'spark': { const h = S.hist[s.id] || [], mx = Math.max(100, ...h); el.setAttribute('points', h.map((v, i) => `${(i / 39 * 100).toFixed(1)},${(29 - v / mx * 27).toFixed(1)}`).join(' ')); break; }
      case 'hcpu': if (n) el.textContent = n.cpu.pct + '%'; break;
      case 'hcpub': if (n) el.style.width = n.cpu.pct + '%'; break;
      case 'hmem': if (n) el.textContent = `${gb(n.mem.used)} / ${gb(n.mem.total)} GB`; break;
      case 'hmemb': if (n) el.style.width = n.mem.used / n.mem.total * 100 + '%'; break;
      case 'hdisk': if (n) el.textContent = `${gb(n.disk.used)} / ${gb(n.disk.total)} GB`; break;
      case 'hdiskb': if (n) el.style.width = (n.disk.total ? n.disk.used / n.disk.total * 100 : 0) + '%'; break;
    }
  });
}

/* ================= shell ================= */
function side(page) {
  const nav = [['dashboard', 'Dashboard', 'home'], ['servers', 'Servers', 'server'], can('create') && ['create', 'New server', 'plus'], ['browse', 'Mods & modpacks', 'box'], S.me.role === 'Owner' && ['users', `Friends & users${S.st.requests ? ` <span class="chip o">${S.st.requests}</span>` : ''}`, 'users'], ['Owner', 'Admin'].includes(S.me.role) && ['node', 'Node', 'cpu'], S.me.role === 'Owner' && ['insights', 'Insights', 'insights'], S.me.role === 'Owner' && ['settings', 'Settings', 'cog']].filter(Boolean);
  $('#nav').innerHTML = nav.map(([h, l, i]) => `<a href="#${h}" class="${h === page || (h === 'servers' && page === 's') ? 'on' : ''}">${ic(i)}${l}</a>`).join('');
  $('#sl').innerHTML = S.servers.map(s => `<a href="#s/${s.id}/console" class="${page === 's' && s.id === S.srv ? 'on' : ''}"><span class="dot ${cls(s.status)}"></span><span class="grow">${esc(s.name)}</span></a>`).join('') || '<span class="mu sm" style="padding:0 12px">No servers yet</span>';
  const n = S.node;
  $('#nodec').innerHTML = n ? `<b><span class="dot on"></span>${esc(n.hostname)}</b><span class="mu">${esc(n.os)}</span>` : `<b>${esc(S.st.panelName)}</b><span class="mu">Version ${esc(S.st.version)}</span>`;
}
const pill = s => `<span class="pill ${cls(s.status)}">${ST[s.status] || s.status}</span>`;
function powerBtns(s) {
  if (!s.installed && s.status !== 'installing') return '';
  if (s.status === 'online' || s.status === 'starting') return can('power', s.id) ? `<button class="b d" data-act="power" data-v="stop" data-s="${s.id}">${ic('stop')}Stop</button><button class="b" data-act="power" data-v="restart" data-s="${s.id}">${ic('refresh')}Restart</button>` : '';
  if (s.status === 'offline') return can('start', s.id) ? `<button class="b p" data-act="power" data-v="start" data-s="${s.id}">${ic('play')}Start</button>` : '';
  if (s.status === 'stopping' && can('power', s.id)) return `<button class="b d" data-act="power" data-v="kill" data-s="${s.id}" title="Force the process to end">${ic('zap')}Force stop</button>`;
  return `<button class="b" disabled><span class="spin"></span>${ST[s.status]}…</button>`;
}
const meter = (s, k, label) => `<div class="mrow"><div><span class="mu">${label}</span><b data-live="${k}" data-s="${s.id}"></b></div><div class="meter"><i data-live="${k}b" data-s="${s.id}"></i></div></div>`;
const hostMeters = () => [['cpu', 'CPU'], ['mem', 'Memory'], ['disk', 'Disk']].map(([k, l]) => `<div class="mrow"><div><span class="mu">${l}</span><b data-live="h${k}"></b></div><div class="meter"><i data-live="h${k}b"></i></div></div>`).join('');
const spinner = t => `<div class="row mu" style="padding:24px 0"><span class="spin"></span>${t || 'Loading…'}</div>`;
/* Grey bars in the shape of what is loading. Read out loud as "Loading". */
const bar = (w, h = 14) => `<i class="sk" style="width:${w};height:${h}px"></i>`;
const skel = (html, t) => `<div role="status" aria-label="Loading" class="skel">${html}${t ? `<p class="mu sm">${t}</p>` : ''}</div>`;
const skRows = n => Array.from({ length: n }, (_, i) => `<div class="skr">${bar('34px', 34)}<div>${bar(['45%', '60%', '38%', '52%'][i % 4])}${bar(['28%', '22%', '34%'][i % 3], 10)}</div>${bar('64px', 28)}</div>`).join('');
const skList = (n = 5, t) => skel(`<div class="card">${skRows(n)}</div>`, t);
const skCards = (n = 4, t) => skel(`<div class="grid g2">${`<div class="card">${bar('40%', 20)}${bar('90%')}${bar('75%')}${bar('100%', 40)}</div>`.repeat(n)}</div>`, t);
const skHead = `<div>${bar('220px', 34)}${bar('min(380px,80%)')}</div>`;
const skPage = body => skel(skHead) + body;

/* ================= dashboard ================= */
function card(s) {
  return `<article class="card sc"><div class="row">${pi(s.pack?.name || s.name, s.pack?.icon)}<div class="grow"><h3>${esc(s.name)}</h3><p class="mu sm">${esc(loaderText(s))}${s.mc ? ' · ' + esc(s.mc) : ''}${s.ownerName && !s.mine ? ' · by ' + esc(s.ownerName) : ''}</p></div>${pill(s)}</div>
  ${meter(s, 'cpu', 'CPU')}${meter(s, 'mem', 'Memory')}
  <div class="foot"><span class="mu sm">Port ${s.port} · ${s.players.length}/${s.maxPlayers} players</span><div class="row gap">${s.status === 'offline' && s.installed && can('start', s.id) ? `<button class="b sm p" data-act="power" data-v="start" data-s="${s.id}">${ic('play')}Start</button>` : ''}<a class="b sm" href="#s/${s.id}/console">Manage</a></div></div></article>`;
}
const newCard = () => can('create') ? `<a class="card src" href="#create" style="place-content:center;text-align:center;text-decoration:none;min-height:200px;border-style:dashed"><span style="color:var(--or)">${ic('plus')}</span><b>New server</b><span class="mu sm">From Modrinth, CurseForge or a plain loader</span></a>` : '';
function vDash() {
  const list = S.servers, on = list.filter(x => x.status === 'online').length;
  const head1 = `<div class="ph"><div><h1>Dashboard</h1><p class="mu">${list.length ? `${on} of ${list.length} servers running` : 'Welcome to your panel'}</p></div>${can('create') ? `<a class="b p" href="#create">${ic('plus')}New server</a>` : ''}</div>`;
  if (!list.length) return head1 + `<div class="empty"><h2>No servers yet</h2><p>${can('create') ? 'Create one from a Modrinth or CurseForge modpack, or a plain loader.' : 'The owner has not given you access to a server yet.'}</p>${can('create') ? `<a class="b p" href="#create">${ic('plus')}Create your first server</a>` : ''}</div>`;
  const s = list.find(x => x.status === 'online') || list[0];
  return head1 + `<section class="hero">
   <svg class="zmark" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 2l16 9v18l-16 9-16-9V11z" fill="#ff7a1a"/></svg>
   <div>
    <div class="row">${pi(s.pack?.name || s.name, s.pack?.icon)}${pill(s)}${PLAT[s.pack?.platform] || ''}</div>
    <div class="ht">${esc(s.name)}</div>
    <p class="mu">${esc(loaderText(s))}${s.mc ? ' · Minecraft ' + esc(s.mc) : ''} · Java ${s.java}${s.pack ? ' · ' + esc(s.pack.version) : ''}</p>
    <div class="addr"><span class="mu sm">Friends join with</span><code>${esc(addr(s))}</code><button class="b sm" data-act="copy" data-v="${esc(addr(s))}">${ic('copy')}Copy</button></div>
    <div class="row gap">${powerBtns(s)}<a class="b" href="#s/${s.id}/console">${ic('terminal')}Open console</a></div>
   </div>
   <div class="hs">
    <div><span class="mu">Players online</span><div class="big"><span data-live="pl" data-s="${s.id}"></span></div><div class="heads">${s.players.map(p => head(p, 38)).join('') || '<span class="mu sm">Nobody online</span>'}</div></div>
    ${meter(s, 'cpu', 'CPU')}${meter(s, 'mem', 'Memory')}
    <div class="row"><span class="mu">Uptime</span><b class="grow" style="text-align:right" data-live="up" data-s="${s.id}"></b></div>
   </div></section>
  <h2 class="sec">Your servers</h2><div class="grid g3">${list.map(card).join('')}${newCard()}</div>
  <div class="two mt">
   ${S.node ? `<div class="card"><h2>${esc(S.node.hostname)} · ${esc(S.node.os)}</h2><div class="grid">${hostMeters()}</div></div>` : '<div></div>'}
   <div class="card"><h2>Recent activity</h2>${S.activity.slice(0, 8).map(a => `<div class="tr"><span>${esc(a.text)}</span><span class="mu sm" style="white-space:nowrap">${ago(a.at)}</span></div>`).join('') || '<p class="mu">Nothing yet.</p>'}</div>
  </div>`;
}
const vServers = () => `<div class="ph"><div><h1>Servers</h1><p class="mu">${S.servers.length} servers</p></div>${can('create') ? `<a class="b p" href="#create">${ic('plus')}New server</a>` : ''}</div><div class="grid g3">${S.servers.map(card).join('')}${newCard()}</div>`;

/* ================= server pages ================= */
const TABS = [['console', 'Console', 'terminal', 'console'], ['files', 'Files', 'folder', 'files'], ['mods', 'Mods', 'layers', 'mods'], ['players', 'Players', 'user', 'players'], ['backups', 'Backups', 'archive', 'backups'], ['schedules', 'Schedules', 'clock', 'schedules'], ['config', 'Config', 'sliders', 'config']];
function vServer() {
  const s = byId(S.srv);
  if (!s) return `<div class="empty"><h2>Server not found</h2><a class="b" href="#dashboard">Back to the dashboard</a></div>`;
  const tabs = TABS.filter(t => can(t[3], s.id));
  if (!tabs.some(t => t[0] === S.tab)) S.tab = tabs[0]?.[0] || 'console';
  const inst = s.status === 'installing' && s.install ? `<div class="card" style="margin-bottom:16px"><div class="row" style="justify-content:space-between;margin-bottom:8px"><b>Installing</b><span class="mu" id="ips">${esc(s.install.step)} · ${s.install.pct}%</span></div><div class="prog"><i id="ipb" style="width:${s.install.pct}%"></i></div><p class="note">The console below shows every step.</p></div>` : '';
  const err = s.installError && s.status !== 'installing' ? `<div class="warn" style="margin-bottom:16px">${esc(s.installError)}${can('config', s.id) && s.source?.type !== 'zip' ? ` <button class="b sm" data-act="reinstall">${ic('refresh')}Try the install again</button>` : ''}</div>` : '';
  const body = { console: tConsole, files: tFiles, mods: tMods, players: tPlayers, backups: tBackups, schedules: tSched, config: tConfig }[S.tab];
  return `<div class="ph"><div class="row">${pi(s.pack?.name || s.name, s.pack?.icon)}<div><h1>${esc(s.name)}</h1><p class="mu row" style="gap:8px;margin-top:8px">${pill(s)}${PLAT[s.pack?.platform] || ''}<span>${esc(loaderText(s))}${s.mc ? ' · ' + esc(s.mc) : ''} · Java ${s.java} · <code>${esc(addr(s))}</code></span></p></div></div><div class="row gap">${powerBtns(s)}</div></div>
  <nav class="tabs">${tabs.map(([h, l, i]) => `<a href="#s/${s.id}/${h}" class="${h === S.tab ? 'on' : ''}">${ic(i)}${l}</a>`).join('')}</nav>${inst}${err}${body(s)}`;
}

function tConsole(s) {
  const on = s.status === 'online' || s.status === 'starting';
  return `<div class="cg"><div class="con"><div class="log" id="log" role="log" aria-live="off"></div>
  <div class="tc" id="tc" hidden></div><form class="cin" id="cform"><span>&gt;</span><input id="cmd" autocomplete="off" role="combobox" aria-expanded="false" aria-controls="tc" spellcheck="false" aria-label="Console command" placeholder="${on ? 'Type a command, press Tab for suggestions' : 'Start the server to send commands'}" ${on ? '' : 'disabled'}></form></div>
  <div class="stk">
   <div class="stat"><div class="k"><span>CPU</span><span>of ${(S.node?.cpu?.threads || 4) * 100}%</span></div><div class="v" data-live="cpu" data-s="${s.id}"></div><svg class="spark" viewBox="0 0 100 30" preserveAspectRatio="none"><polyline data-live="spark" data-s="${s.id}" points=""/></svg></div>
   <div class="stat"><div class="k"><span>Memory</span></div><div class="v" data-live="mem" data-s="${s.id}"></div><div class="meter"><i data-live="memb" data-s="${s.id}"></i></div></div>
   <div class="stat"><div class="k"><span>Uptime</span></div><div class="v" data-live="up" data-s="${s.id}"></div></div>
   <div class="stat"><div class="k"><span>Players</span><span data-live="pl" data-s="${s.id}"></span></div>${s.players.map(p => `<div class="row">${head(p, 28)}<span class="grow">${esc(p)}</span></div>`).join('') || '<span class="mu sm">Nobody online</span>'}</div>
  </div></div>`;
}

/* ---- files ---- */
const crumb = () => { const parts = S.path ? S.path.split('/') : []; return `<button class="fl" data-act="cd" data-v="">server</button>` + parts.map((p, i) => ` / <button class="fl" data-act="cd" data-v="${esc(parts.slice(0, i + 1).join('/'))}">${esc(p)}</button>`).join(''); };
const join = (a, b) => a ? `${a}/${b}` : b;
function tFiles(s) {
  const dl = p => `/api/servers/${s.id}/files/download?path=${enc(p)}`;
  if (S.file) {
    const f = S.file;
    return `<div class="card" style="display:grid;gap:14px"><div class="row"><button class="b g sm" data-act="fclose">${ic('back')}Back</button><code class="crumb grow">${esc(f.path)}</code><a class="b g sm" href="${dl(f.path)}">${ic('download')}Download</a></div>
    ${f.binary ? `<p class="mu">This file is binary or bigger than 2 MB (${fmtB(f.size)}), so it cannot be edited here.</p>` : `<textarea id="ed" rows="22" spellcheck="false" aria-label="File contents">${esc(f.text)}</textarea><div class="row" style="justify-content:flex-end"><button class="b g" data-act="fclose">Cancel</button><button class="b p" data-act="fsave">${ic('check')}Save file</button></div>`}</div>`;
  }
  const list = S.files;
  return `<div class="row" style="justify-content:space-between;margin-bottom:14px"><div class="crumb row" style="gap:4px">${crumb()}</div><div class="row gap"><label class="b" for="up">${ic('upload')}Upload</label><input type="file" id="up" multiple hidden><button class="b" data-act="newf">${ic('file')}New file</button><button class="b" data-act="newd">${ic('folder')}New folder</button></div></div>
  <div class="card" style="padding:6px 8px">${list === null ? skel(skRows(6)) : `<div class="scroll"><table class="tbl"><thead><tr><th>Name</th><th class="hide-s">Size</th><th class="hide-s">Changed</th><th></th></tr></thead><tbody>
  ${S.path ? `<tr><td colspan="4"><button class="fl" data-act="cd" data-v="${esc(S.path.split('/').slice(0, -1).join('/'))}">${ic('back')}Up one folder</button></td></tr>` : ''}
  ${list.map(f => `<tr><td><button class="fl" data-act="${f.dir ? 'cd' : 'open'}" data-v="${esc(join(S.path, f.name))}">${ic(f.dir ? 'folder' : 'file')}${esc(f.name)}</button></td><td class="mu hide-s">${f.dir ? '—' : fmtB(f.size)}</td><td class="mu hide-s">${f.mtime ? ago(f.mtime) : ''}</td><td class="act">${f.dir ? '' : `<a class="b g sm ib" href="${dl(join(S.path, f.name))}" aria-label="Download ${esc(f.name)}">${ic('download')}</a>`}<button class="b g sm ib" data-act="fren" data-v="${esc(join(S.path, f.name))}" aria-label="Rename ${esc(f.name)}">${ic('edit')}</button><button class="b g sm ib" data-act="fdel" data-v="${esc(join(S.path, f.name))}" aria-label="Delete ${esc(f.name)}">${ic('trash')}</button></td></tr>`).join('') || '<tr><td colspan="4" class="mu">Empty folder</td></tr>'}
  </tbody></table></div>`}</div>`;
}

/* ---- mods ---- */
function modRows() {
  const q = S.mq.toLowerCase(), up = Object.fromEntries((S.updates || []).map(u => [u.file, u]));
  return S.mods.mods.filter(m => (m.name || m.file).toLowerCase().includes(q)).map(m => `<tr><td><div class="nm">${pi(m.name || m.file, m.icon)}<span>${esc(m.name || m.file)}${m.unknown ? '<br><span class="mu sm">' + esc(m.file) + '</span>' : ''}</span></div></td><td><code class="sm">${esc(m.version || '—')}</code>${up[m.file] ? ` <span class="chip o">update ${esc(up[m.file].to)}</span>` : ''}</td><td class="hide-s">${PLAT[m.platform] || '<span class="chip">Uploaded</span>'}</td><td><input type="checkbox" class="tg" data-mt="${esc(m.file)}" ${m.enabled ? 'checked' : ''} aria-label="Turn ${esc(m.name || m.file)} on or off"></td><td class="act">${up[m.file] ? `<button class="b sm" data-act="modup" data-v="${esc(m.file)}">${ic('up')}Update</button>` : ''}<button class="b g sm ib" data-act="modrm" data-v="${esc(m.file)}" aria-label="Remove ${esc(m.name || m.file)}">${ic('trash')}</button></td></tr>`).join('') || '<tr><td colspan="5" class="mu">No mods match.</td></tr>';
}
function tMods(s) {
  if (s.loader?.type === 'vanilla') return `<div class="empty"><h2>Vanilla servers cannot load mods</h2><p>Make a new server with Fabric, Forge, NeoForge or Paper to use mods or plugins.</p></div>`;
  const M = S.mods;
  if (!M) return skList(6, 'Reading the mods folder. The first time, mods are looked up on Modrinth and CurseForge, which can take a moment.');
  const what = M.folder === 'plugins' ? 'plugins' : 'mods';
  return `<div class="fbar" style="margin-bottom:14px"><div class="q">${ic('search')}<input id="mq" placeholder="Filter installed ${what}" value="${esc(S.mq)}" aria-label="Filter installed ${what}"></div><button class="b" data-act="chkup">${ic('refresh')}Check updates</button><a class="b p" href="#browse" data-act="addmods">${ic('plus')}Add ${what}</a></div>
  ${M.blocked?.length ? `<div class="warn" style="margin-bottom:14px"><b>${M.blocked.length} mods from this pack must be downloaded by hand.</b> Their authors block downloads through other apps. Download each file and upload it in the Files tab into the ${what} folder:<ul>${M.blocked.map(b => `<li><a href="${esc(b.url)}" target="_blank" rel="noopener">${esc(b.name)}</a> <span class="mu">(${esc(b.fileName)})</span></li>`).join('')}</ul></div>` : ''}
  ${S.updates?.length ? `<div class="warn" style="margin-bottom:14px">${S.updates.length} update${S.updates.length > 1 ? 's' : ''} available. Old files are kept in .zentrix/old-mods in case you need them back.</div>` : S.updates ? '<p class="note">Everything is up to date.</p>' : ''}
  <div class="card" style="padding:6px 8px"><div class="scroll"><table class="tbl"><thead><tr><th>${what === 'plugins' ? 'Plugin' : 'Mod'}</th><th>Version</th><th class="hide-s">Source</th><th>On</th><th></th></tr></thead><tbody id="mrows">${modRows()}</tbody></table></div></div>
  <p class="note">${M.mods.length} ${what}. Turning one off renames it to .jar.disabled so the server skips it. Changes apply after a restart.</p>`;
}

/* ---- players ---- */
function tPlayers(s) {
  const p = S.players;
  if (!p) return skCards(2);
  const row = (n, acts) => `<div class="tr"><div class="row">${head(n, 32)}<span>${esc(n)}</span></div><div class="row gap">${acts}</div></div>`;
  return `${p.running ? '' : '<div class="warn" style="margin-bottom:16px">The server is offline. Start it to add, op, kick or ban players.</div>'}
  <div class="two"><div class="card"><h2>Online now · ${p.online.length}/${p.max}</h2>${p.online.map(n => row(n, `<button class="b sm" data-act="pl" data-v="${p.ops.includes(n) ? 'deop' : 'op'}" data-n="${esc(n)}">${p.ops.includes(n) ? 'Remove op' : 'Make op'}</button><button class="b sm" data-act="pl" data-v="kick" data-n="${esc(n)}">Kick</button><button class="b sm d" data-act="ban" data-n="${esc(n)}">Ban</button>`)).join('') || '<p class="mu">Nobody is online.</p>'}
   <h2 class="sec" style="margin-top:24px">Operators</h2>${p.ops.map(n => row(n, `<button class="b sm" data-act="pl" data-v="deop" data-n="${esc(n)}">Remove op</button>`)).join('') || '<p class="mu">No operators.</p>'}
   ${p.banned.length ? `<h2 class="sec" style="margin-top:24px">Banned</h2>${p.banned.map(n => row(n, `<button class="b sm" data-act="pl" data-v="pardon" data-n="${esc(n)}">Unban</button>`)).join('')}` : ''}</div>
  <div class="card"><div class="tr"><div><b>Whitelist</b><span class="mu sm">Only these players can join</span></div><input type="checkbox" class="tg" id="wlon" ${p.whitelistOn ? 'checked' : ''} aria-label="Whitelist on"></div>
  <form id="wlform" class="row" style="margin:12px 0;flex-wrap:nowrap"><input id="wl" placeholder="Minecraft username" aria-label="Add player to whitelist" ${p.running ? '' : 'disabled'}><button class="b p" type="submit" ${p.running ? '' : 'disabled'}>Add</button></form>
  ${p.whitelist.map(n => row(n, `<button class="b g sm ib" data-act="pl" data-v="whitelist-remove" data-n="${esc(n)}" aria-label="Remove ${esc(n)}">${ic('x')}</button>`)).join('') || '<p class="mu">Nobody on the whitelist yet.</p>'}</div></div>`;
}

/* ---- backups ---- */
function tBackups(s) {
  const B = S.backups;
  if (!B) return skCards(2);
  const dl = n => `/api/servers/${s.id}/backups/${enc(n)}/download`;
  return `<div class="two"><div class="card" style="padding:6px 8px">${B.list.length ? `<div class="scroll"><table class="tbl"><thead><tr><th>Backup</th><th class="hide-s">Size</th><th>Made</th><th></th></tr></thead><tbody>${B.list.map(b => `<tr><td><b>${esc(b.name)}</b><br><span class="mu sm">${b.auto ? 'Automatic' : 'Manual'}</span></td><td class="mu hide-s">${fmtB(b.size)}</td><td class="mu">${ago(b.at)}</td><td class="act"><button class="b sm" data-act="restore" data-v="${esc(b.name)}">Restore</button><a class="b g sm ib" href="${dl(b.name)}" aria-label="Download">${ic('download')}</a><button class="b g sm ib" data-act="bkdel" data-v="${esc(b.name)}" aria-label="Delete">${ic('trash')}</button></td></tr>`).join('')}</tbody></table></div>` : '<p class="mu" style="padding:16px">No backups yet.</p>'}</div>
  <div class="card"><h2>Backups</h2><button class="b p" data-act="mkbk" style="width:100%;margin-bottom:12px" ${B.busy ? 'disabled' : ''}>${B.busy ? '<span class="spin"></span>Backup running…' : ic('archive') + 'Back up now'}</button>
  <div class="tr"><div><b>Keep automatic backups</b><span class="mu sm">Older ones are deleted</span></div><select id="bkkeep" style="width:auto">${[5, 10, 20, 50].map(n => `<option value="${n}" ${+B.settings?.keep === n ? 'selected' : ''}>Last ${n}</option>`).join('')}</select></div>
  <div class="tr"><div><b>Include mods and libraries</b><span class="mu sm">Bigger, but restores exactly</span></div><input type="checkbox" class="tg" id="bkmods" ${B.settings?.includeMods !== false ? 'checked' : ''} aria-label="Include mods"></div>
  <p class="note">Automatic backups run from the Schedules tab. While the server runs, saving is paused during the backup.</p></div></div>`;
}

/* ---- schedules ---- */
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const ACT = { restart: 'Restart', backup: 'Back up', stop: 'Stop', start: 'Start', command: 'Run a command' };
function schedForm() {
  const f = S.schf;
  return `<form class="card" id="schform" style="display:grid;gap:14px"><h2 style="margin:0">New schedule</h2>
  <label class="f"><span>Name</span><input id="scn" placeholder="Nightly restart" value="${esc(f.name || '')}"></label>
  <label class="f"><span>When</span><select id="scw">${[['daily', 'Every day'], ['weekly', 'Every week'], ['interval', 'Every few hours'], ['empty', 'When nobody is online']].map(([v, l]) => `<option value="${v}" ${f.when === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  ${f.when === 'weekly' ? `<label class="f"><span>Day</span><select id="scd">${DAYS.map((d, i) => `<option value="${i}" ${+f.day === i ? 'selected' : ''}>${d}</option>`).join('')}</select></label>` : ''}
  ${f.when === 'daily' || f.when === 'weekly' ? `<label class="f"><span>Time</span><input id="sct" type="time" value="${esc(f.time)}"></label>` : ''}
  ${f.when === 'interval' ? `<label class="f"><span>Every how many hours</span><input id="sch" type="number" min="1" max="168" value="${+f.hours}"></label>` : ''}
  ${f.when === 'empty' ? `<label class="f"><span>After how many minutes with nobody online</span><input id="scm" type="number" min="5" value="${+f.minutes}"></label>` : ''}
  <label class="f"><span>Do</span><select id="sca">${Object.entries(ACT).map(([v, l]) => `<option value="${v}" ${f.action === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
  ${f.action === 'command' ? `<label class="f"><span>Command</span><input id="scc" placeholder="say Remember to vote!" value="${esc(f.command || '')}"></label>` : ''}
  ${f.action === 'restart' || f.action === 'stop' ? `<label class="row"><input type="checkbox" id="scwarn" ${f.warn !== false ? 'checked' : ''}> Warn players in chat 5 minutes before</label>` : ''}
  <button class="b p" type="submit">${ic('plus')}Add schedule</button></form>`;
}
function tSched(s) {
  const list = S.detail?.schedules || [];
  return `<div class="two"><div class="card">${list.map(x => `<div class="tr"><div><b>${esc(x.name)}</b><span class="mu sm">${esc(x.text)} · ${ACT[x.action]}${x.action === 'command' ? ': ' + esc(x.command) : ''}${x.lastRun ? ' · last ran ' + ago(x.lastRun) : ''}</span></div><div class="row gap"><button class="b g sm" data-act="schrun" data-v="${x.id}">Run now</button><button class="b g sm ib" data-act="schdel" data-v="${x.id}" aria-label="Delete ${esc(x.name)}">${ic('trash')}</button><input type="checkbox" class="tg" data-sch="${x.id}" ${x.enabled ? 'checked' : ''} aria-label="${esc(x.name)} on"></div></div>`).join('') || '<p class="mu">No schedules yet.</p>'}</div>${schedForm()}</div>`;
}

/* ---- config ---- */
function tConfig(s) {
  const p = S.props, d = S.detail;
  if (!p || !d) return skCards(4);
  const numDiff = /^\d$/.test(p.difficulty || '');
  const diffs = ['peaceful', 'easy', 'normal', 'hard'];
  const tog = (id, label, sub, on) => `<div class="tr"><div><b>${label}</b>${sub ? `<span class="mu sm">${sub}</span>` : ''}</div><input type="checkbox" class="tg" id="${id}" ${on ? 'checked' : ''} aria-label="${label}"></div>`;
  return `<div class="two"><div class="card" style="display:grid;gap:16px"><h2 style="margin:0">Startup</h2>
  <label class="f"><span>Name</span><input id="cname" value="${esc(s.name)}"></label>
  <label class="f"><span>Memory: <b id="raml">${s.ram} GB</b></span><input type="range" id="ram" min="1" max="${Math.max(S.st.maxRam, s.ram)}" value="${s.ram}"><span class="sm">${isFriend() ? `Your server can have up to ${Math.max(S.st.maxRam, s.ram)} GB. The owner can give it more.` : `This machine has ${S.st.maxRam} GB in total.`}</span></label>
  <div class="grid g2"><label class="f"><span>Java</span><select id="java">${[8, 17, 21, 25].map(v => `<option value="${v}" ${s.java === v ? 'selected' : ''}>Java ${v}</option>`).join('')}</select><span class="sm">Picked from the Minecraft version. Missing versions download on start.</span></label>
  <label class="f"><span>Port</span><input id="cport" type="number" value="${s.port}"></label></div>
  <label class="f"><span>JVM flags</span><textarea id="jvm" rows="3">${esc(s.jvmFlags)}</textarea></label>
  ${tog('crash', 'Restart after a crash', 'Up to 3 times in 10 minutes', s.autoRestart)}${tog('boot', 'Start when the machine boots', '', s.startOnBoot)}
  <button class="b p" data-act="savecfg">${ic('check')}Save startup settings</button><p class="note" style="margin:0">Memory, Java and port changes apply on the next start.</p></div>
  <div class="card" style="display:grid;gap:16px"><h2 style="margin:0">server.properties</h2>
  <label class="f"><span>Message of the day</span><input id="motd" value="${esc(p.motd || '')}"></label>
  <div class="grid g2"><label class="f"><span>Max players</span><input id="maxp" type="number" min="1" value="${esc(p['max-players'] || 20)}"></label><label class="f"><span>View distance</span><input id="vd" type="number" min="3" max="32" value="${esc(p['view-distance'] || 10)}"></label></div>
  <label class="f"><span>Difficulty</span><select id="diff">${diffs.map((n, i) => `<option value="${numDiff ? i : n}" ${(numDiff ? +p.difficulty === i : p.difficulty === n) ? 'selected' : ''}>${n[0].toUpperCase() + n.slice(1)}</option>`).join('')}</select></label>
  ${tog('fly', 'Allow flight', 'Keep on for modpacks, or players with jetpacks get kicked', p['allow-flight'] === 'true')}${tog('pvp', 'PvP', '', p.pvp !== 'false')}${tog('onl', 'Online mode', 'Checks that players own Minecraft', p['online-mode'] !== 'false')}
  <button class="b p" data-act="saveprops">${ic('check')}Save properties</button></div></div>
  ${s.pack ? `<div class="card mt"><h2>Modpack</h2><div class="row">${pi(s.pack.name, s.pack.icon)}<div class="grow"><b>${esc(s.pack.name)}</b><br><span class="mu sm">${esc(s.pack.version)} from ${s.pack.platform === 'curseforge' ? 'CurseForge' : 'Modrinth'}</span></div></div>
   <div class="row gap mt" style="margin-top:16px">${S.packVers ? `<select id="pver" style="width:auto;max-width:100%">${S.packVers.map(v => `<option value="${esc(v.id)}">${esc(v.name)}${v.mc?.[0] ? ' · ' + esc(v.mc[0]) : ''}</option>`).join('')}</select><button class="b" data-act="packupdate">${ic('refresh')}Switch to this version</button>` : `<button class="b" data-act="loadvers">Show pack versions</button>`}</div>
   <p class="note">Switching makes a backup, then replaces mods and configs. The world, whitelist and ops stay.</p></div>` : ''}
  <div class="card mt" style="border-color:#4a2020"><h2>Danger zone</h2><div class="row gap">${s.source?.type !== 'zip' ? `<button class="b" data-act="reinstall">${ic('refresh')}Reinstall</button>` : ''}${can('delete', s.id) ? `<button class="b d" data-act="delsrv">${ic('trash')}Delete server</button>` : ''}</div></div>`;
}

/* ================= new server wizard ================= */
const SRC = [['curseforge', 'CurseForge modpack', 'Divine Journey 2, All the Mods, RLCraft and more'], ['modrinth', 'Modrinth modpack', 'Any modpack published on Modrinth'], ['vanilla', 'Vanilla', 'The official Mojang server'], ['paper', 'Paper', 'Fast server with plugin support'], ['fabric', 'Fabric', 'Lightweight mod loader'], ['forge', 'Forge', 'The classic mod loader'], ['neoforge', 'NeoForge', 'Forge successor for newer versions'], ['zip', 'Import a server pack', 'Upload a .zip you already have']];
const isPack = t => t === 'curseforge' || t === 'modrinth';
const newWz = () => ({ step: 1, src: 'curseforge', q: '', hits: null, pack: null, vers: null, ver: '', mcs: null, mc: '', lvs: null, lv: '', name: '', ram: Math.min(8, S.st.maxRam || 8), port: S.st.nextPort, eula: false, auto: true, zip: null, zipMc: '', busy: false, err: '' });
function packHits() {
  const w = S.wz;
  if (w.src === 'curseforge' && !S.st.curseforge) return `<div class="warn">CurseForge needs an API key first. ${S.me.role === 'Owner' ? '<a href="#settings">Add it in Settings</a>.' : 'Ask the panel owner to add it in Settings.'}</div>`;
  if (w.err) return `<p class="err">${esc(w.err)}</p>`;
  if (!w.hits) return skList(5);
  return w.hits.map((x, i) => `<button class="pk ${w.pack?.id === x.id ? 'on' : ''}" data-act="wpack" data-v="${i}">${pi(x.name, x.icon)}<span class="grow"><b>${esc(x.name)}</b><br><span class="mu sm">${esc(x.loaders.map(l => LOADER[l] || l).join(', '))}${x.mc[0] ? ' · Minecraft ' + esc(x.mc[0]) : ''} · ${fmtN(x.downloads)} downloads</span></span>${w.pack?.id === x.id ? `<span style="color:var(--or)">${ic('check')}</span>` : ''}</button>`).join('') || '<p class="mu">No packs match.</p>';
}
function vCreate() {
  if (!can('create')) return '<div class="empty"><h2>You already have a server</h2><p>Each account can have one. Delete it under Config to make a new one.</p></div>';
  const w = S.wz ||= newWz();
  const st = ['Source', 'Pack or version', 'Settings', 'Install'];
  let body = '';
  if (w.step === 1) body = `<div class="grid g3">${SRC.map(([k, l, d]) => `<button class="src ${w.src === k ? 'on' : ''}" data-act="wsrc" data-v="${k}">${pi(l)}<b>${l}</b><span class="mu sm">${d}</span></button>`).join('')}</div>`;
  if (w.step === 2) {
    if (isPack(w.src)) {
      const v = w.vers?.find(x => String(x.id) === String(w.ver));
      body = `<div class="card" style="display:grid;gap:14px"><form class="fbar" id="wqf"><div class="q">${ic('search')}<input id="wq" placeholder="Search ${w.src === 'curseforge' ? 'CurseForge' : 'Modrinth'} modpacks" value="${esc(w.q)}" aria-label="Search modpacks"></div><button class="b" type="submit">Search</button></form><div class="wl" id="wpl">${packHits()}</div>
      ${w.pack ? (w.vers ? `<label class="f"><span>Pack version</span><select id="wver">${w.vers.map(x => `<option value="${esc(x.id)}" ${String(x.id) === String(w.ver) ? 'selected' : ''}>${esc(x.name)}${x.mc?.[0] ? ' · Minecraft ' + esc(x.mc[0]) : ''}${x.serverPack ? ' · has server pack' : ''}${x.blocked ? ' · download blocked' : ''}</option>`).join('')}</select></label>${v?.blocked ? '<div class="warn">This version cannot be downloaded by other apps. Pick another, or download its server pack from CurseForge and use Import.</div>' : ''}` : spinner('Loading versions…')) : ''}
      ${w.src === 'curseforge' ? '<p class="note">The official server pack is used when the author provides one. Mods whose authors block other apps are listed after install with download links.</p>' : '<p class="note">Files marked as client-only in the pack are skipped automatically.</p>'}</div>`;
    } else if (w.src === 'zip') {
      body = `<div class="card" style="display:grid;gap:14px"><label class="f"><span>Server pack (.zip)</span><input type="file" id="wzip" accept=".zip"></label>${w.zip ? `<p class="sm">${esc(w.zip.name)} · ${fmtB(w.zip.size)}</p>` : ''}<label class="f"><span>Minecraft version (optional)</span><input id="wzmc" placeholder="1.12.2" value="${esc(w.zipMc)}"><span class="sm">Used to pick Java. Leave empty to guess from the jar names.</span></label></div>`;
    } else {
      body = `<div class="card grid g2">${w.mcs ? `<label class="f"><span>Minecraft version</span><select id="wmc">${w.mcs.map(v => `<option ${w.mc === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>` : spinner()}
      ${['fabric', 'forge', 'neoforge'].includes(w.src) ? (w.lvs ? `<label class="f"><span>${LOADER[w.src]} version</span><select id="wlv">${w.lvs.map(v => `<option ${w.lv === v ? 'selected' : ''}>${esc(v)}</option>`).join('') || '<option value="">None for this version</option>'}</select></label>` : spinner()) : ''}</div>`;
    }
  }
  if (w.step === 3) body = `<div class="card" style="display:grid;gap:16px"><label class="f"><span>Server name</span><input id="wn" value="${esc(w.name)}"></label>
   <label class="f"><span>Memory: <b id="wrl">${w.ram} GB</b></span><input type="range" id="wr" min="1" max="${S.st.maxRam}" value="${w.ram}"><span class="sm">Big modpacks like Divine Journey 2 want 8 to 10 GB. ${isFriend() ? `Your server can have up to ${S.st.maxRam} GB. The owner can give it more.` : `This machine has ${S.st.maxRam} GB.`}</span></label>
   <label class="f"><span>Port</span><input id="wp" type="number" value="${w.port}"><span class="sm">Each server needs its own port. The install script opened 25565 to 25600 in the firewall.</span></label>
   <div class="tr"><div><b>Start the server when the install finishes</b></div><input type="checkbox" class="tg" id="wauto" ${w.auto ? 'checked' : ''} aria-label="Start when install finishes"></div>
   <label class="row" style="flex-wrap:nowrap"><input type="checkbox" id="we" ${w.eula ? 'checked' : ''}><span>I accept the <a href="https://aka.ms/MinecraftEULA" target="_blank" rel="noopener">Minecraft EULA</a></span></label></div>`;
  if (w.step === 4) {
    const v = w.vers?.find(x => String(x.id) === String(w.ver));
    body = `<div class="card" style="display:grid;gap:16px"><div class="sum">${[['Name', w.name], ['Source', SRC.find(x => x[0] === w.src)[1]], ...(isPack(w.src) ? [['Pack', w.pack?.name], ['Version', v?.name]] : w.src === 'zip' ? [['File', w.zip?.name]] : [['Minecraft', w.mc], ['Loader', w.lv || LOADER[w.src]]]), ['Memory', w.ram + ' GB'], ['Port', w.port]].map(([k, val]) => `<div><span>${k}</span><b>${esc(val || '—')}</b></div>`).join('')}</div>
    <div id="wrun">${w.busy ? `<div class="row"><span class="spin"></span><span id="wup">${esc(w.busy)}</span></div>` : `<button class="b p" data-act="wgo" style="width:100%">${ic('download')}Create and install</button>`}</div></div>`;
  }
  const ok = w.step === 1 || (w.step === 2 && (isPack(w.src) ? w.pack && w.ver && !w.vers?.find(x => String(x.id) === String(w.ver))?.blocked : w.src === 'zip' ? w.zip : w.mc && (!['fabric', 'forge', 'neoforge'].includes(w.src) || w.lv))) || (w.step === 3 && w.eula && w.name.trim());
  return `<div class="ph"><div><h1>New server</h1><p class="mu">Install a modpack from Modrinth or CurseForge, or start from a plain loader.</p></div></div>
  <div class="steps">${st.map((x, i) => `<div class="${i + 1 === w.step ? 'on' : i + 1 < w.step ? 'done' : ''}"><span class="sm">Step ${i + 1}</span><b>${x}</b></div>`).join('')}</div>
  ${body}${w.step < 4 ? `<div class="wnav"><button class="b" data-act="wback" ${w.step === 1 ? 'disabled' : ''}>${ic('back')}Back</button><button class="b p" data-act="wnext" ${ok ? '' : 'disabled'}>Continue</button></div>` : w.busy ? '' : `<div class="wnav"><button class="b" data-act="wback">${ic('back')}Back</button></div>`}`;
}
async function wzLoad() {
  const w = S.wz;
  if (!w || w.step !== 2) return;
  if (isPack(w.src)) {
    if (!w.hits && !w.err && (w.src !== 'curseforge' || S.st.curseforge)) {
      try { w.hits = (await GET(`/api/browse?platform=${w.src}&kind=modpack&q=${enc(w.q)}`)).hits; } catch (e) { w.err = e.message; }
      render();
    }
    if (w.pack && !w.vers) {
      try {
        w.vers = await GET(`/api/browse/versions?platform=${w.src}&id=${enc(w.pack.id)}`);
        const pick = w.vers.find(v => v.serverPack && !v.blocked) || w.vers.find(v => !v.blocked) || w.vers[0];
        w.ver = pick ? String(pick.id) : '';
      } catch (e) { w.err = e.message; w.vers = []; }
      render();
    }
  } else if (w.src !== 'zip') {
    if (!w.mcs) { w.mcs = await attempt(() => GET(`/api/meta/mc?type=${w.src}`)) || []; w.mc = w.mc && w.mcs.includes(w.mc) ? w.mc : w.mcs[0] || ''; render(); }
    if (['fabric', 'forge', 'neoforge'].includes(w.src) && !w.lvs && w.mc) { w.lvs = await attempt(() => GET(`/api/meta/loader?type=${w.src}&mc=${enc(w.mc)}`)) || []; w.lv = w.lvs[0] || ''; render(); }
  }
}
async function wzGo() {
  const w = S.wz;
  const source = { type: w.src };
  if (isPack(w.src)) Object.assign(source, { projectId: w.pack.id, [w.src === 'curseforge' ? 'fileId' : 'versionId']: w.ver });
  else if (w.src === 'zip') source.mc = w.zipMc;
  else Object.assign(source, { mc: w.mc, loaderVersion: w.lv });
  w.busy = 'Creating the server…'; render();
  try {
    const r = await POST('/api/servers', { name: w.name, source, ram: w.ram, port: w.port, eula: w.eula, autostart: w.auto });
    if (r.needsUpload) await upload(`/api/servers/${r.id}/import?autostart=${w.auto ? 1 : 0}`, w.zip, pct => { const el = $('#wup'); if (el) el.textContent = `Uploading ${pct}%`; });
    S.wz = null;
    await refreshServers();
    location.hash = `#s/${r.id}/console`;
  } catch (e) { w.busy = false; toast(e.message, true); render(); }
}
function upload(url, file, onPct) {
  return new Promise((res, rej) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('X-Zentrix', '1');
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = e => e.lengthComputable && onPct?.(Math.round(e.loaded / e.total * 100));
    x.onload = () => x.status < 300 ? res() : rej(new Error(JSON.parse(x.responseText || '{}').error || 'Upload failed'));
    x.onerror = () => rej(new Error('Upload failed'));
    x.send(file);
  });
}

/* ================= browse ================= */
function vBrowse() {
  const b = S.br, t = byId(b.target);
  const seg = (k, opts) => `<div class="seg" role="group">${opts.map(([v, l]) => `<button data-act="br" data-k="${k}" data-v="${v}" class="${b[k] === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  const cfMissing = b.platform === 'curseforge' && !S.st.curseforge;
  const mods = S.servers.filter(s => can('mods', s.id) && s.loader?.type !== 'vanilla' && s.installed);
  return `<div class="ph"><div><h1>Mods &amp; modpacks</h1><p class="mu">Search Modrinth and CurseForge and install straight to a server.</p></div></div>
  <form class="fbar" id="brf"><div class="q">${ic('search')}<input id="q" placeholder="Search by name" value="${esc(b.q)}" aria-label="Search"></div><button class="b" type="submit">Search</button></form>
  <div class="fbar" style="margin-top:12px">${seg('platform', [['modrinth', 'Modrinth'], ['curseforge', 'CurseForge']])}${seg('kind', [['modpack', 'Modpacks'], ['mod', 'Mods'], ['plugin', 'Plugins']])}
  ${b.kind !== 'modpack' ? `<select id="brt" aria-label="Install to server"><option value="">Any server</option>${mods.map(s => `<option value="${s.id}" ${b.target === s.id ? 'selected' : ''}>For ${esc(s.name)}</option>`).join('')}</select>` : ''}
  ${t ? `<span class="chip o">${esc(t.mc)} · ${esc(LOADER[t.loader.type])}</span>` : `<select id="brmc" aria-label="Minecraft version"><option value="">Any version</option>${(S.mcAll || []).slice(0, 40).map(v => `<option ${b.mc === v ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>${b.kind === 'mod' ? `<select id="brl" aria-label="Loader"><option value="">Any loader</option>${['fabric', 'forge', 'neoforge', 'quilt'].map(l => `<option value="${l}" ${b.loader === l ? 'selected' : ''}>${LOADER[l]}</option>`).join('')}</select>` : ''}`}</div>
  <div style="margin-top:18px">${cfMissing ? `<div class="warn">CurseForge needs an API key. ${S.me.role === 'Owner' ? '<a href="#settings">Add it in Settings</a>, it is free.' : 'Ask the panel owner to add it.'}</div>` : b.err ? `<p class="err">${esc(b.err)}</p>` : !b.hits ? skCards(6) : `<p class="note">${fmtN(b.total)} results</p><div class="grid g3" id="res">${b.hits.map((x, i) => `<article class="card it"><div class="row">${pi(x.name, x.icon)}<div class="grow"><h3>${esc(x.name)}</h3><div class="tags" style="margin-top:6px">${PLAT[x.platform]}${x.clientOnly ? '<span class="chip w">Client only</span>' : ''}${x.blocked ? '<span class="chip w">Manual download</span>' : ''}</div></div></div>
   <p class="mu">${esc(x.summary)}</p><div class="tags">${x.categories.map(c => `<span class="chip">${esc(c)}</span>`).join('')}</div>
   <div class="go"><span class="mu sm">${fmtN(x.downloads)} downloads${x.mc[0] ? ' · ' + esc(x.mc.slice(0, 2).join(', ')) : ''}</span><span class="row gap"><a class="b g sm ib" href="${esc(x.url)}" target="_blank" rel="noopener" aria-label="Open ${esc(x.name)} page">${ic('up')}</a>${b.kind === 'modpack' ? (can('create') ? `<button class="b sm p" data-act="newpack" data-v="${i}">${ic('plus')}Create server</button>` : '') : `<button class="b sm p" data-act="install" data-v="${i}">${ic('download')}Install</button>`}</span></div></article>`).join('') || '<p class="mu">Nothing matches.</p>'}</div>${b.hits.length < b.total ? `<div class="more"><button class="b" data-act="brmore">Load more</button></div>` : ''}`}</div>`;
}
async function brSearch(more) {
  const b = S.br, t = byId(b.target);
  if (b.platform === 'curseforge' && !S.st.curseforge) return render();
  if (!more) { b.hits = null; b.offset = 0; } else b.offset += 20;
  b.err = '';
  render();
  const mc = t ? t.mc : b.mc, loader = t ? t.loader.type : b.kind === 'mod' ? b.loader : '';
  try {
    const r = await GET(`/api/browse?platform=${b.platform}&kind=${b.kind}&q=${enc(b.q)}&mc=${enc(mc)}&loader=${enc(b.kind === 'modpack' ? '' : loader)}&offset=${b.offset}`);
    b.hits = more ? [...(b.hits || []), ...r.hits] : r.hits;
    b.total = r.total;
  } catch (e) { b.err = e.message; }
  render();
}
async function installModal(i) {
  const x = S.br.hits[i];
  const targets = S.servers.filter(s => can('mods', s.id) && s.installed && s.loader?.type !== 'vanilla');
  if (!targets.length) return toast('No server can take mods. Create a Fabric, Forge, NeoForge or Paper server first.', true);
  const tid = S.br.target || targets[0].id;
  modal(`Install ${x.name}`, `${x.clientOnly ? '<div class="warn">This mod only runs on players’ computers. On a server it does nothing or can stop it from starting.</div>' : ''}
   <label class="f"><span>Server</span><select id="tsrv">${targets.map(s => `<option value="${s.id}" ${s.id === tid ? 'selected' : ''}>${esc(s.name)} · ${esc(LOADER[s.loader.type])} ${esc(s.mc)}</option>`).join('')}</select></label>
   <label class="f"><span>Version</span><select id="tver"><option value="">Loading…</option></select></label>
   <p class="mu sm">Required dependencies are installed too. Restart the server to load new mods.</p>
   <div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="doinst" data-v="${i}" id="tgo">${ic('download')}Install</button></div>`);
  loadVers(x);
}
async function loadVers(x) {
  const s = byId($('#tsrv').value), sel = $('#tver');
  sel.innerHTML = '<option value="">Loading…</option>';
  try {
    const list = await GET(`/api/browse/versions?platform=${x.platform}&id=${enc(x.id)}&mc=${enc(s.mc)}&loader=${enc(s.loader.type)}`);
    sel.innerHTML = list.length ? list.map(v => `<option value="${esc(v.id)}">${esc(v.name)}${v.blocked ? ' (manual download)' : ''}</option>`).join('') : `<option value="">No version for ${esc(s.mc)} ${esc(LOADER[s.loader.type])}</option>`;
    $('#tgo').disabled = !list.length;
  } catch (e) { sel.innerHTML = `<option value="">${esc(e.message)}</option>`; }
}

/* ================= users, node, settings, account ================= */
function vUsers() {
  const U = S.users;
  if (!U) return skPage(skList(5));
  const names = u => S.servers.filter(s => s.ownerId === u.id || (u.servers || []).includes(s.id)).map(s => `<span class="chip">${esc(s.name)}</span>`).join(' ') || '<span class="mu sm">None</span>';
  return `<div class="ph"><div><h1>Friends &amp; users</h1><p class="mu">Give friends their own login and choose what they can do on each server.</p></div><button class="b p" data-act="invite">${ic('plus')}Invite a friend</button></div>
  ${U.emails?.length ? `<h2 class="sec">New email addresses to confirm</h2><div class="card" style="margin-bottom:24px"><p class="mu sm">Ask your friend if this is really their address. Someone who stole their password could have entered it.</p>${U.emails.map(a => `<div class="tr"><div><b>${esc(a.username)}</b><span class="mu sm">${esc(a.email)} · ${ago(a.at)} · from ${esc(a.ip)}</span></div><div class="row gap"><button class="b p sm" data-act="emok" data-v="${esc(a.id)}" data-e="${esc(a.email)}">Confirm</button><button class="b g sm" data-act="emno" data-v="${esc(a.id)}">Decline</button></div></div>`).join('')}</div>` : ''}
  ${U.requests.length ? `<h2 class="sec">Waiting for your approval</h2><div class="card" style="margin-bottom:24px">${U.requests.map(r => `<div class="tr"><div><b>${esc(r.username)}</b>${r.taken ? ' <span class="chip">Name taken</span>' : ''}<span class="mu sm">${r.email ? esc(r.email) + (r.emailVerified ? ' (confirmed)' : '') + ' · ' : ''}${r.note ? esc(r.note) + ' · ' : ''}asked ${ago(r.createdAt)}</span></div><div class="row gap"><button class="b p sm" data-act="rqok" data-v="${esc(r.id)}">Approve</button><button class="b g sm" data-act="rqno" data-v="${esc(r.id)}">Decline</button></div></div>`).join('')}</div>` : ''}
  <div class="two"><div><div class="card" style="padding:6px 8px"><div class="scroll"><table class="tbl"><thead><tr><th>User</th><th>Role</th><th class="hide-s">Servers</th><th></th></tr></thead><tbody>
  ${U.users.map(u => `<tr><td><div class="nm">${face(u.username, 34)}<div><b>${esc(u.username)}</b><br><span class="mu sm">${u.email ? esc(u.email) + ' · ' : ''}${u.lastSeen ? 'Seen ' + ago(u.lastSeen) : 'Never signed in'}${u.totp ? ' · 2FA on' : ''}${u.banned ? ' · <b style="color:var(--bad)">Banned</b>' : ''}</span></div></div></td><td>${u.role === 'Owner' ? '<span class="chip o">Owner</span>' : `<select data-role="${u.id}" style="width:auto" aria-label="Role for ${esc(u.username)}">${['Admin', 'Moderator', 'Player'].map(r => `<option ${r === u.role ? 'selected' : ''}>${r}</option>`).join('')}</select>`}</td><td class="hide-s">${['Owner', 'Admin'].includes(u.role) ? '<span class="mu sm">All servers</span>' : names(u)}</td><td class="act">${u.role === 'Owner' ? '' : `${u.role === 'Admin' ? '' : `<button class="b g sm" data-act="uaccess" data-v="${u.id}">Servers</button>`}<button class="b g sm" data-act="emset" data-v="${u.id}">Email</button>${banButton(u)}<button class="b g sm ib" data-act="urm" data-v="${u.id}" aria-label="Remove ${esc(u.username)}">${ic('trash')}</button>`}</td></tr>`).join('')}
  </tbody></table></div></div>
  ${U.invites.length ? `<h2 class="sec">Open invites</h2><div class="card">${U.invites.map(i => `<div class="tr"><div><b>${esc(i.name || 'Invite')}</b><span class="mu sm">${i.role} · expires ${new Date(i.expires).toLocaleString()}</span></div><div class="row gap"><button class="b sm" data-act="copy" data-v="${esc(location.origin + '/invite/' + i.token)}">${ic('copy')}Copy link</button><button class="b g sm ib" data-act="invdel" data-v="${esc(i.token)}" aria-label="Cancel invite">${ic('x')}</button></div></div>`).join('')}</div>` : ''}</div>
  <div class="card"><h2>What roles can do</h2>${[['Owner', 'Everything, including users, settings and deleting servers'], ['Admin', 'Sees and manages every server, including the ones friends made. Cannot delete servers of others or manage users. Only pick people you trust.'], ['Moderator', 'On servers you share with them: console, players, start, stop and restart'], ['Player', 'On servers you share with them: start the server and see its status'], ['Everyone', 'Can make one server of their own and do everything on it. Only they, you and admins can see it.']].map(([r, d]) => `<div class="tr"><div><b>${r}</b><span class="mu sm">${d}</span></div></div>`).join('')}</div></div>`;
}
const place = c => { if (c === 'home') return 'Home network'; if (!c) return 'Unknown'; try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c); } catch { return c; } };
const stay = ms => ms ? dur(ms) === '0m' ? 'under 1m' : dur(ms) : '0m';
function vInsights() {
  const i = S.ins;
  if (!i || !S.users) return skPage(skCards(2) + skList(5));
  const week = i.days.slice(0, 7), sum = (k, l = week) => l.reduce((a, d) => a + d[k], 0);
  const reqs = sum('req'), avg = reqs ? week.reduce((a, d) => a + d.avg * d.req, 0) / reqs : 0, max = Math.max(1, ...i.days.map(d => d.visits));
  const tile = (k, v, sub) => `<div class="stat"><div class="k"><span>${k}</span></div><div class="v">${v}</div><span class="mu sm">${sub}</span></div>`;
  const user = id => S.users.users.find(u => u.id === id);
  const servers = u => ['Owner', 'Admin'].includes(u.role) ? 'All servers' : S.servers.filter(s => s.ownerId === u.id || (u.servers || []).includes(s.id)).map(s => esc(s.name)).join(', ') || 'None';
  return `<div class="ph"><div><h1>Insights</h1><p class="mu">Who uses your panel and how well it runs. Only you can see this, and it is kept for 90 days.</p></div></div>
  <div class="grid g3" style="grid-template-columns:repeat(auto-fit,minmax(190px,1fr))">${[
    tile('Visits', sum('visits'), 'Last 7 days'),
    tile('Average stay', stay(sum('visits') ? sum('ms') / sum('visits') : 0), 'Time with the page in view'),
    tile('Answers in', reqs ? Math.round(avg) + ' ms' : '—', `${sum('slow')} took over a second`),
    tile('Errors', sum('err'), `In ${reqs.toLocaleString()} requests`),
    tile('Wrong passwords', sum('badLogins'), 'Last 7 days')].join('')}</div>
  <h2 class="sec">Accounts, last 30 days</h2><div class="card" style="padding:6px 8px"><div class="scroll"><table class="tbl"><thead><tr><th>Account</th><th>Last from</th><th>Visits</th><th>Time</th><th class="hide-s">Servers</th><th></th></tr></thead><tbody>
  ${i.people.map(p => { const u = user(p.id); return u ? `<tr><td><div class="nm">${face(u.username, 34)}<div><b>${esc(u.username)}</b> ${u.banned ? '<span class="chip" style="color:var(--bad)">Banned</span>' : ''}<br><span class="mu sm">${u.role} · ${p.last ? ago(p.last) : 'not seen yet'}</span></div></div></td><td>${p.last ? `${esc(place(p.country))}<br><span class="mu sm">${esc(p.ip)}</span>` : '—'}</td><td>${p.visits}</td><td>${stay(p.ms)}</td><td class="hide-s mu sm">${servers(u)}</td><td class="act">${banButton(u)}</td></tr>` : ''; }).join('')}</tbody></table></div></div>
  <h2 class="sec">Last 14 days</h2><div class="card" style="padding:6px 8px"><div class="scroll"><table class="tbl"><thead><tr><th>Day</th><th>Visits</th><th>People</th><th>Time</th><th class="hide-s">Answers in</th><th class="hide-s">Errors</th></tr></thead><tbody>
  ${i.days.map(d => `<tr><td>${new Date(d.day + 'T12:00').toLocaleDateString('en', { weekday: 'short', day: 'numeric', month: 'short' })}</td><td><div class="row gap" style="flex-wrap:nowrap"><span style="min-width:24px">${d.visits}</span><span style="display:block;height:8px;border-radius:4px;background:var(--or);width:${Math.round(d.visits / max * 120)}px"></span></div></td><td>${d.people}</td><td>${stay(d.ms)}</td><td class="hide-s">${d.req ? Math.round(d.avg) + ' ms' : '—'}</td><td class="hide-s">${d.err}</td></tr>`).join('')}</tbody></table></div></div>
  <h2 class="sec">Latest visits</h2><div class="card" style="padding:6px 8px"><div class="scroll"><table class="tbl"><thead><tr><th>Account</th><th>When</th><th>Stayed</th><th>From</th><th class="hide-s">Device</th></tr></thead><tbody>
  ${i.recent.map(v => `<tr><td><b>${esc(v.username)}</b></td><td>${v.now ? '<span class="pill on">Here now</span>' : ago(v.start)}</td><td>${stay(v.ms)}</td><td>${esc(place(v.country))}<br><span class="mu sm">${esc(v.ip)}</span></td><td class="hide-s mu">${esc(v.device)}</td></tr>`).join('') || '<tr><td colspan="5" class="mu">No visits yet.</td></tr>'}</tbody></table></div></div>
  <p class="mu sm mt">The country is a good guess from the address, and a VPN hides it. Data: <a href="https://db-ip.com" target="_blank" rel="noopener">IP Geolocation by DB-IP</a>${i.countries ? '' : ' (still loading)'}.</p>`;
}
const banButton = u => u.role === 'Owner' ? '' : `<button class="b g sm" data-act="${u.banned ? 'unban' : 'ban'}" data-v="${esc(u.id)}">${u.banned ? 'Unban' : 'Ban'}</button>`;
function vNode() {
  const n = S.nodeInfo;
  if (!n) return skPage(skCards(2) + skList(3));
  return `<div class="ph"><div><h1>${esc(n.hostname)}</h1><p class="mu">The machine your servers run on.</p></div><span class="pill on">Online · up ${dur(n.uptime * 1000)}</span></div>
  <div class="two"><div class="card"><h2>Usage</h2><div class="grid">${hostMeters()}</div>
   <div class="sum mt">${[['System', n.os], ['Kernel', n.kernel], ['CPU', `${n.cpu.model} · ${n.cpu.threads} threads`], ['Addresses', n.ips.join(', ') || '—'], ['Panel', 'Version ' + n.version], ['Node.js', n.node], ...(n.backupDisk ? [['Backups', n.backupDisk.missing ? 'The drive is not connected' : `${n.backupDisk.dir} (${fmtB(n.backupDisk.used)} of ${fmtB(n.backupDisk.total)} used)`]] : []), ['Mod protection', n.isolated ? 'On: each server has its own Linux account' : 'Off: run the installer again to turn it on']].map(([k, v]) => `<div><span>${k}</span><b>${esc(v)}</b></div>`).join('')}</div></div>
  <div class="card"><h2>Java</h2>${n.java.map(j => `<div class="tr"><div><b>Java ${j.major}</b><span class="mu sm">${esc(j.version)} · used by ${esc(n.servers.filter(s => s.java === j.major).map(s => s.name).join(', ') || 'nothing')}</span></div><span class="chip mr">Installed</span></div>`).join('') || '<p class="mu">None yet.</p>'}<p class="note">Eclipse Temurin downloads by itself when a server needs a version.</p></div></div>
  <h2 class="sec">Servers on this machine</h2><div class="card" style="padding:6px 8px"><div class="scroll"><table class="tbl"><thead><tr><th>Server</th><th>Port</th><th>Java</th><th>Disk</th></tr></thead><tbody>${n.servers.map(s => `<tr><td>${esc(s.name)}</td><td><code>${s.port}</code></td><td>${s.java}</td><td class="mu">${fmtB(s.disk)}</td></tr>`).join('') || '<tr><td colspan="4" class="mu">No servers yet.</td></tr>'}</tbody></table></div></div>
  <h2 class="sec">How friends reach your servers</h2>
  <div class="grid g3">
   <div class="opt"><b>Port forwarding</b><p class="mu sm">In your router, forward TCP ports 25565 to 25600 to ${esc(n.ips[0] || 'this machine')}. Then set your public address in Settings so the panel shows friends the right one.</p></div>
   <div class="opt"><b>playit.gg tunnel</b><p class="mu sm">No router access needed. Install the playit agent on this machine and add a Minecraft Java tunnel to port 25565. <a href="https://playit.gg" target="_blank" rel="noopener">playit.gg</a></p></div>
   <div class="opt"><b>Tailscale</b><p class="mu sm">A private network for just your group. Install Tailscale here and on each friend’s computer. <a href="https://tailscale.com" target="_blank" rel="noopener">tailscale.com</a></p></div>
  </div>`;
}
function vSettings() {
  const c = S.settings;
  if (!c) return skPage(skCards(4));
  const cmd = 'curl -fsSL https://raw.githubusercontent.com/kappader4/zentrixhosting/main/install.sh | sudo bash';
  return `<div class="ph"><div><h1>Settings</h1><p class="mu">Panel, mod sources, notifications and security.</p></div></div>
  <div class="grid g2">
  <div class="card" style="display:grid;gap:14px"><h2 style="margin:0">Mod sources</h2>
   <div class="tr"><div><b>Modrinth</b><span class="mu sm">Works without a key</span></div><span class="chip mr">Ready</span></div>
   <label class="f"><span>CurseForge API key ${c.hasCurseforgeKey ? '<span class="chip mr">Saved</span>' : ''}</span><input id="cfk" type="password" placeholder="${c.hasCurseforgeKey ? 'Paste a new key to replace it' : 'Paste your key'}" autocomplete="off"><span class="sm">CurseForge needs a free key. Make one at <a href="https://console.curseforge.com" target="_blank" rel="noopener">console.curseforge.com</a>. It stays on this machine.</span></label>
   <div class="row gap"><button class="b p" data-act="savekey">Save key</button>${c.hasCurseforgeKey ? '<button class="b" data-act="testkey">Test key</button>' : ''}</div></div>
  <div class="card" style="display:grid;gap:14px"><h2 style="margin:0">General</h2>
   <label class="f"><span>Panel name</span><input id="pn" value="${esc(c.panelName)}"></label>
   <label class="f"><span>Address friends use</span><input id="pa" value="${esc(c.publicAddress)}" placeholder="${esc(S.st.address)}"><span class="sm">Leave empty to use your public IP, which the panel looks up by itself. Or enter a domain. This only changes what is shown.</span></label>
   <label class="f"><span>Memory for each friend's own server (GB)</span><input id="fram" type="number" min="1" max="${S.st.maxRam}" value="${c.friendRam}"><span class="sm">Friends can make one server each, with up to this much. You can give a single server more under its Config.</span></label>
   <button class="b p" data-act="savegen">Save</button></div>
  <div class="card" style="display:grid;gap:14px"><h2 style="margin:0">Discord notifications</h2>
   <label class="f"><span>Webhook link</span><input id="dw" value="${esc(c.discordWebhook)}" placeholder="https://discord.com/api/webhooks/…"><span class="sm">In Discord: channel settings, Integrations, Webhooks, New webhook, Copy link.</span></label>
   <div class="tr"><div><b>Server crashed</b></div><input type="checkbox" class="tg" id="n1" ${c.notify?.crash ? 'checked' : ''} aria-label="Crash notices"></div>
   <div class="tr"><div><b>Backup finished</b></div><input type="checkbox" class="tg" id="n2" ${c.notify?.backup ? 'checked' : ''} aria-label="Backup notices"></div>
   <div class="tr"><div><b>Player joined</b></div><input type="checkbox" class="tg" id="n3" ${c.notify?.join ? 'checked' : ''} aria-label="Join notices"></div>
   <button class="b p" data-act="savedc">Save</button></div>
  <div class="card" style="display:grid;gap:14px"><h2 style="margin:0">Security</h2>
   <div class="tr"><div><b>Lock after 5 wrong passwords</b><span class="mu sm">For 15 minutes</span></div><input type="checkbox" class="tg" id="lock" ${c.lockAfterFailures ? 'checked' : ''} aria-label="Lock after wrong passwords"></div>
   <div class="tr"><div><b>Register page</b><span class="mu sm">People can ask for an account. They get in only after you approve them.</span></div><input type="checkbox" class="tg" id="regon" ${c.registration ? 'checked' : ''} aria-label="Register page"></div>
   <label class="f"><span>Stay signed in for</span><select id="sdays">${[1, 7, 30, 90].map(d => `<option value="${d}" ${+c.sessionDays === d ? 'selected' : ''}>${d} day${d > 1 ? 's' : ''}</option>`).join('')}</select></label>
   <p class="mu sm">Turn on two-factor sign-in for your own account under <a href="#account">My account</a>.</p>
   <button class="b p" data-act="savesec">Save</button></div></div>
  <div class="card mt" style="display:grid;gap:14px"><div class="tr"><div><h2 style="margin:0">Email codes at sign-in</h2><span class="mu sm">Everyone gets a code by email each time they sign in.</span></div>${c.mailOn ? '<span class="chip mr">On</span>' : '<span class="chip">Off</span>'}</div>
   ${c.mail && !c.mailOn ? '<div class="warn sm">Paused by the file no-email-codes on the server. Delete that file to turn the codes back on.</div>' : ''}
   <p class="mu sm">The panel needs a mail account to send from. For Gmail and iCloud, make an app password in your account’s security settings and use that, not your normal password.</p>
   <div class="row gap"><button class="b g sm" data-act="mailprov" data-v="gmail">Gmail</button><button class="b g sm" data-act="mailprov" data-v="icloud">iCloud</button><button class="b g sm" data-act="mailprov" data-v="other">Other</button></div>
   <div class="grid g2"><label class="f"><span>Mail server</span><input id="mh" value="${esc(c.mail?.host || '')}" placeholder="smtp.gmail.com"></label>
   <label class="f"><span>Port</span><input id="mp" inputmode="numeric" value="${esc(c.mail?.port || 465)}"></label>
   <label class="f"><span>Mail account</span><input id="mu" value="${esc(c.mail?.user || '')}" placeholder="you@gmail.com" autocomplete="off"></label>
   <label class="f"><span>App password</span><input id="mw" type="password" autocomplete="off" placeholder="${c.mail ? 'Leave empty to keep the saved one' : ''}"></label>
   <label class="f"><span>Send from (optional)</span><input id="mf" value="${esc(c.mail?.from || '')}" placeholder="Same as the mail account"></label>
   <label class="f"><span>Your own email, for the test code</span><input id="me" type="email" value="${esc(S.me.email)}"></label>
   <label class="f"><span>Your panel password</span><input id="mo" type="password" autocomplete="current-password"></label></div>
   <div class="row gap"><button class="b p" data-act="mailsend">${c.mail ? 'Save and send a test code' : 'Send a test code'}</button>${c.mail ? '<button class="b g" data-act="mailoff">Turn off</button>' : ''}</div></div>
  <div class="card mt"><h2>Install or update on Ubuntu</h2><p class="mu" style="margin-bottom:12px">Running this again updates the panel and keeps your servers and settings.</p><div class="code"><pre>${cmd}</pre><button class="b sm" data-act="copy" data-v="${cmd}">${ic('copy')}Copy</button></div></div>`;
}
function vAccount() {
  const me = S.me;
  return `<div class="ph"><div class="row">${face(me.username, 48)}<div><h1>${esc(me.username)}</h1><p class="mu">${me.role}</p></div></div></div>
  <div class="grid g2"><form class="card" id="pwform" style="display:grid;gap:14px"><h2 style="margin:0">Change password</h2>
   <label class="f"><span>Current password</span><input id="pw0" type="password" autocomplete="current-password"></label>
   <label class="f"><span>New password</span><input id="pw1" type="password" autocomplete="new-password" minlength="10"><span class="sm">At least 10 characters. Your other devices are signed out.</span></label>
   <button class="b p" type="submit">Change password</button></form>
  <form class="card" id="emform" style="display:grid;gap:14px"><h2 style="margin:0">Email</h2>
   <label class="f"><span>Email address ${me.emailVerified ? '<span class="chip mr">Confirmed</span>' : ''}</span><input id="em" type="email" autocomplete="email" value="${esc(me.email)}"></label>
   <label class="f"><span>Your password</span><input id="emp" type="password" autocomplete="current-password"></label>
   <button class="b p" type="submit">Change email</button></form>
  <div class="card" style="display:grid;gap:14px"><h2 style="margin:0">Two-factor sign-in <span class="mu sm">optional</span></h2>
   ${me.totp ? `<p class="mu">On. You enter a code from your authenticator app when you sign in.</p><label class="f"><span>Code from your app, to turn it off</span><input id="tf" inputmode="numeric" autocomplete="one-time-code"></label><button class="b d" data-act="2faoff">Turn off</button>`
    : S.totp ? `<p class="mu">In your authenticator app (Google Authenticator, Aegis, 1Password…), add an account by entering this key:</p><div class="code"><pre>${esc(S.totp.secret.replace(/(.{4})/g, '$1 ').trim())}</pre><button class="b sm" data-act="copy" data-v="${esc(S.totp.secret)}">${ic('copy')}Copy</button></div><label class="f"><span>Then type the 6-digit code it shows</span><input id="tf" inputmode="numeric" autocomplete="one-time-code"></label><button class="b p" data-act="2faon">Turn on</button>`
    : `<p class="mu">Also ask for a code from an authenticator app on your phone each time you sign in.</p><button class="b p" data-act="2fastart">Set up</button>`}</div></div>`;
}

/* ================= router ================= */
const VIEWS = { dashboard: vDash, servers: vServers, s: vServer, create: vCreate, browse: vBrowse, users: vUsers, node: vNode, insights: vInsights, settings: vSettings, account: vAccount };
function route() { const [page, ...rest] = (location.hash.slice(1) || 'dashboard').split('/'); return { page: VIEWS[page] ? page : 'dashboard', rest }; }
function render() {
  const { page } = route();
  const m = $('#main'), y = m.scrollTop, act = document.activeElement, fid = act?.id, sel = [act?.selectionStart, act?.selectionEnd];
  const cmd = $('#cmd')?.value, ed = $('#ed')?.value;
  m.innerHTML = `<div class="in">${VIEWS[page]()}</div>`;
  side(page);
  if (cmd && $('#cmd')) $('#cmd').value = cmd;
  if (ed !== undefined && $('#ed')) $('#ed').value = ed;
  if (fid && $('#' + fid) && /INPUT|TEXTAREA/.test($('#' + fid).tagName)) { const el = $('#' + fid); el.focus(); try { el.setSelectionRange(...sel); } catch { /* not text */ } }
  m.scrollTop = y;
  fillLog();
  if (page !== 's' || S.tab !== 'console' || !$('#cmd') || $('#cmd').disabled) tc = null;
  tcDraw();
  live();
}
let rr;
const rerender = () => { clearTimeout(rr); rr = setTimeout(render, 50); };

async function loadUsers() { const u = await attempt(() => GET('/api/users')); if (!u) return; S.users = u; S.st.requests = u.requests.length; render(); }
async function refreshServers() { S.servers = await GET('/api/servers'); }
async function loadTab() {
  const id = S.srv, t = S.tab, base = `/api/servers/${id}`;
  const keep = () => S.srv === id && S.tab === t;
  try {
    S.detail = await GET(base);
    if (t === 'files' && !S.file) { S.files = null; render(); const f = await GET(`${base}/files?path=${enc(S.path)}`); if (keep()) S.files = f; }
    if (t === 'mods') { const m = await GET(`${base}/mods`); if (keep()) S.mods = m; }
    if (t === 'players') { const p = await GET(`${base}/players`); if (keep()) S.players = p; }
    if (t === 'backups') { const b = await GET(`${base}/backups`); if (keep()) S.backups = b; }
    if (t === 'config') { const p = await GET(`${base}/properties`); if (keep()) S.props = p; }
  } catch (e) { toast(e.message, true); }
  render();
}
/** A short fade when a page or sign-in step opens. Not in render(), which also runs on every live update. */
const fadeIn = el => { if (!matchMedia('(prefers-reduced-motion:reduce)').matches) el.animate([{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], { duration: 200, easing: 'ease-out' }); };
async function go() {
  fadeIn($('#main'));
  $('#side').classList.remove('open');
  const { page, rest } = route();
  if (page === 's') {
    const [id, tab = 'console'] = rest;
    if (S.srv !== id) Object.assign(S, { srv: id, path: '', file: null, mods: null, updates: null, players: null, backups: null, props: null, packVers: null, detail: null });
    S.tab = tab;
    if (!byId(id)) await refreshServers().catch(() => {});
    subscribe(tab === 'console' && can('console', id) ? id : null);
    render();
    $('#main').scrollTop = 0;
    return loadTab();
  }
  subscribe(null);
  render();
  $('#main').scrollTop = 0;
  if (page === 'dashboard') { S.activity = await GET('/api/activity').catch(() => []); render(); }
  if (page === 'users') loadUsers();
  if (page === 'insights') { S.ins = await attempt(() => GET('/api/insights')); if (!S.users) S.users = await GET('/api/users').catch(() => null); render(); }
  if (page === 'node') { S.nodeInfo = await attempt(() => GET('/api/node')); render(); }
  if (page === 'settings') { S.settings = await attempt(() => GET('/api/settings')); render(); }
  if (page === 'create') wzLoad();
  if (page === 'browse') { if (!S.mcAll) { S.mcAll = await GET('/api/meta/mc?type=vanilla').catch(() => []); } if (!S.br.hits) brSearch(); else render(); }
}

/* ================= actions ================= */
const sid = () => S.srv, base = () => `/api/servers/${S.srv}`;
const A = {
  close: closeM,
  tcpick: v => { tcPick(+v); $('#cmd').value += ' '; $('#cmd').focus(); tcFind(); if (!tc.items.length && !tc.hint) tc = null; tcDraw(); },
  menu: () => $('#side').classList.toggle('open'),
  logout: async () => { await POST('/api/logout').catch(() => {}); location.href = '/'; },
  copy: v => copy(v),
  power: async (v, t) => { await attempt(() => POST(`/api/servers/${t.dataset.s}/power`, { action: v })); },
  cd: v => { S.path = v; S.file = null; loadTab(); },
  open: async v => { const r = await attempt(() => GET(`${base()}/files/read?path=${enc(v)}`)); if (r) { S.file = { path: v, ...r }; render(); } },
  fclose: () => { S.file = null; loadTab(); },
  fsave: async () => { const ok = await attempt(() => api('PUT', `${base()}/files/write?path=${enc(S.file.path)}`, $('#ed').value, true), 'Saved'); if (ok) { S.file = null; loadTab(); } },
  newf: () => modal('New file', `<label class="f"><span>File name</span><input id="nfn" placeholder="notes.txt"></label><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="mkfile">Create</button></div>`),
  mkfile: async () => { const n = $('#nfn').value.trim(); if (!n) return; const p = join(S.path, n); if (await attempt(() => api('PUT', `${base()}/files/write?path=${enc(p)}`, '', true))) { closeM(); S.file = { path: p, text: '', size: 0 }; render(); } },
  newd: () => modal('New folder', `<label class="f"><span>Folder name</span><input id="nfd"></label><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="mkdir">Create</button></div>`),
  mkdir: async () => { const n = $('#nfd').value.trim(); if (!n) return; if (await attempt(() => POST(`${base()}/files/mkdir`, { path: join(S.path, n) }))) { closeM(); loadTab(); } },
  fren: v => modal('Rename', `<label class="f"><span>New name</span><input id="frn" value="${esc(v.split('/').pop())}"></label><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="fren2" data-v="${esc(v)}">Rename</button></div>`),
  fren2: async v => { const n = $('#frn').value.trim(); if (!n) return; const to = join(v.split('/').slice(0, -1).join('/'), n); if (await attempt(() => POST(`${base()}/files/rename`, { from: v, to }))) { closeM(); loadTab(); } },
  fdel: v => confirmBox(`Delete ${v.split('/').pop()}?`, 'This cannot be undone. Make a backup first if you are unsure.', 'fdel2', v, 'Delete', true),
  fdel2: async v => { if (await attempt(() => POST(`${base()}/files/delete`, { path: v }))) { closeM(); loadTab(); } },
  chkup: async (v, t) => { t.disabled = true; t.innerHTML = '<span class="spin"></span>Checking…'; S.updates = await attempt(() => POST(`${base()}/mods/check`)) || null; render(); },
  modup: async (v, t) => { const u = S.updates.find(x => x.file === v); t.disabled = true; t.innerHTML = '<span class="spin"></span>'; if (await attempt(() => POST(`${base()}/mods/update`, { file: v, platform: u.platform, id: u.id }), `${u.name} updated. Restart to load it.`)) { S.updates = S.updates.filter(x => x.file !== v); loadTab(); } else render(); },
  modrm: v => confirmBox(`Remove ${v}?`, 'The file is moved to .zentrix/old-mods, so you can bring it back from the Files tab.', 'modrm2', v, 'Remove', true),
  modrm2: async v => { if (await attempt(() => POST(`${base()}/mods/delete`, { file: v }), 'Removed')) { closeM(); loadTab(); } },
  addmods: (v, t, e) => { e.preventDefault(); const s = byId(sid()); Object.assign(S.br, { target: s.id, kind: s.loader.type === 'paper' ? 'plugin' : 'mod', hits: null, q: '' }); location.hash = 'browse'; },
  pl: async (v, t) => { if (await attempt(() => POST(`${base()}/players`, { action: v, name: t.dataset.n || '' }))) setTimeout(loadTab, 1200); },
  ban: (v, t) => modal(`Ban ${t.dataset.n}?`, `<label class="f"><span>Reason (optional)</span><input id="br" placeholder="Griefing"></label><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b d" data-act="ban2" data-v="${esc(t.dataset.n)}">Ban player</button></div>`),
  ban2: async v => { if (await attempt(() => POST(`${base()}/players`, { action: 'ban', name: v, reason: $('#br').value }))) { closeM(); setTimeout(loadTab, 1200); } },
  mkbk: async () => { if (await attempt(() => POST(`${base()}/backups`), 'Backup started. It shows up here when it finishes.')) { S.backups.busy = true; render(); pollBackup(); } },
  restore: v => confirmBox(`Restore ${v}?`, 'The server stops, the current files are backed up first, then this backup replaces them.', 'restore2', v, 'Restore'),
  restore2: async (v, t) => { t.disabled = true; t.innerHTML = '<span class="spin"></span>Restoring…'; if (await attempt(() => POST(`${base()}/backups/${enc(v)}/restore`), 'Backup restored')) closeM(); loadTab(); },
  bkdel: v => confirmBox(`Delete ${v}?`, 'This backup will be gone for good.', 'bkdel2', v, 'Delete', true),
  bkdel2: async v => { if (await attempt(() => DEL(`${base()}/backups/${enc(v)}`))) { closeM(); loadTab(); } },
  schrun: async v => attempt(() => POST(`${base()}/schedules/${v}/run`), 'Running now. Watch the console.'),
  schdel: async v => { if (await attempt(() => DEL(`${base()}/schedules/${v}`))) loadTab(); },
  savecfg: async () => { const r = await attempt(() => PATCH(base(), { name: $('#cname').value, ram: +$('#ram').value, java: +$('#java').value, port: +$('#cport').value, jvmFlags: $('#jvm').value, autoRestart: $('#crash').checked, startOnBoot: $('#boot').checked }), 'Saved'); if (r) { await refreshServers(); render(); } },
  saveprops: async () => attempt(() => PUT(`${base()}/properties`, { motd: $('#motd').value, 'max-players': $('#maxp').value, 'view-distance': $('#vd').value, difficulty: $('#diff').value, 'allow-flight': $('#fly').checked, pvp: $('#pvp').checked, 'online-mode': $('#onl').checked }), 'Saved. Restart the server to apply.'),
  loadvers: async () => { const s = byId(sid()); S.packVers = await attempt(() => GET(`/api/browse/versions?platform=${s.pack.platform}&id=${enc(s.pack.projectId)}`)) || null; render(); },
  packupdate: () => confirmBox('Switch pack version?', 'The server stops, a backup is made, then mods and configs are replaced with the new version. The world stays.', 'packupdate2', $('#pver').value, 'Switch version'),
  packupdate2: async v => { const s = byId(sid()); if (await attempt(() => POST(`${base()}/reinstall`, s.pack.platform === 'curseforge' ? { fileId: v } : { versionId: v }))) { closeM(); location.hash = `#s/${s.id}/console`; } },
  reinstall: () => confirmBox('Reinstall?', 'The server stops, a backup is made, then the pack or loader is installed again. The world, whitelist and ops stay.', 'reinstall2', '', 'Reinstall'),
  reinstall2: async () => { if (await attempt(() => POST(`${base()}/reinstall`))) { closeM(); location.hash = `#s/${sid()}/console`; } },
  delsrv: () => { const s = byId(sid()); modal(`Delete ${s.name}?`, `<p class="mu">This removes the server, its world, files and backups. Type the server name to confirm.</p><input id="dn" placeholder="${esc(s.name)}" aria-label="Server name"><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b d" data-act="del2">Delete forever</button></div>`); },
  del2: async () => { const s = byId(sid()); if ($('#dn').value !== s.name) return toast('The name does not match', true); if (await attempt(() => DEL(base()), `${s.name} deleted`)) { closeM(); await refreshServers(); location.hash = 'dashboard'; } },
  wsrc: v => { Object.assign(S.wz, { src: v, pack: null, vers: null, ver: '', hits: null, mcs: null, lvs: null, mc: '', lv: '', err: '' }); render(); },
  wpack: v => { const w = S.wz; w.pack = w.hits[v]; w.vers = null; w.ver = ''; w.name = w.pack.name; render(); wzLoad(); },
  wnext: () => { const w = S.wz; w.step++; if (w.step === 3 && !w.name) w.name = w.pack?.name || (w.src === 'zip' ? w.zip?.name.replace(/\.zip$/i, '') : `${LOADER[w.src]} ${w.mc}`); render(); wzLoad(); },
  wback: () => { S.wz.step = Math.max(1, S.wz.step - 1); render(); wzLoad(); },
  wgo: () => wzGo(),
  br: (v, t) => { S.br[t.dataset.k] = v; if (t.dataset.k === 'kind' && v === 'modpack') S.br.target = ''; brSearch(); },
  brmore: () => brSearch(true),
  newpack: v => { const x = S.br.hits[v]; S.wz = { ...newWz(), step: 2, src: x.platform, pack: x, name: x.name, hits: [x] }; location.hash = 'create'; },
  install: v => installModal(+v),
  doinst: async (v, t) => { const x = S.br.hits[v], s = $('#tsrv').value; t.disabled = true; t.innerHTML = '<span class="spin"></span>Installing…'; const r = await attempt(() => POST(`/api/servers/${s}/mods/install`, { platform: x.platform, projectId: x.id, fileId: $('#tver').value })); if (r) { closeM(); toast(`Installed ${r.installed.join(', ')}. Restart the server to load ${r.installed.length > 1 ? 'them' : 'it'}.`); } else { t.disabled = false; t.textContent = 'Install'; } },
  invite: () => modal('Invite a friend', `<label class="f"><span>Their name (just for you)</span><input id="iname" placeholder="Max"></label><label class="f"><span>Role</span><select id="irole">${['Player', 'Moderator', 'Admin'].map(r => `<option>${r}</option>`).join('')}</select></label><div class="f"><span>Share servers with them (they can also make one of their own)</span><div class="chk">${S.servers.map(s => `<label><input type="checkbox" class="isrv" value="${s.id}">${esc(s.name)}</label>`).join('') || '<span class="mu sm">No servers yet</span>'}</div></div><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="inv2">Create invite link</button></div>`),
  inv2: async () => { const r = await attempt(() => POST('/api/invites', { name: $('#iname').value, role: $('#irole').value, servers: [...document.querySelectorAll('.isrv:checked')].map(c => c.value) })); if (!r) return; const url = `${location.origin}/invite/${r.token}`; modal('Invite link', `<p class="mu">Send this link to your friend. It works once and expires in 24 hours. They pick their own username and password.</p><div class="code"><pre>${esc(url)}</pre><button class="b sm" data-act="copy" data-v="${esc(url)}">${ic('copy')}Copy</button></div><div class="macts"><button class="b p" data-act="close">Done</button></div>`); S.users = await GET('/api/users'); render(); },
  rqok: v => { const r = S.users.requests.find(x => x.id === v); modal(`Approve ${r.username}?`, `<p class="mu">Only approve people you know. Check with them that this is really their request.</p><label class="f"><span>Username</span><input id="rqn" maxlength="24" value="${esc(r.username)}">${r.taken ? '<span class="sm">This name is taken. Choose another one and tell your friend.</span>' : ''}</label><label class="f"><span>Role</span><select id="rqr">${['Player', 'Moderator', 'Admin'].map(x => `<option>${x}</option>`).join('')}</select><span class="sm">Every role can make one private server and run mods on it. Admins see and manage all servers.</span></label><div class="f"><span>Share servers with them</span><div class="chk">${S.servers.map(s => `<label><input type="checkbox" class="rsrv" value="${s.id}">${esc(s.name)}</label>`).join('') || '<span class="mu sm">No servers yet</span>'}</div></div><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="rqok2" data-v="${esc(v)}">Approve</button></div>`); },
  rqok2: async v => { if (await attempt(() => POST(`/api/requests/${v}/approve`, { username: $('#rqn').value, role: $('#rqr').value, servers: [...document.querySelectorAll('.rsrv:checked')].map(c => c.value) }), 'Approved. They can sign in now.')) { closeM(); loadUsers(); } },
  emok: async (v, t) => { if (await attempt(() => POST(`/api/users/${v}/email`, { email: t.dataset.e }), 'Confirmed. They can sign in now.')) loadUsers(); },
  emno: async v => { if (await attempt(() => POST(`/api/users/${v}/email`), 'Declined')) loadUsers(); },
  emset: v => { const u = S.users.users.find(x => x.id === v); modal(`Email of ${esc(u.username)}`, `<p class="mu">Their sign-in codes go to this address. Changing it signs them out.</p><label class="f"><span>Email</span><input id="ems" type="email" value="${esc(u.email)}"></label><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="emset2" data-v="${esc(v)}">Save</button></div>`); },
  emset2: async v => { const email = $('#ems').value.trim(); if (!email) return toast('Enter an email address', true); if (await attempt(() => POST(`/api/users/${v}/email`, { email }), 'Saved')) { closeM(); loadUsers(); } },
  rqno: async v => { if (await attempt(() => DEL(`/api/requests/${v}`), 'Declined')) loadUsers(); },
  invdel: async v => { if (await attempt(() => DEL(`/api/invites/${v}`))) { S.users = await GET('/api/users'); render(); } },
  uaccess: v => { const u = S.users.users.find(x => x.id === v); modal(`Share servers with ${u.username}`, `<div class="chk">${S.servers.filter(s => s.ownerId !== u.id).map(s => `<label><input type="checkbox" class="usrv" value="${s.id}" ${(u.servers || []).includes(s.id) ? 'checked' : ''}>${esc(s.name)}</label>`).join('')}</div><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="uaccess2" data-v="${v}">Save</button></div>`); },
  uaccess2: async v => { if (await attempt(() => PATCH(`/api/users/${v}`, { servers: [...document.querySelectorAll('.usrv:checked')].map(c => c.value) }), 'Saved')) { closeM(); S.users = await GET('/api/users'); render(); } },
  urm: v => { const u = S.users.users.find(x => x.id === v); confirmBox(`Remove ${u.username}?`, 'They are signed out and can no longer use the panel. A server they made stays until you delete it.', 'urm2', v, 'Remove', true); },
  urm2: async v => { if (await attempt(() => DEL(`/api/users/${v}`))) { closeM(); S.users = await GET('/api/users'); render(); } },
  resend: async () => { const r = await attempt(() => POST('/api/code/send', { ticket: tick.ticket }), 'A new code is on its way'); if (r) nextStep(r); },
  otheremail: () => { loginMode = 'email'; loginScreen(); },
  mailprov: v => { const [h, p] = { gmail: ['smtp.gmail.com', 465], icloud: ['smtp.mail.me.com', 587], other: ['', 587] }[v]; $('#mh').value = h; $('#mp').value = p; $(h ? '#mu' : '#mh').focus(); },
  mailsend: async () => { const r = await attempt(() => POST('/api/settings/mail', { host: $('#mh').value, port: $('#mp').value, user: $('#mu').value, pass: $('#mw').value, from: $('#mf').value, email: $('#me').value, password: $('#mo').value })); if (r) { S.codeFor = { ...r, what: 'mail' }; askCode(r, 'Enter the code to turn this on for everyone.'); } },
  mailoff: () => modal('Turn off email codes?', `<p class="mu">A password alone is then enough to sign in, for everyone without an authenticator app.</p><label class="f"><span>Your password</span><input id="mo2" type="password" autocomplete="current-password"></label><div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b d" data-act="mailoff2">Turn off</button></div>`),
  mailoff2: async () => { if (await attempt(() => POST('/api/settings/mail/off', { password: $('#mo2').value }), 'Email codes are off')) { closeM(); S.settings = await GET('/api/settings'); render(); } },
  entercode: async () => { const r = await attempt(() => POST('/api/code', { ticket: S.codeFor.ticket, code: $('#mc').value }), 'Done'); if (!r) return; S.me = r.user; closeM(); if (S.codeFor.what === 'mail') S.settings = await GET('/api/settings'); S.codeFor = null; render(); },
  ban: v => { const u = S.users.users.find(x => x.id === v); confirmBox(`Ban ${u.username}?`, 'They are signed out at once and cannot sign in until you unban them. Their name and email stay taken. They can still join a Minecraft server unless you also ban them there.', 'ban2', v, 'Ban', true); },
  ban2: async v => { if (await attempt(() => POST(`/api/users/${v}/ban`, { banned: true }), 'Banned')) { closeM(); loadUsers(); } },
  unban: async v => { if (await attempt(() => POST(`/api/users/${v}/ban`, { banned: false }), 'Unbanned')) loadUsers(); },
  savekey: async () => { const k = $('#cfk').value.trim(); if (!k) return toast('Paste a key first', true); if (await attempt(() => PATCH('/api/settings', { curseforgeKey: k }))) { S.st.curseforge = true; await A.testkey(); S.settings = await GET('/api/settings'); render(); } },
  testkey: async () => attempt(() => POST('/api/settings/test-curseforge'), 'The CurseForge key works'),
  savegen: async () => { if (await attempt(() => PATCH('/api/settings', { panelName: $('#pn').value, publicAddress: $('#pa').value, friendRam: +$('#fram').value }), 'Saved')) { S.st = await GET('/api/state'); render(); } },
  savedc: async () => attempt(() => PATCH('/api/settings', { discordWebhook: $('#dw').value, notify: { crash: $('#n1').checked, backup: $('#n2').checked, join: $('#n3').checked } }), 'Saved'),
  savesec: async () => attempt(() => PATCH('/api/settings', { lockAfterFailures: $('#lock').checked, registration: $('#regon').checked, sessionDays: +$('#sdays').value }), 'Saved'),
  '2fastart': async () => { S.totp = await attempt(() => POST('/api/me/2fa/start')); render(); },
  '2faon': async () => { if (await attempt(() => POST('/api/me/2fa/enable', { code: $('#tf').value }), 'Two-factor sign-in is on')) { S.totp = null; S.me.totp = true; render(); } },
  '2faoff': async () => { if (await attempt(() => POST('/api/me/2fa/disable', { code: $('#tf').value }), 'Two-factor sign-in is off')) { S.me.totp = false; render(); } },
};
async function pollBackup() {
  for (let i = 0; i < 360; i++) {
    await new Promise(r => setTimeout(r, 5000));
    if (S.tab !== 'backups') return;
    const b = await GET(`${base()}/backups`).catch(() => null);
    if (b && !b.busy) { S.backups = b; render(); toast('Backup finished'); return; }
  }
}

/* ================= events ================= */
document.addEventListener('click', e => {
  if (e.target.id === 'modal') closeM();
  if (!e.target.closest('#side') && !e.target.closest('.menu')) $('#side').classList.remove('open');
  const t = e.target.closest('[data-act]');
  if (!t || t.disabled) return;
  const f = A[t.dataset.act];
  if (f) { if (t.tagName === 'BUTTON' || t.getAttribute('href') === '#') e.preventDefault(); f(t.dataset.v, t, e); }
});
let qT;
document.addEventListener('input', e => {
  const t = e.target, w = S.wz;
  if (t.id === 'cmd' && tc) { if (t.value) tcFind(); else tc = null; tcDraw(); }
  if (t.id === 'mq') { S.mq = t.value; $('#mrows').innerHTML = modRows(); }
  if (t.id === 'wq') { w.q = t.value; clearTimeout(qT); qT = setTimeout(() => { w.hits = null; w.err = ''; $('#wpl').innerHTML = packHits(); wzLoad(); }, 450); }
  if (t.id === 'wn') { w.name = t.value; const b = $('[data-act=wnext]'); if (b) b.disabled = !(w.eula && w.name.trim()); }
  if (t.id === 'wp') w.port = +t.value;
  if (t.id === 'wr') { w.ram = +t.value; $('#wrl').textContent = t.value + ' GB'; }
  if (t.id === 'wzmc') w.zipMc = t.value;
  if (t.id === 'ram') $('#raml').textContent = t.value + ' GB';
  if (t.id === 'q') S.br.q = t.value;
  if (['scn', 'sct', 'sch', 'scm', 'scc'].includes(t.id)) Object.assign(S.schf, { name: $('#scn')?.value, time: $('#sct')?.value || S.schf.time, hours: $('#sch')?.value || S.schf.hours, minutes: $('#scm')?.value || S.schf.minutes, command: $('#scc')?.value ?? S.schf.command });
});
document.addEventListener('change', async e => {
  const t = e.target, d = t.dataset, w = S.wz;
  if (t.id === 'wver') { w.ver = t.value; render(); }
  if (t.id === 'wmc') { w.mc = t.value; w.lvs = null; w.lv = ''; render(); wzLoad(); }
  if (t.id === 'wlv') w.lv = t.value;
  if (t.id === 'we') { w.eula = t.checked; render(); }
  if (t.id === 'wauto') w.auto = t.checked;
  if (t.id === 'wzip') { w.zip = t.files[0] || null; render(); }
  if (t.id === 'brt') { S.br.target = t.value; brSearch(); }
  if (t.id === 'brmc') { S.br.mc = t.value; brSearch(); }
  if (t.id === 'brl') { S.br.loader = t.value; brSearch(); }
  if (t.id === 'tsrv') loadVers(S.br.hits[$('#tgo').dataset.v]);
  if (t.id === 'scw' || t.id === 'sca' || t.id === 'scd' || t.id === 'scwarn') { Object.assign(S.schf, { when: $('#scw').value, action: $('#sca').value, day: $('#scd')?.value ?? S.schf.day, warn: $('#scwarn')?.checked ?? S.schf.warn, name: $('#scn').value }); render(); }
  if (t.id === 'up' && t.files.length) {
    for (const f of t.files) await attempt(() => upload(`${base()}/files/write?path=${enc(join(S.path, f.name))}`, f), `${f.name} uploaded`);
    t.value = ''; loadTab();
  }
  if (d.mt) { if (await attempt(() => POST(`${base()}/mods/toggle`, { file: d.mt }))) { const m = await GET(`${base()}/mods`); S.mods = m; render(); } }
  if (d.sch) { await attempt(() => PATCH(`${base()}/schedules/${d.sch}`, { enabled: t.checked })); }
  if (d.role) { await attempt(() => PATCH(`/api/users/${d.role}`, { role: t.value }), 'Role changed'); }
  if (t.id === 'wlon') { if (await attempt(() => POST(`${base()}/players`, { action: t.checked ? 'whitelist-on' : 'whitelist-off' }))) setTimeout(loadTab, 1000); }
  if (t.id === 'bkkeep' || t.id === 'bkmods') await attempt(() => PATCH(base(), { backup: { keep: +$('#bkkeep').value, includeMods: $('#bkmods').checked } }), 'Saved');
});
document.addEventListener('submit', async e => {
  e.preventDefault();
  const id = e.target.id;
  if (id === 'cform') { const v = $('#cmd').value.trim(); if (!v) return; $('#cmd').value = ''; tc = null; tcDraw(); await attempt(() => POST(`${base()}/command`, { command: v })); }
  if (id === 'wlform') { const v = $('#wl').value.trim(); if (!v) return; if (await attempt(() => POST(`${base()}/players`, { action: 'whitelist-add', name: v }), `${v} added`)) { $('#wl').value = ''; setTimeout(loadTab, 1200); } }
  if (id === 'schform') { const f = S.schf; const r = await attempt(() => POST(`${base()}/schedules`, { name: $('#scn').value || ACT[f.action], when: f.when, time: $('#sct')?.value || f.time, day: +($('#scd')?.value ?? f.day), hours: +($('#sch')?.value || f.hours), minutes: +($('#scm')?.value || f.minutes), action: f.action, command: $('#scc')?.value || '', warn: $('#scwarn')?.checked ?? true }), 'Schedule added'); if (r) { S.schf = { when: 'daily', action: 'restart', time: '05:00', day: 0, hours: 6, minutes: 30 }; loadTab(); } }
  if (id === 'brf') brSearch();
  if (id === 'wqf') { S.wz.hits = null; S.wz.err = ''; $('#wpl').innerHTML = packHits(); wzLoad(); }
  if (id === 'gsf') { const v = $('#gs').value.trim(); S.br.q = v; S.br.hits = null; $('#gs').value = ''; if (location.hash === '#browse') brSearch(); else location.hash = 'browse'; }
  if (id === 'pwform') { if (await attempt(() => POST('/api/me/password', { current: $('#pw0').value, next: $('#pw1').value }), 'Password changed')) { $('#pw0').value = ''; $('#pw1').value = ''; } }
  if (id === 'emform') { const r = await attempt(() => POST('/api/me/email', { email: $('#em').value, password: $('#emp').value })); if (r?.ticket) { S.codeFor = r; askCode(r, 'Enter the code to use this address.'); } else if (r) { S.me = r.user; toast('Email saved'); $('#emp').value = ''; render(); } }
  if (id === 'lform') loginSubmit();
});
document.addEventListener('keydown', e => { if (e.target.id === 'cmd') tcKey(e); if (e.key === 'Escape') { closeM(); $('#side').classList.remove('open'); } });

/* ================= sign-in screens ================= */
const askCode = (r, text) => { modal('Check your email', `<p class="mu">${text}</p>${codeField('mc', r.sentTo)}<div class="macts"><button class="b g" data-act="close">Cancel</button><button class="b p" data-act="entercode">Confirm</button></div>`); $('#mc').focus(); };
let loginMode = 'login', invite = null, needCode = false, tick = null;
const codeField = (id, to) => `<label class="f"><span>Code from the email</span><input id="${id}" inputmode="numeric" autocomplete="one-time-code" maxlength="10" placeholder="123456"><span class="sm">Sent to ${esc(to)}. It can take a minute. Also look in your spam folder.</span></label>`;
// Passwords typed on a plain http page can be read along the way, unless it stays inside the home network.
const exposed = () => location.protocol === 'http:' && !/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|\[)|\.local$/.test(location.hostname) && location.hostname.includes('.');
const PWHELP = 'At least 10 characters. Use one you have nowhere else.';
function loginScreen() {
  $('#app').hidden = true;
  $('#login').hidden = false;
  const b = $('#lbody');
  if (loginMode === 'email') b.innerHTML = `<h2 style="text-align:center;margin:0">Add your email</h2><p class="mu" style="text-align:center">Your account needs an email address. It is used to check that it is really you who signs in.</p><label class="f"><span>Email</span><input id="le" type="email" autocomplete="email" maxlength="200" required></label><button class="b p" type="submit">Continue</button><p class="mu sm" style="text-align:center"><a href="/">Cancel</a></p>`;
  else if (loginMode === 'code') b.innerHTML = `<h2 style="text-align:center;margin:0">Check your email</h2>${codeField('lm', tick.sentTo)}<button class="b p" type="submit">Continue</button><p class="mu sm" style="text-align:center"><a href="#" data-act="resend">Send a new code</a>${tick.canChange ? ' · <a href="#" data-act="otheremail">Use another address</a>' : ''} · <a href="/">Cancel</a></p>`;
  else if (loginMode === 'setup') b.innerHTML = `<h2 style="text-align:center;margin:0">Welcome</h2><p class="mu" style="text-align:center">Create the owner account for this panel.</p>
   <label class="f"><span>Setup code</span><input id="ls" autocomplete="off" placeholder="XXXX-XXXX-XXXX"><span class="sm">The installer shows it. Or run: sudo cat /var/lib/zentrixhosting/setup-code</span></label><label class="f"><span>Username</span><input id="lu" autocomplete="username"></label><label class="f"><span>Email</span><input id="le" type="email" autocomplete="email" maxlength="200" required></label><label class="f"><span>Password</span><input id="lp" type="password" autocomplete="new-password" minlength="10"><span class="sm">${PWHELP}</span></label><label class="f"><span>Password again</span><input id="lp2" type="password" autocomplete="new-password"></label><button class="b p" type="submit">Create account</button>`;
  else if (loginMode === 'invite') b.innerHTML = invite?.valid ? `<h2 style="text-align:center;margin:0">You are invited</h2><p class="mu" style="text-align:center">Pick a username and password to join as ${esc(invite.role)}.</p>
   <label class="f"><span>Username</span><input id="lu" autocomplete="username" value="${esc(invite.name || '')}"></label><label class="f"><span>Email</span><input id="le" type="email" autocomplete="email" maxlength="200" required></label><label class="f"><span>Password</span><input id="lp" type="password" autocomplete="new-password" minlength="10"><span class="sm">${PWHELP}</span></label><button class="b p" type="submit">Join</button>`
    : `<h2 style="text-align:center;margin:0">This invite has expired</h2><p class="mu" style="text-align:center">Ask for a new link.</p><a class="b" href="/">Go to sign in</a>`;
  else if (loginMode === 'register') b.innerHTML = !S.st.registration ? `<h2 style="text-align:center;margin:0">Registration is off</h2><p class="mu" style="text-align:center">Ask the owner for an invite link.</p><a class="b" href="/">Go to sign in</a>`
    : `<h2 style="text-align:center;margin:0">Create an account</h2><p class="mu" style="text-align:center">The owner approves new accounts before they can sign in.</p>
   <label class="f"><span>Username</span><input id="lu" autocomplete="username" minlength="3" maxlength="24" required></label><label class="f"><span>Email</span><input id="le" type="email" autocomplete="email" maxlength="200" required></label><label class="f"><span>Password</span><input id="lp" type="password" autocomplete="new-password" minlength="10" maxlength="200" required><span class="sm">${PWHELP}</span></label><label class="f"><span>Password again</span><input id="lp2" type="password" autocomplete="new-password" required></label>
   <label class="f"><span>Who are you? (optional)</span><input id="ln" maxlength="100" placeholder="Max from school"><span class="sm">Helps the owner recognise you.</span></label><p class="mu sm">The owner can see when you use this panel, for how long, and from which IP address and country.</p><button class="b p" type="submit">Ask for an account</button><p class="mu sm" style="text-align:center">Already have one? <a href="/">Sign in</a></p>`;
  else if (loginMode === 'sent') b.innerHTML = `<h2 style="text-align:center;margin:0">Request sent</h2><p class="mu" style="text-align:center">Once the owner approves your account, sign in with your email address and the password you just chose.</p><a class="b p" href="/">Go to sign in</a>`;
  else b.innerHTML = `<p class="mu" style="text-align:center">Sign in to ${esc(S.st.panelName)}</p>
   <label class="f"><span>Email or username</span><input id="lu" autocomplete="username"></label><label class="f"><span>Password</span><input id="lp" type="password" autocomplete="current-password"></label>
   ${needCode ? '<label class="f"><span>Code from your authenticator app</span><input id="lc" inputmode="numeric" autocomplete="one-time-code"></label>' : ''}
   <label class="row sm mu"><input type="checkbox" id="lr" checked> Keep me signed in</label><button class="b p" type="submit">Sign in</button>${S.st.registration ? '<p class="mu sm" style="text-align:center">New here? <a href="/register">Create an account</a></p>' : ''}`;
  if (exposed()) b.insertAdjacentHTML('afterbegin', '<div class="warn sm">This page is not encrypted, so others on the way could read your password. Ask the owner to set up HTTPS.</div>');
  b.insertAdjacentHTML('beforeend', '<p class="err" id="lerr" role="alert"></p>');
  b.querySelector('input')?.focus();
  fadeIn(b);
}
/** Show the next step of signing in, if there is one. */
function nextStep(r) {
  if (!r?.ticket) return false;
  tick = { ...tick, ...r };
  loginMode = r.needEmail ? 'email' : 'code';
  loginScreen();
  return true;
}
async function loginSubmit() {
  const err = m => { $('#lerr').textContent = m; };
  const btn = $('#lbody button[type=submit]');
  if (!btn || btn.disabled) return;
  btn.disabled = true;
  err('');
  try {
    if (loginMode === 'email') {
      if (nextStep(await POST('/api/code/send', { ticket: tick.ticket, email: $('#le').value }))) return;
    } else if (loginMode === 'code') {
      const r = await POST('/api/code', { ticket: tick.ticket, code: $('#lm').value });
      tick = null;
      if (r.pending) { loginMode = 'sent'; return loginScreen(); }
    } else if (loginMode === 'setup') {
      if ($('#lp').value !== $('#lp2').value) return err('The passwords do not match');
      await POST('/api/setup', { code: $('#ls').value, username: $('#lu').value.trim(), email: $('#le').value, password: $('#lp').value });
    } else if (loginMode === 'register') {
      if ($('#lp').value !== $('#lp2').value) return err('The passwords do not match');
      const r = await POST('/api/register', { username: $('#lu').value.trim(), email: $('#le').value, password: $('#lp').value, note: $('#ln').value });
      if (nextStep(r)) return;
      loginMode = 'sent';
      return loginScreen();
    } else if (loginMode === 'invite') {
      const r = await POST(`/api/invite/${invite.token}`, { username: $('#lu').value.trim(), email: $('#le').value, password: $('#lp').value });
      history.replaceState(null, '', '/');
      if (nextStep(r)) return;
    } else {
      const u = $('#lu').value.trim(), p = $('#lp').value;
      const r = await POST('/api/login', { username: u, password: p, code: $('#lc')?.value, remember: $('#lr').checked });
      if (r.needCode) { needCode = true; loginScreen(); $('#lu').value = u; $('#lp').value = p; $('#lc').focus(); return; }
      if (nextStep(r)) return;
    }
    await boot();
  } catch (e) { err(e.message); } finally { btn.disabled = false; }
}

async function boot() {
  S.st = await GET('/api/state');
  document.title = S.st.panelName;
  const m = location.pathname.match(/^\/invite\/([\w-]+)/);
  if (m && !S.st.user) { loginMode = 'invite'; invite = { token: m[1], ...(await GET(`/api/invite/${m[1]}`)) }; return loginScreen(); }
  if (!S.st.user) { loginMode = S.st.needsSetup ? 'setup' : location.pathname === '/register' ? 'register' : 'login'; return loginScreen(); }
  if (m || location.pathname !== '/') history.replaceState(null, '', '/');
  S.me = S.st.user;
  $('#login').hidden = true;
  $('#app').hidden = false;
  const [a, b] = S.st.panelName.length > 7 && /^Zentrix/i.test(S.st.panelName) ? [S.st.panelName.slice(0, 7), S.st.panelName.slice(7)] : [S.st.panelName, ''];
  $('#brand').innerHTML = `${esc(a)}<b>${esc(b)}</b>`;
  $('.menu').innerHTML = ic('menu'); $('#gsi').innerHTML = ic('search'); $('#lo').innerHTML = ic('out'); $('#mx').innerHTML = ic('x');
  $('#meh').innerHTML = face(S.me.username, 32); $('#men').textContent = S.me.username;
  $('#main').innerHTML = `<div class="in">${skPage(skCards(2) + skList(3))}</div>`;
  await refreshServers();
  if (!ws) connect();
  window.addEventListener('hashchange', go);
  go();
  setInterval(() => { if (route().page === 'dashboard') GET('/api/activity').then(a2 => { S.activity = a2; }).catch(() => {}); }, 30000);
}
boot().catch(e => { document.body.innerHTML = `<p style="padding:24px;color:#fff">Could not reach the panel: ${esc(e.message)}</p>`; });
}
