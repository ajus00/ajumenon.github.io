// The flat pattern on the stage: SVG at real pixel size, with zoom, bend and hole names, dimensions and the numbers of
// the findings. The strip is drawn in stripview.js.
import { G } from './geom2d.js';
import { esc } from './charts.js';
import { Marks } from './marks.js';

const f1 = x => (Math.round(x * 10) / 10).toString(), f2 = x => (Math.round(x * 100) / 100).toString();
const even = x => { const r = Math.round(x * 10) / 10; return Math.abs(x - r) < 0.02 ? String(r) : f2(x); }, sizeName = h => (h.type === 'round' ? `Ø${even(h.d)}` : `${even(h.w)} × ${even(h.l)}`);

export class FlatView {
  constructor(host, { onPick = null } = {}) {
    this.host = host; this.z = 1; this.pan = [0, 0]; this.svg = document.createElement('div'); host.append(this.svg); this.marks = new Marks(host, onPick); this.pts = new Map();
    this.ro = new ResizeObserver(() => { const w = host.clientWidth, h = host.clientHeight; if (w && (w !== this.w || h !== this.h)) this.draw(); }); this.ro.observe(host);
    host.addEventListener('wheel', e => { if (!this.res) return; e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0016), this.at(e)); }, { passive: false });
    host.addEventListener('pointerdown', e => { if (e.target.closest('.mk')) return; host.setPointerCapture(e.pointerId); this.pts.set(e.pointerId, this.at(e)); });
    host.addEventListener('pointermove', e => {
      if (!this.pts.has(e.pointerId)) return; const was = this.pts.get(e.pointerId), now = this.at(e); if (this.pts.size === 1) { this.pan = [this.pan[0] + now[0] - was[0], this.pan[1] + now[1] - was[1]]; this.draw(); }
      else { const o = [...this.pts].find(([id]) => id !== e.pointerId)[1], a = Math.hypot(was[0] - o[0], was[1] - o[1]), b = Math.hypot(now[0] - o[0], now[1] - o[1]); if (a > 4) this.zoom(b / a, [(now[0] + o[0]) / 2, (now[1] + o[1]) / 2]); } this.pts.set(e.pointerId, now);
    });
    for (const t of ['pointerup', 'pointercancel']) host.addEventListener(t, e => this.pts.delete(e.pointerId));
  }
  at(e) { const r = this.host.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  zoom(k, c) { const z = Math.min(40, Math.max(0.6, this.z * k)), q = z / this.z, m = [this.w / 2 + this.pan[0], this.h / 2 + this.pan[1]]; this.pan = [this.pan[0] + (m[0] - c[0]) * (q - 1), this.pan[1] + (m[1] - c[1]) * (q - 1)]; this.z = z; this.draw(); }
  fit() { this.z = 1; this.pan = [0, 0]; this.draw(); }
  // p: place on the flat pattern, size: what should be visible around it, mm
  focus(p, size) { if (!this.res || !this.s0) return; this.z = Math.min(12, Math.max(1, Math.min(this.w, this.h) / (this.s0 * Math.max(size * 4, 24)))); const s = this.s0 * this.z; this.pan = this.z <= 1.02 ? [0, 0] : [-(p[0] - this.mid[0]) * s, (p[1] - this.mid[1]) * s]; this.draw(); }
  // opt: { issue: shown in colour, ghost: the design before the changes, marks: [{ …, p2 }], sel, nums: name every size }
  set(res, opt = {}) { const fresh = !this.res || this.res.an !== res.an; this.res = res; this.opt = opt; if (fresh) { this.z = 1; this.pan = [0, 0]; } this.marks.set((opt.marks || []).map(q => ({ ...q, at: q.p2 })), opt.sel); this.draw(); }
  draw() {
    const host = this.host, res = this.res; this.w = host.clientWidth; this.h = host.clientHeight; if (!this.w || !this.h || !res) return; const d = res.design, opt = this.opt || {}, outer = d && d.outer && d.outer[0] ? d.outer[0].pts : null; if (!outer || !outer.length) { this.svg.innerHTML = '<p class="vnote">There is no flat pattern for this part.</p>'; this.marks.place(() => null); return; }
    const W = this.w, H = this.h, ghost = opt.ghost && opt.ghost.outer[0] ? opt.ghost : null, b = G.bbox(ghost ? outer.concat(ghost.outer[0].pts) : outer), pad = [Math.min(76, W * 0.12), Math.min(94, H * 0.2)]; this.s0 = Math.min((W - 2 * pad[0]) / b.w, (H - 2 * pad[1]) / b.h); this.mid = [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2];
    const s = this.s0 * this.z, cx = W / 2 + this.pan[0], cy = H / 2 + this.pan[1], X = p => cx + (p[0] - this.mid[0]) * s, Y = p => cy - (p[1] - this.mid[1]) * s, path = P => P.map((p, i) => (i ? 'L' : 'M') + X(p).toFixed(1) + ' ' + Y(p).toFixed(1)).join('') + 'Z', line = (a, c, x) => `<line x1="${X(a).toFixed(1)}" y1="${Y(a).toFixed(1)}" x2="${X(c).toFixed(1)}" y2="${Y(c).toFixed(1)}" ${x}/>`;
    let v = `<svg class="fp" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Flat pattern with bend lines and openings. Scroll or pinch to zoom, drag to move."><defs><marker id="fp-arr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 9 5 0 9z" fill="var(--ink-3)"/></marker></defs>`;
    this.marks.place(p => ({ x: X(p), y: Y(p) }), { x: X(this.mid), y: Y(this.mid) });
    // names look for a place that covers no number, no opening, no other name and no control
    const taken = [], disc = (x, y, r, k) => { if (x > -40 && y > -40 && x < W + 40 && y < H + 40) taken.push({ x, y, r, k }); };
    const row = (a, c, r, k) => { const n = Math.min(90, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / Math.max(8, r))) || 1; for (let i = 0; i <= n; i++) disc(a[0] + (c[0] - a[0]) * i / n, a[1] + (c[1] - a[1]) * i / n, r, k); };
    for (const q of this.marks.items) if (q.p && q.b.style.visibility !== 'hidden') { disc(q.x, q.y, 17, 4); row([q.p.x, q.p.y], [q.x, q.y], 3, 2); }
    for (const h of d.inner) { const q = G.bbox(h.pts), r = Math.min(q.w, q.h) / 2, m = [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2], e = [q.w / 2 - r, q.h / 2 - r]; row([X([m[0] - e[0]]), Y([0, m[1] - e[1]])], [X([m[0] + e[0]]), Y([0, m[1] + e[1]])], r * s + 2, 2); }
    for (const q of d.bends) row([X(q.center[0]), Y(q.center[0])], [X(q.center[1]), Y(q.center[1])], q.BA / 2 * s + 1, 1);
    outer.forEach((p, i) => { const c = outer[(i + 1) % outer.length]; row([X(p), Y(p)], [X(c), Y(c)], 1, 1); });
    for (const x of [30, 70, 110, 135]) disc(x, H - 30, 22, 4); for (const x of [90, 60, 30]) disc(W - x, H - 40, 14, 4);
    const free = list => {
      let best = null;
      for (const q of list) { const c = Math.cos((q.a || 0) * Math.PI / 180), n = Math.sin((q.a || 0) * Math.PI / 180), out = Math.abs(c) * q.hw, up = Math.abs(n) * q.hw; let hits = q.cx - out < 4 || q.cx + out > W - 4 || q.cy - up < 8 || q.cy + up > H - 8 ? 9 : 0; for (const o of taken) { const dx = o.x - q.cx, dy = o.y - q.cy; if (Math.hypot(Math.max(0, Math.abs(dx * c + dy * n) - q.hw), Math.max(0, Math.abs(dy * c - dx * n) - 6)) < o.r) hits += o.k; } if (!best || hits < best.hits) best = { ...q, hits }; if (!hits) break; }
      const e = Math.max(0, best.hw - 7), a = (best.a || 0) * Math.PI / 180; row([best.cx - Math.cos(a) * e, best.cy - Math.sin(a) * e], [best.cx + Math.cos(a) * e, best.cy + Math.sin(a) * e], 8, 4); return best;
    };
    // a name under, over or beside one of the boxes [x0, y0, x1, y1] in pixels
    const beside = (t, boxes) => { const hw = t.length * 3.5, at = []; for (const f of [q => [(q[0] + q[2]) / 2, q[3] + 16], q => [(q[0] + q[2]) / 2, q[1] - 7], q => [q[2] + hw + 7, (q[1] + q[3]) / 2 + 4.5], q => [q[0] - hw - 7, (q[1] + q[3]) / 2 + 4.5]]) for (const q of boxes) { const [x, y] = f(q); at.push({ x, y, a: 0, up: 0, t, hw, cx: x, cy: y - 4.5 }); } return free(at); };
    const shapes = (res.meas && res.meas.shapes) || [], cuts = [...d.inner.map(h => h.pts), ...shapes.flatMap(x => x.cut)];
    v += `<path d="${path(outer)}${cuts.map(path).join('')}" fill="var(--metal-fill)" fill-rule="evenodd" stroke="var(--ink)" stroke-width="1.3" stroke-linejoin="round"/>`; if (ghost) v += `<path d="${path(ghost.outer[0].pts)}${ghost.inner.map(h => path(h.pts)).join('')}" fill="none" stroke="var(--ink-3)" stroke-width="1.1" stroke-dasharray="3 3"/>`;
    // formed shapes: the outline that is pressed, and the slits that are cut first
    for (const x of shapes) { for (const P of x.form) v += `<path d="${path(P)}${cuts.filter(Q => G.inside(G.centroid(Q), P)).map(path).join('')}" fill="var(--bend-fill)" fill-rule="evenodd" stroke="var(--ink-3)" stroke-width=".9"/>`; for (const P of x.slit) v += `<path d="${path(P).slice(0, -1)}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-linejoin="round"/>`; }
    // bends: the zone, its two edges and the middle line
    const text = []; for (const q of d.bends) {
      const zone = [q.entry[0], q.entry[1], q.exit[1], q.exit[0]], up = q.direction === 'up', c = q.center; v += `<path d="${path(zone)}" fill="var(--bend-fill)"/>${line(q.entry[0], q.entry[1], 'stroke="var(--ink-3)" stroke-width=".8"')}${line(q.exit[0], q.exit[1], 'stroke="var(--ink-3)" stroke-width=".8"')}${line(c[0], c[1], `stroke="var(--ink-2)" stroke-width="1.5" stroke-dasharray="${up ? '10 4' : '2 4'}" stroke-linecap="round"`)}`;
      const m = [(c[0][0] + c[1][0]) / 2, (c[0][1] + c[1][1]) / 2], a = Math.atan2(-q.dir[1], q.dir[0]) * 180 / Math.PI, turn = a > 89.5 ? a - 180 : a <= -90.5 ? a + 180 : a, long = `Bend ${q.id + 1}, ${up ? 'up' : 'down'} ${Math.round(q.angle)}°, R ${f1(q.R)}`, room = q.length * s, t = room > long.length * 7 ? long : room > 50 ? `Bend ${q.id + 1}` : String(q.id + 1), hw = t.length * 3.4, off = Math.max(7, q.BA / 2 * s + 5), ta = Math.round(turn), co = Math.cos(ta * Math.PI / 180), si = Math.sin(ta * Math.PI / 180), slack = Math.max(0, room / 2 - hw - 4), at = [];
      for (const side of [-off, off + 10]) for (const k of [0, -0.5, 0.5, -1, 1]) { const u = k * slack, x = X(m) + co * u, y = Y(m) + si * u, v0 = side - 4.5; at.push({ x, y, a: ta, up: side, t, hw, cx: x - si * v0, cy: y + co * v0 }); } text.push(free(at));
    }
    // what the chosen finding is about
    const L = opt.issue ? (opt.issue.wheres && opt.issue.wheres.length ? opt.issue.wheres : [opt.issue.where]).filter(Boolean) : []; for (const w of L) {
      if (w.hole) { const h = d.inner.find(x => x.id === w.hole); if (h) v += `<path d="${path(h.pts)}" fill="color-mix(in srgb,var(--accent) 22%,transparent)" stroke="var(--accent)" stroke-width="2.5"/>`; } if (w.bend != null) { const q = d.bends.find(x => x.id === w.bend); if (q) v += `<path d="${path([q.entry[0], q.entry[1], q.exit[1], q.exit[0]])}" fill="color-mix(in srgb,var(--accent) 22%,transparent)" stroke="var(--accent)" stroke-width="1.8"/>`; }
      if (w.line && w.line[0] && w.line[1]) v += line(w.line[0], w.line[1], 'stroke="var(--accent)" stroke-width="2.5" marker-start="url(#fp-arr)" marker-end="url(#fp-arr)"'); else if (w.p2 && !w.hole && w.bend == null) v += `<circle cx="${X(w.p2).toFixed(1)}" cy="${Y(w.p2).toFixed(1)}" r="13" fill="none" stroke="var(--accent)" stroke-width="2.5"/>`;
    }
    // sizes of the openings, one name for a group
    if (opt.nums && res.meas) {
      const px = P => { const q = G.bbox(P); return [X([q.x0]), Y([0, q.y1]), X([q.x1]), Y([0, q.y0])]; }, by = new Map(), add = (k, name, P) => { const g = by.get(k); if (g) g.P.push(P); else by.set(k, { name, P: [P] }); };
      for (const h of res.meas.holes) { const o = d.inner.find(x => x.id === h.id), P = o ? o.pts : h.w ? [[h.c[0] - h.w / 2, h.c[1] - h.w / 2], [h.c[0] + h.w / 2, h.c[1] + h.w / 2]] : null; if (P) add(sizeName(h) + (h.face ?? ''), sizeName(h), P); }
      for (const x of shapes) { const P = x.form[0] || x.cut[0] || x.slit[0]; if (P) add('shape ' + x.name, x.name, P); }
      for (const { name, P } of by.values()) text.push(beside((P.length > 1 ? `${P.length} × ` : '') + name, P.slice(0, 8).map(px)));
    }
    // outside dimensions and the rolling direction
    const o = G.bbox(outer), yd = Math.min(H - 44, Y([0, o.y0]) + 26), xd = Math.max(24, X([o.x0, 0]) - 24), dim = 'stroke="var(--ink-3)" stroke-width="1" marker-start="url(#fp-arr)" marker-end="url(#fp-arr)"', x0 = X([o.x0, 0]), x1 = X([o.x1, 0]), y0 = Y([0, o.y0]), y1 = Y([0, o.y1]);
    const along = (a, c) => [0.5, 0.3, 0.7, 0.16, 0.84].map(k => a + (c - a) * k), dx = free(along(Math.max(0, x0), Math.min(W, x1)).map(x => ({ cx: x, cy: yd + 13, hw: 30 }))), dy = free(along(Math.max(0, y1), Math.min(H, y0)).map(y => ({ cx: xd - 12, cy: y, hw: 30, a: -90 })));
    v += `<line x1="${x0.toFixed(1)}" y1="${yd.toFixed(1)}" x2="${x1.toFixed(1)}" y2="${yd.toFixed(1)}" ${dim}/><text x="${dx.cx.toFixed(1)}" y="${(yd + 18).toFixed(1)}" text-anchor="middle" class="dim">${f1(o.w)} mm</text><line x1="${xd.toFixed(1)}" y1="${y0.toFixed(1)}" x2="${xd.toFixed(1)}" y2="${y1.toFixed(1)}" ${dim}/><text transform="translate(${(xd - 7).toFixed(1)} ${dy.cy.toFixed(1)}) rotate(-90)" text-anchor="middle" class="dim">${f1(o.h)} mm</text>`;
    if (opt.grain != null) { const a = opt.grain, l = 17, dx = Math.cos(a) * l, dy = -Math.sin(a) * l, px = W - 36, py = H - 40; v += `<line x1="${px - dx}" y1="${py - dy}" x2="${px + dx}" y2="${py + dy}" stroke="var(--ink-3)" stroke-width="1.4" marker-end="url(#fp-arr)" marker-start="url(#fp-arr)"/><text x="${px - 28}" y="${py + 5}" text-anchor="end" class="dim">Grain</text>`; }
    for (const q of text) v += `<text transform="translate(${q.x.toFixed(1)} ${q.y.toFixed(1)})${q.a ? ` rotate(${q.a})` : ''}" y="${q.up ?? -7}" text-anchor="middle" class="bl">${esc(q.t)}</text>`;
    this.svg.innerHTML = v + '</svg>';
  }
}
