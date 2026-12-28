import { COLUMNS, STATIONS, add, download, ledger, sum } from './ledger.js';

const PLACES = STATIONS;
const FUELS = ['Petrol', 'Diesel', 'Kerosene'];
const WORDS = { yes: 'Available', low: 'Low', no: 'Finished' };
const TABS = ['all', 'work', 'tank', 'book', 'past', 'team', 'safe'];
const DOORS = ['wait', 'login', 'recover', 'setup', 'prices'];

const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('en-NG');
const digits = s => Number(s.replace(/\D/g, '').slice(0, 5));
const when = t => new Date(t).toLocaleString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' });
const hour = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }));
const light = hour >= 7 && hour < 18 ? 'day' : 'dusk';

const blank = () => ({ prices: {}, stock: {}, costs: {} });
let user = null, live = {}, costs = {}, work = {}, tanks = {}, book = null, leaf = 'every', at = 'ibadan', drafts = {}, sure = false;
const draft = () => drafts[at] ??= blank();

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text != null) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}
function tell(node, text, bad) {
  node.className = bad ? 'tell bad' : 'tell';
  node.textContent = text;
}

function keep(blob, name) {
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}

async function call(path, method = 'GET', data) {
  let res;
  try { res = await fetch(`/api/${path}`, { method, headers: data && { 'Content-Type': 'application/json' }, body: data && JSON.stringify(data) }); }
  catch { throw new Error('No internet connection. Nothing was changed.'); }
  const out = await res.json().catch(() => ({}));
  if (res.status === 401 && user) leave('You were signed out. Sign in again.');
  if (!res.ok) throw new Error(out.error || 'That did not work. Try again.');
  return out;
}

function paint(livery) {
  document.body.dataset.livery = livery;
  for (const l of ['blue', 'road', 'green']) {
    if (l === livery) $(`view-${l}`).src ||= `/img/forecourt-${l}-${light}.webp`;
    $(`view-${l}`).classList.toggle('on', l === livery);
  }
  $('brand').textContent = livery === 'green' ? 'Efunwape' : 'Mosbolarinde';
}
function show(id) {
  for (const x of DOORS) $(x).hidden = x !== id;
  $('side').hidden = id !== 'prices';
  document.body.classList.toggle('door', id !== 'prices');
}
function leave(why = '') {
  user = null; live = {}; costs = {}; work = {}; tanks = {}; book = null; drafts = {};
  for (const x of ['fuels', 'grid', 'staff', 'log', 'readings', 'shifts', 'sums', 'pumps', 'ledger', 'spent', 'drums', 'moves', 'warnings', 'files']) $(x).replaceChildren();
  document.querySelectorAll('form').forEach(f => f.reset());
  hideCode();
  askCode(false);
  paint('blue');
  document.body.classList.remove('wide');
  show('login');
  tell($('login').querySelector('.tell'), why, true);
}
function tab(id) {
  for (const t of TABS) { $(t).hidden = t !== id; $(`tab-${t}`).setAttribute('aria-selected', t === id); }
  document.body.classList.toggle('wide', id === 'book');
  if (id === 'book') books($('book-month').value);
  if (id !== 'safe') hideCode();
}
function hideCode() {
  if (!$('code').hidden) tell($('backup').querySelector('.tell'), '');
  $('code').textContent = ''; $('code').hidden = true;
  hideKey();
  if (!$('two-finish').hidden) twoStep(false);
}
function hideKey() {
  $('two-key').textContent = ''; $('two-qr').replaceChildren(); $('two-open').removeAttribute('href');
}
function askCode(on) {
  $('login-code').hidden = !on;
  $('login').elements.code.required = on;
}

function station(id) {
  at = id;
  sure = false;
  paint({ sotubo: 'road', sagamu: 'green' }[id] || 'blue');
  $('where').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === id));
  tell($('told'), '');
  const s = live[id], d = draft(), owner = user.role === 'owner';
  const pick = (k, f, was) => f in d[k] ? d[k][f] : was;
  $('seen').textContent = s.at ? `${PLACES[id]} was last updated ${when(s.at)}` : `Nothing has been set for ${PLACES[id]} yet`;
  // every value below is a number, a fixed word or a fuel name from this file
  $('fuels').innerHTML = FUELS.map(f => {
    const price = pick('prices', f, s.prices[f]), stock = pick('stock', f, s.stock[f]), cost = pick('costs', f, costs[id]?.[f]);
    const box = v => v ? fmt(Number(v)) : '';
    return `<div class="fuel" data-f="${f}"><div class="line"><h2>${f}</h2>${owner
      ? `<button type="button" data-d="-5" aria-label="${f} down 5 naira">−</button><input data-k="prices" inputmode="numeric" autocomplete="off" aria-label="${f} price in naira" value="${box(price)}" placeholder="Set price"><button type="button" data-d="5" aria-label="${f} up 5 naira">+</button>`
      : `<b class="${price ? '' : 'none'}">${price ? `₦${box(price)}` : 'No price yet'}</b>`}</div>
      <div class="stock" role="group" aria-label="${f} status">${Object.entries(WORDS).map(([v, w]) => `<button type="button" data-v="${v}" aria-pressed="${stock === v}">${w}</button>`).join('')}</div>
      ${owner ? `<div class="paid"><label>Cost ₦<input data-k="costs" inputmode="numeric" autocomplete="off" aria-label="What you paid for a litre of ${f.toLowerCase()}" value="${box(cost)}"></label><span></span>${s.prices[f] ? `<button type="button" data-clear aria-label="${d.prices[f] === null ? 'Keep' : 'Clear'} the ${f.toLowerCase()} price">${d.prices[f] === null ? 'Undo' : 'Clear'}</button>` : ''}</div>` : ''}</div>`;
  }).join('');
  ready();
  phone();
  if (work[id]) shift();
  if (tanks[id]) stock();
}
function ready() {
  const d = draft(), n = Object.values(d).reduce((sum, x) => sum + Object.keys(x).length, 0);
  sure = false;
  $('send').disabled = !n;
  $('send').textContent = n ? `Save ${n} ${n > 1 ? 'changes' : 'change'} for ${PLACES[at]}` : 'No changes yet';
  if (user.role !== 'owner') return;
  $('fuels').querySelectorAll('.fuel').forEach(row => {
    const f = row.dataset.f, price = f in d.prices ? d.prices[f] : live[at].prices[f], cost = f in d.costs ? d.costs[f] : costs[at]?.[f];
    const gain = price && cost ? price - cost : null, out = row.querySelector('.paid span');
    out.className = gain < 0 ? 'loss' : '';
    out.textContent = gain === null ? '' : gain < 0 ? `Losing ₦${fmt(-gain)} a litre` : `₦${fmt(gain)} over cost`;
  });
}
function put(kind, f, value, was) {
  if (value === (was ?? null)) delete draft()[kind][f]; else draft()[kind][f] = value;
  ready();
}

