// Closed 2D outlines made of lines and arcs. Tool outlines come out of polygon operations as many
// short chords; here they are turned back into true lines and arcs, offset by the cutting clearance
// and handed to the solid modeller. Material always lies on the left: outlines run counter-clockwise,
// holes clockwise. A segment is { a, b, c?, r?, ccw? }: a line, or an arc when c is given.
import { G } from './geom2d.js';

const TAU = Math.PI * 2;
const hyp = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const wrap = a => ((a % TAU) + TAU) % TAU;

// ---------- making loops ----------
export function polyLoop(P) { return P.map((a, i) => ({ a: [a[0], a[1]], b: [P[(i + 1) % P.length][0], P[(i + 1) % P.length][1]] })); }
export function rectLoop(x0, y0, x1, y1) { return polyLoop([[x0, y0], [x1, y0], [x1, y1], [x0, y1]]); }
export function circleLoop(x, y, r, ccw = true) { return [{ a: [x + r, y], b: [x + r, y], c: [x, y], r, ccw }]; }
export function reverseLoop(L) { return L.slice().reverse().map(s => (s.c ? { a: s.b, b: s.a, c: s.c, r: s.r, ccw: !s.ccw } : { a: s.b, b: s.a })); }
export function roundRect(x0, y0, x1, y1, r) {
  r = Math.min(r, (x1 - x0) / 2 - 1e-3, (y1 - y0) / 2 - 1e-3); if (r <= 1e-3) return rectLoop(x0, y0, x1, y1);
  const A = (cx, cy, a, b) => ({ a, b, c: [cx, cy], r, ccw: true });
  return [{ a: [x0 + r, y0], b: [x1 - r, y0] }, A(x1 - r, y0 + r, [x1 - r, y0], [x1, y0 + r]), { a: [x1, y0 + r], b: [x1, y1 - r] }, A(x1 - r, y1 - r, [x1, y1 - r], [x1 - r, y1]),
    { a: [x1 - r, y1], b: [x0 + r, y1] }, A(x0 + r, y1 - r, [x0 + r, y1], [x0, y1 - r]), { a: [x0, y1 - r], b: [x0, y0 + r] }, A(x0 + r, y0 + r, [x0, y0 + r], [x0 + r, y0])];
}

// ---------- measuring ----------
export function sweep(s) { // signed angle of an arc
  if (!s.c) return 0;
  if (hyp(s.a, s.b) < 1e-9) return s.ccw ? TAU : -TAU;
  const a0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), a1 = Math.atan2(s.b[1] - s.c[1], s.b[0] - s.c[0]);
  return s.ccw ? wrap(a1 - a0) : -wrap(a0 - a1);
}
export function segPts(s, tol = 0.1) { // points from a up to, not including, b
  if (!s.c) return [s.a];
  const sw = sweep(s), n = Math.max(2, Math.ceil(Math.abs(sw) / tol)), a0 = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]); const out = [s.a];
  for (let k = 1; k < n; k++) { const a = a0 + sw * k / n; out.push([s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)]); }
  return out;
}
export function loopPts(L, tol = 0.1) { const out = []; for (const s of L) out.push(...segPts(s, tol)); return out; }
export function loopLength(L) { return L.reduce((q, s) => q + (s.c ? Math.abs(sweep(s)) * s.r : hyp(s.a, s.b)), 0); }
export function loopArea(L) { // exact, arcs included
  let A = 0; for (const s of L) { A += s.a[0] * s.b[1] - s.b[0] * s.a[1]; if (s.c) { const w = sweep(s); A += s.r * s.r * (w - Math.sin(w)); } } return A / 2;
}
export function mapLoop(L, f, flip = false) { // f: rigid 2D map, flip when it mirrors
  const M = L.map(s => (s.c ? { a: f(s.a), b: f(s.b), c: f(s.c), r: s.r, ccw: flip ? !s.ccw : s.ccw } : { a: f(s.a), b: f(s.b) }));
  return flip ? reverseLoop(M) : M;
}
export const moveLoop = (L, dx, dy) => mapLoop(L, p => [p[0] + dx, p[1] + dy]);

