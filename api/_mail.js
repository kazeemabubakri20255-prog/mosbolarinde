import { STATIONS, redis, tooMany } from './_store.js';

export const PLACES = { ibadan: 'Ibadan', sotubo: 'Sotubo', sagamu: 'Sagamu' };
export const naira = n => `₦${Math.abs(n).toLocaleString('en-NG')}`;
export const litresOf = n => `${Math.round(Math.abs(n) / 100).toLocaleString('en-NG')} litres`;
export const mailReady = () => Boolean(process.env.RESEND_API_KEY);

const FIRST = { email: '', short: 1000, missing: 50, nightly: true };
export async function alertSettings() {
  const [raw] = await redis(['GET', 'alerts']);
  return { ...FIRST, ...raw && JSON.parse(raw) };
}

const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const page = parts => `<div style="font:16px/1.55 Arial,sans-serif;color:#14203a;max-width:560px">${parts.map(p => p.rows
  ? `<table style="border-collapse:collapse;width:100%;margin:0 0 22px">${p.rows.map(([a, b, bad]) => `<tr><td style="padding:7px 0;border-bottom:1px solid #d9dde6">${esc(a)}</td><td style="padding:7px 0;border-bottom:1px solid #d9dde6;text-align:right;font-weight:bold${bad ? ';color:#a30f31' : ''}">${esc(b)}</td></tr>`).join('')}</table>`
  : p.head ? `<h2 style="font-size:20px;margin:0 0 6px;color:${p.bad ? '#a30f31' : '#0b4fb0'}">${esc(p.head)}</h2>` : `<p style="margin:0 0 18px">${esc(p.text)}</p>`).join('')}</div>`;
const plain = parts => parts.map(p => p.rows ? `${p.rows.map(r => `${r[0]}: ${r[1]}`).join('\n')}\n` : p.head ?? `${p.text}\n`).join('\n');

// returns the HTTP status, or 0 when nothing was sent
export async function send(to, subject, parts, key) {
  if (!mailReady() || !to || await tooMany('mail', 80, 86400)) return 0;
  const res = await fetch(process.env.MAIL_URL ?? 'https://api.resend.com/emails', {
    method: 'POST', signal: AbortSignal.timeout(5000),
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json', 'Idempotency-Key': key },
    body: JSON.stringify({ from: process.env.MAIL_FROM ?? 'Station manager <onboarding@resend.dev>', to: [to], subject, html: page(parts), text: plain(parts) }),
  });
  if (!res.ok) console.error('mail', res.status, (await res.text()).slice(0, 300));
  return res.status;
}

// an email that fails must never undo or block what a person just saved
export async function tellOwner(make, key) {
  if (!mailReady()) return;
  try {
    const set = await alertSettings(), found = set.email ? await make(set) : null;
    if (found?.parts.length) await send(set.email, found.subject, found.parts, key);
  } catch (err) { console.error(err); }
}

export const lowTank = (station, fuel, level) => [
  { head: `${PLACES[station]} ${fuel.toLowerCase()} is running low`, bad: true },
  { text: `${level < 0 ? 'The records show less than nothing' : `About ${litresOf(level)}`} left in the tank. ${level < 0 ? 'Measure it.' : 'It may be time to order.'}` },
];

export function summary(day, books, tanks) {
  const parts = [{ head: `Today at your stations, ${new Date(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}` }];
  for (const s of STATIONS) {
    const today = books[s].filter(e => !e.void), shifts = today.filter(e => e.type === 'shift' && e.today), spent = today.filter(e => e.type === 'out' && e.today);
    const sum = (list, f) => list.reduce((n, e) => n + f(e), 0), short = sum(shifts, e => Math.min(e.gap, 0));
    parts.push({ head: PLACES[s] });
    parts.push(shifts.length ? { rows: [
      ['Fuel sold', litresOf(sum(shifts, e => e.litres))], ['Should have', naira(sum(shifts, e => e.due))], ['Received', naira(sum(shifts, e => e.paid))],
      ['Shortage', short ? naira(short) : 'None', short], ...spent.length ? [['Other money out', naira(sum(spent, e => e.amount))]] : [],
      ...Object.entries(tanks[s]).map(([fuel, t]) => [`${fuel} left`, `${t.level < 0 ? '−' : ''}${litresOf(t.level)}`, t.level <= t.low]),
    ] } : { text: 'No shift was closed today.' });
  }
  return parts;
}
