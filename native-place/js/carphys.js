// how a car really moves: four tyres with a limit, weight that leans on them, an engine with gears. Used for what you drive yourself
import { clamp, lerp, sstep, wrap, ground, isFar } from './data.js';
import { S } from './gfx.js';
import * as phys from './phys.js';
import { Veh, KIND, clampWorld } from './vehicles.js';
const { abs, sign, sin, cos, tan, atan, atan2, sqrt, hypot, min, max, PI, exp } = Math, G0 = 9.81;
// mass, where the weight sits (share on the front), its height, pull at the wheels (N), power (W), gears (top speed m/s of each), grip of the tyres, wheel driven (0 front, 1 rear, .5 both), turn of the wheel
const P = {
  car: { m: 960, wf: .60, h: .52, F: 4300, W: 52e3, g: [9.5, 17, 26, 36, 46], mu: .98, dr: 0, cd: .62, st: .60, tl: 11, snd: 1 },
  sedan: { m: 1180, wf: .59, h: .53, F: 5000, W: 76e3, g: [11, 20, 30, 41, 53], mu: 1.0, dr: 0, cd: .66, st: .60, tl: 11.2 },
  suv: { m: 1560, wf: .52, h: .55, F: 7200, W: 110e3, g: [60], mu: 1.0, dr: 0, cd: .74, st: .60, tl: 11.2, ev: 1 },
  wagon: { m: 1420, wf: .58, h: .54, F: 6200, W: 110e3, g: [12, 21, 32, 44, 56, 66], mu: 1.02, dr: 0, cd: .68, st: .60, tl: 11.6 },
  hatch: { m: 1180, wf: .60, h: .52, F: 5300, W: 81e3, g: [11, 20, 30, 41, 54], mu: 1.0, dr: 0, cd: .64, st: .62, tl: 10.8 },
  van: { m: 2100, wf: .56, h: .78, F: 7000, W: 103e3, g: [9, 16, 25, 35, 46], mu: .92, dr: 0, cd: 1.3, st: .62, tl: 12.5 },
  auto: { m: 420, wf: .36, h: .58, F: 1250, W: 7.2e3, g: [5, 9, 13, 18], mu: .86, dr: 1, cd: .8, st: .66, tl: 7 },
  cargo: { m: 520, wf: .36, h: .62, F: 1350, W: 7.4e3, g: [4.5, 8, 12, 17], mu: .84, dr: 1, cd: .85, st: .66, tl: 7.4 },
  bus: { m: 9800, wf: .38, h: 1.1, F: 31000, W: 150e3, g: [4.5, 8, 13, 19, 27], mu: .82, dr: 1, cd: 4.2, st: .72, tl: 18 }
};
export const spec = k => P[k] || P.car; export const add = (k, o) => { P[k] = o; };
// how well a surface holds: dry, wet, snow. Snow and ice come from the place itself
const SURF = [.62, 1, .96, .90, .66, .9], ROLL = [.055, .012, .014, .02, .04, .014];
export function grip(x, z) { const s = phys.surf(x, z), wet = S.uWet ? S.uWet.value : 0, o = phys.env.mu ? phys.env.mu(x, z) : null; if (o != null) return [o, s === 0 ? .05 : .013]; return [(SURF[s] || .8) * (1 - (s === 1 || s === 2 ? .26 : .38) * wet), ROLL[s] || .02]; }
const tyre = a => sin(1.35 * atan(9.5 * a));                 // rises, holds, lets go a little
Veh.prototype.real = function (dt, th, st, hb, others) {
  const K = this.K, C = P[this.kind] || P[K.like] || P.car, L = K.wb, a = L * (1 - C.wf), b = L * C.wf, m = C.m * (1 + (this.load || 0)), Iz = m * (K.hl * 2) * (K.hl * 2) * .105, mn = this.manual && !C.ev; let u = this.v, w = this.sl || 0, r = this.w || 0; const v0 = u; const [mu0, roll] = grip(this.x, this.z), mu = mu0 * C.mu * (this.grip || 1); this.mu = mu; this.th = th; this.brake = 0;
  // the wheel: quick at low speed, calm at high speed; lets itself be turned into a slide
  const sp = hypot(u, w), lim = C.st / (1 + Math.pow(sp / 15, 1.55)) + (abs(w) > 1.2 && u > 3 ? clamp(atan2(abs(w), abs(u)) * .9, 0, .34) : 0), beta = u > 4 ? atan2(w, u) : 0, want = clamp(st * lim + (this.assist === 0 ? 0 : beta * .55 * (1 - .6 * abs(st))), -C.st, C.st), rate = (abs(want) < abs(this.steer) || want * this.steer < 0 ? 4.6 : 2.5) / (1 + sp * .035); this.steer += clamp(want - this.steer, -rate * dt, rate * dt); const d = this.steer;
  // feet
  let pedal = 0, brk = 0; if (this.cruise && !th && !hb) { pedal = clamp((this.cruise - u) * .6, 0, 1); if (u > this.cruise + .8) brk = .12; } if (th < 0 && !(this.thWas < 0)) this.revArm = u <= .5; this.thWas = th; if (th > 0) { if (u < -.4) brk = th; else pedal = th; } else if (th < 0) { if (!this.rev && (u > .5 || !this.revArm)) brk = -th; else { pedal = th; this.rev = 1; } } if (th >= 0 && u > -.3) this.rev = 0; if (this.halt) { if (th || hb || abs(u) < .15) this.halt = 0; else brk = max(brk, .42); } if (brk > .02) this.brake = 1; if (hb) this.brake = 1;
  // gears
  const g = this.gear || (this.gear = 1), n = C.g.length, top = C.g[g - 1]; this.shiftT = max(0, (this.shiftT || 0) - dt); if (!C.ev && !mn) { const up = .62 + .34 * abs(pedal), dn = g > 1 ? C.g[g - 2] * (.42 + .30 * abs(pedal)) : 0; if (u > top * up && g < n && this.shiftT <= 0) { this.gear++; this.shiftT = .45; } else if (u < dn && g > 1 && this.shiftT <= 0) { this.gear--; this.shiftT = .25; } } const gt = C.g[this.gear - 1], rp = clamp(abs(u) / gt, 0, 1.15); this.rpm = lerp(this.rpm || .15, max(.15, abs(pedal) > .05 && abs(u) < 2.5 ? .28 + .25 * abs(pedal) : rp), min(1, dt * 9)); const pull = min(C.F, C.ev ? 1e9 : C.W / (gt * .80), C.W / max(1.5, abs(u))) * (rp > 1.02 ? 0 : 1) * (this.shiftT > .22 ? .15 : 1) * (this.boost || 1);
  let Fd = pedal > 0 ? pull * pedal : pedal < 0 ? -C.F * .7 * -pedal * (u < -4.5 ? 0 : 1) : 0; if (!pedal && abs(u) > .4) Fd -= sign(u) * (C.ev ? 900 : 300 + 500 * rp * C.g[0] / gt) * (m / 1100) * (mn && this.clutch ? 0 : 1); if (this.creep && !pedal && !brk && !hb && !this.rev && u < 1.4 && u > -.2 && !mn && !C.ev && this.driver) Fd += m * .35;
  const n_ = 3, h = dt / n_; let ax = this.ax || 0, slide = 0, sf = 0, sr = 0; for (let i = 0; i < n_; i++) {
    const Ff = max(.1 * m * G0, m * G0 * b / L - m * ax * C.h / L), Fr = max(.1 * m * G0, m * G0 * a / L + m * ax * C.h / L), U = max(abs(u), 1.2), dir = u < -.3 ? -1 : 1; const af = atan2(w + a * r, U) - d * dir, ar = atan2(w - b * r, U);
    const Bm = brk * mu * m * G0 * 1.02, capF = mu * Ff, capR = mu * Fr; let xf = Fd * (1 - C.dr), xr = Fd * C.dr; const s = abs(u) > .25 ? sign(u) : 0; xf -= s * Bm * .66; xr -= s * Bm * .34; let lock = 0; if (hb) { xr -= s * capR * 1.3; lock = abs(u) > 1.5 ? 1 : 0; } const spin = abs(xr) > capR * 1.02 && !hb || abs(xf) > capF * 1.02 ? 1 : 0; xf = clamp(xf, -capF * .97, capF * .97); xr = clamp(xr, -capR * .97, capR * .97);
    const kf = sqrt(max(.06, 1 - (xf / capF) ** 2 * .88)), kr = lock ? .42 : sqrt(max(.06, 1 - (xr / capR) ** 2 * .88)); const yf = -capF * tyre(af) * kf, yr = -capR * tyre(ar) * kr; const gx = sin(this.gp) * G0 * m, gy = -sin(this.gr || 0) * G0 * m * .8; const drag = C.cd * u * abs(u) + (abs(u) > .05 ? sign(u) * roll * m * G0 : 0);
    const X = xf * cos(d) - yf * sin(d) + xr - drag + (hb || (brk && abs(u) < .3) ? 0 : gx), Y = yf * cos(d) + xf * sin(d) + yr + gy, N = a * (yf * cos(d) + xf * sin(d)) - b * yr; const du = X / m + r * w, dw = Y / m - r * u, dr = N / Iz; const u0 = u; u += du * h; if ((brk || hb) && u0 * u < 0) u = 0; if (!pedal && !hb && abs(u) < (brk ? .3 : .06) && (this.driver || abs(gx) < m * .25)) u = 0; w += dw * h; r += dr * h; r *= 1 - .9 * h;
    // at walking pace wheels simply roll where they point
    const k = 1 - sstep(1.2, 4.2, abs(u)), rk = u * tan(d) / L; r = lerp(r, rk, k * min(1, h * 30)); w = lerp(w, rk * b, k * min(1, h * 30)); ax = lerp(ax, X / m, .25); sf = max(sf, abs(af) * (abs(u) > 3 ? 1 : 0), spin && !C.dr ? .3 : 0); sr = max(sr, abs(ar) * (abs(u) > 3 ? 1 : 0), lock ? .5 : 0, spin && C.dr ? .3 : 0); slide = max(slide, spin * .4, lock * .8);
  }
  this.ax = ax; this.ay = r * u; this.v = u; this.sl = w; this.w = r; this.slipF = sf; this.slipR = sr; this.slide = clamp(max(slide, sstep(.10, .24, max(sf, sr)) * min(1, sp / 6))); this.yaw = wrap(this.yaw + r * dt); const fx = sin(this.yaw), fz = cos(this.yaw); this.crash(this.x + (fx * this.v + fz * this.sl) * dt, this.z + (fz * this.v - fx * this.sl) * dt, others, m, Iz, dt);
  // the body leans on its springs
  const ay = clamp(r * u, -12, 12), tr = clamp(ay * (K.open ? .016 : C.h * .017), -.16, .16), tp = clamp(-ax * C.h * .014, -.085, .085); this.rv += ((tr - this.roll) * 95 - this.rv * 9.5) * dt; this.roll += this.rv * dt; this.pv += ((tp - this.pitch) * 90 - this.pv * 9) * dt; this.pitch = clamp(this.pitch + this.pv * dt, -.12, .12); this.after(dt); void v0;
};
// walls, posts and other vehicles: a push where they touch, which also turns
Veh.prototype.crash = function (nx, nz, others, m, Iz, dt) {
  const K = this.K, fx = sin(this.yaw), fz = cos(this.yaw), n = K.hl > 3 ? 5 : 3, r = K.hw; let px = 0, pz = 0, hits = 0; const C = [];
  if (others) for (const q of others) { if (q === this || q.off) continue; const R = q.K.hl + K.hl + .4, dx0 = q.x - nx, dz0 = q.z - nz; if (abs(dx0) > R || abs(dz0) > R || this.skipV && this.skipV(q)) continue; if (abs((q.y || 0) - this.y) > 2.2) continue; const gx = sin(q.yaw), gz = cos(q.yaw), mq = q.K.hl > 3 ? 5 : 3; let b = null; for (let i = 0; i < n; i++) { const o = lerp(-(K.hl - r), K.hl - r, i / (n - 1)), cx = nx + fx * o, cz = nz + fz * o; for (let j = 0; j < mq; j++) { const e = lerp(-(q.K.hl - q.K.hw), q.K.hl - q.K.hw, j / (mq - 1)), dx = cx - q.x - gx * e, dz = cz - q.z - gz * e, d = hypot(dx, dz), k = r + q.K.hw - .03; if (d < k && d > .001 && (!b || k - d > b[0])) b = [k - d, dx / d, dz / d, cx - dx / d * r, cz - dz / d * r]; } } if (b) { const M2 = (P[q.kind] || P[q.K.like] || { m: q.K.two ? 180 : 1000 }).m, sh = q.fixed ? 1 : M2 / (m + M2); px += b[1] * b[0] * max(.35, sh); pz += b[2] * b[0] * max(.35, sh); C.push([b[1], b[2], b[3] - nx, b[4] - nz, b[0], q, M2]); hits++; } }
  for (let i = 0; i < n; i++) { const o = lerp(-(K.hl - r), K.hl - r, i / (n - 1)), cx = nx + fx * o, cz = nz + fz * o, h = phys.solve(cx, cz, r, this.y, 1.6, this.skip); if (h.n) { const dx = h.x - cx, dz = h.z - cz, d = hypot(dx, dz); if (d < 1e-4) continue; px += dx; pz += dz; C.push([dx / d, dz / d, cx - dx / d * r - nx, cz - dz / d * r - nz, d, null, 0, h.s]); hits++; } }
  if (hits) { nx += px / max(1, hits * .6); nz += pz / max(1, hits * .6); let vx = fx * this.v + fz * this.sl, vz = fz * this.v - fx * this.sl, w = this.w || 0;
    for (const [ux, uz, rx, rz, , q, M2, s] of C) { // velocity of the touching point (turning left is positive: v += w x r)
      let ox = 0, oz = 0; if (q) { ox = sin(q.yaw) * (q.v || 0) + (q.kx || 0); oz = cos(q.yaw) * (q.v || 0) + (q.kz || 0); } const cvx = vx + w * rz - ox, cvz = vz - w * rx - oz, vn = cvx * ux + cvz * uz; if (vn >= 0) continue; const rn = rz * ux - rx * uz, inv = 1 / m + rn * rn / Iz + (q && !q.fixed ? 1 / M2 : 0), e = abs(vn) > 3 ? .16 : 0, J = -(1 + e) * vn / inv; const tx = -uz, tz = ux, vt = cvx * tx + cvz * tz, rt = rz * tx - rx * tz, it = 1 / m + rt * rt / Iz, Jt = clamp(-vt / it, -J * .28, J * .28); const Ix = ux * J + tx * Jt, Iz2 = uz * J + tz * Jt; vx += Ix / m; vz += Iz2 / m; w += (rz * Ix - rx * Iz2) / Iz;
      this.hitV = max(this.hitV || 0, -vn); this.dent(rx, rz, -vn); if (q) { this.touched = q; q.bumped = { x: -ux, z: -uz, v: -vn }; if (!q.fixed) { q.kx = (q.kx || 0) - Ix / M2; q.kz = (q.kz || 0) - Iz2 / M2; q.kw = clamp((q.kw || 0) - (uz * (nx + rx - q.x) - ux * (nz + rz - q.z)) * -J / (M2 * 3.2), -2.5, 2.5); q.dent && q.dent(nx + rx - q.x, nz + rz - q.z, -vn); } } else if (s && s.soft && -vn > s.soft) { this.broke = s; } }
    this.v = vx * fx + vz * fz; this.sl = vx * fz - vz * fx; this.w = clamp(w, -3.5, 3.5); }
  const c = clampWorld(nx, nz); if (c[2]) { this.v *= .8; this.edge = 1; } else this.edge = 0; if (!this.deepOk && ground(c[0], c[1]) < -1.75 && phys.floor(c[0], c[1], this.y) < -1.75) { this.v *= .3; return; } this.x = c[0]; this.z = c[1]; void dt;
};
// where it was hit: front, back, left, right, each 0..1
Veh.prototype.dent = function (rx, rz, v) { if (v < 2.6) return; const fx = sin(this.yaw), fz = cos(this.yaw), f = (rx * fx + rz * fz) / this.K.hl, l = (rx * fz - rz * fx) / this.K.hw, k = clamp((v - 2.2) / 26, 0, .5), D = this.dm || (this.dm = [0, 0, 0, 0]); if (abs(f) > .72) D[f > 0 ? 0 : 1] = clamp(D[f > 0 ? 0 : 1] + k); if (abs(l) > .6) D[l > 0 ? 2 : 3] = clamp(D[l > 0 ? 2 : 3] + k * .8); };
// a vehicle that was hit rolls out its push
export function knocked(v, dt) { if (!v.kx && !v.kz && !v.kw) return false; const k = exp(-dt * 2.6); v.x += v.kx * dt; v.z += v.kz * dt; v.yaw = wrap(v.yaw + (v.kw || 0) * dt); v.kx *= k; v.kz *= k; v.kw *= exp(-dt * 3); if (hypot(v.kx, v.kz) < .06) { v.kx = v.kz = v.kw = 0; } const h = phys.solve(v.x, v.z, v.K.hw, v.y, 1.5); if (h.n) { v.x = h.x; v.z = h.z; v.kx *= .5; v.kz *= .5; } return true; }
void KIND; void isFar; void PI;
