import { STATIONS, body, cleanName, fail, goodPassword, json, newMark, pairs, readCosts, redis, route, seal, setPassword, whoIs } from './_store.js';

const list = async () => {
  const [flat] = await redis(['HGETALL', 'users']);
  return Object.entries(pairs(flat)).map(([name, raw]) => { const { role, station } = JSON.parse(raw); return { name, role, station }; }).filter(u => u.role === 'staff');
};
const owner = fn => route(async request => {
  const user = await whoIs(request);
  return user?.role === 'owner' ? fn(request) : fail(user ? 403 : 401, 'Only the owner can do this.');
});

export const GET = owner(async () => {
  const [log] = await redis(['LRANGE', 'log', 0, 29]);
  return json({ staff: await list(), costs: await readCosts(), log: log.map(l => JSON.parse(l)) });
});

export const POST = owner(async request => {
  const { name, password, station } = await body(request);
  const user = cleanName(name);
  if (!user) return fail(400, 'Use 3 to 40 letters or numbers for the name.');
  if (!goodPassword(password)) return fail(400, 'Use a password of at least 10 characters.');
  if (!STATIONS.includes(station)) return fail(400, 'Choose a station.');
  const [added] = await redis(['HSETNX', 'users', user, JSON.stringify({ role: 'staff', station, pass: await seal(password), mark: newMark() })]);
  return added ? json({ staff: await list() }, 201) : fail(409, 'That name is taken.');
});

export const PUT = owner(async request => {
  const { name, password } = await body(request);
  const user = cleanName(name);
  if (!(await list()).some(u => u.name === user)) return fail(404, 'No staff member with that name.');
  if (!goodPassword(password)) return fail(400, 'Use a password of at least 10 characters.');
  await setPassword(user, password);
  return json({ staff: await list() });
});

export const DELETE = owner(async request => {
  const user = cleanName((await body(request)).name);
  if (!(await list()).some(u => u.name === user)) return fail(404, 'No staff member with that name.');
  await redis(['HDEL', 'users', user]);
  return json({ staff: await list() });
});
