// The part as a design model: flat pattern, bends, openings and formed features, the changes a user accepts, and
// everything that is measured on it. The rules themselves are in checks.js.
import { G } from './geom2d.js';
import { kBend } from './sheet.js';
import { collarBlank } from './features.js';
import { flatShapes, shapeCut } from './flatshapes.js';
import { fitLoop, trueDistance } from './loops.js';
import { sizes } from './limits.js';

const D2R = Math.PI / 180;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const addm = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k];
export const STD_T = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1.0, 1.2, 1.25, 1.5, 1.6, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 8.0, 10, 12, 15, 20];
export const STD_RADII = [0.2, 0.5, 0.6, 0.8, 1, 1.2, 1.5, 1.6, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
// metric threads: pitch, hole for a cutting tap, hole for a forming tap, clearance hole (ISO 273, medium)
export const THREADS = [[3, 0.5, 2.5, 2.8, 3.4], [4, 0.7, 3.3, 3.7, 4.5], [5, 0.8, 4.2, 4.65, 5.5], [6, 1, 5, 5.55, 6.6], [8, 1.25, 6.8, 7.4, 9], [10, 1.5, 8.5, 9.3, 11], [12, 1.75, 10.2, null, 13.5], [14, 2, 12, null, 15.5], [16, 2, 14, null, 17.5], [20, 2.5, 17.5, null, 22], [24, 3, 21, null, 26]].map(([M, pitch, cut, form, free]) => ({ M, pitch, cut, form, free }));
export const STD_PUNCH = [...new Set([1, 1.5, 2, 2.5, 3, 3.2, 3.4, 3.5, 4, 4.2, 4.3, 4.5, 5, 5.3, 5.5, 6, 6.4, 6.6, 7, 8, 8.4, 9, 10, 10.5, 11, 12, 13, 14, 15, 16, 17, 18, 20, 22, 25, 28, 30, 32, 35, 38, 40, 45, 50, ...THREADS.flatMap(x => [x.cut, x.form, x.free]).filter(Boolean)])].sort((a, b) => a - b);
// the sizes that need no special punch: those of the shop, or the usual ones
export const punches = () => sizes('punch', STD_PUNCH);
// what a round hole of this size is drilled or punched for
export const threadOf = d => {
  let best = null; for (const x of THREADS) for (const kind of ['free', 'cut', 'form']) { const e = x[kind] ? Math.abs(x[kind] - d) : 1; if (e < 0.051 && (!best || e < best.e - 1e-6)) best = { ...x, kind, e }; } return best;
};

// ---------- base design from the analysis ----------
export function buildDesign(an) {
  const node = an.unfold.node;
  const bends = an.bends.filter(b => b.flat).map(b => ({ id: b.id, R: b.Ri, R0: b.Ri, rOut: b.rOut, even: b.even !== false, angle: b.angle, K: b.Kf, BA: b.BA, BA0: b.BA, length: b.length, dir: b.flat.dir, u: b.flat.u, entry: b.flat.entry, exit: b.flat.exit, parentFace: b.parentFace, childFace: b.childFace, node: b.node, direction: b.direction, sideAInner: b.sideAInner, faces: b.faces, partnerFaces: b.partnerFaces }));
  const subtree = new Map(bends.map(b => [b.id, new Set()]));
  for (const fi of node.keys()) for (const bid of an.chainOf(fi)) if (subtree.has(bid)) subtree.get(bid).add(fi);
  const outer = an.flat.outer.map(L => ({ pts: L.pts, tags: L.tags, segs: L.segs }));
  const inner = an.flat.inner.map((L, i) => ({ id: 'h' + i, pts: L.pts, tags: L.tags, segs: L.segs, open: L.open || null, relief: L.relief ?? null }));
  const facePolys = new Map();
  for (const [fi, ff] of an.flat.faces) {
    const L = ff.loops.slice().sort((a, b) => Math.abs(b.A) - Math.abs(a.A))[0]; if (!L) continue;
    facePolys.set(fi, { kind: ff.kind, pts: L.A < 0 ? L.pts.slice().reverse() : L.pts, holes: ff.loops.filter(x => x !== L).map(x => x.pts) });
  }
  // wall faces (3D) of each inner loop for highlighting
  inner.forEach(h => { h.wallFaces = h.open && h.open.walls && h.open.walls.length ? h.open.walls : [...new Set(h.segs.map(i => an.flat.bsegs[i].other).filter(x => x != null))]; });
  return { t: an.t, bends, subtree, outer, inner, facePolys, an, features: (an.features || []).map(f => ({ ...f })), thick2: an.thick2 || [], sharpBends: an.sharpBends || [] };
}

// ---------- modifications ----------
// work on the loose part after the press that was agreed for a blind hole, a pocket or a pin: v is the metal to mill, in cm³
export const afterPress = (an, mods) => { const P = (an.warnings || []).filter(w => w.id), M = new Map(); for (const m of mods) if (m.type === 'mill' || m.type === 'attach') { const w = P.find(x => x.id === m.place); if (w) M.set(w.id, { id: w.id, how: m.type, v: w.vol / 1000 }); } return [...M.values()]; };
// mods: [{type:'bendRadius', bend, R} | {type:'allRadius', R} | {type:'extendFlange', bend, by} | {type:'moveHole', hole, dx, dy}
//        | {type:'resizeHole', hole, d} | {type:'relief', bend, end, w, d, shape} | {type:'pierceAfterForm', hole} | {type:'drill', hole}
//        | {type:'mill', place} | {type:'attach', place}   a place that no press makes: milled, or added as a part of its own
//        | {type:'stopShort', bend, end, by}   a flange that ends before the corner
//        | {type:'cornerR', hole, r} | {type:'sink', hole, depth} | {type:'feature', id, set} | {type:'even', bend} | {type:'material', id} | {type:'thickness', t}
//        | {type:'tolerance', id, by}   a wider tolerance: the shape stays | {type:'restrike', bends}   bends that are hit again for their tolerance
//        | {type:'tolstep', id, name, v, more}   one more station for a tolerance; more: what a second one of this name costs, when they share the station]
export function applyMods(base, mods0, ctx) {
  const t = ctx.t; const mods = mods0.flat().filter(Boolean);
  const bendMods = new Map();
  for (const m of mods) {
    if (m.type === 'allRadius') for (const b of base.bends) bendMods.set(b.id, m.R);
    if (m.type === 'bendRadius') bendMods.set(m.bend, m.R);
  }
  const bends = base.bends.map(b => {
    const nb = { ...b };
    const R = bendMods.has(b.id) ? bendMods.get(b.id) : b.R0;
    nb.R = R; nb.K = ctx.kOverride != null ? ctx.kOverride : kBend(R, t, b.angle); if (mods.some(m => m.type === 'even' && m.bend === b.id)) { nb.even = true; nb.rOut = R + t; }
    nb.BA = b.angle * D2R * (R + nb.K * t);
    const dR = R - b.R0; nb.delta = dR * (b.angle <= 90.01 ? Math.tan(b.angle * D2R / 2) : 1);
    nb.shift = nb.BA - b.BA0 - 2 * nb.delta; nb.scale = b.BA0 > 0 ? nb.BA / b.BA0 : 1; nb.modified = Math.abs(dR) > 1e-9 || Math.abs(nb.BA - b.BA0) > 1e-9;
    return nb;
  });
  const ext = mods.filter(m => m.type === 'extendFlange');
  const nperp = b => [-b.dir[1], b.dir[0]];
  const onLine = (b, line, p) => { const n = nperp(b); const d = Math.abs(dot(sub(p, line[0]), n)); if (d > 1e-3) return false; const z = dot(sub(p, line[0]), b.dir); return z > -1e-3 && z < b.length + 1e-3; };
  const exitSmax = new Map();
  for (const e of ext) { const b = base.bends.find(x => x.id === e.bend); const fp = base.facePolys.get(b.childFace); if (!fp) continue; let smax = -1e18; for (const p of fp.pts) smax = Math.max(smax, dot(sub(p, b.exit[0]), b.u)); exitSmax.set(e.bend, smax); }
  const moveV = (p, fi, isHole) => {
    let d = [0, 0];
    for (const b of bends) {
      if (!b.modified) continue;
      if (base.subtree.get(b.id).has(fi)) { d = addm(d, b.u, b.shift); if (onLine(b, b.exit, p)) d = addm(d, b.u, b.delta); }
      else if (fi === b.node) { const s = dot(sub(p, b.entry[0]), b.u); d = addm(d, b.u, -b.delta + s * (b.scale - 1)); }
      else if (onLine(b, b.entry, p)) d = addm(d, b.u, -b.delta);
    }
    if (!isHole) for (const e of ext) {
      const b = base.bends.find(x => x.id === e.bend); if (!b || fi !== b.childFace) continue;
      const smax = exitSmax.get(e.bend); const s = dot(sub(p, b.exit[0]), b.u); const tol = Math.min(2 * t, 0.3 * smax);
      if (s >= smax - tol) d = addm(d, b.u, e.by);
    }
    return [p[0] + d[0], p[1] + d[1]];
  };
  const mvLoop = (L, isHole) => L.pts.map((p, k) => moveV(p, L.tags[k], isHole));
  let outer = base.outer.map(L => ({ ...L, pts: mvLoop(L, false) }));
  let inner = base.inner.map(L => ({ ...L, pts: mvLoop(L, true) }));
  const facePolys = new Map(); for (const [fi, fp] of base.facePolys) facePolys.set(fi, { ...fp, pts: fp.pts.map(p => moveV(p, fi, false)), holes: (fp.holes || []).map(h => h.map(p => moveV(p, fi, true))) });
  const features = base.features.map(f => { const set = Object.assign({}, ...mods.filter(m => m.type === 'feature' && m.id === f.id).map(m => m.set)), n = { ...f, ...set, ring: f.ring.map(p => moveV(p, f.face, true)), ...(f.path ? { path: f.path.map(p => moveV(p, f.face, true)) } : {}), c: moveV(f.c, f.face, true) }; if (f.kind === 'collar') { if (set.H != null) n.over = n.H - t; Object.assign(n, collarBlank(n, t)); } n.changed = Object.keys(set); return n; });
  // bend lines
  const shiftOf = (fi) => { let d = [0, 0]; for (const b of bends) if (b.modified && base.subtree.get(b.id).has(fi)) d = addm(d, b.u, b.shift); return d; };
  for (const b of bends) {
    const sh = shiftOf(b.node); // bend zone face lies beyond parent bends
    const e0 = b.entry.map(p => [p[0] + sh[0] - b.u[0] * b.delta, p[1] + sh[1] - b.u[1] * b.delta]);
    b.entry = e0; b.exit = e0.map(p => addm(p, b.u, b.BA));
    b.center = [addm(e0[0], b.u, b.BA / 2), addm(e0[1], b.u, b.BA / 2)];
  }
  // flanges that stop short: everything on them beyond the new end goes, and their bends get shorter
  const pc = globalThis.polygonClipping, biggest = L => { const g = L.slice().sort((A, B) => Math.abs(G.area(B[0])) - Math.abs(G.area(A[0])))[0]; if (!g) return null; const r = g[0].slice(0, -1).map(p => [p[0], p[1]]); return G.area(r) < 0 ? r.reverse() : r; }, ringOf = P => [...P.map(p => [p[0], p[1]]), [P[0][0], P[0][1]]];
  for (const m of mods) if (m.type === 'stopShort' && pc) {
    const b = bends.find(x => x.id === m.bend); if (!b || !(m.by > 0) || m.by > 0.4 * b.length) continue; const on = new Set([...base.subtree.get(b.id), b.node]), E = b.entry[m.end].slice(), k = m.end === 0 ? 1 : -1, inw = [b.dir[0] * k, b.dir[1] * k], at = p => { const d = sub(p, E); return [dot(d, inw), dot(d, b.u)]; }, put = (v, s) => addm(addm(E, inw, v), b.u, s);
    let far = 0, top = 0; for (const fi of on) for (const p of (facePolys.get(fi) || { pts: [] }).pts) { const [v, s] = at(p); far = Math.max(far, -v); top = Math.max(top, s); } const cut = [ringOf([put(-far - 0.01, 0), put(m.by, 0), put(m.by, top + 1), put(-far - 0.01, top + 1)])];
    try { const o = biggest(pc.difference([ringOf(outer[0].pts)], cut)); if (!o) continue; outer = [{ pts: o, tags: o.map(() => -1), segs: [] }, ...outer.slice(1)]; for (const fi of on) { const fp = facePolys.get(fi), P = fp && fp.pts.length > 2 ? biggest(pc.difference([ringOf(fp.pts)], cut)) : null; if (P) facePolys.set(fi, { ...fp, pts: P }); } } catch (e) { continue; }
    for (const c of bends) if ((c === b || on.has(c.node)) && Math.abs(dot(c.dir, b.dir)) > 0.999) for (const j of [0, 1]) { const [v] = at(c.entry[j]); if (v >= m.by - 1e-9 || v > at(c.entry[1 - j])[0]) continue; const d = m.by - v; for (const q of ['entry', 'exit', 'center']) { c[q] = c[q].slice(); c[q][j] = addm(c[q][j], inw, d); } c.length -= d; }
  }
  // changes to openings
  const pafm = new Set(), drill = new Set();
  for (const m of mods) {
    const h = inner.find(x => x.id === m.hole); if (!h) continue;
    if (m.type === 'moveHole') { h.pts = h.pts.map(p => [p[0] + m.dx, p[1] + m.dy]); h.moved = [(h.moved ? h.moved[0] : 0) + m.dx, (h.moved ? h.moved[1] : 0) + m.dy]; }
    if (m.type === 'resizeHole') { const c = G.centroid(h.pts), f = G.fitCircle(h.pts), r0 = f ? f.r : Math.sqrt(Math.abs(G.area(h.pts)) / Math.PI), k = (m.d / 2) / r0; h.pts = h.pts.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); h.open = { ...(h.open || {}), d: m.d }; }
    if (m.type === 'cornerR') { h.pts = roundCorners(h.pts, m.r); h.open = { ...(h.open || {}), rc: m.r, sharp: 0 }; }
    if (m.type === 'sink' && h.open && h.open.sink) { const k = h.open.sink, D = h.open.d + 2 * m.depth * Math.tan(k.angle * D2R / 2); h.open = { ...h.open, sink: { ...k, depth: m.depth, D } }; }
    if (m.type === 'pierceAfterForm') pafm.add(m.hole); if (m.type === 'drill') drill.add(m.hole);
  }
  // reliefs (boolean difference)
  const rel = mods.filter(m => m.type === 'relief');
  if (rel.length && pc) {
    let poly = [outer[0].pts.map(p => [p[0], p[1]]), ...inner.map(h => h.pts.map(p => [p[0], p[1]]))]; const far = (m, c) => { const b = bends.find(x => x.id === m.bend); return b ? Math.hypot(b.entry[m.end][0] - c[0], b.entry[m.end][1] - c[1]) : Infinity; };
    const cuts = rel.map(m => { const b = bends.find(x => x.id === m.bend); if (!b) return null; const out = m.end === 0 ? [-b.dir[0], -b.dir[1]] : b.dir; const E = m.end === 0 ? b.entry[0] : b.entry[1]; const a = addm(E, b.u, -m.d), c = addm(E, b.u, b.BA + 0.01), end = m.shape === 'round' ? Array.from({ length: 13 }, (_, i) => { const g = Math.PI * i / 12, q = addm(E, b.u, -m.d + m.w / 2); return addm(addm(q, out, m.w / 2 - Math.cos(g) * m.w / 2), b.u, -Math.sin(g) * m.w / 2); }) : [addm(a, out, -0.01), addm(a, out, m.w)]; return [[...end, addm(c, out, m.w), addm(c, out, -0.01)]]; }).filter(Boolean);
    try {
      const res = pc.difference([poly], ...cuts);
      if (res.length) {
        const best = res.slice().sort((A, B) => Math.abs(G.area(B[0])) - Math.abs(G.area(A[0])))[0];
        const ring = r => { const q = r.slice(); if (q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1]) q.pop(); return q; };
        // the cut reaches 0.01 mm into the flange so that no sliver stays; its side is then put back on the edge of the flange
        const sides = rel.map(m => { const b = bends.find(x => x.id === m.bend); return b && { E: m.end === 0 ? b.entry[0] : b.entry[1], u: b.u, out: m.end === 0 ? [-b.dir[0], -b.dir[1]] : b.dir, lo: -m.d - 0.011, hi: b.BA + 0.011 }; }).filter(Boolean), moved = new Set();
        const back = p => { for (const s of sides) { const q = sub(p, s.E), v = dot(q, s.out), w = dot(q, s.u); if (v !== 0 && Math.abs(v) < 0.011 && w > s.lo && w < s.hi) { const r = addm(p, s.out, -v); moved.add(r); return r; } } return p; };
        const tidy = L => { const near = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 2e-3; let Q = L.map(back); Q = Q.filter((p, i) => !(near(p, Q[(i + 1) % Q.length]) && (moved.has(p) || moved.has(Q[(i + 1) % Q.length])))); return Q.filter((p, i) => { const a = Q[(i + Q.length - 1) % Q.length], b = Q[(i + 1) % Q.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return !(Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / d < 2e-3 && dot(sub(p, a), sub(b, p)) > 0 && [a, p, b].some(q => moved.has(q))); }); };
        let o = tidy(ring(best[0])); if (G.area(o) < 0) o.reverse();
        outer = [{ pts: o, tags: o.map(() => -1), segs: [] }];
        const holes = best.slice(1).map(ring);
        const cw = r => (G.area(r) > 0 ? r.slice().reverse() : r), old = new Set();
        inner = inner.map(h => { const c = G.centroid(h.pts), mt = holes.find(r => G.inside(c, r)); if (mt) old.add(mt); return mt ? { ...h, pts: cw(mt) } : h; });
        // a bend that ends inside the sheet, as on a lanced tab: its relief is a small opening of its own
        holes.filter(r => !old.has(r)).forEach((r, k) => { const c = G.centroid(r), m = rel.slice().sort((p, q) => far(p, c) - far(q, c))[0], b = bends.find(x => x.id === m.bend); const q = tidy(r); inner.push({ id: `r${k}`, pts: cw(q), tags: q.map(() => b.parentFace), segs: [], relief: b.id }); });
      }
    } catch (e) { /* keep geometry */ }
  }
  const matMod = mods.filter(m => m.type === 'material').pop();
  const tMod = mods.filter(m => m.type === 'thickness').pop(), strike = new Set(mods.filter(m => m.type === 'restrike').flatMap(m => m.bends)), names = new Set(), steps = [...new Map(mods.filter(m => m.type === 'tolstep').map(m => [m.id, m])).values()].map(m => { const v = names.has(m.name) && m.more != null ? m.more : m.v; names.add(m.name); return { ...m, v }; });
  return { ...base, bends, outer, inner, facePolys, features, pafm, drill, after: afterPress(base.an, mods), strike, steps, reliefs: rel, matId: matMod ? matMod.id : null, tNew: tMod ? tMod.t : null };
}

