// Every rule of the engine: is it in the rule book, does a part of the test set reach it, and does it measure what the
// part was drawn with? The numbers below come from tests/make_rule_parts.py, not from the engine.
//   node tests/js/rules.mjs
import fs from 'node:fs';
import path from 'node:path';
import { acceptAll, evaluate, planTooling } from '../../tools/engine.mjs';
import { check } from '../../tools/check.mjs';
import { RULES, RULEBOOK, ruleOf, sourceOf } from '../../app/js/rulebook.js';
import { PARTS, RULE_PARTS, SAMPLES } from './cases.mjs';
import { Report, names, open, read, root, run, setOf } from './lib.mjs';

const T = new Report('rules'), files = new Map(), part = (dir, name) => files.get(name) || files.set(name, open(dir, name)).get(name), seen = new Map();
const look = (dir, name, mat, volume, more) => { const p = part(dir, name), r = evaluate(p.an, p.base, setOf(mat, volume, more)); for (const i of r.issues) { if (!seen.has(i.code)) seen.set(i.code, new Set()); seen.get(i.code).add(i.src); } return r; };
const near = (a, b) => (a == null || b == null ? a === b : Math.abs(a - b) < 0.02);

// ---------- what was drawn is what is measured ----------
for (const c of RULE_PARTS) for (const [code, sev, now, need, x = {}] of c.rules) {
  const at = `${c.name} ${c.mat} ${c.volume}, ${code}`, res = look('tests/parts', c.name, c.mat, c.volume), i = res.issues.find(q => q.code === code); if (!T.ok(`${at} is found`, i, res.issues.map(q => q.code).join(' '))) continue;
  T.same(`${at}, how serious`, i.sev, sev); if (now !== undefined) T.ok(`${at}, measured`, i.cad && near(i.cad.now, now), `${i.cad && i.cad.now}, drawn ${now}`); if (need !== undefined) T.ok(`${at}, needed`, i.cad && near(i.cad.need, need), `${i.cad && i.cad.need}, expected ${need}`);
  if (x.count) T.same(`${at}, how many`, i.count, x.count); if (x.stop) T.ok(`${at}, no price`, res.stop && !res.rec && res.answer.key === (sev === 'critical' ? 'no' : 'ask'), res.answer.key); if (x.says) T.ok(`${at} says “${x.says}”`, [i.title, i.because, i.detail, i.ask].join(' ').includes(x.says), [i.title, i.because, i.detail, i.ask].join(' '));
  if (x.fix) { const f = (i.fixes || [])[0], b = f && look('tests/parts', c.name, c.mat, c.volume, { mods: [].concat(f.mod) }), left = b && b.issues.find(q => q.code === code); T.ok(`${at}, the change solves it`, b && (!left || left.sev === 'info'), left ? `${left.sev} ${left.title}` : 'no change offered'); }
}
for (const c of RULE_PARTS) { const res = look('tests/parts', c.name, c.mat, c.volume), codes = res.issues.filter(i => i.sev !== 'info').map(i => i.code).sort(), want = [...new Set([...c.rules.filter(r => r[1] !== 'info').map(r => r[0]), ...(c.also || [])])].sort(); T.same(`${c.name} ${c.mat} ${c.volume}, nothing else is wrong`, [...new Set(codes)], want); }

