// Designs the strip and the die set of a sheet metal part from the command line and says how and why.
//
//   node tools/plan_die.mjs samples/tray.step                          the plan and the reasoning as text
//   node tools/plan_die.mjs samples/tray.step --out tray-tooling       also STEP, SVG, CSV, JSON and the report
//   node tools/plan_die.mjs samples/tray.step --layout one --rules     another layout, with every rule used
//
// It runs the web app's own engine (app/js), so the numbers are the ones the app shows. Node 18.3 or newer,
// nothing to install. `--pipe` reads one JSON request from stdin and answers with one JSON object: that is how
// the Python package calls it.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { analyseText, appRates, dieSet, evaluate, files, Mt, planTooling, words as w } from './engine.mjs';

const plain = s => String(s).replace(/\u00a0/g, ' ');
const wrap = (text, pad = '', width = 100) => {
  const out = []; let line = '';
  for (const word of plain(text).split(' ')) { if (line && pad.length + line.length + 1 + word.length > width) { out.push(pad + line); line = word; } else line = line ? line + ' ' + word : word; }
  if (line) out.push(pad + line); return out.join('\n');
};
const title = s => `\n${s}\n${'-'.repeat(s.length)}`;
const columns = rows => { const n = rows[0].map((_, k) => Math.max(...rows.map(r => plain(r[k]).length))); return rows.map(r => '  ' + r.map((c, k) => (k ? plain(c).padStart(n[k]) : plain(c).padEnd(n[k]))).join('  ')).join('\n'); };
const cited = ids => w.sourcesOf(ids).map(s => wrap(`Source: ${s.full || s.t}${s.u ? ` ${s.u}` : ''}`, '      '));
const ruleText = r => [`  ${plain(r.name)}: ${plain(w.val(r))}`.trimEnd(), wrap(`${w.dot(w.cap(r.how))}${r.sub && r.sub !== r.how ? ` ${r.sub}` : ''}`, '      '), ...(r.why ? [wrap(r.why, '      ')] : []), ...cited(r.src)].join('\n');

// every fix the app suggests, applied until none is left (the "Apply all fixes" button)
function fixAll(an, base, set) {
  let mods = [];
  for (let pass = 0; pass < 4; pass++) {
    const r = evaluate(an, base, { ...set, mods: mods.map(m => m.mod) }), add = r.issues.filter(i => i.fixes && i.fixes[0] && i.fixes[0].mod).map(i => ({ mod: i.fixes[0].mod, label: i.fixes[0].label, title: i.title, src: i.src, sev: i.sev }));
    if (!add.length) break; mods = mods.concat(add);
  }
  return mods;
}

// a material by id, or a record of your own with the same fields
function material(m) {
  if (typeof m === 'object') { const i = Mt.MATERIALS.findIndex(x => x.id === m.id); if (i < 0) Mt.MATERIALS.push(m); else Mt.MATERIALS[i] = m; return m.id; }
  if (!Mt.MATERIALS.some(x => x.id === m)) throw new Error(`Unknown material ${m}. Known: ${Mt.MATERIALS.map(x => x.id).join(', ')}.`); return m;
}

// { step, body, name, settings: { matId, volume, kOverride, rates, mods }, layout, fixAll } -> { app, plan, die }
export function plan(req) {
  const set = { matId: 'dc01', volume: 20000, kOverride: null, ...req.settings }; set.rates = { ...appRates(), ...set.rates }; set.years = set.rates.years; set.matId = material(set.matId);
  const { an, base } = analyseText(req.step, req.body), labelled = req.fixAll ? fixAll(an, base, set) : (set.mods || []).flat().map(m => ({ mod: m, label: m.type, title: '' }));
  const res = evaluate(an, base, { ...set, mods: labelled.map(m => m.mod) }), app = { res, set, mods: labelled, fileName: req.name + '.step' };
  const strip = planTooling(res, set, req.layout || null); return { app, plan: strip, die: strip && strip.win ? dieSet(strip) : null };
}

