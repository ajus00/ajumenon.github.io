// Cleans up a picture of a floor plan before the walls are read. Made for phone photos of a screen or
// a sheet of paper and for letterboxed screenshots: finds the drawing in the picture, evens out the
// light, and straightens tilt and perspective so walls run square to the picture.
// Pure functions on {width, height, data} (RGBA), so it runs in the browser and in Node tests.

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

function toGray(data, n) {
  const g = new Uint8Array(n);
  for (let i = 0, k = 0; i < n; i++, k += 4) g[i] = (data[k] * 77 + data[k + 1] * 150 + data[k + 2] * 29) >> 8;
  return g;
}

// area-average downscale of an 8-bit plane
function shrink(g, W, H, k) {
  if (k <= 1.001) return { g, W, H, k: 1 };
  const w = Math.max(1, Math.round(W / k)), h = Math.max(1, Math.round(H / k)), out = new Uint8Array(w * h), kx = W / w, ky = H / h;
  for (let y = 0; y < h; y++) {
    const y0 = Math.floor(y * ky), y1 = Math.max(y0 + 1, Math.min(H, Math.floor((y + 1) * ky)));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * kx), x1 = Math.max(x0 + 1, Math.min(W, Math.floor((x + 1) * kx)));
      let s = 0; for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += g[j * W + i];
      out[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return { g: out, W: w, H: h, k: kx };
}

// rows and columns of one flat tone along the edges: black bars round a screenshot, empty page margins
export function trimFlat(g, W, H) {
  const flat = (n, at) => {
    let s = 0; const st = Math.max(1, Math.floor(n / 400)); let c = 0;
    for (let i = 0; i < n; i += st) { s += at(i); c++; }
    const m = s / c; let off = 0;
    for (let i = 0; i < n; i += st) if (Math.abs(at(i) - m) > 14) off++;
    return off <= c * 0.004;
  };
  let y0 = 0, y1 = H, x0 = 0, x1 = W;
  while (y0 < H && flat(W, (i) => g[y0 * W + i])) y0++;
  if (y0 >= H - 8) return [0, 0, W, H];
  while (y1 > y0 && flat(W, (i) => g[(y1 - 1) * W + i])) y1--;
  while (x0 < W && flat(y1 - y0, (i) => g[(y0 + i) * W + x0])) x0++;
  while (x1 > x0 && flat(y1 - y0, (i) => g[(y0 + i) * W + x1 - 1])) x1--;
  if (x1 - x0 < 40 || y1 - y0 < 40) return [0, 0, W, H];
  // dark bars go completely, light paper keeps a little margin so the drawing never touches the edge
  const pad = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03), light = (k) => g[k] > 110, mx = (x0 + x1) >> 1, my = (y0 + y1) >> 1;
  if (y0 > 0 && light((y0 - 1) * W + mx)) y0 = Math.max(0, y0 - pad);
  if (y1 < H && light(y1 * W + mx)) y1 = Math.min(H, y1 + pad);
  if (x0 > 0 && light(my * W + x0 - 1)) x0 = Math.max(0, x0 - pad);
  if (x1 < W && light(my * W + x1)) x1 = Math.min(W, x1 + pad);
  return [x0, y0, x1, y1];
}

