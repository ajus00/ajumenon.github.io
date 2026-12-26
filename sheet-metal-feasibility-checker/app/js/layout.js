// Strip layout optimiser: tries every part angle with every way of carrying the part, prices each one,
// rejects what cannot be built and keeps the reason, then has the best of every kind designed station
// by station (stations.js). The answer always comes with the alternatives and what made them dearer.
import { G } from './geom2d.js';
import * as Mt from './materials.js';
import { cash } from './money.js';
import { minPitch, optimiseStrip } from './strip.js';
import { stripRules, webRules, step, cutKN, LIFT, fmtN as f } from './tooling.js';
import { limitsKey, most, lim as limit } from './limits.js';
import { design as designStations, toolFit, cutsOf, cupStrip, No } from './stations.js';
import { proveStrip } from './proof.js';
import { PRICES, SCRAP, guessDie, dieLines, drawDie, blankDie, afterCost } from './cost.js';
import { quickPress } from './press.js';
import { pinCount } from './slugs.js';
import { preHole } from './flatshapes.js';

const D2R = Math.PI / 180;
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
// what a failed check of the finished strip means, in words
const FAILED = { numbers: 'a force or a station is missing', free: 'the cuts would leave a piece of the outline attached', clean: 'a cut would run into the part', metal: 'metal would be left that is neither part nor carrier', loose: 'the part would not come loose in the last station', shrink: 'the blank would not be free to flow into the cup', bends: 'a bend would not reach its angle', holes: 'a hole or a shape would be missing or made twice' };
export const TYPES = {
  one: { name: 'Carrier on one side', plain: 'one carrier along one edge' },
  two: { name: 'Carrier on both sides', plain: 'a carrier along both edges' },
  pair: { name: 'Two parts on a shared carrier', plain: 'two parts per stroke on one shared carrier' },
  link: { name: 'Linked part to part', plain: 'parts linked to each other, no carrier' },
  single: { name: 'Blanked in one row', plain: 'one row cut from a skeleton' },
  double: { name: 'Blanked in two rows', plain: 'two interlocked rows cut from a skeleton' },
  cup1: { name: 'One row of cups', plain: 'one row, held by straps between straight edges' },
  cup2: { name: 'Two rows of cups', plain: 'two rows, held by straps between straight edges' },
};
// blanking a bent or drawn part leaves the forming to other machines
export const typeName = c => TYPES[c.type].name + (c.brake ? ', bent on a press brake' : c.press2 ? ', drawn in separate dies' : '');
export const MAXW = 500, MAXP = 400, MAXT = 6, tooThick = t => `${f(t, 2)} mm is thicker than the ${MAXT} mm a coil-fed progressive die usually takes`;

