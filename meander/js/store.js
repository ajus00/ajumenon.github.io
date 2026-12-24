// App state, saving on this device, and syncing through the page's own database when it is available.
import { useState, useEffect } from './vendor/preact-htm.js?v=9d40cc79';
import { makePlan, prepare, newId, dayTitle, dayContext } from './plan.js?v=9d40cc79';
import { convert, toast } from './ui.js?v=9d40cc79';

const KEY = 'meander-v1';

const CURRENCY = {
  US: 'USD', GB: 'GBP', JP: 'JPY', CH: 'CHF', TR: 'TRY', AU: 'AUD', CA: 'CAD', SG: 'SGD', KR: 'KRW', ZA: 'ZAR', TH: 'THB', ID: 'IDR', BR: 'BRL', MX: 'MXN', IN: 'INR', DK: 'DKK', SE: 'SEK', NO: 'NOK',
  NZ: 'NZD', HK: 'HKD', CN: 'CNY', PL: 'PLN', MY: 'MYR', PH: 'PHP', IL: 'ILS', CZ: 'CZK', HU: 'HUF', RO: 'RON', IS: 'ISK', MA: 'MAD', PE: 'PEN',
};
const EURO = 'AT BE BG CY DE EE ES FI FR GR HR IE IT LT LU LV MT NL PT SI SK'.split(' ');

// The time zone tells better than the language where someone lives: many people set their device to English.
function regionOfZone() {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const zones = (r) => { const l = new Intl.Locale(`und-${r}`); return (l.getTimeZones ? l.getTimeZones() : l.timeZones) || []; };
    return [...Object.keys(CURRENCY), ...EURO].find((r) => zones(r).includes(zone));
  } catch {
    return undefined;
  }
}

function homeCurrency() {
  try {
    const r = regionOfZone() || new Intl.Locale(navigator.language).maximize().region;
    return EURO.includes(r) ? 'EUR' : CURRENCY[r] || 'USD';
  } catch {
    return 'USD';
  }
}

let state = { index: null, rates: null, checked: '', trips: [], gone: {}, saved: {}, prefs: { cur: homeCurrency() }, shared: [], cloud: 'off', me: null, loadError: false };
const listeners = new Set();

export const get = () => state;
function set(patch) {
  state = { ...state, ...patch };
  listeners.forEach((f) => f());
}

/** Re-render a component whenever the state changes. */
export function useStore() {
  const [, setSeen] = useState(state);
  useEffect(() => {
    const f = () => setSeen(state);
    listeners.add(f);
    f(); // The state may have changed between the first drawing and now.
    return () => listeners.delete(f);
  }, []);
  return state;
}

/* ---------- Saving on this device ---------- */

let blocked = false;
function saveLocal() {
  try {
    localStorage.setItem(KEY, JSON.stringify({ trips: state.trips, gone: state.gone, saved: state.saved, prefs: state.prefs }));
  } catch {
    blocked = true;
  }
}
export const storageBlocked = () => blocked;

export function loadLocal() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) set({ trips: Array.isArray(s.trips) ? s.trips : [], gone: s.gone || {}, saved: s.saved || {}, prefs: { ...state.prefs, ...(s.prefs || {}) } });
  } catch {
    blocked = true;
  }
}

/* ---------- Guides ---------- */

const guides = new Map();
const waiting = new Map();

export async function loadIndex() {
  try {
    const r = await fetch('data/index.json');
    if (!r.ok) throw new Error(String(r.status));
    const x = await r.json();
    set({ index: x.places, rates: x.rates, checked: x.checked, loadError: false });
  } catch {
    set({ loadError: true });
  }
}

export function loadGuide(id) {
  if (guides.has(id)) return Promise.resolve(guides.get(id));
  if (!waiting.has(id)) {
    waiting.set(id, fetch(`data/${encodeURIComponent(id)}.json`).then((r) => {
      if (!r.ok) throw new Error(`Guide ${id}: ${r.status}`);
      return r.json();
    }).then((g) => {
      guides.set(id, prepare(g));
      waiting.delete(id);
      return g;
    }, (e) => { waiting.delete(id); throw e; }));
  }
  return waiting.get(id);
}

