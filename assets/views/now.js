/* Now (#now, the home page): a momentum heatmap of every live tracker, nested under Fitness · Health · Media.
   Each cell is that day (or week, or month) against the same tracker's 365 days before the window: the colour is the
   mid-rank percentile (stats.js), so bright = above the usual, dark = below. A row can be several metrics added together (Movies & TV).
   Scales: day (every number that day) · week (7 days) · month (its days) · quarter (13 weeks) · year (12 months).
   Hash: #now/<scale>/<YYYY-MM-DD> (the anchor day). With no hash it opens the current month once it has 7 days of data,
   otherwise the last intact Sunday–Saturday week. */
// @ts-check
import { $, el, svg, iso, MON, MONTHS, DOW_LONG, dateLabel, num, loadJSON, dayIndex, weekStart } from '../core.js';
import { percentile, median, clockLabel } from '../stats.js';
import { DS, LIFE, CLOCK, asLine, metricOf, today, eTipAt, eTipOff, needDays } from './state.js';
/** @typedef {import('./state.js').Line} Line @typedef {import('../types.js').LoadedDataset} LoadedDataset
    @typedef {import('../types.js').Activities} Activities @typedef {import('../types.js').WritingSessions} WritingSessions
    @typedef {import('../types.js').WatchTitles} WatchTitles @typedef {import('../types.js').WatchTitle} WatchTitle */
/** A row's options (see UMB). @typedef {{ name?: string, unit?: string, sum?: string[], covers?: boolean, strava?: boolean }} RowOpts */
/** A row's line; src marks the days Strava set (withStrava). @typedef {Line & { src?: Set<number> }} RowLine */
/** @typedef {'day' | 'week' | 'month' | 'quarter' | 'year'} Scale */
/** @typedef {{ scale: Scale, at: number }} View */
/** A column of the heatmap: days a … b. @typedef {{ a: number, b: number, head: string, sub?: string, sun?: boolean, zoom: [Scale, number] }} Col */
/** The window a view shows. @typedef {{ a: number, b: number, label: string, cols: Col[], step: (s: number) => number }} Win */
/** A per-day value over a stretch. @typedef {{ v: number, cnt: number, cov: number, thin: boolean }} Val */
/** One heatmap row. @typedef {{ d: string, m: string, low: boolean, L: RowLine, ds: LoadedDataset, name: string, covers: boolean }} Row */
/** What a cell remembers for its tooltip and click. @typedef {{ c: Col, x?: Val | null, s?: number | null, r?: Row, all?: number | null, n?: number }} CellInfo */
/** @typedef {HTMLElement & { _t?: CellInfo }} Cell */

// [umbrella, label, colour, [[dataset, metric, lowIsGood, opts], ...]]: a row shows while its dataset has data in or near the window.
// opts: name (row label), unit, sum (add these metrics of the same dataset day by day), covers (hover shows the posters watched),
//   strava (a day's miles = max(phone, Strava hikes that day), as on PCT//PREP; fills days the phone export hasn't reached)
// Dec 1 2026: exercise minutes, heart rate, flights, texts and screen time are off; movies + TV are one row.
/** @type {[string, string, string, [string, string, number?, RowOpts?][]][]} */
const UMB = [
  ['fitness', 'Fitness', '#3ff0ff', [['move', 'steps'], ['move', 'miles', 0, { strava: true }], ['move', 'elev'], ['lifting', 'sessions'], ['lifting', 'volume'], ['trail', 'log_miles']]],
  ['health', 'Health', '#ff4d6d', [['body', 'sleep_h'], ['breath', 'rounds', 0, { name: 'Wim Hof' }], ['breath', 'avg_hold'], ['water', 'liters']]],
  ['media', 'Media', '#ff3fb4', [['music', 'minutes'], ['watch', 'movies', 0, { name: 'Movies & TV', unit: 'watched', sum: ['movies', 'episodes'], covers: true }], ['calls', 'minutes'],
    ['photos', 'items', 0, { name: 'Photography' }], ['writing', 'words', 0, { name: 'Writing' }], ['games', 'score', 0, { name: 'Daily games' }], ['fortnite', 'wins']]],
];
/** A row's line: one metric, or several of the same dataset added day by day (a day with none of them stays empty). */
/** @param {string} d @param {string} m @param {RowOpts} [o] @returns {RowLine} */
function lineFor(d, m, o) {
  const L = /** @type {Line} */ (asLine(d, m));   // rowsFor only asks for metrics that exist
  if (o && o.strava) return withStrava(L);
  if (!o || !o.sum) return L;
  const Ls = /** @type {Line[]} */ (o.sum.map((k) => asLine(d, k)).filter(Boolean));
  const v = Array.from(L.v, (_, i) => { /** @type {number | null} */ let s = null; for (const x of Ls) { const y = x.v[i]; if (y != null) s = (s || 0) + y; } return s; });
  return { ...L, v, unit: o.unit || L.unit, name: o.name || L.name, agg: 'sum' };
}
/** @type {Activities | null} */
let ACTS = null;   // pct-training/data/activities.json, loaded with the page
/** Miles with Strava folded in: each day is the larger of the phone's miles and that day's Strava hikes (src marks the days Strava set). */
/** @param {Line} L @returns {RowLine} */
function withStrava(L) {
  const A = ACTS && ACTS.activities; if (!A || !A.length) return L;
  /** @type {Map<number, number>} */
  const by = new Map(); for (const a of A) { const i = dayIndex(a.date); by.set(i, (by.get(i) || 0) + (a.miles || 0)); }
  const last = Math.max(L.off + L.n - 1, ...by.keys()), n = last - L.off + 1, /** @type {(number | null)[]} */ v = new Array(n).fill(null), /** @type {Set<number>} */ src = new Set();
  for (let k = 0; k < n; k++) { const p = k < L.n ? L.v[k] : null, st = by.get(L.off + k); v[k] = p;
    if (st != null && (p == null || st > p)) { v[k] = Math.round(st * 100) / 100; src.add(L.off + k); } }
  return { ...L, n, v, src };
}
// The day page drops the same rows and uses the same names.
const DAY_HIDE = new Set(['exercise:minutes', 'move:flights', 'body:resting_hr', 'body:walking_hr', 'body:hrv', 'body:hr_low', 'body:hr_high', 'phone:texts', 'phone:texts_out', 'watch:minutes', 'breath:sessions']);
/** @type {Record<string, string>} */
const DAY_NAME = { 'breath:rounds': 'Wim Hof rounds', 'writing:words': 'Writing', 'photos:items': 'Photography', 'games:score': 'Daily games score' };
/** @type {Record<string, string>} */
const CLUSTER = { move: 'fitness', exercise: 'fitness', lifting: 'fitness', trail: 'fitness', body: 'health', breath: 'health', water: 'health', astro: 'sky', moon: 'sky' };
/** @type {Record<string, string>} */
const UMB_C = { fitness: '#3ff0ff', health: '#ff4d6d', media: '#ff3fb4', sky: '#c7a6ff' };
/** @type {[Scale, string][]} */
const SCALES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
const CORE = ['move', 'body', 'exercise'];   // the trackers that set "the data's last day"

/** @param {number} i @param {number} k */
const addMonths = (i, k) => { const t = new Date(Date.parse(iso(i)) ); t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() + k); return dayIndex(t.toISOString().slice(0, 10)); };
/** @param {number} i */
const monthStart = (i) => dayIndex(iso(i).slice(0, 8) + '01');
/** @param {number} i */
const monthEnd = (i) => addMonths(monthStart(i), 1) - 1;
const lastData = () => Math.min(today, Math.max(...CORE.filter((k) => DS[k]).map((k) => DS[k].end)));

