// Hemplan: UI glue between the plan editor, the 3D view, the catalogue and the panels.
import { t, setLang, getLang } from './i18n.js';
import { CATALOG, STORES, CATS, CHECKED, byId, defaultBulb } from './catalog.js';
import { analyzeFloor, homeArea, itemCorners, wallLen, wallDir, dist, uid, polyArea, pointInPoly, projT } from './geom.js';
import { newProject, newFloor, newLoft, mkItem, mkWall, History, kvGet, kvSet, baseOf, loftsOf, isRaised, raisedOf, layersOf, findItem, roomHeight, rescaleFloor, finishOf, FINISHES, LOFT_SLAB, OPENING_DEFAULTS } from './model.js';
import { TEMPLATES, templateById } from './templates.js';
import { createPlan } from './plan2d.js';
import { readPhoto, readPlan } from './detect.js';
import { itemSpec, lampOutput, applyScene, roomLux, LUX_TARGET, lookup } from './lighting.js';
import { CITIES, sunPosition, localToUTC, dayInfo, fmtH } from './sun.js';
import { parseLocation, geocode, isShortLink, inSweden } from './location.js';
import { runChecks, SOURCES } from './checks.js';
import { createViewer } from './scene3d.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kr = (n) => (n == null ? '–' : Math.round(n).toLocaleString('sv-SE') + ' kr');
const isWide = () => innerWidth >= 1000;
const two = (en, sv) => (getLang() === 'sv' ? sv : en);
const dec = (v, d = 2) => (getLang() === 'sv' ? v.toFixed(d).replace('.', ',') : v.toFixed(d));
const toNum = (v) => parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));

let project = null, floorIdx = 0, analyses = [], sel = null, view = 'plan', viewer = null, dirty3d = true, noGL = false;
const hist = new History(), images = new Map();
const sun = { date: new Date().toISOString().slice(0, 10), hour: 12, playing: false };
const ui = { catStore: 'all', catCat: 'all', catQ: '', wallT: 0.12 };

// ------------------------------------------------------------------ helpers used by modules
const floorLabel = (i) => { const f = project.floors[i]; if (f.name) return f.name; if (f.loft) { const l = loftsOf(project, baseOf(project, i)); return t('loft') + (l.length > 1 ? ' ' + (l.indexOf(i) + 1) : ''); } return `${t('floor')} ${project.floors.slice(0, i + 1).filter((q) => !q.loft).length}`; };
const roomName = (r) => r.name || t('roomTypes.' + (r.type in { living: 1, bedroom: 1, kitchen: 1, bath: 1, hall: 1, closet: 1, storage: 1, loft: 1 } ? r.type : 'other'));
function obstacles(f) {
  const out = [];
  for (const it of f.items) {
    const sp = itemSpec(it, project.custom);
    if (sp.listOnly || sp.mount === 'ceiling' || sp.mount === 'wall' || ['rug', 'curtain', 'officeChair'].includes(sp.model) || (it.elev || 0) > 0.6 || sp.w * sp.d < 0.02) continue;
    out.push(itemCorners(it.x, it.y, sp.w, sp.d, it.rot));
  }
  return out;
}
function analyzeAll() {
  analyses = project.floors.map((f, i) => {
    if (!f.loft) return analyzeFloor(f, obstacles(f), { raised: raisedOf(project, i).map((l) => project.floors[l].loft.pts) });
    const b = project.floors[baseOf(project, i)];                         // a loft: the same walls, cut to its outline
    return analyzeFloor({ ...f, walls: b.walls.concat(f.walls) }, obstacles(f), { outline: f.loft.pts, above: f.loft.z });
  });
}
function imageOf(fl) {
  if (!fl.image?.src) return null;
  let rec = images.get(fl.id);
  if (!rec || rec.src !== fl.image.src) {
    const img = new Image(); img.onload = () => plan.draw(); img.src = fl.image.src;
    rec = { src: fl.image.src, img }; images.set(fl.id, rec);
  }
  return rec.img.complete && rec.img.naturalWidth ? rec.img : null;
}
let hintTimer;
function hint(text, ms = 4800) { const h = $('#hint'); h.textContent = text; h.classList.add('show'); clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('show'), ms); }
let dlgDone = null;
// ask({ title, text, input: { value, unit }, buttons: [[key, label, primary]] }) -> chosen key, or the typed text; null when closed
function ask({ title, text = '', input, buttons }) {
  dlgDone?.(null); $('#hint').classList.remove('show');
  const box = $('#dlg'), list = buttons || [['ok', t('ok'), true]];
  box.innerHTML = `<div class="card" role="dialog" aria-modal="true"><h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${input ? `<div class="inrow"><input id="dlgIn" type="text" inputmode="decimal" autocomplete="off" value="${esc(input.value ?? '')}"><span>${esc(input.unit || '')}</span></div>` : ''}<div class="btnrow">${list.map(([k, l, pr]) => `<button class="btn${pr ? ' primary' : ''}" data-k="${k}">${esc(l)}</button>`).join('')}<button class="btn" data-k="">${t('cancel')}</button></div></div>`;
  box.hidden = false;
  box.style.pointerEvents = 'none'; setTimeout(() => { box.style.pointerEvents = ''; }, 350);   // the tap that opened it must not press it
  const inp = $('#dlgIn'); if (inp) { inp.focus(); inp.select(); }
  return new Promise((res) => {
    const done = (v) => { if (dlgDone !== done) return; dlgDone = null; box.hidden = true; box.innerHTML = ''; res(v); };
    dlgDone = done;
    const pick = (k) => done(k ? (input ? inp.value : k) : null);
    $$('[data-k]', box).forEach((b) => b.onclick = () => pick(b.dataset.k));
    box.onclick = (e) => { if (e.target === box) done(null); };
    box.onkeydown = (e) => { if (e.key === 'Enter' && input) { e.preventDefault(); pick(list[0][0]); } if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
  });
}
async function busy(text, work) {
  const b = $('#busy'); b.querySelector('span').textContent = text; b.hidden = false;
  await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));             // let the message appear first
  try { return await work(); } finally { b.hidden = true; }
}
function currentSun() { const p = project.site; return sunPosition(localToUTC(sun.date, sun.hour), p.lat, p.lon); }

// Furniture belongs to the level it stands on: moved across the edge of a raised floor, it goes up or down with it.
function settle(id) {
  if (id && curFloor().loft) return;                                       // on a loft's own plan everything stays on the loft
  const b = baseOf(project, floorIdx), up = raisedOf(project, b), list = id ? [findItem(project, b, id)].filter(Boolean) : layersOf(project, b).flatMap((fi) => project.floors[fi].items.map((it) => ({ it, fi })));
  for (const { it, fi } of list) {
    if (/stair/i.test(itemSpec(it, project.custom).model)) continue;
    const to = up.find((i) => pointInPoly([it.x, it.y], project.floors[i].loft.pts)) ?? b;
    if (to !== fi) { project.floors[fi].items = project.floors[fi].items.filter((q) => q !== it); project.floors[to].items.push(it); }
  }
}

// ------------------------------------------------------------------ editing protocol
function begin() { hist.push(project); }
let saveTimer, rebuildTimer;
function changed(opts = {}) {
  if (!opts.live) {
    analyzeAll();
    project.updated = Date.now();
    clearTimeout(saveTimer); saveTimer = setTimeout(save, 600);
    refreshPanels();
  }
  dirty3d = true;
  plan.draw();
  if (!opts.live) schedule3d(); else if (view !== 'plan') schedule3d(400);
  if (sel) renderProps(opts.live);
}
function schedule3d(ms = 120) { if (view === 'plan' || !viewer) return; clearTimeout(rebuildTimer); rebuildTimer = setTimeout(rebuild3d, ms); }
function rebuild3d() { if (!viewer || !dirty3d) return; dirty3d = false; viewer.rebuild(project, analyses, floorIdx); pushSun(); if (sel?.kind === 'item') viewer.select(sel.id); }
async function save() { const ok = await kvSet('project', project); $('#saved').textContent = ok ? t('autosaved') + '.' : ''; }
function setProject(p, keepView) {
  project = p; floorIdx = Math.min(floorIdx, p.floors.length - 1); if (!keepView) floorIdx = 0;
  sel = null; analyzeAll(); dirty3d = true;
  if (viewer) viewer.state.fitted = false;
  refreshAll(); plan.fit(); schedule3d(0);
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 300);
}
function restore(p) {
  if (!p) return;
  if (floorIdx >= p.floors.length) { floorIdx = 0; if (viewer) viewer.state.floor = 0; }     // the floor or loft in view may be gone
  project = p; sel = null;
  analyzeAll(); plan.setSel(null); dirty3d = true; if ($('#size').classList.contains('show')) closeSize(); refreshAll(); schedule3d(0); save();
}
function undo() { restore(hist.undo(project)); }
function redo() { restore(hist.redo(project)); }

// ------------------------------------------------------------------ plan editor
const plan = createPlan($('#plan'), {
  project: () => project, floorIdx: () => floorIdx, analysis: (i) => analyses[i], image: imageOf, t,
  begin, changed, hint, settle, wallT: () => ui.wallT,
  select: (s) => { sel = s; renderProps(); if (viewer) viewer.select(s?.kind === 'item' ? s.id : null); updateDraftBar(); },
  calibrate, addLoft, sunAz: () => { const s = currentSun(); return { az: s.az, el: s.el }; },
  planInsets: () => ({ top: isWide() ? 70 : 78, bottom: isWide() ? 84 : $('#size').classList.contains('show') ? $('#size').offsetHeight + 100 : 150 }),
});

// ------------------------------------------------------------------ views
function setView(v) {
  if (v === 'split' && !isWide()) v = 'plan';
  view = v; document.body.dataset.view = v;
  $$('[data-view]').forEach((b) => b.classList.toggle('on', b.dataset.view === v));
  if (v !== 'plan') { ensureViewerSync(); viewer?.setActive(true); if (dirty3d) rebuild3d(); } else viewer?.setActive(false);
  requestAnimationFrame(() => { plan.resize(); if (viewer) { viewer.resize(); if (!viewer.state.userOrbit && viewer.mode === 'overview') viewer.fit(); } });
  updateDraftBar();
}
// scene3d is bundled; create synchronously
function makeViewer() {
  try {
    viewer = createViewer($('#view3d'), {
      onPick: (id, fi) => { if (id) { if (!layersOf(project, floorIdx).includes(fi)) setFloor(baseOf(project, floorIdx) === baseOf(project, fi) && isRaised(project.floors[fi]) ? baseOf(project, fi) : fi); sel = { kind: 'item', id }; plan.setSel(sel); renderProps(); } else { sel = null; plan.setSel(null); renderProps(); } },
      roomName: (type) => t('roomTypes.' + type),
      insets: () => (isWide() ? { top: 0.08, bottom: 0.08 } : { top: 0.1, bottom: 0.24 }),
    });
    viewer.setActive(false);
  } catch (e) { console.error(e); viewer = null; noGL = true; $('#no3d').hidden = false; $('#no3d small').textContent = e.message; }
}
function ensureViewerSync() { if (viewer || noGL) return; const ok = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })(); if (ok) makeViewer(); else { noGL = true; $('#no3d').hidden = false; } }
function setFloor(i) {
  floorIdx = i; sel = null; plan.setSel(null); renderProps();
  $('#floorSel').value = String(i);
  plan.fit(); dirty3d = true;
  if (viewer) { viewer.state.floor = i; viewer.setFloor(i); schedule3d(0); }
  refreshPanels();
}
function pushSun() { if (!viewer) return; const s = currentSun(); viewer.setSun(s.az, s.el, project.site.north || 0); }