export function filesOf({ app, plan: L, die: S }) {
  const base = app.fileName.replace(/\.(step|stp)$/i, ''); if (!L || !L.win) return [];
  return [...['strip', 'die', 'bom', 'stripsvg'].map(k => files.toolFile(k, base, L, S)), { filename: `${base}-tooling.json`, data: JSON.stringify(files.summaryJson(app, S), null, 1) + '\n' }, { filename: `${base}-report.html`, data: files.reportHtml(app, S) }];
}

export function text({ app, plan: L, die: S }, rules = false) {
  const r = app.res, out = [], say = (...a) => out.push(...a), asked = list => { for (const q of list) say(wrap(`${q.q} ${q.a}`, '  '), wrap(q.how, '      '), ...(rules ? cited(q.src) : [])); };
  say(`${app.fileName}: ${plain(r.verdict.label)} (score ${r.verdict.score} of 100)`); if (!r.ok) return [...out, ...r.issues.map(i => `  ${plain(i.title)}`)].join('\n');
  if (app.mods.length) say(`With ${app.mods.length} design change${app.mods.length > 1 ? 's' : ''}: ${app.mods.map(m => plain(m.label)).join('; ')}`);
  const no = w.dropped(L); say(title('Strip layout'));
  if (!L.win) { say(wrap(`No strip: ${w.dot(L.fail)}`)); for (const d of no) say(wrap(`${d.name}: ${w.dot(d.why)}`, '  ')); return out.join('\n'); }
  const q = L.win, D = q.detail, left = w.leftOver(L), c = q.cost;
  say(wrap(`${w.stripLine(L)}: ${q === L.auto ? `the best of ${L.tried} layouts` : 'chosen by hand'}. Pitch ${w.nice(D.p)} mm, strip ${w.nice(D.W)} mm wide, ${w.pct(q.util)} of the strip becomes part, ${q.out} part${q.out > 1 ? 's' : ''} per stroke at ${Math.round(c.spm)} strokes a minute, ${w.usd(c.total)} a part at ${app.set.volume.toLocaleString('en')} a year.`));
  say('\nHow it was found'); for (const [a, b] of w.searchSteps(L)) say(wrap(`${a}. ${b}`, '  '));
  say('\nWhy this layout'); asked(L.reasons);
  say('\nStations'); for (const s of D.stations) say(`  ${s.n}. ${plain(s.name)}${s.F ? `, ${w.nice(s.F)} kN` : ''}`, wrap(s.why, '      ')); say(wrap(w.loadLine(L), '  '));
  say('\nPrice of every layout, per part', columns([w.COST_HEAD, ...w.costRows(L)])); for (const x of L.list) if (x.cautions.length) say(wrap(`${w.costRows(L)[L.list.indexOf(x)][0]}: ${w.added(x)}`, '  ')); say(wrap(w.costNote(L, app.set), '  '));
  if (no.length) { say('\nWays that cannot be built'); for (const d of no) say(wrap(`${d.name}: ${w.dot(d.why)}`, '  ')); }
  if (left.length) { say('\nNot in this die, or to watch'); for (const s of left) say(wrap(s, '  ')); }
  if (rules) { say('\nRules used for the strip'); for (const x of Object.values(D.rules)) say(ruleText(x)); }
  if (!S) return out.join('\n');
  const p = S.press, parts = w.partsOf(S); say(title('Die set'));
  say(wrap(`${D.N} stations, ${parts.reduce((n, x) => n + x.qty, 0)} pieces, ${Math.round(S.mass.all)} kg, for ${w.an(p.rated)} ${p.rated} t press (load ${w.nice(p.t)} t, shut height ${Math.round(p.shut)} mm, stroke ${p.stroke} mm). Cutting clearance ${w.nice(S.clearance)} mm a side. ${w.checkLine(S)}`));
  say('\nChecks'); for (const x of S.checks) { say(`  ${{ good: 'passes', warn: 'look  ', bad: 'FAILS ' }[x.st]}  ${plain(x.name)}: ${plain(w.checkVal(x))} (limit ${plain(x.lim)})`); if (rules || x.st !== 'good') say(wrap(`${w.dot(w.cap(x.how))}${x.sub ? ` ${x.sub}` : ''}`, '          '), wrap(x.why, '          ')); }
  say('\nWhy it is built this way'); asked(S.reasons);
  say('\nParts'); parts.forEach((x, i) => { say(`  ${String(i + 1).padStart(3)}. ${x.qty} × ${plain(x.name)}, ${plain(x.size)}, ${x.mat === 'bought' ? 'bought part' : x.mat}${x.hard ? ` ${plain(x.hard)}` : ''}${x.std ? `, ${plain(x.std)}` : ''}`); if (rules) for (const y of x.why) say(ruleText(y).replace(/^/gm, '     ')); });
  return out.join('\n');
}

