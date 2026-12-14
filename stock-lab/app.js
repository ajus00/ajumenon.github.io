/* Stock Lab page logic. Needs engine.js (global SL). */
{
const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (x, d = 2) => Number.isFinite(x) ? new Intl.NumberFormat('en', { minimumFractionDigits: d, maximumFractionDigits: d }).format(x) : '—';
const px = x => fmt(x, Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 100 ? 1 : 2);
const pct = (x, d = 0) => Number.isFinite(x) ? (x > 0 ? '+' : x < 0 ? '−' : '') + fmt(Math.abs(x) * 100, d) + ' %' : '—';
const big = x => !Number.isFinite(x) ? '—' : Math.abs(x) >= 1e6 ? fmt(x / 1e6, 2) + ' M' : fmt(x, 0);
const num = v => { const t = String(v).trim().replace(/\s/g, '').replace(',', '.'); if (t === '') return null; const n = Number(t); return Number.isFinite(n) ? n : NaN; };
const set = (q, t) => { $(q).textContent = t; };

/* ---------- state ---------- */
const KEY = 'stock-lab-v1' /* keep keys stable: saved figures and notes load from them */, DKEY = 'stock-lab-data-v1';
const D = { src: 'sample', sample: 'uptrend', range: 252, symbol: '', tdKey: '', avKey: '', f: {}, th: {}, notes: [], plan: { account: 100000, risk: 1 }, comp: { save: 1000, years: 50 }, rule: 'above50', topic: 'Investing', tag: 'Lesson' };
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch {} };
let s = { ...D, ...(load(KEY) || {}) };
s.plan = { ...D.plan, ...s.plan }; s.comp = { ...D.comp, ...s.comp };
const SAMPLES = {
  uptrend: { name: 'Sample A, rising', f: { eps: 5.4, epsG: 11, revG: 8, roe: 19, fcf: 4.9, gm: 44, om: 19, ic: 11, dy: 1.6, pb: 3.3, g1: 10, g2: 5, gt: 2.5, r: 9 } },
  topping: { name: 'Sample B, rolling over', f: { eps: 4.1, epsG: 3, revG: 2, roe: 9, fcf: 2.6, gm: 27, om: 9, ic: 2.4, dy: 3.4, pb: 2.6, g1: 3, g2: 2, gt: 2, r: 9 } },
  basing: { name: 'Sample C, trying to base', f: { eps: 10.4, epsG: 10, revG: 6, roe: 17, fcf: 9.1, gm: 33, om: 16, ic: 6, dy: 3.2, pb: 1.8, g1: 8, g2: 4, gt: 2.5, r: 9 } }
};
const FDEF = { g1: 6, g2: 3, gt: 2.5, r: 9 };
let bars = [], A = null, hoverI = -1, planP = { entry: null, stop: null, target: null };
const isSample = () => s.src === 'sample';
const skey = () => isSample() ? 'sample:' + s.sample : (s.symbol || 'untitled').trim().toLowerCase();
const F = () => { const k = skey(); if (!s.f[k]) s.f[k] = isSample() ? { ...SAMPLES[s.sample].f } : { ...FDEF }; return s.f[k]; };
const TH = () => { const k = skey(); if (!s.th[k]) s.th[k] = { text: '', moat: [], yn: [], t: 0 }; return s.th[k]; };
const title = () => isSample() ? SAMPLES[s.sample].name : (s.symbol.trim() || 'Untitled');

function seg(id, get, put) {
  const el = $(id), sync = () => { for (const b of el.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.v === String(get()))); };
  el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; put(b.dataset.v); sync(); save(); });
  sync(); return sync;
}

/* ---------- data loading ---------- */
function useBars(b, keep) {
  bars = b; A = SL.analyse(bars); hoverI = -1;
  F().price = +A.px.toFixed(2);
  if (keep) { try { localStorage.setItem(DKEY, JSON.stringify({ symbol: s.symbol, src: s.src, bars: bars.slice(-1500) })); } catch {} }
  const near = A.patterns.main.find(p => p.active && A.N - 1 - p.bi <= 40);
  planP = suggestPlan(near);
  fillFund(); fillThesis(); fillPlan(); renderAll(); save();
}
function showSrc() { for (const k of ['sample', 'csv', 'live']) $('#p-' + k).hidden = s.src !== k; $('#symbol').disabled = isSample(); $('#symbol').value = isSample() ? SAMPLES[s.sample].name : s.symbol; }
function loadSample() { useBars(SL.sample(s.sample), false); }
seg('#src', () => s.src, v => {
  s.src = v; showSrc();
  if (v === 'sample') return loadSample();
  const d = load(DKEY);
  if (d && d.bars && d.src === v) { s.symbol = s.symbol || d.symbol || ''; showSrc(); useBars(d.bars, false); }
});
const syncSample = seg('#samples', () => s.sample, v => { s.sample = v; showSrc(); loadSample(); });
$('#symbol').addEventListener('change', e => { if (isSample()) return; s.symbol = e.target.value.trim().slice(0, 40); F().price = A ? +A.px.toFixed(2) : null; fillFund(); fillThesis(); renderAll(); save(); });
function readCSV(text) {
  const m = $('#csvmsg');
  try { const b = SL.parseCSV(text); if (!s.symbol) s.symbol = 'My stock'; showSrc(); useBars(b, true); m.className = 'msg grow'; m.textContent = 'Read ' + b.length + ' daily bars, ' + b[0].d + ' to ' + b[b.length - 1].d + '.' + (b.length < 250 ? ' Fewer than 250, so the 200-day average is left out.' : ''); }
  catch (e) { m.className = 'msg grow err'; m.textContent = e.message; }
}
$('#loadcsv').addEventListener('click', () => readCSV($('#csv').value));
$('#file').addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; if (!s.symbol || s.symbol === 'My stock') s.symbol = f.name.replace(/\.[^.]+$/, '').slice(0, 40); const r = new FileReader(); r.onload = () => readCSV(String(r.result)); r.readAsText(f); e.target.value = ''; });
$('#tdkey').value = s.tdKey; $('#avkey').value = s.avKey;
$('#tdkey').addEventListener('change', e => { s.tdKey = e.target.value.trim(); save(); });
$('#avkey').addEventListener('change', e => { s.avKey = e.target.value.trim(); save(); });
$('#loadlive').addEventListener('click', async () => {
  const m = $('#livemsg'), t = $('#ticker').value.trim().toUpperCase(), k = $('#tdkey').value.trim(), say = (x, err) => { m.className = 'msg' + (err ? ' err' : ''); m.textContent = x; };
  if (!t) return say('Enter a ticker, for example VLO.', true); if (!k) return say('Enter your Twelve Data key first.', true);
  s.tdKey = k; say('Fetching ' + t + '…');
  try {
    const r = await fetch('https://api.twelvedata.com/time_series?interval=1day&outputsize=750&order=ASC&symbol=' + encodeURIComponent(t) + '&apikey=' + encodeURIComponent(k));
    const j = await r.json();
    if (!j.values) return say(j.message ? 'Twelve Data: ' + j.message : 'No prices came back for ' + t + '.', true);
    const b = j.values.map(v => ({ d: v.datetime.slice(0, 10), o: +v.open, h: +v.high, l: +v.low, c: +v.close, v: +v.volume || 0 })).filter(v => v.c > 0);
    if (b.length < 30) return say('Only ' + b.length + ' bars came back.', true);
    s.symbol = t; showSrc(); useBars(b, true); say('Loaded ' + b.length + ' daily bars for ' + t + ' to ' + b[b.length - 1].d + '.');
  } catch { say('Could not reach Twelve Data from this page. A preview blocks outside requests; on the published site this works. You can paste a CSV instead.', true); }
});
$('#loadav').addEventListener('click', async () => {
  const m = $('#avmsg'), t = ($('#ticker').value.trim() || s.symbol).toUpperCase(), k = $('#avkey').value.trim(), say = (x, err) => { m.className = 'msg' + (err ? ' err' : ''); m.textContent = x; };
  if (isSample() || !t) return say('Load a US ticker first.', true); if (!k) return say('Enter your Alpha Vantage key first.', true);
  s.avKey = k; say('Fetching figures for ' + t + '…');
  try {
    const j = await (await fetch('https://www.alphavantage.co/query?function=OVERVIEW&symbol=' + encodeURIComponent(t) + '&apikey=' + encodeURIComponent(k))).json();
    if (!j.Symbol) return say(j.Note || j.Information || 'No figures came back for ' + t + '.', true);
    const f = F(), n = x => { const v = parseFloat(x); return Number.isFinite(v) ? v : null; }, p100 = x => { const v = n(x); return v == null ? null : +(v * 100).toFixed(2); };
    const put = (key, v) => { if (v != null) f[key] = v; };
    put('eps', n(j.EPS)); put('roe', p100(j.ReturnOnEquityTTM)); put('om', p100(j.OperatingMarginTTM)); put('dy', p100(j.DividendYield)); put('pb', n(j.PriceToBookRatio));
    const gp = n(j.GrossProfitTTM), rev = n(j.RevenueTTM); if (gp && rev) f.gm = +(gp / rev * 100).toFixed(1);
    fillFund(); renderValue(); renderSummary(); save(); say('Filled what Alpha Vantage reports for ' + (j.Name || t) + '. Check each figure against the annual report, and add the growth rates yourself.');
  } catch { say('Could not reach Alpha Vantage from this page. A preview blocks outside requests; on the published site this works.', true); }
});

