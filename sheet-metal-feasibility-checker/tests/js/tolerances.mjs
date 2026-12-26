// Tolerances: those of the file against what was drawn (tests/make_tolerance_parts.py), what every machine holds, the
// general tolerance against the tables of ISO 2768-1:1989, and the next version of a part.
//   node tests/js/tolerances.mjs
import { BROKEN, Report, accepted, cheaper, open, run, setOf, texts } from './lib.mjs';
import { evaluate } from '../../tools/engine.mjs';
import { check, text } from '../../tools/check.mjs';
import { HOLD, PAIRS, heldBy, judge, stateOf } from '../../app/js/tolerance.js';
import { angular, asks, classIn, linear, sizesOf } from '../../app/js/general.js';
import { reportHtml, signHtml, summaryJson } from '../../app/js/export.js';
import { checkChanges, compareParts } from '../../app/js/compare.js';
import { points } from '../../app/js/meeting.js';

const T = new Report('tolerances'), dir = 'tests/parts', p1 = open(dir, 't01-bracket-tolerances'), p2 = open(dir, 't02-bracket-too-tight'), p3 = open(dir, 't03-bracket-next-version'), plain = open(dir, '14-good-bracket'), r2 = x => Math.round(x * 100) / 100;
const page = (p, set, more) => ({ name: p.name, res: run(p, set).res, res0: null, set, mods: [], kept: {}, sign: {}, alts: [], ...more }), at = (p, mat, V, more) => run(p, setOf(mat, V, { q: {}, tol: [], ...more })).res, flat = m => [m].flat(9);

// ---------- what the file says ----------
{
  const r = at(p1, 'dc01', 5e4), say = r.tol.list.map(x => [x.name, x.text, x.kind, r2(x.tol), stateOf(x)]); T.same('ten tolerances, two without an answer', [r.tol.read, r.tol.open.length, r.tol.off.length, r.rec.chosen.o.id], [10, 2, 0, 'prog']);
  T.same('t01: every tolerance as it was drawn', say, [
    ['Hole Ø6.5', 'Ø6.5 +0.1 / 0 mm', 'hole', 0.05, 'held'], ['Hole Ø6.5 to hole Ø6.5', '20 ±0.1 mm', 'hole-hole', 0.1, 'held'], ['Hole Ø5 to the main face', '20 ±0.15 mm', 'hole-bend', 0.15, 'held'], ['Hole Ø6.5 to the flange at bend 1', '25 ±0.1 mm', 'hole-bend', 0.1, 'extra step'],
    ['Angle at bend 1', '90 ±0.5°', 'angle', 0.5, 'extra step'], ['A cut edge to the main face', '30 ±0.3 mm', 'edge-bend', 0.3, 'held'], ['Flatness of the main face', '0.2 mm', 'flat', 0.2, 'held'], ['Position of hole Ø6.5', 'Ø0.4 mm to A, B and C', 'hole-bend', 0.14, 'extra step']]);
  T.same('the sheet and a position without a datum get a reason', r.tol.open.map(x => [x.name, x.text]), [['The sheet', '2 ±0.1 mm'], ['Position of hole Ø6.5', 'Ø0.2 mm']]);
  const q = at(p2, 'dc01', 5e4), off = q.issues.find(i => i.code === 'tol-model'); T.same('t02: the dimension that is not in the model', [q.tol.off.length, off && off.cad.now, off && r2(off.cad.need), off && off.sev], [1, 26, 25, 'major']);
  T.same('t02: what needs care, more work, or cannot be held', q.tol.list.map(x => [x.kind, stateOf(x)]), [['hole-bend', 'held'], ['hole', 'extra step'], ['hole', 'extra step'], ['hole-hole', 'with care'], ['edge-bend', 'too tight'], ['angle', 'too tight']]);
  const lean = q.tol.list.find(x => x.name.startsWith('Perpendicularity')); T.ok('0.2 mm over a flange of 26 mm is an angle', Math.abs(lean.tol - Math.atan(0.2 / 26) * 180 / Math.PI) < 0.005, `${lean.tol}`);
  T.same('two holes with the same tolerance are one finding', q.issues.filter(i => i.code === 'tol' && /Ø6.5 needs an extra step/.test(i.title)).map(i => i.count), [2]); T.ok('care in the die is a note, not a change', q.issues.some(i => i.code === 'tol' && i.sev === 'info' && /needs care/.test(i.title)));
}

