// The list of trips and the saved places.
import { html, useRef, Icon, Hero, Menu, Photo, plural, toast, typeName } from '../ui.js?v=9d40cc79';
import { useStore, deleteTrip, duplicateTrip, importTrip, toggleSaved, useGuide, storageBlocked } from '../store.js?v=9d40cc79';
import { today, daysBetween, fmtRange, addDays } from '../dates.js?v=9d40cc79';
import { openSheet, go } from '../nav.js?v=9d40cc79';

/** "In 12 days", "Today is day 2" or nothing when there are no dates yet. */
export function countdown(t) {
  if (!t.start) return '';
  const n = daysBetween(today(), t.start);
  if (n > 1) return `In ${n} days`;
  if (n === 1) return 'Tomorrow';
  if (n > -t.days.length) return `Today is day ${1 - n}`;
  return 'Back home';
}

export function TripCard({ trip }) {
  const { index, trips } = useStore();
  const d = (index || []).find((x) => x.id === trip.dest);
  const stops = trip.days.reduce((n, x) => n + x.items.filter((i) => i.p || i.k === 'own').length, 0);
  const mine = trips.some((t) => t.id === trip.id);
  return html`<article class="tripcard"><${Hero} dest=${d} small />${countdown(trip) ? html`<span class="badge">${countdown(trip)}</span>` : null}
    ${mine ? html`<${Menu} class="round heart" label=${`More for ${trip.name}`} items=${[['copy', 'Duplicate', () => { duplicateTrip(trip.id); toast('Copied'); }], ['trash', 'Delete', () => deleteTrip(trip.id), true]]} />` : null}
    <div class="txt"><h3><a href=${`#trip-${trip.id}`}>${trip.name}</a></h3><p>${trip.start ? fmtRange(trip.start, trip.days.length) : plural(trip.days.length, 'day')} · ${plural(stops, 'stop')}${mine ? '' : ' · Shared with you'}</p></div></article>`;
}

export function Trips() {
  const { trips, shared } = useStore();
  const file = useRef();
  const t0 = today();
  const over = (t) => t.start && addDays(t.start, t.days.length) <= t0;
  const sort = (l) => [...l].sort((a, b) => (a.start || '9999').localeCompare(b.start || '9999'));
  const next = sort(trips.filter((t) => !over(t)));
  const past = sort(trips.filter(over)).reverse();
  const open = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const id = importTrip(JSON.parse(await f.text()));
      go(`trip-${id}`);
    } catch { toast('That file is not a trip backup from this app.'); }
  };
  const section = (title, list) => (list.length ? html`<div style="margin-bottom:48px"><h2 class="mid" style="margin-bottom:20px">${title}</h2><div class="trips">${list.map((t) => html`<${TripCard} key=${t.id} trip=${t} />`)}</div></div>` : null);
  return html`<section class="band"><div class="wrap">
    <div class="split-head"><div><h1>My trips</h1>${storageBlocked() ? html`<p class="err-line">This browser isn’t letting the page save. Download a backup of your trip before you close it.</p>` : null}</div>
      <div class="row-flex"><button type="button" class="btn soft" onClick=${() => file.current.click()}><${Icon} name="upload" />Open a backup</button><button type="button" class="btn" onClick=${() => openSheet('new')}><${Icon} name="plus" />New trip</button></div>
      <input ref=${file} type="file" accept=".json,application/json" hidden onChange=${open} /></div>
    ${!trips.length && !shared.length ? html`<div class="empty"><${Icon} name="map" size=${40} /><h2>No trips yet</h2><p>Choose a place and a number of days, and your first plan is ready in a moment.</p><button type="button" class="btn" onClick=${() => openSheet('new')}>Plan a trip</button></div>` : null}
    ${section(past.length || shared.length ? 'Coming up' : '', next)}${section('Shared with you', shared)}${section('Been there', past)}
  </div></section>`;
}

export function Saved() {
  const { saved, index } = useStore();
  const groups = Object.entries(saved).filter(([, l]) => l.length).map(([id, l]) => [(index || []).find((d) => d.id === id), l]).filter(([d]) => d);
  return html`<section class="band"><div class="wrap"><div class="split-head"><div><h1>Saved places</h1><p>Hearts from the guides. When you plan a trip there, these go in first.</p></div></div>
    ${groups.length ? html`<div class="stack" style="gap:56px">${groups.map(([d, l]) => html`<${SavedGroup} key=${d.id} d=${d} list=${l} />`)}</div>`
      : html`<div class="empty"><${Icon} name="heart" size=${40} /><h2>Nothing saved yet</h2><p>Press the heart on any place in a guide to keep it here.</p><a class="btn" href="#explore">Browse the guides</a></div>`}</div></section>`;
}

function SavedGroup({ d, list }) {
  const { guide } = useGuide(d.id);
  return html`<section><div class="split-head" style="margin-bottom:8px"><h2 class="mid">${d.name}</h2><button type="button" class="btn small" onClick=${() => openSheet('new', { dest: d })}>Plan ${d.name}</button></div>
    <div class="list-rows">${guide ? list.map((id) => guide.byId[id]).filter(Boolean).map((p) => html`<div class="mini" key=${p.id}><${Photo} small dest=${d.id} place=${p} /><button type="button" class="open-it" onClick=${() => openSheet('place', { dest: d.id, id: p.id })}><h4>${p.name}</h4><p>${typeName(p.type)} · ${p.area}</p></button><button type="button" class="round" aria-label=${`Remove ${p.name}`} onClick=${() => toggleSaved(d.id, p.id)}><${Icon} name="x" /></button></div>`) : html`<div class="loading" style="min-height:80px"><span class="spin"></span></div>`}</div></section>`;
}
