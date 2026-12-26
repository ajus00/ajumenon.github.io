// Plan geometry and raster analysis. Plan coordinates are metres, x right, y down.
export const uid = () => Math.random().toString(36).slice(2, 9);
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
export function projT(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy || 1e-12;
  return ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2;
}
export function distToSeg(p, a, b) {
  const t = Math.max(0, Math.min(1, projT(p, a, b)));
  return dist(p, lerp2(a, b, t));
}
export function polyArea(pts) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; s += x1 * y2 - x2 * y1; }
  return Math.abs(s) / 2;
}
export function pointInPoly(p, pts) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
// footprint corners of an item (centre x,y, size w,d, rotation deg clockwise in plan)
export function itemCorners(x, y, w, d, rotDeg) {
  const r = (rotDeg * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
  return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]].map(([u, v]) => [x + u * c - v * s, y + u * s + v * c]);
}
export function wallLen(w) { return dist(w.a, w.b); }
export function wallDir(w) { const l = wallLen(w) || 1; return [(w.b[0] - w.a[0]) / l, (w.b[1] - w.a[1]) / l]; }
export function wallNormal(w) { const [dx, dy] = wallDir(w); return [-dy, dx]; }
export function wallPoly(w, ext = 0) {
  const [dx, dy] = wallDir(w), [nx, ny] = [-dy, dx], h = w.t / 2;
  const a = [w.a[0] - dx * ext, w.a[1] - dy * ext], b = [w.b[0] + dx * ext, w.b[1] + dy * ext];
  return [[a[0] + nx * h, a[1] + ny * h], [b[0] + nx * h, b[1] + ny * h], [b[0] - nx * h, b[1] - ny * h], [a[0] - nx * h, a[1] - ny * h]];
}
export function floorBounds(floor, items = []) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
  for (const w of floor.walls) { add(...w.a); add(...w.b); }
  for (const b of floor.balconies || []) for (const p of b.pts) add(...p);
  for (const it of items) add(it.x, it.y);
  if (!isFinite(x0)) return null;
  return { x0, y0, x1, y1 };
}

// open edges of a loft: polygon sides away from walls, minus the stair opening, plus the sides of that opening
export function openEdges(pts, walls, stairs = []) {
  // a wall that runs along the edge replaces the railing; one that the railing meets at an angle does not
  const nearWall = (p, d) => walls.some((w) => { const [x, y] = wallDir(w); return distToSeg(p, w.a, w.b) < w.t / 2 + (Math.abs(d[0] * y - d[1] * x) < 0.35 ? 0.16 : 0); }), out = [], STEP = 0.05;
  const run = (a, b, open) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.max(1, Math.round(L / STEP)); let s = -1;
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i <= n; i++) { const ok = i < n && open(at((i + 0.5) / n), dir); if (ok && s < 0) s = i; if (!ok && s >= 0) { if ((i - s) * (L / n) > 0.12) out.push([at(s / n), at(i / n)]); s = -1; } }
  };
  pts.forEach((p, i) => run(p, pts[(i + 1) % pts.length], (q, d) => !nearWall(q, d) && !stairs.some((c) => pointInPoly(q, c))));
  // stair corners: 0,1 at the top end, 2,3 at the bottom; people step off over the top edge
  for (const c of stairs) for (const [a, b] of [[c[1], c[2]], [c[3], c[0]]]) run(a, b, (q, d) => pointInPoly(q, pts) && !nearWall(q, d));
  return out;
}

