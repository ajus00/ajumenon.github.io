// Progressive die, station by station. Places the parts on the strip, splits the scrap into sturdy
// punches, gives every cut and bend the earliest station that keeps enough die steel, checks that the
// bending tools fit, and adds up the forces. Station 1 spans x = 0…p, the strip feeds towards +x and
// y runs across it. Station k is the same picture moved by k·p.
import { G } from './geom2d.js';
import * as Mt from './materials.js';
import { difference, union, intersection, growPoly } from './loops.js';
import { stripRules, webRules, say, step, cutKN, waits, LIFT, fmtN as f } from './tooling.js';
import { lim } from './limits.js';
import { foldOver } from './brep.js';

const D2R = Math.PI / 180, TAU = Math.PI * 2;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
export const disc = (c, r, n = 48) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos(TAU * i / n), c[1] + r * Math.sin(TAU * i / n)]);
export const move = (P, dx, dy = 0) => P.map(q => [q[0] + dx, q[1] + dy]);
const ccw = P => (G.area(P) < 0 ? P.slice().reverse() : P);
const span = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
// a layout that cannot be built, with the reason. way: the flange that stands in the way, and the bend whose tool it stops
export class No extends Error { constructor(why, way = null) { super(why); this.way = way; } }
const no = (why, way) => { throw new No(why, way); };
const CUTS = ['pilot', 'pierce', 'late', 'notch', 'cutoff', 'blank'];
export const cutsOf = o => (o.kind === 'cutoff' ? o.slugs : CUTS.includes(o.kind) ? o.polys : []);

// ---------- distances ----------
const dist = (A, B, dx) => {
  const a = G.bbox(A), b = G.bbox(B), far = Math.max(a.x0 - b.x1 - dx, b.x0 + dx - a.x1, a.y0 - b.y1, b.y0 - a.y1); if (far > 30) return far;
  const M = dx ? move(B, dx) : B; for (const q of A) if (G.inside(q, M)) return 0; for (const q of M) if (G.inside(q, A)) return 0; return G.polyPolyDist(A, M).d;
};
export const gapOf = (A, B, dx) => { let m = Infinity; for (const a of A) for (const b of B) m = Math.min(m, dist(a, b, dx)); return m; };
// distances from o along u to every crossing of a polygon
function rays(o, u, P) {
  const out = []; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n], ex = b[0] - a[0], ey = b[1] - a[1], den = u[0] * ey - u[1] * ex; if (Math.abs(den) < 1e-14) continue; const wx = a[0] - o[0], wy = a[1] - o[1], d = (wx * ey - wy * ex) / den, k = (wx * u[1] - wy * u[0]) / den; if (d > 1e-6 && k >= 0 && k < 1) out.push(d); }
  return out.sort((x, y) => x - y);
}

// ---------- can straight tools make these bends? ----------
// adds to every bend: hi (goes up in the strip), mode, web (straight flange before the next bend), back (flat metal behind it)
export function toolFit(part, t) {
  for (const b of part.bends) {
    b.hi = b.up !== part.flip; b.mode = b.ang >= 85 ? 'wipe' : 'block'; const kids = part.bends.filter(k => k.near === b.far); b.kids = kids;
    b.web = Math.max(0, Math.min(b.reach, ...kids.map(k => dot([k.p[0] - b.p[0], k.p[1] - b.p[1]], b.u) - b.BA).filter(x => x > 0)));
    const lines = []; for (const k of part.bends) if (k !== b) { if (k.near === b.near) lines.push([k.p, k.dir, k.len, k.u]); if (k.far === b.near) lines.push([[k.p[0] + k.u[0] * k.BA, k.p[1] + k.u[1] * k.BA], k.dir, k.len, [-k.u[0], -k.u[1]]]); }
    b.back = Math.min(1e6, ...lines.map(([p, d, L, u]) => { if (dot(u, b.u) > -0.7) return 1e6; const w = [p[0] - b.p[0], p[1] - b.p[1]], v0 = dot(w, b.dir), v1 = v0 + dot(d, b.dir) * L; return Math.max(v0, v1) < 0 || Math.min(v0, v1) > b.len ? 1e6 : -dot(w, b.u); }).filter(x => x > 0));
    const nm = `bend ${b.id + 1}`; if (part.no || b.lance) continue;
    if (b.ang > 95 && !b.hi) part.no = `${nm} folds more than 90° downwards, so its closing tool would have to work from below`;
    for (const k of kids) if ((k.up === b.up) && b.ang + k.ang > 95) part.no = `bends ${b.id + 1} and ${k.id + 1} close around the tool (a C shape), which needs a side cam`;
    if (b.mode === 'wipe' && b.reach < 0.5 * t) part.no = `the flange of ${nm} is too short to be wiped down`;
  }
}
// frames of all faces once the bends in A (bend id → degrees) are made, seen the way the strip lies
export function pose(part, A, t) {
  const T = new Map([[part.base, { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] }]]), q = [part.base];
  while (q.length) { const id = q.shift(); for (const b of part.bends) if (b.near === id && !T.has(b.far)) { const a = A.get(b.id) || 0; T.set(b.far, a < 0.01 ? T.get(id) : foldOver(T.get(id), { p: b.p, u: b.u, dir: b.dir, BA: b.BA, ang: a * D2R, up: b.hi, R: b.R }, t)); q.push(b.far); } }
  return T;
}
const put = (T, x, y, h) => [0, 1, 2].map(i => T.o[i] + T.x[i] * x + T.y[i] * y + T.z[i] * h);
// space every formed flange takes below and above the strip: rectangles in the frame of its bend line
export function flangeBoxes(part, A, t) {
  const T = pose(part, A, t), out = [];
  for (const b of part.bends) {
    if (!(A.get(b.id) > 0.5) || part.chain.get(b.near).some(id => A.get(id) > 0.5)) continue; const pts = [];
    // a face that passes through the strip plane also counts at the points where it crosses it
    const lv = [-0.06, t + 0.06], edge = (a, c) => { pts.push(a); for (const z of lv) if ((a[2] - z) * (c[2] - z) < 0) { const k = (z - a[2]) / (c[2] - a[2]); pts.push([a[0] + (c[0] - a[0]) * k, a[1] + (c[1] - a[1]) * k, z]); } };
    for (const fid of b.moving) { const F = T.get(fid), P = part.facePts.get(fid) || []; if (F) { P.forEach((q, i) => { const n = P[(i + 1) % P.length], A = [0, t].map(h => put(F, q[0], q[1], h)), B = [0, t].map(h => put(F, n[0], n[1], h)); edge(A[0], B[0]); edge(A[1], B[1]); edge(A[0], A[1]); }); for (const x of part.feats) if (x.face === fid && x.tall > 0.05 && x.ring) for (const q of x.ring) pts.push(put(F, q[0], q[1], x.hi ? t + x.tall : -x.tall)); } }
    for (const k of part.bends) if (k === b || b.moving.includes(k.near)) { const F = T.get(k.near), a = (A.get(k.id) || 0) * D2R; if (!F) continue; for (let i = 0; i <= 6; i++) for (const h of [0, t]) for (const v of [0, k.len]) { const g = a * i / 6, rad = k.hi ? t + k.R - h : k.R + h, sp = a ? rad * Math.sin(g) : k.BA * i / 6, z = a ? (k.hi ? t + k.R - rad * Math.cos(g) : -k.R + rad * Math.cos(g)) : h; pts.push(put(F, k.p[0] + k.u[0] * sp + k.dir[0] * v, k.p[1] + k.u[1] * sp + k.dir[1] * v, z)); } }
    const box = L => { if (!L.length) return null; const s = L.map(q => dot([q[0] - b.p[0], q[1] - b.p[1]], b.u)), v = L.map(q => dot([q[0] - b.p[0], q[1] - b.p[1]], b.dir)); return { s0: Math.min(...s), s1: Math.max(...s), v0: Math.min(...v), v1: Math.max(...v) }; };
    const lo = pts.filter(q => q[2] < -0.05), hi = pts.filter(q => q[2] > t + 0.05);
    if (lo.length) out.push({ bend: b.id, up: false, ...box(lo), h: -Math.min(...lo.map(q => q[2])) }); if (hi.length) out.push({ bend: b.id, up: true, ...box(hi), h: Math.max(...hi.map(q => q[2])) - t });
  }
  return out;
}

// outline of the pocket for one of these boxes on the strip, with the margin e; q: the placed part
export function pocketPoly(part, q, b, e) {
  const k = part.bends.find(x => x.id === b.bend), P = q.pt(k.p), u = q.vec(k.u), d = q.vec(k.dir), sp = (v, s) => [P[0] + d[0] * v + u[0] * s, P[1] + d[1] * v + u[1] * s], s0 = b.s0 >= 0 ? Math.min(0, k.R - e) : b.s0 - e;
  return ccw([sp(b.v0 - e, s0), sp(b.v1 + e, s0), sp(b.v1 + e, b.s1 + e), sp(b.v0 - e, b.s1 + e)]);
}

// how far a strip may rise: a die that is there already is not thrown away for a tenth more than it lifts now
const liftMost = c => Math.max(LIFT.most, c.die ? 1.1 * c.die.lift : 0);

