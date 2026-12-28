import { SLOW, WRONG, checkCode } from './_code.js';
import { tellOwner } from './_mail.js';
import { body, cleanName, fail, goodPassword, ipOf, json, newCode, opens, redis, route, setPassword, signIn, tooMany, useCode, whoIs } from './_store.js';

const SHORT = 'Use a password of at least 10 characters.';

const warn = (what, mark) => tellOwner(() => ({ subject: what, parts: [{ head: what, bad: true }, { text: 'If this was you, there is nothing to do. If it was not, use your recovery code to take the account back, then check the Staff and Changes pages.' }] }), `password-${mark}`);

// change it while signed in
export const POST = route(async request => {
  const user = await whoIs(request);
  if (!user) return fail(401, 'Sign in first.');
  const { current, password } = await body(request);
  if (await tooMany(`check:${user.name}`, 8, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  const [raw] = await redis(['HGET', 'users', user.name]);
  if (!await opens(current, JSON.parse(raw).pass)) return fail(403, 'Your current password is not right.');
  if (!goodPassword(password)) return fail(400, SHORT);
  if (password === current) return fail(400, 'Choose a password you are not using now.');
  const mark = await setPassword(user.name, password);
  if (user.role === 'owner') await warn('Your password was changed', mark);
  return json({ user }, 200, await signIn(user.name, mark));
});

// forgotten: the owner's recovery code stands in for the old password
export const PUT = route(async request => {
  const { name, code, password } = await body(request);
  if (await tooMany(`recover:${ipOf(request)}`, 8, 3600)) return fail(429, 'Too many tries. Wait an hour, then try again.');
  if (!goodPassword(password)) return fail(400, SHORT);
  const [owner] = await redis(['GET', 'owner']);
  if (!owner || cleanName(name) !== owner || !await useCode(code)) return fail(401, 'That name or recovery code is not right.');
  const mark = await setPassword(owner, password, { totp: undefined });
  await warn('Your recovery code was used to set a new password', mark);
  return json({ user: { name: owner, role: 'owner' }, code: await newCode() }, 200, await signIn(owner, mark));
});

// makes a fresh recovery code and cancels the last one
export const PATCH = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  if (await tooMany(`check:${user.name}`, 8, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  const [raw] = await redis(['HGET', 'users', user.name]);
  const { password, code } = await body(request), { pass, totp } = JSON.parse(raw);
  if (!await opens(password, pass)) return fail(403, 'That password is not right.');
  if (totp) {
    const said = await checkCode(user.name, totp, code);
    if (said !== 'ok') return said === 'slow' ? fail(429, SLOW) : fail(403, WRONG);
  }
  return json({ code: await newCode() });
});
