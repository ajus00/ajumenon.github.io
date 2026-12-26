// What does not belong to one part: the same bracket in other files, files that are no part, all volumes and all grades.
//   node tests/js/general.mjs
import { BROKEN, Report, accepted, cheaper, open, read, run, setOf, texts } from './lib.mjs';
import { evaluate, openStep, Mt } from '../../tools/engine.mjs';
import { gradesFor, inGrades } from '../../app/js/ideas.js';
import { figure } from '../../app/js/words.js';
import { proofOf } from '../../app/js/explain.js';
import { PIN, spread } from '../../app/js/pins.js';
import { anchors, column, crossings, places } from '../../app/js/names.js';
import { WORDS } from '../../app/js/glossary.js';
import { DRAWN, howItWorks, wordPic } from '../../app/js/wordpics.js';
import { wordsHtml } from '../../app/js/export.js';
import { judge, points, tolerances } from '../../app/js/meeting.js';

const T = new Report('general'), near = (a, b, tol = 1e-6) => Math.abs(a - b) <= tol;
// the same bracket in three other files
const price = n => run(open('tests/parts', n), setOf('dc01', 2e4)).res.rec.best.unit, p0 = price('14-good-bracket'); for (const n of ['10-assembly', '15-declared-inch', '17-two-parts-one-file']) T.ok(`${n} costs the same as 14-good-bracket`, Math.abs(price(n) / p0 - 1) < 0.002);
let said = ''; try { openStep(read('tests/parts/18-not-a-step.step')); } catch (e) { said = e.message; } T.ok('a file that is not STEP is refused in words', /not a STEP file/i.test(said), said);
// sizes in a finding are the sizes in CAD: measured from the middle of a slot, on the true arc of its end
const ends = run(open('tests/parts', 's16-slot-end'), setOf('dc01', 5e4)).res.issues.filter(i => i.code === 'hole-edge').map(i => [i.title, i.cad.what, figure(i.cad.now, 3), figure(i.cad.need, 3)]);
T.same('a slot whose end points at the edge', ends.sort(), [['Slot 6 × 24 is 1 mm from the edge', 'Middle of the slot to the edge', '13', '16'], ['Window 10 × 20 is 1.5 mm from the edge', 'Middle of the opening to the edge', '6.5', '9']]);
T.same('halves are rounded up, and a missing number stays visible', [figure(1.8249999999, 2), figure(236.5, 0), figure(-0.0004, 2), figure(NaN)], ['1.83', '237', '0', 'NaN']);
// inches read as millimetres: one tap scales the part
const inch = open('tests/parts', '09-inch-numbers-as-mm', 25.4); T.ok('the part in inches gets a real answer', run(inch, setOf('dc01', 2e4)).res.answer.key !== 'ask');

// more parts a year never cost more a part, and every grade gets whole sentences
const l = open('samples', 'l-bracket'); let last = Infinity; for (const V of [100, 1e3, 5e3, 2e4, 1e5, 5e5, 2e6]) { const u = run(l, setOf('dc01', V)).res.rec.best.unit; T.ok(`l-bracket at ${V} a year is not dearer`, u <= last * 1.0001, `${u} after ${last}`); last = u; }
for (const m of Mt.MATERIALS) { const r = run(l, setOf(m.id, 2e4)), broken = texts([r.res.issues, r.res.answer]).filter(s => BROKEN.test(s)); T.ok(`l-bracket in ${m.id}`, r.res.ok && r.res.answer.key && !broken.length, broken[0]); }

