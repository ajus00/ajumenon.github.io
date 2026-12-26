// What a flat pattern alone does not show: extruded collars, embosses, louvres, bridges, lanced tabs and drawn
// shapes, and the walls of every opening (round, slot, window, countersink, sharp corner). The recogniser in
// sheet.js hands over the faces of one side of the sheet; what is found here never enters the unfolding.
import { V } from './step.js';
import { G } from './geom2d.js';
import { isRound } from './raised.js';

const D2R = Math.PI / 180;
const other = (e, f) => e.faces.map(x => x.f).find(i => i !== f);
const mid = e => e.pts[Math.floor(e.pts.length / 2)];
const zOn = (ax, p) => V.dot(V.sub(p, ax.o), ax.d);
export const sameAxis = (a, b, tol = 1e-3) => { if (Math.abs(Math.abs(V.dot(a.d, b.d)) - 1) > 1e-5) return false; const q = V.sub(b.o, a.o); return V.len(V.sub(q, V.mul(a.d, V.dot(q, a.d)))) < tol; };
// an edge that runs along the axis of a cylinder: the start or the end of a bend, never its side
export const axial = (f, e) => { const d = V.sub(e.pts[e.pts.length - 1], e.pts[0]); return V.len(d) > 1e-6 && Math.abs(V.dot(V.norm(d), f.axis.d)) > 0.999; };

// ---------- bends ----------
// Cylinder pieces on one axis are one bend when they join the same two flat faces (a hole or a relief may split
// them). Two tabs on one line are two bends. A bend ends at a cut edge; a cylinder whose side runs on into a
// torus or a sphere is part of a drawn or formed shape.
export function groupBends(cyls, faces, adj) {
  const flats = f => new Set((adj.get(f.idx) || []).map(x => x.to).filter(i => faces[i].kind === 'plane')), out = [];
  for (const f of cyls) {
    const nb = flats(f), touch = h => (adj.get(f.idx) || []).some(x => x.to === h.idx), hit = out.filter(g => Math.abs(g.f[0].r - f.r) < 1e-3 && sameAxis(g.f[0].axis, f.axis) && (g.f.some(touch) || [...nb].filter(i => g.nb.has(i)).length > 1));
    const g = hit[0] || { f: [], nb: new Set() }; if (!hit.length) out.push(g); g.f.push(f); nb.forEach(i => g.nb.add(i));
    for (const h of hit.slice(1)) { g.f.push(...h.f); h.nb.forEach(i => g.nb.add(i)); out.splice(out.indexOf(h), 1); }
  }
  for (const g of out) {
    const ax = g.f[0].axis, own = new Set(g.f.map(f => f.idx)), z = [Infinity, -Infinity]; for (const f of g.f) for (const p of f.pts) { const v = zOn(ax, p); z[0] = Math.min(z[0], v); z[1] = Math.max(z[1], v); }
    g.z = z; g.formed = g.f.some(f => f.loops.some(L => L.edges.some(({ e }) => { if (axial(f, e)) return false; const v = zOn(ax, mid(e)); if (Math.min(Math.abs(v - z[0]), Math.abs(v - z[1])) > 0.05) return false; const o = other(e, f.idx); return o != null && !own.has(o) && faces[o].skin && !['plane', 'cyl'].includes(faces[o].kind); })));
  }
  return out;
}

