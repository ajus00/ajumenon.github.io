/* Stock Lab engine: indicators, pattern rules, valuation and backtests.
   Pure functions, no DOM. Rules follow the three source texts listed on the page. */
(function (root) {
'use strict';
const SL = {};
const last = a => a[a.length - 1];
const mean = a => a.reduce((s, x) => s + x, 0) / (a.length || 1);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/* ---------- data ---------- */
function toNum(s, vol) {
  if (s == null) return NaN;
  s = String(s).trim().replace(/["\s ]/g, '');
  if (!s) return NaN;
  if (/^-?\d{1,3}([,.]\d{3}){2,}$/.test(s) || (vol && /^\d{1,3}([,.]\d{3})+$/.test(s))) s = s.replace(/[,.]/g, '');
  else if (s.includes(',') && s.includes('.')) s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (s.includes(',')) s = s.replace(',', '.');
  return parseFloat(s);
}
function toDate(s) {
  s = String(s).trim().replace(/"/g, '').split(/[ T]/)[0];
  let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/))) return m[1] + '-' + m[2].padStart(2, '0') + '-' + m[3].padStart(2, '0');
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/))) {
    let a = +m[1], b = +m[2];
    if (b > 12) [a, b] = [b, a];               // US order when the second part cannot be a month
    return m[3] + '-' + String(b).padStart(2, '0') + '-' + String(a).padStart(2, '0');
  }
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})$/))) return m[1] + '-' + m[2] + '-' + m[3];
  const t = Date.parse(s);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}
SL.parseCSV = function (text) {
  const lines = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(l => l.trim());
  if (lines.length < 2) throw new Error('Need a header row and at least one data row.');
  let hi = lines.findIndex(l => /date|datum|time/i.test(l));
  if (hi < 0) throw new Error('No header row with a Date column found.');
  const head = lines[hi];
  const sep = [';', '\t', ','].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  const split = l => sep === ',' ? l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map(x => x.replace(/,$/, '')).slice(0, -1) : l.split(sep);
  const cols = split(head).map(h => h.replace(/"/g, '').trim().toLowerCase());
  const find = (...pats) => { for (const p of pats) { const i = cols.findIndex(c => p.test(c)); if (i >= 0) return i; } return -1; };
  const ix = {
    d: find(/^date$/, /date|datum|time/), o: find(/^open/, /open|öppn/), h: find(/^high/, /high|högst/), l: find(/^low/, /low|lägst/),
    c: find(/^close$/, /^adj.?close/, /clos|last|senast|stäng/), v: find(/^volume$/, /total volume/, /volum/)
  };
  if (ix.d < 0 || ix.c < 0) throw new Error('Need at least Date and Close columns.');
  const bars = [];
  for (const line of lines.slice(hi + 1)) {
    const p = split(line), d = toDate(p[ix.d]), c = toNum(p[ix.c]);
    if (!d || !Number.isFinite(c) || c <= 0) continue;
    let o = ix.o >= 0 ? toNum(p[ix.o]) : NaN, h = ix.h >= 0 ? toNum(p[ix.h]) : NaN, l = ix.l >= 0 ? toNum(p[ix.l]) : NaN, v = ix.v >= 0 ? toNum(p[ix.v], true) : NaN;
    bars.push({ d, o, h, l, c, v: Number.isFinite(v) ? v : 0 });
  }
  bars.sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0);
  const out = [];
  for (const b of bars) {
    const prev = last(out);
    if (prev && prev.d === b.d) continue;
    if (!Number.isFinite(b.o) || b.o <= 0) b.o = prev ? prev.c : b.c;
    if (!Number.isFinite(b.h) || b.h <= 0) b.h = Math.max(b.o, b.c);
    if (!Number.isFinite(b.l) || b.l <= 0) b.l = Math.min(b.o, b.c);
    b.h = Math.max(b.h, b.o, b.c); b.l = Math.min(b.l, b.o, b.c);
    out.push(b);
  }
  if (out.length < 30) throw new Error('Only ' + out.length + ' usable rows. At least 30 daily bars are needed, 250 or more for the 200-day average.');
  return out;
};

function rng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
/* Synthetic price series for the demo. Not real market data. */
SL.sample = function (kind, seedOverride) {
  const P = {
    uptrend: { seed: 22, p0: 82, reg: [[120, .0004, .012], [90, .0022, .013], [45, -.0016, .015], [110, .0019, .012], [35, -.0008, .011], [120, .0013, .012]] },
    topping: { seed: 24, p0: 140, reg: [[150, .0018, .012], [40, .0001, .013], [32, -.0021, .013], [34, .0022, .012], [30, -.0026, .014], [60, -.0004, .015], [174, -.0011, .015]] },
    basing: { seed: 20, p0: 210, reg: [[170, -.0019, .016], [45, .0004, .014], [30, -.0022, .015], [32, .0024, .014], [30, -.0023, .014], [50, .0026, .013], [163, .0012, .012]] }
  }[kind] || null;
  if (!P) throw new Error('Unknown sample');
  const r = rng(seedOverride || P.seed), g = () => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) / .707; };
  const n = P.reg.reduce((s, x) => s + x[0], 0), bars = [];
  const days = []; const dt = new Date(Date.UTC(2026, 11, 11));
  while (days.length < n) { const wd = dt.getUTCDay(); if (wd && wd < 6) days.unshift(dt.toISOString().slice(0, 10)); dt.setUTCDate(dt.getUTCDate() - 1); }
  let c = P.p0, i = 0;
  for (const [len, mu, sd] of P.reg) for (let k = 0; k < len; k++, i++) {
    const o = c * (1 + g() * sd * .28), ret = mu + g() * sd, cl = o * (1 + ret);
    const h = Math.max(o, cl) * (1 + Math.abs(g()) * sd * .45), l = Math.min(o, cl) * (1 - Math.abs(g()) * sd * .45);
    const v = Math.round(9e5 * (1 + Math.abs(ret) / sd * .9 + (mu > 0 === ret > 0 ? .25 : 0)) * (.7 + r() * .6));
    bars.push({ d: days[i], o: +o.toFixed(2), h: +h.toFixed(2), l: +l.toFixed(2), c: +cl.toFixed(2), v });
    c = cl;
  }
  return bars;
};

