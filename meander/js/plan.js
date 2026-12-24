// The trip planner's brain. Everything here is plain logic without any page code:
//   makePlan   destination + days + taste  ->  a full starter itinerary
//   timeline   an ordered list of stops    ->  clock times, travel legs and warnings
//   reorder    a day                       ->  the same day in its best order
//   ideas      a day                       ->  what else is worth adding nearby
//   rainPlan   a day                       ->  indoor swaps for outdoor stops

import { km, leg, daylight, darkness, moonLit } from './geo.js?v=9d40cc79';
import { addDays, weekday, clockText, WEEKDAYS } from './dates.js?v=9d40cc79';

export const PACES = {
  easy: { label: 'Easy', hint: 'Two or three sights a day, plus meals', start: 570, fill: 0.6, stops: 3, crowd: 130, evenings: 0.34 },
  balanced: { label: 'Balanced', hint: 'Three or four sights a day, plus meals', start: 540, fill: 0.82, stops: 4, crowd: 70, evenings: 0.5 },
  full: { label: 'Full', hint: 'Five or more sights a day, plus meals', start: 510, fill: 1, stops: 6, crowd: 40, evenings: 0.8 },
};

export const LIKES = {
  culture: 'History and culture', art: 'Art and design', food: 'Food', nature: 'Nature', beach: 'Beach', photo: 'Views and photos',
  night: 'Nightlife', shop: 'Shopping', adventure: 'Adventure', relax: 'Slow and relaxing', offbeat: 'Off the beaten path',
};

const FOOD = new Set(['food', 'cafe', 'bar']);
const OUTDOOR = new Set(['view', 'park', 'nature', 'beach', 'area', 'trip']);
const INDOOR = new Set(['museum', 'show', 'market', 'cafe', 'food', 'bar']);
export const isFood = (p) => FOOD.has(p.type);
export const isOutdoor = (p) => OUTDOOR.has(p.type);

