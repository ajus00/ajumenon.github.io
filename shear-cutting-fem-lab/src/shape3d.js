/* ===== Shaped punch in 3D: viewer and section logic (solver in solver3d.js) ===== */
var VIEW3 = (function () {
  const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
  const FIELDS = VIEW.FIELDS, LUT = VIEW.LUT;

  function ranges(R) {
    const out = {};
    for (const f of Object.keys(FIELDS)) {
      let lo = Infinity, hi = -Infinity;
      for (const fr of R.frames) { const a = fr[f]; for (let i = 0; i < a.length; i++) { const v = a[i]; if (v < lo) lo = v; if (v > hi) hi = v; } }
      if (f === 'eps') { lo = 0; hi = Math.min(hi, 2.5); }
      if (f === 'dam') { lo = 0; hi = 1; }
      if (f === 'tri') { lo = -1; hi = 1; }
      if (f === 'vm') lo = 0;
      if (f === 's1' || f === 'p') { const m = Math.max(Math.abs(lo), Math.abs(hi)); lo = Math.max(lo, -m); }
      if (!(hi > lo)) hi = lo + 1;
      out[f] = [lo, hi];
    }
    return out;
  }
  /* all tetrahedron faces, paired: a face is on the boundary when exactly one of its tets is active */
  function faceTable(conn, nN) {
    const ne = conn.length / 4, nf = 4 * ne;
    const F = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]];
    const key = new Float64Array(nf), tri = new Int32Array(3 * nf), own = new Int32Array(nf);
    for (let e = 0; e < ne; e++) for (let k = 0; k < 4; k++) {
      const f = 4 * e + k, a = conn[4 * e + F[k][0]], b = conn[4 * e + F[k][1]], c = conn[4 * e + F[k][2]];
      tri[3 * f] = a; tri[3 * f + 1] = b; tri[3 * f + 2] = c; own[f] = e;
      let x = a, y = b, z = c, q;
      if (x > y) { q = x; x = y; y = q; } if (y > z) { q = y; y = z; z = q; } if (x > y) { q = x; x = y; y = q; }
      key[f] = (x * nN + y) * nN + z;
    }
    const ord = new Uint32Array(nf); for (let i = 0; i < nf; i++) ord[i] = i;
    ord.sort((i, j) => key[i] - key[j]);
    const mate = new Int32Array(nf).fill(-1);
    for (let i = 0; i + 1 < nf; i++) if (key[ord[i]] === key[ord[i + 1]]) { mate[ord[i]] = ord[i + 1]; mate[ord[i + 1]] = ord[i]; i++; }
    return { tri, own, mate, nf };
  }

  function Solid(canvas) {
    this.canvas = canvas; this.ok = typeof THREE !== 'undefined';
    this.field = 'eps'; this.frame = 0; this.R = null; this.showTools = true; this.mirror = true;
    if (!this.ok) return;
    const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); r.setClearColor(0x000000, 0);
    this.r = r; this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(32, 1, 0.01, 1000);
    this.scene.add(new THREE.HemisphereLight(0xf4f7ff, 0x3a3f47, 0.85));
    const d1 = new THREE.DirectionalLight(0xffffff, 0.75); d1.position.set(4, 7, 5); this.scene.add(d1);
    const d2 = new THREE.DirectionalLight(0xbcd0ff, 0.35); d2.position.set(-5, 2, -3); this.scene.add(d2);
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.18));
    this.grp = new THREE.Group(); this.scene.add(this.grp);
    this.grpSheet = new THREE.Group(); this.grpTools = new THREE.Group(); this.grpPunch = new THREE.Group();
    this.grp.add(this.grpSheet); this.grp.add(this.grpTools); this.grpTools.add(this.grpPunch);
    this.matSheet = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0, side: THREE.DoubleSide, flatShading: true });
    this.matTool = new THREE.MeshStandardMaterial({ color: 0xaab3bd, roughness: 0.38, metalness: 0.45, side: THREE.DoubleSide });
    this.matStrip = new THREE.MeshStandardMaterial({ color: 0x8792a0, roughness: 0.5, metalness: 0.3, side: THREE.DoubleSide, transparent: true, opacity: 0.3, depthWrite: false });
    this.matGhost = new THREE.LineBasicMaterial({ color: 0x9fb4ff, transparent: true, opacity: 0.55 });
    this.orb = { th: 0.8, ph: 0.55, dist: 30, tx: 0, ty: 0, tz: 0 };
    this._bind(); this.resize();
  }
  // orbit, pan, zoom and rendering are shared with the 2D-result viewer
  for (const k of ['_bind', '_pan', 'resize', 'render']) Solid.prototype[k] = VIEW.Viewer.prototype[k];

  Solid.prototype.setResult = function (R) {
    this.R = R; this.rng = ranges(R); this.frame = R.frames.length - 1;
    if (!this.ok) return;
    this.ft = faceTable(R.conn, R.nN);
    this.O = BS3.outline(R.shape, R.t, R.geo.Ltr);
    this._buildTools();
    this.setView('section');
    this.update();
  };
  Solid.prototype.setFrame = function (i) { this.frame = clamp(i, 0, this.R.frames.length - 1); this.update(); };
  Solid.prototype.setField = function (f) { this.field = f; this.update(); };
  Solid.prototype.setTools = function (on) { this.showTools = on; if (this.grpTools) { this.grpTools.visible = on; this.render(); } };
  Solid.prototype.setMirror = function (on) { this.mirror = on; if (this.R) { this._buildTools(); this.update(); } };
  Solid.prototype._mirrored = function () { return this.mirror && this.R && this.R.shape.full; };
  Solid.prototype.setView = function (kind) {
    const R = this.R; if (!R) return;
    const o = this.orb, O = this.O, t = R.t, asp = this.cam.aspect || 1, ka = asp < 1.1 ? 1.1 / asp : 1;
    const cx = O.A - O.r + O.r * Math.SQRT1_2, cz = O.B - O.r + O.r * Math.SQRT1_2;
    if (kind === 'section') {
      // look at the plane-strain cut-off (or symmetry) plane at z = zs: the through-thickness section of the cut
      o.tx = O.A + 0.5 * R.c; o.ty = 0.45 * t; o.tz = O.zs; o.th = Math.PI - 0.55; o.ph = 0.32; o.dist = 7.5 * t * ka;
    } else if (kind === 'corner') {
      // from inside the hole onto the corner of the hole wall (tools hidden so the wall is visible)
      o.tx = cx + 0.5 * R.c * Math.SQRT1_2; o.ty = 0.4 * t; o.tz = cz + 0.5 * R.c * Math.SQRT1_2; o.th = Math.PI * 1.25 + 0.3; o.ph = 0.42; o.dist = Math.max(5.5 * t, 1.2 * O.r + 4 * t) * ka;
      this.setTools(false); const cb = document.getElementById('t3tools'); if (cb) cb.checked = false;
    }
    else if (this._mirrored()) { o.tx = 0; o.ty = 0; o.tz = 0; o.th = 0.75; o.ph = 0.62; o.dist = 2.6 * Math.max(O.A, O.B) * ka + 8 * t; }
    else { o.tx = (O.xe + O.A) / 2; o.ty = 0; o.tz = (O.zs + O.B) / 2; o.th = 0.75; o.ph = 0.62; o.dist = (1.8 * Math.max(O.A - O.xe, O.B - O.zs) + 8 * t) * ka; }
    this.render();
  };
  Solid.prototype._copies = function (make) {
    const sc = this._mirrored() ? [[1, 1], [-1, 1], [1, -1], [-1, -1]] : [[1, 1]];
    return sc.map(([sx, sz]) => { const m = make(); m.scale.set(sx, 1, sz); return m; });
  };
  Solid.prototype.update = function () {
    if (!this.ok || !this.R) return;
    const R = this.R, fr = R.frames[this.frame], ft = this.ft, nN = R.nN;
    const vals = fr[this.field], rg = this.rng[this.field], inv = 1 / (rg[1] - rg[0]);
    const col = new Float32Array(3 * nN);
    for (let i = 0; i < nN; i++) { const k = clamp(Math.round((vals[i] - rg[0]) * inv * 255), 0, 255); col[3 * i] = LUT[3 * k]; col[3 * i + 1] = LUT[3 * k + 1]; col[3 * i + 2] = LUT[3 * k + 2]; }
    const act = fr.act, idx = [];
    for (let f = 0; f < ft.nf; f++) {
      if (!act[ft.own[f]]) continue;
      const m = ft.mate[f]; if (m >= 0 && act[ft.own[m]]) continue;
      idx.push(ft.tri[3 * f], ft.tri[3 * f + 1], ft.tri[3 * f + 2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(fr.X, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx); g.computeVertexNormals();
    this.grpSheet.children.forEach(c => { if (c.geometry && c.userData.own) c.geometry.dispose(); });
    this.grpSheet.clear();
    let first = true;
    for (const m of this._copies(() => new THREE.Mesh(g, this.matSheet))) { m.userData.own = first; first = false; this.grpSheet.add(m); }
    this.grpPunch.position.y = fr.punchY - R.t;
    this.render();
  };

  /* tools: 2D edge profiles swept along the punch outline */
  Solid.prototype._sweep = function (poly, mat) {
    const O = this.O, st = [];
    if (O.L1p > 1e-9) st.push([1, 0]);
    for (let i = 0; i <= 24; i++) st.push([2, i / 24]);
    if (O.L3p > 1e-9) st.push([3, 1]);
    const pos = [], idx = [], m = poly.length;
    // true offset of the outline (inner offsets of a rounded rectangle keep a sharp corner once xi < -r)
    const off = (xi, seg, u) => {
      if (O.r + xi >= 0 || xi >= O.xiA) return O.exact(xi, seg, u);
      const ax = O.A + xi, bz = O.B + xi;
      if (seg === 1) return [ax, O.zs + u * Math.max(0, bz - O.zs)];
      if (seg === 2) return [ax, bz];
      return [ax - u * Math.max(0, ax - O.xe), bz];
    };
    for (const [seg, u] of st) for (const p of poly) { const q = off(p[0], seg, u); pos.push(q[0], p[1], q[1]); }
    for (let k = 0; k < st.length - 1; k++) for (let i = 0; i < m; i++) {
      const a = k * m + i, b = k * m + (i + 1) % m, c = a + m, d = b + m;
      idx.push(a, b, d, a, d, c);
    }
    // end caps
    const tri = THREE.ShapeUtils.triangulateShape(poly.map(p => new THREE.Vector2(p[0], p[1])), []);
    for (const base of [0, (st.length - 1) * m]) for (const t3 of tri) idx.push(base + t3[0], base + t3[1], base + t3[2]);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    return this._copies(() => new THREE.Mesh(g, mat));
  };
  Solid.prototype._buildTools = function () {
    const R = this.R, t = R.t, c = R.c, gm = R.geo;
    for (const g of [this.grpPunch, this.grpTools]) for (let i = g.children.length - 1; i >= 0; i--) { const ch = g.children[i]; if (ch === this.grpPunch) continue; g.remove(ch); }
    const Lf = Math.max(10 * t, 20), eps = 0.004 * t;
    const pp = BS.buildProfile(R.tools.punch.spec, Lf), dp = BS.buildProfile(R.tools.die.spec, Lf);
    const xin = Math.max(gm.xi0, -0.7 * t, -0.9 * this.O.r), H = 2.2 * t; // near-edge part of the punch, on exact offsets of the outline
    // punch: local X = xi, Y = y - t (tool above the sheet)
    const pv = BS.profVerts(pp, -xin, H).filter(p => p[0] >= xin - 1e-9 && p[1] <= H + 1e-9);
    const ppoly = [[xin, t + eps]].concat(pv.map(p => [p[0], t + p[1] + eps])).concat([[xin, t + H]]);
    for (const m of this._sweep(ppoly, this.matTool)) this.grpPunch.add(m);
    // die: local X = c - xi, Y = -y
    const xo = gm.xi1 + 0.4 * t, Hd = 1.4 * t;
    const dv = BS.profVerts(dp, xo - c, Hd).filter(p => c - p[0] <= xo + 1e-9 && p[1] <= Hd + 1e-9);
    const dpoly = dv.map(p => [c - p[0], -p[1] - eps]).reverse().concat([[xo, -Hd - eps]]);
    dpoly.unshift([xo, -eps]);
    for (const m of this._sweep(dpoly, this.matTool)) this.grpTools.add(m);
    // outline of the whole punch (thin line) for context when only a corner is modelled
    if (!this._mirrored()) {
      const O = this.O, pts = [];
      const A = O.A, B = O.B, r = O.r;
      const arc = (cx, cz, a0) => { for (let i = 0; i <= 12; i++) { const a = a0 + i / 12 * Math.PI / 2; pts.push(new THREE.Vector3(cx + r * Math.cos(a), t + 0.01, cz + r * Math.sin(a))); } };
      arc(A - r, B - r, 0); arc(-(A - r), B - r, Math.PI / 2); arc(-(A - r), -(B - r), Math.PI); arc(A - r, -(B - r), 1.5 * Math.PI); pts.push(pts[0].clone());
      const lg = new THREE.BufferGeometry().setFromPoints(pts);
      this.grpTools.add(new THREE.Line(lg, this.matGhost));
    }
    this.grpTools.visible = this.showTools;
  };
  return { Solid, ranges };
})();

/* ---------- section logic ---------- */
{
  const $ = (s) => document.querySelector(s);
  const esc = CH.esc;
  const Q3 = { fast: { nT: 8, dsF: 2.0, msMax: 20000, nFrames: 24, time: '≈ 30 s' }, std: { nT: 10, dsF: 1.6, msMax: 15000, nFrames: 28, time: '≈ 1–2 min' }, fine: { nT: 14, dsF: 1.3, msMax: 12000, nFrames: 30, time: '≈ 4–8 min' } };
  const DEF3 = { kind: 'rect', a: 20, b: 10, r: 2, qual: 'fast', field: 'eps', mirror: false };
  const KEY3 = 'scfem.3d.v2';
  let S3 = Object.assign({}, DEF3);
  try { const sv = JSON.parse(localStorage.getItem(KEY3) || 'null'); if (sv && typeof sv === 'object') S3 = Object.assign({}, DEF3, sv); } catch (e) { }
  const save3 = () => { try { localStorage.setItem(KEY3, JSON.stringify(S3)); } catch (e) { } };
  const f0 = (v) => Math.round(v).toLocaleString('en-US'), f1 = (v) => (+v).toFixed(1);
  let R3 = null, V = null, worker = null, runId = 0, playing = 0;

  function segSet(id, v) { document.querySelectorAll(`#${id} button`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false')); }
  function segBind(id, fn) { document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => { segSet(id, b.dataset.v); fn(b.dataset.v); })); }
  const num = (id, lo, hi, d) => { const x = parseFloat($(id).value); return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; };

  function sync() {
    segSet('s3kind', S3.kind); segSet('s3q', S3.qual);
    $('#s3a').value = S3.a; $('#s3b').value = S3.b; $('#s3r').value = S3.r;
    const k = S3.kind;
    $('#s3aL').textContent = k === 'round' ? 'Diameter' : k === 'square' ? 'Side' : 'Length';
    $('#s3bBox').style.display = (k === 'round' || k === 'square') ? 'none' : '';
    $('#s3rBox').style.display = (k === 'round' || k === 'slot') ? 'none' : '';
    $('#s3time').textContent = `${Q3[S3.qual].time} in this browser`;
    $('#t3mirror').checked = S3.mirror;
    drawPlan();
  }
  function read() {
    S3.a = num('#s3a', 1, 200, 20); S3.b = num('#s3b', 1, 200, 10); S3.r = num('#s3r', 0.1, 100, 2);
    save3(); sync();
  }
  function shapeOf() {
    const k = S3.kind;
    if (k === 'round') return { kind: 'round', a: S3.a };
    if (k === 'square') return { kind: 'square', a: S3.a, r: S3.r };
    if (k === 'slot') return { kind: 'slot', a: Math.max(S3.a, S3.b), b: Math.min(S3.a, S3.b) };
    return { kind: 'rect', a: S3.a, b: S3.b, r: S3.r };
  }
  /* plan sketch of the punch with the modelled region */
  function drawPlan() {
    const el = $('#s3plan'); if (!el) return;
    const t = parseFloat($('#thk').value) || 2;
    const O = BS3.outline(shapeOf(), t);
    const W = 220, H = 150, sc = Math.min((W - 30) / (2 * O.A), (H - 30) / (2 * O.B)), cx = W / 2, cy = H / 2;
    const P = (x, z) => `${(cx + x * sc).toFixed(1)},${(cy - z * sc).toFixed(1)}`;
    let d = '';
    const corners = [[O.A - O.r, O.B - O.r, 0], [-(O.A - O.r), O.B - O.r, 90], [-(O.A - O.r), -(O.B - O.r), 180], [O.A - O.r, -(O.B - O.r), 270]];
    for (const [x, z, a0] of corners) for (let i = 0; i <= 10; i++) { const a = (a0 + 9 * i) * Math.PI / 180; d += (d ? 'L' : 'M') + P(x + O.r * Math.cos(a), z + O.r * Math.sin(a)); }
    d += 'Z';
    // modelled band: xi from -1.2 t to c + 2.5 t along the quarter outline
    const band = [], st = [];
    if (O.L1p > 0) st.push([1, 0]); for (let i = 0; i <= 12; i++) st.push([2, i / 12]); if (O.L3p > 0) st.push([3, 1]);
    for (const [s, u] of st) band.push(O.plan(2.6 * t, s, u));
    for (const [s, u] of st.slice().reverse()) band.push(O.plan(Math.max(-1.2 * t, O.xiA - 0.85 * O.room), s, u));
    const bd = band.map((p, i) => (i ? 'L' : 'M') + P(p[0], p[1])).join('') + 'Z';
    el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Punch outline and modelled region">
      <line x1="${cx}" x2="${cx}" y1="6" y2="${H - 6}" class="gl" stroke-dasharray="4 3"/><line y1="${cy}" y2="${cy}" x1="6" x2="${W - 6}" class="gl" stroke-dasharray="4 3"/>
      <path d="${d}" fill="none" stroke="currentColor" stroke-width="1.6"/>
      <path d="${bd}" fill="var(--blue)" opacity="0.3" stroke="var(--blue)" stroke-width="1"/></svg>
      <div class="hint">Shaded: the modelled region (quarter of the punch${O.full ? '' : ', straight sides cut off at 2.5 t with plane-strain planes'}). Perimeter ${f1(O.perim)} mm.</div>`;
  }

  function workerUrl() { const src = document.getElementById('solver-src').textContent; return URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); }
  let wUrl = null;
  async function run3() {
    read();
    if (!window.SCFEM || !SCFEM.buildP) return;
    const id = ++runId;
    if (worker) worker.terminate();
    try { wUrl = wUrl || workerUrl(); worker = new Worker(wUrl); } catch (e) { worker = null; }
    const q = Q3[S3.qual];
    const P = SCFEM.buildP({ shape: shapeOf(), nT: q.nT, dsF: q.dsF, msMax: q.msMax, steps: 2000, nFrames: q.nFrames });
    const snap = { shape: shapeOf(), qual: S3.qual, mat: SCFEM.S.mat, t: P.t, clr: SCFEM.S.clr, punch: P.punch, die: P.die };
    $('#s3run').disabled = true; $('#busy3').classList.add('on'); $('#busy3T').textContent = 'Simulating the 3D cut'; $('#busy3P').style.width = '0%';
    const t0 = performance.now();
    const prog = (p, s) => { if (id !== runId) return; $('#busy3P').style.width = Math.round(100 * p) + '%'; $('#busy3S').textContent = `stroke ${s.toFixed(3)} mm · ${((performance.now() - t0) / 1000).toFixed(0)} s`; };
    try {
      const res = await new Promise((resolve, reject) => {
        if (!worker) { setTimeout(() => { try { resolve(BS3.run(P, null)); } catch (e) { reject(e); } }, 30); return; }
        worker.onmessage = (ev) => { const d = ev.data; if (d.type === 'progress') prog(d.p, d.s); else if (d.type === 'done') resolve(d.R); else if (d.type === 'error') reject(new Error(d.message)); };
        worker.onerror = (e) => reject(new Error(e.message || 'worker error'));
        worker.postMessage({ cmd: 'run3d', id, P });
      });
      if (id !== runId) return;
      R3 = res; R3.input = snap; R3.matObj = SCFEM.matById(snap.mat);
      show();
    } catch (e) {
      $('#busy3T').textContent = 'Simulation failed'; $('#busy3S').textContent = String(e.message || e).slice(0, 160);
      $('#s3run').disabled = false; return;
    }
    $('#busy3').classList.remove('on'); $('#s3run').disabled = false;
    $('#s3hint').textContent = `Last run: ${R3.numerics.cpu.toFixed(0)} s, ${R3.mesh.ne.toLocaleString('en-US')} tetrahedra, ${R3.numerics.steps.toLocaleString('en-US')} time steps, kinetic/internal energy ≤ ${(100 * R3.numerics.keRatio).toFixed(1)} %.`;
  }

  function show() {
    const R = R3, m = R.matObj, t = R.t;
    $('#fr3').max = R.frames.length - 1;
    let fi = R.frames.length - 1;
    if (R.crackP > 0) { const sT = R.crackP + 0.35 * Math.max(0, (R.sepStroke > 0 ? R.sepStroke : R.crackP) - R.crackP); let bd = Infinity; R.frames.forEach((f, i) => { const d = Math.abs(f.stroke - sT); if (d < bd) { bd = d; fi = i; } }); }
    $('#fr3').value = fi;
    if (V && V.ok) { V.setResult(R); V.setField(S3.field); V.setFrame(fi); segSet('v3view', 'section'); }
    legend(); hud();
    const L = R.shape.perim, hb = 0.8 * m.UTS * L * t;
    const kf = $('#k3Force');
    kf.querySelector('.v').textContent = `${f1(R.Fmax / 1000)} kN`;
    kf.querySelector('.s').textContent = `whole punch · handbook 0.8·Rm·L·t = ${f1(hb / 1000)} kN · FE = ${(R.Fmax / (m.UTS * L * t)).toFixed(2)}·Rm·L·t`;
    const kl = $('#k3Line');
    if (R.fCorner != null) {
      kl.querySelector('.v').textContent = R.fStraight != null ? `${f0(R.fStraight)} · ${f0(R.fCorner)}` : `${f0(R.fCorner)}`;
      kl.querySelector('.s').textContent = R.fStraight != null ? `N/mm on the straight side · in the corner at peak force (${((R.fCorner / R.fStraight - 1) * 100).toFixed(0)} % in the corner)` : 'N/mm along the cut line at peak force';
    }
    const ke = $('#k3Edge'), es = R.edgeStraight, ec = R.edgeCorner;
    const pc = (v) => (100 * v).toFixed(0) + ' %';
    if (ec) ke.querySelector('.s').innerHTML = `<table class="num mini"><thead><tr><th></th><th class="n">Rollover</th><th class="n">Burnish</th><th class="n">Fracture</th></tr></thead><tbody>${es ? `<tr><td>Straight side</td><td class="n">${pc(es.rollover)}</td><td class="n">${pc(es.burnish)}</td><td class="n">${pc(es.fracture)}</td></tr>` : ''}<tr><td>${R.shape.kind === 'round' ? 'Around the hole' : 'Corner'}</td><td class="n">${pc(ec.rollover)}</td><td class="n">${pc(ec.burnish)}</td><td class="n">${pc(ec.fracture)}</td></tr></tbody></table>`;
    else ke.querySelector('.s').textContent = 'No complete separation in the simulated stroke.';
    const ks = $('#k3Sep');
    ks.querySelector('.v').textContent = R.separated ? `${(100 * R.sepStroke / t).toFixed(0)} % of t` : '–';
    ks.querySelector('.s').textContent = R.separated ? `stroke to separation ${R.sepStroke.toFixed(3)} mm · cutting work ${f1(R.Wcut / 1000)} J` : 'not separated';
    $('#s3title').textContent = `${m.name}, ${t} mm, ${R.shape.kind === 'round' ? 'Ø' + f1(R.shape.a) + ' mm round' : R.shape.kind === 'slot' ? f1(R.shape.a) + ' × ' + f1(R.shape.b) + ' mm slot' : f1(R.shape.a) + ' × ' + f1(R.shape.b) + ' mm, corner R ' + f1(R.shape.r) + ' mm'}, ${R.input.clr} % clearance`;
    $('#s3warn').innerHTML = R.warnings.filter(w => !/Force dropped/.test(w)).map(w => `<span class="warn" style="display:block">${esc(w)}</span>`).join('');
    charts();
  }
  function charts() {
    const R = R3; if (!R) return;
    const h = R.hist;
    const marks = []; if (R.crackP > 0) marks.push({ x: R.crackP, label: 'first crack' }); if (R.sepStroke > 0) marks.push({ x: R.sepStroke, label: 'separation' });
    CH.line($('#f3force'), { series: [{ x: h.s, y: h.F.map(v => v / 1000), color: 'var(--blue)', w: 2.2, area: true }], xl: 'Punch stroke (mm)', yl: 'Punch force, whole punch (kN)', xmin: 0, marks, aria: '3D force-stroke curve' });
    const E = R.edges, s = E.map(e => e.s), m = R.matObj;
    const g = R.geo, arc0 = g.L1p, arc1 = g.L1p + R.shape.r * Math.PI / 2;
    const band = [{ x0: arc0, x1: arc1, color: 'var(--hot)' }];
    CH.line($('#f3fl'), { series: [{ x: s, y: E.map(e => e.f / (R.t * m.UTS)), color: 'var(--blue)', w: 2.2, label: 'force / (t·Rm)' }], xl: 'Position along the cut line from the symmetry or cut-off plane (mm)', yl: 'Force per mm / (t·Rm)', ymin: 0, band, aria: 'Force per length along the outline' });
    const ok = E.filter(e => e.hole);
    CH.line($('#f3zone'), { series: [
      { x: ok.map(e => e.s), y: ok.map(e => 100 * e.hole.rollover), color: '#5b8def', w: 2.2, label: 'rollover' },
      { x: ok.map(e => e.s), y: ok.map(e => 100 * e.hole.burnish), color: '#7f8a99', w: 2.2, label: 'burnish' },
      { x: ok.map(e => e.s), y: ok.map(e => 100 * e.hole.fracture), color: '#e2823a', w: 2.2, label: 'fracture' }],
    xl: 'Position along the cut line (mm)', yl: '% of sheet thickness', ymin: 0, band, aria: 'Cut edge zones along the outline' });
  }
  function gradStops() { const st = []; for (let i = 0; i <= 10; i++) { const c = VIEW.cmap(i / 10).map(v => Math.round(v * 255)); st.push(`rgb(${c}) ${i * 10}%`); } return st; }
  function legend() {
    if (!R3 || !V || !V.rng) return;
    const f = VIEW.FIELDS[S3.field], rg = V.rng[S3.field], fm = (v) => (+v).toFixed(f.fmt);
    $('#leg3').innerHTML = `<div>${esc(f.name)}${f.unit ? ' (' + f.unit + ')' : ''}</div><div class="bar" style="background:linear-gradient(90deg,${gradStops().join(',')})"></div><div class="ends num"><span>${fm(rg[0])}</span><span>${fm((rg[0] + rg[1]) / 2)}</span><span>${fm(rg[1])}</span></div>`;
  }
  function hud() {
    if (!R3) return;
    const fr = R3.frames[+$('#fr3').value] || R3.frames[R3.frames.length - 1];
    $('#hud3').innerHTML = `${fr.stroke.toFixed(3)} mm<small>stroke · ${(100 * fr.stroke / R3.t).toFixed(0)} % of t · F ${f1(fr.F / 1000)} kN</small>`;
  }
  function setFrame(i) { if (!R3) return; if (V) V.setFrame(i); $('#fr3').value = i; hud(); }
  function togglePlay() {
    if (!R3) return;
    if (playing) { clearInterval(playing); playing = 0; $('#pl3').textContent = '▶'; return; }
    let i = +$('#fr3').value; if (i >= R3.frames.length - 1) i = 0;
    $('#pl3').textContent = '❚❚';
    playing = setInterval(() => { i++; if (i >= R3.frames.length) { clearInterval(playing); playing = 0; $('#pl3').textContent = '▶'; return; } setFrame(i); }, 120);
  }
  function setField(f) {
    S3.field = f; save3();
    document.querySelectorAll('#f3 .chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f ? 'true' : 'false'));
    $('#f3sel').value = f;
    if (R3 && V) { V.setField(f); legend(); }
  }

  function init3() {
    if (!$('#shape3d')) return;
    V = new VIEW3.Solid($('#c3s'));
    const fl = Object.entries(VIEW.FIELDS);
    $('#f3').innerHTML = fl.map(([k, f]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === S3.field}" title="${esc(f.name)}">${esc(f.short)}</button>`).join('');
    $('#f3sel').innerHTML = fl.map(([k, f]) => `<option value="${k}">${esc(f.name)}</option>`).join('');
    $('#f3sel').value = S3.field;
    document.querySelectorAll('#f3 .chip').forEach(b => b.addEventListener('click', () => setField(b.dataset.f)));
    $('#f3sel').addEventListener('change', (e) => setField(e.target.value));
    segBind('s3kind', (v) => {
      S3.kind = v;
      if (v === 'slot' && S3.b >= S3.a) S3.b = S3.a / 3;
      save3(); sync();
    });
    segBind('s3q', (v) => { S3.qual = v; save3(); sync(); });
    segBind('v3view', (v) => { if (V) V.setView(v); });
    ['#s3a', '#s3b', '#s3r'].forEach(id => $(id).addEventListener('change', read));
    $('#thk').addEventListener('change', drawPlan);
    $('#s3form').addEventListener('submit', (e) => { e.preventDefault(); run3(); });
    $('#fr3').addEventListener('input', (e) => setFrame(+e.target.value));
    $('#pl3').addEventListener('click', togglePlay);
    $('#t3tools').addEventListener('change', (e) => V && V.setTools(e.target.checked));
    $('#t3mirror').addEventListener('change', (e) => { S3.mirror = e.target.checked; save3(); if (V) { V.setMirror(S3.mirror); V.setView('overview'); segSet('v3view', 'overview'); } });
    if (V) V.mirror = S3.mirror;
    const ro = new ResizeObserver(() => { if (V) V.resize(); }); ro.observe($('#v3fig'));
    if (!V.ok) $('#busy3T').textContent = 'WebGL is not available: the 3D view is off, results and charts still work.';
    segSet('v3view', 'section');
    sync();
  }
  window.SCFEM3 = { run: run3, get R() { return R3; }, get V() { return V; }, get S() { return S3; } };
  init3();
}
