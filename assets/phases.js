/* Phases: runs of hiking days between zeros, shared by PCT//PREP (#phases) and AT//2019 (#phases).
   A phase is every day from one rest break to the next: it ends on a zero (or a skipped stretch, or the data ending).
   Inside a phase a nero splits it into laps, so "miles before a nero" is the lap's full days before that nero.
   Each day the pages hand in: { date, kind: 'hike'|'nero'|'zero'|'skip', miles, loaded (miles carried under a pack),
   pack (heaviest lb that day, 0 = none, null = not noted), gain, hours, total (PCT: max(phone, Strava)), where }.
   Styles live in assets/theme.css under "phases". */
// @ts-check
import { MON, esc, fixed1 as n1, fmtInt as n0, tipAt, tipOff } from './core.js';

/** A day handed in by a page (see above). miles null = not logged; pack null = not noted.
 * @typedef {object} PhaseDay
 * @property {string} date
 * @property {'hike' | 'nero' | 'zero' | 'skip'} kind
 * @property {number | null} miles
 * @property {number} loaded
 * @property {number | null} pack
 * @property {number} gain
 * @property {number} hours
 * @property {number | null} [total]
 * @property {string} [where]
 */
/** @typedef {{ days: number, miles: number, end: PhaseDay | null }} Lap  full days up to a nero (end), or to the zero */
/** A run of hiking days and the rest days after it.
 * @typedef {object} Phase
 * @property {number} n
 * @property {PhaseDay[]} days
 * @property {PhaseDay[]} rest
 * @property {string} start
 * @property {string} end
 * @property {number} len
 * @property {number} neros
 * @property {number} miles
 * @property {number} loaded
 * @property {number | null} total
 * @property {number} gain
 * @property {number} hours
 * @property {number} best
 * @property {Lap[]} laps
 * @property {number} pack0
 * @property {number | null} packMax
 * @property {number | null} packUp
 * @property {string} endedBy   'zero' | 'skip' (the first rest day's kind), 'open' (still going) or 'end' (the data ends)
 */
/** @typedef {ReturnType<typeof phaseStats>} PhaseStats */

/** @param {string} s */
const md = (s) => `${MON[+s.slice(5, 7) - 1]} ${+s.slice(8, 10)}`;
/** @param {string} a @param {string} b */
const span = (a, b) => (a === b ? md(a) : a.slice(0, 7) === b.slice(0, 7) ? `${md(a)}–${+b.slice(8, 10)}` : `${md(a)} – ${md(b)}`);
/** @template T @param {T[]} xs @param {(x: T) => number | null | undefined} f */
const sum = (xs, f) => xs.reduce((t, x) => t + (f(x) || 0), 0);
/** @param {number[]} xs */
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const REST = new Set(['zero', 'skip']);

/** Split days (sorted, one per date) into phases. The rest days that follow a phase are kept on it as `rest`.
    open = the data is still growing, so a last phase with no zero after it is still going.
    @param {PhaseDay[]} days @param {{ open?: boolean }} [opts] @returns {Phase[]} */
