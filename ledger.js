import { workbook } from './xlsx.js';

export const STATIONS = { ibadan: 'Ibadan', sotubo: 'Sotubo', sagamu: 'Sagamu' };
export const COLUMNS = [
  ['petrol', 'Petrol, L', 'litres'], ['diesel', 'Diesel, L', 'litres'], ['kerosene', 'Kerosene, L', 'litres'],
  ['sales', 'Sales'], ['cash', 'Cash'], ['pos', 'POS'], ['transfer', 'Transfer'], ['out', 'Paid from cash'],
  ['short', 'Shortage'], ['over', 'Over'], ['spent', 'Other money out'], ['left', 'Money left'],
];
const KEYS = COLUMNS.map(c => c[0]);
const lagosDay = t => new Date(t + 3600000).toISOString().slice(0, 10);
const zero = () => Object.fromEntries(KEYS.map(k => [k, 0]));
export const add = (a, b) => Object.fromEntries(KEYS.map(k => [k, a[k] + b[k]]));
export const sum = rows => rows.reduce(add, zero());

export function daysOf(month) {
  const [y, m] = month.split('-').map(Number), n = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`);
}

// one row for each day of the month; litres are held in hundredths
export function ledger(month, entries) {
  const days = Object.fromEntries(daysOf(month).map(d => [d, { ...zero(), busy: false }]));
  for (const e of entries) {
    const row = !e.void && days[e.type === 'shift' ? lagosDay(e.t) : e.day];
    if (!row) continue;
    row.busy = true;
    if (e.type === 'out') { row.spent += e.amount; row.left -= e.amount; continue; }
    for (const l of e.lines) row[l.fuel.toLowerCase()] += l.litres;
    row.sales += e.due; row.cash += e.cash; row.pos += e.pos; row.transfer += e.transfer; row.out += e.out ?? 0;
    row.short += Math.max(-e.gap, 0); row.over += Math.max(e.gap, 0);
    row.left += e.paid;
  }
  return days;
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const serial = day => Date.parse(day) / 86400000 + 25569;
const FIRST = 4;

export function download(month, books, stock) {
  const ids = Object.keys(books), days = daysOf(month), last = FIRST + days.length - 1, end = last + 1;
  const title = new Date(`${month}-01`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const made = Object.fromEntries(ids.map(id => [id, ledger(month, books[id])]));
  const both = Object.fromEntries(days.map(d => [d, sum(ids.map(id => made[id][d]))]));
  const show = (key, v) => key === 'petrol' || key === 'diesel' || key === 'kerosene' ? v / 100 : v;
  const col = k => LETTERS[KEYS.indexOf(k) + 1];
  const fmt = i => COLUMNS[i][2] ?? 'naira';

  function sheet(name, heading, rows, tone, cell) {
    const total = sum(Object.values(rows));
    return {
      name, tone, freeze: [FIRST - 1, 1], widths: [15, ...COLUMNS.map((c, i) => i < 3 ? 13 : 16)],
      rows: [
        [{ v: heading, s: 'title' }], [{ v: `${title}. Money in naira, fuel in litres.`, s: 'soft' }],
        [{ v: 'Day', s: 'head' }, ...COLUMNS.map(c => ({ v: c[1], s: 'head' }))],
        ...days.map((d, r) => [{ v: serial(d), s: 'date' }, ...KEYS.map((k, i) => ({ v: show(k, rows[d][k]), f: cell(k, r + FIRST), s: fmt(i) }))]),
        [{ v: 'Total', s: 'total' }, ...KEYS.map((k, i) => ({ v: show(k, total[k]), f: `SUM(${LETTERS[i + 1]}${FIRST}:${LETTERS[i + 1]}${last})`, s: `${fmt(i)}Total` }))],
      ],
    };
  }
  const sheets = ids.map(id => sheet(STATIONS[id], `${id === 'sagamu' ? 'Efunwape' : 'Mosbolarinde'} ${STATIONS[id]}`, made[id], id === 'sagamu' ? 'green' : 'blue',
    (k, r) => k === 'left' ? `${col('cash')}${r}+${col('pos')}${r}+${col('transfer')}${r}-${col('spent')}${r}` : null));

  if (ids.length > 1) {
    const all = sheet('All stations', 'All three stations', both, 'indigo', (k, r) => ids.map(id => `${STATIONS[id]}!${col(k)}${r}`).join('+'));
    all.rows.push([], [{ v: 'By station', s: 'title' }], [{ v: 'Station', s: 'head' }, ...COLUMNS.map(c => ({ v: c[1], s: 'head' }))],
      ...ids.map(id => { const t = sum(Object.values(made[id])); return [{ v: STATIONS[id], s: 'text' }, ...KEYS.map((k, i) => ({ v: show(k, t[k]), f: `${STATIONS[id]}!${col(k)}${end}`, s: fmt(i) }))]; }));
    sheets.push(all);
  }

  const time = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lagos' });
  const entries = ids.flatMap(id => books[id]).map(e => ({ ...e, day: e.day ?? lagosDay(e.t) })).sort((a, b) => a.day.localeCompare(b.day) || a.t - b.t);
  const money = v => ({ v, s: 'naira' }), text = v => ({ v, s: 'text' });
  sheets.push({
    name: 'Entries', tone: 'indigo', freeze: [3, 1], widths: [15, 9, 12, 20, 18, 13, 16, 16, 16, 16, 16, 16, 16, 44, 26],
    rows: [
      [{ v: 'Every closing and payment', s: 'title' }], [{ v: `${title}. Cancelled entries stay here but are not counted in the other sheets.`, s: 'soft' }],
      ['Day', 'Entered', 'Station', 'By', 'What', 'Litres', 'Sales', 'Cash', 'POS', 'Transfer', 'Paid from cash', 'Short or over', 'Other money out', 'Details', 'Status'].map(v => ({ v, s: 'head' })),
      ...entries.map(e => [
        { v: serial(e.day), s: 'date' }, text(time(e.t)), text(STATIONS[e.station]), text(e.who),
        ...e.type === 'shift'
          ? [text('Shift closing'), { v: e.litres / 100, s: 'litres' }, money(e.due), money(e.cash), money(e.pos), money(e.transfer), money(e.out ?? 0), money(e.gap), money(0), text([e.out && `Paid out for ${e.why}`, e.note].filter(Boolean).join('. '))]
          : [text(e.kind), { v: 0, s: 'litres' }, ...Array.from({ length: 6 }, () => money(0)), money(e.amount), text(e.note)],
        text(e.void ? `Cancelled by ${e.void.who}` : 'Counted'),
      ]),
    ],
  });
  if (stock) sheets.push({
    name: 'Fuel stock', tone: 'indigo', freeze: [3, 1], widths: [15, 9, 12, 20, 12, 16, 15, 15, 15, 15, 17, 36, 26],
    rows: [
      [{ v: 'Deliveries and tank measurements', s: 'title' }], [{ v: `${title}. Fuel in litres. Difference is the tank against the waybill, or the dipstick against the records.`, s: 'soft' }],
      ['Day', 'Time', 'Station', 'By', 'Fuel', 'What', 'On the waybill', 'Expected', 'Found', 'Difference', 'Paid', 'Details', 'Status'].map(v => ({ v, s: 'head' })),
      ...ids.flatMap(id => stock[id] ?? []).sort((a, b) => a.t - b.t).map((m, i) => {
        const r = i + 4, qty = (v, f) => ({ v: (v ?? 0) / 100, f, s: 'litres' }), base = m.type === 'delivery' ? m.bill : m.type === 'measure' ? m.expected : m.litres;
        return [{ v: serial(m.day), s: 'date' }, text(time(m.t)), text(STATIONS[m.station]), text(m.who), text(m.fuel), text({ start: 'Tank set up', delivery: 'Delivery', measure: 'Measured' }[m.type]),
          qty(m.bill), qty(m.expected), qty(m.litres), qty(m.litres - base, m.type === 'start' ? null : `I${r}-${m.type === 'delivery' ? 'G' : 'H'}${r}`), money(m.paid ?? 0), text(m.note), text(m.void ? `Cancelled by ${m.void.who}` : 'Counted')];
      }),
    ],
  });
  return workbook(sheets);
}
