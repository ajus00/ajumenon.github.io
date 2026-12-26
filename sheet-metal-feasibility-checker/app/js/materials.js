// Material data (typical values, replace with mill-certificate data) and forming physics.
// Units: MPa, GPa, mm, kg/m3, USD/kg.
// Rp, Rm, A, n, r: typical values. rmin: [thickness up to, smallest inside radius / thickness] for a 90° bend across the
// grain. sb: springback in degrees of a 90° bend with R = t, low and high. range: thickness sold as sheet or strip.
// cor: 0 bare steel, 1 zinc coated, 2 does not rust. par: factor on the radius for a bend along the grain.
import { sizes } from './limits.js';

export const MATERIALS = [
  { id: 'dc01', short: 'DC01', name: 'DC01 cold-rolled mild steel', group: 'steel', E: 210, nu: 0.3, Rp: 210, Rm: 330, A: 0.33, n: 0.18, r: [1.4, 1.0, 1.6], RA: 65, rho: 7850, price: 0.95, m: 0.012, shear: 0.78, air: 0.16, rmin: [[3, 0], [6, 0.5], [99, 1]], cutSpeed: 'ms', clear: 0.07, sb: [1, 3], range: [0.35, 3], cor: 0, co2: 2.5 },
  { id: 'dc04', short: 'DC04', name: 'DC04 deep-drawing steel', group: 'steel', E: 210, nu: 0.3, Rp: 170, Rm: 310, A: 0.40, n: 0.21, r: [1.8, 1.4, 2.1], RA: 70, rho: 7850, price: 1.0, m: 0.013, shear: 0.78, air: 0.15, rmin: [[3, 0], [6, 0.5], [99, 1]], cutSpeed: 'ms', clear: 0.06, sb: [0.8, 2.5], range: [0.35, 3], cor: 0, co2: 2.5 },
  { id: 'dc06', short: 'DC06', name: 'DC06 IF extra-deep-drawing steel', group: 'steel', E: 210, nu: 0.3, Rp: 140, Rm: 290, A: 0.44, n: 0.23, r: [2.0, 1.7, 2.5], RA: 72, rho: 7850, price: 1.08, m: 0.014, shear: 0.78, air: 0.15, rmin: [[3, 0], [6, 0.5], [99, 1]], cutSpeed: 'ms', clear: 0.06, sb: [0.8, 2.5], range: [0.35, 3], cor: 0, co2: 2.5 },
  { id: 'dx51', short: 'DX51D', name: 'DX51D+Z galvanised steel', group: 'steel', E: 210, nu: 0.3, Rp: 250, Rm: 340, A: 0.26, n: 0.17, r: [1.0, 1.0, 1.3], RA: 60, rho: 7850, price: 1.1, m: 0.012, shear: 0.78, air: 0.16, rmin: [[3, 0.5], [6, 1], [99, 1.5]], cutSpeed: 'ms', clear: 0.07, sb: [1, 3], range: [0.4, 6], cor: 1, co2: 2.5 },
  { id: 's355mc', short: 'S355MC', name: 'S355MC high-strength low-alloy steel', group: 'steel', E: 210, nu: 0.3, Rp: 380, Rm: 480, A: 0.22, n: 0.14, r: [0.9, 1.0, 1.0], RA: 55, rho: 7850, price: 0.98, m: 0.010, shear: 0.78, air: 0.18, rmin: [[3, 0.3], [6, 0.5], [99, 0.8]], cutSpeed: 'ms', clear: 0.08, sb: [2, 4], range: [1.5, 20], cor: 0, co2: 2.5 },
  { id: 's420mc', short: 'S420MC', name: 'S420MC high-strength low-alloy steel', group: 'steel', E: 210, nu: 0.3, Rp: 450, Rm: 540, A: 0.19, n: 0.13, r: [0.9, 1.0, 1.0], RA: 52, rho: 7850, price: 1.02, m: 0.010, shear: 0.78, air: 0.18, rmin: [[3, 0.4], [6, 0.5], [99, 0.8]], cutSpeed: 'ms', clear: 0.09, sb: [2.5, 5], range: [1.5, 20], cor: 0, co2: 2.5 },
  { id: 's500mc', short: 'S500MC', name: 'S500MC high-strength low-alloy steel', group: 'steel', E: 210, nu: 0.3, Rp: 530, Rm: 610, A: 0.16, n: 0.11, r: [0.9, 1.0, 1.0], RA: 50, rho: 7850, price: 1.08, m: 0.009, shear: 0.76, air: 0.19, rmin: [[3, 0.6], [6, 0.8], [99, 1.2]], cutSpeed: 'ms', clear: 0.10, sb: [3.5, 6], range: [1.5, 16], cor: 0, co2: 2.5 },
  { id: 's700mc', short: 'S700MC', name: 'S700MC ultra-high-strength steel', group: 'ahss', E: 210, nu: 0.3, Rp: 740, Rm: 830, A: 0.12, n: 0.08, r: [0.8, 1.0, 0.9], RA: 45, rho: 7850, price: 1.3, m: 0.008, shear: 0.72, air: 0.21, rmin: [[3, 0.8], [6, 1.2], [99, 1.6]], cutSpeed: 'ms', clear: 0.12, flc0: 0.12, sb: [5.5, 8], range: [2, 10], cor: 0, co2: 2.5 },
  { id: 'dp600', short: 'DP600', name: 'DP600 dual-phase steel', group: 'ahss', dual: true, E: 210, nu: 0.3, Rp: 380, Rm: 620, A: 0.20, n: 0.16, r: [0.8, 0.9, 1.0], RA: 45, rho: 7850, price: 1.25, m: 0.009, shear: 0.75, air: 0.20, rmin: [[3, 1], [6, 1.5], [99, 2]], cutSpeed: 'ms', clear: 0.11, flc0: 0.25, sb: [4, 6.5], range: [0.5, 3], cor: 0, co2: 2.5 },
  { id: 'dp800', short: 'DP800', name: 'DP800 dual-phase steel', group: 'ahss', dual: true, E: 210, nu: 0.3, Rp: 490, Rm: 830, A: 0.14, n: 0.12, r: [0.8, 0.9, 1.0], RA: 40, rho: 7850, price: 1.4, m: 0.008, shear: 0.72, air: 0.22, rmin: [[3, 1.5], [99, 2]], cutSpeed: 'ms', clear: 0.13, flc0: 0.18, sb: [6, 9], range: [0.5, 2.5], cor: 0, co2: 2.5 },
  { id: 'dp1000', short: 'DP1000', name: 'DP1000 dual-phase steel', group: 'ahss', dual: true, E: 210, nu: 0.3, Rp: 660, Rm: 1040, A: 0.10, n: 0.08, r: [0.8, 0.9, 1.0], RA: 35, rho: 7850, price: 1.55, m: 0.007, shear: 0.68, air: 0.24, rmin: [[3, 2], [99, 3]], cutSpeed: 'ms', clear: 0.14, flc0: 0.12, sb: [8, 12], range: [0.5, 2.1], cor: 0, co2: 2.5 },
  { id: 'ss304', short: '304 stainless', name: '1.4301 / 304 stainless (annealed)', group: 'stainless', E: 195, nu: 0.29, Rp: 290, Rm: 620, A: 0.50, n: 0.40, r: [1.0, 1.1, 0.9], RA: 65, rho: 7900, price: 3.2, m: 0.010, shear: 0.80, air: 0.21, rmin: [[3, 0.5], [6, 1], [99, 1.5]], cutSpeed: 'ss', clear: 0.09, flc0: 0.40, sb: [2, 4], range: [0.1, 20], cor: 2, co2: 3.7 },
  { id: 'ss430', short: '430 stainless', name: '1.4016 / 430 ferritic stainless', group: 'stainless', E: 200, nu: 0.29, Rp: 280, Rm: 480, A: 0.25, n: 0.20, r: [1.2, 1.0, 1.5], RA: 60, rho: 7700, price: 2.2, m: 0.010, shear: 0.80, air: 0.18, rmin: [[3, 0.5], [6, 1], [99, 1.5]], cutSpeed: 'ss', clear: 0.08, sb: [1, 3], range: [0.3, 6], cor: 2, co2: 3.7 },
  { id: 'ss4310', short: '1.4310 spring', name: '1.4310 / 301 spring strip (C1300)', group: 'stainless', E: 185, nu: 0.29, Rp: 1150, Rm: 1380, A: 0.10, n: 0.10, r: [0.8, 1.0, 0.9], RA: 38, rho: 7900, price: 6.5, m: 0.005, shear: 0.65, air: 0.24, rmin: [[0.25, 1.5], [0.5, 2], [0.75, 2.5], [99, 3]], par: 2, cutSpeed: 'ss', clear: 0.12, flc0: 0.10, sb: [5, 14], range: [0.05, 2.5], cor: 2, co2: 3.7 },
  { id: 'al5052', short: '5052-H32', name: 'EN AW-5052-H32 aluminium', group: 'aluminium', E: 70, nu: 0.33, Rp: 195, Rm: 230, A: 0.12, n: 0.11, r: [0.6, 0.7, 0.8], RA: 40, rho: 2680, price: 4.0, m: 0.002, shear: 0.62, air: 0.14, rmin: [[1.6, 0.5], [3.2, 1], [6.4, 1.5], [99, 2]], cutSpeed: 'al', clear: 0.05, flc0: 0.20, sb: [1.5, 4], range: [0.3, 10], cor: 2, co2: 10.5 },
  { id: 'al5754', short: '5754-O', name: 'EN AW-5754-O aluminium', group: 'aluminium', E: 70, nu: 0.33, Rp: 100, Rm: 220, A: 0.22, n: 0.28, r: [0.7, 0.75, 0.8], RA: 55, rho: 2670, price: 4.2, m: 0.001, shear: 0.62, air: 0.13, rmin: [[3, 0.5], [6, 1], [99, 1.5]], cutSpeed: 'al', clear: 0.05, flc0: 0.25, sb: [1.5, 3], range: [0.3, 12], cor: 2, co2: 10.5 },
  { id: 'al6061t6', short: '6061-T6', name: 'EN AW-6061-T6 aluminium', group: 'aluminium', E: 69, nu: 0.33, Rp: 276, Rm: 310, A: 0.10, n: 0.06, r: [0.6, 0.6, 0.7], RA: 35, rho: 2700, price: 4.5, m: 0.002, shear: 0.65, air: 0.16, rmin: [[1, 1], [1.6, 1.5], [3.2, 2.5], [6.4, 3.5], [99, 4.5]], cutSpeed: 'al', clear: 0.06, flc0: 0.12, sb: [3.3, 8.5], range: [0.4, 25], cor: 2, co2: 10.5 },
  { id: 'cu', short: 'Cu-ETP', name: 'Cu-ETP copper, half hard (R240)', group: 'copper', E: 117, nu: 0.34, Rp: 200, Rm: 260, A: 0.15, n: 0.20, r: [0.9, 0.9, 0.9], RA: 60, rho: 8940, price: 10.5, m: 0.005, shear: 0.70, air: 0.14, rmin: [[3, 0.5], [6, 1], [99, 1.5]], cutSpeed: 'cu', clear: 0.05, flc0: 0.25, sb: [0.3, 1], range: [0.05, 10], cor: 2 },
  { id: 'brass', short: 'CuZn37', name: 'CuZn37 brass, half hard (R350)', group: 'copper', E: 110, nu: 0.34, Rp: 250, Rm: 370, A: 0.25, n: 0.35, r: [0.9, 0.95, 1.0], RA: 55, rho: 8440, price: 8.0, m: 0.006, shear: 0.70, air: 0.15, rmin: [[3, 0.5], [6, 1], [99, 1.5]], cutSpeed: 'cu', clear: 0.06, flc0: 0.30, sb: [0.5, 1.5], range: [0.1, 10], cor: 2 },
  { id: 'cusn6', short: 'CuSn6', name: 'CuSn6 bronze strip (R420)', group: 'copper', E: 118, nu: 0.34, Rp: 390, Rm: 470, A: 0.17, n: 0.12, r: [0.9, 0.95, 1.0], RA: 50, rho: 8800, price: 14, m: 0.005, shear: 0.68, air: 0.17, rmin: [[0.5, 0.5], [1, 1], [99, 1.5]], par: 2, cutSpeed: 'cu', clear: 0.07, flc0: 0.18, sb: [2.8, 7], range: [0.05, 5], cor: 2 },
  { id: 'ti2', short: 'Ti grade 2', name: 'Titanium grade 2', group: 'titanium', E: 105, nu: 0.34, Rp: 345, Rm: 445, A: 0.25, n: 0.15, r: [3.0, 3.5, 4.0], RA: 45, rho: 4510, price: 32, m: 0.015, shear: 0.70, air: 0.22, rmin: [[1.6, 2], [3.2, 2.5], [99, 3]], cutSpeed: 'ti', clear: 0.08, flc0: 0.22, sb: [2.9, 7.5], range: [0.3, 20], cor: 2 },
];

