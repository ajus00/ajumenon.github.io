// Small solid modeller for the tooling: prisms with stepped outlines and stepped holes, bodies of
// revolution, and folded sheet with bends and drawn cups. Every solid is an exact boundary
// representation (planes, cylinders, cones, tori, ruled splines), so the 3D view and the STEP file
// come from the same geometry. Loops keep the material on their left, seen from outside.
import { V, makeBSplineCurve, makeBSplineSurface } from './step.js';
import { G } from './geom2d.js';
import { sweep, segPts, loopPts, loopArea } from './loops.js';

const TAU = Math.PI * 2;
export const frame = (o = [0, 0, 0], z = [0, 0, 1], x = null) => { const Z = V.norm(z); let X = x ? V.sub(x, V.mul(Z, V.dot(x, Z))) : V.perp(Z); X = V.norm(X); return { o, x: X, y: V.cross(Z, X), z: Z }; };
export const WORLD = frame([0, 0, 0], [0, 0, 1], [1, 0, 0]);
export const at = (fr, x, y, z) => [fr.o[0] + fr.x[0] * x + fr.y[0] * y + fr.z[0] * z, fr.o[1] + fr.x[1] * x + fr.y[1] * y + fr.z[1] * z, fr.o[2] + fr.x[2] * x + fr.y[2] * y + fr.z[2] * z];
const neg = v => [-v[0], -v[1], -v[2]];
const flipEdges = L => L.slice().reverse().map(u => ({ e: u.e, fwd: !u.fwd }));