// ---------- the flat part of the sheet and the islands in it ----------
export function readFeatures({ faces, t, A, adj, bendOfFace, base, halves = [] }) {
  const sideA = faces.filter(f => f.skin && f.side === A), dev = new Set([base.idx]), q = [base.idx], sharp = [];
  while (q.length) {
    const i = q.shift(), f = faces[i];
    for (const { to, e } of adj.get(i) || []) {
      const g = faces[to]; if (f.kind === 'plane' && g.kind === 'plane' && Math.abs(V.dot(f.n, g.n) - 1) > 1e-6) { if (!g.shear && !f.shear && !sharp.some(s => s.e === e)) sharp.push({ e, a: i, b: to, angle: Math.acos(Math.max(-1, Math.min(1, V.dot(f.n, g.n)))) / D2R, inside: inward(f, g, e) }); continue; }
      if (dev.has(to)) continue; if (g.kind === 'plane' ? f.kind === 'plane' || bendOfFace.has(i) : g.kind === 'cyl' && !g.full && bendOfFace.has(to)) { dev.add(to); q.push(to); }
    }
  }
  const rest = sideA.filter(f => !dev.has(f.idx)), seen = new Set(), islands = [], areaA = sideA.reduce((s, f) => s + (f.area || 0), 0);
  for (const f of rest) {
    if (seen.has(f.idx)) continue; seen.add(f.idx); const C = [f], st = [f.idx]; while (st.length) for (const { to } of adj.get(st.pop()) || []) if (!dev.has(to) && !seen.has(to)) { seen.add(to); C.push(faces[to]); st.push(to); }
    islands.push(describe(C, { faces, t, A, adj, dev, areaA, base, halves }));
  }
  const bent = [...dev].some(i => bendOfFace.has(i)), main = islands.find(x => x.main) || null; let model = { kind: bent ? 'bent' : 'flat' }, walls = [];
  if (main) {
    const cup = roundCup(main, faces, dev, t); if (cup.ok && !bent) { model = { kind: 'cup' }; walls = [cup.wall]; } else model = { kind: 'drawn', why: bent ? 'It is both drawn and bent.' : cup.why };
  }
  return { dev, sharp, islands: islands.filter(x => x !== main), model, walls };
}
// two flat faces that meet without a radius: on the inside of the corner the air is between them
const inward = (f, g, e) => { const c = p => V.mul(p.reduce((s, q) => V.add(s, q), [0, 0, 0]), 1 / p.length), m = mid(e), a = V.sub(c(f.pts), m); return V.dot(a, g.n) > 0; };