/* ---------- chart ---------- */
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const probe = document.createElement('span'); probe.hidden = true; document.body.append(probe);
function palette() { const o = {}; for (const k of ['ink', 'ink-2', 'ink-3', 'line', 'good', 'bad', 'warn', 'accent', 'surface', 'well']) { probe.style.color = 'var(--' + k + ')'; o[k] = getComputedStyle(probe).color; } return o; }
function canvas(wrap, cv) { const W = wrap.clientWidth, H = wrap.clientHeight, r = window.devicePixelRatio || 1; cv.width = Math.round(W * r); cv.height = Math.round(H * r); const c = cv.getContext('2d'); c.setTransform(r, 0, 0, r, 0, 0); c.clearRect(0, 0, W, H); c.font = '13px ' + css('--font'); c.textBaseline = 'middle'; return { c, W, H }; }
let geo = null;
function drawChart() {
  if (!A) return;
  const { c, W, H } = canvas($('#cvwrap'), $('#cv')), P = palette(), N = A.N, n = s.range ? Math.min(+s.range, N) : N, i0 = N - n;
  const axW = 60, padT = 10, xb = 24, pw = W - axW, step = pw / (n + 4), X = i => (i - i0 + .5) * step;
  const tot = H - xb - padT, hP = tot * .62, hV = tot * .12, hR = tot * .2, gap = tot * .03, yV = padT + hP + gap, yR = yV + hV + gap;
  const view = bars.slice(i0); let lo = Math.min(...view.map(b => b.l)), hi = Math.max(...view.map(b => b.h));
  for (const p of A.patterns.main) if (p.active && N - 1 - p.bi <= 40 && Math.abs(p.target - A.px) / A.px < .25) { lo = Math.min(lo, p.target); hi = Math.max(hi, p.target); }
  const padY = (hi - lo) * .06; lo -= padY; hi += padY;
  const Y = v => padT + (hi - v) / (hi - lo) * hP;
  geo = { i0, n, step, pw, padT, hP };
  c.lineWidth = 1; c.strokeStyle = P.line; c.fillStyle = P['ink-3'];
  const stepY = niceStep((hi - lo) / 5);
  const lvAll = [...A.levels.support, ...A.levels.resistance].filter(l => Math.abs(Y(l.p) - Y(A.px)) > 20), boxed = [A.px, ...lvAll.map(l => l.p)];
  for (let v = Math.ceil(lo / stepY) * stepY; v < hi; v += stepY) { c.beginPath(); c.moveTo(0, Y(v) + .5); c.lineTo(pw, Y(v) + .5); c.stroke(); c.textAlign = 'left'; if (!boxed.some(q => Math.abs(Y(q) - Y(v)) < 22)) c.fillText(px(v), pw + 8, Y(v)); }
  let lastM = '', lastX = -99; c.textAlign = 'left';
  for (let i = i0; i < N; i++) { const m = bars[i].d.slice(0, 7); if (m !== lastM) { lastM = m; if (i > i0 && X(i) - lastX > 64 && X(i) < pw - 30) { lastX = X(i); c.fillStyle = P['ink-3']; c.fillText(new Date(bars[i].d + 'T00:00:00Z').toLocaleDateString('en', { month: 'short', year: m.endsWith('-01') || lastX < 80 ? '2-digit' : undefined, timeZone: 'UTC' }), X(i), H - xb / 2); c.strokeStyle = P.line; c.beginPath(); c.moveTo(X(i) + .5, padT); c.lineTo(X(i) + .5, yR + hR); c.stroke(); } } }
  const vmax = Math.max(...view.map(b => b.v), 1), bw = Math.max(1, Math.min(14, step * .66));
  for (let i = i0; i < N; i++) { const b = bars[i], up = b.c >= b.o, col = up ? P.good : P.bad, x = X(i);
    c.globalAlpha = .45; c.fillStyle = col; const vh = b.v / vmax * hV; c.fillRect(x - bw / 2, yV + hV - vh, bw, vh); c.globalAlpha = 1;
    c.strokeStyle = col; c.beginPath(); c.moveTo(Math.round(x) + .5, Y(b.h)); c.lineTo(Math.round(x) + .5, Y(b.l)); c.stroke();
    const y1 = Y(Math.max(b.o, b.c)), y2 = Y(Math.min(b.o, b.c)); c.fillRect(x - bw / 2, y1, bw, Math.max(1, y2 - y1)); }
  c.save(); c.beginPath(); c.rect(0, padT, pw, hP); c.clip();
  const ln = (arr, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); let on = false; for (let i = i0; i < N; i++) { if (arr[i] == null) continue; on ? c.lineTo(X(i), Y(arr[i])) : c.moveTo(X(i), Y(arr[i])); on = true; } c.stroke(); };
  ln(A.s20, P['ink-3'], 1.25); ln(A.s50, P.accent, 2); ln(A.s200, P.warn, 2);
  c.setLineDash([5, 4]); c.lineWidth = 1.25; c.strokeStyle = P['ink-2'];
  const lv = [...A.levels.support, ...A.levels.resistance];
  for (const l of lv) { c.beginPath(); c.moveTo(0, Y(l.p)); c.lineTo(pw, Y(l.p)); c.stroke(); }
  c.setLineDash([]);
  for (const p of A.patterns.main) {
    c.strokeStyle = P.ink; c.lineWidth = 2;
    for (const [a, b, d, e] of p.lines) { c.beginPath(); c.moveTo(X(a), Y(b)); c.lineTo(X(d), Y(e)); c.stroke(); }
    c.fillStyle = P.surface; for (const m of p.marks) { if (m.i < i0) continue; c.beginPath(); c.arc(X(m.i), Y(m.p), 4, 0, 7); c.fill(); c.stroke(); }
    const [a, b] = p.lines[0], lx = Math.max(X(Math.max(a, i0)) + 6, 6), up = p.lines[0][1] >= (p.lines[1] ? p.lines[1][1] : -1);
    c.fillStyle = P.ink; c.textAlign = 'left'; c.font = '600 13px ' + css('--font'); c.fillText(p.name, Math.max(6, Math.min(lx, pw - c.measureText(p.name).width - 8)), Math.max(padT + 10, Y(a < i0 ? p.lines[0][1] + (p.lines[0][3] - p.lines[0][1]) * (i0 - a) / (p.lines[0][2] - a) : b) + (up ? -12 : 14))); c.font = '13px ' + css('--font');
    if (p.active && N - 1 - p.bi <= 40) { const col = p.dir > 0 ? P.good : P.bad; c.strokeStyle = col; c.setLineDash([2, 4]); c.beginPath(); c.moveTo(X(Math.max(p.bi, i0)), Y(p.target)); c.lineTo(pw, Y(p.target)); c.stroke(); c.setLineDash([]); c.fillStyle = col; c.textAlign = 'right'; c.fillText('Target ' + px(p.target), pw - 8, Y(p.target) + (p.dir > 0 ? 12 : -12)); }
  }
  for (const k of A.candles) { if (k.i < i0 || !k.dir || (k.status !== 'confirmed' && k.status !== 'pending')) continue; const x = X(k.i), up = k.dir > 0, y = up ? Y(bars[k.i].l) + 8 : Y(bars[k.i].h) - 8, d = up ? 7 : -7;
    c.beginPath(); c.moveTo(x, y); c.lineTo(x - 5, y + d); c.lineTo(x + 5, y + d); c.closePath(); c.strokeStyle = c.fillStyle = up ? P.good : P.bad; c.lineWidth = 1.5; k.status === 'confirmed' ? c.fill() : c.stroke(); }
  c.restore();
  c.textAlign = 'left'; for (const l of lvAll) { const y = Y(l.p); if (y < padT || y > padT + hP) continue; c.fillStyle = P.well; c.fillRect(pw + 2, y - 10, axW - 4, 20); c.fillStyle = P.ink; c.fillText(px(l.p), pw + 8, y); }
  { const y = Y(A.px); c.fillStyle = P.ink; c.fillRect(pw + 2, y - 10, axW - 4, 20); c.fillStyle = P.surface; c.fillText(px(A.px), pw + 8, y); }
  const yr = v => yR + (100 - v) / 100 * hR; c.lineWidth = 1;
  for (const v of [30, 70]) { c.strokeStyle = P.line; c.beginPath(); c.moveTo(0, yr(v) + .5); c.lineTo(pw, yr(v) + .5); c.stroke(); c.fillStyle = P['ink-3']; c.fillText(String(v), pw + 8, yr(v)); }
  c.strokeStyle = P.ink; c.lineWidth = 1.5; c.beginPath(); let on = false; for (let i = i0; i < N; i++) { if (A.rsi[i] == null) continue; on ? c.lineTo(X(i), yr(A.rsi[i])) : c.moveTo(X(i), yr(A.rsi[i])); on = true; } c.stroke();
  c.fillStyle = P['ink-3']; c.fillText('Volume', 4, yV + 8); c.fillText('RSI', 4, yR + 8);
  if (hoverI >= i0) { const x = Math.round(X(hoverI)) + .5; c.strokeStyle = P['ink-3']; c.lineWidth = 1; c.beginPath(); c.moveTo(x, padT); c.lineTo(x, yR + hR); c.stroke(); }
  const b = bars[hoverI >= 0 ? hoverI : N - 1], r = A.rsi[hoverI >= 0 ? hoverI : N - 1];
  set('#hover', b.d + '   open ' + px(b.o) + '   high ' + px(b.h) + '   low ' + px(b.l) + '   close ' + px(b.c) + (b.v ? '   volume ' + big(b.v) : '') + (r != null ? '   RSI ' + fmt(r, 0) : ''));
}
function niceStep(x) { const p = 10 ** Math.floor(Math.log10(x)), f = x / p; return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p; }
function hoverAt(e) { if (!geo) return; const r = $('#cv').getBoundingClientRect(), i = Math.floor((e.clientX - r.left) / geo.step) + geo.i0; hoverI = i >= geo.i0 && i < A.N ? i : -1; drawChart(); }
$('#cv').addEventListener('pointermove', hoverAt); $('#cv').addEventListener('pointerdown', hoverAt);
$('#cv').addEventListener('pointerleave', () => { hoverI = -1; drawChart(); });
seg('#range', () => s.range, v => { s.range = +v; hoverI = -1; drawChart(); });

