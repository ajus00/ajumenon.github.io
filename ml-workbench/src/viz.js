/* ===== Train page stage: model internals for one followed sample ===== */
let stageHit = [], KN = null;
function chipText(ctx, s, x, y, align = 'left', col) { col = col || PAL.ink; ctx.font = `500 13px ${FONT}`; const w = ctx.measureText(s).width, X = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x; ctx.fillStyle = alpha(PAL.surf, .9); rr(ctx, X - 8, y - 14, w + 16, 22, 11); ctx.fill(); ctx.fillStyle = col; ctx.fillText(s, X, y + 1); }
function glow(ctx, x, y, r, col, a) { ctx.globalAlpha = a * .35; ctx.fillStyle = col; ctx.beginPath(); ctx.arc(x, y, r * 2.2, 0, 7); ctx.fill(); ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
function msg(ctx, W, H, s) { ctx.fillStyle = PAL.ink3; ctx.font = `15px ${FONT}`; ctx.textAlign = 'center'; ctx.fillText(s, W / 2, H / 2); ctx.textAlign = 'left'; }
const yfmt = v => fmt(v, 4);
const encName = fi => TR.P.prep.names[fi];
function rawVal(s, fi) { const g = TR.P.prep.groups[TR.P.prep.src[fi]], v = s.row[g.j]; if (g.kind === 'cat') return s.x[fi] ? 'yes' : 'no'; return Number.isFinite(v) ? fmt(v, 4) : 'missing (filled)'; }
function voteBars(ctx, x0, y0, w, probs, names, title, hi) { ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(title, x0, y0); const lw = Math.min(130, w * .32), bw = w - lw - 62; probs.forEach((q, c) => { const y = y0 + 10 + c * 21; ctx.fillStyle = c === hi ? PAL.ink : PAL.ink2; ctx.font = `${c === hi ? 600 : 400} 13px ${FONT}`; ctx.fillText(fitText(ctx, names[c], lw - 8), x0, y + 12); ctx.fillStyle = PAL.well; rr(ctx, x0 + lw, y + 3, bw, 10, 5); ctx.fill(); ctx.fillStyle = ccol(c); rr(ctx, x0 + lw, y + 3, Math.max(2, bw * q), 10, 5); ctx.fill(); ctx.fillStyle = PAL.ink2; ctx.fillText(pct(q), x0 + lw + bw + 8, y + 13); }); }
function drawStage(t) {
  const c = $('#stage'), { ctx, W, H } = fitCanvas(c); ctx.clearRect(0, 0, W, H); stageHit = [];
  const s = sample(); if (!s) { msg(ctx, W, H, 'No rows to follow'); return; }
  let n = '';
  try {
    const ty = TR.type, ft = RM ? 0 : t;
    if (ty === 'mlp' || ty === 'logreg') n = drawNet(ctx, W, H, ft, t, s);
    else if (ty === 'linear' || ty === 'poly') n = drawLinear(ctx, W, H, s);
    else if (ty === 'tree') n = drawTreeStage(ctx, W, H, ft, s);
    else if (ty === 'forest') n = drawForest(ctx, W, H, ft, s);
    else if (ty === 'gbm') n = drawBoost(ctx, W, H, ft, s);
    else if (ty === 'knn') n = drawKNN(ctx, W, H, ft, s);
    else if (ty === 'gp') n = drawGP(ctx, W, H, s);
    else if (ty === 'nb') n = drawNB(ctx, W, H, s);
  } catch (e) { msg(ctx, W, H, 'Fit the model to see inside it'); }
  const truth = TR.P.tgt.task === 'reg' ? `Actual ${esc(tname())}: <b>${yfmt(s.actual)}</b>.` : `Actual class: <b>${esc(TR.P.tgt.classes[s.actual])}</b>.`;
  const html = `${n} ${truth}`; if (html !== NARR) { NARR = html; $('#narr').innerHTML = html; }
}
function predText(s) { const p = TR.model.predict(s.x); if (TR.P.tgt.task === 'reg') return `<b>${yfmt(TR.P.tgt.dec(p))}</b>`; const c = U.argmax(p); return `<b>${esc(TR.P.tgt.classes[c])}</b> (${pct(p[c])})`; }

/* ---- neural network ---- */
function bez(a, b, s, t) { const x0 = a.x + s / 2, x3 = b.x - s / 2, xm = (x0 + x3) / 2, u = 1 - t; return [u * u * u * x0 + 3 * u * u * t * xm + 3 * u * t * t * xm + t * t * t * x3, u * u * u * a.y + 3 * u * u * t * a.y + 3 * u * t * t * b.y + t * t * t * b.y]; }
function drawNet(ctx, W, H, ft, t, s) {
  const m = TR.model, P = TR.P, reg = P.tgt.task === 'reg', d = m.sizes[0];
  let shown = [...Array(d).keys()]; if (d > 22) { const imp = shown.map(i => m.W[0].reduce((a, r) => a + Math.abs(r[i]), 0)); shown = shown.sort((a, b) => imp[b] - imp[a]).slice(0, 22).sort((a, b) => a - b); }
  const sizes = [shown.length, ...m.sizes.slice(1)], L = sizes.length, nL = L - 1, nar = W < 560;
  ctx.font = `13px ${FONT}`; const lw = Math.min(W * .24, Math.max(60, ...shown.map(i => ctx.measureText(encName(i)).width)) + 14);
  const outNames = reg ? [tname()] : P.tgt.classes, ow = Math.min(W * .22, Math.max(70, ...outNames.map(n => ctx.measureText(n).width + 8)));
  const padL = lw + 16, padR = ow + 18, padT = 40, padB = d > 22 ? 30 : 12, iw = Math.max(40, W - padL - padR), ih = Math.max(40, H - padT - padB), gx = L > 1 ? iw / (L - 1) : 0, mx = Math.max(...sizes);
  const sz = clamp(Math.min(ih / (mx * 1.25), gx * .4, 40), 7, 40);
  const nodes = sizes.map((n, l) => { const x = padL + gx * l, st = l === sizes.length - 1 && !reg ? Math.min(Math.max(sz * 1.25, 46), ih / n) : Math.min(sz * 1.25, ih / n), y0 = padT + (ih - st * n) / 2 + st / 2; return Array.from({ length: n }, (_, j) => ({ x, y: y0 + j * st })); });
  const ex = m.explain(s.x, reg ? s.y : s.y), A0 = el => { const e = (el - (ANIM ? ANIM.t0 : 0)) / 700; return e; };
  let P1 = Infinity, Q = -1; if (ANIM) { const e = (t - ANIM.t0) / 700; if (e < nL + .8) P1 = e; else if (e < 2 * nL + 2) Q = e - nL - .8; else ANIM = null; }
  const act = (l, j) => l === 0 ? s.x[shown[j]] : ex.as[l][j];
  const layerMax = ex.as.map((a, l) => l === 0 ? 2 : Math.max(1e-6, ...a.map(Math.abs)));
  ctx.font = `600 13px ${FONT}`; ctx.textAlign = 'center'; ctx.fillStyle = PAL.ink3;
  nodes.forEach((col, l) => ctx.fillText(l === 0 ? (nar ? 'In' : `Inputs · ${d}`) : l === nL ? 'Output' : (nar ? 'H' + l : `Hidden ${l} · ${col.length}`), col[0].x, 22)); ctx.textAlign = 'left';
  const wIdx = (l, i) => l === 0 ? shown[i] : i;
  for (let l = 0; l < nL; l++) {
    const Wl = m.W[l]; let mw = 1e-9, mc = 1e-9; Wl.forEach(r => nodes[l].forEach((_, i) => { const w = r[wIdx(l, i)]; mw = Math.max(mw, Math.abs(w)); mc = Math.max(mc, Math.abs(w * act(l, i))); }));
    for (let j = 0; j < Wl.length; j++) for (let i = 0; i < nodes[l].length; i++) {
      const w = Wl[j][wIdx(l, i)], a = nodes[l][i], b = nodes[l + 1][j], nc = Math.abs(w * act(l, i)) / mc, nw = Math.abs(w) / mw;
      let al = .06 + .8 * nc; if (P1 !== Infinity) al *= P1 >= l + 1 ? 1 : P1 >= l ? .45 : .1;
      ctx.strokeStyle = w >= 0 ? PAL.cat[0] : PAL.cat[1]; ctx.globalAlpha = al; ctx.lineWidth = .4 + 3 * Math.max(nw * .5, nc);
      const x0 = a.x + sz / 2, x3 = b.x - sz / 2, xm = (x0 + x3) / 2; ctx.beginPath(); ctx.moveTo(x0, a.y); ctx.bezierCurveTo(xm, a.y, xm, b.y, x3, b.y); ctx.stroke(); ctx.globalAlpha = 1;
      const seed = ((l * 131 + j * 17 + i * 7) % 97) / 97;
      if (P1 !== Infinity) { if (P1 >= l && P1 < l + 1 && nc > .05) { const [px, py] = bez(a, b, sz, P1 - l); glow(ctx, px, py, 2 + 3 * nc, PAL.sig, .5 + .5 * nc); } }
      else if (Q >= 0) { const st = nL - 1 - l; if (Q >= st && Q < st + 1) { const dg = Math.abs(ex.deltas[l][j] * act(l, i)); const [px, py] = bez(a, b, sz, 1 - (Q - st)); if (dg > 1e-9) glow(ctx, px, py, 2.5, PAL.grad, .85); } }
      else { if (nc > .12) { const k = nc > .6 ? 3 : nc > .3 ? 2 : 1; for (let q = 0; q < k; q++) { const [px, py] = bez(a, b, sz, frac(ft / 2000 + seed + q / k)); glow(ctx, px, py, 1.3 + 2 * nc, PAL.sig, .25 + .7 * nc); } }
        if (TR.playing) { const gm = m.gmag[l][j][wIdx(l, i)]; if (gm > 0 && seed < .35) { const [px, py] = bez(a, b, sz, 1 - frac(ft / 1300 + seed * 2.3)); glow(ctx, px, py, 1.4, PAL.grad, .55); } } }
    }
  }
  nodes.forEach((col, l) => col.forEach((n, j) => {
    const v = act(l, j), nv = l === nL ? (reg ? 0 : v) : clamp(v / layerMax[l], -1, 1), lit = P1 === Infinity || P1 >= l;
    const fill = l === nL ? (reg ? PAL.posRGB : lerp3(PAL.midRGB, crgb(j), v)) : l === 0 ? divRGB(clamp(v / 2, -1, 1)) : divRGB(nv);
    ctx.fillStyle = rgbs(lit ? fill : PAL.midRGB); rr(ctx, n.x - sz / 2, n.y - sz / 2, sz, sz, Math.min(8, sz / 3.5)); ctx.fill();
    ctx.strokeStyle = alpha(PAL.ink, .22); ctx.lineWidth = 1; ctx.stroke();
    if (Q >= 0 && l > 0 && Q >= nL - l) { const dl = ex.deltas[l - 1], md = Math.max(1e-9, ...dl.map(Math.abs)), dv = Math.abs(dl[j]) / md; ctx.strokeStyle = PAL.grad; ctx.lineWidth = 1 + 4 * dv; ctx.globalAlpha = .3 + .7 * dv; rr(ctx, n.x - sz / 2 - 4, n.y - sz / 2 - 4, sz + 8, sz + 8, 8); ctx.stroke(); ctx.globalAlpha = 1; }
    const nm = l === 0 ? encName(shown[j]) : l === nL ? (reg ? tname() : P.tgt.classes[j]) : `Hidden ${l} · neuron ${j + 1}`;
    stageHit.push({ x: n.x - sz / 2, y: n.y - sz / 2, w: sz, h: sz, tip: () => `<b>${esc(nm)}</b><br>${l === 0 ? 'value ' + esc(rawVal(s, shown[j])) + ` (scaled ${fmt(v, 3)})` : l === nL ? (reg ? 'prediction ' + yfmt(P.tgt.dec(v)) : 'probability ' + pct(v)) : 'activation ' + fmt(v, 3)}${l > 0 ? `<br>bias ${fmt(m.b[l - 1][j], 3)}` : ''}` });
  }));
  ctx.font = `13px ${FONT}`;
  nodes[0].forEach((n, j) => { ctx.textAlign = 'right'; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, encName(shown[j]), lw - 4), n.x - sz / 2 - 8, n.y + 4); });
  ctx.textAlign = 'left';
  nodes[nL].forEach((n, j) => { const x = n.x + sz / 2 + 8; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, reg ? tname() : P.tgt.classes[j], W - x - 4), x, n.y - 3); ctx.font = `600 14px ${FONT}`; ctx.fillStyle = PAL.ink; ctx.fillText(reg ? yfmt(P.tgt.dec(ex.as[nL][0])) : pct(ex.as[nL][j]), x, n.y + 14); ctx.font = `13px ${FONT}`; });
  if (d > 22) { ctx.fillStyle = PAL.ink3; ctx.fillText(`Showing the 22 inputs with the largest weights of ${d}`, 8, H - 8); }
  if (P1 !== Infinity) { const l = Math.min(nL, Math.floor(P1)); return l === 0 ? '<b>Forward pass:</b> the scaled inputs enter the network.' : l < nL ? `<b>Forward pass, layer ${l}:</b> each neuron sums weight × input, adds its bias and applies ${m.act}.` : `<b>Output:</b> the network predicts ${predText(s)}.`; }
  if (Q >= 0) return `<b>Backward pass:</b> the prediction error flows back through the weights (pink dots). Thicker rings mark neurons whose weights change most for this sample.`;
  return `The network predicts ${predText(s)} for this row. Edge brightness shows weight × incoming value, the signal that actually flows for this input.`;
}

