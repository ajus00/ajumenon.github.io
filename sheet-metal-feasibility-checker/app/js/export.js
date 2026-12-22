// Hand-off files: flat pattern SVG (mm), DXF text, change list CSV, strip and die STEP, parts list CSV,
// report HTML, JSON summary, Claude context. No page elements in this file, so the command line can use it too.
import { G } from './geom2d.js';
import { esc } from './charts.js';
import { fmtN as f, KIND } from './tooling.js';
import { typeName } from './layout.js';
import { stripSvgFile } from './stripview.js';
import { stripSolids } from './dieset.js';
import { writeStep } from './stepout.js';
import { NB, cap, dot, an, usd, val, added, stationOf, checkVal, mass, sourcesOf, STATE, partsOf, dropped, searchSteps, leftOver, loadLine, costNote, COST_HEAD, costRows, stripLine, checkLine } from './explain.js';

const r3 = x => Math.round(x * 1000) / 1000;
const money = (x, cur = 'USD') => new Intl.NumberFormat('en', { style: 'currency', currency: cur, maximumFractionDigits: x < 10 ? 2 : 0 }).format(x);

export function flatSvgFile(res) {
  const d = res.design; const outer = d.outer[0].pts; const bb = G.bbox(outer); const m = 5;
  const W = bb.w + 2 * m, H = bb.h + 2 * m; const X = p => r3(p[0] - bb.x0 + m), Y = p => r3(bb.y1 - p[1] + m);
  const path = P => P.map((p, i) => (i ? 'L' : 'M') + X(p) + ' ' + Y(p)).join(' ') + ' Z';
  let s = `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${r3(W)}mm" height="${r3(H)}mm" viewBox="0 0 ${r3(W)} ${r3(H)}">\n`;
  s += `<title>Flat pattern, ${r3(res.t)} mm ${esc(res.mat.name)}</title>\n<g id="CUT" fill="none" stroke="#000" stroke-width="0.1">\n<path d="${path(outer)}"/>\n${d.inner.map(h => `<path d="${path(h.pts)}"/>`).join('\n')}\n</g>\n`;
  for (const dir of ['up', 'down']) {
    const bs = d.bends.filter(b => b.direction === dir); if (!bs.length) continue;
    s += `<g id="BEND_${dir.toUpperCase()}" fill="none" stroke="${dir === 'up' ? '#0050c8' : '#c83200'}" stroke-width="0.1" stroke-dasharray="${dir === 'up' ? '4 1.5' : '1 1'}">\n`;
    for (const b of bs) { const c = b.center; s += `<line x1="${X(c[0])}" y1="${Y(c[0])}" x2="${X(c[1])}" y2="${Y(c[1])}"><title>Bend ${b.id + 1} ${dir} ${r3(b.angle)}° R${r3(b.R)}</title></line>\n`; }
    s += `</g>\n`;
  }
  return s + `</svg>\n`;
}

export function flatDxf(res) {
  const d = res.design; const L = [];
  const add = (...a) => L.push(...a.map(String));
  add(0, 'SECTION', 2, 'HEADER', 9, '$INSUNITS', 70, 4, 0, 'ENDSEC');
  add(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, 3);
  for (const [n, c] of [['CUT', 7], ['BEND_UP', 5], ['BEND_DOWN', 1]]) add(0, 'LAYER', 2, n, 70, 0, 62, c, 6, n === 'CUT' ? 'CONTINUOUS' : 'DASHED');
  add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  const line = (lay, a, b) => add(0, 'LINE', 8, lay, 10, r3(a[0]), 20, r3(a[1]), 30, 0, 11, r3(b[0]), 21, r3(b[1]), 31, 0);
  for (const P of [d.outer[0].pts, ...d.inner.map(h => h.pts)]) for (let i = 0; i < P.length; i++) line('CUT', P[i], P[(i + 1) % P.length]);
  for (const b of d.bends) line(b.direction === 'up' ? 'BEND_UP' : 'BEND_DOWN', b.center[0], b.center[1]);
  add(0, 'ENDSEC', 0, 'EOF');
  return L.join('\n') + '\n';
}

export function changesCsv(app) {
  const rows = [['#', 'Change', 'Reason (finding)', 'Rule', 'Severity']];
  app.mods.forEach((m, i) => rows.push([i + 1, m.label, m.title, m.src || '', m.sev || '']));
  return csv(rows);
}