// the area two shapes share
function common(a, b) { try { return globalThis.polygonClipping.intersection(a, b); } catch (e) { return []; } }
// round every corner of a closed polygon that turns by more than 20 degrees
export function roundCorners(P, r) {
  const n = P.length, out = [];
  P.forEach((b, i) => {
    const a = P[(i - 1 + n) % n], c = P[(i + 1) % n], u = sub(a, b), v = sub(c, b), lu = Math.hypot(...u), lv = Math.hypot(...v), k = Math.max(-1, Math.min(1, dot(u, v) / (lu * lv || 1))), half = Math.acos(k) / 2; if (half > 80 * D2R || !lu || !lv) { out.push(b); return; }
    const d = Math.min(r / Math.tan(half), lu / 2, lv / 2), rr = d * Math.tan(half), p0 = addm(b, u, d / lu), p1 = addm(b, v, d / lv), w = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], lw = Math.hypot(...w) || 1, o = addm(b, w, rr / Math.sin(half) / lw), a0 = Math.atan2(p0[1] - o[1], p0[0] - o[0]); let da = Math.atan2(p1[1] - o[1], p1[0] - o[0]) - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let j = 0; j <= 8; j++) out.push([o[0] + rr * Math.cos(a0 + da * j / 8), o[1] + rr * Math.sin(a0 + da * j / 8)]);
  });
  return out;
}