/** The default view: this month once it has a week of data, else the last whole Sunday–Saturday week. */
/** @returns {View} */
function defaultView() {
  const e = lastData();
  if (e - monthStart(e) + 1 >= 7) return { scale: 'month', at: monthStart(e) };
  const sat = weekStart(e) + 6 === e ? e : weekStart(e) - 1;
  return { scale: 'week', at: sat - 6 };
}
/** @returns {View} */
function parse() {
  const [, sc, d] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (!SCALES.some((s) => s[0] === sc) || !/^\d{4}-\d\d-\d\d$/.test(d || '')) return defaultView();
  return { scale: /** @type {Scale} */ (sc), at: dayIndex(d) };
}
/** @param {Scale} scale @param {number} at */
const go = (scale, at) => { location.hash = `#now/${scale}/${iso(at)}`; };

/** The window for a scale and anchor: { a, b, cols: [{a, b, head, sub, zoom}], label, step(±1) → new anchor }
    @param {Scale} scale @param {number} at @returns {Win} */
function windowOf(scale, at) {
  if (scale === 'week') { const a = weekStart(at); return { a, b: a + 6, label: `${dateLabel(a)} – ${dateLabel(a + 6)}`,
    cols: [...Array(7)].map((_, k) => ({ a: a + k, b: a + k, head: DOW_LONG[k].slice(0, 3), sub: String(+iso(a + k).slice(8)), zoom: ['day', a + k] })), step: (s) => a + 7 * s }; }
  if (scale === 'month') { const a = monthStart(at), b = monthEnd(at); return { a, b, label: `${MONTHS[+iso(a).slice(5, 7) - 1]} ${iso(a).slice(0, 4)}`,
    cols: [...Array(b - a + 1)].map((_, k) => ({ a: a + k, b: a + k, head: String(k + 1), sun: (weekStart(a + k) === a + k), zoom: ['day', a + k] })), step: (s) => addMonths(a, s) }; }
  if (scale === 'quarter') { const b = weekStart(at) + 6, a = b - 13 * 7 + 1; return { a, b, label: `${dateLabel(a)} – ${dateLabel(b)}`,
    cols: [...Array(13)].map((_, k) => { const s = a + 7 * k; return { a: s, b: s + 6, head: `${MON[+iso(s).slice(5, 7) - 1]} ${+iso(s).slice(8)}`, zoom: ['week', s] }; }), step: (s) => at + 91 * s }; }
  if (scale === 'year') { const b = monthEnd(at), a = addMonths(monthStart(at), -11); return { a, b, label: `${MON[+iso(a).slice(5, 7) - 1]} ${iso(a).slice(0, 4)} – ${MON[+iso(b).slice(5, 7) - 1]} ${iso(b).slice(0, 4)}`,
    cols: [...Array(12)].map((_, k) => { const s = addMonths(a, k); return { a: s, b: monthEnd(s), head: MON[+iso(s).slice(5, 7) - 1], zoom: ['month', s] }; }), step: (s) => addMonths(monthStart(at), 12 * s) }; }
  return { a: at, b: at, label: dateLabel(at), cols: [], step: (s) => at + s };
}

// ---------------------------------------------------------------- numbers
/** Per-day value of a line over [a, b]: the mean of the days with data (a sum metric's daily rate, a mean metric's average).
    @param {Line} L @param {number} a @param {number} b @returns {Val | null} */
function val(L, a, b) {
  const lo = Math.max(a, L.off), hi = Math.min(b, L.off + L.n - 1, today); let s = 0, c = 0;
  for (let i = lo; i <= hi; i++) { const x = L.v[i - L.off]; if (x != null) { s += x; c++; } }
  const cov = Math.max(0, Math.min(b, today) - a + 1);
  return c ? { v: s / c, cnt: c, cov, thin: cov > 1 && c < needDays(cov) } : null;
}
/** Same-length stretches in the 365 days before A (stepping about a seventh of their length), as the usual to rank against.
    @param {Line} L @param {number} A @param {number} len */
function pool(L, A, len) {
  /** @type {number[]} */
  const out = [], step = len === 1 ? 1 : Math.max(1, Math.round(len / 7));
  for (let s = A - 365; s + len - 1 <= A - 1; s += step) { const r = val(L, s, s + len - 1); if (r && !r.thin) out.push(r.v); }
  return out;
}
/** @type {Map<string, number[] | null>} */
const POOLS = new Map();
/** The pool for a row and window, cached; null when under 7 stretches qualify. @param {Line} L @param {string} key @param {number} A @param {number} len
    @returns {number[] | null} */
