// Limits and sizes that every press shop sets for itself. The rules ask here, so a number that a shop replaces counts at
// once in the findings, the strip, the die, the rule book and the report. What it does not replace is the starting value
// of this app, and the rule names its source. No page elements here.
import { figure as f } from './words.js';

// must: beyond it the part has to change. better: beyond it the app gives advice. top: a limit from above, all others are
// limits from below. x: unit. auto: the starting value is a formula of the rule; ph: the same in short. lo, hi: what
// makes sense
export const LIMITS = [
  { id: 'holeBend', of: 'part', name: 'Opening to a bend', x: 't', must: 1.5, better: 2, lo: 0, hi: 20, note: 'Round holes. All others get 0.5 t + R more.' },
  { id: 'holeEdge', of: 'part', name: 'Opening to an edge', x: 't', must: 1, better: 2, lo: 0, hi: 20 },
  { id: 'holeHole', of: 'part', name: 'Opening to the next opening', x: 't', must: 1, better: 2, lo: 0, hi: 20 },
  { id: 'web', of: 'part', name: 'Narrowest strip of the part', x: 't', must: 1, better: 1.5, lo: 0, hi: 20 },
  { id: 'flangeDie', of: 'part', name: 'Flange in a die', x: 't + R', must: 3, lo: 0.5, hi: 30 },
  { id: 'flangeBrake', of: 'part', name: 'Flange on a press brake', x: '× V', must: 0.7, lo: 0.3, hi: 3, note: 'V: opening of the V-die. Never below 4 t.' },
  { id: 'shape', of: 'shape', name: 'Formed shape to an edge or a bend', x: 't', must: 1.5, better: 3, lo: 0, hi: 30, note: 'Also to an opening. A lanced tab gets two thirds of it, and so does a half shear to an edge or an opening.' },
  { id: 'emboss', of: 'shape', name: 'Depth of an emboss, soft grades', x: 't', top: true, must: 3, lo: 0.1, hi: 20 },
  { id: 'embossHard', of: 'shape', name: 'Depth of an emboss, other grades', x: 't', top: true, must: 2, lo: 0.1, hi: 20 },
  { id: 'collar', of: 'shape', name: 'Height of a collar', x: 't', top: true, must: 2, lo: 1, hi: 10 },
  { id: 'louvre', of: 'shape', name: 'Height of a louvre', x: 't', top: true, must: 5, lo: 0.5, hi: 20 },
  { id: 'lance', of: 'shape', name: 'Width of a lanced tab', x: 't', must: 3, lo: 0.5, hi: 20 },
  { id: 'half', of: 'shape', name: 'Height of a half shear', x: 't', top: true, must: 0.6, lo: 0.1, hi: 0.95 },
  { id: 'steel', of: 'tool', name: 'Die steel between two openings', x: 'mm', auto: '3 t + 2 mm, at least 5 mm', ph: '3 t + 2', note: 'A precision die for thin, small parts keeps its own.', lo: 1, hi: 60 },
  { id: 'pilot', of: 'tool', name: 'Smallest pilot', x: 'mm', auto: '4, 6 or 8 mm, by size and sheet', ph: '4 to 8', note: 'Never below 2 t. A precision die keeps its own.', lo: 1, hi: 12 },
  { id: 'slug', of: 'tool', name: 'Narrowest punch with a spring pin', x: 'mm', must: 6, lo: 6, hi: 100, note: 'The pin pushes the slug off the punch. Below 6 mm there is no room for one.' },
  { id: 'lift', of: 'tool', name: 'Highest lift of the strip', x: 'mm', top: true, must: 50, lo: 5, hi: 200 },
  { id: 'blank', of: 'tool', name: 'Longest blank cut in one die', x: 'mm', top: true, must: 800, lo: 50, hi: 3000 },
  { id: 'load', of: 'tool', name: 'Share of the press force in use', x: '%', top: true, must: 80, lo: 20, hi: 100 },
];
export const SIZES = [
  { id: 'punch', name: 'Round punches', lo: 0.5, hi: 200, say: 'A hole in one of these sizes needs no special punch.' },
  { id: 'vdie', name: 'V-dies of the press brake', lo: 2, hi: 400, say: 'The opening decides how short a flange may be, and the radius that air bending gives.' },
];

const BY = new Map(LIMITS.map(x => [x.id, x])), own = { limits: {}, sizes: {} };
export function setLimits(limits = {}, sizes = {}) { own.limits = limits; own.sizes = sizes; }
// the numbers that count now. Only one of two is given: the other one follows, so that must is never the stricter one
export function lim(id) {
  const q = BY.get(id), o = own.limits[id]; if (!o) return { must: q.must ?? null, better: q.better ?? null, own: false }; if (q.better == null) return { must: o.must, better: null, own: true };
  const must = o.must ?? Math.min(q.must, o.better); return { must, better: Math.max(o.better ?? q.better, must), own: true };
}
export const most = id => lim(id).must;
// the sizes a shop has, or the usual ones
export const sizes = (id, usual) => (own.sizes[id] && own.sizes[id].length ? own.sizes[id] : usual);
export const ownSize = id => !!(own.sizes[id] && own.sizes[id].length);
// tells two sets of limits apart: a strip that was designed with others is not used again
export const limitsKey = () => JSON.stringify(own.limits);

const num = v => f(v, 2), unit = x => (x === 't + R' ? ' t + R' : x === '× V' ? ' × V' : ` ${x}`);
export const amount = (id, v) => num(v) + unit(BY.get(id).x);
// what the shop asks for, as a sentence of a finding
export const asked = id => { const q = BY.get(id), L = lim(id); return q.better == null ? `Your shop ${q.top ? 'allows at most' : 'asks for at least'} ${amount(id, L.must)}.` : L.must < L.better ? `Your shop asks for at least ${amount(id, L.must)}, better ${amount(id, L.better)}.` : `Your shop asks for at least ${amount(id, L.must)}.`; };
export const OWN = 'Your shop data';
// the source of a rule: the shop itself, when the number is its own
export const from = (id, src) => (lim(id).own ? `${OWN}. The value of the app would come from: ${src}` : src);

// every own number beside the starting value, for the shop data page and the report: [name, own, starting value]
const both = (q, o) => (q.better == null ? amount(q.id, o.must) : [o.must != null ? `has to change ${q.top ? 'above' : 'below'} ${amount(q.id, o.must)}` : '', o.better != null ? `advice ${q.top ? 'above' : 'below'} ${amount(q.id, o.better)}` : ''].filter(Boolean).join(', '));
export const limitRows = (L = own.limits) => LIMITS.filter(q => L[q.id]).map(q => [q.name, both(q, L[q.id]), q.auto || both(q, q)]);
export const sizeRows = (S = own.sizes) => SIZES.filter(q => S[q.id] && S[q.id].length).map(q => [q.name, `${S[q.id].map(num).join(', ')} mm`, 'the usual sizes']);
