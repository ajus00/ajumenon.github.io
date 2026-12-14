// wear evolution: worn shapes, burr / rollover / force trend
global.BS = require('../../src/solver.js'); const vm = require('vm'), fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js', 'utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js', 'utf8') + ';this.MODELS=MODELS;', ctx);
const mat = process.argv[2] || 'dp980', t = +(process.argv[3] || 1.5), nT = +(process.argv[4] || 16);
const pspec = JSON.parse(process.argv[5] || '{"kind":"radius","r":0.02}'), dspec = JSON.parse(process.argv[6] || '{"kind":"radius","r":0.03}');
const m = ctx.DATA.M.find(x => x.id === mat);
const P = { mode: 'axi', t, clr: 0.10, Rp: 5, punch: pspec, die: dspec, mat: ctx.MODELS.solverMat(m), frac: { model: 'CL', ef: m.TFS }, mu: 0.1, vReal: 100, nT, steps: nT * 190 };
const t0 = Date.now();
const L = BS.lifeSim(P, { dMax: +(process.argv[7] || 0) || undefined }, () => {});
const f = v => (100 * v).toFixed(1);
for (const st of L.states) {
  if (!st.ok) { console.log('state', st.k, 'FAILED', st.err); continue; }
  const e = st.edgeStrip, g = st.edgeSlug;
  console.log(`k${st.k} dLead ${(st.dLead*1000).toFixed(0)}um | P dmax ${(st.punch.dmax*1000).toFixed(0)} face ${(st.punch.face*1000).toFixed(0)} flank ${(st.punch.flank*1000).toFixed(0)} rec ${(st.punch.rec*1000).toFixed(0)} rEq ${st.punch.rEq&&(st.punch.rEq*1000).toFixed(0)} | D dmax ${(st.die.dmax*1000).toFixed(0)} face ${(st.die.face*1000).toFixed(0)} flank ${(st.die.flank*1000).toFixed(0)} rEq ${st.die.rEq&&(st.die.rEq*1000).toFixed(0)} | wmaxP ${st.wmaxP.toFixed(1)} wmaxD ${st.wmaxD.toFixed(1)} strip ${Math.max(...st.wStrip).toFixed(1)} | F ${(st.Fmax/1000).toFixed(1)}kN | hole R ${f(e.rollover)} B ${f(e.burnish)} burr ${(e.burr*t*1000).toFixed(0)}um | slug R ${f(g.rollover)} B ${f(g.burnish)} burr ${(g.burr*t*1000).toFixed(0)}um | cpu ${st.cpu.toFixed(1)}`);
}
console.log('total', ((Date.now() - t0) / 1000).toFixed(1), 's');
fs.writeFileSync(process.env.OUT || '/tmp/life.json', JSON.stringify(L));