// ------------------------------------------------------------------ properties card
function curFloor() { return project.floors[floorIdx]; }
function findSel() {
  const fl = curFloor(); if (!sel) return null;
  if (sel.kind === 'item') return findItem(project, floorIdx, sel.id)?.it;
  if (sel.kind === 'wall') return fl.walls.find((w) => w.id === sel.id);
  if (sel.kind === 'opening') { const w = fl.walls.find((q) => q.id === sel.wallId); return w && { w, o: w.openings.find((o) => o.id === sel.id) }; }
  if (sel.kind === 'balcony') return fl.balconies.find((b) => b.id === sel.id);
  if (sel.kind === 'loft') return project.floors.find((f) => f.id === sel.id && f.loft) || null;
  if (sel.kind === 'room') { const A = analyses[floorIdx], r = A.byRid.get(A.grid.at(sel.p[0], sel.p[1])); return r; }
  return null;
}
const field = (label, html) => `<label class="f"><span>${label}</span>${html}</label>`;
const num = (id, v, step = 1, min = '', max = '') => `<input type="number" inputmode="decimal" id="${id}" value="${v}" step="${step}" min="${min}" max="${max}">`;
function renderProps(live) {
  const box = $('#props'), obj = findSel();
  if (!obj || (sel.kind === 'opening' && !obj.o)) { box.classList.remove('show'); box.innerHTML = ''; return; }
  if (live && box.classList.contains('show') && document.activeElement?.closest('#props')) return;
  let h = '', title = '', sub = '';
  if (sel.kind === 'item') {
    const it = obj, sp = itemSpec(it, project.custom), store = STORES[sp.store]?.name || sp.store || '';
    title = sp.name; sub = `${store}${sp.price != null && sp.store !== 'FIX' && !it.own ? ' · ' + kr(sp.price) : ''}${sp.url ? ` · <a href="${esc(sp.url)}" target="_blank" rel="noopener">${getLang() === 'sv' ? 'Öppna' : 'Open'} ↗</a>` : ''}`;
    if (sp.note) sub += `<br><small>${esc(sp.note)}</small>`;
    if (!sp.listOnly) {
      h += `<div class="row btns rot"><button data-rot="-90" aria-label="-90">⟲ 90°</button><button data-rot="-15" aria-label="-15">⟲ 15°</button><button data-rot="15" aria-label="15">15° ⟳</button><button data-rot="90" aria-label="90">90° ⟳</button><input type="number" inputmode="decimal" id="pRot" value="${Math.round(it.rot)}" aria-label="${t('rotate')}"><span class="u">°</span></div>`;
      h += `<details class="more" ${isWide() || ui.moreOpen ? 'open' : ''}><summary>${getLang() === 'sv' ? 'Mått och höjd' : 'Size and height'} · ${Math.round(sp.w * 100)}×${Math.round(sp.d * 100)}×${Math.round(sp.h * 100)} cm</summary><div class="grid4">${field(t('width'), num('pW', Math.round(sp.w * 100), 1, 5))}${field(getLang() === 'sv' ? 'Djup' : 'Depth', num('pD', Math.round(sp.d * 100), 1, 1))}${field(t('height'), num('pH', Math.round(sp.h * 100), 1, 1))}${sp.mount !== 'ceiling' ? field(getLang() === 'sv' ? 'Över golv' : 'Above floor', num('pElev', Math.round((sp.mount === 'wall' ? sp.elev : it.elev || 0) * 100), 1, 0)) : ''}</div><small class="muted">cm</small></details>`;
    } else h += `<div class="row">${field(getLang() === 'sv' ? 'Antal' : 'Quantity', num('pQty', it.qty || 1, 1, 1))}</div>`;
    const lo = lampOutput(it, project.custom);
    if (lo) h += lampControls(it, sp, lo);
    if (sp.store !== 'FIX') h += `<label class="switch"><input type="checkbox" id="pOwn" ${it.own ? 'checked' : ''}><span>${two('I already have this', 'Jag har den redan')}</span></label>`;
    h += `<div class="row btns"><button id="pDup">${t('dup')}</button>${sp.sink || sp.hob ? `<button id="pMir">${t('flip')} ↔</button>` : ''}<button id="p3d">${t('view3d')}</button><button class="danger" id="pDel">${t('del')}</button></div>`;
  } else if (sel.kind === 'wall') {
    const w = obj; title = t('tWall'); sub = `${wallLen(w).toFixed(2)} m`;
    h += `<div class="row">${field(t('length') + ' m', num('pLen', wallLen(w).toFixed(2), 0.01, 0.1))}${field(t('thickness') + ' cm', num('pT', Math.round(w.t * 100), 1, 4, 80))}</div>`;
    h += `<div class="row btns"><button data-addop="door">+ ${t('tDoor')}</button><button data-addop="window">+ ${t('tWindow')}</button><button class="danger" id="pDel">${t('del')}</button></div>`;
  } else if (sel.kind === 'opening') {
    const { o } = obj; title = t('opening.' + o.type); sub = `${Math.round(o.w * 100)} cm`;
    h += `<div class="row">${field(t('type'), `<select id="pType">${Object.keys(OPENING_DEFAULTS).map((k) => `<option value="${k}" ${k === o.type ? 'selected' : ''}>${t('opening.' + k)}</option>`).join('')}</select>`)}</div>`;
    h += `<div class="row">${field(t('width') + ' cm', num('pOW', Math.round(o.w * 100), 1, 30))}${field(t('height') + ' cm', num('pOH', Math.round(o.h * 100), 1, 30))}${o.type === 'window' ? field(t('sill') + ' cm', num('pOS', Math.round((o.sill || 0) * 100), 1, 0)) : ''}</div>`;
    h += `<div class="row btns">${o.type !== 'window' && o.type !== 'passage' ? `<button id="pFlip">${t('flip')} ↕</button><button id="pHinge">${t('flip')} ↔</button>` : ''}<button class="danger" id="pDel">${t('del')}</button></div>`;
  } else if (sel.kind === 'balcony') {
    const b = obj; title = t('tBalcony'); sub = `${polyArea(b.pts).toFixed(1)} m²`;
    h += `<div class="row">${field(t('railing') + ' cm', num('pRail', Math.round((b.railing ?? 1.1) * 100), 1, 50, 200))}</div><div class="row btns"><button class="danger" id="pDel">${t('del')}</button></div>`;
  } else if (sel.kind === 'loft') {
    const l = obj.loft, li = project.floors.indexOf(obj), low = isRaised(obj), over = roomHeight(project, li), a = analyses[li].rooms.reduce((q, r) => q + r.area, 0); title = obj.name || t('loft'); sub = `${dec(a, 1)} m²`;
    h += `<div class="row">${field(t('loftLevel') + ' cm', num('pLz', Math.round(l.z * 100), 1, 20, 500))}${field(t('railing') + ' cm', num('pLr', Math.round((l.rail ?? 0.9) * 100), 1, 0, 150))}${field(two('Ceiling cm', 'Takhöjd cm'), num('pLh', Math.round(project.floors[baseOf(project, li)].height * 100), 1, 200, 600))}</div>`;
    h += `<div class="row">${field(two('Railing style', 'Räckets stil'), `<select id="pLs"><option value="">${two('Black metal', 'Svart metall')}</option><option value="wood" ${l.style === 'wood' ? 'selected' : ''}>${two('White posts, timber handrail', 'Vita stolpar, handledare i trä')}</option></select>`)}</div>`;
    if (low) h += `<label class="switch"><input type="checkbox" id="pLo" ${l.open ? 'checked' : ''}><span>${two('Open underneath', 'Öppet under')}</span></label>`;
    h += `<p class="muted">${low ? two(`Raised floor with ${dec(over)} m headroom on top.`, `Upphöjt golv med ${dec(over)} m fri höjd ovanpå.`) : two(`Headroom: ${dec(l.z - LOFT_SLAB)} m under, ${dec(over)} m on top.`, `Fri höjd: ${dec(l.z - LOFT_SLAB)} m under, ${dec(over)} m ovanpå.`)}</p><div class="row btns"><button class="danger" id="pDel">${t('del')}</button></div>`;
  } else if (sel.kind === 'room') {
    const r = obj, up = r.under > 0.05 ? r.under : 0; title = roomName(r); sub = `${(r.area - up).toFixed(1)} m²${up ? two(` + ${up.toFixed(1)} m² raised`, ` + ${up.toFixed(1)} m² upphöjt`) : ''}`;
    const lab = r.label;
    h += `<div class="row">${field(t('name'), `<input id="pName" value="${esc(lab?.name || '')}" placeholder="${esc(t('roomTypes.' + (r.type || 'other')))}">`)}${field(t('type'), `<select id="pRType">${Object.keys(t('roomTypes')).map((k) => `<option value="${k}" ${k === r.type ? 'selected' : ''}>${t('roomTypes.' + k)}</option>`).join('')}</select>`)}</div>`;
    if (r.type !== 'shaft') h += `<div class="row">${field(two('Floor finish in 3D', 'Golvmaterial i 3D'), `<select id="pRF">${FINISHES.map((k) => `<option value="${k}" ${k === finishOf(r) ? 'selected' : ''}>${t('finish.' + k)}</option>`).join('')}</select>`)}</div>`;
    const lx = roomLuxOf(floorIdx, r); if (lx != null) h += `<p class="muted">${t('lux')}: ~${Math.round(lx)} lx</p>`;
  }
  box.innerHTML = `<button class="x" aria-label="${t('close')}">×</button><h3>${esc(title)}</h3><p class="sub">${sub}</p>${h}`;
  box.classList.add('show');
  wireProps(obj);
}
function lampControls(it, sp, lo) {
  const st = it.light || {};
  const bulbs = CATALOG.concat(project.custom).filter((c) => c.cat === 'bulb' && c.socket === sp.light.socket);
  let h = `<div class="lamp"><div class="row"><label class="switch"><input type="checkbox" id="lOn" ${st.on !== false ? 'checked' : ''}><span>${t('on')}</span></label>`;
  if (sp.light.socket !== 'integrated') h += field(t('bulb'), `<select id="lBulb">${bulbs.map((b) => `<option value="${b.id}" ${b.id === st.bulb ? 'selected' : ''}>${esc(b.name)}${b.price != null ? ' · ' + kr(b.price) : ''}</option>`).join('')}</select>`);
  h += '</div>';
  if (lo.smart !== 'none') {
    h += `<div class="row">${field(`${t('dim')} <b id="lDimV">${Math.round((st.dim ?? 1) * 100)}%</b>`, `<input type="range" id="lDim" min="1" max="100" value="${Math.round((st.dim ?? 1) * 100)}">`)}</div>`;
    if (lo.kRange[1] > lo.kRange[0]) h += `<div class="row">${field(`${t('kelvin')} <b id="lKV">${lo.kelvin} K</b>`, `<input type="range" class="kelvin" id="lK" min="${lo.kRange[0]}" max="${lo.kRange[1]}" step="100" value="${lo.kelvin}">`)}</div>`;
    if (lo.smart === 'color') h += `<div class="row">${field(t('colour'), `<input type="color" id="lCol" value="${st.color || '#ffb36b'}">`)}<label class="switch"><input type="checkbox" id="lUseCol" ${st.useColor ? 'checked' : ''}><span>${t('colour')}</span></label></div>`;
  }
  h += `<p class="muted">${Math.round(lo.lumen)} lm · ${lo.kelvin} K${lo.smart !== 'none' ? ' · smart' : ''}</p></div>`;
  return h;
}
function wireProps(obj) {
  const box = $('#props');
  box.querySelector('.x').onclick = () => { sel = null; plan.setSel(null); renderProps(); viewer?.select(null); };
  const on = (id, ev, fn) => { const el = box.querySelector('#' + id); if (el) el.addEventListener(ev, fn); };
  const commit = (fn, live) => { if (!live) begin(); fn(); changed(live ? { live: true } : {}); };
  const more = box.querySelector('details.more'); if (more) more.ontoggle = () => { ui.moreOpen = more.open; };
  const del = () => {
    begin(); const fl = curFloor();
    if (sel.kind === 'item') { const q = project.floors[findItem(project, floorIdx, sel.id)?.fi ?? floorIdx]; q.items = q.items.filter((i) => i.id !== sel.id); }
    if (sel.kind === 'wall') fl.walls = fl.walls.filter((w) => w.id !== sel.id);
    if (sel.kind === 'opening') obj.w.openings = obj.w.openings.filter((o) => o.id !== sel.id);
    if (sel.kind === 'balcony') fl.balconies = fl.balconies.filter((b) => b.id !== sel.id);
    if (sel.kind === 'loft') {
      const li = project.floors.findIndex((f) => f.id === sel.id), b = baseOf(project, li);
      if (isRaised(project.floors[li])) project.floors[b].items.push(...project.floors[li].items);       // furniture steps down into the room
      project.floors.splice(li, 1); sel = null; analyzeAll(); renderFloorSel(); setFloor(b); changed(); return;
    }
    sel = null; plan.setSel(null); changed(); renderProps();
  };
  on('pDel', 'click', del);
  if (sel.kind === 'item') {
    const it = obj, sp = itemSpec(it, project.custom);
    const setDim = (k, id) => on(id, 'change', (e) => commit(() => { const v = Math.max(0.01, (+e.target.value || 1) / 100); it[k] = v; }));
    setDim('w', 'pW'); setDim('d', 'pD'); setDim('h', 'pH');
    on('pQty', 'change', (e) => commit(() => { it.qty = Math.max(1, Math.round(+e.target.value || 1)); }));
    on('pRot', 'change', (e) => commit(() => { it.rot = ((+e.target.value % 360) + 360) % 360; }));
    on('pElev', 'change', (e) => commit(() => { it.elev = Math.max(0, (+e.target.value || 0) / 100); }));
    $$('[data-rot]', box).forEach((b) => b.onclick = () => commit(() => { it.rot = (((it.rot + +b.dataset.rot) % 360) + 360) % 360; }));
    on('pMir', 'click', () => commit(() => { it.flip = !it.flip; }));
    on('pDup', 'click', () => { begin(); const c = JSON.parse(JSON.stringify(it)); c.id = uid(); c.x += 0.3; c.y += 0.3; project.floors[findItem(project, floorIdx, it.id)?.fi ?? floorIdx].items.push(c); settle(c.id); sel = { kind: 'item', id: c.id }; plan.setSel(sel); changed(); });
    on('pOwn', 'change', (e) => commit(() => { if (e.target.checked) it.own = true; else delete it.own; }));
    on('p3d', 'click', () => { if (view === 'plan') setView(isWide() ? 'split' : '3d'); setTimeout(() => viewer?.focus(it.id), 300); });
    const L = () => (it.light = it.light || {});
    on('lOn', 'change', (e) => { begin(); L().on = e.target.checked; lightsChanged(); });
    on('lBulb', 'change', (e) => { begin(); L().bulb = e.target.value; lightsChanged(true); });
    on('lDim', 'input', (e) => { L().dim = +e.target.value / 100; $('#lDimV').textContent = e.target.value + '%'; lightsChanged(false, true); });
    on('lK', 'input', (e) => { L().kelvin = +e.target.value; L().useColor = false; $('#lKV').textContent = e.target.value + ' K'; const u = $('#lUseCol'); if (u) u.checked = false; lightsChanged(false, true); });
    on('lCol', 'input', (e) => { L().color = e.target.value; L().useColor = true; const u = $('#lUseCol'); if (u) u.checked = true; lightsChanged(false, true); });
    on('lUseCol', 'change', (e) => { L().useColor = e.target.checked; lightsChanged(); });
    void sp;
  }
  if (sel.kind === 'wall') {
    const w = obj;
    on('pLen', 'change', (e) => commit(() => {
      const L = Math.max(0.1, +e.target.value || wallLen(w)), [dx, dy] = wallDir(w), old = w.b.slice(), nb = [+(w.a[0] + dx * L).toFixed(3), +(w.a[1] + dy * L).toFixed(3)];
      for (const q of curFloor().walls) for (const en of ['a', 'b']) if (dist(q[en], old) < 0.012) q[en] = nb.slice();
    }));
    on('pT', 'change', (e) => commit(() => { w.t = Math.max(0.04, Math.min(0.8, (+e.target.value || 12) / 100)); ui.wallT = w.t; }));
    $$('[data-addop]', box).forEach((b) => b.onclick = () => {
      const type = b.dataset.addop, def = OPENING_DEFAULTS[type], L = wallLen(w), ow = Math.min(def.w, L - 0.1);
      if (ow < 0.4) { hint(t('wallShort')); return; }
      begin(); const o = { id: uid(), type, ...def, w: ow, pos: L / 2, side: 1, hinge: 0 }; (w.openings = w.openings || []).push(o);
      sel = { kind: 'opening', id: o.id, wallId: w.id }; plan.setSel(sel); changed();
    });
  }
  if (sel.kind === 'opening') {
    const { w, o } = obj, L = wallLen(w);
    on('pType', 'change', (e) => commit(() => { const d = OPENING_DEFAULTS[e.target.value]; o.type = e.target.value; o.h = d.h; o.sill = d.sill; }));
    on('pOW', 'change', (e) => commit(() => { o.w = Math.max(0.3, Math.min(L - 0.05, (+e.target.value || 90) / 100)); o.pos = Math.max(o.w / 2, Math.min(L - o.w / 2, o.pos)); }));
    on('pOH', 'change', (e) => commit(() => { o.h = Math.max(0.3, (+e.target.value || 200) / 100); }));
    on('pOS', 'change', (e) => commit(() => { o.sill = Math.max(0, (+e.target.value || 0) / 100); }));
    on('pFlip', 'click', () => commit(() => { o.side = -(o.side || 1); }));
    on('pHinge', 'click', () => commit(() => { o.hinge = o.hinge ? 0 : 1; }));
  }
  if (sel.kind === 'loft') {
    const base = project.floors[baseOf(project, project.floors.indexOf(obj))];
    on('pLz', 'change', (e) => commit(() => setLevel(obj, base, (+e.target.value || 210) / 100)));
    on('pLh', 'change', (e) => commit(() => { base.height = Math.max(2, obj.loft.z + 0.4, Math.min(6, (+e.target.value || 250) / 100)); }));
    on('pLo', 'change', (e) => commit(() => { obj.loft.open = e.target.checked; }));
    on('pLs', 'change', (e) => commit(() => { if (e.target.value) obj.loft.style = e.target.value; else delete obj.loft.style; }));
    on('pLr', 'change', (e) => commit(() => { obj.loft.rail = Math.max(0, Math.min(1.5, (+e.target.value || 0) / 100)); }));
  }
  if (sel.kind === 'balcony') on('pRail', 'change', (e) => commit(() => { obj.railing = Math.max(0.5, (+e.target.value || 110) / 100); }));
  if (sel.kind === 'room') {
    const r = obj;
    const ensure = () => { let lab = r.label; if (!lab) { lab = { id: uid(), x: sel.p[0], y: sel.p[1], name: '', type: r.type === 'shaft' ? 'other' : r.type }; curFloor().rooms.push(lab); } return lab; };
    on('pName', 'change', (e) => commit(() => { ensure().name = e.target.value.trim(); }));
    on('pRType', 'change', (e) => commit(() => { ensure().type = e.target.value; }));
    on('pRF', 'change', (e) => commit(() => { ensure().floor = e.target.value; }));
  }
}
// a loft that becomes low enough to be a raised floor takes the furniture under it up on top
function setLevel(loft, base, z) { loft.loft.z = +Math.max(0.2, Math.min(base.height - 0.4, z)).toFixed(3); if (isRaised(loft)) settle(); }
function lightsChanged(full, live) {
  if (full) dirty3d = true;
  plan.draw(); viewer?.updateLights();
  if (full) schedule3d(0);
  clearTimeout(saveTimer); saveTimer = setTimeout(save, 600);
  if (!live) { renderProps(); renderLight(); renderList(); }
}

