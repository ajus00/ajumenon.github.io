// Every file the page can save, for every part of the test set, as drawn and with all changes accepted: closed outlines of
// the right size, pages and lists without a broken word, and no price where there must be none.
//   node tests/js/files.mjs [part,part]
import { PARTS, SAMPLES } from './cases.mjs';
import { BROKEN, Report, accepted, cheaper, only, open, run, setOf } from './lib.mjs';
import { files, loadStep } from '../../tools/engine.mjs';
import { NO_PRICE } from '../../app/js/answer.js';
import { flatSpot, pinned } from '../../app/js/pins.js';

const T = new Report('files'), pick = only(), VOID = new Set(['meta', 'br', 'img', 'hr', 'input', 'link', 'col', '?xml', '!doctype']);

// tags that are not closed, or closed in the wrong order
function unbalanced(s) {
  const open = []; for (const m of s.replace(/<style[\s\S]*?<\/style>/g, '').matchAll(/<(\/?)([!?a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>/g)) { const tag = m[2].toLowerCase(); if (VOID.has(tag) || m[3].trim().endsWith('/')) continue; if (!m[1]) { open.push(tag); continue; } if (open.pop() !== tag) return `</${tag}> at ${m.index}`; }
  return open.length ? `<${open.pop()}> stays open` : '';
}
const visible = s => s.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ').replace(/&amp;/g, '&');
// an amount that is there but is written as nothing: a part of 0.1 g has no mass of 0 g
const nothing = s => { const m = /(^|[^\d.,–-])\$?0(\.0+)?\s(g|kg|kN)\b(?! a)|\$0(\.0+)?(?![\d.,])/.exec(s); return m ? s.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ') : ''; };
const broken = s => { const m = BROKEN.exec(s); return m ? s.slice(Math.max(0, m.index - 60), m.index + 40).replace(/\s+/g, ' ') : ''; };
// the entities of an R12 file, each as its group codes
function entities(dxf) { const L = dxf.split('\r\n'), out = []; let now = null, on = false; for (let i = 0; i + 1 < L.length; i += 2) { const k = +L[i], v = L[i + 1]; if (k === 2 && v === 'ENTITIES') on = true; if (!on) continue; if (k === 0) { if (now) out.push(now); now = { type: v }; } else if (now) now[k] = [1, 2, 3, 6, 8].includes(k) ? v : +v; } return out.filter(e => ['LINE', 'ARC', 'CIRCLE', 'TEXT'].includes(e.type)); }
// joins lines and arcs to outlines, in the order in which they are written; gives the area of every closed one and the number of open ones
function outlines(E) {
  const areas = E.filter(e => e.type === 'CIRCLE').map(e => Math.PI * e[40] ** 2), same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 2e-3, turn = s => ({ a: s.b, b: s.a, bow: -s.bow }); let now = [], loose = 0;
  const S = E.filter(e => e.type === 'LINE' || e.type === 'ARC').map(e => { if (e.type === 'LINE') return { a: [e[10], e[20]], b: [e[11], e[21]], bow: 0 }; const p = w => [e[10] + e[40] * Math.cos(w * Math.PI / 180), e[20] + e[40] * Math.sin(w * Math.PI / 180)], w = (((e[51] - e[50]) % 360 + 360) % 360) * Math.PI / 180; return { a: p(e[50]), b: p(e[51]), bow: e[40] ** 2 / 2 * (w - Math.sin(w)) }; });
  for (let s of S) {
    if (now.length === 1 && !same(s.a, now[0].b) && !same(s.b, now[0].b)) now = [turn(now[0])]; const end = now.length ? now[now.length - 1].b : null;
    if (end && same(s.b, end) && !same(s.a, end)) s = turn(s); if (end && !same(s.a, end)) { loose++; now = []; } now.push(s);
    if (now.length > 1 && same(s.b, now[0].a)) { areas.push(Math.abs(now.reduce((q, { a, b, bow }) => q + (a[0] * b[1] - b[0] * a[1]) / 2 + bow, 0))); now = []; }
  }
  return { areas: areas.sort((x, y) => y - x), loose: loose + (now.length ? 1 : 0) };
}
const rows = s => s.replace(/^\ufeff/, '').trim().split('\r\n').map(l => [...l.matchAll(/"((?:[^"]|"")*)"/g)].map(m => m[1])), nulls = (x, at = '', out = []) => { if (x === null) out.push(at.replace(/\.\d+/g, '')); else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) nulls(v, at ? `${at}.${k}` : k, out); return out; };
// what may be empty in the data file: a note that is not there, a dimension that a finding does not have, ideas that
// nobody has calculated
const EMPTY = /(^|\.)(cheaper|thickness_mm|detail|dimension|now_mm|need_mm|needed_mm|note|hardness|standard|die_set|strip_layout|compared_with|springback_deg|question_for_tooling|marked|drawn|drawn\.flange_diameter_mm|drawn\.upper_radius_mm|processes|cheapest_by_volume(\.to)?)$/;

for (const c of [...SAMPLES, ...PARTS]) {
  if (pick && !pick.includes(c.name)) continue; const p = open(c.dir, c.name), first = run(p, setOf(c.mat, c.volume));
  for (const [when, r] of [['as drawn', first], ['changed', accepted(p, setOf(c.mat, c.volume))]]) {
    if (when === 'changed' && !r.changes.length) continue; const { res } = r, a = { name: `${c.name}.step`, res, res0: first.res, set: r.set, mods: r.changes || [], kept: {}, sign: {}, cmp: null, alts: c.dir === 'samples' && res.ok && !res.stop ? cheaper(r) : undefined }, get = k => files.fileOf(k, c.name, a), say = `${c.name} ${c.mat} ${when}`, A = res.answer;
    for (const k of ['report', 'sign']) {
      const h = get(k).data, t = visible(h); T.ok(`${say}, ${k}: whole words`, !broken(t), broken(t)); T.ok(`${say}, ${k}: no amount of nothing`, !nothing(t), nothing(t)); T.same(`${say}, ${k}: tags`, unbalanced(h), ''); T.ok(`${say}, ${k}: gives the answer`, t.includes(A.title), A.title); T.ok(`${say}, ${k}: nothing is loaded or run`, !/<script|\son\w+=|src="(?!data:)|url\((?!data:|#|"data:)/i.test(h));
      if (k === 'report') for (const i of res.issues) T.ok(`${say}, report: names ${i.code}`, t.includes(i.title), i.title); if (A.key === 'no') T.ok(`${say}, ${k}: no price`, t.includes(NO_PRICE) && !/\$\d/.test(t)); if (res.stop) T.ok(`${say}, ${k}: no price without an answer`, !/\$\d/.test(t));
      // every change has its number beside its text, and once more in the picture where it has a place on the flat pattern
      const N = pinned(a).filter(q => k === 'report' || q.mod || q.cls === 'ask' || A.must.includes(q.issue)), beside = q => h.split(`<i class="pin ${q.cls}">${q.n}</i>`).length - 1; for (const q of N) if (k === 'report' || q.cls !== 'ask') T.same(`${say}, ${k}: number ${q.n}`, beside(q), 1);
      if (first.res.ok && !first.res.ctx.draw) T.same(`${say}, ${k}: numbers in the picture`, [...h.matchAll(/font-weight="600" fill="#fff">(\d+)<\/text>/g)].map(m => +m[1]), N.filter(q => flatSpot(q.where, first.res)).map(q => q.n));
    }
    const mail = files.summaryText(a), J = JSON.parse(get('json').data), text = JSON.stringify(J); T.ok(`${say}, e-mail: whole words`, !broken(mail) && mail.includes(A.title), broken(mail)); if (A.key === 'no' || res.stop) T.ok(`${say}, e-mail: no price`, !/\$\d/.test(mail));
    T.ok(`${say}, data: whole words`, !/undefined|NaN|\[object /.test(text), broken(text)); T.same(`${say}, data: nothing missing`, [...new Set(nulls(J))].filter(k => !EMPTY.test(k)), []);
    if (!res.ok) { T.ok(`${say}: no drawing of a part that is not understood`, !get('dxf') && !get('svg')); continue; }
    for (const x of a.alts || []) T.ok(`${say}, report and data: ${x.label}`, visible(get('report').data).includes(x.label) && J.cheaper.some(q => q.idea === x.label && q.because === x.why && q.saves_per_part > 0));
    // the drawing: every outline closed, the areas make up the part, a slit is the only open line
    const dxf = get('dxf').data, E = entities(dxf), cut = outlines(E.filter(e => e[8] === 'CUT')), S = res.meas.shapes || [], slits = S.reduce((s, x) => s + x.slit.length, 0), net = cut.areas[0] - cut.areas.slice(1).reduce((s, v) => s + v, 0), want = res.meas.area;
    T.ok(`${say}, DXF: R12 and whole`, /AC1009/.test(dxf) && dxf.trim().endsWith('EOF') && !/undefined|NaN|Infinity/.test(dxf)); T.same(`${say}, DXF: open lines`, cut.loose, slits); T.ok(`${say}, DXF: area ${net.toFixed(1)} mm²`, Math.abs(net / want - 1) < 0.002, `${want.toFixed(1)} mm² in the model`); T.same(`${say}, DXF: bend lines`, E.filter(e => e.type === 'LINE' && /^BEND_/.test(e[8])).length, res.design.bends.length);
    const svg = get('svg').data; T.same(`${say}, SVG: tags`, unbalanced(svg), ''); T.ok(`${say}, SVG: whole`, !/undefined|NaN|Infinity/.test(svg));
    const csv = get('csv'); T.ok(`${say}, list of changes`, !a.mods.length === !csv); if (csv) { const R = rows(csv.data); T.ok(`${say}, list of changes: ${R.length - 1} rows`, R.length === a.mods.length + 1 && R.every(q => q.length === R[0].length) && !BROKEN.test(csv.data)); }
    if (!r.plan || !r.plan.win) { T.ok(`${say}: no strip, so no strip files`, !get('strip') && !get('stripsvg')); continue; }
    const strip = get('stripsvg').data; T.same(`${say}, strip drawing: tags`, unbalanced(strip), ''); T.ok(`${say}, strip drawing: whole`, !/undefined|NaN|Infinity/.test(strip));
    if (r.die) { const R = rows(get('bom').data); T.ok(`${say}, parts list: ${R.length - 1} rows`, R.length > 10 && R.every(q => q.length === R[0].length) && !BROKEN.test(R.flat().join(' ')), broken(R.flat().join(' '))); const one = get('part:0'); T.same(`${say}, ${one.filename}: solids`, loadStep(one.data).bodies.length, 1); }
  }
  console.log(`${c.name} ${c.mat}`);
}
T.end();