// ---------- one layout in full ----------
export function design(c, env, more = { p: 0, y: 0 }, tries = 0) {
  if (c.type === 'cup1' || c.type === 'cup2') return cupDesign(c, env);
  const { part, mat, t } = env, flat = c.type === 'single' || c.type === 'double', bends = flat ? [] : part.bends.filter(b => !b.lance), Q = env.turned(part, c.deg, flat), mr = G.minRect(part.outer), R = stripRules(mat, t, Math.max(mr.w, mr.h));
  const w = Q.bb.w, h = Q.bb.h, gs = R.slot.v + more.y, car = R.carrier.v, tr = R.trim.v, heel = R.heel.v, over = R.over.v, p = step(c.p + more.p, 0.1); let W = c.W; const carriers = [], parts = [], pilots = [], tabs = [], rules = { ...R };
  // half: a point; the part is turned by 180 degrees about it
  const placeAt = (dx, dy, half = null, sx = 0, sy = 0) => { const T = z => (half ? [2 * half[0] - z[0] - dx + sx, 2 * half[1] - z[1] - dy + sy] : [z[0] + dx, z[1] + dy]), poly = Q.P.map(T), q = { i: parts.length, pt: z => T(Q.T.pt(z)), vec: v => { const z = Q.T.vec(v); return half ? [-z[0], -z[1]] : z; }, poly, bb: G.bbox(poly) }; parts.push(q); return q; };
  const dx = c.dx ?? (p - w) / 2 - Q.bb.x0, holeOf = id => part.holes.find(x => x.id === id);
  // a wide strip gets a second pilot half a pitch further, so that it cannot turn about the first
  const second2 = (x, y) => (c.W > 60 && p / 2 >= R.pilot.v + R.wall.v + 1 ? [{ c: [x + (x + p / 2 > p ? -p / 2 : p / 2), y], d: R.pilot.v }] : []);
  if (flat) {
    const wr = webRules(t, p, h); rules.web = { ...wr.web, v: c.web }; rules.edge = { ...wr.edge, v: c.edge }; for (const k of ['slot', 'carrier', 'trim', 'tab', 'bend', 'over', 'heel']) delete rules[k];
    if (c.type === 'single') placeAt(dx, c.band - Q.bb.y0);
    else { const lay = dy => { parts.length = 0; const A = placeAt(dx, dy); placeAt(dx, dy, A.pt(part.c0), c.row.dx, c.row.dy); return G.bbox(parts.flatMap(q => q.poly)); }; const b0 = lay(0), b1 = lay(c.band - b0.y0); W = step(b1.h + c.band + c.edge, 0.1); }
    if (c.direct) { for (const id of c.direct.ids) { const hh = holeOf(id); pilots.push({ c: parts[0].pt(hh.c), d: hh.d, hole: id }); } rules.pilot = say('pilot', 'Pilot diameter', c.direct.dia, 'mm', 'the part’s own holes', `${c.direct.ids.length} holes, Ø${f(c.direct.dia, 2)} mm, ${f(c.direct.d, 0)} mm apart`, 'Two round holes of the part are large enough and far apart, so no extra strip width is needed. If their tolerance is tight, pilot in the scrap instead.', ['own']); delete rules.land; }
    else pilots.push({ c: [p / 2, c.band / 2], d: R.pilot.v }, ...second2(p / 2, c.band / 2));
  } else if (c.type === 'link') {
    placeAt(dx, tr - Q.bb.y0); const L = c.tab, yL = L.y - Q.bb.y0 + tr; tabs.push({ part: 0, link: true, y0: yL - L.w / 2, y1: yL + L.w / 2, w: L.w, bend: null }); delete rules.carrier; delete rules.bend;
    if (c.direct) for (const id of c.direct.ids) { const hh = holeOf(id); pilots.push({ c: parts[0].pt(hh.c), d: hh.d, hole: hh.id }); } if (!c.direct || c.both) pilots.push({ c: [0, yL], d: R.pilot.v });
  } else {
    const yP = c.type === 'pair' ? tr + h + 2 * gs + car : car + gs, A = placeAt(dx, yP - Q.bb.y0), xt = c.tab.x + dx, y0 = yP - gs, mk = (tab, x, ya, side, yb) => tabs.push({ part: 0, x0: x - tab.w / 2, x1: x + tab.w / 2, ya, yb, w: tab.w, bend: tab.bend, face: tab.face, side });
    W = step(c.type === 'pair' ? 2 * (tr + h + gs) + car : c.type === 'two' ? 2 * (car + gs) + h : car + gs + h + tr, 0.1); mk(c.tab, xt, y0, 1, c.tab.y - Q.bb.y0 + yP + 0.3);
    if (c.type === 'two') { const T = c.tab2, xb = dx - T.x; mk(T, xb, W - car, -1, yP - Q.bb.y0 - T.y - 0.3); carriers.push([0, car], [W - car, W]); pilots.push({ c: [xt, car / 2], d: R.pilot.v }, { c: [xb, W - car / 2], d: R.pilot.v }); }
    else if (c.type === 'pair') { const yc = y0 - car / 2; placeAt(A.poly[0][0] - Q.P[0][0], A.poly[0][1] - Q.P[0][1], [xt, yc]); const T = tabs[0]; tabs.push({ ...T, part: 1, ya: 2 * yc - T.ya, yb: 2 * yc - T.yb, side: -1 }); carriers.push([yc - car / 2, yc + car / 2]); pilots.push({ c: [xt, yc], d: R.pilot.v }, ...second2(xt, yc)); }
    else { carriers.push([0, car]); pilots.push({ c: [xt, car / 2], d: R.pilot.v }, ...second2(xt, car / 2)); }
  }
  for (const q of parts) q.holes = part.holes.map(hh => ({ id: hh.id, poly: ccw(hh.pts.map(q.pt)), round: hh.type === 'round' && hh.pts.every(z => Math.abs(Math.hypot(z[0] - hh.c[0], z[1] - hh.c[1]) - hh.d / 2) < 0.03 + 0.004 * hh.d) ? { c: q.pt(hh.c), d: hh.d } : null })); // a round hole that runs into a bend is not round in the flat

  // ---- room for the bending tools: the gap beyond a short flange must take a punch that does not bend ----
  const carried = new Set(tabs.map(q => q.bend).filter(b => b != null)), clr = R.clr, lack = { p: 0, y: 0 }, room = new Map();
  for (const q of parts) for (const b of bends) {
    const P = q.pt(b.p), u = q.vec(b.u), dir = q.vec(b.dir), others = []; for (const s of [-1, 0, 1]) for (const z of parts) if (s || z !== q) others.push(move(z.poly, s * p));
    for (const [a, e] of carriers) others.push(rect(-3 * p, a, 4 * p, e)); if (!carried.has(b.id)) for (const T of tabs) if (!T.link) for (const s of [-1, 0, 1]) others.push(rect(T.x0 + s * p, Math.min(T.ya, T.yb), T.x1 + s * p, Math.max(T.ya, T.yb)));
    let m = 1e6; for (let i = 0; i < 13; i++) { const v = b.len * (i + 0.5) / 13, o = [P[0] + dir[0] * v + u[0] * (b.BA + 0.02), P[1] + dir[1] * v + u[1] * (b.BA + 0.02)], own = rays(o, u, q.poly); if (own.length > 1) m = Math.min(m, own[1]); for (const z of others) { const r = rays(o, u, z)[0]; if (r != null && r > (own[0] || 0) - 1e-6) m = Math.min(m, r); } }
    if (b.kids.length) m = Math.min(m, b.web); // a flange already bent further out
    if (carried.has(b.id)) m = Math.min(m, b.reach - over - Math.max(R.soft, 3 * t) + clr); // the same stroke cuts the tab at the end of this flange
    const f1 = Mt.bendForce(mat, t, 1, b.R + 4 * t, 'wipe') * 1.3, least = Math.max(R.fine ? 1.2 : 4, Math.sqrt(6 * f1 * (R.fine ? 10 : 40) / 400)), want = Math.max(R.fine ? 3 : 10, 5 * t);
    if (b.z != null) { room.set(q.i + '|' + b.id, { wp: 1, out: b.BA + 1, least: 0, want: 0 }); continue; }
    if (b.mode === 'block') { const a = b.ang * D2R, flat = b.web * Math.cos(a); room.set(q.i + '|' + b.id, { wp: Math.max(1, flat), out: b.kids.length ? b.R * Math.sin(a) + flat - 0.1 : (b.R + t) * Math.sin(a) + flat + 1, least: 0, want: 0 }); continue; }
    const free = m + b.BA - clr - b.R - t, wp = Math.min(want, free); room.set(q.i + '|' + b.id, { wp, out: b.R + t + wp, least, want });
    // the punch slides down the web and must stop above the next flange
    const nose = 2 * t + Math.max(1, Math.min(10, 3 * t, 0.6 * wp)) + 1, tight = b.kids.find(k => k.up !== b.up && b.web + k.R < nose); if (tight && wp >= least - 1e-6) no(`the ${f(b.web)} mm between bends ${b.id + 1} and ${tight.id + 1} is too short: the punch for bend ${b.id + 1} would hit the flange of bend ${tight.id + 1}`);
    if (wp < least - 1e-6) { if (b.kids.length && m >= b.web - 1e-6) no(`the ${f(b.web)} mm between bend ${b.id + 1} and the next bend leaves no room for a punch`); const d = least - wp; if (Math.abs(u[0]) > 0.707) lack.p = Math.max(lack.p, d); else lack.y = Math.max(lack.y, d); }
  }
  if (lack.p > 0 || lack.y > 0) { if (tries >= 4) no('there is no room beside the flanges for the bending punches'); return design(c, env, { p: more.p + step(lack.p, 0.1), y: more.y + step(lack.y, 0.1) }, tries + 1); }
  const wipes = [...room.values()].filter(r => r.want).sort((a, b) => a.wp - b.wp);
  if (wipes.length) { const r0 = wipes[0], wide = more.p + more.y; rules.wipe = say('wipe', 'Bending punch thickness', r0.wp, 'mm', 'largest of 10 mm and 5t, limited by the free space; at least √(6·F·L / σ)', `at least ${f(r0.least)} mm to carry the side force, ${f(r0.want)} mm wanted, ${f(r0.wp)} mm fits${wide ? `; the gap was widened by ${f(wide)} mm for it` : ''}`, 'The punch must fit between the flange and the next part without bending sideways.', ['physics', 'own']); }

  // ---- cuts ----
  const ops = [], wall = R.wall.v, later = env.design.pafm || new Set(), second = []; let nid = 0; const op = (kind, o) => { const q = { id: nid++, kind, min: 0, after: [], polys: [], ...o }; ops.push(q); return q; };
  op('pilot', { name: 'Pilot holes', polys: pilots.filter(q => !q.hole).map(q => disc(q.c, q.d / 2)), rounds: pilots.filter(q => !q.hole).map(q => ({ c: q.c, d: q.d })) });
  const hs = part.holes.slice().sort((a, b) => b.A - a.A), pierce = [], late = [], hn = id => +String(id).replace(/\D/g, '') + 1;
  for (const q of parts) for (const hh of hs) {
    const z = q.holes.find(x => x.id === hh.id), o = { name: hh.relief != null ? `Relief of bend ${hh.relief + 1}` : 'Hole ' + hn(hh.id), relief: hh.relief != null, hole: hh.id, part: q.i, polys: [z.poly], rounds: z.round ? [z.round] : null };
    if (!later.has(hh.id)) pierce.push(op('pierce', o)); else if (flat || hh.face !== part.base) { if (!q.i) second.push({ hole: hh.id, name: o.name, why: flat ? 'pierced after bending, outside this die' : 'on a bent flange, so a side cam or a second operation is needed' }); } else late.push(op('late', o));
  }
  const notches = []; if (!flat) for (const v of scrap({ p, W, parts, tabs, carriers, R, heel, over })) notches.push(op('notch', { ...v, min: 1 }));

  // ---- formed features: collars, embosses, louvres, lanced tabs and countersinks get a hit of their own ----
  const shapes = [], early = pierce.slice();
  for (const q of parts) for (const x of part.feats) {
    const cc = q.pt(x.c), ring = ccw(x.ring ? x.ring.map(q.pt) : disc(cc, x.D / 2)), o = { name: x.name, sub: x.kind, feat: x.id, part: q.i, hi: x.hi, tall: x.tall, x, c: cc, ring, polys: [growPoly(ring, 1)], min: 1, after: [] };
    if (x.open) o.open = x.open.map(s => s.map(q.pt));
    if (x.kind === 'louvre' || x.kind === 'bridge') { o.look = ring; o.ring = boxAlong(ring, o.open, x.ang); o.polys = [growPoly(o.ring, 1)]; } // their tools are boxes along the slit
    if (x.kind === 'lance') { const i = tabItem(part, q, x, ring, t, env); Object.assign(o, { tab: i, slitRing: ring, ring: i.window, polys: [i.foot] }); }
    // a collar or a countersink starts from a smaller hole
    if (x.pre) { const h = op('pierce', { name: `Pre-hole, ${x.name.charAt(0).toLowerCase() + x.name.slice(1)}`, pre: x.id, part: q.i, polys: [disc(cc, x.pre / 2)], rounds: [{ c: cc, d: x.pre }] }); pierce.push(h); o.after.push(h.id); }
    const S = op('shape', o), press = ['emboss', 'rib', 'half'].includes(x.kind); shapes.push(S); S.beside = [];
    // the hole of a countersink gets its size after coining; other openings in or near the shape: see below
    for (const h of early) if (h.part === q.i) { if (x.hole === h.hole) h.after.push(S.id); else if (press || ['collar', 'louvre', 'bridge'].includes(x.kind)) { const inside = press && G.inside(G.centroid(h.polys[0]), ring); if (inside || waits(gapOf([ring], h.polys, 0), x.kind, x.tall, t, R.soft)) S.beside.push({ h, inside }); } }
  }

  // ---- bends: outermost first, parallel bends together, bends across the feed first ----
  const byKey = new Map(), forms = [], loose = [], pairZ = new Map(); for (const b of bends) if (b.z != null) pairZ.set(b.z, [...(pairZ.get(b.z) || []), b]);
  for (const b of bends) { if (b.z != null) continue; const d = Q.T.vec(b.dir), a = (Math.atan2(d[1], d[0]) / D2R + 360) % 180, k = `${carried.has(b.id) ? 'z' : 'a'}|${b.depth}|${b.hi}|${Math.round(a / 5) % 36}`; if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(b); }
  const keys = [...[...byKey.entries()].map(([k, L]) => ({ L, last: k[0] === 'z' })), ...[...pairZ.values()].map(L => ({ L: L.sort((a, b) => a.depth - b.depth), joggle: true, last: false }))].map(g => ({ ...g, depth: g.L[0].depth, up: g.L[0].hi, len: g.L.reduce((s, b) => s + b.len, 0), across: Math.abs(Q.T.vec(g.L[0].dir)[0]) < 0.707 })).sort((a, b) => b.depth - a.depth || (b.across - a.across) || b.len - a.len);
  const item = (b, q, L, o) => {
    const P = q.pt(b.p), u = q.vec(b.u), dir = q.vec(b.dir), r = room.get(q.i + '|' + b.id), close = o.close, want = Math.max(8, Math.min(14, 6 * t + 4)), bd = close ? b.web + b.R : Math.max(1.5, Math.min(want, b.back / 2)), out = close ? b.R + t + 4 : r.out;
    // side margins shrink where another bend of this station is right next to it
    const side = s => Math.min(R.fine ? 0.5 : 1.5, ...L.filter(k => k !== b && dot(k.u, b.u) > 0.99 && Math.abs(dot([k.p[0] - b.p[0], k.p[1] - b.p[1]], b.u)) < out + bd).map(k => { const v0 = dot([k.p[0] - b.p[0], k.p[1] - b.p[1]], b.dir), v1 = v0 + dot(k.dir, b.dir) * k.len, g = s < 0 ? -Math.max(v0, v1) : Math.min(v0, v1) - b.len; return g > -1e-6 ? g / 2 - 0.05 : 9; })), m0 = Math.max(0, side(-1)), m1 = Math.max(0, side(1));
    const spot = (v, s) => [P[0] + dir[0] * v + u[0] * s, P[1] + dir[1] * v + u[1] * s];
    return { bend: b.id, part: q.i, p: P, u, dir, len: b.len, BA: b.BA, ang: Math.min(b.ang, o.to), from: o.from, final: b.ang, R: b.R, K: b.K, up: b.hi, reach: b.reach, web: b.web, depth: b.depth, mode: close ? 'close' : b.mode, wp: r.wp, bd, joined: !close && b.back / 2 < want, out, m0, m1, foot: ccw([spot(-m0, -bd), spot(b.len + m1, -bd), spot(b.len + m1, out), spot(-m0, out)]) };
  };
  // both bends of an offset are pressed between two blocks in one hit
  const joggle = (q, a, b) => {
    const s2 = dot([b.p[0] - a.p[0], b.p[1] - a.p[1]], a.u), v = [0, 1].map(k => dot([b.p[0] + b.dir[0] * b.len * k - a.p[0], b.p[1] + b.dir[1] * b.len * k - a.p[1]], a.dir)), v0 = Math.min(0, ...v), v1 = Math.max(a.len, ...v), want = Math.max(8, Math.min(14, 6 * t + 4)), A = item(a, q, [a], { from: 0, to: 180 }), bd = Math.max(1.5, Math.min(want, a.back / 2)), out = s2 + b.BA + Math.max(1.5, Math.min(want, b.reach * 0.6));
    const P = A.p, sp = (x, y) => [P[0] + A.dir[0] * x + A.u[0] * y, P[1] + A.dir[1] * x + A.u[1] * y], foot = ccw([sp(v0 - 1, -bd), sp(v1 + 1, -bd), sp(v1 + 1, out), sp(v0 - 1, out)]);
    return [{ ...A, mode: 'joggle', bd, out, m0: 1 - v0, m1: 1 + v1 - a.len, foot, pair: { s2, R: b.R, ang: b.ang, BA: b.BA, up: b.hi, web: a.web } }, { ...item(b, q, [b], { from: 0, to: 180 }), mode: 'twin', bd: 0, foot }];
  };
  const mkForm = (L, name, o, x = {}) => { const items = parts.flatMap(q => L.map(b => item(b, q, L, o))); return op('form', { name, bends: L.map(b => b.id), items, polys: items.map(i => i.foot), up: L[0].hi, min: 1, ...x }); };
  const nm = L => (L.length > 1 ? 's ' : ' ') + L.map(b => b.id + 1).sort((a, b) => a - b).join(', '); let prev = [...notches, ...pierce]; const chainOn = q => { forms.push(q); prev = [q]; }, after = () => ({ after: prev.map(o => o.id) });
  const asked = env.design.strike || new Set(), strikes = b => b.z == null && b.ang <= 95 && (Mt.springBand(mat, t, b.R, b.ang, env.own).strike || b.R < 0.5 * t - 1e-6 || asked.has(b.id));
  for (const g of keys.filter(g => !g.last)) {
    if (g.joggle) { const items = parts.flatMap(q => joggle(q, g.L[0], g.L[1])); chainOn(op('form', { name: `Offset, bends ${g.L.map(b => b.id + 1).sort((a, b) => a - b).join(' and ')}`, joggle: true, bends: g.L.map(b => b.id), items, polys: items.filter(i => i.mode === 'joggle').map(i => i.foot), up: g.up, min: 1, ...after() })); continue; }
    chainOn(mkForm(g.L, `Bend${nm(g.L)} ${g.up ? 'up' : 'down'}`, { from: 0, to: 90 }, after())); const wide = g.L.filter(b => b.ang > 95), hem = wide.filter(b => b.ang > 165), mid = wide.filter(b => b.ang <= 165);
    if (hem.length) { chainOn(mkForm(hem, `Close bend${nm(hem)} to 135°`, { from: 90, to: 135, close: true }, { ...after(), close: true })); }
    if (mid.length) chainOn(mkForm(mid, `Close bend${nm(mid)}`, { from: 90, to: 180, close: true }, { ...after(), close: true }));
    if (hem.length) { const gap = !hem.every(b => Mt.flatHem(b.R, t)); chainOn(mkForm(hem, `${gap ? 'Close' : 'Flatten'} hem${nm(hem)}`, { from: 135, to: 180, close: true }, { ...after(), close: true, flatten: true, gap })); }
    const again = g.L.filter(b => (b.near !== part.base || b.kids.length) && strikes(b)); if (again.length) chainOn(mkForm(again, `Restrike bend${nm(again)}`, { from: 90, to: 180 }, { ...after(), restrike: true }));
  }
  // bends that stand alone on the flat face are hit again together at the end; the others right after they were made
  const need = bends.filter(b => !carried.has(b.id) && b.near === part.base && !b.kids.length && strikes(b));
  for (const hi of [false, true]) { const L = need.filter(b => b.hi === hi); if (L.length) chainOn(mkForm(L, `Restrike bend${nm(L)}`, { from: 90, to: 180 }, { ...after(), restrike: true })); }
  for (const b of bends) if (carried.has(b.id) && strikes(b)) loose.push(b.id);
  for (const o of late) o.after = prev.map(q => q.id);
  // a feature right beside a bend is formed after it, because its pocket would weaken the bending block; a coined one needs none
  const nearOf = id => part.bends.find(b => b.id === id).near, touch = (i, o) => i.part === o.part && (G.polyPolyDist(i.foot, o.ring).d < 1 || G.inside(o.c, i.foot));
  for (const o of shapes) {
    const chain = part.chain.get(o.x.face) || [], deep = o.tall > 0.05; if (!chain.length) { if (deep && forms.some(q => q.items.some(i => touch(i, o)))) { o.after.push(...forms.map(q => q.id)); o.wait = true; } continue; }
    // on a flange: after the bends further out that touch it, before the bends that move the flange
    for (const q of forms) if (deep && q.items.some(i => nearOf(i.bend) === o.x.face && touch(i, o))) { o.after.push(q.id); o.wait = true; } else if (q.items.some(i => i.part === o.part && chain.includes(i.bend))) q.after.push(o.id);
  }
  // Openings near a shape wait until the metal has moved. One in the pressed face is cut on the floor of the emboss when that
  // lies on the die, and in flat metal before it when the emboss rises. A shape that waits for the bends comes after all openings
  const first = new Set(); for (const o of shapes) for (const { h, inside } of o.beside) { const before = o.wait || (inside && o.hi); if (inside) { h.inside = o.feat; h.deep = before ? 0 : o.tall; } else if (before) first.add(`${o.feat}|${h.hole}`); (before ? o : h).after.push((before ? h : o).id); }

  // ---- release ----
  if (flat) for (const q of parts) op('blank', { name: parts.length > 1 ? `Blank part ${q.i + 1}` : 'Blank the part', part: q.i, polys: [q.poly], min: 1, after: [...pierce, ...shapes].filter(o => o.part === q.i).map(o => o.id) });
  else {
    const lastL = keys.filter(g => g.last).flatMap(g => g.L), slugs = tabs.flatMap(T => slug(T, parts, p, over)), items = lastL.length ? parts.flatMap(q => lastL.map(b => item(b, q, lastL, { from: 0, to: 90 }))) : [];
    if (!slugs.length) no('the tab could not be cut free'); if (lastL.some(b => b.ang > 95)) no('the tab sits on a flange that folds past 90°'); if (lastL.some(b => b.hi)) no('the tab sits on a flange that bends upwards, and a tab cannot be cut free above the die face'); if (new Set(lastL.map(b => b.hi)).size > 1) no('both tabs sit on flanges, and the last stroke would have to bend one up and one down on a part that is already cut free');
    for (const i of items) { const g = gapOf([i.foot], slugs, 0), sf = Math.min(3, R.soft); if (g < sf - 1e-6) no(`the tab on the flange of bend ${i.bend + 1} is only ${f(Math.max(0, g))} mm from its bending tool; the die needs ${f(sf)} mm between them`); }
    const tall = Math.max(0, ...lastL.map(b => b.R + t + b.reach * Math.sin(Math.min(90, b.ang) * D2R))); if (tall > liftMost(c)) no(`the last stroke would leave a part with ${f(tall, 0)} mm high flanges sitting over its bending block, and nothing could take it off`);
    op('cutoff', { name: lastL.length ? `Cut off and bend${nm(lastL)}` : 'Cut off', polys: [...slugs, ...items.map(i => i.foot)], slugs, items, bends: lastL.map(b => b.id), min: 1, after: [...forms, ...late, ...shapes, ...notches, ...pierce].map(o => o.id) });
  }

  for (const o of ops) for (const i of o.items || []) grooves(part, i, shapes, t);
  // the pilot of a linked strip sits in the link; it moves along the link when a bending tool would come too close
  if (c.type === 'link' && pilots.some(q => !q.hole)) {
    const q = pilots.find(z => !z.hole), L = tabs[0], r = q.d / 2, feet = ops.flatMap(o => [...(o.items || []).map(i => i.foot), ...(o.kind === 'shape' ? o.polys : [])]).flatMap(P => [P, move(P, -p)]), room = y => Math.min(R.soft + 0.5, ...feet.map(P => (G.inside([q.c[0], y], P) ? 0 : G.distToPoly([q.c[0], y], P)) - r - 0.25)); let b = { y: q.c[1], g: room(q.c[1]) };
    for (let d = 0.5; d <= L.w / 2 - r - R.strip + 1e-6; d += 0.5) for (const y of [q.c[1] + d, q.c[1] - d]) { const g = room(y); if (g > b.g + 0.05) b = { y, g }; } if (b.y !== q.c[1]) { q.c = [q.c[0], b.y]; const o = ops.find(z => z.kind === 'pilot'); o.polys = [disc(q.c, r)]; o.rounds = [{ c: q.c, d: q.d }]; }
  }

  // ---- stations: every tool goes into the earliest station that keeps enough die steel ----
  const log = [], placed = [], wins = [], A = new Map(), soft = R.soft;
  const conflict = (o, s) => { for (const q of placed) { const k = q.st - s; if (Math.abs(k) > 2) continue; const g = gapOf(o.polys, q.polys, k * p); if (g < wall - 0.05) return { q, g, k }; }
    // a cut in a later station must leave die steel beside the pocket of a feature that already hangs down
    if (o.kind === 'shape' && !o.hi && o.tall > 0.05) for (const q of placed) if (q.st > s && cutsOf(q).length) for (const k of [-1, 0, 1]) { const g = gapOf([o.ring], cutsOf(q), k * p); if (g < soft - 0.05) return { q, g, k, pocket: true }; } return null; };
  const seat = o => {
    if (!o.polys.length) { o.st = 0; return; }
    let s = Math.max(o.min, ...o.after.map(id => ops.find(x => x.id === id)).filter(x => !x.drop).map(x => x.st + 1), 0), n = 0, hit = null, first = null; const s0 = s; while ((hit = conflict(o, s)) && n++ < 14) { first = first || hit; s++; }
    o.st = s; placed.push(o); o.moved = s - s0; o.hit = first; if (first) log.push({ o, s0, s, first });
  };
  // flanges that are already bent need a pocket in every later station
  const c1 = R.clr, hang = o => { if (o.tall > 0.05) wins.push({ st0: o.st + 1, st1: null, part: o.part, bend: null, feat: o.feat, face: o.x.face, up: o.hi, h: o.tall, name: o.name, poly: growPoly(o.ring, c1), tight: growPoly(o.ring, 0.2) }); };
  const pockets = o => {
    for (const i of o.items) A.set(i.bend, i.ang); for (const w of wins) if (w.st1 == null && !(w.feat && part.chain.get(w.face)?.every(id => !A.get(id)))) w.st1 = o.st;
    for (const q of parts) for (const b of flangeBoxes(part, A, t)) wins.push({ st0: o.st + 1, st1: null, part: q.i, bend: b.bend, up: b.up, h: b.h, poly: pocketPoly(part, q, b, c1), tight: pocketPoly(part, q, b, 0.2) });
  };
  const blocked = o => {
    const live = wins.filter(w => w.st1 == null);
    for (const w of live) if (o.items && !w.feat) for (const i of o.items) { if (i.part === w.part && (i.bend === w.bend || part.chain.get(part.bends.find(b => b.id === w.bend).near).includes(i.bend))) continue; const I = intersection([[i.foot]], [[w.tight]]); if (I.reduce((s, g) => s + Math.abs(G.area(g[0])), 0) > 0.5) no(`the flange of bend ${w.bend + 1} stands in the way of the tool for bend ${i.bend + 1}`, { stands: w.bend, tool: i.bend }); }
    for (const P of cutsOf(o)) for (const w of live) if (!w.up) for (const k of [-1, 0, 1]) { const g = gapOf([P], [w.poly], k * p); if (g < soft - 0.05) return { g, w }; } return null;
  };
  // the new version of a part in the die of the old one: a tool stays in the station where the old strip has it, if it can.
  // was: the number of that operation in the old strip
  const old = c.die ? c.die.match(ops) : null; if (old) for (const [o, q] of old) { o.was = q.id; o.min = Math.max(o.min, q.st); }
  // every operation is placed after the ones it waits for, whatever order they were listed in
  const of = w => (w.feat ? w.name.charAt(0).toLowerCase() + w.name.slice(1) : `bend ${w.bend + 1}`), turn = o => (o.kind === 'late' ? 4 : o.kind === 'cutoff' || o.kind === 'blank' ? 5 : o.kind === 'form' || o.wait ? 3 : o.kind === 'shape' ? 2 : 0), seen = new Set();
  const visit = o => {
    if (seen.has(o.id)) return; seen.add(o.id); for (const id of o.after) visit(ops.find(x => x.id === id));
    if (o.kind === 'late') { const b = blocked(o); if (b) { o.drop = true; if (!second.some(x => x.hole === o.hole)) second.push({ hole: o.hole, name: o.name, why: `only ${f(Math.max(0, b.g))} mm of die steel would be left beside ${of(b.w)}, so drilled in a second operation` }); return; } }
    if (o.kind === 'cutoff' || o.kind === 'form') { const b = blocked(o); if (b) no(`the tab would be cut only ${f(Math.max(0, b.g))} mm from the pocket for ${of(b.w)}; the die needs ${f(soft)} mm`); }
    seat(o); if (o.kind === 'form') pockets(o); else if (o.kind === 'shape') hang(o);
  };
  for (const o of ops.slice().sort((a, b) => turn(a) - turn(b) || (old ? !old.has(a) - !old.has(b) : 0))) visit(o);
  const keep = ops.filter(o => !o.drop), N = Math.max(...keep.map(o => o.st)) + 1; for (const w of wins) if (w.st1 == null) w.st1 = N - 1;
  // the strip rises over everything that hangs down before it feeds; a high jump whips the strip and leaves no time for feeding
  const open = wins.filter(w => w.st0 <= w.st1), deep = Math.max(0, ...open.filter(w => !w.up).map(w => w.h)), high = Math.max(0, ...open.filter(w => w.up).map(w => w.h)), stand = Math.max(0, ...keep.map(o => standing(o, t))), lift = step(Math.max(3, deep + 2, stand + 2), 0.5);
  if (lift > liftMost(c)) no(`the strip would have to rise ${f(lift, 0)} mm in every stroke to clear ${stand > deep ? 'the tools that stand up from the die' : 'the flanges'}; ${f(liftMost(c), 0)} mm is the most${lim('lift').own ? ' in your shop' : ''}`); if (high > 70) no(`the flanges would stand ${f(high, 0)} mm above the strip, too high for a stripper plate`);
  const D = { kind: flat ? 'flat' : 'form', p, W, w, h, parts, tabs, carriers, pilots, ops: keep, stations: span(0, N - 1).map(s => ({ n: s + 1, ops: keep.filter(o => o.st === s && o.polys.length) })), rules, N, type: c.type, deg: c.deg, out: c.out, flat, log, wall, wins: open, second, carried: [...carried], loose, first: [...first], lift, soft, fine: R.fine, c1, brake: flat ? part.bends.filter(b => !b.lance).length : 0 };
  forces(D, env); label(D); return D;
}

