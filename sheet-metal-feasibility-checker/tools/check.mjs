// Checks a sheet metal part from the command line: can it be made, what has to change, at what price, with which strip
// and die, and why.
//
//   node tools/check.mjs samples/faulty.step                             the answer and the reasoning as text
//   node tools/check.mjs samples/faulty.step --accept-all --out result   with every suggested change; also saves all files
//   node tools/check.mjs new.step --old old.step                         what changed, and what that costs in the die
//
// It runs the web app's own engine (app/js), so the numbers are the ones the app shows. Node 18.3 or newer, nothing to
// install. `--pipe` reads one JSON request from stdin and answers with one JSON object: that is how the Python package
// calls it.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { acceptAll, analyseBody, dieSet, evaluate, files, Mt, openStep, pickBody, planTooling, words as w } from './engine.mjs';
import { priced } from '../app/js/answer.js';
import { change } from '../app/js/pipeline.js';
import { checkChanges, compareParts } from '../app/js/compare.js';
import { NEEDS, REWORK_WHY, aboutOld, bothDies, otherWay, sideBySide, stageText, toolNames } from '../app/js/rework.js';
import { ideas } from '../app/js/ideas.js';
import { TYPES } from '../app/js/layout.js';
import { between, cash, roughly } from '../app/js/money.js';
import { SHOP0, ownRows, readShop, useShop } from '../app/js/shop.js';
import { PAIRS, heldBy, stateOf } from '../app/js/tolerance.js';
import { classIn, isoText } from '../app/js/general.js';
import { plusMinus } from '../app/js/locate.js';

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
const low = s => s.charAt(0).toLowerCase() + s.slice(1), WORD = { critical: 'Has to change', major: 'Has to change', ask: 'Ask tooling', minor: 'Better to change', info: 'Good to know' }, base = name => name.replace(/\.(step|stp)$/i, '');

function part(text, scale = 1, body = null) { const file = openStep(text, scale), b = analyseBody(file, body ?? pickBody(file)); return { an: b.an, base: b.base }; }

// what would make the part cheaper, as the page shows it
function cheaper(p, set, res) { const L = ideas(p.an, p.base, set, res, dieSet); for (;;) { const q = L.next(); if (q.done) return q.value; } }

// accepts one suggested change by its text; the beginning of the text is enough
function acceptOne(p, set, mods, text) {
  const low = s => plain(s).toLowerCase(), now = { ...set, mods: mods.map(m => m.mod) }, res = evaluate(p.an, p.base, now), all = (res.issues || []).flatMap(i => (i.fixes || []).filter(f => f.mod).map(f => [i, f])), hit = all.find(([, f]) => low(f.label) === low(text)) || all.find(([, f]) => low(f.label).startsWith(low(text)));
  if (!hit && res.ok && !res.stop) { planTooling(res, now, null, dieSet); const x = cheaper(p, now, res).find(q => q.act && q.act.change && low(q.label).startsWith(low(text))); if (x) { mods.push(x.act.change); return; } }
  if (!hit) throw new Error(`No suggested change starts with "${text}". ${all.length ? `This part offers: ${all.map(([, f]) => plain(f.label)).join('; ')}.` : 'This part needs no change.'}`); mods.push(change(...hit));
}

