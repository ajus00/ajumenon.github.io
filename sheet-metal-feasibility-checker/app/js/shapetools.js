// Tools for formed features: collars, countersinks, embosses, half shears, louvres and bridges, and the shapes they leave in the
// strip. Every shape is described once, in a frame of its own: the sheet fills z = 0 … t and the shape points to
// z < 0. A shape that rises from the strip is the same one turned over, so its punch stands on the lower shoe and its
// pocket is cut into the stripper. Lanced tabs are not here: their punch works like any other bending punch.
import { G } from './geom2d.js';
import { at, prism, revolve, profile, facet, loopEdges, wall, planeAt, flipEdges, stepped, WORLD } from './brep.js';
import { reverseLoop, polyLoop, loopPts, growPoly, growLoop, shrink, intersection } from './loops.js';
import { say, fmtN as f } from './tooling.js';
import { noseOf, disc } from './stations.js';
import { toLoop } from './plates.js';
import * as H from './hardware.js';

const dot = (a, b) => a[0] * b[0] + a[1] * b[1], line = (a, b) => ({ a, b }), arc = (a, b, c, r, ccw) => ({ a, b, c, r, ccw });
const real = L => L.filter(s => s.c || Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 1e-6);
const low = s => s.charAt(0).toLowerCase() + s.slice(1);
// the metal ends 0.03 mm in front of the punch, so that no two solids of the model overlap by rounding
const AIR = 0.03;

// ---------- one shape, measured ----------
// o: its operation on the strip, dx: distance from the first station
export function shapeOf(o, t, dx = 0) {
  const x = o.x, c = [o.c[0] + dx, o.c[1]], q = { kind: o.sub, hi: !!o.hi, c };
  if (o.sub === 'collar') { const over = Math.max(0.1, x.over), rho = Math.min(x.rFoot || 0, over - 0.05), ri = Math.min(x.rIn || 0, t - 0.05), r = x.d / 2, ro = x.D / 2; return { ...q, r, ro, over, rho: rho > 0.05 ? rho : 0, ri: ri > 0.05 ? ri : 0, Rh: Math.max(ro + (rho > 0.05 ? rho : 0), r + (ri > 0.05 ? ri : 0)), nose: noseOf(x.d) }; }
  if (o.sub === 'sink') { const cone = x.cone < 179, k = cone ? Math.tan(x.cone * Math.PI / 360) : 0, dep = Math.min(x.depth, t - 0.02); return { ...q, r: x.d / 2, R: x.D / 2, dep, k, Rh: x.D / 2 + Math.min(0.5, 0.25 * t) }; }
  const ring = o.ring.map(z => [z[0] + dx, z[1]]);
  if (o.sub === 'emboss' || o.sub === 'rib') { const O = toLoop(ring), I = shrink(O, Math.min(t, 0.3 * x.w)); return { ...q, ring, O, I, h: x.h }; }
  // the pin of a half shear and the recess behind it have one outline; the punch is a hair smaller, so that both stay two faces
  if (o.sub === 'half') { const O = toLoop(ring); return { ...q, ring, O, I: shrink(O, Math.max(0.02, 0.02 * t)), h: Math.min(x.h, 0.95 * t) }; }
  // a box along the slit: x runs along it, y from the slit across the shape
  const S = (o.open || []).map(s => s.map(z => [z[0] + dx, z[1]])), slit = S.slice().sort((a, b) => Math.hypot(b[1][0] - b[0][0], b[1][1] - b[0][1]) - Math.hypot(a[1][0] - a[0][0], a[1][1] - a[0][1]))[0], a = slit ? Math.atan2(slit[1][1] - slit[0][1], slit[1][0] - slit[0][0]) : x.ang; let ey = [-Math.sin(a), Math.cos(a)];
  if (slit && o.sub === 'louvre' && dot([c[0] - slit[0][0], c[1] - slit[0][1]], ey) < 0) ey = [-ey[0], -ey[1]];
  const ex = q.hi ? [-ey[1], ey[0]] : [ey[1], -ey[0]], X = ring.map(z => dot(z, ex)), Y = ring.map(z => dot(z, ey)), x0 = Math.min(...X), y0 = o.sub === 'louvre' && slit ? dot(slit[0], ey) : Math.min(...Y), l = Math.max(...X) - x0, w = Math.max(...Y) - y0, o2 = [ex[0] * x0 + ey[0] * y0, ex[1] * x0 + ey[1] * y0], xy = (u, v) => [o2[0] + ex[0] * u + ey[0] * v, o2[1] + ex[1] * u + ey[1] * v];
  return { ...q, ring, l, w, ex, ey, o2, xy, h: o.sub === 'louvre' ? Math.max(x.h, 1.1 * t) : x.h, e: Math.min(0.8 * t, 0.2 * l) };
}
// how far the punch of a shape reaches past the sheet, and how high it stands above the die face when it comes from below
export function shapeReach(o, t) {
  const s = shapeOf(o, t); if (o.sub === 'collar') { const n = s.over + 1 + s.nose; return { past: n, stand: t + n }; } if (o.sub === 'sink') return { past: 0, stand: s.dep + 1 }; return { past: Math.max(0, s.h - t), stand: s.h };
}

