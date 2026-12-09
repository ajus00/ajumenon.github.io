// Hemplan: UI glue between the plan editor, the 3D view, the catalogue and the panels.
import { t, setLang, getLang } from './i18n.js';
import { CATALOG, STORES, CATS, CHECKED, byId, defaultBulb } from './catalog.js';
import { analyzeFloor, itemCorners, wallLen, wallDir, dist, uid, polyArea } from './geom.js';
import { demoProject, newProject, newFloor, mkItem, mkWall, History, kvGet, kvSet, floorElev, OPENING_DEFAULTS } from './model.js';
import { createPlan } from './plan2d.js';
import { detectWalls } from './detect.js';
import { itemSpec, lampOutput, applyScene, roomLux, LUX_TARGET, lookup } from './lighting.js';
import { CITIES, sunPosition, localToUTC, dayInfo, fmtH } from './sun.js';
import { parseLocation, geocode, isShortLink, inSweden } from './location.js';
import { runChecks, SOURCES } from './checks.js';
import { createViewer } from './scene3d.js';

const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const kr = (n) => (n == null ? '–' : Math.round(n).toLocaleString('sv-SE') + ' kr');
const isWide = () => innerWidth >= 1000;

let project = null, floorIdx = 0, analyses = [], sel = null, view = 'plan', viewer = null, dirty3d = true, noGL = false;
const hist = new History(), images = new Map();
const sun = { date: new Date().toISOString().slice(0, 10), hour: 12, playing: false };
const ui = { catStore: 'all', catCat: 'all', catQ: '', wallT: 0.12 };

// ------------------------------------------------------------------ helpers used by modules
const floorLabel = (i) => project.floors[i].name || `${t('floor')} ${i + 1}`;
const roomName = (r) => r.name || t('roomTypes.' + (r.type in { living: 1, bedroom: 1, kitchen: 1, bath: 1, hall: 1, closet: 1, storage: 1 } ? r.type : 'other'));
function obstacles(f) {
  const out = [];
  for (const it of f.items) {
    const sp = itemSpec(it, project.custom);
    if (sp.listOnly || sp.mount === 'ceiling' || sp.mount === 'wall' || ['rug', 'curtain', 'officeChair'].includes(sp.model) || (it.elev || 0) > 0.6 || sp.w * sp.d < 0.02) continue;
    out.push(itemCorners(it.x, it.y, sp.w, sp.d, it.rot));
  }
  return out;
}
function analyzeAll() { analyses = project.floors.map((f) => analyzeFloor(f, obstacles(f))); }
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
function currentSun() { const p = project.site; return sunPosition(localToUTC(sun.date, sun.hour), p.lat, p.lon); }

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
function undo() { const s = hist.undo(project); if (s) { project = s; sel = null; analyzeAll(); dirty3d = true; refreshAll(); schedule3d(0); save(); } }
function redo() { const s = hist.redo(project); if (s) { project = s; sel = null; analyzeAll(); dirty3d = true; refreshAll(); schedule3d(0); save(); } }

