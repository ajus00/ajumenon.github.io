// Two versions of a part: is every change found, and nothing else, also when the new file lies turned in space? And which
// of the agreed changes does the new file hold? What a new version means for the die is in rework.mjs.
//   node tests/js/versions.mjs
import { Report, accepted, cheaper, open, run, setOf } from './lib.mjs';
import { VERSIONS } from './cases.mjs';
import { carryOver, checkChanges, compareParts, placesOf } from '../../app/js/compare.js';
import { change, flatMods } from '../../app/js/pipeline.js';

const T = new Report('versions'), P = 'tests/parts', V = `${P}/versions`, files = new Map(), part = n => { if (!files.has(n)) files.set(n, open(V, n)); return files.get(n); };
for (const { old, now, changes } of VERSIONS) {
  const a = part(old), b = part(now), c = compareParts(a, b), at = `${old} to ${now}`; T.same(`${at}: changes`, c.changes.map(x => x.code), changes.map(x => x[0]));
  changes.forEach(([code, was, is, places], i) => {
    const x = c.changes[i]; if (!x) return; if (was != null) T.near(`${at}: ${code}, old value`, x.was, was, 0.011); if (is != null) T.near(`${at}: ${code}, new value`, x.now, is, 0.011); if (places) T.same(`${at}: places`, (x.list || [x]).length, places);
    T.ok(`${at}: ${code} has a title`, x.title && !/undefined|NaN|null/.test(x.title), x.title); T.same(`${at}: ${code} is marked on the new part`, placesOf(x, c).length, ['thickness', 'hole-gone', 'place-gone', 'edges'].includes(code) ? 0 : places || 1);
  });
  T.same(`${at}: the other way round`, compareParts(b, a).changes.length, changes.length); T.ok(`${at}: seen as two versions of one part`, c.alike > 0.3, String(c.alike));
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
// agreed changes that no model shows: they count for the new file too, as long as the same finding stands at the same place there
{
  const [f1, f2] = ['faulty', 'faulty-2'].map(n => open('samples', n)), [m0, m1, m2] = ['m0-milled-pocket', 'm1-no-pocket', 'm2-pocket-moved-deeper'].map(part), [mm, inch] = ['14-good-bracket', '15-declared-inch'].map(n => open(P, n)), free = /It counts for the new file too\.$/, gone = /^Not needed any more/;
  const take = (a, b, mat, text, more = {}) => {
    const S = setOf(mat, 2e4, more), [i, f] = run(a, S).res.issues.flatMap(i => (i.fixes || []).filter(f => f.mod && f.label.startsWith(text)).map(f => [i, f]))[0], agreed = [change(i, f)], cmp = compareParts(a, b), kept = carryOver(agreed, cmp, b, S), was = run(b, S).res;
    return { kept, item: checkChanges(agreed, cmp, was, kept).items[0], old: flatMods(agreed[0].mod), mods: kept.list.map(m => flatMods(m.mod)), was, now: run(b, { ...S, mods: kept.list.map(m => m.mod) }).res, code: i.code };
  };
  for (const [at, a, b, mat, text, more, stays] of [['a hole beside a bend, made after bending', f1, f1, 'dc01', 'Make it after bending', {}, true], ['the same, but the hole has moved away from the bend', f1, f2, 'dc01', 'Make it after bending', {}, false], ['a pocket that is milled, moved and deeper', m0, m2, 'dc01', 'Mill it', {}, true], ['the same, but the pocket is gone', m0, m1, 'dc01', 'Mill it', {}, false], ['a small hole that is drilled, in a file that lies turned', part('v0'), part('v1-turned'), 's355mc', 'Drill', {}, true], ['a wider angle, typed in', mm, inch, 'dc01', 'Allow', { tol: [{ kind: 'angle', tol: 0.3 }] }, true], ['another class in the title block', mm, inch, 'dc01', 'Write', { general: 'f' }, true]]) {
    const q = take(a, b, mat, text, more); T.same(`${at}: taken over`, [q.kept.list.length, q.item.state], [stays ? 1 : 0, 'none']); T.ok(`${at}: says so`, (stays ? free : gone).test(q.item.note), q.item.note);
    if (stays) { T.same(`${at}: the same kind of step`, q.mods[0].map(m => m.type), q.old.map(m => m.type)); T.ok(`${at}: settles the finding in the new file`, q.was.issues.some(i => i.code === q.code && i.sev !== 'info') && !q.now.issues.some(i => i.code === q.code && i.sev !== 'info'), q.now.issues.map(i => i.title).join('; ')); }
  }
  // version 2 of the sample bracket has the four changes in it that the app suggests for version 1, and one that nobody agreed
  const S = setOf('dc01', 2e4), k = checkChanges(accepted(f1, S).changes, compareParts(f1, f2), run(f2, S).res); T.same('version 2 of the sample: every agreed change is done', k.items.map(i => i.state), ['done', 'done', 'done', 'done']); T.same('version 2 of the sample: and one change that nobody agreed', k.extra.map(c => [c.code, c.was, c.now]), [['hole-size', 22, 24]]);
}
T.end();