// ---- brightness of the empty paper around every point (coarse grid, read bilinearly)
function paper(planes, W, H) {
  const B = Math.max(6, Math.round(Math.max(W, H) / 100)), bw = Math.ceil(W / B), bh = Math.ceil(H / B), R = 6;
  const grids = planes.map((p) => {
    let gr = new Float32Array(bw * bh);
    const hist = new Uint16Array(256);
    for (let by = 0; by < bh; by++) for (let bx = 0; bx < bw; bx++) {
      hist.fill(0); let n = 0;
      for (let y = by * B; y < Math.min(H, (by + 1) * B); y++) for (let x = bx * B; x < Math.min(W, (bx + 1) * B); x++) { hist[p[y * W + x]]++; n++; }
      let c = 0, v = 255; while (v > 0 && c < n * 0.25) c += hist[v--];
      gr[by * bw + bx] = v + 1;
    }
    const pass = (src, horiz, max) => {
      const out = new Float32Array(bw * bh);
      for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
        let a = 0, n = 0;
        for (let d = -R; d <= R; d++) {
          const i = horiz ? x + d : x, j = horiz ? y : y + d; if (i < 0 || j < 0 || i >= bw || j >= bh) continue;
          const v = src[j * bw + i]; if (max) a = Math.max(a, v); else { a += v; n++; }
        }
        out[y * bw + x] = max ? a : a / n;
      }
      return out;
    };
    gr = pass(pass(gr, true, true), false, true);
    for (let k = 0; k < 2; k++) gr = pass(pass(gr, true, false), false, false);
    // deep shadow and the dark surroundings of a screen stay dark instead of being lifted to white
    const top = [...gr].sort((a, b) => a - b)[Math.floor(gr.length * 0.9)], lo = Math.max(40, top * 0.45);
    for (let i = 0; i < gr.length; i++) if (gr[i] < lo) gr[i] = lo;
    return gr;
  });
  return (ch, x, y) => {
    const gr = grids[ch], fx = clamp(x / B - 0.5, 0, bw - 1), fy = clamp(y / B - 0.5, 0, bh - 1), i = Math.min(bw - 1, fx | 0), j = Math.min(bh - 1, fy | 0);
    const i1 = Math.min(bw - 1, i + 1), j1 = Math.min(bh - 1, j + 1), u = fx - i, v = fy - j;
    return (gr[j * bw + i] * (1 - u) + gr[j * bw + i1] * u) * (1 - v) + (gr[j1 * bw + i] * (1 - u) + gr[j1 * bw + i1] * u) * v;
  };
}

// Evens out a grey picture with a tight window: the paper level is a high percentile of the
// surroundings, so it follows hard shadow edges but not the walls. `floor` keeps thick walls dark.
export function evenOut(g, W, H, floor = 0.45) {
  const B = Math.max(4, Math.round(Math.max(W, H) / 110)), bw = Math.ceil(W / B), bh = Math.ceil(H / B), R = 6, bins = 64;
  const hist = new Float32Array(bw * bh * bins);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) hist[(((y / B) | 0) * bw + ((x / B) | 0)) * bins + (g[y * W + x] >> 2)]++;
  const lev = new Float32Array(bw * bh), acc = new Float32Array(bins);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    acc.fill(0); let n = 0;
    for (let j = Math.max(0, y - R); j <= Math.min(bh - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(bw - 1, x + R); i++) { const q = (j * bw + i) * bins, w = 1 / (2 + Math.max(Math.abs(i - x), Math.abs(j - y))); for (let b = 0; b < bins; b++) { const v = hist[q + b] * w; acc[b] += v; n += v; } }
    let c = 0, b = bins - 1; while (b > 0 && (c += acc[b]) < n * 0.3) b--;
    lev[y * bw + x] = b * 4 + 4;
  }
  const top = [...lev].sort((p, q) => p - q)[Math.floor(lev.length * 0.9)], lo = Math.max(40, top * floor);
  for (let i = 0; i < lev.length; i++) if (lev[i] < lo) lev[i] = lo;
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = clamp((y + 0.5) / B - 0.5, 0, bh - 1), j = Math.min(bh - 1, fy | 0), j1 = Math.min(bh - 1, j + 1), v = fy - j;
    for (let x = 0; x < W; x++) {
      const fx = clamp((x + 0.5) / B - 0.5, 0, bw - 1), i = Math.min(bw - 1, fx | 0), i1 = Math.min(bw - 1, i + 1), u = fx - i;
      const l = (lev[j * bw + i] * (1 - u) + lev[j * bw + i1] * u) * (1 - v) + (lev[j1 * bw + i] * (1 - u) + lev[j1 * bw + i1] * u) * v;
      out[y * W + x] = Math.min(255, (g[y * W + x] * 250) / l);
    }
  }
  return out;
}

function blur3(g, W, H) {
  const t = new Uint8Array(W * H), o = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x, a = x ? g[k - 1] : g[k], b = x < W - 1 ? g[k + 1] : g[k]; t[k] = (a + 2 * g[k] + b + 2) >> 2; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x, a = y ? t[k - W] : t[k], b = y < H - 1 ? t[k + W] : t[k]; o[k] = (a + 2 * t[k] + b + 2) >> 2; }
  return o;
}

