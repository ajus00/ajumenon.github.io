// What a die costs, how long it takes and how sure that is. The price is built from what the die consists of:
// weight, cutting punches, bending and drawing tools, cams, stations and try-out. All prices are starting values of
// this app in US dollars, set with the help of a review by an AI model in the role of a toolmaker; a shop replaces them.
import { G } from './geom2d.js';
import * as Mt from './materials.js';
import { cash } from './money.js';
import { PLATES, up, clearance, cutKN } from './tooling.js';

export const PRICES = { design0: 1800, designSt: 700, steel0: 1500, kg: 9, punch: 450, wire: 3, bend: 1200, bendMm: 12, draw: 3000, drawMm: 35, cam: 5000, station: 900, sensors: 1200, tryout: 0.12, gauge: 2000, samples: 800, spare: 0.05, drill: 0.15, grind: 400, grindEvery: 60000 };
export const FORMING = { collar: 2400, emboss: 1900, louvre: 2200, bridge: 2200, lance: 2100, sink: 1300 };
export const MATF = { steel: 1, ahss: 1.25, stainless: 1.15, aluminium: 1, copper: 1, titanium: 1.4 };
export const SCRAP = { steel: 0.12, ahss: 0.12, stainless: 0.35, aluminium: 0.35, copper: 0.6, titanium: 0.2 }; // share of the metal price a scrap dealer pays back
export const MAXBLANK = 800; // longest blank that is still cut in one blanking die
const thick = t => 1 + 0.12 * Math.max(0, t - 2);
const roundTo = (x, s) => Math.round(x / s) * s;
// money as an estimate deserves it: two figures that count
export const rough = x => { const a = Math.abs(x); return a >= 1e5 ? roundTo(x, 5000) : a >= 2e4 ? roundTo(x, 1000) : a >= 2000 ? roundTo(x, 500) : a >= 200 ? roundTo(x, 50) : roundTo(x, 10); };

// size, height and weight of a die before it is drawn. need: { L, W: length and width of the working area, cuts:
// outlines to cut, deep: depth of the shapes below the strip, high: above it, F: { cut, strip, total } in kN, draws }
export function guessDie({ L, W, big, deep = 0, high = 0, F, draws = 0 }, mat, t) {
  const H0 = up(10 + 5 * t + 0.7 * Math.sqrt(big), PLATES), H = Math.max(H0, up(deep ? deep + 10 : 0, PLATES)), bed = [L + 290, W + 250], lim = Math.max(clearance(mat, t) / 2, 0.02), sag = Math.cbrt(12 * 800 * F.cut * (W + 40) ** 3 / (48 * 210000 * bed[0] * lim));
  const shut = 174 + 3.6 * (H0 - 25) + (H - 25) + 0.7 * deep + (draws ? 1.3 * deep : 0) + Math.min(60, 0.2 * (F.strip || 0)) + Math.max(0, Math.min(80, sag) - 1.75 * H0);
  return { bed, shut, free: 2 * deep + high + t + (deep || high ? 6 : 8), kg: bed[0] * bed[1] * 0.78 * shut * 7.85e-6 };
}
// price of one die as lines that add up. facts: { kg, nSt, cuts: [length…], bends: [length…], strikes: [length…], draws: [d…], forms: [kind…], cams, prog }
export function dieLines(x, mat, t) {
  const P = PRICES, f = thick(t) * (MATF[mat.group] || 1), sum = L => L.reduce((s, v) => s + v, 0), out = [], add = (name, v, how) => { if (v > 0.5) out.push({ name, v, how }); }, n = L => L.length;
  add('Design', P.design0 + P.designSt * x.nSt, `${cash(P.design0)} + ${x.nSt} station${x.nSt > 1 ? 's' : ''} × ${cash(P.designSt)}`);
  add('Steel, plates and bought parts', P.steel0 + P.kg * x.kg, `about ${roundTo(x.kg, x.kg > 500 ? 50 : 10)} kg × ${cash(P.kg)}, plus ${cash(P.steel0)}`);
  add('Cutting punches and their openings', (P.punch * n(x.cuts) + P.wire * sum(x.cuts)) * f, `${n(x.cuts)} punch${n(x.cuts) === 1 ? '' : 'es'} × ${cash(P.punch)}, ${Math.round(sum(x.cuts))} mm of cut × ${cash(P.wire)}`);
  add('Bending tools', (P.bend * n(x.bends) + P.bendMm * sum(x.bends)) * f, `${n(x.bends)} bend${n(x.bends) === 1 ? '' : 's'} × ${cash(P.bend)}, ${Math.round(sum(x.bends))} mm × ${cash(P.bendMm)}`);
  add('Restrike', 0.5 * (P.bend * n(x.strikes || []) + P.bendMm * sum(x.strikes || [])) * f, `${n(x.strikes || [])} bends hit again, half the price of a bending tool`);
  add('Drawing tools', sum((x.draws || []).map(d => P.draw + P.drawMm * d)) * f, `${n(x.draws || [])} × ${cash(P.draw)} + diameter × ${cash(P.drawMm)}`);
  add('Forming tools', sum((x.forms || []).map(k => FORMING[k] || 2000)) * f, `${n(x.forms || [])} for collars, embosses, louvres, tabs or countersinks`);
  add('Side cams', P.cam * (x.cams || 0), `${x.cams} × ${cash(P.cam)}`);
  add('Assembly', P.station * x.nSt, `${x.nSt} × ${cash(P.station)}`); if (x.prog) add('Sensors for feed and part-out', P.sensors, 'one set');
  const base = sum(out.map(o => o.v)), hard = (mat.group === 'ahss' ? 1.7 : mat.group === 'steel' || mat.group === 'copper' ? 1 : 1.25) + (n(x.draws || []) ? 0.5 : 0);
  add('Try-out', P.tryout * hard * base, `${Math.round(100 * P.tryout * hard)} % of the lines above${hard > 1.2 ? ', more than usual for this metal or for drawing' : ''}`);
  add('Checking gauge and first samples', P.gauge + P.samples, `${cash(P.gauge)} + ${cash(P.samples)}`); add('Spare punches', P.spare * (out.find(o => o.name.startsWith('Cutting'))?.v || 0), '5 % of the punches');
  return { lines: out, total: sum(out.map(o => o.v)) };
}
// weeks from order to first good parts, as [least, most]; its lines say where they come from. All values are the app's own.
export function leadWeeks({ nSt, cams = 0, draws = 0, dies = 1, kg = null }, mat) {
  const L = [{ name: 'Design, steel and bought parts', v: 6, how: 'for any die' }, { name: `${nSt} station${nSt > 1 ? 's' : ''}`, v: 0.75 * nSt, how: `${nSt} × 0.75 weeks of machining and fitting` }], add = (name, v, how) => { if (v) L.push({ name, v, how }); }, hard = mat.group === 'ahss';
  add(`${cams} side cam${cams > 1 ? 's' : ''}`, 1.5 * cams, `${cams} × 1.5 weeks`); add(`${draws} draw${draws > 1 ? 's' : ''}`, 1.5 * draws, `${draws} × 1.5 weeks, because each draw is tried out by itself`); if (dies > 1) add('Several dies', 1, 'they are tried out one after the other');
  if (hard) add('High-strength grade', 4, 'harder inserts and more loops in the try-out'); else if (mat.group === 'stainless' || mat.group === 'titanium') add(mat.group === 'titanium' ? 'Titanium' : 'Stainless', 1, 'coated punches');
  const a = L.reduce((s, l) => s + l.v, 0), k = kg == null ? 1 : Math.min(1, Math.max(0.65, 0.65 + 0.35 * kg / 250)); if (k < 0.97) add(`Small die, about ${Math.round(kg)} kg`, (k - 1) * a, `${Math.round((1 - k) * 100)} % less, because small plates are machined faster`);
  const lo = Math.max(4, Math.round(L.reduce((s, l) => s + l.v, 0))), w = [lo, Math.round(lo * 1.2 + (hard || draws ? 2 : 0.5))]; w.lines = L; w.more = `The longer time adds 20 %${hard || draws ? ' and 2 weeks' : ''} for corrections after the first parts.`; return w;
}
export const weeks = w => (w[0] === w[1] ? `${w[0]} weeks` : `${w[0]} to ${w[1]} weeks`);

