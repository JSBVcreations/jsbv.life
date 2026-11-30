/* Raw › Days (#days): every dataset's day rows as a plain table, one year at a time (this year first), and CSV downloads
   of one dataset or all of them. The same numbers the rest of the site reads (meta-log/data/days/); sealed datasets appear
   only once unlocked. Hash: #days/<dataset id>. */
import { $, el, iso, dateLabel, num } from '../core.js';
import { daily, DS, YR, today } from './state.js';

const S = { ds: null, yr: null };
const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
const save = (name, rows) => { const a = el('a', { href: URL.createObjectURL(new Blob([rows.join('\n')], { type: 'text/csv' })), download: name }); document.body.append(a); a.click(); a.remove(); };
const list = () => daily.datasets.filter((d) => d.grain === 'day' || d.grain === 'month');
function csvOf(ds) {
  const out = [['date', ...ds.metrics.map((m) => `${m.id} (${m.unit})`)].map(q).join(',')];
  for (let k = 0; k < ds.n; k++) { const i = ds.offset + k; if (i > today) break; if (ds.metrics.every((m) => m.v[k] == null)) continue;
    out.push([iso(i), ...ds.metrics.map((m) => m.v[k] == null ? '' : +(+m.v[k]).toFixed(4))].join(',')); }
  return out;
}
function csvAll() {
  const out = [['dataset', 'metric', 'unit', 'date', 'value'].map(q).join(',')];
  for (const ds of list()) for (const m of ds.metrics) m.v.forEach((v, k) => { if (v != null && ds.offset + k <= today) out.push([ds.id, m.id, q(m.unit), iso(ds.offset + k), +(+v).toFixed(4)].join(',')); });
  return out;
}

export function render(sub) {
  const L = list(); if (!L.length) return;
  S.ds = DS[sub] && L.includes(DS[sub]) ? DS[sub] : S.ds || DS.move || L[0];
  const ds = S.ds, years = []; for (let y = YR[ds.from]; y <= YR[Math.min(ds.end, today)]; y++) years.push(y);
  if (!years.includes(S.yr)) S.yr = years[years.length - 1];
  const sel = el('select', { id: 'r-ds', onchange: () => { location.hash = '#days/' + sel.value; } }, L.map((d) => el('option', { value: d.id, text: d.name, selected: d === ds })));
  const ysel = el('select', { onchange: () => { S.yr = +ysel.value; render(ds.id); } }, years.map((y) => el('option', { value: y, text: y, selected: y === S.yr })));
  $('#r-ctl').replaceChildren(
    el('label', { className: 'field' }, [el('span', { text: 'Dataset' }), sel]),
    el('label', { className: 'field' }, [el('span', { text: 'Year' }), ysel]),
    el('button', { type: 'button', className: 'btn go', text: `Save ${ds.name} CSV`, onclick: () => save(`jsbv-${ds.id}.csv`, csvOf(ds)) }),
    el('button', { type: 'button', className: 'btn', text: 'Save every dataset CSV', onclick: () => save('jsbv-all-days.csv', csvAll()) }));
  const rows = [];
  for (let k = 0; k < ds.n; k++) { const i = ds.offset + k; if (YR[i] !== S.yr || i > today) continue; if (ds.metrics.every((m) => m.v[k] == null)) continue;
    rows.push(el('tr', {}, [el('td', { text: dateLabel(i) }), ...ds.metrics.map((m) => el('td', { text: m.v[k] == null ? '' : num(m.v[k], '').trim() }))])); }
  rows.reverse();   // newest first
  $('#r-meta').textContent = `${ds.source || ''} · ${rows.length} days with data in ${S.yr} · ${dateLabel(ds.from)} – ${dateLabel(ds.end)}${ds.note ? ' · ' + ds.note : ''}`;
  $('#r-table').replaceChildren(el('thead', {}, el('tr', {}, [el('th', { scope: 'col', text: 'Date' }), ...ds.metrics.map((m) => el('th', { scope: 'col', text: `${m.name} (${m.unit})` }))])), el('tbody', {}, rows));
}
