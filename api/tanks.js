import { randomBytes } from 'node:crypto';
import { FUELS, STATIONS, body, bookKey, fail, json, lagosDay, pairs, redis, route, stockKey, tooMany, whoIs } from './_store.js';
import { PLACES, litresOf, lowTank, tellOwner } from './_mail.js';
import { alone, litres, tanksAt } from './_shift.js';

const DAY = 86400000;
const MOST = 200_000_00;
const newId = () => randomBytes(6).toString('hex');
const text = (v, max) => typeof v === 'string' && v.length <= max;

// litres sold a day over the last week, for guessing when a tank runs dry
function pace(shifts, now) {
  const week = shifts.filter(s => s.t > now - 7 * DAY), sold = {};
  if (!week.length) return sold;
  const days = Math.min(Math.max((now - Math.min(...week.flatMap(s => s.lines.map(l => l.from)))) / DAY, 1), 7);
  for (const l of week.flatMap(s => s.lines)) sold[l.fuel] = (sold[l.fuel] ?? 0) + l.litres / days;
  return sold;
}

async function view(user, station) {
  const now = Date.now(), months = [...new Set([lagosDay(now - 31 * DAY), lagosDay(now)].map(d => d.slice(0, 7)))];
  const [tanks, [shifts, ...books]] = await Promise.all([tanksAt(station), redis(['LRANGE', `shifts:${station}`, 0, 59], ...months.map(m => ['HGETALL', stockKey(station, m)]))]);
  const moves = books.flatMap(b => Object.values(pairs(b)).map(v => JSON.parse(v))).sort((a, b) => b.t - a.t);
  // staff measure without seeing what the tank should hold
  if (user.role !== 'owner') return {
    tanks: Object.keys(tanks).map(fuel => ({ fuel })),
    moves: moves.filter(m => m.who === user.name).slice(0, 10).map(({ expected, gap, paid, ...m }) => m),
  };
  const sold = pace(shifts.map(s => JSON.parse(s)), now);
  return { tanks: Object.entries(tanks).map(([fuel, { id, ...t }]) => ({ fuel, ...t, perDay: Math.round(sold[fuel] ?? 0) })), moves: moves.slice(0, 40) };
}
const reply = async (user, station, status) => json({ stations: { [station]: await view(user, station) } }, status);

export const GET = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  if (user.role !== 'owner') return reply(user, user.station);
  const all = await Promise.all(STATIONS.map(s => view(user, s)));
  return json({ stations: Object.fromEntries(STATIONS.map((s, i) => [s, all[i]])) });
});

