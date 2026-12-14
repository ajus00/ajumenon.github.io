/* ===== Results page ===== */
const RS = { set: 'te', pt: 'te', c1pts: [] };
const setLabel = { tr: 'train', va: 'validation', te: 'test', all: 'all rows' };
SHOW.results = () => {
  const F = ST.active, R = ST.res; if (!F || !R) return; const P = F.P, reg = F.task === 'reg';
  const e0 = R.te || R.va || R.tr, n0 = (R.te ? P.sp.te : R.va ? P.sp.va : P.sp.tr).length, unseen = R.te || R.va ? 'unseen rows' : 'training rows';
  $('#rsEyebrow').textContent = 'Results · ' + F.name + (F.pipe ? ' (pipeline)' : '');
  $('#rsTitle').textContent = reg ? `R² ${fmt(e0.m.r2, 3)} on ${n0} ${unseen}` : `${pct(e0.m.acc)} correct on ${n0} ${unseen}`;
  $('#rsSub').textContent = `Predicting “${P.tgt.name}”. Trained on ${P.sp.tr.length} rows, validated on ${P.sp.va.length} and tested on ${P.sp.te.length} rows the model never saw.`;
  $('#rsStale').hidden = F.cfgVer === ST.cfgVer; $('#rsRetrain').hidden = !!F.pipe;
  const t = (v, l, hi) => `<div class="t${hi ? ' hi' : ''}${String(v).length > 7 ? ' long' : ''}"><b>${v}</b><span>${l}</span></div>`, e = R.te || R.va || R.tr, en = R.te ? 'test' : R.va ? 'validation' : 'train';
  $('#rsTiles').innerHTML = reg ? t(fmt(e.m.r2, 3), `R², ${en}`, 1) + t(fmt(e.m.rmse, 4), `RMSE, ${en}`) + t(fmt(e.m.mae, 4), `MAE, ${en}`) + t(Number.isFinite(e.m.mape) ? fmt(e.m.mape, 3) + '%' : '–', `MAPE, ${en}`)
    : t(pct(e.m.acc), `Accuracy, ${en}`, 1) + t(fmt(e.m.f1, 3), `Macro F1, ${en}`) + t(fmt(e.m.logloss, 3), `Log loss, ${en}`) + (Number.isFinite(e.m.auc) ? t(fmt(e.m.auc, 3), `ROC AUC, ${en}`) : '');
  $('#rsCmp').textContent = en === 'train' ? 'No held-out rows: these scores are on the training rows, so they flatter the model.' : `${reg ? 'R²' : 'Accuracy'} on the training rows: ${reg ? fmt(R.tr.m.r2, 3) : pct(R.tr.m.acc)}${R.va && en !== 'validation' ? `; on the validation rows: ${reg ? fmt(R.va.m.r2, 3) : pct(R.va.m.acc)}` : ''}. A training score far above the ${en} score means the model is overfitting.`;
  if (!R[RS.set]) RS.set = R.te ? 'te' : 'tr'; $$('#c1Set button').forEach(b => { b.setAttribute('aria-pressed', b.dataset.set === RS.set); b.hidden = !R[b.dataset.set]; });
  $$('#ptSet button').forEach(b => b.setAttribute('aria-pressed', b.dataset.set === RS.pt));
  const feats = P.cfg.features, D = P.D, nums = feats.filter(j => D.cols[j].type === 'num');
  const opt = (arr, sel) => arr.map(j => `<option value="${j}"${j === sel ? ' selected' : ''}>${esc(D.cols[j].name)}</option>`).join('');
  const impOrder = R.imp ? R.imp.list.map(o => o.j) : feats;
  RS.pd = feats.includes(RS.pd) ? RS.pd : impOrder[0]; $('#pdFeat').innerHTML = opt(feats, RS.pd);
  const n2 = impOrder.filter(j => D.cols[j].type === 'num'); RS.sx = nums.includes(RS.sx) ? RS.sx : n2[0]; RS.sy = nums.includes(RS.sy) && RS.sy !== RS.sx ? RS.sy : n2.find(j => j !== RS.sx);
  $('#rsX').innerHTML = opt(nums, RS.sx); $('#rsY').innerHTML = opt(nums, RS.sy);
  const clsOpts = reg ? '' : P.tgt.classes.map((c, i) => `<option value="${i}"${i === (RS.cls ?? (P.tgt.k === 2 ? 1 : 0)) ? ' selected' : ''}>p(${esc(c)})</option>`).join('');
  RS.cls = reg ? null : (RS.cls ?? (P.tgt.k === 2 ? 1 : 0)); ['#pdCls', '#rsCls'].forEach(s => { $(s).hidden = reg; $(s).innerHTML = clsOpts; });
  drawC1(); drawC2(); renderImp(); drawPD(); drawSurface(); renderPT();
};
$('#c1Set').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; RS.set = b.dataset.set; $$('#c1Set button').forEach(q => q.setAttribute('aria-pressed', q === b)); drawC1(); drawC2(); });
$('#ptSet').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; RS.pt = b.dataset.set; $$('#ptSet button').forEach(q => q.setAttribute('aria-pressed', q === b)); renderPT(); });
$('#pdFeat').addEventListener('change', e => { RS.pd = +e.target.value; drawPD(); });
$('#pdCls').addEventListener('change', e => { RS.cls = +e.target.value; $('#rsCls').value = e.target.value; drawPD(); drawSurface(); });
$('#rsCls').addEventListener('change', e => { RS.cls = +e.target.value; $('#pdCls').value = e.target.value; drawPD(); drawSurface(); });
$('#rsX').addEventListener('change', e => { RS.sx = +e.target.value; drawSurface(); });
$('#rsY').addEventListener('change', e => { RS.sy = +e.target.value; drawSurface(); });
$('#rsRetrain').addEventListener('click', () => { if (ST.active && !ST.active.pipe) { ST.model = ST.active.type; startTraining(ST.active.type); } });
$('#toPredict').addEventListener('click', () => go('predict'));
function drawC1() {
  const F = ST.active, ev = ST.res[RS.set], reg = F.task === 'reg', c = $('#c1'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); $('#c1Extra').innerHTML = '';
  if (!ev) return;
  if (!reg) { $('#c1Title').textContent = `Confusion matrix (${setLabel[RS.set]})`; c.parentElement.hidden = true; $('#c1Extra').innerHTML = cmTable(ev.m.cm, F.P.tgt.classes); return; }
  c.parentElement.hidden = false; $('#c1Title').textContent = `Predicted vs actual (${setLabel[RS.set]})`;
  const all = [...ev.y, ...ev.pred].filter(Number.isFinite); let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .05 || 1; lo -= pad; hi += pad;
  const { X, Y } = axes(ctx, W, H, { l: 54, r: 12, t: 22, b: 28 }, [lo, hi], [lo, hi], 'Actual ' + F.P.tgt.name, 'Predicted');
  ctx.strokeStyle = PAL.ink3; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(X(lo), Y(lo)); ctx.lineTo(X(hi), Y(hi)); ctx.stroke(); ctx.setLineDash([]);
  RS.c1pts = []; ctx.fillStyle = alpha(PAL.cat[0], .7);
  ev.y.forEach((y, i) => { const x = X(y), yy = Y(ev.pred[i]); RS.c1pts.push([x, yy, ev.idx[i], y, ev.pred[i]]); ctx.beginPath(); ctx.arc(x, yy, 4, 0, 7); ctx.fill(); });
  chipText(ctx, `R² ${fmt(ev.m.r2, 3)} · RMSE ${fmt(ev.m.rmse, 3)}`, W - 14, H - 40, 'right');
}
$('#c1').addEventListener('pointermove', e => { const b = e.target.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top; let best = null, bd = 100; RS.c1pts.forEach(p => { const d = (p[0] - x) ** 2 + (p[1] - y) ** 2; if (d < bd) { bd = d; best = p; } }); if (best) showTip(`<b>Row ${best[2] + 1}</b><br>actual ${fmt(best[3])}<br>predicted ${fmt(best[4])}<br>error ${fmt(best[4] - best[3])}`, e.clientX, e.clientY); else hideTip(); });
$('#c1').addEventListener('pointerleave', hideTip);
function drawC2() {
  const F = ST.active, ev = ST.res[RS.set], reg = F.task === 'reg', c = $('#c2'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); $('#c2Extra').innerHTML = ''; if (!ev) return;
  if (!reg) {
    if (F.k === 2 && Number.isFinite(ev.m.auc)) {
      $('#c2Title').textContent = `ROC curve (${setLabel[RS.set]})`; $('#c2Box').hidden = false;
      const s = ev.probs.map((p, i) => [p[1], ev.y[i]]).sort((a, b) => b[0] - a[0]), P1 = s.filter(q => q[1] === 1).length, N0 = s.length - P1; let tp = 0, fp = 0; const pts = [[0, 0]]; s.forEach(q => { if (q[1] === 1) tp++; else fp++; pts.push([fp / N0, tp / P1]); });
      const { X, Y } = axes(ctx, W, H, { l: 50, r: 12, t: 22, b: 28 }, [0, 1], [0, 1], 'False positive rate', 'True positive rate');
      ctx.strokeStyle = PAL.ink3; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(X(0), Y(0)); ctx.lineTo(X(1), Y(1)); ctx.stroke(); ctx.setLineDash([]); ctx.strokeStyle = PAL.cat[0]; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath(); pts.forEach((p, i) => i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1]))); ctx.stroke();
      chipText(ctx, `AUC ${fmt(ev.m.auc, 3)}`, W - 14, H - 40, 'right');
    } else $('#c2Box').hidden = true;
    $('#c2Title').textContent = F.k === 2 ? $('#c2Title').textContent : `Per-class scores (${setLabel[RS.set]})`;
    $('#c2Extra').innerHTML = `<div class="scroll"><table class="tb"><thead><tr><th>Class</th><th>Precision</th><th>Recall</th><th>F1</th><th>Rows</th></tr></thead><tbody>${ev.m.per.map((p, i) => `<tr><td><i style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${cvar(i)};margin-right:8px"></i>${esc(F.P.tgt.classes[i])}</td><td>${fmt(p.precision, 3)}</td><td>${fmt(p.recall, 3)}</td><td>${fmt(p.f1, 3)}</td><td>${p.support}</td></tr>`).join('')}</tbody></table></div>`;
    return;
  }
  $('#c2Box').hidden = false; $('#c2Title').textContent = `Residuals (${setLabel[RS.set]})`;
  const res = ev.y.map((y, i) => y - ev.pred[i]), mr = Math.max(...res.map(Math.abs)) || 1, plo = Math.min(...ev.pred), phi = Math.max(...ev.pred), pp = (phi - plo) * .05 || 1, hw = Math.min(110, W * .25);
  const { X, Y } = axes(ctx, W - hw, H, { l: 54, r: 10, t: 22, b: 28 }, [plo - pp, phi + pp], [-mr * 1.1, mr * 1.1], 'Predicted', 'Actual − predicted');
  ctx.strokeStyle = PAL.axis; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(plo - pp), Y(0)); ctx.lineTo(X(phi + pp), Y(0)); ctx.stroke();
  ctx.fillStyle = alpha(PAL.cat[0], .7); res.forEach((r, i) => { ctx.beginPath(); ctx.arc(X(ev.pred[i]), Y(r), 4, 0, 7); ctx.fill(); });
  const B = 16, h = Array(B).fill(0); res.forEach(r => h[clamp(Math.floor((r + mr * 1.1) / (2.2 * mr) * B), 0, B - 1)]++); const hm = Math.max(...h), x0 = W - hw + 8;
  h.forEach((c, b) => { const y0 = Y(-mr * 1.1 + 2.2 * mr * (b + 1) / B), y1 = Y(-mr * 1.1 + 2.2 * mr * b / B); ctx.fillStyle = alpha(PAL.cat[0], .35); if (c) { rr(ctx, x0, y0 + 1, Math.max(2, c / hm * (hw - 16)), Math.max(1, y1 - y0 - 2), [0, 4, 4, 0]); ctx.fill(); } });
  ctx.fillStyle = PAL.ink3; ctx.font = `13px ${FONT}`; ctx.fillText('spread', x0, 16);
  $('#c2Extra').innerHTML = `<p class="hint">A good model leaves residuals scattered evenly around zero. A curve or funnel suggests a missing input, a transform (try the log target) or a more flexible model.</p>`;
}
function renderImp() {
  const R = ST.res, el = $('#impBars'); if (!R) return;
  if (!R.imp) { $('#impNote').textContent = 'Calculating…'; el.innerHTML = `<div class="track" style="height:6px"><span class="fill" style="width:${(R.impProg || 0) * 100}%"></span></div>`; return; }
  const L = R.imp.list, mx = Math.max(1e-9, ...L.map(o => o.mean + o.sd));
  $('#impNote').textContent = `Drop in ${R.imp.metric} when each input is shuffled (${R.imp.n} held-out rows)`;
  el.innerHTML = L.map(o => `<div class="bar"><span title="${esc(o.name)}">${esc(o.name)}</span><span class="track"><span class="fill" style="width:${Math.max(0, o.mean) / mx * 100}%;background:${o.mean > 0 ? 'var(--c1)' : 'var(--other)'}"></span><span style="position:absolute;top:3px;height:4px;left:${Math.max(0, o.mean - o.sd) / mx * 100}%;width:${Math.max(.5, (Math.min(mx, o.mean + o.sd) - Math.max(0, o.mean - o.sd)) / mx * 100)}%;border:1.5px solid var(--ink);border-width:0 1.5px;opacity:.45"></span></span><b>${fmt(o.mean, 2)}</b></div>`).join('') + `<p class="hint">Model-agnostic permutation importance on held-out rows. Inputs near zero add little the model can use; correlated inputs share credit.</p>`;
}
function drawPD() {
  const F = ST.active; if (!F || RS.pd == null) return; const c = $('#pdC'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H);
  const r = A.pdp(F, F.P, RS.pd, RS.cls), reg = F.task === 'reg', ylab = reg ? F.P.tgt.name : `p(${F.P.tgt.classes[RS.cls]})`;
  const vals = [...r.avg, ...r.ice.flat()].filter(Number.isFinite); let lo = Math.min(...vals), hi = Math.max(...vals); if (!reg) { lo = Math.max(0, lo); hi = Math.min(1, hi); } const pad = (hi - lo) * .06 || .05; lo -= pad; hi += pad;
  if (r.kind === 'num') {
    const xs = r.g, { X, Y } = axes(ctx, W, H, { l: 54, r: 12, t: 22, b: 30 }, [xs[0], xs[xs.length - 1]], [lo, hi], F.P.D.cols[RS.pd].name, ylab);
    ctx.strokeStyle = alpha(PAL.ink3, .18); ctx.lineWidth = 1; r.ice.forEach(l => { ctx.beginPath(); l.forEach((v, q) => q ? ctx.lineTo(X(xs[q]), Y(v)) : ctx.moveTo(X(xs[q]), Y(v))); ctx.stroke(); });
    ctx.strokeStyle = PAL.cat[0]; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.beginPath(); r.avg.forEach((v, q) => q ? ctx.lineTo(X(xs[q]), Y(v)) : ctx.moveTo(X(xs[q]), Y(v))); ctx.stroke(); ctx.lineCap = 'butt';
    ctx.fillStyle = alpha(PAL.ink3, .5); r.rug.forEach(v => { if (Number.isFinite(v) && v >= xs[0] && v <= xs[xs.length - 1]) ctx.fillRect(X(v) - .5, H - 38, 1, 6); });
  } else {
    const k = r.g.length, lw = Math.min(150, W * .3), bh = Math.min(26, (H - 20) / k - 4), X = v => lw + (v - lo) / (hi - lo) * (W - lw - 60); ctx.font = `13px ${FONT}`;
    r.g.forEach((g, q) => { const y = 8 + q * (bh + 4); ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, g, lw - 8), 0, y + bh * .7); ctx.fillStyle = PAL.cat[0]; rr(ctx, lw, y, Math.max(2, X(r.avg[q]) - lw), Math.min(24, bh), [0, 4, 4, 0]); ctx.fill(); ctx.fillStyle = PAL.ink3; ctx.fillText(fmt(r.avg[q], 3), X(r.avg[q]) + 6, y + bh * .7); });
  }
}
function drawSurface() {
  const F = ST.active, c = $('#srfC'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); if (!F) return; const P = F.P, reg = F.task === 'reg';
  if (RS.sx == null || RS.sy == null) { msg(ctx, W, H, 'Needs two numeric inputs'); $('#srfNote').textContent = ''; $('#srfLegend').innerHTML = ''; return; }
  const base = WI.row || A.baseRow(P), G = 44, s = A.surface(F, base, RS.sx, RS.sy, RS.cls, G);
  const m = { l: 56, r: 12, t: 12, b: 34 }, iw = W - m.l - m.r, ih = H - m.t - m.b, sz = Math.min(iw, ih), ox = m.l + Math.max(0, (iw - sz) / 2), oy = m.t;
  const vals = [...s.vals], lo = reg ? Math.min(...vals) : 0, hi = reg ? Math.max(...vals) : 1, off = document.createElement('canvas'); off.width = off.height = G; const g = off.getContext('2d'), img = g.createImageData(G, G);
  for (let q = 0; q < G * G; q++) { const col = reg ? seqRGB((s.vals[q] - lo) / ((hi - lo) || 1)) : lerp3(PAL.surfRGB, crgb(U.argmax(s.probs[q])), .2 + .65 * Math.max(...s.probs[q])); img.data.set([col[0], col[1], col[2], 255], q * 4); }
  g.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = true; ctx.drawImage(off, ox, oy, sz, sz);
  const X = v => ox + (v - s.xs[0]) / (s.xs[G - 1] - s.xs[0]) * sz, Y = v => oy + sz - (v - s.ys[0]) / (s.ys[G - 1] - s.ys[0]) * sz;
  ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.textAlign = 'center'; niceTicks(s.xs[0], s.xs[G - 1], 4).forEach(v => { if (X(v) >= ox && X(v) <= ox + sz) ctx.fillText(fmt(v, 3), X(v), oy + sz + 16); }); ctx.textAlign = 'right'; niceTicks(s.ys[0], s.ys[G - 1], 4).forEach(v => { if (Y(v) >= oy && Y(v) <= oy + sz) ctx.fillText(fmt(v, 3), ox - 6, Y(v) + 4); }); ctx.textAlign = 'left';
  ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, P.D.cols[RS.sx].name + ' →', sz), ox, oy + sz + 31);
  ctx.save(); ctx.translate(ox - 44, oy); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'right'; ctx.fillText(fitText(ctx, P.D.cols[RS.sy].name + ' →', sz), 0, 2); ctx.restore(); ctx.textAlign = 'left';
  const D = P.D; P.sp.tr.forEach(i => { const a = D.cols[RS.sx].values[i], b = D.cols[RS.sy].values[i]; if (!Number.isFinite(a) || !Number.isFinite(b)) return; ctx.beginPath(); ctx.arc(X(a), Y(b), 3, 0, 7); ctx.fillStyle = reg ? alpha(PAL.ink, .78) : ccol(P.actual(i)); ctx.fill(); ctx.strokeStyle = PAL.surf; ctx.lineWidth = 1.2; ctx.stroke(); });
  if (reg && G > 2) { ctx.strokeStyle = PAL.dark ? 'rgba(0,0,0,.35)' : 'rgba(255,255,255,.55)'; ctx.lineWidth = 1; const lv = niceTicks(lo, hi, 6); lv.forEach(L => { for (let yi = 0; yi < G - 1; yi++) for (let xi = 0; xi < G - 1; xi++) { const v = [s.vals[yi * G + xi], s.vals[yi * G + xi + 1], s.vals[(yi + 1) * G + xi + 1], s.vals[(yi + 1) * G + xi]], pts = []; for (let e = 0; e < 4; e++) { const a = v[e], b = v[(e + 1) % 4]; if ((a - L) * (b - L) < 0) { const f = (L - a) / (b - a), cs = [[0, 0], [1, 0], [1, 1], [0, 1]], p0 = cs[e], p1 = cs[(e + 1) % 4]; pts.push([xi + p0[0] + (p1[0] - p0[0]) * f, yi + p0[1] + (p1[1] - p0[1]) * f]); } } if (pts.length >= 2) { const cell = sz / (G - 1); ctx.beginPath(); ctx.moveTo(ox + pts[0][0] * cell, oy + pts[0][1] * cell); ctx.lineTo(ox + pts[1][0] * cell, oy + pts[1][1] * cell); ctx.stroke(); } } }); }
  const others = P.cfg.features.filter(j => j !== RS.sx && j !== RS.sy);
  $('#srfNote').innerHTML = `${reg ? 'Predicted ' + esc(P.tgt.name) : 'Predicted class (shade = confidence)'} across <b>${esc(D.cols[RS.sx].name)}</b> and <b>${esc(D.cols[RS.sy].name)}</b>; dots are training rows.${others.length ? ` Other inputs held at: ${others.slice(0, 6).map(j => `${esc(D.cols[j].name)} = ${esc(typeof base[j] === 'number' ? fmt(base[j], 4) : base[j])}`).join(', ')}${others.length > 6 ? '…' : ''}.` : ''}`;
  $('#srfLegend').innerHTML = reg ? `<div class="legend-seq"></div><div class="legend-ends"><span>${fmt(lo, 4)}</span><span>${fmt(hi, 4)}</span></div>` : `<div class="key">${P.tgt.classes.map((c, i) => `<span><i class="dot" style="background:${cvar(i)}"></i>${esc(c)}</span>`).join('')}</div>`;
}
function predRows(set) { const F = ST.active, P = F.P, R = ST.res, sets = set === 'all' ? ['tr', 'va', 'te'] : [set], out = []; sets.forEach(k => { const ev = R[k]; if (!ev) return; ev.idx.forEach((i, q) => out.push({ i, set: k, y: ev.y[q], p: F.task === 'reg' ? ev.pred[q] : ev.probs[q] })); }); return out.sort((a, b) => a.i - b.i); }
function renderPT() {
  const F = ST.active, P = F.P, reg = F.task === 'reg', rows = predRows(RS.pt), D = P.D, show = rows.slice(0, 500), fc = P.cfg.features.slice(0, 6);
  $('#ptTable').innerHTML = `<table class="tb"><thead><tr><th>Row</th><th>Set</th>${fc.map(j => `<th>${esc(D.cols[j].name)}</th>`).join('')}<th>Actual</th><th>Predicted</th><th>${reg ? 'Error' : 'Confidence'}</th></tr></thead><tbody>${show.map(r => `<tr><td>${r.i + 1}</td><td>${setLabel[r.set]}</td>${fc.map(j => { const v = D.cols[j].values[r.i]; return `<td>${v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '–' : esc(typeof v === 'number' ? fmt(v, 5) : v)}</td>`; }).join('')}${reg ? `<td>${fmt(r.y, 5)}</td><td>${fmt(r.p, 5)}</td><td>${fmt(r.p - r.y, 4)}</td>` : `<td>${esc(P.tgt.classes[r.y])}</td>${U.argmax(r.p) === r.y ? `<td>${esc(P.tgt.classes[U.argmax(r.p)])}</td>` : `<td class="err">${esc(P.tgt.classes[U.argmax(r.p)])} <span class="hint">wrong</span></td>`}<td>${pct(Math.max(...r.p))}</td>`}</tr>`).join('')}</tbody></table>${rows.length > 500 ? `<p class="hint" style="padding:12px 16px">Showing 500 of ${rows.length} rows. Copy includes all.</p>` : ''}`;
}
function predCSV(set) {
  const F = ST.active, P = F.P, reg = F.task === 'reg', D = P.D, rows = predRows(set), q = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = ['row', 'set', ...D.cols.map(c => c.name), reg ? `predicted_${P.tgt.name}` : `predicted_${P.tgt.name}`, ...(reg ? ['error'] : P.tgt.classes.map(c => `p_${c}`))];
  const lines = [head.map(q).join(',')]; rows.forEach(r => { lines.push([r.i + 1, setLabel[r.set], ...D.cols.map(c => { const v = c.values[r.i]; return v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '' : v; }), reg ? r.p : P.tgt.classes[U.argmax(r.p)], ...(reg ? [r.p - r.y] : r.p.map(v => +v.toFixed(5)))].map(q).join(',')); });
  return lines.join('\n');
}
$('#ptCopy').addEventListener('click', () => copyText(predCSV(RS.pt), 'Predictions'));
$('#ptDl').addEventListener('click', () => download(predCSV(RS.pt), `predictions_${RS.pt}_${baseName()}.csv`, 'text/csv'));
