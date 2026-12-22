// Sheet metal feasibility checker: page controller.
import { loadStep, V } from './step.js';
import { analyzeBody, makeFolder } from './sheet.js';
import * as Mt from './materials.js';
import { prepare, evaluate, planTooling } from './pipeline.js';
import { recommend, DEFAULT_RATES } from './process.js';
import { SRC, STD_T } from './rules.js';
import { Viewer, fallbackMesh } from './viewer.js';
import { tessellate } from './tess.js';
import { lineChart, dataTable, esc } from './charts.js';
import { drawFlat } from './draw2d.js';
import { Tooling } from './toolui.js';
import { TSRC, KIND } from './tooling.js';
import * as Ex from './export.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const nf = d => new Intl.NumberFormat('en', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmt = (x, d = 0) => nf(d).format(x);
const r3s = x => { if (!x) return 0; const p = 10 ** (Math.floor(Math.log10(Math.abs(x))) - 2); return Math.round(x / p) * p; };
const money = x => (x < 0 ? '−' : '') + '$' + (Math.abs(x) >= 1000 ? fmt(r3s(Math.abs(x)), 0) : fmt(Math.abs(x), 2));
const toolMoney = x => x < 1 ? 'None' : money(x);
const NB = ' ';
const mm = (x, d) => fmt(x, d ?? (Math.abs(x) >= 100 ? 0 : 1)) + NB + 'mm';
const nextFrame = () => new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));

