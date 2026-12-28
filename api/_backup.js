import { del, get, list, put } from '@vercel/blob';
import { FUELS, STATIONS, lagosDay, redis, redisAll } from './_store.js';

const DAY = 86400000;
const FOLDER = 'backups/';
const NAME = /^20\d\d-\d\d-\d\d(-(by-hand|before-restore)-\d{6})?$/;
export const isName = v => typeof v === 'string' && NAME.test(v);
export const connected = () => Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

function monthsUpTo(now) {
  const out = [];
  for (let [y, m] = [2026, 12]; ; m === 12 ? (y++, m = 1) : m++) {
    const month = `${y}-${String(m).padStart(2, '0')}`;
    if (month > lagosDay(now).slice(0, 7)) return out;
    out.push(month);
  }
}
// every record the stations make; logins and sessions are left out on purpose
function keysAt(now) {
  const months = monthsUpTo(now), fuels = STATIONS.flatMap(s => FUELS.map(f => `${s}:${f}`));
  return {
    hash: ['live', 'cost', 'pumps', 'tanks', 'level', ...STATIONS.flatMap(s => months.flatMap(m => [`book:${s}:${m}`, `stock:${s}:${m}`]))],
    list: ['log', ...STATIONS.map(s => `shifts:${s}`), ...fuels.flatMap(k => [`hist:${k}`, `rate:${k}`])],
  };
}
const chunks = (all, n) => Array.from({ length: Math.ceil(all.length / n) }, (_, i) => all.slice(i * n, i * n + n));

async function snapshot(now) {
  const { hash, list: lists } = keysAt(now), data = { made: now, hash: {}, list: {} };
  const reads = [...hash.map(k => ['hash', k, ['HGETALL', k]]), ...lists.map(k => ['list', k, ['LRANGE', k, 0, -1]])];
  for (const part of chunks(reads, 16)) {
    const found = await redis(...part.map(r => r[2]));
    part.forEach(([kind, key], i) => { if (found[i]?.length) data[kind][key] = found[i]; });
  }
  return data;
}

export async function save(name, now = Date.now()) {
  await put(`${FOLDER}${name}.json`, JSON.stringify(await snapshot(now)), { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: true });
}
export async function open(name) {
  const file = await get(`${FOLDER}${name}.json`, { access: 'private', useCache: false });
  return file?.stream ? new Response(file.stream).json() : null;
}
export async function all() {
  const out = [];
  let cursor;
  do {
    const page = await list({ prefix: FOLDER, limit: 1000, cursor });
    out.push(...page.blobs);
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return out.map(b => ({ name: b.pathname.slice(FOLDER.length, -5), size: b.size, at: new Date(b.uploadedAt).getTime() })).filter(b => isName(b.name)).sort((a, b) => b.at - a.at);
}

// keeps two months of nights, the first night of every month, and the last 20 others
export async function tidy(now) {
  const files = await all(), nightly = f => f.name.length === 10;
  const old = [
    ...files.filter(f => nightly(f) && f.name < lagosDay(now - 60 * DAY) && !f.name.endsWith('-01')),
    ...files.filter(f => !nightly(f)).slice(20),
  ];
  if (old.length) await del(old.map(f => `${FOLDER}${f.name}.json`));
}

export async function restore(data, now) {
  const { hash, list: lists } = keysAt(now), todo = [['DEL', ...hash, ...lists]];
  for (const key of hash) for (const part of chunks(data.hash[key] ?? [], 200)) todo.push(['HSET', key, ...part]);
  for (const key of lists) for (const part of chunks(data.list[key] ?? [], 200)) todo.push(['RPUSH', key, ...part]);
  await redisAll(todo);
}
