// One call from analysis + settings to every result the app shows.
import * as Mt from './materials.js';
import { buildDesign, applyMods, afterPress, measure } from './rules.js';
import { runChecks, alongGrain } from './checks.js';
import { answerOf } from './answer.js';
import { drawSetup, drawnDesign } from './drawn.js';
import { optimiseStrip } from './strip.js';
import { summarise, brakePlan, processOptions, workOf, recommend, ownRates, DEFAULT_RATES, ROUTE } from './process.js';
import { planStrip, layoutCost, stripPart, typeName, tooThick, MAXW, MAXP, MAXT } from './layout.js';
import { choosePress, lacks } from './press.js';
import { spread, leadWeeks, afterCost } from './cost.js';
import { checkVal, dot, low } from './explain.js';
import { isHem } from './sheet.js';
import { tolerancesOf, tolIssues, tolTest, anglesAsked } from './tolerance.js';

const stripCache = new Map();
function stripKey(P, t, kind, pen) { let h = 0; for (const p of P) h = (h * 31 + Math.round(p[0] * 100) * 7 + Math.round(p[1] * 100)) | 0; return `${kind}|${P.length}|${h}|${t}|${pen}`; }
function cachedStrip(P, t, kind, opts, penKey) {
  const k = stripKey(P, t, kind, penKey); if (stripCache.has(k)) return stripCache.get(k);
  const r = optimiseStrip(P, opts); stripCache.set(k, r); if (stripCache.size > 60) stripCache.delete(stripCache.keys().next().value); return r;
}

// what the recogniser says the part is; only sheets that are flat or bent have a flat pattern to work with
export const kindOf = an => (!an.isSheet ? 'none' : an.model ? an.model.kind : an.drawnWalls && an.drawnWalls.length ? 'cup' : 'bent');
export function prepare(an) { return an.flat && ['flat', 'bent'].includes(kindOf(an)) ? buildDesign(an) : null; }
// a sheet this thin was probably drawn in inches and saved as millimetres
export const unitDoubt = an => (an.isSheet && an.t < 0.15 && an.t * 25.4 >= 0.3 && an.t * 25.4 <= 25 ? { name: an.unitName || 'millimetres' } : null);

// set: { matId, volume, mods, rates, presses, kOverride, locked: [hole ids], own: measured springback, process: what the user looks at, sure: material confirmed, unitOk }
export function evaluate(an, base, set) {
  const mods = (set.mods || []).flat().filter(Boolean), matMod = mods.filter(m => m.type === 'material').pop(), tMod = mods.filter(m => m.type === 'thickness').pop(), kind = kindOf(an), mat = Mt.byId(matMod ? matMod.id : set.matId), t = tMod ? tMod.t : an.t;
  const ctx = { t, mat, rdAngle: null, kOverride: set.kOverride ?? null, draw: null, rates: set.rates || null, presses: set.presses && set.presses.length ? set.presses : null, own: set.own || null, locked: new Set(set.locked || []), sure: set.sure !== false && !!set.sure, unitDoubt: set.unitOk ? null : unitDoubt(an), asked: new Map() }, res = { ok: false, ctx, mat, t, kind, set, an };
  // nothing to unfold: say what it is, and stop
  if (kind === 'none' || kind === 'drawn' || (!base && kind !== 'cup')) { const d = { an, bends: [], thick2: an.thick2, sharpBends: an.sharpBends, features: [] }; res.issues = runChecks(d, null, ctx); res.stop = true; res.answer = answerOf(res); return res; }
  if (kind === 'cup') { const over = { t }; for (const m of mods) if (m.type === 'drawR') over[m.which === 'punch' ? 'punchR' : 'dieR'] = m.R; ctx.draw = drawSetup(an, mat, over); res.design = { ...drawnDesign(an, ctx.draw), after: afterPress(an, mods) }; } else res.design = applyMods(base, mods, ctx);
  const design = res.design, meas = (res.meas = measure(design, ctx)); res.ok = true; ctx.asked = anglesAsked(res, set);
  // quick strips: the rolling direction runs along the strip; layouts that put tight bends along the grain pay a penalty,
  // a high one when the bend would crack there
  const outer = meas.shape.outer, lim = Mt.bendLimits(mat, t, true), least = Mt.bendLimits(mat, t, false).Rmin, risky = design.bends.filter(b => b.R < 2 * lim.Rmin + t && (!isHem(b.angle) || !Mt.folds(mat))), cracks = b => b.R >= least - 1e-6 && b.R < lim.Rmin - 1e-6, pen = deg => risky.reduce((s, b) => { const a = Math.atan2(b.dir[1], b.dir[0]) + deg * Math.PI / 180; return s + (Math.abs(Math.cos(a)) > Mt.ALONG ? (cracks(b) ? 0.5 : 0.04) : 0); }, 0), penKey = risky.map(b => b.id + (cracks(b) ? '!' : '')).join(',');
  const blank = cachedStrip(outer, t, 'blank', { bridge: Math.max(1.2 * t, 1), edge: Math.max(1.2 * t, 1), twoRow: true, rdPenalty: pen }, penKey), prog = cachedStrip(outer, t, 'prog', { bridge: Math.max(1.5 * t, 1.5), edge: Math.max(1.5 * t, 1.5), twoRow: false, carrier: Math.max(6, 4 * t + 4), rdPenalty: pen }, penKey);
  // the rolling direction in the flat pattern: of the strip, and of a blank that is cut by itself and can lie on the sheet any way round
  const rd = -blank.best.deg * Math.PI / 180; res.turn = { strip: rd, free: bestTurn(design, mat, t, rd) }; res.rd = rd; res.strips = { blank, prog }; res.part = design.bends.length || !ctx.draw ? stripPart(design, meas, t) : null; ctx.base = res.part ? res.part.base : null;
  res.S = summarise(an, design, meas, ctx, res.part); res.brake = brakePlan(res.S); price(res, set); return res;
}

