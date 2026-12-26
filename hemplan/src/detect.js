// Wall detection from a (cleaned-up) floor-plan picture.
// Works on solid (filled) wall drawings, which is what most Swedish rental and broker plans use.
//  1. dark bars of wall thickness are traced along rows and columns, with their exact faces
//  2. bars in line are chained; what is drawn in a gap decides window, door (with swing) or opening
//  3. ends are joined at corners and T-junctions
//  4. rooms are found; wall stubs that belong to the neighbours (no room on either side) are dropped
// No scale is needed: a first guess comes from the size of the drawing, then from the door widths.
// Everything is returned in picture pixels.
import { analyzeFloor } from './geom.js';
import { wallLevel, evenOut, preparePlan } from './prepare.js';

const DOOR_M = 0.86;                                          // usual door leaf on Swedish plans
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const median = (l) => { if (!l.length) return 0; const s = [...l].sort((a, b) => a - b), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

function toGray(img) {
  const n = img.width * img.height, g = new Uint8Array(n), d = img.data;
  for (let i = 0, k = 0; i < n; i++, k += 4) g[i] = (d[k] * 77 + d[k + 1] * 150 + d[k + 2] * 29) >> 8;
  return g;
}
function runLengths(dark, W, H) {
  const hr = new Uint16Array(W * H), vr = new Uint16Array(W * H);
  for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (!dark[y * W + x]) { x++; continue; } let e = x; while (e < W && dark[y * W + e]) e++; for (let k = x; k < e; k++) hr[y * W + k] = e - x; x = e; } }
  for (let x = 0; x < W; x++) { let y = 0; while (y < H) { if (!dark[y * W + x]) { y++; continue; } let e = y; while (e < H && dark[e * W + x]) e++; for (let k = y; k < e; k++) vr[k * W + x] = e - y; y = e; } }
  return [hr, vr];
}