// one island: where it is attached, how high it stands and what kind of shape it is
function describe(C, { faces, t, A, adj, dev, areaA, base, halves }) {
  const own = new Set(C.map(f => f.idx)), att = new Map(), free = [], area = C.reduce((s, f) => s + (f.area || 0), 0); let flatOnly = true;
  for (const f of C) { if (f.kind !== 'plane' && !(f.kind === 'cyl' && !f.full)) flatOnly = false; for (const L of f.loops) for (const { e } of L.edges) { const o = other(e, f.idx); if (o == null || own.has(o)) continue; if (dev.has(o)) { if (!att.has(o)) att.set(o, []); att.get(o).push(e); } else if (!faces[o].skin) free.push({ e, f: f.idx, L }); } }
  const len = E => E.reduce((s, e) => { for (let i = 1; i < e.pts.length; i++) s += V.dist(e.pts[i - 1], e.pts[i]); return s; }, 0), hosts = [...att].filter(([i]) => faces[i].kind === 'plane').sort((a, b) => len(b[1]) - len(a[1])), host = hosts.length ? faces[hosts[0][0]] : null;
  const out = { faces: C.map(f => f.idx), area, share: areaA ? area / areaA : 0, host: host ? host.idx : null, kind: 'unknown', hosts: [...att.keys()] };
  if (!host) { out.kind = att.size ? 'unknown' : 'loose'; return out; }
  const E0 = hosts[0][1], loop = host.loops.find(L => L.edges.some(x => E0.includes(x.e))), big = host.loops.slice().sort((a, b) => Math.abs(G.area(b.pts.map(host.to2))) - Math.abs(G.area(a.pts.map(host.to2))))[0], outer = loop === big;
  // height of the skin over its flat face, plus the points inside curved faces
  const z = p => V.dot(V.sub(p, host.p0), host.n), pts = C.flatMap(f => [...f.pts, ...(f.meshFace ? f.meshFace.samples.map(s => s.p) : [])]), hi = Math.max(...pts.map(z)), lo = Math.min(...pts.map(z)), up = hi > -lo, rise = up ? hi : -lo;
  const ring = loop.pts.map(host.to2), R = G.minRect(ring), c2 = G.centroid(ring), full = C.filter(f => f.kind === 'cyl' && f.full), tori = C.filter(f => f.kind === 'torus' || f.kind === 'sphere');
  Object.assign(out, { up, rise, edges: new Set(loop.edges.map(x => x.e)), ring3: loop.pts, w: Math.min(R.w, R.h), l: Math.max(R.w, R.h), c3: V.add(host.p0, V.add(V.mul(host.frame.u, c2[0]), V.mul(host.frame.v, c2[1]))), free: free.length, slit: 0 });
  // free edges that close on themselves are holes in the feature; an open run is a slit
  const L0 = new Set(free.map(x => x.L)), closed = [...L0].filter(L => L.edges.every(x => free.some(y => y.e === x.e))), run = free.filter(x => !closed.includes(x.L)), holed = () => ({ holes: closed.length, cuts: closed.map(L => ({ face: free.find(x => x.L === L).f, edges: L.edges.map(x => x.e), pts3: L.pts })) });
  // a pin that is pushed half out of the sheet: the same outline on both sides, with sharp edges
  const cut = halves.find(q => own.has(q.up.D) || own.has(q.down.D)); if (cut) { const mine = own.has(cut.up.D) ? cut.up : cut.down, far = mine === cut.up ? cut.down : cut.up; return Object.assign(out, { kind: 'half', up: mine === cut.up, h: cut.up.rise, sunk: -cut.down.rise, round: cut.up.round, d: cut.up.d, w: cut.up.w, l: cut.up.l, rIn: 0, top: true, facesB: far.K, ...holed() }); }
  // the drawn body of the part itself, not a feature in a flat face
  const inBase = base.area2 ? Math.abs(G.area(ring)) / base.area2 : 0;
  if (flatOnly && !tori.length) { out.kind = 'sharp'; return out; }
  if (outer || out.share > 0.35 || (out.share > 0.15 && rise > 5 * t) || (inBase > 0.5 && rise > 5 * t)) { out.main = true; return out; }
  const B = nearB(out, faces, A, host, t), cavity = [...C, ...B].filter(f => f.convex === false && (f.kind === 'torus' || f.kind === 'sphere' || (f.kind === 'cyl' && !f.full))).map(f => (f.kind === 'cyl' ? f.r : f.fit.r)); out.facesB = B.map(f => f.idx); out.rIn = cavity.length ? Math.min(...cavity) : 0;
  if (hosts.length > 1 || [...att.keys()].some(i => faces[i].kind === 'cyl')) { out.kind = 'rib'; return out; }
  const wall = full.find(f => f.loops.some(L => L.edges.some(({ e }) => free.some(x => x.e === e))));
  if (wall) {
    const twin = B.concat(faces.filter(f => f.skin && f.side !== A && f.kind === 'cyl' && f.full && sameAxis(f.axis, wall.axis))).find(f => f.kind === 'cyl' && f.full && sameAxis(f.axis, wall.axis)), r = [wall.r, twin ? twin.r : wall.convex ? wall.r - t : wall.r + t], ri = Math.min(...r), ro = Math.max(...r), H = up ? rise + t : rise, round = f => f.kind === 'torus' ? f.fit.r : 0, foot = [...C, ...B].filter(f => f.kind === 'torus');
    return Object.assign(out, { kind: 'collar', d: 2 * ri, D: 2 * ro, H, over: H - t, wall: ro - ri, axis: wall.axis, rIn: Math.max(0, ...foot.filter(f => f.convex).map(round)), rFoot: Math.max(0, ...foot.filter(f => !f.convex).map(round)), facesB: [...new Set([...out.facesB, ...(twin ? [twin.idx] : [])])] });
  }
  if (!run.length) { const top = C.filter(f => f.kind === 'plane').sort((a, b) => b.area2 - a.area2)[0], rr = ring.map(p => Math.hypot(p[0] - c2[0], p[1] - c2[1])), round = isRound(ring, c2); return Object.assign(out, { kind: 'emboss', h: rise, round, d: round ? 2 * rr.reduce((s, x) => s + x, 0) / rr.length : null, top: !!top, ...holed() }); }
  // slits: runs of free edges, joined where they share a corner
  const E = run.map(x => x.e), used = new Set(), runs = []; for (const e of E) { if (used.has(e)) continue; used.add(e); const r = [e]; for (let k = 0; k < r.length; k++) for (const x of E) if (!used.has(x) && [x.v0, x.v1].some(v => v === r[k].v0 || v === r[k].v1)) { used.add(x); r.push(x); } runs.push(r); }
  out.slit = runs.reduce((s, r) => s + len(r), 0); const E1 = new Set(E0), open3 = loop.edges.filter(x => !E1.has(x.e)).map(x => [x.e.pts[0], x.e.pts[x.e.pts.length - 1]]); return Object.assign(out, { kind: runs.length === 1 ? 'louvre' : 'bridge', h: rise, runs: runs.length, open3 });
}
// faces of the other skin that belong to the same feature: everything curved over its footprint
function nearB(o, faces, A, host, t) {
  const P = o.ring3.map(host.to2), b = G.bbox(P), m = 2 * t + 0.5, z = p => V.dot(V.sub(p, host.p0), host.n);
  return faces.filter(f => f.skin && f.side !== A && f.kind !== 'plane' && f.pts.length && f.pts.every(p => { const q = host.to2(p); return q[0] > b.x0 - m && q[0] < b.x1 + m && q[1] > b.y0 - m && q[1] < b.y1 + m && Math.abs(z(p)) < o.rise + 3 * t; }));
}
// a cup the app knows: one straight round wall, everything around one axis
function roundCup(m, faces, dev, t) {
  const C = [...m.faces, ...dev].map(i => faces[i]), walls = C.filter(f => f.kind === 'cyl' && f.full && f.axLen > 0.3 * t); if (!walls.length) return { ok: false, why: 'Its wall is not a round, straight cylinder.' };
  const w = walls.slice().sort((a, b) => b.r * b.axLen - a.r * a.axLen)[0]; if (walls.length > 1) return { ok: false, why: 'Its wall has more than one diameter.' }; if (w.axLen < 1.5 * t) return { ok: false, why: 'It has almost no straight wall.' };
  const on = f => f.kind === 'plane' ? Math.abs(Math.abs(V.dot(f.n, w.axis.d)) - 1) < 1e-4 : f.kind === 'torus' ? sameAxis(f.fit.axis, w.axis, 0.01) : f.kind === 'cyl' ? f === w : f.kind === 'sphere' ? sameAxis({ o: f.fit.c, d: w.axis.d }, w.axis, 0.01) : false;
  return C.every(on) ? { ok: true, wall: w } : { ok: false, why: 'Not all of its faces turn around one axis.' };
}