// ---------- the shape in the sheet ----------
// what foldSheet needs: { round } for a body of revolution, { loop, build } for the others. holes: outlines cut inside
// the pressed face; sized: a countersunk hole has got its final diameter
export function inSheet(o, t, dx, holes = [], sized = true) {
  const s = shapeOf(o, t, dx), flip = P => (s.hi ? P.slice().reverse().map(q => (q.c ? { a: [q.b[0], t - q.b[1]], b: [q.a[0], t - q.a[1]], c: [q.c[0], t - q.c[1]], r: q.r, ccw: q.ccw } : { a: [q.b[0], t - q.b[1]], b: [q.a[0], t - q.a[1]] })) : P);
  if (s.kind === 'collar') {
    const { r, ro, over, rho, ri, Rh } = s; return { x: s.c[0], y: s.c[1], r: Rh, round: { x: s.c[0], y: s.c[1], r: Rh, prof: flip(real([line([Rh, t], [r + ri, t]), ...(ri ? [arc([r + ri, t], [r, t - ri], [r + ri, t - ri], ri, true)] : []), line([r, t - ri], [r, -over]), line([r, -over], [ro, -over]), line([ro, -over], [ro, -rho]), ...(rho ? [arc([ro, -rho], [ro + rho, 0], [ro + rho, -rho], rho, false)] : []), line([ro + rho, 0], [Rh, 0])])) } };
  }
  if (s.kind === 'sink') {
    const rh = sized ? s.r : 0.9 * s.r, foot = s.k ? Math.max(rh, s.R - s.dep * s.k) : s.R, z = s.k ? t - (s.R - foot) / s.k : t - s.dep; return { x: s.c[0], y: s.c[1], r: s.Rh, round: { x: s.c[0], y: s.c[1], r: s.Rh, prof: flip(real([line([s.Rh, t], [s.R, t]), line([s.R, t], [foot, z]), line([foot, z], [rh, z]), line([rh, z], [rh, 0]), line([rh, 0], [s.Rh, 0])])) } };
  }
  if (s.O) { const cut = holes.map(P => reverseLoop(toLoop(P))); return { x: s.c[0], y: s.c[1], ring: s.ring, loop: s.O, build: (S, fr) => tray(S, fr, s, t, cut) }; }
  const P = [s.xy(0, 0), s.xy(s.l, 0), s.xy(s.l, s.w), s.xy(0, s.w)]; return { x: s.c[0], y: s.c[1], ring: P, loop: toLoop(P), build: (S, fr) => (s.kind === 'louvre' ? hood : arch)(S, fr, s, t) };
}
// a flat-bottomed emboss: the pressed face, its wall and the holes in it
function tray(S, fr, { O, I, h, hi }, t, cut) {
  const E = (L, z) => loopEdges(S, fr, L, z), [a, b, c, d] = hi ? [t, t + h, 0, h] : [-h, 0, t - h, t], out = hi ? b : a, inn = hi ? d : c, side = (z, up, L) => S.face(planeAt(fr, z, up), true, [L, ...cut].map(q => (up ? E(q, z) : flipEdges(E(q, z)))));
  for (const s of O) wall(S, fr, s, a, b); for (const s of reverseLoop(I)) wall(S, fr, s, c, d); side(out, hi, O); side(inn, !hi, I); for (const L of cut) for (const s of L) wall(S, fr, s, Math.min(out, inn), Math.max(out, inn));
  return { top: E(reverseLoop(hi ? O : I), t), bot: flipEdges(E(reverseLoop(hi ? I : O), 0)) };
}
// both boxes are drawn in their own frame; turned over, the top of the sheet is the bottom of the box
const inBox = (S, fr, s, t) => { const p = (x, y, z) => { const q = s.xy(x, y); return at(fr, q[0], q[1], s.hi ? t - z : z); }; return { F: P => facet(S, P.map(q => p(...q))), edges: P => { const Q = P.map(q => p(...q)); return Q.map((a, i) => S.line(a, Q[(i + 1) % Q.length])); }, out: (T, B) => (s.hi ? { top: B, bot: T } : { top: T, bot: B }) }; };
// louvre: open along the slit, a roof that slopes back to the sheet, closed at both ends
function hood(S, fr, s, t) {
  const { l, w, h: H, e } = s, k = l - e, { F, edges, out } = inBox(S, fr, s, t);
  F([[e, 0, 0], [e, 0, t], [k, 0, t], [k, 0, 0]]); // cut edge of the sheet
  F([[0, 0, -H], [l, 0, -H], [l, 0, 0], [k, 0, 0], [k, 0, t - H], [e, 0, t - H], [e, 0, 0], [0, 0, 0]]);
  F([[0, 0, -H], [0, w, 0], [l, w, 0], [l, 0, -H]]); F([[0, 0, -H], [0, 0, 0], [0, w, 0]]); F([[l, 0, -H], [l, w, 0], [l, 0, 0]]);
  F([[e, 0, t - H], [k, 0, t - H], [k, w, t], [e, w, t]]); F([[e, 0, t - H], [e, w, t], [e, 0, t], [e, 0, 0]]); F([[k, 0, t - H], [k, 0, 0], [k, 0, t], [k, w, t]]);
  return out(edges([[e, 0, t], [e, w, t], [k, w, t], [k, 0, t]]), edges([[0, 0, 0], [e, 0, 0], [k, 0, 0], [l, 0, 0], [l, w, 0], [0, w, 0]]));
}
// bridge: free along both slits, joined to the sheet at its two ends
function arch(S, fr, s, t) {
  const { l, w, h: H } = s, k = Math.min(H, 0.35 * l), g = Math.max(0.02, Math.min(0.1 * t, 0.1 * w)), u = w - g, { F, edges, out } = inBox(S, fr, s, t);
  F([[0, 0, 0], [0, 0, t], [l, 0, t], [l, 0, 0]]); F([[0, w, 0], [l, w, 0], [l, w, t], [0, w, t]]);
  for (const [a, b] of [[0, g], [u, w]]) { F([[0, a, 0], [0, b, 0], [0, b, t], [0, a, t]]); F([[l, a, 0], [l, a, t], [l, b, t], [l, b, 0]]); }
  F([[0, g, t], [k, g, t - H], [k, u, t - H], [0, u, t]]); F([[k, g, t - H], [l - k, g, t - H], [l - k, u, t - H], [k, u, t - H]]); F([[l - k, g, t - H], [l, g, t], [l, u, t], [l - k, u, t - H]]);
  F([[0, g, 0], [0, u, 0], [k, u, -H], [k, g, -H]]); F([[k, g, -H], [k, u, -H], [l - k, u, -H], [l - k, g, -H]]); F([[l - k, g, -H], [l - k, u, -H], [l, u, 0], [l, g, 0]]);
  const side = y => [[0, y, 0], [k, y, -H], [l - k, y, -H], [l, y, 0], [l, y, t], [l - k, y, t - H], [k, y, t - H], [0, y, t]]; F(side(g)); F(side(u).reverse());
  return out(edges([[0, 0, t], [0, g, t], [0, u, t], [0, w, t], [l, w, t], [l, u, t], [l, g, t], [l, 0, t]]), edges([[0, 0, 0], [l, 0, 0], [l, g, 0], [l, u, 0], [l, w, 0], [0, w, 0], [0, u, 0], [0, g, 0]]));
}

