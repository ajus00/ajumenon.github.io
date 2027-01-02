import { bin } from './core.js';
// the files of the Swedish cities: how they are read. One file for the whole town, and blocks of 4 x 4 tiles of 256 m
const TA = { i2: Int16Array, u2: Uint16Array, u1: Uint8Array, i1: Int8Array, u4: Uint32Array, i4: Int32Array };
const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258], LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0], DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577], DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
// unpacks gzip without the help of the browser (older phones)
export function inflate(src) {
  let p = 10; const flg = src[3]; if (flg & 4) p += 2 + src[p] + (src[p + 1] << 8); if (flg & 8) while (src[p++]); if (flg & 16) while (src[p++]); if (flg & 2) p += 2;
  const n = src.length, size = (src[n - 4] | src[n - 3] << 8 | src[n - 2] << 16 | src[n - 1] << 24) >>> 0, out = new Uint8Array(size); let op = 0, bit = 0, buf = 0;
  const get = k => { while (bit < k) { buf |= src[p++] << bit; bit += 8; } const v = buf & ((1 << k) - 1); buf >>>= k; bit -= k; return v; };
  const build = lens => { const count = new Uint16Array(16), sym = new Uint16Array(lens.length), offs = new Uint16Array(16); for (let i = 0; i < lens.length; i++) count[lens[i]]++; count[0] = 0; for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1]; for (let i = 0; i < lens.length; i++) if (lens[i]) sym[offs[lens[i]]++] = i; return { count, sym }; };
  const dec = h => { let code = 0, first = 0, idx = 0; for (let l = 1; l < 16; l++) { code |= get(1); const c = h.count[l]; if (code - c < first) return h.sym[idx + (code - first)]; idx += c; first += c; first <<= 1; code <<= 1; } throw new Error('the map file is damaged'); };
  let last; do {
    last = get(1); const type = get(2);
    if (type === 0) { bit = 0; buf = 0; const len = src[p] | src[p + 1] << 8; p += 4; out.set(src.subarray(p, p + len), op); op += len; p += len; continue; }
    let hl, hd; if (type === 1) { const l = new Uint8Array(288); l.fill(8, 0, 144); l.fill(9, 144, 256); l.fill(7, 256, 280); l.fill(8, 280, 288); hl = build(l); hd = build(new Uint8Array(30).fill(5)); }
    else { const nl = get(5) + 257, nd = get(5) + 1, nc = get(4) + 4, ord = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15], cl = new Uint8Array(19); for (let i = 0; i < nc; i++) cl[ord[i]] = get(3); const hc = build(cl), lens = new Uint8Array(nl + nd); let i = 0; while (i < nl + nd) { const s = dec(hc); if (s < 16) lens[i++] = s; else { let r, v = 0; if (s === 16) { v = lens[i - 1]; r = 3 + get(2); } else if (s === 17) r = 3 + get(3); else r = 11 + get(7); while (r--) lens[i++] = v; } } hl = build(lens.subarray(0, nl)); hd = build(lens.subarray(nl)); }
    for (; ;) { const s = dec(hl); if (s < 256) out[op++] = s; else if (s === 256) break; else { const k = s - 257, len = LB[k] + get(LE[k]), d = dec(hd), dist = DB[d] + get(DE[d]); for (let i = 0; i < len; i++, op++) out[op] = out[op - dist]; } }
  } while (!last); return out;
}
async function gunzip(u8) { if (typeof DecompressionStream !== 'undefined') try { return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()); } catch { } return inflate(u8); }
export async function unpack(u8) { const raw = await gunzip(u8), n = new DataView(raw.buffer, raw.byteOffset).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + n))), base = raw.byteOffset + 4 + n, A = {}; for (const k in meta.a) { const [t, off, cnt] = meta.a[k]; A[k] = new TA[t](raw.buffer, base + off, cnt); } return { meta, A }; }
// numbers stored as steps from one to the next
export const und16 = a => { let s = 0; const o = new Int16Array(a.length); for (let i = 0; i < a.length; i++) { s = (s + a[i]) << 16 >> 16; o[i] = s; } return o; };
export const undU16 = a => { let s = 0; const o = new Uint16Array(a.length); for (let i = 0; i < a.length; i++) { s = (s + a[i]) & 65535; o[i] = s; } return o; };
export const und32 = a => { let s = 0; const o = new Int32Array(a.length); for (let i = 0; i < a.length; i++) { s += a[i]; o[i] = s; } return o; };
const get = bin;
/* ---------- the town as a whole: streets, lights, far houses, land ---------- */
export const C = { id: null, E: [], N: [], ok: false };
export async function openCity(id, base = '') {
  const { meta, A } = await unpack(new Uint8Array(await get(`${base}se/${id}/city.bin`))); Object.assign(C, meta, { id, base, A, sets: new Set(meta.sets) });
  const a = und32(A.e0), b = und32(A.e1), px = und32(A.px), pz = und32(A.pz), E = C.E = [], N = C.N = []; { const x = und32(A.nx), z = und32(A.nz); for (let i = 0; i < x.length; i++) N.push({ i, x: x[i] / 50, z: z[i] / 50, j: A.nj[i], e: [] }); }
  let o = 0, ob = 0; for (let i = 0; i < a.length; i++) {
    const n = A.pc[i], p = new Float32Array(n * 2), L = new Float32Array(n); for (let k = 0; k < n; k++) { p[k * 2] = px[o + k] / 50; p[k * 2 + 1] = pz[o + k] / 50; if (k) L[k] = L[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]); } o += n; const f = A.e3[i];
    const e = { i, a: a[i], b: b[i], rk: A.e2[i], ow: f & 1, bridge: f & 2, tunnel: f & 4, rnd: f & 8, bus: f & 16, single: f & 32, priv: f & 64, drive: f & 128, v: A.e4[i], lf: A.e5[i], lb: A.e6[i], cw: A.e7[i] / 10, Lw: A.e8[i] / 10, Rw: A.e9[i] / 10, name: meta.names[A.e10[i]] || '', cut: [A.e11[i] / 10, A.e12[i] / 10], stop: [A.e13[i] / 10, A.e14[i] / 10], ctl: [A.e15[i], A.e16[i]], sig: [A.e17[i] - 1, A.e18[i] - 1], p, L, len: L[n - 1], cr: [], no: null };
    { const m = p.length, a0 = Math.hypot(p[2] - p[0], p[3] - p[1]) || 1, b0 = Math.hypot(p[m - 2] - p[m - 4], p[m - 1] - p[m - 3]) || 1; e.hd = [[-(p[2] - p[0]) / a0, -(p[3] - p[1]) / a0], [(p[m - 2] - p[m - 4]) / b0, (p[m - 1] - p[m - 3]) / b0]]; }   // the way one arrives at each end
    if (e.bridge) { e.by = new Float32Array(n); for (let k = 0; k < n; k++) e.by[k] = A.by[ob + k] / 100; ob += n; } e.lw = e.cw / Math.max(1, e.lf + e.lb); E.push(e); N[e.a].e.push([e, 0]); N[e.b].e.push([e, 1]);
  }
  { const ci = und32(A.c0); for (let i = 0; i < ci.length; i++) E[ci[i]].cr.push({ e: E[ci[i]], s: A.c1[i] / 10, k: A.c2[i], sig: A.c3[i] - 1, cyc: A.c4[i], id: i }); }
  for (const [ea, sa, eb, sb, only] of meta.no || []) { const e = E[ea]; (e.no ||= [[], []])[sa].push([eb, sb, only]); }
  // where to find streets quickly
  const S = C.cell = 128, grid = C.grid = new Map(); for (const e of E) { const seen = new Set(), put = (x, z) => { const key = Math.floor(x / S) * 4096 + Math.floor(z / S); if (!seen.has(key)) { seen.add(key); let g = grid.get(key); if (!g) grid.set(key, g = []); g.push(e); } }; for (let k = 0; k < e.p.length; k += 2) { put(e.p[k], e.p[k + 1]); if (k) { const x0 = e.p[k - 2], z0 = e.p[k - 1], dx = e.p[k] - x0, dz = e.p[k + 1] - z0, n = Math.ceil(Math.hypot(dx, dz) / 16); for (let i = 1; i < n; i++) put(x0 + dx * i / n, z0 + dz * i / n); } } }   // every cell a street passes through, not only those with a corner point in them
  C.ok = true; return C;
}
export function edgesNear(x, z, r, fn) { const S = C.cell, seen = nearSeen; seen.clear(); for (let i = Math.floor((x - r) / S); i <= Math.floor((x + r) / S); i++) for (let j = Math.floor((z - r) / S); j <= Math.floor((z + r) / S); j++) { const g = C.grid.get(i * 4096 + j); if (g) for (const e of g) if (!seen.has(e)) { seen.add(e); fn(e); } } } const nearSeen = new Set();
// a place on a street: metres from its start, metres to the left of its middle line. o = [x, z, dx, dz]
export function at(e, s, off = 0, o = [0, 0, 0, 0]) { const L = e.L, p = e.p; let a = 0, b = L.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (L[m] <= s) a = m; else b = m; } const t = Math.min(1, Math.max(0, (s - L[a]) / (L[b] - L[a] || 1))), x0 = p[a * 2], z0 = p[a * 2 + 1], dx = p[b * 2] - x0, dz = p[b * 2 + 1] - z0, l = Math.hypot(dx, dz) || 1; o[2] = dx / l; o[3] = dz / l; o[0] = x0 + dx * t + o[3] * off; o[1] = z0 + dz * t - o[2] * off; return o; }
// the nearest place on a street: [distance, metres along, side (left is positive)]
export function project(e, x, z, o = [0, 0, 0]) { const p = e.p, L = e.L; let bd = 1e9; for (let k = 0; k < L.length - 1; k++) { const ax = p[k * 2], az = p[k * 2 + 1], dx = p[k * 2 + 2] - ax, dz = p[k * 2 + 3] - az, ll = dx * dx + dz * dz || 1, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / ll)), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez; if (d < bd) { bd = d; o[1] = L[k] + Math.sqrt(ll) * t; o[2] = (dz * ex - dx * ez) / Math.sqrt(ll); } } o[0] = Math.sqrt(bd); return o; }
export function nearestEdge(x, z, r = 40, ok) { let b = null, bd = r; const q = [0, 0, 0]; edgesNear(x, z, r, e => { if (ok && !ok(e)) return; project(e, x, z, q); if (q[0] < bd) { bd = q[0]; b = { e, d: q[0], s: q[1], side: q[2] }; } }); return b; }
/* ---------- tiles ---------- */
const blocks = new Map(); let tickN = 0;
function block(bi, bj) { const k = bi + '_' + bj; if (!C.sets.has(k)) return null; let b = blocks.get(k); if (!b) { b = { t: 0, p: get(`${C.base}se/${C.id}/${k}.bin`).then(buf => { const n = new DataView(buf).getUint32(0, true); return { idx: JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))), buf, base: 4 + n }; }) }; b.p.catch(() => blocks.delete(k)); blocks.set(k, b); if (blocks.size > 14) { let old = null; for (const [q, v] of blocks) if (!old || v.t < old[1].t) old = [q, v]; blocks.delete(old[0]); } } b.t = ++tickN; return b.p; }
export const has = (tx, tz) => C.sets.has(Math.floor(tx / 4) + '_' + Math.floor(tz / 4));
export const warm = (tx, tz) => { const p = block(Math.floor(tx / 4), Math.floor(tz / 4)); if (p) p.catch(() => { }); };
export async function tile(tx, tz) { const p = block(Math.floor(tx / 4), Math.floor(tz / 4)); if (!p) return null; const b = await p, e = b.idx[tx + ',' + tz]; if (!e) return null; return unpack(new Uint8Array(b.buf, b.base + e[0], e[1])); }
