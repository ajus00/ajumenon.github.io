// Names beside the big plates of the die: a thin line from the edge of each plate to a column of names at its right.
// The page draws them as text over the 3D view, the report draws them into its pictures.

// Where the line of each name may end: places on the side of its plate that can be seen, the one furthest to the right on
// the screen first. B: [{ name, lo, hi, on }], the boxes of the plates that are shown; on: the places to try on a part that
// does not fill its box, such as a strip, or on the face of a cut; eye: the camera; project(p): { x, y } on the screen, or null.
// Returns [{ name, x, y, all, row, far, z }]: the first place, all of them, the height the name would like to have, how far
// the plate reaches to the right, and its height in the die.
export function anchors(B, eye, project) {
  // does the line of sight run through this box before it reaches p? 0.3 mm of play for plates that touch
  const covers = (b, p) => { let a = 0, z = 1 - 1e-6; for (let i = 0; i < 3; i++) { const d = p[i] - eye[i], lo = b.lo[i] + 0.3, hi = b.hi[i] - 0.3; if (lo >= hi) return false; if (Math.abs(d) < 1e-9) { if (eye[i] <= lo || eye[i] >= hi) return false; continue; } const s = (lo - eye[i]) / d, t = (hi - eye[i]) / d; a = Math.max(a, Math.min(s, t)); z = Math.min(z, Math.max(s, t)); } return a < z; };
  const mid = [0, 1].map(i => (Math.min(...B.map(b => b.lo[i])) + Math.max(...B.map(b => b.hi[i]))) / 2), out = new Map();
  for (const b of B) {
    const z = (b.lo[2] + b.hi[2]) / 2, at = (i, k) => b.lo[i] + (b.hi[i] - b.lo[i]) * k, rim = [0, 0.25, 0.5, 0.75, 1].flatMap(k => [[at(0, k), b.lo[1], z], [at(0, k), b.hi[1], z], [b.lo[0], at(1, k), z], [b.hi[0], at(1, k), z]]);
    const was = out.get(b.name), all = was ? [...was.all] : [], far = Math.max(was ? was.far : -Infinity, ...rim.map(project).filter(Boolean).map(q => q.x)); let n = 0;
    for (const { p, q } of (b.on || rim).map(p => ({ p, q: project(p) })).filter(o => o.q).sort((a, c) => c.q.x - a.q.x)) { if (n > 24) break; if (all.every(o => Math.hypot(o.x - q.x, o.y - q.y) > 5) && !B.some(o => !(b.on && o === b) && covers(o, p))) { all.push({ x: q.x, y: q.y }); n++; } }
    if (!all.length) continue; all.sort((a, c) => c.x - a.x); const m = project([...mid, z]); out.set(b.name, { name: b.name, ...all[0], all, far, z, row: was ? was.row : m ? m.y : all[0].y });
  }
  return [...out.values()];
}

// places on the edges of a part, from its lines [x, y, z, x, y, z, …], two points a line: every 10 mm on a long one, every 3 mm on an arc
export function places(P) {
  const on = new Map(), add = p => on.set(p.map(x => Math.round(x / 3)).join(), p);
  for (let i = 0; i + 5 < P.length; i += 6) { const a = [P[i], P[i + 1], P[i + 2]], b = [P[i + 3], P[i + 4], P[i + 5]], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / 10) || 1; for (let k = 0; k <= n; k++) add(a.map((x, j) => x + (b[j] - x) * k / n)); }
  return [...on.values()];
}

// the places where these lines go through a cut at c across the axis i
export function crossings(P, i, c) {
  const on = []; for (let k = 0; k + 5 < P.length; k += 6) { const a = P[k + i] - c, b = P[k + 3 + i] - c; if (a !== b && a * b <= 0) on.push([0, 1, 2].map(j => P[k + j] + (P[k + 3 + j] - P[k + j]) * a / (a - b))); }
  return on;
}

// room at the right of a picture that is w wide; a phone has none, there a click on a part tells its name
export const room = w => (w < 480 ? 0 : Math.max(132, 0.17 * w));

