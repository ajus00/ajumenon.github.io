// Designs the strip and the die set of every sample in every layout that works, and checks the result:
// every solid is closed, no two openings of a plate touch, no check of the die fails, every decision has its
// reason, and the STEP files read back with the same solids.
//   node tests/js/tooling.mjs [sample,sample]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { analyseText, appRates, dieSet, evaluate, files, loadStep, planTooling } from './engine.mjs';
import { G } from '../../app/js/geom2d.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MATS = { 'u-channel': 'al6061t6', 'drawn-cup': 'dc04' };
const only = process.argv[2] ? process.argv[2].split(',') : null;

// the loops of a flat face as 2D polygons, seen along its main axis
const loopsOf = F => { const z = F.surf.ax.z.map(Math.abs), k = z[2] >= z[0] && z[2] >= z[1] ? [0, 1] : z[1] >= z[0] ? [0, 2] : [1, 2]; return F.loops.map(l => l.pts.map(p => [p[k[0]], p[k[1]]])); };
// openings that meet each other or the outline: such a solid is not valid
function touching(S) {
  const out = [];
  for (const c of S.comps) for (const F of c.solid.faces) {
    if (F.surf.type !== 'plane' || F.loops.length < 2) continue; const L = loopsOf(F), B = L.map(q => G.bbox(q));
    for (let i = 1; i < L.length; i++) {
      if (!G.inside(L[i][0], L[0]) || G.polyPolyDist(L[i], L[0]).d < 0.02) out.push(c.name);
      for (let j = 1; j < i; j++) { if (Math.max(B[i].x0 - B[j].x1, B[j].x0 - B[i].x1, B[i].y0 - B[j].y1, B[j].y0 - B[i].y1) > 0.05) continue; if (G.inside(L[i][0], L[j]) || G.inside(L[j][0], L[i]) || G.polyPolyDist(L[i], L[j]).d < 0.02) out.push(c.name); }
    }
  }
  return [...new Set(out)];
}

let dies = 0, failed = 0;
for (const f of fs.readdirSync(path.join(root, 'samples')).filter(f => f.endsWith('.step')).sort()) {
  const id = f.replace(/\.step$/, ''); if (only && !only.includes(id)) continue;
  const { an, base } = analyseText(fs.readFileSync(path.join(root, 'samples', f), 'utf8')), set = { matId: MATS[id] || 'dc01', volume: 20000, years: 5, rates: appRates(), mods: [] };
  const layouts = planTooling(evaluate(an, base, set), set).list.map(q => q.type);
  for (const layout of layouts) {
    const L = planTooling(evaluate(an, base, set), set, layout), S = dieSet(L), bad = []; dies++;
    const open = [...new Set(S.comps.filter(c => c.solid.check().open).map(c => c.name))], meet = touching(S), fail = S.checks.filter(c => c.st === 'bad');
    if (L.win.type !== layout) bad.push(`planned ${L.win.type}`); if (open.length) bad.push(`open solids: ${open.join(', ')}`); if (meet.length) bad.push(`openings touch: ${meet.join(', ')}`); if (fail.length) bad.push(`failed checks: ${fail.map(c => c.name).join(', ')}`);
    for (const q of [...L.reasons, ...S.reasons]) if (!q.q || !q.a || !q.how) bad.push(`no reason given: ${q.q}`);
    for (const r of [...Object.values(L.win.detail.rules), ...S.checks]) if (!r.how || !r.why) bad.push(`rule without formula or reason: ${r.name}`);
    if (layout === layouts[0]) for (const kind of ['strip', 'die']) {
      const step = files.toolFile(kind, id, L, S), comps = S.comps.filter(c => (kind === 'strip') === (c.grp === 'strip') || kind === 'die'), n = new Set(comps.map(c => c.solid)).size, got = loadStep(step.data).bodies.length;
      if (got !== n) bad.push(`${step.filename}: ${got} solids read back, ${n} written`);
    }
    failed += bad.length ? 1 : 0; console.log(`${id} ${layout}: ${L.win.detail.N} stations, ${S.comps.reduce((s, c) => s + c.at.length, 0)} parts, ${S.checks.filter(c => c.st === 'good').length} of ${S.checks.length} checks pass${bad.length ? `\n   FAIL: ${bad.join('; ')}` : ''}`);
  }
}
console.log(`${dies} dies, ${failed} with a fault`); process.exit(failed ? 1 : 0);