// ------------------------------------------------------------------ adding items
function addItem(catId) {
  const c = lookup(catId, project.custom); if (!c) return;
  if (!curFloor().walls.length && !c.listOnly) { /* allowed: empty plan */ }
  const A = analyses[floorIdx];
  let [x, y] = plan.center();
  const rid = A?.grid?.at(x, y);
  if (!(rid > 0) && A?.rooms.length) { const r = [...A.rooms].sort((p, q) => q.area - p.area)[0]; if (r) { x = r.freeAt[0]; y = r.freeAt[1]; } }
  begin();
  const extra = {};
  if (c.light) extra.light = { on: true, dim: 1, kelvin: 2700, bulb: c.light.socket !== 'integrated' ? defaultBulb[c.light.socket] : undefined };
  const it = mkItem(catId, +x.toFixed(3), +y.toFixed(3), 0, extra);
  curFloor().items.push(it); settle(it.id);
  sel = { kind: 'item', id: it.id };
  closeSheets();
  if (view === '3d' && !isWide()) setView('plan');
  plan.setSel(sel); changed(); plan.reveal(it.x, it.y);
  hint(c.listOnly ? (getLang() === 'sv' ? 'Tillagd i inköpslistan.' : 'Added to the shopping list.') : t('tapToPlace'));
}

