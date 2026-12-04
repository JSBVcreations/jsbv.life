/* /api/users (admin only)
   GET                                   → { users: [{ name, role, created }] }
   POST { name, password, role }         create an account (role 'admin' or 'member'; members see only public projects for now)
   DELETE ?name=…                        remove an account (not your own) */
import { cmd } from '../server/store.mjs';
import { whoami, getUser, putUser, publicUser, hashPassword, passwordProblem, NAME_RE, body, json, fail, handle } from '../server/auth.mjs';

async function admin(req) { const u = await whoami(req); return u && u.role === 'admin' ? u : null; }

export const GET = handle(async (req) => {
  if (!(await admin(req))) return fail(403, 'Admins only.');
  const users = [];
  let cursor = '0';
  do {
    const [next, keys] = await cmd('SCAN', cursor, 'MATCH', 'user:*', 'COUNT', 100);
    for (const k of keys) users.push(publicUser(await getUser(k.slice(5))));
    cursor = next;
  } while (cursor !== '0');
  return json({ users: users.filter(Boolean).sort((a, b) => a.name.localeCompare(b.name)) });
});

export const POST = handle(async (req) => {
  if (!(await admin(req))) return fail(403, 'Admins only.');
  const b = await body(req); if (!b) return fail(415, 'Send JSON.');
  const name = String(b.name || '').toLowerCase();
  if (!NAME_RE.test(name)) return fail(400, 'Usernames are 2–32 characters: a–z, 0–9, _ or -.');
  if (await getUser(name)) return fail(409, 'That username is taken.');
  const bad = passwordProblem(b.password); if (bad) return fail(400, bad);
  const u = { name, role: b.role === 'admin' ? 'admin' : 'member', hash: await hashPassword(b.password), created: new Date().toISOString() };
  await putUser(u);
  return json({ user: publicUser(u) }, 201);
});

export const DELETE = handle(async (req) => {
  const me = await admin(req); if (!me) return fail(403, 'Admins only.');
  const name = new URL(req.url).searchParams.get('name') || '';
  if (name === me.name) return fail(400, "You can't delete your own account.");
  if (!(await getUser(name))) return fail(404, 'No such account.');
  await cmd('DEL', `user:${name}`);
  return json({ ok: true });
});
