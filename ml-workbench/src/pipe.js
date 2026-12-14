/* ===== Pipelines on the user's data ===== */
const PT = {
  data: { name: 'Data', col: 'var(--c3)', ins: 0, about: 'Your dataset after the Data page setup (missing values, encoding, scaling), split into train, validation and test.' },
  poly: { name: 'Polynomial features', col: 'var(--c6)', ins: 1, about: 'Adds squares and pairwise products of the incoming features, then rescales them.' },
  pca: { name: 'PCA', col: 'var(--c6)', ins: 1, about: 'Compresses the features onto their main directions of variation.' },
  model: { name: 'Model', col: 'var(--c1)', ins: 1, about: '' },
  vote: { name: 'Average', col: 'var(--c7)', ins: 9, about: 'Averages the predictions (or class probabilities) of every connected model.' },
  stack: { name: 'Combine', col: 'var(--c7)', ins: 9, about: 'A second-level model takes the connected models’ predictions as inputs, optionally together with the original features (model in the loop). It is fitted on the validation rows, which the first-level models never saw.' },
  out: { name: 'Output', col: 'var(--c2)', ins: 1, about: 'Scores the incoming predictions on the validation and test rows.' }
};
const NW = 176, NH = 162, PY = 64;
const PP = { nodes: [], edges: [], sel: null, selEdge: null, tpl: null, running: false, stop: false, flow: new Set(), msg: '', ver: -1, reset() { this.nodes = []; this.edges = []; this.tpl = null; this.sel = null; pres = {}; } };
let pres = {}, pid = 0, imgC = new WeakMap();
function PN(type, x, y, p = {}, label = '') { const n = { id: 'n' + (++pid), type, x, y, label, p: { ...p } }; if (type === 'model') { n.p.m = n.p.m || 'gbm'; n.p.hp = { ...M.defaults(n.p.m), ...(p.hp || {}) }; n.p.learn = n.p.learn || 'labels'; n.p.T = n.p.T || 2; n.p.alpha = n.p.alpha ?? .5; } if (type === 'pca') n.p.nc = n.p.nc || 2; if (type === 'stack') { n.p.meta = n.p.meta || (ST.cfg.task === 'reg' ? 'linear' : 'logreg'); n.p.pass = !!n.p.pass; n.p.hp = { ...M.defaults(n.p.meta), ...(p.hp || {}) }; } PP.nodes.push(n); return n; }
function PE(a, b) { PP.edges.push({ from: a.id, to: b.id }); }
const linM = () => ST.cfg.task === 'reg' ? 'linear' : 'logreg';
const TPLS = {
  ensemble: { name: 'Ensemble average', about: 'Three different model families learn the same data; their predictions are averaged so individual errors partly cancel. Compare each model with the average in the results table.', build() { const d = PN('data', 0, 185), a = PN('model', 205, 0, { m: 'gbm' }, 'Gradient boosting'), b = PN('model', 205, 185, { m: 'forest' }, 'Random forest'), c = PN('model', 205, 370, { m: ST.cfg.task === 'reg' ? 'gp' : 'knn' }, ST.cfg.task === 'reg' ? 'Gaussian process' : 'k-NN'), v = PN('vote', 410, 185, {}, 'Average'), o = PN('out', 615, 185, {}, 'Ensemble'); [a, b, c].forEach(m => { PE(d, m); PE(m, v); }); PE(v, o); } },
  stack: { name: 'Stacking', about: 'First-level models make predictions; a second-level model learns how to weigh them, fitted on validation rows the first level never saw.', build() { const d = PN('data', 0, 185), a = PN('model', 205, 0, { m: linM() }, ST.cfg.task === 'reg' ? 'Linear' : 'Logistic'), b = PN('model', 205, 185, { m: 'forest' }, 'Random forest'), c = PN('model', 205, 370, { m: 'knn' }, 'k-NN'), v = PN('stack', 410, 185, {}, 'Stacker'), o = PN('out', 615, 185, {}, 'Stacked'); [a, b, c].forEach(m => { PE(d, m); PE(m, v); }); PE(v, o); } },
  distill: { name: 'Teacher → student', about: 'A large teacher trains first; a small neural network then learns from the teacher’s predictions mixed with the true values (weight α). An identical student trained on the data alone runs below for comparison.', build() { const d = PN('data', 0, 120), t = PN('model', 205, 20, { m: 'gbm', hp: { nEst: 400 } }, 'Teacher'), s = PN('model', 410, 20, { m: 'mlp', hp: { hidden: [8] }, learn: 'teacher', alpha: .5, T: 2 }, 'Student, distilled'), o1 = PN('out', 615, 20, {}, 'Distilled'), b = PN('model', 410, 230, { m: 'mlp', hp: { hidden: [8] } }, 'Student alone'), o2 = PN('out', 615, 230, {}, 'Baseline'); PE(d, t); PE(t, s); PE(s, o1); PE(d, b); PE(b, o2); } },
  chain: { name: 'Prediction as a feature', about: 'A simple first model (for example a physical or linear baseline) makes a prediction that is added to the inputs of a flexible second model, which learns what the first one misses. The lower branch is the flexible model alone.', build() { const d = PN('data', 0, 120), a = PN('model', 205, 20, { m: linM() }, 'Baseline model'), v = PN('stack', 410, 20, { meta: 'gbm', pass: true }, 'GBM on inputs + baseline'), o1 = PN('out', 615, 20, {}, 'Chained'), b = PN('model', 410, 230, { m: 'gbm' }, 'GBM alone'), o2 = PN('out', 615, 230, {}, 'GBM only'); PE(d, a); PE(a, v); PE(d, v); PE(v, o1); PE(d, b); PE(b, o2); } },
  pca: { name: 'PCA → model', about: 'The inputs are compressed to a few principal components before modelling, which can help with many correlated inputs.', build() { const d = PN('data', 0, 60), p = PN('pca', 205, 60, { nc: Math.min(3, Math.max(1, ST.cfg.features.length)) }), m = PN('model', 410, 60, { m: 'gbm' }, 'Model on components'), o = PN('out', 615, 60, {}, 'PCA + model'); PE(d, p); PE(p, m); PE(m, o); } },
  blank: { name: 'Blank', about: 'Select a block and add another to insert it after; drag from a right port to a left port to connect blocks.', build() { const d = PN('data', 0, 60), o = PN('out', 410, 60, {}, 'Output'); PE(d, o); } }
};
const pnode = id => PP.nodes.find(n => n.id === id);
const nodeTitle = n => n.label || (n.type === 'model' ? M.REG[n.p.m].name : PT[n.type].name);
function nodeKind(n) { if (n.type === 'data') return `${ST.cfg.features.length} input columns`; if (n.type === 'model') return M.REG[n.p.m].name + (n.p.learn === 'teacher' ? ' · student' : ''); if (n.type === 'stack') return `${M.REG[n.p.meta].name}${n.p.pass ? ' + features' : ''}`; if (n.type === 'pca') return `${n.p.nc} components`; return PT[n.type].name; }
function applyTpl(k) { PP.nodes = []; PP.edges = []; pres = {}; PP.tpl = k; PP.msg = ''; TPLS[k].build(); PP.sel = PP.nodes.find(n => n.type === 'out')?.id || null; PP.selEdge = null; renderPipe(); }
SHOW.pipe = () => {
  if (!$('#tpls').children.length) $('#tpls').innerHTML = Object.entries(TPLS).map(([k, t]) => `<button class="tpl" data-tpl="${k}">${t.name}</button>`).join('');
  if (!$('#palette .btn')) $('#palette').insertAdjacentHTML('beforeend', [['poly', 'Polynomial', 'var(--c6)'], ['pca', 'PCA', 'var(--c6)'], ...modelsFor(ST.cfg.task).map(m => ['model:' + m, M.REG[m].name, 'var(--c1)']), ['vote', 'Average', 'var(--c7)'], ['stack', 'Combine', 'var(--c7)'], ['out', 'Output', 'var(--c2)']].map(([a, l, c]) => `<button class="btn" data-add="${a}" style="--k:${c}">${esc(l)}</button>`).join(''));
  if (PP.task !== ST.cfg.task) { PP.task = ST.cfg.task; $('#palette').querySelectorAll('.btn').forEach(b => b.remove()); SHOW.pipe(); return; }
  if (!PP.nodes.length) applyTpl('ensemble'); else { if (PP.ver !== ST.cfgVer && Object.keys(pres).length) { pres = {}; PP.msg = 'The data setup changed. Run the pipeline again.'; } renderPipe(); }
};
function renderPipe() {
  $$('#tpls .tpl').forEach(b => b.setAttribute('aria-pressed', b.dataset.tpl === PP.tpl));
  $('#pTitle').textContent = PP.tpl ? TPLS[PP.tpl].name : 'Custom pipeline'; $('#pAbout').textContent = PP.tpl ? TPLS[PP.tpl].about : 'Your own pipeline. Blocks run in dependency order, each on the output of the block before it.';
  const w = $('#pworld'); w.querySelectorAll('.node').forEach(e => e.remove());
  PP.nodes.forEach(n => { const el = document.createElement('div'); el.className = 'node'; el.id = 'pn-' + n.id; el.style.left = n.x + 'px'; el.style.top = n.y + 'px'; el.style.setProperty('--nc', PT[n.type].col); el.innerHTML = `${PT[n.type].ins ? '<span class="port pi" title="Input"></span>' : ''}<header><i></i><span class="nt"></span></header><p class="nk"></p><canvas width="156" height="80"></canvas><footer><span class="ns"></span></footer><div class="pg"><i></i></div>${n.type !== 'out' ? '<span class="port po" title="Drag to another block to connect"></span>' : ''}`; w.appendChild(el); updCard(n); drawMiniP(n); });
  drawEdgesP(); fitWorldP(); renderInspP(); renderResP(); drawBigP(); setRunP();
  const sel = pnode(PP.sel); $('#addLab').textContent = sel && sel.type !== 'out' ? `Add after ${nodeTitle(sel)}` : 'Add a block';
}
const scoreTxt = (r, set) => { const ev = r && r[set]; if (!ev) return '–'; return ST.cfg.task === 'reg' ? `R² ${fmt(ev.m.r2, 3)}` : pct(ev.m.acc); };
function updCard(n) { const el = $('#pn-' + n.id); if (!el) return; const r = pres[n.id]; el.querySelector('.nt').textContent = nodeTitle(n); el.querySelector('.nk').textContent = nodeKind(n); el.classList.toggle('sel', PP.sel === n.id); el.classList.toggle('run', n._st === 'run'); el.classList.toggle('err', n._st === 'err'); const st = n._st === 'run' ? 'Running…' : n._st === 'err' ? n._err : !r ? 'Not run yet' : r.pred ? `Test ${scoreTxt(r, 'te')}` : n.type === 'data' ? `${r.Xtr.length} train · ${r.Xte.length} test` : (r.info || 'Done'); const ns = el.querySelector('.ns'); ns.textContent = st; ns.title = st; if (n._st !== 'run') el.querySelector('.pg i').style.width = r ? '100%' : '0'; }
function fitWorldP() { const fig = $('#pfig'), w = $('#pworld'); if (!PP.nodes.length) return; const xs = PP.nodes.map(n => n.x), ys = PP.nodes.map(n => n.y), bx0 = Math.min(...xs) - 24, by0 = Math.min(...ys) - 34, bw = Math.max(...xs) + NW + 24 - bx0, bh = Math.max(...ys) + NH + 20 - by0, FW = fig.clientWidth, FH = fig.clientHeight, sc = FW < 600 ? clamp(FH / bh, .72, 1) : clamp(Math.min(FW / bw, FH / bh), .5, 1); PP.sc = sc; PP.ox = Math.max(0, (FW - bw * sc) / 2) - bx0 * sc; PP.oy = Math.max(0, (FH - bh * sc) / 2) - by0 * sc; w.style.transform = `translate(${PP.ox}px,${PP.oy}px) scale(${sc})`; $('#pspace').style.width = Math.max(FW, bw * sc) + 'px'; $('#pspace').style.height = Math.max(FH - 4, bh * sc) + 'px'; }
const edgeD = (a, b) => { const x0 = a.x + NW, y0 = a.y + PY, x1 = b.x, y1 = b.y + PY, dx = Math.max(40, (x1 - x0) / 2); return `M${x0} ${y0}C${x0 + dx} ${y0} ${x1 - dx} ${y1} ${x1} ${y1}`; };
function drawEdgesP() { let h = ''; PP.edges.forEach((e, i) => { const a = pnode(e.from), b = pnode(e.to); if (!a || !b) return; const d = edgeD(a, b); h += `<path class="eh" data-e="${i}" d="${d}"/><path id="pe${i}" class="ed${PP.flow.has(i) ? ' on' : ''}${PP.selEdge === i ? ' sel' : ''}" d="${d}"/>`; if (b.type === 'model' && b.p.learn === 'teacher' && a.type !== 'data') { const mx = (a.x + NW + b.x) / 2, my = Math.abs(a.y - b.y) < 30 ? Math.min(a.y, b.y) - 10 : (a.y + b.y) / 2 + PY - 8; h += `<text x="${mx}" y="${my}" text-anchor="middle">teacher’s predictions</text>`; } }); $('#pedges').innerHTML = h + '<g id="pkts"></g><path id="ptemp" class="ed on" d=""/>'; }
function pipeFrame(t) { const g = $('#pkts'); if (!g) return; let h = ''; PP.flow.forEach(i => { const p = $('#pe' + i); if (!p) return; const L = p.getTotalLength(); for (let q = 0; q < 3; q++) { const pt = p.getPointAtLength(frac((RM ? 0 : t) / 1100 + q / 3) * L); h += `<circle cx="${pt.x.toFixed(1)}" cy="${pt.y.toFixed(1)}" r="5" class="pk"/>`; } }); g.innerHTML = h; }
function setRunP() { $('#pRun').innerHTML = PP.running ? `${ICON.pause} Stop` : `${ICON.play} Run pipeline`; $('#pStatus').textContent = PP.msg; }
function topoP() { const ind = {}, out = {}; PP.nodes.forEach(n => { ind[n.id] = 0; out[n.id] = []; }); PP.edges.forEach(e => { ind[e.to]++; out[e.from].push(e.to); }); const q = PP.nodes.filter(n => !ind[n.id]).map(n => n.id), o = []; while (q.length) { const id = q.shift(); o.push(id); out[id].forEach(t => { if (!--ind[t]) q.push(t); }); } return o.length === PP.nodes.length ? o : null; }
function tidyP() { const order = topoP(); if (!order) return; const dep = {}; order.forEach(id => { const ps = PP.edges.filter(e => e.to === id).map(e => dep[e.from]); dep[id] = ps.length ? Math.max(...ps) + 1 : 0; }); const mx = Math.max(0, ...Object.values(dep)); PP.nodes.forEach(n => { if (n.type === 'out' && PP.edges.some(e => e.to === n.id)) dep[n.id] = mx; }); const cols = []; order.forEach(id => (cols[dep[id]] = cols[dep[id]] || []).push(id)); const rows = Math.max(...cols.filter(Boolean).map(c => c.length)); cols.forEach((ids, d) => { if (!ids) return; const key = id => { const ps = PP.edges.filter(e => e.to === id).map(e => pnode(e.from).y); return ps.length ? U.mean(ps) : pnode(id).y; }; ids.sort((a, b) => key(a) - key(b)).forEach((id, i) => { const n = pnode(id); n.x = d * 205; n.y = (i - (ids.length - 1) / 2) * 185 + (rows - 1) / 2 * 185; }); }); }
/* execution */
async function trainAsync(type, hp, info, X, y, val, soft, bar) {
  const m = M.create(type, hp, info); m.setData(X, y, val, soft); let fin = false, tl = performance.now();
  while (!fin && !PP.stop) { fin = m.step(); if (performance.now() - tl > 14) { const [a, b] = m.progress(); if (bar) bar.style.width = clamp(a / b, 0, 1) * 100 + '%'; await tick(); tl = performance.now(); } }
  return m;
}
function evalStream(r) { const P = r.P, reg = r.task === 'reg', ev = (out, idx) => { if (!idx.length) return null; const y = idx.map(i => P.actual(i)); if (reg) { const p = out.map(z => P.tgt.dec(z)); return { y, pred: p, idx, m: U.regMetrics(y, p) }; } return { y, probs: out, idx, m: U.clsMetrics(y, out, P.tgt.k) }; }; r.tr = ev(r.ptr, P.sp.tr); r.va = ev(r.pva, P.sp.va); r.te = ev(r.pte, P.sp.te); return r; }
async function runPipeP() {
  if (PP.running) { PP.stop = true; return; }
  const order = topoP(); if (!order) { PP.msg = 'The pipeline has a loop. Remove a connection.'; setRunP(); return; }
  let P; try { P = A.prepare(ST.D, ST.cfg); } catch (e) { PP.msg = e.message; setRunP(); return; }
  PP.running = true; PP.stop = false; pres = {}; PP.ver = ST.cfgVer; PP.P = P; PP.nodes.forEach(n => { n._st = null; updCard(n); drawMiniP(n); }); renderResP();
  for (const id of order) {
    if (PP.stop) break; const n = pnode(id), inc = PP.edges.map((e, i) => [e, i]).filter(([e]) => e.to === id);
    PP.flow = new Set(inc.map(([, i]) => i)); drawEdgesP(); n._st = 'run'; updCard(n); PP.msg = `Running ${nodeTitle(n)}…`; setRunP(); await new Promise(r => setTimeout(r, inc.length ? 450 : 150));
    try { const ins = inc.map(([e]) => pres[e.from]); if (ins.some(r => !r)) throw new Error('An upstream block failed'); pres[id] = await execP(n, ins, P); n._st = 'done'; }
    catch (er) { pres[id] = null; n._st = 'err'; n._err = er.message; }
    PP.flow = new Set(); drawEdgesP(); updCard(n); drawMiniP(n); renderResP(); if (PP.sel === id) { drawBigP(); renderInspP(); }
  }
  PP.running = false; const outs = PP.nodes.filter(n => n.type === 'out' && pres[n.id]);
  PP.msg = PP.stop ? 'Stopped.' : outs.length ? 'Done. ' + outs.map(n => `${nodeTitle(n)}: test ${scoreTxt(pres[n.id], 'te')}`).join(' · ') : 'Done.'; setRunP(); drawBigP(); renderInspP();
}
async function execP(n, ins, P) {
  const need = () => { if (!ins.length) throw new Error('Needs an input'); return ins[0]; }, task = P.tgt.task, info = d => ({ d, task, k: P.tgt.k });
  if (n.type === 'data') return { P, task, enc: P.prep.encode, Xtr: P.tr.X, Xva: P.va.X, Xte: P.te.X, ytr: P.tr.y, yva: P.va.y, yte: P.te.y, names: P.prep.names.slice() };
  if (n.type === 'poly' || n.type === 'pca') {
    const s = need(); const base = s.Xtr; let f, names, info2;
    if (n.type === 'poly') { const d = base[0].length; if (d > 40) throw new Error('Too many features for polynomial expansion'); const raw = x => { const o = [...x]; for (let i = 0; i < d; i++) for (let j = i; j < d; j++) o.push(x[i] * x[j]); return o; }, Z = base.map(raw), m = Z[0].map((_, j) => U.mean(Z.map(z => z[j]))), sd = Z[0].map((_, j) => U.std(Z.map(z => z[j])) || 1); f = x => raw(x).map((v, j) => (v - m[j]) / sd[j]); names = null; info2 = `${Z[0].length} features out`; }
    else { const d = base[0].length, nc = Math.min(n.p.nc, d), mu = Array(d).fill(0); base.forEach(x => x.forEach((v, j) => mu[j] += v / base.length)); const C = Array.from({ length: d }, () => new Float64Array(d)); base.forEach(x => { for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) C[i][j] += (x[i] - mu[i]) * (x[j] - mu[j]) / base.length; }); let tot = 0; for (let i = 0; i < d; i++) tot += C[i][i]; const V = [], ev = [], r = U.rng(7); for (let c = 0; c < nc; c++) { let v = Array.from({ length: d }, () => r() - .5), lam = 0; for (let it = 0; it < 150; it++) { const w = C.map(row => row.reduce((a, b, j) => a + b * v[j], 0)); lam = Math.hypot(...w) || 1e-12; v = w.map(q => q / lam); } V.push(v); ev.push(lam); for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) C[i][j] -= lam * v[i] * v[j]; } f = x => V.map(v => v.reduce((a, b, j) => a + b * (x[j] - mu[j]), 0)); names = V.map((_, i) => 'PC' + (i + 1)); info2 = `Keeps ${pct(ev.reduce((a, b) => a + b, 0) / (tot || 1))} of the variance`; }
    return { ...s, enc: row => f(s.enc(row)), Xtr: s.Xtr.map(f), Xva: s.Xva.map(f), Xte: s.Xte.map(f), names: names || s.names, pred: null, ptr: null, info: info2 };
  }
  if (n.type === 'model') {
    const s = need(), hp = { ...n.p.hp }; let soft = null, y = s.ytr, note = 'Trained on the true values.';
    if (n.p.learn === 'teacher') { if (!s.ptr) throw new Error('No model upstream to learn from');
      if (n.p.m === 'mlp' || n.p.m === 'logreg') { if (task === 'cls') { soft = s.ptr.map(p => { const q = p.map(v => Math.pow(Math.max(v, 1e-9), 1 / n.p.T)), z = q.reduce((a, b) => a + b, 0); return q.map(v => v / z); }); hp.T = n.p.T; note = `Learns from the teacher’s probabilities softened at T = ${n.p.T}, mixed with the true labels at α = ${n.p.alpha}.`; } else { soft = s.ptr.slice(); note = `Learns from a mix of the teacher’s predictions and the true values (α = ${n.p.alpha} on the true values).`; } hp.alpha = n.p.alpha; }
      else { y = task === 'reg' ? s.ytr.map((v, i) => n.p.alpha * v + (1 - n.p.alpha) * s.ptr[i]) : s.ptr.map(U.argmax); note = task === 'reg' ? `Trained on α·true + (1−α)·teacher, α = ${n.p.alpha}.` : 'Learns the teacher’s predicted labels.'; } }
    const m = await trainAsync(n.p.m, hp, info(s.Xtr[0].length), s.Xtr, y, { X: s.Xva, y: s.yva }, soft, $(`#pn-${n.id} .pg i`));
    const pr = x => m.predict(x); return evalStream({ ...s, model: m, mtype: n.p.m, pred: row => m.predict(s.enc(row)), ptr: s.Xtr.map(pr), pva: s.Xva.map(pr), pte: s.Xte.map(pr), params: m.nParams, note });
  }
  if (n.type === 'vote' || n.type === 'stack') {
    if (!ins.length) throw new Error('Connect models into it'); const mods = ins.filter(i => i.pred), feats = ins.find(i => !i.pred); if (!mods.length) throw new Error('Connect at least one model');
    const avg = arrs => task === 'reg' ? U.mean(arrs) : arrs[0].map((_, c) => arrs.reduce((a, q) => a + q[c], 0) / arrs.length);
    if (n.type === 'vote') return evalStream({ ...mods[0], pred: row => avg(mods.map(i => i.pred(row))), ptr: mods[0].ptr.map((_, q) => avg(mods.map(i => i.ptr[q]))), pva: mods[0].pva.map((_, q) => avg(mods.map(i => i.pva[q]))), pte: mods[0].pte.map((_, q) => avg(mods.map(i => i.pte[q]))), params: mods.reduce((a, i) => a + (i.params || 0), 0), note: `Average of ${mods.length} models.` });
    const base = mods[0], src = feats || base, pf = o => task === 'reg' ? [o] : o, mk = (k, q) => [...mods.flatMap(i => pf(i[k][q])), ...(n.p.pass ? src['X' + k.slice(1)][q] : [])];
    const useVa = P.va.idx.length >= 10, fk = useVa ? 'pva' : 'ptr', Ffit = base[fk].map((_, q) => mk(fk, q)), yfit = useVa ? base.yva : base.ytr;
    const meta = await trainAsync(n.p.meta, { ...n.p.hp }, info(Ffit[0].length), Ffit, yfit, null, null, $(`#pn-${n.id} .pg i`));
    const pv = (k) => base[k].map((_, q) => meta.predict(mk(k, q)));
    return evalStream({ ...base, Xtr: base.Xtr, pred: row => meta.predict([...mods.flatMap(i => pf(i.pred(row))), ...(n.p.pass ? src.enc(row) : [])]), ptr: pv('ptr'), pva: pv('pva'), pte: pv('pte'), params: mods.reduce((a, i) => a + (i.params || 0), 0) + meta.nParams, note: `${M.REG[n.p.meta].name} fitted on ${useVa ? 'validation' : 'training (no validation rows)'} predictions${n.p.pass ? ' plus the original features' : ''}.${useVa ? ' Its validation score is optimistic because it was fitted there; judge it by the test score.' : ''}` });
  }
  if (n.type === 'out') { const s = need(); if (!s.pred) throw new Error('Connect a model to score it'); return { ...s }; }
}
/* drawing */
function drawMiniP(n) { const c = $(`#pn-${n.id} canvas`); if (!c) return; const { ctx, W, H } = fitCanvas(c); paintP(ctx, W, H, n, pres[n.id], false); }
function paintP(ctx, W, H, n, r, big) {
  ctx.clearRect(0, 0, W, H); if (!r) { ctx.fillStyle = PAL.ink3; ctx.font = `13px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(n._st === 'err' ? 'Error' : 'Not run yet', W / 2, H / 2 + 4); ctx.textAlign = 'left'; return; }
  const reg = r.task === 'reg', P = r.P;
  if (r.pred) {
    const ev = r.te || r.va || r.tr; if (!ev) return;
    if (reg) { const all = [...ev.y, ...ev.pred], lo = Math.min(...all), hi = Math.max(...all), pd = (hi - lo) * .05 || 1, m = big ? 40 : 6, X = v => m + (v - lo + pd) / (hi - lo + 2 * pd) * (W - m - 6), Y = v => H - (big ? 28 : 6) - (v - lo + pd) / (hi - lo + 2 * pd) * (H - (big ? 34 : 12));
      if (big) axes(ctx, W, H, { l: 40, r: 6, t: 6, b: 28 }, [lo - pd, hi + pd], [lo - pd, hi + pd], 'Actual (test)', '');
      ctx.strokeStyle = PAL.ink3; ctx.lineWidth = big ? 1.5 : 1; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(X(lo - pd), Y(lo - pd)); ctx.lineTo(X(hi + pd), Y(hi + pd)); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = alpha(PAL.cat[0], .7); ev.y.forEach((y, i) => { ctx.beginPath(); ctx.arc(X(y), Y(ev.pred[i]), big ? 3.2 : 1.8, 0, 7); ctx.fill(); }); }
    else { const cm = ev.m.cm, k = cm.length, cs = Math.min((W - 8) / k, (H - 8) / k), mx = Math.max(1, ...cm.flat()), ox = (W - cs * k) / 2, oy = (H - cs * k) / 2; cm.forEach((row, i) => row.forEach((v, j) => { const a = i === j ? .1 + v / mx * .8 : v ? .1 + v / mx * .6 : 0; ctx.fillStyle = a ? (i === j ? alpha(PAL.cat[0], a) : alpha(PAL.bad, a)) : PAL.well; rr(ctx, ox + j * cs + 1, oy + i * cs + 1, cs - 2, cs - 2, Math.min(6, cs / 6)); ctx.fill(); if (big && cs > 26) { ctx.fillStyle = a > .52 ? '#fff' : PAL.ink; ctx.font = `13px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(v, ox + j * cs + cs / 2, oy + i * cs + cs / 2 + 4); ctx.textAlign = 'left'; } })); }
    return;
  }
  const X0 = r.Xtr, ys = r.ytr; if (!X0 || !X0.length) return; const a = X0.map(x => x[0]), b = X0.map(x => x[1] ?? 0), alo = Math.min(...a), ahi = Math.max(...a), blo = Math.min(...b), bhi = Math.max(...b), yl = Math.min(...ys), yh = Math.max(...ys);
  X0.forEach((x, i) => { ctx.fillStyle = reg ? rgbs(seqRGB(.3 + .7 * (ys[i] - yl) / ((yh - yl) || 1)), .85) : ccol(ys[i]); ctx.beginPath(); ctx.arc(6 + (a[i] - alo) / ((ahi - alo) || 1) * (W - 12), H - 6 - (b[i] - blo) / ((bhi - blo) || 1) * (H - 12), big ? 3 : 1.6, 0, 7); ctx.fill(); });
}
function drawBigP() {
  const n = pnode(PP.sel) || PP.nodes.find(q => q.type === 'out'), c = $('#pBig'); if (!c) return; const { ctx, W, H } = fitCanvas(c);
  if (!n) { ctx.clearRect(0, 0, W, H); $('#pInfo').innerHTML = ''; $('#pUse').disabled = true; return; }
  const r = pres[n.id]; paintP(ctx, W, H, n, r, true); $('#pBigTitle').textContent = nodeTitle(n); $('#pUse').disabled = !(r && r.pred);
  const reg = ST.cfg.task === 'reg', t = (v, l, hi) => `<div class="t${hi ? ' hi' : ''}${String(v).length > 7 ? ' long' : ''}"><b>${v}</b><span>${l}</span></div>`;
  $('#pInfo').innerHTML = r && r.pred ? `<div class="tiles" style="margin-top:10px">${reg ? t(r.te ? fmt(r.te.m.r2, 3) : '–', 'R², test', 1) + t(r.te ? fmt(r.te.m.rmse, 4) : '–', 'RMSE, test') + t(r.va ? fmt(r.va.m.r2, 3) : '–', 'R², validation') : t(r.te ? pct(r.te.m.acc) : '–', 'Accuracy, test', 1) + t(r.te ? fmt(r.te.m.f1, 3) : '–', 'Macro F1, test') + t(r.va ? pct(r.va.m.acc) : '–', 'Accuracy, validation')}</div>${r.note ? `<p class="hint">${esc(r.note)}</p>` : ''}` : `<p class="hint">${n._st === 'err' ? esc(n._err) : r && r.info ? esc(r.info) : 'Run the pipeline to see this block’s output.'}</p>`;
}
function renderResP() {
  const all = PP.nodes.filter(n => pres[n.id] && pres[n.id].pred && n.type !== 'out'), reg = ST.cfg.task === 'reg'; if (!all.length) { $('#pRes').innerHTML = '<p class="hint">Results appear as each block finishes.</p>'; return; }
  const key = n => { const r = pres[n.id]; return r.te ? (reg ? r.te.m.r2 : r.te.m.acc) : -Infinity; }, best = Math.max(...all.map(key));
  $('#pResNote').textContent = reg ? 'R² and RMSE' : 'Accuracy';
  $('#pRes').innerHTML = `<table class="tb res"><thead><tr><th>Block</th><th>Validation</th><th>Test</th>${reg ? '<th>Test RMSE</th>' : ''}</tr></thead><tbody>${all.map(n => { const r = pres[n.id]; return `<tr class="${key(n) === best ? 'best' : ''}"><td>${esc(nodeTitle(n))}</td><td>${scoreTxt(r, 'va')}</td><td>${scoreTxt(r, 'te')}</td>${reg ? `<td>${r.te ? fmt(r.te.m.rmse, 4) : '–'}</td>` : ''}</tr>`; }).join('')}</tbody></table>`;
}
function renderInspP() {
  const el = $('#insp');
  if (PP.selEdge != null && PP.edges[PP.selEdge]) { const e = PP.edges[PP.selEdge]; el.innerHTML = `<h2>Connection</h2><p>${esc(nodeTitle(pnode(e.from)))} → ${esc(nodeTitle(pnode(e.to)))}</p><button class="btn" id="pDelEdge">Remove connection</button>`; return; }
  const n = pnode(PP.sel); if (!n) { el.innerHTML = `<h2>Selected block</h2><p class="hint">Click a block to edit it.</p>`; return; }
  let h = `<h2>${esc(PT[n.type].name)} block</h2><div class="row"><label for="pLabel">Name</label><input id="pLabel" type="text" value="${esc(n.label)}" style="grid-column:1/-1"></div>`;
  if (n.type === 'model') { const up = PP.edges.filter(e => e.to === n.id).some(e => ['model', 'vote', 'stack'].includes(pnode(e.from).type));
    h += `<div class="row"><label for="pModel">Model</label><select id="pModel">${modelsFor(ST.cfg.task).map(m => `<option value="${m}"${m === n.p.m ? ' selected' : ''}>${M.REG[m].name}</option>`).join('')}</select></div><div id="pHP">${hpHTML(n.p.m, n.p.hp, 'p', ST.cfg.task)}</div>`;
    if (up) h += `<div class="row"><label for="pLearn">Learn from</label><select id="pLearn"><option value="labels"${n.p.learn === 'labels' ? ' selected' : ''}>True values</option><option value="teacher"${n.p.learn === 'teacher' ? ' selected' : ''}>Upstream model (teacher)</option></select></div>${n.p.learn === 'teacher' ? `${ST.cfg.task === 'cls' ? `<div class="row"><label for="pT">Temperature T</label><output>${n.p.T}</output><input type="range" id="pT" min="1" max="8" step="0.5" value="${n.p.T}"></div>` : ''}<div class="row"><label for="pA">α, weight on true values</label><output>${n.p.alpha}</output><input type="range" id="pA" min="0" max="1" step="0.05" value="${n.p.alpha}"></div>` : ''}`; }
  else if (n.type === 'stack') h += `<div class="row"><label for="pMeta">Second-level model</label><select id="pMeta">${modelsFor(ST.cfg.task).map(m => `<option value="${m}"${m === n.p.meta ? ' selected' : ''}>${M.REG[m].name}</option>`).join('')}</select></div><label class="chk"><span>Also pass the original features</span><input type="checkbox" id="pPass"${n.p.pass ? ' checked' : ''}></label><p class="hint">${PT.stack.about}</p>`;
  else if (n.type === 'pca') h += `<div class="row"><label for="pNC">Components</label><output>${n.p.nc}</output><input type="range" id="pNC" min="1" max="${Math.max(2, ST.cfg.features.length * 2)}" value="${n.p.nc}"></div><p class="hint">${PT.pca.about}</p>`;
  else h += `<p class="hint">${PT[n.type].about}</p>`;
  if (n.type !== 'data') h += `<div style="margin-top:8px"><button class="btn warn sm" id="pDel">Remove block</button></div>`;
  el.innerHTML = h;
}
function staleP(n) { if (Object.keys(pres).length) { pres = {}; PP.nodes.forEach(q => { q._st = null; updCard(q); drawMiniP(q); }); PP.msg = 'Settings changed. Run the pipeline again.'; setRunP(); renderResP(); } updCard(n); drawBigP(); }
$('#insp').addEventListener('input', e => { const n = pnode(PP.sel), t = e.target; if (!n) return; if (t.id === 'pLabel') { n.label = t.value; updCard(n); $('#pBigTitle').textContent = nodeTitle(n); return; } if (t.type === 'range' && t.previousElementSibling) t.previousElementSibling.textContent = t.value; if (t.id === 'pT') { n.p.T = +t.value; staleP(n); } else if (t.id === 'pA') { n.p.alpha = +t.value; staleP(n); } else if (t.id === 'pNC') { n.p.nc = +t.value; staleP(n); } });
$('#insp').addEventListener('change', e => { const n = pnode(PP.sel), t = e.target; if (!n) return; if (t.id === 'pModel') { n.p.m = t.value; n.p.hp = M.defaults(t.value); staleP(n); renderInspP(); return; } if (t.id === 'pMeta') { n.p.meta = t.value; n.p.hp = M.defaults(t.value); staleP(n); return; } if (t.id === 'pPass') { n.p.pass = t.checked; staleP(n); return; } if (t.id === 'pLearn') { n.p.learn = t.value; drawEdgesP(); staleP(n); renderInspP(); return; } if (t.dataset.hp) onHP(e, n.p.hp, n.p.m, () => staleP(n)); });
$('#insp').addEventListener('click', e => { const t = e.target.closest('button'); if (!t) return; const n = pnode(PP.sel); if (t.id === 'pDelEdge') { PP.edges.splice(PP.selEdge, 1); PP.selEdge = null; PP.tpl = null; renderPipe(); return; } if (!n) return; if (t.classList.contains('mini')) onHP(e, n.p.hp, n.p.m, () => { $('#pHP').innerHTML = hpHTML(n.p.m, n.p.hp, 'p', ST.cfg.task); staleP(n); }); if (t.id === 'pDel') { PP.nodes = PP.nodes.filter(q => q !== n); PP.edges = PP.edges.filter(q => q.from !== n.id && q.to !== n.id); delete pres[n.id]; PP.sel = null; PP.tpl = null; renderPipe(); } });
$('#tpls').addEventListener('click', e => { const b = e.target.closest('[data-tpl]'); if (!b || PP.running) return; applyTpl(b.dataset.tpl); runPipeP(); });
$('#palette').addEventListener('click', e => {
  const b = e.target.closest('[data-add]'); if (!b || PP.running) return; const [ty, m] = b.dataset.add.split(':'), xs = PP.nodes.map(n => n.x), ys = PP.nodes.map(n => n.y), sel = pnode(PP.sel);
  const n = PN(ty, (xs.length ? Math.max(...xs) : 0) + 205, ys.length ? Math.min(...ys) : 0, ty === 'model' ? { m } : {});
  if (sel && sel.type !== 'out') { const outs = PP.edges.filter(q => q.from === sel.id), chain = n.type !== 'out' && outs.length && outs.every(q => pnode(q.to).type === 'out'); if (chain) { PP.edges = PP.edges.filter(q => q.from !== sel.id); outs.forEach(q => PP.edges.push({ from: n.id, to: q.to })); } PP.edges.push({ from: sel.id, to: n.id }); tidyP(); }
  pres = {}; PP.nodes.forEach(q => q._st = null); PP.msg = ''; PP.sel = n.id; PP.selEdge = null; PP.tpl = null; renderPipe();
});
$('#pRun').addEventListener('click', () => runPipeP());
$('#pTidy').addEventListener('click', () => { tidyP(); renderPipe(); });
$('#pUse').addEventListener('click', () => {
  const n = pnode(PP.sel) || PP.nodes.find(q => q.type === 'out'), r = n && pres[n.id]; if (!r || !r.pred) return; const P = r.P;
  const F = { name: nodeTitle(n), task: P.tgt.task, k: P.tgt.k, P, pipe: true, type: 'pipeline', cfgVer: PP.ver, predictRow: row => { const o = r.pred(row); return P.tgt.task === 'reg' ? P.tgt.dec(o) : o; }, interval: null };
  adoptModel(F); toast(`${F.name} is now the active model`); go('results');
});
let dragP = null;
$('#pfig').addEventListener('pointerdown', e => {
  const port = e.target.closest('.port.po'), nodeEl = e.target.closest('.node'), eh = e.target.closest('.eh');
  if (port && nodeEl) { dragP = { kind: 'wire', from: nodeEl.id.slice(3) }; e.preventDefault(); return; }
  if (nodeEl) { const n = pnode(nodeEl.id.slice(3)); PP.sel = n.id; PP.selEdge = null; PP.nodes.forEach(updCard); renderInspP(); drawBigP(); drawEdgesP(); $('#addLab').textContent = n.type !== 'out' ? `Add after ${nodeTitle(n)}` : 'Add a block'; if (e.target.closest('header')) { dragP = { kind: 'move', n, sx: e.clientX, sy: e.clientY, nx: n.x, ny: n.y, moved: false }; e.preventDefault(); } return; }
  if (eh) { PP.selEdge = +eh.dataset.e; PP.sel = null; PP.nodes.forEach(updCard); drawEdgesP(); renderInspP(); return; }
  PP.sel = null; PP.selEdge = null; PP.nodes.forEach(updCard); drawEdgesP(); renderInspP(); drawBigP(); $('#addLab').textContent = 'Add a block';
});
window.addEventListener('pointermove', e => { if (!dragP) return; if (dragP.kind === 'move') { dragP.n.x = dragP.nx + (e.clientX - dragP.sx) / PP.sc; dragP.n.y = dragP.ny + (e.clientY - dragP.sy) / PP.sc; const el = $('#pn-' + dragP.n.id); el.style.left = dragP.n.x + 'px'; el.style.top = dragP.n.y + 'px'; dragP.moved = true; drawEdgesP(); } else { const b = $('#pworld').getBoundingClientRect(), a = pnode(dragP.from), x = (e.clientX - b.left) / PP.sc, y = (e.clientY - b.top) / PP.sc, x0 = a.x + NW, y0 = a.y + PY; $('#ptemp').setAttribute('d', `M${x0} ${y0}C${x0 + 60} ${y0} ${x - 60} ${y} ${x} ${y}`); } });
window.addEventListener('pointerup', e => { if (!dragP) return; const d = dragP; dragP = null; if (d.kind === 'move') { if (d.moved) fitWorldP(); return; } $('#ptemp')?.setAttribute('d', ''); const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('.node'); if (!el) return; const to = el.id.slice(3), b = pnode(to); if (to === d.from || !PT[b.type].ins || PP.edges.some(q => q.from === d.from && q.to === to)) return; if (PT[b.type].ins === 1) PP.edges = PP.edges.filter(q => q.to !== to); PP.edges.push({ from: d.from, to }); if (!topoP()) { PP.edges.pop(); PP.msg = 'That connection would create a loop.'; setRunP(); return; } if (b.x <= pnode(d.from).x) tidyP(); PP.tpl = null; pres = {}; PP.nodes.forEach(q => q._st = null); renderPipe(); });
window.addEventListener('keydown', e => { if (ST.page !== 'pipe' || /INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) return; if (e.key === 'Delete' || e.key === 'Backspace') { if (PP.selEdge != null) { PP.edges.splice(PP.selEdge, 1); PP.selEdge = null; renderPipe(); } else { const n = pnode(PP.sel); if (n && n.type !== 'data') { PP.nodes = PP.nodes.filter(q => q !== n); PP.edges = PP.edges.filter(q => q.from !== n.id && q.to !== n.id); PP.sel = null; renderPipe(); } } } });
new ResizeObserver(() => { if (ST.page === 'pipe') { fitWorldP(); drawBigP(); } }).observe($('#pfig'));