// materials a user adds in the shop data: a known grade with some of its numbers replaced
let custom = [];
export const setCustom = L => { custom = (L || []).filter(m => m && m.id).map(m => ({ ...(MATERIALS.find(x => x.id === m.like) || MATERIALS[0]), ...m, own: true })); };
export const allMaterials = () => MATERIALS.concat(custom);
export const byId = id => allMaterials().find(m => m.id === id) || MATERIALS[0];

// ---- anisotropy ----
export function anisotropy(m) { const [r0, r45, r90] = m.r; return { rbar: (r0 + 2 * r45 + r90) / 4, dr: (r0 + r90 - 2 * r45) / 2 }; }

// ---- flow curve (Swift, calibrated to Rp, Rm and n) ----
export function flowModel(m) {
  const K = m.Rm * Math.pow(Math.E / m.n, m.n); // Hollomon strength coefficient from Rm and n
  const e0 = Math.pow(m.Rp / K, 1 / m.n);       // Swift pre-strain so that sigma(0) = Rp
  const sigma = (eps, rate = 0.001) => K * Math.pow(e0 + Math.max(0, eps), m.n) * Math.pow(Math.max(rate, 1e-6) / 0.001, m.m || 0);
  return { K, e0, sigma, uniform: m.n };
}

// ---- forming limit curve ----
// Steels: Keeler-Brazier (NADDRG) FLC0 = (23.3 + 14.13 t) n/0.21 [% eng.], t capped at 3 mm.
// Left side: constant thinning in true strain; right side: slope 0.6 in engineering strain up to e2 = 20 %.
export function flc0(m, t) {
  if (m.flc0) return m.flc0 * (1 + 0.15 * Math.min(Math.max(t - 1, 0), 2) / 2);
  const v = (23.3 + 14.13 * Math.min(t, 3)) * Math.min(m.n, 0.27) / 0.21;
  return Math.min(v, 60) / 100;
}
export function flcCurve(m, t) {
  const F0 = flc0(m, t), e10 = Math.log(1 + F0);
  const pts = [];
  for (let e2 = -0.4; e2 <= 0.0001; e2 += 0.02) pts.push([e2, e10 - e2]);
  for (let e2eng = 0.01; e2eng <= 0.4001; e2eng += 0.01) { const e1eng = e2eng <= 0.2 ? F0 + 0.6 * e2eng : F0 + 0.12 + 0.2 * (e2eng - 0.2); pts.push([Math.log(1 + e2eng), Math.log(1 + e1eng)]); }
  return { F0, pts, at(e2) { if (e2 <= 0) return e10 - e2; const e2eng = Math.exp(e2) - 1; const e1eng = e2eng <= 0.2 ? F0 + 0.6 * e2eng : F0 + 0.12 + 0.2 * (e2eng - 0.2); return Math.log(1 + e1eng); } };
}
// zone of a strain point: safe / marginal (within 10 % eng. major strain of FLC) / fail
export function flcZone(m, t, e1, e2) {
  const c = flcCurve(m, t); const lim = c.at(e2); const limEng = Math.exp(lim) - 1, e1Eng = Math.exp(e1) - 1;
  const margin = limEng - e1Eng;
  return { lim, margin, zone: e1 >= lim ? 'fail' : margin < 0.10 ? 'marginal' : 'safe' };
}

