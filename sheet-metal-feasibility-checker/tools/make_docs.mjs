// Writes the parts of the documentation that come from the engine, so that the two never say different things:
//   docs/design-rules.md   the whole page, from the rule book (app/js/rulebook.js)
//   docs/method.md         the tables of grades, prices, rates and presses, between <!-- name --> and <!-- end name -->
//   README.md              the answers for the sample parts
//   index.html             the same answers, the finding that is taken apart, every number marked with data-n, the style of
//                          the sketches, and the sizes of the pictures that tools/make_pictures.mjs takes
//
//   node tools/make_docs.mjs           write the files
//   node tools/make_docs.mjs --check   only say whether they are up to date (exit code 1 when they are not)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Mt, words } from './engine.mjs';
import { check } from './check.mjs';
import { RULEBOOK, RULES, sourceOf } from '../app/js/rulebook.js';
import { PRICES, PRICE_LIST, FORMING, MATF, SCRAP } from '../app/js/cost.js';
import { LIMITS, amount } from '../app/js/limits.js';
import { DEFAULT_RATES } from '../app/js/process.js';
import { PRESSES, pressRate } from '../app/js/press.js';
import { RATES } from '../app/js/shop.js';
import { SAMPLES, partRange, toolRange, bands } from '../app/js/panels.js';
import { priced } from '../app/js/answer.js';
import { sketch } from '../app/js/sketch.js';
import { SKETCH_CSS } from '../app/js/sketchstyle.js';
import { QUESTIONS } from '../app/js/meeting.js';
import { icon, clean } from '../app/js/ui.js';
import { VERSION } from '../app/js/version.js';
import { PAIRS, waysOf } from '../app/js/tolerance.js';
import { stageText } from '../app/js/rework.js';
import { plusMinus } from '../app/js/locate.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = f => path.join(root, f), read = f => fs.readFileSync(at(f), 'utf8');
const cell = s => String(s).replace(/\|/g, '\\|'), dot = s => (/[.!?]$/.test(s) ? s : s + '.'), n = (x, d = 2) => String(+x.toFixed(d)), usd = x => '$' + Math.round(x).toLocaleString('en-US');
// head: column titles, one that starts with > is set to the right
const table = (head, rows) => [`| ${head.map(h => h.replace(/^>/, '')).join(' | ')} |`, `|${head.map(h => (h.startsWith('>') ? '--:' : '---')).join('|')}|`, ...rows.map(r => `| ${r.map(cell).join(' | ')} |`)].join('\n');

// ---------- the rule book ----------
const rules = `<!-- Written by tools/make_docs.mjs from app/js/rulebook.js. Change the rule book, then run the script again. -->
# The rule book

All ${RULES.length} rules that the app checks on a part, with the limit, what happens when it is not kept, and the source. The app
shows the same list under **How it works**, and marks the rules that have something to say about the open part. The rules for
the strip and the die have [a page of their own](strip-and-die.md).

\`t\` is the sheet thickness and \`R\` the inside radius of a bend. Distances are measured in the flat pattern, on the true
arcs of the model, and lengths of flanges on the outside of the bent part, the way a drawing gives them.

**The rules follow the way of making.** A flange that is too short for a press brake can be fine in a die, and a hole that
breaks a punch is no problem for a laser. The app checks the part for the way it recommends, and again when you choose another.

| The app says | It means |
|---|---|
| Has to change | The part cannot be made well as it is drawn. Most of these come with a change that solves it. |
| Ask tooling | The app sees something that it cannot judge. It never guesses. |
| Better to change | The part can be made. A change makes it cheaper or safer. |
| Good to know | Nothing to change. Tooling should know about it. |

There is no score. One rule that stops the part would drown in a good average.

${RULEBOOK.map(g => `## ${g.group}\n\n${g.say}\n\n${g.table ? `${table(g.table.head.map((h, i) => (i ? '>' : '') + h), g.table.rows)}\n\n` : ''}${table(['Rule', 'Limit', 'If it is not kept', 'Source'], g.rules.map(r => [`**${r.name}**`, dot(r.limit), dot(r.broken), dot(sourceOf(r))]))}`).join('\n\n')}

