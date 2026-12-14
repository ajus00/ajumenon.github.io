/* ===== Predict page: what-if + profiler, batch predictions, optimiser ===== */
const WI = { row: null, tab: 'whatif', pf: [] };
SHOW.predict = () => {
  const F = ST.active; if (!F) return; const P = F.P;
  if (!WI.row || WI.forF !== F) { WI.row = A.baseRow(P); WI.forF = F; OPT.res = null; }
  $('#prSrc').innerHTML = `Using <b>${esc(F.name)}</b>${F.pipe ? ' (pipeline)' : ''}, trained on ${P.sp.tr.length} rows to predict “${esc(P.tgt.name)}”.`;
  $$('#prTabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.pt === WI.tab)); ['whatif', 'batch', 'opt'].forEach(k => $('#pt-' + k).hidden = k !== WI.tab);
  renderInputs(); updatePrediction(); renderOptSetup();
};
$('#prTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; WI.tab = b.dataset.pt; SHOW.predict(); });
function rangeOf(P, j) { const g = P.prep.groups.find(q => q.j === j); return g; }
function renderInputs() {
  const F = ST.active, P = F.P, D = P.D;
  $('#wiInputs').innerHTML = P.cfg.features.map(j => {
    const g = rangeOf(P, j), c = D.cols[j], v = WI.row[j];
    if (g.kind === 'num') { const st = (g.hi - g.lo) / 200 || .01, out = v < g.lo || v > g.hi; return `<div class="inp${out ? ' out' : ''}" data-j="${j}"><div class="row"><label for="wi-${j}" title="${esc(c.name)}">${esc(c.name)}</label><input type="number" id="wi-${j}" data-num="${j}" step="any" value="${+(+v).toPrecision(5)}"></div><input type="range" data-rng="${j}" min="${g.lo}" max="${g.hi}" step="${st}" value="${clamp(v, g.lo, g.hi)}" aria-label="${esc(c.name)} slider"><div class="rng"><span>${fmt(g.lo, 4)}</span><span>training range</span><span>${fmt(g.hi, 4)}</span></div></div>`; }
    return `<div class="inp" data-j="${j}"><div class="row"><label for="wi-${j}">${esc(c.name)}</label></div><select id="wi-${j}" data-cat="${j}">${g.cats.map(k => `<option${k === v ? ' selected' : ''}>${esc(k)}</option>`).join('')}</select></div>`;
  }).join('');
}
$('#wiInputs').addEventListener('input', e => { const t = e.target, j = +(t.dataset.num ?? t.dataset.rng ?? t.dataset.cat); if (Number.isNaN(j)) return; if (t.dataset.cat !== undefined) WI.row[j] = t.value; else { const v = parseFloat(String(t.value).replace(',', '.')); if (!Number.isFinite(v)) return; WI.row[j] = v; const box = t.closest('.inp'); if (t.dataset.rng !== undefined) box.querySelector('[data-num]').value = +v.toPrecision(5); else { box.querySelector('[data-rng]').value = v; } const g = rangeOf(ST.active.P, j); box.classList.toggle('out', v < g.lo || v > g.hi); } updatePrediction(); });
$('#wiReset').addEventListener('click', () => { WI.row = A.baseRow(ST.active.P); renderInputs(); updatePrediction(); });
function updatePrediction() {
  const F = ST.active, P = F.P, reg = F.task === 'reg', o = F.predictRow(WI.row);
  $('#wiOutTitle').textContent = 'Predicted ' + P.tgt.name;
  if (reg) { const iv = F.interval ? F.interval(WI.row) : null; $('#wiBig').innerHTML = `<b>${fmt(o, 5)}</b>${iv ? `<span>95% interval ${fmt(iv[0], 4)} to ${fmt(iv[1], 4)}${F.type === 'forest' ? ' (from tree spread, approximate)' : F.type === 'knn' ? ' (from neighbour spread, approximate)' : ''}</span>` : ''}`; $('#wiProbs').innerHTML = ''; }
  else { const c = U.argmax(o); $('#wiBig').innerHTML = `<b><i class="cdot" style="background:${cvar(c)}"></i>${esc(P.tgt.classes[c])}</b><span>${pct(o[c])} probability</span>`; $('#wiProbs').innerHTML = o.map((p, i) => `<div class="bar"><span>${esc(P.tgt.classes[i])}</span><span class="track"><span class="fill" style="width:${p * 100}%;background:${cvar(i)}"></span></span><b>${pct(p)}</b></div>`).join(''); }
  const out = P.cfg.features.filter(j => { const g = rangeOf(P, j); return g.kind === 'num' && (WI.row[j] < g.lo || WI.row[j] > g.hi); });
  $('#wiExtra').hidden = !out.length; $('#wiExtra').textContent = out.length ? `Outside the training range: ${out.map(j => P.D.cols[j].name).join(', ')}. Predictions there are extrapolation and can be unreliable.` : '';
  drawProfiler();
}
function drawProfiler() {
  const F = ST.active, P = F.P, reg = F.task === 'reg', feats = P.cfg.features.slice(0, 24), cls = reg ? null : U.argmax(F.predictRow(WI.row));
  const wrap = $('#wiProf'); if (wrap.dataset.key !== feats.join(',') + F.type) { wrap.innerHTML = feats.map(j => `<div class="pf"><h3><span title="${esc(P.D.cols[j].name)}">${esc(P.D.cols[j].name)}</span><span id="pfv-${j}"></span></h3><div class="fig"><canvas data-pf="${j}"></canvas></div></div>`).join('') + (P.cfg.features.length > 24 ? `<p class="hint">First 24 inputs shown.</p>` : ''); wrap.dataset.key = feats.join(',') + F.type; }
  const curves = feats.map(j => { const g = rangeOf(P, j); if (g.kind === 'num') { const xs = Array.from({ length: 30 }, (_, q) => g.lo + (g.hi - g.lo) * q / 29); return { j, kind: 'num', xs, ys: xs.map(v => { const r = WI.row.slice(); r[j] = v; const o = F.predictRow(r); return reg ? o : o[cls]; }) }; } const xs = g.cats.slice(0, 12); return { j, kind: 'cat', xs, ys: xs.map(v => { const r = WI.row.slice(); r[j] = v; const o = F.predictRow(r); return reg ? o : o[cls]; }) }; });
  const all = curves.flatMap(c => c.ys).filter(Number.isFinite); let lo = Math.min(...all), hi = Math.max(...all); if (!reg) { lo = 0; hi = 1; } const pad = (hi - lo) * .08 || .05; lo -= pad; hi += pad;
  WI.pf = [];
  curves.forEach(cv => {
    const c = wrap.querySelector(`[data-pf="${cv.j}"]`), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); const m = { l: 6, r: 6, t: 6, b: 18 }, Y = v => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b), cur = WI.row[cv.j];
    $('#pfv-' + cv.j).textContent = typeof cur === 'number' ? fmt(cur, 4) : cur;
    ctx.strokeStyle = PAL.axis; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(m.l, H - m.b); ctx.lineTo(W - m.r, H - m.b); ctx.stroke();
    if (cv.kind === 'num') {
      const X = v => m.l + (v - cv.xs[0]) / ((cv.xs[29] - cv.xs[0]) || 1) * (W - m.l - m.r);
      ctx.strokeStyle = reg ? PAL.cat[0] : ccol(cls); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath(); cv.ys.forEach((v, q) => q ? ctx.lineTo(X(cv.xs[q]), Y(v)) : ctx.moveTo(X(cv.xs[q]), Y(v))); ctx.stroke();
      const cx = X(clamp(cur, cv.xs[0], cv.xs[29])); ctx.strokeStyle = PAL.ink3; ctx.setLineDash([4, 3]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, m.t); ctx.lineTo(cx, H - m.b); ctx.stroke(); ctx.setLineDash([]);
      const r = WI.row.slice(), o = F.predictRow(r), yv = reg ? o : o[cls]; ctx.beginPath(); ctx.arc(cx, Y(yv), 5, 0, 7); ctx.fillStyle = PAL.ink; ctx.fill(); ctx.strokeStyle = PAL.surf; ctx.lineWidth = 2; ctx.stroke();
      ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fmt(cv.xs[0], 3), m.l, H - 4); ctx.textAlign = 'right'; ctx.fillText(fmt(cv.xs[29], 3), W - m.r, H - 4); ctx.textAlign = 'left';
      WI.pf.push({ c, cv, X, W, m });
    } else {
      const n = cv.xs.length, bw = (W - m.l - m.r) / n; cv.xs.forEach((k, q) => { const x = m.l + q * bw + bw * .15, on = k === cur; ctx.fillStyle = reg ? PAL.cat[0] : ccol(cls); ctx.globalAlpha = on ? 1 : .4; rr(ctx, x, Y(cv.ys[q]), bw * .7, H - m.b - Y(cv.ys[q]), [4, 4, 0, 0]); ctx.fill(); ctx.globalAlpha = 1; });
      WI.pf.push({ c, cv, W, m, bw });
    }
  });
}
$('#wiProf').addEventListener('click', e => { const c = e.target.closest('canvas'); if (!c) return; const p = WI.pf.find(q => q.c === c); if (!p) return; const b = c.getBoundingClientRect(), x = e.clientX - b.left, cv = p.cv; if (cv.kind === 'num') { const v = cv.xs[0] + (x - p.m.l) / (p.W - p.m.l - p.m.r) * (cv.xs[29] - cv.xs[0]); WI.row[cv.j] = clamp(v, cv.xs[0], cv.xs[29]); } else { const q = clamp(Math.floor((x - p.m.l) / p.bw), 0, cv.xs.length - 1); WI.row[cv.j] = cv.xs[q]; } renderInputs(); updatePrediction(); });
$('#wiProf').addEventListener('pointermove', e => { const c = e.target.closest('canvas'); if (!c) { hideTip(); return; } const p = WI.pf.find(q => q.c === c); if (!p) return; const b = c.getBoundingClientRect(), x = e.clientX - b.left, cv = p.cv; let q; if (cv.kind === 'num') q = clamp(Math.round((x - p.m.l) / (p.W - p.m.l - p.m.r) * 29), 0, 29); else q = clamp(Math.floor((x - p.m.l) / p.bw), 0, cv.xs.length - 1); showTip(`${esc(ST.active.P.D.cols[cv.j].name)} ${typeof cv.xs[q] === 'number' ? fmt(cv.xs[q], 4) : esc(cv.xs[q])} → ${ST.active.task === 'reg' ? fmt(cv.ys[q], 4) : pct(cv.ys[q])}`, e.clientX, e.clientY); });
$('#wiProf').addEventListener('pointerleave', hideTip);