// ---------- openings: what their walls say ----------
// loop: one closed run of cut edges on side A; returns the shape of the hole from its 3D walls
export function readOpening(edges, host, faces, flat = true, t = Infinity) {
  if (!flat) { // runs over a bend: only its walls tell whether it was drilled round
    const C = [...new Set(edges.flatMap(e => e.faces.map(x => x.f)).filter(i => !faces[i].skin))].map(i => faces[i]), r = C.length && C.every(f => f.kind === 'cyl' && !f.convex && sameAxis(f.axis, C[0].axis) && Math.abs(f.r - C[0].r) < 1e-3) && coverage(C) > 350;
    return { walls: C.map(f => f.idx), type: r ? 'round' : null, d: r ? 2 * C[0].r : null, axis: r ? C[0].axis : null, rc: null };
  }
  const first = [...new Set(edges.map(e => other(e, host.idx)).filter(i => i != null && !faces[i].skin))]; if (!first.length) return null;
  // walk down through the thickness: a countersink is a cone followed by a cylinder
  const walls = new Set(first), q = [...first]; while (q.length) { const f = faces[q.pop()]; for (const L of f.loops) for (const { e } of L.edges) for (const x of e.faces) if (!walls.has(x.f) && !faces[x.f].skin && faces[x.f].kind !== 'plane') { const g = faces[x.f]; if (g.full && f.full) { walls.add(x.f); q.push(x.f); } } else if (!walls.has(x.f) && !faces[x.f].skin && f.full && faces[x.f].kind === 'plane' && Math.abs(Math.abs(V.dot(faces[x.f].n, host.n)) - 1) < 1e-4) { walls.add(x.f); q.push(x.f); } }
  const W = [...walls].map(i => faces[i]), out = { walls: [...walls], type: null, rc: null }, cyl = W.filter(f => f.kind === 'cyl'), cone = W.filter(f => f.kind === 'cone' && f.full), P = W.filter(f => f.kind === 'plane');
  const round = W.length && W.every(f => f.kind === 'cyl' || f.kind === 'cone' || (f.kind === 'plane' && Math.abs(Math.abs(V.dot(f.n, host.n)) - 1) < 1e-4)) && cyl.concat(cone).every(f => sameAxis(f.axis, W.find(x => x.axis).axis)) && coverage(cyl.concat(cone)) > 350;
  if (round) {
    const ax = (cyl[0] || cone[0]).axis, rims = W.filter(f => f.axis).flatMap(f => f.loops.flatMap(L => L.edges.map(({ e }) => radius(ax, mid(e))))).concat(cyl.map(f => f.r)), rmin = Math.min(...rims), rmax = Math.max(...rims);
    Object.assign(out, { type: 'round', d: 2 * rmin, axis: ax });
    if (cone.length) { const f = cone[0], z = f.pts.map(p => zOn(f.axis, p)), top = f.loops.flatMap(L => L.edges).filter(({ e }) => Math.abs(radius(ax, mid(e)) - rmax) < 0.02).map(({ e }) => e)[0], depth = Math.max(...z) - Math.min(...z);
      // a chamfer that only takes the burr off is no countersink
      if (rmax - rmin <= 0.6 && depth <= 0.5 * t) out.chamfer = rmax - rmin; else out.sink = { D: 2 * rmax, depth, angle: 2 * Math.abs(f.fit.semi) / D2R, onHost: !!top && edges.some(e => Math.abs(radius(ax, mid(e)) - rmax) < 0.02) }; }
    else if (rmax > rmin + 0.02) { const z = P.flatMap(f => f.pts).map(p => zOn(ax, p)), a = W.flatMap(f => f.pts).map(p => zOn(ax, p)); out.bore = { D: 2 * rmax, depth: z.length ? Math.min(Math.max(...a) - z[0], z[0] - Math.min(...a)) : 0, onHost: edges.some(e => Math.abs(radius(ax, mid(e)) - rmax) < 0.02) }; }
    return out;
  }
  // corners: a wall cylinder that is hollow towards the hole rounds a corner; two flat walls that meet leave it sharp
  const side = W.filter(f => f.kind !== 'plane' || Math.abs(V.dot(f.n, host.n)) < 0.1), rc = side.filter(f => f.kind === 'cyl' && !f.convex).map(f => f.r); let sharp = 0;
  const E = edges.map(e => ({ e, f: other(e, host.idx) })); for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) { const a = E[i], b = E[j], v = [a.e.v0, a.e.v1].find(x => x === b.e.v0 || x === b.e.v1); if (v == null || a.f == null || b.f == null || a.f === b.f) continue; const dir = x => { const p = x.e.pts, fromV0 = x.e.v0 === v; return V.norm(fromV0 ? V.sub(p[1], p[0]) : V.sub(p[p.length - 2], p[p.length - 1])); }, k = V.dot(dir(a), dir(b)); if (k > -0.94 && k < 0.999) sharp++; }
  out.sharp = sharp; out.rc = sharp ? 0 : rc.length ? Math.min(...rc) : null;
  const flat4 = side.filter(f => f.kind === 'plane').length; if (rc.length === 2 && flat4 === 2 && !sharp && Math.abs(rc[0] - rc[1]) < 1e-3) out.type = 'slot'; else if (flat4 === 4 && (sharp === 4 || rc.length === 4)) out.type = 'rect'; return out;
}
const radius = (ax, p) => { const q = V.sub(p, ax.o); return V.len(V.sub(q, V.mul(ax.d, V.dot(q, ax.d)))); };
const coverage = F => { let n = 0; for (let k = 0; k < 360; k++) if (F.some(f => f.bins && f.bins[k])) n++; return n; };

