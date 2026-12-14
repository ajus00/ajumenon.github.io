/* ===== models: regression + classification (no DOM). y is z-scored for regression, class index for classification ===== */
const M = (() => {
  const { rng, gauss, shuffle, argmax, softmax, sig, mean, chol, fwd, cholSolve, tPval } = U;

  /* ---------- neural network ---------- */
  class MLP {
    constructor(hp, info) {
      this.hp = hp; this.task = info.task; this.k = info.k; this.d = info.d; this.out = info.task === 'reg' ? 1 : info.k === 2 ? 1 : info.k;
      this.act = hp.act || 'relu'; this.sizes = [info.d, ...(hp.hidden || []), this.out]; const r = rng(hp.seed || 1); this.r = r;
      this.W = []; this.b = [];
      for (let l = 0; l < this.sizes.length - 1; l++) { const fi = this.sizes[l], fo = this.sizes[l + 1], sc = this.act === 'relu' ? Math.sqrt(2 / fi) : Math.sqrt(1 / fi); this.W.push(Array.from({ length: fo }, () => Array.from({ length: fi }, () => gauss(r) * sc))); this.b.push(Array(fo).fill(this.act === 'relu' && l < this.sizes.length - 2 ? .01 : 0)); }
      const z = () => this.W.map(L => L.map(row => row.map(() => 0))), zb = () => this.b.map(L => L.map(() => 0));
      this.m = z(); this.v = z(); this.mb = zb(); this.vb = zb(); this.gmag = z(); this.t = 0; this.epoch = 0; this.best = Infinity; this.wait = 0; this.snap = null; this.stopped = false;
    }
    a(z) { switch (this.act) { case 'relu': return z > 0 ? z : 0; case 'sigmoid': return sig(z); case 'linear': return z; default: return Math.tanh(z); } }
    da(z, a) { switch (this.act) { case 'relu': return z > 0 ? 1 : 0; case 'sigmoid': return a * (1 - a); case 'linear': return 1; default: return 1 - a * a; } }
    forward(x) {
      const as = [x], zs = [], L = this.W.length;
      for (let l = 0; l < L; l++) { const W = this.W[l], b = this.b[l], a = as[l], z = new Array(W.length), o = new Array(W.length); for (let j = 0; j < W.length; j++) { let s = b[j]; const w = W[j]; for (let i = 0; i < w.length; i++) s += w[i] * a[i]; z[j] = s; o[j] = l === L - 1 ? s : this.a(s); } zs.push(z); as.push(o); }
      const zl = zs[L - 1]; as[L] = this.task === 'reg' ? [zl[0]] : this.out === 1 ? [sig(zl[0])] : softmax(zl); return { as, zs };
    }
    outP(zl, T = 1) { if (this.task === 'reg') return zl[0]; if (this.out === 1) { const p = sig(zl[0] / T); return [1 - p, p]; } return softmax(zl, T); }
    predict(x) { const { zs } = this.forward(x); return this.outP(zs[zs.length - 1]); }
    setData(X, y, val, soft) { this.X = X; this.y = y; this.val = val && val.X.length ? val : null; this.soft = soft || null; this.idx = X.map((_, i) => i); }
    backprop(x, yi, sT, gW, gb) {
      const { as, zs } = this.forward(x), L = this.W.length, zl = zs[L - 1], T = this.hp.T || 1, al = this.hp.alpha ?? .5;
      let delta;
      if (this.task === 'reg') { const tgt = sT != null ? al * yi + (1 - al) * sT : yi; delta = [zl[0] - tgt]; }
      else { const p = this.outP(zl); delta = this.out === 1 ? [p[1] - yi] : p.map((v, c) => v - (c === yi ? 1 : 0)); if (sT) { const pT = this.outP(zl, T), ds = this.out === 1 ? [T * (pT[1] - sT[1])] : pT.map((v, c) => T * (v - sT[c])); delta = delta.map((v, c) => al * v + (1 - al) * ds[c]); } }
      const deltas = []; deltas[L - 1] = delta;
      for (let l = L - 1; l >= 0; l--) {
        const d = deltas[l], a = as[l];
        if (gW) for (let j = 0; j < d.length; j++) { const g = gW[l][j]; for (let i = 0; i < a.length; i++) g[i] += d[j] * a[i]; gb[l][j] += d[j]; }
        if (l > 0) { const W = this.W[l], z = zs[l - 1], pa = as[l], nd = new Array(a.length).fill(0); for (let j = 0; j < d.length; j++) { const w = W[j], dj = d[j]; for (let i = 0; i < a.length; i++) nd[i] += w[i] * dj; } deltas[l - 1] = nd.map((v, i) => v * this.da(z[i], pa[i])); }
      }
      return { as, zs, deltas };
    }
    explain(x, y) { return this.backprop(x, y, null, null, null); }
    loss(X, y) { let s = 0; for (let i = 0; i < X.length; i++) { const p = this.predict(X[i]); s += this.task === 'reg' ? (p - y[i]) ** 2 : -Math.log(Math.max(1e-12, p[y[i]])); } return s / Math.max(1, X.length); }
    step() {
      const hp = this.hp, n = this.X.length; shuffle(this.idx, this.r); const bs = Math.max(1, Math.min(hp.batch || 32, n));
      const gW = this.W.map(L => L.map(r => r.map(() => 0))), gb = this.b.map(L => L.map(() => 0));
      for (let s = 0; s < n; s += bs) {
        for (const L of gW) for (const r of L) r.fill(0); for (const L of gb) L.fill(0);
        const e = Math.min(n, s + bs); for (let q = s; q < e; q++) { const i = this.idx[q]; this.backprop(this.X[i], this.y[i], this.soft ? this.soft[i] : null, gW, gb); }
        this.update(gW, gb, e - s);
      }
      this.epoch++;
      if (hp.early && this.val) {
        const vl = this.loss(this.val.X, this.val.y);
        if (vl < this.best - 1e-5) { this.best = vl; this.wait = 0; this.snap = JSON.stringify([this.W, this.b]); }
        else if (++this.wait >= (hp.patience || 30)) { const [W, b] = JSON.parse(this.snap); this.W = W; this.b = b; this.stopped = true; return true; }
      }
      if (this.epoch >= (hp.epochs || 300)) { if (hp.early && this.snap) { const [W, b] = JSON.parse(this.snap); this.W = W; this.b = b; } return true; }
      return false;
    }
    update(gW, gb, m) {
      const hp = this.hp, lr = hp.lr ?? .01, l2 = hp.l2 || 0, opt = hp.opt || 'adam'; this.t++;
      const b1 = .9, b2 = .999, c1 = 1 - b1 ** this.t, c2 = 1 - b2 ** this.t;
      for (let l = 0; l < this.W.length; l++) for (let j = 0; j < this.W[l].length; j++) {
        const row = this.W[l][j], M1 = this.m[l][j], V1 = this.v[l][j], G = gW[l][j], gm = this.gmag[l][j];
        for (let i = 0; i < row.length; i++) {
          const g = G[i] / m + l2 * row[i]; gm[i] = Math.abs(g);
          if (opt === 'sgd') row[i] -= lr * g; else if (opt === 'momentum') { M1[i] = .9 * M1[i] + g; row[i] -= lr * M1[i]; }
          else { M1[i] = b1 * M1[i] + (1 - b1) * g; V1[i] = b2 * V1[i] + (1 - b2) * g * g; row[i] -= lr * (M1[i] / c1) / (Math.sqrt(V1[i] / c2) + 1e-8); }
        }
        const g = gb[l][j] / m;
        if (opt === 'sgd') this.b[l][j] -= lr * g; else if (opt === 'momentum') { this.mb[l][j] = .9 * this.mb[l][j] + g; this.b[l][j] -= lr * this.mb[l][j]; }
        else { this.mb[l][j] = b1 * this.mb[l][j] + (1 - b1) * g; this.vb[l][j] = b2 * this.vb[l][j] + (1 - b2) * g * g; this.b[l][j] -= lr * (this.mb[l][j] / c1) / (Math.sqrt(this.vb[l][j] / c2) + 1e-8); }
      }
    }
    progress() { return [this.epoch, this.hp.epochs || 300]; }
    get nParams() { return this.W.reduce((a, L) => a + L.length * (L[0].length + 1), 0); }
  }

  /* ---------- linear / polynomial regression (closed form, ridge) ---------- */
  class Linear {
    constructor(hp, info) { this.hp = hp; this.task = 'reg'; this.d = info.d; this.deg = hp.degree || 1; this.epoch = 0; }
    terms() { const d = this.d, t = []; for (let i = 0; i < d; i++) t.push([i]); if (this.deg >= 2) for (let i = 0; i < d; i++) for (let j = i; j < d; j++) t.push([i, j]); if (this.deg >= 3) for (let i = 0; i < d; i++) for (let j = i; j < d; j++) for (let k = j; k < d; k++) t.push([i, j, k]); return t; }
    expand(x) { return this.T.map(t => t.length === 1 ? x[t[0]] : t.length === 2 ? x[t[0]] * x[t[1]] : x[t[0]] * x[t[1]] * x[t[2]]); }
    setData(X, y) { this.X = X; this.y = y; this.T = this.terms(); if (this.T.length > 1500) throw new Error(`Degree ${this.deg} with ${this.d} encoded inputs gives ${this.T.length} terms. Use degree 2 or fewer inputs.`); }
    step() {
      const Z = this.X.map(x => this.expand(x)), n = Z.length, D = this.T.length, lam = this.hp.lambda || 0;
      this.zm = Array(D).fill(0); Z.forEach(z => z.forEach((v, j) => this.zm[j] += v / n)); const ym = mean(this.y);
      const A = Array.from({ length: D }, () => new Float64Array(D)), bv = new Float64Array(D);
      for (let q = 0; q < n; q++) { const z = Z[q], yc = this.y[q] - ym; for (let i = 0; i < D; i++) { const zi = z[i] - this.zm[i]; bv[i] += zi * yc; const Ai = A[i]; for (let j = 0; j <= i; j++) Ai[j] += zi * (z[j] - this.zm[j]); } }
      for (let i = 0; i < D; i++) for (let j = 0; j < i; j++) A[j][i] = A[i][j];
      let tr = 0; for (let i = 0; i < D; i++) tr += A[i][i]; let jit = lam, L = null;
      for (let t = 0; t < 8 && !L; t++) { const B = A.map((r, i) => { const c = Float64Array.from(r); c[i] += jit; return c; }); L = chol(B); if (!L) jit = Math.max(jit * 10, 1e-9 * (tr / D || 1)); }
      if (!L) throw new Error('Could not solve the regression (features are collinear). Add regularisation.');
      this.w = Array.from(cholSolve(L, bv)); this.b0 = ym - this.w.reduce((s, w, j) => s + w * this.zm[j], 0); this.jit = jit;
      let ssr = 0; for (let q = 0; q < n; q++) { const e = this.y[q] - this.b0 - this.w.reduce((s, w, j) => s + w * Z[q][j], 0); ssr += e * e; }
      this.df = n - D - 1; this.se = null;
      if (lam === 0 && this.df > 0 && D <= 400) { const s2 = ssr / this.df; this.se = []; for (let j = 0; j < D; j++) { const e = new Float64Array(D); e[j] = 1; const col = cholSolve(L, e); this.se.push(Math.sqrt(Math.max(0, s2 * col[j]))); } this.p = this.w.map((w, j) => tPval(w / this.se[j], this.df)); }
      this.epoch = 1; return true;
    }
    predict(x) { const z = this.expand(x); let s = this.b0; for (let j = 0; j < z.length; j++) s += this.w[j] * z[j]; return s; }
    termNames(names) { return this.T.map(t => t.map(i => names[i]).join(' × ')); }
    progress() { return [this.epoch, 1]; }
    get nParams() { return (this.T ? this.T.length : this.d) + 1; }
  }

  /* ---------- decision tree (exact splits for small nodes, histogram bins for large) ---------- */
  function makeBins(X, maxB = 48) {
    const d = X[0].length, n = X.length, edges = [], code = [];
    for (let f = 0; f < d; f++) {
      const u = [...new Set(X.map(x => x[f]))].sort((a, b) => a - b); let e;
      if (u.length <= maxB) e = u.slice(1).map((v, i) => (u[i] + v) / 2);
      else { e = []; for (let q = 1; q < maxB; q++) { const v = u[Math.floor(q / maxB * u.length)], pv = u[Math.floor(q / maxB * u.length) - 1]; const t = (v + pv) / 2; if (!e.length || t > e[e.length - 1]) e.push(t); } }
      const c = new Uint8Array(n); for (let i = 0; i < n; i++) { let lo = 0, hi = e.length; const v = X[i][f]; while (lo < hi) { const m = (lo + hi) >> 1; if (v >= e[m]) lo = m + 1; else hi = m; } c[i] = lo; }
      edges.push(e); code.push(c);
    }
    return { edges, code };
  }
  function treePredict(n, x) { while (!n.leaf) n = x[n.f] < n.t ? n.left : n.right; return n; }
  class Tree {
    constructor(hp, info) { this.hp = hp; this.task = info.task; this.k = info.k; this.d = info.d; this.r = rng(hp.seed || 3); this.epoch = 0; }
    setData(X, y, val, opt) { opt = opt || {}; this.X = X; this.y = y; this.bins = opt.bins || (X.length > 300 ? makeBins(X) : null); this.keep = !!opt.keepIdx; this.root = this.node(opt.idx || X.map((_, i) => i), 0); this.front = [this.root]; this.nodes = 1; this.depthNow = 0; }
    node(idx, depth) {
      const y = this.y, n = idx.length;
      if (this.task === 'reg') { let s = 0, s2 = 0; for (const i of idx) { s += y[i]; s2 += y[i] * y[i]; } const m = n ? s / n : 0; return { idx, depth, n, value: m, sse: Math.max(0, s2 - s * s / Math.max(1, n)), leaf: true, f: -1, t: 0, gain: 0, left: null, right: null }; }
      const c = Array(this.k).fill(0); for (const i of idx) c[y[i]]++; return { idx, depth, n, counts: c, probs: c.map(v => (v + 1e-3) / (n + 1e-3 * this.k)), leaf: true, f: -1, t: 0, gain: 0, left: null, right: null };
    }
    imp(c, s) { if (s <= 0) return 0; let g; if (this.hp.crit === 'entropy') { g = 0; for (const v of c) if (v > 0) { const q = v / s; g -= q * Math.log2(q); } return g; } g = 1; for (const v of c) g -= (v / s) ** 2; return g; }
    split(nd) {
      const { X, y } = this, minL = Math.max(1, this.hp.minLeaf || 1), reg = this.task === 'reg'; if (nd.n < 2 * minL) return false;
      const parent = reg ? nd.sse : nd.n * this.imp(nd.counts, nd.n); if (parent <= 1e-12) return false;
      let feats = [...Array(this.d).keys()]; const m = this.hp.mfeat || this.d; if (m < this.d) feats = shuffle(feats, this.r).slice(0, m);
      let best = { g: 1e-10 * Math.max(1, parent) }; const idx = nd.idx, n = nd.n;
      for (const f of feats) {
        if (this.bins && n > 200) {
          const E = this.bins.edges[f], C = this.bins.code[f], B = E.length + 1; if (!E.length) continue;
          if (reg) { const cn = new Float64Array(B), cs = new Float64Array(B), cq = new Float64Array(B); for (const i of idx) { const b = C[i]; cn[b]++; cs[b] += y[i]; cq[b] += y[i] * y[i]; } let ln = 0, ls = 0, lq = 0; const tn = n, ts = cs.reduce((a, b) => a + b, 0), tq = cq.reduce((a, b) => a + b, 0); for (let b = 0; b < B - 1; b++) { ln += cn[b]; ls += cs[b]; lq += cq[b]; const rn = tn - ln; if (ln < minL || rn < minL || !cn[b]) continue; const g = parent - (lq - ls * ls / ln) - ((tq - lq) - (ts - ls) ** 2 / rn); if (g > best.g) best = { g, f, t: E[b] }; } }
          else { const K = this.k, cc = Array.from({ length: B }, () => new Float64Array(K)), cn = new Float64Array(B); for (const i of idx) { cc[C[i]][y[i]]++; cn[C[i]]++; } const L = new Float64Array(K); let ln = 0; for (let b = 0; b < B - 1; b++) { for (let q = 0; q < K; q++) L[q] += cc[b][q]; ln += cn[b]; const rn = n - ln; if (ln < minL || rn < minL || !cn[b]) continue; const R = nd.counts.map((c, q) => c - L[q]); const g = parent - ln * this.imp(L, ln) - rn * this.imp(R, rn); if (g > best.g) best = { g, f, t: E[b] }; } }
          continue;
        }
        const ix = idx.slice().sort((a, b) => X[a][f] - X[b][f]);
        if (reg) { let ls = 0, lq = 0; const ts = ix.reduce((s, i) => s + y[i], 0), tq = ix.reduce((s, i) => s + y[i] * y[i], 0); for (let q = 0; q < n - 1; q++) { const i = ix[q]; ls += y[i]; lq += y[i] * y[i]; const v = X[i][f], nv = X[ix[q + 1]][f], ln = q + 1, rn = n - ln; if (nv - v < 1e-12 || ln < minL || rn < minL) continue; const g = parent - (lq - ls * ls / ln) - ((tq - lq) - (ts - ls) ** 2 / rn); if (g > best.g) best = { g, f, t: (v + nv) / 2 }; } }
        else { const L = Array(this.k).fill(0); for (let q = 0; q < n - 1; q++) { const i = ix[q]; L[y[i]]++; const v = X[i][f], nv = X[ix[q + 1]][f], ln = q + 1, rn = n - ln; if (nv - v < 1e-12 || ln < minL || rn < minL) continue; const R = nd.counts.map((c, j) => c - L[j]), g = parent - ln * this.imp(L, ln) - rn * this.imp(R, rn); if (g > best.g) best = { g, f, t: (v + nv) / 2 }; } }
      }
      if (best.f === undefined) return false;
      nd.f = best.f; nd.t = best.t; nd.gain = best.g; nd.leaf = false;
      const L = [], R = []; for (const i of idx) (X[i][best.f] < best.t ? L : R).push(i);
      nd.left = this.node(L, nd.depth + 1); nd.right = this.node(R, nd.depth + 1); this.nodes += 2; this.depthNow = Math.max(this.depthNow, nd.depth + 1);
      if (!this.keep) nd.idx = null; return true;
    }
    step() { const nx = []; for (const nd of this.front) { if (nd.depth < (this.hp.maxDepth ?? 6) && this.split(nd)) nx.push(nd.left, nd.right); else if (!this.keep) nd.idx = null; } this.front = nx; this.epoch = this.depthNow; return !nx.length; }
    fit() { let g = 0; while (!this.step() && g++ < 64); return this; }
    predict(x) { const l = treePredict(this.root, x); return this.task === 'reg' ? l.value : l.probs; }
    path(x) { const p = [this.root]; let n = this.root; while (!n.leaf) { n = x[n.f] < n.t ? n.left : n.right; p.push(n); } return p; }
    progress() { return [this.depthNow, this.hp.maxDepth ?? 6]; }
    get nParams() { return this.nodes; }
  }

  /* ---------- random forest ---------- */
  class Forest {
    constructor(hp, info) { this.hp = hp; this.task = info.task; this.k = info.k; this.d = info.d; this.r = rng(hp.seed || 5); this.trees = []; this.epoch = 0; }
    setData(X, y) { this.X = X; this.y = y; this.bins = X.length > 300 ? makeBins(X) : null; this.trees = []; }
    mfeat() { const d = this.d, f = this.hp.feat || (this.task === 'reg' ? 'third' : 'sqrt'); return f === 'all' ? d : f === 'third' ? Math.max(1, Math.round(d / 3)) : Math.max(1, Math.round(Math.sqrt(d))); }
    step() {
      const n = this.X.length, idx = Array.from({ length: n }, () => Math.floor(this.r() * n));
      const t = new Tree({ maxDepth: this.hp.maxDepth ?? 12, minLeaf: this.hp.minLeaf || 1, mfeat: this.mfeat(), seed: Math.floor(this.r() * 1e9), crit: this.hp.crit }, this);
      t.setData(this.X, this.y, null, { idx, bins: this.bins }); t.fit(); t.X = t.y = t.bins = t.front = null; this.trees.push(t); this.epoch = this.trees.length;
      return this.trees.length >= (this.hp.nTrees || 100);
    }
    predict(x) { const T = this.trees, n = T.length || 1; if (this.task === 'reg') { let s = 0; for (const t of T) s += treePredict(t.root, x).value; return s / n; } const s = Array(this.k).fill(0); for (const t of T) treePredict(t.root, x).probs.forEach((v, c) => s[c] += v); return s.map(v => v / n); }
    perTree(x) { return this.trees.map(t => this.task === 'reg' ? treePredict(t.root, x).value : treePredict(t.root, x).probs); }
    spread(x) { if (this.task !== 'reg' || this.trees.length < 2) return null; const v = this.perTree(x), m = mean(v); return Math.sqrt(v.reduce((s, q) => s + (q - m) ** 2, 0) / (v.length - 1)); }
    progress() { return [this.trees.length, this.hp.nTrees || 100]; }
    get nParams() { return this.trees.reduce((a, t) => a + t.nodes, 0); }
  }

  /* ---------- gradient boosting ---------- */
  class GBM {
    constructor(hp, info) { this.hp = hp; this.task = info.task; this.k = info.k; this.d = info.d; this.r = rng(hp.seed || 7); this.K = info.task === 'cls' && info.k > 2 ? info.k : 1; this.rounds = []; this.epoch = 0; }
    setData(X, y, val) {
      this.X = X; this.y = y; this.val = val && val.X.length ? val : null; this.bins = X.length > 300 ? makeBins(X) : null; const n = X.length, K = this.K;
      if (this.task === 'reg') this.base = [mean(y)];
      else if (K === 1) { const p = Math.min(.999, Math.max(.001, mean(y))); this.base = [Math.log(p / (1 - p))]; }
      else { this.base = Array.from({ length: K }, (_, c) => Math.log(Math.max(1e-3, y.filter(v => v === c).length / n))); }
      this.F = X.map(() => this.base.slice()); this.Fv = this.val ? this.val.X.map(() => this.base.slice()) : null; this.rounds = []; this.best = Infinity; this.bestN = 0; this.wait = 0;
    }
    step() {
      const n = this.X.length, K = this.K, lr = this.hp.lr ?? .1, sub = this.hp.subsample ?? 1, y = this.y; let idx = this.X.map((_, i) => i);
      if (sub < 1) idx = shuffle(idx, this.r).slice(0, Math.max(2, Math.round(n * sub)));
      const trees = [];
      for (let c = 0; c < K; c++) {
        let r, h = null;
        if (this.task === 'reg') r = y.map((v, i) => v - this.F[i][0]);
        else if (K === 1) { const p = this.F.map(f => sig(f[0])); r = y.map((v, i) => v - p[i]); h = p.map(q => q * (1 - q)); }
        else { const P = this.F.map(f => softmax(f)); r = y.map((v, i) => (v === c ? 1 : 0) - P[i][c]); h = r.map(v => Math.abs(v) * (1 - Math.abs(v))); }
        const t = new Tree({ maxDepth: this.hp.maxDepth ?? 3, minLeaf: this.hp.minLeaf || 1 }, { task: 'reg', d: this.d });
        t.setData(this.X, r, null, { idx, bins: this.bins, keepIdx: !!h }); t.fit();
        if (h) { const fac = K > 1 ? (K - 1) / K : 1; (function walk(nd) { if (nd.leaf) { let sr = 0, sh = 0; for (const i of nd.idx) { sr += r[i]; sh += h[i]; } nd.value = Math.max(-4, Math.min(4, fac * sr / (sh + 1e-9))); nd.idx = null; return; } nd.idx = null; walk(nd.left); walk(nd.right); })(t.root); }
        t.X = t.y = t.bins = t.front = null; trees.push(t);
        for (let i = 0; i < n; i++) this.F[i][c] += lr * treePredict(t.root, this.X[i]).value;
        if (this.Fv) this.val.X.forEach((x, i) => this.Fv[i][c] += lr * treePredict(t.root, x).value);
      }
      this.rounds.push(trees); this.epoch = this.rounds.length;
      if (this.hp.early && this.val) {
        const vl = this.lossF(this.Fv, this.val.y);
        if (vl < this.best - 1e-6) { this.best = vl; this.bestN = this.rounds.length; this.wait = 0; }
        else if (++this.wait >= (this.hp.patience || 20)) { this.rounds = this.rounds.slice(0, this.bestN); this.epoch = this.bestN; this.stopped = true; return true; }
      }
      return this.rounds.length >= (this.hp.nEst || 200);
    }
    lossF(F, y) { let s = 0; F.forEach((f, i) => { if (this.task === 'reg') s += (f[0] - y[i]) ** 2; else if (this.K === 1) { const p = sig(f[0]); s -= Math.log(Math.max(1e-12, y[i] ? p : 1 - p)); } else s -= Math.log(Math.max(1e-12, softmax(f)[y[i]])); }); return s / Math.max(1, F.length); }
    raw(x, upto) { const f = this.base.slice(), lr = this.hp.lr ?? .1, R = upto ?? this.rounds.length; for (let m = 0; m < R; m++) this.rounds[m].forEach((t, c) => f[c] += lr * treePredict(t.root, x).value); return f; }
    out(f) { return this.task === 'reg' ? f[0] : this.K === 1 ? [1 - sig(f[0]), sig(f[0])] : softmax(f); }
    predict(x) { return this.out(this.raw(x)); }
    staged(x) { const f = this.base.slice(), lr = this.hp.lr ?? .1, out = [this.out(f.slice())]; for (const ts of this.rounds) { ts.forEach((t, c) => f[c] += lr * treePredict(t.root, x).value); out.push(this.out(f.slice())); } return out; }
    progress() { return [this.rounds.length, this.hp.nEst || 200]; }
    get nParams() { return this.rounds.reduce((a, ts) => a + ts.reduce((b, t) => b + t.nodes, 0), 0); }
  }

  /* ---------- k-nearest neighbours ---------- */
  class KNN {
    constructor(hp, info) { this.hp = hp; this.task = info.task; this.k = info.k; this.d = info.d; this.epoch = 0; }
    setData(X, y) { this.X = X; this.y = y; }
    step() { this.epoch = 1; return true; }
    dist(a, b) { let s = 0; if (this.hp.metric === 'manhattan') { for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]); return s; } for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); }
    neighbors(x, K = this.hp.k || 5) { K = Math.min(K, this.X.length); const best = []; for (let i = 0; i < this.X.length; i++) { const d = this.dist(x, this.X[i]); if (best.length < K) best.push({ i, d }); else if (d < best[K - 1].d) best[K - 1] = { i, d }; else continue; let q = best.length - 1; while (q > 0 && best[q - 1].d > best[q].d) { const t = best[q]; best[q] = best[q - 1]; best[q - 1] = t; q--; } } return best; }
    predict(x) { const nb = this.neighbors(x), w = nb.map(({ d }) => this.hp.weights === 'distance' ? 1 / (d + 1e-9) : 1), W = w.reduce((a, b) => a + b, 0) || 1; if (this.task === 'reg') return nb.reduce((s, { i }, q) => s + w[q] * this.y[i], 0) / W; const s = Array(this.k).fill(0); nb.forEach(({ i }, q) => s[this.y[i]] += w[q]); return s.map(v => v / W); }
    spread(x) { if (this.task !== 'reg') return null; const nb = this.neighbors(x), v = nb.map(({ i }) => this.y[i]), m = mean(v); return nb.length > 1 ? Math.sqrt(v.reduce((s, q) => s + (q - m) ** 2, 0) / (v.length - 1)) : null; }
    progress() { return [this.epoch, 1]; }
    get nParams() { return this.X ? this.X.length * (this.d + 1) : 0; }
  }

  /* ---------- Gaussian process regression (RBF + noise) ---------- */
  class GP {
    constructor(hp, info) { this.hp = hp; this.task = 'reg'; this.d = info.d; this.epoch = 0; this.r = rng(hp.seed || 11); }
    setData(X, y) { let idx = X.map((_, i) => i); const cap = this.hp.maxN || 1500; if (idx.length > cap) idx = shuffle(idx, this.r).slice(0, cap); this.X = idx.map(i => X[i]); this.y = idx.map(i => y[i]); this.capped = X.length > cap; }
    kern(a, b, l) { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return this.sf2 * Math.exp(-s / (2 * l * l)); }
    fitWith(X, y, l, sn) { const n = X.length, K = Array.from({ length: n }, () => new Float64Array(n)); for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { const v = this.kern(X[i], X[j], l); K[i][j] = v; K[j][i] = v; } for (let i = 0; i < n; i++) K[i][i] += sn * sn + 1e-8; const L = chol(K); if (!L) return null; const al = cholSolve(L, y); let ll = -.5 * y.reduce((s, v, i) => s + v * al[i], 0) - n / 2 * Math.log(2 * Math.PI); for (let i = 0; i < n; i++) ll -= Math.log(L[i][i]); return { L, al, ll }; }
    step() {
      this.sf2 = this.hp.sf2 || 1; const base = Math.sqrt(this.d);
      if (this.hp.auto !== false) {
        const m = Math.min(this.X.length, 300), sub = shuffle(this.X.map((_, i) => i), rng(5)).slice(0, m), Xs = sub.map(i => this.X[i]), ys = sub.map(i => this.y[i]); let best = { ll: -Infinity };
        this.sf2 = 1; for (const lf of [.1, .2, .35, .6, 1, 1.6, 2.5]) for (const sn of [.02, .07, .2, .45]) { const r = this.fitWith(Xs, ys, lf * base, sn); if (r && r.ll > best.ll) best = { ll: r.ll, l: lf * base, sn, sf2: 1 }; }
        for (const sf2 of [.4, 2.5]) for (const lm of [.75, 1, 1.33]) { this.sf2 = sf2; const r = this.fitWith(Xs, ys, best.l * lm, best.sn); if (r && r.ll > best.ll) best = { ll: r.ll, l: best.l * lm, sn: best.sn, sf2 }; }
        this.l = best.l || base; this.sn = best.sn || .1; this.sf2 = best.sf2 || 1;
      } else { this.l = (this.hp.lscale || 1) * base; this.sn = this.hp.noise ?? .1; }
      const r = this.fitWith(this.X, this.y, this.l, this.sn); if (!r) throw new Error('Gaussian process failed to fit (matrix not positive definite). Increase the noise level.');
      this.L = r.L; this.al = r.al; this.ll = r.ll; this.epoch = 1; return true;
    }
    predict(x) { let s = 0; for (let i = 0; i < this.X.length; i++) s += this.kern(x, this.X[i], this.l) * this.al[i]; return s; }
    sd(x) { const k = this.X.map(xi => this.kern(x, xi, this.l)), v = fwd(this.L, k); let q = 0; for (const t of v) q += t * t; return Math.sqrt(Math.max(1e-12, this.sf2 - q + this.sn * this.sn)); }
    progress() { return [this.epoch, 1]; }
    get nParams() { return this.X ? this.X.length + 3 : 0; }
  }

  /* ---------- Gaussian naive Bayes ---------- */
  class NB {
    constructor(hp, info) { this.hp = hp; this.task = 'cls'; this.k = info.k; this.d = info.d; this.epoch = 0; }
    setData(X, y) { this.X = X; this.y = y; }
    step() {
      const { X, y, k, d } = this; this.prior = Array(k).fill(0); this.mu = Array.from({ length: k }, () => Array(d).fill(0)); this.var = Array.from({ length: k }, () => Array(d).fill(0));
      X.forEach((x, i) => { this.prior[y[i]]++; x.forEach((v, j) => this.mu[y[i]][j] += v); }); for (let c = 0; c < k; c++) this.mu[c] = this.mu[c].map(v => v / Math.max(1, this.prior[c]));
      X.forEach((x, i) => x.forEach((v, j) => this.var[y[i]][j] += (v - this.mu[y[i]][j]) ** 2)); let mx = 0;
      for (let c = 0; c < k; c++) { this.var[c] = this.var[c].map(v => v / Math.max(1, this.prior[c])); mx = Math.max(mx, ...this.var[c]); }
      const eps = (this.hp.smooth ?? 1e-2) * (mx || 1); this.var = this.var.map(r => r.map(v => v + eps)); this.prior = this.prior.map(v => (v + 1) / (X.length + k)); this.epoch = 1; return true;
    }
    logLik(c, j, v) { return -.5 * Math.log(2 * Math.PI * this.var[c][j]) - (v - this.mu[c][j]) ** 2 / (2 * this.var[c][j]); }
    predict(x) { return softmax(this.prior.map((p, c) => Math.log(p) + x.reduce((a, v, j) => a + this.logLik(c, j, v), 0))); }
    progress() { return [this.epoch, 1]; }
    get nParams() { return this.k * (2 * this.d + 1); }
  }

  /* ---------- registry ---------- */
  const LR = [0.0001, 0.0003, 0.001, 0.003, 0.01, 0.03, 0.1, 0.3];
  const REG = {
    linear: { name: 'Linear regression', cls: Linear, tasks: ['reg'], tags: ['interpretable', 'instant'], best: 'Baseline for roughly linear effects. Gives coefficients with standard errors and p-values when regularisation is 0.', params: [
      { id: 'lambda', label: 'Ridge regularisation λ', type: 'sel', opts: [0, 0.001, 0.01, 0.1, 1, 10, 100], def: 0 }] },
    poly: { name: 'Polynomial regression', cls: Linear, tasks: ['reg'], tags: ['interpretable', 'instant'], best: 'Linear model on squares and interactions of the inputs. Good for smooth curved responses, e.g. response-surface designs.', params: [
      { id: 'degree', label: 'Degree', type: 'sel', opts: [2, 3], def: 2 }, { id: 'lambda', label: 'Ridge regularisation λ', type: 'sel', opts: [0, 0.001, 0.01, 0.1, 1, 10], def: 0.01 }] },
    logreg: { name: 'Logistic regression', cls: MLP, tasks: ['cls'], fixed: { hidden: [] }, tags: ['interpretable', 'fast'], best: 'Linear baseline for classification. Weights show how each input pushes towards each class.', params: [
      { id: 'lr', label: 'Learning rate', type: 'sel', opts: LR, def: 0.03 }, { id: 'l2', label: 'L2 regularisation', type: 'sel', opts: [0, 0.0001, 0.001, 0.01, 0.1], def: 0.001 },
      { id: 'epochs', label: 'Max epochs', type: 'range', min: 10, max: 2000, step: 10, def: 200 }, { id: 'batch', label: 'Batch size', type: 'range', min: 1, max: 256, def: 32 }] },
    mlp: { name: 'Neural network', cls: MLP, tasks: ['reg', 'cls'], tags: ['flexible'], best: 'Multilayer perceptron for non-linear relationships. Needs a few hundred rows or more; use early stopping on small data.', params: [
      { id: 'hidden', label: 'Hidden layers', type: 'layers', def: [16, 8] }, { id: 'act', label: 'Activation', type: 'sel', opts: ['relu', 'tanh', 'sigmoid'], def: 'relu' },
      { id: 'opt', label: 'Optimizer', type: 'sel', opts: ['adam', 'momentum', 'sgd'], def: 'adam', live: 1 }, { id: 'lr', label: 'Learning rate', type: 'sel', opts: LR, def: 0.003, live: 1 },
      { id: 'batch', label: 'Batch size', type: 'range', min: 1, max: 256, def: 32, live: 1 }, { id: 'l2', label: 'L2 regularisation', type: 'sel', opts: [0, 0.0001, 0.001, 0.01, 0.1], def: 0.0001, live: 1 },
      { id: 'epochs', label: 'Max epochs', type: 'range', min: 10, max: 3000, step: 10, def: 500, live: 1 }, { id: 'early', label: 'Early stopping on validation', type: 'check', def: true },
      { id: 'patience', label: 'Patience (epochs)', type: 'range', min: 5, max: 200, step: 5, def: 40 }, { id: 'seed', label: 'Random seed', type: 'range', min: 1, max: 99, def: 1 }] },
    tree: { name: 'Decision tree', cls: Tree, tasks: ['reg', 'cls'], tags: ['interpretable', 'instant'], best: 'A readable set of if-then rules. Easy to explain, but usually less accurate than ensembles.', params: [
      { id: 'maxDepth', label: 'Max depth', type: 'range', min: 1, max: 16, def: 5 }, { id: 'minLeaf', label: 'Min rows per leaf', type: 'range', min: 1, max: 50, def: 3 },
      { id: 'crit', label: 'Split criterion (classification)', type: 'sel', opts: ['gini', 'entropy'], def: 'gini', task: 'cls' }] },
    forest: { name: 'Random forest', cls: Forest, tasks: ['reg', 'cls'], tags: ['robust', 'uncertainty'], best: 'Strong default for tabular data with little tuning. Averages many trees; their spread gives a rough uncertainty.', params: [
      { id: 'nTrees', label: 'Number of trees', type: 'range', min: 5, max: 500, step: 5, def: 100 }, { id: 'maxDepth', label: 'Max depth', type: 'range', min: 2, max: 30, def: 14 },
      { id: 'minLeaf', label: 'Min rows per leaf', type: 'range', min: 1, max: 30, def: 2 }, { id: 'feat', label: 'Features tried per split', type: 'sel', opts: ['third', 'sqrt', 'all'], def: 'third' }, { id: 'seed', label: 'Random seed', type: 'range', min: 1, max: 99, def: 5 }] },
    gbm: { name: 'Gradient boosting', cls: GBM, tasks: ['reg', 'cls'], tags: ['accurate'], best: 'Often the most accurate on tabular data. Adds small trees one at a time, each correcting the remaining error.', params: [
      { id: 'nEst', label: 'Boosting rounds', type: 'range', min: 10, max: 1000, step: 10, def: 300 }, { id: 'lr', label: 'Learning rate', type: 'sel', opts: [0.01, 0.03, 0.05, 0.1, 0.2, 0.3], def: 0.05 },
      { id: 'maxDepth', label: 'Tree depth', type: 'range', min: 1, max: 8, def: 3 }, { id: 'minLeaf', label: 'Min rows per leaf', type: 'range', min: 1, max: 30, def: 3 },
      { id: 'subsample', label: 'Row subsample per round', type: 'sel', opts: [0.5, 0.7, 0.8, 1], def: 0.8 }, { id: 'early', label: 'Early stopping on validation', type: 'check', def: true },
      { id: 'patience', label: 'Patience (rounds)', type: 'range', min: 5, max: 100, step: 5, def: 30 }, { id: 'seed', label: 'Random seed', type: 'range', min: 1, max: 99, def: 7 }] },
    knn: { name: 'k-nearest neighbours', cls: KNN, tasks: ['reg', 'cls'], tags: ['instant'], best: 'Predicts from the most similar rows in the training data. Works with few rows; needs scaled inputs.', params: [
      { id: 'k', label: 'k (neighbours)', type: 'range', min: 1, max: 50, def: 5 }, { id: 'weights', label: 'Weighting', type: 'sel', opts: ['distance', 'uniform'], def: 'distance' }, { id: 'metric', label: 'Distance', type: 'sel', opts: ['euclidean', 'manhattan'], def: 'euclidean' }] },
    gp: { name: 'Gaussian process', cls: GP, tasks: ['reg'], tags: ['small data', 'uncertainty'], best: 'Smooth surrogate model for small datasets (up to about 1,500 rows) with a confidence band on every prediction.', params: [
      { id: 'auto', label: 'Tune kernel automatically', type: 'check', def: true }, { id: 'lscale', label: 'Length scale (× √features)', type: 'sel', opts: [0.1, 0.2, 0.35, 0.6, 1, 1.6, 2.5], def: 0.6 }, { id: 'noise', label: 'Noise level', type: 'sel', opts: [0.01, 0.05, 0.1, 0.2, 0.5], def: 0.1 }] },
    nb: { name: 'Naive Bayes', cls: NB, tasks: ['cls'], tags: ['instant'], best: 'Very fast probabilistic baseline that treats each input as independent given the class.', params: [
      { id: 'smooth', label: 'Variance smoothing', type: 'sel', opts: [0.001, 0.01, 0.1], def: 0.01 }] }
  };
  const defaults = t => { const o = {}; for (const p of REG[t].params) o[p.id] = Array.isArray(p.def) ? p.def.slice() : p.def; return o; };
  const create = (t, hp, info) => new REG[t].cls({ ...hp, ...(REG[t].fixed || {}) }, info);
  return { MLP, Linear, Tree, Forest, GBM, KNN, GP, NB, REG, defaults, create, treePredict, makeBins };
})();
if (typeof module !== 'undefined') module.exports = M;
