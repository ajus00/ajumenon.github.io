// Writes the web app's results for every sample to python/tests/reference/*.json.
// The Python parity tests (python/tests/test_parity.py) compare the Python port with these.
//   node tests/js/export_reference.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyseText, appRates, evaluate, Mt } from './engine.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const outDir = path.join(root, 'python/tests/reference');
fs.mkdirSync(outDir, { recursive: true });

export const SAMPLE_MATERIAL = { 'tray': 'dc01', 'l-bracket': 'dc01', 'u-channel': 'al6061t6', 'z-bracket': 'dc01', 'flat-plate': 'dc01', 'drawn-cup': 'dc04' };
const VOLUME = 20000;

const layout = s => s && { kind: s.kind, deg: s.deg, p: s.p, W: s.W, util: s.util };
function summary(r, volume) {
  const v = r.verdict;
  const out = { ok: r.ok, verdict: { score: v.score, label: v.label, c: v.c, M: v.M, m: v.m },
    issues: r.issues.map(i => ({ code: i.code, sev: i.sev, title: i.title, fixes: (i.fixes || []).map(f => f.label), mod: i.fixes && i.fixes[0] && i.fixes[0].mod ? i.fixes[0].mod : null })) };
  if (!r.ok) return out;
  const S = r.S;
  Object.assign(out, {
    t: r.t, mat: r.mat.id,
    meas: { area: r.meas.area, cut: r.meas.cut, w: r.meas.minRect.w, h: r.meas.minRect.h, holes: r.meas.holes.length, pairs: r.meas.pairs.length },
    strips: { blank: layout(r.strips.blank.best), blankSingle: layout(r.strips.blank.single), blankDouble: layout(r.strips.blank.double), prog: layout(r.strips.prog.best) },
    S: { L: S.L, W: S.W, area: S.area, cut: S.cut, nHoles: S.nHoles, sizes: S.sizes, flat: S.flat, rollable: S.rollable, formed: S.formed, groups: S.groups.length },
    stations: r.frc.stations.map(s => ({ op: s.op, name: s.name, F: s.F, note: s.note })),
    frc: { totalKN: r.frc.totalKN, tonnes: r.frc.tonnes, press: r.frc.press, brake: r.frc.brake.map(b => ({ bend: b.bend, V: b.V, F: b.F })) },
    opts: r.opts.list.map(o => ({ id: o.id, name: o.name, ok: o.ok, why: o.why, tool: o.tool, mat: o.mat, cycle: o.cycle, setup: o.setup, util: o.util, note: o.note, unit: o.unit(volume) })),
    rec: { best: r.rec.best ? r.rec.best.o.id : null, unit: r.rec.best ? r.rec.best.unit : null, ranked: r.rec.ranked.map(x => x.o.id), cross: r.rec.cross },
    netMass: r.opts.netMass,
    draw: r.ctx.draw ? (({ D0, Dblank, d, h, H, punchR, dieR, flangeD, trimAllow, thin, beta, ldr, F, BHF, pBH, stages, holes }) => ({ D0, Dblank, d, h, H, punchR, dieR, flangeD, trimAllow, thin, beta, ldr, F, BHF, pBH, stages: stages.map(s => ({ from: s.from, to: s.to, beta: s.beta })), holes: holes.map(q => ({ loc: q.loc, d: q.d, rho: q.rho, phi: q.phi, z: q.z })) }))(r.ctx.draw) : null,
  });
  return out;
}

const files = fs.readdirSync(path.join(root, 'samples')).filter(f => f.endsWith('.step')).sort();
for (const f of files) {
  const id = f.replace(/\.step$/, '');
  const { an, base } = analyseText(fs.readFileSync(path.join(root, 'samples', f), 'utf8'));
  const set = { matId: SAMPLE_MATERIAL[id] || 'dc01', volume: VOLUME, kOverride: null, rates: appRates() };
  const analysis = { isSheet: an.isSheet, t: an.t, formedFraction: an.formedFraction, faces: an.faces.length,
    bends: (an.bends || []).map(b => ({ id: b.id, Ri: b.Ri, angle: b.angle, length: b.length, direction: b.direction, Kf: b.Kf, BA: b.BA })),
    drawnWalls: (an.drawnWalls || []).length, flatOuter: an.flat ? an.flat.outer.length : 0, flatInner: an.flat ? an.flat.inner.length : 0 };
  // apply-all-fixes loop, as the "Apply all fixes" button does (first fix of each finding, up to 4 passes)
  const passes = []; let mods = [];
  for (let pass = 0; pass < 4; pass++) {
    const r = evaluate(an, base, { ...set, mods });
    passes.push({ mods: mods.slice(), ...summary(r, VOLUME) });
    const add = r.issues.filter(i => i.fixes && i.fixes[0] && i.fixes[0].mod).map(i => i.fixes[0].mod);
    if (!add.length) break;
    mods = mods.concat(add);
  }
  fs.writeFileSync(path.join(outDir, id + '.json'), JSON.stringify({ sample: id, settings: { matId: set.matId, volume: VOLUME }, analysis, passes }, null, 1));
  console.log(`${id}: ${passes.map(p => p.verdict.score).join(' -> ')}  best ${passes[passes.length - 1].rec ? passes[passes.length - 1].rec.best : '-'}`);
}

// material physics at a grid of points
const mats = Mt.MATERIALS.map(m => {
  const fm = Mt.flowModel(m); const an = Mt.anisotropy(m);
  return { id: m.id, rbar: an.rbar, dr: an.dr, K: fm.K, e0: fm.e0, sigma: [0, 0.05, 0.2, 0.5].map(e => fm.sigma(e)), ldr: Mt.ldr(m),
    flc0: [0.5, 1, 2, 4].map(t => Mt.flc0(m, t)), flcAt: [-0.2, 0, 0.1, 0.3].map(e2 => Mt.flcCurve(m, 1.5).at(e2)),
    bend: [0.5, 1, 2, 3, 6].map(t => { const a = Mt.bendLimits(m, t, false), b = Mt.bendLimits(m, t, true); return [a.Rmin, b.Rmin]; }),
    spring: [[1, 1, 90], [2, 4, 90], [1.5, 10, 45]].map(([t, R, ang]) => { const s = Mt.springback(m, t, R, ang); return [s.dAng, s.over, s.Rf]; }),
    vdie: [[1, 1], [2, 3], [3, 10]].map(([t, R]) => { const v = Mt.pickVDie(m, t, R); return [v.V, v.Rair, v.vMin]; }),
    laser: [0.8, 1.5, 3, 6, 12, 30].map(t => Mt.laserSpeed(m.cutSpeed, t)),
    plan: (() => { const p = Mt.drawPlan(m, 1, 120, 50); return { beta: p.beta, F: p.F, BHF: p.BHF, stages: p.stages.map(s => [s.from, s.to, s.beta]) }; })() };
});
fs.writeFileSync(path.join(outDir, 'materials.json'), JSON.stringify(mats, null, 1));
console.log(`wrote ${files.length} samples and ${mats.length} materials to ${path.relative(root, outDir)}`);