$('fuels').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  const row = b.closest('.fuel'), f = row.dataset.f, s = live[at];
  if (b.dataset.d) {
    const box = row.querySelector('[data-k=prices]'), n = Math.min(Math.max((digits(box.value) || 1100) + Number(b.dataset.d), 100), 20000);
    box.value = fmt(n);
    put('prices', f, n, s.prices[f]);
  } else if (b.dataset.v) {
    const on = b.getAttribute('aria-pressed') === 'true';
    row.querySelectorAll('.stock button').forEach(x => x.setAttribute('aria-pressed', x === b && !on));
    put('stock', f, on ? null : b.dataset.v, s.stock[f]);
  } else {
    if (draft().prices[f] === null) delete draft().prices[f]; else draft().prices[f] = null;
    station(at);
  }
});
$('fuels').addEventListener('input', e => {
  const k = e.target.dataset.k, f = e.target.closest('.fuel').dataset.f, n = digits(e.target.value);
  e.target.value = n ? fmt(n) : '';
  put(k, f, n || null, k === 'prices' ? live[at].prices[f] : costs[at]?.[f]);
});

function doubt() {
  for (const [f, n] of Object.entries(draft().prices)) {
    const old = live[at].prices[f];
    if (n === null) return `${f} will go back to a sample price on the website, and its price chart starts again. Press save again to remove it.`;
    if (old && Math.abs(n / old - 1) > .2) return `${f} would go from ₦${fmt(old)} to ₦${fmt(n)}. That's a big change. Press save again if it's right.`;
  }
}
$('send').addEventListener('click', async () => {
  const warning = doubt();
  if (warning && !sure) { sure = true; return tell($('told'), warning, true); }
  const d = draft(), seen = Object.keys(d.prices).length + Object.keys(d.stock).length;
  $('send').disabled = true;
  try {
    const out = await call('update', 'POST', { station: at, ...d });
    live = out.stations; costs = out.costs ?? {};
    delete drafts[at];
    station(at);
    tell($('told'), seen ? 'Saved. The website now shows this.' : 'Saved. Only you can see what you paid.');
    if (user.role === 'owner') { grid(); await team(); }
    if (Object.keys(d.prices).length) await shifts();
  } catch (err) { if (user) { ready(); tell($('told'), err.message, true); } }
});

function grid() {
  $('grid').replaceChildren(el('span'), ...Object.values(PLACES).map(p => el('span', p)), ...FUELS.flatMap(f => [el('span', f), ...Object.keys(PLACES).map(id => {
    const { prices, stock } = live[id], cell = el('div');
    cell.append(prices[f] ? el('b', `₦${fmt(prices[f])}`) : el('b', 'Not set', 'none'));
    if (stock[f]) cell.append(el('small', WORDS[stock[f]], stock[f]));
    return cell;
  })]));
}
function crew(staff) {
  $('staff').replaceChildren(...staff.map(p => {
    const li = el('li'), who = el('div', p.name), reset = el('button', 'New password'), cut = el('button', 'Remove', 'cut');
    who.append(el('small', PLACES[p.station]));
    reset.type = cut.type = 'button';
    cut.addEventListener('click', async () => {
      if (cut.dataset.sure !== '1') { cut.dataset.sure = '1'; cut.textContent = 'Press again to remove'; return; }
      try { crew((await call('staff', 'DELETE', { name: p.name })).staff); } catch (err) { cut.textContent = err.message; }
    });
    reset.addEventListener('click', () => {
      if (li.querySelector('form')) return li.querySelector('form').remove();
      const form = el('form'), box = el('input'), go = el('button', 'Save', 'btn');
      box.required = true; box.minLength = 10; box.autocomplete = 'off';
      box.placeholder = '10 characters or more'; box.setAttribute('aria-label', `New password for ${p.name}`);
      form.append(box, go);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        try { await call('staff', 'PUT', { name: p.name, password: box.value }); form.remove(); reset.textContent = 'Password changed'; }
        catch (err) { box.setCustomValidity(err.message); box.reportValidity(); box.setCustomValidity(''); }
      });
      li.append(form);
      box.focus();
    });
    li.append(who, reset, cut);
    return li;
  }));
}
const said = l => l.what === 'whatsapp' ? l.to ? `WhatsApp number set to ${local(l.to)}` : 'WhatsApp number removed' : l.what === 'price'
  ? l.to === null ? `price removed, was ₦${fmt(l.from)}` : `${l.from ? `₦${fmt(l.from)} to ` : ''}₦${fmt(l.to)}`
  : l.to ? WORDS[l.to].toLowerCase() : 'status removed';