export function splitPhases(days, { open = false } = {}) {
  /** @type {{ days: PhaseDay[], rest: PhaseDay[] }[]} */
  const out = [];
  /** @type {{ days: PhaseDay[], rest: PhaseDay[] } | null} */
  let cur = null;
  for (const d of days) {
    if (REST.has(d.kind)) { if (cur) cur.rest.push(d); continue; }
    if (!cur || cur.rest.length) { cur = { days: [], rest: [] }; out.push(cur); }
    cur.days.push(d);
  }
  return out.map((p, i) => {
    const D = p.days, last = i === out.length - 1;
    const miles = sum(D, (d) => d.miles), loaded = sum(D, (d) => d.loaded);
    // laps: full days up to each nero; the last lap runs to the zero
    /** @type {Lap[]} */ const laps = [];
    /** @type {Lap} */ let lap = { days: 0, miles: 0, end: null };
    for (const d of D) {
      if (d.kind === 'nero') { if (lap.days) { lap.end = d; laps.push(lap); } lap = { days: 0, miles: 0, end: null }; }
      else { lap.days++; lap.miles += d.miles || 0; }
    }
    if (lap.days) laps.push(lap);
    const packs = D.flatMap((d) => (d.pack != null ? [d.pack] : []));
    const pack0 = D[0].pack ?? 0, packMax = packs.length ? Math.max(...packs) : null;
    const hasTotal = D.some((d) => d.total != null);
    return {
      n: i + 1, days: D, rest: p.rest, start: D[0].date, end: D[D.length - 1].date, len: D.length,
      neros: D.filter((d) => d.kind === 'nero').length, miles, loaded, total: hasTotal ? sum(D, (d) => d.total ?? d.miles) : null,
      gain: sum(D, (d) => d.gain), hours: sum(D, (d) => d.hours), best: Math.max(...D.map((d) => d.miles || 0)),
      laps, pack0, packMax, packUp: packMax == null ? null : packMax - pack0,
      endedBy: p.rest.length ? p.rest[0].kind : last && open ? 'open' : 'end',
    };
  });
}

/** Averages across phases: the stint before a zero and the lap before a nero. `open` (still going) phases are left out of the averages.
    @param {Phase[]} P */
export function phaseStats(P) {
  const closed = P.filter((p) => p.endedBy === 'zero');
  const nlaps = P.flatMap((p) => p.laps.filter((l) => l.end));
  const allLaps = P.flatMap((p) => p.endedBy === 'open' ? p.laps.filter((l) => l.end) : p.laps);
  return {
    phases: P.length, closed: closed.length,
    stintDays: mean(closed.map((p) => p.len)), stintMiles: mean(closed.map((p) => p.miles)),
    longest: P.reduce((/** @type {Phase | null} */ a, p) => (!a || p.len > a.len ? p : a), null), biggest: P.reduce((/** @type {Phase | null} */ a, p) => (!a || p.miles > a.miles ? p : a), null),
    neroLaps: nlaps.length, neroDays: mean(nlaps.map((l) => l.days)), neroMiles: mean(nlaps.map((l) => l.miles)),
    restDays: mean(allLaps.map((l) => l.days)), restMiles: mean(allLaps.map((l) => l.miles)),
    zeros: sum(P, (p) => p.rest.filter((d) => d.kind === 'zero').length),
  };
}

/** @param {string} lab @param {string | number} val @param {string} [cls] @param {string} [sub] */
const kv = (lab, val, cls = '', sub = '') => `<div><span>${lab}</span><strong class="${cls}">${val}${sub ? ` <small>${sub}</small>` : ''}</strong></div>`;
/** @param {Phase} p */
const restLabel = (p) => {
  if (p.endedBy === 'open') return 'still going';
  if (p.endedBy === 'end') return 'finish';
  const z = p.rest.filter((d) => d.kind === 'zero').length, s = p.rest.filter((d) => d.kind === 'skip').length;
  return [z ? `${z} zero${z > 1 ? 's' : ''}` : '', s ? 'skip' : ''].filter(Boolean).join(' + ');
};

/** Readout across the top. opts.compare = AT stats for a reference line on the PCT page; opts.load = show load + pack.
    @param {Element} host @param {Phase[]} P @param {PhaseStats} S @param {{ compare?: PhaseStats, load?: boolean }} [opts] */