/* ---------- technical read ---------- */
const chip = (t, k) => '<span class="chip' + (k ? ' ' + k : '') + '">' + esc(t) + '</span>';
function renderHead() {
  const N = A.N, b = bars[N - 1], ch = b.c / bars[N - 2].c - 1;
  set('#cname', title()); set('#cpx', px(b.c)); const c = $('#cchg'); c.textContent = pct(ch, 2); c.className = ch >= 0 ? 'up' : 'down';
  set('#cspan', N + ' bars, ' + bars[0].d + ' to ' + b.d);
  set('#score', (A.score > 0 ? '+' : A.score < 0 ? '−' : '') + Math.abs(A.score)); set('#slabel', A.label); $('#meter').style.setProperty('--x', (A.score + 100) / 2 + '%');
  set('#m-trend', A.trend.dir > 0 ? 'Up' : A.trend.dir < 0 ? 'Down' : 'None'); set('#m-rsi', fmt(A.rsi[N - 1], 0)); set('#m-adx', fmt(A.adx.adx[N - 1], 0)); set('#m-atr', fmt(A.atrPct * 100, 1) + ' %');
}
function renderTech() {
  $('#signals').innerHTML = A.signals.map(g => '<div class="sig"><span>' + esc(g.name) + '</span><div class="dv"><i class="' + (g.score >= 0 ? 'pos' : 'neg') + '" style="--v:' + Math.abs(g.score) * 50 + '%"></i></div><b>' + esc(g.value) + '</b><p>' + esc(g.note) + '</p></div>').join('');
  const N = A.N, m = A.patterns.main;
  $('#patterns').innerHTML = m.length ? m.map(p => {
    const age = p.active ? N - 1 - p.bi : 0, done = p.active && (p.dir > 0 ? A.px >= p.target : A.px <= p.target);
    const st = !p.active ? chip('Forming, not active', '') : done ? chip('Target reached', 'warn') : chip((p.dir > 0 ? 'Broke up ' : 'Broke down ') + age + ' bars ago', p.dir > 0 ? 'good' : 'bad');
    const nums = p.active ? 'Breakout ' + px(p.level) + ' · measured target ' + px(p.target) + (p.stop ? ' · pattern fails beyond ' + px(p.stop) : '')
      : p.upper != null ? 'Upper bound ' + px(p.upper) + ' · lower bound ' + px(p.lower) + ' · height ' + px(p.height) : 'Activates on a close ' + (p.dir > 0 || p.bias > 0 ? 'above ' : 'below ') + px(p.level) + ' · target then ' + px(p.target);
    return '<div class="item"><h4>' + esc(p.name) + st + '</h4><p>' + esc(p.note) + '</p><p class="nums">' + nums + '</p></div>';
  }).join('') : '<p class="empty">No classical pattern fits the last 200 bars. That is the usual case, and a better answer than a forced one.</p>';
  const row = (l, k) => '<b>' + px(l.p) + '</b><span>' + pct(l.dist, 1) + '</span><span>' + l.touches + ' touches' + (l.flipped ? ', former ' + (k === 'support' ? 'resistance' : 'support') : '') + '</span>';
  const L = A.levels, part = (t, a, k) => '<p class="small" style="margin:14px 0 8px">' + t + '</p>' + (a.length ? '<div class="lv">' + a.map(l => row(l, k)).join('') + '</div>' : '<p class="empty">None found' + (k === 'resistance' ? ': price is above every tested level.' : ': price is below every tested level.') + '</p>');
  $('#levels').innerHTML = part('Resistance above', L.resistance, 'resistance') + part('Support below', L.support, 'support');
  const kc = { confirmed: 'Confirmed', pending: 'Waiting', failed: 'Failed', unconfirmed: 'Not confirmed', caution: 'Caution' }, cd = A.candles.slice(0, 7);
  $('#candles').innerHTML = cd.length ? cd.map(k => '<div class="item"><h4>' + esc(k.name) + chip(kc[k.status] + (k.status === 'pending' ? ', ' + k.left + ' bars left' : ''), k.status === 'confirmed' ? (k.dir > 0 ? 'good' : 'bad') : k.status === 'pending' ? 'warn' : '') + '</h4><p>' + k.d + ' · ' + esc(k.note) + '</p>' +
    (k.dir ? '<p class="nums">' + (k.dir > 0 ? 'Bullish' : 'Bearish') + ' if price ' + (k.dir > 0 ? 'rises above ' : 'falls below ') + px(k.trigger) + ' · stop ' + px(k.stop) + '</p>' : '') + '</div>').join('') : '<p class="empty">No reversal candle in the last 30 bars.</p>';
  const st = A.patterns.short;
  $('#short').innerHTML = st.length ? st.map(k => '<div class="item"><h4>' + esc(k.name) + chip(k.d, '') + '</h4><p>' + esc(k.text) + '</p></div>').join('') : '<p class="empty">No gap in the last ten bars and no squeeze on the latest bar.</p>';
}