// ---------- metrics ----------
// the walls of the opening say what it is; a flat outline alone needs twelve points before it can be a circle
export function holeFeature(h) {
  const P = h.pts, A = Math.abs(G.area(P)), c = G.centroid(P), per = G.perimeter(P), f = G.fitCircle(P), mr = G.minRect(P), o = h.open || {}, w = Math.min(mr.w, mr.h), l = Math.max(mr.w, mr.h); let type = o.type || null, d = null;
  if (!type) { const slotA = (l - w) * w + Math.PI * w * w / 4; type = f && P.length >= 12 && f.err < Math.max(0.02, f.r * 0.02) ? 'round' : Math.abs(A - slotA) < 0.03 * A && l > 1.2 * w ? 'slot' : Math.abs(A - w * l) < 0.03 * A ? 'rect' : 'other'; }
  if (type === 'round') d = o.d != null ? o.d : 2 * f.r;
  return { id: h.id, pts: P, c, A, per, type, d, w: type === 'round' ? d : w, l: type === 'round' ? d : l, ang: mr.w >= mr.h ? mr.ang : mr.ang + Math.PI / 2, rc: o.rc ?? null, sharp: o.sharp || 0, sink: o.sink || null, bore: o.bore || null, moved: h.moved || null, relief: h.relief ?? null, face: mode(h.tags), wallFaces: h.wallFaces || [] };
}
function mode(arr) { const m = new Map(); for (const x of arr || []) m.set(x, (m.get(x) || 0) + 1); let best = null, bc = 0; for (const [k, v] of m) if (v > bc && k >= 0) { bc = v; best = k; } return best; }
export const zoneQuad = b => [b.entry[0], b.entry[1], b.exit[1], b.exit[0]];

