// One call from analysis + settings to every result the app shows.
import * as Mt from './materials.js';
import { buildDesign, applyMods, measure, runChecks, verdict } from './rules.js';
import { drawSetup, drawnDesign } from './drawn.js';
import { optimiseStrip } from './strip.js';
import { summarise, stationPlan, forces, processOptions, recommend, DEFAULT_RATES } from './process.js';
import { planStrip } from './layout.js';
import { pressFor } from './tooling.js';

const stripCache = new Map();
function stripKey(P, t, kind, pen) { let h = 0; for (const p of P) h = (h * 31 + Math.round(p[0] * 100) * 7 + Math.round(p[1] * 100)) | 0; return `${kind}|${P.length}|${h}|${t}|${pen}`; }
function cachedStrip(P, t, kind, opts, penKey) {
  const k = stripKey(P, t, kind, penKey); if (stripCache.has(k)) return stripCache.get(k);
  const r = optimiseStrip(P, opts); stripCache.set(k, r); if (stripCache.size > 60) stripCache.delete(stripCache.keys().next().value); return r;
}

export function prepare(an) { return an.isSheet && an.flat && !(an.drawnWalls && an.drawnWalls.length) ? buildDesign(an) : null; }

export function evaluate(an, base, set) {
  const flat = (set.mods || []).flat().filter(Boolean);
  const matMod = flat.filter(m => m.type === 'material').pop();
  const tMod = flat.filter(m => m.type === 'thickness').pop();
  const mat = Mt.byId(matMod ? matMod.id : set.matId);
  const t = tMod ? tMod.t : an.t;
  const ctx = { t, mat, rdAngle: null, kOverride: set.kOverride ?? null, draw: null, rates: set.rates || null };
  if (!an.isSheet) { const issues = runChecks({ an }, null, ctx); return { ok: false, ctx, issues, verdict: verdict(issues) }; }
  let design;
  if (an.drawnWalls && an.drawnWalls.length) {
    const over = { t }; for (const m of flat) if (m.type === 'drawR') over[m.which === 'punch' ? 'punchR' : 'dieR'] = m.R;
    ctx.draw = drawSetup(an, mat, over); design = drawnDesign(an, ctx.draw);
  }
  else design = applyMods(base, flat, ctx);
  const meas = measure(design, ctx);
  // strips: rolling direction along the strip; penalise layouts that put tight bends along the grain
  const outer = meas.shape.outer;
  const lim = Mt.bendLimits(mat, t, true);
  const risky = design.bends.filter(b => b.R < 2 * lim.Rmin + t);
  const pen = deg => risky.reduce((s, b) => { const a = Math.atan2(b.dir[1], b.dir[0]) + deg * Math.PI / 180; return s + (Math.abs(Math.cos(a)) > 0.707 ? 0.04 : 0); }, 0);
  const penKey = risky.map(b => b.id).join(',');
  const blank = cachedStrip(outer, t, 'blank', { bridge: Math.max(1.2 * t, 1), edge: Math.max(1.2 * t, 1), twoRow: !design.bends.length || true, rdPenalty: pen }, penKey);
  const prog = cachedStrip(outer, t, 'prog', { bridge: Math.max(1.5 * t, 1.5), edge: Math.max(1.5 * t, 1.5), twoRow: false, carrier: Math.max(6, 4 * t + 4), rdPenalty: pen }, penKey);
  ctx.rdAngle = -blank.best.deg * Math.PI / 180;
  const issues = runChecks(design, meas, ctx);
  const ver = verdict(issues);
  const S = summarise(an, design, meas, ctx);
  const stations = stationPlan(S, design, meas, ctx);
  const frc = forces(S, design, meas, stations);
  const opts = processOptions(S, design, meas, { blank, prog }, stations, frc, { ...ctx, issues });
  const rec = recommend(opts, set.volume);
  return { ok: true, ctx, mat, t, design, meas, issues, verdict: ver, strips: { blank, prog }, S, stations, frc, opts, rec };
}

// The strip designed in full: every way of carrying the part is priced and the best one is worked out station by
// station. evaluate() keeps its quick estimate; here the progressive die takes over the numbers of the real strip.
export function planTooling(res, set, pick = null) {
  if (!res || !res.ok) return null;
  const L = planStrip({ design: res.design, meas: res.meas, mat: res.mat, t: res.t, volume: set.volume, rates: { ...DEFAULT_RATES, ...(set.rates || {}) }, draw: res.ctx.draw, pick }), o = res.opts.list.find(x => x.id === 'prog'), w = L.win;
  if (!w) { o.ok = false; o.why = [L.fail]; }
  else {
    const c = w.cost, rated = pressFor(w.detail.F.total), S = w.detail.N, big = o.why.filter(x => /draw too large/.test(x)); L.press = rated;
    Object.assign(o, { ok: !L.over && !big.length, why: L.over ? [L.over] : big, name: 'Progressive die' + (w.brake ? ' + press brake' : w.press2 ? ' + draw dies' : ''), tool: c.tool + c.dies, mat: c.mat, util: w.util, cycle: c.press + c.hand, setup: c.change, spm: c.spm, stations: S, note: `${S} stations at about ${Math.round(c.spm)} strokes/min on a ${rated} t press.` });
  }
  res.plan = L; res.rec = recommend(res.opts, set.volume); return L;
}
