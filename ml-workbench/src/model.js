/* ===== Model page: model choice, hyperparameters, comparison ===== */
function hpRow(p, val, pre, task) {
  if (p.task && p.task !== task) return '';
  const id = pre + 'hp-' + p.id;
  if (p.type === 'sel') return `<div class="row"><label for="${id}">${p.label}</label><select id="${id}" data-hp="${p.id}">${p.opts.map(o => `<option value="${o}"${o == val ? ' selected' : ''}>${o}</option>`).join('')}</select></div>`;
  if (p.type === 'range') return `<div class="row"><label for="${id}">${p.label}</label><output>${val}</output><input type="range" id="${id}" data-hp="${p.id}" min="${p.min}" max="${p.max}" step="${p.step || 1}" value="${val}"></div>`;
  if (p.type === 'check') return `<label class="chk" for="${id}"><span>${p.label}</span><input type="checkbox" id="${id}" data-hp="${p.id}"${val ? ' checked' : ''}></label>`;
  if (p.type === 'layers') return `<div class="layers"><div class="lhead"><span>${p.label}</span><span><button class="mini" data-lay="rm" aria-label="Remove a layer">−</button><b>${val.length}</b><button class="mini" data-lay="add" aria-label="Add a layer">+</button></span></div>${val.map((n, l) => `<div class="lrow"><span>Layer ${l + 1} neurons</span><span><button class="mini" data-neu="${l}" data-d="-1" aria-label="Fewer neurons in layer ${l + 1}">−</button><b>${n}</b><button class="mini" data-neu="${l}" data-d="1" aria-label="More neurons in layer ${l + 1}">+</button></span></div>`).join('')}${val.length ? '' : '<p class="hint">No hidden layers: a linear model.</p>'}</div>`;
  return '';
}
const hpHTML = (type, hp, pre, task) => M.REG[type].params.map(p => hpRow(p, hp[p.id], pre, task)).join('');
function onHP(e, hp, type, apply) {
  const t = e.target, b = t.closest('button'); let id = t.dataset.hp;
  if (id) { const p = M.REG[type].params.find(q => q.id === id); hp[id] = p.type === 'check' ? t.checked : (p.type === 'range' || typeof p.def === 'number') ? +t.value : t.value; if (p.type === 'range' && t.previousElementSibling) t.previousElementSibling.textContent = t.value; apply(id, !!p.live); return; }
  if (b && b.dataset.lay) { if (b.dataset.lay === 'add' && hp.hidden.length < 6) hp.hidden.push(hp.hidden.length ? Math.max(2, hp.hidden[hp.hidden.length - 1]) : 8); if (b.dataset.lay === 'rm') hp.hidden.pop(); apply('hidden', false); }
  else if (b && b.dataset.neu !== undefined) { const l = +b.dataset.neu; hp.hidden[l] = clamp(hp.hidden[l] + (+b.dataset.d) * (hp.hidden[l] >= 16 ? 4 : hp.hidden[l] >= 8 ? 2 : 1), 1, 128); apply('hidden', false); }
}
const modelsFor = task => Object.keys(M.REG).filter(k => M.REG[k].tasks.includes(task));
SHOW.model = () => {
  const task = ST.cfg.task, list = modelsFor(task); if (!list.includes(ST.model)) ST.model = task === 'reg' ? 'gbm' : 'gbm';
  const n = U.validRows(ST.D, ST.cfg).length;
  $('#mSub').textContent = `${task === 'reg' ? 'Regression' : 'Classification'}: predicting “${tname()}” from ${ST.cfg.features.length} input column${ST.cfg.features.length === 1 ? '' : 's'} (${n.toLocaleString()} usable rows).`;
  $('#mList').innerHTML = list.map(k => { const m = M.REG[k], slow = (k === 'gp' && n > 1500) ? '<em class="warn">capped at 1,500 rows</em>' : ''; return `<button class="mcard" data-m="${k}" aria-pressed="${k === ST.model}"><b>${m.name}</b><div class="tags">${m.tags.map(t => `<em>${t}</em>`).join('')}${slow}</div><span>${m.best}</span></button>`; }).join('');
  renderHP();
};
function renderHP() { const m = M.REG[ST.model]; $('#hpTitle').textContent = m.name; $('#hpAbout').textContent = m.best; $('#hpForm').innerHTML = hpHTML(ST.model, ST.hp[ST.model], 'm', ST.cfg.task); }
$('#mList').addEventListener('click', e => { const b = e.target.closest('.mcard'); if (!b) return; ST.model = b.dataset.m; $$('.mcard').forEach(q => q.setAttribute('aria-pressed', q === b)); renderHP(); });
['input', 'change', 'click'].forEach(ev => $('#hpForm').addEventListener(ev, e => {
  const t = e.target; if (ev === 'click' && !t.closest('.mini')) return; if (ev === 'input' && t.type !== 'range') return; if (ev === 'change' && t.type === 'range') return;
  onHP(e, ST.hp[ST.model], ST.model, (id, live) => { if (id === 'hidden') renderHP(); if (live && TR && TR.type === ST.model && !TR.done) TR.model.hp[id] = ST.hp[ST.model][id]; });
}));
$('#hpReset').addEventListener('click', () => { ST.hp[ST.model] = M.defaults(ST.model); renderHP(); });
$('#trainBtn').addEventListener('click', () => startTraining(ST.model));

