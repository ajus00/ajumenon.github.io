// Getting ready: what to do before leaving, a packing list made for this trip, notes, and the facts you need on the ground.
import { html, useEffect, useRef, Icon, plural, signed } from '../ui.js?v=9d40cc79';
import { useStore, updateTrip } from '../store.js?v=9d40cc79';
import { newId } from '../plan.js?v=9d40cc79';
import { addDays, today, fmtDate, monthOf, MONTHS } from '../dates.js?v=9d40cc79';
import { Converter, LocalTime, Phrases, timeGap } from '../parts.js?v=9d40cc79';
import { openSheet, useTyped } from '../nav.js?v=9d40cc79';

/* ---------- Before you go ---------- */

const ENTRY = /\b(visa|e-visa|ETIAS|ETA|ESTA|eVisitor|arrival card|border system|levy)\b/i;
const ASK_HEALTH = new Set(['bangkok', 'bali', 'kerala', 'marrakech', 'capetown', 'cusco', 'rio', 'mexicocity']);
const HIRE_CAR = new Set(['car', 'slowcar', 'roadtrip']);

/** Each task: [id, days before leaving, title, hint, done on its own?] */
function tasksFor(trip, G) {
  const inPlan = trip.days.flatMap((d) => d.items);
  const has = (k) => (trip.bookings || []).some((b) => b.kind === k);
  const rush = G ? inPlan.filter((i) => i.p && G.byId[i.p] && G.byId[i.p].book === 2) : [];
  const open = rush.filter((i) => !i.booked).map((i) => G.byId[i.p].name);
  const rules = G ? [...(G.now || []), ...(G.tips || [])].filter((x) => ENTRY.test(x)) : [];
  return [
    ['passport', 90, 'Check your passport', 'Many countries want it valid for six months after you arrive.'],
    ['flights', 75, 'Book your flights', 'Add them under Bookings and they show on the right day.', has('flight')],
    ['entry', 60, 'Check the entry rules for your passport', rules.length ? rules.join(' ') : 'Some travellers need a visa or an online permit.'],
    ['stay', 60, 'Book a place to stay', G && G.stay && G.stay.length ? `Good areas: ${G.stay.slice(0, 3).map((s) => s[0]).join(', ')}.` : '', has('stay')],
    ['insurance', 45, 'Get travel insurance', 'It is most useful when it starts on the day you book.'],
    !G || G.own || ASK_HEALTH.has(G.id) ? ['health', 42, 'Ask about vaccines and medicines', 'A travel clinic knows what is advised for your route.'] : null,
    G && HIRE_CAR.has(G.move) ? ['car', 30, 'Reserve a car and check your licence', 'Some rental desks ask for an international driving permit.', has('car')] : null,
    rush.length ? ['tickets', 30, 'Reserve what sells out', open.length ? `${open.slice(0, 4).join(', ')}${open.length > 4 ? ` and ${open.length - 4} more` : ''}.` : 'All booked.', !open.length] : null,
    ['money', 10, 'Sort out cards and a little cash', G && G.cur ? `You will pay in ${G.cur}. A card without foreign fees saves the most.` : 'A card without foreign fees saves the most.'],
    ['phone', 5, 'Set up mobile data', 'An eSIM or roaming pack is easiest to arrange at home.'],
    ['copy', 2, 'Save an offline copy of this plan', 'Maps, tips and codes in one file that opens without internet.'],
    ['checkin', 1, 'Check in and pick your seat', 'Most airlines open it 24 hours before, some earlier.'],
  ].filter(Boolean);
}