// ---------- a tool with grooves ----------
// a prism along the bend whose outline is cut back to keep = [from, to] between a and b, for every groove
export function grooved(fr, L, z0, z1, cuts) {
  const P = loopPts(L, 0.003), Z = [z0, z1]; for (const c of cuts) for (const z of [c.a, c.b]) if (z > z0 + 0.5 && z < z1 - 0.5) Z.push(z); const M = Z.sort((a, b) => a - b).filter((z, i, A) => !i || z - A[i - 1] > 0.3 || z === z1), secs = [];
  for (let i = 0; i + 1 < M.length; i++) { const m = (M[i] + M[i + 1]) / 2, on = cuts.filter(c => m > c.a && m < c.b); if (!on.length) { secs.push({ z0: M[i], z1: M[i + 1], loop: L }); continue; } const lo = Math.max(...on.map(c => c.keep[0])), hi = Math.min(...on.map(c => c.keep[1])), g = intersection([[P]], [[[[lo, -999], [hi, -999], [hi, 999], [lo, 999]]]]).sort((a, b) => Math.abs(G.area(b[0])) - Math.abs(G.area(a[0])))[0]; secs.push({ z0: M[i], z1: M[i + 1], loop: shrink(toLoop(g[0]), 0.01), cut: true }); }
  for (let i = 1; i < secs.length; i++) if (secs[i].cut && secs[i - 1].cut) { const a = Math.abs(G.area(loopPts(secs[i].loop))), b = Math.abs(G.area(loopPts(secs[i - 1].loop))); secs[i - 1] = { ...secs[a < b ? i : i - 1], z0: secs[i - 1].z0, z1: secs[i].z1 }; secs.splice(i--, 1); }
  return { solid: stepped(fr, secs), marks: M.slice(1, -1) };
}

