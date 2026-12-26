// Standard parts of a press tool: dimensions from the ISO standards and supplier tables, and a solid
// model of each. Every part stands on its own origin; the die set places it. Threads are drawn at
// their nominal diameter, as CAD systems do.
import { build, outside, opening, revolve, profile, WORLD } from './brep.js';
import { circleLoop, polyLoop, reverseLoop } from './loops.js';

const hexagon = s => reverseLoop(polyLoop([0, 1, 2, 3, 4, 5].map(i => [s / Math.sqrt(3) * Math.cos(i * Math.PI / 3), s / Math.sqrt(3) * Math.sin(i * Math.PI / 3)])));

// ---------- dimensions ----------
// ISO 4762 cap screws: head Ø, head height, key size; clearance hole ISO 273 medium; counterbore DIN 974-1
export const SCREW = { 5: { dk: 8.5, k: 5, s: 4, hole: 5.5, cb: 10 }, 6: { dk: 10, k: 6, s: 5, hole: 6.6, cb: 11 }, 8: { dk: 13, k: 8, s: 6, hole: 9, cb: 15 }, 10: { dk: 16, k: 10, s: 8, hole: 11, cb: 18 }, 12: { dk: 18, k: 12, s: 10, hole: 13.5, cb: 20 }, 16: { dk: 24, k: 16, s: 14, hole: 17.5, cb: 26 } };
export const SCREW_L = [10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 55, 60, 65, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200];
export const DOWEL_L = [16, 20, 24, 28, 32, 36, 40, 45, 50, 55, 60, 70, 80, 90, 100, 120, 140, 160];
// ISO 7379 shoulder screws: shoulder Ø, thread, head Ø and height, thread length, key size
export const SHOULDER = [{ D: 6.5, M: 5, dk: 10, k: 4.5, b: 9.5, s: 3 }, { D: 8, M: 6, dk: 13, k: 5.5, b: 11, s: 4 }, { D: 10, M: 8, dk: 16, k: 7, b: 13, s: 5 }, { D: 13, M: 10, dk: 18, k: 9, b: 16, s: 6 }, { D: 16, M: 12, dk: 24, k: 11, b: 18, s: 8 }, { D: 20, M: 16, dk: 30, k: 14, b: 22, s: 10 }, { D: 25, M: 20, dk: 36, k: 16, b: 27, s: 12 }];
export const SHOULDER_L = [10, 12, 16, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100, 120, 140, 160, 180, 200];
// ISO 8020 round punches: shank Ø → head Ø; the head is 5 mm high
export const SHANK = [[5, 8], [8, 11], [10, 13], [13, 16], [16, 19], [20, 23], [25, 28], [32, 35]];
// thin round punches for precision dies, after DIN 9861
export const SHANK_FINE = [[2, 3], [3, 4.5], [4, 5.5]];
export const HEAD = 5;