// turned so that as few bends as possible run along the grain with a radius that is too tight for that
function bestTurn(design, mat, t, rd) {
  const par = Mt.bendLimits(mat, t, true).Rmin, per = Mt.bendLimits(mat, t, false).Rmin, B = design.bends.filter(b => (!isHem(b.angle) || !Mt.folds(mat)) && b.R >= per - 1e-6 && b.R < 1.5 * par), bad = a => B.filter(b => alongGrain(b, a)).reduce((s, b) => s + (b.R < par - 1e-6 ? 100 : 1), 0);
  return [0, 90, 45, -45].map(d => rd + d * Math.PI / 180).reduce((a, x) => (bad(x) < bad(a) ? x : a));
}
// the rules for one way of making the part; every way is checked once
const turnOf = (res, route) => (route === 'brake' ? res.turn.free : res.turn.strip);
function check(res, route, cut) { const k = `${route}|${cut}`; return res.checks.get(k) || res.checks.set(k, runChecks(res.design, res.meas, { ...res.ctx, route, cut, rdAngle: turnOf(res, route) })).get(k); }
function price(res, set) {
  res.checks = new Map(); const work = (route, cut) => workOf(check(res, route, cut)), first = work('die', 'die'); res.stop = first.stop;
  if (res.stop) { Object.assign(res, { issues: check(res, 'die', 'die'), opts: null, rec: null, plan: null }); res.answer = answerOf(res); return; }
  res.opts = processOptions(res.S, { strips: res.strips, est: quick(res, set, first), ctx: res.ctx, work, drill: res.design.drill.size, after: afterCost(res.design.after) }); settle(res, set);
}
// What fails in the die of the strip belongs in the answer, not only in the list of its checks. A punch that is too thin
// for its opening is a finding of the part already.
const THIN = new Set(['hole-small', 'gap-narrow', 'relief-small', 'web-narrow']);
function dieFails(res, o) {
  const S = o && o.id === 'prog' && res.plan && res.plan.die; if (!S) return []; const thin = res.issues.some(i => THIN.has(i.code) && i.sev !== 'info');
  return S.checks.filter(c => c.st === 'bad' && !(thin && ['buckle', 'press'].includes(c.id))).map((c, n) => { const k = c.why.indexOf('. ') + 1, first = k ? c.why.slice(0, k) : c.why, rest = k ? c.why.slice(k + 1) : ''; return { id: `die-check-${n}`, code: 'die-check', sev: 'ask', title: `The die fails one of its checks: ${low(c.name)}`, because: dot(first), detail: `${checkVal(c)}, ${dot(c.lim)}${rest ? ` ${rest}` : ''}`, src: `Checks of the die, calculated from the finished model: ${c.how}` }; });
}
// the process at this volume decides which rules count; then the answer
function settle(res, set) {
  res.rec = recommend(res.opts, set.volume, set.process || null); const o = res.rec.chosen ? res.rec.chosen.o : null, [route, cut] = o ? ROUTE[o.id] : ['die', 'die']; res.route = route; res.cut = cut; res.rd = turnOf(res, route); res.issues = check(res, route, cut);
  const more = dieFails(res, o); if (more.length) { const k = res.issues.findIndex(i => i.sev !== 'critical'), L = res.issues.slice(); L.splice(k < 0 ? L.length : k, 0, ...more); L.tests = res.issues.tests; res.issues = L; } tolerances(res); res.answer = answerOf(res);
}
// what the file or the user asks to be held: its findings stand after those of the shape
function tolerances(res) {
  res.tol = tolerancesOf(res); const T = tolIssues(res), q = tolTest(res.tol); if (!T.length && !q) return; const L = res.issues, k = L.findIndex(i => i.sev === 'minor' || i.sev === 'info'), at = k < 0 ? L.length : k;
  res.issues = [...L.slice(0, at), ...T.filter(i => i.sev !== 'info'), ...L.slice(at), ...T.filter(i => i.sev === 'info')]; res.issues.tests = [...(L.tests || []), ...(q ? [q] : [])];
}
// another way of making the same part, or another answer or tolerance: only the rules and the answer change
export function choose(res, set) {
  if (!res || !res.ok || res.stop || !res.opts) return res; const q = anglesAsked(res, set), key = m => JSON.stringify([...m]); res.set = set; if (key(q) !== key(res.ctx.asked)) { res.ctx.asked = q; res.checks = new Map(); } settle(res, set); return res;
}
// a progressive die before its strip is designed
function quick(res, set, W) {
  const { S, design, meas, mat, t, ctx, strips } = res, R = { ...DEFAULT_RATES, ...(set.rates || {}) }, q = strips.prog.best, cup = ctx.draw, part = res.part || stripPart(design, meas, t), mr = meas.minRect, forming = S.bends.length > 0 || !!cup, nSt = cup ? 5 + cup.stages.length : 2 + (forming ? 2 : 0) + S.groups.length + (W.strike.length ? 1 : 0) + (W.late.some(x => x.how === 'station') ? 1 : 0) + S.forms.length + 2 * S.hems, no = [];
  const c = layoutCost({ mat, t, rates: R, volume: set.volume, part, draw: cup, presses: ctx.presses, area: S.area, diag: Math.hypot(mr.w, mr.h), drill: 0, steps: design.steps || [] }, { p: q.p, W: q.W, out: 1, nSt, forming });
  if (q.W > MAXW) no.push(`the strip would be ${Math.round(q.W)} mm wide, the limit is ${MAXW} mm`); if (q.p > MAXP) no.push(`the pitch would be ${Math.round(q.p)} mm, the limit is ${MAXP} mm`); if (cup && !cup.flangeD) no.push('a cup without a flange leaves no edge to hold it on the strip'); if (t > MAXT) no.push(tooThick(t)); return { no, lines: c.lines, util: q.util, spm: c.spm, out: 1, rate: c.rate, nSt, kg: c.kg };
}