// ---------- punches, pockets and openings ----------
const NAMES = { collar: 'Collar', sink: 'Countersink', emboss: 'Emboss', rib: 'Rib', louvre: 'Louvre', bridge: 'Bridge', half: 'Half shear' };
export function shapeTools(T) {
  const { t, lev: v, die, p, D } = T, many = {}; for (const o of D.ops) if (o.kind === 'shape') many[o.sub] = (many[o.sub] || 0) + 1; T.stands = [];
  for (const o of D.ops) {
    if (o.kind !== 'shape' || o.sub === 'lance') continue; const s = shapeOf(o, t, o.st * p), [x, y] = s.c, pad = T.pad(x).plate, reach = shapeReach(o, t), kN = o.Fform + o.Fcut, nm = `${NAMES[o.sub]} punch${many[o.sub] > 1 ? `, ${low(o.name)}` : ''}`, key = `sh${o.st}|${o.feat}|${o.part}`;
    const force = say('formF', 'Forming force', kN, 'kN', o.how, low(o.name), s.hi ? 'The shape points upwards, so its punch stands on the lower shoe and the stripper presses the strip down over it. The springs of the stripper must be stronger than this force.' : o.sub === 'half' ? 'The punch is ground to its final length in the try-out, because that length sets the height of the pin.' : 'The punch is ground to its final length in the try-out, because the metal stretches a little differently in every die.', ['own']);
    if (o.sub === 'collar' || o.sub === 'sink') {
      const d = o.sub === 'collar' ? 2 * s.r : 2 * s.R + 1, sh = H.SHANK.find(z => z[0] >= d - 1e-6) || [d, d + 3], r = s.r - AIR / 2, tip = o.sub === 'collar' ? -(reach.past) : Math.max(0.1, t - s.dep - 0.6), ls = o.sub === 'collar' ? Math.min(v.Hs - 4, 12) : 0;
      // both punches in the frame of the shape: tip at z = tip, head at z = top
      const make = top => e => { if (o.sub === 'collar') return H.pilotPin({ d: 2 * r, D: sh[0], K: sh[0] + 2 * e, z0: tip, nose: s.nose, zs: (s.hi ? t + 1 : t) + ls + 1 + (sh[0] - 2 * r) / 2, z1: top }); const rh = 0.9 * s.r - AIR, z = t - s.dep + AIR, f0 = s.k ? Math.max(rh, s.R - s.dep * s.k) : s.R - AIR, P = [[0, tip], [rh, tip], [rh, z]]; if (f0 > rh + 1e-6) P.push([f0, z]); P.push([s.R, t + AIR], [sh[0] / 2, t + AIR], [sh[0] / 2, top - H.HEAD], [sh[0] / 2 + e, top - H.HEAD], [sh[0] / 2 + e, top], [0, top]); return revolve(WORLD, profile(P)); };
      const why = [force, o.sub === 'collar' ? say('pre', 'Hole before forming', o.x.pre, 'mm', 'd₀ = √(D² − V / (π/4·t)): the volume of the sheet does not change', `Ø${f(o.x.pre, 2)} mm for a collar ${f(o.x.H, 2)} mm high in total. Its edge is stretched by ${f(((o.x.d + o.x.D) / 2 / o.x.pre - 1) * 100, 0)} %`, 'The metal for the collar comes out of the hole. A higher collar needs a smaller hole, so its edge is stretched further and cracks first.', ['own', 'rim']) : say('coin', 'Pressed area', Math.PI * (s.R ** 2 - s.r ** 2), 'mm²', 'ring between the hole and the outside of the countersink', `Ø${f(2 * s.R, 2)} to Ø${f(2 * s.r, 2)} mm`, 'The metal has to flow into the hole, so the hole is cut to size only afterwards.', ['own'])];
      if (!s.hi) {
        if (o.sub === 'collar') { pad.round(x, y, [[t, t + ls, r + 0.02], [t + ls, v.zS, sh[0] / 2 + 0.5]], 'guide'); opening(die, x, y, s.ro + 0.02, s.rho, 0, -v.H, -1); } else pad.round(x, y, [[t, v.zS, sh[0] / 2 + 0.02]], 'guide');
        T.ups.push({ st: o.st, role: 'form', o, pad, pts: disc([x, y], sh[0] / 2, 40), x, y, D: sh[0], d: 2 * r, z0: tip, kN, A: Math.PI * (o.sub === 'collar' ? r * r : s.R ** 2), name: nm, key, head: 1.5, std: 'ISO 8020', make: make(v.zP1), size: K => `Ø${f(2 * (o.sub === 'collar' ? s.r : s.R), 2)} mm, Ø${f(sh[0])} shank, ${f(v.zP1 - tip, 1)} mm long`, why }); continue;
      }
      // from below: held by its head between die plate and shoe
      const foot = t + v.H, e = 1.5; die.round(x, y, [[-v.H, -v.H + H.HEAD + 0.2, sh[0] / 2 + e + 0.2], ...(o.sub === 'collar' ? [[-v.H + H.HEAD + 0.2, -ls - 1, sh[0] / 2], [-ls - 1, 0, r + 0.02]] : [[-v.H + H.HEAD + 0.2, 0, sh[0] / 2 + 0.02]])], 'stand'); if (o.sub === 'collar') opening(pad, x, y, s.ro + 0.02, s.rho, t, v.zS, 1);
      T.add({ name: nm, key, st: o.st, grp: 'lower', role: 'form', mat: '1.2379', hard: '60–62 HRC', std: 'ISO 8020', size: `Ø${f(2 * (o.sub === 'collar' ? s.r : s.R), 2)} mm, Ø${f(sh[0])} shank, ${f(foot - tip, 1)} mm long`, solid: () => make(foot)(e), kN, why: [...why, say('held', 'Held by', '', '', 'its head, between the die plate and the lower shoe', '', 'It stands up from the die, so the strip has to rise over it before it can feed.', ['own'])] }, { o: [x, y, t], x: [1, 0, 0], z: [0, 0, -1] }); T.stands.push({ st: o.st, h: reach.stand, y0: y - sh[0] / 2, y1: y + sh[0] / 2, x0: x - sh[0] / 2, x1: x + sh[0] / 2 }); continue;
    }
    // embosses, half shears, louvres and bridges: a block with the shape of the inside; top: where its foot is, in the frame of the shape
    const box = !s.O, k = box && s.kind === 'bridge' ? Math.min(s.h, 0.35 * s.l) : 0, E = box && s.kind === 'louvre' ? s.e + AIR : AIR, Lp = box ? toLoop([s.xy(E, 0), s.xy(s.l - E, 0), s.xy(s.l - E, s.w), s.xy(E, s.w)]) : shrink(s.I, AIR), pts = loopPts(Lp, 0.1), bb = G.bbox(pts), wide = box ? Math.min(s.w, s.l - 2 * E) : Math.min(bb.w, bb.h);
    const block = (top, e = 0) => {
      if (!box) return s.hi ? prism(WORLD, Lp, t - top, s.h) : prism(WORLD, Lp, t - s.h, top); const d3 = u => [u[0], u[1], 0], z3 = [0, 0, s.hi ? -1 : 1], fo = [s.o2[0], s.o2[1], s.hi ? t : 0], hd = (a, b) => (e ? [[b, top - H.HEAD], [b + e, top - H.HEAD], [b + e, top], [a - e, top], [a - e, top - H.HEAD], [a, top - H.HEAD]] : [[b, top], [a, top]]), z = t + AIR;
      if (s.kind === 'louvre') return prism({ o: fo, x: d3(s.ey), y: z3, z: d3(s.ex) }, polyLoop([[0, z - s.h], [s.w, z], ...hd(0, s.w)]), E, s.l - E); return prism({ o: fo, x: d3(s.ex), y: z3, z: d3([-s.ey[0], -s.ey[1]]) }, polyLoop([[k, z - s.h], [s.l - k, z - s.h], [s.l - AIR, z], ...hd(AIR, s.l - AIR), [AIR, z]]), -s.w, 0);
    };
    const why = [force, say('depth', 'Depth of the shape', s.h, 'mm', 'from the model', `${f(s.h, 2)} mm`, s.hi ? 'The pocket in the stripper is exactly this deep, so the shape is pressed against its floor.' : 'The pocket in the die plate is exactly this deep, so the shape is pressed against its floor.', ['own']), ...(s.kind === 'half' ? [say('halfcut', 'Outline of the pin', o.L, 'mm', 'sheared half way through', `${f(o.L)} mm`, 'The punch has sharp edges and very little clearance, so the pin gets a straight side. It stops half way, so the pin stays joined to the sheet.', ['own'])] : o.Fcut ? [say('slit', 'Slit', o.L, 'mm', 'length that is sheared in the same hit', `${f(o.L)} mm`, 'The edge of the punch along the slit is sharp and cuts; the other sides are rounded and stretch the metal.', ['own'])] : [])];
    if (!s.hi) { pad.bore([{ z0: t, z1: v.zS, loop: growLoop(Lp, 0.02) }], 'guide'); T.ups.push({ st: o.st, role: 'form', o, pad, pts, loop: Lp, hook: box, z0: t - s.h, kN, A: Math.abs(G.area(pts)), name: nm, key, head: 2, screws: true, make: e => block(v.zP1, box ? e : 0), size: () => `${f(bb.w)} × ${f(bb.h)} mm, ${f(v.zP1 - t + s.h, 1)} mm long`, why }); continue; }
    die.pocket(growPoly(pts, 0.02), 14, 'stand'); T.lows.push({ raw: true, st: o.st, name: nm, key, c: G.centroid(pts), pts, w: wide, size: d => `${f(bb.w)} × ${f(bb.h)} × ${f(d + s.h)} mm`, solid: floor => block(t - floor), kN, why, high: s.h });
  }
}
// opening for a collar, with the rounded edge the metal flows over. z: face of the plate the sheet lies on, z2: its other side
function opening(plate, x, y, R, rho, z, z2, way) {
  if (rho < 0.05) { plate.round(x, y, [[Math.min(z, z2), Math.max(z, z2), R]], 'shape'); return; }
  plate.turned(x, y, way < 0 ? [arc([R + rho, z], [R, z - rho], [R + rho, z - rho], rho, true), line([R, z - rho], [R, z2])] : [line([R, z2], [R, z + rho]), arc([R, z + rho], [R + rho, z], [R + rho, z + rho], rho, true)], 'shape');
}
