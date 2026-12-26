// Writes what the web app reads from the plain parts, and its material physics, to python/tests/reference/*.json. The
// Python modules that explain the method step by step (step, mesh, recognition, materials) are compared with these.
//   node tests/js/export_reference.mjs
import fs from 'node:fs';
import path from 'node:path';
import { Mt, analyseText } from '../../tools/engine.mjs';
import { names, read, root } from './lib.mjs';

const out = path.join(root, 'python/tests/reference'), save = (name, data) => fs.writeFileSync(path.join(out, `${name}.json`), JSON.stringify(data, null, 1) + '\n'); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });

// parts with formed shapes (collars, embosses, half shears, louvres, lanced tabs), broken edges, closed corners and drawn pans
// are read by the app alone
const plain = an => !(an.features || []).length && !(an.broken && (an.broken.round || an.broken.chamfer)) && !(an.sharpBends || []).some(x => x.closed) && !(an.model && /^(pan|drawn)$/.test(an.model.kind)), parts = {}, left = [];
for (const dir of ['samples', 'tests/parts']) for (const n of names(dir)) {
  let an; try { an = analyseText(read(dir, `${n}.step`)).an; } catch { continue; } if (!plain(an)) { left.push(n); continue; } const F = an.flat;
  parts[`${dir}/${n}.step`] = { isSheet: !!an.isSheet, t: an.t ?? null, faces: an.faces.length, bends: (an.bends || []).map(({ id, Ri, angle, length, direction, Kf, BA }) => ({ id, Ri, angle, length, direction, Kf, BA })), drawnWalls: (an.drawnWalls || []).length, flat: F && an.isSheet ? { outer: F.outer.length, inner: F.inner.length, area: F.area ?? null, cut: F.cutLength ?? null } : null };
}
save('parts', parts);

// material physics at a grid of points
save('materials', Mt.MATERIALS.map(m => {
  const flow = Mt.flowModel(m), { rbar, dr } = Mt.anisotropy(m), plan = (t, D, d) => { const p = Mt.drawPlan(m, t, D, d); return { beta: p.beta, one: p.one, bn: p.bn, F: p.F, pBH: p.pBH, BHF: p.BHF, relT: p.relT, rimT: p.rimT, stages: p.stages.map(s => [s.from, s.to, s.beta, s.lim]) }; }, own = [{ t: 2, R: 2, angle: 90, vals: [1.8, 2.1, 1.9] }];
  return { ...m, rbar, dr, K: flow.K, e0: flow.e0, sigma: [0, 0.05, 0.2, 0.5].map(e => flow.sigma(e)), fast: flow.sigma(0.1, 30), ldr: Mt.ldr(m), flc0: [0.5, 1, 2, 4].map(t => Mt.flc0(m, t)), flcAt: [-0.2, 0, 0.1, 0.3].map(e => Mt.flcCurve(m, 1.5).at(e)),
    bend: [0.5, 1, 2, 3, 6].map(t => [Mt.bendLimits(m, t, false).Rmin, Mt.bendLimits(m, t, true).Rmin]), spring: [[1, 1, 90], [2, 4, 90], [1.5, 10, 45]].map(([t, R, a]) => { const s = Mt.springback(m, t, R, a); return [s.dAng, s.over, s.Rf]; }),
    band: [[1, 1, 90, null], [2, 4, 90, null], [1.5, 10, 45, null], [3, 3, 90, own]].map(q => { const s = Mt.springBand(m, ...q); return [s.lo, s.hi, s.mid, s.half, s.own, s.strike, s.free, s.held]; }), vdie: [[1, 1], [2, 3], [3, 10]].map(([t, R]) => { const v = Mt.pickVDie(m, t, R); return [v.V, v.Rair, v.vMin]; }),
    force: [Mt.bendForce(m, 2, 100, 16, 'v'), Mt.bendForce(m, 2, 100, 16, 'u'), Mt.bendForce(m, 2, 100, 16, 'wipe'), Mt.cutForce(m, 2, 100), Mt.minPunchDia(m, 2)], laser: [0.8, 1.5, 3, 6, 12, 30].map(t => Mt.laserSpeed(m.cutSpeed, t)), plans: [plan(1, 120, 50), plan(1, 80, 50), plan(0.5, 307, 100), plan(3, 300, 90)] };
}));
console.log(`${Object.keys(parts).length} parts and ${Mt.MATERIALS.length} materials written; read by the app alone: ${left.join(', ')}`);
