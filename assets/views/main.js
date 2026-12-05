/* The home page shell: picks the view from the hash, loads its data and its module on first use, and runs the private-data panel.
   Each view module exports render(sub) and may export subTitle() (a prefix for the browser tab) and available (false hides it). */
// @ts-check
import { $, el, loadJSON } from '../core.js';
import { loadData, loadBreakdowns, loadBox, PRIV, DS, store, openBox, b64d, b64e } from './state.js';

/** A view module: the export main.js calls, plus the optional hooks above. @typedef {{ [fn: string]: any, subTitle?: () => string, available?: boolean }} ViewModule */
// view → [module, export to call, data it needs: 'summary' (Home), 'full' (daily.json and the rest) or null (none)]
// Views in DIMS also draw the per-dataset breakdowns (genre, time of day, ...), which the others never fetch.
const DIMS = new Set(['experiments', 'explore']);
/** @type {Record<string, [string, string, 'summary' | 'full' | null]>} */
const VIEWS = {
  now: ['./now.js', 'render', 'full'],
  report: ['./report.js', 'render', 'summary'],
  pct: ['./data.js', 'renderPct', 'full'], fitness: ['./data.js', 'renderTrails', 'full'], health: ['./data.js', 'renderHealth', 'full'], media: ['./data.js', 'renderProjects', 'full'], data: ['./data.js', 'renderData', 'full'],
  experiments: ['./lab.js', 'render', 'full'], explore: ['./explore.js', 'render', 'full'], calendar: ['./calendar.js', 'render', 'full'], gantt: ['./gantt.js', 'render', 'full'],
  watched: ['./movies.js', 'render', null], tools: ['./data.js', 'renderTools', 'full'], days: ['./records.js', 'render', 'full'],
};
/** @type {Record<string, string>} */
const TITLES = { now: 'Now', report: 'Dashboard', tools: 'Analyses', days: 'Days', pct: 'PCT', watched: 'Movies & TV', fitness: 'Fitness', health: 'Health', media: 'Media', data: 'Data', experiments: 'Lab', explore: 'Explorer', calendar: 'Calendar', gantt: 'Gantt' };   // browser tab + history
// Three sections (Nov 29 2026): Now (the momentum heatmap) · Projects (every page that pulls something out of the data) · Raw (the data itself, behind the passphrase)
/** @type {Record<string, string>} */
const NAV_OF = { now: 'now', report: 'projects', pct: 'projects', fitness: 'projects', health: 'projects', media: 'projects', watched: 'projects', experiments: 'projects', tools: 'projects',
  data: 'raw', days: 'raw', explore: 'raw', calendar: 'raw', gantt: 'raw' };
const RAW = new Set(['data', 'days', 'explore', 'calendar', 'gantt']);
/** @type {Record<string, string>} */
const ALIAS = { highlights: 'fitness', trails: 'fitness', projects: 'report', dashboard: 'report', home: 'now', movies: 'watched', raw: 'data' };

// Fetch a view's module (and its imports) while its data loads, without running it before the data is in.
const preloaded = new Set();
/** @param {string} path */
function preload(path) {
  if (preloaded.has(path)) return; preloaded.add(path);
  document.head.append(el('link', { rel: 'modulepreload', href: new URL(path, import.meta.url).href }));
}
const REPORT_JSON = ['pct-training/data/training.json', 'meta-log/data/months.json', 'meta-log/data/seasons.json'];