// how far the numbers may be off, with the reason for it
export function spread({ tool, feats = 0, mat, sure = true, stage = 'plan' }) {
  const why = ['rates and prices are starting values']; let lo = 0.12, hi = 0.18, tl = 0.18, th = 0.25; if (feats) { hi += 0.05; th += 0.05 * Math.min(3, feats); why.push(`${feats} formed feature${feats > 1 ? 's' : ''}, usually settled in try-out`); }
  if (mat.group === 'ahss') { th += 0.1; hi += 0.05; why.push('a high-strength grade needs more try-out loops'); } if (!sure) { hi += 0.06; why.push('the material is not confirmed'); } if (stage !== 'die' && tool) { tl += 0.04; th += 0.05; why.push('the die is estimated, not drawn'); }
  return { part: [1 - lo, 1 + hi], tool: [1 - tl, 1 + th], why };
}

// ---------- a single-station die for one outline ----------
export function blankDie(outline, holes, mat, t, compound = false) {
  const m = G.minRect(outline), L = Math.max(m.w, m.h), W = Math.min(m.w, m.h), per = G.perimeter(outline), cuts = [per, ...holes.map(h => h.per)], cut = cutKN(mat, t, cuts.reduce((a, b) => a + b, 0)), F = { cut, strip: 0.18 * cut, total: 1.18 * cut }, g = guessDie({ L, W, big: L + W, F }, mat, t), x = { kg: g.kg, nSt: compound ? 2 : holes.length ? 2 : 1, cuts, bends: [], prog: false };
  const d = dieLines(x, mat, t); if (compound) for (const l of d.lines) if (/punches and/.test(l.name)) { d.total += 0.4 * l.v; l.v *= 1.4; l.how += '; hole and outline in one stroke, 40 % more'; } return { ...g, F, ...d, x };
}
// one die that bends a group of bends or forms features on a loose blank
export function formDie(len, size, mat, t, { cams = 0, forms = [], strike = false } = {}) {
  const kN = len.reduce((s, l) => s + Mt.bendForce(mat, t, l, 5 * t, 'wipe') * 1.3, 0) / 1000 + 20 * forms.length, F = { cut: 0, strip: kN * 0.2, total: 1.2 * kN }, g = guessDie({ L: size[0], W: size[1], big: size[0] + size[1], deep: 20, F }, mat, t), x = { kg: g.kg * 0.7, nSt: 1, cuts: [], bends: len, strikes: strike ? len : [], forms, cams, prog: false }; return { ...g, F, ...dieLines(x, mat, t), x };
}
// one draw die with its blank holder
export function drawDie(d, H, kN, mat, t) { const F = { cut: 0, strip: kN * 0.4, total: kN }, g = guessDie({ L: d + 60, W: d + 60, big: 2 * d, deep: H, F, draws: 1 }, mat, t), x = { kg: g.kg * 0.8, nSt: 1, cuts: [], bends: [], draws: [d], prog: false }; return { ...g, F, ...dieLines(x, mat, t), x }; }