const SAMPLES = [
  { id: 'tray', name: 'Tray with four flanges, 1.2 mm', mat: 'dc01' },
  { id: 'l-bracket', name: 'L-bracket, 2 mm', mat: 'dc01' },
  { id: 'u-channel', name: 'U-channel, 2 mm 6061-T6', mat: 'al6061t6' },
  { id: 'z-bracket', name: 'Z-bracket, 1.5 mm', mat: 'dc01' },
  { id: 'flat-plate', name: 'Flat plate with slot, 1.5 mm', mat: 'dc01' },
  { id: 'drawn-cup', name: 'Drawn cup with flange, 1 mm', mat: 'dc04' },
];
const PROC_COLOR = { laser: 'var(--s1)', turret: 'var(--s2)', compound: 'var(--s3)', line: 'var(--s4)', prog: 'var(--s5)', transfer: 'var(--s6)', fine: 'var(--s7)', 'draw-single': 'var(--s7)', roll: 'var(--s8)', hydro: 'var(--s8)' };
const SEV = { critical: { label: 'Critical', color: 'var(--st-crit)', icon: '<path d="M8.5 2h7L22 8.5v7L15.5 22h-7L2 15.5v-7z"/><path d="m15 9-6 6M9 9l6 6"/>' }, major: { label: 'Major', color: 'var(--st-serious)', icon: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>' }, minor: { label: 'Minor', color: 'var(--st-warn)', icon: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4M12 16h.01"/>' }, info: { label: 'Note', color: 'var(--ink-3)', icon: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>' } };
const icon = (paths, color, size = 18) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;
const TONE = { good: { color: 'var(--good)', icon: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>' }, warn: { color: 'var(--warn)', icon: SEV.major.icon }, bad: { color: 'var(--bad)', icon: SEV.critical.icon } };

const KEY = 'sheet-metal-check-v1';
const DEF = { matId: 'dc01', volume: 20000, years: 5, kOverride: null, rates: { laser: 110, brake: 75, press: 120 } };
const app = { set: { ...DEF, ...load() }, mods: [], res: null, res0: null, sel: null, pick: null, fileName: '', sampleId: null, parsed: null, meshes: null, an: null, base: null, folder: null, altToken: 0 };
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function keep() { try { localStorage.setItem(KEY, JSON.stringify(app.set)); } catch { } }
const settings = () => ({ matId: app.set.matId, volume: app.set.volume, kOverride: app.set.kOverride, rates: { ...DEFAULT_RATES, laser: app.set.rates.laser, turret: app.set.rates.laser * 0.77, brake: app.set.rates.brake, press: app.set.rates.press, smallPress: app.set.rates.press * 0.62, transfer: app.set.rates.press * 1.5, years: app.set.years } });

// ---------- setup ----------
// the 3D view needs three.js (from a CDN) and WebGL; without them every other part of the page still works
const noView = { setModel() {}, canFold: () => false, setFold() {}, highlight() {}, paint() {}, fit() {}, snapshot: () => null, off: true };
let viewer;
try {
  if (!window.THREE || !window.THREE.OrbitControls) throw new Error('three.js did not load');
  const probe = document.createElement('canvas'); if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('WebGL is off');
  viewer = new Viewer($('#viewer'));
} catch (e) {
  console.warn('3D view unavailable:', e.message); viewer = noView; app.noGL = true;
  const msg = document.createElement('p'); msg.className = 'vnote';
  msg.textContent = /WebGL/.test(e.message) ? 'The 3D view needs WebGL, which this browser has turned off. The checks, flat pattern, costs and strip layout below still work.' : 'The 3D view could not load its graphics library. The checks, flat pattern, costs and strip layout below still work.';
  $('#viewer').appendChild(msg); $('#fitBtn').hidden = true;
}
for (const s of SAMPLES) $('#sample').insertAdjacentHTML('beforeend', `<option value="${s.id}">${esc(s.name)}</option>`);
$('#sample').insertAdjacentHTML('afterbegin', '<option value="" disabled>Choose a sample part</option>');
const GROUPS = [['steel', 'Carbon and galvanised steel'], ['ahss', 'Advanced high-strength steel'], ['stainless', 'Stainless steel'], ['aluminium', 'Aluminium'], ['copper', 'Copper alloys'], ['titanium', 'Titanium']];
$('#mat').innerHTML = GROUPS.map(([g, n]) => `<optgroup label="${n}">${Mt.MATERIALS.filter(m => m.group === g).map(m => `<option value="${m.id}">${esc(m.name)}</option>`).join('')}</optgroup>`).join('');
function fillSettings() { $('#mat').value = app.set.matId; $('#vol').value = app.set.volume; $('#years').value = app.set.years; $('#kf').value = app.set.kOverride ?? ''; $('#rLaser').value = app.set.rates.laser; $('#rBrake').value = app.set.rates.brake; $('#rPress').value = app.set.rates.press; }
fillSettings();


function status(text, spin = true) { const el = $('#vstatus'); if (!text) { el.hidden = true; return; } el.hidden = false; el.querySelector('.spin').hidden = !spin; $('#vstatusText').textContent = text; }

// ---------- loading ----------
async function openSample(id) {
  const s = SAMPLES.find(x => x.id === id); if (!s) return;
  status('Loading the sample part');
  try {
    const r = await fetch('samples/' + id + '.json'); if (!r.ok) throw new Error('HTTP ' + r.status);
    const buf = new TextEncoder().encode((await r.json()).step);
    app.set.matId = s.mat; fillSettings(); keep();
    await openBuffer(buf, id + '.step', id);
  } catch (e) { status('Could not load the sample: ' + e.message, false); }
}
async function openFile(file) {
  if (!file) return;
  if (!/\.(step|stp)$/i.test(file.name)) { status('Choose a .step or .stp file', false); return; }
  status('Reading ' + file.name);
  const buf = new Uint8Array(await file.arrayBuffer());
  $('#sample').value = '';
  await openBuffer(buf, file.name, null);
}
async function openBuffer(buf, name, sampleId) {
  await nextFrame();
  let parsed;
  const text = new TextDecoder().decode(buf);
  try { parsed = loadStep(text); }
  catch (e) { status('This file could not be read as STEP: ' + e.message, false); return; }
  if (!parsed.bodies.length) { status('No solid body found in this file. Export the part as a solid, not as surfaces.', false); return; }
  keepFile(sampleId ? '' : text);
  app.parsed = parsed; app.fileName = name; app.sampleId = sampleId; app.mods = []; app.sel = null; app.pick = null;
  app.meshes = new Map();
  const bodies = parsed.bodies; $('#bodyRow').hidden = bodies.length < 2;
  $('#body').innerHTML = bodies.map((b, i) => `<option value="${i}">Body ${i + 1} (${b.brep.faces.length} faces)</option>`).join('');
  // pick the body with the most faces by default
  let bi = 0; bodies.forEach((b, i) => { if (b.brep.faces.length > bodies[bi].brep.faces.length) bi = i; }); $('#body').value = bi;
  await analyse(bi);
  $('#sampleNote').textContent = sampleId ? `Showing a sample part: ${SAMPLES.find(s => s.id === sampleId).name}. Open your own STEP file to check it.` : `Showing ${name}.`;
}
function meshFor(body, i) {
  if (!app.meshes.has(i)) { let m = null; try { m = tessellate(body.brep); } catch (e) { console.warn(e); } app.meshes.set(i, m); }
  return app.meshes.get(i);
}
function meshFaces(m) {
  const pos = m.attributes.position.array, nor = m.attributes.normal ? m.attributes.normal.array : null, idx = m.index.array;
  return m.brep_faces.map(bf => { let area = 0; const samples = []; const step = Math.max(1, Math.floor((bf.last - bf.first + 1) / 60));
    for (let t = bf.first; t <= bf.last; t++) { const a = idx[3 * t], b = idx[3 * t + 1], c = idx[3 * t + 2]; const A = [pos[3 * a], pos[3 * a + 1], pos[3 * a + 2]], B = [pos[3 * b], pos[3 * b + 1], pos[3 * b + 2]], C = [pos[3 * c], pos[3 * c + 1], pos[3 * c + 2]]; area += V.len(V.cross(V.sub(B, A), V.sub(C, A))) / 2; if (nor && (t - bf.first) % step === 0 && samples.length < 60) samples.push({ p: A, n: V.norm([nor[3 * a], nor[3 * a + 1], nor[3 * a + 2]]) }); }
    return { area, samples }; });
}
async function analyse(i) {
  status('Meshing the model'); await nextFrame();
  const body = app.parsed.bodies[i]; const mesh = meshFor(body, i);
  status('Recognising sheet metal features'); await nextFrame();
  let an;
  try { an = analyzeBody(body.brep, { meshFaces: mesh ? meshFaces(mesh) : null }); }
  catch (e) { console.error(e); status('The geometry could not be analysed: ' + e.message, false); return; }
  app.an = an; app.base = prepare(an); app.mods = []; app.sel = null; app.pick = null;
  const drawnPart = an.drawnWalls && an.drawnWalls.length;
  try { app.folder = an.isSheet && an.unfold && an.unfold.ok && !drawnPart && an.bends.length ? makeFolder(an) : null; } catch (e) { app.folder = null; }
  try { viewer.setModel(mesh || fallbackMesh(an), an, app.folder); } catch (e) { console.error(e); }
  $('#fold').value = 0; $('#foldRow').hidden = !viewer.canFold(); $('#vkey').hidden = !!viewer.off || !(an.bends && an.bends.length);
  status(null);
  recompute();
}

// ---------- evaluation ----------
function recompute() {
  if (!app.an) return;
  const set = settings(); const mods = app.mods.map(m => m.mod);
  try {
    app.res = evaluate(app.an, app.base, { ...set, mods });
    app.res0 = mods.length ? evaluate(app.an, app.base, { ...set, mods: [] }) : app.res;
  } catch (e) { console.error(e); status('Analysis failed: ' + e.message, false); return; }
  if (app.sel && !app.res.issues.find(i => i.id === app.sel)) app.sel = null;
  renderHero(); renderChecks(); renderBends(); renderPhysics(); replan();
}
// The strip is planned right after the checks are on the page, and the die right after the strip. A newer change
// cancels a plan that has not started yet.
let planT = 0;
function replan() { const k = ++planT; tooling.busy(true); setTimeout(() => { if (k === planT) planNow(); }, 30); }
function planNow() {
  planT++; const r = app.res; if (!r) return; const set = settings();
  if (r.ok) try { planTooling(r, set, app.pick); if (app.res0 !== r && app.res0.ok) planTooling(app.res0, set); } catch (e) { console.error(e); r.plan = { win: null, best: {}, list: [], fail: 'the outline of this part could not be laid out' }; }
  renderHero(); renderChecksSide(); renderProcess(); tooling.render(r.ok ? r.plan : null, r.rec); tooling.schedule(); findAlternatives();
}
const tooling = new Tooling({ app, stat: x => statHtml(x), pick: type => { app.pick = type; planNow(); }, save: kind => save(kind) });

// ---------- hero ----------
function renderHero() {
  const r = app.res; const v = r.verdict; const tone = TONE[v.tone];
  $('#score').innerHTML = `${v.score}<small>/100</small>`;
  $('#vlabel').innerHTML = icon(tone.icon, tone.color, 22) + `<span>${esc(v.label)}</span>`;
  const parts = []; if (v.c) parts.push(`${v.c} critical`); if (v.M) parts.push(`${v.M} major`); if (v.m) parts.push(`${v.m} minor`);
  let sub = parts.length ? parts.join(', ') + ' finding' + (v.c + v.M + v.m > 1 ? 's' : '') + '.' : 'No blocking findings.';
  if (r.ok && !r.plan) sub += ' Working out the cheapest process.';
  else if (r.ok && r.rec.best) sub += ` Best at ${fmt(app.set.volume)} a year: ${r.rec.best.o.name.toLowerCase()}, ${money(r.rec.best.unit)} a part.`;
  $('#vsub').textContent = sub;
  const an = app.an; const minis = [];
  if (r.ok) {
    minis.push([mm(r.t, 2), 'Thickness']);
    if (r.ctx.draw) { minis.push(['Ø' + fmt(r.ctx.draw.Dblank, 1), 'Round blank, mm']); minis.push([String(r.ctx.draw.stages.length), r.ctx.draw.stages.length > 1 ? 'Draws' : 'Draw']); }
    else { minis.push([`${fmt(r.meas.bbox.w, 0)} × ${fmt(r.meas.bbox.h, 0)}`, 'Flat blank, mm']); minis.push([String(r.design.bends.length), r.design.bends.length === 1 ? 'Bend' : 'Bends']); }
    minis.push([String(r.S.nHoles), r.S.nHoles === 1 ? 'Hole' : 'Holes']);
    $('#detected').innerHTML = `Detected <b>${esc(mm(an.t, 2))}</b> sheet${r.ctx.draw ? ', <b>drawn shell</b> Ø' + esc(fmt(r.ctx.draw.d, 1)) : `, <b>${r.design.bends.length}</b> bend${r.design.bends.length === 1 ? '' : 's'}`}, <b>${r.S.nHoles}</b> hole${r.S.nHoles === 1 ? '' : 's'}.`;
  } else { $('#detected').textContent = an && an.reason ? an.reason : ''; }
  $('#minis').innerHTML = minis.map(([b, s]) => `<div class="mini"><b>${esc(b)}</b><span>${esc(s)}</span></div>`).join('');
  const m = Mt.byId(app.set.matId); $('#matHint').textContent = `Rp ${m.Rp} MPa, Rm ${m.Rm} MPa, n ${m.n}, r̄ ${fmt(Mt.anisotropy(m).rbar, 2)}`;
}

// ---------- checks ----------
function renderChecks() {
  const r = app.res; const list = r.issues;
  const blocking = list.filter(i => i.sev === 'critical' || i.sev === 'major');
  $('#checksTitle').textContent = !list.length ? 'No findings for tooling' : blocking.length ? `${blocking.length} finding${blocking.length > 1 ? 's' : ''} to fix before tooling` : `${list.length} small improvement${list.length > 1 ? 's' : ''}`;
  $('#checksLead').textContent = !list.length ? 'The part meets every rule checked here. Hand it to tooling with the report below.' : 'Each finding names the rule behind it. Fix it in one click, then hand the change list to design.';
  $('#issues').innerHTML = list.map(i => {
    const s = SEV[i.sev]; const sel = app.sel === i.id;
    const fixes = (i.fixes || []).map((f, k) => f.mod ? `<button class="btn" type="button" data-act="fix" data-id="${i.id}" data-k="${k}">${esc(f.label)}</button>` : `<span class="adv">${esc(f.label)}${f.note ? ': ' + esc(f.note) : ''}</span>`).join('');
    const canShow = i.where && (i.where.p2 || i.where.hole || i.where.bend != null || (i.where.faces3 && i.where.faces3.length));
    return `<li class="issue${sel ? ' sel' : ''}" data-id="${i.id}"><div class="ihead"><span class="sev">${icon(s.icon, s.color, 16)}${s.label}</span>${i.count > 1 ? `<span class="cnt">${i.count} places</span>` : ''}</div><h3>${esc(i.title)}</h3>${i.detail ? `<p>${esc(i.detail)}</p>` : ''}${i.src ? `<p class="src">Rule: ${esc(i.src)}</p>` : ''}<div class="acts">${canShow ? `<button class="btn soft" type="button" data-act="show" data-id="${i.id}" aria-pressed="${sel}">${sel ? 'Shown' : 'Show'}</button>` : ''}${fixes}</div></li>`;
  }).join('') || `<li class="empty">Nothing to fix. ${app.mods.length ? 'All findings are resolved by your changes.' : ''}</li>`;
  $('#fixAll').disabled = !list.some(i => i.fixes && i.fixes.some(f => f.mod)); $('#undo').disabled = !app.mods.length; $('#resetMods').disabled = !app.mods.length;
  for (const b of ['#fixAll', '#undo', '#resetMods']) $(b).style.opacity = $(b).disabled ? 0.45 : 1;
  renderFlatMini(); renderChecksSide(); highlightSel();
}
function renderFlatMini() {
  const r = app.res; const host = $('#flatMini');
  if (!r.ok) { host.innerHTML = '<p class="empty">No flat pattern: the part is not recognised as sheet metal.</p>'; $('#flatCap').textContent = ''; return; }
  const issue = r.issues.find(i => i.id === app.sel) || null;
  drawFlat(host, r, { issue, ghost: app.mods.length && app.res0.ok ? app.res0.design : null, maxHeight: 380 });
  $('#flatCap').textContent = r.ctx.draw ? `Round blank Ø${fmt(r.ctx.draw.Dblank, 1)} mm for the drawn shell, holes pierced after drawing.` : `Flat pattern ${fmt(r.meas.bbox.w, 1)} × ${fmt(r.meas.bbox.h, 1)} mm. Long dashes bend up, short dashes bend down.${app.mods.length ? ' The dotted outline is the original.' : ''}${issue ? '' : ' Select a finding to locate it.'}`;
}
function renderChecksSide() {
  const r = app.res, r0 = app.res0;
  const cell = (label, now, was, better) => `<div><b>${was != null && was !== now ? `<span class="was">${esc(was)}</span>` : ''}${esc(now)}</b><span>${esc(label)}</span></div>`;
  if (r.ok && r0.ok) {
    const u = r.rec.best ? r.rec.best.unit : null, u0 = r0.rec.best ? r0.rec.best.unit : null;
    $('#cmp').innerHTML = cell('Score', String(r.verdict.score), app.mods.length ? String(r0.verdict.score) : null) + cell('Cost per part', u != null ? money(u) : '–', app.mods.length && u0 != null ? money(u0) : null) + cell('Tooling', r.rec.best ? toolMoney(r.rec.best.o.tool) : '–', app.mods.length && r0.rec.best ? toolMoney(r0.rec.best.o.tool) : null);
  } else $('#cmp').innerHTML = cell('Score', String(r.verdict.score));
  $('#modList').innerHTML = app.mods.length ? app.mods.map(m => `<li>${esc(m.label)} <span class="small">(${esc(m.title)})</span></li>`).join('') : '<li class="small" style="list-style:none;margin-left:-20px">No changes yet. Fixes you apply are listed here for the change request.</li>';
}
function highlightSel() {
  const r = app.res; const i = r.issues.find(x => x.id === app.sel);
  if (!i) { viewer.highlight([]); return; }
  const faces = new Set(i.where && i.where.faces3 || []);
  for (const w of (i.wheres || [i.where]).filter(Boolean)) { (w.faces3 || []).forEach(f => faces.add(f)); if (w.bend != null) { const b = app.an.bends[w.bend]; if (b) { b.faces.forEach(f => faces.add(f)); (b.partnerFaces || []).forEach(f => faces.add(f)); } } }
  viewer.highlight([...faces]);
}
$('#issues').addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b) return; const i = app.res.issues.find(x => x.id === b.dataset.id); if (!i) return;
  if (b.dataset.act === 'show') { app.sel = app.sel === i.id ? null : i.id; renderChecks(); }
  else if (b.dataset.act === 'fix') { const f = i.fixes[+b.dataset.k]; if (!f || !f.mod) return; app.mods.push({ label: f.label, mod: f.mod, title: i.title, src: i.src, sev: i.sev, code: i.code }); app.sel = null; recompute(); }
});
$('#fixAll').addEventListener('click', () => {
  for (let pass = 0; pass < 3; pass++) {
    const add = app.res.issues.filter(i => i.fixes && i.fixes[0] && i.fixes[0].mod);
    if (!add.length) break;
    for (const i of add) app.mods.push({ label: i.fixes[0].label, mod: i.fixes[0].mod, title: i.title, src: i.src, sev: i.sev, code: i.code });
    app.sel = null; recompute();
  }
});
$('#undo').addEventListener('click', () => { if (app.mods.length) { app.mods.pop(); recompute(); } });
$('#resetMods').addEventListener('click', () => { app.mods = []; recompute(); });

// ---------- bends ----------
function renderBends() {
  const r = app.res; const host = $('#bendTable');
  if (!r.ok) { $('#flatStats').innerHTML = ''; host.innerHTML = '<p class="empty">No bends to report.</p>'; $('#bendNote').textContent = ''; return; }
  const m = r.mat, t = r.t; const massNet = r.meas.area * t * m.rho * 1e-6; // g
  if (r.ctx.draw) {
    const d = r.ctx.draw;
    $('#bendsTitle').textContent = 'Drawn shell and round blank'; $('#bendsLead').textContent = 'Blank size from constant surface area of the mid-plane plus a trim allowance; draw ratio limits from the material’s anisotropy.';
    $('#flatStats').innerHTML = [[`Ø${fmt(d.Dblank, 1)}`, 'mm', 'Blank diameter with trim allowance'], [fmt(d.beta, 2), '', `Draw ratio D/d (one draw manages ${fmt(d.b1, 2)})`], [fmt(massNet, 0), 'g', 'Net part mass'], [fmt(d.thin * 100, 0), '%', 'Expected thinning at the punch radius']].map(statHtml).join('');
    host.innerHTML = dataTable(['Feature', 'Value', 'Recommended'], [['Punch (mid-wall) diameter', mm(d.d, 1), '–'], ['Shell height', mm(d.H, 1), '–'], ['Punch radius', d.punchR != null ? mm(d.punchR, 1) : '–', `${fmt(4 * t, 1)}–${fmt(10 * t, 1)} mm`], ['Die radius', d.dieR != null ? mm(d.dieR, 1) : '–', `${fmt(5 * t, 1)}–${fmt(10 * t, 1)} mm`], ['Flange diameter', d.flangeD ? mm(d.flangeD, 1) : 'No flange', '–'], ['Rim thickness after drawing', mm(d.rimT, 2), '–'], ['Blank holder pressure (Siebel)', fmt(d.pBH, 2) + NB + 'MPa', '–'], ['First-draw force', fmt(d.F / 1000, 0) + NB + 'kN', '–']]);
    $('#bendNote').textContent = 'Holes in drawn parts are pierced after drawing so they keep their shape.';
    return;
  }
  $('#bendsTitle').textContent = r.design.bends.length ? 'Bends and flat blank' : 'Flat blank';
  $('#bendsLead').textContent = r.design.bends.length ? 'Bend allowance from the DIN 6935 K-factor, springback from the material’s flow curve, tooling from air-bending practice.' : 'A flat part: cut length and blank size decide the cost.';
  const dec = v => { const exact = Math.abs(v - Math.round(v)) < 0.05; return { d: exact || v >= 100 ? 0 : 1, exact }; }; const bw = dec(r.meas.bbox.w), bh = dec(r.meas.bbox.h);
  $('#flatStats').innerHTML = [[`${fmt(r.meas.bbox.w, bw.d)} × ${fmt(r.meas.bbox.h, bh.d)}`, 'mm', bw.exact && bh.exact ? 'Flat blank' : `Flat blank, ${fmt(r.meas.bbox.w, 1)} × ${fmt(r.meas.bbox.h, 1)} mm`], [fmt(r.meas.cut, 0), 'mm', 'Cut length'], [fmt(massNet, 0), 'g', `Net mass in ${m.short}`], [String(r.design.bends.length), '', r.design.bends.length === 1 ? 'Bend' : 'Bends']].map(statHtml).join('');
  if (!r.design.bends.length) { host.innerHTML = '<p class="empty">No bends: the part is cut flat.</p>'; $('#bendNote').textContent = ''; return; }
  const depth = b => app.an.chainOf ? app.an.chainOf(b.node).length : 0;
  const seq = r.design.bends.slice().sort((a, b) => depth(b) - depth(a) || a.length - b.length).map(b => b.id);
  const rows = r.design.bends.map(b => {
    const sp = Mt.springback(m, t, b.R, b.angle); const vd = Mt.pickVDie(m, t, b.R); const brake = r.frc.brake.find(x => x.bend === b.id);
    const minFl = Math.max(4 * t, 0.7 * vd.V);
    return [String(b.id + 1), b.direction === 'up' ? 'Up' : 'Down', fmt(b.angle, 1) + '°', mm(b.R, 2), fmt(b.R / t, 2), fmt(b.K, 3), mm(b.BA, 2), fmt(sp.dAng, 1) + '°', fmt(b.angle + sp.over, 1) + '°', 'V' + vd.V, mm(minFl, 1), brake ? fmt(brake.perMeter, 1) + NB + 't/m' : '–', String(seq.indexOf(b.id) + 1)];
  });
  host.innerHTML = dataTable(['Bend', 'Direction', 'Angle', 'Inside R', 'R/t', 'K', 'Allowance', 'Springback', 'Overbend to', 'V-die', 'Min flange', 'Brake force', 'Sequence'], rows);
  $('#bendNote').textContent = `Springback for ${m.name} from the Kalpakjian model with the Swift flow curve. Minimum flange is the larger of 4 t and 0.7 × V. Sequence: outer bends first so formed flanges clear the tools.`;
}
const statHtml = ([b, u, s]) => `<div class="stat${String(b).length > 7 ? ' long' : ''}"><b>${esc(b)}${u ? `<small>${esc(u)}</small>` : ''}</b><span>${esc(s)}</span></div>`;

// ---------- process ----------
function renderProcess() {
  const r = app.res;
  if (!r.ok) { $('#procStats').innerHTML = ''; $('#procBars').innerHTML = '<p class="empty">No process: the part is not recognised as sheet metal.</p>'; $('#costChart').innerHTML = ''; $('#procTable').innerHTML = ''; $('#procTitle').textContent = 'Process and cost'; return; }
  const V0 = app.set.volume; const best = r.rec.best; if (!best) return; const o = best.o;
  $('#procTitle').textContent = `${o.name} at ${fmt(V0)} a year`;
  const lower = r.rec.cross.filter(c => c.V <= V0).pop(); const upper = r.rec.cross.find(c => c.V > V0);
  const nameOf = id => r.opts.list.find(x => x.id === id)?.name.toLowerCase() || id;
  $('#procLead').textContent = `About ${money(best.unit)} a part, including ${money(o.tool)} of tooling paid off over ${app.set.years} years.` + (upper ? ` Above ${fmt(r3s(upper.V))} a year, ${nameOf(upper.to)} becomes cheaper.` : '') + (lower ? ` Below ${fmt(r3s(lower.V))} a year, ${nameOf(lower.from)} wins.` : '');
  $('#procStats').innerHTML = [[money(best.unit), '', 'Cost per part at this volume'], [toolMoney(o.tool), '', o.tool < 1 ? 'Dedicated tooling: standard tools only' : 'Tooling'], [o.lead.replace(' weeks', ''), 'weeks', 'Tooling lead time'], o.spm ? [fmt(o.spm, 0), '/min', `Strokes a minute, ${o.stations} stations`] : [money(o.mat), '', 'Material per part']].map(statHtml).join('');
  const ok = r.rec.ranked; const max = Math.max(...ok.map(x => x.unit));
  $('#barsTitle').textContent = `Cost per part at ${fmt(V0)} a year`;
  $('#procBars').innerHTML = ok.map(x => `<div class="bar${x.o.id === o.id ? ' on' : ''}"><span>${esc(x.o.name)}</span><i style="--v:${(x.unit / max * 100).toFixed(1)}%"></i><b>${money(x.unit)}</b></div>`).join('');
  const no = r.opts.list.filter(x => !x.ok);
  $('#procNo').textContent = no.length ? 'Not suitable: ' + no.map(x => `${x.name} (${x.why.join(', ')})`).join('; ') + '.' : '';
  const curves = r.rec.curves.map(c => ({ id: c.id, name: c.name, color: PROC_COLOR[c.id] || 'var(--ink-3)', pts: c.pts.filter(p => p[1] > 0) }));
  const ys = curves.flatMap(c => c.pts.map(p => p[1])); const ymin = Math.max(0.01, Math.min(...ys) * 0.8), ymax = Math.min(Math.max(...ys) * 1.1, Math.max(...curves.map(c => c.pts.find(p => p[0] >= 100)?.[1] || 0)) * 1.2);
  lineChart($('#costChart'), { aria: 'Cost per part against annual volume for each feasible process', height: 320, x: { min: 50, max: 1e6, log: true, label: 'Parts a year' }, y: { min: ymin, max: Math.max(ymax, ymin * 10), log: true, label: 'Cost per part, $', fmt: v => (v >= 1 ? '$' + fmt(v, v >= 10 ? 0 : 1) : '$' + fmt(v, 2)) }, series: curves, vlines: [{ x: V0, label: 'Your volume', color: 'var(--ink-2)' }], tipTitle: x => fmt(r3s(x)) + ' parts a year', tipFmt: v => money(v), tipSort: 'asc' });
  $('#crossNote').textContent = r.rec.cross.length ? 'Cheapest by volume: ' + bands(r) : '';
  const cols = ['Process', 'Suitable', 'Tooling', 'Material', 'Machine', 'Per part', 'Lead time'];
  $('#procTable').innerHTML = dataTable(cols, r.opts.list.slice().sort((a, b) => (b.ok - a.ok) || a.unit(V0) - b.unit(V0)).map(x => [x.name, x.ok ? 'Yes' : 'No: ' + x.why.join(', '), money(x.tool), money(x.mat), money(x.cycle), x.ok ? money(x.unit(V0)) : '–', x.lead])) + `<p class="small" style="margin-top:12px">Machine cost uses the hourly rates in the settings. Notes: ${esc(r.opts.list.filter(x => x.ok).map(x => x.name + ': ' + x.note).join(' '))}</p>`;
}
function bands(r) {
  const vols = r.rec.vols; const segs = []; let cur = null, start = vols[0];
  const bestAt = V => { let b = null; for (const c of r.rec.curves) { const p = c.pts.find(q => q[0] === V); if (p && (!b || p[1] < b.u)) b = { id: c.id, u: p[1] }; } return b && b.id; };
  for (const V of vols) { const id = bestAt(V); if (id !== cur) { if (cur) segs.push([cur, start, V]); cur = id; start = V; } }
  segs.push([cur, start, null]);
  const nm = id => r.opts.list.find(x => x.id === id).name.toLowerCase();
  return segs.map(([id, a, b]) => `${nm(id)} ${b ? (a <= vols[0] ? `up to ${fmt(r3s(b))}` : `${fmt(r3s(a))}–${fmt(r3s(b))}`) : `above ${fmt(r3s(a))}`}`).join('; ') + ' a year.';
}

// ---------- physics ----------
function renderPhysics() {
  const r = app.res; const m = r.mat || Mt.byId(app.set.matId); const t = r.t || (app.an && app.an.t) || 1;
  const { rbar, dr } = Mt.anisotropy(m); const fm = Mt.flowModel(m);
  $('#physLead').textContent = `${m.name}: how it flows decides which radii crack, how far bends spring back and how deep a cup can be drawn.`;
  $('#matStats').innerHTML = [[String(m.Rp), 'MPa', 'Yield strength Rp0.2'], [String(m.Rm), 'MPa', 'Tensile strength Rm'], [fmt(m.n, 2), '', 'Strain hardening n: spreads strain, delays necking'], [fmt(rbar, 2), '', 'Normal anisotropy r̄: resists thinning, draws deeper'], [fmt(dr, 2), '', 'Planar anisotropy Δr: makes ears on drawn cups'], [fmt(Mt.ldr(m), 2), '', 'Limiting draw ratio']].map(statHtml).join('');
  // forming limit diagram
  const flc = Mt.flcCurve(m, t); const pts = flc.pts; const marg = pts.map(([e2, e1]) => [e2, Math.log(Math.max(1e-3, Math.exp(e1) - 1 - 0.10) + 1)]);
  const marks = []; const rows = [];
  if (r.ok) {
    if (r.ctx.draw) { const d = r.ctx.draw; const e2 = d.wallStrain, e1 = -e2; marks.push({ x: e2, y: e1, label: 'Flange drawn in', color: 'var(--s2)', tip: [['ε1', fmt(e1, 3)], ['ε2', fmt(e2, 3)]] }); const ep = -Math.log(1 - d.thin); const z = Mt.flcZone(m, t, ep, 0); marks.push({ x: 0, y: ep, label: 'Punch radius', color: 'var(--s2)', tip: [['ε1', fmt(ep, 3)], ['Zone', z.zone]] }); rows.push(['Flange element drawn in', fmt(e1, 3), fmt(e2, 3), 'safe'], ['Wall at punch radius', fmt(ep, 3), '0.000', z.zone]); }
    marks.forEach(k => (k.show = true));
  }
  const ymax = Math.max(0.7, ...marks.map(k => k.y + 0.12), flc.at(0.3) + 0.05);
  lineChart($('#fldChart'), { aria: 'Forming limit diagram with the forming limit curve and strain points', height: 300, x: { min: -0.4, max: 0.4, label: 'Minor true strain ε2' }, y: { min: 0, max: ymax, label: 'Major true strain ε1' }, series: [{ name: 'Forming limit curve', color: 'var(--ink)', pts }, { name: '10 % safety margin', color: 'var(--ink-3)', pts: marg, dash: '5 4', width: 1.5 }], marks, labels: [{ x: 0.03, y: ymax * 0.9, text: 'Necking and splits above the curve', anchor: 'start' }], tipTitle: x => `ε2 = ${fmt(x, 2)}`, tipFmt: v => fmt(v, 3) });
  const bendTxt = r.ok && r.design.bends.length ? (() => { const b = r.design.bends.reduce((a, c) => (c.R / t < a.R / t ? c : a)); return ` Bends are judged by the minimum-radius rule instead: the tightest, bend ${b.id + 1}, stretches its outer fibre ${fmt(Mt.outerStrain(b.R, t, b.K) * 100, 0)} %, which bending tolerates because the strain falls to zero at the neutral axis.`; })() : '';
  $('#fldText').textContent = `FLC0 = ${fmt(Mt.flc0(m, t) * 100, 0)} % major strain in plane strain for ${fmt(t, 2)} mm ${m.short} (Keeler–Brazier for steels).` + (r.ok && r.ctx.draw ? ' Points show the drawn flange and the wall at the punch radius.' : bendTxt);
  $('#fldData').innerHTML = rows.length ? dataTable(['Point', 'ε1', 'ε2', 'Zone'], rows) : dataTable(['ε2', 'FLC ε1'], [-0.3, -0.2, -0.1, 0, 0.1, 0.2, 0.3].map(e2 => [fmt(e2, 2), fmt(flc.at(e2), 3)]));
  // flow curve
  const rates = [[0.001, 'Tensile test, 0.001/s', 'var(--q1)'], [1, 'Press brake, about 1/s', 'var(--q2)'], [30, 'Stamping press, about 30/s', 'var(--q3)']];
  const fs = rates.map(([rt, nm, c]) => ({ name: nm, color: c, pts: Array.from({ length: 61 }, (_, i) => { const e = i / 100; return [e, fm.sigma(e, rt)]; }) }));
  const smax = Math.max(...fs.flatMap(s => s.pts.map(p => p[1])));
  lineChart($('#flowChart'), { aria: 'Flow stress against true strain at three strain rates', height: 300, x: { min: 0, max: 0.6, label: 'True strain ε' }, y: { min: 0, max: Math.ceil(smax * 1.08 / 50) * 50, label: 'Flow stress, MPa' }, series: fs, vlines: [{ x: m.n, label: `Necking at ε = n = ${fmt(m.n, 2)}`, color: 'var(--ink-3)' }], tipTitle: x => `ε = ${fmt(x, 2)}`, tipFmt: v => fmt(v, 0) + ' MPa', tipSort: 'desc' });
  $('#flowText').textContent = `Swift law σ = K(ε0 + ε)^n with K = ${fmt(fm.K, 0)} MPa, scaled by strain rate with m = ${fmt(m.m, 3)}. Faster presses raise the flow stress and the forces a little; higher n spreads strain before necking.`;
  $('#flowData').innerHTML = dataTable(['Strain', ...rates.map(x => x[1])], [0.02, 0.05, 0.1, 0.2, 0.3, 0.5].map(e => [fmt(e, 2), ...rates.map(([rt]) => fmt(fm.sigma(e, rt), 0) + ' MPa')]));
  // springback
  const rts = []; for (let k = 0; k <= 60; k++) rts.push(0.5 * Math.pow(40, k / 60));
  const sp90 = rts.map(rt => [rt, Mt.springback(m, t, rt * t, 90).dAng]);
  const smk = r.ok ? r.design.bends.map(b => ({ x: b.R / t, y: Mt.springback(m, t, b.R, b.angle).dAng, label: `Bend ${b.id + 1}`, color: 'var(--s1)', tip: [['R/t', fmt(b.R / t, 2)], ['Springback', fmt(Mt.springback(m, t, b.R, b.angle).dAng, 2) + '°'], ['Overbend to', fmt(b.angle + Mt.springback(m, t, b.R, b.angle).over, 1) + '°']] })) : [];
  const ref = m.id === 'dc01' ? null : Mt.byId('dc01');
  const springSeries = [{ name: `${m.short}, 90° bend`, color: 'var(--s1)', pts: sp90 }];
  if (ref) springSeries.push({ name: 'DC01 mild steel for comparison', color: 'var(--ink-3)', dash: '5 4', width: 1.5, pts: rts.map(rt => [rt, Mt.springback(ref, t, rt * t, 90).dAng]) });
  if (smk.length > 1) smk.forEach((k, i) => (k.show = i === 0));
  const spMax = Math.max(...springSeries.flatMap(s => s.pts.map(p => p[1])), ...smk.map(k => k.y));
  lineChart($('#springChart'), { aria: 'Springback angle against inside radius over thickness', height: 300, x: { min: 0.5, max: 20, log: true, label: 'Inside radius / thickness, R/t' }, y: { min: 0, max: Math.max(2, Math.ceil(spMax * 1.15)), label: 'Springback, degrees' }, series: springSeries, marks: smk, tipTitle: x => `R/t = ${fmt(x, 2)}`, tipFmt: v => fmt(v, 2) + '°' });
  $('#springText').textContent = `Elastic recovery grows with R/t and with yield strength over Young's modulus (${m.Rp} MPa over ${m.E} GPa). Large radii in strong or light alloys need overbending or a restrike.`;
  $('#springData').innerHTML = dataTable(['R/t', 'Springback at 90°', 'Overbend to'], [0.5, 1, 2, 4, 8, 16].map(rt => { const sp = Mt.springback(m, t, rt * t, 90); return [fmt(rt, 1), fmt(sp.dAng, 2) + '°', fmt(90 + sp.over, 1) + '°']; }));
  // yield locus, Hill 1948 with normal anisotropy
  const locus = rr => { const k = 2 * rr / (1 + rr); const P = []; for (let i = 0; i <= 180; i++) { const a = i / 180 * 2 * Math.PI; const c = Math.cos(a), s = Math.sin(a); const sc = 1 / Math.sqrt(c * c - k * c * s + s * s); P.push([c * sc, s * sc]); } return P; };
  const eb = Math.sqrt((1 + rbar) / 2);
  const lim = Math.max(1.3, eb * 1.15);
  lineChart($('#yieldChart'), { aria: 'Normalised yield locus in plane stress for the material and for an isotropic material', height: 360, padLeft: 56, square: true, x: { min: -lim, max: lim, label: 'σ1 / σ0' }, y: { min: -lim, max: lim, label: 'σ2 / σ0' }, series: [{ name: `${m.short}, r̄ = ${fmt(rbar, 2)} (Hill 1948)`, color: 'var(--s1)', pts: locus(rbar), parametric: true }, { name: 'Isotropic, r = 1 (von Mises)', color: 'var(--ink-3)', pts: locus(1), parametric: true, dash: '5 4', width: 1.5 }], marks: [{ x: eb, y: eb, label: `Equibiaxial ${fmt(eb, 2)}`, color: 'var(--s1)', anchor: 'end', dx: -10, tip: [['Equibiaxial yield', fmt(eb, 2) + ' σ0']] }, { x: (1 + rbar) / Math.sqrt(1 + 2 * rbar), y: rbar / Math.sqrt(1 + 2 * rbar), label: 'Plane strain', color: 'var(--s1)', dx: 10, dy: 16, tip: [['Plane-strain yield', fmt((1 + rbar) / Math.sqrt(1 + 2 * rbar), 2) + ' σ0']] }], noCrosshair: true });
  $('#yieldText').textContent = `With r̄ = ${fmt(rbar, 2)} the sheet is ${rbar > 1.05 ? 'stronger' : rbar < 0.95 ? 'weaker' : 'about as strong'} in equibiaxial stretching than an isotropic metal, which is why high r̄ steels draw deeper cups: the flange flows in before the wall thins.`;
  $('#yieldData').innerHTML = dataTable(['Quantity', 'Value'], [['r0 / r45 / r90', m.r.map(x => fmt(x, 2)).join(' / ')], ['r̄ = (r0 + 2 r45 + r90)/4', fmt(rbar, 2)], ['Δr = (r0 + r90 − 2 r45)/2', fmt(dr, 2)], ['Equibiaxial yield σb/σ0', fmt(eb, 3)], ['Limiting draw ratio', fmt(Mt.ldr(m), 2)]]);
  // draw plan
  const dc = $('#drawCard');
  if (r.ok && r.ctx.draw) {
    const d = r.ctx.draw; dc.hidden = false;
    $('#drawText').textContent = `Blank Ø${fmt(d.Dblank, 1)} mm onto a Ø${fmt(d.d, 1)} mm punch: total draw ratio ${fmt(d.beta, 2)}. First draw limited to ${fmt(d.b1, 2)}, redraws to ${fmt(d.bn, 2)}. ${d.earing ? `Expect four ears at ${d.earing.pos}.` : ''}`;
    $('#drawSteps').innerHTML = `<li><b>Blank Ø${fmt(d.Dblank, 1)}</b><p>${fmt(d.relT, 2)} = 100 t / D: ${d.relT < 1.5 ? 'needs a blank holder' : 'stiff enough without wrinkling'}.</p></li>` + d.stages.map((s, i) => `<li><b>${i ? 'Redraw ' + i : 'First draw'} to Ø${fmt(s.to, 1)}</b><p>Ratio ${fmt(s.beta, 2)}${i === 0 ? `, punch force about ${fmt(d.F / 1000, 0)} kN plus ${fmt(d.BHF / 1000, 0)} kN blank holder` : ''}.</p></li>`).join('');
  } else dc.hidden = true;
}

// ---------- cheaper alternatives ----------
function findAlternatives() {
  const token = ++app.altToken; const ul = $('#alts'); const r = app.res;
  if (!r || !r.ok || !r.rec.best) { ul.innerHTML = '<li><p>No cost options for this part.</p></li>'; return; }
  ul.innerHTML = '<li><p>Looking for cheaper options</p></li>';
  const set = settings(); const mods = app.mods.map(m => m.mod); const base = evaluate(app.an, app.base, { ...set, mods }).rec.best.unit; const sevOf = res => res.verdict.c * 100 + res.verdict.M;
  const cands = [];
  const fixable = r.issues.filter(i => i.fixes && i.fixes[0] && i.fixes[0].mod);
  if (fixable.length) cands.push({ label: 'Apply all suggested fixes', why: `${fixable.length} change${fixable.length > 1 ? 's' : ''} from the findings`, mods: fixable.map(i => i.fixes[0].mod), apply: () => $('#fixAll').click() });
  const m = r.mat;
  for (const alt of Mt.MATERIALS) { if (alt.id === m.id || alt.group !== m.group && !(m.group === 'ahss' && alt.group === 'steel')) continue; cands.push({ label: `Switch to ${alt.short}`, why: alt.name, mods: [{ type: 'material', id: alt.id }], apply: () => { app.set.matId = alt.id; fillSettings(); keep(); app.mods = app.mods.filter(x => x.mod.type !== 'material'); recompute(); }, material: true }); }
  const lowerT = STD_T.filter(x => x < r.t - 0.01).pop();
  if (lowerT && !r.ctx.draw) cands.push({ label: `Thinner sheet, ${lowerT} mm`, why: 'Check stiffness and strength with R&D first', mods: [{ type: 'thickness', t: lowerT }], apply: null });
  const results = []; let k = 0;
  const step = () => {
    if (token !== app.altToken) return;
    if (k >= cands.length) return show();
    const c = cands[k++];
    try { const res = evaluate(app.an, app.base, { ...set, matId: c.material ? c.mods[0].id : set.matId, mods: c.material ? mods.filter(x => Array.isArray(x) || x.type !== 'material') : mods.concat(c.mods) }); if (res.ok && res.rec.best) { const u = recommend(res.opts, app.set.volume).best.unit; results.push({ c, u, saving: base - u, worse: sevOf(res) > sevOf(r), score: res.verdict.score }); } } catch (e) { console.warn(e); }
    setTimeout(step, 0);
  };
  const show = () => {
    const good = results.filter(x => x.saving > base * 0.005 && x.saving >= 0.005 && !x.worse).sort((a, b) => b.saving - a.saving);
    const mats = good.filter(x => x.c.material).slice(0, 2); const other = good.filter(x => !x.c.material);
    const list = [...other, ...mats];
    if (!list.length) { ul.innerHTML = '<li><p>No cheaper option found without new findings. The design is already lean for this volume.</p></li>'; return; }
    ul.innerHTML = list.map((x, i) => `<li><b>${esc(x.c.label)}</b><p>Saves <span class="save">${x.saving < 0.1 ? '$' + x.saving.toFixed(3) : money(x.saving)}</span> a part (${money(x.saving * app.set.volume)} a year). ${esc(x.c.why)}.</p>${x.c.apply ? `<button class="btn soft" type="button" data-alt="${i}">Apply</button>` : ''}</li>`).join('');
    $$('#alts button[data-alt]').forEach(b => b.addEventListener('click', () => list[+b.dataset.alt].c.apply()));
  };
  setTimeout(step, 60);
}

// ---------- events ----------
$('#file').addEventListener('change', e => { const f = e.target.files && e.target.files[0]; if (f) openFile(f); e.target.value = ''; });
$('#navOpen').addEventListener('click', () => { $('#file').click(); });
// a file may be dropped anywhere on the page: next to the drop zone the browser would leave the page and show the file
const drop = $('#drop'), hasFile = e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files');
document.addEventListener('dragover', e => { if (hasFile(e)) { e.preventDefault(); drop.classList.add('over'); } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) drop.classList.remove('over'); });
document.addEventListener('drop', e => { if (!hasFile(e)) return; e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) { scrollTo({ top: 0 }); openFile(f); } });
$('#sample').addEventListener('change', e => openSample(e.target.value));
$('#body').addEventListener('change', e => analyse(+e.target.value));
$('#mat').addEventListener('change', e => { app.set.matId = e.target.value; app.mods = app.mods.filter(x => x.mod.type !== 'material'); keep(); recompute(); });
function numInput(sel, fn, min) {
  const el = $(sel); el.addEventListener('input', () => { const h = el.closest('label').querySelector('.hint'); const raw = String(el.value).replace(',', '.'); if (raw === '' && sel === '#kf') { h.textContent = ''; fn(null); return; } const v = parseFloat(raw); if (!Number.isFinite(v) || v < min) { h.textContent = `Enter a number of ${min} or more`; h.classList.add('err'); return; } h.classList.remove('err'); h.textContent = ''; fn(v); });
}
let volT = 0;
numInput('#vol', v => { app.set.volume = Math.round(v); keep(); clearTimeout(volT); volT = setTimeout(planNow, 120); }, 1);
numInput('#years', v => { app.set.years = v; keep(); recompute(); }, 1);
numInput('#kf', v => { if (v != null && (v < 0.1 || v > 0.5)) return; app.set.kOverride = v; keep(); recompute(); }, 0.1);
numInput('#rLaser', v => { app.set.rates.laser = v; keep(); recompute(); }, 1);
numInput('#rBrake', v => { app.set.rates.brake = v; keep(); recompute(); }, 1);
numInput('#rPress', v => { app.set.rates.press = v; keep(); recompute(); }, 1);
$('#resetSettings').addEventListener('click', () => { app.set = { ...DEF, matId: app.set.matId, volume: app.set.volume, rates: { ...DEF.rates } }; fillSettings(); keep(); recompute(); });
$('#fold').addEventListener('input', e => viewer.setFold(1 - e.target.value / 100));
$('#fitBtn').addEventListener('click', () => viewer.fit());
const repaint = () => { viewer.paint(); tooling.paint(); };
new MutationObserver(repaint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', repaint);

// ---------- hand-off ----------
// where files go: Claude's download prompt, the "Save as" window of the Windows app (desktop/), or the browser
const desktop = window.smfDesktop || null; let downloads = null, saving = false;
// a message shows beside the button that was used
const msg = (t, el) => { for (const m of $$('[data-msg]')) m.textContent = m === el ? t : ''; $('#dlMsg').textContent = el ? '' : t; };
const baseName = () => (app.fileName || 'part').replace(/\.(step|stp)$/i, '');
function dlData(kind) {
  const r = app.res, base = baseName();
  if (kind === 'report') return { filename: `${base}-feasibility-report.html`, data: Ex.reportHtml(app, tooling.die, tooling.view ? tooling.view.pictures() : []) };
  if (kind === 'csv') return { filename: `${base}-change-list.csv`, data: Ex.changesCsv(app) };
  if (kind === 'svg') return { filename: `${base}-flat-pattern.svg`, data: Ex.flatSvgFile(r) };
  if (kind === 'dxf') return { filename: `${base}-flat-pattern.dxf`, data: Ex.flatDxf(r) };
  if (kind === 'json') return { filename: `${base}-analysis.json`, data: JSON.stringify(Ex.summaryJson(app, tooling.die), null, 2) };
  return tooling.file(kind, base);
}
async function save(kind, el) {
  if (!app.res || saving) return; if (!app.res.ok && kind !== 'json' && kind !== 'report') { msg('Nothing to export for this part.', el); return; }
  if (!downloads && window.claude) { msg('Downloads are not available in this view.', el); return; }
  saving = true;
  try { const d = dlData(kind); if (!d) { msg(app.res.plan && !app.res.plan.win ? 'There is no strip for this part.' : 'The die is still being designed. Try again in a moment.', el); return; } const at = downloads ? await downloads.save(d) : browserSave(d); msg('Saved ' + (typeof at === 'string' ? at : d.filename), el); }
  catch (err) { const c = err && err.code; if (!c) console.error(err); msg(c === 'declined' ? 'Download cancelled.' : c === 'rate_limited' ? 'Another download is waiting for confirmation.' : c === 'host_unavailable' ? 'This app cannot save files: open the page in a browser to download.' : c === 'failed' ? err.message : 'The download is not available here.', el); if (c === 'unavailable' || c === 'not_granted' || c === 'capability_disabled' || c === 'capability_removed') $('#dlButtons').hidden = true; }
  finally { saving = false; }
}
for (const q of ['#dlButtons', '#stripBody .actions', '#dieBody .actions']) $(q).addEventListener('click', e => { const b = e.target.closest('button[data-dl]'); if (b) save(b.dataset.dl, $(q).querySelector('[data-msg]')); });
// outside Claude (a plain web page) files download through the browser
function browserSave({ filename, data }) {
  const ext = filename.split('.').pop();
  const type = { html: 'text/html', svg: 'image/svg+xml', json: 'application/json', csv: 'text/csv', step: 'model/step' }[ext] || 'text/plain';
  const url = URL.createObjectURL(new Blob([data], { type: type + ';charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function copyText(text, okMsg) { try { await navigator.clipboard.writeText(text); msg(okMsg); } catch { msg('Copying is blocked here. Use the downloads instead.'); } }
$('#copyDxf').addEventListener('click', () => { if (!window.claude) save('dxf'); else if (app.res && app.res.ok) copyText(Ex.flatDxf(app.res), 'DXF copied. Paste it into a text file named flat.dxf.'); });
$('#copySum').addEventListener('click', () => { if (!app.res) return; const r = app.res; const lines = [`${app.fileName}: ${r.verdict.label} (${r.verdict.score}/100)`, ...r.issues.map(i => `- [${SEV[i.sev].label}] ${i.title}`), ...(app.mods.length ? ['Changes:', ...app.mods.map(m => '- ' + m.label)] : []), r.ok && r.rec.best ? `Recommended at ${fmt(app.set.volume)}/yr: ${r.rec.best.o.name}, ${money(r.rec.best.unit)} a part, tooling ${money(r.rec.best.o.tool)}.` : '']; copyText(lines.filter(Boolean).join('\n'), 'Summary copied.'); });

// Ask Claude
let sample = null, askCtl = null;
$('#askChips').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; $('#askQ').value = b.textContent; ask(); });
$('#askBtn').addEventListener('click', ask);
$('#askStop').addEventListener('click', () => { if (askCtl) askCtl.abort(); });
async function ask() {
  const q = $('#askQ').value.trim(); if (!q || !sample || !app.res) return;
  const out = $('#answer'); out.textContent = 'Thinking…'; $('#askBtn').disabled = true; $('#askStop').hidden = false; askCtl = new AbortController();
  const prompt = `You are a senior sheet metal tooling engineer reviewing a part for the R&D team. Below is the automatic feasibility analysis of the part (JSON), from design guidelines and forming models. Answer the question using it. Be concrete: name features, numbers and the rule behind each point. If the analysis cannot settle something, say what to check. Plain text, short paragraphs or a short list, under 250 words.\n\nAnalysis:\n${Ex.claudeContext(app, tooling.die)}\n\nQuestion: ${q}`;
  try { const res = await sample(prompt, { onText: ({ text }) => { out.textContent = text; }, signal: askCtl.signal, modelTier: 'default' }); out.textContent = res.text + (res.truncated ? '\n…' : ''); }
  catch (err) { const c = err && err.code; out.textContent = c === 'rate_limited' ? 'Claude is busy. Try again in a minute.' : c === 'not_granted' ? 'Asking Claude is not allowed here.' : (err && err.name === 'AbortError') || c === 'aborted' ? (out.textContent === 'Thinking…' ? '' : out.textContent) : 'Claude could not answer: ' + ((err && err.message) || 'unknown error'); if (c === 'not_granted') $('#askForm').hidden = true; }
  finally { $('#askBtn').disabled = false; $('#askStop').hidden = true; askCtl = null; }
}
(async () => {
  if (!window.claude || !window.claude.use) { // a plain web page or the Windows app: every file type can be saved, no Claude
    if (desktop && desktop.save) downloads = desktop; $('#copyDxf').textContent = 'Download flat pattern (DXF)'; const card = $('#askCard'); card.hidden = true; card.parentElement.style.gridTemplateColumns = 'minmax(0, 1fr)'; card.parentElement.style.maxWidth = '760px';
    return;
  }
  claude.use('downloads').then(d => { downloads = d; if (!d) msg('Downloads are not available in this view.'); });
  claude.use('sample').then(s => { sample = s; if (s) { $('#askForm').hidden = false; } else $('#askText').textContent = 'Asking Claude is not available in this view.'; });
})();

// ---------- method ----------
const KINDS = Object.keys(KIND);
$('#methodBody').innerHTML = [
  ['Geometry', `<p>The STEP file is parsed in the browser (AP203, AP214 and AP242 B-rep solids); each face is meshed from its own surface equation, so face areas are exact to about 0.2 %. Opposite faces and concentric cylinders give the thickness; cylindrical faces between flat faces are bends. Each face is unrolled onto the base face with the bend allowance BA = θ (R + K t), K from DIN 6935: K = (0.65 + 0.5 log10(R/t)) / 2, capped at 0.5. Round drawn shells are sized by constant mid-surface area plus a trim allowance.</p>`],
  ['Design rules', `<div class="scroll">${dataTable(['Rule', 'Source'], Object.entries({ 'Minimum hole diameter': SRC.holeDia, 'Hole to edge': SRC.holeEdge, 'Hole to hole': SRC.holeHole, 'Hole to bend': SRC.holeBend, 'Minimum flange': SRC.flange, 'Bend relief': SRC.relief, 'Minimum bend radius': SRC.radius, 'Webs and notches': SRC.web, 'Springback': SRC.spring, 'Deep drawing': SRC.draw, 'Forming limits': SRC.flc }))}</div>`],
  ['Process and cost', `<p>Every process gets material (gross blank from the strip or nest, minus a scrap credit), machine time at the hourly rates, set-up per batch of a month's demand, and tooling spread over the production years. Tooling formulas scale with part size, station count, thickness and material; lead times are typical ranges. Cutting force = shear strength × cut length × thickness; bending force F = k Rm L t² / W; presses are chosen with a 25 % reserve. The progressive die takes its numbers from the strip that is designed in full.</p>`],
  ['Strip layout', `<p>Every way of carrying the part is tried at every 2° of part angle: a carrier on one side, on both sides, shared by two parts, parts linked to each other, and blanks cut in one or two rows. At each angle a sweep of the outline finds the smallest pitch that keeps the gap the punch needs. Rules drop a layout that has no edge for a tab, that bends below the minimum radius along the grain, or that is wider than 500 mm.</p><p>The rest are priced: strip metal less scrap, press time, set-up, the die spread over all parts, and any forming outside the die. A layout that is harder to run gets a share added to its price, and the app says why. The cheapest angle of every way is then designed in full, and the lowest price wins. Nothing is sampled at random: within the 2° steps every layout is looked at, so the same part always gives the same answer.</p>`],
  ['Stations', `<p>Pilots and holes come first, then the cuts that free the edges, then the bends, and the cut-off comes last. Bends are ordered from the outside in; two parallel bends on opposite sides are made together because their side forces cancel out. A hole too close to a bend is pierced after it. Each cut takes the earliest station where the die keeps enough steel between two openings; if none is free, a station is left empty. The force of a station is shear strength × cut length × thickness, plus 10 %, plus the bending or drawing force.</p>`],
  ['Die set', `<p>The die is designed from the stations, from the tools outwards. Punches and die openings follow the cut outlines with the clearance the metal needs. Bends get a punch, a block with the inside radius, and a pocket with room for the flange. Draws get a punch, a ring and a blank holder of their own. Plates follow from the cutting force and the deepest tool, springs from the stripping force, lifters from the deepest shape, posts from the size of the die, and the press from the sum of all forces. The checks beside the 3D model are calculated afterwards from the finished design.</p>`],
  ['3D model and STEP files', `<p>Every part of the die is built as an exact solid from planes, cylinders, cones and tori, and written as an AP214 STEP assembly in millimetres, with names and colours. The die is saved closed. In tests with the OpenCascade kernel every solid is valid and no two parts overlap. Screw threads are left plain and die springs are saved as tubes.</p>`],
  ['Tool design sources', `<p>Where a rule is this app’s own, it says so next to the number. Compare those rules with your shop standard first.</p><div class="scroll"><table><thead><tr><th>Source</th><th>Type</th></tr></thead><tbody>${Object.values(TSRC).filter(q => q.k !== 'own' && q.k !== 'physics').sort((a, b) => KINDS.indexOf(a.k) - KINDS.indexOf(b.k)).map(q => `<tr><td>${q.u ? `<a href="${q.u}" target="_blank" rel="noopener">${esc(q.full || q.t)}</a>` : esc(q.full || q.t)}</td><td>${KIND[q.k]}</td></tr>`).join('')}</tbody></table></div>`],
  ['Forming physics', `<p>Flow curve: Swift σ = K (ε0 + ε)^n fitted to Rp, Rm and n, with strain-rate sensitivity m. Springback: Kalpakjian Ri/Rf = 4x³ − 3x + 1 with x = Ri Y / (E′ t). Minimum radius: the larger of Datsko–Yang (50/RA − 1) and supplier tables, raised when the bend runs along the grain. Forming limit: Keeler–Brazier FLC0. Drawing: LDR = exp(0.74 √((1 + r̄)/2)), Siebel blank-holder pressure, Kalpakjian draw force.</p>`],
  ['Limits', `<p>Material values are typical, not certified. Formed features such as embosses and louvers are flagged but not unfolded exactly. Costs are relative estimates for comparing processes, not quotes. Tolerances, coatings and assembly needs are not checked. The die is a first design for discussion: springback, clearance and hardness need a toolmaker’s eye before steel is cut, and the strip has not been simulated.</p>`],
].map(([h, b], i) => `<details${i === 0 ? ' open' : ''}><summary>${h}</summary><div>${b}</div></details>`).join('');

// ---------- start ----------
const first = new URLSearchParams(location.search).get('sample');
const startId = SAMPLES.some(s => s.id === first) ? first : 'tray';
// the Windows app can be started with a file
async function openGiven() {
  try { const r = await fetch('opened.json'); if (!r.ok) throw new Error(await r.text()); const d = await r.json(); await openBuffer(new TextEncoder().encode(d.step), d.name, null); }
  catch (e) { status('The file could not be opened: ' + e.message, false); }
}
// Inside Claude a new version of this page reloads it for everyone who has it open. The part, the settings, the changes and
// the chosen strip then come back by themselves. An opened file waits in this browser tab and goes nowhere else.
const FILE = KEY + '-file', hot = window.claude && window.claude.hot;
function keepFile(text) { if (hot) try { sessionStorage.removeItem(FILE); if (text) sessionStorage.setItem(FILE, text); } catch { } }
async function start(state) {
  const was = state && state.v === 1 ? state : null, sample = was && SAMPLES.some(s => s.id === was.sample); let text = null;
  if (hot && hot.snapshot) hot.snapshot(() => app.res ? { v: 1, name: app.fileName, sample: app.sampleId, body: +$('#body').value || 0, set: app.set, mods: app.mods, pick: app.pick, ask: $('#askQ').value } : was || {});
  if (was && !sample) try { text = sessionStorage.getItem(FILE); } catch { }
  if (text) { $('#sample').value = ''; await openBuffer(new TextEncoder().encode(text), was.name, null); }
  else { const id = sample ? was.sample : startId; $('#sample').value = id; await openSample(id); }
  if (!was || !app.an) return;
  if (sample || text) {
    if (was.body && app.parsed.bodies[was.body]) { $('#body').value = was.body; await analyse(was.body); }
    app.mods = was.mods || []; app.pick = was.pick || null;
  } else $('#sampleNote').textContent = `This page was updated. Open ${was.name} again to go on with it.`;
  app.set = { ...DEF, ...was.set }; $('#askQ').value = was.ask || ''; fillSettings(); keep(); recompute();
}
if (desktop && desktop.opened) openGiven(); else if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