export class Solid {
  constructor() { this.faces = []; this.edges = new Map(); this.verts = new Map(); this.vh = new Map(); this.eh = new Map(); this.n = 1; }
  // points closer than 0.1 µm become one vertex
  vert(p) {
    const g = 1e4, c = p.map(x => x * g), a = c.map(Math.round), alt = c.map((x, i) => (Math.abs(x - a[i]) > 0.35 ? a[i] + Math.sign(x - a[i]) : a[i]));
    for (let m = 0; m < 8; m++) { if ((m & 1 && alt[0] === a[0]) || (m & 2 && alt[1] === a[1]) || (m & 4 && alt[2] === a[2])) continue; const v = this.vh.get(`${m & 1 ? alt[0] : a[0]},${m & 2 ? alt[1] : a[1]},${m & 4 ? alt[2] : a[2]}`); if (v) return v; }
    const v = { id: this.n++, p }; this.verts.set(v.id, v); this.vh.set(`${a[0]},${a[1]},${a[2]}`, v); return v;
  }
  // one edge per curve piece; the second face that needs it gets it in the other direction
  edge(v0, v1, curve, pts) {
    const m = pts.length > 2 ? pts[pts.length >> 1] : V.lerp(pts[0], pts[1], 0.5); const [lo, hi] = v0.id < v1.id ? [v0.id, v1.id] : [v1.id, v0.id];
    if (v0 !== v1) { const L = this.eh.get(lo + '_' + hi); if (L) for (const q of L) if (V.dist(q.m, m) < 2e-3) return { e: q.e, fwd: q.e.v0 === v0.id }; }
    const e = { id: this.n++, v0: v0.id, v1: v1.id, curve, pts, faces: [] }; this.edges.set(e.id, e);
    const k = lo + '_' + hi; if (!this.eh.has(k)) this.eh.set(k, []); this.eh.get(k).push({ e, m }); return { e, fwd: true };
  }
  line(a, b) { const v0 = this.vert(a), v1 = this.vert(b); return this.edge(v0, v1, { type: 'line', p: v0.p, d: V.norm(V.sub(v1.p, v0.p)) }, [v0.p, v1.p]); }
  // arc from a to b, counter-clockwise about z through c
  arc(a, b, c, z, r) {
    const v0 = this.vert(a), v1 = this.vert(b), x = V.norm(V.sub(v0.p, c)), y = V.cross(z, x), d = V.sub(v1.p, c); let sw = Math.atan2(V.dot(d, y), V.dot(d, x)); if (sw <= 1e-9) sw += TAU;
    const n = Math.max(2, Math.ceil(sw / 0.12)), pts = [v0.p]; for (let k = 1; k < n; k++) pts.push(V.add(c, V.add(V.mul(x, r * Math.cos(sw * k / n)), V.mul(y, r * Math.sin(sw * k / n))))); pts.push(v1.p);
    return this.edge(v0, v1, { type: 'circle', ax: { o: c, x, y, z }, r }, pts);
  }
  // whole circle through a, counter-clockwise about z
  circle(a, c, z, r) {
    const v = this.vert(a), k = 'c' + v.id, L = this.eh.get(k); if (L) for (const q of L) if (V.dist(q.c, c) < 1e-3 && Math.abs(q.r - r) < 1e-3) return { e: q.e, fwd: V.dot(q.z, z) > 0 };
    const x = V.norm(V.sub(v.p, c)), y = V.cross(z, x), n = 52, pts = []; for (let i = 0; i <= n; i++) pts.push(i === 0 || i === n ? v.p : V.add(c, V.add(V.mul(x, r * Math.cos(TAU * i / n)), V.mul(y, r * Math.sin(TAU * i / n)))));
    const e = { id: this.n++, v0: v.id, v1: v.id, curve: { type: 'circle', ax: { o: c, x, y, z }, r }, pts, faces: [] }; this.edges.set(e.id, e); if (!L) this.eh.set(k, []); this.eh.get(k).push({ e, c, r, z }); return { e, fwd: true };
  }
  spline(P, D) { // C1 cubic through P with derivatives D for a unit parameter step
    const v0 = this.vert(P[0]), v1 = this.vert(P[P.length - 1]); const Q = hermite(P, D); return this.edge(v0, v1, { type: 'bspline', bs: makeBSplineCurve(3, Q.ctrl, null, Q.U), data: Q, closed: false }, P);
  }
  face(surf, sense, loops) {
    const f = { idx: this.faces.length, id: this.n++, surf, sense, loops: loops.map((E, i) => { const L = { outer: i === 0, edges: E, pts: [] }; for (const u of E) { const p = u.fwd ? u.e.pts : u.e.pts.slice().reverse(); for (let k = L.pts.length ? 1 : 0; k < p.length; k++) L.pts.push(p[k]); } if (L.pts.length > 2 && V.dist(L.pts[0], L.pts[L.pts.length - 1]) < 1e-6) L.pts.pop(); return L; }) };
    for (const L of f.loops) for (const u of L.edges) u.e.faces.push({ f: f.idx, fwd: u.fwd }); this.faces.push(f); return f;
  }
  // a solid is closed when every edge is used twice, once each way
  check() { let bad = 0; for (const e of this.edges.values()) if (e.faces.length !== 2 || e.faces[0].fwd === e.faces[1].fwd) bad++; return { faces: this.faces.length, edges: this.edges.size, verts: this.verts.size, open: bad }; }
}
function hermite(P, D) {
  const n = P.length - 1, ctrl = [P[0], V.add(P[0], V.mul(D[0], 1 / 3))], mults = [4], knots = [0];
  for (let i = 1; i < n; i++) { ctrl.push(V.sub(P[i], V.mul(D[i], 1 / 3)), V.add(P[i], V.mul(D[i], 1 / 3))); mults.push(2); knots.push(i); }
  ctrl.push(V.sub(P[n], V.mul(D[n], 1 / 3)), P[n]); mults.push(4); knots.push(n);
  const U = []; knots.forEach((k, i) => { for (let j = 0; j < mults[i]; j++) U.push(k); }); return { ctrl, mults, knots, U };
}

