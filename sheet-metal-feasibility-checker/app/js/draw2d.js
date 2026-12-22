// Flat pattern drawing (SVG at real pixel size). The strip is drawn in stripview.js.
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
