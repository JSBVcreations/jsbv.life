/* Home page data and shared helpers. Every view module imports from here.
   loadData() fills the exports at one of two levels:
     'summary' meta-log/data/summary.json: every dataset's last 60 days, no breakdowns (Home only)
     'full'    every dataset (meta-log/data/days/, assets/daily.js) + life chapters, hand-logged metrics and timelines (every other view)
   Breakdowns (ds.dims) are not part of either: a view that draws them awaits loadBreakdowns() (main.js does, for Explorer and Lab).
   The exports are live bindings: a view that imports DS sees the full data once loadData('full') has run.
   Their types say what they hold after loadData(): no view reads them before it resolves. */
// @ts-check
import { el, DAY, T0, MON, dayIndex, dateLabel, POOL, loadJSON } from '../core.js';
import { clockMean } from '../stats.js';
import { moonDataset } from '../moon.js';
import { loadDaily, loadDims } from '../daily.js';
/** @typedef {import('../types.js').Dataset} Dataset @typedef {import('../types.js').LoadedDataset} LoadedDataset
    @typedef {import('../types.js').Metric} Metric @typedef {import('../types.js').LifeChapter} LifeChapter
    @typedef {import('../types.js').LifeEntry} LifeEntry @typedef {import('../types.js').Timelines} Timelines
    @typedef {import('../types.js').Timeline} Timeline @typedef {import('../types.js').Manual} Manual
    @typedef {import('../types.js').PrivateBox} PrivateBox @typedef {import('../types.js').SavedKey} SavedKey
    @typedef {import('../types.js').Daily} Daily @typedef {import('../types.js').Dim} Dim */
/** The home page's daily.json once loaded: every dataset carries from and end. @typedef {Omit<Daily, 'datasets'> & { datasets: LoadedDataset[] }} HomeDaily */
/** How days group into buckets. @typedef {'day' | 'week' | 'month' | 'year'} Grain */
/** One metric as a line: values v[i] for day indexes off … off + n − 1.
 * @typedef {object} Line
 * @property {number} off
 * @property {number} n
 * @property {(number | null)[]} v
 * @property {string} unit
 * @property {string} name
 * @property {string} color
 * @property {'sum' | 'mean'} agg
 * @property {string} grain
 * @property {boolean} clock   a clock-hour metric (bed, wake): averaged on the circle, shown as a time
 */
/** A run of days a … b that share a bucket key. @typedef {{ a: number, b: number, label: string, tick: string }} Bucket */
/** A bucket's value: v is null when it has too few days (thin) or none. @typedef {{ v: number | null, sum: number, cov: number, cnt: number, thin: boolean }} Cell */

export const HIDE_M = new Set(['body:night_h']);
/** @type {HomeDaily} */ export let daily;
/** @type {Record<string, LoadedDataset>} */ export let DS = {};
/** @type {LifeChapter[]} */ export let LIFE = [];
/** @type {Timelines | null} */ export let TLS = null;
/** Today's day index, and the first/last day index with data in any dataset. @type {number} */ export let today;
/** @type {number} */ export let DATA_A;
/** @type {number} */ export let DATA_B;
/** @type {number} */ export let lastYear;
/** Day index of the last day of lastYear: the calendar arrays below run to MAXI + 1. @type {number} */ export let MAXI;
/** @type {Int16Array} */ export let YR;
/** Month key (year·12 + month), week key and weekday (0 = Sunday) for every day index. @type {Int32Array} */ export let MO;
/** @type {Int32Array} */ export let WK;
/** @type {Int8Array} */ export let DOW;
/** @type {{ box: PrivateBox | null, ids: string[], key: CryptoKey | null, open: boolean }} */
export const PRIV = { box: null, ids: [], key: null, open: false };   // open: the saved key opened private.enc.json (unlocks Raw)
/** A colour swatch. @param {string} c */
export const sw = (c) => el('i', { className: 'sw', style: `background:${c};box-shadow:0 0 8px ${c}` });
export const WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
/** A row of links, [url or click handler, label] each; a function in place of the URL makes a button. */
export const linkRow = (/** @type {Array<[string | (() => unknown), string] | Array<string | (() => unknown)>>} */ items) => el('div', { className: 'links' }, items.map(([to, label]) => typeof to === 'function'
  ? el('button', { type: 'button', text: label + ' ▶', onclick: to }) : el('a', { href: to, text: label + ' ▶' })));
