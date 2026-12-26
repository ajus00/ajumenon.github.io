// Two versions of a part: is every change found, and nothing else, also when the new file lies turned in space? What
// does it mean for an existing die, and which of the agreed changes does the new file hold?
//   node tests/js/versions.mjs
import { Report, accepted, cheaper, open, run, setOf } from './lib.mjs';
import { evaluate, planTooling } from '../../tools/engine.mjs';
import { checkChanges, compareParts, dieChanges, sameLayout } from '../../app/js/compare.js';

const T = new Report('versions'), P = 'tests/parts', V = `${P}/versions`, near = (a, b, tol = 0.011) => a != null && Math.abs(a - b) < tol;
// old file, new file, what changed: [code, old value, new value, places], the stations of the die that have to be opened ('all' when the pitch changes, null when the old layout no longer works)
const PAIRS = [
  ['v0', 'v0-turned', [], []],
  ['v0', 'v1-hole2-flange3', [['flange', 50, 53], ['hole-moved', 45, 47]], null],
  ['v0', 'v1-turned', [['flange', 50, 53], ['hole-moved', 45, 47]], null],
  ['v0', 'v2-radius5', [['radius', 4, 5]], [1, 2, 3, 5, 7, 9]],
  ['v0', 'v3-longer-base', [['flange', 90, 95]], [1, 3, 4]],
  ['v0', 'v4-wider', [['width', 80, 84]], 'all'],
  ['v0', 'v5-hole-gone-new-size', [['hole-size', 4.2, 5], ['hole-gone'], ['hole-new']], 'all'],
  ['v0', 'v6-thinner', [['thickness', 4, 3]], 'all'],
  ['v0', 'v7-corner-cut', [['outline', null, 9]], [3, 4]],
  ['v0', 'v8-both-side-holes-up2', [['hole-moved', 32, 34, 2]], [1]],
];
for (const [o, n, want, stations] of PAIRS) {
  const a = open(V, o), b = open(V, n), c = compareParts(a, b), at = `${o} to ${n}`; T.same(`${at}: changes`, c.changes.map(x => x.code), want.map(x => x[0]));
  want.forEach(([code, was, now, places], i) => { const x = c.changes[i]; if (!x) return; if (was != null) T.ok(`${at}: ${code} was ${was}`, near(x.was, was), String(x.was)); if (now != null) T.ok(`${at}: ${code} is ${now}`, near(x.now, now), String(x.now)); if (places) T.same(`${at}: places`, (x.list || [x]).length, places); T.ok(`${at}: ${code} has a title`, x.title && !/undefined|NaN|null/.test(x.title), x.title); });
  T.same(`${at}: the other way round`, compareParts(b, a).changes.length, want.length); T.ok(`${at}: seen as two versions of one part`, c.alike > 0.3, String(c.alike));
  const S = setOf('s355mc', 5e4), A = planTooling(evaluate(a.an, a.base, S), S), lay = sameLayout(c, A), B = planTooling(evaluate(b.an, b.base, S), S, lay), d = dieChanges(A, B, lay);
  if (stations === null) T.ok(`${at}: another die`, !d.fits && /another die/.test(d.plates), d.plates); else { T.same(`${at}: stations to open`, stations === 'all' ? !d.same : d.stations, stations === 'all' ? true : stations); T.ok(`${at}: keeps punches`, d.keep.length > 0); }
}

// the same part in other files, and parts that have nothing to do with each other
T.ok('a bracket saved in inches is the same bracket', compareParts(open(P, '14-good-bracket'), open(P, '15-declared-inch')).same); T.ok('every part is the same as itself', ['01-cover', 's05-louvre-panel', 's13-thin-cup', '12-plate-odd-holes'].every(n => compareParts(open(P, n), open(P, n)).same));
for (const [o, n] of [['s01-dp600-hat', 's03-m6-collar'], ['01-cover', 's02-tapped-bracket'], ['s09-lipped-channel', '03-spring-clip']]) T.ok(`${o} and ${n} are different parts`, compareParts(open(P, o), open(P, n)).alike < 0.1);

// agreed changes, looked up in the corrected file: done, still open, and what else was changed
for (const [o, n, mat, states, extra] of [['02-bracket-slots', '20-bracket-holes-moved-4.5', 'dc01', ['done', 'open'], 0], ['s05b-lanced-tabs', 's05c-lance-reliefs-square', 'dc01', ['done'], 0], ['s05b-lanced-tabs', 's05d-lance-reliefs-round', 'dc01', ['done'], 0], ['01-cover', '19-cover-with-corner-gap', 'dc01', ['open', 'done'], 7]]) {
  const a = open(P, o), b = open(P, n), S = setOf(mat, 5e4), k = checkChanges(accepted(a, S).changes, compareParts(a, b), run(b, S).res), at = `${o} corrected as ${n}`; T.same(`${at}: agreed changes`, k.items.map(i => i.state), states); T.same(`${at}: other changes`, k.extra.length, extra); T.ok(`${at}: says why one is open`, k.items.filter(i => i.state === 'open').every(i => i.note));
}
// the idea for the cover, looked up in the corrected file and in the old one
{
  const a = open(P, '01-cover'), b = open(V, 'cover-gap-2'), S = setOf('dc01', 2e4), c = cheaper(run(a, S)).find(x => x.act && x.act.change).act.change, look = q => checkChanges([c], compareParts(a, q), run(q, S).res), done = look(b), open1 = look(a);
  T.same('flanges stopped short: done, and nothing else changed', [done.items[0].state, done.items[0].now, done.extra.length], ['done', 112, 0]); T.same('flanges as they were: still open', [open1.items[0].state, open1.items[0].now, open1.items[0].note], ['open', 116, '2 of 2 flanges still reach into the corner.']);
}
T.end();
