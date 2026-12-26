// What a die costs, how long it takes and how sure that is. The price is built from what the die consists of:
// weight, cutting punches, bending and drawing tools, cams, stations and try-out. All prices are starting values of
// this app in US dollars, set with the help of a review by an AI model in the role of a toolmaker; a shop replaces them
// on the page "Your shop data".
import { G } from './geom2d.js';
import * as Mt from './materials.js';
import { cash } from './money.js';
import { PLATES, up, clearance, cutKN } from './tooling.js';

// Every price with its key, name, starting value and unit: $ once, $/x for every x, % of other lines, or a plain number.
export const PRICE_LIST = [
  { group: 'Every die', items: [['design0', 'Design, once', 1800, '$'], ['designSt', 'Design, every station', 700, '$'], ['station', 'Assembly, every station', 900, '$'], ['steel0', 'Bought parts, once', 1500, '$'], ['kg', 'Plates, every kg', 9, '$'], ['sensors', 'Sensors for the strip', 1200, '$'], ['entry', 'Stock guides and stop for the first strip', 400, '$'], ['tryout', 'Try-out, added on top', 0.12, '%'], ['gauge', 'Checking gauge', 2000, '$'], ['samples', 'First samples', 800, '$']] },
  { group: 'Cutting', items: [['punch', 'Punch with its opening', 450, '$'], ['wire', 'Every mm of cutting edge', 3, '$'], ['pin', 'Spring pin that pushes a slug off', 40, '$'], ['spare', 'Spare punches', 0.05, '%'], ['grind', 'Sharpening the die once', 400, '$'], ['grindEvery', 'Strokes between sharpenings', 60000, '']] },
  { group: 'Bending and forming', items: [['bend', 'Bending tool', 1200, '$'], ['bendMm', 'Every mm of its bend', 12, '$'], ['draw', 'Drawing tool', 3000, '$'], ['drawMm', 'Every mm of its diameter', 35, '$'], ['cam', 'Side cam', 5000, '$'], ['collar', 'Tool for a collar', 2400, '$'], ['emboss', 'Tool for an emboss', 1900, '$'], ['louvre', 'Tool for a louvre', 2200, '$'], ['bridge', 'Tool for a bridge', 2200, '$'], ['lance', 'Tool for a lanced tab', 2100, '$'], ['half', 'Tool for a half shear', 900, '$'], ['sink', 'Tool for a countersink', 1300, '$']] },
  { group: 'Closer tolerances', items: [['shave', 'Shaving a hole to size', 2500, '$'], ['sizing', 'Pressing a bent part to size', 2500, '$'], ['flatten', 'Flattening station', 3000, '$']] },
  { group: 'Work after the press, each part', items: [['drill', 'Drilling or tapping one hole', 0.15, '$'], ['mill', 'Milling one place, and again for every cm³', 0.8, '$'], ['attach', 'Welding on one pin or block', 0.5, '$']] },
];
const ITEMS = PRICE_LIST.flatMap(g => g.items), SHAPES = ['collar', 'emboss', 'louvre', 'bridge', 'lance', 'half', 'sink'];
// the prices that count now; FORMING: a tool for a formed shape, by its kind
export const PRICES = {}, FORMING = {}; let own = {};
export function setPrices(x = {}) { own = x; for (const [k, , v] of ITEMS) (SHAPES.includes(k) ? FORMING : PRICES)[k] = own[k] ?? v; }
setPrices();
// how much of the usual price of a die rests on the shop's own numbers, 0 to 1
const MAIN = ['design0', 'designSt', 'station', 'steel0', 'kg', 'punch', 'wire', 'bend', 'bendMm', 'tryout'];
export const ownShare = () => MAIN.filter(k => own[k] != null).length / MAIN.length;
export const priceItems = ITEMS;
// dollars a part for places that are milled or added after the press
export const afterCost = (L = []) => L.reduce((s, x) => s + (x.how === 'mill' ? PRICES.mill * (1 + x.v) : PRICES.attach), 0);
export const MATF = { steel: 1, ahss: 1.25, stainless: 1.15, aluminium: 1, copper: 1, titanium: 1.4 };
export const SCRAP = { steel: 0.12, ahss: 0.12, stainless: 0.35, aluminium: 0.35, copper: 0.6, titanium: 0.2 }; // share of the metal price a scrap dealer pays back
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
// price of one tool with its opening. kind: 'cut', 'bend', 'strike' or 'draw' with its length or diameter v, or the kind of a formed shape
export const toolPrice = (kind, v, mat, t) => { const P = PRICES; return thick(t) * (MATF[mat.group] || 1) * (kind === 'cut' ? P.punch + P.wire * v : kind === 'bend' ? P.bend + P.bendMm * v : kind === 'strike' ? 0.5 * (P.bend + P.bendMm * v) : kind === 'draw' ? P.draw + P.drawMm * v : FORMING[kind] ?? 2000); };
// share of its price that is added for trying a die out: harder metals and draws need more loops
export const tryShare = (mat, draws = 0) => PRICES.tryout * ((mat.group === 'ahss' ? 1.7 : mat.group === 'steel' || mat.group === 'copper' ? 1 : 1.25) + (draws ? 0.5 : 0));
// price of one die as lines that add up. facts: { kg, nSt, cuts: [length…], bends: [length…], strikes: [length…], draws: [d…], forms: [kind…], cams, pins, prog }
export function dieLines(x, mat, t) {
  const P = PRICES, sum = L => L.reduce((s, v) => s + v, 0), tools = (kind, L) => sum((L || []).map(v => toolPrice(kind, v, mat, t))), out = [], add = (name, v, how) => { if (v > 0.5) out.push({ name, v, how }); }, n = L => L.length;
  add('Design', P.design0 + P.designSt * x.nSt, `${cash(P.design0)} + ${x.nSt} station${x.nSt > 1 ? 's' : ''} × ${cash(P.designSt)}`);
  add('Steel, plates and bought parts', P.steel0 + P.kg * x.kg, `about ${roundTo(x.kg, x.kg > 500 ? 50 : 10)} kg × ${cash(P.kg)}, plus ${cash(P.steel0)}`);
  add('Cutting punches and their openings', tools('cut', x.cuts), `${n(x.cuts)} punch${n(x.cuts) === 1 ? '' : 'es'} × ${cash(P.punch)}, ${Math.round(sum(x.cuts))} mm of cut × ${cash(P.wire)}`);
  add('Spring pins that push slugs off', P.pin * (x.pins || 0), `${x.pins} × ${cash(P.pin)}`);
  add('Bending tools', tools('bend', x.bends), `${n(x.bends)} bend${n(x.bends) === 1 ? '' : 's'} × ${cash(P.bend)}, ${Math.round(sum(x.bends))} mm × ${cash(P.bendMm)}`);
  add('Restrike', tools('strike', x.strikes), `${n(x.strikes || [])} bends hit again, half the price of a bending tool`);
  add('Drawing tools', tools('draw', x.draws), `${n(x.draws || [])} × ${cash(P.draw)} + diameter × ${cash(P.drawMm)}`);
  add('Forming tools', sum((x.forms || []).map(k => toolPrice(k, 0, mat, t))), `${n(x.forms || [])} for collars, embosses, louvres, tabs, half shears or countersinks`);
  add('Side cams', P.cam * (x.cams || 0), `${x.cams} × ${cash(P.cam)}`);
  add('Assembly', P.station * x.nSt, `${x.nSt} × ${cash(P.station)}`); if (x.prog) { add('Stock guides and stop for the first strip', P.entry, 'one set'); add('Sensors for feed, part-out and stripper', P.sensors, 'one set'); }
  const base = sum(out.map(o => o.v)), share = tryShare(mat, n(x.draws || []));
  add('Try-out', share * base, `${Math.round(100 * share)} % of the lines above${share > 1.2 * P.tryout ? ', more than usual for this metal or for drawing' : ''}`);
  add('Checking gauge and first samples', P.gauge + P.samples, `${cash(P.gauge)} + ${cash(P.samples)}`); add('Spare punches', P.spare * (out.find(o => o.name.startsWith('Cutting'))?.v || 0), `${Math.round(100 * P.spare)} % of the punches`);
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
// rates: the shop gave its own hourly rates
export function spread({ tool, feats = 0, mat, sure = true, stage = 'plan', rates = false }) {
  const k = ownShare(), why = [k > 0.95 ? (rates ? 'times and weights are calculated, not measured' : 'hourly rates are starting values') : k ? `${rates ? '' : 'hourly rates and '}some tool prices are starting values` : rates ? 'tool prices are starting values' : 'rates and prices are starting values'];
  let lo = 0.12 - 0.03 * rates, hi = 0.18 - 0.04 * rates, tl = 0.18 - 0.06 * k, th = 0.25 - 0.08 * k; if (feats) { hi += 0.05; th += 0.05 * Math.min(3, feats); why.push(`${feats} formed feature${feats > 1 ? 's' : ''}, usually settled in try-out`); }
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