/** @type {Record<string, string>} */
export const DS_C = { move: '#3ff0ff', exercise: '#00e59b', body: '#ff4d6d', music: '#ff3fb4', photos: '#ffd84a', lightroom: '#ffb347', watch: '#4ea8ff', calls: '#ff8a3d', phone: '#3ff0ff', breath: '#4fe0c0', fortnite: '#c77dff', games: '#9b7bff', trail: '#b6ff5c', astro: '#c7a6ff', moon: '#e3e8f4' };

// ---------------------------------------------------------------- chart tooltip (one for every view on this page)
const eTip = el('div', { id: 'e-tip', hidden: true }); document.body.append(eTip);
/** @param {{ clientX: number, clientY: number }} ev @param {string} html */
export const eTipAt = (ev, html) => { eTip.innerHTML = html; eTip.hidden = false; const r = eTip.getBoundingClientRect();
  eTip.style.left = Math.max(6, Math.min(innerWidth - r.width - 6, ev.clientX + 14)) + 'px'; eTip.style.top = Math.max(6, ev.clientY + 16 + r.height > innerHeight ? ev.clientY - r.height - 10 : ev.clientY + 16) + 'px'; };
export const eTipOff = () => { eTip.hidden = true; };

// ---------------------------------------------------------------- private datasets
// meta-log/data/private.enc.json is sealed by scripts/private_box.py (AES-GCM, PBKDF2-SHA256). The repo is public, so private
// datasets are only ever published encrypted. Unlocking derives the key here; "remember" keeps the key (not the passphrase)
// in this browser's storage. Nothing is sent anywhere.
/** base64 → bytes. @param {string} s */
export const b64d = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
/** bytes → base64. @param {ArrayBuffer | Uint8Array} u */
export const b64e = (u) => btoa(String.fromCharCode(...new Uint8Array(u)));
/** Decrypt private.enc.json (PRIV.box must be loaded) with a derived key. @param {CryptoKey} key @returns {Promise<{ datasets: Dataset[] }>} */
export const openBox = async (key) => { const box = /** @type {PrivateBox} */ (PRIV.box);
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64d(box.iv) }, key, b64d(box.ct)))); };
/** The remembered key: localStorage when "remember" is ticked, else sessionStorage. */
export const store = { /** @returns {SavedKey | null} */ get() { for (const s of [() => localStorage, () => sessionStorage]) { try { const v = JSON.parse(s().getItem('jsbv-key') || 'null'); if (v) return v; } catch (e) {} } return null; },
  /** @param {SavedKey} v @param {boolean} keep */ set(v, keep) { try { (keep ? localStorage : sessionStorage).setItem('jsbv-key', JSON.stringify(v)); } catch (e) {} },
  clear() { for (const s of [() => localStorage, () => sessionStorage]) { try { s().removeItem('jsbv-key'); } catch (e) {} } } };
// The sealed file is only fetched for a browser that kept a key, or when someone types the passphrase (loadBox()).
/** @returns {Promise<PrivateBox | null>} */
export const loadBox = async () => (PRIV.box ||= await loadJSON('meta-log/data/private.enc.json', { optional: true }));
/** @returns {Promise<Dataset[]>} */
async function privateDatasets() {
  const saved = store.get();
  if (!saved || !window.crypto || !crypto.subtle) return [];
  const sealed = await loadBox();
  if (!sealed || saved.salt !== sealed.salt) return [];
  try { const box = await openBox(await crypto.subtle.importKey('raw', b64d(saved.k), 'AES-GCM', false, ['decrypt'])); PRIV.open = true; return box.datasets; }
  catch (e) { store.clear(); return []; }
}

// ---------------------------------------------------------------- load
/** @type {'summary' | 'full' | null} */
let level = null;
/** @type {{ summary?: Promise<void>, full?: Promise<void> }} */
const pending = {};
/** Load the home data: loadData() for the summary, loadData(true) for everything. Resolves at once if that level is in.
    @param {boolean} [full] @returns {Promise<void>} */
