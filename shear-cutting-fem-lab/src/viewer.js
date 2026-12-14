/* ===== 3D / 2D result viewer ===== */
var VIEW = (function () {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  function turbo(x) {
    x = clamp(x, 0, 1);
    const r = 0.13572138 + x * (4.61539260 + x * (-42.66032258 + x * (132.13108234 + x * (-152.94239396 + x * 59.28637943))));
    const g = 0.09140261 + x * (2.19418839 + x * (4.84296658 + x * (-14.18503333 + x * (4.27729857 + x * 2.82956604))));
    const b = 0.10667330 + x * (12.64194608 + x * (-60.58204836 + x * (110.36276771 + x * (-89.90310912 + x * 27.34824973))));
    return [clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1)];
  }
  const cmap = (u) => turbo(0.06 + 0.92 * clamp(u, 0, 1)); // skip the near-black start of turbo
  const LUT = new Float32Array(256 * 3);
  for (let i = 0; i < 256; i++) { const c = cmap(i / 255); LUT[3 * i] = c[0]; LUT[3 * i + 1] = c[1]; LUT[3 * i + 2] = c[2]; }
  const FIELDS = {
    eps: { name: 'Equivalent plastic strain', short: 'Plastic strain', unit: '', fmt: 2 },
    vm: { name: 'von Mises stress', short: 'von Mises', unit: 'MPa', fmt: 0 },
    s1: { name: 'Max. principal stress', short: 'Max. principal', unit: 'MPa', fmt: 0 },
    p: { name: 'Hydrostatic pressure', short: 'Pressure', unit: 'MPa', fmt: 0 },
    tri: { name: 'Stress triaxiality', short: 'Triaxiality', unit: '', fmt: 2 },
    dam: { name: 'Ductile damage', short: 'Damage', unit: '', fmt: 2 },
    T: { name: 'Temperature', short: 'Temperature', unit: '°C', fmt: 0 }
  };

  /* field ranges over all frames */
  function ranges(R) {
    const out = {};
    for (const f of Object.keys(FIELDS)) {
      let lo = Infinity, hi = -Infinity;
      for (const fr of R.frames) {
        if (f === 'T') { for (let n = 0; n < fr.nN; n++) { const v = fr.T[n]; if (v < lo) lo = v; if (v > hi) hi = v; } continue; }
        const a = fr[f]; for (let e = 0; e < a.length; e++) { if (!fr.act[e]) continue; const v = a[e]; if (v < lo) lo = v; if (v > hi) hi = v; }
      }
      if (f === 'eps') { lo = 0; hi = Math.min(hi, 2.5); }
      if (f === 'dam') { lo = 0; hi = 1; }
      if (f === 'tri') { lo = -1; hi = 1; }
      if (f === 's1' || f === 'p') { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = Math.max(lo, -m); }
      if (!(hi > lo)) hi = lo + 1;
      out[f] = [lo, hi];
    }
    return out;
  }
  function nodal(fr, conn, f) {
    const n = fr.nN, v = new Float32Array(n);
    if (f === 'T') { v.set(fr.T.subarray(0, n)); return v; }
    const c = new Float32Array(n), a = fr[f];
    for (let e = 0; e < fr.act.length; e++) { if (!fr.act[e]) continue; for (let k = 0; k < 3; k++) { const q = conn[3 * e + k]; v[q] += a[e]; c[q] += 1; } }
    for (let i = 0; i < n; i++) if (c[i] > 0) v[i] /= c[i];
    return v;
  }
  function boundary(fr, conn) {
    const m = new Map(), out = [];
    for (let e = 0; e < fr.act.length; e++) {
      if (!fr.act[e]) continue;
      for (let k = 0; k < 3; k++) { const a = conn[3 * e + k], b = conn[3 * e + (k + 1) % 3]; const key = a < b ? a * 1048576 + b : b * 1048576 + a; const r = m.get(key); if (r) r[2]++; else m.set(key, [a, b, 1]); }
    }
    for (const r of m.values()) if (r[2] === 1) out.push(r[0], r[1]);
    return out;
  }

  /* ---------- 3D ---------- */
  function Viewer(canvas, opt) {
    this.canvas = canvas; this.opt = opt || {};
    this.ok = typeof THREE !== 'undefined';
    this.field = 'eps'; this.span = 270; this.showTools = true; this.toolAlpha = 1; this.lines = false; this.wear = null;
    this.frame = 0; this.R = null; this.rng = null; this.dirty = true; this.explode = false;
    if (!this.ok) return;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.setClearColor(0x000000, 0);
    this.r = r;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
    this.scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x3a3f47, 0.85));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.75); d1.position.set(-3, 6, 4); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xbcd0ff, 0.35); d2.position.set(5, 2, -3); this.scene.add(d2);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.18));
    this.grpSheet = new THREE.Group(); this.grpTools = new THREE.Group(); this.grpPunch = new THREE.Group();
    this.scene.add(this.grpSheet); this.scene.add(this.grpTools); this.grpTools.add(this.grpPunch);
    this.matSheet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.0, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.matCap = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
    this.matTool = new THREE.MeshStandardMaterial({ color: 0xaab3bd, roughness: 0.38, metalness: 0.45, side: THREE.DoubleSide });
    this.matToolV = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.1, side: THREE.DoubleSide });
    this.matStrip = new THREE.MeshStandardMaterial({ color: 0x8792a0, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide, transparent: true, opacity: 0.35 });
    this.matLine = new THREE.LineBasicMaterial({ color: 0x0b0f14, transparent: true, opacity: 0.35 });
    // camera orbit state
    this.orb = { th: -0.75, ph: 0.42, dist: 30, tx: 0, ty: 0, tz: 0 };
    this._bind();
    this.resize();
  }
  Viewer.prototype._bind = function () {
    const c = this.canvas, self = this; const ptrs = new Map(); let last = null, pinch = 0;
    c.addEventListener('pointerdown', (e) => { c.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY, e.button, e.shiftKey]; if (ptrs.size === 2) { const p = [...ptrs.values()]; pinch = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]); } });
    c.addEventListener('pointermove', (e) => {
      if (!ptrs.has(e.pointerId)) return;
      const prev = ptrs.get(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]);
      const dx = e.clientX - prev[0], dy = e.clientY - prev[1];
      const o = self.orb;
      if (ptrs.size === 2) {
        const p = [...ptrs.values()]; const d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
        if (pinch > 0) o.dist = clamp(o.dist * pinch / d, 0.05, 400); pinch = d;
        self._pan(dx * 0.5, dy * 0.5);
      } else if (last && (last[2] === 2 || last[3] || e.shiftKey)) self._pan(dx, dy);
      else { o.th -= dx * 0.008; o.ph = clamp(o.ph + dy * 0.006, -1.45, 1.45); }
      self.dirty = true; self.render();
    });
    const up = (e) => { ptrs.delete(e.pointerId); pinch = 0; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    c.addEventListener('wheel', (e) => { e.preventDefault(); self.orb.dist = clamp(self.orb.dist * Math.exp(e.deltaY * 0.0012), 0.05, 400); self.render(); }, { passive: false });
  };
  Viewer.prototype._pan = function (dx, dy) {
    const o = this.orb, s = o.dist * 0.0016;
    const cth = Math.cos(o.th), sth = Math.sin(o.th);
    o.tx -= (cth * dx) * s; o.tz -= (-sth * dx) * s; o.ty += dy * s;
  };
  Viewer.prototype.resize = function () {
    if (!this.ok) return;
    const w = this.canvas.clientWidth || 600, h = this.canvas.clientHeight || 400;
    this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); this.render();
  };
  Viewer.prototype.map = function (x, y, ph) {
    if (this.R.mode === 'axi') return [x * Math.sin(ph), y, x * Math.cos(ph)];
    return [x - this.R.Xp, y, ph];
  };
  Viewer.prototype.setView = function (kind) {
    const R = this.R; if (!R) return;
    const o = this.orb, t = R.t;
    const asp = this.cam.aspect || 1, ka = asp < 1.1 ? 1.1 / asp : 1;
    if (R.mode === 'axi') {
      const ph = 0; // section at phi=0 faces +z after cut-away
      if (kind === 'zone') { const rx = R.Xp + R.c / 2; o.tx = rx * Math.sin(ph); o.tz = rx * Math.cos(ph); o.ty = t * 0.4; o.th = -1.2; o.ph = 0.12; o.dist = 4.2 * t * ka; }
      else { o.tx = 0; o.ty = 0; o.tz = 0; o.th = -0.78; o.ph = 0.5; o.dist = Math.max(3.2 * R.x1, 8 * t) * ka; }
    } else {
      const L = this.Lz;
      if (kind === 'zone') { o.tx = R.c / 2; o.ty = t * 0.4; o.tz = 0; o.th = 0.25; o.ph = 0.12; o.dist = 4.2 * t * ka; }
      else { o.tx = 0; o.ty = 0; o.tz = L / 2; o.th = 0.6; o.ph = 0.42; o.dist = 3.0 * (R.x1 - R.x0) * ka; }
    }
    this.render();
  };
  Viewer.prototype.setResult = function (R) {
    this.R = R; this.rng = ranges(R); this.frame = R.frames.length - 1;
    if (!this.ok) return;
    this.Lz = 3 * R.t;
    this._buildTools();
    this.setView('overview');
    this.update();
  };
  Viewer.prototype.setFrame = function (i) { this.frame = clamp(i, 0, this.R.frames.length - 1); this.update(); };
  Viewer.prototype.setField = function (f) { this.field = f; this.update(); };
  Viewer.prototype._angles = function () {
    if (this.R.mode === 'axi') { const span = this.span * Math.PI / 180; const n = Math.max(12, Math.round(this.span / 360 * 96)); return { a0: 0, a1: span, n }; }
    return { a0: 0, a1: this.Lz, n: 1 };
  };
  Viewer.prototype.update = function () {
    if (!this.ok || !this.R) return;
    const R = this.R, fr = R.frames[this.frame], conn = R.conns[fr.conn];
    const vals = nodal(fr, conn, this.field), rg = this.rng[this.field];
    const nN = fr.nN, inv = 1 / (rg[1] - rg[0]);
    const col = new Float32Array(3 * nN);
    for (let i = 0; i < nN; i++) { const k = clamp(Math.round((vals[i] - rg[0]) * inv * 255), 0, 255); col[3 * i] = LUT[3 * k]; col[3 * i + 1] = LUT[3 * k + 1]; col[3 * i + 2] = LUT[3 * k + 2]; }
    const { a0, a1, n } = this._angles();
    const axi = R.mode === 'axi';
    // --- caps (two section planes) ---
    const tris = []; for (let e = 0; e < fr.act.length; e++) if (fr.act[e]) tris.push(e);
    const used = new Int32Array(nN).fill(-1); let nu = 0;
    for (const e of tris) for (let k = 0; k < 3; k++) { const q = conn[3 * e + k]; if (used[q] < 0) used[q] = nu++; }
    const bnd = boundary(fr, conn);
    const nb = bnd.length / 2;
    const nv = 2 * nu + nb * (n + 1) * 2;
    const pos = new Float32Array(3 * nv), nor = new Float32Array(3 * nv), cl = new Float32Array(3 * nv);
    const idx = new Uint32Array(3 * 2 * tris.length + nb * n * 6);
    let vi = 0, ii = 0;
    const capBase = [];
    for (const [side, ang] of [[0, a0], [1, a1]]) {
      const base = vi; capBase.push(base);
      let nx = 0, ny = 0, nz = 0;
      if (axi) { const tx = Math.cos(ang), tz = -Math.sin(ang); const sg = side ? 1 : -1; nx = sg * tx; nz = sg * tz; } else { nz = side ? 1 : -1; }
      for (let q = 0; q < nN; q++) {
        const u = used[q]; if (u < 0) continue;
        const p = this.map(fr.X[q], fr.Y[q], ang), o = 3 * (base + u);
        pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2]; nor[o] = nx; nor[o + 1] = ny; nor[o + 2] = nz;
        cl[o] = col[3 * q]; cl[o + 1] = col[3 * q + 1]; cl[o + 2] = col[3 * q + 2];
      }
      vi += nu;
      for (const e of tris) { idx[ii++] = base + used[conn[3 * e]]; idx[ii++] = base + used[conn[3 * e + 1]]; idx[ii++] = base + used[conn[3 * e + 2]]; }
    }
    const capIdx = ii;
    // --- revolved / extruded boundary ---
    for (let k = 0; k < nb; k++) {
      const a = bnd[2 * k], b = bnd[2 * k + 1];
      const xa = fr.X[a], ya = fr.Y[a], xb = fr.X[b], yb = fr.Y[b];
      let ex = yb - ya, ey = -(xb - xa); const L = Math.hypot(ex, ey) || 1; ex /= L; ey /= L;
      const base = vi;
      for (let j = 0; j <= n; j++) {
        const ang = a0 + (a1 - a0) * j / n;
        for (const [q, x, y] of [[a, xa, ya], [b, xb, yb]]) {
          const p = this.map(x, y, ang), o = 3 * vi;
          pos[o] = p[0]; pos[o + 1] = p[1]; pos[o + 2] = p[2];
          if (axi) { nor[o] = ex * Math.sin(ang); nor[o + 1] = ey; nor[o + 2] = ex * Math.cos(ang); } else { nor[o] = ex; nor[o + 1] = ey; nor[o + 2] = 0; }
          cl[o] = col[3 * q]; cl[o + 1] = col[3 * q + 1]; cl[o + 2] = col[3 * q + 2]; vi++;
        }
      }
      for (let j = 0; j < n; j++) { const v0 = base + 2 * j; idx[ii++] = v0; idx[ii++] = v0 + 1; idx[ii++] = v0 + 2; idx[ii++] = v0 + 1; idx[ii++] = v0 + 3; idx[ii++] = v0 + 2; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(cl, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.addGroup(0, capIdx, 0); g.addGroup(capIdx, ii - capIdx, 1);
    this.grpSheet.children.forEach(c => { c.geometry.dispose(); });
    this.grpSheet.clear();
    this.grpSheet.add(new THREE.Mesh(g, [this.matCap, this.matSheet]));
    if (this.lines) {
      const seen = new Set(), lp = [];
      for (const e of tris) for (let k = 0; k < 3; k++) {
        const a = conn[3 * e + k], b = conn[3 * e + (k + 1) % 3]; const key = a < b ? a * 1048576 + b : b * 1048576 + a; if (seen.has(key)) continue; seen.add(key);
        for (const ang of [a0, a1]) { const p = this.map(fr.X[a], fr.Y[a], ang), q = this.map(fr.X[b], fr.Y[b], ang); lp.push(...p, ...q); }
      }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      const ls = new THREE.LineSegments(lg, this.matLine); this.grpSheet.add(ls);
    }
    // punch position (lifted clear of the sheet in the exploded wear view)
    this.grpPunch.position.y = this.explode ? 1.4 * R.t : fr.punchY - R.tools.punch.y0;
    this.render();
  };

  /* tool solids from 2D profiles */
  // sample a tool profile between s = sa (<0, face side) and s = sb (>0, flank side):
  // exact polyline vertices plus dense points near the edge (for the wear colouring)
  function sampleProfile(pr, sa, sb, t) {
    const S = new Set();
    const nE = 44, Sa = Math.min(-sa, 0.6 * t), Sb = Math.min(sb, 0.6 * t);
    for (let i = 0; i <= nE; i++) { const u = -1 + 2 * i / nE; S.add(+(u < 0 ? -Sa * u * u : Sb * u * u).toFixed(7)); }
    S.add(sa); S.add(sb);
    for (let i = 0; i < pr.n; i++) { const s = pr.cum[i] - pr.s0; if (s > sa && s < sb) S.add(s); }
    const ss = Array.from(S).sort((p, q) => p - q);
    return { ss, pts: ss.map(s => BS.profPoint(pr, s)) };
  }
  // s where a coordinate of the profile reaches a value (monotonic along face / flank ends)
  function sAt(pr, idx, val, s0, s1) {
    let lo = s0, hi = s1; const f = s => BS.profPoint(pr, s)[idx] - val;
    const flo = f(lo); if (flo * f(hi) > 0) return hi;
    for (let k = 0; k < 60; k++) { const m = 0.5 * (lo + hi); if (f(m) * flo > 0) lo = m; else hi = m; }
    return 0.5 * (lo + hi);
  }
  Viewer.prototype._prof = function (which) {
    const R = this.R, T = which === 'punch' ? R.tools.punch : R.tools.die;
    const key = which + JSON.stringify(T.spec || {});
    this._pc = this._pc || {};
    if (!this._pc[key]) this._pc[key] = BS.buildProfile(T.spec, Math.max(10 * R.t, R.Xp + 4 * R.t, 20));
    return this._pc[key];
  };
  Viewer.prototype._buildTools = function () {
    const R = this.R, t = R.t, axi = R.mode === 'axi';
    [this.grpPunch, this.grpTools].forEach(g => { for (let i = g.children.length - 1; i >= 0; i--) { const c = g.children[i]; if (c === this.grpPunch) continue; if (c.geometry) c.geometry.dispose(); g.remove(c); } });
    const eps = 0.004 * t;
    // punch: local corner at (Xp, y0); tool occupies x < Xp, y > y0 in the local frame
    const pp = this._prof('punch'), Xp = R.Xp, y0 = R.tools.punch.y0 + eps;
    const xin = axi ? 0 : R.x0;
    const sFace = sAt(pp, 0, -(Xp - xin), -(Xp - xin) * 1.2 - 2 * t, 0);
    const faceY = BS.profPoint(pp, sFace)[1];
    const H = Math.max(2.2 * t, faceY + 1.2 * t);
    const sTop = sAt(pp, 1, H, 0, H * 1.2 + 2 * t);
    const pu = sampleProfile(pp, sFace, sTop, t);
    const ppoly = [[xin, y0 + H]].concat(pu.pts.map(p => [Xp + p[0], y0 + p[1]]));
    const pS = [null].concat(pu.ss);
    ppoly[1][0] = xin;
    this.punchMesh = this._solid(ppoly, axi, pS, 'punch'); this.grpPunch.add(this.punchMesh);
    // die: mirrored, tool occupies x > Xd, y < 0
    const dp = this._prof('die'), Xd = R.Xd, xo = R.x1 + 0.6 * t;
    const dFace = sAt(dp, 0, -(xo - Xd), -(xo - Xd) * 1.2 - 2 * t, 0);
    const dFaceY = BS.profPoint(dp, dFace)[1];
    const Hd = Math.max(1.6 * t, dFaceY + 1.0 * t);
    const dBot = sAt(dp, 1, Hd, 0, Hd * 1.2 + 2 * t);
    const di = sampleProfile(dp, dFace, dBot, t);
    const dpoly = di.pts.map(p => [Xd - p[0], -p[1] - eps]).reverse(); // flank (bottom) -> face (outer)
    dpoly[dpoly.length - 1][0] = xo;
    dpoly.push([xo, -Hd - eps]);
    const dS = di.ss.slice().reverse().concat([null]);
    this.dieMesh = this._solid(dpoly, axi, dS, 'die'); this.grpTools.add(this.dieMesh);
    // stripper
    const Xs = R.tools.stripper.ox, sp = [[Xs, 1.9 * t], [Xs, t + eps], [xo, t + eps], [xo, 1.9 * t]];
    this.stripMesh = this._solid(sp, axi, null, 'strip'); this.stripMesh.material = this.matStrip; this.grpTools.add(this.stripMesh);
    this.grpTools.visible = this.showTools;
    if (this.explode) { this.stripMesh.visible = false; this.dieMesh.position.y = -0.8 * t; this.grpSheet.visible = false; }
    this.applyToolColors();
  };
  Viewer.prototype._solid = function (poly, axi, sArr, tag) {
    const { a0, a1, n } = this._angles();
    const pos = [], nor = [], idx = [], sv = [];
    let vi = 0;
    // close polygon edges
    const m = poly.length;
    // orientation for outward normals
    let area = 0; for (let i = 0; i < m; i++) { const p = poly[i], q = poly[(i + 1) % m]; area += p[0] * q[1] - q[0] * p[1]; }
    const ccw = area > 0;
    for (let i = 0; i < m; i++) {
      const p = poly[i], q = poly[(i + 1) % m];
      if (axi && p[0] < 1e-9 && q[0] < 1e-9) continue; // on axis
      let ex = q[1] - p[1], ey = -(q[0] - p[0]); const L = Math.hypot(ex, ey) || 1; ex /= L; ey /= L; if (!ccw) { ex = -ex; ey = -ey; }
      const base = vi;
      const sp = sArr ? sArr[i] : null, sq = sArr ? sArr[(i + 1) % m] : null;
      for (let j = 0; j <= n; j++) {
        const ang = a0 + (a1 - a0) * j / n;
        for (const [pt, s] of [[p, sp], [q, sq]]) {
          const P = this.map(pt[0], pt[1], ang); pos.push(...P);
          if (axi) nor.push(ex * Math.sin(ang), ey, ex * Math.cos(ang)); else nor.push(ex, ey, 0);
          sv.push(s == null ? NaN : s); vi++;
        }
      }
      for (let j = 0; j < n; j++) { const v0 = base + 2 * j; idx.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2); }
    }
    // caps
    const contour = poly.map(p => new THREE.Vector2(p[0], p[1]));
    const tri = THREE.ShapeUtils.triangulateShape(contour, []);
    for (const [side, ang] of [[0, a0], [1, a1]]) {
      const base = vi;
      let nx = 0, nz = 0; if (axi) { const sg = side ? 1 : -1; nx = sg * Math.cos(ang); nz = -sg * Math.sin(ang); } else nz = side ? 1 : -1;
      for (const p of poly) { pos.push(...this.map(p[0], p[1], ang)); nor.push(nx, 0, nz); sv.push(NaN); vi++; }
      for (const t3 of tri) idx.push(base + t3[0], base + t3[1], base + t3[2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.7), 3));
    g.setIndex(idx);
    const mesh = new THREE.Mesh(g, this.matTool); mesh.userData.s = sv; mesh.userData.tag = tag;
    return mesh;
  };
  /* wear map: fn(tag, s) -> 0..1 or null */
  Viewer.prototype.setToolMap = function (fn) {
    this.wear = fn; this.explode = !!fn;
    if (this.ok && this.R) {
      const t = this.R.t;
      this.grpSheet.visible = !this.explode;
      if (this.stripMesh) this.stripMesh.visible = !this.explode;
      if (this.dieMesh) this.dieMesh.position.y = this.explode ? -0.8 * t : 0;
      this.update();
    }
    this.applyToolColors();
  };
  Viewer.prototype.applyToolColors = function () {
    if (!this.ok || !this.punchMesh) return;
    for (const mesh of [this.punchMesh, this.dieMesh]) {
      if (!this.wear) { mesh.material = this.matTool; continue; }
      const sv = mesh.userData.s, c = mesh.geometry.attributes.color;
      for (let i = 0; i < sv.length; i++) {
        const v = isNaN(sv[i]) ? null : this.wear(mesh.userData.tag, sv[i]);
        if (v == null) { c.array[3 * i] = 0.42; c.array[3 * i + 1] = 0.45; c.array[3 * i + 2] = 0.49; }
        else { const k = clamp(Math.round(v * 255), 0, 255); c.array[3 * i] = LUT[3 * k]; c.array[3 * i + 1] = LUT[3 * k + 1]; c.array[3 * i + 2] = LUT[3 * k + 2]; }
      }
      c.needsUpdate = true; mesh.material = this.matToolV;
    }
    this.render();
  };
  Viewer.prototype.setTools = function (on) { this.showTools = on; if (this.ok && this.grpTools) { this.grpTools.visible = on; this.render(); } };
  Viewer.prototype.setSpan = function (deg) { this.span = deg; if (this.R && this.ok) { this._buildTools(); this.update(); } };
  Viewer.prototype.setLines = function (on) { this.lines = on; this.update(); };
  Viewer.prototype.render = function () {
    if (!this.ok || this._raf) return;
    this._raf = requestAnimationFrame(() => {
      this._raf = 0;
      const o = this.orb;
      const cx = o.tx + o.dist * Math.cos(o.ph) * Math.sin(o.th), cy = o.ty + o.dist * Math.sin(o.ph), cz = o.tz + o.dist * Math.cos(o.ph) * Math.cos(o.th);
      this.cam.position.set(cx, cy, cz); this.cam.near = Math.max(0.005, o.dist / 200); this.cam.far = o.dist * 50; this.cam.updateProjectionMatrix();
      this.cam.lookAt(o.tx, o.ty, o.tz);
      this.r.render(this.scene, this.cam);
    });
  };

  /* ---------- 2D section canvas ---------- */
  function Section(canvas) {
    this.c = canvas; this.ctx = canvas.getContext('2d'); this.R = null; this.frame = 0; this.field = 'eps'; this.lines = true;
    this.view = { cx: 0, cy: 0, s: 100 }; const self = this; let drag = null;
    canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', (e) => { if (!drag) return; const v = self.view; v.cx -= (e.clientX - drag[0]) / v.s; v.cy += (e.clientY - drag[1]) / v.s; drag = [e.clientX, e.clientY]; self.draw(); });
    canvas.addEventListener('pointerup', () => drag = null);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); self.view.s *= Math.exp(-e.deltaY * 0.0015); self.draw(); }, { passive: false });
  }
  Section.prototype.setResult = function (R) { this.R = R; this.rng = ranges(R); this.frame = R.frames.length - 1; this.fit(); };
  Section.prototype.fit = function () { const R = this.R; if (!R) return; const w = this.c.clientWidth || 600, h = this.c.clientHeight || 400; const span = Math.max(2.2 * R.t, R.c + 1.6 * R.t); this.view = { cx: (R.Xp + R.Xd) / 2, cy: R.t * 0.3, s: Math.min(w, h * 1.3) / span }; this.draw(); };
  Section.prototype.draw = function () {
    const R = this.R; if (!R) return;
    const c = this.c, dpr = Math.min(window.devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    const g = this.ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const v = this.view, X = (x) => w / 2 + (x - v.cx) * v.s, Y = (y) => h / 2 - (y - v.cy) * v.s;
    const fr = R.frames[this.frame], conn = R.conns[fr.conn], rg = this.rng[this.field];
    const ef = this.field === 'T' ? null : fr[this.field];
    g.lineWidth = 0.5; g.strokeStyle = 'rgba(10,14,20,0.45)';
    for (let e = 0; e < fr.act.length; e++) {
      if (!fr.act[e]) continue;
      const a = conn[3 * e], b = conn[3 * e + 1], d = conn[3 * e + 2];
      const val = ef ? ef[e] : (fr.T[a] + fr.T[b] + fr.T[d]) / 3;
      const k = clamp(Math.round((val - rg[0]) / (rg[1] - rg[0]) * 255), 0, 255);
      g.fillStyle = `rgb(${LUT[3 * k] * 255 | 0},${LUT[3 * k + 1] * 255 | 0},${LUT[3 * k + 2] * 255 | 0})`;
      g.beginPath(); g.moveTo(X(fr.X[a]), Y(fr.Y[a])); g.lineTo(X(fr.X[b]), Y(fr.Y[b])); g.lineTo(X(fr.X[d]), Y(fr.Y[d])); g.closePath(); g.fill();
      if (this.lines && v.s > 900) g.stroke();
    }
    // tools
    const drawTool = (T, ox, oy, sx, sy, a, b) => {
      const pr = BS.buildProfile(T.spec, Math.max(10 * R.t, 20));
      const pts = BS.profVerts(pr, a, b);
      g.beginPath();
      pts.forEach((p, i) => { const x = X(ox + sx * p[0]), y = Y(oy + sy * p[1]); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      const far = 50, f = pts[0], l = pts[pts.length - 1];
      g.lineTo(X(ox + sx * l[0]), Y(oy + sy * far)); g.lineTo(X(ox - sx * far), Y(oy + sy * far)); g.lineTo(X(ox - sx * far), Y(oy + sy * f[1])); g.closePath();
      g.fillStyle = 'rgba(170,180,192,0.92)'; g.fill(); g.lineWidth = 1.2; g.strokeStyle = '#3c4652'; g.stroke();
    };
    drawTool(R.tools.punch, R.Xp, fr.punchY, 1, 1, 3 * R.t, 3 * R.t);
    drawTool(R.tools.die, R.Xd, 0, -1, -1, 3 * R.t, 3 * R.t);
    g.fillStyle = 'rgba(135,146,160,0.35)'; g.fillRect(X(R.tools.stripper.ox), Y(R.t + R.t), X(R.x1 + R.t) - X(R.tools.stripper.ox), Y(R.t) - Y(R.t + R.t));
  };

  return { Viewer, Section, turbo, cmap, LUT, FIELDS, ranges };
})();