/* ---------- indicators ---------- */
SL.sma = function (x, n) { const o = new Array(x.length).fill(null); let s = 0; for (let i = 0; i < x.length; i++) { s += x[i]; if (i >= n) s -= x[i - n]; if (i >= n - 1) o[i] = s / n; } return o; };
SL.rsi = function (c, n = 14) {
  const o = new Array(c.length).fill(null); if (c.length <= n) return o;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = c[i] - c[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n; o[n] = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  for (let i = n + 1; i < c.length; i++) { const d = c[i] - c[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; o[i] = l === 0 ? 100 : 100 - 100 / (1 + g / l); }
  return o;
};
SL.atr = function (b, n = 14) {
  const o = new Array(b.length).fill(null); if (b.length <= n) return o;
  const tr = b.map((x, i) => i ? Math.max(x.h - x.l, Math.abs(x.h - b[i - 1].c), Math.abs(x.l - b[i - 1].c)) : x.h - x.l);
  let a = mean(tr.slice(1, n + 1)); o[n] = a;
  for (let i = n + 1; i < b.length; i++) { a = (a * (n - 1) + tr[i]) / n; o[i] = a; }
  return o;
};
SL.adx = function (b, n = 14) {
  const N = b.length, adx = new Array(N).fill(null), pdi = adx.slice(), mdi = adx.slice();
  if (N < 2 * n + 1) return { adx, pdi, mdi };
  let tr = 0, pd = 0, md = 0; const dx = [];
  for (let i = 1; i < N; i++) {
    const up = b[i].h - b[i - 1].h, dn = b[i - 1].l - b[i].l;
    const t = Math.max(b[i].h - b[i].l, Math.abs(b[i].h - b[i - 1].c), Math.abs(b[i].l - b[i - 1].c));
    const p = up > dn && up > 0 ? up : 0, m = dn > up && dn > 0 ? dn : 0;
    if (i <= n) { tr += t; pd += p; md += m; if (i < n) continue; }
    else { tr = tr - tr / n + t; pd = pd - pd / n + p; md = md - md / n + m; }
    pdi[i] = tr ? 100 * pd / tr : 0; mdi[i] = tr ? 100 * md / tr : 0;
    const s = pdi[i] + mdi[i]; dx.push(s ? 100 * Math.abs(pdi[i] - mdi[i]) / s : 0);
    if (dx.length === n) adx[i] = mean(dx);
    else if (dx.length > n) adx[i] = (adx[i - 1] * (n - 1) + last(dx)) / n;
  }
  return { adx, pdi, mdi };
};

/* ---------- swings, trend, levels ---------- */
SL.pivots = function (b, k = 5) {
  const p = [];
  for (let i = k; i < b.length - k; i++) {
    let hi = true, lo = true;
    for (let j = i - k; j <= i + k; j++) { if (j === i) continue; if (b[j].h > b[i].h || (j < i && b[j].h === b[i].h)) hi = false; if (b[j].l < b[i].l || (j < i && b[j].l === b[i].l)) lo = false; }
    if (hi) p.push({ i, t: 'H', p: b[i].h }); if (lo) p.push({ i, t: 'L', p: b[i].l });
  }
  const z = [];                                   // alternate highs and lows, keeping the extreme
  for (const q of p) { const a = last(z); if (a && a.t === q.t) { if ((q.t === 'H' && q.p > a.p) || (q.t === 'L' && q.p < a.p)) z[z.length - 1] = q; } else z.push(q); }
  return z;
};
SL.trend = function (b, piv) {
  const H = piv.filter(x => x.t === 'H').slice(-2), L = piv.filter(x => x.t === 'L').slice(-2);
  let dir = 0, text = 'Too few swings to read a structure';
  if (H.length === 2 && L.length === 2) {
    const hh = H[1].p > H[0].p, hl = L[1].p > L[0].p;
    if (hh && hl) { dir = 1; text = 'Higher highs and higher lows'; }
    else if (!hh && !hl) { dir = -1; text = 'Lower highs and lower lows'; }
    else text = hh ? 'Higher high but lower low: widening, no clear trend' : 'Lower high but higher low: narrowing, no clear trend';
    const c = last(b).c;                          // the sequence breaks when price takes out the last opposite swing
    if (dir === 1 && c < L[1].p) { dir = 0; text = 'Uptrend sequence broken: close below the last swing low'; }
    if (dir === -1 && c > H[1].p) { dir = 0; text = 'Downtrend sequence broken: close above the last swing high'; }
  }
  return { dir, text, H, L };
};
SL.levels = function (b, piv, atrPct) {
  const n = b.length, c = last(b).c, tol = clamp(atrPct * .6, .008, .03);
  const pts = piv.filter(x => x.i >= n - 260).sort((a, x) => a.p - x.p), groups = [];
  for (const q of pts) { const g = last(groups); if (g && q.p <= g.max * (1 + tol)) { g.items.push(q); g.max = q.p; } else groups.push({ items: [q], max: q.p }); }
  const lv = groups.map(g => ({ p: mean(g.items.map(x => x.p)), touches: g.items.length, lastI: Math.max(...g.items.map(x => x.i)), highs: g.items.filter(x => x.t === 'H').length, lows: g.items.filter(x => x.t === 'L').length }))
    .filter(l => l.touches >= 2).map(l => ({ ...l, kind: l.p < c ? 'support' : 'resistance', dist: (l.p - c) / c, flipped: (l.p < c && l.highs > l.lows) || (l.p > c && l.lows > l.highs) }));
  const pick = k => lv.filter(l => l.kind === k).sort((a, x) => Math.abs(a.dist) - Math.abs(x.dist)).slice(0, 3);
  return { support: pick('support'), resistance: pick('resistance') };
};

/* ---------- candlestick reversal patterns (handbook ch. 5, deck p. 32-38) ---------- */
SL.candles = function (b, atr, look = 30) {
  const out = [], N = b.length;
  for (let i = Math.max(12, N - look); i < N; i++) {
    const x = b[i], y = b[i - 1], a = atr[i - 1] || (x.h - x.l);
    const body = Math.abs(x.c - x.o), range = x.h - x.l; if (range <= 0) continue;
    const up = x.h - Math.max(x.o, x.c), lo = Math.min(x.o, x.c) - x.l, green = x.c > x.o;
    const move = b[i - 1].c - b[i - 8].c, prior = move < -a ? -1 : move > a ? 1 : 0;
    const yb = Math.abs(y.c - y.o), yg = y.c > y.o, yMid = (y.o + y.c) / 2;
    const small = body <= range * .35 && body > range * .03;
    const add = (name, dir, hi, loP, note) => out.push({ i, d: x.d, name, dir, hi, lo: loP, note });
    if (small && lo >= 2 * body && up <= Math.max(body * .5, range * .1)) {
      if (prior < 0) add('Hammer', 1, x.h, x.l, green ? 'Green body: slightly more bullish' : 'Red body: slightly less bullish');
      else if (prior > 0) add('Hanging man', -1, x.h, x.l, 'Hammer shape at the end of an up-move');
    }
    if (small && up >= 2 * body && lo <= Math.max(body * .5, range * .1)) {
      if (prior > 0) add('Shooting star', -1, x.h, x.l, green ? 'Green body: slightly less bearish' : 'Red body: slightly more bearish');
      else if (prior < 0) add('Inverted hammer', 1, x.h, x.l, 'Considered a little less bullish than a hammer');
    }
    const H2 = Math.max(x.h, y.h), L2 = Math.min(x.l, y.l);
    if (yb > 0 && body > yb) {
      if (prior < 0 && !yg && green && x.o <= y.c && x.c >= y.o) add('Bullish engulfing', 1, H2, L2, 'Green body covers the prior red body');
      if (prior > 0 && yg && !green && x.o >= y.c && x.c <= y.o) add('Bearish engulfing', -1, H2, L2, 'Red body covers the prior green body');
    }
    if (prior < 0 && !yg && green && yb > a * .4 && x.o < y.c && x.c > yMid && x.c < y.o) add('Piercing pattern', 1, H2, L2, 'Closes above the midpoint of the prior red body');
    if (prior > 0 && yg && !green && yb > a * .4 && x.o > y.c && x.c < yMid && x.c > y.o) add('Dark cloud cover', -1, H2, L2, 'Closes below the midpoint of the prior green body');
    if (body <= range * .08 && prior !== 0 && range > a * .5) add('Doji', 0, x.h, x.l, 'Indecision after a ' + (prior > 0 ? 'rise' : 'fall') + ': a caution, not a direction');
    if (yb > a * .8 && body < yb * .5 && body > 0 && green !== yg && Math.max(x.o, x.c) < Math.max(y.o, y.c) && Math.min(x.o, x.c) > Math.min(y.o, y.c)) add('Harami', 0, H2, L2, 'Small body inside a large one: can break either way');
  }
  for (const p of out) {                          // confirmation: trigger level broken within the next three bars
    p.status = 'unconfirmed'; p.left = 0;
    const end = Math.min(N - 1, p.i + 3);
    if (p.dir === 0) { p.status = 'caution'; continue; }
    for (let j = p.i + 1; j <= end; j++) {
      if (p.dir > 0 && b[j].l < p.lo) { p.status = 'failed'; break; }
      if (p.dir < 0 && b[j].h > p.hi) { p.status = 'failed'; break; }
      if ((p.dir > 0 && b[j].h > p.hi) || (p.dir < 0 && b[j].l < p.lo)) { p.status = 'confirmed'; p.ci = j; break; }
    }
    if (p.status === 'unconfirmed' && N - 1 < p.i + 3) { p.status = 'pending'; p.left = p.i + 3 - (N - 1); }
    p.trigger = p.dir > 0 ? p.hi : p.lo; p.stop = p.dir > 0 ? p.lo : p.hi;
  }
  return out.reverse();
};

/* ---------- classical chart patterns (handbook ch. 4, deck p. 17-45) ---------- */
function line(pts) {                              // least squares through pivot points
  const n = pts.length, mx = mean(pts.map(p => p.i)), my = mean(pts.map(p => p.p));
  let sxx = 0, sxy = 0; for (const p of pts) { sxx += (p.i - mx) ** 2; sxy += (p.i - mx) * (p.p - my); }
  const m = sxx ? sxy / sxx : 0; return { m, at: i => my + m * (i - mx) };
}
SL.patterns = function (b, piv, atr) {
  const N = b.length, c = last(b).c, res = [], near = (a, x, t) => Math.abs(a - x) / Math.max(a, x) <= t;
  const firstClose = (from, test) => { for (let j = from; j < N; j++) if (test(b[j].c, j)) return j; return -1; };
  const z = piv.filter(p => p.i >= N - 200);
  const tryRev = (top) => {
    const s = top ? 1 : -1, E = top ? 'H' : 'L', q = z.slice();
    while (q.length && last(q).t !== E) q.pop();
    if (q.length < 3) return null;
    const A = q.slice(-5), has5 = A.length === 5 && A[0].t === E, [e1, m1, e2, m2, e3] = A;
    const worse = (x, y, t) => s * (x - y) > t * y;       // x beyond y by more than t, in the pattern's direction
    if (has5 && N - e3.i <= 80) {
      const lead = z[z.indexOf(e1) - 1];
      if (worse(e2.p, e1.p, .02) && worse(e2.p, e3.p, .02) && near(e1.p, e3.p, .07) && (!lead || s * (e1.p - lead.p) > 0)) {
        const nl = line([m1, m2]), bi = firstClose(e3.i + 1, (cl, j) => s * (cl - nl.at(j)) < 0);
        const inval = firstClose(e3.i + 1, cl => s * (cl - e2.p) > 0);
        if (inval < 0 || (bi >= 0 && bi < inval)) {
          const h = Math.abs(e2.p - nl.at(e2.i)), brk = bi >= 0 ? nl.at(bi) : nl.at(N - 1);
          return { name: top ? 'Head and shoulders top' : 'Inverse head and shoulders', dir: -s, active: bi >= 0, bi, level: brk, target: brk - s * h, stop: e3.p, lines: [[m1.i, nl.at(m1.i), N - 1, nl.at(N - 1)]], marks: [e1, e2, e3],
            note: top ? 'Complete only on a break of the neckline. The deck rates it among the lowest failure rates.' : 'Mirror image of the top; the deck notes it has been less profitable than the top.' };
        }
      }
      if (near(e1.p, e2.p, .03) && near(e2.p, e3.p, .03) && near(e1.p, e3.p, .03)) {
        const neck = top ? Math.min(m1.p, m2.p) : Math.max(m1.p, m2.p), ext = top ? Math.max(e1.p, e2.p, e3.p) : Math.min(e1.p, e2.p, e3.p);
        if (Math.abs(ext - neck) / ext >= .04) {
          const bi = firstClose(e3.i + 1, cl => s * (cl - neck) < 0), inval = firstClose(e3.i + 1, cl => s * (cl - ext) > .01 * ext);
          if (inval < 0 || (bi >= 0 && bi < inval)) return { name: top ? 'Triple top' : 'Triple bottom', dir: -s, active: bi >= 0, bi, level: neck, target: neck - s * Math.abs(ext - neck), stop: ext, lines: [[e1.i, ext, N - 1, ext], [e1.i, neck, N - 1, neck]], marks: [e1, e2, e3],
            note: top ? 'Three tests of resistance that failed.' : 'Average performer; the deck says to watch for failures.' };
        }
      }
    }
    const B = q.slice(-3); if (B.length < 3 || B[0].t !== E) return null;
    const [d1, mid, d2] = B;
    if (N - d2.i > 60 || d2.i - d1.i < 8) return null;
    const ext = top ? Math.max(d1.p, d2.p) : Math.min(d1.p, d2.p), lead = z[z.indexOf(d1) - 1];
    if (!near(d1.p, d2.p, .03) || Math.abs(ext - mid.p) / ext < .04 || (lead && s * (d1.p - lead.p) < .04 * d1.p)) return null;
    const bi = firstClose(d2.i + 1, cl => s * (cl - mid.p) < 0), inval = firstClose(d2.i + 1, cl => s * (cl - ext) > .01 * ext);
    if (inval >= 0 && (bi < 0 || inval < bi)) return null;
    return { name: top ? 'Double top' : 'Double bottom', dir: -s, active: bi >= 0, bi, level: mid.p, target: mid.p - s * Math.abs(ext - mid.p), stop: ext, lines: [[d1.i, ext, N - 1, ext], [mid.i, mid.p, N - 1, mid.p]], marks: [d1, d2],
      note: 'Two tests of the same level. Price must break the middle reversal point before the pattern counts.' };
  };
  for (const t of [true, false]) { const r = tryRev(t); if (r) res.push(r); }

  /* converging and parallel bounds: triangles, rectangle, wedges */
  const win = piv.filter(p => p.i >= N - 130), Hs = win.filter(p => p.t === 'H').slice(-3), Ls = win.filter(p => p.t === 'L').slice(-3);
  if (Hs.length >= 2 && Ls.length >= 2) {
    const start = Math.min(Hs[0].i, Ls[0].i), up = line(Hs), lo = line(Ls), sH = up.m / c * 100, sL = lo.m / c * 100, flat = .035;
    const top = Math.max(...Hs.map(p => p.p)), bot = Math.min(...Ls.map(p => p.p)), h = top - bot, width0 = up.at(start) - lo.at(start), width1 = up.at(N - 1) - lo.at(N - 1);
    if (N - 1 - start >= 20 && h / c >= .04 && width0 > 0) {
      const fH = Math.abs(sH) < flat, fL = Math.abs(sL) < flat, conv = width1 < width0 * .8;
      let name = null, note = '';
      if (fH && fL) { name = 'Rectangle'; note = 'Trading range with many false breakouts: confirm before acting. Best case in the deck: breaking upward from a bottom.'; }
      else if (fH && sL > 0) { name = 'Ascending triangle'; note = 'Flat top, rising lows. Breaks upward more often, with many small false breakouts.'; }
      else if (sH < 0 && fL) { name = 'Descending triangle'; note = 'Falling highs, flat bottom. Breaks downward more often; an upward break has performed above average.'; }
      else if (sH < 0 && sL > 0) { name = 'Symmetrical triangle'; note = 'Converging bounds, each touched at least twice. Usually resolves in the direction of the prior trend.'; }
      else if (sH > 0 && sL > 0 && conv) { name = 'Rising wedge'; note = 'Both bounds rise and converge. Below-average performer; retracements are very common.'; }
      else if (sH < 0 && sL < 0 && conv) { name = 'Falling wedge'; note = 'Both bounds fall and converge. Below-average performer; retracements are very common.'; }
      else if (sH > 0 && sL > 0) { name = 'Rising channel'; note = 'Parallel rising bounds. The boundaries are where reversals are tried with small stops.'; }
      else if (sH < 0 && sL < 0) { name = 'Falling channel'; note = 'Parallel falling bounds. A close outside the channel breaks the trend.'; }
      if (name && width1 > -h) {
        const since = Math.max(last(Hs).i, last(Ls).i) + 1;
        const bu = firstClose(since, (cl, j) => cl > up.at(j) * 1.005), bd = firstClose(since, (cl, j) => cl < lo.at(j) * .995);
        const bi = bu >= 0 && (bd < 0 || bu < bd) ? bu : bd, dir = bi < 0 ? 0 : bi === bu ? 1 : -1;
        const level = bi < 0 ? null : dir > 0 ? up.at(bi) : lo.at(bi);
        let target = bi < 0 ? null : level + dir * h;
        if (name === 'Rising wedge' && dir < 0) target = bot;
        res.push({ name, dir, active: bi >= 0, bi, level, target, upper: up.at(N - 1), lower: lo.at(N - 1), height: h, stop: bi < 0 ? null : dir > 0 ? lo.at(N - 1) : up.at(N - 1),
          lines: [[start, up.at(start), N - 1, up.at(N - 1)], [start, lo.at(start), N - 1, lo.at(N - 1)]], marks: [...Hs, ...Ls], note });
      }
    }
  }
  /* flag or pennant: a sharp move, then a short quiet drift against it */
  for (let w = 6; w <= 18; w += 3) {
    const a = atr[N - 1 - w]; if (!a || N - w - 12 < 0) break;
    const p0 = b[N - 1 - w - 10].c, p1 = b[N - 1 - w].c, pole = p1 - p0, seg = b.slice(N - w);
    const hi = Math.max(...seg.map(x => x.h)), lo = Math.min(...seg.map(x => x.l)), drift = last(seg).c - seg[0].o;
    if (Math.abs(pole) >= 4 * a && Math.abs(pole) / p0 >= .07 && hi - lo <= Math.abs(pole) * .5 && drift * pole <= 0 && Math.abs(drift) < Math.abs(pole) * .4) {
      const dir = pole > 0 ? 1 : -1;
      res.push({ name: dir > 0 ? 'Bull flag' : 'Bear flag', dir: 0, bias: dir, active: false, bi: -1, level: dir > 0 ? hi : lo, target: (dir > 0 ? lo : hi) + pole, stop: dir > 0 ? lo : hi, lines: [[N - w, hi, N - 1, hi], [N - w, lo, N - 1, lo]], marks: [],
        note: 'Short pause after a steep move. The move out of it often equals the move in. Watch a close ' + (dir > 0 ? 'above' : 'below') + ' the flag.' });
      break;
    }
  }
  /* short-term: gaps, narrow range, inside bar */
  const st = [];
  for (let i = Math.max(1, N - 10); i < N; i++) {
    if (b[i].l > b[i - 1].h) { const filled = b.slice(i + 1).some(x => x.l <= b[i - 1].h); st.push({ name: 'Gap up', d: b[i].d, i, text: filled ? 'Since covered by a throwback: no action under the gap-pivot rule.' : 'Still open. Pivot rule: buy above the gap bar\'s high after a throwback that holds; stop at the gap low.', dir: filled ? 0 : 1 }); }
    if (b[i].h < b[i - 1].l) { const filled = b.slice(i + 1).some(x => x.h >= b[i - 1].l); st.push({ name: 'Gap down', d: b[i].d, i, text: filled ? 'Since covered by a pullback.' : 'Still open: supply overwhelmed demand between one close and the next open.', dir: filled ? 0 : -1 }); }
  }
  const rg = i => b[i].h - b[i].l, L = N - 1;
  if (N > 5 && rg(L) < Math.min(rg(L - 1), rg(L - 2), rg(L - 3))) st.push({ name: 'NR4', d: b[L].d, i: L, dir: 0, text: 'Narrowest range of four bars. New trends often start from quiet: watch a break of ' + b[L].h.toFixed(2) + ' or ' + b[L].l.toFixed(2) + '.' });
  if (N > 2 && b[L].h <= b[L - 1].h && b[L].l >= b[L - 1].l) st.push({ name: 'Inside bar', d: b[L].d, i: L, dir: 0, text: 'Range sits inside the prior bar: volatility is contracting.' });
  return { main: res, short: st };
};

/* ---------- volume (handbook ch. 3) ---------- */
SL.volume = function (b, dir) {
  const v = b.map(x => x.v), N = b.length; if (!v.some(x => x > 0)) return { ok: false, text: 'No volume in this data set.', score: 0 };
  const avg20 = mean(v.slice(-21, -1)), rel = avg20 ? last(v) / avg20 : 1, recent = mean(v.slice(-10)), base = mean(v.slice(-60, -10)) || recent, ratio = base ? recent / base : 1;
  const hi = ratio >= 1.1, lowV = ratio <= .9; let text, score = 0;
  if (dir > 0) { if (hi) { text = 'Rising on above-average volume: the up-move has participation.'; score = 1; } else if (lowV) { text = 'Rising on thin volume: lack of conviction, likely to retrace.'; score = -.5; } else text = 'Rising on average volume: neither confirms nor warns.'; }
  else if (dir < 0) { if (hi) { text = 'Falling on above-average volume: the down-move may travel further.'; score = -1; } else if (lowV) { text = 'Falling on thin volume: less conviction in the decline, may reverse.'; score = .5; } else text = 'Falling on average volume: neither confirms nor warns.'; }
  else text = lowV ? 'Quiet volume, typical of a range-bound phase.' : 'No trend to confirm; volume is ' + (hi ? 'above' : 'near') + ' its average.';
  return { ok: true, rel, ratio, text, score };
};

/* ---------- full technical read ---------- */
SL.analyse = function (b) {
  const c = b.map(x => x.c), N = b.length, px = c[N - 1];
  const s20 = SL.sma(c, 20), s50 = SL.sma(c, 50), s200 = SL.sma(c, 200), rsi = SL.rsi(c), atr = SL.atr(b), dm = SL.adx(b);
  const piv = SL.pivots(b, 5), tr = SL.trend(b, piv), atrPct = (atr[N - 1] || 0) / px, lv = SL.levels(b, piv, atrPct);
  const cd = SL.candles(b, atr), pt = SL.patterns(b, piv, atr);
  const recentDir = Math.sign(px - c[Math.max(0, N - 11)]), vol = SL.volume(b, tr.dir || recentDir);
  const sig = [], add = (name, value, score, w, note) => sig.push({ name, value, score: clamp(score, -1, 1), w, note });
  add('Swing structure', tr.dir > 0 ? 'Uptrend' : tr.dir < 0 ? 'Downtrend' : 'No trend', tr.dir, 2, tr.text);
  if (s200[N - 1] != null) add('Price vs 200-day average', (100 * (px / s200[N - 1] - 1)).toFixed(1) + ' %', px > s200[N - 1] ? 1 : -1, 1.5, px > s200[N - 1] ? 'Above the long-term average' : 'Below the long-term average');
  if (s50[N - 1] != null) { const slope = s50[N - 1] - s50[N - 11], up = px > s50[N - 1]; add('Price vs 50-day average', (100 * (px / s50[N - 1] - 1)).toFixed(1) + ' %', (up ? .5 : -.5) + (slope > 0 ? .5 : -.5), 1.5, (up ? 'Above' : 'Below') + ' a ' + (slope > 0 ? 'rising' : 'falling') + ' medium-term average'); }
  if (s200[N - 1] != null) {
    let x = -1; for (let i = N - 1; i > Math.max(200, N - 60); i--) if ((s50[i] > s200[i]) !== (s50[i - 1] > s200[i - 1])) { x = i; break; }
    const bull = s50[N - 1] > s200[N - 1];
    add('50-day vs 200-day', bull ? 'Above' : 'Below', bull ? 1 : -1, 1, x > 0 ? (bull ? 'Bullish' : 'Bearish') + ' crossover ' + (N - 1 - x) + ' bars ago' : 'No crossover in the last 60 bars');
  }
  const r = rsi[N - 1];
  if (r != null) add('RSI (14)', r.toFixed(0), r >= 70 ? -.5 : r <= 30 ? .5 : r >= 50 ? .3 : -.3, 1, r >= 70 ? 'Overbought: a bearish reversal pattern here is the short set-up in the handbook' : r <= 30 ? 'Oversold: a bullish reversal pattern here is the long set-up in the handbook' : 'Normal zone (30 to 70), ' + (r >= 50 ? 'upper' : 'lower') + ' half');
  const a = dm.adx[N - 1];
  if (a != null) { const d = dm.pdi[N - 1] > dm.mdi[N - 1] ? 1 : -1; add('ADX (14)', a.toFixed(0), a >= 25 ? d : a >= 20 ? d * .5 : 0, 1.5, a >= 20 ? 'Trending, ' + (d > 0 ? '+DI above −DI' : '−DI above +DI') : 'Below 20: not trending, so trend signals are less reliable'); }
  if (vol.ok) add('Volume', (vol.ratio * 100).toFixed(0) + ' % of normal', vol.score, 1, vol.text);
  const act = pt.main.filter(p => p.active).sort((x, y) => y.bi - x.bi)[0];
  if (act && N - 1 - act.bi <= 40) add('Chart pattern', act.name, act.dir, 1.5, 'Breakout ' + (N - 1 - act.bi) + ' bars ago, measured target ' + act.target.toFixed(2));
  const cc = cd.find(p => p.status === 'confirmed' && N - 1 - p.i <= 6);
  if (cc) add('Candlestick', cc.name, cc.dir * .6, .6, 'Confirmed ' + (N - 1 - cc.ci) + ' bars ago; no target, only entry and stop');
  const W = sig.reduce((s, x) => s + x.w, 0), score = Math.round(100 * sig.reduce((s, x) => s + x.w * x.score, 0) / W);
  const label = score >= 45 ? 'Bullish' : score >= 15 ? 'Leaning bullish' : score > -15 ? 'Mixed' : score > -45 ? 'Leaning bearish' : 'Bearish';
  return { N, px, s20, s50, s200, rsi, atr, adx: dm, piv, trend: tr, levels: lv, candles: cd, patterns: pt, volume: vol, signals: sig, score, label, atrPct };
};

/* ---------- business quality, growth and price (Stock Investing 101, lessons 2 to 4 and 7) ---------- */
SL.fundamentals = function (f) {
  const ok = x => Number.isFinite(x), pe = ok(f.price) && ok(f.eps) && f.eps > 0 ? f.price / f.eps : NaN;
  const chk = (group, name, v, pass, rule, unit) => ({ group, name, v, pass: ok(v) ? pass(v) : null, rule, unit });
  const checks = [
    chk('Good', 'Return on equity', f.roe, v => v > 12, 'above 12 %', '%'), chk('Good', 'Gross margin', f.gm, v => v > 30, 'above 30 %', '%'),
    chk('Good', 'Operating margin', f.om, v => v > 15, 'above 15 %', '%'), chk('Good', 'Interest coverage', f.ic, v => v > 3, 'above 3×', '×'),
    chk('Growing', 'Revenue growth, 5 years', f.revG, v => v > 4, 'above 4 % a year', '%'), chk('Growing', 'Earnings growth, 5 years', f.epsG, v => v > 4, 'above 4 % a year', '%'),
    chk('Cheap', 'P/E ratio', pe, v => v < 15, 'below 15×', '×'), chk('Cheap', 'Dividend yield', f.dy, v => v > 3, 'above 3 %', '%'), chk('Cheap', 'Price to book', f.pb, v => v < 2, 'below 2×', '×')
  ];
  const grp = g => { const c = checks.filter(x => x.group === g && x.pass !== null); return c.length ? { pass: c.filter(x => x.pass).length, n: c.length } : null; };
  const peG = ok(f.epsG) ? clamp(f.epsG, 7, 30) : NaN;
  const peQ = ok(f.roe) ? (f.roe < 10 ? 8 : f.roe < 12 ? 10 : f.roe < 15 ? 15 : f.roe < 20 ? 20 : 25) : NaN;
  const fairPE = ok(peG) && ok(peQ) ? (peG + peQ) / 2 : ok(peG) ? peG : peQ;
  return { pe, checks, good: grp('Good'), growing: grp('Growing'), cheap: grp('Cheap'), peG, peQ, fairPE, relValue: ok(fairPE) && f.eps > 0 ? fairPE * f.eps : NaN };
};
SL.dcf = function (o) {
  const { fcf, g1, g2, gt, r } = o; if (!(fcf > 0) || !(r > gt)) return NaN;
  let v = 0, cf = fcf;
  for (let t = 1; t <= 10; t++) { cf *= 1 + (t <= 5 ? g1 : g2) / 100; v += cf / (1 + r / 100) ** t; }
  return v + cf * (1 + gt / 100) / ((r - gt) / 100) / (1 + r / 100) ** 10;
};
SL.mos = (value, price) => Number.isFinite(value) && value > 0 && price > 0 ? (value - price) / value : NaN;

/* ---------- backtests: long only, signal on the close, trade at the next open ---------- */
SL.rules = {
  cross: { name: '50-day above 200-day', need: 210 }, above50: { name: 'Close above 50-day', need: 60 }, breakout: { name: '20-day breakout', need: 40 },
  rsi: { name: 'RSI back above 30', need: 40 }, candle: { name: 'Confirmed bullish candle', need: 40 }
};
SL.backtest = function (b, rule, cost = .001) {
  const N = b.length, c = b.map(x => x.c), s50 = SL.sma(c, 50), s200 = SL.sma(c, 200), rsi = SL.rsi(c), atr = SL.atr(b);
  const cds = rule === 'candle' ? SL.candles(b, atr, N) : [], cAt = {}; for (const p of cds) if (p.dir > 0 && p.status === 'confirmed') cAt[p.ci] = p;
  const hh = (i, n) => Math.max(...b.slice(i - n, i).map(x => x.h)), ll = (i, n) => Math.min(...b.slice(i - n, i).map(x => x.l));
  const start = SL.rules[rule].need; if (N < start + 20) return { ok: false, need: start + 20 };
  let pos = null; const trades = [], eq = new Array(N).fill(1); let cash = 1;
  for (let i = start; i < N; i++) {
    if (pos && pos.stop && b[i].l <= pos.stop) { const px = Math.min(b[i].o, pos.stop); cash *= px / pos.px * (1 - cost); trades.push({ in: pos.i, out: i, ret: px / pos.px * (1 - cost) ** 2 - 1 }); pos = null; }
    eq[i] = pos ? cash * c[i] / pos.px : cash;
    if (i === N - 1) break;
    let enter = false, exit = false, stop = null;
    if (rule === 'cross') { enter = s50[i] > s200[i]; exit = !enter; }
    else if (rule === 'above50') { enter = c[i] > s50[i]; exit = !enter; }
    else if (rule === 'breakout') { enter = c[i] > hh(i, 20); exit = c[i] < ll(i, 10); }
    else if (rule === 'rsi') { enter = rsi[i - 1] != null && rsi[i - 1] < 30 && rsi[i] >= 30; exit = !!pos && (rsi[i] > 70 || i - pos.i >= 20); }
    else if (rule === 'candle') { enter = !!cAt[i]; stop = enter ? cAt[i].lo : null; exit = !!pos && i - pos.i >= 10; }
    if (pos && exit) { const px = b[i + 1].o; cash *= px / pos.px * (1 - cost); trades.push({ in: pos.i, out: i + 1, ret: px / pos.px * (1 - cost) ** 2 - 1 }); pos = null; }
    else if (!pos && enter && !exit) { pos = { i: i + 1, px: b[i + 1].o, stop }; cash *= 1 - cost; }
  }
  let open = null; if (pos) open = { in: pos.i, ret: c[N - 1] / pos.px * (1 - cost) - 1 };
  const all = open ? trades.concat([{ ...open, out: N - 1, open: true }]) : trades, wins = all.filter(t => t.ret > 0);
  let peak = 0, dd = 0, bpeak = 0, bdd = 0, inMkt = 0; const bh = eq.map((_, i) => i < start ? 1 : c[i] / c[start]);
  for (let i = start; i < N; i++) { peak = Math.max(peak, eq[i]); dd = Math.max(dd, 1 - eq[i] / peak); bpeak = Math.max(bpeak, bh[i]); bdd = Math.max(bdd, 1 - bh[i] / bpeak); }
  for (const t of all) inMkt += t.out - t.in;
  const gw = wins.reduce((s, t) => s + t.ret, 0), gl = -all.filter(t => t.ret <= 0).reduce((s, t) => s + t.ret, 0);
  return { ok: true, start, trades: all, n: all.length, win: all.length ? wins.length / all.length : NaN, avg: all.length ? mean(all.map(t => t.ret)) : NaN, total: eq[N - 1] - 1, hold: bh[N - 1] - 1, dd, bdd, exposure: inMkt / (N - start), pf: gl ? gw / gl : NaN, eq, bh, years: (N - start) / 252 };
};

/* ---------- position size (deck: protective stops decide capital at risk before entry) ---------- */
SL.size = function (o) {
  const perShare = Math.abs(o.entry - o.stop); if (!(perShare > 0) || !(o.account > 0) || !(o.risk > 0)) return null;
  const budget = o.account * o.risk / 100, shares = Math.floor(budget / perShare), value = shares * o.entry;
  const rr = Number.isFinite(o.target) ? Math.abs(o.target - o.entry) / perShare : NaN, long = o.stop < o.entry;
  return { budget, shares, value, pct: value / o.account * 100, loss: shares * perShare, rr, long, gain: Number.isFinite(o.target) ? shares * Math.abs(o.target - o.entry) : NaN, targetOk: !Number.isFinite(o.target) || (long ? o.target > o.entry : o.target < o.entry), capped: value > o.account };
};
SL.compound = (perYear, rate, years) => { let v = 0; for (let i = 0; i < years; i++) v = (v + perYear) * (1 + rate / 100); return v; };

root.SL = SL;
if (typeof module !== 'undefined') module.exports = SL;
})(typeof globalThis !== 'undefined' ? globalThis : this);
