// Progressive die set, designed from the chosen strip: plates, punches, die openings, bending and drawing
// tools, pilots, strip lifters, springs, guides and screws. Every part is an exact solid and carries the
// rule that sized it. The tool is modelled closed: the strip lies on the die face, z = 0 … t.
import { G } from './geom2d.js';
import * as Mt from './materials.js';
import { frame, prism, revolve, profile, foldSheet, meshVolume, build, outside, drill, WORLD } from './brep.js';
import { rectLoop, roundRect, circleLoop, polyLoop, reverseLoop, loopPts, offsetLoop, growLoop, difference } from './loops.js';
import { say, up, step, clearance, pressFor, fmtN as f, PLATES, PUNCH_L } from './tooling.js';
import { cutsOf, move, stripShape, bendsAt, flangeBoxes, pocketPoly, disc } from './stations.js';
import { Plate, toLoop } from './plates.js';
import * as H from './hardware.js';
import { tessellate } from './tess.js';

const D2R = Math.PI / 180, dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const at = (x, y, z = 0) => ({ o: [x, y, z], x: [1, 0, 0], z: [0, 0, 1] });
export const COLOR = { shoe: '#7f8b9b', plate: '#b4bdc9', strip: '#8fb3dc', stripper: '#c9ced6', cut: '#d9822b', bend: '#c2571a', draw: '#c2571a', pilot: '#3f9b6b', guide: '#dfe3e8', screw: '#565d68', lifter: '#6f9f8a' };
// smallest second moment of area of an outline
export function leastI(P) { const [cx, cy] = G.centroid(P); let a = 0, x = 0, y = 0, xy = 0; for (let i = 0, n = P.length; i < n; i++) { const p = [P[i][0] - cx, P[i][1] - cy], q = [P[(i + 1) % n][0] - cx, P[(i + 1) % n][1] - cy], c = p[0] * q[1] - q[0] * p[1]; a += c / 2; x += (p[1] ** 2 + p[1] * q[1] + q[1] ** 2) * c / 12; y += (p[0] ** 2 + p[0] * q[0] + q[0] ** 2) * c / 12; xy += (p[0] * q[1] + 2 * p[0] * p[1] + 2 * q[0] * q[1] + q[0] * p[1]) * c / 24; } const s = Math.sign(a); return { A: a * s, I: ((x + y) / 2 - Math.sqrt(((x - y) / 2) ** 2 + xy ** 2) * s) * s }; }
// points inside an outline with the most metal around them, for screws: [{ x, y, r }]
function deepSpots(P, need, far) {
  const b = G.bbox(P), s = Math.max(0.8, Math.max(b.w, b.h) / 60), all = []; for (let x = b.x0 + s / 2; x < b.x1; x += s) for (let y = b.y0 + s / 2; y < b.y1; y += s) if (G.inside([x, y], P)) { const r = G.distToPoly([x, y], P); if (r >= need) all.push({ x, y, r }); }
  if (!all.length) return []; const [cx, cy] = G.centroid(P), top = Math.max(...all.map(q => q.r)), good = all.filter(q => q.r >= Math.min(top, need + 1.5)), one = all.slice().sort((a, c) => c.r - a.r || Math.hypot(a.x - cx, a.y - cy) - Math.hypot(c.x - cx, c.y - cy))[0];
  let pair = null; for (const a of good) for (const c of good) { const d = Math.hypot(a.x - c.x, a.y - c.y); if (d >= far && (!pair || d > pair.d + 1e-6)) pair = { a, c, d }; } if (!pair) return [one];
  const out = [pair.a, pair.c], n = Math.floor(pair.d / 120); for (let i = 1; i <= n; i++) { const x = pair.a.x + (pair.c.x - pair.a.x) * i / (n + 1), y = pair.a.y + (pair.c.y - pair.a.y) * i / (n + 1), q = good.slice().sort((m, k) => Math.hypot(m.x - x, m.y - y) - Math.hypot(k.x - x, k.y - y))[0]; if (q && out.every(z => Math.hypot(z.x - q.x, z.y - q.y) > 30)) out.push(q); } return out;
}
// outline made smaller all round by d
function shrink(L, d) { const o = offsetLoop(L, -d); if (o) return o; const P = loopPts(L, 0.1), bars = []; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-7) continue; const nx = (b[1] - a[1]) / l * d, ny = -(b[0] - a[0]) / l * d; bars.push([[[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]], [disc(a, d, 16)]); } const g = difference([[P]], bars).sort((a, b) => Math.abs(G.area(b[0])) - Math.abs(G.area(a[0])))[0]; return toLoop(g[0]); }

// ---------- shape of the bending tools, in the plane across the bend ----------
// s runs across the bend from its start line, h into the tool that holds the inside radius
const line = (a, b) => ({ a, b }), arc = (a, b, c, r, ccw) => ({ a, b, c, r, ccw });
const shut = P => { const o = []; for (const q of P) if (!o.length || Math.hypot(q[0] - o[o.length - 1][0], q[1] - o[o.length - 1][1]) > 1e-6) o.push(q); return o; };
function bendShape(i, t, spring) {
  const { R, bd, out, ang } = i, a = ang * D2R, gap = 1.05 * t, sin = Math.sin(a), cos = Math.cos(a), rel = Math.max(1, Math.min(5, spring)) * D2R;
  if (i.mode === 'close') { // closes a flange that already stands: a slanted face, or a flat one for a hem
    const flat = ang > 165, T0 = [(R + t) * sin, t + R - (R + t) * cos], B = [T0[0] + (i.web + 2) * cos, T0[1] + (i.web + 2) * sin], k = flat ? 0 : Math.min((T0[1] - t - 0.5) / sin, (out - T0[0]) / -cos), A = [T0[0] - k * cos, T0[1] - k * sin], low = flat ? 2 * t + 2 * R : A[1];
    return { kind: 'close', low, high: 0, s0: flat ? -bd : B[0], s1: out, outer: top => (flat ? polyLoop([[-bd, low], [out, low], [out, top], [-bd, top]]) : polyLoop(shut([B, A, [out, A[1]], [out, top], [B[0], top]]))), inner: null };
  }
  if (i.mode === 'block') { // matched blocks along both faces of the sheet
    const T1 = [R * sin, R - R * cos], T2 = [(R + t) * sin, R - (R + t) * cos], slope = (T, s) => T[1] + (s - T[0]) / cos * sin, e1 = slope(T1, out);
    return { kind: 'block', reach: e1, deep: slope(T2, out), s0: -bd, s1: out,
      inner: dep => { const L = [line([-bd, 0], [0, 0])]; if (R > 1e-3) L.push(arc([0, 0], T1, [0, R], R, true)); L.push(line(T1, [out, e1]), line([out, e1], [out, dep]), line([out, dep], [-bd, dep]), line([-bd, dep], [-bd, 0])); return L; },
      outer: (top, s1 = out) => [line([-bd, -top], [s1, -top]), line([s1, -top], [s1, slope(T2, s1)]), line([s1, slope(T2, s1)], T2), arc(T2, [0, -t], [0, R], R + t, false), line([0, -t], [-bd, -t]), line([-bd, -t], [-bd, -top])] };
  }
  const wp = out - R - gap, rn = Math.max(1, Math.min(10, 3 * t, 0.6 * wp)), deep = R + 2 * t + rn;
  return { kind: 'wipe', rn, deep, gap, rel: rel / D2R, s0: R + gap, s1: out, wp,
    // nose with the inside radius; the wall behind it leans back so the flange can be bent past 90°
    inner: (dep, other = null) => {
      const w = Math.tan(rel) * (dep - R), L = other ? [line([-other.back, 0], [0, 0])] : [line([-bd, 0], [0, 0])]; if (R > 1e-3) L.push(arc([0, 0], [R, R], [0, R], R, true)); L.push(line([R, R], [R - w, dep]));
      if (!other) { L.push(line([R - w, dep], [-bd, dep]), line([-bd, dep], [-bd, 0])); return L; }
      const Ro = other.R, x = -other.back, w2 = Math.tan(rel) * (dep - Ro); L.push(line([R - w, dep], [x - Ro + w2, dep]), line([x - Ro + w2, dep], [x - Ro, Ro])); if (Ro > 1e-3) L.push(arc([x - Ro, Ro], [x, 0], [x, Ro], Ro, true)); return L;
    },
    // wiping tool, q counted from its tip
    outer: (len, s1 = out) => [line([R + gap + rn, 0], [s1 - 1, 0]), line([s1 - 1, 0], [s1, 1]), line([s1, 1], [s1, len]), line([s1, len], [R + gap, len]), line([R + gap, len], [R + gap, rn]), arc([R + gap, rn], [R + gap + rn, 0], [R + gap + rn, rn], rn, true)] };
}

// ---------- the die set ----------
const ENTRY = 1.5, HEADH = H.HEAD;
// the lower shoe grows until it sags less than half the cutting clearance
export function dieSet(L) { let T = null; for (const h of [0, ...PLATES.filter(x => x >= 40), 125, 160]) { if (T && h <= T.lev.Hl) continue; const Q = design(L, h); if (T && Q.sag.f > T.sag.f) break; T = Q; if (T.sag.f <= T.sag.lim) break; } stripBody(T); finish(T); return T.out; }
function design(L, minShoe) {
  const { win, mat, t, part } = L, D = win.detail, { p, W, N } = D, cup = D.cup || null, c = clearance(mat, t), T = { L, D, mat, t, p, W, N, part, cup, c, minShoe, comps: [], keys: new Map(), ups: [], lows: [], inserts: [], notes: [], reasons: [], checks: [] };
  T.add = (o, place) => { const k = o.key || o.name; let q = T.keys.get(k); if (!q) { q = { id: T.comps.length, at: [], why: [], ...o, solid: typeof o.solid === 'function' ? o.solid() : o.solid }; T.keys.set(k, q); T.comps.push(q); } if (o.st != null) q.sts = [...new Set([...(q.sts || []), o.st])].sort((a, b) => a - b); q.at.push(place || at(0, 0)); return q; };
  T.cuts = D.ops.flatMap(o => cutsOf(o).map((P, i) => { const r = (o.rounds && o.rounds[i]) || o.round || null; return { o, st: o.st, kind: o.kind, pts: move(P, o.st * p), round: r ? { c: [r.c[0] + o.st * p, r.c[1]], d: r.d } : null }; }));
  T.bends = D.ops.flatMap(o => (o.items || []).map(i => ({ ...i, o, st: o.st, w: [i.p[0] + o.st * p, i.p[1]], s: bendShape(i, t, Mt.springback(mat, t, i.R, i.ang).dAng) })));
  // every place where a bent flange needs room: in its own station and in all later ones
  const c1 = Math.max(1, 0.5 * t); T.rooms = [];
  for (const o of D.ops) if (o.items && o.items.length) { const A = new Map(bendsAt(D, o.st).map(i => [i.bend, i.ang])); for (const q of D.parts) for (const b of flangeBoxes(part, A, t)) if (o.bends.includes(b.bend)) T.rooms.push({ st: o.st, up: b.up, h: b.h, poly: move(pocketPoly(part, q, b, c1), o.st * p) }); }
  for (const w of D.wins) for (let k = w.st0; k <= w.st1; k++) T.rooms.push({ st: k, up: w.up, h: w.h, poly: move(w.poly, k * p) });
  T.metal = stripShape(D); const G2 = [...T.metal.strip, ...T.metal.parts]; T.inMetal = (x, y) => G2.some(g => G.inside([x, y], g[0]) && !g.slice(1).some(h => G.inside([x, y], h)));

  levels(T); cutTools(T); bendTools(T); if (cup) drawTools(T); pilots(T); lifters(T); holdPunches(T); blocks(T); framework(T); return T;
}

// ---------- plate thicknesses ----------
function levels(T) {
  const { D, t, cuts, bends, rooms, cup } = T, big = cuts.map(q => { const b = G.bbox(q.pts); return { q, a: b.w, b: b.h }; }).sort((x, y) => y.a + y.b - x.a - x.b)[0], need = 10 + 5 * t + 0.7 * Math.sqrt(big.a + big.b), H0 = up(need, PLATES), v = (T.lev = { need, big }); T.rules = {};
  // the deepest pocket decides when it needs more than the cutting force does
  const down = bends.filter(i => !i.up && i.s.kind !== 'close'), upw = bends.filter(i => i.up && i.s.kind !== 'close'), deep = Math.max(0, ...rooms.filter(q => !q.up).map(q => q.h + 2), ...down.map(i => (i.s.kind === 'wipe' ? i.s.deep + 2 : Math.max(i.s.reach, i.s.deep) + 5)), ...upw.map(i => 14 + (i.s.kind === 'block' ? 2 : 0)));
  const high = Math.max(0, ...rooms.filter(q => q.up).map(q => q.h + 1), ...upw.map(i => (i.s.kind === 'wipe' ? i.s.deep + 1.5 : i.s.reach + 5)));
  const thick = x => Math.max(up(x, PLATES), step(x, 5)); v.land = Math.max(4, Math.min(9.5, 3 * t)); v.ring = cup ? Math.max(...cup.list.map(s => s.rd)) + 16 : 0; v.floor = cup && D.ops.some(o => o.loc === 'bottom') ? cup.final.H + v.land + 8 : 0; v.H = thick(Math.max(need, deep ? deep + 10 : 0, v.ring, v.floor)); v.deep = deep; v.high = high;
  // how far the lowest tool in each section reaches below the die face
  const cutLast = D.ops.find(o => o.kind === 'cutoff' && o.items && o.items.length), low = Math.max(0, ...down.map(i => i.s.deep)); v.cutEnd = cutLast ? Math.max(...cutLast.items.map(q => bends.find(i => i.o === cutLast && i.bend === q.bend && i.part === q.part).s.deep)) + t + 1 : ENTRY;
  v.reach = Math.max(ENTRY, low, v.cutEnd); v.travel = v.reach + t + 1;
  v.Hs = thick(Math.max(0.5 * H0, 20, high ? high + 12 : 0, cup ? 0 : v.travel - t + 3.5)); v.Hp = up(Math.max(0.75 * H0, 20), PLATES); v.Hb = 12; v.Hu = up(Math.max(1.25 * H0, 32), PLATES); v.Hl = up(Math.max(1.75 * H0, 40), PLATES);
  if (cup) v.Hl = Math.max(v.Hl, thick(Math.max(...cup.list.map(s => s.H), cup.final.H) + 20)); v.HlRule = v.Hl; v.Hl = Math.max(v.Hl, T.minShoe);
  v.Lp = up(ENTRY + t + v.Hs + 6 + v.Hp, PUNCH_L); v.g = Math.max(6, v.Lp - ENTRY - t - v.Hs - v.Hp); v.Lp = ENTRY + t + v.Hs + v.g + v.Hp;
  v.zS = t + v.Hs; v.zP0 = v.zS + v.g; v.zP1 = v.zP0 + v.Hp; v.zB = v.zP1 + v.Hb; v.zU = v.zB + v.Hu; v.zL = -v.H - v.Hl;
  v.H0 = H0;
  T.die = new Plate('Die plate', -v.H, 0); T.shoeL = new Plate('Lower shoe', v.zL, -v.H); T.hold = new Plate('Punch plate', v.zP0, v.zP1); T.back = new Plate('Backing plate', v.zP1, v.zB); T.shoeU = new Plate('Upper shoe', v.zB, v.zU, -1);
  // a drawing die has a pressure pad of its own at every draw; all other dies have one stripper
  const { p } = T, mk = (x0, x1, travel, o = {}) => ({ x0, x1, travel, plate: new Plate('Stripper', t, v.zS, -1), ...o }); if (!cup) T.secs = [mk(-1e6, 1e6, v.travel)];
  else { const f1 = cup.first * p - (D.pilots[0].d / 2 + 5); T.secs = [mk(-1e6, f1, ENTRY + t + 1)]; const dr = D.ops.filter(o => o.kind === 'draw'); dr.forEach((o, i) => T.secs.push(mk(i ? (o.st) * p : f1, (o.st + 1) * p, o.stage.H + 1, { draw: o }))); T.secs.push(mk((dr[dr.length - 1].st + 1) * p, 1e6, ENTRY + t + 1)); }
  T.pad = x => T.secs.find(s => x >= s.x0 && x < s.x1) || T.secs[T.secs.length - 1];
}
// put one stepped hole through every plate it crosses: [[from, to, radius], …]
const stack = (plates, x, y, secs, tag) => { for (const q of plates) q.round(x, y, secs.map(([a, b, r]) => [Math.max(a, q.z0), Math.min(b, q.z1), r]).filter(s => s[1] - s[0] > 1e-6), tag); };

