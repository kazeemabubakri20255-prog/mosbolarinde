import { FUELS, STATIONS, fail, json, readLive, ready, redis } from './_store.js';

const cache = (fresh, stale) => ({ 'Cache-Control': `public, max-age=0, s-maxage=${fresh}, stale-while-revalidate=${stale}` });

// ?history=ibadan gives the points for one station's price chart
export async function GET(request) {
  const station = new URL(request.url, 'http://x').searchParams.get('history');
  if (station !== null && !STATIONS.includes(station)) return fail(400, 'Unknown station.');
  if (!ready()) return json({ live: false }, 200, cache(8, 20));
  try {
    if (station === null) return json({ live: true, stations: await readLive() }, 200, cache(8, 20));
    const lists = await redis(...FUELS.map(f => ['LRANGE', `hist:${station}:${f}`, -60, -1]));
    return json(Object.fromEntries(FUELS.map((f, i) => [f, lists[i].map(v => v.split(',').map(Number))])), 200, cache(20, 60));
  } catch (err) { console.error(err); return json({ live: false }, 200, { 'Cache-Control': 'no-store' }); }
}