async function team() {
  const out = await call('staff');
  costs = out.costs;
  crew(out.staff);
  $('log').replaceChildren(...out.log.length ? out.log.map(l => {
    const li = el('li'), what = el('div', `${PLACES[l.station]}${l.fuel ? ` ${l.fuel.toLowerCase()}` : ''}: ${said(l)}`);
    what.append(el('small', `${l.who}, ${when(l.t)}`));
    li.append(what);
    return li;
  }) : [el('li', 'Changes will be listed here.')]);
}
const naira = n => `₦${fmt(Math.abs(n))}`;
const lit = n => `${(n / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })} L`;
const meter = s => { const n = Number(s.replace(/[,\s]/g, '')); return s.trim() && Number.isFinite(n) ? n : null; };
const gapWords = n => n < 0 ? `Short by ${naira(n)}` : n ? `Over by ${naira(n)}` : 'Balanced';
const gapClass = n => n < 0 ? 'gap short' : n ? 'gap over' : 'gap';
const dayOf = t => new Date(t).toLocaleDateString('en-GB', { timeZone: 'Africa/Lagos' });

async function shifts() {
  Object.assign(work, (await call('shifts')).stations);
  shift();
}
function entry(label, name) {
  const wrap = el('label'), box = el('input');
  box.inputMode = 'decimal'; box.autocomplete = 'off'; box.dataset.r = name;
  box.setAttribute('aria-label', label);
  wrap.append(box);
  return wrap;
}
function shift() {
  const owner = user.role === 'owner', { pumps, shifts: past } = work[at], place = PLACES[at];
  $('closing-at').textContent = `Close a shift at ${place}`;
  tell($('closing').querySelector('.tell'), '');
  $('money').hidden = !pumps.length;
  $('closing-say').textContent = pumps.length
    ? 'Type the closing meter for each pump you worked on, and leave the others empty. Then count the money.'
    : owner ? 'Add the pumps below first.' : 'The owner has to add the pumps before you can close a shift.';
  $('readings').replaceChildren(...pumps.map(p => {
    const row = el('div', null, 'reading'), who = el('div');
    row.dataset.id = p.id;
    who.append(el('b', `${p.name}, ${p.fuel.toLowerCase()}`), el('small', p.priced ? `Opened at ${p.open.toLocaleString('en-NG', { maximumFractionDigits: 2 })}` : 'No price set yet'));
    const close = entry(`${p.name} ${p.fuel} closing meter`, 'close');
    close.firstChild.placeholder = 'Closing meter';
    close.firstChild.disabled = !p.priced;
    row.append(who, close, ...p.changes.map(c => {
      const mark = entry(`${p.name} ${p.fuel} meter when the price changed`, 'mark');
      mark.className = 'mark';
      mark.prepend(el('span', `Meter when the price became ₦${fmt(c.price)}, ${when(c.t)}`));
      return mark;
    }));
    return row;
  }));

  $('closed-at').textContent = owner ? `Closings at ${place}` : 'Your closings';
  $('shifts').replaceChildren(...past.length ? past.map((s, i) => {
    const li = el('li'), what = el('div', when(s.t)), more = el('details'), sum = el('div', null, 'sum');
    what.append(el('small', `${s.who}, ${lit(s.litres)}`));
    const line = (a, b) => sum.append(el('span', a), el('span', b));
    for (const l of s.lines) for (const p of l.parts) line(`${l.name}, ${l.fuel.toLowerCase()}, ${lit(p.litres)} at ₦${fmt(p.price)}`, naira(Math.round(p.litres * p.price / 100)));
    line('Should have', naira(s.due)); line('Cash', naira(s.cash)); line('POS', naira(s.pos)); line('Transfer', naira(s.transfer));
    if (s.out) line(`Paid out, ${s.why}`, naira(s.out));
    more.append(el('summary', 'See the details'), sum);
    li.append(what, el('span', gapWords(s.gap), gapClass(s.gap)));
    if (s.note) li.append(el('p', `Note: ${s.note}`, 'quote'));
    li.append(more);
    if (owner && !i) {
      const undo = el('button', 'Undo this closing');
      undo.type = 'button';
      undo.addEventListener('click', async () => {
        if (undo.dataset.sure !== '1') { undo.dataset.sure = '1'; undo.textContent = 'Press again to undo it'; return; }
        try { Object.assign(work, (await call('shifts', 'DELETE', { station: at, id: s.id })).stations); shift(); refill(); }
        catch (err) { undo.textContent = err.message; }
      });
      more.append(undo);
    }
    return li;
  }) : [el('li', 'Closed shifts will be listed here.')]);

  $('today').hidden = $('pump').hidden = !owner;
  if (!owner) return;
  const now = dayOf(Date.now());
  const day = Object.keys(PLACES).map(id => work[id].shifts.filter(s => dayOf(s.t) === now)), total = (list, k) => list.reduce((n, s) => n + s[k], 0);
  const cells = (name, draw) => [el('span', name), ...day.map(list => { const c = el('div'); c.append(list.length ? draw(list) : el('b', 'None yet', 'none')); return c; })];
  $('sums').replaceChildren(el('span'), ...Object.values(PLACES).map(p => el('span', p)),
    ...cells('Sold', l => el('b', lit(total(l, 'litres')))),
    ...cells('Should have', l => el('b', naira(total(l, 'due')))),
    ...cells('Paid out', l => el('b', naira(total(l, 'out')))),
    ...cells('Received', l => el('b', naira(total(l, 'paid')))),
    // shortages and extras are never netted against each other
    ...cells('Shortage', l => { const n = l.reduce((sum, s) => sum + Math.min(s.gap, 0), 0); return el('b', n ? naira(n) : 'None', n ? 'no' : 'yes'); }));
  $('pump-at').textContent = `Pumps at ${place}`;
  $('pumps').replaceChildren(...pumps.map(p => {
    const li = el('li'), what = el('div', `${p.name}, ${p.fuel.toLowerCase()}`), cut = el('button', 'Remove', 'cut');
    what.append(el('small', `Meter at ${p.open.toLocaleString('en-NG', { maximumFractionDigits: 2 })}`));
    cut.type = 'button';
    cut.addEventListener('click', async () => {
      if (cut.dataset.sure !== '1') { cut.dataset.sure = '1'; cut.textContent = 'Press again to remove'; return; }
      try { await call('pumps', 'DELETE', { id: p.id }); await shifts(); } catch (err) { cut.textContent = err.message; }
    });
    li.append(what, cut);
    return li;
  }));
}
for (const box of [...['cash', 'pos', 'transfer', 'out'].map(n => $('closing').elements[n]), $('spend').elements.amount, $('fill').elements.paid, $('alerts').elements.short]) box.addEventListener('input', e => {
  const d = e.target.value.replace(/\D/g, '').slice(0, 9);
  e.target.value = d ? `₦${fmt(Number(d))}` : '';
});
$('closing').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, note = form.querySelector('.tell'), b = form.querySelector('.btn'), f = form.elements;
  const lines = [], money = n => Number(f[n].value.replace(/\D/g, ''));
  for (const row of $('readings').children) {
    const p = work[at].pumps.find(x => x.id === row.dataset.id), box = row.querySelector('[data-r=close]'), marks = [...row.querySelectorAll('[data-r=mark]')];
    if (!box.value.trim() && marks.every(m => !m.value.trim())) continue;
    const all = [...marks, box], bad = all.find((x, i) => { const n = meter(x.value), before = i ? meter(all[i - 1].value) : p.open; return n === null || n < before; });
    if (bad) { bad.focus(); return tell(note, `Check ${p.name}, ${p.fuel.toLowerCase()}. ${bad.value.trim() ? 'This reading is lower than the one before it.' : 'One reading is missing.'}`, true); }
    lines.push({ id: p.id, at: p.at, close: meter(box.value), marks: marks.map(m => meter(m.value)) });
  }
  if (money('out') && !f.why.value.trim()) { f.why.focus(); return tell(note, 'Say what the money was paid out for.', true); }
  if (!lines.length) return tell(note, 'Type the closing meter for at least one pump.', true);
  b.disabled = true;
  try {
    const out = await call('shifts', 'POST', { station: at, lines, cash: money('cash'), pos: money('pos'), transfer: money('transfer'), out: money('out'), why: f.why.value, note: f.note.value });
    Object.assign(work, out.stations);
    form.reset();
    shift();
    refill();
    const s = out.shift;
    tell(note, `Shift closed. ${lit(s.litres)} sold, ${naira(s.due)} expected, ${naira(s.paid)} received${s.out ? `, ${naira(s.out)} paid out` : ''}. ${gapWords(s.gap)}.`, s.gap < 0);
  } catch (err) { if (user) tell(note, err.message, true); }
  b.disabled = false;
});
$('pump').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, note = form.querySelector('.tell'), f = form.elements;
  tell(note, '');
  try {
    await call('pumps', 'POST', { station: at, name: f.name.value, fuel: f.fuel.value, meter: meter(f.meter.value) });
    form.reset();
    await shifts();
    tell(note, 'Pump added.');
  } catch (err) { if (user) tell(note, err.message, true); }
});