/* ---------- comparison ---------- */
let CMP = null;
$('#cmpBtn').addEventListener('click', () => runCompare());
async function runCompare() {
  if (CMP && CMP.running) { CMP.stop = true; return; }
  let P; try { P = A.prepare(ST.D, ST.cfg); } catch (e) { toast(e.message); return; }
  const list = modelsFor(ST.cfg.task); CMP = { running: true, stop: false, rows: [], P }; $('#board').hidden = false; $('#board').scrollIntoView({ behavior: RM ? 'auto' : 'smooth', block: 'start' }); $('#cmpBtn').textContent = 'Stop comparison';
  const useVal = P.va.idx.length > 0, setName = useVal ? 'validation' : 'test';
  $('#boardNote').textContent = `Each model with its current settings, scored on the ${setName} rows. Test scores are shown for reference; pick by ${setName}.`;
  for (const [q, type] of list.entries()) {
    if (CMP.stop) break; $('#boardBar').style.width = (q / list.length * 100) + '%';
    const row = { type, name: M.REG[type].name, status: 'training' }; CMP.rows.push(row); renderBoard();
    try {
      const hp = { ...ST.hp[type] }, m = M.create(type, hp, { d: P.prep.d, task: P.tgt.task, k: P.tgt.k }), t0 = performance.now(); m.setData(P.tr.X, P.tr.y, P.va);
      let fin = false, tl = performance.now(); while (!fin && !CMP.stop) { fin = m.step(); if (performance.now() - tl > 30) { const [a, b] = m.progress(); row.status = `training ${Math.round(a / b * 100)}%`; renderBoard(); await tick(); tl = performance.now(); } }
      const F = A.wrap(m, P, type, hp); F.cfgVer = ST.cfgVer; row.F = F; row.ms = performance.now() - t0;
      row.va = useVal ? A.evaluate(F, P, P.sp.va) : null; row.te = A.evaluate(F, P, P.sp.te); row.status = 'done';
    } catch (e) { row.status = 'failed: ' + e.message; }
    renderBoard(); await tick();
  }
  $('#boardBar').style.width = '100%'; CMP.running = false; $('#cmpBtn').textContent = 'Compare all models'; renderBoard();
}
function renderBoard() {
  const reg = ST.cfg.task === 'reg', key = r => { const e = r.va || r.te; return e ? (reg ? e.m.r2 : e.m.acc) : -Infinity; };
  const rows = CMP.rows.slice().sort((a, b) => key(b) - key(a)), best = rows.find(r => r.status === 'done');
  const met = e => e ? (reg ? `${fmt(e.m.r2, 3)} <span class="hint">R²</span> · ${fmt(e.m.rmse, 3)} <span class="hint">RMSE</span>` : `${pct(e.m.acc)} <span class="hint">acc</span> · ${fmt(e.m.f1, 3)} <span class="hint">F1</span>`) : '–';
  $('#boardTable').innerHTML = `<table class="tb"><thead><tr><th>#</th><th>Model</th><th>Validation</th><th>Test</th><th>Time</th><th></th></tr></thead><tbody>${rows.map((r, i) => `<tr class="${r === best ? 'best' : ''}"><td>${r.status === 'done' ? i + 1 : ''}</td><td>${esc(r.name)}${r.status !== 'done' ? ` <span class="hint">${esc(r.status)}</span>` : ''}</td><td>${met(r.va)}</td><td>${met(r.te)}</td><td>${r.ms ? (r.ms < 1000 ? Math.round(r.ms) + ' ms' : (r.ms / 1000).toFixed(1) + ' s') : ''}</td><td>${r.F ? `<button class="btn sm" data-use="${r.type}">Use</button>` : ''}</td></tr>`).join('')}</tbody></table>`;
}
$('#boardTable').addEventListener('click', e => { const b = e.target.closest('[data-use]'); if (!b) return; const r = CMP.rows.find(q => q.type === b.dataset.use); if (!r || !r.F) return; ST.model = r.type; adoptModel(r.F); toast(`${r.name} is now the active model`); go('results'); });
