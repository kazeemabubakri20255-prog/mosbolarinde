import { json, readLive, ready } from './_store.js';

export async function GET() {
  const headers = { 'Cache-Control': 'public, max-age=0, s-maxage=8, stale-while-revalidate=20' };
  if (!ready()) return json({ live: false }, 200, headers);
  try { return json({ live: true, stations: await readLive() }, 200, headers); }
  catch (err) { console.error(err); return json({ live: false }, 200, { 'Cache-Control': 'no-store' }); }
}
