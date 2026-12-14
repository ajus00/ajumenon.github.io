/* ===== app: state, helpers, navigation, Data page ===== */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = (v, p = 4) => { if (v == null || !Number.isFinite(v)) return '–'; const a = Math.abs(v); if (a !== 0 && (a >= 1e6 || a < 1e-3)) return v.toExponential(2); return String(+v.toPrecision(p)); };
const pct = v => Number.isFinite(v) ? (v * 100).toFixed(1) + '%' : '–';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hexRGB = h => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
/* chart palette: the same roles as the CSS tokens (--c1..--c8, --pos/--neg, --sig, --grad, --q0..--q4), one set per theme.
   The categorical order passed the dataviz six checks on #fff (light) and #1b1d23 (dark). */
const PALS = {
  light: { ink: '#111216', ink2: '#474b53', ink3: '#60656e', grid: 'rgba(17,18,22,.08)', axis: 'rgba(17,18,22,.3)', surf: '#ffffff', well: '#eceef2', node: '#f4f5f7',
    cat: ['#0a5bd3', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'], other: '#9aa0aa', mid: '#e3e6eb', sig: '#d98f00', grad: '#d6458b', bad: '#cd2b31',
    seq: ['#eaf2fd', '#9dc8f7', '#338ced', '#1b64be', '#0e3d7e'] },
  dark: { ink: '#f2f3f5', ink2: '#b9bec7', ink3: '#8f949d', grid: 'rgba(255,255,255,.08)', axis: 'rgba(255,255,255,.28)', surf: '#1b1d23', well: '#2a2d34', node: '#23262d',
    cat: ['#5b9dff', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'], other: '#6b707a', mid: '#3a3d45', sig: '#ffcf5c', grad: '#ff8ac2', bad: '#ff6369',
    seq: ['#18212e', '#1757ac', '#2f86e8', '#6aabf1', '#cce3fd'] }
};
const PAL = {}; let palDark = null, THEMEV = 0;
function usePal(dark) { if (palDark === dark) return; palDark = dark; const p = PALS[dark ? 'dark' : 'light']; Object.assign(PAL, p, { dark, catRGB: p.cat.map(hexRGB), seqRGB: p.seq.map(hexRGB), midRGB: hexRGB(p.mid), posRGB: hexRGB(p.cat[0]), negRGB: hexRGB(p.cat[1]), surfRGB: hexRGB(p.surf), inkRGB: hexRGB(p.ink) }); }
const prefersDark = () => { try { return matchMedia('(prefers-color-scheme: dark)').matches; } catch (e) { return false; } };
function darkAt(el) { const cs = (getComputedStyle(el).colorScheme || '').trim(); return cs === 'dark' ? true : cs === 'light' ? false : prefersDark(); }
function palFor(el) { if (el._tv !== THEMEV) { el._dk = darkAt(el); el._tv = THEMEV; } usePal(el._dk); }
usePal(darkAt(document.documentElement));
const ccol = c => c < 8 ? PAL.cat[c] : PAL.other, crgb = c => c < 8 ? PAL.catRGB[c] : hexRGB(PAL.other), cvar = c => c < 8 ? `var(--c${c + 1})` : 'var(--other)';
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const seqRGB = t => { t = clamp(Number.isFinite(t) ? t : 0, 0, 1) * 4; const i = Math.min(3, Math.floor(t)); return lerp3(PAL.seqRGB[i], PAL.seqRGB[i + 1], t - i); };
const divRGB = v => v < 0 ? lerp3(PAL.midRGB, PAL.negRGB, clamp(-v, 0, 1)) : lerp3(PAL.midRGB, PAL.posRGB, clamp(v, 0, 1));
const rgbs = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const alpha = (hex, a) => rgbs(hexRGB(hex), a);
const FONT = (getComputedStyle(document.documentElement).getPropertyValue('--font') || '').trim() || 'Inter,"Segoe UI",Roboto,sans-serif';
const rr = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); };
const frac = v => v - Math.floor(v);
const RM = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } })();
function fitCanvas(c) { palFor(c); const r = c.getBoundingClientRect(), d = window.devicePixelRatio || 1, w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d)); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } const ctx = c.getContext('2d'); ctx.setTransform(d, 0, 0, d, 0, 0); return { ctx, W: r.width, H: r.height }; }
const fitText = (ctx, s, w) => { s = String(s); if (ctx.measureText(s).width <= w) return s; while (s.length > 1 && ctx.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
function niceTicks(lo, hi, n = 5) { if (!(hi > lo)) { hi = lo + 1; } const span = hi - lo, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0)), f = step0 / mag, step = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * mag, t = []; for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9 * span; v += step) t.push(+v.toPrecision(12)); return t; }
function toast(msg) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.h); toast.h = setTimeout(() => t.hidden = true, 2600); }
function modal(title, html) { $('#modalTitle').textContent = title; $('#modalBody').innerHTML = html; $('#modal').hidden = false; }
$('#modalClose').addEventListener('click', () => $('#modal').hidden = true);
async function copyText(text, what) {
  try { await navigator.clipboard.writeText(text); toast(`${what} copied to the clipboard`); }
  catch (e) { modal('Copy ' + what.toLowerCase(), `<p class="hint">Your browser blocked direct copying. Select all in the box and copy it.</p><textarea id="cpBox" style="min-height:300px">${esc(text)}</textarea>`); setTimeout(() => { const b = $('#cpBox'); b.focus(); b.select(); }, 50); }
}
const CAN_DL = (() => { try { return window.top === window.self; } catch (e) { return false; } })();
let DLNS = null;
function initDL(again) { if (CAN_DL) return; try { const c = window.claude; if (c && typeof c.use === 'function') { c.use('downloads').then(ns => { if (ns) { DLNS = ns; document.documentElement.classList.add('can-dl-art'); } }).catch(() => { }); } else if (!again) setTimeout(() => initDL(true), 1500); } catch (e) { } }
initDL();
function download(text, name, mime = 'text/plain') {
  if (!CAN_DL) { if (!DLNS) { toast('Downloads are not available here; use Copy instead'); return; } DLNS.save({ filename: name, data: text }).then(r => { if (!r || r.status === 'saved') toast('Saved ' + name); }).catch(e => { const k = e && e.code; if (k === 'declined') return; if (k === 'rate_limited') { toast('Another save is still waiting; try again in a moment'); return; } if (['unavailable', 'not_granted', 'capability_disabled', 'capability_removed', 'host_unavailable'].includes(k)) { DLNS = null; document.documentElement.classList.remove('can-dl-art'); } toast('This file could not be saved here; use Copy instead'); }); return; }
  try { const url = URL.createObjectURL(new Blob([text], { type: mime + ';charset=utf-8' })), a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000); toast('Saved ' + name); } catch (e) { toast('Download failed; use Copy instead'); } }