// ---------- prisms ----------
function segEdge(S, fr, s, z) {
  if (!s.c) return S.line(at(fr, s.a[0], s.a[1], z), at(fr, s.b[0], s.b[1], z));
  const c = at(fr, s.c[0], s.c[1], z), ax = s.ccw ? fr.z : neg(fr.z), a = at(fr, s.a[0], s.a[1], z);
  return Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) < 1e-9 ? S.circle(a, c, ax, s.r) : S.arc(a, at(fr, s.b[0], s.b[1], z), c, ax, s.r);
}
const loopEdges = (S, fr, L, z) => L.map(s => segEdge(S, fr, s, z));
function wall(S, fr, s, z0, z1) {
  const lo = segEdge(S, fr, s, z0), hi = segEdge(S, fr, s, z1), a0 = at(fr, s.a[0], s.a[1], z0), a1 = at(fr, s.a[0], s.a[1], z1), b0 = at(fr, s.b[0], s.b[1], z0), b1 = at(fr, s.b[0], s.b[1], z1);
  const up = S.line(b0, b1), dn = S.line(a1, a0), loop = [lo, up, { e: hi.e, fwd: !hi.fwd }, dn];
  if (!s.c) { const d = V.norm(V.sub(b0, a0)); S.face({ type: 'plane', ax: { o: a0, x: d, y: fr.z, z: V.cross(d, fr.z) } }, true, [loop]); }
  else S.face({ type: 'cylinder', ax: { o: at(fr, s.c[0], s.c[1], z0), x: fr.x, y: fr.y, z: fr.z }, r: s.r }, s.ccw, [loop]);
}
const planeAt = (fr, z, up) => ({ type: 'plane', ax: up ? { o: at(fr, 0, 0, z), x: fr.x, y: fr.y, z: fr.z } : { o: at(fr, 0, 0, z), x: fr.x, y: neg(fr.y), z: neg(fr.z) } });
const span = L => { const b = G.bbox(loopPts(L, 0.3)); return b.w * b.h; };
// outer: [{ z0, z1, loop }] bottom to top, neighbouring outlines nested; holes: lists of the same kind (clockwise loops)
export function stepped(fr, outer, holes = []) {
  const S = new Solid(), zb = outer[0].z0, zt = outer[outer.length - 1].z1;
  const bottom = [flipEdges(loopEdges(S, fr, outer[0].loop, zb))], top = [loopEdges(S, fr, outer[outer.length - 1].loop, zt)];
  const chain = (secs, hole) => {
    for (const q of secs) for (const s of q.loop) wall(S, fr, s, q.z0, q.z1);
    for (let i = 0; i + 1 < secs.length; i++) { const z = secs[i].z1, a = loopEdges(S, fr, secs[i].loop, z), b = flipEdges(loopEdges(S, fr, secs[i + 1].loop, z)); const lowBig = span(secs[i].loop) > span(secs[i + 1].loop); S.face(planeAt(fr, z, hole ? !lowBig : lowBig), true, lowBig ? [a, b] : [b, a]); }
  };
  chain(outer, false);
  for (const h of holes) {
    chain(h, true); const lo = h[0], hi = h[h.length - 1];
    if (Math.abs(lo.z0 - zb) < 1e-7) bottom.push(flipEdges(loopEdges(S, fr, lo.loop, zb))); else S.face(planeAt(fr, lo.z0, true), true, [flipEdges(loopEdges(S, fr, lo.loop, lo.z0))]);
    if (Math.abs(hi.z1 - zt) < 1e-7) top.push(loopEdges(S, fr, hi.loop, zt)); else S.face(planeAt(fr, hi.z1, false), true, [loopEdges(S, fr, hi.loop, hi.z1)]);
  }
  S.face(planeAt(fr, zb, false), true, bottom); S.face(planeAt(fr, zt, true), true, top); return S;
}
// ---------- plates and blocks with any number of openings ----------
// A solid from upright walls { loop, z0, z1, top, bot }. At each end of a wall a flat face joins it on the
// material side ('mat', the usual edge) or on the open side ('void': the floor or ceiling of a pocket).
// Flat faces at one level are found by nesting: the smallest outline around a hole owns it.
export function build(fr, walls) {
  const S = new Solid(), lev = new Map(), add = (z, up, E, A, w) => { const k = (up ? 'u' : 'd') + Math.round(z * 1e5); if (!lev.has(k)) lev.set(k, { z, up, L: [] }); lev.get(k).L.push({ E, A, w }); };
  for (const w of walls) {
    if (w.prof) { // turned opening: profile from the top edge down, seen from the axis at (x, y)
      const f2 = { ...fr, o: at(fr, w.x, w.y, 0) }, a = w.prof[0].a, b = w.prof[w.prof.length - 1].b; revolveInto(S, f2, w.prof);
      add(a[1], (w.top || 'mat') === 'mat', [S.circle(at(fr, w.x + a[0], w.y, a[1]), at(fr, w.x, w.y, a[1]), neg(fr.z), a[0])], (w.top || 'mat') === 'mat' ? -Math.PI * a[0] ** 2 : Math.PI * a[0] ** 2, { loop: circle0(w.x, w.y, a[0]) });
      add(b[1], w.bot === 'void', flipEdges([S.circle(at(fr, w.x + b[0], w.y, b[1]), at(fr, w.x, w.y, b[1]), neg(fr.z), b[0])]), w.bot === 'void' ? Math.PI * b[0] ** 2 : -Math.PI * b[0] ** 2, { loop: circle0(w.x, w.y, b[0]) }); continue;
    }
    const A = loopArea(w.loop), tm = (w.top || 'mat') === 'mat', bv = w.bot === 'void'; for (const s of w.loop) wall(S, fr, s, w.z0, w.z1);
    add(w.z1, tm, loopEdges(S, fr, w.loop, w.z1), tm ? A : -A, w); add(w.z0, bv, flipEdges(loopEdges(S, fr, w.loop, w.z0)), bv ? -A : A, w);
  }
  for (const { z, up, L } of lev.values()) {
    const big = L.filter(q => q.A > 0).sort((a, b) => a.A - b.A).map(q => ({ ...q, pts: loopPts(q.w.loop, 0.1), in: [] })); if (!big.length) throw new Error('a flat face has no outline');
    for (const h of L) if (h.A <= 0) { const c = h.w.loop[0], p = c.a, own = big.find(q => q.A > -h.A - 1e-6 && q.w !== h.w && (G.inside(p, q.pts) || G.distToPoly(p, q.pts) < 1e-4)); if (!own) throw new Error('an opening lies outside its plate'); own.in.push(h.E); }
    for (const q of big) S.face(planeAt(fr, z, up), true, [q.E, ...q.in]);
  }
  return S;
}
const circle0 = (x, y, r) => [{ a: [x + r, y], b: [x + r, y], c: [x, y], r, ccw: false }];
// walls of an outline (counter-clockwise) or of an opening (clockwise) made of sections from bottom to top
const chainWalls = (secs, hole, top, bottom) => secs.map((q, i) => { const n = secs[i + 1], l = secs[i - 1], big = (a, b) => Math.abs(loopArea(a.loop)) > Math.abs(loopArea(b.loop)); return { ...q, top: n ? (big(n, q) === hole ? 'mat' : 'void') : top ? 'mat' : 'void', bot: l ? (big(q, l) === hole ? 'void' : 'mat') : bottom ? 'mat' : 'void' }; });
export const outside = secs => chainWalls(secs, false, true, true);
export const opening = (secs, { top = true, bottom = true } = {}) => chainWalls(secs, true, top, bottom);