function poolFor(L, key, A, len) {
  const k = `${key}|${A}|${len}`, hit = POOLS.get(k); if (hit !== undefined) return hit;
  /** @type {number[] | null} */
  let p = pool(L, A, len);
  if (p.length < 20) { /** @type {number[]} */ const fwd = []; for (let s = Math.max(L.off, A - 365); s + len - 1 <= Math.min(today, A + 365); s += Math.max(1, Math.round(len / 7))) { const r = val(L, s, s + len - 1); if (r && !r.thin) fwd.push(r.v); } p = fwd.length > p.length ? fwd : p; }
  if (p.length < 7) p = null;
  POOLS.set(k, p); return p;
}
/** @param {number | null | undefined} v @param {number[] | null} p @param {boolean} low */
const score = (v, p, low) => { if (v == null || !p) return null; const s = percentile(v, p); return s == null ? null : low ? 100 - s : s; };
/** @param {Line} L @param {number | null | undefined} v */
const fmtV = (L, v) => v == null ? '—' : L.clock ? clockLabel(v) : num(v, '').trim();
/** @param {Line} L @param {boolean} perDay */
const unitOf = (L, perDay) => L.clock ? '' : L.unit + (perDay && L.agg !== 'mean' ? ' a day' : '');
// colour: the umbrella's hue mixed into the panel by score (0 → 10%, 100 → 100%)
/** @param {number} s */
const share = (s) => Math.round(10 + (s / 100) * 90);
/** @param {string} c @param {number} s */
const mix = (c, s) => { const p = share(s) / 100, a = hex(c), b = hex('#0d0b1c'); return `rgb(${a.map((x, i) => Math.round(x * p + b[i] * (1 - p))).join(',')})`; };   // = color-mix in srgb; spelled out so inkOn sees the same colour
/** Dark text on a light cell, light text on a dark one: by the mixed colour's lightness, not the score (cyan is light long before red is). */
const lum = (/** @type {string} */ h) => { const n = parseInt(h.slice(1), 16), f = (/** @type {number} */ x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
/* The cell's real colour is mixed in sRGB (like color-mix), and the ink is black or white, whichever reads better. */
/** @param {string} h @returns {number[]} */
const hex = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/** @param {number[]} rgb */
const lumRGB = ([r, g, b]) => { const f = (/** @type {number} */ x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
/** @param {string} c @param {number} s @param {boolean} [thin] */
const inkOn = (c, s, thin) => { const p = (share(s) / 100) * (thin ? 0.5 : 1),   // thin cells sit under a 50% panel veil (index.html)
    a = hex(c), b = hex('#0d0b1c'), L = lumRGB(a.map((x, i) => x * p + b[i] * (1 - p)));
  return L > 0.179 ? '#000' : '#fff'; };   // black or white: at least 4.58:1 on any cell (void/ink fall short on mid-tones)
/** One number style per row: whole numbers when the row's values are whole or ≥ 100, else one decimal (phones: 21k for 5-digit values). */
/** @param {(number | null | undefined)[]} xs */
const decOf = (xs) => xs.every((x) => x == null || Number.isInteger(x) || Math.abs(x) >= 100) ? 0 : 1;
/** @param {Line} L @param {number} v @param {number} dec */
const fmtCell = (L, v, dec) => L.clock ? clockLabel(v) : v === 0 ? '0' : innerWidth <= 640 && Math.abs(v) >= 10000 ? Math.round(v / 1000) + 'k' : v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

/** @param {Win} W */
function rowsFor(W) {
  /** @type {{ uid: string, uname: string, color: string, rows: Row[] }[]} */
  const out = [];
  for (const [uid, uname, color, ms] of UMB) {
    const rows = ms.filter(([d, m]) => DS[d] && DS[d].grain === 'day' && metricOf(d, m) && DS[d].end >= W.a && DS[d].from <= Math.min(W.b, today))
      .map(([d, m, low, o]) => ({ d, m, low: !!low, L: lineFor(d, m, o), ds: DS[d], name: (o && o.name) || /** @type {import('../types.js').Metric} */ (metricOf(d, m)).name, covers: !!(o && o.covers) }));
    if (rows.length) out.push({ uid, uname, color, rows });
  }
  return out;
}

// ---------------------------------------------------------------- heatmap
/** @param {View} view @param {Win} W */
function heatmap(view, W) {
  const len1 = W.cols[0].b - W.cols[0].a + 1, groups = rowsFor(W), N = W.cols.length, end = lastData();
  const wLen = Math.max(1, Math.min(W.b, today) - W.a + 1);
  const grid = el('div', { className: 'hm' + (N > 20 ? ' dense' : ''), style: `--n:${N}`, role: 'group', 'aria-label': `Momentum heatmap, ${W.label}. Arrow keys move between cells, Enter zooms in.` });
  // header
  grid.append(el('div', { className: 'hm-corner' }), ...W.cols.map((c, k) => el('button', { type: 'button', className: 'hm-head' + (c.sun ? ' sun' : '') + (c.a > today ? ' future' : ''), 'data-k': k,
    title: c.a === c.b ? dateLabel(c.a) : `${dateLabel(c.a)} – ${dateLabel(c.b)}`, onclick: () => go(...c.zoom) }, [c.sub ? el('small', { text: c.head }) : null, c.sub || c.head])),
  el('div', { className: 'hm-sh v', text: 'a day' }), el('div', { className: 'hm-sh', text: 'total' }));
  const colScores = W.cols.map(() => /** @type {number[]} */ ([])), /** @type {number[]} */ winScores = [];
  /** @type {HTMLElement[]} */ const body = [];
  /** @type {[HTMLElement, string, number[][]][]} */ const waves = [];
  for (const g of groups) {
    const lab = el('span', { className: 'hm-umb-l', text: g.uname });
    if (g.uid === 'media') { const idle = 'Play 15-second blurbs of the most played songs in this stretch, quietly', np = el('small', { className: 'hm-np', 'aria-live': 'polite' }),
      b = el('button', { type: 'button', className: 'hm-play', text: '▶', title: idle, 'aria-label': idle, 'aria-pressed': 'false', onclick: () => playBlurbs(b, np, W.a, Math.min(W.b, today)) });
      lab.append(b, np); }
    const umb = el('div', { className: 'hm-umb', style: `--c:${g.color}` }, [lab]), gs = W.cols.map(() => /** @type {number[]} */ ([]));
    body.push(umb); waves.push([umb, g.uid, gs]);
    for (const r of g.rows) {
      const key = r.d + ':' + r.m, P = poolFor(r.L, key, W.a, len1);
      const xs = W.cols.map((c) => c.a > today ? null : val(r.L, c.a, c.b)), dec = decOf(xs.map((x) => x && x.v));
      const cells = W.cols.map((c, k) => {
        if (c.a > today) return el('div', { className: 'hm-c future' });
        const x = xs[k], s = x ? score(x.v, P, r.low) : null;
        if (x && s != null && !x.thin) { colScores[k].push(s); gs[k].push(s); }
        const cl = 'hm-c' + (!x ? ' none' : x.v === 0 && !r.low ? ' zero' : '') + (x && x.thin ? ' thin' : '');
        const cell = /** @type {Cell} */ (el('div', { className: cl, 'data-k': k, 'data-r': key, style: x && s != null && x.v !== 0 ? `background:${mix(g.color, s)};color:${inkOn(g.color, s, x.thin)}` : '' },
          view.scale === 'week' && x ? [el('span', { text: fmtCell(r.L, x.v, dec) })] : []));
        cell._t = { c, x, s, r }; cell.tabIndex = -1; cell.setAttribute('role', 'button');
        cell.setAttribute('aria-label', `${view.scale === 'week' && x ? fmtCell(r.L, x.v, dec) + ' · ' : ''}${c.a === c.b ? dateLabel(c.a) : `${dateLabel(c.a)} – ${dateLabel(c.b)}`}, ${r.name}: ${x ? fmtV(r.L, x.v) + ' ' + unitOf(r.L, c.a !== c.b) : 'no data'}${s == null ? '' : `, percentile ${Math.round(r.low ? 100 - s : s)}`}`);
        return cell;
      });
      // the row's own window: per-day value, its rank among same-length stretches, and the change on the window before
      const w = val(r.L, W.a, W.a + wLen - 1), wp = w && !w.thin ? score(w.v, poolFor(r.L, key, W.a, wLen), r.low) : null;
      if (wp != null) winScores.push(wp);
      const stale = r.ds.end < Math.min(W.b, end);
      body.push(el('div', { className: 'hm-lab' + (stale ? ' stale' : ''), title: `${r.ds.name} · ${r.name}${r.low ? ' (lower reads bright)' : ''}${stale ? ` · data through ${dateLabel(r.ds.end)}` : ''}` },
        [el('span', { text: r.name }), r.low ? el('i', { text: '↓', 'aria-label': 'lower reads bright' }) : null]),
      ...cells,
      el('div', { className: 'hm-v', title: wp != null ? `${Math.round(wp)}th percentile of ${wLen}-day stretches in the year before` : '' }, [fmtV(r.L, w && w.v), el('small', { text: unitOf(r.L, true) })]),
      totalCell(r, W.a, Math.min(W.b, today)));
    }
  }
  // the overall row: every tracker's score for that column, averaged
  const avg = (/** @type {number[]} */ xs) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
  const overall = [el('div', { className: 'hm-lab all', text: 'Momentum' }), ...colScores.map((xs, k) => { const s = avg(xs), c = W.cols[k];
    const e = /** @type {Cell} */ (el('div', { className: 'hm-c all' + (c.a > today ? ' future' : s == null ? ' none' : ''), 'data-k': k, style: s == null ? '' : `background:${mix('#dcd8ff', s)};color:${inkOn('#dcd8ff', s)}` }, view.scale === 'week' && s != null ? [el('span', { text: Math.round(s) })] : []));
    e._t = { c, all: s, n: xs.length }; if (c.a <= today) { e.tabIndex = -1; e.setAttribute('role', 'button'); e.setAttribute('aria-label', `${view.scale === 'week' && s != null ? Math.round(s) + ' · ' : ''}${c.a === c.b ? dateLabel(c.a) : `${dateLabel(c.a)} – ${dateLabel(c.b)}`}, Momentum: ${s == null ? 'no data' : Math.round(s) + ' of 100'}`); } return e; }),
  el('div', { className: 'hm-v', text: winScores.length ? Math.round(/** @type {number} */ (avg(winScores))) : '—' }), el('div', { className: 'hm-d', text: '' })];
  grid.append(...(SHOW_MOMENTUM ? overall : []), ...body);
  const live = W.cols.filter((c) => c.a <= today).length;
  const seas = view.scale === 'year' ? W.cols.map((c) => SEASON[SEASON_OF[+iso(c.a).slice(5, 7) - 1]]) : null;   // Year view: the ridge and the hiker take the season's hue
  for (const [umb, uid, gs] of waves) { const s = wave(uid, gs.map((xs) => avg(xs)), N, live, uid === 'fitness' ? seas : null); if (s) umb.append(s); }
  // tooltip + zoom; the Movies & TV row opens a poster strip instead, which the pointer can move into and click
  /** The cell under an event, if any. @param {Event} ev @returns {Cell | null} */
  const cellOf = (ev) => (ev.target instanceof Element ? ev.target.closest('.hm-c') : null);
  /** @param {Cell | null} cell @param {{ clientX: number, clientY: number }} ev @param {boolean} [keys] */
  const tip = (cell, ev, keys) => { const t = cell?._t; if (!cell || !t) { eTipOff(); return; }
    const when = t.c.a === t.c.b ? dateLabel(t.c.a) : `${dateLabel(t.c.a)} – ${dateLabel(t.c.b)}`;
    if ('all' in t) { eTipAt(ev, `<b>${when}</b><div><span>Momentum</span><span>${t.all == null ? '—' : Math.round(t.all)} / 100</span></div><div><span>Trackers</span><span>${t.n}</span></div>`); return; }
    const r = /** @type {Row} */ (t.r);   // every cell but Momentum's has its row
    if (!keys && r.covers && coversPop(cell, t, when)) { eTipOff(); return; }
    const x = t.x;
    eTipAt(ev, `<b>${when}</b><div><span>${r.name}</span><span>${x ? fmtV(r.L, x.v) + ' ' + unitOf(r.L, t.c.a !== t.c.b) : 'no data'}</span></div>` +
      (x && t.c.a !== t.c.b ? `<div><span>Days with data</span><span>${x.cnt} of ${x.cov}</span></div>` : '') +
      (x && r.L.src && t.c.a === t.c.b && r.L.src.has(t.c.a) ? '<div><span>Source</span><span>Strava</span></div>' : '') +
      `<div><span>Percentile vs the year before</span><span>${t.s == null ? '—' : Math.round(r.low ? 100 - t.s : t.s)}</span></div>`); };
  grid.addEventListener('mousemove', (ev) => tip(cellOf(ev), ev));
  // keyboard: one tab stop for the whole grid (roving tabindex); arrows move by cell and row, Enter/Space zooms in
  const keyCells = () => /** @type {Cell[]} */ ([...grid.querySelectorAll('.hm-c[tabindex]')]);
  const first = keyCells()[0]; if (first) first.tabIndex = 0;
  grid.addEventListener('focusin', (ev) => { const cell = cellOf(ev); if (!cell) return;
    for (const c of keyCells()) if (c.tabIndex === 0 && c !== cell) c.tabIndex = -1; cell.tabIndex = 0;
    const r = cell.getBoundingClientRect(); tip(cell, { clientX: r.right, clientY: r.bottom }, true); });
  grid.addEventListener('focusout', (ev) => { if (!(ev.relatedTarget instanceof Node && grid.contains(ev.relatedTarget))) eTipOff(); });
  grid.addEventListener('keydown', (ev) => { const cell = cellOf(ev); if (!cell) return;
    if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); cell.click(); return; }
    if (ev.key === 'Escape') { eTipOff(); return; }
    const all = keyCells(), k = Number(cell.dataset.k), /** @type {Cell[][]} */ rows = [];
    for (const c of all) { const last = rows[rows.length - 1]; if (last && Number(c.dataset.k) > Number(last[last.length - 1].dataset.k)) last.push(c); else rows.push([c]); }
    const ri = rows.findIndex((r) => r.includes(cell)), row = rows[ri], ci = row.indexOf(cell);
    const near = (/** @type {Cell[] | undefined} */ r) => r && r.reduce((b, c) => Math.abs(Number(c.dataset.k) - k) < Math.abs(Number(b.dataset.k) - k) ? c : b);
    const to = /** @type {Record<string, Cell | undefined>} */ ({ ArrowLeft: row[ci - 1], ArrowRight: row[ci + 1], ArrowUp: near(rows[ri - 1]), ArrowDown: near(rows[ri + 1]), Home: row[0], End: row[row.length - 1] })[ev.key];
    if (to) { ev.preventDefault(); to.focus(); } });
  grid.addEventListener('mouseleave', () => { eTipOff(); popLater(); });
  grid.addEventListener('mouseover', (ev) => { if (!cellOf(ev)?._t?.r?.covers) popLater(); });
  grid.addEventListener('click', (ev) => { const t = cellOf(ev)?._t; if (t && t.c.a <= today) { eTipOff(); popOff(); go(...t.c.zoom); } });
  return grid;
}

// ---------------------------------------------------------------- window totals (right-hand column)
/** @param {number} v */
const fmtT = (v) => Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v).toLocaleString('en-US') : v.toFixed(1);
/** @param {Line | undefined} L @param {number} a @param {number} b @returns {number | null} */
const sumOf = (L, a, b) => { let s = 0, c = 0; if (!L) return null; for (let i = Math.max(a, L.off); i <= Math.min(b, L.off + L.n - 1); i++) { const x = L.v[i - L.off]; if (x != null) { s += x; c++; } } return c ? s : null; };
/** The window's total for a row: its sum, plus a second figure where one belongs (miles with a pack, calls, movies vs episodes).
    Mean metrics with no sensible sum: average hold becomes time held (rounds × average hold), sleep adds up hours.
    @param {Row} r @param {number} a @param {number} b */
function totalCell(r, a, b) {
  const key = r.d + ':' + r.m; /** @type {string | null} */ let big = null, small = '';
  const R = key === 'breath:avg_hold' && asLine('breath', 'rounds'), H = asLine('breath', 'avg_hold');
  if (R && H) {
    let t = 0, c = 0;
    for (let i = a; i <= b; i++) { const x = R.v[i - R.off], y = H.v[i - H.off]; if (x != null && y != null && i >= R.off) { t += x * y; c++; } }
    if (c) { big = fmtT(t / 60); small = 'min held'; }
  } else if (r.d === 'watch' && r.L.agg === 'sum' && r.name === 'Movies & TV') {
    const m = sumOf(asLine('watch', 'movies'), a, b), e = sumOf(asLine('watch', 'episodes'), a, b);
    if (m != null || e != null) { big = fmtT((m || 0) + (e || 0)); small = `${fmtT(m || 0)} movies · ${fmtT(e || 0)} ep`; }
  } else if (r.L.agg === 'sum' || key === 'body:sleep_h') {
    const t = sumOf(r.L, a, b); if (t != null) { big = fmtT(t); small = r.L.unit; }
    if (t != null && key === 'move:miles' && ACTS) { const ld = ACTS.activities.filter((x) => (x.pack_lb || 0) > 0 && dayIndex(x.date) >= a && dayIndex(x.date) <= b).reduce((s, x) => s + x.miles, 0);
      if (ld) small = `mi · ${fmtT(ld)} loaded`; }
    if (t != null && key === 'calls:minutes') { const n = sumOf(asLine('calls', 'calls'), a, b); if (n) small = `${r.L.unit} · ${fmtT(n)} calls`; }
  } else { const t = val(r.L, a, b); if (t) { big = fmtV(r.L, t.v); small = `${unitOf(r.L, false)} avg`.trim(); } }
  return el('div', { className: 'hm-d', title: big == null ? '' : `${big} ${small}` }, big == null ? ['—'] : [big, el('small', { text: small })]);
}

// ---------------------------------------------------------------- section waveforms
/* One small trace per section in its header row, over the day columns: height = the section's average score that column
   (the same percentiles as the cells, so no log needed). Fitness draws a ridge line, Health a heartbeat, Media a voice-note
   waveform. A blip of light runs along Health and Media every BEAT seconds; on Fitness Stickyphus pushes a boulder along the
   ridge, one column per BEAT, so he covers a day in the time the heartbeat crosses the whole window. Under
   prefers-reduced-motion the blips are hidden and he stands on the latest day with his boulder. Empty columns stay flat. */
const BEAT = 6;
const SHOW_MOMENTUM = false;   // Dec 3 2026: the Momentum row (average of every tracker's percentile) is off until it's better defined
let GID = 0;
/** @type {Record<string, string>} */
const SEASON = { winter: '#bfe3ff', spring: '#7dff9a', summer: '#ffd84a', fall: '#ff8a3d' };
const SEASON_OF = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'fall', 'fall', 'fall', 'winter'];   // by month
const FH = 24;   // the Fitness ridge is drawn taller (24 units ≈ 24 px) so the climbs read   // seconds for the blip to cross the window (matches hm-blip in index.html)
const WH = 14;   // drawing units; the svg is as tall as the header row
/** @param {number} k @param {number} j */
const jit = (k, j) => { const x = Math.sin(k * 12.9898 + j * 78.233) * 43758.5453; return x - Math.floor(x); };   // fixed per column, so the trace doesn't jump between renders
/** @param {string} uid @param {(number | null)[]} S @param {number} N @param {number} live @param {string[] | null} seas */
function wave(uid, S, N, live, seas) {
  // scaled to this window's own range so a quiet stretch still shows its shape (floor 25%, so the lowest column isn't flat)
  const xs = /** @type {number[]} */ (S.slice(0, live).filter((v) => v != null)); if (!xs.length) return null;
  const lo = Math.min(...xs), hi = Math.max(...xs), f = (/** @type {number | null} */ v) => v == null ? 0 : 0.25 + 0.75 * (hi > lo ? (v - lo) / (hi - lo) : 0.6);
  // drawn in a 600-wide box (about one unit per pixel on a laptop), so beats and bars keep their size at every scale
  const VW = 600, U = VW / N, end = live * U, p1 = (/** @type {number} */ v) => v.toFixed(1);
  let path = '', track = '', fill = '';
  /** The Fitness ridge as [x, y] points (drawing units), for placeHikers. @type {[number, number][]} */
  let Q = [];
  if (uid === 'fitness') {   // ridge: each column's score is a summit, a saddle between, a jagged shoulder; runs edge to edge so he never walks on air
    const g = (/** @type {number | null} */ v) => v == null ? 0.04 : 0.06 + 0.94 * Math.pow(hi > lo ? (v - lo) / (hi - lo) : 0.6, 1.35);   // steeper than the other traces: low days sink, big days peak
    /** @type {[number, number][]} */ const P = [[0, g(S[0])]];
    for (let k = 0; k < live; k++) { const h = g(S[k]), n = k + 1 < live ? g(S[k + 1]) : h;
      P.push([k * U + U * 0.22, h * 0.82 + 0.05 * jit(k, 2)], [k * U + U * 0.5, h], [k * U + U * 0.66, h * 0.9], [k * U + U, Math.min(h, n) * (0.45 + 0.3 * jit(k, 1))]); }
    P[P.length - 1][1] = g(S[live - 1]) * 0.7;
    Q = P.map(([x, h]) => [x, FH - 0.6 - Math.max(0, Math.min(1, h)) * (FH - 1.5)]);
    path = track = 'M' + Q.map(([x, y]) => `${p1(x)},${p1(y)}`).join(' L');
    fill = path + ` L${p1(Q[Q.length - 1][0])},${FH} L${p1(Q[0][0])},${FH} Z`;
  } else if (uid === 'health') {   // ECG: one beat per column centred in it, the QRS spike sized by the score
    const b = WH * 0.62; track = `M0,${b}`;
    for (let k = 0; k < live; k++) { const c = k * U + U / 2, a = S[k] == null ? 0 : 1.5 + f(S[k]) * (b - 1.5);
      track += a ? ` L${p1(c - 4.5)},${b} Q${p1(c - 3.7)},${b - 1.4} ${p1(c - 2.9)},${b} L${p1(c - 1.6)},${b} L${p1(c - 1)},${b + 1.2} L${p1(c - 0.3)},${p1(b - a)} L${p1(c + 0.4)},${p1(b + a * 0.35 + 1)} L${p1(c + 1)},${b} Q${p1(c + 2.6)},${b - 1.8} ${p1(c + 4.2)},${b} L${p1(k * U + U)},${b}` : ` L${p1(k * U + U)},${b}`; }
    path = track;
  } else {   // voice note: thin bars every ~4 units, mirrored round the centre, envelope = the score with a little fixed jitter
    const c = WH / 2, nb = Math.max(1, Math.round(U / (innerWidth <= 640 ? 11 : 4)));   // phones squeeze 600 units into ~180 px
    track = `M0,${c} L${p1(end)},${c}`;
    for (let k = 0; k < live; k++) for (let j = 0; j < nb; j++) { const x = k * U + (j + 0.5) * (U / nb), h = S[k] == null ? 0.4 : 0.6 + f(S[k]) * (c - 1) * (0.55 + 0.45 * jit(k, j));
      path += `M${p1(x)},${p1(c - h)} L${p1(x)},${p1(c + h)} `; }
  }
  // seasons: a gradient through each column's season colour (stops at column centres), used for the ridge line and its fill
  const gid = seas ? `hm-seas-${++GID}` : null;
  const defs = seas ? svg('defs', {}, [svg('linearGradient', { id: gid, gradientUnits: 'userSpaceOnUse', x1: 0, x2: VW, y1: 0, y2: 0 },
    seas.map((c, k) => svg('stop', { offset: ((k + 0.5) / N).toFixed(4), 'stop-color': c })))]) : null;
  const S2 = svg('svg', { class: `hm-wave ${uid}${seas ? ' seas' : ''}`, viewBox: `0 0 ${VW} ${uid === 'fitness' ? FH : WH}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [
    defs,
    fill ? svg('path', { class: 'fl', d: fill, style: seas ? `fill:url(#${gid});fill-opacity:.22` : null }) : null,
    svg('path', { class: 'tr', d: path, 'vector-effect': 'non-scaling-stroke', style: seas ? `stroke:url(#${gid})` : null }),
    uid === 'fitness' ? null : svg('path', { class: 'blip', d: track, pathLength: 100 })]);
  const box = el('div', { className: 'hm-wavebox' }, [S2]);
  if (uid === 'fitness') { box.classList.add('ridge'); const h = hiker(), rock = boulder(), ride = el('div', { className: 'hm-ride', 'aria-hidden': 'true' }), mood = el('div', { className: 'hm-mood', 'aria-hidden': 'true' });
    box.append(rock, h, ride, mood); HIKERS.push({ h, rock, ride, mood, box, Q, VW, live, U, seas, t0: performance.now(), st: 'walk' }); startHikers(); }
  return box;
}

// ---------------------------------------------------------------- Stickyphus on the Fitness ridge
/* He pushes a boulder along the ridge left to right, a day per BEAT; it rolls as it goes. Steep climbs: he leans hard into
   it and steps slow; descents: quick short steps. At the latest day the boulder gets away from him and rolls all the way
   back down to the start while he shows a mood; then he gets back some other way (bus, cab, train, plane, running, pogo
   stick) and starts pushing again. */
/** One ridge's walker: his elements, the ridge, and where he is in his loop (walk → mood → ride → walk).
 * @typedef {{ h: HTMLElement, rock: HTMLElement, ride: HTMLElement, mood: HTMLElement, box: HTMLElement, Q: [number, number][], VW: number,
 *   live: number, U: number, seas: string[] | null, t0: number, st: 'walk' | 'mood' | 'ride', mode?: string[] }} Hiker */
/** @type {Hiker[]} */
const HIKERS = []; let hikeRAF = 0;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOODS = ['😤', '😮‍💨', '😩', '🥵', '😅', '🫠', '😑', '🙃'];
const RIDES = [['bus', '🚌'], ['cab', '🚕'], ['train', '🚆'], ['plane', '✈️'], ['run', ''], ['pogo', ''], ['bike', '🚲'], ['skate', '🛹']];
const MOOD_S = 1.4, RIDE_S = 3.2, ROLL_S = 1.8, ROCK = 9, GAP = 7;   // boulder diameter and how far ahead of him its centre sits, px
/** 12×14 px stick figure facing right: head, body, both arms straight out to push, two legs that swing (CSS). */
const hiker = () => el('div', { className: 'hm-hiker', 'aria-hidden': 'true' }, [el('div', { className: 'hk' }, [svg('svg', { viewBox: '0 0 12 14', width: 12, height: 14 }, [
  svg('circle', { cx: 6.4, cy: 2.4, r: 1.6 }),
  svg('path', { class: 'bd', d: 'M6.2,4.2 L6,9' }),
  svg('path', { class: 'arm', d: 'M6.2,5.2 L10.6,5.6' }), svg('path', { class: 'arm a2', d: 'M6.2,5.8 L10.4,6.8' }),
  svg('path', { class: 'leg l1', d: 'M6,9 L6,13.4' }), svg('path', { class: 'leg l2', d: 'M6,9 L6,13.4' })])])]);
/** The boulder: a lumpy grey stone with a crack and two pits so you can see it roll. */
const boulder = () => el('div', { className: 'hm-boulder', 'aria-hidden': 'true' }, [svg('svg', { viewBox: '-5 -5 10 10', width: ROCK, height: ROCK }, [
  svg('path', { class: 'rk', d: 'M-4.4,-1 Q-4.2,-4.3 -0.6,-4.5 Q3.6,-4.6 4.5,-0.8 Q4.8,3.6 0.6,4.5 Q-3.9,4.7 -4.4,-1 Z' }),
  svg('path', { class: 'ck', d: 'M-3.2,-1.6 Q-1.8,-1.1 -1.4,0.4' }), svg('circle', { class: 'ch', cx: 1.9, cy: 1.8, r: 0.9 }), svg('circle', { class: 'ch', cx: 1.2, cy: -2.6, r: 0.5 })])]);
/** Ridge height (drawing units) at x, from the polyline the trace was drawn with. */
/** @param {[number, number][]} Q @param {number} x @returns {number} */
const ridgeY = (Q, x) => { if (x <= Q[0][0]) return Q[0][1];
  for (let i = 1; i < Q.length; i++) if (x <= Q[i][0]) { const [x0, y0] = Q[i - 1], [x1, y1] = Q[i]; return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0 || 1); }
  return Q[Q.length - 1][1]; };
