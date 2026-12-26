// Slugs: the pieces that the punches cut out. Air trapped under a punch makes a vacuum that can pull a slug up again; then
// it lies on the die when the next stroke comes. A spring pin in the face of the punch pushes it off. Where the pins go
// follows from the strip alone, so the price knows them before the die is drawn.
import { G } from './geom2d.js';
import { cutsOf, move } from './stations.js';
import { PLUNGER } from './hardware.js';
import { lim } from './limits.js';

const sum = L => L.reduce((a, b) => a + b, 0);
const RIM = 0.6; // metal around the bolt of a pin, so that it does not slip off the edge of the slug, mm
const LONG = 60; // a longer slug gets two pins, so that it does not tilt
const HARD = 1200; // most pressure on a punch of 1.2379 in MPa: the hole of a pin must not make a dearer steel necessary
const SIZES = Object.keys(PLUNGER).map(Number);
// largest pin that is at most half as wide as the punch and whose bolt meets metal. r: steel around its middle, m: metal
const threadFor = (r, m) => SIZES.filter(M => M <= r + 1e-9 && PLUNGER[M].d / 2 + RIM <= m + 1e-9).pop() || 0;

// Everything that was cut out of the metal, or pressed into it, before it comes under the tool P of station st. A hole in the
// floor of an emboss finds metal there, so the emboss around it does not count.
function before(D, st, P) {
  const L = [], box = G.bbox(P); for (const o of D.ops) for (const Q of [...cutsOf(o), ...(o.kind === 'shape' ? [o.ring] : [])]) { const b = G.bbox(Q); if (b.y0 > box.y1 || b.y1 < box.y0) continue; for (let m = Math.max(o.st - st + 1, Math.ceil((box.x0 - b.x1) / D.p)); m * D.p + b.x0 < box.x1; m++) { const M = move(Q, m * D.p); if (o.kind !== 'shape' || !P.every(z => G.inside(z, M))) L.push(M); } } return L;
}
// Pins for every punch of a strip, in the order of the cuts: [{ o, pins: [{ x, y, r, M }], state }], with places as seen from
// the start of the station. state: 'pin', 'narrow': the punch or its slug is too narrow for one, 'weak': the punch would be
// pressed too hard with a hole in it, 'plug': the plug of a trimming punch pushes the cup off
const memo = new WeakMap();
export function pinPlan(D, mat, t) {
  const wide = lim('slug').must / 2, had = memo.get(D); if (had && had.wide === wide) return had.out; const tau = mat.shear * mat.Rm, out = D.ops.flatMap(o => cutsOf(o).map((P, i) => {
    const b = G.bbox(P), q = { o, pins: [], state: 'narrow' }; if (D.cup && o.kind === 'blank') return { ...q, state: 'plug' }; if (Math.min(b.w, b.h) < 2 * wide - 1e-6) return q;
    // a round punch has its pin in the axis; all others get it near the middle
    const round = o.kind !== 'blank' && ((o.rounds && o.rounds[i]) || o.round), far = Math.max(b.w, b.h), s = Math.max(0.8, far / 40), [cx, cy] = round ? round.c : G.centroid(P), old = before(D, o.st, P), all = [];
    const look = (x, y) => { const z = [x, y]; if (!G.inside(z, P)) return; const r = round ? round.d / 2 : G.distToPoly(z, P); if (r < wide - 1e-6) return; let m = Math.min(y, D.W - y); for (const Q of old) { if (m <= 0 || G.inside(z, Q)) return; m = Math.min(m, G.distToPoly(z, Q)); } const w = o.kind === 'blank' ? Math.min(r, m - 1) : r, M = threadFor(w, m); if (M) all.push({ x, y, r: w, M }); }; // in the punch of a part, a pilot or a pocket can sit in every hole and shape
    if (round) look(cx, cy); else for (let x = cx - Math.floor((cx - b.x0) / s) * s; x < b.x1; x += s) for (let y = cy - Math.floor((cy - b.y0) / s) * s; y < b.y1; y += s) look(x, y);
    if (!all.length) return q; const top = Math.max(...all.map(z => z.M)), good = all.filter(z => z.M === top), pins = [];
    for (const [x, y] of far <= LONG ? [[cx, cy]] : b.w > b.h ? [[cx - b.w / 4, cy], [cx + b.w / 4, cy]] : [[cx, cy - b.h / 4], [cx, cy + b.h / 4]]) { const z = good.reduce((a, c) => (Math.hypot(c.x - x, c.y - y) < Math.hypot(a.x - x, a.y - y) ? c : a)); if (pins.every(a => Math.hypot(a.x - z.x, a.y - z.y) > 20)) pins.push(z); }
    const F = tau * t * G.perimeter(P), A = Math.abs(G.area(P)), M = SIZES.filter(k => k <= top && F / (A - pins.length * Math.PI * k * k / 4) <= HARD).pop(); return M ? { ...q, pins: pins.map(z => ({ ...z, M })), state: 'pin' } : { ...q, state: 'weak' };
  })); memo.set(D, { wide, out }); return out;
}
// A half shear fits its pocket without play and sticks in it. A pin in the floor of the pocket pushes it out: { x, y, M }
export function halfPin(o) { const [x, y] = G.centroid(o.ring), r = G.inside([x, y], o.ring) ? G.distToPoly([x, y], o.ring) : 0, M = SIZES.filter(k => k <= 6 && k / 2 + RIM <= r).pop(); return M ? { x, y, M } : null; }
export const pinCount = (D, mat, t) => sum(pinPlan(D, mat, t).map(q => q.pins.length)) + D.ops.filter(o => o.kind === 'shape' && o.sub === 'half' && halfPin(o)).length;
