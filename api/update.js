import { FUELS, STATIONS, STOCK, body, fail, json, pairs, readLive, redis, route, whoIs } from './_store.js';

export const POST = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const { station, prices = {}, stock = {} } = await body(request);
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');
  if (user.role !== 'owner' && user.station !== station) return fail(403, 'You can only update your own station.');
  if (user.role !== 'owner' && Object.keys(prices ?? {}).length) return fail(403, 'Only the owner can change prices.');

  const [flat] = await redis(['HGETALL', 'live']);
  const old = pairs(flat), now = Date.now(), todo = [], log = [];
  for (const [f, v] of Object.entries(prices ?? {})) {
    if (!FUELS.includes(f) || !Number.isInteger(v) || v < 100 || v > 20000) return fail(400, `Check the ${FUELS.includes(f) ? f.toLowerCase() : 'fuel'} price.`);
    const k = `${station}:${f}:price`;
    if (Number(old[k]) === v) continue;
    todo.push(['HSET', 'live', k, v, `${station}:priceAt`, now], ['RPUSH', `hist:${station}:${f}`, `${now},${v}`], ['LTRIM', `hist:${station}:${f}`, -400, -1]);
    log.push({ t: now, who: user.name, station, fuel: f, what: 'price', from: old[k] ? Number(old[k]) : null, to: v });
  }
  for (const [f, v] of Object.entries(stock ?? {})) {
    if (!FUELS.includes(f) || !STOCK.includes(v)) return fail(400, 'Check the fuel status.');
    const k = `${station}:${f}:stock`;
    if (old[k] === v) continue;
    todo.push(['HSET', 'live', k, v]);
    log.push({ t: now, who: user.name, station, fuel: f, what: 'stock', from: old[k] ?? null, to: v });
  }
  todo.push(['HSET', 'live', `${station}:at`, now], ...log.map(l => ['LPUSH', 'log', JSON.stringify(l)]), ['LTRIM', 'log', 0, 499]);
  await redis(...todo);
  return json({ stations: await readLive(), changed: log.length });
});
