// All tests of the web app, four at a time. A test is started again only for the parts it is asked for.
//   npm test                         everything
//   npm test -- dies                 one test
//   npm test -- answers tray,faulty  one test for some parts
import { spawn } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PARTS, SAMPLES, VERSIONS } from './cases.mjs';

const here = path.dirname(fileURLToPath(import.meta.url)), [only, parts] = process.argv.slice(2), names = [...new Set([...SAMPLES, ...PARTS].map(c => c.name))], pairs = [...VERSIONS.filter(c => c.stations).map(c => c.now), 'faulty-2'], t0 = performance.now();
// the tests that take a list of parts run part by part, the others as a whole
const jobs = []; for (const test of ['answers', 'dies', 'files', 'rework']) if (!only || only === test) for (const n of parts ? parts.split(',') : test === 'rework' ? pairs : names) jobs.push([test, n]); for (const test of ['rules', 'general', 'tolerances', 'versions', 'shop', 'command', 'docs']) if (!only || only === test) jobs.push([test]);
if (!jobs.length) { console.log(`There is no test ${only}. Tests: answers, dies, files, rework, rules, general, tolerances, versions, shop, command, docs.`); process.exit(1); }
const total = {}, faults = []; let next = 0;
const run = job => new Promise(done => { const p = spawn(process.execPath, [path.join(here, `${job[0]}.mjs`), ...job.slice(1)]); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.on('close', code => {
  const m = /: (\d+) checks, (\d+) failed\s*$/.exec(out), t = (total[job[0]] = total[job[0]] || { n: 0, bad: 0 }), lines = out.split('\n').filter(l => /FAIL/.test(l)); if (m) { t.n += +m[1]; t.bad += +m[2]; } if (!m || (code && !lines.length)) { t.bad++; lines.push(out.trim().split('\n').slice(-6).join('\n')); } if (lines.length) { faults.push(...lines); console.log(`${job.join(' ')}\n${lines.join('\n')}`); } done();
}); });
await Promise.all(Array.from({ length: Math.max(2, Math.min(8, os.availableParallelism())) }, async () => { while (next < jobs.length) await run(jobs[next++]); }));
for (const [k, t] of Object.entries(total)) console.log(`${k}: ${t.n} checks, ${t.bad} failed`); console.log(`${((performance.now() - t0) / 1000).toFixed(0)} s`); process.exit(faults.length ? 1 : 0);