// { step, name, body, scale, settings: { matId, volume, kOverride, process, locked, sure, q, tol: [{ kind, tol }], general: 'm' }, changes: [mod], accept: [text], acceptAll, shop, layout, old: { step, name, changed }, ideas }
// -> the state of the page: { name, res, res0, set, mods, kept, sign, cmp, alts }. ideas: also looks for what would make the part cheaper
export function check(req) {
  const p = part(req.step, req.scale, req.body), mine = req.shop ? readShop(req.shop) : SHOP0(), shop = useShop(mine), set = { matId: 'dc01', volume: 20000, kOverride: null, ...req.settings, rates: shop.rates, presses: shop.presses, own: shop.own };
  for (const x of set.tol || []) if (!PAIRS.some(p => p.id === x.kind) || !(x.tol > 0)) throw new Error(`A tolerance needs a kind and a number above 0, not ${x.kind} and ${x.tol}. Kinds: ${PAIRS.map(p => `${p.id} (${low(p.name)})`).join(', ')}.`);
  if (set.general != null) { const c = classIn(String(set.general)); if (!c) throw new Error(`Unknown general tolerance ${set.general}. It is one of ISO 2768-f, -m, -c and -v.`); set.general = c; }
  if (!Mt.allMaterials().some(x => x.id === set.matId)) throw new Error(`Unknown material ${set.matId}. Known: ${Mt.allMaterials().map(x => x.id).join(', ')}.`);
  let mods = [req.changes || []].flat().map(m => ({ mod: m, label: m.type, title: '' })); for (const x of req.accept || []) acceptOne(p, set, mods, x); if (req.acceptAll) mods = acceptAll(p.an, p.base, set, mods).changes; set.mods = mods.map(m => m.mod);
  const res = evaluate(p.an, p.base, set), a = { name: `${base(req.name || 'part')}.step`, res, res0: mods.length ? evaluate(p.an, p.base, { ...set, mods: [] }) : res, set, mods, kept: {}, sign: {}, cmp: null, alts: null, shop: mine }; if (res.ok && !res.stop) planTooling(res, set, req.layout || null, dieSet);
  if (req.layout && res.plan && res.plan.win && res.plan.win.type !== req.layout) throw new Error(`Layout ${req.layout} does not work for this part. These do: ${res.plan.list.map(q => q.type).join(', ')}.`);
  if (req.ideas) a.alts = cheaper(p, set, res);
  if (req.old) {
    const o = part(req.old.step, req.scale), cmp = compareParts(o, p), old = { ...set, mods: [] }, was = evaluate(o.an, o.base, old), agreed = o.base && was.ok ? acceptAll(o.an, o.base, old).changes : [], L = bothDies({ old: o, now: p, cmp, set, agreed: agreed.map(m => m.mod), basis: req.old.changed ? 'agreed' : 'drawn', free: res.plan && res.plan.win ? res.plan : null, draw: dieSet }); let q; do q = L.next(); while (!q.done);
    a.cmp = { old: req.old.name || 'old.step', cmp, check: checkChanges(agreed, cmp, a.res0), ...q.value };
  }
  return a;
}

// every file the page can save for this part, as { filename, data }
export const filesOf = (a, kinds = ['report', 'sign', 'json', 'csv', 'svg', 'dxf', 'strip', 'stripsvg', 'die', 'bom']) => kinds.map(k => files.fileOf(k, base(a.name), a)).filter(Boolean);

