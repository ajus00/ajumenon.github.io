// Shared by the tests: opens a part, runs it through the engine as the page does, and collects what went wrong.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { acceptAll, analyseBody, dieSet, evaluate, openStep, pickBody, planTooling } from '../../tools/engine.mjs';
import { ideas } from '../../app/js/ideas.js';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
export const names = dir => fs.readdirSync(path.join(root, dir)).filter(f => f.endsWith('.step')).map(f => f.replace(/\.step$/, '')).sort();
export function open(dir, name, k = 1) { const text = read(dir, `${name}.step`), file = openStep(text, k), body = analyseBody(file, pickBody(file)); return { name, text, file, body, an: body.an, base: body.base }; }
export const setOf = (matId, volume, more = {}) => ({ matId, volume, mods: [], ...more });
// the part through every step of the page: rules, strip, die
export function run(p, set) { const res = evaluate(p.an, p.base, set), plan = res.ok && !res.stop ? planTooling(res, set, null, dieSet) : null; return { ...p, set, res, plan, die: plan && plan.die }; }
export function accepted(p, set) { const x = acceptAll(p.an, p.base, set), full = { ...set, mods: x.changes.map(c => c.mod) }; return { ...run(p, full), changes: x.changes }; }
export function cheaper(r) { const L = ideas(r.an, r.base, r.set, r.res, dieSet); for (;;) { const q = L.next(); if (q.done) return q.value; } }

// one line for each thing that is not as it should be
export class Report {
  constructor(title) { this.title = title; this.n = 0; this.bad = []; }
  ok(what, good, why = '') { this.n++; if (!good) { this.bad.push(`${what}${why ? `: ${why}` : ''}`); console.log(`   FAIL ${what}${why ? `: ${why}` : ''}`); } return !!good; }
  same(what, got, want) { return this.ok(what, JSON.stringify(got) === JSON.stringify(want), `got ${JSON.stringify(got)}, expected ${JSON.stringify(want)}`); }
  near(what, got, want, tol = 0.01) { return this.ok(what, Math.abs(got - want) <= tol, `${got} instead of ${want}`); }
  end() { console.log(`${this.title}: ${this.n} checks, ${this.bad.length} failed`); process.exitCode = this.bad.length ? 1 : 0; return this.bad.length; }
}
// every text inside x that a person could read
export function texts(x, seen = new Set(), out = [], depth = 0) {
  if (typeof x === 'string') { out.push(x); return out; } if (!x || typeof x !== 'object' || seen.has(x) || depth > 7 || ArrayBuffer.isView(x)) return out; seen.add(x);
  for (const v of x instanceof Map ? x.values() : Array.isArray(x) || x instanceof Set ? x : Object.values(x)) texts(v, seen, out, depth + 1); return out;
}
export const BROKEN = /\b(undefined|NaN|null|Infinity)\b|\[object /;
export const only = () => (process.argv[2] ? process.argv[2].split(',') : null);

// ---------- saved pages and data files ----------
const VOID = new Set(['meta', 'br', 'img', 'hr', 'input', 'link', 'col', '?xml', '!doctype']);
// tags that are not closed, or closed in the wrong order
export function unbalanced(s) {
  const open = []; for (const m of s.replace(/<style[\s\S]*?<\/style>/g, '').matchAll(/<(\/?)([!?a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g)) { const tag = m[2].toLowerCase(); if (VOID.has(tag) || m[3].trim().endsWith('/')) continue; if (!m[1]) { open.push(tag); continue; } if (open.pop() !== tag) return `</${tag}> at ${m.index}`; }
  return open.length ? `<${open.pop()}> stays open` : '';
}
export const visible = s => s.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&');
// an amount that is there but is written as nothing: a part of 0.1 g has no mass of 0 g
export const nothing = s => { const m = /(^|[^\d.,–-])\$?0(\.0+)?\s(g|kg|kN)\b(?! a)|\$0(\.0+)?(?![\d.,])/.exec(s); return m ? s.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ') : ''; };
export const broken = s => { const m = BROKEN.exec(s); return m ? s.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ') : ''; };
// places in the data that hold nothing
export const nulls = (x, at = '', out = []) => { if (x === null) out.push(at.replace(/\.\d+/g, '')); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) nulls(v, at ? `${at}.${k}` : k, out); return out; };
// what may be empty in the data file: a note that is not there, a dimension that a finding does not have, ideas that
// nobody has calculated, an old or new value of a thing that came or went, and the unit of a number of stations
export const EMPTY = /(^|\.)(cheaper|thickness_mm|detail|dimension|now_mm|need_mm|needed_mm|note|hardness|standard|die_set|strip_layout|compared_with|springback_deg|question_for_tooling|marked|drawn|drawn\.flange_diameter_mm|drawn\.upper_radius_mm|processes|cheapest_by_volume(\.to)?|general_tolerance|changes\.(was|now|unit)|strip\.unit)$/;
