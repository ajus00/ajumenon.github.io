global.BS = require('../../src/solver.js');
const vm = require('vm'); const fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number }; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js','utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js','utf8') + ';this.MODELS=MODELS;', ctx);
const m = ctx.DATA.M.find(x=>x.id==='dp980');
function run(label, over) {
  const P = Object.assign({ mode:'axi', t:1.5, clr:0.10, Rp:5, mat: ctx.MODELS.solverMat(m), frac:{model:'CL', ef:m.TFS}, mu:0.1, thermal:'coupled', vReal:100, nT:16, steps:3000, nFrames:0 }, over);
  const t0 = Date.now(); const R = BS.run(P); const ts = BS.toolStress(R, 'punch', 210000, 0.3);
  const e = R.edgeStrip || {};
  console.log(label.padEnd(34), 'cpu', ((Date.now()-t0)/1000).toFixed(1), 'F/', (R.Fmax/(m.UTS*2*Math.PI*5*1.5)).toFixed(3), 'sep', (R.sepStroke/1.5).toFixed(3),
    'R/B/F/b', [e.rollover,e.burnish,e.fracture,e.burr].map(v=>v==null?'-':(100*v).toFixed(1)).join('/'), 'vm', Math.round(ts.vmMax), 's1', Math.round(ts.s1Max), 'ext', R.tools.punch.ext.toFixed(3), R.warnings.join(';'));
}
run('legacy radius 0.03', { rp:0.03, rd:0.03 });
run('spec radius 0.03', { punch:{kind:'radius', r:0.03}, die:{kind:'radius', r:0.03} });
run('legacy chamfer 0.15x0.15 (rc .02)', { pKind:'chamfer', ca:0.15, cb:0.15, rd:0.03 });
run('spec chamferR 0.2 45 rc0.03', { punch:{kind:'chamferR', cl:0.2, ang:45, rc:0.03}, die:{kind:'radius', r:0.03} });
run('double 20/60', { punch:{kind:'double', cl:0.1, ang:20, cl2:0.1, ang2:65, rc:0.01}, die:{kind:'radius', r:0.03} });
run('custom 3 pts', { punch:{kind:'custom', pts:[[-0.12,0,0.02],[-0.04,0.03,0.02],[0,0.12,0.02]]}, die:{kind:'radius', r:0.03} });
run('radius + relief + face', { punch:{kind:'radius', r:0.03, face:3, land:0.4, relief:2}, die:{kind:'radius', r:0.03, land:1.0, relief:1} });