function findings(a, rules) {
  const out = []; for (const i of a.res.issues) { if (i.sev === 'info' && !rules) continue; out.push(wrap(`[${WORD[i.sev]}] ${i.title}${(i.count || 1) > 1 && !/^\d/.test(i.title) ? ` (${i.count} places)` : ''}`, '  '), wrap(i.because, '      ')); if (i.detail) out.push(wrap(i.detail, '      ')); if (i.cad && i.cad.need != null) out.push(wrap(`In CAD: ${i.cad.what}${i.cad.now != null ? ` is ${w.nice(i.cad.now)} mm,` : ''} needs ${i.cad.exact ? '' : i.cad.most ? 'at most ' : 'at least '}${w.nice(i.cad.need)} mm.`, '      ')); for (const x of i.fixes || []) out.push(wrap(`Change: ${x.label}${x.note ? `. ${x.note}` : ''}`, '      ')); if (rules && i.src) out.push(wrap(`Rule: ${i.src}`, '      ')); } return out;
}
// what the drawing asks for and what is held. all: also what is held, and what cannot be judged
function tolerances(T, all) {
  const out = [], file = T.list.filter(x => x.from === 'file'); if (T.read) out.push(wrap(`The file holds ${T.read} tolerance${T.read > 1 ? 's' : ''}: ${file.length} can be judged, ${file.filter(x => x.ok).length} of them held.`, '  ')); else if (T.drawn) out.push(wrap(`The file shows ${T.drawn} note${T.drawn > 1 ? 's' : ''} as lines, which a program cannot read.`, '  '));
  for (const x of T.list) if (all || !x.ok || x.from === 'you') out.push(wrap(`[${stateOf(x)}] ${x.name}: ${x.text}`, '  '), wrap(`${x.title}${x.tip ? ` ${x.tip}` : ''}${x.note ? ` ${x.note}` : ''}`, '      ')); if (all) for (const x of T.open) out.push(wrap(`[not judged] ${x.name}: ${x.text}`, '  '), wrap(x.why, '      '));
  if (T.general) { out.push(wrap(`General tolerance ${isoText(T.general)}: ${T.general.rows.every(r => r.ok) ? 'every size holds it.' : 'more than this part holds.'}`, '  ')); for (const r of T.general.rows) if (all || !r.ok) out.push(wrap(`[${stateOf(r)}] ${r.name}${r.n > 1 ? `, ${r.n} places` : ''}: ${plusMinus(r.tol, r.unit)} asked, about ${plusMinus(r.hold, r.unit)} held`, '  ')); } return out;
}
function versions(c, res, say, rules) {
  say(title(`Compared with ${c.old}`)); if (c.cmp.same) say('  No change found.'); for (const x of c.cmp.changes) say(wrap(`${x.title}${x.was != null && x.now != null ? `: ${w.nice(x.was)} to ${w.nice(x.now)} ${x.unit || ''}` : ''}`, '  '));
  if (c.check.items.length) { say('\nChanges the old file needed'); for (const i of c.check.items) say(wrap(`${{ done: 'Done', open: 'Still open', gone: 'Feature is gone', none: 'Nothing to do in CAD' }[i.state]}: ${i.title ? `${i.title}. ` : ''}${w.dot(i.label)}${i.note ? ` ${i.note}` : ''}`, '  ')); }
  const d = c.die; if (c.cmp.same || (!d && !c.why)) return; say('\nWhat it means for the die of the old version', ...[aboutOld(c.basis, c.old), otherWay(res, c.old), d ? d.answer : c.why].filter(Boolean).map(t => wrap(t, '  '))); if (!d) return; if (d.cost[2].v < 1) { say(wrap(d.say, '  ')); return; }
  say('\nWhat the change costs, stage by stage', columns([...d.cost.map(s => [s.name, stageText(s)]), ['A new die, to compare', `about ${roughly(d.tool[1])}`]])); if (d.by.length) { say('\nStation by station'); for (const s of d.by) say(wrap(`${s.n}. ${w.cap(NEEDS[s.level])}. ${s.jobs.join(' ')}`, '  ')); } else if (d.fits) for (const [t, L] of [['New', d.fresh], ['Can be used again', d.again]]) if (L.length) say(wrap(`${t}: ${toolNames(L).join(', ')}.`, '  '));
  if (rules) { say('\nHow these amounts come about'); for (const s of d.cost) { say(`  ${s.name}: ${cash(s.v)}`); for (const l of s.lines) say(wrap(`${l.name}: ${cash(l.v)}. ${w.dot(w.cap(l.how))}`, '      ')); } say('\nBoth versions side by side', columns([['', 'Old', 'New'], ...sideBySide(d)]), '\nHow this is worked out'); for (const q of REWORK_WHY) say(wrap(`${q.q} ${q.a}`, '  '), wrap(q.how, '      '), ...cited(q.src)); }
}

