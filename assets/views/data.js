/* Data directory (#data) and the hubs: Fitness (#fitness), Health (#health), Media (#media). */
// @ts-check
import { $, el, dayIndex, iso, MON, dateLabel, num, loadJSON } from '../core.js';
import { DOW, DS, DS_C, MO, PRIV, TLS, WK, YR, asLine, daily, lastYear, linkRow, openInExplorer, sumRange, today, yearStart } from './state.js';
/** @typedef {import('../types.js').LoadedDataset} LoadedDataset @typedef {import('../types.js').Fortnite} Fortnite
    @typedef {import('../types.js').FortniteSeason} FortniteSeason @typedef {import('../types.js').Training} Training
    @typedef {import('./state.js').Line} Line */
// ================================================================ DATA DIRECTORY + HIGHLIGHTS
// Where each dataset's own page lives, and a line about it. A dataset missing here still gets a card with "Chart it".
/** @type {Record<string, { blurb: string, links: [string, string][] }>} */
const DIR = {
  move: { blurb: 'Steps, distance and stairs from the phone in my pocket.', links: [['step-song/', 'Open STEP//SONG']] },
  exercise: { blurb: 'Exercise minutes as Apple Health counts them, by time of day. The training build shows up here first.', links: [['pct-training/', 'Open PCT//PREP']] },
  body: { blurb: 'Resting and walking heart rate, the day\'s lowest and highest, heart rate variability and hours of sleep.', links: [['pct-training/#recovery', 'Open PCT//PREP']] },
  music: { blurb: 'Every Spotify play, by genre, time of day and how much of the track got heard.', links: [['step-song/', 'Open STEP//SONG']] },
  photos: { blurb: 'The photo library by capture date, type and how much of it is sorted. Numbers only.', links: [['photo-library/', 'Open PHOTO//SORT']] },
  lightroom: { blurb: 'The proper photography: frames shot per month and how far the ratings have got.', links: [['photo-library/#proper', 'Open PHOTO//SORT']] },
  watch: { blurb: 'Movies and TV watched this year, with the covers.', links: [['#movies', 'Open Movies & TV']] },
  calls: { blurb: 'Phone calls by count, length and time of day. Not who they were with.', links: [['phone/#capture', 'Capture rate']] },
  phone: { blurb: 'Cellular calls, texts and mobile data from AT&T, every person an alias.', links: [['phone/', 'Open PHONE//LINES']] },
  moon: { blurb: 'New and full moons, the sign each falls in, and how lit the Moon is every day.', links: [['astro/#lens', 'Data by lunar phase'], ['astro/#sky', 'Sky table']] },
  breath: { blurb: 'Wim Hof breathing sessions: rounds per sitting and how long each breath was held.', links: [] },
  games: { blurb: 'Daily web games (Map Tap, Krillion, Wordle and more): each play against every play of that game, as a percentile.', links: [['games/#daily', 'Open GAME//LOG']] },
};
for (const d of daily.datasets) if (d.site && d.site.blurb && !DIR[d.id]) DIR[d.id] = { blurb: d.site.blurb, links: [] };
const HIDE_IN_DATA = new Set(['trail', 'fortnite', 'astro']);   // trail lives under Trails; fortnite under the Video games card; astro (the sky) under the Star Log card
/** Sum of a metric over day indexes a … b (missing days add nothing); null when there is no such metric.
    @param {string} dsId @param {string} mId @param {number} a @param {number} b @returns {number | null} */
const totalIn = (dsId, mId, a, b) => { const L = asLine(dsId, mId); if (!L) return null; let t = 0;
  for (let i = Math.max(a, L.off); i <= Math.min(b, L.off + L.n - 1); i++) t += L.v[i - L.off] || 0; return t; };
