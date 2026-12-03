/* Now (#now, the home page): a momentum heatmap of every live tracker, nested under Fitness · Health · Media.
   Each cell is that day (or week, or month) against the same tracker's 365 days before the window: the colour is the
   mid-rank percentile (stats.js), so bright = above the usual, dark = below. A row can be several metrics added together (Movies & TV).
   Scales: day (every number that day) · week (7 days) · month (its days) · quarter (13 weeks) · year (12 months).
   Hash: #now/<scale>/<YYYY-MM-DD> (the anchor day). With no hash it opens the current month once it has 7 days of data,
   otherwise the last intact Sunday–Saturday week. */
import { $, el, svg, iso, MON, MONTHS, DOW_LONG, dateLabel, num, loadJSON, dayIndex, weekStart } from '../core.js';
import { percentile, median, clockLabel } from '../stats.js';
import { DS, LIFE, CLOCK, asLine, metricOf, today, eTipAt, eTipOff, needDays } from './state.js';

// [umbrella, label, colour, [[dataset, metric, lowIsGood, opts], ...]]: a row shows while its dataset has data in or near the window.
// opts: name (row label), unit, sum (add these metrics of the same dataset day by day), covers (hover shows the posters watched),
//   strava (a day's miles = max(phone, Strava hikes that day), as on PCT//PREP; fills days the phone export hasn't reached)
// Dec 1 2026: exercise minutes, heart rate, flights, texts and screen time are off; movies + TV are one row.
const UMB = [
  ['fitness', 'Fitness', '#3ff0ff', [['move', 'steps'], ['move', 'miles', 0, { strava: true }], ['move', 'elev'], ['lifting', 'sessions'], ['lifting', 'volume'], ['trail', 'log_miles']]],
  ['health', 'Health', '#ff4d6d', [['body', 'sleep_h'], ['breath', 'rounds', 0, { name: 'Wim Hof' }], ['breath', 'avg_hold'], ['water', 'liters']]],
  ['media', 'Media', '#ff3fb4', [['music', 'minutes'], ['watch', 'movies', 0, { name: 'Movies & TV', unit: 'watched', sum: ['movies', 'episodes'], covers: true }], ['calls', 'minutes'],
    ['photos', 'items', 0, { name: 'Photography' }], ['writing', 'words', 0, { name: 'Writing' }], ['fortnite', 'wins']]],
];
/** A row's line: one metric, or several of the same dataset added day by day (a day with none of them stays empty). */
function lineFor(d, m, o) {
  const L = asLine(d, m); if (o && o.strava) return withStrava(L);
  if (!o || !o.sum) return L;
  const Ls = o.sum.map((k) => asLine(d, k)).filter(Boolean);
  const v = Array.from(L.v, (_, i) => { let s = null; for (const x of Ls) if (x.v[i] != null) s = (s || 0) + x.v[i]; return s; });
  return { ...L, v, unit: o.unit || L.unit, name: o.name || L.name, agg: 'sum' };
}
let ACTS = null;   // pct-training/data/activities.json, loaded with the page
/** Miles with Strava folded in: each day is the larger of the phone's miles and that day's Strava hikes (src marks the days Strava set). */
function withStrava(L) {
  const A = ACTS && ACTS.activities; if (!A || !A.length) return L;
  const by = new Map(); for (const a of A) { const i = dayIndex(a.date); by.set(i, (by.get(i) || 0) + (a.miles || 0)); }
  const last = Math.max(L.off + L.n - 1, ...by.keys()), n = last - L.off + 1, v = new Array(n).fill(null), src = new Set();
  for (let k = 0; k < n; k++) { const p = k < L.n ? L.v[k] : null, st = by.get(L.off + k); v[k] = p;
    if (st != null && (p == null || st > p)) { v[k] = Math.round(st * 100) / 100; src.add(L.off + k); } }
  return { ...L, n, v, src };
}
// The day page drops the same rows and uses the same names.
const DAY_HIDE = new Set(['exercise:minutes', 'move:flights', 'body:resting_hr', 'body:walking_hr', 'body:hrv', 'body:hr_low', 'body:hr_high', 'phone:texts', 'phone:texts_out', 'watch:minutes', 'breath:sessions']);
const DAY_NAME = { 'breath:rounds': 'Wim Hof rounds', 'writing:words': 'Writing', 'photos:items': 'Photography' };
const CLUSTER = { move: 'fitness', exercise: 'fitness', lifting: 'fitness', trail: 'fitness', body: 'health', breath: 'health', water: 'health', astro: 'sky', moon: 'sky' };
const UMB_C = { fitness: '#3ff0ff', health: '#ff4d6d', media: '#ff3fb4', sky: '#c7a6ff' };
const SCALES = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']];
const CORE = ['move', 'body', 'exercise'];   // the trackers that set "the data's last day"

