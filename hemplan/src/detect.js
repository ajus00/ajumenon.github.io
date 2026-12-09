// Wall detection from a floor-plan picture.
// Works on solid (filled) wall drawings, which is what most Swedish rental and broker plans use.
// Finds straight horizontal/vertical (and slightly slanted) walls, joins them at corners and
// turns gaps between collinear walls into doors, windows and openings.
// Returns walls in image pixel coordinates.

function otsu(gray, n) {
  const hist = new Float64Array(256);
  for (let i = 0; i < n; i++) hist[gray[i]]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF, between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

export function detectWalls(imageData, opts) {
  const { width: W0, height: H0, data } = imageData;
  const scale0 = opts.scale;                          // metres per image pixel
  const roi = opts.roi || [0, 0, W0, H0];
  // work at ~2.2 cm per pixel at most (keeps big scans fast)
  const f = Math.max(1, Math.floor(0.022 / scale0));
  const rx0 = Math.max(0, Math.floor(roi[0])), ry0 = Math.max(0, Math.floor(roi[1]));
  const rx1 = Math.min(W0, Math.ceil(roi[2])), ry1 = Math.min(H0, Math.ceil(roi[3]));
  const W = Math.max(1, Math.floor((rx1 - rx0) / f)), H = Math.max(1, Math.floor((ry1 - ry0) / f));
  const s = scale0 * f;                               // metres per work pixel
  const gray = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let acc = 0, cnt = 0;
    for (let dy = 0; dy < f; dy++) for (let dx = 0; dx < f; dx++) {
      const i = ((ry0 + y * f + dy) * W0 + rx0 + x * f + dx) * 4;
      acc += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114; cnt++;
    }
    gray[y * W + x] = acc / cnt;
  }
  const thr = Math.min(150, Math.max(70, otsu(gray, W * H) * 0.85));
  const dark = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) dark[i] = gray[i] < thr ? 1 : 0;

  // run lengths through each dark pixel
  const hrun = new Uint16Array(W * H), vrun = new Uint16Array(W * H);
  for (let y = 0; y < H; y++) {
    let x = 0;
    while (x < W) {
      if (!dark[y * W + x]) { x++; continue; }
      let e = x; while (e < W && dark[y * W + e]) e++;
      for (let k = x; k < e; k++) hrun[y * W + k] = Math.min(65535, e - x);
      x = e;
    }
  }
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H) {
      if (!dark[y * W + x]) { y++; continue; }
      let e = y; while (e < H && dark[e * W + x]) e++;
      for (let k = y; k < e; k++) vrun[k * W + x] = Math.min(65535, e - y);
      y = e;
    }
  }
  const minT = Math.max(2, Math.round(0.05 / s)), maxT = Math.round(0.65 / s), minLen = Math.round(0.4 / s), stubLen = Math.max(3, Math.round(0.12 / s));
  const segs = [];
  for (const horiz of [true, false]) {
    const along = horiz ? hrun : vrun, across = horiz ? vrun : hrun;
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) if (dark[i] && along[i] >= stubLen && across[i] >= minT && across[i] <= maxT) mask[i] = 1;
    const lab = new Int32Array(W * H), stack = [];
    let next = 1;
    for (let i = 0; i < W * H; i++) {
      if (!mask[i] || lab[i]) continue;
      const pts = []; lab[i] = next; stack.push(i);
      while (stack.length) {
        const k = stack.pop(); pts.push(k);
        const x = k % W, y = (k / W) | 0;
        if (x > 0 && mask[k - 1] && !lab[k - 1]) { lab[k - 1] = next; stack.push(k - 1); }
        if (x < W - 1 && mask[k + 1] && !lab[k + 1]) { lab[k + 1] = next; stack.push(k + 1); }
        if (y > 0 && mask[k - W] && !lab[k - W]) { lab[k - W] = next; stack.push(k - W); }
        if (y < H - 1 && mask[k + W] && !lab[k + W]) { lab[k + W] = next; stack.push(k + W); }
      }
      next++;
      // per position along the axis: min, max and mean across
      const bins = new Map();
      for (const k of pts) {
        const x = k % W, y = (k / W) | 0, u = horiz ? x : y, v = horiz ? y : x;
        const b = bins.get(u); if (b) { b[0] += v; b[1]++; if (v < b[2]) b[2] = v; if (v > b[3]) b[3] = v; } else bins.set(u, [v, 1, v, v]);
      }
      const us = [...bins.keys()].sort((a, b) => a - b);
      const len = us[us.length - 1] - us[0] + 1;
      if (len < stubLen) continue;
      const thick = pts.length / len;
      if (thick < minT * 0.8 || thick > maxT) continue;
      // slope from the straighter of the two edges (a wall can step in thickness on one side)
      const fit = (idx) => {
        let su = 0, sv = 0, suu = 0, suv = 0, n = 0;
        for (const u of us) { const v = idx === 0 ? bins.get(u)[0] / bins.get(u)[1] : bins.get(u)[idx]; su += u; sv += v; suu += u * u; suv += u * v; n++; }
        const den = n * suu - su * su || 1, b = n > 2 ? (n * suv - su * sv) / den : 0, a = (sv - b * su) / n;
        let r = 0; for (const u of us) { const v = idx === 0 ? bins.get(u)[0] / bins.get(u)[1] : bins.get(u)[idx]; r += (v - a - b * u) ** 2; }
        return { b, rms: Math.sqrt(r / n) };
      };
      const e1 = fit(2), e2 = fit(3);
      let b = (e1.rms <= e2.rms ? e1 : e2).b;
      if (Math.abs(b) < 0.012 || len < minLen) b = 0;
      const cs = us.map((u) => bins.get(u)[0] / bins.get(u)[1] - b * u).sort((p, q) => p - q);
      const a = cs[cs.length >> 1];
      const u0 = us[0], u1 = us[us.length - 1] + 1;
      const p0 = horiz ? [u0, a + b * u0 + 0.5] : [a + b * u0 + 0.5, u0];
      const p1 = horiz ? [u1, a + b * u1 + 0.5] : [a + b * u1 + 0.5, u1];
      segs.push({ a: p0, b: p1, t: thick, horiz, slope: b, stub: len < minLen });
    }
  }
  // ---- merge collinear pieces; gaps become openings
  const out = [];
  const used = new Set();
  const lineV = (sg, u) => (sg.horiz ? sg.a[1] + (u - sg.a[0]) * sg.slope : sg.a[0] + (u - sg.a[1]) * sg.slope);
  const U = (p, horiz) => (horiz ? p[0] : p[1]);
  const px = (horiz, u, v) => { const x = Math.round(horiz ? u : v), y = Math.round(horiz ? v : u); return x >= 0 && y >= 0 && x < W && y < H ? gray[y * W + x] : 255; };
  // what is drawn in a gap: 'solid' (a crossing wall), 'lines' (window symbol) or 'empty' (door / opening)
  function gapKind(cur, g0, g1, t) {
    let cols = 0, hits = 0, cells = 0, darkCells = 0;
    for (let u = Math.ceil(g0 + 1); u < g1 - 1; u++) {
      cols++; const vc = lineV(cur, u); let any = false;
      for (let dv = -t / 2 + 0.5; dv <= t / 2 - 0.5; dv++) { cells++; const g = px(cur.horiz, u, vc + dv); if (g < thr) darkCells++; if (g < 200) any = true; }
      if (any) hits++;
    }
    if (!cols) return 'solid';
    if (darkCells / Math.max(1, cells) > 0.6) return 'solid';
    return hits / cols > 0.75 ? 'lines' : 'empty';
  }
  function touchesWall(sg, end) {
    const dir = end === 'b' ? 1 : -1, u0 = U(sg[end], sg.horiz), perp = sg.horiz ? vrun : hrun;
    for (let k = 0; k <= 4; k++) {
      const u = u0 + dir * k, vc = lineV(sg, u);
      for (const dv of [-sg.t / 3, 0, sg.t / 3]) {
        const x = Math.round(sg.horiz ? u : vc + dv), y = Math.round(sg.horiz ? vc + dv : u);
        if (x >= 0 && y >= 0 && x < W && y < H && dark[y * W + x] && perp[y * W + x] >= minLen) return true;
      }
    }
    return false;
  }
  for (const horiz of [true, false]) {
    const list = segs.filter((sg) => sg.horiz === horiz).sort((p, q) => U(p.a, horiz) - U(q.a, horiz));
    for (let i = 0; i < list.length; i++) {
      if (used.has(list[i])) continue;
      const cur = { ...list[i], openings: [], parts: [list[i]] }; used.add(list[i]);
      const rejected = new Set();
      let grew = true;
      while (grew) {
        grew = false;
        let best = null, bestGap = Infinity;
        for (const o of list) {
          if (used.has(o) || rejected.has(o)) continue;
          const gap = U(o.a, horiz) - U(cur.b, horiz);
          if (gap < -3 || gap > 2.8 / s) continue;
          const mid = U(cur.b, horiz) + Math.max(0, gap) / 2;
          const dv = Math.abs(lineV(cur, mid) - lineV(o, mid));
          if (dv > Math.max(cur.t, o.t) * 0.6 + 1) continue;
          if (gap < bestGap) { bestGap = gap; best = o; }
        }
        if (!best) break;
        const gap = U(best.a, horiz) - U(cur.b, horiz), wM = gap * s, t = Math.max(cur.t, best.t);
        let op = null;
        if (wM > 0.45) {
          // a short piece on either side of an opening must be a door jamb against a crossing wall, not text
          const last = cur.parts[cur.parts.length - 1];
          if ((last.stub && !touchesWall(last, 'a')) || (best.stub && !touchesWall(best, 'b'))) { if (best.stub) { continue; } break; }
          const kind = gapKind(cur, U(cur.b, horiz), U(best.a, horiz), t);
          if (kind === 'lines') op = 'window';
          else if (kind === 'empty') op = wM > 1.6 ? null : wM > 1.25 ? 'passage' : 'door';
          else op = 'solid';
          if (op === null) break;                            // too wide for a door: keep the walls apart
        }
        used.add(best); grew = true;
        if (op && op !== 'solid') {
          const startLen = Math.hypot(cur.b[0] - cur.a[0], cur.b[1] - cur.a[1]);
          cur.openings.push({ type: op, posPx: startLen + gap / 2, wPx: gap });
        }
        cur.b = best.b; cur.parts.push(best);
        const real = cur.parts.filter((q) => !q.stub), lw = real.reduce((m, q) => m + Math.abs(U(q.b, horiz) - U(q.a, horiz)), 0);
        if (lw) cur.t = real.reduce((m, q) => m + q.t * Math.abs(U(q.b, horiz) - U(q.a, horiz)), 0) / lw;
      }
      if (cur.parts.every((q) => q.stub)) continue;      // lone stubs are usually text
      // straighten the chain on its longest piece (walls can step in thickness)
      const dom = cur.parts.reduce((m, q) => (Math.abs(U(q.b, horiz) - U(q.a, horiz)) > Math.abs(U(m.b, horiz) - U(m.a, horiz)) ? q : m));
      cur.slope = dom.slope;
      const ua = U(cur.a, horiz), ub = U(cur.b, horiz);
      cur.a = horiz ? [ua, lineV(dom, ua)] : [lineV(dom, ua), ua];
      cur.b = horiz ? [ub, lineV(dom, ub)] : [lineV(dom, ub), ub];
      out.push(cur);
    }
  }
  // ---- join ends at corners and T-junctions
  const tolPx = 0.35 / s;
  const inter = (p, q) => {
    const d1 = [p.b[0] - p.a[0], p.b[1] - p.a[1]], d2 = [q.b[0] - q.a[0], q.b[1] - q.a[1]];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-6) return null;
    const tt = ((q.a[0] - p.a[0]) * d2[1] - (q.a[1] - p.a[1]) * d2[0]) / den;
    return [p.a[0] + d1[0] * tt, p.a[1] + d1[1] * tt];
  };
  const segT = (o, P) => { const L2 = (o.b[0] - o.a[0]) ** 2 + (o.b[1] - o.a[1]) ** 2 || 1; return ((P[0] - o.a[0]) * (o.b[0] - o.a[0]) + (P[1] - o.a[1]) * (o.b[1] - o.a[1])) / L2; };
  const moveEnd = (sg, end, P) => {
    if (end === 'a') { const old = sg.a, sh = Math.hypot(P[0] - old[0], P[1] - old[1]) * (U(P, sg.horiz) < U(old, sg.horiz) ? 1 : -1); for (const op of sg.openings) op.posPx += sh; }
    sg[end] = P;
  };
  for (const pass of [0, 1]) {
    for (const sgm of out) {
      for (const end of ['a', 'b']) {
        if (sgm['j' + end]) continue;
        let best = null, bestD = Infinity;
        const dirOut = end === 'b' ? 1 : -1;
        for (const o of out) {
          if (o === sgm || o.horiz === sgm.horiz) continue;
          const P = inter(sgm, o); if (!P) continue;
          const d = Math.hypot(P[0] - sgm[end][0], P[1] - sgm[end][1]);
          const along = (U(P, sgm.horiz) - U(sgm[end], sgm.horiz)) * dirOut;   // >0: P is beyond this end
          const L = Math.hypot(o.b[0] - o.a[0], o.b[1] - o.a[1]) || 1, tt = segT(o, P), slack = (tolPx + sgm.t) / L;
          if (tt < -slack || tt > 1 + slack) continue;
          const near = d <= tolPx + o.t / 2 + sgm.t / 2;
          // pass 1: a dangling end pointing at a wall 0.6–1.3 m away is a door next to a corner
          const door = pass === 1 && along > 0 && (along - o.t / 2) * s >= 0.6 && (along - o.t / 2) * s <= 1.3;
          if (!(near || door)) continue;
          if (d < bestD) { bestD = d; best = { o, P, tt, door, along }; }
        }
        if (!best) continue;
        if (best.door) {
          const gapPx = best.along - best.o.t / 2;
          const Lnow = Math.hypot(sgm.b[0] - sgm.a[0], sgm.b[1] - sgm.a[1]);
          if (end === 'b') sgm.openings.push({ type: 'door', posPx: Lnow + gapPx / 2, wPx: gapPx });
          else { for (const op of sgm.openings) op.posPx += best.along; sgm.openings.push({ type: 'door', posPx: best.o.t / 2 + gapPx / 2, wPx: gapPx }); }
          sgm[end] = best.P;
        } else moveEnd(sgm, end, best.P);
        sgm['j' + end] = best.o;
        if (best.tt < 0) { moveEnd(best.o, 'a', best.P); best.o.ja = sgm; } else if (best.tt > 1) { moveEnd(best.o, 'b', best.P); best.o.jb = sgm; }
      }
    }
  }
  // keep the main connected wall network (drops north arrows, legends, scale bars)
  const comp = new Map(); let ci = 0;
  const touch = (p, q) => p.ja === q || p.jb === q || q.ja === p || q.jb === p;
  for (const sgm of out) {
    if (comp.has(sgm)) continue;
    const st = [sgm]; comp.set(sgm, ci);
    while (st.length) { const c = st.pop(); for (const o of out) if (!comp.has(o) && touch(c, o)) { comp.set(o, ci); st.push(o); } }
    ci++;
  }
  const lenOf = new Array(ci).fill(0);
  for (const sgm of out) lenOf[comp.get(sgm)] += Math.hypot(sgm.b[0] - sgm.a[0], sgm.b[1] - sgm.a[1]);
  const mainLen = Math.max(0, ...lenOf);
  for (let i = out.length - 1; i >= 0; i--) if (lenOf[comp.get(out[i])] < mainLen * 0.25) out.splice(i, 1);
  // drop short walls that touch nothing (fixtures, furniture), convert to image pixels
  const toImg = (p) => [rx0 + p[0] * f, ry0 + p[1] * f];
  const walls = [];
  for (const sgm of out) {
    const L = Math.hypot(sgm.b[0] - sgm.a[0], sgm.b[1] - sgm.a[1]);
    if (L * s < 0.3) continue;
    if (L * s < 1.0 && !sgm.ja && !sgm.jb) continue;
    if (sgm.openings.reduce((m, o) => m + o.wPx, 0) > 0.6 * L) continue;   // mostly gaps: fixture outlines, not a wall
    walls.push({
      a: toImg(sgm.a), b: toImg(sgm.b), t: Math.max(0.06, Math.min(0.6, sgm.t * s)),
      openings: sgm.openings.map((o) => ({ type: o.type, pos: o.posPx * s, w: o.wPx * s })).filter((o) => o.pos > 0 && o.pos < L * s),
    });
  }
  return { walls, threshold: thr, workScale: s, factor: f };
}
