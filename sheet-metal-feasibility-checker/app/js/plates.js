// A tool plate with everything cut into it: openings, stepped bores, pockets that may touch each other,
// islands inside pockets and holes in pocket floors. Collects the features, answers "is this spot free?"
// while the tool is laid out, and builds the exact solid at the end.
import { G } from './geom2d.js';
import { build, outside, opening, WORLD } from './brep.js';
import { circleLoop, reverseLoop, loopArea, loopPts, fitLoop, growPoly, shrink, union, intersection } from './loops.js';

const area = gs => gs.reduce((s, g) => s + g.reduce((q, r, i) => q + (i ? -1 : 1) * Math.abs(G.area(r)), 0), 0);
const cw = L => (loopArea(L) > 0 ? reverseLoop(L) : L), ccw = P => (G.area(P) < 0 ? P.slice().reverse() : P);
export const toLoop = P => fitLoop(ccw(P), 1e-3);
// neighbouring sections of one size are one section
const sameLoop = (a, b) => a.length === b.length && a.every((s, i) => Math.hypot(s.a[0] - b[i].a[0], s.a[1] - b[i].a[1]) < 1e-6 && Math.abs((s.r || 0) - (b[i].r || 0)) < 1e-6);
const merge = S => S.reduce((o, s) => { const l = o[o.length - 1]; if (l && Math.abs(l.z1 - s.z0) < 1e-6 && sameLoop(l.loop, s.loop)) l.z1 = s.z1; else o.push({ ...s }); return o; }, []);

