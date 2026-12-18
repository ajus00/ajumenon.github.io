// 3D solver regression checks with assertions (CI): node tests/js/smoke3d.js  (about 1 min)
const assert = require('assert');
global.BS = require('../../src/solver.js');
const BS3 = require('../../src/solver3d.js');
const vm = require('vm'), fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js', 'utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js', 'utf8') + ';this.MODELS=MODELS;', ctx);
const m = ctx.DATA.M.find(x => x.id === 'dp980'), t = 1.5;
const run = (shape) => BS3.run({ t, clr: 0.10, shape, punch: { kind: 'radius', r: 0.02 }, die: { kind: 'radius', r: 0.03 }, mat: ctx.MODELS.solverMat(m),
  frac: { model: 'CL', ef: m.TFS }, mu: 0.1, vReal: 100, nT: 8, dsF: 2.0, msMax: 20000, steps: 2000, nFrames: 2 });
const t0 = Date.now();
// outline geometry
const O = BS3.outline({ kind: 'rect', a: 20, b: 10, r: 2 }, t);
assert.ok(Math.abs(O.perim - (2 * (20 + 10) - 8 * 2 + 2 * Math.PI * 2)) < 1e-9, 'perimeter');
const sd = { d: 0, nx: 0, nz: 0 }; BS3.sdRR(10.5, 0, 10, 5, 2, sd); assert.ok(Math.abs(sd.d - 0.5) < 1e-12 && sd.nx === 1, 'signed distance');
// 1. round punch: force coefficient in the 2D band, zones sum to t, quarter is uniform
const R = run({ kind: 'round', a: 10 });
const coef = R.Fmax / (m.UTS * Math.PI * 10 * t);
assert.ok(R.separated && coef > 0.7 && coef < 0.95, 'round force coefficient ' + coef);
const e = R.edgeCorner; assert.ok(e && Math.abs(e.rollover + e.burnish + e.fracture - 1) < 1e-6 && e.burnish > 0.1 && e.burnish < 0.45, 'round zones');
const fs3 = R.edges.map(x => x.f), spread = (Math.max(...fs3) - Math.min(...fs3)) / Math.max(...fs3);
assert.ok(spread < 0.1, 'round force per mm uniform around the hole: ' + spread);
assert.ok(R.numerics.keRatio < 0.08, 'quasi-static ' + R.numerics.keRatio);
// 2. rectangle: straight side near the plane-strain value, smaller rollover in the hole corner
const Q = run({ kind: 'rect', a: 20, b: 12, r: 1.5 });
assert.ok(Q.fStraight / (m.UTS * t) > 0.7 && Q.fStraight / (m.UTS * t) < 0.95, 'straight side force per mm');
assert.ok(Q.edgeCorner.rollover < Q.edgeStraight.rollover, 'hole-corner rollover below the straight side');
assert.ok(Math.abs(Q.Fmax / (m.UTS * Q.shape.perim * t) - Q.fStraight / (m.UTS * t)) < 0.1, 'whole-punch force consistent with force per mm');
console.log(`3D smoke tests passed in ${((Date.now() - t0) / 1000).toFixed(0)} s (round coefficient ${coef.toFixed(3)}, rect straight ${(Q.fStraight / (m.UTS * t)).toFixed(3)})`);