// ---------- the same feature in the flat pattern ----------
// maps an island onto the flat pattern, and gives a collar the hole that is pierced before it is pulled up
export function flatFeature(x, i, an) {
  const m = p => an.mapPt(x.host, p), ring = x.ring3.map(m); if (ring.some(p => !p)) return null; const c = m(x.c3), out = { id: 'f' + i, kind: x.kind, face: x.host, faces: x.faces, facesB: x.facesB || [], up: x.up, c, ring: G.area(ring) < 0 ? ring.reverse() : ring, w: x.w, l: x.l, rIn: x.rIn };
  for (const k of ['d', 'D', 'H', 'over', 'wall', 'rFoot', 'h', 'sunk', 'round', 'top', 'holes', 'slit', 'runs']) if (x[k] != null) out[k] = x[k]; if (x.open3) out.open = x.open3.map(s => s.map(m)); const R = G.minRect(ring); out.ang = R.w >= R.h ? R.ang : R.ang + Math.PI / 2; if (x.kind === 'collar') Object.assign(out, collarBlank(out, an.t)); return out;
}
// Metal is moved, not made: the ring that is pulled up has the volume of the sheet between the pre-pierced hole and
// the outside of the collar. need > have means that not even a sheet without a hole holds enough metal. stretch: the
// middle of the wall over the hole.
export function collarBlank({ d, D, over, rIn = 0 }, t) {
  const q = Math.PI / 4, ring = q * (D * D - d * d), need = ring * (over + t) - Math.PI * (d + rIn) * (1 - Math.PI / 4) * rIn * rIn, have = q * D * D * t, d0 = need < have ? Math.sqrt(D * D - need / (q * t)) : 0;
  return { need, have, pre: Math.floor(d0 * 20) / 20, stretch: d0 > 0 ? (d + D) / 2 / d0 : Infinity };
}

