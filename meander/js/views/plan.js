// The day-by-day plan with its map: the heart of the app.
import { html, useState, useEffect, useMemo, useRef, useCallback, Icon, Photo, Menu, EditText, Seg, Chip, money, plural, typeName, mapsRoute, mapsPlace, useMedia } from '../ui.js?v=9d40cc79';
import { useStore, rebuildTrip, optionsOf, usdPer } from '../store.js?v=9d40cc79';
import { timeline, lastLeg, ideas, lightText, auroraNight, PACES, LIKES } from '../plan.js?v=9d40cc79';
import { MOVES, minutesIn, leg } from '../geo.js?v=9d40cc79';
import { MapView } from '../map.js?v=9d40cc79';
import { useDrag } from '../drag.js?v=9d40cc79';
import { fmtDate, clockText, durText, today, daysBetween } from '../dates.js?v=9d40cc79';
import { ctxOf, usedIn, moveItem, removeItem, patchItem, addPlace, tidyDay, rainDay, shuffleDay, moveDay, insertDay, removeDay, clearDay, renameDay, dateOf, toggleIdea } from '../tripops.js?v=9d40cc79';
import { WHO, BUDGETS } from '../create.js?v=9d40cc79';
import { costText } from '../parts.js?v=9d40cc79';
import { openSheet } from '../nav.js?v=9d40cc79';

export const dayColor = (i) => (i < 8 ? `var(--d${i + 1})` : 'var(--d0)');

/** Clock times, travel and totals for every day of a trip. */
export function schedule(trip, G) {
  return trip.days.map((day, i) => {
    const c = ctxOf(trip, G, i);
    const rows = timeline(day.items, c);
    return { day, i, c, rows, home: lastLeg(rows, c), color: dayColor(i), date: dateOf(trip, i) };
  });
}