export function loadData(full = false) {
  const want = full ? 'full' : 'summary';
  if (level === 'full' || level === want) return Promise.resolve();
  return (pending[want] ||= build(want));
}
/** @param {'summary' | 'full'} want */
async function build(want) {
  const local = /^(localhost|127\.|\[::1\])/.test(location.host);
  /** @type {[Daily, LifeEntry[], LifeEntry[] | null, Manual | null, Timelines | null, Dataset[]]} */
  const [d, lifeRaw, lifePriv, manual, tls, priv] = await Promise.all([
    want === 'full' ? loadDaily() : loadJSON('meta-log/data/summary.json'),
    want === 'full' ? loadJSON('meta-log/data/life.json') : [],
    want === 'full' && local ? loadJSON('meta-log/data/life.private.json', { optional: true }) : null,
    want === 'full' ? loadJSON('meta-log/data/manual.json', { optional: true }) : null,
    want === 'full' ? loadJSON('meta-log/data/timelines.json', { optional: true }) : null,
    privateDatasets()]);
  if (level === 'full') return;   // the full load finished first
  // loadJSON hands every caller the same object, so work on a copy: the conversions below change it
  /** @type {Omit<Daily, 'datasets'> & { datasets: (Dataset & { end?: number, hidden?: Metric[] })[] }} */
  const dd = { ...d, datasets: d.datasets.map((x) => ({ ...x, metrics: x.metrics.map((m) => ({ ...m })), dims: (x.dims || []).map((g) => ({ ...g, v: { ...g.v } })) })) };
  const now = new Date();
  today = Math.round((Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) - T0) / DAY);
  if (want === 'full') dd.datasets.push(moonDataset(today + 1));   // computed here, not shipped in daily.json
  PRIV.ids = [];
  for (const x of priv) { dd.datasets.push(structuredClone(x)); PRIV.ids.push(x.id); }
  // Minutes read better as hours once they are summed over months.
  for (const ds of dd.datasets) for (const m of ds.metrics) if (m.unit === 'min') {
    MIN_TO_H.add(ds.id + ':' + m.id); m.unit = 'h'; m.v = m.v.map((x) => x == null ? null : x / 60);   // a missing day stays missing (null / 60 would be 0)
    for (const g of ds.dims || []) if (g.v[m.id]) { const gv = g.v[m.id] = { ...g.v[m.id] }; for (const k in gv) gv[k] = gv[k].map((x) => x == null ? null : x / 60); }
  }
  // Hand-logged metrics become one more dataset; days without an entry are null, not zero.
  if (manual && Array.isArray(manual.metrics) && manual.metrics.length) {
    const all = manual.metrics.flatMap((m) => (m.entries || []).map((e) => dayIndex(e[0])));
    if (all.length) {
      const a = Math.max(0, Math.min(...all)), b = Math.max(...all), n = b - a + 1;
      dd.datasets.push({ id: 'manual', name: 'Logged by hand', source: 'meta-log/data/manual.json', grain: 'day', offset: a, n, dims: [],
        metrics: manual.metrics.map((m, k) => { /** @type {(number | null)[]} */ const v = new Array(n).fill(null);
          for (const [day, x] of m.entries || []) { const i = dayIndex(day) - a; if (i >= 0 && i < n) v[i] = (v[i] || 0) + x; }
          return { id: m.id, name: m.name, unit: m.unit || '', agg: m.agg === 'mean' ? 'mean' : 'sum', color: m.color || POOL[(k + 5) % POOL.length], v }; }) });
    }
  }
  // ds.end is the dataset's own last day with any value (a file padded with empty days must not read as zeros)
  /** @type {Record<string, LoadedDataset>} */
  const ds2 = {}; for (const ds of dd.datasets) { let e = ds.n - 1; while (e > 0 && ds.metrics.every((m) => m.v[e] == null)) e--; ds.end = ds.offset + e; if (ds.from == null) ds.from = ds.offset;
    // one sleep number on the site: sleep_h. night_h (Sleep, whole night) moves to ds.hidden.
    const hid = ds.metrics.filter((m) => HIDE_M.has(ds.id + ':' + m.id)); if (hid.length) { ds.hidden = hid; ds.metrics = ds.metrics.filter((m) => !hid.includes(m)); }
    ds2[ds.id] = /** @type {LoadedDataset} */ (ds); }
  // A chapter backed by a timeline (timelines.json, life_id) carries its stretches: the overlay paints them by status.
  /** @type {Record<string, Timeline>} */
  const TL_BY_LIFE = {}; for (const t of (tls && tls.timelines) || []) if (t.life_id) TL_BY_LIFE[t.life_id] = t;
  /** @type {LifeChapter[]} */
  const life = [...lifeRaw, ...(Array.isArray(lifePriv) ? lifePriv : [])].map((x) => { const t = TL_BY_LIFE[x.id];
      // every entry has a start (a stretch) or a date (a point)
      return { ...x, point: !x.end, a: dayIndex(/** @type {string} */ (x.start || x.date)), b: dayIndex(/** @type {string} */ (x.end || x.date)),
        segs: t ? t.segments.map((g) => ({ a: dayIndex(g.a), b: dayIndex(g.b), color: t.statuses[g.s].color, first: g.s === Object.keys(t.statuses)[0] })) : null }; })
    .sort((p, q) => p.a - q.a);
  const loaded = /** @type {LoadedDataset[]} */ (dd.datasets);   // the loop above set from and end on each
  DATA_A = Math.min(...loaded.map((x) => x.from)); DATA_B = Math.max(...loaded.map((x) => x.end));
  lastYear = new Date(T0 + Math.max(DATA_B, today, ...life.map((l) => l.b)) * DAY).getUTCFullYear();
  MAXI = dayIndex(`${lastYear}-12-31`);
  YR = new Int16Array(MAXI + 2); MO = new Int32Array(MAXI + 2); WK = new Int32Array(MAXI + 2); DOW = new Int8Array(MAXI + 2);
  for (let i = 0; i <= MAXI + 1; i++) { const t = new Date(T0 + i * DAY);
    YR[i] = t.getUTCFullYear(); MO[i] = YR[i] * 12 + t.getUTCMonth(); WK[i] = Math.floor((i + 3) / 7); DOW[i] = (i + 3) % 7; }   // 2015-01-01 is a Thursday
  daily = /** @type {HomeDaily} */ (dd); DS = ds2; LIFE = life; TLS = tls; level = want;
}