const PAINT = { Petrol: ['#f2b233', '#d98a12'], Diesel: ['#c98a4b', '#8f5424'], Kerosene: ['#7cc0ea', '#3f8fc7'] };
const svg = (tag, attrs, ...kids) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
function drum(t) {
  const [bright, deep] = PAINT[t.fuel], id = `t-${t.fuel}`, top = 22, tall = 92;
  const y = n => top + tall * (1 - Math.min(Math.max(n / t.size, 0), 1)), shape = { x: 6, y: top, width: 228, height: tall, rx: 34 };
  return svg('svg', { viewBox: '0 0 240 132', role: 'img', 'aria-label': `${t.fuel} tank, ${Math.max(Math.round(t.level / t.size * 100), 0)}% full` },
    svg('defs', {}, svg('clipPath', { id: `${id}-c` }, svg('rect', shape)),
      svg('linearGradient', { id: `${id}-f`, x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': bright }), svg('stop', { offset: 1, 'stop-color': deep })),
      svg('linearGradient', { id: `${id}-s`, x1: 0, y1: 0, x2: 0, y2: 1 }, svg('stop', { offset: 0, 'stop-color': '#dfe4ec' }), svg('stop', { offset: .5, 'stop-color': '#f6f8fb' }), svg('stop', { offset: 1, 'stop-color': '#c9d0dc' }))),
    svg('rect', { x: 52, y: 4, width: 26, height: 20, rx: 3, fill: '#8b96a8' }), svg('rect', { x: 46, y: 2, width: 38, height: 7, rx: 3, fill: '#5d6a80' }), svg('rect', { x: 176, y: 8, width: 8, height: 16, fill: '#8b96a8' }),
    svg('g', { 'clip-path': `url(#${id}-c)` }, svg('rect', { ...shape, rx: 0, fill: `url(#${id}-s)` }),
      svg('rect', { class: 'fuel', x: 0, y: y(t.level), width: 240, height: top + tall - y(t.level), fill: `url(#${id}-f)` }),
      svg('rect', { x: 0, y: y(t.level), width: 240, height: 2.5, fill: '#fff', opacity: .55 }),
      ...[70, 130, 190].map(x => svg('rect', { x, y: top, width: 1.5, height: tall, fill: '#14203a', opacity: .13 })),
      svg('rect', { x: 0, y: top + 9, width: 240, height: 9, fill: '#fff', opacity: .3 }),
      svg('line', { x1: 0, x2: 240, y1: y(t.low), y2: y(t.low), stroke: '#a30f31', 'stroke-width': 2, 'stroke-dasharray': '7 5' })),
    svg('rect', { ...shape, fill: 'none', stroke: '#5d6a80', 'stroke-width': 3 }),
    svg('path', { d: `M56 ${top + tall}l-7 14h28l-7-14zM170 ${top + tall}l-7 14h28l-7-14z`, fill: '#8b96a8' }));
}
const whole = n => `${n < 0 ? '−' : ''}${fmt(Math.round(Math.abs(n) / 100))} L`;
function lasts(t) {
  if (t.level <= 0) return 'Measure this tank';
  if (!t.perDay) return '';
  const days = t.level / t.perDay;
  return days < 1 ? 'Less than a day left' : `About ${Math.floor(days)} ${days < 2 ? 'day' : 'days'} left`;
}
const movement = m => ({
  start: () => `${m.fuel} tank set up with ${whole(m.litres)}`,
  delivery: () => `${m.fuel} delivery, ${whole(m.litres)}`,
  measure: () => `${m.fuel} measured, ${whole(m.litres)}`,
})[m.type]();

function stock() {
  const owner = user.role === 'owner', { tanks: here, moves } = tanks[at], place = PLACES[at];
  $('tank-at').textContent = `Tanks at ${place}`;
  $('tank-say').textContent = here.length
    ? owner ? 'Closing a shift takes the litres out. The red line is your warning level.' : 'Record each delivery, and measure the tanks when you are asked to.'
    : owner ? 'Set up the first tank below.' : 'The owner has to set up the tanks first.';
  $('drums').replaceChildren(...owner ? here.map(t => {
    const box = el('div', null, 'drum'), left = lasts(t), cut = el('button', 'Remove');
    cut.type = 'button';
    cut.setAttribute('aria-label', `Remove the ${t.fuel.toLowerCase()} tank`);
    cut.addEventListener('click', async () => {
      if (cut.dataset.sure !== '1') { cut.dataset.sure = '1'; cut.textContent = 'Press again to remove'; return; }
      try { Object.assign(tanks, (await call('tanks', 'DELETE', { station: at, fuel: t.fuel })).stations); stock(); } catch (err) { cut.textContent = err.message; }
    });
    box.append(drum(t), el('h3', t.fuel), el('b', whole(t.level)), el('p', `of ${whole(t.size)}`), ...left ? [el('p', left, t.level <= t.low ? 'low' : '')] : [], cut);
    return box;
  }) : []);
  for (const f of ['fill', 'dip']) {
    $(f).hidden = !here.length;
    $(f).elements.fuel.replaceChildren(...here.map(t => choice(t.fuel)));
    tell($(f).querySelector('.tell'), '');
  }
  $('fill-paid').hidden = $('drum').hidden = !owner;
  $('moves-at').textContent = owner ? `Deliveries and measurements at ${place}` : 'What you recorded';
  $('moves').replaceChildren(...moves.length ? moves.map(m => {
    const li = el('li', null, m.void ? 'void' : ''), what = el('div', movement(m));
    what.append(el('small', `${when(m.t)}, by ${m.who}${m.note ? `. ${m.note}` : ''}${m.void ? `. Cancelled by ${m.void.who}` : ''}`));
    li.append(what);
    if (m.type === 'delivery' && m.bill !== m.litres) li.append(el('span', m.litres < m.bill ? `${whole(m.bill - m.litres)} short of the waybill` : `${whole(m.litres - m.bill)} over the waybill`, m.litres < m.bill ? 'gap short' : 'gap over'));
    if (m.gap !== undefined) li.append(el('span', m.gap < 0 ? `${whole(-m.gap)} missing` : m.gap ? `${whole(m.gap)} extra` : 'Exact', m.gap < 0 ? 'gap short' : m.gap ? 'gap over' : 'gap'));
    if (owner && m.type === 'delivery' && !m.void) {
      const cut = el('button', 'Cancel', 'cut');
      cut.type = 'button';
      cut.addEventListener('click', async () => {
        if (cut.dataset.sure !== '1') { cut.dataset.sure = '1'; cut.textContent = 'Press again to cancel'; return; }
        try { Object.assign(tanks, (await call('tanks', 'DELETE', { station: at, month: m.day.slice(0, 7), id: m.id })).stations); stock(); } catch (err) { cut.textContent = err.message; }
      });
      li.append(cut);
    }
    return li;
  }) : [el('li', 'Nothing recorded yet.')]);
  if (!owner) return;
  known();
  $('warnings').replaceChildren(...Object.entries(tanks).flatMap(([id, s]) => s.tanks.filter(t => t.level <= t.low).map(t => {
    const b = el('button', null, 'alert warn');
    b.type = 'button';
    b.append(el('b', `${PLACES[id]} ${t.fuel.toLowerCase()} is running low`), `${whole(t.level)} in the tank. ${lasts(t)}`);
    b.addEventListener('click', () => { station(id); tab('tank'); });
    return b;
  })));
}
// an existing tank only needs its size and warning level changed
function known() {
  const f = $('drum').elements, t = tanks[at].tanks.find(x => x.fuel === f.fuel.value);
  $('drum-now').hidden = f.now.disabled = Boolean(t);
  f.size.value = t ? fmt(t.size / 100) : '';
  f.low.value = t ? fmt(t.low / 100) : '';
}
async function refill() {
  try { Object.assign(tanks, (await call('tanks')).stations); stock(); } catch (err) { console.error(err); }
}
$('drum').elements.fuel.addEventListener('change', known);
const pour = (id, data, done) => $(id).addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, note = form.querySelector('.tell'), b = form.querySelector('.btn'), f = form.elements, fuel = f.fuel.value;
  tell(note, '');
  b.disabled = true;
  try {
    const out = await call('tanks', 'POST', { station: at, fuel, ...data(f) });
    Object.assign(tanks, out.stations);
    form.reset();
    stock();
    f.fuel.value = fuel;
    if (id === 'drum') known();
    tell(note, done);
  } catch (err) { if (user) tell(note, err.message, true); }
  b.disabled = false;
});
pour('fill', f => ({ what: 'delivery', bill: meter(f.bill.value), litres: meter(f.litres.value), note: f.note.value, ...f.paid.value && { paid: Number(f.paid.value.replace(/\D/g, '')) } }), 'Delivery saved.');
pour('dip', f => ({ what: 'measure', litres: meter(f.litres.value), note: f.note.value }), 'Measurement saved.');
pour('drum', f => ({ what: 'tank', size: meter(f.size.value), low: meter(f.low.value), now: meter(f.now.value) }), 'Tank saved.');

