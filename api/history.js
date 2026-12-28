import { FUELS, STATIONS, fail, json, redis, route } from './_store.js';

export const GET = route(async request => {
  const station = new URL(request.url, 'http://x').searchParams.get('station');
  if (!STATIONS.includes(station)) return fail(400, 'Unknown station.');
  const lists = await redis(...FUELS.map(f => ['LRANGE', `hist:${station}:${f}`, -60, -1]));
  const out = Object.fromEntries(FUELS.map((f, i) => [f, lists[i].map(v => v.split(',').map(Number))]));
  return json(out, 200, { 'Cache-Control': 'public, max-age=0, s-maxage=20, stale-while-revalidate=60' });
});