let counter = 0;
export const newId = (prefix = 'i') => `${prefix}${Date.now().toString(36)}${(counter++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

/** Give a loaded guide a lookup table by place id. */
export function prepare(guide) {
  if (!guide.byId) guide.byId = Object.fromEntries(guide.places.map((p) => [p.id, p]));
  return guide;
}

/** What an itinerary item stands for: a guide place, or something the traveller typed in. */
export function spot(item, G) {
  const p = item.p && G ? G.byId[item.p] : null;
  const own = { name: item.name, type: item.type || 'custom', area: item.area || '', lat: item.lat, lng: item.lng, dur: 60, slots: [], hours: null, closed: [], tags: [], cost: null, book: 0, must: 0, blurb: '', tip: '' };
  const s = { ...(p || own) };
  if (item.dur) s.dur = item.dur;
  if (item.kind === 'lunch') s.slots = ['l'];
  if (item.kind === 'dinner') s.slots = ['d'];
  return s;
}

export function inSeason(p, iso) {
  if (!p.season || !iso) return true;
  const md = +iso.slice(5, 7) * 100 + +iso.slice(8, 10);
  const [a, b] = p.season;
  return a <= b ? md >= a && md <= b : md >= a || md <= b;
}

/** A date to plan by when the traveller has not picked one: the middle of the best month. */
export function sampleDate(G) {
  const n = new Date();
  const best = G.best.indexOf(Math.max(...G.best)) + 1;
  const y = n.getFullYear() + (best <= n.getMonth() + 1 ? 1 : 0);
  return `${y}-${String(best).padStart(2, '0')}-15`;
}

/** Everything about one day that affects its timing. */
export function dayContext(G, { start, pace = 'balanced', base = null, from = null, to = null, move }, index) {
  const iso = start ? addDays(start, index) : null;
  const seasonal = iso || (G.best ? sampleDate(G) : null);
  const home = base || { name: G.name, lat: G.lat, lng: G.lng };
  const light = G.tz && home.lat != null ? daylight({ lat: home.lat, lng: home.lng, tz: G.tz }, seasonal) : null;
  return {
    // from: yesterday's base on a moving day. to: where the day has to end, when that is not the base.
    from, to, G, iso, wd: iso ? weekday(iso) : null, seasonal, start: PACES[pace].start, dine: G.dine || 1140, move: move || G.move || 'metro', base: home,
    // light: the sun's day at the base. dusk: the hour for a viewpoint. dawn and dark: the first and last light.
    // Near the midnight sun nobody wants to wait for sunset, so evening light counts from 21:30. In the polar night the blue hour takes its place.
    light, dusk: !light ? 1140 : light.kind === 'polar' ? light.dusk - 40 : Math.min(light.set ?? 1290, 1290), dawn: light ? light.dawn : 420, dark: light ? light.dusk : 1200,
  };
}

/** The light of a day in words: "15:28", "Midnight sun" or "Polar night, light from 8:56 to 14:18". */
export const lightText = (l) => (l.kind === 'midnight' ? 'Midnight sun' : l.kind === 'day' ? clockText(l.set) : l.dusk > l.dawn ? `Polar night, light from ${clockText(l.dawn)} to ${clockText(l.dusk)}` : 'Polar night');

/** For places with northern lights: the dark hours of the night after a date and how much of the moon is lit, or null when it stays light or is out of season. */
export function auroraNight(G, base, iso) {
  if (!G.aurora || !iso || !inSeason({ season: G.aurora }, iso)) return null;
  const n = darkness({ lat: base.lat, lng: base.lng, tz: G.tz }, iso, addDays(iso, 1));
  return n && { ...n, moon: moonLit(Date.parse(`${iso}T22:00:00Z`)) };
}

/* ---------- When can a stop start? ---------- */

// Nature and viewpoints need daylight, unless the guide says that they are good in the evening.
const OPEN_AIR = new Set(['view', 'park', 'nature', 'beach']);
const needsLight = (p) => OPEN_AIR.has(p.type) && !p.slots.includes('e');
const lastLight = (c, p) => c.dark + 30 - Math.min(p.dur, 240);

// Afternoon places of these kinds are fine in the late morning too.
const EASYGOING = new Set(['area', 'museum', 'sight', 'park', 'view', 'sacred', 'market', 'nature']);

// Each window is [first good start, last good start, the usual start when you arrive early].
const WINDOWS = {
  b: () => [450, 630],
  l: () => [690, 900, 720],
  d: (c) => [c.dine - 45, 1320, c.dine],
  m: (c, p) => (needsLight(p) ? [Math.max(300, c.dawn), Math.min(735, lastLight(c, p))] : [300, 735]),
  a: (c, p) => [EASYGOING.has(p.type) ? 585 : 735, needsLight(p) ? Math.min(1065, lastLight(c, p)) : 1065],
  // Far north the light lingers long after sunset.
  s: (c, p) => [c.dusk - Math.min(150, Math.max(45, p.dur * 0.7)), Math.min(1310, Math.max(c.dusk + 20, c.dark - 15))],
  // Some evenings only start late, such as the midnight sun.
  e: (c, p) => [1080, Math.max(p.type === 'show' || p.type === 'bar' || p.type === 'activity' ? 1350 : 1275, p.hours ? p.hours[0] + 30 : 0)],
};

/** Earliest sensible start at or after t, or null when the day has moved past every good moment. */
/** Sunrise treks, balloon flights and the like: they start in the dark, so they only work as the first stop. */
export const atDawn = (p) => !!p.slots && p.slots.length === 1 && p.slots[0] === 'm' && !!p.hours && p.hours[0] < 330 && p.hours[1] <= 660;

/** Day trips and dawn tours are timed from the hotel and back again. */
export const doorToDoor = (p) => p.type === 'trip' || atDawn(p);

export function earliest(p, t, c) {
  const dur = Math.min(p.dur, 720);
  const open = p.hours ? p.hours[0] : 0;
  if (atDawn(p)) return t <= open ? open : null;
  const shut = p.hours ? p.hours[1] : 1560;
  const last = shut - Math.min(dur, Math.max(30, dur * 0.8));
  if (!p.slots.length) return Math.max(t, open) <= last ? Math.max(t, open) : null;
  let best = null;
  for (const k of p.slots) {
    const [a, b, usual] = WINDOWS[k](c, p);
    const s = Math.max(t < a && usual ? usual : Math.max(t, a), open);
    if (s <= Math.min(b, last) && (best == null || s < best)) best = s;
  }
  if (best == null && p.slots.length === 1 && p.slots[0] === 's' && p.hours && shut < c.dusk + 20) {
    // The gates shut before sunset, so aim for the last hour instead.
    const s = Math.max(t, shut - dur);
    if (s <= last) best = s;
  }
  // Better at another hour, but not worth half a day of waiting.
  if (best != null && best - t > 120 && t >= 585 && Math.max(t, open) <= last && worksByDay(p)) return Math.max(t, open);
  return best;
}
const worksByDay = (p) => !isFood(p) && p.slots.length > 1 && (p.slots.includes('m') || p.slots.includes('a'));
const atBest = (p, at, c) => !p.slots.length || p.slots.some((k) => { const [a, b] = WINDOWS[k](c, p); return at >= a - 15 && at <= b + 15; });

const round15 = (t) => Math.ceil(t / 15 - 0.2) * 15;
const spansLunch = (p, at) => p.dur >= 200 && at <= 760 && at + p.dur >= 800;

/** Clock times, legs and warnings for a day in the order given. The first leg starts from the base, or from yesterday's base on a moving day. */
export function timeline(items, c) {
  const rows = [];
  let t = c.start;
  let prev = c.from || c.base;
  let first = true;
  let lunched = false;
  const serves = (item) => { const p = spot(item, c.G); return p.type === 'food' && p.slots.includes('d'); };
  const supper = items.reduce((last, item) => (serves(item) ? item : last), null);
  for (const item of items) {
    const p = spot(item, c.G);
    const row = { item, p, warn: [] };
    const door = doorToDoor(p);
    const l = door ? null : leg(prev, p, c.move);
    let arrive = t;
    if (l && first) arrive = c.from ? t - 15 + l.min : Math.max(t - 30, t + Math.max(0, l.min - 20));
    else if (l) arrive = t + l.min;
    if (first && !c.from && p.slots.includes('b')) arrive = Math.max(480, c.start - 30);
    if (first && !c.from && atDawn(p)) arrive = p.hours[0];
    if (l && (!first || l.min > 20)) row.leg = l;
    // After lunch, the last restaurant of the day is dinner and not a second lunch.
    const good = earliest(lunched && item === supper ? { ...p, slots: ['d'] } : p, arrive, c);
    if (item.fix != null) {
      row.at = item.fix;
      if (!first && arrive > item.fix + 5) row.warn.push({ k: 'tight', text: `You would arrive around ${clockText(arrive)}, after the time you set.` });
    } else {
      row.at = round15(good == null ? arrive : good);
      if (good != null && row.at > good && p.hours && row.at + p.dur > p.hours[1] + 5) row.at = Math.floor(good / 5) * 5;
    }
    row.end = row.at + p.dur;
    row.gap = first ? 0 : Math.max(0, row.at - arrive);
    addWarnings(row, p, c, good);
    rows.push(row);
    t = row.end;
    if (door || p.lat != null) prev = door ? c.base : p;
    if ((p.type === 'food' && row.at >= 660) || spansLunch(p, row.at)) lunched = true;
    first = false;
  }
  return rows;
}

/** The drive that closes a day which ends somewhere else, or null. */
export function lastLeg(rows, c) {
  if (!c.to) return null;
  const from = [...rows].reverse().map((r) => r.p).find((p) => p.lat != null) || c.base;
  return leg(from, c.to, c.move);
}

function addWarnings(row, p, c, good) {
  const say = (k, text) => row.warn.push({ k, text });
  if (c.wd != null && p.closed.includes(c.wd)) say('closed', `Usually closed on ${WEEKDAYS[c.wd]}s.`);
  else if (p.hours && row.at < p.hours[0] - 5) say('early', `Usually opens at ${clockText(p.hours[0])}.`);
  else if (p.hours && row.at + Math.min(p.dur, 45) > p.hours[1]) say('late', `Usually closes at ${clockText(p.hours[1])}.`);
  if (c.iso && !inSeason(p, c.iso)) say('season', 'Usually out of season on this date.');
  else if (c.iso && needsLight(p) && !atDawn(p)) {
    if (row.at + 15 > c.dark) say('dark', `Usually dark by ${clockText(c.dark)}.`);
    else if (row.at < c.dawn - 30) say('dark', `Usually dark until ${clockText(c.dawn)}.`);
  }
  if (row.item.fix == null && good == null && !row.warn.length && p.slots.length === 1 && p.slots[0] === 'm') say('soft', 'This one is best in the morning.');
}

/* ---------- Best order for one day ---------- */

function simulate(order, c, meals) {
  let t = c.start;
  let prev = c.from || c.base;
  let cost = 0;
  let bad = 0;
  let lunch = false;
  let dinner = false;
  const seq = [];
  const eat = (kind) => {
    const place = meals[kind];
    if (place && place.lat != null) {
      const l = leg(prev, place, c.move);
      cost += l.min * 1.2;
      t += l.min;
      prev = place;
      if (earliest({ ...place, slots: [kind[0]] }, t, c) == null || (kind === 'lunch' && t > 865)) { cost += 300; bad++; }
    }
    const usual = kind === 'lunch' ? [690, 720] : [c.dine - 45, c.dine];
    t = round15(t < usual[0] ? usual[1] : t) + (place ? place.dur : kind === 'lunch' ? 60 : 80);
    if (kind === 'lunch') lunch = true;
    else dinner = true;
    seq.push(kind);
  };
  for (let i = 0; i < order.length; i++) {
    const p = order[i];
    const door = doorToDoor(p);
    let l = door ? 0 : leg(prev, p, c.move).min;
    let at = earliest(p, i || seq.length ? t + l : c.from ? t - 15 + l : atDawn(p) ? p.hours[0] : t + Math.max(0, l - 20), c);
    if (!lunch && (i || seq.length) && t < 900 && ((t >= 690 && (t >= 735 || at == null || at + p.dur > 850)) || (at != null && (at >= 800 || (at >= 765 && at - t >= 90))))) {
      eat('lunch');
      l = door ? 0 : leg(prev, p, c.move).min;
      at = earliest(p, t + l, c);
    }
    if (!dinner && (lunch || t >= 900) && (t >= c.dine - 25 || (at != null && at >= c.dine - 10))) {
      eat('dinner');
      l = door ? 0 : leg(prev, p, c.move).min;
      at = earliest(p, t + l, c);
    }
    cost += l * 1.2;
    if (at != null && at < 735 && only(p, 'a')) cost += 14;
    if (at == null) {
      cost += 400;
      bad++;
      at = t + l;
    }
    at = round15(at);
    if (worksByDay(p) && !atBest(p, at, c)) cost += 45;
    if (p.type === 'trip' && i) cost += 120;
    const idle = !i && atDawn(p) ? 0 : at - t - l;
    if (idle > 20) cost += (idle - 20) * (i || seq.length ? 0.5 : 1.1);
    // Nobody sits around after dinner for half the evening, unless it is for something great.
    if (idle > 150 && dinner && p.must < 3) { cost += 100; bad++; }
    if (spansLunch(p, at)) lunch = true;
    if (p.dur > 700) { lunch = true; dinner = true; }
    seq.push(p);
    t = at + p.dur;
    prev = door ? c.base : p;
    if (!p.slots.includes('e') && !p.slots.includes('s') && t > c.dine + 40) cost += (t - c.dine - 40) * 1.5;
  }
  if (!lunch && t < 900) eat('lunch');
  if (!lunch) cost += 80;
  if (c.to) {
    const back = leg(prev, c.to, c.move).min;
    cost += back * 1.2;
    t += back;
    if (t > c.dine + 60) cost += (t - c.dine - 60) * 2;
    prev = c.to;
  } else {
    cost += leg(prev, c.base, c.move).min * 0.5;
  }
  if (!dinner && t < 1290) eat('dinner');
  if (t > 1440) cost += (t - 1440) * 0.6;
  return { cost, bad, seq, end: t };
}

/** Try every order (up to seven stops) and keep the one with the least travel, waiting and clashes. */
function bestOrder(stops, c, meals = {}) {
  let best = null;
  const n = stops.length;
  const consider = (o) => {
    const r = simulate(o, c, meals);
    if (!best || r.cost < best.cost - 0.01) best = r;
  };
  if (n > 7) {
    const rest = [...stops];
    const o = [];
    let at = c.base;
    while (rest.length) {
      rest.sort((x, y) => rank(x) - rank(y) || km(at, x) - km(at, y));
      at = rest.shift();
      o.push(at);
    }
    consider(o);
    return best;
  }
  const used = new Array(n).fill(false);
  const cur = [];
  (function walk() {
    if (cur.length === n) return consider(cur.slice());
    for (let i = 0; i < n; i++) {
      if (used[i]) continue;
      used[i] = true;
      cur.push(stops[i]);
      walk();
      cur.pop();
      used[i] = false;
    }
  })();
  return best;
}

const rank = (p) => Math.min(...(p.slots.length ? p.slots : ['a']).map((s) => 'bmlasde'.indexOf(s)));

/* ---------- Choosing what goes where ---------- */

function randomFrom(seed) {
  let h = 2166136261;
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let x = Math.imul(a ^ (a >>> 15), 1 | a);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** How much a place is worth to this traveller. */
export function valueOf(p, o, usdPer = 1) {
  let v = [0, 42, 86, 205][p.must] || 30;
  // The one thing people come for often takes most of a day. Three small stops should not push it out.
  if (p.must === 3) v += Math.min(100, Math.max(0, p.dur - 150) * 0.5);
  const likes = o.likes || [];
  if (likes.length) {
    const hits = p.tags.filter((t) => likes.includes(t)).length;
    v += hits ? 22 + 16 * Math.min(3, hits) : p.must === 3 ? -8 : -26;
  }
  if (o.who === 'family') v += p.tags.includes('family') ? 26 : p.type === 'bar' || p.tags.includes('night') ? -90 : -6;
  if (o.who === 'couple' && p.tags.includes('romance')) v += 24;
  if (o.who === 'friends' && p.tags.includes('night')) v += 18;
  const usd = (p.cost || 0) * usdPer;
  if (o.budget === 'low') v -= usd > 90 ? 90 : usd > 45 ? 45 : usd > 22 ? 14 : 0;
  // A meal that eats most of the day's money is for people who asked for it.
  const daily = o.daily || 0;
  if (daily && isFood(p) && usd > daily * 0.42) v -= 120;
  if (o.must && o.must.includes(p.id)) v += 420;
  if (o.skip && o.skip.includes(p.id)) v -= 2000;
  return v;
}

const only = (p, k) => p.slots.length === 1 && p.slots[0] === k;

/** Spread places over days by simulated annealing: keep each day compact, open, varied and within its pace. */
function assign(pool, days, value, move, rand) {
  const D = days.length;
  const N = pool.length;
  const nodes = [...pool, ...days.map((d) => d.c.base), ...days.map((d) => d.c.from || d.c.base), ...days.map((d) => d.c.to || d.c.base)];
  const T = nodes.map((a) => nodes.map((b) => (doorToDoor(a) || doorToDoor(b) ? 0 : leg(a, b, move)?.min || 0)));
  const cost = (list, k) => {
    const d = days[k];
    let morning = false;
    let sum = 0, long = 0, day = 0, breakfast = 0, stops = 0, eve = 0, dusk = 0, early = 0, lunch = 0, dinner = 0, trips = 0, v = 0;
    const kinds = {};
    for (const i of list) {
      const p = pool[i];
      v -= value[i] * (1 + (D - k) * 0.012);
      if (d.c.wd != null && p.closed.includes(d.c.wd)) v += 900;
      if (!inSeason(p, d.c.seasonal)) v += 900;
      if ((k === 0 || d.c.from) && atDawn(p)) v += 400; // not on the day you land, or straight after a drive
      if (p.anchor === 'l') { lunch++; continue; }
      if (p.anchor === 'd') { dinner++; continue; }
      if (only(p, 'e')) { eve++; continue; }
      stops += isFood(p) ? 0.4 : p.dur <= 50 ? 0.6 : 1;
      if (!isFood(p)) day++;
      else if (only(p, 'b')) breakfast++;
      if (p.slots.includes('m') || (p.slots.includes('b') && !isFood(p))) morning = true;
      if (p.dur >= 600 && p.type !== 'trip') long += p.dur;
      else sum += p.type === 'trip' || p.dur >= 330 ? Math.min(p.dur, d.cap - 15) : p.dur;
      if (only(p, 's')) dusk++;
      if (only(p, 'm')) early += p.type === 'trip' || p.dur >= 330 ? 240 : p.dur;
      if (p.type === 'trip' || p.dur >= 600) { trips++; if (d.edge) v += 150; }
      kinds[p.type] = (kinds[p.type] || 0) + 1;
    }
    // Neighbours belong on the same day: the Forum with the Colosseum, the castle with its old town.
    for (const i of list) if (list.some((j) => j !== i && pool[i].type !== 'trip' && pool[j].type !== 'trip' && T[i][j] <= 11)) v -= 26;
    let at = N + D + k;
    let travel = 0;
    const left = list.slice();
    while (left.length) {
      let b = 0;
      for (let j = 1; j < left.length; j++) if (T[at][left[j]] < T[at][left[b]]) b = j;
      travel += T[at][left[b]];
      at = left[b];
      left.splice(b, 1);
    }
    travel += T[at][N + 2 * D + k] * (d.c.to || d.c.from ? 1 : 0.5);
    // A night on a houseboat fills whatever is left of the day it starts on.
    const load = sum + travel + (long ? Math.max(120, Math.min(long, d.cap - 15 - sum - travel)) : 0);
    v += travel * 1.7;
    if (!morning && !d.c.from) v += 80;
    // One big sight may take the whole day, at any pace.
    const cap = day === 1 ? Math.max(d.cap, d.c.dine - d.c.start - 30) : d.cap;
    if (load > cap) v += (load - cap) * 2.3;
    const spare = Math.max(0, 0.8 - load / d.cap);
    v += spare * spare * 300;
    if (!day) v += 140; // every day has something to see
    if (stops > d.stops) v += (stops - d.stops) * d.crowd;
    if (eve > 1) v += (eve - 1) * 170;
    if (eve) v += (1 - d.evenings) * 45;
    if (dusk > 1) v += (dusk - 1) * 90;
    if (early > 250) v += (early - 250) * 0.9;
    if (lunch > 1) v += (lunch - 1) * 260;
    if (dinner > 1) v += (dinner - 1) * 260;
    if (trips > 1) v += 400;
    // Nobody crosses town for breakfast before a day trip.
    if (trips && breakfast) v += 140;
    if (trips && day > trips) v += (day - trips) * 80;
    if ((kinds.museum || 0) > 2) v += (kinds.museum - 2) * 60;
    if ((kinds.beach || 0) > 1) v += (kinds.beach - 1) * 70;
    if ((kinds.sacred || 0) > 2) v += (kinds.sacred - 2) * 28;
    if ((kinds.view || 0) > 2) v += (kinds.view - 2) * 30;
    return v;
  };
  let sets = days.map(() => []);
  let where = new Array(N).fill(-1);
  let now = sets.map((s, k) => cost(s, k));
  for (const i of pool.map((_, i) => i).sort((a, b) => value[b] - value[a])) {
    let bk = -1, bd = 0;
    for (let k = 0; k < D; k++) {
      const delta = cost([...sets[k], i], k) - now[k];
      if (delta < bd) { bd = delta; bk = k; }
    }
    if (bk >= 0) { sets[bk].push(i); where[i] = bk; now[bk] = cost(sets[bk], bk); }
  }
  let total = now.reduce((a, b) => a + b, 0);
  let best = { total, sets: sets.map((s) => s.slice()) };
  const first = { total, sets: sets.map((s) => s.slice()), where: where.slice(), now: now.slice() };
  const steps = Math.min(9000, 1200 + N * D * 45);
  const tries = D <= 4 ? 5 : D <= 7 ? 3 : 1; // short trips are quick to plan, so look for the best of a few
  for (let q = 0; q < steps * tries; q++) {
    if (q && q % steps === 0) { total = first.total; sets = first.sets.map((s) => s.slice()); where = first.where.slice(); now = first.now.slice(); }
    const heat = 70 * (1 - (q % steps) / steps) ** 2 + 0.5;
    const i = Math.floor(rand() * N);
    const from = where[i];
    const change = new Map();
    if (rand() < 0.45 && N > 1) {
      // swap two places
      const j = Math.floor(rand() * N);
      const to = where[j];
      if (from === to) continue;
      if (from >= 0) change.set(from, [...sets[from].filter((x) => x !== i), j]);
      if (to >= 0) change.set(to, [...sets[to].filter((x) => x !== j), i]);
      change.pair = [[i, to], [j, from]];
    } else {
      // move one place to another day, or in and out of the plan
      const to = Math.floor(rand() * (D + 1)) - 1;
      if (to === from) continue;
      if (from >= 0) change.set(from, sets[from].filter((x) => x !== i));
      if (to >= 0) change.set(to, [...sets[to], i]);
      change.pair = [[i, to]];
    }
    let delta = 0;
    const next = [];
    for (const [k, s] of change) {
      const v = cost(s, k);
      delta += v - now[k];
      next.push([k, s, v]);
    }
    if (delta < 0 || rand() < Math.exp(-delta / heat)) {
      for (const [k, s, v] of next) { sets[k] = s; now[k] = v; }
      for (const [x, to] of change.pair) where[x] = to;
      total += delta;
      if (total < best.total - 1e-6) best = { total, sets: sets.map((s) => s.slice()) };
    }
  }
  return best.sets;
}

/* ---------- Meals ---------- */

/** The best place to eat between two stops: small detour first, then how good it is. Dinner is judged on the way back to the base. */
function pickMeal(kind, G, c, near, next, at, used, value) {
  const slot = kind[0];
  const home = c.to || c.base;
  const after = next || (kind === 'dinner' ? home : null);
  const reach = kind === 'dinner' ? 34 : kind === 'lunch' ? 24 : 14;
  const straight = after ? leg(near, after, c.move).min : 0;
  let best = null;
  for (const p of G.places) {
    if (!isFood(p) || !p.slots.includes(slot) || used.has(p.id) || value(p) < -40) continue;
    if ((c.wd != null && p.closed.includes(c.wd)) || !inSeason(p, c.seasonal)) continue;
    const a = leg(near, p, c.move).min;
    const b = after ? leg(p, after, c.move).min : 0;
    const detour = a + b - straight;
    if (a > reach && !(kind === 'dinner' && !next && b <= 20 && detour <= 25)) continue;
    if (earliest({ ...p, slots: [slot] }, at + a, c) == null) continue;
    const s = detour - value(p) * 0.16 + (p.type === 'cafe' && kind !== 'breakfast' ? 14 : 0);
    if (!best || s < best.s) best = { p, s };
  }
  return best && best.p;
}

export const dishNote = (dish) => (dish ? `Something to look for: ${dish[0]}. ${dish[1]}.` : '');

/** A meal without a set place: name the area and a local dish to look for. */
export function freeMeal(kind, area, dish, at) {
  const label = kind === 'lunch' ? 'Lunch' : 'Dinner';
  return {
    id: newId(), k: 'meal', kind, type: 'food', name: `${label} around ${area}`, area, dur: kind === 'lunch' ? 60 : 80,
    note: dishNote(dish),
    ...(at ? { lat: at.lat, lng: at.lng } : {}),
  };
}

/* ---------- The starter itinerary ---------- */

/** Split n days over the overnight bases in route order. */
export function splitBases(G, n) {
  if (!G.bases) return [{ base: { name: G.name, lat: G.lat, lng: G.lng }, days: n }];
  let list = G.bases.map(([name, lat, lng, from, weight]) => ({ name, lat, lng, from, weight })).filter((b) => b.from <= n);
  while (list.length > n) list = list.filter((b) => b !== list.reduce((a, x) => (x.from > a.from ? x : a)));
  const sum = list.reduce((s, b) => s + b.weight, 0);
  const share = list.map((b) => 1 + ((n - list.length) * b.weight) / sum);
  const days = share.map(Math.floor);
  let left = n - days.reduce((a, b) => a + b, 0);
  for (const { i } of share.map((s, i) => ({ i, r: s - Math.floor(s) })).sort((a, b) => b.r - a.r)) if (left-- > 0) days[i]++;
  // On a long trip, spend the days where there is enough to do.
  const content = list.map(() => ({ whole: 0, minutes: 0 }));
  for (const p of G.places) {
    if (isFood(p) || only(p, 'e')) continue;
    const near = list.reduce((a, b, i) => (km(p, b) < km(p, list[a]) ? i : a), 0);
    if (km(p, list[near]) > 95) continue;
    if (p.type === 'trip' || p.dur >= 330) content[near].whole++;
    else content[near].minutes += p.dur + 45;
  }
  const enough = content.map((c) => Math.max(1, c.whole + Math.round(c.minutes / 380)));
  for (let k = 0; k < n; k++) {
    const over = days.map((d, i) => d - enough[i]);
    const from = over.indexOf(Math.max(...over));
    const to = over.indexOf(Math.min(...over));
    if (over[from] <= 0 || over[to] >= 0) break;
    days[from]--;
    days[to]++;
  }
  return list.map((b, i) => ({ base: { name: b.name, lat: b.lat, lng: b.lng }, days: days[i] }));
}

/**
 * Build a starter itinerary.
 * o: { days, start?: ISO date, pace?, likes?: [], who?, budget?, must?: [ids], skip?: [ids], seed? }
 */
export function makePlan(G, o, usdPer = 1) {
  prepare(G);
  const n = o.days;
  o = { ...o, daily: G.day ? G.day[{ low: 0, high: 2 }[o.budget] ?? 1] * usdPer : 0 };
  const pace = PACES[o.pace] ? o.pace : 'balanced';
  const P = PACES[pace];
  const rand = randomFrom(`${G.id}|${n}|${pace}|${o.seed || 0}`);
  const jitter = o.seed ? 34 : 0;
  const memo = new Map();
  const value = (p) => {
    if (!memo.has(p.id)) memo.set(p.id, valueOf(p, o, usdPer) + (jitter ? (rand() - 0.5) * 2 * jitter : 0));
    return memo.get(p.id);
  };
  const legs = splitBases(G, n);
  const nearest = (p) => legs.reduce((a, b) => (km(p, b.base) < km(p, a.base) ? b : a));
  const farAway = G.bases ? 95 : 400;
  const out = [];
  const used = new Set();
  const left = [];
  let offset = 0;

  for (const part of legs) {
    const days = [];
    for (let i = 0; i < part.days; i++) {
      const index = offset + i;
      const from = i === 0 && offset > 0 ? out[out.length - 1].base : null;
      const to = G.loop && index === n - 1 && part !== legs[0] ? legs[0].base : null;
      const c = dayContext(G, { start: o.start, pace, base: part.base, from, to }, index);
      const edge = n >= 3 && (index === 0 || index === n - 1);
      const room = (c.dine - 105 - P.start) * P.fill;
      days.push({ c, edge, cap: from || to ? Math.max(room, 400) + 60 : room * (edge ? 0.9 : 1), stops: P.stops - (edge ? 0.5 : 0), evenings: P.evenings, crowd: P.crowd });
    }
    const here = G.places.filter((p) => nearest(p) === part && km(p, part.base) < farAway);
    // Day trips: roughly one for every three days, best ones first.
    const room = part.days < 3 ? 0 : part.days < 4 ? (pace === 'full' ? 1 : 0) : Math.min(4, Math.floor((part.days - 1) / (pace === 'easy' ? 4 : 3)));
    const wanted = here.filter((p) => p.type === 'trip' && (o.must || []).includes(p.id)).length;
    const trips = here.filter((p) => p.type === 'trip' && days.some((d) => inSeason(p, d.c.seasonal))).sort((a, b) => value(b) - value(a)).slice(0, Math.min(part.days, Math.max(room, wanted)));
    const pool = here
      .filter((p) => (isFood(p) ? p.must === 3 || (o.must || []).includes(p.id) : p.type !== 'trip'))
      .concat(trips)
      .map((p) => ({ ...p, anchor: isFood(p) && p.type !== 'bar' ? (p.slots.includes('l') ? 'l' : p.slots.includes('d') ? 'd' : null) : null, ...(p.type === 'trip' ? { lat: part.base.lat, lng: part.base.lng, real: p } : {}) }));
    const sets = assign(pool, days, pool.map((p) => value(p)), days[0].c.move, rand);
    const spare = new Set(here.filter((p) => !isFood(p) && p.type !== 'trip').map((p) => p.id));

    days.forEach((d, k) => {
      const { c } = d;
      const all = sets[k].map((i) => pool[i]);
      const meals = { lunch: all.find((p) => p.anchor === 'l'), dinner: all.find((p) => p.anchor === 'd') };
      let stops = all.filter((p) => !p.anchor);
      let r = bestOrder(stops, c, meals);
      // A famous place to eat that would be shut at mealtime gives way to somewhere nearer.
      for (const kind of ['lunch', 'dinner']) {
        if (!r.bad || !meals[kind]) continue;
        const without = bestOrder(stops, c, { ...meals, [kind]: undefined });
        if (without.bad < r.bad) { r = without; meals[kind] = undefined; }
      }
      // Leave out whatever cannot fit into the day at a sensible hour.
      while (r.bad && stops.length > 1) {
        let choice = null;
        for (const p of stops) {
          const rest = stops.filter((x) => x !== p);
          const alt = bestOrder(rest, c, meals);
          const loss = value(p) + alt.cost;
          if (!choice || alt.bad < choice.alt.bad || (alt.bad === choice.alt.bad && loss < choice.loss)) choice = { alt, rest, loss };
        }
        stops = choice.rest;
        r = choice.alt;
      }
      stops.forEach((p) => spare.delete(p.id));
      d.stops_ = stops;
      d.meals = meals;
      d.r = r;
    });

    // Fill quiet afternoons with something good that is close by.
    days.forEach((d) => {
      for (let round = 0; round < 3; round++) {
        const busy = d.stops_.filter((p) => !only(p, 'e'));
        if (busy.length >= Math.ceil(d.stops) + 1 || busy.some((p) => p.type === 'trip' || p.dur > 330)) break;
        const load = busy.reduce((s, p) => s + p.dur, 0);
        if (load > d.cap * 0.85) break;
        let choice = null;
        for (const id of spare) {
          const p = G.byId[id];
          if (only(p, 'e') || !inSeason(p, d.c.seasonal) || (d.c.wd != null && p.closed.includes(d.c.wd))) continue;
          if (load + p.dur > d.cap * 1.05) continue;
          const near = Math.min(...(busy.length ? busy : [d.c.base]).map((x) => leg(x, p, d.c.move).min));
          if (near > 28) continue;
          const s = value(p) - near * 2.2;
          if (s > 0 && (!choice || s > choice.s)) choice = { p, s };
        }
        if (!choice) break;
        const r = bestOrder([...d.stops_, choice.p], d.c, d.meals);
        spare.delete(choice.p.id);
        if (r.bad) continue;
        d.stops_ = [...d.stops_, choice.p];
        d.r = r;
      }
    });

    days.forEach((d) => [d.meals.lunch, d.meals.dinner, ...d.stops_].forEach((p) => p && used.add(p.id)));
    days.forEach((d) => {
      const day = finishDay(G, d, used, value, out.length, n, pace);
      day.items = repair(day.items, d.c, (item) => item.p && spare.add(item.p));
      day.items = smoother(spreadOut(settleLunch(fillGaps(day.items, d.c, spare, value, pace), d.c), d.c), d.c);
      day.title = dayTitle(day.items, G, d.c);
      out.push(day);
    });
    left.push(...spare);
    offset += part.days;
  }
  return { days: out, left };
}

/** Use long empty stretches for something close by, as far as there is anything left to suggest. */
function fillGaps(items, c, spare, value, pace) {
  let list = items;
  for (let round = 0; round < (pace === 'full' ? 3 : pace === 'easy' ? 1 : 2); round++) {
    const rows = timeline(list, c);
    const i = rows.reduce((b, r, k) => (r.gap > (b < 0 ? 0 : rows[b].gap) ? k : b), -1);
    if (i < 0 || rows[i].gap < (pace === 'easy' ? 190 : 105)) break;
    const room = rows[i].gap + (rows[i].leg ? rows[i].leg.min : 0);
    let choice = null;
    for (const id of spare) {
      const p = c.G.byId[id];
      if (only(p, 'e') || !inSeason(p, c.seasonal) || (c.wd != null && p.closed.includes(c.wd))) continue;
      const near = leg(i ? rows[i - 1].p : c.from || c.base, p, c.move);
      const onward = leg(p, rows[i].p, c.move);
      const ride = (near ? near.min : 0) + (onward ? onward.min : 0);
      if (ride > Math.max(60, room * 0.3) || p.dur + ride > room) continue;
      const next = [...list.slice(0, i), { id: newId(), p: id }, ...list.slice(i)];
      const check = timeline(next, c);
      if (check[i].warn.length || check.some((r) => r.warn.some((w) => HARD.has(w.k))) || (check[i + 1] && check[i + 1].at > rows[i].at + 20)) continue;
      const s = value(p) * 0.5 - ride;
      if (!choice || s > choice.s) choice = { s, next, id };
    }
    if (!choice) break;
    list = choice.next;
    spare.delete(choice.id);
  }
  return list;
}

/** When everything lands before lunch and the afternoon is empty, eat earlier and keep a stop for after lunch. */
function spreadOut(items, c) {
  let list = items;
  for (let round = 0; round < 2; round++) {
    const rows = timeline(list, c);
    const noon = rows.findIndex((r) => r.at >= 690 && r.at <= 900 && isFood(r.p) && r.p.type !== 'bar');
    const hole = rows[noon + 1] ? rows[noon + 1].gap : 0;
    if (noon < 2 || hole < 150) break;
    const moved = rows[noon - 1];
    if (isFood(moved.p) || moved.p.dur > hole || only(moved.p, 'm') || rows.slice(0, noon).filter((r) => !isFood(r.p)).length < 2) break;
    const next = [...list.slice(0, noon - 1), list[noon], list[noon - 1], ...list.slice(noon + 1)];
    const after = timeline(next, c);
    const ride = (all) => all.reduce((sum, r) => sum + (r.leg ? r.leg.min : 0), 0);
    if (after.some((r) => r.warn.length) || after[noon - 1].gap > 85 || ride(after) > ride(rows) + 15) break;
    list = next;
  }
  return list;
}

/** Lunch belongs in the middle of the day, whatever was slotted in around it later. */
function settleLunch(items, c) {
  const rows = timeline(items, c);
  const at = rows.findIndex((r) => r.item.kind === 'lunch' || (r.p.type === 'food' && r.p.slots.includes('l') && !r.p.slots.includes('d') && !r.p.slots.includes('b')));
  if (at < 1 || rows[at].at <= 915) return items;
  const rest = items.filter((_, i) => i !== at);
  let best = null;
  for (let i = 1; i < at; i++) {
    const before = rows[i - 1].p;
    const meal = items[at].kind === 'lunch' && before.area && before.type !== 'trip' ? { ...items[at], name: `Lunch around ${before.area}`, area: before.area } : items[at];
    const next = [...rest.slice(0, i), meal, ...rest.slice(i)];
    const after = timeline(next, c);
    if (after[i].at < 690 || after[i].at > 900 || after.some((r) => r.warn.some((w) => HARD.has(w.k)))) continue;
    const s = after.reduce((sum, r) => sum + (r.leg ? r.leg.min : 0) + r.gap * 0.4, 0) + Math.abs(after[i].at - 750) * 0.3;
    if (!best || s < best.s) best = { s, next };
  }
  return best ? best.next : items;
}

const HARD = new Set(['closed', 'late', 'early', 'season', 'dark']);
/** How a day feels, in minutes lost: travel, waiting, meals at odd hours and places seen at the wrong time. */
export function strain(items, c) {
  const rows = timeline(items, c);
  const home = lastLeg(rows, c);
  let s = travelOf(rows) + (home ? home.min : 0);
  const off = (at, good, ease) => Math.max(0, Math.abs(at - good) - ease) * 0.5;
  const meals = rows.filter((r) => isFood(r.p) && r.p.type !== 'bar' && !(r.p.type === 'cafe' && r.p.slots.includes('b')));
  const lunch = meals.find((r) => r.at >= 630 && r.at < 990);
  const dinner = [...meals].reverse().find((r) => r.at >= 990);
  s += lunch ? off(lunch.at, 765, 45) : 30;
  s += dinner ? off(dinner.at, c.dine, 30) : 30;
  rows.forEach((r, i) => {
    s += r.gap * 0.35 + (atBest(r.p, r.at, c) ? 0 : 15);
    if (i && isFood(r.p) && isFood(rows[i - 1].p) && r.p.type !== 'bar') s += 50; // two meals in a row
    for (const w of r.warn) s += HARD.has(w.k) ? 500 : 25;
  });
  return s;
}

/** Small additions can leave a zigzag behind. Take the straighter order when the day stays just as good. */
function smoother(items, c) {
  const next = reorder(items, c);
  return strain(next, c) < strain(items, c) - 8 ? next : items;
}

const trouble = (items, c) => timeline(items, c).filter((r) => r.warn.some((w) => HARD.has(w.k)));

/** Last check on a finished day: nothing may be planned while its doors are shut. */
function repair(items, c, drop) {
  let list = items;
  for (let round = 0; round < 5; round++) {
    const wrong = trouble(list, c);
    if (!wrong.length) break;
    const lead = list[0] && list[0].p ? c.G.byId[list[0].p] : null;
    const breakfast = lead && isFood(lead) && lead.slots.includes('b') ? list[0] : null;
    if (breakfast && !trouble(list.filter((i) => i !== breakfast), c).length) { list = list.filter((i) => i !== breakfast); break; }
    const sorted = reorder(list, c);
    if (trouble(sorted, c).length < wrong.length) { list = sorted; continue; }
    const out = wrong[0].item;
    const p = spot(out, c.G);
    drop(out);
    // A meal keeps its place in the day, only without the restaurant that is shut.
    list = isFood(p) && (p.slots.includes('l') || p.slots.includes('d'))
      ? list.map((i) => (i === out ? freeMeal(p.slots.includes('d') && wrong[0].at > 960 ? 'dinner' : 'lunch', p.area || c.base.name, c.G.eat[0]) : i))
      : list.filter((i) => i !== out);
  }
  return list;
}

/** Turn an ordered day into items, choosing real places to eat along the way. */
function finishDay(G, d, used, value, index, n, pace) {
  const { c, r } = d;
  const items = [];
  const seq = r.seq;
  let prev = c.from || c.base;
  let t = c.start;
  // Breakfast somewhere good, now and then, when it is on the way.
  const firstStop = seq.find((x) => typeof x === 'object');
  if (firstStop && !c.from && firstStop.type !== 'trip' && firstStop.dur < 300 && index % 2 === (n > 2 ? 1 : 0) && pace !== 'full') {
    const b = pickMeal('breakfast', G, c, firstStop, null, 480, used, value);
    if (b) {
      const at = earliest({ ...b, slots: ['b'] }, c.start - 30, c);
      const go = at + b.dur + leg(b, firstStop, c.move).min;
      if (go <= 640 && earliest(firstStop, go, c) != null) {
        items.push({ id: newId(), p: b.id });
        used.add(b.id);
        prev = b;
        t = go;
      }
    }
  }
  seq.forEach((x, i) => {
    if (typeof x === 'object') {
      items.push({ id: newId(), p: x.id });
      const l = doorToDoor(x) ? 0 : leg(prev, x, c.move).min;
      const at = earliest(x, t + l, c);
      t = (at == null ? t + l : at) + x.dur;
      prev = doorToDoor(x) ? c.base : x;
      return;
    }
    const next = seq.slice(i + 1).find((y) => typeof y === 'object');
    t = Math.max(t, x === 'lunch' ? 705 : c.dine);
    const set = d.meals[x] || pickMeal(x, G, c, prev, next, t, used, value);
    if (set) {
      used.add(set.id);
      items.push({ id: newId(), p: set.id });
      t += leg(prev, set, c.move).min + set.dur;
      prev = set;
    } else {
      const home = c.to || c.base;
      const far = x === 'dinner' && !next && leg(prev, home, c.move).min > 25;
      const area = far || !prev.area || prev.type === 'trip' ? home.name : prev.area;
      items.push(freeMeal(x, area, G.eat.length ? G.eat[(index * 2 + (x === 'dinner' ? 1 : 0)) % G.eat.length] : null, far ? home : null));
      t += 70;
    }
  });
  if (items.length > 1 && isFood(G.byId[items[0].p] || {}) && items[0].p !== (firstStop && firstStop.id)) {
    const idle = (list) => timeline(list, c).reduce((sum, r) => sum + r.gap, 0);
    if (idle(items) > idle(items.slice(1)) + 75) used.delete(items.shift().p);
  }
  return { id: newId('d'), base: G.bases ? c.base : null, ...(c.from ? { from: c.from } : {}), ...(c.to ? { to: c.to } : {}), title: dayTitle(items, G, c), items };
}

/** "Alfama and Baixa", "Day trip to Sintra". */
export function dayTitle(items, G, c) {
  const real = items.map((i) => (i.p ? G.byId[i.p] : null)).filter(Boolean);
  const trip = real.find((p) => p.type === 'trip');
  if (trip) return `Day trip to ${trip.name.replace(/^(The|A|An) /, (m) => m.toLowerCase()).split(/,| and | with /)[0]}`;
  const big = real.find((p) => p.dur >= 600);
  if (big) return big.name;
  const time = {};
  real.filter((p) => !isFood(p)).forEach((p) => { if (p.area) time[p.area] = (time[p.area] || 0) + p.dur; });
  if (!Object.keys(time).length) real.forEach((p) => { if (p.area) time[p.area] = (time[p.area] || 0) + p.dur; });
  const areas = Object.entries(time).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  if (!areas.length) return c && (c.to || c.from) ? `On the way to ${(c.to || c.base).name}` : `A free day in ${c && c.base ? c.base.name : G.name}`;
  if (areas.length === 1) return areas[0];
  return `${areas[0]} and ${areas[1]}`;
}

/* ---------- Editing helpers ---------- */

/** Put a day in its best order. Meals stay meals, and stops with a fixed time keep it. */
export function reorder(items, c) {
  const wrap = items.map((i) => ({ ...spot(i, c.G), item: i }));
  const usable = wrap.filter((p) => p.lat != null || p.type === 'trip');
  const loose = wrap.filter((p) => !usable.includes(p));
  // Who is lunch and who is dinner? Places that serve only one of the two decide first, then a meal without
  // a restaurant, then whatever the day looks like now.
  const now = new Map(timeline(items, c).map((r) => [r.item, r.at]));
  const eats = wrap.filter((p) => p.item.kind || (p.type === 'food' && p.lat != null) || (p.type === 'cafe' && p.slots.includes('l') && !p.slots.includes('b')));
  const pick = (own, other, taken, late) => eats
    .filter((p) => p !== taken && (p.item.kind ? p.item.kind[0] === own : p.slots.includes(own)))
    .map((p) => ({ p, s: p.item.kind ? 1 : !p.slots.includes(other) ? 0 : (now.get(p.item) >= 990) === late ? 1.5 : 3 }))
    .sort((x, y) => x.s - y.s)[0];
  const meals = {};
  const dinner = pick('d', 'l', null, true);
  const lunch = pick('l', 'd', null, false);
  if (lunch && dinner && lunch.p === dinner.p) {
    // One restaurant that could be either: keep it at the meal it is now, and look for another for the other meal.
    if (lunch.s <= dinner.s) { meals.lunch = lunch.p; meals.dinner = pick('d', 'l', lunch.p, true)?.p; } else { meals.dinner = dinner.p; meals.lunch = pick('l', 'd', dinner.p, false)?.p; }
  } else { meals.lunch = lunch?.p; meals.dinner = dinner?.p; }
  const stops = usable.filter((p) => p !== meals.lunch && p !== meals.dinner && !p.item.kind).map((p) => (p.type === 'trip' ? { ...p, lat: c.base.lat, lng: c.base.lng } : p));
  const r = bestOrder(stops, c, meals);
  const out = [];
  for (const x of r.seq) {
    if (typeof x === 'object') out.push(x.item);
    else {
      const m = meals[x];
      if (m) out.push(m.item);
    }
  }
  for (const p of wrap) if (!out.includes(p.item)) out.push(p.item);
  return out;
}

/** Total travel minutes in a day, used to show what a better order saves. */
export const travelOf = (rows) => rows.reduce((s, r) => s + (r.leg ? r.leg.min : 0), 0);

/** Unused places worth adding to a day, nearest and best first, each with a reason. */
export function ideas(G, usedIds, dayItems, c, { type = 'all', limit = 40, o = {}, usdPer = 1 } = {}) {
  prepare(G);
  const stops = dayItems.map((i) => spot(i, G)).filter((p) => p.lat != null && p.type !== 'trip');
  const match = { all: () => true, see: (p) => !isFood(p) && !['activity', 'show', 'trip'].includes(p.type), do: (p) => ['activity', 'show', 'beach', 'nature'].includes(p.type), eat: isFood, trip: (p) => p.type === 'trip', indoor: (p) => INDOOR.has(p.type) || p.type === 'sacred' };
  return G.places
    .filter((p) => !usedIds.has(p.id) && match[type](p))
    .map((p) => {
      let near = null;
      if (p.type !== 'trip') for (const s of stops) { const l = leg(s, p, c.move); if (!near || l.min < near.l.min) near = { l, s }; }
      const fromBase = leg(c.base, p, c.move);
      const far = near ? near.l.min : fromBase ? fromBase.min : 0;
      const shut = (c.wd != null && p.closed.includes(c.wd)) || (c.iso && !inSeason(p, c.iso));
      const why = shut ? (c.iso && !inSeason(p, c.iso) ? 'Out of season on this date' : `Closed on ${WEEKDAYS[c.wd]}s`)
        : p.type === 'trip' ? p.area
        : near ? (near.l.min <= 1 ? `Next to ${near.s.name}` : near.l.walk ? `${near.l.min} min walk from ${near.s.name}` : `About ${near.l.min} min from ${near.s.name}`)
        : p.area;
      return { p, why, shut, score: valueOf(p, o, usdPer) - (p.type === 'trip' ? 20 : far * 2.4) - (shut ? 300 : 0) };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

/** Indoor alternatives for the outdoor stops of a day. Returns [{ item, from, to }]. */
export function rainPlan(items, G, usedIds, c) {
  const taken = new Set(usedIds);
  const swaps = [];
  for (const row of timeline(items, c)) {
    const p = row.p;
    if (!row.item.p || !['view', 'park', 'nature', 'beach', 'area', 'activity', 'trip'].includes(p.type)) continue;
    if (p.type === 'activity' && !p.tags.some((t) => ['nature', 'beach', 'adventure'].includes(t))) continue;
    if (/(museum|indoor|spa|bath|lagoon|class)/i.test(`${p.name} ${p.blurb}`)) continue;
    const at = p.type === 'trip' ? c.base : p;
    const best = G.places
      .filter((x) => !taken.has(x.id) && ['museum', 'sacred', 'market', 'show', 'cafe', 'activity', 'sight'].includes(x.type))
      .filter((x) => x.type !== 'activity' || !x.tags.some((t) => ['nature', 'beach', 'adventure'].includes(t)))
      .filter((x) => x.type !== 'sight' || x.hours)
      .filter((x) => !(c.wd != null && x.closed.includes(c.wd)) && inSeason(x, c.seasonal) && earliest({ ...x, slots: [] }, row.at, c) != null)
      .map((x) => ({ x, s: leg(at, x, c.move).min - x.must * 9 - (x.type === 'museum' ? 12 : 0) + (x.type === 'cafe' ? 10 : 0) }))
      .sort((a, b) => a.s - b.s)[0];
    if (best && leg(at, best.x, c.move).min <= 45) {
      taken.add(best.x.id);
      swaps.push({ item: row.item, from: p, to: best.x });
    }
  }
  return swaps;
}

/** Where a new stop fits best in a day: the index that adds the least travel and waiting. */
export function bestIndex(items, item, c) {
  let best = { i: items.length, s: Infinity };
  for (let i = 0; i <= items.length; i++) {
    const rows = timeline([...items.slice(0, i), item, ...items.slice(i)], c);
    const s = travelOf(rows) + rows.reduce((a, r) => a + r.gap * 0.4 + r.warn.length * 90, 0);
    if (s < best.s - 0.5) best = { i, s };
  }
  return best.i;
}