## Codes in the data file

Every finding in the data file (JSON) and in Python carries a code. This is the rule behind each of them.

${table(['Code', 'Rule'], RULES.flatMap(r => r.codes.map(c => [`\`${c}\``, `${r.group}: ${r.name.charAt(0).toLowerCase()}${r.name.slice(1)}`])))}

## Changing a rule

1. Change the limit where the rule is checked: \`app/js/checks.js\`, and \`app/js/drawn.js\` for cups. Smallest radius, springback
   and the limits of a draw come from \`app/js/materials.js\`.
2. Change its line in \`app/js/rulebook.js\`, and its source in \`SRC\` at the top of \`checks.js\`.
3. Run \`node tools/make_docs.mjs\`, which writes this page, and \`node tests/js/run.mjs rules\`. That test draws on a part with a
   known fault for every rule, and stops when a rule of the engine is missing in the book.

Many limits need no change in the code: every number that a shop sets for itself is entered in the app under **Your shop data**, see
[method.md, section 15](method.md#15-your-own-numbers).
`;

// ---------- tables of the method page ----------
const M = Mt.MATERIALS, upTo = m => m.rmin.map(([t, k], i) => (t === 99 ? (i ? `thicker ${k}` : `${k}`) : `≤ ${t} mm ${k}`)).join(', '), blocks = {
  strength: table(['Grade', '>E, GPa', '>Rp, MPa', '>Rm, MPa', '>A', '>n', '>m', '>r0 / r45 / r90', '>r̄', '>Δr', '>Density, kg/m³'], M.map(m => { const { rbar, dr } = Mt.anisotropy(m); return [`${m.name} (\`${m.id}\`)`, m.E, m.Rp, m.Rm, `${n(m.A * 100, 0)} %`, m.n, m.m, m.r.join(' / '), n(rbar), n(dr), m.rho]; })),
  forming: table(['Grade', 'Smallest R / t across the rolling direction', '>Along it', '>Springback at R = t, 90°', '>FLC0 at 1 mm', '>Limiting draw ratio', '>Shear / Rm', '>Clearance per side', '>R / V in a V-die', 'Sold from … to', '>Price, $/kg'], M.map(m => [m.short, upTo(m), `× ${m.par || (m.group === 'steel' ? 1.25 : 1.5)}`, `${m.sb[0]} to ${m.sb[1]}°`, `${n(Mt.flc0(m, 1) * 100, 0)} %`, n(Mt.ldr(m)), m.shear, `${n(m.clear * 100, 0)} %`, m.air, `${m.range[0]} … ${m.range[1]} mm`, m.price])),
  prices: table(['Line', 'Starting value'], [['Design', `${usd(PRICES.design0)} + ${usd(PRICES.designSt)} a station`], ['Steel, plates and bought parts', `${usd(PRICES.steel0)} + ${usd(PRICES.kg)} a kg of the die`], ['Cutting punches and their openings', `${usd(PRICES.punch)} a punch + ${usd(PRICES.wire)} a mm of cut`], ['Spring pins that push slugs off', `${usd(PRICES.pin)} each`], ['Bending tools', `${usd(PRICES.bend)} a bend + ${usd(PRICES.bendMm)} a mm of bend; half of it for a restrike`], ['Drawing tools', `${usd(PRICES.draw)} a draw + ${usd(PRICES.drawMm)} a mm of diameter`], ['Forming tools', Object.entries(FORMING).map(([k, v]) => `${{ lance: 'lanced tab', sink: 'countersink', half: 'half shear' }[k] || k} ${usd(v)}`).join(', ')], ['Side cam', `${usd(PRICES.cam)} each`], ['Assembly', `${usd(PRICES.station)} a station`], ['Stock guides and stop for the first strip', usd(PRICES.entry)], ['Sensors for feed, part-out and stripper', usd(PRICES.sensors)], ['Try-out', `${n(PRICES.tryout * 100, 0)} % of the lines above; × 1.25 for stainless, aluminium and titanium, × 1.7 for advanced high-strength steel, and + 0.5 for a drawn part`], ['Checking gauge and first samples', `${usd(PRICES.gauge)} + ${usd(PRICES.samples)}`], ['Spare punches', `${n(PRICES.spare * 100, 0)} % of the punches`]]) + `\n\nPunches, bending, drawing and forming tools are multiplied with 1 + 0.12 for every mm of sheet above 2 mm, and with a factor for the metal: ${Object.entries(MATF).filter(([, v]) => v !== 1).map(([k, v]) => `${{ ahss: 'advanced high-strength steel' }[k] || k} ${v}`).join(', ')}, all others 1.\n\nShare of the metal price that comes back for scrap: ${Object.entries(SCRAP).map(([k, v]) => `${{ ahss: 'advanced high-strength steel' }[k] || k} ${n(v * 100, 0)} %`).join(', ')}.`,
  rates: table(['Machine and operator', '>$ an hour'], RATES.map(([k, t]) => [t, DEFAULT_RATES[k] != null ? DEFAULT_RATES[k] : 'by size'])),
  presses: table(['Press', '>Table, mm', '>Height for the die, mm', '>Stroke, mm', '>Strokes a minute', '>Full force from, mm', '>$ an hour', 'Data'], PRESSES.map(p => [p.name, `${p.L} × ${p.W}`, p.H, p.S, p.spm.join(' to '), p.d, pressRate(p), p.src === 'aida' ? 'AIDA NC1' : 'starting value'])),
};
// what a tolerance costs that is closer than the machine holds: the same way out for several pairs of features is one line
{
  const M = new Map(), low = s => s.charAt(0).toLowerCase() + s.slice(1); for (const [cut, bend] of [['die', 'die'], ['laser', 'brake']]) for (const p of PAIRS) for (const w of waysOf({ kind: p.id, holes: ['h'], mates: [], of: 'opening' }, { cut, bend, spring: { held: 0.5 }, len: [50], ids: [0], late: ['h'], cams: 0, called: 'it' })) { const r = M.get(w.how) || M.set(w.how, { w, pairs: [], unit: p.unit, flat: p.id === 'flat' }).get(w.how); if (!r.pairs.includes(p.name)) r.pairs.push(p.name); }
  const amountOf = q => (q.auto ? q.auto : q.better == null ? amount(q.id, q.must) : `${n(q.must)} t, better ${n(q.better)} t`), counts = { part: 'Finding and suggested change', shape: 'Finding and suggested change', tool: 'Strip, die and press' };
  blocks.ownlimits = table(['Limit', 'Key', 'Starting value', 'Where it counts'], LIMITS.map(q => [`${q.name}${q.top ? ', at most' : ', at least'}${q.note ? `. ${q.note.replace(/\.$/, '')}` : ''}`, `\`${q.id}\``, amountOf(q), q.id === 'blank' ? 'Ways of making it' : counts[q.of]]));
  blocks.ownprices = table(['Price', 'Key', '>Starting value'], PRICE_LIST.flatMap(g => g.items.map(q => [q[1], `\`${q[0]}\``, q[3] === '%' ? `${n(q[2] * 100)} %, as ${q[2]}` : q[3] === '$' ? `$${q[2].toLocaleString('en-US')}` : q[2].toLocaleString('en-US')])));
  blocks.held = table(RULEBOOK.find(g => g.table).table.head.map((h, i) => (i ? '>' : '') + h), RULEBOOK.find(g => g.table).table.rows);
  blocks.ways = table(['Way out', 'For', '>Then holds', '>Starting value'], [...M.values()].map(({ w, pairs, unit, flat }) => [`${w.how.charAt(0).toUpperCase()}${w.how.slice(1)}`, pairs.map((s, i) => (i ? low(s) : s)).join('; '), flat ? `${w.d} mm` : plusMinus(w.d, unit), w.cost ? usd(Math.round(w.cost / 10) * 10) : w.each ? `$${w.each.toFixed(2)} a part` : w.id === 'measure' ? 'ask the shop' : 'care in the die']));
}
// puts every text between its two marks
function fill(file, texts, open = '<!-- ', close = ' -->') {
  let s = read(file); for (const [k, text] of Object.entries(texts)) { const a = open + k + close, b = `${open}end ${k}${close}`, i = s.indexOf(a), j = s.indexOf(b); if (i < 0 || j < i) { console.error(`${file} has no place for: ${k}`); process.exit(1); } s = s.slice(0, i + a.length) + '\n' + text + '\n' + s.slice(j); } return s;
}