// what would make a part cheaper: flanges that meet at closed corners. The first ones are in the way of the tool for the
// last ones, so the strip has to leave two bends to a press brake, unless those flanges stop short of the corner.
{
  const p = open('tests/parts', '01-cover'), S = setOf('dc01', 2e4), r = run(p, S), L = cheaper(r), x = L.find(q => q.act && q.act.change), c = x && x.act.change;
  if (T.ok('the cover gets the idea to stop two flanges short', c, L.map(q => q.label).join('; '))) {
    T.same('which flanges, and how long they may be', [x.label, c.cad.what, c.cad.now, c.cad.need, c.cad.most], ['Stop 2 flanges 2 mm before the corners', 'Length of the flanges at bends 1 and 4', 116, 112, true]);
    const now = accepted(p, S), then = accepted(p, { ...S, mods: [c.mod] }), all = { ...S, mods: [...now.set.mods, c.mod].flat(9) }, q = run(p, all), D = q.plan.win.detail, b = id => r.res.design.bends.find(k => k.id === id);
    T.ok('as drawn, no strip can make every bend', !r.res.opts.list.find(o => o.id === 'prog').ok || r.plan.win.brake); T.same('with the gap, a progressive die makes every bend', [q.res.rec.best.o.id, q.plan.win.brake || false, D.ops.flatMap(o => (o.items || []).map(i => i.bend)).sort()], ['prog', false, [0, 1, 2, 3]]);
    T.ok('the strip passes its own proof', proofOf(q.plan).length > 3 && proofOf(q.plan).every(k => k.ok), proofOf(q.plan).filter(k => !k.ok).map(k => k.name).join()); T.ok('the saving is the difference of the two prices', near(x.save, now.res.rec.best.unit - q.res.rec.best.unit, 0.03 * x.save), `${x.save}, ${now.res.rec.best.unit - q.res.rec.best.unit}`); T.ok('no new finding', q.res.answer.must.length <= now.res.answer.must.length, q.res.issues.map(i => i.code).join());
    // four ends lose 2 mm of flange and of bend: 28 mm of flange beyond the bend, and the bend itself
    const old = r.res.meas.area, cut = run(p, { ...S, mods: [c.mod].flat(9) }).res.meas.area; T.ok('the flat sheet loses exactly those ends', near(old - cut, 4 * 2 * (28 + b(0).BA), 0.01), `${old - cut}, ${8 * (28 + b(0).BA)}`); T.ok('the other findings stay the same', then.res.answer.key === now.res.answer.key);
  }
}
// a stronger grade in thinner sheet: as strong in bending, and the text says how much further it bends
{
  const L = cheaper(run(open('tests/parts', '14-good-bracket'), setOf('al5754', 2e4))), x = L.find(q => q.kind === 'thin'), a = Mt.byId('al5754'), b = Mt.byId('al5052'); T.ok('5052-H32 replaces thicker 5754-O', x && x.label === '5052-H32, 1.5 mm, instead of 5754-O, 2 mm', L.map(q => q.label).join('; '));
  T.ok('it is as strong', b.Rp * 1.5 ** 2 >= a.Rp * 2 ** 2 && b.Rp * 1.25 ** 2 < a.Rp * 2 ** 2); T.ok('and says how far it bends', x && x.why.includes(`bends ${figure((a.E * 8) / (b.E * 1.5 ** 3))} times as far`), x && x.why);
}
// a cup: a deep-drawing grade that saves a draw. The table of grades says what the same part costs in every grade.
{
  const cup = cheaper(run(open('tests/parts', '05-cup'), setOf('dc01', 2e4))).find(q => q.kind === 'draw'); T.ok('a softer grade saves the cup a draw', cup && cup.label === 'DC06 instead of DC01' && cup.why.includes('2 draws instead of 3') && cup.act.grade === 'dc06', JSON.stringify(cup));
  const p = open('tests/parts', '14-good-bracket'), S = setOf('dc01', 2e4), r = run(p, S), L = inGrades(p.an, p.base, S, r.res); let q; do q = L.next(); while (!q.done); const M = q.value, quick = id => evaluate(p.an, p.base, setOf(id, 2e4)).rec.best.unit;
  T.same('every grade sold in 2 mm has a price', [...M.keys()].sort(), gradesFor(r.res).map(g => g.id).sort()); for (const id of ['ss304', 'dc04', 'dp600']) T.ok(`the bracket in ${id}`, near(M.get(id), quick(id) / quick('dc01') - 1, 1e-9), `${M.get(id)}`); T.ok('stainless costs more', M.get('ss304') > 0.2);
}
// what a tight angle costs: the station that hits the bends again, and never more than the strip without it really saves
{
  const p = open('tests/parts', '14-good-bracket'), at = (mat, more) => run(p, setOf(mat, 1e5, more)), idea = r => cheaper(r).find(q => q.kind === 'angle'), u = r => r.res.rec.chosen.o.unit(1e5), tight = at('s355mc'), calm = at('s355mc', { own: { s355mc: [{ t: 2, R: 2, angle: 90, vals: [1, 1.2] }] } }), w = idea(tight);
  T.ok('a wider tolerance of the angle saves the restrike', w && w.label === '±1° on the angles instead of ±0.5°' && w.save > 0 && w.save < u(tight) - u(calm), `${JSON.stringify(w)}, really ${u(tight) - u(calm)}`); T.ok('the finding says it too', tight.res.issues.find(i => i.code === 'springback').detail.includes('If ±1° is enough on the drawing, the bend needs no second hit'));
  T.ok('not when the drawing needs the angle', !idea(at('s355mc', { tol: [{ kind: 'angle', tol: 0.5 }] }))); T.ok('not without a restrike', !idea(at('dc01')) && !idea(calm)); const c = run(open('samples', 'u-channel'), setOf('al6061t6', 2e4)); T.ok('not for a radius that has to change first', !idea(c) && !c.res.issues.find(i => i.code === 'springback').detail.includes('is enough on the drawing'));
}
// a tolerance is judged for the part as it is now: only what the user entered is kept
{
  const p = open('tests/parts', '14-good-bracket'), asked = [{ kind: 'angle', tol: 0.5 }, { kind: 'hole-bend', tol: 0.2 }], at = (mat, V, more) => { const r = run(p, setOf(mat, V, { tol: asked, q: {}, ...more })); return { res: r.res, set: r.set, kept: {}, alts: [] }; }, say = a => tolerances(a).map(x => (x.ok ? 'yes' : x.can ? 'with more' : 'no'));
  T.same('tolerances in mild steel, a strip', say(at('dc01', 1e5)), ['with more', 'yes']); T.same('S355MC is hit twice anyway', say(at('s355mc', 1e5)), ['yes', 'yes']); T.same('DP600 varies more, and a second hit is planned already', say(at('dp600', 1e5)), ['no', 'with more']); T.same('without a die', say(at('dc01', 200)), ['no', 'no']);
  const a = at('dc01', 1e5), t = judge(a.res, asked[0]); T.ok('the answer names amounts with their unit', t.title.startsWith('Not as planned: about ±1°. ±0.5° needs a restrike station, about $') && !/\d °/.test(t.title), t.title); T.ok('what cannot be held as planned is a point of the meeting', points(a).some(x => x.text === 'Angle of a bend: ±0.5°' && x.why === t.title), points(a).map(x => x.text).join('; '));
  const b = at('dc01', 1e5, { mods: [{ type: 'material', id: 's355mc' }] }); T.same('another grade changes the answer of the same list', say(b), ['yes', 'yes']);
}
// how much lower a cup has to be to save a draw: the metal of its wall is what the blank gets smaller by
for (const [dir, n, m] of [['tests/parts', '05-cup', 'dc01'], ['samples', 'drawn-cup', 'dc04'], ['tests/parts', 's13-thin-cup', 'dc01']]) {
  const r = run(open(dir, n), setOf(m, 2e4)).res, q = r.ctx.draw, draws = by => Mt.drawPlan(r.mat, r.t, Math.sqrt(q.Dblank ** 2 - 4 * q.d * by), q.d).stages.length, N = q.stages.length; T.ok(`${n}: ${q.lower} mm lower saves a draw`, q.lower > 1 && q.lower < q.h && draws(1.2 * q.lower) === N - 1 && draws(0.8 * q.lower) === N, `${N} draws, ${draws(0.8 * q.lower)} and ${draws(1.2 * q.lower)}`);
}
// ideas save something, in whole sentences, and a part that is stopped gets none
for (const [dir, n, m] of [['samples', 'faulty', 'dc01'], ['samples', 'drawn-cup', 'dc06'], ['samples', 'tray', 'ss304'], ['tests/parts', '12-plate-odd-holes', 'cu'], ['tests/parts', 's11-rail-1200', 'dp600'], ['tests/parts', '03-spring-clip', 'ss4310']]) {
  const r = run(open(dir, n), setOf(m, 2e4)), L = cheaper(r), broken = texts(L).filter(s => BROKEN.test(s)); T.ok(`${n} in ${m}: every idea saves at least 2 %`, L.every(x => x.save >= 0.02 * r.res.rec.best.unit * 0.9 && x.label && x.why), JSON.stringify(L.map(x => [x.label, x.save]))); T.ok(`${n} in ${m}: whole sentences`, !broken.length, broken[0]);
}
// the numbers on a picture: apart from each other and inside it, also when their places lie close together or in a corner
{
  const L = [[400, 300], [402, 301], [420, 310], [410, 290], [4, 3], [896, 598]].map(([x, y]) => ({ p: { x, y } })); spread(L, { x: 450, y: 300 }, [38, 38, 862, 562], 2);
  T.ok('numbers do not cover each other', L.every((a, i) => L.every((b, k) => i === k || Math.hypot(a.x - b.x, a.y - b.y) >= 4 * PIN - 1)), JSON.stringify(L.map(q => [q.x | 0, q.y | 0]))); T.ok('numbers stay in the picture', L.every(q => q.x >= 38 && q.x <= 862 && q.y >= 38 && q.y <= 562));
}
// the names beside the plates of a die, seen from the front: the line ends on a corner that can be seen, and the names
// stand in the order in which the plates lie on each other
{
  const box = (name, x0, x1, z0, z1, y = 0) => ({ name, lo: [x0, y, z0], hi: [x1, y + 60, z1] }), eye = [50, -4000, 10], front = p => ({ x: 200 + p[0], y: 300 - p[2] }), at = (B, name) => anchors(B, eye, front).find(q => q.name === name), low = box('Die plate', 0, 100, 0, 20), top = box('Punch plate', 0, 90, 24, 40);
  T.same('the line ends at the right corner', at([low, top], 'Die plate').x, 300); T.same('a covered corner is not used', at([low, top, box('In front', 80, 130, -5, 22, -90)], 'Die plate').x, 275); T.ok('a plate that cannot be seen has no name', !at([low, top, box('In front', -50, 150, -20, 23, -90)], 'Die plate'));
  const E = [0, 0, 22, 25, 0, 22, 25, 0, 22, 25, 60, 22], edge = places(E), strip = { ...box('Strip', 0, 100, 21, 22.5), on: edge };
  T.ok('places along an edge, with both ends', edge.length === 10 && edge.some(p => p[0] === 0) && edge.some(p => p[1] === 60), JSON.stringify(edge)); T.same('an edge meets the cut', crossings(E, 1, 15), [[25, 15, 22]]);
  T.same('the name of a strip points at an edge that is there, the names stand beside the whole die', [at([low, top, strip], 'Strip').x, at([low, top, strip], 'Strip').far], [225, 300]);
  const L = [['Upper shoe', 90], ['Backing plate', 96], ['Punch plate', 99], ['Stripper', 104], ['Die plate', 97], ['Lower shoe', 190]].map(([name, y], row) => ({ name, x: 300, y, row })), Q = column(L, 660, 460, s => 8 * s.length, { top: 56 });
  T.same('names in stacking order', Q.map(q => q.name), L.map(q => q.name)); T.ok('names keep their distance and stay in the picture', Q.every((q, i) => q.ty >= 56 && q.ty <= 445 && (!i || q.ty - Q[i - 1].ty >= 29.5)), Q.map(q => q.ty.toFixed(0)).join()); T.same('no names on a phone', column(L, 380, 300, s => 8 * s.length), []);
  const over = all => column([{ name: 'Strip', x: 200, y: 200, row: 1 }, { name: 'Die plate', ...all[0], row: 2, all }], 660, 460, s => 8 * s.length, { top: 56 }).map(q => [q.x, q.y]);
  T.same('the upper plate first', column([{ name: 'Strip', x: 200, y: 200, row: 200, z: 0 }, { name: 'Stripper', x: 300, y: 202, row: 202, z: 20 }, { name: 'Die plate', x: 300, y: 240, row: 240, z: -20 }], 660, 460, s => 8 * s.length).map(q => q.name), ['Stripper', 'Strip', 'Die plate']); T.same('no line ends on another line', over([{ x: 230, y: 197 }, { x: 229, y: 196 }, { x: 222, y: 225 }]), [[200, 200], [222, 225]]); T.same('a place too far away is not taken', over([{ x: 230, y: 197 }, { x: 80, y: 260 }]), [[200, 200], [230, 197]]);
}
// the words of the press shop, their drawings, and a drawing for every way of making a part
{
  const F = WORDS.flatMap(w => w.forms.map(f => f.toLowerCase())), page = wordsHtml(); T.same('no word belongs to two entries', F.filter((f, i) => F.indexOf(f) !== i), []); T.same('words without a drawing', WORDS.filter(w => !wordPic(w.id)).map(w => w.id), ['deburr', 'setup', 'batch', 'try', '1.2379', 'hss', 'feeder', 'hsla']);
  T.same('drawings with a broken number', DRAWN.filter(id => /NaN|undefined|Infinity|null/.test(wordPic(id))), []); T.same('words that the page to print leaves out', WORDS.filter(w => !page.includes(`<b>${w.name}</b>`)).map(w => w.name), []); T.ok('the page to print loads nothing', !/<script|src=|url\(/.test(page));
  for (const [dir, n] of [['samples', 'l-bracket'], ['samples', 'flat-plate'], ['tests/parts', '05-cup'], ['tests/parts', 's11-rail-1200'], ['tests/parts', 's09-lipped-channel']]) T.same(`${n}: ways without a drawing`, run(open(dir, n), setOf('dc01', 2e4)).res.opts.list.filter(o => { const s = howItWorks(o); return !s.length || s.some(([id, text]) => !DRAWN.includes(id) || !text); }).map(o => o.name), []);
}
T.same('a solid block gets no ideas', cheaper(run(open('tests/parts', '11-solid-block'), setOf('dc01', 2e4))), []);
T.end();