// ---------- the part as the strip sees it ----------
// outline of a face without the bites that holes across its bend lines take out of it: a design change can move
// such a hole away. lines: [start, direction, length] of the bend lines on this face
function whole(pts, lines) {
  for (const [p, d, len] of lines) {
    const v = pts.map(q => { const r = [q[0] - p[0], q[1] - p[1]], s = dot(r, d); return Math.abs(r[0] * d[1] - r[1] * d[0]) < 1e-3 && s > -1e-3 && s < len + 1e-3 ? s : null; }), on = [...v.keys()].filter(i => v[i] != null); if (on.length < 3) continue;
    const lo = Math.min(...on.map(i => v[i])), hi = Math.max(...on.map(i => v[i])), drop = new Set();
    // from one point on the line to the next: a bite, unless it runs from one end of the bend to the other
    on.forEach((i, k) => { const j = on[(k + 1) % on.length], a = Math.min(v[i], v[j]), b = Math.max(v[i], v[j]); if (a < lo + 1e-3 && b > hi - 1e-3) return; for (let m = (i + 1) % pts.length; m !== j; m = (m + 1) % pts.length) drop.add(m); });
    pts = pts.filter((_, i) => !drop.has(i));
  }
  return pts;
}
// side: true to turn the part over, false not to; left out, the rules below decide
export function stripPart(design, meas, t, side = null) {
  const an = design.an, outer = meas.shape.outer, polys = [...design.facePolys].map(([id, v]) => ({ id, kind: v.kind, pts: v.pts, A: Math.abs(G.area(v.pts)) }));
  const planar = polys.filter(p => p.kind === 'plane' && p.pts.length > 2), maxA = Math.max(...planar.map(p => p.A), 1e-9);
  const nb = new Map(planar.map(p => [p.id, []])); for (const b of design.bends) { nb.get(b.parentFace)?.push([b, b.childFace]); nb.get(b.childFace)?.push([b, b.parentFace]); }
  const walk = root => { const d = new Map([[root, []]]), q = [root]; while (q.length) { const x = q.shift(); for (const [b, y] of nb.get(x) || []) if (!d.has(y)) { d.set(y, [...d.get(x), b.id]); q.push(y); } } return d; };
  // tabs lanced inside a face and the two bends of an offset are made in one hit each, not one by one
  const lanced = new Set(meas.features.filter(x => x.kind === 'lance').map(x => x.bend)), zed = new Map(); meas.offsets.forEach((d, i) => { if (![d.a, d.b].some(id => zed.has(id) || lanced.has(id))) { zed.set(d.a, i); zed.set(d.b, i); } });
  // the face that stays flat: fewest bends in a row, then largest
  const cand = planar.filter(p => p.A >= 0.4 * maxA).map(p => { const d = walk(p.id); return { p, d, deep: Math.max(...[...d.values()].map(c => c.length)) }; }).sort((a, b) => a.deep - b.deep || b.p.A - a.p.A);
  const pick = cand[0] || { p: { id: an.baseFace, A: 0, pts: outer }, d: new Map([[an.baseFace, []]]), deep: 0 }, base = pick.p.id, chain = pick.d;
  const bends = design.bends.map(b => {
    const cp = chain.get(b.parentFace) || [], cc = chain.get(b.childFace) || [], fwd = cp.length <= cc.length, far = fwd ? b.childFace : b.parentFace, near = fwd ? b.parentFace : b.childFace;
    const line = fwd ? b.entry : b.exit, u = fwd ? b.u : [-b.u[0], -b.u[1]], moving = [...chain].filter(([, c]) => c.includes(b.id)).map(([id]) => id);
    const reach = Math.max(0, ...((design.facePolys.get(far) || { pts: [] }).pts.map(p => dot([p[0] - line[0][0], p[1] - line[0][1]], u) - b.BA)));
    return { id: b.id, near, far, p: line[0], dir: b.dir, u, len: Math.hypot(line[1][0] - line[0][0], line[1][1] - line[0][1]), BA: b.BA, ang: b.angle, R: b.R, K: b.K, up: b.direction === 'up', depth: Math.min(cp.length, cc.length), reach, moving, lance: lanced.has(b.id), z: zed.get(b.id) ?? null };
  });
  // burr side: cutting from above leaves the burr underneath, so most bends should go down; hems close from above
  const real = bends.filter(b => !b.lance), feats = featsOf(meas, bends, t), Lup = real.filter(b => b.up).reduce((s, b) => s + b.len, 0), Ldn = real.filter(b => !b.up).reduce((s, b) => s + b.len, 0), hem = real.filter(b => b.ang > 95);
  // a hole that is pierced after bending needs whole die steel around it, so the bend beside it should go up
  const beside = hem.length || !design.pafm ? [] : meas.holes.filter(h => design.pafm.has(h.id) && h.face === base).flatMap(h => (h.bends || []).filter(x => x.d < Math.max(3, 2 * t) + 1).map(x => real.find(b => b.id === x.bend))).filter(Boolean);
  const flip = side != null ? side : beside.length ? beside.filter(b => b.up).length < beside.length / 2 : hem.length ? hem.filter(b => !b.up).length > hem.length / 2 : real.length ? Lup > Ldn * 1.0001 : feats.filter(x => x.up).length > feats.length / 2;
  for (const x of feats) x.hi = x.up !== flip;
  // which face each edge of the outline belongs to
  const n = outer.length, eps = Math.min(0.05, t / 20), edgeFace = outer.map((a, i) => { const b = outer[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = [(a[0] + b[0]) / 2 - (b[1] - a[1]) / l * eps, (a[1] + b[1]) / 2 + (b[0] - a[0]) / l * eps]; const hit = polys.find(p => p.pts.length > 2 && G.inside(q, p.pts)); return hit ? (hit.kind === 'plane' ? hit.id : -2) : (polys.length > 1 ? -1 : base); });
  const part = { outer, edgeFace, base, baseArea: pick.p.A, chain, bends, feats, flip, late: beside.length > 0, hem: hem.length > 0, Lup, Ldn, holes: meas.holes, area: meas.area, c0: G.centroid(outer), faces: planar.length, deep: pick.deep, facePts: new Map(planar.map(p => [p.id, whole(p.pts, bends.flatMap(b => (b.near === p.id ? [[b.p, b.dir, b.len]] : b.far === p.id ? [[[b.p[0] + b.u[0] * b.BA, b.p[1] + b.u[1] * b.BA], b.dir, b.len]] : [])))])) };
  toolFit(part, t); return part;
}
// formed features as the strip needs them. up: the shape stands above the sheet, or a countersink opens downwards, so
// that its punch has to come from below; tall: how far it reaches beyond the sheet; pre: the hole it starts from
function featsOf(meas, bends, t) {
  const out = meas.features.filter(x => x.kind !== 'unknown').map(x => {
    const b = x.kind === 'lance' ? bends.find(q => q.id === x.bend) : null, a = b ? b.ang * D2R : 0;
    return { ...x, tall: x.kind === 'collar' ? x.over : b ? Math.max(0, (b.R + t) * (1 - Math.cos(Math.min(a, Math.PI / 2))) + b.reach * Math.sin(Math.min(a, Math.PI / 2)) - t) : x.h || 0, pre: x.kind === 'collar' ? preHole(x) : 0 };
  });
  for (const h of meas.holes) { const s = h.sink || h.bore; if (s && h.type === 'round') out.push({ id: 's' + h.id, kind: 'sink', hole: h.id, face: h.face, name: `Countersink of hole ${+String(h.id).replace(/\D/g, '') + 1}`, c: h.c, d: h.d, D: s.D, depth: s.depth, cone: h.sink ? h.sink.angle : 180, up: !s.onHost, tall: 0, pre: Math.round((h.d + s.D) / 2 * 20) / 20 }); }
  return out;
}
// rigid map from the flat pattern to the strip, before the shift into its station
const turner = (part, deg) => { const a = deg * D2R, c = Math.cos(a), s = Math.sin(a), k = part.flip ? -1 : 1, o = part.c0; return { pt: p => { const x = (p[0] - o[0]) * k, y = p[1] - o[1]; return [x * c - y * s, x * s + y * c]; }, vec: v => { const x = v[0] * k, y = v[1]; return [x * c - y * s, x * s + y * c]; } }; };
export function turned(part, deg) {
  const T = turner(part, deg); let P = part.outer.map(T.pt), ef = part.edgeFace; const n = P.length;
  if (part.flip) { P = P.slice().reverse(); ef = P.map((_, j) => part.edgeFace[((n - 2 - j) % n + n) % n]); }
  return { P, ef, bb: G.bbox(P), T };
}
// lowest outline point above every x, with the edge it belongs to
function under(Q, N = 240) {
  const { P, ef, bb } = Q, n = P.length, dx = bb.w / N, y = new Array(N).fill(Infinity), k = new Array(N).fill(-1);
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if (Math.abs(b[0] - a[0]) < 1e-9) continue; const lo = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - bb.x0) / dx - 0.5)), hi = Math.min(N - 1, Math.floor((Math.max(a[0], b[0]) - bb.x0) / dx - 0.5)); for (let j = lo; j <= hi; j++) { const x = bb.x0 + (j + 0.5) * dx, v = a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); if (v < y[j]) { y[j] = v; k[j] = i; } } }
  // exact end of a run: the corner where its last edge ends
  const end = (j, d) => { const g = bb.x0 + (j + (d > 0 ? 1 : 0)) * dx, i = k[j], a = P[i], b = P[(i + 1) % n], x = d > 0 ? Math.max(a[0], b[0]) : Math.min(a[0], b[0]); return Math.abs(x - g) < 1.5 * dx ? x : g; };
  return { y, face: k.map(i => (i < 0 ? -3 : ef[i])), dx, x0: bb.x0, N, end };
}
// distance a tab keeps from the bend next to it: a flange that goes down needs a pocket in the die, one that goes up does not
function bendGap(part, Q, face, q, R, t) {
  let best = null, bd = 1e9; for (const b of part.bends) { if (b.near !== face && b.far !== face) continue; const o = b.near === face ? 0 : b.BA, a = Q.T.pt([b.p[0] + b.u[0] * o, b.p[1] + b.u[1] * o]), e = Q.T.pt([b.p[0] + b.u[0] * o + b.dir[0] * b.len, b.p[1] + b.u[1] * o + b.dir[1] * b.len]), d = G.segDist(q, a, e); if (d < bd) { bd = d; best = b; } }
  return best && best.hi ? 2 * t : R.bend.v + (best ? Math.max(0, R.clr - best.R) : 0);
}
// where a tab can join the part from below: on the flat face, or on a flange that is bent last. keep: the tab of a die
// that is there already, which stays where it is as long as the edge is free there
function tabSite(part, Q, R, t, keep = null) {
  const U = under(Q), runs = []; let cur = null, far = null;
  for (let j = 0; j < U.N; j++) { const same = cur && U.face[j] === cur.face && Math.abs(U.y[j] - U.y[j - 1]) < U.dx * 1.4 + 1e-6; if (same) { cur.j1 = j; cur.y = Math.max(cur.y, U.y[j]); } else { if (cur) runs.push(cur); cur = { face: U.face[j], j0: j, j1: j, y: U.y[j] }; } }
  if (cur) runs.push(cur); const out = []; let best = 0;
  for (const r of runs) {
    if (r.face < 0) continue; const ch = part.chain.get(r.face); if (!ch || ch.length > 1) continue;
    const side = (j, d) => { const q = j + d; if (q < 0 || q >= U.N) return Math.max(1, R.over.v); if (U.y[q] < (d < 0 ? U.y[r.j0] : U.y[r.j1]) - 0.3) return R.slot.v; return U.face[q] !== r.face && Math.abs(U.y[q] - U.y[j]) < 1 ? bendGap(part, Q, r.face, [U.end(j, d), U.y[j]], R, t) : Math.max(1, R.over.v); };
    const x0 = U.end(r.j0, -1) + side(r.j0, -1), x1 = U.end(r.j1, 1) - side(r.j1, 1), room = x1 - x0; best = Math.max(best, room); if (room < R.tab.v - 1e-6) continue;
    const stay = !!keep && keep.x - keep.w / 2 > x0 - 1e-6 && keep.x + keep.w / 2 < x1 + 1e-6, wt = stay ? keep.w : Math.min(room, Math.max(R.tab.v, Math.min(30, 0.3 * Q.bb.w))), x = stay ? keep.x : Math.max(x0 + wt / 2, Math.min(x1 - wt / 2, 0)), L = r.y - Q.bb.y0 + R.slot.v; if (L > 2.5 * wt) { if (!far || L / wt < far.L / far.wt) far = { L, wt }; continue; }
    out.push({ x, w: wt, y: r.y, face: r.face, bend: ch.length ? ch[0] : null, len: L, off: Math.abs(x), stay });
  }
  out.sort((a, b) => (b.stay ? 1 : 0) - (a.stay ? 1 : 0) || (a.bend == null ? 0 : 1) - (b.bend == null ? 0 : 1) || a.off + a.len - b.off - b.len); return out[0] || { none: true, room: best, far };
}
// a straight link from one part to the next across the gap, on the flat face. keep: the link of a die that is there
// already. It stays, even when a tenth of its distance from the bend is lost
function linkSite(part, Q, R, t, least, keep = null) {
  const { P, ef, bb } = Q, N = 160, dy = bb.h / N, xr = new Array(N).fill(-Infinity), xl = new Array(N).fill(Infinity), er = new Array(N).fill(-1), el = new Array(N).fill(-1), n = P.length;
  for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if (Math.abs(b[1] - a[1]) < 1e-9) continue; const lo = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - bb.y0) / dy - 0.5)), hi = Math.min(N - 1, Math.floor((Math.max(a[1], b[1]) - bb.y0) / dy - 0.5)); for (let j = lo; j <= hi; j++) { const y = bb.y0 + (j + 0.5) * dy, x = a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]); if (x > xr[j]) { xr[j] = x; er[j] = i; } if (x < xl[j]) { xl[j] = x; el[j] = i; } } }
  const ok = j => ef[er[j]] === part.base && ef[el[j]] === part.base, end = (j, d) => { const g = bb.y0 + (j + (d > 0 ? 1 : 0)) * dy, e = [er[j], el[j]].map(i => (d > 0 ? Math.max(P[i][1], P[(i + 1) % n][1]) : Math.min(P[i][1], P[(i + 1) % n][1]))), y = d > 0 ? Math.min(...e) : Math.max(...e); return Math.abs(y - g) < 1.5 * dy ? y : g; }; let best = null, r0 = -1, room = 0;
  for (let j = 0; j <= N; j++) { if (j < N && ok(j)) { if (r0 < 0) r0 = j; continue; } if (r0 >= 0) { const m = (k, y) => bendGap(part, Q, part.base, [xr[k], y], R, t), e0 = end(r0, -1), e1 = end(j - 1, 1), y0 = e0 + (r0 > 0 ? m(r0, e0) : 1), y1 = e1 - (j < N ? m(j - 1, e1) : 1), h = y1 - y0; room = Math.max(room, h); if (h >= least - 1e-6 && (!best || h > best.room)) best = { room: h, y0, y1 }; } r0 = -1; }
  if (!best) return { none: true, room }; if (keep && keep.y - keep.w / 2 > best.y0 - 0.1 * R.bend.v && keep.y + keep.w / 2 < best.y1 + 0.1 * R.bend.v) return { y: keep.y, w: keep.w, bend: null, face: part.base }; const w = Math.min(best.room, Math.max(R.tab.v, least > R.tab.v ? R.pilot.v + 2 * R.land.v : 0, Math.min(30, 0.3 * bb.h))), y = Math.max(best.y0 + w / 2, Math.min(best.y1 - w / 2, 0)); return { y, w, bend: null, face: part.base };
}