// ------------------------------------------------------------------ plan picture: upload, read, set the size
let photo = null;                                                          // the picture as it was uploaded, for a second try
function pixels(img, max = 2600) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = Math.min(1, max / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(W * k)); c.height = Math.max(1, Math.round(H * k));
  const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  return g.getImageData(0, 0, c.width, c.height);
}
function toUrl(pic) {
  const c = document.createElement('canvas'); c.width = pic.width; c.height = pic.height;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(pic.data), pic.width, pic.height), 0, 0);
  return c.toDataURL('image/jpeg', 0.86);
}
async function loadImage(file) {
  const url = URL.createObjectURL(file);
  try { return await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('unreadable')); i.src = url; }); } finally { setTimeout(() => URL.revokeObjectURL(url), 4000); }
}
async function uploadImage(file) {
  if (/pdf$/i.test(file.type) || /\.pdf$/i.test(file.name)) { ask({ title: two('PDFs can’t be read yet', 'PDF kan inte läsas ännu'), text: two('Open the PDF, take a screenshot of the plan and upload that instead.', 'Öppna PDF:en, ta en skärmbild av ritningen och ladda upp den i stället.') }); return; }
  let img;
  try { img = await loadImage(file); } catch (e) { ask({ title: two('This picture can’t be opened here', 'Bilden kan inte öppnas här'), text: two('The browser doesn’t know the file format. Take a screenshot of the picture and upload that instead.', 'Webbläsaren känner inte igen filformatet. Ta en skärmbild av bilden och ladda upp den i stället.') }); return; }
  closeSheets();
  if (curFloor().loft) setFloor(baseOf(project, floorIdx));
  if (curFloor().walls.length) {
    const how = await ask({ title: two('Where should the new plan go?', 'Var ska den nya ritningen hamna?'), text: two('A new plan replaces the one you have open. Save it first under Project if you want to keep it.', 'En ny plan ersätter den du har öppen. Spara den först under Projekt om du vill ha kvar den.'), buttons: [['new', two('Start a new plan', 'Börja en ny plan'), true], ['floor', two('Replace the walls on this floor', 'Byt väggarna på den här våningen')]] });
    if (!how) return;
    begin(); if (how === 'new') { const site = { ...project.site }; project = newProject(); if (site.place) project.site = site; floorIdx = 0; sel = null; analyzeAll(); refreshAll(); }
  } else begin();
  photo = { px: pixels(img), floor: curFloor().id };
  if (view === '3d') setView('plan');
  await readPicture();
}
// clean the picture, find walls and openings, put both on the floor
async function readPicture(whole = false) {
  const fl = project.floors.find((f) => f.id === photo.floor) || curFloor();
  const res = await busy(two('Reading the plan…', 'Läser ritningen…'), () => { const r = readPhoto(photo.px, { whole }); return { ...r, src: toUrl(r.pic) }; });
  const s = res.mpp || 12 / Math.max(res.pic.width, res.pic.height);
  fl.image = { src: res.src, x: 0, y: 0, s, opacity: res.walls.length ? 0.4 : 0.75, show: true, clean: true, calibrated: false, guess: res.walls.length ? { s, by: res.basis } : null, open: !!res.open };
  placeWalls(fl, res);
  if (viewer) viewer.state.fitted = false;
  changed(); setTool('select'); renderTools(); openSize();
  setTimeout(() => plan.fit(), 60);
}
function placeWalls(fl, res) {
  const im = fl.image, X = (p) => [+(im.x + p[0] * im.s).toFixed(3), +(im.y + p[1] * im.s).toFixed(3)], m = (v) => +(v * im.s).toFixed(3);
  fl.walls = res.walls.map((w) => mkWall(X(w.a), X(w.b), m(w.t), false, w.openings.map((o) => ({ type: o.type, pos: m(o.pos), w: m(o.w), ...(o.side ? { side: o.side, hinge: o.hinge } : {}) }))));
  analyzeAll();
  const A = analyses[project.floors.indexOf(fl)];
  // of the doors that lead out, the one in the wall with the fewest windows is the front door
  const outside = A.openingsInfo.filter((q) => q.o.type === 'door' && q.rooms.some((r) => r === 0) && q.rooms.some((r) => r > 0)).sort((p, q) => p.wall.openings.filter((o) => o.type === 'window').length - q.wall.openings.filter((o) => o.type === 'window').length);
  outside.forEach((q, i) => Object.assign(q.o, { type: i ? 'balconyDoor' : 'entrance', h: OPENING_DEFAULTS[i ? 'balconyDoor' : 'entrance'].h }));
  // names that are safe to guess: the biggest room and the one behind the front door
  fl.rooms = [];
  const big = [...A.rooms].sort((p, q) => q.area - p.area)[0], hallId = outside[0]?.rooms.find((r) => r > 0);
  if (big?.area > 9) fl.rooms.push({ id: uid(), x: big.freeAt[0], y: big.freeAt[1], name: '', type: 'living' });
  const hall = hallId && hallId !== big?.rid && A.byRid.get(hallId); if (hall) fl.rooms.push({ id: uid(), x: hall.freeAt[0], y: hall.freeAt[1], name: '', type: 'hall' });
}
async function detect() {
  if (curFloor().loft) setFloor(baseOf(project, floorIdx));
  const fl = curFloor(), img = imageOf(fl);
  if (!img) { hint(t('emptyHint')); return; }
  if (fl.walls.length && !(await ask({ title: t('confirmReplace'), buttons: [['ok', two('Replace', 'Ersätt'), true]] }))) return;
  begin();
  if (!fl.image.clean) { photo = { px: pixels(img), floor: fl.id }; await readPicture(); return; }
  // zoomed in on a part of the picture: read only that part
  const [[vx0, vy0], [vx1, vy1]] = plan.viewRect(), im = fl.image, W = img.naturalWidth, H = img.naturalHeight;
  const roi = [Math.max(0, (vx0 - im.x) / im.s), Math.max(0, (vy0 - im.y) / im.s), Math.min(W, (vx1 - im.x) / im.s), Math.min(H, (vy1 - im.y) / im.s)], part = ((roi[2] - roi[0]) * (roi[3] - roi[1])) / (W * H);
  const res = await busy(two('Reading the plan…', 'Läser ritningen…'), () => readPlan(pixels(img, 1e5), { mpp: im.calibrated ? im.s : 0, roi: part > 0.05 && part < 0.6 ? roi : null }));
  if (!res.walls.length) { hist.stack.pop(); openSize(); return; }
  if (!im.calibrated) { rescaleFloor(project, floorIdx, res.mpp / im.s, [im.x, im.y]); im.s = res.mpp; im.guess = { s: res.mpp, by: res.basis }; }
  im.open = !!res.open; placeWalls(fl, res); changed(); openSize();
}

// ---- the size card
const biggest = () => { const r = [...analyses[floorIdx].rooms].sort((p, q) => q.area - p.area)[0]; return r ? `${dec(Math.min(r.bx1 - r.bx0, r.by1 - r.by0) + 0.05)} × ${dec(Math.max(r.bx1 - r.bx0, r.by1 - r.by0) + 0.05)} m` : ''; };
function closeSize() { $('#size').classList.remove('show'); $('#size').innerHTML = ''; if (!isWide()) plan.fit(); }
function openSize(clash) {
  if (curFloor().loft) setFloor(baseOf(project, floorIdx));
  const fl = curFloor(), A = analyses[floorIdx], im = fl.image, box = $('#size'), rooms = A.rooms.filter((r) => r.area > 0.8).length, ops = fl.walls.flatMap((w) => w.openings || []), n = (k) => ops.filter((o) => k.includes(o.type)).length;
  sel = null; plan.setSel(null); renderProps();
  const word = (c, en1, en, sv1, sv) => `${c} ${two(c === 1 ? en1 : en, c === 1 ? sv1 : sv)}`;
  let h = '';
  if (!fl.walls.length) {
    h = `<h3>${two('No solid walls found', 'Inga ifyllda väggar hittades')}</h3><p>${two('The app reads plans where walls are thick, dark lines. If the walls are only outlined or light grey, draw them on top of the picture with the Wall tool.', 'Appen läser ritningar där väggarna är tjocka, mörka streck. Är väggarna bara konturer eller ljusgrå, rita dem ovanpå bilden med verktyget Vägg.')}</p>
    <div class="btnrow">${photo ? `<button class="btn primary" id="szWhole">${two('Read the whole picture', 'Läs hela bilden')}</button>` : ''}<button class="btn" id="szDraw">${t('start3')}</button><button class="btn" id="szLen">${two('Mark a known length', 'Markera en känd längd')}</button></div>`;
  } else {
    const found = `${word(rooms, 'room', 'rooms', 'rum', 'rum')}, ${word(n(['window']), 'window', 'windows', 'fönster', 'fönster')}, ${word(n(['door', 'entrance', 'balconyDoor', 'sliding']), 'door', 'doors', 'dörr', 'dörrar')}`;
    const how = !im ? '' : im.calibrated ? two('The size is set.', 'Storleken är satt.') : im.guess?.by === 'doors' || im.guess?.by === 'openings' ? two('The size is estimated from the door widths and can be 10% off.', 'Storleken är uppskattad från dörrbredderna och kan vara 10 % fel.') : two('The size is only a rough guess.', 'Storleken är bara en grov gissning.');
    h = `<h3>${two('Set the size', 'Ange storleken')}</h3><p><b>${two('Found', 'Hittade')} ${found}.</b> ${how} ${two('Largest room now', 'Största rummet nu')}: ${biggest()}.</p>`;
    if (clash) {
      const door = `${Math.round(clash.door * 100)} cm`, a = dec(clash.area, 1);
      h += `<p class="warnbox">${clash.k < 1 ? two(`${a} m² is too small for this drawing: the doors would be only ${door} wide. Plans often leave out floor with less than 1.9 m headroom, for example under a loft or a sloping roof.`, `${a} m² är för litet för den här ritningen: dörrarna skulle bli bara ${door} breda. Ritningar räknar ofta bort golv med under 1,9 m takhöjd, till exempel under ett loft eller snedtak.`) : two(`${a} m² is too big for this drawing: the doors would be ${door} wide. The printed area may include another floor or a store room outside the home.`, `${a} m² är för stort för den här ritningen: dörrarna skulle bli ${door} breda. Arean kan räkna in en annan våning eller ett förråd utanför bostaden.`)}</p>`;
      if (clash.k < 1) h += `<label class="f">${two('Area printed separately (loft), m²', 'Area som står separat (loft), m²')}<div class="inrow"><input id="szMore" type="text" inputmode="decimal" autocomplete="off" placeholder="11,4"><button class="btn primary" id="szAdd">${t('add')}</button></div></label>`;
      h += `<div class="btnrow"><button class="btn" id="szLen">${two('Mark a known length', 'Markera en känd längd')}</button><button class="btn" id="szKeep">${two('Keep the estimate', 'Behåll uppskattningen')}</button><button class="btn" id="szForce">${two(`Use ${a} m² anyway`, `Använd ${a} m² ändå`)}</button></div>`;
    } else {
      if (im?.open || !rooms) h += `<p class="warnbox">${two('A room isn’t closed yet, often because of an angled wall or bay window. Close it with the Wall tool, or set the size with a known length.', 'Ett rum är inte slutet ännu, ofta på grund av en sned vägg eller ett burspråk. Stäng det med verktyget Vägg, eller ange storleken med en känd längd.')}</p>`;
      else h += `<label class="f">${two('Living area printed on the plan, m²', 'Boarea som står på ritningen, m²')}<div class="inrow"><input id="szArea" type="text" inputmode="decimal" autocomplete="off" placeholder="41,2"><button class="btn primary" id="szUse">${t('apply')}</button></div></label>`;
      h += `<div class="btnrow"><button class="btn" id="szLen">${two('Mark a known length', 'Markera en känd längd')}</button><button class="btn" id="szKeep">${im && !im.calibrated ? two('Keep the estimate', 'Behåll uppskattningen') : t('close')}</button></div>`;
      if (photo && im) h += `<button class="link" id="szWhole">${two('Wrong part of the picture? Read all of it', 'Fel del av bilden? Läs hela')}</button>`;
    }
  }
  box.innerHTML = `<button class="x" aria-label="${t('close')}">×</button>${h}`; box.classList.add('show'); $('#hint').classList.remove('show');
  if (!isWide()) plan.fit();
  const on = (id, fn) => { const el = $('#' + id); if (el) el.onclick = fn; };
  box.querySelector('.x').onclick = closeSize; on('szKeep', () => { closeSize(); hint(two('Name rooms with the Room tool. Tap a door or window to change it.', 'Namnge rummen med verktyget Rum. Tryck på en dörr eller ett fönster för att ändra.'), 7000); });
  on('szLen', () => { closeSize(); setTool('tCalibrate'); }); on('szWhole', () => { closeSize(); begin(); readPicture(true); }); on('szDraw', () => { closeSize(); setTool('tWall'); });
  on('szUse', () => useArea(toNum($('#szArea').value))); on('szForce', () => useArea(clash.area, true)); on('szAdd', () => { const v = toNum($('#szMore').value); if (v > 0) useArea(clash.area + v); });
  for (const [i, bt] of [['szArea', 'szUse'], ['szMore', 'szAdd']]) { const el = $('#' + i); if (el) el.onkeydown = (e) => { if (e.key === 'Enter') $('#' + bt).click(); }; }
}
function useArea(m2, force) {
  // the printed area may or may not include a raised floor
  const up = raisedOf(project, floorIdx).reduce((q, i) => q + analyses[i].rooms.reduce((v, r) => v + r.area, 0), 0);
  if (!(m2 > 5 && m2 < 2000)) { hint(two('Type the area in square metres, for example 41,2.', 'Skriv arean i kvadratmeter, till exempel 41,2.')); return; }
  const fl = curFloor(), now = homeArea(fl, analyses[floorIdx]); if (!(now > 1)) return;
  $('#hint').classList.remove('show');
  const k = Math.sqrt(m2 / (up && Math.abs(m2 - now - up) < Math.abs(m2 - now) ? now + up : now)), im = fl.image, ref = im?.guess && im.guess.by !== 'size' ? (im.s * k) / im.guess.s : 1;
  if (!force && Math.abs(ref - 1) > 0.09) { openSize({ area: m2, k: ref, door: 0.86 * ref }); return; }
  setScale(k);
}
function setScale(k, origin) {
  begin(); rescaleFloor(project, floorIdx, k, origin || [0, 0]); const im = curFloor().image; if (im) im.calibrated = true;
  if (viewer) viewer.state.fitted = false;
  closeSize(); changed(); plan.fit(); setTool('select');
  hint(two(`Size set. The largest room is ${biggest()}: check one wall with a tape measure.`, `Storleken är satt. Största rummet är ${biggest()}: kontrollera en vägg med måttband.`), 8000);
}
async function calibrate(a, b) {
  const d = dist(a, b); if (d < 0.02) return;
  const v = await ask({ title: two('How long is it in reality?', 'Hur långt är det i verkligheten?'), text: two(`It is ${dec(d)} m on the plan now.`, `Det är ${dec(d)} m på ritningen nu.`), input: { value: dec(d), unit: 'm' }, buttons: [['ok', two('Set the size', 'Ange storleken'), true]] });
  let L = toNum(v); if (v == null || !(L > 0)) { setTool('select'); return; }
  if (L > 45 && L / d > 20) L /= 100;                                      // typed in centimetres
  setScale(L / d, a);
}

