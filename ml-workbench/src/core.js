/* ===== core: utilities, data import, preprocessing, splits, metrics (no DOM) ===== */
const U = (() => {
  const rng = seed => { let s = (Math.abs(Math.floor(seed)) % 2147483646) + 1; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; };
  const gauss = r => { let u = 0; while (!u) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); };
  const shuffle = (a, r) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const argmax = a => { let m = 0; for (let i = 1; i < a.length; i++) if (a[i] > a[m]) m = i; return m; };
  const softmax = (z, T = 1) => { let m = -Infinity; for (const v of z) m = Math.max(m, v / T); const e = z.map(v => Math.exp(v / T - m)); const s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); };
  const sig = z => 1 / (1 + Math.exp(-z));
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const mean = a => { let s = 0, n = 0; for (const v of a) if (Number.isFinite(v)) { s += v; n++; } return n ? s / n : NaN; };
  const std = a => { const m = mean(a); let s = 0, n = 0; for (const v of a) if (Number.isFinite(v)) { s += (v - m) ** 2; n++; } return n > 1 ? Math.sqrt(s / (n - 1)) : 0; };
  const quantile = (a, q) => { const s = a.filter(Number.isFinite).sort((x, y) => x - y); if (!s.length) return NaN; const p = (s.length - 1) * q, i = Math.floor(p), f = p - i; return s[i] + (s[Math.min(i + 1, s.length - 1)] - s[i]) * f; };
  const median = a => quantile(a, .5);

  /* ---------- reading delimited text ---------- */
  const MISSING = new Set(['', 'na', 'n/a', 'nan', 'null', 'none', '?', '-', '--', '#n/a', 'missing', '#value!', '#div/0!']);
  const isMissing = s => s == null || (typeof s === 'number' ? !Number.isFinite(s) : MISSING.has(String(s).trim().toLowerCase()));
  function countOutside(line, d) { let q = false, c = 0; for (const ch of line) { if (ch === '"') q = !q; else if (ch === d && !q) c++; } return c; }
  function detectDelim(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim()).slice(0, 40); let best = ',', bs = -1;
    for (const d of ['\t', ';', ',', '|']) { const c = lines.map(l => countOutside(l, d)); if (!c[0]) continue; const same = c.filter(v => v === c[0]).length / c.length, sc = same * 10 + Math.min(c[0], 60) / 60; if (sc > bs) { bs = sc; best = d; } }
    return best;
  }
  function parseRows(text, d) {
    const rows = []; let row = [], cur = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
      else if (c === '"' && cur.trim() === '') { q = true; cur = ''; }
      else if (c === d) { row.push(cur); cur = ''; }
      else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); rows.push(row); row = []; cur = ''; }
      else cur += c;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows.filter(r => r.some(v => v.trim() !== ''));
  }
  const RX_COMMA = /^[-+]?(\d{1,3}([ . ]\d{3})+|\d+),\d+(e[-+]?\d+)?$/i, RX_DOT = /^[-+]?(\d{1,3}(,\d{3})+|\d*)\.\d+(e[-+]?\d+)?$/i, RX_NUM = /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%?$/i;
  function toNum(s, dc) {
    if (typeof s === 'number') return Number.isFinite(s) ? s : NaN; if (isMissing(s)) return NaN;
    let t = String(s).trim().replace(/[\s ']/g, '');
    if (dc) t = t.replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'); else t = t.replace(/,(?=\d{3}(\D|$))/g, '');
    if (!RX_NUM.test(t)) return NaN; let v = parseFloat(t); if (t.endsWith('%')) v /= 100; return v;
  }
  function readTable(text, name) {
    text = text.replace(/^﻿/, ''); const delim = detectDelim(text), rows = parseRows(text, delim);
    if (rows.length < 2) throw new Error('The file needs at least two rows (a header and one data row).');
    let comma = 0, dot = 0; for (const r of rows.slice(1, 400)) for (const v of r) { const t = v.trim(); if (RX_COMMA.test(t)) comma++; else if (RX_DOT.test(t)) dot++; }
    const dc = comma > dot;
    const first = rows[0], numFirst = first.filter(v => Number.isFinite(toNum(v, dc))).length, hasHeader = numFirst < first.length / 2;
    const width = Math.max(...rows.slice(0, 200).map(r => r.length));
    let head = hasHeader ? first.map((h, j) => h.trim() || 'column ' + (j + 1)) : Array.from({ length: width }, (_, j) => 'column ' + (j + 1));
    while (head.length < width) head.push('column ' + (head.length + 1));
    const seen = {}; head = head.map(h => { seen[h] = (seen[h] || 0) + 1; return seen[h] > 1 ? `${h} (${seen[h]})` : h; });
    const body = (hasHeader ? rows.slice(1) : rows).map(r => { const o = r.slice(0, head.length); while (o.length < head.length) o.push(''); return o; });
    return buildDataset(head, body, name, { delim, dc, hasHeader });
  }
  function buildDataset(head, body, name, meta = {}) {
    const n = body.length;
    const cols = head.map((h, j) => { const raw = body.map(r => r[j] == null ? '' : String(r[j])); return makeCol(h, raw, meta.dc, n); });
    const D = { name, n, cols, meta };
    // default roles: last usable column is the target
    let t = -1; for (let j = cols.length - 1; j >= 0; j--) if (cols[j].role !== 'ignore') { t = j; break; }
    if (t >= 0) cols[t].role = 'target';
    return D;
  }
  function makeCol(name, raw, dc, n, force) {
    const nm = raw.filter(s => !isMissing(s)), nums = nm.map(s => toNum(s, dc)), numOK = nums.filter(Number.isFinite).length;
    const uniq = new Set(nm.map(s => s.trim())).size;
    let type = force || (nm.length && numOK / nm.length >= .95 ? 'num' : uniq <= Math.max(30, n * .25) ? 'cat' : 'text');
    const c = { name, raw, type, dc, missing: raw.length - nm.length, uniq };
    setType(c, type);
    const idLike = /^(id|index|idx|nr|no\.?|#|row|sample.?id|unnamed: ?0)$/i.test(name.trim());
    const seqInt = c.type === 'num' && uniq === n && n > 10 && c.values.every((v, i) => i === 0 || v > c.values[i - 1]) && c.values.every(Number.isInteger);
    c.role = c.type === 'text' || idLike || seqInt ? 'ignore' : 'feature';
    return c;
  }
  function setType(c, type) {
    c.type = type;
    if (type === 'num') { c.values = c.raw.map(s => toNum(s, c.dc)); const v = c.values.filter(Number.isFinite); c.stats = { min: Math.min(...v), max: Math.max(...v), mean: mean(v), sd: std(v), median: median(v), q1: quantile(v, .25), q3: quantile(v, .75) }; c.missing = c.values.length - v.length; }
    else { c.values = c.raw.map(s => isMissing(s) ? null : s.trim()); const cnt = {}; for (const v of c.values) if (v != null) cnt[v] = (cnt[v] || 0) + 1; c.counts = Object.entries(cnt).sort((a, b) => b[1] - a[1]); c.stats = { top: c.counts[0] ? c.counts[0][0] : '' }; c.missing = c.values.filter(v => v == null).length; }
    c.uniq = type === 'num' ? new Set(c.values.filter(Number.isFinite)).size : c.counts.length;
  }
  const rowOf = (D, i) => D.cols.map(c => c.values[i]);

  /* ---------- setup checks, split, preprocessing ---------- */
  function guessTask(c) { if (!c) return 'reg'; if (c.type !== 'num') return 'cls'; return c.uniq <= Math.min(10, Math.max(2, c.values.length * .05)) && c.values.filter(Number.isFinite).every(Number.isInteger) ? 'cls' : 'reg'; }
  function validRows(D, cfg) {
    const t = D.cols[cfg.target], out = [];
    for (let i = 0; i < D.n; i++) {
      const v = t.values[i]; if (cfg.task === 'reg' ? !(Number.isFinite(v) && (!cfg.logTarget || v > 0)) : (v == null || (typeof v === 'number' && !Number.isFinite(v)))) continue;
      if (cfg.impute === 'drop' && cfg.features.some(j => { const x = D.cols[j].values[i]; return x == null || (typeof x === 'number' && !Number.isFinite(x)); })) continue;
      out.push(i);
    }
    return out;
  }
  function classesOf(D, cfg, rows) { const t = D.cols[cfg.target]; const s = [...new Set(rows.map(i => String(t.values[i])))]; const allNum = s.every(v => Number.isFinite(+v)); return s.sort((a, b) => allNum ? +a - +b : a.localeCompare(b)); }
  function split(D, cfg) {
    const rows = validRows(D, cfg), r = rng(cfg.seed || 1), fv = cfg.val, ft = cfg.test, out = { tr: [], va: [], te: [] };
    const take = arr => { shuffle(arr, r); const n = arr.length; let nt = Math.round(n * ft), nv = Math.round(n * fv); if (ft > 0 && n >= 3) nt = Math.max(1, nt); if (nt + nv > n - 2) { nv = Math.max(0, n - 2 - nt); } out.te.push(...arr.slice(0, nt)); out.va.push(...arr.slice(nt, nt + nv)); out.tr.push(...arr.slice(nt + nv)); };
    if (cfg.task === 'cls' && cfg.stratify) { const g = {}; const t = D.cols[cfg.target]; rows.forEach(i => (g[String(t.values[i])] = g[String(t.values[i])] || []).push(i)); Object.keys(g).sort().forEach(k => take(g[k])); }
    else take(rows.slice());
    return out;
  }
  function fitPrep(D, cfg, idx) {
    const groups = [], names = [], src = [];
    for (const j of cfg.features) {
      const c = D.cols[j];
      if (c.type === 'num') {
        const v = idx.map(i => c.values[i]).filter(Number.isFinite), lo = v.length ? Math.min(...v) : 0, hi = v.length ? Math.max(...v) : 1;
        const fill = v.length ? (cfg.impute === 'median' ? median(v) : mean(v)) : 0;
        let a = 0, b = 1; if (cfg.scale === 'standard') { a = mean(v); b = std(v) || 1; } else if (cfg.scale === 'minmax') { a = lo; b = (hi - lo) || 1; }
        groups.push({ j, kind: 'num', start: names.length, len: 1, fill, a, b, lo, hi, med: median(v) }); names.push(c.name); src.push(groups.length - 1);
      } else {
        const cnt = {}; idx.forEach(i => { const v = c.values[i]; if (v != null) cnt[v] = (cnt[v] || 0) + 1; });
        const all = Object.entries(cnt).sort((a, b) => b[1] - a[1]), cats = all.slice(0, 40).map(e => e[0]), other = all.length > 40;
        groups.push({ j, kind: 'cat', start: names.length, len: cats.length + (other ? 1 : 0), cats, other, mode: cats[0] });
        cats.forEach(v => { names.push(`${c.name} = ${v}`); src.push(groups.length - 1); }); if (other) { names.push(`${c.name} = (other)`); src.push(groups.length - 1); }
      }
    }
    const d = names.length;
    const encode = row => {
      const x = new Array(d).fill(0);
      for (const g of groups) {
        const v = row[g.j];
        if (g.kind === 'num') { const t = Number.isFinite(v) ? v : g.fill; x[g.start] = (t - g.a) / g.b; }
        else { const vv = v == null ? g.mode : String(v); let k = g.cats.indexOf(vv); if (k < 0) k = g.other ? g.cats.length : 0; x[g.start + k] = 1; }
      }
      return x;
    };
    return { groups, names, src, d, encode, unscale: (fi, v) => { const g = groups[src[fi]]; return g.kind === 'num' ? v * g.b + g.a : v; } };
  }
  function fitTarget(D, cfg, idx) {
    const c = D.cols[cfg.target];
    if (cfg.task === 'reg') {
      const t = idx.map(i => cfg.logTarget ? Math.log(c.values[i]) : c.values[i]), m = mean(t), s = std(t) || 1;
      return { task: 'reg', name: c.name, m, s, log: !!cfg.logTarget, k: 1, enc: v => ((cfg.logTarget ? Math.log(v) : v) - m) / s, dec: z => { const v = z * s + m; return cfg.logTarget ? Math.exp(v) : v; } };
    }
    const classes = classesOf(D, cfg, validRows(D, cfg));
    return { task: 'cls', name: c.name, classes, k: classes.length, enc: v => classes.indexOf(String(v)), dec: p => classes[argmax(p)] };
  }

  /* ---------- metrics ---------- */
  function regMetrics(y, p) {
    const n = y.length; if (!n) return null; const m = mean(y); let ssr = 0, sst = 0, ae = 0, ape = 0, na = 0, mx = 0;
    for (let i = 0; i < n; i++) { const e = y[i] - p[i]; ssr += e * e; sst += (y[i] - m) ** 2; ae += Math.abs(e); mx = Math.max(mx, Math.abs(e)); if (Math.abs(y[i]) > 1e-12) { ape += Math.abs(e / y[i]); na++; } }
    return { n, r2: sst > 0 ? 1 - ssr / sst : NaN, rmse: Math.sqrt(ssr / n), mae: ae / n, mape: na ? ape / na * 100 : NaN, maxErr: mx };
  }
  function clsMetrics(y, P, k) {
    const n = y.length; if (!n) return null; const cm = Array.from({ length: k }, () => Array(k).fill(0)); let ll = 0, ok = 0;
    P.forEach((p, i) => { const c = argmax(p); cm[y[i]][c]++; if (c === y[i]) ok++; ll -= Math.log(Math.max(1e-12, p[y[i]])); });
    const per = cm.map((r, c) => { const tp = cm[c][c], fp = cm.reduce((s, rr, q) => s + (q !== c ? rr[c] : 0), 0), fn = r.reduce((s, v) => s + v, 0) - tp, pr = tp + fp ? tp / (tp + fp) : 0, re = tp + fn ? tp / (tp + fn) : 0; return { precision: pr, recall: re, f1: pr + re ? 2 * pr * re / (pr + re) : 0, support: tp + fn }; });
    let auc = NaN; if (k === 2) { const s = P.map((p, i) => [p[1], y[i]]).sort((a, b) => a[0] - b[0]); let rank = 0, pos = 0, sumR = 0; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j++; const avg = (i + j + 1) / 2; for (let q = i; q < j; q++) if (s[q][1] === 1) { sumR += avg; pos++; } rank = j; i = j; } const neg = n - pos; if (pos && neg) auc = (sumR - pos * (pos + 1) / 2) / (pos * neg); }
    const sup = per.filter(c => c.support > 0);
    return { n, acc: ok / n, f1: sup.reduce((s, c) => s + c.f1, 0) / Math.max(1, sup.length), logloss: ll / n, auc, cm, per };
  }
  function pearson(a, b) { const ma = mean(a), mb = mean(b); let sab = 0, sa = 0, sb = 0, n = 0; for (let i = 0; i < a.length; i++) { if (!Number.isFinite(a[i]) || !Number.isFinite(b[i])) continue; sab += (a[i] - ma) * (b[i] - mb); sa += (a[i] - ma) ** 2; sb += (b[i] - mb) ** 2; n++; } return n > 2 && sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : NaN; }

  /* ---------- linear algebra & stats ---------- */
  function chol(A) { const n = A.length, L = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < n; i++) { const Li = L[i], Ai = A[i]; for (let j = 0; j <= i; j++) { const Lj = L[j]; let s = Ai[j]; for (let k = 0; k < j; k++) s -= Li[k] * Lj[k]; if (i === j) { if (s <= 0 || !Number.isFinite(s)) return null; Li[i] = Math.sqrt(s); } else Li[j] = s / Lj[j]; } } return L; }
  function fwd(L, b) { const n = L.length, x = new Float64Array(n); for (let i = 0; i < n; i++) { let s = b[i]; const Li = L[i]; for (let k = 0; k < i; k++) s -= Li[k] * x[k]; x[i] = s / Li[i]; } return x; }
  function bwd(L, b) { const n = L.length, x = new Float64Array(n); for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= L[k][i] * x[k]; x[i] = s / L[i][i]; } return x; }
  const cholSolve = (L, b) => bwd(L, fwd(L, b));
  function lgamma(z) { const c = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7]; if (z < .5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * z))) - lgamma(1 - z); z -= 1; let x = c[0]; for (let i = 1; i < 9; i++) x += c[i] / (z + i); const t = z + 7.5; return .5 * Math.log(2 * Math.PI) + (z + .5) * Math.log(t) - t + Math.log(x); }
  function betacf(a, b, x) { const FP = 1e-300; let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < FP) d = FP; d = 1 / d; let h = d; for (let m = 1; m <= 300; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; h *= d * c; aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < FP) d = FP; c = 1 + aa / c; if (Math.abs(c) < FP) c = FP; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 3e-14) break; } return h; }
  function ibeta(a, b, x) { if (x <= 0) return 0; if (x >= 1) return 1; const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x)); return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b; }
  const tPval = (t, df) => df > 0 && Number.isFinite(t) ? ibeta(df / 2, .5, df / (df + t * t)) : NaN;

  return { rng, gauss, shuffle, argmax, softmax, sig, clamp, mean, std, quantile, median, isMissing, toNum, readTable, buildDataset, makeCol, setType, rowOf, guessTask, validRows, classesOf, split, fitPrep, fitTarget, regMetrics, clsMetrics, pearson, chol, fwd, bwd, cholSolve, tPval };
})();
if (typeof module !== 'undefined') module.exports = U;
