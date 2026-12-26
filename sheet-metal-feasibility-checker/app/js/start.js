// How a new strip starts: where its front edge has to stand at the first stroke, so that no tool is pushed aside and every
// pilot finds a hole. Worked out from the station plan alone; the die puts a stop in that place.
import { G } from './geom2d.js';
import { cutsOf, disc } from './stations.js';
import { figure as f } from './words.js';

const sum = L => L.reduce((a, b) => a + b, 0);
const PLAY = 0.3; // how far the front edge may miss its place, mm
// how long the line x = const runs inside an outline
const chord = (P, x) => { const y = []; for (let i = 0, n = P.length; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if ((a[0] > x) !== (b[0] > x)) y.push(a[1] + (x - a[0]) * (b[1] - a[1]) / (b[0] - a[0])); } y.sort((m, k) => m - k); let L = 0; for (let i = 0; i + 1 < y.length; i += 2) L += y[i + 1] - y[i]; return L; };

// Along a closed outline the side forces of a cut cancel out. Where the strip ends inside the outline, one side is missing,
// and what stays over is as long as the piece of the front edge inside the tool. A bend or a shape counts with the share of
// its length. The front edge moves on by one pitch at every stroke, so it stands at the same place in every station: one
// place is good or bad for all of them. Every place in one pitch is tried. The range begins behind the first pilot hole, so
// that the pilots hold the strip from the second stroke on, and ends before the next pilot, which would meet a strip without
// a hole. The place with the least force on one side wins; a tool that finds less than half of its length on the strip
// counts double. Of places that are equally good, the one with the most room is taken.
// { x: from the start of station 1, lo, hi: the room it has, after: from the middle of the pilot hole in station ref + 1,
//   cross: tools that the front edge runs across, with the stroke, kN: their force on one side, n: how many of the same
//   kind, most: force on one side at the worst place, good: stroke of the first good part }
export function startOf(D, t) {
  const p = D.p, gap = Math.max(1, t), tools = [], put = (o, P, share) => { const b = G.bbox(P); tools.push({ st: o.st, name: o.name, a: b.x0, b: b.x1, at: x => chord(P, x) * share }); }, form = (o, P, F) => put(o, P, F / Math.max(1e-6, G.bbox(P).h));
  for (const o of D.ops) {
    const C = cutsOf(o), per = sum(C.map(P => G.perimeter(P))) || 1; for (const P of C) put(o, P, (o.Fcut || 0) / per); for (const i of o.items || []) if (i.mode !== 'twin') form(o, i.foot, i.F || 0);
    if (o.kind === 'shape') form(o, o.tab ? o.tab.foot : o.look || o.ring, (o.Fform || 0) + (o.Fcut || 0)); if (o.kind === 'draw') for (const q of D.parts) form(o, disc(q.c, D.cup.db / 2), o.Fpunch || 0);
  }
  const made = q => (D.ops.find(o => (q.hole ? o.hole === q.hole && cutsOf(o).length : o.kind === 'pilot')) || { st: 0 }).st, pilots = D.pilots.map(q => { const st = made(q); return { x: q.c[0] + st * p, r: q.d / 2, st }; }), from = pilots.length ? Math.min(...pilots.map(q => q.x + q.r)) + gap : 0, to = pilots.length ? Math.min(...pilots.map(q => q.x - q.r)) + p - gap : p;
  // the tools under the front edge when it stands at x in the first stroke. half: less than half of the tool finds metal
  const under = x => tools.flatMap(q => { const L = []; for (let m = Math.max(-q.st, Math.ceil((q.a - x) / p)); x + m * p < q.b; m++) { const kN = q.at(x + m * p); if (kN > 1e-6) L.push({ st: q.st, name: q.name, kN, stroke: q.st + m + 1, half: x + m * p < (q.a + q.b) / 2 }); } return L; });
  // a pilot hole that the front edge cuts open holds nothing
  const open = x => pilots.some(q => Math.abs(((x - q.x) % p + 1.5 * p) % p - 0.5 * p) < q.r + gap), n = Math.max(40, Math.min(600, Math.ceil((to - from) / 0.1))), h = (to - from) / n, X = Array.from({ length: n }, (_, i) => from + (i + 0.5) * h), Q = X.map(x => (open(x) ? null : under(x))), U = Q.map(L => (L ? sum(L.map(q => q.kN * (q.half ? 2 : 1))) : Infinity)), k = Math.ceil(PLAY / h);
  // the worst place within the play counts; places as good as the best one form runs, and the longest run is taken
  const V = U.map((_, i) => { let m = 0; for (let j = Math.max(0, i - k); j <= Math.min(n - 1, i + k); j++) m = Math.max(m, U[j]); return m; }), best = Math.min(...V), worst = Math.max(0, ...U.filter(Number.isFinite)), most = Math.max(0, ...Q.filter(Boolean).map(L => sum(L.map(q => q.kN)))), runs = []; let run = null; V.forEach((v, i) => { if (v <= best * 1.1 + 0.05 * worst + 1e-9) { if (!run) runs.push(run = [i, i]); run[1] = i; } else run = null; });
  const [a, b] = runs.sort((q, w) => w[1] - w[0] - q[1] + q[0])[0], S = { lo: X[a], hi: X[b], most, end: Math.max(...D.parts.map(q => (D.cup ? q.c[0] + D.cup.db / 2 : G.bbox(q.poly).x1))) };
  // the same facts for a place inside that room, for a stop that has to stand a little to one side
  S.at = x => { const cross = []; for (const q of under(x).sort((a, b) => a.stroke - b.stroke || a.st - b.st)) { const had = cross.find(w => w.st === q.st && w.name === q.name && w.stroke === q.stroke); if (had) { had.n++; had.kN += q.kN; had.half ||= q.half; } else cross.push({ ...q, n: 1 }); } const hole = pilots.filter(q => q.x + q.r < x).sort((q, w) => w.x - q.x)[0] || null; return { x, lo: S.lo, hi: S.hi, most, cross, kN: sum(cross.map(q => q.kN)), after: hole ? x - hole.x : null, ref: hole ? hole.st : null, good: D.N + Math.max(0, Math.ceil((S.end - x) / p - 1e-9)), at: S.at }; };
  return S.at((S.lo + S.hi) / 2);
}
// The same in words. S.pin: the stop in the die, once the die is drawn; feeds: pitches between the stop and the first stroke
export const START_HOW = 'the place in one pitch where the front edge leaves the least cutting and forming force on one side only';
export const START_WHY = 'A tool that finds metal on one side only is pushed to the other side, so the punch bends and rubs on the die. That happens only while the front edge runs through the die. It stands in the same place of every station, one pitch further on at every stroke, so the best place is where it crosses the fewest and weakest tools.';
export function startSay(S) {
  const n = sum(S.cross.map(q => q.n)); return {
    place: `${f(S.x)} mm from the start of station 1${S.after == null ? '' : `, ${f(S.after)} mm past the pilot hole of station ${S.ref + 1}`}`,
    cross: n ? `On its way through the die it runs across ${n} tool${n > 1 ? 's' : ''}, with ${f(S.kN)} kN on one side; at the worst place it would be ${f(S.most)} kN.` : `There it crosses no tool on its whole way through the die; at the worst place it would leave ${f(S.most)} kN on one side.`,
    stop: S.pin === undefined ? '' : !S.pin ? 'No spot leaves enough steel for a stop pin. Engrave a line across the die plate in that place and push the front edge up to it.' : S.pin.feeds ? `A pin Ø${S.pin.d} mm stops the front edge one pitch further back, because the tools leave no steel for it in that place. Feed the strip by one pitch, then make the first stroke.` : `A pin Ø${S.pin.d} mm stops the front edge there. Turn it down after the first stroke, before the strip feeds on.`,
    good: `The first good part comes with stroke ${S.good}.`,
  };
}
