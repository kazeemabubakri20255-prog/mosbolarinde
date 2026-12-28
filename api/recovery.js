import { body, fail, json, newCode, opens, redis, route, tooMany, whoIs } from './_store.js';

// makes a fresh code and cancels the last one
export const POST = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  if (await tooMany(`check:${user.name}`, 8, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  const [raw] = await redis(['HGET', 'users', user.name]);
  if (!await opens((await body(request)).password, JSON.parse(raw).pass)) return fail(403, 'That password is not right.');
  return json({ code: await newCode() });
});