// ---------- price of a layout ----------
// what the die consists of: read from the designed strip, or guessed from the part while angles are compared
export function contents(ctx, { D, out, nSt, forming }) {
  const { mat, t, part, draw } = ctx, sum = L => L.reduce((a, b) => a + b, 0);
  if (D) {
    const items = D.ops.flatMap(o => (o.items || []).map(i => ({ o, len: i.len }))), polys = D.ops.flatMap(cutsOf), box = polys.map(P => G.bbox(P)), dr = D.ops.filter(o => o.kind === 'draw'), kN = o => (o.Fpunch + o.hold) * D.parts.length;
    return { nSt: D.N, cuts: polys.map(P => G.perimeter(P)), bends: items.filter(x => !x.o.restrike).map(x => x.len), strikes: items.filter(x => x.o.restrike).map(x => x.len), draws: dr.flatMap(o => D.parts.map(() => o.stage.d)), forms: D.ops.filter(o => o.kind === 'shape').map(o => o.sub), cams: 0, pins: pinCount(D, mat, t), prog: true, F: D.F, big: Math.max(...box.map(q => q.w + q.h), 1), deep: Math.max(0, ...D.wins.filter(w => !w.up).map(w => w.h), ...(D.cup ? D.cup.list.map(q => q.H) : [])), high: Math.max(0, ...D.wins.filter(w => w.up).map(w => w.h)), second: D.second.length, at: dr.filter(o => !o.strike).map(o => ({ h: o.stage.H, kN: sum(dr.filter(q => !q.strike && q.stage.H >= o.stage.H - 1e-6).map(kN)) })), kJ: dr.length ? sum(dr.map(o => kN(o) * o.stage.H * (o.strike ? 0.05 : 0.65))) / 1000 : 0 };
  }
  const per = G.perimeter(part.outer), holes = part.holes.map(h => h.per), many = L => Array.from({ length: out }, () => L).flat(), cuts = many([per * (forming ? 0.7 : 1), ...(forming ? [per * 0.6, per * 0.4] : []), ...holes]), bends = forming ? many(part.bends.filter(b => !b.lance).map(b => b.len)) : [], cut = cutKN(mat, t, out * (per * 1.1 + sum(holes))), form = sum(bends.map(l => Mt.bendForce(mat, t, l, 5 * t, 'wipe') * 1.3)) / 1000, F = { cut, strip: 0.18 * cut, total: 1.18 * cut + form }, draws = draw && forming ? many(draw.stages.map(q => q.to)) : [];
  return { nSt, cuts, bends, strikes: [], draws, forms: many(part.feats.map(x => x.kind)), cams: 0, pins: cuts.filter(L => L / Math.PI >= limit('slug').must).length, prog: true, F, big: G.bbox(part.outer).w + G.bbox(part.outer).h, deep: forming ? (draw ? draw.H : Math.max(0, ...part.bends.filter(b => !b.lance).map(b => b.reach * Math.sin(Math.min(b.ang, 90) * D2R)))) : Math.max(0, ...part.feats.map(x => x.tall)), high: 0, second: 0, at: [], kJ: 0 };
}
// metal, press time, setting up every month's batch, the die spread over all parts, and forming outside the die.
// die: weight, size and spring pins of the die once it is drawn; without it they are estimated
export function layoutCost(ctx, o) {
  const { mat, t, rates: R, volume, area } = ctx, { p, W, out, forming, brake = 0, draws = 0, die = null } = o, kg = A => A * t * mat.rho * 1e-9, gross = kg(p * W) / out, net = kg(area), credit = R.scrapCredit != null && R.scrapCredit !== '' ? +R.scrapCredit : (SCRAP[mat.group] || 0.15), total = Math.max(1, volume * R.years), batch = Math.max(25, Math.min(20000, volume / 12));
  const x = contents(ctx, o), g = die || guessDie({ L: p * x.nSt, W, big: x.big, deep: x.deep, high: x.high, F: x.F, draws: x.draws.length }, mat, t), made = dieLines({ ...x, kg: g.kg, pins: g.pins ?? x.pins }, mat, t), need = { kN: x.F.total, L: g.bed[0], W: g.bed[1], H: g.shut, free: g.free, lift: g.lift ?? (forming ? x.deep + 2 : 3), t, p, form: forming, at: x.at, kJ: x.kJ }, P = quickPress(need, ctx.presses, +R.scale || 1), rate = R.press || P.rate, spm = P.spm, lines = made.lines.slice(); let tool = made.total * (ctx.fit || 1); for (const s of ctx.steps || []) { tool += s.v; lines.push({ name: s.name, v: s.v, how: 'for a tolerance' }); }
  const c = { mat: gross * mat.price - (gross - net) * mat.price * credit, press: 60 / spm * rate / 3600 / out, setup: 0, die: 0, after: 0 };
  // holes the die cannot pierce: a side cam in the die, or a drill afterwards, whichever is cheaper at this volume
  let by = null; if (x.second) { const cam = x.second * PRICES.cam * out; by = cam / total < x.second * PRICES.drill ? 'cam' : 'drill'; if (by === 'cam') { tool += cam; lines.push({ name: 'Side cams', v: cam, how: `${x.second * out} × ${cash(PRICES.cam)}, cheaper than drilling at this volume` }); } else c.after += x.second * PRICES.drill; } c.after += (ctx.drill || 0) * PRICES.drill + (ctx.after || 0);
  // work outside the die: bends on a press brake, or draws in dies of their own
  let hand = 0, change = 1.5 * rate, dies = 0; if (brake) { hand = (brake * 10 + 8 + 0.004 * ctx.diag) * R.brake / 3600; change += (0.25 + 0.08 * brake) * R.brake; c.after += hand + (0.25 + 0.08 * brake) * R.brake / batch; }
  if (draws) { const dr = ctx.draw, sm = Math.max(R.smallPress, quickPress({ kN: (dr.F + dr.BHF) / 1000, L: 0, W: 0, H: 0, free: 0, p: 200 }, ctx.presses, +R.scale || 1).rate); hand = (draws + 1) * 10 * sm / 3600; dies = dr.stages.reduce((s, q, i) => s + drawDie(q.to, dr.H, (i ? 0.6 : 1) * (dr.F + dr.BHF) / 1000, mat, t).total, 0) + blankDie(part72(dr.flangeD || dr.d), [], mat, t).total; change += 0.5 * (draws + 1) * sm; c.after += hand + 0.5 * (draws + 1) * sm / batch + dies / total; }
  c.setup = 1.5 * rate / batch; c.die = tool / total;
  return { ...c, total: c.mat + c.press + c.setup + c.die + c.after, tool, lines, dies, hand, change, spm, gross, net, rate, machine: P.press, pressOk: P.ok, need, kg: g.kg, by, second: x.second };
}
const part72 = d => Array.from({ length: 72 }, (_, i) => [d / 2 * Math.cos(i * Math.PI / 36), d / 2 * Math.sin(i * Math.PI / 36)]);