/* ---------- value ---------- */
const FK = ['price', 'eps', 'epsG', 'revG', 'roe', 'fcf', 'gm', 'om', 'ic', 'dy', 'pb', 'g1', 'g2', 'gt', 'r'];
function fillFund() { const f = F(); for (const el of $$('[data-f]')) { el.value = f[el.dataset.f] ?? ''; const h = el.closest('label').querySelector('.hint'); h.textContent = ''; h.classList.remove('err'); } }
function field(root, attr, target, after) {
  $(root).addEventListener('input', e => { const el = e.target, k = el.dataset[attr]; if (!k) return; const h = el.closest('label').querySelector('.hint'), v = num(el.value);
    if (Number.isNaN(v)) { h.textContent = 'Enter a number'; h.classList.add('err'); return; }
    h.textContent = ''; h.classList.remove('err'); target()[k] = v; after(); save(); });
}
field('#fund', 'f', F, () => { renderValue(); renderSummary(); });
$('#freset').addEventListener('click', () => { s.f[skey()] = isSample() ? { ...SAMPLES[s.sample].f } : { ...FDEF }; F().price = +A.px.toFixed(2); fillFund(); renderValue(); renderSummary(); save(); });
let V = null;
function renderValue() {
  const f = {}, raw = F(); for (const k of FK) f[k] = raw[k] == null ? NaN : raw[k];
  const R = SL.fundamentals(f), o = { fcf: f.fcf, g1: f.g1, g2: f.g2, gt: f.gt, r: f.r }, dcf = SL.dcf(o);
  const vals = [dcf, R.relValue].filter(Number.isFinite), low = vals.length ? Math.min(...vals) : NaN, mos = SL.mos(low, f.price);
  V = { f, R, dcf, low, mos };
  set('#fnote', isSample() ? 'Invented figures for the sample. Replace them, or load your own stock.' : 'Figures are saved in this browser under “' + title() + '”.');
  set('#v-dcf', px(dcf)); set('#v-rel', px(R.relValue)); set('#v-rel-l', Number.isFinite(R.fairPE) ? 'Value at a fair P/E of ' + fmt(R.fairPE, 1) + '×' : 'Value at the fair P/E');
  const m = $('#mos'); m.textContent = pct(mos); m.className = 'big ' + (mos >= .1 ? 'up' : mos < 0 ? 'down' : '');
  set('#mostext', !Number.isFinite(mos) ? (f.fcf > 0 && !(f.r > f.gt) ? 'The discount rate must be higher than growth after year 10.' : 'Enter earnings per share with growth and return on equity, or free cash flow per share, to get a value.')
    : mos >= .3 ? 'Price sits well below the estimate: the cushion the investing text asks for, if the assumptions hold.' : mos >= .1 ? 'Some cushion, and a thin one if growth comes in lower than assumed.'
    : mos >= 0 ? 'About fair value. No real cushion for being wrong.' : 'Price is ' + fmt(-mos * 100, 0) + ' % above the estimate: you would be paying for more than these assumptions deliver.');
  const sc = v => Math.max(0, Math.min(40, v)) / 40 * 100, a = Math.min(R.peG, R.peQ), b = Math.max(R.peG, R.peQ);
  $('#pe').innerHTML = '<div class="track"></div>' + (Number.isFinite(a) ? '<div class="band2" style="left:' + sc(a) + '%;width:' + Math.max(1.5, sc(b) - sc(a)) + '%"></div>' : '') + (Number.isFinite(R.pe) ? '<div class="pin" style="left:' + sc(R.pe) + '%"></div>' : '') +
    [0, 10, 20, 30, 40].map(v => '<span class="tk" style="left:' + sc(v) + '%">' + v + (v === 40 ? '+' : '') + '</span>').join('');
  $('#pe').setAttribute('aria-label', 'P/E ' + fmt(R.pe, 1) + ', fair range ' + fmt(a, 0) + ' to ' + fmt(b, 0));
  const peLine = Number.isFinite(R.pe) ? 'P/E today ' + fmt(R.pe, 1) + '×' + (Number.isFinite(a) ? ' · growth rule ' + fmt(R.peG, 0) + '× · quality rule ' + fmt(R.peQ, 0) + '×' : '') : 'No P/E without positive earnings per share.';
  $('#checks').innerHTML = '<p class="small" style="margin-top:-14px">' + peLine + '</p>' + ['Good', 'Growing', 'Cheap'].map(g => '<div><h4>Is it ' + g.toLowerCase() + '?</h4>' + R.checks.filter(c => c.group === g).map(c =>
    '<div class="ck"><span>' + c.name + ' <em>' + c.rule + '</em></span><b>' + (Number.isFinite(c.v) ? fmt(c.v, 1) + (c.unit === '%' ? ' %' : '×') : '—') + '</b>' + (c.pass === null ? chip('No figure', '') : chip(c.pass ? 'Pass' : 'Fail', c.pass ? 'good' : 'bad')) + '</div>').join('') + '</div>').join('');
  const gs = [f.g1 - 2, f.g1, f.g1 + 2], rs = [f.r - 1, f.r, f.r + 1];
  $('#sens').innerHTML = Number.isFinite(dcf) ? '<tr><th>Growth, years 1–5</th>' + rs.map(r => '<th>Discount ' + fmt(r, 1) + ' %</th>').join('') + '</tr>' + gs.map((g, i) => '<tr><td>' + fmt(g, 1) + ' % a year</td>' + rs.map((r, j) => '<td' + (i === 1 && j === 1 ? ' class="mid"' : '') + '>' + px(SL.dcf({ ...o, g1: g, r })) + '</td>').join('') + '</tr>').join('') : '<tr><td>Enter free cash flow per share to see the table.</td></tr>';
}

/* ---------- moat and thesis ---------- */
function fillThesis() { const t = TH(); $('#thesistext').value = t.text; for (const el of $$('[data-m]')) el.checked = t.moat.includes(+el.dataset.m); for (const el of $$('[data-y]')) el.checked = t.yn.includes(+el.dataset.y); }
function renderThesis() {
  const t = TH(), n = t.moat.length;
  set('#moatout', n === 0 ? 'No moat named. The text\'s warning: without one, high returns get competed down to average.' : n === 1 ? 'One source of moat. Ask how long it would hold against a well-funded rival.' : n + ' sources of moat. If each is real, returns have a chance of lasting a decade.');
  set('#thesismeta', t.t ? 'Saved ' + new Date(t.t).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) + ' for “' + title() + '”, in this browser. ' + t.yn.length + ' of 4 checklist answers are yes.' : 'Nothing written yet for “' + title() + '”.');
}
function thesisChange() { const t = TH(); t.text = $('#thesistext').value.slice(0, 4000); t.moat = $$('[data-m]').filter(e => e.checked).map(e => +e.dataset.m); t.yn = $$('[data-y]').filter(e => e.checked).map(e => +e.dataset.y); t.t = Date.now(); renderThesis(); renderSummary(); save(); }
$('#thesis').addEventListener('change', thesisChange); $('#thesistext').addEventListener('input', thesisChange);

