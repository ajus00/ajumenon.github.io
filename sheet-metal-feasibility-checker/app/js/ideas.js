// What would make the part cheaper: another grade, for a cup one that needs fewer draws, a stronger grade in thinner
// sheet, the changes this app only advises, a wider tolerance of the angles, flanges that stop short of a corner so that
// a progressive die can bend them, and a larger volume. Every idea is calculated in full, on top of the changes that are necessary anyway. It stays only
// when it costs less and brings no new finding.
import { applyMods, measure, STD_T } from './rules.js';
import { evaluate, acceptAll, planTooling, flatMods } from './pipeline.js';
import { planStrip } from './layout.js';
import { DEFAULT_RATES } from './process.js';
import { weeks } from './cost.js';
import { drivers } from './explain.js';
import { between } from './money.js';
import * as Mt from './materials.js';
import { fmtN as f } from './tooling.js';

const LEAST = 0.02, MOST = 5; // what an idea has to save to be worth a question, as a share of the price, and how many are shown
const GAPS = [2, 3, 4, 5, 6, 8, 10, 12, 15]; // mm between the end of a flange and the corner
const FAR = 2.5; // thinner sheet that bends more than this many times as far is not worth a question
const weight = r => r.answer.must.length * 10 + r.answer.ask.length, count = v => v.toLocaleString('en'), list = L => (L.length > 1 ? `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}` : `${L[0]}`);
const toolsOf = o => between(o.tool * o.range.tool[0], o.tool * o.range.tool[1], true);

// grades that are sold in this thickness
export const gradesFor = r => Mt.allMaterials().filter(m => m.id !== r.mat.id && (!m.range || (r.t >= m.range[0] - 1e-6 && r.t <= m.range[1] + 1e-6)));
const near = (a, b) => a.group === b.group || (['steel', 'ahss'].includes(a.group) && ['steel', 'ahss'].includes(b.group));
// The thinnest stock sheet of a stronger grade that is still as strong in bending: yield strength × thickness² must not
// fall. Stiffness goes with thickness³, so the part gets softer; far: how many times as far it bends under the same load
function thinner(g, m, t) { const s = STD_T.find(x => x >= t * Math.sqrt(m.Rp / g.Rp) - 1e-6); return s < t - 0.01 && (!g.range || (s >= g.range[0] - 1e-6 && s <= g.range[1] + 1e-6)) ? { t: s, far: (m.E * t ** 3) / (g.E * s ** 3), light: 1 - (g.rho * s) / (m.rho * t) } : null; }

// Prices are compared only between ways that work for this part once its strip is designed, and always as the quick
// estimate from before that: a designed strip on one side only would look like a saving.
const waysOf = res => { const w = res.plan && res.plan.win; return new Set(res.opts.list.filter(o => o.ok && !(o.id === 'prog' && w && (w.brake || w.press2))).map(o => o.id)); };
const leastOf = (r, ways, V) => Math.min(...r.opts.list.filter(o => o.ok && ways.has(o.id)).map(o => o.unit(V)));

// What the part costs in every other grade sold in this thickness, against the chosen one: 0.2 is 20 % more. A
// generator, like ideas(); it returns a Map from the id of the grade to that number, or to null where no way works.
export function* inGrades(an, base, set, res) {
  const out = new Map(); if (!res || !res.ok || res.stop || !res.opts) return out; const ways = waysOf(res), mods = flatMods(set.mods || []).filter(m => m.type !== 'material'), at = id => { const r = evaluate(an, base, { ...set, matId: id, mods }), u = r.stop || !r.opts ? Infinity : leastOf(r, ways, set.volume); return isFinite(u) ? u : null; };
  const now = at(res.mat.id); yield; for (const g of gradesFor(res)) { const u = at(g.id); out.set(g.id, now && u ? u / now - 1 : null); yield; } return out;
}

