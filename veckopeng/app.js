/* Veckopeng – UI. Talks to the Apps Script web app, or runs on demo data. */
(function () {
  'use strict';
  const E = window.Engine;
  const $ = s => document.querySelector(s);
  const kr = new Intl.NumberFormat('sv-SE', { maximumFractionDigits: 0 });
  const money = v => kr.format(Math.round(v)) + ' kr';
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dShort = s => { const d = E.fromIso(s); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };
  const dLong = s => { const d = E.fromIso(s); return DOW[d.getUTCDay()] + ' ' + d.getUTCDate() + ' ' + MON[d.getUTCMonth()]; };
  function isoWeek(s) { const d = E.fromIso(s); const t = new Date(d.getTime()); t.setUTCDate(t.getUTCDate() + 3 - ((t.getUTCDay() + 6) % 7)); const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 4)); return 1 + Math.round(((t - y) / 864e5 - 3 + ((y.getUTCDay() + 6) % 7)) / 7); }
  const todayIso = () => { const n = new Date(); return E.iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))); };

  // ------------------------------------------------------------------ storage
  const store = {
    get(k) { try { return localStorage.getItem('veckopeng.' + k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('veckopeng.' + k, v); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem('veckopeng.' + k); } catch (e) { /* ignore */ } }
  };

  const state = {
    mode: 'demo', url: store.get('url') || '', token: store.get('token') || '',
    raw: [], aim: 10000, overrides: { rows: {}, merchants: {} }, sheets: [],
    a: null, tab: 'week', query: '', showAll: false, loading: false, error: ''
  };
  if (state.url && state.token) state.mode = 'live';

  // ------------------------------------------------------------------ API
  async function api(payload) {
    if (state.mode === 'demo') return demoApi(payload);
    let res;
    if (!payload || payload.action === 'data') {
      res = await fetch(state.url + (state.url.includes('?') ? '&' : '?') + 'action=data&token=' + encodeURIComponent(state.token));
    } else {
      res = await fetch(state.url, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(Object.assign({ token: state.token }, payload)) });
    }
    if (!res.ok) throw new Error('The sheet API answered ' + res.status + '. Check the web app URL in Settings.');
    const j = await res.json();
    if (!j.ok) throw new Error(j.error || 'The sheet API returned an error.');
    return j;
  }

  // In-memory stand-in for the Apps Script, used by the public demo.
  let demoRows = null;
  function demoApi(p) {
    if (!demoRows) demoRows = window.Demo.build(todayIso());
    const action = p && p.action || 'data';
    if (action === 'data') return Promise.resolve({ ok: true, rows: demoRows.map(r => Object.assign({}, r)), aim: state.aim || 12000, overrides: state.overrides, sheets: ['Demo 2026'] });
    if (action === 'add') {
      const empty = demoRows.find(r => r.a === p.date && !r.c && (r.e === '' || r.e == null));
      if (empty) Object.assign(empty, { b: p.bank, c: p.desc, d: p.category, e: p.amount });
      else {
        let i = demoRows.length; for (let k = demoRows.length - 1; k >= 0; k--) if (demoRows[k].a <= p.date) { i = k + 1; break; }
        demoRows.splice(i, 0, { row: 0, sheet: 'Demo 2026', a: p.date, b: p.bank, c: p.desc, d: p.category, e: p.amount });
        demoRows.forEach((r, k) => { r.row = k + 2; });
      }
      return Promise.resolve({ ok: true, sheet: 'Demo 2026', row: 0 });
    }
    const find = x => demoRows.find(r => r.row === x.row);
    if (action === 'update') { const r = find(p); if (p.category !== undefined) r.d = p.category; if (p.desc !== undefined) r.c = p.desc; if (p.amount !== undefined) r.e = p.amount; if (p.bank !== undefined) r.b = p.bank; return Promise.resolve({ ok: true }); }
    if (action === 'updateMany') { p.items.forEach(it => { find(it).d = it.category; }); return Promise.resolve({ ok: true }); }
    if (action === 'clear') { const r = find(p); r.c = ''; r.d = ''; r.e = ''; return Promise.resolve({ ok: true }); }
    if (action === 'override') { const b = p.scope === 'merchant' ? state.overrides.merchants : state.overrides.rows; if (p.value) b[p.id] = p.value; else delete b[p.id]; return Promise.resolve({ ok: true, overrides: state.overrides }); }
    if (action === 'aim') return Promise.resolve({ ok: true, aim: Number(p.aim) });
    return Promise.reject(new Error('Unknown action'));
  }

  async function load() {
    state.loading = true; state.error = ''; render();
    try {
      const j = await api({ action: 'data' });
      state.raw = j.rows; state.aim = Number(store.get('aim')) || j.aim || 10000;
      state.overrides = j.overrides || { rows: {}, merchants: {} };
      state.sheets = j.sheets || [];
      recompute();
    } catch (e) {
      state.error = e.message === 'Failed to fetch' ? 'Could not reach the sheet. Check your connection and the web app URL in Settings.' : e.message;
    }
    state.loading = false; render();
  }

  function recompute() {
    state.a = E.analyse(state.raw, { overrides: state.overrides, monthlyAim: state.aim, today: todayIso() });
    fillFormOptions();
  }

  // ------------------------------------------------------------------ render
  function render() {
    const a = state.a;
    $('#modePill').hidden = state.mode !== 'demo';
    $('#modePill').textContent = 'Demo data';
    $('#weekLabel').textContent = a && !a.empty ? 'Week ' + isoWeek(a.targetWeek) + ', ' + dShort(a.targetWeek) + ' – ' + dShort(a.targetWeekEnd) : '';
    document.querySelectorAll('.tab').forEach(b => { if (b.dataset.tab === state.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    ['week', 'forecast', 'ledger', 'settings'].forEach(t => { $('#view-' + t).hidden = t !== state.tab; });
    const v = $('#view-' + state.tab);
    if (state.tab === 'settings') { v.innerHTML = settingsHtml(); bindSettings(); return; }
    if (state.loading && !a) { v.innerHTML = '<p class="loading">Reading your sheet…</p>'; return; }
    if (state.error) { v.innerHTML = '<div class="panel empty"><h2>Could not load the sheet</h2><p>' + esc(state.error) + '</p><div class="btn-row"><button class="secondary" data-act="reload">Try again</button><button class="secondary" data-go="settings">Open Settings</button></div></div>'; return; }
    if (!a || a.empty) { v.innerHTML = '<div class="panel empty"><h2>No expenses yet</h2><p>Add your first expense with the form. The forecast appears after a few weeks of data.</p></div>'; return; }
    if (state.tab === 'week') v.innerHTML = weekHtml(a);
    if (state.tab === 'forecast') v.innerHTML = forecastHtml(a);
    if (state.tab === 'ledger') { v.innerHTML = ledgerHtml(a); const q = $('#q'); if (q && state.focusSearch) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }

  // ---------------------------------------------------------------- this week
  function stripSvg(c, max) {
    const W = 300, x = v => Math.min(W, (v / max) * W);
    const over = c.spent > c.budget;
    return '<svg viewBox="0 0 ' + W + ' 34" preserveAspectRatio="none" role="img" aria-label="' + esc(c.category + ': likely ' + money(c.low) + ' to ' + money(c.high) + ', budget ' + money(c.budget) + ', spent ' + money(c.spent)) + '">' +
      '<rect x="0" y="16" width="' + W + '" height="2" rx="1" fill="#E9EEF0"/>' +
      '<rect x="' + x(c.low) + '" y="6" width="' + Math.max(4, x(c.high) - x(c.low)) + '" height="22" rx="11" fill="#F3DFA6" stroke="#D9A21B" stroke-width="1.5" data-tip="Likely range: ' + money(c.low) + ' – ' + money(c.high) + '<br>Expected: ' + money(c.forecast) + '"/>' +
      '<rect x="0" y="13" width="' + Math.max(c.spent > 0 ? 4 : 0, x(c.spent)) + '" height="8" rx="4" fill="' + (over ? '#A8243A' : '#2D5B78') + '" data-tip="Spent so far: ' + money(c.spent) + '"/>' +
      '<rect x="' + (x(c.budget) - 1.5) + '" y="2" width="3" height="30" rx="1.5" fill="#18232E" data-tip="Suggested budget: ' + money(c.budget) + '"/>' +
      '</svg>';
  }

  function weekHtml(a) {
    const spent = a.categories.reduce((s, c) => s + c.spent, 0);
    const left = a.budgetTotal - spent;
    const pct = a.budgetTotal ? Math.min(100, spent / a.budgetTotal * 100) : 0;
    const max = Math.max(...a.categories.map(c => Math.max(c.high, c.spent, c.budget)), 100) * 1.08;
    const daysLeft = Math.max(1, Math.round((E.fromIso(a.targetWeekEnd) - E.fromIso(a.today < a.targetWeek ? a.targetWeek : a.today)) / 864e5) + 1);
    const planning = a.today < a.targetWeek;
    let h = '<div class="panel hero">' +
      '<h1 class="left' + (left < 0 ? ' over' : '') + '">' + (left < 0 ? money(-left) + ' over' : money(left) + ' left') + '</h1>' +
      '<p class="sub">' + (planning
        ? 'Suggested day-to-day budget for next week, ' + dShort(a.targetWeek) + ' – ' + dShort(a.targetWeekEnd) + ': ' + money(a.budgetTotal) + '.'
        : 'Spent ' + money(spent) + ' of a ' + money(a.budgetTotal) + ' day-to-day budget. ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') + ' to go, about ' + money(Math.max(0, left) / daysLeft) + ' a day.') + '</p>' +
      '<div class="meter' + (left < 0 ? ' over' : '') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div></div>';

    h += '<div class="panel"><h2>By category</h2><div class="strip">';
    for (const c of a.categories) {
      if (c.forecast < 5 && c.spent === 0 && c.high < 20) continue;
      const over = c.spent > c.budget;
      h += '<div class="strip-row"><div class="strip-name">' + esc(c.category) + '<small>expect ' + money(c.forecast) + '</small></div>' +
        stripSvg(c, max) +
        '<div class="strip-fig"><b class="' + (over ? 'over' : '') + '">' + money(c.spent) + '</b><small>of ' + money(c.budget) + '</small></div></div>';
    }
    h += '</div><div class="legend"><span><i class="lg-band"></i>Likely range</span><span><i class="lg-budget"></i>Suggested budget</span><span><i class="lg-spent"></i>Spent this week</span></div></div>';

    // Plain-language reading of the numbers.
    const monthlyFlex = a.expected * 365.25 / 12 / 7;
    h += '<div class="panel"><h2>Against your monthly aim</h2><div class="facts" style="margin-top:14px">' +
      '<div class="fact"><b>' + money(a.aim) + '</b><span>monthly aim (no rent or investments)</span></div>' +
      '<div class="fact"><b>' + money(a.fixedMonthly) + '</b><span>subscriptions and bills a month</span></div>' +
      '<div class="fact"><b>' + money(monthlyFlex) + '</b><span>day-to-day spend a month at your current pace</span></div>' +
      '</div>';
    const notes = [];
    if (a.expected > a.allowance + 1) notes.push(['warn', 'At your usual pace you would spend about ' + money(a.expected) + ' a week, ' + money(a.expected - a.allowance) + ' more than the aim leaves room for. The budgets above are scaled down to fit, but never below what a quieter week of yours has looked like.']);
    if (!a.aimReachable) notes.push(['warn', 'Even your quieter weeks add up to more than the aim allows after fixed costs. Either the aim or the fixed costs need to move; trimming day-to-day spending alone will not get there.']);
    if (a.instalmentsMonthly > 0) notes.push([a.instalmentsMonthly > a.aim * 0.25 ? 'warn' : '', 'Klarna-style instalments are left out of the forecast, but they averaged ' + money(a.instalmentsMonthly) + ' a month over the last three months. That money still leaves your account.']);
    h += notes.map(n => '<p class="note ' + n[0] + '" style="margin-top:16px">' + n[1] + '</p>').join('') + '</div>';
    return h;
  }

  // ---------------------------------------------------------------- forecast / learning
  function historySvg(c, weeks) {
    const n = Math.min(26, c.history.length);
    const y = c.history.slice(-n), wk = weeks.slice(-n);
    const off = c.history.length - n;
    const preds = {}; c.backtest.forEach(b => { if (b.i >= off) preds[b.i - off] = b.predicted; });
    const W = 600, H = 150, padL = 40, padB = 20, padT = 6;
    const max = Math.max(...y, ...Object.values(preds), c.forecast, 1) * 1.1;
    const bw = (W - padL) / (n + 1);
    const yy = v => padT + (H - padB - padT) * (1 - v / max);
    const step = Math.pow(10, Math.floor(Math.log10(max))) * (max / Math.pow(10, Math.floor(Math.log10(max))) > 5 ? 2 : 1);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Weekly ' + esc(c.category) + ' spending and what the model predicted">';
    for (let g = 0; g <= max; g += step) s += '<line x1="' + padL + '" x2="' + W + '" y1="' + yy(g) + '" y2="' + yy(g) + '" stroke="#E9EEF0"/><text class="axis" x="' + (padL - 6) + '" y="' + (yy(g) + 4) + '" text-anchor="end">' + kr.format(g) + '</text>';
    y.forEach((v, i) => {
      const x = padL + i * bw + 2, h = Math.max(0, H - padB - yy(v));
      s += '<rect x="' + x + '" y="' + (H - padB - Math.max(h, v > 0 ? 2 : 0)) + '" width="' + Math.max(2, bw - 4) + '" height="' + Math.max(h, v > 0 ? 2 : 0) + '" rx="3" fill="#2D5B78"/>';
      s += '<rect x="' + (x - 2) + '" y="0" width="' + bw + '" height="' + (H - padB) + '" fill="transparent" data-tip="Week of ' + dShort(wk[i]) + '<br>Spent ' + money(v) + (preds[i] !== undefined ? '<br>Model expected ' + money(preds[i]) : '') + '"/>';
      if (i % 4 === 0) s += '<text class="axis" x="' + (x + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + dShort(wk[i]) + '</text>';
    });
    const pts = Object.keys(preds).map(Number).sort((p, q) => p - q).map(i => [padL + i * bw + bw / 2, yy(preds[i])]);
    const nx = padL + n * bw + bw / 2;
    pts.push([nx, yy(c.forecast)]);
    if (pts.length > 1) s += '<polyline points="' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '" fill="none" stroke="#D9A21B" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
    s += '<rect x="' + (nx - bw / 2 + 3) + '" y="' + yy(c.high) + '" width="' + (bw - 6) + '" height="' + Math.max(2, yy(c.low) - yy(c.high)) + '" rx="3" fill="#F3DFA6" stroke="#D9A21B" stroke-width="1.5" data-tip="This week: expect ' + money(c.forecast) + '<br>Likely ' + money(c.low) + ' – ' + money(c.high) + '"/>';
    return s + '</svg>';
  }

  function forecastHtml(a) {
    let h = '<div class="panel"><h2>How the forecast learns</h2><p style="margin-top:10px;max-width:62ch">Every time the app loads, it rebuilds the model from all completed weeks in the sheet, so each finished week is new training data. For each category it replays your history week by week, lets ' + E.MODELS.length + ' candidate forecasting methods predict each week from the weeks before it, and keeps the one that was closest to what actually happened, with recent weeks counting more. The likely range comes from how far off the winning method has been.</p>' +
      '<div class="facts" style="margin-top:16px"><div class="fact"><b>' + a.weeksOfHistory + '</b><span>completed weeks learned from</span></div>' +
      (a.classifierAccuracy ? '<div class="fact"><b>' + Math.round(a.classifierAccuracy.accuracy * 100) + '%</b><span>of your own category choices the classifier gets right in a held-out test</span></div>' : '') +
      '<div class="fact"><b>' + a.txs.filter(t => t.categorySource === 'model').length + '</b><span>rows without a category, filled in by the classifier</span></div></div></div>';

    for (const c of a.categories) {
      if (!c.history.some(v => v > 0)) continue;
      const better = c.skill != null ? Math.round(c.skill * 100) : null;
      h += '<div class="panel cat-card"><div class="cat-head"><h3>' + esc(c.category) + '</h3><span class="muted small">' + esc(c.model.label) + '</span></div>' +
        '<p class="small muted">Expect ' + money(c.forecast) + ' this week (likely ' + money(c.low) + ' – ' + money(c.high) + '). Typical miss: ' + (c.mae != null ? money(c.mae) : 'n/a') +
        (better != null ? (better > 0 ? ', ' + better + '% closer than just repeating last week.' : ', no better than repeating last week yet; this category is hard to predict.') : '.') + '</p>' +
        '<div class="chart">' + historySvg(c, a.weeks) + '</div>' +
        '<div class="chart-legend"><span><i class="lg-bar"></i>Spent that week</span><span><i class="lg-line"></i>What the model expected beforehand</span></div>' +
        '<details><summary>Show as table</summary><table class="data"><thead><tr><th>Week of</th><th class="num">Spent</th><th class="num">Expected</th></tr></thead><tbody>' +
        c.history.map((v, i) => { const b = c.backtest.find(x => x.i === i); return '<tr><td>' + dShort(a.weeks[i]) + '</td><td class="num">' + money(v) + '</td><td class="num">' + (b ? money(b.predicted) : '') + '</td></tr>'; }).slice(-26).reverse().join('') +
        '</tbody></table></details></div>';
    }

    // What the forecaster leaves out, and why. Each can be flipped.
    const ignored = a.txs.filter(t => t.status === 'ignored' && t.amount < 0 && t.date >= E.addDays(a.targetWeek, -90));
    const groups = {};
    ignored.forEach(t => { (groups[t.reason] = groups[t.reason] || []).push(t); });
    h += '<div class="panel"><h2>Left out of the forecast</h2><p class="small muted" style="margin-top:6px">Last 90 days. Investments, transfers, trips, Klarna-style instalments and unusually large one-off purchases do not shape your weekly budget. If something here is really part of your normal week, count it and the model relearns immediately.</p>';
    for (const [reason, list] of Object.entries(groups).sort((x, y) => y[1].length - x[1].length)) {
      const sum = list.reduce((s, t) => s - t.amount, 0);
      h += '<details style="margin-top:14px"><summary>' + esc(reason) + ' (' + list.length + ', ' + money(sum) + ')</summary>' +
        list.slice().reverse().map(t => txButton(t)).join('') + '</details>';
    }
    return h + '</div>';
  }

  // ---------------------------------------------------------------- ledger
  function txButton(t) {
    const chips = [];
    if (t.category) chips.push('<span class="chip' + (t.categorySource === 'model' ? ' guess' : '') + '">' + esc(t.category) + (t.categorySource === 'model' ? ' (suggested)' : '') + '</span>');
    if (t.status === 'ignored') chips.push('<span class="chip off">Not in forecast</span>');
    return '<button class="tx" data-key="' + esc(t.sheet + ':' + t.row) + '"><span class="d">' + esc(t.desc || '(no description)') + '</span>' +
      '<span class="a' + (t.amount > 0 ? ' in' : '') + '">' + (t.amount > 0 ? '+' : '') + money(t.amount) + '</span>' +
      '<span class="m">' + esc(t.bank) + chips.join('') + '</span></button>';
  }

  function ledgerHtml(a) {
    const q = state.query.trim().toLowerCase();
    let list = a.txs.slice().reverse();
    if (q) list = list.filter(t => (t.desc + ' ' + t.category + ' ' + t.bank + ' ' + Math.abs(t.amount)).toLowerCase().includes(q));
    const cutoff = E.addDays(a.today, -45);
    const shown = state.showAll || q ? list : list.filter(t => t.date >= cutoff);
    const guesses = a.txs.filter(t => t.categorySource === 'model' && t.amount < 0);
    let h = '';
    if (guesses.length) {
      h += '<div class="panel"><h2>' + guesses.length + ' rows have no category</h2><p class="small muted" style="margin-top:6px">The classifier has a suggestion for each (shown in yellow below). Writing them fills only the empty cells in the Catogory column, so your sheet\'s own summaries pick them up too. Check a few first.</p>' +
        '<div class="btn-row"><button class="secondary" data-act="fill-cats">Write ' + guesses.length + ' suggested categories to the sheet</button></div></div>';
    }
    h += '<div class="toolbar"><input type="search" id="q" placeholder="Search description, category or amount" value="' + esc(state.query) + '" aria-label="Search transactions"></div>';
    let day = '';
    let body = '';
    for (const t of shown) {
      if (t.date !== day) { if (day) body += '</div>'; day = t.date; body += '<div class="day"><h3>' + dLong(t.date) + '</h3>'; }
      body += txButton(t);
    }
    if (day) body += '</div>';
    h += body || '<p class="muted">Nothing matches that search.</p>';
    if (!state.showAll && !q && list.length > shown.length) h += '<div class="btn-row"><button class="secondary" data-act="show-all">Show all ' + list.length + ' rows</button></div>';
    return h;
  }

  // ---------------------------------------------------------------- settings
  function settingsHtml() {
    return '<div class="panel"><h2>Connect your sheet</h2>' +
      '<p class="small muted" style="margin-top:6px;max-width:62ch">The app talks to your Google Sheet through a small Apps Script web app that you deploy from your own Google account. The URL and access token are kept only in this browser. Without them the app shows invented demo data.</p>' +
      '<form id="setForm"><label for="sUrl">Web app URL</label><input id="sUrl" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="' + esc(state.url) + '">' +
      '<label for="sTok">Access token</label><input id="sTok" type="password" autocomplete="off" value="' + esc(state.token) + '">' +
      '<label for="sAim">Monthly aim, excluding rent and investments (kr)</label><input id="sAim" inputmode="numeric" value="' + esc(state.aim) + '">' +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" type="submit">Save and connect</button>' +
      (state.mode === 'live' ? '<button class="secondary" type="button" data-act="demo">Switch to demo data</button>' : '') +
      '<button class="danger" type="button" data-act="forget">Forget this device</button></div><p class="form-msg" id="setMsg" role="status"></p></form></div>' +
      '<div class="panel"><h2>What the app changes in your sheet</h2><p class="small" style="margin-top:8px;max-width:62ch">Only columns B to E (Bank, Description, Catogory, Amount). A new expense goes into the empty row that already exists for its date. If that day is full, one row is inserted inside the day, so the weekly and monthly sums that cover the date include it. Clearing a row empties its description, category and amount but keeps the row, so no formula that points at it breaks. Which items count as one-offs is stored in the script, not in the sheet.</p></div>';
  }

  function bindSettings() {
    $('#setForm').addEventListener('submit', async e => {
      e.preventDefault();
      const url = $('#sUrl').value.trim(), tok = $('#sTok').value.trim(), aim = Number($('#sAim').value.replace(/\s/g, ''));
      const msg = $('#setMsg');
      if (aim > 0) { state.aim = aim; store.set('aim', String(aim)); }
      if (!url && !tok) { msg.textContent = 'Saved. Using demo data until you add a URL and token.'; if (state.a) recompute(); return; }
      if (!/^https:\/\/script\.google(usercontent)?\.com\//.test(url)) { msg.className = 'form-msg err'; msg.textContent = 'The URL should start with https://script.google.com/macros/s/ and end in /exec.'; return; }
      if (!tok) { msg.className = 'form-msg err'; msg.textContent = 'Paste the access token that setup() printed in the Apps Script log.'; return; }
      state.url = url; state.token = tok; state.mode = 'live'; store.set('url', url); store.set('token', tok);
      msg.className = 'form-msg'; msg.textContent = 'Connecting…';
      state.a = null; await load();
      if (!state.error) { toast('Connected to ' + (state.sheets.join(', ') || 'your sheet')); state.tab = 'week'; render(); }
      else { state.tab = 'settings'; render(); $('#setMsg').className = 'form-msg err'; $('#setMsg').textContent = state.error; }
    });
  }

  // ------------------------------------------------------------------ add form
  function fillFormOptions() {
    const a = state.a; if (!a) return;
    const cats = E.CATEGORIES.concat(a.tripCategories || []);
    const sel = $('#fCat'); const cur = sel.value;
    sel.innerHTML = '<option value="">No category</option>' + cats.map(c => '<option>' + esc(c) + '</option>').join('');
    if (cur) sel.value = cur;
    const counts = {};
    a.txs.forEach(t => { if (t.desc && t.amount < 0 && !/^(kortk|autogiro|swish|betalning|open banking)/i.test(t.desc)) counts[t.desc.trim()] = (counts[t.desc.trim()] || 0) + 1; });
    $('#merchantList').innerHTML = Object.entries(counts).sort((x, y) => y[1] - x[1]).slice(0, 80).map(([d]) => '<option value="' + esc(d) + '">').join('');
    const banks = {}; a.txs.forEach(t => { if (t.bank) banks[t.bank] = (banks[t.bank] || 0) + 1; });
    const bsel = $('#fBank'); const bcur = bsel.value;
    bsel.innerHTML = Object.keys(banks).sort((x, y) => banks[y] - banks[x]).map(b => '<option>' + esc(b) + '</option>').join('') || '<option>Nordea</option>';
    if (bcur) bsel.value = bcur;
    if (!$('#fDate').value) $('#fDate').value = todayIso();
  }

  let catTouched = false;
  function updateSuggestion() {
    const a = state.a; if (!a || catTouched) return;
    const desc = $('#fDesc').value, amt = E.parseAmount($('#fAmount').value);
    const s = desc.trim().length >= 2 ? E.suggest(a.model, desc, amt, $('#fBank').value) : null;
    if (s) { $('#fCat').value = s.category; $('#catHint').textContent = 'Suggested from your history (' + Math.round(s.confidence * 100) + '% sure)'; }
    else $('#catHint').textContent = '';
  }

  async function submitAdd(e) {
    e.preventDefault();
    const msg = $('#addMsg'); msg.className = 'form-msg'; msg.textContent = '';
    const amt = E.parseAmount($('#fAmount').value);
    const desc = $('#fDesc').value.trim();
    if (!(amt > 0)) { msg.className = 'form-msg err'; msg.textContent = 'Enter an amount above 0.'; $('#fAmount').focus(); return; }
    if (!desc) { msg.className = 'form-msg err'; msg.textContent = 'Add a description, for example the shop.'; $('#fDesc').focus(); return; }
    const out = document.querySelector('input[name="dir"]:checked').value === 'out';
    const payload = { action: 'add', date: $('#fDate').value, bank: $('#fBank').value, desc, category: $('#fCat').value, amount: out ? -amt : amt };
    const btn = $('#addBtn'); btn.disabled = true; btn.textContent = 'Adding…';
    try {
      const r = await api(payload);
      toast('Added ' + money(amt) + ' ' + desc + (r.row ? ' to ' + r.sheet + ', row ' + r.row : ''));
      $('#fAmount').value = ''; $('#fDesc').value = ''; $('#catHint').textContent = ''; catTouched = false;
      $('#fDate').value = todayIso();
      closePanel();
      await load();
    } catch (err) {
      msg.className = 'form-msg err'; msg.textContent = err.message;
    } finally { btn.disabled = false; btn.textContent = 'Add to sheet'; }
  }

  // ------------------------------------------------------------------ edit dialog
  function openEdit(t) {
    const cats = E.CATEGORIES.concat(state.a.tripCategories || []);
    const counted = t.status !== 'ignored';
    const f = $('#editForm');
    f.innerHTML = '<h2 id="editTitle">' + esc(t.desc || 'Expense') + '</h2><p class="muted small" style="margin-top:4px">' + dLong(t.date) + ', ' + esc(t.sheet) + ' row ' + t.row + '</p>' +
      '<label for="eDesc">Description</label><input id="eDesc" value="' + esc(t.desc) + '">' +
      '<div class="row2"><div><label for="eAmt">Amount (kr)</label><input id="eAmt" inputmode="decimal" value="' + esc(String(t.amount).replace('.', ',')) + '"></div>' +
      '<div><label for="eCat">Category</label><select id="eCat"><option value="">No category</option>' + cats.map(c => '<option' + (c === (t.sheetCategory || '') ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></div></div>' +
      (t.categorySource === 'model' ? '<p class="hint">Suggested: ' + esc(t.category) + '. Save to write it to the sheet.</p>' : '') +
      (t.amount < 0 ? '<div class="note' + (counted ? '' : ' warn') + '" style="margin-top:16px"><p class="small"><b>' + (counted ? 'Counts toward your weekly forecast.' : 'Left out of the forecast.') + '</b> ' + esc(t.reason || '') + '</p>' +
        '<div class="btn-row" style="margin-top:8px"><button type="button" class="link" data-ov="row">' + (counted ? 'Treat as one-off' : 'Count this one') + '</button>' +
        '<button type="button" class="link" data-ov="merchant">' + (counted ? 'Always ignore ' : 'Always count ') + esc(t.merchant) + '</button>' +
        (t.overridden ? '<button type="button" class="link" data-ov="reset">Let the app decide</button>' : '') + '</div></div>' : '') +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" value="save" type="button" data-e="save">Save to sheet</button><button class="secondary" type="button" data-e="cancel">Cancel</button><button class="danger" type="button" data-e="clear">Clear row</button></div><p class="form-msg" id="eMsg" role="status"></p>';
    const dlg = $('#editDialog');
    const expect = { desc: t.desc, amount: t.amount };
    f.onclick = async ev => {
      const b = ev.target.closest('button'); if (!b) return;
      const m = $('#eMsg');
      try {
        if (b.dataset.e === 'cancel') return dlg.close();
        if (b.dataset.e === 'save') {
          const amount = E.parseAmount($('#eAmt').value);
          if (!isFinite(amount) || amount === 0) { m.className = 'form-msg err'; m.textContent = 'Amount must be a number other than 0.'; return; }
          b.disabled = true;
          await api({ action: 'update', sheet: t.sheet, row: t.row, expect, desc: $('#eDesc').value.trim(), amount, category: $('#eCat').value });
          dlg.close(); toast('Saved row ' + t.row); return load();
        }
        if (b.dataset.e === 'clear') {
          if (!confirm('Clear the description, category and amount in row ' + t.row + '? The row itself stays.')) return;
          await api({ action: 'clear', sheet: t.sheet, row: t.row, expect });
          dlg.close(); toast('Cleared row ' + t.row); return load();
        }
        if (b.dataset.ov) {
          let r;
          if (b.dataset.ov === 'reset') {
            await api({ action: 'override', scope: 'row', id: t.key, value: null });
            r = await api({ action: 'override', scope: 'merchant', id: t.merchant, value: null });
          } else {
            r = await api({ action: 'override', scope: b.dataset.ov, id: b.dataset.ov === 'row' ? t.key : t.merchant, value: counted ? 'ignored' : 'regular' });
          }
          state.overrides = r.overrides; recompute(); dlg.close(); render();
          toast(counted ? 'Left out of the forecast. Budgets updated.' : 'Counted in the forecast. Budgets updated.');
        }
      } catch (err) { m.className = 'form-msg err'; m.textContent = err.message; b.disabled = false; }
    };
    dlg.showModal();
  }

  async function fillCategories() {
    const items = state.a.txs.filter(t => t.categorySource === 'model' && t.amount < 0).map(t => ({ sheet: t.sheet, row: t.row, expect: { desc: t.desc, amount: t.amount }, category: t.category }));
    if (!confirm('Write ' + items.length + ' suggested categories into empty Catogory cells in your sheet?')) return;
    try {
      for (let i = 0; i < items.length; i += 100) await api({ action: 'updateMany', items: items.slice(i, i + 100) });
      toast('Wrote ' + items.length + ' categories'); load();
    } catch (err) { toast(err.message, true); load(); }
  }

  // ------------------------------------------------------------------ chrome
  let toastTimer;
  function toast(text, err) { const t = $('#toast'); t.textContent = text; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'toast'; }, 3600); }
  function openPanel() { $('#addPanel').classList.add('open'); $('#fab').setAttribute('aria-expanded', 'true'); setTimeout(() => $('#fAmount').focus(), 50); }
  function closePanel() { $('#addPanel').classList.remove('open'); $('#fab').setAttribute('aria-expanded', 'false'); }

  document.addEventListener('click', e => {
    const tab = e.target.closest('.tab, [data-go]');
    if (tab) { state.tab = tab.dataset.tab || tab.dataset.go; state.focusSearch = false; render(); return; }
    const tx = e.target.closest('.tx');
    if (tx) { const [sheet, row] = tx.dataset.key.split(':'); const t = state.a.txs.find(x => x.sheet === sheet && String(x.row) === row); if (t) openEdit(t); return; }
    const act = e.target.closest('[data-act]');
    if (act) {
      const k = act.dataset.act;
      if (k === 'reload') load();
      if (k === 'show-all') { state.showAll = true; render(); }
      if (k === 'fill-cats') fillCategories();
      if (k === 'demo') { state.mode = 'demo'; state.a = null; load(); }
      if (k === 'forget') { ['url', 'token', 'aim'].forEach(store.del); state.url = state.token = ''; state.mode = 'demo'; state.a = null; demoRows = null; toast('Removed the URL and token from this browser'); load(); }
    }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'q') { state.query = e.target.value; state.focusSearch = true; render(); }
    if (e.target.id === 'fDesc' || e.target.id === 'fAmount') updateSuggestion();
  });
  $('#fCat').addEventListener('change', () => { catTouched = true; $('#catHint').textContent = ''; });
  $('#addForm').addEventListener('submit', submitAdd);
  $('#fab').addEventListener('click', () => ($('#addPanel').classList.contains('open') ? closePanel() : openPanel()));
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#addPanel').classList.contains('open')) closePanel(); });

  // Tooltips for chart marks (mouse and touch).
  const tip = $('#tip');
  function showTip(el, x, y) { tip.innerHTML = el.getAttribute('data-tip'); tip.hidden = false; const r = tip.getBoundingClientRect(); tip.style.left = Math.min(window.innerWidth - r.width - 8, Math.max(8, x - r.width / 2)) + 'px'; tip.style.top = Math.max(8, y - r.height - 12) + 'px'; }
  document.addEventListener('pointermove', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el, e.clientX, e.clientY); else tip.hidden = true; });
  document.addEventListener('pointerdown', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el && e.pointerType !== 'mouse') showTip(el, e.clientX, e.clientY); });

  load();
})();
