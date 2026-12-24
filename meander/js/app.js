// Entry point: loads what was saved, draws the shell and picks the screen for the current address.
import { html, render, useEffect, useRef, Icon, Toasts } from './ui.js?v=9d40cc79';
import { MORE } from './host.js?v=9d40cc79';
import { useStore, useGuide, findTrip, guideOf, loadLocal, loadIndex, connect } from './store.js?v=9d40cc79';
import { useRoute, useSheets, openSheet, keep, putBack } from './nav.js?v=9d40cc79';
import { Explore, Surprise } from './views/explore.js?v=9d40cc79';
import { Trips, Saved } from './views/trips.js?v=9d40cc79';
import { NewTrip } from './create.js?v=9d40cc79';
import { Guide } from './views/guide.js?v=9d40cc79';
import { PlaceSheet } from './views/place.js?v=9d40cc79';
import { Trip } from './views/trip.js?v=9d40cc79';
import { SharedPlan } from './views/shared.js?v=9d40cc79';
import { StopSheet, AddSheet, NoteSheet, DatesSheet } from './views/stop.js?v=9d40cc79';
import { BookingSheet, ExpenseSheet, PeopleSheet } from './views/money.js?v=9d40cc79';
import { ShareSheet } from './views/share.js?v=9d40cc79';
import { AskSheet, AnywhereSheet } from './views/ask.js?v=9d40cc79';
import { Credits, SettingsSheet, BigText } from './views/info.js?v=9d40cc79';

const SHEETS = {
  new: NewTrip, surprise: Surprise, place: PlaceSheet, stop: StopSheet, add: AddSheet, note: NoteSheet, dates: DatesSheet, booking: BookingSheet, expense: ExpenseSheet, people: PeopleSheet,
  share: ShareSheet, ask: AskSheet, anywhere: AnywhereSheet, settings: SettingsSheet, big: BigText,
};

const TABS = [['explore', 'Explore', 'compass'], ['trips', 'My trips', 'map'], ['saved', 'Saved', 'heart']];

function parse(route) {
  let m = /^go-([a-z0-9]+)$/.exec(route);
  if (m) return { view: 'guide', id: m[1], tab: 'explore' };
  m = /^trip-([a-z0-9]+)(?:-([a-z]+))?$/.exec(route);
  if (m) return { view: 'trip', id: m[1], sub: m[2] || 'plan', tab: 'trips' };
  m = /^plan=([\w-]+)/.exec(route);
  if (m) return { view: 'plan', id: m[1], tab: 'trips' };
  if (['trips', 'saved', 'credits'].includes(route)) return { view: route, tab: route };
  return { view: 'explore', tab: 'explore' };
}

const TITLES = { trips: 'My trips', saved: 'Saved places', credits: 'Credits', plan: 'A plan for you' };
/** What the browser tab says. */
function titleOf(r, s) {
  const name = r.view === 'guide' ? (s.index || []).find((d) => d.id === r.id) : r.view === 'trip' ? findTrip(r.id) : { name: TITLES[r.view] };
  return name && name.name ? `${name.name} · Meander` : 'Meander trip planner';
}

function App() {
  const s = useStore();
  const route = useRoute();
  const sheets = useSheets();
  const r = parse(route);
  const seen = useRef('');
  const key = r.view + (r.id || '');
  useEffect(() => {
    // A new screen starts at the top. Moving between the tabs of one trip keeps the place.
    if (seen.current && seen.current !== key) scrollTo(0, 0);
    seen.current = key;
  }, [key]);
  const title = titleOf(r, s);
  useEffect(() => { document.title = title; }, [title]);
  const here = (t) => (r.tab === t ? 'page' : null);
  // A dialog about a trip waits for that trip’s guide, which matters when a reload puts the dialog back.
  const about = sheets.map(({ props }) => props.trip && findTrip(props.trip)).find(Boolean);
  useGuide(about && !about.guide ? about.dest : null);
  const canShow = ({ props }) => s.index && (!props.trip || !!guideOf(findTrip(props.trip)));
  return html`
    <header class="nav"><a class="brand" href="#explore"><${Mark} />Meander</a>
      <nav class="links" aria-label="Main">${TABS.map(([id, name]) => html`<a key=${id} href=${`#${id}`} aria-current=${here(id)}>${name}</a>`)}</nav>
      <div class="end"><button type="button" class="round" aria-label="Settings" onClick=${() => openSheet('settings')}><${Icon} name="tune" /></button>
        <button type="button" class="btn" onClick=${() => openSheet('new')}><${Icon} name="plus" size=${18} />New trip</button></div></header>
    <main>${s.loadError ? html`<div class="band"><div class="empty"><${Icon} name="alert" size=${36} /><h2>The guides didn’t load</h2><p>Check your connection. Your trips are safe.</p><button type="button" class="btn" onClick=${loadIndex}>Try again</button></div></div>`
      : !s.index ? html`<div class="loading"><span class="spin" role="status" aria-label="Loading"></span></div>`
        : r.view === 'guide' ? html`<${Guide} id=${r.id} key=${r.id} />`
          : r.view === 'trip' ? html`<${Trip} id=${r.id} sub=${r.sub} key=${r.id} />`
            : r.view === 'plan' ? html`<${SharedPlan} code=${r.id} key=${r.id} />`
              : r.view === 'trips' ? html`<${Trips} />`
                : r.view === 'saved' ? html`<${Saved} />`
                  : r.view === 'credits' ? html`<${Credits} />` : html`<${Explore} />`}</main>
    ${r.view === 'trip' ? null : html`<footer class="foot"><span>Meander. Guides checked in December 2026; prices and hours change, so check before you go.</span><span class="ends"><a href="#credits">Photo and map credits</a>${MORE ? html`<a href=${MORE[0]}>${MORE[1]}</a>` : null}</span></footer>`}
    <nav class="tabs" aria-label="Main">${TABS.map(([id, name, icon]) => html`<a key=${id} href=${`#${id}`} aria-current=${here(id)}><${Icon} name=${icon} size=${22} />${name}</a>`)}
      <button type="button" onClick=${() => openSheet('new')}><${Icon} name="plus" size=${22} />New trip</button></nav>
    ${sheets.filter(canShow).map(({ kind, props, key: k }) => { const S = SHEETS[kind]; return S ? html`<${S} key=${k} ...${props} />` : null; })}
    <${Toasts} />`;
}

/** The brand mark: a winding path between two stops. */
function Mark() {
  return html`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M5 19c7 0 2-7 8-7s1-7 6-7" /><circle cx="5" cy="19" r="2.1" fill="currentColor" stroke="none" /><circle cx="19" cy="5" r="2.1" fill="currentColor" stroke="none" /></svg>`;
}

function start(before) {
  loadLocal();
  putBack(before);
  loadIndex();
  const root = document.getElementById('app');
  root.textContent = '';
  render(html`<${App} />`, root);
  connect();
}

// Trips are saved as you go. When a new version of the page reloads it, open dialogs and half-typed text come back too.
const hot = window.claude && window.claude.hot;
if (hot && hot.snapshot) hot.snapshot(keep);
if (hot && hot.ready) hot.ready(start);
else start(hot && hot.data);