/** @template T @param {T[]} xs @returns {T} */
const pick = (xs) => xs[Math.floor(Math.random() * xs.length)];
/** @param {number} now */
function placeHikers(now) {
  const still = reduced();
  for (let i = HIKERS.length - 1; i >= 0; i--) {
    const H = HIKERS[i]; if (!H.box.isConnected) { HIKERS.splice(i, 1); continue; }
    const r = H.box.getBoundingClientRect(); if (!r.width) continue;
    const W = H.live * H.U, toPx = (/** @type {number} */ x) => (x / H.VW) * r.width, yPx = (/** @type {number} */ x) => (ridgeY(H.Q, x) / FH) * r.height;
    const at = (/** @type {number} */ x, dy = 0, flip = false) => { H.h.style.transform = `translate(${(toPx(x) - 6).toFixed(1)}px, ${(yPx(x) - 13.5 + dy).toFixed(1)}px)`; H.h.classList.toggle('flip', flip); };
    // the boulder sits on the ridge GAP px ahead of him; it turns by the distance it has rolled (arc = r × angle)
    const gapU = (GAP / r.width) * H.VW, endX = W - gapU;
    const rockAt = (/** @type {number} */ bx) => { const px = toPx(bx), deg = (px / (ROCK / 2)) * (180 / Math.PI);
      H.rock.style.transform = `translate(${(px - ROCK / 2).toFixed(1)}px, ${(yPx(bx) - ROCK + 0.6).toFixed(1)}px) rotate(${deg.toFixed(0)}deg)`;
      if (H.seas) H.rock.style.setProperty('--c', H.seas[Math.min(H.live - 1, Math.max(0, Math.floor(bx / H.U)))]); };
    let el2 = (now - H.t0) / 1000;
    if (still) { at(endX); rockAt(W); H.h.className = 'hm-hiker push still'; continue; }
    if (H.st === 'walk' && el2 >= H.live * BEAT) { H.st = 'mood'; H.t0 = now; el2 = 0; H.mood.textContent = pick(MOODS); H.mood.style.transform = `translate(${(toPx(endX) - 8).toFixed(1)}px, ${(yPx(endX) - 24).toFixed(1)}px)`; H.mood.classList.add('on'); }
    if (H.st === 'mood' && el2 >= ROLL_S + MOOD_S) { H.st = 'ride'; H.t0 = now; el2 = 0; H.mood.classList.remove('on'); H.mode = pick(RIDES); H.ride.textContent = H.mode[1]; }
    if (H.st === 'ride' && el2 >= RIDE_S) { H.st = 'walk'; H.t0 = now; el2 = 0; H.ride.className = 'hm-ride'; }
    if (H.st === 'walk') {
      const x = (el2 / (H.live * BEAT)) * endX, dx = H.U * 0.06, slope = (yPx(x + gapU - dx) - yPx(x + gapU + dx)) / Math.max(1, toPx(2 * dx));   // + = uphill under the boulder, px per px
      H.h.className = 'hm-hiker push' + (slope > 0.35 ? ' climb' : slope < -0.35 ? ' down' : ''); at(x); rockAt(x + gapU);
      if (H.seas) H.h.style.setProperty('--c', H.seas[Math.min(H.live - 1, Math.floor(x / H.U))]);
    } else if (H.st === 'mood') {   // it gets away: rolls back down to the start, faster and faster, while he watches
      H.h.className = 'hm-hiker rest'; at(endX);
      const k = Math.min(1, el2 / ROLL_S); rockAt(gapU + (W - gapU) * (1 - k * k));
    }
    else {
      const k = el2 / RIDE_S, e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2, x = endX * (1 - e), m = (H.mode || RIDES[0])[0];   // ease in and out, right to left
      rockAt(gapU);   // the boulder waits for him at the bottom
      if (m === 'run' || m === 'pogo') { H.h.className = 'hm-hiker ' + m; at(x, m === 'pogo' ? -Math.abs(Math.sin(k * Math.PI * 9)) * 9 : 0, true); }
      else { H.h.className = 'hm-hiker gone';
        const y = m === 'plane' ? -14 - Math.sin(k * Math.PI) * 10 : r.height - 13;
        H.ride.className = 'hm-ride on ' + m; H.ride.style.transform = `translate(${(toPx(x) - 8).toFixed(1)}px, ${y.toFixed(1)}px)`; }
    }
  }
  if (HIKERS.length && !still) hikeRAF = requestAnimationFrame(placeHikers); else hikeRAF = 0;
}
function startHikers() { if (!hikeRAF) hikeRAF = requestAnimationFrame(placeHikers); }