/* ---------- summary ---------- */
let summaryText = '';
function renderSummary() {
  const R = V.R, t = TH(), q = R.good, g = R.growing, mos = V.mos, sc = A.score;
  set('#s-chart', (sc > 0 ? '+' : sc < 0 ? '−' : '') + Math.abs(sc)); set('#s-chart-l', 'Chart score: ' + A.label.toLowerCase());
  set('#s-good', q ? q.pass + ' of ' + q.n : '—'); set('#s-grow', g ? g.pass + ' of ' + g.n : '—'); set('#s-mos', pct(mos));
  const hasF = !!q && Number.isFinite(mos), goodB = q && q.pass / q.n >= .75, weakB = q && q.pass / q.n < .5, cheap = mos >= .2, dear = mos < 0, bull = sc >= 15, bear = sc <= -15;
  let v;
  if (!hasF) v = 'Only the chart has been read so far: ' + A.label.toLowerCase() + ' at ' + sc + '. Add the business figures before treating this as more than a price picture.';
  else if (goodB && cheap && bull) v = 'The three reads agree: the business passes most quality checks, the price leaves a cushion, and the chart is rising. Agreement is rare, so check the inputs twice.';
  else if (goodB && cheap && bear) v = 'A business that passes the quality checks, priced below the estimate, with a falling chart. The investing text calls that an offer if the thesis is intact; the chart texts would wait for the downtrend sequence to break.';
  else if (goodB && cheap) v = 'Quality and price both pass, and the chart has no clear direction. By these rules the business case carries the decision, and the chart gives no timing help yet.';
  else if (goodB && dear) v = 'A good business at a full price. The quality checks pass, but there is no margin of safety at these assumptions' + (bull ? ', and a rising chart does not create one.' : '.');
  else if (weakB && bull) v = 'The chart is strong and the business checks are not. Under these books that is a trade and not an investment: the stop defines the risk, since the fundamentals will not.';
  else if (weakB && bear) v = 'Neither read supports it: most quality checks fail and the chart is falling. A low price on its own is not a margin of safety.';
  else if (weakB) v = 'Most quality checks fail. The text\'s point about low-return businesses applies: a cheap-looking price can be the right price.';
  else v = 'A mixed read: some quality checks pass, the margin of safety is ' + pct(mos) + ' and the chart is ' + A.label.toLowerCase() + '. Nothing here is decisive, which is itself the finding.';
  if (hasF && t.moat.length === 0) v += ' No moat has been named yet.';
  set('#verdict', v);
  const act = A.patterns.main.filter(p => p.active).map(p => p.name + ' (target ' + px(p.target) + ')').join(', ');
  summaryText = [title() + ', ' + bars[A.N - 1].d + ', close ' + px(A.px), 'Chart: ' + A.label + ' (' + sc + '). ' + A.trend.text + '. RSI ' + fmt(A.rsi[A.N - 1], 0) + ', ADX ' + fmt(A.adx.adx[A.N - 1], 0) + '.' + (act ? ' Active pattern: ' + act + '.' : ''),
    'Business: quality ' + (q ? q.pass + '/' + q.n : 'n/a') + ', growth ' + (g ? g.pass + '/' + g.n : 'n/a') + ', cheapness ' + (R.cheap ? R.cheap.pass + '/' + R.cheap.n : 'n/a') + '. P/E ' + fmt(R.pe, 1) + ', fair P/E ' + fmt(R.fairPE, 1) + '.',
    'Value: cash-flow ' + px(V.dcf) + ', at fair P/E ' + px(R.relValue) + ', margin of safety ' + pct(mos) + '.', 'Moat sources named: ' + t.moat.length + '. Checklist: ' + t.yn.length + '/4.', v, 'Rule read-out from Stock Lab. Not investment advice.'].join('\n');
}
async function copy(btn, text, back) { try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; } catch { btn.textContent = 'Copy blocked'; } setTimeout(() => { btn.textContent = back; }, 1800); }
$('#copysum').addEventListener('click', e => copy(e.currentTarget, summaryText, 'Copy summary'));

/* ---------- backtest ---------- */
$('#rule').innerHTML = Object.entries(SL.rules).map(([k, r]) => '<button type="button" data-v="' + k + '" aria-pressed="false">' + r.name + '</button>').join('');
seg('#rule', () => s.rule, v => { s.rule = v; renderBacktest(); });
let BT = null;
function renderBacktest() {
  const t = BT = SL.backtest(bars, s.rule), ok = t.ok;
  set('#b-total', ok ? pct(t.total) : '—'); set('#b-hold', ok ? pct(t.hold) : '—'); set('#b-n', ok ? String(t.n) : '—'); set('#b-dd', ok ? '−' + fmt(t.dd * 100, 0) + ' %' : '—');
  set('#b-n-l', ok && t.n ? 'Trades, ' + fmt(t.win * 100, 0) + ' % of them winners' : 'Trades'); set('#b-dd-l', ok ? 'Worst drop from a peak, against −' + fmt(t.bdd * 100, 0) + ' % for holding' : 'Worst drop from a peak');
  let r;
  if (!ok) r = 'This rule needs at least ' + t.need + ' bars of history. Load a longer series.';
  else { const yrs = fmt(t.years, 1), cmp = 'Over ' + yrs + ' years the rule made ' + pct(t.total) + ' against ' + pct(t.hold) + ' for buying and holding, and was in the market ' + fmt(t.exposure * 100, 0) + ' % of the time. ';
    r = t.n === 0 ? 'The rule never triggered in this history, so there is nothing to judge.' : t.n < 5 ? cmp + 'With ' + t.n + ' trade' + (t.n > 1 ? 's' : '') + ', that is an anecdote and not evidence.' : t.n < 30 ? cmp + t.n + ' trades are too few to tell skill from luck. Read it as an illustration of how the rule behaves, not as proof that it works.'
      : cmp + t.n + ' trades is a usable sample for this one stock. It still says nothing about other stocks or other years.'; }
  set('#b-read', r); drawEquity();
}
function drawEquity() {
  const { c, W, H } = canvas($('#eqwrap'), $('#eq')), P = palette(), t = BT; if (!t || !t.ok) return;
  const i0 = t.start, N = bars.length, axW = 60, pw = W - axW, padT = 12, xb = 24, hP = H - xb - padT;
  const all = t.eq.slice(i0).concat(t.bh.slice(i0)); let lo = Math.min(...all), hi = Math.max(...all); const pad = (hi - lo) * .08 || .05; lo -= pad; hi += pad;
  const X = i => (i - i0) / (N - 1 - i0) * (pw - 8), Y = v => padT + (hi - v) / (hi - lo) * hP, st = niceStep((hi - lo) / 4);
  c.lineWidth = 1; c.textAlign = 'left';
  for (let v = Math.ceil(lo / st) * st; v < hi; v += st) { c.strokeStyle = Math.abs(v - 1) < 1e-9 ? P['ink-3'] : P.line; c.beginPath(); c.moveTo(0, Y(v) + .5); c.lineTo(pw, Y(v) + .5); c.stroke(); c.fillStyle = P['ink-3']; c.fillText(fmt(v, 2), pw + 8, Y(v)); }
  let ly = ''; for (let i = i0; i < N; i++) { const y = bars[i].d.slice(0, 4); if (y !== ly) { if (ly && X(i) < pw - 40) { c.fillStyle = P['ink-3']; c.fillText(y, X(i), H - xb / 2); } ly = y; } }
  const ln = (a, col, w) => { c.strokeStyle = col; c.lineWidth = w; c.lineJoin = 'round'; c.beginPath(); for (let i = i0; i < N; i++) i === i0 ? c.moveTo(X(i), Y(a[i])) : c.lineTo(X(i), Y(a[i])); c.stroke(); };
  ln(t.bh, P['ink-3'], 1.5); ln(t.eq, P.accent, 2.25);
}

/* ---------- plan ---------- */
function suggestPlan(p) {
  const a = A.atr[A.N - 1] || A.px * .02, sup = A.levels.support[0], res = A.levels.resistance[0];
  if (p && !(p.dir > 0 ? A.px >= p.target : A.px <= p.target)) return { entry: +A.px.toFixed(2), stop: +(p.dir > 0 ? Math.min(p.level, A.px) - a : Math.max(p.level, A.px) + a).toFixed(2), target: +p.target.toFixed(2), from: p.name + ': stop one typical daily range beyond the breakout level, target from the measured move.' };
  return { entry: +A.px.toFixed(2), stop: +(sup ? sup.p - a * .5 : A.px - 2 * a).toFixed(2), target: res ? +res.p.toFixed(2) : +(A.px + 4 * a).toFixed(2), from: 'Long example: stop ' + (sup ? 'just under the nearest support' : 'two typical daily ranges below') + ', target ' + (res ? 'at the nearest resistance.' : 'four ranges above, as no resistance is in sight.') };
}
function fillPlan() { for (const el of $$('[data-p]')) { const k = el.dataset.p; el.value = (k in s.plan ? s.plan[k] : planP[k]) ?? ''; } set('#planfrom', planP.from || ''); }
field('#planc', 'p', () => new Proxy({}, { set(_, k, v) { if (k in s.plan) s.plan[k] = v; else planP[k] = v; return true; } }), () => { planP.from = ''; set('#planfrom', ''); renderPlan(); });
$('#uselevels').addEventListener('click', () => { planP = suggestPlan(A.patterns.main.find(p => p.active && A.N - 1 - p.bi <= 40)); fillPlan(); renderPlan(); });
function renderPlan() {
  const o = { account: s.plan.account, risk: s.plan.risk, entry: planP.entry, stop: planP.stop, target: planP.target == null ? NaN : planP.target }, r = o.entry != null && o.stop != null ? SL.size(o) : null;
  if (!r) { set('#p-shares', '—'); set('#p-text', 'Enter an account size, a risk percentage, and an entry and stop that differ.'); for (const k of ['value', 'loss', 'rr']) set('#p-' + k, '—'); $('#p-bars').innerHTML = ''; return; }
  set('#p-shares', fmt(r.shares, 0)); set('#p-value', big(r.value)); set('#p-value-l', 'Position value, ' + fmt(r.pct, 0) + ' % of the account'); set('#p-loss', big(r.loss)); set('#p-rr', Number.isFinite(r.rr) && r.targetOk ? fmt(r.rr, 1) + '×' : '—');
  set('#p-text', (r.long ? 'Long' : 'Short') + ': risking ' + fmt(o.risk, 2) + ' % of ' + big(o.account) + ' with ' + px(Math.abs(o.entry - o.stop)) + ' per share between entry and stop.' + (r.capped ? ' The position is larger than the account: the stop is too tight for this risk setting.' : r.shares === 0 ? ' The stop is too far away for even one share at this risk.' : '') + (!r.targetOk ? ' The target is on the wrong side of the entry.' : Number.isFinite(r.rr) && r.rr < 1.5 ? ' Reward is under 1.5 times the risk, so this needs a high win rate to pay.' : ''));
  const risk = Math.abs(o.entry - o.stop), rew = r.targetOk && Number.isFinite(o.target) ? Math.abs(o.target - o.entry) : 0, mx = Math.max(risk, rew);
  $('#p-bars').innerHTML = '<div class="bar"><span>Risk per share</span><i style="--v:' + risk / mx * 100 + '%"></i><b>' + px(risk) + '</b></div><div class="bar on"><span>Reward per share</span><i style="--v:' + rew / mx * 100 + '%"></i><b>' + (rew ? px(rew) : '—') + '</b></div>';
}