// level between "wall black" and everything else on an evened-out picture (paper = ~250)
export function wallLevel(g) {
  const hist = new Float64Array(256); let n = g.length;
  for (let i = 0; i < n; i++) hist[g[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = -1, thr = 110;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break;
    sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; thr = t; }
  }
  return clamp(thr * 0.9, 80, 128);
}

// main direction of strong edges, degrees in (-45, 45]
function mainAngle(g, W, H) {
  const bins = 360, hist = new Float64Array(bins);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const k = y * W + x;
    const gx = g[k - W + 1] + 2 * g[k + 1] + g[k + W + 1] - g[k - W - 1] - 2 * g[k - 1] - g[k + W - 1];
    const gy = g[k + W - 1] + 2 * g[k + W] + g[k + W + 1] - g[k - W - 1] - 2 * g[k - W] - g[k - W + 1];
    const m = Math.hypot(gx, gy); if (m < 260) continue;                  // walls and text, not screen patterns
    let a = (Math.atan2(gy, gx) * 180) / Math.PI; a = ((a % 90) + 90) % 90;
    const f = (a / 90) * bins, i = Math.floor(f), u = f - i;
    hist[i % bins] += m * (1 - u); hist[(i + 1) % bins] += m * u;
  }
  const sm = new Float64Array(bins); let tot = 0;
  for (let i = 0; i < bins; i++) { let s = 0; for (let d = -4; d <= 4; d++) s += hist[(i + d + bins) % bins] * (5 - Math.abs(d)); sm[i] = s; tot += s; }
  if (!tot) return { deg: 0, share: 0 };
  let b = 0; for (let i = 1; i < bins; i++) if (sm[i] > sm[b]) b = i;
  let sx = 0, sw = 0; for (let d = -5; d <= 5; d++) { const w = hist[(b + d + bins) % bins]; sx += d * w; sw += w; }
  let deg = ((b + (sw ? sx / sw : 0)) * 90) / bins; if (deg > 45) deg -= 90;
  return { deg, share: (sm[b] / tot) * bins };
}

// Straight wall edges. Walks along dark bars of plausible wall thickness and fits a line to each side.
// Returns lines as {m, c, len, mid, v}: v = c + m * u, u along the wall, coordinates relative to the centre.
function wallEdges(g, W, H, thr, horiz) {
  const nU = horiz ? W : H, nV = horiz ? H : W, D = Math.max(W, H), tMin = Math.max(2.5, D * 0.003), tMax = D * 0.075, lMin = Math.max(18, D * 0.028);
  const at = (u, v) => g[horiz ? v * W + u : u * W + v];
  const lines = []; let live = [];
  const close = (c) => {
    if (c.pts.length < lMin) return;
    for (const side of [1, 2]) {
      // split where the edge steps, then least squares
      let s = 0; const P = c.pts;
      for (let i = 1; i <= P.length; i++) {
        if (i < P.length && Math.abs(P[i][side] - P[i - 1][side]) < 1.6) continue;
        const seg = P.slice(s, i); s = i;
        if (seg.length < lMin) continue;
        let su = 0, sv = 0, suu = 0, suv = 0; const n = seg.length;
        for (const p of seg) { su += p[0]; sv += p[side]; suu += p[0] * p[0]; suv += p[0] * p[side]; }
        const den = n * suu - su * su; if (!den) continue;
        const m = (n * suv - su * sv) / den, b = (sv - m * su) / n;
        let r = 0; for (const p of seg) r += (p[side] - b - m * p[0]) ** 2; r = Math.sqrt(r / n);
        if (r > 1.4) continue;
        lines.push({ m, c: b + (m * nU) / 2 - nV / 2, len: n, u: su / n - nU / 2, t: Math.abs(P[0][1] - P[0][2]) });
      }
    }
  };
  for (let u = 0; u < nU; u++) {
    const runs = []; let v = 0;
    while (v < nV) {
      if (at(u, v) >= thr) { v++; continue; }
      let e = v; while (e < nV && at(u, e) < thr) e++;
      const t = e - v;
      if (t >= tMin && t <= tMax && v > 0 && e < nV) {
        const a0 = at(u, v - 1), a1 = at(u, v), b0 = at(u, e - 1), b1 = at(u, e);
        runs.push([u, v - 1 + (a0 - thr) / Math.max(1, a0 - a1), e - 1 + (thr - b0) / Math.max(1, b1 - b0)]);
      }
      v = e;
    }
    const next = [];
    for (const r of runs) {
      let hit = null;
      for (const c of live) { const q = c.pts[c.pts.length - 1]; if (Math.abs(q[1] - r[1]) < 2.2 && Math.abs(q[2] - r[2]) < 2.2 && !c.used) { hit = c; break; } }
      if (hit) { hit.pts.push(r); hit.used = true; next.push(hit); } else next.push({ pts: [r], used: true });
    }
    for (const c of live) if (!next.includes(c)) close(c);
    for (const c of next) c.used = false;
    live = next;
  }
  live.forEach(close);
  return lines;
}