// ------------------------------------------------------------------ one pass at a given scale (metres per pixel)
function detectPass(g, W, H, s, roi) {
  const N = W * H, [rx0, ry0, rx1, ry1] = roi;
  const m = (metres) => metres / s;                          // metres -> pixels
  // ---- wall black: typical tone of thick dark strokes, then a level a third of the way up to paper
  const t0 = wallLevel(g), d0 = new Uint8Array(N);
  for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) if (g[y * W + x] < t0) d0[y * W + x] = 1;
  let [hr, vr] = runLengths(d0, W, H);
  const hist = new Uint32Array(256); let cnt = 0;
  for (let i = 0; i < N; i++) if (d0[i] && Math.min(hr[i], vr[i]) >= Math.max(3, m(0.06)) && Math.max(hr[i], vr[i]) >= m(0.4)) { hist[g[i]]++; cnt++; }
  let black = 40; if (cnt) { let c = 0; for (black = 0; black < 255 && c < cnt / 2; black++) c += hist[black]; }
  const thr = clamp(black + 0.36 * (250 - black), 70, 165);
  const raw = new Uint8Array(N);
  for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) if (g[y * W + x] < thr) raw[y * W + x] = 1;
  // close hairline gaps inside walls (joint lines, screen patterns)
  const dark = raw.slice();
  for (let y = ry0 + 2; y < ry1 - 2; y++) for (let x = rx0 + 2; x < rx1 - 2; x++) { const k = y * W + x; if (!raw[k] && ((raw[k - 1] && (raw[k + 1] || raw[k + 2])) || (raw[k - W] && (raw[k + W] || raw[k + 2 * W])) || (raw[k - 2] && raw[k + 1]) || (raw[k - 2 * W] && raw[k + W])) && g[k] < thr + 45) dark[k] = 1; }
  // ---- drop lettering and symbols: small shapes made of thin strokes
  [hr, vr] = runLengths(dark, W, H);
  const lab = new Int32Array(N); let nl = 0;
  for (let i = 0; i < N; i++) {
    if (!dark[i] || lab[i]) continue;
    nl++; const st = [i], pts = []; lab[i] = nl; let x0 = W, x1 = 0, y0 = H, y1 = 0, thick = 0;
    while (st.length) {
      const k = st.pop(), x = k % W, y = (k / W) | 0; pts.push(k); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; thick = Math.max(thick, Math.min(hr[k], vr[k]));
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = Y * W + X; if (dark[q] && !lab[q]) { lab[q] = nl; st.push(q); } }
    }
    const big = Math.max(x1 - x0, y1 - y0) + 1, small = Math.min(x1 - x0, y1 - y0) + 1, fill = pts.length / ((x1 - x0 + 1) * (y1 - y0 + 1));
    let core = 0; for (const k of pts) if (Math.min(hr[k], vr[k]) >= m(0.065) && Math.max(hr[k], vr[k]) >= m(0.22)) core++;
    const piece = (core > pts.length * 0.55 && big > small * 1.5) || (fill > 0.85 && thick >= m(0.07) && big >= m(0.12));
    if ((big < m(0.62) && !piece && (thick < m(0.13) || fill < 0.6)) || small < 2) for (const k of pts) dark[k] = 0;
  }
  [hr, vr] = runLengths(dark, W, H);

  // ---- bars: strokes of wall thickness with straight faces. u runs along the bar, v across.
  const tMin = Math.max(2.4, m(0.045)), tMax = m(0.72);
  const G = (hz, u, v) => { u = Math.round(u); v = Math.round(v); return hz ? (u < 0 || v < 0 || u >= W || v >= H ? 250 : g[v * W + u]) : (u < 0 || v < 0 || u >= H || v >= W ? 250 : g[u * W + v]); };
  const D = (hz, u, v) => { u = Math.round(u); v = Math.round(v); return hz ? (u < 0 || v < 0 || u >= W || v >= H ? 0 : dark[v * W + u]) : (u < 0 || v < 0 || u >= H || v >= W ? 0 : dark[u * W + v]); };
  function traceBars(hz) {
    const nU = hz ? W : H, nV = hz ? H : W, bars = []; let live = [];
    const at = (u, v) => (hz ? dark[v * W + u] : dark[u * W + v]), val = (u, v) => (hz ? g[v * W + u] : g[u * W + v]);
    const end = (c) => {
      const P = c.pts, n = P.length; if (n < Math.max(3, m(0.045))) return;
      const fit = (k) => { let su = 0, sv = 0, suu = 0, suv = 0; for (const p of P) { su += p[0]; sv += p[k]; suu += p[0] * p[0]; suv += p[0] * p[k]; } const den = n * suu - su * su, b = den ? (n * suv - su * sv) / den : 0; return [b, (sv - b * su) / n]; };
      const u0 = P[0][0], u1 = P[n - 1][0] + 1; let k = (fit(1)[0] + fit(2)[0]) / 2;
      if (n < m(0.9) || Math.abs(k) < 0.012 || Math.abs(k) * n < 2.5) k = 0;                              // square unless clearly slanted
      const lo = median(P.map((p) => p[1] - k * p[0])), hi = median(P.map((p) => p[2] - k * p[0]));
      bars.push({ hz, u0, u1, k, lo, hi, t: hi - lo, len: u1 - u0, blob: u1 - u0 < (hi - lo) * 1.15 });
    };
    for (let u = 0; u < nU; u++) {
      const next = []; let v = 0;
      while (v < nV) {
        if (!at(u, v)) { v++; continue; }
        let e = v; while (e < nV && at(u, e)) e++;
        const t = e - v;
        if (t >= tMin && t <= tMax) {
          const f = (o, i) => { if (o < 0 || o >= nV) return 0.5; const a = val(u, o), b = val(u, i); return a > thr && b < thr ? (a - thr) / Math.max(1, a - b) : 0.5; };
          const lo = v - 0.5 + (f(v - 1, v) - 0.5), hi = e - 0.5 - (f(e, e - 1) - 0.5);
          let hit = null;
          for (const c of live) if (!c.used && u - c.last <= 3 && Math.abs(c.lo - lo) <= 1.9 && Math.abs(c.hi - hi) <= 1.9) { hit = c; break; }
          if (hit) { hit.pts.push([u, lo, hi]); hit.lo += (lo - hit.lo) * 0.35; hit.hi += (hi - hit.hi) * 0.35; hit.last = u; hit.used = true; } else next.push({ pts: [[u, lo, hi]], lo, hi, last: u, used: true });
        }
        v = e;
      }
      const keep = []; for (const c of live) { if (u - c.last > 3) end(c); else { c.used = false; keep.push(c); } }
      for (const c of next) { c.used = false; keep.push(c); }
      live = keep;
    }
    live.forEach(end);
    return bars.sort((p, q) => p.u0 - q.u0);
  }
  const bars = [...traceBars(true), ...traceBars(false)];
  const loAt = (b, u) => b.lo + b.k * u, hiAt = (b, u) => b.hi + b.k * u;

  // ---- thin drawn lines: how much darker a pixel row is than the paper on both sides of it, averaged a few pixels along
  const lineMap = (hz) => {
    const out = new Uint8Array(N), av = new Float32Array(N), A = hz ? 1 : W, B = hz ? W : 1, nA = hz ? W : H, nB = hz ? H : W;
    for (let b = 0; b < nB; b++) { let sum = 0; for (let a = 0; a < nA; a++) { sum += g[b * B + a * A]; if (a >= 7) sum -= g[b * B + (a - 7) * A]; if (a >= 6) av[b * B + (a - 3) * A] = sum / 7; } }
    for (let b = 6; b < nB - 6; b++) for (let a = 3; a < nA - 3; a++) { const k = b * B + a * A, u = Math.max(av[k - 3 * B], av[k - 4 * B], av[k - 5 * B]), v = Math.max(av[k + 3 * B], av[k + 4 * B], av[k + 5 * B]), c = Math.min(u, v) - av[k]; out[k] = c > 0 ? c : 0; }
    return out;
  };
  const along = [lineMap(false), lineMap(true)], sumD = new Uint32Array((W + 1) * (H + 1));                 // [vertical lines, horizontal lines]
  for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += g[y * W + x] < 140 ? 1 : 0; sumD[(y + 1) * (W + 1) + x + 1] = sumD[y * (W + 1) + x + 1] + r; } }
  const darkNear = (x, y, r) => { const x0 = Math.max(0, x - r), y0 = Math.max(0, y - r), x1 = Math.min(W, x + r + 1), y1 = Math.min(H, y + r + 1); return sumD[y1 * (W + 1) + x1] - sumD[y0 * (W + 1) + x1] - sumD[y1 * (W + 1) + x0] + sumD[y0 * (W + 1) + x0]; };
  const levels = new Map();
  // contrast a line needs here to count as drawn: well above what the screen pattern around it reaches
  function need(horizontal, x, y) {
    const c = Math.max(8, Math.round(m(0.8))), key = (horizontal ? 1e9 : 0) + ((y / c) | 0) * 1e4 + ((x / c) | 0); if (levels.has(key)) return levels.get(key);
    const map = along[horizontal ? 1 : 0], R = Math.round(m(1.5)), l = [];
    for (let Y = Math.max(6, Math.round(y - R)); Y < Math.min(H - 6, y + R); Y += 3) for (let X = Math.max(6, Math.round(x - R)); X < Math.min(W - 6, x + R); X += 3) if (!darkNear(X, Y, 5)) l.push(map[Y * W + X]);
    l.sort((p, q) => p - q); const v = l.length < 40 ? 17 : clamp(l[Math.floor(l.length * 0.9)] * 1.5 + 4, 17, 60); levels.set(key, v); return v;
  }

  // ---- what is drawn in a gap [g0, g1] between two wall ends, faces v0..v1
  function readGap(hz, g0, g1, v0, v1, k = 0) {
    const w = g1 - g0, uc = (g0 + g1) / 2, vc = (v0 + v1) / 2, F = (u, v) => G(hz, u, v + k * (u - uc));
    let dk = 0, n = 0, tone = 0;
    for (let u = g0 + 1; u < g1 - 1; u++) for (let v = v0 + 1; v <= v1 - 1; v++) { n++; tone += F(u, v); if (D(hz, u, v + k * (u - uc))) dk++; }
    // window lines drawn close together can look dark at low resolution, but never as black as a wall
    if (!n || (dk / n > 0.6 && (w < m(0.4) || tone / n < (black + thr) / 2 + 12))) return { kind: 'solid' };
    if (w < m(0.4)) return { kind: 'small' };
    const C = (horizontal, u, v) => { const x = Math.round(hz ? u : v), y = Math.round(hz ? v : u); return x < 0 || y < 0 || x >= W || y >= H ? 0 : along[horizontal ? 1 : 0][y * W + x]; };
    // thin lines running the whole gap: a window
    const T = need(hz, hz ? uc : vc, hz ? vc : uc), a = g0 + w * 0.12, b = g1 - w * 0.12, cover = [];
    for (let v = Math.floor(v0 - 3); v <= v1 + 3; v++) { let hitC = 0, tot = 0; for (let u = a; u <= b; u += 2) { tot++; const q = v + k * (u - uc); if (Math.max(C(hz, u, q - 1), C(hz, u, q), C(hz, u, q + 1)) > T) hitC++; } cover.push(hitC / Math.max(1, tot)); }
    let lines = 0, inGroup = false;
    for (const c of cover) { if (c >= 0.62) { if (!inGroup) lines++; inGroup = true; } else if (c < 0.4) inGroup = false; }
    // door leaf: a thin line square to the wall at one jamb, and the swing arc to the other jamb
    let leaf = null;
    if (w < m(1.45)) for (const side of [-1, 1]) {
      const face = side > 0 ? v1 : v0, mid = face + side * w * 0.45, TL = need(!hz, hz ? uc : mid, hz ? mid : uc), TA = Math.max(16, (T + TL) * 0.42);
      const arcAt = (h, dirU, q, deg) => {                                                                    // darkest spot across the arc, three pixels along it
        const c = Math.cos((deg * Math.PI) / 180), sn = Math.sin((deg * Math.PI) / 180), f = (r) => { let t = 0; for (const j of [-1.5, 0, 1.5]) t += F(h + dirU * (r * sn + j * c), face + side * (r * c - j * sn)); return t / 3; };
        let mn = 255; for (let d = -2; d <= 2; d++) mn = Math.min(mn, f(q + d)); return Math.min(Math.max(f(q - 6), f(q - 5)), Math.max(f(q + 5), f(q + 6))) - mn;
      };
      for (const hinge of [0, 1]) {
        const dirU = hinge ? -1 : 1, jamb = hinge ? g1 : g0;
        for (let off = -1; off <= w * 0.24; off += 1) {
          // a leaf is a hairline; a dark bar here is another wall
          const h = jamb + dirU * off, slim = (v) => { let n = D(hz, h, v) ? 1 : 0; const lim = Math.max(3, m(0.075)); for (const d of [-1, 1]) for (let i = 1; i <= 9 && D(hz, h + d * i, v); i++) n++; return n < lim; };
          const on = (r) => { const v = face + side * r + k * (h - uc); return !slim(v) ? 0 : Math.max(C(!hz, h - 1, v), C(!hz, h, v), C(!hz, h + 1, v)); }; let ok = 0, tot = 0, bar = 0;
          for (let r = w * 0.14; r <= w * 0.72; r += 1.5) { tot++; if (on(r) > TL) ok++; if (!slim(face + side * r + k * (h - uc))) bar++; }
          if (ok / tot < 0.7 || bar / tot > 0.12) continue;
          // the leaf is as long as the swing is wide: take the radius whose arc is really drawn
          const arcs = []; for (let q = w * 0.62; q <= w * 1.14; q += 1.25) { let hit = 0, na = 0; for (let deg = 12; deg <= 78; deg += 3) { na++; if (arcAt(h, dirU, q, deg) > TA) hit++; } arcs.push([q, hit / na]); }
          const top = arcs.reduce((p, q) => (q[1] > p[1] ? q : p)), best = top[1], near = arcs.filter((q) => q[1] >= best - 0.08 && Math.abs(q[0] - top[0]) < 6), R = near.reduce((q, e) => q + e[0], 0) / near.length;
          if (best < 0.5) continue;
          { let far = 0, n2 = 0; for (let r = R * 0.6; r <= R * 0.94; r += 1.5) { n2++; if (on(r) > TL * 0.85) far++; } if (far / n2 < 0.6) continue; }
          const score = ok / tot + best * 1.5 - off / w; if (!leaf || score > leaf.score) leaf = { side, hinge, R, h, score, arc: best };
        }
      }
    }
    return { kind: leaf ? 'door' : lines >= 1 ? 'window' : 'empty', lines, leaf };
  }

  // ---- chain bars in line; gaps become openings
  const chains = [];
  for (const hz of [true, false]) {
    const list = bars.filter((b) => b.hz === hz), used = new Set();
    const mainFirst = [...list].sort((p, q) => q.len - p.len);
    const over = (p, q, u) => { const lo = Math.max(loAt(p, u), loAt(q, u)), hi = Math.min(hiAt(p, u), hiAt(q, u)); return [lo, hi, (hi - lo) / Math.min(p.t, q.t)]; };
    for (const seed of mainFirst) {
      if (used.has(seed) || seed.blob || seed.len < m(0.3)) continue;
      const c = { hz, parts: [seed], openings: [], u0: seed.u0, u1: seed.u1 }; used.add(seed);
      for (const dir of [1, -1]) {
        for (;;) {
          const tip = dir > 0 ? c.parts[c.parts.length - 1] : c.parts[0], from = dir > 0 ? c.u1 : c.u0;
          let pick = null;
          const cand = list.filter((o) => !used.has(o)).map((o) => ({ o, gap: dir > 0 ? o.u0 - from : from - o.u1 })).filter((q) => q.gap > -3 && q.gap < m(3.4)).sort((p, q) => p.gap - q.gap);
          for (const { o, gap } of cand) {
            const uMid = from + (dir * gap) / 2, ref = !tip.blob || tip === seed ? tip : [...c.parts].sort((p, q) => q.len - p.len)[0], ov = over(ref, o, uMid);
            const k = Math.abs(ref.k) > Math.abs(o.k) ? ref.k : o.k;
            if (ov[2] < 0.55) continue;
            const g0 = dir > 0 ? from : o.u1, g1 = dir > 0 ? o.u0 : from;
            if (gap <= Math.max(3.5, m(0.05))) { pick = { o, kind: 'join' }; break; }
            const r = readGap(hz, g0, g1, ov[0], ov[1], k);
            if (r.kind === 'solid' || (r.kind === 'small' && gap < m(0.12))) { pick = { o, kind: 'join' }; break; }
            if (r.kind === 'small') continue;
            // the far side must be a real wall end: a longer bar, a pier, or a jamb against a crossing wall
            const jamb = o.len >= m(0.3) || (o.t > m(0.12) && o.len >= m(0.05)) || D(hz, dir > 0 ? o.u1 + 2 : o.u0 - 3, (loAt(o, o.u0) + hiAt(o, o.u0)) / 2);
            if (!jamb && !(r.kind === 'door' || (r.kind === 'window' && r.lines >= 2))) continue;
            if (r.kind === 'empty' && gap > m(1.65)) break;                                                   // open plan, not an opening
            pick = { o, kind: 'open', r, g0, g1 }; break;
          }
          if (!pick) break;
          used.add(pick.o); if (dir > 0) { c.parts.push(pick.o); c.u1 = Math.max(c.u1, pick.o.u1); } else { c.parts.unshift(pick.o); c.u0 = Math.min(c.u0, pick.o.u0); }
          if (pick.kind === 'open') c.openings.push({ g0: pick.g0, g1: pick.g1, ...pick.r });
        }
      }
      const dom = c.parts.reduce((p, q) => (q.len > p.len ? q : p));
      c.k = dom.k; c.c = (dom.lo + dom.hi) / 2; c.t = dom.t; c.dom = dom;
      chains.push(c);
    }
  }
  const line = (c, u) => c.c + c.k * u, P2 = (c, u) => (c.hz ? [u, line(c, u)] : [line(c, u), u]);
  const cross = (p, q) => { const u = (q.c + q.k * p.c) / (1 - p.k * q.k); return [u, line(p, u)]; };        // meeting point of a horizontal and a vertical line, in p's (u, v)

  const solidAt = (c, u) => [-0.25, 0, 0.25].every((f) => D(c.hz, u, line(c, u) + f * c.t));
  for (const c of chains) {
    let n = 0; while (n++ < m(0.8) && solidAt(c, c.u1)) c.u1++;
    n = 0; while (n++ < m(0.8) && solidAt(c, c.u0 - 1)) c.u0--;
  }

  // ---- an end that points at a wall across a gap: door or window next to a corner
  for (const c of chains) for (const dir of [1, -1]) {
    const from = dir > 0 ? c.u1 : c.u0, tip = dir > 0 ? c.parts[c.parts.length - 1] : c.parts[0], lo = loAt(tip, from), hi = hiAt(tip, from);
    let best = null;
    for (const o of chains) {
      if (o.hz === c.hz) continue;
      const [u] = cross(c, o), v = line(c, u); if (v < o.u0 - m(0.15) || v > o.u1 + m(0.15)) continue;
      const face = u - (dir * o.t) / 2, gap = (face - from) * dir;
      if (gap < m(0.45) || gap > m(3.0)) continue;
      if (!best || gap < best.gap) best = { o, gap, face };
    }
    if (!best) continue;
    // a corner of two walls facing a third is a corridor; only a loose wall end facing a wall makes an opening
    const corner = chains.some((o) => { if (o.hz === c.hz) return false; const [u] = cross(c, o), v = line(c, u); return Math.abs(u - (from - (dir * o.t) / 2)) < m(0.14) + o.t / 2 && v > o.u0 - m(0.2) && v < o.u1 + m(0.2); });
    const g0 = dir > 0 ? from : best.face, g1 = dir > 0 ? best.face : from, r = readGap(c.hz, g0, g1, lo, hi, c.k);
    if (r.kind === 'door' || (r.kind === 'window' && r.lines >= 2) || (r.kind === 'empty' && !corner && best.gap >= m(0.6) && best.gap <= m(1.25))) { c.openings.push({ g0, g1, ...r }); if (dir > 0) c.u1 = best.face; else c.u0 = best.face; }
  }
  // chains whose bars are nearly all gap are fixtures, not walls
  for (let i = chains.length - 1; i >= 0; i--) { const c = chains[i], solid = c.parts.reduce((q, b) => q + b.len, 0); if (solid < m(0.3) || solid < (c.u1 - c.u0) * 0.22) chains.splice(i, 1); }

  // ---- join ends at corners and T-junctions
  const walls = chains.map((c) => ({ c, a: c.u0, b: c.u1, ja: null, jb: null }));
  const near = m(0.38);
  for (const w of walls) for (const e of ['a', 'b']) {
    let best = null;
    for (const o of walls) {
      if (o.c.hz === w.c.hz) continue;
      const [u] = cross(w.c, o.c), v = line(w.c, u), beyond = e === 'b' ? u - w.b : w.a - u;                  // >0: the wall stops short
      if (beyond > near + o.c.t / 2 || beyond < -(near * 0.6 + o.c.t)) continue;
      const miss = Math.max(0, o.a - v, v - o.b); if (miss > near + w.c.t / 2) continue;
      const d = Math.abs(beyond) + miss; if (!best || d < best.d) best = { o, u, v, d, miss };
    }
    if (!best) continue;
    w[e] = best.u; w['j' + e] = best.o;
    if (best.v < best.o.a) { best.o.a = best.v; best.o.ja = best.o.ja || w; } else if (best.v > best.o.b) { best.o.b = best.v; best.o.jb = best.o.jb || w; }
  }
  return { walls, line, thr };
}