/** @param {number} i */
const longDate = (i) => { const s = iso(i); return `${MON[+s.slice(5, 7) - 1]} ${+s.slice(8, 10)}, ${s.slice(0, 4)}`; };
/** @type {{ span: 'year' | 'all' }} */
const DV = { span: 'year' };   // the Data table totals this year by default; 'all' = everything on record
// Video games: season-grain data with its own page (games/), so it gets a card here rather than a daily.json dataset.
/** @type {Fortnite | null | undefined} */
let GAMES;
async function gamesCard() {
  if (GAMES === undefined) { GAMES = await loadJSON('games/data/fortnite.json', { optional: true }); }
  if (!GAMES) return null;
  const S = GAMES.seasons, played = S.filter((s) => s.level), yr = String(lastYear), inYr = played.filter((s) => (s.end || s.start).slice(0, 4) === yr);
  /** @param {FortniteSeason[]} a @param {'wins' | 'level'} k */
  const sum = (a, k) => a.reduce((t, s) => t + (s[k] || 0), 0);
  return el('div', { className: 'card', style: '--acc:#c77dff' }, [
    el('h3', { text: 'GAME//LOG' }),
    el('dl', {}, DV.span === 'year'
      ? [el('dt', { text: 'Seasons ended in ' + yr }), el('dd', { text: String(inYr.length) }), el('dt', { text: 'Wins' }), el('dd', { text: num(sum(inYr, 'wins')) }),
         el('dt', { text: 'Levels' }), el('dd', { text: num(sum(inYr, 'level')) }), ]
      : [el('dt', { text: 'Seasons played' }), el('dd', { text: String(played.length) }), el('dt', { text: 'Wins' }), el('dd', { text: num(GAMES.totals.wins) }),
         el('dt', { text: 'Levels' }), el('dd', { text: num(GAMES.totals.levels) }), ]),
    linkRow([['games/#daily', 'Daily games'], ['games/#records', 'Highs and lows'], ['games/#links', 'Links'], ['games/#fortnite', 'Fortnite'], ...(DS.fortnite ? [[() => openInExplorer([['fortnite', 'wins', null, [], false], ['fortnite', 'level', null, [], false]], DS.fortnite.offset, DS.fortnite.end), 'Chart it']] : [])]),
  ]);
}
// One table: every dataset, its own last day and how fresh that is, the span's days with data and its main number.
// Records under it: the best day, week (Sun–Sat, 5+ days) and month (20+ days) each metric has, with the dates.
/** @param {number} age @returns {[string, string]} */
const FRESH = (age) => (age <= 7 ? ['fresh', 'up to date'] : age <= 30 ? ['aging', age + ' days old'] : ['stale', age + ' days old']);
const LOW_BEST = new Set(['body:resting_hr', 'body:walking_hr', 'body:hr_low']);
/** @type {[string, string][]} */
const REC = [['move', 'steps'], ['move', 'miles'], ['move', 'flights'], ['exercise', 'minutes'], ['lifting', 'volume'], ['body', 'resting_hr'], ['body', 'hrv'], ['body', 'sleep_h'],
  ['breath', 'sessions'], ['music', 'minutes'], ['watch', 'minutes'], ['calls', 'minutes'], ['photos', 'items']];
/** @param {LoadedDataset} ds @param {string} clusterLabel */
function dsRow(ds, clusterLabel) {
  const info = DIR[ds.id] || { links: [] }, a = DV.span === 'year' ? Math.max(ds.offset, dayIndex(`${lastYear}-01-01`)) : ds.offset, inSpan = a <= ds.end, m = ds.metrics[0];
  const k = inSpan ? m.v.slice(a - ds.offset, ds.end - ds.offset + 1) : [], nn = /** @type {number[]} */ (k.filter((x) => x != null)), unitDays = ds.grain === 'month' ? 'months' : 'days';
  const main = !inSpan ? '—' : m.agg === 'mean' ? num(nn.length ? nn.reduce((t, x) => t + x, 0) / nn.length : null, m.unit) + ' avg' : num(nn.reduce((t, x) => t + x, 0), m.unit);
  const age = Math.max(0, today - ds.end), [fc, ft] = ds.id === 'moon' ? ['fresh', 'computed'] : FRESH(age), page = info.links[0];
  return el('tr', {}, [
    el('td', { className: 'l' }, [el('i', { className: 'sw', style: `background:${DS_C[ds.id] || m.color || '#9b7bff'}` }), page ? el('a', { href: page[0], text: ds.name }) : ds.name]),
    el('td', { className: 'l dim', text: clusterLabel }),
    el('td', { className: 'l', text: m.name }), el('td', { text: main }),
    el('td', { text: inSpan ? `${nn.length.toLocaleString()} ${unitDays}` : '—' }),
    el('td', { text: longDate(ds.from) }), el('td', { text: longDate(ds.end) }),
    el('td', { className: 'l' }, [el('i', { className: 'fdot ' + fc, title: ft }), ft]),
    el('td', {}, [el('button', { type: 'button', className: 'chip', text: 'Chart', onclick: () => openInExplorer([[ds.id, m.id, null, [], false]], inSpan ? a : ds.offset, ds.end) })]),
  ]);
}
/** The best (or, with low, the lowest) day, week or month: keyFn groups day indexes, need is the days a group needs.
    @param {Line} L @param {(i: number) => number} keyFn @param {number} need @param {boolean} low
    @returns {{ v: number, a: number } | null} */