// slope of the lines as a function of where they cross the centre axis: m = a + b * c (b is perspective)
function fitFan(lines, D) {
  if (!lines.length) return { a: 0, b: 0, n: 0 };
  const w0 = lines.map((l) => Math.min(l.len, D * 0.5) ** 2), lim = 0.016;
  const rate = (a, b) => { let q = 0; lines.forEach((l, i) => { const r = (l.m - a - b * l.c) / lim; if (Math.abs(r) < 1) q += w0[i] * (1 - r * r) ** 2; }); return q; };
  // try the slope of every long line, and every pair of them, and keep what most wall length agrees on
  const long = [...lines].sort((p, q) => q.len - p.len).slice(0, 26); let a = 0, b = 0, top = rate(0, 0) * 1.02;
  for (const l of long) { const q = rate(l.m, 0); if (q > top) { top = q; a = l.m; b = 0; } }
  for (let i = 0; i < long.length; i++) for (let j = 0; j < i; j++) {
    const p = long[i], q = long[j], dc = p.c - q.c; if (Math.abs(dc) < D * 0.12) continue;
    const bb = (p.m - q.m) / dc, aa = p.m - bb * p.c; if (Math.abs(bb) * D * 0.5 > 0.3 || Math.abs(aa) > 0.2) continue;
    const r = rate(aa, bb) * (1 - Math.min(0.12, Math.abs(bb) * D * 0.5)); if (r > top) { top = r; a = aa; b = bb; }
  }
  for (let it = 0; it < 10; it++) {
    let S = 0, Sc = 0, Scc = 0, Sm = 0, Scm = 0;
    lines.forEach((l, i) => { const r = (l.m - a - b * l.c) / lim; if (Math.abs(r) >= 1) return; const w = w0[i] * (1 - r * r) ** 2; S += w; Sc += w * l.c; Scc += w * l.c * l.c; Sm += w * l.m; Scm += w * l.c * l.m; });
    if (!S) break;
    Scc += S * (D * 0.04) ** 2;                                          // needs real evidence before bending the picture
    const den = S * Scc - Sc * Sc; if (Math.abs(den) < 1e-9) break;
    b = (S * Scm - Sc * Sm) / den; a = (Sm - b * Sc) / S;
  }
  if (Math.abs(b) * D * 0.5 > 0.35) b = 0;
  return { a, b, n: lines.length };
}

