// Everything a traveller can do to a plan. Each change goes through updateTrip, so it is saved and can be undone.
import { get, updateTrip, findTrip, guideOf, optionsOf } from './store.js?v=9d40cc79';
import { dayContext, dayTitle, timeline, reorder, strain, rainPlan, bestIndex, makePlan, travelOf, newId, spot, isFood } from './plan.js?v=9d40cc79';
import { convert, toast } from './ui.js?v=9d40cc79';
import { addDays } from './dates.js?v=9d40cc79';

export const ctxOf = (trip, G, index) => dayContext(G || blankGuide(trip), { ...optionsOf(trip), base: trip.days[index].base, from: trip.days[index].from, to: trip.days[index].to }, index);
const blankGuide = (trip) => ({ id: null, name: trip.name, places: [], byId: {}, eat: [], best: null, dine: 1140, move: 'metro' });

/** Place ids already used anywhere in the plan. */
export const usedIn = (trip) => new Set(trip.days.flatMap((d) => d.items.map((i) => i.p).filter(Boolean)));

function retitle(t, G, i) {
  const d = t.days[i];
  if (G && !d.named) d.title = dayTitle(d.items, G, ctxOf(t, G, i));
}
const where = (t, itemId) => {
  for (let i = 0; i < t.days.length; i++) {
    const j = t.days[i].items.findIndex((x) => x.id === itemId);
    if (j >= 0) return [i, j];
  }
  return null;
};
const nameOf = (item, G) => spot(item, G).name;

export function moveItem(tripId, itemId, toDay, toIndex, say) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const at = where(trip, itemId);
  if (!at || (at[0] === toDay && (toIndex === at[1] || toIndex === at[1] + 1))) return;
  updateTrip(tripId, (t) => {
    const [item] = t.days[at[0]].items.splice(at[1], 1);
    let i = toIndex;
    if (i == null) i = bestIndex(t.days[toDay].items, item, ctxOf(t, G, toDay));
    else if (at[0] === toDay && i > at[1]) i--;
    if (at[0] !== toDay) delete item.fix;
    t.days[toDay].items.splice(i, 0, item);
    retitle(t, G, at[0]);
    retitle(t, G, toDay);
  }, { say: say || `Moved ${nameOf(trip.days[at[0]].items[at[1]], G)}${at[0] !== toDay ? ` to day ${toDay + 1}` : ''}` });
}

export function removeItem(tripId, itemId) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const at = where(trip, itemId);
  if (!at) return;
  const name = nameOf(trip.days[at[0]].items[at[1]], G);
  updateTrip(tripId, (t) => {
    t.days[at[0]].items.splice(at[1], 1);
    retitle(t, G, at[0]);
  }, { say: `Removed ${name}` });
}

export function patchItem(tripId, itemId, patch, say) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const at = where(trip, itemId);
  if (!at) return;
  updateTrip(tripId, (t) => {
    const item = t.days[at[0]].items[at[1]];
    for (const [k, v] of Object.entries(patch)) { if (v == null || v === '') delete item[k]; else item[k] = v; }
    // A stop with a set time slides to where that time belongs.
    if (patch.fix != null) {
      const day = t.days[at[0]];
      const rows = timeline(day.items, ctxOf(t, G, at[0]));
      day.items.splice(at[1], 1);
      let i = day.items.findIndex((x) => rows.find((r) => r.item === x).at > patch.fix);
      if (i < 0) i = day.items.length;
      day.items.splice(i, 0, item);
    }
  }, { say });
}

export function addPlace(tripId, dayIndex, placeId, index = null) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  updateTrip(tripId, (t) => {
    const day = t.days[dayIndex];
    const item = { id: newId(), p: placeId };
    const p = G.byId[placeId];
    let i = index;
    if (i == null && isFood(p)) {
      // A real restaurant takes the place of an open lunch or dinner.
      const kind = p.slots.includes('d') && !p.slots.includes('l') ? 'dinner' : p.slots.includes('l') ? 'lunch' : null;
      const open = day.items.findIndex((x) => x.k === 'meal' && (x.kind === kind || (p.slots.includes('d') && x.kind === 'dinner')));
      if (open >= 0) { day.items.splice(open, 1); i = open; }
    }
    if (i == null) i = bestIndex(day.items, item, ctxOf(t, G, dayIndex));
    day.items.splice(i, 0, item);
    t.ideas = (t.ideas || []).filter((x) => x !== placeId);
    retitle(t, G, dayIndex);
  }, { say: `Added ${G.byId[placeId].name} to day ${dayIndex + 1}` });
}