function bestOf(L, keyFn, need, low) {
  /** @type {Map<number, { s: number, c: number, a: number }>} */
  const acc = new Map(); for (let j = 0; j < L.n; j++) { const v = L.v[j]; if (v == null) continue; const i = L.off + j, key = keyFn(i); let o = acc.get(key); if (!o) acc.set(key, (o = { s: 0, c: 0, a: i })); o.s += v; o.c++; }
  /** @type {{ v: number, a: number } | null} */
  let best = null; for (const o of acc.values()) { if (o.c < need) continue; const v = L.agg === 'mean' ? o.s / o.c : o.s; if (!best || (low ? v < best.v : v > best.v)) best = { v, a: o.a }; }
  return best;
}
function recordsTable() {
  /** @type {HTMLTableRowElement[]} */
  const rows = [];
  for (const [dsId, mId] of REC) { const ds = DS[dsId], m = ds && ds.metrics.find((x) => x.id === mId); if (!m) continue;
    { const L = asLine(ds.id, m.id); if (!L) continue; const low = LOW_BEST.has(ds.id + ':' + m.id);
      /** @typedef {(i: number) => number} DayFn */
      const d = bestOf(L, (i) => i, 1, low), w = bestOf(L, (i) => WK[i], 5, low), mo = bestOf(L, (i) => MO[i], 20, low); if (!d) continue;
      /** @param {{ v: number, a: number } | null} b @param {(i: number) => string} label @param {DayFn} a2 @param {DayFn} b2 */
      const cell = (b, label, a2, b2) => el('td', {}, b ? [num(b.v, m.unit), el('small', {}, [el('a', { href: '#explore', text: label(b.a), onclick: (/** @type {Event} */ ev) => { ev.preventDefault(); openInExplorer([[ds.id, m.id, null, [], false]], a2(b.a), b2(b.a)); } })])] : ['—']);
      /** @type {DayFn} */ const wkA = (i) => i - DOW[i], /** @type {DayFn} */ moA = (i) => { const s = iso(i); return dayIndex(s.slice(0, 8) + '01'); }, /** @type {DayFn} */ moB = (i) => { const s = iso(i), y = +s.slice(0, 4), mm = +s.slice(5, 7); return dayIndex(mm === 12 ? `${y + 1}-01-01` : `${y}-${String(mm + 1).padStart(2, '0')}-01`) - 1; };
      rows.push(el('tr', {}, [el('td', { className: 'l' }, [el('i', { className: 'sw', style: `background:${m.color || DS_C[ds.id]}` }), m.name, el('small', { text: ds.name + (low ? ' · lowest' : L.agg === 'mean' ? ' · average' : '') })]),
        cell(d, longDate, (i) => i - 15, (i) => i + 15), cell(w, (i) => 'week of ' + longDate(wkA(i)), (i) => wkA(i) - 28, (i) => wkA(i) + 34), cell(mo, (i) => MON[+iso(i).slice(5, 7) - 1] + ' ' + iso(i).slice(0, 4), (i) => moA(i) - 92, (i) => moB(i) + 92)])); } }
  return [el('thead', {}, el('tr', {}, ['Metric', 'Best day', 'Best week', 'Best month'].map((h, i) => el('th', { scope: 'col', className: i ? '' : 'l', text: h })))), el('tbody', {}, rows)];
}
function renderData() {
  $('#d-span').replaceChildren(.../** @type {['year' | 'all', string][]} */ ([['year', String(lastYear)], ['all', 'ALL TIME']]).map(([v, label]) => el('button', { type: 'button', text: label, 'aria-pressed': String(DV.span === v), onclick: () => { DV.span = v; renderData(); } })));
  /** @type {Record<string, string>} */
  const CLUSTER = { move: 'fitness', exercise: 'fitness', lifting: 'fitness', trail: 'fitness', body: 'health', breath: 'health', water: 'health', moon: 'sky' };
  /** @param {LoadedDataset} d */
  const clusterOf = (d) => CLUSTER[d.id] || (d.site && d.site.group ? 'health' : 'media');
  const groups = [['fitness', 'Fitness'], ['health', 'Health'], ['media', 'Media'], ['sky', 'Sky']];
  const body = el('tbody', {}, groups.flatMap(([k, label]) => daily.datasets.filter((d) => !HIDE_IN_DATA.has(d.id) && clusterOf(d) === k).map((d) => dsRow(d, label))));
  $('#d-table').replaceChildren(el('thead', {}, el('tr', {}, ['Dataset', 'Group', 'Main number', DV.span === 'year' ? String(lastYear) : 'All time', 'With data', 'Since', 'Through', 'Fresh', ''].map((h, i) => el('th', { scope: 'col', className: [0, 1, 2, 7].includes(i) ? 'l' : '', text: h })))), body);
  $('#d-records').replaceChildren(...recordsTable());
}
// Projects › Analyses (#tools): the pages that read across datasets, STATUS//BOARD, plus the games card (moved off Data on Nov 29 2026)
function renderTools() {
  gamesCard().then((c) => { $('#d-games').replaceChildren(...(c ? [c] : [])); });
  $('#d-tools').replaceChildren(
    el('div', { className: 'card', style: '--acc:#3ff0ff' }, [el('h3', { text: 'Lab' }), linkRow([['#experiments/links', 'Links'], ['#experiments/shifts', 'Shifts'], ['#experiments/ridge', 'Ridgeline'], ['#experiments/clock', 'Decade clock'], ['#experiments/wimhof', 'Wim Hof'], ['#experiments/eras', 'Musical eras']])]),
    el('div', { className: 'card', style: '--acc:#ff6fd8' }, [el('h3', { text: 'TIME//LINES' }), ...(TLS && TLS.timelines.length ? [el('dl', {}, TLS.timelines.flatMap((t) => [el('dt', { text: t.name }), el('dd', { text: `${t.start} → ${t.end}` })]))] : []), linkRow([['timelines/', 'Open TIME//LINES']])]),
    el('div', { className: 'card', style: '--acc:#b6ff5c' }, [el('h3', { text: 'STATUS//BOARD' }), linkRow([['status/#board', 'Board'], ['status/#table', 'Table']])]),
    el('div', { className: 'card', style: '--acc:#9b7bff' }, [el('h3', { text: 'COLLEGE//LOAD' }), linkRow([['college/#trend', 'GPA'], ['college/#load', 'Load'], ['college/#roles', 'Roles'], ['college/#data', 'Data by term']])]),
    el('div', { className: 'card', style: '--acc:#9b7bff' }, [el('h3', { text: 'REPORT//CARDS' }), linkRow([['months/', 'Months'], ['months/#seasons', 'Seasons']])]),
    el('div', { className: 'card', style: '--acc:#c7a6ff' }, [el('h3', { text: 'SKY//LOG' }), linkRow([['sky/', 'Wheel'], ['astro/#now', 'Transits now'], ['astro/#lens', 'Data by Moon + retrograde']])]));
}
// ================================================================ TRAILS + PROJECTS
// Section indexes. Each card's links open the target page on the right tab (see assets/site.js on those pages).
/** @param {string[][]} rows  [href, label, (unused subtitle)] */
const jump = (rows) => el('div', { className: 'jump' }, rows.map(([href, label]) => el('a', { href, text: label })));   // the old third field (a subtitle) is no longer shown
/** @type {Training | null | undefined} */
let TRN;   // pct-training/data/training.json, fetched once
// PCT (#pct): the PCT and AT 2019 cards; Fitness (#fitness): BODY//MAP, IRON//LOG, Movement
async function renderPct() { await renderTrails('pct'); }
async function renderTrails(which = 'fitness') {
  /** @type {HTMLElement[]} */
  const cards = [], T = daily.datasets.find((d) => d.id === 'trail');
  if (TRN === undefined) { TRN = await loadJSON('pct-training/data/training.json', { optional: true }); }
  if (TRN) {
    const P = TRN.plan, W = TRN.weeks, tISO = iso(today), start = dayIndex(P.start), left = start - today, cur = W.find((w) => tISO >= w.start && tISO <= w.end);
    cards.push(el('div', { className: 'card pct' }, [
      el('h3', { text: 'Pacific Crest Trail 2027' }),
      el('div', { className: 'big2' }, [String(Math.abs(left)), el('small', { text: left >= 0 ? `days to the northbound start, ${dateLabel(start)}` : 'days on trail' })]),
      cur ? el('div', { className: 'kv' }, [el('span', {}, [`week ${cur.week} · ${cur.phase} `, el('b', { text: `${num(cur.miles)} / ${num(cur.target_miles || 0)} mi` })])]) : null,
      jump([['pct-training/#plan', 'Plan', 'weekly targets + hike log'], ['pct-training/#calendar', 'Calendar', 'week rows, plan vs walked'], ['pct-training/#low-tide', 'Low tide', '2019 pre-AT walking as the floor'], ['pct-training/#days', 'Days', 'last six weeks, 2026'],
        ['pct-training/#recovery', 'Recovery', 'heart rate, HRV, sleep'], ['pct-training/#pace', 'Pace', 'AT weeks + calculator'], ['pct-training/#trail-weeks', 'Trail weeks', 'runway and projection']]),
    ]));
  }
  if (T) {
    const a = T.offset, b = T.end, miles = totalIn('trail', 'log_miles', a, b), listen = totalIn('music', 'minutes', a, b);
    cards.push(el('div', { className: 'card at' }, [
      el('h3', { text: 'Appalachian Trail 2019' }),
      el('div', { className: 'big2' }, [num(miles), el('small', { text: `miles southbound in ${b - a + 1} days, ${longDate(a)} – ${longDate(b)}` })]),
      el('div', { className: 'kv' }, [el('span', {}, ['music ', el('b', { text: `${num(listen == null ? null : listen / 60)} h` })])]),
      jump([['trail/#log', 'Trail log'], ['trail/#trail-weeks', 'Weeks'], ['trail/#trail-states', 'States'], ['trail/#trail-hours', 'Hiking hours'],
        ['trail/#trail-calendar', 'Calendar'], ['trail/#radio', 'Radio'], ['trail/#replay', 'Day replay'], ['trail/#map', 'Soundtrack map']]),
      linkRow([[() => openInExplorer([['trail', 'log_miles', null, [], false], ['move', 'steps', null, [], false]], a, b), 'Chart it in the explorer']]),
    ]));
  }
  const HV = await import('./hubviz.js'), put = (/** @type {string} */ id, /** @type {(Node | null | undefined)[]} */ xs) => $(id).replaceChildren(.../** @type {Node[]} */ (xs.filter(Boolean)));
  if (which === 'pct') { put('#pct-dash', [HV.runwayFan(TRN ?? null), HV.loadRatio()]); $('#pct-cards').replaceChildren(...(cards.length ? cards : [el('p', { className: 'note', text: 'Nothing here yet.' })])); return; }
  put('#fitness-dash', [HV.avgYear('move', 'steps', 'Steps'), HV.streaks([['10,000 steps', 'move', 'steps', (v) => v >= 10000], ['5 miles', 'move', 'miles', (v) => v >= 5], ['30 min exercise', 'exercise', 'minutes', (v) => v >= 0.5], ['10 flights', 'move', 'flights', (v) => v >= 10]])]);
  cards.length = 0;
  cards.push(el('div', { className: 'card body' }, [
    el('h3', { text: 'BODY//MAP' }),
    el('div', { className: 'big2' }, ['19', el('small', { text: 'muscle groups · load, recovery, stretches' })]),
    jump([['body/', 'Recovery', 'what is still loaded'], ['body/#strain', '10 days', 'load added lately']]),
  ]));
  cards.push(el('div', { className: 'card iron' }, [
    el('h3', { text: 'IRON//LOG' }),
    el('div', { className: 'big2' }, ['2015–2025', el('small', { text: 'every gym log' })]),
    jump([['fitness/#overview', 'Overview', 'every log on one timeline'], ['fitness/#lifts', 'Big four', 'squat, bench, deadlift, press'], ['fitness/#sessions', 'Sessions', 'every set of every session'],
      ['fitness/#exercises', 'Exercises', 'what got trained'], ['fitness/#cardio', 'Cardio', 'the 2016 running log'], ['fitness/#bodyweight', 'Bodyweight', 'pushups and pullups']]),
  ]));
  if (DS.move) { const M = DS.move; cards.push(el('div', { className: 'card' }, [el('h3', { text: 'Movement' }),
    el('div', { className: 'big2' }, [num(totalIn('move', 'miles', yearStart(M.end), M.end)), el('small', { text: `mi walked in ${YR[M.end]} · through ${dateLabel(M.end)}` })]),
    linkRow([[() => openInExplorer([['move', 'steps', null, [], false], ['exercise', 'minutes', null, [], false]], yearStart(M.end), M.end), 'Chart it'], ['step-song/#decade', 'Ten years of steps']])])); }
  $('#t-cards').replaceChildren(...(cards.length ? cards : [el('p', { className: 'note', text: 'Nothing here yet.' })]));
}
async function renderHealth() {
  const HV = await import('./hubviz.js');
  $('#health-dash').replaceChildren(.../** @type {Node[]} */ ([HV.baselineBands([['body', 'resting_hr', 'Resting HR'], ['body', 'hrv', 'HRV'], ['body', 'sleep_h', 'Sleep']]), HV.sleepClock(),
    HV.streaks([['7 h sleep', 'body', 'sleep_h', (v) => v >= 7], ['Breathwork', 'breath', 'sessions', (v) => v >= 1], ['HRV over 70 ms', 'body', 'hrv', (v) => v > 70]])].filter(Boolean)));
  /** @type {HTMLElement[]} */
  const cards = [], B = DS.body, last30 = (/** @type {string} */ ds, /** @type {string} */ m) => { const d = DS[ds], L = asLine(ds, m); if (!d || !L) return null; const r = sumRange(L, d.end - 29, d.end); return r.cnt ? (L.agg === 'mean' ? r.sum / r.cnt : r.sum) : null; };
  if (B) cards.push(el('div', { className: 'card hr' }, [
    el('h3', { text: 'Heart + sleep' }),
    el('div', { className: 'kv' }, [['resting_hr', 'resting', 'bpm'], ['hrv', 'HRV', 'ms'], ['sleep_h', 'sleep', 'h'], ['walking_hr', 'walking', 'bpm']].map(([m, lab, u]) => { const v = last30('body', m); return v == null ? null : el('span', {}, [lab + ' ', el('b', { text: `${num(v)} ${u}` })]); })),
    el('div', { className: 'tag', text: `last 30 days · through ${dateLabel(B.end)}` }),
    jump([['pct-training/#recovery', 'Recovery', 'heart rate, HRV, sleep vs training'], ['body/', 'BODY//MAP', 'muscle load + stretches'], ['months/', 'REPORT//CARDS'], ['#experiments/links', 'Links']]),
    linkRow([[() => openInExplorer([['body', 'resting_hr', null, [], false], ['body', 'hrv', null, [], false]], Math.max(B.offset, yearStart(B.end)), B.end), 'Chart it']]),
  ]));
  if (DS.breath) { const Bt = DS.breath; cards.push(el('div', { className: 'card br' }, [
    el('h3', { text: 'Breathwork' }),
    el('div', { className: 'big2' }, [num(totalIn('breath', 'sessions', Math.max(Bt.offset, yearStart(Bt.end)), Bt.end)), el('small', { text: `sessions in ${YR[Bt.end]} · through ${dateLabel(Bt.end)}` })]),
    jump([['#experiments/wimhof', 'Does Wim Hof work?', 'holds vs heart + sleep']]),
    linkRow([[() => openInExplorer([['breath', 'sessions', null, [], false], ['breath', 'avg_hold', null, [], false]], Math.max(Bt.offset, yearStart(Bt.end)), Bt.end), 'Chart it']]),
  ])); }
  if (DS.water) { const W = DS.water; cards.push(el('div', { className: 'card wa' }, [
    el('h3', { text: 'Water' }),
    el('div', { className: 'big2' }, [num(totalIn('water', 'liters', W.offset, W.end)), el('small', { text: `L · ${dateLabel(W.offset)} – ${dateLabel(W.end)}` })]),
    linkRow([[() => openInExplorer([['water', 'liters', null, [], false]], W.offset, W.end), 'Chart it']]),
  ])); }
  for (const d of daily.datasets.filter((x) => x.site && x.site.group)) cards.push(el('div', { className: 'card' }, [el('h3', { text: d.name }),
    linkRow([[() => openInExplorer([[d.id, d.metrics[0].id, null, [], false]], d.offset, d.end), 'Chart it']])]));
  if (!PRIV.open && !daily.datasets.some((x) => x.site && x.site.group)) cards.push(el('div', { className: 'card' }, [el('h3', { text: 'Private' }), linkRow([['#data', 'Unlock on Raw']])]));
  $('#h-cards').replaceChildren(...cards);
}
function renderProjects() {
  const M = DS.move, U = DS.music, /** @type {HTMLElement[]} */ cards = [];
  if (M || U) {
    const steps = (M && totalIn('move', 'steps', M.offset, M.end)) || 0, hrs = ((U && totalIn('music', 'minutes', U.offset, U.end)) || 0) / 60;
    cards.push(el('div', { className: 'card ss' }, [
      el('h3', { text: 'STEP//SONG' }),
      el('div', { className: 'big2' }, [num(steps / 1e6, '') + 'M', el('small', { text: `steps and ${num(hrs)} hours of music on one clock` })]),
      jump([['step-song/#decade', 'Ten years', 'every day since 2016'], ['step-song/#day', 'Fortnight & day', 'hour by hour, track list'], ['step-song/#cuts', 'Cross-cuts', 'where the two meet'],]),
    ]));
  }
  const sn = daily.snapshots || {}, ph = sn.photos && sn.photos[sn.photos.length - 1];
  cards.push(el('div', { className: 'card ph' }, [
    el('h3', { text: 'PHOTO//SORT' }),
    ph ? el('div', { className: 'big2' }, [`${Math.round((ph.sorted / (ph.sorted + ph.bucket + ph.unfiled)) * 100)}%`, el('small', { text: `of ${ph.total.toLocaleString()} items sorted, snapshot ${dateLabel(dayIndex(ph.date))}` })]) : null,
    jump([['photo-library/#overview', 'Overview', 'where it stands'], ['photo-library/#captured', 'Captured', 'by date taken'], ['photo-library/#worklog', 'Work log', 'one row per snapshot'],
      ['photo-library/#space', 'Types & space', 'what is sorted, what is big'], ['photo-library/#lightroom', 'Lightroom', 'the proper photography']]),
  ]));
  if (DS.watch) { const W = DS.watch; cards.push(el('div', { className: 'card mv' }, [el('h3', { text: 'Movies & TV' }),
    el('div', { className: 'big2' }, [num(totalIn('watch', 'movies', yearStart(W.end), W.end)), el('small', { text: `movies + ${num(totalIn('watch', 'episodes', yearStart(W.end), W.end))} episodes in ${YR[W.end]}` })]),
    jump([['#movies', 'Every title', 'posters + report cards'], ['#movies/map', 'Guilty pleasures', 'the map'], ['#movies/propaganda', 'Propaganda', 'the board']])])); }
  if (DS.writing) { const Wr = DS.writing, a = Math.max(Wr.offset, yearStart(Wr.end)); cards.push(el('div', { className: 'card wr' }, [el('h3', { text: 'WORD//COUNT' }),
    el('div', { className: 'big2' }, [num(totalIn('writing', 'words', a, Wr.end)), el('small', { text: `words in ${num(totalIn('writing', 'sessions', a, Wr.end))} sessions, ${YR[Wr.end]}` })]),
    jump([['writing/#habit', 'Habit'], ['writing/#projects', 'Projects'], ['writing/#pace', 'Pace'], ['writing/#links', 'Links'], ['writing/#log', 'Log']])])); }
  gamesCard().then((c) => { if (!c) return; const host = $('#p-cards'); host.querySelector('.card.games')?.remove(); c.classList.add('games'); host.append(c); });
  if (DS.calls) { const C = DS.calls; cards.push(el('div', { className: 'card' }, [el('h3', { text: 'Phone calls' }),
    el('div', { className: 'big2' }, [num(totalIn('calls', 'minutes', yearStart(C.end), C.end), C.metrics.find((m) => m.id === 'minutes')?.unit), el('small', { text: `on the phone in ${YR[C.end]}` })]),
    linkRow([[() => openInExplorer([['calls', 'minutes', null, [], false]], yearStart(C.end), C.end), 'Chart it']])])); }
  $('#p-cards').replaceChildren(...cards);
}

export { renderData, renderTools, renderPct, renderTrails, renderHealth, renderProjects };
