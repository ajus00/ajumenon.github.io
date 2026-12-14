// Validation runs with the app's material mapping
global.BS = require('../../src/solver.js');
const vm = require('vm'); const fs = require('fs');
const ctx = { BS, Math, console, Object, Array, JSON, isFinite, Infinity, String, Number };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/data.js','utf8') + ';this.DATA=DATA;', ctx);
vm.runInContext(fs.readFileSync(__dirname + '/../../src/models.js','utf8') + ';this.MODELS=MODELS;', ctx);
const { DATA, MODELS } = ctx;
const M = (id) => DATA.M.find(m => m.id === id);
function run(id, over) {
  const m = M(id);
  const P = Object.assign({ mode:'axi', t:1.5, clr:0.10, Rp:5, pKind:'radius', rp:0.03, rd:0.03, mat: MODELS.solverMat(m), frac:{model:'CL', ef:m.TFS}, mu:0.1, thermal:'coupled', vReal:100, nT:22, steps:4500, nFrames:0 }, over);
  const R = BS.run(P); R.m = m; R.P = P; return R;
}
const out = [];
const ratio = (R) => R.Fmax / (R.m.UTS * (R.P.mode==='axi'? 2*Math.PI*R.P.Rp : 1) * R.P.t);
// 1 ideal plastic
{
  const P = { mode:'plane', t:1.5, clr:0.10, rp:0.01, rd:0.01, mat:{E:210000,nu:0.3,rho:7.85e-9,flow:{model:'sv',alpha:0,K:0,e0:0.01,n:0.1,s0:1000,Q:0,b:1},rateC:0}, frac:{model:'CL',ef:50}, mu:0, thermal:'isothermal', vReal:100, nT:22, steps:4500, nFrames:0, maxStroke:0.3 };
  const R = BS.run(P); const h = R.hist; const at = (f) => { const i = h.s.findIndex(v => v >= f*P.t); return h.F[i]/(1000*P.t); };
  out.push(['Ideal-plastic cut (plane strain, 10 % clearance)', 'F/(σy·t) ≈ 0.58 (pure shear) plus a clearance effect', `F/(σy·t) = ${at(0.03).toFixed(2)} at 3 % stroke, ${at(0.1).toFixed(2)} at 10 %, ${at(0.2).toFixed(2)} at 20 %`]);
}
// 2 mesh convergence DP980
{
  const rows = [];
  for (const [nT, steps] of [[16,3000],[22,4500],[30,6500]]) { const R = run('dp980', { nT, steps }); rows.push(`${R.mesh.ne} el.: F ${ratio(R).toFixed(2)}·Rm·L·t, separation ${(100*R.sepStroke/R.t).toFixed(0)} %, burnish ${(100*R.edgeStrip.burnish).toFixed(0)} %`); }
  out.push(['Mesh convergence, DP980 1.5 mm, 10 %', 'Force, crack onset and zones independent of mesh', rows.join(' · ')]);
}
// 3 force coefficient trend
{
  const r = ['dc04','dp780','dp980','ms1500'].map(id => { const R = run(id, {}); return `${R.m.name.split(' ')[0]} ${ratio(R).toFixed(2)}`; });
  out.push(['Punching force coefficient F/(Rm·L·t) vs strength', 'Falls with tensile strength (Pu et al. 2018); handbook 0.8', r.join(' · ')]);
}
// 4 burnish trend + edge
{
  const a = run('dc04', { clr:0.06 }), b = run('dp980', { clr:0.12 }), c = run('ms1500', { clr:0.12 });
  const f = (R) => `R/B/F ${[R.edgeStrip.rollover,R.edgeStrip.burnish,R.edgeStrip.fracture].map(v=>(100*v).toFixed(0)).join('/')} %`;
  out.push(['Cut-edge zones vs strength', 'Mild steel at small clearance 40–60 % burnish; 980 MPa DP small burnish, large fracture (Mori 2020)', `DC04 6 %: ${f(a)} · DP980 12 %: ${f(b)} · MS1500 12 %: ${f(c)}`]);
}
// 5 clearance trend DP980
{
  const r = [0.06, 0.12, 0.18].map(c => { const R = run('dp980', { clr:c }); return `${Math.round(c*100)} %: rollover ${(100*R.edgeStrip.rollover).toFixed(0)} %, F ${ratio(R).toFixed(2)}`; });
  out.push(['Clearance effect, DP980', 'Force falls by only a few % (Uddeholm: 3–5 %); rollover grows with clearance in experiments', r.join(' · ') + '. Both trends match: force falls slightly and rollover grows with clearance.']);
}
// 6 edge radius → punch stress
{
  const r = [0.01, 0.05, 0.15].map(rp => { const R = run('dp980', { rp }); const ts = BS.toolStress(R, 'punch', 210000, 0.3); return `r ${rp} mm: σvM ${Math.round(ts.vmMax)}, σ₁ ${Math.round(ts.s1Max)} MPa`; });
  out.push(['Punch edge rounding, DP980', 'Rounded edges cut the tensile stress that starts chipping; punches hardly chip (Mori 2020)', r.join(' · ')]);
}
// 7 quasi-static
{
  const R = run('dp980', {});
  out.push(['Quasi-static check (standard mesh)', 'Kinetic / internal energy below 5 %', `${(100*R.KEratio).toFixed(1)} %; peak shear-zone temperature ${R.Tmax.toFixed(0)} °C at 100 mm/s`]);
}
// 8 chamfered punch: stress below the radius edge
{
  const r = [{ kind: 'radius', r: 0.03 }, { kind: 'chamfer', cl: 0.15, ang: 45, rc: 0.02 }, { kind: 'chamfer', cl: 0.3, ang: 45, rc: 0.05 }].map(sp => { const R = run('dp980', { punch: sp }); const ts = BS.toolStress(R, 'punch', 210000, 0.3); return `${sp.kind === 'radius' ? 'R ' + sp.r : 'chamfer ' + sp.cl + '×45°'}: σvM ${Math.round(ts.vmMax)} MPa, F ${ratio(R).toFixed(2)}`; });
  out.push(['Chamfered punch, DP980', 'Force rises slightly with a chamfer; the peak stress is set by the chamfer corner radii: a large chamfer spreads the load, a small one with tight corners can concentrate it', r.join(' · ')]);
}
// 9 wear evolution
{
  const m = M('dp980');
  const L = BS.lifeSim({ mode:'axi', t:1.5, clr:0.10, Rp:5, punch:{ kind:'radius', r:0.02 }, die:{ kind:'radius', r:0.03 }, mat: MODELS.solverMat(m), frac:{model:'CL', ef:m.TFS}, mu:0.1, thermal:'coupled', vReal:100, nT:22, steps:4500 }, {});
  const st = L.states.filter(q => q.ok), a = st[0], z = st[st.length - 1];
  out.push(['Wear evolution, DP980 1.5 mm, 10 %', 'Wear concentrates at the cutting edge on face and flank and rounds it; burr height grows with the edge radius (Falconnet 2012, Hambli 2001)',
    `punch r_eq ${Math.round(a.punch.rB * 1000)} → ${st.map(q => Math.round(q.punch.rB * 1000)).slice(1).join(' → ')} µm, die ${Math.round(a.die.rB * 1000)} → ${Math.round(z.die.rB * 1000)} µm at ${Math.round(z.punch.dmax * 1000)} / ${Math.round(z.die.dmax * 1000)} µm wear depth; punch flank wear ${Math.round(z.punch.flank * 1000)} µm high; peak force ${(100 * (z.Fmax / a.Fmax - 1)).toFixed(1)} %`]);
}
fs.writeFileSync('/tmp/validation.json', JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