const baseName = () => (ST.D ? ST.D.name : 'data').replace(/\.[^.]+$|\s*\(.*\)$|\s·.*$/g, '').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'data';
if (CAN_DL) document.documentElement.classList.add('can-dl');
const tipEl = $('#tip');
function showTip(html, x, y) { tipEl.innerHTML = html; tipEl.hidden = false; const w = tipEl.offsetWidth, h = tipEl.offsetHeight; tipEl.style.left = clamp(x + 14, 4, innerWidth - w - 4) + 'px'; tipEl.style.top = clamp(y + 14, 4, innerHeight - h - 4) + 'px'; }
const hideTip = () => { tipEl.hidden = true; };
const tick = () => new Promise(r => requestAnimationFrame(() => r()));
const ICON = { play: '<svg viewBox="0 0 16 16"><path d="M4 2.5v11l9-5.5z" fill="currentColor"/></svg>', pause: '<svg viewBox="0 0 16 16"><path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" fill="currentColor"/></svg>', step: '<svg viewBox="0 0 16 16"><path d="M3 2.5v11l7-5.5zM11 2.5h2.5v11H11z" fill="currentColor"/></svg>', reset: '<svg viewBox="0 0 16 16"><path d="M8 2.5a5.5 5.5 0 1 1-5.2 3.7" stroke="currentColor" stroke-width="1.8" fill="none"/><path d="M2 2v4.5h4.5" stroke="currentColor" stroke-width="1.8" fill="none"/></svg>' };

/* ---------- state ---------- */
const ST = { D: null, cfg: null, page: 'data', model: 'gbm', hp: {}, active: null, res: null, sel: 0, book: null, cfgVer: 0 };
for (const t in M.REG) ST.hp[t] = M.defaults(t);
const tname = () => ST.D && ST.cfg ? ST.D.cols[ST.cfg.target]?.name : '';
const featNames = () => ST.cfg.features.map(j => ST.D.cols[j].name);
function dataReady() { const c = ST.cfg; return !!(ST.D && c && c.target >= 0 && c.features.length); }