// connected dark shapes at working size, scored by how much straight wall they hold
function findDrawing(g, W, H, thr, rotated) {
  const N = W * H, D = Math.max(W, H), dark = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (g[i] < thr) dark[i] = 1;
  const hr = new Uint16Array(N), vr = new Uint16Array(N);
  for (let y = 0; y < H; y++) { let x = 0; while (x < W) { if (!dark[y * W + x]) { x++; continue; } let e = x; while (e < W && dark[y * W + e]) e++; for (let k = x; k < e; k++) hr[y * W + k] = e - x; x = e; } }
  for (let x = 0; x < W; x++) { let y = 0; while (y < H) { if (!dark[y * W + x]) { y++; continue; } let e = y; while (e < H && dark[e * W + x]) e++; for (let k = y; k < e; k++) vr[k * W + x] = e - y; y = e; } }
  const tMin = Math.max(2, D * 0.003), tMax = D * 0.075, L = Math.max(14, D * 0.025), wall = new Uint8Array(N);
  for (let i = 0; i < N; i++) { if (!dark[i]) continue; const a = Math.min(hr[i], vr[i]), b = Math.max(hr[i], vr[i]); if (a >= tMin && a <= tMax && b >= L && b >= a * 1.6) wall[i] = 1; }
  // group nearby pieces on a coarse grid
  const C = Math.max(3, Math.round(D / 130)), cw = Math.ceil(W / C), ch = Math.ceil(H / C), cnt = new Uint32Array(cw * ch), thk = new Float64Array(cw * ch), run = new Uint16Array(cw * ch);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (!wall[i]) continue; const q = ((y / C) | 0) * cw + ((x / C) | 0); cnt[q]++; thk[q] += Math.min(hr[i], vr[i]); run[q] = Math.max(run[q], hr[i], vr[i]); }
  const reach = 5, lab = new Int32Array(cw * ch), all = [];
  for (let s = 0; s < cw * ch; s++) {
    if (!cnt[s] || lab[s]) continue;
    const st = [s], id = all.length + 1; lab[s] = id; let x0 = cw, y0 = ch, x1 = 0, y1 = 0, sum = 0, th = 0, long = 0;
    while (st.length) {
      const k = st.pop(), x = k % cw, y = (k / cw) | 0; sum += cnt[k]; th += thk[k]; long = Math.max(long, run[k]);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) { const i = x + dx, j = y + dy; if (i < 0 || j < 0 || i >= cw || j >= ch) continue; const q = j * cw + i; if (cnt[q] && !lab[q]) { lab[q] = id; st.push(q); } }
    }
    const box = [x0 * C, y0 * C, Math.min(W, (x1 + 1) * C), Math.min(H, (y1 + 1) * C)], bw = box[2] - box[0], bh = box[3] - box[1];
    // a plan has walls in both directions; a page edge or a table rule has one
    all.push({ id, box, sum, t: th / sum, long, score: sum * (0.15 + 0.85 * Math.min(1, (4 * Math.min(bw, bh)) / Math.max(bw, bh))) });
  }
  if (!all.length) return null;
  // the dark table or screen frame round a page runs off the picture; prefer what lies inside
  const out = new Uint8Array(cw * ch), touching = new Set();
  if (rotated) for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) if (g[y * W + x] === 255) out[((y / C) | 0) * cw + ((x / C) | 0)] = 1;
  for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const id = lab[y * cw + x]; if (!id || touching.has(id)) continue; if (x <= 0 || y <= 0 || x >= cw - 2 || y >= ch - 2) { touching.add(id); continue; } if (rotated) for (let j = y - 2; j <= y + 2; j++) for (let i = x - 2; i <= x + 2; i++) if (i >= 0 && j >= 0 && i < cw && j < ch && out[j * cw + i]) touching.add(id); }
  const edge = (q) => touching.has(q.id), inside = all.filter((q) => !edge(q)), pickOf = (l) => l.reduce((p, q) => (q.score > p.score ? q : p));
  // from a starting piece, reach across doors and windows for more walls of similar weight; lettering is thinner and shorter
  const grow = (seed, pool) => {
    const box = [...seed.box], rest = new Set(pool.filter((q) => q !== seed)), got = [seed];
    for (let grew = true; grew;) {
      grew = false; const size = Math.max(box[2] - box[0], box[3] - box[1]), far = Math.max(D * 0.09, Math.min(size * 0.3, D * 0.22));
      for (const q of rest) {
        const gx = Math.max(0, q.box[0] - box[2], box[0] - q.box[2]), gy = Math.max(0, q.box[1] - box[3], box[1] - q.box[3]);
        if (Math.max(gx, gy) > far) continue;
        // a wall across a window is in line with the rest; a logo or heading stands off at an angle
        const ox = Math.min(q.box[2], box[2]) - Math.max(q.box[0], box[0]), oy = Math.min(q.box[3], box[3]) - Math.max(q.box[1], box[1]);
        if (ox < (q.box[2] - q.box[0]) * 0.4 && oy < (q.box[3] - q.box[1]) * 0.4) continue;
        if (!(q.sum > seed.sum * 0.008 && q.t > seed.t * 0.42 && (q.t > seed.t * 0.7 || q.long > D * 0.05))) continue;
        for (const i of [0, 1]) { box[i] = Math.min(box[i], q.box[i]); box[i + 2] = Math.max(box[i + 2], q.box[i + 2]); }
        rest.delete(q); got.push(q); grew = true;
      }
    }
    return { box, got, sum: got.reduce((n, q) => n + q.sum, 0) };
  };
  const best = pickOf(all); let pick = grow(best, all);
  if (pick.got.some(edge) && inside.length) {
    const q = grow(pickOf(inside), inside), w = q.box[2] - q.box[0], h = q.box[3] - q.box[1];
    if (q.sum > pick.sum * 0.1 && w > W * 0.2 && h > H * 0.2 && Math.max(w / W, h / H) > 0.3) pick = q;
  }
  const { box } = pick;
  if (box[2] - box[0] < W * 0.12 && box[3] - box[1] < H * 0.12) return null;
  return { box };
}