/** { guide, error } for a destination id. */
export function useGuide(id) {
  const [s, setS] = useState(() => ({ id, guide: guides.get(id) || null, error: false }));
  useEffect(() => {
    let live = true;
    if (!id) return undefined;
    if (guides.has(id)) setS({ id, guide: guides.get(id), error: false });
    else {
      setS({ id, guide: null, error: false });
      loadGuide(id).then((g) => live && setS({ id, guide: g, error: false }), () => live && setS({ id, guide: null, error: true }));
    }
    return () => { live = false; };
  }, [id]);
  return s.id === id ? s : { guide: guides.get(id) || null, error: false };
}

/** The guide behind a trip: one of ours, or one that Claude wrote for this trip. */
const own = new WeakMap();
export function guideOf(trip) {
  if (!trip) return null;
  if (trip.guide) {
    if (!own.has(trip.guide)) own.set(trip.guide, prepare({ ...trip.guide, own: true }));
    return own.get(trip.guide);
  }
  return guides.get(trip.dest) || null;
}

/* ---------- Trips ---------- */

const stamp = () => Date.now();
export const findTrip = (id) => state.trips.find((t) => t.id === id) || state.shared.find((t) => t.id === id) || null;

const undoStack = new Map();

/** Change a trip. fn receives a copy it may edit freely. */
export function updateTrip(id, fn, { say, undo = !!say } = {}) {
  const old = findTrip(id);
  if (!old) return;
  const next = structuredClone(old);
  fn(next);
  next.updated = stamp();
  if (undo) undoStack.set(id, old);
  putTrip(next);
  if (say) toast(say, undo ? { undo: () => putTrip({ ...old, updated: stamp() }) } : {});
}

function putTrip(trip) {
  const mine = state.trips.some((t) => t.id === trip.id);
  if (mine) set({ trips: state.trips.map((t) => (t.id === trip.id ? trip : t)) });
  else if (state.shared.some((t) => t.id === trip.id)) set({ shared: state.shared.map((t) => (t.id === trip.id ? trip : t)) });
  else set({ trips: [trip, ...state.trips] });
  saveLocal();
  queueTrip(trip.id);
}

/** What one unit of a currency is worth in US dollars. The planner compares prices in dollars. */
export const usdPer = (cur) => convert(1, cur, 'USD', state.rates) || 1;

export const optionsOf = (t) => ({ days: t.days.length, start: t.start, pace: t.pace, likes: t.likes, who: t.who, budget: t.budget, must: t.must || [], skip: t.skip || [], seed: t.seed || 0 });

/** Make a trip with a full starter itinerary and return its id. */
export function createTrip(G, o) {
  const must = o.must || state.saved[G.id] || [];
  const opts = { days: o.days, start: o.start || null, pace: o.pace || 'balanced', likes: o.likes || [], who: o.who || 'couple', budget: o.budget || 'mid', must, seed: 0 };
  const plan = o.blank ? { days: Array.from({ length: o.days }, () => ({ id: newId('d'), base: null, title: 'A day of your own', items: [] })), left: [] } : makePlan(G, opts, usdPer(G.cur));
  const trip = {
    id: newId('t'), dest: G.own ? null : G.id, name: o.name || G.name, start: opts.start, pace: opts.pace, likes: opts.likes, who: opts.who, budget: opts.budget, must, seed: 0,
    people: o.people || (opts.who === 'solo' ? ['Me'] : ['Me', opts.who === 'couple' ? 'Partner' : 'Friend']),
    days: plan.days, ideas: [], bookings: [], expenses: [], packing: null, tasks: {}, ownTasks: [], notes: '', created: stamp(), updated: stamp(),
    ...(G.own ? { guide: strip(G) } : {}),
  };
  putTrip(trip);
  return trip.id;
}

const strip = ({ byId, own: _own, ...g }) => g;

/** Stands in for a guide where there is none: a name and a currency, and no places. */
export const emptyGuide = (name) => ({ id: null, own: true, none: true, name, country: '', region: '', lat: null, lng: null, tz: null, cur: state.prefs.cur, places: [], eat: [], tips: [], now: [], bases: null, best: null, dine: 1140, move: 'metro' });

