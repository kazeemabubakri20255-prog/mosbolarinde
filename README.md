# Mosbolarinde filling stations

Website for the Ibadan, Sotubo and Sagamu stations. Static pages plus a few Vercel Functions, no build step.

- `index.html` holds the page, styles and the `stations` block (sample prices, addresses, hours)
- `scene.js` is the 3D forecourt, built with three.js
- `roadside.js` is the Sotubo building: arched canopy, office, water tower
- `trip.js` is the live trip map, using MapLibre and OpenFreeMap
- `places.json` and `routes/` hold the towns and the road routes between them. `node scripts/routes.mjs` rebuilds the routes
- `manage.html`, `manage.css` and `manage.js` are where the owner changes prices and staff mark fuel as available, low or finished
- `vendor/` holds three.js and MapLibre, served from here so no outside script runs on the site
- `api/` holds the functions behind it. Data lives in Upstash Redis

## Connecting the live system

1. In Vercel, open the project, then Storage, and add Upstash for Redis. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
2. In Settings, Environment Variables, add `SETUP_KEY`: any secret of 12 or more characters.
3. Redeploy, open `/manage` and create the owner. The key can be removed afterwards.

Until then the site shows sample prices.

## Two-step sign-in

The owner can turn it on from the Security tab, once a recovery code exists. `api/_code.js` checks six digit codes from any authenticator app. Each code works once, and five wrong ones in a row stop sign-in for 15 minutes. If the phone is lost, the recovery code sets a new password and turns it off.

## Closing a shift

The owner adds each pump with its current meter reading. Staff type the closing reading and count the money without seeing the expected amount, then the page shows any shortage. If the price changed during the shift it asks for the meter at each change. Only the owner can undo a closing, and only the newest one.

## Tanks

`api/tanks.js` keeps one stock level per fuel per station. Deliveries add to it, shift closings take away, and a dipstick measurement resets it and records the difference. Staff can record deliveries and measurements but never see the expected level, so a missing amount can't be hidden.

## Accounts

`api/books.js` keeps one book per station per month: every closing and every other payment. Cancelled entries stay in the book and stop counting. `ledger.js` turns a book into daily rows and `xlsx.js` writes the Excel file in the browser, with one sheet per station, one for all three with live formulas, and one listing every entry. Staff only see and download their own entries.

## Email alerts

`api/_mail.js` sends through Resend. Add `RESEND_API_KEY` (a key with sending access only) in Vercel. Until a domain is verified at Resend it only delivers to the email that account was opened with. After that, set `MAIL_FROM`, for example `Stations <alerts@example.com>`. The owner chooses the address and limits on the Security tab.

## Backups

`api/backup.js` copies every station record to a private Vercel Blob store each night at about 10:30 pm, and whenever the owner asks. Nightly copies are kept for two months, plus the first of every month. Restoring needs the owner's password and saves the current state first. Logins are never in a backup, so after losing the whole database, set `SETUP_KEY`, create the owner again and then restore.

## Access

The owner can change everything. Staff can only change fuel status at their own station. Passwords are stored as scrypt hashes, sessions last 7 days, sign-in attempts are limited, and each change is logged with who made it. Changing a password signs out every other device. The owner's recovery code is stored as a hash and works once.

Cost prices are kept apart from the public prices and only sent to the owner.

Run it locally with `npx serve .` (pages only, the live parts need Vercel)

Prices are samples for now. Remove `X-Robots-Tag` in `vercel.json` when the site is ready for Google.

Sky photo: Spruit Sunrise by Poly Haven, CC0.

Map and routes: OpenStreetMap contributors, ODbL.