// ---- lofts
function addLoft(pts) {
  begin();
  const bi = baseOf(project, floorIdx), b = project.floors[bi], raised = b.height < 3.2; if (raised) b.height = 3.6;
  const f = newLoft(pts, 2.1), at = bi + loftsOf(project, bi).length + 1; project.floors.splice(at, 0, f);
  analyzeAll(); renderFloorSel(); setTool('select'); setFloor(at);
  sel = { kind: 'loft', id: f.id }; plan.setSel(sel); changed(); renderProps();
  hint(raised ? two('Loft added, and the ceiling raised to 3.6 m to make room. Set the real heights here: up to 150 cm the loft becomes a raised floor.', 'Loft tillagt, och taket höjt till 3,6 m för att ge plats. Ange de riktiga höjderna här: upp till 150 cm blir loftet ett upphöjt golv.') : two('Loft added. Set its real height here: up to 150 cm it becomes a raised floor. Add a loft stair from Kitchen & bath.', 'Loft tillagt. Ange den riktiga höjden här: upp till 150 cm blir det ett upphöjt golv. Lägg till en lofttrappa från Kök & bad.'), 8000);
}

// ------------------------------------------------------------------ tools & draft bar
const TOOLS = [
  ['select', '<path d="M5 3l13 8-6 1.5L9 19z"/>'],
  ['tWall', '<path d="M3 17h18M3 13h18" stroke-width="3"/>'],
  ['tDoor', '<path d="M5 20V6h6M5 20a14 14 0 0 1 14-14" fill="none"/>'],
  ['tWindow', '<rect x="3" y="9" width="18" height="6"/><path d="M3 12h18"/>'],
  ['tPassage', '<path d="M3 12h5M16 12h5M8 8v8M16 8v8" />'],
  ['tBalconyDoor', '<rect x="6" y="3" width="12" height="18"/><path d="M8 6h8v6H8z"/>'],
  ['tBalcony', '<path d="M3 10h18v9H3zM3 14h18M7 10v9M11 10v9M15 10v9"/>'],
  ['tLoft', '<path d="M3 9h13v3H3zM5 9V5M9 9V5M13 9V5M4 5h11M16 12l4 8M13 12l4 8M14.5 15h3.5M16 18h3"/>'],
  ['tRoom', '<path d="M4 4h16v16H4z"/><path d="M8 12h8"/>'],
  ['tMeasure', '<path d="M3 16l13-13 5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>'],
];
function renderTools() {
  const svg = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`, btn = (attr, d, label, on) => `<button ${attr} class="${on ? 'on' : ''}" title="${label}">${svg(d)}<span>${label}</span></button>`, fl = curFloor(), has = fl && (fl.image || fl.walls.length);
  $('#tools').innerHTML = btn('data-act="upload"', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 16V9M9 11.5L12 8.5l3 3"/>', two('Plan image', 'Ritning'))
    + (has ? btn('data-act="size"', '<path d="M3 12h18M3 8v8M21 8v8M9 10v4M15 10v4"/>', t('tCalibrate'), plan.tool === 'tCalibrate') : '')
    + (fl?.image ? btn('data-act="detect"', '<path d="M4 4h6M4 4v6M20 4h-6M20 4v6M4 20h6M4 20v-6M20 20h-6M20 20v-6M8 12h8"/>', t('detect')) : '')
    + '<span class="sep"></span>' + TOOLS.map(([k, d]) => btn(`data-tool="${k}"`, d, t(k === 'select' ? 'tSelect' : k), plan.tool === k)).join('')
    + '<span class="sep"></span>' + btn('data-act="fit"', '<path d="M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6"/>', two('Fit', 'Anpassa'));
  $$('#tools [data-tool]').forEach((b) => b.onclick = () => setTool(b.dataset.tool));
  $$('#tools [data-act]').forEach((b) => b.onclick = () => { const a = b.dataset.act; if (a === 'upload') $('#fileImg').click(); if (a === 'detect') detect(); if (a === 'size') openSize(); if (a === 'fit') plan.fit(); });
}
const TOOL_HINT = {
  tWall: { en: 'Tap to place wall corners. Tap the last point again or Done to stop. Snaps to corners, walls and 45°.', sv: 'Tryck för att sätta väggens hörn. Tryck på sista punkten igen eller Klar för att sluta. Fäster mot hörn, väggar och 45°.' },
  tDoor: { en: 'Tap a wall to put a door there.', sv: 'Tryck på en vägg för att sätta in en dörr.' },
  tWindow: { en: 'Tap a wall to put a window there.', sv: 'Tryck på en vägg för att sätta in ett fönster.' },
  tPassage: { en: 'Tap a wall to make an open passage.', sv: 'Tryck på en vägg för att göra en öppning.' },
  tBalconyDoor: { en: 'Tap an outside wall to add a balcony door.', sv: 'Tryck på en yttervägg för att lägga till en balkongdörr.' },
  tBalcony: { en: 'Tap the balcony corners, then tap the first corner or Done.', sv: 'Tryck på balkongens hörn och sedan på första hörnet eller Klar.' },
  tLoft: { en: 'Tap the loft corners over the room, then tap the first corner or Done.', sv: 'Tryck på loftets hörn ovanpå rummet och sedan på första hörnet eller Klar.' },
  tRoom: { en: 'Tap a room to name it and set its type.', sv: 'Tryck på ett rum för att namnge det och välja typ.' },
  tMeasure: { en: 'Tap two points to measure.', sv: 'Tryck på två punkter för att mäta.' },
};
function setTool(k) {
  if (curFloor().loft && ['tLoft', 'tBalcony', 'tDoor', 'tWindow', 'tPassage', 'tBalconyDoor'].includes(k)) { hint(two('Go to the floor below to change walls, doors and windows.', 'Gå till våningen under för att ändra väggar, dörrar och fönster.')); return; }
  if (k !== 'select' && $('#size').classList.contains('show')) closeSize();
  plan.setTool(k); renderTools(); updateDraftBar();
  if (k === 'tCalibrate') hint(t('calibHint'), 8000);
  else if (TOOL_HINT[k]) hint(TOOL_HINT[k][getLang()] || TOOL_HINT[k].en, 6000);
  if (k === 'tWall') { $('#wallT').hidden = false; } else $('#wallT').hidden = true;
}
function updateDraftBar() {
  const show = view !== '3d' && ['tWall', 'tBalcony', 'tLoft'].includes(plan.tool);
  $('#draftBar').hidden = !show;
}

// ------------------------------------------------------------------ sheets
function closeSheets() { $$('.sheet').forEach((s) => s.classList.remove('show')); $$('#dock [data-open]').forEach((b) => b.classList.remove('on')); }
function openSheet(id) {
  const s = $('#' + id), was = s.classList.contains('show'); closeSheets();
  if (!was) { s.classList.add('show'); $(`#dock [data-open="${id}"]`)?.classList.add('on'); ({ 'sh-cat': renderCatalog, 'sh-sun': () => { renderSun(); renderLight(); }, 'sh-checks': renderChecks, 'sh-list': renderList, 'sh-proj': renderProject })[id]?.(); }
}

// ---- catalogue
function renderCatalog() {
  const all = CATALOG.filter((c) => c.cat !== 'bulb').concat(project.custom.filter((c) => c.cat !== 'bulb'));
  const stores = ['all', ...Object.keys(STORES).filter((s) => all.some((c) => c.store === s))];
  $('#catStores').innerHTML = stores.map((s) => `<button class="chip ${ui.catStore === s ? 'on' : ''}" data-s="${s}">${s === 'all' ? t('allStores') : STORES[s].name}</button>`).join('');
  const cats = ['all', ...CATS.filter((k) => all.some((c) => c.cat === k))];
  $('#catCats').innerHTML = cats.map((k) => `<button class="chip ${ui.catCat === k ? 'on' : ''}" data-c="${k}">${k === 'all' ? (getLang() === 'sv' ? 'Allt' : 'All') : t('cats.' + k)}</button>`).join('');
  const q = ui.catQ.toLowerCase();
  const list = all.filter((c) => (ui.catStore === 'all' || c.store === ui.catStore) && (ui.catCat === 'all' || c.cat === ui.catCat) && (!q || (c.name + ' ' + (STORES[c.store]?.name || '') + ' ' + t('cats.' + c.cat)).toLowerCase().includes(q)));
  $('#catList').innerHTML = list.map((c) => `<li><div class="ci"><b>${esc(c.name)}</b><small>${esc(STORES[c.store]?.name || c.store)} · ${c.listOnly ? (getLang() === 'sv' ? 'endast lista' : 'list only') : `${Math.round(c.w * 100)}×${Math.round(c.d * 100)}×${Math.round(c.h * 100)} cm`}${c.note ? ' · ' + esc(c.note) : ''}</small></div><div class="cp">${c.store === 'FIX' ? '' : c.price == null ? `<small>${t('notChecked')}</small>` : kr(c.price)}${c.url ? `<a href="${esc(c.url)}" target="_blank" rel="noopener" aria-label="open">↗</a>` : ''}<button class="add" data-add="${c.id}">+</button></div></li>`).join('') || `<li class="muted">–</li>`;
  $$('#catStores [data-s]').forEach((b) => b.onclick = () => { ui.catStore = b.dataset.s; renderCatalog(); });
  $$('#catCats [data-c]').forEach((b) => b.onclick = () => { ui.catCat = b.dataset.c; renderCatalog(); });
  $$('#catList [data-add]').forEach((b) => b.onclick = () => addItem(b.dataset.add));
  $('#catChecked').textContent = `${t('checked')} ${CHECKED}. ${getLang() === 'sv' ? 'Priser ändras; kontrollera i butiken.' : 'Prices change; check with the shop.'}`;
}
function addOwnItem(e) {
  e.preventDefault();
  const f = e.target, v = (n) => f.elements[n].value.trim();
  const shop = v('shop') || t('own');
  const model = v('model');
  const c = { id: 'own-' + uid(), cat: v('cat'), store: 'OWN', shop, name: v('name') || 'Item', price: v('price') ? +v('price').replace(',', '.') : null, url: /^https?:\/\//.test(v('url')) ? v('url') : '',
    w: (+v('w') || 60) / 100, d: (+v('d') || 60) / 100, h: (+v('h') || 75) / 100, model, color: parseInt((v('color') || '#cccccc').slice(1), 16), note: shop !== t('own') ? shop : '' };
  if (model === 'pendant' || model === 'tableLamp' || model === 'uplighter') c.light = { sockets: 1, socket: 'E27', beam: model === 'uplighter' ? 'up' : 'down' };
  if (model === 'pendant') c.mount = 'ceiling';
  begin(); project.custom.push(c); try { const lib = JSON.parse(localStorage.getItem('hemplan-own') || '[]'); lib.push(c); localStorage.setItem('hemplan-own', JSON.stringify(lib.slice(-200))); } catch (er) { /* ignore */ }
  f.reset(); $('#ownForm').hidden = true; changed(); addItem(c.id);
}

