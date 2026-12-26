// From the text of a STEP file to a recognised part. The page, the command line tools and the tests all come through
// here, so they see the same part.
import { loadStep, V } from './step.js';
import { tessellate } from './tess.js';
import { analyzeBody } from './sheet.js';
import { prepare, kindOf } from './pipeline.js';
import { foldSheet, meshVolume } from './brep.js';
import { toLoop } from './plates.js';
import { reverseLoop, circleLoop } from './loops.js';
import { holeFeature } from './rules.js';
import { readPmi } from './pmi.js';
import { locate } from './locate.js';
import { boxAlong, disc } from './stations.js';
import { inSheet } from './shapetools.js';
import { G } from './geom2d.js';

// area of every face and up to 60 points with their normals, from the mesh
export function meshFaces(m) {
  const pos = m.attributes.position.array, nor = m.attributes.normal ? m.attributes.normal.array : null, idx = m.index.array, at = (A, k) => [A[3 * k], A[3 * k + 1], A[3 * k + 2]];
  return m.brep_faces.map(bf => {
    let area = 0; const samples = [], step = Math.max(1, Math.floor((bf.last - bf.first + 1) / 60));
    for (let t = bf.first; t <= bf.last; t++) { const a = idx[3 * t], A = at(pos, a), B = at(pos, idx[3 * t + 1]), C = at(pos, idx[3 * t + 2]); area += V.len(V.cross(V.sub(B, A), V.sub(C, A))) / 2; if (nor && (t - bf.first) % step === 0 && samples.length < 60) samples.push({ p: A, n: V.norm(at(nor, a)) }); }
    return { area, samples };
  });
}
const UNIT = { mm: 'millimetres', inch: 'inches', m: 'metres', centimetre: 'centimetres' };
const sizeOf = brep => { const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (const e of brep.edges.values()) for (const p of e.pts) for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], p[i]); hi[i] = Math.max(hi[i], p[i]); } return hi.map((v, i) => (isFinite(v) ? v - lo[i] : 0)).sort((a, b) => b - a); };

// bodies of the file: { i, name, faces, size }; unit: what the file says its numbers are
// without the two libraries cuts and outlines come out wrong without an error, so nothing is answered
export const complete = () => !!(globalThis.polygonClipping && globalThis.earcut);
export function openStep(text, k = 1) {
  if (!complete()) throw new Error('The geometry libraries in app/lib did not load, so no answer could be trusted.');
  const { bodies, model } = loadStep(text, k), names = new Map(); for (const b of bodies) names.set(b.name, (names.get(b.name) || 0) + 1);
  const list = bodies.map((b, i) => ({ i, name: b.name ? (names.get(b.name) > 1 ? `${b.name} (${i + 1})` : b.name) : `Body ${i + 1}`, faces: b.brep.faces.length, size: sizeOf(b.brep), kind: b.kind })), seen = new Map(); let pmi = null; try { pmi = readPmi(model, k); } catch (e) { pmi = null; } return { bodies, list, pmi, unit: k === 1 ? UNIT[model.unitName] || model.unitName : 'inches, read as such', seen };
}
// one body, meshed and recognised. The result is kept, so going back to a body costs nothing.
export function analyseBody(file, i) {
  if (file.seen.has(i)) return file.seen.get(i); const body = file.bodies[i]; let mesh = null; try { mesh = tessellate(body.brep); } catch (e) { mesh = null; }
  const an = analyzeBody(body.brep, { meshFaces: mesh ? meshFaces(mesh) : null }); an.others = file.bodies.length - 1; an.unitName = file.unit; an.surface = body.kind === 'shell'; const base = prepare(an); try { an.pmi = locate(file.pmi, an, base); } catch (e) { an.pmi = null; } an.pmiLost = !an.pmi; const out = { an, base, mesh, i }; file.seen.set(i, out); return out;
}
// the body worth looking at first: a sheet metal part if there is one, then the largest
export function pickBody(file) {
  if (file.bodies.length < 2) return 0; const L = file.list.slice().sort((a, b) => b.size[0] * b.size[1] - a.size[0] * a.size[1]).slice(0, 12); let best = L[0].i, rank = -1;
  for (const q of L) { try { const { an } = analyseBody(file, q.i), k = { none: 0, drawn: 1, cup: 2, bent: 3, flat: 3 }[kindOf(an)] ?? 0; if (k > rank) { rank = k; best = q.i; } } catch { /* not readable */ } } return best;
}
export function analyseText(text, pick = null) {
  const file = openStep(text); if (!file.bodies.length) throw new Error('No solid body found in the STEP file'); const r = analyseBody(file, pick ?? pickBody(file)); return { ...r, body: file.bodies[r.i], file };
}

