import { FUELS, STATIONS, STOCK, body, fail, json, pairs, readCosts, readLive, redis, route, whoIs } from './_store.js';

const money = v => Number.isInteger(v) && v >= 100 && v <= 20000;

export const POST = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const { station, prices = {}, stock = {}, costs = {} } = await body(request);
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');
  if (user.role !== 'owner' && user.station !== station) return fail(403, 'You can only update your own station.');
  const owner = user.role === 'owner';
  if (!owner && (Object.keys(prices ?? {}).length || Object.keys(costs ?? {}).length)) return fail(403, 'Only the owner can change prices.');

  const [flat] = await redis(['HGETALL', 'live']);
  const old = pairs(flat), now = Date.now(), todo = [], log = [];
  for (const [f, v] of Object.entries(prices ?? {})) {
    if (!FUELS.includes(f) || (v !== null && !money(v))) return fail(400, `Check the ${FUELS.includes(f) ? f.toLowerCase() : 'fuel'} price.`);
    const k = `${station}:${f}:price`;
    if (v === null) {
      if (!old[k]) continue;
      todo.push(['HDEL', 'live', k], ['DEL', `hist:${station}:${f}`]);
      log.push({ t: now, who: user.name, station, fuel: f, what: 'price', from: Number(old[k]), to: null });
      continue;
    }
    if (Number(old[k]) === v) continue;
    todo.push(['HSET', 'live', k, v, `${station}:priceAt`, now], ['RPUSH', `hist:${station}:${f}`, `${now},${v}`], ['LTRIM', `hist:${station}:${f}`, -400, -1],
      ['RPUSH', `rate:${station}:${f}`, `${now},${v}`], ['LTRIM', `rate:${station}:${f}`, -400, -1]);
    log.push({ t: now, who: user.name, station, fuel: f, what: 'price', from: old[k] ? Number(old[k]) : null, to: v });
  }
  for (const [f, v] of Object.entries(stock ?? {})) {
    if (!FUELS.includes(f) || (v !== null && !STOCK.includes(v))) return fail(400, 'Check the fuel status.');
    const k = `${station}:${f}:stock`;
    if ((old[k] ?? null) === v) continue;
    todo.push(v === null ? ['HDEL', 'live', k] : ['HSET', 'live', k, v]);
    log.push({ t: now, who: user.name, station, fuel: f, what: 'stock', from: old[k] ?? null, to: v });
  }
  if (log.length) todo.push(['HSET', 'live', `${station}:at`, now], ...log.map(l => ['LPUSH', 'log', JSON.stringify(l)]), ['LTRIM', 'log', 0, 499]);
  // what the owner paid lives apart from the public prices
  for (const [f, v] of Object.entries(costs ?? {})) {
    if (!FUELS.includes(f) || (v !== null && !money(v))) return fail(400, 'Check what you paid.');
    todo.push(v === null ? ['HDEL', 'cost', `${station}:${f}`] : ['HSET', 'cost', `${station}:${f}`, v]);
  }
  if (todo.length) await redis(...todo);
  return json({ stations: await readLive(), changed: log.length, ...(owner && { costs: await readCosts() }) });
});
