// One place: picture, why it is worth it, a tip, the facts, and ways to put it in a plan.
import { html, useState, useEffect, Icon, Photo, Sheet, mapsPlace, typeName, toast } from '../ui.js?v=9d40cc79';
import { useStore, useGuide, guideOf, findTrip } from '../store.js?v=9d40cc79';
import { durText, fmtDate, seasonText } from '../dates.js?v=9d40cc79';
import { km, leg } from '../geo.js?v=9d40cc79';
import { usedIn, addPlace, toggleIdea, dateOf, swapItem } from '../tripops.js?v=9d40cc79';
import { costText, hoursText, closedText, slotText, bookText, Heart } from '../parts.js?v=9d40cc79';
import { openSheet, closeSheet } from '../nav.js?v=9d40cc79';

let credits = null;
export function useCredits() {
  const [c, setC] = useState(credits);
  useEffect(() => { if (!credits) fetch('data/credits.json').then((r) => r.json()).then((x) => { credits = x; setC(x); }).catch(() => {}); }, []);
  return c || {};
}

export function PhotoCredit({ dest, place }) {
  const c = useCredits()[`${dest}/${place.id}`];
  return html`<figcaption>${place.dish ? 'The photo shows the kind of thing to expect, not this exact place. ' : ''}${c ? html`Photo: <a href=${c[3]} target="_blank" rel="noopener">${c[0]}</a>, ${c[2] ? html`<a href=${c[2]} target="_blank" rel="noopener">${c[1]}</a>` : c[1]}` : ''}</figcaption>`;
}

export function PlaceFacts({ p, cur }) {
  const { prefs, rates } = useStore();
  return html`<div class="quick">
    ${p.dur ? html`<div><b>${p.type === 'trip' ? (p.dur > 1200 ? 'A night or more' : durText(p.dur)) : durText(p.dur)}</b><span>${p.type === 'trip' ? 'Door to door' : 'Time to allow'}</span></div>` : null}
    <div><b>${hoursText(p)}</b><span>${closedText(p)}</span></div>
    ${p.cost != null ? html`<div><b>${costText(p.cost, cur, prefs, rates)}</b><span>${['food', 'cafe', 'bar'].includes(p.type) ? 'Per person, roughly' : 'Per person'}</span></div>` : null}
    <div><b>${slotText(p)}</b><span>Best time of day</span></div>
    ${p.season ? html`<div><b>${seasonText(p.season)}</b><span>Season</span></div>` : null}
    ${p.book ? html`<div><b>${bookText(p)}</b><span>${p.book === 2 ? 'It sells out or needs a time slot' : 'Mostly for busy months'}</span></div>` : null}</div>`;
}

