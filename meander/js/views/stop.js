// Dialogs for editing a plan: one stop, adding or swapping stops, notes and dates.
import { html, useState, useMemo, Icon, Photo, Sheet, Seg, Chip, Stepper, typeName, mapsPlace, plain, TYPES } from '../ui.js?v=9d40cc79';
import { useStore, findTrip, guideOf, updateTrip, setDates, optionsOf, usdPer, isSaved } from '../store.js?v=9d40cc79';
import { spot, ideas, timeline, isFood } from '../plan.js?v=9d40cc79';
import { clockText, parseClock, durText, fmtDate, fmtRange, today, addDays, pad, WEEKDAYS, weekday } from '../dates.js?v=9d40cc79';
import { ctxOf, usedIn, moveItem, removeItem, patchItem, addPlace, addOwn, swapItem, dateOf } from '../tripops.js?v=9d40cc79';
import { costText } from '../parts.js?v=9d40cc79';
import { PlaceFacts, PhotoCredit } from './place.js?v=9d40cc79';
import { dayWord } from '../create.js?v=9d40cc79';
import { openSheet, closeSheet, useTyped } from '../nav.js?v=9d40cc79';
import { IDEA_KINDS } from './plan.js?v=9d40cc79';

const hhmm = (min) => `${pad(Math.floor((min % 1440) / 60))}:${pad(Math.round(min % 60))}`;

export function dayOptions(trip) {
  return trip.days.map((d, i) => html`<option value=${String(i)}>Day ${i + 1}${dateOf(trip, i) ? `, ${fmtDate(dateOf(trip, i))}` : ''}: ${d.title}</option>`);
}

/* ---------- One stop ---------- */

export function StopSheet({ trip: tripId, item: itemId, move = false }) {
  const s = useStore();
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const day = trip ? trip.days.findIndex((d) => d.items.some((x) => x.id === itemId)) : -1;
  if (day < 0) return null;
  const item = trip.days[day].items.find((x) => x.id === itemId);
  const c = ctxOf(trip, G, day);
  const row = timeline(trip.days[day].items, c).find((r) => r.item === item);
  const { p } = row;
  if (item.k === 'meal') return html`<${MealSheet} trip=${trip} G=${G} day=${day} item=${item} row=${row} />`;
  const cur = G ? G.cur : s.prefs.cur;
  const set = (patch, say) => patchItem(tripId, itemId, patch, say);
  const photo = { ...p, id: item.p, img: item.p && G && !G.own ? p.img : 0 };
  const own = !item.p;
  return html`<${Sheet} title=${p.name} onClose=${closeSheet} foot=${html`<button type="button" class="btn soft" onClick=${() => { closeSheet(); removeItem(tripId, itemId); }}><${Icon} name="trash" size=${18} />Remove</button>${G && G.places.length ? html`<button type="button" class="btn soft" onClick=${() => { closeSheet(); openSheet('add', { trip: tripId, day, swap: itemId }); }}><${Icon} name="swap" size=${18} />Swap</button>` : null}<button type="button" class="btn" onClick=${closeSheet}>Done</button>`}>
    ${photo.img ? html`<figure class="lead-ph"><${Photo} dest=${G.id} place=${photo} alt=${p.name} eager /><${PhotoCredit} dest=${G.id} place=${photo} /></figure>` : null}
    <p class="small">Day ${day + 1}, ${clockText(row.at)} to ${clockText(row.end)}${p.area ? ` · ${p.area}` : ''}</p>
    ${p.blurb ? html`<p class="lead" style="margin-top:6px">${p.blurb}</p>` : null}
    ${row.warn.map((w) => html`<p class="note warn-note" key=${w.k}><${Icon} name="alert" size=${18} />${w.text}</p>`)}
    ${p.tip ? html`<p class="note" style="margin-top:14px"><b>Tip.</b> ${p.tip}</p>` : null}
    ${own ? null : html`<${PlaceFacts} p=${G.byId[item.p]} cur=${cur} />`}
    <div class="form" style="margin-top:20px">
      <label class="full" style=${own ? '' : 'display:none'}><span>Name</span><input value=${item.name || ''} onChange=${(e) => e.target.value.trim() && set({ name: e.target.value.trim() })} /></label>
      <label><span>Start at</span><input type="time" value=${item.fix != null ? hhmm(item.fix) : ''} onChange=${(e) => set({ fix: parseClock(e.target.value) })} /><span class="hint">${item.fix != null ? 'Clear it to let the plan decide' : `Planned for ${clockText(row.at)}. Set a time for a booking`}</span></label>
      <div class="label"><span>Stay for</span><${DurationStepper} value=${p.dur} onChange=${(dur) => set({ dur })} /></div>
      <label class="full"><span>Your note</span><textarea rows="2" style="min-height:76px" placeholder="A booking number, what to order, who to call" value=${item.note || ''} onChange=${(e) => set({ note: e.target.value.trim() })}></textarea></label>
      <label><span>Cost per person, ${cur}</span><input type="number" min="0" step="any" inputmode="decimal" placeholder=${p.cost != null ? String(p.cost) : '0'} value=${item.cost != null ? item.cost : ''} onChange=${(e) => set({ cost: e.target.value === '' ? null : Math.max(0, +e.target.value || 0) })} /></label>
      <label><span>Day</span><select autofocus=${move} value=${String(day)} onChange=${(e) => moveItem(tripId, itemId, +e.target.value, null)}>${dayOptions(trip)}</select></label>
      <label class="row-flex" style="display:flex"><input type="checkbox" checked=${!!item.booked} onChange=${(e) => set({ booked: e.target.checked || null })} /><span>Booked</span></label>
      <label class="row-flex" style="display:flex"><input type="checkbox" checked=${!!item.done} onChange=${(e) => set({ done: e.target.checked || null })} /><span>Done</span></label>
    </div>
    <p style="margin-top:18px"><a class="btn soft" href=${mapsPlace(p, G ? `${p.area || ''} ${G.name}` : '')} target="_blank" rel="noopener"><${Icon} name="pin" size=${18} />Open in Google Maps</a></p>
  <//>`;
}