// the press that comes closest, and what it lacks
const noPress = q => { const p = q.rejected.slice().sort((a, b) => a.fails.length - b.fails.length || a.press.t - b.press.t)[0]; return p ? `no press in the list takes the die. The ${p.press.name} press comes closest, but ${lacks(p.fails)}` : 'there is no press in the list'; };

// The strip designed in full: every way of carrying the part is priced and the best one is worked out station by
// station. evaluate() keeps its quick estimate; here the progressive die takes over the numbers of the real strip.
// draw(plan): designs the die set for the chosen strip, so that its price rests on real plates and punches.
export function planTooling(res, set, pick = null, draw = null) {
  if (!res || !res.ok || res.stop) return null;
  const R = { ...DEFAULT_RATES, ...(set.rates || {}) }, args = { design: res.design, meas: res.meas, mat: res.mat, t: res.t, volume: set.volume, rates: R, draw: res.ctx.draw, pick, presses: res.ctx.presses, own: (res.ctx.own && res.ctx.own[res.mat.id]) || null }, L = planStrip(args), o = res.opts.list.find(x => x.id === 'prog'), w = L.win; res.plan = L; res.die = null;
  if (!w) Object.assign(o, { ok: false, no: [L.fail], why: [L.fail], quick: false });
  else {
    const D = w.detail; let c = w.cost, die = null, stage = 'strip';
    if (draw) { try { const T = draw(L); die = { kg: T.mass.all, pins: T.plungers, bed: T.press.bed, shut: T.press.shut, lift: T.lift, free: T.travel + T.lift + Math.max(0, ...D.wins.filter(q => q.up).map(q => q.h)) + res.t }; c = layoutCost(L.ctx, { p: w.p, W: w.W, out: w.out, D, forming: !D.flat, brake: w.brake ? L.ctx.strokes : 0, draws: w.press2 ? res.ctx.draw.stages.length : 0, die }); L.die = T; stage = 'die'; } catch (e) { L.dieFail = e.message; } }
    L.cost = c; L.press = choosePress(c.need, res.ctx.presses, +R.scale || 1); const P = L.press.best || L.press.force, big = L.press.best ? [] : [noPress(L.press)], n = D.N, parts = [{ name: 'Press', s: 60 / c.spm / w.out, rate: c.rate, what: `${Math.round(c.spm)} strokes a minute${w.out > 1 ? `, ${w.out} parts a stroke` : ''}` }];
    Object.assign(o, { ok: !big.length, no: big, why: big, name: 'Progressive die' + (w.brake ? ' and press brake' : w.press2 ? ' and draw dies' : ''), say: 'a progressive die' + (w.brake ? ' and a press brake' : w.press2 ? ' and draw dies' : ''), tools: [...c.lines, ...(c.dies ? [{ name: 'Draw dies and trimming die', v: c.dies, how: 'separate from the strip' }] : [])], tool: c.tool + c.dies, mat: c.mat, util: w.util, steps: parts, extra: c.after, cycle: c.press + c.after, setup: c.change, spm: c.spm, stations: n, quick: false, press: P ? P.press : null, kg: c.kg, second: c.second ? { n: c.second, by: c.by } : null, weeks: leadWeeks({ nSt: n + (w.press2 ? res.ctx.draw.stages.length + 2 : 0), cams: c.by === 'cam' ? c.second : 0, draws: res.ctx.draw ? res.ctx.draw.stages.length : 0, dies: w.press2 ? 2 : 1, kg: w.press2 ? null : c.kg }, res.mat), range: spread({ tool: c.tool, feats: res.S.forms.length, mat: res.mat, sure: res.ctx.sure, stage, rates: ownRates(R, w.brake ? 'compound' : 'prog', true) }), note: `${n} stations at about ${Math.round(c.spm)} strokes a minute${P ? ` on a ${P.press.t} t press` : ''}.` });
    // one grain direction and one flat face for every way with a strip: those of the strip
    res.turn.strip = (res.part && res.part.flip ? 1 : -1) * w.deg * Math.PI / 180; res.checks = new Map(); res.ctx.outside = new Set(D.second.map(x => x.hole)); res.ctx.loose = new Set(D.loose || []); res.ctx.last = new Set(D.carried || []); res.ctx.first = new Set(D.first || []);
  }
  settle(res, set); return L;
}

