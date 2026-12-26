// What a new version of a part means for the die of the old one: which stations have to be opened and for what, and what
// the change costs before the design, before heat treatment and after the steel is cut.
//   node tests/js/rework.mjs [v5-hole-gone-new-size,c2-deeper]
import { BROKEN, EMPTY, Report, accepted, broken, nothing, nulls, only, open, read, run, setOf, unbalanced, visible } from './lib.mjs';
import { VERSIONS } from './cases.mjs';
import { dieSet, evaluate, files } from '../../tools/engine.mjs';
import { checkChanges, compareParts } from '../../app/js/compare.js';
import { NEEDS, bothDies, otherWay, shareText, sideBySide, stageText, toolNames, toolsOf } from '../../app/js/rework.js';
import { PRICES, toolPrice } from '../../app/js/cost.js';

const T = new Report('rework'), V = 'tests/parts/versions', ask = only(), sum = L => L.reduce((s, v) => s + v, 0), prices = L => Math.round(L).toLocaleString('en');
// the new version in the die of the old one, as the page works it out
const inOld = (a, b, S, more = {}) => { const L = bothDies({ old: a, now: b, cmp: compareParts(a, b), set: S, draw: dieSet, ...more }); let q; do q = L.next(); while (!q.done); return q.value; };

// what holds for every comparison: no word is broken, the lines add up, a later change never costs less, and no tool is lost
function sound(at, d) {
  const words = [d.answer, d.say, d.why || '', ...d.by.flatMap(s => [NEEDS[s.level], ...s.jobs]), ...d.cost.flatMap(s => [s.name, s.when, stageText(s), ...s.lines.flatMap(l => [l.name, l.how])]), shareText(d), ...sideBySide(d).flat(), ...toolNames(d.tools)].join('\n'), odd = words.match(BROKEN) || words.match(/.{0,12}(?: {2}|\.\.| \.|stations \d+\)).{0,12}/); T.ok(`${at}: whole words`, !odd, odd && odd[0]);
  const [x, y, z] = d.cost.map(s => s.v), [old, now] = d.tool; T.ok(`${at}: the later, the dearer`, x <= y + 0.01 && y <= z + 0.01 && z <= now + 0.01, d.cost.map(s => prices(s.v)).join(', ')); T.ok(`${at}: the lines add up`, d.cost.every(s => Math.abs(sum(s.lines.map(l => l.v)) - s.v) < 0.01)); T.near(`${at}: before the design it is the difference of the two dies`, x, now - old, 0.51);
  T.same(`${at}: every tool stays, is cut again or is new`, d.keep.length + d.again.length + d.fresh.length, d.tools.length); if (d.every || !d.fits) return; T.same(`${at}: a station is named when something changes in it`, d.by.map(s => s.n), d.stations); T.ok(`${at}: every station says what is to be done`, d.by.every(s => s.jobs.length)); T.ok(`${at}: each station lies in a section of the die plate, in this order`, d.by.every((s, i) => s.section == null || (s.section >= 1 && (!i || s.section >= d.by[i - 1].section))), d.by.map(s => s.section).join());
}
// the prices the comparison gives the single tools are the lines of the price of the die
const GROUPS = { cut: ['Cutting punches and their openings'], bend: ['Bending tools', 'Restrike'], draw: ['Drawing tools'], form: ['Forming tools'] };
function samePrices(at, L) { for (const [g, lines] of Object.entries(GROUPS)) { const v = sum(L.cost.lines.filter(l => lines.includes(l.name)).map(l => l.v)); T.near(`${at}: price of the tools, ${g}`, sum(toolsOf(L).filter(x => x.group === g).map(x => toolPrice(x.kind, x.v, L.mat, L.t))), v, Math.max(1, 0.005 * v)); } }

// the report and the data file with both versions
function saved(at, name, old, new1, q, cmp) {
  const a = { name: `${name}.step`, res: new1.res, res0: new1.res, set: new1.set, mods: [], kept: {}, sign: {}, cmp: { old: `${old}.step`, cmp, die: q.die, why: q.why, basis: q.basis, check: checkChanges([], cmp, new1.res) } }, h = files.fileOf('report', name, a).data, t = visible(h).replace(/\s+/g, ' '), J = JSON.parse(files.fileOf('json', name, a).data).compared_with, d = q.die;
  T.same(`${at}, report: tags`, unbalanced(h), ''); T.ok(`${at}, report: whole words`, !broken(t) && !nothing(t), broken(t) || nothing(t)); T.ok(`${at}, report: every change`, t.includes('Old and new version') && cmp.changes.every(c => t.includes(c.title)), cmp.changes.map(c => c.title).join('; ')); T.same(`${at}, data: nothing missing`, [...new Set(nulls(J))].filter(k => !EMPTY.test(k)), []); T.same(`${at}, data: every change`, J.changes.map(c => c.what), cmp.changes.map(c => c.title));
  if (!d) return; T.ok(`${at}, report: the answer and the three stages`, t.includes(d.answer.replace(/\u00a0/g, ' ')) && d.cost.every(s => t.includes(s.name)), d.answer); T.same(`${at}, data: the three amounts`, J.existing_die.cost_of_the_change.map(s => Math.round(s.amount)), d.cost.map(s => Math.round(s.v))); T.same(`${at}, data: stations and tools`, [J.existing_die.stations, J.existing_die.tools_that_stay], [d.stations, d.keep.length]);
}