/* ---------- library ---------- */
const YIS = 'Stock Investing 101', FID = 'Identifying Chart Patterns', HB = 'Handbook of Technical Analysis';
const LIB = [
  ['Investing', 'Seven golden rules', ['Think long term. Good companies make good investments. Buy with a margin of safety. Do your own homework and own what you know. Do not follow the herd. Diversify, though not across too many names. Never stop learning.', 'On diversification the text is specific: a little over 20 stocks captures most of the benefit, and beyond that you know less about each one.'], 'Simple to state, hard to follow in practice.', YIS + ', lesson 1'],
  ['Investing', 'Mr. Market', ['Graham\'s picture of the market as a moody business partner who offers a different price every day. The business behind the share changes far less in a year than its price does.'], 'Work out what the business is worth, then wait for a bad mood to buy well below it.', YIS + ', lesson 2'],
  ['Investing', 'What a business is worth', ['Value is the cash the business will produce in future, in today\'s money, less what it must reinvest to get there. Two questions decide it: how much will profits grow, and how long can that last?', 'For most companies the second question cannot be answered, which is why durable businesses are easier to value.'], '“How long will this last?” is the question to ask first.', YIS + ', lesson 2'],
  ['Investing', 'P/E rules of thumb', ['P/E is price divided by earnings per share: the years of current earnings you pay for. About 15× for an average company, 20–25× for a consistently excellent one, under 10× for unpredictable low-return businesses.', 'A second rule: P/E roughly equal to expected earnings growth. 15 % growth supports about 15×; no growth, 5–10×.'], 'A low P/E means either cheap or shrinking. The ratio cannot tell you which.', YIS + ', lesson 2'],
  ['Investing', 'Return on equity and competition', ['Return on equity is what the business earns each year on the owners\' capital. High returns attract competitors, who compete them down toward average.'], 'A high return today matters less than whether it can be defended.', YIS + ', lesson 3'],
  ['Investing', 'Four economic moats', ['Intangible assets such as brands, patents and licences. High switching costs. Network effects. A low-cost advantage from process, location, scale or a unique asset.', 'Market share alone is not a moat: the text lists former leaders in film, PCs and browsers that lost it.'], 'Buy high returns only where something stops rivals from taking them.', YIS + ', lesson 3'],
  ['Investing', 'A first screen', ['Good: five-year return on equity above 12 %, gross margin above 30 %, operating margin above 15 %, interest covered more than three times. Growing: revenue and earnings up more than 4 % a year. Cheap: P/E below 15×, yield above 3 %, price to book below 2×.'], 'Few companies pass everything. Trade-offs are normal; the discipline is in choosing them.', YIS + ', lesson 4'],
  ['Investing', 'Three financial statements', ['The balance sheet is a photograph: assets, liabilities and owners\' equity on one date. The income statement is a film: revenue, costs and profit over a period. The cash-flow statement shows where cash actually came from and went.'], 'Read the trend across several years, not one year\'s figure.', YIS + ', lesson 5'],
  ['Investing', 'The investment thesis', ['Three or four written reasons for owning a share. When news arrives, test it against those reasons. If it touches none of them, it is noise.'], 'If a key point of the thesis can no longer be defended, sell.', YIS + ', lesson 6'],
  ['Investing', 'The investment checklist', ['A short list of yes-or-no questions answered before every purchase, worded so that yes always means “fine to invest”. It exists to stop the mistakes you already know you make.'], 'Write it once, keep it where you place trades.', YIS + ', lesson 6'],
  ['Investing', 'Book, market and intrinsic value', ['Book value is what was paid in. Market value is today\'s price. Intrinsic value is your own estimate of what the business is worth. Two ways to estimate it: discount future net cash flow, or compare ratios with similar companies.'], 'Net cash flow = revenue − expenses − capital expenditure.', YIS + ', lesson 7'],
  ['Trends', 'Three chart types', ['A line chart joins closing prices and shows direction most clearly. A bar chart adds open, high and low. A candlestick shows the same four prices with a coloured body, which makes short reversal patterns visible.'], 'The same ideas apply on every time frame; longer frames tend to be more reliable.', HB + ', ch. 1'],
  ['Trends', 'What a trend is', ['An uptrend is a sequence of higher highs and higher lows; a downtrend, lower highs and lower lows. Inside the primary move sit secondary corrections and minor counter-moves.'], 'The trend has reversed when the sequence breaks. Markets also spend long stretches in ranges.', HB + ', ch. 2'],
  ['Trends', 'Trendlines', ['Join two pullback lows to draw an up-trendline; a third touch that holds validates it. The more often a line is tested, the more it matters. Down-trendlines join pullback highs.'], 'A break of the line can mean reversal, a slower trend, or a range.', HB + ', ch. 2'],
  ['Trends', 'Role reversal and channels', ['Support that breaks tends to become resistance, and the reverse, provided the break was decisive. When swings move between two parallel lines, the boundaries of that channel are where reversals are tried with small stops.'], 'A close outside the channel ends the rhythm.', HB + ', ch. 2'],
  ['Trends', 'Volume', ['Volume only means something relative to its own average. A rise or fall on high volume has conviction and may travel further. A move on low volume lacks participation and is more likely to retrace.'], 'Ranges usually trade on low volume.', HB + ', ch. 3'],
  ['Indicators', 'Simple moving averages', ['The average close over the last n days. Short term: 5 to 13. Medium: 20 to 50. Long: 100 to 200. A rising medium-term average means a positive medium-term trend.'], 'Price crossing above an average, or a shorter average crossing above a longer one, is read as bullish; the opposite as bearish.', HB + ', ch. 6'],
  ['Indicators', 'RSI', ['RSI = 100 − 100 / (1 + average gain / average loss), over 14 periods by default. Above 70 is called overbought, below 30 oversold, in between normal.'], 'The handbook\'s set-up pairs an extreme reading with a reversal pattern and a stop. An extreme reading alone is not a signal.', HB + ', ch. 6'],
  ['Indicators', 'ADX and the DI lines', ['ADX measures how strong a trend is, whichever way it points. Above about 20 to 25 the market is treated as trending. The +DI and −DI lines give direction.'], '+DI crossing above −DI favours the upside; the reverse favours the downside.', HB + ', ch. 6'],
  ['Risk', 'A pattern is not active until it breaks', ['A pattern is bounded by at least two trend lines and has entry and exit points. It is complete only when price actually breaks out. Patterns appear on every time frame.'], 'Do not act on a shape that is still forming.', FID + ', p. 5'],
  ['Risk', 'Where patterns mislead', ['The deck names four habits: seeing patterns that are not there, believing market lore without evidence, looking backward, and holding on to an original price target after conditions change.'], 'Treat every pattern as a hypothesis with a price that proves it wrong.', FID + ', p. 6'],
  ['Risk', 'Breakouts and confirmation filters', ['A breakout is a move through a trend line, support, resistance or a prior reversal point. Filters decide whether it counts: within the bar, several closes, a set time, a percentage or point distance, or a money amount.'], 'Pick the filter before the trade, not during it.', FID + ', p. 9–10'],
  ['Risk', 'False and failed breakouts', ['A false breakout returns through the breakout price almost at once. A failed breakout goes on to break out the other way. One technique places a stop-and-reverse order beyond the breakout bar.'], 'Rectangles and triangles produce many small false breakouts.', FID + ', p. 12–14'],
  ['Risk', 'Protective stops', ['A stop fixes the capital at risk before entry. Place it by a filter (percent, points or money) or just beyond a trend line, support or resistance.', 'The deck\'s own caution: a stop order does not guarantee its price, and a fast market can fill well below it.'], 'Decide the stop first; the position size follows from it.', FID + ', p. 13, 48'],
  ['Risk', 'Pullbacks and throwbacks', ['After a breakout, price often retraces to the breakout level: a pullback after a break down, a throwback after a break up. They do not always happen.'], 'Waiting for one can mean a better entry or a missed trade; performance tends to be weaker when they occur.', FID + ', p. 15'],
  ['Risk', 'Which patterns the deck rates best', ['For upward signals: descending triangle (breaking up), rectangle and pipe bottom. For downward signals: flag, head and shoulders top and island reversal.', 'Wedges, hammers and hanging men are rated below average.'], 'These are historical rankings from one textbook, not guarantees.', FID + ', p. 31']
];
const mir = p => p.map(a => a.map((v, i) => i % 2 ? 100 - v : v));
const DT = { pts: [[5, 15], [60, 82], [95, 48], [130, 82], [160, 48], [185, 53], [215, 16]], lines: [[45, 82, 145, 82], [80, 48, 228, 48]], tgt: [200, 48, 16] };
const TT = { pts: [[5, 15], [45, 80], [70, 50], [100, 81], [125, 50], [155, 80], [180, 50], [195, 55], [225, 20]], lines: [[35, 81, 165, 81], [60, 50, 232, 50]], tgt: [212, 50, 20] };
const AT = { pts: [[5, 10], [45, 78], [70, 30], [100, 78], [122, 46], [150, 78], [168, 60], [195, 84], [208, 79], [232, 98]], lines: [[40, 78, 200, 78], [70, 30, 185, 68]] };
const HS = { pts: [[5, 10], [45, 62], [68, 40], [105, 92], [142, 42], [170, 62], [190, 41], [205, 46], [232, 6]], lines: [[55, 40, 235, 42]], tgt: [218, 42, 8] };
const flip = d => ({ pts: mir(d.pts), lines: mir(d.lines), tgt: d.tgt ? [d.tgt[0], 100 - d.tgt[1], 100 - d.tgt[2]] : null });
const PAT = [
  ['Double top', DT, 'Two peaks at about the same price with a trough between. Active on a break below the trough.', 'Target: peak-to-trough height, taken down from the breakout.', FID + ', p. 18'],
  ['Double bottom', flip(DT), 'Two troughs at about the same price with a peak between. Active on a break above the peak.', 'Target: trough-to-peak height, added to the breakout.', FID + ', p. 19'],
  ['Triple top', TT, 'Three peaks at one level, two troughs between. Breaks when price passes the lower trough.', 'Target: pattern height, subtracted from the lowest trough.', FID + ', p. 20'],
  ['Triple bottom', flip(TT), 'Three troughs at one level. Works best after a long decline; average performer with failures.', 'Target: pattern height, added to the highest peak.', FID + ', p. 21'],
  ['Rectangle', { pts: [[5, 20], [40, 75], [65, 40], [95, 75], [120, 40], [150, 75], [175, 42], [200, 80], [214, 75], [235, 98]], lines: [[30, 75, 205, 75], [30, 40, 205, 40]] }, 'A range between flat support and resistance, with many false breakouts. A swing that falls short of one side often hints at the exit direction.', 'Target: range height beyond the broken side.', FID + ', p. 22'],
  ['Symmetrical triangle', { pts: [[5, 10], [40, 90], [70, 30], [100, 78], [125, 40], [150, 68], [168, 50], [190, 74], [205, 69], [232, 98]], lines: [[40, 90, 200, 60], [70, 30, 200, 54]] }, 'Falling highs and rising lows, each side touched at least twice. Upward breaks rate above average.', 'Target: height from highest peak to lowest trough, from the breakout.', FID + ', p. 23'],
  ['Ascending triangle', AT, 'Flat top, rising lows. Breaks upward more often, with many small false breakouts.', 'Target: pattern height from the breakout, in the direction of the break.', FID + ', p. 24'],
  ['Descending triangle', flip(AT), 'Flat bottom, falling highs. Breaks down more often; upside breaks perform above average.', 'Target: pattern height from the breakout, in the direction of the break.', FID + ', p. 25'],
  ['Wedge', { pts: [[5, 5], [45, 55], [65, 30], [100, 72], [118, 52], [150, 84], [165, 70], [190, 92], [205, 68], [232, 32]], lines: [[45, 55, 200, 95], [65, 30, 205, 84]] }, 'Both bounds slope the same way and converge, with at least five touches. Often follows a bubble (rising) or a panic (falling).', 'Rising wedge breaking down: target is the pattern\'s lowest trough.', FID + ', p. 26'],
  ['Head and shoulders top', HS, 'Three peaks, the middle one highest. Complete only when the neckline through the two troughs breaks. Stop above the nearest shoulder.', 'Target: head-to-neckline distance, projected from the neckline.', FID + ', p. 27; ' + HB + ', 4.1'],
  ['Inverse head and shoulders', flip(HS), 'The mirror image after a sustained decline, with the same stop and target rules.', 'Target: head-to-neckline distance, projected upward.', FID + ', p. 28'],
  ['Cup and handle', { pts: [[5, 45], [25, 78], [42, 58], [62, 40], [88, 30], [115, 31], [140, 42], [160, 60], [175, 78], [190, 66], [205, 71], [232, 98]], lines: [[18, 78, 215, 78]] }, 'A rounded bottom between two lips, then a small handle. Complete on a break above both lips; throwbacks are common.', 'Target: cup depth added to the breakout.', FID + ', p. 29'],
  ['Flag and pennant', { pts: [[5, 8], [30, 18], [60, 72], [75, 62], [90, 69], [105, 58], [120, 65], [135, 55], [160, 76], [190, 98]], lines: [[58, 74, 140, 62], [70, 60, 140, 50]] }, 'A steep move, then a short pause that drifts against it. Usually one to four weeks.', 'Target: the length of the pole, added to the bottom of the flag.', FID + ', p. 39; ' + HB + ', 4.5']
];
const CAN = [
  ['Hammer', -1, [[38, 46, 14, 45]], 1, 'Small body at the top, lower shadow at least twice the body, after a decline.', 'Buy above its high within three bars; stop below its low.', HB + ', 5.1'],
  ['Shooting star', 1, [[65, 92, 57, 58]], -1, 'Small body at the bottom, long upper shadow, after a rise.', 'Short below its low; stop above its high.', HB + ', 5.2'],
  ['Inverted hammer', -1, [[38, 70, 37, 45]], 1, 'Shooting-star shape after a decline. Rated a little less bullish than a hammer.', 'Buy above its high; stop below its low.', HB + ', 5.3'],
  ['Hanging man', 1, [[66, 67, 36, 59]], -1, 'Hammer shape after a rise. The deck finds it breaks either way.', 'Short below its low; stop above its high.', HB + ', 5.4; ' + FID + ', p. 35'],
  ['Bullish engulfing', -1, [[50, 52, 38, 40], [37, 62, 35, 60]], 1, 'A green body that covers the prior red body, after a decline.', 'Buy above the two-bar high; stop below the two-bar low.', HB + ', 5.5'],
  ['Bearish engulfing', 1, [[50, 62, 48, 60], [63, 65, 38, 40]], -1, 'A red body that covers the prior green body, after a rise. The larger the second bar, the stronger.', 'Short below the two-bar low; stop above the two-bar high.', HB + ', 5.6'],
  ['Piercing pattern', -1, [[56, 58, 34, 36], [30, 50, 28, 48]], 1, 'Opens below the prior close, then closes past the midpoint of the red body.', 'Buy above the two-bar high; stop below the low.', HB + ', 5.7'],
  ['Dark cloud cover', 1, [[44, 66, 42, 64], [70, 72, 50, 52]], -1, 'Opens above the prior close, then closes below the midpoint of the green body.', 'Short below the pattern low; stop above the high.', HB + ', 5.8'],
  ['Doji', 1, [[58, 76, 40, 58.8]], 0, 'Open and close almost equal. Indecision after a trend: the trend may reverse, stall or continue.', 'A caution, not an entry.', HB + ', 5.9'],
  ['Harami', -1, [[74, 76, 36, 38], [50, 62, 48, 60]], 0, 'A small body inside the prior large one, opposite colour. Often called a reversal.', 'The deck reports it can break either way.', FID + ', p. 34']
];
function patSVG(d) {
  const y = v => 118 - v * 1.06, path = d.pts.map((p, i) => (i ? 'L' : 'M') + p[0] + ' ' + y(p[1]).toFixed(1)).join('');
  return '<svg viewBox="0 0 240 130" role="img" aria-hidden="true"><g fill="none" stroke-linecap="round" stroke-linejoin="round">' + d.lines.map(l => '<line x1="' + l[0] + '" y1="' + y(l[1]) + '" x2="' + l[2] + '" y2="' + y(l[3]) + '" stroke="var(--ink-3)" stroke-width="1.5" stroke-dasharray="4 4"/>').join('') +
    '<path d="' + path + '" stroke="var(--ink)" stroke-width="2.25"/>' + (d.tgt ? '<line x1="' + d.tgt[0] + '" y1="' + y(d.tgt[1]) + '" x2="' + d.tgt[0] + '" y2="' + y(d.tgt[2]) + '" stroke="var(--accent)" stroke-width="2"/><circle cx="' + d.tgt[0] + '" cy="' + y(d.tgt[2]) + '" r="4" fill="var(--accent)" stroke="none"/>' : '') + '</g></svg>';
}
function canSVG(prior, pat, after) {
  const ctx = prior < 0 ? [[92, 95, 76, 78], [78, 81, 62, 64], [64, 67, 50, 52]] : [[8, 24, 5, 22], [22, 38, 19, 36], [36, 52, 33, 50]], lastP = pat[pat.length - 1];
  const conf = after > 0 ? [[lastP[3] + 2, lastP[3] + 20, lastP[3], lastP[3] + 18]] : after < 0 ? [[lastP[3] - 2, lastP[3], lastP[3] - 20, lastP[3] - 18]] : [];
  const all = [...ctx.map(c => [c, .4]), ...pat.map(c => [c, 1]), ...conf.map(c => [c, .4])], y = v => 124 - v * 1.18, w = 24, gap = (240 - all.length * w) / (all.length + 1);
  return '<svg viewBox="0 0 240 130" role="img" aria-hidden="true">' + all.map(([c, op], i) => { const x = gap + i * (w + gap), up = c[3] >= c[0], col = up ? 'var(--good)' : 'var(--bad)', t = y(Math.max(c[0], c[3])), h = Math.max(2, Math.abs(y(c[0]) - y(c[3])));
    return '<g opacity="' + op + '"><line x1="' + (x + w / 2) + '" y1="' + y(c[1]) + '" x2="' + (x + w / 2) + '" y2="' + y(c[2]) + '" stroke="' + col + '" stroke-width="2"/><rect x="' + x + '" y="' + t + '" width="' + w + '" height="' + h + '" rx="2" fill="' + col + '"/></g>'; }).join('') + '</svg>';
}
const TOPICS = ['Investing', 'Trends', 'Indicators', 'Patterns', 'Candles', 'Risk'];
$('#topic').innerHTML = TOPICS.map(t => '<button type="button" data-v="' + t + '" aria-pressed="false">' + t + '</button>').join('');
function renderLib() {
  const t = s.topic, list = LIB.filter(e => e[0] === t);
  $('#lib').innerHTML = list.map((e, i) => '<details' + (i === 0 ? ' open' : '') + '><summary>' + e[1] + '</summary><div>' + e[2].map(p => '<p>' + p + '</p>').join('') + '<p class="rule">' + e[3] + '</p><span class="src">' + e[4] + '</span></div></details>').join('');
  $('#lib').hidden = !list.length;
  $('#atlas').innerHTML = t === 'Patterns' ? PAT.map(p => '<div class="card">' + patSVG(p[1]) + '<h4>' + p[0] + '</h4><p>' + p[2] + '</p><p class="tg">' + p[3] + '</p><p class="small" style="margin-top:8px">' + p[4] + '</p></div>').join('')
    : t === 'Candles' ? CAN.map(c => '<div class="card">' + canSVG(c[1], c[2], c[3]) + '<h4>' + c[0] + '</h4><p>' + c[4] + '</p><p class="tg">' + c[5] + '</p><p class="small" style="margin-top:8px">' + c[6] + '</p></div>').join('') : '';
  $('#atlas').hidden = !$('#atlas').innerHTML;
}
seg('#topic', () => s.topic, v => { s.topic = v; renderLib(); });