// ---------------------------------------------------------------- Media: quiet blurbs of the window's most played songs
/* Off until the ▶ next to MEDIA is pressed. Counts STEP//SONG plays (step-song/data/plays-YYYY.json: day, second of day,
   seconds, track, class; skips and sleep audio left out) in the window, takes the top 5, and plays a 15-second preview of
   each at low volume. Previews come from Apple's public search (iTunes JSONP): the song and artist name are the only
   thing sent. Moving the window stops it. */
const SS0 = dayIndex('2016-01-01'), TOPN = 5, BLURB = 15, VOL = 0.18;
/** STEP//SONG's track table, [name, artist index, album, seconds, sleep] each (build_step_song.py tracks.json). @type {[string, number, string, number, number][] | null} */
let TRK = null;
/** @type {string[] | null} */
let ART = null;
/** Flat play lists by year: 5 numbers a play (day from 2016-01-01, second of day, seconds, track, class). @type {Record<number, number[] | null>} */
const PLAYS = {};
/** @type {Map<string, string | null>} */
const PREV = new Map();
/** @type {{ audio: HTMLAudioElement, btn: HTMLButtonElement, label: HTMLElement, timer: ReturnType<typeof setTimeout> | 0, alive: boolean, idle: string } | null} */
let PLAYER = null;
/** @param {string} u */
const ssLoad = (u) => loadJSON(u, { optional: true });
/** @param {number} a @param {number} b @returns {Promise<{ name: string, artist: string, plays: number }[]>} */
async function topSongs(a, b) {
  if (!TRK) { const [t, m] = await Promise.all([ssLoad('step-song/data/tracks.json'), ssLoad('step-song/data/meta.json')]); TRK = t; ART = m && m.artists; }
  if (!TRK) return [];
  const T = TRK, /** @type {Map<number, number>} */ n = new Map();
  for (let y = +iso(a).slice(0, 4); y <= +iso(b).slice(0, 4); y++) {
    if (!(y in PLAYS)) PLAYS[y] = await ssLoad(`step-song/data/plays-${y}.json`);
    const P = PLAYS[y]; if (!P) continue;
    for (let i = 0; i < P.length; i += 5) { const d = SS0 + P[i]; if (d < a || d > b || P[i + 4] >= 2) continue; n.set(P[i + 3], (n.get(P[i + 3]) || 0) + 1); }
  }
  return [...n].sort((x, y) => y[1] - x[1]).slice(0, TOPN).map(([t, c]) => ({ name: T[t][0], artist: (ART && ART[T[t][1]]) || '', plays: c }));
}
let jsonpN = 0;
/** A JSONP request (the iTunes search API has no CORS); null on error or after 6 s. @param {string} url @returns {Promise<any>} */
function jsonp(url) { return new Promise((ok) => { const cb = `__jsbvP${++jsonpN}`, sc = document.createElement('script'), w = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (window));
  const done = (/** @type {unknown} */ v) => { delete w[cb]; sc.remove(); clearTimeout(tm); ok(v); }, tm = setTimeout(() => done(null), 6000);
  w[cb] = done; sc.src = `${url}&callback=${cb}`; sc.onerror = () => done(null); document.head.append(sc); }); }