// die springs to ISO 10243: load class → hole Ø → free length: rate in N/mm
export const SPRINGS = {
  medium: { name: 'medium load, blue', color: '#2f6fd0', use: 0.30, src: 'springs', D: {
    16: { 25: 49.4, 38: 33.9, 51: 26.4, 76: 17.8, 102: 13.5 }, 20: { 25: 98, 38: 56, 51: 41.7, 76: 25.1, 102: 19.8, 127: 16.6, 152: 13.2 },
    25: { 25: 147, 38: 93, 44: 80.8, 51: 68.6, 64: 53, 76: 43.2, 89: 38.2, 102: 33, 115: 28, 127: 25.9, 139: 23.2, 152: 20.8, 178: 17.8, 203: 15.8 },
    32: { 38: 185, 44: 158, 51: 134, 64: 99, 76: 80.5, 102: 58.8, 127: 44.8, 152: 37.8, 203: 28.9 }, 40: { 51: 181.6, 76: 108, 102: 81, 127: 62.7, 152: 51.6, 203: 36.7 } } },
  heavy: { name: 'heavy load, red', color: '#c8323a', use: 0.20, src: 'steinel', D: {
    20: { 25: 216, 32: 168, 38: 129, 44: 112, 51: 94, 64: 72.1, 76: 59.7, 89: 50.5, 102: 44.2, 115: 38.4, 127: 34.1, 139: 31, 152: 28.2 }, 25: { 25: 375, 32: 297, 38: 219, 44: 187, 51: 156, 64: 123, 76: 99, 89: 84, 102: 73, 115: 65, 127: 57.7, 139: 52.7, 152: 47.8, 178: 41, 203: 35.8 },
    32: { 38: 388, 44: 324, 51: 272, 64: 212, 76: 172, 89: 141, 102: 122, 115: 107, 127: 93, 139: 86, 152: 78, 178: 67.2, 203: 59.1 }, 40: { 51: 350, 64: 269, 76: 219, 89: 190, 102: 163, 115: 142, 127: 128, 139: 115, 152: 105, 178: 89, 203: 77 },
    50: { 64: 413, 76: 339, 89: 288, 102: 245, 115: 215, 127: 192, 139: 168, 152: 154, 178: 134, 203: 117 } } },
  extra: { name: 'extra heavy load, yellow', color: '#e3b62f', use: 0.20, src: 'steinel', D: {
    20: { 25: 293, 32: 224, 38: 177, 44: 149, 51: 128, 64: 99, 76: 81.7, 89: 69.5, 102: 60.6, 115: 53, 127: 47.5, 139: 43, 152: 39 }, 25: { 32: 374.4, 38: 346, 44: 244, 51: 207.5, 64: 161, 76: 130.8, 89: 110.5, 102: 96.3, 115: 85.7, 127: 76.3, 152: 63.5, 178: 53.9, 203: 47 },
    32: { 38: 528.2, 44: 424.4, 51: 353, 64: 269.2, 76: 218.5, 89: 180.3, 102: 155, 115: 140, 127: 124, 152: 102, 178: 88.2, 203: 76 }, 40: { 51: 628, 64: 487, 76: 379, 89: 321, 102: 281, 115: 245, 127: 221, 139: 202, 152: 168, 178: 140, 203: 132 },
    50: { 64: 709, 76: 572, 89: 475, 102: 405, 115: 352, 127: 316, 139: 289, 152: 239, 178: 226, 203: 187 } } },
};
// nitrogen gas springs: initial force kN, body Ø, length beyond twice the stroke, rod Ø
export const GAS = [{ n: 350, F: 3.6, D: 32, add: 30, rod: 18 }, { n: 500, F: 4.7, D: 38, add: 30, rod: 20 }, { n: 750, F: 7.4, D: 45, add: 32, rod: 25 }, { n: 1000, F: 9.2, D: 50, add: 38, rod: 28 }, { n: 1500, F: 15, D: 63, add: 44, rod: 36 }, { n: 2400, F: 24, D: 75, add: 45, rod: 45 }, { n: 4200, F: 42, D: 95, add: 58, rod: 60 }];
// small one for strip lifters; filled to the lowest pressure in the supplier's range it only just carries the strip
export const GAS_LIFT = { n: 170, F: 1.7, Fmax: 2.92, D: 19, add: 35, rod: 11, full: 180, fill: 50 };
export const GAS_S = [16, 19, 25, 32, 38, 50, 63, 75, 80, 100, 125];

// spring plungers with a bolt, GN 616 in steel: thread: Ø of the bolt, length, how far the bolt goes in, force at the start and
// at the end in N
export const PLUNGER = { 3: { d: 1, L: 12, w: 1, F: [2, 4] }, 4: { d: 1.5, L: 15, w: 1.5, F: [4.5, 16] }, 5: { d: 2.4, L: 18, w: 2.3, F: [6, 19] }, 6: { d: 2.7, L: 20, w: 2.5, F: [6, 19] }, 8: { d: 3.5, L: 22, w: 3, F: [10, 39] } };

// smallest set of springs that gives the force F (kN) over the travel (mm): { n, ... } or null
// the force counts after the punches have left the sheet: `slack` mm of the travel is then already given back
export function pickSprings(F, travel, slack, { counts = [4, 6, 8, 10, 12, 14, 16], Dmax = 40, Lmax = 203, Dmin = 0, Dgas = 80 } = {}) {
  const all = [];
  for (const [cls, C] of Object.entries(SPRINGS)) for (const [Ds, row] of Object.entries(C.D)) {
    const D = +Ds; if (D > Dmax || D < Dmin) continue;
    for (const [Ls, k] of Object.entries(row)) { const L0 = +Ls, most = C.use * L0, pre = most - travel; if (L0 > Lmax || pre < Math.max(1.5, 0.04 * L0)) continue; const f1 = k * (pre + Math.max(0, travel - slack)) / 1000, n = counts.find(c => c * f1 >= F); if (n) all.push({ gas: false, cls, name: C.name, color: C.color, src: C.src, D, L0, k, pre, most, n, f1, F: n * f1, Fmax: n * k * most / 1000, Lc: L0 - most, room: n * (D + 6) }); }
  }
  for (const g of GAS) { const S = GAS_S.find(s => s >= travel + 2 && s >= (g.F >= 24 ? 16 : 0)), n = counts.find(c => c * g.F >= F); if (!S || !n || g.D > Dgas) continue; const L0 = 2 * S + g.add; all.push({ gas: true, ...g, S, L0, k: 0, pre: 1, n, f1: g.F, F: n * g.F, Fmax: n * g.F * 1.6, Lc: L0 - travel - 1, room: n * (g.D + 8), src: 'gsv', color: '#7d8794', name: 'nitrogen gas spring' }); }
  return all;
}