export function renderReadout(host, P, S, opts = {}) {
  const cmp = opts.compare, at = (/** @type {number | null | undefined} */ v, /** @type {(v: number) => string} */ f) => (cmp && v != null ? `AT ${f(v)}` : '');
  const open = P.find((p) => p.endedBy === 'open');
  let h = kv('Phases', P.length, '', `${S.zeros} zero${S.zeros === 1 ? '' : 's'}`)
    + kv('Run before a zero', S.stintDays == null ? '—' : `${n1(S.stintDays)} d`, 'c-trail', at(cmp?.stintDays, (v) => `${n1(v)} d`))
    + kv('Miles per run', S.stintMiles == null ? '—' : n1(S.stintMiles), 'c-trail', at(cmp?.stintMiles, n0));
  if (S.neroLaps) h += kv('Before a nero', `${n1(S.neroMiles)} mi`, 'c-climb', `${n1(S.neroDays)} full days · ${S.neroLaps} neros`);
  else if (cmp?.neroLaps) h += kv('AT: before a nero', `${n1(cmp.neroMiles)} mi`, 'c-climb', `${n1(cmp.neroDays)} full days`);
  if (opts.load) {
    const tot = sum(P, (p) => p.miles), ld = sum(P, (p) => p.loaded);
    h += kv('Under load', `${n1(ld)} mi`, 'c-climb', tot ? `${Math.round((ld / tot) * 100)}% of logged` : '');
  }
  if (open) h += kv('This run', `day ${open.len}`, 'c-step', `${n1(open.total ?? open.miles)} mi${open.packMax ? ` · ${open.packMax} lb top` : ''}`);
  else if (S.longest) h += kv('Longest run', `${S.longest.len} d`, 'c-step', `${span(S.longest.start, S.longest.end)} · ${n0(S.longest.miles)} mi`);
  host.innerHTML = h;
}

/** One row per phase: each day a segment, width by miles, on one scale for every row.
    @param {HTMLElement} host @param {Phase[]} P @param {{ total?: boolean, load?: boolean }} [opts] */
export function renderLadder(host, P, opts = {}) {
  const val = (/** @type {PhaseDay} */ d) => (opts.total ? d.total ?? d.miles : d.miles) || 0;
  const W = Math.max(...P.map((p) => sum(p.days, val))) || 1, packTop = opts.load ? Math.max(1, ...P.map((p) => p.packMax || 0)) : 1;
  host.replaceChildren();
  for (const p of P) {
    const row = document.createElement('div'); row.className = 'ph-row' + (p.endedBy === 'open' ? ' open' : '');
    const tot = sum(p.days, val);
    row.innerHTML = `<div class="ph-lab"><b>${p.n}</b><span>${span(p.start, p.end)}</span><small>${p.len} d</small></div>`;
    const bar = document.createElement('div'); bar.className = 'ph-bar';
    const track = document.createElement('div'); track.className = 'ph-track' + (opts.load ? ' pk' : ''); track.style.width = `${(tot / W) * 100}%`;
    for (const d of p.days) {
      const v = val(d), seg = document.createElement('i');
      seg.style.flexGrow = String(Math.max(v, W / 400));
      let cls = d.kind === 'nero' ? 'nero' : 'hike';
      if (opts.load) {
        if (d.loaded > 0) { cls += ' load'; seg.style.setProperty('--a', String(0.35 + 0.65 * Math.min(1, (d.pack || 0) / packTop))); }
      } else if (d.loaded < (d.miles || 0)) cls += ' slack';
      if (d.miles == null) cls += ' unk';
      seg.className = cls;
      const lines = [`<b>${md(d.date)}</b> · ${d.kind === 'nero' ? 'nero' : 'hiking day'}${d.where ? ` · ${esc(d.where)}` : ''}`,
        d.miles == null ? 'miles not logged' : `${n1(d.miles)} mi${opts.total && d.total != null ? ` logged · ${n1(d.total)} total` : ''}`];
      if (opts.load) lines.push(d.loaded > 0 ? `${n1(d.loaded)} mi under ${d.pack ?? '?'} lb` : 'no pack');
      else if (d.loaded < (d.miles || 0)) lines.push('slackpacked');
      if (d.gain) lines.push(`${n0(d.gain)} ft gain`);
      seg.addEventListener('pointermove', (e) => tipAt(e, lines.join('<br>')));
      seg.addEventListener('pointerleave', tipOff);
      track.append(seg);
    }
    bar.append(track);
    const rest = document.createElement('span'); rest.className = 'ph-rest ' + p.endedBy; rest.textContent = p.endedBy === 'zero' ? 'Z'.repeat(Math.min(5, p.rest.filter((d) => d.kind === 'zero').length)) : p.endedBy === 'skip' ? 'skip' : p.endedBy === 'open' ? '▸' : '';
    bar.append(rest);
    row.append(bar);
    const r = document.createElement('div'); r.className = 'ph-num';
    r.innerHTML = `<span><b>${n1(tot)}</b> mi</span>` + (opts.load && p.packMax != null ? `<small>${p.pack0}→${p.packMax} lb</small>` : p.neros ? `<small>${p.neros} nero${p.neros > 1 ? 's' : ''}</small>` : '');
    row.append(r);
    const box = host.parentElement || host;
    row.addEventListener('pointerenter', () => { for (const x of box.querySelectorAll(`[data-ph="${p.n}"]`)) x.classList.add('on'); });
    row.addEventListener('pointerleave', () => { for (const x of box.querySelectorAll('[data-ph].on')) x.classList.remove('on'); });
    host.append(row);
  }
}

