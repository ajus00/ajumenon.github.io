// Bookings, the budget, shared costs and the people on the trip.
import { html, useState, Icon, Sheet, Chip, money, roughly, convert, currencies, plural, toast } from '../ui.js?v=9d40cc79';
import { get, useStore, findTrip, guideOf, updateTrip } from '../store.js?v=9d40cc79';
import { newId, isFood } from '../plan.js?v=9d40cc79';
import { fmtDate, addDays, today, daysBetween, clockText, parseClock, pad } from '../dates.js?v=9d40cc79';
import { schedule, dayColor } from './plan.js?v=9d40cc79';
import { patchItem } from '../tripops.js?v=9d40cc79';
import { openSheet, closeSheet, useTyped } from '../nav.js?v=9d40cc79';

const hhmm = (m) => (m == null ? '' : `${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
const num = (v) => { const x = parseFloat(String(v).replace(',', '.')); return Number.isFinite(x) ? x : null; };
const curOf = (trip) => { const G = guideOf(trip); return G ? G.cur : get().prefs.cur; };

/* ---------- Bookings ---------- */

export const BOOKING_KINDS = { flight: ['Flight', 'plane'], stay: ['Place to stay', 'bed'], train: ['Train or bus', 'train'], car: ['Car', 'car'], ticket: ['Ticket or table', 'ticket'], other: ['Something else', 'note'] };

/** When to book a stop by: popular places a month ahead, the rest a week ahead. */
function bookBy(p, date) {
  if (!date) return null;
  const by = addDays(date, p.book === 2 ? -30 : -7);
  return by <= today() ? 'now' : by;
}

/** A plain web search, so the traveller lands on the place's own site rather than on a reseller we picked. */
const ticketSearch = (p, G) => `https://www.google.com/search?q=${encodeURIComponent(`${p.name} ${G ? G.name : ''} ${isFood(p) ? 'reservation' : 'official tickets'}`)}`;

export function bookingTitle(b) { return b.title || BOOKING_KINDS[b.kind][0]; }

export function Bookings({ trip, G }) {
  const days = schedule(trip, G);
  const wish = days.flatMap((d) => d.rows.filter((r) => r.p.book && !r.item.booked && !r.item.done).map((r) => ({ ...r, d, by: bookBy(r.p, d.date) }))).sort((a, b) => b.p.book - a.p.book || (a.by === 'now' ? '0' : a.by || '9').localeCompare(b.by === 'now' ? '0' : b.by || '9') || a.d.i - b.d.i);
  const done = days.flatMap((d) => d.rows.filter((r) => r.item.booked).map((r) => ({ ...r, d })));
  const list = [...(trip.bookings || [])].sort((a, b) => (a.date || '9').localeCompare(b.date || '9') || (a.time || 0) - (b.time || 0));
  const first = wish.filter((r) => r.p.book === 2);
  const second = wish.filter((r) => r.p.book === 1);
  const row = (r) => html`<div class="ledger" key=${r.item.id}><span class="bub day-no" style=${`--day:${dayColor(r.d.i)}`} title=${`Day ${r.d.i + 1}`}><b>${r.d.i + 1}</b></span>
    <button type="button" class="as-plain" onClick=${() => openSheet('stop', { trip: trip.id, item: r.item.id })}><b>${r.p.name}</b><small>${r.d.date ? `${fmtDate(r.d.date)}, ` : `Day ${r.d.i + 1}, `}around ${clockText(r.at)}</small></button>
    <button type="button" class="btn small soft" style="grid-column:3/-1" onClick=${() => patchItem(trip.id, r.item.id, { booked: true }, `${r.p.name} is booked`)}>Mark booked</button>
    <p class="under">${r.by === 'now' ? html`<span class="due">Book now</span>` : r.by ? `Book by ${fmtDate(r.by, { day: 'numeric', month: 'short' })}` : 'Book early'}<a href=${ticketSearch(r.p, G)} target="_blank" rel="noopener">Find tickets</a></p></div>`;
  return html`<div class="split-head"><div><h2>Bookings</h2><p>Flights, beds and tickets in one place, with the ones that sell out first.</p></div><button type="button" class="btn" onClick=${() => openSheet('booking', { trip: trip.id })}><${Icon} name="plus" size=${18} />Add a booking</button></div>
    <div class="two-col"><section class="card"><h3>Reserve ahead</h3>
        ${first.length ? html`<p class="muted small" style="margin:4px 0 8px">These sell out or need a time slot.</p>${first.map(row)}` : null}
        ${second.length ? html`<p class="muted small" style="margin:${first.length ? '20px' : '4px'} 0 8px">Booking helps in busy months.</p>${second.slice(0, 12).map(row)}` : null}
        ${!wish.length ? html`<p class="muted" style="margin-top:8px">${done.length ? 'Everything in your plan that needs a booking is booked.' : 'Nothing in this plan needs a booking.'}</p>` : null}
        ${done.length ? html`<details style="margin-top:18px"><summary>Booked (${done.length})</summary><div>${done.map((r) => html`<div class="mini-line" key=${r.item.id}><${Icon} name="check" size=${18} /><span class="grow">${r.p.name}<small>${r.item.fix != null ? `${clockText(r.item.fix)}, ` : ''}day ${r.d.i + 1}</small></span><button type="button" class="link" onClick=${() => patchItem(trip.id, r.item.id, { booked: null })}>Undo</button></div>`)}</div></details>` : null}</section>
      <section class="card"><h3>Your bookings</h3>
        ${list.length ? html`<div class="list-rows" style="margin-top:6px">${list.map((b) => html`<div class="ledger" key=${b.id}><span class="bub"><${Icon} name=${(BOOKING_KINDS[b.kind] || BOOKING_KINDS.other)[1]} /></span>
          <button type="button" class="as-plain" onClick=${() => openSheet('booking', { trip: trip.id, id: b.id })}><b>${bookingTitle(b)}</b><small>${[b.date ? fmtDate(b.date) : null, b.time != null ? clockText(b.time) : null, b.until ? `until ${fmtDate(b.until)}` : null, b.code ? `code ${b.code}` : null].filter(Boolean).join(', ') || 'No date yet'}</small></button>
          <span class="num">${b.cost ? money(b.cost, b.cur) : ''}</span>${b.code ? html`<button type="button" class="round" aria-label=${`Copy code ${b.code}`} onClick=${() => copy(b.code)}><${Icon} name="copy" size=${18} /></button>` : html`<span></span>`}</div>`)}</div>`
          : html`<p class="muted" style="margin:8px 0 16px">Add your flights and hotel, and they show up on the right day of your plan.</p><div class="chips">${[['flight', 'Add a flight'], ['stay', 'Add a hotel']].map(([k, t]) => html`<button type="button" class="chip" key=${k} onClick=${() => openSheet('booking', { trip: trip.id, kind: k })}><${Icon} name=${BOOKING_KINDS[k][1]} size=${17} />${t}</button>`)}</div>`}</section></div>`;
}

export async function copy(text, say = 'Copied') {
  try { await navigator.clipboard.writeText(text); toast(say); } catch { toast('This browser blocked copying.'); }
}

export function BookingSheet({ trip: tripId, id = null, kind = 'flight' }) {
  const trip = findTrip(tripId);
  const cur = curOf(trip);
  const { prefs, rates } = useStore();
  const old = id && trip.bookings.find((b) => b.id === id);
  const [f, setF] = useTyped('booking', () => ({ kind, title: '', date: trip.start || '', time: '', until: '', code: '', cost: '', cur: prefs.cur, link: '', note: '', ...(old ? { ...old, time: hhmm(old.time), cost: old.cost == null ? '' : String(old.cost), until: old.until || '', date: old.date || '' } : {}) }));
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = () => {
    const b = { id: id || newId('b'), kind: f.kind, title: f.title.trim(), date: f.date || null, time: parseClock(f.time), until: f.until || null, code: f.code.trim(), cost: num(f.cost), cur: f.cur, link: f.link.trim(), note: f.note.trim() };
    updateTrip(tripId, (t) => { t.bookings = id ? t.bookings.map((x) => (x.id === id ? b : x)) : [...(t.bookings || []), b]; }, { say: id ? 'Booking updated' : `Added ${bookingTitle(b)}` });
    closeSheet();
  };
  const hint = { flight: 'TP 1363 to Lisbon', stay: 'Hotel name', train: 'Train to Porto', car: 'Rental company', ticket: 'Colosseum, 10:00', other: 'What is it?' }[f.kind];
  const safe = /^https?:\/\//i.test(f.link) ? f.link : '';
  return html`<${Sheet} title=${id ? 'Booking' : 'Add a booking'} onClose=${closeSheet} foot=${html`${id ? html`<button type="button" class="btn soft" onClick=${() => { updateTrip(tripId, (t) => { t.bookings = t.bookings.filter((x) => x.id !== id); }, { say: 'Removed the booking' }); closeSheet(); }}><${Icon} name="trash" size=${18} />Remove</button>` : null}<button type="button" class="btn" onClick=${save}>Save</button>`}>
    <div class="stack" style="gap:20px"><div class="chips">${Object.entries(BOOKING_KINDS).map(([k, [name, icon]]) => html`<${Chip} key=${k} icon=${icon} on=${f.kind === k} onClick=${() => setF({ ...f, kind: k })}>${name}<//>`)}</div>
    <div class="form"><label class="full"><span>Name</span><input value=${f.title} placeholder=${hint} onInput=${set('title')} /></label>
      <label><span>${f.kind === 'stay' ? 'Check in' : 'Date'}</span><input type="date" value=${f.date} onInput=${set('date')} /></label>
      ${f.kind === 'stay' || f.kind === 'car' ? html`<label><span>${f.kind === 'stay' ? 'Check out' : 'Return'}</span><input type="date" min=${f.date} value=${f.until} onInput=${set('until')} /></label>` : null}
      <label><span>${f.kind === 'flight' || f.kind === 'train' ? 'Leaves at' : 'Time'}</span><input type="time" value=${f.time} onInput=${set('time')} /></label>
      <label><span>Confirmation code</span><input value=${f.code} autocapitalize="characters" autocomplete="off" onInput=${set('code')} /></label>
      <label><span>Total price</span><input type="number" min="0" step="any" inputmode="decimal" value=${f.cost} onInput=${set('cost')} /></label>
      <label><span>Currency</span><select value=${f.cur} onChange=${set('cur')}>${[...new Set([prefs.cur, cur, ...currencies(rates)])].map((c) => html`<option value=${c}>${c}</option>`)}</select></label>
      <label class="full"><span>Link</span><input inputmode="url" value=${f.link} placeholder="https://" onInput=${set('link')} />${safe ? html`<a href=${safe} target="_blank" rel="noopener">Open link</a>` : null}</label>
      <label class="full"><span>Note</span><textarea rows="2" style="min-height:76px" value=${f.note} onInput=${set('note')}></textarea></label></div></div><//>`;
}

/* ---------- Budget ---------- */

export const CATS = { stay: ['Stay', 'bed'], food: ['Food', 'fork'], move: ['Getting around', 'train'], fun: ['Tickets and activities', 'ticket'], shop: ['Shopping', 'bag'], other: ['Other', 'more'] };

/** Who pays whom, with as few payments as possible. Amounts are in one currency. */
export function settle(people, expenses, inCur) {
  const net = Object.fromEntries(people.map((p) => [p, 0]));
  for (const e of expenses) {
    const v = inCur(e);
    const share = (e.for && e.for.length ? e.for : people).filter((p) => p in net);
    if (v == null || !share.length || !(e.by in net)) continue;
    net[e.by] += v;
    share.forEach((p) => { net[p] -= v / share.length; });
  }
  const plus = Object.entries(net).filter(([, v]) => v > 0.01).sort((a, b) => b[1] - a[1]).map((x) => [...x]);
  const minus = Object.entries(net).filter(([, v]) => v < -0.01).sort((a, b) => a[1] - b[1]).map(([p, v]) => [p, -v]);
  const out = [];
  while (plus.length && minus.length) {
    const v = Math.min(plus[0][1], minus[0][1]);
    out.push({ from: minus[0][0], to: plus[0][0], v });
    plus[0][1] -= v;
    minus[0][1] -= v;
    if (plus[0][1] < 0.01) plus.shift();
    if (minus[0][1] < 0.01) minus.shift();
  }
  return { net, pay: out };
}

export function Budget({ trip, G }) {
  const { prefs, rates } = useStore();
  const home = prefs.cur;
  const to = (v, cur) => (v == null ? 0 : convert(v, cur, home, rates) || 0);
  const say = (v) => money(v, home, { beside: G && G.cur });
  const n = trip.people.length;
  const nDays = trip.days.length;
  const level = { low: 0, mid: 1, high: 2 }[trip.budget] ?? 1;
  const perDay = G && G.day ? to(G.day[level], G.cur) : null;
  const guess = perDay == null ? null : roughly(perDay * nDays * n);
  const inPlan = G ? schedule(trip, G).reduce((sum, d) => sum + d.rows.reduce((m, r) => m + (r.item.cost != null ? r.item.cost : r.p.cost || 0), 0), 0) : 0;
  const spent = (trip.expenses || []).map((e) => ({ ...e, home: to(e.amount, e.cur) }));
  const booked = (trip.bookings || []).filter((b) => b.cost).map((b) => ({ ...b, home: to(b.cost, b.cur) }));
  const sum = spent.reduce((a, e) => a + e.home, 0);
  const sumBooked = booked.reduce((a, b) => a + b.home, 0);
  const [edit, setEdit] = useState(false);
  const limit = trip.limit && trip.limit.v ? to(trip.limit.v, trip.limit.cur) : null;
  const goal = limit || guess;
  // The rough total leaves flights out, so they only count against a budget the traveller set.
  const flights = limit || !guess ? 0 : booked.filter((b) => b.kind === 'flight').reduce((a, b) => a + b.home, 0);
  const total = sum + sumBooked - flights;
  const cats = Object.entries(CATS).map(([k, [name]]) => [k, name, spent.filter((e) => e.cat === k).reduce((a, e) => a + e.home, 0) + (k === 'stay' ? booked.filter((b) => b.kind === 'stay') : k === 'move' ? booked.filter((b) => ['flight', 'train', 'car'].includes(b.kind)) : k === 'fun' ? booked.filter((b) => b.kind === 'ticket') : k === 'other' ? booked.filter((b) => b.kind === 'other') : []).reduce((a, b) => a + b.home, 0)]).filter(([, , v]) => v > 0).sort((a, b) => b[2] - a[2]);
  const top = Math.max(1, ...cats.map((c) => c[2]));
  const { pay } = settle(trip.people, trip.expenses || [], (e) => to(e.amount, e.cur));
  const setLimit = (e) => { const v = num(e.target.value); updateTrip(trip.id, (t) => { t.limit = v ? { v, cur: home } : null; }); setEdit(false); };
  return html`<div class="split-head"><div><h2>Budget</h2><p>An honest guess before you go, and a shared tab once you are there.</p></div><button type="button" class="btn" onClick=${() => openSheet('expense', { trip: trip.id })}><${Icon} name="plus" size=${18} />Add a cost</button></div>
    <div class="two-col">
      <section class="card stack"><div class="stat"><b>${goal ? say(goal) : say(total)}</b><span>${limit ? 'Your budget for the whole trip' : guess ? `Rough total for ${plural(n, 'person', 'people')} and ${plural(nDays, 'day')}, without flights` : 'Spent so far'}</span></div>
        ${goal ? html`<div><div class="progress" role="img" aria-label=${`${Math.round((total / goal) * 100)} percent used`}><i style=${`width:${Math.min(100, (total / goal) * 100)}%${total > goal ? ';background:var(--bad)' : ''}`}></i></div><p class="small" style="margin-top:8px">${total ? `${say(total)} used, ${total > goal ? html`<b style="color:var(--bad)">${say(total - goal)} over</b>` : `${say(goal - total)} left`}` : 'Nothing spent yet'}${flights ? `. Flights add ${say(flights)}.` : ''}</p></div>` : null}
        ${guess ? html`<dl class="pairs"><div><dt>Per person, per day</dt><dd>${say(roughly(perDay))} <span class="muted">${['careful', 'comfortable', 'treat yourself'][level]}, with a bed, food, transport and tickets</span></dd></div>
          ${inPlan > 0 ? html`<div><dt>Stops in your plan</dt><dd>${money(inPlan, G.cur)}${G.cur === home ? '' : ` (${say(roughly(to(inPlan, G.cur)))})`} <span class="muted">per person for tickets and set meals</span></dd></div>` : null}</dl>` : null}
        ${edit ? html`<label><span>Budget for the whole trip, ${home}</span><input type="number" min="0" inputmode="decimal" autofocus value=${limit ? Math.round(limit) : ''} onBlur=${setLimit} onKeyDown=${(e) => e.key === 'Enter' && setLimit(e)} /></label>` : html`<p><button type="button" class="link" onClick=${() => setEdit(true)}><${Icon} name="edit" size=${17} />${limit ? 'Change my budget' : 'Set my own budget'}</button></p>`}</section>
      <section class="card stack"><h3>Where it goes</h3>${cats.length ? html`<div class="bars">${cats.map(([k, name, v]) => html`<div class="bar on" key=${k}><span>${name}</span><i style=${`--v:${(v / top) * 100}%`}></i><b>${say(v)}</b></div>`)}</div>` : html`<p class="muted">Costs you add, and bookings with a price, show up here.</p>`}
        ${n > 1 ? html`<h3 style="margin-top:12px">Settling up</h3>${pay.length ? html`<ul class="ticks">${pay.map((p) => html`<li key=${p.from + p.to}><${Icon} name="right" size=${20} /><span><b>${p.from}</b> pays <b>${p.to}</b> ${money(p.v, home, { exact: true, beside: G && G.cur })}</span></li>`)}</ul>` : html`<p class="muted">${spent.length ? 'Everyone is even.' : 'Note who paid, and this works out who owes what.'}</p>`}` : null}</section></div>
    <section class="card" style="margin-top:clamp(20px,3vw,36px)"><h3>Costs</h3>${spent.length ? html`<div class="list-rows" style="margin-top:6px">${[...spent].sort((a, b) => (b.date || '').localeCompare(a.date || '') || b.id.localeCompare(a.id)).map((e) => html`<div class="ledger" key=${e.id}><span class="bub"><${Icon} name=${(CATS[e.cat] || CATS.other)[1]} /></span>
      <button type="button" class="as-plain" onClick=${() => openSheet('expense', { trip: trip.id, id: e.id })}><b>${e.what || (CATS[e.cat] || CATS.other)[0]}</b><small>${[e.date ? fmtDate(e.date) : null, n > 1 ? `${e.by} paid${e.for && e.for.length && e.for.length < n ? ` for ${e.for.join(', ')}` : ''}` : null].filter(Boolean).join(', ')}</small></button>
      <span class="num" style="text-align:right"><b>${money(e.amount, e.cur, { exact: true, beside: e.cur === home ? G && G.cur : home })}</b>${e.cur === home ? '' : html`<small>${money(e.home, home, { beside: e.cur })}</small>`}</span><button type="button" class="round" aria-label=${`Remove ${e.what || 'this cost'}`} onClick=${() => updateTrip(trip.id, (t) => { t.expenses = t.expenses.filter((x) => x.id !== e.id); }, { say: 'Removed the cost' })}><${Icon} name="x" size=${18} /></button></div>`)}</div>`
      : html`<p class="muted" style="margin-top:8px">No costs yet. ${n > 1 ? 'Add the first dinner and choose who paid.' : 'Add the first one when you pay for something.'}</p>`}</section>`;
}

export function ExpenseSheet({ trip: tripId, id = null }) {
  const trip = findTrip(tripId);
  const { prefs, rates } = useStore();
  const cur = curOf(trip);
  const old = id && trip.expenses.find((e) => e.id === id);
  const day = trip.start ? daysBetween(trip.start, today()) : -1;
  const [f, setF] = useTyped('cost', () => (old ? { ...old, amount: String(old.amount) } : { what: '', amount: '', cur, cat: 'food', by: trip.people[0], for: [...trip.people], date: day >= 0 && day < trip.days.length ? today() : trip.start || today() }));
  const [error, setError] = useState('');
  const v = num(f.amount);
  const save = (e) => {
    e.preventDefault();
    if (!v || v <= 0) { setError('Enter an amount above zero.'); return; }
    if (!f.for.length) { setError('Choose at least one person to split with.'); return; }
    const x = { ...f, id: id || newId('e'), amount: v, what: f.what.trim() };
    updateTrip(tripId, (t) => { t.expenses = id ? t.expenses.map((y) => (y.id === id ? x : y)) : [...(t.expenses || []), x]; }, { say: id ? 'Cost updated' : `Added ${money(v, f.cur, { exact: true })}` });
    closeSheet();
  };
  const flip = (p) => setF({ ...f, for: f.for.includes(p) ? f.for.filter((x) => x !== p) : [...f.for, p] });
  return html`<${Sheet} title=${id ? 'Edit cost' : 'Add a cost'} onClose=${closeSheet} foot=${html`<button type="submit" form="expense" class="btn">Save</button>`}>
    <form id="expense" class="form" onSubmit=${save}>
      <label><span>Amount</span><input autofocus type="number" min="0" step="any" inputmode="decimal" value=${f.amount} onInput=${(e) => { setF({ ...f, amount: e.target.value }); setError(''); }} />${v && f.cur !== prefs.cur ? html`<span class="hint">about ${money(convert(v, f.cur, prefs.cur, rates), prefs.cur, { beside: f.cur })}</span>` : null}</label>
      <label><span>Currency</span><select value=${f.cur} onChange=${(e) => setF({ ...f, cur: e.target.value })}>${[...new Set([cur, prefs.cur, ...currencies(rates)])].map((c) => html`<option value=${c}>${c}</option>`)}</select></label>
      ${error ? html`<p class="err-line full" role="alert">${error}</p>` : null}
      <label class="full"><span>What for</span><input value=${f.what} placeholder="Dinner at the market" onInput=${(e) => setF({ ...f, what: e.target.value })} /></label>
      <div class="label full"><span>Kind</span><div class="chips">${Object.entries(CATS).map(([k, [name, icon]]) => html`<${Chip} key=${k} icon=${icon} on=${f.cat === k} onClick=${() => setF({ ...f, cat: k })}>${name}<//>`)}</div></div>
      <label><span>Date</span><input type="date" value=${f.date} onInput=${(e) => setF({ ...f, date: e.target.value })} /></label>
      ${trip.people.length > 1 ? html`<label><span>Paid by</span><select value=${f.by} onChange=${(e) => setF({ ...f, by: e.target.value })}>${trip.people.map((p) => html`<option value=${p}>${p}</option>`)}</select></label>
        <div class="label full"><span>Split between</span><div class="chips">${trip.people.map((p) => html`<${Chip} key=${p} on=${f.for.includes(p)} onClick=${() => flip(p)}>${p}<//>`)}</div>${v && f.for.length > 1 ? html`<span class="hint">${money(v / f.for.length, f.cur, { exact: true })} each</span>` : null}</div>` : null}
    </form><//>`;
}

/* ---------- People ---------- */

export function PeopleSheet({ trip: tripId }) {
  const trip = findTrip(tripId);
  const [list, setList] = useTyped('people', () => trip.people.map((name) => ({ was: name, name })));
  const [error, setError] = useState('');
  const save = () => {
    const names = list.map((p) => p.name.trim()).filter(Boolean);
    if (!names.length) { setError('Keep at least one person.'); return; }
    if (new Set(names).size < names.length) { setError('Give everyone a different name.'); return; }
    const to = Object.fromEntries(list.filter((p) => p.was && p.name.trim()).map((p) => [p.was, p.name.trim()]));
    updateTrip(tripId, (t) => {
      t.people = names;
      (t.expenses || []).forEach((e) => { e.by = to[e.by] || e.by; e.for = (e.for || []).map((x) => to[x] || x); });
    }, { say: 'Travellers updated' });
    closeSheet();
  };
  return html`<${Sheet} title="Who’s coming" onClose=${closeSheet} foot=${html`<button type="button" class="btn" onClick=${save}>Save</button>`}>
    <p class="muted" style="margin-bottom:14px">Names are used for splitting costs.</p>
    <div class="stack" style="gap:10px">${list.map((p, i) => html`<div class="row-flex" style="flex-wrap:nowrap" key=${i}><input aria-label=${`Traveller ${i + 1}`} value=${p.name} onInput=${(e) => { setList(list.map((x, k) => (k === i ? { ...x, name: e.target.value } : x))); setError(''); }} />${list.length > 1 ? html`<button type="button" class="round" aria-label=${`Remove ${p.name || 'traveller'}`} onClick=${() => setList(list.filter((_, k) => k !== i))}><${Icon} name="x" /></button>` : null}</div>`)}</div>
    ${error ? html`<p class="err-line" role="alert" style="margin-top:10px">${error}</p>` : null}
    <p style="margin-top:14px"><button type="button" class="btn soft" onClick=${() => setList([...list, { was: null, name: `Friend ${list.length}` }])}><${Icon} name="plus" size=${18} />Add someone</button></p><//>`;
}
