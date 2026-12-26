// Does every part of the fixed test set get the right answer, for the right reason, at a price that adds up?
//   node tests/js/answers.mjs [part,part]
import { PARTS, SAMPLES } from './cases.mjs';
import { BROKEN, Report, accepted, only, open, run, setOf, texts } from './lib.mjs';
import { proveStrip } from '../../app/js/proof.js';
import { refold } from '../../app/js/analyse.js';

const T = new Report('answers'), pick = only(), HARD = ['critical', 'major', 'ask'], codes = r => [...new Set(r.issues.filter(i => HARD.includes(i.sev)).map(i => i.code))].sort();
// models whose flat pattern cannot match: a corner without a radius, equal radii inside and outside, two thicknesses
// advice without a dimension or a button says in words what to do
const IN_WORDS = { springback: /If ±[\d.]+° is enough on the drawing/, grain: /Do not fix the grain direction on the drawing/, 'draw-stages': /mm lower takes|A wider cup needs fewer/ };
const UNLIKE = ['06-no-radius', '07-same-radius-in-and-out', '08-two-thicknesses'];

for (const c of [...SAMPLES, ...PARTS]) {
  if (pick && !pick.includes(c.name)) continue; const p = open(c.dir, c.name), a = run(p, setOf(c.mat, c.volume)), { res, plan } = a, A = res.answer, at = `${c.name} ${c.mat}`, best = res.rec && res.rec.best;
  T.same(`${at}, answer`, A.key, c.key); T.same(`${at}, what has to change`, codes(res), c.must.slice().sort()); T.same(`${at}, extra work`, A.adds.map(x => x.id).sort(), c.adds.slice().sort());
  for (const code of c.not || []) T.ok(`${at}, no ${code}`, !res.issues.some(i => i.code === code));
  T.ok(`${at}, cheapest process`, c.best ? best && c.best.includes(best.o.id) : !best, best ? best.o.id : 'none');

  // every statement says why and where it comes from, in whole sentences
  for (const i of res.issues) T.ok(`${at}, ${i.code} has a reason and a source`, i.title && i.because && i.detail != null && i.src);
  // whoever has to act can: a dimension, a change, or a question that can be passed on
  for (const i of res.issues.filter(i => HARD.includes(i.sev) && !i.stop)) T.ok(`${at}, ${i.code} says what to do`, (i.cad && i.cad.need != null) || (i.fixes || []).length || i.ask || i.code === 'die-check', i.title); if (res.route !== 'die') T.ok(`${at}, no restrike without a die`, !/restrike/.test(A.line), A.line);
  for (const i of res.issues.filter(i => i.sev === 'minor')) T.ok(`${at}, ${i.code} says what would be better`, (i.cad && i.cad.need != null) || (i.fixes || []).length || i.ask || (IN_WORDS[i.code] && IN_WORDS[i.code].test(i.detail)), `${i.title}: ${i.detail}`);
  const broken = texts([res.issues, A, plan && [plan.reasons, plan.cautions, plan.fail], a.die && [a.die.reasons, a.die.checks]]).filter(s => BROKEN.test(s)); T.ok(`${at}, texts are whole`, !broken.length, broken.slice(0, 3).join(' | '));
  T.ok(`${at}, says what it did not check and what is open`, A.unchecked.length > 0 && (res.stop || A.open.length > 0)); T.ok(`${at}, says how sure it is`, res.stop || (A.sure.level !== 'none' && A.sure.why.length > 0));

  // no price and no die for a part that the app does not understand
  if (res.stop) { T.ok(`${at}, no price without an answer`, !best && !plan); } else {
    for (const o of res.opts.list.filter(q => q.ok)) { const V = c.volume, u = o.unit(V), tool = u - o.piece(V); T.ok(`${at}, ${o.id}: price adds up`, u > 0 && Math.abs(tool - o.tool / V / 5) < 1e-9 * Math.max(1, u), `${u} = ${o.piece(V)} + ${o.tool} / 5 / ${V}`); T.ok(`${at}, ${o.id}: range holds the price`, o.range.part[0] <= 1 && o.range.part[1] >= 1 && o.range.tool[0] <= 1 && o.range.tool[1] >= 1 && o.range.why.length > 0, JSON.stringify(o.range)); T.ok(`${at}, ${o.id}: lead time`, o.weeks[0] > 0 && o.weeks[1] >= o.weeks[0]); }
    // one list of reasons, used everywhere: what is refused in one place is not offered or drawn in another
    const cuts = res.opts.list.filter(o => ['compound', 'line', 'transfer', 'draw-single'].includes(o.id)), tooBig = o => o.why.some(w => /a blanking die takes|one blanking die takes/.test(w)), prog = res.opts.list.find(o => o.id === 'prog');
    T.ok(`${at}, the same limits for every blanking die`, cuts.every(o => tooBig(o) === tooBig(cuts[0]) || (o.id === 'transfer' && /mm a transfer die takes/.test(o.why.join()))), cuts.map(o => `${o.id}: ${o.why.join('; ')}`).join(' | ')); T.ok(`${at}, a refused die is not drawn`, prog.ok || !plan || !plan.win || /^no press/.test(prog.why[0]), prog.why.join('; '));
    if (plan && plan.win) {
      const k = plan.cost, D = plan.win.detail; T.ok(`${at}, strip price adds up`, Math.abs(k.mat + k.press + k.setup + k.die + k.after - k.total) < 1e-9); T.ok(`${at}, die price adds up`, Math.abs(k.lines.reduce((s, l) => s + l.v, 0) - k.tool) < 1e-6 && k.lines.every(l => l.how));
      T.ok(`${at}, the cuts free the whole part`, D.proof && D.proof.ok); T.ok(`${at}, no layout crashed`, !plan.crashed.length, plan.crashed.join('; '));
      // take one cut away: the proof has to notice it
      const cut = D.ops.find(o => ['notch', 'cutoff', 'blank', 'trim'].includes(o.kind) && o.polys.length); if (cut) { const less = { ...D, ops: D.ops.filter(o => o !== cut) }; let fails = false; try { fails = !proveStrip(less, plan.part, D.cup ? res.ctx.draw.holes : plan.part.holes).ok; } catch { fails = true; } T.ok(`${at}, a strip without ${cut.name} is refused`, fails); }
    }
  }
  // the flat pattern folds back into the model
  if (p.base && res.ok && !res.ctx.draw) { const f = refold(p.base, p.an, p.body.mesh), good = f && f.gap < 0.05 && Math.abs(f.vol) < (f.simple ? 0.08 : 0.01); T.ok(`${at}, the flat pattern folds back into the part`, UNLIKE.includes(c.name) ? !good : good, JSON.stringify(f)); }

  // accept every necessary change
  const b = accepted(p, setOf(c.mat, c.volume)); T.same(`${at}, answer after all changes`, b.res.answer.key, c.after); T.ok(`${at}, no change twice`, new Set(b.changes.map(x => JSON.stringify(x.mod))).size === b.changes.length);
  if (b.plan && b.plan.win) T.ok(`${at}, strip after all changes`, b.plan.win.detail.proof.ok);
  if (res.ok && b.res.ok && res.meas.holes.length) {
    // openings that no change names keep their size and their distance to each other; equal holes move together or not at all
    const holesOf = L => new Set(L.flatMap(x => [].concat(x.mod)).map(m => m.hole).filter(Boolean)), named = holesOf(b.changes), apart = holesOf(b.changes.filter(x => x.code === 'hole-hole')), before = new Map(res.meas.holes.map(h => [h.id, h])), now = new Map(b.res.meas.holes.map(h => [h.id, h])), L = [...before.keys()].filter(id => now.has(id)), far = (M, i, j) => Math.hypot(M.get(i).c[0] - M.get(j).c[0], M.get(i).c[1] - M.get(j).c[1]);
    for (const id of L) if (!named.has(id)) T.ok(`${at}, opening ${id} keeps its size`, Math.abs(before.get(id).w - now.get(id).w) < 1e-6 && Math.abs(before.get(id).l - now.get(id).l) < 1e-6);
    for (const i of L) for (const j of L) { const x = before.get(i), y = before.get(j); if (i >= j || x.face !== y.face || apart.has(i) || apart.has(j)) continue; const twins = x.type === 'round' && y.type === 'round' && Math.abs(x.d - y.d) < 1e-6; if (twins || (!named.has(i) && !named.has(j))) T.ok(`${at}, ${i} to ${j} stays ${far(before, i, j).toFixed(2)} mm`, Math.abs(far(before, i, j) - far(now, i, j)) < 1e-6, `now ${far(now, i, j).toFixed(2)}`); }
    const locked = accepted(p, setOf(c.mat, c.volume, { locked: L })); T.ok(`${at}, locked openings are not touched`, !locked.changes.flatMap(x => [].concat(x.mod)).some(m => ['moveHole', 'resizeHole'].includes(m.type)));
  }
  console.log(`${at}: ${A.title}${b.changes.length ? `; after ${b.changes.map(x => x.label).join(', ')}: ${b.res.answer.title}` : ''}`);
}

T.end();
