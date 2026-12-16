// Flat pattern and strip layout drawings (SVG at real pixel size).
import { G } from './geom2d.js';
import { esc } from './charts.js';

const f1 = x => (Math.round(x * 10) / 10).toString();
const pathOf = (P, X, Y) => P.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p).toFixed(1)).join('') + 'Z';

function observe(host, fn) {
  host._draw = fn;
  if (!host._ro) { host._ro = new ResizeObserver(() => { const w = host.clientWidth; if (w && w !== host._w) { host._w = w; host._draw(); } }); host._ro.observe(host); }
  host._w = host.clientWidth; fn();
}

// ---------- flat pattern ----------
export function drawFlat(host, res, opts = {}) {
  observe(host, () => renderFlat(host, res, opts));
}
function renderFlat(host, res, opts) {
  const d = res.design; const outer = d.outer[0] ? d.outer[0].pts : [];
  if (!outer.length) { host.innerHTML = '<p class="small">No flat pattern for this part.</p>'; return; }
  const ghost = opts.ghost && opts.ghost.outer[0] ? opts.ghost : null;
  const allPts = ghost ? outer.concat(ghost.outer[0].pts) : outer; const bb = G.bbox(allPts);
  const W = Math.max(260, host.clientWidth || 600); const padL = 56, padR = 24, padT = 34, padB = 52;
  const maxH = opts.maxHeight || 460;
  let s = (W - padL - padR) / Math.max(bb.w, 1e-6); if (bb.h * s > maxH) s = maxH / bb.h;
  const H = bb.h * s + padT + padB; const ox = padL + ((W - padL - padR) - bb.w * s) / 2;
  const X = p => ox + (p[0] - bb.x0) * s, Y = p => padT + (bb.y1 - p[1]) * s;
  let svg = `<svg width="${W}" height="${H.toFixed(0)}" viewBox="0 0 ${W} ${H.toFixed(0)}" role="img" aria-label="Flat pattern with bend lines and holes" style="display:block">`;
  svg += `<defs><marker id="fp-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 9 5 0 9z" fill="var(--ink-3)"/></marker></defs>`;
  if (ghost) svg += `<path d="${pathOf(ghost.outer[0].pts, X, Y)}${ghost.inner.map(h => pathOf(h.pts, X, Y)).join('')}" fill="none" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="3 3"/>`;
  svg += `<path d="${pathOf(outer, X, Y)}${d.inner.map(h => pathOf(h.pts, X, Y)).join('')}" fill="var(--metal-fill)" fill-rule="evenodd" stroke="var(--ink)" stroke-width="1.25" stroke-linejoin="round"/>`;
  // bends
  const labels = [];
  for (const b of d.bends) {
    const zone = [b.entry[0], b.entry[1], b.exit[1], b.exit[0]];
    svg += `<path d="${pathOf(zone, X, Y)}" fill="var(--bend-fill)" stroke="none"/>`;
    for (const L of [b.entry, b.exit]) svg += `<line x1="${X(L[0])}" y1="${Y(L[0])}" x2="${X(L[1])}" y2="${Y(L[1])}" stroke="var(--ink-3)" stroke-width="0.75"/>`;
    const c = b.center || [[(b.entry[0][0] + b.exit[0][0]) / 2, (b.entry[0][1] + b.exit[0][1]) / 2], [(b.entry[1][0] + b.exit[1][0]) / 2, (b.entry[1][1] + b.exit[1][1]) / 2]];
    const up = b.direction === 'up';
    svg += `<line x1="${X(c[0])}" y1="${Y(c[0])}" x2="${X(c[1])}" y2="${Y(c[1])}" stroke="var(--ink-2)" stroke-width="1.5" stroke-dasharray="${up ? '10 4' : '2 4'}" stroke-linecap="round"/>`;
    const mid = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2];
    labels.push({ x: X(mid), y: Y(mid), text: `${b.id + 1} ${up ? 'up' : 'down'} ${Math.round(b.angle)}° R${f1(b.R)}`, u: [b.u[0], -b.u[1]] });
  }
  // dimensions
  const ob = G.bbox(outer);
  const yDim = Y([0, ob.y0]) + 26, xDim = X([ob.x0, 0]) - 26;
  svg += `<line x1="${X([ob.x0, 0])}" y1="${yDim}" x2="${X([ob.x1, 0])}" y2="${yDim}" stroke="var(--ink-3)" stroke-width="1" marker-start="url(#fp-arr)" marker-end="url(#fp-arr)"/>`;
  svg += `<text x="${(X([ob.x0, 0]) + X([ob.x1, 0])) / 2}" y="${yDim - 6}" text-anchor="middle" class="dim">${f1(ob.w)}</text>`;
  svg += `<line x1="${xDim}" y1="${Y([0, ob.y0])}" x2="${xDim}" y2="${Y([0, ob.y1])}" stroke="var(--ink-3)" stroke-width="1" marker-start="url(#fp-arr)" marker-end="url(#fp-arr)"/>`;
  svg += `<text x="${xDim - 6}" y="${(Y([0, ob.y0]) + Y([0, ob.y1])) / 2}" text-anchor="middle" class="dim" transform="rotate(-90 ${xDim - 6} ${(Y([0, ob.y0]) + Y([0, ob.y1])) / 2})">${f1(ob.h)}</text>`;
  // rolling direction
  if (res.ctx && res.ctx.rdAngle != null && opts.showRD !== false) {
    const a = res.ctx.rdAngle; const cx = W - 46, cy = 18; const L = 18; const dx = Math.cos(a) * L, dy = -Math.sin(a) * L;
    svg += `<line x1="${cx - dx}" y1="${cy - dy}" x2="${cx + dx}" y2="${cy + dy}" stroke="var(--ink-3)" stroke-width="1.25" marker-end="url(#fp-arr)" marker-start="url(#fp-arr)"/><text x="${cx - 28}" y="${cy + 4}" text-anchor="end" class="dim">Rolling direction</text>`;
  }
  // highlight
  const wh = opts.issue ? (opts.issue.wheres && opts.issue.wheres.length ? opts.issue.wheres : [opts.issue.where]).filter(Boolean) : [];
  for (const w of wh) {
    if (w.hole) { const h = d.inner.find(x => x.id === w.hole); if (h) svg += `<path d="${pathOf(h.pts, X, Y)}" fill="none" stroke="var(--accent)" stroke-width="3"/>`; }
    if (w.bend != null) { const b = d.bends.find(x => x.id === w.bend); if (b) { const zone = [b.entry[0], b.entry[1], b.exit[1], b.exit[0]]; svg += `<path d="${pathOf(zone, X, Y)}" fill="color-mix(in srgb,var(--accent) 22%,transparent)" stroke="var(--accent)" stroke-width="2"/>`; } }
    if (w.line && w.line[0] && w.line[1]) { const [a, b] = w.line; svg += `<line x1="${X(a)}" y1="${Y(a)}" x2="${X(b)}" y2="${Y(b)}" stroke="var(--accent)" stroke-width="2.5"/><circle cx="${X(a)}" cy="${Y(a)}" r="3" fill="var(--accent)"/><circle cx="${X(b)}" cy="${Y(b)}" r="3" fill="var(--accent)"/>`; }
    if (w.p2) svg += `<circle cx="${X(w.p2)}" cy="${Y(w.p2)}" r="14" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
  }
  for (const l of labels) { const off = 14; const lx = l.x + l.u[0] * 0, ly = l.y; svg += `<text x="${lx}" y="${ly - off / 2}" text-anchor="middle" class="bl">${esc(l.text)}</text>`; }
  svg += `</svg>`;
  host.innerHTML = svg;
}

// ---------- strip layout ----------
export function drawStrip(host, res, mode) {
  observe(host, () => renderStrip(host, res, mode));
}
function renderStrip(host, res, mode) {
  const st = res.strips[mode]; const c = st.best; if (!c) { host.innerHTML = ''; return; }
  const t = res.t; const ang = c.deg * Math.PI / 180; const c0 = st.c0;
  const rot = (P, k) => G.rotate(P, ang + (k ? Math.PI : 0), c0);
  const design = res.design; const holes0 = design.inner.map(h => ({ id: h.id, pts: rot(h.pts, 0) })); const holes1 = design.inner.map(h => ({ id: h.id, pts: rot(h.pts, 1) }));
  const bends0 = design.bends.map(b => ({ id: b.id, e: rot([b.entry[0], b.entry[1], b.exit[1], b.exit[0]], 0) }));
  const outer0 = c.poly, outer1 = rot(design.outer[0].pts, 1);
  const isProg = mode === 'prog';
  const e = isProg ? Math.max(1.5 * t, 1.5) : Math.max(1.2 * t, 1); const carrier = isProg ? Math.max(6, 4 * t + 4) : 0;
  const stations = isProg ? res.stations : null; const N = isProg ? stations.length : 5;
  // vertical placement
  let yMin = c.bb.y0, yMax = c.bb.y1;
  if (c.rows.length > 1) { const r = c.rows[1]; const qb = G.bbox(outer1); yMin = Math.min(yMin, qb.y0 + r.dy); yMax = Math.max(yMax, qb.y1 + r.dy); }
  const Wd = (yMax - yMin) + 2 * e + carrier; const yOff = carrier + e - yMin; const xOff = e - c.bb.x0;
  const L = (N - 1) * c.p + c.bb.w + 2 * e + (isProg ? c.p * 0.15 : 0);
  const avail = Math.max(300, host.clientWidth || 800); const minS = 96 / c.p; const s = Math.max(Math.min(avail / (L + (isProg ? c.bb.w * 0.9 : 0)), 2.5), minS);
  const Wpx = Math.ceil((L + (isProg ? c.bb.w + 3 * e : 0)) * s) + 8; const topPad = isProg ? 46 : 14; const Hpx = Math.ceil(Wd * s) + topPad + 34;
  const X = x => 4 + x * s, Y = y => topPad + (Wd - y) * s;
  const P = (pts, dx, dy) => pts.map((p, i) => (i ? 'L' : 'M') + X(p[0] + dx).toFixed(1) + ' ' + Y(p[1] + dy).toFixed(1)).join('') + 'Z';
  let svg = `<svg width="${Wpx}" height="${Hpx}" viewBox="0 0 ${Wpx} ${Hpx}" role="img" aria-label="${isProg ? 'Progressive die strip layout with stations' : 'Blanking strip layout'}" style="display:block">`;
  svg += `<defs><marker id="st-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 1 9 5 0 9z" fill="var(--ink-3)"/></marker></defs>`;
  const stripEnd = isProg ? (N - 1) * c.p + c.bb.w + 2 * e : L;
  svg += `<rect x="${X(0)}" y="${Y(Wd)}" width="${stripEnd * s}" height="${Wd * s}" fill="var(--metal-fill)" stroke="var(--ink-3)" stroke-width="1"/>`;
  if (isProg) svg += `<line x1="${X(0)}" x2="${X(stripEnd)}" y1="${Y(carrier)}" y2="${Y(carrier)}" stroke="var(--ink-3)" stroke-width="0.75" stroke-dasharray="4 4"/>`;
  const drawn = res.ctx && res.ctx.draw;
  for (let k = 0; k < N; k++) {
    const dx = xOff + k * c.p;
    if (!isProg) {
      for (let r = 0; r < c.rows.length; r++) { const row = c.rows[r]; const out = r ? outer1 : outer0; const hs = r ? holes1 : holes0; svg += `<path d="${P(out, dx + row.dx, yOff + row.dy)}${hs.map(h => P(h.pts, dx + row.dx, yOff + row.dy)).join('')}" fill="var(--part-fill)" fill-rule="evenodd" stroke="var(--ink)" stroke-width="1"/>`; }
      continue;
    }
    // progressive: state after station k
    const done = stations.slice(0, k + 1); const pierced = new Set(done.filter(x => x.op === 'pierce' || x.op === 'cam').flatMap(x => x.holes || []));
    const trimmed = done.some(x => x.op === 'trim' || x.op === 'lance'); const formed = new Set(done.filter(x => x.op === 'form' && x.bends).flatMap(x => x.bends));
    const draws = done.filter(x => x.op === 'draw'); const isCut = done.some(x => x.op === 'cut');
    // pilots in the carrier
    const pr = Math.max(1.5, t); svg += `<circle cx="${X(dx + c.bb.x0 + c.bb.w / 2)}" cy="${Y(carrier / 2)}" r="${pr * s}" fill="var(--bg)" stroke="var(--ink-2)" stroke-width="1"/>`;
    const dy = yOff; const hs = holes0.filter(h => pierced.has(h.id) || (drawn && pierced.has(h.id)));
    if (isCut) {
      // gap where the part left, then the finished part after the strip end
      svg += `<path d="${P(outer0, dx, dy)}" fill="var(--bg)" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="3 3"/>`;
      const fx = stripEnd + 1.5 * e - c.bb.x0 + (c.bb.w * 0.05);
      if (drawn) { const cc = [c0[0] + fx, c0[1] + dy]; const R1 = (drawn.flangeD || drawn.d + 2 * t) / 2; svg += `<circle cx="${X(cc[0])}" cy="${Y(cc[1])}" r="${R1 * s}" fill="var(--formed-fill)" stroke="var(--ink)" stroke-width="1.25"/><circle cx="${X(cc[0])}" cy="${Y(cc[1])}" r="${drawn.d / 2 * s}" fill="none" stroke="var(--ink)" stroke-width="1.25"/>`; }
      else {
        svg += `<path d="${P(outer0, fx, dy)}${holes0.map(h => P(h.pts, fx, dy)).join('')}" fill="var(--formed-fill)" fill-rule="evenodd" stroke="var(--ink)" stroke-width="1.25"/>`;
        for (const b of bends0) svg += `<path d="${P(b.e, fx, dy)}" fill="none" stroke="var(--ink-2)" stroke-width="1"/>`;
      }
      svg += `<line x1="${X(stripEnd - 2)}" x2="${X(fx + c.bb.x0) - 6}" y1="${Y(dy + c.bb.y1) - 8}" y2="${Y(dy + c.bb.y1) - 8}" stroke="var(--ink-3)" stroke-width="1.25" marker-end="url(#st-arr)"/>`;
    } else if (trimmed) {
      svg += `<path d="${P(outer0, dx, dy)}" fill="none" stroke="var(--bg)" stroke-width="${Math.max(2, 2 * e * s * 0.6)}" stroke-linejoin="round"/>`;
      const fill = formed.size || draws.length ? 'var(--formed-fill)' : 'var(--part-fill)';
      svg += `<path d="${P(outer0, dx, dy)}${hs.map(h => P(h.pts, dx, dy)).join('')}" fill="${fill}" fill-rule="evenodd" stroke="var(--ink)" stroke-width="1.25"/>`;
      // tab to the carrier
      const tw = Math.max(3, 2 * t) * 1.6; const tx = dx + c.bb.x0 + c.bb.w / 2 - tw / 2; svg += `<rect x="${X(tx)}" y="${Y(dy + c.bb.y0 + 0.5)}" width="${tw * s}" height="${Math.max(1, (dy + c.bb.y0 + 0.5 - carrier) * s)}" fill="var(--metal-fill)" stroke="none"/>`;
      for (const b of bends0) if (formed.has(b.id)) svg += `<path d="${P(b.e, dx, dy)}" fill="var(--bend-fill)" stroke="var(--ink-2)" stroke-width="1"/>`;
      if (draws.length && drawn) { const st2 = drawn.stages[draws.length - 1]; const cc = [c0[0] + dx, c0[1] + dy]; svg += `<circle cx="${X(cc[0])}" cy="${Y(cc[1])}" r="${st2.to / 2 * s}" fill="none" stroke="var(--ink)" stroke-width="1.25"/><circle cx="${X(cc[0])}" cy="${Y(cc[1])}" r="${Math.max(1, (st2.to / 2 - 2 * t)) * s}" fill="none" stroke="var(--ink-3)" stroke-width="1"/>`; }
    } else {
      svg += `<path d="${P(outer0, dx, dy)}" fill="none" stroke="var(--ink-3)" stroke-width="1" stroke-dasharray="4 3"/>`;
      if (hs.length) svg += `<path d="${hs.map(h => P(h.pts, dx, dy)).join('')}" fill="var(--bg)" stroke="var(--ink-2)" stroke-width="1"/>`;
    }
    // station label
    const cx = X(dx + c.bb.x0 + c.bb.w / 2); const nm = stations[k].name;
    svg += `<text x="${cx}" y="${16}" text-anchor="middle" class="sn">${k + 1}</text><text x="${cx}" y="${34}" text-anchor="middle" class="sl">${esc(shortName(nm))}</text>`;
  }
  // feed arrow
  svg += `<line x1="${X(0)}" x2="${X(Math.min(stripEnd, 3 * c.p))}" y1="${Hpx - 12}" y2="${Hpx - 12}" stroke="var(--ink-3)" stroke-width="1.25" marker-end="url(#st-arr)"/><text x="${X(Math.min(stripEnd, 3 * c.p)) + 8}" y="${Hpx - 8}" class="dim">Feed and rolling direction</text>`;
  svg += `</svg>`;
  host.innerHTML = svg;
}
function shortName(n) { return n.replace(/\s*\(.*\)$/, '').replace('Notch and trim outline', 'Trim').replace('Pilots and pierce', 'Pierce').replace('Cut-off and eject', 'Cut-off').replace('Lance carrier', 'Lance').replace('Pierce holes after drawing', 'Pierce').replace('Restrike radii and flange', 'Restrike').replace('Trim flange and cut off', 'Trim, cut-off').replace('Trim rim and cut off', 'Trim, cut-off').replace(/^Form (up|down) bends? /, 'Form $1 ').replace('Pre-form', 'Pre-form').replace('Pierce (second set)', 'Pierce 2').replace('Trim outline (second step)', 'Trim 2').replace('Cam-pierce after forming', 'Cam pierce').replace('Restrike (angle control)', 'Restrike'); }
