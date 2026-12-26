// The stage: the part in 3D, flat, on its strip and in its die. It draws what the page tells it and reports what was
// clicked. Findings carry the same number here and in the list.
import { V } from './step.js';
import { makeFolder } from './sheet.js';
import { foldDesign } from './analyse.js';
import { tessellate } from './tess.js';
import { Viewer, fallbackMesh } from './viewer.js';
import { FlatView } from './draw2d.js';
import { planSvg, LEGEND } from './stripview.js';
import { DieView, GROUPS } from './dieview.js';
import { flatSpot } from './pins.js';
import { G } from './geom2d.js';
import { stationTable, STATION_HEAD } from './explain.js';
import { $, $$, NB, n, mm, clean, plural } from './ui.js';

const VIEWS = ['3d', 'flat', 'strip', 'die'], WORD = { crit: 'has to change', ask: 'ask tooling', minor: 'better to change', info: 'good to know' };
// the middle of some faces, moved onto the nearest triangle, with the direction the surface looks there
function faceSpot(mesh, faces) {
  if (!mesh || !faces || !faces.length) return null; const P = mesh.attributes.position.array, I = mesh.index.array, T = [], at = k => [P[3 * k], P[3 * k + 1], P[3 * k + 2]]; let A = 0, c = [0, 0, 0];
  for (const f of faces) { const b = mesh.brep_faces[f]; if (!b) continue; for (let t = b.first; t <= b.last; t++) { const p = at(I[3 * t]), q = at(I[3 * t + 1]), r = at(I[3 * t + 2]), x = V.cross(V.sub(q, p), V.sub(r, p)), a = V.len(x) / 2; if (!(a > 0)) continue; const m = V.mul(V.add(V.add(p, q), r), 1 / 3); A += a; c = V.add(c, V.mul(m, a)); T.push({ m, x }); } }
  if (!T.length) return null; c = V.mul(c, 1 / A); let best = T[0], d = Infinity; for (const q of T) { const e = V.dist(q.m, c); if (e < d) { d = e; best = q; } } return { p: best.m, n: V.norm(best.x), size: Math.sqrt(A) };
}
// a zone that runs all the way round, such as the wall of a cup: the place on it that faces dir, turned by some degrees
function ringSpot(mesh, w, dir) {
  if (!mesh || !w.axis || !dir) return null; const P = mesh.attributes.position.array, I = mesh.index.array, at = k => [P[3 * k], P[3 * k + 1], P[3 * k + 2]], d = w.axis.d, side = V.norm(V.sub(dir, V.mul(d, V.dot(dir, d)))), a = w.ring * Math.PI / 180, h = V.add(V.mul(side, Math.cos(a)), V.mul(V.cross(d, side), Math.sin(a))), L = []; let lo = Infinity, hi = -Infinity;
  for (const f of w.faces3) { const b = mesh.brep_faces[f]; if (!b) continue; for (let t = b.first; t <= b.last; t++) { const p = at(I[3 * t]), q = at(I[3 * t + 1]), r = at(I[3 * t + 2]), x = V.cross(V.sub(q, p), V.sub(r, p)), s = V.len(x); if (!(s > 0)) continue; const m = V.mul(V.add(V.add(p, q), r), 1 / 3), e = V.sub(m, w.axis.o), z = V.dot(e, d), o = V.sub(e, V.mul(d, z)); if (V.dot(x, dir) <= 0.05 * s) continue; lo = Math.min(lo, z); hi = Math.max(hi, z); L.push({ m, x, z, c: V.dot(V.norm(o), h), r: V.len(o) }); } }
  if (!L.length) return null; const mid = (lo + hi) / 2, far = Math.max(...L.map(q => q.r)), best = L.sort((p, q) => (q.c - p.c) * 4 + (q.r - p.r) / far - (Math.abs(q.z - mid) - Math.abs(p.z - mid)) / Math.max(1, hi - lo))[0]; return { p: best.m, n: V.norm(best.x), size: far };
}