const lagosDay = t => new Date(t + 3600000).toISOString().slice(0, 10);
const KINDS = ['Repairs', 'Transport', 'Power', 'Levies and fees', 'Other'];
const monthName = m => new Date(`${m}-01`).toLocaleDateString('en-NG', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const choice = (value, text = value) => { const o = el('option', text); o.value = value; return o; };

function shelf(mine, owner) {
  const today = lagosDay(Date.now()), months = [];
  for (let [y, m] = today.split('-').map(Number); (y > 2026 || m === 12) && months.length < 24; m === 1 ? (y--, m = 12) : m--) months.push(`${y}-${String(m).padStart(2, '0')}`);
  $('book-month').replaceChildren(...months.map(m => choice(m, monthName(m))));
  const f = $('spend').elements;
  f.station.replaceChildren(...mine.map(id => choice(id, PLACES[id])));
  f.kind.replaceChildren(...(owner ? ['Fuel bought', 'Salaries', ...KINDS] : KINDS).map(k => choice(k)));
  f.day.max = f.day.value = today;
  $('leaves').replaceChildren(...[...mine, ...mine.length > 1 ? ['every'] : []].map(id => {
    const b = el('button', PLACES[id] ?? 'All three');
    b.type = 'button'; b.dataset.id = id;
    return b;
  }));
}
async function books(month) {
  tell($('book-told'), '');
  try { book = await call(`books?month=${month}`); sheet(); }
  catch (err) { if (user) tell($('book-told'), err.message, true); }
}
function sheet() {
  const { month } = book, owner = user.role === 'owner', every = leaf === 'every', ids = every ? Object.keys(book.books) : [leaf], today = lagosDay(Date.now());
  const made = ids.map(id => ledger(month, book.books[id]));
  const days = Object.keys(made[0]).filter(d => d <= today), rows = days.map(d => made.map(m => m[d]).reduce(add));
  $('book-title').textContent = `${every ? 'All three stations' : PLACES[leaf]}, ${monthName(month)}`;
  $('book-say').textContent = owner ? 'It fills itself from the shift closings and payments.' : 'Your own closings and payments.';
  $('ledger').closest('.sheet').dataset.at = leaf;
  $('leaves').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.id === leaf));

  const line = (name, row, cls) => {
    const tr = el('tr', null, cls), th = el('th', name);
    th.scope = 'row';
    tr.append(th, ...COLUMNS.map(([k, , kind]) => {
      const v = row[k], text = kind ? (v / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 }) : `${v < 0 ? '−' : ''}${naira(v)}`;
      return el('td', v ? text : '–', v ? v < 0 ? 'minus' : `c-${k}` : 'zero');
    }));
    return tr;
  };
  const head = el('thead'), top = el('tr'), body = el('tbody'), foot = el('tfoot');
  top.append(...['Day', ...COLUMNS.map(c => c[1])].map(t => { const th = el('th', t); th.scope = 'col'; return th; }));
  head.append(top);
  if (every) body.append(...ids.map((id, i) => line(PLACES[id], sum(Object.values(made[i])), 'each')));
  body.append(...days.map((d, i) => line(new Date(d).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }), rows[i], d === today ? 'now' : '')));
  foot.append(line('Total', sum(rows)));
  $('ledger').replaceChildren(head, body, foot);
  const cells = $('ledger').parentElement, now = body.querySelector('.now');
  cells.scrollTop = !every && now ? now.offsetTop : 0;

  const spent = ids.flatMap(id => book.books[id]).filter(e => e.type === 'out').sort((a, b) => b.day.localeCompare(a.day) || b.t - a.t);
  $('spent').replaceChildren(...spent.length ? spent.map(e => {
    const li = el('li', null, e.void ? 'void' : ''), what = el('div', e.note ? `${e.kind}: ${e.note}` : e.kind);
    what.append(el('small', `${PLACES[e.station]}, ${new Date(e.day).toLocaleDateString('en-NG', { day: 'numeric', month: 'short', timeZone: 'UTC' })}, by ${e.who}${e.void ? `. Cancelled by ${e.void.who}` : ''}`));
    li.append(what, el('b', naira(e.amount)));
    if (owner && !e.void) {
      const cut = el('button', 'Cancel', 'cut');
      cut.type = 'button';
      cut.addEventListener('click', async () => {
        if (cut.dataset.sure !== '1') { cut.dataset.sure = '1'; cut.textContent = 'Press again to cancel'; return; }
        try { book = await call('books', 'DELETE', { station: e.station, month, id: e.id }); sheet(); } catch (err) { cut.textContent = err.message; }
      });
      li.append(cut);
    }
    return li;
  }) : [el('li', 'Nothing recorded yet.')]);
}
$('leaves').addEventListener('click', e => {
  if (!e.target.dataset.id || !book) return;
  leaf = e.target.dataset.id;
  if (PLACES[leaf]) $('spend').elements.station.value = leaf;
  sheet();
});
$('book-month').addEventListener('change', e => books(e.target.value));
$('excel').addEventListener('click', () => {
  if (!book) return;
  keep(download(book.month, book.books, book.stock), `${user.role === 'owner' ? 'Stations' : PLACES[user.station]} accounts ${monthName(book.month)}.xlsx`);
});
$('spend').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, note = form.querySelector('.tell'), b = form.querySelector('.btn'), f = form.elements;
  tell(note, '');
  b.disabled = true;
  try {
    book = await call('books', 'POST', { station: f.station.value, day: f.day.value, kind: f.kind.value, amount: Number(f.amount.value.replace(/\D/g, '')), note: f.note.value });
    $('book-month').value = book.month;
    if (leaf !== 'every') leaf = f.station.value;
    f.amount.value = f.note.value = '';
    sheet();
    tell(note, 'Saved.');
  } catch (err) { if (user) tell(note, err.message, true); }
  b.disabled = false;
});

