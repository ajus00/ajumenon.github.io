// What a meeting between design and tooling usually has to settle: open questions, tolerances, and what each side
// should bring. All answers are optional; whatever stays open is listed on the first page.
import * as Mt from './materials.js';
import { PRICES } from './cost.js';
import { roughly, cash } from './money.js';
import { fmtN as f } from './tooling.js';
import { isHem } from './sheet.js';

// the question sheet. opts: quick answers; none of them is a default, so an open question stays visible
export const QUESTIONS = [
  { id: 'material', q: 'Is the material decided?', why: 'Radius, springback and price follow the grade. A drawing that says only “steel” costs one round of e-mails.', opts: ['Yes', 'Can still change'] },
  { id: 'volume', q: 'Is the yearly volume agreed?', why: 'It decides between laser and die, and how many years pay for the tool.', opts: ['Yes', 'Only a guess'] },
  { id: 'start', q: 'When are the first parts needed?', why: 'A die takes months. Laser-cut parts can cover the start.', opts: ['Within 4 weeks', 'In 3 months', 'Later'] },
  { id: 'mate', q: 'Which openings have to fit another part?', why: 'Those must not move or change size. Lock them in the list of openings.', opts: ['Locked in the app', 'None'] },
  { id: 'tol', q: 'What is the tightest tolerance, and between which features?', why: 'A tolerance across a bend decides whether holes are pierced before or after bending.', opts: ['Checked below', 'General tolerance'] },
  { id: 'burr', q: 'Which side may have the burr?', why: 'Every cut edge has one, up to a tenth of the thickness. It decides which side of the sheet is up in the die.', opts: ['Either side', 'Inside of the bends', 'Outside of the bends'] },
  { id: 'face', q: 'Which faces will be seen?', why: 'Punches, lifters and bending tools leave marks on one side.', opts: ['None', 'Outside', 'Both sides'] },
  { id: 'finish', q: 'Coated or painted?', why: 'A coating makes holes smaller by twice its thickness, and cut edges of galvanised sheet are bare.', opts: ['No', 'After forming', 'Pre-coated sheet'] },
];
export const openQuestions = (answers = {}, issues = []) => [...issues.filter(i => i.ask && !answers[i.ask]).map(i => ({ id: i.ask, q: i.ask, why: i.because, issue: i.id })), ...QUESTIONS.filter(q => !answers[q.id]).map(q => ({ id: q.id, q: q.q, why: q.why, opts: q.opts }))];

// ---------- tolerances ----------
// what series production holds, in mm or degrees, plus or minus. Starting values of this app from the sources in
// docs/references.md; a shop measures its own.
export const PAIRS = [
  { id: 'hole', name: 'Hole diameter', unit: 'mm' }, { id: 'hole-hole', name: 'Two holes on one flat face', unit: 'mm' }, { id: 'hole-bend', name: 'Hole to the outside of a bend', unit: 'mm' }, { id: 'hole-hole-1', name: 'Two holes with one bend between them', unit: 'mm' }, { id: 'hole-hole-2', name: 'Two holes with two bends between them', unit: 'mm' }, { id: 'edge-bend', name: 'Edge of a flange to the bend', unit: 'mm' }, { id: 'angle', name: 'Angle of a bend', unit: '°' }, { id: 'flat', name: 'Flatness over 100 mm', unit: 'mm' },
];
const HOLD = { // [die, brake, laser cut then brake is the same as brake]
  hole: [0.05, 0.1], 'hole-hole': [0.05, 0.1], 'hole-bend': [0.15, 0.3], 'hole-hole-1': [0.2, 0.4], 'hole-hole-2': [0.3, 0.6], 'edge-bend': [0.2, 0.3], angle: [1, 1], flat: [0.2, 0.3],
};
const CAN = { hole: { d: 0.02, how: 'a shaving or fine blanking station', cost: 2500 }, 'hole-hole': { d: 0.03, how: 'piercing both holes with one punch holder', cost: 0 }, 'hole-bend': { d: 0.1, how: 'piercing after the bend', cost: PRICES.cam }, 'hole-hole-1': { d: 0.1, how: 'piercing after the bend with a side cam', cost: PRICES.cam }, 'hole-hole-2': { d: 0.1, how: 'piercing both holes after bending with two side cams', cost: 2 * PRICES.cam }, 'edge-bend': { d: 0.1, how: 'trimming the flange after the bend', cost: PRICES.cam }, angle: { d: 0.5, how: 'a restrike station', cost: 2500 }, flat: { d: 0.1, how: 'a flattening station', cost: 3000 } };
export const plusMinus = (x, unit) => `±${f(x, 2)}${unit === '°' ? '' : ' '}${unit}`;
// spring: the springback of the bend that varies most; bends: the length of every bend, for the price of hitting them again
export function checkTolerance({ kind, tol }, { mat, t, route, spring = null, bends = [] }) {
  const die = route === 'die', P = PAIRS.find(p => p.id === kind), c = CAN[kind], angle = kind === 'angle' && spring, twice = angle && die && spring.strike, best = angle ? spring.held : c.d, pm = x => plusMinus(x, P.unit);
  let hold = HOLD[kind][die ? 0 : 1]; if (angle) hold = twice ? spring.held : Math.max(1, spring.free); if (t > 3 && kind !== 'angle' && kind !== 'flat') hold *= 1 + 0.05 * (t - 3) * 2; if (mat.group === 'ahss' && kind !== 'hole' && kind !== 'hole-hole' && kind !== 'angle') hold *= 1.5; hold = Math.ceil(hold * 20 - 1e-6) / 20;
  const ok = tol >= hold - 1e-9, can = !ok && die && !twice && tol >= best - 1e-9, cost = angle && bends.length ? PRICES.designSt + PRICES.station + 0.5 * bends.reduce((s, l) => s + PRICES.bend + PRICES.bendMm * l, 0) : c.cost;
  return { ok, can, hold, unit: P.unit, name: P.name, how: c.how, cost, title: ok ? `Yes. ${die ? 'The die' : 'Cutting and bending'} holds about ${pm(hold)}${twice && tol < spring.free ? ', because the strip hits the bends a second time' : ''}.` : can ? `Not as planned: about ${pm(hold)}. ${pm(tol)} needs ${c.how}${cost ? `, about ${roughly(cost)} more` : ''}.` : !die ? `No. About ${pm(hold)} is realistic without a die.` : twice ? `No. About ${pm(hold)} is realistic, although the strip hits the bends a second time already.` : `No. About ${pm(hold)} is realistic${best < hold - 1e-9 ? `, ${pm(best)} with ${c.how}` : ''}.`,
    why: { hole: 'One punch makes every hole, so the size repeats well. It drifts as the punch wears.', 'hole-hole': 'Holes pierced in one station keep the distance of the punches.', 'hole-bend': 'The sheet varies in thickness and slides a little while it bends.', 'hole-hole-1': 'Every bend adds its own error: thickness, radius and angle.', 'hole-hole-2': 'The errors of both bends add up.', 'edge-bend': 'The edge moves with the flat length of the bend.', angle: spring && spring.strike ? 'Springback of this grade varies from coil to coil.' : 'Springback varies a little from coil to coil.', flat: 'Cutting and forming release stresses in the sheet.' }[kind] };
}