// ------------------------------------------------------------------ plan editor
const plan = createPlan($('#plan'), {
  project: () => project, floorIdx: () => floorIdx, analysis: (i) => analyses[i], image: imageOf, t,
  begin, changed, hint, wallT: () => ui.wallT,
  select: (s) => { sel = s; renderProps(); if (viewer) viewer.select(s?.kind === 'item' ? s.id : null); updateDraftBar(); },
  calibrate, sunAz: () => { const s = currentSun(); return { az: s.az, el: s.el }; },
  planInsets: () => ({ top: isWide() ? 70 : 64, bottom: isWide() ? 20 : 150 }),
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
      onPick: (id, fi) => { if (id) { if (fi !== floorIdx) setFloor(fi); sel = { kind: 'item', id }; plan.setSel(sel); renderProps(); } else { sel = null; plan.setSel(null); renderProps(); } },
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
  if (sel.kind === 'item') return fl.items.find((i) => i.id === sel.id);
  if (sel.kind === 'wall') return fl.walls.find((w) => w.id === sel.id);
  if (sel.kind === 'opening') { const w = fl.walls.find((q) => q.id === sel.wallId); return w && { w, o: w.openings.find((o) => o.id === sel.id) }; }
  if (sel.kind === 'balcony') return fl.balconies.find((b) => b.id === sel.id);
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
    title = sp.name; sub = `${store}${sp.price != null && sp.store !== 'FIX' ? ' · ' + kr(sp.price) : ''}${sp.url ? ` · <a href="${esc(sp.url)}" target="_blank" rel="noopener">${getLang() === 'sv' ? 'Öppna' : 'Open'} ↗</a>` : ''}`;
    if (sp.note) sub += `<br><small>${esc(sp.note)}</small>`;
    if (!sp.listOnly) {
      h += `<div class="row btns rot"><button data-rot="-90" aria-label="-90">⟲ 90°</button><button data-rot="-15" aria-label="-15">⟲ 15°</button><button data-rot="15" aria-label="15">15° ⟳</button><button data-rot="90" aria-label="90">90° ⟳</button><input type="number" inputmode="decimal" id="pRot" value="${Math.round(it.rot)}" aria-label="${t('rotate')}"><span class="u">°</span></div>`;
      h += `<details class="more" ${isWide() || ui.moreOpen ? 'open' : ''}><summary>${getLang() === 'sv' ? 'Mått och höjd' : 'Size and height'} · ${Math.round(sp.w * 100)}×${Math.round(sp.d * 100)}×${Math.round(sp.h * 100)} cm</summary><div class="grid4">${field(t('width'), num('pW', Math.round(sp.w * 100), 1, 5))}${field(getLang() === 'sv' ? 'Djup' : 'Depth', num('pD', Math.round(sp.d * 100), 1, 1))}${field(t('height'), num('pH', Math.round(sp.h * 100), 1, 1))}${sp.mount !== 'ceiling' ? field(getLang() === 'sv' ? 'Över golv' : 'Above floor', num('pElev', Math.round((sp.mount === 'wall' ? sp.elev : it.elev || 0) * 100), 1, 0)) : ''}</div><small class="muted">cm</small></details>`;
    } else h += `<div class="row">${field(getLang() === 'sv' ? 'Antal' : 'Quantity', num('pQty', it.qty || 1, 1, 1))}</div>`;
    const lo = lampOutput(it, project.custom);
    if (lo) h += lampControls(it, sp, lo);
    h += `<div class="row btns"><button id="pDup">${t('dup')}</button><button id="p3d">${t('view3d')}</button><button class="danger" id="pDel">${t('del')}</button></div>`;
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
  } else if (sel.kind === 'room') {
    const r = obj; title = roomName(r); sub = `${r.area.toFixed(1)} m²`;
    const lab = r.label;
    h += `<div class="row">${field(t('name'), `<input id="pName" value="${esc(lab?.name || '')}" placeholder="${esc(t('roomTypes.' + (r.type || 'other')))}">`)}${field(t('type'), `<select id="pRType">${Object.keys(t('roomTypes')).map((k) => `<option value="${k}" ${k === r.type ? 'selected' : ''}>${t('roomTypes.' + k)}</option>`).join('')}</select>`)}</div>`;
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
    if (sel.kind === 'item') fl.items = fl.items.filter((i) => i.id !== sel.id);
    if (sel.kind === 'wall') fl.walls = fl.walls.filter((w) => w.id !== sel.id);
    if (sel.kind === 'opening') obj.w.openings = obj.w.openings.filter((o) => o.id !== sel.id);
    if (sel.kind === 'balcony') fl.balconies = fl.balconies.filter((b) => b.id !== sel.id);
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
    on('pDup', 'click', () => { begin(); const c = JSON.parse(JSON.stringify(it)); c.id = uid(); c.x += 0.3; c.y += 0.3; curFloor().items.push(c); sel = { kind: 'item', id: c.id }; plan.setSel(sel); changed(); });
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
  if (sel.kind === 'balcony') on('pRail', 'change', (e) => commit(() => { obj.railing = Math.max(0.5, (+e.target.value || 110) / 100); }));
  if (sel.kind === 'room') {
    const r = obj;
    const ensure = () => { let lab = r.label; if (!lab) { lab = { id: uid(), x: sel.p[0], y: sel.p[1], name: '', type: r.type === 'shaft' ? 'other' : r.type }; curFloor().rooms.push(lab); } return lab; };
    on('pName', 'change', (e) => commit(() => { ensure().name = e.target.value.trim(); }));
    on('pRType', 'change', (e) => commit(() => { ensure().type = e.target.value; }));
  }
}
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
  curFloor().items.push(it);
  sel = { kind: 'item', id: it.id };
  closeSheets();
  if (view === '3d' && !isWide()) setView('plan');
  plan.setSel(sel); changed(); plan.reveal(it.x, it.y);
  hint(c.listOnly ? (getLang() === 'sv' ? 'Tillagd i inköpslistan.' : 'Added to the shopping list.') : t('tapToPlace'));
}