export class Plate {
  // side: 1 when the pockets open at the top, -1 when they open at the bottom
  constructor(name, z0, z1, side = 1) { Object.assign(this, { name, z0, z1, side, pockets: [], bores: [], groups: null }); }
  bore(secs, tag = '') { const q = merge(secs.filter(s => s.z1 - s.z0 > 1e-6).map(s => ({ z0: Math.max(this.z0, s.z0), z1: Math.min(this.z1, s.z1), loop: cw(s.loop) })).filter(s => s.z1 - s.z0 > 1e-6)); if (!q.length) return; for (const s of q) s.pts = ccw(loopPts(s.loop, 0.15)); this.bores.push({ secs: q, tag, pts: q.reduce((a, b) => (Math.abs(G.area(a.pts)) > Math.abs(G.area(b.pts)) ? a : b)).pts }); }
  round(x, y, secs, tag) { this.bore(secs.map(([z0, z1, r]) => ({ z0, z1, loop: circleLoop(x, y, r) })), tag); }
  turned(x, y, prof, tag = '') { const r = Math.max(...prof.map(s => Math.max(s.a[0], s.b[0]))); this.bores.push({ x, y, prof, tag, secs: [], pts: loopPts(circleLoop(x, y, r), 0.1) }); }
  // openings of one kind with less than this much steel between them become one: grown until they meet, then made smaller again
  unite(tag, steel) {
    for (let again = true; again;) { again = false; const B = this.bores.filter(b => b.tag === tag && b.secs.length === 1), box = B.map(b => G.bbox(b.pts)); for (let i = 0; i < B.length && !again; i++) for (let j = 0; j < i && !again; j++) {
      const a = B[i], b = B[j], p = box[i], q = box[j]; if (Math.max(p.x0 - q.x1, q.x0 - p.x1, p.y0 - q.y1, q.y0 - p.y1) >= steel) continue; const d = G.inside(a.pts[0], b.pts) || G.inside(b.pts[0], a.pts) ? 0 : G.polyPolyDist(a.pts, b.pts).d; if (d >= steel) continue;
      const g = d / 2 + 0.3, u = union([a, b].map(x => [growPoly(x.pts, g)])); if (u.length !== 1) continue; const K = toLoop(u[0][0]); this.bores = this.bores.filter(x => x !== a && x !== b); this.bore([{ z0: Math.min(a.secs[0].z0, b.secs[0].z0), z1: Math.max(a.secs[0].z1, b.secs[0].z1), loop: shrink(K, g) || K }], tag); again = true;
    } }
  }
  pocket(poly, depth, tag = '') { this.pockets.push({ poly: ccw(poly), depth, tag }); this.groups = null; }
  // distance from a point to the nearest feature, 0 inside one
  gap(x, y) { let m = 1e9; const p = [x, y]; for (const P of [...this.bores.map(b => b.pts), ...this.pockets.map(q => q.poly)]) { const b = G.bbox(P), far = Math.max(b.x0 - x, x - b.x1, b.y0 - y, y - b.y1); if (far > m) continue; m = Math.min(m, G.inside(p, P) ? 0 : G.distToPoly(p, P)); } return m; }
  free(x, y, r) { return this.gap(x, y) >= r; }
  // pockets that touch become one, as deep as the deepest of them
  join() {
    if (this.groups) return this.groups; let gs = union(this.pockets.map(q => [q.poly])).map(rings => ({ rings })), on = (g, P) => area(intersection([g.rings], [[P]]));
    for (const g of gs) g.depth = Math.max(...this.pockets.filter(q => on(g, q.poly) > 1e-4).map(q => q.depth));
    // a bore that cuts the side of a pocket, or runs along it, opens the pocket a little beyond the bore,
    // so that two walls never lie in one plane
    const near = (g, P) => Math.min(...g.rings.map(r => G.polyPolyDist(r, P).d)), CLEAR = 0.4;
    for (let pass = 0; pass < 8; pass++) {
      let more = false; for (const b of this.bores) for (const g of gs) { const I = on(g, b.pts); if (I < 1e-3 || (I > Math.abs(G.area(b.pts)) - 1e-3 && near(g, b.pts) > CLEAR / 2)) continue; const u = union([g.rings, [growPoly(b.pts, CLEAR)]]); if (u.length === 1) { g.rings = u[0]; more = true; } }
      if (!more) break; const u = union(gs.map(g => g.rings)); if (u.length < gs.length) gs = u.map(rings => ({ rings, depth: Math.max(...gs.filter(g => area(intersection([rings], [g.rings])) > 1e-4).map(g => g.depth)) }));
    }
    for (const g of gs) { g.rings = g.rings.filter((r, i) => !i || Math.abs(G.area(r)) > 4); g.floor = this.side > 0 ? this.z1 - g.depth : this.z0 + g.depth; } return (this.groups = gs);
  }
  // floor (or ceiling) level of the pocket at a point, null outside the pockets
  floorAt(x, y) { const g = this.join().find(q => G.inside([x, y], q.rings[0]) && !q.rings.slice(1).some(r => G.inside([x, y], r))); return g ? g.floor : null; }
  solid(outline) {
    const { z0, z1, side } = this, W = [...outside([{ z0, z1, loop: outline }])], gs = this.join();
    for (const g of gs) g.rings.forEach((r, i) => { const L = fitLoop(r, 1e-3); if (!L) return; W.push({ loop: i ? L : cw(L), ...(side > 0 ? { z0: g.floor, z1, top: 'mat', bot: 'void' } : { z0, z1: g.floor, top: 'void', bot: 'mat' }) }); });
    for (const b of this.bores) {
      const g = gs.find(q => area(intersection([q.rings], [[b.pts]])) > 1e-3); let lo = z0, hi = z1; if (g) { if (side > 0) hi = g.floor; else lo = g.floor; }
      if (b.prof) { W.push({ prof: b.prof, x: b.x, y: b.y }); continue; }
      const S = b.secs.map(s => ({ ...s, z0: Math.max(lo, s.z0), z1: Math.min(hi, s.z1) })).filter(s => s.z1 - s.z0 > 1e-6); if (!S.length) continue;
      W.push(...opening(S, { bottom: Math.abs(S[0].z0 - lo) < 1e-6, top: Math.abs(S[S.length - 1].z1 - hi) < 1e-6 }));
    }
    return build(WORLD, W);
  }
}
