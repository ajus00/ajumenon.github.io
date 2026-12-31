// what is solid: walls, houses, trunks, posts. Everything is upright, so this works in the plane with heights
import { W, U, ground, clamp, inside, isFar, far } from './data.js';
import { wallStyle } from './world.js';
const C = 8, grid = new Map(), key = (i, j) => (i + 512) * 2048 + (j + 512);
let stamp = 0;
const put = (o, x0, z0, x1, z1) => { for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(z0 / C); j <= Math.floor(z1 / C); j++) { const k = key(i, j); let a = grid.get(k); if (!a) grid.set(k, a = []); a.push(o); } };
export function seg(x0, z0, x1, z1, top, r = .06, o = {}) { const s = { k: 0, x0, z0, x1, z1, top, r, q: 0, ...o }; put(s, Math.min(x0, x1) - r, Math.min(z0, z1) - r, Math.max(x0, x1) + r, Math.max(z0, z1) + r); return s; }
export function disc(x, z, r, top = 9, o = {}) { const s = { k: 1, x, z, r, top, q: 0, ...o }; put(s, x - r, z - r, x + r, z + r); return s; }
export function block(x, z, hx, hz, a, top, o = {}) { const R = Math.hypot(hx, hz), s = { k: 2, x, z, hx, hz, c: Math.cos(a), s: Math.sin(a), top, q: 0, ...o }; put(s, x - R, z - R, x + R, z + R); return s; }
export function drop(s) { s.off = true; }
export function near(x, z, r, fn) { const st = ++stamp; for (let i = Math.floor((x - r) / C); i <= Math.floor((x + r) / C); i++) for (let j = Math.floor((z - r) / C); j <= Math.floor((z + r) / C); j++) { const a = grid.get(key(i, j)); if (a) for (const s of a) if (s.q !== st) { s.q = st; if (!s.off) fn(s); } } }
/* ---------- what is under the feet ---------- */
export const SURFACE = ['earth', 'asphalt', 'paver', 'stone', 'path', 'footpath'];
let sm, sw, sh; const HGT = [0, .035, .035, .045, .02, .16];
export function init() {
  sw = Math.ceil((W.x1 - W.x0) * 2); sh = Math.ceil((W.z1 - W.z0) * 2); sm = new Uint8Array(sw * sh); const ord = { foot: 4, walk: 3, paver: 2, asph: 1, footpath: 5 };
  for (const c of W.chunk.list) for (const s in c.s) { const v = ord[s], [p, ix] = c.s[s]; for (let i = 0; i < ix.length; i += 3) { const q = [0, 1, 2].map(k => [(p[ix[i + k] * 2] * U - W.x0) * 2, (p[ix[i + k] * 2 + 1] * U - W.z0) * 2]); const y0 = Math.max(0, Math.ceil(Math.min(q[0][1], q[1][1], q[2][1]) - .5)), y1 = Math.min(sh - 1, Math.floor(Math.max(q[0][1], q[1][1], q[2][1]) - .5)); for (let y = y0; y <= y1; y++) { let a = 1e9, b = -1e9; for (let k = 0; k < 3; k++) { const [ax, ay] = q[k], [bx, by] = q[(k + 1) % 3], h = y + .5; if ((ay <= h) !== (by <= h)) { const x = ax + (bx - ax) * (h - ay) / (by - ay); a = Math.min(a, x); b = Math.max(b, x); } } for (let x = Math.max(0, Math.ceil(a - .5)); x <= Math.min(sw - 1, Math.floor(b - .5)); x++) sm[y * sw + x] = v; } } }
  for (const b of W.B) { if (b.far) continue; const p = b.p, n = p.length / 2; for (let i = 0; i < n; i++) { const j = (i + 1) % n; seg(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1], (b.H || 5) + 1, .05, { b: b.i }); } }
  W.walls.forEach((p, i) => { for (let k = 0; k < p.length / 2 - 1; k++) seg(p[k * 2], p[k * 2 + 1], p[k * 2 + 2], p[k * 2 + 3], wallStyle[i] || 1.5, .11, { w: 1 }); });
  for (const g of W.gates) if (g.open) { disc(g.x0, g.z0, .22, 1.9); disc(g.x1, g.z1, .22, 1.9); } else seg(g.x0, g.z0, g.x1, g.z1, 1.7, .08, { w: 1 });
  for (const l of [W.canal, W.parapet]) for (const p of l) for (let k = 0; k < p.length / 2 - 1; k++) seg(p[k * 2], p[k * 2 + 1], p[k * 2 + 2], p[k * 2 + 3], 3, .16, { water: 1, low: .5 }); for (const p of W.quay) for (let k = 0; k < p.length / 2 - 1; k++) seg(p[k * 2], p[k * 2 + 1], p[k * 2 + 2], p[k * 2 + 3], 3, .25, { water: 1, low: 0 });
  for (const t of W.trees) if (t.t < 4) t.col = disc(t.x, t.z, [.24, .62, .24, .55][t.t] * t.s, 9, { tree: 1 }); for (const p of W.poles) disc(p.x, p.z, .17, 8 + (p.gy || 0), { pole: 1 });
}
export const surf = (x, z) => { if (isFar(x, z)) return far.s(x, z); const i = ((x - W.x0) * 2) | 0, j = ((z - W.z0) * 2) | 0; return i < 0 || j < 0 || i >= sw || j >= sh ? 0 : sm[j * sw + i]; };
export function floor(x, z, y = 0) { let h = ground(x, z); if (h > -.03 && !isFar(x, z)) h += HGT[surf(x, z)]; near(x, z, .05, s => { if (s.k === 2 && s.top <= y + .42 && s.top > h) { const dx = x - s.x, dz = z - s.z; if (Math.abs(dx * s.c + dz * s.s) <= s.hx + .1 && Math.abs(-dx * s.s + dz * s.c) <= s.hz + .1) h = s.top; } }); return h; }
// push a round body out of everything solid; gives back the new place and the sum of the pushes
export const hit = { x: 0, z: 0, nx: 0, nz: 0, n: 0, s: null };
export function solve(x, z, r, y, h = 1.6, skip) {
  hit.nx = hit.nz = hit.n = 0; hit.s = null; for (let it = 0; it < 3; it++) { let moved = false; near(x, z, r + .3, s => { if (skip && skip(s)) return; if (s.top <= y + .35) return; if (s.bot && s.bot > y + h) return; let px, pz, R = r + (s.k === 2 ? 0 : s.r); if (s.k === 0) { const dx = s.x1 - s.x0, dz = s.z1 - s.z0, t = clamp(((x - s.x0) * dx + (z - s.z0) * dz) / (dx * dx + dz * dz || 1)); px = s.x0 + dx * t; pz = s.z0 + dz * t; } else if (s.k === 1) { px = s.x; pz = s.z; } else { const dx = x - s.x, dz = z - s.z, u = dx * s.c + dz * s.s, v = -dx * s.s + dz * s.c, cu = clamp(u, -s.hx, s.hx), cv = clamp(v, -s.hz, s.hz); if (cu === u && cv === v) { const a = s.hx - Math.abs(u), b = s.hz - Math.abs(v); let nu = 0, nv = 0; if (a < b) nu = Math.sign(u) || 1; else nv = Math.sign(v) || 1; const d = Math.min(a, b) + r; const nx = nu * s.c - nv * s.s, nz = nu * s.s + nv * s.c; x += nx * d; z += nz * d; hit.nx += nx; hit.nz += nz; hit.n++; hit.s = s; moved = true; return; } px = s.x + cu * s.c - cv * s.s; pz = s.z + cu * s.s + cv * s.c; }
    let dx = x - px, dz = z - pz, d = Math.hypot(dx, dz); if (d >= R) return; if (d < 1e-5) { dx = 1; dz = 0; d = 1; } const k = (R - d) / d; x += dx * k; z += dz * k; hit.nx += dx / d; hit.nz += dz / d; hit.n++; hit.s = s; moved = true; }); if (!moved) break; } hit.x = x; hit.z = z; return hit;
}
// how far a straight look from a to b goes before something taller than the look is in the way (0..1)
export function ray(x0, y0, z0, x1, y1, z1, pad = .15, skip) {
  let best = 1; const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / C)), done = new Set(); for (let i = 0; i <= n; i++) { const t = i / n; near(x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, C * .55, s => { if (done.has(s)) return; done.add(s); if (s.low != null || (skip && skip(s))) return; let t0 = 2; if (s.k === 0) { const rx = x1 - x0, rz = z1 - z0, sx = s.x1 - s.x0, sz = s.z1 - s.z0, d = rx * sz - rz * sx; if (Math.abs(d) < 1e-9) return; const a = ((s.x0 - x0) * sz - (s.z0 - z0) * sx) / d, b = ((s.x0 - x0) * rz - (s.z0 - z0) * rx) / d; if (a > 0 && a < 1 && b > -.01 && b < 1.01) t0 = a; } else { const r = s.k === 1 ? s.r : Math.max(s.hx, s.hz) * .9, fx = x0 - s.x, fz = z0 - s.z, dx = x1 - x0, dz = z1 - z0, a = dx * dx + dz * dz, b = 2 * (fx * dx + fz * dz), c = fx * fx + fz * fz - r * r, D = b * b - 4 * a * c; if (D <= 0 || s.tree || s.pole) return; const q = (-b - Math.sqrt(D)) / (2 * a); if (q > 0 && q < 1) t0 = q; } if (t0 < best && y0 + (y1 - y0) * t0 < s.top) best = t0; }); }
  return best < 1 ? Math.max(0, best - pad / Math.max(.01, L)) : 1;
}
export function houseAt(x, z) { let f = null; near(x, z, 14, s => { if (!f && s.b != null && inside(W.B[s.b].p, x, z)) f = W.B[s.b]; }); return f; }
