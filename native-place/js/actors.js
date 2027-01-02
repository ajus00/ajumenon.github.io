// people that move: walking blended by speed, hands and feet that reach for things, riding
import './people.js';
import { clamp, lerp, sstep, wrap, TAU } from './data.js';
import { scene } from './gfx.js';
const T = window.THREE, P = window.People;
import { load as loadMotion } from './motion.js';
export const loadPeople = async base => { await P.load(base); P.init(); await loadMotion(base); };
/* ---------- which of the new bodies a person gets ---------- */
const hx = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), R0 = Math.random;
export function toCast(s) {                                 // children keep the simple bodies
  if (s.cast || s.plain || !P.cast() || (s.age || 30) < 17) return s; const f = s.fem > .5, o = s.outfit || '', a = s.age || 30; let c;
  if (f) c = o === 'sari' ? 'saree' : o === 'abaya' ? 'scarf' : o === 'vest' ? 'green' : a > 36 && R0() < .55 ? 'house' : 'churidar'; else c = a > 55 ? 'oldman' : /mundu|lungi/.test(o) ? 'mundu' : o === 'tee' || o === 'casual' || o === 'team' || a < 27 ? 'student' : 'office';
  if (R0() < .05 && !o.startsWith('lungiv')) c = 'tourist'; const D = P.DYE[c], i = P.cast()[c]; return { ...s, lod: 0, cast: c, dye: s.dye || (D ? D[R0() * D.length | 0] : {}), skinTo: c === 'tourist' ? 1 : .74 + R0() * .36, tall: i.h * (.955 + R0() * .085) };
}
// you: the body fits what you wear
const HERO = { tee: ['herom', 'herof'], shirt: ['herom', 'herof'], kurta: ['herom', 'herof'], churidar: ['herom', 'herof'], team: ['herom', 'herof'], vest: ['herom', 'herof'], mundu: ['heromf', 'heroff'], lungi: ['heromf', 'heroff'], sari: ['heromf', 'heroff'], khaki: ['heromk', 'herofk'] };
export function heroLook(l, w = 'tee', dye = {}) { const f = l.fem > .5 ? 1 : 0, c = (HERO[w] || HERO.tee)[f], b = P.cast()[c].lid, k = hx(l.skin || '#a9764f'); return { cast: c, fem: f, age: 24, lod: 0, dye, skinTo: clamp((k[0] * .3 + k[1] * .7) / (b[0] * .3 + b[1] * .7), .5, 1.22), tall: P.cast()[c].h }; }
const v3 = () => [0, 0, 0], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], len = a => Math.hypot(a[0], a[1], a[2]), nrm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dt3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]], qinv = q => [-q[0], -q[1], -q[2], q[3]], qrot = (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; }, qaxis = (x, y, z, a) => { const s = Math.sin(a / 2); return [x * s, y * s, z * s, Math.cos(a / 2)]; };
export const basis = (d, p) => { const y = nrm(d), x = nrm(crs(p, y)), z = crs(x, y); return [x, y, z]; };   // main way, hint for the bend
export const qframe = (A, B) => { // turning that takes frame A to frame B
  const m = (i, j) => B[0][i] * A[0][j] + B[1][i] * A[1][j] + B[2][i] * A[2][j], a = m(0, 0), b = m(1, 1), c = m(2, 2), t = a + b + c; let q; if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(m(2, 1) - m(1, 2)) / s, (m(0, 2) - m(2, 0)) / s, (m(1, 0) - m(0, 1)) / s, s / 4]; } else if (a > b && a > c) { const s = Math.sqrt(1 + a - b - c) * 2; q = [s / 4, (m(0, 1) + m(1, 0)) / s, (m(0, 2) + m(2, 0)) / s, (m(2, 1) - m(1, 2)) / s]; } else if (b > c) { const s = Math.sqrt(1 + b - a - c) * 2; q = [(m(0, 1) + m(1, 0)) / s, s / 4, (m(1, 2) + m(2, 1)) / s, (m(0, 2) - m(2, 0)) / s]; } else { const s = Math.sqrt(1 + c - a - b) * 2; q = [(m(0, 2) + m(2, 0)) / s, (m(1, 2) + m(2, 1)) / s, s / 4, (m(1, 0) - m(0, 1)) / s]; } return q; };
