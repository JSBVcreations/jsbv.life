/* Redis over Upstash's REST API (Vercel Marketplace → Upstash Redis). No packages: one fetch per command.
   Reads KV_REST_API_URL + KV_REST_API_TOKEN (what the Vercel integration injects) or UPSTASH_REDIS_REST_URL + _TOKEN.
   Keys: user:<name> (JSON account), session:<sha256 of token> (user name, 30-day TTL), projects (JSON {updated, items}),
   rl:<kind>:<ip> (rate-limit counters). Nothing here is ever committed: the repo is public, the data lives only in Redis. */
// The integration can add a custom prefix (e.g. STORAGE_KV_REST_API_URL), so match on the ending too.
const pick = (...ends) => { for (const e of ends) { if (process.env[e]) return process.env[e]; const k = Object.keys(process.env).find((x) => x.endsWith('_' + e) && process.env[x]); if (k) return process.env[k]; } return undefined; };
// Last resort: an Upstash rediss://default:TOKEN@host:6379 URL (REDIS_URL / KV_URL) also gives the REST endpoint: https://host + TOKEN.
const tcp = (() => { try { const u = new URL(pick('KV_URL', 'REDIS_URL', 'UPSTASH_REDIS_URL') || ''); return u.hostname.endsWith('upstash.io') && u.password ? { url: `https://${u.hostname}`, token: decodeURIComponent(u.password) } : null; } catch { return null; } })();
const URL_ = pick('KV_REST_API_URL', 'UPSTASH_REDIS_REST_URL') || tcp?.url;
const TOKEN = pick('KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_TOKEN') || tcp?.token;

export const storeReady = () => !!(URL_ && TOKEN);
/** What's missing, for the account page: names only, never values. */
export const storeMissing = () => [!URL_ && 'KV_REST_API_URL', !TOKEN && 'KV_REST_API_TOKEN'].filter(Boolean);

export async function cmd(...args) {
  if (!storeReady()) throw Object.assign(new Error('store not configured'), { status: 503 });
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error(`store: ${j.error || r.status}`), { status: 502 });
  return j.result;
}

export async function getJSON(key) { const v = await cmd('GET', key); return v == null ? null : JSON.parse(v); }
export async function setJSON(key, value, ...opts) { return cmd('SET', key, JSON.stringify(value), ...opts); }
