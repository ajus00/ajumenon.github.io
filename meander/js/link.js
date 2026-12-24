// A plan in a link. The whole plan sits in the address after the #, a part that browsers never send to a server.
// It holds the days and stops. Bookings, costs, notes and who is going stay out of it.
import { get, loadGuide, emptyGuide } from './store.js?v=9d40cc79';
import { spot, newId, dishNote, PACES, LIKES } from './plan.js?v=9d40cc79';
import { WHO, BUDGETS } from './create.js?v=9d40cc79';
import { TYPES } from './ui.js?v=9d40cc79';

const VERSION = 1;
const MOST = 400000; // characters in an unpacked plan; a full month of stops is about a tenth of this

const base64 = (bytes) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromBase64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

async function squeeze(text) {
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return base64(new Uint8Array(await new Response(stream).arrayBuffer()));
}

async function unsqueeze(code) {
  const reader = new Blob([fromBase64(code)]).stream().pipeThrough(new DecompressionStream('deflate-raw')).pipeThrough(new TextDecoderStream()).getReader();
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += value;
    if (text.length > MOST) { reader.cancel(); throw new Error('This plan is too large.'); }
  }
}

/* ---------- Writing ---------- */

const round = (x) => Math.round(x * 1e5) / 1e5;
const at = (p) => (p && p.lat != null ? { lat: round(p.lat), lng: round(p.lng) } : {});
const base = (b) => (b ? { name: b.name, ...at(b) } : undefined);

/** One stop. A place from our guide is only its id; anything else brings its own name and position. */
function stopOut(item, G, ours) {
  const set = { ...(item.fix != null ? { fix: item.fix } : {}), ...(item.dur ? { dur: item.dur } : {}) };
  if (item.p && ours) return Object.keys(set).length ? { p: item.p, ...set } : item.p;
  const p = spot(item, G);
  const dish = item.k === 'meal' && ours ? G.eat.findIndex((x) => dishNote(x) === item.note) : -1;
  return { ...(item.k === 'meal' ? { k: 'meal', kind: item.kind } : {}), ...(dish >= 0 ? { dish } : {}), type: p.type, name: p.name, area: p.area || undefined, ...at(p), ...set, dur: p.dur };
}

/** The address that opens this plan for anybody. */
export async function linkFor(trip, G) {
  const ours = !!trip.dest;
  const plan = {
    v: VERSION, name: trip.name, dest: trip.dest || undefined, place: ours ? undefined : (G && G.name) || trip.name, start: trip.start || undefined,
    pace: trip.pace, who: trip.who, budget: trip.budget, likes: trip.likes && trip.likes.length ? trip.likes : undefined,
    days: trip.days.map((d) => ({
      title: d.title, named: d.named ? 1 : undefined, base: base(d.base || (!ours && G && G.lat != null ? G : null)), from: base(d.from), to: base(d.to),
      stops: d.items.map((i) => stopOut(i, G, ours)),
    })),
  };
  return `${location.href.split('#')[0]}#plan=${await squeeze(JSON.stringify(plan))}`;
}

/* ---------- Reading ---------- */

// Anyone can write such a link, so only what the planner knows comes in, with the right types and sensible sizes.
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const words = (s, max) => (typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const number = (x, lo, hi) => (typeof x === 'number' && x >= lo && x <= hi ? x : null);
const one = (list, x, other) => (list.some(([k]) => k === x) ? x : other);
const list = (x, max) => (Array.isArray(x) ? x.slice(0, max) : []);
const day = (s) => (/^20\d\d-\d\d-\d\d$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : null);

function position(x) {
  const lat = number(x.lat, -90, 90);
  const lng = number(x.lng, -180, 180);
  return lat != null && lng != null ? { lat, lng } : {};
}
function baseIn(b) {
  const name = b && words(b.name, 60);
  const p = b && position(b);
  return name && p.lat != null ? { name, ...p } : null;
}
function stopIn(x, G) {
  const s = typeof x === 'string' ? { p: x } : x;
  if (!s || typeof s !== 'object') return null;
  const fix = number(s.fix, 0, 1439);
  const dur = number(s.dur, 5, 2880);
  const set = { ...(fix != null ? { fix } : {}), ...(dur != null ? { dur } : {}) };
  if (s.p) return G && own(G.byId, s.p) ? { id: newId(), p: s.p, ...set } : null;
  const name = words(s.name, 80);
  if (!name) return null;
  const about = { name, area: words(s.area, 60), ...position(s), ...set };
  if (s.k === 'meal') return { id: newId(), k: 'meal', kind: s.kind === 'dinner' ? 'dinner' : 'lunch', type: 'food', note: G && Number.isInteger(s.dish) ? dishNote(G.eat[s.dish]) : '', ...about };
  return { id: newId(), k: 'own', type: own(TYPES, s.type) ? s.type : 'custom', ...about };
}

/** A short name for a link, to recognise a plan that was opened before. */
const mark = (code) => { let h = 5381; for (let i = 0; i < code.length; i++) h = (Math.imul(h, 33) ^ code.charCodeAt(i)) >>> 0; return h.toString(36); };

/** The plan in a link, ready to look at or to keep. Throws when the link is damaged. */
export async function planFrom(code) {
  const x = JSON.parse(await unsqueeze(code));
  if (!x || x.v !== VERSION || !Array.isArray(x.days) || !x.days.length) throw new Error('This is not a plan.');
  const dest = (get().index || []).some((d) => d.id === x.dest) ? x.dest : null;
  const G = dest ? await loadGuide(dest) : null;
  const name = words(x.name, 80) || 'A trip';
  const who = one(WHO, x.who, 'couple');
  return {
    from: mark(code), dest, name, start: day(x.start), pace: own(PACES, x.pace) ? x.pace : 'balanced', who, budget: one(BUDGETS, x.budget, 'mid'), likes: list(x.likes, 20).filter((k) => own(LIKES, k)), must: [], seed: 0,
    people: who === 'solo' ? ['Me'] : ['Me', who === 'couple' ? 'Partner' : 'Friend'],
    days: list(x.days, 30).map((d) => {
      const { title, named, base: b, from, to, stops } = d || {};
      const ends = { from: baseIn(from), to: baseIn(to) };
      return { id: newId('d'), base: baseIn(b), ...(ends.from ? { from: ends.from } : {}), ...(ends.to ? { to: ends.to } : {}), title: words(title, 80) || 'A free day', ...(named ? { named: true } : {}), items: list(stops, 40).map((s) => stopIn(s, G)).filter(Boolean) };
    }),
    ...(dest ? {} : { guide: emptyGuide(words(x.place, 60) || name) }),
  };
}
