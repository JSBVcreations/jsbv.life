/* Redis over Upstash's REST API (Vercel Marketplace → Upstash Redis). No packages: one fetch per command.
   Reads KV_REST_API_URL + KV_REST_API_TOKEN (what the Vercel integration injects) or UPSTASH_REDIS_REST_URL + _TOKEN.
   Keys: user:<name> (JSON account), session:<sha256 of token> (user name, 30-day TTL), projects (JSON {updated, items}),
   rl:<kind>:<ip> (rate-limit counters). Nothing here is ever committed: the repo is public, the data lives only in Redis. */
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

export const storeReady = () => !!(URL_ && TOKEN);

export async function cmd(...args) {
  if (!storeReady()) throw Object.assign(new Error('store not configured'), { status: 503 });
  const r = await fetch(URL_, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify(args) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw Object.assign(new Error(`store: ${j.error || r.status}`), { status: 502 });
  return j.result;
}

export async function getJSON(key) { const v = await cmd('GET', key); return v == null ? null : JSON.parse(v); }
export async function setJSON(key, value, ...opts) { return cmd('SET', key, JSON.stringify(value), ...opts); }