/* ---------- navigation ---------- */
const SHOW = {};
function go(page) {
  const b = $(`.tabs button[data-page=${page}]`); if (!b || b.disabled) return;
  const moved = ST.page !== page; ST.page = page; $$('.page').forEach(p => p.hidden = p.id !== 'pg-' + page); $$('.tabs button').forEach(q => q.setAttribute('aria-selected', q === b));
  hideTip(); if (moved) window.scrollTo(0, 0); try { b.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { } SHOW[page] && SHOW[page]();
}
function refreshNav() {
  const ok = dataReady(), act = !!ST.active, en = { data: true, model: ok, train: ok && !!TR, results: act, predict: act, pipe: ok, export: act };
  $$('.tabs button').forEach(b => { b.disabled = !en[b.dataset.page]; });
  $('.tabs button[data-page=data]').classList.toggle('ok', ok); $('.tabs button[data-page=train]').classList.toggle('ok', !!(TR && TR.done)); $('.tabs button[data-page=results]').classList.toggle('ok', act);
  const D = ST.D; $('#dataChip').innerHTML = D ? `<b>${esc(D.name)}</b>&nbsp;· ${D.n.toLocaleString()} rows` : '<b>No data loaded</b>';
  const F = ST.active, mc = $('#modelChip'); mc.hidden = !F;
  if (F && ST.res && ST.res.te) mc.innerHTML = `<b>${esc(F.name)}</b>&nbsp;· ${F.task === 'reg' ? 'test R² ' + fmt(ST.res.te.m.r2, 3) : 'test accuracy ' + pct(ST.res.te.m.acc)}`;
  else if (F) mc.innerHTML = `<b>${esc(F.name)}</b>`;
}
$$('.tabs button').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
$('#brand').addEventListener('click', e => { e.preventDefault(); go('data'); });
function cfgChanged() { ST.cfgVer++; if (ST.active) $('#rsStale').hidden = ST.active.cfgVer === ST.cfgVer; refreshNav(); }

/* ---------- loading data ---------- */
async function readFileText(f) { const buf = await f.arrayBuffer(); let t = new TextDecoder('utf-8').decode(buf); if (t.includes(String.fromCharCode(0xFFFD))) { try { t = new TextDecoder('windows-1252').decode(buf); } catch (e) { } } return t; }
let XLSXp = null;
function loadXLSXLib() { if (window.XLSX) return Promise.resolve(); if (XLSXp) return XLSXp; XLSXp = new Promise((res, rej) => { const srcs = ['xlsx.full.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js']; const next = () => { const src = srcs.shift(); if (!src) { XLSXp = null; rej(new Error('The Excel reader could not be loaded. Save the sheet as CSV and load that instead.')); return; } const s = document.createElement('script'); s.src = src; s.onload = () => window.XLSX ? res() : next(); s.onerror = next; document.head.appendChild(s); }; next(); }); return XLSXp; }
function sheetToDataset(wb, name, sheet) {
  const ws = wb.Sheets[sheet], rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: '' }).filter(r => r.some(v => String(v).trim() !== ''));
  if (rows.length < 2) throw new Error(`Sheet “${sheet}” has fewer than two rows.`);
  const first = rows[0], hasHeader = first.filter(v => typeof v === 'number').length < first.length / 2, width = Math.max(...rows.slice(0, 200).map(r => r.length));
  const head = Array.from({ length: width }, (_, j) => hasHeader && String(first[j] ?? '').trim() ? String(first[j]).trim() : 'column ' + (j + 1));
  const body = (hasHeader ? rows.slice(1) : rows).map(r => Array.from({ length: width }, (_, j) => r[j] ?? ''));
  return U.buildDataset(head, body.map(r => r.map(v => typeof v === 'number' ? String(v) : String(v))), name + (wb.SheetNames.length > 1 ? ' · ' + sheet : ''), { delim: 'xlsx', dc: false, hasHeader, sheet });
}
async function loadFile(f) {
  try {
    $('#loadErr').hidden = true;
    if (/\.(xlsx|xls|ods)$/i.test(f.name)) { toast('Reading the workbook…'); await loadXLSXLib(); const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' }); ST.book = { wb, name: f.name }; let D = null, lastErr = null; for (const sh of wb.SheetNames) { try { const d = sheetToDataset(wb, f.name, sh); if (!D || d.n * d.cols.length > D.n * D.cols.length) D = d; } catch (e) { lastErr = e; } } if (!D) throw lastErr || new Error('No sheet with data found.'); setData(D); }
    else { ST.book = null; setData(U.readTable(await readFileText(f), f.name)); }
  } catch (e) { showLoadErr(e.message); }
}
function showLoadErr(m) { const el = $('#loadErr'); el.textContent = m; el.hidden = false; if (ST.D) toast(m); }
function setData(D) {
  D.rows = Array.from({ length: D.n }, (_, i) => U.rowOf(D, i));
  ST.D = D; const t = D.cols.findIndex(c => c.role === 'target');
  ST.cfg = { target: t, features: [], task: U.guessTask(D.cols[t]), impute: 'mean', scale: 'standard', logTarget: false, val: .15, test: .15, seed: 1, stratify: true };
  syncFeatures(); ST.sel = ST.cfg.features.length ? ST.cfg.features[0] : t >= 0 ? t : 0; ST.active = null; ST.res = null; TR = null; PP.reset && PP.reset();
  $('#dataEmpty').hidden = true; $('#dataLoaded').hidden = false; $('#pasteBox').hidden = true;
  const ss = $('#sheetSel'); if (ST.book && ST.book.wb.SheetNames.length > 1) { ss.hidden = false; ss.innerHTML = ST.book.wb.SheetNames.map(s => `<option${s === D.meta.sheet ? ' selected' : ''}>${esc(s)}</option>`).join(''); } else ss.hidden = true;
  renderData(); cfgChanged(); go('data'); window.scrollTo(0, 0);
}
function syncFeatures() { const D = ST.D; ST.cfg.features = D.cols.map((c, j) => j).filter(j => D.cols[j].role === 'feature'); ST.cfg.target = D.cols.findIndex(c => c.role === 'target'); }
const drop = $('#drop');
['dragenter', 'dragover'].forEach(ev => document.addEventListener(ev, e => { if (ST.page === 'data') { e.preventDefault(); drop.classList.add('over'); } }));
['dragleave', 'drop'].forEach(ev => document.addEventListener(ev, e => { if (ev === 'dragleave' && e.relatedTarget) return; drop.classList.remove('over'); }));
document.addEventListener('drop', e => { if (ST.page !== 'data') return; e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) loadFile(f); });
$('#file').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadFile(f); e.target.value = ''; });
$('#pasteBtn').addEventListener('click', () => { $('#pasteBox').hidden = false; $('#pasteText').focus(); });
$('#pasteCancel').addEventListener('click', () => { $('#pasteBox').hidden = true; });
$('#pasteLoad').addEventListener('click', () => { try { $('#loadErr').hidden = true; setData(U.readTable($('#pasteText').value, 'Pasted data')); } catch (e) { showLoadErr(e.message); } });
$('#replaceBtn').addEventListener('click', () => { $('#dataLoaded').hidden = true; $('#dataEmpty').hidden = false; window.scrollTo(0, 0); });
$('#sheetSel').addEventListener('change', e => { try { setData(sheetToDataset(ST.book.wb, ST.book.name, e.target.value)); } catch (er) { showLoadErr(er.message); } });
$$('[data-demo]').forEach(b => b.addEventListener('click', () => {
  if (b.dataset.demo === 'iris') { setData(U.readTable(IRIS, 'iris.csv (demo)')); return; }
  const r = U.rng(2024), rows = ['x1,x2,x3,x4,x5,x6,x7,y'];
  for (let i = 0; i < 400; i++) { const x = Array.from({ length: 7 }, () => r()); const y = 10 * Math.sin(Math.PI * x[0] * x[1]) + 20 * (x[2] - .5) ** 2 + 10 * x[3] + 5 * x[4] + U.gauss(r); rows.push([...x.map(v => v.toFixed(4)), y.toFixed(3)].join(',')); }
  setData(U.readTable(rows.join('\n'), 'friedman1.csv (synthetic demo)'));
}));