const local = n => n.replace(/^234(\d{3})(\d{3})(\d{4})$/, '0$1 $2 $3');
function phone() {
  if (user.role !== 'owner') return;
  const n = live[at].whatsapp, text = `Hello, this is a test order from the ${PLACES[at]} page.`;
  $('phone-at').textContent = `WhatsApp number for ${PLACES[at]}`;
  $('phone').elements.number.value = n ? local(n) : '';
  $('phone-try').hidden = !n;
  if (n) $('phone-try').href = `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
  tell($('phone').querySelector('.tell'), '');
}
$('phone').addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, f = form.elements, note = form.querySelector('.tell'), b = form.querySelector('.btn'), number = f.number.value.trim();
  b.disabled = true;
  try {
    for (const station of f.all.checked ? Object.keys(PLACES) : [at]) live = (await call('update', 'POST', { station, whatsapp: number })).stations;
    phone();
    tell(note, number ? 'Saved. Orders on the website now go to this number.' : 'Number removed.');
    await team();
  } catch (err) { if (user) tell(note, err.message, true); }
  b.disabled = false;
});

async function alerts(set) {
  const f = $('alerts').elements;
  try { set ??= await call('alerts'); } catch (err) { return tell($('alerts').querySelector('.tell'), err.message, true); }
  f.email.value = set.email; f.short.value = `₦${fmt(set.short)}`; f.missing.value = fmt(set.missing); f.nightly.checked = set.nightly;
  $('alerts-try').hidden = !set.connected || !set.email;
  $('alerts-say').textContent = set.connected
    ? 'You get an email when a shift is short, fuel is missing, a tank runs low or your password changes.'
    : "Email isn't connected yet. You can save your settings now, and they start working once it is.";
}
$('alerts').addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target.elements, note = e.target.querySelector('.tell'), count = x => Number(x.value.replace(/\D/g, ''));
  try { await alerts(await call('alerts', 'POST', { email: f.email.value, short: count(f.short), missing: count(f.missing), nightly: f.nightly.checked })); tell(note, 'Saved.'); }
  catch (err) { if (user) tell(note, err.message, true); }
});
$('alerts-try').addEventListener('click', async e => {
  const note = $('alerts').querySelector('.tell');
  e.target.disabled = true;
  try { await call('alerts', 'PUT', {}); tell(note, "Sent. Check the inbox, and the spam folder if it isn't there."); }
  catch (err) { if (user) tell(note, err.message, true); }
  e.target.disabled = false;
});

const fileName = f => {
  const day = new Date(f.name.slice(0, 10)).toLocaleDateString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
  return f.name.includes('by-hand') ? `${day}, made by you` : f.name.includes('before-restore') ? `${day}, before a restore` : `${day}, nightly`;
};
async function copies(out) {
  try { out ??= await call('backup'); } catch (err) { return tell($('copies-told'), err.message, true); }
  $('copy-now').disabled = !out.connected;
  $('copies-say').textContent = !out.connected ? 'Backups are not connected yet.'
    : 'A copy of all prices, shifts, tanks and accounts is kept every night after closing. Logins are not included.';
  $('files').replaceChildren(...out.files.length ? out.files.map(f => {
    const li = el('li'), what = el('div', fileName(f)), take = el('button', 'Download'), back = el('button', 'Restore', 'cut');
    what.append(el('small', `Saved ${when(f.at)}, ${fmt(Math.max(Math.round(f.size / 1024), 1))} KB`));
    take.type = back.type = 'button';
    take.addEventListener('click', async () => {
      try { keep(new Blob([JSON.stringify(await call(`backup?name=${f.name}`))], { type: 'application/json' }), `Stations backup ${f.name}.json`); }
      catch (err) { tell($('copies-told'), err.message, true); }
    });
    back.addEventListener('click', () => {
      if (li.querySelector('form')) return li.querySelector('form').remove();
      const form = el('form'), label = el('label', 'Everything saved after this copy will be replaced. Type your password to go ahead.'), box = el('input'), go = el('button', 'Restore it', 'btn');
      box.type = 'password'; box.required = true; box.autocomplete = 'current-password';
      label.append(box);
      form.append(label, go);
      form.addEventListener('submit', async e => {
        e.preventDefault();
        go.disabled = true;
        try {
          await call('backup', 'POST', { restore: f.name, password: box.value });
          drafts = {};
          const here = at;
          await open(true);
          station(here);
          tab('safe');
          tell($('copies-told'), 'Restored. A copy of how things were just before is in the list too.');
        } catch (err) { if (user) { go.disabled = false; tell($('copies-told'), err.message, true); } }
      });
      li.append(form);
      box.focus();
    });
    li.append(what, take, back);
    return li;
  }) : [el('li', 'No copies yet. The first one is made tonight.')]);
}
$('copy-now').addEventListener('click', async e => {
  e.target.disabled = true;
  tell($('copies-told'), '');
  try { await copies(await call('backup', 'POST', {})); tell($('copies-told'), 'Backed up.'); }
  catch (err) { if (user) { e.target.disabled = false; tell($('copies-told'), err.message, true); } }
});

function backup(has) {
  $('nudge').hidden = has;
  $('backup-say').textContent = has
    ? 'You have a recovery code. Making a new one cancels it.'
    : "You don't have one yet. If you forget your password, this code is the only way back in.";
}
function reveal(code) {
  $('code').textContent = code;
  $('code').hidden = false;
  backup(true);
  tell($('backup').querySelector('.tell'), "Write it down now and keep it somewhere safe. It won't be shown again.");
}

function twoStep(on) {
  $('two-say').textContent = on
    ? 'It is on. Signing in as the owner needs your password and a code from your phone.'
    : 'It is off. Turn it on and a stolen password is not enough: signing in will also need a code from your phone.';
  $('two-start').hidden = on;
  $('two-finish').hidden = true;
  $('two-stop').hidden = !on;
  const six = $('backup').querySelector('.six');
  six.hidden = !on;
  six.querySelector('input').required = on;
}
async function scan({ secret }) {
  const { default: qrcode } = await import('/vendor/qrcode/qrcode.js');
  const link = `otpauth://totp/${encodeURIComponent(`Mosbolarinde:${user.name}`)}?secret=${secret}&issuer=Mosbolarinde`;
  const code = qrcode(0, 'M');
  code.addData(link);
  code.make();
  const n = code.getModuleCount();
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  $('two-qr').replaceChildren(svg('svg', { viewBox: `-4 -4 ${n + 8} ${n + 8}`, 'shape-rendering': 'crispEdges' }, svg('path', { d })));
  $('two-key').textContent = secret.replace(/.{4}(?=.)/g, '$& ');
  $('two-open').href = link;
  $('two-start').hidden = true;
  $('two-finish').hidden = false;
}