// ---------- cutting: punch, die opening, relief, slug hole ----------
const KINDN = { pilot: 'pilot hole punch', pierce: 'piercing punch', late: 'piercing punch', notch: 'notching punch', cutoff: 'cut-off punch', blank: 'blanking punch' };
function cutTools(T) {
  const { mat, t, c, lev: v, die, shoeL, cup, D } = T;
  T.cuts.forEach((q, n) => {
    const pad = T.pad(G.centroid(q.pts)[0]).plate, tau = mat.shear * mat.Rm, blank = q.kind === 'blank', low = q.o.loc === 'bottom', face = low ? -cup.final.H : 0, bot = q.kind === 'cutoff' ? -v.cutEnd : face - ENTRY, base = { st: q.st, role: 'cut', o: q.o, z0: bot, pad }; let nm = KINDN[q.kind];
    const openWhy = say('clear', 'Cutting clearance', c, 'mm per side', 'share of the sheet thickness, by metal; 5 to 12 % is usual', `${f(mat.clear * 100, 1)} % of ${f(t, 2)} mm = ${f(c, 3)} mm`, blank ? 'The blank takes the size of the die, so the die has the part size and the punch is smaller.' : 'The hole or edge takes the size of the punch, so the punch has the nominal size and the die is larger.', ['lecture', 'ming']);
    if (q.round && q.round.d <= 32 && !blank) {
      const { c: [x, y], d } = q.round, r = d / 2, sh = H.SHANK.find(s => s[0] >= d - 1e-6), ls = Math.min(v.Hs - 4, Math.max(8, Math.min(16, 1.5 * d))), same = sh[0] - d < 1e-6, axis = low ? T.D.parts[q.o.part].c : null, into = low && Math.hypot(x - q.st * T.p - axis[0], y - axis[1]) + sh[0] / 2 + 1 <= (cup.final.d - t) / 2, zs = (into ? face : 0) + t + ls + 1 + (sh[0] - d) / 2;
      die.round(x, y, [[-v.H, face - v.land, r + c + 0.75], [face - v.land, face, r + c]], q.kind); shoeL.round(x, y, [[v.zL, -v.H, r + c + 1.25]], 'slug'); pad.round(x, y, same || into ? [[t, v.zS, sh[0] / 2 + 0.02]] : [[t, t + ls, r + 0.02], [t + ls, v.zS, sh[0] / 2 + 0.5]], 'guide');
      T.ups.push({ ...base, pts: disc([x, y], sh[0] / 2, 40), x, y, D: sh[0], d, tip: zs - bot, kN: tau * t * Math.PI * d / 1000, A: Math.PI * r * r, name: `${nm[0].toUpperCase() + nm.slice(1)} Ø${f(d, 2)}`, head: 1.5, key: `rp${f(d, 3)}|${sh[0]}|${f(bot, 2)}`, make: e => H.roundPunch({ d, D: sh[0], K: sh[0] + 2 * e, z0: bot, zs, z1: v.zP1 }), size: K => `Ø${f(d, 2)} tip, Ø${sh[0]} shank, Ø${f(K)} head, ${f(v.zP1 - bot, 1)} mm long`, std: 'ISO 8020', why: [openWhy, ...(low ? [say('low', 'Cut at the bottom of the cup', cup.final.H, 'mm below the strip', 'depth of the finished cup', `${f(cup.final.H)} mm`, `The cup stands in a pocket of the die plate and its bottom rests on the cutting edge.${into ? ' The shank fits inside the cup, so only a short tip is free.' : ''}`, ['own'])] : []), say('shank', 'Shank', sh[0], 'mm', 'next standard diameter above the tip', `Ø${f(d, 2)} mm tip in a Ø${sh[0]} mm shank`, 'The thick shank is guided close to the sheet, so only a short thin tip carries the load without support.', ['iso8020'])] }); return;
    }
    const L0 = q.round ? circleLoop(q.round.c[0], q.round.c[1], q.round.d / 2) : toLoop(q.pts), Lp = blank ? shrink(L0, c) : L0, grow = d => growLoop(Lp, d); T.shape = (T.shape || 0) + 1;
    die.bore([{ z0: -v.H, z1: -v.land, loop: grow(c + 0.75) }, { z0: -v.land, z1: 0, loop: blank ? L0 : grow(c) }], q.kind); shoeL.bore([{ z0: v.zL, z1: -v.H, loop: grow(c + 1.25) }], 'slug'); pad.bore([{ z0: t, z1: v.zS, loop: grow(0.02) }], 'guide');
    const pts = loopPts(Lp, 0.1), J = leastI(pts), bb = G.bbox(pts), plug = cup && blank && D.cup ? cup : null, title = q.o.name.replace(/ and bend.*/, '').replace(/^Cut off$/, 'Cut-off').replace(/^Slot between parts$/, 'Slot').replace(/^Blank the part$/, 'Blanking'); nm = `${title} punch`;
    T.ups.push({ ...base, pts, loop: Lp, kN: tau * t * loopLen(Lp) / 1000, A: J.A, I: J.I, name: `${nm}`, head: 2, key: `sp${n}`, thin: q.o.thin, screws: true, plug,
      make: () => { if (!plug) return prism(WORLD, Lp, bot, v.zP1); const R = q.round.d / 2 - c, rq = (plug.dr.d - t) / 2 - 0.15, z2 = bot - 8; return revolve({ ...WORLD, o: [q.round.c[0], q.round.c[1], 0] }, profile([[0, z2], [rq - 3, z2], [rq, z2 + 3], [rq, bot], [R, bot], [R, v.zP1], [0, v.zP1]])); },
      size: () => `${f(bb.w)} × ${f(bb.h)} mm, ${f(v.zP1 - bot, 1)} mm long`, std: '', why: [openWhy, ...(plug ? [say('plug', 'Locating plug', (plug.dr.d - t) - 0.3, 'mm', 'inside diameter of the cup − 0.3 mm', `${f(plug.dr.d - t)} − 0.3 mm`, 'The plug enters the cup before the punch cuts, so the flange is trimmed concentric with the wall.', ['own'])] : [])] });
  });
}
const loopLen = L => L.reduce((s, q) => s + (q.c ? Math.abs((() => { let a = Math.atan2(q.b[1] - q.c[1], q.b[0] - q.c[0]) - Math.atan2(q.a[1] - q.c[1], q.a[0] - q.c[0]); if (Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1]) < 1e-9) return Math.PI * 2; if (q.ccw) { while (a <= 0) a += Math.PI * 2; } else while (a >= 0) a -= Math.PI * 2; return a; })()) * q.r : Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1])), 0);

// ---------- bending: blocks in the die plate or the stripper, punches from above ----------
// world outline of a strip s0…s1 across the bend and v0…v1 along it
const zone = (i, s0, s1, v0, v1) => { const q = (s, v) => [i.w[0] + i.u[0] * s + i.dir[0] * v, i.w[1] + i.u[1] * s + i.dir[1] * v], P = [q(s0, v0), q(s1, v0), q(s1, v1), q(s0, v1)]; return G.area(P) < 0 ? P.reverse() : P; };
const across = i => { const z = [i.u[1], -i.u[0], 0], fwd = z[0] * i.dir[0] + z[1] * i.dir[1] > 0; return { fr: frame([i.w[0], i.w[1], 0], z, [i.u[0], i.u[1], 0]), v: (a, b) => (fwd ? [a, b] : [-b, -a]) }; };
const mapS = (P, g, flip) => { const M = P.map(q => (q.c ? { a: g(q.a), b: g(q.b), c: g(q.c), r: q.r, ccw: flip ? !q.ccw : q.ccw } : { a: g(q.a), b: g(q.b) })); return flip ? reverseLoop(M) : M; };
function bendTools(T) {
  const { t, lev: v, die, bends, mat } = T, done = new Set(), many = T.D.parts.length > 1, tag = i => `bend ${i.bend + 1}${many ? `, part ${i.part + 1}` : ''}`;
  for (const q of T.rooms) if (!q.up) die.pocket(q.poly, q.h + 2, 'flange'); else T.pad(G.centroid(q.poly)[0]).plate.pocket(q.poly, q.h + 1, 'flange');
  for (const i of bends) {
    const s = i.s, pad = T.pad(i.w[0]).plate, v0 = -i.m0, v1 = i.len + i.m1, A = across(i), over = Mt.springback(mat, t, i.R, i.ang);
    const rad = say('radius', 'Bending radius', i.R, 'mm', 'inside radius of the part', `R = ${f(i.R, 2)} mm`, `This metal springs back by about ${f(over.dAng, 1)}° at ${f(i.ang, 0)}°. ${s.kind === 'wipe' ? `The wall of the block leans back ${f(s.rel, 1)}°, so the flange can be pressed past 90°.` : `Grind the blocks ${f(over.over, 1)}° further than drawn after the first trial.`}`, ['kalp', 'own']);
    const gap = say('gap', 'Gap for the flange', 1.05 * t, 'mm', '1.05 × sheet thickness', `1.05·${f(t, 2)} = ${f(1.05 * t, 2)} mm`, 'A tighter gap irons the flange, a wider one leaves it curved.', ['own']), fk = say('bendF', 'Bending force', i.F, 'kN', 'F = 0.33·Rm·L·t² / (R + 4t), with a margin', `L = ${f(i.len)} mm`, 'The wiping punch leans on the wall of its pocket, so this force does not bend it.', ['kalp']);
    if (s.kind === 'close') { // closing punch from above; the die face carries the part
      const P = zone(i, s.s0, s.s1, v0, v1), top = v.zP1, L = s.outer(top), [a, b] = A.v(v0, v1); pad.bore([{ z0: t, z1: v.zS, loop: toLoop(zone(i, s.s0 - 0.02, s.s1 + 0.02, v0 - 0.02, v1 + 0.02)) }], 'window');
      T.ups.push({ st: i.st, role: 'bend', o: i.o, pts: P, loop: toLoop(P), z0: s.low, kN: i.F, A: Math.abs(G.area(P)), name: `Closing punch, ${tag(i)}`, key: `cp${i.st}|${i.bend}|${i.part}`, head: 2, screws: true, make: () => prism(A.fr, L, a, b), size: () => `${f(s.s1 - s.s0)} × ${f(v1 - v0)} mm, ${f(top - s.low, 1)} mm long`, why: [fk, rad], pad }); continue;
    }
    if (!i.up) {
      die.pocket(zone(i, -i.bd, i.out, v0, v1), s.kind === 'wipe' ? s.deep + 2 : Math.max(s.reach, s.deep) + 5, 'bend');
      const s1 = i.out - 0.02, s0 = s.kind === 'wipe' ? s.s0 : -i.bd, P = zone(i, s0, s1, v0 + 0.02, v1 - 0.02), [a, b] = A.v(v0 + 0.02, v1 - 0.02), low = s.kind === 'wipe' ? -s.deep : -s.deep, L = s.kind === 'wipe' ? mapS(s.outer(v.zP1 - low, s1), q => [q[0], low + q[1]], false) : mapS(s.outer(v.zP1, s1), q => [q[0], -q[1]], true);
      pad.bore([{ z0: t, z1: v.zS, loop: toLoop(zone(i, s0 - 0.02, s1 + 0.02, v0, v1)) }], 'window');
      T.ups.push({ st: i.st, role: 'bend', o: i.o, pts: P, loop: toLoop(P), z0: low, kN: i.F, A: Math.abs(G.area(P)), name: `${i.o.restrike ? 'Restrike' : 'Bending'} punch, ${tag(i)}`, key: `bp${i.st}|${i.bend}|${i.part}`, head: 2, screws: true, make: () => prism(A.fr, L, a, b), size: () => `${f(s1 - s0)} × ${f(v1 - v0)} mm, ${f(v.zP1 - low, 1)} mm long`, why: [s.kind === 'wipe' ? gap : rad, fk, ...(s.kind === 'wipe' ? [say('nose', 'Nose radius', s.rn, 'mm', 'smallest of 3t, 10 mm and 0.6 × punch thickness', `3·${f(t, 2)} = ${f(3 * t, 2)} mm`, 'A rounded nose slides along the flange without scratching it.', ['own'])] : [])], pad });
      if (!done.has(i)) {
        const mate = i.joined ? bends.find(k => k !== i && !done.has(k) && k.o === i.o && k.part === i.part && k.joined && dot(k.u, i.u) < -0.99 && Math.abs(k.len - i.len) < 0.6 && Math.abs(dot([k.w[0] - i.w[0], k.w[1] - i.w[1]], i.u) + 2 * i.bd) < 0.6 && s.kind === 'wipe' && k.s.kind === 'wipe') : null, other = mate ? { back: 2 * i.bd, R: mate.R } : null; done.add(i); if (mate) done.add(mate);
        T.lows.push({ i, name: mate ? `Bending block, bends ${[i.bend + 1, mate.bend + 1].sort((x, y) => x - y).join(' and ')}${many ? `, part ${i.part + 1}` : ''}` : `Bending block, ${tag(i)}`, mid: other ? -other.back / 2 : (i.R - i.bd) / 2, w: other ? other.back + i.R + other.R : i.bd + i.R, v0, v1, A, make: dep => mapS(s.inner(dep, other), q => [q[0], -q[1]], true), why: [rad] });
      }
    } else {
      const s0 = s.kind === 'wipe' ? s.s0 : -i.bd, dep = 14, a0 = v0 + 0.25, b0 = v1 - 0.25; die.pocket(zone(i, s0, i.out, a0, b0), dep, 'bend'); pad.pocket(zone(i, -i.bd, i.out + 0.5, v0, v1), s.kind === 'wipe' ? Math.max(s.deep + 1.5, i.R + 8) : s.reach + 5, 'bend');
      T.lows.push({ i, name: `${i.o.restrike ? 'Restrike' : 'Wiping'} block, ${tag(i)}`, mid: (s0 + i.out) / 2, w: i.out - s0, v0: a0, v1: b0, A, high: t + s.deep, make: d => (s.kind === 'wipe' ? mapS(s.outer(t + s.deep + d), q => [q[0], t + s.deep - q[1]], true) : mapS(s.outer(t + d), q => [q[0], t + q[1]], false)), why: [s.kind === 'wipe' ? gap : rad, fk] });
      T.inserts.push({ i, pad, name: `Bending insert, ${tag(i)}`, mid: (i.R - i.bd) / 2, w: i.bd + i.R, v0, v1, A, make: d => mapS(s.inner(d), q => [q[0], t + q[1]], false), why: [rad, say('upF', 'Force for the upward bend', i.F, 'kN', 'F = 0.33·Rm·L·t² / (R + 4t), with a margin', `L = ${f(i.len)} mm`, 'The insert sits in the stripper, so the springs make this bend. Their force is checked below.', ['kalp', 'own'])] });
    }
  }
}