// ---------- openings that a move pushes out of the part or onto each other ----------
{
  const step = read('tests/parts/r15-small-hole.step'), move = (dx, dy, id = 'h1') => check({ step, name: 'r15', settings: { matId: 'dc01', volume: 1e5 }, changes: [{ type: 'moveHole', hole: id, dx, dy }], files: false }), has = (a, code) => a.res.issues.some(i => i.code === code);
  const p = part('tests/parts', 'r15-small-hole'), base = look('tests/parts', 'r15-small-hole', 'dc01', 1e5), big = base.meas.holes.filter(h => h.w > 5), [a, b] = big, to = (h, q) => ({ mods: [{ type: 'moveHole', hole: h.id, dx: q[0] - h.c[0], dy: q[1] - h.c[1] }] });
  T.same('r15: two holes of 8 mm', big.length, 2); const over = look('tests/parts', 'r15-small-hole', 'dc01', 1e5, to(a, [b.c[0] + 3, b.c[1]])), out = look('tests/parts', 'r15-small-hole', 'dc01', 1e5, to(a, [a.c[0], a.c[1] + 19])); T.ok('r15: a hole moved onto the other one', over.issues.some(i => i.code === 'hole-overlap' && i.sev === 'critical')); T.ok('r15: a hole moved over the edge', out.issues.some(i => i.code === 'hole-out' && i.sev === 'critical'));
  T.ok('r15: the command line tool sees it too', has(move(0, 19, a.id), 'hole-out') && !has(move(0, 0, a.id), 'hole-out')); T.ok('r15: read once', p.an.t === 2);
}

// ---------- the flat part of a model with half shears, marks or broken edges ----------
// a pin leaves the outline as it is, a mark is no opening, and an edge that is rounded or chamfered counts as square
for (const [name, w, l, holes, shapes] of [['r25-half-shears', 60, 100, [8, 8], 2], ['r26-half-shears-wrong', 60, 100, [8, 8], 3], ['r29-marks-and-counterbore', 40, 80, [6.6, 8], 0], ['r30-rounded-edges', 50, 73.98, [6.6, 6.6], 0], ['r31-chamfered-edges', 50, 80, [8, 8], 0]]) {
  const p = part('tests/parts', name), res = evaluate(p.an, p.base, setOf('dc01', 1e5)), q = p.an.flat.minRect, got = [Math.min(q.w, q.h), Math.max(q.w, q.h)], size = got.map(v => v.toFixed(2)).join(' × '); T.ok(`${name}: the flat part is ${w} × ${l} mm`, Math.abs(got[0] - w) < 0.02 && Math.abs(got[1] - l) < 0.02, size);
  T.same(`${name}: its holes`, res.meas.holes.map(h => +h.d.toFixed(2)).sort((a, b) => a - b), holes); T.same(`${name}: its formed shapes`, res.meas.features.length, shapes);
}

// ---------- places that are made after the press ----------
// a blind hole, a thinner area and a pin on top stop the answer until it is agreed how they are made. Then the sheet is judged
// without them, and every way of making it costs the same amount more
for (const [name, how, title, cm3] of [['r12-milled-pocket', 'mill', 'Pocket 20 × 30 is milled after the press', 0.6], ['r28-pin-on-top', 'attach', 'Pin Ø6 is added after the press', null], ['r32-milled-edge', 'mill', 'The area that is only 1.2 mm thick is milled after the press', 0.48]]) {
  const p = part('tests/parts', name), was = evaluate(p.an, p.base, setOf('dc01', 1e5)), i = was.issues.find(x => x.stop), f = i && (i.fixes || [])[0]; if (!T.ok(`${name}: the finding offers a way out`, f && f.mod.type === how, i && i.title)) continue;
  T.ok(`${name}: nobody accepts it by accident`, f.opt && evaluate(p.an, p.base, setOf('dc01', 1e5, { mods: acceptAll(p.an, p.base, setOf('dc01', 1e5)).changes.map(c => c.mod) })).stop); const r = run(p, setOf('dc01', 1e5, { mods: [f.mod] })), said = r.res.issues.find(x => x.code === i.code), more = how === 'mill' ? 0.8 * (1 + cm3) : 0.5;
  T.ok(`${name}: agreed, it is only good to know`, said && said.sev === 'info' && said.title === title, said && said.title); T.ok(`${name}: it is in the price`, f.note.includes(`$${more.toFixed(2)}`) && said.detail.includes(`$${more.toFixed(2)}`) && r.res.opts.list.every(o => o.extra >= more - 1e-6 && o.extra < more + 0.6), `${more.toFixed(2)}: ${r.res.opts.list.map(o => `${o.id} ${o.extra.toFixed(2)}`).join(', ')}`);
  T.ok(`${name}: the answer names the step`, r.res.answer.key === 'yes' && r.res.answer.adds.some(x => x.id === how), r.res.answer.line); T.ok(`${name}: the strip and the die are those of the sheet`, r.plan && r.plan.win && r.die && r.die.checks.every(c => c.st !== 'bad') && r.res.meas.holes.length === was.meas.holes.length, r.plan && r.plan.fail);
}

