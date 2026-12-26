// The command line check gives the answers of the page, saves its files, and says in words what went wrong.
//   node tests/js/command.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { BROKEN, Report, accepted, open, read, root, run, setOf } from './lib.mjs';
import { check, filesOf, text } from '../../tools/check.mjs';
import { files } from '../../tools/engine.mjs';

const T = new Report('command'), script = path.join(root, 'tools/check.mjs');
const cli = (args, input) => { const q = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8', input, maxBuffer: 1 << 28 }); return { code: q.status, out: q.stdout, err: q.stderr.trim() }; };
const step = (dir, name) => ({ step: read(dir, `${name}.step`), name: `${name}.step` }), data = a => { const J = files.summaryJson(a); delete J.date; return JSON.parse(JSON.stringify(J)); };

// the same data as the page, as drawn and with every change
for (const [name, mat] of [['faulty', 'dc01'], ['drawn-cup', 'dc04']]) {
  const p = open('samples', name), a = run(p, setOf(mat, 2e4)), b = accepted(p, setOf(mat, 2e4)), page = (r, mods) => data({ name: `${name}.step`, res: r.res, set: r.set, mods, kept: {}, sign: {}, cmp: null });
  const mine = check({ ...step('samples', name), settings: { matId: mat } }), all = check({ ...step('samples', name), settings: { matId: mat }, acceptAll: true });
  T.same(`${name}: the data of the page`, data(mine), page(a, [])); T.same(`${name}: with every change`, data(all), page(b, b.changes)); for (const x of [mine, all]) for (const r of [false, true]) { const t = text(x, r); T.ok(`${name}: whole words`, !BROKEN.test(t), (t.match(BROKEN) || [])[0]); }
  T.same(`${name}: every file`, filesOf(all).map(f => f.filename).sort(), [...(all.mods.length ? ['-changes.csv'] : []), '-data.json', '-die-parts.csv', '-die-set.step', '-feasibility-report.html', '-flat.dxf', '-flat.svg', '-page-to-sign.html', '-strip.step', '-strip.svg'].map(x => name + x));
}

// one change at a time, by the beginning of its text
const one = check({ ...step('samples', 'faulty'), accept: ['Make it', 'flange 2 mm'] }); T.same('two changes by their text', one.mods.map(m => m.label), ['Make it after bending', 'Flange 2 mm longer']); T.ok('a hole made after bending changes nothing in CAD', !one.mods[0].cad && /Nothing to change in CAD/.test(one.mods[0].free) && files.summaryJson(one).accepted_changes[0].in_cad === false);

const cover = check({ ...step('tests/parts', '01-cover'), acceptAll: true, ideas: true }), gap = check({ ...step('tests/parts', '01-cover'), accept: ['stop 2 flanges'] }); T.ok('ideas in the data and in the text', files.summaryJson(cover).cheaper[0].idea === 'Stop 2 flanges 2 mm before the corners' && files.summaryJson(cover).cheaper[0].saves_per_part > 0.2 && /What would make it cheaper\n-+\n {2}Stop 2 flanges 2 mm/.test(text(cover)), JSON.stringify(files.summaryJson(cover).cheaper)); T.same('an idea is accepted by its text', [gap.mods.map(m => m.label), gap.res.rec.best.o.id], [['Stop 2 flanges 2 mm before the corners'], 'prog']); T.ok('without being asked for, there are none', files.summaryJson(gap).cheaper === null);

// two versions of a part
const pair = check({ ...step('tests/parts', '20-bracket-holes-moved-4.5'), old: step('tests/parts', '02-bracket-slots') }), J = files.summaryJson(pair).compared_with; T.ok('what changed between two versions', J.changes.length === 1 && J.changes[0].was === 6 && J.changes[0].now === 10.5, JSON.stringify(J.changes)); T.same('which agreed changes are done', J.agreed_changes.map(x => x.state), ['done', 'open']); T.same('what the old die needs', J.existing_die.stations, [1]);
{
  const E = J.existing_die, t = text(pair, false), all = text(pair, true); T.same('what the change costs, stage by stage', E.cost_of_the_change.map(s => s.stage), ['Before the design', 'Before heat treatment', 'After the steel is cut']); T.ok('each amount with its lines', E.cost_of_the_change.every(s => Math.abs(s.lines.reduce((q, l) => q + l.value, 0) - s.amount) < 0.01)); T.same('the tools that are used again, counted', E.tools_used_again, ['2 punches for hole Ø5 (station 1)']);
  T.ok('the same in the text', t.includes('What it means for the die of the old version') && E.cost_of_the_change.every(s => t.includes(s.stage)) && /1\. New inserts\. The punch for hole Ø5 stays/.test(t), t.slice(t.indexOf('What it means'), t.indexOf('What it means') + 900)); T.ok('the method only with --rules', !t.includes('How are the two dies compared?') && all.includes('How are the two dies compared?')); T.ok('whole words for two versions', !BROKEN.test(all), (all.match(BROKEN) || [])[0]);
  const none = files.summaryJson(check({ ...step('tests/parts', '14-good-bracket'), old: step('tests/parts', '15-declared-inch') })).compared_with; T.ok('the same part twice: the die stays as it is', none.same && /stays as it is/.test(none.existing_die.answer), JSON.stringify(none).slice(0, 200));
  const two = ['--old-changed', null].map(x => cli(['samples/faulty-2.step', '--old', 'samples/faulty.step', '--json', ...(x ? [x] : [])])), D = two.map(r => JSON.parse(r.out).compared_with.existing_die); T.same('--old-changed: a die for the old version with its changes', D.map(d => [d.old_version, d.stations.length, d.every_station]), [['with its agreed changes', 1, false], ['as drawn', 6, true]]);
}

// as a program: exit codes, saved files, one request as JSON
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'check-')), r1 = cli(['samples/l-bracket.step', '--out', dir]); T.same('yes ends with 0', [r1.code, r1.err], [0, '']); T.same('nine files are saved, no list of changes', fs.readdirSync(dir).length, 9); fs.rmSync(dir, { recursive: true });
T.same('no ends with 2', cli(['tests/parts/s07b-hem-closed.step', '-m', 'dp600']).code, 2); const js = cli(['samples/z-bracket.step', '--json']); T.same('data as JSON', JSON.parse(js.out).answer.result, 'yes');
const pipe = cli(['--pipe'], JSON.stringify({ ...step('samples', 'tray'), files: false })), P = JSON.parse(pipe.out); T.ok('a request on standard input', pipe.code === 0 && P.data.answer.result === 'if' && P.text.length > 1000 && P.rules_text.length > P.text.length && !Object.keys(P.files).length);
for (const [what, args, says] of [['an unknown material', ['samples/tray.step', '-m', 'unobtainium'], /^Unknown material unobtainium\. Known: dc01/], ['a layout that does not work', ['samples/tray.step', '-l', 'link'], /^Layout link does not work for this part\. These do: /], ['a change that is not offered', ['samples/tray.step', '--accept', 'paint it'], /^No suggested change starts with "paint it"\. This part offers: /], ['a file that is not STEP', ['tests/parts/18-not-a-step.step'], /not a STEP file/i], ['a file that is not there', ['nothing.step'], /no such file/], ['a volume below 0', ['samples/tray.step', '-v', '-5'], /./]]) { const q = cli(args); T.ok(`${what} is refused in words`, q.code === 1 && says.test(q.err) && !/\n\s+at /.test(q.err), `${q.code} ${q.err.slice(0, 160)}`); }
T.end();