// ---- sun & light
function renderSun() {
  const p = project.site, info = dayInfo(sun.date, p.lat, p.lon), s = currentSun();
  $('#locName').textContent = p.place || `${p.lat.toFixed(4)}, ${p.lon.toFixed(4)}`;
  $('#locCoords').textContent = `${p.lat.toFixed(4)}° N, ${p.lon.toFixed(4)}° E`;
  $('#cityChips').innerHTML = CITIES.map(([n]) => `<button class="chip ${p.place === n ? 'on' : ''}" data-city="${n}">${n}</button>`).join('');
  $$('#cityChips [data-city]').forEach((b) => b.onclick = () => { const c = CITIES.find((q) => q[0] === b.dataset.city); setPlace(c[0], c[1], c[2]); });
  $('#sunDate').value = sun.date; $('#sunTime').value = sun.hour; $('#sunTimeV').textContent = fmtH(sun.hour);
  $('#north').value = p.north || 0; $('#northV').textContent = `${Math.round(p.north || 0)}°`;
  const dl = info.rise != null && info.set != null ? info.set - info.rise : info.polarNight ? 0 : 24;
  $('#sunInfo').innerHTML = info.polarNight ? `<p class="warnline">☾ ${t('polarNight')}</p>` : `
    <div class="kv"><span>${t('sunrise')}</span><b>${fmtH(info.rise)}</b></div><div class="kv"><span>${t('sunset')}</span><b>${fmtH(info.set)}</b></div>
    <div class="kv"><span>${t('daylen')}</span><b>${Math.floor(dl)} h ${Math.round((dl % 1) * 60)} min</b></div><div class="kv"><span>${t('sunMax')}</span><b>${info.maxEl.toFixed(1)}° · ${fmtH(info.maxAt)}</b></div>
    <div class="kv"><span>${getLang() === 'sv' ? 'Solen nu' : 'Sun now'}</span><b>${s.el > -0.8 ? `${s.el.toFixed(1)}° ${getLang() === 'sv' ? 'höjd' : 'up'}, ${compass(s.az)}` : getLang() === 'sv' ? 'under horisonten' : 'below the horizon'}</b></div>`;
  $('#sunChart').innerHTML = sunChart(info);
  renderSunHours();
}
const compass = (az) => { const n = getLang() === 'sv' ? ['N', 'NO', 'O', 'SO', 'S', 'SV', 'V', 'NV'] : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']; return `${n[Math.round(az / 45) % 8]} (${Math.round(az)}°)`; };
function sunChart(info) {
  const p = project.site, W = 320, H = 96, pts = [], ys = [];
  for (let h = 0; h <= 24; h += 0.25) { const el = sunPosition(localToUTC(sun.date, h), p.lat, p.lon).el; ys.push(el); pts.push([(h / 24) * W, el]); }
  const maxE = Math.max(60, ...ys), y = (e) => H / 2 - (e / maxE) * (H / 2 - 4);
  const path = pts.map(([x, e], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y(e).toFixed(1)}`).join('');
  const cur = currentSun().el, cx = (sun.hour / 24) * W;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="sun elevation"><rect x="0" y="0" width="${W}" height="${H / 2}" fill="#eaf2f8"/><rect x="0" y="${H / 2}" width="${W}" height="${H / 2}" fill="#e9e6df"/>
  <path d="${path}" fill="none" stroke="#f0a020" stroke-width="2"/><line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" stroke="#a8a49a" stroke-width="1"/>
  ${[6, 12, 18].map((h) => `<line x1="${(h / 24) * W}" x2="${(h / 24) * W}" y1="0" y2="${H}" stroke="rgba(0,0,0,.08)"/><text x="${(h / 24) * W + 3}" y="${H - 4}" font-size="9" fill="#6b6b6b">${h}:00</text>`).join('')}
  <circle cx="${cx}" cy="${y(cur)}" r="5" fill="${cur > 0 ? '#f5b82e' : '#7d8aa3'}" stroke="#fff" stroke-width="1.5"/></svg>`;
}
function renderSunHours() {
  // direct sun possible through each window: sun above 2° and in front of the window (within 85°)
  const p = project.site, out = [];
  project.floors.forEach((fl, fi) => {
    const A = analyses[fi]; if (!A) return;
    const per = new Map();
    for (const inf of A.openingsInfo) {
      if (!['window', 'balconyDoor'].includes(inf.o.type) || !inf.out || !inf.roomRid) continue;
      const faceAz = ((Math.atan2(inf.out[0], -inf.out[1]) * 180) / Math.PI - (p.north || 0) + 720) % 360;
      let mins = 0;
      for (let h = 0; h < 24; h += 1 / 12) { const s = sunPosition(localToUTC(sun.date, h), p.lat, p.lon); if (s.el < 2) continue; let d = Math.abs(s.az - faceAz); if (d > 180) d = 360 - d; if (d < 85) mins += 5; }
      const r = A.byRid.get(inf.roomRid), key = r.rid, cur = per.get(key) || { r, mins: 0, faces: new Set() };
      cur.mins = Math.max(cur.mins, mins); cur.faces.add(compass(faceAz).split(' ')[0]); per.set(key, cur);
    }
    for (const v of per.values()) out.push({ fi, ...v });
  });
  $('#sunHours').innerHTML = out.length ? out.sort((a, b) => b.mins - a.mins).map((o) => `<div class="kv"><span>${esc(roomName(o.r))}${project.floors.length > 1 ? ` · ${esc(floorLabel(o.fi))}` : ''} <small>(${[...o.faces].join(', ')})</small></span><b>${o.mins >= 60 ? `${Math.floor(o.mins / 60)} h ${o.mins % 60 ? (o.mins % 60) + ' min' : ''}` : `${o.mins} min`}</b></div>`).join('') : `<p class="muted">${getLang() === 'sv' ? 'Inga fönster i planen ännu.' : 'No windows in the plan yet.'}</p>`;
}
function setPlace(name, lat, lon) { begin(); project.site.place = name; project.site.lat = lat; project.site.lon = lon; changed(); renderSun(); pushSun(); }
async function findLocation() {
  const q = $('#locInput').value.trim(); if (!q) return;
  const res = $('#locResults');
  const c = parseLocation(q);
  if (c) { setPlace(`${c.lat.toFixed(4)}, ${c.lon.toFixed(4)}`, c.lat, c.lon); res.innerHTML = inSweden(c.lat, c.lon) ? '' : `<p class="warnline">${getLang() === 'sv' ? 'Platsen ligger utanför Sverige; tiderna visas i svensk tid.' : 'This is outside Sweden; times are shown in Swedish time.'}</p>`; $('#locInput').value = ''; return; }
  if (isShortLink(q)) { res.innerHTML = `<p class="warnline">${getLang() === 'sv' ? 'Korta kartlänkar kan inte läsas. Öppna länken och kopiera hela adressen från adressfältet, eller klistra in koordinaterna.' : 'Short map links can\'t be read. Open the link and copy the full address from the address bar, or paste the coordinates.'}</p>`; return; }
  res.innerHTML = `<p class="muted">${getLang() === 'sv' ? 'Söker…' : 'Searching…'}</p>`;
  try {
    const list = await geocode(q, getLang());
    if (!list.length) { res.innerHTML = `<p class="warnline">${getLang() === 'sv' ? 'Hittade inget. Prova gatuadress och ort, eller koordinater.' : 'Nothing found. Try street and town, or coordinates.'}</p>`; return; }
    res.innerHTML = list.map((r, i) => `<button class="res" data-i="${i}">${esc(r.name)}</button>`).join('') + `<small class="muted">© OpenStreetMap contributors</small>`;
    $$('#locResults [data-i]').forEach((b) => b.onclick = () => { const r = list[+b.dataset.i]; setPlace(r.name.split(',').slice(0, 2).join(','), r.lat, r.lon); res.innerHTML = ''; $('#locInput').value = ''; });
  } catch (e) { res.innerHTML = `<p class="warnline">${getLang() === 'sv' ? 'Adressökningen fungerade inte just nu. Klistra in koordinater i stället.' : 'Address lookup didn\'t work right now. Paste coordinates instead.'}</p>`; }
}
function roomLuxOf(fi, r) {
  const A = analyses[fi]; let lm = 0, any = false;
  for (const it of layersOf(project, fi).flatMap((i) => project.floors[i].items)) { const o = lampOutput(it, project.custom); if (!o) continue; if (A.grid.at(it.x, it.y) === r.rid) { lm += o.lumen; any = true; } }
  return any ? roomLux(lm, r.area) : null;
}
function renderLight() {
  const A = analyses[floorIdx];
  $('#scenes').innerHTML = ['morning', 'day', 'evening', 'cosy', 'movie', 'night', 'off'].map((s) => `<button class="chip" data-scene="${s}">${t(s === 'off' ? 'allOff' : 'scene' + s[0].toUpperCase() + s.slice(1))}</button>`).join('');
  $$('#scenes [data-scene]').forEach((b) => b.onclick = () => {
    begin(); applyScene(b.dataset.scene, project.floors, project.custom, (fi, x, y) => { const r = analyses[fi].byRid.get(analyses[fi].grid.at(x, y)); return r?.type || 'other'; });
    lightsChanged(); hint(`${b.textContent}${getLang() === 'sv' ? ' (smarta lampor)' : ' (smart bulbs)'}`);
    if (sun.hour > 9 && sun.hour < 15 && b.dataset.scene !== 'off') hint(getLang() === 'sv' ? 'Tips: sätt tiden till kväll för att se lamporna tydligt.' : 'Tip: set the time to evening to see the lamps clearly.');
  });
  const here = layersOf(project, floorIdx).flatMap((i) => project.floors[i].items), lamps = here.map((it) => ({ it, o: lampOutput(it, project.custom) })).filter((q) => q.o);
  $('#lampList').innerHTML = lamps.length ? lamps.map(({ it, o }) => { const sp = itemSpec(it, project.custom), r = A.byRid.get(A.grid.at(it.x, it.y)); return `<li data-lamp="${it.id}"><label class="switch"><input type="checkbox" ${it.light?.on !== false ? 'checked' : ''}></label><div><b>${esc(sp.name)}</b><small>${r ? esc(roomName(r)) + ' · ' : ''}${Math.round(o.lumen)} lm · ${o.kelvin} K${o.smart !== 'none' ? ' · smart' : ''}</small></div><button class="go" aria-label="edit">›</button></li>`; }).join('') : `<li class="muted">${getLang() === 'sv' ? 'Inga lampor på den här våningen. Lägg till under Katalog > Lampor.' : 'No lamps on this floor. Add some from Catalogue > Lamps.'}</li>`;
  $$('#lampList [data-lamp]').forEach((li) => {
    const it = here.find((i) => i.id === li.dataset.lamp);
    li.querySelector('input').onchange = (e) => { begin(); it.light = { ...(it.light || {}), on: e.target.checked }; lightsChanged(); };
    li.querySelector('.go').onclick = () => { sel = { kind: 'item', id: it.id }; plan.setSel(sel); closeSheets(); if (view === '3d' && !isWide()) setView('plan'); plan.reveal(it.x, it.y); renderProps(); viewer?.select(it.id); };
  });
  $('#luxTable').innerHTML = A.rooms.filter((r) => r.area >= 1.5).map((r) => { const lx = roomLuxOf(floorIdx, r), tg = LUX_TARGET[r.type]; const flag = lx == null ? '' : tg && lx < tg[0] ? ' low' : ''; return `<div class="kv${flag}"><span>${esc(roomName(r))}</span><b>${lx == null ? '–' : '~' + Math.round(lx) + ' lx'}${tg ? ` <small>/ ${tg[0]}–${tg[1]}</small>` : ''}</b></div>`; }).join('');
}

// ---- checks
let lastChecks = [];
function computeChecks() { lastChecks = runChecks(project, analyses, getLang(), roomName, floorLabel); const n = lastChecks.filter((c) => c.level === 'warn').length; const b = $('#checksBadge'); b.textContent = n; b.hidden = !n; }
function renderChecks() {
  const icon = { ok: '✓', warn: '!', info: 'i' };
  const order = { warn: 0, info: 1, ok: 2 };
  $('#checkList').innerHTML = [...lastChecks].sort((a, b) => order[a.level] - order[b.level]).map((c, i) => `<li class="${c.level}" data-i="${lastChecks.indexOf(c)}"><i>${icon[c.level]}</i><div><b>${esc(c.title)}</b><small>${esc(c.detail)}</small></div></li>`).join('');
  $$('#checkList [data-i]').forEach((li) => li.onclick = () => {
    const c = lastChecks[+li.dataset.i]; if (!c.where) return;
    if (!layersOf(project, floorIdx).includes(c.where.fi)) setFloor(isRaised(project.floors[c.where.fi]) ? baseOf(project, c.where.fi) : c.where.fi);
    closeSheets(); if (view === '3d') setView('plan');
    plan.view.cx = c.where.x; plan.view.cy = c.where.y + (isWide() ? 0 : 1.2); plan.view.z = Math.max(plan.view.z, 70);
    if (c.where.item) { sel = { kind: 'item', id: c.where.item }; plan.setSel(sel); renderProps(); } else plan.draw();
  });
  $('#checkSrc').innerHTML = SOURCES.map((s) => `<li><a href="${s.url}" target="_blank" rel="noopener">${esc(s.label)}</a></li>`).join('');
}

// ---- shopping list
function listRows() {
  const rows = new Map();
  const add = (c, qty, owner) => { if (!c || c.store === 'FIX' || (c.store === 'OWN' && c.price == null && !c.url && c.cat === 'decor')) return; const k = c.id; const r = rows.get(k) || { c, qty: 0 }; r.qty += qty; rows.set(k, r); void owner; };
  for (const fl of project.floors) for (const it of fl.items) {
    if (it.own) continue;
    const c = lookup(it.cat, project.custom); add(c, it.qty || 1);
    const sp = c && itemSpec(it, project.custom);
    if (sp?.light && sp.light.socket !== 'integrated' && it.light?.bulb) add(lookup(it.light.bulb, project.custom), sp.light.sockets || 1);
  }
  return [...rows.values()];
}
function renderList() {
  const rows = listRows(), byStore = new Map();
  for (const r of rows) { const s = r.c.store === 'OWN' ? r.c.shop || t('own') : STORES[r.c.store]?.name || r.c.store; (byStore.get(s) || byStore.set(s, []).get(s)).push(r); }
  let total = 0, html = '', unknown = 0;
  for (const [s, list] of byStore) {
    const sub = list.reduce((m, r) => m + (r.c.price || 0) * r.qty, 0); total += sub; unknown += list.filter((r) => r.c.price == null).length;
    html += `<h4><span>${esc(s)}</span><span>${kr(sub)}</span></h4><ul>` + list.map((r) => `<li><div><b>${r.qty > 1 ? r.qty + ' × ' : ''}${esc(r.c.name)}</b><small>${r.c.price == null ? t('notChecked') : kr(r.c.price) + (r.qty > 1 ? ' / st' : '')}</small></div><div class="pr">${r.c.price == null ? '–' : kr(r.c.price * r.qty)}${r.c.url ? `<a href="${esc(r.c.url)}" target="_blank" rel="noopener">↗</a>` : ''}</div></li>`).join('') + '</ul>';
  }
  const own = project.floors.flatMap((f) => f.items).filter((it) => it.own);
  if (own.length) html += `<h4><span>${two('You already have', 'Har du redan')}</span><span>–</span></h4><ul>${own.map((it) => `<li><div><b>${esc(itemSpec(it, project.custom).name)}</b></div></li>`).join('')}</ul>`;
  $('#listBody').innerHTML = html || `<p class="muted">${getLang() === 'sv' ? 'Listan är tom. Lägg till möbler från katalogen.' : 'The list is empty. Add furniture from the catalogue.'}</p>`;
  $('#listTotal').textContent = kr(total) + (unknown ? ` + ${unknown} ${getLang() === 'sv' ? 'utan pris' : 'without price'}` : '');
  $('#dockTotal').textContent = kr(total);
  $('#listNote').textContent = `${t('checked')} ${CHECKED}. ${getLang() === 'sv' ? 'Inbyggd kök- och badutrustning räknas inte.' : 'Built-in kitchen and bathroom fittings are not counted.'}`;
}
function exportCsv() {
  const rows = listRows(), lines = [['Shop', 'Item', 'Qty', 'Price SEK', 'Total SEK', 'Link'].join(';')];
  for (const r of rows) lines.push([r.c.store === 'OWN' ? r.c.shop || 'Own' : STORES[r.c.store]?.name, `"${r.c.name.replace(/"/g, '""')}"`, r.qty, r.c.price ?? '', r.c.price != null ? r.c.price * r.qty : '', r.c.url || ''].join(';'));
  download(`${slug(project.name)}-shopping-list.csv`, '﻿' + lines.join('\n'), 'text/csv');
}
const slug = (s) => String(s || 'hemplan').toLowerCase().replace(/[^a-z0-9åäö]+/g, '-').replace(/^-|-$/g, '') || 'hemplan';
function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); }