// ---------------------------------------------------------------- breakdowns
/** @type {Set<string>} */
const MIN_TO_H = new Set();   // 'dataset:metric' turned from minutes into hours by build(); their breakdowns get the same
/** @type {Promise<void> | null} */
let dimsP = null;
/** Load every dataset's breakdowns (days/<id>.dims.json) into DS[id].dims, after the full data. Resolves at once once done. */
export function loadBreakdowns() {
  return (dimsP ||= (async () => {
    const [D] = await Promise.all([loadDims(), loadData(true)]);
    for (const id in D) { const ds = DS[id]; if (!ds) continue;
      ds.dims = D[id].map((/** @type {Dim} */ g) => {
        /** @type {Dim['v']} */
        const v = {};
        for (const m in g.v) { const h = MIN_TO_H.has(id + ':' + m);
          /** @type {Dim['v'][string]} */
          const vm = {};
          for (const k in g.v[m]) vm[k] = h ? g.v[m][k].map((x) => x == null ? null : x / 60) : g.v[m][k];
          v[m] = vm; }
        return { ...g, v }; }); }
  })().catch((e) => { dimsP = null; throw e; }));
}

// ---------------------------------------------------------------- lines and ranges
/** @param {number} i */
export const yearStart = (i) => dayIndex(`${YR[i]}-01-01`);
/** @param {number} i */
export const clampI = (i) => Math.max(0, Math.min(MAXI, i));
/** @param {string} dsId @param {string} mId @returns {Metric | undefined} */
export const metricOf = (dsId, mId) => DS[dsId] && DS[dsId].metrics.find((m) => m.id === mId);
// clock-hour metrics (bed_h runs 18–38 so a night past midnight stays one number): shown as a time of day, averaged on the circle
export const CLOCK = new Set(['body:bed_h', 'body:wake_h']);
/** @param {string} dsId @param {string} mId @returns {Line | undefined} */
export const asLine = (dsId, mId) => { const ds = DS[dsId], m = metricOf(dsId, mId); return m && { off: ds.offset, n: ds.n, v: m.v, unit: m.unit, name: m.name, color: m.color, agg: m.agg || 'sum', grain: ds.grain, clock: CLOCK.has(dsId + ':' + mId) }; };
/** Sum and count of the days with data in a … b, and how many of those days the line covers.
    @param {{ off: number, n: number, v: ArrayLike<number | null> }} L @param {number} a @param {number} b */
export const sumRange = (L, a, b) => { const lo = Math.max(a, L.off), hi = Math.min(b, L.off + L.n - 1); let sum = 0, cnt = 0;
  for (let i = lo; i <= hi; i++) { const x = L.v[i - L.off]; if (x != null) { sum += x; cnt++; } }
  return { sum, cnt, cov: Math.max(0, hi - lo + 1) }; };

