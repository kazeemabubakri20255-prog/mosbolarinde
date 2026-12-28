import { body, cleanName, fail, goodPassword, ipOf, json, newMark, redis, route, same, seal, signIn, tooMany } from './_store.js';

// creates the owner, once, for whoever holds SETUP_KEY
export const POST = route(async request => {
  const { key, name, password } = await body(request);
  if (await tooMany(`setup:${ipOf(request)}`, 6, 3600)) return fail(429, 'Too many tries. Wait an hour, then try again.');
  if (!process.env.SETUP_KEY || process.env.SETUP_KEY.length < 12) return fail(503, 'Add a SETUP_KEY of at least 12 characters in Vercel first.');
  if (!same(key ?? '', process.env.SETUP_KEY)) return fail(401, 'That setup key is not right.');
  const user = cleanName(name);
  if (!user) return fail(400, 'Use 3 to 40 letters or numbers for the name.');
  if (!goodPassword(password)) return fail(400, 'Use a password of at least 10 characters.');
  const [won] = await redis(['SET', 'owner', user, 'NX']);
  if (!won) return fail(409, 'The owner has already been set up. Sign in instead.');
  const mark = newMark();
  await redis(['HSET', 'users', user, JSON.stringify({ role: 'owner', pass: await seal(password), mark })]);
  return json({ user: { name: user, role: 'owner' } }, 201, await signIn(user, mark));
});