export class Stage {
  // on: { pick(finding id), station(k), part(id of a die part or null), view(name), was(as drawn?) }
  constructor(on) {
    this.on = on; this.name = '3d'; this.was = true; this.solids = new WeakMap(); this.dieMode = 'open'; this.slide = { open: 100, apart: 60, along: 50, across: 50 }; this.off = new Set(['upper', 'stripper']);
    try { if (!window.THREE || !window.THREE.OrbitControls) throw new Error('three.js did not load'); const probe = document.createElement('canvas'); if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('WebGL is off'); this.viewer = new Viewer($('#viewer'), { onPick: id => on.pick(id) }); }
    catch (e) { console.warn('3D view unavailable:', e.message); this.viewer = null; this.noGL = true; const m = document.createElement('p'); m.className = 'vnote'; m.textContent = `${/WebGL/.test(e.message) ? 'The 3D view needs WebGL, which this browser has turned off.' : 'The 3D view could not load its graphics library.'} The flat pattern, the strip and every check still work.`; $('#viewer').append(m); }
    this.flat = new FlatView($('#flatView'), { onPick: id => on.pick(id) }); for (const v of [this.viewer, this.flat]) if (v) v.marks.cover = () => this.over();
    $('#viewSeg').addEventListener('click', e => { const b = e.target.closest('button[data-view]'); if (b && !b.disabled) this.on.view(b.dataset.view); }); $('#wasSeg').addEventListener('click', e => { const b = e.target.closest('button[data-was]'); if (b) this.on.was(b.dataset.was === '1'); });
    $('#fitBtn').addEventListener('click', () => { if (this.name === 'die' && this.dv) this.dv.fit(false); else this.fit(); });
    $('#fold').addEventListener('input', e => this.fold(1 - e.target.value / 100));
    const S = $('#stripSvg'); this.ro = new ResizeObserver(() => { const w = S.clientWidth; if (this.plan && w && Math.abs(w - this.sw) > 2) this.drawStrip(); }); this.ro.observe(S);
    S.addEventListener('click', e => { const g = e.target.closest('.st-hit'); if (g) on.station(+g.dataset.st); }); S.addEventListener('keydown', e => { const g = e.target.closest('.st-hit'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); on.station(+g.dataset.st); const q = $(`.st-hit[data-st="${g.dataset.st}"]`, S); if (q) q.focus(); } });
    $('#stationTable').addEventListener('click', e => { const r = e.target.closest('tr[data-st]'); if (r) on.station(+r.dataset.st); });
    $('#dieModes').addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b) this.setMode(b.dataset.mode); }); $('#dieSlide').addEventListener('input', e => { this.slide[this.dieMode] = +e.target.value; this.slideDie(); });
    $('#dieHide').innerHTML = GROUPS.map(([id, t]) => `<button type="button" data-grp="${id}" aria-pressed="${!this.off.has(id)}">${t}</button>`).join(''); $('#dieHide').addEventListener('click', e => { const b = e.target.closest('button[data-grp]'); if (!b) return; const on1 = b.getAttribute('aria-pressed') !== 'true'; if (on1) this.off.delete(b.dataset.grp); else this.off.add(b.dataset.grp); this.showGroups(); });
    $('#dieRun').addEventListener('click', () => this.run()); const paint = () => this.paint(); new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] }); matchMedia('(prefers-color-scheme: dark)').addEventListener('change', paint);
  }
  fit() { if (this.viewer) this.viewer.fit(); this.flat.fit(); }
  // the slider and the key lie over the drawing
  over() { const s = $('#stage').getBoundingClientRect(); return ['#foldRow', '#vkey'].map(id => $(id)).filter(e => !e.hidden).map(e => { const r = e.getBoundingClientRect(); return [r.left - s.left, r.top - s.top, r.right - s.left, r.bottom - s.top]; }); }
  paint() { if (this.viewer) this.viewer.paint(); if (this.dv) this.dv.paint(); }
  status(text, spin = true) { const el = $('#vstatus'); el.hidden = !text; if (text) { $('.spin', el).hidden = !spin; $('#vstatusText').textContent = text; } }
  // a message in place of the part: wrong file, nothing opened yet
  blank(html) { const el = $('#blank'); el.hidden = !html; el.innerHTML = html || ''; for (const q of ['.sbar', '#foldRow', '#vkey']) $(q).style.visibility = html ? 'hidden' : ''; }

  // ---------- the part ----------
  // file: { an, base, mesh } of the body as it was drawn
  setFile(file) {
    this.file = file; this.res = null; this.was = true; this.folder = null; const { an, mesh } = file; try { this.folder = an.isSheet && an.unfold && an.unfold.ok && !(an.drawnWalls && an.drawnWalls.length) && an.bends.length ? makeFolder(an) : null; } catch { this.folder = null; }
    this.shown = 'drawn'; if (this.viewer) try { this.viewer.setModel(mesh || fallbackMesh(an), an, this.folder); } catch (e) { console.error(e); } $('#fold').value = 0;
  }
  canChange() { const r = this.res; return !!(r && r.ok && !r.ctx.draw && this.file.an.baseFrame && r.design.outer && r.design.outer[0]); }
  // the changed part, folded from its new flat pattern
  solid(k = 1) { const r = this.res, S = foldDesign(r.design, this.file.an, r.t, k), mesh = tessellate(S), cyl = S.faces.flatMap((f, i) => (f.surf.type === 'cylinder' && r.design.bends.some(b => Math.abs(f.surf.r - b.R) < 0.01 || Math.abs(f.surf.r - b.R - r.t) < 0.01) ? [i] : [])); return { mesh, an: { edges: [...S.edges.values()], bends: [{ faces: cyl }], baseFrame: this.file.an.baseFrame } }; }
  model() {
    const v = this.viewer, want = this.was || !this.canChange() ? 'drawn' : 'changed'; if (!v || !this.file) return; if (want === 'drawn') { if (this.shown !== 'drawn') { v.setModel(this.file.mesh || fallbackMesh(this.file.an), this.file.an, this.folder, true); this.shown = 'drawn'; this.shownRes = null; this.fold(1 - $('#fold').value / 100); } return; }
    if (this.shownRes === this.res) return; try { let q = this.solids.get(this.res); if (!q) { q = this.solid(); this.solids.set(this.res, q); } v.setModel(q.mesh, q.an, null, true); this.shown = 'changed'; this.shownRes = this.res; if (+$('#fold').value) this.fold(1 - $('#fold').value / 100); } catch (e) { console.error(e); this.was = true; this.shown = ''; this.model(); }
  }
  // k: 1 as bent, 0 flat
  fold(k) {
    if (!this.viewer) return; if (this.shown !== 'changed') { if (this.viewer.canFold()) this.viewer.setFold(k); return; }
    this.wantK = k; if (this.foldT) return; this.foldT = requestAnimationFrame(() => { this.foldT = 0; try { const q = this.solid(Math.max(0.002, this.wantK)); this.viewer.setModel(q.mesh, q.an, null, true); this.drawMarks(); } catch (e) { console.warn(e); } });
  }

  // ---------- where a finding is ----------
  spot(w) {
    const { an, mesh, base } = this.file, r0 = this.res0, holes = r0 && r0.ok && r0.meas ? r0.meas.holes : []; if (!w) return null;
    if (w.ring != null) return ringSpot(mesh, w, this.viewer ? this.viewer.home() : null) || faceSpot(mesh, w.faces3);
    if (w.hole) { const h = holes.find(x => x.id === w.hole); if (h && h.face != null && an.unflat && an.faces[h.face] && an.faces[h.face].kind === 'plane' && !(h.bends || []).some(b => b.crosses)) try { return { p: an.unflat(h.face, h.c, 0), n: an.faces[h.face].n, size: Math.max(h.w, h.l) }; } catch { /* the middle of its faces */ } if (w.faces3 && w.faces3.length) { const q = faceSpot(mesh, w.faces3); if (q) return q; } if (h && h.wallFaces) { const q = faceSpot(mesh, h.wallFaces); if (q) return q; } }
    if (w.feature != null) { const x = r0 && r0.ok ? (r0.meas.features || []).find(q => q.id === w.feature) : null; if (x && x.face != null && x.c) try { return { p: an.unflat(x.face, x.c, 0), n: an.faces[x.face].n, size: Math.max(x.w || 0, x.l || 0) }; } catch { /* below */ } }
    const flat = w.p2 || (w.line && w.line[0] && w.line[1] ? [(w.line[0][0] + w.line[1][0]) / 2, (w.line[0][1] + w.line[1][1]) / 2] : null); if (flat && base && base.facePolys && an.unflat) { let best = null, d = Infinity; for (const [f, q] of base.facePolys) { if (!an.faces[f] || an.faces[f].kind !== 'plane') continue; const e = G.inside(flat, q.pts) ? 0 : G.distToPoly(flat, q.pts); if (e < d) { d = e; best = f; } } if (best != null && d < 8) try { return { p: an.unflat(best, flat, 0), n: an.faces[best].n, size: w.line ? Math.hypot(w.line[0][0] - w.line[1][0], w.line[0][1] - w.line[1][1]) : 6 * an.t }; } catch { /* below */ } }
    if (w.bend != null && an.bends && an.bends[w.bend]) { const b = an.bends[w.bend], all = [...b.faces, ...(b.partnerFaces || [])], out = all.filter(f => an.faces[f] && an.faces[f].convex); const q = faceSpot(mesh, out.length ? out : all); if (q) return { ...q, size: b.length * 0.5 }; } return faceSpot(mesh, w.faces3);
  }
  places(i) { const L = (i.wheres && i.wheres.length ? i.wheres : [i.where]).filter(w => w && !w.twin); return i.id === this.sel ? L.slice(0, 12) : L.slice(0, 1); }
  // S: { res, res0, marks: [{ id, n, cls, issue }], sel, was, nums, bends: name the bends too }
  update(S) {
    Object.assign(this, { res: S.res, res0: S.res0, list: S.marks, sel: S.sel, was: S.was, nums: S.nums, bendNames: S.bends }); if (!this.file) return; const can = this.canChange() && S.changed; this.hasChanges = can; $('#wasSeg').hidden = !can || (this.name !== '3d' && this.name !== 'flat'); $$('#wasSeg button').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.was === '1') === !!this.was))); if (!can) this.was = true;
    this.model(); this.drawMarks(); if (this.name === 'flat') this.drawFlat(); const fold = this.name === '3d' && !!this.viewer && (this.viewer.canFold() || this.shown === 'changed'); $('#foldRow').hidden = !fold; this.key();
  }
  drawMarks() {
    if (!this.viewer || !this.res0) return; const an = this.file.an, out = []; for (const m of this.list || []) for (const w of this.places(m.issue)) { const q = this.spot(w); if (q) out.push({ id: m.id, n: m.n, cls: m.cls, label: `${m.n}: ${m.issue.title} (${WORD[m.cls]})`, p: q.p }); }
    const named = this.bendNames === true ? (an.bends || []).map((_, i) => i) : this.bendNames || []; for (const k of named.slice(0, 16)) { const q = this.spot({ bend: k }); if (q) out.push({ id: 'b' + k, n: `Bend ${k + 1}`, tag: true, p: this.clear(k, q.p, out.filter(x => !x.tag).map(x => x.p)) }); } this.viewer.setMarks(out, this.sel); const i = (this.list || []).find(m => m.id === this.sel); this.viewer.highlight(i && this.shown === 'drawn' ? this.facesOf(i.issue) : []);
  }
  // a place on the bend for its name, away from the findings
  clear(k, p, taken) { const b = this.file.an.bends[k], f = this.file.an.faces[b.faces[0]], d = f && f.axis && f.axis.d; if (!d || !taken.length) return p; const far = q => Math.min(...taken.map(x => V.dist(x, q))), L = b.length; if (far(p) > 0.2 * L) return p; const Q = [0.18, -0.18, 0.3, -0.3, 0.42, -0.42].map(s => V.add(p, V.mul(d, s * L))); return Q.find(q => far(q) > 0.15 * L) || p; }
  facesOf(i) { const an = this.file.an, F = new Set(); for (const w of [...(i.wheres || []), i.where].filter(Boolean)) { (w.faces3 || []).forEach(f => F.add(f)); if (w.bend != null && !w.hole && an.bends[w.bend]) { const b = an.bends[w.bend]; [...b.faces, ...(b.partnerFaces || [])].forEach(f => F.add(f)); } if (w.hole && !(w.faces3 || []).length && this.res0.ok) { const h = this.res0.meas.holes.find(x => x.id === w.hole); if (h) (h.wallFaces || []).forEach(f => F.add(f)); } } return [...F]; }
  drawFlat() { const r = this.was ? this.res0 : this.res; if (!r || !r.ok) { this.flat.res = null; return; } const M = (this.list || []).flatMap(m => this.places(m.issue).map(w => ({ id: m.id, n: m.n, cls: m.cls, label: `${m.n}: ${m.issue.title} (${WORD[m.cls]})`, p2: flatSpot(w, this.res) }))).filter(q => q.p2), i = (this.list || []).find(m => m.id === this.sel); this.flat.set(r, { marks: M, sel: this.sel, issue: i ? i.issue : null, ghost: this.was ? null : this.res0.design, nums: this.nums, grain: this.res.rd ?? null }); }
  key() { const c = new Set((this.list || []).map(m => m.cls)), L = [['crit', 'Has to change'], ['ask', 'Ask tooling'], ['minor', 'Better to change']].filter(([k]) => c.has(k)), el = $('#vkey'); el.hidden = !L.length || !['3d', 'flat'].includes(this.name); el.innerHTML = L.map(([k, t]) => `<span><i class="mkn ${k}" style="width:12px;height:12px"></i>${t}</span>`).join(''); }
  // turns the picture to the chosen finding
  focus(i) { const w = i && this.places(i)[0]; if (!w) return; if (this.name === 'flat') { const p = flatSpot(w, this.res), q = this.spot(w); if (p) this.flat.focus(p, q ? q.size : 10); return; } if (this.name !== '3d' || !this.viewer) return; const q = this.spot(w); if (q) this.viewer.focus(q.p, q.n, Math.max(q.size, 5 * this.file.an.t)); }

  // ---------- which view ----------
  show(name) {
    this.name = name; for (const [k, id] of [['3d', '#viewer'], ['flat', '#flatView'], ['strip', '#stripView'], ['die', '#dieStage']]) $(id).hidden = k !== name; $$('#viewSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name))); $('#stage').classList.toggle('tall', name === 'strip'); $('#stage').classList.toggle('die', name === 'die'); $('#fitBtn').hidden = name === 'strip'; $('#fitBtn').textContent = name === 'die' ? 'Whole die' : 'Whole part'; if (name !== 'die' && this.dv) this.dv.stop(); if (name === 'die') this.openDie(); if (name === 'strip' && this.plan) this.drawStrip();
  }
  enable(o) { $$('#viewSeg button').forEach(b => { const ok = o[b.dataset.view] !== false; b.disabled = !ok; b.style.opacity = ok ? '' : 0.4; }); }

  // ---------- strip ----------
  setStrip(plan, die, st, text) { this.plan = plan && plan.win ? plan : null; this.die = die; this.st = st; $('#stripView').classList.toggle('busy', false); $('#stripTitle').textContent = text.title; $('#stripLead').textContent = text.lead; if (this.plan) this.drawStrip(); else for (const q of ['#stripSvg', '#stripLegend', '#stationTable', '#stripHint']) $(q).innerHTML = ''; $('#stationTable').hidden = !this.plan; if (this.name === 'die') this.openDie(); }
  drawStrip() {
    const host = $('#stripSvg'), w = host.clientWidth; if (!w) return; this.sw = w; const D = this.plan.win.detail; host.innerHTML = planSvg(this.plan, { width: w, sel: this.st, minPitch: 84 }).svg; const more = () => host.classList.toggle('beyond', host.scrollWidth - host.clientWidth - host.scrollLeft > 4), wide = host.scrollWidth > w + 4; host.onscroll = more; more(); $('#stripLegend').innerHTML = LEGEND(D).map(([c, t]) => `<span><i style="background:color-mix(in srgb,${c} 45%,transparent);box-shadow:inset 0 0 0 1.5px ${c}"></i>${t}</span>`).join('') + '<span><i style="background:var(--part-fill)"></i>Part</span><span><i style="background:var(--metal-fill);box-shadow:inset 0 0 0 1px var(--ink-3)"></i>Scrap and carrier</span><span><i style="width:0;height:14px;margin:0 12px 0 5px;border-left:2px dashed var(--ink);border-radius:0"></i>Front edge of a new strip</span>';
    const s = this.st == null ? null : D.stations[this.st]; $('#stripHint').innerHTML = s ? `<b>Station ${s.n}: ${clean(s.name)}.</b> ${clean(s.why)}` : `Every station is drawn as it looks after its stroke.${wide ? ` Move the strip sideways to see all ${D.N}.` : ''}`;
    const T = stationTable(this.plan, this.die); $('#stationTable').innerHTML = `<table><thead><tr>${STATION_HEAD.map(h => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${T.map(r => `<tr data-st="${r.n - 1}" class="${this.st === r.n - 1 ? 'on' : ''}">${r.cells.map((c, i) => `<td class="${c.open ? 'open' : ''}">${i < 2 ? `<b>${clean(c.t)}</b>` : clean(c.t)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  }

  // ---------- die ----------
  openDie() {
    const S = this.die; $('#dieNoView').hidden = !this.noGL; $('#dieCtl').hidden = !S || !!this.noGL; if (!S || this.noGL) { if (this.dv && !S) this.dv.clear(); return; } if (!this.dv) try { this.dv = new DieView($('#dieView'), { onPick: id => this.on.part(id) }); } catch (e) { console.warn('3D die view unavailable:', e.message); this.noGL = true; $('#dieNoView').hidden = false; $('#dieCtl').hidden = true; return; }
    if (this.dv.S !== S) { this.dv.setDie(S); this.setMode(this.dieMode, false); }
  }
  setMode(m, fresh = true) {
    const v = this.dv, S = this.die; if (fresh) { if (m === 'open') this.off = new Set(['upper', 'stripper']); else this.off = new Set(); } this.dieMode = m; $$('#dieModes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m))); $('#dieSlide').value = this.slide[m]; $('#dieSlideName').textContent = { open: 'Opening', apart: 'Distance', along: 'Cut at', across: 'Cut at' }[m]; if (!v || !S) return;
    v.stop(); v.cut = null; v.s = 0; v.e = 0; if (m === 'open') v.s = v.range * this.slide.open / 100; if (m === 'apart') v.e = this.slide.apart / 100; v.section(m === 'across' ? 'x' : 'y', m === 'along' || m === 'across' ? this.slide[m] / 100 : null); this.showGroups(); v.place(); v.fit(false); v.size(); this.slideText();
  }
  showGroups() { $$('#dieHide button').forEach(b => b.setAttribute('aria-pressed', String(!this.off.has(b.dataset.grp)))); if (this.dv) { this.dv.hidden = new Set(this.off); this.dv.paint(); } }
  slideDie() { const v = this.dv, m = this.dieMode, x = this.slide[m] / 100; if (!v || !this.die) return; if (m === 'apart') v.apart(x); else if (m === 'open') v.open(x); else v.section(m === 'across' ? 'x' : 'y', x); this.slideText(); }
  slideText() { const v = this.dv, m = this.dieMode, x = this.slide[m], D = this.die.D; $('#dieSlideVal').textContent = m === 'apart' ? `${x}${NB}%` : m === 'open' ? mm(v.range * x / 100, 0) : m === 'along' ? `${mm(v.cutAt, 0)}` : `station ${Math.min(D.N, Math.max(1, Math.floor(v.cutAt / D.p) + 1))}`; }
  // the press at work, with words for what happens
  run() {
    const v = this.dv, b = $('#dieRun'), cap = $('#dieCap'), S = this.die; if (!v || !S) return; if (v.play_) { v.stop(); return; } if (this.dieMode !== 'open') this.setMode('open'); const hid = new Set(this.off); this.off = new Set(); this.showGroups(); v.size(); v.fit(false); b.textContent = 'Stop'; const D = S.D, cup = D.kind === 'cup', holder = cup ? 'pads' : 'stripper', act = cup ? 'cut and draw' : D.kind === 'flat' ? 'cut' : 'cut and bend';
    const say = {
      out: `The press opens. The ${holder} ${cup ? 'hold' : 'holds'} the strip while the punches pull out.`, lift: S.lift > 0.5 ? `The lifters raise the strip ${n(S.lift, 0)} mm.` : 'The die opens and lets go of the strip.', feed: `The strip moves on by one pitch, ${n(D.p, 1)} mm.`,
      pilot: `The press closes. ${S.nPilots ? 'The pilots line up the strip.' : 'The strip goes down on the die.'}`, hold: `The ${holder} ${cup ? 'clamp' : 'clamps'} the strip before a tool touches it.`, work: `${D.N > 1 ? `All ${D.N} stations work in the same stroke` : 'The tools work'}: they ${act}.`,
    };
    v.play(2, () => { b.textContent = 'Run two strokes'; cap.textContent = ''; this.off = hid; this.showGroups(); }, k => { cap.textContent = say[k] || ''; });
  }
  selectDie(ids) { if (this.dv) this.dv.select(ids); }

  // ---------- pictures for the report ----------
  // list: what carries a number on the part as drawn, [{ n, cls, where }]
  pictures(list = []) {
    const out = { part: null, changed: null, pins: null, die: [] }; if (this.viewer && this.file) { const was = this.was, lam = $('#fold').value; try { $('#fold').value = 0; this.was = true; this.shown = ''; this.model(); this.viewer.setFold(1); const at = list.map(q => ({ n: q.n, cls: q.cls, s: q.where && this.spot(q.where) })).filter(q => q.s), p = this.viewer.picture(at.map(q => q.s.p)); if (p) { out.part = p.src; out.pins = { w: p.w, h: p.h, mid: p.mid, list: at.map((q, i) => ({ n: q.n, cls: q.cls, p: p.at[i], far: p.at[i].far })) }; } if (this.hasChanges) { this.was = false; this.shownRes = null; this.model(); const c = this.viewer.picture([], p && p.dir); out.changed = c && c.src; } } catch (e) { console.warn('no picture of the part:', e.message); } finally { $('#fold').value = lam; this.was = was; this.shown = ''; this.shownRes = null; this.model(); this.drawMarks(); this.fold(1 - lam / 100); } }
    if (this.die && !this.noGL) try { const hid = $('#dieStage').hidden; if (!this.dv || this.dv.S !== this.die) { $('#dieStage').hidden = false; this.openDie(); $('#dieStage').hidden = hid; } if (this.dv) out.die = this.dv.pictures(); } catch (e) { console.warn('no picture of the die:', e.message); } return out;
  }
}
export { VIEWS, plural };