async function open(has = false, two = false) {
  const res = await fetch(`/api/state?t=${Date.now()}`, { cache: 'no-store' }).then(r => r.json());
  if (!res.live) throw new Error('The station records are not answering. Refresh the page in a minute.');
  live = res.stations;
  const owner = user.role === 'owner', mine = owner ? Object.keys(PLACES) : [user.station];
  document.body.classList.toggle('staff', !owner);
  $('where').hidden = mine.length < 2;
  $('where').replaceChildren(...mine.map(id => { const b = el('button', PLACES[id]); b.type = 'button'; b.dataset.id = id; return b; }));
  const first = user.name.split('.')[0];
  $('hello').textContent = `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${first[0].toUpperCase()}${first.slice(1)}`;
  $('me').value = user.name;
  [work, tanks] = (await Promise.all([call('shifts'), call('tanks')])).map(r => r.stations);
  if (owner) { await team(); grid(); backup(has); twoStep(two); copies(); alerts(); }
  for (const t of TABS) $(`tab-${t}`).hidden = !owner && !['work', 'tank', 'book'].includes(t);
  leaf = owner ? 'every' : user.station;
  shelf(mine, owner);
  tab(owner ? 'all' : 'work');
  station(mine[0]);
  show('prices');
}

$('where').addEventListener('click', e => { if (e.target.dataset.id) station(e.target.dataset.id); });
$('out').addEventListener('click', async () => {
  try { await call('session', 'DELETE'); leave(); }
  catch (err) { tell($('told'), `You are still signed in. ${err.message}`, true); }
});
$('forgot').addEventListener('click', () => show('recover'));
$('back').addEventListener('click', () => show('login'));
$('login').elements.name.addEventListener('input', () => askCode(false));
$('nudge').addEventListener('click', () => { tab('safe'); $('backup').querySelector('input').focus(); });
for (const t of TABS) $(`tab-${t}`).addEventListener('click', () => tab(t));
document.querySelector('.tabs').addEventListener('keydown', e => {
  const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key], i = TABS.indexOf(document.activeElement.id.slice(4));
  if (!step || i < 0) return;
  const seen = TABS.filter(t => !$(`tab-${t}`).hidden), next = seen[(seen.indexOf(TABS[i]) + step + seen.length) % seen.length];
  tab(next);
  $(`tab-${next}`).focus();
});
addEventListener('beforeunload', e => { if (Object.values(drafts).some(d => Object.values(d).some(x => Object.keys(x).length))) e.preventDefault(); });