let booted = false, turn = 0;
async function route() {
  const [base, sub] = location.hash.slice(1).split('/');
  let v = VIEWS[ALIAS[base] || base] ? ALIAS[base] || base : 'now';
  if (base === 'experiments' && sub === 'race') { location.replace('pct-training/#low-tide'); return; }
  const my = ++turn, [path, fn, need] = VIEWS[v];
  /** @type {ViewModule} */
  let mod;
  preload(path);
  if (v === 'report') for (const u of REPORT_JSON) loadJSON(u, { optional: true });   // the hero and season panels ask for these one after another
  try {
    if (need) await (DIMS.has(v) ? loadBreakdowns() : loadData(need === 'full'));
    mod = await import(path);
  } catch (e) {
    const msg = el('div', { className: 'err', text: 'Could not load the data files (' + (e instanceof Error ? e.message : String(e)) + '). Run `python3 scripts/build_meta_log.py`, and preview over http://localhost, not file://.' });
    if ($('#boot')) $('#boot').replaceWith(msg); else $('#v-' + v).prepend(msg);
    return;
  }
  if (mod.available === false) { v = 'now'; if (my === turn) { location.replace('#now'); } return; }
  if (my !== turn) return;   // a newer hash arrived while this one loaded
  if (!booted) {
    booted = true; $('#boot')?.remove();
    try { await Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 1500))]); } catch (e) {}
    if (my !== turn) return;
  }
  const locked = RAW.has(v) && !PRIV.open;
  for (const k in VIEWS) $('#v-' + k).hidden = k !== v || locked;
  window.SiteNav?.here(NAV_OF[v]);
  const sec = NAV_OF[v];
  $('#subnav').hidden = sec !== 'raw'; $('#subnav-p').hidden = sec !== 'projects';
  privPanel();   // wires the form once; the panel is the Raw lock, and shows (to lock again) on Data once open
  $('#priv').hidden = !(locked || (v === 'data' && PRIV.open));
  for (const a of document.querySelectorAll('#subnav a, #subnav-p a')) { if (!(a instanceof HTMLAnchorElement)) continue; if ((a.dataset.v || (a.getAttribute('href') || '').slice(1)) === v) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  if (locked) { document.title = 'Data · JSBV.LIFE'; $('#priv-pass')?.focus({ preventScroll: true }); return; }
  const r = mod[fn](sub);
  document.title = (mod.subTitle ? mod.subTitle() : '') + (TITLES[v] ? TITLES[v] + ' · ' : '') + 'JSBV.LIFE';
  await r;
}

// ---- private data panel (Home and Data), wired once the data that names the datasets is in
let privWired = false;
function privPanel() {
  if (privWired) return; privWired = true;
  const can = window.crypto && crypto.subtle;
  if (!can) { $('#priv-form').hidden = true; $('#priv-state').textContent = 'This browser can\'t check the passphrase here (it needs https or localhost).'; return; }
  const names = PRIV.ids.map((id) => DS[id] ? DS[id].name : id);
  if (PRIV.open) { const nav = document.querySelector('nav.site.primary');
    if (nav && !nav.querySelector('.priv-on')) nav.append(el('a', { className: 'priv-on', href: '#data', title: 'Data unlocked on this browser', text: '●' }));
    secOn(); $('#priv-state').textContent = `Unlocked on this browser${names.length ? `, with the private datasets: ${names.join(', ')}` : ''}.`; }
  else $('#priv-state').textContent = 'Data is locked. The passphrase is the one for the private data.';
  $('#priv-lock').onclick = () => { store.clear(); location.hash = '#now'; location.reload(); };
  const pass = /** @type {HTMLInputElement} */ ($('#priv-pass')), keep = /** @type {HTMLInputElement} */ ($('#priv-keep'));
  $('#priv-form').onsubmit = async (ev) => {
    ev.preventDefault(); const msg = $('#priv-msg'); msg.textContent = 'Checking…';
    const box = await loadBox();
    if (!box) { msg.textContent = 'No sealed file (meta-log/data/private.enc.json) to check the passphrase against.'; return; }
    try {
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.value.trim()), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b64d(box.salt), iterations: box.iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, true, ['decrypt']);
      await openBox(key);
      store.set({ k: b64e(await crypto.subtle.exportKey('raw', key)), salt: box.salt }, keep.checked);
      msg.textContent = 'Unlocked. Loading…'; location.reload();
    } catch (e) { msg.textContent = 'That passphrase doesn\'t open it.'; pass.select(); }
  };
}
function secOn() { $('#priv').classList.add('on'); $('#priv-form').hidden = true; $('#priv-lock').hidden = false; }

addEventListener('hashchange', route);
route();