/* ---- linear / polynomial ---- */
function drawLinear(ctx, W, H, s) {
  const m = TR.model, P = TR.P; if (!m.w) { msg(ctx, W, H, 'Press Train to solve the regression'); return ''; }
  const names = m.termNames(P.prep.names), sY = P.tgt.s, z = m.expand(s.x), unitNote = P.tgt.log ? ' (log units)' : '';
  const ord = names.map((_, j) => j).sort((a, b) => Math.abs(m.w[b]) - Math.abs(m.w[a])), top = ord.slice(0, Math.min(18, ord.length));
  const wide = W > 760, aw = wide ? W * .52 : W, ah = wide ? H : H * .55;
  // coefficients
  const lw = Math.min(aw * .38, 170), x0 = lw + 10, x1 = aw - 70, rows = top.length, rh = Math.min(26, (ah - 50) / rows);
  const cv = top.map(j => m.w[j] * sY), ci = top.map(j => m.se ? m.se[j] * sY * 1.96 : 0), mx = Math.max(1e-12, ...cv.map((v, q) => Math.abs(v) + ci[q]));
  const X = v => x0 + (v + mx) / (2 * mx) * (x1 - x0);
  ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(`Effect of +1 SD of each input on ${fitText(ctx, tname(), aw * .4)}${unitNote}`, 8, 18);
  ctx.strokeStyle = PAL.axis; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X(0), 28); ctx.lineTo(X(0), 30 + rows * rh); ctx.stroke();
  top.forEach((j, q) => { const y = 32 + q * rh; ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, names[j], lw - 4), 8, y + rh * .65); ctx.fillStyle = cv[q] >= 0 ? PAL.cat[0] : PAL.cat[1]; const a = X(Math.min(0, cv[q])), b = X(Math.max(0, cv[q])); rr(ctx, a, y + rh * .25, Math.max(1.5, b - a), Math.min(16, rh * .5), cv[q] >= 0 ? [0, 4, 4, 0] : [4, 0, 0, 4]); ctx.fill(); if (ci[q]) { ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(cv[q] - ci[q]), y + rh / 2); ctx.lineTo(X(cv[q] + ci[q]), y + rh / 2); ctx.stroke(); } if (m.p) { const p = m.p[j]; ctx.fillStyle = p < .05 ? PAL.ink : PAL.ink3; ctx.fillText(p < .001 ? 'p<0.001' : 'p ' + fmt(p, 2), x1 + 6, y + rh * .65); } });
  if (ord.length > top.length) { ctx.fillStyle = PAL.ink3; ctx.fillText(`${ord.length - top.length} smaller terms not shown`, 8, 40 + rows * rh); }
  // waterfall
  const bx = wide ? aw + 20 : 8, by = wide ? 0 : ah + 10, bw = wide ? W - aw - 28 : W - 16, bh = wide ? H : H - ah - 10;
  const contrib = z.map((v, j) => ({ j, c: m.w[j] * v * sY })).sort((a, b) => Math.abs(b.c) - Math.abs(a.c)), k = Math.min(8, contrib.length), rest = contrib.slice(k).reduce((a, o) => a + o.c, 0);
  const steps = [{ n: 'Average (intercept)', c: (m.b0) * sY + P.tgt.m, base: true }, ...contrib.slice(0, k).map(o => ({ n: names[o.j], c: o.c })), ...(contrib.length > k ? [{ n: `${contrib.length - k} other terms`, c: rest }] : [])];
  let acc = 0; const pts = steps.map(st => { const a = st.base ? 0 : acc; acc = st.base ? st.c : acc + st.c; return { ...st, a, b: acc }; });
  const all = pts.flatMap(p => [p.a, p.b]).filter((_, i) => i > 0), lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo) * .08 || 1;
  const wlw = Math.min(bw * .42, 170), WX = v => bx + wlw + (v - lo + pad) / (hi - lo + 2 * pad) * (bw - wlw - 60), wrh = Math.min(26, (bh - 50) / (pts.length + 1));
  ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText('How this row’s prediction is built', bx, by + 18);
  pts.forEach((p, q) => { const y = by + 30 + q * wrh; ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, p.n, wlw - 6), bx, y + wrh * .65); if (p.base) { ctx.fillStyle = PAL.ink3; ctx.fillRect(WX(p.b) - 1.5, y + 3, 3, wrh - 6); } else { ctx.fillStyle = p.c >= 0 ? PAL.cat[0] : PAL.cat[1]; const a = WX(Math.min(p.a, p.b)), b = WX(Math.max(p.a, p.b)); rr(ctx, a, y + wrh * .22, Math.max(1.5, b - a), wrh * .56, 3); ctx.fill(); } ctx.fillStyle = PAL.ink3; ctx.fillText((p.base ? '' : p.c >= 0 ? '+' : '') + fmt(p.base ? p.b : p.c, 3), bx + bw - 56, y + wrh * .65); });
  const yf = by + 30 + pts.length * wrh; ctx.fillStyle = PAL.ink; ctx.font = `600 14px ${FONT}`; ctx.fillText('Prediction ' + yfmt(P.tgt.dec(m.predict(s.x))), bx, yf + 18);
  return `${TR.type === 'poly' ? 'The polynomial model' : 'The linear model'} predicts ${predText(s)}: the intercept plus each input’s contribution (coefficient × value).${m.se ? ' Whiskers show 95% confidence intervals.' : ' Set λ to 0 to get standard errors and p-values.'}`;
}