export function measure(design, ctx) {
  const t = ctx.t;
  const outer = design.outer[0] ? design.outer[0].pts : [];
  const holes = design.inner.map(holeFeature);
  const shape = { outer, holes: design.inner.map(h => h.pts) };
  // flange lengths
  const flanges = [];
  for (const b of design.bends) {
    const res = { bend: b.id };
    for (const side of ['child', 'parent']) {
      const fi = side === 'child' ? b.childFace : b.parentFace; const fp = design.facePolys.get(fi); if (!fp) continue;
      const line = side === 'child' ? b.exit : b.entry; const u = side === 'child' ? b.u : [-b.u[0], -b.u[1]];
      const ds = []; const N = 15;
      for (let k = 0; k < N; k++) { const f = (k + 0.5) / N; const p = [line[0][0] + (line[1][0] - line[0][0]) * f + u[0] * 1e-4, line[0][1] + (line[1][1] - line[0][1]) * f + u[1] * 1e-4]; const d = G.rayHit(p, u, fp.pts); if (isFinite(d)) ds.push(d + 1e-4); } // the ray starts just beyond the line
      ds.sort((a, b) => a - b);
      res[side] = { face: fi, min: ds.length ? ds[0] : null, med: ds.length ? ds[ds.length >> 1] : null, max: ds.length ? ds[ds.length - 1] : 0 };
    }
    flanges.push(res);
  }
  // hole distances, on the true arcs of the openings and of the outline
  const rim = outer.length ? fitLoop(outer) : null, arcs = new Map(holes.map(h => [h.id, h.type === 'round' ? [{ a: [h.c[0] + h.d / 2, h.c[1]], b: [h.c[0] + h.d / 2, h.c[1]], c: h.c, r: h.d / 2, ccw: true }] : fitLoop(h.pts)])), toLine = (h, L) => trueDistance(arcs.get(h.id), [{ a: L[0], b: L[1] }], G.polyPolyDist(h.pts, L, true, false));
  for (const h of holes) {
    h.edge = outer.length ? trueDistance(arcs.get(h.id), rim, G.polyPolyDist(h.pts, outer)) : { d: Infinity }; h.out = outer.length > 2 && h.pts.some(p => !G.inside(p, outer) && G.distToPoly(p, outer) > 0.02);
    h.bends = design.bends.map(b => { const q = zoneQuad(b); const crosses = h.pts.some(p => G.inside(p, q)) || q.some(p => G.inside(p, h.pts)); const r = toLine(h, b.entry), r2 = toLine(h, b.exit); const best = r.d < r2.d ? r : r2; return { bend: b.id, d: crosses ? 0 : best.d, crosses, a: best.a, b: best.b }; });
  }
  const pairs = [];
  for (let i = 0; i < holes.length; i++) for (let j = i + 1; j < holes.length; j++) {
    const A = holes[i], B = holes[j]; const ba = G.bbox(A.pts), bb = G.bbox(B.pts); const gap = Math.max(ba.x0 - bb.x1, bb.x0 - ba.x1, ba.y0 - bb.y1, bb.y0 - ba.y1); if (gap > 3 * t + 2) continue;
    const r = trueDistance(arcs.get(A.id), arcs.get(B.id), G.polyPolyDist(A.pts, B.pts)), over = A.pts.some(p => G.inside(p, B.pts)) || B.pts.some(p => G.inside(p, A.pts)); pairs.push({ a: A.id, b: B.id, d: over ? 0 : r.d, over, pa: r.a, pb: r.b });
  }
  // local widths (webs and gaps) by ray casting
  const loops = [outer, ...shape.holes];
  const allSegsHit = (p, d) => { let best = Infinity, bn = null, bl = -1; loops.forEach((L, li) => { const n = L.length; for (let i = 0; i < n; i++) { const a = L[i], b = L[(i + 1) % n]; const ex = b[0] - a[0], ey = b[1] - a[1]; const den = d[0] * ey - d[1] * ex; if (Math.abs(den) < 1e-14) continue; const wx = a[0] - p[0], wy = a[1] - p[1]; const tt = (wx * ey - wy * ex) / den, uu = (wx * d[1] - wy * d[0]) / den; if (tt > 1e-6 && uu >= 0 && uu <= 1 && tt < best) { best = tt; bl = li; const L2 = Math.hypot(ex, ey) || 1; bn = [ey / L2, -ex / L2]; } } }); return { d: best, n: bn, loop: bl }; };
  const webs = [], gaps = [];
  const step = Math.max(0.4, t / 2);
  for (let li = 0; li < loops.length; li++) {
    const L = loops[li]; if (L.length < 3) continue;
    const per = G.perimeter(L); const st = Math.max(step, per / 800);
    for (const s of G.resample(L, st)) {
      const nin = [-s.t[1], s.t[0]]; // left normal: into material for CCW outer and CW holes
      const p0 = addm(s.p, nin, 1e-5);
      const hi = allSegsHit(p0, nin); if (isFinite(hi.d) && hi.n && dot(hi.n, nin) > 0.6) webs.push({ d: hi.d, p: s.p, q: addm(s.p, nin, hi.d), loop: li, to: hi.loop });
      if (li === 0) { const nout = [-nin[0], -nin[1]]; const p1 = addm(s.p, nout, 1e-5);
        const ho = allSegsHit(p1, nout); if (isFinite(ho.d) && ho.n && dot(ho.n, nout) < -0.6 && ho.loop === 0) gaps.push({ d: ho.d, p: s.p, q: addm(s.p, nout, ho.d), loop: li }); }
    }
  }
  // reliefs at bend ends
  const reliefs = [];
  for (const b of design.bends) {
    for (const end of [0, 1]) {
      const E = end === 0 ? b.entry[0] : b.entry[1]; const out = end === 0 ? [-b.dir[0], -b.dir[1]] : b.dir;
      const dlt = Math.min(0.25 * t, 0.15);
      const probe = (z, s) => G.insideShape(addm(addm(E, out, z), b.u, s), shape);
      if (!probe(0.02, -dlt)) {
        // void beside the bend end on the parent side: notch or free edge
        const exact = (lo, hi, on) => { for (let i = 0; i < 12; i++) { const m = (lo + hi) / 2; if (on(m)) hi = m; else lo = m; } return hi; }, dz = Math.max(0.05, t / 20);
        let w = null; for (let z = 0.05; z <= Math.max(10 * t, 6); z += dz) if (probe(z, -dlt)) { w = exact(z - dz, z, q => probe(q, -dlt)); break; }
        if (w == null) { reliefs.push({ bend: b.id, end, kind: 'edge' }); continue; }
        let dep = 10 * t; for (let s = dlt; s <= 10 * t; s += dz) { if (probe(w / 2, -s)) { dep = s > dlt ? exact(s - dz, s, q => probe(w / 2, -q)) : s; break; } }
        reliefs.push({ bend: b.id, end, kind: 'relief', w, depth: dep, at: addm(E, out, w / 2) });
      } else {
        // check whether flange (child) side also continues: then the bend may be split, no relief needed
        reliefs.push({ bend: b.id, end, kind: 'none', at: E });
      }
    }
  }
  // flat overlap between faces (non-adjacent)
  const overlaps = [];
  const fpl = [...design.facePolys.entries()];
  for (let i = 0; i < fpl.length; i++) for (let j = i + 1; j < fpl.length; j++) {
    const [fa, A] = fpl[i], [fb, B] = fpl[j]; if (A.pts.length < 3 || B.pts.length < 3) continue;
    const ba = G.bbox(A.pts), bb = G.bbox(B.pts); if (ba.x1 < bb.x0 + 1e-3 || bb.x1 < ba.x0 + 1e-3 || ba.y1 < bb.y0 + 1e-3 || bb.y1 < ba.y0 + 1e-3) continue;
    // the area both need; a strip thinner than 0.1 mm is only rounding
    const ring = P => [...P, P[0]], both = common([ring(A.pts), ...(A.holes || []).map(ring)], [ring(B.pts), ...(B.holes || []).map(ring)]).map(q => q[0]).sort((x, y) => Math.abs(G.area(y)) - Math.abs(G.area(x)))[0];
    if (both && 2 * Math.abs(G.area(both)) / G.perimeter(both) > 0.1) overlaps.push({ a: fa, b: fb, p: G.centroid(both), area: Math.abs(G.area(both)) });
  }
  // formed features: clear distance to the edge, to holes, to bends and to each other
  const features = (design.features || []).map(f => ({ ...f, edge: outer.length ? G.polyPolyDist(f.ring, outer) : { d: Infinity }, bends: design.bends.filter(b => b.id !== f.bend).map(b => { const e = G.polyPolyDist(f.ring, [b.entry[0], b.entry[1]], true, false), x = G.polyPolyDist(f.ring, [b.exit[0], b.exit[1]], true, false), m = e.d < x.d ? e : x; return { bend: b.id, d: m.d, a: m.a, b: m.b }; }), holes: holes.map(h => { const r = G.polyPolyDist(f.ring, h.pts); return { hole: h.id, d: G.inside(h.c, f.ring) ? 0 : r.d, a: r.a, b: r.b, inside: G.inside(h.c, f.ring) }; }), others: [] }));
  for (const f of features) for (const g of features) if (g !== f) f.others.push({ id: g.id, d: G.polyPolyDist(f.ring, g.ring).d });
  // two parallel bends on one flat face: the same way round they make a channel, opposite ways an offset
  const setback = b => (b.R + t) * (b.angle <= 90.01 ? Math.tan(b.angle * D2R / 2) : 1), plates = new Map(), duos = [];
  for (const b of design.bends) for (const [face, line, leg] of [[b.parentFace, b.entry, 'child'], [b.childFace, b.exit, 'parent']]) { if (!plates.has(face)) plates.set(face, []); plates.get(face).push({ b, line, leg }); }
  for (const [face, L] of plates) for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const x = L[i], y = L[j]; if (Math.abs(dot(x.b.dir, y.b.dir)) < 0.99) continue; const w = Math.abs(dot(sub(y.line[0], x.line[0]), [-x.b.dir[1], x.b.dir[0]])); if (w < 0.05) continue;
    const v = q => [dot(sub(q[0], x.line[0]), x.b.dir), dot(sub(q[1], x.line[0]), x.b.dir)].sort((a, b) => a - b), a = v(x.line), b = v(y.line); if (Math.min(a[1], b[1]) - Math.max(a[0], b[0]) < 0.2 * Math.min(x.b.length, y.b.length)) continue; // not opposite each other
    const h = q => { const m = flanges.find(f => f.bend === q.b.id)[q.leg]; return m && m.med != null ? m.med + setback(q.b) : 0; };
    duos.push({ kind: x.b.direction === y.b.direction ? 'u' : 'z', a: x.b.id, b: y.b.id, face, web: w, legs: [h(x), h(y)], p: y.line[0] });
  }
  const offsets = duos.filter(d => { const a = design.bends.find(b => b.id === d.a), b = design.bends.find(x => x.id === d.b); return d.kind === 'z' && Math.abs(a.angle - b.angle) < 1 && d.web < 6 * t; });
  // bends on one line that a single stroke of the brake makes together
  const strokes = []; for (const b of design.bends) { const g = strokes.find(q => { const c = q[0]; return c.parentFace === b.parentFace && c.direction === b.direction && Math.abs(c.R - b.R) < 0.01 && Math.abs(c.angle - b.angle) < 0.5 && Math.abs(dot(c.dir, b.dir)) > 0.999 && Math.abs(dot(sub(b.entry[0], c.entry[0]), [-c.dir[1], c.dir[0]])) < 0.1 && dot(c.u, b.u) > 0.99; }); if (g) g.push(b); else strokes.push([b]); }
  const shapes = flatShapes(features, holes), cut = G.perimeter(outer) + design.inner.reduce((s, h) => s + G.perimeter(h.pts), 0) + shapeCut(shapes);
  const area = Math.abs(G.area(outer)) - design.inner.reduce((s, h) => s + Math.abs(G.area(h.pts)), 0) - shapes.reduce((s, x) => s + x.cut.reduce((q, P) => q + Math.abs(G.area(P)), 0), 0);
  return { holes, pairs, flanges, webs, gaps, reliefs, overlaps, features, shapes, duos, offsets, strokes: strokes.map(q => q.map(b => b.id)), setback: new Map(design.bends.map(b => [b.id, setback(b)])), area, cut, bbox: G.bbox(outer), minRect: G.minRect(outer), shape };
}