/** @param {{ name: string, artist: string }} s @returns {Promise<string | null>} */
async function previewOf(s) {
  const k = s.name + '|' + s.artist, hit = PREV.get(k); if (hit !== undefined) return hit;
  const r = await jsonp(`https://itunes.apple.com/search?media=music&entity=song&limit=5&term=${encodeURIComponent(`${s.name} ${s.artist}`)}`);
  /** @typedef {{ artistName?: string, previewUrl?: string }} ItunesHit */
  const lc = (/** @type {unknown} */ x) => String(x || '').toLowerCase();
  /** @type {ItunesHit | undefined} */
  const best = r && r.results && (r.results.find((/** @type {ItunesHit} */ x) => lc(x.artistName).includes(lc(s.artist).slice(0, 6))) || r.results[0]);
  const u = best && best.previewUrl || null; PREV.set(k, u); return u;
}
function stopBlurbs() { if (!PLAYER) return; PLAYER.alive = false; clearTimeout(PLAYER.timer); PLAYER.audio.pause(); PLAYER.audio.src = '';
  PLAYER.btn.textContent = '▶'; PLAYER.btn.setAttribute('aria-pressed', 'false'); PLAYER.btn.title = PLAYER.idle; PLAYER.label.textContent = ''; PLAYER = null; }