// ---------- every way out solves its finding, and an extra step costs something ----------
for (const [p, mat] of [[p1, 'dc01'], [p2, 'dc01'], [p1, 'dp600'], [p2, 'ss304']]) for (const process of ['prog', 'compound', 'laser']) {
  const S = setOf(mat, 5e4, { q: {}, tol: [], process }), r = evaluate(p.an, p.base, S), here = `${p.name} ${mat} ${process}`; if (!T.ok(`${here} is chosen`, r.rec && r.rec.chosen && r.rec.chosen.o.id === process)) continue; const u = r.rec.chosen.o.unit(5e4);
  for (const i of r.issues.filter(x => x.code === 'tol')) for (const f of i.fixes) { const b = evaluate(p.an, p.base, { ...S, mods: flat(f.mod) }), left = b.tol.list.filter(x => i.tols.includes(x.id) && !x.ok), v = b.rec.chosen.o.id === process ? b.rec.chosen.o.unit(5e4) : null; T.ok(`${here}: “${f.label}” solves “${i.title}”`, !left.length, left.map(x => x.title).join(' ')); if (v != null) T.ok(`${here}: “${f.label}” ${f.opt ? 'costs more' : 'costs nothing'}`, f.opt ? v > u + 1e-6 : v < u + 1e-6, `${v} after ${u}`); }
  const all = accepted(p, S); T.ok(`${here}: nothing is left once everything is accepted`, !all.res.issues.some(i => i.code === 'tol' && i.sev === 'major'), all.res.issues.map(i => i.title).join('; '));
}
{
  const shave = n => { const x = at(p2, 'dc01', 5e4), f = x.issues.find(i => i.count === 2).fixes.find(q => /shaving/.test(q.label)), mods = flat(f.mod).slice(0, n); return evaluate(p2.an, p2.base, setOf('dc01', 5e4, { process: 'prog', mods })).rec.chosen.o.tool; }, one = shave(1) - shave(0), two = shave(2) - shave(1); T.ok('two holes are shaved in one station', one > 2000 && two > 100 && two < one / 3, `${one} and ${two}`);
}

// ---------- what every way of making it holds ----------
for (const [p, mat] of [[p1, 'dc01'], [p2, 'dc01'], [p1, 's700mc'], [p1, 'al5052']]) {
  const r = at(p, mat, 5e4, { general: 'm' }), H = heldBy(r), h = id => (H.get(id) || {}).held; T.same(`${p.name} ${mat}: every way that works has a number`, [...H.keys()].sort(), r.opts.list.filter(o => o.ok).map(o => o.id).sort()); T.ok(`${p.name} ${mat}: a laser and a press brake hold no more than a die`, h('prog') == null || h('laser') <= h('prog'), JSON.stringify([...H])); const c = r.rec.chosen.o.id; T.same(`${p.name} ${mat}: the number of the way that is shown`, h(c), r.tol.list.filter(x => x.ok).length);
}
T.ok('every pair has a value for the die and for the laser or the press brake', PAIRS.every(q => HOLD[q.id].die > 0 && (HOLD[q.id].brake || HOLD[q.id].laser) >= HOLD[q.id].die));
// typed in: judged for the part as it is now, so another grade or way of making it changes the answer of the same list
{
  const asked = [{ kind: 'angle', tol: 0.5 }, { kind: 'hole-bend', tol: 0.2 }], say = r => r.tol.list.map(stateOf), A = (mat, V, more) => at(plain, mat, V, { tol: asked, ...more });
  T.same('mild steel, a strip', say(A('dc01', 1e5)), ['extra step', 'held']); T.same('S355MC is hit twice anyway', say(A('s355mc', 1e5)), ['held', 'held']); T.same('DP600 varies more, and a second hit is planned already', say(A('dp600', 1e5)), ['too tight', 'extra step']); T.same('without a die', say(A('dc01', 200)), ['with care', 'extra step']);
  T.same('another grade changes the answer of the same list', say(A('dc01', 1e5, { mods: [{ type: 'material', id: 's355mc' }] })), ['held', 'held']); const r = A('dc01', 1e5), t = judge(r, asked[0]); T.ok('the answer names amounts with their unit', t.title.startsWith('Not as planned. The die holds about ±1°. ±0.5° needs a restrike station, about $') && !/\d °/.test(t.title), t.title);
  const i = r.issues.find(x => x.code === 'tol'); T.ok('what is not held is a point of the meeting', i && points({ res: r, set: { q: {} }, kept: {}, alts: [] }).some(x => x.text === i.title), i && i.title);
  const mine = { dp600: [{ t: 2, R: 2, angle: 90, vals: [4, 4.3] }] }, free = r => judge(r, { kind: 'angle', tol: 1 }, r.opts.list.find(o => o.id === 'laser')).hold; T.ok('own measured springback that varies less counts', free(A('dp600', 200)) > 1 && free(A('dp600', 200, { own: mine })) === 1, `${free(A('dp600', 200))}, ${free(A('dp600', 200, { own: mine }))}`);
}

