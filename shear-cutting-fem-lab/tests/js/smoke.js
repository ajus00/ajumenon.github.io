// Fast regression checks with assertions (CI): node tests/js/smoke.js
const assert = require('assert');
global.BS = require('../../src/solver.js');
const vm = require('vm'), fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js', 'utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js', 'utf8') + ';this.MODELS=MODELS;', ctx);
const M = (id) => ctx.DATA.M.find(m => m.id === id);
function run(punch, extra) {
  const m = M('dp980');
  return BS.run(Object.assign({ mode: 'axi', t: 1.5, clr: 0.10, Rp: 5, punch, die: { kind: 'radius', r: 0.03 }, mat: ctx.MODELS.solverMat(m),
    frac: { model: 'CL', ef: m.TFS }, mu: 0.1, thermal: 'coupled', vReal: 100, nT: 16, steps: 3000, nFrames: 0 }, extra || {}));
}
const t0 = Date.now();
// 1. force coefficient and zones for a radius punch
const R = run({ kind: 'radius', r: 0.02 });
const coef = R.Fmax / (2 * Math.PI * 5 * 1.5 * M('dp980').UTS);
assert.ok(R.ok && coef > 0.7 && coef < 1.05, 'force coefficient ' + coef);
const e = R.edgeStrip, sum = e.rollover + e.burnish + e.fracture;
assert.ok(Math.abs(sum - 1) < 0.02, 'zones sum ' + sum);
assert.ok(e.burnish > 0.1 && e.burnish < 0.45, 'burnish ' + e.burnish);
// 2. every edge type runs and stays in a sane force band
for (const sp of [{ kind: 'sharp' }, { kind: 'chamfer', cl: 0.15, ang: 45, rc: 0.02 }, { kind: 'double', cl: 0.08, ang: 20, cl2: 0.08, ang2: 60, rc: 0.02 },
  { kind: 'custom', pts: [[-0.1, 0, 0.02], [-0.03, 0.03, 0.03], [0, 0.1, 0.02]] }, { kind: 'radius', r: 0.05, land: 0.3, relief: 5, face: 3 }]) {
  const r = run(sp);
  const c = r.Fmax / (2 * Math.PI * 5 * 1.5 * M('dp980').UTS);
  assert.ok(r.ok && c > 0.6 && c < 1.1, sp.kind + ' coefficient ' + c);
}
// 3. tool stress of a chamfer stays physical (mesh covers the chamfer corners)
const RC = run({ kind: 'chamfer', cl: 0.212, ang: 45, rc: 0.02 });
const ts = BS.toolStress(RC, 'punch', 210000, 0.3);
assert.ok(ts.vmMax > 500 && ts.vmMax < 5000, 'chamfer tool stress ' + ts.vmMax);
// 4. edge rounding measure is exact for a radius edge
const er = BS.edgeRounding(BS.profileSamples({ kind: 'radius', r: 0.05 }, 1.5).pts, 1.5);
assert.ok(Math.abs(er.r - 0.05) < 0.002, 'edge rounding ' + er.r);
console.log(`smoke tests passed in ${((Date.now() - t0) / 1000).toFixed(1)} s (coefficient ${coef.toFixed(3)}, burnish ${(100 * e.burnish).toFixed(0)} %)`);