/** @param {HTMLButtonElement} btn @param {HTMLElement} label @param {number} a @param {number} b */
async function playBlurbs(btn, label, a, b) {
  if (PLAYER && PLAYER.btn === btn) { stopBlurbs(); return; }
  stopBlurbs();
  /** @type {NonNullable<typeof PLAYER>} */
  const P = PLAYER = { audio: new Audio(), btn, label, timer: 0, alive: true, idle: btn.title };
  P.audio.volume = VOL; btn.textContent = '■'; btn.setAttribute('aria-pressed', 'true'); btn.title = 'Stop'; label.textContent = 'finding songs…';
  const songs = await topSongs(a, b);
  if (!P.alive) return;
  if (!songs.length) { label.textContent = 'no plays in this stretch'; P.timer = setTimeout(stopBlurbs, 2500); return; }
  let played = 0;
  for (let i = 0; i < songs.length && P.alive; i++) {
    const s = songs[i], u = await previewOf(s); if (!P.alive) return; if (!u) continue; played++;
    label.textContent = `${i + 1}/${songs.length} ${s.name} · ${s.artist} · ${s.plays} play${s.plays === 1 ? '' : 's'}`;
    P.audio.src = u; P.audio.currentTime = 0;
    try { await P.audio.play(); } catch { label.textContent = 'press ▶ again to allow sound'; P.timer = setTimeout(stopBlurbs, 2500); return; }
    await new Promise((ok) => { P.timer = setTimeout(ok, BLURB * 1000); P.audio.onended = () => ok(undefined); });
  }
  if (!P.alive) return;
  if (!played) { label.textContent = 'no previews found'; P.timer = setTimeout(stopBlurbs, 2500); return; }
  stopBlurbs();
}

// ---------------------------------------------------------------- Movies & TV covers
/** @type {WatchTitles | null} */
let WT = null;
/** @type {(HTMLElement & { _cell?: Cell }) | null} */
let POP = null;
/** @type {ReturnType<typeof setTimeout> | undefined} */
let popT;
const popOff = () => { clearTimeout(popT); if (POP) { POP.remove(); POP = null; } };
const popLater = () => { clearTimeout(popT); popT = setTimeout(popOff, 220); };
/** @param {WatchTitle} t */
const review = (t) => '#movies/' + encodeURIComponent(t.id || t.t);   // movies.js opens that title's report card
/** @param {WatchTitle} t */
const poster = (t) => t.poster && t.poster.replace('/t/p/original/', '/t/p/w185/');
/** Days a title was on screen: build_watch_log.py writes 'days' as offsets from 'first' (one sitting: none). */
/** @param {WatchTitle} t */
const sittings = (t) => { const f = dayIndex(t.first); return t.days ? t.days.map((k) => f + k) : [f]; };
/** Titles watched between days a and b, most recent first. */
/** @param {number} a @param {number} b @returns {WatchTitle[]} */
const titlesIn = (a, b) => (WT ? WT.titles.map((t) => /** @type {[WatchTitle, number[]]} */ ([t, sittings(t).filter((i) => i >= a && i <= b)])).filter(([, h]) => h.length)
  .sort((x, y) => y[1][y[1].length - 1] - x[1][x[1].length - 1]).map(([t]) => t) : []);
/** @param {Cell} cell @param {CellInfo} t @param {string} when */
function coversPop(cell, t, when) {
  if (!t.x || !t.x.v) return false;
  const T = titlesIn(t.c.a, t.c.b); if (!T.length) return false;
  clearTimeout(popT);
  if (POP && POP._cell === cell) return true;
  popOff();
  const pop = POP = /** @type {HTMLElement & { _cell?: Cell }} */ (el('div', { className: 'hm-pop', role: 'dialog', 'aria-label': `Watched ${when}` }, [
    el('b', { text: `${when} · ${T.length} title${T.length === 1 ? '' : 's'}` }),
    el('div', { className: 'hm-pop-row' }, T.slice(0, 24).map((x) => el('a', { href: review(x), title: `${x.t}${x.year ? ` (${x.year})` : ''}: open my review`, onclick: popOff }, [
      poster(x) ? el('img', { src: poster(x), alt: x.t, loading: 'lazy', referrerPolicy: 'no-referrer', onerror: (/** @type {Event} */ e) => { if (e.target instanceof Element) e.target.replaceWith(el('span', { className: 'ph', text: x.t })); } }) : el('span', { className: 'ph', text: x.t }),
      el('small', { text: x.t })])))]));
  pop._cell = cell;
  pop.addEventListener('mouseenter', () => clearTimeout(popT)); pop.addEventListener('mouseleave', popLater);
  document.body.append(pop);
  const r = cell.getBoundingClientRect(), p = pop.getBoundingClientRect();
  pop.style.left = Math.max(6, Math.min(innerWidth - p.width - 6, r.left + r.width / 2 - p.width / 2)) + 'px';
  pop.style.top = (r.bottom + 6 + p.height > innerHeight ? Math.max(6, r.top - p.height - 6) : r.bottom + 6) + 'px';
  return true;
}