// ---------- drawing: ring, punch, ejector ----------
// closes a spring hole from below: zTop carries the spring, the thread sits in the last 15 mm of the shoe
// and stays below zMax, where the moving pin ends
function capFor(rBody, rThread, zTop, zL, zMax = 1e9) {
  const zt = Math.min(zL + 15, zMax), z0 = Math.min(zL + 0.5, zTop - 8, zt - 10); let P; if (zTop < zt - 0.5) P = [[0, z0], [rThread, z0], [rThread, zt], [rBody, zt], [rBody, zTop], [0, zTop]]; else P = zTop > zt + 0.5 ? [[0, z0], [rThread, z0], [rThread, zt], [rBody - 0.3, zt], [rBody - 0.3, zTop], [0, zTop]] : [[0, z0], [rThread, z0], [rThread, zTop], [0, zTop]];
  return { z0, solid: revolve(WORLD, profile(P)) };
}
function drawTools(T) {
  const { D, cup, t, lev: v, die, shoeL, back, shoeU, p } = T, draws = D.ops.filter(o => o.kind === 'draw'), last = draws[draws.length - 1], fin = cup.final;
  for (const o of draws) for (const q of D.parts) {
    const s = o.stage, x = q.c[0] + o.st * p, y = q.c[1], first = !o.i && !o.strike, k = o.strike ? 1.01 : first ? 1.1 : 1.07, rP = (s.d - t) / 2, rO = rP + k * t, rR = s.d / 2 + s.rd + t + Math.max(12, 0.25 * s.d), pad = T.pad(x).plate, what = o.strike ? 'Restrike' : first ? 'First draw' : 'Redraw';
    die.round(x, y, [[-v.H, 0, rR]], 'ring'); pad.round(x, y, [[t, v.zS, rP + 0.5]], 'window');
    const gap = say('dgap', 'Drawing gap', k * t, 'mm per side', `${f(k, 2)} × sheet thickness`, `${f(k, 2)}·${f(t, 2)} = ${f(k * t, 2)} mm`, o.strike ? 'Almost the sheet thickness, so the wall is sized.' : 'The rim thickens while it is drawn in, so the gap is a little wider than the sheet.', ['kalp', 'own']);
    const rdw = say('rd', 'Die radius', s.rd, 'mm', o.strike ? 'radius of the part' : s.tight ? 'as large as the flange allows: some flat flange must be left for the links' : 'the larger of the part radius and 0.8·√((D − d)·t)', `Ø${f(s.from || 2 * cup.Rf)} to Ø${f(s.d)} mm`, 'A small radius tears the cup, a large one lets the rim wrinkle.', ['mingr', 'own']);
    T.add({ name: `${what} ring`, key: `ring${o.st}`, st: o.st, grp: 'lower', role: 'draw', mat: '1.2379', hard: '60–62 HRC', size: `Ø${f(2 * rO, 2)} bore, Ø${f(2 * rR)} outside, ${f(v.H)} mm high`, why: [gap, rdw], solid: () => revolve(WORLD, [arc([rO + s.rd, 0], [rO, -s.rd], [rO + s.rd, -s.rd], s.rd, true), line([rO, -s.rd], [rO, -v.H]), line([rO, -v.H], [rR, -v.H]), line([rR, -v.H], [rR, 0]), line([rR, 0], [rO + s.rd, 0])]) }, at(x, y));
    // punch with a vent through it
    const zb = -s.H + t, rv = Math.min(3, rP / 5), fo = o.Fpunch; back.round(x, y, [[v.zP1, v.zB, rv]], 'vent'); shoeU.round(x, y, [[v.zB, v.zU, rv]], 'vent');
    T.ups.push({ st: o.st, role: 'draw', o, pts: disc([x, y], rP, 96), x, y, D: 2 * rP, z0: zb, kN: fo, A: Math.PI * rP * rP, name: `${what} punch`, key: `dp${o.st}`, head: 2, screws: 'ring', rv, pad, make: e => { const P = [line([rv, zb], [rP - s.rp, zb])]; P.push(arc([rP - s.rp, zb], [rP, zb + s.rp], [rP - s.rp, zb + s.rp], s.rp, true)); if (e > 0) P.push(line([rP, zb + s.rp], [rP, v.zP1 - HEADH]), line([rP, v.zP1 - HEADH], [rP + e, v.zP1 - HEADH]), line([rP + e, v.zP1 - HEADH], [rP + e, v.zP1]), line([rP + e, v.zP1], [rv, v.zP1])); else P.push(line([rP, zb + s.rp], [rP, v.zP1]), line([rP, v.zP1], [rv, v.zP1])); P.push(line([rv, v.zP1], [rv, zb])); return revolve(WORLD, P); },
      size: () => `Ø${f(2 * rP, 2)} mm, nose radius ${f(s.rp)} mm, ${f(v.zP1 - zb, 1)} mm long`, why: [say('drawF', o.strike ? 'Sizing force' : 'Drawing force', fo, 'kN', o.strike ? '0.6·π·d·t·Rm' : 'F = π·d·t·Rm·(β − 0.7)', o.strike ? `d = ${f(s.d)} mm` : `β = ${f(s.beta, 2)}, d = ${f(s.d)} mm`, 'The wall of the cup carries this force; above it the bottom tears off.', ['kalp']), say('rp', 'Punch nose radius', s.rp, 'mm', o.strike ? 'inside radius of the part' : 'largest in the first draw, down to the part radius in the last', `${f(s.rp)} mm`, 'The metal stretches over the nose; a sharp nose tears it.', ['kalp', 'own']), say('vent', 'Vent hole', 2 * rv, 'mm', 'through the axis', `Ø${f(2 * rv)} mm`, 'Lets air in behind the cup, so it does not stick to the punch.', ['own'])] });
    // ejector on a gas spring: rises to the die face, where its collar stops under the ring
    const rE = rO - 0.3, zE = -s.H - v.H - 5, g = H.GAS[0], stroke = H.GAS_S.find(n => n >= s.H + 3) || 125, G0 = { ...g, S: stroke, L0: 2 * stroke + g.add }, hollow = rE >= g.D / 2 + 5.5, zc = hollow ? -s.H - 10 : zE, Lc = G0.L0 - s.H - 2, Lb = G0.L0 - stroke, zm = zc - (Lc - Lb), rb = g.D / 2 + 0.7, rt = g.D / 2 + 6;
    shoeL.round(x, y, [[v.zL, v.zL + 15, rt], [v.zL + 15, zE, rb], [zE, -v.H, rO + 3]], 'ejector');
    T.add({ name: 'Ejector', key: `ej${o.st}`, st: o.st, grp: 'eject', role: 'draw', drop: s.H, mat: '1.2842', hard: '56–58 HRC', size: `Ø${f(2 * rE, 1)} × ${f(v.H + 5)} mm`, solid: () => revolve(WORLD, hollow ? profile([[0, zc], [rb, zc], [rb, zE], [rO + 2.5, zE], [rO + 2.5, zE + 5], [rE, zE + 5], [rE, -s.H], [0, -s.H]]) : profile([[0, zE], [rO + 2.5, zE], [rO + 2.5, zE + 5], [rE, zE + 5], [rE, -s.H], [0, -s.H]])), why: [say('eject', 'Ejector stroke', s.H, 'mm', 'depth of the cup', `${f(s.H)} mm`, 'The cup grips the ring when the punch leaves. The ejector pushes it up to the die face; its collar then stops under the ring.', ['own'])] }, at(x, y));
    const down = z => ({ o: [x, y, z], x: [1, 0, 0], z: [0, 0, -1] }), gw = [say('gasE', 'Gas spring', g.F, 'kN', 'smallest size whose stroke covers the cup depth', `stroke ${stroke} mm for ${f(s.H)} mm`, 'A coil spring with this much travel would be longer than the die is high.', ['gsv'])];
    T.add({ name: `Gas spring ${f(g.F)} kN, stroke ${stroke}`, key: `gsb${stroke}|${g.n}|low`, grp: 'lower', role: 'spring', mat: 'bought', hard: '', std: 'ISO 11901', size: `Ø${g.D} × ${G0.L0} mm`, color: '#7d8794', solid: () => H.gasBody(G0), why: gw }, down(zm));
    T.add({ name: `Rod of gas spring ${f(g.F)} kN, stroke ${stroke}`, key: `gsr${stroke}|${g.n}|${f(Lc, 2)}`, part: true, grp: 'eject', role: 'spring', drop: s.H, mat: 'bought', hard: '', std: '', size: '', color: '#dfe3e8', solid: () => H.gasRod(G0, Lc - Lb + stroke - s.H + 1), why: gw }, down(zc));
    const cap = capFor(rb, rt, zc - Lc, v.zL); T.under = Math.min(T.under ?? 0, cap.z0); T.add({ name: 'Spring housing', key: `cap${f(zc - Lc, 2)}|${g.D}`, grp: 'lower', role: 'spring', mat: 'C45', hard: '', size: `Ø${f(2 * rt)} mm`, solid: cap.solid, why: [say('cap', 'Spring housing', 2 * rt, 'mm', 'spring diameter + 2 × 6 mm', `Ø${g.D} + 12 mm`, 'Screwed in from below, so the spring can be changed without opening the die.', ['own'])] }, at(x, y));
  }
  // later stations: the finished cup hangs in a hole with a rounded edge
  const trim = D.ops.find(o => o.kind === 'blank'), r = (fin.d + t) / 2 + 0.1, rho = fin.rd + 0.2;
  for (let k = last.st + 1; k < trim.st; k++) for (const q of D.parts) { const x = q.c[0] + k * p, y = q.c[1]; if (D.ops.some(o => o.loc === 'bottom' && o.st === k)) { die.pocket(disc([x, y], r + rho + 0.2, 96), fin.H, 'cup'); continue; } die.turned(x, y, [arc([r + rho, 0], [r, -rho], [r + rho, -rho], rho, true), line([r, -rho], [r, -v.H])], 'cup'); if (fin.H + 3 > v.H) shoeL.round(x, y, [[-fin.H - 3, -v.H, r + 1]], 'cup'); }
}

// ---------- pilots ----------
function pilots(T) {
  const { D, p, N, t, lev: v, die, shoeL, cup } = T, kMax = cup ? cup.first : N - 1; let n = 0;
  for (let k = 1; k <= kMax; k++) for (const q of D.pilots) {
    const x = q.c[0] + k * p, y = q.c[1], r = q.d / 2 - 0.03, sec = T.pad(x), sh = H.SHANK.find(s => s[0] >= q.d - 1e-6); if (!sh || T.inMetal(x, y) || Array.from({ length: 12 }, (_, i) => [x + (q.d / 2 + 0.7) * Math.cos(i * Math.PI / 6), y + (q.d / 2 + 0.7) * Math.sin(i * Math.PI / 6)]).some(z => !T.inMetal(z[0], z[1]))) continue;
    if (!die.free(x, y, q.d / 2 + 0.25 + Math.max(3, 2 * t)) || !sec.plate.free(x, y, sh[0] / 2 + 1.5) || T.ups.some(u => G.inside([x, y], u.pts) || G.distToPoly([x, y], u.pts) < sh[0] / 2 + 1.5) || !shoeL.free(x, y, q.d / 2 + 1.5)) continue;
    const nose = 1.1 * r, z0 = -(sec.travel + nose + 1), ls = Math.min(v.Hs - 4, 12), zs = t + ls + 1 + (sh[0] - 2 * r) / 2; n++;
    stack([die, shoeL], x, y, [[Math.max(v.zL + 6, Math.min(-v.H, z0 - 2)), 0, q.d / 2 + 0.25]], 'seat'); sec.plate.round(x, y, [[t, t + ls, r + 0.02], [t + ls, v.zS, sh[0] / 2 + 0.5]], 'guide');
    T.ups.push({ st: k, role: 'pilot', pad: sec.plate, o: null, pts: disc([x, y], sh[0] / 2, 40), x, y, D: sh[0], d: 2 * r, z0, kN: 0, A: Math.PI * r * r, name: `Pilot Ø${f(q.d, 2)}`, key: `pi${f(r, 3)}|${f(z0, 2)}`, head: 1.5, std: 'ISO 8020', make: e => H.pilotPin({ d: 2 * r, D: sh[0], K: sh[0] + 2 * e, z0, nose, zs, z1: v.zP1 }), size: () => `Ø${f(2 * r, 2)} mm, Ø${sh[0]} shank, ${f(v.zP1 - z0, 1)} mm long`,
      why: [D.rules.pilot, say('pfit', 'Pilot in its hole', 0.06, 'mm smaller', 'hole − 0.05 … 0.1 mm', `Ø${f(q.d, 2)} − 0.06 mm`, 'Loose enough to enter, tight enough to line up the strip.', ['mursix']), say('preach', 'Reach below the stripper', sec.travel - 0 + 1, 'mm', 'stripper travel + 1 mm + nose', `${f(sec.travel)} + 1 + ${f(nose)} mm`, 'The pilots are in their holes before the stripper clamps the strip and before any punch touches it.', ['own', 'mursix'])].filter(Boolean) });
  }
  T.nPilots = n;
}