// ---- project
function renderProject() {
  $('#projNameIn').value = project.name;
  const fl = curFloor();
  $('#floorList').innerHTML = project.floors.map((f, i) => `<li><input type="text" value="${esc(f.name)}" placeholder="${esc(floorLabel(i))}" data-fname="${i}" aria-label="${t('floorName')}">${f.loft ? `<label class="f sm"><span>${t('loftLevel')} m</span><input type="number" step="0.05" min="0.2" max="5" value="${f.loft.z}" data-fz="${i}"></label>` : `<label class="f sm"><span>${t('ceiling')} m</span><input type="number" step="0.05" min="2" max="6" value="${f.height}" data-fh="${i}"></label>`}${f.loft || project.floors.filter((q) => !q.loft).length > 1 ? `<button class="danger sm" data-fdel="${i}">×</button>` : ''}</li>`).join('');
  $$('[data-fname]').forEach((el) => el.onchange = () => { begin(); project.floors[+el.dataset.fname].name = el.value; changed(); renderFloorSel(); });
  $$('[data-fh]').forEach((el) => el.onchange = () => { begin(); project.floors[+el.dataset.fh].height = Math.max(2, Math.min(6, toNum(el.value) || 2.5)); changed(); });
  $$('[data-fz]').forEach((el) => el.onchange = () => { begin(); const i = +el.dataset.fz; setLevel(project.floors[i], project.floors[baseOf(project, i)], toNum(el.value) || 2.1); changed(); });
  $$('[data-fdel]').forEach((el) => el.onclick = async () => {
    const i = +el.dataset.fdel; if (!(await ask({ title: two(`Delete ${floorLabel(i)}?`, `Ta bort ${floorLabel(i)}?`), buttons: [['ok', t('del'), true]] }))) return;
    begin(); project.floors.splice(i, project.floors[i].loft ? 1 : 1 + loftsOf(project, i).length); floorIdx = 0; changed(); renderFloorSel(); renderProject(); setFloor(0);
  });
  $('#addFloorBtn').textContent = '+ ' + t('addFloor');
  $('#imgCtl').hidden = !fl.image;
  if (fl.image) { $('#imgOp').value = Math.round((fl.image.opacity ?? 0.5) * 100); $('#imgShow').checked = fl.image.show !== false; }
}
function renderFloorSel() { $('#floorSel').innerHTML = project.floors.map((f, i) => `<option value="${i}">${esc(floorLabel(i))}</option>`).join('') + `<option value="add">+ ${t('addFloor')}</option>`; $('#floorSel').value = String(floorIdx); }

// ------------------------------------------------------------------ i18n
function applyI18n() {
  document.documentElement.lang = getLang();
  $$('[data-i18n]').forEach((el) => { el.textContent = t(el.dataset.i18n); });
  $$('[data-i18n-ph]').forEach((el) => { el.placeholder = t(el.dataset.i18nPh); });
  $('#langBtn').textContent = getLang() === 'sv' ? 'EN' : 'SV';
}
function refreshPanels() {
  computeChecks(); renderList();
  if ($('#sh-cat').classList.contains('show')) renderCatalog();
  if ($('#sh-sun').classList.contains('show')) { renderSun(); renderLight(); }
  if ($('#sh-checks').classList.contains('show')) renderChecks();
  if ($('#sh-proj').classList.contains('show')) renderProject();
  $('#projName').textContent = project.name;
  $('#startCard').hidden = !!(curFloor().walls.length || curFloor().image || curFloor().loft);
}
function refreshAll() { applyI18n(); renderTemplates(); renderTools(); renderFloorSel(); refreshPanels(); renderProps(); plan.draw(); }

