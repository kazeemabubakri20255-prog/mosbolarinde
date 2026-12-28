// Refreshes routes/*.json from OpenStreetMap data. Run by hand when a place changes: node scripts/routes.mjs
import { readFile, writeFile } from 'node:fs/promises';

const places = JSON.parse(await readFile('places.json', 'utf8'));
const wait = ms => new Promise(r => setTimeout(r, ms));

for (const from of Object.keys(places)) {
  const out = {};
  for (const to of Object.keys(places)) {
    if (to === from) continue;
    const url = `https://router.project-osrm.org/route/v1/driving/${places[from].at};${places[to].at}?overview=full&geometries=polyline`;
    const { code, routes } = await (await fetch(url, { headers: { 'User-Agent': 'mosbolarinde-site route builder' } })).json();
    if (code !== 'Ok') throw new Error(`${from} to ${to}: ${code}`);
    out[to] = { km: +(routes[0].distance / 1000).toFixed(1), min: Math.round(routes[0].duration / 60), line: routes[0].geometry };
    await wait(1100);
  }
  await writeFile(`routes/${from}.json`, JSON.stringify(out));
  console.log(from, Object.entries(out).map(([k, r]) => `${k} ${r.km}km ${r.min}min`).join(', '));
}