/* ---------- Data page rendering ---------- */
const TYPE_LABEL = { num: 'Numeric', cat: 'Category', text: 'Text' };
function renderData() {
  const D = ST.D, c = ST.cfg; if (!D) return;
  $('#dsTitle').textContent = D.name;
  const sep = { ',': 'comma', ';': 'semicolon', '\t': 'tab', '|': 'pipe', xlsx: 'Excel' }[D.meta.delim] || '';
  $('#dsMeta').textContent = `${D.n.toLocaleString()} rows · ${D.cols.length} columns${sep ? ' · ' + sep + (D.meta.delim === 'xlsx' ? '' : ' separated') : ''}${D.meta.dc ? ' · decimal commas' : ''}${D.meta.hasHeader === false ? ' · no header row found, columns were numbered' : ''}`;
  $('#colList').innerHTML = D.cols.map((col, j) => `<div class="crow ${col.role}${j === ST.sel ? ' sel' : ''}" data-j="${j}">
    <span class="nm" title="${esc(col.name)}">${esc(col.name)}</span><canvas width="144" height="56" data-spark="${j}" aria-hidden="true"></canvas>
    <span class="meta"><select data-role="${j}" aria-label="Role of ${esc(col.name)}"><option value="feature"${col.role === 'feature' ? ' selected' : ''}>Input</option><option value="target"${col.role === 'target' ? ' selected' : ''}>Target</option><option value="ignore"${col.role === 'ignore' ? ' selected' : ''}>Ignore</option></select><select data-type="${j}" aria-label="Type of ${esc(col.name)}">${['num', 'cat', 'text'].map(t => `<option value="${t}"${col.type === t ? ' selected' : ''}>${TYPE_LABEL[t]}</option>`).join('')}</select><span>${col.uniq.toLocaleString()} distinct</span>${col.missing ? `<span class="miss">${pct(col.missing / D.n)} missing</span>` : ''}</span></div>`).join('');
  $$('[data-spark]').forEach(cv => spark(cv, D.cols[+cv.dataset.spark]));
  $$('#taskSeg button').forEach(b => b.setAttribute('aria-pressed', b.dataset.task === c.task));
  const tc = D.cols[c.target]; $('#taskNote').textContent = tc ? `Predicting “${tc.name}”` : 'Choose a target column';
  $('#impute').value = c.impute; $('#scale').value = c.scale; $('#logT').checked = c.logTarget; $('#logRow').hidden = c.task !== 'reg'; $('#stratRow').hidden = c.task !== 'cls'; $('#strat').checked = c.stratify;
  $('#valPct').value = Math.round(c.val * 100); $('#testPct').value = Math.round(c.test * 100); $('#valOut').textContent = Math.round(c.val * 100) + '%'; $('#testOut').textContent = Math.round(c.test * 100) + '%'; $('#seed').value = c.seed;
  renderSplit(); renderProfile(); renderCorr(); renderPreview();
}
function spark(cv, col) {
  palFor(cv); const g = cv.getContext('2d'), W = cv.width, H = cv.height; g.clearRect(0, 0, W, H);
  if (col.type === 'num') { const v = col.values.filter(Number.isFinite); if (!v.length) return; const B = 18, lo = col.stats.min, hi = col.stats.max, h = Array(B).fill(0); v.forEach(x => h[Math.min(B - 1, Math.floor((x - lo) / ((hi - lo) || 1) * B))]++); const mx = Math.max(...h); g.fillStyle = col.role === 'target' ? PAL.cat[0] : PAL.other; h.forEach((c, i) => { const bh = Math.max(2, c / mx * (H - 4)); rr(g, i * W / B + 1.5, H - bh, W / B - 3, bh, 2); g.fill(); }); }
  else if (col.counts) { const top = col.counts.slice(0, 8), mx = top[0] ? top[0][1] : 1; top.forEach(([, c], i) => { g.fillStyle = col.role === 'target' ? ccol(i) : PAL.other; const bw = W / 8, bh = Math.max(2, c / mx * (H - 4)); rr(g, i * bw + 2, H - bh, bw - 4, bh, 2); g.fill(); }); }
}
$('#colList').addEventListener('change', e => {
  const D = ST.D, t = e.target;
  if (t.dataset.role !== undefined) { const j = +t.dataset.role; if (t.value === 'target') { D.cols.forEach(c => { if (c.role === 'target') c.role = 'feature'; }); ST.cfg.task = U.guessTask(D.cols[j]); ST.cfg.logTarget = false; } D.cols[j].role = t.value; syncFeatures(); ST.sel = j; }
  if (t.dataset.type !== undefined) { const j = +t.dataset.type, col = D.cols[j]; U.setType(col, t.value); if (t.value === 'text' && col.role === 'feature') col.role = 'ignore'; D.rows = Array.from({ length: D.n }, (_, i) => U.rowOf(D, i)); if (col.role === 'target') ST.cfg.task = U.guessTask(col); syncFeatures(); ST.sel = j; }
  renderData(); cfgChanged();
});
$('#colList').addEventListener('click', e => { const r = e.target.closest('.crow'); if (!r || e.target.closest('select')) return; ST.sel = +r.dataset.j; $$('.crow').forEach(q => q.classList.toggle('sel', q === r)); renderProfile(); });
$('#taskSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; ST.cfg.task = b.dataset.task; if (ST.cfg.task === 'cls') ST.cfg.logTarget = false; renderData(); cfgChanged(); });
[['impute', 'impute'], ['scale', 'scale']].forEach(([id, k]) => $('#' + id).addEventListener('change', e => { ST.cfg[k] = e.target.value; renderSplit(); cfgChanged(); }));
$('#logT').addEventListener('change', e => { ST.cfg.logTarget = e.target.checked; renderSplit(); renderProfile(); cfgChanged(); });
$('#strat').addEventListener('change', e => { ST.cfg.stratify = e.target.checked; renderSplit(); cfgChanged(); });
$('#seed').addEventListener('change', e => { ST.cfg.seed = Math.max(1, +e.target.value || 1); renderSplit(); cfgChanged(); });
['valPct', 'testPct'].forEach(id => $('#' + id).addEventListener('input', e => { const v = +e.target.value / 100; if (id === 'valPct') ST.cfg.val = v; else ST.cfg.test = v; if (ST.cfg.val + ST.cfg.test > .7) { if (id === 'valPct') ST.cfg.test = Math.max(.05, .7 - v); else ST.cfg.val = Math.max(0, .7 - v); } $('#valPct').value = Math.round(ST.cfg.val * 100); $('#testPct').value = Math.round(ST.cfg.test * 100); $('#valOut').textContent = Math.round(ST.cfg.val * 100) + '%'; $('#testOut').textContent = Math.round(ST.cfg.test * 100) + '%'; renderSplit(); }));
['valPct', 'testPct'].forEach(id => $('#' + id).addEventListener('change', cfgChanged));
$('#toModel').addEventListener('click', () => { if (!dataReady()) { toast('Set a target column and at least one input first'); return; } go('model'); });
function renderSplit() {
  const D = ST.D, c = ST.cfg, w = []; let html = '';
  if (c.target < 0) { $('#splitSum').innerHTML = ''; $('#splitBar').innerHTML = ''; $('#dataWarn').innerHTML = '<p class="note bad">Set one column’s role to Target: the value you want to predict.</p>'; return; }
  const sp = U.split(D, c), used = sp.tr.length + sp.va.length + sp.te.length, tc = D.cols[c.target];
  $('#splitBar').innerHTML = [['tr', sp.tr.length], ['va', sp.va.length], ['te', sp.te.length]].filter(s => s[1] > 0).map(([k, n]) => `<i style="flex:${n};background:var(--${k})"></i>`).join('');
  const sn = (n, l, k) => `<div><b>${n.toLocaleString()}</b><span>${k ? `<i style="background:var(--${k})"></i>` : ''}${l}</span></div>`;
  $('#splitSum').innerHTML = `<div class="ssum">${sn(sp.tr.length, 'Train', 'tr')}${sn(sp.va.length, 'Validation', 'va')}${sn(sp.te.length, 'Test', 'te')}${sn(c.features.length, c.features.length === 1 ? 'Input' : 'Inputs')}</div><p class="hint" id="splitUse">${used.toLocaleString()} of ${D.n.toLocaleString()} rows usable.</p>`;
  if (!c.features.length) w.push(['bad', 'Choose at least one input column.']);
  if (used < D.n) w.push(['', `${D.n - used} rows are left out: ${c.task === 'reg' && c.logTarget ? 'target missing or not positive (needed for the log transform)' : 'target missing'}${c.impute === 'drop' ? ' or an input missing' : ''}.`]);
  if (c.task === 'reg' && tc.type !== 'num') w.push(['bad', `“${tc.name}” is not numeric, so it cannot be a regression target. Switch the task to classification or change its type.`]);
  if (c.task === 'reg' && tc.type === 'num' && tc.uniq <= 10) w.push(['', `The target has only ${tc.uniq} distinct values. If these are categories, switch to classification.`]);
  if (c.task === 'cls') { const cnt = {}; [...sp.tr, ...sp.va, ...sp.te].forEach(i => { const k = String(tc.values[i]); cnt[k] = (cnt[k] || 0) + 1; }); const k = Object.keys(cnt).length; if (k > 30) w.push(['bad', `The target has ${k} distinct values. For a measured quantity, choose regression.`]); const small = Object.entries(cnt).filter(([, v]) => v < 5); if (small.length && k <= 30) w.push(['', `Some classes have fewer than 5 rows (${small.slice(0, 4).map(s => esc(s[0])).join(', ')}). Scores for them will be unreliable.`]); }
  if (used < 40 && used > 0) w.push(['', 'Small dataset. Linear, polynomial, Gaussian process and k-NN models usually do best; test scores will vary with the split seed.']);
  c.features.forEach(j => { const col = D.cols[j]; if (col.missing / D.n > .4) w.push(['', `“${col.name}” is ${pct(col.missing / D.n)} missing.`]); if (col.type === 'cat' && col.uniq > 40) w.push(['', `“${col.name}” has ${col.uniq} categories; all but the 40 most common are grouped as “other”.`]); });
  if (sp.va.length === 0) w.push(['', 'No validation rows: early stopping is off and live training scores use the training rows.']);
  $('#dataWarn').innerHTML = w.map(([k, m]) => `<p class="note ${k}">${m}</p>`).join('');
}
function renderPreview() {
  const D = ST.D, n = Math.min(200, D.n);
  $('#prevNote').textContent = `First ${n} of ${D.n.toLocaleString()} rows`;
  $('#prevTable').innerHTML = `<table class="tb"><thead><tr><th>#</th>${D.cols.map(c => `<th class="${c.role === 'target' ? 'tg' : c.role === 'ignore' ? 'ig' : ''}">${esc(c.name)}</th>`).join('')}</tr></thead><tbody>${Array.from({ length: n }, (_, i) => `<tr><td>${i + 1}</td>${D.cols.map(c => { const v = c.values[i]; return `<td class="${c.role === 'ignore' ? 'ig' : ''}">${v == null || (typeof v === 'number' && !Number.isFinite(v)) ? '<span class="miss">missing</span>' : esc(typeof v === 'number' ? fmt(v, 6) : v)}</td>`; }).join('')}</tr>`).join('')}</tbody></table>`;
}
function renderCorr() {
  const D = ST.D, c = ST.cfg, el = $('#corrBars'); if (c.target < 0) { el.innerHTML = ''; return; }
  const sp = U.split(D, c), idx = sp.tr.length ? sp.tr : U.validRows(D, c), tc = D.cols[c.target];
  const nums = c.features.filter(j => D.cols[j].type === 'num'); if (!nums.length) { el.innerHTML = '<p class="hint">No numeric inputs selected.</p>'; return; }
  let rows;
  if (c.task === 'reg' && tc.type === 'num') { const y = idx.map(i => c.logTarget ? Math.log(tc.values[i]) : tc.values[i]); rows = nums.map(j => ({ j, r: U.pearson(idx.map(i => D.cols[j].values[i]), y) })); }
  else { rows = nums.map(j => { const x = idx.map(i => D.cols[j].values[i]), y = idx.map(i => String(tc.values[i])), m = U.mean(x), g = {}; x.forEach((v, q) => { if (!Number.isFinite(v)) return; (g[y[q]] = g[y[q]] || []).push(v); }); let sb = 0, st = 0; x.forEach(v => { if (Number.isFinite(v)) st += (v - m) ** 2; }); Object.values(g).forEach(a => sb += a.length * (U.mean(a) - m) ** 2); return { j, r: st > 0 ? Math.sqrt(sb / st) : NaN }; }); }
  rows.sort((a, b) => Math.abs(b.r || 0) - Math.abs(a.r || 0));
  $('#corrNote').textContent = c.task === 'reg' ? 'Pearson r' : 'Correlation ratio η';
  el.innerHTML = rows.slice(0, 30).map(o => `<div class="bar"><span title="${esc(D.cols[o.j].name)}">${esc(D.cols[o.j].name)}</span><span class="track">${c.task === 'reg' ? `<span class="fill" style="position:absolute;top:0;height:100%;${o.r >= 0 ? 'left:50%' : `right:50%`};width:${Math.abs(o.r || 0) * 50}%;background:var(${o.r >= 0 ? '--pos' : '--neg'});border-radius:${o.r >= 0 ? '0 99px 99px 0' : '99px 0 0 99px'}"></span><span style="position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--surface)"></span>` : `<span class="fill" style="width:${(o.r || 0) * 100}%"></span>`}</span><b>${fmt(o.r, 2)}</b></div>`).join('') + (c.task === 'reg' ? `<div class="key" style="margin-top:6px"><span><i class="dot" style="background:var(--pos)"></i>Rises with the target</span><span><i class="dot" style="background:var(--neg)"></i>Falls as it rises</span></div>` : '') + (rows.length > 30 ? `<p class="hint">${rows.length - 30} more not shown</p>` : '');
}
function renderProfile() {
  const D = ST.D, j = clamp(ST.sel, 0, D.cols.length - 1), col = D.cols[j], c = ST.cfg; if (!col) return;
  $('#profTitle').textContent = col.name; $('#profType').textContent = TYPE_LABEL[col.type] + (col.role === 'target' ? ' · target' : col.role === 'ignore' ? ' · ignored' : ' · input');
  const tile = (v, l) => `<div class="t${String(v).length > 9 ? ' long' : ''}"><b>${v}</b><span>${l}</span></div>`;
  $('#profStats').innerHTML = col.type === 'num' ? tile(fmt(col.stats.mean), 'Mean') + tile(fmt(col.stats.sd), 'Std. dev.') + tile(fmt(col.stats.min), 'Min') + tile(fmt(col.stats.median), 'Median') + tile(fmt(col.stats.max), 'Max') + tile(col.missing, 'Missing')
    : tile(col.uniq, 'Categories') + tile(esc(String(col.stats.top).slice(0, 14)), 'Most common') + tile(col.missing, 'Missing');
  drawProfile(col); drawRelation(j);
}
function axes(ctx, W, H, m, xr, yr, xl, yl) {
  ctx.strokeStyle = PAL.grid; ctx.lineWidth = 1; ctx.font = `13px ${FONT}`; ctx.fillStyle = PAL.ink3;
  const X = v => m.l + (v - xr[0]) / ((xr[1] - xr[0]) || 1) * (W - m.l - m.r), Y = v => H - m.b - (v - yr[0]) / ((yr[1] - yr[0]) || 1) * (H - m.t - m.b);
  const nx = W < 360 ? 3 : 5, ny = H < 200 ? 3 : 5;
  ctx.textAlign = 'right'; for (const v of niceTicks(yr[0], yr[1], ny)) { const y = Y(v); if (y < m.t - 1 || y > H - m.b + 1) continue; ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(W - m.r, y); ctx.stroke(); ctx.fillText(fmt(v, 3), m.l - 6, y + 4); }
  const xlw = xl ? Math.min(W * .6, ctx.measureText(xl).width) + 12 : 0; ctx.textAlign = 'center'; for (const v of niceTicks(xr[0], xr[1], nx)) { const x = X(v), tw = ctx.measureText(fmt(v, 3)).width / 2; if (x < m.l - 1 || x > W - m.r + 1 || (xl && x + tw > W - m.r - xlw && m.b < 34)) continue; ctx.fillText(fmt(v, 3), x, H - m.b + 16); }
  if (xl) { ctx.textAlign = 'right'; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, xl, W * .6), W - m.r, H - 4); }
  if (yl) { ctx.textAlign = 'left'; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, yl, W * .7), m.l, m.t - 8); }
  ctx.textAlign = 'left'; return { X, Y };
}
function drawProfile(col) {
  const { ctx, W, H } = fitCanvas($('#profC')); ctx.clearRect(0, 0, W, H);
  if (col.type === 'num') {
    const v = col.values.filter(Number.isFinite); if (!v.length) return; const B = clamp(Math.round(Math.sqrt(v.length)), 6, 40), lo = col.stats.min, hi = col.stats.max, h = Array(B).fill(0);
    v.forEach(x => h[Math.min(B - 1, Math.floor((x - lo) / ((hi - lo) || 1) * B))]++); const mx = Math.max(...h), m = { l: 44, r: 10, t: 22, b: 24 };
    const { X, Y } = axes(ctx, W, H, m, [lo, hi || lo + 1], [0, mx * 1.08], null, 'Rows');
    ctx.fillStyle = PAL.cat[0]; h.forEach((c, i) => { const x0 = X(lo + (hi - lo) * i / B), x1 = X(lo + (hi - lo) * (i + 1) / B), w = Math.max(1, Math.min(24, x1 - x0 - 2)); if (c) { rr(ctx, (x0 + x1) / 2 - w / 2, Y(c), w, Y(0) - Y(c), [Math.min(4, w / 2), Math.min(4, w / 2), 0, 0]); ctx.fill(); } });
  } else {
    const top = col.counts.slice(0, 12), mx = top[0] ? top[0][1] : 1, lw = Math.min(140, W * .35), bh = Math.min(22, (H - 10) / top.length - 4);
    ctx.font = `13px ${FONT}`; top.forEach(([k, c], i) => { const y = 6 + i * (bh + 4); ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, k, lw - 8), 0, y + bh * .75); ctx.fillStyle = col.role === 'target' ? ccol(i) : PAL.cat[0]; rr(ctx, lw, y, Math.max(2, (W - lw - 50) * c / mx), bh, [0, 4, 4, 0]); ctx.fill(); ctx.fillStyle = PAL.ink3; ctx.fillText(c, lw + (W - lw - 50) * c / mx + 6, y + bh * .75); });
    if (col.counts.length > 12) { ctx.fillStyle = PAL.ink3; ctx.fillText(`+ ${col.counts.length - 12} more`, 0, H - 4); }
  }
}
function drawRelation(j) {
  const D = ST.D, c = ST.cfg, { ctx, W, H } = fitCanvas($('#relC')); ctx.clearRect(0, 0, W, H); const note = $('#relNote');
  if (c.target < 0 || j === c.target) { $('#relTitle').textContent = 'Relation to the target'; note.textContent = j === c.target ? 'This is the target column.' : ''; return; }
  const col = D.cols[j], tc = D.cols[c.target], idx = U.validRows(D, c), m = { l: 48, r: 12, t: 22, b: 24 };
  $('#relTitle').textContent = `${col.name} vs ${tc.name}`;
  if (col.type === 'num' && c.task === 'reg' && tc.type === 'num') {
    const xs = idx.map(i => col.values[i]), ys = idx.map(i => tc.values[i]).map(v => c.logTarget ? Math.log(v) : v), ok = xs.map((x, q) => Number.isFinite(x) && Number.isFinite(ys[q]));
    const xv = xs.filter((_, q) => ok[q]), yv = ys.filter((_, q) => ok[q]); if (!xv.length) return;
    const xr = [Math.min(...xv), Math.max(...xv)], yr = [Math.min(...yv), Math.max(...yv)], pad = a => [a[0] - (a[1] - a[0]) * .05, a[1] + (a[1] - a[0]) * .05];
    const { X, Y } = axes(ctx, W, H, m, pad(xr), pad(yr), col.name, (c.logTarget ? 'log ' : '') + tc.name);
    ctx.fillStyle = alpha(PAL.cat[0], .55); xv.forEach((x, q) => { ctx.beginPath(); ctx.arc(X(x), Y(yv[q]), 3, 0, 7); ctx.fill(); });
    note.textContent = `Pearson r = ${fmt(U.pearson(xv, yv), 2)} across ${xv.length} rows.`;
  } else if (col.type === 'num' && c.task === 'cls') {
    const cls = U.classesOf(D, c, idx).slice(0, 10), xs = idx.map(i => col.values[i]).filter(Number.isFinite); if (!xs.length) return; const xr = [Math.min(...xs), Math.max(...xs)], lw = Math.min(120, W * .3), rh = (H - 30) / cls.length;
    const X = v => lw + (v - xr[0]) / ((xr[1] - xr[0]) || 1) * (W - lw - 14); ctx.font = `13px ${FONT}`;
    cls.forEach((k, q) => { const v = idx.filter(i => String(tc.values[i]) === k).map(i => col.values[i]).filter(Number.isFinite), y = 8 + q * rh + rh / 2; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, k, lw - 8), 0, y + 4); const r = U.rng(q + 1); ctx.fillStyle = rgbs(crgb(q), .5); v.forEach(x => { ctx.beginPath(); ctx.arc(X(x), y + (r() - .5) * rh * .6, 2.6, 0, 7); ctx.fill(); }); const q1 = U.quantile(v, .25), q3 = U.quantile(v, .75), md = U.median(v); ctx.strokeStyle = PAL.ink; ctx.lineWidth = 1.5; ctx.strokeRect(X(q1), y - rh * .3, X(q3) - X(q1), rh * .6); ctx.beginPath(); ctx.moveTo(X(md), y - rh * .32); ctx.lineTo(X(md), y + rh * .32); ctx.stroke(); });
    ctx.fillStyle = PAL.ink3; ctx.textAlign = 'left'; ctx.fillText(fmt(xr[0], 3), lw, H - 4); ctx.textAlign = 'right'; ctx.fillText(fmt(xr[1], 3), W - 14, H - 4); ctx.textAlign = 'left';
    note.textContent = 'Boxes show the middle half of each class; the line is the median.';
  } else if (col.type !== 'num' && c.task === 'reg' && tc.type === 'num') {
    const g = {}; idx.forEach(i => { const k = col.values[i] ?? '(missing)'; (g[k] = g[k] || []).push(c.logTarget ? Math.log(tc.values[i]) : tc.values[i]); }); const ks = Object.keys(g).sort((a, b) => g[b].length - g[a].length).slice(0, 12), all = ks.flatMap(k => g[k]), yr = [Math.min(...all), Math.max(...all)];
    const lw = Math.min(130, W * .3), rh = (H - 30) / ks.length, X = v => lw + (v - yr[0]) / ((yr[1] - yr[0]) || 1) * (W - lw - 14); ctx.font = `13px ${FONT}`;
    ks.forEach((k, q) => { const y = 8 + q * rh + rh / 2, r = U.rng(q + 3); ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, k, lw - 8), 0, y + 4); ctx.fillStyle = alpha(PAL.cat[0], .45); g[k].forEach(v => { ctx.beginPath(); ctx.arc(X(v), y + (r() - .5) * rh * .6, 2.6, 0, 7); ctx.fill(); }); const mm = U.mean(g[k]); ctx.fillStyle = PAL.ink; rr(ctx, X(mm) - 1.5, y - rh * .35, 3, rh * .7, 1.5); ctx.fill(); });
    ctx.fillStyle = PAL.ink3; ctx.fillText(fmt(yr[0], 3), lw, H - 4); ctx.textAlign = 'right'; ctx.fillText(fmt(yr[1], 3) + ' ' + tc.name, W - 14, H - 4); ctx.textAlign = 'left';
    note.textContent = 'Each dot is a row; the dark mark is the category mean.';
  } else {
    const ks = col.counts ? col.counts.slice(0, 10).map(e => e[0]) : [], cls = U.classesOf(D, c, idx).slice(0, 10), lw = Math.min(130, W * .3), rh = (H - 16) / Math.max(1, ks.length); ctx.font = `13px ${FONT}`;
    ks.forEach((k, q) => { const rows = idx.filter(i => col.values[i] === k), n = rows.length || 1, y = 4 + q * rh; ctx.fillStyle = PAL.ink2; ctx.fillText(fitText(ctx, k, lw - 8), 0, y + rh * .6); let x = lw; cls.forEach((cl, ci) => { const w = rows.filter(i => String(tc.values[i]) === cl).length / n * (W - lw - 10); if (w > 2) { ctx.fillStyle = ccol(ci); ctx.fillRect(x, y + rh * .15, w - 2, Math.min(24, rh * .65)); } x += w; }); });
    note.textContent = 'Bars show the class mix within each category.';
  }
}

