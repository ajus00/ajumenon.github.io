// puts the place together, square by square
import { W, U, ground, rng, pick, clamp, lerp, SEA } from './data.js';
import { L, S, scene, worldMaterial, groundMaterial, waterMaterial } from './gfx.js';
import { Geo, rgb, offset } from './geo.js';
import { house, doors } from './houses.js';
import { landmark } from './landmarks.js';
import { open } from './bridges.js';
const T = window.THREE, WHITE = rgb('#ffffff');
export const tiles = [], mats = {}, wallStyle = []; export let seaMesh, canalMesh; export const farLand = [];
const SURF = { asph: ['asphalt', .035, 4.2], paver: ['paver', .035, 2.6], walk: ['stone', .045, 3.6], foot: ['earth', .02, 3], footpath: ['tiles', .16, 2.4] };
const cellOf = (x, z) => { const c = W.chunk, i = clamp(Math.floor((x - W.x0) / c.C), 0, c.nx - 1), j = clamp(Math.floor((z - W.z0) / c.C), 0, c.nz - 1); return j * c.nx + i; };
function terrain(c) {
  const [p, h, ix] = c.t, n = p.length / 2, P = new Float32Array(n * 3), N = new Int8Array(n * 4); for (let i = 0; i < n; i++) { const x = p[i * 2] * U, z = p[i * 2 + 1] * U; P[i * 3] = x; P[i * 3 + 1] = h[i] / 256; P[i * 3 + 2] = z; if (h[i]) { const e = 1.2, dx = ground(x + e, z) - ground(x - e, z), dz = ground(x, z + e) - ground(x, z - e), l = Math.hypot(dx, 2 * e, dz); N[i * 4] = -dx / l * 127; N[i * 4 + 1] = 2 * e / l * 127; N[i * 4 + 2] = -dz / l * 127; } else N[i * 4 + 1] = 127; }
  const I = new Uint16Array(ix.length); for (let i = 0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], d = ix[i + 2]; const ar = (P[b * 3] - P[a * 3]) * (P[d * 3 + 2] - P[a * 3 + 2]) - (P[b * 3 + 2] - P[a * 3 + 2]) * (P[d * 3] - P[a * 3]); I[i] = a; if (ar < 0) { I[i + 1] = b; I[i + 2] = d; } else { I[i + 1] = d; I[i + 2] = b; } }
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(N, 4, true)); g.setIndex(new T.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
const WALLC = ['#f1ece0', '#e9dfc6', '#efe3b8', '#d9dcd2', '#e3cdb4', '#cfdadd', '#e9d0c4', '#f3f0e8'];
function compound(g, p, o, k) {                            // a wall along the street
  const b = W.B[o], r = rng(o * 31 + 7), q = r(), col = rgb(pick(r, WALLC)), h = 1.35 + r() * .5, fort = b.fort; let lay = q < (fort ? .74 : .58) ? 'cwall' : q < .70 ? 'laterite' : q < .78 ? 'brick' : q < .90 ? 'jali' : 'plain', hh = lay === 'jali' ? 1.45 : h; const d = .1; wallStyle[k] = hh; let u = r() * 3;
  const n = p.length / 2; for (let i = 0; i < n - 1; i++) { const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0); if (l < .02) continue; const nx = -(z1 - z0) / l * d, nz = (x1 - x0) / l * d, s = lay === 'laterite' || lay === 'brick' ? 2.4 : 3.2, u1 = u + l / s, v1 = lay === 'cwall' ? 1 : hh / s; g.mat(L[lay], lay === 'jali' ? rgb('#ffffff') : col); g.wall(x0 + nx, z0 + nz, x1 + nx, z1 + nz, 0, hh, u, u1, 0, v1); g.wall(x1 - nx, z1 - nz, x0 - nx, z0 - nz, 0, hh, u, u1, 0, v1); g.mat(L.concrete, rgb('#b9b4a8')); const c = .035, a = 1 + c / d; g.quad([x0 + nx * a, hh, z0 + nz * a], [x1 + nx * a, hh, z1 + nz * a], [x1 - nx * a, hh, z1 - nz * a], [x0 - nx * a, hh, z0 - nz * a], [u, 0], [u1, 0], [u1, .1], [u, .1]); g.wall(x0 + nx * a, z0 + nz * a, x1 + nx * a, z1 + nz * a, hh - .07, hh, u, u1, 0, .02); g.wall(x1 - nx * a, z1 - nz * a, x0 - nx * a, z0 - nz * a, hh - .07, hh, u, u1, 0, .02);
    if (i === 0) g.wall(x0 - nx, z0 - nz, x0 + nx, z0 + nz, 0, hh, 0, .06, 0, v1); if (i === n - 2) g.wall(x1 + nx, z1 + nz, x1 - nx, z1 - nz, 0, hh, 0, .06, 0, v1); u = u1; }
}
const GATEC = ['#3c5a78', '#7a2f28', '#3f6b4a', '#4a4a4e', '#8a6a34', '#2f6f78', '#b8b4aa', '#5a4a6a'];
export const gateLeaf = [];
export function gate(g, t, i) {
  const b = W.B[t.b], r = rng(t.b * 17 + 3), dx = t.x1 - t.x0, dz = t.z1 - t.z0, l = Math.hypot(dx, dz), ux = dx / l, uz = dz / l, h = 1.55 + r() * .3, a = Math.atan2(uz, ux), pc = rgb(pick(r, WALLC)); let nx = -uz, nz = ux; if ((b.cx - t.x0) * nx + (b.cz - t.z0) * nz < 0) { nx = -nx; nz = -nz; } t.nx = nx; t.nz = nz; t.w = l;
  for (const [x, z] of [[t.x0, t.z0], [t.x1, t.z1]]) { g.mat(L.cwall, pc); g.box(x, -.6, z, .19, h + .72, .19, a, 1.7, false); g.mat(L.concrete, rgb('#d8d2c4')); g.box(x, h + .12, z, .25, .09, .25, a, 3.2, true, true); }
  const open = r() < .42 || l < 2; t.open = open; g.mat(L.gate, rgb(pick(r, GATEC))); const hw = l / 2 - .2, y0 = .08, y1 = h - .05;
  for (const s of [0, 1]) { const px = s ? t.x1 - ux * .2 : t.x0 + ux * .2, pz = s ? t.z1 - uz * .2 : t.z0 + uz * .2, sg = s ? -1 : 1, th = open ? 1.35 + r() * .25 : 0, ex = ux * sg * Math.cos(th) + nx * Math.sin(th), ez = uz * sg * Math.cos(th) + nz * Math.sin(th), qx = px + ex * hw, qz = pz + ez * hw; if (l < 2 && s) continue; const w = l < 2 ? 2 : 1, rx = px + ex * hw * w, rz = pz + ez * hw * w; g.wall(px, pz, rx, rz, y0, y1, s ? 1 : 0, .5, 0, 1); g.wall(rx, rz, px, pz, y0, y1, .5, s ? 1 : 0, 0, 1); }
}
export function build(progress) {
  mats.world = worldMaterial(); mats.ground = groundMaterial(); mats.mark = worldMaterial(); mats.mark.polygonOffset = true; mats.mark.polygonOffsetFactor = -2; mats.mark.polygonOffsetUnits = -4;
  const C = W.chunk, n = C.nx * C.nz, by = k => Array.from({ length: n }, () => []), hs = by(), ws = by(), gs = by(), ks = by(), cs = by(), ps = by(), qs = by(), ds = by();
  W.B.forEach(b => hs[cellOf(b.cx, b.cz)].push(b)); W.walls.forEach((p, i) => ws[cellOf(p[0], p[1])].push(i)); W.gates.forEach((g, i) => gs[cellOf(g.x0, g.z0)].push(g)); const cut = (ls, to) => { for (const p of ls) { let s = 0, c = cellOf(p[0], p[1]); for (let i = 1; i < p.length / 2; i++) { const d = cellOf(p[i * 2], p[i * 2 + 1]); if (d !== c || i === p.length / 2 - 1) { to[c].push(p.subarray(s * 2, i * 2 + 2)); s = i; c = d; } } } }; cut(W.kerb, ks); cut(W.canal, cs); cut(W.parapet.flatMap(open), ps); cut(W.quay, qs);
  marks(ds); const G = new Geo(32768), D = new Geo(4096); let k = 0;
  const step = () => {
    const t0 = performance.now();
    while (k < n && performance.now() - t0 < 40) {
      const c = C.list[k], t = { x: W.x0 + (c.x + .5) * C.C, z: W.z0 + (c.z + .5) * C.C, m: [] }; G.clear(); D.clear();
      for (const s in c.s) { const [lay, y, sz] = SURF[s], [p, ix] = c.s[s], q = new Float32Array(p.length); for (let i = 0; i < p.length; i++) q[i] = p[i] * U; G.mat(L[lay], WHITE); G.flat(q, y, sz, true, 1, ix); }
      for (const p of ks[k]) { G.mat(L.kerb, WHITE); let u = 0; for (let i = 0; i < p.length / 2 - 1; i++) { const l = Math.hypot(p[i * 2 + 2] - p[i * 2], p[i * 2 + 3] - p[i * 2 + 1]); G.wall(p[i * 2], p[i * 2 + 1], p[i * 2 + 2], p[i * 2 + 3], -.02, .16, u, u + l / 2.4, 0, .06); u += l / 2.4; } }
      for (const p of cs[k]) { let u = 0; for (let i = 0; i < p.length / 2 - 1; i++) { const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0); if (l < .02) continue; const nx = -(z1 - z0) / l * .28, nz = (x1 - x0) / l * .28; G.mat(L.quay, WHITE); G.wall(x1, z1, x0, z0, -2.4, .42, (u + l) / 3, u / 3, 0, .94, .55, 1); G.wall(x0 + nx, z0 + nz, x1 + nx, z1 + nz, -.05, .42, u / 3, (u + l) / 3, 0, .15); G.mat(L.concrete, WHITE); G.quad([x0 + nx, .42, z0 + nz], [x1 + nx, .42, z1 + nz], [x1, .42, z1], [x0, .42, z0], [u / 3, 0], [(u + l) / 3, 0], [(u + l) / 3, .1], [u / 3, .1]); u += l; } }
      for (const p of ps[k]) for (let i = 0; i < p.length / 2 - 1; i++) { const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0); if (l < .05) continue; const nx = -(z1 - z0) / l * .11, nz = (x1 - x0) / l * .11, w = l / 3.2; G.mat(L.cwall, rgb('#e9e4d6')); G.wall(x0 + nx, z0 + nz, x1 + nx, z1 + nz, -.65, .85, 0, w, 0, .8); G.wall(x1 - nx, z1 - nz, x0 - nx, z0 - nz, -.65, .85, 0, w, 0, .8); G.mat(L.concrete, WHITE); G.quad([x0 + nx, .85, z0 + nz], [x1 + nx, .85, z1 + nz], [x1 - nx, .85, z1 - nz], [x0 - nx, .85, z0 - nz], [0, 0], [w, 0], [w, .07], [0, .07]); }
      for (const p of qs[k]) for (let i = 0; i < p.length / 2 - 1; i++) { const x0 = p[i * 2], z0 = p[i * 2 + 1], x1 = p[i * 2 + 2], z1 = p[i * 2 + 3], l = Math.hypot(x1 - x0, z1 - z0) / 3; G.mat(L.quay, WHITE); G.wall(x0, z0, x1, z1, -3.2, .02, 0, l, 0, 1); G.wall(x1, z1, x0, z0, -3.2, .02, 0, l, 0, 1); }
      for (const b of hs[k]) if (!landmark(G, b)) house(G, b); for (const i of ws[k]) compound(G, W.walls[i], W.wallo[i], i); for (const q of gs[k]) gate(G, q);
      for (const f of ds[k]) f(D);
      const add = (geo, mat, cast, far) => { const m = new T.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = cast; m.matrixAutoUpdate = false; m.userData.far = far; scene.add(m); t.m.push(m); };
      if (c.t) add(terrain(c), mats.ground, false, 1); if (G.ni) add(G.make(), mats.world, true, 1); if (D.ni) add(D.make(), mats.mark, false, .28); tiles.push(t); k++;
    } return k / n;
  }; return step;
}
/* ---------- paint on the streets ---------- */
export const crossings = [];
function marks(ds) {
  const at = (e, s) => { const L_ = e.L; let i = 1; while (i < L_.length - 1 && L_[i] < s) i++; const t = clamp((s - L_[i - 1]) / (L_[i] - L_[i - 1] || 1)), x = lerp(e.p[i * 2 - 2], e.p[i * 2], t), z = lerp(e.p[i * 2 - 1], e.p[i * 2 + 1], t), dx = e.p[i * 2] - e.p[i * 2 - 2], dz = e.p[i * 2 + 1] - e.p[i * 2 - 1], l = Math.hypot(dx, dz) || 1; return [x, z, dx / l, dz / l]; };
  const strip = (e, s0, s1, off, w) => { const m = at(e, (s0 + s1) / 2), c = cellOf(m[0], m[1]), n = Math.max(1, Math.round((s1 - s0) / 3)); ds[c].push(g => { g.mat(L.mark, WHITE); for (let i = 0; i < n; i++) { const a = at(e, lerp(s0, s1, i / n)), b = at(e, lerp(s0, s1, (i + 1) / n)), P = (q, o) => [q[0] - q[3] * o, .045, q[1] + q[2] * o], l = (s1 - s0) / n / 3.2; g.quad(P(a, off + w / 2), P(b, off + w / 2), P(b, off - w / 2), P(a, off - w / 2), [0, 0], [l, 0], [l, .05], [0, .05]); } }); };
  for (const e of W.edges) if (e.t === 'main' || e.t === 'wide') { const a = W.nodes[e.a].e.length > 2 ? 7.5 : 0, b = W.nodes[e.b].e.length > 2 ? 7.5 : 0; for (let s = a + 1; s + 2.6 < e.len - b; s += 6) strip(e, s, s + 2.6, 0, .13);
    if (e.len > 46 && (e.i * 7) % 3 === 0) { const s = e.len > 90 ? e.len * .5 : e.a % 2 ? 9 : e.len - 9, w = e.w; crossings.push({ e, s, at: at(e, s) }); for (let o = -w / 2 + .5; o < w / 2 - .3; o += .95) strip(e, s - 1.4, s + 1.4, o, .48); for (const q of [-3.2, 3.2]) { const m = at(e, s + q), c = cellOf(m[0], m[1]); ds[c].push(g => { g.mat(L.mark, WHITE); const h = w / 2 - .3; g.quad([m[0] - m[3] * h + m[2] * .15, .045, m[1] + m[2] * h + m[3] * .15], [m[0] + m[3] * h + m[2] * .15, .045, m[1] - m[2] * h + m[3] * .15], [m[0] + m[3] * h - m[2] * .15, .045, m[1] - m[2] * h - m[3] * .15], [m[0] - m[3] * h - m[2] * .15, .045, m[1] + m[2] * h - m[3] * .15], [0, 0], [2, 0], [2, .1], [0, .1]); }); } } }
}
export function water() {
  const flat = (p, ix, y, extra = []) => { const n = p.length / 2, P = [], I = []; for (let i = 0; i < n; i++) P.push(p[i * 2], y, p[i * 2 + 1]); for (let i = 0; i < ix.length; i += 3) { const a = ix[i], b = ix[i + 1], c = ix[i + 2], ar = (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]); ar < 0 ? I.push(a, b, c) : I.push(a, c, b); } for (const [x0, z0, x1, z1] of extra) { const o = P.length / 3; P.push(x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0); I.push(o, o + 1, o + 2, o, o + 2, o + 3); } const q = new T.BufferGeometry(); q.setAttribute('position', new T.Float32BufferAttribute(P, 3)); q.setIndex(I); q.computeBoundingSphere(); return q; }, far = 4200;
  seaMesh = new T.Mesh(flat(W.seaw[0], W.seaw[1], SEA, [[-far, -far, W.x1, W.z0], [-far, W.z0, W.x0, far], [W.x1, -far, far, W.z0 + 74]]), waterMaterial(false)); seaMesh.renderOrder = 2; seaMesh.frustumCulled = false; scene.add(seaMesh);
  canalMesh = new T.Mesh(flat(W.canalw[0], W.canalw[1], SEA), waterMaterial(true)); scene.add(canalMesh);
  // the land goes on behind the last street, low and green, so the town has no edge
  const G = groundMaterial(), pl = (x0, z0, x1, z1, y) => { const g = new T.PlaneGeometry(x1 - x0, z1 - z0, 1, 1); g.rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, y, (z0 + z1) / 2); const m = new T.Mesh(g, G); m.receiveShadow = true; scene.add(m); farLand.push(m); }; if (!W.far) { pl(W.x1 - .5, W.z0 + 72, W.x1 + 900, W.z1 + 900, -.02); pl(W.x0 + 62, W.z1 - .5, W.x1 + 1, W.z1 + 900, -.02); }
}
export function cull(cx, cz, far) { for (const t of tiles) { const d = Math.hypot(t.x - cx, t.z - cz) - 70; for (const m of t.m) m.visible = d < far * m.userData.far; } }