export function preparePlan(img, opts = {}) {
  const { width: W0, height: H0, data } = img, g0 = toGray(data, W0 * H0);
  const [tx0, ty0, tx1, ty1] = trimFlat(g0, W0, H0), TW = tx1 - tx0, TH = ty1 - ty0;
  // split colour planes of the trimmed picture
  const R = new Uint8Array(TW * TH), G = new Uint8Array(TW * TH), Bl = new Uint8Array(TW * TH), Y = new Uint8Array(TW * TH);
  for (let y = 0; y < TH; y++) for (let x = 0; x < TW; x++) { const i = ((y + ty0) * W0 + x + tx0) * 4, k = y * TW + x; R[k] = data[i]; G[k] = data[i + 1]; Bl[k] = data[i + 2]; Y[k] = g0[i >> 2]; }
  const bg = paper([R, G, Bl], TW, TH);
  if (opts.whole) return { ...asIs(img, [tx0, ty0, tx1, ty1], bg), info: { found: false } };
  // working copy: evened light, at most 1400 px, slightly smoothed against screen patterns
  const wk = shrink(Y, TW, TH, Math.max(TW, TH) / (opts.work || 1400)), rawWk = wk.g; wk.g = blur3(evenOut(wk.g, wk.W, wk.H), wk.W, wk.H);
  const thr0 = wallLevel(wk.g), info = { trimmed: [tx0, ty0, TW, TH], tilt: 0, bend: 0, found: false, erased: 0 };
  if (opts.inside) info.erased = eraseBorder(wk.g, rawWk, wk.W, wk.H, thr0, brightest(Y));

  // ---- 1. rough rotation, applied to the working copy
  const ang = mainAngle(wk.g, wk.W, wk.H), th = Math.abs(ang.deg) > 0.6 && ang.share > 2 ? (ang.deg * Math.PI) / 180 : 0;
  let rot = null, w1 = wk;
  if (th) {
    const c = Math.cos(th), s = Math.sin(th), W = Math.ceil(Math.abs(wk.W * c) + Math.abs(wk.H * s)), H = Math.ceil(Math.abs(wk.W * s) + Math.abs(wk.H * c)), o = new Uint8Array(W * H).fill(255);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const u = x - W / 2, v = y - H / 2, sx = u * c - v * s + wk.W / 2, sy = u * s + v * c + wk.H / 2; if (sx < 0 || sy < 0 || sx >= wk.W - 1 || sy >= wk.H - 1) continue; o[y * W + x] = Math.min(254, bil(wk.g, wk.W, sx, sy)); }
    w1 = { g: o, W, H }; rot = { c, s };
  }
  // ---- 2. where is the drawing?
  const found = findDrawing(w1.g, w1.W, w1.H, thr0, !!rot);
  if (!found) return { ...asIs(img, [tx0, ty0, tx1, ty1], bg), info };
  // ---- 3. fine tilt and perspective from the wall edges inside the drawing
  const pad = 6, [bx0, by0, bx1, by1] = [Math.max(0, found.box[0] - pad), Math.max(0, found.box[1] - pad), Math.min(w1.W, found.box[2] + pad), Math.min(w1.H, found.box[3] + pad)], bw = bx1 - bx0, bh = by1 - by0;
  const sub = new Uint8Array(bw * bh); for (let y = 0; y < bh; y++) sub.set(w1.g.subarray((y + by0) * w1.W + bx0, (y + by0) * w1.W + bx1), y * bw);
  const thr = wallLevel(sub), D = Math.max(bw, bh), hl = wallEdges(sub, bw, bh, thr, true), vl = wallEdges(sub, bw, bh, thr, false);
  const fh = fitFan(hl, D), fv = fitFan(vl, D);
  // rectified (X, Y) -> cut-out centre coordinates; both directions keep their size at the centre
  const al = 1 / Math.hypot(1, fh.a), be = 1 / Math.hypot(1, fv.a);
  const toSub = (X, Y2) => { const w = 1 - al * fh.b * X - be * fv.b * Y2; return [(al * X + be * fv.a * Y2) / w, (al * fh.a * X + be * Y2) / w]; };
  const fromSub = (u, v) => { let X = u, Y2 = v; for (let i = 0; i < 25; i++) { const [a, b] = toSub(X, Y2); X += u - a; Y2 += v - b; } return [X, Y2]; };
  const cs = [[-bw / 2, -bh / 2], [bw / 2, -bh / 2], [bw / 2, bh / 2], [-bw / 2, bh / 2]].map((p) => fromSub(...p));
  const m = D * (opts.margin ?? 0.13), X0 = Math.min(...cs.map((p) => p[0])) - m, X1 = Math.max(...cs.map((p) => p[0])) + m, Y0 = Math.min(...cs.map((p) => p[1])) - m, Y1 = Math.max(...cs.map((p) => p[1])) + m;
  // ---- 4. read the final picture straight from the original pixels
  const long = Math.max(X1 - X0, Y1 - Y0), srcPx = long * wk.k, target = clamp(srcPx, 900, opts.out || 1500), k = target / long;
  const OW = Math.round((X1 - X0) * k), OH = Math.round((Y1 - Y0) * k), out = new Uint8ClampedArray(OW * OH * 4), step = wk.k / k, ss = step > 1.35 ? 2 : 1;
  const toSrc = (X, Y2) => {
    const [u, v] = toSub(X, Y2); let x = u + bw / 2 + bx0, y = v + bh / 2 + by0;
    if (rot) { const a = x - w1.W / 2, b = y - w1.H / 2; x = a * rot.c - b * rot.s + wk.W / 2; y = a * rot.s + b * rot.c + wk.H / 2; }
    return [x * wk.k, y * wk.k];
  };
  const raw = new Uint8Array(OW * OH), topY = brightest(Y);
  for (let y = 0; y < OH; y++) for (let x = 0; x < OW; x++) {
    let r = 0, g = 0, b = 0;
    { const [sx, sy] = toSrc(X0 + (x + 0.5) / k, Y0 + (y + 0.5) / k); raw[y * OW + x] = sx < 1 || sy < 1 || sx >= TW - 2 || sy >= TH - 2 ? 0 : Math.min(255, (Y[(sy | 0) * TW + (sx | 0)] * 250) / topY); }
    for (let j = 0; j < ss; j++) for (let i = 0; i < ss; i++) {
      const [sx, sy] = toSrc(X0 + (x + (i + 0.5) / ss) / k, Y0 + (y + (j + 0.5) / ss) / k);
      if (sx < 0.5 || sy < 0.5 || sx >= TW - 1.5 || sy >= TH - 1.5) { r += 250; g += 250; b += 250; continue; }
      const px = sx - 0.5, py = sy - 0.5;
      r += Math.min(255, (bil(R, TW, px, py) * 250) / bg(0, sx, sy)); g += Math.min(255, (bil(G, TW, px, py) * 250) / bg(1, sx, sy)); b += Math.min(255, (bil(Bl, TW, px, py) * 250) / bg(2, sx, sy));
    }
    const q = (y * OW + x) * 4, n = ss * ss; out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = 255;
  }
  const inner = cs.reduce((q, [X, Y2]) => [Math.min(q[0], (X - X0) * k), Math.min(q[1], (Y2 - Y0) * k), Math.max(q[2], (X - X0) * k), Math.max(q[3], (Y2 - Y0) * k)], [1e9, 1e9, -1e9, -1e9]);
  whitenAround(out, raw, OW, OH, inner);
  info.found = true; info.tilt = +(((th + (Math.atan(fh.a) - Math.atan(fv.a)) / 2) * 180) / Math.PI).toFixed(2); info.bend = +(Math.max(Math.abs(fh.b), Math.abs(fv.b)) * D * 100).toFixed(1);
  info.box = found.box;
  return { image: { width: OW, height: OH, data: out }, info };
}