// flat face through points that run counter-clockwise seen from outside
export function facet(S, P) {
  let n = [0, 0, 0]; for (let i = 1; i + 1 < P.length; i++) n = V.add(n, V.cross(V.sub(P[i], P[0]), V.sub(P[i + 1], P[0]))); const z = V.norm(n), x = V.norm(V.sub(P[1], P[0]));
  return S.face({ type: 'plane', ax: { o: P[0], x, y: V.cross(z, x), z } }, true, [P.map((a, i) => S.line(a, P[(i + 1) % P.length]))]);
}
export { loopEdges, wall, planeAt, flipEdges };
export const prism = (fr, loop, z0, z1, holes = []) => stepped(fr, [{ z0, z1, loop }], holes.map(h => (Array.isArray(h) && h[0] && h[0].loop ? h : [{ z0, z1, loop: h }])));

// drill a round hole into a finished solid: down from the flat face at z (dir -1), up from one (dir 1), or through to z2
export function drill(S, { x, y, z, r, depth = 0, dir = -1, through = null }) {
  const fr = WORLD, L = circle0(x, y, r), z2 = through ?? z + dir * depth, hi = Math.max(z, z2), lo = Math.min(z, z2);
  const find = (lv, up) => S.faces.find(f => f.surf.type === 'plane' && Math.abs(f.surf.ax.z[2] - (up ? 1 : -1)) < 1e-6 && f.sense && Math.abs(f.surf.ax.o[2] - lv) < 1e-5 && inFace(f, [x, y]));
  const cutIn = (lv, up) => { const f = find(lv, up); if (!f) return false; const E = up ? loopEdges(S, fr, L, lv) : flipEdges(loopEdges(S, fr, L, lv)), q = { outer: false, edges: E, pts: (E[0].fwd ? E[0].e.pts : E[0].e.pts.slice().reverse()).slice(0, -1) }; f.loops.push(q); for (const u of E) u.e.faces.push({ f: f.idx, fwd: u.fwd }); return true; };
  const topOpen = through != null || dir < 0, botOpen = through != null || dir > 0; if ((topOpen && !find(hi, true)) || (botOpen && !find(lo, false))) return false;
  if (topOpen) cutIn(hi, true); else S.face(planeAt(fr, hi, false), true, [loopEdges(S, fr, L, hi)]);
  if (botOpen) cutIn(lo, false); else S.face(planeAt(fr, lo, true), true, [flipEdges(loopEdges(S, fr, L, lo))]);
  wall(S, fr, L[0], lo, hi); return true;
}
const inFace = (f, p) => { const P = f.loops[0].pts.map(q => [q[0], q[1]]); if (!G.inside(p, P)) return false; return !f.loops.slice(1).some(l => G.inside(p, l.pts.map(q => [q[0], q[1]]))); };