// ---------------------------------------------------------------- buckets + stats
/** @param {number} i @param {Grain} g @returns {number} */
export const keyOf = (i, g) => g === 'day' ? i : g === 'week' ? WK[i] : g === 'month' ? MO[i] : YR[i];
/** @param {number} i @param {Grain} g @returns {string} */
export const bLabel = (i, g) => g === 'year' ? String(YR[i]) : g === 'month' ? `${MON[MO[i] % 12]} ${YR[i]}` : g === 'week' ? 'Week of ' + dateLabel(i - DOW[i]) : dateLabel(i);
/** @param {number} i @param {Grain} g @returns {string} */
export const bTick = (i, g) => g === 'year' ? String(YR[i]) : g === 'month' ? `${MON[MO[i] % 12]} ’${String(YR[i]).slice(2)}` : `${MON[MO[i] % 12]} ${new Date(T0 + i * DAY).getUTCDate()} ’${String(YR[i]).slice(2)}`;
/** @param {number} a @param {number} b @param {Grain} g @returns {Bucket[]} */
export function makeBuckets(a, b, g) {
  /** @type {Bucket[]} */
  const out = []; let i = a;
  while (i <= b) { let j = i; const k = keyOf(i, g); while (j + 1 <= b && keyOf(j + 1, g) === k) j++;
    out.push({ a: i, b: j, label: bLabel(i, g), tick: bTick(i, g) }); i = j + 1; }
  return out;
}
// Days a bucket needs before its average counts (stats fix 5): a week 5 of 7, a month 20; a bucket cut short by the
// dataset's first or last day needs the same share of the days it covers. A missing day is missing, never zero.
/** @param {number} cov @returns {number} */
export const needDays = (cov) => cov >= 28 ? Math.min(20, Math.ceil(cov * 0.65)) : cov >= 7 ? Math.min(5, Math.ceil(cov * 0.7)) : Math.max(1, Math.ceil(cov * 0.7));
/** @param {Line} L @param {Bucket[]} B @param {string} [mode]  'avg' for a per-day rate @returns {Cell[]} */
export function bucketize(L, B, mode) {
  return B.map((k) => { const r = sumRange(L, k.a, k.b), enough = r.cnt >= needDays(r.cov);
    const v = !r.cov || !r.cnt ? null : L.agg === 'mean' || mode === 'avg' ? (enough || k.a === k.b ? r.sum / r.cnt : null) : r.sum;
    return { v, sum: r.sum, cov: r.cov, cnt: r.cnt, thin: !enough }; });
}
/** Summary numbers for a line over its buckets, or null when no bucket has a value.
    @param {Line} L @param {Cell[]} cells @param {Bucket[]} B */
export function describe(L, cells, B) {
  /** @type {[number, number][]} */ const pts = [];
  cells.forEach((c, k) => { if (c.v != null) pts.push([c.v, k]); });
  if (!pts.length) return null;
  const xs = pts.map((p) => p[0]).sort((p, q) => p - q), n = xs.length, cm = L.clock ? clockMean(xs) : null, mean = cm ? cm.hour : xs.reduce((s, x) => s + x, 0) / n;
  const sd = cm ? (cm.sdMin ?? 0) / 60 : n > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - mean) ** 2, 0) / (n - 1)) : 0;
  const hi = pts.reduce((p, q) => (q[0] > p[0] ? q : p)), lo = pts.reduce((p, q) => (q[0] < p[0] ? q : p));
  const tot = cells.reduce((s, c) => s + c.sum, 0), cov = cells.reduce((s, c) => s + c.cov, 0), cnt = cells.reduce((s, c) => s + c.cnt, 0);
  return { n, mean, sd, median: n % 2 ? xs[(n - 1) / 2] : (xs[n / 2 - 1] + xs[n / 2]) / 2, max: hi[0], maxAt: B[hi[1]].label, min: lo[0], minAt: B[lo[1]].label,
    total: L.agg === 'mean' ? null : tot, perDay: cnt && !L.clock ? tot / cnt : null, days: cov, daysWithData: cnt };
}
/** @param {ArrayLike<number | null>} x @param {ArrayLike<number | null>} y @returns {{ r: number, n: number } | null} */
export function pearson(x, y) {
  /** @type {[number, number][]} */ const p = []; for (let i = 0; i < x.length; i++) { const a = x[i], b = y[i]; if (a != null && b != null) p.push([a, b]); }
  if (p.length < 3) return null;
  const mx = p.reduce((s, q) => s + q[0], 0) / p.length, my = p.reduce((s, q) => s + q[1], 0) / p.length;
  let sxy = 0, sxx = 0, syy = 0; for (const [u, v] of p) { sxy += (u - mx) * (v - my); sxx += (u - mx) ** 2; syy += (v - my) ** 2; }
  return sxx && syy ? { r: sxy / Math.sqrt(sxx * syy), n: p.length } : null;
}


/** Open the explorer on these series and this range (the explorer module loads on first use). */
/** @param {Parameters<typeof import('./explore.js').openInExplorer>} args */
export async function openInExplorer(...args) { await loadBreakdowns(); (await import('./explore.js')).openInExplorer(...args); }