// ---------- distance between two outlines on their true arcs ----------
// the point of a line or an arc that is closest to p
function closestOn(s, p) {
  const l = [s.b[0] - s.a[0], s.b[1] - s.a[1]];
  if (!s.c) { const k = l[0] * l[0] + l[1] * l[1], u = k > 0 ? Math.max(0, Math.min(1, ((p[0] - s.a[0]) * l[0] + (p[1] - s.a[1]) * l[1]) / k)) : 0; return [s.a[0] + u * l[0], s.a[1] + u * l[1]]; }
  const w = [p[0] - s.c[0], p[1] - s.c[1]], h = Math.hypot(w[0], w[1]); if (h < 1e-9) return s.a;
  const way = s.ccw ? 1 : -1, from = Math.atan2(s.a[1] - s.c[1], s.a[0] - s.c[0]), arc = q => { const d = (way * (Math.atan2(q[1] - s.c[1], q[0] - s.c[0]) - from)) % (2 * Math.PI); return d < 0 ? d + 2 * Math.PI : d; }, whole = Math.hypot(l[0], l[1]) < 1e-9;
  if (whole || arc(p) <= arc(s.b) + 1e-9) return [s.c[0] + w[0] / h * s.r, s.c[1] + w[1] / h * s.r]; return Math.hypot(p[0] - s.a[0], p[1] - s.a[1]) < Math.hypot(p[0] - s.b[0], p[1] - s.b[1]) ? s.a : s.b;
}
// r: the nearest points { d, a, b } of two outlines drawn with short straight lines. The same on the true arcs, so
// that a slot drawn 1 mm from the edge is not measured as 1.005 mm.
export function trueDistance(A, B, r) {
  if (!A || !B || !(r.d > 1e-6)) return r; const gap = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]), near = (L, p) => { let m = null, d = Infinity; for (const s of L) { const g = gap(closestOn(s, p), p); if (g < d) { d = g; m = s; } } return m; };
  const x = near(A, r.a), y = near(B, r.b); let a = r.a, b = r.b; for (let i = 0; i < 200; i++) { const p = closestOn(x, b), q = closestOn(y, p), still = gap(p, a) + gap(q, b); a = p; b = q; if (still < 1e-9) break; }
  const d = gap(a, b); return Math.abs(d - r.d) < 0.05 ? { ...r, d, a, b } : r;
}

// ---------- chords back to lines and arcs ----------
function circle3(a, b, c) {
  const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = c[0] - a[0], y2 = c[1] - a[1], d = 2 * (x1 * y2 - y1 * x2);
  if (Math.abs(d) < 1e-12) return null;
  const s1 = x1 * x1 + y1 * y1, s2 = x2 * x2 + y2 * y2, ux = (y2 * s1 - y1 * s2) / d, uy = (x1 * s2 - x2 * s1) / d;
  return { c: [a[0] + ux, a[1] + uy], r: Math.hypot(ux, uy), ccw: d > 0 };
}
const turn = (a, b, c) => { const x1 = b[0] - a[0], y1 = b[1] - a[1], x2 = c[0] - b[0], y2 = c[1] - b[1]; return Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2); };