// ---------- round faces in two halves ----------
// SolidWorks writes a full cylinder as two half cylinders. The part is the same, so the findings are the same.
for (const name of names('tests/parts/split')) {
  const look = p => { const r = evaluate(p.an, p.base, setOf('dc01', 1e5)); return { answer: r.answer.key, thick: +p.an.t.toFixed(3), shapes: (p.an.features || []).map(x => x.kind), flat: p.an.flat ? +p.an.flat.area.toFixed(0) : null, issues: r.issues.map(i => `${i.code} ${i.sev} ${i.title}`).sort() }; }, whole = part('tests/parts', name), halves = open('tests/parts/split', name);
  T.ok(`split/${name}: more faces in the file`, (halves.text.match(/ADVANCED_FACE/g) || []).length > (whole.text.match(/ADVANCED_FACE/g) || []).length); T.same(`split/${name}: the same answer as in one piece`, look(halves), look(whole));
}

// ---------- openings beside a formed shape ----------
// the finding and the strip have to tell the same order, in every layout that works
for (const name of ['s03-m6-collar', 's04-emboss-cover', 's04b-emboss-hole', 's05-louvre-panel', 'r08-deep-emboss', 'r23-emboss-by-bend', 'r24-hole-by-collar']) {
  const p = part('tests/parts', name), set = setOf('dc01', 1e5, { process: 'prog' }), plan = type => { const res = evaluate(p.an, p.base, set); return { res, L: planTooling(res, set, type) }; }, all = plan(null).L; let waited = 0;
  T.ok(`${name}: no layout is lost to an order that goes in circles`, !Object.values(all.scan).flat().some(c => /a force or a station is missing/.test(c.why || '')));
  for (const type of all.list.map(c => c.type)) {
    const { res, L } = plan(type), ops = L.win.detail.ops.filter(o => !o.part), at = `${name} ${type}`;
    for (const f of res.meas.features.filter(f => f.kind !== 'lance')) {
      const press = ops.find(o => o.kind === 'shape' && o.feat === f.id), near = f.holes.filter(x => !x.inside).map(x => ({ x, op: ops.find(o => o.kind === 'pierce' && o.hole === x.hole) })).filter(q => q.op), after = near.filter(q => q.op.after.includes(press.id)), info = res.issues.find(i => i.code === 'emboss-info'); waited += after.length;
      for (const { x, op } of near) { const i = res.issues.find(q => q.code.endsWith('-hole') && q.wheres.some(w => w.feature === f.id && w.hole === x.hole)); if (i) T.ok(`${at}: “${i.title}” (${i.sev}) is what the strip does`, (op.st > press.st) === (i.sev === 'info'), `shape in station ${press.st + 1}, opening in station ${op.st + 1}`); }
      if (info) T.same(`${at}: says that openings are pierced after the emboss`, info.detail.includes('pierced afterwards'), after.length > 0); for (const q of after) T.ok(`${at}: ${q.op.name} says why it waits`, q.op.why.includes('beside it out of shape'), q.op.why);
    }
  }
  if (name[0] === 'r' && name !== 'r08-deep-emboss') T.ok(`${name}: a layout pierces an opening after the shape`, waited > 0);
}