const HELP = `Designs the strip and the die set of a sheet metal part and says how and why.

  node tools/plan_die.mjs part.step [options]

  -m, --material ID   material, default dc01 (see --materials)
  -v, --volume N      parts a year, default 20000
      --years N       years to pay the die off, default 5
      --press-rate X  stamping press rate per hour, default 120
      --brake-rate X  press brake rate per hour, default 75
  -k, --k-factor X    override the DIN 6935 K-factor
  -l, --layout ID     one, two, pair, link, single, double or cup1; default: the cheapest that works
      --fix-all       apply every suggested design change first
  -o, --out DIR       write strip and die STEP, parts list, strip drawing, analysis and report to DIR
      --rules         list every rule with its formula, numbers, reason and source
      --json          print the analysis as JSON instead of text
      --materials     list the materials`;

function main() {
  const num = { type: 'string' }, yes = { type: 'boolean' };
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { material: { type: 'string', short: 'm' }, volume: { type: 'string', short: 'v' }, years: num, 'press-rate': num, 'brake-rate': num, 'k-factor': { type: 'string', short: 'k' }, layout: { type: 'string', short: 'l' }, 'fix-all': yes, out: { type: 'string', short: 'o' }, rules: yes, json: yes, pipe: yes, materials: yes, help: { type: 'boolean', short: 'h' } } });
  if (o.pipe) {
    const req = JSON.parse(fs.readFileSync(0, 'utf8')), P = plan(req), J = files.summaryJson(P.app, P.die);
    process.stdout.write(JSON.stringify({ ok: P.app.res.ok, strip_layout: J.strip_layout || null, die_set: J.die_set || null, text: text(P), rules_text: text(P, true), files: Object.fromEntries(filesOf(P).map(f => [f.filename, f.data])) })); return 0;
  }
  if (o.materials) { for (const m of Mt.MATERIALS) console.log(`${m.id.padEnd(10)} ${m.name}`); return 0; }
  if (o.help || !positionals.length) { console.log(HELP); return o.help ? 0 : 1; }
  const value = (k, d) => { if (o[k] == null) return d; const v = Number(o[k]); if (!(v > 0)) throw new Error(`--${k} needs a number above 0`); return v; };
  const step = fs.readFileSync(positionals[0], 'utf8'), name = path.basename(positionals[0]).replace(/\.(step|stp)$/i, ''), years = value('years', 5);
  const P = plan({ step, name, layout: o.layout, fixAll: o['fix-all'], settings: { matId: o.material || 'dc01', volume: value('volume', 20000), kOverride: value('k-factor', null), rates: appRates(110, value('brake-rate', 75), value('press-rate', 120), years) } });
  if (o.layout && P.plan && P.plan.win && P.plan.win.type !== o.layout) throw new Error(`Layout ${o.layout} does not work for this part. These do: ${P.plan.list.map(q => q.type).join(', ')}.`);
  console.log(o.json ? JSON.stringify(files.summaryJson(P.app, P.die), null, 1) : text(P, o.rules));
  if (o.out) {
    fs.mkdirSync(o.out, { recursive: true }); const list = filesOf(P); for (const f of list) fs.writeFileSync(path.join(o.out, f.filename), f.data);
    if (!o.json) console.log(`\nWrote to ${o.out}: ${list.map(f => f.filename).join(', ')}`);
  }
  return P.plan && P.plan.win ? 0 : 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  try { process.exitCode = main(); } catch (e) { console.error(e.message); process.exitCode = 1; }
}
