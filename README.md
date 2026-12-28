# Mosbolarinde filling stations

Website for the Ibadan, Sotubo and Sagamu stations. Static files, no build step.

- `index.html` holds the page, styles and the `stations` block (prices, addresses, WhatsApp numbers)
- `scene.js` is the 3D forecourt, built with three.js
- `trip.js` is the live trip map, using MapLibre and OpenFreeMap
- `places.json` and `routes/` hold the towns and the road routes between them. `node scripts/routes.mjs` rebuilds the routes

Run it locally with `npx serve .`

Prices are samples for now. Remove `X-Robots-Tag` in `vercel.json` when the site is ready for Google.

Sky photo: Spruit Sunrise by Poly Haven, CC0.

Map and routes: OpenStreetMap contributors, ODbL.