function Tasks({ trip, G }) {
  const [text, setText] = useTyped('task', '');
  const ticks = trip.tasks || {};
  const list = tasksFor(trip, G).map(([id, days, title, hint, auto]) => {
    const by = trip.start ? addDays(trip.start, -days) : null;
    return { id, title, hint, on: ticks[id] ?? !!auto, by, late: by && by <= today(), when: days >= 28 ? `${Math.round(days / 30)} ${Math.round(days / 30) === 1 ? 'month' : 'months'} before` : `${days} ${days === 1 ? 'day' : 'days'} before` };
  });
  const own = trip.ownTasks || [];
  const flip = (id, on) => updateTrip(trip.id, (t) => { t.tasks = { ...(t.tasks || {}), [id]: on }; });
  const left = list.filter((t) => !t.on).length + own.filter((t) => !t.done).length;
  const add = (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    updateTrip(trip.id, (t) => { t.ownTasks = [...(t.ownTasks || []), { id: newId('k'), text: v, done: false }]; });
    setText('');
  };
  return html`<section class="card"><h3>Before you go</h3><p class="muted" style="margin:4px 0 10px">${left ? `${plural(left, 'thing')} left` : 'All done. Enjoy the wait.'}</p>
    <div class="list-rows">${list.map((t) => html`<div class=${`tick ${t.on ? 'done' : ''}`} key=${t.id}><input type="checkbox" id=${`task-${t.id}`} checked=${t.on} onChange=${(e) => flip(t.id, e.target.checked)} />
      <label for=${`task-${t.id}`}>${t.title}${t.on ? null : html`<small>${t.by ? (t.late ? html`<span class="due">Do it now. </span>` : `By ${fmtDate(t.by, { day: 'numeric', month: 'short', ...(t.by.slice(0, 4) !== today().slice(0, 4) ? { year: 'numeric' } : {}) })}. `) : `About ${t.when}. `}${t.hint}</small>`}</label>
      ${t.id === 'copy' && !t.on ? html`<button type="button" class="round" aria-label="Save an offline copy" onClick=${() => openSheet('share', { trip: trip.id })}><${Icon} name="download" /></button>` : t.id === 'tickets' && !t.on ? html`<a class="round" aria-label="See what to reserve" href=${`#trip-${trip.id}-bookings`}><${Icon} name="ticket" /></a>` : html`<span></span>`}</div>`)}
      ${own.map((t) => html`<div class=${`tick ${t.done ? 'done' : ''}`} key=${t.id}><input type="checkbox" id=${`task-${t.id}`} checked=${t.done} onChange=${(e) => updateTrip(trip.id, (x) => { x.ownTasks.find((y) => y.id === t.id).done = e.target.checked; })} /><label for=${`task-${t.id}`}>${t.text}</label>
        <button type="button" class="round" aria-label=${`Remove ${t.text}`} onClick=${() => updateTrip(trip.id, (x) => { x.ownTasks = x.ownTasks.filter((y) => y.id !== t.id); }, { say: 'Removed the task' })}><${Icon} name="x" size=${18} /></button></div>`)}</div>
    <${AddLine} label="Add your own task" value=${text} onInput=${setText} onSubmit=${add} /></section>`;
}

function AddLine({ label, value, onInput, onSubmit }) {
  return html`<form class="add-line" onSubmit=${onSubmit}><input aria-label=${label} placeholder=${label} value=${value} onInput=${(e) => onInput(e.target.value)} /><button class="btn soft" disabled=${!value.trim()}>Add</button></form>`;
}

/* ---------- Weather and packing ---------- */

/** Usual weather for the months of the trip, or for the guide's best month when there are no dates yet. */
export function weatherFor(trip, G) {
  const c = G && G.climate;
  if (!c || !c.hi) return null;
  const months = trip.start ? [...new Set([monthOf(trip.start), monthOf(addDays(trip.start, trip.days.length - 1))])] : [];
  if (!months.length) return null;
  const pick = (a) => months.map((m) => a[m - 1]);
  const hi = Math.max(...pick(c.hi));
  const lo = Math.min(...pick(c.lo));
  const falls = hi <= -2 ? 'snow' : lo <= 0 ? 'rain or snow' : 'rain';
  const wet = falls !== 'snow' && (c.mm ? Math.max(...pick(c.mm)) >= 45 : Math.max(...pick(c.rain)) >= 7);
  const rain = c.mm ? `about ${Math.round(Math.max(...pick(c.mm)))} mm of ${falls}` : `${falls} on about ${Math.round(Math.max(...pick(c.rain)))} days a month`;
  return { hi, lo, wet, text: `${months.map((m) => MONTHS[m - 1]).join(' and ')}: usually ${signed(lo)} to ${signed(hi)} °C, with ${rain}` };
}

/** Groups of [id, text] made from the weather, the stops in the plan and who is coming. */
function packingFor(trip, G) {
  const w = weatherFor(trip, G);
  const n = trip.days.length;
  const stops = G ? trip.days.flatMap((d) => d.items).map((i) => i.p && G.byId[i.p]).filter(Boolean) : [];
  const kind = (...k) => stops.some((p) => k.includes(p.type));
  const wash = n > 7 ? 7 : n + 1;
  const hot = w && w.hi >= 25;
  const mild = w && w.lo < 17;
  const cold = w && w.lo < 7;
  const icy = w && w.lo <= 0;
  const arctic = w && w.lo <= -10;
  const swim = kind('beach') || stops.some((p) => /snorkel|swim|lagoon|hot (spring|tub)|\bspas?\b|\bbath(s|ing)?\b|surf|sauna/i.test(`${p.name} ${p.blurb}`));
  const hike = stops.some((p) => p.type === 'nature' || /\bhike|trail|trek|summit/i.test(`${p.name} ${p.blurb}`));
  return [
    ['Papers and money', [
      ['passport', 'Passport or ID'], ['cards', 'Two bank cards, kept apart'], ['copies', 'Copies of passport and insurance'],
      G && HIRE_CAR.has(G.move) ? ['licence', 'Driving licence'] : null,
    ]],
    ['Clothes', [
      ['under', `Underwear and socks for ${plural(wash, 'day')}`], ['tops', `${Math.min(wash, 6)} tops`], ['bottoms', `${Math.max(2, Math.ceil(Math.min(n, 9) / 3))} trousers, skirts or shorts`], ['shoes', 'Shoes you can walk in all day'], ['sleep', 'Something to sleep in'],
      hot ? ['light', 'Light, loose clothes for the heat'] : null,
      mild && !cold ? ['layer', 'A warm layer for the evening'] : null,
      cold ? ['coat', 'Warm coat, hat and gloves'] : null, icy ? ['thermal', 'Thermal layer and shoes with grip'] : null, arctic ? ['arctic', 'Insulated boots, mittens and something to cover your face'] : null,
      kind('sacred') ? ['cover', 'Something that covers shoulders and knees'] : null,
      swim ? ['swim', 'Swimwear and a light towel'] : null, hike ? ['hike', 'Walking shoes and a small rucksack'] : null,
      kind('show') || trip.budget === 'high' ? ['smart', 'One smart outfit'] : null,
    ]],
    ['Weather and wash bag', [
      !w || w.wet ? ['rain', 'Rain jacket or a small umbrella'] : null, hot || swim || hike ? ['sun', 'Sunscreen, sunglasses and a hat'] : null, ['wash', 'Toothbrush and toiletries under 100 ml'], ['meds', 'Your medicines, in hand luggage'], ['plasters', 'Plasters and painkillers'],
    ]],
    ['Tech', [
      ['phone', 'Phone and charger'], G && G.know && G.know.plug ? ['plug', `Plug adapter (${G.know.plug.replace(/, \d+ V$/, '').toLowerCase()})`] : ['plug', 'Plug adapter'], ['bank', 'Power bank, in hand luggage'], ['ears', 'Headphones'],
    ]],
    ['Just for this trip', [
      ...(G && G.pack ? G.pack.map((t, i) => [`g${i}`, t]) : []), ['bottle', 'Refillable water bottle'],
      trip.who === 'family' ? ['kids', 'Snacks, wipes and a small game for the children'] : null, n > 6 ? ['laundry', 'A bag for laundry'] : null,
    ]],
  ].map(([name, items]) => [name, items.filter(Boolean)]);
}

function Packing({ trip, G }) {
  const [text, setText] = useTyped('pack', '');
  const p = { done: [], own: [], hide: [], ...(trip.packing || {}) };
  const groups = packingFor(trip, G).map(([name, items]) => [name, items.filter(([id]) => !p.hide.includes(id))]).filter(([, items]) => items.length);
  const all = [...groups.flatMap(([, i]) => i.map(([id]) => id)), ...p.own.map((o) => o.id)];
  const packed = all.filter((id) => p.done.includes(id)).length;
  const change = (fn, say) => updateTrip(trip.id, (t) => { const x = { done: [], own: [], hide: [], ...(t.packing || {}) }; fn(x); t.packing = x; }, say ? { say } : {});
  const flip = (id) => change((x) => { x.done = x.done.includes(id) ? x.done.filter((y) => y !== id) : [...x.done, id]; });
  const add = (e) => {
    e.preventDefault();
    const v = text.trim();
    if (!v) return;
    change((x) => { x.own = [...x.own, { id: newId('p'), text: v }]; });
    setText('');
  };
  const w = weatherFor(trip, G);
  const row = (id, label, drop) => html`<div class=${`tick ${p.done.includes(id) ? 'done' : ''}`} key=${id}><input type="checkbox" id=${`pack-${id}`} checked=${p.done.includes(id)} onChange=${() => flip(id)} /><label for=${`pack-${id}`}>${label}</label>
    <button type="button" class="round" aria-label=${`Remove ${label}`} onClick=${drop}><${Icon} name="x" size=${18} /></button></div>`;
  return html`<section class="card"><h3>Packing list</h3><p class="muted" style="margin:4px 0 12px">${w ? w.text : trip.start ? 'Made from your plan.' : 'Add your dates and the list follows the weather.'}</p>
    <div class="progress" role="img" aria-label=${`${packed} of ${all.length} packed`}><i style=${`width:${all.length ? (packed / all.length) * 100 : 0}%`}></i></div><p class="small" style="margin:8px 0 14px">${packed} of ${all.length} packed</p>
    ${groups.map(([name, items], k) => html`<details key=${name} open=${k < 2}><summary><span>${name}</span><span class="small" style="margin-left:auto">${items.filter(([id]) => p.done.includes(id)).length}/${items.length}</span></summary><div>${items.map(([id, label]) => row(id, label, () => change((x) => { x.hide = [...x.hide, id]; }, `Removed ${label}`)))}</div></details>`)}
    ${p.own.length ? html`<details open><summary><span>Your own</span></summary><div>${p.own.map((o) => row(o.id, o.text, () => change((x) => { x.own = x.own.filter((y) => y.id !== o.id); }, `Removed ${o.text}`)))}</div></details>` : null}
    <${AddLine} label="Add something to pack" value=${text} onInput=${setText} onSubmit=${add} /></section>`;
}

/* ---------- Notes and facts ---------- */

function Notes({ trip }) {
  const [v, setV] = useTyped('notes', trip.notes || '');
  const typing = useRef(v !== (trip.notes || ''));
  const save = () => {
    if (!typing.current) return;
    typing.current = false;
    if (v !== (trip.notes || '')) updateTrip(trip.id, (t) => { t.notes = v; });
  };
  // Saved at every pause in typing, and once more when leaving the page.
  const last = useRef(save);
  last.current = save;
  useEffect(() => { const t = setTimeout(save, 800); return () => clearTimeout(t); }, [v]);
  useEffect(() => () => last.current(), []);
  // Notes written on another device show up here, unless someone is typing.
  useEffect(() => { if (!typing.current) setV(trip.notes || ''); }, [trip.notes]);
  return html`<section class="card"><h3><label for="trip-notes" style="display:inline;font:inherit;color:inherit">Notes</label></h3><p class="muted" style="margin:4px 0 12px">Links, ideas, things to remember.</p>
    <textarea id="trip-notes" rows="7" value=${v} onInput=${(e) => { typing.current = true; setV(e.target.value); }} onBlur=${save}></textarea></section>`;
}

function OnTheGround({ trip, G }) {
  const { index } = useStore();
  const known = (index || []).some((d) => d.id === trip.dest);
  const k = G.know || {};
  const rows = [[k.sos, 'Emergency'], [k.water, 'Tap water'], [k.tipping, 'Tipping'], [k.plug, 'Plugs'], [G.air, 'From the airport']].filter((r) => r[0]);
  return html`<section class="card stack"><h3>Handy when you are there</h3>
    ${G.tz ? html`<p class="muted">It is <b style="color:var(--ink)"><${LocalTime} tz=${G.tz} /></b> in ${G.name}. ${timeGap(G.tz)}.</p>` : null}
    ${rows.length ? html`<dl class="pairs">${rows.map(([v, name]) => html`<div key=${name}><dt>${name}</dt><dd>${v}</dd></div>`)}</dl>` : null}
    ${G.cur ? html`<${Converter} cur=${G.cur} />` : null}
    ${G.phrases && G.phrases.length ? html`<details><summary><span>Phrases</span></summary><div><${Phrases} g=${G} /></div></details>` : null}
    ${known ? html`<p><a class="more" href=${`#go-${trip.dest}`}>Open the full guide</a></p>` : null}</section>`;
}

export function Prepare({ trip, G }) {
  return html`<div class="split-head"><div><h2>Prepare</h2><p>What to sort out at home, and what goes in the bag.</p></div></div>
    <div class="two-col"><${Tasks} trip=${trip} G=${G} /><${Packing} trip=${trip} G=${G} /><${Notes} trip=${trip} key=${trip.id} />${G && !G.none ? html`<${OnTheGround} trip=${trip} G=${G} />` : null}</div>`;
}
