// The strip and the die in words: what every station does, why it is there, what it costs, and which press takes it.
import { lineChart, dataTable } from './charts.js';
import { TYPES, typeName } from './layout.js';
import { fmtN as f } from './tooling.js';
import { an, cap, dot, val, mass, force, checkVal, STATE, partsOf, stationOf, dropped, searchSteps, proofLine, proofOf, leftOver, loadLine, costNote, redrawn, COST_HEAD, costRows, added, checkLine, drivers, yearsOf, feedChart, stationNote, startFor, startRows, START_HEAD } from './explain.js';
import { startSay, START_WHY } from './start.js';
import { cash, roughly, money, toShop } from './money.js';
import { weeks } from './cost.js';
import { pressRate } from './press.js';
import { NB, num, mm, plural, list, clean, icon, figures, facts, fold, stateMark, ruleHtml, whyHtml, source } from './ui.js';
import { head, btn, lines, next, noPart } from './panels.js';

const COLORS = { one: 'var(--s1)', two: 'var(--s2)', pair: 'var(--s3)', link: 'var(--s4)', single: 'var(--s5)', double: 'var(--s6)', cup1: 'var(--s1)', cup2: 'var(--s2)' };
const files = (a, L) => `<h3>Files</h3><div class="actions">${L.map(([k, t]) => btn('save', t, { v: k })).join('')}</div><p class="msg" data-msg role="status"></p>`;
// the strip and the die are worked out for every part, also when another way is cheaper
function aside(a, what) {
  if (a.res.answer.key === 'no') return noPart(a); const r = a.res, o = r.rec && r.rec.chosen ? r.rec.chosen.o : null; if (!o || o.id === 'prog') return ''; const pays = r.rec.cross.find(c => c.to === 'prog' && c.V > a.set.volume), prog = r.opts.list.find(x => x.id === 'prog'), die = (prog && prog.say) || 'a progressive die';
  return `<div class="note"><p>This part is planned with <b>${clean(o.say)}</b>, not with ${die}. This is what ${what === 'strip' ? 'its strip' : 'its die'} would look like${prog && prog.ok ? `: ${cash(prog.unit(a.set.volume))} a part` : ''}${pays ? `. It pays above about ${num(+pays.V.toPrecision(2))} parts a year` : ''}.</p>${prog && prog.ok ? `<button class="lnk" type="button" data-act="process" data-v="prog">Plan the part with ${die}</button>` : ''}</div>`;
}
const waiting = (title, text) => `${head(title, clean(text))}<p class="note">This takes a second or two.</p>`;
export function stripTitle(a) {
  const L = a.res.plan; if (!a.res.ok || a.res.stop) return { title: 'No strip yet', lead: 'First solve what has to change.' }; if (!a.ready) return { title: 'Designing the strip', lead: '' }; if (!L || !L.win) return { title: 'No strip for this part', lead: L ? cap(dot(L.fail)) : '' };
  const D = L.win.detail; return { title: `${typeName(L.win)}, ${D.N} stations`, lead: 'The strip feeds from left to right, along the grain. Select a station to see why it is there.' };
}
// the chosen station, with its tools
function station(a, tools) {
  const L = a.res.plan, D = L.win.detail, s = a.st == null ? null : D.stations[a.st]; if (!s) return ''; const T = L.die, C = T ? T.comps.filter(c => c.sts && c.sts.includes(a.st) && c.grp !== 'strip') : [];
  return `<div class="card2"><div class="phd"><h3>Station ${s.n}: ${clean(s.name)}</h3><button class="x" type="button" data-act="station" data-v="${a.st}" aria-label="Close">${icon('close')}</button></div><p>${clean(s.why)}</p><p>${s.F ? `It takes ${force(s.F)}.` : 'It takes no force.'}</p>${tools && C.length ? `<div class="stbtns">${C.map(c => `<button type="button" data-act="part" data-v="${c.id}">${clean(c.name)}${c.qty > 1 ? ` × ${c.qty}` : ''}</button>`).join('')}</div>` : C.length ? `<div class="actions">${btn('stationtools', 'See its tools in 3D')}</div>` : ''}</div>`;
}
const bars = L => { const mx = Math.max(...L.list.map(c => c.score)); return L.list.map(c => { const on = c === L.win; return `<button type="button" class="pick${on ? ' on' : ''}" data-act="layout" data-v="${c.type}" aria-pressed="${on}"><span class="nm">${clean(typeName(c))}${c === L.auto ? '<em>Best</em>' : ''}</span><b>${cash(c.cost.total)}</b><i style="--v:${(c.cost.total / mx * 100).toFixed(1)}%;--x:${((c.score - c.cost.total) / mx * 100).toFixed(1)}%"></i><span class="sub">${c.nSt} stations, ${f(c.util * 100, 0)}${NB}% of the strip used${c.out > 1 ? `, ${c.out} parts a stroke` : ''}${c.cautions.length ? `. Ranked with ${clean(added(c))}` : ''}</span></button>`; }).join(''); };
const rejected = L => { const no = dropped(L); return no.length ? `<ul class="no">${no.map(c => `<li><b>${clean(c.name)}</b> cannot be built: ${clean(c.why)}.</li>`).join('')}</ul>` : ''; };