/* ---------- start page picture: a small network drawn between the table and the chart ---------- */
(function heroArt() {
  const L = [[410, [130, 180, 230, 280]], [490, [105, 155, 205, 255, 305]], [570, [155, 205, 255]]], R = U.rng(11), lit = { '0,1': 1, '1,0': 1, '1,3': 1, '2,1': 1 };
  let e = '', s = '', n = '', d = '';
  const curve = (x0, y0, x1, y1, t) => { const xm = (x0 + x1) / 2, u = 1 - t; return [u * u * u * x0 + 3 * u * u * t * xm + 3 * u * t * t * xm + t * t * t * x1, u * u * u * y0 + 3 * u * u * t * y0 + 3 * u * t * t * y1 + t * t * t * y1]; };
  for (let l = 0; l < 2; l++) L[l][1].forEach((y0, i) => L[l + 1][1].forEach((y1, j) => {
    const w = R() * 2 - 1, x0 = L[l][0] + 15, x1 = L[l + 1][0] - 15, xm = (x0 + x1) / 2;
    e += `<path class="${w >= 0 ? 'ep' : 'en'}" d="M${x0} ${y0}C${xm} ${y0} ${xm} ${y1} ${x1} ${y1}" stroke-width="${(1 + Math.abs(w) * 2.2).toFixed(1)}" stroke-opacity="${(.22 + Math.abs(w) * .55).toFixed(2)}"/>`;
    if ((i * 7 + j * 3 + l) % 5 === 0) { const [px, py] = curve(x0, y0, x1, y1, .25 + R() * .5); s += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="10" fill="url(#hvSig)"/><circle class="sig" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.6"/>`; }
  }));
  L.forEach(([x, ys], l) => ys.forEach((y, j) => { n += `<circle cx="${x}" cy="${y}" r="15" fill="url(#${lit[l + ',' + j] ? 'hvLit' : 'hvNode'})"/><circle class="ring" cx="${x}" cy="${y}" r="15"/>`; }));
  for (let i = 0; i < 15; i++) { const x = 700 + i * 12.5, y = 290 - (x - 690) * 144 / 196 + (R() - .5) * 26; d += `<circle class="dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="5.5"/>`; }
  $('#hvEdges').innerHTML = e + s; $('#hvNodes').innerHTML = n; $('#hvDots').innerHTML = d;
})();
