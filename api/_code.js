import { createHmac, randomBytes } from 'node:crypto';
import { tellOwner } from './_mail.js';
import { redis, same, tooMany } from './_store.js';

// six digit codes from an authenticator app (RFC 6238, 30 seconds each)
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30000;

export const newSecret = () => [...randomBytes(32)].map(b => ABC[b & 31]).join('');

function bytes(secret) {
  let bits = '';
  for (const c of secret) bits += ABC.indexOf(c).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g).map(b => parseInt(b, 2)));
}
export function codeAt(secret, step) {
  const count = Buffer.alloc(8);
  count.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', bytes(secret)).update(count).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, '0');
}

export const WRONG = 'That code is not right. Wait for the next one and try again.';
export const SLOW = 'Too many wrong codes. Wait 15 minutes, then try again.';

// 'ok', 'wrong' or 'slow'. One step either side allows for a phone clock that is a little off
export async function checkCode(name, secret, typed) {
  if (await tooMany(`code:${name}`, 5, 900) || await tooMany(`codes:${name}`, 40, 86400)) {
    await tellOwner(() => ({ subject: 'Someone may know your password', parts: [
      { head: 'Someone may know your password', bad: true },
      { text: 'There were too many wrong sign-in codes after the right password. If it was not you, change your password now.' },
    ] }), `codes-${name}-${new Date().toISOString().slice(0, 13)}`);
    return 'slow';
  }
  const code = String(typed ?? '').replace(/\s/g, ''), now = Math.floor(Date.now() / STEP);
  if (!/^\d{6}$/.test(code)) return 'wrong';
  const step = [now, now - 1, now + 1].find(s => same(codeAt(secret, s), code));
  if (step === undefined) return 'wrong';
  // each code opens the door once
  const [first] = await redis(['SET', `code:used:${name}:${step}`, '1', 'NX', 'EX', 120]);
  if (!first) return 'wrong';
  await redis(['DEL', `try:code:${name}`]);
  return 'ok';
}