const addMonths = (i, k) => { const t = new Date(Date.parse(iso(i)) ); t.setUTCDate(1); t.setUTCMonth(t.getUTCMonth() + k); return dayIndex(t.toISOString().slice(0, 10)); };
const monthStart = (i) => dayIndex(iso(i).slice(0, 8) + '01');
const monthEnd = (i) => addMonths(monthStart(i), 1) - 1;
const lastData = () => Math.min(today, Math.max(...CORE.filter((k) => DS[k]).map((k) => DS[k].end)));

/** The default view: this month once it has a week of data, else the last whole Sunday–Saturday week. */
function defaultView() {
  const e = lastData();
  if (e - monthStart(e) + 1 >= 7) return { scale: 'month', at: monthStart(e) };
  const sat = weekStart(e) + 6 === e ? e : weekStart(e) - 1;
  return { scale: 'week', at: sat - 6 };
}
function parse() {
  const [, sc, d] = decodeURIComponent(location.hash.slice(1)).split('/');
  if (!SCALES.some((s) => s[0] === sc) || !/^\d{4}-\d\d-\d\d$/.test(d || '')) return defaultView();
  return { scale: sc, at: dayIndex(d) };
}
const go = (scale, at) => { location.hash = `#now/${scale}/${iso(at)}`; };

/** The window for a scale and anchor: { a, b, cols: [{a, b, head, sub, zoom}], label, step(±1) → new anchor } */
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
/** Per-day value of a line over [a, b]: the mean of the days with data (a sum metric's daily rate, a mean metric's average). */
function val(L, a, b) {
  const lo = Math.max(a, L.off), hi = Math.min(b, L.off + L.n - 1, today); let s = 0, c = 0;
  for (let i = lo; i <= hi; i++) { const x = L.v[i - L.off]; if (x != null) { s += x; c++; } }
  const cov = Math.max(0, Math.min(b, today) - a + 1);
  return c ? { v: s / c, cnt: c, cov, thin: cov > 1 && c < needDays(cov) } : null;
}
/** Same-length stretches in the 365 days before A (stepping about a seventh of their length), as the usual to rank against. */
function pool(L, A, len) {
  const out = [], step = len === 1 ? 1 : Math.max(1, Math.round(len / 7));
  for (let s = A - 365; s + len - 1 <= A - 1; s += step) { const r = val(L, s, s + len - 1); if (r && !r.thin) out.push(r.v); }
  return out;
}
const POOLS = new Map();
function poolFor(L, key, A, len) {
  const k = `${key}|${A}|${len}`; if (POOLS.has(k)) return POOLS.get(k);
  let p = pool(L, A, len);
  if (p.length < 20) { const fwd = []; for (let s = Math.max(L.off, A - 365); s + len - 1 <= Math.min(today, A + 365); s += Math.max(1, Math.round(len / 7))) { const r = val(L, s, s + len - 1); if (r && !r.thin) fwd.push(r.v); } p = fwd.length > p.length ? fwd : p; }
  if (p.length < 7) p = null;
  POOLS.set(k, p); return p;
}
const score = (v, p, low) => { if (v == null || !p) return null; const s = percentile(v, p); return s == null ? null : low ? 100 - s : s; };
const fmtV = (L, v) => v == null ? '—' : L.clock ? clockLabel(v) : num(v, '').trim();
const unitOf = (L, perDay) => L.clock ? '' : L.unit + (perDay && L.agg !== 'mean' ? ' a day' : '');
// colour: the umbrella's hue mixed into the panel by score (0 → 10%, 100 → 100%)
const share = (s) => Math.round(10 + (s / 100) * 90);
const mix = (c, s) => `color-mix(in srgb, ${c} ${share(s)}%, #0d0b1c)`;
/** Dark text on a light cell, light text on a dark one: by the mixed colour's lightness, not the score (cyan is light long before red is). */
const lum = (h) => { const n = parseInt(h.slice(1), 16), f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(n >> 16) + 0.7152 * f((n >> 8) & 255) + 0.0722 * f(n & 255); };
const inkOn = (c, s) => { const p = share(s) / 100, L = lum(c) * p + lum('#0d0b1c') * (1 - p); return L > 0.18 ? 'var(--void)' : 'var(--ink)'; };
/** One number style per row: whole numbers when the row's values are whole or ≥ 100, else one decimal (phones: 21k for 5-digit values). */
const decOf = (xs) => xs.every((x) => x == null || Number.isInteger(x) || Math.abs(x) >= 100) ? 0 : 1;
const fmtCell = (L, v, dec) => L.clock ? clockLabel(v) : v === 0 ? '0' : innerWidth <= 640 && Math.abs(v) >= 10000 ? Math.round(v / 1000) + 'k' : v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });

function rowsFor(W) {
  const out = [];
  for (const [uid, uname, color, ms] of UMB) {
    const rows = ms.filter(([d, m]) => DS[d] && DS[d].grain === 'day' && metricOf(d, m) && DS[d].end >= W.a && DS[d].from <= Math.min(W.b, today))
      .map(([d, m, low, o]) => ({ d, m, low: !!low, L: lineFor(d, m, o), ds: DS[d], name: (o && o.name) || metricOf(d, m).name, covers: !!(o && o.covers) }));
    if (rows.length) out.push({ uid, uname, color, rows });
  }
  return out;
}

// ---------------------------------------------------------------- heatmap
function heatmap(view, W) {
  const len1 = W.cols[0].b - W.cols[0].a + 1, groups = rowsFor(W), N = W.cols.length, end = lastData();
  const wLen = Math.max(1, Math.min(W.b, today) - W.a + 1);
  const grid = el('div', { className: 'hm' + (N > 20 ? ' dense' : ''), style: `--n:${N}`, role: 'grid', 'aria-label': `Momentum heatmap, ${W.label}` });
  // header
  grid.append(el('div', { className: 'hm-corner' }), ...W.cols.map((c, k) => el('button', { type: 'button', className: 'hm-head' + (c.sun ? ' sun' : '') + (c.a > today ? ' future' : ''), 'data-k': k,
    title: c.a === c.b ? dateLabel(c.a) : `${dateLabel(c.a)} – ${dateLabel(c.b)}`, onclick: () => go(...c.zoom) }, [c.sub ? el('small', { text: c.head }) : null, c.sub || c.head])),
  el('div', { className: 'hm-sh v', text: 'a day' }), el('div', { className: 'hm-sh', text: 'total' }));
  const colScores = W.cols.map(() => []), winScores = [];
  const body = [], waves = [];
  for (const g of groups) {
    const umb = el('div', { className: 'hm-umb', style: `--c:${g.color}` }, [el('span', { text: g.uname })]), gs = W.cols.map(() => []);
    body.push(umb); waves.push([umb, g.uid, gs]);
    for (const r of g.rows) {
      const key = r.d + ':' + r.m, P = poolFor(r.L, key, W.a, len1);
      const xs = W.cols.map((c) => c.a > today ? null : val(r.L, c.a, c.b)), dec = decOf(xs.map((x) => x && x.v));
      const cells = W.cols.map((c, k) => {
        if (c.a > today) return el('div', { className: 'hm-c future' });
        const x = xs[k], s = x && score(x.v, P, r.low);
        if (s != null && !x.thin) { colScores[k].push(s); gs[k].push(s); }
        const cl = 'hm-c' + (!x ? ' none' : x.v === 0 && !r.low ? ' zero' : '') + (x && x.thin ? ' thin' : '');
        const cell = el('div', { className: cl, 'data-k': k, 'data-r': key, style: x && s != null && x.v !== 0 ? `background:${mix(g.color, s)};color:${inkOn(g.color, s)}` : '' },
          view.scale === 'week' && x ? [el('span', { text: fmtCell(r.L, x.v, dec) })] : []);
        cell._t = { c, x, s, r }; return cell;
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
  const avg = (xs) => xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null;
  const overall = [el('div', { className: 'hm-lab all', text: 'Momentum' }), ...colScores.map((xs, k) => { const s = avg(xs), c = W.cols[k];
    const e = el('div', { className: 'hm-c all' + (c.a > today ? ' future' : s == null ? ' none' : ''), 'data-k': k, style: s == null ? '' : `background:${mix('#dcd8ff', s)};color:${inkOn('#dcd8ff', s)}` }, view.scale === 'week' && s != null ? [el('span', { text: Math.round(s) })] : []);
    e._t = { c, all: s, n: xs.length }; return e; }),
  el('div', { className: 'hm-v', text: winScores.length ? Math.round(avg(winScores)) : '—' }), el('div', { className: 'hm-d', text: '' })];
  grid.append(...overall, ...body);
  const live = W.cols.filter((c) => c.a <= today).length;
  for (const [umb, uid, gs] of waves) { const s = wave(uid, gs.map((xs) => avg(xs)), N, live); if (s) umb.append(s); }
  // tooltip + zoom; the Movies & TV row opens a poster strip instead, which the pointer can move into and click
  grid.addEventListener('mousemove', (ev) => { const cell = ev.target.closest('.hm-c'), t = cell?._t; if (!t) { eTipOff(); return; }
    const when = t.c.a === t.c.b ? dateLabel(t.c.a) : `${dateLabel(t.c.a)} – ${dateLabel(t.c.b)}`;
    if ('all' in t) { eTipAt(ev, `<b>${when}</b><div><span>Momentum</span><span>${t.all == null ? '—' : Math.round(t.all)} / 100</span></div><div><span>Trackers</span><span>${t.n}</span></div>`); return; }
    if (t.r.covers && coversPop(cell, t, when)) { eTipOff(); return; }
    const x = t.x;
    eTipAt(ev, `<b>${when}</b><div><span>${t.r.name}</span><span>${x ? fmtV(t.r.L, x.v) + ' ' + unitOf(t.r.L, t.c.a !== t.c.b) : 'no data'}</span></div>` +
      (x && t.c.a !== t.c.b ? `<div><span>Days with data</span><span>${x.cnt} of ${x.cov}</span></div>` : '') +
      (x && t.r.L.src && t.c.a === t.c.b && t.r.L.src.has(t.c.a) ? '<div><span>Source</span><span>Strava</span></div>' : '') +
      `<div><span>Percentile vs the year before</span><span>${t.s == null ? '—' : Math.round(t.r.low ? 100 - t.s : t.s)}</span></div>`); });
  grid.addEventListener('mouseleave', () => { eTipOff(); popLater(); });
  grid.addEventListener('mouseover', (ev) => { if (!ev.target.closest('.hm-c')?._t?.r?.covers) popLater(); });
  grid.addEventListener('click', (ev) => { const t = ev.target.closest('.hm-c')?._t; if (t && t.c.a <= today) { eTipOff(); popOff(); go(...t.c.zoom); } });
  return grid;
}

// ---------------------------------------------------------------- window totals (right-hand column)
const fmtT = (v) => Math.abs(v) >= 100 || Number.isInteger(v) ? Math.round(v).toLocaleString('en-US') : v.toFixed(1);
const sumOf = (L, a, b) => { let s = 0, c = 0; if (!L) return null; for (let i = Math.max(a, L.off); i <= Math.min(b, L.off + L.n - 1); i++) { const x = L.v[i - L.off]; if (x != null) { s += x; c++; } } return c ? s : null; };
/** The window's total for a row: its sum, plus a second figure where one belongs (miles with a pack, calls, movies vs episodes).
    Mean metrics with no sensible sum: average hold becomes time held (rounds × average hold), sleep adds up hours. */
function totalCell(r, a, b) {
  const key = r.d + ':' + r.m; let big = null, small = '';
  if (key === 'breath:avg_hold') {
    const R = asLine('breath', 'rounds'), H = asLine('breath', 'avg_hold'); let t = 0, c = 0;
    for (let i = a; i <= b; i++) { const x = R.v[i - R.off], y = H.v[i - H.off]; if (x != null && y != null && i >= R.off) { t += x * y; c++; } }
    if (c) { big = fmtT(t / 60); small = 'min held'; }
  } else if (r.d === 'watch' && r.L.agg === 'sum' && r.name === 'Movies & TV') {
    const m = sumOf(asLine('watch', 'movies'), a, b), e = sumOf(asLine('watch', 'episodes'), a, b);
    if (m != null || e != null) { big = fmtT((m || 0) + (e || 0)); small = `${fmtT(m || 0)} movies · ${fmtT(e || 0)} ep`; }
  } else if (r.L.agg === 'sum' || key === 'body:sleep_h') {
    const t = sumOf(r.L, a, b); if (t != null) { big = fmtT(t); small = r.L.unit; }
    if (t != null && key === 'move:miles' && ACTS) { const ld = ACTS.activities.filter((x) => x.pack_lb > 0 && dayIndex(x.date) >= a && dayIndex(x.date) <= b).reduce((s, x) => s + x.miles, 0);
      if (ld) small = `mi · ${fmtT(ld)} loaded`; }
    if (t != null && key === 'calls:minutes') { const n = sumOf(asLine('calls', 'calls'), a, b); if (n) small = `${r.L.unit} · ${fmtT(n)} calls`; }
  } else { const t = val(r.L, a, b); if (t) { big = fmtV(r.L, t.v); small = `${unitOf(r.L, false)} avg`.trim(); } }
  return el('div', { className: 'hm-d', title: big == null ? '' : `${big} ${small}` }, big == null ? ['—'] : [big, el('small', { text: small })]);
}

// ---------------------------------------------------------------- section waveforms
/* One small trace per section in its header row, over the day columns: height = the section's average score that column
   (the same percentiles as the cells, so no log needed). Fitness draws a ridge line, Health a heartbeat, Media a voice-note
   waveform. A blip of light runs along it on a loop (hidden under prefers-reduced-motion). Empty columns stay flat. */
const WH = 14;   // drawing units; the svg is as tall as the header row
const jit = (k, j) => { const x = Math.sin(k * 12.9898 + j * 78.233) * 43758.5453; return x - Math.floor(x); };   // fixed per column, so the trace doesn't jump between renders
function wave(uid, S, N, live) {
  // scaled to this window's own range so a quiet stretch still shows its shape (floor 25%, so the lowest column isn't flat)
  const xs = S.slice(0, live).filter((v) => v != null); if (!xs.length) return null;
  const lo = Math.min(...xs), hi = Math.max(...xs), f = (v) => v == null ? 0 : 0.25 + 0.75 * (hi > lo ? (v - lo) / (hi - lo) : 0.6);
  // drawn in a 600-wide box (about one unit per pixel on a laptop), so beats and bars keep their size at every scale
  const VW = 600, U = VW / N, end = live * U, p1 = (v) => v.toFixed(1);
  let path = '', track = '', fill = '';
  if (uid === 'fitness') {   // ridge: column scores as peaks, a small shoulder between each for a terrain edge
    const P = [];
    for (let k = 0; k < live; k++) { const h = f(S[k]), n = f(S[k + 1] ?? S[k]);
      P.push([k * U + U * 0.1, h], [k * U + U * 0.5, h], [k * U + U * 0.8, (h + n) / 2 + (jit(k, 1) - 0.5) * 0.18]); }
    const Q = P.map(([x, h]) => [x, WH - 1 - Math.max(0, Math.min(1, h)) * (WH - 3)]);
    path = track = 'M' + Q.map(([x, y]) => `${p1(x)},${p1(y)}`).join(' L');
    fill = path + ` L${p1(Q[Q.length - 1][0])},${WH} L${p1(Q[0][0])},${WH} Z`;
  } else if (uid === 'health') {   // ECG: one beat per column centred in it, the QRS spike sized by the score
    const b = WH * 0.62; track = `M0,${b}`;
    for (let k = 0; k < live; k++) { const c = k * U + U / 2, a = S[k] == null ? 0 : 1.5 + f(S[k]) * (b - 1.5);
      track += a ? ` L${p1(c - 4.5)},${b} Q${p1(c - 3.7)},${b - 1.4} ${p1(c - 2.9)},${b} L${p1(c - 1.6)},${b} L${p1(c - 1)},${b + 1.2} L${p1(c - 0.3)},${p1(b - a)} L${p1(c + 0.4)},${p1(b + a * 0.35 + 1)} L${p1(c + 1)},${b} Q${p1(c + 2.6)},${b - 1.8} ${p1(c + 4.2)},${b} L${p1(k * U + U)},${b}` : ` L${p1(k * U + U)},${b}`; }
    path = track;
  } else {   // voice note: thin bars every ~4 units, mirrored round the centre, envelope = the score with a little fixed jitter
    const c = WH / 2, nb = Math.max(1, Math.round(U / (innerWidth <= 640 ? 11 : 4)));   // phones squeeze 600 units into ~180 px track = `M0,${c} L${p1(end)},${c}`;
    for (let k = 0; k < live; k++) for (let j = 0; j < nb; j++) { const x = k * U + (j + 0.5) * (U / nb), h = S[k] == null ? 0.4 : 0.6 + f(S[k]) * (c - 1) * (0.55 + 0.45 * jit(k, j));
      path += `M${p1(x)},${p1(c - h)} L${p1(x)},${p1(c + h)} `; }
  }
  return svg('svg', { class: `hm-wave ${uid}`, viewBox: `0 0 ${VW} ${WH}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, [
    fill ? svg('path', { class: 'fl', d: fill }) : null,
    svg('path', { class: 'tr', d: path, 'vector-effect': 'non-scaling-stroke' }),
    svg('path', { class: 'blip', d: track, pathLength: 100 })]);
}

// ---------------------------------------------------------------- Movies & TV covers
let WT = null, POP = null, popT = 0;
const popOff = () => { clearTimeout(popT); if (POP) { POP.remove(); POP = null; } };
const popLater = () => { clearTimeout(popT); popT = setTimeout(popOff, 220); };
const review = (t) => '#movies/' + encodeURIComponent(t.id || t.t);   // movies.js opens that title's report card
const poster = (t) => t.poster && t.poster.replace('/t/p/original/', '/t/p/w185/');
/** Days a title was on screen: build_watch_log.py writes 'days' as offsets from 'first' (one sitting: none). */
const sittings = (t) => { const f = dayIndex(t.first); return t.days ? t.days.map((k) => f + k) : [f]; };
/** Titles watched between days a and b, most recent first. */
const titlesIn = (a, b) => (WT ? WT.titles.map((t) => [t, sittings(t).filter((i) => i >= a && i <= b)]).filter(([, h]) => h.length)
  .sort((x, y) => y[1][y[1].length - 1] - x[1][x[1].length - 1]).map(([t]) => t) : []);
function coversPop(cell, t, when) {
  if (!t.x || !t.x.v) return false;
  const T = titlesIn(t.c.a, t.c.b); if (!T.length) return false;
  clearTimeout(popT);
  if (POP && POP._cell === cell) return true;
  popOff();
  POP = el('div', { className: 'hm-pop', role: 'dialog', 'aria-label': `Watched ${when}` }, [
    el('b', { text: `${when} · ${T.length} title${T.length === 1 ? '' : 's'}` }),
    el('div', { className: 'hm-pop-row' }, T.slice(0, 24).map((x) => el('a', { href: review(x), title: `${x.t}${x.year ? ` (${x.year})` : ''}: open my review`, onclick: popOff }, [
      poster(x) ? el('img', { src: poster(x), alt: x.t, loading: 'lazy', referrerPolicy: 'no-referrer', onerror: (e) => e.target.replaceWith(el('span', { className: 'ph', text: x.t })) }) : el('span', { className: 'ph', text: x.t }),
      el('small', { text: x.t })])))]);
  POP._cell = cell;
  POP.addEventListener('mouseenter', () => clearTimeout(popT)); POP.addEventListener('mouseleave', popLater);
  document.body.append(POP);
  const r = cell.getBoundingClientRect(), p = POP.getBoundingClientRect();
  POP.style.left = Math.max(6, Math.min(innerWidth - p.width - 6, r.left + r.width / 2 - p.width / 2)) + 'px';
  POP.style.top = (r.bottom + 6 + p.height > innerHeight ? Math.max(6, r.top - p.height - 6) : r.bottom + 6) + 'px';
  return true;
}

// ---------------------------------------------------------------- one day
let EXTRA;
async function extras() {
  if (!EXTRA) EXTRA = Promise.all([loadJSON('pct-training/data/activities.json', { optional: true }), loadJSON('writing/data/sessions.json', { optional: true }), loadJSON('meta-log/data/watch-titles.json', { optional: true })]);
  return EXTRA;
}
async function dayView(d) {
  const s = iso(d), groups = {};
  for (const ds of Object.values(DS)) {
    if (ds.grain !== 'day' || (ds.site && ds.site.group) || d < ds.offset || d > ds.offset + ds.n - 1) continue;
    const u = CLUSTER[ds.id] || 'media', rows = [];
    for (const m of ds.metrics) { if (DAY_HIDE.has(ds.id + ':' + m.id)) continue; const L = asLine(ds.id, m.id), v = L.v[d - L.off]; if (v == null) continue;
      const P = poolFor(L, ds.id + ':' + m.id, d, 1), lowGood = ds.id === 'body' && /_hr$|hr_low|hr_high/.test(m.id);
      rows.push({ name: DAY_NAME[ds.id + ':' + m.id] || m.name, L, v, usual: P && median(P), s: u === 'sky' ? null : score(v, P, false), lowGood }); }
    if (rows.length) (groups[u] ||= []).push({ ds, rows });
  }
  const [acts, ses, wt] = await extras();
  const panel = (u, title, kids) => el('section', { className: 'box day-p', style: `--c:${UMB_C[u] || '#9b7bff'}` }, [el('h2', { text: title }), ...kids]);
  const table = (sets) => el('table', { className: 'day-t' }, [el('tbody', {}, sets.flatMap(({ ds, rows }) => [
    el('tr', { className: 'ds' }, [el('th', { colspan: 4, scope: 'colgroup', text: ds.name })]),
    ...rows.map((r) => el('tr', {}, [el('td', { text: r.name }), el('td', { className: 'n', text: `${fmtV(r.L, r.v)} ${r.L.clock ? '' : r.L.unit}` }),
      el('td', { className: 'n dim', text: r.usual == null ? '' : `usual ${fmtV(r.L, r.usual)}` }),
      el('td', { className: 'pbar' }, r.s == null ? [] : [el('i', { style: `width:${Math.max(2, r.s)}%` })])]))]))]);
  const out = [];
  const titles = { fitness: 'Fitness', health: 'Health', media: 'Media', sky: 'Sky' };
  const extra = { fitness: [], health: [], media: [], sky: [] };
  const A = acts && acts.activities ? acts.activities.filter((a) => a.date === s) : [];
  if (A.length) extra.fitness.push(el('h3', { text: 'Strava' }), el('ul', { className: 'day-l' }, A.map((a) => el('li', {}, [el('b', { text: a.name }), ` ${num(a.miles)} mi · ${num(a.moving_min)} min · ${num(a.gain_ft)} ft`]))));
  if (ses && ses.v && ses.v.date) { const V = ses.v, ks = V.date.map((x, i) => x === s ? i : -1).filter((i) => i >= 0);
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
  if ($('#rc')?.open) $('#rc').close();   // back from a review opened off the covers: don't leave its card over the heatmap
  if (view.scale === 'day') { host.replaceChildren(...(await dayView(view.at)).filter(Boolean)); return; }
  host.replaceChildren(el('section', { className: 'box hm-box' }, [heatmap(view, W),
    el('div', { className: 'hm-key' }, [el('span', { className: 'ramp' }), el('span', { text: 'below the year before · above' }), el('span', {}, [el('i', { className: 'k zero' }), 'zero']), el('span', {}, [el('i', { className: 'k none' }), 'no data']),
      el('span', { text: `data through ${dateLabel(lastData())}` })])]));
}