// ---- bending ----
export function rminTable(m, t) { for (const [tmax, k] of m.rmin) if (t <= tmax) return k; return m.rmin[m.rmin.length - 1][1]; }
export function bendLimits(m, t, parallelToRD = false) {
  const dy = Math.max(0, 50 / m.RA - 1);            // Datsko & Yang: Rmin/t = 50/RA - 1
  const tab = rminTable(m, t);
  let ratio = Math.max(dy, tab);
  if (parallelToRD) ratio = ratio * (m.par || (m.group === 'steel' ? 1.25 : 1.5)) + (ratio === 0 ? 0.5 : 0);
  return { ratio, Rmin: ratio * t, datsko: dy, table: tab };
}
// Grades that can be folded by 180° whatever the radius, even flat on themselves. All others need their smallest radius in a hem too.
export const folds = m => m.group !== 'ahss' && m.group !== 'titanium' && m.A >= 0.2 && m.Rp <= 300;
// A bend within 40° of the rolling direction counts as running along it. A blank turned by 45° keeps two crossing bends clear of it.
export const ALONG = Math.cos(40 * Math.PI / 180);
export function outerStrain(R, t, K = 0.5) { return Math.log((R + t) / (R + K * t)); } // true outer-fibre strain
const VDIES = [4, 5, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 25, 30, 32, 35, 40, 45, 50, 60, 70, 80, 100, 125, 160, 200];
// pick a V-die for air bending: radius ~ air-fraction * V, V between 6t and 12t
export function pickVDie(m, t, R) {
  const vs = sizes('vdie', VDIES); const want = Math.max(6 * t, Math.min(12 * t, R / m.air));
  let best = vs[vs.length - 1]; for (const v of vs) if (v >= want - 1e-9) { best = v; break; }
  const vMin = vs.find(v => v >= 6 * t - 1e-9) || best;
  return { V: best, Rair: m.air * best, vMin, RairMin: m.air * vMin };
}
// Kalpakjian springback: Ri/Rf = 4x^3 - 3x + 1, x = Ri*Y/(E*t), plane-strain moduli
export function springback(m, t, R, angleDeg) {
  const f = flowModel(m); const eo = outerStrain(R, t);
  const Y = (m.Rp + f.sigma(eo)) / 2 * 2 / Math.sqrt(3);
  const Ep = m.E * 1000 / (1 - m.nu * m.nu);
  const x = Math.min(0.5, R * Y / (Ep * t));
  const ratio = 4 * x ** 3 - 3 * x + 1; // Ri/Rf
  const Rf = ratio > 1e-6 ? R / ratio : Infinity;
  const Ks = (R + t / 2) / (Rf + t / 2);
  const finalAng = angleDeg * Ks, dAng = angleDeg - finalAng;
  const over = angleDeg / Ks - angleDeg; // overbend needed so the part relaxes to the target angle
  return { x, Rf, Ks, finalAng, dAng, over, Y };
}
// Springback in practice: a band per grade from shop measurements and mill data (see docs/method.md), for a 90° bend with
// R = t. It grows with R/t and with the angle. The formula above only holds for a free bend that stays round, and
// gives far less than a press shop measures. own: measured values [{ t, R, angle, vals: [degrees…] }] replace the band.
export const springScale = (t, R, angle) => (0.4 + 0.6 * R / t) * angle / 90;
export function springBand(m, t, R, angle, own = null) {
  const k = springScale(t, R, angle), S = ((m.Rp + m.Rm) / 2 / 270) * (210 / m.E), [a, b] = m.sb || [S, 2.6 * S]; let lo = a * k, hi = b * k, n = 0;
  const M = (own || []).filter(x => x.vals && x.vals.length && x.t > 0); if (M.length) { const r = M.flatMap(x => x.vals.map(v => v / springScale(x.t, x.R, x.angle || 90))); n = r.length; const c = r.reduce((s, x) => s + x, 0) / n, w = Math.max(...r.map(x => Math.abs(x - c)), 0.05 * c); lo = (c - w) * k; hi = (c + w) * k; }
  const mid = (lo + hi) / 2, strike = mid > 2.0001 || !!m.dual, half = (hi - lo) / 2; return { lo, hi, mid, half, own: n, strike, free: Math.max(1, Math.ceil(half * 2 - 1e-6) / 2), held: m.group === 'ahss' || m.group === 'titanium' ? 1 : 0.5 };
}
// press brake (V-die) and wipe-die bending force, Kalpakjian F = k * Rm * L * t^2 / W
export function bendForce(m, t, L, W, kind = 'v') { const k = kind === 'v' ? 1.33 : kind === 'u' ? 0.7 : 0.33; return k * m.Rm * L * t * t / W; } // N
// To close a hem over a gap, or to press it flat. A press brake tool maker's table for 0.6 to 1.25 mm sheet of 420 N/mm²: 150 and
// 400 kN a metre for each millimetre of thickness, and in proportion to the strength.
export const flatHem = (R, t) => R < 0.25 * t;
export const hemForce = (m, t, L, R) => (flatHem(R, t) ? 0.95 : 0.36) * m.Rm * L * t; // N
export const HEMTOOL = 1000; // kN a metre that hemming tools of a press brake carry
export function hemTooHard(m, t, bends) {
  const q = Math.max(0, ...bends.filter(b => b.angle > 165).map(b => hemForce(m, t, 1, b.R))); // N a millimetre is kN a metre
  return q > HEMTOOL ? `closing the hem takes ${Math.round(q / 10) * 10} kN a metre, and hemming tools of a press brake carry ${HEMTOOL}` : '';
}
export function cutForce(m, t, Lcut) { return m.shear * m.Rm * Lcut * t; } // N
// The thinnest punch that lasts: its steel carries sigAllow, and its tip does not buckle, S = 2·π²·E·I / (l²·F) with one
// end held in the shank and the other guided by the stripper. The shortest tip that can be built reaches through 2.5 mm
// of the stripper, 0.5 mm of air, the sheet, and 1.5 mm into the die.
export const TIP = { land: 2.5, gap: 0.5, entry: 1.5 };
export const freeTip = (m, t, d, S) => Math.sqrt(Math.PI ** 2 * 210000 * d ** 3 / (32 * S * m.shear * m.Rm * t)); // free length that is S times safe
export function punchLimit(m, t, sigAllow = 1800) {
  const F = m.shear * m.Rm * t, l = TIP.land + TIP.gap + t + TIP.entry, press = 4 * F / sigAllow, buckle = Math.cbrt(1.5 * 32 * l * l * F / (Math.PI ** 2 * 210000));
  return { d: Math.max(press, buckle), by: buckle > press ? 'buckle' : 'press', l };
}
export const minPunchDia = (m, t) => punchLimit(m, t).d;

