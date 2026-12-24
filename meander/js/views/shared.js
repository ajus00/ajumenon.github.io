// A plan that came in a link: look through the days, then keep a copy.
import { html, useState, useEffect, Icon, Hero, Photo, plural } from '../ui.js?v=9d40cc79';
import { useStore, guideOf, importTrip } from '../store.js?v=9d40cc79';
import { planFrom } from '../link.js?v=9d40cc79';
import { schedule } from './plan.js?v=9d40cc79';
import { fmtDate, fmtRange, clockText, durText } from '../dates.js?v=9d40cc79';
import { go, openSheet } from '../nav.js?v=9d40cc79';

/** The name of a stop. A place from our guide opens its details. */
function Stop({ dest, item, p }) {
  const text = html`<b>${p.name}</b><small>${[p.area, durText(p.dur)].filter(Boolean).join(' · ')}</small>`;
  return item.p ? html`<button type="button" class="open-it" onClick=${() => openSheet('place', { dest, id: item.p })}>${text}</button>` : html`<div>${text}</div>`;
}

export function SharedPlan({ code }) {
  const s = useStore();
  const [plan, setPlan] = useState(null); // null while it is read, false when the link is damaged
  useEffect(() => {
    let on = true;
    planFrom(code).then((p) => on && setPlan(p), () => on && setPlan(false));
    return () => { on = false; };
  }, []);
  if (plan === null) return html`<div class="loading"><span class="spin" role="status" aria-label="Loading"></span></div>`;
  if (!plan) return html`<div class="band"><div class="empty"><${Icon} name="link" size=${40} /><h1 class="mid">This link didn’t open</h1><p>Part of it may have gone missing on the way. Ask for it again, or plan a trip of your own.</p><a class="btn" href="#explore">Plan a trip</a></div></div>`;

  const G = guideOf(plan);
  const d = s.index.find((x) => x.id === plan.dest);
  const days = schedule(plan, G);
  const stops = plan.days.reduce((n, x) => n + x.items.filter((i) => i.p || i.k === 'own').length, 0);
  const mine = s.trips.find((t) => t.from === plan.from);
  const keep = () => go(`trip-${mine ? mine.id : importTrip(plan)}`);
  const button = html`<button type="button" class="btn" onClick=${keep}>${mine ? 'Open my copy' : html`<${Icon} name="plus" size=${18} />Add to my trips`}</button>`;
  return html`
    <section class="trip-head shared-head"><div class="banner">${d ? html`<${Hero} dest=${d} eager />` : html`<span class="ph ph-none t-view"><${Icon} name="globe" size=${44} /></span>`}</div>
      <div class="trip-top"><div><p class="eyebrow">A plan for you</p><h1>${plan.name}</h1><p class="when"><span>${fmtRange(plan.start, plan.days.length)}</span><span>${plural(stops, 'stop')}</span></p></div>
        <div class="row-flex">${d ? html`<a class="btn soft" href=${`#go-${d.id}`}>Guide to ${d.name}</a>` : null}${button}</div></div></section>
    <div class="trip-body"><div class="in slim">
      <p class="note">${mine ? 'You already have this plan under My trips. Changes you make there stay yours.' : 'Add it to your trips to change it, see it on the map and take it along. Your copy is yours: nobody else sees what you change.'}</p>
      ${days.map((x) => html`<section class="day" key=${x.day.id} style=${`--day:${x.color}`} aria-label=${`Day ${x.i + 1}`}><div class="day-head"><div><p class="no"><i></i>${`Day ${x.i + 1}${x.date ? `, ${fmtDate(x.date, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}`}</p><h2>${x.day.title}</h2></div></div>
        <ol class="glance">${x.rows.map(({ item, p, at }) => html`<li key=${item.id}><time>${clockText(at)}</time><${Photo} small dest=${plan.dest} place=${{ ...p, id: item.p, img: item.p ? p.img : 0 }} /><${Stop} dest=${plan.dest} item=${item} p=${p} /></li>`)}</ol>
        ${x.rows.length ? null : html`<p class="blank">Nothing planned yet.</p>`}</section>`)}
      <p class="actions" style="margin-top:12px">${button}</p></div></div>`;
}