// where the front edge of a new strip has to stand, and what it crosses on its way through the die
function starting(L) {
  const S = startFor(L), w = startSay(S), rows = startRows(S); return `<h3>How to start a new strip</h3><p>Put its front edge <b>${clean(w.place)}</b>. ${clean(w.cross)}</p><p>${clean(`${w.stop} ${w.good}`.trim())}</p>${rows.length ? fold('Tools that the front edge crosses', `${dataTable(START_HEAD, rows)}<p class="src" style="margin-top:8px">${clean(START_WHY)}</p>`, 'start') : ''}`;
}
export function stripPanel(a) {
  const r = a.res, L = r.plan; if (!r.ok || r.stop) return `${head('No strip yet', 'A strip only makes sense once the part itself can be made.')}<div class="actions">${btn('step', 'What to change', { v: 'findings' })}</div>`; if (!a.ready) return waiting('Designing the strip', 'Every way of carrying the part is tried at every angle.');
  if (!L || !L.win) return `${head('No strip for this part', L ? clean(cap(dot(L.fail))) : '')}${L ? rejected(L) : ''}${next(a, 'strip')}`;
  const w = L.win, D = w.detail, c = L.cost || w.cost, V = a.set.volume, left = leftOver(L), mine = w !== L.auto, ds = drivers(L, a.set), adds = r.answer.adds;
  return `${head(`${D.N} stations in a strip`, `${clean(typeName(w))}: ${mine ? 'your choice' : `the best of ${num(L.tried)} layouts tried`}. The strip moves on by one pitch at every stroke; each station adds one step, and the last one lets the part go.`)}${aside(a, 'strip')}${station(a)}
  ${figures([[f(D.p, 1), 'mm', 'Pitch, how far the strip moves'], [f(D.W, 1), 'mm', 'Strip width'], [f(w.util * 100, 0), '%', `Of the strip becomes part, ${mass(c.gross - c.net)} is scrap`], [num(Math.round(c.spm * w.out)), 'a minute', `Parts${w.out > 1 ? `, ${w.out} at every stroke` : ''}`]])}
  <h3>Why this strip</h3>${whyHtml(L.reasons)}
  ${left.length || adds.length ? `<h3>Where your design costs a step</h3>${lines([...adds.map(x => `<li><b>${clean(x.text)}</b><br>${clean(x.why)}</li>`), ...left.map(x => `<li>${clean(x)}</li>`)])}` : ''}
  ${starting(L)}
  <h3>What drives the price</h3><table><thead><tr><th>One more or one less</th><th class="r">Per part</th><th class="r">Per year</th></tr></thead><tbody>${ds.map(d => `<tr><td>${clean(d[0])}<br><span class="src">${clean(cap(d[2]))}</span></td><td class="r">${cash(d[1])}</td><td class="r">${roughly(d[1] * V)}</td></tr>`).join('')}</tbody></table>
  <h3>Other ways to carry the part</h3><p>Choose one to see it. The dies are estimated for this list.${redrawn(L)}</p><div class="picks">${bars(L)}</div>${rejected(L)}
  <h3>How it was worked out</h3><p class="note">${clean(proofLine(L))}</p>
  ${fold(`The ${proofOf(L).length} points of this proof`, `<ul class="rules">${proofOf(L).map(x => `<li class="rule"><div><b>${clean(x.name)}</b>${icon('tick', 20, 'var(--good)')}</div><p>${clean(dot(cap(x.v)))} ${clean(x.how)}</p></li>`).join('')}</ul>`, 'proof')}  ${fold('How the layout was found', `<ol class="plainl">${searchSteps(L).map(([h, t]) => `<li><b>${clean(h)}</b><br>${clean(t)}</li>`).join('')}</ol>`, 'found')}${fold('Price against the angle of the part', '<div class="chart" id="ch-angle"></div><p class="small">Before the stations are worked out. A gap is an angle that breaks a rule.</p>', 'angle')}${fold('Price of every layout', `${dataTable(COST_HEAD, costRows(L))}<p class="src" style="margin-top:8px">${clean(costNote(L, a.set))}</p>`, 'prices')}${fold(`The ${Object.keys(D.rules).length} rules used for the strip`, `<ul class="rules">${Object.values(D.rules).map(ruleHtml).join('')}</ul>`, 'rules')}<p class="src" style="margin-top:14px">${clean(loadLine(L))} ${clean(stationNote(L))}</p>
  ${files(a, [['strip', 'Strip (STEP)'], ['stripsvg', 'Drawing (SVG)']])}${next(a, 'strip')}`;
}
// price against the angle of the part in the strip, one line for every way of carrying it
export function angleChart(a, root) {
  const host = root.querySelector('#ch-angle'), P = a.res.plan; if (!host || !P || !P.win) return; const S = [], ys = [], w = P.win, k = money().rate;
  for (const t of Object.keys(COLORS)) { const L = P.scan[t]; if (!L || L.length < 3) continue; const Q = L[L.length - 1].deg < 180 ? [...L, ...L.map(q => ({ ...q, deg: q.deg + 180 }))] : L; let run = [], first = true; const end = () => { if (run.length > 1) { S.push({ name: TYPES[t].name, color: COLORS[t], pts: run, noLegend: !first }); first = false; } run = []; }; for (const q of Q) { if (q.ok || (q.detail && q.nSt)) { const y = q.est * k; run.push([q.deg, y]); ys.push(y); } else end(); } end(); }
  if (!S.length) { host.innerHTML = '<p>A round blank costs the same at every angle.</p>'; return; } const lo = Math.min(...ys), hi = Math.max(...ys), at = w.est * k, fm = v => cash(v / k);
  lineChart(host, { aria: 'Price of one part against the angle of the part in the strip', height: 280, x: { min: 0, max: 360, ticks: [0, 90, 180, 270, 360], label: 'Angle of the part in the strip', fmt: v => v + '°' }, y: { min: Math.max(0, lo - (hi - lo) * 0.12), max: hi + (hi - lo) * 0.08, label: 'Price of one part', fmt: fm }, series: S, marks: at ? [{ x: w.deg, y: at, label: 'chosen', color: 'var(--ink)', tip: [['Angle', w.deg + '°'], ['Price', fm(at)]] }] : [], tipTitle: x => `${Math.round(x)}°`, tipFmt: fm, tipSort: 'asc' });
}

