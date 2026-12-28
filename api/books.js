import { randomBytes } from 'node:crypto';
import { STATIONS, body, bookKey, fail, json, lagosDay, pairs, redis, route, stockKey, tooMany, whoIs } from './_store.js';

const KINDS = ['Repairs', 'Transport', 'Power', 'Levies and fees', 'Other'];
const OWNER_KINDS = ['Fuel bought', 'Salaries', ...KINDS];
const DAY = 86400000;

const isMonth = v => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const isDay = v => typeof v === 'string' && /^20\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;

// staff see what they entered themselves; the owner sees everything
async function month(user, which) {
  const mine = user.role === 'owner' ? STATIONS : [user.station];
  const flat = await redis(...mine.map(s => ['HGETALL', bookKey(s, which)]));
  return Object.fromEntries(mine.map((s, i) => {
    const all = Object.values(pairs(flat[i])).map(v => JSON.parse(v)).sort((a, b) => a.t - b.t);
    return [s, user.role === 'owner' ? all : all.filter(r => r.who === user.name)];
  }));
}

// deliveries and measurements, for the owner's Excel file
async function stock(which) {
  const flat = await redis(...STATIONS.map(s => ['HGETALL', stockKey(s, which)]));
  return Object.fromEntries(STATIONS.map((s, i) => [s, Object.values(pairs(flat[i])).map(v => JSON.parse(v)).sort((a, b) => a.t - b.t)]));
}
const reply = async (user, which, status) => json({ month: which, books: await month(user, which), ...(user.role === 'owner' && { stock: await stock(which) }) }, status);

export const GET = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const which = new URL(request.url, 'http://x').searchParams.get('month') ?? lagosDay(Date.now()).slice(0, 7);
  if (!isMonth(which)) return fail(400, 'Choose a month.');
  return reply(user, which);
});

export const POST = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const { station, day, kind, amount, note = '' } = await body(request);
  const owner = user.role === 'owner', now = Date.now();
  if (!STATIONS.includes(station)) return fail(400, 'Choose a station.');
  if (!owner && user.station !== station) return fail(403, 'You can only record money at your own station.');
  if (!(owner ? OWNER_KINDS : KINDS).includes(kind)) return fail(400, 'Choose what the money was for.');
  if (!Number.isInteger(amount) || amount < 1 || amount > 500_000_000) return fail(400, 'Check the amount.');
  if (!isDay(day) || day > lagosDay(now) || day < lagosDay(now - 62 * DAY)) return fail(400, 'Choose a day in the last two months.');
  if (typeof note !== 'string' || note.length > 160) return fail(400, 'Keep the details under 160 characters.');
  if (await tooMany(`book:${user.name}`, 60, 3600)) return fail(429, 'Too many entries. Wait an hour, then try again.');
  const id = randomBytes(6).toString('hex');
  await redis(['HSET', bookKey(station, day), id, JSON.stringify({ type: 'out', id, t: now, day, station, kind, amount, note: note.trim(), who: user.name })]);
  return reply(user, day.slice(0, 7), 201);
});

// a cancelled entry stays in the book, crossed out, and stops counting
export const DELETE = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can cancel an entry.');
  const { station, month: which, id } = await body(request);
  if (!STATIONS.includes(station) || !isMonth(which) || typeof id !== 'string') return fail(400, 'That entry was not found.');
  const key = bookKey(station, which), [raw] = await redis(['HGET', key, id]);
  const entry = raw && JSON.parse(raw);
  if (!entry || entry.type !== 'out') return fail(404, 'That entry was not found.');
  if (!entry.void) await redis(['HSET', key, id, JSON.stringify({ ...entry, void: { who: user.name, t: Date.now() } })]);
  return reply(user, which);
});