// ---------- the search ----------
// The geometry (pitch at every angle, tabs, station plans) does not depend on volume or prices, so it is kept:
// a new volume only prices the layouts again.
const MEM = new Map(), exact = x => JSON.stringify(x, (_, v) => (typeof v === 'number' ? Math.round(v * 1e3) : v)); // every number of a shape, to a thousandth
function memory(design, meas, mat, t, draw, own, side = null) {
  const r = x => Math.round(x * 1e4), key = [mat.id, r(t), exact(draw), meas.shape.outer.map(p => r(p[0]) + ',' + r(p[1])).join(';'), meas.holes.map(h => [h.id, h.type, r(h.c[0]), r(h.c[1]), r(h.A), exact(h.sink || h.bore || 0), exact((h.pts || []).slice(0, 3))].join(':')).join(';'), design.bends.map(b => [b.id, r(b.angle), r(b.R), r(b.BA), b.direction, b.entry.flat().map(r)].join(':')).join(';'), [...(design.pafm || [])].join(), [...(design.drill || [])].join(), [...(design.strike || [])].join(), JSON.stringify(own || 0), limitsKey(), exact(meas.features), side].join('|');
  let m = MEM.get(key); if (!m) { m = { part: stripPart(design, meas, t, side), geo: new Map(), pitch: new Map(), full: new Map(), row: null }; MEM.set(key, m); if (MEM.size > 12) MEM.delete(MEM.keys().next().value); } return m;
}
const kept = (map, key, make) => { if (!map.has(key)) map.set(key, make()); return map.get(key); };
// pick: the kind of layout the user chose, { type, deg } to lay the part exactly as an existing die does, or that with
// only: true to try nothing else. die: that existing die, whose pitch and stations are kept wherever the part allows it;
// it also says which side of the part is up and at which angle it lies
export function planStrip({ design, meas, mat, t, volume, rates, draw = null, pick = null, presses = null, own = null }) {
  let want = pick && typeof pick === 'object' ? pick : pick ? { type: pick, deg: null } : null, mem = memory(design, meas, mat, t, draw, own); if (want && want.die) { const s = want.die.sits(mem.part); want = { ...want, deg: s.deg, only: true }; if (s.flip !== mem.part.flip) mem = memory(design, meas, mat, t, draw, own, s.flip); }
  const one = want && want.only ? want : null, part = mem.part, form = part.bends.some(b => !b.lance), mr = G.minRect(part.outer), ctx = { mat, t, rates, volume, part, draw, presses, own, area: part.area, diag: Math.hypot(mr.w, mr.h), drill: (design.drill ? design.drill.size : 0), after: afterCost(design.after), steps: design.steps || [] }, R0 = stripRules(mat, t, Math.max(mr.w, mr.h));
  ctx.strokes = Math.max(1, meas.strokes.length - meas.offsets.length + design.bends.filter(b => b.angle > 165).length); const lim = { par: Mt.bendLimits(mat, t, true).Rmin, per: Mt.bendLimits(mat, t, false).Rmin }, groups = new Set(part.bends.filter(b => !b.lance).map(b => (b.z != null ? `z${b.z}` : `${b.up}|${b.depth}|${Math.round(((Math.atan2(b.dir[1], b.dir[0]) / D2R + 360) % 180) / 5) % 36}`))).size;
  if (t > MAXT) return { kind: draw ? 'cup' : form ? 'form' : 'flat', part, scan: {}, best: {}, list: [], win: null, auto: null, lim, tried: 0, groups, crashed: [], ctx, t, mat, draw, fail: tooThick(t) };
  const guess = { flat: 2, form: 1 + 2 + 1 + groups + 1, cup: draw ? 2 + draw.stages.length + 3 : 0 }, scan = {}, all = [], isFlat = type => type === 'single' || type === 'double';
  // a bend along the grain is ruled out below the minimum radius and costs a caution up to 1.5 times that radius
  const grain = deg => { const T = turner(part, deg); let bad = 0, risk = 0; for (const b of part.bends) { if (Math.abs(T.vec(b.dir)[0]) <= Mt.ALONG) continue; if (b.R < lim.par - 1e-6 && b.R >= lim.per - 1e-6) bad++; else if (b.R < 1.5 * lim.par) risk++; } return { bad, risk }; }, cracks = g => (g.bad ? `${g.bad} bend${g.bad > 1 ? 's' : ''} would run along the grain below the minimum radius ${f(lim.par, 2)} mm` : null);
  // a caution makes a layout harder to run; its share is added to the price before the layouts are ranked
  const sag = (h, w) => 1.5 * mat.rho * 1e-9 * 9.81 * h ** 4 / (mat.E * 1000 * t * t) * w;
  const cautions = c => {
    const L = []; if (c.grain) L.push({ id: 'grain', add: 0.05 * c.grain, text: `${c.grain} bend${c.grain > 1 ? 's run' : ' runs'} along the grain with a radius near the minimum` });
    const ft = [c.tab, c.tab2].filter(T => T && T.bend != null).length; if (ft) L.push({ id: 'tab', add: 0.15 * ft, text: `${ft > 1 ? 'both tabs sit on flanges' : 'the tab sits on a flange'}, so the last bend is made on a part that is already cut free` });
    if ((c.type === 'one' || c.type === 'pair') && c.tab && !c.tab.none) { const b = turned(part, c.deg).bb, d = sag(b.h, b.w / c.tab.w); if (d > t) L.push({ id: 'sag', add: 0.15, text: `the part hangs on one tab and sags about ${f(d)} mm at its free end` }); }
    if (c.deg % 90) L.push({ id: 'tilt', add: 0.01, text: 'a tilted part is harder to grind punches for' }); return L;
  };
  const price = (c, nSt) => { c.cost = layoutCost(ctx, { p: c.p, W: c.W, out: c.out, nSt, forming: !isFlat(c.type), D: c.detail || null, brake: c.brake ? ctx.strokes : 0, draws: c.press2 ? draw.stages.length : 0 }); c.util = c.out * part.area / (c.p * c.W); c.cautions = c.cautions || cautions(c); c.score = c.cost.total * (1 + c.cautions.reduce((s, x) => s + x.add, 0)); };
  const hard = Mt.hemTooHard(mat, t, design.bends), add = (type, deg, o) => { const c = { type, deg, brake: isFlat(type) && form, press2: isFlat(type) && !!draw, ...o }; if (c.brake && hard) c.why = c.why || hard; if (!c.why && (c.W > MAXW || c.p > MAXP)) c.why = c.W > MAXW ? `strip ${f(c.W, 0)} mm wide, the limit is ${MAXW} mm` : `pitch ${f(c.p, 0)} mm, the limit is ${MAXP} mm`; c.ok = !c.why; if (c.p) { price(c, isFlat(type) ? guess.flat : draw ? guess.cup : guess.form); c.est = c.score; } (scan[type] = scan[type] || []).push(c); all.push(c); return c; };
  const span0 = Math.max(G.bbox(part.outer).w, G.bbox(part.outer).h), st = Math.max(0.05, span0 / 260);

  if (draw) { const none = draw.flangeD ? null : 'a cup without a flange leaves no edge to hold it on the strip'; for (const rows of [1, 2]) { const z = cupStrip(draw.Dblank, R0, rows); add('cup' + rows, 0, { p: z.p, W: z.W, out: rows, why: none }); } }
  else if (form) {
    // pilots of a linked strip: holes in the flat face first; without them, or when a wide strip has only one, the link carries one
    const holes = basePilots(part, R0), linkP = R0.pilot.v + 2 * R0.strip, need1 = holes ? R0.tab.v : Math.max(R0.tab.v, linkP);
    const geo = deg => kept(mem.geo, deg, () => { const Q = turned(part, deg); return { Q, g: grain(deg), tab: tabSite(part, Q, R0, t), link: linkSite(part, Q, R0, t, need1) }; }), pitch = deg => kept(mem.pitch, 'f' + deg % 180, () => step(minPitch(geo(deg % 180).Q.P, R0.slot.v, st), 0.1));
    const noTab = T => T.far ? `the tab to the nearest free edge would be ${f(T.far.L, 0)} mm long and only ${f(T.far.wt, 0)} mm wide, too weak to hold the part` : `no edge of the flat face is free for a ${f(R0.tab.v)} mm tab${T.room > 0 ? ` (room ${f(Math.max(0, T.room))} mm)` : ''}`, car = R0.carrier.v, gs = R0.slot.v, tr = R0.trim.v;
    for (let deg = one ? one.deg : 0; deg < (one ? one.deg + 1 : 360); deg += 2) {
      const { Q, g, tab } = geo(deg), p = pitch(deg), h = Q.bb.h, bad = part.no || cracks(g);
      add('one', deg, { p, W: step(car + gs + h + tr, 0.1), out: 1, tab, grain: g.risk, why: bad || (tab.none ? noTab(tab) : null) });
      add('pair', deg, { p, W: step(2 * (tr + h + gs) + car, 0.1), out: 2, tab, grain: g.risk, why: bad || (tab.none ? noTab(tab) : null) });
      if (deg >= 180 && !one) continue;
      const tab2 = geo(deg + 180).tab; add('two', deg, { p, W: step(2 * (car + gs) + h, 0.1), out: 1, tab, tab2, grain: g.risk, why: bad || (tab.none ? noTab(tab) : tab2.none ? noTab(tab2) : null) });
      const L = geo(deg).link, Wl = step(h + 2 * tr, 0.1), both = !!holes && holes.ids.length < 2 && Wl > 60 && !L.none && L.w >= linkP - 1e-6, need = holes && !both ? 0 : linkP, pl = Math.max(p, L.none ? p : step(Q.bb.w + need, 0.1)); add('link', deg, { p: pl, W: Wl, out: 1, tab: L.none ? null : L, link: true, direct: holes, both, grain: g.risk, why: bad || (L.none ? `the flat face has no free edges facing the next part${L.room > 0 ? ` (room ${f(L.room)} mm, ${f(need1)} mm needed${need1 > R0.tab.v ? ' for the pilot in the link' : ''})` : ''}` : null) });
    }
  }
  // cutting the blank out whole is always possible; bends or draws are then made elsewhere
  const wr = webRules(t, 60, span0), w2 = webRules(t, 200, span0), dia = directPilots(part, t), band0 = R0.pilot.v + 2 * R0.land.v, round = !!draw; // the die needs steel between the pilot and the opening for the blank
  for (const deg of one ? (one.type === 'single' ? [one.deg] : []) : Array.from({ length: round ? 1 : 90 }, (_, i) => 2 * i)) { const Q = turned(part, deg), { web, p } = kept(mem.pitch, 'b' + deg, () => { let web = wr.web.v, p = step(minPitch(Q.P, web, st), 0.1); if (p >= 64) { web = w2.web.v; p = step(minPitch(Q.P, web, st), 0.1); } return { web, p }; }), e = webRules(t, p, Q.bb.h).edge.v, extra = dia ? 0 : Math.max(0, band0 - e); const g = grain(deg); add('single', deg, { p, W: step(Q.bb.h + 2 * e + extra, 0.1), out: 1, web, edge: e, band: extra ? band0 : e, direct: dia, grain: g.risk, why: cracks(g) }); } // bent later, but the strip decides the grain
  const long = Math.max(mr.w, mr.h); if (long > most('blank')) for (const c of scan.single || []) Object.assign(c, { ok: false, why: `the blank is ${f(long, 0)} mm long, one blanking die takes up to ${most('blank')} mm` }); // the same limit as for a blanking die on its own
  const o2 = long > most('blank') || (one && one.type !== 'double') ? {} : mem.row || (mem.row = optimiseStrip(turned(part, 0).P, { bridge: w2.web.v, edge: 0, twoRow: true, angles: round ? [0] : null })), d2 = o2.double;
  if (d2) { const e = webRules(t, d2.p, d2.H).edge.v, extra = dia ? 0 : Math.max(0, band0 - e); const g = grain(d2.deg); add('double', d2.deg, { p: step(d2.p, 0.1), W: step(d2.H + 2 * e + extra, 0.1), out: 2, web: w2.web.v, edge: e, band: extra ? band0 : e, direct: dia, row: d2.rows[1], grain: g.risk, why: cracks(g) }); }

  // the cheapest angle of every kind is then designed in full, with its real number of stations;
  // when its tools do not fit, the next clearly different angle is tried
  const env = { part, mat, t, ctx, lim, design, meas, cup: draw, turned, own }, best = {}, done = [];
  // the same layout in a die that is there: its pitch, its place for the part and its tabs; then without that place
  const inDie = (c, die) => { const Q = turned(part, c.deg), at = die.lies(part, c.deg), q = { ...c, p: die.p, die }; if (c.link) q.tab = linkSite(part, Q, R0, t, c.direct ? R0.tab.v : Math.max(R0.tab.v, R0.pilot.v + 2 * R0.strip), at.tab); else if (c.tab && !c.tab.none) { q.tab = tabSite(part, Q, R0, t, at.tab); if (c.tab2) q.tab2 = tabSite(part, turned(part, c.deg + 180), R0, t, die.lies(part, c.deg, true).tab2); } return [{ ...q, dx: at.dx }, q]; };
  const crashed = []; // a fault of the app, not of the part: the tests look at it
  for (const [k, L] of Object.entries(scan)) {
    if (one && k !== one.type) continue; const ok = L.filter(c => c.ok).sort((a, b) => a.score - b.score), tryList = []; for (const c of ok) { if (tryList.length === 4) break; if (tryList.every(q => Math.min(Math.abs(q.deg - c.deg), 360 - Math.abs(q.deg - c.deg)) >= 30)) tryList.push(c); }
    if (want && want.deg != null && k === want.type) { const c = ok.find(c => c.deg === want.deg); if (c) tryList.unshift(...tryList.splice(0).filter(q => q !== c)), tryList.unshift(c); if (c && want.die && c.p <= want.die.p + 1e-6) tryList.splice(0, 1, ...inDie(c, want.die)); }
    best[k] = tryList[0] || L.slice().sort((a, b) => (a.score ?? 1e9) - (b.score ?? 1e9))[0];
    for (const c of tryList) {
      try { const K = kept(mem.full, `${c.type}|${c.deg}|${c.p}|${c.W}|${c.die ? c.die.key : ''}|${c.dx ?? ''}`, () => { try { const D = designStations(c, env); D.proof = proveStrip(D, part, D.cup ? draw.holes : part.holes); if (!D.proof.ok) { const x = D.proof.items.find(q => !q.ok); throw new No(`the strip failed its own check: ${FAILED[x.id]} (${x.v})`); } return { D }; } catch (e) { return { e }; } }); if (K.e) throw K.e; const D = K.D; c.detail = D; c.W = D.W; c.p = D.p; c.nSt = D.N; if (D.lift > LIFT.good) c.cautions = [...(c.cautions || cautions(c)).filter(x => x.id !== 'lift'), { id: 'lift', add: 0.05, text: `the strip jumps ${f(D.lift, 0)} mm in every stroke, more than the usual ${LIFT.good} mm` }]; if (c.W > MAXW || c.p > MAXP) throw new No(`with room for the tools the strip is ${f(c.W, 0)} × ${f(c.p, 0)} mm, beyond ${MAXW} × ${MAXP} mm`); price(c, D.N); if (!c.cost.pressOk) { c.cautions = [...c.cautions.filter(x => x.id !== 'press'), { id: 'press', add: 0.25, text: `no press in the list takes this die (${f(c.cost.need.L, 0)} × ${f(c.cost.need.W, 0)} mm, ${f(c.cost.need.kN / 9.81, 0)} t)` }]; price(c, D.N); } best[k] = c; done.push(c); break; }
      catch (e) { c.ok = false; c.way = e.way || null; c.why = e instanceof No ? e.message : 'the cuts could not be laid out'; if (!(e instanceof No)) crashed.push(`${c.type} ${c.deg}°: ${e.message}`); }
    }
  }
  done.sort((a, b) => a.score - b.score); const win = (want && done.find(c => c.type === want.type)) || done[0] || null;
  const res = { kind: draw ? 'cup' : form ? 'form' : 'flat', part, scan, best, list: done, win, auto: done[0] || null, lim, tried: all.length, groups, crashed, ctx, t, mat, draw, laid: want && want.die ? want.deg : null };
  if (win) { res.rules = win.detail.rules; res.reasons = reasons(res); } else res.fail = [best.single, ...Object.values(best)].map(c => c && c.why).find(Boolean) || 'no layout fits'; return res;
}
// a hole that changes later, by a countersink or because it lies in an emboss, cannot line up the strip
const steady = (part, h) => !part.feats.some(x => x.hole === h.id || (x.ring && G.inside(h.c, x.ring)));
// round holes good enough to pilot in: two far apart
function directPilots(part, t) {
  const H = part.holes.filter(h => h.type === 'round' && h.d >= Math.max(3, 2 * t) - 1e-6 && steady(part, h)); let b = null;
  for (let i = 0; i < H.length; i++) for (let j = i + 1; j < H.length; j++) { const d = Math.hypot(H[i].c[0] - H[j].c[0], H[i].c[1] - H[j].c[1]); if (!b || d > b.d + 1e-6) b = { d, ids: [H[i].id, H[j].id], dia: Math.min(H[i].d, H[j].d) }; }
  const mr = G.minRect(part.outer); return b && b.d >= 0.4 * Math.max(mr.w, mr.h) ? b : null;
}
const basePilots = (part, R) => { const H = part.holes.filter(h => h.type === 'round' && h.d >= Math.max(3, R.pilot.v * 0.6) && h.face === part.base && steady(part, h)); if (!H.length) return null; const s = H.sort((a, b) => b.d - a.d)[0], far = h => Math.hypot(h.c[0] - s.c[0], h.c[1] - s.c[1]), e = H.filter(h => h !== s).sort((a, b) => far(b) - far(a))[0]; return e && far(e) >= 30 ? { ids: [s.id, e.id], dia: Math.min(s.d, e.d), d: far(e) } : { ids: [s.id], dia: s.d }; };

