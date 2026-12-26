// Do the pages say what the app does? The tables taken from the code are up to date, every rule, check and question of
// the strip and the die is explained in docs/strip-and-die.md, and every link, picture and file name leads somewhere.
//   node tests/js/docs.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Report, names, open, read, root, run, setOf } from './lib.mjs';
import { words } from '../../tools/engine.mjs';
import { VERSION } from '../../app/js/version.js';
import { RULES } from '../../app/js/rulebook.js';
import { STAGES } from '../../app/js/rework.js';

const T = new Report('docs'), page = read('docs/strip-and-die.md'), code = f => read('app/js', f);
const made = spawnSync(process.execPath, [path.join(root, 'tools/make_docs.mjs'), '--check'], { encoding: 'utf8' }); T.ok('the tables taken from the code are up to date', made.status === 0, `${made.stdout}${made.stderr}`.trim());

// ---------- one version number ----------
for (const [f, re] of [['python/sheetmetal_checker/__init__.py', /__version__ = "([^"]+)"/], ['python/pyproject.toml', /^version = "([^"]+)"/m], ['CITATION.cff', /^version: "([^"]+)"/m], ['project.json', /"version": "([^"]+)"/], ['CHANGELOG.md', /^## ([\d.]+) /m], ['README.md', /\(version ([\d.]+)\)/]]) T.ok(`${f} names version ${VERSION}`, (re.exec(read(f)) || [])[1] === VERSION, String((re.exec(read(f)) || [])[1]));

// ---------- how many rules and test parts there are ----------
const says = (f, re, want) => { const L = [...read(f).matchAll(re)].map(m => +m[1]); T.ok(`${f}: ${re.source.replace(/\(\\d\+\)/, want)}`, L.length > 0 && L.every(n => n === want), L.join()); }, parts = names('tests/parts').length;
says('README.md', /(\d+) rules/g, RULES.length); for (const [f, re] of [['README.md', /(\d+) test parts/g], ['docs/method.md', /(\d+) test parts/g], ['tests/README.md', /`parts` holds (\d+) STEP files/g]]) says(f, re, parts);
{ const ref = f => JSON.parse(read(`python/tests/reference/${f}.json`)), n = Object.keys(ref('parts')).length;
  says('README.md', /compared with the engine on (\d+) parts/g, n); says('python/README.md', /says about (\d+) parts/g, n); says('tools/make_notebooks.py', /compare both on (\d+) parts/g, n); says('python/README.md', /parts and (\d+) grades/g, ref('materials').length); }
// the last run in OpenCascade: every page names the same numbers, and the project page rounds the pieces down
{ const run = /(\d+) strips and (\d+) die sets of (\d+) parts/, all = f => [...(run.exec(read(f)) || [])].slice(1).join(), pieces = f => +((/([\d,]+) placed parts/.exec(read(f)) || [])[1] || 'none').replace(/,/g, ''), n = pieces('docs/strip-and-die.md'), shown = +(/<b>([\d,]+)<\/b><span>Pieces of strips and dies/.exec(read('index.html')) || ['', 'none'])[1].replace(/,/g, '');
  for (const f of ['README.md', 'docs/method.md']) T.ok(`${f}: strips and die sets opened in OpenCascade`, all(f) && all(f) === all('docs/strip-and-die.md'), `${all(f)} against ${all('docs/strip-and-die.md')}`);
  T.ok('README.md: pieces opened in OpenCascade', pieces('README.md') === n, `${pieces('README.md')} against ${n}`); T.ok('index.html: pieces opened in OpenCascade', shown === Math.floor(n / 100) * 100, `${shown} against ${n}`); }
for (const [, name] of STAGES) T.ok(`the stage “${name}” is explained`, read('docs/method.md').includes(`| ${name}: `));

// ---------- every name that the app shows has a row ----------
const row = name => page.includes(`\n| ${name} |`) || page.includes(`\n| ${name}, for every`) || page.includes(`\n| ${name} (`), all = (files, re) => [...new Set(files.flatMap(f => [...code(f).matchAll(re)].map(m => m[1])))];
const rules = all(['tooling.js', 'stations.js', 'dieset.js', 'shapetools.js', 'hardware.js', 'plates.js'], /say\('[\w-]+', '([^']+)'/g).filter(n => !['Strip', 'Finished part'].includes(n)); T.ok('the rules were found in the code', rules.length > 60, String(rules.length));
for (const n of rules) T.ok(`rule “${n}” has a row`, row(n));
for (const n of all(['dieset.js'], /chk\('[\w-]+', '([^']+)'/g)) T.ok(`check “${n}” has a row`, row(n));
for (const n of all(['proof.js'], /add\('[\w-]+', '([^']+)'/g)) T.ok(`proof “${n}” has a row`, row(n));
// names and questions that are put together while the die is designed
const plain = s => s.replace(/, (section|station) \d+$/, '').replace(/^Why an? [\d.]+ mm die plate\?$/, 'Why this thickness of the die plate?').replace(/^Why an? .+ press\?$/, 'Why this press?').replace(/^Why \d+ springs Ø[\d.]+ mm\?$/, 'Why these springs?').replace(/^Why \d+ die sections\?$/, 'Why more than one die section?');
const seen = new Set(); for (const [dir, name, mat, V] of [['samples', 'tray', 'dc01', 1e5], ['samples', 'drawn-cup', 'dc04', 1e5], ['samples', 'faulty', 'dc01', 2e4]]) { const { plan, die } = run(open(dir, name), setOf(mat, V)); if (!T.ok(`${name} gets a die`, plan && die)) continue; for (const q of [...plan.reasons, ...die.reasons]) seen.add(plain(q.q)); for (const x of die.checks) seen.add(plain(x.name)); for (const p of words.partsOf(die)) for (const y of p.why) seen.add(plain(y.name)); }
for (const q of all(['layout.js', 'dieset.js'], /'((?:Why|How|Which|Where) [^'?]+\?)/g)) seen.add(q);
for (const n of seen) T.ok(`“${n}” is explained`, row(n) || page.includes(`| ${n} /`) || page.includes(`/ ${n} |`));

// ---------- links and file names ----------
const pages = ['README.md', 'CHANGELOG.md', 'python/README.md', 'tests/README.md', 'desktop/README.md', ...fs.readdirSync(path.join(root, 'docs')).filter(f => f.endsWith('.md')).map(f => `docs/${f}`)].filter(f => fs.existsSync(path.join(root, f)));
// the anchor that GitHub makes of a heading
const anchors = text => new Set([...text.replace(/```[\s\S]*?```/g, '').matchAll(/^#{1,6} +(.+)$/gm)].map(m => m[1].trim().toLowerCase().replace(/[`*]/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/ /g, '-')));
// a link inside this repository, also when it is written as an address on GitHub: does its file exist, and its heading?
const site = 'https://github.com/ajus00/sheet-metal-feasibility-checker/';
function link(f, to) {
  const own = to.startsWith(site) && /^(?:blob|tree)\/main\/(.*)$/.exec(to.slice(site.length)); if (/^(https?:|mailto:|data:)/.test(to) && !own) return;
  const [address, hash] = (own ? own[1] : to).split('#'), file = address.split('?')[0], at = file ? (own ? file : path.join(path.dirname(f), file)) : f, there = fs.existsSync(path.join(root, at));
  if (!T.ok(`${f}: ${to}`, there, 'no such file') || !hash) return; if (at.endsWith('.md')) T.ok(`${f}: ${to}`, anchors(read(at)).has(hash), 'no such heading'); else if (at.endsWith('.html')) T.ok(`${f}: ${to}`, read(at).includes(`id="${hash}"`), 'no such place on the page');
}
const known = new Set(), walk = d => { for (const e of fs.readdirSync(path.join(root, d), { withFileTypes: true })) if (!['.git', 'node_modules', 'web'].includes(e.name)) { if (e.isDirectory()) walk(path.join(d, e.name)); else known.add(e.name); } }; walk('.');
for (const f of pages) {
  const text = read(f), body = text.replace(/```[\s\S]*?```/g, '');
  for (const [, to] of body.matchAll(/\]\(([^)\s]+)\)|<(?:a|img|source)[^>]* (?:href|src|srcset)="[^"]+"/g)) if (to) link(f, to);
  for (const [, to] of body.matchAll(/ (?:href|src|srcset)="([^"]+)"/g)) link(f, to.split(' ')[0]);
  // the changelog may name files of older versions
  if (f !== 'CHANGELOG.md') for (const [, name] of body.matchAll(/`(?:[\w.-]+\/)*([\w-]+\.(?:js|mjs|py|ps1|go|yml|css))`/g)) T.ok(`${f} names ${name}`, known.has(name), 'no such file');
}

// ---------- the project page ----------
const home = read('index.html'), samples = fs.readdirSync(path.join(root, 'samples')).map(f => f.replace('.step', ''));
for (const [, list] of home.matchAll(/ (?:href|src|srcset)="([^"]+)"/g)) for (const to of list.split(', ').map(x => x.split(' ')[0])) { link('index.html', to); const id = /^app\/\?sample=([\w-]+)$/.exec(to); if (id) T.ok(`index.html: ${to}`, samples.includes(id[1]), 'no such sample'); }
// a picture that no page shows is one that nobody keeps up to date
const shown = [...pages, 'index.html', 'app/index.html', 'python/notebooks/06_strip_layout_and_progressive_die.ipynb', 'tools/build_desktop.py'].map(f => read(f)).join('\n');
for (const f of fs.readdirSync(path.join(root, 'assets')).filter(f => f !== 'pins.json' && f !== 'card.jpg')) T.ok(`assets/${f} is used`, shown.includes(f), 'no page shows it');
T.end();