// ---------- strip lifters ----------
function lifters(T) {
  const { p, t, lev: v, die, shoeL, rooms, cup, metal: Z, secs } = T;
  // the strip must rise until everything that hangs down is clear of the die and of blocks that stand up
  const hang = cup ? [{ h: Math.max(...cup.list.map(s => s.H), cup.final.H), st: cup.first, y0: Math.min(...T.D.parts.map(q => q.c[1])) - cup.Rf, y1: Math.max(...T.D.parts.map(q => q.c[1])) + cup.Rf, x0: (cup.first + 0) * p }] : rooms.filter(q => !q.up).map(q => { const b = G.bbox(q.poly); return { h: q.h, st: q.st, y0: b.y0, y1: b.y1, x0: b.x0 }; }), stand = T.lows.filter(q => q.high).map(q => { const b = G.bbox(zone(q.i, q.mid - q.w / 2, q.mid + q.w / 2, q.v0, q.v1)); return { h: q.high, st: q.i.st, y0: b.y0, y1: b.y1 }; });
  const hd = Math.max(0, ...hang.map(q => q.h)), hs = Math.max(0, ...stand.map(q => q.h)), over = stand.flatMap(b => hang.filter(a => a.st < b.st && a.y0 < b.y1 && a.y1 > b.y0).map(a => a.h + b.h)), lift = step(Math.max(3, hd + 2, hs + 2, ...over.map(x => x + 2)), 0.5); T.lift = lift; T.hang = hang;
  let best = null; for (const [d, Ds] of [[25, 16], [30, 20], [35, 25], [42, 32]]) { for (const [Ls, k] of Object.entries(H.SPRINGS.medium.D[Ds])) { const L0 = +Ls, pre = Math.max(2, 0.05 * L0); if (0.3 * L0 < lift + pre || L0 - pre - lift < v.H + lift - 3) continue; best = { d, Ds, L0, k, pre, Lc: L0 - pre - lift }; break; } if (best) break; }
  if (!best) { const g = H.GAS_LIFT, S = H.GAS_S.find(n => n >= lift + 2) || H.GAS_S[H.GAS_S.length - 1], L0 = 2 * S + g.add; best = { gas: { ...g, S, L0 }, d: 30, Ds: g.D + 0.4, L0, k: 0, pre: 1, Lc: L0 - 1 - Math.min(lift, S - 2), over: lift > S - 2 }; }
  const { d, Ds, L0, k, pre, Lc, gas } = best, r = d / 2, rc = (d + 5) / 2, zBore = -6, zStop = -v.H + 4, z0 = zStop - lift - 5, joints = secs.slice(1).map(s => s.x0), Zs = [...Z.strip, ...Z.parts].map(g => g[0]);
  const span = x => { const ys = []; for (const P of Zs) for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if ((a[0] > x) !== (b[0] > x)) ys.push(a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0])); } return ys.length ? [Math.min(...ys), Math.max(...ys)] : null; };
  const spots = [], put = (x, y, guide) => {
    spots.push({ x, y, guide }); const pad = T.pad(x).plate, top = guide ? t + 4.5 : 0; stack([die, shoeL], x, y, [[v.zL, v.zL + 15, rc + 0], [v.zL + 15, zStop, rc], [zStop, 0, r]], 'lifter'); if (guide) pad.round(x, y, [[t, t + 5.5, r + 0.75]], 'relief');
    const sw = say('lift', 'Strip lift', lift, 'mm', hd > hs ? 'deepest shape below the strip + 2 mm' : hs ? 'highest block above the die + 2 mm' : 'at least 3 mm', over.length ? `${f(Math.max(...over))} + 2 mm: a flange has to pass over a block that stands up` : hd || hs ? `${f(Math.max(hd, hs))} + 2 mm` : '3 mm', 'The strip must rise clear of the die before it can feed.', ['own']);
    T.add({ name: guide ? `Guide lifter Ø${d}` : `Lifter pin Ø${d}`, key: guide ? 'gl' : 'pl', grp: 'lift', role: 'lifter', mat: '1.2842', hard: '56–58 HRC', size: `Ø${d} × ${f(top - z0)} mm`, solid: () => H.lifterPin({ d, z0, z1: top, collar: 5, bore: Ds + 0.6, zBore, groove: guide ? { z0: 0, z1: t + 0.5, d: 3 } : null }), why: [sw, ...(guide ? [say('groove', 'Groove', t + 0.5, 'mm', 'sheet thickness + 0.5 mm, 3 mm deep', `${f(t, 2)} + 0.5 mm`, 'Guides the edge of the strip and pulls the strip off the stripper when the die opens.', ['own'])] : [])] }, at(x, y));
    if (gas) { const Lb = L0 - gas.S, gn = `lifter gas spring, stroke ${gas.S}`, low = gas.F * gas.fill / gas.full, gw = [say('lgas', 'Lifter spring', low * 1000, 'N at the top', 'force at full pressure × filling pressure / full pressure', `${f(gas.F * 1000)} N × ${gas.fill} / ${gas.full} bar, stroke ${gas.S} mm for ${f(lift)} mm`, 'No coil spring in the tables lasts at this lift: it may be pressed by only 30 % of its length. A gas spring filled to a low pressure lifts just as far with less force on the strip.', ['gsv', 'strack', 'dadco'])];
      T.add({ name: gn[0].toUpperCase() + gn.slice(1), key: `gl${gas.S}`, grp: 'lift', role: 'spring', mat: 'bought', hard: '', std: '', size: `Ø${gas.D} × ${L0} mm`, color: '#7d8794', solid: () => H.gasBody(gas), why: gw }, at(x, y, zBore - Lb));
      T.add({ name: `Rod of ${gn}`, key: `gr${gas.S}`, part: true, grp: 'lower', role: 'spring', mat: 'bought', hard: '', std: '', size: '', color: '#dfe3e8', solid: () => H.gasRod(gas, Lc - Lb + lift + 2), why: gw }, at(x, y, zBore - Lc)); }
    else T.add({ name: `Die spring Ø${Ds} × ${L0}, medium load, blue`, key: `sp|medium|${Ds}|${L0}|${f(Lc, 2)}`, grp: 'liftspring', role: 'spring', coil: { D: Ds, L: Lc }, rate: k, mat: 'bought', hard: '', std: 'ISO 10243', size: `Ø${Ds} × ${L0} mm, ${f(k, 1)} N/mm`, color: H.SPRINGS.medium.color, solid: () => H.springTube(Ds, Lc), why: [say('lspring', 'Lifter spring', k * pre, 'N at the top', 'rate × preload; at most 30 % of the free length', `${f(k, 1)} N/mm × ${f(pre)} mm; ${f(pre + lift)} of ${f(0.3 * L0)} mm used when closed`, 'Strong enough to carry the strip, and not pressed so far that it breaks early.', ['springs'])] }, at(x, y, zBore - Lc));
    const cap = capFor(Ds / 2 + 0.4, rc, zBore - Lc, v.zL, z0 - 1); T.under = Math.min(T.under ?? 0, cap.z0); T.add({ name: 'Spring cap', key: `lc${f(zBore - Lc, 2)}|${d}`, grp: 'lower', role: 'spring', mat: 'C45', hard: '', size: `Ø${f(2 * rc)} mm`, solid: cap.solid, why: [say('cap', 'Spring cap', 2 * rc, 'mm', 'collar diameter + 1 mm', `Ø${d} + 5 mm`, 'Screwed in from below, so the pin and its spring come out without opening the die.', ['own'])] }, at(x, y));
  };
  const okAt = (x, y, pad, extra) => die.free(x, y, rc + 2.5) && shoeL.free(x, y, rc + 2.5) && pad.free(x, y, r + extra) && joints.every(j => Math.abs(j - x) > r + 1.5) && spots.every(q => Math.hypot(q.x - x, q.y - y) > 2 * rc + 4);
  T.guided = [0, 0];
  for (const side of [0, 1]) {
    const good = []; for (let x = Z.x0 + r + 2; x < T.N * p; x += 2) { const e = span(x); if (!e) continue; const y = side ? e[1] + r - 3 : e[0] - r + 3; let same = true; for (let s = Math.max(Z.x0 + 0.5, x - p - r); s <= x + r && same; s += 2) { const q = span(s); same = !!q && Math.abs(q[side] - e[side]) < 0.05; } if (same && okAt(x, y, T.pad(x).plate, 2)) good.push({ x, y }); }
    let lastX = -1e9; const every = Math.max(2 * rc + 8, Math.min(140, Math.max(70, p))); for (const q of good) if (q.x - lastX >= every) { put(q.x, q.y, true); lastX = q.x; T.guided[side]++; } const end = good[good.length - 1]; if (end && end.x - lastX > 0.5 * every && end.x - lastX > 2 * rc + 6) { put(end.x, end.y, true); T.guided[side]++; }
  }
  // without a guided edge the metal is carried from below, away from everything that hangs down
  if (!T.guided[0] || !T.guided[1] || !cup) for (let k = 1; k < T.N; k++) for (const q of T.D.parts) {
    if (cup || (T.D.carriers.length === 2 && k < T.N - 1)) continue; const b = G.bbox(q.poly), c = [(b.x0 + b.x1) / 2 + k * p, (b.y0 + b.y1) / 2]; let hit = null, bd = 1e9;
    for (let x = b.x0 + k * p + 4; x < b.x1 + k * p; x += 3) for (let y = b.y0 + 4; y < b.y1; y += 3) { const e = Math.hypot(x - c[0], y - c[1]); if (e >= bd) continue; if (![[0, 0], [5, 0], [-5, 0], [0, 5], [0, -5]].every(([m, n]) => T.inMetal(x + m, y + n)) || hang.some(h => x > h.x0 - p && y > h.y0 - r - 2 && y < h.y1 + r + 2) || !okAt(x, y, T.pad(x).plate, 1)) continue; hit = { x, y }; bd = e; }
    if (hit) put(hit.x, hit.y, false);
  }
  // force of one lifter when the die is closed: the stripper has to push all of them down
  const Fup = gas ? gas.F * gas.fill / gas.full * (1 + (gas.Fmax / gas.F - 1) * lift / gas.S) : k * (pre + lift) / 1000; T.lifter = { ...best, n: spots.length, spots, lift, hd, hs, Fup };
}

// ---------- how the punches are held ----------
const MATP = q => (q.role === 'pilot' ? ['1.2379', '60–62 HRC'] : q.role === 'cut' && q.stress > 1200 ? ['1.3343 (HSS)', '62–64 HRC'] : q.role === 'cut' || q.role === 'draw' ? ['1.2379', '60–62 HRC'] : ['1.2379', '58–60 HRC']);
function holdPunches(T) {
  const { ups, hold, back, lev: v } = T, boxes = ups.map(u => G.bbox(u.pts));
  ups.forEach((u, i) => { let m = 1e9; ups.forEach((q, j) => { if (i === j) return; const a = boxes[i], b = boxes[j], far = Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1); if (far > m || far > 12) return; m = Math.min(m, G.polyPolyDist(u.pts, q.pts).d); }); u.near = m; });
  // where screws fit, a punch is pulled up from the backing plate; the others hang on a head
  for (const u of ups) {
    u.stress = u.kN * 1000 / u.A; let spots = [];
    if (u.screws === 'ring') { const R = u.D / 2, M = R >= 26 ? 8 : 6, rs = Math.max(u.rv + M / 2 + 3, 0.55 * R); if (rs + M / 2 + 3 <= R) spots = [{ x: u.x, y: u.y - rs, r: 9 }, { x: u.x, y: u.y + rs, r: 9 }].map(q => ({ ...q, M })); }
    else if (u.screws) spots = deepSpots(u.pts, 5.8, 35).map(q => ({ ...q, M: q.r >= 6.9 ? 8 : 6 }));
    spots = spots.map(q => { for (const M of [q.M, 6]) if (back.free(q.x, q.y, H.SCREW[M].cb / 2 + 1)) return { ...q, M }; return null; }).filter(Boolean);
    u.spots = spots; u.e = spots.length || u.role === 'bend' ? 0 : Math.max(0, Math.floor(Math.min(u.head, (u.near - 0.8) / 2) * 10) / 10); if (u.e < 0.6) u.e = 0;
  }
  // 0.4 mm of punch plate must stay between the seats of two heads; at a corner a head reaches further out
  const seat = u => (u.x != null ? disc([u.x, u.y], u.D / 2 + (u.e ? u.e + 0.2 : 0), 48) : loopPts(u.e ? growLoop(u.loop, u.e + 0.2) : u.loop, 0.1));
  for (let n = 0; n < 12; n++) { let ok = true; for (let i = 0; i < ups.length; i++) for (let j = 0; j < i; j++) { const u = ups[i], q = ups[j], a = boxes[i], b = boxes[j]; if (!u.e && !q.e) continue; if (Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1) > 2.9 * (u.e + q.e) + 1) continue; const A = seat(u), B = seat(q); if (!G.inside(A[0], B) && !G.inside(B[0], A) && G.polyPolyDist(A, B).d >= 0.4) continue; ok = false; for (const w of [u, q]) { w.e = Math.floor(w.e * 8.8) / 10; if (w.e < 0.6) w.e = 0; } } if (ok) break; }
  for (const u of ups) {
    const { spots, e } = u, [mat, hard] = MATP(u), key = u.key + '|' + f(e, 2);
    let S = T.keys.get(key)?.solid; if (!S) { S = u.make(e, u.loop && e ? growLoop(u.loop, e) : null); if (u.loop && e) { const bot = u.z0; S = u.plug ? S : build(WORLD, outside([{ z0: bot, z1: v.zP1 - HEADH, loop: u.loop }, { z0: v.zP1 - HEADH, z1: v.zP1, loop: growLoop(u.loop, e) }])); } }
    const local = u.x != null; for (const q of spots) { const Q = H.SCREW[q.M], seat = v.zB - Q.k - 0.5, L = H.SCREW_L.find(l => l >= seat - v.zP1 + 1.5 * q.M), dep = L - (seat - v.zP1) + 2; drill(S, { x: q.x - (local ? u.x : 0), y: q.y - (local ? u.y : 0), z: v.zP1, r: q.M / 2, depth: dep, dir: -1 }); back.round(q.x, q.y, [[v.zP1, seat, Q.hole / 2], [seat, v.zB, Q.cb / 2]], 'screw'); T.add({ name: `Cap screw M${q.M} × ${L}`, key: `cs${q.M}|${L}`, grp: 'upper', role: 'screw', mat: '12.9', hard: '', std: 'ISO 4762', size: `M${q.M} × ${L}`, solid: () => H.capScrew(q.M, L), why: [say('screw', 'Punch screw', q.M, 'mm', 'the largest that leaves 2.5 mm of punch around it', `M${q.M}`, 'Holds the punch against the stripping force. Its head is sunk in the backing plate.', ['iso', 'own'])] }, at(q.x, q.y, seat)); }
    if (local) hold.round(u.x, u.y, e ? [[v.zP0, v.zP1 - HEADH, u.D / 2], [v.zP1 - HEADH, v.zP1, u.D / 2 + e + 0.2]] : [[v.zP0, v.zP1, u.D / 2]], 'punch'); else hold.bore(e ? [{ z0: v.zP0, z1: v.zP1 - HEADH, loop: u.loop }, { z0: v.zP1 - HEADH, z1: v.zP1, loop: growLoop(u.loop, e + 0.2) }] : [{ z0: v.zP0, z1: v.zP1, loop: u.loop }], 'punch');
    u.fix = spots.length ? `${spots.length} screw${spots.length > 1 ? 's' : ''} M${spots[0].M} from the backing plate` : e ? `a head ${f(e, 1)} mm wide on each side` : 'a tight fit in the punch plate, secured with a set screw';
    u.comp = T.add({ name: u.name, key, st: u.st, grp: 'upper', role: u.role, mat, hard, std: u.std || '', size: u.size(u.D ? u.D + 2 * e : 0), solid: S, kN: u.kN, why: [...u.why, say('held', 'Held by', '', '', u.fix, '', u.role === 'cut' ? 'When the die opens, the strip pulls on the punch.' : 'The punch stands on the hardened backing plate and is pulled back with the upper half.', ['own'])] }, local ? at(u.x, u.y) : at(0, 0));
  }
}