// ---------- what it takes to close a hem ----------
// In 1 mm mild steel a toolmaker plans 12 to 20 t a metre over a gap and 25 to 40 t a metre flat. The strip, the press brake
// and the finding have to use the same force.
for (const [name, lo, hi] of [['s07-hem-open', 12, 20], ['s07b-hem-closed', 25, 40]]) {
  const x = run(part('tests/parts', name), setOf('dc01', 1e5)), op = x.plan.win.detail.ops.find(o => o.flatten), b = op.items[0], hem = x.res.brake.find(q => q.bend === b.bend), say = x.res.issues.find(i => i.code === 'hem').detail, ways = t => evaluate(part('tests/parts', name).an, part('tests/parts', name).base, setOf('dc01', 1e5, { mods: [{ type: 'thickness', t }] })).opts.list;
  const per = b.F / 9.81 / b.len * 1000; T.ok(`${name}: ${lo} to ${hi} t a metre in the die`, per >= lo && per <= hi, per.toFixed(1)); T.ok(`${name}: the same force on the press brake`, Math.abs(hem.F - b.F) < 0.01, `${hem.F} and ${b.F}`); T.ok(`${name}: the finding says it`, say.includes(`about ${Math.round(b.F)} kN`), say);
  if (hi === 40) for (const [t, ok] of [[2, true], [4, false]]) T.same(`${name}, ${t} mm: a press brake ${ok ? 'closes it' : 'cannot press it flat'}`, ways(t).filter(o => ['laser', 'turret', 'compound'].includes(o.id)).map(o => !o.no.some(w => w.startsWith('closing the hem'))), [ok, ok, ok]);
}

// ---------- the rule book is complete ----------
// codes in the source: written out, passed on by the reader, and those of a formed shape beside something
const src = ['checks.js', 'drawn.js', 'tolerance.js'].map(f => fs.readFileSync(path.join(root, 'app/js', f), 'utf8')).join('\n'), reader = fs.readFileSync(path.join(root, 'app/js/sheet.js'), 'utf8'), codes = new Set([...[...src.matchAll(/code: '([a-z-]+)'/g)].map(m => m[1]), ...[...src.matchAll(/code: hb\.crosses \? '([a-z-]+)' : '([a-z-]+)'/g)].flatMap(m => [m[1], m[2]]), ...[...reader.matchAll(/warnings\.push\(\{ code: '([a-z-]+)'/g)].map(m => m[1])]);
for (const kind of [...src.matchAll(/near\('([a-z]+)'/g)].map(m => m[1])) for (const [, end] of src.matchAll(/code: code \+ '(-[a-z]+)'/g)) if (!(kind === 'lance' && end === '-hole')) codes.add(kind + end); codes.delete('springback-'); 
for (const c of codes) T.ok(`${c} is in the rule book`, ruleOf(c)); const listed = RULES.flatMap(r => r.codes); for (const c of listed) T.ok(`the rule book's ${c} exists in the engine`, codes.has(c)); T.same('no code is listed twice', listed.length, new Set(listed).size);
for (const r of RULES) T.ok(`${r.name} has a limit, a consequence and a source`, r.limit && r.broken && sourceOf(r)); T.ok('every group says what it is about', RULEBOOK.every(g => g.group && g.say && g.rules.length));

// ---------- a part of the test set reaches every rule ----------
for (const c of [...PARTS, ...SAMPLES]) for (const [mat, V] of [[c.mat, c.volume], [c.mat, 200], ['dp800', 1e5], ['s700mc', 1e5], ['ss4310', 1e5]]) look(c.dir, c.name, mat, V);
// a strip that is worked out can leave a bend along the grain
for (const i of run(part('samples', 'tray'), setOf('ss304', 1e5)).res.issues) if (!seen.has(i.code)) seen.set(i.code, new Set([i.src]));
// a tolerance and a dimension that is not in the model, and a title block
look('tests/parts', 't02-bracket-too-tight', 'dc01', 5e4); look('tests/parts', '14-good-bracket', 'dc01', 5e4, { general: 'm' });
const reached = r => r.codes.some(c => seen.has(c)); for (const r of RULES) T.ok(`${r.name} (${r.codes.join(', ')}) is reached by a part`, reached(r));
// the source beside a finding is the source in the rule book
for (const [code, L] of seen) { const r = ruleOf(code); if (r) for (const s of L) T.ok(`${code} names the source of its rule`, s.split('. ').every(q => sourceOf(r).includes(q)), s); }
console.log(`${RULES.length} rules with ${listed.length} findings, ${seen.size} of them reached`); T.end();