export function fitLoop(P0, tol = 1e-4) {
  // drop doubled points, then points on a straight line
  let P = []; for (const p of P0) { const q = P[P.length - 1]; if (!q || hyp(p, q) > 1e-5) P.push([p[0], p[1]]); }
  while (P.length > 1 && hyp(P[0], P[P.length - 1]) <= 1e-5) P.pop();
  for (let pass = 0; pass < 2; pass++) {
    const Q = []; const n = P.length;
    for (let i = 0; i < n; i++) { const a = Q.length ? Q[Q.length - 1] : P[(i - 1 + n) % n], b = P[i], c = P[(i + 1) % n]; const L = hyp(a, c); const d = L < 1e-12 ? 1 : Math.abs((c[0] - a[0]) * (a[1] - b[1]) - (a[0] - b[0]) * (c[1] - a[1])) / L; if (d > 1e-6 || (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) < 0) Q.push(b); }
    if (Q.length === P.length || Q.length < 3) break; P = Q;
  }
  const n = P.length; if (n < 3) return null;
  const at = i => P[((i % n) + n) % n];
  // whole circle: the points alone do not prove it, because the corners of a rectangle also lie on one
  if (n >= 12) { const f = G.fitCircle(P); if (f && f.err < tol * Math.max(1, f.r) && P.every((p, i) => Math.abs(turn(at(i - 1), p, at(i + 1))) < 0.6 && hyp(p, at(i + 1)) < 0.75 * f.r)) return circleLoop(f.c[0], f.c[1], f.r, G.area(P) > 0); }
  // arcs: runs of points on one circle that turn by small steps the same way. A run is measured by its two
  // ends and its middle, never by neighbouring points, because those sit too close together to give a true radius.
  const small = i => { const w = turn(at(i - 1), at(i), at(i + 1)); return Math.abs(w) > 2e-4 && Math.abs(w) < 0.4 ? Math.sign(w) : 0; };
  // begin at a corner; a slot has none, so there at its longest side, never in the middle of an arc
  let start = -1; for (let i = 0; i < n; i++) if (!small(i)) { start = i; break; } if (start < 0) { let far = 0; for (let i = 0; i < n; i++) { const d = hyp(at(i), at(i + 1)); if (d > far + 1e-9) { far = d; start = i; } } }
  const fits = (b, e) => { // circle through points b … e, or null
    const m = (b + e) >> 1, f = circle3(at(b), at(m), at(e)); if (!f || f.r > 5000) return null; const lim = tol * Math.max(1, f.r / 20);
    for (let j = b + 1; j < e; j++) if (Math.abs(hyp(at(j), f.c) - f.r) >= lim) return null; return f;
  };
  const segs = [], last = start + n; let i = start;
  while (i < last) {
    let arc = null; const sg = small(i + 1);
    // the first chord may be the end of a straight line that touches the arc: try with it, then without it
    for (const b of [i, i + 1]) {
      if (b + 3 > last || !small(b + 1) || small(b + 2) !== small(b + 1)) continue; const way = small(b + 1); let e = b + 2, f = null;
      while (e + 1 <= last && small(e) === way && hyp(at(e), at(e + 1)) < 1.6 * Math.max(...[1, 2].map(k => hyp(at(e - k), at(e - k + 1))))) { const g = (e + 1 - b) < 40 || (e - b) % 8 === 0 || !f || Math.abs(hyp(at(e + 1), f.c) - f.r) >= tol * Math.max(1, f.r / 20) ? fits(b, e + 1) : f; if (!g || (g.ccw ? 1 : -1) !== way) break; f = g; e++; }
      if (!f || e - b < 3) continue; const g = fits(b, e) || f, steps = []; for (let j = b; j < e; j++) steps.push(hyp(at(j), at(j + 1))); const mid = steps.slice().sort((x, y) => x - y)[steps.length >> 1];
      if (steps[0] > 1.6 * mid) continue; // a straight piece
      if (steps.length < 6 && (steps.some(s => s > 0.45 * g.r) || Math.max(...steps) > 1.25 * Math.min(...steps.slice(1, -1)))) continue; // a few straight sides whose corners happen to lie on a circle
      arc = { b, e, c: g.c, r: g.r, ccw: g.ccw, mid }; break;
    }
    if (!arc) { segs.push({ a: at(i), b: at(i + 1) }); i++; continue; }
    // the outer chords may have been cut by another line: their ends sit on the chord, just inside the circle
    const sag = arc.mid * arc.mid / (8 * arc.r) * 1.15 + tol, near = j => { const d = arc.r - hyp(at(j), arc.c); return d > -tol && d < sag; };
    if (arc.b === i + 1 && sg === (arc.ccw ? 1 : -1) && near(i) && hyp(at(i), at(i + 1)) <= arc.mid * 1.05) arc.b = i;
    if (arc.e < last && small(arc.e) === (arc.ccw ? 1 : -1) && near(arc.e + 1) && hyp(at(arc.e), at(arc.e + 1)) <= arc.mid * 1.05) arc.e++;
    let dev = 0; for (let j = arc.b + 1; j < arc.e; j++) dev = Math.max(dev, Math.abs(hyp(at(j), arc.c) - arc.r));
    if (arc.b > i) segs.push({ a: at(i), b: at(arc.b) }); segs.push({ a: at(arc.b), b: arc.e - arc.b >= n ? at(arc.b) : at(arc.e), c: arc.c, r: arc.r, ccw: arc.ccw, free: dev > 2e-5 }); i = arc.e;
  }
  return tidy(snap(smooth(segs)));
}
// direction of travel at the start or the end of a segment
const heading = (s, end) => { const p = end ? s.b : s.a; if (!s.c) { const l = hyp(s.a, s.b) || 1; return [(s.b[0] - s.a[0]) / l, (s.b[1] - s.a[1]) / l]; } const k = s.ccw ? 1 : -1, l = hyp(p, s.c) || 1; return [-(p[1] - s.c[1]) / l * k, (p[0] - s.c[0]) / l * k]; };
// A free curve comes out as arcs that meet at small angles. Pairs of arcs with a shared tangent replace them, so
// the curve stays smooth and can be offset.
function smooth(L) {
  const n = L.length, fr = s => !!(s.c && s.free); if (!L.some(fr)) return L.map(({ free, ...s }) => s);
  const ang = (u, v) => Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])), out = [];
  const T = L.map((s, i) => { const l = L[(i - 1 + n) % n], a = heading(l, true), b = heading(s, false), near = ang(a, b) < (fr(l) && fr(s) ? 0.5 : 0.06); if (!near) return { in: a, out: b }; const m = fr(l) && fr(s) ? [a[0] + b[0], a[1] + b[1]] : fr(l) ? b : a, k = Math.hypot(m[0], m[1]) || 1, u = [m[0] / k, m[1] / k]; return { in: u, out: u }; });
  L.forEach((s, i) => { if (!fr(s)) { const { free, ...q } = s; out.push(q); return; } const B = biarc(s.a, T[i].out, s.b, T[(i + 1) % n].in); if (B) out.push(...B); else { const { free, ...q } = s; out.push(q); } }); return out;
}
function arcFrom(p, t, q) { // leaves p along t and ends in q
  const w = [q[0] - p[0], q[1] - p[1]], h = w[0] * -t[1] + w[1] * t[0], k = (w[0] * w[0] + w[1] * w[1]) / 2; if (Math.abs(h) < 1e-12 || Math.abs(k / h) > 5000) return { a: p, b: q };
  const d = k / h; return { a: p, b: q, c: [p[0] - t[1] * d, p[1] + t[0] * d], r: Math.abs(d), ccw: d > 0 };
}
function biarc(p, t, q, u) {
  const v = [q[0] - p[0], q[1] - p[1]], s = [t[0] + u[0], t[1] + u[1]], vv = v[0] * v[0] + v[1] * v[1], vs = v[0] * s[0] + v[1] * s[1], k = 2 * (1 - t[0] * u[0] - t[1] * u[1]); let d;
  if (k < 1e-9) { const vu = v[0] * u[0] + v[1] * u[1]; if (vu < 1e-9) return null; d = vv / (4 * vu); } else d = (-vs + Math.sqrt(vs * vs + k * vv)) / k;
  if (!(d > 0) || d > 4 * Math.sqrt(vv)) return null; const J = [(p[0] + d * t[0] + q[0] - d * u[0]) / 2, (p[1] + d * t[1] + q[1] - d * u[1]) / 2], A = arcFrom(p, t, J), B = arcFrom(q, [-u[0], -u[1]], J);
  return [A, B.c ? { a: J, b: q, c: B.c, r: B.r, ccw: !B.ccw } : { a: J, b: q }];
}
// drop pieces too short to matter and close the gap they leave
function tidy(L) { const K = L.filter(s => (s.c && hyp(s.a, s.b) < 1e-9) || hyp(s.a, s.b) > 2e-4); if (K.length === L.length || K.length < 2) return L; for (let i = 0; i < K.length; i++) { const s = K[i], q = K[(i + 1) % K.length]; if (hyp(s.b, q.a) > 0) { const m = s.c ? s.b : q.a; s.b = m; q.a = m; } } return K; }
// put shared corners exactly on both neighbours
function snap(L) {
  const n = L.length; if (n < 2) return L;
  for (let i = 0; i < n; i++) {
    const s = L[i], q = L[(i + 1) % n]; if (!s.c && !q.c) continue;
    const off = g => (g.c ? Math.abs(hyp(s.b, g.c) - g.r) : 0);
    if (off(s) < 1e-8 && off(q) < 1e-8) continue;
    // a corner that is already right to a few nanometres is only nudged: at a tangent joint the crossing is ill-defined
    const X = off(s) > 2e-5 || off(q) > 2e-5 ? meet(s, q, s.b) : null; if (X && hyp(X, s.b) < 0.2 * Math.max(1, s.r || 0, q.r || 0)) { s.b = X; q.a = X; }
    else for (const g of [s, q]) if (g.c) { const d = hyp(s.b, g.c); const p = [g.c[0] + (s.b[0] - g.c[0]) * g.r / d, g.c[1] + (s.b[1] - g.c[1]) * g.r / d]; s.b = p; q.a = p; }
  }
  return L;
}
// crossing of the carriers of two segments nearest to p
function meet(s, q, p) {
  const near = L => L.filter(Boolean).sort((a, b) => hyp(a, p) - hyp(b, p))[0] || null;
  const lineLine = (a, u, b, v) => { const d = u[0] * v[1] - u[1] * v[0]; if (Math.abs(d) < 1e-10) return null; const t = ((b[0] - a[0]) * v[1] - (b[1] - a[1]) * v[0]) / d; return [a[0] + u[0] * t, a[1] + u[1] * t]; };
  const dir = g => { const l = hyp(g.a, g.b) || 1; return [(g.b[0] - g.a[0]) / l, (g.b[1] - g.a[1]) / l]; };
  const lineCirc = (a, u, c, r) => { const x = a[0] - c[0], y = a[1] - c[1], b = x * u[0] + y * u[1], k = x * x + y * y - r * r; let D = b * b - k; if (D < 0) { if (D > -1e-6 * r * r) D = 0; else return []; } const w = Math.sqrt(D); return [-b - w, -b + w].map(t => [a[0] + u[0] * t, a[1] + u[1] * t]); };
  if (!s.c && !q.c) return lineLine(s.a, dir(s), q.a, dir(q));
  if (!s.c || !q.c) { const l = s.c ? q : s, k = s.c ? s : q; return near(lineCirc(l.a, dir(l), k.c, k.r)); }
  const dx = q.c[0] - s.c[0], dy = q.c[1] - s.c[1], d = Math.hypot(dx, dy); if (d < 1e-9) return null;
  const a = (s.r * s.r - q.r * q.r + d * d) / (2 * d); let h2 = s.r * s.r - a * a; if (h2 < 0) { if (h2 > -1e-5 * s.r * s.r) h2 = 0; else return null; }
  const h = Math.sqrt(h2), mx = s.c[0] + a * dx / d, my = s.c[1] + a * dy / d;
  return near([[mx - h * dy / d, my + h * dx / d], [mx + h * dy / d, my - h * dx / d]]);
}

