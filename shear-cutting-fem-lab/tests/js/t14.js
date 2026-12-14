// burr / rollover sensitivity to worn (rounded) punch and die edges
global.BS = require('../../src/solver.js'); const vm = require('vm'), fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js', 'utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js', 'utf8') + ';this.MODELS=MODELS;', ctx);
const mat = process.argv[2] || 'dp980', t = +(process.argv[3] || 1.5), nT = +(process.argv[4] || 16);
const m = ctx.DATA.M.find(x => x.id === mat);
const cases = JSON.parse(process.argv[5] || '[[0.02,0.03],[0.06,0.03],[0.12,0.03],[0.2,0.03],[0.02,0.1],[0.02,0.2]]');
for (const [rp, rd] of cases) {
  const R = BS.run({ mode: 'axi', t, clr: 0.10, Rp: 5, punch: { kind: 'radius', r: rp }, die: { kind: 'radius', r: rd }, mat: ctx.MODELS.solverMat(m), frac: { model: 'CL', ef: m.TFS }, mu: 0.1, vReal: 100, nT, steps: nT * 190, nFrames: 0 });
  const e = R.edgeStrip, g = R.edgeSlug, f = v => (100 * v).toFixed(1);
  console.log(`rp ${rp} rd ${rd} F/ ${(R.Fmax / (2 * Math.PI * 5 * t * m.UTS)).toFixed(3)} | hole R/B/F ${f(e.rollover)}/${f(e.burnish)}/${f(e.fracture)} burr ${f(e.burr)} (${(e.burr*t*1000).toFixed(0)} um) | slug R/B/F ${f(g.rollover)}/${f(g.burnish)}/${f(g.fracture)} burr ${f(g.burr)} (${(g.burr*t*1000).toFixed(0)} um) cpu ${R.numerics.cpu.toFixed(1)}`);
}