// ------------------------------------------------------------------ walls in pixels, neighbours' stubs dropped, inner faces exact
function finish(res, s) {
  const { walls, line } = res, m = (x) => x / s, pt = (c, u) => (c.hz ? [u, line(c, u)] : [line(c, u), u]);
  const meet = (p, q) => (q.c + q.k * p.c) / (1 - p.k * q.k);                                                  // u on p where q crosses
  let list = walls.map((w) => ({ hz: w.c.hz, c: w.c, a: w.a, b: w.b, t: w.c.t, ja: w.ja, jb: w.jb })).filter((w) => w.b - w.a > m(0.25));
  const byChain = new Map(list.map((w) => [w.c, w]));
  for (const w of list) { w.ja = w.ja && byChain.get(w.ja.c); w.jb = w.jb && byChain.get(w.jb.c); }
  // main connected network only (drops north arrows, legends, scale bars)
  const touch = (p, q) => { if (p.hz === q.hz) return false; const u = meet(p.c, q.c), v = line(p.c, u), sl = m(0.06); return u >= p.a - sl && u <= p.b + sl && v >= q.a - sl && v <= q.b + sl; };
  const comp = new Map(); let groups = [];
  for (const w of list) { if (comp.has(w)) continue; const st = [w], g = []; comp.set(w, g); while (st.length) { const c = st.pop(); g.push(c); for (const o of list) if (!comp.has(o) && touch(c, o)) { comp.set(o, g); st.push(o); } } groups.push(g); }
  const len = (g) => g.reduce((q, w) => q + w.b - w.a, 0), top = Math.max(0, ...groups.map(len));
  const main = groups.find((g) => len(g) === top) || [], mp = main.flatMap((w) => [pt(w.c, w.a), pt(w.c, w.b)]), mb = [0, 1].map((i) => [Math.min(...mp.map((p) => p[i])) - m(0.3), Math.max(...mp.map((p) => p[i])) + m(0.3)]);
  const within = (g) => g.every((w) => [pt(w.c, w.a), pt(w.c, w.b)].every((p) => p[0] >= mb[0][0] && p[0] <= mb[0][1] && p[1] >= mb[1][0] && p[1] <= mb[1][1]));
  groups = groups.filter((g) => g === main || (len(g) >= top * 0.25 && g.some((w) => w.hz) && g.some((w) => !w.hz)) || (len(g) >= m(1) && within(g))); list = groups.flat();
  if (!list.length) return { walls: [], closed: 0 };

  // rooms from the raw network
  const an = analyzeFloor({ walls: list.map((w) => { const a = pt(w.c, w.a), b = pt(w.c, w.b); return { a: [a[0] * s, a[1] * s], b: [b[0] * s, b[1] * s], t: w.t * s, openings: [] }; }) });
  const closed = an.rooms.filter((r) => r.area > 1).reduce((q, r) => q + r.area, 0);
  const xs = list.flatMap((w) => [pt(w.c, w.a), pt(w.c, w.b)]), ext = (i) => Math.max(...xs.map((p) => p[i])) - Math.min(...xs.map((p) => p[i]));
  const trusted = closed > ext(0) * ext(1) * s * s * 0.25;
  const at = (w, u, off) => { const [x, y] = pt(w.c, u); return an.grid.at((w.hz ? x : x + off) * s, (w.hz ? y + off : y) * s); };
  for (const w of list) {
    // cut at junctions, look at both sides of every piece
    const cuts = [{ u: w.a, o: w.ja }, { u: w.b, o: w.jb }];
    for (const o of list) if (o !== w && touch(w, o)) { const u = meet(w.c, o.c); if (u > w.a + m(0.05) && u < w.b - m(0.05)) cuts.push({ u, o }); }
    cuts.sort((p, q) => p.u - q.u);
    let pieces = [];
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1]; if (b.u - a.u < 1) continue;
      const side = (sg) => { let hit = 0, n = 0; for (let f = 0.1; f <= 0.91; f += 0.1) { n++; if (at(w, a.u + (b.u - a.u) * f, sg * (w.t / 2 + m(0.12))) > 0) hit++; } return hit / n > 0.35; };
      pieces.push({ a: a.u, b: b.u, oa: a.o, ob: b.o, neg: side(-1), pos: side(1) });
    }
    w.pieces = pieces;
  }
  // Loose ends with no room on either side are the neighbours' walls. When every long wall borders a room the
  // home is closed and they can be fairly long; otherwise keep all but short stubs, a room may still be open.
  const on = (p) => p.neg || p.pos, open = list.some((w) => w.pieces.some((p) => !on(p) && p.b - p.a > m(2.6))), limit = m(open ? 1.3 : 2.6);
  if (trusted) for (const w of list) {
    for (const end of [0, 1]) {
      const P = w.pieces, order = end ? [...P].reverse() : [...P]; let run = 0, n = 0;
      if (end ? w.jb : w.ja) { const p = order[0]; if (!p || on(p)) continue; const o = end ? w.jb : w.ja; if (o.pieces.some(on) || o.b - o.a > limit) continue; }
      while (n < order.length && !on(order[n])) run += order[n].b - order[n++].a;
      // it has to hang off a wall that does border a room: this one further along, or the one it ends at
      const next = order[n], root = next || (n && (end ? order[n - 1].oa : order[n - 1].ob));
      if (!n || run > limit || !root || (!next && !root.pieces.some(on))) continue;
      w.pieces = end ? P.slice(0, P.length - n) : P.slice(n);
    }
  }
  const looseEnds = list.filter((w) => w.pieces.length && w.pieces.some((p) => !on(p) && p.b - p.a > m(1.3))).length;
  for (const w of list) {
    const pieces = w.pieces;
    // faces per piece from the bars themselves (piers and jambs only when there is nothing longer)
    for (const p of pieces) {
      const span = (b) => Math.min(b.u1, p.b) - Math.max(b.u0, p.a), all = w.c.parts.filter((b) => span(b) > m(0.04)), long = all.filter((b) => !b.blob), seen = long.length ? long : all, mid = (p.a + p.b) / 2;
      const face = (key) => { const l = seen.map((b) => [b[key] + b.k * mid - line(w.c, mid), span(b)]).sort((x, y) => x[0] - y[0]); let half = l.reduce((q, x) => q + x[1], 0) / 2; for (const x of l) { half -= x[1]; if (half <= 0) return x[0]; } return key === 'lo' ? -w.t / 2 : w.t / 2; };
      p.lo = face('lo'); p.hi = face('hi');
    }
    // a wall with rooms on one side only: put the centre line far enough out that every piece keeps its inner face
    w.shift = 0;
    if (pieces.length && pieces.every((p) => p.pos && !p.neg)) w.shift = Math.max(-m(0.25), Math.min(...pieces.map((p) => p.hi - (p.hi - p.lo) / 2)));
    else if (pieces.length && pieces.every((p) => p.neg && !p.pos)) w.shift = Math.min(m(0.25), Math.max(...pieces.map((p) => p.lo + (p.hi - p.lo) / 2)));
  }
  list = list.filter((w) => w.pieces.length);
  for (const w of list) w.c = { ...w.c, c: w.c.c + w.shift };
  const alive = new Set(list), out = [];
  for (const w of list) {
    const P = w.pieces;
    for (const p of P) { p.lo -= w.shift; p.hi -= w.shift; if (p.oa && alive.has(p.oa)) p.a = meet(w.c, p.oa.c); if (p.ob && alive.has(p.ob)) p.b = meet(w.c, p.ob.c); p.t = clamp(p.neg && p.pos ? p.hi - p.lo : p.neg ? -2 * p.lo : p.pos ? 2 * p.hi : w.t, m(0.05), m(0.75)); }
    // join pieces of the same thickness again
    const merged = [];
    for (const p of P) { const q = merged[merged.length - 1]; if (q && (Math.abs(q.t - p.t) < m(0.05) || p.b - p.a < m(0.35) || q.b - q.a < m(0.35))) { if (p.b - p.a > q.b - q.a) q.t = p.t; q.b = p.b; } else merged.push({ ...p }); }
    const stretch = Math.hypot(1, w.c.k);
    for (const p of merged) {
      if (p.b - p.a < m(0.2)) continue;
      out.push({ a: pt(w.c, p.a), b: pt(w.c, p.b), t: p.t / stretch, hz: w.hz, openings: w.c.openings.filter((o) => (o.g0 + o.g1) / 2 > p.a && (o.g0 + o.g1) / 2 < p.b).map((o) => toOpening(o, p.a, stretch, w.hz)) });
    }
  }
  return { walls: out, closed: closed / (s * s), open: looseEnds > 0 };
}
function toOpening(o, a, stretch, hz) {
  const r = { type: o.kind === 'window' ? 'window' : o.kind === 'door' ? 'door' : 'passage', pos: ((o.g0 + o.g1) / 2 - a) * stretch, w: (o.g1 - o.g0) * stretch };
  // in the plan model +1 is the side of the normal (-dy, dx): below a wall drawn left to right, left of one drawn downwards
  if (o.leaf) { r.hinge = o.leaf.hinge; r.side = hz ? o.leaf.side : -o.leaf.side; r.leaf = o.leaf.R; }
  return r;
}