export function text(a, rules = false) {
  const r = a.res, A = r.answer, V = a.set.volume, out = [files.summaryText(a).split('\n').slice(0, -2).join('\n')], say = (...x) => out.push(...x), asked = L => { for (const q of L) say(wrap(`${q.q} ${q.a}`, '  '), wrap(q.how, '      '), ...(rules ? cited(q.src) : [])); };
  const F = findings(a, rules); if (F.length) say(title('Findings'), ...F); if (rules && A.passed.length) { say('\nRules passed'); for (const p of A.passed) say(wrap(`${p.name}: ${p.text}${p.tight ? ', close to the limit' : ''}`, '  ')); } if (a.cmp) versions(a.cmp, r, say, rules);
  const T = r.tol; if (T && (T.read || T.drawn || T.list.length || T.general)) say(title('Tolerances'), ...tolerances(T, rules));
  const O = ownRows(a.shop || SHOP0()); if (O.length) { say(title('Numbers of your shop')); for (const g of O) for (const [name, own, was] of g.rows) say(wrap(`${name}: ${own}, instead of ${was}`, '  ')); } if (!priced(r)) return out.join('\n');
  const H = heldBy(r), more = T && T.list.length > 0; say(title('Ways of making it'), columns([['Way', 'Price a part', 'Tools', 'First parts', ...(more ? ['Tolerances held'] : [])], ...r.rec.ranked.map(({ o, unit }) => [o.name, cash(unit), o.tool < 1 ? 'none' : between(o.tool * o.range.tool[0], o.tool * o.range.tool[1], true), `${o.weeks[0]} to ${o.weeks[1]} weeks`, ...(more ? [`${H.get(o.id).held} of ${H.get(o.id).of}`] : [])])])); for (const o of r.opts.list.filter(q => !q.ok)) say(wrap(`Not ${o.say || o.name.toLowerCase()}: ${w.dot(o.why.join('; '))}`, '  ')); if (A.adds.length) { say('\nSteps this design adds'); for (const x of A.adds) say(wrap(`${w.dot(x.text)} ${x.why}`, '  ')); }
  if (a.alts) { const n = A.must.length; say(title('What would make it cheaper')); if (a.alts.length && n) say(wrap(`Calculated with the ${n === 1 ? 'necessary change' : `${n} necessary changes`} made.`, '  ')); for (const x of a.alts) say(wrap(`${x.label}: ${cash(x.save)} a part cheaper. ${x.why}`, '  ')); if (!a.alts.length) say('  Nothing found.'); }
  const L = r.plan; if (!L) return out.join('\n'); const no = w.dropped(L), S = L.die; say(title('Strip layout'));
  if (!L.win) { say(wrap(`No strip: ${w.dot(L.fail)}`)); for (const d of no) say(wrap(`${d.name}: ${w.dot(d.why)}`, '  ')); return out.join('\n'); }
  const q = L.win, D = q.detail, left = w.leftOver(L), c = L.cost || q.cost;
  say(wrap(`${w.stripLine(L)}: ${q === L.auto ? `the best of ${L.tried} layouts` : 'chosen by hand'}. Pitch ${w.nice(D.p)} mm, strip ${w.nice(D.W)} mm wide, ${w.pct(q.util)} of the strip becomes part, ${q.out} part${q.out > 1 ? 's' : ''} per stroke at ${Math.round(c.spm)} strokes a minute, ${cash(c.total)} a part at ${V.toLocaleString('en')} a year.`));
  say('\nHow it was found'); for (const [h, t] of w.searchSteps(L)) say(wrap(`${h}. ${t}`, '  '));
  say('\nWhy this layout'); asked(L.reasons);
  say('\nStations'); for (const s of D.stations) say(`  ${s.n}. ${plain(s.name)}${s.F ? `, ${w.nice(s.F)} kN` : ''}`, wrap(s.why, '      ')); say(wrap(w.loadLine(L), '  '));
  say('\nProof of the strip'); for (const x of w.proofOf(L)) say(wrap(`${x.ok ? 'Yes' : 'NO '}  ${x.name}: ${x.v}`, '  '), ...(rules ? [wrap(x.how, '       ')] : []));
  say('\nPrice of every layout, per part', columns([w.COST_HEAD, ...w.costRows(L)])); for (const x of L.list) if (x.cautions.length) say(wrap(`${w.costRows(L)[L.list.indexOf(x)][0]}: ${w.added(x)}`, '  ')); say(wrap(w.costNote(L, a.set), '  '));
  if (no.length) { say('\nWays that cannot be built'); for (const d of no) say(wrap(`${d.name}: ${w.dot(d.why)}`, '  ')); }
  if (left.length) { say('\nNot in this die, or to watch'); for (const s of left) say(wrap(s, '  ')); }
  if (rules) { say('\nRules used for the strip'); for (const x of Object.values(D.rules)) say(ruleText(x)); }
  if (!S) return out.join('\n');
  const p = S.press, parts = w.partsOf(S); say(title('Die set'));
  say(wrap(`${D.N} stations, ${parts.reduce((n, x) => n + x.qty, 0)} pieces, ${Math.round(S.mass.all)} kg, for ${w.an(p.rated)} ${p.rated} t press (load ${w.nice(p.t)} t, shut height ${Math.round(p.shut)} mm, stroke ${p.S} mm). Cutting clearance ${w.nice(S.clearance)} mm a side. ${w.checkLine(S)}`));
  say('\nChecks'); for (const x of S.checks) { say(`  ${{ good: 'passes', warn: 'look  ', bad: 'FAILS ' }[x.st]}  ${plain(x.name)}: ${plain(w.checkVal(x))} (limit ${plain(x.lim)})`); if (rules || x.st !== 'good') say(wrap(`${w.dot(w.cap(x.how))}${x.sub ? ` ${x.sub}` : ''}`, '          '), wrap(x.why, '          ')); }
  say('\nWhy it is built this way'); asked(S.reasons);
  say('\nParts'); parts.forEach((x, i) => { say(`  ${String(i + 1).padStart(3)}. ${x.qty} × ${plain(x.name)}, ${plain(x.size)}, ${x.mat === 'bought' ? 'bought part' : x.mat}${x.hard ? ` ${plain(x.hard)}` : ''}${x.std ? `, ${plain(x.std)}` : ''}`); if (rules) for (const y of x.why) say(ruleText(y).replace(/^/gm, '     ')); });
  return out.join('\n');
}