function brightest(p) { const h = new Uint32Array(256); for (let i = 0; i < p.length; i++) h[p[i]]++; let c = 0, v = 255; while (v > 40 && (c += h[v]) < p.length * 0.12) v--; return v; }

// Dark areas that reach in from the picture's edge (table, screen frame): painted as paper. Returns their share of the picture.
function eraseBorder(g, raw, W, H, thr, top) {
  const N = W * H, seen = new Uint8Array(N), st = [], dark = (k) => g[k] < thr || raw[k] < top * 0.46;
  const push = (k) => { if (!seen[k] && dark(k)) { seen[k] = 1; st.push(k); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); } for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  let n = 0;
  while (st.length) { const k = st.pop(), x = k % W; n++; if (x > 0) push(k - 1); if (x < W - 1) push(k + 1); if (k >= W) push(k - W); if (k < N - W) push(k + W); }
  if (!n) return 0;
  for (let pass = 0; pass < 4; pass++) { const add = []; for (let k = W + 1; k < N - W - 1; k++) if (!seen[k] && (seen[k - 1] || seen[k + 1] || seen[k - W] || seen[k + W])) add.push(k); for (const k of add) seen[k] = 1; }
  for (let k = 0; k < N; k++) if (seen[k]) g[k] = 250;
  return n / N;
}