/** Plan the whole trip again with new wishes. Booked stops and your own additions are kept where they are. */
export function rebuildTrip(id, patch = {}, say = 'Planned again') {
  const trip = findTrip(id);
  const G = guideOf(trip);
  if (!trip || !G) return;
  updateTrip(id, (t) => {
    Object.assign(t, patch);
    const keep = t.days.map((d) => d.items.filter((i) => i.booked || (!i.p && i.k !== 'meal')));
    const kept = new Set(keep.flat().map((i) => i.p).filter(Boolean));
    const plan = makePlan(G, { ...optionsOf(t), skip: [...(t.skip || []), ...kept] }, usdPer(G.cur));
    t.days = plan.days.map((d, i) => {
      const old = trip.days[i];
      const items = keep[i] && keep[i].length ? mergeKept(d.items, keep[i]) : d.items;
      return { ...d, id: old ? old.id : d.id, note: old ? old.note : '', items };
    });
  }, { say });
}

function mergeKept(items, kept) {
  const out = items.slice(0, Math.max(1, items.length - kept.length));
  kept.forEach((k) => {
    const at = k.fix == null ? out.length : out.findIndex((i) => i.fix != null && i.fix > k.fix);
    out.splice(at < 0 ? out.length : at, 0, k);
  });
  return out;
}

/** Change dates and length. Stops from removed days go to the ideas list. */
export function setDates(id, start, n) {
  const G = guideOf(findTrip(id));
  updateTrip(id, (t) => {
    t.start = start || null;
    while (t.days.length > n) t.ideas = [...(t.ideas || []), ...t.days.pop().items.filter((i) => i.p).map((i) => i.p)];
    while (t.days.length < n) {
      const last = t.days[t.days.length - 1];
      t.days.push({ id: newId('d'), base: last ? last.base : null, title: 'A free day', items: [] });
    }
    t.ideas = [...new Set(t.ideas || [])];
    if (G) t.days.forEach((d, i) => { if (!d.named) d.title = dayTitle(d.items, G, dayContext(G, { ...optionsOf(t), ...d }, i)); });
  }, { say: 'Dates changed' });
}

export function deleteTrip(id) {
  const old = state.trips.find((t) => t.id === id);
  if (!old) return;
  set({ trips: state.trips.filter((t) => t.id !== id), gone: { ...state.gone, [id]: stamp() } });
  saveLocal();
  removeRemote(old);
  toast(`Deleted ${old.name}`, {
    undo: () => {
      const { [id]: _gone, ...gone } = state.gone;
      set({ gone });
      putTrip({ ...old, updated: stamp() });
    },
  });
}

export function duplicateTrip(id) {
  const t = structuredClone(findTrip(id));
  t.id = newId('t');
  t.name = `${t.name} copy`;
  delete t.shared;
  t.created = t.updated = stamp();
  putTrip(t);
  return t.id;
}

export function importTrip(t) {
  if (!t || !Array.isArray(t.days) || !t.name) throw new Error('This file is not a trip from this app.');
  const trip = { people: ['Me'], bookings: [], expenses: [], tasks: {}, ownTasks: [], ideas: [], likes: [], pace: 'balanced', ...t, id: newId('t'), created: stamp(), updated: stamp() };
  delete trip.shared;
  putTrip(trip);
  return trip.id;
}

/* ---------- Saved places and preferences ---------- */

export const isSaved = (dest, id) => (state.saved[dest] || []).includes(id);
export function toggleSaved(dest, id) {
  const list = state.saved[dest] || [];
  const next = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
  set({ saved: { ...state.saved, [dest]: next }, savedAt: stamp() });
  saveLocal();
  queuePrefs();
}
export function setPref(patch) {
  set({ prefs: { ...state.prefs, ...patch }, savedAt: stamp() });
  saveLocal();
  queuePrefs();
}

/* ---------- Syncing ----------
   Every trip is its own document in the reader's private space. A trip that is shared also lives in the shared collection "trips".
   The newest edit wins, and nothing is written before the first answer from the server has arrived. */

let db = null;
let uid = null;
let live = false;
const jobs = new Map();
const mine = () => db.collection(`data/users/${uid}`);
const pack = (t) => JSON.parse(JSON.stringify(t));

