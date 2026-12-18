// 3D solver checks against the 2D solver (writes /tmp/validation3d.json): node tests/js/validate3d.js [fast|std]
// 1. round punch: the 3D quarter model must reproduce the axisymmetric 2D result
// 2. rectangular punch: the straight side must reproduce the plane-strain 2D force per mm
// 3. corner radius study: force per mm and hole-edge zones in the corner against the straight side
global.BS = require('../../src/solver.js');
const BS3 = require('../../src/solver3d.js');
const vm = require('vm'), fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js', 'utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js', 'utf8') + ';this.MODELS=MODELS;', ctx);
const q = process.argv[2] || 'std';
const Q3 = { fast: { nT: 8, dsF: 2.0, msMax: 20000 }, std: { nT: 10, dsF: 1.6, msMax: 15000 } }[q];
const m = ctx.DATA.M.find(x => x.id === 'dp980'), t = 1.5;
const base = { t, clr: 0.10, punch: { kind: 'radius', r: 0.02 }, die: { kind: 'radius', r: 0.03 }, mat: ctx.MODELS.solverMat(m), frac: { model: 'CL', ef: m.TFS }, mu: 0.1, thermal: 'coupled', vReal: 100, nFrames: 0 };
const out = [];
const t0 = Date.now();
const r2a = BS.run(Object.assign({}, base, { mode: 'axi', Rp: 5, nT: 22, steps: 4500 }));
const r3a = BS3.run(Object.assign({}, base, { shape: { kind: 'round', a: 10 }, steps: 2000 }, Q3));
const L = Math.PI * 10;
out.push({ case: 'Round Ø10 mm', quantity: 'Force coefficient F/(Rm·L·t)', d2: r2a.Fmax / (m.UTS * L * t), d3: r3a.Fmax / (m.UTS * L * t) });
out.push({ case: 'Round Ø10 mm', quantity: 'Rollover / t', d2: r2a.edgeStrip.rollover, d3: r3a.edgeCorner.rollover });
out.push({ case: 'Round Ø10 mm', quantity: 'Burnish / t', d2: r2a.edgeStrip.burnish, d3: r3a.edgeCorner.burnish });
out.push({ case: 'Round Ø10 mm', quantity: 'Separation stroke / t', d2: r2a.sepStroke / t, d3: r3a.sepStroke / t });
const r2p = BS.run(Object.assign({}, base, { mode: 'plane', nT: 22, steps: 4500 }));
for (const r of [0.75, 1.5, 3]) {
  const R = BS3.run(Object.assign({}, base, { shape: { kind: 'rect', a: 20, b: 12, r }, steps: 2000 }, Q3));
  const tag = `Rectangle 20 × 12 mm, R ${r} mm`;
  if (r === 1.5) {
    out.push({ case: tag, quantity: 'Straight side: force per mm / (Rm·t)', d2: r2p.Fmax / (m.UTS * t), d3: R.fStraight / (m.UTS * t) });
    out.push({ case: tag, quantity: 'Straight side: rollover / t', d2: r2p.edgeStrip.rollover, d3: R.edgeStraight.rollover });
    out.push({ case: tag, quantity: 'Straight side: burnish / t', d2: r2p.edgeStrip.burnish, d3: R.edgeStraight.burnish });
  }
  out.push({ case: tag, quantity: 'Corner / straight: force per mm', d2: null, d3: R.fCorner / R.fStraight });
  out.push({ case: tag, quantity: 'Corner / straight: rollover', d2: null, d3: R.edgeCorner.rollover / Math.max(1e-6, R.edgeStraight.rollover) });
  out.push({ case: tag, quantity: 'Corner / straight: burnish', d2: null, d3: R.edgeCorner.burnish / Math.max(1e-6, R.edgeStraight.burnish) });
  out.push({ case: tag, quantity: 'Run time (s), tetrahedra', d2: null, d3: R.numerics.cpu, note: R.mesh.ne });
}
fs.writeFileSync('/tmp/validation3d.json', JSON.stringify({ quality: q, material: m.name, t, clr: 0.1, rows: out }, null, 1));
for (const r of out) console.log(r.case.padEnd(28), r.quantity.padEnd(42), r.d2 == null ? '      –' : r.d2.toFixed(3).padStart(7), r.d3.toFixed(3).padStart(8), r.note || '');
console.log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