// Finds walls, openings and a likely scale. Returns picture pixels plus `mpp`, metres per pixel.
export function readPlan(img, opts = {}) {
  const W = img.width, H = img.height, g = evenOut(toGray(img), W, H), roi = opts.roi ? [clamp(Math.floor(opts.roi[0]), 0, W), clamp(Math.floor(opts.roi[1]), 0, H), clamp(Math.ceil(opts.roi[2]), 0, W), clamp(Math.ceil(opts.roi[3]), 0, H)] : [0, 0, W, H];
  let s = opts.mpp || 0, basis = opts.mpp ? 'given' : 'size';
  if (!s) {
    // first guess: the dark strokes span a home of about 65 m²
    const t = wallLevel(g); let x0 = W, y0 = H, x1 = 0, y1 = 0; const d = new Uint8Array(W * H);
    for (let y = roi[1]; y < roi[3]; y++) for (let x = roi[0]; x < roi[2]; x++) if (g[y * W + x] < t) d[y * W + x] = 1;
    const [hr, vr] = runLengths(d, W, H), L = Math.max(roi[2] - roi[0], roi[3] - roi[1]) * 0.045;
    for (let y = roi[1]; y < roi[3]; y++) for (let x = roi[0]; x < roi[2]; x++) { const i = y * W + x; if (d[i] && Math.max(hr[i], vr[i]) > L && Math.min(hr[i], vr[i]) >= 3) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } }
    if (x1 <= x0 || y1 <= y0) return { walls: [], mpp: 0, basis: 'none' };
    s = Math.sqrt(65 / ((x1 - x0) * (y1 - y0)));
  }
  let out = null, doors = [];
  for (let pass = 0; pass < (opts.mpp ? 1 : 3); pass++) {
    const raw = detectPass(g, W, H, s, roi); out = finish(raw, s); out.thr = raw.thr;
    const ops = out.walls.flatMap((w) => w.openings);
    doors = ops.filter((o) => o.type === 'door').map((o) => o.leaf || o.w);
    const from = doors.length ? doors : ops.filter((o) => o.type === 'passage').map((o) => o.w);
    if (opts.mpp || !from.length) break;
    const next = DOOR_M / median(from), change = next / s;
    basis = doors.length ? 'doors' : 'openings';
    if (Math.abs(change - 1) < 0.06) { s = next; break; }
    s = clamp(next, s * 0.55, s * 1.8);
  }
  return { ...out, mpp: s, basis, doors };
}

const solidReading = (r) => { if (r.walls.length < 4) return 0; const p = r.walls.flatMap((w) => [w.a, w.b]), e = (i) => Math.max(...p.map((q) => q[i])) - Math.min(...p.map((q) => q[i])); return (r.closed || 0) / Math.max(1, e(0) * e(1)); };
export function readPhoto(img, opts = {}) {
  if (opts.whole) { const pic = preparePlan(img, { whole: true }); return { pic: pic.image, info: pic.info, ...readPlan(pic.image) }; }
  const pic = preparePlan(img, { inside: true }), first = { pic: pic.image, info: pic.info, ...readPlan(pic.image) };
  if (!pic.info.erased || (pic.info.found && solidReading(first) > 0.5 && first.walls.some((w) => w.openings.length))) return first;
  const pic2 = preparePlan(img), second = { pic: pic2.image, info: pic2.info, ...readPlan(pic2.image) };
  return solidReading(second) > solidReading(first) - (pic.info.found ? 0 : 0.1) ? second : first;
}
