// Tolerances: what series production holds, and what to do when that is not enough. Those of the STEP file are placed on
// the part by locate.js, others are typed in. Only the tolerance itself is kept: another grade, thickness or way of
// making the part can change the answer, so it is worked out again every time.
import * as Mt from './materials.js';
import { PRICES } from './cost.js';
import { cash, roughly } from './money.js';
import { isHem } from './sheet.js';
import { fmtN as f } from './tooling.js';
import { SRC, holeLabel } from './checks.js';
import { fine, namesOf, plusMinus } from './locate.js';
import { CLASSES, asks, sizesOf } from './general.js';

export const PAIRS = [
  { id: 'hole', name: 'Size of an opening', unit: 'mm' }, { id: 'hole-hole', name: 'Two holes on one flat face', unit: 'mm' }, { id: 'hole-edge', name: 'Hole to a cut edge, or two cut edges, of one flat face', unit: 'mm' }, { id: 'hole-bend', name: 'Hole to the outside of a bend', unit: 'mm' }, { id: 'hole-hole-1', name: 'Two holes or edges with one bend between them', unit: 'mm' },
  { id: 'hole-hole-2', name: 'Two holes, edges or flanges with two bends between them', unit: 'mm' }, { id: 'edge-bend', name: 'Edge of a flange to the bend', unit: 'mm' }, { id: 'angle', name: 'Angle of a bend', unit: '°' }, { id: 'flat', name: 'Flatness over 100 mm', unit: 'mm' },
];
// Plus or minus, in mm or degrees; for flatness the height of the zone. What is cut follows the machine that cuts it,
// what is bent the one that bends it. Starting values of this app from the sources in docs/references.md; a shop
// measures its own.
const START = {
  hole: { die: 0.05, compound: 0.05, fine: 0.02, turret: 0.05, laser: 0.1 }, 'hole-hole': { die: 0.05, compound: 0.05, fine: 0.03, turret: 0.1, laser: 0.1 }, 'hole-edge': { die: 0.1, compound: 0.05, fine: 0.05, turret: 0.15, laser: 0.1 },
  'hole-bend': { die: 0.15, brake: 0.3 }, 'hole-hole-1': { die: 0.2, brake: 0.4 }, 'hole-hole-2': { die: 0.3, brake: 0.6 }, 'edge-bend': { die: 0.2, brake: 0.3 }, angle: { die: 1, brake: 1 }, flat: { die: 0.2, brake: 0.3, laser: 0.3 },
};
export const MACHINES = [['die', 'Die'], ['compound', 'Die, one stroke'], ['fine', 'Fine blanking'], ['turret', 'Punching machine'], ['laser', 'Laser'], ['brake', 'Press brake']];
// the values that count now: those of the shop where it gave some, own: { pair: { machine: value } }
export const HOLD = {}; let mine = {};
export function setHold(own = {}) { mine = own; for (const k of Object.keys(START)) HOLD[k] = { ...START[k], ...(own[k] || {}) }; }
setHold();
export const startHold = (k, who) => START[k][who] ?? null;
const ownHold = (k, who) => !!mine[k] && mine[k][who] != null;
export const holdText = (k, v) => (k === 'flat' ? `${v} mm` : `±${v}${k === 'angle' ? '°' : ' mm'}`);
// every own value beside the starting value: [name, own, starting value]
export const holdRows = (own = mine) => PAIRS.flatMap(p => MACHINES.filter(([m]) => own[p.id] && own[p.id][m] != null).map(([m, name]) => [`${p.name}, ${name.toLowerCase()}`, holdText(p.id, own[p.id][m]), holdText(p.id, START[p.id][m])]));
const BY = { die: 'The die', compound: 'The die', fine: 'Fine blanking', turret: 'The punching machine', laser: 'The laser', brake: 'The press brake' }, MY = { die: 'Your die', compound: 'Your die', fine: 'Your fine blanking', turret: 'Your punching machine', laser: 'Your laser', brake: 'Your press brake' }, CUT = ['hole', 'hole-hole', 'hole-edge'];
const WHY = {
  hole: { die: 'One punch makes every hole, so the size repeats well. It drifts as the punch wears.', laser: 'The width of the laser cut varies a little with the sheet and the focus.' }, 'hole-hole': { die: 'Holes pierced in one station keep the distance of the punches.', laser: 'The machine moves between the two holes, and the sheet lies free.' },
  'hole-edge': { die: 'The hole and the edge are cut in different stations, and the strip moves a little between them.', laser: 'The machine moves between the two cuts, and the sheet lies free.' }, 'hole-bend': 'The sheet varies in thickness and slides a little while it bends.', 'hole-hole-1': 'Every bend adds its own error: thickness, radius and angle.', 'hole-hole-2': 'The errors of all bends between them add up.', 'edge-bend': 'The edge moves with the flat length of the bend.', flat: 'Cutting and forming release stresses in the sheet.',
};
const list = L => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`), station = () => PRICES.designSt + PRICES.station + 22 * PRICES.kg, tried = v => v * (1 + PRICES.tryout), cap = s => s.charAt(0).toUpperCase() + s.slice(1), low = s => s.charAt(0).toLowerCase() + s.slice(1), flatten = m => [m].flat(3).filter(Boolean), uniq = L => [...new Set(L)];
// rounded up to a value that somebody would write on a drawing
const step = (x, unit) => (unit === '°' ? 0.1 : x < 0.2 ? 0.01 : x < 2 ? 0.05 : 0.5), up = (x, unit) => { const s = step(x, unit); return +(Math.ceil(x / s - 1e-6) * s).toFixed(2); };

// station(): one more station with about 22 kg of plates.
// The ways to hold more. d: what the part then holds. cost: dollars, once. each: dollars a part. got: how it reads once
// it is agreed. fix: the change that agrees it, when the app knows which openings or bends are meant.
// c: { kind, holes: the openings of the tolerance, mates: those it is measured from, of }. e: { cut, bend, spring,
// len: length of the bends, ids, stuck: made in the last station, late: the openings to make after the bend, cams: how
// many of them lie on a flange, called: their names, apart: made in different stations already }
export function waysOf(c, e) {
  const die = e.bend === 'die', stamped = e.cut === 'die' || e.cut === 'compound', n = c.holes.length, them = n > 1 ? 'them' : 'it';
  const tool = (d, name, cost, how = `a ${low(name)}`, more = cost) => ({ id: 'step', d, how, cost: tried(cost), got: `With ${how} the die holds`, fix: { label: cap(`add ${how}`), opt: true, mod: { type: 'tolstep', id: e.id, name, v: cost, more } } });
  const late = () => {
    const H = e.late, got = 'Made after the bend, it is held within', many = H.length > 1, fix = H.length ? { label: `Make ${e.called} after bending`, opt: true, add: die ? (e.cams ? 'cam' : 'station') : 'second', mod: H.map(h => ({ type: 'pierceAfterForm', hole: h })) } : null;
    if (!die) return { id: 'late', d: 0.1, how: `drilling ${H.length ? e.called : 'the hole'} after bending`, each: Math.max(1, H.length) * PRICES.drill, got, fix };
    if (H.length) return { id: 'late', d: 0.1, how: e.cams ? `${e.cams > 1 ? `${e.cams} side cams that pierce` : 'a side cam that pierces'} ${e.called} after the bend` : `a station that pierces ${e.called} after the bend`, cost: tried(station() + e.cams * PRICES.cam), got: many ? 'Made after the bend, they are held within' : got, fix };
    const cams = { 'hole-hole-1': 1, 'hole-hole-2': 2 }[c.kind] || 0; return tool(0.1, 'Piercing after the bend', station() + cams * PRICES.cam, `piercing after the bend${cams ? `, with ${cams > 1 ? 'two side cams' : 'a side cam'}` : ''}`);
  };
  switch (c.kind) {
    case 'hole': return [...(die && stamped ? [tool(0.02, 'Shaving station', PRICES.shave, undefined, PRICES.punch)] : []), ...(e.cut === 'fine' ? [] : [{ id: 'ream', d: 0.02, how: `reaming ${n ? them : 'it'} after the press`, each: Math.max(1, n) * PRICES.drill, got: 'Reamed after the press, it is held within', fix: n ? { label: `Ream ${them} after the press`, opt: true, mod: c.holes.map(h => ({ type: 'drill', hole: h })) } : null }])];
    case 'hole-hole': return stamped && !e.apart ? [{ id: 'care', d: 0.03, how: 'piercing both with one punch holder' }] : [];
    case 'hole-edge': return e.cut === 'die' && !e.apart ? [{ id: 'care', d: 0.05, how: 'cutting both in one station' }] : [];
    case 'flat': return die && !e.plain ? [tool(0.1, 'Flattening station', PRICES.flatten, undefined, 0)] : [];
    case 'edge-bend': return die ? [tool(0.1, 'Trimming after the bend', station() + PRICES.cam, 'trimming the flange after the bend')] : [];
    case 'angle': return !e.spring || e.stuck ? [] : die ? [{ id: 'hit', d: e.spring.held, how: 'a restrike station', cost: tried(station() + 0.5 * e.len.reduce((s, l) => s + PRICES.bend + PRICES.bendMm * l, 0)), got: 'The strip hits the bends a second time and holds', fix: { label: `Hit the bend${e.ids.length > 1 ? 's' : ''} a second time`, opt: true, mod: { type: 'restrike', bends: e.ids } } }] : [{ id: 'measure', d: e.spring.held, how: 'a press brake that measures the angle' }];
  }
  if (c.of === 'opening' || !c.of) return [late()]; return die ? [c.of === 'edge' ? tool(0.1, 'Trimming after the bend', station() + PRICES.cam, 'trimming the edge after the bend') : tool(0.15, 'Sizing station', PRICES.sizing)] : [];
}
// One question for one part. e: as above, with { id, mat, t, plain: no bends, done: the ids of the ways that are agreed,
// least: what a way can hold at best, because of another question of the same tolerance }
export function checkTolerance(c, e) {
  const { kind, tol, n = 0 } = c, P = PAIRS.find(p => p.id === kind), cut = CUT.includes(kind), who = cut ? e.cut : kind === 'flat' && e.plain ? (e.cut === 'die' || e.cut === 'compound' || e.cut === 'fine' ? 'die' : 'laser') : e.bend, H = HOLD[e.apart ? 'hole-edge' : kind], ways = waysOf(c, e).map(w => (e.least ? { ...w, d: Math.max(w.d, e.least(w)) } : w)), got = ways.find(w => e.done.has(w.id)), stiff = e.mat.group === 'ahss' && !['hole', 'hole-hole', 'angle'].includes(kind) ? 1.5 : 1;
  const level = kind === 'flat', pm = x => (level ? `${fine(x)} mm` : plusMinus(x, P.unit)), over = level ? ' over 100 mm' : '';
  // thick sheet is cut and bent less closely; more than two bends add up; both rounded, because these are rough values
  const usual = (h, k = kind) => { if (k === 'angle') return Math.max(h, e.spring ? e.spring.free : h); let x = h * stiff * (k === 'hole-hole-2' && n > 2 ? (n + 1) / 3 : 1) * (e.t > 3 && k !== 'flat' ? 1 + 0.1 * (e.t - 3) : 1); const s = x < 0.2 ? 0.01 : 0.05; x = Math.ceil(x / s - 0.3) * s; return +x.toFixed(2); };
  const hold = got ? Math.min(got.d, usual(H[who])) : usual(H[who]), ok = tol >= hold - 1e-9, left = ways.filter(w => w !== got && w.d < hold - 1e-9), can = ok ? [] : left.filter(w => tol >= w.d - 1e-9), price = w => (w.cost ? `, about ${roughly(w.cost)} more` : w.each ? `, about ${cash(w.each)} a part` : '');
  const by = got ? got.got : level ? `${ownHold('flat', who) ? 'In your shop a' : 'A'} series part keeps within` : `${(ownHold(e.apart ? 'hole-edge' : kind, who) ? MY : BY)[who]} holds`, other = !ok && !got && who !== 'die' && who !== 'compound' && usual(H.die) < hold - 1e-9 ? usual(H.die) : null, more = !can.length && left[0];
  const title = ok ? `Yes. ${by} about ${pm(hold)}${over}.` : `${can.length ? 'Not as planned' : 'No'}. ${by} about ${pm(hold)}${over}${other ? `, a die about ${pm(other)}` : ''}${more ? `, or ${pm(more.d)} with ${more.how}` : ''}.${can.length ? ` ${cap(pm(tol))} needs ${can.map(w => `${w.how}${price(w)}`).join('; or ')}.` : ''}${e.stuck && kind === 'angle' ? ' The bend is made in the stroke that cuts the part free, so nothing can hit it again.' : ''}`;
  // what a designer can do about it without a better process
  const tip = can.some(w => w.id === 'late' && w.cost) && e.bend === 'die' && !e.cams ? 'Where the strip has an idle station after the bend, it costs less.' : ok || can.length ? '' : level ? 'If the part is clamped in use, let it be measured clamped, and write that on the drawing.' : kind === 'hole-hole-2' ? `Measured from the next face, with one bend between, about ${pm(usual(HOLD['hole-hole-1'][who], 'hole-hole-1'))} is held.` : '';
  const w = WHY[kind]; return { ok, can, hold, unit: P.unit, pair: P.name, title, tip, why: kind === 'angle' ? (e.spring && e.spring.strike ? 'Springback of this grade varies from coil to coil.' : 'Springback varies a little from coil to coil.') : typeof w === 'string' ? w : w[who === 'laser' || (who === 'turret' && kind !== 'hole') ? 'laser' : 'die'] };
}

// a way that costs nothing is a note for the toolmaker, or a question to the shop
const freeWay = x => x.can.find(w => !w.cost && !w.each);
export const stateOf = x => (x.ok ? 'held' : freeWay(x) ? 'with care' : x.can.length ? 'extra step' : 'too tight');

// ---------- the part as it is now ----------
export const typedId = x => `t-${x.kind}-${x.tol}`;
const widened = (mods, id) => mods.filter(m => m.type === 'tolerance' && m.id === id).pop() || null;
// the general tolerance of the title block: a class for what is cut, and one for sizes over a bend (null: each has its own)
const classesOf = set => { const m = flatten(set.mods).filter(x => x.type === 'general').pop(); return !CLASSES[set.general] ? null : m ? { cut: m.cut, bent: m.bent } : { cut: set.general, bent: set.general }; };
// the closest angle that the file, the user or the title block asks for, bend by bend
export function anglesAsked(res, set) {
  const { an } = res, out = new Map(), M = flatten(set.mods), by = id => (widened(M, id) || { by: 1 }).by, put = (b, v) => out.set(b, Math.min(out.get(b) ?? Infinity, v)), K = classesOf(set);
  for (const x of (an.pmi && an.pmi.list) || []) for (const c of x.checks) if (c.kind === 'angle') for (const b of c.bends) put(b, c.tol * by(x.id));
  for (const x of set.tol || []) if (x.kind === 'angle') for (const b of an.bends || []) put(b.id, x.tol * by(typedId(x)));
  if (K && K.bent && res.ok && !res.ctx.draw) for (const x of sizesOf(res)) if (x.kind === 'angle' && !out.has(x.bends[0])) put(x.bends[0], asks(K.bent, x)); return out;
}
// who cuts and who bends. o: a way of making the part, one of res.opts.list
const shown = res => (res.rec && res.rec.chosen ? res.rec.chosen.o : null);
function makers(res, o) {
  const w = res.plan && res.plan.win; if (!o) return { cut: 'die', bend: 'die' };
  return { cut: { laser: 'laser', turret: 'turret', fine: 'fine', hydro: 'laser' }[o.id] || (o.how === 'compound' ? 'compound' : 'die'), bend: o.route === 'brake' || (o.id === 'prog' && w && w.brake) ? 'brake' : 'die' };
}
// x: a tolerance of locate.js, or { kind, tol } as typed in. One that asks several questions gets the answer to the
// hardest of them, and an angle is judged at the bend that varies most. o: the way of making it, else the one shown
export function judge(res, x, o = shown(res)) {
  const M = flatten(res.set && res.set.mods), id = x.id || typedId(x), wide = widened(M, id), own = res.ctx.own && res.ctx.own[res.mat.id], D = res.design || {}, set = k => D[k] || new Set(), bends = res.ok ? D.bends.filter(b => !isHem(b.angle)) : [], who = makers(res, o), base = res.ctx.base, prog = !!o && o.id === 'prog';
  const hole = h => res.meas && res.meas.holes.find(q => q.id === h), all = (L, S) => L.length > 0 && L.every(q => S.has(q));
  const one = (q, least) => {
    const c = { holes: [], mates: [], bends: [], ...q, tol: q.tol * (wide ? wide.by : 1) }, B = c.bends.length ? bends.filter(b => c.bends.includes(b.id)) : bends, spring = B.map(b => Mt.springBand(res.mat, res.t, b.R, b.angle, own)).sort((a, b) => b.free - a.free)[0] || null, stuck = prog && !!res.ctx.last && B.some(b => res.ctx.last.has(b.id)), done = new Set();
    // In a die, the openings on the bent flanges have to wait for the bend. After a press brake, those of the tolerance
    // are drilled in a fixture that holds the part at the features it is measured from.
    const far = uniq([...c.holes, ...c.mates]).filter(h => hole(h) && hole(h).face !== base), mine = c.holes.length ? c.holes : c.mates, late = who.bend === 'die' && far.length ? far : mine, called = late.length && late.every(h => c.holes.includes(h)) ? (late.length > 1 ? 'them' : 'it') : namesOf(late.map(h => ({ kind: 'opening', label: holeLabel(hole(h) || {}) })));
    if (M.some(m => m.type === 'tolstep' && m.id === id)) done.add('step'); if (all(c.holes, set('drill'))) done.add('ream'); if (all(late, set('pafm'))) done.add('late'); if (spring && !stuck && who.bend === 'die' && (spring.strike || all(B.map(b => b.id), set('strike')))) done.add('hit');
    // an opening that is made after the bend is no longer in the stroke that cuts the others
    const cutLate = ['hole-hole', 'hole-edge'].includes(c.kind) && !!o && o.route !== 'brake', L2 = uniq([...c.holes, ...c.mates]), apart = cutLate && L2.some(h => set('pafm').has(h)) && (c.kind === 'hole-edge' || !all(L2, set('pafm')));
    return { q, ...c, ...checkTolerance(c, { id, apart, least, mat: res.mat, t: res.t, ...who, plain: !bends.length, spring, len: B.map(b => b.length), ids: B.map(b => b.id), stuck, late, called, cams: who.bend === 'die' ? late.filter(h => far.includes(h)).length : 0, done }) };
  };
  const C = (x.checks || [{ kind: x.kind, tol: x.tol }]).map(q => one(q)).sort((a, b) => a.ok - b.ok || !!a.can.length - !!b.can.length || a.tol / a.hold - b.tol / b.hold);
  // several questions that are not held: a way out has to answer all of them. Care in one station is over once the opening waits for the bend
  const rest = C.slice(1).filter(c => !c.ok); if (rest.length) C[0] = one(C[0].q, w => Math.max(0, ...rest.map(c => (c.can.some(v => v.id === w.id || (v.id === 'care' && w.id !== 'late')) ? 0 : c.hold / c.tol * C[0].tol))));
  const asked = x.checks ? x.value : x.tol;
  return { ...x, ...C[0], id, name: x.name || C[0].pair, asked, wider: wide ? wide.label : null, note: x.note || '', enough: asked * (wide ? wide.by : 1) * Math.max(1, ...C.map(c => c.hold / c.tol)) };
}
// What the general tolerance asks of the sizes of this part, and what is held. rows: equal ones together. need: the
// finest classes that are held, for what is cut and for sizes over a bend; null when no class is
const KIND = { hole: 'Size of an opening', angle: 'Angle of a bend', 'edge-bend': 'Edge to a bend', 'hole-bend': 'Opening to a bend', 'hole-hole-2': 'Across two bends' };
function generalOf(res, o) {
  const K = classesOf(res.set || {}); if (!K || !res.ok || res.ctx.draw) return null; const own = new Set(((res.an.pmi && res.an.pmi.list) || []).flatMap(x => x.checks.filter(c => c.kind === 'angle' && c.n === 1).flatMap(c => c.bends))), all = Object.keys(CLASSES), rows = new Map(), L = [];
  for (const x of sizesOf(res)) {
    const cls = x.bent ? K.bent : K.cut; if (!cls || (x.kind === 'angle' && own.has(x.bends[0]))) continue; const tol = asks(cls, x) ?? Infinity, j = judge(res, { id: 'general', name: x.what, value: tol, checks: [{ kind: x.kind, tol, n: x.n, bends: x.bends, holes: x.holes, mates: [], of: x.of }] }, o); L.push({ ...x, hold: j.hold }); if (!isFinite(tol)) continue;
    const k = `${x.kind}|${tol}|${j.hold}`, r = rows.get(k); if (r) Object.assign(r, { n: r.n + 1, bends: uniq([...r.bends, ...x.bends]), holes: uniq([...r.holes, ...x.holes]) }); else rows.set(k, { kind: x.kind, name: KIND[x.kind], n: 1, bends: x.bends.slice(), holes: x.holes.slice(), tol, hold: j.hold, ok: j.ok, unit: j.unit, bent: x.bent, can: j.can });
  }
  const held = (cls, bent) => L.filter(x => x.bent === bent).every(x => (asks(cls, x) ?? Infinity) >= x.hold - 1e-9), cut = all.slice(all.indexOf(K.cut)).find(c => held(c, false)) || null, bent = all.slice(all.indexOf(K.bent || K.cut)).find(c => held(c, true)) || null;
  return { ...K, name: res.set.general, rows: [...rows.values()].sort((a, b) => a.ok - b.ok), need: { cut, bent } };
}
// list: every tolerance with its answer, open: those of the file that have none, with the reason
export function tolerancesOf(res) {
  const L = (res.an && res.an.pmi) || { list: [], off: [], plain: 0, drawn: 0 }, typed = (res.set && res.set.tol) || [];
  return { list: [...L.list.filter(x => x.checks.length).map(x => ({ ...judge(res, x), from: 'file' })), ...typed.map(x => { const j = judge(res, x), t = x.kind === 'flat' ? `${fine(x.tol)} mm` : plusMinus(x.tol, j.unit); return { ...j, from: 'you', text: t, short: `${t}, ${low(j.name)}:` }; })], open: L.list.filter(x => !x.checks.length), off: L.off, plain: L.plain, drawn: L.drawn, read: L.list.length, general: generalOf(res) };
}

// what every way of making the part holds: Map option id -> { held, of, general: null without a class, else whether it is held }
export function heldBy(res) {
  const T = res.tol, out = new Map(); if (!T || !res.opts || !(T.list.length || T.general)) return out;
  for (const o of res.opts.list) if (o.ok) { const G = T.general && generalOf(res, o); out.set(o.id, { held: T.list.filter(x => judge(res, x.from === 'you' ? { kind: x.kind, tol: x.asked } : x, o).ok).length, of: T.list.length, general: G ? G.rows.every(r => r.ok) : null }); } return out;
}

// ---------- findings ----------
export function tolIssues(res) {
  const T = res.tol, out = [], seen = new Map();
  for (const x of T.list) {
    if (x.ok) continue;
    const free = freeWay(x), tail = free ? (free.id === 'measure' ? `needs ${free.how}` : 'needs care in the die') : x.can.length ? 'needs an extra step' : 'is too tight', key = `${x.short}|${x.title}`, twin = seen.get(key);
    // The leaning of a flange over its height is better written as an angle at the bend
    const v = up(x.enough, x.unit === '°' && !x.zone ? '°' : 'mm'), lean = x.zone && x.kind === 'angle', wide = lean ? `${plusMinus(x.hold, '°')} at ${x.n > 1 ? 'each bend' : 'the bend'}` : x.zone || x.kind === 'flat' ? `${x.round ? 'Ø' : ''}${f(v, 2)} mm` : plusMinus(v, x.unit);
    const fixes = free ? [] : [{ label: `Allow ${wide}`, mod: { type: 'tolerance', id: x.id, by: (lean ? x.enough : v) / x.asked, label: wide } }, ...x.can.filter(w => w.fix).map(w => w.fix)];
    if (twin) { twin.count++; twin.title = `${x.short} ${tail} (${twin.count}×)`; twin.tols.push(x.id); twin.where.faces3.push(...(x.faces || [])); twin.fixes.forEach((q, k) => { q.mod = [].concat(q.mod, fixes[k].mod); q.label = q.label.replace(/^(Make|Ream) it /, '$1 them '); }); continue; }
    const i = { code: 'tol', tols: [x.id], sev: free ? 'info' : 'major', count: 1, title: `${x.short} ${tail}`, because: x.why, detail: [x.note, x.title, x.tip, x.wider ? `You allowed ${x.wider} already.` : ''].filter(Boolean).join(' '), say: x.title, src: SRC.tol, where: { faces3: (x.faces || []).slice(), ...(x.holes[0] ? { hole: x.holes[0] } : {}), ...(x.bends.length ? { bend: x.bends[0] } : {}) }, fixes: fixes.map(q => ({ ...q })) };
    if (free && free.id === 'measure') i.ask = 'Does the press brake measure the angle while it bends?'; if (!free && x.unit !== '°') i.cad = { tol: true, what: `${x.name}, ${x.zone || x.kind === 'flat' ? 'width of the zone' : 'plus or minus'}`, now: x.asked, need: v }; seen.set(key, i); out.push(i);
  }
  for (const i of out) if (i.count > 1 && i.detail.includes('$')) i.detail += ` The price counts for each of the ${i.count}.`;
  for (const x of T.off) out.push({ code: 'tol-model', sev: 'major', count: 1, title: `${x.name}: the file says ${x.dia ? 'Ø' : ''}${f(x.says, 2)}, the model measures ${f(x.now, 2)} mm`, because: 'The tool is made from the model, but the part is measured against the dimension.', detail: 'One of the two is wrong. Correct it before the file goes to tooling.', cad: { what: `${x.name}, the dimension`, now: x.says, need: x.now, exact: true }, src: SRC.tol, where: { faces3: x.faces, ...(x.holes[0] ? { hole: x.holes[0] } : {}) }, fixes: [] });
  const g = T.general && generalIssue(T.general); if (g) out.push(g); out.forEach((i, n) => { i.id = `${i.code}-${n}`; i.wheres = i.wheres || [i.where]; }); return out;
}
// one finding for the title block: a line on the drawing settles it
const asWords = r => { const L = r.bends.map(b => b + 1).sort((a, b) => a - b), at = `bend${L.length > 1 ? 's' : ''} ${list(L)}`; return { hole: 'size of the openings', angle: `angle at ${at}`, 'edge-bend': `edge to ${at}`, 'hole-bend': `opening to ${at}`, 'hole-hole-2': `width across ${at}` }[r.kind]; };
function generalIssue(G) {
  const bad = G.rows.filter(r => !r.ok); if (!bad.length) return null; const over = bad.some(r => r.bent), cutting = bad.some(r => !r.bent), N = G.need, iso = c => `ISO 2768-${c}`, same = N.cut && N.cut === N.bent, hit = bad.every(r => r.can.some(w => w.id === 'hit')) ? bad : [], B = uniq(bad.flatMap(r => r.bends)), pm = (x, r) => plusMinus(x, r.unit);
  const label = !N.bent && over ? `Give the sizes over a bend tolerances of their own${cutting && N.cut ? `, and write ${iso(N.cut)}` : ''}` : same ? `Write ${iso(N.cut)}` : over ? `Write ${iso(N.bent)} for sizes over a bend${cutting && N.cut ? `, ${iso(N.cut)} for the rest` : ''}` : `Write ${iso(N.cut)}`;
  return { code: 'tol-general', sev: 'minor', count: 1, title: `${iso(G.name)} asks for more than ${over ? 'bends hold' : 'the cut holds'}`, because: `The title block counts for every size without a tolerance of its own${over ? ', also for sizes over a bend' : ''}.`, detail: `${bad.map(r => `${cap(asWords(r))}: ${pm(r.tol, r)} asked, about ${pm(r.hold, r)} held.`).join(' ')}`, src: SRC.general, where: B.length ? { bend: B[0] } : { hole: bad[0].holes[0] }, wheres: B.length ? B.map(b => ({ bend: b })) : bad[0].holes.map(h => ({ hole: h })), fixes: [{ label, mod: { type: 'general', cut: N.cut || G.cut, bent: over ? N.bent : G.bent } }, ...(hit.length ? [{ label: `Hit the bend${B.length > 1 ? 's' : ''} a second time`, opt: true, mod: { type: 'restrike', bends: B } }] : [])] };
}
// one line for the list of what passed
export function tolTest(T) {
  const G = T.general ? T.general.rows.map(r => ({ ok: r.ok, tol: r.tol, hold: r.hold, short: `${asWords(r)}, ${plusMinus(r.tol, r.unit)}` })) : [], L = [...T.list, ...G]; if (!L.length) return null; const w = L.reduce((a, x) => (x.tol / x.hold < a.tol / a.hold ? x : a));
  return { code: 'tol', name: 'Tolerances', n: L.length, bad: L.filter(x => !x.ok).length, reserve: w.tol / w.hold, text: `${T.list.length ? `${T.list.length} checked` : ''}${T.list.length && G.length ? ', and ' : ''}${G.length ? `ISO 2768-${T.general.name} on ${T.general.rows.reduce((s, r) => s + r.n, 0)} sizes` : ''}, the closest: ${low(w.short).replace(/:$/, '')}` };
}
