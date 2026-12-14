/* ===== Small SVG chart helpers ===== */
var CH = (function () {
  const esc = (s) => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function ticks(lo, hi, n) {
    const span = hi - lo || 1, raw = span / Math.max(1, n), mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 2.5, 5, 10].map(k => k * mag).find(k => k >= raw) || raw;
    const out = []; for (let v = Math.ceil(lo / st - 1e-9) * st; v <= hi + 1e-9; v += st) out.push(+v.toFixed(10));
    return out;
  }
  const fmt = (v) => Math.abs(v) >= 1000 ? Math.round(v).toLocaleString('en-US') : Math.abs(v) >= 10 ? (+v.toFixed(1)).toString() : (+v.toFixed(2)).toString();
  const observers = new WeakMap();
  /* cfg: series [{x,y,color,w,dash,label,area}], xl, yl, xmin..., marks [{x,label,color}], band [{x0,x1,color}] */
  function line(el, cfg) {
    el.__cfg = cfg;
    const draw = () => {
      const c = el.__cfg; if (!c) return;
      const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
      const small = W < 420;
      const m = { l: small ? 44 : 54, r: 14, t: 12, b: 38 };
      const all = c.series.filter(s => s.x && s.x.length);
      let xmin = c.xmin, xmax = c.xmax, ymin = c.ymin, ymax = c.ymax;
      if (xmin == null) xmin = Math.min(...all.map(s => Math.min(...s.x)));
      if (xmax == null) xmax = Math.max(...all.map(s => Math.max(...s.x)));
      if (ymin == null) ymin = Math.min(0, ...all.map(s => Math.min(...s.y)));
      if (ymax == null) ymax = Math.max(...all.map(s => Math.max(...s.y))) * 1.08;
      if (!(xmax > xmin)) xmax = xmin + 1; if (!(ymax > ymin)) ymax = ymin + 1;
      const X = (v) => m.l + (v - xmin) / (xmax - xmin) * (W - m.l - m.r), Y = (v) => H - m.b - (v - ymin) / (ymax - ymin) * (H - m.t - m.b);
      let s = '';
      const yt = ticks(ymin, ymax, small ? 4 : 5), xt = ticks(xmin, xmax, small ? 4 : 7);
      for (const v of yt) s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(v)}" y2="${Y(v)}" class="gl"/><text x="${m.l - 6}" y="${Y(v) + 4}" text-anchor="end" class="tk">${fmt(v)}</text>`;
      for (const v of xt) s += `<text x="${X(v)}" y="${H - m.b + 16}" text-anchor="middle" class="tk">${fmt(v)}</text>`;
      s += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(Math.max(ymin, 0))}" y2="${Y(Math.max(ymin, 0))}" class="ax"/>`;
      for (const b of (c.band || [])) s += `<rect x="${X(b.x0)}" y="${m.t}" width="${Math.max(0, X(b.x1) - X(b.x0))}" height="${H - m.t - m.b}" fill="${b.color}" opacity="0.13"/>`;
      for (const se of all) {
        let d = '';
        for (let i = 0; i < se.x.length; i++) { const x = X(Math.min(xmax, Math.max(xmin, se.x[i]))), y = Y(Math.min(ymax, Math.max(ymin, se.y[i]))); d += (i ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
        if (se.area) s += `<path d="${d}L${X(se.x[se.x.length - 1]).toFixed(1)} ${Y(Math.max(ymin, 0))}L${X(se.x[0]).toFixed(1)} ${Y(Math.max(ymin, 0))}Z" fill="${se.color}" opacity="0.14"/>`;
        s += `<path d="${d}" fill="none" stroke="${se.color}" stroke-width="${se.w || 2}" ${se.dash ? `stroke-dasharray="${se.dash}"` : ''} stroke-linejoin="round"/>`;
      }
      let lastX = -1e9, lvl = 0;
      for (const mk of (c.marks || []).slice().sort((a, b) => a.x - b.x)) {
        if (mk.x < xmin || mk.x > xmax) continue;
        const xx = X(mk.x); lvl = xx - lastX < 90 ? lvl + 1 : 0; lastX = xx;
        s += `<line x1="${xx}" x2="${xx}" y1="${m.t}" y2="${H - m.b}" stroke="${mk.color || 'currentColor'}" stroke-dasharray="3 3" opacity="0.7"/>`;
        if (mk.label && !small) { const right = xx > W - m.r - 90; s += `<text x="${right ? xx - 4 : xx + 4}" y="${m.t + 11 + 15 * lvl}" text-anchor="${right ? 'end' : 'start'}" class="mk">${esc(mk.label)}</text>`; }
      }
      for (const pt of (c.points || [])) s += `<circle cx="${X(pt.x)}" cy="${Y(pt.y)}" r="${pt.r || 4}" fill="${pt.color}" stroke="var(--bg)" stroke-width="1.5"/>`;
      if (c.xl) s += `<text x="${(m.l + W - m.r) / 2}" y="${H - 6}" text-anchor="middle" class="al">${esc(c.xl)}</text>`;
      if (c.yl) s += `<text x="12" y="${(m.t + H - m.b) / 2}" text-anchor="middle" class="al" transform="rotate(-90 12 ${(m.t + H - m.b) / 2})">${esc(c.yl)}</text>`;
      // end labels for series
      for (const se of all) { if (!se.label || small) continue; const i = se.x.length - 1; const yy = Y(Math.min(ymax, Math.max(ymin, se.y[i]))); s += `<text x="${Math.min(W - m.r - 2, X(se.x[i]))}" y="${yy - 6}" text-anchor="end" class="sl" fill="${se.color}">${esc(se.label)}</text>`; }
      el.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(c.aria || 'chart')}">${s}</svg>`;
    };
    if (!observers.has(el)) { const ro = new ResizeObserver(() => draw()); ro.observe(el); observers.set(el, ro); }
    draw();
  }
  /* heatmap: rows (y values) x cols (x values) */
  function heat(el, cfg) {
    const { xs, ys, val, fmtV, xl, yl, best, lo, hi, invert, rowNorm } = cfg;
    const vals = val.flat().filter(v => v != null && isFinite(v));
    const mn0 = lo != null ? lo : Math.min(...vals), mx0 = hi != null ? hi : Math.max(...vals);
    const isBest = (i, j) => Array.isArray(best) && best.some(b => Array.isArray(b) ? (b[0] === i && b[1] === j) : false);
    let h = `<div class="hm" style="grid-template-columns:auto repeat(${xs.length},minmax(0,1fr))"><div class="hc hh">${esc(yl)} \\ ${esc(xl)}</div>`;
    for (const x of xs) h += `<div class="hc hh">${esc(x)}</div>`;
    ys.forEach((y, j) => {
      h += `<div class="hc hy">${esc(y)}</div>`;
      const rv = val[j].filter(v => v != null && isFinite(v));
      const mn = rowNorm && rv.length ? Math.min(...rv) : mn0, mx = rowNorm && rv.length ? Math.max(...rv) : mx0;
      xs.forEach((x, i) => {
        const v = val[j][i];
        if (v == null || !isFinite(v)) { h += `<div class="hc hv na">–</div>`; return; }
        let u = mx > mn ? (v - mn) / (mx - mn) : 0.5; if (invert) u = 1 - u;
        const c = VIEW.cmap(0.08 + 0.84 * u).map(q => Math.round(q * 255));
        const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
        const isB = isBest(i, j);
        h += `<div class="hc hv${isB ? ' best' : ''}" style="background:rgb(${c})" ><span style="color:${lum > 140 ? '#0b0f14' : '#fff'}">${esc(fmtV(v))}</span></div>`;
      });
    });
    el.innerHTML = h + '</div>';
  }
  return { line, heat, esc, fmt, ticks };
})();