// ---------------------------------------------------------------- one day
/** @type {Promise<[Activities | null, WritingSessions | null, WatchTitles | null]> | undefined} */
let EXTRA;
async function extras() {
  if (!EXTRA) EXTRA = Promise.all([loadJSON('pct-training/data/activities.json', { optional: true }), loadJSON('writing/data/sessions.json', { optional: true }), loadJSON('meta-log/data/watch-titles.json', { optional: true })]);
  return EXTRA;
}
/** @typedef {{ name: string, L: Line, v: number, usual: number | null, s: number | null, lowGood: boolean }} DayRow */
/** @param {number} d */
async function dayView(d) {
  const s = iso(d);
  /** @type {Record<string, { ds: LoadedDataset, rows: DayRow[] }[]>} */
  const groups = {};
  for (const ds of Object.values(DS)) {
    if (ds.grain !== 'day' || (ds.site && ds.site.group) || d < ds.offset || d > ds.offset + ds.n - 1) continue;
    const u = CLUSTER[ds.id] || 'media', /** @type {DayRow[]} */ rows = [];
    for (const m of ds.metrics) { if (DAY_HIDE.has(ds.id + ':' + m.id)) continue; const L = asLine(ds.id, m.id), v = L && L.v[d - L.off]; if (!L || v == null) continue;
      const P = poolFor(L, ds.id + ':' + m.id, d, 1), lowGood = ds.id === 'body' && /_hr$|hr_low|hr_high/.test(m.id);
      rows.push({ name: DAY_NAME[ds.id + ':' + m.id] || m.name, L, v, usual: P && median(P), s: u === 'sky' ? null : score(v, P, false), lowGood }); }
    if (rows.length) (groups[u] ||= []).push({ ds, rows });
  }
  const [acts, ses, wt] = await extras();
  const panel = (/** @type {string} */ u, /** @type {string} */ title, /** @type {(Node | null)[]} */ kids) => el('section', { className: 'box day-p', style: `--c:${UMB_C[u] || '#9b7bff'}` }, [el('h2', { text: title }), ...kids]);
  const table = (/** @type {{ ds: LoadedDataset, rows: DayRow[] }[]} */ sets) => el('table', { className: 'day-t' }, [el('tbody', {}, sets.flatMap(({ ds, rows }) => [
    el('tr', { className: 'ds' }, [el('th', { colspan: 4, scope: 'colgroup', text: ds.name })]),
    ...rows.map((r) => el('tr', {}, [el('td', { text: r.name }), el('td', { className: 'n', text: `${fmtV(r.L, r.v)} ${r.L.clock ? '' : r.L.unit}` }),
      el('td', { className: 'n dim', text: r.usual == null ? '' : `usual ${fmtV(r.L, r.usual)}` }),
      el('td', { className: 'pbar' }, r.s == null ? [] : [el('i', { style: `width:${Math.max(2, r.s)}%` })])]))]))]);
  /** @type {HTMLElement[]} */ const out = [];
  /** @type {Record<string, string>} */ const titles = { fitness: 'Fitness', health: 'Health', media: 'Media', sky: 'Sky' };
  /** @type {Record<string, HTMLElement[]>} */ const extra = { fitness: [], health: [], media: [], sky: [] };
  const A = acts && acts.activities ? acts.activities.filter((a) => a.date === s) : [];
  if (A.length) extra.fitness.push(el('h3', { text: 'Strava' }), el('ul', { className: 'day-l' }, A.map((a) => el('li', {}, [el('b', { text: a.name }), ` ${num(a.miles)} mi · ${num(a.moving_min)} min · ${num(a.gain_ft)} ft`]))));
  if (ses && ses.v && ses.v.date) { const V = ses.v, ks = V.date.flatMap((x, i) => (x === s ? [i] : []));
    if (ks.length) extra.media.push(el('h3', { text: 'Writing sessions' }), el('ul', { className: 'day-l' }, ks.map((i) => el('li', {}, [el('b', { text: V.project_id[i] === 'daily-notes' ? 'Daily notes' : String(V.project_id[i]).replace(/-/g, ' ') }),
      ` ${num(V.words[i])} words${V.start[i] ? ` · ${V.start[i]}–${V.finish[i] || ''}` : ''}${V.music[i] ? ` · ${V.music[i]}` : ''}`])))); }
  if (wt && wt.titles) { const T = wt.titles.filter((t) => sittings(t).includes(d));
    if (T.length) extra.media.push(el('h3', { text: 'On screen' }), el('ul', { className: 'day-l' }, T.map((t) => el('li', {}, [el('a', { href: review(t), title: 'Open my review' }, [el('b', { text: t.t })]), ` ${t.type === 'tv' ? 'TV' : 'movie'}${t.first === s ? ' · first sitting' : t.last === s ? ' · last sitting' : ''}`])))); }
  for (const u of ['fitness', 'health', 'media', 'sky']) if (groups[u] || extra[u].length) out.push(panel(u, titles[u], [groups[u] ? table(groups[u]) : null, ...extra[u]]));
  const life = LIFE.filter((l) => d >= l.a && d <= l.b);
  const head = el('div', { className: 'day-life' }, life.map((l) => el('span', { className: 'chip', style: `border-color:${l.color}` }, [el('i', { style: `background:${l.color}` }), l.label])));
  return [life.length ? head : null, out.length ? el('div', { className: 'day-grid' }, out) : el('p', { className: 'note', text: 'No data for this day.' })];
}

// ---------------------------------------------------------------- render
export function subTitle() { const v = parse(); return v.scale === 'day' ? dateLabel(v.at) + ' · ' : ''; }
export async function render() {
  stopBlurbs();
  const view = parse(), W = windowOf(view.scale, view.at), host = $('#now-body');
  // controls
  const scaleSeg = el('div', { className: 'seg', role: 'group', 'aria-label': 'Time scale' }, SCALES.map(([k, label]) => el('button', { type: 'button', text: label, 'aria-pressed': String(k === view.scale),
    onclick: () => go(k, k === 'day' ? Math.min(lastData(), Math.max(W.a, Math.min(W.b, lastData()))) : W.a + Math.floor((Math.min(W.b, today) - W.a) / 2)) })));
  const nx = W.step(1), prevB = el('button', { type: 'button', className: 'btn', text: '‹', 'aria-label': 'Earlier', onclick: () => go(view.scale, W.step(-1)) });
  const nextB = el('button', { type: 'button', className: 'btn', text: '›', 'aria-label': 'Later', disabled: windowOf(view.scale, nx).a > today, onclick: () => go(view.scale, nx) });
  const def = defaultView(), latest = el('button', { type: 'button', className: 'btn', text: 'Latest', onclick: () => { location.hash = '#now'; } });
  const up = view.scale === 'day' ? el('button', { type: 'button', className: 'btn', text: 'Week ▴', onclick: () => go('week', view.at) }) : null;
  $('#now-ctl').replaceChildren(scaleSeg, el('div', { className: 'now-nav' }, [prevB, el('h2', { className: 'now-when', text: view.scale === 'day' ? `${DOW_LONG[(view.at + 4) % 7]}, ${dateLabel(view.at)}` : W.label }), nextB, up, def.scale === view.scale && windowOf(def.scale, def.at).a === W.a ? null : latest]));
  const ex = await extras(); WT = ex[2]; ACTS = ex[0];
  const rc = /** @type {HTMLDialogElement | null} */ (document.getElementById('rc'));
  if (rc?.open) rc.close();   // back from a review opened off the covers: don't leave its card over the heatmap
  if (view.scale === 'day') { host.replaceChildren(.../** @type {HTMLElement[]} */ ((await dayView(view.at)).filter(Boolean))); return; }
  host.replaceChildren(el('section', { className: 'box hm-box' }, [heatmap(view, W),
    el('div', { className: 'hm-key' }, [el('span', { className: 'ramp' }), el('span', { text: 'below the year before · above' }), el('span', {}, [el('i', { className: 'k zero' }), 'zero']), el('span', {}, [el('i', { className: 'k none' }), 'no data']),
      el('span', { text: `data through ${dateLabel(lastData())}` })])]));
}
