// The strip band and the die band: the drawing and the 3D model, and next to them how every answer was found.
import { esc, lineChart, dataTable } from './charts.js';
import { planSvg, LEGEND } from './stripview.js';
import { TYPES, typeName } from './layout.js';
import { fmtN as f } from './tooling.js';
import { dieSet } from './dieset.js';
import { DieView, GROUPS } from './dieview.js';
import { toolFile } from './export.js';
import { NB, cap, dot, an, usd, pct, val, added, stationOf, checkVal, mass, sourcesOf, STATE, partsOf, dropped, searchSteps, leftOver, loadLine, costNote, COST_HEAD, costRows, stripLine, checkLine } from './explain.js';

const $ = q => document.querySelector(q), $$ = q => [...document.querySelectorAll(q)];
const ICON = { good: '<circle cx="12" cy="12" r="10"/><path d="m8 12 3 3 5-6"/>', warn: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>', bad: '<path d="M8.5 2h7L22 8.5v7L15.5 22h-7L2 15.5v-7z"/><path d="m15 9-6 6M9 9l6 6"/>' };
const mark = st => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="var(--${st})" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${STATE[st]}">${ICON[st]}</svg>`;
const CROSS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
const source = ids => sourcesOf(ids).map(s => (s.u ? `<a href="${s.u}" target="_blank" rel="noopener">${esc(s.t)}</a>` : esc(s.t))).join('; ');
// one line of reasoning: what, how much, the rule, the numbers in it, why it matters, who says so
export const ruleHtml = r => `<li class="rule"><div><b>${esc(r.name)}</b><span class="num">${esc(val(r))}</span></div><div><p>${esc(dot(cap(r.how)))}${r.sub && r.sub !== r.how ? ` <span class="calc">${esc(r.sub)}</span>` : ''}</p>${r.why ? `<p>${esc(r.why)}</p>` : ''}<p class="src">${source(r.src)}</p></div></li>`;
const whyHtml = L => L.map(r => `<details class="qa"><summary><span><b>${esc(r.q)}</b><em>${esc(r.a)}</em></span></summary><div><p>${esc(r.how)}</p>${r.src ? `<p class="src">${source(r.src)}</p>` : ''}</div></details>`).join('');
const COLORS = { one: 'var(--s1)', two: 'var(--s2)', pair: 'var(--s3)', link: 'var(--s4)', single: 'var(--s5)', double: 'var(--s6)' };

export class Tooling {
  // ctx: { app, stat (figure as HTML), pick(type) re-plans with another way of carrying, save(kind) downloads }
  constructor(ctx) {
    this.ctx = ctx; this.st = null; this.plan = null; this.die = null; this.dies = new WeakMap(); this.view = null; this.mode = 'apart'; this.token = 0; this.slide = { apart: 60, open: 100, along: 50, across: 50 };
    this.ro = new ResizeObserver(() => { const w = $('#stripSvg').clientWidth; if (this.plan && w && Math.abs(w - this.w) > 2) this.drawStrip(); }); this.ro.observe($('#stripSvg'));
    $('#stripSvg').addEventListener('click', e => { const g = e.target.closest('.st-hit'); if (g) this.station(+g.dataset.st); }); $('#stripSvg').addEventListener('keydown', e => { const g = e.target.closest('.st-hit'); if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); this.station(+g.dataset.st, true); } });
    $('#stationList').addEventListener('click', e => { const b = e.target.closest('button[data-st]'); if (b) this.station(+b.dataset.st); });
    $('#layoutBars').addEventListener('click', e => { const b = e.target.closest('button[data-type]'); if (b) ctx.pick(b.dataset.type === this.plan.auto.type ? null : b.dataset.type); });
    $('#stationInfo').addEventListener('click', e => { if (e.target.closest('[data-tools]')) { this.showStation(this.st); $('#dieTool').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    // the die
    $('#dieModes').addEventListener('click', e => { const b = e.target.closest('button[data-mode]'); if (b) this.setMode(b.dataset.mode); }); $('#dieSlide').addEventListener('input', e => { this.slide[this.mode] = +e.target.value; this.apply(); });
    $('#dieHide').addEventListener('click', e => { const b = e.target.closest('button[data-grp]'); if (!b || !this.view) return; const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); this.view.show(b.dataset.grp, on); });
    $('#dieRun').addEventListener('click', () => this.run()); $('#dieFit').addEventListener('click', () => this.view && this.view.fit(false));
    $('#diePanel').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.part) this.showPart(+b.dataset.part); else if (b.dataset.st) this.showStation(+b.dataset.st); else if (b.dataset.close != null) this.showNothing(); else if (b.dataset.dl) ctx.save(b.dataset.dl); });
    $('#dieParts').addEventListener('click', e => { const b = e.target.closest('button[data-part]'); if (b) { this.showPart(+b.dataset.part); $('#dieTool').scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
    $('#dieHide').innerHTML = GROUPS.map(([id, n]) => `<button type="button" data-grp="${id}" aria-pressed="true">${n}</button>`).join('');
  }

  // ---------- strip ----------
  busy(on) { for (const id of ['#strip', '#die']) $(id).classList.toggle('busy', on); }
  render(plan, rec) {
    const fresh = !this.plan || !plan || this.plan.win?.detail !== plan.win?.detail; this.plan = plan; this.busy(false); if (fresh) this.st = null; const ok = !!(plan && plan.win); for (const id of ['#stripBody', '#die']) $(id).hidden = !ok; $('#stripNone').hidden = ok;
    if (!ok) { $('#stripTitle').textContent = 'No strip layout'; $('#stripLead').textContent = plan ? 'None of the ways to carry this part on a strip can be built.' : 'The part is not recognised as sheet metal.'; $('#stripNone').innerHTML = plan ? `<p>${esc(dot(cap(plan.fail)))}</p>${this.rejected()}` : '<p>Open a sheet metal part to get a strip and a die.</p>'; this.die = null; return; }
    const w = plan.win, D = w.detail, c = w.cost, mine = w !== plan.auto, V = this.ctx.app.set.volume, best = rec && rec.best ? rec.best.o : null, pays = rec ? rec.cross.find(q => q.to === 'prog' && q.V > V) : null;
    $('#stripTitle').textContent = `${D.N} stations, ${pct(w.util)} of the strip used`;
    $('#stripLead').textContent = `${stripLine(plan)}: ${mine ? 'your choice' : `the best of ${plan.tried} layouts tried`}, ${usd(c.total)} a part at ${V.toLocaleString('en')} a year.` + (best && best.id !== 'prog' ? ` ${best.name} is cheaper at this volume${pays ? `; the die pays off above about ${Number(pays.V.toPrecision(2)).toLocaleString('en')} a year` : ''}.` : '');
    this.drawStrip(); this.stationRows();
    $('#stripStats').innerHTML = [[f(D.p, 1), 'mm', 'Pitch: how far the strip moves at each stroke'], [f(D.W, 1), 'mm', 'Strip width'], [f(w.util * 100, 0), '%', `Material use, ${f((c.gross - c.net) * 1000, 0)} g of scrap per part`], [f(c.spm * w.out, 0), '/min', `Parts a minute${w.out > 1 ? `, ${w.out} per stroke` : ''}`]].map(this.ctx.stat).join('');
    $('#stripWhy').innerHTML = whyHtml(plan.reasons); this.bars(); this.method(); $('#stripRules').innerHTML = `<ul class="rules">${Object.values(D.rules).map(ruleHtml).join('')}</ul>`;
    const more = leftOver(plan); $('#stripCare').hidden = !more.length; $('#stripCare').innerHTML = more.map(m => `<li>${esc(m)}</li>`).join('');
  }
  drawStrip() { const host = $('#stripSvg'); this.w = host.clientWidth; const r = planSvg(this.plan, { width: this.w || 900, sel: this.st }); host.innerHTML = r.svg; $('#stripLegend').innerHTML = LEGEND(this.plan.win.detail).map(([c, n]) => `<span><i style="background:color-mix(in srgb,${c} 45%,transparent);box-shadow:inset 0 0 0 1.5px ${c}"></i>${n}</span>`).join('') + '<span><i style="background:var(--part-fill)"></i>Part</span><span><i style="background:var(--metal-fill);box-shadow:inset 0 0 0 1px var(--ink-3)"></i>Scrap and carrier</span>'; this.stationInfo(); }
  station(k, focus) { this.st = this.st === k ? null : k; this.drawStrip(); $$('#stationList button').forEach(b => b.setAttribute('aria-pressed', String(+b.dataset.st === this.st))); if (focus) { const g = $(`#stripSvg .st-hit[data-st="${k}"]`); if (g) g.focus(); } }
  stationInfo() { const D = this.plan.win.detail, s = this.st == null ? null : D.stations[this.st]; $('#stationInfo').innerHTML = s ? `<p><b>Station ${s.n}: ${esc(s.name)}.</b> ${esc(s.why)}</p>${D.ops.some(o => o.st === this.st) ? '<button class="btn soft" type="button" data-tools>See its tools in 3D</button>' : ''}` : '<p>Every station is drawn as it looks after its stroke. Select one to see why it is there.</p>'; }
  stationRows() {
    const D = this.plan.win.detail, mx = Math.max(...D.stations.map(s => s.F), 1); $('#stationList').innerHTML = D.stations.map(s => `<li><button type="button" data-st="${s.n - 1}" aria-pressed="${this.st === s.n - 1}"><span class="n">${s.n}</span><span class="w"><b>${esc(s.name)}</b><span>${esc(s.why)}</span></span><span class="k"><i style="--v:${(s.F / mx * 100).toFixed(1)}%"></i><b>${s.F ? f(s.F, 0) + NB + 'kN' : 'No load'}</b></span></button></li>`).join('');
    $('#stationSum').textContent = loadLine(this.plan);
  }
  rejected() { const no = dropped(this.plan); return no.length ? `<ul class="no">${no.map(c => `<li><b>${esc(c.name)}</b> cannot be built: ${esc(c.why)}.</li>`).join('')}</ul>` : ''; }
  // every way of carrying the part, with its price; the light end of a bar is the share added for a caution
  bars() {
    const P = this.plan, mx = Math.max(...P.list.map(c => c.score)); $('#layoutBars').innerHTML = P.list.map(c => { const on = c === P.win, tag = c === P.auto ? 'Best' : ''; return `<button type="button" data-type="${c.type}" aria-pressed="${on}" class="pick${on ? ' on' : ''}"><span class="nm">${esc(typeName(c))}${tag ? ` <em>${tag}</em>` : ''}</span><b>${usd(c.cost.total)}</b><i style="--v:${(c.cost.total / mx * 100).toFixed(1)}%;--x:${((c.score - c.cost.total) / mx * 100).toFixed(1)}%"></i><span class="sub">${c.nSt} stations, ${pct(c.util)} of the strip used${c.out > 1 ? `, ${c.out} parts per stroke` : ''}${c.cautions.length ? `. Ranked with ${esc(added(c))}` : ''}</span></button>`; }).join('');
    $('#layoutNo').innerHTML = this.rejected();
  }
  method() {
    const P = this.plan, w = P.win;
    $('#stripSteps').innerHTML = searchSteps(P).map(([h, t], i) => `<li><b>${esc(h)}</b><p>${esc(t)}${i === 3 ? ' It shows as the light end of its bar.' : ''}</p></li>`).join('');
    $('#stripCost').innerHTML = dataTable(COST_HEAD, costRows(P)); $('#stripCostNote').textContent = costNote(P, this.ctx.app.set);
    // price against part angle; an angle that breaks a rule leaves a gap
    const S = [], ys = []; for (const k of Object.keys(COLORS)) { const L = P.scan[k]; if (!L || L.length < 3) continue; const half = L[L.length - 1].deg < 180, Q = half ? [...L, ...L.map(q => ({ ...q, deg: q.deg + 180 }))] : L; let run = [], first = true; const end = () => { if (run.length > 1) { S.push({ name: TYPES[k].name, color: COLORS[k], pts: run, noLegend: !first }); first = false; } run = []; }; for (const q of Q) { if (q.ok || (q.detail && q.nSt)) { const y = q.est; run.push([q.deg, y]); ys.push(y); } else end(); } end(); }
    const first = Object.values(P.scan).flat().filter(q => q.est != null && P.list.includes(q)).sort((a, b) => a.est - b.est)[0]; $('#angleNote').textContent = 'Before the stations are worked out. A gap is an angle that breaks a rule.' + (first && first !== w ? ` “${typeName(first)}” starts cheapest here, but once its tools are placed it is ranked at ${usd(first.score)} with ${first.nSt} stations, against ${usd(w.score)} with ${w.nSt}.` : ''); $('#angleBox').hidden = S.length < 1; if (S.length) { const lo = Math.min(...ys), hi = Math.max(...ys), at = w.est; lineChart($('#angleChart'), { aria: 'Price per part against the angle of the part in the strip, for every way of carrying it', height: 300, x: { min: 0, max: 360, ticks: [0, 45, 90, 135, 180, 225, 270, 315, 360], label: 'Part angle, degrees', fmt: v => v + '°' }, y: { min: Math.max(0, lo - (hi - lo) * 0.12), max: hi + (hi - lo) * 0.08, label: 'Ranked price per part, $', fmt: v => '$' + v.toFixed(2) }, series: S, marks: w.detail && at ? [{ x: w.deg, y: at, label: 'Chosen', color: 'var(--ink)', tip: [['Angle', w.deg + '°'], ['Price', usd(at)]] }] : [], tipTitle: x => `${Math.round(x)}°`, tipFmt: v => usd(v), tipSort: 'asc' }); }
  }
  // ---------- die ----------
  // designing the die takes up to a second, so it runs after the rest of the page is up to date
  schedule() {
    const k = ++this.token, L = this.plan, D = L && L.win && L.win.detail; if (!D) return; const had = this.dies.get(D); if (had) { if (had !== this.die) this.setDie(had); else this.dieText(); return; }
    this.die = null; this.dieBusy('Designing the die'); setTimeout(() => { if (k !== this.token) return; let S = null; try { S = dieSet(L); } catch (e) { console.error(e); } if (S) { this.dies.set(D, S); this.setDie(S); } else { this.dieBusy('The die could not be designed for this strip.', false); $('#dieBody').hidden = true; $('#diePanel').innerHTML = ''; $('#dieTitle').textContent = 'No die for this strip'; $('#dieLead').textContent = 'Choose another layout above, or change the part.'; } }, 40);
  }
  dieBusy(text, spin = true) { const el = $('#dieStatus'); el.hidden = !text; if (text) { el.querySelector('.spin').hidden = !spin; el.querySelector('span:last-child').textContent = text; } $('#die').classList.toggle('busy', !!text && spin); $('#die').classList.toggle('nodie', !!text && !spin); }
  setDie(S) {
    this.die = S; this.dieBusy(null); $('#dieBody').hidden = false; if (!this.view && this.view !== false) { try { if (!window.THREE || !window.THREE.OrbitControls || this.ctx.app.noGL) throw new Error('no 3D'); this.view = new DieView($('#dieView'), { onPick: id => (id == null ? this.panelHome() : this.partPanel(id)) }); } catch (e) { console.warn('3D die view unavailable:', e.message); this.view = false; $('#dieNoView').hidden = false; $('#dieCtl').hidden = true; } }
    if (this.view) { this.view.setDie(S); this.setMode(this.mode); } this.dieText(); this.panelHome();
  }
  dieText() {
    const S = this.die, D = S.D, p = S.press, L = partsOf(S), n = L.reduce((s, c) => s + c.qty, 0);
    $('#dieTitle').textContent = `${cap(an(D.N))} ${D.N}-station die for ${an(p.rated)} ${p.rated} t press`; $('#dieLead').textContent = `Designed from the strip above: ${n} pieces, each sized by a rule you can read. ${checkLine(S)}`;
    $('#dieStats').innerHTML = [[f(p.t, 0), 't', `Press load, ${f(p.t / p.rated * 100, 0)} % of ${an(p.rated)} ${p.rated} t press`], [f(p.shut, 0), 'mm', `Shut height; needs ${p.stroke} mm of stroke`], [`${f(p.bed[0], 0)} × ${f(p.bed[1], 0)}`, 'mm', 'Die shoes'], [f(S.mass.all, 0), 'kg', `Whole die, ${f(S.mass.upper, 0)} kg in the upper half`]].map(this.ctx.stat).join('');
    $('#dieChecks').innerHTML = S.checks.slice().sort((a, b) => 'bad warn good'.indexOf(a.st) - 'bad warn good'.indexOf(b.st)).map(c => `<li><details class="qa chk"><summary><span>${mark(c.st)}<span><b>${esc(c.name)}</b><em>${esc(checkVal(c))}, ${esc(c.lim)}</em></span></span></summary><div><p>${esc(dot(cap(c.how)))} <span class="calc">${esc(c.sub)}</span></p><p>${esc(c.why)}</p><p class="src">${source(c.src)}</p></div></details></li>`).join('');
    $('#dieWhy').innerHTML = whyHtml(S.reasons);
    $('#dieParts').innerHTML = `<table><thead><tr><th>Part</th><th class="r">Pieces</th><th>Material</th><th>Hardness</th><th>Size</th><th class="r">Mass each</th><th>Standard</th></tr></thead><tbody>${L.map(c => `<tr><td><button type="button" class="lnk" data-part="${c.id}">${esc(c.name)}</button>${c.sts ? `<span class="small"> ${stationOf(c)}</span>` : ''}</td><td class="r">${c.qty}</td><td>${esc(c.mat === 'bought' ? 'Bought part' : c.mat)}</td><td>${esc(c.hard || '–')}</td><td>${esc(c.size)}</td><td class="r">${mass(c.kg)}</td><td>${esc(c.std || '–')}</td></tr>`).join('')}</tbody></table>`;
  }
  setMode(m) {
    this.mode = m; const S = this.die, v = this.view, el = $('#dieSlide'); $$('#dieModes button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m))); el.value = this.slide[m]; $('#dieSlideName').textContent = { apart: 'Distance', open: 'Opening', along: 'Cut at', across: 'Cut at' }[m]; if (!v || !S) return;
    v.stop(); v.cut = null; v.s = 0; v.e = 0; if (m === 'open') v.s = v.range * this.slide.open / 100; if (m === 'apart') v.e = this.slide.apart / 100; v.section(m === 'across' ? 'x' : 'y', m === 'along' || m === 'across' ? this.slide[m] / 100 : null); v.place(); v.fit(false); v.size(); this.label();
  }
  apply() { const v = this.view, x = this.slide[this.mode] / 100; if (!v || !this.die) return; if (this.mode === 'apart') v.apart(x); else if (this.mode === 'open') v.open(x); else v.section(this.mode === 'across' ? 'x' : 'y', x); this.label(); }
  label() { const v = this.view, m = this.mode, x = this.slide[m]; $('#dieSlideVal').textContent = m === 'apart' ? `${x}${NB}%` : m === 'open' ? `${f(v.range * x / 100, 0)}${NB}mm` : m === 'along' ? `${f(v.cutAt, 0)}${NB}mm across` : `station ${Math.min(this.die.D.N, Math.max(1, Math.floor(v.cutAt / this.die.D.p) + 1))}`; }
  run() { const b = $('#dieRun'), v = this.view; if (!v || !this.die) return; if (v.play_) { v.stop(); return; } if (this.mode === 'apart') this.setMode('open'); b.textContent = 'Stop'; v.play(2, () => { b.textContent = 'Run two strokes'; }); }
  // what the panel beside the model says
  panelHome() { const D = this.die.D; $('#diePanel').innerHTML = `<h3>What is what</h3><p class="muted">Click a part in the model to see its size, its material and the rule behind it. Or pick a station to find its tools.</p><div class="stbtns">${D.stations.map(s => `<button type="button" data-st="${s.n - 1}"${D.ops.some(o => o.st === s.n - 1) ? '' : ' disabled'}><span class="n">${s.n}</span>${esc(s.name)}</button>`).join('')}</div><div class="legend dkey"><span><i style="background:#d9822b"></i>Cuts</span>${D.kind === 'flat' ? '' : '<span><i style="background:#c2571a"></i>Forms</span>'}<span><i style="background:#3f9b6b"></i>Pilots</span><span><i style="background:#8fb3dc"></i>Strip</span><span><i style="background:#6f9f8a"></i>Lifters</span></div>`; }
  showNothing() { if (this.view) this.view.select(null); this.panelHome(); }
  showPart(id) { if (!this.die) return; if (this.view) this.view.select(id); this.partPanel(id); }
  partPanel(id) {
    const c = this.die.comps[id], strip = c.grp === 'strip'; $('#diePanel').innerHTML = `<div class="ph"><h3>${esc(c.name)}</h3><button type="button" class="x" data-close aria-label="Close">${CROSS}</button></div><dl><dt>Pieces</dt><dd>${c.qty}${c.sts ? `, ${stationOf(c)}` : ''}</dd><dt>Size</dt><dd>${esc(c.size)}</dd>${c.mat ? `<dt>Material</dt><dd>${esc(c.mat === 'bought' ? 'Bought part' : c.mat)}${c.hard ? `, ${esc(c.hard)}` : ''}</dd>` : ''}${c.std ? `<dt>Standard</dt><dd>${esc(c.std)}</dd>` : ''}<dt>Mass</dt><dd>${mass(c.kg)}${c.qty > 1 ? ' each' : ''}</dd></dl><h4>${strip ? 'What it shows' : 'Why this size'}</h4><ul class="rules">${c.why.map(ruleHtml).join('')}</ul><button class="btn soft" type="button" data-dl="part:${id}">Download this part (STEP)</button>`; $('#diePanel').scrollTop = 0;
  }
  showStation(k) {
    if (!this.die) return; const s = this.die.D.stations[k], L = this.die.comps.filter(c => c.sts && c.sts.includes(k)); if (this.view) { this.view.select(L.map(c => c.id)); if (this.mode !== 'apart') this.setMode('apart'); }
    $('#diePanel').innerHTML = `<div class="ph"><h3>Station ${s.n}</h3><button type="button" class="x" data-close aria-label="Close">${CROSS}</button></div><p><b>${esc(s.name)}.</b> ${esc(s.why)}</p><p class="muted">${s.F ? `Takes ${f(s.F, 0)} kN.` : 'No load.'}${this.view ? ' Its tools shine through the die.' : ''}</p><div class="stbtns">${L.map(c => `<button type="button" data-part="${c.id}">${esc(c.name)}${c.qty > 1 ? ` × ${c.qty}` : ''}</button>`).join('')}</div>`; $('#diePanel').scrollTop = 0;
  }
  paint() { if (this.view) this.view.paint(); }

  file(kind, base) { return toolFile(kind, base, this.plan, this.die); }
}
