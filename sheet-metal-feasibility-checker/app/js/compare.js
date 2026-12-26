// Two versions of the same part: what is different, and whether every agreed change is in the new file. Positions are
// compared in the space of the STEP files, so it does not matter how the flat pattern is turned or which face it starts
// from. The part itself may also be turned or shifted. What it means for an existing die is in rework.js.
import { G } from './geom2d.js';
import { V } from './step.js';
import { measure } from './rules.js';
import { change, evaluate, flatMods, kindOf, notInCad } from './pipeline.js';
import { drawSetup, onCup } from './drawn.js';
import { isHem } from './sheet.js';
import { holeLabel } from './checks.js';
import { byId } from './materials.js';
import { fmtN as f } from './tooling.js';
import { low } from './explain.js';

const D2R = Math.PI / 180, dot2 = (a, b) => a[0] * b[0] + a[1] * b[1], sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], mid2 = L => [(L[0][0] + L[1][0]) / 2, (L[0][1] + L[1][1]) / 2], go = (p, u, k) => [p[0] + u[0] * k, p[1] + u[1] * k];
const TOL = 0.02, AREA = 2e-4; // mm: smaller differences come from writing the file. Share of the surface, the same
const list = L => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`);

// distance of an opening from the outside of a bend, measured on the face it lies on
const rel = (h, b) => (h.face === b.b.childFace ? V.dot(V.sub(h.p, b.outerC), b.toChild) : V.dot(V.sub(h.p, b.outer), b.toParent));

// ---------- one part, seen for a comparison: every bend, opening and shape with its place in space ----------
export function view({ an, base }) {
  const t = an.t, kind = kindOf(an), out = { an, base, t, kind, corners: [], holes: [], bends: [], features: [], places: [], cup: null }, seen = new Set();
  for (const e of an.edges) for (const p of [e.pts[0], e.pts[e.pts.length - 1]]) { const k = p.map(x => Math.round(x * 1e3)).join(); if (!seen.has(k)) { seen.add(k); out.corners.push(p); } }
  // blind holes and pockets, pins on top and thinner areas, and how far the cut edges are broken
  const E = an.broken; out.places = (an.warnings || []).filter(w => (w.code === 'blind' || w.code === 'boss') && w.p); out.edges = E && Math.max(E.round, E.chamfer) > 0.02 ? { v: Math.max(E.round, E.chamfer), cut: E.chamfer > E.round } : { v: 0 }; out.thin = (an.warnings || []).find(w => w.code === 'var-thickness') || null;
  if (kind === 'cup') { const s = drawSetup(an, byId('dc04')); if (s) out.cup = { d: s.d, H: s.H, flangeD: s.flangeD, punchR: s.punchR, dieR: s.dieR, place: { d: onCup(s, 'wall'), H: onCup(s, 'wall'), flangeD: onCup(s, 'flange'), punchR: onCup(s, 'punch'), dieR: onCup(s, 'die') }, holes: s.holes.map(h => ({ id: h.id, loc: h.loc, d: h.d, rho: h.rho, phi: h.phi, up: h.up, wallFaces: h.wallFaces })) }; return out; }
  if (!base) return out;
  const m = (out.m = measure(base, { t })), at = (face, p, h = -t / 2) => an.unflat(face, p, h), dir = (face, p, u) => V.norm(V.sub(at(face, go(p, u, 1)), at(face, p)));
  for (const b of base.bends) {
    const e = mid2(b.entry), x = mid2(b.exit), up = b.direction === 'up', sb = m.setback.get(b.id), outer = at(b.parentFace, go(e, b.u, sb), up ? -t : 0), outerC = at(b.childFace, go(x, b.u, -sb), up ? -t : 0), inner = at(b.parentFace, go(e, b.u, isHem(b.angle) ? b.R : b.R * Math.tan(b.angle * D2R / 2)), up ? 0 : -t);
    out.bends.push({ id: b.id, b, sb, outer, outerC, inner, d: dir(b.parentFace, e, b.dir), toParent: dir(b.parentFace, e, [-b.u[0], -b.u[1]]), toChild: dir(b.childFace, x, b.u) });
  }
  // an opening that runs into a bend belongs to the face its centre lies on
  // the reliefs of a lanced tab are compared with the reliefs, not with the holes
  for (const h of m.holes) { if (h.relief != null) continue; let face = h.face; for (const x of h.bends) if (x.crosses) { const b = base.bends.find(q => q.id === x.bend), s = dot2(sub2(h.c, b.entry[0]), b.u); face = s > b.BA / 2 ? b.childFace : b.parentFace; } let c = at(face, h.c); if (!c) continue; if (h.type === 'round') { const w = (h.wallFaces || []).map(i => an.faces[i]).find(q => q && q.kind === 'cyl' && q.axis); if (w) c = V.add(w.axis.o, V.mul(w.axis.d, V.dot(V.sub(c, w.axis.o), w.axis.d))); } out.holes.push({ id: h.id, h, face, p: c, n: V.norm(V.sub(at(face, h.c, 1), at(face, h.c, 0))) }); }
  // a lanced tab lies where its bend is: its slit can have any shape
  for (const q of base.features) { const b = q.kind === 'lance' && base.bends.find(x => x.id === q.bend), m0 = b ? mid2(b.entry) : q.c, c = at(q.face, m0); if (c) out.features.push({ id: q.id, q, p: c, n: V.norm(V.sub(at(q.face, m0, 1), at(q.face, m0, 0))) }); } return out;
}

// ---------- where the new part lies ----------
const ID = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] }, rot = (M, p) => M.R.map(r => r[0] * p[0] + r[1] * p[1] + r[2] * p[2]), put = (M, p) => V.add(rot(M, p), M.t);
function grid(P, s) { const g = new Map(); P.forEach(p => { const k = p.map(x => Math.round(x / s)).join(); if (!g.has(k)) g.set(k, []); g.get(k).push(p); }); return { has(q, tol) { const c = q.map(x => Math.round(x / s)); for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) for (let k = -1; k < 2; k++) { const L = g.get(`${c[0] + i},${c[1] + j},${c[2] + k}`); if (L && L.some(p => V.dist(p, q) < tol)) return true; } return false; } }; }
// share of the corners of A that lie on a corner of B
const hits = (M, A, gb, tol = 0.05) => A.reduce((s, p) => s + (gb.has(put(M, p), tol) ? 1 : 0), 0) / Math.max(1, A.length);
// the directions a drawing would use: the longest bend, or the long side of the flat sheet
function frame(v) {
  const bf = v.an.baseFrame; if (v.kind === 'cup' || !bf) { const w = (v.an.drawnWalls || [])[0]; if (!w) return null; const x = V.perp(w.axis.d); return [x, V.cross(w.axis.d, x), w.axis.d]; }
  const b = v.bends.slice().sort((a, c) => c.b.length - a.b.length)[0], a = v.m ? v.m.minRect.ang : 0, x = b ? b.d : V.norm(V.add(V.mul(bf.u, Math.cos(a)), V.mul(bf.v, Math.sin(a)))), z = bf.n; return [x, V.cross(z, x), z];
}
const TURNS = (() => { const L = [], e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]; for (const i of [0, 1, 2]) for (const j of [0, 1, 2]) if (i !== j) for (const a of [1, -1]) for (const b of [1, -1]) { const x = V.mul(e[i], a), y = V.mul(e[j], b); L.push([x, y, V.cross(x, y)]); } return L; })();
// share of the bends and openings of A that have a partner close by in B
function partners(M, A, B, tol = 6) {
  const n = A.bends.length + A.holes.length; if (!n) return 0; const D = d => rot(M, d); let k = 0;
  for (const x of A.bends) if (B.bends.some(y => Math.abs(V.dot(D(x.d), y.d)) > 0.995 && V.len(V.cross(V.sub(put(M, x.outer), y.outer), y.d)) < tol)) k++;
  for (const x of A.holes) if (B.holes.some(y => y.h.type === x.h.type && Math.abs(V.dot(D(x.n), y.n)) > 0.7 && V.dist(put(M, x.p), y.p) < tol)) k++; return k / n;
}
// two versions of one CAD file share their coordinates, so that is tried first
export function findPose(A, B) {
  const gb = grid(B.corners, 0.1), own = hits(ID, A.corners, gb); if (own > 0.3 || partners(ID, A, B) > 0.5) return { M: ID, share: own, moved: false }; const FA = frame(A), FB = frame(B); let best = { M: ID, share: own, moved: false }; if (!FA || !FB) return best;
  const some = L => (L.length <= 140 ? L : L.filter((_, i) => i % Math.ceil(L.length / 140) === 0)), PA = some(A.corners), PB = some(B.corners);
  for (const T of TURNS) {
    // R takes the axes of A to the turned axes of B
    const ax = T.map(r => V.add(V.add(V.mul(FB[0], r[0]), V.mul(FB[1], r[1])), V.mul(FB[2], r[2]))), R = [0, 1, 2].map(i => [0, 1, 2].map(j => ax[0][i] * FA[0][j] + ax[1][i] * FA[1][j] + ax[2][i] * FA[2][j])), votes = new Map(); let top = null;
    for (const a of PA) { const q = rot({ R }, a); for (const b of PB) { const d = V.sub(b, q), k = d.map(x => Math.round(x * 5)).join(), v = votes.get(k) || { n: 0, s: [0, 0, 0] }; v.n++; v.s = V.add(v.s, d); votes.set(k, v); if (!top || v.n > top.n) top = v; } }
    if (!top) continue; const M = { R, t: V.mul(top.s, 1 / top.n) }, share = hits(M, A.corners, gb); if (share > best.share + 0.1) best = { M, share, moved: true };
  }
  return best;
}
// pairs of two lists, the cheapest first; cost returns null when the two cannot belong together
function pairUp(LA, LB, cost) { const all = []; for (const a of LA) for (const b of LB) { const c = cost(a, b); if (c != null) all.push([c, a, b]); } all.sort((x, y) => x[0] - y[0]); const out = new Map(), used = new Set(); for (const [, a, b] of all) if (!out.has(a) && !used.has(b)) { out.set(a, b); used.add(b); } return out; }

// openings of two cups. A cup can be turned about its axis, so first comes the turn that most of them agree on
const WHERE = { bottom: 'in the bottom', flange: 'in the flange', wall: 'in the wall' };
function cupHoles(P, Q, out, add) {
  const off = (x, y, m, s) => { const g = y.phi - m * x.phi - s; return x.loc === 'wall' ? Math.hypot(2 * y.rho * Math.sin(g / 2), y.up - x.up) : Math.hypot(y.rho * Math.cos(g) - x.rho, y.rho * Math.sin(g)); }, tries = [[1, 0]]; let best = null;
  for (const x of P.holes) for (const y of Q.holes) if (x.loc === y.loc && x.rho > 0.5 && y.rho > 0.5) for (const m of [1, -1]) tries.push([m, y.phi - m * x.phi]);
  for (const [m, s] of tries) { const n = P.holes.reduce((q, x) => q + (Q.holes.some(y => y.loc === x.loc && off(x, y, m, s) < 0.05) ? 1 : 0), 0); if (!best || n > best.n) best = { m, s, n }; } out.spin = best;
  const pairs = pairUp(P.holes, Q.holes, (x, y) => { const d = x.loc === y.loc ? off(x, y, best.m, best.s) : 1e9; return d < Math.max(10, 0.3 * P.d) ? d + Math.abs(x.d - y.d) / 2 : null; }), name = h => `Hole Ø${f(h.d, 2)} ${WHERE[h.loc]}`;
  for (const [x, y] of pairs) { out.holes.set(x.id, y.id); const by = off(x, y, best.m, best.s), id = { hole: [x.id, y.id], name: name(x) }; if (Math.abs(x.d - y.d) > 0.03) add({ code: 'hole-size', ...id, title: `${name(x)} is now Ø${f(y.d, 2)}`, what: 'Diameter', was: x.d, now: y.d, unit: 'mm' }); if (by > 0.05) add({ code: 'hole-moved', ...id, title: `${name(x)} moved ${f(by, 2)} mm`, what: x.loc === 'wall' ? 'Height above the bottom' : 'Distance from the axis', was: x.loc === 'wall' ? x.up : x.rho, now: y.loc === 'wall' ? y.up : y.rho, unit: 'mm' }); }
  const got = new Set(out.holes.values()); for (const x of P.holes) if (!out.holes.has(x.id)) add({ code: 'hole-gone', hole: [x.id, null], title: `${name(x)} removed` }); for (const y of Q.holes) if (!got.has(y.id)) add({ code: 'hole-new', hole: [null, y.id], title: `${name(y)} added` });
}

// what no press makes: a blind hole or pocket, a pin on top and a thinner area, and cut edges that are rounded or chamfered
function odds(A, B, M, out, add) {
  const size = x => (x.round ? `Ø${f(x.w, 2)}` : `${f(x.w)} × ${f(x.l)}`), name = x => `${x.code === 'boss' ? (x.round ? 'Pin' : 'Block') : x.round ? 'Blind hole' : 'Pocket'} ${size(x)}`, deep = x => `${f(x.h, 2)} mm ${x.code === 'boss' ? 'high' : 'deep'}`, off = (x, y) => { const d = V.sub(y.p, put(M, x.p)); return V.len(V.sub(d, V.mul(y.n, V.dot(d, y.n)))); };
  const pairs = pairUp(A.places, B.places, (x, y) => (x.code === y.code && x.round === y.round && V.dot(rot(M, x.n), y.n) > 0.7 && off(x, y) < Math.max(20, x.l) ? off(x, y) + Math.abs(x.w - y.w) / 2 : null)), got = new Set(pairs.values());
  for (const [x, y] of pairs) { out.places.set(x.id, y.id); const id = { place: [x.id, y.id], mark: { old: put(M, x.p), new: y.p } }, by = off(x, y), was = size(x), now = size(y); if (Math.max(Math.abs(x.w - y.w), Math.abs(x.l - y.l)) > 0.03) add({ code: 'place', ...id, title: `${name(x)} is now ${now}`, what: x.round ? 'Diameter' : was.split(' × ')[0] === now.split(' × ')[0] ? 'Length' : 'Width', ...(x.round || Math.abs(x.w - y.w) > 0.03 ? { was: x.w, now: y.w } : { was: x.l, now: y.l }), unit: 'mm' }); if (Math.abs(x.h - y.h) > TOL) add({ code: 'place', ...id, title: `${name(y)} is ${y.h > x.h ? (y.code === 'boss' ? 'higher' : 'deeper') : y.code === 'boss' ? 'lower' : 'less deep'}`, what: y.code === 'boss' ? 'Height' : 'Depth', was: x.h, now: y.h, unit: 'mm' }); if (by > 0.05) add({ code: 'place', ...id, title: `${name(y)} moved ${f(by, 2)} mm`, unit: 'mm' }); }
  for (const x of A.places) if (!pairs.has(x)) add({ code: 'place-gone', place: [x.id, null], mark: { old: put(M, x.p) }, title: `${name(x)}, ${deep(x)}, is gone` }); for (const y of B.places) if (!got.has(y)) add({ code: 'place-new', place: [null, y.id], mark: { new: y.p }, title: `${name(y)}, ${deep(y)}, is new` });
  const p = A.thin, q = B.thin; if (p && q) out.places.set(p.id, q.id); if (p && q ? Math.abs(p.t - q.t) > 0.005 || Math.abs(p.vol / q.vol - 1) > 0.02 : p || q) add({ code: q ? (p ? 'place' : 'place-new') : 'place-gone', place: [p && p.id, q && q.id], title: !q ? `The area that was only ${f(p.t, 2)} mm thick is gone` : p ? 'The area that is thinner changed' : `Part of the sheet is only ${f(q.t, 2)} mm thick now`, what: 'Thickness there', was: p ? p.t : null, now: q ? q.t : null, unit: 'mm' });
  const u = A.edges, v = B.edges; if (Math.abs(u.v - v.v) > 0.02 || (u.v && v.v && u.cut !== v.cut)) add({ code: 'edges', title: !v.v ? 'The cut edges are square now' : `The cut edges are ${v.cut ? 'chamfered' : 'rounded'}${u.v && u.cut === v.cut ? (v.v > u.v ? ' more' : ' less') : ' now'}`, what: (v.v ? v.cut : u.cut) ? 'Chamfer along the edges' : 'Radius along the edges', was: u.v, now: v.v, unit: 'mm' });
}

// ---------- the comparison ----------
// A, B: { an, base } of the two files. Every change: { code, title, what, was, now, unit, hole|bend|feature (ids in the
// old and new file), mark: { old, new } places in space }
export function compareParts(a, b) {
  const A = a.corners ? a : view(a), B = b.corners ? b : view(b), changes = [], add = c => changes.push(c), rest = () => { const x = A.an.totalArea, y = B.an.totalArea; if (!changes.length && x > 0 && y > 0 && Math.abs(y / x - 1) > AREA) add({ code: 'other', title: 'Something else changed. This app cannot say what', what: 'Surface of the part', was: x, now: y, unit: 'mm²' }); }, out = { A, B, changes, holes: new Map(), bends: new Map(), features: new Map(), places: new Map(), faces: new Map(), sides: new Map() }, name = { none: 'not a sheet metal part', drawn: 'a pressed shape', cup: 'a drawn cup', bent: 'a bent part', flat: 'a flat part' };
  const pose = (out.pose = findPose(A, B)), M = pose.M; out.alike = pose.share;
  if (A.kind !== B.kind && !(A.base && B.base)) { add({ code: 'kind', title: `The old file is ${name[A.kind]}, the new one ${name[B.kind]}` }); out.same = false; return out; }
  if (Math.abs(A.t - B.t) > 0.005) add({ code: 'thickness', title: `The sheet is ${B.t > A.t ? 'thicker' : 'thinner'}`, what: 'Thickness', was: A.t, now: B.t, unit: 'mm' });
  odds(A, B, M, out, add);
  if (A.cup && B.cup) { for (const [k, what] of [['d', 'Inside diameter'], ['H', 'Depth of the cup'], ['flangeD', 'Flange diameter'], ['punchR', 'Bottom radius'], ['dieR', 'Upper radius']]) { const x = A.cup[k], y = B.cup[k]; if ((x == null) !== (y == null)) add({ code: 'cup', key: k, title: `${what}: ${y == null ? 'removed' : 'new'}`, what, was: x, now: y, unit: 'mm' }); else if (x != null && Math.abs(x - y) > TOL) add({ code: 'cup', key: k, title: `${what} changed`, what, was: x, now: y, unit: 'mm' }); } cupHoles(A.cup, B.cup, out, add); }
  if (!A.base || !B.base) { rest(); out.same = !changes.length; return out; }
  const all = V.sub(A.corners.reduce((s, p) => s.map((v, i) => Math.max(v, p[i])), [-1e9, -1e9, -1e9]), A.corners.reduce((s, p) => s.map((v, i) => Math.min(v, p[i])), [1e9, 1e9, 1e9])), far = Math.max(20, 0.15 * V.len(all)), P = p => put(M, p), N = d => rot(M, d);

  // bends: the same axis direction, then the nearest corner line
  const line = (x, y) => { const g = p => { const q = V.sub(p, y.outer); return V.len(V.sub(q, V.mul(y.d, V.dot(q, y.d)))); }, i = V.sub(P(x.inner), y.inner); return Math.min(g(P(x.outer)), V.len(V.sub(i, V.mul(y.d, V.dot(i, y.d))))); };
  const bends = pairUp(A.bends, B.bends, (x, y) => { if (Math.abs(V.dot(N(x.d), y.d)) < 0.995) return null; const c = line(x, y), s = Math.abs(V.dot(V.sub(P(x.outer), y.outer), y.d)), side = Math.max(V.dot(N(x.toParent), y.toParent) + V.dot(N(x.toChild), y.toChild), V.dot(N(x.toParent), y.toChild) + V.dot(N(x.toChild), y.toParent)); return c > far || s > Math.max(far, (x.b.length + y.b.length) / 2) || side < 0.8 ? null : c + 0.2 * s + 0.5 * Math.abs(x.b.R - y.b.R) + 5 * (2 - side); });
  for (const [x, y] of bends) {
    out.bends.set(x.id, y.id); const swap = V.dot(N(x.toParent), y.toChild) + V.dot(N(x.toChild), y.toParent) > V.dot(N(x.toParent), y.toParent) + V.dot(N(x.toChild), y.toChild) + 1e-6; out.sides.set(x.id, swap); for (const [p, q] of swap ? [[x.b.parentFace, y.b.childFace], [x.b.childFace, y.b.parentFace]] : [[x.b.parentFace, y.b.parentFace], [x.b.childFace, y.b.childFace]]) if (!out.faces.has(p)) out.faces.set(p, q);
    const id = { bend: [x.id, y.id], mark: { old: x.outer, new: y.outer } }, nm = `Bend ${y.id + 1}`; if (Math.abs(x.b.R - y.b.R) > TOL) add({ code: 'radius', ...id, title: `${nm}: inside radius`, what: 'Inside radius', was: x.b.R, now: y.b.R, unit: 'mm' }); if (Math.abs(x.b.angle - y.b.angle) > 0.05) add({ code: 'angle', ...id, title: `${nm}: angle`, what: 'Bend angle', was: x.b.angle, now: y.b.angle, unit: '°' }); if (Math.abs(x.b.length - y.b.length) > 0.05) add({ code: 'width', ...id, title: `${nm}: width of the flange`, what: 'Width along the bend', was: x.b.length, now: y.b.length, unit: 'mm' }); if (x.b.even === false && y.b.even !== false) add({ code: 'even', ...id, title: `${nm}: outside radius now fits the sheet`, what: 'Outside radius', was: x.b.rOut, now: y.b.rOut, unit: 'mm' });
  }
  for (const x of A.bends) if (!out.bends.has(x.id)) add({ code: 'bend-gone', bend: [x.id, null], mark: { old: x.outer }, title: `Bend ${x.id + 1} of the old file is gone`, what: 'Angle', was: x.b.angle, now: null, unit: '°' }); const taken = new Set(out.bends.values()); for (const y of B.bends) if (!taken.has(y.id)) add({ code: 'bend-new', bend: [null, y.id], mark: { new: y.outer }, title: `Bend ${y.id + 1} is new`, what: 'Angle', was: null, now: y.b.angle, unit: '°' });
  if (!A.bends.length && !B.bends.length) out.faces.set(A.an.baseFace, B.an.baseFace);

  // lengths: outside measures of the flanges, and widths between two bends of one face
  const flange = (v, id) => v.m.flanges.find(q => q.bend === id), known = new Map(), know = (face, v) => { if (!known.has(face)) known.set(face, []); known.get(face).push(v); }, duoOf = (v, i, j) => v.m.duos.find(d => (d.a === i && d.b === j) || (d.a === j && d.b === i)), wide = (v, d) => d.web + v.m.setback.get(d.a) + v.m.setback.get(d.b), inDuo = new Set();
  for (const d of A.m.duos) { for (const id of [d.a, d.b]) inDuo.add(`${id}|${d.face}`); const i = out.bends.get(d.a), j = out.bends.get(d.b), e = i != null && j != null ? duoOf(B, i, j) : null; if (!e) continue; const was = wide(A, d), now = wide(B, e); if (Math.abs(was - now) > TOL + 0.01) add({ code: 'span', bend: [d.b, j], also: [d.a, i], face: [d.face, e.face], title: `Distance from bend ${i + 1} to bend ${j + 1}`, what: 'Outside to outside', was, now, unit: 'mm', mark: { old: A.bends.find(b => b.id === d.b).outer, new: B.bends.find(b => b.id === j).outer } }); }
  for (const [x, y] of bends) {
    const p = flange(A, x.id), q = flange(B, y.id), swap = out.sides.get(x.id); if (!p || !q) continue;
    for (const s of ['child', 'parent']) { const c = p[s], e = q[swap ? (s === 'child' ? 'parent' : 'child') : s]; if (!c || !e || c.med == null || e.med == null || inDuo.has(`${x.id}|${c.face}`)) continue; const was = c.med + x.sb, now = e.med + y.sb, d = now - was; if (Math.abs(d) < TOL + 0.01) continue; know(c.face, { bend: x.id, q: d, end: was }); const leaf = s === 'child' && !A.base.bends.some(z => z.parentFace === c.face); add({ code: 'flange', bend: [x.id, y.id], side: s, face: [c.face, e.face], title: leaf ? `Flange at bend ${y.id + 1}` : `Face beside bend ${y.id + 1}`, what: 'Length, outside', was, now, unit: 'mm', mark: { old: x.outer, new: y.outer } }); }
  }

  // openings: the same place first, then the same size nearby, then anything close
  const size = h => (h.type === 'round' ? [h.d, h.d] : [h.w, h.l]), alike = (x, y) => x.type === y.type && size(x).every((v, i) => Math.abs(v - size(y)[i]) < 0.03), gap = (x, y) => V.dist(P(x.p), y.p), side = (x, y) => Math.abs(V.dot(N(x.n), y.n)) > 0.7;
  const holes = pairUp(A.holes, B.holes, (x, y) => { if (!side(x, y)) return null; const g = gap(x, y), s = alike(x.h, y.h); return s ? (g < 0.6 * A.t ? g : g < far ? 10 + g : null) : g < Math.max(1, 0.25 * x.h.w) ? 5 + g + Math.abs(x.h.w - y.h.w) : g < Math.max(3, x.h.w) ? 1e3 + g : null; });
  // how far a hole lies from the bends of its face: along the bend, and from the outside of the bend
  const shift = (x, y) => {
    const d = V.sub(y.p, P(x.p)), flat = V.sub(d, V.mul(y.n, V.dot(d, y.n))), L = [{ along: null, off: null, by: V.len(flat), v: flat }];
    for (const [i, j] of out.bends) { const p = A.bends.find(b => b.id === i), q = B.bends.find(b => b.id === j); if (![p.b.parentFace, p.b.childFace].includes(x.face) || ![q.b.parentFace, q.b.childFace].includes(y.face) || isHem(p.b.angle)) continue; const was = rel(x, p), now = rel(y, q), along = V.dot(V.sub(y.p, P(x.p)), q.d); L.push({ bend: [i, j], was, now, off: now - was, along, by: Math.hypot(now - was, along) }); }
    const best = L.reduce((s, q) => (q.by < s.by - 1e-6 ? q : s)); if (best.by < TOL + 0.01) return null;
    const near = L.filter(q => q.bend).sort((s, q) => Math.abs(q.was) - Math.abs(s.was)).pop(); return near && Math.abs(near.by - best.by) < 0.05 ? near : best;
  };
  const taken2 = new Set(), moves = new Map(), sizes = new Map(), plural = (name, n) => (n > 1 ? name.replace(/^(\w+)/, (_, w) => `${n} ${w.toLowerCase()}s`) : name);
  for (const [x, y] of holes) {
    out.holes.set(x.id, y.id); taken2.add(y.id); const id = { hole: [x.id, y.id], mark: { old: x.p, new: y.p } }, h = x.h, k = y.h, s = shift(x, y);
    if (s) { const by = Math.round(s.by * 100) / 100, a = s.bend ? Math.abs(s.along) : 0, o = s.bend ? s.off : 0, edge = !s.bend || Math.abs(o) < 0.03, key = `${holeLabel(h)}|${f(by, 2)}|${s.bend ? `${s.bend[1]}|${f(o, 2)}|${f(a, 2)}` : f(0)}`; if (moves.has(key)) { const c = moves.get(key); c.list.push(id); } else { const c = { code: 'hole-moved', ...id, list: [id], by, to: s.bend ? s.bend[1] : null, name: holeLabel(h), what: edge ? 'Nearest edge of the part to the rim of the hole' : `Centre to the outside of bend ${s.bend[1] + 1}`, was: edge ? h.edge.d : s.was, now: edge ? k.edge.d : s.now, unit: 'mm', how: s.bend ? [Math.abs(o) > 0.03 ? `${f(Math.abs(o), 2)} mm ${o > 0 ? 'away from' : 'towards'} bend ${s.bend[1] + 1}` : '', a > 0.03 ? `${f(a, 2)} mm along ${Math.abs(o) > 0.03 ? 'it' : `bend ${s.bend[1] + 1}`}` : ''].filter(Boolean).join(' and ') : `${f(by, 2)} mm` }; moves.set(key, c); add(c); } }
    if (!alike(h, k)) { const key = `${holeLabel(h)}|${holeLabel(k)}`; if (sizes.has(key)) sizes.get(key).list.push(id); else { const c = { code: 'hole-size', ...id, list: [id], name: holeLabel(h), to: h.type === k.type ? holeLabel(k).replace(/^\S+ /, '') : holeLabel(k).replace(/^[A-Z]/, c => c.toLowerCase()), what: h.type === 'round' && k.type === 'round' ? 'Diameter' : 'Width', was: h.w, now: k.w, unit: 'mm' }; sizes.set(key, c); add(c); } }
    else if (h.type !== 'round' && h.rc != null && k.rc != null && Math.abs(h.rc - k.rc) > 0.05) add({ code: 'hole-corner', ...id, name: holeLabel(h), title: `${holeLabel(h)}: corner radius`, what: 'Corner radius', was: h.rc, now: k.rc, unit: 'mm' });
    const u = h.sink || h.bore, w = k.sink || k.bore; if (!u !== !w) add({ code: 'hole-sink', ...id, name: holeLabel(h), title: `${holeLabel(h)}: countersink ${w ? 'added' : 'removed'}`, what: 'Depth of the countersink', was: u ? u.depth : null, now: w ? w.depth : null, unit: 'mm' }); else if (u && Math.abs(u.depth - w.depth) > TOL) add({ code: 'hole-sink', ...id, name: holeLabel(h), title: `Countersink of ${low(holeLabel(h))}`, what: 'Depth of the countersink', was: u.depth, now: w.depth, unit: 'mm' });
  }
  for (const c of moves.values()) c.title = `${plural(c.name, c.list.length)} moved ${c.how}`; for (const c of sizes.values()) c.title = `${plural(c.name, c.list.length)} ${c.list.length > 1 ? 'are' : 'is'} now ${c.to}`;
  const lone = (L, code, word) => { const g = new Map(); for (const x of L) { const k = holeLabel(x.h); if (!g.has(k)) g.set(k, []); g.get(k).push(x); } for (const [k, q] of g) add({ code, hole: code === 'hole-gone' ? [q[0].id, null] : [null, q[0].id], list: q.map(x => ({ hole: code === 'hole-gone' ? [x.id, null] : [null, x.id], mark: code === 'hole-gone' ? { old: x.p } : { new: x.p } })), name: k, title: `${plural(k, q.length)} ${word}`, mark: code === 'hole-gone' ? { old: q[0].p } : { new: q[0].p } }); };
  lone(A.holes.filter(x => !out.holes.has(x.id)), 'hole-gone', 'removed'); lone(B.holes.filter(y => !taken2.has(y.id)), 'hole-new', 'added');

  // formed shapes
  const shapes = pairUp(A.features, B.features, (x, y) => (x.q.kind === y.q.kind && side(x, y) && gap(x, y) < far ? gap(x, y) : null)), WORD = { collar: 'Collar', emboss: 'Emboss', louvre: 'Louvre', bridge: 'Bridge', lance: 'Tab', half: 'Half shear' }, DIM = [['d', 'Inside diameter'], ['H', 'Total height'], ['h', 'Height'], ['w', 'Width'], ['l', 'Length'], ['wall', 'Wall thickness']], got = new Set();
  for (const [x, y] of shapes) { out.features.set(x.id, y.id); got.add(y.id); const id = { feature: [x.id, y.id], mark: { old: x.p, new: y.p } }, w = WORD[x.q.kind] || 'Shape', g = gap(x, y), d = V.sub(y.p, P(x.p)), s = V.len(V.sub(d, V.mul(y.n, V.dot(d, y.n)))); for (const [k, what] of DIM) if (x.q[k] != null && y.q[k] != null && Math.abs(x.q[k] - y.q[k]) > 0.05 && !(k !== 'H' && k !== 'd' && x.q.kind === 'collar' && k !== 'wall')) add({ code: 'shape', key: k, ...id, title: `${w} ${+y.id.slice(1) + 1}: ${(k === 'd' && x.q.kind !== 'collar' ? 'Diameter' : what).toLowerCase()}`, what: k === 'd' && x.q.kind !== 'collar' ? 'Diameter' : what, was: x.q[k], now: y.q[k], unit: 'mm' }); if (g > 0.05 && s > 0.05) add({ code: 'shape', key: 'at', ...id, title: `${w} ${+y.id.slice(1) + 1} moved ${f(s, 2)} mm`, unit: 'mm' }); }
  for (const x of A.features) if (!out.features.has(x.id)) add({ code: 'shape-gone', feature: [x.id, null], mark: { old: x.p }, title: `${WORD[x.q.kind] || 'Shape'} ${+x.id.slice(1) + 1} of the old file is gone` }); for (const y of B.features) if (!got.has(y.id)) add({ code: 'shape-new', feature: [null, y.id], mark: { new: y.p }, title: `${WORD[y.q.kind] || 'Shape'} ${+y.id.slice(1) + 1} is new` });

  // reliefs at the bend ends
  const rl = new Map();
  for (const [x, y] of bends) { const same = V.dot(N(x.d), y.d) > 0; for (const end of [0, 1]) { const p = A.m.reliefs.find(r => r.bend === x.id && r.end === end), q = B.m.reliefs.find(r => r.bend === y.id && r.end === (same ? end : 1 - end)); if (!p || !q) continue; const step = 0.1 + A.t / 10, diff = p.kind !== q.kind ? (p.kind === 'relief' ? (q.kind === 'none' ? 'removed' : 'open to the edge now') : q.kind === 'relief' ? 'added' : p.kind === 'none' ? 'open to the edge now' : 'closed') : p.kind === 'relief' && (Math.abs(p.w - q.w) > step || Math.abs(p.depth - q.depth) > step) ? 'changed' : null; if (!diff) continue; const k = `${diff}|${q.kind === 'relief' ? `${f(q.w)}|${f(q.depth)}` : ''}`; if (!rl.has(k)) rl.set(k, { diff, q, p, L: [] }); rl.get(k).L.push({ bend: [x.id, y.id], end: [end, q.end], place: q.at || p.at }); } }
  for (const { diff, q, p, L } of rl.values()) add({ code: 'relief', bend: L[0].bend, list: L, title: diff === 'open to the edge now' ? (ids => `Bend${ids.length > 1 ? 's' : ''} ${list(ids)} end${ids.length > 1 ? '' : 's'} at a free edge now`)([...new Set(L.map(q => q.bend[1] + 1))].sort((x, y) => x - y)) : `Relief ${diff} at ${L.length > 1 ? `${L.length} bend ends` : `bend ${L[0].bend[1] + 1}`}`, what: diff === 'open to the edge now' ? null : 'Width of the relief', was: p.kind === 'relief' ? p.w : null, now: q.kind === 'relief' ? q.w : null, unit: 'mm', mark: { new: B.bends.find(b => b.id === L[0].bend[1]).outer } });

  // outlines, face by face, after every length that is already known to differ
  const odd = new Set([...rl.values()].flatMap(r => r.L.map(q => `${q.bend[0]}|${q.end[0]}`)));
  for (const [fa, fb] of out.faces) {
    const pa = A.base.facePolys.get(fa), pb = B.base.facePolys.get(fb); if (!pa || !pb || pa.pts.length < 3 || pb.pts.length < 3) continue; const ref = [...bends].filter(([x, y]) => [x.b.parentFace, x.b.childFace].includes(fa) && [y.b.parentFace, y.b.childFace].includes(fb) && !isHem(x.b.angle)), [x0, y0] = ref[0] || [];
    // both outlines in one plane: along the first bend and away from it, or simply where they lie in space
    let QA, QB, near = [], free = [[0, 0]];
    if (x0) {
      const to = (v, x, face, d, pose) => { const on = face === x.b.childFace; return p => { const s = dot2(sub2(p, x.b.entry[0]), x.b.u), c = v.an.unflat(face, p, -v.t / 2); return [V.dot(pose(c), d), (on ? s - x.b.BA : -s) + x.sb]; }; }, ta = to(A, x0, fa, y0.d, P), tb = to(B, y0, fb, y0.d, p => p); QA = pa.pts.map(ta); QB = pb.pts.map(tb);
      for (const k of known.get(fa) || []) if (k.bend === x0.id) free.push([0, k.q]);
      for (const [x, y] of ref) { const la = x.b[fa === x.b.childFace ? 'exit' : 'entry'].map(ta), lb = y.b[fb === y.b.childFace ? 'exit' : 'entry'].map(tb); if (V.dot(N(x.d), y.d) < 0) lb.reverse(); near.push([la, lb, x]); for (const i of [0, 1]) free.push(sub2(lb[i], la[i])); for (const k of known.get(fa) || []) if (k.bend === x.id && x !== x0) { const m = mid2(la), e = ta(go(mid2(x.b.entry), x.b.u, fa === x.b.childFace ? x.b.BA + 1 : -1)), u = sub2(e, m), n = Math.hypot(...u) || 1; free.push([u[0] / n * k.q, u[1] / n * k.q]); } }
      const kinds = []; for (const v of free) if (!kinds.some(w => Math.hypot(w[0] - v[0], w[1] - v[1]) < 1e-3)) kinds.push(v); for (const v of kinds.slice()) for (const w of kinds.slice()) if (v !== w && kinds.length < 60) kinds.push([v[0] + w[0], v[1] + w[1]]); free = kinds;
    } else { const bf = B.an.baseFrame, o = bf.o, to = c => [V.dot(V.sub(c, o), bf.u), V.dot(V.sub(c, o), bf.v)]; QA = pa.pts.map(p => to(P(A.an.unflat(fa, p, -A.t / 2)))); QB = pb.pts.map(p => to(B.an.unflat(fb, p, -B.t / 2))); }
    // corners that belong to a bend line, to an opening or to a relief: those are listed on their own
    const rim = (v, pts) => pts.map(p => v.m.holes.some(h => h.bends.some(b => b.crosses) && G.distToPoly(p, h.pts) < 0.05)), ra = rim(A, pa.pts), rb = rim(B, pb.pts), skip = p => near.some(([la, lb, x]) => [la, lb].some(L => G.segDist(p, L[0], L[1]) < 0.3 + Math.abs(x.sb - A.m.setback.get(x.id)) || [0, 1].some(i => odd.has(`${x.id}|${i}`) && Math.hypot(p[0] - L[i][0], p[1] - L[i][1]) < 5 * A.t + 6)));
    const worst = (P1, P2, sign) => { let w = { d: 0, p: null, k: -1 }; P1.forEach((p, k) => { if ((sign > 0 ? ra : rb)[k] || skip(p)) return; let d = Infinity; for (const v of free) { d = Math.min(d, G.distToPoly([p[0] + sign * v[0], p[1] + sign * v[1]], P2)); if (d < TOL) break; } if (d > w.d) w = { d, p, k }; }); return w; }, wa = worst(QA, QB, 1), wb = worst(QB, QA, -1), w = wa.d > wb.d ? wa : wb;
    if (w.d > 0.05 + 1.5 * Math.abs(A.edges.v - B.edges.v)) add({ code: 'outline', face: [fa, fb], bend: x0 ? [x0.id, y0.id] : null, title: `Outline of the ${x0 ? (B.base.bends.some(b => b.childFace === fb) && !B.base.bends.some(b => b.parentFace === fb) ? `flange at bend ${y0.id + 1}` : `face beside bend ${y0.id + 1}`) : 'part'} changed`, what: 'Largest difference', was: null, now: w.d, unit: 'mm', mark: w === wb ? { new: B.an.unflat(fb, pb.pts[w.k], 0) } : { new: P(A.an.unflat(fa, pa.pts[w.k], 0)) } });
  }
  const order = ['thickness', 'bend-gone', 'bend-new', 'span', 'flange', 'width', 'angle', 'radius', 'even', 'hole-moved', 'hole-size', 'hole-corner', 'hole-sink', 'hole-gone', 'hole-new', 'shape', 'shape-gone', 'shape-new', 'place', 'place-gone', 'place-new', 'relief', 'outline', 'edges', 'other']; rest(); changes.sort((x, y) => order.indexOf(x.code) - order.indexOf(y.code)); out.same = !changes.length; return out;
}

// where a change is on the new part, for its mark in the picture: the opening, the shape, the face or the bend. Empty when
// the thing is gone, or when it has no place of its own, like the thickness. A size of a cup is its wall, flange or radius
export function placesOf(c, { B }) {
  const own = (q, k) => (q[k] && q[k][1] != null ? q[k][1] : null), one = q => {
    const h = own(q, 'hole'), s = own(q, 'feature'), face = own(q, 'face'), b = own(q, 'bend'), x = h != null && (B.cup ? B.cup.holes : B.holes.map(y => y.h)).find(y => y.id === h), f = s != null && B.features.find(y => y.id === s), r = q.end && B.m.reliefs.find(y => y.bend === b && y.end === q.end[1]);
    return x ? { hole: x.id, ...(x.c ? { p2: x.c } : {}), faces3: x.wallFaces || [] } : f ? { feature: f.id, p2: f.q.c, faces3: [...(f.q.faces || []), ...(f.q.facesB || [])] } : face != null ? { faces3: [face] } : b != null ? { bend: b, ...(r && r.at ? { p2: r.at } : {}) } : null;
  };
  if (c.code === 'cup') return c.now != null && B.cup.place[c.key] ? [B.cup.place[c.key]] : []; if (c.place) { const x = c.place[1] != null && [...B.places, B.thin].find(y => y && y.id === c.place[1]); return x ? [{ faces3: x.faces }] : []; } return (c.list || [c]).map(one).filter(Boolean);
}

// ---------- the corrected file against the list of agreed changes ----------
// agreed: [{ code, title, label, cad, mod }] as the app keeps them; res: the new file, evaluated with the same settings
function valueOf(code, v, { hole, bend, feature, side }) {
  const h = hole != null ? v.holes.find(x => x.id === hole) : null, b = bend != null ? v.bends.find(x => x.id === bend) : null, q = feature != null ? v.features.find(x => x.id === feature) : null;
  if (h && b && /^hole-(bend|crosses-bend)$/.test(code)) return rel(h, b); if (h && code === 'hole-edge') return h.h.edge.d + h.h.w / 2; if (h && code === 'hole-small') return h.h.w; if (h && code === 'sharp-corner') return h.h.rc; if (h && code === 'sink') { const k = h.h.sink || h.h.bore; return k ? k.depth : 0; }
  if (b && /^bend-(crack|sharp)$/.test(code)) return b.b.R; if (b && code === 'uneven') return b.b.even === false ? b.b.rOut : b.b.R + v.t; if (b && code === 'flange-short') { const L = v.m.flanges.find(x => x.bend === bend); return L ? Math.min(...['child', 'parent'].filter(s => !side || s === side).map(s => (L[s] && L[s].med != null ? L[s].med + b.sb : Infinity))) : null; } if (q) return /^collar(-rim)?$/.test(code) ? q.q.H : code === 'emboss' ? q.q.h : null; return null;
}
// a tolerance that was agreed wider: what the new file asks for between the same features. Null when it holds none
function widerNow(mods, cmp) {
  const { A, B } = cmp, L = (B.an.pmi && B.an.pmi.list) || [], M = mods.filter(m => m.type === 'tolerance' && A.an.pmi && A.an.pmi.list.some(x => x.id === m.id)); if (!L.length || !M.length) return null;
  const key = (x, h, b) => x.checks.map(c => `${c.kind}|${[...new Set([...c.holes, ...c.mates].map(h))].sort((p, q) => p - q)}|${[...new Set(c.bends.map(b))].sort((p, q) => p - q)}`).sort().join('/'), same = v => v, tight = [], lost = [];
  for (const m of M) { const x = A.an.pmi.list.find(q => q.id === m.id), k = key(x, h => cmp.holes.get(h), b => cmp.bends.get(b)), y = L.filter(q => q.checks.length && !!q.zone === !!x.zone && key(q, same, same) === k).sort((p, q) => p.value - q.value)[0]; if (!y) lost.push(x); else if (y.value < x.value * m.by - 1e-6) tight.push(y); }
  return tight.length ? { state: 'open', note: `The new file still asks for ${tight[0].text}.` } : lost.length ? { state: 'gone', note: 'The new file has no tolerance there, so the general tolerance counts.' } : { state: 'done', note: 'The new file has the wider tolerance.' };
}
// Some agreed changes never show in a model: a hole that is made after bending, a pocket that is milled after the press. They count for
// the new file too, as long as the same finding stands at the same place there. list: what the new file starts with, by: whether
// an agreed change was taken over (true) or is not needed any more (false)
export function carryOver(agreed, cmp, now, set) {
  const to = { hole: cmp.holes, bend: cmp.bends, place: cmp.places }, list = [], by = new Map(), take = (g, m) => { if (m) list.push(m); by.set(g, !!m); }, types = L => [...new Set(L.map(m => m.type))].sort().join();
  const spots = L => L.filter(Boolean).flatMap(m => [...Object.keys(to).filter(k => m[k] != null).map(k => `${k}|${m[k]}`), ...(m.bends || []).map(b => `bend|${b}`)]), there = s => { const [k, id] = s.split('|'); for (const [x, y] of to[k]) if (String(x) === id) return `${k}|${y}`; return null; };
  for (const g of agreed) {
    const M = flatMods(g.mod), kind = M.length && M[0].type; if (!notInCad(M)) continue;
    // the grade, the title block and a tolerance that was typed in stay as they were agreed; one of the file is looked up in the new file
    if (kind === 'material' || kind === 'general') { take(g, g); continue; } if (kind === 'tolerance') { if (!M.some(m => cmp.A.an.pmi && cmp.A.an.pmi.list.some(x => x.id === m.id))) take(g, g); continue; }
    const own = spots(M), at = own.length ? own : spots([g.where]), mine = new Set(at.map(there).filter(Boolean)), hit = L => spots(L).some(s => mine.has(s)), issues = evaluate(now.an, now.base, { ...set, mods: list.map(m => m.mod) }).issues || [];
    const [found] = issues.filter(i => i.code === g.code).flatMap(i => (i.fixes || []).filter(f => f.mod && types(flatMods(f.mod)) === types(M) && (own.length ? hit(flatMods(f.mod)) : at.length ? hit(i.wheres || [i.where]) : i.title === g.title)).map(f => [i, f])); if (!found) { take(g, null); continue; }
    // a finding can name more places than were agreed; only those that were agreed count
    const mod = !own.length ? found[1].mod : flatMods(found[1].mod).filter(m => ['hole', 'place'].every(k => m[k] == null || mine.has(`${k}|${m[k]}`))).map(m => (m.bends ? { ...m, bends: m.bends.filter(b => mine.has(`bend|${b}`)) } : m)); take(g, { ...change(...found), mod });
  }
  return { list, by };
}
// kept: what carryOver took over
export function checkChanges(agreed, cmp, res, kept = null) {
  const { A, B } = cmp, issues = res.issues || [], mine = new Set(), items = [];
  for (const g of agreed) {
    const mods = flatMods(g.mod), holes = [...new Set(mods.map(m => m.hole).filter(x => x != null))], bends = [...new Set(mods.map(m => m.bend).filter(x => x != null))], shapes = [...new Set(mods.filter(m => m.type === 'feature').map(m => m.id))], it = { ...g, state: 'done', was: g.cad ? g.cad.now : null, need: g.cad ? g.cad.need : null, now: null, note: '' }; items.push(it);
    const free = notInCad(mods), wide = free && widerNow(mods, cmp); if (free) { Object.assign(it, wide || { state: 'none', note: !kept || !kept.by.has(g) ? free : kept.by.get(g) ? `${free} It counts for the new file too.` : 'Not needed any more: the new file has nothing left to solve there.' }); continue; }
    const nh = holes.map(h => cmp.holes.get(h)), nb = bends.map(b => cmp.bends.get(b)), nf = shapes.map(s => cmp.features.get(s)); for (const c of cmp.changes) { const L = c.list || [c]; if (L.some(q => (q.hole && holes.includes(q.hole[0]) && /^hole-/.test(c.code)) || (q.feature && shapes.includes(q.feature[0])) || (q.bend && bends.includes(q.bend[0]) && (mods.some(m => m.type === 'relief') ? c.code === 'relief' : mods.some(m => m.type === 'extendFlange') ? ['flange', 'span'].includes(c.code) : mods.some(m => m.type === 'stopShort') ? ['width', 'relief'].includes(c.code) : mods.some(m => m.type === 'even') ? c.code === 'even' || c.code === 'radius' : c.code === 'radius' || c.code === 'even')))) mine.add(c); }
    const lost = [...nh, ...nb, ...nf].filter(x => x == null).length; if (lost && lost === nh.length + nb.length + nf.length) { Object.assign(it, { state: 'gone', note: 'This feature is not in the new file.' }); continue; }
    // the rule itself, at the same place of the new part
    const at = w => w && ((w.hole != null && nh.includes(w.hole)) || (nf.length && nf.includes(w.feature)) || (!nh.length && !nf.length && w.bend != null && nb.includes(w.bend))), left = issues.filter(i => i.code === g.code && (i.wheres || [i.where]).some(at)), still = left.find(i => i.sev === 'critical' || i.sev === 'major') || (g.sev === 'minor' ? left[0] : null), where = g.where || {};
    if (/^relief-missing$/.test(g.code)) { const miss = mods.filter(m => { const y = cmp.bends.get(m.bend); if (y == null) return false; const x = A.bends.find(b => b.id === m.bend), z = B.bends.find(b => b.id === y), end = V.dot(rot(cmp.pose.M, x.d), z.d) > 0 ? m.end : 1 - m.end; const r = B.m.reliefs.find(q => q.bend === y && q.end === end); return r && r.kind === 'none'; }); Object.assign(it, miss.length ? { state: 'open', note: `${miss.length} of ${mods.length} bend ends still have no relief.` } : { now: null, note: `${mods.length} bend end${mods.length > 1 ? 's are' : ' is'} relieved now.` }); continue; }
    if (g.code === 'corner-gap') { const L = bends.map((b, k) => ({ y: B.bends.find(x => x.id === nb[k]), need: A.bends.find(x => x.id === b).b.length - mods.filter(m => m.bend === b).reduce((s, m) => s + m.by, 0) })), long = L.filter(q => !q.y || q.y.b.length > q.need + 0.05); it.now = Math.max(...L.filter(q => q.y).map(q => q.y.b.length)); if (long.length) Object.assign(it, { state: 'open', note: `${long.length} of ${L.length} flange${L.length > 1 ? 's' : ''} still reach${long.length > 1 ? '' : 'es'} into the corner.` }); else for (const c of cmp.changes) if (c.code === 'relief' && c.list.every(q => B.m.reliefs.some(r => r.bend === q.bend[1] && r.end === q.end[1] && r.kind === 'edge'))) mine.add(c); continue; }
    const tgt = { hole: nh[0] ?? (where.hole != null ? cmp.holes.get(where.hole) : null), bend: where.bend != null ? cmp.bends.get(where.bend) : nb[0] ?? null, feature: nf[0] ?? null }; const each = (nb.length > 1 ? nb.map(b => ({ ...tgt, bend: b })) : nh.length > 1 ? nh.map(h => ({ ...tgt, hole: h })) : [tgt]).filter(q => q.hole != null || q.bend != null || q.feature != null).map(q => (B.base ? valueOf(g.code, B, q) : null)).filter(x => x != null && isFinite(x)); it.now = each.length ? Math[g.cad && g.cad.most ? 'max' : 'min'](...each) : null; if (cmp.B.cup && g.cad) { const k = /die/.test(g.code) ? 'dieR' : 'punchR'; it.now = B.cup[k]; if (it.now < g.cad.need - TOL) it.state = 'open'; const c = cmp.changes.find(q => q.code === 'cup' && q.key === k); if (c) mine.add(c); }
    if (still) { it.state = 'open'; it.note = still.because; if (still.cad && still.cad.now != null) it.now = still.cad.now; } else if (it.state === 'done' && it.now != null && it.was != null && Math.abs(it.now - it.was) < TOL) { it.state = left.length ? 'open' : 'done'; it.note = left.length ? left[0].because : 'The dimension is the same as before, but the rule is kept now.'; }
  }
  const extra = cmp.changes.filter(c => !mine.has(c)), done = items.filter(i => i.state === 'done' || i.state === 'none').length; return { items, extra, done, open: items.filter(i => i.state === 'open' || i.state === 'gone').length };
}