function queue(key, write, wait = 900) {
  if (!live) return;
  const j = jobs.get(key) || {};
  clearTimeout(j.timer);
  j.write = write;
  j.timer = setTimeout(() => run(key), wait);
  jobs.set(key, j);
}
async function run(key) {
  const j = jobs.get(key);
  if (!j || j.busy) { if (j) j.again = true; return; }
  j.busy = true;
  try {
    await j.write();
    if (state.cloud !== 'on') set({ cloud: 'on' });
  } catch {
    set({ cloud: 'error' });
  }
  j.busy = false;
  if (j.again) { j.again = false; run(key); }
}

function queueTrip(id) {
  queue(`trip:${id}`, async () => {
    const t = findTrip(id);
    if (!t) return;
    if (state.trips.some((x) => x.id === id)) await mine().doc(`trip-${id}`).set(pack(t));
    if (t.shared) await db.collection('trips').doc(id).set(pack(t));
  });
}
function queuePrefs() {
  queue('prefs', () => mine().doc('prefs').set({ kind: 'prefs', saved: state.saved, prefs: state.prefs, updated: state.savedAt || stamp() }));
}
function removeRemote(t) {
  if (!live) return;
  queue(`trip:${t.id}`, async () => {
    if (findTrip(t.id)) return;
    await mine().doc(`trip-${t.id}`).set({ id: t.id, gone: true, updated: stamp() });
    if (t.shared && t.by === uid) await db.collection('trips').doc(t.id).delete();
  }, 100);
}

export async function connect() {
  if (!window.claude || !window.claude.use) return;
  const [d, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
  if (!d || !user) return;
  try { uid = await user.id(); } catch { return; }
  if (!uid) return;
  db = d;
  set({ me: uid, cloud: 'loading' });
  mine().onSnapshot((snap) => {
    const sure = !(snap.metadata && snap.metadata.fromCache);
    const remote = snap.docs.map((x) => x.data()).filter(Boolean);
    const trips = new Map(state.trips.map((t) => [t.id, t]));
    const gone = { ...state.gone };
    for (const r of remote) {
      if (r.kind === 'prefs') {
        if ((r.updated || 0) > (state.savedAt || 0)) set({ saved: r.saved || {}, prefs: { ...state.prefs, ...(r.prefs || {}) }, savedAt: r.updated });
      } else if (r.gone) {
        const l = trips.get(r.id);
        if (l && l.updated < r.updated) trips.delete(r.id);
        gone[r.id] = r.updated;
      } else if (r.id && Array.isArray(r.days)) {
        const l = trips.get(r.id);
        if (gone[r.id] && gone[r.id] > r.updated) continue;
        if (!l || r.updated > l.updated) trips.set(r.id, structuredClone(r));
      }
    }
    set({ trips: [...trips.values()].sort((a, b) => b.created - a.created), gone, cloud: 'on' });
    saveLocal();
    if (sure && !live) {
      live = true;
      const known = new Map(remote.map((r) => [r.id, r]));
      state.trips.forEach((t) => { const r = known.get(t.id); if (!r || r.updated < t.updated) queueTrip(t.id); });
      if (!remote.some((r) => r.kind === 'prefs') && Object.keys(state.saved).length) queuePrefs();
    }
  }, () => set({ cloud: 'error' }));
  db.collection('trips').onSnapshot((snap) => {
    const all = snap.docs.map((x) => x.data()).filter((t) => t && t.id && Array.isArray(t.days)).map((t) => structuredClone(t));
    const my = new Map(state.trips.map((t) => [t.id, t]));
    const newer = all.filter((t) => my.has(t.id) && t.updated > my.get(t.id).updated);
    set({
      shared: all.filter((t) => !my.has(t.id)).map((t) => { const l = state.shared.find((x) => x.id === t.id); return l && l.updated > t.updated ? l : t; }),
      trips: newer.length ? state.trips.map((t) => newer.find((x) => x.id === t.id) || t) : state.trips,
    });
    if (newer.length) saveLocal();
  }, () => {});
}

export const canShare = () => live;
/** Put a trip in, or take it out of, the space that everyone who can open this page sees. */
export async function shareTrip(id, on) {
  if (!live) throw new Error('Sharing needs a signed-in view of this page.');
  const t = structuredClone(findTrip(id));
  t.shared = on;
  t.by = uid;
  t.updated = stamp();
  if (on) await db.collection('trips').doc(id).set(pack(t));
  else await db.collection('trips').doc(id).delete();
  putTrip(t);
}
