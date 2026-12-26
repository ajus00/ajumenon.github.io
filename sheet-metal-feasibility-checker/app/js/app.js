// Sheet metal check: the page. It keeps the state, runs the calculation, and puts steps, stage, panel and answer together.
import { complete, openStep, analyseBody, pickBody, refold } from './analyse.js';
import { evaluate, planTooling, choose, change, acceptAll } from './pipeline.js';
import { dieSet } from './dieset.js';
import { ideas, inGrades } from './ideas.js';
import { carryOver, compareParts, checkChanges, placesOf } from './compare.js';
import { bothDies } from './rework.js';
import * as Mt from './materials.js';
import { Stage } from './stage.js';
import { STEPS, SAMPLES, partPanel, findingsPanel, materialPanel, processPanel, numbered, physics, costChart, partRange, toolRange, CLS } from './panels.js';
import { stripPanel, diePanel, angleChart, feedPlot, stripTitle } from './panels-tool.js';
import { meetingPanel, shopPanel, methodPanel } from './panels-meet.js';
import { priced } from './answer.js';
import { SHOP0, readHold, readLimit, readPrice, readShop, readSizes, readPress, readGrade, readSpring, useShop, standardPresses, shopFile } from './shop.js';
import { priceItems } from './cost.js';
import { LIMITS, SIZES } from './limits.js';
import { fromShop, cash } from './money.js';
import { weeks } from './cost.js';
import { markWords, wordCard } from './glossary.js';
import { tieAll } from './words.js';
import * as Ex from './export.js';
import { pinned } from './pins.js';
import { $, $$, NB, list, clean, icon, TONE, numberOf } from './ui.js';

const KEY = 'sheet-metal-check-v2', SHOP = 'sheet-metal-shop-v1';
const load = k => { try { return JSON.parse(localStorage.getItem(k)) || null; } catch { return null; } }, store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };
const frame = () => new Promise(r => { let done = false; const go = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(() => setTimeout(go, 0)); setTimeout(go, 120); });
const SET0 = () => ({ matId: 'dc01', volume: 20000, sure: false, unitOk: false, locked: [], process: null, q: {}, tol: [], general: null });
const a = {
  file: null, body: null, name: '', sample: null, text: '', scale: 1, unit: '', set: SET0(), shop: readShop(load(SHOP)), mods: [], kept: {}, res: null, res0: null, quick: null, marks: [], effects: new Map(), alts: null, ready: false, token: 0,
  step: 'part', sel: null, view: '3d', was: true, nums: false, st: null, part: null, pick: null, more: false, tol: { kind: 'hole-hole', tol: 0.1 }, look: null, sign: {}, cmp: null, draft: { p: {}, g: {}, s: {} }, odd: {}, ask: '', said: '', canAsk: false, asking: false, dieNeeded: true,
};
{ const s = load(KEY); if (s) { if (Number.isFinite(s.volume) && s.volume >= 1) a.set.volume = Math.round(s.volume); a.nums = !!s.nums; } }
const keep = () => store(KEY, { matId: a.set.matId, volume: a.set.volume, nums: a.nums });
let shop = useShop(a.shop); const full = (x = {}) => ({ ...a.set, rates: shop.rates, presses: shop.presses, own: shop.own, mods: a.mods.map(m => m.mod), ...x });

// ---------- the stage ----------
const stage = new Stage({
  pick: id => { if (id !== 'look') pickFinding(id, true); }, station: k => { a.st = a.st === k ? null : k; if (a.step !== 'strip' && a.step !== 'die') a.step = a.view === 'die' ? 'die' : 'strip'; render({ top: a.st != null }); }, part: id => { a.part = id; a.step = 'die'; render({ top: id != null }); },
  view: name => { a.view = name; if ((name === 'strip' || name === 'die') && a.step !== name) a.step = name; render(); }, was: on => { a.was = on; render(); },
});

// ---------- opening a part ----------
const wrong = (title, text) => { Object.assign(a, { file: null, body: null, res: null, res0: null, marks: [], mods: [], sel: null, cmp: null, step: 'part', sample: null }); stage.status(null); stage.blank(`${icon('bad', 40, 'var(--bad)')}<h2>${clean(title)}</h2><p>${clean(text)}</p><button class="btn" type="button" data-act="open">Open another file</button>`); render({ top: true }); };
async function openSample(id, was = null) {
  const s = SAMPLES.find(x => x.id === id); if (!s) return; stage.blank(null); stage.status('Opening the example');
  try { const r = await fetch(`samples/${id}.json`); if (!r.ok) throw new Error('HTTP ' + r.status); await openText((await r.json()).step, s.name, id, was || { set: { ...SET0(), matId: s.mat, volume: a.set.volume, sure: false } }); } catch (e) { console.error(e); wrong('The example could not be loaded', e.message); }
}
const readable = f => /\.(step|stp)$/i.test(f.name);
async function openFile(f) { if (!f) return; if (!readable(f)) { wrong('This is not a STEP file', `${f.name} cannot be read here. Export the part from CAD as .step or .stp.`); return; } stage.blank(null); stage.status(`Reading ${f.name}`); await frame(); await openText(await f.text(), f.name, null); }
// was: what to bring back with the part ({ set, mods, body, … })
async function openText(text, name, sample = null, was = null, scale = 1) {
  await frame(); if (!complete()) { wrong('A part of this page did not load', 'Reload the page. Without that part, no answer could be trusted.'); return false; }
  let file; try { file = openStep(text, scale); } catch (e) { wrong('This file could not be read as STEP', `${name}: ${e.message}`); return false; }
  if (!file.bodies.length) { wrong('There is no solid body in this file', 'Export the part as a solid, not as surfaces.'); return false; }
  stage.status('Looking for bends, holes and formed shapes'); await frame(); let body; try { body = analyseBody(file, was && file.bodies[was.body] ? was.body : pickBody(file)); } catch (e) { console.error(e); wrong('The shape could not be analysed', e.message); return false; }
  Object.assign(a, { file, text, name, sample, scale, unit: file.unit, cmp: null, kept: {}, pick: null, sel: null, look: null, st: null, part: null, was: true, set: { ...a.set, sure: false, unitOk: scale !== 1, locked: [], process: null, tol: [], general: null, q: {} } }, was || {}); a.mods = (was && was.mods) || []; if (!was) { a.step = 'part'; if (a.view !== 'flat') a.view = PART[0]; }
  if (a.mods.length) a.was = false; keepFile(sample ? '' : text); setBody(body); stage.status(null); return true;
}
function setBody(body) { a.body = body; stage.blank(null); stage.setFile(body); if (body.proof === undefined && body.base) body.proof = refold(body.base, body.an, body.mesh); fillTop(); work({ top: true }); }