// ---------- bending blocks stand on the floor of their pocket and are screwed from outside ----------
function blocks(T) {
  const { lows, inserts, die, shoeL, lev: v } = T;
  const place = (q, floor, low, plate) => {
    const { i } = q, dep = Math.abs(floor - (low ? 0 : T.t)), [a, b] = q.A.v(q.v0, q.v1), S = prism(q.A.fr, q.make(dep), a, b), len = q.v1 - q.v0, M = q.w >= 17 ? 8 : q.w >= 13 ? 6 : q.w >= 10.5 ? 5 : 0, Q = H.SCREW[M]; let n = 0, Lx = 0;
    if (M) for (const k of len < 28 ? [0.5] : len < 140 ? [0.2, 0.8] : [0.1, 0.5, 0.9]) for (const d of [0, 0.05, -0.05, 0.1, -0.1, 0.15, -0.15]) {
      const vv = q.v0 + len * Math.min(0.92, Math.max(0.08, k + d)), x = i.w[0] + i.u[0] * q.mid + i.dir[0] * vv, y = i.w[1] + i.u[1] * q.mid + i.dir[1] * vv; if (low ? !shoeL.free(x, y, Q.cb / 2 + 1.5) : plate.bores.some(o => G.inside([x, y], o.pts) || G.distToPoly([x, y], o.pts) < Q.cb / 2 + 1.5)) continue;
      const seat = low ? v.zL + Q.k + 0.5 : v.zS - Q.k - 0.5, way = Math.abs(floor - seat), L = H.SCREW_L.find(l => l >= way + 1.2 * M); if (!L || L > way + dep - 3) continue; const into = L - way + 2;
      if (!drill(S, { x, y, z: floor, r: M / 2, depth: into, dir: low ? 1 : -1 })) continue; if (low) { shoeL.round(x, y, [[v.zL, seat, Q.cb / 2], [seat, -v.H, Q.hole / 2]], 'screw'); plate.bore([{ z0: -v.H, z1: 0, loop: circleLoop(x, y, Q.hole / 2) }], 'screw'); } else plate.round(x, y, [[T.t, seat, Q.hole / 2], [seat, v.zS, Q.cb / 2]], 'screw');
      T.add({ name: `Cap screw M${M} × ${L}`, key: `cs${M}|${L}`, grp: low ? 'lower' : 'stripper', role: 'screw', mat: '12.9', hard: '', std: 'ISO 4762', size: `M${M} × ${L}`, solid: () => H.capScrew(M, L), why: [say('screw', 'Block screw', M, 'mm', 'by the width of the block', `${f(q.w)} mm wide`, 'Pulls the block onto the floor of its pocket. The pocket walls take the side force.', ['iso', 'own'])] }, low ? { o: [x, y, seat], x: [1, 0, 0], z: [0, 0, -1] } : at(x, y, seat)); n++; Lx = L; break;
    }
    T.add({ name: q.name, key: `${low ? 'lb' : 'ub'}${i.st}|${q.name}`, st: i.st, grp: low ? 'lower' : 'stripper', role: 'bend', mat: '1.2379', hard: '58–60 HRC', size: `${f(q.w)} × ${f(len)} × ${f(dep + (q.high || 0))} mm`, solid: S, why: [...q.why, say('seat', 'Held by', '', '', n ? `its pocket and ${n} screw${n > 1 ? 's' : ''} M${M}` : 'a tight fit in its pocket', n ? `${n} × M${M} × ${Lx}` : '', 'The bend pushes the block sideways. The wall of the pocket takes that force, not the screws.', ['own'])] }, at(0, 0));
  };
  const mid = q => { const vm = (q.v0 + q.v1) / 2; return [q.i.w[0] + q.i.u[0] * q.mid + q.i.dir[0] * vm, q.i.w[1] + q.i.u[1] * q.mid + q.i.dir[1] * vm]; };
  for (const q of lows) place(q, die.floorAt(...mid(q)), true, die); for (const q of inserts) place(q, q.pad.floorAt(...mid(q)), false, q.pad);
}

// ---------- springs, guides, screws and shoes ----------
const AS = { 5: 14.2, 6: 20.1, 8: 36.6, 10: 58, 12: 84.3, 16: 157, 20: 245 }; // stress area of the thread, mm²
function framework(T) {
  const { D, lev: v, die, shoeL, hold, secs, W, t, cup, p } = T, F = D.F;
  const boxes = [die, shoeL, hold, ...secs.map(s => s.plate)].flatMap(q => [...q.bores.map(b => b.pts), ...q.pockets.map(k => k.poly)]).map(P => G.bbox(P)), x0 = Math.min(...boxes.map(b => b.x0)), x1 = Math.max(...boxes.map(b => b.x1)); let y0 = Math.min(0, ...boxes.map(b => b.y0)), y1 = Math.max(W, ...boxes.map(b => b.y1));
  const edge = 10 + 0.8 * v.need; T.edge = edge; let xA = Math.floor((x0 - edge) / 5) * 5, xB = Math.ceil((x1 + edge) / 5) * 5;
  // force each section of the stripper has to give
  secs.forEach((s, i) => {
    s.up = T.lifter.spots.filter(q => q.x >= s.x0 && q.x < s.x1).length * T.lifter.Fup;
    const mine = o => { const x = (o.at ? o.at[0] : 0) + o.st * p; return x >= s.x0 && x < s.x1; }; const cut = D.ops.filter(o => o.Fcut && (secs.length === 1 || mine(o))).reduce((q, o) => q + o.Fcut, 0); s.strip = cut * F.C; s.i = i;
    if (s.draw) { const n = D.parts.length; s.F = Math.max(s.draw.hold, 0.1 * s.draw.Fpunch) * n; s.need = say('bhf', 'Blank holder force', s.F, 'kN', s.draw.hold ? 'Siebel: p·A with p = 0.0025·Rm·((β − 1)³ + 0.005·d/t)' : '10 % of the sizing force', s.draw.hold ? `${f(s.draw.hold)} kN${s.draw.i ? ', half of the first draw' : ''}` : `0.1·${f(s.draw.Fpunch)} kN`, s.draw.hold ? 'Too little and the rim wrinkles, too much and the wall tears. Some books print the power 2 instead of 3, which gives up to a third more; set the springs in the try-out.' : 'Holds the rim flat while the wall is sized.', s.draw.hold ? ['siebel'] : ['own']); }
    else { const bend = cup ? 0 : F.form; s.F = 1.5 * s.strip + bend; s.need = say('stripF', 'Stripper force', s.F, 'kN', bend ? '1.5 × stripping force + bending force' : '1.5 × stripping force', `1.5·${f(F.C, 2)}·${f(cut)} kN${bend ? ` + ${f(bend)} kN` : ''}`, `The sheet grips the punches with about ${f(F.C * 100, 0)} % of the cutting force. The stripper pushes it off${bend ? ' and holds the part while its flanges are bent' : ''}.`, ['ming', 'bolj']); }
  });
  // choose springs: small ones that fit beside the strip; the shoe grows when they are long
  const Dp = xB - xA <= 300 ? 16 : xB - xA <= 600 ? 20 : 25, bo = Dp + 10, gapS = 6; T.Dp = Dp;
  const plan = (s, Hu, share = 1) => {
    const X0 = Math.max(s.x0, xA), X1 = Math.min(s.x1, xB), len = X1 - X0, np = s.draw || len < 170 ? 1 : 2 + Math.floor(len / 420), nb0 = Math.max(2, 1 + Math.ceil(len / 260)); let best = null;
    for (const q of H.pickSprings(s.F * share, s.travel, ENTRY + t, { counts: s.draw ? [2, 4, 6, 8, 12, 16].map(n => n * D.parts.length) : [4, 6, 8, 10, 12, 14, 16, 18, 20], Dmax: 40, Dgas: 100 })) {
      const top = q.gas ? v.zS + q.Lc : v.zS - 3 + q.Lc; if (top < v.zP0 + 5 || top > v.zB + Hu - 12) continue; const hold0 = q.gas ? q.n * q.f1 : q.n * q.k * q.pre / 1000; if (hold0 < s.up) continue;
      // shoulder screws carry the preload; a narrow blank holder makes do with one on each side, diagonally across
      const inside = !!s.draw, dS = q.D + (q.gas ? 1.4 : 0.6), rowOf = (n, b) => np * (bo + gapS) + n * (b.dk + 1 + gapS) + (inside ? 0 : q.n / 2 * (dS + gapS)) + 4, holds = n => H.SHOULDER.find(b => b.M >= 6 && 2 * n * AS[b.M] * 0.3 >= hold0 && b.dk <= (n >= nb0 + 4 ? 30 : 24)); let bolt = null, nb = nb0; for (; nb <= nb0 + 6 && !bolt; nb++) bolt = holds(nb); nb--; if (inside && (!bolt || rowOf(nb, bolt) > len) && holds(1)) { nb = 1; bolt = holds(1); } if (!bolt) continue;
      const row = rowOf(nb, bolt); const around = inside ? ring(T, s, q, dS) : null; if (inside && (!around || row > len)) continue;
      const wide = around ? Math.max(0, ...around.map(c => c[1] + dS / 2 - y1), ...around.map(c => y0 - c[1] + dS / 2)) : 0, cost = Math.max(0, row - len) * 0.6 + 0.8 * wide + q.D + 0.5 * q.n + (q.gas ? 14 : 0) + (bolt.dk > q.D ? bolt.dk - q.D : 0); if (!best || cost < best.cost) best = { ...q, cost, bolt, nb, np, row, len, inside, around, dS, top, hold0 };
    } return best;
  };
  const Hs0 = PLATES.filter(h => h >= v.Hu); let Hu = v.Hu, picks = null;
  // when no set gives the full force, the strongest one that fits is drawn and the check below says what is missing
  for (const share of [1, 0.8, 0.6, 0.45, 0.3, 0.2]) { for (const h of [...Hs0, 125, 160]) { const P = secs.map(s => plan(s, h) || (share < 1 ? plan(s, h, share) : null)); if (P.every(Boolean)) { Hu = h; picks = P; break; } } if (picks) break; } if (!picks) throw new Error('no standard spring fits beside this strip');
  v.HuNeed = v.Hu; v.Hu = Hu; v.zU = v.zB + Hu; T.shoeU.z1 = v.zU; for (const b of T.shoeU.bores) for (const s of b.secs) s.z1 = v.zU; secs.forEach((s, i) => { s.pick = picks[i]; });
  // springs around a draw may stand outside the strip; the rows beside it then move out
  for (const s of secs) if (s.pick.around) for (const [, y] of s.pick.around) { y0 = Math.min(y0, y - s.pick.dS / 2); y1 = Math.max(y1, y + s.pick.dS / 2); }
  // the plates grow when the row beside the strip needs more length
  const more = secs.length === 1 ? Math.max(0, picks[0].row - (xB - xA)) : 0; if (more) { xA -= step(more / 2, 5); xB += step(more / 2, 5); } if (cup) { const s = secs[0], g = picks[0].row - (Math.min(s.x1, xB) - xA); if (g > 0) xA -= step(g, 5); const e = secs[secs.length - 1], g2 = picks[picks.length - 1].row - (xB - e.x0); if (g2 > 0) xB += step(g2, 5); }
  const len = xB - xA, rM = Math.max(bo / 2, ...secs.map(s => Math.max(s.pick.inside ? 0 : s.pick.dS / 2, (s.pick.bolt.dk + 1) / 2))), yi = [y0 - 4 - rM, y1 + 4 + rM], area = len * (y1 - y0 + 4 * rM + 60), M = area < 25000 ? 8 : area < 60000 ? 10 : 12, Q = H.SCREW[M], rS = Q.cb / 2, yo = [yi[0] - rM - 4 - rS, yi[1] + rM + 4 + rS], Y0 = Math.floor((yo[0] - rS - 5) / 5) * 5, Y1 = Math.ceil((yo[1] + rS + 5) / 5) * 5; T.box = { xA, xB, Y0, Y1, yi, yo, rM, area };
  T.outer = rectLoop(xA, Y0, xB, Y1); v.zU = v.zB + v.Hu;

  // row beside the strip: guide pins at the ends, springs and shoulder screws spread between them
  secs.forEach((s, si) => {
    const q = s.pick, X0 = Math.max(s.x0, xA) + (si ? 0.5 : 0), X1 = Math.min(s.x1, xB) - (si < secs.length - 1 ? 0.5 : 0); s.X0 = X0; s.X1 = X1; const ns = q.inside ? 0 : q.n / 2;
    for (const side of [0, 1]) {
      const y = yi[side], mid = [...Array.from({ length: ns }, (_, i) => ({ k: 's', at: (i + 0.5) / ns })), ...Array.from({ length: q.nb }, (_, i) => ({ k: 'b', at: (i + 0.5) / q.nb + 1e-3 })), ...Array.from({ length: Math.max(0, q.np - 2) }, (_, i) => ({ k: 'p', at: (i + 1) / (q.np - 1) + 2e-3 }))].sort((a, b) => a.at - b.at), items = q.np === 1 ? (side ? [...mid, { k: 'p' }] : [{ k: 'p' }, ...mid]) : [{ k: 'p' }, ...mid, { k: 'p' }];
      const wd = z => (z.k === 'p' ? bo : z.k === 'b' ? q.bolt.dk + 1 : q.dS), sum = items.reduce((a, z) => a + wd(z), 0), g = (X1 - X0 - sum) / (items.length + 1); let x = X0 + g; for (const z of items) { z.x = x + wd(z) / 2; x += wd(z) + g; if (z.k === 'p') pin(T, s, z.x, y); else if (z.k === 'b') bolt(T, s, z.x, y); else spring(T, s, z.x, y); }
    }
    if (q.inside) for (const [x, y] of q.around) spring(T, s, x, y);
  });
  joints(T); screws(T, M); posts(T);
}
// springs around the drawing punches: on a circle close to the punch, or in rows across the strip when the
// neighbouring stations leave no room for a circle. Always symmetric about the punch, so the holder stays level.
function ring(T, s, q, dS) {
  const { p, D, hold, back, shoeU } = T, per = q.n / D.parts.length, key = per + '|' + dS, memo = s.rings || (s.rings = new Map()); if (memo.has(key)) return memo.get(key); memo.set(key, null);
  const rP = s.draw.stage.d / 2, R = rP + 5 + dS / 2, xm = p / 2 - dS / 2 - 3, gap = dS + 4; if (per % 2 || xm < 0) return null;
  const on = A => A.map(a => [R * Math.cos(a), R * Math.sin(a)]), a0 = Math.max(Math.PI / 4, xm < R ? Math.acos(xm / R) : 0), tries = per === 2 ? [on([Math.PI / 2, -Math.PI / 2])] : per === 4 ? [on([a0, Math.PI - a0, -a0, a0 - Math.PI])] : per === 6 ? [on([a0, Math.PI / 2, Math.PI - a0, -a0, -Math.PI / 2, a0 - Math.PI])] : [];
  const cols = 2 * xm >= gap ? [-xm, xm] : [0], rows = per / 2 / cols.length; if (rows % 1 === 0) tries.push([1, -1].flatMap(m => cols.flatMap(x => Array.from({ length: rows }, (_, i) => [x, m * (Math.sqrt(Math.max(0, R * R - x * x)) + i * gap)]))));
  for (const P of tries) { const all = D.parts.flatMap(c => P.map(z => [c.c[0] + s.draw.st * p + z[0], c.c[1] + z[1]])); if (all.every((a, i) => all.every((b, j) => j >= i || Math.hypot(a[0] - b[0], a[1] - b[1]) >= gap - 1e-6) && D.parts.every(c => Math.hypot(a[0] - c.c[0] - s.draw.st * p, a[1] - c.c[1]) >= R - 1e-6)) && all.every(a => [hold, back, shoeU].every(b => b.free(a[0], a[1], dS / 2 + 1.5)))) { memo.set(key, all); return all; } }
  return null;
}
const upper = T => [T.hold, T.back, T.shoeU];
function pin(T, s, x, y) {
  const { lev: v, Dp: d, die, hold } = T, bo = d + 10, zEnd = -0.8 * v.H, L = v.zP1 - zEnd; s.plate.round(x, y, [[T.t, v.zS, bo / 2]], 'bush'); die.round(x, y, [[-v.H, 0, bo / 2]], 'bush'); hold.round(x, y, [[v.zP0, v.zP1 - HEADH, d / 2], [v.zP1 - HEADH, v.zP1, d / 2 + 2.2]], 'pin'); s.pins = (s.pins || 0) + 1; T.pinAt = [...(T.pinAt || []), [x, y, bo / 2]];
  const why = [say('pin', 'Guide pin', d, 'mm', '16 mm up to 300 mm die length, 20 mm up to 600, 25 mm above', `die length ${f(T.box.xB - T.box.xA, 0)} mm`, 'Lines up stripper, punch plate and die plate, so the stripper can guide the punches.', ['own'])];
  T.add({ name: `Guide pin Ø${d}`, key: 'gpin', grp: 'upper', role: 'guide', mat: '1.7131', hard: '60–62 HRC', size: `Ø${d} × ${f(L)} mm`, solid: () => H.roundPunch({ d, D: d, K: d + 4, z0: zEnd, zs: zEnd, z1: v.zP1 }), why }, at(x, y));
  T.add({ name: `Guide bush Ø${d}, stripper`, key: 'gbs', grp: 'stripper', role: 'guide', drop: s.travel, sec: s.i, mat: '1.3505', hard: '60–62 HRC', size: `Ø${d} / Ø${bo} × ${f(v.Hs)} mm`, solid: () => H.bush(d, bo, v.Hs), why }, at(x, y, T.t));
  T.add({ name: `Guide bush Ø${d}, die plate`, key: 'gbd', grp: 'lower', role: 'guide', mat: '1.3505', hard: '60–62 HRC', size: `Ø${d} / Ø${bo} × ${f(v.H)} mm`, solid: () => H.bush(d, bo, v.H), why }, { o: [x, y, 0], x: [1, 0, 0], z: [0, 0, -1] });
}
function bolt(T, s, x, y) {
  const { lev: v } = T, b = s.pick.bolt, L = H.SHOULDER_L.find(l => l >= v.zP0 + 6 - v.zS + s.travel) || 200, seat = v.zS - s.travel + L; s.plate.round(x, y, [[v.zS - b.b - 2, v.zS, b.M / 2]], 'bolt'); stack(upper(T), x, y, [[v.zP0, seat, b.D / 2 + 0.25], [seat, v.zU, b.dk / 2 + 0.5]], 'bolt'); s.boltTop = v.zS + L + b.k;
  T.add({ name: `Shoulder screw Ø${b.D} × ${L}`, key: `sh${b.D}|${L}|${s.i}`, grp: 'stripper', sec: s.i, role: 'screw', mat: '12.9', hard: '', std: 'ISO 7379', size: `Ø${b.D} × ${L}, M${b.M}`, solid: () => H.shoulderScrew(b, L), why: [say('bolt', 'Shoulder length', L, 'mm', 'next standard length that leaves 6 mm of punch plate under the head', `${f(v.zP0 - v.zS)} + ${f(s.travel)} + 6 mm`, `Hangs the stripper from the upper half and lets it move ${f(s.travel)} mm. It also carries the preload of the springs.`, ['iso'])] }, at(x, y, v.zS + L));
}
function spring(T, s, x, y) {
  const { lev: v } = T, q = s.pick, use = q.gas ? 0 : q.k * q.pre / 1000;
  if (!q.gas) { const z = v.zS - 3; s.plate.round(x, y, [[z, v.zS, q.dS / 2]], 'spring'); stack(upper(T), x, y, [[v.zP0, z + q.Lc, q.dS / 2]], 'spring');
    T.add({ name: `Die spring Ø${q.D} × ${q.L0}, ${q.name}`, key: `sp|${q.cls}|${q.D}|${q.L0}|${f(q.Lc, 2)}`, grp: 'spring', sec: s.i, role: 'spring', coil: { D: q.D, L: q.Lc }, mat: 'bought', hard: '', std: 'ISO 10243', size: `Ø${q.D} × ${q.L0} mm, ${f(q.k, 1)} N/mm`, color: q.color, solid: () => H.springTube(q.D, q.Lc), why: [s.need, say('spring', 'Force of the springs', q.F, 'kN', 'number × rate × (preload + travel left when the punches leave the sheet)', `${q.n} × ${f(q.k, 1)} N/mm × ${f(q.pre + s.travel - ENTRY - T.t)} mm`, `Pressed ${f(q.most)} mm in all, ${f(q.most / q.L0 * 100, 0)} % of the free length, which gives a normal service life. The preload is ${f(use, 2)} kN each.`, [q.src])] }, at(x, y, z)); return; }
  const G0 = q, Lb = G0.L0 - G0.S, zm = v.zS + q.Lc - Lb; stack(upper(T), x, y, [[v.zP0, v.zS + q.Lc, q.dS / 2]], 'spring'); const why = [s.need, say('gas', 'Force of the gas springs', q.F, 'kN', 'number × initial force', `${q.n} × ${f(q.f1)} kN, stroke ${q.S} mm for ${f(s.travel)} mm of travel`, 'Coil springs with this force would need more room than there is beside the strip.', [q.src])];
  T.add({ name: `Gas spring ${f(q.f1)} kN, stroke ${q.S}`, key: `gsb${q.S}|${q.n}|${G0.D}|up`, grp: 'upper', role: 'spring', mat: 'bought', hard: '', std: 'ISO 11901', size: `Ø${q.D} × ${q.L0} mm`, color: q.color, solid: () => H.gasBody(G0), why }, at(x, y, zm));
  T.add({ name: `Rod of gas spring ${f(q.f1)} kN, stroke ${q.S}`, key: `gsr${q.S}|${G0.D}|${f(q.Lc, 2)}`, part: true, grp: 'stripper', sec: s.i, role: 'spring', mat: 'bought', hard: '', std: '', size: '', color: '#dfe3e8', solid: () => H.gasRod(G0, q.Lc - Lb + s.travel + 2), why }, at(x, y, v.zS));
}
// long die plates are made in sections; the joints keep clear of every opening
function joints(T) {
  const { die, box: { xA, xB } } = T, n = Math.ceil((xB - xA) / 400), I = [...die.bores.map(b => b.pts), ...die.join().map(g => g.rings[0])].map(P => { const b = G.bbox(P); return [b.x0 - 5, b.x1 + 5]; }).sort((a, b) => a[0] - b[0]), gaps = []; let e = -1e9; for (const [a, b] of I) { if (a > e && e > -1e8) gaps.push([e, a]); e = Math.max(e, b); }
  const cut = []; for (let i = 1; i < n; i++) { const want = xA + (xB - xA) * i / n, near = gaps.filter(g => g[0] > xA + 60 && g[1] < xB - 60).map(g => Math.max(g[0], Math.min(g[1], want))).sort((a, b) => Math.abs(a - want) - Math.abs(b - want))[0]; if (near != null && cut.every(c => Math.abs(c - near) > 90)) cut.push(near); }
  T.jointWant = n; T.jointGaps = gaps; T.xs = [xA, ...cut.sort((a, b) => a - b).map(x => Math.round(x * 100) / 100), xB];
}
function screws(T, M) {
  const { lev: v, die, shoeL, hold, back, shoeU, xs, box: { yo } } = T, Q = H.SCREW[M], dd = M, rs = Q.cb / 2 + 5, seat = -Q.k - 1, L = H.SCREW_L.find(l => l >= v.H + seat + 1.5 * M), seatU = v.zU - Q.k - 1, Lu = H.SCREW_L.find(l => l >= seatU - v.zP1 + 1.2 * M);
  const put = (x, y, low) => { if (low) { die.round(x, y, [[-v.H, seat, Q.hole / 2], [seat, 0, Q.cb / 2]], 'screw'); shoeL.round(x, y, [[seat - L - 4 > v.zL + 3 ? seat - L - 4 : v.zL, -v.H, M / 2]], 'screw'); } else { shoeU.round(x, y, [[v.zB, seatU, Q.hole / 2], [seatU, v.zU, Q.cb / 2]], 'screw'); back.round(x, y, [[v.zP1, v.zB, Q.hole / 2]], 'screw'); hold.round(x, y, [[seatU - Lu - 3 > v.zP0 + 3 ? seatU - Lu - 3 : v.zP0, v.zP1, M / 2]], 'screw'); }
    const l = low ? L : Lu; T.add({ name: `Cap screw M${M} × ${l}`, key: `cs${M}|${l}`, grp: low ? 'lower' : 'upper', role: 'screw', mat: '12.9', hard: '', std: 'ISO 4762', size: `M${M} × ${l}`, solid: () => H.capScrew(M, l), why: [say('screwP', 'Plate screws', M, 'mm', 'M8 below 250 cm² of plate, M10 below 600 cm², M12 above', `${f(T.box.area / 100, 0)} cm²`, 'Hold the plates together. They are not meant to take side forces; the dowels do that.', ['naranje', 'iso'])] }, at(x, y, low ? seat : seatU)); };
  const dw = (x, y, low) => { const l = H.DOWEL_L.find(q => q >= (low ? v.H : v.Hp + v.Hb) * 0.7 + 1.5 * dd) || 80, z = low ? -v.H - 1.5 * dd : v.zB + 1.5 * dd - l; stack(low ? [die, shoeL] : [hold, back, shoeU], x, y, low ? [[z, z + l, dd / 2], [z + l, 0, dd / 2 + 0.3]] : [[v.zP0, z, dd / 2 + 0.3], [z, v.zB + 1.5 * dd, dd / 2]], 'dowel'); T.add({ name: `Dowel pin Ø${dd} × ${l}`, key: `dw${dd}|${l}`, grp: low ? 'lower' : 'upper', role: 'screw', mat: '100Cr6', hard: '60 HRC', std: 'ISO 8734', size: `Ø${dd} × ${l}`, solid: () => H.dowel(dd, l), why: [say('dowel', 'Dowel pins', dd, 'mm', 'same diameter as the screws, two per plate at opposite corners', `Ø${dd} mm`, 'Two pins fix the position of a plate, so it goes back to the same place after grinding.', ['lecture', 'iso'])] }, at(x, y, z)); };
  // lower half: every section of the die plate has its own screws and two dowels
  for (let i = 0; i + 1 < xs.length; i++) { const a = xs[i] + rs, b = xs[i + 1] - rs, n = Math.max(2, 1 + Math.ceil((b - a) / 150)); for (const y of yo) for (let k = 0; k < n; k++) put(a + (b - a) * k / (n - 1), y, true); const d = Math.min(rs + dd, (b - a) / (n - 1) / 2); dw(a + d, yo[0], true); dw(b - d, yo[1], true); }
  const a = xs[0] + rs, b = xs[xs.length - 1] - rs, n = Math.max(2, 1 + Math.ceil((b - a) / 150)); for (const y of yo) for (let k = 0; k < n; k++) put(a + (b - a) * k / (n - 1), y, false); const d = Math.min(rs + dd, (b - a) / (n - 1) / 2); dw(a + d, yo[0], false); dw(b - d, yo[1], false); T.M = M;
}
function posts(T) {
  const { lev: v, box: q, W, lift, shoeL, shoeU } = T, len = q.xB - q.xA, d = len <= 250 ? 25 : len <= 400 ? 32 : len <= 630 ? 40 : len <= 1000 ? 50 : 63, od = d + 14, fl = od + 12, xs = [q.xA - 6 - fl / 2, q.xB + 6 + fl / 2], ys = [Math.min(q.Y0 + fl / 2, -(fl / 2 + 6)), Math.max(q.Y1 - fl / 2, W + fl / 2 + 6)], trav = Math.max(...T.secs.map(s => s.travel)), need = trav + lift + 15, hf = Math.max(10, step(need - v.Hu + 3, 5)), hz = Math.min(hf, v.zB + v.H - 10);
  T.shoe = { x0: Math.floor((xs[0] - fl / 2 - 8) / 5) * 5, x1: Math.ceil((xs[1] + fl / 2 + 8) / 5) * 5, y0: Math.floor((Math.min(q.Y0, ys[0] - fl / 2) - 8) / 5) * 5, y1: Math.ceil((Math.max(q.Y1, ys[1] + fl / 2) + 8) / 5) * 5 }; const L = v.zU - 3 - (v.zL + 2);
  const why = [say('post', 'Guide post', d, 'mm', 'by die length: 25 up to 250 mm, 32 up to 400, 40 up to 630, 50 up to 1000, 63 above', `${f(len, 0)} mm`, 'The posts line up both halves before any tool touches the strip. Automotive standards ask for 50 mm.', ['own', 'adient']), say('engage', 'Overlap of post and bush', v.Hu + hz - 3, 'mm', 'stripper travel + strip lift + 15 mm', `${f(trav)} + ${f(lift)} + 15 = ${f(need)} mm needed`, 'The bushes must sit on the posts before the stripper reaches the strip.', ['own'])];
  for (const x of xs) for (const y of ys) { shoeL.round(x, y, [[v.zL, -v.H, d / 2]], 'post'); shoeU.round(x, y, [[v.zB, v.zU, od / 2]], 'post'); T.add({ name: `Guide post Ø${d}`, key: 'post', grp: 'lower', role: 'guide', mat: '1.7131', hard: '60–62 HRC', std: 'ISO 9182', size: `Ø${d} × ${f(L, 0)} mm`, solid: () => H.post(d, L), why }, at(x, y, v.zL + 2)); T.add({ name: `Guide bush Ø${d}`, key: 'pbush', grp: 'upper', role: 'guide', mat: '1.3505', hard: '60–62 HRC', std: 'ISO 9448', size: `Ø${d} / Ø${od} × ${f(v.Hu + hz, 0)} mm`, solid: () => H.bush(d, od, v.Hu + hz - 0.5, fl, hz), why }, at(x, y, v.zB - hz)); }
  T.post = { d, need, have: v.Hu + hz - 3 };
  // the lower shoe as a beam: over the opening of the press table, or between the riser bars
  const below = Math.max(0, v.zL - Math.min(T.under ?? 0, 0)); T.feet = below > 0.6 ? up(below + 12, [32, 40, 50, 63, 80, 100, 125, 160, 200]) : 0;
  const s = T.shoe, F = 0.8 * T.D.F.cut * 1000, span = T.feet ? s.y1 - s.y0 - 90 : W + 40, b = s.x1 - s.x0, I = b * v.Hl ** 3 / 12; T.sag = { F, span, b, I, f: F * span ** 3 / (48 * 210000 * I), lim: Math.max(T.c / 2, 0.02) };
}

