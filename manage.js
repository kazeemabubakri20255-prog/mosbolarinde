import { COLUMNS, STATIONS, add, download, ledger, sum } from './ledger.js';

const PLACES = STATIONS;
const FUELS = ['Petrol', 'Diesel', 'Kerosene'];
const WORDS = { yes: 'Available', low: 'Low', no: 'Finished' };
const TABS = ['all', 'work', 'book', 'past', 'team', 'safe'];
const DOORS = ['wait', 'login', 'recover', 'setup', 'prices'];

const $ = id => document.getElementById(id);
const fmt = n => n.toLocaleString('en-NG');
const digits = s => Number(s.replace(/\D/g, '').slice(0, 5));
const when = t => new Date(t).toLocaleString('en-NG', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Africa/Lagos' });
const hour = Number(new Date().toLocaleString('en-GB', { hour: 'numeric', hour12: false, timeZone: 'Africa/Lagos' }));
const light = hour >= 7 && hour < 18 ? 'day' : 'dusk';

const blank = () => ({ prices: {}, stock: {}, costs: {} });
let user = null, live = {}, costs = {}, work = {}, book = null, leaf = 'every', at = 'ibadan', drafts = {}, sure = false;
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
  for (const l of ['blue', 'green']) {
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
  user = null; live = {}; costs = {}; work = {}; book = null; drafts = {};
  for (const x of ['fuels', 'grid', 'staff', 'log', 'readings', 'shifts', 'sums', 'pumps', 'ledger', 'spent']) $(x).replaceChildren();
  document.querySelectorAll('form').forEach(f => f.reset());
  hideCode();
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
function hideCode() { $('code').textContent = ''; $('code').hidden = true; }

function station(id) {
  at = id;
  sure = false;
  paint(id === 'sagamu' ? 'green' : 'blue');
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
  if (work[id]) shift();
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
const said = l => l.what === 'price'
  ? l.to === null ? `price removed, was ₦${fmt(l.from)}` : `${l.from ? `₦${fmt(l.from)} to ` : ''}₦${fmt(l.to)}`
  : l.to ? WORDS[l.to].toLowerCase() : 'status removed';
async function team() {
  const out = await call('staff');
  costs = out.costs;
  crew(out.staff);
  $('log').replaceChildren(...out.log.length ? out.log.map(l => {
    const li = el('li'), what = el('div', `${PLACES[l.station]} ${l.fuel.toLowerCase()}: ${said(l)}`);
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
        try { Object.assign(work, (await call('shifts', 'DELETE', { station: at, id: s.id })).stations); shift(); }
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
for (const box of [...['cash', 'pos', 'transfer', 'out'].map(n => $('closing').elements[n]), $('spend').elements.amount]) box.addEventListener('input', e => {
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
  const a = el('a'), who = user.role === 'owner' ? 'Stations' : PLACES[user.station];
  a.href = URL.createObjectURL(download(book.month, book.books));
  a.download = `${who} accounts ${monthName(book.month)}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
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

async function open(has = false) {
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
  work = (await call('shifts')).stations;
  if (owner) { await team(); grid(); backup(has); }
  for (const t of TABS) $(`tab-${t}`).hidden = !owner && !['work', 'book'].includes(t);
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

const submit = (id, path, method, done) => $(id).addEventListener('submit', async e => {
  e.preventDefault();
  const form = e.target, note = form.querySelector('.tell'), b = form.querySelector('.btn');
  b.disabled = true;
  tell(note, '');
  try {
    const out = await call(path, method, Object.fromEntries(new FormData(form)));
    form.reset();
    await done(out, note);
  } catch (err) { tell(note, err.message, true); }
  b.disabled = false;
});
// a fresh session read also says whether a recovery code exists
const enter = async out => { user = out.user; await open((await call('session')).backup); };
submit('login', 'session', 'POST', enter);
submit('setup', 'setup', 'POST', enter);
submit('recover', 'password', 'PUT', async out => { await enter(out); tab('safe'); reveal(out.code); });
submit('add', 'staff', 'POST', (out, note) => { crew(out.staff); tell(note, 'Added. Give them their name and password yourself.'); });
submit('change', 'password', 'POST', (out, note) => { $('me').value = user.name; tell(note, 'Password changed. Other devices have been signed out.'); });
submit('backup', 'recovery', 'POST', out => reveal(out.code));

paint('blue');
document.body.classList.add('door');
try {
  const out = await call('session');
  user = out.user;
  if (user) await open(out.backup); else show(out.setup ? 'setup' : 'login');
} catch (err) { show('wait'); $('wait').textContent = err.message; }