// The table or screen frame round the page: dark areas that reach in from the picture's edge, but never into the drawing.
function whitenAround(out, raw, W, H, [bx0, by0, bx1, by1]) {
  const C = Math.max(3, Math.round(Math.max(W, H) / 180)), cw = Math.ceil(W / C), ch = Math.ceil(H / C), sum = new Float32Array(cw * ch), n = new Uint16Array(cw * ch);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const q = ((y / C) | 0) * cw + ((x / C) | 0); sum[q] += raw[y * W + x]; n[q]++; }
  const free = (x, y) => (x + 1) * C < bx0 || x * C > bx1 || (y + 1) * C < by0 || y * C > by1, dark = (q) => sum[q] / n[q] < 115, seen = new Uint8Array(cw * ch), st = [];
  const push = (x, y) => { if (x < 0 || y < 0 || x >= cw || y >= ch) return; const q = y * cw + x; if (!seen[q] && dark(q) && free(x, y)) { seen[q] = 1; st.push(q); } };
  for (let x = 0; x < cw; x++) { push(x, 0); push(x, ch - 1); } for (let y = 0; y < ch; y++) { push(0, y); push(cw - 1, y); }
  while (st.length) { const q = st.pop(), x = q % cw, y = (q / cw) | 0; push(x - 1, y); push(x + 1, y); push(x, y - 1); push(x, y + 1); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (x / C) | 0, j = (y / C) | 0; let hit = 0;
    for (let b = -1; b <= 1 && !hit; b++) for (let a = -1; a <= 1; a++) { const X = i + a, Y = j + b; if (X >= 0 && Y >= 0 && X < cw && Y < ch && seen[Y * cw + X]) { hit = 1; break; } }
    if (hit && free(i, j)) { const q = (y * W + x) * 4; out[q] = out[q + 1] = out[q + 2] = 250; }
  }
}

function bil(p, W, x, y) { const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * W + i; return (p[k] * (1 - u) + p[k + 1] * u) * (1 - v) + (p[k + W] * (1 - u) + p[k + W + 1] * u) * v; }

// no drawing recognised: keep the picture, only cut the bars and even out the light
function asIs(img, [x0, y0, x1, y1], bg) {
  const w = x1 - x0, h = y1 - y0, out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((y + y0) * img.width + x + x0) * 4, q = (y * w + x) * 4; for (let c = 0; c < 3; c++) out[q + c] = Math.min(255, (img.data[i + c] * 250) / bg(c, x, y)); out[q + 3] = 255; }
  return { image: { width: w, height: h, data: out } };
}