export function addOwn(tripId, dayIndex, stop) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  updateTrip(tripId, (t) => {
    const item = { id: newId(), k: 'own', ...stop };
    const day = t.days[dayIndex];
    let i = day.items.length;
    if (stop.fix != null) {
      const rows = timeline(day.items, ctxOf(t, G, dayIndex));
      const k = rows.findIndex((r) => r.at > stop.fix);
      if (k >= 0) i = k;
    } else if (stop.lat != null) i = bestIndex(day.items, item, ctxOf(t, G, dayIndex));
    day.items.splice(i, 0, item);
  }, { say: `Added ${stop.name} to day ${dayIndex + 1}` });
}

export function swapItem(tripId, itemId, placeId) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const at = where(trip, itemId);
  if (!at) return;
  updateTrip(tripId, (t) => {
    const old = t.days[at[0]].items[at[1]];
    t.days[at[0]].items[at[1]] = { id: newId(), p: placeId, ...(old.fix != null ? { fix: old.fix } : {}) };
    t.ideas = (t.ideas || []).filter((x) => x !== placeId);
    retitle(t, G, at[0]);
  }, { say: `Swapped in ${G.byId[placeId].name}` });
}

/** Best order for a day. Says how much travel it saves, or that the day is already good. */
export function tidyDay(tripId, dayIndex) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const c = ctxOf(trip, G, dayIndex);
  const now = trip.days[dayIndex].items;
  const before = timeline(now, c);
  const next = reorder(now, c);
  const after = timeline(next, c);
  const saved = travelOf(before) - travelOf(after);
  if (next.every((x, i) => x === now[i]) || strain(next, c) >= strain(now, c) - 2) {
    toast('This day is already in its best order.');
    return;
  }
  updateTrip(tripId, (t) => { t.days[dayIndex].items = next.map((x) => ({ ...x })); }, { say: saved > 4 ? `Better order: about ${saved} min less travel` : 'Better order, with less waiting and fewer clashes' });
}

/** Swap outdoor stops for indoor ones nearby. */
export function rainDay(tripId, dayIndex) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  const swaps = G ? rainPlan(trip.days[dayIndex].items, G, usedIn(trip), ctxOf(trip, G, dayIndex)) : [];
  if (!swaps.length) {
    toast('Nothing to change: this day already works in the rain, or there is no indoor stop nearby.');
    return;
  }
  updateTrip(tripId, (t) => {
    const day = t.days[dayIndex];
    for (const s of swaps) {
      const i = day.items.findIndex((x) => x.id === s.item.id);
      if (i >= 0) day.items[i] = { id: newId(), p: s.to.id };
    }
    t.ideas = [...new Set([...(t.ideas || []), ...swaps.map((s) => s.from.id)])];
    day.items = reorder(day.items, ctxOf(t, G, dayIndex));
    retitle(t, G, dayIndex);
  }, { say: `Rain plan: ${swaps.length === 1 ? `${swaps[0].to.name} instead of ${swaps[0].from.name}` : `${swaps.length} outdoor stops moved indoors`}` });
}

/** Fresh suggestions for one day, leaving the rest of the trip alone. */
export function shuffleDay(tripId, dayIndex) {
  const trip = findTrip(tripId);
  const G = guideOf(trip);
  if (!G || !G.places.length) return;
  const others = new Set(trip.days.flatMap((d, i) => (i === dayIndex ? [] : d.items.map((x) => x.p).filter(Boolean))));
  const now = trip.days[dayIndex].items.map((x) => x.p).filter(Boolean);
  const day = trip.days[dayIndex];
  const base = day.base || { name: G.name, lat: G.lat, lng: G.lng };
  const usd = convert(1, G.cur, 'USD', get().rates) || 1;
  // Plan a single day from this day's base with everything that is still free.
  const one = { ...G, byId: undefined, bases: null, lat: base.lat, lng: base.lng, name: base.name, places: G.places.filter((p) => p.type !== 'trip') };
  const start = trip.start ? dateOf(trip, dayIndex) : null;
  const plan = makePlan(one, { ...optionsOf(trip), days: 1, start, must: [], skip: [...others, ...now], seed: Date.now() }, usd);
  const items = plan.days[0].items;
  if (!items.some((x) => x.p && !isFood(G.byId[x.p]))) {
    toast('There is nothing left to shuffle in. Try the ideas list or add a stop of your own.');
    return;
  }
  updateTrip(tripId, (t) => {
    const keep = t.days[dayIndex].items.filter((x) => x.booked || x.k === 'own');
    t.days[dayIndex].items = [...items.slice(0, Math.max(1, items.length - keep.length)), ...keep];
    if (keep.length) t.days[dayIndex].items = reorder(t.days[dayIndex].items, ctxOf(t, G, dayIndex));
    retitle(t, G, dayIndex);
  }, { say: `New ideas for day ${dayIndex + 1}` });
}