// ------------------------------------------------------------------ wiring
function wire() {
  $$('[data-view]').forEach((b) => b.onclick = () => setView(b.dataset.view));
  $$('[data-mode]').forEach((b) => b.onclick = () => { if (!viewer) return; viewer.setMode(b.dataset.mode); $$('[data-mode]').forEach((q) => q.classList.toggle('on', q === b)); document.body.classList.toggle('walking', b.dataset.mode === 'walk'); hint(b.dataset.mode === 'walk' ? (matchMedia('(pointer: coarse)').matches ? (getLang() === 'sv' ? 'Vänster tumme: gå · höger: titta' : 'Left thumb: move · right thumb: look') : (getLang() === 'sv' ? 'WASD/pilar för att gå · dra för att titta' : 'WASD / arrows to move · drag to look')) : (getLang() === 'sv' ? 'Dra för att snurra · nyp för att zooma' : 'Drag to orbit · pinch or scroll to zoom')); });
  $('#showAbove').onchange = (e) => { viewer?.setShowAbove(e.target.checked); if (viewer && !viewer.state.userOrbit) viewer.fit(); };
  $$('#dock [data-open]').forEach((b) => b.onclick = () => openSheet(b.dataset.open));
  $$('.sheet .close').forEach((b) => b.onclick = closeSheets);
  $('#undo').onclick = undo; $('#redo').onclick = redo;
  $('#langBtn').onclick = () => { setLang(getLang() === 'sv' ? 'en' : 'sv'); refreshAll(); $$('.sheet.show').forEach((s) => { s.classList.remove('show'); openSheet(s.id); }); };
  $('#addFloorBtn').onclick = () => { $('#floorSel').value = 'add'; $('#floorSel').onchange({ target: $('#floorSel') }); closeSheets(); };
  $('#floorSel').onchange = (e) => {
    if (e.target.value === 'add') { begin(); const prev = project.floors[baseOf(project, floorIdx)]; const f = newFloor('', prev.height); project.floors.push(f); changed(); renderFloorSel(); setFloor(project.floors.length - 1); hint(getLang() === 'sv' ? 'Ny våning. Planen under visas streckad så att du kan rita ovanpå.' : 'New floor. The floor below is shown dashed so you can draw on top of it.'); return; }
    setFloor(+e.target.value);
  };
  $('#fileImg').onchange = (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) uploadImage(f).catch((er) => hint(er.message)); };
  $('#fileJson').onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const p = JSON.parse(await f.text()); if (!p.floors) throw new Error('not a Hemplan file'); begin(); setProject(p); closeSheets(); } catch (er) { hint(er.message); } };
  $('#draftDone').onclick = () => plan.finishDraft();
  $('#draftCancel').onclick = () => setTool('select');
  $('#wallTIn').onchange = (e) => { ui.wallT = Math.max(0.04, Math.min(0.8, (+e.target.value || 12) / 100)); };
  // catalogue
  $('#catSearch').oninput = (e) => { ui.catQ = e.target.value; renderCatalog(); };
  $('#ownBtn').onclick = () => { $('#ownForm').hidden = !$('#ownForm').hidden; };
  $('#ownForm').onsubmit = addOwnItem;
  $('#ownForm select[name=cat]').innerHTML = CATS.map((k) => `<option value="${k}">${t('cats.' + k)}</option>`).join('');
  // sun
  $('#locGo').onclick = findLocation;
  $('#locInput').onkeydown = (e) => { if (e.key === 'Enter') findLocation(); };
  $('#locInput').addEventListener('paste', () => setTimeout(() => { if (parseLocation($('#locInput').value)) findLocation(); }, 0));
  $('#locMe').onclick = () => { if (!navigator.geolocation) return; navigator.geolocation.getCurrentPosition((pos) => setPlace(getLang() === 'sv' ? 'Min plats' : 'My location', +pos.coords.latitude.toFixed(5), +pos.coords.longitude.toFixed(5)), () => hint(getLang() === 'sv' ? 'Platsen kunde inte läsas.' : 'Could not get your location.')); };
  $('#sunDate').onchange = (e) => { sun.date = e.target.value || sun.date; renderSun(); pushSun(); plan.draw(); };
  $('#sunTime').oninput = (e) => { sun.hour = +e.target.value; $('#sunTimeV').textContent = fmtH(sun.hour); pushSun(); plan.draw(); clearTimeout(sun.tm); sun.tm = setTimeout(renderSun, 120); };
  $$('[data-day]').forEach((b) => b.onclick = () => { const y = new Date().getFullYear(); sun.date = b.dataset.day === 'today' ? new Date().toISOString().slice(0, 10) : `${y}-${b.dataset.day}`; renderSun(); pushSun(); plan.draw(); });
  $('#sunPlay').onclick = () => { sun.playing = !sun.playing; $('#sunPlay').textContent = sun.playing ? '❚❚' : '▶'; if (sun.playing) playSun(); };
  $('#north').oninput = (e) => { project.site.north = +e.target.value; $('#northV').textContent = `${e.target.value}°`; pushSun(); plan.draw(); renderSunHours(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 600); };
  // list & project
  $('#csvBtn').onclick = exportCsv;
  $('#projNameIn').onchange = (e) => { begin(); project.name = e.target.value || 'My home'; changed(); };
  $('#newBtn').onclick = async () => { if (!(await ask({ title: two('Start a new empty plan?', 'Börja en ny tom plan?'), text: two('It replaces the one you have open. Save that first if you want to keep it.', 'Den ersätter den du har öppen. Spara den först om du vill ha kvar den.'), buttons: [['ok', two('Start new', 'Börja ny'), true]] }))) return; photo = null; begin(); setProject(newProject()); closeSheets(); };
  $('#saveBtn').onclick = () => download(`${slug(project.name)}.hemplan.json`, JSON.stringify(project), 'application/json');
  $('#openBtn').onclick = () => $('#fileJson').click();
  $('#imgOp').oninput = (e) => { curFloor().image.opacity = +e.target.value / 100; plan.draw(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 600); };
  $('#imgShow').onchange = (e) => { curFloor().image.show = e.target.checked; plan.draw(); save(); };
  $('#imgDel').onclick = () => { begin(); curFloor().image = null; changed(); renderTools(); renderProject(); };
  for (const box of [$('#startTpl'), $('#projTpl')]) box.onclick = (e) => { const b = e.target.closest('[data-tpl]'); if (b) openTemplate(b.dataset.tpl); };
  $('#startUpload').onclick = () => $('#fileImg').click();
  $('#startDraw').onclick = () => { $('#startCard').hidden = true; setTool('tWall'); };
  addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape') { if (plan.tool !== 'select') setTool('select'); else { sel = null; plan.setSel(null); renderProps(); } closeSheets(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel && view !== '3d') { $('#pDel')?.click(); }
    if (sel?.kind === 'item' && view !== '3d') {
      const it = findItem(project, floorIdx, sel.id)?.it; if (!it) return;
      const st = e.shiftKey ? 0.1 : 0.01, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (mv) { e.preventDefault(); begin(); it.x = +(it.x + mv[0]).toFixed(3); it.y = +(it.y + mv[1]).toFixed(3); settle(it.id); changed(); }
      if (e.key === 'r' || e.key === 'R') { begin(); it.rot = (it.rot + (e.shiftKey ? -90 : 90) + 360) % 360; changed(); }
    }
  });
  addEventListener('resize', () => { if (view === 'split' && !isWide()) setView('plan'); });
}
// ------------------------------------------------------------------ templates
function thumb(p) {
  const f = p.floors[0], xs = f.walls.flatMap((w) => [w.a[0], w.b[0]]), ys = f.walls.flatMap((w) => [w.a[1], w.b[1]]), x0 = Math.min(...xs) - 0.4, y0 = Math.min(...ys) - 0.4, W = Math.max(...xs) - x0 + 0.4, H = Math.max(...ys) - y0 + 0.4;
  const flip = H > W * 1.5, P = (q) => (flip ? `${(q[1] - y0).toFixed(2)},${(W - (q[0] - x0)).toFixed(2)}` : `${(q[0] - x0).toFixed(2)},${(q[1] - y0).toFixed(2)}`);
  const seg = (w, u0, u1, c, t) => { const [dx, dy] = wallDir(w), a = [w.a[0] + dx * u0, w.a[1] + dy * u0], b = [w.a[0] + dx * u1, w.a[1] + dy * u1]; return `<polyline points="${P(a)} ${P(b)}" stroke="${c}" stroke-width="${t}"/>`; };
  let out = ''; for (const w of f.walls) { out += seg(w, -w.t / 2, wallLen(w) + w.t / 2, '#2b2e31', Math.max(0.14, Math.min(0.3, w.t))); for (const o of w.openings || []) out += seg(w, o.pos - o.w / 2, o.pos + o.w / 2, o.type === 'window' ? '#7fb2d0' : '#f6f5f1', Math.max(0.2, Math.min(0.34, w.t + 0.04))); }
  for (const l of loftsOf(p, 0)) out += `<polygon points="${p.floors[l].loft.pts.map(P).join(' ')}" fill="#e9d9c0" fill-opacity=".7" stroke="#7a5c3a" stroke-width=".06" stroke-dasharray=".25 .18"/>`;
  return `<svg viewBox="0 0 ${(flip ? H : W).toFixed(2)} ${(flip ? W : H).toFixed(2)}" fill="none" aria-hidden="true">${out}</svg>`;
}
function renderTemplates() {
  const h = TEMPLATES.map((q) => `<button data-tpl="${q.id}">${thumb(q.make())}<span><b>${esc(q.title[getLang()])}</b><small>${esc(q.sub[getLang()])}</small></span></button>`).join('');
  $('#startTpl').innerHTML = h; $('#projTpl').innerHTML = h;
}
function fromTemplate(q) { const p = q.make(); p.name = q.title[getLang()]; p.tpl = q.id; p.tplv = q.v || 1; p.stamp = p.updated; return p; }
const untouched = (p) => !!p.tpl && p.stamp === p.updated;
async function openTemplate(id, keepView, news) {
  const q = templateById(id); if (!q) return;
  const mine = project && (project.floors.some((f) => f.walls.length || f.image)) && !untouched(project);
  if (mine) {
    const how = await ask({ title: news ? two('This plan has been corrected', 'Den här planen har rättats') : two(`Open “${q.title.en}”?`, `Öppna ”${q.title.sv}”?`), text: (news ? q.news[getLang()] + ' ' : '') + two('It replaces the plan you have open in this browser.', 'Den ersätter planen du har öppen i den här webbläsaren.'), buttons: [['open', two('Open it', 'Öppna'), true], ['save', two('Save mine to a file first', 'Spara min till en fil först')]] });
    if (!how) { if (news) { project.tplv = q.v; save(); } return; } if (how === 'save') $('#saveBtn').click();
  }
  photo = null; if (project) begin(); const p = fromTemplate(q); setProject(p, keepView); closeSheets(); closeSize();
}

function playSun() {
  if (!sun.playing) return;
  sun.hour = (sun.hour + 0.05) % 24; $('#sunTime').value = sun.hour; $('#sunTimeV').textContent = fmtH(sun.hour);
  pushSun(); plan.draw();
  if (Math.round(sun.hour * 20) % 10 === 0) renderSun();
  setTimeout(() => requestAnimationFrame(playSun), 50);
}

// ------------------------------------------------------------------ start
async function start() {
  wire();
  ensureViewerSync();
  let saved = null;
  try { saved = await kvGet('project'); } catch (e) { /* ignore */ }
  const want = new URLSearchParams(location.search).get('plan'), known = templateById(want);
  // a copy of a template that was never edited follows corrections to it; an edited copy is only replaced after asking
  const own = saved?.floors && templateById(saved.tpl), old = own && (saved.tplv || 1) < (own.v || 1);
  if (old && untouched(saved)) { project = { ...fromTemplate(own), site: saved.site }; save(); } else if (saved && saved.floors) project = saved; else { const q = known || TEMPLATES[TEMPLATES.length - 1]; project = fromTemplate(q); }
  if (!saved) { const m = new Date().getMonth(); if (m >= 9 || m <= 1) sun.hour = 14; }
  analyzeAll(); refreshAll();
  setView(isWide() && !noGL ? 'split' : 'plan');
  requestAnimationFrame(() => { plan.resize(); plan.fit(); });
  if (!saved && !known) hint(t('welcome'), 7000);
  if (want) history.replaceState(null, '', location.pathname);
  const raw = saved && project.floors.find((f) => f.image && !f.image.clean && !f.walls.length);
  if (saved && known) openTemplate(known.id);
  else if (old && !untouched(project) && own.news) openTemplate(own.id, false, true);
  else if (raw && (await ask({ title: two('Read your plan picture?', 'Läsa din ritning?'), text: two('The picture you uploaded earlier has no walls yet. The app can now read photos of a screen or paper.', 'Bilden du laddade upp tidigare har inga väggar ännu. Appen kan nu läsa foton av en skärm eller ett papper.'), buttons: [['ok', two('Read it', 'Läs den'), true]] }))) { const go = async () => { const im = imageOf(raw); if (!im) return setTimeout(go, 150); begin(); photo = { px: pixels(im), floor: raw.id }; await readPicture(); }; go(); }
  window.__hemplan = { get project() { return project; }, analyses: () => analyses, plan, get viewer() { return viewer; }, setView, setFloor, detect, sun, addItem, uploadImage, useArea, openTemplate, addLoft, openSheet, setTool, calibrate, undo };
}
start();