// ---------- calculating ----------
const unitAt = (r, id) => { const o = r && r.opts ? r.opts.list.find(x => x.id === id && x.ok) : null; return o ? o.unit(a.set.volume) : null; };
const seek = L => L[0] && (a.marks.find(m => m.id === L[0]) || a.marks.find(m => m.issue.code === L[1]));
// after a change of part, material, changes or shop: rules and quick prices at once, strip and die right after
function work(how) {
  if (!a.body) { render(how); return; } const { an, base } = a.body, t = a.sel && a.marks.find(m => m.id === a.sel), last = t ? [a.sel, t.issue.code] : [];
  try { a.res = evaluate(an, base, full()); a.res0 = a.mods.length ? evaluate(an, base, full({ mods: [] })) : a.res; } catch (e) { console.error(e); wrong('The calculation failed', e.message); return; }
  const o = a.res.rec && a.res.rec.chosen; a.quick = o ? { id: o.o.id, unit: o.unit } : null; a.quick0 = a.mods.length && a.quick ? unitAt(a.res0, a.quick.id) : null; a.effects = new Map(); a.alts = a.byGrade = null; a.ready = !a.res.ok || a.res.stop; a.st = null; a.part = null; if (!a.mods.length) a.was = true;
  if (a.cmp) Object.assign(a.cmp, { wait: true, check: checkChanges(a.cmp.was.mods, a.cmp.cmp, a.res0, a.cmp.kept) }); a.marks = numbered(a.res); const s = seek(last); a.sel = s ? s.id : null; needs(); render(how); plan();
}
const needs = () => { const o = a.res && a.res.rec && a.res.rec.chosen; a.dieNeeded = !o || o.o.id === 'prog'; };
function plan() {
  const k = ++a.token; a.byGrade = null; a.ready = !a.res.ok || a.res.stop; if (a.ready) { compareDies(); return; }
  setTimeout(() => {
    if (k !== a.token) return; const last = a.sel, code = last && a.marks.find(m => m.id === last)?.issue.code;
    try { planTooling(a.res, full(), a.pick, dieSet); } catch (e) { console.error(e); a.res.plan = { win: null, best: {}, list: [], fail: 'the outline of this part could not be laid out' }; }
    a.ready = true; a.marks = numbered(a.res); const s = seek([last, code]); a.sel = s ? s.id : null; needs(); render(); fixEffects(); setTimeout(() => { if (k === a.token) { compareDies(); cheaper(k); } }, 60);
  }, 40);
}
// what the fixes of the open finding do to the price
function fixEffects() {
  const m = a.marks.find(x => x.id === a.sel), k = a.token; if (!m || !a.ready || !a.quick) return; const todo = (m.issue.fixes || []).map((f, i) => [f, `${m.id}:${i}`]).filter(([f, key]) => f.mod && !f.add && !a.effects.has(key)); if (!todo.length) return;
  const go = () => { if (k !== a.token || a.sel !== m.id) return; const [f, key] = todo.shift(); try { const r = evaluate(a.body.an, a.body.base, full({ mods: [...a.mods.map(x => x.mod), f.mod] })), u = unitAt(r, a.quick.id); a.effects.set(key, u == null ? null : { du: u - a.quick.unit, of: a.quick.unit }); } catch { a.effects.set(key, null); } if (todo.length) setTimeout(go, 0); else if (a.step === 'findings') renderPanel(); }; setTimeout(go, 30);
}
// one calculation after the other, so the page stays usable. L: a generator, done: takes what it returns
function inSteps(L, token, none, done) { const go = () => { if (token !== a.token) return; let q; try { q = L.next(); } catch (e) { console.warn(e); q = { done: true, value: none }; } if (q.done) done(q.value); else setTimeout(go, 0); }; setTimeout(go, 30); }
// what would make the part cheaper
function cheaper(token) {
  const r = a.res; if (!r.ok || r.stop || !a.quick) { a.alts = []; return; } inSteps(ideas(a.body.an, a.body.base, full(), r, dieSet), token, [], v => { a.alts = v; if (['process', 'meeting'].includes(a.step)) renderPanel(); });
}
// what the part costs in the other grades: only once somebody looks at them
function otherGrades() { if (a.step !== 'material' || !a.ready || a.byGrade || !a.quick) return; a.byGrade = 'busy'; inSteps(inGrades(a.body.an, a.body.base, full(), a.res), a.token, new Map(), v => { a.byGrade = v; if (a.step === 'material') renderPanel(); }); }

