/* ===== analysis: fitted-model wrapper, evaluation, importance, partial dependence, surface, optimizer (no DOM) ===== */
const A = (() => {
  const tick = () => new Promise(r => (typeof requestAnimationFrame !== 'undefined' ? requestAnimationFrame(() => r()) : setTimeout(r, 0)));
  function prepare(D, cfg) {
    const sp = U.split(D, cfg); if (sp.tr.length < 3) throw new Error('Not enough usable rows for training. Check the target column and missing values.');
    const prep = U.fitPrep(D, cfg, sp.tr), tgt = U.fitTarget(D, cfg, sp.tr); if (!prep.d) throw new Error('Select at least one input column.');
    if (tgt.task === 'cls' && tgt.k < 2) throw new Error('The target has only one class in the usable rows.');
    if (tgt.task === 'cls' && tgt.k > 30) throw new Error(`The target has ${tgt.k} distinct values. For a numeric quantity, switch the task to regression.`);
    const tcol = D.cols[cfg.target], enc = idx => ({ idx, X: idx.map(i => prep.encode(D.rows[i])), y: idx.map(i => tgt.enc(tcol.values[i])) });
    return { D, cfg, sp, prep, tgt, tr: enc(sp.tr), va: enc(sp.va), te: enc(sp.te), actual: i => tgt.task === 'reg' ? tcol.values[i] : tgt.enc(tcol.values[i]) };
  }
  function wrap(model, P, type, hp) {
    const tgt = P.tgt;
    return {
      model, type, hp, P, task: tgt.task, k: tgt.k, name: M.REG[type] ? M.REG[type].name : type,
      predictX(x) { const o = model.predict(x); return tgt.task === 'reg' ? tgt.dec(o) : o; },
      predictRow(row) { return this.predictX(P.prep.encode(row)); },
      interval(row) {
        if (tgt.task !== 'reg') return null; const x = P.prep.encode(row); let s = null;
        if (model.sd) s = model.sd(x); else if (model.spread) s = model.spread(x); if (s == null || !Number.isFinite(s)) return null;
        const z = model.predict(x); return [tgt.dec(z - 1.96 * s), tgt.dec(z + 1.96 * s)];
      }
    };
  }
  // evaluate a fitted wrapper on a list of row indices
  function evaluate(F, P, idx) {
    if (!idx.length) return null; const rows = idx.map(i => P.D.rows[i]), y = idx.map(i => P.actual(i));
    if (F.task === 'reg') { const pred = rows.map(r => F.predictRow(r)); return { idx, y, pred, m: U.regMetrics(y, pred) }; }
    const probs = rows.map(r => F.predictRow(r)); return { idx, y, probs, pred: probs.map(U.argmax), m: U.clsMetrics(y, probs, F.k) };
  }
  const score = (F, rows, y) => { if (F.task === 'reg') { const p = rows.map(r => F.predictRow(r)); return U.regMetrics(y, p).r2; } let ok = 0; rows.forEach((r, i) => { if (U.argmax(F.predictRow(r)) === y[i]) ok++; }); return ok / Math.max(1, rows.length); };
  async function importance(F, P, idx, onProg, reps = 3) {
    const r = U.rng(42), probe = idx.slice(0, 40).map(i => P.D.rows[i]), t0 = performance.now(); probe.forEach(row => F.predictRow(row)); const per = (performance.now() - t0) / Math.max(1, probe.length);
    const cap = Math.round(U.clamp(3000 / (per * P.cfg.features.length * reps + 1e-6), 120, 800)), use = idx.length > cap ? U.shuffle(idx.slice(), r).slice(0, cap) : idx, rows = use.map(i => P.D.rows[i]), y = use.map(i => P.actual(i)), base = score(F, rows, y), out = [];
    for (const [q, j] of P.cfg.features.entries()) {
      const drops = [];
      for (let k = 0; k < reps; k++) { const perm = U.shuffle(rows.map((_, i) => i), r), rp = rows.map((row, i) => { const c = row.slice(); c[j] = rows[perm[i]][j]; return c; }); drops.push(base - score(F, rp, y)); }
      const m = U.mean(drops); out.push({ j, name: P.D.cols[j].name, mean: m, sd: U.std(drops) }); onProg && onProg((q + 1) / P.cfg.features.length); await tick();
    }
    return { base, n: use.length, list: out.sort((a, b) => b.mean - a.mean), metric: F.task === 'reg' ? 'R²' : 'accuracy' };
  }
  const outVal = (F, o, cls) => F.task === 'reg' ? o : o[cls ?? 1];
  function gridFor(P, j, G = 28) {
    const c = P.D.cols[j];
    if (c.type === 'num') { const v = P.sp.tr.map(i => c.values[i]).filter(Number.isFinite); let lo = U.quantile(v, .02), hi = U.quantile(v, .98); if (!(hi > lo)) { lo = Math.min(...v); hi = Math.max(...v); } if (!(hi > lo)) hi = lo + 1; const u = new Set(v).size; if (u <= G) { const s = [...new Set(v)].sort((a, b) => a - b); return { kind: 'num', g: s }; } return { kind: 'num', g: Array.from({ length: G }, (_, i) => lo + (hi - lo) * i / (G - 1)) }; }
    const g = P.prep.groups.find(q => q.j === j); return { kind: 'cat', g: g ? g.cats.slice(0, 24) : [] };
  }
  function pdp(F, P, j, cls, nIce = 30) {
    const r = U.rng(7), base = U.shuffle(P.sp.tr.slice(), r).slice(0, 120).map(i => P.D.rows[i]), { kind, g } = gridFor(P, j);
    const ice = base.map(row => g.map(v => { const c = row.slice(); c[j] = v; return outVal(F, F.predictRow(c), cls); }));
    const avg = g.map((_, q) => U.mean(ice.map(l => l[q])));
    const rug = P.sp.tr.map(i => P.D.cols[j].values[i]);
    return { kind, g, avg, ice: ice.slice(0, nIce), rug };
  }
  function surface(F, base, j1, j2, cls, G = 40) {
    const a = gridRange(F.P, j1, G), b = gridRange(F.P, j2, G), vals = new Float64Array(G * G), probs = F.task === 'cls' ? [] : null;
    for (let yi = 0; yi < G; yi++) for (let xi = 0; xi < G; xi++) { const c = base.slice(); c[j1] = a.g[xi]; c[j2] = b.g[G - 1 - yi]; const o = F.predictRow(c); if (probs) probs.push(o); vals[yi * G + xi] = outVal(F, o, cls); }
    return { G, xs: a.g, ys: b.g, vals, probs };
  }
  function gridRange(P, j, G) { const c = P.D.cols[j], v = P.sp.tr.map(i => c.values[i]).filter(Number.isFinite), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * .03 || 1; return { lo: lo - pad, hi: hi + pad, g: Array.from({ length: G }, (_, i) => lo - pad + (hi - lo + 2 * pad) * i / (G - 1)) }; }
  function baseRow(P) { const D = P.D, row = D.cols.map(() => null); P.cfg.features.forEach(j => { const g = P.prep.groups.find(q => q.j === j); row[j] = g.kind === 'num' ? g.med : g.mode; }); return row; }
  // local optimisation over the trained model
  async function optimize(F, spec, onProg) {
    const r = U.rng(spec.seed || 3), vars = spec.vars, nNum = vars.filter(v => v.kind === 'num').length;
    const obj = row => { const o = F.predictRow(row), v = F.task === 'reg' ? o : o[spec.cls]; return { v, f: spec.goal === 'min' ? v : spec.goal === 'max' ? -v : Math.abs(v - spec.target) }; };
    const make = vals => { const c = spec.base.slice(); vars.forEach((v, q) => c[v.j] = vals[q]); return c; };
    let best = null, evals = 0; const hist = [];
    const tryVals = vals => { const e = obj(make(vals)); evals++; if (!best || e.f < best.f) best = { vals: vals.slice(), ...e }; hist.push(best.f); return e; };
    const N = Math.max(60, Math.min(400, 60 * Math.max(1, vars.length)));
    const strata = vars.map(() => U.shuffle(Array.from({ length: N }, (_, i) => i), r));
    const pool = [];
    for (let s = 0; s < N; s++) { const vals = vars.map((v, q) => v.kind === 'num' ? v.lo + (v.hi - v.lo) * (strata[q][s] + r()) / N : v.options[Math.floor(r() * v.options.length)]); const e = tryVals(vals); pool.push({ vals, f: e.f }); if (s % 50 === 0) { onProg && onProg(evals, best, hist); await tick(); } }
    pool.sort((a, b) => a.f - b.f);
    for (const start of pool.slice(0, 3)) {
      let cur = start.vals.slice(), cf = start.f, step = .2, it = 0;
      while (step > .002 && it++ < 200) {
        let improved = false;
        for (let q = 0; q < vars.length; q++) {
          const v = vars[q];
          if (v.kind === 'num') { for (const dir of [1, -1]) { const cand = cur.slice(); cand[q] = U.clamp(cur[q] + dir * step * (v.hi - v.lo), v.lo, v.hi); if (cand[q] === cur[q]) continue; const e = tryVals(cand); if (e.f < cf - 1e-12) { cur = cand; cf = e.f; improved = true; break; } } }
          else for (const o of v.options) { if (o === cur[q]) continue; const cand = cur.slice(); cand[q] = o; const e = tryVals(cand); if (e.f < cf - 1e-12) { cur = cand; cf = e.f; improved = true; } }
        }
        if (!improved) step /= 2; if (evals % 40 < vars.length * 2) { onProg && onProg(evals, best, hist); await tick(); }
        if (!nNum && !improved) break;
      }
    }
    onProg && onProg(evals, best, hist);
    return { best, row: make(best.vals), evals, hist };
  }
  return { tick, prepare, wrap, evaluate, importance, pdp, surface, baseRow, gridRange, optimize };
})();
if (typeof module !== 'undefined') module.exports = A;