// ---------------------------------------------------------------- raster analysis
const RES = 0.05;
// opts.outline: only what lies inside this polygon counts (a loft); opts.above: ignore openings that end below this height;
// opts.raised: outlines of raised floors in the room. They stay part of it, but their floor is not free and is counted apart (r.under)
export function analyzeFloor(floor, obstacles = [], opts = {}) {
  const bb = floorBounds(floor);
  if (!bb) return { rooms: [], grid: null, openingsInfo: [] };
  const m = 0.6, x0 = bb.x0 - m, y0 = bb.y0 - m;
  const nx = Math.ceil((bb.x1 - bb.x0 + 2 * m) / RES), ny = Math.ceil((bb.y1 - bb.y0 + 2 * m) / RES);
  const N = nx * ny, wall = new Uint8Array(N);
  const cx = (i) => x0 + (i + 0.5) * RES, cy = (j) => y0 + (j + 0.5) * RES;
  for (const w of floor.walls) {
    const half = Math.max(w.t / 2, RES * 0.75);
    const i0 = Math.max(0, Math.floor((Math.min(w.a[0], w.b[0]) - half - x0) / RES)), i1 = Math.min(nx - 1, Math.ceil((Math.max(w.a[0], w.b[0]) + half - x0) / RES));
    const j0 = Math.max(0, Math.floor((Math.min(w.a[1], w.b[1]) - half - y0) / RES)), j1 = Math.min(ny - 1, Math.ceil((Math.max(w.a[1], w.b[1]) + half - y0) / RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (distToSeg([cx(i), cy(j)], w.a, w.b) <= half) wall[j * nx + i] = 1;
  }
  // flood fill the outside from the border, then label rooms
  const region = new Int32Array(N).fill(-2); // -2 unvisited, -1 wall, 0 outside, k>0 room
  for (let k = 0; k < N; k++) if (wall[k]) region[k] = -1;
  if (opts.outline) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (region[k] === -2 && !pointInPoly([cx(i), cy(j)], opts.outline)) region[k] = 0; }
  const stack = new Int32Array(N);
  const fill = (seed, label) => {
    let sp = 0, count = 0; stack[sp++] = seed; region[seed] = label;
    while (sp) {
      const k = stack[--sp]; count++;
      const i = k % nx, j = (k / nx) | 0;
      if (i > 0 && region[k - 1] === -2) { region[k - 1] = label; stack[sp++] = k - 1; }
      if (i < nx - 1 && region[k + 1] === -2) { region[k + 1] = label; stack[sp++] = k + 1; }
      if (j > 0 && region[k - nx] === -2) { region[k - nx] = label; stack[sp++] = k - nx; }
      if (j < ny - 1 && region[k + nx] === -2) { region[k + nx] = label; stack[sp++] = k + nx; }
    }
    return count;
  };
  for (let i = 0; i < nx; i++) { if (region[i] === -2) fill(i, 0); const k = (ny - 1) * nx + i; if (region[k] === -2) fill(k, 0); }
  for (let j = 0; j < ny; j++) { if (region[j * nx] === -2) fill(j * nx, 0); const k = j * nx + nx - 1; if (region[k] === -2) fill(k, 0); }
  const rooms = [];
  let label = 1;
  for (let k = 0; k < N; k++) {
    if (region[k] !== -2) continue;
    const count = fill(k, label);
    rooms.push({ rid: label, cells: count, area: count * RES * RES });
    label++;
  }
  const grid = { x0, y0, nx, ny, res: RES, region, wall };
  const at = (x, y) => { const i = Math.floor((x - x0) / RES), j = Math.floor((y - y0) / RES); return i < 0 || j < 0 || i >= nx || j >= ny ? 0 : region[j * nx + i]; };
  grid.at = at;
  // room stats: centroid, bbox, rects
  const byRid = new Map(rooms.map((r) => [r.rid, Object.assign(r, { sx: 0, sy: 0, bx0: 1e9, by0: 1e9, bx1: -1e9, by1: -1e9, rects: [] })]));
  for (let j = 0; j < ny; j++) {
    let runStart = -1, runRid = 0;
    for (let i = 0; i <= nx; i++) {
      const rid = i < nx ? region[j * nx + i] : -9;
      if (rid > 0) { const r = byRid.get(rid); r.sx += cx(i); r.sy += cy(j); r.bx0 = Math.min(r.bx0, cx(i)); r.bx1 = Math.max(r.bx1, cx(i)); r.by0 = Math.min(r.by0, cy(j)); r.by1 = Math.max(r.by1, cy(j)); }
      if (rid !== runRid) {
        if (runRid > 0) byRid.get(runRid).rects.push([x0 + runStart * RES, y0 + j * RES, x0 + i * RES, y0 + (j + 1) * RES]);
        runRid = rid; runStart = i;
      }
    }
  }
  for (const r of rooms) {
    r.cx = r.sx / r.cells; r.cy = r.sy / r.cells;
    // merge vertically stacked identical runs
    const merged = []; const open = new Map();
    for (const rc of r.rects) {
      const key = rc[0].toFixed(3) + '|' + rc[2].toFixed(3); const prev = open.get(key);
      if (prev && Math.abs(prev[3] - rc[1]) < 1e-6) prev[3] = rc[3]; else { const n = rc.slice(); merged.push(n); open.set(key, n); }
    }
    r.rects = merged;
  }
  // labels from seeds
  const named = new Set();
  for (const lab of floor.rooms || []) {
    const rid = at(lab.x, lab.y);
    if (rid > 0 && !named.has(rid)) { const r = byRid.get(rid); r.label = lab; r.name = lab.name; r.type = lab.type; named.add(rid); }
  }
  for (const r of rooms) {
    if (!r.type && opts.outline) { r.type = 'loft'; r.name = ''; }
    if (!r.type) { r.type = r.area < 0.6 ? 'shaft' : r.area < 3 ? 'storage' : 'other'; r.name = ''; }
  }
  if (opts.outline && rooms.length === 1) { const a = polyArea(opts.outline); if (Math.abs(a - rooms[0].area) < 0.03 * a) rooms[0].area = a; }   // nothing cut off: use the exact outline
  const under = opts.raised?.length ? opts.raised : null;
  for (const r of rooms) r.under = 0;
  if (under) {
    const sum = new Map();
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const rid = region[j * nx + i]; if (rid <= 0) continue;
      if (under.some((q) => pointInPoly([cx(i), cy(j)], q))) byRid.get(rid).under += RES * RES;
      else { const e = sum.get(rid) || sum.set(rid, [0, 0, 0]).get(rid); e[0] += cx(i); e[1] += cy(j); e[2]++; }
    }
    for (const [rid, [x, y, n]] of sum) { const r = byRid.get(rid); if (r.under > 0) { r.cx = x / n; r.cy = y / n; } }
  }
  // openings: which room they belong to and outward direction
  const openingsInfo = [];
  for (const w of floor.walls) {
    const [dx, dy] = wallDir(w), [nx2, ny2] = [-dy, dx];
    for (const o of w.openings || []) {
      if (opts.above != null && (o.type !== 'window' || (o.sill || 0) + o.h < opts.above + 0.15)) continue;
      const p = [w.a[0] + dx * o.pos, w.a[1] + dy * o.pos], off = w.t / 2 + 0.12;
      const r1 = at(p[0] + nx2 * off, p[1] + ny2 * off), r2 = at(p[0] - nx2 * off, p[1] - ny2 * off);
      let roomRid = 0, out = null;
      if (r1 > 0 && r2 <= 0) { roomRid = r1; out = [-nx2, -ny2]; } else if (r2 > 0 && r1 <= 0) { roomRid = r2; out = [nx2, ny2]; }
      openingsInfo.push({ wall: w, o, p, roomRid, out, rooms: [r1, r2] });
    }
  }
  // free-space circle per room (distance transform), obstacles = item footprints
  const free = new Uint8Array(N);
  for (let k = 0; k < N; k++) free[k] = region[k] > 0 ? 1 : 0;
  for (const corners of under ? obstacles.concat(under) : obstacles) {
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
    for (const [x, y] of corners) { bx0 = Math.min(bx0, x); by0 = Math.min(by0, y); bx1 = Math.max(bx1, x); by1 = Math.max(by1, y); }
    const i0 = Math.max(0, Math.floor((bx0 - x0) / RES)), i1 = Math.min(nx - 1, Math.ceil((bx1 - x0) / RES));
    const j0 = Math.max(0, Math.floor((by0 - y0) / RES)), j1 = Math.min(ny - 1, Math.ceil((by1 - y0) / RES));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (pointInPoly([cx(i), cy(j)], corners)) free[j * nx + i] = 0;
  }
  const D = new Float32Array(N);
  for (let k = 0; k < N; k++) D[k] = free[k] ? 1e9 : 0;
  const a = 1, b = Math.SQRT2;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i; if (!D[k]) continue;
    let v = D[k];
    if (i > 0) v = Math.min(v, D[k - 1] + a);
    if (j > 0) { v = Math.min(v, D[k - nx] + a); if (i > 0) v = Math.min(v, D[k - nx - 1] + b); if (i < nx - 1) v = Math.min(v, D[k - nx + 1] + b); }
    D[k] = v;
  }
  for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
    const k = j * nx + i; if (!D[k]) continue;
    let v = D[k];
    if (i < nx - 1) v = Math.min(v, D[k + 1] + a);
    if (j < ny - 1) { v = Math.min(v, D[k + nx] + a); if (i < nx - 1) v = Math.min(v, D[k + nx + 1] + b); if (i > 0) v = Math.min(v, D[k + nx - 1] + b); }
    D[k] = v;
  }
  for (const r of rooms) { r.freeD = 0; r.freeAt = [r.cx, r.cy]; }
  for (let k = 0; k < N; k++) {
    const rid = region[k]; if (rid <= 0 || !free[k]) continue;
    const r = byRid.get(rid), d = (D[k] - 0.5) * RES * 2;
    if (d > r.freeD) { r.freeD = d; r.freeAt = [cx(k % nx), cy((k / nx) | 0)]; }
  }
  // labels sit in the middle of the room, or on the largest free spot when furniture stands there
  for (const r of rooms) { const i = Math.floor((r.cx - x0) / RES), j = Math.floor((r.cy - y0) / RES), k = j * nx + i; r.at = region[k] === r.rid && free[k] ? [r.cx, r.cy] : r.freeAt; }
  return { rooms, grid, openingsInfo, byRid };
}

// floor area inside the outer walls, inner walls included, which is how Swedish living area is measured.
// Plans print a raised floor or loft as an area of its own, so the floor under it is left out.
export function homeArea(floor, an) {
  let sum = an.rooms.filter((r) => r.area > 0.4).reduce((q, r) => q + r.area - (r.under || 0), 0);
  for (const w of floor.walls) {
    const L = wallLen(w), [dx, dy] = wallDir(w), n = Math.max(1, Math.round(L / 0.1)), off = w.t / 2 + 0.1;
    for (let i = 0; i < n; i++) { const u = ((i + 0.5) * L) / n, x = w.a[0] + dx * u, y = w.a[1] + dy * u; if (an.grid.at(x - dy * off, y + dx * off) > 0 && an.grid.at(x + dy * off, y - dx * off) > 0) sum += (L / n) * w.t; }
  }
  return sum;
}