// ---------- changes ----------
function acceptEvery() { a.mods = acceptAll(a.body.an, a.body.base, full(), a.mods).changes; a.sel = null; a.was = false; work(); stage.fit(); }
function pickFinding(id, stay) {
  a.look = null; a.sel = id && (a.sel !== id || stay) ? id : null; if (id && a.step !== 'findings') a.step = 'findings'; if (a.sel && (a.view === 'strip' || a.view === 'die')) a.view = PART[0]; render({ to: a.sel }); const m = a.marks.find(x => x.id === a.sel); if (m) { stage.focus(m.issue); fixEffects(); }
}
const setGrade = id => { a.set.matId = id; a.set.sure = false; a.mods = a.mods.filter(x => x.mod.type !== 'material'); keep(); fillTop(); work(); };

// ---------- the new version of a part ----------
async function openNew(f) {
  if (!f) return; if (!readable(f)) { a.cmpMsg = `${f.name} is not a STEP file.`; render(); return; } if (!a.body) { openFile(f); return; }
  const old = { body: a.body, name: a.name, mods: a.mods, pick: a.pick, locked: a.set.locked }, set = a.set, sign = a.sign; stage.status(`Reading ${f.name}`); await frame(); const text = await f.text(), ok = await openText(text, f.name, null, { set: { ...set, locked: [] }, sign, step: 'meeting' }); if (!ok) return;
  const cmp = compareParts({ an: old.body.an, base: old.body.base }, { an: a.body.an, base: a.body.base }); a.set.locked = set.locked.map(h => cmp.holes.get(h)).filter(x => x != null); const kept = carryOver(old.mods, cmp, { an: a.body.an, base: a.body.base }, full()); a.mods = kept.list;
  a.cmp = { was: old, kept, old: old.name === a.name ? 'the old version' : old.name, name: a.name, cmp, basis: old.mods.length ? 'agreed' : 'drawn', wait: true, die: null, why: '' }; a.cmpMsg = ''; if (a.set.locked.length || a.mods.length) work(); else { a.cmp.check = checkChanges(old.mods, cmp, a.res0, kept); render({ to: null }); if (a.ready) compareDies(); }
}
// version 2 of a sample part: the changes the app suggests for version 1 are agreed, then the new file comes in
async function openNext() {
  const s = SAMPLES.find(x => x.id === a.sample); if (!s || !s.then) return; if (!a.mods.length) a.mods = acceptAll(a.body.an, a.body.base, full()).changes; stage.status('Opening version 2');
  try { const r = await fetch(`samples/${s.then}.json`); if (!r.ok) throw new Error('HTTP ' + r.status); const { step } = await r.json(); await openNew({ name: `${s.name}, version 2.step`, text: async () => step }); } catch (e) { console.error(e); stage.status(null); a.cmpMsg = `Version 2 could not be loaded: ${e.message}`; render(); }
}
// the new version in the die of the old one. Again after every change of material, volume, prices or design
function compareDies() {
  const C = a.cmp; if (!C || !C.wait || !a.ready) return; const free = a.res.plan && a.res.plan.win ? a.res.plan : null, done = q => { C.wait = false; Object.assign(C, q || { die: null, why: '' }); if (a.step === 'meeting') renderPanel(); };
  inSteps(bothDies({ old: C.was.body, now: a.body, cmp: C.cmp, set: full(), locked: C.was.locked, agreed: C.was.mods.map(m => m.mod), basis: C.basis === 'needed' ? 'drawn' : C.basis, pick: C.was.pick, free, draw: dieSet }), a.token, null, done);
}