// ------------------------------------------------------------------ plan picture: upload, scale, detect
async function uploadImage(file) {
  const src = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('not an image')); i.src = src; });
  const max = 2600, k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  const data = c.toDataURL('image/jpeg', 0.88);
  begin();
  const fl = curFloor(); const s = 12 / Math.max(c.width, c.height);   // first guess: the picture is ~12 m across
  fl.image = { src: data, x: 0, y: 0, s, opacity: 0.6, show: true, calibrated: false };
  changed(); setTimeout(() => { plan.fit(); }, 60);
  setTool('tCalibrate'); hint(t('calibHint'), 9000);
  closeSheets(); if (view === '3d') setView('plan');
}
function calibrate(a, b) {
  const fl = curFloor(); if (!fl.image) { hint(t('needScale')); return; }
  const d = dist(a, b); if (d < 1e-3) return;
  const ans = prompt(t('calibAsk'), '1.00'); if (!ans) return;
  const L = parseFloat(ans.replace(',', '.')); if (!(L > 0)) return;
  begin();
  const k = L / d, im = fl.image;
  im.x = a[0] - (a[0] - im.x) * k; im.y = a[1] - (a[1] - im.y) * k; im.s *= k; im.calibrated = true;
  // existing walls drawn on the old scale follow the picture
  for (const w of fl.walls) for (const en of ['a', 'b']) w[en] = [a[0] + (w[en][0] - a[0]) * k, a[1] + (w[en][1] - a[1]) * k];
  changed(); plan.fit(); setTool('select');
  hint(getLang() === 'sv' ? 'Skalan är satt. Tryck på "Hitta väggar".' : 'Scale set. Now tap "Detect walls".', 6000);
  renderProject();
}
function detect() {
  const fl = curFloor(), img = imageOf(fl);
  if (!img) { hint(t('emptyHint')); return; }
  if (!fl.image.calibrated) { hint(t('needScale'), 7000); setTool('tCalibrate'); return; }
  const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, c.width, c.height);
  const [[vx0, vy0], [vx1, vy1]] = plan.viewRect(), im = fl.image;
  const roi = [(vx0 - im.x) / im.s, (vy0 - im.y) / im.s, (vx1 - im.x) / im.s, (vy1 - im.y) / im.s];
  const res = detectWalls(data, { scale: im.s, roi });
  if (!res.walls.length) { hint(t('noWalls'), 6000); return; }
  if (fl.walls.length && !confirm(t('confirmReplace'))) return;
  begin();
  fl.walls = res.walls.map((w) => mkWall([+(im.x + w.a[0] * im.s).toFixed(3), +(im.y + w.a[1] * im.s).toFixed(3)], [+(im.x + w.b[0] * im.s).toFixed(3), +(im.y + w.b[1] * im.s).toFixed(3)], +w.t.toFixed(3), false, w.openings.map((o) => ({ type: o.type, pos: +o.pos.toFixed(3), w: +o.w.toFixed(3) }))));
  analyzeAll();
  // first outside door becomes the front door, others balcony doors
  const front = analyses[floorIdx].openingsInfo.find((inf) => inf.o.type === 'door' && inf.rooms.some((r) => r === 0));
  if (front) Object.assign(front.o, { type: 'entrance', h: OPENING_DEFAULTS.entrance.h });
  fl.image.opacity = 0.35;
  changed();
  hint(t('detected', res.walls.length) + ' ' + t('roomsAuto'), 8000);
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
  ['tRoom', '<path d="M4 4h16v16H4z"/><path d="M8 12h8"/>'],
  ['tMeasure', '<path d="M3 16l13-13 5 5L8 21z"/><path d="M7 12l2 2M10 9l2 2M13 6l2 2"/>'],
];
function renderTools() {
  $('#tools').innerHTML = TOOLS.map(([k, svg]) => `<button data-tool="${k}" class="${plan.tool === k ? 'on' : ''}" title="${t(k === 'select' ? 'tSelect' : k)}"><svg viewBox="0 0 24 24">${svg}</svg><span>${t(k === 'select' ? 'tSelect' : k)}</span></button>`).join('')
    + `<span class="sep"></span><button data-act="upload"><svg viewBox="0 0 24 24"><path d="M12 16V4M6 10l6-6 6 6M4 20h16"/></svg><span>${getLang() === 'sv' ? 'Ritning' : 'Plan image'}</span></button>`
    + (curFloor()?.image ? `<button data-tool="tCalibrate" class="${plan.tool === 'tCalibrate' ? 'on' : ''}"><svg viewBox="0 0 24 24"><path d="M3 12h18M3 8v8M21 8v8M9 10v4M15 10v4"/></svg><span>${t('tCalibrate')}</span></button><button data-act="detect"><svg viewBox="0 0 24 24"><path d="M4 4h6M4 4v6M20 4h-6M20 4v6M4 20h6M4 20v-6M20 20h-6M20 20v-6M8 12h8"/></svg><span>${t('detect')}</span></button>` : '')
    + `<button data-act="fit"><svg viewBox="0 0 24 24"><path d="M9 3H3v6M15 3h6v6M9 21H3v-6M15 21h6v-6"/></svg><span>${getLang() === 'sv' ? 'Anpassa' : 'Fit'}</span></button>`;
  $$('#tools [data-tool]').forEach((b) => b.onclick = () => setTool(b.dataset.tool));
  $$('#tools [data-act]').forEach((b) => b.onclick = () => { const a = b.dataset.act; if (a === 'upload') $('#fileImg').click(); if (a === 'detect') detect(); if (a === 'fit') plan.fit(); });
}
const TOOL_HINT = {
  tWall: { en: 'Tap to place wall corners. Tap the last point again or Done to stop. Snaps to corners, walls and 45°.', sv: 'Tryck för att sätta väggens hörn. Tryck på sista punkten igen eller Klar för att sluta. Fäster mot hörn, väggar och 45°.' },
  tDoor: { en: 'Tap a wall to put a door there.', sv: 'Tryck på en vägg för att sätta in en dörr.' },
  tWindow: { en: 'Tap a wall to put a window there.', sv: 'Tryck på en vägg för att sätta in ett fönster.' },
  tPassage: { en: 'Tap a wall to make an open passage.', sv: 'Tryck på en vägg för att göra en öppning.' },
  tBalconyDoor: { en: 'Tap an outside wall to add a balcony door.', sv: 'Tryck på en yttervägg för att lägga till en balkongdörr.' },
  tBalcony: { en: 'Tap the balcony corners, then tap the first corner or Done.', sv: 'Tryck på balkongens hörn och sedan på första hörnet eller Klar.' },
  tRoom: { en: 'Tap a room to name it and set its type.', sv: 'Tryck på ett rum för att namnge det och välja typ.' },
  tMeasure: { en: 'Tap two points to measure.', sv: 'Tryck på två punkter för att mäta.' },
};
function setTool(k) {
  plan.setTool(k); renderTools(); updateDraftBar();
  if (k === 'tCalibrate') hint(t('calibHint'), 8000);
  else if (TOOL_HINT[k]) hint(TOOL_HINT[k][getLang()] || TOOL_HINT[k].en, 6000);
  if (k === 'tWall') { $('#wallT').hidden = false; } else $('#wallT').hidden = true;
}
function updateDraftBar() {
  const show = view !== '3d' && ['tWall', 'tBalcony'].includes(plan.tool);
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
  const fl = project.floors[fi], A = analyses[fi]; let lm = 0, any = false;
  for (const it of fl.items) { const o = lampOutput(it, project.custom); if (!o) continue; if (A.grid.at(it.x, it.y) === r.rid) { lm += o.lumen; any = true; } }
  return any ? roomLux(lm, r.area) : null;
}
function renderLight() {
  const fl = curFloor(), A = analyses[floorIdx];
  $('#scenes').innerHTML = ['morning', 'day', 'evening', 'cosy', 'movie', 'night', 'off'].map((s) => `<button class="chip" data-scene="${s}">${t(s === 'off' ? 'allOff' : 'scene' + s[0].toUpperCase() + s.slice(1))}</button>`).join('');
  $$('#scenes [data-scene]').forEach((b) => b.onclick = () => {
    begin(); applyScene(b.dataset.scene, project.floors, project.custom, (fi, x, y) => { const r = analyses[fi].byRid.get(analyses[fi].grid.at(x, y)); return r?.type || 'other'; });
    lightsChanged(); hint(`${b.textContent}${getLang() === 'sv' ? ' (smarta lampor)' : ' (smart bulbs)'}`);
    if (sun.hour > 9 && sun.hour < 15 && b.dataset.scene !== 'off') hint(getLang() === 'sv' ? 'Tips: sätt tiden till kväll för att se lamporna tydligt.' : 'Tip: set the time to evening to see the lamps clearly.');
  });
  const lamps = fl.items.map((it) => ({ it, o: lampOutput(it, project.custom) })).filter((q) => q.o);
  $('#lampList').innerHTML = lamps.length ? lamps.map(({ it, o }) => { const sp = itemSpec(it, project.custom), r = A.byRid.get(A.grid.at(it.x, it.y)); return `<li data-lamp="${it.id}"><label class="switch"><input type="checkbox" ${it.light?.on !== false ? 'checked' : ''}></label><div><b>${esc(sp.name)}</b><small>${r ? esc(roomName(r)) + ' · ' : ''}${Math.round(o.lumen)} lm · ${o.kelvin} K${o.smart !== 'none' ? ' · smart' : ''}</small></div><button class="go" aria-label="edit">›</button></li>`; }).join('') : `<li class="muted">${getLang() === 'sv' ? 'Inga lampor på den här våningen. Lägg till under Katalog > Lampor.' : 'No lamps on this floor. Add some from Catalogue > Lamps.'}</li>`;
  $$('#lampList [data-lamp]').forEach((li) => {
    const it = fl.items.find((i) => i.id === li.dataset.lamp);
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
    if (c.where.fi !== floorIdx) setFloor(c.where.fi);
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
  $('#floorList').innerHTML = project.floors.map((f, i) => `<li><input type="text" value="${esc(f.name)}" placeholder="${esc(floorLabel(i))}" data-fname="${i}" aria-label="${t('floorName')}"><label class="f sm"><span>${t('ceiling')}</span><input type="number" step="0.05" min="2" max="5" value="${f.height}" data-fh="${i}"></label>${project.floors.length > 1 ? `<button class="danger sm" data-fdel="${i}">×</button>` : ''}</li>`).join('');
  $$('[data-fname]').forEach((el) => el.onchange = () => { begin(); project.floors[+el.dataset.fname].name = el.value; changed(); renderFloorSel(); });
  $$('[data-fh]').forEach((el) => el.onchange = () => { begin(); project.floors[+el.dataset.fh].height = Math.max(2, Math.min(5, +el.value || 2.5)); changed(); });
  $$('[data-fdel]').forEach((el) => el.onclick = () => { if (!confirm(getLang() === 'sv' ? 'Ta bort våningen?' : 'Delete this floor?')) return; begin(); project.floors.splice(+el.dataset.fdel, 1); floorIdx = 0; changed(); renderFloorSel(); renderProject(); setFloor(0); });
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
  $('#startCard').hidden = !!(curFloor().walls.length || curFloor().image);
}
function refreshAll() { applyI18n(); renderTools(); renderFloorSel(); refreshPanels(); renderProps(); plan.draw(); }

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
    if (e.target.value === 'add') { begin(); const prev = curFloor(); const f = newFloor('', prev.height); project.floors.push(f); changed(); renderFloorSel(); setFloor(project.floors.length - 1); hint(getLang() === 'sv' ? 'Ny våning. Planen under visas streckad så att du kan rita ovanpå.' : 'New floor. The floor below is shown dashed so you can draw on top of it.'); return; }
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
  $('#newBtn').onclick = () => { if (!confirm(getLang() === 'sv' ? 'Börja ett nytt tomt projekt? Det nuvarande sparas inte om du inte laddat ner det.' : 'Start a new empty project? The current one is replaced unless you saved a file.')) return; begin(); setProject(newProject()); closeSheets(); };
  $('#demoBtn').onclick = () => { begin(); setProject(demoProject()); closeSheets(); };
  $('#saveBtn').onclick = () => download(`${slug(project.name)}.hemplan.json`, JSON.stringify(project), 'application/json');
  $('#openBtn').onclick = () => $('#fileJson').click();
  $('#imgOp').oninput = (e) => { curFloor().image.opacity = +e.target.value / 100; plan.draw(); clearTimeout(saveTimer); saveTimer = setTimeout(save, 600); };
  $('#imgShow').onchange = (e) => { curFloor().image.show = e.target.checked; plan.draw(); save(); };
  $('#imgDel').onclick = () => { begin(); curFloor().image = null; changed(); renderTools(); renderProject(); };
  $('#startUpload').onclick = () => $('#fileImg').click();
  $('#startDemo').onclick = () => { begin(); setProject(demoProject()); };
  $('#startDraw').onclick = () => { $('#startCard').hidden = true; setTool('tWall'); };
  addEventListener('keydown', (e) => {
    if (e.target.closest('input,textarea,select')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.key === 'Escape') { if (plan.tool !== 'select') setTool('select'); else { sel = null; plan.setSel(null); renderProps(); } closeSheets(); }
    if ((e.key === 'Delete' || e.key === 'Backspace') && sel && view !== '3d') { $('#pDel')?.click(); }
    if (sel?.kind === 'item' && view !== '3d') {
      const it = curFloor().items.find((i) => i.id === sel.id); if (!it) return;
      const st = e.shiftKey ? 0.1 : 0.01, mv = { ArrowLeft: [-st, 0], ArrowRight: [st, 0], ArrowUp: [0, -st], ArrowDown: [0, st] }[e.key];
      if (mv) { e.preventDefault(); begin(); it.x = +(it.x + mv[0]).toFixed(3); it.y = +(it.y + mv[1]).toFixed(3); changed(); }
      if (e.key === 'r' || e.key === 'R') { begin(); it.rot = (it.rot + (e.shiftKey ? -90 : 90) + 360) % 360; changed(); }
    }
  });
  addEventListener('resize', () => { if (view === 'split' && !isWide()) setView('plan'); });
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
  project = saved && saved.floors ? saved : demoProject();
  if (!saved) { const m = new Date().getMonth(); if (m >= 9 || m <= 1) sun.hour = 14; }
  analyzeAll(); refreshAll();
  setView(isWide() && !noGL ? 'split' : 'plan');
  requestAnimationFrame(() => { plan.resize(); plan.fit(); });
  if (!saved) hint(t('welcome'), 7000);
  window.__hemplan = { get project() { return project; }, analyses: () => analyses, plan, get viewer() { return viewer; }, setView, setFloor, detect, sun, addItem, openSheet, setTool, calibrate, undo };
}
start();
