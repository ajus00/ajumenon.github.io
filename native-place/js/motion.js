// how you move. Ten times a second the best moment is looked up in five minutes of recorded walking, running, stopping
// and turning (CMU Graphics Lab), and joined softly to what the body is doing. Feet that stand stay where they stand.
import './people.js';
import { bin } from './core.js';
const T = window.THREE, P = window.People;
const { sqrt, abs, min, max, sin, cos, exp, atan2, hypot, acos, PI } = Math;
const clamp = (x, a = 0, b = 1) => x < a ? a : x > b ? b : x, wrap = a => { a = (a + PI) % (2 * PI); return a < 0 ? a + PI : a - PI; }, LN2 = 0.69314718;
const NB = 26, NF = 27; let D = null;
export const ready = () => !!D;
/* ---------- small sums with turnings (x y z w) in flat arrays ---------- */
const mul = (a, i, b, j, o, k) => { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3]; o[k] = aw * bx + ax * bw + ay * bz - az * by; o[k + 1] = aw * by - ax * bz + ay * bw + az * bx; o[k + 2] = aw * bz + ax * by - ay * bx + az * bw; o[k + 3] = aw * bw - ax * bx - ay * by - az * bz; };
const mulc = (a, i, b, j, o, k) => { const ax = a[i], ay = a[i + 1], az = a[i + 2], aw = a[i + 3], bx = -b[j], by = -b[j + 1], bz = -b[j + 2], bw = b[j + 3]; o[k] = aw * bx + ax * bw + ay * bz - az * by; o[k + 1] = aw * by - ax * bz + ay * bw + az * bx; o[k + 2] = aw * bz + ax * by - ay * bx + az * bw; o[k + 3] = aw * bw - ax * bx - ay * by - az * bz; }; // a * b'
const cmul = (a, i, b, j, o, k) => { const ax = -a[i], ay = -a[i + 1], az = -a[i + 2], aw = a[i + 3], bx = b[j], by = b[j + 1], bz = b[j + 2], bw = b[j + 3]; o[k] = aw * bx + ax * bw + ay * bz - az * by; o[k + 1] = aw * by - ax * bz + ay * bw + az * bx; o[k + 2] = aw * bz + ax * by - ay * bx + az * bw; o[k + 3] = aw * bw - ax * bx - ay * by - az * bz; }; // a' * b
let rx = 0, ry = 0, rz = 0; const rot = (q, i, a, b, c) => { const x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3], tx = 2 * (y * c - z * b), ty = 2 * (z * a - x * c), tz = 2 * (x * b - y * a); rx = a + w * tx + y * tz - z * ty; ry = b + w * ty + z * tx - x * tz; rz = c + w * tz + x * ty - y * tx; };
const qlog = (q, i, o, j) => { let x = q[i], y = q[i + 1], z = q[i + 2], w = q[i + 3]; if (w < 0) { x = -x; y = -y; z = -z; w = -w; } const l = hypot(x, y, z), k = l < 1e-6 ? 2 : 2 * atan2(l, w) / l; o[j] = x * k; o[j + 1] = y * k; o[j + 2] = z * k; };
const qexp = (x, y, z, o, j) => { const a = hypot(x, y, z), k = a < 1e-6 ? .5 : sin(a / 2) / a; o[j] = x * k; o[j + 1] = y * k; o[j + 2] = z * k; o[j + 3] = cos(a / 2); };
/* ---------- the recordings ---------- */
export async function load(url) {
  if (D) return D; const [m, b] = await Promise.all([fetch(url + 'mo/mm.json').then(r => r.json()), bin(url + 'mo/mm.bin')]), C = new Int16Array(b), n = m.n, w = m.w, M = P.M(), JC = M.jcanon, par = M.parent, BI = P.BI;
  const d = { n, r: m.r, hip: m.hip, q: new Float32Array(n * NB * 4), h: new Float32Array(n * 3), v: new Float32Array(n * 2), w: new Float32Array(n), c: new Uint8Array(n), f: new Float32Array(n * NF), by: {}, id: new Uint8Array(n), par, sw: M.bones.map((k, i) => k.endsWith('L') ? M.bones.indexOf(k.slice(0, -1) + 'R') : k.endsWith('R') ? M.bones.indexOf(k.slice(0, -1) + 'L') : i) };
  for (let c = 0; c < w; c++) { let a = 0; for (let i = 0, o = c * n; i < n; i++) { a = (a + C[o + i]) << 16 >> 16; if (c < 78) { d.q[i * 104 + (c / 3 | 0) * 4 + c % 3] = a / 32767; } else if (c < 81) d.h[i * 3 + c - 78] = a * 1e-4; else if (c < 83) d.v[i * 2 + c - 81] = a / 2000; else if (c === 83) d.w[i] = a / 2000; else d.c[i] = a; } }
  for (let i = 0; i < n * NB; i++) { const o = i * 4, q = d.q; q[o + 3] = sqrt(max(0, 1 - q[o] * q[o] - q[o + 1] * q[o + 1] - q[o + 2] * q[o + 2])); }
  d.r.forEach((r, k) => { r.k = k; d.by[r.n] = r; for (let i = 0; i < r.l; i++) d.id[r.a + i] = k; });
  // what a moment is known by: where the feet are and how they move, how the hips move, and the way over the next second
  const J = b => [JC[b * 3], JC[b * 3 + 1], JC[b * 3 + 2]], ch = ['L', 'R'].map(s => [0, BI['thigh' + s], BI['calf' + s], BI['foot' + s]]), fp = new Float32Array(n * 6), A = new Float32Array(4), B = new Float32Array(4); d.fp = fp;
  for (let i = 0; i < n; i++) for (let s = 0; s < 2; s++) { let x = d.h[i * 3], y = d.h[i * 3 + 1] + d.hip, z = d.h[i * 3 + 2]; A.set(d.q.subarray(i * 104, i * 104 + 4)); for (let k = 1; k < 4; k++) { const b = ch[s][k], a = J(ch[s][k - 1]), c = J(b); rot(A, 0, c[0] - a[0], c[1] - a[1], c[2] - a[2]); x += rx; y += ry; z += rz; mul(A, 0, d.q, i * 104 + b * 4, B, 0); A.set(B); } fp[i * 6 + s * 3] = x; fp[i * 6 + s * 3 + 1] = y; fp[i * 6 + s * 3 + 2] = z; }
  const at = (r, i) => r.o ? r.a + ((i % r.l) + r.l) % r.l : r.a + clamp(i, 0, r.l - 1), F = d.f;
  for (const r of d.r) for (let i = 0; i < r.l; i++) {
    const a = r.a + i, o = a * NF, p = at(r, i - 1), q = at(r, i + 1), dt = (r.o || i && i < r.l - 1 ? 2 : 1) / 30, vx = d.v[a * 2], vz = d.v[a * 2 + 1], w = d.w[a];
    for (let s = 0; s < 2; s++) { const k = s * 3; for (let e = 0; e < 3; e++) { F[o + k + e] = fp[a * 6 + k + e]; F[o + 6 + k + e] = (fp[q * 6 + k + e] - fp[p * 6 + k + e]) / dt; } F[o + 6 + k] += vx + w * fp[a * 6 + k + 2]; F[o + 6 + k + 2] += vz - w * fp[a * 6 + k]; }
    for (let e = 0; e < 3; e++) F[o + 12 + e] = (d.h[q * 3 + e] - d.h[p * 3 + e]) / dt; F[o + 12] += vx; F[o + 14] += vz;
    let x = 0, z = 0, y = 0, k = 0; for (let t = 1; t <= 30; t++) { const e = at(r, i + t - 1), c = cos(y), s = sin(y), X = d.v[e * 2] / 30, Z = d.v[e * 2 + 1] / 30; x += X * c + Z * s; z += -X * s + Z * c; y += (r.o || i + t - 1 < r.l ? d.w[e] : 0) / 30; if (t % 10 === 0) { F[o + 15 + k * 2] = x; F[o + 16 + k * 2] = z; F[o + 21 + k * 2] = sin(y); F[o + 22 + k * 2] = cos(y); k++; } }
  }
  // same measure for left and right, so that one recording also serves mirrored
  const G = [[[0, 3], 3, .75], [[6, 9], 3, 1], [[12], 3, 1], [[15, 17, 19], 2, 1], [[21, 23, 25], 2, 1.5]], mean = d.mean = new Float32Array(NF), sc = d.sc = new Float32Array(NF), use = []; d.r.forEach(r => { if (r.t !== 'act' && r.t !== 'walk') for (let i = 0; i < r.l; i++) use.push(r.a + i); });
  for (const [os, k, wt] of G) { const grp = k === 2 ? os.map(o => [o]) : [os]; for (const g of grp) { let va = 0; for (let e = 0; e < k; e++) { let m1 = 0, N = 0; for (const o of g) for (const i of use) { m1 += F[i * NF + o + e]; N++; } m1 = e === 0 ? 0 : m1 / N; let s2 = 0; for (const o of g) for (const i of use) s2 += (F[i * NF + o + e] - m1) ** 2; va += sqrt(s2 / N) / k; for (const o of g) mean[o + e] = m1; } for (const o of g) for (let e = 0; e < k; e++) sc[o + e] = wt / max(va, 1e-3); } }
  for (let i = 0; i < n; i++) for (let k = 0; k < NF; k++) F[i * NF + k] = (F[i * NF + k] - mean[k]) * sc[k];
  // places to look at: not the last third of a second of a take that ends
  d.look = []; for (const r of d.r) if (r.t !== 'act' && r.t !== 'walk') { const e = r.o ? r.l : r.l - 11; for (let i = 0; i < e; i++) d.look.push(r.a + i); } d.look = Int32Array.from(d.look); d.lp = new Uint8Array(n); for (const r of d.r) if (r.o && r.t === 'go') d.lp.fill(1, r.a, r.a + r.l); D = d; crowd(); return d;
}
// the same recordings for everybody else: one step cycle each, beginning with the left heel
function crowd() { for (const [name, n] of [['walk', '35_01'], ['walk-relaxed', '07_01'], ['walk-formal', '16_15'], ['walk-female', '139_28'], ['walk-slow', '69_02'], ['walk-happy', '82_12'], ['walk-fast', '132_20'], ['jog', '16_35'], ['run-female', '127_06']]) { const r = D.by[n]; if (!r) continue; let k0 = 0, b = -9; for (let i = 0; i < r.l; i++) { const z = D.fp[(r.a + i) * 6 + 2]; if (z > b) { b = z; k0 = i; } } const N = r.l + 1, q = new Int16Array(N * 78), h = new Int16Array(N * 3); for (let i = 0; i < N; i++) { const a = r.a + (i + k0) % r.l; for (let e = 0; e < 78; e++) q[i * 78 + e] = D.q[a * 104 + (e / 3 | 0) * 4 + e % 3] * 32767; for (let e = 0; e < 3; e++) h[i * 3 + e] = D.h[a * 3 + e] * 1e4; const t = new Float32Array(104); hands(t, name === 'jog' || name === 'run-female' ? .9 : .34); for (const s of ['L', 'R']) for (const p of ['fing', 'thumb']) for (let e = 0; e < 3; e++) q[i * 78 + P.BI[p + s] * 3 + e] = t[P.BI[p + s] * 4 + e] * 32767; } P.add(name, { d: r.l / 30, n: N, q, h, abs: 1, v: D.v[r.a * 2 + 1] }); } }
const SG = new Float32Array(NF).fill(1), MP = new Int32Array(NF); for (let k = 0; k < NF; k++) { MP[k] = k < 12 ? (k < 3 || k >= 6 && k < 9 ? k + 3 : k - 3) : k; } for (const k of [0, 3, 6, 9, 12, 15, 17, 19, 21, 23, 25]) SG[k] = -1;
const qm = new Float32Array(NF); let bestI = 0, bestM = 0, bestC = 0;
function search(q, only) { for (let k = 0; k < NF; k++) qm[k] = q[MP[k]] * SG[k]; const F = D.f, L = D.look, N = L.length; for (let n = 0; n < N; n++) { const i = L[n], o = i * NF; if (only && !only(D.r[D.id[i]])) continue; for (let m = 0; m < 2; m++) { const Q = m ? qm : q; let c = 0, e; for (let k = 15; k < 27; k++) { e = F[o + k] - Q[k]; c += e * e; } if (c >= bestC) continue; for (let k = 0; k < 15; k++) { e = F[o + k] - Q[k]; c += e * e; } if (D.lp[i]) c *= .8; if (c < bestC) { bestC = c; bestI = i; bestM = m; } } } }
/* ---------- springs ---------- */
const S = [0, 0, 0]; const springV = (x, v, a, goal, hl, dt) => { const y = 2 * LN2 / (hl + 1e-5), j0 = v - goal, j1 = a + j0 * y, e = exp(-y * dt); S[0] = e * (-j1 / (y * y) + (-j0 - j1 * dt) / y) + j1 / (y * y) + j0 / y + goal * dt + x; S[1] = e * (j0 + j1 * dt) + goal; S[2] = e * (a - j1 * y * dt); };
const springA = (x, v, goal, hl, dt) => { const y = 2 * LN2 / (hl + 1e-5), j0 = wrap(x - goal), j1 = v + j0 * y, e = exp(-y * dt); S[0] = wrap(e * (j0 + j1 * dt) + goal); S[1] = e * (v - j1 * y * dt); };
const q0 = new Float32Array(4), q1 = new Float32Array(4), q2 = new Float32Array(4), l0 = new Float32Array(3);
/* ---------- one body that moves ---------- */
export class Mover {
  constructor(p) {
    this.p = p; this.x = this.z = 0; this.y = 0; this.vx = this.vz = this.ax = this.az = 0; this.yaw = this.wy = 0; this.cx = this.cz = this.cyaw = 0; this.cy = 0; this.f = 0; this.r = D.by.idle; this.m = 0; this.t = 0; this.rate = 1; this.ac = null; this.q = new Float32Array(NF);
    this.L = new Float32Array(NB * 4); this.H = new Float32Array(3); this.ox = new Float32Array(NB * 4); for (let b = 0; b < NB; b++) this.ox[b * 4 + 3] = 1; this.ov = new Float32Array(NB * 3); this.hx = new Float32Array(3); this.hv = new Float32Array(3); this.pq = new Float32Array(NB * 4); this.pv = new Float32Array(NB * 3); this.ph = new Float32Array(3); this.phv = new Float32Array(3); this.con = [0, 0]; this.lock = [{ on: 0, x: 0, z: 0, ox: 0, oz: 0, oy: 0, t: 0 }, { on: 0, x: 0, z: 0, ox: 0, oz: 0, oy: 0, t: 0 }]; this.pel = 0; this.turnT = 0; this.goalYaw = 0; this.hl = .2; this.lean = 0; this.bank = 0; this.curl = .25;
    this.clip = { d: 1e9, n: 2, dyn: 1, f: this.L, h: this.H, name: '_mo' }; this.first = 1; this.foot = null; this.sync(0, 0, 0);
  }
  // put it somewhere, at rest
  sync(x, z, yaw, y) { this.x = this.cx = x; this.z = this.cz = z; if (y != null) this.cy = this.y = y; this.yaw = this.cyaw = yaw; this.vx = this.vz = this.ax = this.az = this.wy = 0; for (const l of this.lock) { l.on = 0; l.ox = l.oz = l.oy = 0; } this.pel = 0; this.first = 1; }
  rest() { this.r = D.by.idle; this.f = Math.random() * 60 | 0; this.ac = null; this.first = 1; this.t = .1; }
  take(n) { return D.by[n]; }
  // the body has this pose now, whatever the recording says: the difference will fade
  impose(L, H) { const Q = this.pq, h = this.ph, i = Math.floor(this.f), j = (this.p.legK || 1); this.frame(i, this.f - i, this.m, Q, h); for (let k = 0; k < NB; k++) { const o = k * 4; mulc(L, o, Q, o, this.ox, o); if (this.ox[o + 3] < 0) for (let e = 0; e < 4; e++) this.ox[o + e] *= -1; } for (let k = 0; k < 3; k++) this.hx[k] = H[k] / j - h[k]; this.ov.fill(0); this.hv.fill(0); this.first = 0; }
  // another place for the root, the body stays
  rebase(x, z, y) { const c = cos(this.cyaw), s = sin(this.cyaw), X = this.cx - x, Z = this.cz - z, k = this.p.legK || 1, j = this.p.J[1]; this.hx[0] += (X * c - Z * s) / (k * j); this.hx[2] += (X * s + Z * c) / (k * j); if (y != null) { this.hx[1] += (this.cy - y) / (k * j); this.cy = this.y = y; } this.x = this.cx = x; this.z = this.cz = z; }
  // the wish: where to and how fast
  steer(dt, tx, tz, face, hl = .2, hr = .15) { this.tx = tx; this.tz = tz; this.hl = hl; this.hr = hr; springV(this.x, this.vx, this.ax, tx, hl, dt); this.x = S[0]; this.vx = S[1]; this.ax = S[2]; springV(this.z, this.vz, this.az, tz, hl, dt); this.z = S[0]; this.vz = S[1]; this.az = S[2]; if (face != null) { const jump = abs(wrap(face - this.goalYaw)) > .9; this.goalYaw = face; if (jump) this.t = min(this.t, .02); } else this.goalYaw = this.yaw; springA(this.yaw, this.wy, this.goalYaw, hr, dt); this.yaw = S[0]; this.wy = S[1]; }
  // the moment as it is being played, without what is left of the last one
  frame(i, u, m, Q, H) { const r = this.r, a = r.a + i, b = r.o ? r.a + (i + 1) % r.l : min(a + 1, r.a + r.l - 1), q = D.q, sw = D.sw; for (let k = 0; k < NB; k++) { const o = (m ? sw[k] : k) * 4, A = a * 104 + o, B = b * 104 + o; let x = q[A], y = q[A + 1], z = q[A + 2], w = q[A + 3], X = q[B], Y = q[B + 1], Z = q[B + 2], W = q[B + 3]; if (x * X + y * Y + z * Z + w * W < 0) { X = -X; Y = -Y; Z = -Z; W = -W; } x += (X - x) * u; y += (Y - y) * u; z += (Z - z) * u; w += (W - w) * u; const l = 1 / sqrt(x * x + y * y + z * z + w * w), j = k * 4; Q[j] = x * l; Q[j + 1] = (m ? -y : y) * l; Q[j + 2] = (m ? -z : z) * l; Q[j + 3] = w * l; } for (let k = 0; k < 3; k++) H[k] = (D.h[a * 3 + k] + (D.h[b * 3 + k] - D.h[a * 3 + k]) * u) * (m && !k ? -1 : 1); }
  speedOf(i, m, V, HV) { const r = this.r, a = r.a + i, b = r.o ? r.a + (i + 1) % r.l : min(a + 1, r.a + r.l - 1), sw = D.sw; for (let k = 0; k < NB; k++) { const o = (m ? sw[k] : k) * 4; mulc(D.q, b * 104 + o, D.q, a * 104 + o, q0, 0); qlog(q0, 0, l0, 0); V[k * 3] = l0[0] * 30; V[k * 3 + 1] = (m ? -1 : 1) * l0[1] * 30; V[k * 3 + 2] = (m ? -1 : 1) * l0[2] * 30; } for (let k = 0; k < 3; k++) HV[k] = (D.h[b * 3 + k] - D.h[a * 3 + k]) * 30 * (m && !k ? -1 : 1); }
  // go to another moment; what differs fades
  jump(r, f, m, soft = 1) {
    const Q = this.pq, V = this.pv, H = this.ph, W = this.phv, ox = this.ox, ov = this.ov; let i = Math.floor(this.f); this.frame(i, this.f - i, this.m, Q, H); this.speedOf(i, this.m, V, W); const sQ = Jq, sV = Jv, sH = Jh, sW = Jw; sQ.set(Q); sV.set(V); sH.set(H); sW.set(W);
    this.r = r; this.f = f; this.m = m; if (this.first || !soft) { this.first = 0; for (let k = 0; k < NB; k++) { ox[k * 4] = ox[k * 4 + 1] = ox[k * 4 + 2] = 0; ox[k * 4 + 3] = 1; } ov.fill(0); this.hx.fill(0); this.hv.fill(0); return; }
    i = Math.floor(f); this.frame(i, f - i, m, Q, H); this.speedOf(i, m, V, W); for (let k = 0; k < NB; k++) { const o = k * 4; mul(ox, o, sQ, o, q0, 0); mulc(q0, 0, Q, o, ox, o); if (ox[o + 3] < 0) { ox[o] *= -1; ox[o + 1] *= -1; ox[o + 2] *= -1; ox[o + 3] *= -1; } for (let e = 0; e < 3; e++) ov[k * 3 + e] += sV[k * 3 + e] - V[k * 3 + e]; } for (let e = 0; e < 3; e++) { this.hx[e] += sH[e] - H[e]; this.hv[e] += sW[e] - W[e]; }
  }
  query() {
    const q = this.q, a = (this.r.a + Math.floor(this.f)) * NF, F = D.f, m = this.m; for (let k = 0; k < 15; k++) q[k] = m ? F[a + MP[k]] * SG[k] : F[a + k];
    // where the wish leads, seen from the body
    let x = this.x, z = this.z, vx = this.vx, vz = this.vz, ax = this.ax, az = this.az, y = this.yaw, w = this.wy; const c = cos(this.cyaw), s = sin(this.cyaw);
    for (let k = 0; k < 3; k++) { springV(x, vx, ax, this.tx, this.hl, 1 / 3); x = S[0]; vx = S[1]; ax = S[2]; springV(z, vz, az, this.tz, this.hl, 1 / 3); z = S[0]; vz = S[1]; az = S[2]; springA(y, w, this.goalYaw, this.hr, 1 / 3); y = S[0]; w = S[1]; const X = x - this.cx, Z = z - this.cz, o = 15 + k * 2, e = 21 + k * 2, yy = y - this.cyaw; q[o] = (X * c - Z * s - D.mean[o]) * D.sc[o]; q[o + 1] = (X * s + Z * c - D.mean[o + 1]) * D.sc[o + 1]; q[e] = (sin(yy) - D.mean[e]) * D.sc[e]; q[e + 1] = (cos(yy) - D.mean[e + 1]) * D.sc[e + 1]; }
    return q;
  }
  cost(q, i, m) { const F = D.f, o = i * NF; let c = 0; for (let k = 0; k < NF; k++) { const e = m ? F[o + MP[k]] * SG[k] - q[k] : F[o + k] - q[k]; c += e * e; } return c; }
  // a movement with a beginning and an end: a jump, a roll, a step over a wall
  act(name, o = {}) { const r = D.by[name]; if (!r) return null; let m = o.m; if (m == null) { const q = this.query(), i = r.a + Math.round(o.from || 0); let c0 = 0, c1 = 0; for (let k = 0; k < 12; k++) { c0 += (D.f[i * NF + k] - q[k]) ** 2; c1 += (D.f[i * NF + MP[k]] * SG[k] - q[k]) ** 2; } m = c1 < c0 ? 1 : 0; } this.jump(r, o.from || 0, m); this.ac = { r, to: o.to != null ? o.to : r.l - 2, rate: o.rate || 1, root: o.root || 0, k: o.k || 1, end: o.end, hl: o.hl, lock: o.lock !== false, hold: o.hold, tick: o.tick }; return this.ac; }
  stop() { const a = this.ac; if (!a) return; this.ac = null; this.t = 0; this.force = 1; a.end && a.end(); }
  // one picture further
  animate(dt) {
    const sp = hypot(this.vx, this.vz), A = this.ac; let adv = dt * 30;
    if (A) { adv *= A.rate; A.tick && A.tick(this.f, dt); if (this.ac === A) { if (this.f + adv >= A.to) { if (A.hold) adv = max(0, A.to - this.f); else this.stop(); } } }
    if (!this.ac) {
      this.t -= dt; const end = !this.r.o && this.f + adv >= this.r.l - 2; if (this.t <= 0 || end || this.force) { this.t = .1; const q = this.query(), idle = sp < .08 && hypot(this.tx, this.tz) < .05 && abs(wrap(this.goalYaw - this.cyaw)) < .25 && hypot(this.x - this.cx, this.z - this.cz) < .12; const cur = this.r.a + Math.floor(this.f); bestC = end || this.force || this.r.t === 'act' ? 1e9 : this.cost(q, min(cur + 1, this.r.a + this.r.l - 1), this.m) * .92 - .25; this.c0 = bestC; bestI = -1; this.force = 0;
        if (idle && this.r.t === 'idle') bestC = -1; else search(q, idle ? r => r.t === 'idle' : null);
        if (bestI >= 0) { const r = D.r[D.id[bestI]], f = bestI - r.a; if (r !== this.r || bestM !== this.m || abs(f - this.f) > 6) this.jump(r, f, bestM); } }
      const a = this.r.a + Math.floor(this.f), v = hypot(D.v[a * 2], D.v[a * 2 + 1]); const want = v > .5 && sp > .4 ? clamp(sp / v, .86, 1.2) : 1; this.rate += (want - this.rate) * min(1, dt * 8); adv = dt * 30 * this.rate;
    }
    this.f += adv; if (this.r.o) this.f %= this.r.l; else this.f = min(this.f, this.r.l - 1.001); const i = Math.floor(this.f), u = this.f - i, m = this.m, a = this.r.a + i;
    // the ground moves under the recording: take that way, then lean towards the wish
    const sgn = m ? -1 : 1, rt = adv / (dt * 30 + 1e-6), vx = D.v[a * 2] * sgn * rt, vz = D.v[a * 2 + 1] * rt, w = D.w[a] * sgn * rt; { const c = cos(this.cyaw), s = sin(this.cyaw), k = this.ac ? this.ac.k : 1; const X = (vx * c + vz * s) * dt * k, Z = (-vx * s + vz * c) * dt * k; if (this.ac && this.ac.root) { this.x += X; this.z += Z; this.yaw = wrap(this.yaw + w * dt); this.vx = X / dt; this.vz = Z / dt; this.ax = this.az = 0; this.cx = this.x; this.cz = this.z; this.cyaw = this.yaw; this.goalYaw = this.yaw; this.wy = 0; } else { this.cx += X; this.cz += Z; this.cyaw = wrap(this.cyaw + w * dt); const e = 1 - exp(-dt * LN2 / .09), mx = (.5 * max(hypot(vx, vz), sp) + .25) * dt; let ex = (this.x - this.cx) * e, ez = (this.z - this.cz) * e; const l = hypot(ex, ez); if (l > mx) { ex *= mx / l; ez *= mx / l; } this.cx += ex; this.cz += ez; const dx = this.x - this.cx, dz = this.z - this.cz, dl = hypot(dx, dz), lim = this.ac ? .04 : .09 + min(.12, sp * .025); if (dl > lim) { const k2 = (dl - lim) / dl; this.cx += dx * k2; this.cz += dz * k2; } const d = wrap(this.yaw - this.cyaw), my = (.5 * abs(w) + 1.1 + sp * .35) * dt; this.cyaw = wrap(this.cyaw + clamp(d * (1 - exp(-dt * LN2 / .12)), -my, my)); const d2 = wrap(this.yaw - this.cyaw), ly = .5 + max(0, .9 - sp * .6); if (abs(d2) > ly) this.cyaw = wrap(this.yaw - Math.sign(d2) * ly); } }
    // pose = recording + what is left of the last one
    const Q = this.pq, H = this.ph, L = this.L, ox = this.ox, ov = this.ov, hl = this.ac && this.ac.hl || .13, y = 2 * LN2 / hl, e = exp(-y * dt); this.frame(i, u, m, Q, H); for (let k = 0; k < NB; k++) { const o = k * 4, j = k * 3; qlog(ox, o, l0, 0); for (let c = 0; c < 3; c++) { const j1 = ov[j + c] + l0[c] * y; l0[c] = e * (l0[c] + j1 * dt); ov[j + c] = e * (ov[j + c] - j1 * y * dt); } qexp(l0[0], l0[1], l0[2], ox, o); mul(ox, o, Q, o, L, o); } const bl = this.p.legK || 1; for (let c = 0; c < 3; c++) { const j1 = this.hv[c] + this.hx[c] * y; this.hx[c] = e * (this.hx[c] + j1 * dt); this.hv[c] = e * (this.hv[c] - j1 * y * dt); this.H[c] = (H[c] + this.hx[c]) * bl; }
    const c = D.c[a]; this.con[0] = (m ? c >> 1 : c) & 1; this.con[1] = (m ? c : c >> 1) & 1; this.sp = sp; this.dt = dt;
    // the hands: loose at rest, closed when running
    this.curl += ((sp > 2.4 ? .95 : .34) - this.curl) * min(1, dt * 4); hands(L, this.curl);
  }
}
const Jq = new Float32Array(NB * 4), Jv = new Float32Array(NB * 3), Jh = new Float32Array(3), Jw = new Float32Array(3);
let HA = null; function hands(L, k) { const BI = P.BI; if (!HA) { const J = P.M().jcanon, v = (a, b) => [0, 1, 2].map(i => J[BI[b] * 3 + i] - J[BI[a] * 3 + i]); HA = ['L', 'R'].map(s => { const f = v('hand' + s, 'fing' + s), t = v('hand' + s, 'thumb' + s), n = [f[1] * t[2] - f[2] * t[1], f[2] * t[0] - f[0] * t[2], f[0] * t[1] - f[1] * t[0]], a = [f[1] * n[2] - f[2] * n[1], f[2] * n[0] - f[0] * n[2], f[0] * n[1] - f[1] * n[0]], l = hypot(...a); return [BI['fing' + s], BI['thumb' + s], a.map(x => x / l * (s === 'L' ? 1 : -1))]; }); } for (const [f, t, a] of HA) { qexp(a[0] * k, a[1] * k, a[2] * k, L, f * 4); qexp(a[0] * k * .35, a[1] * k * .35, a[2] * k * .35, L, t * 4); } }
/* ---------- legs that meet the ground ---------- */
const Gq = new Float32Array(NB * 4), Wp = new Float32Array(NB * 3);
// floor(x, z) gives the height there; g: where the body stands
export function legs(mv, L, BI, w, hip, floor) {
  const J = w.J, par = D.par, dt = mv.dt || .016, c = cos(mv.cyaw), s = sin(mv.cyaw), base = mv.cy, A = mv.ac, free = A && A.lock === false; const ids = mv.ids || (mv.ids = ['L', 'R'].map(k => [BI['thigh' + k], BI['calf' + k], BI['foot' + k], BI['toe' + k]]));
  const fkb = b => { const p = par[b]; if (p < 0) { for (let k = 0; k < 4; k++) Gq[k] = L[k]; Wp[0] = J[0] + hip[0]; Wp[1] = J[1] + hip[1]; Wp[2] = J[2] + hip[2]; return; } rot(Gq, p * 4, J[b * 3] - J[p * 3], J[b * 3 + 1] - J[p * 3 + 1], J[b * 3 + 2] - J[p * 3 + 2]); Wp[b * 3] = Wp[p * 3] + rx; Wp[b * 3 + 1] = Wp[p * 3 + 1] + ry; Wp[b * 3 + 2] = Wp[p * 3 + 2] + rz; mul(Gq, p * 4, L, b * 4, Gq, b * 4); };
  fkb(0); let need = 9, drop = 0; const TG = mv.tg || (mv.tg = [[0, 0, 0, 0], [0, 0, 0, 0]]);
  for (let k = 0; k < 2; k++) {
    const [th, ca, fo, to] = ids[k], l = mv.lock[k], t = TG[k]; fkb(th); fkb(ca); fkb(fo); fkb(to); const x = Wp[fo * 3], y = Wp[fo * 3 + 1], z = Wp[fo * 3 + 2], bx = Wp[to * 3], by = Wp[to * 3 + 1], bz = Wp[to * 3 + 2];
    // the ball of the foot, in the world
    const wx = mv.cx + bx * c + bz * s, wz = mv.cz - bx * s + bz * c, on = mv.con[k] && !free && !mv.fly;
    if (on && !l.on) { l.on = 1; l.x = wx + l.ox; l.z = wz + l.oz; mv.foot && mv.foot(k, mv.sp, l.x, l.z); } if (!on && l.on) l.on = 0;
    if (l.on) { const dx = l.x - wx, dz = l.z - wz, d = hypot(dx, dz); if (d > .17 + mv.sp * .012) { l.on = 2; } if (l.on === 2) { const e = exp(-dt * 9); l.ox *= e; l.oz *= e; if (hypot(l.ox, l.oz) < .03) { l.on = 1; l.x = wx + l.ox; l.z = wz + l.oz; } } else { l.ox = dx; l.oz = dz; } } else { const e = exp(-dt * 11); l.ox *= e; l.oz *= e; }
    // height of the ground below this foot, against the ground below the body
    let g = mv.fly || free ? 0 : floor(wx + l.ox, wz + l.oz) - base; if (abs(g) > .55) g = 0; l.oy += (g - l.oy) * min(1, dt * (mv.con[k] ? 22 : 12));
    const ox = l.ox * c - l.oz * s, oz = l.ox * s + l.oz * c; t[0] = x + ox; t[2] = z + oz; t[1] = y + l.oy; // never into the ground: heel and ball
    const rb = J[to * 3 + 1], rh = J[fo * 3 + 1]; let low = min(by + l.oy - (rb + l.oy), 9); { rot(Gq, fo * 4, 0, -rh, -.055 * w.scale); const heel = y + ry; rot(Gq, to * 4, 0, -rb, .03 * w.scale); const tip = by + ry; low = min(heel, tip); } if (mv.fly && !mv.ghost) { const gg = floor(wx, wz) - base; if (gg > -.6 && low < gg) t[1] += Math.min(.45, gg - low); } if (!free && !mv.fly) { if (low < 0) t[1] -= low * 1; else if (mv.con[k] && low < .09) t[1] -= low * .9; } drop = min(drop, l.oy); need = min(need, t[1] - y);
  }
  // hips go down with the lower foot
  const pl = free || mv.fly ? 0 : clamp(drop * .92, -.4, .12); mv.pel += (pl - mv.pel) * min(1, dt * 10); hip[1] += mv.pel; Wp[1] += mv.pel;
  for (let k = 0; k < 2; k++) { const [th, ca, fo, to] = ids[k], t = TG[k]; for (const b of [th, ca, fo]) Wp[b * 3 + 1] += mv.pel; if (free && !mv.fly) continue; const dx = t[0] - Wp[fo * 3], dy = t[1] - Wp[fo * 3 + 1], dz = t[2] - Wp[fo * 3 + 2]; if (dx * dx + dy * dy + dz * dz < 4e-7) continue; ik(L, th, ca, fo, t, J, par); }
}
// bend knee and hip so that the ankle meets the target; the foot keeps its way
const a3 = new Float32Array(4), b3 = new Float32Array(4);
function ik(L, th, ca, fo, t, J, par) {
  const A = th * 3, B = ca * 3, C = fo * 3, ax = Wp[A], ay = Wp[A + 1], az = Wp[A + 2], bx = Wp[B], by = Wp[B + 1], bz = Wp[B + 2], cx = Wp[C], cy = Wp[C + 1], cz = Wp[C + 2], ab = hypot(bx - ax, by - ay, bz - az), bc = hypot(cx - bx, cy - by, cz - bz); let tx = t[0] - ax, ty = t[1] - ay, tz = t[2] - az; const tl0 = hypot(tx, ty, tz), tl = clamp(tl0, abs(ab - bc) + .01, (ab + bc) * .9985); const ux = (cx - ax), uy = (cy - ay), uz = (cz - az), ac = hypot(ux, uy, uz) || 1e-4;
  // the plane of the knee: bends about this line
  let nx = (by - ay) * uz - (bz - az) * uy, ny = (bz - az) * ux - (bx - ax) * uz, nz = (bx - ax) * uy - (by - ay) * ux, nl = hypot(nx, ny, nz); if (nl < 1e-4) { rot(Gq, th * 4, -1, 0, 0); nx = rx; ny = ry; nz = rz; nl = 1; } nx /= nl; ny /= nl; nz /= nl;
  const cs = (a, b, c) => acos(clamp((a * a + b * b - c * c) / (2 * a * b), -1, 1)), a0 = cs(ab, ac, bc), a1 = cs(ab, tl, bc), k0 = cs(ab, bc, ac), k1 = cs(ab, bc, tl), da = a0 - a1, dk = k1 - k0; // turn thigh about the line, then the shin, then the whole leg onto the target
  const hold = a3; hold[0] = Gq[fo * 4]; hold[1] = Gq[fo * 4 + 1]; hold[2] = Gq[fo * 4 + 2]; hold[3] = Gq[fo * 4 + 3];
  qexp(nx * da, ny * da, nz * da, q0, 0); mul(q0, 0, Gq, th * 4, q1, 0); Gq[th * 4] = q1[0]; Gq[th * 4 + 1] = q1[1]; Gq[th * 4 + 2] = q1[2]; Gq[th * 4 + 3] = q1[3]; qexp(nx * (da - dk), ny * (da - dk), nz * (da - dk), q0, 0); mul(q0, 0, Gq, ca * 4, q1, 0); Gq[ca * 4] = q1[0]; Gq[ca * 4 + 1] = q1[1]; Gq[ca * 4 + 2] = q1[2]; Gq[ca * 4 + 3] = q1[3];
  // where the ankle is now
  rot(Gq, th * 4, J[B] - J[A], J[B + 1] - J[A + 1], J[B + 2] - J[A + 2]); let ex = rx, ey = ry, ez = rz; rot(Gq, ca * 4, J[C] - J[B], J[C + 1] - J[B + 1], J[C + 2] - J[B + 2]); ex += rx; ey += ry; ez += rz; const el = hypot(ex, ey, ez) || 1; ex /= el; ey /= el; ez /= el; tx /= tl0 || 1; ty /= tl0 || 1; tz /= tl0 || 1;
  q0[0] = ey * tz - ez * ty; q0[1] = ez * tx - ex * tz; q0[2] = ex * ty - ey * tx; q0[3] = 1 + ex * tx + ey * ty + ez * tz; const ql = hypot(q0[0], q0[1], q0[2], q0[3]) || 1; for (let k = 0; k < 4; k++) q0[k] /= ql; mul(q0, 0, Gq, th * 4, q1, 0); mul(q0, 0, Gq, ca * 4, q2, 0); cmul(Gq, par[th] * 4, q1, 0, L, th * 4); cmul(q1, 0, q2, 0, L, ca * 4); cmul(q2, 0, hold, 0, L, fo * 4);
}