// ---------- showing ----------
const PANEL = { part: partPanel, findings: findingsPanel, material: materialPanel, process: processPanel, strip: stripPanel, die: diePanel, meeting: meetingPanel, shop: shopPanel, method: methodPanel };
const memo = { scroll: {}, open: {} }; let shown = '';
const nameOf = el => { if (!el || el === document.body || !$('#panel').contains(el)) return null; const d = el.dataset, k = ['act', 'f', 'c', 'id', 'v', 'k'].filter(x => d[x] != null).map(x => `[data-${x}="${CSS.escape(d[x])}"]`).join(''); return k ? { q: el.tagName.toLowerCase() + k, raw: el.value, s: el.selectionStart, e: el.selectionEnd } : null; };
function renderPanel(how = {}) {
  const el = $('#panel'), same = shown === a.step, was = same ? nameOf(document.activeElement) : null; if (shown) { memo.scroll[shown] = el.scrollTop; for (const d of $$('details[data-k]', el)) memo.open[`${shown}|${d.dataset.k}`] = d.open; }
  const need = ['findings', 'material', 'process', 'strip', 'die', 'meeting'].includes(a.step) && !a.res; el.innerHTML = need ? partPanel(a) : PANEL[a.step](a); shown = a.step; for (const d of $$('details[data-k]', el)) { const o = memo.open[`${a.step}|${d.dataset.k}`]; if (o != null) d.open = o; }
  tieAll(el); if (a.step !== 'method') markWords(el); if (a.res && a.res.ok) { if (a.step === 'process') costChart(a, el); if (a.step === 'material') physics(a, el); if (a.step === 'strip') angleChart(a, el); if (a.step === 'die') feedPlot(a, el); }
  el.scrollTop = how.top ? 0 : memo.scroll[a.step] || 0; if (was) { const b = $(was.q, el); if (b) { if (was.raw != null && b.tagName === 'INPUT' && b.type !== 'checkbox') b.value = was.raw; b.focus({ preventScroll: true }); if (was.s != null) try { b.setSelectionRange(was.s, was.e); } catch { /* number fields have no selection */ } } }
  if (how.to) { const li = $(`.find[data-id="${CSS.escape(how.to)}"]`, el); if (li) { const r = li.getBoundingClientRect(), p = el.getBoundingClientRect(), col = getComputedStyle(el).overflowY === 'visible'; if (col) { const top = r.top - stageBottom() - 12; if (Math.abs(top) > 40) scrollBy({ top, behavior: 'smooth' }); } else if (r.top < p.top + 8 || r.bottom > p.bottom) { const h = !li.previousElementSibling && li.parentElement.previousElementSibling; el.scrollTop += (h && h.tagName === 'H3' ? h.getBoundingClientRect().top + 6 : r.top) - p.top - 16; } } }
}
const stageBottom = () => { const s = $('#stage'), c = getComputedStyle(s); return c.position === 'sticky' ? s.getBoundingClientRect().height + 60 : 60; };
function rail() {
  const r = a.res, A = r && r.answer, c = (k, t) => `<span class="bdg ${k}">${t}</span>`, tick = `<span class="bdg ok">${icon('tick', 18, 'currentColor', 'Done')}</span>`, crit = a.marks.filter(m => m.cls === 'crit').length, ask = a.marks.filter(m => m.cls === 'ask').length, die = r && r.plan && r.plan.die, warn = die ? die.checks.filter(x => x.st !== 'good').length : 0;
  const badge = { part: r && a.set.sure ? tick : '', findings: !r ? '' : crit ? c('crit', crit) : ask ? c('ask', ask) : tick, process: '', strip: '', die: a.dieNeeded && a.ready && warn ? c('', warn) : '', meeting: A && A.open.length ? c('', A.open.length) : r ? tick : '' }, says = { part: a.set.sure ? 'material confirmed' : '', findings: crit ? `${crit} to change` : '', die: warn ? `${warn} checks to look at` : '', meeting: A && A.open.length ? `${A.open.length} open questions` : '' };
  const b = ([id, t], idle) => `<button type="button" data-act="step" data-v="${id}" class="${idle ? 'idle' : ''}"${a.step === id ? ' aria-current="step"' : ''} title="${t}${says[id] ? ': ' + says[id] : ''}">${icon({ method: 'book' }[id] || id, 22)}<span>${t}</span>${badge[id] || '<span></span>'}</button>`;
  $('#steps').innerHTML = STEPS.map(s => b(s, !r || ((s[0] === 'strip' || s[0] === 'die') && !a.dieNeeded))).join('') + '<hr>' + b(['shop', 'Your shop data']) + b(['method', 'How it works']);
  const on = $('#steps [aria-current]'), R = $('#rail'); if (on && R.scrollWidth > R.clientWidth + 4) R.scrollTo({ left: on.offsetLeft - 40 });
}
function answerBar() {
  const el = $('#answer'), r = a.res; if (!r) { el.innerHTML = `<div class="averdict">${icon('ask', 34, 'var(--ink-3)')}<b>No answer yet</b><p>Open the STEP file of a sheet metal part.</p></div>`; return; }
  const A = r.answer, o = priced(r), V = a.set.volume, k = a.mods.length, f = (step, b, t, cls = '') => `<button type="button" class="${cls}" data-act="step" data-v="${step}"><b>${b}</b><span>${t}</span></button>`, sure = { high: 'Fairly sure', medium: 'Estimate', low: 'Rough' }[A.sure.level];
  el.classList.toggle('busy', !a.ready); el.innerHTML = `<div class="averdict">${icon(A.key, 36, TONE[A.key])}<b>${clean(A.title)}${k ? ` <em>after ${k === 1 ? 'one change' : `${k} changes`}</em>` : ''}</b><p>${k ? `After ${k === 1 ? 'one change' : `${k} changes`}. ` : ''}${clean(A.line)}</p></div>
  <div class="afig">${o ? f('process', partRange(o, V), 'a part') + f('process', toolRange(o), 'for tools', 'opt2') + f('process', weeks(o.weeks), 'to first parts', 'opt') : f('findings', 'No price yet', 'until this is solved')}${o ? f('process', sure, 'not a quote', 'opt2') : ''}${f('meeting', A.open.length || 'None', 'open questions', 'opt')}${f('findings', A.unchecked.length, 'not checked', 'opt')}</div>`;
}
const PART = stage.noGL ? ['flat', '3d'] : ['3d', 'flat'], VIEW = { part: PART, findings: PART, material: PART, process: PART, strip: ['strip'], die: ['die'], meeting: PART, shop: PART, method: PART };
if (stage.noGL) a.view = 'flat'; // without its 3D library the page starts with the flat pattern
function render(how = {}) {
  const r = a.res, D = !!(r && r.ok && !r.stop && (!a.ready || (r.plan && r.plan.win))); if (!VIEW[a.step].includes(a.view)) a.view = VIEW[a.step][0]; if ((a.view === 'strip' || a.view === 'die') && r && (!r.ok || r.stop)) a.view = r.ok ? PART[0] : '3d'; if (a.view === 'flat' && r && !r.ok) a.view = '3d';
  document.documentElement.classList.toggle('nums', a.nums); $('#app').dataset.step = a.step; rail(); renderPanel(how); answerBar(); note(); otherGrades();
  stage.enable({ '3d': !!r, flat: !!(r && r.ok), strip: D, die: D }); stage.show(a.view); if (r) { const i = a.marks.find(m => m.id === a.sel), look = lookedAt(), t = stripTitle(a), b = i ? [...new Set([...(i.issue.wheres || []), i.issue.where].filter(w => w && w.bend != null).map(w => w.bend))] : []; stage.setStrip(a.ready && r.ok && !r.stop ? r.plan : null, r.plan && r.plan.die, a.st, t); stage.update({ res: r, res0: a.res0, marks: look ? [look] : a.marks.filter(m => m.id === a.sel || (m.cls !== 'info' && a.step !== 'material')), sel: look ? 'look' : a.sel, was: a.was, nums: a.nums, bends: a.step === 'material' || a.nums ? true : b, changed: a.mods.length > 0 }); if (a.view === 'die') stage.selectDie(a.part != null ? a.part : a.st != null && r.plan && r.plan.die ? r.plan.die.comps.filter(c => c.sts && c.sts.includes(a.st)).map(c => c.id) : null); }
}
const note = () => { const s = a.sample ? 'Example: ' : ''; $('#sampleNote').textContent = a.body ? `${s}${a.name}` : 'No part open'; };
const GROUP = [['steel', 'Carbon and galvanised steel'], ['ahss', 'High-strength steel'], ['stainless', 'Stainless steel'], ['aluminium', 'Aluminium'], ['copper', 'Copper alloys'], ['titanium', 'Titanium']];
function fillTop() { const L = Mt.allMaterials(), own = L.filter(m => m.own), opt = q => q.map(m => `<option value="${m.id}">${clean(m.name)}</option>`).join(''); $('#mat').innerHTML = (own.length ? `<optgroup label="Your grades">${opt(own)}</optgroup>` : '') + GROUP.map(([g, t]) => `<optgroup label="${t}">${opt(L.filter(m => m.group === g && !m.own))}</optgroup>`).join(''); if (!L.some(m => m.id === a.set.matId)) a.set.matId = 'dc01'; $('#mat').value = a.set.matId; if (document.activeElement !== $('#vol')) $('#vol').value = a.set.volume; $('#nums').checked = a.nums; }

