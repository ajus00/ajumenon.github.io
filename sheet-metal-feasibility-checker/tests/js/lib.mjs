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
  end() { console.log(`${this.title}: ${this.n} checks, ${this.bad.length} failed`); process.exitCode = this.bad.length ? 1 : 0; return this.bad.length; }
}
// every text inside x that a person could read
export function texts(x, seen = new Set(), out = [], depth = 0) {
  if (typeof x === 'string') { out.push(x); return out; } if (!x || typeof x !== 'object' || seen.has(x) || depth > 7 || ArrayBuffer.isView(x)) return out; seen.add(x);
  for (const v of x instanceof Map ? x.values() : Array.isArray(x) || x instanceof Set ? x : Object.values(x)) texts(v, seen, out, depth + 1); return out;
}
export const BROKEN = /\b(undefined|NaN|null|Infinity)\b|\[object /;
export const only = () => (process.argv[2] ? process.argv[2].split(',') : null);