// ---- deep drawing ----
// How far the edge of a punched hole can be stretched when a punch with a round nose opens it into a collar.
// RIM: low-carbon steel, the smallest hole as a share of the middle diameter of the collar, by hole over thickness. Small
// cracks begin at these values, and a tenth more avoids them. Hard aluminium needs 0.89 / 0.72 of it.
// RIM_TEST: hole expansion of stronger steels in %, from tests with a cone. S355MC to S500MC: typical of the usual grades.
// Dual phase: the best that was published, and steels of the same strength differ by a factor of three
export const RIM = [[3, 0.42], [5, 0.42], [6.5, 0.43], [8, 0.44], [10, 0.45], [15, 0.48], [20, 0.52], [35, 0.57], [50, 0.65], [100, 0.75]], RIM_HARD = 0.89 / 0.72, RIM_TEST = { s355mc: 80, s420mc: 60, s500mc: 40, dp600: 70, dp800: 52, dp1000: 51 };
// most: the stretch that the edge holds, 1 = twice as wide. sure: false when only an upper bound is known. x: hole over thickness.
// her: the hole expansion that the user has entered for a grade, 1 = 100 %
export function rimOf(m, x) {
  if (m.her != null) return { most: m.her, sure: true, own: true };
  const i = RIM.findIndex(q => x <= q[0]), a = RIM[Math.max(0, i < 0 ? RIM.length - 1 : i - 1)], b = RIM.at(i), k = b[0] > a[0] ? a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]) : b[1], al = m.group === 'aluminium', test = RIM_TEST[m.like || m.id], soft = 1 / k - 1;
  if (test) return { most: Math.min(soft, test / 100), sure: m.group !== 'ahss', test: true }; if (m.group !== 'ahss' && m.A >= (al ? 0.2 : 0.25)) return { most: soft, sure: true, of: 'soft sheet' };
  return al ? { most: 1 / (k * RIM_HARD) - 1, sure: true, of: 'hard aluminium' } : { most: soft, sure: false };
}
export function ldr(m) { const { rbar } = anisotropy(m); return Math.exp(0.74 * Math.sqrt((1 + rbar) / 2)); } // Whiteley / Hosford-Caddell
// what one draw manages in the shop: 0.85 × LDR at d/t = 100, less for a thin blank because friction under the blank
// holder takes a larger share of the punch force
export const firstDraw = (m, t, d) => 0.85 * ldr(m) - 0.0011 * (Math.min(300, Math.max(20, d / t)) - 100);
export const redraw = (m, k) => Math.min(1 + 0.27 * (ldr(m) - 1), m.group === 'steel' ? 1.3 : 1.25) - 0.05 * Math.max(0, k - 1);
// most: the share of its limit that the first of several draws may use
export function drawPlan(m, t, D0, d, most = 0.94) {
  const L = ldr(m), beta = D0 / d, stages = [], one = firstDraw(m, t, d);
  if (beta <= one * (most < 0.94 ? most : 1) + 1e-9) stages.push({ from: D0, to: d, beta, lim: one });
  else {
    // more than one draw: the first one stays 6 % below its limit, the redraws take the rest
    let d1 = D0 / 1.8; for (let i = 0; i < 20; i++) d1 = D0 / (most * firstDraw(m, t, d1)); const lim1 = firstDraw(m, t, d1); d1 = Math.max(d1, d); stages.push({ from: D0, to: d1, beta: D0 / d1, lim: lim1 }); let cur = d1;
    for (let k = 1; k < 8 && cur / d > 1.0001; k++) { const lim = redraw(m, k), nd = Math.max(d, cur / lim); stages.push({ from: cur, to: nd, beta: cur / nd, lim }); cur = nd; }
  }
  const s1 = stages[0], F = Math.PI * s1.to * t * m.Rm * Math.max(0.3, s1.beta - 0.7); // Kalpakjian: punch force of the first draw, N
  const pBH = 0.0025 * ((s1.beta - 1) ** 3 + 0.005 * s1.to / t) * m.Rm; // Siebel: blank holder pressure of the first draw, MPa
  const BHF = pBH * Math.PI / 4 * (D0 * D0 - (s1.to + 10 * t) ** 2);
  return { ldr: L, beta, b1: s1.lim, one, bn: redraw(m, 1), stages, F, pBH, BHF: Math.max(0, BHF), relT: 100 * t / D0, rimT: t * Math.sqrt(D0 / d) };
}

// ---- laser cutting speed (fiber laser ~4 kW, mm/s) ----
export function laserSpeed(kind, t) {
  const tab = { ms: [[1, 500], [2, 230], [3, 110], [5, 55], [8, 33], [10, 25], [15, 15], [20, 11]], ss: [[1, 480], [2, 190], [3, 90], [5, 35], [8, 15], [10, 10], [15, 5]], al: [[1, 450], [2, 180], [3, 80], [5, 30], [8, 12], [10, 8]], cu: [[1, 200], [2, 80], [3, 35], [5, 12]], ti: [[1, 250], [2, 100], [3, 50], [5, 20], [8, 8]] }[kind] || [[1, 300], [3, 80], [6, 25]];
  if (t <= tab[0][0]) return tab[0][1];
  for (let i = 1; i < tab.length; i++) if (t <= tab[i][0]) { const [t0, v0] = tab[i - 1], [t1, v1] = tab[i]; return v0 + (v1 - v0) * (t - t0) / (t1 - t0); }
  return tab[tab.length - 1][1] * tab[tab.length - 1][0] / t;
}
export function laserMaxT(kind) { return { ms: 25, ss: 20, al: 15, cu: 8, ti: 12 }[kind] || 12; }