// ---------- offsets ----------
// shift every segment to its right by d (outwards for an outline, into the void for a hole) and rejoin
export function offsetLoop(L, d) {
  if (Math.abs(d) < 1e-12) return L;
  if (L.length === 1 && L[0].c) { const s = L[0]; const r = s.r + (s.ccw ? d : -d); return r > 1e-3 ? circleLoop(s.c[0], s.c[1], r, s.ccw) : null; }
  // a short side can shrink to nothing: it is then left out and its neighbours meet instead
  const gone = new Set(); for (let pass = 0; pass <= L.length; pass++) { const back = [], K = joinOffset(L, d, gone, back); if (!back.length) return K; back.forEach(i => gone.add(i)); }
  return null;
}
function joinOffset(L, d, gone, back) {
  const S = [];
  for (const [i, s] of L.entries()) {
    if (gone.has(i)) continue;
    if (s.c) { const r = s.r + (s.ccw ? d : -d); if (r < 1e-3) { S.push({ dead: true, a: s.a, b: s.b }); continue; } const k = p => [s.c[0] + (p[0] - s.c[0]) * r / s.r, s.c[1] + (p[1] - s.c[1]) * r / s.r]; S.push({ a: k(s.a), b: k(s.b), c: s.c, r, ccw: s.ccw }); }
    else { const l = hyp(s.a, s.b); if (l < 1e-9) continue; const nx = (s.b[1] - s.a[1]) / l * d, ny = -(s.b[0] - s.a[0]) / l * d; S.push({ a: [s.a[0] + nx, s.a[1] + ny], b: [s.b[0] + nx, s.b[1] + ny], from: i, way: [s.b[0] - s.a[0], s.b[1] - s.a[1]] }); }
    S[S.length - 1].corner = s.b;
  }
  const K = S.filter(s => !s.dead), extra = []; const n = K.length; if (n < 2) return null;
  for (let i = 0; i < n; i++) {
    const s = K[i], q = K[(i + 1) % n]; if (hyp(s.b, q.a) < 1e-7) { q.a = s.b; continue; }
    const mid = [(s.b[0] + q.a[0]) / 2, (s.b[1] + q.a[1]) / 2]; const X = meet(s, q, mid);
    if (X && hyp(X, mid) < 12 * Math.abs(d) + 1e-6) { s.b = X; q.a = X; continue; }
    // no crossing nearby: round the corner off when the two sides move apart there
    const h0 = heading(s, true), h1 = heading(q, false), left = h0[0] * h1[1] - h0[1] * h1[0] > 0; if (left !== d > 0 || !s.corner || Math.abs(hyp(s.corner, s.b) - Math.abs(d)) > 1e-3 || Math.abs(hyp(s.corner, q.a) - Math.abs(d)) > 1e-3) return null; extra.push([i, { a: s.b, b: q.a, c: s.corner, r: Math.abs(d), ccw: left }]);
  }
  for (const s of K) if (s.way && (s.b[0] - s.a[0]) * s.way[0] + (s.b[1] - s.a[1]) * s.way[1] < 0) back.push(s.from); if (back.length) return null;
  for (const [i, e] of extra.reverse()) K.splice(i + 1, 0, e); for (const s of K) { delete s.corner; delete s.from; delete s.way; }
  // reject an offset that closed up on itself
  const A0 = loopArea(L), A1 = loopArea(K), P = loopLength(L);
  if (A0 * A1 <= 0 || Math.abs(A1 - A0 - d * P) > 0.6 * Math.abs(d) * P + 10 * d * d) return null;
  const M = loopPts(K, 0.2); if (selfCross(M)) return null;
  return tidy(K);
}
// crosses itself, or touches itself: two sides on one line enclose no metal
function selfCross(P) {
  const n = P.length, E = 1e-5; if (n > 700) return false;
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), on = (p, a, b) => { const x = b[0] - a[0], y = b[1] - a[1], k = Math.max(0, Math.min(1, ((p[0] - a[0]) * x + (p[1] - a[1]) * y) / (x * x + y * y || 1))); return Math.abs(p[0] - a[0] - k * x) < E && Math.abs(p[1] - a[1] - k * y) < E; };
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; const c = P[j], d = P[(j + 1) % n];
      if (Math.max(a[0], b[0]) < Math.min(c[0], d[0]) - E || Math.max(c[0], d[0]) < Math.min(a[0], b[0]) - E || Math.max(a[1], b[1]) < Math.min(c[1], d[1]) - E || Math.max(c[1], d[1]) < Math.min(a[1], b[1]) - E) continue;
      if ((cr(a, b, c) * cr(a, b, d) < -1e-12 && cr(c, d, a) * cr(c, d, b) < -1e-12) || on(c, a, b) || on(d, a, b) || on(a, c, d) || on(b, c, d)) return true;
    }
  }
  return false;
}
// offset of any size with rounded corners: the outline joined with a round bar along every edge
export function growPoly(P, d) {
  let S = G.simplify(P, 1e-4); if (G.area(S) < 0) S = S.slice().reverse(); const n = S.length, parts = [[S]], nor = S.map((a, i) => { const b = S[(i + 1) % n], l = hyp(a, b) || 1; return [(b[1] - a[1]) / l * d, -(b[0] - a[0]) / l * d]; });
  // a strip along every side, and a rounded corner between two strips where the outline turns outwards
  for (let i = 0; i < n; i++) {
    const a = S[i], b = S[(i + 1) % n], q = nor[i], r = nor[(i + 1) % n]; if (hyp(a, b) < 1e-6) continue; parts.push([[a, [a[0] + q[0], a[1] + q[1]], [b[0] + q[0], b[1] + q[1]], b]]);
    const w = Math.atan2(q[0] * r[1] - q[1] * r[0], q[0] * r[0] + q[1] * r[1]); if (w < 1e-4) continue; const m = Math.max(1, Math.ceil(w / (TAU / 24))), a0 = Math.atan2(q[1], q[0]); parts.push([[b, [b[0] + q[0], b[1] + q[1]], ...Array.from({ length: m - 1 }, (_, k) => [b[0] + d * Math.cos(a0 + w * (k + 1) / m), b[1] + d * Math.sin(a0 + w * (k + 1) / m)]), [b[0] + r[0], b[1] + r[1]]]]);
  }
  const u = union(parts); return u.length ? u.sort((a, b) => Math.abs(G.area(b[0])) - Math.abs(G.area(a[0])))[0][0] : P;
}
export function growLoop(L, d) { return offsetLoop(L, d) || fitLoop(growPoly(loopPts(L, 0.15), d), 2e-3); }

