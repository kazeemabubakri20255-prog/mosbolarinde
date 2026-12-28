import { randomBytes } from 'node:crypto';
import { FUELS, STATIONS, body, fail, json, redis, route, whoIs } from './_store.js';
import { litres, pumpsAt } from './_shift.js';

const owner = fn => route(async request => {
  const user = await whoIs(request);
  return user?.role === 'owner' ? fn(request) : fail(user ? 403 : 401, 'Only the owner can do this.');
});

export const POST = owner(async request => {
  const { station, name, fuel, meter } = await body(request);
  const title = typeof name === 'string' ? name.trim().replace(/\s+/g, ' ') : '';
  const start = litres(meter);
  if (!STATIONS.includes(station)) return fail(400, 'Choose a station.');
  if (!/^[\p{L}\p{N} .-]{1,24}$/u.test(title)) return fail(400, 'Give the pump a short name, like Pump 1.');
  if (!FUELS.includes(fuel)) return fail(400, 'Choose the fuel.');
  if (start === null) return fail(400, "Type the pump's meter reading.");
  const now = await pumpsAt(station);
  if (now.length >= 24) return fail(400, 'That is the most pumps one station can have.');
  if (now.some(p => p.name.toLowerCase() === title.toLowerCase() && p.fuel === fuel)) return fail(409, 'There is already a pump with that name and fuel.');
  const id = randomBytes(6).toString('hex');
  await redis(['HSET', 'pumps', id, JSON.stringify({ station, name: title, fuel, meter: start, at: Date.now() })]);
  return json({ pumps: await pumpsAt(station) }, 201);
});

export const DELETE = owner(async request => {
  const { id } = await body(request);
  const [raw] = await redis(['HGET', 'pumps', String(id ?? '')]);
  if (!raw) return fail(404, 'That pump is already gone.');
  await redis(['HDEL', 'pumps', id]);
  return json({ pumps: await pumpsAt(JSON.parse(raw).station) });
});