/* ---------- compounding ---------- */
function fillComp() { for (const el of $$('[data-c]')) el.value = s.comp[el.dataset.c]; }
field('#compc', 'c', () => s.comp, renderComp);
function renderComp() {
  const sv = s.comp.save, y = Math.round(s.comp.years); if (!(sv > 0) || !(y > 0) || y > 80) { $('#c-bars').innerHTML = '<p class="empty">Enter a yearly amount, and between 1 and 80 years.</p>'; set('#c-note', ''); return; }
  const rows = [['Cash, 0 %', 0], ['Bonds or property, 3 %', 3], ['Stock market, 9.8 %', 9.8]].map(([n, r]) => [n, SL.compound(sv, r, y)]), mx = rows[2][1];
  $('#c-bars').innerHTML = rows.map(([n, v], i) => '<div class="bar' + (i === 2 ? ' on' : '') + '" style="grid-template-columns:minmax(0,11rem) minmax(0,1fr) 6rem"><span>' + n + '</span><i style="--v:' + v / mx * 100 + '%"></i><b>' + big(v) + '</b></div>').join('');
  const late = y > 10 ? SL.compound(sv, 9.8, y - 10) : NaN;
  set('#c-note', (Number.isFinite(late) ? 'Start ten years later at the same 9.8 % and you end with ' + big(late) + ', ' + fmt((1 - late / mx) * 100, 0) + ' % less. ' : '') + '9.8 % is the long-run US figure the text quotes, before inflation and costs. It is an average over a century, not a forecast.');
}