// ---------- strip and die ----------
const csv = rows => rows.map(r => r.map(x => `"${String(x ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n') + '\r\n';
const plain = s => String(s).replace(/\u00a0/g, ' ');
export function partsCsv(S) {
  const rows = [['No.', 'Part', 'Station', 'Pieces', 'Material', 'Hardness', 'Size', 'Mass each, kg', 'Standard', 'Rule', 'Reason']];
  partsOf(S).forEach((c, i) => rows.push([i + 1, c.name, (c.sts || []).map(k => k + 1).join(' '), c.qty, c.mat === 'bought' ? 'bought part' : c.mat, c.hard, c.size, c.kg.toFixed(3), c.std || '', c.why.map(w => `${w.name} ${plain(val(w))}: ${w.how}`).join(' | '), c.why.map(w => w.why).join(' | ')]));
  return '\ufeff' + csv(rows);
}
const node = c => c.at.map((p, i) => ({ name: c.at.length > 1 ? `${c.name} (${i + 1})` : c.name, solid: c.solid, color: c.color, place: p }));
const fileName = n => n.toLowerCase().replace(/ø/g, 'd').replace(/×/g, 'x').replace(/[^a-z0-9.]+/g, '-').replace(/^-|-$/g, '');
// { filename, data } of one hand-off file; kind: strip, stripsvg, die, bom, part:<id>; null while there is nothing to save
export function toolFile(kind, base, L, S) {
  if (!L || !L.win) return null; const step = (name, title, children) => ({ filename: `${base}-${name}.step`, data: writeStep({ name: title, children }, { file: `${base}-${name}.step` }) });
  if (kind === 'stripsvg') return { filename: `${base}-strip.svg`, data: '<?xml version="1.0" encoding="UTF-8"?>\n' + stripSvgFile(L) };
  if (kind === 'strip') return step('strip', `${base} strip`, (S ? S.comps.filter(c => c.grp === 'strip') : stripSolids(L)).flatMap(node));
  if (!S) return null; if (kind === 'bom') return { filename: `${base}-die-parts.csv`, data: partsCsv(S) };
  if (kind.startsWith('part:')) { const c = S.comps[+kind.slice(5)]; return step(fileName(c.name), c.name, [{ name: c.name, solid: c.solid, color: c.color, place: { o: [0, 0, 0], x: [1, 0, 0], z: [0, 0, 1] } }]); }
  const grp = (name, g) => ({ name, children: S.comps.filter(c => g.includes(c.grp)).flatMap(node) });
  return step('die-set', `${base} die set`, [grp('Lower half', ['lower', 'eject']), grp('Lifters', ['lift', 'liftspring']), grp('Stripper', ['stripper', 'spring']), grp('Upper half', ['upper']), grp('Strip', ['strip'])]);
}

// ---------- the analysis as data ----------
const ruleJson = r => ({ name: r.name, value: typeof r.v === 'number' ? r3(r.v) : r.v, unit: r.unit, formula: r.how, numbers: r.sub, why: r.why, source: named(r.src) });
const named = ids => sourcesOf(ids).map(s => s.full || s.t);
const askJson = q => ({ question: q.q, answer: q.a, because: q.how, source: named(q.src) });
export function stripJson(P, set) {
  if (!P) return null; if (!P.win) return { possible: false, reason: P.fail, rejected: dropped(P).map(d => ({ layout: d.name, reason: d.why })) };
  const w = P.win, D = w.detail, c = w.cost;
  return {
    possible: true, layout: stripLine(P), layout_id: w.type, chosen_by: w === P.auto ? 'lowest price' : 'user', pitch_mm: r3(D.p), strip_width_mm: r3(D.W), parts_per_stroke: w.out, material_utilisation: r3(w.util), strokes_per_minute: Math.round(c.spm), press_tonnes: P.press,
    forces_kN: { cutting: r3(D.F.cut), forming: r3(D.F.form), blank_holding: r3(D.F.hold), stripping: r3(D.F.strip), total: r3(D.F.total) }, die_cost: Math.round(c.tool),
    stations: D.stations.map(s => ({ n: s.n, name: s.name, why: s.why, force_kN: r3(s.F) })), method: searchSteps(P).map(([step, text]) => ({ step, text })), reasons: P.reasons.map(askJson),
    layouts: P.list.map(q => ({ id: q.type, layout: typeName(q), angle_deg: q.deg, stations: q.nSt, cost_per_part: r3(q.cost.total), metal: r3(q.cost.mat), press_time: r3(q.cost.press), set_up: r3(q.cost.setup), die: r3(q.cost.die), after_the_die: r3(q.cost.after), ranked_at: r3(q.score), cautions: q.cautions.map(x => x.text) })), rejected: dropped(P).map(d => ({ layout: d.name, reason: d.why })),
    not_in_this_die: leftOver(P), rules: Object.values(D.rules).map(ruleJson),
  };
}
export function dieJson(S) {
  if (!S) return null; const p = S.press;
  return {
    press: { load_t: r3(p.t), size_t: p.rated, stroke_mm: p.stroke, shut_height_mm: r3(p.shut), die_shoes_mm: p.bed.map(r3) }, mass_kg: Math.round(S.mass.all), upper_half_kg: Math.round(S.mass.upper), cutting_clearance_mm: r3(S.clearance), strip_lift_mm: r3(S.lift), pieces: partsOf(S).reduce((n, c) => n + c.qty, 0),
    checks: S.checks.map(c => ({ name: c.name, value: r3(c.v), unit: c.unit, limit: c.lim, result: STATE[c.st].toLowerCase(), formula: c.how, numbers: c.sub, why: c.why, source: named(c.src) })), decisions: S.reasons.map(askJson),
    parts: partsOf(S).map((c, i) => ({ n: i + 1, name: c.name, stations: (c.sts || []).map(k => k + 1), pieces: c.qty, material: c.mat === 'bought' ? 'bought part' : c.mat, hardness: c.hard || null, size: c.size, mass_kg: r3(c.kg), standard: c.std || null, rules: c.why.map(ruleJson) })),
  };
}
export function summaryJson(app, die = null) {
  const r = app.res; if (!r || !r.ok) return { file: app.fileName, verdict: r && r.verdict, findings: r ? r.issues.map(i => ({ severity: i.sev, title: i.title })) : [] };
  const best = r.rec.best ? r.rec.best.o : null, b = r.strips.blank.best;
  return {
    file: app.fileName, material: r.mat.name, thickness_mm: r.t, annual_volume: app.set.volume, production_years: app.set.years,
    verdict: { score: r.verdict.score, label: r.verdict.label },
    findings: r.issues.map(i => ({ severity: i.sev, title: i.title, detail: i.detail, rule: i.src, fixes: (i.fixes || []).map(f => f.label) })),
    applied_changes: app.mods.map(m => m.label),
    flat_blank_mm: [r3(r.meas.bbox.w), r3(r.meas.bbox.h)], net_area_mm2: Math.round(r.meas.area), cut_length_mm: Math.round(r.meas.cut),
    bends: r.design.bends.map(b => ({ n: b.id + 1, direction: b.direction, angle_deg: r3(b.angle), inside_radius_mm: r3(b.R), k_factor: r3(b.K), bend_allowance_mm: r3(b.BA), length_mm: r3(b.length) })),
    drawn: r.ctx.draw ? { punch_diameter_mm: r3(r.ctx.draw.d), blank_diameter_mm: r.ctx.draw.Dblank, draw_ratio: r3(r.ctx.draw.beta), draws: r.ctx.draw.stages.length, ldr: r3(r.ctx.draw.ldr) } : null,
    recommended_process: best ? { name: best.name, unit_cost: r3(r.rec.best.unit), tooling: Math.round(best.tool), lead_time: best.lead } : null,
    processes: r.opts.list.map(o => ({ name: o.name, feasible: o.ok, unit_cost_at_volume: r3(o.unit(app.set.volume)), tooling: Math.round(o.tool), lead_time: o.lead, notes: o.ok ? o.note : (o.why || []).join('; ') })),
    strip_layout: stripJson(r.plan, app.set), die_set: dieJson(die),
    blanking_layout: { rows: b.rows.length, angle_deg: b.deg, pitch_mm: r3(b.p), strip_width_mm: r3(b.W), material_utilisation: r3(b.rows.length * r.meas.area / (b.p * b.W)) },
  };
}
// the same without the long lists, short enough for a question to Claude
export function claudeContext(app, die = null) {
  const J = summaryJson(app, die), short = r => ({ name: r.name, value: `${r.value} ${r.unit || ''}`.trim(), formula: r.formula, numbers: r.numbers });
  if (J.strip_layout && J.strip_layout.rules) J.strip_layout.rules = J.strip_layout.rules.map(short);
  if (J.die_set) { J.die_set.parts = J.die_set.parts.map(p => `${p.pieces} × ${p.name}, ${p.size}${p.material ? `, ${p.material}` : ''}`); J.die_set.checks = J.die_set.checks.map(c => ({ ...short(c), limit: c.limit, result: c.result })); }
  return JSON.stringify(J);
}

// ---------- report ----------
const CSS = `:root{color-scheme:light}*{box-sizing:border-box}body{font:16px/1.55 -apple-system,BlinkMacSystemFont,Inter,"Segoe UI",Roboto,Arial,sans-serif;color:#111216;max-width:1040px;margin:48px auto 80px;padding:0 28px}h1{font-size:38px;line-height:1.1;letter-spacing:-.022em;margin:0 0 8px}h2{font-size:28px;line-height:1.15;letter-spacing:-.018em;margin:64px 0 8px}h3{font-size:19px;letter-spacing:-.012em;margin:36px 0 8px}p{margin:0 0 12px}h2+p{color:#474b53;max-width:70ch}a{color:#0a5bd3;text-decoration:none}
table{border-collapse:collapse;width:100%;font-size:14px;font-variant-numeric:tabular-nums}th,td{text-align:left;padding:10px 14px 10px 0;border-bottom:1px solid #e3e6eb;vertical-align:top}th{font-size:13px;color:#474b53}.r{text-align:right}td.r{white-space:nowrap}.muted{color:#60656e}.small{font-size:13px;color:#60656e}
.chip{display:inline-block;padding:1px 10px;border-radius:99px;font-size:13px;font-weight:600;background:#eceef2;white-space:nowrap}.critical,.bad{background:#fde8e8;color:#a3171c}.major,.warn{background:#fff1e0;color:#8a4500}.minor{background:#e8f0fd;color:#083f99}.good{background:#e4f4ec;color:#12603c}svg,img{max-width:100%;height:auto;display:block}.big{font-size:52px;font-weight:600;letter-spacing:-.03em;line-height:1}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:24px;margin:24px 0 28px}.stats b{display:block;font-size:30px;font-weight:600;letter-spacing:-.025em;line-height:1.1}.stats b small{font-size:15px;font-weight:500;color:#474b53}.stats span{font-size:14px;color:#474b53}figure{margin:20px 0}figcaption{margin-top:8px;font-size:14px;color:#60656e}.fig{border-radius:16px;overflow:hidden;background:#f4f5f7}
dl.qa{display:grid;gap:14px;margin:0}dl.qa dt{font-weight:600}dl.qa dd{margin:2px 0 0;color:#474b53;max-width:78ch}ol,ul{padding-left:20px;margin:0}li{margin:0 0 8px;max-width:78ch}.calc{color:#60656e}@media print{body{margin:0;max-width:none;font-size:11pt}h2{break-after:avoid}h3{break-after:avoid}tr,figure,.stats{break-inside:avoid}}`;
const table = (head, rows, right = []) => `<table><tr>${head.map((h, i) => `<th${right.includes(i) ? ' class="r"' : ''}>${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map((c, i) => `<td${right.includes(i) ? ' class="r"' : ''}>${c}</td>`).join('')}</tr>`).join('')}</table>`;
const stats = L => `<div class="stats">${L.map(([v, u, t]) => `<div><b>${v}<small>${NB}${u}</small></b><span>${t}</span></div>`).join('')}</div>`;
const asked = L => `<dl class="qa">${L.map(q => `<div><dt>${esc(q.q)} ${esc(q.a)}</dt><dd>${esc(q.how)}${q.src ? ` <span class="muted">${links(q.src)}</span>` : ''}</dd></div>`).join('')}</dl>`;
const links = ids => sourcesOf(ids).map(s => (s.u ? `<a href="${esc(s.u)}">${esc(s.t)}</a>` : esc(s.t))).join('; ');
const calc = r => `${esc(dot(cap(r.how)))}${r.sub && r.sub !== r.how ? ` <span class="calc">${esc(r.sub)}</span>` : ''}`;
const ruleRows = L => L.map(r => [`<b>${esc(r.name)}</b>`, esc(val(r)), calc(r), esc(r.why || ''), `<span class="muted">${links(r.src)}</span>`]);

function stripSection(P, set) {
  let h = '<h2>Strip layout</h2>'; const no = dropped(P), noList = no.length ? `<h3>Ways that cannot be built</h3><ul>${no.map(d => `<li><b>${esc(d.name)}</b>: ${esc(d.why)}.</li>`).join('')}</ul>` : '';
  if (!P.win) return h + `<p>No strip layout: ${esc(dot(P.fail))}</p>` + noList;
  const w = P.win, D = w.detail, c = w.cost, mine = w !== P.auto, left = leftOver(P);
  h += `<p>${esc(stripLine(P))}: ${mine ? 'the layout chosen by hand' : `the best of ${P.tried} layouts tried`}, ${usd(c.total)} a part at ${set.volume.toLocaleString('en')} a year.</p><figure>${stripSvgFile(P, 984)}<figcaption>Every station as it looks after its stroke, seen from above. The strip feeds from left to right, along the grain.</figcaption></figure>`;
  h += stats([[f(D.p, 1), 'mm', 'Pitch'], [f(D.W, 1), 'mm', 'Strip width'], [f(w.util * 100, 0), '%', 'Of the strip becomes part'], [f(c.spm * w.out, 0), '/min', 'Parts a minute']]);
  h += `<h3>How it was found</h3><ol>${searchSteps(P).map(([a, b]) => `<li><b>${esc(a)}.</b> ${esc(b)}</li>`).join('')}</ol>`;
  h += `<h3>Why this layout</h3>${asked(P.reasons)}`;
  h += `<h3>Stations</h3>${table(['No.', 'What happens', 'Why here', 'Force'], D.stations.map(s => [s.n, `<b>${esc(s.name)}</b>`, esc(s.why), s.F ? f(s.F, 0) + NB + 'kN' : '–']), [3])}<p class="small" style="margin-top:12px">${esc(loadLine(P))}</p>`;
  h += `<h3>Price of every layout</h3>${table(COST_HEAD, costRows(P).map((r, i) => r.map((x, k) => (k ? esc(x) : `<b>${esc(x)}</b>${P.list[i].cautions.length ? `<br><span class="muted">${esc(added(P.list[i]))}</span>` : ''}`))), [1, 2, 3, 4, 5, 6, 7])}<p class="small" style="margin-top:12px">${esc(costNote(P, set))}</p>${noList}`;
  if (left.length) h += `<h3>Not in this die, or to watch</h3><ul>${left.map(m => `<li>${esc(m)}</li>`).join('')}</ul>`;
  return h + `<h3>Every rule used for the strip</h3>${table(['Rule', 'Value', 'How', 'Why', 'Source'], ruleRows(Object.values(D.rules)))}`;
}
function dieSection(S, pics) {
  const p = S.press, L = partsOf(S), n = L.reduce((s, c) => s + c.qty, 0), N = S.D.N;
  let h = `<h2>Die set</h2><p>${cap(an(N))} ${N}-station die for ${an(p.rated)} ${p.rated} t press, ${n} pieces. ${checkLine(S)}</p>`;
  for (const [src, text] of pics) h += `<figure class="fig"><img src="${src}" alt="${esc(text)}"></figure><p class="small">${esc(text)}</p>`;
  h += stats([[f(p.t, 0), 't', `Press load, ${f(p.t / p.rated * 100, 0)} % of the press`], [f(p.shut, 0), 'mm', `Shut height; needs ${p.stroke} mm of stroke`], [`${f(p.bed[0], 0)} × ${f(p.bed[1], 0)}`, 'mm', 'Die shoes'], [f(S.mass.all, 0), 'kg', `Whole die, ${f(S.mass.upper, 0)} kg in the upper half`]]);
  h += `<h3>Checks</h3>${table(['Check', 'Result', 'Value', 'Limit', 'How', 'Why'], S.checks.map(c => [`<b>${esc(c.name)}</b>`, `<span class="chip ${c.st}">${STATE[c.st]}</span>`, esc(checkVal(c)), esc(c.lim), calc(c), esc(c.why)]))}`;
  h += `<h3>Why it is built this way</h3>${asked(S.reasons)}`;
  return h + `<h3>Parts list</h3>${table(['No.', 'Part', 'Pieces', 'Material', 'Size', 'Mass each', 'What sized it'], L.map((c, i) => [i + 1, `<b>${esc(c.name)}</b>${c.sts ? `<br><span class="muted">${stationOf(c)}</span>` : ''}`, c.qty, `${esc(c.mat === 'bought' ? 'Bought part' : c.mat)}${c.hard ? `<br><span class="muted">${esc(c.hard)}</span>` : ''}`, `${esc(c.size)}${c.std ? `<br><span class="muted">${esc(c.std)}</span>` : ''}`, mass(c.kg), c.why.map(w => `${esc(w.name)}: ${calc(w)}`).join('<br>')]), [2, 5])}`;
}
// app: { res, fileName, set, mods }; die: the die set, or null; pics: [[image address, caption], …]
export function reportHtml(app, die = null, pics = []) {
  const r = app.res, J = summaryJson(app, die), vol = new Intl.NumberFormat('en').format(app.set.volume), sev = { critical: 'Critical', major: 'Major', minor: 'Minor', info: 'Note' }, used = new Set();
  let h = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Feasibility report: ${esc(app.fileName)}</title><style>${CSS}</style></head><body>`;
  h += `<h1>Sheet metal feasibility report</h1><p class="muted">${esc(app.fileName)} · ${r.ctx.mat ? `${esc(r.ctx.mat.name)}, ${f(r.ctx.t, 2)} mm · ` : ''}${vol} parts a year · ${new Date().toISOString().slice(0, 10)}</p>`;
  h += `<p style="margin-top:28px"><span class="big">${r.verdict.score}</span> of 100 · <b>${esc(r.verdict.label)}</b></p>`;
  if (J.recommended_process) h += `<p>Recommended process: <b>${esc(J.recommended_process.name)}</b>, about ${money(J.recommended_process.unit_cost)} a part including tooling of ${money(J.recommended_process.tooling)} over ${app.set.years} years. Tooling lead time ${esc(J.recommended_process.lead_time)}.</p>`;
  h += `<h2>Findings</h2>${r.issues.length ? table(['Severity', 'Finding', 'Why', 'Rule'], r.issues.map(i => [`<span class="chip ${i.sev}">${sev[i.sev]}</span>`, `<b>${esc(i.title)}</b>`, esc(i.detail || ''), `<span class="muted">${esc(i.src || '')}</span>`])) : '<p>No findings.</p>'}`;
  if (app.mods.length) h += `<h2>Changes requested from design</h2>${table(['No.', 'Change', 'Reason'], app.mods.map((m, i) => [i + 1, esc(m.label), esc(m.title)]))}`;
  if (r.ok) {
    h += `<h2>Flat pattern</h2><figure>${flatSvgFile(r).replace(/^<\?xml[^>]*>\s*/, '').replace(/stroke-width="0\.1"/g, `stroke-width="${r3(Math.max(r.meas.bbox.w, r.meas.bbox.h) / 450)}"`)}<figcaption>${f(J.flat_blank_mm[0], 1)} × ${f(J.flat_blank_mm[1], 1)} mm. Dashed lines bend up, dotted lines bend down.</figcaption></figure>`;
    if (J.bends.length) h += table(['Bend', 'Direction', 'Angle', 'Inside radius', 'K', 'Allowance', 'Length'], J.bends.map(b => [b.n, b.direction, b.angle_deg + '°', b.inside_radius_mm + ' mm', b.k_factor, b.bend_allowance_mm + ' mm', b.length_mm + ' mm']), [2, 3, 4, 5, 6]);
    h += `<h2>Process options</h2><p>Price per part at ${vol} a year, tooling included.</p>${table(['Process', 'Price per part', 'Tooling', 'Lead time', 'Notes'], J.processes.slice().sort((a, b) => (b.feasible - a.feasible) || a.unit_cost_at_volume - b.unit_cost_at_volume).map(p => [`<b>${esc(p.name)}</b>`, p.feasible ? money(p.unit_cost_at_volume) : '–', p.feasible ? money(p.tooling) : '–', esc(p.lead_time), `<span class="muted">${p.feasible ? '' : 'Not feasible: '}${esc(p.notes)}</span>`]), [1, 2])}`;
    if (r.plan) h += stripSection(r.plan, app.set); if (die) h += dieSection(die, pics);
    const D = r.plan && r.plan.win ? r.plan.win.detail : null; for (const w of [...(D ? [...Object.values(D.rules), ...r.plan.reasons] : []), ...(die ? [...die.checks, ...die.reasons, ...die.comps.flatMap(c => c.why)] : [])]) for (const k of w.src || []) used.add(k);
    if (used.size) h += `<h2>Sources of the tool design rules</h2>${table(['Source', 'Type'], sourcesOf([...used]).sort((a, b) => Object.keys(KIND).indexOf(a.k) - Object.keys(KIND).indexOf(b.k)).map(s => [s.u ? `<a href="${esc(s.u)}">${esc(s.full || s.t)}</a>` : esc(s.full || s.t), KIND[s.k]]))}`;
  }
  h += `<h2>Limits</h2><p>An early-stage estimate from public design guidelines and textbook models. Material data are typical values, so replace them with mill certificate data. Prices use generic hourly rates and tooling formulas. The die is a first design for discussion: a toolmaker has to check it before steel is cut.</p>`;
  return h + `</body></html>`;
}
