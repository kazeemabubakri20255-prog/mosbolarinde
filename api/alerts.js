import { body, fail, json, redis, route, tooMany, whoIs } from './_store.js';
import { alertSettings, mailReady, send } from './_mail.js';

const owner = fn => route(async request => {
  const user = await whoIs(request);
  return user?.role === 'owner' ? fn(request, user) : fail(user ? 403 : 401, 'Only the owner can do this.');
});
const reply = async status => json({ connected: mailReady(), ...await alertSettings() }, status);
const whole = (v, most) => Number.isInteger(v) && v >= 1 && v <= most;

export const GET = owner(() => reply());

export const POST = owner(async request => {
  const { email, short, missing, nightly } = await body(request);
  const to = typeof email === 'string' ? email.trim() : null;
  if (to === null || to.length > 120 || (to && !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(to))) return fail(400, 'Check the email address.');
  if (!whole(short, 100_000_000)) return fail(400, 'Check the shortage amount.');
  if (!whole(missing, 200_000)) return fail(400, 'Check the litres.');
  await redis(['SET', 'alerts', JSON.stringify({ email: to, short, missing, nightly: nightly === true })]);
  return reply();
});

export const PUT = owner(async (request, user) => {
  const { email } = await alertSettings();
  if (!mailReady()) return fail(503, 'Email is not connected yet.');
  if (!email) return fail(400, 'Save an email address first.');
  if (await tooMany(`mailtest:${user.name}`, 5, 3600)) return fail(429, 'Too many tests. Wait an hour, then try again.');
  const status = await send(email, 'Test from your station manager', [{ head: 'It works' }, { text: 'Alerts about shortages, missing fuel and low tanks will come to this address.' }], `test-${Date.now()}`).catch(err => { console.error(err); return 0; });
  if (status === 403) return fail(502, 'Resend refused this address. Until you add your own web address to Resend, it only sends to the email the Resend account was opened with.');
  if (status === 401) return fail(502, 'Resend did not accept the key. Check RESEND_API_KEY in Vercel.');
  if (status !== 200) return fail(502, 'The email did not go out. Try again in a few minutes.');
  return json({ sent: true });
});
