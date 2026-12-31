// the world as numbers: unpacks world.json + worlddata.js
export const U = 1 / 32;
export const W = {};                                     // everything about the place
const TA = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array, i4: Int32Array, f4: Float32Array };
let BUF = null;
const A = a => new TA[a[2]](BUF, a[0], a[1]);
export const b64 = t => { const s = atob(t), n = s.length, u = new Uint8Array(n); for (let i = 0; i < n; i++) u[i] = s.charCodeAt(i); return u.buffer; };
export const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = () => { s.remove(); ok(); }; s.onerror = () => no(new Error('missing ' + src)); document.head.append(s); });
const lines = a => { if (!a) return []; const n = A(a[0]), p = A(a[1]), out = []; let o = 0; for (const k of n) { const q = new Float32Array(k * 2); for (let i = 0; i < k * 2; i++) q[i] = p[o++] * U; out.push(q); } return out; };
const pts = a => Float32Array.from(A(a), v => v * U);
export async function loadWorld(base = '') {
  const [j] = await Promise.all([fetch(base + 'world.json').then(r => r.json()), script(base + 'worlddata.js')]); BUF = b64(window.WORLD_DATA); window.WORLD_DATA = null;
  W.rect = j.rect; [W.x0, W.z0, W.x1, W.z1] = j.rect; W.at = j.at; W.nets = j.nets; W.pitch = j.pitch; W.plot = j.plot; W.zone = j.zone; W.homeB = j.homeB;
  // heights: run-length coded
  { const h = j.h, r = A(h.d), g = new Uint8Array(h.w * h.h); let o = 0; for (let i = 0; i < r.length; i += 3) { const n = r[i] | r[i + 1] << 8; if (r[i + 2]) g.fill(r[i + 2], o, o + n); o += n; } W.hg = g; W.hw = h.w; W.hh = h.h; W.hk = 1 / h.k; }
  W.chunk = { C: j.chunk.C, nx: j.chunk.nx, nz: j.chunk.nz, list: j.chunk.list.map(c => { const s = {}; for (const k in c.s) s[k] = [A(c.s[k][0]), A(c.s[k][1])]; return { x: c.x, z: c.z, t: c.t && c.t.map(A), s }; }) };
  W.kerb = lines(j.kerb); W.canal = lines(j.canal); W.parapet = lines(j.parapet); W.quay = lines(j.quay); W.seaw = [pts(j.sea[0]), A(j.sea[1])]; W.canalw = [pts(j.canalw[0]), A(j.canalw[1])];
  { const n = j.net, p = lines(n.p), N = pts(n.n); W.names = n.names; W.nodes = []; for (let i = 0; i < N.length; i += 2) W.nodes.push({ i: i / 2, x: N[i], z: N[i + 1], e: [] }); W.edges = n.e.map((e, i) => { const q = p[i], L = new Float32Array(q.length / 2); for (let k = 1; k < L.length; k++) L[k] = L[k - 1] + Math.hypot(q[k * 2] - q[k * 2 - 2], q[k * 2 + 1] - q[k * 2 - 1]); const o = { i, a: e[0], b: e[1], t: n.ty[e[2]], n: e[3] < 0 ? '' : n.names[e[3]], w: e[4], p: q, L, len: L[L.length - 1] }; W.nodes[e[0]].e.push(o); if (e[0] !== e[1]) W.nodes[e[1]].e.push(o); return o; }); }
  { const b = j.b, at = A(b.at), p = lines(b.p), rn = A(b.rn), r = A(b.r), ra = A(b.ra); let o = 0; W.B = p.map((q, i) => { const a = i * b.k, rects = []; for (let k = 0; k < rn[i]; k++, o++) rects.push([r[o * 4] * U, r[o * 4 + 1] * U, r[o * 4 + 2] * U, r[o * 4 + 3] * U, ra[o] / 8000]); let cx = 0, cz = 0; for (let k = 0; k < q.length; k += 2) { cx += q[k]; cz += q[k + 1]; } cx /= q.length / 2; cz /= q.length / 2; return { i, p: q, kind: b.kinds[at[a]], fl: at[a + 1], fh: at[a + 2] / 20, roof: b.roofs[at[a + 3]], front: at[a + 4], seed: at[a + 5] | at[a + 6] << 8, d: at[a + 7] / 8, fort: at[a + 8], rects, cx, cz }; }); W.bn = b.names; for (const k in b.names) W.B[b.names[k]].name = k; }
  W.walls = lines(j.walls); W.wallo = A(j.wallo); { const g = pts(j.gates[0]), o = A(j.gates[1]); W.gates = [...o].map((b, i) => ({ b, x0: g[i * 4], z0: g[i * 4 + 1], x1: g[i * 4 + 2], z1: g[i * 4 + 3] })); }
  const list = (a, f) => { const p = pts(a[0]), r = a.slice(1).map(A), out = []; for (let i = 0; i < p.length / 2; i++) out.push(f(p[i * 2], p[i * 2 + 1], i, r)); return out; };
  W.trees = list(j.trees, (x, z, i, r) => ({ x, z, t: r[0][i * 2], s: r[0][i * 2 + 1] / 100 })); W.poles = list(j.poles, (x, z, i, r) => ({ x, z, a: r[0][i] / 8000, big: r[1][i] })); { const w = A(j.wires); W.wires = []; for (let i = 0; i < w.length; i += 2) W.wires.push([w[i], w[i + 1]]); }
  W.rocks = list(j.rocks, (x, z, i, r) => ({ x, z, s: r[0][i] / 100 })); W.bench = list(j.bench, (x, z, i, r) => ({ x, z, a: r[0][i] / 8000 })); W.olamp = list(j.olamp, (x, z, i, r) => ({ x, z, a: r[0][i] / 8000 })); W.bins = list([j.bins], (x, z) => ({ x, z })); W.lit = list(j.lit, (x, z, i, r) => ({ x, z, k: r[0][i] }));
  return W;
}
export const SEA = -1.2;
export const far = { h: null, s: null };                    // the land beyond Fort Kochi: height and surface, set by land2.js
export const isFar = (x, z) => far.h !== null && (x > W.x1 - .02 || z > W.z1 - .02);
export function ground(x, z) {                             // height of the bare ground
  if (far.h !== null && (x > W.x1 - .02 || z > W.z1 - .02)) return far.h(x, z); if (x < W.x0 || z < W.z0) return -4; const u = Math.min(W.hw - 1.001, Math.max(0, x - W.x0 - .5)), v = Math.min(W.hh - 1.001, Math.max(0, z - W.z0 - .5)), i = u | 0, j = v | 0, a = u - i, b = v - j, g = W.hg, o = j * W.hw + i;
  return -((g[o] * (1 - a) + g[o + 1] * a) * (1 - b) + (g[o + W.hw] * (1 - a) + g[o + W.hw + 1] * a) * b) * W.hk;
}
export const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, lerp = (a, b, t) => a + (b - a) * t, sstep = (a, b, x) => { x = clamp((x - a) / (b - a)); return x * x * (3 - 2 * x); }, TAU = Math.PI * 2;
export const wrap = a => { a = (a + Math.PI) % TAU; return a < 0 ? a + Math.PI : a - Math.PI; };
export function rng(s) { s = (s * 2654435761) >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
export const pick = (r, a) => a[Math.min(a.length - 1, r() * a.length | 0)];
export function inside(p, x, z) { let c = false; for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) if ((p[i + 1] > z) !== (p[j + 1] > z) && x < (p[j] - p[i]) * (z - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) c = !c; return c; }

export const inCanal = (x, z) => { const [p, ix] = W.canalw; for (let i = 0; i < ix.length; i += 3) { const a = ix[i] * 2, b = ix[i + 1] * 2, c = ix[i + 2] * 2, d1 = (x - p[b]) * (p[a + 1] - p[b + 1]) - (p[a] - p[b]) * (z - p[b + 1]), d2 = (x - p[c]) * (p[b + 1] - p[c + 1]) - (p[b] - p[c]) * (z - p[c + 1]), d3 = (x - p[a]) * (p[c + 1] - p[a + 1]) - (p[c] - p[a]) * (z - p[a + 1]); if (!((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0))) return true; } return false; };