// ---------- accepting changes ----------
// findings that have to be solved and that a change of the design solves
export const canFix = res => res.issues.filter(i => (i.sev === 'critical' || i.sev === 'major') && (i.fixes || []).some(f => f.mod && !f.opt));
export const flatMods = m => [m].flat(3).filter(Boolean);
// agreed changes that leave the model as it is: free says why
const NOT_CAD = { pierceAfterForm: 'Nothing to change in CAD: the hole is made after bending.', drill: 'Nothing to change in CAD: the hole is drilled after the press.', mill: 'Nothing to change in CAD: it is milled after the press.', attach: 'Nothing to change in CAD: the piece is added after the press.', material: 'The STEP file does not carry the material. Change it on the drawing.', tolerance: 'The shape stays as it is. Write the wider tolerance on the drawing.', general: 'The shape stays as it is. Change the line in the title block.', restrike: 'Nothing to change in CAD: the die hits the bend a second time.', tolstep: 'Nothing to change in CAD: the die gets one more station.' };
export const notInCad = mod => { const L = flatMods(mod); return L.length && L.every(m => NOT_CAD[m.type]) ? NOT_CAD[L[0].type] : null; };
export const change = (i, f) => { const free = notInCad(f.mod); return { label: f.label, mod: f.mod, code: i.code, sev: i.sev, title: i.title, cad: free ? null : i.cad, free, where: i.where, src: i.src }; };
// accepts the first necessary change of every finding. Solving one can move another, so it looks again a few times.
export function acceptAll(an, base, set, changes = []) {
  const L = changes.slice(), run = () => evaluate(an, base, { ...set, mods: L.map(m => m.mod) }); let res = run();
  for (let k = 0; k < 4; k++) { const Q = canFix(res); if (!Q.length) break; const had = new Set(L.map(m => JSON.stringify(m.mod))), add = Q.map(i => change(i, i.fixes.find(f => f.mod && !f.opt))).filter(m => !had.has(JSON.stringify(m.mod))); if (!add.length) break; L.push(...add); res = run(); }
  return { changes: L, res };
}
export { typeName };