// ---------- solids ----------
const cyl = (a, b, r) => ({ z0: a, z1: b, loop: circleLoop(0, 0, r) });
// underside of the head at z = 0, thread downwards
export const capScrew = (M, L) => { const q = SCREW[M]; return build(WORLD, [...outside([cyl(-L, 0, M / 2), cyl(0, q.k, q.dk / 2)]), ...opening([{ z0: q.k * 0.5, z1: q.k, loop: hexagon(q.s) }], { bottom: false })]); };
export const shoulderScrew = (q, L) => build(WORLD, [...outside([cyl(-L - q.b, -L, q.M / 2), cyl(-L, 0, q.D / 2), cyl(0, q.k, q.dk / 2)]), ...opening([{ z0: q.k * 0.45, z1: q.k, loop: hexagon(q.s) }], { bottom: false })]);
export const dowel = (d, L) => { const r = d / 2, c = Math.min(1, 0.12 * d); return revolve(WORLD, profile([[0, 0], [r - c, 0], [r, 2 * c], [r, L - 2 * c], [r - c, L], [0, L]])); };
// spring drawn as the tube it fills; the 3D view shows the coils
export const springTube = (D, L) => revolve(WORLD, profile([[D / 4 + 0.3, 0], [D / 2 - 0.4, 0], [D / 2 - 0.4, L], [D / 4 + 0.3, L]], true));
// gas spring in two pieces: the cylinder, mouth down at z = 0, and the rod that moves in it
export const gasBody = g => { const L = g.L0 - g.S, r = g.D / 2 - 0.3, b = g.rod / 2; return revolve(WORLD, profile([[b, 0], [r - 1, 0], [r, 1], [r, L - 1], [r - 1, L], [0, L], [0, L - 8], [b, L - 8]], true).filter(s => !(s.a[0] < 1e-9 && s.b[0] < 1e-9))); };
export const gasRod = (g, L) => { const b = g.rod / 2; return revolve(WORLD, profile([[0, 0], [b - 1, 0], [b, 1], [b, L], [0, L]])); };
export const post = (d, L) => { const r = d / 2; return revolve(WORLD, profile([[0, 0], [r - 1.5, 0], [r, 3], [r, L - 6], [r - 2.5, L], [0, L]])); };
// bush with a flange at the bottom: bore d, body Ø Do, flange Ø Df
export const bush = (d, Do, L, Df = 0, hf = 0) => revolve(WORLD, profile(Df ? [[d / 2, 0], [Df / 2, 0], [Df / 2, hf], [Do / 2, hf], [Do / 2, L - 1], [Do / 2 - 1, L], [d / 2, L]] : [[d / 2, 0], [Do / 2 - 1, 0], [Do / 2, 1], [Do / 2, L], [d / 2, L]], true));
// spring plunger: the mouth of its thread at z = 0, the bolt stands out by `out` below it
export const springPlunger = (M, out = 0) => { const q = PLUNGER[M], b = q.d / 2; return revolve(WORLD, profile([[0, -out], [b, -out], [b, 0], [M / 2, 0], [M / 2, q.L], [0, q.L]])); };
// punch with a round tip: tip at z0, shank from zs, head under the top z1. pin: { r, depth } of a hole in the axis of its face
export function roundPunch({ d, D, K, z0, zs, z1, head = HEAD, pin = null }) {
  const P = pin ? [[0, z0 + pin.depth], [pin.r, z0 + pin.depth], [pin.r, z0], [d / 2, z0]] : [[0, z0], [d / 2, z0]]; if (D > d + 1e-6) P.push([d / 2, zs - (D - d) / 2], [D / 2, zs]); P.push([D / 2, z1 - head], [K / 2, z1 - head], [K / 2, z1], [0, z1]); return revolve(WORLD, profile(P));
}
// pilot: cone with a rounded end below z0 + nose, then the same shank and head as a punch
export function pilotPin({ d, D, K, z0, nose, zs, z1, head = HEAD }) {
  const r = d / 2, P = [[0, z0], [0.45 * r, z0], [r, z0 + nose]]; if (D > d + 1e-6) P.push([r, zs - (D - d) / 2], [D / 2, zs]); P.push([D / 2, z1 - head], [K / 2, z1 - head], [K / 2, z1], [0, z1]); return revolve(WORLD, profile(P));
}
// strip lifter: a pin with a collar at the bottom and a bore for its spring; with a groove it also guides the strip edge
export function lifterPin({ d, z0, z1, collar, bore, zBore, groove = null }) {
  const r = d / 2, P = [[bore / 2, z0], [r + 2, z0], [r + 2, z0 + collar], [r, z0 + collar]]; if (groove) P.push([r, groove.z0], [r - groove.d, groove.z0], [r - groove.d, groove.z1], [r, groove.z1]); P.push([r, z1 - 1], [r - 1, z1], [0, z1], [0, zBore], [bore / 2, zBore]); return revolve(WORLD, profile(P, true).filter(s => !(s.a[0] < 1e-9 && s.b[0] < 1e-9)));
}
// cap that closes the spring hole from below: a cup, or a plain plug when it is short
export function springCap({ D, Di, z0, z1, floor }) { return z1 - z0 - floor < 1 ? revolve(WORLD, profile([[0, z0], [D / 2, z0], [D / 2, z1], [0, z1]])) : revolve(WORLD, profile([[0, z0], [D / 2, z0], [D / 2, z1], [Di / 2, z1], [Di / 2, z0 + floor], [0, z0 + floor]])); }