/** Several changes at once, as one step that can be undone. Each is { do, item?, day?, place?, stop?, at?, text? } with ids that have been checked. */
export function applyChanges(tripId, list, say) {
  const G = guideOf(findTrip(tripId));
  updateTrip(tripId, (t) => {
    const touched = new Set();
    const put = (day, item) => { t.days[day].items.splice(bestIndex(t.days[day].items, item, ctxOf(t, G, day)), 0, item); touched.add(day); };
    for (const c of list) {
      const at = c.item ? where(t, c.item) : null;
      if (c.item && !at) continue;
      const item = at && t.days[at[0]].items[at[1]];
      if (at) touched.add(at[0]);
      if (c.do === 'add') put(c.day, c.place ? { id: newId(), p: c.place } : { id: newId(), k: 'own', ...c.stop });
      else if (c.do === 'remove') t.days[at[0]].items.splice(at[1], 1);
      else if (c.do === 'move') { t.days[at[0]].items.splice(at[1], 1); delete item.fix; put(c.day, item); }
      else if (c.do === 'swap') t.days[at[0]].items[at[1]] = { id: newId(), ...(c.place ? { p: c.place } : { k: 'own', ...c.stop }), ...(item.fix != null ? { fix: item.fix } : {}) };
      else if (c.do === 'note') item.note = c.text;
      else if (c.do === 'time') {
        if (c.at == null) delete item.fix;
        else item.fix = c.at;
      }
    }
    for (const i of touched) {
      const c = ctxOf(t, G, i);
      const fixed = t.days[i].items.filter((x) => x.fix != null);
      if (fixed.length) t.days[i].items = reorder(t.days[i].items, c);
      retitle(t, G, i);
    }
    const used = usedIn(t);
    t.ideas = (t.ideas || []).filter((x) => !used.has(x));
  }, { say });
}

export const dateOf = (trip, i) => (trip.start ? addDays(trip.start, i) : null);

export function moveDay(tripId, from, to) {
  const G = guideOf(findTrip(tripId));
  updateTrip(tripId, (t) => {
    const [d] = t.days.splice(from, 1);
    t.days.splice(to, 0, d);
    t.days.forEach((_, i) => retitle(t, G, i));
  }, { say: `Day ${from + 1} is now day ${to + 1}` });
}

export function insertDay(tripId, after) {
  updateTrip(tripId, (t) => {
    const near = t.days[after] || t.days[0];
    t.days.splice(after + 1, 0, { id: newId('d'), base: near ? near.base : null, title: 'A free day', items: [] });
  }, { say: 'Added a day' });
}

export function removeDay(tripId, i) {
  updateTrip(tripId, (t) => {
    const [d] = t.days.splice(i, 1);
    t.ideas = [...new Set([...(t.ideas || []), ...d.items.map((x) => x.p).filter(Boolean)])];
  }, { say: `Removed day ${i + 1}. Its stops are in your ideas` });
}

export function clearDay(tripId, i) {
  updateTrip(tripId, (t) => {
    t.ideas = [...new Set([...(t.ideas || []), ...t.days[i].items.map((x) => x.p).filter(Boolean)])];
    t.days[i].items = [];
    t.days[i].title = t.days[i].named ? t.days[i].title : 'A free day';
  }, { say: `Cleared day ${i + 1}. Its stops are in your ideas` });
}

export function renameDay(tripId, i, title) {
  updateTrip(tripId, (t) => { t.days[i].title = title; t.days[i].named = true; });
}

export function toggleIdea(tripId, placeId) {
  updateTrip(tripId, (t) => {
    const s = new Set(t.ideas || []);
    if (s.has(placeId)) s.delete(placeId);
    else s.add(placeId);
    t.ideas = [...s];
  });
}