// ---------- the strip as a solid, as it lies in the closed die ----------
// cup of one draw stage hanging from the strip: profile for the modeller and the radius where the flat metal starts
export function cupProfile(s, t, hole = 0) {
  const R = (s.d - t) / 2, rt = R + t + s.rd, zc = -s.rd, b = -s.H, rp = s.rp, end = hole ? [line([R - rp, b + t], [hole, b + t]), line([hole, b + t], [hole, b]), line([hole, b], [R - rp, b])] : [line([R - rp, b + t], [0, b + t]), line([0, b], [R - rp, b])];
  return { r: rt, prof: [arc([rt, t], [R, zc], [rt, zc], s.rd + t, true), line([R, zc], [R, b + t + rp]), arc([R, b + t + rp], [R - rp, b + t], [R - rp, b + t + rp], rp, false), ...end, arc([R - rp, b], [R + t, b + t + rp], [R - rp, b + t + rp], rp + t, true), line([R + t, b + t + rp], [R + t, zc]), arc([R + t, zc], [rt, 0], [rt, zc], s.rd, false)] };
}
// the strip and the finished part as solids, without the die around them
export function stripSolids(L) {
  const D = L.win.detail, T = { D, t: L.t, p: D.p, N: D.N, cup: D.cup || null, metal: stripShape(D), part: L.part, mat: L.mat, comps: [], add(o, a) { const q = { id: T.comps.length, ...o, color: COLOR.strip, at: [a] }; T.comps.push(q); return q; } };
  stripBody(T); return T.comps;
}
function stripBody(T) {
  const { D, t, p, N, cup, part } = T, Z = cup ? stripShape(D, false) : T.metal, loops = g => g.map((r, i) => { const L = toLoop(r); return i ? reverseLoop(L) : L; }), has = (g, q) => G.inside(q, g[0]) && !g.slice(1).some(h => G.inside(q, h)), all = [];
  for (let k = 0; k < N; k++) for (const i of bendsAt(D, k)) all.push({ p: [i.p[0] + k * p, i.p[1]], dir: i.dir, u: i.u, BA: i.BA, ang: i.ang * D2R, up: i.up, R: i.R, s0: -0.02, s1: i.len + 0.02, probe: [0.5, 0.3, 0.7, 0.1, 0.9].map(m => [i.p[0] + k * p + i.dir[0] * i.len * m + i.u[0] * i.BA / 2, i.p[1] + i.dir[1] * i.len * m + i.u[1] * i.BA / 2]) });
  const mine = g => all.filter(b => b.probe.some(q => has(g, q))), add = (name, key, solid, why) => T.add({ name, key, grp: 'strip', role: 'strip', mat: T.mat.short, hard: '', size: `${f(t, 2)} mm sheet`, solid, why }, at(0, 0));
  // holes in the bottom of a finished cup, dx along the strip and dz above it
  const pierce = (S, h, dx, dz) => drill(S, { x: h.c[0] + dx, y: h.c[1], z: dz - cup.final.H + t, r: h.d / 2, through: dz - cup.final.H });
  const cups = [], stageAt = k => { const o = D.ops.filter(q => q.kind === 'draw' && q.st <= k).pop(); return o ? o.stage : null; }, trim = cup ? D.ops.find(o => o.kind === 'blank').st : 0; if (cup) for (let k = cup.first; k < trim; k++) for (const q of D.parts) cups.push({ x: q.c[0] + k * p, y: q.c[1], ...cupProfile(stageAt(k), t) });
  T.strips = Z.strip.map((g, i) => { const own = cups.filter(c => G.inside([c.x + c.r + 0.01, c.y], g[0])), S = foldSheet({ loops: [...loops(g), ...own.map(c => circleLoop(c.x, c.y, c.r, false))], t, bends: mine(g), root: [1e9, 1e9], cups: own }); for (const o of D.ops) if (o.loc === 'bottom') for (let k = o.st; k < trim; k++) pierce(S, o.rounds[0], k * p, 0); return add(Z.strip.length > 1 ? `Strip ${i + 1}` : 'Strip', `strip${i}`, S, [say('strip', 'Strip', D.W, 'mm wide', 'from the strip layout', `pitch ${f(D.p)} mm, ${N} stations`, 'Shown as it lies in the closed die: every station at the end of its stroke.', ['own'])]); });
  const why = [say('part', 'Finished part', 1, 'per station', 'last station', `${D.out} part${D.out > 1 ? 's' : ''} per stroke`, 'The part as it leaves the die.', ['own'])];
  if (Z.parts.length) { const base = part.facePts.get(part.base) || part.outer; T.done = Z.parts.map((g, i) => { let root = [1e9, 1e9]; for (const q of D.parts) { const F = base.map(z => { const w = q.pt(z); return [w[0] + (N - 1) * p, w[1]]; }), b = G.bbox(F); if (!has(g, [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]) && !F.some(z => G.inside(z, g[0]))) continue; let m = 0; for (let x = b.x0 + b.w / 24; x < b.x1; x += b.w / 12) for (let y = b.y0 + b.h / 24; y < b.y1; y += b.h / 12) if (has([F], [x, y]) && has(g, [x, y])) { const d = Math.min(G.distToPoly([x, y], F), 20); if (d > m) { m = d; root = [x, y]; } } } return add('Finished part', `part${i}`, foldSheet({ loops: loops(g), t, bends: mine(g), root }), why); }); }
  else T.done = D.parts.map((q, i) => { const dx = (D.ops.find(o => o.kind === 'blank' && o.part === q.i) || { st: N - 1 }).st * p, lower = { ...WORLD, o: [0, 0, -ENTRY - t] }; let L; if (cup) { const o = [q.c[0] + dx, q.c[1]], P = cupProfile(cup.final, t); L = { loops: [circleLoop(o[0], o[1], cup.Df / 2), ...q.holes.filter(h => h.loc !== 'bottom').map(h => circleLoop(h.round.c[0] + dx, h.round.c[1], h.round.d / 2, false)), circleLoop(o[0], o[1], P.r, false)], cups: [{ x: o[0], y: o[1], ...P }] }; } else L = { loops: [toLoop(move(q.poly, dx)), ...q.holes.map(h => (h.round ? circleLoop(h.round.c[0] + dx, h.round.c[1], h.round.d / 2, false) : reverseLoop(toLoop(move(h.poly, dx)))))] }; const S = foldSheet({ ...L, t, bends: [], root: [1e9, 1e9], fr: lower }); if (cup) for (const h of q.holes) if (h.loc === 'bottom') pierce(S, h.round, dx, -ENTRY - t); return add('Finished part', `part${i}`, S, why); });
}

