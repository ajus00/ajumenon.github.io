// Presses: which one takes the die? Force alone does not decide it. The die has to fit on the table and under the ram,
// the stroke has to leave time for feeding, and a draw needs its force high above the bottom of the stroke.
import { say, fmtN as f } from './tooling.js';
import { lim, most } from './limits.js';

// AIDA NC1 gap frame presses (maker's table): t rated tonnes, L × W table, H die height, S stroke, spm strokes a minute,
// d height above the bottom where the full force starts. Two versions of every size: short and long stroke.
const nc1 = [[35, 730, 310, 380, 200, 250, 70, 120, 90, 150, 55, 115, 2.6], [45, 810, 360, 440, 250, 270, 80, 120, 65, 130, 50, 105, 3.2], [60, 870, 400, 520, 270, 300, 90, 140, 60, 120, 45, 95, 4], [80, 950, 460, 600, 300, 320, 100, 160, 55, 110, 40, 85, 5], [110, 1070, 520, 680, 320, 350, 110, 180, 50, 100, 35, 70, 5], [150, 1170, 600, 760, 350, 400, 130, 200, 40, 85, 30, 60, 6], [200, 1390, 680, 840, 410, 450, 160, 250, 35, 70, 25, 50, 6]];
const own = (name, t, L, W, H, S, a, b, d, x = {}) => ({ id: name, name, t, L, W, H, S, spm: [a, b], d, src: 'own', ...x });
export const PRESSES = [
  own('30 t high-speed', 30, 700, 420, 230, 30, 100, 500, 1.6, { fast: true }), own('60 t high-speed', 60, 1000, 600, 280, 40, 80, 350, 2, { fast: true }),
  ...nc1.flatMap(([t, L, W1, W2, H1, H2, S1, S2, a1, b1, a2, b2, d]) => [{ id: `${t}s`, name: `${t} t, short stroke`, t, L, W: W1, H: H1, S: S1, spm: [a1, b1], d, src: 'aida' }, { id: `${t}l`, name: `${t} t, long stroke`, t, L, W: W2, H: H2, S: S2, spm: [a2, b2], d, src: 'aida' }]),
  { id: '250l', name: '250 t, long stroke', t: 250, L: 1750, W: 900, H: 540, S: 300, spm: [20, 40], d: 6.5, src: 'aida' },
  own('315 t, two-point', 315, 2200, 1000, 600, 300, 20, 40, 7), own('400 t, two-point', 400, 2500, 1100, 650, 300, 20, 35, 7), own('500 t, two-point', 500, 2700, 1200, 700, 350, 15, 30, 7), own('630 t, two-point', 630, 3000, 1300, 750, 400, 15, 25, 10), own('800 t, two-point', 800, 3400, 1400, 800, 400, 12, 20, 10), own('1000 t, two-point', 1000, 3800, 1500, 900, 500, 10, 18, 13),
];
// what an hour on it costs when no own rate is given: from about $60 for a small press to $280 at 500 t
export const pressRate = (p, scale = 1) => (p.rate != null && p.rate !== '' ? +p.rate : Math.round((60 + 0.47 * Math.max(0, p.t - 35)) * (p.fast ? 1.25 : 1) * scale));
// crank angle at which the ram stands h above the bottom
const crank = (h, S) => Math.acos(Math.max(-1, Math.min(1, 1 - 2 * h / S)));
// share of a turn that is left for feeding, in degrees, when the strip is free above the height h
export const feedWindow = (h, S) => (h >= S ? 0 : 360 - 2 * crank(h, S) * 180 / Math.PI);
// the stroke that leaves this much of a turn
export const strokeFor = (h, win) => 2 * h / (1 - Math.cos((360 - win) / 2 * Math.PI / 180));
export const forceAt = (p, h) => p.t * 9.81 * (h <= p.d ? 1 : Math.sin(crank(p.d, p.S)) / Math.max(1e-6, Math.sin(Math.min(Math.PI / 2, crank(h, p.S)))));
export const FEED = 180, LEAST = 150; const FAST = { lift: 12, t: 1.5, spm: 400, at: 5 }, load = () => most('load') / 100; // half a turn for feeding is comfortable, 150° is the least; load: the share of its force a press may use
// a high-speed press may throw the strip up 5 mm at 400 strokes a minute; the same acceleration at a higher lift means
// fewer strokes, with the square root of the lift
const spmOf = (p, need) => Math.max(5, Math.min(0.85 * p.spm[1], (p.fast ? 24000 : 9000) / (need.p + 50) * (need.form ? 0.8 : 1), p.fast ? FAST.spm * Math.sqrt(FAST.at / Math.max(FAST.at, need.lift || 0)) : Infinity));

