/* loadDaily(root) → daily.json's content ({generated, start, snapshots, datasets}), assembled in the browser from
   meta-log/data/days/: index.json (checked every visit) plus one file per dataset, fetched as <id>.json?v=<hash> so the
   browser keeps each until it changes (scripts/build_daily_web.py writes them; vercel.json sets the caching).
   root is the path to the site root from the page: '' on the home page, '../' on a sub-page.
   Breakdowns (dims: genre, time of day, ...) live in <id>.dims.json and are left out (dims: []) unless asked for:
   { dims: true } for every dataset, or { dims: ['writing'] } for some. loadDims(root) fetches them on their own. */
import { loadJSON } from './core.js';

const DIR = 'meta-log/data/days/';

export async function loadDaily(root = '', { optional = false, dims = false } = {}) {
  const dir = root + DIR;
  const ix = await loadJSON(dir + 'index.json', { optional });
  if (!ix) return null;
  const [datasets, D] = await Promise.all([Promise.all(ix.datasets.map((d) => loadJSON(`${dir}${d.id}.json?v=${d.v}`, { optional }))), dims ? loadDims(root, dims === true ? null : dims) : {}]);
  if (datasets.includes(null)) return null;
  return { generated: ix.generated, start: ix.start, snapshots: ix.snapshots, datasets: datasets.map((d) => D[d.id] ? { ...d, dims: D[d.id] } : d) };
}

/** loadDims(root, ids?) → { datasetId: dims[] } for the datasets that have breakdowns (all of them, or only ids). */
export async function loadDims(root = '', ids = null) {
  const dir = root + DIR, ix = await loadJSON(dir + 'index.json', { optional: true });
  const want = ((ix && ix.datasets) || []).filter((d) => d.dv && (!ids || ids.includes(d.id)));
  const got = await Promise.all(want.map((d) => loadJSON(`${dir}${d.id}.dims.json?v=${d.dv}`, { optional: true })));
  return Object.fromEntries(got.filter(Boolean).map((x) => [x.id, x.dims]));
}
