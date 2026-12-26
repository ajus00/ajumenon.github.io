// Places where a flat face is raised or sunk, and cut edges that are rounded or chamfered in the model. sheet.js asks here
// before it looks for bends: the wall of a half shear would look like the flange of a bend, and a rounded edge like its
// start. What no tool makes out of sheet, a blind hole or a pin that was added on top, is found here too.
import { V } from './step.js';
import { G } from './geom2d.js';

const beside = f => f.loops.flatMap(L => L.edges.flatMap(({ e }) => e.faces.filter(x => x.f !== f.idx).map(x => ({ to: x.f, e }))));
// the corners of a square lie on a circle too, but the square does not fill it
export const isRound = (P, c = G.centroid(P)) => { const r = P.map(p => Math.hypot(p[0] - c[0], p[1] - c[1])), top = Math.max(...r); return top - Math.min(...r) < 0.03 * top + 0.02 && Math.abs(G.area(P)) > 0.93 * Math.PI * top * top; };
const largest = (f, L = f.loops) => L.reduce((a, b) => (Math.abs(G.area(b.pts.map(f.to2))) > Math.abs(G.area(a.pts.map(f.to2))) ? b : a));

// ---------- rounded cut edges ----------
// Some models have a small radius along every edge. It touches the flat face smoothly, and so does the cut wall behind it.
// That wall ends at the other side of the sheet, while the wall of a shallow emboss ends at the same side again.
const radiusOf = f => (f.kind === 'cyl' ? f.r : f.kind === 'torus' || f.kind === 'sphere' ? f.fit.r : Infinity);
export function roundedEdges(faces, partner, t) {
  const can = new Set(faces.filter(f => f.convex && !partner.has(f.idx) && radiusOf(f) < 0.8 * t).map(f => f.idx)), out = new Set(); if (!can.size) return out; const N = new Map([...can].map(i => [i, beside(faces[i])]));
  for (const i of can) {
    const far = new Set(N.get(i).filter(x => x.e.smooth && partner.has(x.to)).flatMap(x => partner.get(x.to))); if (!far.size) continue; const ends = f => beside(f).some(y => far.has(y.to));
    if (N.get(i).some(w => w.e.smooth && !partner.has(w.to) && (ends(faces[w.to]) || beside(faces[w.to]).some(z => z.to !== i && can.has(z.to) && ends(faces[z.to]))))) out.add(i);
  }
  // the corner where rounded edges meet
  for (let more = true; more;) { more = false; for (const i of can) if (!out.has(i)) { const L = N.get(i).filter(x => x.e.smooth); if (L.some(x => out.has(x.to)) && L.every(x => out.has(x.to) || partner.has(x.to))) { out.add(i); more = true; } } }
  return out;
}

// ---------- raised and sunk places ----------
// Everything behind an inner outline of a flat face, as long as it does not lead through the sheet. rise: height of its flat
// top over the face, negative for a recess. upright: a sharp foot and walls square to the sheet.
function caps(faces, partner) {
  const out = [];
  for (const H of faces) {
    if (H.kind !== 'plane' || !partner.has(H.idx) || H.loops.length < 2) continue; const big = largest(H), far = new Set(partner.get(H.idx));
    for (const L of H.loops) {
      if (L === big || L.pts.length < 3 || !L.edges.length) continue; const foot = [...new Set(L.edges.flatMap(({ e }) => e.faces.map(x => x.f)).filter(i => i !== H.idx))], K = new Set(), q = foot.slice(); let through = false, D = null;
      while (q.length && !through) {
        const i = q.pop(); if (i === H.idx || K.has(i)) continue; if (far.has(i) || K.size > 60) { through = true; break; } K.add(i); const f = faces[i], level = f.kind === 'plane' && V.dot(f.n, H.n) > 0.9999; if (level && (!D || f.area2 > D.area2)) D = f;
        // openings in the raised face lead through the sheet, so only its outline is followed
        for (const l of level ? [largest(f)] : f.loops) for (const { e } of l.edges) for (const x of e.faces) if (x.f !== i) q.push(x.f);
      }
      if (through || !K.size) continue; const z = p => V.dot(V.sub(p, H.p0), H.n), Z = [...K].flatMap(i => faces[i].pts.map(z)), hi = Math.max(...Z), lo = Math.min(...Z), P = L.pts.map(H.to2), c = G.centroid(P), R = G.minRect(P), r = P.map(p => Math.hypot(p[0] - c[0], p[1] - c[1])), top = Math.max(...r), round = isRound(P, c);
      out.push({ H: H.idx, L, K: [...K], D: D ? D.idx : null, rise: D ? z(D.p0) : hi > -lo ? hi : lo, upright: foot.every(i => { const f = faces[i]; return f.kind === 'plane' ? Math.abs(V.dot(f.n, H.n)) < 1e-3 : f.kind === 'cyl' && Math.abs(V.dot(f.axis.d, H.n)) > 0.9999; }), A: Math.abs(G.area(P)), per: G.perimeter(P), c3: V.add(H.p0, V.add(V.mul(H.frame.u, c[0]), V.mul(H.frame.v, c[1]))), round, d: round ? 2 * top : null, w: Math.min(R.w, R.h), l: Math.max(R.w, R.h) });
    }
  }
  return out;
}
// halves: a pin on one side and a recess of the same outline on the other. An emboss with sharp edges has them too, but its
// pin is wider by the wall around it. odd: places with nothing on the other side, and no shape of even thickness either.
// A collar has a hole through its top and a counterbore a round one in the middle of its floor: both are read elsewhere
export function readRaised(faces, partner, t) {
  const C = caps(faces, partner), halves = [], taken = new Set(), apart = (a, b) => { const n = faces[a.H].n, d = V.sub(a.c3, b.c3); return V.len(V.sub(d, V.mul(n, V.dot(d, n)))); };
  for (const up of C) {
    if (!(up.rise > 0)) continue; const q = C.filter(x => x.rise < 0 && !taken.has(x) && partner.get(up.H).includes(x.H)).map(x => ({ x, d: apart(up, x) })).sort((a, b) => a.d - b.d)[0]; if (!q || q.d > 0.25 * Math.max(t, up.w)) continue; const down = q.x; taken.add(up).add(down);
    if (up.D != null && down.D != null && up.upright && down.upright && q.d < 0.25 * t && Math.abs(2 * (up.A - down.A) / (up.per + down.per)) <= 0.2 * t) halves.push({ up, down });
  }
  const holed = c => { if (c.D == null) return false; const f = faces[c.D], big = largest(f), L = f.loops.filter(l => l !== big && l.pts.length > 2); if (c.rise > 0 || !c.round) return c.rise > 0 && L.length > 0; return L.some(l => { const P = l.pts.map(f.to2), m = G.centroid(P); return isRound(P, m) && apart(c, { c3: V.add(f.p0, V.add(V.mul(f.frame.u, m[0]), V.mul(f.frame.v, m[1]))) }) < 0.02 * c.d + 0.05; }); };
  return { halves, odd: C.filter(c => !taken.has(c) && Math.abs(c.rise) > 1e-3 && !c.K.some(i => partner.has(i)) && !holed(c)) };
}

