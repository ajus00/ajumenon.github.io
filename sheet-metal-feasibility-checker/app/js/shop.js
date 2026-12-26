// What a shop knows about itself: currency, hourly rates, tool prices, presses, grades, measured springback, limits, punch
// and V-die sizes, and the tolerances it holds. It replaces the starting values of this app, stays in this browser, and
// can be saved to a file for a colleague. No page elements here.
import * as Mt from './materials.js';
import { PRESSES } from './press.js';
import { DEFAULT_RATES } from './process.js';
import { CURRENCY, cash, setMoney } from './money.js';
import { priceItems, setPrices } from './cost.js';
import { LIMITS, SIZES, limitRows, setLimits, sizeRows } from './limits.js';
import { PAIRS, MACHINES, holdRows, setHold, startHold } from './tolerance.js';
import { figure as f } from './words.js';

export const SHOP0 = () => ({ v: 1, currency: 'USD', fx: null, years: 5, rates: {}, prices: {}, presses: [], materials: [], spring: {}, limits: {}, sizes: {}, hold: {} });
// hourly rates a user can set, in dollars inside the app; press rates belong to the presses
export const RATES = [['laser', 'Laser cutting machine'], ['turret', 'Punching machine'], ['brake', 'Press brake'], ['smallPress', 'Small press, fed by hand'], ['deburr', 'Deburring'], ['roll', 'Roll forming line'], ['fine', 'Fine blanking press']];

