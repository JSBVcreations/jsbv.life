/* /api/auth
   GET                          → { user, setup }  (user = the signed-in account or null; setup = the admin can still be created)
   POST { action: 'login', name, password }
   POST { action: 'logout' }
   POST { action: 'setup', code, password }   one time only: creates the admin account "jsbv" when it doesn't exist yet
                                              and code matches the SETUP_CODE environment variable (Vercel project settings).
   POST { action: 'password', current, password }   change your own password */
import { storeReady, storeMissing, cmd } from '../server/store.mjs';
import { whoami, getUser, putUser, publicUser, hashPassword, checkPassword, passwordProblem, startSession, endSession, endCookie, underLimit, body, json, fail, handle } from '../server/auth.mjs';
import { timingSafeEqual } from 'node:crypto';

const ADMIN = 'jsbv';
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const setupOpen = async () => !!process.env.SETUP_CODE && !(await getUser(ADMIN));

export const GET = handle(async (req) => {
  const setupCode = !!process.env.SETUP_CODE;
  if (!storeReady()) return json({ user: null, setup: false, ready: false, missing: storeMissing(), setupCode });
  try { await cmd('PING'); } catch (e) { return json({ user: null, setup: false, ready: false, error: 'Redis did not answer: check the token.', setupCode }); }
  return json({ user: publicUser(await whoami(req)), setup: await setupOpen(), ready: true, setupCode, adminExists: !!(await getUser(ADMIN)) });
});

export const POST = handle(async (req) => {
  const b = await body(req); if (!b) return fail(415, 'Send JSON.');
  if (b.action === 'logout') { await endSession(req); return json({ ok: true }, 200, { 'Set-Cookie': endCookie }); }
  if (!(await underLimit(req, 'auth', 10, 900))) return fail(429, 'Too many tries. Wait 15 minutes.');

  if (b.action === 'login') {
    const u = await getUser(String(b.name || '').toLowerCase());
    if (!u || !(await checkPassword(String(b.password || ''), u.hash))) return fail(401, 'Wrong username or password.');
    return json({ user: publicUser(u) }, 200, { 'Set-Cookie': await startSession(u.name) });
  }
  if (b.action === 'setup') {
    if (!(await setupOpen())) return fail(403, 'Setup is closed.');
    if (!same(b.code || '', process.env.SETUP_CODE)) return fail(403, 'Wrong setup code.');
    const bad = passwordProblem(b.password, 'admin'); if (bad) return fail(400, bad);
    const u = { name: ADMIN, role: 'admin', hash: await hashPassword(b.password), created: new Date().toISOString() };
    await putUser(u);
    return json({ user: publicUser(u) }, 200, { 'Set-Cookie': await startSession(u.name) });
  }
  if (b.action === 'password') {
    const u = await whoami(req); if (!u) return fail(401, 'Sign in first.');
    if (!(await checkPassword(String(b.current || ''), u.hash))) return fail(401, 'Current password is wrong.');
    const bad = passwordProblem(b.password, u.role); if (bad) return fail(400, bad);
    await putUser({ ...u, hash: await hashPassword(b.password) });
    return json({ ok: true });
  }
  return fail(400, 'Unknown action.');
});