// ---------- what the buttons do ----------
const goto = (id, to) => { const far = (a.sel != null && id !== 'findings') || a.look; a.step = id; a.look = null; if (id !== 'findings') a.sel = null; if (far) stage.fit(); if (id === 'strip' || id === 'die') a.view = id; const el = $('#stage'), one = getComputedStyle($('#panel')).overflowY === 'visible'; render({ top: true }); if (one && scrollY > el.offsetTop) scrollTo({ top: Math.max(0, el.offsetTop - 60) }); const h = $('#panel h2'), t = to && $(`#panel [data-k="${to}"]`); if (t) { t.open = true; t.scrollIntoView({ block: 'center' }); const f = $('input', t); if (f && !one) f.focus({ preventScroll: true }); } else if (h && !one) h.focus({ preventScroll: true }); };
const err = (k, t) => { const m = $(`[data-err="${k}"]`); if (m) m.textContent = t; };
const shopChanged = () => { store(SHOP, a.shop); shop = useShop(a.shop); fillTop(); if (a.body) work(); else render(); };
const DO = {
  open: () => $('#file').click(), recheck: () => $('#file2').click(), loadshop: () => $('#shopFile').click(), more: () => { a.more = true; renderPanel(); }, sample: d => openSample(d.v), step: d => goto(d.v, d.to),
  unit: async d => { if (+d.v === 1) { a.set.unitOk = true; work(); return; } stage.status('Reading the numbers as inches'); await openText(a.text, a.name, a.sample, null, +d.v); }, lock: d => { const H = d.id.split(' '), on = H.every(h => a.set.locked.includes(h)); a.set.locked = on ? a.set.locked.filter(h => !H.includes(h)) : [...new Set([...a.set.locked, ...H])]; work(); },
  pick: d => pickFinding(d.id), fix: d => { const i = a.res.issues.find(x => x.id === d.id), f = i && i.fixes[+d.k]; if (!f || !f.mod) return; a.mods.push(change(i, f)); a.was = false; a.sel = null; work(); }, fixall: acceptEvery, drop: d => { a.mods.splice(+d.k, 1); work(); }, undoall: () => { a.mods = []; work(); }, keep: d => { const k = a.kept[d.id]; if (k && k.state === d.v) delete a.kept[d.id]; else a.kept[d.id] = { note: k ? k.note : '', state: d.v }; render(); },
  grade: d => setGrade(d.v), process: d => { a.set.process = a.res.rec.best.o.id === d.v ? null : d.v; choose(a.res, full()); const o = a.res.rec.chosen; a.quick = { id: o.o.id, unit: o.unit }; a.effects = new Map(); a.marks = numbered(a.res); if (!a.marks.some(m => m.id === a.sel)) a.sel = null; needs(); render(); }, alt: d => { const x = a.alts && a.alts[+d.k], q = x && x.act; if (!q) return; if (q.grade) setGrade(q.grade); else if (q.change) { a.mods.push(q.change); a.was = false; a.sel = null; work(); } else pickFinding(q.issue, true); },
  layout: d => { a.pick = d.v === a.res.plan.auto.type ? null : d.v; a.st = null; a.part = null; plan(); render(); }, station: d => { a.st = a.st === +d.v ? null : +d.v; a.part = null; render({ top: a.st != null }); }, stationtools: () => { a.step = a.view = 'die'; render({ top: true }); if (stage.dieMode !== 'apart') stage.setMode('apart'); }, part: d => { a.part = d.v === '' ? null : +d.v; render({ top: a.part != null }); },
  write: d => { a.write = d.id; renderPanel(); const f = $(`[data-f=answer][data-id="${CSS.escape(d.id)}"]`); if (f) f.focus(); },
  answer: d => { a.write = null; if (a.set.q[d.id] === d.v) delete a.set.q[d.id]; else a.set.q[d.id] = d.v; again(); }, tostage: () => scrollTo({ top: Math.max(0, $('#stage').getBoundingClientRect().top + scrollY - 62), behavior: 'smooth' }), look: d => { a.look = a.look === d.id ? null : d.id; render(); const m = lookedAt(); if (m) stage.focus(m.issue); }, addtol: () => { const T = a.tol; if (!(T.tol > 0) || a.set.tol.some(x => x.kind === T.kind && x.tol === T.tol)) return; a.set.tol.push({ kind: T.kind, tol: T.tol }); again(); }, droptol: d => { a.set.tol.splice(+d.k, 1); again(); }, cmpclose: () => { a.cmp = null; a.look = null; render(); }, again: () => openNext(), basis: d => { Object.assign(a.cmp, { basis: d.v, wait: true, die: null, why: '' }); renderPanel(); setTimeout(compareDies, 30); },
  save: (d, b) => save(d.v, b), copy: (d, b) => copyText(Ex.summaryText(a), 'Summary copied.', b), chip: (d, b) => { a.ask = b.textContent; $('[data-f=ask]').value = a.ask; ask(); }, ask: () => ask(), askstop: () => { if (askCtl) askCtl.abort(); },
  addpress: () => { const p = a.draft.p, q = readPress({ ...p, spm: [p.a, p.b], rate: p.rate ? fromShop(+p.rate) : null }); if (!q) { err('p', 'Fill in force, table, height, stroke and both speeds.'); return; } a.shop.presses.push({ ...q, id: `${q.id}-${a.shop.presses.length}` }); a.draft.p = {}; shopChanged(); }, droppress: d => { a.shop.presses.splice(+d.k, 1); shopChanged(); }, copypress: () => { a.shop.presses = standardPresses().map((p, i) => readPress({ ...p, rate: null }, i)).filter(Boolean); shopChanged(); },
  addgrade: () => { const g = a.draft.g, q = readGrade({ ...g, like: g.like || a.set.matId, price: g.price ? fromShop(+g.price) : null, clear: g.clear ? +g.clear / 100 : null, her: g.her ? +g.her / 100 : null }, a.shop.materials.length); if (!q) { err('g', 'Give the grade a name.'); return; } a.shop.materials.push(q); a.draft.g = {}; shopChanged(); }, dropgrade: d => { a.shop.materials.splice(+d.k, 1); shopChanged(); },
  addspring: () => { const q = readSpring({ angle: 90, ...a.draft.s }); if (!q) { err('s', 'Fill in all four fields. Separate several values with a semicolon.'); return; } (a.shop.spring[a.set.matId] = a.shop.spring[a.set.matId] || []).push(q); a.draft.s = {}; shopChanged(); }, dropspring: d => { const L = a.shop.spring[a.set.matId]; L.splice(+d.k, 1); if (!L.length) delete a.shop.spring[a.set.matId]; shopChanged(); }, resetshop: () => { a.shop = SHOP0(); a.odd = {}; a.shopMsg = 'The starting values are back.'; shopChanged(); },
};
// Only an answer or a tolerance changed: no price depends on them. Whether a second hit can be saved does
function again() { const asked = () => (a.res.ctx ? JSON.stringify([...a.res.ctx.asked]) : ''), was = asked(); choose(a.res, full()); if (!a.res.opts) a.res = evaluate(a.body.an, a.body.base, full()); a.marks = numbered(a.res); render(); if (a.ready && a.alts && asked() !== was) { a.alts = null; cheaper(a.token); } }
// a tolerance or a change between two versions that was opened in its list, as a mark on the part
function lookedAt() { const c = a.cmp && a.look && a.cmp.cmp.changes[+(/^cmp(\d+)$/.exec(a.look) || [])[1]], W = c && placesOf(c, a.cmp.cmp); if (c) return W.length ? { id: 'look', n: 'Δ', cls: 'info', issue: { id: 'look', title: c.title, where: W[0], wheres: W } } : null; const t = a.look && a.res && a.res.tol, x = t && [...t.list, ...t.open].find(q => q.id === a.look); return x ? { id: 'look', n: '±', cls: 'info', issue: { id: 'look', title: `${x.name}, ${x.text}`, where: { faces3: x.faces || [], ...(x.holes && x.holes[0] ? { hole: x.holes[0] } : {}), ...(!(x.faces || []).length && x.bends && x.bends.length ? { bend: x.bends[0] } : {}) } } } : null; }
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (!b || b.disabled || b.dataset.off) return; const f = DO[b.dataset.act]; if (f) { if (b.dataset.act !== 'sample' || a.sample !== b.dataset.v) f(b.dataset, b); } });
// One of the shop's own numbers was typed: a price, a limit, a list of sizes, or a tolerance that a machine holds. An empty
// field, or a number that makes no sense, brings the starting value back
function ownNumber(k, typed, x) {
  const [g, id, end] = k.split('.'), S = a.shop, set = (o, key, v) => { if (v == null) delete o[key]; else o[key] = v; }; let ok = true, range = '';
  if (g === 'price') { const q = priceItems.find(p => p[0] === id), v = x == null ? null : readPrice(id, q[3] === '$' ? fromShop(x) : q[3] === '%' ? x / 100 : x); set(S.prices, id, v); ok = v != null; }
  if (g === 'lim') { const q = LIMITS.find(p => p.id === id), one = x == null ? null : readLimit(id, { [end]: x }), o = { ...S.limits[id] }; set(o, end, one && one[end]); set(S.limits, id, readLimit(id, o)); ok = !!one; range = `Between ${q.lo} and ${q.hi}.`; }
  if (g === 'size') { const L = readSizes(id, typed), q = SIZES.find(p => p.id === id); set(S.sizes, id, L.length ? L : null); ok = L.length > 0; range = `Numbers from ${q.lo} to ${q.hi}, with a semicolon between them.`; }
  if (g === 'hold') { const v = x == null ? null : readHold(id, end, x), o = { ...S.hold[id] }; set(o, end, v); set(S.hold, id, Object.keys(o).length ? o : null); ok = v != null; range = 'Above 0, up to 20.'; }
  if (typed && !ok) a.odd[k] = `${range || 'Enter 0 or more.'} Until then the starting value counts.`; else delete a.odd[k];
}
// fields in the panels
let typing = 0; const later = (f, ms = 450) => { clearTimeout(typing); typing = setTimeout(f, ms); };
const put = (el, done) => {
  const k = el.dataset.f, id = el.dataset.id, v = el.value, x = el.type === 'number' ? numberOf(el) : v; if (!k) return false;
  if (k === 'note') { if (a.kept[id]) a.kept[id].note = v; return true; } if (k === 'ask') { a.ask = v; return true; } if (k === 'answer') { if (v.trim()) a.set.q[id] = v.trim(); else delete a.set.q[id]; if (done) again(); return true; } if (k.startsWith('sign.')) { a.sign[k.slice(5)] = v; return true; }
  if (k === 'tol') { a.tol.tol = x || 0; later(renderPanel, 300); return true; } if (k === 'tolkind') { a.tol.kind = v; renderPanel(); return true; } if (k === 'general') { a.set.general = v || null; a.mods = a.mods.filter(m => m.mod.type !== 'general'); again(); return true; } if (k === 'body') { if (done) { a.mods = []; a.kept = {}; a.sel = null; a.pick = null; a.set.locked = []; setBody(analyseBody(a.file, +v)); } return true; }
  const [g, q] = k.split('.'); if (a.draft[g] && q) { a.draft[g][q] = v; return true; } if (k === 'currency') { a.shop.currency = v; shopChanged(); return true; } if (k === 'fx') { a.shop.fx = x > 0 ? x : null; later(shopChanged); return true; } if (k === 'years') { if (x >= 0.5) { a.shop.years = x; later(shopChanged); } return true; } if (k === 'who') { a.draft.who = v; renderPanel(); return true; }
  if (g === 'rate') { if (x > 0) a.shop.rates[q] = fromShop(x); else delete a.shop.rates[q]; later(shopChanged); return true; } if (['price', 'lim', 'size', 'hold'].includes(g)) { ownNumber(k, v.trim(), x); later(shopChanged); return true; } return false;
};
$('#panel').addEventListener('input', e => { if (e.target.tagName !== 'SELECT') put(e.target, false); }); $('#panel').addEventListener('change', e => { const el = e.target; if (el.dataset.c === 'sure') { a.set.sure = el.checked; if (el.checked && !a.set.q.material) a.set.q.material = 'Yes'; if (!el.checked && a.set.q.material === 'Yes') delete a.set.q.material; work(); return; } if (el.tagName === 'SELECT' || el.dataset.f === 'answer') put(el, true); });
$('#panel').addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur(); });
// the bar at the top
$('#navOpen').addEventListener('click', DO.open); $('#mat').addEventListener('change', e => setGrade(e.target.value)); $('#nums').addEventListener('change', e => { a.nums = e.target.checked; keep(); render(); });
$('#vol').addEventListener('input', e => { const v = numberOf(e.target); if (!(v >= 1)) return; a.set.volume = Math.round(v); keep(); later(() => { if (a.body) work(); }); });
$('#file').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; openFile(f); }); $('#file2').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; openNew(f); });
$('#shopFile').addEventListener('change', async e => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { a.shop = readShop(JSON.parse(await f.text())); a.shopMsg = `Loaded ${f.name}.`; } catch { a.shopMsg = `${f.name} is not a shop data file.`; } shopChanged(); });
// a file may be dropped anywhere
const files = e => !!e.dataTransfer && [...e.dataTransfer.types].includes('Files'), over = on => { $('#dropHint').hidden = !on; };
document.addEventListener('dragover', e => { if (files(e)) { e.preventDefault(); over(true); } }); document.addEventListener('dragleave', e => { if (!e.relatedTarget) over(false); }); document.addEventListener('drop', e => { if (!files(e)) return; e.preventDefault(); over(false); openFile(e.dataTransfer.files[0]); });
// left and right walk through the findings
document.addEventListener('keydown', e => { if (a.step !== 'findings' || !a.marks.length || e.altKey || e.ctrlKey || e.metaKey || !['ArrowLeft', 'ArrowRight'].includes(e.key) || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return; const L = a.marks.filter(m => m.cls !== 'info'), i = L.findIndex(m => m.id === a.sel), k = e.key === 'ArrowRight' ? i + 1 : i < 0 ? L.length - 1 : i - 1; if (L[k]) { e.preventDefault(); pickFinding(L[k].id, true); } });
wordCard();

// ---------- files that leave the page ----------
// Claude's download prompt, the "Save as" window of the Windows app (desktop/), or the browser
const desktop = window.smfDesktop || null; let downloads = null, saving = false;
const say = (t, b) => { const m = b && b.closest('#panel') ? $$('[data-msg]', $('#panel')).find(x => b.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) || $('#panel [data-msg]') : $('#panel [data-msg]'); if (m) m.textContent = t; };
const base = () => (a.sample || a.name || 'part').replace(/\.(step|stp)$/i, '');
async function save(kind, b) {
  if (saving) return; if (!downloads && window.claude) { say('Downloads are not available in this view.', b); return; } if (kind === 'dxf' && window.claude && a.res && a.res.ok) { copyText(Ex.flatDxf(a.res), 'DXF copied. Paste it into a text file named flat.dxf.', b); return; } saving = true;
  try { const d = kind === 'shop' ? { filename: 'shop-data.json', data: shopFile(a.shop) } : kind === 'words' ? { filename: 'press-shop-words.html', data: Ex.wordsHtml() } : Ex.fileOf(kind, base(), a, ['report', 'sign'].includes(kind) ? stage.pictures(pinned(a)) : null); if (!d) { say(a.ready ? 'There is nothing to save for this part.' : 'The die is still being designed. Try again in a moment.', b); return; } const at = downloads ? await downloads.save(d) : browserSave(d); say('Saved ' + (typeof at === 'string' ? at : d.filename), b); }
  catch (e) { const c = e && e.code; if (!c) console.error(e); say(c === 'declined' ? 'Not saved.' : c === 'rate_limited' ? 'Another download is waiting for your answer.' : c === 'host_unavailable' ? 'This app cannot save files. Open the page in a browser.' : c === 'failed' ? e.message : 'The file could not be saved here.', b); } finally { saving = false; }
}
function browserSave({ filename, data }) {
  const type = { html: 'text/html', svg: 'image/svg+xml', json: 'application/json', csv: 'text/csv', step: 'model/step' }[filename.split('.').pop()] || 'text/plain', url = URL.createObjectURL(new Blob([data], { type: type + ';charset=utf-8' })), l = document.createElement('a'); l.href = url; l.download = filename; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
async function copyText(t, ok, b) { try { await navigator.clipboard.writeText(t); say(ok, b); } catch { say('Copying is blocked here.', b); } }

// ---------- Ask Claude ----------
let sampleFn = null, askCtl = null;
async function ask() {
  const q = (a.ask || '').trim(); if (!q || !sampleFn || !a.res || a.asking) return; askCtl = new AbortController(); Object.assign(a, { asking: true, said: 'Thinking' }); renderPanel(); const out = t => { a.said = t; const el = $('#askOut'); if (el) el.textContent = t; };
  const prompt = `You are a senior sheet metal tooling engineer who helps a design engineer to prepare a meeting with the tooling department. Below is the automatic feasibility analysis of the part (JSON). Answer the question from it. Be concrete: name features, numbers and the rule behind each point. Say so when the analysis cannot settle something, and what to ask tooling. Use plain words, short paragraphs or a short list, under 250 words.\n\nAnalysis:\n${Ex.claudeContext(a)}\n\nQuestion: ${q}`;
  try { const r = await sampleFn(prompt, { onText: ({ text }) => out(text), signal: askCtl.signal, modelTier: 'default' }); out(r.text + (r.truncated ? '\n…' : '')); }
  catch (e) { const c = e && e.code; out(c === 'rate_limited' ? 'Claude is busy. Try again in a minute.' : c === 'not_granted' ? 'Asking Claude is not allowed here.' : (e && e.name === 'AbortError') || c === 'aborted' ? (a.said === 'Thinking' ? '' : a.said) : `Claude could not answer: ${(e && e.message) || 'unknown error'}`); if (c === 'not_granted') a.canAsk = false; } finally { a.asking = false; askCtl = null; if (a.step === 'meeting') renderPanel(); }
}
if (window.claude && window.claude.use) { claude.use('downloads').then(d => { downloads = d; }); claude.use('sample').then(s => { sampleFn = s; a.canAsk = !!s; if (s && a.step === 'meeting') renderPanel(); }); } else if (desktop && desktop.save) downloads = desktop;

// ---------- start ----------
const asked = new URLSearchParams(location.search), first = asked.get('sample'), START = SAMPLES.some(s => s.id === first) ? first : 'faulty';
async function openGiven() { try { const r = await fetch('opened.json'); if (!r.ok) throw new Error(await r.text()); const d = await r.json(); await openText(d.step, d.name); } catch (e) { wrong('The file could not be opened', e.message); } }
// Inside Claude a new version of this page reloads it for everyone who has it open. The part, the settings and the
// changes then come back by themselves. An opened file waits in this browser tab and goes nowhere else.
const FILE = KEY + '-file', hot = window.claude && window.claude.hot; function keepFile(text) { if (hot) try { sessionStorage.removeItem(FILE); if (text) sessionStorage.setItem(FILE, text); } catch { /* too large */ } }
async function start(state) {
  const was = state && state.v === 2 ? state : null; let text = null; if (hot && hot.snapshot) hot.snapshot(() => (a.body ? { v: 2, name: a.name, sample: a.sample, scale: a.scale, back: { body: a.body.i, set: a.set, mods: a.mods, kept: a.kept, pick: a.pick, step: a.step, view: a.view, sign: a.sign, ask: a.ask } } : was || {})); if (was && !was.sample) try { text = sessionStorage.getItem(FILE); } catch { /* blocked */ }
  if (text) await openText(text, was.name, null, was.back, was.scale || 1); else if (was && SAMPLES.some(s => s.id === was.sample)) await openSample(was.sample, was.back); else { await openSample(START); if (!was && asked.has('next')) await openNext(); if (was) $('#sampleNote').textContent = `This page was updated. Open ${was.name} again to go on.`; }
}
fillTop(); render(); if (desktop && desktop.opened) openGiven(); else if (hot && hot.ready) hot.ready(start); else start(hot && hot.data);
export { a, stage, NB, list, cash, CLS };
