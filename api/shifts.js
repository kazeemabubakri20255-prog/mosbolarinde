import { randomBytes } from 'node:crypto';
import { STATIONS, body, bookKey, fail, json, lagosDay, redis, route, tooMany, whoIs } from './_store.js';
import { PLACES, lowTank, naira as money, tellOwner } from './_mail.js';
import { alone, litres, measure, priceHistory, pricesSince, pumpsAt, tanksAt } from './_shift.js';

const naira = v => Number.isInteger(v) && v >= 0 && v <= 500_000_000;
const read = async (station, n) => (await redis(['LRANGE', `shifts:${station}`, 0, n - 1]))[0].map(s => JSON.parse(s));

async function view(user, station) {
  const [pumps, history] = await Promise.all([pumpsAt(station), priceHistory(station)]);
  const shifts = await read(station, 60);
  return {
    pumps: pumps.map(p => {
      const prices = pricesSince(history[p.fuel], p.at);
      return { id: p.id, name: p.name, fuel: p.fuel, open: p.meter / 100, at: p.at, priced: Boolean(prices), changes: prices?.changes ?? [] };
    }),
    shifts: user.role === 'owner' ? shifts : shifts.filter(s => s.who === user.name).slice(0, 10).map(({ drew, ...s }) => s),
  };
}

export const GET = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  if (user.role !== 'owner') return json({ stations: { [user.station]: await view(user, user.station) } });
  const all = await Promise.all(STATIONS.map(s => view(user, s)));
  return json({ stations: Object.fromEntries(STATIONS.map((s, i) => [s, all[i]])) });
});

export const POST = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const { station, lines, cash, pos, transfer, out = 0, why = '', note = '' } = await body(request);
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');
  if (user.role !== 'owner' && user.station !== station) return fail(403, 'You can only close shifts at your own station.');
  if (![cash, pos, transfer].every(naira)) return fail(400, 'Check the cash, POS and transfer amounts.');
  if (!naira(out)) return fail(400, 'Check the amount paid out.');
  if (typeof why !== 'string' || why.length > 120 || (out && !why.trim())) return fail(400, 'Say what the money was paid out for.');
  if (typeof note !== 'string' || note.length > 200) return fail(400, 'Keep the note under 200 characters.');
  if (!Array.isArray(lines) || !lines.length || lines.length > 24 || new Set(lines.map(l => l?.id)).size !== lines.length) return fail(400, 'Fill in at least one pump.');
  if (await tooMany(`shift:${user.name}`, 40, 3600)) return fail(429, 'Too many tries. Wait an hour, then try again.');

  let shift, ran = [];
  const answer = await alone(station, async () => {
    const [pumps, history] = await Promise.all([pumpsAt(station), priceHistory(station)]);
    const now = Date.now(), done = [];
    for (const line of lines) {
      const pump = pumps.find(p => p.id === line?.id);
      if (!pump) return fail(404, 'One of these pumps is not at this station. Refresh the page.');
      const prices = pricesSince(history[pump.fuel], pump.at), marks = Array.isArray(line.marks) ? line.marks : [];
      if (!prices) return fail(400, `The owner has to set the ${pump.fuel.toLowerCase()} price first.`);
      if (line.at !== pump.at || marks.length !== prices.changes.length) return fail(409, 'Something changed since you opened this page. Refresh it, then type the readings again.');
      const close = litres(line.close), sold = close === null ? null : measure(pump, prices, close, marks.map(litres));
      if (!sold) return fail(400, `Check the readings for ${pump.name}. Each one must be the same as the one before it, or higher.`);
      if (sold.litres > 100_000_00) return fail(400, `${pump.name} shows more than 100,000 litres sold. Check the closing reading.`);
      done.push({ id: pump.id, name: pump.name, fuel: pump.fuel, open: pump.meter, close, from: pump.at, parts: sold.parts, litres: sold.litres, due: sold.due });
    }
    const due = Math.round(done.reduce((sum, l) => sum + l.due, 0) / 100), paid = cash + pos + transfer;
    // remembers which tanks it drew from, so undoing it refills the right ones
    const tanks = await tanksAt(station), drew = {};
    for (const l of done) if (tanks[l.fuel]) (drew[l.fuel] ??= { tank: tanks[l.fuel].id, litres: 0 }).litres += l.litres;
    ran = Object.entries(drew).map(([fuel, d]) => ({ fuel, left: tanks[fuel].level - d.litres, low: tanks[fuel].level > tanks[fuel].low && tanks[fuel].level - d.litres <= tanks[fuel].low })).filter(t => t.low);
    shift = { id: randomBytes(6).toString('hex'), t: now, who: user.name, station, lines: done, litres: done.reduce((sum, l) => sum + l.litres, 0), due, cash, pos, transfer, paid, out, why: out ? why.trim() : '', gap: paid + out - due, note: note.trim(), drew };
    await redis(
      ...done.map(l => ['HSET', 'pumps', l.id, JSON.stringify({ station, name: l.name, fuel: l.fuel, meter: l.close, at: now })]),
      ['LPUSH', `shifts:${station}`, JSON.stringify(shift)], ['LTRIM', `shifts:${station}`, 0, 999],
      ['HSET', bookKey(station, lagosDay(now)), shift.id, JSON.stringify({ type: 'shift', ...shift })],
      ...Object.entries(drew).map(([fuel, d]) => ['HINCRBY', 'level', `${station}:${fuel}`, -d.litres]),
    );
    return json({ shift, stations: { [station]: await view(user, station) } }, 201);
  });
  if (answer.status === 201) await tellOwner(set => {
    const short = -shift.gap >= set.short, tanks = ran.flatMap(t => lowTank(station, t.fuel, t.left));
    return {
      subject: short ? `${PLACES[station]} shift is short by ${money(shift.gap)}` : `${PLACES[station]} ${ran.map(t => t.fuel.toLowerCase()).join(' and ')} is running low`,
      parts: [...short ? [{ head: `${PLACES[station]} shift is short by ${money(shift.gap)}`, bad: true }, { rows: [['Closed by', shift.who], ['Should have', money(shift.due)], ['Cash', money(shift.cash)], ['POS', money(shift.pos)], ['Transfer', money(shift.transfer)],
        ...shift.out ? [[`Paid out for ${shift.why}`, money(shift.out)]] : [], ...shift.note ? [['Note', shift.note]] : []] }] : [], ...tanks],
    };
  }, `shift-${shift.id}`);
  return answer;
});

// takes back the newest closing and returns its pumps to where they were
export const DELETE = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  const { station, id } = await body(request);
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');
  return alone(station, async () => {
    const [last] = await read(station, 1);
    if (!last || last.id !== id) return fail(409, 'Only the newest closing can be undone. Refresh the page.');
    const tanks = await tanksAt(station);
    const here = new Set((await pumpsAt(station)).map(p => p.id));
    await redis(
      ...last.lines.filter(l => here.has(l.id)).map(l => ['HSET', 'pumps', l.id, JSON.stringify({ station, name: l.name, fuel: l.fuel, meter: l.open, at: l.from })]),
      ['LPOP', `shifts:${station}`],
      ['HSET', bookKey(station, lagosDay(last.t)), last.id, JSON.stringify({ type: 'shift', ...last, void: { who: user.name, t: Date.now() } })],
      ...Object.entries(last.drew ?? {}).filter(([fuel, d]) => tanks[fuel]?.id === d.tank).map(([fuel, d]) => ['HINCRBY', 'level', `${station}:${fuel}`, d.litres]),
    );
    return json({ stations: { [station]: await view(user, station) } });
  });
});