// reach: bend a two-part limb so that its end meets the target (all in the person's own space)
export function reach(p, L, side, arm, target, pole, w = 1) {
  const BI = P.BI, M = P.M(), J = p.J, par = M.parent, up = BI[(arm ? 'uarm' : 'thigh') + side], lo = BI[(arm ? 'farm' : 'calf') + side], en = BI[(arm ? 'hand' : 'foot') + side]; let chain = [], b = par[up]; while (b >= 0) { chain.unshift(b); b = par[b]; } let Q = [0, 0, 0, 1], W = p._hip ? [J[0] + p._hip[0], J[1] + p._hip[1], J[2] + p._hip[2]] : [J[0], J[1], J[2]]; const j = i => [J[i * 3], J[i * 3 + 1], J[i * 3 + 2]], l = i => [L[i * 4], L[i * 4 + 1], L[i * 4 + 2], L[i * 4 + 3]];
  for (let k = 0; k < chain.length; k++) { const c = chain[k]; if (k) { const o = qrot(Q, sub(j(c), j(chain[k - 1]))); W = [W[0] + o[0], W[1] + o[1], W[2] + o[2]]; } Q = qmul(Q, l(c)); } const last = chain[chain.length - 1], o = qrot(Q, sub(j(up), j(last))), S = [W[0] + o[0], W[1] + o[1], W[2] + o[2]];
  const u0 = sub(j(lo), j(up)), f0 = sub(j(en), j(lo)), a = len(u0), c = len(f0); let d = sub(target, S), D = len(d); const mx = (a + c) * .998; if (D > mx) { d = d.map(x => x / D * mx); D = mx; } const ca = clamp((a * a + D * D - c * c) / (2 * a * D), -1, 1), sa = Math.sqrt(1 - ca * ca), n = nrm(d); let h = sub(pole, n.map(x => x * dt3(pole, n))); h = nrm(h); const E = [n[0] * ca * a + h[0] * sa * a, n[1] * ca * a + h[1] * sa * a, n[2] * ca * a + h[2] * sa * a], F = sub(d, E);
  const rp = arm ? [side === 'L' ? .25 : -.25, -.2, -1] : [0, 0, 1], q1 = qframe(basis(u0, rp), basis(E, h)), q2 = qframe(basis(f0, rp), basis(F, h)), l1 = qmul(qinv(Q), q1), l2 = qmul(qinv(q1), q2); set(L, up, l1, w); set(L, lo, l2, w); return q2;
}
export function set(L, b, q, w) { const o = b * 4; if (w >= 1) { L[o] = q[0]; L[o + 1] = q[1]; L[o + 2] = q[2]; L[o + 3] = q[3]; return; } const s = L[o] * q[0] + L[o + 1] * q[1] + L[o + 2] * q[2] + L[o + 3] * q[3] < 0 ? -1 : 1; let x = lerp(L[o], q[0] * s, w), y = lerp(L[o + 1], q[1] * s, w), z = lerp(L[o + 2], q[2] * s, w), k = lerp(L[o + 3], q[3] * s, w); const l = Math.hypot(x, y, z, k); L[o] = x / l; L[o + 1] = y / l; L[o + 2] = z / l; L[o + 3] = k / l; }
export const turn = (L, b, q) => { const o = b * 4, r = qmul([L[o], L[o + 1], L[o + 2], L[o + 3]], q); L[o] = r[0]; L[o + 1] = r[1]; L[o + 2] = r[2]; L[o + 3] = r[3]; };
// natural speeds of the walking clips, measured from the planted foot, for a body of 1.76 m
export const GAIT = { walk: 1.16, 'walk-female': .87, 'walk-relaxed': 1.30, 'walk-formal': 1.02, 'walk-slow': .77, 'walk-happy': 1.41, 'walk-fast': 1.72, jog: 2.58, 'run-female': 3.84, walk_bag: 1.62, walk_sway: 1.42, walk_old: .48, umb_walk: 1.17, sack_walk: .93, rain_run: 2.37, aisle_walk: .76 };
export class Actor {
  constructor(spec) { spec = toCast(spec); this.p = P.make(spec); this.g = this.p.g; this.x = this.z = this.y = 0; this.yaw = 0; this.v = 0; this.ph = Math.random(); this.lean = 0; this.k = this.p.H / 1.76; this.walkClip = spec.fem > .5 ? 'walk-female' : 'walk'; this.idle = 'idle-a'; this.act = null; scene.add(this.g); this.lx = 0; this.over = 0; }
  show(on) { this.g.visible = on; }
  // one step of the walking picture. v metres a second along the body's own front
  loco(dt, v, near = true) {
    const p = this.p, A = p.A, a = Math.abs(v), W = GAIT[this.walkClip] * this.k, J = GAIT.jog * this.k, R = GAIT['run-female'] * this.k; p.free = false;
    if (a < .12) { if (this.moving) { this.moving = false; A.fade = .22; p.play(this.idle, { fade: .22 }); } p.update(dt, near); return; }
    let c1, c2, w; if (a < J) { c1 = this.walkClip; c2 = 'jog'; w = sstep(W * 1.25, J * .92, a); } else { c1 = 'jog'; c2 = 'run-female'; w = sstep(J * 1.05, R * .95, a); }
    const C1 = P.clip(c1), C2 = P.clip(c2), n1 = c1 === 'jog' ? J : W, n2 = c2 === 'jog' ? J : R, r1 = a / n1 / C1.d, r2 = a / n2 / C2.d, rate = lerp(r1, r2, w); this.ph = (this.ph + dt * Math.sign(v) * clamp(rate, .35, 2.6) + 1) % 1;
    if (!this.moving) { this.moving = true; this.mv = 0; } this.mv = Math.min(1, this.mv + dt / .18);
    if (this.mv < 1 && A.b && A.b.name !== '_') { this.from = this.from || A.b; } A.a = { name: c1, c: C1 }; A.b = { name: c2, c: C2 }; A.ta = this.ph * C1.d; A.tb = this.ph * C2.d; A.sp = 0; A.fade = 1e9; A.mix = inv(w); p.update(0, false); if (near) { const t = p.pose; p.pose = () => { }; p.update(dt, true); p.pose = t; }
    this.mark = this.moving;
  }
  stop() { if (this.moving) { this.moving = false; } }
  play(n, o) { this.moving = false; this.p.play(n, o); }
  place() { const g = this.g; g.matrixAutoUpdate = true; g.position.set(this.x, this.y, this.z); g.rotation.set(0, this.yaw, 0); }
  dispose() { this.p.dispose(); }
}
const inv = w => { let a = 0, b = 1; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (m * m * (3 - 2 * m) < w) a = m; else b = m; } return (a + b) / 2; };
/* ---------- riding ---------- */
export function sit(actor, o) {                            // o: matrix of the vehicle, seat, hands, feet, lean, look
  const p = actor.p, J = p.J, k = o.mix == null ? 1 : o.mix; const cn = o.clip || 'sitting-idle'; if (p.A.b?.name !== cn) { actor.moving = false; p.play(cn, k < 1 ? { fade: .42 } : { cut: 1, fade: .1 }); } p.free = true; const BI = P.BI, off = [o.seat[0] - J[0], o.seat[1] - J[1], o.seat[2] - J[2]];
  p.tweak = (L, B, q, hip) => { hip[0] *= 1 - k; hip[1] *= 1 - k; hip[2] *= 1 - k; q._hip = hip; const ln = (o.lean || 0) + (k < 1 ? Math.sin(k * Math.PI) * .9 : 0); if (!o.keep) { set(L, BI.hips, qaxis(1, 0, 0, ln * .45), k); set(L, BI.spine, qaxis(1, 0, 0, ln * .30), .85 * k); set(L, BI.chest, qaxis(1, 0, 0, ln * .25), .85 * k); turn(L, BI.neck, qaxis(1, 0, 0, -ln * .55)); } if (o.turn) { turn(L, BI.neck, qaxis(0, 1, 0, o.turn * .4)); turn(L, BI.head, qaxis(0, 1, 0, o.turn * .5)); }
    for (const [s, k] of [['L', 0], ['R', 1]]) { const m = s === 'L' ? 1 : -1; if (o.hands && o.hands[k]) { const h = o.hands[k], t = [h[0] - off[0], h[1] - off[1], h[2] - off[2]]; const kh = k < 1 ? sstep(.6, 1, k) : 1; if (kh < .01) continue; const q2 = reach(q, L, s, true, [t[0], t[1] + .035, t[2] - .075], [m * .75, -.75, -.25], kh); const hb = BI['hand' + s]; set(L, hb, qmul(qinv(q2), qmul(qaxis(1, 0, 0, -.15), qmul(qaxis(0, 0, 1, m * .75), qaxis(0, 1, 0, -m * .55)))), kh); set(L, BI['fing' + s], qaxis(1, 0, 0, 0), .0); } if (o.feet && o.feet[k]) { const f = o.feet[k], t = [f[0] - off[0], f[1] - off[1] + .085, f[2] - off[2] - .06]; const kf = k < 1 ? sstep(.45, .95, k) : 1; if (kf < .01) continue; const q3 = reach(q, L, s, false, t, [m * .22, .55, 1], kf); set(L, BI['foot' + s], qmul(qinv(q3), qaxis(1, 0, 0, o.toe || 0)), kf); set(L, BI['toe' + s], [0, 0, 0, 1], kf); } } };
  p.update(o.dt || 0, o.near !== false); const g = actor.g; g.matrixAutoUpdate = false; g.matrix.copy(o.m).multiply(tm.makeTranslation(off[0], off[1], off[2])); g.matrixWorldNeedsUpdate = true; if (k < 1 && actor.from) between(g.matrix, actor.from, g.matrix, k, o.out);
}
const tm = new T.Matrix4(), pA = new T.Vector3(), pB = new T.Vector3(), qA = new T.Quaternion(), qB = new T.Quaternion(), sA = new T.Vector3();
// from one place to another, in an arc: getting into a car and out again
export function between(out, A, B, k, lift = .0) { const e = sstep(0, 1, k); A.decompose(pA, qA, sA); B.decompose(pB, qB, sA); pA.lerp(pB, e); pA.y += Math.sin(e * Math.PI) * (lift || 0); qA.slerp(qB, sstep(.1, .9, k)); sA.set(1, 1, 1); return out.compose(pA, qA, sA); }
export function unsit(actor) { actor.p.tweak = null; actor.p.free = false; actor.p._hip = null; actor.g.matrixAutoUpdate = true; actor.play('idle-a', { cut: 1 }); }