// ---------- plates, parts list, checks ----------
// what decides the thickness of the die plate: [rule, numbers, needed mm]
function plateRule(T) {
  const v = T.lev, t = T.t, cut = `10 + 5·${f(t, 2)} + 0.7·√(${f(v.big.a)} + ${f(v.big.b)}) = ${f(v.need)} mm`; if (v.deep && v.deep + 10 > Math.max(v.need, v.ring)) return ['deepest pocket + 10 mm', `${f(v.deep)} + 10 = ${f(v.deep + 10)} mm; the cutting force alone needs ${f(v.need)} mm`, v.deep + 10, 'The deepest pocket'];
  if (v.floor > Math.max(v.need, v.ring)) return ['cup depth + cutting land + 8 mm', `${f(v.floor - v.land - 8)} + ${f(v.land)} + 8 = ${f(v.floor)} mm; the cutting force alone needs ${f(v.need)} mm`, v.floor, 'The hole in the bottom of the cup']; if (v.ring > v.need) return ['draw radius + 16 mm for the ring and its seat', `${f(v.ring - 16)} + 16 = ${f(v.ring)} mm; the cutting force alone needs ${f(v.need)} mm`, v.ring, 'The largest draw ring']; return ['H = 10 + 5t + 0.7·√(a + b)', cut, v.need, 'The cutting force'];
}
const PLATE_WHY = {
  die: T => [say('dieH', 'Die plate thickness', T.lev.H, 'mm', ...plateRule(T).slice(0, 2), 'A thinner plate bends under the cutting force and its edges chip. The next stock thickness is used.', ['bolj', 'own']), say('land', 'Straight land', T.lev.land, 'mm', '3t, between 4 and 9.5 mm', `3·${f(T.t, 2)} = ${f(3 * T.t, 2)} mm`, 'Below the land the opening is 0.75 mm wider on each side, so slugs fall freely. The land also sets how often the plate can be ground.', ['mursix', 'adient']), say('edge', 'Steel around the openings', T.edge, 'mm', '10 mm + 0.8 × required thickness', `10 + 0.8·${f(T.lev.need)} mm`, 'The cutting force also pushes the openings apart.', ['bolj'])],
  stripper: T => [say('strH', 'Stripper thickness', T.lev.Hs, 'mm', T.lev.high ? 'deepest pocket + 12 mm' : 'largest of 0.5 × die plate, 20 mm and what guides the punches when the die is open', T.lev.high ? `${f(T.lev.high)} + 12 mm` : `0.5·${T.lev.H0} mm; travel ${f(T.lev.travel)} mm`, 'It strips the sheet off the punches and guides their tips, so it must stay flat and never leave the punches.', ['bolj', 'own'])],
  hold: T => [say('ppH', 'Punch plate thickness', T.lev.Hp, 'mm', '0.75 × die plate', `0.75·${T.lev.H0} mm`, 'Holds the punches upright.', ['bolj'])],
  back: T => [say('bpH', 'Backing plate thickness', T.lev.Hb, 'mm', '6 to 12 mm, hardened', `${T.lev.Hb} mm`, 'Small punch heads would sink into the soft shoe.', ['bolj', 'ming'])],
  shoeU: T => [say('usH', 'Upper shoe thickness', T.lev.Hu, 'mm', T.lev.Hu > T.lev.HuNeed ? 'thick enough for the springs' : '1.25 × die plate', T.lev.Hu > T.lev.HuNeed ? `1.25·${T.lev.H0} mm would do for the force; the springs need more height` : `1.25·${T.lev.H0} mm`, 'Spreads the press force over all stations.', ['bolj', 'own'])],
  shoeL: T => [say('lsH', 'Lower shoe thickness', T.lev.Hl, 'mm', T.lev.Hl > T.lev.HlRule ? 'thicker than 1.75 × die plate, until it sags less than half the cutting clearance' : '1.75 × die plate', T.lev.Hl > T.lev.HlRule ? `${T.lev.HlRule} mm would do by the rule; at ${T.lev.Hl} mm it sags ${f(T.sag.f, 3)} mm` : `1.75·${T.lev.H0} mm; it sags ${f(T.sag.f, 3)} mm`, 'It spans the opening of the press table, so it carries the die in bending.', ['bolj', 'ijert'])],
};
function finish(T) {
  const { D, lev: v, die, shoeL, shoeU, hold, back, secs, xs, box: q, shoe, t, mat, L } = T, dim = (a, b, h) => `${f(a, 0)} × ${f(b, 0)} × ${f(h, 0)} mm`, plate = (P, name, o) => T.add({ name, key: 'pl|' + name, role: 'plate', cuts: P.bores.length + P.pockets.length, ...o }, at(0, 0)), sub = (P, a, b) => { const Q = new Plate(P.name, P.z0, P.z1, P.side), mid = z => { const k = G.bbox(z); return (k.x0 + k.x1) / 2; }; Q.bores = P.bores.filter(z => mid(z.pts) > a && mid(z.pts) < b); Q.pockets = P.pockets.filter(z => mid(z.poly) > a && mid(z.poly) < b); return Q; };
  const feet = T.feet, below = Math.max(0, v.zL - Math.min(T.under ?? 0, 0));
  for (let i = 0; i + 1 < xs.length; i++) plate(sub(die, xs[i], xs[i + 1]), xs.length > 2 ? `Die plate, section ${i + 1}` : 'Die plate', { grp: 'lower', mat: '1.2379', hard: '60–62 HRC', size: dim(xs[i + 1] - xs[i], q.Y1 - q.Y0, v.H), color: COLOR.plate, solid: () => sub(die, xs[i], xs[i + 1]).solid(rectLoop(xs[i], q.Y0, xs[i + 1], q.Y1)), why: [...PLATE_WHY.die(T), ...(xs.length > 2 ? [say('split', 'Sections', xs.length - 1, '', 'no section much longer than 400 mm; joints at least 5 mm from every opening', `${f(q.xB - q.xA, 0)} mm long`, 'A long plate warps when it is hardened, and a damaged section can be replaced on its own.', ['own'])] : [])] });
  plate(shoeL, 'Lower shoe', { grp: 'lower', mat: '1.1730', hard: '', size: dim(shoe.x1 - shoe.x0, shoe.y1 - shoe.y0, v.Hl), color: COLOR.shoe, solid: () => shoeL.solid(roundRect(shoe.x0, shoe.y0, shoe.x1, shoe.y1, 8)), why: PLATE_WHY.shoeL(T) });
  secs.forEach((s, i) => { const y0 = q.yi[0] - q.rM - 5, y1 = q.yi[1] + q.rM + 5; plate(s.plate, secs.length > 1 ? (s.draw ? `Blank holder, station ${s.draw.st + 1}` : `Stripper, section ${i ? 2 : 1}`) : 'Stripper', { grp: 'stripper', sec: i, mat: '1.2379', hard: '54–56 HRC', size: dim(s.X1 - s.X0, y1 - y0, v.Hs), color: COLOR.stripper, solid: () => s.plate.solid(rectLoop(s.X0, y0, s.X1, y1)), why: [...PLATE_WHY.stripper(T), say('travel', 'Travel', s.travel, 'mm', s.draw ? 'depth of the cup + 1 mm' : 'deepest tool below the die face + sheet + 1 mm', s.draw ? `${f(s.draw.stage.H)} + 1 mm` : `${f(s.travel - t - 1)} + ${f(t, 2)} + 1 mm`, s.draw ? 'The blank holder touches first and holds the rim until the cup is drawn. Each draw has a holder of its own, so its force can be set on its own.' : 'The stripper clamps the strip before the first tool touches it.', ['own'])] }); });
  plate(hold, 'Punch plate', { grp: 'upper', mat: '1.2312', hard: '30–32 HRC', size: dim(q.xB - q.xA, q.Y1 - q.Y0, v.Hp), color: COLOR.plate, solid: () => hold.solid(T.outer), why: PLATE_WHY.hold(T) });
  plate(back, 'Backing plate', { grp: 'upper', mat: '1.2842', hard: '56–58 HRC', size: dim(q.xB - q.xA, q.Y1 - q.Y0, v.Hb), color: '#98a3b1', solid: () => back.solid(T.outer), why: PLATE_WHY.back(T) });
  plate(shoeU, 'Upper shoe', { grp: 'upper', mat: '1.1730', hard: '', size: dim(shoe.x1 - shoe.x0, shoe.y1 - shoe.y0, v.Hu), color: COLOR.shoe, solid: () => shoeU.solid(roundRect(shoe.x0, shoe.y0, shoe.x1, shoe.y1, 8)), why: PLATE_WHY.shoeU(T) });
  if (feet) for (const y of [shoe.y0, shoe.y1 - 45]) T.add({ name: 'Riser bar', key: 'riser', grp: 'lower', role: 'plate', mat: '1.1730', hard: '', size: dim(shoe.x1 - shoe.x0, 45, feet), color: COLOR.shoe, solid: () => prism(WORLD, rectLoop(shoe.x0, 0, shoe.x1, 45), -feet, 0), why: [say('feet', 'Riser height', feet, 'mm', 'what sticks out below the shoe + 12 mm', `${f(below)} + 12 mm`, 'Room for the spring housings, and for the parts and slugs that drop through.', ['own'])] }, at(0, y, v.zL));
  for (const k of T.comps) { k.qty = k.at.length; k.color = k.color || COLOR[k.role] || '#aab2bd'; if (k.sec == null) k.sec = 0; const m = tessellate(k.solid, true); k.mesh = m; k.vol = Math.abs(meshVolume(m)); k.kg = k.vol * (k.grp === 'strip' ? mat.rho : 7850) * 1e-9; }
  // ---------- press ----------
  const kN = D.F.total, t0 = kN / 9.81, rated = pressFor(kN), shut = v.zU - v.zL + feet, trav = Math.max(...secs.map(s => s.travel)), upH = Math.max(0, ...T.rooms.filter(z => z.up).map(z => z.h)), stroke = [20, 25, 30, 40, 50, 60, 80, 100, 120, 160, 200, 250].find(x => x >= trav + T.lift + upH + t + 5) || step(trav + T.lift + upH + t + 5, 10);
  const press = { kN, t: t0, rated, shut, stroke, bed: [shoe.x1 - shoe.x0, shoe.y1 - shoe.y0], cx: D.F.x - (shoe.x0 + shoe.x1) / 2, cy: D.F.y - (shoe.y0 + shoe.y1) / 2 }; T.press = press;
  const mass = g => T.comps.filter(k => g.includes(k.grp)).reduce((s, k) => s + k.kg * k.qty, 0);
  T.out = { D, L, comps: T.comps, press, lev: v, box: q, shoe, secs: secs.map(s => ({ x0: s.X0, x1: s.X1, travel: s.travel, F: s.F, pick: s.pick, draw: !!s.draw })), lift: T.lift, travel: trav, lifter: T.lifter, nPilots: T.nPilots, ups: T.ups, feet, clearance: T.c, mass: { all: mass(['lower', 'upper', 'stripper', 'spring', 'lift', 'liftspring', 'eject']), upper: mass(['upper', 'stripper', 'spring']) }, sections: xs.length - 1, second: D.second };
  T.out.checks = checks(T); T.out.reasons = reasons(T);
}

