// Designs the strip and the die set of every part in every layout that works, and checks the result: every solid is
// closed, no two openings of a plate touch, no check of the die fails, every decision has its reason, the strip passes
// its own proof, and the STEP files read back with the same solids.
//   node tests/js/dies.mjs [part,part]
import { PARTS, SAMPLES } from './cases.mjs';
import { BROKEN, Report, only, open, setOf, texts } from './lib.mjs';
import { dieSet, evaluate, files, loadStep, planTooling } from '../../tools/engine.mjs';
import { G } from '../../app/js/geom2d.js';
import { figure } from '../../app/js/words.js';
import { pinPlan, pinCount } from '../../app/js/slugs.js';
import { loadLine, stationTable } from '../../app/js/explain.js';
import { stripShape } from '../../app/js/stations.js';

const T = new Report('dies'), pick = only();
// checks that fail and are meant to: the page says so in red, and another process or layout is cheaper for these parts
const HONEST = { 's02-tapped-bracket pair': ['Stripper springs'] };

// the loops of a flat face as 2D polygons, seen along its main axis
const loopsOf = F => { const z = F.surf.ax.z.map(Math.abs), k = z[2] >= z[0] && z[2] >= z[1] ? [0, 1] : z[1] >= z[0] ? [0, 2] : [1, 2]; return F.loops.map(l => l.pts.map(p => [p[k[0]], p[k[1]]])); };
// openings that meet each other or the outline: such a solid is not valid
function touching(S) {
  const out = [];
  for (const c of S.comps) for (const F of c.solid.faces) {
    if (F.surf.type !== 'plane' || F.loops.length < 2) continue; const L = loopsOf(F), B = L.map(q => G.bbox(q));
    for (let i = 1; i < L.length; i++) {
      if (!G.inside(L[i][0], L[0]) || G.polyPolyDist(L[i], L[0]).d < 0.02) out.push(c.name);
      for (let j = 1; j < i; j++) { if (Math.max(B[i].x0 - B[j].x1, B[j].x0 - B[i].x1, B[i].y0 - B[j].y1, B[j].y0 - B[i].y1) > 0.05) continue; if (G.inside(L[i][0], L[j]) || G.inside(L[j][0], L[i]) || G.polyPolyDist(L[i], L[j]).d < 0.02) out.push(c.name); }
    }
  }
  return [...new Set(out)];
}

// spring pins, the start of a new strip and the stock guides, checked without the code that placed them
const lines = []; let dies = 0;
function entry(L, S, at) {
  const D = L.win.detail, { p, W } = D, t = L.t, plan = pinPlan(D, L.mat, t), pins = plan.reduce((s, q) => s + q.pins.length, 0), made = S.comps.filter(q => q.std === 'GN 616').reduce((s, q) => s + q.at.length, 0), E = S.start, line = s => (L.cost.lines.find(l => l.name.startsWith(s)) || { how: '' }).how;
  T.same(`${at}: spring pins in the die, and in the plan of the strip`, [made, S.plungers], [pinCount(D, L.mat, t), made]); T.same(`${at}: spring pins in the table of stations`, stationTable(L, S).reduce((s, r) => s + +(/(\d+) spring pin/.exec(r.cells[6].t) || [0, 0])[1], 0), pins); T.ok(`${at}: and in the price`, made ? line('Spring pins').startsWith(`${made} × `) : !line('Spring pins'), line('Spring pins')); T.ok(`${at}: stock guides, stop and sensors in the price`, line('Stock guides and stop') && line('Sensors for feed, part-out and stripper'));
  // one station earlier the metal under every pin is still there. Cups change their shape between the stations, so they are left out
  if (!D.cup) { const Z = stripShape(D), g = Z.strip, miss = plan.flatMap(q => q.pins.map(z => [z.x + (q.o.st - 1) * p, z.y, q.o.name])).filter(z => z[0] > Z.x0 && !g.some(h => G.inside(z, h[0]) && !h.slice(1).some(k => G.inside(z, k)))); T.same(`${at}: metal under every spring pin`, miss.map(z => z[2]), []); }
  // the place of the front edge: no pilot hole cut open, a hole for the first pilot, and no better place in the whole pitch
  const open = x => D.pilots.some(q => Math.abs(((x - q.c[0]) % p + 1.5 * p) % p - p / 2) < q.d / 2 + t - 1e-6), side = x => E.at(x).cross.reduce((s, q) => s + q.kN * (q.half ? 2 : 1), 0), cost = x => Math.max(side(x - 0.3), side(x), side(x + 0.3)), all = Array.from({ length: 60 }, (_, i) => E.x + ((i + 0.5) / 60 - 0.5) * p).filter(x => !open(x)).map(cost), worst = Math.max(...all, cost(E.x));
  T.ok(`${at}: a new strip starts beside the pilot holes`, !open(E.x) && E.lo <= E.x + 1e-6 && E.x <= E.hi + 1e-6 && (E.after == null || E.after > 0), `${E.x}, room ${E.lo} to ${E.hi}`); T.ok(`${at}: in the place with the least force on one side`, cost(E.x) <= 1.1 * Math.min(...all) + 0.06 * worst + 0.1, `${cost(E.x)} kN, best ${Math.min(...all)}, worst ${worst}`); T.ok(`${at}: the worst place is not better`, E.kN <= E.most + 1e-6, `${E.kN} and ${E.most} kN`);
  if (!E.pin) lines.push(at); T.ok(`${at}: a stop pin in that place, or a line where no steel is left for one`, E.pin ? Math.abs(E.pin.x - E.pin.d / 2 + E.pin.feeds * p - E.x) < 1e-6 && E.pin.y > E.pin.d / 2 && E.pin.y < W - E.pin.d / 2 : S.checks.some(q => q.id === 'start' && q.st === 'warn' && q.why.includes('Engrave a line')), JSON.stringify(E.pin)); T.same(`${at}: two stock guides`, S.comps.filter(q => q.key.startsWith('rail')).length, 2); T.ok(`${at}: first good part`, E.good >= D.N && E.good <= D.N + 2, String(E.good));
}

