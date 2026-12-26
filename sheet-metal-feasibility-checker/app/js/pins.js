// Numbers that tie a picture of the part to the words beside it: on the page, in the report and on the page to sign.
import { G } from './geom2d.js';

export const PIN = 15; // radius on the screen, px
const GAP = 33, REACH = 44, COLOR = { crit: '#c9252b', ask: '#0a5bd3', minor: '#9a4d00', done: '#18794e' }, CLS = { critical: 'crit', major: 'crit', ask: 'ask', minor: 'minor' };

// what carries a number in the files: the accepted changes first, then what is left to decide, in the order of the page
export function pinned(a) {
  const L = a.mods.map(m => ({ cls: 'done', mod: m, where: m.where || null })); for (const c of ['crit', 'ask', 'minor']) for (const i of a.res.issues) if (CLS[i.sev] === c) L.push({ cls: c, issue: i, where: [...(i.wheres || []), i.where].find(w => w && !w.twin) || null }); return L.map((q, k) => ({ ...q, n: k + 1 }));
}

// Where the numbers stand: beside their places and pushed apart. L: [{ p: { x, y } }] gets x and y. mid: the middle of the
// drawing, away from which they move. box: [x0, y0, x1, y1] that holds them. k: 1 on the screen, more in a picture that is
// shown smaller. under(x, y, r): a control that would hide a number there, as [x0, y0, x1, y1].
export function spread(L, mid, box, k = 1, under = () => null) {
  for (const q of L) { let dx = q.p.x - mid.x, dy = q.p.y - mid.y; const d = Math.hypot(dx, dy); if (d < 12 * k) { dx = 0.35; dy = -1; } else { dx /= d; dy /= d; } q.x = q.p.x + dx * REACH * k; q.y = q.p.y + (dy * REACH - 6) * k; }
  for (let i = 0; i < 60; i++) {
    let moved = false; const push = (a, dx, dy, need, half) => { const d = Math.hypot(dx, dy) || 0.01; if (d >= need) return; const f = (need - d) * half; a.x += (dx || 0.01) / d * f; a.y += dy / d * f; moved = true; };
    for (const a of L) { for (const b of L) if (a !== b) push(a, a.x - b.x, a.y - b.y, GAP * k, 0.5); for (const b of L) push(a, a.x - b.p.x, a.y - b.p.y, (a === b ? 32 : 24) * k, 0.8); const x = Math.min(box[2], Math.max(box[0], a.x)), y = Math.min(box[3], Math.max(box[1], a.y)); if (x !== a.x || y !== a.y) { a.x = x; a.y = y; } const c = under(a.x, a.y, PIN + 3); if (c) a.y = c[1] - PIN - 4; }
    if (!moved) break;
  }
}

// the numbers as SVG over a picture of w × h; L: [{ n, cls, p: { x, y }, far }], far: the place lies behind the part
export function pinSvg(L, w, h, mid, k = 2) {
  const e = (PIN + 4) * k, r1 = x => Math.round(x * 10) / 10, Q = L.map(q => ({ ...q })); spread(Q, mid, [e, e, w - e, h - e], k);
  return `${Q.map(q => { const d = Math.hypot(q.p.x - q.x, q.p.y - q.y) || 1, s = PIN * k / d; return `<g stroke="#474b53" stroke-width="${r1(1.3 * k)}"${q.far ? ' opacity=".5"' : ''}><line x1="${r1(q.x + (q.p.x - q.x) * s)}" y1="${r1(q.y + (q.p.y - q.y) * s)}" x2="${r1(q.p.x)}" y2="${r1(q.p.y)}"/><circle cx="${r1(q.p.x)}" cy="${r1(q.p.y)}" r="${r1(3.4 * k)}" fill="#fff"/></g>`; }).join('')}${Q.map(q => `<circle cx="${r1(q.x)}" cy="${r1(q.y)}" r="${r1((PIN - 1) * k)}" fill="${COLOR[q.cls]}" stroke="#fff" stroke-width="${r1(2 * k)}"/><text x="${r1(q.x)}" y="${r1(q.y + 5.3 * k)}" text-anchor="middle" font-size="${r1(15 * k)}" font-weight="600" fill="#fff">${q.n}</text>`).join('')}`;
}

// the place of a finding on the flat pattern, or null
export function flatSpot(w, r) {
  if (!w || !r || !r.ok || !r.meas) return null; if (w.p2) return w.p2; if (w.hole) { const h = r.meas.holes.find(x => x.id === w.hole); if (h) return h.c; } if (w.line && w.line[0] && w.line[1]) return [(w.line[0][0] + w.line[1][0]) / 2, (w.line[0][1] + w.line[1][1]) / 2]; if (w.bend != null) { const b = r.design.bends.find(x => x.id === w.bend); if (b) return [(b.center[0][0] + b.center[1][0]) / 2, (b.center[0][1] + b.center[1][1]) / 2]; } if (w.feature != null) { const x = (r.meas.features || []).find(q => q.id === w.feature); if (x) return x.c; } return null;
}

// the flat pattern with the numbers, for files that are written without a 3D view
export function flatPicture(r, L, { w = 900, h = 600, k = 2 } = {}) {
  if (!r || !r.ok || r.ctx.draw || !r.design.outer[0]) return ''; const d = r.design, b = G.bbox(d.outer[0].pts), s = Math.min(w * 0.78 / b.w, h * 0.72 / b.h), X = p => w / 2 + (p[0] - (b.x0 + b.x1) / 2) * s, Y = p => h / 2 - (p[1] - (b.y0 + b.y1) / 2) * s, path = P => P.map((p, i) => `${i ? 'L' : 'M'}${X(p).toFixed(1)} ${Y(p).toFixed(1)}`).join('') + 'Z', cuts = [...d.inner.map(q => q.pts), ...(r.meas.shapes || []).flatMap(x => x.cut)];
  const pins = L.map(q => { const c = flatSpot(q.where, r); return c && { n: q.n, cls: q.cls, p: { x: X(c), y: Y(c) } }; }).filter(Boolean);
  return `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Flat pattern"><path d="${path(d.outer[0].pts)}${cuts.map(path).join('')}" fill="var(--metal-fill)" fill-rule="evenodd" stroke="var(--ink)" stroke-width="${k}"/>${d.bends.map(q => `<path d="${path([q.entry[0], q.entry[1], q.exit[1], q.exit[0]])}" fill="var(--bend-fill)"/><path d="${path(q.center).slice(0, -1)}" fill="none" stroke="var(--ink-3)" stroke-width="${k}" stroke-dasharray="${8 * k} ${4 * k}"/>`).join('')}${pinSvg(pins, w, h, { x: w / 2, y: h / 2 }, k)}</svg>`;
}