// L: [{ name, x, y, all, row, far, z }] on the screen, see above; w and h the size of the picture, wide(name) the width of a name. Returns the same list with tx, ty, the left middle of every name, or nothing when the
// picture has no room for them. The names stand in the order in which the plates lie on each other.
export function column(L, w, h, wide, { gap = 30, reach = 30, top = 8, edge = 10 } = {}) {
  if (!L.length) return []; const most = Math.max(...L.map(q => wide(q.name))); if (!room(w) || L.length * gap > h - top) return [];
  const x = Math.min(w - edge - most, Math.max(...L.map(q => Math.max(q.x, q.far || 0))) + reach), Q = L.map(q => ({ ...q, tx: x, ty: q.y })).sort((a, b) => a.row - b.row || a.y - b.y);
  // of two names at nearly the same height, the one of the upper plate comes first
  for (let i = 1; i < Q.length; i++) if (Q[i].z > Q[i - 1].z && Q[i].row - Q[i - 1].row < gap / 10) [Q[i - 1], Q[i]] = [Q[i], Q[i - 1]];
  // each name stays as close to its plate as its neighbours allow
  for (let k = 0; k < 40; k++) { let moved = false; for (let i = 1; i < Q.length; i++) { const d = gap - (Q[i].ty - Q[i - 1].ty); if (d > 0.05) { Q[i - 1].ty -= d / 2; Q[i].ty += d / 2; moved = true; } } if (!moved) break; }
  const lo = top + gap / 2, hi = h - gap / 2; if (Q[0].ty < lo) { let y = lo; for (const q of Q) { q.ty = Math.max(q.ty, y); y = q.ty + gap; } } if (Q[Q.length - 1].ty > hi) { let y = hi; for (const q of [...Q].reverse()) { q.ty = Math.min(q.ty, y); y = q.ty - gap; } }
  // no line ends on the line or close to the end of another one: such a plate takes its next place that is clear, if there is one near by
  const near = gap / 5, off = (p, a) => { const dx = a.tx - a.x, dy = a.ty - a.y, k = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(p.x - a.x - k * dx, p.y - a.y - k * dy); };
  for (const q of Q) { const rest = Q.filter(o => o !== q); if (rest.some(o => off(q, o) < near)) Object.assign(q, (q.all || []).find(p => Math.hypot(p.x - q.x, p.y - q.y) < 3 * gap && rest.every(o => off(p, o) >= near && off(o, { ...q, ...p }) >= near))); }
  return Q;
}

// text over the 3D view
export class Names {
  constructor(host) { this.el = document.createElement('div'); this.el.className = 'marks names'; this.el.setAttribute('aria-hidden', 'true'); this.el.innerHTML = '<svg></svg>'; this.svg = this.el.firstChild; this.tags = new Map(); host.append(this.el); }
  tag(name) { let b = this.tags.get(name); if (!b) { b = document.createElement('span'); b.className = 'mk bendtag'; b.textContent = name; this.el.append(b); this.tags.set(name, b); b.w = b.offsetWidth; } return b; }
  place(L) {
    const Q = column(L, this.el.clientWidth, this.el.clientHeight, name => this.tag(name).w || (this.tag(name).w = this.tag(name).offsetWidth), { top: 56 }), on = new Set(Q.map(q => q.name)); for (const [name, b] of this.tags) b.hidden = !on.has(name);
    this.svg.innerHTML = Q.map(q => `<g><line x1="${q.x.toFixed(1)}" y1="${q.y.toFixed(1)}" x2="${q.tx.toFixed(1)}" y2="${q.ty.toFixed(1)}"/><circle cx="${q.x.toFixed(1)}" cy="${q.y.toFixed(1)}" r="3"/></g>`).join(''); for (const q of Q) this.tag(q.name).style.translate = `${q.tx.toFixed(1)}px calc(${q.ty.toFixed(1)}px - 50%)`;
  }
}

// the same names drawn into a picture that is already on a canvas
export function letter(g, L, w, h) {
  const px = Math.round(w / 56); g.font = `500 ${px}px -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`; g.textBaseline = 'middle'; const pad = 0.7 * px, Q = column(L, w, h, name => g.measureText(name).width + 2 * pad, { gap: 2.1 * px, reach: 2.4 * px, edge: px });
  g.strokeStyle = '#474b53'; g.lineWidth = px / 12; for (const q of Q) { g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(q.tx, q.ty); g.stroke(); g.beginPath(); g.arc(q.x, q.y, px / 5, 0, 7); g.fillStyle = '#ffffff'; g.fill(); g.stroke(); }
  for (const q of Q) { const b = g.measureText(q.name).width + 2 * pad, k = 0.86 * px; g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(q.tx + k, q.ty - k); g.arcTo(q.tx + b, q.ty - k, q.tx + b, q.ty + k, k); g.arcTo(q.tx + b, q.ty + k, q.tx, q.ty + k, k); g.arcTo(q.tx, q.ty + k, q.tx, q.ty - k, k); g.arcTo(q.tx, q.ty - k, q.tx + b, q.ty - k, k); g.closePath(); g.fill(); g.fillStyle = '#111216'; g.fillText(q.name, q.tx + pad, q.ty); }
}
