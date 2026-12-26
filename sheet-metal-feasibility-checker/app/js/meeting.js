// What a meeting between design and tooling usually has to settle: open questions, and what each side should bring. All
// answers are optional; whatever stays open is listed on the first page. Tolerances are judged in tolerance.js.
import { cash } from './money.js';
import { fmtN as f } from './tooling.js';

// the question sheet. opts: quick answers; none of them is a default, so an open question stays visible
export const QUESTIONS = [
  { id: 'material', q: 'Is the material decided?', why: 'Radius, springback and price follow the grade. A drawing that says only “steel” costs one round of e-mails.', opts: ['Yes', 'Can still change'] },
  { id: 'volume', q: 'Is the yearly volume agreed?', why: 'It decides between laser and die, and how many years pay for the tool.', opts: ['Yes', 'Only a guess'] },
  { id: 'start', q: 'When are the first parts needed?', why: 'A die takes months. Laser-cut parts can cover the start.', opts: ['Within 4 weeks', 'In 3 months', 'Later'] },
  { id: 'mate', q: 'Which openings have to fit another part?', why: 'Those must not move or change size. Lock them in the list of openings.', opts: ['Locked in the app', 'None'] },
  { id: 'tol', q: 'What is the tightest tolerance, and between which features?', why: 'A tolerance across a bend decides whether holes are pierced before or after bending.', opts: ['Entered below', 'General tolerance'] },
  { id: 'burr', q: 'Which side may have the burr?', why: 'Every cut edge has one, up to a tenth of the thickness. It decides which side of the sheet is up in the die.', opts: ['Either side', 'Inside of the bends', 'Outside of the bends'] },
  { id: 'face', q: 'Which faces will be seen?', why: 'Punches, lifters and bending tools leave marks on one side.', opts: ['None', 'Outside', 'Both sides'] },
  { id: 'finish', q: 'Coated or painted?', why: 'A coating makes holes smaller by twice its thickness, and cut edges of galvanised sheet are bare.', opts: ['No', 'After forming', 'Pre-coated sheet'] },
];
// read: how many tolerances the file brought along; then nobody has to be asked for the tightest one
export const openQuestions = (answers = {}, issues = [], read = 0) => [...issues.filter(i => i.ask && !answers[i.ask]).map(i => ({ id: i.ask, q: i.ask, why: i.because, issue: i.id })), ...QUESTIONS.filter(q => !answers[q.id] && !(q.id === 'tol' && read)).map(q => ({ id: q.id, q: q.q, why: q.why, opts: q.opts }))];

// ---------- the list for the meeting ----------
export function agenda(res, answers = {}) {
  const A = res.answer, issues = res.issues || [], out = []; const add = (who, text, why) => out.push({ who, text, why });
  for (const i of issues.filter(i => i.sev === 'critical' || i.sev === 'major' || i.sev === 'ask')) add(i.sev === 'ask' ? 'Ask tooling' : 'Decide', i.title, i.say || (i.cad && i.cad.need != null ? `${i.cad.what}: now ${f(i.cad.now ?? 0, 2)}, needs ${i.cad.most ? 'at most' : i.cad.exact ? 'exactly' : 'at least'} ${f(i.cad.need, 2)} mm.` : i.because));
  for (const q of openQuestions(answers, issues, res.tol && res.tol.read)) add('Answer', q.q, q.why); if (A && A.adds) for (const a of A.adds) add('Know', a.text, a.why); return out;
}
// the points of the meeting, with what the user marked and wrote beside the findings
export function points(a) {
  const r = a.res, K = a.kept, out = []; for (const x of agenda(r, a.set.q)) { if (x.who === 'Answer') continue; const i = r.issues.find(q => q.title === x.text), k = i && K[i.id]; if (k && k.state === 'keep') continue; out.push({ ...x, note: k && k.note }); }
  for (const i of r.issues) { const k = K[i.id]; if (!k) continue; if (k.state === 'keep') out.push({ who: 'Left as drawn', text: i.title, why: k.note ? `Reason: ${k.note}` : 'No reason given yet.' }); else if (k.state === 'discuss' && !out.some(q => q.text === i.title)) out.push({ who: 'Discuss', text: i.title, why: i.because, note: k.note }); }
  // an idea that needs a word from both sides
  for (const x of a.alts || []) if ((x.act && x.act.change) || x.kind) out.push({ who: 'Discuss', text: x.label, why: `About ${cash(x.save)} a part cheaper. ${x.why}` });
  // a new version of the part: what it costs depends on how far the die of the old one is
  const C = a.cmp, d = C && C.die, o = r.rec && r.rec.chosen && r.rec.chosen.o; if (d && d.cost[2].v >= 1 && o && o.tool >= 1) out.push({ who: 'Ask tooling', text: `How far is the die for ${C.old}?`, why: `${o.id === 'prog' ? d.say : `For a progressive die: ${d.say.charAt(0).toLowerCase()}${d.say.slice(1)}`}${d.every || !d.fits ? '' : ` ${d.stations.length === d.strip[2].now ? 'Every station' : `${d.stations.length} of ${d.strip[2].now} stations`} would be opened.`}` });
  const rank = { Decide: 0, 'Ask tooling': 1, Discuss: 2, 'Left as drawn': 3, Know: 4 }; return out.sort((x, y) => rank[x.who] - rank[y.who]);
}