/* ---------- batch prediction ---------- */
const BATCH = { rows: null, D: null };
async function batchFrom(text, name, file) {
  try {
    let D2; if (file && /\.(xlsx|xls|ods)$/i.test(file.name)) { await loadXLSXLib(); const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' }); D2 = sheetToDataset(wb, file.name, wb.SheetNames[0]); } else D2 = U.readTable(text, name);
    const F = ST.active, P = F.P, D = P.D, norm = s => s.trim().toLowerCase(), map = {}; D2.cols.forEach((c, k) => map[norm(c.name)] = k);
    const missing = P.cfg.features.filter(j => map[norm(D.cols[j].name)] === undefined).map(j => D.cols[j].name);
    const rows = Array.from({ length: D2.n }, (_, i) => D.cols.map((c, j) => { const k = map[norm(c.name)]; if (k === undefined) return c.type === 'num' ? NaN : null; const raw = D2.cols[k].raw[i]; return c.type === 'num' ? U.toNum(raw, D2.meta.dc) : (U.isMissing(raw) ? null : String(raw).trim()); }));
    const preds = rows.map(r => F.predictRow(r)), ivs = F.task === 'reg' && F.interval ? rows.map(r => F.interval(r)) : null;
    BATCH.D = D2; BATCH.rows = rows; BATCH.preds = preds; BATCH.ivs = ivs;
    const unknown = P.cfg.features.filter(j => D.cols[j].type !== 'num').map(j => { const g = rangeOf(P, j); const bad = new Set(rows.map(r => r[j]).filter(v => v != null && !g.cats.includes(v))); return bad.size ? `${D.cols[j].name}: ${[...bad].slice(0, 3).join(', ')}` : null; }).filter(Boolean);
    $('#bMsg').innerHTML = `<p class="note ok">Predicted ${D2.n.toLocaleString()} rows from “${esc(name)}”.</p>` + (missing.length ? `<p class="note bad">Columns not found, filled with typical values: ${missing.map(esc).join(', ')}.</p>` : '') + (unknown.length ? `<p class="note">Categories the model has not seen (treated as the most common one): ${unknown.map(esc).join('; ')}.</p>` : '');
    renderBatch(); $('#bCopy').disabled = false; $('#bDl').disabled = false;
  } catch (e) { $('#bMsg').innerHTML = `<p class="note bad">${esc(e.message)}</p>`; }
}
function renderBatch() {
  const F = ST.active, P = F.P, reg = F.task === 'reg', D2 = BATCH.D, n = Math.min(300, D2.n), cols = D2.cols.slice(0, 8);
  $('#bTable').hidden = false;
  $('#bTable').innerHTML = `<table class="tb"><thead><tr><th>#</th>${cols.map(c => `<th>${esc(c.name)}</th>`).join('')}<th style="color:var(--accent)">Predicted ${esc(P.tgt.name)}</th>${reg && BATCH.ivs && BATCH.ivs[0] ? '<th>95% interval</th>' : reg ? '' : '<th>Probability</th>'}</tr></thead><tbody>${Array.from({ length: n }, (_, i) => { const p = BATCH.preds[i]; return `<tr><td>${i + 1}</td>${cols.map(c => `<td>${esc(c.raw[i])}</td>`).join('')}<td style="font-weight:600">${reg ? fmt(p, 5) : esc(P.tgt.classes[U.argmax(p)])}</td>${reg && BATCH.ivs && BATCH.ivs[i] ? `<td>${fmt(BATCH.ivs[i][0], 4)} – ${fmt(BATCH.ivs[i][1], 4)}</td>` : reg ? '' : `<td>${pct(Math.max(...p))}</td>`}</tr>`; }).join('')}</tbody></table>${D2.n > 300 ? `<p class="hint" style="padding:12px 16px">Showing 300 of ${D2.n} rows; copying includes all.</p>` : ''}`;
}
$('#bFile').addEventListener('change', async e => { const f = e.target.files[0]; if (f) batchFrom(/\.(xlsx|xls|ods)$/i.test(f.name) ? '' : await readFileText(f), f.name, f); e.target.value = ''; });
$('#bPasteBtn').addEventListener('click', () => { $('#bPaste').hidden = false; $('#bText').focus(); });
$('#bLoad').addEventListener('click', () => batchFrom($('#bText').value, 'pasted rows'));
function batchCSV() {
  const F = ST.active, P = F.P, reg = F.task === 'reg', D2 = BATCH.D, q = v => { const s = String(v ?? ''); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const head = [...D2.cols.map(c => c.name), 'predicted_' + P.tgt.name, ...(reg ? (BATCH.ivs && BATCH.ivs[0] ? ['interval_low', 'interval_high'] : []) : P.tgt.classes.map(c => 'p_' + c))];
  const lines = [head.map(q).join(',')]; for (let i = 0; i < D2.n; i++) { const p = BATCH.preds[i]; lines.push([...D2.cols.map(c => c.raw[i]), reg ? p : P.tgt.classes[U.argmax(p)], ...(reg ? (BATCH.ivs && BATCH.ivs[i] ? BATCH.ivs[i] : []) : p.map(v => +v.toFixed(5)))].map(q).join(',')); }
  return lines.join('\n');
}
$('#bCopy').addEventListener('click', () => copyText(batchCSV(), 'Predictions'));
$('#bDl').addEventListener('click', () => download(batchCSV(), 'new_predictions.csv', 'text/csv'));

/* ---------- optimiser ---------- */
const OPT = { res: null, running: false, vary: {} };
function renderOptSetup() {
  const F = ST.active, P = F.P, reg = F.task === 'reg', D = P.D;
  const goals = reg ? [['min', 'Minimise ' + P.tgt.name], ['max', 'Maximise ' + P.tgt.name], ['target', 'Hit a target value']] : P.tgt.classes.map((c, i) => ['cls' + i, `Maximise probability of “${c}”`]);
  const gs = $('#oGoal'), cur = gs.value; gs.innerHTML = goals.map(([v, l]) => `<option value="${v}">${esc(l)}</option>`).join(''); if (goals.some(g => g[0] === cur)) gs.value = cur; $('#oTargetRow').hidden = gs.value !== 'target';
  if (!$('#oTarget').value && reg) $('#oTarget').value = +U.median(P.sp.tr.map(i => P.actual(i))).toPrecision(4);
  if (OPT.forF !== F) { OPT.forF = F; OPT.vary = {}; P.cfg.features.forEach(j => OPT.vary[j] = { on: D.cols[j].type === 'num', lo: rangeOf(P, j).lo, hi: rangeOf(P, j).hi }); }
  $('#oVars').innerHTML = `<thead><tr><th>Vary</th><th>Input</th><th>Min</th><th>Max</th></tr></thead><tbody>${P.cfg.features.map(j => { const g = rangeOf(P, j), v = OPT.vary[j]; return `<tr><td><input type="checkbox" data-ov="${j}"${v.on ? ' checked' : ''} aria-label="Vary ${esc(D.cols[j].name)}"></td><td style="text-align:left">${esc(D.cols[j].name)}</td>${g.kind === 'num' ? `<td><input type="number" step="any" data-olo="${j}" value="${+(+v.lo).toPrecision(5)}"></td><td><input type="number" step="any" data-ohi="${j}" value="${+(+v.hi).toPrecision(5)}"></td>` : `<td colspan="2" style="text-align:left;color:var(--ink-3)">${v.on ? 'any of ' + g.cats.length + ' categories' : 'fixed: ' + esc(WI.row[j])}</td>`}</tr>`; }).join('')}</tbody>`;
}
$('#oGoal').addEventListener('change', () => { $('#oTargetRow').hidden = $('#oGoal').value !== 'target'; });
$('#oVars').addEventListener('change', e => { const t = e.target; if (t.dataset.ov) { OPT.vary[+t.dataset.ov].on = t.checked; renderOptSetup(); } if (t.dataset.olo) OPT.vary[+t.dataset.olo].lo = +t.value; if (t.dataset.ohi) OPT.vary[+t.dataset.ohi].hi = +t.value; });
$('#oRun').addEventListener('click', async () => {
  const F = ST.active, P = F.P, reg = F.task === 'reg'; if (OPT.running) return;
  const vars = P.cfg.features.filter(j => OPT.vary[j].on).map(j => { const g = rangeOf(P, j), v = OPT.vary[j]; return g.kind === 'num' ? { j, kind: 'num', lo: Math.min(v.lo, v.hi), hi: Math.max(v.lo, v.hi) } : { j, kind: 'cat', options: g.cats.slice() }; });
  if (!vars.length) { toast('Tick at least one input to vary'); return; }
  const gv = $('#oGoal').value, spec = { vars, base: WI.row.slice(), goal: gv.startsWith('cls') ? 'max' : gv, cls: gv.startsWith('cls') ? +gv.slice(3) : null, target: +$('#oTarget').value };
  OPT.running = true; $('#oRun').disabled = true; $('#oRun').textContent = 'Searching…';
  const res = await A.optimize(F, spec, (n, best, hist) => { OPT.hist = hist; OPT.spec = spec; drawOptChart(hist, spec); $('#oNote').textContent = `${n} model evaluations`; });
  OPT.res = res; OPT.running = false; $('#oRun').disabled = false; $('#oRun').textContent = 'Run search'; $('#oApply').disabled = false;
  const o = F.predictRow(res.row), D = P.D;
  $('#oBig').innerHTML = reg ? `<b>${fmt(o, 5)}</b><span>predicted ${esc(P.tgt.name)}${spec.goal === 'target' ? ` (target ${fmt(spec.target, 4)})` : ''}</span>` : `<b>${pct(o[spec.cls])}</b><span>probability of “${esc(P.tgt.classes[spec.cls])}”</span>`;
  $('#oRes').hidden = false; $('#oRes').innerHTML = `<table class="tb"><thead><tr><th>Input</th><th>Best value</th><th>Current what-if</th><th></th></tr></thead><tbody>${P.cfg.features.map(j => { const g = rangeOf(P, j), v = res.row[j], vary = OPT.vary[j].on, edge = g.kind === 'num' && vary && (Math.abs(v - OPT.vary[j].lo) < (OPT.vary[j].hi - OPT.vary[j].lo) * .01 || Math.abs(v - OPT.vary[j].hi) < (OPT.vary[j].hi - OPT.vary[j].lo) * .01); return `<tr><td>${esc(D.cols[j].name)}</td><td style="${vary ? 'color:var(--accent);font-weight:600' : ''}">${typeof v === 'number' ? fmt(v, 5) : esc(v)}</td><td>${typeof WI.row[j] === 'number' ? fmt(WI.row[j], 5) : esc(WI.row[j])}</td><td style="color:var(--ink-3)">${vary ? (edge ? 'at range limit' : 'varied') : 'fixed'}</td></tr>`; }).join('')}</tbody></table><p class="hint" style="padding:12px 16px">A value at a range limit means the optimum may lie further out, where the model has no data. Check promising settings with a real experiment.</p>`;
});
function drawOptChart(hist, spec) {
  const c = $('#oC'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); if (hist.length < 2) return; const F = ST.active;
  const vals = hist.map(f => spec.goal === 'max' ? -f : f), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * .08 || .05;
  const { X, Y } = axes(ctx, W, H, { l: 54, r: 10, t: 20, b: 26 }, [0, hist.length - 1], [lo - pad, hi + pad], 'Model evaluations', spec.goal === 'target' ? 'Distance from target' : F.task === 'reg' ? 'Best ' + F.P.tgt.name : 'Best probability');
  ctx.strokeStyle = PAL.cat[0]; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.beginPath(); vals.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))); ctx.stroke();
}
$('#oApply').addEventListener('click', () => { if (!OPT.res) return; WI.row = OPT.res.row.slice(); WI.tab = 'whatif'; SHOW.predict(); toast('Best inputs loaded into What-if'); });
