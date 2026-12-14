/* ===== Tool designer: interactive editor for punch and die edge profiles =====
   Local tool frame (as in the solver): the tool occupies X <= 0, Y >= 0.
   Punch: drawn at x = X, y = t + Y (x measured from the punch flank, y from the sheet bottom).
   Die:   drawn mirrored at x = c - X, y = -Y. */
var DESIGN = (function () {
  const probe = (() => { const d = document.createElement('span'); d.style.display = 'none'; document.body.appendChild(d); return d; })();
  function css(v) { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; }
  const KINDS = { sharp: 'Sharp', radius: 'Radius', chamfer: 'Chamfer', double: 'Double chamfer', custom: 'Drawn profile' };

  /* solver spec from the editable tool state */
  function specOf(T) {
    const k = T.kind || 'radius', o = { kind: k };
    if (k === 'radius') o.r = +T.r || 0.02;
    if (k === 'chamfer') { o.cl = +T.cl || 0.1; o.ang = +T.ang || 45; o.rc = T.rc == null ? 0.02 : +T.rc; }
    if (k === 'double') { o.cl = +T.cl || 0.08; o.ang = +T.ang || 20; o.cl2 = +T.cl2 || 0.08; o.ang2 = +T.ang2 || 60; o.rc = T.rc == null ? 0.02 : +T.rc; }
    if (k === 'custom') o.pts = (T.pts && T.pts.length ? T.pts : [[0, 0, 0.02]]).map(p => [+p[0], +p[1], +p[2]]);
    if (+T.land > 0 && +T.relief > 0) { o.land = +T.land; o.relief = +T.relief; }
    if (+T.face > 0) o.face = +T.face;
    return o;
  }
  /* control points (with corner radii) of any parametric spec, for "edit as drawing" */
  function toPoints(T) {
    const c = BS.ctrlFromSpec(specOf(Object.assign({}, T, { land: 0, relief: 0, face: 0 })));
    return c.map(p => [+p[0].toFixed(4), +p[1].toFixed(4), +Math.max(0.005, p[2]).toFixed(4)]);
  }
  function label(T) {
    const k = T.kind;
    if (k === 'sharp') return 'sharp';
    if (k === 'radius') return `R ${(+T.r).toFixed(3)} mm`;
    if (k === 'chamfer') return `chamfer ${(+T.cl).toFixed(2)} mm × ${(+T.ang).toFixed(0)}°`;
    if (k === 'double') return `double chamfer ${(+T.cl).toFixed(2)}×${(+T.ang).toFixed(0)}° + ${(+T.cl2).toFixed(2)}×${(+T.ang2).toFixed(0)}°`;
    return `drawn, ${(T.pts || []).length} points`;
  }
  /* self-intersection check of a polyline (O(n^2), small n) */
  function selfCross(P) {
    const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let i = 0; i < P.length - 1; i++) for (let j = i + 2; j < P.length - 1; j++) {
      const a = P[i], b = P[i + 1], c = P[j], d = P[j + 1];
      if (cr(a, b, c) * cr(a, b, d) < 0 && cr(c, d, a) * cr(c, d, b) < 0) return true;
    }
    return false;
  }
  function info(T, t, c) {
    const sp = specOf(T), pr = BS.buildProfile(sp, Math.max(20, 12 * t));
    const v = BS.profVerts(pr, 0.6 * t, 0.6 * t);
    const warn = [];
    if (pr.ext > 0.3 * t) warn.push('Edge modification is larger than 0.3 t: the fine FE mesh covers only 0.25 t around the edge.');
    if (pr.ext > 0.9 * c && c > 0) warn.push('Edge modification is larger than the clearance: expect a large rollover and burr.');
    if (selfCross(v)) warn.push('The outline crosses itself; move the points so the profile runs from the face round to the flank.');
    if (sp.kind === 'custom' && sp.pts.some(p => p[0] > 1e-9 || p[1] < -1e-9)) warn.push('Points outside the tool quadrant were moved onto the face or flank line.');
    let rq = null; try { const s = BS.profileSamples(sp, t); rq = BS.edgeRounding(s.pts, t).r; } catch (e) { }
    return { ext: pr.ext, rfil: pr.rfil, rEq: rq, warn };
  }

  function Editor(canvas, o) {
    this.cv = canvas; this.o = o; this.g = canvas.getContext('2d');
    this.sel = -1; this.hover = -1; this.drag = null; this.view = 'edge';
    const rel = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    canvas.addEventListener('pointerdown', (e) => {
      const st = o.get(), T = st[st.which];
      const [px, py] = rel(e);
      if (T.kind !== 'custom') return;
      const k = this._hit(px, py);
      if (k >= 0) { this.sel = k; this.drag = { k, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); o.select && o.select(k); this.draw(); e.preventDefault(); }
    });
    canvas.addEventListener('pointermove', (e) => {
      const [px, py] = rel(e);
      if (this.drag && this.drag.id === e.pointerId) {
        const st = o.get(), which = st.which, T = st[which];
        const [X, Y] = this._toLocal(px, py, which, st);
        const pts = T.pts.map(p => p.slice()), k = this.drag.k, n = pts.length;
        let x = Math.min(0, X), y = Math.max(0, Y);
        const snap = this._snap();
        x = Math.round(x / snap) * snap; y = Math.round(y / snap) * snap;
        if (n === 1) { x = 0; y = 0; } else if (k === 0) y = 0; else if (k === n - 1) x = 0;
        pts[k][0] = +x.toFixed(4); pts[k][1] = +y.toFixed(4);
        o.change(which, Object.assign({}, T, { pts }), true);
        e.preventDefault();
        return;
      }
      const k = this._hit(px, py); if (k !== this.hover) { this.hover = k; canvas.style.cursor = k >= 0 ? 'grab' : 'default'; this.draw(); }
    });
    const up = (e) => { if (this.drag && this.drag.id === e.pointerId) { this.drag = null; const st = o.get(); o.change(st.which, st[st.which], false); } };
    canvas.addEventListener('pointerup', up); canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('dblclick', (e) => { const [px, py] = rel(e); this.insertAt(px, py); });
    canvas.addEventListener('keydown', (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && this.sel >= 0) { this.removeSel(); e.preventDefault(); }
    });
    new ResizeObserver(() => this.draw()).observe(canvas);
  }
  Editor.prototype._snap = function () { return this.scale > 3000 ? 0.001 : this.scale > 800 ? 0.002 : 0.005; };
  Editor.prototype._frame = function (st) {
    const t = st.t, c = st.c, W = this.cv.clientWidth, H = this.cv.clientHeight;
    let cx, cy, half;
    if (this.view === 'both') { cx = 0.5 * c; cy = 0.5 * t; half = 0.5 * Math.max(t * 1.5, (c + t) * H / W * 1.0); }
    else {
      const T = st[st.which], inf = info(T, t, c);
      let ext = Math.max(inf.ext, 0.02);
      if (T.kind === 'custom') for (const p of T.pts) ext = Math.max(ext, -p[0], p[1]);
      half = Math.max(0.06, Math.min(0.8 * t, 1.9 * ext + 0.03));
      if (st.which === 'punch') { cx = -0.35 * half; cy = t + 0.35 * half; } else { cx = c + 0.35 * half; cy = -0.35 * half; }
    }
    const s = Math.min(W, H) / (2 * half);
    return { cx, cy, s, W, H };
  };
  Editor.prototype._w2s = function (x, y) { const f = this.f; return [f.W / 2 + (x - f.cx) * f.s, f.H / 2 - (y - f.cy) * f.s]; };
  Editor.prototype._s2w = function (px, py) { const f = this.f; return [f.cx + (px - f.W / 2) / f.s, f.cy - (py - f.H / 2) / f.s]; };
  Editor.prototype._toLocal = function (px, py, which, st) { const [x, y] = this._s2w(px, py); return which === 'punch' ? [x, y - st.t] : [st.c - x, -y]; };
  Editor.prototype._toWorld = function (X, Y, which, st) { return which === 'punch' ? [X, st.t + Y] : [st.c - X, -Y]; };
  Editor.prototype._hit = function (px, py) {
    const st = this.o.get(), T = st[st.which]; if (T.kind !== 'custom' || !this.f) return -1;
    let best = -1, bd = 14;
    T.pts.forEach((p, i) => { const [x, y] = this._toWorld(p[0], p[1], st.which, st); const [sx, sy] = this._w2s(x, y); const d = Math.hypot(sx - px, sy - py); if (d < bd) { bd = d; best = i; } });
    return best;
  };
  Editor.prototype.insertAt = function (px, py) {
    const st = this.o.get(), which = st.which, T = st[which]; if (T.kind !== 'custom') return;
    const [X, Y] = this._toLocal(px, py, which, st);
    const pts = T.pts.map(p => p.slice());
    // nearest control segment (or ends)
    let bi = pts.length - 1, bd = Infinity;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy || 1e-12;
      let u = ((X - a[0]) * dx + (Y - a[1]) * dy) / L2; u = Math.max(0, Math.min(1, u));
      const d = Math.hypot(X - a[0] - u * dx, Y - a[1] - u * dy); if (d < bd) { bd = d; bi = i; }
    }
    const np = [+Math.min(0, X).toFixed(4), +Math.max(0, Y).toFixed(4), 0.01];
    if (pts.length === 1) { // single corner: new point becomes a face or flank point
      if (-X > Y) pts.unshift([np[0], 0, np[2]]); else pts.push([0, np[1], np[2]]);
      this.sel = -X > Y ? 0 : pts.length - 1;
    } else { pts.splice(bi + 1, 0, np); this.sel = bi + 1; }
    this.o.change(which, Object.assign({}, T, { pts }), false); this.o.select && this.o.select(this.sel);
  };
  Editor.prototype.addAfterSel = function () {
    const st = this.o.get(), which = st.which, T = st[which]; if (T.kind !== 'custom') return;
    const pts = T.pts.map(p => p.slice()), n = pts.length;
    let i = this.sel >= 0 ? this.sel : Math.floor((n - 1) / 2);
    if (n === 1) { pts.push([0, 0.05, 0.01]); pts[0] = [-0.05, 0, pts[0][2]]; this.sel = 1; }
    else { if (i >= n - 1) i = n - 2; const a = pts[i], b = pts[i + 1]; pts.splice(i + 1, 0, [+(0.5 * (a[0] + b[0])).toFixed(4), +(0.5 * (a[1] + b[1])).toFixed(4), 0.01]); this.sel = i + 1; }
    this.o.change(which, Object.assign({}, T, { pts }), false); this.o.select && this.o.select(this.sel);
  };
  Editor.prototype.removeSel = function () {
    const st = this.o.get(), which = st.which, T = st[which]; if (T.kind !== 'custom' || this.sel < 0 || T.pts.length <= 1) return;
    const pts = T.pts.map(p => p.slice()); pts.splice(this.sel, 1);
    if (pts.length === 1) { pts[0][0] = 0; pts[0][1] = 0; }
    pts[0][1] = 0; pts[pts.length - 1][0] = 0;
    this.sel = Math.min(this.sel, pts.length - 1);
    this.o.change(which, Object.assign({}, T, { pts }), false); this.o.select && this.o.select(this.sel);
  };
  Editor.prototype.draw = function () {
    const cv = this.cv, g = this.g, W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const st = this.o.get(), t = st.t, c = st.c;
    this.f = this._frame(st); this.scale = this.f.s;
    const C = { bg: css('--bg'), ink: css('--ink'), mute: css('--mute'), line: css('--line'), blue: css('--blue'), hot: css('--hot'), panel: css('--panel') };
    g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
    // grid
    const [x0, y1] = this._s2w(0, 0), [x1, y0] = this._s2w(W, H);
    const span = (x1 - x0), raw = span / 8, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw);
    g.lineWidth = 1; g.strokeStyle = C.line; g.fillStyle = C.mute; g.font = '11px Inter, system-ui, sans-serif';
    for (let x = Math.ceil(x0 / step) * step; x <= x1; x += step) { const [sx] = this._w2s(x, 0); g.beginPath(); g.moveTo(sx + 0.5, 0); g.lineTo(sx + 0.5, H); g.stroke(); }
    for (let y = Math.ceil(y0 / step) * step; y <= y1; y += step) { const [, sy] = this._w2s(0, y); g.beginPath(); g.moveTo(0, sy + 0.5); g.lineTo(W, sy + 0.5); g.stroke(); }
    // sheet
    const [, sTop] = this._w2s(0, t), [, sBot] = this._w2s(0, 0);
    g.fillStyle = 'rgba(91,141,239,0.10)'; g.fillRect(0, sTop, W, sBot - sTop);
    g.setLineDash([6, 4]); g.strokeStyle = 'rgba(91,141,239,0.7)'; g.beginPath(); g.moveTo(0, sTop); g.lineTo(W, sTop); g.moveTo(0, sBot); g.lineTo(W, sBot); g.stroke(); g.setLineDash([]);
    // tools
    const drawTool = (which) => {
      const T = st[which], act = which === st.which;
      const pr = BS.buildProfile(specOf(T), Math.max(20, 12 * t));
      const far = 4 * Math.max(span, t);
      const v = BS.profVerts(pr, far, far);
      g.beginPath();
      v.forEach((p, i) => { const [x, y] = this._toWorld(p[0], p[1], which, st); const [sx, sy] = this._w2s(x, y); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
      const L = v[v.length - 1], F = v[0];
      const corner = this._toWorld(F[0], L[1], which, st), cs = this._w2s(corner[0], corner[1]);
      g.lineTo(cs[0], cs[1]); g.closePath();
      g.fillStyle = act ? 'rgba(150,160,174,0.92)' : 'rgba(150,160,174,0.45)'; g.fill();
      g.lineWidth = act ? 2 : 1.2; g.strokeStyle = act ? C.ink : C.mute; g.stroke();
      // nominal sharp corner
      const o = this._toWorld(0, 0, which, st), os = this._w2s(o[0], o[1]);
      g.strokeStyle = C.mute; g.setLineDash([3, 3]); g.lineWidth = 1;
      const a1 = this._toWorld(-0.6 * span, 0, which, st), a2 = this._toWorld(0, 0.6 * span, which, st);
      const s1 = this._w2s(a1[0], a1[1]), s2 = this._w2s(a2[0], a2[1]);
      g.beginPath(); g.moveTo(s1[0], s1[1]); g.lineTo(os[0], os[1]); g.lineTo(s2[0], s2[1]); g.stroke(); g.setLineDash([]);
      return { os };
    };
    drawTool(st.which === 'punch' ? 'die' : 'punch');
    const A = drawTool(st.which);
    // clearance dimension in the overview
    if (this.view === 'both') {
      const [ax, ay] = this._w2s(0, 0.5 * t), [bx] = this._w2s(c, 0.5 * t);
      g.strokeStyle = C.blue; g.fillStyle = C.blue; g.lineWidth = 1.2; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, ay); g.stroke();
      g.font = '600 12px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(`c = ${c.toFixed(3)} mm`, 0.5 * (ax + bx), ay - 6); g.textAlign = 'left';
    }
    // annotations for the active tool
    const T = st[st.which];
    g.font = '600 12px Inter, system-ui, sans-serif'; g.fillStyle = C.ink;
    if (T.kind === 'custom') {
      // control polygon and handles
      g.strokeStyle = C.blue; g.lineWidth = 1; g.setLineDash([4, 3]); g.beginPath();
      T.pts.forEach((p, i) => { const [x, y] = this._toWorld(p[0], p[1], st.which, st); const [sx, sy] = this._w2s(x, y); if (i) g.lineTo(sx, sy); else g.moveTo(sx, sy); });
      g.stroke(); g.setLineDash([]);
      T.pts.forEach((p, i) => {
        const [x, y] = this._toWorld(p[0], p[1], st.which, st); const [sx, sy] = this._w2s(x, y);
        const on = i === this.sel, hv = i === this.hover;
        if (on && p[2] > 0) { g.strokeStyle = 'rgba(204,59,27,0.5)'; g.beginPath(); g.arc(sx, sy, p[2] * this.f.s, 0, 2 * Math.PI); g.stroke(); }
        g.beginPath(); g.arc(sx, sy, on || hv ? 8 : 6, 0, 2 * Math.PI); g.fillStyle = on ? C.hot : C.blue; g.fill(); g.lineWidth = 2; g.strokeStyle = C.bg; g.stroke();
        g.fillStyle = C.ink; g.fillText(String(i + 1), sx + 10, sy - 8);
      });
    } else {
      const inf = info(T, t, c);
      const txt = label(T) + (inf.rEq ? ` · equivalent radius ${(inf.rEq * 1000).toFixed(0)} µm` : '');
      const tw2 = g.measureText(txt).width; g.fillStyle = C.bg; g.globalAlpha = 0.75; g.fillRect(6, 26, tw2 + 12, 19); g.globalAlpha = 1; g.fillStyle = C.ink;
      g.fillText(txt, 12, 39);
    }
    // scale bar
    const sb = step, [bx0, by0] = [W - 20 - sb * this.f.s, 22];
    g.strokeStyle = C.ink; g.lineWidth = 2; g.beginPath(); g.moveTo(bx0, by0); g.lineTo(W - 20, by0); g.stroke();
    g.font = '12px Inter, system-ui, sans-serif'; g.fillStyle = C.ink; g.textAlign = 'right';
    g.fillText(sb >= 0.1 ? `${sb} mm` : `${Math.round(sb * 1000)} µm`, W - 20, by0 + 16); g.textAlign = 'left';
    const ttl = st.which === 'punch' ? 'Punch (above), sheet, die (below)' : 'Die (below), sheet, punch (above)';
    g.font = '12px Inter, system-ui, sans-serif'; const tw = g.measureText(ttl).width;
    g.fillStyle = C.bg; g.globalAlpha = 0.75; g.fillRect(6, 5, tw + 12, 19); g.globalAlpha = 1;
    g.fillStyle = C.ink; g.fillText(ttl, 12, 18);
  };
  return { Editor, specOf, toPoints, label, info, KINDS };
})();