// ---------- the general tolerance ----------
const X = [2, 5, 10, 50, 200, 700, 1500, 3000], SIDE = [5, 30, 100, 300, 500], ISO = { f: [0.05, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, null], m: [0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 2], c: [0.2, 0.3, 0.5, 0.8, 1.2, 2, 3, 4], v: [null, 0.5, 1, 1.5, 2.5, 4, 6, 8] }, MIN = { f: [60, 30, 20, 10, 5], m: [60, 30, 20, 10, 5], c: [90, 60, 30, 15, 10], v: [180, 120, 60, 30, 20] };
for (const c of 'fmcv') { T.same(`ISO 2768-${c}: lengths`, X.map(x => linear(c, x)), ISO[c]); T.same(`ISO 2768-${c}: angles, in minutes`, SIDE.map(x => Math.round(angular(c, x) * 60)), MIN[c]); }
T.same('the limits belong to the smaller range', [3, 6, 30, 120].map(x => linear('m', x)), [0.1, 0.1, 0.2, 0.3]); T.same('below half a millimetre nothing is said', linear('m', 0.4), null);
T.same('the line of a title block', ['m', 'ISO 2768-mK', 'ISO2768-f', 'DIN ISO 2768-1 c', '2768 v', 'ISO 13920-B', 'x', ''].map(classIn), ['m', 'm', 'f', 'c', 'v', null, null, null]);
{
  const r = at(p3, 'dc01', 5e4, { general: 'm' }), L = sizesOf(r).map(x => [x.kind, r2(x.size), asks('m', x) == null ? null : +asks('m', x).toFixed(3)]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]);
  T.same('the sizes of the bracket, measured outside', L, [['angle', 30, 0.5], ['edge-bend', 30, 0.2], ['edge-bend', 60, 0.3], ['hole', 5, 0.1], ['hole', 6.5, 0.2], ['hole', 6.5, 0.2], ['hole-bend', 20, 0.2], ['hole-bend', 25, 0.2], ['hole-bend', 25, 0.2]]);
  const g = at(plain, 'dc01', 5e4, { general: 'm' }), i = g.issues.find(x => x.code === 'tol-general'); T.same('ISO 2768-m asks an angle of ±0.5°', [i && i.title, i && i.sev, i && i.fixes.map(f => f.label)], ['ISO 2768-m asks for more than bends hold', 'minor', ['Write ISO 2768-c for sizes over a bend', 'Hit the bend a second time']]);
  for (const f of i.fixes) T.ok(`“${f.label}” solves it`, !at(plain, 'dc01', 5e4, { general: 'm', mods: flat(f.mod) }).issues.some(x => x.code === 'tol-general')); T.ok('ISO 2768-c is held', !at(plain, 'dc01', 5e4, { general: 'c' }).issues.some(x => x.code === 'tol-general')); T.ok('a tolerance of its own comes before the title block', !r.tol.general.rows.some(x => x.kind === 'angle'));
  T.ok('a stiffer grade needs a coarser class', ['c', 'v', null].includes(at(plain, 'dp800', 5e4, { general: 'm' }).tol.general.need.bent));
}