// ---------- the reasoning in words ----------
const usd = cash;
function reasons(L) {
  const { win: w, part: P, mat, lim, list } = L, D = w.detail, out = [], add = (q, a, how, src) => out.push({ q, a, how, src }), n = L.scan[w.type].length;
  if (L.kind === 'form' && D.kind === 'form') {
    add('Which face stays flat?', `The ${P.faces > 1 ? 'largest face that keeps every bend one step away' : 'only face'} (${Math.round(P.baseArea).toLocaleString('en')} mm²).`, P.deep > 1 ? 'Some flanges sit behind two bends; the outer one is bent first.' : 'Every flange is one bend away, so nothing already bent has to move again.');
    add('Which side is up?', P.flip ? 'The part is turned over.' : 'As drawn.', P.hem ? 'A hem is pressed flat from above, so it has to fold upwards.' : P.late ? 'The bend beside the hole that is pierced last then goes up, so the die plate keeps its full steel around that hole.' : `${f(Math.max(P.Lup, P.Ldn), 0)} mm of ${f(P.Lup + P.Ldn, 0)} mm bend length then goes down. Cutting from above leaves the burr underneath, which is the inside of a downward bend, where the metal is squeezed instead of stretched.`);
  }
  if (D.kind === 'form') {
    const g = P.bends.filter(b => Math.abs(turner(P, w.deg).vec(b.dir)[0]) <= Mt.ALONG).length; const need = r => (r > 0.005 ? `a radius of ${f(r, 2)} mm` : 'no minimum radius');
    add('Why this angle?', `${w.deg}° gives the lowest cost of ${n} angles tried.`, `${g === P.bends.length ? (g > 1 ? 'All bends stay' : 'The bend stays') : `${g} of ${P.bends.length} bends stay`} at least 40° away from the rolling direction. Along it ${mat.short} needs ${need(lim.par)}, across it ${need(lim.per)}.`);
  } else if (D.kind === 'flat') add('Why this angle?', n > 1 ? `${w.deg}° gives the lowest cost of ${n} angles tried.` : L.draw ? 'A round blank is the same at every angle.' : `At ${w.deg}° the two rows fit into each other best.`, `Pitch ${f(w.p)} mm × width ${f(w.W)} mm uses ${f(w.util * 100, 0)} % of the strip.`);
  const nx = list.find(c => c.type !== w.type); if (nx) add(w === L.auto ? 'Why this carrier?' : 'How does your choice compare?', `${typeName(w)}: ${usd(w.cost.total)} per part, with an estimated die.`, `${nx.score < w.score ? 'Cheaper' : 'Next best'} is “${typeName(nx).toLowerCase()}” at ${usd(nx.cost.total)}. ${versus(w, nx)}`);
  for (const T of D.tabs.slice(0, 1)) add('Where does the tab sit?', T.bend != null ? `On the flange of bend ${T.bend + 1}.` : T.link ? 'Between the flat faces of two parts.' : 'On the flat face.', T.bend != null ? 'No edge of the flat face can be reached from the carrier. That flange is therefore cut free and bent in the last station.' : `${f(T.w)} mm wide, as close to the middle of the part as the bends allow, so the part does not swing on the strip.`);
  if (D.cup) add('Why so many slots?', 'They let the blank shrink and keep the strip straight.', `The blank goes from Ø${f(D.cup.db)} to Ø${f(2 * D.cup.Rf)} mm while the cup is drawn. The hourglass slots free its edge. The slots beside the strip edges leave narrow straps, which are pulled in by ${f(D.cup.shift)} mm and stretch by ${f(D.cup.ext * 100)} %. The edges stay straight, so the pitch stays true and the pilots work in every station.`);
  if (D.pilots[0]) add('Where are the pilots?', D.pilots[0].hole ? 'In holes of the part.' : D.flat ? 'In the skeleton.' : 'In the carrier.', D.cup ? 'They sit in the straight edges, so they line the strip up in every station. The cup itself also sits in the die and finds the position.' : D.pilots[0].hole ? 'They are round, large enough and far apart, so no extra strip is needed.' : 'The part’s own holes are not touched, so their size and edge stay as pierced.');
  add('Why this order of stations?', ...order(P, D));
  // the small hole of a collar is cut from above: a collar that goes up is pulled by a punch that meets the burr, one that goes down has it outside
  const C = (P.feats || []).filter(x => x.kind === 'collar'), down = C.filter(x => !x.hi), much = Math.max(0, ...down.map(x => (isFinite(x.stretch) ? x.stretch - 1 : 0)));
  if (C.length) add('Where is the burr of a collar?', !down.length ? 'Inside, where its punch runs over it.' : down.length === C.length ? 'Outside, on its rim.' : 'Outside on those that go down, inside the others.', `The small hole is cut from above, so its burr lies underneath. ${down.length ? `A collar that is pulled down then has it on the outside, where the rim stretches most${much > 0.005 ? `, here by ${f(much * 100, 0)} %` : ''}.` : 'The punch pulls the collar up from below, so the outside of the rim, which stretches most, is free of it.'} In tests on DP590 punched holes stretched up to 20 % further with the burr towards the punch.${down.length ? ' If the rim cracks at the try-out, have the edge of the small hole pressed flat before the collar is pulled.' : ''}`, ['burrtest', 'burrside']);
  const gap = D.flat ? D.rules.web : D.rules.slot; add('Why this pitch?', D.p >= D.w - 0.05 ? `${f(D.p)} mm = part ${f(D.w)} mm + ${f(D.p - D.w)} mm.` : `${f(D.p)} mm. The parts are ${f(D.w)} mm long and reach ${f(D.w - D.p)} mm into each other.`, D.flat ? gap.why : `${gap.why} ${gap.sub}.`, gap.src); return out;
}
function order(P, D) {
  if (D.cup) return ['Slots, draws, sizing, holes, then the trim.', 'The slots come first, so that the blank can shrink while it is drawn. The holes wait until the cup has its shape, because drawing would pull them out of round. The flange is cut last: until then it holds the cup on the strip.', ['own']];
  if (D.flat) return ['Pilots and holes, then the blank.', 'The strip still holds the part while its holes are pierced, so they sit exactly where the pilots put them. The part drops out of the last station.', ['afshari']];
  const B = D.ops.filter(o => o.kind === 'form').flatMap(o => o.items), along = B.some(b => Math.abs(b.dir[0]) > 0.707), across = B.some(b => Math.abs(b.dir[0]) <= 0.707), holes = D.ops.some(o => o.kind === 'pierce');
  return [`${holes ? 'Holes, cuts' : 'Cuts'}, bends, then the cut-off.`, [holes ? 'Holes are cleanest in flat metal, and an edge has to be free before it can be bent.' : 'An edge has to be free before it can be bent.', P.deep > 1 ? 'The bends farthest from the flat face come first, so no tool has to reach around a flange that is already bent.' : '', along && across ? 'Bends across the feed come before bends along it, which need more room for their tools.' : '', 'The cut-off is last, because the strip has to carry the part.'].filter(Boolean).join(' '), ['yang']];
}
// what makes b dearer than a
export function versus(a, b) {
  const d = { mat: b.cost.mat - a.cost.mat, press: b.cost.press - a.cost.press, die: b.cost.die - a.cost.die, after: b.cost.after - a.cost.after }, k = Object.keys(d).sort((x, y) => Math.abs(d[y]) - Math.abs(d[x]))[0], v = Math.abs(d[k]);
  const what = { mat: `strip metal: ${f(a.p * a.W / a.out / 100, 0)} against ${f(b.p * b.W / b.out / 100, 0)} cm² per part`, press: `press time: ${f(a.cost.spm * a.out, 0)} against ${f(b.cost.spm * b.out, 0)} parts a minute`, die: a.nSt === b.nSt && a.out === b.out ? `die size: ${f(a.p, 0)} × ${f(a.W, 0)} against ${f(b.p, 0)} × ${f(b.W, 0)} mm per station` : `die cost: ${a.nSt ?? '-'} against ${b.nSt ?? '-'} stations${a.out !== b.out ? `, ${b.out} part${b.out > 1 ? 's' : ''} per stroke` : ''}`, after: 'work outside the die' }[k];
  const extra = c => c.cautions.reduce((s, x) => s + x.add, 0), tail = b.cost.total < a.cost.total && b.score >= a.score ? ` It costs less but ranks lower: ${b.cautions.map(x => x.text).join('; ')} (+${f((extra(b)) * 100, 0)} %).` : ''; return `Main difference, ${what} (${cash(v)} ${d[k] >= 0 ? 'more' : 'less'}).${tail}`;
}
