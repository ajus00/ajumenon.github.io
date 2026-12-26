// Proof of a strip layout. The planner decides where every punch goes; this file checks the result as if somebody
// else had drawn it. A layout that fails one test is refused, so no strip is shown that would not make the part.
import { G } from './geom2d.js';
import { difference, union } from './loops.js';
import { cutsOf, move, stripShape, bendsAt } from './stations.js';
import { fmtN as f } from './tooling.js';

const whole = x => Math.round(x).toLocaleString('en');
const EPS = 0.02, area = gs => gs.reduce((s, g) => s + g.reduce((q, r, i) => q + (i ? -1 : 1) * Math.abs(G.area(r)), 0), 0);
// a point inside an outline, whatever its shape
const inner = P => { const c = G.centroid(P); if (G.inside(c, P)) return c; for (const e of G.resample(P, Math.max(0.2, G.perimeter(P) / 60))) { const s = G.area(P) > 0 ? 1 : -1, q = [e.p[0] - e.t[1] * s * 0.05, e.p[1] + e.t[0] * s * 0.05]; if (G.inside(q, P)) return q; } return c; };
// one cut of the die, wherever the strip carries it
const covers = (cuts, p, x, y) => cuts.some(c => [-3, -2, -1, 0, 1, 2, 3].some(k => { const u = x - k * p; return u > c.b.x0 - 1e-6 && u < c.b.x1 + 1e-6 && y > c.b.y0 - 1e-6 && y < c.b.y1 + 1e-6 && G.inside([u, y], c.P); }));