const num = (x, lo, hi) => { const v = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : x; return Number.isFinite(v) && v >= lo && v <= hi ? v : null; };
// several numbers, from a list or from typed text; sorted, each once
const many = (x, lo, hi, most = 200) => [...new Set((Array.isArray(x) ? x : String(x ?? '').split(/[;\s]+/)).map(v => num(v, lo, hi)).filter(v => v != null))].sort((a, b) => a - b).slice(0, most);
const text = (x, max = 60) => String(x ?? '').replace(/[<>]/g, '').trim().slice(0, max);
// a press as the list needs it, or null when a number is missing. d: height above the bottom where the full force starts
export function readPress(p, i = 0) {
  if (!p) return null; const t = num(p.t, 1, 5000), L = num(p.L, 100, 10000), W = num(p.W, 100, 5000), H = num(p.H, 50, 3000), S = num(p.S, 5, 1500), a = num(p.spm?.[0], 1, 3000), b = num(p.spm?.[1], 1, 3000); if ([t, L, W, H, S, a, b].includes(null)) return null;
  return { id: `own-${i}-${text(p.name, 24) || t}`, name: text(p.name, 40) || `${t} t`, t, L, W, H, S, spm: [Math.min(a, b), Math.max(a, b)], d: num(p.d, 0.5, 60) ?? Math.min(7, 2 + t / 40), rate: num(p.rate, 1, 5000), fast: !!p.fast, src: 'own', mine: true };
}
// a grade: a known one with the numbers the user has measured or read from the certificate
export function readGrade(m, i = 0) {
  if (!m || !text(m.short, 30)) return null; const like = Mt.MATERIALS.find(x => x.id === m.like) || Mt.MATERIALS[0], q = { id: m.id && /^own-/.test(m.id) ? text(m.id, 40) : `own-${Date.now().toString(36)}${i}`, like: like.id, short: text(m.short, 30), name: text(m.name, 60) || text(m.short, 30) }, set = (k, lo, hi) => { const v = num(m[k], lo, hi); if (v != null) q[k] = v; };
  set('Rp', 20, 2500); set('Rm', 50, 2800); set('A', 0.01, 0.9); set('n', 0.02, 0.7); set('price', 0.05, 200); set('bend', 0, 20);
  // clear: cutting clearance on each side, as a share of the thickness. stock: the thicknesses the shop has
  // her: hole expansion after ISO 16630, 1 = 100 %
  set('clear', 0.005, 0.25); set('her', 0.02, 5); const stock = many(m.stock, 0.05, 25); if (stock.length) { q.stock = stock; q.range = [stock[0], stock[stock.length - 1]]; }
  // the smallest radius the user gives counts for every thickness and replaces the formula
  if (q.bend != null) { q.rmin = [[99, q.bend]]; q.RA = Math.max(like.RA, 50 / (q.bend + 1)); } return q;
}
export const readSpring = r => { const t = num(r?.t, 0.05, 30), R = num(r?.R, 0, 200), angle = num(r?.angle, 5, 180), vals = (Array.isArray(r?.vals) ? r.vals : String(r?.vals ?? '').split(/[;\s]+/)).map(v => num(v, 0.01, 40)).filter(v => v != null); return t == null || R == null || angle == null || !vals.length ? null : { t, R, angle, vals }; };
// one price as a number that makes sense: dollars, a share for the lines in %, strokes for the sharpening
export const readPrice = (k, x) => { const q = priceItems.find(p => p[0] === k); return !q ? null : num(x, k === 'grindEvery' ? 100 : 0, q[3] === '%' ? 3 : q[3] === '$' ? 1e6 : 1e8); };
// one limit: { must, better }, either of them or both
export function readLimit(id, x) {
  const q = LIMITS.find(p => p.id === id), out = {}; if (!q || !x || typeof x !== 'object') return null;
  for (const k of q.better == null ? ['must'] : ['must', 'better']) { const v = num(x[k], q.lo, q.hi); if (v != null) out[k] = v; } return Object.keys(out).length ? out : null;
}
// a size list, typed or from a file; what one machine holds, only where the app asks for it
export const readSizes = (id, x) => { const q = SIZES.find(p => p.id === id); return q ? many(x, q.lo, q.hi) : []; };
export const readHold = (pair, who, x) => (PAIRS.some(p => p.id === pair) && startHold(pair, who) != null ? num(x, 0.001, 20) : null);
// takes only what it knows from a file or from the browser's store
export function readShop(raw) {
  const s = SHOP0(); if (!raw || typeof raw !== 'object') return s; if (CURRENCY[raw.currency]) s.currency = raw.currency; s.fx = num(raw.fx, 1e-4, 1e5); s.years = num(raw.years, 0.5, 30) ?? 5;
  for (const [k] of RATES) { const v = num(raw.rates?.[k], 0.5, 5000); if (v != null) s.rates[k] = v; }
  for (const [k] of priceItems) { const v = readPrice(k, raw.prices?.[k]); if (v != null) s.prices[k] = v; } for (const q of LIMITS) { const v = readLimit(q.id, raw.limits?.[q.id]); if (v) s.limits[q.id] = v; } for (const q of SIZES) { const L = readSizes(q.id, raw.sizes?.[q.id]); if (L.length) s.sizes[q.id] = L; }
  for (const p of PAIRS) for (const [m] of MACHINES) { const v = readHold(p.id, m, raw.hold?.[p.id]?.[m]); if (v != null) (s.hold[p.id] = s.hold[p.id] || {})[m] = v; }
  s.presses = (Array.isArray(raw.presses) ? raw.presses : []).slice(0, 80).map(readPress).filter(Boolean); s.materials = (Array.isArray(raw.materials) ? raw.materials : []).slice(0, 60).map(readGrade).filter(Boolean);
  for (const [id, L] of Object.entries(raw.spring || {}).slice(0, 80)) { const q = (Array.isArray(L) ? L : []).slice(0, 30).map(readSpring).filter(Boolean); if (q.length) s.spring[text(id, 40)] = q; } return s;
}
// makes the data count: prices are shown in the shop's currency, its grades join the list. A currency without a rate stays in dollars.
export function useShop(s) {
  const own = s.currency !== 'USD' && s.fx; setMoney(own ? s.currency : 'USD', own ? s.fx : 1); Mt.setCustom(s.materials); setPrices(s.prices); setLimits(s.limits, s.sizes); setHold(s.hold);
  return { rates: { ...DEFAULT_RATES, ...s.rates, years: s.years, mine: [...Object.keys(s.rates), ...(s.presses.length && s.presses.every(p => p.rate != null) ? ['press'] : [])] }, presses: s.presses.length ? s.presses : null, own: Object.keys(s.spring).length ? s.spring : null };
}
export const standardPresses = () => PRESSES.map(p => ({ ...p, rate: null }));
// how much of the price is the user's own: shown beside it
export const ownParts = s => [Object.keys(s.rates).length ? 'rates' : null, Object.keys(s.prices).length ? 'tool prices' : null, s.presses.length ? 'presses' : null, s.materials.length ? 'grades' : null, Object.keys(s.spring).length ? 'springback' : null].filter(Boolean);
// one price in words: money, a share or a number
export const priceText = (q, v) => (q[3] === '$' ? cash(v) : q[3] === '%' ? `${f(v * 100, 1)} %` : v.toLocaleString('en'));
// every own number beside the starting value it replaces, for the report and the data file: { name, rows: [name, own, before] }
export function ownRows(s) {
  const grade = m => { const g = Mt.byId(m.like), L = [['Rp', 'yield', v => `${f(v, 0)} MPa`], ['Rm', 'tensile', v => `${f(v, 0)} MPa`], ['bend', 'smallest radius', v => `${f(v, 2)} t`], ['clear', 'cutting clearance', v => `${f(v * 100, 1)} % of t`], ['her', 'hole expansion', v => `${f(v * 100, 0)} %`], ['price', 'price', v => `${cash(v)} a kg`], ['stock', 'in stock', v => `${v.map(x => f(x, 2)).join(', ')} mm`]].filter(([k]) => m[k] != null), of = o => L.map(([k, t, w]) => (o[k] == null ? null : `${t} ${w(o[k])}`)).filter(Boolean).join('; '); return [m.short, of(m) || 'a name of its own', `${g.short}${of(g) ? `: ${of(g)}` : ''}`]; };
  return [
    { name: 'Cost of an hour', rows: RATES.filter(([k]) => s.rates[k] != null).map(([k, t]) => [t, cash(s.rates[k]), cash(DEFAULT_RATES[k])]) },
    { name: 'What a die costs', rows: priceItems.filter(q => s.prices[q[0]] != null).map(q => [q[1], priceText(q, s.prices[q[0]]), priceText(q, q[2])]) },
    { name: 'Presses', rows: s.presses.map(p => [p.name, `${f(p.t, 0)} t, table ${f(p.L, 0)} × ${f(p.W, 0)} mm, stroke ${f(p.S, 0)} mm${p.rate != null ? `, ${cash(p.rate)} an hour` : ''}`, 'the common sizes']) },
    { name: 'Grades', rows: s.materials.map(grade) },
    { name: 'Measured springback', rows: Object.entries(s.spring).flatMap(([id, L]) => L.map(x => [`${Mt.byId(id).short}, ${f(x.t, 2)} mm, R ${f(x.R, 2)}, ${f(x.angle, 0)}°`, x.vals.map(v => `${f(v, 2)}°`).join(', '), 'the band of the grade'])) },
    { name: 'Limits', rows: limitRows(s.limits) }, { name: 'Sizes in stock', rows: sizeRows(s.sizes) }, { name: 'Tolerances you hold', rows: holdRows(s.hold) },
  ].filter(g => g.rows.length);
}
export const shopFile = s => JSON.stringify({ app: 'sheet-metal-feasibility-checker', what: 'shop data; rates and prices in US dollars', ...s }, null, 2);