/** props: dest (guide id) or trip (trip id), id (place), day (the day to add to), swap (item id to replace) */
export function PlaceSheet({ dest, trip: tripId, id, day = null, swap = null }) {
  const s = useStore();
  const loaded = useGuide(dest);
  const trip = tripId ? findTrip(tripId) : null;
  const g = trip ? guideOf(trip) || loaded.guide : loaded.guide;
  const p = g && g.byId[id];
  const options = trip ? [trip] : s.trips.filter((t) => t.dest === dest);
  const [pick, setPick] = useState(options.length ? options[0].id : '');
  const chosen = findTrip(pick) || null;
  const [to, setTo] = useState(day == null ? 0 : day);
  if (!p) return html`<${Sheet} title="One moment" onClose=${closeSheet}><div class="loading" style="min-height:200px"><span class="spin"></span></div><//>`;
  const used = chosen ? usedIn(chosen) : new Set();
  const at = chosen ? chosen.days.findIndex((x) => x.items.some((i) => i.p === id)) : -1;
  const near = p.type === 'trip' ? [] : g.places.filter((x) => x.id !== id && x.type !== 'trip' && km(p, x) < 1.6).sort((a, b) => km(p, a) - km(p, b)).slice(0, 4);
  const add = () => {
    if (swap && chosen) swapItem(chosen.id, swap, id);
    else addPlace(chosen.id, Math.min(to, chosen.days.length - 1), id);
    closeSheet();
  };
  const place = { ...p, img: g.own ? 0 : p.img };
  return html`<${Sheet} title=${p.name} onClose=${closeSheet} foot=${chosen ? html`
      ${at >= 0 ? html`<span class="badge must grow" style="flex:none;margin-right:auto"><${Icon} name="check" size=${16} />In your plan, day ${at + 1}</span>` : null}
      ${swap ? html`<button type="button" class="btn" onClick=${add}>Swap it in</button>` : at >= 0 ? null : html`
        ${options.length > 1 ? html`<select aria-label="Trip" style="width:auto;flex:1 1 150px" value=${pick} onChange=${(e) => { setPick(e.target.value); setTo(0); }}>${options.map((t) => html`<option value=${t.id}>${t.name}</option>`)}</select>` : null}
        <select aria-label="Day" style="width:auto;flex:1 1 150px" value=${String(to)} onChange=${(e) => setTo(+e.target.value)}>${chosen.days.map((x, i) => html`<option value=${String(i)}>Day ${i + 1}${dateOf(chosen, i) ? `, ${fmtDate(dateOf(chosen, i))}` : ''}</option>`)}</select>
        <button type="button" class="btn" onClick=${add}>Add to day ${to + 1}</button>`}`
    : html`<button type="button" class="btn" onClick=${() => { closeSheet(); openSheet('new', { dest: s.index.find((x) => x.id === dest) }); }}>Plan a trip to ${g.name}</button>`}>
    ${place.img ? html`<figure class="lead-ph"><${Photo} dest=${g.id} place=${place} alt=${p.name} eager /><${PhotoCredit} dest=${g.id} place=${place} /></figure>` : null}
    <p class="small">${typeName(p.type)} · ${p.area}${p.must === 3 ? ' · Must-see' : ''}</p>
    <p class="lead" style="margin-top:6px">${p.blurb}</p>
    ${p.tip ? html`<p class="note" style="margin-top:16px"><b>Tip.</b> ${p.tip}</p>` : null}
    <${PlaceFacts} p=${p} cur=${g.cur} />
    <div class="row-flex">
      <a class="btn soft" href=${mapsPlace(p, g.own ? g.name : `${p.area} ${g.name}`)} target="_blank" rel="noopener"><${Icon} name="pin" size=${18} />Open in Google Maps</a>
      ${g.own ? null : html`<${SaveButton} dest=${g.id} place=${p} />`}
      ${trip && at < 0 ? html`<button type="button" class="btn soft" onClick=${() => { toggleIdea(trip.id, id); toast((trip.ideas || []).includes(id) ? 'Removed from ideas' : 'Kept in your ideas'); }}><${Icon} name="bulb" size=${18} />${(trip.ideas || []).includes(id) ? 'Remove from ideas' : 'Keep as an idea'}</button>` : null}</div>
    ${near.length ? html`<h3 style="margin:28px 0 4px">Close by</h3><div class="list-rows">${near.map((x) => { const l = leg(p, x, g.move); return html`<div class="mini" key=${x.id}><${Photo} small dest=${g.id} place=${{ ...x, img: g.own ? 0 : x.img }} /><button type="button" class="open-it" onClick=${() => { closeSheet(); openSheet('place', { dest, trip: tripId, id: x.id, day }); }}><h4>${x.name}</h4><p>${typeName(x.type)} · ${l.min < 2 ? 'next door' : `${l.min} min ${l.walk ? 'walk' : 'away'}`}</p></button>${used.has(x.id) ? html`<span class="badge must">Planned</span>` : html`<${Heart} dest=${g.id} place=${x} class="round" />`}</div>`; })}</div>` : null}
  <//>`;
}

function SaveButton({ dest, place }) {
  const { saved } = useStore();
  const on = (saved[dest] || []).includes(place.id);
  return html`<span class="save-wrap"><${Heart} dest=${dest} place=${place} class="round filled heart-line" /><span class="small">${on ? 'Saved' : 'Save'}</span></span>`;
}
