import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

export const STATIONS = ['ibadan', 'sotubo', 'sagamu'];
export const FUELS = ['Petrol', 'Diesel', 'Kerosene'];
export const STOCK = ['yes', 'low', 'no'];

const WEEK = 7 * 24 * 3600;
const COOKIE = '__Host-station';
const hash = promisify(scrypt);

const url = () => process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = () => process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
export const ready = () => Boolean(url() && token());

export async function redis(...commands) {
  const res = await fetch(`${url()}/pipeline`, {
    method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: JSON.stringify(commands),
  });
  if (!res.ok) throw new Error(`store ${res.status}`);
  return (await res.json()).map(r => { if (r.error) throw new Error(r.error); return r.result; });
}

// all of it happens, or none of it
export async function redisAll(commands) {
  const res = await fetch(`${url()}/multi-exec`, {
    method: 'POST', headers: { Authorization: `Bearer ${token()}` }, body: JSON.stringify(commands),
  });
  const out = await res.json();
  if (!res.ok || !Array.isArray(out)) throw new Error(`store ${res.status}`);
  for (const r of out) if (r.error) throw new Error(r.error);
}

export const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...headers },
});
export const fail = (status, error) => json({ error }, status);

// wraps a handler: store must exist, writes must come from our own pages
export const route = fn => async request => {
  if (!ready()) return fail(503, 'The live system is not connected yet.');
  if (request.method !== 'GET') {
    const origin = request.headers.get('origin');
    if (!origin || new URL(origin).host !== request.headers.get('host')) return fail(403, 'Open this from the station website.');
  }
  try { return await fn(request); }
  catch (err) { console.error(err); return fail(500, 'Something went wrong on our side. Try again.'); }
};

export async function body(request) {
  const text = await request.text();
  if (text.length > 4000) return {};
  try { const v = JSON.parse(text); return v && typeof v === 'object' ? v : {}; } catch { return {}; }
}

export const cleanName = v => { const n = String(v ?? '').trim().toLowerCase().replace(/\s+/g, '.'); return /^[a-z0-9._-]{3,40}$/.test(n) ? n : null; };
export const goodPassword = v => typeof v === 'string' && v.length >= 10 && v.length <= 200;

export async function seal(password) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await hash(password, salt, 32)).toString('base64')}`;
}
const NOBODY = await seal(randomBytes(12).toString('hex'));
export async function opens(password, sealed) {
  const [salt, key] = (sealed || NOBODY).split('.').map(p => Buffer.from(p, 'base64'));
  return timingSafeEqual(await hash(String(password ?? ''), salt, 32), key) && Boolean(sealed);
}
export function same(a, b) {
  const h = v => createHash('sha256').update(String(v)).digest();
  return timingSafeEqual(h(a), h(b));
}

export const newMark = () => randomBytes(9).toString('base64url');

export async function account(name) {
  const [raw] = await redis(['HGET', 'users', name]);
  return raw ? JSON.parse(raw) : null;
}
// changes an account and signs every device out of it
export async function reseal(name, change) {
  const mark = newMark();
  await redis(['HSET', 'users', name, JSON.stringify({ ...await account(name), ...change, mark })]);
  return mark;
}
export const setPassword = async (name, password, more) => reseal(name, { pass: await seal(password), ...more });

const LETTERS = 'ABCDEFGHJKMNPQRSTVWXYZ0123456789';
const codeHash = code => createHash('sha256').update(String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1')).digest('hex');
export async function newCode() {
  const code = [...randomBytes(20)].map(b => LETTERS[b & 31]).join('').replace(/.{5}(?=.)/g, '$&-');
  await redis(['SET', 'recovery', codeHash(code)]);
  return code;
}
// a code works once: only the request that deletes it wins
export async function useCode(code) {
  const [saved] = await redis(['GET', 'recovery']);
  if (!saved || !same(saved, codeHash(code))) return false;
  const [gone] = await redis(['DEL', 'recovery']);
  return gone === 1;
}

export const ipOf = request => (request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
export async function tooMany(key, limit, seconds) {
  const [n] = await redis(['INCR', `try:${key}`], ['EXPIRE', `try:${key}`, seconds, 'NX']);
  return n > limit;
}

const sid = t => `sess:${createHash('sha256').update(t).digest('hex')}`;
const cookieOf = request => (request.headers.get('cookie') || '').split(/;\s*/).find(c => c.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
const setCookie = (value, age) => `${COOKIE}=${value}; Path=/; Max-Age=${age}; HttpOnly; Secure; SameSite=Strict`;

// `mark` changes with the password, which ends every older session
export async function signIn(name, mark = '') {
  const t = randomBytes(32).toString('base64url');
  await redis(['SET', sid(t), `${name}|${mark}`, 'EX', WEEK]);
  return { 'Set-Cookie': setCookie(t, WEEK) };
}
export async function signOut(request) {
  const t = cookieOf(request);
  if (t) await redis(['DEL', sid(t)]);
  return { 'Set-Cookie': setCookie('', 0) };
}
export async function whoIs(request) {
  const t = cookieOf(request);
  if (!t) return null;
  const [saved] = await redis(['GET', sid(t)]);
  if (!saved) return null;
  const [name, mark = ''] = saved.split('|');
  const [raw] = await redis(['HGET', 'users', name]);
  if (!raw) return null;
  const { role, station, mark: now = '' } = JSON.parse(raw);
  return mark === now ? { name, role, station } : null;
}

export async function readLive() {
  const [flat] = await redis(['HGETALL', 'live']);
  const out = Object.fromEntries(STATIONS.map(s => [s, { prices: {}, stock: {}, whatsapp: '', at: 0, priceAt: 0 }]));
  for (let i = 0; i < (flat?.length ?? 0); i += 2) {
    const [s, f, what] = flat[i].split(':');
    if (!out[s]) continue;
    if (what === 'price') out[s].prices[f] = Number(flat[i + 1]);
    else if (what === 'stock') out[s].stock[f] = flat[i + 1];
    else if (f === 'whatsapp') out[s].whatsapp = flat[i + 1];
    else if (f === 'at' || f === 'priceAt') out[s][f] = Number(flat[i + 1]);
  }
  return out;
}
export async function readCosts() {
  const [flat] = await redis(['HGETALL', 'cost']);
  const out = Object.fromEntries(STATIONS.map(s => [s, {}]));
  for (const [k, v] of Object.entries(pairs(flat))) { const [s, f] = k.split(':'); if (out[s]) out[s][f] = Number(v); }
  return out;
}
export const lagosDay = t => new Date(t + 3600000).toISOString().slice(0, 10);
export const bookKey = (station, day) => `book:${station}:${day.slice(0, 7)}`;

export const stockKey = (station, day) => `stock:${station}:${day.slice(0, 7)}`;

export const pairs = flat => {
  const out = {};
  for (let i = 0; i < (flat?.length ?? 0); i += 2) out[flat[i]] = flat[i + 1];
  return out;
};