const submit = (id, path, method, done, more) => $(id).addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, note = form.querySelector('.tell'), b = form.querySelector('.btn');
  b.disabled = true;
  tell(note, '');
  try {
    const out = await call(path, method, { ...Object.fromEntries(new FormData(form)), ...more });
    if (out.code !== true) form.reset();
    await done(out, note);
  } catch (err) { tell(note, err.message, true); }
  b.disabled = false;
});
// a fresh session read also says whether a recovery code exists
const enter = async out => {
  user = out.user;
  const now = await call('session');
  await open(now.backup, now.twoStep);
};
submit('login', 'session', 'POST', async (out, note) => {
  if (!out.code) { askCode(false); return enter(out); }
  askCode(true);
  $('login').elements.code.focus();
  tell(note, 'Now type the code from your phone.');
});
submit('two-start', 'session', 'PUT', scan, { want: 'start' });
submit('two-finish', 'session', 'PUT', () => { twoStep(true); hideKey(); tell($('two-told'), 'Two-step sign-in is on. Other devices have been signed out.'); }, { want: 'finish' });
submit('two-stop', 'session', 'PUT', () => { twoStep(false); tell($('two-told'), 'Two-step sign-in is off.'); }, { want: 'stop' });
submit('setup', 'setup', 'POST', enter);
submit('recover', 'password', 'PUT', async out => { await enter(out); tab('safe'); reveal(out.code); });
submit('add', 'staff', 'POST', (out, note) => { crew(out.staff); tell(note, 'Added. Give them their name and password yourself.'); });
submit('change', 'password', 'POST', (out, note) => { $('me').value = user.name; tell(note, 'Password changed. Other devices have been signed out.'); });
submit('backup', 'password', 'PATCH', out => reveal(out.code));

paint('blue');
document.body.classList.add('door');
try {
  const out = await call('session');
  user = out.user;
  if (user) await open(out.backup, out.twoStep); else show(out.setup ? 'setup' : 'login');
} catch (err) { show('wait'); $('wait').textContent = err.message; }
