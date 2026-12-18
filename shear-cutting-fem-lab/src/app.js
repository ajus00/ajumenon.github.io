/* ===== Application ===== */
{
  const $ = (s) => document.querySelector(s);
  const esc = CH.esc;
  const QUAL = { fast: { nT: 16, steps: 3000, nFrames: 40 }, std: { nT: 22, steps: 4500, nFrames: 56 }, fine: { nT: 30, steps: 6500, nFrames: 64 } };
  const TDEF = { kind: 'radius', r: 0.02, cl: 0.15, ang: 45, rc: 0.02, cl2: 0.08, ang2: 60, pts: null, land: 0, relief: 0, face: 0 };
  const DEF = {
    mat: 'dp980', t: 2.0, dp: 10, mode: 'axi', clr: 10, lub: 'oil', vel: 100, tool: 'd2', coat: 'none', qual: 'std', kBase: 2e-5, wLim: 0.03, kcal: 1, field: 'eps', vmode: '3d',
    punch: Object.assign({}, TDEF), die: Object.assign({}, TDEF, { r: 0.03 }), dTool: 'punch', dView: 'edge',
    life: { part: 'hole', burrLim: null, kb: 1, dMax: null },
    prod: { spm: 30, oee: 70, pps: 1, hday: 16, allowP: 3, allowD: 2, extra: 0.05, down: 0.5, cP: 250, cD: 400, cR: 80, cH: 200 }
  };
  const KEY = 'scfem.v1';
  let S = JSON.parse(JSON.stringify(DEF));
  try {
    const sv = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (sv && typeof sv === 'object') {
      // earlier versions stored a punch radius / 45° chamfer and a die radius
      if (!sv.punch && sv.pkind) sv.punch = sv.pkind === 'chamfer' ? Object.assign({}, TDEF, { kind: 'chamfer', cl: +(Math.SQRT2 * (+sv.cha || 0.15)).toFixed(3), ang: 45 }) : Object.assign({}, TDEF, { r: +sv.prad || 0.02 });
      if (!sv.die && sv.drad) sv.die = Object.assign({}, TDEF, { r: +sv.drad || 0.03 });
      for (const k of Object.keys(DEF)) if (sv[k] != null) S[k] = (typeof DEF[k] === 'object' && DEF[k] && !Array.isArray(DEF[k])) ? Object.assign({}, DEF[k], sv[k]) : sv[k];
    }
  } catch (e) { }
  let custom = null;
  try { const c = JSON.parse(localStorage.getItem(KEY + '.custom') || 'null'); if (c && c.UTS) custom = c; } catch (e) { }
  const save = () => { try { const o = {}; for (const k of Object.keys(DEF)) o[k] = S[k]; localStorage.setItem(KEY, JSON.stringify(o)); } catch (e) { } };
  const matById = (id) => (id === 'custom' && custom) ? custom : (DATA.M.find(m => m.id === id) || DATA.M.find(m => m.id === 'dp980'));
  const toolById = (id) => DATA.TOOLS.find(x => x.id === id) || DATA.TOOLS[0];
  const coatById = (id) => DATA.COATS.find(x => x.id === id) || DATA.COATS[0];
  const lubById = (id) => DATA.LUB.find(x => x.id === id) || DATA.LUB[1];
  const fmtN = MODELS.fmtN;
  const f1 = (v) => (+v).toFixed(1), f0 = (v) => Math.round(v).toLocaleString('en-US');
  const EC = { R: '#5b8def', B: '#a3afbd', F: '#e2823a', b: '#c43b2b' };

  /* ---------- form ---------- */
  function fillSelects() {
    const fams = [...new Set(DATA.M.map(m => m.fam))];
    let h = '';
    for (const f of fams) { h += `<optgroup label="${esc(f)}">` + DATA.M.filter(m => m.fam === f).map(m => `<option value="${m.id}">${esc(m.name)} · ${m.UTS} MPa</option>`).join('') + '</optgroup>'; }
    if (custom) h += `<optgroup label="Custom"><option value="custom">${esc(custom.name)} · ${custom.UTS} MPa</option></optgroup>`;
    $('#mat').innerHTML = h;
    $('#lub').innerHTML = DATA.LUB.map(l => `<option value="${l.id}">${esc(l.name)} (μ ${l.mu})</option>`).join('');
    $('#tool').innerHTML = DATA.TOOLS.map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('');
    $('#coat').innerHTML = DATA.COATS.map(c => `<option value="${c.id}">${esc(c.name)}</option>`).join('');
    const ko = Object.entries(DESIGN.KINDS).map(([k, v]) => `<option value="${k}">${v}</option>`).join('');
    $('#pK').innerHTML = ko; $('#dK').innerHTML = ko;
  }
  function segSet(id, v) { document.querySelectorAll(`#${id} button`).forEach(b => b.setAttribute('aria-pressed', b.dataset.v === v ? 'true' : 'false')); }
  function segBind(id, fn) { document.querySelectorAll(`#${id} button`).forEach(b => b.addEventListener('click', () => { segSet(id, b.dataset.v); fn(b.dataset.v); })); }
  function syncForm() {
    if (S.mat === 'custom' && !custom) S.mat = 'dp980';
    $('#mat').value = S.mat; $('#thk').value = S.t; $('#dp').value = S.dp; $('#clr').value = S.clr;
    $('#lub').value = S.lub; $('#vel').value = S.vel; $('#tool').value = S.tool; $('#coat').value = S.coat;
    segSet('mode', S.mode); segSet('qual', S.qual); segSet('vmode', S.vmode);
    $('#dpBox').style.visibility = S.mode === 'axi' ? 'visible' : 'hidden';
    for (const [w, k, v, inf] of [['punch', '#pK', '#pV', '#pInfo'], ['die', '#dK', '#dV', '#dInfo']]) {
      const T = S[w]; $(k).value = T.kind;
      const key = toolSizeKey(T.kind); $(v).disabled = !key; $(v).value = key ? T[key] : '';
      $(v).setAttribute('aria-label', `${w === 'punch' ? 'Punch' : 'Die'} ${key === 'r' ? 'edge radius' : key ? 'chamfer length' : 'edge size'}`);
      const extra = [T.land > 0 && T.relief > 0 ? `land ${T.land} mm, relief ${T.relief}°` : '', T.face > 0 && w === 'punch' ? `face ${T.face}°` : ''].filter(Boolean);
      const base = key === 'r' ? '' : key === 'cl' ? (T.kind === 'double' ? `first facet, ${(+T.ang).toFixed(0)}° + ${(+T.cl2).toFixed(2)} mm at ${(+T.ang2).toFixed(0)}°` : `chamfer length, ${(+T.ang).toFixed(0)}° from the face`) : T.kind === 'sharp' ? '5 µm corner' : DESIGN.label(T);
      $(inf).textContent = [base].concat(extra).filter(Boolean).join(' · ');
    }
    $('#clrV').textContent = `${(+S.clr).toFixed(1)} % = ${(S.clr / 100 * S.t).toFixed(3)} mm`;
    const m = matById(S.mat);
    $('#matProps').textContent = `Rp0.2 ${m.YS} · Rm ${m.UTS} MPa · A80 ${m.A} % · ε_f ${m.TFS}`;
    $('#kBase').value = S.kBase; $('#wLim').value = S.wLim;
  }
  function readForm() {
    S.mat = $('#mat').value; S.t = clampNum($('#thk').value, 0.3, 10, 2); S.dp = clampNum($('#dp').value, 0.5, 100, 10);
    S.clr = clampNum($('#clr').value, 1, 40, 10);
    for (const [w, k, v] of [['punch', '#pK', '#pV'], ['die', '#dK', '#dV']]) {
      const T = S[w], kind = $(k).value;
      if (kind !== T.kind) { const prev = T.kind; if (kind === 'custom') T.pts = DESIGN.toPoints(Object.assign({}, T, { kind: prev })); T.kind = kind; }
      const key = toolSizeKey(T.kind); if (key) T[key] = clampNum($(v).value, 0.005, 2, T[key] || 0.02);
    }
    S.lub = $('#lub').value; S.vel = clampNum($('#vel').value, 0.5, 10000, 100);
    S.tool = $('#tool').value; S.coat = $('#coat').value;
    save(); syncForm();
  }
  function clampNum(v, lo, hi, d) { const x = parseFloat(v); return isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d; }
  function toolSizeKey(kind) { return kind === 'radius' ? 'r' : (kind === 'chamfer' || kind === 'double') ? 'cl' : null; }

  /* ---------- workers ---------- */
  let wUrl = null;
  function workerUrl() { if (!wUrl) { const src = document.getElementById('solver-src').textContent; wUrl = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); } return wUrl; }
  function newWorker() { try { return new Worker(workerUrl()); } catch (e) { return null; } }
  function job(worker, msg, onProg) {
    return new Promise((res, rej) => {
      if (!worker) { // main-thread fallback
        setTimeout(() => { try { if (msg.cmd === 'life') { res(BS.lifeSim(msg.P, msg.opt, null)); return; } const R = BS.run(msg.P, null); if (msg.toolStress) { R.toolP = BS.toolStress(R, 'punch', msg.Etool, msg.nuTool); R.toolD = BS.toolStress(R, 'die', msg.Etool, msg.nuTool); } res(R); } catch (e) { rej(e); } }, 30);
        return;
      }
      worker.onmessage = (ev) => { const d = ev.data; if (d.type === 'progress') onProg && onProg(d.p, d.s); else if (d.type === 'done') res(d.R); else if (d.type === 'error') rej(new Error(d.message)); };
      worker.onerror = (e) => rej(new Error(e.message || 'worker error'));
      worker.postMessage(msg);
    });
  }
  function buildP(st, over) {
    const m = matById(st.mat), lub = lubById(st.lub), coat = coatById(st.coat), q = QUAL[st.qual] || QUAL.std;
    const P = {
      mode: st.mode, t: st.t, clr: st.clr / 100, Rp: st.dp / 2, punch: DESIGN.specOf(st.punch), die: DESIGN.specOf(st.die),
      mat: MODELS.solverMat(m), frac: { model: 'CL', ef: m.TFS }, mu: lub.mu * coat.muF, thermal: 'coupled', vReal: st.vel,
      nT: q.nT, steps: q.steps, nFrames: q.nFrames
    };
    return Object.assign(P, over || {});
  }

  /* ---------- run ---------- */
  let mainW = null, R = null, runId = 0, D = null;
  async function run() {
    readForm();
    const id = ++runId;
    if (mainW) mainW.terminate();
    mainW = newWorker();
    const tool = toolById(S.tool);
    $('#run').disabled = true; $('#busy').classList.add('on'); $('#busyT').textContent = 'Simulating the cut'; $('#busyP').style.width = '0%';
    const t0 = performance.now();
    const P = buildP(S);
    const snap = JSON.parse(JSON.stringify(S));
    try {
      const res = await job(mainW, { cmd: 'run', id, P, toolStress: true, Etool: tool.E, nuTool: tool.nu, alt: 0.08 }, (p, s) => {
        if (id !== runId) return;
        $('#busyP').style.width = Math.round(100 * p) + '%';
        $('#busyS').textContent = `stroke ${s.toFixed(3)} mm · ${((performance.now() - t0) / 1000).toFixed(1)} s`;
      });
      if (id !== runId) return;
      R = res; R.input = snap;
      post();
    } catch (e) {
      $('#busyT').textContent = 'Simulation failed'; $('#busyS').textContent = String(e.message || e).slice(0, 160);
      $('#run').disabled = false; return;
    }
    $('#busy').classList.remove('on'); $('#run').disabled = false;
    $('#runHint').textContent = `Last run: ${R.numerics.cpu.toFixed(1)} s, ${R.mesh.ne.toLocaleString('en-US')} elements, ${R.numerics.steps.toLocaleString('en-US')} time steps.`;
  }

  /* ---------- derived results ---------- */
  function derive(Rr, st) {
    const m = matById(st.mat), tool = toolById(st.tool), coat = coatById(st.coat), lub = lubById(st.lub);
    const opt = { Kbase: S.kBase, wlim: S.wLim, kcal: S.kcal };
    const life = MODELS.wearLife(Rr, tool, coat, lub, opt);
    const chip = MODELS.chipping(Rr.toolP, tool);
    const sum = MODELS.summary(Rr, m, { mu: lub.mu * coat.muF });
    const chk = MODELS.punchChecks(Rr, tool, st.t);
    // burr: edge-rounding model (the FE mesh does not resolve burrs much smaller than one element)
    const kb = S.life.kb, rP = MODELS.edgeRadius(Rr.tools.punch.spec, Rr.t) || 0.005, rD = MODELS.edgeRadius(Rr.tools.die.spec, Rr.t) || 0.005;
    const burr = { hole: kb * rD, blank: kb * rP, rP, rD };
    return { m, tool, coat, lub, life, chip, sum, chk, burr };
  }
  function post() {
    D = derive(R, R.input);
    viewerSet();
    renderKpis(); renderResults(); renderAdvisor(); renderLife();
  }

  /* ---------- KPIs ---------- */
  function renderKpis() {
    const { m, life, chip, sum } = D, axi = R.mode === 'axi';
    const kf = $('#kForce');
    if (axi) { kf.querySelector('.v').textContent = `${f1(R.Fmax / 1000)} kN`; kf.querySelector('.s').textContent = `Handbook 0.8·Rm·L·t = ${f1(sum.handbook / 1000)} kN · FE = ${sum.ratio.toFixed(2)}·Rm·L·t`; }
    else { kf.querySelector('.v').textContent = `${f0(R.Fmax)} N/mm`; kf.querySelector('.s').textContent = `per mm of cut line · handbook ${f0(sum.handbook)} N/mm · FE = ${sum.ratio.toFixed(2)}·Rm·t`; }
    const e = R.edgeStrip;
    const ke = $('#kEdge');
    if (e) {
      const parts = [['R', 'Rollover', e.rollover], ['B', 'Burnish', e.burnish], ['F', 'Fracture', e.fracture], ['b', 'Burr', D.burr.hole / R.t]];
      const tot = parts.reduce((s, p) => s + p[2], 0) || 1;
      ke.querySelector('.edgebar').innerHTML = parts.map(p => `<i style="width:${(100 * p[2] / tot).toFixed(1)}%;background:${EC[p[0]]}" title="${p[1]}"></i>`).join('');
      ke.querySelector('.ekey').innerHTML = parts.map(p => `<span><b style="background:${EC[p[0]]}"></b>${p[1]} ${(100 * p[2]).toFixed(0)} %</span>`).join('');
    } else { ke.querySelector('.edgebar').innerHTML = ''; ke.querySelector('.ekey').textContent = 'No complete separation in the simulated stroke.'; }
    const kl = $('#kLife');
    const lx = LIFE && LIFE.key === lifeKey(S) ? lifeCalc() : null;
    if (lx && isFinite(lx.ev.Ng)) {
      kl.querySelector('.k').textContent = `Tool life, ${lx.ev.gov === 'burr' ? 'burr' : 'wear'}-limited`;
      kl.querySelector('.v').textContent = (lx.ev.capped ? '> ' : '') + fmtN(lx.ev.Ng);
      kl.querySelector('.s').innerHTML = `strokes per regrind (${lx.ev.gov === 'burr' ? 'burr' : 'wear'} limit) · tool-life study${lx.pr ? ` · ${fmtN(Math.min(lx.pr.lifeP, lx.pr.lifeD))} until replacement` : ''} · <a href="#life">details</a>`;
    } else {
      kl.querySelector('.k').textContent = 'Tool life, wear-limited';
      kl.querySelector('.v').textContent = fmtN(life.N);
      const where = (life.limiting === 'punch' ? life.punch.at : life.die.at);
      kl.querySelector('.s').innerHTML = `strokes to ${Math.round(S.wLim * 1000)} µm wear · ${life.limiting} ${where > 0.02 ? 'flank' : where < -0.02 ? 'face' : 'edge'}${S.kcal !== 1 ? ' · calibrated' : ''} · <a href="#life">run the tool-life study</a>`;
    }
    const kc = $('#kChip');
    kc.classList.remove('risk', 'good');
    if (chip) {
      const idx = Math.max(chip.plastic, chip.chip);
      kc.querySelector('.v').textContent = `${idx.toFixed(2)} ×`;
      kc.querySelector('.s').textContent = `of tool limit · σvM ${f0(chip.vm)} MPa vs Rc0.2 ${D.tool.Rc} · σ₁ ${f0(chip.s1)} vs ${f0(chip.sFat)} MPa`;
      kc.classList.add(idx > 1 ? 'risk' : 'good');
    } else { kc.querySelector('.v').textContent = '–'; kc.querySelector('.s').textContent = 'tool stress not available'; }
    const h = R.hist;
    CH.line($('#fMini'), { series: [{ x: h.s, y: h.F.map(v => axi ? v / 1000 : v), color: 'var(--blue)', w: 2, area: true }], xl: 'Punch stroke (mm)', yl: axi ? 'kN' : 'N/mm', xmin: 0, marks: R.sepStroke > 0 ? [{ x: R.sepStroke, label: 'separation' }] : [], aria: 'Force versus stroke' });
  }

  function gradStops() { const st = []; for (let i = 0; i <= 10; i++) { const c = VIEW.cmap(i / 10).map(v => Math.round(v * 255)); st.push(`rgb(${c}) ${i * 10}%`); } return st; }
  const smooth = (y) => y.map((v, i) => { const a = y[i - 1] == null ? v : y[i - 1], b = y[i + 1] == null ? v : y[i + 1]; return 0.25 * a + 0.5 * v + 0.25 * b; });
  /* ---------- viewer ---------- */
  let V3 = null, V2 = null, playing = 0;
  function viewerInit() {
    V3 = new VIEW.Viewer($('#c3'));
    V2 = new VIEW.Section($('#c2'));
    if (!V3.ok) { S.vmode = '2d'; segSet('vmode', '2d'); $('#vmode button[data-v="3d"]').disabled = true; }
    const fl = Object.entries(VIEW.FIELDS);
    $('#fields').innerHTML = fl.map(([k, f]) => `<button type="button" class="chip" data-f="${k}" aria-pressed="${k === S.field}" title="${esc(f.name)}">${esc(f.short)}</button>`).join('');
    $('#fieldSel').innerHTML = fl.map(([k, f]) => `<option value="${k}">${esc(f.name)}</option>`).join('');
    $('#fieldSel').value = S.field;
    document.querySelectorAll('#fields .chip').forEach(b => b.addEventListener('click', () => setField(b.dataset.f)));
    $('#fieldSel').addEventListener('change', (e) => setField(e.target.value));
    segBind('vmode', (v) => { S.vmode = v; save(); showMode(); });
    segBind('vview', (v) => { if (S.vmode === '3d') V3.setView(v); else V2.fit(); });
    $('#frame').addEventListener('input', (e) => setFrame(+e.target.value));
    $('#play').addEventListener('click', togglePlay);
    $('#tTools').addEventListener('change', (e) => V3.setTools(e.target.checked));
    $('#tLines').addEventListener('change', (e) => { V3.setLines(e.target.checked); V2.lines = e.target.checked; V2.draw(); });
    $('#tWear').addEventListener('change', () => applyWearMap());
    $('#span').addEventListener('change', (e) => V3.setSpan(+e.target.value));
    const ro = new ResizeObserver(() => { V3.resize(); if (S.vmode === '2d') V2.draw(); });
    ro.observe($('#vfig'));
    showMode();
  }
  function showMode() {
    const is3 = S.vmode === '3d' && V3.ok;
    $('#c3').style.display = is3 ? 'block' : 'none'; $('#c2').style.display = is3 ? 'none' : 'block';
    if (is3) V3.resize(); else if (R) { V2.fit(); }
    document.querySelectorAll('.vctl .tg').forEach((x, i) => { if (i !== 2) x.style.opacity = is3 ? 1 : 0.45; });
  }
  function setField(f) {
    S.field = f; save();
    document.querySelectorAll('#fields .chip').forEach(b => b.setAttribute('aria-pressed', b.dataset.f === f ? 'true' : 'false'));
    $('#fieldSel').value = f;
    if (!R) return;
    V3.setField(f); V2.field = f; V2.draw(); legend();
  }
  function setFrame(i) {
    if (!R) return;
    V3.setFrame(i); V2.frame = Math.min(i, R.frames.length - 1); V2.draw();
    $('#frame').value = i; hud();
  }
  function togglePlay() {
    if (!R) return;
    if (playing) { clearInterval(playing); playing = 0; $('#play').textContent = '▶'; return; }
    let i = +$('#frame').value; if (i >= R.frames.length - 1) i = 0;
    $('#play').textContent = '❚❚';
    playing = setInterval(() => { i++; if (i >= R.frames.length) { clearInterval(playing); playing = 0; $('#play').textContent = '▶'; return; } setFrame(i); }, 90);
  }
  function hud() {
    const fr = R.frames[+$('#frame').value] || R.frames[R.frames.length - 1];
    const axi = R.mode === 'axi';
    $('#hud').innerHTML = `${fr.stroke.toFixed(3)} mm<small>stroke · ${(100 * fr.stroke / R.t).toFixed(0)} % of t · F ${axi ? f1(fr.F / 1000) + ' kN' : f0(fr.F) + ' N/mm'}</small>`;
  }
  function legend() {
    const f = VIEW.FIELDS[S.field], rg = V3.rng ? V3.rng[S.field] : VIEW.ranges(R)[S.field];
    const stops = gradStops();
    const fm = (v) => (+v).toFixed(f.fmt);
    $('#legend').innerHTML = `<div>${esc(f.name)}${f.unit ? ' (' + f.unit + ')' : ''}</div><div class="bar" style="background:linear-gradient(90deg,${stops.join(',')})"></div><div class="ends num"><span>${fm(rg[0])}</span><span>${fm((rg[0] + rg[1]) / 2)}</span><span>${fm(rg[1])}</span></div>`;
  }
  function applyWearMap() {
    if (!R || !V3.ok) return;
    const on = $('#tWear').checked;
    if (!on) { V3.setToolMap(null); legend(); return; }
    const L = D.life, s = R.bins.s;
    const wp = D.coat.th ? L.punch.wCo : L.punch.wSub, wd = D.coat.th ? L.die.wCo : L.die.wSub;
    const mx = Math.max(...wp, ...wd) || 1;
    const lookup = (arr, sv) => { const i = Math.floor((sv - (s[0] - R.bins.hb / 2)) / R.bins.hb); return i < 0 || i >= arr.length ? 0 : arr[i] / mx; };
    V3.setToolMap((tag, sv) => tag === 'punch' ? lookup(wp, sv) : tag === 'die' ? lookup(wd, sv) : null);
 const stops = gradStops();
    $('#legend').innerHTML += `<div style="margin-top:8px">Tool wear per 10 000 strokes (µm)</div><div class="bar" style="background:linear-gradient(90deg,${stops.join(',')})"></div><div class="ends num"><span>0</span><span>${(mx * 1e4 * 1000).toFixed(2)}</span></div>`;
  }
  function viewerSet() {
    $('#frame').max = R.frames.length - 1; $('#frame').value = R.frames.length - 1;
    V3.setResult(R); V3.setField(S.field);
    V2.setResult(R); V2.field = S.field;
    if (S.vmode === '2d') V2.fit();
    legend(); hud();
    if ($('#tWear').checked) applyWearMap();
  }

  /* ---------- results section ---------- */
  function renderResults() {
    const axi = R.mode === 'axi', m = D.m, st = R.input;
    $('#resTitle').textContent = `${m.name}, ${st.t} mm, ${axi ? 'Ø' + st.dp + ' mm hole' : 'straight cut'}, ${st.clr} % clearance`;
    const e = R.edgeStrip;
    $('#resLede').textContent = R.separated
      ? `Separation after ${(100 * R.sepStroke / R.t).toFixed(0)} % of the thickness. Peak force ${axi ? f1(R.Fmax / 1000) + ' kN' : f0(R.Fmax) + ' N/mm'} at ${R.sFmax.toFixed(2)} mm stroke; shear-zone temperature up to ${R.Tmax.toFixed(0)} °C at ${st.vel} mm/s.`
      : 'The cut did not fully separate within the simulated stroke; increase the stroke or check the fracture strain.';
    drawForce(); drawLoad(); drawToolStress(); drawEdge(); drawNum();
  }
  function drawForce() {
    const axi = R.mode === 'axi', h = R.hist, sc = axi ? 1e-3 : 1;
    const series = [{ x: h.s, y: h.F.map(v => v * sc), color: 'var(--blue)', w: 2.2, label: 'flat punch' }];
    const k = $('#shK').value, a = parseFloat($('#shA').value) || 0;
    const sh = MODELS.shearCurve(R, k, a);
    if (sh) { series.push({ x: sh.u, y: sh.F.map(v => v * sc), color: 'var(--hot)', w: 2, dash: '6 4', label: `${k === 'roof' ? 'rooftop' : 'single'} ${a}°` }); $('#shOut').textContent = `Peak ${axi ? f1(sh.peak / 1000) + ' kN' : f0(sh.peak) + ' N per 50 mm'} (−${(100 * sh.reduction).toFixed(0)} %), cut spread over ${sh.stroke.toFixed(2)} mm`; }
    else $('#shOut').textContent = '';
    const marks = [];
    if (R.crackP > 0) marks.push({ x: R.crackP, label: 'crack at punch' });
    if (R.sepStroke > 0) marks.push({ x: R.sepStroke, label: 'separation' });
    CH.line($('#fForce'), { series, xl: 'Punch stroke (mm)', yl: axi ? 'Punch force (kN)' : (sh ? 'N/mm (flat) · N/50 mm (shear)' : 'Force (N/mm)'), xmin: 0, marks, aria: 'Force-stroke curve' });
  }
  let ldTool = 'punch', ldQ = 'p', tsTool = 'punch', tsF = 'vm';
  function drawLoad() {
    const b = R.bins, s = b.s;
    const isP = ldTool === 'punch';
    let y, yl;
    if (ldQ === 'p') { y = isP ? b.pmaxP : b.pmaxD; yl = 'Peak contact pressure (MPa)'; }
    else { const L = isP ? D.life.punch : D.life.die; y = (D.coat.th ? L.wCo : L.wSub).map(v => v * 1e4 * 1000); yl = 'Wear per 10 000 strokes (µm)'; }
    const ys = smooth(Array.from(y)), xs = Array.from(s);
    CH.line($('#fLoad'), { series: [{ x: xs, y: ys, color: isP ? 'var(--blue)' : 'var(--hot)', w: 2.2, area: true }], xl: 's along profile (mm): face ← edge → flank', yl, marks: [{ x: 0, label: 'edge' }], aria: 'Tool loading profile' });
  }
  function drawToolStress() {
    const ts = tsTool === 'punch' ? R.toolP : R.toolD;
    const c = $('#cTool'), g = c.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2), w = c.clientWidth, h = c.clientHeight;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    if (!ts) { g.fillStyle = '#ccd'; g.fillText('Not available', 20, 30); return; }
    const vals = tsF === 'vm' ? ts.vm : ts.s1;
    // zoom on the edge region: |local| < 0.5 t
    const zone = Math.max(0.32 * R.t, 6 * Math.max(0.005, ts.edgeR));
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < ts.ntri; k++) { const a = ts.conn[3 * k]; if (Math.hypot(ts.LX[a], ts.LY[a]) > zone * 1.4) continue; lo = Math.min(lo, vals[k]); hi = Math.max(hi, vals[k]); }
    if (tsF === 'vm') lo = 0;
    const s = Math.min(w * 0.65, h * 0.75) / zone;
    const flip = tsTool === 'die' ? -1 : 1;
    const X = (lx) => w * 0.7 + lx * s, Y = (ly) => h * 0.8 - ly * s;
    for (let k = 0; k < ts.ntri; k++) {
      const a = ts.conn[3 * k], b2 = ts.conn[3 * k + 1], d = ts.conn[3 * k + 2];
      const u = Math.max(0, Math.min(1, (vals[k] - lo) / (hi - lo || 1))), col = VIEW.cmap(u);
      g.fillStyle = `rgb(${col[0] * 255 | 0},${col[1] * 255 | 0},${col[2] * 255 | 0})`;
      g.beginPath(); g.moveTo(X(ts.LX[a]), Y(ts.LY[a])); g.lineTo(X(ts.LX[b2]), Y(ts.LY[b2])); g.lineTo(X(ts.LX[d]), Y(ts.LY[d])); g.closePath(); g.fill();
    }
    g.fillStyle = 'rgba(230,236,243,0.9)'; g.font = '13px Inter, sans-serif';
    g.fillText(tsTool === 'punch' ? 'Punch tip: face at the bottom, flank on the right' : 'Die edge, drawn in the punch orientation', 12, h - 12);
    const stops = gradStops();
    $('#tsLeg').innerHTML = `<div>${tsF === 'vm' ? 'von Mises' : 'Max. principal'} stress (MPa)</div><div class="bar" style="background:linear-gradient(90deg,${stops.join(',')})"></div><div class="ends num"><span>${f0(lo)}</span><span>${f0(hi)}</span></div>`;
    $('#tsNote').textContent = `Peak von Mises ${f0(ts.vmMax)} MPa, peak tension ${f0(ts.s1Max)} MPa at the ${tsTool}; edge radius in the stress model ${(Math.max(0.005, ts.edgeR) * 1000).toFixed(0)} µm. Loads applied: ${R.mode === 'axi' ? f1(Math.abs(ts.Fapplied) / 1000) + ' kN' : f0(Math.abs(ts.Fapplied)) + ' N/mm'}.`;
  }
  function drawEdge() {
    const el = $('#edgeDraw'), es = R.edgeStrip, eg = R.edgeSlug, t = R.t;
    if (!es) { el.innerHTML = '<p class="mute">No separated edge.</p>'; $('#edgeTab').innerHTML = ''; return; }
    const W = el.clientWidth || 400, H = el.clientHeight || 230;
    // true FE geometry of both cut edges (x from the punch flank), drawn side by side at the same scale
    const panel = (e, x0, w, title, side) => {
      if (!e || !e.wall || e.wall.length < 3) return `<text x="${x0 + 6}" y="16" class="al">${esc(title)}: no edge path</text>`;
      const dyS = side === 'hole' ? 0 : -(e.yB || 0);
      const P = e.wall.map(p => [p[0], p[1] + dyS]), xs = P.map(p => p[0]), ys = P.map(p => p[1]);
      const yl = Math.min(-0.15 * t, ...ys), yh = Math.max(1.05 * t, ...ys);
      const sc = Math.min((H - 36) / (yh - yl), w / (1.5 * t)), ex = 3; // horizontal scale exaggerated x3
      const wx = (side === 'hole' ? Math.min(...xs) : Math.max(...xs)), xm = wx + (side === 'hole' ? 1 : -1) * 0.5 * w / (sc * ex) - (side === 'hole' ? 0.06 : -0.06) * w / (sc * ex);
      const X = (v) => x0 + w / 2 + (v - xm) * sc * ex, Y = (v) => H - 14 - (v - yl) * sc;
      let s = `<text x="${x0 + 4}" y="14" class="al" style="font-weight:600">${esc(title)}</text>`;
      // sheet surfaces, tool flank lines
      s += `<line x1="${x0}" x2="${x0 + w}" y1="${Y(0)}" y2="${Y(0)}" stroke="var(--line)" stroke-dasharray="4 3"/><line x1="${x0}" x2="${x0 + w}" y1="${Y(t)}" y2="${Y(t)}" stroke="var(--line)" stroke-dasharray="4 3"/>`;
      s += `<line x1="${X(0)}" x2="${X(0)}" y1="${Y(yh)}" y2="${Y(yl)}" stroke="var(--mute)" stroke-dasharray="2 3" opacity="0.6"/><line x1="${X(R.c)}" x2="${X(R.c)}" y1="${Y(yh)}" y2="${Y(yl)}" stroke="var(--mute)" stroke-dasharray="2 3" opacity="0.6"/>`;
      // material polygon: close away from the edge
      const farX = side === 'hole' ? xm + 0.6 * w / (sc * ex) : xm - 0.6 * w / (sc * ex);
      let d = P.map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`).join('');
      d += `L${X(farX).toFixed(1)} ${Y(P[P.length - 1][1]).toFixed(1)}L${X(farX).toFixed(1)} ${Y(P[0][1]).toFixed(1)}Z`;
      s += `<path d="${d}" fill="color-mix(in srgb, var(--blue) 14%, transparent)" stroke="var(--ink)" stroke-width="1.4" stroke-linejoin="round"/>`;
      // zone bands along the wall (heights from the measurement)
      const dir = side === 'hole' ? -1 : 1;
      const zs = [['R', e.rollover], ['B', e.burnish], ['F', e.fracture]];
      let y0 = side === 'hole' ? t : 0;
      const bx = side === 'hole' ? x0 + w - 12 : x0 + 4;
      for (const [k, v] of zs) { const y1 = y0 + dir * v * t; s += `<rect x="${bx}" y="${Math.min(Y(y0), Y(y1))}" width="8" height="${Math.abs(Y(y1) - Y(y0))}" fill="${EC[k]}"/>`; y0 = y1; }
      return s;
    };
    const w2 = W / 2 - 8;
    el.innerHTML = `<svg width="${W}" height="${H}" role="img" aria-label="Cut edge profiles from the FE result"><defs><clipPath id="ecl0"><rect x="0" y="0" width="${w2}" height="${H}"/></clipPath><clipPath id="ecl1"><rect x="${W / 2 + 8}" y="0" width="${w2}" height="${H}"/></clipPath></defs><g clip-path="url(#ecl0)">${panel(es, 0, w2, 'Hole wall (strip side)', 'hole')}</g><g clip-path="url(#ecl1)">${panel(eg, W / 2 + 8, w2, 'Slug / blank edge', 'slug')}</g></svg>`;
    const mm = (v) => (v * t).toFixed(3) + ' mm';
    const pc = (v) => (100 * v).toFixed(0) + ' %';
    const hMesh = t / R.mesh.ny;
    const row = (lab, a, b, key) => `<tr><td>${key ? `<b style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${EC[key]};margin-right:6px"></b>` : ''}${lab}</td><td class="n">${a}</td><td class="n">${b}</td></tr>`;
    $('#edgeTab').innerHTML = `<thead><tr><th></th><th class="n">Hole</th><th class="n">Slug / blank</th></tr></thead><tbody>` +
      row('Rollover height', `${mm(es.rollover)} · ${pc(es.rollover)}`, eg ? `${mm(eg.rollover)} · ${pc(eg.rollover)}` : '–', 'R') +
      row('Rollover width', es.rollW != null ? mm(es.rollW) : '–', eg && eg.rollW != null ? mm(eg.rollW) : '–') +
      row('Burnish', `${mm(es.burnish)} · ${pc(es.burnish)}`, eg ? `${mm(eg.burnish)} · ${pc(eg.burnish)}` : '–', 'B') +
      row('Fracture', `${mm(es.fracture)} · ${pc(es.fracture)}`, eg ? `${mm(eg.fracture)} · ${pc(eg.fracture)}` : '–', 'F') +
      row('Fracture surface angle', es.fracAng != null ? es.fracAng.toFixed(1) + '°' : '–', eg && eg.fracAng != null ? eg.fracAng.toFixed(1) + '°' : '–') +
      row('Burr (edge-rounding model)', `${(D.burr.hole * 1000).toFixed(0)} µm`, `${(D.burr.blank * 1000).toFixed(0)} µm`, 'b') +
      row(`Burr in the FE mesh (±${Math.round(hMesh * 1000)} µm)`, `${(es.burr * t * 1000).toFixed(0)} µm`, eg ? `${(eg.burr * t * 1000).toFixed(0)} µm` : '–') +
      row('Shear-affected zone (εp &gt; 0.2)', mm(es.saz), eg ? mm(eg.saz) : '–') +
      row('Mean plastic strain within 0.1 t', es.edgeEps.toFixed(2), eg ? eg.edgeEps.toFixed(2) : '–') + '</tbody>';
  }
  function drawNum() {
    const n = R.numerics, ms = R.mesh;
    const rows = [
      ['Model', R.mode === 'axi' ? `Axisymmetric, round punch${R.inner === 'ring' ? ' (slug modelled as a 3 t annulus)' : ''}` : 'Plane strain, straight cut (symmetric slot 4 t)'],
      ['Mesh', `${ms.ne.toLocaleString('en-US')} crossed triangles, ${ms.nN.toLocaleString('en-US')} nodes, ${ms.ny} through thickness`],
      ['Smallest element size', `${(ms.Lmin * 1000).toFixed(1)} µm`],
      ['Time steps', `${n.steps.toLocaleString('en-US')} (Δt ${(n.dt * 1e9).toFixed(1)} ns of simulation time)`],
      ['Mass scaling', `×${n.massScale.toExponential(1)}; punch speed / scaled wave speed ${n.qsRatio.toFixed(3)}`],
      ['Kinetic / internal energy', `${(100 * R.KEratio).toFixed(1)} % ${R.KEratio < 0.05 ? '(quasi-static)' : R.KEratio < 0.1 ? '(acceptable)' : '(dynamic effects: use a finer setting)'}`],
      ['Fracture', `${n.deleted} elements deleted (${n.distDeleted} for distortion), ${n.splits} node releases`],
      ['Thermal', n.heatOn ? (n.conductOn ? `coupled conduction, ${n.thSub} sub-steps` : 'adiabatic') : 'isothermal'],
      ['CPU time', `${n.cpu.toFixed(1)} s in your browser`]
    ];
    if (R.warnings.length) rows.push(['Warnings', R.warnings.join(' ')]);
    $('#numTab').innerHTML = '<tbody>' + rows.map(r => `<tr><th style="width:34%">${esc(r[0])}</th><td>${esc(r[1])}</td></tr>`).join('') + '</tbody>';
  }

  /* ---------- tool designer ---------- */
  let designer = null;
  function initDesigner() {
    const cv = $('#dCan');
    const gc = () => ({ t: S.t, c: S.clr / 100 * S.t, punch: S.punch, die: S.die, which: S.dTool });
    const ed = new DESIGN.Editor(cv, {
      get: gc,
      change: (which, T, live) => { S[which] = T; if (!live) { save(); syncForm(); renderPar(); } else liveTable(); ed.draw(); summary(); },
      select: () => renderPar()
    });
    ed.view = S.dView;
    const fld = (id, lab, key, unit, min, max) => `<div class="f"><label for="${id}">${lab}</label><div class="unit"><input id="${id}" data-k="${key}" type="number" step="any" min="${min}" max="${max}"><span>${unit}</span></div></div>`;
    function renderPar() {
      const T = S[S.dTool], el = $('#dPar');
      let h = '';
      if (T.kind === 'sharp') h = '<p class="hint" style="margin:0">Sharp edge: 5 µm corner radius, the smallest the FE contact resolves. New ground edges are typically 5–20 µm.</p>';
      else if (T.kind === 'radius') h = `<div class="row3">${fld('dpR', 'Radius', 'r', 'mm', 0.005, 2)}</div>`;
      else if (T.kind === 'chamfer') h = `<div class="row3">${fld('dpL', 'Length', 'cl', 'mm', 0.005, 2)}${fld('dpA', 'Angle to face', 'ang', '°', 5, 85)}${fld('dpC', 'Corner radius', 'rc', 'mm', 0.005, 1)}</div>`;
      else if (T.kind === 'double') h = `<div class="row3">${fld('dpL', 'First facet', 'cl', 'mm', 0.005, 2)}${fld('dpA', 'Angle to face', 'ang', '°', 3, 85)}${fld('dpC', 'Corner radii', 'rc', 'mm', 0.005, 1)}${fld('dpL2', 'Second facet', 'cl2', 'mm', 0.005, 2)}${fld('dpA2', 'Angle to face', 'ang2', '°', 5, 88)}</div>`;
      else {
        const pts = T.pts || [];
        h = `<table class="vtab num"><thead><tr><th>#</th><th class="n">a: from flank (mm)</th><th class="n">b: from face (mm)</th><th class="n">corner r (mm)</th></tr></thead><tbody>` +
          pts.map((p, i) => `<tr data-i="${i}" class="${i === ed.sel ? 'sel' : ''}"><td>${i + 1}</td><td><input type="number" step="any" data-i="${i}" data-c="0" value="${(-p[0]).toFixed(3)}" ${i === pts.length - 1 ? 'disabled' : ''} aria-label="Point ${i + 1} distance from flank line"></td><td><input type="number" step="any" data-i="${i}" data-c="1" value="${p[1].toFixed(3)}" ${i === 0 ? 'disabled' : ''} aria-label="Point ${i + 1} distance from face line"></td><td><input type="number" step="any" min="0.005" data-i="${i}" data-c="2" value="${p[2].toFixed(3)}" aria-label="Point ${i + 1} corner radius"></td></tr>`).join('') +
          `</tbody></table><div class="ctl"><button class="btn" type="button" id="dAdd">Add point</button><button class="btn" type="button" id="dDel" ${pts.length <= 1 || ed.sel < 0 ? 'disabled' : ''}>Delete point ${ed.sel >= 0 ? ed.sel + 1 : ''}</button></div>` +
          `<p class="hint">Point 1 sits on the face line, the last point on the flank line. Drag points on the canvas, double-click to add one.</p>`;
      }
      el.innerHTML = h;
      el.querySelectorAll('input[data-k]').forEach(inp => {
        inp.value = T[inp.dataset.k];
        inp.addEventListener('change', () => { const lo = +inp.min, hi = +inp.max; T[inp.dataset.k] = clampNum(inp.value, lo, hi, T[inp.dataset.k]); inp.value = T[inp.dataset.k]; commit(); });
      });
      el.querySelectorAll('input[data-i]').forEach(inp => inp.addEventListener('change', () => {
        const i = +inp.dataset.i, c = +inp.dataset.c, pts = T.pts.map(p => p.slice());
        let v = clampNum(inp.value, 0, 5, 0); if (c === 0) v = -v; if (c === 2) v = Math.max(0.005, v);
        pts[i][c] = +v.toFixed(4); if (pts.length === 1) { pts[0][0] = 0; pts[0][1] = 0; } pts[0][1] = 0; pts[pts.length - 1][0] = 0;
        T.pts = pts; ed.sel = i; commit();
      }));
      el.querySelectorAll('tr[data-i]').forEach(tr => tr.addEventListener('click', (e) => { if (e.target.tagName === 'INPUT') return; ed.sel = +tr.dataset.i; renderPar(); ed.draw(); }));
      const add = $('#dAdd'), del = $('#dDel');
      if (add) add.addEventListener('click', () => ed.addAfterSel());
      if (del) del.addEventListener('click', () => ed.removeSel());
      segSet('dKind', T.kind); segSet('dTool', S.dTool); segSet('dView', ed.view);
      $('#dLand').value = T.land || 0; $('#dRel').value = T.relief || 0; $('#dFace').value = T.face || 0;
      $('#dFaceBox').style.visibility = S.dTool === 'punch' ? 'visible' : 'hidden';
    }
    function liveTable() { // update the numbers while dragging without rebuilding the inputs
      const T = S[S.dTool]; if (T.kind !== 'custom') return;
      document.querySelectorAll('#dPar input[data-i]').forEach(inp => { const p = T.pts[+inp.dataset.i]; if (!p) return; const c = +inp.dataset.c; inp.value = (c === 0 ? -p[0] : p[c]).toFixed(3); });
    }
    function summary() {
      const T = S[S.dTool], inf = DESIGN.info(T, S.t, S.clr / 100 * S.t);
      $('#dSum').innerHTML = `${S.dTool === 'punch' ? 'Punch' : 'Die'}: ${esc(DESIGN.label(T))}. Edge zone ${(inf.ext * 1000).toFixed(0)} µm${inf.rEq ? `, equivalent radius ${(inf.rEq * 1000).toFixed(0)} µm` : ''}, smallest fillet ${(Math.max(0.005, inf.rfil) * 1000).toFixed(0)} µm.` +
        inf.warn.map(w => `<span class="warn" style="display:block">${esc(w)}</span>`).join('');
    }
    function commit() { save(); syncForm(); renderPar(); ed.draw(); summary(); }
    segBind('dTool', (v) => { S.dTool = v; ed.sel = -1; save(); renderPar(); ed.draw(); summary(); });
    segBind('dView', (v) => { ed.view = v; S.dView = v; save(); ed.draw(); });
    segBind('dKind', (v) => {
      const T = S[S.dTool];
      if (v === 'custom' && T.kind !== 'custom') T.pts = DESIGN.toPoints(T);
      T.kind = v; ed.sel = -1; commit();
    });
    [['#dLand', 'land', 0, 20], ['#dRel', 'relief', 0, 15], ['#dFace', 'face', 0, 20]].forEach(([id, k, lo, hi]) => $(id).addEventListener('change', () => { const T = S[S.dTool]; T[k] = clampNum($(id).value, lo, hi, 0); commit(); }));
    $('#dRun').addEventListener('click', () => { location.hash = '#simulate'; run(); });
    $('#dCopy').addEventListener('click', () => copy(JSON.stringify({ punch: DESIGN.specOf(S.punch), die: DESIGN.specOf(S.die) }, null, 1), 'Profiles copied as JSON.', '#dMsg'));
    $('#dPaste').addEventListener('click', async () => {
      let txt = '';
      try { txt = await navigator.clipboard.readText(); } catch (e) { }
      if (!txt) { $('#dMsg').textContent = 'Clipboard not readable here. Allow clipboard access, or paste into the field that follows.'; showPasteBox(); return; }
      applyPaste(txt);
    });
    function showPasteBox() {
      if ($('#dPasteBox')) return;
      const d = document.createElement('div'); d.id = 'dPasteBox'; d.className = 'f'; d.style.marginTop = '8px';
      d.innerHTML = '<label for="dPasteT">Profile JSON</label><textarea id="dPasteT" placeholder=\'{"punch":{"kind":"radius","r":0.05},"die":{...}}\'></textarea><div class="ctl"><button class="btn" type="button" id="dPasteGo">Load profiles</button></div>';
      $('#dMsg').after(d); $('#dPasteGo').addEventListener('click', () => applyPaste($('#dPasteT').value));
    }
    function applyPaste(txt) {
      try {
        const o = JSON.parse(txt), fix = (sp, def) => { if (!sp || !DESIGN.KINDS[sp.kind]) return null; return Object.assign({}, def, sp, sp.kind === 'custom' ? { pts: (sp.pts || []).map(p => [Math.min(0, +p[0] || 0), Math.max(0, +p[1] || 0), Math.max(0.005, +p[2] || 0.005)]) } : {}); };
        const p = fix(o.punch, S.punch), d = fix(o.die, S.die);
        if (!p && !d) throw new Error('no profiles');
        if (p) S.punch = p; if (d) S.die = d; commit(); $('#dMsg').textContent = 'Profiles loaded.';
        const b = $('#dPasteBox'); if (b) b.remove();
      } catch (e) { $('#dMsg').textContent = 'Not a profile JSON (expected {"punch": {...}, "die": {...}}).'; }
    }
    renderPar(); summary(); ed.draw();
    designer = { refresh: () => { renderPar(); summary(); ed.draw(); }, ed };
  }

  /* ---------- tool life and production ---------- */
  let LIFE = null, lifeBusy = false, lifeW = null, wornTool = 'punch';
  const lifeKey = (st) => JSON.stringify([st.mat, st.mat === 'custom' ? custom : 0, st.t, st.dp, st.mode, st.clr, DESIGN.specOf(st.punch), DESIGN.specOf(st.die), st.lub, st.coat && coatById(st.coat).muF, st.vel, st.qual]);
  const autoDmax = (t) => Math.round(Math.min(0.3, Math.max(0.04, 0.06 * t)) * 200) / 200;
  const burrLim = () => S.life.burrLim > 0 ? S.life.burrLim : Math.round(0.1 * S.t * 1000) / 1000;
  function lifeSyncForm() {
    segSet('lPart', S.life.part); segSet('lWornT', wornTool);
    $('#lBurr').value = burrLim(); $('#lWear').value = S.wLim; $('#lKb').value = S.life.kb; $('#lDmax').value = S.life.dMax > 0 ? S.life.dMax : autoDmax(S.t);
    const P = S.prod; [['#pSpm', 'spm'], ['#pOee', 'oee'], ['#pPps', 'pps'], ['#pHday', 'hday'], ['#pAllP', 'allowP'], ['#pAllD', 'allowD'], ['#pExtra', 'extra'], ['#pDown', 'down'], ['#pCP', 'cP'], ['#pCD', 'cD'], ['#pCR', 'cR'], ['#pCH', 'cH']].forEach(([id, k]) => { $(id).value = P[k]; });
  }
  function initLife() {
    lifeSyncForm();
    segBind('lPart', (v) => { S.life.part = v; save(); renderLife(); });
    segBind('lWornT', (v) => { wornTool = v; drawWorn(); });
    $('#lBurr').addEventListener('change', () => { S.life.burrLim = clampNum($('#lBurr').value, 0.005, 2, burrLim()); save(); renderLife(); });
    $('#lWear').addEventListener('change', () => { S.wLim = clampNum($('#lWear').value, 0.002, 1, 0.03); $('#wLim').value = S.wLim; save(); rederive(); renderLife(); });
    $('#lKb').addEventListener('change', () => { S.life.kb = clampNum($('#lKb').value, 0.1, 5, 1); save(); renderLife(); });
    $('#lDmax').addEventListener('change', () => { S.life.dMax = clampNum($('#lDmax').value, 0.01, 0.5, autoDmax(S.t)); save(); });
    const P = S.prod;
    [['#pSpm', 'spm', 1, 2000], ['#pOee', 'oee', 5, 100], ['#pPps', 'pps', 1, 200], ['#pHday', 'hday', 1, 24], ['#pAllP', 'allowP', 0, 50], ['#pAllD', 'allowD', 0, 50], ['#pExtra', 'extra', 0, 2], ['#pDown', 'down', 0, 48], ['#pCP', 'cP', 0, 1e7], ['#pCD', 'cD', 0, 1e7], ['#pCR', 'cR', 0, 1e7], ['#pCH', 'cH', 0, 1e6]].forEach(([id, k, lo, hi]) => $(id).addEventListener('change', () => { P[k] = clampNum($(id).value, lo, hi, P[k]); $(id).value = P[k]; save(); renderLife(); }));
    $('#lifeRun').addEventListener('click', lifeRun);
    $('#lifeCsv').addEventListener('click', () => {
      if (!LIFE) return; const x = lifeCalc(); if (!x) return;
      const { L, ev } = x, st = L.states.filter(q => q.ok);
      const head = 'state,strokes,punch_wear_mm,die_wear_mm,punch_edge_r_mm,die_edge_r_mm,burr_hole_model_mm,burr_blank_model_mm,burr_hole_FE_mm,burr_slug_FE_mm,rollover_hole_pct,burnish_hole_pct,fracture_hole_pct,Fmax_N';
      copy(head + '\n' + st.map((q, i) => [q.k, Math.round(ev.N[i]), q.punch.dmax.toFixed(4), q.die.dmax.toFixed(4), q.punch.rB.toFixed(4), q.die.rB.toFixed(4), ev.burrHole[i].toFixed(4), ev.burrBlank[i].toFixed(4), q.edgeStrip ? (q.edgeStrip.burr * L.t).toFixed(4) : '', q.edgeSlug ? (q.edgeSlug.burr * L.t).toFixed(4) : '', q.edgeStrip ? (100 * q.edgeStrip.rollover).toFixed(1) : '', q.edgeStrip ? (100 * q.edgeStrip.burnish).toFixed(1) : '', q.edgeStrip ? (100 * q.edgeStrip.fracture).toFixed(1) : '', q.Fmax.toFixed(0)].join(',')).join('\n'), 'Wear states copied.', '#lifeCp');
    });
    renderLife();
  }
  async function lifeRun() {
    if (lifeBusy) { if (lifeW) lifeW.terminate(); lifeW = null; lifeBusy = false; $('#lifeRun').textContent = 'Run tool-life study'; $('#lifeMsg').textContent = 'Stopped.'; $('#lifePb').hidden = true; return; }
    readForm();
    const P = buildP(S, { nFrames: 0 }), dMax = S.life.dMax > 0 ? S.life.dMax : autoDmax(S.t), key = lifeKey(S);
    lifeBusy = true; $('#lifeRun').textContent = 'Stop'; $('#lifePb').hidden = false; $('#lifePb i').style.width = '0%';
    const t0 = performance.now();
    lifeW = newWorker();
    try {
      const L = await job(lifeW, { cmd: 'life', P, opt: { dMax } }, (p, k) => { $('#lifePb i').style.width = (100 * p).toFixed(0) + '%'; $('#lifeMsg').textContent = `Wear state ${Math.min(5, (k | 0)) + 1} of 6 · ${((performance.now() - t0) / 1000).toFixed(0)} s`; });
      if (!lifeBusy) return;
      if (!L.ok) throw new Error('the unworn state did not run');
      LIFE = { L, key, snap: JSON.parse(JSON.stringify(S)) };
      $('#lifeMsg').textContent = `${L.states.filter(q => q.ok).length} wear states in ${((performance.now() - t0) / 1000).toFixed(0)} s.`;
    } catch (e) { $('#lifeMsg').textContent = 'Study failed: ' + e.message.split('\n')[0]; }
    if (lifeW) lifeW.terminate(); lifeW = null; lifeBusy = false;
    $('#lifeRun').textContent = 'Run tool-life study'; $('#lifePb').hidden = true;
    renderLife(); if (R) renderKpis();
  }
  function lifeCalc(toolId, coatId) {
    if (!LIFE) return null;
    const L = LIFE.L, tool = toolById(toolId || S.tool), coat = coatById(coatId || S.coat), lub = lubById(LIFE.snap.lub);
    const N = MODELS.lifeStrokes(L, tool, coat, lub, { Kbase: S.kBase, kcal: S.kcal });
    const ev = MODELS.lifeEval(L, N, { part: S.life.part, burrLim: burrLim(), wLim: S.wLim, kb: S.life.kb });
    return { L, N, ev, pr: MODELS.production(ev, S.prod), tool, coat };
  }
  const kN = (n) => !isFinite(n) ? '∞' : n >= 1e6 ? (n / 1e6).toFixed(n >= 1e7 ? 0 : 1) + ' M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e5 ? 0 : 1) + ' k' : Math.round(n).toString();
  function renderLife() {
    const box = $('#lifeK');
    if (R && R.numerics) $('#lifeTime').textContent = `Six FE runs (new tools and five wear states) with the solver quality chosen above: about ${Math.max(5, Math.round(7 * R.numerics.cpu / 5) * 5)} s on this computer at the last run's settings.`;
    const x = lifeCalc();
    if (!x) {
      const est = D && D.life ? `<div class="pane"><div class="k">Constant-rate estimate (from the last simulation)</div><div class="v">${fmtN(D.life.N)}</div><div class="s">strokes to ${Math.round(S.wLim * 1000)} µm wear, unworn contact loads held fixed. The study below follows the wear.</div></div>` : '';
      box.innerHTML = est;
      ['#fBurr', '#fZones', '#fSaw'].forEach(id => { $(id).innerHTML = '<p class="mute" style="padding:30px 0;text-align:center">Run the tool-life study.</p>'; });
      $('#prodTab').innerHTML = '<tbody><tr><td class="mute">Run the tool-life study.</td></tr></tbody>'; $('#lifeMat').innerHTML = '<p class="mute">–</p>'; $('#lifeTab').innerHTML = ''; $('#lBurrLg').innerHTML = ''; $('#lZoneLg').innerHTML = '';
      drawWorn(); return;
    }
    const { L, N, ev, pr } = x, st = L.states.filter(q => q.ok), t = L.t;
    const stale = LIFE.key !== lifeKey(S);
    const partName = S.life.part === 'blank' ? 'blank' : 'hole';
    const lim = burrLim();
    const govTxt = ev.gov === 'burr' ? `burr on the ${partName} reaches ${(lim * 1000).toFixed(0)} µm` : `wear depth reaches ${Math.round(S.wLim * 1000)} µm`;
    const extr = ev.extrap ? (ev.capped ? ' (beyond 3× the simulated wear: lower bound)' : ' (extrapolated beyond the simulated wear)') : '';
    let h = '';
    h += `<div class="pane gov"><div class="k">Strokes per regrind</div><div class="v">${ev.capped ? '> ' : ''}${kN(ev.Ng)}</div><div class="s">until the ${govTxt}${extr}</div></div>`;
    h += `<div class="pane"><div class="k">Burr-limited</div><div class="v">${ev.cb.N > 3 * ev.Nsim ? '> ' + kN(3 * ev.Nsim) : kN(ev.cb.N)}</div><div class="s">${partName} burr ${(ev.burr[0] * 1000).toFixed(0)} → ${(lim * 1000).toFixed(0)} µm, formed at the ${S.life.part === 'blank' ? 'punch' : 'die'} edge</div></div>`;
    h += `<div class="pane"><div class="k">Wear-limited</div><div class="v">${ev.cw.N > 3 * ev.Nsim ? '> ' + kN(3 * ev.Nsim) : kN(ev.cw.N)}</div><div class="s">${Math.round(S.wLim * 1000)} µm on the ${ev.dP[ev.dP.length - 1] >= ev.dD[ev.dD.length - 1] ? 'punch' : 'die'} · ${esc(x.tool.name.split(' (')[0])}, ${esc(x.coat.name)}</div></div>`;
    if (pr) {
      h += `<div class="pane"><div class="k">Production life (punch / die)</div><div class="v">${kN(pr.lifeP)} / ${kN(pr.lifeD)}</div><div class="s">strokes with ${pr.nP} / ${pr.nD} regrinds of ${pr.remP.toFixed(2)} / ${pr.remD.toFixed(2)} mm</div></div>`;
      h += `<div class="pane"><div class="k">Tooling cost per 1000 parts</div><div class="v">€ ${pr.cost1000 < 10 ? pr.cost1000.toFixed(2) : pr.cost1000.toFixed(1)}</div><div class="s">${(pr.hReg).toFixed(pr.hReg < 10 ? 1 : 0)} h of production between regrinds (${pr.daysReg.toFixed(pr.daysReg < 10 ? 1 : 0)} days)</div></div>`;
    }
    box.innerHTML = h + (stale ? `<div class="pane" style="border-color:var(--warn)"><div class="k" style="color:var(--warn)">Inputs changed</div><div class="s">Geometry, material, lubrication or solver settings differ from this study. Tool steel, coating, limits and production data apply directly; rerun for the rest.</div></div>` : '');
    // burr chart
    const Nk = N.map(v => v / 1000), xmax = Math.max(Nk[Nk.length - 1], Math.min(isFinite(ev.Ng) ? ev.Ng / 1000 : 0, 3 * Nk[Nk.length - 1])) * 1.05;
    const exS = []; if (ev.extrap && isFinite(ev.Ng)) { exS.push({ x: [Nk[Nk.length - 1], ev.Ng / 1000], y: [ev.burr[ev.burr.length - 1] * 1000, ev.burrG * 1000], color: 'var(--blue)', w: 2, dash: '5 4' }); }
    const ser = [
      { x: Nk, y: ev.burrHole.map(v => v * 1000), color: S.life.part === 'blank' ? 'var(--mute)' : 'var(--blue)', w: S.life.part === 'blank' ? 1.5 : 2.5, label: 'hole (model)' },
      { x: Nk, y: ev.burrBlank.map(v => v * 1000), color: S.life.part === 'blank' ? 'var(--blue)' : 'var(--mute)', w: S.life.part === 'blank' ? 2.5 : 1.5, label: 'blank (model)' },
      { x: [0, xmax], y: [lim * 1000, lim * 1000], color: 'var(--hot)', w: 1.5, dash: '6 4', label: 'limit' }
    ].concat(exS);
    const pts = ev.feBurr.map((v, i) => v == null ? null : { x: Nk[i], y: v * 1000, color: 'var(--warn)', r: 4 }).filter(Boolean);
    CH.line($('#fBurr'), { series: ser, points: pts, xl: 'Strokes (thousands)', yl: 'Burr height (µm)', xmin: 0, xmax, ymin: 0, ymax: Math.max(lim * 1300, ...ev.burrHole.map(v => v * 1100), ...ev.burrBlank.map(v => v * 1100), ...pts.map(p => p.y * 1.1)), marks: isFinite(ev.Ng) ? [{ x: ev.Ng / 1000, label: 'regrind', color: 'var(--blue)' }] : [], aria: 'Burr height versus strokes' });
    const lgi = (c, txt, dash) => `<span><i style="background:${c};${dash ? 'opacity:.8;background:repeating-linear-gradient(90deg,' + c + ' 0 5px,transparent 5px 8px)' : ''}"></i>${txt}</span>`;
    $('#lBurrLg').innerHTML = lgi(S.life.part === 'blank' ? 'var(--mute)' : 'var(--blue)', 'hole burr, model') + lgi(S.life.part === 'blank' ? 'var(--blue)' : 'var(--mute)', 'blank burr, model') + lgi('var(--hot)', 'burr limit', true) + `<span><i style="background:var(--warn);width:8px;height:8px;border-radius:50%"></i>FE burr (${partName})</span>`;
    $('#lZoneLg').innerHTML = lgi(EC.R, 'rollover') + lgi('#7d8a99', 'burnish') + lgi(EC.F, 'fracture');
    const hMesh = t / (({ fast: 16, std: 22, fine: 30 })[LIFE.snap.qual] || 22);
    $('#lBurrNote').innerHTML = `Lines: burr = k<sub>b</sub> × equivalent radius of the worn edge (k<sub>b</sub> = ${S.life.kb}). Dots: burr measured on the FE edge (${partName}), resolved only to one element height (${Math.round(hMesh * 1000)} µm). Wear depth at the regrind: punch ${(ev.dPg * 1000).toFixed(0)} µm, die ${(ev.dDg * 1000).toFixed(0)} µm.`;
    // zones and force chart
    const zs = (k) => st.map(q => q.edgeStrip ? 100 * q.edgeStrip[k] : null);
    const F0 = st[0].Fmax || 1;
    CH.line($('#fZones'), {
      series: [
        { x: Nk, y: zs('rollover'), color: EC.R, w: 2, label: 'rollover' },
        { x: Nk, y: zs('burnish'), color: '#7d8a99', w: 2, label: 'burnish' },
        { x: Nk, y: zs('fracture').map(v => v == null ? null : v), color: EC.F, w: 2, label: 'fracture' }
      ].map(sr => ({ ...sr, x: sr.x.filter((_, i) => sr.y[i] != null), y: sr.y.filter(v => v != null) })),
      xl: 'Strokes (thousands)', yl: '% of t (hole wall)', xmin: 0, ymin: 0, ymax: 100, aria: 'Edge zones versus strokes'
    });
    const dF = 100 * (st[st.length - 1].Fmax / F0 - 1);
    $('#lZoneNote').textContent = `FE results at each wear state, zone heights of the hole wall in % of the sheet thickness. Peak punch force ${dF >= 0 ? '+' : ''}${dF.toFixed(1)} % at the most worn state; the FE zone heights move in steps of one element (${(100 / (({ fast: 16, std: 22, fine: 30 })[LIFE.snap.qual] || 22)).toFixed(0)} % of t).`;
    // sawtooth over production life
    if (pr) {
      const cycles = Math.min(pr.nP, pr.nD) + 1, show = Math.min(cycles, 12), xs = [], ys = [], yw = [];
      const bAt = (n) => MODELS.interpN(N, ev.burr, n) * 1000, wAt = (n) => MODELS.interpN(N, ev.dmx, n) * 1000;
      for (let c = 0; c < show; c++) { for (let j = 0; j <= 16; j++) { const n = pr.Nr * j / 16; xs.push((c * pr.Nr + n) / 1000); ys.push(bAt(n)); yw.push(wAt(n)); } }
      const byBurr = ev.gov === 'burr', yv = byBurr ? ys : yw, yLim = byBurr ? lim * 1000 : S.wLim * 1000;
      CH.line($('#fSaw'), { series: [{ x: xs, y: yv, color: 'var(--blue)', w: 2, area: true }, { x: [0, xs[xs.length - 1]], y: [yLim, yLim], color: 'var(--hot)', w: 1.5, dash: '6 4', label: 'limit' }], xl: 'Cumulative strokes (thousands)', yl: byBurr ? `${partName} burr (µm)` : 'max. wear depth (µm)', xmin: 0, ymin: 0, ymax: Math.max(yLim * 1.25, ...yv), aria: 'Regrind cycles over the production life' });
      $('#lSawNote').textContent = `${byBurr ? `Burr on the ${partName}` : 'Wear depth'} over ${cycles} regrind cycles, until the ${pr.nP <= pr.nD ? 'punch' : 'die'} allowance is used up${cycles > show ? ` (first ${show} shown)` : ''}; each regrind restores the new edge.`;
      const fmtH = (hh) => hh >= 100 ? f0(hh) : hh.toFixed(1);
      const rows = [
        ['Strokes per regrind', kN(pr.Nr), kN(pr.Nr)],
        ['Removal per regrind (flank wear + extra)', `${pr.remP.toFixed(3)} mm`, `${pr.remD.toFixed(3)} mm`],
        ['Regrinds possible', String(pr.nP), String(pr.nD)],
        ['Strokes until replacement', kN(pr.lifeP), kN(pr.lifeD)],
        ['Parts until replacement', kN(pr.partsP), kN(pr.partsD)],
        ['Production hours until replacement', fmtH(pr.hP), fmtH(pr.hD)],
        ['Production days until replacement', fmtH(pr.daysP), fmtH(pr.daysD)]
      ];
      $('#prodTab').innerHTML = `<thead><tr><th></th><th class="n">Punch</th><th class="n">Die</th></tr></thead><tbody>` + rows.map(r => `<tr><td>${esc(r[0])}</td><td class="n">${r[1]}</td><td class="n">${r[2]}</td></tr>`).join('') +
        `<tr><td>Production per regrind interval</td><td class="n" colspan="2">${fmtH(pr.hReg)} h at ${f0(pr.sph)} strokes/h · availability ${(100 * pr.avail).toFixed(1)} %</td></tr>` +
        `<tr><td>Tooling cost per 1000 parts</td><td class="n" colspan="2">€ ${pr.cost1000.toFixed(2)} (tools € ${pr.toolShare.toFixed(2)}, regrinding and downtime € ${pr.regShare.toFixed(2)})</td></tr></tbody>`;
    } else { $('#fSaw').innerHTML = '<p class="mute" style="padding:30px 0;text-align:center">No limit reached.</p>'; $('#prodTab').innerHTML = ''; }
    // tool steel x coating matrix
    const coats = DATA.COATS, tools = DATA.TOOLS, shock = matById(LIFE.snap.mat).UTS >= 780;
    let mh = `<table class="num"><thead><tr><th>Tool steel</th>${coats.map(c => `<th class="n" title="${esc(c.name)}">${esc(c.name.replace(/\s*\(.*\)/, ''))}</th>`).join('')}</tr></thead><tbody>`;
    let best = { v: -1 };
    const grid = tools.map(tl => coats.map(c => { const y = lifeCalc(tl.id, c.id); return y ? y.ev.Ng : 0; }));
    tools.forEach((tl, i) => coats.forEach((c, j) => { const ch = R ? MODELS.chipping(R.toolP, tl) : null; const risky = (ch && (ch.plastic > 1 || ch.chip > 1)) || (shock && tl.KIC < 18); if (!risky && grid[i][j] > best.v) best = { v: grid[i][j], i, j }; }));
    tools.forEach((tl, i) => {
      const ch = R ? MODELS.chipping(R.toolP, tl) : null, risky = (ch && (ch.plastic > 1 || ch.chip > 1)) || (shock && tl.KIC < 18);
      mh += `<tr><td style="white-space:nowrap">${risky ? '⚠ ' : ''}${esc(tl.name.split(' (')[0])}</td>` + coats.map((c, j) => `<td class="n" style="${tl.id === S.tool && c.id === S.coat ? 'outline:2px solid var(--blue);outline-offset:-2px;' : ''}${best.i === i && best.j === j ? 'font-weight:700;color:var(--ok)' : ''}${risky ? 'color:var(--mute)' : ''}">${kN(grid[i][j])}</td>`).join('') + '</tr>';
    });
    $('#lifeMat').innerHTML = mh + '</tbody></table>';
    // states table
    $('#lifeTab').innerHTML = `<thead><tr><th>State</th><th class="n">Strokes</th><th class="n">Punch wear</th><th class="n">Die wear</th><th class="n">Punch edge r<sub>eq</sub></th><th class="n">Die edge r<sub>eq</sub></th><th class="n">Hole burr (model / FE)</th><th class="n">Blank burr (model / FE)</th><th class="n">Rollover</th><th class="n">Burnish</th><th class="n">Peak force</th></tr></thead><tbody>` +
      st.map((q, i) => `<tr><td>${i === 0 ? 'new' : i}</td><td class="n">${kN(N[i])}</td><td class="n">${(q.punch.dmax * 1000).toFixed(0)} µm</td><td class="n">${(q.die.dmax * 1000).toFixed(0)} µm</td><td class="n">${(q.punch.rB * 1000).toFixed(0)} µm</td><td class="n">${(q.die.rB * 1000).toFixed(0)} µm</td><td class="n">${(ev.burrHole[i] * 1000).toFixed(0)} / ${q.edgeStrip ? (q.edgeStrip.burr * t * 1000).toFixed(0) : '–'} µm</td><td class="n">${(ev.burrBlank[i] * 1000).toFixed(0)} / ${q.edgeSlug ? (q.edgeSlug.burr * t * 1000).toFixed(0) : '–'} µm</td><td class="n">${q.edgeStrip ? (100 * q.edgeStrip.rollover).toFixed(0) + ' %' : '–'}</td><td class="n">${q.edgeStrip ? (100 * q.edgeStrip.burnish).toFixed(0) + ' %' : '–'}</td><td class="n">${L.input.mode === 'axi' ? f1(q.Fmax / 1000) + ' kN' : f0(q.Fmax) + ' N/mm'}</td></tr>`).join('') + '</tbody>';
    drawWorn();
  }
  function drawWorn() {
    const cv = $('#cWorn'), W = cv.clientWidth, H = cv.clientHeight; if (!W || !H) return;
    const dpr = window.devicePixelRatio || 1; cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const dark = matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.dataset.theme !== 'light';
    g.fillStyle = dark ? '#0d1117' : '#ffffff'; g.fillRect(0, 0, W, H);
    const lg = $('#lWornLg');
    if (!LIFE) { g.fillStyle = '#8a95a3'; g.font = '14px Inter, sans-serif'; g.textAlign = 'center'; g.fillText('Worn profiles appear after the tool-life study.', W / 2, H / 2); g.textAlign = 'left'; lg.innerHTML = ''; return; }
    const x = lifeCalc(), st = x.L.states.filter(q => q.ok), tl = wornTool;
    let ext = 0.05; for (const q of st) for (const p of q[tl].poly) { if (Math.abs(p[0]) < 0.6 && Math.abs(p[1]) < 0.6) { } }
    const last = st[st.length - 1][tl];
    ext = Math.max(0.05, 1.6 * Math.max(2 * last.dmax, last.rB, 0.02));
    const half = ext, sc = Math.min(W, H) / (2 * half), cx = -0.35 * half, cy = 0.35 * half;
    const X = (v) => W / 2 + (v - cx) * sc, Y = (v) => H / 2 - (v - cy) * sc;
    // grid
    const raw = (2 * half) / 6, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 5, 10].map(k => k * mag).find(k => k >= raw);
    g.strokeStyle = dark ? '#283241' : '#e3e8ee'; g.lineWidth = 1;
    for (let v = Math.ceil((cx - half * W / H) / step) * step; v <= cx + half * W / H; v += step) { g.beginPath(); g.moveTo(X(v) + 0.5, 0); g.lineTo(X(v) + 0.5, H); g.stroke(); }
    for (let v = Math.ceil((cy - half) / step) * step; v <= cy + half; v += step) { g.beginPath(); g.moveTo(0, Y(v) + 0.5); g.lineTo(W, Y(v) + 0.5); g.stroke(); }
    // new tool filled, worn outlines coloured by strokes
    const poly0 = st[0][tl].poly;
    g.beginPath(); poly0.forEach((p, i) => i ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1])));
    g.lineTo(X(poly0[0][0]), Y(poly0[poly0.length - 1][1])); g.closePath(); g.fillStyle = dark ? 'rgba(150,160,174,0.25)' : 'rgba(150,160,174,0.3)'; g.fill();
    const cols = st.map((_, i) => { const c = VIEW.cmap(i / Math.max(1, st.length - 1)).map(v => Math.round(v * 255)); return `rgb(${c})`; });
    st.forEach((q, i) => { const P = q[tl].poly; g.beginPath(); P.forEach((p, j) => j ? g.lineTo(X(p[0]), Y(p[1])) : g.moveTo(X(p[0]), Y(p[1]))); g.strokeStyle = cols[i]; g.lineWidth = i === 0 ? 2 : 1.6; g.stroke(); });
    g.fillStyle = dark ? '#e7ecf2' : '#0f141b'; g.font = '12px Inter, sans-serif';
    g.fillText(tl === 'punch' ? (W < 480 ? 'Punch: face bottom, flank right' : 'Punch edge: face at the bottom, flank on the right') : (W < 480 ? 'Die, in punch orientation' : 'Die edge, drawn in the punch orientation'), 10, 18);
    g.textAlign = 'right'; g.fillText(step >= 0.1 ? `grid ${step} mm` : `grid ${Math.round(step * 1000)} µm`, W - 10, H - 10); g.textAlign = 'left';
    lg.innerHTML = st.map((q, i) => `<span><i style="background:${cols[i]}"></i>${i === 0 ? 'new' : kN(x.N[i])} · ${(q[tl].dmax * 1000).toFixed(0)} µm</span>`).join('');
  }

  /* ---------- advisor ---------- */
  function rankings() {
    const lub = D.lub, coat = D.coat, opt = { Kbase: S.kBase, wlim: S.wLim, kcal: S.kcal };
    const shock = D.m.UTS >= 780; // breakthrough shock with AHSS: require fracture toughness
    const tools = DATA.TOOLS.map(t => {
      const L = MODELS.wearLife(R, t, coat, lub, opt), c = MODELS.chipping(R.toolP, t);
      const brittle = shock && t.KIC < 18;
      const ok = (c ? (c.plastic <= 1 && c.chip <= 1) : true) && !brittle;
      return { id: t.id, name: t.name, N: L.N, chip: c ? Math.max(c.plastic, c.chip) : 0, plastic: c ? c.plastic : 0, ok, brittle };
    }).sort((a, b) => (b.ok - a.ok) || (a.ok ? b.N - a.N : (a.brittle - b.brittle) || (a.chip - b.chip)));
    const coats = DATA.COATS.map(c => { const L = MODELS.wearLife(R, D.tool, c, lub, opt); return { id: c.id, name: c.name, N: L.N, note: c.note }; }).sort((a, b) => b.N - a.N);
    return { tools, coats };
  }
  function renderAdvisor() {
    const rk = rankings();
    const base = rk.coats.find(c => c.id === 'none');
    const bestC = rk.coats[0];
    const edgeAlt = null;
    const shK = $('#shK').value !== 'none' ? $('#shK').value : 'roof', shA = $('#shK').value !== 'none' ? (parseFloat($('#shA').value) || 2) : 2;
    const sh = MODELS.shearCurve(R, shK, shA); if (sh) { sh.kind = shK; sh.ang = shA; }
    const recs = MODELS.advise({ R, m: D.m, inp: { clr: R.input.clr / 100 }, tool: D.tool, coat: D.coat, lub: D.lub, life: D.life, chip: D.chip, chk: D.chk, sum: D.sum, shear: sh, edgeAlt, toolRank: rk.tools, coatGain: base && bestC && base.N > 0 ? bestC.N / base.N : null, coatBest: bestC ? bestC.name : '' });
    const order = { risk: 0, improve: 1, good: 2 };
    recs.sort((a, b) => order[a.lvl] - order[b.lvl]);
    const nr = recs.filter(r => r.lvl === 'risk').length, ni = recs.filter(r => r.lvl === 'improve').length;
    $('#advTitle').textContent = nr ? `${nr} risk${nr > 1 ? 's' : ''} and ${ni} improvement${ni !== 1 ? 's' : ''} for this cut` : `${ni} improvement${ni !== 1 ? 's' : ''} for this cut`;
    const lab = { risk: 'Risk', improve: 'Improve', good: 'OK' };
    $('#adv').innerHTML = recs.map(r => `<article class="pane rec ${r.lvl}" style="background:var(--bg)"><div><div class="tag">${esc(r.k)}</div><div class="st">${lab[r.lvl]}</div></div><div><h3>${esc(r.h)}</h3><p>${esc(r.b)}</p>${r.eff ? `<p class="eff">${esc(r.eff)}</p>` : ''}${r.refs && r.refs.length ? `<p class="rf">Sources: ${r.refs.map(k => DATA.REFS[k] ? `<a href="#ref-${k}">${esc(DATA.REFS[k].t.split('.')[0].split(',')[0])}</a>` : '').join(' · ')}</p>` : ''}</div></article>`).join('');
    $('#rankTool').innerHTML = `<thead><tr><th>Tool steel</th><th class="n">Life (strokes)</th><th class="n">Edge index</th><th>Verdict</th></tr></thead><tbody>` + rk.tools.map(t => `<tr class="${t.id === D.tool.id ? 'sel' : ''}"><td data-l="Tool steel">${esc(t.name)}</td><td class="n" data-l="Life">${fmtN(t.N)}</td><td class="n" data-l="Edge index">${t.chip.toFixed(2)}</td><td data-l="Verdict">${t.ok ? 'OK' : t.brittle ? 'brittle under breakthrough shock' : t.plastic > 1 ? 'edge deforms' : 'chipping risk'}</td></tr>`).join('') + '</tbody>';
    $('#rankCoat').innerHTML = `<thead><tr><th>Coating</th><th class="n">Life (strokes)</th><th class="n">vs uncoated</th></tr></thead><tbody>` + rk.coats.map(c => `<tr class="${c.id === D.coat.id ? 'sel' : ''}"><td data-l="Coating">${esc(c.name)}</td><td class="n" data-l="Life">${fmtN(c.N)}</td><td class="n" data-l="vs uncoated">×${base && base.N > 0 ? (c.N / base.N).toFixed(1) : '–'}</td></tr>`).join('') + '</tbody>';
  }

  /* ---------- optimisation (DOE) ---------- */
  let doe = null;
  function parseList(s) { return String(s).split(/[,;\s]+/).map(x => x.trim()).filter(Boolean); }
  async function runDoe() {
    readForm();
    const xs = parseList($('#doeX').value).map(Number).filter(v => isFinite(v) && v > 0 && v < 50).slice(0, 8);
    const yk = $('#doeYk').value;
    let ysRaw = parseList($('#doeY').value);
    if (yk === 'mat') { ysRaw = ysRaw.filter(id => DATA.M.some(m => m.id === id)); if (!ysRaw.length) ysRaw = ['dp780', 'dp980', 'cp1000', 'ms1500']; $('#doeY').value = ysRaw.join(', '); }
    const ys = yk === 'mat' ? ysRaw.slice(0, 8) : ysRaw.map(Number).filter(v => isFinite(v) && v >= 0).slice(0, 8);
    if (!xs.length || !ys.length) { $('#doeMsg').textContent = 'Enter at least one value for each variable.'; return; }
    const jobs = [];
    ys.forEach((y, j) => xs.forEach((x, i) => {
      const st = Object.assign(JSON.parse(JSON.stringify(S)), { clr: x, qual: 'fast' });
      if (yk === 'rp') st.punch = Object.assign(st.punch, { kind: 'radius', r: Math.max(0.005, y) });
      if (yk === 'pcl') st.punch = Object.assign(st.punch, { kind: 'chamfer', cl: Math.max(0.01, y), ang: st.punch.kind === 'chamfer' ? st.punch.ang : 45, rc: st.punch.rc == null ? 0.02 : st.punch.rc });
      if (yk === 't') st.t = y;
      if (yk === 'mat') st.mat = y;
      if (yk === 'rd') st.die = Object.assign(st.die, { kind: 'radius', r: Math.max(0.005, y) });
      const P = buildP(st, { nFrames: 0 });
      if (yk === 'mu') P.mu = y;
      jobs.push({ i, j, st, P });
    }));
    const nW = Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
    const pool = []; for (let k = 0; k < nW; k++) pool.push(newWorker());
    $('#doeRun').disabled = true;
    const t0 = performance.now(); let done = 0;
    const results = new Array(jobs.length);
    let next = 0;
    const tool = toolById(S.tool);
    async function lane(w) {
      while (next < jobs.length) {
        const k = next++, jb = jobs[k];
        try { results[k] = await job(w, { cmd: 'run', id: 'd' + k, P: jb.P, toolStress: true, Etool: tool.E, nuTool: tool.nu, lite: true }); results[k].input = jb.st; }
        catch (e) { results[k] = null; }
        done++; $('#doeMsg').textContent = `${done} / ${jobs.length} runs · ${((performance.now() - t0) / 1000).toFixed(0)} s`;
      }
    }
    await Promise.all(pool.map(w => lane(w)));
    pool.forEach(w => w && w.terminate());
    $('#doeRun').disabled = false;
    $('#doeMsg').textContent = `${jobs.length} runs in ${((performance.now() - t0) / 1000).toFixed(0)} s on ${nW} thread${nW > 1 ? 's' : ''}.`;
    doe = { xs, ys, yk, jobs, results };
    scoreDoe(); renderDoe();
  }
  function scoreDoe() {
    if (!doe) return;
    const rows = doe.jobs.map((jb, k) => {
      const r = doe.results[k]; if (!r || !r.edgeStrip) return null;
      const d = derive(r, jb.st);
      const e = r.edgeStrip, c = d.chip;
      return { k, i: jb.i, j: jb.j, st: jb.st, F: r.Fmax, life: d.life.N, chip: c ? Math.max(c.plastic, c.chip) : 0, vm: c ? c.vm : 0, burr: (S.life.part === 'blank' ? d.burr.blank : d.burr.hole) / r.t, burn: e.burnish, frac: e.fracture, eps: e.edgeEps, sep: r.sepStroke / r.t, roll: e.rollover };
    });
    const w = { L: +$('#wL').value, C: +$('#wC').value, Q: +$('#wQ').value, F: +$('#wF').value };
    const ws = w.L + w.C + w.Q + w.F || 1;
    // material and thickness are given by the part, not chosen: optimise clearance per row
    const perRow = doe.yk === 'mat' || doe.yk === 't';
    const groups = perRow ? doe.ys.map((_, j) => rows.filter(r => r && r.j === j)) : [rows.filter(Boolean)];
    const nz = (arr, inv) => { const lo = Math.min(...arr), hi = Math.max(...arr); return (v) => hi > lo ? (inv ? (hi - v) / (hi - lo) : (v - lo) / (hi - lo)) : 0.5; };
    const lg = (r) => Math.log10(Math.max(1, Math.min(r.life, 1e9)));
    doe.bests = [];
    for (const ok of groups) {
      if (!ok.length) continue;
      const nL = nz(ok.map(lg), false), nC = nz(ok.map(r => Math.min(r.chip, 3)), true), nF = nz(ok.map(r => r.F / Math.max(1, r.st.t)), true);
      const nB = nz(ok.map(r => r.burr), true), nE = nz(ok.map(r => r.eps), true), nBu = nz(ok.map(r => r.burn), false);
      for (const r of ok) {
        const q = (nB(r.burr) + nE(r.eps) + nBu(r.burn)) / 3;
        r.score = (w.L * nL(lg(r)) + w.C * nC(Math.min(r.chip, 3)) + w.Q * q + w.F * nF(r.F / Math.max(1, r.st.t))) / ws;
      }
      doe.bests.push(ok.reduce((a, b) => b.score > a.score ? b : a));
    }
    doe.perRow = perRow; doe.rows = rows;
    doe.best = doe.bests.reduce((a, b) => (!a || b.score > a.score) ? b : a, null);
  }
  function renderDoe() {
    if (!doe) return;
    const { xs, ys, yk, rows } = doe;
    const show = $('#doeShow').value;
    const ylab = (y) => yk === 'mat' ? (DATA.M.find(m => m.id === y) || { name: y }).name : String(y);
    const getv = (r) => !r ? null : show === 'score' ? r.score : show === 'life' ? r.life / 1000 : show === 'chip' ? r.chip : show === 'vm' ? r.vm : show === 'burr' ? 100 * r.burr : show === 'burn' ? 100 * r.burn : show === 'eps' ? r.eps : (doe.results[r.k].mode === 'axi' ? r.F / 1000 : r.F);
    const grid = ys.map((y, j) => xs.map((x, i) => { const r = rows.find(q => q && q.i === i && q.j === j); return getv(r); }));
    const invert = ['chip', 'vm', 'burr', 'eps', 'F'].includes(show);
    const fm = (v) => show === 'score' ? v.toFixed(2) : show === 'life' ? (v >= 100 ? Math.round(v) : v.toFixed(1)) : show === 'chip' || show === 'eps' ? v.toFixed(2) : show === 'vm' ? Math.round(v) : v.toFixed(1);
    const bestCells = (doe.bests || []).map(r => [r.i, r.j]);
    CH.heat($('#doeMap'), { xs: xs.map(x => x + ' %'), ys: ys.map(ylab), val: grid, fmtV: fm, xl: 'clearance', yl: { rp: 'edge r (mm)', pcl: 'chamfer (mm)', t: 't (mm)', mat: 'material', rd: 'die r (mm)', mu: 'μ' }[yk], best: show === 'score' ? bestCells : null, invert, rowNorm: doe.perRow && show === 'score' });
    const b = doe.best;
    if (b && doe.perRow) {
      $('#doeBest').innerHTML = `<p class="mute" style="margin:0 0 8px;font-size:14px">Material and thickness are set by the part, so the clearance is optimised for each ${yk === 'mat' ? 'grade' : 'thickness'} separately (scores normalised within each row).</p><div class="scroll"><table class="num"><thead><tr><th>${yk === 'mat' ? 'Material' : 'Thickness'}</th><th class="n">Best clearance</th><th class="n">Life</th><th class="n">Edge index</th><th class="n">Burr</th><th></th></tr></thead><tbody>` +
        doe.bests.map((r, q) => `<tr><td>${esc(ylab(ys[r.j]))}${yk === 'mat' ? ` <span class="mute">${matById(ys[r.j]).UTS} MPa</span>` : ' mm'}</td><td class="n"><b>${r.st.clr} %</b></td><td class="n">${fmtN(r.life)}</td><td class="n">${r.chip.toFixed(2)}</td><td class="n">${(100 * r.burr).toFixed(1)} %</td><td><button class="btn" type="button" data-q="${q}">Load</button></td></tr>`).join('') + '</tbody></table></div>';
      document.querySelectorAll('#doeBest button[data-q]').forEach(bt => bt.addEventListener('click', () => { const r = doe.bests[+bt.dataset.q]; Object.assign(S, { clr: r.st.clr, t: r.st.t, mat: r.st.mat, qual: 'std' }); save(); syncForm(); location.hash = '#simulate'; run(); }));
    } else if (b) {
      const m = matById(b.st.mat);
      $('#doeBest').innerHTML = `<div class="bestc"><div class="mute" style="font-size:13px">Highest score ${b.score.toFixed(2)}</div><div class="v">${b.st.clr} % clearance · ${yk === 'mat' ? esc(m.name) : yk === 'rp' ? 'edge r ' + b.st.punch.r + ' mm' : yk === 'pcl' ? 'chamfer ' + b.st.punch.cl + ' mm' : yk === 't' ? 't = ' + b.st.t + ' mm' : yk === 'rd' ? 'die r ' + b.st.die.r + ' mm' : 'μ ' + ys[b.j]}</div>
        <div class="num" style="font-size:14px;margin:6px 0 10px">Life ≈ ${fmtN(b.life)} strokes · edge index ${b.chip.toFixed(2)} · burr ${(100 * b.burr).toFixed(1)} % · burnish ${(100 * b.burn).toFixed(0)} % · edge strain ${b.eps.toFixed(2)}</div>
        <button class="btn pri" id="doeApply" type="button">Load into simulator and run</button></div>`;
      $('#doeApply').addEventListener('click', () => { Object.assign(S, { clr: b.st.clr, punch: JSON.parse(JSON.stringify(b.st.punch)), die: JSON.parse(JSON.stringify(b.st.die)), t: b.st.t, mat: b.st.mat, qual: 'std' }); save(); syncForm(); designer && designer.refresh(); location.hash = '#simulate'; run(); });
    }
    // rule chart
    const okRows = rows.filter(Boolean);
    if (yk === 'mat' || yk === 't') {
      const pts = (doe.bests || []).map(bb => ({ x: yk === 'mat' ? matById(ys[bb.j]).UTS : ys[bb.j], y: bb.st.clr, lab: ylab(ys[bb.j]) }));
      let line = null;
      if (pts.length >= 2) {
        const n = pts.length, mx = pts.reduce((s, p) => s + p.x, 0) / n, my = pts.reduce((s, p) => s + p.y, 0) / n;
        const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0), sxy = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
        const k = sxx > 0 ? sxy / sxx : 0, a = my - k * mx;
        const x0 = Math.min(...pts.map(p => p.x)), x1 = Math.max(...pts.map(p => p.x));
        line = { x: [x0, x1], y: [a + k * x0, a + k * x1], color: 'var(--blue)', w: 2, dash: '5 4', label: `c ≈ ${a.toFixed(1)} + ${(yk === 'mat' ? k * 1000 : k).toFixed(2)}·${yk === 'mat' ? 'Rm/1000' : 't'}` };
      }
      CH.line($('#doeRule'), { series: line ? [line] : [], points: pts.map(p => ({ x: p.x, y: p.y, color: 'var(--hot)', r: 5 })), xl: yk === 'mat' ? 'Tensile strength Rm (MPa)' : 'Sheet thickness (mm)', yl: 'Best clearance (%)', ymin: 0, ymax: Math.max(...xs) + 2, aria: 'Optimum clearance rule' });
    } else {
      const series = ys.map((y, j) => { const rr = okRows.filter(r => r.j === j).sort((a, b) => a.i - b.i); return { x: rr.map(r => xs[r.i]), y: rr.map(r => r.score), color: `rgb(${VIEW.turbo(0.15 + 0.7 * j / Math.max(1, ys.length - 1)).map(v => Math.round(v * 255))})`, w: 2, label: ylab(y) }; });
      CH.line($('#doeRule'), { series, xl: 'Clearance (%)', yl: 'Score', ymin: 0, ymax: 1, aria: 'Score versus clearance' });
    }
    $('#doeTab').innerHTML = `<thead><tr><th class="n">Clearance</th><th>${{ rp: 'Edge r', pcl: 'Chamfer', t: 'Thickness', mat: 'Material', rd: 'Die r', mu: 'μ' }[yk]}</th><th class="n">Score</th><th class="n">Life</th><th class="n">Edge index</th><th class="n">σvM edge</th><th class="n">Force</th><th class="n">Rollover</th><th class="n">Burnish</th><th class="n">Fracture</th><th class="n">Burr</th><th class="n">Edge εp</th></tr></thead><tbody>` +
      rows.map((r, k) => { const jb = doe.jobs[k]; if (!r) return `<tr><td class="n">${xs[jb.i]} %</td><td>${esc(ylab(ys[jb.j]))}</td><td colspan="10" class="mute">failed or not separated</td></tr>`; const axi = doe.results[k].mode === 'axi'; return `<tr class="${doe.best && doe.best.k === k ? 'sel' : ''}"><td class="n">${xs[r.i]} %</td><td>${esc(ylab(ys[r.j]))}</td><td class="n">${r.score.toFixed(2)}</td><td class="n">${fmtN(r.life)}</td><td class="n">${r.chip.toFixed(2)}</td><td class="n">${f0(r.vm)}</td><td class="n">${axi ? f1(r.F / 1000) + ' kN' : f0(r.F) + ' N/mm'}</td><td class="n">${(100 * r.roll).toFixed(0)} %</td><td class="n">${(100 * r.burn).toFixed(0)} %</td><td class="n">${(100 * r.frac).toFixed(0)} %</td><td class="n">${(100 * r.burr).toFixed(1)} %</td><td class="n">${r.eps.toFixed(2)}</td></tr>`; }).join('') + '</tbody>';
  }

  /* ---------- materials ---------- */
  let mdSel = S.mat;
  function renderMatTable() {
    $('#matTab').innerHTML = `<thead><tr><th>Grade</th><th>Standard / type</th><th class="n">Rp0.2</th><th class="n">Rm</th><th class="n">Ag</th><th class="n">A80</th><th class="n">ε_f</th><th class="n">HV</th><th>Data</th></tr></thead><tbody>` +
      DATA.M.concat(custom ? [custom] : []).map(m => `<tr data-id="${m.id}" class="${m.id === mdSel ? 'sel' : ''}" tabindex="0"><td data-l="Grade"><b>${esc(m.name)}</b></td><td data-l="Standard">${esc(m.std)}</td><td class="n" data-l="Rp0.2 (MPa)">${m.YS}</td><td class="n" data-l="Rm (MPa)">${m.UTS}</td><td class="n" data-l="Ag (%)">${(100 * m.Ag).toFixed(1)}</td><td class="n" data-l="A80 (%)">${m.A}</td><td class="n" data-l="True fracture strain">${(+m.TFS).toFixed(2)}</td><td class="n" data-l="HV">${m.HV}</td><td data-l="Data"><span class="src ${m.src === 'm' ? 'm' : 's'}">${m.src === 'm' ? 'measured' : m.src === 'c' ? 'custom' : 'typical'}</span></td></tr>`).join('') + '</tbody>';
    document.querySelectorAll('#matTab tbody tr').forEach(tr => {
      const pick = () => { mdSel = tr.dataset.id; S.mat = mdSel; save(); syncForm(); renderMatTable(); renderMatDetail(); };
      tr.addEventListener('click', pick); tr.addEventListener('keydown', (e) => { if (e.key === 'Enter') pick(); });
    });
  }
  function renderMatDetail() {
    const m = matById(mdSel);
    const sv = BS.fitSwiftVoce(m.YS, m.UTS, m.Ag), al = m.alpha == null ? 0.5 : m.alpha;
    const es = []; for (let i = 0; i <= 60; i++) es.push(1.5 * i / 60);
    const sw = es.map(e => sv.K * Math.pow(sv.e0 + e, sv.n)), vo = es.map(e => sv.s0 + sv.Q * (1 - Math.exp(-sv.b * e)));
    const mix = es.map((e, i) => al * sw[i] + (1 - al) * vo[i]);
    const series = [{ x: es, y: sw, color: 'var(--mute)', w: 1.5, dash: '5 4', label: 'Swift' }, { x: es, y: vo, color: 'var(--mute)', w: 1.5, dash: '2 3', label: 'Voce' }, { x: es, y: mix, color: 'var(--blue)', w: 2.6, label: `used (α ${al})` }];
    const eu = Math.log(1 + m.Ag);
    const pts = [{ x: 0, y: m.YS, color: 'var(--hot)' }, { x: eu, y: m.UTS * (1 + m.Ag), color: 'var(--hot)' }];
    if (m.table && m.table.e) { series.push({ x: m.table.e, y: m.table.s, color: 'var(--hot)', w: 2, label: 'pasted data' }); }
    CH.line($('#fFlow'), { series, points: pts, xl: 'True plastic strain', yl: 'True stress (MPa)', xmin: 0, xmax: 1.5, ymin: 0, aria: 'Flow curve' });
    $('#mdName').textContent = `${m.name}: flow curve to large strain`;
    $('#mdSub').innerHTML = `Swift K ${sv.K.toFixed(0)} MPa, ε₀ ${sv.e0.toFixed(4)}, n ${sv.n.toFixed(3)} · Voce σ₀ ${sv.s0.toFixed(0)}, Q ${sv.Q.toFixed(0)} MPa, b ${sv.b.toFixed(1)} · rate C ${m.C} · ε_f ${m.TFS}. ${esc(m.note || '')} ${(m.ref || []).map(k => DATA.REFS[k] ? `<a href="#ref-${k}">[${esc(DATA.REFS[k].t.split(/[(.]/)[0].trim())}]</a>` : '').join(' ')}`;
    $('#cYS').value = m.YS; $('#cUTS').value = m.UTS; $('#cAg').value = (100 * m.Ag).toFixed(1); $('#cTFS').value = m.TFS; $('#cAl').value = al; $('#cHV').value = m.HV;
  }
  function useCustom() {
    const base = matById(mdSel);
    const c = Object.assign({}, base, { id: 'custom', name: 'Custom (' + base.name + ')', src: 'c', std: 'User defined', ref: [], note: 'User-defined material.' });
    c.YS = clampNum($('#cYS').value, 50, 3000, base.YS); c.UTS = clampNum($('#cUTS').value, c.YS + 1, 3500, base.UTS);
    c.Ag = clampNum($('#cAg').value, 0.5, 60, 100 * base.Ag) / 100; c.TFS = clampNum($('#cTFS').value, 0.05, 3, base.TFS);
    c.alpha = clampNum($('#cAl').value, 0, 1, 0.5); c.HV = clampNum($('#cHV').value, 50, 900, base.HV);
    c.table = null;
    const lines = $('#cTab').value.trim().split(/\n+/).map(l => l.split(/[,;\s]+/).map(Number)).filter(p => p.length >= 2 && isFinite(p[0]) && isFinite(p[1]));
    if (lines.length >= 2) { lines.sort((a, b) => a[0] - b[0]); c.table = { e: lines.map(p => p[0]), s: lines.map(p => p[1]) }; }
    custom = c; try { localStorage.setItem(KEY + '.custom', JSON.stringify(c)); } catch (e) { }
    fillSelects(); S.mat = 'custom'; mdSel = 'custom'; save(); syncForm(); renderMatTable(); renderMatDetail();
    $('#cMsg').textContent = c.table ? `Tabulated curve with ${c.table.e.length} points loaded. Run the simulation to use it.` : 'Loaded. Run the simulation to use it.';
  }

  /* ---------- tooling ---------- */
  function renderTooling() {
    $('#toolTab').innerHTML = `<thead><tr><th>Tool steel</th><th class="n">HRC</th><th class="n">HV</th><th class="n">Rc0.2</th><th class="n">KIc</th><th class="n">a (µm)</th><th class="n">Δσth</th></tr></thead><tbody>` +
      DATA.TOOLS.map(t => { const c = MODELS.chipping({ vmMax: 0, s1Max: 0 }, t); return `<tr title="${esc(t.note)}"><td>${esc(t.name)}</td><td class="n">${t.HRC || '–'}</td><td class="n">${t.HV}</td><td class="n">${t.Rc}</td><td class="n">${t.KIC}</td><td class="n">${t.a}</td><td class="n">${f0(c.sFat)}</td></tr>`; }).join('') + '</tbody>';
    $('#coatTab').innerHTML = `<thead><tr><th>Coating</th><th class="n">HV</th><th class="n">µm</th><th class="n">K rel.</th><th>Note</th></tr></thead><tbody>` +
      DATA.COATS.map(c => `<tr><td>${esc(c.name)}</td><td class="n">${c.HV || '–'}</td><td class="n">${c.th || '–'}</td><td class="n">${c.kRel}</td><td style="font-size:13px">${esc(c.note)}</td></tr>`).join('') + '</tbody>';
  }

  /* ---------- method ---------- */
  function renderMethod() {
    const V = window.VALIDATION || [];
    $('#valTab').innerHTML = `<thead><tr><th>Check</th><th>Expected</th><th>This solver</th></tr></thead><tbody>` + V.map(v => `<tr><td>${esc(v[0])}</td><td>${esc(v[1])}</td><td>${esc(v[2])}</td></tr>`).join('') + '</tbody>';
    $('#limits').innerHTML = (window.LIMITS || []).map(l => `<li>${esc(l)}</li>`).join('');
    $('#refs').innerHTML = Object.entries(DATA.REFS).map(([k, r]) => `<li id="ref-${k}">${esc(r.t)}${r.u ? ` <a href="${esc(r.u)}" rel="noopener">${esc(r.u.replace(/^https?:\/\//, ''))}</a>` : ''}</li>`).join('');
  }

  /* ---------- copy ---------- */
  async function copy(text, msg, where) {
    const el = $(where || '#cpMsg');
    try { await navigator.clipboard.writeText(text); el.textContent = msg; }
    catch (e) { el.textContent = 'Clipboard blocked by the browser.'; }
  }

  /* ---------- wiring ---------- */
  function init() {
    fillSelects(); syncForm();
    segBind('mode', (v) => { S.mode = v; save(); syncForm(); });

    segBind('qual', (v) => { S.qual = v; save(); });
    ['#mat', '#thk', '#dp', '#pK', '#pV', '#dK', '#dV', '#lub', '#vel', '#tool', '#coat'].forEach(id => $(id).addEventListener('change', () => { readForm(); designer && designer.refresh(); if (R && (id === '#tool' || id === '#coat' || id === '#lub')) { rederive(); } }));
    $('#clr').addEventListener('input', () => { S.clr = +$('#clr').value; syncForm(); });
    $('#clr').addEventListener('change', readForm);
    $('#setup').addEventListener('submit', (e) => { e.preventDefault(); run(); });
    $('#shK').addEventListener('change', () => { if (R) { drawForce(); renderAdvisor(); } });
    $('#shA').addEventListener('input', () => { if (R) { drawForce(); } });
    $('#shA').addEventListener('change', () => { if (R) renderAdvisor(); });
    segBind('ldTool', (v) => { ldTool = v; if (R) drawLoad(); }); segBind('ldQ', (v) => { ldQ = v; if (R) drawLoad(); });
    segBind('tsTool', (v) => { tsTool = v; if (R) drawToolStress(); }); segBind('tsF', (v) => { tsF = v; if (R) drawToolStress(); });
    segSet('ldTool', 'punch'); segSet('ldQ', 'p'); segSet('tsTool', 'punch'); segSet('tsF', 'vm');
    const roT = new ResizeObserver(() => { if (R) { drawToolStress(); drawEdge(); } }); roT.observe($('#cTool'));
    $('#cpCsv').addEventListener('click', () => { if (!R) return; const h = R.hist; copy('stroke_mm,punch_force_N,die_force_N,stripper_force_N,max_temp_C\n' + h.s.map((s, i) => `${s.toFixed(5)},${h.F[i].toFixed(1)},${h.Fd[i].toFixed(1)},${h.Fs[i].toFixed(1)},${h.Tmax[i].toFixed(1)}`).join('\n'), 'Force–stroke CSV copied.'); });
    $('#cpJson').addEventListener('click', () => { if (!R) return; copy(JSON.stringify({ input: R.input, material: D.m.name, Fmax_N: R.Fmax, sFmax_mm: R.sFmax, separation_mm: R.sepStroke, crack_punch_mm: R.crackP, crack_die_mm: R.crackD, edge_hole: R.edgeStrip, edge_slug: R.edgeSlug, Tmax_C: R.Tmax, tool_life_strokes: D.life.N, punch_vm_MPa: R.toolP && R.toolP.vmMax, punch_s1_MPa: R.toolP && R.toolP.s1Max, numerics: R.numerics }, null, 2), 'Summary JSON copied.'); });
    ['#wL', '#wC', '#wQ', '#wF'].forEach(id => { const upd = () => { $(id + 'v').textContent = $(id).value; }; upd(); $(id).addEventListener('input', () => { upd(); if (doe) { scoreDoe(); renderDoe(); } }); });
    $('#doeRun').addEventListener('click', runDoe);
    $('#doeShow').addEventListener('change', renderDoe);
    $('#doeYk').addEventListener('change', () => { const d = { rp: '0.01, 0.05, 0.1, 0.2', pcl: '0.05, 0.1, 0.2, 0.3', t: '1, 2, 3, 4', mat: 'dp780, dp980, cp1000, ms1500', rd: '0.01, 0.05, 0.1, 0.2', mu: '0.05, 0.1, 0.15' }; $('#doeY').value = d[$('#doeYk').value]; });
    $('#cUse').addEventListener('click', useCustom);
    $('#kBase').addEventListener('change', () => { S.kBase = clampNum($('#kBase').value, 1e-9, 1e-2, 2e-5); save(); rederive(); });
    $('#wLim').addEventListener('change', () => { S.wLim = clampNum($('#wLim').value, 0.002, 1, 0.03); save(); rederive(); });
    $('#calib').addEventListener('click', () => {
      const obs = parseFloat($('#obsLife').value); if (!R || !(obs > 0)) { $('#calMsg').textContent = 'Run a simulation for the current setup, then enter the observed strokes.'; return; }
      const cur = D.life.N; if (!isFinite(cur)) { $('#calMsg').textContent = 'No wear predicted for this setup; cannot calibrate.'; return; }
      S.kcal = S.kcal * cur / obs; save(); rederive();
      $('#calMsg').textContent = `K scaled ×${S.kcal.toFixed(2)}: the model now predicts ${fmtN(D.life.N)} strokes for this setup. Other designs are compared on the same basis.`;
    });
    if (S.kcal !== 1) $('#calMsg').textContent = `Calibration active: K ×${S.kcal.toFixed(2)}.`;
    viewerInit();
    initDesigner(); initLife();
    mdSel = S.mat; renderMatTable(); renderMatDetail(); renderTooling(); renderMethod();
    run();
  }
  window.SCFEM = { buildP: (over) => { readForm(); return buildP(S, over); }, matById, lubById, coatById, get V3() { return V3; }, get R() { return R; }, get D() { return D; }, get LIFE() { return LIFE; }, set LIFE(v) { LIFE = v; renderLife(); }, get S() { return S; }, lifeCalc: (a, b) => lifeCalc(a, b) };
  function rederive() { if (!R) { renderLife(); return; } const keep = R.input; keep.tool = S.tool; keep.coat = S.coat; keep.lub = S.lub; D = derive(R, keep); renderKpis(); drawLoad(); renderAdvisor(); if ($('#tWear').checked) applyWearMap(); renderLife(); }
  init();
}