// res: the part as it is shown now, with its strip. draw: designs the die set, so that a price rests on real plates.
// A generator: it stops after every calculation, so a page stays usable; the ideas are what it returns in the end.
export function* ideas(an, base, set, res, draw = null) {
  if (!res || !res.ok || res.stop || !res.rec || !res.rec.chosen) return [];
  const V = set.volume, had = flatMods(set.mods || []), need = res.answer.must.length ? acceptAll(an, base, set, had.map(mod => ({ mod }))) : null, mods = need ? flatMods(need.changes.map(c => c.mod)) : had; yield;
  const r0 = evaluate(an, base, { ...set, mods }); if (r0.stop || !r0.rec || !r0.rec.best) return []; const was = weight(r0), out = []; yield;
  const ways = waysOf(res), least = r => leastOf(r, ways, V), now = least(r0), m = res.mat, jobs = [];
  if (m.group !== 'copper') for (const g of gradesFor(res)) // a copper alloy is chosen for what it conducts or how it springs
    if (near(g, m) && g.price < m.price && g.Rp >= m.Rp * 0.98 && (g.cor || 0) >= (m.cor || 0)) jobs.push({ label: `${g.short} instead of ${m.short}`, why: g.Rm < m.Rm * 0.98 ? `Yield strength ${g.Rp} against ${m.Rp} MPa, but tensile strength only ${g.Rm} against ${m.Rm}. Ask R&D whether that is enough, and who supplies it in ${f(res.t, 2)} mm.` : `At least as strong (${g.Rp} against ${m.Rp} MPa)${m.cor ? ' and as good against rust' : ''}. Ask who supplies it in ${f(res.t, 2)} mm.`, set: { matId: g.id }, act: { grade: g.id } });
  const cup = res.ctx.draw; if (cup) for (const g of gradesFor(res)) if (g.group === m.group && g.Rp < m.Rp * 0.98 && (g.cor || 0) >= (m.cor || 0)) { const k = Mt.drawPlan(g, res.t, cup.Dblank, cup.d).stages.length; if (k < cup.stages.length) jobs.push({ label: `${g.short} instead of ${m.short}`, why: `A deep-drawing grade: ${k === 1 ? 'one draw' : `${k} draws`} instead of ${cup.stages.length}. It is softer (yields at ${g.Rp} instead of ${m.Rp} MPa), so ask R&D whether the cup stays strong enough.`, set: { matId: g.id }, act: { grade: g.id }, kind: 'draw' }); }
  for (const i of res.issues) if (i.sev === 'minor') for (const x of (i.fixes || []).filter(x => x.mod && !x.add).slice(0, 1)) jobs.push({ label: x.label, why: `${i.title}.`, mod: x.mod, act: { issue: i.id } });
  if (base && m.group !== 'copper') for (const g of Mt.allMaterials()) { const q = g !== m && near(g, m) && (g.cor || 0) >= (m.cor || 0) ? thinner(g, m, res.t) : null; if (q && q.far <= FAR) jobs.push({ label: `${g.short}, ${f(q.t, 2)} mm, instead of ${m.short}, ${f(res.t, 2)} mm`, why: `As strong in bending and ${f(q.light * 100, 0)} % lighter, but it bends ${f(q.far)} times as far under the same load. Ask R&D whether stiffness counts.`, set: { matId: g.id }, mod: { type: 'thickness', t: q.t }, kind: 'thin' }); }
  for (const { set: more, mod, ...job } of jobs) {
    try { const x = evaluate(an, base, { ...set, ...more, mods: mod ? [...mods, ...flatMods(mod)] : mods }); if (!x.stop && x.opts && weight(x) <= was) { const save = now - least(x); if (save > LEAST * now) out.push({ ...job, save }); } } catch (e) { console.warn(e); } yield;
  }
  for (const k of ['thin', 'draw']) for (const x of out.filter(x => x.kind === k).sort((a, b) => b.save - a.save).slice(1)) out.splice(out.indexOf(x), 1); // one of each is enough
  const c = yield* corners(an, base, set, res, mods, was, need && need.res, draw); if (c) out.push(c); const w = looser(res, set, (need ? need.res : res).issues); if (w) out.push(w);
  out.sort((x, y) => y.save - x.save).splice(MOST - 1);
  const o = res.rec.chosen.o, twice = Math.min(...res.opts.list.filter(x => x.ok).map(x => x.unit(2 * V))), one = o.unit(V); if (one - twice > 0.05 * one) out.push({ label: `${count(2 * V)} parts a year instead of ${count(V)}`, why: 'More parts pay for the tool.', save: one - twice });
  return out;
}

// Overbending alone leaves a spread of the angle. Where the drawing allows it, the station that hits the bends again can
// go. issues: with the necessary changes made. Only for a spread that is worth a question, and never for a radius that
// needs the second hit to fill.
function looser(res, set, issues) {
  const L = res.plan, o = res.rec.chosen.o, S = issues.filter(i => i.code === 'springback' && i.angles); if (o.id !== 'prog' || !L || !L.win || L.win.detail.flat || !S.length || issues.some(i => i.code === 'bend-sharp')) return null;
  const free = Math.max(...S.map(i => i.angles.free)), held = Math.max(...S.map(i => i.angles.held)), hit = drivers(L, set).find(x => x[0] === 'The restrike'); if (!hit || free > 2 || free <= held || (set.tol || []).some(q => q.kind === 'angle' && q.tol < free) || hit[1] < LEAST * o.unit(set.volume)) return null;
  return { label: `±${f(free)}° on the angles instead of ±${f(held)}°`, save: hit[1], why: `Overbending alone holds ±${f(free)}°, so the restrike station falls away. Ask R&D which angles have to be tighter.`, kind: 'angle' };
}