// ---------- the answers for the sample parts ----------
const VOLUME = 20000, parts = SAMPLES.map(s => { const a = check({ step: read(`samples/${s.id}.step`), name: s.id, settings: { matId: s.mat, volume: VOLUME } }), o = priced(a.res); return { ...s, a, r: a.res, A: a.res.answer, o, part: partRange(o, VOLUME), tools: toolRange(o), weeks: `${o.weeks[0]} to ${o.weeks[1]} weeks` }; });
const answers = table(['Sample part', 'Answer', `>A part at ${VOLUME.toLocaleString('en-US')} a year`, '>Tools', '>Until the first parts'], parts.map(p => [`${p.name}, ${n(p.r.t)} mm ${p.r.mat.short}`, p.A.title, p.part, p.tools, p.weeks]));

// ---------- the project page ----------
const pins = JSON.parse(read('assets/pins.json')), px = ([x, y]) => [x * 7.6, y * 5.2].map(q => q.toFixed(0));
const picture = p => { const { wide, small, box } = pins[p.id], at = q => q.cls === 'crit' || q.cls === 'ask', line = (L, cls) => `<g class="${cls}">${L.filter(at).map(q => { const [a, b] = px(q.at), [c, d] = px(q.to); return `<line x1="${a}" y1="${b}" x2="${c}" y2="${d}"/><circle cx="${c}" cy="${d}" r="${cls === 's' ? 6 : 3.5}"/>`; }).join('')}</g>`; return `<figure class="part" style="--bw:${box[0]};--bh:${box[1]}"><img src="assets/part-${p.id}.webp" width="1520" height="1040"${p === parts[0] ? '' : ' loading="lazy"'} alt="${clean(p.name)}, ${n(p.r.t)} mm ${clean(p.r.mat.short)}">${wide.some(at) ? `<svg viewBox="0 0 760 520" aria-hidden="true">${line(wide, 'w')}${line(small, 's')}</svg>${wide.filter(at).map(q => { const s = small.find(x => x.n === q.n) || q; return `<span class="pin ${q.cls}" aria-hidden="true" style="--wx:${q.at[0]};--wy:${q.at[1]};--sx:${s.at[0]};--sy:${s.at[1]}">${q.n}</span>`; }).join('')}` : ''}</figure>`; };
const shows = parts.map((p, i) => `  <div class="show" id="show-${p.id}"${i ? ' hidden' : ''}>\n    ${picture(p)}\n    <div class="reply glass">${icon(p.A.key, 40).replace('<svg ', `<svg class="ic ${p.A.key}" `)}<div><b>${clean(p.A.title)}</b><p>${clean(p.A.line)} <a href="app/?sample=${p.id}">Open this part</a></p></div><dl><div><dt>a part</dt><dd>${p.part}</dd></div><div><dt>for tools</dt><dd>${p.tools}</dd></div><div><dt>to first parts</dt><dd>${p.weeks}</dd></div></dl></div>\n  </div>`).join('\n');
const tries = `  <div class="try" role="group" aria-label="Sample parts">${parts.map((p, i) => `<button type="button" data-part="${p.id}" aria-pressed="${!i}"><img src="app/samples/${p.id}.png" width="264" height="176" alt="">${clean(p.name)}</button>`).join('')}</div>\n  <p class="fine">Estimates with the starting values of the app, at ${VOLUME.toLocaleString('en-US')} parts a year. <a href="app/">Check your own part</a></p>`;
// the first finding of the first part, taken apart
const { r, A } = parts[0], first = A.must[0], row = (t, big, text) => `<div><dt>${t}</dt><dd>${big ? `<b>${clean(big)}</b>` : ''}${clean(text)}</dd></div>`;
const chain = `    <dl class="chain">\n      ${[row('Measured', `${n(first.cad.now)} mm`, `${first.cad.what}. Read from the model.`), row('Rule', `At least ${n(first.cad.need)} mm`, first.detail), row('Reason', '', first.because), row('Source', '', dot(first.src)), row('Change', first.fixes[0].label, 'Tried on the part before it is suggested: the finding is gone with it.')].join('\n      ')}\n    </dl>`;
const L = r.plan, usual = bands(r), change = check({ step: read('samples/faulty-2.step'), name: 'faulty-2', old: { step: read('samples/faulty.step'), name: 'faulty', changed: true }, settings: { matId: 'dc01', volume: VOLUME } }).cmp.die, N = { volume: VOLUME.toLocaleString('en-US'), price: words.usd(parts[0].o.unit(VOLUME)), cross: (usual[0].text.match(/[\d,]+/) || ['?'])[0], layouts: L.tried, pieces: words.partsOf(L.die).reduce((s, c) => s + c.qty, 0), checks: L.die.checks.length, proofs: words.proofOf(L).length, rules: RULES.length, questions: QUESTIONS.length, version: VERSION, opened: change.stations.length === 1 ? `station ${change.stations[0]}` : `${change.stations.length} stations`, early: stageText(change.cost[0]), late: stageText(change.cost[2]) };
// width and height in the head of a JPEG file
const sizeOf = f => { const b = fs.readFileSync(at(f)); let i = 2; while (i < b.length) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); } throw new Error(`${f} is not a JPEG file`); };
let home = fill('index.html', { parts: `${shows}\n${tries}`, sketch: `    ${sketch(first, r)}`, chain }); fs.existsSync(at('index.html')) && (home = (() => { const a = '/* sketches */', b = '/* end sketches */', i = home.indexOf(a), j = home.indexOf(b); if (i < 0 || j < i) { console.error('index.html has no place for the style of the sketches'); process.exit(1); } return `${home.slice(0, i + a.length)}\n${SKETCH_CSS}\n${home.slice(j)}`; })());
home = home.replace(/(<[a-z]+[^>]*\bdata-n="([\w-]+)"[^>]*>)[^<]*/g, (_, tag, k) => { if (N[k] == null) { console.error(`index.html asks for an unknown number: ${k}`); process.exit(1); } return tag + N[k]; }).replace(/((?:src|srcset)="(assets\/[\w-]+\.jpg)") width="\d*" height="\d*"/g, (_, src, f) => { const [w, h] = sizeOf(f); return `${src} width="${w}" height="${h}"`; });

const files = [['docs/design-rules.md', rules], ['docs/method.md', fill('docs/method.md', blocks)], ['README.md', fill('README.md', { samples: answers })], ['index.html', home]], stale = files.filter(([f, s]) => !fs.existsSync(at(f)) || fs.readFileSync(at(f), 'utf8') !== s).map(([f]) => f);
if (process.argv.includes('--check')) { if (stale.length) { console.error(`Out of date: ${stale.join(', ')}. Run node tools/make_docs.mjs.`); process.exit(1); } console.log('The documentation is up to date.'); }
else { for (const [f, s] of files) fs.writeFileSync(at(f), s); console.log(stale.length ? `Written: ${stale.join(', ')}` : 'Nothing to change.'); }