// the largest radius and the largest chamfer along the cut edges. backs: the edges of the flat outline, with setBack of each
export function brokenEdges(faces, soft, backs) {
  const round = Math.max(0, ...[...soft].map(i => radiusOf(faces[i]))), flat = backs.filter(b => b.back > 0.02 && !faces[b.other].soft); return { round, chamfer: Math.max(0, ...flat.map(b => b.back)), faces: [...soft, ...new Set(flat.map(b => b.other))] };
}

// ---------- how far a rounded or chamfered edge is set back ----------
// host: the flat or bent face, e: its edge, g: the narrow face behind it. The distance along the sheet to where the cut
// wall stands; 0 when there is only the wall, square or leaning, down to the other side of the sheet
export function setBack(host, e, g, faces, t, normalAt) {
  if (!g || g.skin) return 0; if (g.soft) return radiusOf(g); if (g.kind !== 'plane' && g.kind !== 'cone') return 0;
  const m = e.pts[Math.floor(e.pts.length / 2)], n = normalAt(host, m), k = V.dot(n, normalAt(g, m)); if (k < 0.05 || k > 0.966) return 0;
  const mid = e.pts.length > 2 ? m : V.mul(V.add(e.pts[0], e.pts[1]), 0.5), E = g.loops.flatMap(L => L.edges.map(x => x.e)).filter(x => x !== e), free = E.filter(x => ![x.v0, x.v1].some(v => v === e.v0 || v === e.v1)); let best = null;
  for (const x of free.length ? free : E) for (let i = 1; i < x.pts.length; i++) { const a = x.pts[i - 1], d = V.sub(x.pts[i], a), l = V.dot(d, d), s = l > 0 ? Math.max(0, Math.min(1, V.dot(V.sub(mid, a), d) / l)) : 0, p = V.add(a, V.mul(d, s)), v = V.sub(p, mid), far = V.len(v); if (!best || far < best.far) best = { far, x, along: V.len(V.sub(v, V.mul(n, V.dot(v, n)))) }; }
  return best && best.along < 0.8 * t && !best.x.faces.some(y => y.f !== g.idx && faces[y.f].skin && faces[y.f].side !== host.side) ? best.along : 0;
}
// an outline moved outwards from the metal by its own amount along every line. P: points, S: amount from point i to i + 1
export function moveOut(P, S) {
  const n = P.length, N = P.map((a, i) => { const b = P[(i + 1) % n], d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(d[0], d[1]) || 1; return [d[1] / l, -d[0] / l]; });
  return P.map((p, i) => { const j = (i + n - 1) % n, a = N[j], b = N[i], u = S[j], v = S[i], k = a[0] * b[1] - a[1] * b[0], c = a[0] * b[0] + a[1] * b[1]; if (Math.abs(k) < 0.05) { const m = c < 0 ? 0 : (u + v) / 2; return [p[0] + (a[0] + b[0]) / 2 * m, p[1] + (a[1] + b[1]) / 2 * m]; } return [p[0] + (u * b[1] - v * a[1]) / k, p[1] + (v * a[0] - u * b[0]) / k]; });
}