// ---------- tools that bend a lanced tab, that stand up from the die, and that need a groove ----------
// the window a tab leaves: from the bend line to the far end of the slit, as wide as the slit; its punch fills it
function tabItem(part, q, x, ring, t, env) {
  const b = part.bends.find(k => k.id === x.bend), P = q.pt(b.p), u = q.vec(b.u), dir = q.vec(b.dir), R = stripRules(env.mat, t, 100), S = ring.map(z => dot([z[0] - P[0], z[1] - P[1]], u)), V = ring.map(z => dot([z[0] - P[0], z[1] - P[1]], dir)), s1 = Math.max(...S), v0 = Math.min(0, ...V), v1 = Math.max(b.len, ...V), gap = 1.05 * t;
  const wipe = b.ang >= 85, wp = s1 - b.R - gap; if (wipe && wp < Math.max(R.fine ? 0.8 : 1.5, t)) no(`the window of ${x.name.charAt(0).toLowerCase() + x.name.slice(1)} is only ${f(s1)} mm long, too short for a punch that folds it down`);
  const bd = Math.max(1.5, Math.min(Math.max(8, Math.min(14, 6 * t + 4)), b.back / 2)), sp = (v, s) => [P[0] + dir[0] * v + u[0] * s, P[1] + dir[1] * v + u[1] * s], foot = ccw([sp(v0, -bd), sp(v1, -bd), sp(v1, s1), sp(v0, s1)]), window = ccw([sp(v0, 0), sp(v1, 0), sp(v1, s1), sp(v0, s1)]);
  return { lance: x.name, bend: b.id, part: q.i, p: P, u, dir, len: b.len, BA: b.BA, ang: b.ang, from: 0, final: b.ang, R: b.R, K: b.K, up: b.hi, reach: b.reach, web: b.reach, depth: b.depth, mode: wipe ? 'wipe' : 'block', wp: wipe ? wp : Math.max(1, b.reach * Math.cos(b.ang * D2R)), bd, joined: false, out: s1, m0: -v0, m1: v1 - b.len, foot, window, F: Mt.bendForce(env.mat, t, b.len, b.R + 4 * t, 'wipe') * 1.3 / 1000 };
}
// smallest rectangle around an outline with one side along its longest slit
export function boxAlong(ring, open, ang) {
  const s = (open || []).slice().sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]))[0], a = s ? Math.atan2(s[1][1] - s[0][1], s[1][0] - s[0][0]) : ang || 0, ex = [Math.cos(a), Math.sin(a)], ey = [-ex[1], ex[0]], X = ring.map(z => dot(z, ex)), Y = ring.map(z => dot(z, ey)), at = (x, y) => [ex[0] * x + ey[0] * y, ex[1] * x + ey[1] * y], x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
  return [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)];
}
// nose radius of a wiping punch and how far it reaches past the sheet
export const wipeNose = (i, t) => { const wp = i.out - i.R - 1.05 * t, rn = Math.max(Math.min(1, 0.6 * wp), Math.min(10, 3 * t, 0.6 * wp)); return { wp, rn, deep: i.R + 2 * t + rn }; };
// round nose of the punch that opens a collar, or of a pilot: 1.1 × its radius
export const noseOf = d => 1.1 * d / 2;
// how high a tool stands above the die face when the die is open: everything that pushes upwards does
function standing(o, t) {
  const up = i => (i.up && i.mode === 'wipe' ? t + wipeNose(i, t).deep : 0); if (o.kind === 'form') return Math.max(0, ...o.items.map(up)); if (o.kind !== 'shape' || !o.hi) return 0;
  return o.sub === 'lance' ? up(o.tab) : o.sub === 'collar' ? t + o.x.over + 1 + noseOf(o.x.d) : o.sub === 'sink' ? o.x.depth + 1 : o.tall;
}
// a feature on a flange that stands towards the block behind the bend, or that the wiping punch meets, gets a groove in that tool
function grooves(part, i, shapes, t) {
  const b = part.bends.find(k => k.id === i.bend); if (!b) return;
  for (const o of shapes) {
    if (o.part !== i.part || o.x.face !== b.far || !(o.tall > 0.05) || o.sub === 'lance' && o.x.bend === i.bend) continue; const v = o.ring.map(z => dot([z[0] - i.p[0], z[1] - i.p[1]], i.dir)), s = o.ring.map(z => dot([z[0] - i.p[0], z[1] - i.p[1]], i.u)), g = { v0: Math.min(...v) - 0.5, v1: Math.max(...v) + 0.5, tall: o.tall + 0.5, name: o.name }, inward = o.hi === i.up, nm = o.name.charAt(0).toLowerCase() + o.name.slice(1);
    if (!inward && Math.min(...s) > i.out + 0.5) continue; if (i.mode === 'close' || i.mode === 'joggle' || i.mode === 'twin') no(`${nm} sits on the flange of bend ${i.bend + 1} and is in the way of the tool that closes it`);
    if (inward) { if (i.bd + i.R - g.tall < 2.5) no(`${nm} stands towards the bending block of bend ${i.bend + 1}, and the block is too thin for a groove around it`); (i.inner = i.inner || []).push(g); }
    else { if (i.out - i.R - 1.05 * t - g.tall < 2.5) no(`${nm} stands towards the punch of bend ${i.bend + 1}, and the punch is too thin for a groove around it`); (i.outer = i.outer || []).push(g); }
  }
}

