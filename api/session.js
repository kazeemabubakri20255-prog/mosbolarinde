import { body, cleanName, fail, ipOf, json, opens, redis, route, signIn, signOut, tooMany, whoIs } from './_store.js';

export const GET = route(async request => {
  const user = await whoIs(request);
  if (user?.role === 'owner') {
    const [backup] = await redis(['EXISTS', 'recovery']);
    return json({ user, backup: backup === 1 });
  }
  if (user) return json({ user });
  const [count] = await redis(['HLEN', 'users']);
  return json({ user: null, setup: count === 0 });
});

export const POST = route(async request => {
  const { name, password } = await body(request);
  const user = cleanName(name);
  // strict per device, loose per name, so a stranger can't lock the owner out with wrong guesses
  const ip = ipOf(request);
  if (await tooMany(`ip:${ip}`, 20, 900) || await tooMany(`user:${user}:${ip}`, 6, 900) || await tooMany(`user:${user}`, 60, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  const [raw] = user ? await redis(['HGET', 'users', user]) : [null];
  if (!await opens(password, raw && JSON.parse(raw).pass)) return fail(401, 'That name or password is not right.');
  await redis(['DEL', `try:user:${user}:${ip}`]);
  const { role, station, mark } = JSON.parse(raw);
  return json({ user: { name: user, role, station } }, 200, await signIn(user, mark));
});

export const DELETE = route(async request => json({ user: null }, 200, await signOut(request)));
