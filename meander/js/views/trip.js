// The trip page: title, dates, tabs, and the screen behind each tab.
import { html, useState, useEffect, useRef, Icon, Hero, Menu, EditText, plural, toast } from '../ui.js?v=9d40cc79';
import { useStore, useGuide, findTrip, guideOf, updateTrip, deleteTrip, duplicateTrip } from '../store.js?v=9d40cc79';
import { fmtRange } from '../dates.js?v=9d40cc79';
import { countdown } from './trips.js?v=9d40cc79';
import { Plan } from './plan.js?v=9d40cc79';
import { Bookings, Budget } from './money.js?v=9d40cc79';
import { Prepare } from './prepare.js?v=9d40cc79';
import { saveBackup } from '../export.js?v=9d40cc79';
import { openSheet, go } from '../nav.js?v=9d40cc79';
import { CLAUDE } from '../host.js?v=9d40cc79';

const TABS = [['plan', 'Plan', 'route'], ['map', 'Map', 'map'], ['bookings', 'Bookings', 'ticket'], ['budget', 'Budget', 'wallet'], ['prepare', 'Prepare', 'check']];

export function Trip({ id, sub }) {
  const s = useStore();
  const trip = findTrip(id);
  const { guide, error } = useGuide(trip && !trip.guide ? trip.dest : null);
  const [late, setLate] = useState(false);
  useEffect(() => { const t = setTimeout(() => setLate(true), 9000); return () => clearTimeout(t); }, []);
  const tabs = useRef();
  useEffect(() => { const el = tabs.current && tabs.current.querySelector('[aria-current=page]'); if (el) tabs.current.scrollTo({ left: el.offsetLeft - (tabs.current.clientWidth - el.offsetWidth) / 2 }); }, [sub, !!trip]);
  const [tune, setTune] = useState(() => { try { return sessionStorage.getItem('fresh') === id; } catch { return false; } });
  if (!trip) {
    const maybe = !late && s.cloud !== 'on' && window.claude && window.claude.use;
    return maybe ? html`<div class="loading"><div class="stack" style="justify-items:center"><span class="spin"></span><p>Looking for this trip</p></div></div>`
      : html`<div class="band"><div class="empty"><${Icon} name="map" size=${40} /><h1 class="mid">This trip isn’t here</h1><p>${CLAUDE ? 'It may have been deleted, or it was made on another device and never shared.' : 'It may have been deleted, or it was made in another browser. Trips stay in the browser they were made in.'}</p><a class="btn" href="#trips">My trips</a></div></div>`;
  }
  const G = guideOf(trip) || guide;
  if (!G && trip.dest && !error) return html`<div class="loading"><span class="spin" role="status" aria-label="Loading"></span></div>`;
  const d = s.index.find((x) => x.id === trip.dest);
  const tab = TABS.some(([k]) => k === sub) ? sub : 'plan';
  const mine = s.trips.some((t) => t.id === id);
  const closeTune = () => { setTune(false); try { sessionStorage.removeItem('fresh'); } catch { /* nothing to clear */ } };
  const count = countdown(trip);
  const menu = [
    G ? ['tune', 'Plan it again', () => { go(`trip-${id}`); setTune(true); }] : null,
    ['calendar', 'Change dates', () => openSheet('dates', { trip: id })],
    ['users', 'Who’s coming', () => openSheet('people', { trip: id })],
    ['copy', 'Duplicate', () => { go(`trip-${duplicateTrip(id)}`); toast('This is the copy'); }],
    ['download', 'Save a backup', () => saveBackup(trip)],
    mine ? ['trash', 'Delete trip', () => { deleteTrip(id); go('trips'); }, true] : null,
  ];
  return html`
    <section class=${`trip-head ${tab === 'plan' ? '' : 'compact'}`}><div class="banner">${d ? html`<${Hero} dest=${d} eager />` : html`<span class="ph ph-none t-view"><${Icon} name="globe" size=${44} /></span>`}${count ? html`<span class="count">${count}</span>` : null}</div>
      <div class="trip-top"><div><${EditText} tag="h1" label="Rename this trip" value=${trip.name} onSave=${(name) => updateTrip(id, (t) => { t.name = name; })} />
        <p class="when"><button type="button" class="link" onClick=${() => openSheet('dates', { trip: id })}><${Icon} name="calendar" size=${18} />${trip.start ? fmtRange(trip.start, trip.days.length) : `${plural(trip.days.length, 'day')}, add your dates`}</button>
          <button type="button" class="link" onClick=${() => openSheet('people', { trip: id })}><${Icon} name="users" size=${18} />${plural(trip.people.length, 'traveller')}</button>
          <${Saving} s=${s} shared=${trip.shared} /></p></div>
        <div class="row-flex trip-acts">${CLAUDE ? html`<button type="button" class="btn soft" onClick=${() => openSheet('ask', { trip: id })}><${Icon} name="spark" size=${18} />Ask Claude</button>` : null}
          <button type="button" class="btn" onClick=${() => openSheet('share', { trip: id })}><${Icon} name="share" size=${18} />Share</button><${Menu} label="More for this trip" items=${menu} class="round filled" /></div></div></section>
    <nav class="trip-tabs" aria-label="This trip"><div ref=${tabs}>${TABS.map(([k, name, icon]) => html`<a key=${k} class=${`tab-${k}`} href=${`#trip-${id}${k === 'plan' ? '' : `-${k}`}`} aria-current=${tab === k ? 'page' : null}><${Icon} name=${icon} size=${18} />${name}</a>`)}
      ${d ? html`<a href=${`#go-${trip.dest}`}><${Icon} name="compass" size=${18} />Guide</a>` : null}</div></nav>
    <div class="trip-body">${tab === 'plan' || tab === 'map' ? html`<div class="in"><${Plan} trip=${trip} G=${G} onlyMap=${tab === 'map'} tune=${tune} closeTune=${closeTune} /></div>`
      : tab === 'bookings' ? html`<div class="in slim"><${Bookings} trip=${trip} G=${G} /></div>`
        : tab === 'budget' ? html`<div class="in slim"><${Budget} trip=${trip} G=${G} /></div>`
          : html`<div class="in slim"><${Prepare} trip=${trip} G=${G} /></div>`}</div>`;
}

function Saving({ s, shared }) {
  const [icon, text] = s.cloud === 'on' ? ['check', shared ? 'Saved and shared' : 'Saved to your account'] : s.cloud === 'error' ? ['alert', 'Saved on this device only'] : ['check', 'Saved on this device'];
  return html`<span class="small row-flex" style="gap:6px;display:inline-flex"><${Icon} name=${icon} size=${16} />${text}</span>`;
}