// ---------- is the die strong enough and does it run? ----------
const lc = s => s.charAt(0).toLowerCase() + s.slice(1);
const chk = (id, name, v, unit, lim, st, how, sub, why, src) => ({ id, name, v, unit, lim, st, how, sub, why, src });
function checks(T) {
  const { D, lev: v, die, t, c, press, secs, shoe } = T, out = [], cut = T.ups.filter(u => u.role === 'cut' && u.kN), E = 210000;
  // slender punches: Euler buckling of the part that is not guided, guided at the stripper (n = 2)
  const buckle = u => { const l = u.tip || v.g + v.Hs + t, I = u.I || Math.PI * u.d ** 4 / 64; return { u, l, I, S: 2 * Math.PI ** 2 * E * I / (l * l) / (u.kN * 1000) }; }, B = cut.map(buckle).sort((a, b) => a.S - b.S)[0], P = cut.slice().sort((a, b) => b.stress - a.stress)[0];
  if (B) out.push(chk('buckle', 'Slimmest punch against buckling', B.S, '× safe', 'at least 3', B.S >= 3 ? 'good' : B.S >= 1.5 ? 'warn' : 'bad', 'S = 2·π²·E·I / (l²·F)', `${lc(B.u.name)}, station ${B.u.st + 1}: I = ${f(B.I, 1)} mm⁴, free length ${f(B.l)} mm, F = ${f(B.u.kN)} kN`, `The stripper guides the tip, which makes the punch twice as stiff as a free one.${B.S >= 3 ? '' : B.S >= 1.5 ? ' Expect it to break now and then: keep spares, and keep it sharp.' : ' It would still snap: make this opening larger, or drill it after the die.'}`, ['misumi', 'ming']));
  if (P) out.push(chk('press', 'Highest pressure on a punch', P.stress, 'MPa', 'up to 1200 for 1.2379, 2000 for high-speed steel', P.stress <= 1200 ? 'good' : P.stress <= 2000 ? 'warn' : 'bad', 'σ = F / A', `${lc(P.name)}, station ${P.st + 1}: ${f(P.kN)} kN on ${f(P.A)} mm²`, P.stress > 2000 ? 'No punch steel carries this for long. Make the opening larger, or drill it after the die.' : P.stress > 1200 ? 'Above 1200 MPa the punch is made of high-speed steel.' : 'Well below what hardened tool steel carries.', ['ming']));
  // least steel left between two openings of the die plate
  const kinds = new Set(['pilot', 'pierce', 'late', 'notch', 'cutoff', 'blank']), A = [...die.bores.filter(b => kinds.has(b.tag)).map(b => ({ P: b.pts, tag: b.tag })), ...die.bores.filter(b => ['cup', 'ring', 'seat'].includes(b.tag)).map(b => ({ P: b.pts, tag: b.tag, soft: true })), ...die.join().map(g => ({ P: g.rings[0], tag: 'pocket', soft: true }))]; let w = null;
  for (let i = 0; i < A.length; i++) for (let j = 0; j < i; j++) { if (A[i].soft && A[j].soft) continue; const a = G.bbox(A[i].P), b = G.bbox(A[j].P); if (Math.max(a.x0 - b.x1, b.x0 - a.x1, a.y0 - b.y1, b.y0 - a.y1) > 20) continue; const need = A[i].soft || A[j].soft ? Math.max(3, 2 * t) - 0.75 - c : D.wall - 1.5 - 2 * c, d = G.polyPolyDist(A[i].P, A[j].P).d; if (!w || d / need < w.d / w.need) w = { d, need, a: A[i], b: A[j] }; }
  const wn = { pilot: 'pilot hole', pierce: 'hole', late: 'hole', notch: 'notch', cutoff: 'cut-off', blank: 'blank opening', pocket: 'pocket of a bend', cup: 'pocket of the cup', ring: 'draw ring', seat: 'pilot seat' };
  if (w) out.push(chk('wall', 'Thinnest steel in the die plate', w.d, 'mm', `at least ${f(w.need)} mm here`, w.d >= w.need - 0.1 ? 'good' : w.d >= 0.6 * w.need ? 'warn' : 'bad', 'shortest distance between two openings, measured in the model below the land', `${wn[w.a.tag] || w.a.tag} to ${wn[w.b.tag] || w.b.tag}`, 'Thin steel between openings cracks first. Stations are spread out until this distance is large enough.', ['own', 'adient']));
  out.push(chk('dieH', 'Die plate thickness', v.H, 'mm', `at least ${f(v.need)} mm`, v.H >= v.need ? 'good' : 'bad', 'H = 10 + 5t + 0.7·√(a + b)', `10 + 5·${f(t, 2)} + 0.7·√(${f(v.big.a)} + ${f(v.big.b)}) = ${f(v.need)} mm`, 'Carries the cutting force without chipping.', ['bolj']));
  // lower shoe as a beam across the opening of the press table
  const q = T.sag; out.push(chk('shoe', 'Sag of the lower shoe', q.f, 'mm', `up to ${f(q.lim, 3)} mm, half the cutting clearance`, q.f <= q.lim ? 'good' : q.f <= 2 * q.lim ? 'warn' : 'bad', 'f = F·L³ / (48·E·I), with 80 % of the cutting force', `F = ${f(q.F / 1000, 0)} kN, L = ${f(q.span, 0)} mm, shoe ${f(q.b, 0)} × ${v.Hl} mm`, 'If the shoe sags, the die openings tilt and the punches touch their edges.', ['ijert', 'own']));
  secs.forEach(s => { const q = s.pick; out.push(chk('spring' + s.i, s.draw ? `Blank holder force, station ${s.draw.st + 1}` : secs.length > 1 ? `Stripper springs, section ${s.i ? 2 : 1}` : 'Stripper springs', q.F, 'kN', `at least ${f(s.F)} kN`, q.F >= s.F - 1e-6 ? 'good' : 'bad', q.gas ? `${q.n} gas springs × ${f(q.f1)} kN` : `${q.n} springs × ${f(q.f1, 2)} kN`, `${s.need.how}: ${s.need.sub}`, q.F >= s.F - 1e-6 ? s.need.why : `No standard set with the full force fits here, so the strongest one that does is drawn. ${s.draw ? 'Leave an empty station beside this one to make room for larger springs, or hold the blank with a press cushion.' : 'Put gas springs on a common pressure plate above the upper shoe, or split the work over more stations.'}`, s.need.src)); });
  const lp = secs.filter(s => s.up).map(s => ({ s, r: s.pick.hold0 / s.up })).sort((a, b) => a.r - b.r)[0]; if (lp) out.push(chk('lifters', 'Springs against the strip lifters', lp.s.pick.hold0, 'kN', `at least ${f(lp.s.up)} kN`, lp.r >= 1 ? 'good' : 'bad', lp.s.pick.gas ? 'number × initial force' : 'number × rate × preload', `${lp.s.pick.n} × ${lp.s.pick.gas ? f(lp.s.pick.f1) + ' kN' : `${f(lp.s.pick.k, 1)} N/mm × ${f(lp.s.pick.pre)} mm`}; ${f(lp.s.up / T.lifter.Fup, 0)} lifters × ${f(T.lifter.Fup, 2)} kN when closed`, `The ${lp.s.draw ? 'blank holder' : 'stripper'} pushes the raised strip down onto the die. If the lifters were stronger, it would give way and the punches would meet a strip that is not clamped.`, ['own']));
  const tr = T.cup && T.cup.list.filter(s => s.tight).sort((a, b) => a.rd - b.rd)[0]; if (tr) out.push(chk('rd', 'Smallest die radius of the draws', tr.rd, 'mm', `at least 4 × thickness, ${f(4 * t)} mm`, tr.rd >= 4 * t - 1e-6 ? 'good' : 'warn', 'what the flange leaves room for; the usual least is 5 × thickness, 20 % less when the part keeps a flange', `flange Ø${f(2 * T.cup.Rf)} mm, cup Ø${f(tr.d)} mm`, tr.rd >= 4 * t - 1e-6 ? 'Smaller than usual, because the flange is narrow, but large enough for the metal to flow.' : 'The flange is narrow, so the metal has to flow over a small radius and may tear. A wider trimming allowance gives more room.', ['mingr', 'own']));
  const upF = T.inserts.reduce((s, q) => s + q.i.F, 0); if (upF) out.push(chk('upbend', 'Springs against the upward bend', secs[0].pick.F, 'kN', `at least ${f(1.5 * upF)} kN`, secs[0].pick.F >= 1.5 * upF ? 'good' : 'bad', '1.5 × bending force of all upward bends', `1.5·${f(upF)} kN`, 'The upward bend is pressed by the spring-loaded stripper, so the springs must be stronger than the bend.', ['own']));
  if (!T.cup) { const left = v.Hs + t + ENTRY - secs[0].travel; out.push(chk('guide', 'Punches stay in the stripper', left, 'mm', 'at least 5 mm', left >= 5 - 1e-6 ? 'good' : 'bad', 'stripper + sheet + punch entry − travel', `${v.Hs} + ${f(t, 2)} + ${ENTRY} − ${f(secs[0].travel)} mm`, 'If a punch left the stripper while the die is open, it could hit the edge of its hole on the way back.', ['own'])); }
  out.push(chk('post', 'Overlap of posts and bushes', T.post.have, 'mm', `at least ${f(T.post.need)} mm`, T.post.have >= T.post.need - 1e-6 ? 'good' : 'warn', 'stripper travel + strip lift + 15 mm', `${f(T.post.need)} mm`, 'The two halves must be lined up before the stripper reaches the strip.', ['own']));
  const lf = T.lifter; out.push(chk('lift', 'Strip lift', lf.lift, 'mm', lf.over ? 'beyond the longest lifter spring' : `at least ${f(Math.max(lf.hd, lf.hs))} mm to clear the shapes`, lf.over ? 'bad' : 'good', 'deepest shape + 2 mm', lf.gas ? `${lf.n} lifters with gas springs, stroke ${lf.gas.S} mm` : `${lf.n} lifters with Ø${lf.Ds} springs, free length ${lf.L0} mm`, lf.over ? 'Split the shape over two directions, or form it in a die with a transfer.' : 'Everything formed hangs clear of the die while the strip feeds.', ['own', 'springs']));
  const gd = T.guided; if (!T.cup || !gd[0] || !gd[1]) out.push(chk('guided', 'Strip guided at its edges', gd[0] + gd[1], 'guide lifters', 'both edges', gd[0] && gd[1] ? 'good' : 'warn', 'lifters with a groove at every straight part of the strip edge', `${gd[0]} on the lower edge, ${gd[1]} on the upper edge`, gd[0] && gd[1] ? 'The strip can neither wander nor lift off.' : 'One edge is cut away in the die, so it has no groove to run in. Add a stock guide in front of station 1.', ['own']));
  const X = Math.abs(press.cx) / (shoe.x1 - shoe.x0), Y = Math.abs(press.cy) / (shoe.y1 - shoe.y0); out.push(chk('centre', 'Load centre off the die centre', Math.hypot(press.cx, press.cy), 'mm', `up to 10 % of the die, ${f(0.1 * (shoe.x1 - shoe.x0), 0)} mm along the strip`, Math.max(X, Y) <= 0.1 ? 'good' : 'warn', 'centre of all forces, weighted by force', `${f(Math.abs(press.cx))} mm towards station ${press.cx < 0 ? 1 : D.N}, ${f(Math.abs(press.cy))} mm across`, Math.max(X, Y) <= 0.1 ? 'The press slide stays level.' : 'The slide tilts. Move the die in the press so the load centre sits under the slide, or use a press with room to spare.', ['afshari', 'own']));
  out.push(chk('ton', 'Load on the press', press.t, 't', `up to 80 % of ${/^(8|11$|18$)/.test(press.rated) ? 'an' : 'a'} ${press.rated} t press`, press.t <= 0.8 * press.rated ? 'good' : 'bad', 'cutting + forming + stripping + holding', `${f(D.F.cut, 0)} + ${f(D.F.form, 0)} + ${f(D.F.strip, 0)}${D.F.hold ? ` + ${f(D.F.hold, 0)}` : ''} kN`, 'Worn edges raise the force by up to 60 %, so 20 % is kept free and the punches are ground in time.', ['adient', 'ming'])); return out;
}
function reasons(T) {
  const { D, lev: v, secs, cup, lifter: lf, press } = T, out = [], add = (q, a, how, src) => out.push({ q, a, how, src }), s0 = secs[0], P = T.keys.get('pl|Die plate') || T.keys.get('pl|Die plate, section 1');
  add('How does this die work?', `The strip moves ${f(D.p)} mm at every stroke, and ${D.out === 1 ? 'one part leaves' : D.out + ' parts leave'} station ${D.N}.`, `The die closes in this order: pilots line up the strip, the ${cup ? 'pads clamp' : 'stripper clamps'} it, then the tools cut and ${cup ? 'draw' : D.kind === 'flat' ? 'blank' : 'bend'}. When it opens, springs push the strip off the punches and the lifters raise it ${f(lf.lift)} mm so it can feed.`);
  const [rule, sum, want, who] = plateRule(T); add(`Why a ${v.H} mm die plate?`, `${who} needs ${f(want)} mm.`, `${/=/.test(rule) ? rule : lc(rule).replace(/^./, c => c.toUpperCase())}: ${sum}. ${P.why[0].why}`, P.why[0].src);
  if (T.lows.some(q => q.i)) add('Why separate blocks for the bends?', 'They wear and need adjusting.', 'Each block sits in a pocket, so it can be shimmed for springback or replaced without touching the die plate. The pocket walls take the side force of the bend.');
  if (T.inserts.length) add('How does it bend upwards?', 'The stripper presses the strip down over a block that stands up.', 'The inside radius is on an insert in the stripper, so its springs do the bending. The strip lift has to clear the standing block.');
  if (cup) add('Why does each draw have its own holder?', 'The first draw needs far more holding force than the next.', `${secs.filter(s => s.draw).map(s => `Station ${s.draw.st + 1}: ${f(s.F)} kN`).join('. ')}. The cutting stations have a separate stripper, because they need only ${f(s0.travel)} mm of travel and the draws need ${f(Math.max(...secs.map(s => s.travel)))} mm.`);
  const q = s0.pick; add(q.gas ? 'Why gas springs?' : `Why ${q.n} springs Ø${q.D} mm?`, `The strip has to be ${cup ? 'stripped' : 'held and stripped'} with ${f(s0.F)} kN.`, `${s0.need.how.charAt(0).toUpperCase()}${s0.need.how.slice(1)}: ${s0.need.sub} = ${f(s0.F)} kN. ` + (q.gas ? `${q.n} gas springs give ${f(q.F)} kN from the first millimetre. Coil springs with that force and ${f(s0.travel)} mm of travel would not fit beside the strip.` : `Together they give ${f(q.F)} kN when the punches leave the sheet. They are pressed ${f(q.most / q.L0 * 100, 0)} % of their length, which gives a normal service life.`), [...s0.need.src, q.src]);
  if (T.out.sections > 1) add(`Why ${T.out.sections} die sections?`, 'Long hardened plates warp.', `The joints lie at x = ${T.xs.slice(1, -1).map(x => f(x, 0)).join(', ')} mm, at least 5 mm from every opening.`); else if (T.jointWant > 1) add('Why is the die plate in one piece?', 'No straight joint stays 5 mm away from every opening.', `At ${f(T.box.xB - T.box.xA, 0)} mm it would normally be made in ${T.jointWant} sections. Have it hardened with grinding stock on both sides.`);
  add(`Why ${/^(8|11$|18$)/.test(press.rated) ? 'an' : 'a'} ${press.rated} t press?`, `The die needs ${f(press.t, 0)} t.`, `That is ${f(press.t / press.rated * 100, 0)} % of the press; 80 % is the limit. It needs ${f(press.shut, 0)} mm of shut height and at least ${press.stroke} mm of stroke, so the strip can lift and feed.`, ['adient']); return out;
}
