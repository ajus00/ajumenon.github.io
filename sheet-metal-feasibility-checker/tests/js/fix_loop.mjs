// Runs the "Apply all fixes" loop of the web app on every sample and prints each pass.
//   cd tests/js && npm install && node fix_loop.mjs
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyseText, appRates, evaluate } from './engine.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MATS = { 'tray': 'dc01', 'l-bracket': 'dc01', 'u-channel': 'al6061t6', 'z-bracket': 'dc01', 'flat-plate': 'dc01', 'drawn-cup': 'dc04' };
let failed = 0;
for (const f of fs.readdirSync(path.join(root, 'samples')).filter(f => f.endsWith('.step')).sort()) {
  const id = f.replace(/\.step$/, '');
  const { an, base } = analyseText(fs.readFileSync(path.join(root, 'samples', f), 'utf8'));
  let mods = []; const scores = [];
  for (let pass = 0; pass < 4; pass++) {
    const r = evaluate(an, base, { matId: MATS[id] || 'dc01', volume: 20000, rates: appRates(), mods });
    scores.push(r.verdict.score);
    console.log(`${id} pass ${pass}: ${r.verdict.score} ${r.verdict.label}; best ${r.rec.best ? r.rec.best.o.name + ' ' + r.rec.best.unit.toFixed(3) : '-'}`);
    for (const i of r.issues) console.log(`   [${i.sev}] ${i.title}${i.fixes && i.fixes.length ? ' | fix: ' + i.fixes[0].label : ''}`);
    const add = r.issues.filter(i => i.fixes && i.fixes[0] && i.fixes[0].mod).map(i => i.fixes[0].mod);
    if (!add.length) break;
    mods = mods.concat(add);
  }
  // no critical or major finding may survive the fixes
  if (scores[scores.length - 1] < 90) { failed++; console.log(`   FAIL: ${id} ends at ${scores[scores.length - 1]}`); }
}
process.exit(failed ? 1 : 0);