// ---------- die ----------
function partCard(a, S) {
  const c = S.comps[a.part], strip = c.grp === 'strip', all = strip ? null : partsOf(S).find(q => q.ids.includes(c.id)); return `<div class="card2"><div class="phd"><h3>${clean(c.name)}</h3><button class="x" type="button" data-act="part" data-v="" aria-label="Close">${icon('close')}</button></div>${facts([['Pieces', `${c.qty}${all && all.qty > c.qty ? ` here, ${all.qty} in the die` : ''}${c.sts ? `, ${stationOf(c)}` : ''}`], ['Size', clean(c.size)], c.mat ? ['Material', `${clean(c.mat === 'bought' ? 'Bought part' : c.mat)}${c.hard ? `, ${clean(c.hard)}` : ''}`] : null, c.std ? ['Standard', clean(c.std)] : null, ['Weight', `${mass(c.kg)}${c.qty > 1 ? ' each' : ''}`]])}<h4>${strip ? 'What it shows' : 'Why this size'}</h4><ul class="rules">${c.why.map(ruleHtml).join('')}</ul><div class="actions">${btn('save', 'Save this part (STEP)', { v: `part:${a.part}` })}</div></div>`;
}
const checkRow = c => `<details class="qa chk" data-k="chk-${clean(c.id)}"><summary><span>${stateMark(c.st)}<span><b>${clean(c.name)}</b><em>${clean(checkVal(c))}, ${clean(c.lim)}</em></span></span></summary><div><p>${clean(dot(cap(c.how)))} <span class="calc">${clean(c.sub)}</span></p><p>${clean(c.why)}</p><p class="src">${source(c.src)}</p></div></details>`;
function pressPart(a, S) {
  const p = S.press, P = p.fit.press, own = a.set.presses && a.set.presses.length, T = p.fit.tests, small = p.others.filter(q => own || q.press.t <= P.t).slice(-12);
  return `<h3>The press</h3><p>${p.ok ? `A <b>${clean(P.name)}</b> press is the cheapest one per part that passes every test: ${num(Math.round(p.spm))} strokes a minute at ${cash(p.rate)} an hour.` : `No press in ${own ? 'your' : 'the'} list passes every test. The ${clean(P.name)} press comes closest.`}</p>
  <table><thead><tr><th>Test</th><th class="r">Needs</th><th class="r">Has</th></tr></thead><tbody>${T.map(x => `<tr><td>${stateMark(x.st)} ${clean(x.name)}</td><td class="r">${f(x.needs, x.needs < 10 ? 1 : 0)}</td><td class="r">${f(x.has, x.has < 10 ? 1 : 0)}${x.unit === '°' ? '' : NB}${clean(x.unit)}</td></tr>`).join('')}</tbody></table>
  ${small.length ? fold('Why not another press?', lines(small.map(q => `<li><b>${clean(q.press.name)}</b><br>${clean(cap(q.fails.map(x => `${x.name.toLowerCase()}: ${x.how}`).join('; ')))}.</li>`)), 'press') : ''}
  ${fold('How long the strip has to move', `<p>The ram goes up and down once per turn. The strip can only move while the ram is higher than ${mm(p.free, 0)}: then the stripper has let go, the bent shapes are clear and the pilots are out.</p><div class="chart" id="ch-feed"></div><p class="small">Half a turn, 180°, is comfortable. Below 150° the strip is still moving when the pilots come down.</p>`, 'feed')}
  <p style="margin-top:10px"><button class="lnk" type="button" data-act="step" data-v="shop">${own ? 'Change your list of presses' : 'Enter the presses of your shop'}</button></p>`;
}
export function diePanel(a) {
  const r = a.res, L = r.plan; if (!r.ok || r.stop) return `${head('No die yet', 'A die only makes sense once the part itself can be made.')}<div class="actions">${btn('step', 'What to change', { v: 'findings' })}</div>`; if (!a.ready) return waiting('Designing the die', 'Punches, plates, springs, lifters and press are worked out from the strip.');
  const S = L && L.die; if (!S) return `${head('No die for this part', L && L.win ? 'The die could not be designed for this strip. Choose another way of carrying the part.' : 'There is no strip, so there is no die.')}${next(a, 'die')}`;
  const D = S.D, p = S.press, o = r.opts.list.find(x => x.id === 'prog'), C = partsOf(S), count = C.reduce((s, c) => s + c.qty, 0), bad = S.checks.filter(c => c.st !== 'good'), good = S.checks.filter(c => c.st === 'good');
  if (a.part != null && S.comps[a.part]) return `${partCard(a, S)}<p style="margin-top:18px">Click another part in the model, or close this card to see the whole die.</p>`;
  return `${head(`A die with ${D.N} stations`, `${num(count)} pieces, each sized by a rule you can read. Click a part in the model to see its size, its material and the rule behind it.`)}${aside(a, 'die')}${station(a, true)}
  ${figures([[f(p.t, 0), 't', `Press load, ${f(p.t / p.rated * 100, 0)}${NB}% of ${an(p.rated)} ${p.rated} t press`], [f(S.mass.all, 0), 'kg', `Whole die, ${f(S.mass.upper, 0)}${NB}kg in the upper half`], [`${f(p.bed[0], 0)} × ${f(p.bed[1], 0)}`, 'mm', `Die shoes, ${f(p.shut, 0)}${NB}mm high when closed`], [weeks(o.weeks).replace(' weeks', ''), 'weeks', 'Until the first good parts']])}
  <h3>Is it a good die?</h3><p>${clean(checkLine(S))} Each was calculated afterwards from the finished model.</p><div class="chks">${bad.map(checkRow).join('')}</div>${good.length ? fold(`${plural(good.length, 'check')} passed`, good.map(checkRow).join(''), 'good') : ''}
  ${pressPart(a, S)}
  <h3>Why it is built this way</h3>${whyHtml(S.reasons)}
  <h3>Tools, station by station</h3><div class="stbtns">${D.stations.map(s => `<button type="button" data-act="station" data-v="${s.n - 1}"${D.ops.some(q => q.st === s.n - 1) ? '' : ' disabled'}><span class="n">${s.n}</span>${clean(s.name)}</button>`).join('')}</div>
  ${fold(`List of ${C.length} different parts`, `<table><thead><tr><th>Part</th><th class="r">Pieces</th><th>Material</th></tr></thead><tbody>${C.map(c => `<tr><td><button type="button" class="lnk" data-act="part" data-v="${c.id}">${clean(c.name)}</button><br><span class="src">${clean(c.size)}${c.sts ? `, ${stationOf(c)}` : ''}</span></td><td class="r">${c.qty}</td><td>${clean(c.mat === 'bought' ? 'Bought part' : c.mat)}${c.hard ? `<br><span class="src">${clean(c.hard).replace(/ /g, NB)}</span>` : ''}</td></tr>`).join('')}</tbody></table>`, 'parts')}
  <div class="legend dkey"><span><i style="background:#d9822b"></i>Cuts</span>${D.kind === 'flat' ? '' : '<span><i style="background:#c2571a"></i>Forms</span>'}<span><i style="background:#3f9b6b"></i>Pilots</span><span><i style="background:#8fb3dc"></i>Strip</span><span><i style="background:#6f9f8a"></i>Lifters</span></div>
  <p class="note warn">A first design to talk about. A toolmaker checks clearance, hardness and springback before any steel is cut.</p>${files(a, [['die', 'Die set (STEP)'], ['bom', 'Parts list (CSV)']])}${next(a, 'die')}`;
}
export function feedPlot(a, root) { const host = root.querySelector('#ch-feed'), S = a.res.plan && a.res.plan.die; if (host && S) lineChart(host, feedChart({ S: S.press.S, free: S.press.free }).cfg); }
export { val, list, STATE, pressRate, yearsOf, toShop };
