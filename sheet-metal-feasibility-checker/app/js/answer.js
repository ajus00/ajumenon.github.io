// The answer in one line, what it depends on, what passed, what is open and what nobody has checked.
import { openQuestions } from './meeting.js';
import { fmtN as f } from './tooling.js';
import { roughly } from './money.js';

const list = L => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`);
const lc = s => (/^[A-Z][a-z ]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);
// a change the app can make, or a dimension it can name
const solvable = i => (i.fixes || []).some(x => !x.opt) || (i.fixes || []).length > 0;

const SHORT = { restrike: 'a restrike', angle: '', late: 'piercing after the bend', hem: 'a folded hem', offset: 'an offset hit', collar: 'a collar', form: 'a forming hit', cam: 'a side cam' };
// what the chosen process does on top of plain cutting and bending
function addsOf(res) {
  const die = res.route === 'die', out = [], by = c => res.issues.filter(i => i.add === c), n = L => L.reduce((s, i) => s + (i.count || 1), 0), add = (id, text, why, issue) => out.push({ id, text, short: SHORT[id] ?? text, why, issue: issue && issue.id });
  if (by('draws').length) add('draws', by('draws')[0].title.replace('This cup needs ', '').replace(/^(\d+) draws$/, '$1 draws instead of one'), by('draws')[0].because, by('draws')[0]), out[0].short = out[0].text.replace(' instead of one', '');
  const s = by('restrike')[0]; if (s && die) add('restrike', s.spring ? `A restrike station that holds the angle within ±${f(s.spring.held)}°` : 'A hit that presses the radii to size', s.because, s); if (s && !die && s.spring) add('angle', `Angles set on the first parts, about ±${f(s.spring.free)}°`, s.because, s);
  const L = by('late'); for (const h of ['station', 'cam', 'second']) { const q = L.filter(i => i.how === h); if (q.length) add('late', h === 'station' ? `${n(q)} opening${n(q) > 1 ? 's' : ''} pierced one station after the bend` : h === 'cam' ? `${n(q)} opening${n(q) > 1 ? 's' : ''} made after bending, by a side cam or a drill` : `${n(q)} opening${n(q) > 1 ? 's' : ''} drilled after bending`, 'Too close to a bend for the flat sheet.', q[0]); }
  if (by('hem').length) add('hem', `${n(by('hem')) > 1 ? `${n(by('hem'))} hems` : 'A hem'}, folded in three hits`, by('hem')[0].because, by('hem')[0]); if (by('offset').length) add('offset', 'An offset, formed in one hit', by('offset')[0].because, by('offset')[0]);
  if (by('collar').length) add('collar', `${n(by('collar')) > 1 ? `${n(by('collar'))} collars` : 'A collar'}, pierced and then pulled up`, by('collar')[0].because, by('collar')[0]); const F = by('form'); if (F.length) add('form', die ? `A forming hit for ${list(F.map(i => lc(i.title.split(/ is | are /)[0])))}` : `A small form tool for ${list(F.map(i => lc(i.title.split(/ is | are /)[0])))}`, F[0].because, F[0]);
  if (by('cam').length) add('cam', 'A side cam for the hole in the wall', by('cam')[0].because, by('cam')[0]); return out;
}
// the way of making that has a price. A part that cannot be made as drawn has none
export const priced = r => (r && !r.stop && r.rec && r.rec.chosen && r.answer.key !== 'no' ? r.rec.chosen.o : null);
export const NO_PRICE = 'No price, because the part cannot be made as it is drawn.';
// which way of making it, in one sentence
export function wayOf(res, o) {
  const r = res.rec; if (!r || !r.best) return ''; if (r.best.o !== o) return `Shown for ${o.say}. Best at this volume: ${r.best.o.say}.`;
  if (r.tie) return `Best at this volume: ${o.say}. ${Math.max(1, Math.round(r.tie.more * 100))} % more a part than ${r.tie.over.o.say}, but about ${roughly(r.tie.less)} less for tools.`;
  return `Cheapest at this volume: ${o.say}.`;
}
// the same with the extra steps, short enough for two lines
const withAdds = (res, o, all) => { const w = wayOf(res, o), L = all.filter(x => x.short); if (!L.length) return w; const s = list([...L.slice(0, L.length > 3 ? 2 : 3).map(x => x.short), ...(L.length > 3 ? [`${L.length - 2} more steps`] : [])]); return res.rec.best.o === o && !res.rec.tie ? `${w.slice(0, -1)}, with ${s}.` : `${w} With ${s}.`; };
// the closest call of every rule that was kept
const passedOf = issues => (issues.tests || []).filter(q => !q.bad && q.n).map(q => ({ code: q.code, name: q.name, n: q.n, text: q.text || (q.need && isFinite(q.reserve) && q.code !== 'relief-missing' && q.code !== 'lance' ? `closest ${f(q.v, 2)} mm, ${q.atMost ? 'at most' : 'at least'} ${f(q.need, 2)} mm` : `${q.n} checked`), reserve: q.reserve, tight: isFinite(q.reserve) && q.reserve < 1.1 })).sort((a, b) => a.reserve - b.reserve);

export function answerOf(res) {
  const issues = res.issues, set = res.set || {}, of = s => issues.filter(i => i.sev === s), crit = of('critical'), ask = of('ask'), major = of('major'), minor = of('minor'), dead = crit.filter(i => i.stop || !solvable(i)), unit = issues.find(i => i.code === 'unit'), o = res.rec && res.rec.chosen ? res.rec.chosen.o : null, plan = res.plan;
  const A = { key: 'yes', title: '', line: '', must: [...crit, ...major], small: minor, ask, adds: res.route ? addsOf(res) : [], passed: passedOf(issues), open: openQuestions(set.q, issues) };
  if (unit) Object.assign(A, { key: 'ask', title: 'First: millimetres or inches?', line: unit.because });
  else if (dead.length) Object.assign(A, { key: 'no', title: 'No, not as it is drawn', line: `${dead[0].title}. ${dead[0].because}` });
  else if (ask.length) Object.assign(A, { key: 'ask', title: ask[0].code === 'not-sheet' ? ask[0].title : 'Ask tooling first', line: ask[0].code === 'not-sheet' ? ask[0].because : `${ask[0].title.replace(/: ask tooling$/, '')}. ${ask[0].because}` });
  else if (A.must.length) { const n = A.must.length; Object.assign(A, { key: 'if', title: n === 1 ? 'Yes, if you change one thing' : `Yes, if you change ${n} things`, line: `${A.must[0].title}${n > 1 ? `, and ${n - 1} more` : ''}.` }); }
  else if (o) Object.assign(A, { title: 'Yes, it can be made', line: withAdds(res, o, A.adds) });
  else Object.assign(A, { key: 'ask', title: 'Ask tooling first', line: 'None of the processes in this app takes a part of this size and thickness.' });
  // what this app cannot see. Always shown, also when the answer is yes
  const no = (what, why) => ({ what, why }), S = res.S; A.unchecked = [no('Strength in use', 'Only the making is judged, not whether the part carries its load.')]; if (!(set.tol || []).length) A.unchecked.push(no('Tolerances', 'The app does not read them from the file. Enter the tight ones in the meeting step.')); A.unchecked.push(no('Burr side, marks and coating', 'They depend on where the part is seen and touched.'), no('Flatness', 'It shows in the try-out, when the sheet has let go of its stresses.'));
  if (res.ctx && res.ctx.draw) A.unchecked.push(no('Wrinkles and tears in detail', 'Drawing is judged with formulas, not with a forming simulation.')); if (S && S.holes.some(h => h.type === 'round')) A.unchecked.push(no('Threads', 'The model shows a hole, not its thread.')); if (S && S.forms.length) A.unchecked.push(no('Pull of the formed shapes', 'Embosses, louvres and collars bend the sheet around them a little.')); if (res.an && res.an.others) A.unchecked.push(no(`${res.an.others} more bod${res.an.others > 1 ? 'ies' : 'y'} in the file`, 'Only the chosen body was checked.'));
  // how sure
  const why = [], low = []; if (S) { if (!set.sure) why.push('the material is not confirmed'); if (!(set.presses && set.presses.length)) why.push('presses and rates are starting values'); if (S.forms.length) low.push('formed features are settled in the try-out'); if (S.hems) low.push('hems are settled in the try-out'); if (res.ctx.draw && res.ctx.draw.relT < 0.6) low.push('a very thin blank is drawn'); if (S.mat.group === 'ahss') low.push(`springback of ${S.mat.short} varies from coil to coil`); if (o && o.id === 'prog' && o.quick) why.push('the strip is not worked out yet'); if (plan && plan.dieFail) low.push('the die set could not be drawn'); }
  A.sure = { level: !S ? 'none' : low.length ? 'low' : why.length ? 'medium' : 'high', why: [...low, ...why] }; return A;
}