const HELP = `Checks a sheet metal part: can it be made, what has to change, at what price, with which strip and die, and why.

  node tools/check.mjs part.step [options]

  -m, --material ID   material, default dc01 (see --materials)
  -v, --volume N      parts a year, default 20000
  -a, --accept-all    accept every suggested change first
      --accept TEXT   accept the change whose text starts like this; may be given more than once
  -o, --out DIR       save the report, the page to sign, flat pattern (DXF, SVG), changes, strip and die (STEP), parts
                      list and all data (JSON) in DIR
      --old FILE      compare with an older STEP file of the part: what changed, which stations of its die have to be
                      opened, and what that costs before design, before heat treatment and after the steel is cut
      --old-changed   that die is made for the old version with the changes it needed, not for the file as drawn
      --process ID    plan this way of making it instead of the cheapest: laser, turret, compound, line, prog, transfer,
                      roll, fine, draw-single or hydro
  -l, --layout ID     carry the part this way: ${Object.keys(TYPES).join(', ')}
      --tol KIND=X    also judge this tolerance, plus or minus X; may be given more than once. Kinds: ${PAIRS.map(p => p.id).slice(0, 4).join(', ')},
                      ${PAIRS.map(p => p.id).slice(4).join(', ')}. Those of an AP242 file are read by themselves
      --general M     the general tolerance of the title block: f, m, c or v of ISO 2768
      --shop FILE     your own numbers, as saved by the app: rates, tool prices, presses, grades, springback, limits,
                      punch and V-die sizes, tolerances you hold
  -k, --k-factor X    use this K-factor instead of DIN 6935
      --inch          the numbers in the file are inches
      --rules         also list every rule with its formula, numbers, reason and source
      --json          print all data as JSON instead of text
      --materials     list the materials`;

function main() {
  const s = { type: 'string' }, yes = { type: 'boolean' }, one = (d, short) => ({ ...d, short });
  const { values: o, positionals } = parseArgs({ allowPositionals: true, options: { material: one(s, 'm'), volume: one(s, 'v'), 'accept-all': one(yes, 'a'), accept: { ...s, multiple: true }, out: one(s, 'o'), old: s, 'old-changed': yes, process: s, tol: { ...s, multiple: true }, general: s, layout: one(s, 'l'), shop: s, 'k-factor': one(s, 'k'), inch: yes, rules: yes, json: yes, pipe: yes, materials: yes, help: one(yes, 'h') } });
  if (o.pipe) { const req = JSON.parse(fs.readFileSync(0, 'utf8')), a = check(req); process.stdout.write(JSON.stringify({ data: files.summaryJson(a), summary: files.summaryText(a), text: text(a), rules_text: text(a, true), files: Object.fromEntries((req.files === false ? [] : filesOf(a)).map(f => [f.filename, f.data])) })); return 0; }
  if (o.materials) { for (const m of Mt.MATERIALS) console.log(`${m.id.padEnd(10)} ${m.name}`); return 0; }
  if (o.help || !positionals.length) { console.log(HELP); return o.help ? 0 : 1; }
  const value = (k, d) => { if (o[k] == null) return d; const v = Number(o[k]); if (!(v > 0)) throw new Error(`--${k} needs a number above 0`); return v; }, file = f => ({ step: fs.readFileSync(f, 'utf8'), name: path.basename(f) });
  const a = check({ ...file(positionals[0]), scale: o.inch ? 25.4 : 1, layout: o.layout, accept: o.accept, acceptAll: o['accept-all'], shop: o.shop ? JSON.parse(fs.readFileSync(o.shop, 'utf8')) : null, ideas: true, old: o.old ? { ...file(o.old), changed: o['old-changed'] } : null, settings: { matId: o.material || 'dc01', volume: value('volume', 20000), kOverride: value('k-factor', null), ...(o.process ? { process: o.process } : {}), tol: (o.tol || []).map(x => { const [kind, v] = x.split('='); return { kind, tol: Number(v) }; }), general: o.general ?? null } });
  console.log(o.json ? JSON.stringify(files.summaryJson(a), null, 1) : text(a, o.rules));
  if (o.out) { fs.mkdirSync(o.out, { recursive: true }); const L = filesOf(a); for (const f of L) fs.writeFileSync(path.join(o.out, f.filename), f.data); if (!o.json) console.log(`\nSaved in ${o.out}: ${L.map(f => f.filename).join(', ')}`); }
  return { yes: 0, if: 0, ask: 2, no: 2 }[a.res.answer.key];
}

if (process.argv[1] && path.resolve(process.argv[1]) === new URL(import.meta.url).pathname) { try { process.exitCode = main(); } catch (e) { console.error(e.message); process.exitCode = 1; } }