const SHAPES = { collar: ['Pull up the collar', 'collars'], emboss: ['Press the emboss', 'embosses'], rib: ['Press the rib', 'ribs'], half: ['Half shear the pin', 'pins'], louvre: ['Cut and form the louvre', 'louvres'], bridge: ['Cut and form the bridge', 'bridges'], lance: ['Cut and fold the tab', 'tabs'], sink: ['Coin the countersink', 'countersinks'] };
const shapeNames = L => { const m = new Map(); for (const o of L) m.set(o.sub, (m.get(o.sub) || 0) + 1); return [...m].map(([k, n]) => (n > 1 ? SHAPES[k][0].replace(/the \w+$/, `${n} ${SHAPES[k][1]}`) : SHAPES[k][0])).join(' + '); };
// where the outline touches its highest (or lowest) level: the middle of every separate run
export function crests(P, top) {
  const bb = G.bbox(P), y = top ? bb.y1 : bb.y0, on = q => Math.abs(q[1] - y) < 0.05, L = []; P.forEach((a, i) => { const b = P[(i + 1) % P.length]; if (on(a)) L.push(on(b) ? [Math.min(a[0], b[0]), Math.max(a[0], b[0])] : [a[0], a[0]]); });
  const runs = []; for (const r of L.sort((a, b) => a[0] - b[0])) { const z = runs[runs.length - 1]; if (z && r[0] <= z[1] + 1e-6) z[1] = Math.max(z[1], r[1]); else runs.push(r.slice()); }
  return runs.map(r => ({ x: (r[0] + r[1]) / 2, y, top }));
}