// Flanges that meet at a closed corner: the one that is bent first stands in the way of the tool for the next one, so no
// progressive die can make both. When the later flanges stop short of the corner, their tools pass. The smallest gap that
// does it and breaks no rule is taken.
function* corners(an, base, set, res, mods, was, fixed, draw) {
  const L = res.plan; if (!base || !L || !L.scan || (L.win && !L.win.detail.flat)) return null; const first = Object.values(L.scan).flat().filter(c => c.way).sort((a, b) => a.est - b.est)[0]; if (!first) return null;
  const ctx = { t: res.t, kOverride: res.ctx.kOverride }, own = (res.ctx.own && res.ctx.own[res.mat.id]) || null, at = { type: first.type, deg: first.deg, only: true };
  const lay = M => { const design = applyMods(base, M, ctx); return planStrip({ design, meas: measure(design, ctx), mat: res.mat, t: res.t, volume: set.volume, rates: { ...DEFAULT_RATES, ...(set.rates || {}) }, pick: at, presses: res.ctx.presses, own }).scan[at.type][0]; };
  // the end of a bend that lies at the flange in the way
  const endAt = ({ stands, tool }) => { const s = res.design.bends.find(b => b.id === stands), b = res.design.bends.find(x => x.id === tool), d = p => Math.min(...s.entry.map(q => Math.hypot(p[0] - q[0], p[1] - q[1]))); return s && b ? { bend: tool, end: d(b.entry[0]) <= d(b.entry[1]) ? 0 : 1 } : null; };
  for (const by of GAPS) {
    if (by < res.t) continue; const cuts = []; let way = first.way, fits = false;
    while (way && cuts.length < 12) { const e = endAt(way); if (!e || cuts.some(q => q.bend === e.bend && q.end === e.end)) break; cuts.push({ type: 'stopShort', ...e, by }); const c = lay([...mods, ...cuts]); yield; fits = !!(c && c.ok && c.detail); way = fits || !c ? null : c.way; }
    if (!fits) continue; const r = evaluate(an, base, { ...set, mods: [...mods, ...cuts] }); yield; if (r.stop || weight(r) > was) continue;
    planTooling(r, set); yield; const die = r.opts.list.find(o => o.id === 'prog'), w = r.plan.win; if (!die.ok || !w || w.detail.flat) continue; planTooling(r, set, { type: w.type, deg: w.deg, only: true }, draw); yield; if (!die.ok) continue;
    const then = fixed || res; if (fixed) { planTooling(fixed, set, null, draw); yield; } const old = then.rec.best, save = old.unit - die.unit(set.volume); if (weight(r) > was || save < LEAST * old.unit) return null;
    const ids = [...new Set(cuts.map(q => q.bend))].sort((x, y) => x - y), long = ids.map(id => res.design.bends.find(b => b.id === id).length), short = ids.map((id, k) => long[k] - by * cuts.filter(q => q.bend === id).length), same = long.every((v, k) => Math.abs(v - long[0]) < 0.05 && Math.abs(short[k] - short[0]) < 0.05), n = ids.length;
    const label = `Stop ${n > 1 ? `${n} flanges` : 'one flange'} ${f(by)} mm before the corner${cuts.length > 1 ? 's' : ''}`, cad = same ? { what: `Length of the flange${n > 1 ? 's' : ''} at bend${n > 1 ? 's' : ''} ${list(ids.map(i => i + 1))}`, now: long[0], need: short[0], most: true } : { what: 'Gap between the end of the flange and the corner', now: 0, need: by };
    return { label, save, why: `As drawn, the flange of bend ${first.way.stands + 1} stands in the way of the tool for bend ${first.way.tool + 1}. With this gap a progressive die can make every bend: tools for ${toolsOf(die)} instead of ${toolsOf(old.o)}, first parts in ${weeks(die.weeks)}.`, act: { change: { label, mod: cuts, code: 'corner-gap', sev: 'minor', title: 'A progressive die can make every bend', cad, free: null, where: { bend: ids[0] }, src: 'The strip search of this app' } } };
  }
  return null;
}