function DurationStepper({ value, onChange }) {
  const step = value >= 240 ? 60 : 15;
  return html`<div class="stepper" role="group" aria-label="How long"><button type="button" class="round" aria-label="Shorter" disabled=${value <= 15} onClick=${() => onChange(Math.max(15, value - (value > 240 ? 60 : 15)))}><${Icon} name="minus" size=${18} /></button><output><b class="num">${durText(value)}</b></output><button type="button" class="round" aria-label="Longer" onClick=${() => onChange(value + step)}><${Icon} name="plus" size=${18} /></button></div>`;
}

/** An open lunch or dinner: choose a real place, or keep it open. */
function MealSheet({ trip, G, day, item, row }) {
  const s = useStore();
  const c = ctxOf(trip, G, day);
  const used = usedIn(trip);
  const want = item.kind === 'dinner' ? 'd' : 'l';
  const from = row.p.lat != null ? [{ k: 'own', name: row.p.name, lat: row.p.lat, lng: row.p.lng }] : trip.days[day].items;
  const list = G ? ideas(G, used, from, c, { type: 'eat', limit: 40, o: optionsOf(trip), usdPer: usdPer(G.cur) }).filter((x) => x.p.type !== 'bar' && x.p.slots.includes(want)) : [];
  const near = [...list].sort((a, b) => (a.shut ? 1 : 0) - (b.shut ? 1 : 0) || b.score - a.score).slice(0, 8);
  return html`<${Sheet} title=${item.kind === 'dinner' ? 'Dinner' : 'Lunch'} onClose=${closeSheet} foot=${html`<button type="button" class="btn soft" onClick=${() => { closeSheet(); removeItem(trip.id, item.id); }}><${Icon} name="trash" size=${18} />Remove</button><button type="button" class="btn" onClick=${closeSheet}>Keep it open</button>`}>
    <p class="lead">${row.p.name}, at about ${clockText(row.at)}.${item.note ? ` ${item.note}` : ''}</p>
    ${near.length ? html`<h3 style="margin:22px 0 4px">Good places for this meal</h3><div class="list-rows">${near.map(({ p, why, shut }) => html`<div class="mini" key=${p.id}><${Photo} small dest=${G.id} place=${{ ...p, img: G.own ? 0 : p.img }} /><button type="button" class="open-it" onClick=${() => openSheet('place', { dest: trip.dest, trip: trip.id, id: p.id, day, swap: item.id })}><h4>${p.name}</h4><p>${shut ? html`<span style="color:var(--warn)">${why}</span>` : why} · ${costText(p.cost, G.cur, s.prefs, s.rates, { short: true })}</p></button>
      <button type="button" class="btn small soft" onClick=${() => { swapItem(trip.id, item.id, p.id); closeSheet(); }}>Choose</button></div>`)}</div>` : G ? html`<p class="note" style="margin-top:16px">Every ${item.kind === 'dinner' ? 'dinner' : 'lunch'} place in the guide is already in your plan.</p>` : null}
    <${OwnMeal} trip=${trip} item=${item} />
    <p style="margin-top:18px"><a class="btn soft" href=${`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`restaurants near ${row.p.area || (G ? G.name : trip.name)}${G ? ` ${G.name}` : ''}`)}`} target="_blank" rel="noopener"><${Icon} name="pin" size=${18} />More on Google Maps</a></p>
  <//>`;
}