export function Plan({ trip, G, onlyMap, tune, closeTune }) {
  const s = useStore();
  const days = useMemo(() => schedule(trip, G), [trip, G]);
  const now = trip.start ? daysBetween(trip.start, today()) : -1; // which day is today, when the trip is on
  const [focus, setFocus] = useState(now >= 0 && now < trip.days.length ? now : null); // the day shown on the map, or null for all
  const [stamp, setStamp] = useState(0);
  const [sel, setSel] = useState(null);
  const [at, setAt] = useState(0);
  const box = useRef();
  const narrow = useMedia('(max-width: 940px)');
  const drop = useCallback((item, day, index) => moveItem(trip.id, item, day, index), [trip.id]);
  useDrag(box, drop);

  useEffect(() => { if (focus != null && focus >= trip.days.length) setFocus(null); }, [trip.days.length]);

  // Keep the day strip in step with the scroll position.
  useEffect(() => {
    const f = () => {
      let now = 0;
      trip.days.forEach((d, i) => { const el = document.getElementById(`day-${d.id}`); if (el && el.getBoundingClientRect().top < 240) now = i; });
      setAt(now);
    };
    addEventListener('scroll', f, { passive: true });
    return () => removeEventListener('scroll', f);
  }, [trip.days]);

  const show = (i) => {
    setFocus(i);
    setStamp((n) => n + 1);
    if (i != null && !onlyMap) document.getElementById(`day-${trip.days[i].id}`).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  };

  const { pins, routes } = useMemo(() => mapOf(days, focus, sel), [days, focus, sel]);
  const press = (id) => {
    setSel(id);
    const el = document.querySelector(`.stop[data-id="${CSS.escape(id)}"]`);
    if (!narrow && el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    else openSheet('stop', { trip: trip.id, item: id });
  };
  const strip = html`<div class="daystrip" role="group" aria-label="Days">
    <button type="button" aria-pressed=${String(focus == null)} onClick=${() => { setFocus(null); setStamp((n) => n + 1); }}><b>All</b>${plural(trip.days.length, 'day')}</button>
    ${days.map((d) => html`<button type="button" key=${d.day.id} style=${`--day:${d.color}`} class=${!onlyMap && at === d.i ? 'at' : ''} aria-pressed=${String(focus === d.i)} onClick=${() => show(d.i)}><b>${d.date ? fmtDate(d.date, { day: 'numeric' }) : d.i + 1}</b>${d.i === now ? 'Today' : d.date ? fmtDate(d.date, { weekday: 'short' }) : 'Day'}</button>`)}
    <button type="button" class="more-days" aria-label="Add a day at the end" onClick=${() => insertDay(trip.id, trip.days.length - 1)}><${Icon} name="plus" size=${20} /></button></div>`;
  return html`<div class=${`plan-grid ${onlyMap ? 'only-map' : ''}`}>
    <div class="plan-days" ref=${box}>
      ${tune && G && !G.none ? html`<${Tune} trip=${trip} close=${closeTune} />` : null}
      <${Today} trip=${trip} G=${G} days=${days} />
      ${strip}
      ${days.map((d) => html`<${Day} key=${d.day.id} trip=${trip} G=${G} d=${d} sel=${sel} setSel=${setSel} show=${show} s=${s} />`)}
      <p style="margin-top:8px"><button type="button" class="btn soft" onClick=${() => insertDay(trip.id, trip.days.length - 1)}><${Icon} name="plus" size=${18} />Add a day</button></p>
      ${G && G.places.length ? html`<${Ideas} trip=${trip} G=${G} day=${focus == null ? at : focus} />` : null}
    </div>
    <div class="plan-map">${onlyMap && narrow ? strip : null}<${MapView} dest=${G && !G.own ? G.id : null} pins=${pins} routes=${routes} focus=${`${focus}-${stamp}-${onlyMap}`} home=${(days[focus] || days[0]).c.base} onPin=${press} label=${`Map of ${trip.name}`} /></div>
  </div>`;
}

function mapOf(days, focus, sel) {
  const pins = [];
  const routes = [];
  for (const d of days) {
    const lit = focus == null || focus === d.i;
    const line = [];
    if (d.c.from) line.push(d.c.from);
    d.rows.forEach((r, k) => {
      if (r.p.lat == null) return;
      const meal = r.item.k === 'meal';
      pins.push({ id: r.item.id, lat: r.p.lat, lng: r.p.lng, text: meal ? null : numberOf(d.rows, k), icon: meal ? 'fork' : null, color: d.color, name: `Day ${d.i + 1}, ${clockText(r.at)}: ${r.p.name}`, dim: !lit || (meal && focus == null), sel: sel === r.item.id, skip: focus == null && r.p.type === 'trip' });
      if (r.p.type !== 'trip') line.push(r.p);
    });
    if (d.c.to) line.push(d.c.to);
    if (line.length > 1) routes.push({ color: d.color, points: line, dim: !lit });
  }
  return { pins: pins.sort((a, b) => (a.dim ? 0 : 1) - (b.dim ? 0 : 1)), routes };
}

/** Stops are numbered in order. Open meals carry an icon instead of a number. */
const numberOf = (rows, k) => rows.slice(0, k + 1).filter((r) => r.item.k !== 'meal').length;

/* ---------- One day ---------- */

function Day({ trip, G, d, sel, setSel, show, s }) {
  const { day, i, c, rows } = d;
  const note = () => openSheet('note', { trip: trip.id, day: i });
  const walk = rows.reduce((n, r) => n + (r.leg && r.leg.walk ? r.leg.km : 0), 0);
  const cost = rows.reduce((n, r) => n + (r.item.cost != null ? 0 : r.p.cost || 0), 0) + rows.reduce((n, r) => n + (r.item.cost || 0), 0);
  const points = [c.from || c.base, ...rows.map((r) => r.p).filter((p) => p.lat != null && p.type !== 'trip')];
  const route = mapsRoute(points.length > 2 || c.base.lat != null ? points : points.slice(1), (MOVES[c.move] || MOVES.metro).google);
  const last = rows[rows.length - 1];
  const others = trip.days.length > 1;
  const menu = [
    ['shuffle', 'Suggest a different day', () => shuffleDay(trip.id, i)],
    ['note', day.note ? 'Edit the note' : 'Add a note', note],
    others && i > 0 ? ['up', 'Move a day earlier', () => moveDay(trip.id, i, i - 1)] : null,
    others && i < trip.days.length - 1 ? ['down', 'Move a day later', () => moveDay(trip.id, i, i + 1)] : null,
    ['plus', 'Insert a day after this', () => insertDay(trip.id, i)],
    rows.length ? ['undo', 'Clear this day', () => clearDay(trip.id, i)] : null,
    others ? ['trash', 'Remove this day', () => removeDay(trip.id, i), true] : null,
  ];
  const canPlan = G && G.places.length > 0;
  return html`<section class="day" id=${`day-${day.id}`} style=${`--day:${d.color}`} aria-label=${`Day ${i + 1}`}>
    <div class="day-head"><div><p class="no"><i></i>${d.date ? html`<span>Day ${i + 1}, ${fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span>` : `Day ${i + 1}`}</p>
        <${EditText} tag="h2" label="Rename this day" value=${day.title} onSave=${(t) => renameDay(trip.id, i, t)} />
        <p class="day-sum">${rows.length ? html`<span><${Icon} name="clock" size=${16} />${clockText(rows[0].at)} to ${clockText(last.end)}</span>` : null}
          ${walk > 0.3 ? html`<span><${Icon} name="walk" size=${16} />${walk.toFixed(1)} km on foot</span>` : null}
          ${cost > 0 && G ? html`<span><${Icon} name="wallet" size=${16} />about ${money(cost, G.cur)} each</span>` : null}
          <${Sky} G=${G} d=${d} />
          ${c.base && G && G.bases ? html`<span><${Icon} name="bed" size=${16} />${c.to ? `Sleep in ${c.to.name}` : c.base.name}</span>` : null}</p></div>
      <${Menu} label=${`More for day ${i + 1}`} items=${menu} /></div>
    <div class="day-acts">
      ${rows.length > 2 ? html`<button type="button" class="chip" onClick=${() => tidyDay(trip.id, i)}><${Icon} name="route" size=${17} />Best order</button>` : null}
      ${rows.length && canPlan ? html`<button type="button" class="chip" onClick=${() => rainDay(trip.id, i)}><${Icon} name="rain" size=${17} />Rain plan</button>` : null}
      ${route ? html`<a class="chip" href=${route} target="_blank" rel="noopener"><${Icon} name="pin" size=${17} />Directions</a>` : null}
      <button type="button" class="chip map-chip" onClick=${() => show(i)}><${Icon} name="map" size=${17} />On the map</button></div>
    ${day.note ? html`<button type="button" class="day-note" onClick=${note}>${day.note}</button>` : null}
    <ol class="stops" data-day=${i}>
      ${rows.map((r, k) => html`<${Stop} key=${r.item.id} trip=${trip} G=${G} d=${d} r=${r} k=${k} on=${sel === r.item.id} setSel=${setSel} s=${s} />`)}
      ${rows.length ? null : html`<li class="blank">Nothing here yet. Add a stop, or drag one in from another day.</li>`}
      ${d.home && d.home.min > 4 ? html`<li class="leg"><span><${Icon} name=${legIcon(d.home, c.move)} size=${16} />${durText(d.home.min)} to ${c.to.name}, where you sleep</span></li>` : null}</ol>
    <div class="add-row"><button type="button" class="btn small soft" onClick=${() => openSheet('add', { trip: trip.id, day: i })}><${Icon} name="plus" size=${18} />Add a stop</button>
      ${canPlan && !rows.length ? html`<button type="button" class="btn small soft" onClick=${() => shuffleDay(trip.id, i)}><${Icon} name="spark" size=${18} />Fill this day for me</button>` : null}</div>
  </section>`;
}

/** Sunset, or what the far north has instead, and the dark hours after the day where there are northern lights. */
function Sky({ G, d: { c, date } }) {
  if (!G || !c.light || !date) return null;
  const night = auroraNight(G, c.to || c.base, date);
  return html`<span><${Icon} name="sunset" size=${16} /><span>${c.light.kind === 'day' ? html`<span class="vh">Sunset at </span>` : null}${lightText(c.light)}</span></span>
    ${night ? html`<span><${Icon} name="moon" size=${16} />Dark ${clockText(night.from)} to ${clockText(night.to)}, moon ${Math.round(night.moon * 100)}% lit</span>` : null}`;
}

const legIcon = (l, move) => (l.walk ? 'walk' : move === 'bus' ? 'bus' : ['metro', 'tram', 'rail'].includes(move) ? 'train' : 'car');

function Leg({ r, c, first }) {
  const l = r.leg;
  const gap = r.gap >= 45 ? `${durText(Math.round(r.gap / 15) * 15)} free` : '';
  if ((!l || l.min < 2) && !gap) return null;
  const how = l && l.min >= 2 ? `${l.min} min ${l.walk ? 'walk' : MOVES[c.move].label}${first && !c.from ? ` from ${c.base.name}` : ''}` : '';
  return html`<li class="leg" aria-label=${[how, gap].filter(Boolean).join(', ')}><span>${how ? html`<${Icon} name=${legIcon(l, c.move)} size=${16} />${how}` : null}${gap ? html`<span class="free">${gap}</span>` : null}</span></li>`;
}

function Stop({ trip, G, d, r, k, on, setSel, s }) {
  const { item, p } = r;
  const meal = item.k === 'meal';
  const open = () => openSheet('stop', { trip: trip.id, item: item.id });
  const n = trip.days.length;
  const facts = [durText(p.dur), item.cost != null ? money(item.cost, G ? G.cur : s.prefs.cur) : p.cost != null && G ? costText(p.cost, G.cur, s.prefs, s.rates, { short: true }) : null].filter(Boolean);
  const step = (dir) => {
    const list = trip.days[d.i].items;
    const at = list.findIndex((x) => x.id === item.id);
    if (dir < 0 && at === 0) { if (d.i > 0) moveItem(trip.id, item.id, d.i - 1, trip.days[d.i - 1].items.length); } else if (dir > 0 && at === list.length - 1) { if (d.i < n - 1) moveItem(trip.id, item.id, d.i + 1, 0); } else moveItem(trip.id, item.id, d.i, dir < 0 ? at - 1 : at + 2, 'Moved');
  };
  const menu = [
    ['edit', meal ? 'Choose a restaurant' : 'Details and time', open],
    d.i > 0 || k > 0 ? ['up', 'Move earlier', () => step(-1)] : null,
    d.i < n - 1 || k < d.rows.length - 1 ? ['down', 'Move later', () => step(1)] : null,
    n > 1 ? ['calendar', 'Move to another day', () => openSheet('stop', { trip: trip.id, item: item.id, move: true })] : null,
    item.p && G ? ['swap', 'Swap for something else', () => openSheet('add', { trip: trip.id, day: d.i, swap: item.id })] : null,
    ['check', item.done ? 'Not done yet' : 'Mark as done', () => patchItem(trip.id, item.id, { done: item.done ? null : true })],
    ['trash', 'Remove', () => removeItem(trip.id, item.id), true],
  ];
  const photo = { ...p, id: item.p, img: item.p && G && !G.own ? p.img : 0 };
  const flags = [item.booked ? ['check', 'Booked'] : p.book === 2 && !item.done ? ['ticket', 'Book ahead'] : null, item.fix != null ? ['lock', 'Fixed time'] : null].filter(Boolean);
  return html`<${Leg} r=${r} c=${d.c} first=${k === 0} />
    <li class=${`stop ${on ? 'sel' : ''} ${item.done ? 'done' : ''}`} data-id=${item.id} onPointerEnter=${(e) => { if (e.pointerType === 'mouse') setSel(item.id); }} onPointerLeave=${(e) => { if (e.pointerType === 'mouse') setSel(null); }}>
      <div class="rail"><span class=${`dot ${meal ? 'meal' : ''}`}>${item.done ? html`<${Icon} name="check" size=${16} />` : meal ? html`<${Icon} name="fork" size=${15} />` : numberOf(d.rows, k)}</span><span class="time">${clockText(r.at)}</span></div>
      <${Photo} small dest=${G ? G.id : null} place=${photo} />
      <div><button type="button" class="main" onClick=${open}><h3>${p.name}</h3><span class="sub">${facts.join(' · ')}${flags.map(([ic, t]) => html`<span class="flag" key=${t}><${Icon} name=${ic} size=${14} />${t}</span>`)}</span>
        ${item.note ? html`<span class="say">${item.note}</span>` : meal ? html`<span class="say">Press to choose a place nearby</span>` : p.blurb ? html`<span class="say auto">${p.blurb}</span>` : null}</button>
        ${r.warn.map((w) => html`<span class="alert" key=${w.k}><${Icon} name="alert" size=${16} />${w.text}</span>`)}</div>
      <div class="tools"><button type="button" class="round grip" aria-label=${`Drag ${p.name}`} title="Drag to move" tabindex="-1"><${Icon} name="grip" /></button><${Menu} label=${`More for ${p.name}`} items=${menu} /></div>
    </li>`;
}

/* ---------- Fine-tuning right after a trip is made ---------- */

function Tune({ trip, close }) {
  const o = optionsOf(trip);
  const [more, setMore] = useState(false);
  const set = (patch, say) => rebuildTrip(trip.id, patch, say);
  const likes = trip.likes || [];
  return html`<section class="tune" aria-label="Adjust the plan"><div class="tune-top"><div><h2 class="mid">Here’s a first plan</h2><p>Try another pace, or edit the days below as you like.</p></div><button type="button" class="round" aria-label="Close this panel" onClick=${close}><${Icon} name="x" /></button></div>
    <div class="row-flex"><${Seg} label="Pace" value=${o.pace} options=${Object.entries(PACES).map(([k, v]) => [k, v.label])} onChange=${(pace) => set({ pace }, `${PACES[pace].label} pace: ${PACES[pace].hint.toLowerCase()}`)} />
      <button type="button" class="chip" aria-expanded=${String(more)} aria-pressed=${String(more)} onClick=${() => setMore(!more)}><${Icon} name="tune" size=${17} />What you enjoy</button>
      <button type="button" class="chip" onClick=${() => set({ seed: Date.now() % 1e6 }, 'Here’s another version')}><${Icon} name="shuffle" size=${17} />Another version</button></div>
    ${more ? html`<div class="stack" style="gap:18px"><div class="chips">${Object.entries(LIKES).map(([k, v]) => html`<${Chip} key=${k} on=${likes.includes(k)} onClick=${() => set({ likes: likes.includes(k) ? likes.filter((x) => x !== k) : [...likes, k] }, likes.includes(k) ? `Less ${v.toLowerCase()}` : `More ${v.toLowerCase()}`)}>${v}<//>`)}</div>
      <div class="line"><span>Who</span><${Seg} label="Who’s going" value=${o.who} options=${WHO} onChange=${(who) => set({ who }, 'Planned for your group')} /></div>
      <div class="line"><span>Budget</span><${Seg} label="Budget" value=${o.budget} options=${BUDGETS} onChange=${(budget) => set({ budget }, 'Planned for that budget')} /></div></div>` : null}</section>`;
}

/* ---------- While the trip is on ---------- */

function Today({ trip, G, days }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  if (!trip.start) return null;
  const i = daysBetween(trip.start, today());
  if (i < 0 || i >= trip.days.length) return null;
  const now = G && G.tz ? minutesIn(G.tz, Date.now()) : new Date().getHours() * 60 + new Date().getMinutes();
  const rows = days[i].rows.filter((r) => !r.item.done);
  const r = rows.find((x) => x.end > now) || null;
  if (!r) return html`<section class="nextup"><span class="ph ph-none t-view"><${Icon} name="bed" size=${28} /></span><div><p class="small">Day ${i + 1}</p><h2 class="mid">That’s everything for today</h2></div></section>`;
  const on = r.at <= now;
  return html`<section class="nextup"><${Photo} dest=${G ? G.id : null} place=${{ ...r.p, id: r.item.p, img: r.item.p && G && !G.own ? r.p.img : 0 }} />
    <div><p class="small">Day ${i + 1}, ${on ? `now until ${clockText(r.end)}` : `next at ${clockText(r.at)}`}</p><h2 class="mid">${r.p.name}</h2>${r.p.tip ? html`<p class="muted" style="font-size:.9375rem">${r.p.tip}</p>` : null}</div>
    <div class="row-flex"><a class="btn small" href=${mapsPlace(r.p, G ? G.name : '')} target="_blank" rel="noopener"><${Icon} name="pin" size=${18} />Take me there</a><button type="button" class="btn small soft" onClick=${() => patchItem(trip.id, r.item.id, { done: true })}>Done</button></div></section>`;
}

/* ---------- Ideas ---------- */

export const IDEA_KINDS = [['all', 'All'], ['see', 'See'], ['do', 'Do'], ['eat', 'Eat'], ['indoor', 'Indoors'], ['trip', 'Day trips']];

function Ideas({ trip, G, day }) {
  const s = useStore();
  const [type, setType] = useState('all');
  const [more, setMore] = useState(false);
  const i = Math.min(day, trip.days.length - 1);
  const c = ctxOf(trip, G, i);
  const used = usedIn(trip);
  const kept = (trip.ideas || []).filter((x) => G.byId[x] && !used.has(x));
  const list = ideas(G, used, trip.days[i].items, c, { type, limit: 60, o: optionsOf(trip), usdPer: usdPer(G.cur) }).filter((x) => !kept.includes(x.p.id));
  const shown = list.slice(0, more ? 40 : 6);
  const row = ({ p, why, shut }, keep) => html`<div class="mini" key=${p.id}><${Photo} small dest=${G.id} place=${{ ...p, img: G.own ? 0 : p.img }} /><button type="button" class="open-it" onClick=${() => openSheet('place', { dest: trip.dest, trip: trip.id, id: p.id, day: i })}><h4>${p.name}</h4><p>${typeName(p.type)} · ${shut ? html`<span style="color:var(--warn)">${why}</span>` : why}</p></button>
    <span class="row-flex" style="gap:0;flex-wrap:nowrap">${keep ? html`<button type="button" class="round" aria-label=${`Remove ${p.name} from ideas`} onClick=${() => toggleIdea(trip.id, p.id)}><${Icon} name="x" size=${18} /></button>` : null}<button type="button" class="round" aria-label=${`Add ${p.name} to day ${i + 1}`} title=${`Add to day ${i + 1}`} onClick=${() => addPlace(trip.id, i, p.id)}><${Icon} name="plus" /></button></span></div>`;
  return html`<section class="ideas"><h2 class="mid">Still worth seeing</h2><p class="muted">Closest to day ${i + 1} first. The plus puts it where it fits best.</p>
    ${kept.length ? html`<h3 style="margin:22px 0 4px">Your ideas</h3><div class="list-rows">${kept.map((id) => { const p = G.byId[id]; const l = leg(c.base, p, c.move); return row({ p, why: p.type === 'trip' ? p.area : `${p.area}${l ? `, ${l.min} min from ${c.base.name}` : ''}` }, true); })}</div>` : null}
    <div class="chips scrolls" style="margin:18px 0 6px">${IDEA_KINDS.map(([k, v]) => html`<${Chip} key=${k} on=${type === k} onClick=${() => { setType(k); setMore(false); }}>${v}<//>`)}</div>
    <div class="list-rows">${shown.map((x) => row(x))}</div>
    ${!shown.length ? html`<p class="muted" style="padding:16px 0">Everything of this kind is already in your plan.</p>` : null}
    ${list.length > shown.length ? html`<button type="button" class="btn soft" style="margin-top:14px" onClick=${() => setMore(true)}>Show more ideas</button>` : null}</section>`;
}
