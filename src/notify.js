import { db } from './store.js';
import { UA } from './util.js';
import { link } from './link.js';

export const validWebhook = url => !url || /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(url);

/** Post to the Discord webhook if that kind of notice is turned on. kind: crash, backup, join. */
export async function notify(kind, text) {
  if (link.emit) return link.emit({ t: 'notify', kind, text });
  const url = db.config.discordWebhook;
  if (!url || !db.config.notify?.[kind] || !validWebhook(url)) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ username: db.config.panelName || 'ZentrixHosting', content: text.slice(0, 1900), allowed_mentions: { parse: [] } }),
      signal: AbortSignal.timeout(10000),
    });
  } catch { /* Discord down; not worth failing over */ }
}