// The answer to a tolerance for the part as it is now. Only what the user entered is kept, because another grade, another
// thickness or another way of making the part can change the answer. The angle is judged at the bend that varies most.
export function judge(res, { kind, tol }) {
  const own = res.ctx.own && res.ctx.own[res.mat.id], B = res.ok ? res.design.bends.filter(b => !isHem(b.angle)) : [], S = B.map(b => Mt.springBand(res.mat, res.t, b.R, b.angle, own));
  return { kind, tol, ...checkTolerance({ kind, tol }, { mat: res.mat, t: res.t, route: res.route || 'die', spring: S.sort((a, b) => b.free - a.free)[0] || null, bends: B.map(b => b.length) }) };
}
export const tolerances = a => (a.res && a.res.mat ? (a.set.tol || []).map(x => judge(a.res, x)) : []);

// ---------- the list for the meeting ----------
export function agenda(res, answers = {}) {
  const A = res.answer, issues = res.issues || [], out = []; const add = (who, text, why) => out.push({ who, text, why });
  for (const i of issues.filter(i => i.sev === 'critical' || i.sev === 'major' || i.sev === 'ask')) add(i.sev === 'ask' ? 'Ask tooling' : 'Decide', i.title, i.cad && i.cad.need != null ? `${i.cad.what}: now ${f(i.cad.now ?? 0, 2)}, needs ${i.cad.most ? 'at most' : i.cad.exact ? 'exactly' : 'at least'} ${f(i.cad.need, 2)} mm.` : i.because);
  for (const q of openQuestions(answers, issues)) add('Answer', q.q, q.why); if (A && A.adds) for (const a of A.adds) add('Know', a.text, a.why); return out;
}
// the points of the meeting, with what the user marked and wrote beside the findings
export function points(a) {
  const r = a.res, K = a.kept, out = []; for (const x of agenda(r, a.set.q)) { if (x.who === 'Answer') continue; const i = r.issues.find(q => q.title === x.text), k = i && K[i.id]; if (k && k.state === 'keep') continue; out.push({ ...x, note: k && k.note }); }
  for (const i of r.issues) { const k = K[i.id]; if (!k) continue; if (k.state === 'keep') out.push({ who: 'Left as drawn', text: i.title, why: k.note ? `Reason: ${k.note}` : 'No reason given yet.' }); else if (k.state === 'discuss' && !out.some(q => q.text === i.title)) out.push({ who: 'Discuss', text: i.title, why: i.because, note: k.note }); }
  // an idea that needs a word from both sides
  for (const x of a.alts || []) if ((x.act && x.act.change) || x.kind) out.push({ who: 'Discuss', text: x.label, why: `About ${cash(x.save)} a part cheaper. ${x.why}` });
  for (const t of tolerances(a)) if (!t.ok) out.push({ who: 'Decide', text: `${t.name}: ${plusMinus(t.tol, t.unit)}`, why: t.title }); const rank = { Decide: 0, 'Ask tooling': 1, Discuss: 2, 'Left as drawn': 3, Know: 4 }; return out.sort((x, y) => rank[x.who] - rank[y.who]);
}
