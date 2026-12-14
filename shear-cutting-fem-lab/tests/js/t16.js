global.BS = require('../../src/solver.js'); const vm = require('vm'), fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js', 'utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js', 'utf8') + ';this.MODELS=MODELS;', ctx);
const m = ctx.DATA.M.find(x => x.id === 'dp980');
for (const se of [10, 50, 150]) {
  const R = BS.run({ mode: 'axi', t: 1.5, clr: 0.10, Rp: 5, punch: { kind: 'radius', r: 0.02 }, die: { kind: 'radius', r: 0.03 }, mat: ctx.MODELS.solverMat(m), frac: { model: 'CL', ef: m.TFS }, mu: 0.1, vReal: 100, nT: 16, steps: 3040, nFrames: 0, slipEvery: se });
  const b = R.bins, wp = b.WpF.map((W, i) => W / (b.hbW * b.rPW[i])), wd = b.WdF.map((W, i) => W / (b.hbW * b.rDW[i]));
  const sum = a => a.reduce((x, y) => x + y, 0) * b.hbW;
  console.log('slipEvery', se, 'hbW', b.hbW.toFixed(4), 'n', b.sW.length, 'int punch', sum(wp).toFixed(2), 'die', sum(wd).toFixed(2));
  const row = (a) => b.sW.map((s, i) => [s, a[i]]).filter(([s]) => s > -0.4 && s < 0.4).map(([s, v]) => v.toFixed(0)).join(' ');
  console.log('  s  ', b.sW.filter(s => s > -0.4 && s < 0.4).map(s => s.toFixed(2)).join(' '));
  console.log('  P  ', row(wp)); console.log('  D  ', row(wd));
}
