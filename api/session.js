import { SLOW, WRONG, checkCode, newSecret } from './_code.js';
import { tellOwner } from './_mail.js';
import { account, body, cleanName, fail, ipOf, json, opens, redis, reseal, route, signIn, signOut, tooMany, whoIs } from './_store.js';

export const GET = route(async request => {
  const user = await whoIs(request);
  if (user?.role === 'owner') {
    const [backup] = await redis(['EXISTS', 'recovery']);
    return json({ user, backup: backup === 1, twoStep: Boolean((await account(user.name)).totp) });
  }
  if (user) return json({ user });
  const [count] = await redis(['HLEN', 'users']);
  return json({ user: null, setup: count === 0 });
});

export const POST = route(async request => {
  const { name, password, code } = await body(request);
  const user = cleanName(name);
  // strict per device, loose per name, so a stranger can't lock the owner out with wrong guesses
  const ip = ipOf(request);
  if (await tooMany(`ip:${ip}`, 20, 900) || await tooMany(`user:${user}:${ip}`, 6, 900) || await tooMany(`user:${user}`, 60, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  const found = user ? await account(user) : null;
  if (!await opens(password, found?.pass)) return fail(401, 'That name or password is not right.');
  if (found.totp) {
    if (!code) return json({ code: true });
    const said = await checkCode(user, found.totp, code);
    if (said !== 'ok') return said === 'slow' ? fail(429, SLOW) : fail(401, WRONG);
  }
  await redis(['DEL', `try:user:${user}:${ip}`]);
  const { role, station, mark } = found;
  return json({ user: { name: user, role, station } }, 200, await signIn(user, mark));
});

// two-step sign-in for the owner: ask for a key, prove the app works, or turn it off
export const PUT = route(async request => {
  const user = await whoIs(request);
  if (user?.role !== 'owner') return fail(user ? 403 : 401, 'Only the owner can do this.');
  const { want, password, code } = await body(request), mine = await account(user.name), pending = `totp:new:${user.name}`;
  const refuse = said => said === 'slow' ? fail(429, SLOW) : fail(403, WRONG);

  if (want === 'finish') {
    const [secret] = await redis(['GET', pending]);
    if (!secret || mine.totp) return fail(409, 'That took too long. Start again.');
    const said = await checkCode(user.name, secret, code);
    if (said !== 'ok') return refuse(said);
    const [won] = await redis(['DEL', pending]);
    if (!won) return fail(409, 'That took too long. Start again.');
    const mark = await reseal(user.name, { totp: secret });
    await warn('Two-step sign-in was turned on', mark);
    return json({ twoStep: true }, 200, await signIn(user.name, mark));
  }

  if (await tooMany(`check:${user.name}`, 8, 900)) return fail(429, 'Too many tries. Wait 15 minutes, then try again.');
  if (!await opens(password, mine.pass)) return fail(403, 'That password is not right.');
  if (want === 'start') {
    if (mine.totp) return fail(409, 'Two-step sign-in is already on.');
    const [backup] = await redis(['EXISTS', 'recovery']);
    if (!backup) return fail(409, "Get your recovery code first. It's the way back in if you lose your phone.");
    const secret = newSecret();
    await redis(['SET', pending, secret, 'EX', 900]);
    return json({ secret });
  }
  if (want === 'stop') {
    if (!mine.totp) return fail(409, 'Two-step sign-in is already off.');
    const said = await checkCode(user.name, mine.totp, code);
    if (said !== 'ok') return refuse(said);
    const mark = await reseal(user.name, { totp: undefined });
    await warn('Two-step sign-in was turned off', mark);
    return json({ twoStep: false }, 200, await signIn(user.name, mark));
  }
  return fail(400, 'Try again.');
});
const warn = (what, mark) => tellOwner(() => ({ subject: what, parts: [{ head: what, bad: what.endsWith('off') }, { text: 'If this was not you, change your password now, then check the Staff and Changes pages.' }] }), `two-${mark}`);

export const DELETE = route(async request => json({ user: null }, 200, await signOut(request)));