for (const c of [...SAMPLES, ...PARTS]) {
  if (pick && !pick.includes(c.name)) continue; if (!c.best) continue; const p = open(c.dir, c.name), set = setOf(c.mat, c.volume), res = () => evaluate(p.an, p.base, set), first = planTooling(res(), set);
  if (!first.win) { T.ok(`${c.name} ${c.mat}: says why there is no strip`, !!first.fail); console.log(`${c.name} ${c.mat}: no strip. ${first.fail}`); continue; }
  for (const type of first.list.map(q => q.type)) {
    const L = planTooling(res(), set, type, dieSet), S = L.die, at = `${c.name} ${c.mat} ${type}`; if (!T.ok(`${at}: die`, !!S, L.dieFail || '')) continue; const D = L.win.detail;
    T.same(`${at}: layout`, L.win.type, type); T.ok(`${at}: strip proof`, D.proof.ok); T.same(`${at}: open solids`, [...new Set(S.comps.filter(q => q.solid.check().open).map(q => q.name))], []); T.same(`${at}: openings that touch`, touching(S), []);
    T.same(`${at}: failed checks`, S.checks.filter(q => q.st === 'bad' && !(HONEST[c.name] || HONEST[`${c.name} ${type}`] || []).includes(q.name)).map(q => `${q.name}: ${q.v} ${q.unit}, ${q.lim}`), []);
    T.ok(`${at}: the share of the press is the same in both places`, loadLine(L).includes(`That is ${figure(S.press.t / S.press.rated * 100, 0)} % of the ${S.press.name} press`), loadLine(L)); for (const x of S.press.fit.tests) T.ok(`${at}: press, ${x.name}: the numbers say the same as the verdict`, x.ok === (x.needs <= x.has + 1e-6) && (x.ok ? x.st !== 'bad' : x.st === 'bad'), `needs ${x.needs}, has ${x.has}, ${x.st}`); T.ok(`${at}: a press that passes has the stroke the die needs`, !S.press.ok || S.press.least <= S.press.S + 5, `${S.press.least} against ${S.press.S}`); T.ok(`${at}: every decision has a reason`, [...L.reasons, ...S.reasons].every(q => q.q && q.a && q.how)); T.ok(`${at}: every rule has a formula and a reason`, [...Object.values(D.rules), ...S.checks].every(q => q.how && q.why)); T.ok(`${at}: every part says why`, S.comps.every(q => q.why && q.why.length && q.why.every(w => w.name && w.how && w.why)));
    entry(L, S, at); dies++; const broken = texts([L.reasons, S.reasons, S.checks, D.stations, D.ops.map(o => [o.name, o.why, o.text]), S.comps.map(q => [q.name, q.size, q.why])]).filter(s => BROKEN.test(s)); T.ok(`${at}: texts are whole`, !broken.length, broken.slice(0, 2).join(' | '));
    if (type === first.win.type) for (const kind of ['strip', 'die']) { const step = files.fileOf(kind, `${c.name}.step`, { res: L.res || Object.assign(res(), { plan: L }), set, mods: [] }), comps = S.comps.filter(q => (q.grp === 'strip') || kind === 'die'), n = new Set(comps.map(q => q.solid)).size, got = loadStep(step.data).bodies.length; T.same(`${at}: solids in ${step.filename}`, got, n); }
    console.log(`${at}: ${D.N} stations, ${S.comps.reduce((s, q) => s + q.at.length, 0)} pieces, ${S.checks.filter(q => q.st === 'good').length} of ${S.checks.length} checks pass`);
  }
}
if (!pick) T.ok('nearly every die has room for the stop pin', lines.length <= 0.05 * dies, lines.join(', '));
T.end();
