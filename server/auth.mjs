/* Accounts and sessions for the /api functions.
   Passwords: scrypt (N=2^15, r=8, p=1, 16-byte salt), compared in constant time. Sessions: a random 32-byte token in an
   HttpOnly, Secure, SameSite=Lax cookie; Redis keeps only its sha256, so a store leak can't be replayed as a login.
   Writes must be JSON (Content-Type application/json), which a cross-site form can't send without a CORS preflight. */
import { randomBytes, scrypt as _scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { cmd, getJSON, setJSON } from './store.mjs';

const scrypt = promisify(_scrypt);
const N = 32768, R = 8, P = 1, LEN = 64, MAXMEM = 64 * 1024 * 1024;
export const COOKIE = 'jsbv_s';
const SESSION_DAYS = 30;
export const NAME_RE = /^[a-z0-9_-]{2,32}$/;

export async function hashPassword(pw) {
  const salt = randomBytes(16);
  const key = await scrypt(pw, salt, LEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}
export async function checkPassword(pw, stored) {
  const [kind, n, r, p, salt, key] = String(stored || '').split('$');
  if (kind !== 'scrypt') return false;
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(pw, Buffer.from(salt, 'base64'), want.length, { N: +n, r: +r, p: +p, maxmem: MAXMEM });
  return got.length === want.length && timingSafeEqual(got, want);
}
// Admins need 12+ characters, members 8+ (Jack, Dec 4: friends' accounts only see their own rows). Logins are rate limited.
export const minPassword = (role) => role === 'admin' ? 12 : 8;
export function passwordProblem(pw, role) {
  const min = minPassword(role);
  return typeof pw !== 'string' || pw.length < min ? `Password must be at least ${min} characters${role === 'admin' ? ' for an admin' : ''}.` : pw.length > 200 ? 'Password is too long.' : null;
}

const sha = (s) => createHash('sha256').update(s).digest('hex');
export const getUser = (name) => getJSON(`user:${name}`);
export const putUser = (u) => setJSON(`user:${u.name}`, u);
// display (a real name) and person (a PHONE//LINES participant id, e.g. P07) only ever go to that user or an admin, never to visitors.
export const publicUser = (u) => u && { name: u.name, role: u.role, created: u.created, display: u.display || null, person: u.person || null };

export async function startSession(name) {
  const token = randomBytes(32).toString('base64url');
  await cmd('SET', `session:${sha(token)}`, name, 'EX', SESSION_DAYS * 86400);
  return `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
}
export const endCookie = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;
const tokenOf = (req) => (req.headers.get('cookie') || '').split(/;\s*/).map((c) => c.split('=')).find(([k]) => k === COOKIE)?.[1];
export async function endSession(req) { const t = tokenOf(req); if (t) await cmd('DEL', `session:${sha(t)}`); }

/** The signed-in account for this request, or null. */
export async function whoami(req) {
  const t = tokenOf(req); if (!t) return null;
  const name = await cmd('GET', `session:${sha(t)}`); if (!name) return null;
  return getUser(name);
}

/** true while under `max` hits per `secs` for this kind + client IP. */
export async function underLimit(req, kind, max, secs) {
  const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
  const key = `rl:${kind}:${ip}`, n = await cmd('INCR', key);
  if (n === 1) await cmd('EXPIRE', key, secs);
  return n <= max;
}

// ---- responses
export function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers } });
}
export const fail = (status, error) => json({ error }, status);
/** Parse a JSON write body; null if it isn't JSON (rejects form posts from other sites). */
export async function body(req) {
  if (!(req.headers.get('content-type') || '').startsWith('application/json')) return null;
  try { return await req.json(); } catch { return null; }
}
/** Wrap a handler: store errors become JSON errors instead of a 500 page. */
export const handle = (fn) => async (req) => { try { return await fn(req); } catch (e) { return fail(e.status || 500, e.status ? e.message : 'server error'); } };
