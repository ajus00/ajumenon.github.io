// What a shop knows about itself: currency, hourly rates, presses, grades and measured springback. It replaces the
// starting values of this app, stays in this browser, and can be saved to a file for a colleague. No page elements here.
import * as Mt from './materials.js';
import { PRESSES } from './press.js';
import { DEFAULT_RATES } from './process.js';
import { CURRENCY, setMoney } from './money.js';

export const SHOP0 = () => ({ v: 1, currency: 'USD', fx: null, years: 5, rates: {}, presses: [], materials: [], spring: {} });
// hourly rates a user can set, in dollars inside the app; press rates belong to the presses
export const RATES = [['laser', 'Laser cutting machine'], ['turret', 'Punching machine'], ['brake', 'Press brake'], ['smallPress', 'Small press, fed by hand'], ['deburr', 'Deburring'], ['roll', 'Roll forming line'], ['fine', 'Fine blanking press']];

const num = (x, lo, hi) => { const v = typeof x === 'string' ? parseFloat(x.replace(',', '.')) : x; return Number.isFinite(v) && v >= lo && v <= hi ? v : null; };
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
  // the smallest radius the user gives counts for every thickness and replaces the formula
  if (q.bend != null) { q.rmin = [[99, q.bend]]; q.RA = Math.max(like.RA, 50 / (q.bend + 1)); } return q;
}
export const readSpring = r => { const t = num(r?.t, 0.05, 30), R = num(r?.R, 0, 200), angle = num(r?.angle, 5, 180), vals = (Array.isArray(r?.vals) ? r.vals : String(r?.vals ?? '').split(/[;\s]+/)).map(v => num(v, 0.01, 40)).filter(v => v != null); return t == null || R == null || angle == null || !vals.length ? null : { t, R, angle, vals }; };
// takes only what it knows from a file or from the browser's store
export function readShop(raw) {
  const s = SHOP0(); if (!raw || typeof raw !== 'object') return s; if (CURRENCY[raw.currency]) s.currency = raw.currency; s.fx = num(raw.fx, 1e-4, 1e5); s.years = num(raw.years, 0.5, 30) ?? 5;
  for (const [k] of RATES) { const v = num(raw.rates?.[k], 0.5, 5000); if (v != null) s.rates[k] = v; }
  s.presses = (Array.isArray(raw.presses) ? raw.presses : []).slice(0, 80).map(readPress).filter(Boolean); s.materials = (Array.isArray(raw.materials) ? raw.materials : []).slice(0, 60).map(readGrade).filter(Boolean);
  for (const [id, L] of Object.entries(raw.spring || {}).slice(0, 80)) { const q = (Array.isArray(L) ? L : []).slice(0, 30).map(readSpring).filter(Boolean); if (q.length) s.spring[text(id, 40)] = q; } return s;
}
// makes the data count: prices are shown in the shop's currency, its grades join the list. A currency without a rate stays in dollars.
export function useShop(s) {
  const own = s.currency !== 'USD' && s.fx; setMoney(own ? s.currency : 'USD', own ? s.fx : 1); Mt.setCustom(s.materials); return { rates: { ...DEFAULT_RATES, ...s.rates, years: s.years }, presses: s.presses.length ? s.presses : null, own: Object.keys(s.spring).length ? s.spring : null };
}
export const standardPresses = () => PRESSES.map(p => ({ ...p, rate: null }));
// how much of the shop is the user's own: shown beside the price
export const ownParts = s => [Object.keys(s.rates).length ? 'rates' : null, s.presses.length ? 'presses' : null, s.materials.length ? 'grades' : null, Object.keys(s.spring).length ? 'springback' : null].filter(Boolean);
export const shopFile = s => JSON.stringify({ app: 'sheet-metal-feasibility-checker', what: 'shop data; rates in US dollars', ...s }, null, 2);