export const POST = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const data = await body(request), { station, fuel, what, note = '' } = data, owner = user.role === 'owner';
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');
  if (!owner && user.station !== station) return fail(403, 'You can only record fuel at your own station.');
  if (!FUELS.includes(fuel)) return fail(400, 'Choose the fuel.');
  if (!['tank', 'delivery', 'measure'].includes(what)) return fail(400, 'Choose what to record.');
  if (what === 'tank' && !owner) return fail(403, 'Only the owner can set up a tank.');
  if (!text(note, 160)) return fail(400, 'Keep the details under 160 characters.');
  if (await tooMany(`tank:${user.name}`, 60, 3600)) return fail(429, 'Too many entries. Wait an hour, then try again.');
  const k = `${station}:${fuel}`;

  let news = null;
  const answer = await alone(station, async () => {
    const tank = (await tanksAt(station))[fuel], now = Date.now(), day = lagosDay(now), id = newId();
    const record = r => ['HSET', stockKey(station, day), id, JSON.stringify({ id, t: now, day, station, fuel, who: user.name, note: note.trim(), ...r })];

    if (what === 'tank') {
      const size = litres(data.size), low = litres(data.low), start = tank ? null : litres(data.now);
      if (!size || size > MOST) return fail(400, 'Check how much the tank holds.');
      if (low === null || low >= size) return fail(400, 'The warning level must be lower than what the tank holds.');
      if (!tank && (start === null || start > size)) return fail(400, 'Check how much is in the tank now.');
      const { level, ...kept } = tank ?? { id, at: now };
      await redis(['HSET', 'tanks', k, JSON.stringify({ ...kept, size, low })], ...tank ? [] : [['HSET', 'level', k, start], record({ type: 'start', litres: start })]);
      return reply(user, station, 201);
    }
    if (!tank) return fail(400, `The owner has to set up the ${fuel.toLowerCase()} tank first.`);

    if (what === 'measure') {
      const found = litres(data.litres);
      if (found === null || found > tank.size) return fail(400, 'Check the reading. It is more than the tank holds.');
      const { level, ...kept } = tank;
      await redis(['HSET', 'level', k, found], ['HSET', 'tanks', k, JSON.stringify({ ...kept, at: now })], record({ type: 'measure', litres: found, expected: level, gap: found - level }));
      news = { id, lost: level - found, how: `The records said ${litresOf(level)}, but the dipstick shows ${litresOf(found)}.`, what: 'missing from the tank', low: level > tank.low && found <= tank.low, left: found };
      return reply(user, station, 201);
    }

    const came = litres(data.litres), bill = litres(data.bill), paid = data.paid ?? 0;
    if (!came || came > tank.size) return fail(400, 'Check the litres that entered the tank. It is more than the tank holds.');
    if (!bill || bill > MOST) return fail(400, 'Check the litres on the waybill.');
    if (paid && !owner) return fail(403, 'Only the owner can record what was paid.');
    if (!Number.isInteger(paid) || paid < 0 || paid > 500_000_000) return fail(400, 'Check the amount paid.');
    await redis(['HINCRBY', 'level', k, came], record({ type: 'delivery', litres: came, bill, paid }),
      ...paid ? [['HSET', bookKey(station, day), id, JSON.stringify({ type: 'out', id, t: now, day, station, kind: 'Fuel bought', amount: paid, note: `${came / 100} L of ${fuel.toLowerCase()}${note.trim() ? `, ${note.trim()}` : ''}`, who: user.name })]] : []);
    news = { id, lost: bill - came, how: `The waybill said ${litresOf(bill)}, but ${litresOf(came)} entered the tank.`, what: 'short on a delivery' };
    return reply(user, station, 201);
  });
  if (news) await tellOwner(set => {
    const lost = news.lost >= set.missing * 100, title = `${PLACES[station]} ${fuel.toLowerCase()}: ${litresOf(news.lost)} ${news.what}`;
    return {
      subject: lost ? title : `${PLACES[station]} ${fuel.toLowerCase()} is running low`,
      parts: [...lost ? [{ head: title, bad: true }, { text: news.how }, { rows: [['Recorded by', user.name], ...note.trim() ? [['Details', note.trim()]] : []] }] : [], ...news.low ? lowTank(station, fuel, news.left) : []],
    };
  }, `tank-${news.id}`);
  return answer;
});

export const DELETE = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  const { station, fuel, month, id } = await body(request);
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');

  return alone(station, async () => {
    const tanks = await tanksAt(station);
    if (fuel !== undefined) {
      if (!FUELS.includes(fuel) || !tanks[fuel]) return fail(404, 'That tank is already gone.');
      await redis(['HDEL', 'tanks', `${station}:${fuel}`], ['HDEL', 'level', `${station}:${fuel}`]);
      return reply(user, station);
    }
    if (typeof id !== 'string' || typeof month !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) return fail(400, 'That delivery was not found.');
    const [raw, spent] = await redis(['HGET', stockKey(station, month), id], ['HGET', bookKey(station, month), id]);
    const move = raw && JSON.parse(raw), end = { who: user.name, t: Date.now() };
    if (!move || move.type !== 'delivery') return fail(404, 'That delivery was not found.');
    if (move.void) return reply(user, station);
    const todo = [['HSET', stockKey(station, month), id, JSON.stringify({ ...move, void: end })]];
    // a later measurement already set the true level, so leave it alone
    if (tanks[move.fuel] && tanks[move.fuel].at <= move.t) todo.push(['HINCRBY', 'level', `${station}:${move.fuel}`, -move.litres]);
    if (spent && !JSON.parse(spent).void) todo.push(['HSET', bookKey(station, month), id, JSON.stringify({ ...JSON.parse(spent), void: end })]);
    await redis(...todo);
    return reply(user, station);
  });
});