// ---------- scrap between the parts, split into punches that stay sturdy ----------
function scrap({ p, W, parts, tabs, carriers, R, heel, over }) {
  const shifts = span(-3, 3), solid = []; for (const s of shifts) for (const q of parts) solid.push([move(q.poly, s * p)]);
  const x0 = -2.2 * p, x1 = 3.2 * p; for (const [a, b] of carriers) solid.push([rect(x0 - 1, a, x1 + 1, b)]);
  for (const T of tabs) for (const s of shifts) solid.push([T.link ? rect((s - 0.5) * p + 1, T.y0, (s + 1.5) * p - 1, T.y1) : rect(T.x0 + s * p, Math.min(T.ya, T.yb), T.x1 + s * p, Math.max(T.ya, T.yb))]);
  // a strip edge without a carrier is trimmed past the edge; the trim is parted where the outline touches it: once on
  // every ear, because a line that ends in the gap between two ears separates nothing
  const free = [], kn = 1e-3, loEdge = !carriers.some(b => b[0] <= 1e-6), hiEdge = !carriers.some(b => b[1] >= W - 1e-6);
  const parting = (P, top) => { for (const k of crests(P, top)) { free.push(k); for (const s of shifts) solid.push([top ? rect(k.x + s * p - kn, k.y - 0.06, k.x + s * p + kn, W + heel + 1) : rect(k.x + s * p - kn, -heel - 1, k.x + s * p + kn, k.y + 0.06)]); } };
  if (hiEdge) parting(parts.reduce((a, b) => (b.bb.y1 > a.bb.y1 ? b : a)).poly, true);
  if (loEdge) parting(parts.reduce((a, b) => (b.bb.y0 < a.bb.y0 ? b : a)).poly, false);
  const win = [[rect(x0, loEdge ? -heel : 0, x1, hiEdge ? W + heel : W)]], comps = difference(win, solid).map(g => g[0]).filter(P => Math.abs(G.area(P)) > 0.5);
  const whole = comps.filter(P => { const b = G.bbox(P); return b.x0 > x0 + 0.01 && b.x1 < x1 - 0.01; }), pieces = [];
  // one copy of every piece, around the line between two parts
  for (const P of whole) { const m = G.centroid(P)[0]; if (m >= 0.5 * p - 1e-6 && m < 1.5 * p - 1e-6) pieces.push(move(P, -p)); }
  const out = [];
  for (const P of pieces) for (const z of split(P, R.slot.v, over)) {
    let q = z.poly; for (const e of free) for (const s of [-1, 0, 1, 2]) { const xk = e.x + s * p, b = G.bbox(q); if (Math.abs(b.x0 - xk - kn) > 0.01) continue; const yy = q.filter(v => Math.abs(v[0] - b.x0) < 0.01).map(v => v[1]), a0 = Math.min(...yy), a1 = Math.max(...yy); if (a1 - a0 > 0.5) { const u = union([[q], [rect(b.x0 - over, e.top ? a0 + 0.02 : a0, b.x0 + 0.01, e.top ? a1 : a1 - 0.02)]]); if (u.length === 1) q = u[0][0]; } }
    q = clean(q); out.push({ polys: [q], name: z.name, thin: thinnest(q), slot: z.slot });
  }
  // next to the carrier last, so the strip stays stiff as long as possible
  const mid = carriers.length ? carriers.map(b => (b[0] + b[1]) / 2) : [W / 2], near = o => { const y = G.centroid(o.polys[0])[1]; return Math.min(...mid.map(m => Math.abs(m - y))); };
  return out.sort((a, b) => (b.slot ? 1 : 0) - (a.slot ? 1 : 0) || near(b) - near(a));
}
const clean = P => { const S = G.simplify(P, 2e-3), out = []; for (let i = 0; i < S.length; i++) { const a = S[(i - 1 + S.length) % S.length], b = S[i], d = S[(i + 1) % S.length], L = Math.hypot(d[0] - a[0], d[1] - a[1]); if (L < 1e-9 || Math.abs((d[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (d[1] - a[1])) / L > 1e-6) out.push(b); } return out; };
const crossings = (P, y) => { const xs = []; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if ((a[1] > y) !== (b[1] > y)) xs.push(a[0] + (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); } return xs.sort((a, b) => a - b); };
const widthAt = (P, y) => { const xs = crossings(P, y); let w = 0; for (let k = 0; k + 1 < xs.length; k += 2) w += xs[k + 1] - xs[k]; return w; };
// a long narrow slot between two wide areas becomes a punch of its own
function split(P, slot, over) {
  const b = G.bbox(P), N = 240, dy = b.h / N, w = Array.from({ length: N }, (_, i) => widthAt(P, b.y0 + (i + 0.5) * dy)), core = w.slice(Math.round(N * 0.1), Math.round(N * 0.9)), wmin = Math.max(0.2, Math.min(...core)), lim = Math.max(1.8 * wmin, wmin + 1); let run = null, cur = null;
  w.forEach((v, i) => { if (v <= lim) { if (cur == null) cur = i; if (!run || i - cur > run[1] - run[0]) run = [cur, i]; } else cur = null; }); if (!run) return [{ poly: P, name: 'Notch' }];
  // the ends of the slot sit exactly on the corners where the outline widens
  const lev = [...new Set(P.map(q => q[1]))], snap = (y, s) => lev.filter(v => Math.abs(v - y) < 1.6 * dy && widthAt(P, v + s * 1e-3) <= lim && widthAt(P, v - s * 1e-3) > lim).sort((a, c) => Math.abs(a - y) - Math.abs(c - y))[0] ?? y;
  const lower = run[0] > 1, upper = run[1] < N - 2, lo = lower ? snap(b.y0 + run[0] * dy, 1) : b.y0 - 1, hi = upper ? snap(b.y0 + (run[1] + 1) * dy, -1) : b.y1 + 1, L = Math.min(hi, b.y1) - Math.max(lo, b.y0), wide = Math.max(...w);
  if (L < 3 * wmin || wide < 3 * wmin || L > 0.97 * b.h) return [{ poly: P, name: L > 0.97 * b.h ? 'Slot between parts' : 'Notch', slot: L > 0.97 * b.h }];
  const band = intersection([[P]], [[rect(b.x0 - 1, lo, b.x1 + 1, hi)]]).map(g => g[0]).sort((a, c) => G.bbox(c).h - G.bbox(a).h); if (!band.length) return [{ poly: P, name: 'Notch' }];
  const reach = (q, y, up) => { const xs = crossings(q, y + (up ? -0.02 : 0.02)); if (xs.length < 2) return q; const u = union([[q], [rect(xs[0], up ? y - 0.02 : y - over, xs[xs.length - 1], up ? y + over : y + 0.02)]]); return u.length === 1 ? u[0][0] : q; };
  const core0 = band[0]; let q = core0; if (lower) q = reach(q, lo, false); if (upper) q = reach(q, hi, true); const out = [{ poly: q, name: 'Slot between parts', slot: true }];
  for (const g of difference([[P]], [[core0]])) if (Math.abs(G.area(g[0])) > Math.max(1, 0.1 * slot * slot)) out.push({ poly: g[0], name: G.centroid(g[0])[1] < (lo + hi) / 2 ? 'Lower notch' : 'Upper notch' });
  return out;
}
// smallest wall-to-wall width of a punch, measured straight across
export function thinnest(P) {
  let m = Infinity; const st = Math.max(0.4, G.perimeter(P) / 300);
  for (const s of G.resample(P, st)) { const n = [-s.t[1], s.t[0]], d = G.rayHit([s.p[0] + n[0] * 1e-5, s.p[1] + n[1] * 1e-5], n, P); if (d >= m || d <= 0.05) continue; const q = [s.p[0] + n[0] * d, s.p[1] + n[1] * d]; let k = 0, bd = 1e9; for (let i = 0; i < P.length; i++) { const e = G.segDist(q, P[i], P[(i + 1) % P.length]); if (e < bd) { bd = e; k = i; } } const a = P[k], b = P[(k + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; if (((b[0] - a[0]) * s.t[0] + (b[1] - a[1]) * s.t[1]) / l < -0.6) m = d; }
  return m;
}
// the tab or link that is cut away at the end
function slug(T, parts, p, over) {
  const P = parts[T.part].poly, bb = parts[0].bb, box = T.link ? rect(bb.x1 - p - 0.45 * bb.w, T.y0 - over, bb.x0 + 0.45 * bb.w, T.y1 + over) : rect(T.x0 - over, Math.min(T.ya, T.yb), T.x1 + over, Math.max(T.ya, T.yb)), cut = T.link ? [[P], [move(P, -p)]] : [[P]];
  return difference([[box]], cut).map(g => clean(g[0])).filter(q => Math.abs(G.area(q)) > 0.5).sort((a, b) => Math.abs(G.area(b)) - Math.abs(G.area(a))).slice(0, 1);
}

// ---------- drawn cup, carried by links that are left between hourglass slots ----------
// mid-surface area of a flanged cup without its flange ring, and the start of that ring
const cupArea = (d, H, rp, rd, t) => { const r = d / 2, a = rp + t / 2, b = rd + t / 2; return { A: Math.PI * (r - a) ** 2 + TAU * ((r - a) * a * Math.PI / 2 + a * a) + TAU * r * (H - a - b) + TAU * ((r + b) * b * Math.PI / 2 - b * b), r0: r + b }; };
export function cupStages(dr, mat, t) {
  const rp = dr.punchR ?? 4 * t, rd = dr.dieR ?? 5 * t, A0 = Math.PI / 4 * dr.Dblank ** 2, last = cupArea(dr.d, dr.H, rp, rd, t), Rf = Math.sqrt(Math.max(0, (A0 - last.A) / Math.PI + last.r0 ** 2)), n = dr.stages.length;
  const first = Math.min(10 * t, Math.max(rd, 0.8 * Math.sqrt((dr.Dblank - dr.stages[0].to) * t))), list = dr.stages.map((s, i) => { const R2 = Math.max(rd, first * 0.75 ** i), R1 = Math.max(rp, (n - i) * 2 * t + 2 * t); return { d: s.to, from: s.from, beta: s.beta, rd: Math.round(R2 * 2) / 2, rp: Math.round(Math.min(R1, s.to / 2 - 1) * 2) / 2 }; });
  // the flange stays as wide as the first draw leaves it, so the height of every stage follows from equal area
  // some flat flange must be left in every draw, because the links hold the cup by it
  for (const s of list) { const most = Rf - s.d / 2 - t / 2 - Math.max(0.5, 0.5 * t); if (s.rd > most) { s.rd = Math.floor(most * 10) / 10; s.tight = true; } }
  for (const s of list) { const base = cupArea(s.d, 0, s.rp, s.rd, t); s.H = (A0 - Math.PI * (Rf * Rf - base.r0 ** 2) - base.A) / (Math.PI * s.d); s.r0 = base.r0; } const strike = rp < 4 * t || rd < 5 * t || list[n - 1].rd > rd + 0.1 || list[n - 1].rp > rp + 0.1;
  return { Rf, list, strike, final: { d: dr.d, rp, rd, H: dr.H, r0: last.r0 } };
}
// widths of a strip that carries cups: straight edges, a slot beside each, a strap, a gap, the blank
// joint: what is left between two slots; the pilot sits there, and the joint of two pads of the die passes beside it
export function cupStrip(db, R, rows) {
  const gs = R.slot.v, car = R.carrier.v, bar = R.tab.v, link = Math.max(10, 0.2 * db), joint = Math.max(2 * bar, R.pilot.v + 16), p = step(db + gs, 0.1), y0 = car + 2 * gs + bar + db / 2, dy = db + 2 * (2 * gs + bar) + car, W = step(2 * y0 + (rows - 1) * dy, 0.1);
  return { gs, car, bar, link, joint, p, W, y0, dy, rails: Array.from({ length: rows + 1 }, (_, i) => (i === rows ? [W - car, W] : [i * dy, i * dy + car])) };
}
// slot between two blanks: follows both blanks, ends in round tips of its own width and leaves the links between the tips
function hourglass(p, r, gs, link) {
  const m = r + gs / 2, sn = (link / 2 + gs / 2) / m, fi = Math.asin(sn), y1 = (r + gs) * Math.cos(fi), P = [], arc = (cx, cy, R, a, b, n) => { for (let i = 0; i <= n; i++) { const g = a + (b - a) * i / n; P.push([cx + R * Math.cos(g), cy + R * Math.sin(g)]); } };
  // counter-clockwise from the lower left tip: along the bottom, up the right-hand blank, along the top, down the left-hand blank
  const q = Math.PI / 2, tip = (sx, sy) => [sx * (p / 2 - m * sn), sy * m * Math.cos(fi)], [xr, yr] = tip(1, 1);
  arc(xr, -yr, gs / 2, -q - fi, q - fi, 12); arc(p / 2, 0, r, 3 * q - fi, q + fi, 90); arc(xr, yr, gs / 2, -q + fi, q + fi, 12);
  arc(-xr, yr, gs / 2, q - fi, 3 * q - fi, 12); arc(-p / 2, 0, r, q - fi, -q + fi, 90); arc(-xr, -yr, gs / 2, q + fi, 3 * q + fi, 12); return { P, y1 };
}
function cupDesign(c, env) {
  const { cup: dr, mat, t } = env, R = stripRules(mat, t, dr.Dblank), S = cupStages(dr, mat, t), db = dr.Dblank, r = db / 2, rows = c.type === 'cup2' ? 2 : 1, Z = cupStrip(db, R, rows), { gs, car, bar, link, joint, p, W } = Z, HG = hourglass(p, r, gs, link), rules = { ...R }, wall = R.wall.v;
  const thin = S.list.find(s => s.rd < 2 * t); if (thin) no(`the flange is too narrow: after the first draw only ${f(Math.max(0, S.Rf - thin.d / 2), 1)} mm would be left outside the cup, too little for a die radius and for the links that carry it`);
  const tall = Math.max(dr.H, ...S.list.map(s => s.H)); if (tall + 2 > LIFT.most) no(`the cup is ${f(tall, 0)} mm deep, so the strip would have to jump ${f(tall + 2, 0)} mm in every stroke; more than ${LIFT.most} mm ${lim('lift').own ? 'is not fed in your shop' : 'cannot be fed'}`);
  // the straps between the straight edges and the links are pulled into a slant while the blank shrinks
  const shift = r - S.Rf, arm = (p - joint - link) / 2, ext = Math.hypot(1, shift / arm) - 1, most = 0.5 * mat.A; if (ext > most) no(`the links would have to stretch by ${f(ext * 100, 0)} % while the blank shrinks, more than half of what this metal can take (${f(most * 100, 0)} %)`);
  for (const k of ['trim', 'tab', 'bend', 'over', 'heel']) delete rules[k];
  rules.link = say('link', 'Link that holds the blank', link, 'mm', 'the larger of 0.2 × blank diameter and 10 mm', `0.2·${f(db)} = ${f(0.2 * db)} mm`, 'The blank stays on the strip by two links while its edge flows inwards. A wider link would hold the metal back and tear the cup.', ['own']);
  rules.strap = say('strap', 'Strap beside the edge', bar, 'mm wide', 'as the narrowest tab: the larger of 4t and 5 mm', `${f(arm)} mm long on each side; it is pulled in by ${f(shift)} mm and stretches √(1 + (${f(shift)}/${f(arm)})²) − 1 = ${f(ext * 100)} %`, 'A slot between the strap and the edge of the strip lets the strap give way, so the edge stays straight and the pitch stays true. It may stretch by half of what the metal can take.', ['own']);
  const parts = span(0, rows - 1).map(i => { const o = [p / 2, Z.y0 + i * Z.dy], poly = disc(o, r, 120); return { i, c: o, poly, bb: G.bbox(poly), pt: z => [z[0] + o[0], z[1] + o[1]], vec: v => v, holes: [] }; }), ops = []; let id = 0; const op = (kind, o) => { const q = { id: id++, kind, polys: [], ...o }; ops.push(q); return q; };
  const pilots = Z.rails.map(([a, b]) => ({ c: [0, (a + b) / 2], d: R.pilot.v })); op('pilot', { name: 'Pilot holes', st: 0, polys: pilots.map(q => disc(q.c, q.d / 2)), rounds: pilots });
  // each slot goes into the first station where enough die steel is left beside the cuts already there
  const early = (polys, o) => { let st = 0, hit = null; for (; st < 6; st++) { const q = ops.filter(z => z.st === st || z.st === st - 1 || z.st === st + 1).map(z => ({ q: z, g: Math.min(gapOf(polys, z.polys, 0) + (z.st === st ? 0 : 1e6), gapOf(polys, z.polys, (z.st - st) * p), gapOf(polys, z.polys, (z.st - st + 1) * p), gapOf(polys, z.polys, (z.st - st - 1) * p)) })).filter(z => z.g < wall - 0.05)[0]; if (!q) break; hit = hit || q; } return op('notch', { ...o, st, moved: st, hit, polys }); };
  for (const q of parts) { const hg = move(HG.P, 0, q.c[1]); early([hg], { name: 'Hourglass slot', slot: true, thin: thinnest(hg) }); }
  const long = p - joint, slot = y => { const P = []; for (const [cx, a] of [[p / 2 + (long - gs) / 2, -1], [p / 2 - (long - gs) / 2, 1]]) for (let i = 0; i <= 12; i++) { const g = a * Math.PI / 2 + Math.PI * i / 12; P.push([cx + gs / 2 * Math.cos(g), y + gs / 2 * Math.sin(g)]); } return P; };
  for (const q of parts) early([-1, 1].map(s => slot(q.c[1] + s * (r + gs + bar + gs / 2))), { name: 'Slots beside the edges', strap: true, thin: gs });
  let st = Math.max(...ops.map(o => o.st)) + 1; const tool = (s, o) => { const ring = Math.max(12, 0.25 * s.d); return op('draw', { ...o, stage: s, st: st++, polys: parts.map(q => disc(q.c, s.d / 2 + s.rd + t + ring)) }); };
  S.list.forEach((s, i) => tool(s, { name: i ? `Redraw ${i}` : 'First draw', i })); if (S.strike) tool(S.final, { name: 'Restrike radii and flange', strike: true });
  // flange and bottom holes, then the flange outline; the holes sit where the model has them
  const second = [], hp = []; for (const q of parts) dr.holes.forEach((h, k) => { if (h.loc === 'wall') { if (!q.i) second.push({ hole: h.id, name: `Hole ${k + 1}`, why: 'in the wall of the cup, so a side cam is needed' }); return; } const g = h.phi ?? k * TAU / dr.holes.length, a = c.die && c.die.spin ? c.die.spin.m * (g - c.die.spin.s) : g, o = [q.c[0] + h.rho * Math.cos(a), q.c[1] + h.rho * Math.sin(a)]; q.holes.push({ id: h.id, poly: disc(o, h.d / 2), round: { c: o, d: h.d }, loc: h.loc }); hp.push({ hole: h.id, part: q.i, polys: [disc(o, h.d / 2)], rounds: [{ c: o, d: h.d }], loc: h.loc }); });
  const Df = dr.flangeD || 2 * S.Rf - 4 * t; hp.forEach((o, i) => op('pierce', { name: `Hole ${(i % Math.max(1, dr.holes.length)) + 1}`, st, ...o })); if (hp.length) st++;
  for (const q of parts) op('blank', { name: rows > 1 ? `Trim and release cup ${q.i + 1}` : 'Trim the flange and release', part: q.i, st, polys: [disc(q.c, Df / 2, 96)], round: { c: q.c, d: Df } });
  const N = st + 1, D = { kind: 'cup', p, W, w: db, h: rows * db, parts, tabs: [], carriers: [], pilots, ops, stations: span(0, N - 1).map(s => ({ n: s + 1, ops: ops.filter(o => o.st === s) })), rules, N, type: c.type, deg: 0, out: rows, flat: false, log: [], wall, wins: [], second, carried: [], brake: 0, cup: { ...S, db, link, gs, bar, joint, rails: Z.rails, car, shift, arm, ext, most, first: ops.find(o => o.kind === 'draw').st, Df, dr } };
  forces(D, env); label(D); return D;
}

// ---------- the strip as metal ----------
// outline of the strip after the stroke: [[outer, ...holes]] plus the finished parts of the last station
// low: with the holes in the bottoms of cups, which lie below the strip
export function stripShape(D, low = true, lead = 0.6) {
  const { p, N, W, cup: C } = D, x0 = -lead * p, x1 = (N + (D.carriers.length || D.flat || C ? 0.35 : 0)) * p, cut = [], holes = []; const size = P => { const b = G.bbox(P); return [b.x0, b.y0, b.w, b.h]; };
  for (const o of D.ops) for (const P of cutsOf(o)) for (let k = o.st; k <= N; k++) {
    if (!C) cut.push([move(P, k * p)]); else if (o.kind === 'notch') { if (k <= C.first) cut.push([move(P, k * p)]); } else if (low || o.loc !== 'bottom') holes.push([move(P, k * p)]);
  }
  let all; if (!C) all = difference([[rect(x0, 0, x1, W)]], cut); else all = difference(union([...difference([[rect(x0, 0, C.first * p, W)]], cut), ...cupMetal(D, x1)]), holes);
  all = all.filter(g => Math.abs(G.area(g[0])) > 0.5); const ends = C ? [] : D.parts.map(q => size(move(q.poly, (N - 1) * p))), isPart = g => { const z = size(g[0]); return ends.some(e => e.every((v, i) => Math.abs(v - z[i]) < 0.2)); };
  const parts = all.filter(isPart), strip = all.filter(g => !parts.includes(g) && G.bbox(g[0]).x0 < x0 + 0.01); return { strip, parts, x0, x1, rest: all.filter(g => !parts.includes(g) && !strip.includes(g)) };
}
// once a cup is drawn the blank is smaller: the edges of the strip stay where they are, and the straps slant inwards
function cupMetal(D, x1) {
  const { p, N, cup: C } = D, r = C.db / 2, x0 = C.first * p - 0.01, xe = (p - C.joint) / 2, out = C.rails.map(([a, b]) => [[rect(x0, a, x1, b)]]).map(g => g[0]), box = (a, b, c, d) => out.push([rect(Math.min(a, c), Math.min(b, d), Math.max(a, c), Math.max(b, d))]);
  for (const q of D.parts) for (const s of [-1, 1]) {
    const Y = v => q.c[1] + s * v, in0 = r + C.gs, in1 = in0 + C.bar, e = C.shift; for (let k = C.first; k <= N; k++) box(Math.max(x0, k * p - C.joint / 2), Y(in0), Math.min(x1, k * p + C.joint / 2), Y(in1 + C.gs + 0.5));
    for (let k = C.first; k < N; k++) { const x = q.c[0] + k * p; box(x - C.link / 2, Y(0.9 * C.Rf), x + C.link / 2, Y(in1 - e)); for (const m of [-1, 1]) out.push([ccw([[x + m * (C.link / 2 - 0.05), Y(in0 - e)], [x + m * (xe + 0.05), Y(in0)], [x + m * (xe + 0.05), Y(in1)], [x + m * (C.link / 2 - 0.05), Y(in1 - e)]])]); }
  }
  for (let k = C.first; k < N; k++) for (const q of D.parts) out.push([disc([q.c[0] + k * p, q.c[1]], C.Rf, 96)]);
  return out;
}
// bends of the strip that are made at station k (0-based) once the press is closed
export function bendsAt(D, k) {
  const A = new Map(); for (const o of D.ops) if (o.st <= k && o.items) for (const i of o.items) { const id = i.part + '|' + i.bend, q = A.get(id); if (!q || i.ang >= q.ang) A.set(id, i); } return [...A.values()];
}

// ---------- forces, press and centre of load ----------
function forces(D, env) {
  const { mat, t } = env, F = { cut: 0, form: 0, hold: 0 }; let mx = 0, my = 0, tot = 0; const { p } = D, prior = D.ops.flatMap(o => cutsOf(o).map(P => ({ st: o.st, P, b: G.bbox(P) })));
  // is the metal at q (frame of station st) already gone before this stroke?
  const gone = (q, st) => { for (const c of prior) for (const n of [-2, -1, 0, 1, 2]) { if (st + n <= c.st) continue; const x = q[0] - n * p; if (x < c.b.x0 || x > c.b.x1 || q[1] < c.b.y0 || q[1] > c.b.y1) continue; if (G.inside([x, q[1]], c.P)) return true; } return q[1] < 0 || q[1] > D.W; };
  for (const o of D.ops) {
    let L = 0, cx = 0, cy = 0; const own = ['pierce', 'pilot', 'blank', 'late'].includes(o.kind);
    for (const P of cutsOf(o)) { const s = G.area(P) > 0 ? 1 : -1, n = P.length; for (const e of G.resample(P, 1)) { const a = P[e.seg], b = P[(e.seg + 1) % n], sl = Math.hypot(b[0] - a[0], b[1] - a[1]), dl = sl / Math.max(1, Math.ceil(sl)), nx = -e.t[1] * s * 0.03, ny = e.t[0] * s * 0.03; if (!own && (gone([e.p[0] + nx, e.p[1] + ny], o.st) || gone([e.p[0] - nx, e.p[1] - ny], o.st))) continue; L += dl; cx += e.p[0] * dl; cy += e.p[1] * dl; } }
    o.L = L; o.Fcut = cutKN(mat, t, L); o.Fform = 0; const m = [0, 0];
    if (L) { m[0] += cx / L * o.Fcut; m[1] += cy / L * o.Fcut; }
    if (o.items) for (const b of o.items) { b.F = (o.flatten ? Mt.hemForce(mat, t, b.len, b.R) : Mt.bendForce(mat, t, b.len, b.R + 4 * t, 'wipe') * (o.restrike ? 2 : 1.3)) / 1000; o.Fform += b.F; m[0] += (b.p[0] + b.dir[0] * b.len / 2) * b.F; m[1] += (b.p[1] + b.dir[1] * b.len / 2) * b.F; }
    if (o.kind === 'shape') { const q = shapeForce(o.x, mat, t); o.L = q.L; o.Fcut = q.cut; o.Fform = q.form; o.how = q.how; m[0] = o.c[0] * (q.cut + q.form); m[1] = o.c[1] * (q.cut + q.form); }
    if (o.kind === 'draw') { const s = o.stage, n = D.parts.length, dr = D.cup.dr, one = o.strike ? 0.6 * Math.PI * s.d * t * mat.Rm / 1000 : Math.PI * s.d * t * mat.Rm * Math.max(0.3, s.beta - 0.7) / 1000; o.Fpunch = one; o.hold = o.strike ? 0 : dr.BHF * (o.i ? 0.5 : 1) / 1000; o.Fform = one * n; F.hold += o.hold * n; for (const q of D.parts) { m[0] += q.c[0] * one; m[1] += q.c[1] * one; } }
    o.F = o.Fcut + o.Fform; o.at = o.F ? [m[0] / o.F, m[1] / o.F] : null; if (o.F) { mx += m[0] + o.F * o.st * p; my += m[1]; tot += o.F; } F.cut += o.Fcut; F.form += o.Fform;
  }
  const C = t < 2 ? 0.15 : t <= 3.5 ? 0.2 : 0.25, strip = F.cut * C; D.F = { ...F, strip, C, total: tot + strip + F.hold, x: tot ? mx / tot : D.N * p / 2, y: tot ? my / tot : D.W / 2 };
  for (const s of D.stations) s.F = s.ops.reduce((a, o) => a + o.F, 0);
}

// what one formed feature takes, in kN; form: moving the metal, cut: shearing it free
export function shapeForce(x, mat, t) {
  const per = x.ring ? G.perimeter(x.ring) : Math.PI * x.D, k = v => v / 1000;
  if (x.kind === 'collar') return { L: 0, cut: 0, form: k(1.1 * Math.PI * t * mat.Rp * Math.max(0.5, x.d + t - x.pre)), how: 'F = 1.1·π·t·Rp·(dm − d0)' };
  if (x.kind === 'sink') return { L: 0, cut: 0, form: k(Math.PI / 4 * (x.D ** 2 - Math.min(x.pre || x.d, x.D - 0.5) ** 2) * 3 * mat.Rm), how: 'F = 3·Rm × coined area' };
  if (x.kind === 'half') return { L: per, cut: cutKN(mat, t, per), form: 0, how: 'the full cutting force of the outline: it peaks before the punch is half way through' };
  if (x.kind === 'louvre' || x.kind === 'bridge') return { L: x.slit, cut: cutKN(mat, t, x.slit), form: k(0.3 * per * t * mat.Rm), how: 'shearing the slit + 0.3·L·t·Rm for the shape' };
  if (x.kind === 'lance') return { L: x.slit, cut: cutKN(mat, t, x.slit), form: k(Mt.bendForce(mat, t, x.w, 5 * t, 'wipe') * 1.3), how: 'shearing three sides + the bend' };
  return { L: 0, cut: 0, form: k(0.7 * per * t * mat.Rm), how: 'F = 0.7·L·t·Rm' };
}

// ---------- words ----------
const SHAPE_WHY = { collar: 'The punch opens the small hole and pulls its rim up into a tube.', sink: 'The cone is pressed in before the hole gets its size, because the metal flows inwards.', emboss: 'Stretches the metal into the shape.', rib: 'Stretches the metal into the rib.', half: 'The punch stops half way through the sheet, so a pin stands out on the other side and stays joined.', louvre: 'One edge is cut while the rest is stretched, in the same hit.', bridge: 'Both edges are cut while the middle is stretched, in the same hit.', lance: 'The punch cuts three sides of the tab and folds it down in the same hit.' };
function label(D) {
  const w = D.wall, the = o => { const n = (o.name.charAt(0).toLowerCase() + o.name.slice(1)).replace('cut off', 'cut-off'); return /\d/.test(n) ? n.replace(/ (up|down)$/, '') : 'the ' + n; };
  for (const o of D.ops) {
    const h = o.hit, moved = h ? ` ${o.moved > 1 ? `${o.moved} stations` : 'One station'} later than it could be: ${h.g < 0.05 ? `there it would run into ${the(h.q)}, and the die needs ${f(w)} mm of steel between two openings.` : `next to ${the(h.q)} only ${f(h.g)} mm of die steel would be left, and ${f(w)} mm is the minimum.`}` : ''; let y = '';
    if (o.kind === 'pilot') y = 'First, because every later station is lined up on these holes.';
    else if (o.kind === 'pierce') y = 'pierce';
    else if (o.kind === 'late') y = 'Pierced after bending: it sits so close to a bend that bending would stretch it.';
    else if (o.kind === 'notch') y = o.strap ? 'Cuts a narrow strap free from each edge of the strip. When the blank shrinks, the straps give way and the edges stay straight.' : D.cup ? 'Frees the blank, so its edge can flow into the die. Two links keep it on the strip.' : o.slot ? 'Frees the parts from each other.' : 'Frees the edges, so the flanges can move.';
    else if (o.kind === 'draw') y = o.strike ? 'The draws leave the radii too large and the flange a little wavy. This hit brings both to size.' : o.i ? `The first draw cannot reach the final diameter, so the cup is drawn again by a ratio of ${f(o.stage.beta, 2)}.` : `Draws the blank by a ratio of ${f(o.stage.beta, 2)}, the most this metal takes in one draw with a margin.`;
    else if (o.kind === 'shape') y = SHAPE_WHY[o.sub] || 'Formed in a hit of its own.';
    else if (o.kind === 'form') y = o.joggle ? 'Both bends of the offset are pressed between two blocks in one hit, so the step gets the height of the blocks.' : o.restrike ? 'Hits the bends again to take out springback.' : o.flatten ? (o.gap ? 'Closes the hem down to its gap. Stop blocks end the stroke there.' : 'Presses the hem flat.') : o.close ? 'A wiping tool stops at 90°, so another hit closes the bend.' : o.bends.length > 1 && o.items.some(i => dot(i.u, o.items[0].u) < -0.7) ? 'Parallel bends on opposite sides are made together: the side forces cancel out.' : o.bends.length > 1 ? 'Bends in the same direction share one station.' : 'One bend line per station, so its angle can be tuned alone.';
    else if (o.kind === 'cutoff') y = o.bends.length ? 'The tab sits on a flange, so that flange is cut free and bent in one stroke at the very end.' : 'Last, because until here the strip carries the part.';
    else if (o.kind === 'blank') y = D.cup ? 'Last: the flange is cut to size and the cup drops through the die.' : 'Last: the finished blank drops through the die and the skeleton leaves as scrap.';
    o.why = y; o.late = moved.trim();
  }
  for (const s of D.stations) {
    const k = s.ops, any = x => k.filter(o => o.kind === x), pre = any('pierce').filter(o => o.pre), cutR = any('pierce').filter(o => o.relief), H = any('pierce').filter(o => !o.pre && !o.relief), nh = new Set(H.map(o => o.hole)).size, sh = any('shape'); for (const o of cutR) o.why = 'The reliefs come before the tab: without them the sheet tears at the ends of its bend.'; for (const o of pre) o.why = 'A smaller hole first: the metal around it is moved in the next hit.';
    if (!k.length) { s.op = 'idle'; s.name = 'Idle'; const nx = D.ops.filter(o => o.st > s.n - 1).sort((a, b) => a.st - b.st)[0]; s.why = `Left empty so the die keeps at least ${f(w)} mm of steel between ${nx ? the(nx) : 'the next tool'} and the cuts before it.`; continue; }
    const words = [], nt = any('notch'); if (any('pilot').length) words.push('pilots'); if (nh) words.push(nh === 1 ? '1 hole' : `${nh} holes`); if (cutR.length) words.push(cutR.length === 1 ? '1 relief' : `${cutR.length} reliefs`); if (pre.length) words.push(pre.length === 1 ? '1 pre-hole' : `${pre.length} pre-holes`);
    if (nh) {
      const many = nh > 1, them = many ? 'them' : 'it', own = s.n === 1 && any('pilot').length, use = new Set(H.filter(o => D.pilots.some(x => x.hole === o.hole)).map(o => o.hole)).size;
      const y = D.cup ? `After drawing: ${many ? 'holes' : 'a hole'} made in the flat blank would be stretched out of round.` : `${D.flat ? `Pierced while the strip still holds the part firmly` : `Pierced in flat metal, before any bend can pull ${them} out of shape`}${own ? ', together with the pilots' : ''}.${use ? ` The pilots use ${use === nh ? (many ? 'these holes' : 'this hole') : use > 1 ? `${use} of them` : 'one of them'}, so ${many ? 'they come' : 'it comes'} first.` : ''}`;
      // an opening that waited for a formed shape says so
      for (const o of H) { const x = D.ops.find(q => q.kind === 'shape' && o.after.includes(q.id)); o.why = !x ? y : x.sub === 'sink' ? 'Cut to size after the countersink, because pressing the cone pushes metal into the hole.' : o.inside ? `Cut on the floor of ${the(x)}, because pressing it would pull a finished opening out of shape.` : `Pierced after ${the(x)}, because pressing it would pull an opening beside it out of shape.`; }
    }
    s.op = any('cutoff').length ? 'cut' : any('blank').length ? 'blank' : any('draw').length ? (any('draw')[0].strike ? 'restrike' : 'draw') : any('form').length ? (any('form')[0].restrike ? 'restrike' : 'form') : any('late').length ? 'late' : sh.length ? 'shape' : nt.length ? 'trim' : 'pierce';
    s.name = any('cutoff')[0]?.name || any('blank').map(o => o.name).join(', ') || any('draw')[0]?.name || any('form').map(o => o.name).join(', ') || (any('late').length ? 'Pierce after bending' : sh.length ? [shapeNames(sh), ...new Set(nt.map(o => o.name))].join(' + ') + (words.length ? ` + ${words.join(' + ')}` : '') : nt.length ? [...new Set(nt.map(o => o.name))].join(' + ') + (words.length ? ` + ${words.join(' + ')}` : '') : `Pierce ${words.join(' + ')}`);
    // every reason is said once, then why the station is not earlier
    const says = [...new Set(k.map(o => o.why))]; s.why = says.filter(a => !says.some(b => b !== a && b.startsWith(a))).slice(0, 2).join(' '); const l = k.filter(o => o.late).sort((a, b) => b.moved - a.moved)[0]; if (l) s.why += ' ' + l.late;
  }
}