/* ---------- notes ---------- */
seg('#notetag', () => s.tag, v => { s.tag = v; });
function renderNotes() {
  $('#notelist').innerHTML = s.notes.map(n => '<div class="note-i"><p>' + esc(n.text) + '</p><button class="x" type="button" data-del="' + n.id + '" aria-label="Delete note"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button><span class="meta">' + esc(n.tag) + ' · ' + new Date(n.t).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' }) + (n.sym ? ' · ' + esc(n.sym) : '') + '</span></div>').join('');
}
$('#addnote').addEventListener('click', () => { const t = $('#notetext').value.trim(); if (!t) { $('#notemsg').className = 'msg err'; set('#notemsg', 'Write something first.'); return; }
  s.notes.unshift({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), t: Date.now(), tag: s.tag, text: t.slice(0, 4000), sym: isSample() ? '' : title() }); $('#notetext').value = ''; $('#notemsg').className = 'msg'; set('#notemsg', 'Saved in this browser.'); renderNotes(); save(); });
$('#notelist').addEventListener('click', e => { const b = e.target.closest('[data-del]'); if (!b) return; s.notes = s.notes.filter(n => n.id !== b.dataset.del); renderNotes(); save(); });
$('#copynotes').addEventListener('click', e => copy(e.currentTarget, s.notes.map(n => new Date(n.t).toISOString().slice(0, 10) + ' [' + n.tag + (n.sym ? ', ' + n.sym : '') + '] ' + n.text).join('\n\n') || 'No notes yet.', 'Copy all'));

/* ---------- boot ---------- */
function renderAll() { renderHead(); drawChart(); renderTech(); renderValue(); renderThesis(); renderSummary(); renderBacktest(); renderPlan(); }
let raf = 0; const redraw = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { drawChart(); drawEquity(); }); };
new ResizeObserver(redraw).observe($('#cvwrap')); new ResizeObserver(redraw).observe($('#eqwrap'));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
new MutationObserver(redraw).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
showSrc(); syncSample(); renderLib(); fillComp(); renderComp(); renderNotes();
const saved = s.src !== 'sample' ? load(DKEY) : null;
if (saved && saved.bars && saved.bars.length >= 30) { s.symbol = s.symbol || saved.symbol || ''; showSrc(); useBars(saved.bars, false); } else { s.src = 'sample'; showSrc(); for (const b of $$('#src button')) b.setAttribute('aria-pressed', String(b.dataset.v === 'sample')); loadSample(); }
}
