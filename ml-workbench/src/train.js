/* ===== Train page: loop, live evaluation, charts ===== */
let TR = null, ANIM = null;
function startTraining(type) {
  let P; try { P = A.prepare(ST.D, ST.cfg); } catch (e) { toast(e.message); return; }
  const hp = JSON.parse(JSON.stringify(ST.hp[type])), info = { d: P.prep.d, task: P.tgt.task, k: P.tgt.k };
  let model; try { model = M.create(type, hp, info); model.setData(P.tr.X, P.tr.y, P.va); } catch (e) { toast(e.message); return; }
  TR = { type, hp, P, model, hist: [], playing: true, done: false, frame: 0, t0: performance.now(), cfgVer: ST.cfgVer, err: '' };
  ANIM = null; const set = P.va.idx.length ? 'va' : 'tr'; TR.samp = { set, idx: P[set].idx }; ST.sel = 0;
  $('#sSel').innerHTML = TR.samp.idx.slice(0, 600).map((i, q) => `<option value="${q}">Row ${i + 1} · ${set === 'va' ? 'validation' : 'train'}</option>`).join('');
  $('#trTitle').textContent = M.REG[type].name; $('#trDone').hidden = true; $('#trErr').hidden = true;
  $('#animBtn').hidden = !(model instanceof M.MLP); $('#stageTitle').textContent = STAGE_TITLE[type] || 'Inside the model';
  $('#stageKey').innerHTML = STAGE_KEY[type] || ''; KN = null;
  liveEval(); refreshNav(); go('train'); updTransport();
}
const STAGE_TITLE = { mlp: 'Inside the network', logreg: 'Inside the logistic model', linear: 'Coefficients and contributions', poly: 'Coefficients and contributions', tree: 'The tree as it grows', forest: 'The forest for one row', gbm: 'Boosting for one row', knn: 'Nearest neighbours of one row', gp: 'Gaussian process slice', nb: 'Class distributions' };
const STAGE_KEY = {
  mlp: `<span><i style="background:var(--pos)"></i>Positive weight</span><span><i style="background:var(--neg)"></i>Negative weight</span><span><i class="dot" style="background:var(--sig)"></i>Signal for the row</span><span><i class="dot" style="background:var(--grad)"></i>Gradient</span>`,
  linear: `<span><i style="background:var(--pos)"></i>Raises the prediction</span><span><i style="background:var(--neg)"></i>Lowers it</span><span><i style="background:var(--ink);height:1.5px"></i>95% interval</span>`,
  tree: `<span><i style="background:var(--sig)"></i>Path of the row</span><span><i class="dot" style="background:var(--c1)"></i>Leaf value or class</span>`,
  forest: `<span><i class="dot" style="background:var(--ink-3)"></i>One tree’s prediction</span><span><i style="background:var(--c1)"></i>Forest average</span><span><i style="background:repeating-linear-gradient(90deg,var(--ink) 0 4px,transparent 4px 7px)"></i>Actual value</span>`,
  gbm: `<span><i style="background:var(--c1)"></i>Prediction after each round</span><span><i style="background:repeating-linear-gradient(90deg,var(--ink) 0 4px,transparent 4px 7px)"></i>Actual value</span>`,
  knn: `<span><i class="dot" style="background:var(--sig)"></i>The row</span><span><i class="dot" style="background:var(--c1)"></i>Neighbours that vote</span>`,
  gp: `<span><i style="background:var(--c1)"></i>Mean prediction</span><span><i style="background:color-mix(in srgb,var(--c1) 35%,transparent);height:10px"></i>95% band</span>`,
  nb: `<span><i style="background:var(--sig)"></i>The row</span>`
};
STAGE_KEY.logreg = STAGE_KEY.mlp; STAGE_KEY.poly = STAGE_KEY.linear;
function updTransport() {
  if (!TR) return; $('#trPlay').innerHTML = (TR.playing ? ICON.pause + 'Pause' : ICON.play + (TR.done ? 'Done' : 'Train')); $('#trPlay').disabled = TR.done;
  $('#trStep').innerHTML = ICON.step + 'Step'; $('#trStep').disabled = TR.done; $('#trRestart').innerHTML = ICON.reset + 'Restart';
  const [a, b] = TR.model.progress(), unit = { mlp: 'Epoch', logreg: 'Epoch', tree: 'Depth', forest: 'Trees', gbm: 'Round' }[TR.type];
  $('#trFill').style.width = clamp(a / b, 0, 1) * 100 + '%';
  $('#trProg').textContent = unit ? `${unit} ${a} of ${b}${TR.model.stopped ? ' · stopped early' : ''} · ${((performance.now() - TR.t0) / 1000).toFixed(1)} s` : (TR.done ? 'Fitted' : 'Fits in one step');
}
$('#trPlay').addEventListener('click', () => { if (!TR || TR.done) return; TR.playing = !TR.playing; updTransport(); });
$('#trStep').addEventListener('click', () => { if (!TR || TR.done) return; TR.playing = false; doStep(); liveEval(); updTransport(); });
$('#trRestart').addEventListener('click', () => { if (TR) startTraining(TR.type); });
$('#toResults').addEventListener('click', () => go('results'));
function lossNow() {
  const m = TR.model, P = TR.P, reg = P.tgt.task === 'reg', L = set => { if (!set.X.length) return NaN; let s = 0; for (let i = 0; i < set.X.length; i++) { const p = m.predict(set.X[i]); s += reg ? (p - set.y[i]) ** 2 : -Math.log(Math.max(1e-12, p[set.y[i]])); } return s / set.X.length; };
  if (!TR.subTr) { TR.subTr = subsample(P.tr, 300); TR.subVa = subsample(P.va, 300); }
  const e = m.epoch || 0, h = TR.hist; if (h.length && h[h.length - 1].s === e) h.pop(); h.push({ s: e, trL: L(TR.subTr), vaL: L(TR.subVa) });
}
function doStep() {
  try { const fin = TR.model.step(); if (TR.P.tr.X.length <= 5000 && !fin) lossNow(); if (fin) finish(); }
  catch (e) { TR.playing = false; TR.err = e.message; $('#trErr').textContent = 'Training stopped: ' + e.message; $('#trErr').hidden = false; updTransport(); }
}
function finish() {
  TR.done = true; TR.playing = false; liveEval();
  const F = A.wrap(TR.model, TR.P, TR.type, TR.hp); F.cfgVer = TR.cfgVer; adoptModel(F);
  const m = TR.model, e = ST.res.te ? ST.res.te.m : null;
  const how = m.stopped ? `Early stopping ended training at ${TR.type === 'gbm' ? 'round' : 'epoch'} ${m.epoch} (best validation loss).` : TR.type === 'linear' || TR.type === 'poly' ? 'Solved in closed form.' : TR.type === 'gp' ? `Kernel length scale ${fmt(m.l, 3)}, noise ${fmt(m.sn, 3)}${m.capped ? ' (fitted on a random 1,500 rows)' : ''}.` : 'Training finished.';
  $('#trDoneText').innerHTML = `${how} ${e ? (F.task === 'reg' ? `Test R² <b>${fmt(e.r2, 3)}</b>, RMSE <b>${fmt(e.rmse, 3)}</b>.` : `Test accuracy <b>${pct(e.acc)}</b>.`) : ''}`;
  $('#trDone').hidden = false; updTransport(); refreshNav();
}
function adoptModel(F) {
  const P = F.P; ST.active = F; ST.res = { tr: A.evaluate(F, P, P.sp.tr), va: A.evaluate(F, P, P.sp.va), te: A.evaluate(F, P, P.sp.te), imp: null, impProg: 0 };
  WI.row = null; RS.set = P.sp.te.length ? 'te' : 'tr'; refreshNav();
  const res = ST.res, idx = P.sp.te.length >= 20 ? P.sp.te : [...P.sp.te, ...P.sp.va, ...(P.sp.te.length + P.sp.va.length < 20 ? P.sp.tr : [])];
  A.importance(F, P, idx, p => { res.impProg = p; if (ST.page === 'results' && ST.res === res) renderImp(); }).then(r => { res.imp = r; if (ST.page === 'results' && ST.res === res) renderImp(); });
  if (ST.page === 'results') SHOW.results();
}
function subsample(set, max) { if (set.X.length <= max) return set; const st = set.X.length / max, idx = [], X = [], y = []; for (let q = 0; q < max; q++) { const i = Math.floor(q * st); idx.push(set.idx[i]); X.push(set.X[i]); y.push(set.y[i]); } return { idx, X, y }; }
function liveEval() {
  if (!TR) return; const m = TR.model, P = TR.P, reg = P.tgt.task === 'reg';
  const ev = set => { if (!set.X.length) return null; const out = set.X.map(x => m.predict(x)); if (reg) { const yz = set.y; let s = 0; out.forEach((p, i) => s += (p - yz[i]) ** 2); const yo = set.idx.map(i => P.actual(i)), po = out.map(z => P.tgt.dec(z)); return { loss: s / out.length, m: U.regMetrics(yo, po), y: yo, p: po, idx: set.idx }; } const mm = U.clsMetrics(set.y, out, P.tgt.k); return { loss: mm.logloss, m: mm, y: set.y, p: out, idx: set.idx }; };
  try {
    const tr = ev(subsample(P.tr, 700)), va = P.va.X.length ? ev(subsample(P.va, 700)) : null;
    if (!TR.hist.length || TR.P.tr.X.length > 5000 || TR.done) lossNow();
    TR.live = { tr, va, fit: va || tr };
  } catch (er) { }
  drawLoss(); drawFit(); renderLiveTiles();
}
function renderLiveTiles() {
  const L = TR && TR.live; if (!L) return; const reg = TR.P.tgt.task === 'reg', f = L.fit, nm = L.va ? 'validation' : 'train';
  const t = (v, l, hi) => `<div class="t${hi ? ' hi' : ''}${String(v).length > 7 ? ' long' : ''}"><b>${v}</b><span>${l}</span></div>`;
  $('#liveTiles').innerHTML = reg ? t(fmt(f.m.r2, 3), 'R², ' + nm, 1) + t(fmt(f.m.rmse, 3), 'RMSE, ' + nm) + t(fmt(L.tr.m.r2, 3), 'R², train') + t(TR.model.nParams.toLocaleString(), TR.type === 'knn' || TR.type === 'gp' ? 'Stored values' : TR.type === 'tree' || TR.type === 'forest' || TR.type === 'gbm' ? 'Tree nodes' : 'Parameters')
    : t(pct(f.m.acc), 'Accuracy, ' + nm, 1) + t(fmt(f.m.f1, 3), 'Macro F1, ' + nm) + t(pct(L.tr.m.acc), 'Accuracy, train') + t(TR.model.nParams.toLocaleString(), TR.type === 'knn' ? 'Stored values' : TR.type === 'tree' || TR.type === 'forest' || TR.type === 'gbm' ? 'Tree nodes' : 'Parameters');
}
function drawLoss() {
  const c = $('#lossC'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); if (!TR) return; const h = TR.hist, reg = TR.P.tgt.task === 'reg';
  $('#lossTitle').textContent = 'Loss';
  $('#lossKey').innerHTML = `<span><i style="background:var(--tr)"></i>Train</span>${TR.P.va.X.length ? '<span><i style="background:repeating-linear-gradient(90deg,var(--va) 0 5px,transparent 5px 8px)"></i>Validation</span>' : ''}<span>${reg ? 'Mean squared error, standardised' : 'Log loss'}</span>`;
  if (h.length < 2) { ctx.fillStyle = PAL.ink3; ctx.font = `14px ${FONT}`; const one = ['linear', 'poly', 'knn', 'gp', 'nb'].includes(TR.type); ctx.fillText(one ? 'This model fits in a single step, so there is no curve.' : 'The curve appears as training runs.', 8, H / 2); if (one && h.length) { ctx.fillText(`Train ${fmt(h[0].trL, 3)}${Number.isFinite(h[0].vaL) ? ' · validation ' + fmt(h[0].vaL, 3) : ''}`, 8, H / 2 + 22); } return; }
  const all = h.flatMap(p => [p.trL, p.vaL]).filter(v => Number.isFinite(v) && v > 0); if (!all.length) return;
  let lo = Math.min(...all), hi = Math.max(...all); const log = hi / lo > 15, tf = v => log ? Math.log10(v) : v; const ylo = log ? tf(lo) : 0, yhi = tf(hi) * (log ? 1 : 1.05) + (log ? .05 : 0);
  const m = { l: 46, r: 10, t: 10, b: 22 }, X = i => m.l + (h[i].s - h[0].s) / ((h[h.length - 1].s - h[0].s) || 1) * (W - m.l - m.r), Y = v => H - m.b - (tf(v) - ylo) / ((yhi - ylo) || 1) * (H - m.t - m.b);
  ctx.strokeStyle = PAL.grid; ctx.lineWidth = 1; ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right';
  const ticks = log ? niceTicks(ylo, yhi, 3).map(v => 10 ** v) : niceTicks(0, yhi, 4); m.l = Math.max(46, 14 + Math.max(0, ...ticks.map(v => ctx.measureText(fmt(v, 2)).width))); ticks.forEach(v => { const y = Y(v); if (y < m.t - 2 || y > H - m.b + 2) return; ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(W - m.r, y); ctx.stroke(); ctx.fillText(fmt(v, 2), m.l - 5, y + 4); });
  ctx.textAlign = 'left'; ctx.fillText(String(h[0].s), m.l, H - 5); ctx.textAlign = 'right'; ctx.fillText(String(h[h.length - 1].s), W - m.r, H - 5); ctx.textAlign = 'left';
  const line = (k, col, dash) => { ctx.setLineDash(dash || []); ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); let st = false; h.forEach((p, i) => { if (!Number.isFinite(p[k]) || p[k] <= 0 && log) return; st ? ctx.lineTo(X(i), Y(p[k])) : ctx.moveTo(X(i), Y(p[k])); st = true; }); ctx.stroke(); ctx.setLineDash([]); };
  line('vaL', PAL.cat[1], [6, 4]); line('trL', PAL.cat[0]); ctx.lineCap = 'butt';
  if (TR.model.stopped || (TR.done && TR.hp.early)) { const vals = h.map(p => p.vaL), bi = vals.indexOf(Math.min(...vals.filter(Number.isFinite))); if (bi >= 0) { ctx.strokeStyle = PAL.ink3; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(X(bi), m.t); ctx.lineTo(X(bi), H - m.b); ctx.stroke(); ctx.setLineDash([]); ctx.fillStyle = PAL.ink2; ctx.fillText('best', clamp(X(bi) + 6, m.l, W - 40), m.t + 12); } }
}
let fitPts = [];
function drawFit() {
  const L = TR && TR.live; if (!L) return; const reg = TR.P.tgt.task === 'reg', f = L.fit, nm = L.va ? 'Validation' : 'Train';
  $('#fitBox').hidden = !reg; $('#fitCM').innerHTML = reg ? '' : cmTable(f.m.cm, TR.P.tgt.classes);
  $('#fitTitle').textContent = reg ? `${nm} fit` : `${nm} confusion matrix`; $('#fitNote').textContent = reg ? 'On the dashed line is a perfect prediction' : '';
  if (!reg) return;
  const c = $('#fitC'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H);
  const all = [...f.y, ...f.p].filter(Number.isFinite); if (!all.length) return; let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .05 || 1; lo -= pad; hi += pad;
  const { X, Y } = axes(ctx, W, H, { l: 48, r: 10, t: 20, b: 26 }, [lo, hi], [lo, hi], 'Actual', 'Predicted');
  ctx.strokeStyle = PAL.ink3; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(X(lo), Y(lo)); ctx.lineTo(X(hi), Y(hi)); ctx.stroke(); ctx.setLineDash([]);
  fitPts = []; ctx.fillStyle = alpha(PAL.cat[0], .7);
  const selRow = TR.samp.idx[ST.sel];
  f.y.forEach((y, i) => { const x = X(y), yy = Y(f.p[i]); fitPts.push([x, yy, f.idx[i]]); ctx.beginPath(); ctx.arc(x, yy, 3.5, 0, 7); ctx.fill(); });
  const q = f.idx.indexOf(selRow); if (q >= 0) { ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(f.y[q]), Y(f.p[q]), 8, 0, 7); ctx.stroke(); }
}
$('#fitC').addEventListener('click', e => { const b = e.target.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = null, bd = 144; fitPts.forEach(p => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = p; } }); if (best) { const q = TR.samp.idx.indexOf(best[2]); if (q >= 0) { ST.sel = q; syncSamp(); } } });
function cmTable(cm, names) {
  const k = cm.length, mx = Math.max(1, ...cm.flat()), tot = cm.map(r => r.reduce((a, b) => a + b, 0));
  const cell = (v, i, j) => { const p = Math.round((i === j ? .1 + v / mx * .8 : v ? .1 + v / mx * .6 : 0) * 100); return `<td class="${i === j ? 'diag' : ''}" style="background:${p ? `color-mix(in srgb,var(${i === j ? '--c1' : '--bad'}) ${p}%,transparent)` : 'transparent'}${p > 52 ? ';color:#fff' : ''}" title="${v} of ${tot[i]} rows">${v}</td>`; };
  return `<div class="tablewrap"><table class="tb cmt"><thead><tr><th class="cmh">Actual ↓<br>Predicted →</th>${names.map((c, j) => `<th><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${cvar(j)};margin-right:6px"></i>${esc(c)}</th>`).join('')}</tr></thead><tbody>${cm.map((r, i) => `<tr><th>${esc(names[i])}</th>${r.map((v, j) => cell(v, i, j)).join('')}</tr>`).join('')}</tbody></table></div><p class="hint" style="margin-top:12px">Blue cells on the diagonal are correct; red cells are mistakes.</p>`;
}
/* samples */
function sample() { if (!TR || !TR.samp.idx.length) return null; const q = clamp(ST.sel, 0, TR.samp.idx.length - 1), set = TR.P[TR.samp.set], i = TR.samp.idx[q]; return { q, i, x: set.X[q], y: set.y[q], actual: TR.P.actual(i), row: ST.D.rows[i] }; }
function syncSamp() { $('#sSel').value = ST.sel < 600 ? ST.sel : ''; drawFit(); NARR = ''; }
$('#sSel').addEventListener('change', e => { ST.sel = +e.target.value; syncSamp(); });
$('#sPrev').addEventListener('click', () => { if (!TR) return; ST.sel = (ST.sel - 1 + TR.samp.idx.length) % TR.samp.idx.length; syncSamp(); });
$('#sNext').addEventListener('click', () => { if (!TR) return; ST.sel = (ST.sel + 1) % TR.samp.idx.length; syncSamp(); });
$('#sRand').addEventListener('click', () => { if (!TR) return; ST.sel = Math.floor(Math.random() * TR.samp.idx.length); syncSamp(); });
let SPD = '2';
$('#trSpeed').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; SPD = b.dataset.spd; $$('#trSpeed button').forEach(q => q.setAttribute('aria-pressed', q === b)); });
$('#animBtn').addEventListener('click', () => { if (!TR) return; TR.playing = false; updTransport(); ANIM = { t0: performance.now() }; });
SHOW.train = () => { if (TR) { liveEval(); updTransport(); } };
/* main loop (training + stage drawing) */
let lastLive = 0, NARR = '';
function loop(t) {
  requestAnimationFrame(loop);
  if (TR && TR.playing && !TR.done) {
    TR.frame++; const spd = SPD, total = TR.model.progress()[1];
    if (total <= 1) { if (!TR.fitting) { TR.fitting = true; $('#trProg').textContent = 'Fitting…'; } else doStep(); }
    else if (spd === '1' || spd === '2') { const per = total / ((spd === '1' ? 14 : 4) * 60); if (per < 1) { if (TR.frame % Math.max(1, Math.round(1 / per)) === 0) doStep(); } else { const k = Math.ceil(per), t0 = performance.now(); for (let q = 0; q < k && TR.playing && !TR.done && performance.now() - t0 < 14; q++) doStep(); } }
    else { const t0 = performance.now(), budget = spd === '3' ? 16 : 45; do { doStep(); } while (TR.playing && !TR.done && performance.now() - t0 < budget); }
    if (t - lastLive > (TR.model.X && TR.model.X.length > 3000 ? 400 : 140) || TR.done) { lastLive = t; liveEval(); updTransport(); }
  }
  if (ST.page === 'train' && TR) { drawStage(t); }
  if (ST.page === 'pipe') pipeFrame(t);
}