// ---------- polygon operations (polygon-clipping) ----------
const rd = P => P.map(p => [Math.round(p[0] * 1e6) / 1e6, Math.round(p[1] * 1e6) / 1e6]);
// a spike goes out and comes back on the same line: it holds no metal, only a corner that no tool could cut
// also when the way back lies a rounding error beside the way out
const apart = P => P.filter((p, j) => { const q = P[(j - 1 + P.length) % P.length]; return Math.abs(p[0] - q[0]) > 2e-5 || Math.abs(p[1] - q[1]) > 2e-5; });
const spikes = P => { let Q = apart(P); for (let k = 0; k < 40 && Q.length > 3; k++) { const n = Q.length, i = Q.findIndex((b, j) => { const a = Q[(j - 1 + n) % n], c = Q[(j + 1) % n], w = Math.abs(turn(a, b, c)); return w > Math.PI - 2e-3; }); if (i < 0) break; Q = apart(Q.filter((_, j) => j !== i)); } return Q.length < 3 ? P : Q; };
const open = r => { const q = r.map(p => [p[0], p[1]]); if (q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1]) q.pop(); return q; };
function run(op, A, B) {
  const pc = globalThis.polygonClipping; const jig = (M, e) => M.map(pg => pg.map(r => r.map((p, i) => [p[0] + e * Math.sin(i * 7.3 + 1), p[1] + e * Math.cos(i * 5.1 + 2)])));
  const a = A.map(pg => pg.map(rd)), b = B.map(pg => pg.map(rd));
  for (const e of [0, 2e-6, 1e-5]) { try { const res = op === 'union' ? pc.union(...(e ? jig(a, e) : a).map(pg => [pg])) : pc[op](a, e ? jig(b, e) : b); return res.map(pg => pg.map((r, i) => { const q = spikes(open(r)); if ((G.area(q) > 0) !== (i === 0)) q.reverse(); return q; })); } catch (err) { /* try again with a tiny shift */ } }
  return op === 'intersection' ? [] : a;
}
export const union = polys => (polys.length ? run('union', polys, []) : []);
export const difference = (A, B) => (B.length ? run('difference', A, B) : A);
export const intersection = (A, B) => (A.length && B.length ? run('intersection', A, B) : []);

// outline made smaller all round by d; corners that vanish are cut away
export function shrink(L, d) {
  const o = offsetLoop(L, -d); if (o) return o; const P = loopPts(L, 0.1), bars = [], disc = c => Array.from({ length: 16 }, (_, i) => [c[0] + d * Math.cos(TAU * i / 16), c[1] + d * Math.sin(TAU * i / 16)]);
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length], l = hyp(a, b); if (l < 1e-7) continue; const nx = (b[1] - a[1]) / l * d, ny = -(b[0] - a[0]) / l * d; bars.push([[[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]], [disc(a)]); }
  const g = difference([[P]], bars).sort((a, b) => Math.abs(G.area(b[0])) - Math.abs(G.area(a[0])))[0]; return g ? fitLoop(G.area(g[0]) < 0 ? g[0].slice().reverse() : g[0], 1e-3) : null;
}
