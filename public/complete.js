'use strict';
/* Console Tab completion. One line per way to use a command:
   a|b = pick one, @ = an online player (or a selector), <x> = anything, shown as a hint.
   A leading 1.13+ or 1.12- limits a line to those Minecraft versions. */
const CONSOLE_COMMANDS = `
advancement grant|revoke @ everything|only|from|through|until <advancement>
1.13+ attribute @ <attribute> get|base|modifier
ban @ <reason>
ban-ip <address> <reason>
banlist players|ips
1.13+ bossbar add|get|list|remove|set
clear @ <item> <count>
clone <from> <to> <destination> replace|masked
1.20.5+ damage @ <amount> <type>
1.13+ data get|merge|modify|remove block|entity|storage
1.13+ datapack list available|enabled
1.13+ datapack enable|disable <name>
debug start|stop
defaultgamemode survival|creative|adventure|spectator
deop @
difficulty peaceful|easy|normal|hard
1.13+ effect give @ <effect> <seconds> <level>
1.13+ effect clear @ <effect>
1.12- effect @ <effect> <seconds> <level>
1.12- effect @ clear
1.13+ enchant @ <enchantment> <level>
1.12- enchant @ <enchantment> <level>
1.13+ execute as|at|in|if|unless|positioned|rotated|facing|anchored|align|store|run
1.12- execute @ <x> <y> <z> <command>
1.13+ experience add|set @ <amount> levels|points
1.13+ experience query @ levels|points
fill <from> <to> <block> replace|destroy|hollow|keep|outline
1.13+ forceload add|remove|query <from> <to>
function <name>
gamemode survival|creative|adventure|spectator @
1.21.10- gamerule keepInventory|mobGriefing|doDaylightCycle|doWeatherCycle|doMobSpawning|doFireTick|commandBlockOutput|showDeathMessages|naturalRegeneration|doMobLoot|doTileDrops|doEntityDrops|announceAdvancements|randomTickSpeed|spawnRadius|sendCommandFeedback|logAdminCommands|reducedDebugInfo|maxEntityCramming|spectatorsGenerateChunks true|false
1.21.11+ gamerule <rule> <value>
give @ <item> <count>
help <command>
1.20+ item replace|modify block|entity
kick @ <reason>
kill @
list uuids
1.13+ locate structure|biome|poi <name>
1.12- locate <structure>
1.13+ loot give|insert|replace|spawn
op @
pardon @
pardon-ip <address>
particle <name>
1.17+ perf start|stop
playsound <sound> master|music|record|weather|block|hostile|neutral|player|ambient|voice @
1.20.2+ random value|roll <range>
recipe give|take @ <recipe>
reload
save-all flush
save-off
save-on
say <message>
1.13+ schedule function|clear <name>
scoreboard objectives add|list|remove|setdisplay
scoreboard players add|set|remove|reset|list|operation @
setblock <x> <y> <z> <block>
setidletimeout <minutes>
setworldspawn <x> <y> <z>
spawnpoint @ <x> <y> <z>
1.13+ spectate @ @
spreadplayers <x> <z> <distance> <range> true|false @
stop
stopsound @ <source>
summon <entity> <x> <y> <z>
tag @ add|remove|list <name>
1.13+ team add|empty|join|leave|list|modify|remove <team>
teleport @ @
tell @ <message>
tellraw @ <json>
1.20.3+ tick query|rate|step|sprint|freeze|unfreeze
time set day|night|noon|midnight
time add <ticks>
time query daytime|gametime|day
title @ title|subtitle|actionbar|times|clear|reset
1.12- toggledownfall
tp @ @
trigger <objective> add|set
weather clear|rain|thunder <seconds>
whitelist on|off|list|reload
whitelist add|remove @
worldborder add|center|damage|get|set|warning
1.12- xp <amount> @
1.13+ xp add|set @ <amount> levels|points
1.13+ xp query @ levels|points
forge: forge tps|mods|entity|generate|track
neoforge: neoforge tps|mods|entity|generate|track
paper: paper version|reload|heap|entity
paper: plugins
paper: version
paper: tps
paper: mspt
`.trim().split('\n');

const cmpVer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d; } return 0; };
function commandsFor(mc, loader) {
  const out = [];
  for (let line of CONSOLE_COMMANDS) {
    const only = line.match(/^(forge|neoforge|paper): /);
    if (only) { if (only[1] !== loader) continue; line = line.slice(only[0].length); }
    const v = line.match(/^([\d.]+)([+-]) /);
    if (v) {
      const d = cmpVer(/^\d/.test(mc || '') ? mc : '1.21', v[1]);
      // "1.12-" includes 1.12.2
      if (v[2] === '+' ? d < 0 : d > 0 && !(mc || '').startsWith(v[1] + '.')) continue;
      line = line.slice(v[0].length);
    }
    out.push(line.split(' '));
  }
  return out;
}
/** How many typing slips apart two words are (swapped neighbours count as one). */
function slips(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] !== b[j - 1]));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
/** Commands this server printed itself, for example after "help". This is how modded commands get in. */
function learnCommands(lines) {
  const out = {};
  for (const l of lines) { const m = l.match(/\]: \/([a-z][\w:-]*)(?: (.*))?$/i); if (m) out[m[1]] = (m[2] || '').slice(0, 80); }
  return out;
}
/**
 * What could come next. Returns { start, items: [{ text, hint }] }, where each text replaces input from `start` on.
 * ctx: mc, loader, players (online), learned (from learnCommands)
 */
function completeCommand(input, ctx) {
  const lead = input.match(/^\s*\/?/)[0].length;
  const words = input.slice(lead).split(/ +/), last = words.pop(), start = input.length - last.length;
  const found = new Map();
  let hint = '';
  const defs = commandsFor(ctx.mc, ctx.loader);
  if (!words.length) {
    for (const d of defs) if (!found.has(d[0])) found.set(d[0], d.slice(1).join(' ').replace(/@/g, '<player>'));
    for (const [k, v] of Object.entries(ctx.learned || {})) if (!found.has(k)) found.set(k, v);
  } else for (const d of defs) {
    const fits = words.every((w, i) => d[i] && (/^[@<]/.test(d[i]) || d[i].split('|').includes(i ? w : w.toLowerCase())));
    const t = fits && d[words.length];
    if (!t) continue;
    if (t === '@') { for (const p of ctx.players || []) found.set(p, 'online'); if (!/^(op|deop|ban|pardon|whitelist|kick)$/.test(words[0])) { found.set('@a', 'everyone'); found.set('@p', 'nearest player'); } hint ||= '<player>'; }
    else if (t[0] === '<') hint ||= t;
    else for (const x of t.split('|')) found.set(x, '');
  }
  const q = last.toLowerCase(), all = [...found].map(([text, h]) => ({ text, hint: h })).sort((a, b) => a.text.localeCompare(b.text));
  let items = all.filter(x => x.text.toLowerCase().startsWith(q));
  if (!items.length && q.length > 1) items = all.filter(x => x.text.toLowerCase().includes(q));
  if (!items.length && q.length > 2) items = all.map(x => ({ ...x, d: slips(q, x.text.toLowerCase()) })).filter(x => x.d <= (q.length > 5 ? 2 : 1)).sort((a, b) => a.d - b.d).map(({ text, hint: h }) => ({ text, hint: h }));
  return { start, items, hint };
}
