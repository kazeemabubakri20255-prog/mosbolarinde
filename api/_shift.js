import { FUELS, fail, pairs, redis } from './_store.js';

// meters are kept in hundredths of a litre so totals never drift
export const litres = v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v * 100) : null;

// one change at a time per station, so two people can't use the same reading
export async function alone(station, fn) {
  const [got] = await redis(['SET', `lock:${station}`, '1', 'NX', 'EX', 15]);
  if (!got) return fail(409, 'Someone else is saving at this station. Try again in a few seconds.');
  try { return await fn(); } finally { await redis(['DEL', `lock:${station}`]); }
}

export async function tanksAt(station) {
  const [tanks, levels] = (await redis(['HGETALL', 'tanks'], ['HGETALL', 'level'])).map(pairs);
  return Object.fromEntries(FUELS.filter(f => tanks[`${station}:${f}`]).map(f => [f, { ...JSON.parse(tanks[`${station}:${f}`]), level: Number(levels[`${station}:${f}`] ?? 0) }]));
}

export async function pumpsAt(station) {
  const [flat] = await redis(['HGETALL', 'pumps']);
  return Object.entries(pairs(flat)).map(([id, raw]) => ({ id, ...JSON.parse(raw) }))
    .filter(p => p.station === station)
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }) || a.fuel.localeCompare(b.fuel));
}

// clearing a price wipes the public chart (hist) but not the record shifts rely on (rate)
export async function priceHistory(station) {
  const lists = await redis(...FUELS.flatMap(f => [['LRANGE', `hist:${station}:${f}`, 0, -1], ['LRANGE', `rate:${station}:${f}`, 0, -1]]));
  return Object.fromEntries(FUELS.map((f, i) => {
    const seen = new Set([...lists[i * 2], ...lists[i * 2 + 1]]);
    return [f, [...seen].map(v => { const [t, price] = v.split(',').map(Number); return { t, price }; }).sort((a, b) => a.t - b.t)];
  }));
}

// the price a pump started on, and every change since its last reading
export function pricesSince(history, at) {
  const before = history.filter(h => h.t <= at), after = history.filter(h => h.t > at);
  let price = (before.at(-1) ?? after.shift())?.price;
  if (!price) return null;
  const start = price, changes = [];
  for (const h of after) if (h.price !== price) { changes.push({ t: h.t, price: h.price }); price = h.price; }
  return { start, changes };
}

// splits one pump's reading at each price change; money is in kobo
export function measure(pump, prices, close, marks) {
  const stops = [pump.meter, ...marks, close], rates = [prices.start, ...prices.changes.map(c => c.price)];
  if (stops.some((s, i) => s === null || (i && s < stops[i - 1]))) return null;
  const parts = rates.map((price, i) => ({ litres: stops[i + 1] - stops[i], price }));
  return { parts, litres: close - pump.meter, due: parts.reduce((sum, p) => sum + p.litres * p.price, 0) };
}