const MORE = {
  // the acceptance of the toolmaker who reviewed the app: one hole moved by 2 mm, the flange 3 mm longer. These two changes
  // and nothing else, and the plates and punches that have to be made again
  'v1-hole2-flange3': (at, d) => {
    const job = n => d.by[n - 1].jobs.join(' '), later = d.stations.slice(1); T.same(`${at}: the punch of the moved hole stays, its place moves`, d.by[0].jobs, ['The punch for hole Ø10.2 stays, but its place moves by 2 mm.']); T.ok(`${at}: a longer punch beside the longer flange`, /slot between parts, 3 mm longer/.test(job(2)), job(2)); T.ok(`${at}: deeper pockets under it`, later.filter(n => n > 4).every(n => /pocket for the flange of bend 1 is cut 3 mm deeper/.test(job(n)))); T.ok(`${at}: the pilot in the moved hole, in every later station`, later.every(n => /pilot in hole Ø10\.2 moves by 2 mm/.test(job(n))));
    T.ok(`${at}: new inserts in die plate, stripper and punch plate`, d.by.every(s => NEEDS[s.level] === 'new inserts') && /die plate, the stripper and the punch plate/.test(d.answer), d.answer);
  },
  // own prices count, and a part that is not made in a progressive die says so
  'v5-hole-gone-new-size': (at, d, a, b, S) => {
    const was = PRICES.punch; let up; try { PRICES.punch = was * 2; up = inOld(a, b, S).die; } finally { PRICES.punch = was; } T.ok(`${at}: a dearer punch makes the change dearer`, up.cost[2].v > d.cost[2].v + was, `${prices(d.cost[2].v)} and ${prices(up.cost[2].v)}`);
    const say = v => otherWay(run(b, setOf(S.matId, v)).res, 'v0.step'); T.same(`${at}: made in a progressive die, nothing to add`, say(5e4), ''); T.ok(`${at}: made without a tool, a change costs only programs`, /needs no tool of its own, so a change costs only new programs/.test(say(200)), say(200));
  },
};
for (const { old, now, mat, stations, every, says, after } of VERSIONS) {
  if (!stations || (ask && !ask.includes(now))) continue; const a = open(V, old), b = open(V, now), at = `${old} to ${now}`, S = setOf(mat, 5e4);
  if (after) {
    const mill = evaluate(a.an, a.base, S).issues.find(x => x.stop).fixes[0].mod, none = inOld(a, b, S), q = inOld(a, b, S, { agreed: [mill] }); T.ok(`${at}: no die for it as it was drawn`, !none.die && /cannot be made as it was drawn/.test(none.why), none.why); if (T.ok(`${at}: with the step after the press, both dies are compared`, q.die && q.basis === 'needed', q.why)) { T.same(`${at}: nothing in the die changes`, [q.die.stations, q.die.answer, q.die.say], [[], 'Nothing in the die changes.', 'The change costs nothing in the die.']); sound(at, q.die); } continue;
  }
  if (!stations.length) { const q = inOld(a, b, S); T.ok(`${at}: the die stays as it is`, !q.die && /stays as it is/.test(q.why), q.why); continue; }
  const free = run(b, S), q = inOld(a, b, S, { free: free.plan }), d = q.die; if (!T.ok(`${at}: both dies compared`, d, q.why)) continue; T.same(`${at}: stations to open`, d.stations, stations); T.same(`${at}: every station made anew`, d.every, every); T.ok(`${at}: some tools can be used again`, d.keep.length + d.again.length > 0); T.same(`${at}: made as it was drawn`, q.basis, 'drawn');
  if (says) { const text = [d.answer, ...d.by.flatMap(s => s.jobs)].join(' '); T.ok(`${at}: says ${says}`, says.test(text), text); } sound(at, d); samePrices(now, free.plan); saved(at, now, old, free, q, compareParts(a, b)); if (MORE[now]) MORE[now](at, d, a, b, S);
}
// changes were agreed for the old version, and the new file has one more: the die is made for what was agreed, or for the old file
if (!ask || ask.includes('faulty-2')) {
  const a = open('samples', 'faulty'), b = open('samples', 'faulty-2'), S = setOf('dc01', 2e4), at = 'faulty to faulty-2', agreed = accepted(a, S).changes.map(c => c.mod), free = run(b, S), one = inOld(a, b, S, { agreed, basis: 'agreed', free: free.plan }), all = inOld(a, b, S, { agreed, free: free.plan });
  T.same(`${at}: a die with the agreed changes: one station, and only steel to take away`, [one.basis, one.die.stations, one.die.by.map(s => s.level)], ['agreed', [1], [1]]); T.same(`${at}: a die for the old file: every station`, [all.basis, all.die.every], ['drawn', true]); T.ok(`${at}: that is far dearer`, all.die.cost[2].v > 5 * one.die.cost[2].v, `${prices(all.die.cost[2].v)} and ${prices(one.die.cost[2].v)}`);
  T.ok(`${at}: the method names these two amounts`, read('docs/method.md').includes(`${stageText(one.die.cost[2])} against ${stageText(all.die.cost[2]).replace('about ', '')}`), `${stageText(one.die.cost[2])} against ${stageText(all.die.cost[2])}`);
  T.same(`${at}: nothing agreed, so the file counts`, inOld(a, b, S, { basis: 'agreed', free: free.plan }).basis, 'drawn'); sound(at, one.die); sound(`${at}, as drawn`, all.die); saved(at, 'faulty-2', 'faulty', free, one, compareParts(a, b));
}
T.end();