// The changed part as a solid: the flat pattern folded back around its base face. k = 0 flat, 1 as bent.
// Formed features stay flat in this picture: only the outline, the openings and the bends change.
export function foldDesign(design, an, t, k = 1) {
  const bf = an.baseFrame, D2R = Math.PI / 180, base = design.facePolys.get(an.baseFace), fr = { o: V.sub(bf.o, V.mul(bf.n, t)), x: bf.u, y: bf.v, z: bf.n }, { inner, windows } = openingsOf(design), holes = [...inner, ...windows];
  // a point well inside the face that stays put
  let root = [1e9, 1e9]; if (base) { const b = G.bbox(base.pts); let m = 0; for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) { const q = [b.x0 + b.w * i / 12, b.y0 + b.h * j / 12]; if (!G.inside(q, base.pts) || holes.some(P => G.inside(q, P))) continue; const d = Math.min(G.distToPoly(q, base.pts), ...holes.map(P => G.distToPoly(q, P))); if (d > m) { m = d; root = q; } } }
  const bends = design.bends.map(b => ({ p: b.entry[0], dir: b.dir, u: b.u, BA: b.BA, ang: Math.min(b.angle, 179.98) * D2R * k, up: b.direction === 'up', R: b.R, s0: -0.02, s1: b.length + 0.02 }));
  const { cups, sets, left } = pressed(design, inner, t), loops = [toLoop(design.outer[0].pts), ...left.map(P => reverseLoop(toLoop(P)))]; for (const c of cups) loops.push(circleLoop(c.x, c.y, c.r, false));
  return foldSheet({ loops, t, bends, root, fr, cups, inserts: sets.map(q => ({ li: loops.push(reverseLoop(q.loop)) - 1, build: q.build })) });
}
// Collars, countersinks, embosses, half shears, louvres and bridges, drawn the same simple way as in the strip and in the tools.
// left: the openings that are not part of one of them
function pressed(design, inner, t) {
  const L = [], cups = [], sets = []; let left = inner;
  for (const x of design.features || []) if (x.ring && ['collar', 'emboss', 'rib', 'louvre', 'bridge', 'half'].includes(x.kind)) { const ring = G.area(x.ring) < 0 ? x.ring.slice().reverse() : x.ring; L.push({ sub: x.kind, hi: x.up, c: x.c, x, open: x.open, around: ring, ring: x.kind === 'louvre' || x.kind === 'bridge' ? boxAlong(ring, x.open, x.ang) : ring }); }
  for (const h of design.inner.map(holeFeature)) { const s = h.sink || h.bore; if (s && h.type === 'round') L.push({ sub: 'sink', hi: !s.onHost, c: h.c, x: { d: h.d, D: s.D, depth: s.depth, cone: h.sink ? h.sink.angle : 180 }, around: disc(h.c, s.D / 2) }); }
  for (const o of L) try { const own = left.filter(P => G.inside(G.centroid(P), o.around)), q = inSheet(o, t, 0, own); left = left.filter(P => !own.includes(P)); if (q.round) cups.push(q.round); else sets.push(q); } catch { /* drawn flat */ }
  return { cups, sets, left };
}
// A lanced tab hangs on its bend only. Its slit, joined with the reliefs at both ends of the bend, becomes a thin opening.
const SLIT = 0.02;
function openingsOf(design) {
  const pc = globalThis.polygonClipping, tabs = (design.features || []).filter(f => f.kind === 'lance' && f.path && f.path.length > 2), all = design.inner.map(h => h.pts); if (!tabs.length || !pc) return { inner: all, windows: [] };
  const beside = P => { // the line of the cut, moved away from the tab
    const s = G.area(P) > 0 ? 1 : -1, N = P.slice(1).map((q, i) => { const d = [q[0] - P[i][0], q[1] - P[i][1]], l = Math.hypot(d[0], d[1]) || 1; return [s * d[1] / l, -s * d[0] / l]; });
    return P.map((q, i) => { const a = N[Math.max(0, i - 1)], b = N[Math.min(N.length - 1, i)], m = [a[0] + b[0], a[1] + b[1]], k = SLIT * 2 / Math.max(0.5, m[0] * m[0] + m[1] * m[1]); return [q[0] + m[0] * k, q[1] + m[1] * k]; });
  };
  const ring = P => [[...P, P[0]]], slits = tabs.map(f => ring(f.wide ? f.ring : [...f.path, ...beside(f.path).reverse()])), own = h => h.relief != null && tabs.some(f => f.bend === h.relief);
  try { return { inner: [...design.inner.filter(h => !own(h)).map(h => h.pts), ...pc.union(...slits, ...design.inner.filter(own).map(h => ring(h.pts))).map(q => cw(q[0].slice(0, -1)))], windows: tabs.map(f => f.path) }; } catch { return { inner: all, windows: [] }; }
}
const cw = P => (G.area(P) > 0 ? P.slice().reverse() : P);

// The proof that the flat pattern belongs to the model: fold it back and compare. gap: how far the outside corners are
// apart, mm; vol: difference in volume, as a share; simple: some shapes are drawn without their roundings, so the
// volume can only agree roughly. Null where there is nothing to fold.
const boxOf = m => { const p = m.attributes.position.array, b = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { const k = i % 3; if (p[i] < b[k]) b[k] = p[i]; if (p[i] > b[k + 3]) b[k + 3] = p[i]; } return b; };
export function refold(design, an, mesh) {
  if (!mesh || !design || !design.outer || !design.outer[0] || !an.baseFrame || kindOf(an) === 'cup') return null;
  try { const S = foldDesign(design, an, an.t), m = tessellate(S), a = boxOf(mesh), b = boxOf(m); return { gap: Math.max(...a.map((v, i) => Math.abs(v - b[i]))), vol: meshVolume(m) / meshVolume(mesh) - 1, simple: (design.features || []).some(x => ['emboss', 'rib', 'louvre', 'bridge'].includes(x.kind)) }; } catch { return null; }
}
