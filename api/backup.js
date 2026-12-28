import { tellOwner, summary } from './_mail.js';
import { tanksAt } from './_shift.js';
import { STATIONS, body, bookKey, fail, json, lagosDay, opens, pairs, redis, route, tooMany, whoIs } from './_store.js';
import { all, connected, isName, open, restore, save, tidy } from './_backup.js';

const OFF = 'Backups are not connected yet.';
const stamp = now => new Date(now + 3600000).toISOString().slice(11, 19).replace(/:/g, '');

// Vercel calls this after closing time. It needs no key: anyone else calling it can only start
// the same once-a-night backup, and it never returns any records.
async function nightly() {
  const now = Date.now(), day = lagosDay(now);
  if (new Date(now + 3600000).getUTCHours() < 22) return json({ made: false });
  const [first] = await redis(['SET', `backup:${day}`, '1', 'NX', 'EX', 172800]);
  if (!first) return json({ made: false });
  try { await save(day, now); }
  catch (err) {
    await redis(['DEL', `backup:${day}`]);
    await tellOwner(() => ({ subject: "Tonight's backup did not work", parts: [{ head: "Tonight's backup did not work", bad: true }, { text: 'Open the Security page and press Back up now.' }] }), `nobackup-${day}`);
    throw err;
  }
  await tellOwner(set => set.nightly && report(day), `night-${day}`);
  await tidy(now).catch(err => console.error(err));
  return json({ made: true });
}

async function report(day) {
  const flat = await redis(...STATIONS.map(s => ['HGETALL', bookKey(s, day)])), tanks = await Promise.all(STATIONS.map(tanksAt));
  const books = Object.fromEntries(STATIONS.map((s, i) => [s, Object.values(pairs(flat[i])).map(v => JSON.parse(v)).map(e => ({ ...e, today: (e.day ?? lagosDay(e.t)) === day }))]));
  return { subject: 'Today at your stations', parts: summary(day, books, Object.fromEntries(STATIONS.map((s, i) => [s, tanks[i]]))) };
}

export const GET = route(async request => {
  const query = new URL(request.url, 'http://x').searchParams;
  if (query.has('nightly')) return connected() ? nightly() : json({ made: false });
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  if (!connected()) return json({ connected: false, files: [] });
  const name = query.get('name');
  if (name === null) return json({ connected: true, files: await all() });
  const data = isName(name) && await open(name);
  return data ? json(data) : fail(404, 'That backup was not found.');
});

export const POST = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  if (!connected()) return fail(503, OFF);
  const { restore: name, password } = await body(request), now = Date.now();
  if (name === undefined) {
    if (await tooMany(`backup:${user.name}`, 10, 3600)) return fail(429, 'That is enough backups for now. Wait an hour, then try again.');
    await save(`${lagosDay(now)}-by-hand-${stamp(now)}`, now);
    return json({ connected: true, files: await all() }, 201);
  }

  if (await tooMany(`check:${user.name}`, 8, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  const [raw] = await redis(['HGET', 'users', user.name]);
  if (!await opens(password, JSON.parse(raw).pass)) return fail(403, 'That password is not right.');
  const data = isName(name) && await open(name);
  if (!data?.hash || !data.list) return fail(404, 'That backup was not found.');

  const locks = STATIONS.map(s => `lock:${s}`), held = await redis(...locks.map(k => ['SET', k, '1', 'NX', 'EX', 60]));
  const mine = locks.filter((_, i) => held[i]);
  try {
    if (mine.length < locks.length) return fail(409, 'Someone is saving at a station. Try again in a few seconds.');
    await save(`${lagosDay(now)}-before-restore-${stamp(now)}`, now);
    await restore(data, now);
  } finally { if (mine.length) await redis(['DEL', ...mine]); }
  return json({ connected: true, files: await all() });
});