function OwnMeal({ trip, item }) {
  const [name, setName] = useTyped('meal', '');
  const save = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    updateTrip(trip.id, (t) => {
      for (const d of t.days) { const i = d.items.findIndex((x) => x.id === item.id); if (i >= 0) d.items[i] = { id: item.id, k: 'own', type: 'food', name: name.trim(), lat: item.lat, lng: item.lng, dur: item.dur, ...(item.fix != null ? { fix: item.fix } : {}) }; }
    }, { say: `Added ${name.trim()}` });
    closeSheet();
  };
  return html`<form class="row-flex" style="margin-top:22px;align-items:end;flex-wrap:nowrap" onSubmit=${save}><label class="grow"><span>Somewhere you already know</span><input placeholder="Restaurant name" value=${name} onInput=${(e) => setName(e.target.value)} /></label><button class="btn" disabled=${!name.trim()}>Use it</button></form>`;
}

/* ---------- Add or swap ---------- */

/** Coordinates from a pasted Google Maps, Apple Maps or OpenStreetMap link. */
export function pointFrom(text) {
  const t = text.trim();
  const m = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(t) || /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(t) || /[?&](?:q|query|ll|destination|center)=(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i.exec(t) || /#map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/.exec(t) || /^(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)$/.exec(t);
  return m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180 ? { lat: +m[1], lng: +m[2] } : null;
}

/** props: trip, day, swap (the id of a stop to replace) */
export function AddSheet({ trip: tripId, day: day0, swap = null }) {
  const s = useStore();
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const has = G && G.places.length > 0;
  const [day, setDay] = useTyped('add-day', day0);
  const [tab, setTab] = useTyped('add-tab', has ? 'ideas' : 'own');
  const [q, setQ] = useTyped('add-search', '');
  const old = swap ? trip.days[day0].items.find((x) => x.id === swap) : null;
  const oldPlace = old && spot(old, G);
  const [type, setType] = useState(old && oldPlace ? (isFood(oldPlace) ? 'eat' : 'all') : 'all');
  const c = ctxOf(trip, G, Math.min(day, trip.days.length - 1));
  const used = usedIn(trip);
  const list = useMemo(() => {
    if (!has) return [];
    const t = plain(q.trim());
    const near = old ? [old] : trip.days[day].items;
    const all = ideas(G, used, near, c, { type: t ? 'all' : type, limit: 400, o: optionsOf(trip), usdPer: usdPer(G.cur) });
    return t ? all.filter(({ p }) => plain(`${p.name} ${p.area} ${typeName(p.type)} ${p.tags.join(' ')} ${p.blurb}`).includes(t)) : all;
  }, [trip, G, day, type, q]);
  const saved = has ? list.filter((x) => (trip.dest && isSaved(trip.dest, x.p.id)) || (trip.ideas || []).includes(x.p.id)) : [];
  const take = (p) => {
    if (swap) swapItem(tripId, swap, p.id);
    else addPlace(tripId, day, p.id);
    closeSheet();
  };
  const rows = (l) => html`<div class="list-rows">${l.map(({ p, why, shut }) => html`<div class="mini" key=${p.id}><${Photo} small dest=${G.id} place=${{ ...p, img: G.own ? 0 : p.img }} /><button type="button" class="open-it" onClick=${() => openSheet('place', { dest: trip.dest, trip: tripId, id: p.id, day, swap })}><h4>${p.name}</h4><p>${typeName(p.type)} · ${shut ? html`<span style="color:var(--warn)">${why}</span>` : why}${p.dur ? ` · ${durText(p.dur)}` : ''}</p></button>
    <button type="button" class="btn small soft" onClick=${() => take(p)}>${swap ? 'Swap' : 'Add'}</button></div>`)}</div>`;
  return html`<${Sheet} title=${swap ? `Instead of ${oldPlace.name}` : `Add to day ${day + 1}`} onClose=${closeSheet}>
    <div class="stack">
      ${!swap && trip.days.length > 1 ? html`<label><span>Day</span><select value=${String(day)} onChange=${(e) => setDay(+e.target.value)}>${dayOptions(trip)}</select></label>` : null}
      ${has ? html`<${Seg} label="Where from" value=${tab} options=${[['ideas', 'Ideas'], ['saved', `Saved${saved.length ? ` (${saved.length})` : ''}`], ['own', 'My own']]} onChange=${setTab} />` : null}
      ${tab === 'ideas' ? html`<div class="search"><${Icon} name="search" /><input type="search" aria-label="Search places" placeholder=${`Search ${G.places.length} places`} value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
        ${q.trim() ? null : html`<div class="chips scrolls inset">${IDEA_KINDS.map(([k, v]) => html`<${Chip} key=${k} on=${type === k} onClick=${() => setType(k)}>${v}<//>`)}</div>`}
        ${list.length ? rows(list.slice(0, 30)) : html`<p class="muted">Nothing left that matches. Add it yourself under “My own”.</p>`}` : null}
      ${tab === 'saved' ? (saved.length ? rows(saved) : html`<p class="muted">Hearts from the guide and your ideas for this trip show up here.</p>`) : null}
      ${tab === 'own' ? html`<${OwnForm} trip=${trip} G=${G} day=${day} swap=${swap} />` : null}
    </div><//>`;
}

function OwnForm({ trip, G, day, swap }) {
  const [f, setF] = useTyped('add-own', { name: '', type: 'sight', time: '', dur: 60, where: '', near: '' });
  const [error, setError] = useState('');
  const set = (patch) => setF({ ...f, ...patch });
  const places = trip.days[day].items.map((x) => spot(x, G)).filter((p) => p.lat != null);
  const point = f.where ? pointFrom(f.where) : null;
  const save = (e) => {
    e.preventDefault();
    if (!f.name.trim()) { setError('Give it a name.'); return; }
    const near = places[+f.near];
    const at = point || (f.near !== '' && near ? { lat: near.lat + 0.0004, lng: near.lng + 0.0004, area: near.area } : {});
    const stop = { name: f.name.trim(), type: f.type, dur: f.dur, ...at, ...(f.time ? { fix: parseClock(f.time) } : {}) };
    if (swap) {
      updateTrip(trip.id, (t) => { const l = t.days[day].items; const i = l.findIndex((x) => x.id === swap); if (i >= 0) l[i] = { id: swap, k: 'own', ...stop }; }, { say: `Swapped in ${stop.name}` });
    } else addOwn(trip.id, day, stop);
    closeSheet();
  };
  return html`<form class="form" onSubmit=${save}>
    <label class="full"><span>What is it?</span><input value=${f.name} placeholder="Coffee with Ana, flight, museum…" onInput=${(e) => { set({ name: e.target.value }); setError(''); }} />${error ? html`<span class="err-line" role="alert">${error}</span>` : null}</label>
    <label><span>Kind</span><select value=${f.type} onChange=${(e) => set({ type: e.target.value })}>${Object.entries(TYPES).filter(([k]) => k !== 'custom').map(([k, v]) => html`<option value=${k}>${v[0]}</option>`)}</select></label>
    <label><span>Start time, if it’s fixed</span><input type="time" value=${f.time} onInput=${(e) => set({ time: e.target.value })} /></label>
    <div class="label"><span>Stay for</span><${DurationStepper} value=${f.dur} onChange=${(dur) => set({ dur })} /></div>
    ${places.length ? html`<label><span>Close to</span><select value=${f.near} onChange=${(e) => set({ near: e.target.value })}><option value="">Not sure</option>${places.map((p, i) => html`<option value=${String(i)}>${p.name}</option>`)}</select></label>` : null}
    <label class="full"><span>Google Maps link, to put it on the map</span><input inputmode="url" placeholder="Optional" value=${f.where} onInput=${(e) => set({ where: e.target.value })} /><span class="hint">${f.where ? (point ? 'Found the spot.' : 'No position in that link. Open the place in Google Maps on a computer and copy the full address, or leave this empty.') : ''}</span></label>
    <p class="full"><button class="btn">${swap ? 'Swap it in' : `Add to day ${day + 1}`}</button></p></form>`;
}

/* ---------- Notes and dates ---------- */

export function NoteSheet({ trip: tripId, day }) {
  const trip = findTrip(tripId);
  const [text, setText] = useTyped('day-note', trip.days[day].note || '');
  const save = () => { updateTrip(tripId, (t) => { t.days[day].note = text.trim(); }, { say: 'Note saved' }); closeSheet(); };
  return html`<${Sheet} title=${`Note for day ${day + 1}`} onClose=${closeSheet} foot=${html`<button type="button" class="btn" onClick=${save}>Save note</button>`}><textarea aria-label="Note" autofocus rows="6" style="min-height:170px" placeholder="Meeting points, ideas, things to remember" value=${text} onInput=${(e) => setText(e.target.value)}></textarea><//>`;
}

export function DatesSheet({ trip: tripId }) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const [start, setStart] = useTyped('dates-start', trip.start || '');
  const [n, setN] = useTyped('dates-days', trip.days.length);
  const save = () => { closeSheet(); if (start !== (trip.start || '') || n !== trip.days.length) setDates(tripId, start, n); };
  // Which planned stops would land on a day they are closed
  const clash = start && G ? trip.days.slice(0, n).flatMap((d, i) => { const wd = weekday(addDays(start, i)); return d.items.filter((x) => x.p && G.byId[x.p] && G.byId[x.p].closed.includes(wd)).map((x) => `${G.byId[x.p].name} (closed on ${WEEKDAYS[wd]}s, day ${i + 1})`); }) : [];
  const month = start && G && G.best ? G.best[+start.slice(5, 7) - 1] : 0;
  return html`<${Sheet} title="Dates" onClose=${closeSheet} foot=${html`${trip.start ? html`<button type="button" class="btn soft" onClick=${() => { closeSheet(); setDates(tripId, null, n); }}>No dates yet</button>` : null}<button type="button" class="btn" onClick=${save}>Save dates</button>`}>
    <div class="form"><label><span>First day</span><input type="date" min=${trip.start && trip.start < today() ? trip.start : today()} value=${start} onInput=${(e) => setStart(e.target.value)} /></label>
      <div class="label"><span>How long</span><${Stepper} label="Number of days" value=${n} min=${1} max=${30} onChange=${setN} unit=${dayWord} /></div></div>
    ${start ? html`<p class="lead" style="margin-top:20px">${fmtRange(start, n)}</p>` : null}
    ${month === 1 ? html`<p class="note" style="margin-top:14px">${G.bestNote}</p>` : null}
    ${n < trip.days.length ? html`<p class="muted" style="margin-top:14px">Stops from the ${trip.days.length - n === 1 ? 'removed day' : 'removed days'} move to your ideas.</p>` : null}
    ${clash.length ? html`<div class="note" style="margin-top:14px"><b>These would fall on a closing day:</b> ${clash.slice(0, 5).join(', ')}. You can move them after saving.</div>` : null}
  <//>`;
}