// ---------- tabs that are cut free on three sides inside a flat face ----------
// loop: an inner loop of the flat pattern that runs around a bend and the tab behind it
export function lancedTab(loop, bends, faces, t) {
  const on = bends.filter(b => b.flat && loop.tags.some(i => b.faces.includes(i))); if (on.length !== 1) return null; const b = on[0], tab = loop.tags.includes(b.childFace) ? b.childFace : null; if (tab == null || !loop.tags.includes(b.parentFace)) return null;
  const { entry: [o], exit: [o1], dir, u } = b.flat, to = p => [(p[0] - o[0]) * dir[0] + (p[1] - o[1]) * dir[1], (p[0] - o[0]) * u[0] + (p[1] - o[1]) * u[1]], at = q => [o[0] + dir[0] * q[0] + u[0] * q[1], o[1] + dir[1] * q[0] + u[1] * q[1]];
  const Q = loop.pts.map(to), n = Q.length, mine = i => loop.tags[(i % n + n) % n] !== b.parentFace, len = Math.max(...Q.filter((_, i) => mine(i)).map(q => q[1])), room = Math.max(...Q.filter((_, i) => !mine(i)).map(q => q[1])), wide = b.flat.len, BA = to(o1)[1];
  // how wide the slit is on both sides, measured well beyond the bend
  const sm = BA + 0.7 * (len - BA), cross = Q.flatMap((p, i) => { const q = Q[(i + 1) % n]; return (p[1] > sm) !== (q[1] > sm) ? [p[0] + (q[0] - p[0]) * (sm - p[1]) / (q[1] - p[1])] : []; }).sort((x, y) => x - y), side = cross.length === 4 ? [cross[1] - cross[0], cross[3] - cross[2]] : [0, 0];
  const cut = reliefsOf(Q, side, wide, BA, t), first = Q.findIndex((_, i) => mine(i) && !mine(i - 1)), idx = []; for (let i = 0; i < n && mine(first + i); i++) idx.push((first + i) % n);
  // both ends of the cut lie on the bend line, whichever face the corner was listed with
  const atBend = i => Math.abs(Q[i][1]) < 1e-3, i0 = (idx[0] - 1 + n) % n, i1 = (idx[idx.length - 1] + 1) % n; if (!atBend(idx[0]) && atBend(i0)) idx.unshift(i0); if (!atBend(idx[idx.length - 1]) && atBend(i1)) idx.push(i1); const path = idx.map(i => loop.pts[i]);
  return { bend: b.id, tab, host: b.parentFace, w: b.length, len, gap: room - len, area: Math.abs(loop.A) - cut.reliefs.reduce((s, q) => s + Math.abs(q.area), 0), pts: cut.ring.map(at), path, wide: Math.min(...side, room - len) > Math.max(0.05, 0.1 * t), reliefs: cut.reliefs.map(q => ({ end: q.end, pts: q.pts.map(at) })) };
}
// Q: the slit, v along the bend and s away from it. Where it is wider beside the bend than further out, or runs behind
// the bend line, that piece is a bend relief: a small opening that is pierced before the tab is cut free.
function reliefsOf(Q, side, wide, BA, t) {
  const pc = globalThis.polygonClipping, e = Math.max(0.03, 0.03 * t), reliefs = []; let ring = Q; if (!pc) return { ring, reliefs };
  for (const end of [0, 1]) {
    const out = q => (end ? q[0] - wide : -q[0]), g = side[end], here = q => (end ? q[0] > wide / 2 : q[0] <= wide / 2), lobe = Q.filter(q => here(q) && (out(q) > g + e || q[1] < -e) && q[1] < BA + 6 * t); if (!lobe.length) continue;
    const top = Math.max(BA, ...lobe.map(q => q[1])), far = 1e4, x0 = end ? wide : -far, x1 = end ? far : 0; let hit = null;
    try { hit = pc.intersection([[...Q, Q[0]]], [[[x0, -far], [x1, -far], [x1, top], [x0, top], [x0, -far]]]).map(p => p[0].slice(0, -1)).sort((a, b) => Math.abs(G.area(b)) - Math.abs(G.area(a)))[0]; } catch { hit = null; }
    if (!hit || Math.abs(G.area(hit)) < 0.02 * t * t) continue; reliefs.push({ end, pts: hit, area: G.area(hit) });
    ring = ring.map(q => (here(q) && q[1] <= top + 1e-6 && (out(q) > g || q[1] < 0) ? [end ? Math.min(q[0], wide + g) : Math.max(q[0], -g), Math.max(q[1], 0)] : q));
  }
  const P = []; for (const q of ring) { const p = P[P.length - 1]; if (!p || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-6) P.push(q); } return { ring: P, reliefs };
}