/* ---- trees ---- */
function treeRule(nd) { const P = TR.P, g = P.prep.groups[P.prep.src[nd.f]], nm = P.prep.names[nd.f]; if (g.kind === 'cat') return { txt: `${nm}?`, cat: true }; return { txt: `${nm} < ${fmt(P.prep.unscale(nd.f, nd.t), 3)}`, cat: false }; }
function leafText(nd, opt = {}) { const P = TR.P; if (opt.corr) { const lr = TR.model.hp.lr ?? .1, v = nd.value * lr; return P.tgt.task === 'reg' ? `Δ ${v >= 0 ? '+' : ''}${fmt(v * P.tgt.s, 3)}` : `Δ score ${v >= 0 ? '+' : ''}${fmt(v, 3)}`; } if (nd.probs === undefined) return '→ ' + yfmt(P.tgt.dec(nd.value)); const c = U.argmax(nd.probs); return `→ ${P.tgt.classes[c]} ${pct(nd.probs[c])}`; }
function drawTree(ctx, root, box, t, path, opt = {}) {
  const P = TR.P, reg = root.probs === undefined, nodes = []; let leaves = 0, maxD = 0, lim = opt.maxDepth ?? 99;
  (function walk(n, d) { maxD = Math.max(maxD, d); if (n.leaf || d >= lim) { n._x = leaves++; n._cut = !n.leaf; } else { n._cut = false; walk(n.left, d + 1); walk(n.right, d + 1); n._x = (n.left._x + n.right._x) / 2; } n._d = d; nodes.push(n); })(root, 0);
  const colW = (box.w - 16) / Math.max(1, leaves), rowH = Math.min(92, (box.h - 30) / Math.max(1, maxD + .6)), bw = Math.min(150, colW - 8), compact = bw < 92 || rowH < 62, bh = 50, cr = clamp(Math.min(colW * .38, rowH * .3), 4, 12);
  nodes.forEach(n => { n._px = box.x + 8 + (n._x + .5) * colW; n._py = box.y + 8 + (compact ? cr : bh / 2) + n._d * rowH; });
  const on = new Set(path), yr = reg ? (() => { const v = []; (function w(n) { if (n.leaf || n._cut) v.push(n.value ?? 0); else { w(n.left); w(n.right); } })(root); return [Math.min(...v), Math.max(...v)]; })() : null;
  const leafCol = n => reg ? (opt.corr ? divRGB(clamp(n.value / (Math.max(Math.abs(yr[0]), Math.abs(yr[1])) || 1), -1, 1)) : seqRGB(.3 + .7 * (n.value - yr[0]) / ((yr[1] - yr[0]) || 1))) : crgb(U.argmax(n.probs));
  const top = n => n._py - (compact ? cr : bh / 2), bot = n => n._py + (compact ? cr : bh / 2);
  nodes.forEach(n => { if (n.leaf || n._cut) return; const r = treeRule(n); [n.left, n.right].forEach((ch, k) => { const hot = on.has(n) && on.has(ch); ctx.strokeStyle = hot ? PAL.sig : alpha(PAL.ink, .22); ctx.lineWidth = hot ? 3 : 1.5; const y0 = bot(n), y1 = top(ch), ym = (y0 + y1) / 2; ctx.beginPath(); ctx.moveTo(n._px, y0); ctx.bezierCurveTo(n._px, ym, ch._px, ym, ch._px, y1); ctx.stroke(); if (!compact && n._d < 3) { ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.textAlign = 'center'; ctx.fillText(r.cat ? (k ? 'yes' : 'no') : (k ? 'no' : 'yes'), (n._px + ch._px) / 2 + (k ? 12 : -12), ym - 2); ctx.textAlign = 'left'; } }); });
  nodes.forEach(n => {
    const hot = on.has(n), isLeaf = n.leaf || n._cut, txt = isLeaf ? leafText(n, opt) : treeRule(n).txt;
    if (compact) { ctx.beginPath(); ctx.arc(n._px, n._py, cr, 0, 7); ctx.fillStyle = isLeaf ? rgbs(leafCol(n)) : PAL.node; ctx.fill(); ctx.strokeStyle = hot ? PAL.sig : alpha(PAL.ink, .3); ctx.lineWidth = hot ? 3 : 1.2; ctx.stroke(); }
    else { const x0 = n._px - bw / 2, y0 = n._py - bh / 2; if (hot) { ctx.shadowColor = PAL.sig; ctx.shadowBlur = 14; } ctx.fillStyle = PAL.node; rr(ctx, x0, y0, bw, bh, 12); ctx.fill(); ctx.shadowBlur = 0; ctx.strokeStyle = hot ? PAL.sig : isLeaf ? rgbs(leafCol(n)) : alpha(PAL.ink, .16); ctx.lineWidth = hot ? 2.5 : isLeaf ? 2 : 1; rr(ctx, x0, y0, bw, bh, 12); ctx.stroke();
      let l1 = txt, l2 = ''; if (!isLeaf) { const r = treeRule(n); if (r.cat) { l1 = TR.P.prep.names[n.f]; l2 = 'yes / no'; } else { const k = r.txt.lastIndexOf(' < '); l1 = r.txt.slice(0, k); l2 = r.txt.slice(k + 1); } }
      ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink; ctx.fillText(fitText(ctx, l1, bw - 16), x0 + 8, y0 + 19); ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink2; if (l2) ctx.fillText(fitText(ctx, l2, bw - 60), x0 + 8, y0 + 39); ctx.fillStyle = PAL.ink3; ctx.textAlign = 'right'; ctx.fillText(`n ${n.n}`, x0 + bw - 7, y0 + 39); ctx.textAlign = 'left';
      if (!reg && n.counts) { let bx = x0 + 7; const tw = bw - 14, tot = n.counts.reduce((a, b) => a + b, 0) || 1; n.counts.forEach((v, q) => { const w = v / tot * tw; if (w > 1.5) { ctx.fillStyle = ccol(q); ctx.fillRect(bx, y0 + bh - 8, w - 1, 4); } bx += w; }); } }
    if (opt.hits) stageHit.push({ x: n._px - (compact ? cr : bw / 2), y: n._py - (compact ? cr : bh / 2), w: compact ? 2 * cr : bw, h: compact ? 2 * cr : bh, tip: () => `<b>${esc(txt)}</b><br>${n.n} training rows${!isLeaf && n.gain ? '' : ''}` });
  });
  if (path.length > 1 && t != null) { const pts = path.filter(n => n._px != null).map(n => [n._px, n._py]); if (pts.length > 1) { const seg = pts.length - 1, u = frac(t / (800 * seg)) * seg, k = Math.min(seg - 1, Math.floor(u)), f = u - k; glow(ctx, pts[k][0] + (pts[k + 1][0] - pts[k][0]) * f, pts[k][1] + (pts[k + 1][1] - pts[k][1]) * f, 6, PAL.sig, 1); } }
  return { leaves, maxD };
}
function treePath(root, x) { const p = [root]; let n = root; while (!n.leaf) { n = x[n.f] < n.t ? n.left : n.right; p.push(n); } return p; }
function drawTreeStage(ctx, W, H, ft, s) {
  const m = TR.model; drawTree(ctx, m.root, { x: 0, y: 4, w: W, h: H - 8 }, ft, treePath(m.root, s.x), { hits: true });
  if (m.root.leaf && !TR.done) msg(ctx, W, H * 1.6, 'Press Train to grow the first split');
  const path = treePath(m.root, s.x), leaf = path[path.length - 1];
  const steps = path.slice(0, -1).map((n, i) => { const r = treeRule(n), right = path[i + 1] === n.right; return r.cat ? `${esc(TR.P.prep.names[n.f])}: <b>${right ? 'yes' : 'no'}</b>` : `${esc(r.txt)}? <b>${right ? 'no' : 'yes'}</b>`; });
  return `<b>Path:</b> ${steps.join(' → ') || 'root'} → leaf of ${leaf.n} rows predicting ${predText(s)}.`;
}
function drawForest(ctx, W, H, ft, s) {
  const m = TR.model, P = TR.P, reg = P.tgt.task === 'reg'; if (!m.trees.length) { msg(ctx, W, H, 'Press Train to grow the first tree'); return ''; }
  const per = m.perTree(s.x), th = Math.max(120, H * .38);
  if (reg) {
    const v = per.map(z => P.tgt.dec(z)), mean = P.tgt.dec(m.predict(s.x)), lo0 = Math.min(...v, s.actual), hi0 = Math.max(...v, s.actual), pad = (hi0 - lo0) * .1 || 1, lo = lo0 - pad, hi = hi0 + pad, X = q => 30 + (q - lo) / (hi - lo) * (W - 60);
    ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fitText(ctx, `Each of the ${v.length} trees’ prediction for this row`, W - 24), 12, 20);
    const base = th - 30, bins = {}; v.forEach((q, i) => { const b = Math.round(X(q) / 7); bins[b] = (bins[b] || 0) + 1; const yy = base - (bins[b] - 1) * 7; ctx.fillStyle = alpha(PAL.ink3, .85); ctx.beginPath(); ctx.arc(b * 7, Math.max(34, yy), 3, 0, 7); ctx.fill(); });
    ctx.strokeStyle = PAL.axis; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(30, base + 6); ctx.lineTo(W - 30, base + 6); ctx.stroke();
    ctx.strokeStyle = PAL.cat[0]; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.moveTo(X(mean), 30); ctx.lineTo(X(mean), base + 10); ctx.stroke(); ctx.strokeStyle = PAL.ink; ctx.setLineDash([6, 4]); ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(X(s.actual), 30); ctx.lineTo(X(s.actual), base + 10); ctx.stroke(); ctx.setLineDash([]);
    chipText(ctx, 'average ' + yfmt(mean), X(mean), base + 26, 'center'); ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fmt(lo0, 3), 30, base + 44); ctx.textAlign = 'right'; ctx.fillText(fmt(hi0, 3), W - 30, base + 44); ctx.textAlign = 'left';
  } else { const pr = m.predict(s.x), votes = Array(P.tgt.k).fill(0); per.forEach(p => votes[U.argmax(p)]++); voteBars(ctx, 12, 20, W - 24, votes.map(v => v / per.length), P.tgt.classes, `Votes of the ${per.length} trees`, U.argmax(pr)); }
  ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fitText(ctx, `Newest tree (number ${m.trees.length}), first 4 levels`, W - 24), 12, th + 44);
  const last = m.trees[m.trees.length - 1]; drawTree(ctx, last.root, { x: 0, y: th + 52, w: W, h: H - th - 58 }, ft, treePath(last.root, s.x), { maxDepth: 4 });
  const sd = reg ? m.spread(s.x) : null;
  return reg ? `The forest averages ${per.length} trees: ${predText(s)}. The spread of the dots (standard deviation ${fmt(sd * P.tgt.s, 3)}) is a rough measure of uncertainty for this row.` : `${per.length} trees vote; the forest predicts ${predText(s)}.`;
}
function drawBoost(ctx, W, H, ft, s) {
  const m = TR.model, P = TR.P, reg = P.tgt.task === 'reg', st = m.staged(s.x), th = Math.max(140, H * .42);
  const vals = st.map(o => reg ? P.tgt.dec(o) : o[s.actual]), tgt = reg ? s.actual : 1, lo0 = Math.min(...vals, tgt), hi0 = Math.max(...vals, tgt), pad = (hi0 - lo0) * .1 || .05, lo = reg ? lo0 - pad : 0, hi = reg ? hi0 + pad : 1;
  const ml = 50, X = i => ml + i / Math.max(1, vals.length - 1) * (W - ml - 20), Y = v => 30 + (1 - (v - lo) / (hi - lo)) * (th - 60);
  ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fitText(ctx, reg ? 'Prediction for this row after each boosting round' : `Probability of the true class (${P.tgt.classes[s.actual]}) after each round`, W - 24), 12, 18);
  ctx.strokeStyle = PAL.grid; ctx.lineWidth = 1; ctx.font = `13px ${FONT}`; ctx.textAlign = 'right'; niceTicks(lo, hi, 3).forEach(v => { const y = Y(v); if (y < 26 || y > th - 26) return; ctx.beginPath(); ctx.moveTo(ml, y); ctx.lineTo(W - 20, y); ctx.stroke(); ctx.fillText(reg ? fmt(v, 3) : pct(v), ml - 5, y + 4); }); ctx.textAlign = 'left';
  ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5; ctx.setLineDash([6, 4]); ctx.beginPath(); ctx.moveTo(ml, Y(tgt)); ctx.lineTo(W - 20, Y(tgt)); ctx.stroke(); ctx.setLineDash([]);
  ctx.strokeStyle = PAL.cat[0]; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.beginPath(); vals.forEach((v, i) => i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))); ctx.stroke();
  glow(ctx, X(vals.length - 1), Y(vals[vals.length - 1]), 4, PAL.cat[0], 1); ctx.fillStyle = PAL.ink3; ctx.fillText('start', ml, th - 14); ctx.textAlign = 'right'; ctx.fillText(`round ${vals.length - 1}`, W - 20, th - 14); ctx.textAlign = 'left';
  if (m.rounds.length) { ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fitText(ctx, `Newest correction tree (round ${m.rounds.length}); leaves are corrections, not predictions`, W - 24), 12, th + 20); const last = m.rounds[m.rounds.length - 1][0], save = P.tgt.dec; drawTree(ctx, last.root, { x: 0, y: th + 28, w: W, h: H - th - 34 }, ft, treePath(last.root, s.x), { maxDepth: 4, corr: true }); }
  else msg(ctx, W, H * 1.4, 'Press Train to add the first tree');
  return reg ? `Starting from the average, each small tree nudges the prediction. After ${m.rounds.length} rounds it reads ${predText(s)}.` : `Each round adds a tree that corrects the class scores. After ${m.rounds.length} rounds: ${predText(s)}.`;
}
/* ---- k-NN ---- */
function pca2(X) { const d = X[0].length, n = X.length, m = Array(d).fill(0); X.forEach(x => x.forEach((v, j) => m[j] += v / n)); const C = Array.from({ length: d }, () => new Float64Array(d)); X.forEach(x => { for (let i = 0; i < d; i++) { const a = x[i] - m[i]; for (let j = 0; j < d; j++) C[i][j] += a * (x[j] - m[j]) / n; } }); const V = []; const r = U.rng(3); for (let c = 0; c < Math.min(2, d); c++) { let v = Array.from({ length: d }, () => r() - .5); for (let it = 0; it < 100; it++) { const w = C.map(row => row.reduce((a, b, j) => a + b * v[j], 0)), nn = Math.hypot(...w) || 1; v = w.map(q => q / nn); } V.push(v); const lam = C.map(row => row.reduce((a, b, j) => a + b * v[j], 0)).reduce((a, b, j) => a + b * v[j], 0); for (let i = 0; i < d; i++) for (let j = 0; j < d; j++) C[i][j] -= lam * v[i] * v[j]; } if (V.length < 2) V.push(Array(d).fill(0)); return x => V.map(v => v.reduce((a, b, j) => a + b * (x[j] - m[j]), 0)); }
function drawKNN(ctx, W, H, ft, s) {
  const m = TR.model, P = TR.P, reg = P.tgt.task === 'reg'; if (!KN) KN = pca2(P.tr.X);
  const K = Math.min(m.hp.k || 5, P.tr.X.length), all = P.tr.X.map((x, i) => ({ i, d: m.dist(s.x, x) })).sort((a, b) => a.d - b.d), show = all.slice(0, Math.min(all.length, K * 2 + 10)), dRef = show[show.length - 1].d || 1;
  const listW = W > 640 ? 230 : 0, cx = (W - listW) / 2, cy = H / 2, R = Math.max(40, Math.min((W - listW) / 2 - 30, H / 2 - 30)), p0 = KN(s.x), rk = show[K - 1].d / dRef * R;
  const ys = P.tr.y, ylo = reg ? Math.min(...ys) : 0, yhi = reg ? Math.max(...ys) : 1, colOf = i => reg ? rgbs(seqRGB(.3 + .7 * (ys[i] - ylo) / ((yhi - ylo) || 1))) : ccol(ys[i]);
  ctx.strokeStyle = alpha(PAL.ink, .1); ctx.lineWidth = 1; [.33, .66, 1].forEach(f => { ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, 7); ctx.stroke(); });
  ctx.setLineDash([6, 5]); ctx.strokeStyle = PAL.sig; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(cx, cy, rk, 0, 7); ctx.stroke(); ctx.setLineDash([]);
  const pulse = frac(ft / 1800); if (!RM) { ctx.globalAlpha = 1 - pulse; ctx.beginPath(); ctx.arc(cx, cy, rk * pulse, 0, 7); ctx.stroke(); ctx.globalAlpha = 1; }
  show.forEach(({ i, d }, q) => { const p = KN(P.tr.X[i]); let ang = Math.atan2(-(p[1] - p0[1]), p[0] - p0[0]); if (!Number.isFinite(ang) || (p[0] === p0[0] && p[1] === p0[1])) ang = q * 2.4; const x = cx + Math.cos(ang) * d / dRef * R, y = cy + Math.sin(ang) * d / dRef * R, inK = q < K;
    if (inK) { ctx.strokeStyle = colOf(i); ctx.globalAlpha = .7; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(x, y); ctx.stroke(); ctx.globalAlpha = 1; const f = frac(ft / 1400 + q * .21); glow(ctx, x + (cx - x) * f, y + (cy - y) * f, 2.3, colOf(i), .9); }
    ctx.globalAlpha = inK ? 1 : .3; ctx.fillStyle = colOf(i); ctx.beginPath(); ctx.arc(x, y, inK ? 7 : 4.5, 0, 7); ctx.fill(); ctx.strokeStyle = PAL.surf; ctx.lineWidth = 2; ctx.stroke(); ctx.globalAlpha = 1;
    stageHit.push({ x: x - 7, y: y - 7, w: 14, h: 14, tip: () => `<b>Row ${P.sp.tr[i] + 1}${inK ? '' : ' (outside k)'}</b><br>distance ${fmt(d, 3)}<br>${reg ? esc(tname()) + ' ' + yfmt(P.tgt.dec(ys[i])) : 'class ' + esc(P.tgt.classes[ys[i]])}` }); });
  glow(ctx, cx, cy, 8, PAL.sig, 1); chipText(ctx, `k = ${K}`, cx, cy - rk - 12, 'center');
  if (listW) { const x0 = W - listW + 10; ctx.font = `600 13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText('Neighbours (training rows)', x0, 22); show.slice(0, K).slice(0, 14).forEach(({ i, d }, q) => { const y = 46 + q * 22; ctx.fillStyle = colOf(i); ctx.beginPath(); ctx.arc(x0 + 5, y - 4, 5, 0, 7); ctx.fill(); ctx.fillStyle = PAL.ink; ctx.font = `13px ${FONT}`; ctx.fillText(`Row ${P.sp.tr[i] + 1}`, x0 + 16, y); ctx.fillStyle = PAL.ink3; ctx.fillText(reg ? yfmt(P.tgt.dec(ys[i])) : fitText(ctx, P.tgt.classes[ys[i]], 80), x0 + 90, y); ctx.fillText('d ' + fmt(d, 2), x0 + 170, y); }); }
  return `The ${K} closest training rows (by ${m.hp.metric} distance on the scaled inputs) ${reg ? 'are averaged' : 'vote'}${m.hp.weights === 'distance' ? ', nearer rows counting more' : ''}: ${predText(s)}. Directions on the dial come from a 2-D projection of the inputs; distances are exact.`;
}
/* ---- Gaussian process ---- */
function drawGP(ctx, W, H, s) {
  const m = TR.model, P = TR.P; if (!m.L) { msg(ctx, W, H, 'Press Train to fit the Gaussian process'); return ''; }
  const nums = P.prep.groups.filter(g => g.kind === 'num'); if (!nums.length) { msg(ctx, W, H, 'No numeric input to slice along'); return ''; }
  const imp = nums.map(g => Math.abs(U.pearson(P.tr.X.map(x => x[g.start]), P.tr.y)) || 0), gi = TR.gpSlice ?? nums[imp.indexOf(Math.max(...imp))].start, g = P.prep.groups[P.prep.src[gi]];
  const xs = P.tr.X.map(x => x[gi]), lo = Math.min(...xs), hi = Math.max(...xs), N = 70, grid = Array.from({ length: N }, (_, q) => lo + (hi - lo) * q / (N - 1));
  const mu = [], up = [], dn = []; grid.forEach(v => { const x = s.x.slice(); x[gi] = v; const z = m.predict(x), sd = m.sd(x); mu.push(P.tgt.dec(z)); up.push(P.tgt.dec(z + 1.96 * sd)); dn.push(P.tgt.dec(z - 1.96 * sd)); });
  const pts = P.tr.X.map((x, i) => [P.prep.unscale(gi, x[gi]), P.tgt.dec(P.tr.y[i])]), vals = [...up, ...dn, ...pts.map(p => p[1])], ylo = Math.min(...vals), yhi = Math.max(...vals), ux = grid.map(v => P.prep.unscale(gi, v));
  const { X, Y } = axes(ctx, W, H - 24, { l: 56, r: 16, t: 26, b: 26 }, [ux[0], ux[N - 1]], [ylo, yhi], P.prep.names[gi], tname());
  ctx.fillStyle = alpha(PAL.ink, .2); pts.forEach(p => { ctx.beginPath(); ctx.arc(X(p[0]), Y(p[1]), 2.6, 0, 7); ctx.fill(); });
  ctx.fillStyle = alpha(PAL.cat[0], .22); ctx.beginPath(); ux.forEach((v, q) => q ? ctx.lineTo(X(v), Y(up[q])) : ctx.moveTo(X(v), Y(up[q]))); for (let q = N - 1; q >= 0; q--) ctx.lineTo(X(ux[q]), Y(dn[q])); ctx.fill();
  ctx.strokeStyle = PAL.cat[0]; ctx.lineWidth = 2.5; ctx.lineJoin = 'round'; ctx.beginPath(); ux.forEach((v, q) => q ? ctx.lineTo(X(v), Y(mu[q])) : ctx.moveTo(X(v), Y(mu[q]))); ctx.stroke();
  const sxv = P.prep.unscale(gi, s.x[gi]), sp = P.tgt.dec(m.predict(s.x)); glow(ctx, X(sxv), Y(sp), 6, PAL.sig, 1); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(sxv), Y(s.actual), 5, 0, 7); ctx.stroke();
  ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3; ctx.fillText(fitText(ctx, `Length scale ${fmt(m.l, 3)} · noise ${fmt(m.sn, 3)} · signal variance ${fmt(m.sf2, 3)} · log marginal likelihood ${fmt(m.ll, 4)}${m.capped ? ' · fitted on 1,500 random rows' : ''}`, W - 24), 12, H - 6);
  stageHit.push({ x: 0, y: 0, w: W, h: 30, tip: () => 'Click to slice along the next numeric input' }); TR.gpNums = nums.map(q => q.start);
  return `Slice through this row along <b>${esc(P.prep.names[gi])}</b> (other inputs fixed at the row’s values). The band is the 95% predictive interval; it widens away from the training data. Prediction ${predText(s)} (white ring: actual). Click the plot to slice along another input.`;
}
/* ---- naive Bayes ---- */
function drawNB(ctx, W, H, s) {
  const m = TR.model, P = TR.P; if (!m.mu) { msg(ctx, W, H, 'Press Train to fit the class distributions'); return ''; }
  const nums = P.prep.groups.filter(g => g.kind === 'num').slice(0, 7).map(g => g.start), k = P.tgt.k, barsH = 24 + k * 21, rh = (H - barsH - 20) / Math.max(1, nums.length), lw = Math.min(150, W * .25), x0 = lw, x1 = W - 14;
  nums.forEach((j, q) => {
    const y0 = 8 + q * rh, yb = y0 + rh - 6, xs = P.tr.X.map(x => x[j]), lo = Math.min(...xs) - .3, hi = Math.max(...xs) + .3, X = v => x0 + (v - lo) / (hi - lo) * (x1 - x0), pdf = (c, v) => Math.exp(m.logLik(c, j, v)); let mx = 1e-9; for (let c = 0; c < k; c++) mx = Math.max(mx, pdf(c, m.mu[c][j]));
    ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, P.prep.names[j], lw - 8), 6, y0 + rh / 2 + 4); ctx.strokeStyle = PAL.axis; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x0, yb); ctx.lineTo(x1, yb); ctx.stroke();
    for (let c = 0; c < k; c++) { ctx.beginPath(); for (let q2 = 0; q2 <= 80; q2++) { const v = lo + (hi - lo) * q2 / 80, yy = yb - pdf(c, v) / mx * (rh - 12); q2 ? ctx.lineTo(X(v), yy) : ctx.moveTo(X(v), yy); } ctx.strokeStyle = ccol(c); ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke(); }
    const vx = X(clamp(s.x[j], lo, hi)); ctx.strokeStyle = PAL.sig; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(vx, y0 + 2); ctx.lineTo(vx, yb); ctx.stroke();
  });
  const pr = m.predict(s.x); voteBars(ctx, 12, H - barsH + 6, W - 24, pr, P.tgt.classes, 'Posterior probability for this row', U.argmax(pr));
  return `Each curve is one class’s Gaussian for that input; the amber line marks this row. Multiplying the heights across inputs (and the class prior) gives ${predText(s)}.`;
}
$('#stage').addEventListener('pointermove', e => { const b = e.target.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, h = stageHit.find(q => x >= q.x - 3 && x <= q.x + q.w + 3 && y >= q.y - 3 && y <= q.y + q.h + 3); if (h) showTip(h.tip(), e.clientX, e.clientY); else hideTip(); });
$('#stage').addEventListener('pointerleave', hideTip);
$('#stage').addEventListener('click', () => { if (TR && TR.type === 'gp' && TR.gpNums && TR.gpNums.length > 1) { const i = TR.gpNums.indexOf(TR.gpSlice ?? -1); TR.gpSlice = TR.gpNums[(i + 1) % TR.gpNums.length]; } });