// ---------- bodies of revolution ----------
// prof: segments in (r, z) with the material on the left, from the axis back to the axis, or a closed ring
export function revolveInto(S, fr, prof) {
  const ring = p => (p[0] < 1e-9 ? null : S.circle(at(fr, p[0], 0, p[1]), at(fr, 0, 0, p[1]), fr.z, p[0]));
  for (const s of prof) {
    const A = ring(s.a), B0 = ring(s.b), B = B0 && { e: B0.e, fwd: !B0.fwd };
    if (!s.c && Math.abs(s.a[1] - s.b[1]) < 1e-9) { const up = s.b[0] < s.a[0]; S.face(planeAt(fr, s.a[1], up), true, (s.a[0] > s.b[0] ? [A, B] : [B, A]).filter(Boolean).map(u => [u])); continue; }
    const pa = at(fr, s.a[0], 0, s.a[1]), pb = at(fr, s.b[0], 0, s.b[1]); let seam, surf, sense;
    if (s.c) { seam = S.arc(pa, pb, at(fr, s.c[0], 0, s.c[1]), s.ccw ? neg(fr.y) : fr.y, s.r); surf = { type: 'torus', ax: { ...fr, o: at(fr, 0, 0, s.c[1]) }, R: s.c[0], r: s.r }; sense = s.ccw; }
    else {
      seam = S.line(pa, pb); const dr = s.b[0] - s.a[0], dz = s.b[1] - s.a[1]; sense = dz > 0;
      if (Math.abs(dr) < 1e-9) surf = { type: 'cylinder', ax: { ...fr, o: at(fr, 0, 0, Math.min(s.a[1], s.b[1])) }, r: s.a[0] };
      else { const k = dr / dz, o = at(fr, 0, 0, s.a[1]); surf = k > 0 ? { type: 'cone', ax: { ...fr, o }, r: s.a[0], semi: Math.atan(k) } : { type: 'cone', ax: { o, x: fr.x, y: neg(fr.y), z: neg(fr.z) }, r: s.a[0], semi: Math.atan(-k) }; }
    }
    S.face(surf, sense, [[A, seam, B, { e: seam.e, fwd: !seam.fwd }]]);
  }
  return S;
}
export const revolve = (fr, prof) => revolveInto(new Solid(), fr, prof);
export const profile = (P, close = false) => { const out = []; for (let i = 0; i + 1 < P.length; i++) if (Math.hypot(P[i][0] - P[i + 1][0], P[i][1] - P[i + 1][1]) > 1e-9) out.push({ a: P[i], b: P[i + 1] }); if (close) out.push({ a: P[P.length - 1], b: P[0] }); return out; };