// ---------- the next version of the part ----------
{
  const r = evaluate(p1.an, p1.base, setOf('dc01', 5e4, { q: {}, tol: [], process: 'prog' })), agreed = r.issues.filter(i => i.code === 'tol').map(i => ({ label: i.fixes[0].label, mod: i.fixes[0].mod, code: i.code, sev: i.sev, title: i.title, cad: null, where: i.where })), next = evaluate(p3.an, p3.base, setOf('dc01', 5e4, { q: {}, tol: [] })), c = checkChanges(agreed, compareParts({ an: p1.an, base: p1.base }, { an: p3.an, base: p3.base }), next);
  T.same('agreed: wider in the new file, not changed, and gone', c.items.map(i => [i.label, i.state]), [['Allow ±0.15 mm', 'done'], ['Allow ±1°', 'open'], ['Allow Ø0.45 mm', 'gone']]); T.ok('it says what the new file asks for', c.items[1].note === 'The new file still asks for 90 ±0.5°.', c.items[1].note);
  const old = checkChanges(agreed, compareParts({ an: p1.an, base: p1.base }, { an: plain.an, base: plain.base }), at(plain, 'dc01', 5e4)); T.ok('a new file without tolerances: write it on the drawing', old.items.every(i => i.state === 'none'), old.items.map(i => i.state).join());
}

// ---------- whole sentences, on every page ----------
for (const [p, mat, V] of [[p1, 'dc01', 5e4], [p2, 'dp800', 200], [p2, 'al6061t6', 2e4], [p1, 'cu', 1e6]]) for (const general of [null, 'f', 'v']) {
  const a = page(p, setOf(mat, V, { q: {}, tol: [{ kind: 'flat', tol: 0.05 }, { kind: 'hole-hole-2', tol: 0.1 }], general })), J = summaryJson(a), here = `${p.name} ${mat} ${V} ${general || ''}`, broken = texts([a.res.tol, a.res.issues, [...heldBy(a.res)]]).filter(s => BROKEN.test(s)); T.ok(`${here}: no gap in a text`, !broken.length, broken[0]);
  const html = reportHtml(a).replace(/\u00a0|&nbsp;/g, ' '), sign = signHtml(a); T.ok(`${here}: the report lists every tolerance`, a.res.tol.list.every(x => html.includes(x.text.replace(/&/g, '&amp;'))) && html.includes('<h2>Tolerances</h2>') && !/undefined|NaN/.test(html)); T.ok(`${here}: the page to sign names what is not held`, a.res.tol.list.every(x => x.ok) || /<h2>Tolerances<\/h2>/.test(sign)); T.ok(`${here}: the data file`, J.tolerances.length === a.res.tol.list.length && J.tolerances.every(x => x.held_to > 0 && Array.isArray(x.ways)) && !general === !J.general_tolerance);
}
{
  const step = p1.text, a = check({ step, name: 't01.step', settings: { matId: 'dc01', volume: 5e4, tol: [{ kind: 'hole-edge', tol: 0.05 }], general: 'ISO 2768-mK' } }), s = text(a); T.ok('the command line lists them', s.includes('The file holds 10 tolerances: 8 can be judged, 5 of them held.') && s.includes('[with care] Hole to a cut edge') && s.includes('General tolerance ISO 2768-m: every size holds it.') && /Laser cutting and press brake .* \d of 9/.test(s), s.slice(s.indexOf('Tolerances'), s.indexOf('Tolerances') + 900));
  for (const [bad, why] of [[{ tol: [{ kind: 'size', tol: 1 }] }, /Kinds: hole/], [{ tol: [{ kind: 'hole', tol: 0 }] }, /above 0/], [{ general: 'q' }, /ISO 2768-f/]]) { let said = ''; try { check({ step, settings: bad }); } catch (e) { said = e.message; } T.ok(`refused in words: ${JSON.stringify(bad)}`, why.test(said), said); }
  const w = cheaper(run(p1, setOf('dc01', 5e4, { q: {}, tol: [] }))); T.ok('no idea asks for what the file rules out', !w.some(q => q.kind === 'angle'), JSON.stringify(w.map(q => q.label)));
}
T.end();
