/* /api/projects: STATUS//BOARD's data, kept in Redis (key "projects"), never in the repo.
   GET                         → { items, admin, updated }. Visitors and members get only rows with public: true;
                                 admins get every row. Every row starts private.
   PATCH ?id=… { public }      admin: show or hide one project on the public board
   PUT { items }               admin: import a list (the Claude inventory). Rows matched by id keep their public setting;
                               new rows come in private. Rows missing from the import are dropped. */
import { getJSON, setJSON } from '../server/store.mjs';
import { whoami, body, json, fail, handle } from '../server/auth.mjs';

const KEY = 'projects';
const FIELDS = ['id', 'name', 'category', 'status', 'last_activity', 'link', 'next_steps', 'urgency', 'importance', 'why'];
const clean = (p) => {
  const o = {};
  for (const k of FIELDS) if (p[k] != null) o[k] = p[k];
  o.next_steps = Array.isArray(o.next_steps) ? o.next_steps.filter((s) => typeof s === 'string').slice(0, 3) : [];
  return o;
};
const isAdmin = async (req) => (await whoami(req))?.role === 'admin';

export const GET = handle(async (req) => {
  const D = (await getJSON(KEY)) || { items: [] }, admin = await isAdmin(req);
  const items = admin ? D.items : D.items.filter((p) => p.public === true).map(({ public: _, ...p }) => p);
  return json({ items, admin, updated: D.updated || null });
});

export const PATCH = handle(async (req) => {
  if (!(await isAdmin(req))) return fail(403, 'Admins only.');
  const b = await body(req); if (!b || typeof b.public !== 'boolean') return fail(400, 'Send { "public": true | false }.');
  const id = new URL(req.url).searchParams.get('id');
  const D = (await getJSON(KEY)) || { items: [] }, p = D.items.find((x) => x.id === id);
  if (!p) return fail(404, 'No such project.');
  p.public = b.public; D.updated = new Date().toISOString().slice(0, 10);
  await setJSON(KEY, D);
  return json({ id, public: p.public });
});

export const PUT = handle(async (req) => {
  if (!(await isAdmin(req))) return fail(403, 'Admins only.');
  const b = await body(req); if (!b || !Array.isArray(b.items)) return fail(400, 'Send { "items": [...] }.');
  const old = new Map((((await getJSON(KEY)) || { items: [] }).items).map((p) => [p.id, p.public === true]));
  const seen = new Set(), items = [];
  for (const p of b.items) {
    if (!p || typeof p.id !== 'string' || typeof p.name !== 'string' || seen.has(p.id)) continue;
    seen.add(p.id); items.push({ ...clean(p), public: old.get(p.id) === true });
  }
  const D = { updated: new Date().toISOString().slice(0, 10), items };
  await setJSON(KEY, D);
  return json({ count: items.length, public: items.filter((p) => p.public).length });
});