// ---------- folded sheet ----------
// frame of the sheet beyond a bend, from the frame before it; B: { p, u, dir, BA, ang (rad), up, R } in flat coordinates
export function foldOver(T, B, t) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1], U = V.add(V.mul(T.x, B.u[0]), V.mul(T.y, B.u[1])), D = V.add(V.mul(T.x, B.dir[0]), V.mul(T.y, B.dir[1])), Z = T.z, c = Math.cos(B.ang), s = Math.sin(B.ang), sg = B.up ? 1 : -1, rad = B.up ? t + B.R : B.R, hc = B.up ? t + B.R : -B.R;
  const U2 = V.add(V.mul(U, c), V.mul(Z, sg * s)), Z2 = V.add(V.mul(U, -sg * s), V.mul(Z, c)), P = V.add(T.o, V.add(V.mul(T.x, B.p[0]), V.mul(T.y, B.p[1]))), O = V.add(P, V.add(V.mul(U, rad * s), V.mul(Z, hc - sg * rad * c)));
  const o = V.sub(V.sub(O, V.mul(U2, dot(B.p, B.u) + B.BA)), V.mul(D, dot(B.p, B.dir)));
  return { o, x: V.add(V.mul(U2, B.u[0]), V.mul(D, B.dir[0])), y: V.add(V.mul(U2, B.u[1]), V.mul(D, B.dir[1])), z: Z2 };
}
// loops: outline and holes of the flat sheet; bends: { p, dir, u, BA, ang, up, R, s0, s1 } with p on the start line,
// u across the bend, ang the bend angle at this stage; root: a flat point that stays put; cups: { x, y, r, prof }
// inserts: { li, build } puts a formed shape into the hole that is loop li: build(S, frame) adds its faces and returns
// the edges of that hole in the top and in the bottom of the sheet
export function foldSheet({ loops, t, bends = [], root, cups = [], inserts = [], fr = WORLD }) {
  const live = bends.filter(b => b.ang > 1e-6); let segs = []; loops.forEach((L, li) => L.forEach(s => segs.push({ ...s, li })));
  const polys = loops.map(L => loopPts(L, 0.05)), dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const inMat = p => { if (!G.inside(p, polys[0])) return false; for (let i = 1; i < polys.length; i++) if (G.inside(p, polys[i])) return false; return polys.every(P => G.distToPoly(p, P) > 1e-5); };
  const chords = [];
  for (const b of live) for (const side of ['entry', 'exit']) {
    const o = side === 'entry' ? b.p : [b.p[0] + b.u[0] * b.BA, b.p[1] + b.u[1] * b.BA], d = b.dir, hits = [], next = [];
    const off = q => d[0] * (q[1] - o[1]) - d[1] * (q[0] - o[0]), par = q => dot([q[0] - o[0], q[1] - o[1]], d);
    for (const s of segs) {
      const fa = off(s.a), fb = off(s.b), cut = [];
      if (Math.abs(fa) < 1e-6) hits.push([par(s.a), s.a]); if (Math.abs(fb) < 1e-6) hits.push([par(s.b), s.b]);
      if (!s.c) { if (Math.abs(fa) >= 1e-6 && Math.abs(fb) >= 1e-6 && fa * fb < 0) { const k = fa / (fa - fb); cut.push([s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k]); } }
      else {
        const h = off(s.c), w2 = s.r * s.r - h * h; if (w2 > 1e-12) { const w = Math.sqrt(w2), c0 = par(s.c), sw = sweep(s), a0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]);
          const L = []; for (const k of [c0 - w, c0 + w]) { const q = [o[0] + d[0] * k, o[1] + d[1] * k]; if (Math.hypot(q[0] - s.a[0], q[1] - s.a[1]) < 1e-5 || Math.hypot(q[0] - s.b[0], q[1] - s.b[1]) < 1e-5) continue; const a = Math.atan2(q[1] - s.c[1], q[0] - s.c[0]); const g = s.ccw ? (((a - a0) % TAU) + TAU) % TAU : (((a0 - a) % TAU) + TAU) % TAU; if (g < Math.abs(sw)) L.push([g, q]); }
          L.sort((x, y) => x[0] - y[0]).forEach(x => cut.push(x[1])); }
      }
      if (!cut.length) { next.push(s); continue; }
      const P = [s.a, ...cut, s.b]; for (let i = 0; i + 1 < P.length; i++) next.push({ ...s, a: P[i], b: P[i + 1] }); cut.forEach(q => hits.push([par(q), q]));
    }
    segs = next; hits.sort((x, y) => x[0] - y[0]); const H = hits.filter((h, i) => i === 0 || h[0] - hits[i - 1][0] > 1e-6);
    for (let i = 0; i + 1 < H.length; i++) { const m = (H[i][0] + H[i + 1][0]) / 2; if (m < b.s0 - 1e-3 || m > b.s1 + 1e-3) continue; if (inMat([o[0] + d[0] * m, o[1] + d[1] * m])) chords.push({ a: H[i][1], b: H[i + 1][1], bend: b, side }); }
  }
  // walk the regions between outline and bend lines
  const key = p => Math.round(p[0] * 1e5) + ',' + Math.round(p[1] * 1e5); const tan = (s, end) => { const p = end ? s.b : s.a; if (!s.c) { const l = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1; return [(s.b[0] - s.a[0]) / l, (s.b[1] - s.a[1]) / l]; } const r = [(p[0] - s.c[0]) / s.r, (p[1] - s.c[1]) / s.r]; return s.ccw ? [-r[1], r[0]] : [r[1], -r[0]]; };
  const all = [...segs.map(s => ({ s })), ...chords.flatMap(c => [{ s: { a: c.a, b: c.b }, c }, { s: { a: c.b, b: c.a }, c }])]; const from = new Map(); all.forEach(q => { const k = key(q.s.a); if (!from.has(k)) from.set(k, []); from.get(k).push(q); });
  const walks = [];
  for (const q0 of all) {
    if (q0.used) continue; const W = []; let q = q0, guard = 0;
    while (q && !q.used && guard++ < 1e5) {
      q.used = true; W.push(q); const inc = tan(q.s, true), cand = (from.get(key(q.s.b)) || []).filter(x => !x.used || x === q0); let best = null, bt = -9;
      for (const x of cand) { const d = tan(x.s, false); let a = Math.atan2(inc[0] * d[1] - inc[1] * d[0], dot(inc, d)); if (Math.abs(Math.abs(a) - Math.PI) < 1e-6) a = -Math.PI; if (a > bt) { bt = a; best = x; } }
      q = best === q0 ? null : best;
    }
    walks.push(W);
  }
  const R = walks.map(W => ({ W, pts: loopPts(W.map(q => q.s), 0.05) })).map(r => ({ ...r, A: G.area(r.pts), holes: [], bend: null }));
  const regs = R.filter(r => r.A > 0); for (const h of R.filter(r => r.A <= 0)) { const p = h.pts[0]; const host = regs.filter(r => G.inside(p, r.pts) || G.distToPoly(p, r.pts) < 1e-6).sort((a, b) => a.A - b.A)[0]; if (host) host.holes.push(h); }
  const owner = new Map(); for (const r of regs) for (const w of [r, ...r.holes]) for (const q of w.W) if (q.c) { const n = [-(q.s.b[1] - q.s.a[1]), q.s.b[0] - q.s.a[0]], s = dot(n, q.c.bend.u); if (q.c.side === 'entry' ? s > 0 : s < 0) r.bend = q.c.bend; if (!owner.has(q.c)) owner.set(q.c, []); owner.get(q.c).push(r); }
  // fold outwards from the part that stays put
  const e3 = { o: fr.o, x: fr.x, y: fr.y, z: fr.z }, put = (T, x, y, h) => [T.o[0] + T.x[0] * x + T.y[0] * y + T.z[0] * h, T.o[1] + T.x[1] * x + T.y[1] * y + T.z[1] * h, T.o[2] + T.x[2] * x + T.y[2] * y + T.z[2] * h];
  let r0 = regs.find(r => !r.bend && G.inside(root, r.pts)) || regs.filter(r => !r.bend).sort((a, b) => b.A - a.A)[0]; r0.T = e3; const queue = [r0], done = new Set([r0]);
  while (queue.length) {
    const r = queue.shift();
    for (const w of [r, ...r.holes]) for (const q of w.W) if (q.c) for (const m of owner.get(q.c)) {
      if (done.has(m)) continue; done.add(m); queue.push(m); const b = q.c.bend;
      if (m.bend === b && !r.bend) { // step onto the bend from the flat side q.c.side
        const fromExit = q.c.side === 'exit'; m.T = r.T; m.B = { p: fromExit ? [b.p[0] + b.u[0] * b.BA, b.p[1] + b.u[1] * b.BA] : b.p, u: fromExit ? [-b.u[0], -b.u[1]] : b.u, dir: b.dir, BA: b.BA, ang: b.ang, up: b.up, R: b.R };
      } else if (r.bend === b && !m.bend) {
        m.T = foldOver(r.T, r.B, t);
      }
    }
  }
  const S = new Solid();
  const pos = (r, p, h) => { if (!r.B) return put(r.T, p[0], p[1], h); const B = r.B, d = [p[0] - B.p[0], p[1] - B.p[1]], s = dot(d, B.u), v = dot(d, B.dir), f = s / B.BA * B.ang, rad = B.up ? t + B.R - h : B.R + h, sp = rad * Math.sin(f), hp = B.up ? t + B.R - rad * Math.cos(f) : -B.R + rad * Math.cos(f); return put(r.T, B.p[0] + B.u[0] * sp + B.dir[0] * v, B.p[1] + B.u[1] * sp + B.dir[1] * v, hp); };
  const edgeOf = (r, s, h) => {
    if (!r.B) return segEdge(S, r.T, s, h);
    const B = r.B, d = [s.b[0] - s.a[0], s.b[1] - s.a[1]], l = Math.hypot(d[0], d[1]), along = !s.c && Math.abs(dot(d, B.u)) < 1e-6 * Math.max(1, l), across = !s.c && Math.abs(dot(d, B.dir)) < 1e-6 * Math.max(1, l), pa = pos(r, s.a, h), pb = pos(r, s.b, h);
    if (along) return S.line(pa, pb);
    if (across) { const T = r.T, v = dot([s.a[0] - B.p[0], s.a[1] - B.p[1]], B.dir), c = put(T, B.p[0] + B.dir[0] * v, B.p[1] + B.dir[1] * v, B.up ? t + B.R : -B.R), far = (s.b[0] - s.a[0]) * B.u[0] + (s.b[1] - s.a[1]) * B.u[1] > 0, U = V.add(V.mul(T.x, B.u[0]), V.mul(T.y, B.u[1])), z = V.mul(V.norm(V.cross(U, T.z)), B.up === far ? 1 : -1), rad = B.up ? t + B.R - h : B.R + h; return S.arc(pa, pb, c, z, rad); } // the axis follows from the side the sheet folds to, so it also holds for a hem folded by 180°
    const { P, D } = trace(r, s, h); return S.spline(P, D);
  };
  // samples and end tangents of a slanted or curved outline laid over the bend
  const trace = (r, s, h) => { const N = 12, sw = s.c ? sweep(s) : 0, a0 = s.c ? Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]) : 0, q = k => (s.c ? [s.c[0] + s.r * Math.cos(a0 + sw * k), s.c[1] + s.r * Math.sin(a0 + sw * k)] : [s.a[0] + (s.b[0] - s.a[0]) * k, s.a[1] + (s.b[1] - s.a[1]) * k]); const P = [], D = [], e = 1e-4; for (let i = 0; i <= N; i++) { const k = i / N; P.push(pos(r, i === 0 ? s.a : i === N ? s.b : q(k), h)); D.push(V.mul(V.sub(pos(r, q(k + e), h), pos(r, q(k - e), h)), 1 / (2 * e * N))); } return { P, D }; };
  const cupAt = s => (s.c && Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) < 1e-9 ? cups.find(c => Math.hypot(c.x - s.c[0], c.y - s.c[1]) < 1e-3 && Math.abs(c.r - s.r) < 1e-3) : null);
  for (const r of regs) {
    if (!r.T) continue; const top = [], bot = [];
    for (const w of [r, ...r.holes]) {
      const shape = r.B || w.W[0].c ? null : inserts.find(q => q.li === w.W[0].s.li); if (shape) { const E = shape.build(S, r.T); top.push(E.top); bot.push(E.bot); continue; }
      const lo = w.W.map(q => edgeOf(r, q.s, 0)), hi = w.W.map(q => edgeOf(r, q.s, t)); top.push(hi); bot.push(flipEdges(lo));
      w.W.forEach((q, i) => {
        if (q.c) return; const s = q.s, cup = cupAt(s); if (cup) { revolveInto(S, { ...r.T, o: put(r.T, cup.x, cup.y, 0) }, cup.prof); return; }
        if (!r.B) { wall(S, r.T, s, 0, t); return; }
        const a0 = pos(r, s.a, 0), a1 = pos(r, s.a, t), b0 = pos(r, s.b, 0), b1 = pos(r, s.b, t), loop = [lo[i], S.line(b0, b1), { e: hi[i].e, fwd: !hi[i].fwd }, S.line(a1, a0)];
        if (lo[i].e.curve.type === 'bspline') { const A = trace(r, s, 0), B = trace(r, s, t), qa = hermite(A.P, A.D), qb = hermite(B.P, B.D), P = qa.ctrl.map((c, k) => [c, qb.ctrl[k]]), Uv = [0, 0, 1, 1]; S.face({ type: 'bspline', bs: makeBSplineSurface(3, 1, P, null, qa.U, Uv), data: { P, mu: qa.mults, ku: qa.knots } }, true, [loop]); }
        else { const n = V.norm(V.cross(V.sub(b0, a0), V.sub(a1, a0))), x = V.norm(V.sub(a1, a0)); S.face({ type: 'plane', ax: { o: a0, x, y: V.cross(n, x), z: n } }, true, [loop]); }
      });
    }
    if (!r.B) { S.face(planeAt(r.T, 0, false), true, bot); S.face(planeAt(r.T, t, true), true, top); }
    else { const B = r.B, T = r.T, D = V.add(V.mul(T.x, B.dir[0]), V.mul(T.y, B.dir[1])), x = V.add(V.mul(T.x, B.u[0]), V.mul(T.y, B.u[1])), ax = { o: put(T, B.p[0], B.p[1], B.up ? t + B.R : -B.R), x, y: V.cross(D, x), z: D }; S.face({ type: 'cylinder', ax, r: B.up ? t + B.R : B.R }, B.up, bot); S.face({ type: 'cylinder', ax, r: B.up ? B.R : t + B.R }, !B.up, top); }
  }
  return S;
}

// ---------- measuring ----------
export function meshVolume(mesh) { const p = mesh.attributes.position.array, ix = mesh.index.array; let v = 0; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 3, b = ix[i + 1] * 3, c = ix[i + 2] * 3; v += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1]) - p[a + 1] * (p[b] * p[c + 2] - p[b + 2] * p[c]) + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]); } return v / 6; }
export { segPts };