// need: { kN, L, W, H (shut height), free (height above which the strip can feed), at: [{ h, kN }] (draws), kJ, p }
export function fitPress(p, need) {
  const win = feedWindow(need.free, p.S), T = [], add = (id, name, v, lim, unit, ok, how, why, st = ok ? 'good' : 'bad') => T.push({ id, name, v, lim, unit, ok, st, how, why, needs: id === 'feed' ? lim : v, has: id === 'feed' ? v : lim });
  add('force', 'Force', need.kN, p.t * 9.81 * load(), 'kN', need.kN <= p.t * 9.81 * load(), `at most ${most('load')} % of ${p.t} t${lim('load').own ? ', the limit of your shop' : ''}`, 'The reserve covers dull punches and thicker sheet.');
  add('length', 'Table, along the strip', need.L, p.L, 'mm', need.L <= p.L, `die ${f(need.L, 0)} mm, table ${p.L} mm`, 'The die has to be clamped on the table.');
  add('width', 'Table, front to back', need.W, p.W, 'mm', need.W <= p.W, `die ${f(need.W, 0)} mm, table ${p.W} mm`, 'The die has to be clamped on the table.');
  add('height', 'Height of the closed die', need.H, p.H, 'mm', need.H <= p.H, `die ${f(need.H, 0)} mm, press ${p.H} mm`, 'A lower die gets a plate underneath, a higher one does not fit.');
  add('feed', 'Time to feed', win, LEAST, '°', win >= LEAST, `the strip is free ${f(need.free, 0)} mm above the bottom; stroke ${p.S} mm${win >= LEAST && win < FEED ? `; ${FEED}° is comfortable` : ''}`, `Half a turn is comfortable. Below ${LEAST}° the strip is still moving when the pilots come down.`, win < LEAST ? 'bad' : win < FEED - 1e-6 ? 'warn' : 'good');
  for (const q of need.at || []) { const have = forceAt(p, q.h) * load(); if (q.kN) add('draw', `Force ${f(q.h, 0)} mm above the bottom`, q.kN, have, 'kN', q.kN <= have, `F · sin(α rated) / sin(α), ${most('load')} % of it`, 'A crank press only has its full force just above the bottom, but a draw needs it earlier.'); }
  if (p.fast) { add('lift', 'Strip lift at this speed', need.lift || 0, FAST.lift, 'mm', (need.lift || 0) <= FAST.lift, `lift ${f(need.lift || 0)} mm`, 'At several hundred strokes a minute a strip that jumps higher starts to bounce.'); add('thick', 'Sheet at this speed', need.t || 0, FAST.t, 'mm', (need.t || 0) <= FAST.t, `${f(need.t || 0, 2)} mm sheet`, 'Thicker sheet makes the press ring and wears it out.'); }
  if (need.kJ) { const E = p.t * 9.81 * p.d / 1000; add('work', 'Work in one stroke', need.kJ, E, 'kJ', need.kJ <= E, `rated force × ${p.d} mm`, 'The flywheel gives this much energy per stroke. With less, the press stalls.'); }
  const spm = spmOf(p, need); return { press: p, tests: T, ok: T.every(x => x.ok), fails: T.filter(x => !x.ok), win, spm, late: spm < p.spm[0] };
}
// what a press lacks, as part of a sentence
const LACK = {
  force: x => `the die needs ${f(x.needs, 0)} kN and may use ${f(x.has, 0)} kN of it`, length: x => `the die is ${f(x.needs, 0)} mm long and its table ${f(x.has, 0)} mm`, width: x => `the die is ${f(x.needs, 0)} mm deep and its table ${f(x.has, 0)} mm`, height: x => `the closed die is ${f(x.needs, 0)} mm high and it takes ${f(x.has, 0)} mm`,
  feed: x => (x.has > 0 ? `it leaves only ${f(x.has, 0)}° of a turn to feed the strip, and ${LEAST}° is the least` : 'its stroke is too short to feed the strip'), draw: x => `the draw needs ${f(x.needs, 0)} kN where it still has ${f(x.has, 0)} kN`,
  lift: x => `the strip is lifted ${f(x.needs)} mm and its speed allows ${f(x.has)} mm`, thick: x => `the sheet is ${f(x.needs, 2)} mm and its speed allows ${f(x.has)} mm`, work: x => `one stroke needs ${f(x.needs, 1)} kJ and it gives ${f(x.has, 1)} kJ`,
};
export const lacks = fails => { const L = fails.map(x => LACK[x.id](x)); return L.length > 1 ? `${L.slice(0, -1).join(', ')}, and ${L[L.length - 1]}` : L[0] || ''; };
// the same tests without words, for ranking hundreds of layouts
const passes = (p, q) => (!p.fast || ((q.lift || 0) <= FAST.lift && (q.t || 0) <= FAST.t)) && q.kN <= p.t * 9.81 * load() && q.L <= p.L && q.W <= p.W && q.H <= p.H && feedWindow(q.free, p.S) >= LEAST && (q.at || []).every(z => z.kN <= forceAt(p, z.h) * load()) && (!q.kJ || q.kJ <= p.t * 9.81 * p.d / 1000);
export function quickPress(need, list = null, scale = 1) {
  let best = null, strong = null; for (const p of list && list.length ? list : PRESSES) { const rate = pressRate(p, scale), spm = spmOf(p, need), q = { press: p, rate, spm }; if (need.kN <= p.t * 9.81 * load() && (!strong || p.t < strong.press.t)) strong = q; if (passes(p, need) && (!best || rate / spm < best.rate / best.spm)) best = q; } return { ok: !!best, ...(best || strong || { press: null, rate: 280 * scale, spm: 10 }) };
}
// the cheapest press that passes every test, and why the smaller ones do not
export function choosePress(need, list = null, scale = 1) { // rate: dollars an hour
  const L = (list && list.length ? list : PRESSES).map(p => ({ ...fitPress(p, need), rate: pressRate(p, scale) })), ok = L.filter(x => x.ok).sort((a, b) => a.rate / a.spm - b.rate / b.spm || a.press.t - b.press.t), best = ok[0] || null;
  return { best, list: L, ok, rejected: L.filter(x => !x.ok).sort((a, b) => a.press.t - b.press.t), force: L.filter(x => x.tests[0].ok).sort((a, b) => a.press.t - b.press.t)[0] || null };
}
export const pressSay = (q, need) => say('press', 'Press', q.press.t, 't', 'the cheapest press per part that passes every test', q.tests.map(x => `${x.name.toLowerCase()}: needs ${f(x.needs, 0)}, has ${f(x.has, 0)} ${x.unit}`).join('; '), 'Force alone is not enough: the die has to fit, and the strip needs time to feed.', [q.press.src === 'aida' ? 'aida' : 'own']);