/** The phase table. opts.load = PCT columns (total, under load, pack); otherwise AT columns (neros, laps, slackpacked).
    @param {Element} host @param {Phase[]} P @param {{ load?: boolean }} [opts] */
export function renderTable(host, P, opts = {}) {
  const head = opts.load
    ? ['#', 'Dates', 'Days', 'Logged mi', 'Total mi', 'Mi/day', 'Under load', 'Pack', 'Gain ft', 'Hours', 'Then']
    : ['#', 'Dates', 'Days', 'Neros', 'Miles', 'Mi/day', 'Best day', 'Miles before each nero', 'Under load', 'Gain ft', 'Then'];
  const rows = P.map((p) => {
    const per = (opts.load ? p.total ?? p.miles : p.miles) / p.len;
    const lapTxt = p.laps.filter((l) => l.end).map((l) => `${n0(l.miles)} (${l.days} d)`).join(' · ') || '—';
    const then = `${restLabel(p)}${p.rest.length && p.rest[0].where ? ` · ${esc(p.rest[0].where)}` : ''}`;
    const cells = opts.load
      ? [p.n, span(p.start, p.end), p.len, n1(p.miles), p.total == null ? '—' : n1(p.total), n1(per),
        `${n1(p.loaded)} <small>${p.miles ? Math.round((p.loaded / p.miles) * 100) : 0}%</small>`,
        p.packMax == null ? '—' : `${p.pack0} → ${p.packMax} lb${p.packUp ? ` <small>+${p.packUp}</small>` : ''}`, n0(p.gain), n1(p.hours), then]
      : [p.n, span(p.start, p.end), p.len, p.neros || '—', n1(p.miles), n1(per), n1(p.best), lapTxt,
        p.loaded < p.miles ? `${n1(p.loaded)} <small>${n1(p.miles - p.loaded)} slack</small>` : n1(p.loaded), n0(p.gain), then];
    return `<tr data-ph="${p.n}"${p.endedBy === 'open' ? ' class="open"' : ''}>${cells.map((c, k) => `<td${!opts.load && k === 7 ? ' class="laps"' : ''}>${c}</td>`).join('')}</tr>`;
  });
  host.innerHTML = `<table class="ph-table"><thead><tr>${head.map((h, k) => `<th${!opts.load && k === 7 ? ' class="laps"' : ''}>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
}

/** AT 2019 trail log (step-song/data/at2019-log.json) → phase days. Unknown days count as hiking days with no miles.
    @param {import('./types.js').AtLog} log @returns {PhaseDay[]} */
export function atDays(log) {
  return log.days.map((d) => {
    /** @type {PhaseDay['kind']} */ const kind = d.kind === 'zero' || d.kind === 'skip' || d.kind === 'nero' ? d.kind : 'hike';
    const mi = d.kind === 'unknown' ? null : d.hiked_miles ?? 0;
    return { date: d.date, kind, miles: mi, loaded: d.mode === 'Slackpacked' ? 0 : mi || 0, pack: null, gain: d.gain_ft || 0, hours: d.moving_h || 0, where: d.location || '' };
  });
}