export function proveStrip(D, part, holes) {
  const items = [], add = (id, name, ok, v, how) => items.push({ id, name, ok, v, how }), { p, W, N } = D, ops = D.ops.filter(o => o.polys.length || o.slugs);
  // 1. every number is a number
  const nums = [p, W, N, D.F.total, D.F.cut, D.F.form, ...ops.flatMap(o => [o.st, o.F])], bad = nums.filter(x => !Number.isFinite(x)).length + ops.filter(o => o.st < 0 || o.st >= N).length;
  add('numbers', 'Every station has a place and a force', !bad, bad ? `${bad} missing` : `${N} stations`, 'All station numbers and forces are finite.');
  const cuts = ops.flatMap(o => cutsOf(o).map(P => ({ o, P, b: G.bbox(P) })));

  // 2. and 3. the outline: just outside of it the metal is gone, just inside of it nothing was cut
  if (!D.cup) {
    let open = 0, hurt = 0, len = 0, where = null; const own = cuts.filter(c => c.o.kind !== 'blank');
    for (const q of D.parts) {
      const P = q.poly, st = Math.min(1, Math.max(0.25, G.perimeter(P) / 900)), s = G.area(P) > 0 ? 1 : -1, clear = cuts.filter(c => c.o.kind === 'blank' && c.o.part === q.i).length > 0, hs = q.holes.map(h => h.poly);
      for (const e of G.resample(P, st)) {
        const n = [e.t[1] * s, -e.t[0] * s], a = [e.p[0] + n[0] * EPS, e.p[1] + n[1] * EPS], i = [e.p[0] - n[0] * EPS, e.p[1] - n[1] * EPS]; len += st;
        if (!clear && a[1] > 0 && a[1] < W && !covers(own, p, a[0], a[1])) { open += st; where = where || a; }
        if (covers(own, p, i[0], i[1]) && !hs.some(h => G.inside(i, h) || G.distToPoly(i, h) < 3 * EPS)) hurt += st;
      }
    }
    add('free', 'The cuts go all the way round the part', open < 0.5, open < 0.5 ? `${f(len / D.parts.length, 0)} mm of outline` : `${f(open, 0)} mm of ${f(len, 0)} mm are still attached`, `A point ${EPS} mm outside the outline, at least one in every millimetre, lies in a cut or beyond the strip.`);
    add('clean', 'No cut runs into the part', hurt < 0.5, hurt < 0.5 ? 'none' : `${f(hurt, 0)} mm of the edge are cut into`, `A point ${EPS} mm inside the outline lies in no cut.`);
    // 4. what is left of one pitch is the part, its carrier and nothing else
    if (!D.flat) {
      const win = [[[0, 0], [p, 0], [p, W], [0, W]]], all = []; for (const c of cuts) for (let k = -3; k <= 3; k++) if (c.b.x1 + k * p > 0 && c.b.x0 + k * p < p) all.push([move(c.P, k * p)]);
      const left = area(difference([win], union(all))), net = D.parts.reduce((s, q) => s + Math.abs(G.area(q.poly)) - q.holes.filter(h => !D.second.some(x => x.hole === h.id)).reduce((a, h) => a + Math.abs(G.area(h.poly)), 0) - part.feats.reduce((a, x) => a + (x.pre ? Math.PI / 4 * Math.max(0, x.pre ** 2 - (x.kind === 'sink' ? x.d ** 2 : 0)) : 0), 0), 0), rail = D.carriers.reduce((s, [a, b]) => s + (b - a) * p, 0) - D.pilots.filter(q => !q.hole).reduce((s, q) => s + (D.carriers.length ? Math.PI * q.d * q.d / 4 : 0), 0), off = left - net - rail;
      add('metal', 'What is left is the part and its carrier', Math.abs(off) < Math.max(1, 0.002 * net), `${whole(left)} mm² left, ${whole(net + rail)} mm² expected`, 'The area of one pitch minus all cuts equals the part plus the carrier.');
    }
    // 5. the parts come loose
    const Z = stripShape(D), gone = D.parts.map(q => move(q.poly, N * p)), rest = area(Z.rest.filter(g => !gone.some(P => G.inside(inner(g[0]), P)))), n = D.flat ? D.parts.length : Z.parts.length;
    add('loose', 'The part comes loose in the last station', n === D.parts.length && rest < 1, n === D.parts.length ? (rest < 1 ? `${n} part${n > 1 ? 's' : ''} per stroke` : `${f(rest, 0)} mm² of loose scrap would stay in the die`) : `${n} of ${D.parts.length} parts come free`, 'After the last stroke the metal falls into the strip and the finished part, with no scrap left in between.');
  }
  // 5b. a blank that is drawn has to shrink: its edge is cut free but for two links, and every link hangs on a strap that can give way
  if (D.cup) {
    const { db, link, gs, bar, first } = D.cup, own = cuts.filter(c => c.o.st < first), r = db / 2, need = 1 - 2 * link / (Math.PI * db) - 0.03; let least = 1, stiff = 0;
    for (const q of D.parts) {
      let n = 0; for (let i = 0; i < 360; i++) { const g = i * Math.PI / 180, x = q.c[0] + (r + gs / 2) * Math.cos(g), y = q.c[1] + (r + gs / 2) * Math.sin(g); if (y < 0 || y > W || covers(own, p, x, y)) n++; } least = Math.min(least, n / 360);
      for (const s of [-1, 1]) { const y = q.c[1] + s * (r + gs + bar + gs / 2); if (y > 0 && y < W && !covers(own, p, q.c[0], y)) stiff++; }
    }
    add('shrink', 'The blank is free to shrink before the first draw', least >= need && !stiff, least < need ? `only ${f(least * 100, 0)} % of its edge is cut free` : stiff ? `${stiff} links have no slot beside them` : `${f(least * 100, 0)} % of its edge is cut free`, `The rest is its two links. Each link hangs on a strap with a slot behind it, so it can follow the edge of the blank.`);
  }
  // 6. every bend gets its angle
  if (!D.flat && !D.cup) {
    const A = bendsAt(D, N - 1), want = part.bends.filter(b => !b.lance), lack = D.parts.flatMap(q => want.filter(b => !A.some(i => i.part === q.i && i.bend === b.id && Math.abs(i.ang - b.ang) < 0.01)));
    add('bends', 'Every bend reaches its angle', !lack.length, lack.length ? `bend ${lack[0].id + 1} does not` : `${want.length} of ${want.length}`, 'The angle after the last hit of every bend equals the angle in the drawing.');
  }
  // 7. every hole and every formed feature is made exactly once
  const made = new Map(); for (const o of ops) { const k = o.kind === 'shape' ? o.feat : o.pre ? null : o.hole; if (k != null) made.set(`${o.part}|${k}`, (made.get(`${o.part}|${k}`) || 0) + 1); }
  const list = [...holes.map(h => h.id), ...(D.cup ? [] : part.feats.map(x => x.id))], miss = D.parts.flatMap((q, i) => list.filter(id => (made.get(`${i}|${id}`) || 0) !== 1 && !D.second.some(x => x.hole === id)));
  add('holes', 'Every hole and shape is made once', !miss.length, miss.length ? `${miss.length} missing` : `${list.length}${D.second.length ? `, ${D.second.length} of them outside the strip` : ''}`, 'Each one belongs to exactly one station, or is listed as made outside the strip.');
  return { ok: items.every(x => x.ok), items };
}
