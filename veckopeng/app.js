/* Veckopeng – interface. Talks to Google Sheets through sheets.js, or runs on demo data. */
(function () {
  'use strict';
  const E = window.Engine, D = window.Defaults, G = window.GSheets;
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('veckopeng.' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('veckopeng.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
    del(k) { try { localStorage.removeItem('veckopeng.' + k); } catch (e) { /* ignore */ } }
  };
  const TABS = ['week', 'forecast', 'ledger', 'settings'];
  const S = {
    mode: null, screen: 'loading', tab: 'week', sheet: null, info: null, config: null, metadataId: null,
    raw: [], a: null, setup: null, error: '', busy: '', query: '', showAll: false, createOpen: false, catDraft: null
  };

  // ------------------------------------------------------------------ formatting
  let money = v => String(Math.round(v));
  const plain = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });
  const fmtDay = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const fmtLong = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  const dShort = s => fmtDay.format(E.fromIso(s));
  const dLong = s => fmtLong.format(E.fromIso(s));
  const todayIso = () => { const n = new Date(); return E.iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()))); };
  function currencySymbol(c) { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: c, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(p => p.type === 'currency').value; } catch (e) { return c; } }
  function setCurrency() { money = D.moneyFormatter(S.config.currency); $('#fCurrency').textContent = currencySymbol(S.config.currency); }
  const rowsText = n => plain.format(n) + (n === 1 ? ' row' : ' rows');
  const typeOptions = sel => Object.entries(D.TYPES).map(([k, t]) => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(t.label) + '</option>').join('');
  const currencyOptions = sel => D.CURRENCIES.concat(D.CURRENCIES.includes(sel) ? [] : [sel]).map(c => '<option' + (c === sel ? ' selected' : '') + '>' + c + '</option>').join('');

  // ------------------------------------------------------------------ settings model
  function defaultRules() { return { instalments: { on: true, words: D.INSTALMENT_WORDS.join(', ') }, transfers: { words: D.TRANSFER_WORDS.join(', ') } }; }
  function normalizeConfig(c) {
    c = Object.assign({}, c || {});
    c.v = 1;
    const seen = new Set();
    c.categories = (c.categories || []).filter(x => x && String(x.name || '').trim()).map(x => ({ name: String(x.name).trim(), type: D.TYPES[x.type] ? x.type : 'everyday', keywords: D.splitWords(x.keywords || []) }))
      .filter(x => { const k = D.fold(x.name); if (seen.has(k)) return false; seen.add(k); return true; });
    const r = defaultRules();
    c.rules = c.rules || r;
    c.rules.instalments = Object.assign({}, r.instalments, c.rules.instalments || {});
    c.rules.transfers = Object.assign({}, r.transfers, c.rules.transfers || {});
    c.overrides = Object.assign({ rows: {}, merchants: {} }, c.overrides || {});
    if (c.weekStart == null) c.weekStart = 1;
    if (!c.currency) c.currency = D.guessCurrency();
    if (c.expenseSign == null) c.expenseSign = -1;
    c.aim = Number(c.aim) || 0;
    c.tabs = c.tabs || [];
    return c;
  }
  let saveTimer = null;
  function persistConfig(now) {
    if (S.mode !== 'live') return Promise.resolve();
    clearTimeout(saveTimer);
    const run = () => G.saveConfig(S.sheet.id, S.config, S.metadataId).then(id => { S.metadataId = id; }).catch(e => toast('Could not save settings to the sheet. ' + e.message, true));
    if (now) return run();
    saveTimer = setTimeout(run, 600);
    return Promise.resolve();
  }
  function recompute() {
    S.a = E.analyse(S.raw, { config: S.config, today: todayIso() });
    fillForm();
  }

  // ------------------------------------------------------------------ flows
  function startDemo() {
    const d = window.Demo.build(todayIso());
    S.mode = 'demo'; S.sheet = null; S.config = normalizeConfig(d.config); S.raw = d.rows; S.metadataId = null; S.catDraft = null;
    setCurrency(); recompute(); S.screen = 'app'; S.tab = 'week'; S.error = ''; render();
  }
  function goWelcome() { S.mode = null; S.screen = 'welcome'; S.setup = null; S.error = ''; S.catDraft = null; render(); }
  function fail(e) {
    S.busy = '';
    if (e && e.code === 'auth' && S.sheet) S.screen = 'connect';
    if (S.screen === 'loading') { S.screen = 'error'; S.error = e && e.message; }
    toast(e && e.message || 'Something went wrong.', true);
    render();
  }
  // Must run straight from a click: Google only opens its sign-in window during a user action.
  const ensureToken = () => (G.hasToken() ? Promise.resolve() : G.signIn());

  function createSheet() {
    const currency = $('#wCurrency').value, aim = Number(String($('#wAim').value).replace(/[^\d.]/g, '')) || 0, weekStart = Number($('#wWeek').value);
    ensureToken().then(async () => {
      S.busy = 'Creating your sheet in Google Drive…'; render();
      const made = await G.createSpreadsheet('Veckopeng expenses');
      S.mode = 'live'; S.sheet = { id: made.id, title: made.title }; store.set('sheet', S.sheet);
      S.config = normalizeConfig({ tabs: [made.tab], expenseSign: 1, currency, aim, weekStart, dateOrder: 'dmy', categories: D.STARTER_CATEGORIES });
      S.metadataId = await G.saveConfig(made.id, S.config);
      S.raw = []; S.catDraft = null; setCurrency(); recompute();
      S.busy = ''; S.screen = 'app'; S.tab = 'week'; render();
      toast('Created “' + made.title + '” in your Google Drive');
      openPanel();
    }).catch(fail);
  }
  function pickSheet() {
    ensureToken().then(() => G.pick()).then(f => {
      if (!f) return;
      S.mode = 'live'; S.sheet = f; S.config = null; S.catDraft = null; store.set('sheet', f);
      return loadLive();
    }).catch(fail);
  }
  function continueLive() { ensureToken().then(loadLive).catch(fail); }

  async function loadLive() {
    S.screen = 'loading'; S.error = ''; S.mode = 'live'; render();
    try {
      const info = await G.inspect(S.sheet.id);
      S.info = info; S.sheet.title = info.title; store.set('sheet', S.sheet);
      const saved = info.saved && info.saved.config;
      if (!saved || !saved.tabs || !saved.tabs.length) return await startSetup(info);
      S.config = normalizeConfig(saved); S.metadataId = info.saved.metadataId;
      // Tabs are matched by id, so renaming a tab in Sheets keeps working.
      S.config.tabs = S.config.tabs.map(t => { const now = info.tabs.find(x => x.sheetId === t.sheetId); return now ? Object.assign(t, { title: now.title }) : null; }).filter(Boolean);
      if (!S.config.tabs.length) return await startSetup(info);
      setCurrency();
      await refreshData();
      S.screen = 'app'; if (!TABS.includes(S.tab)) S.tab = 'week';
    } catch (e) { return fail(e); }
    render();
  }
  async function refreshData() {
    if (S.mode === 'live') {
      const data = await G.readTabs(S.sheet.id, S.config.tabs);
      S.raw = G.toRaw(S.config.tabs, data);
    }
    recompute();
    // A category typed straight into the sheet joins the settings with a suggested type.
    if (S.a.newCategories && S.a.newCategories.length) {
      S.config.categories = S.config.categories.concat(S.a.newCategories.map(c => ({ name: c.name, type: c.type, keywords: [] })));
      S.catDraft = null;
      persistConfig(); recompute();
    }
  }

  // ------------------------------------------------------------------ setup of an existing sheet
  const WIDE = 25; // read A–Z while setting up, so any column can be picked
  async function startSetup(info) {
    const cands = info.tabs.filter(t => t.header);
    const main = cands.slice().sort((a, b) => (b.sample.length - a.sample.length) || (a.title < b.title ? 1 : -1))[0] || info.tabs[0];
    const loc = String(info.locale || '');
    let decimalComma = false;
    try { decimalComma = (1.5).toLocaleString(loc.replace('_', '-')).includes(','); } catch (e) { /* ignore */ }
    const prev = S.config && S.config.tabs.length ? S.config : null;
    const prevTab = prev && info.tabs.find(t => t.sheetId === prev.tabs[0].sheetId);
    const first = prevTab || main;
    S.setup = {
      info, tab: first.title, extra: new Set(prev ? prev.tabs.slice(1).map(t => t.title) : []), wide: {},
      headerRow: prevTab ? prev.tabs[0].headerRow : (first.header ? first.header.headerRow : 0),
      cols: Object.assign({}, prevTab ? prev.tabs[0].cols : (first.header ? first.header.cols : {})),
      currency: prev ? prev.currency : D.guessCurrency(info.timeZone, info.locale, first.sample.map(r => r.join(' ')).join(' ')),
      aim: prev ? prev.aim : D.findAim(first.sample),
      weekStart: prev ? prev.weekStart : D.guessWeekStart(info.timeZone, info.locale),
      dateOrder: prev && prev.dateOrder ? prev.dateOrder : (/_(US|PH)$/.test(loc) ? 'mdy' : 'dmy'), decimalComma,
      types: prev ? Object.fromEntries(prev.categories.map(c => [c.name, c.type])) : {},
      accepted: {}, instalOn: prev ? prev.rules.instalments.on !== false : true,
      expenseSign: prev ? prev.expenseSign : null, autoSign: !prev, keep: prev
    };
    S.screen = 'setup';
    await loadSetupTab(first.title);
    render();
  }
  async function loadSetupTab(title) {
    const st = S.setup, t = st.info.tabs.find(x => x.title === title);
    if (!st.wide[title]) {
      const spec = { title, sheetId: t.sheetId, headerRow: 0, cols: { z: WIDE } };
      st.wide[title] = (await G.readTabs(S.sheet.id, [spec]))[0];
    }
    for (const x of st.extra) if (!st.wide[x]) { const tt = st.info.tabs.find(y => y.title === x); if (tt) st.wide[x] = (await G.readTabs(S.sheet.id, [{ title: x, sheetId: tt.sheetId, headerRow: 0, cols: { z: WIDE } }]))[0]; }
    setupRecalc();
  }
  function cleanCols(c) { const o = {}; for (const k of ['date', 'desc', 'amount', 'category', 'account']) if (c[k] != null && c[k] !== '' && !isNaN(c[k])) o[k] = Number(c[k]); return o; }
  function setupTabs() {
    const st = S.setup;
    return [st.tab].concat([...st.extra]).map(title => { const t = st.info.tabs.find(x => x.title === title); return { title, sheetId: t.sheetId, headerRow: st.headerRow, cols: cleanCols(st.cols) }; });
  }
  function setupRecalc() {
    const st = S.setup, cols = cleanCols(st.cols);
    st.problem = cols.date == null ? 'Choose the column that holds the date.' : cols.amount == null ? 'Choose the column that holds the amount.' : cols.desc == null ? 'Choose the column that describes each expense.' : '';
    if (st.problem) { st.preview = null; return; }
    const tabs = setupTabs();
    const data = tabs.map(t => (st.wide[t.title] || []).filter(r => r.row > st.headerRow + 1));
    const raw = G.toRaw(tabs, data);
    const amounts = raw.map(r => E.parseAmount(r.amount, st.decimalComma)).filter(n => isFinite(n) && n !== 0);
    if (st.autoSign || st.expenseSign == null) st.expenseSign = amounts.filter(n => n < 0).length >= amounts.length / 2 ? -1 : 1;
    const base = normalizeConfig({ tabs, expenseSign: st.expenseSign, weekStart: st.weekStart, dateOrder: st.dateOrder, decimalComma: st.decimalComma, currency: st.currency, aim: st.aim, categories: st.keep ? st.keep.categories : [] });
    const found = E.discoverCategories(E.parseRows(raw, base), base);
    found.forEach(c => { if (st.types[c.name]) c.type = st.types[c.name]; });
    base.categories = base.categories.concat(found.map(c => ({ name: c.name, type: c.type, keywords: [] })));
    const a = E.analyse(raw, { config: base, today: todayIso(), skipAccuracy: true });
    (a.suggestions || []).forEach(s => { if (st.accepted[s.name] === undefined) st.accepted[s.name] = { on: s.rows >= 10, type: s.type }; });
    st.preview = {
      found, suggestions: a.suggestions || [], txCount: a.txs.length, instalments: a.txs.filter(t => t.instalment).length,
      first: a.txs.length ? a.txs.reduce((m, t) => (t.date < m ? t.date : m), a.txs[0].date) : null,
      last: a.txs.length ? a.txs.reduce((m, t) => (t.date > m ? t.date : m), a.txs[0].date) : null
    };
  }
  function readSetupForm() {
    const st = S.setup, f = $('#setupForm');
    if (!f) return;
    const v = n => (f.elements[n] ? f.elements[n].value : undefined);
    st.headerRow = Math.max(0, (Number(v('headerRow')) || 1) - 1);
    for (const k of ['date', 'desc', 'amount', 'category', 'account']) st.cols[k] = v('col_' + k) === '' || v('col_' + k) === undefined ? null : Number(v('col_' + k));
    if (v('sign') !== undefined) { const s = Number(v('sign')); if (s !== st.expenseSign) st.autoSign = false; st.expenseSign = s; }
    st.currency = v('currency') || st.currency;
    st.aim = Number(String(v('aim') || '').replace(/[^\d.]/g, '')) || 0;
    if (v('weekStart') !== undefined) st.weekStart = Number(v('weekStart'));
    if (f.elements.instalOn) st.instalOn = f.elements.instalOn.checked;
    f.querySelectorAll('[data-type-for]').forEach(s => { st.types[s.dataset.typeFor] = s.value; });
    f.querySelectorAll('[data-accept]').forEach(c => { const n = c.dataset.accept; const sel = f.querySelector('[data-accept-type="' + CSS.escape(n) + '"]'); st.accepted[n] = { on: c.checked, type: sel ? sel.value : (st.accepted[n] || {}).type }; });
    st.extra = new Set([...f.querySelectorAll('[data-extra-tab]')].filter(c => c.checked).map(c => c.dataset.extraTab));
  }
  async function finishSetup() {
    readSetupForm();
    const st = S.setup;
    await loadSetupTab(st.tab);
    if (st.problem) { render(); return; }
    const cats = st.preview.found.map(c => ({ name: c.name, type: st.types[c.name] || c.type, keywords: [] }))
      .concat(st.preview.suggestions.filter(s => st.accepted[s.name] && st.accepted[s.name].on).map(s => ({ name: s.name, type: st.accepted[s.name].type, keywords: [] })));
    const keep = st.keep || {};
    S.config = normalizeConfig({
      tabs: setupTabs(), currency: st.currency, aim: st.aim, weekStart: st.weekStart, expenseSign: st.expenseSign,
      dateOrder: st.dateOrder, decimalComma: st.decimalComma,
      categories: (keep.categories || []).concat(cats),
      rules: Object.assign(defaultRules(), keep.rules || {}, { instalments: Object.assign({}, (keep.rules || defaultRules()).instalments, { on: st.instalOn }) }),
      overrides: keep.overrides
    });
    S.busy = 'Saving your setup…'; render();
    try {
      S.metadataId = await G.saveConfig(S.sheet.id, S.config, st.info.saved && st.info.saved.metadataId);
      S.setup = null; S.catDraft = null; setCurrency(); await refreshData();
      S.busy = ''; S.screen = 'app'; S.tab = 'week'; render();
      toast('Connected to “' + S.sheet.title + '”');
    } catch (e) { fail(e); }
  }

  // ------------------------------------------------------------------ render
  let lastPlace = '';
  function render() {
    const place = S.screen + ':' + S.tab;
    if (place !== lastPlace) { lastPlace = place; window.scrollTo(0, 0); }
    document.body.dataset.view = S.busy ? 'busy' : S.screen;
    document.body.dataset.mode = S.mode || 'none';
    $('#modePill').hidden = S.mode !== 'demo';
    const a = S.a;
    $('#weekLabel').textContent = S.screen === 'app' && a && !a.empty && a.targetWeek ? (a.today < a.targetWeek ? 'Next week, ' : 'This week, ') + dShort(a.targetWeek) + ' – ' + dShort(a.targetWeekEnd) : '';
    document.querySelectorAll('.tab').forEach(b => { if (b.dataset.tab === S.tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    const v = $('#view');
    if (S.busy) { v.innerHTML = '<p class="loading">' + esc(S.busy) + '</p>'; return; }
    if (S.screen === 'loading') { v.innerHTML = '<p class="loading">Opening your sheet…</p>'; return; }
    if (S.screen === 'welcome') { v.innerHTML = welcomeHtml(); return; }
    if (S.screen === 'connect') { v.innerHTML = connectHtml(); return; }
    if (S.screen === 'setup') { v.innerHTML = setupHtml(); return; }
    if (S.screen === 'error') { v.innerHTML = '<div class="panel empty"><h2>Could not open the sheet</h2><p>' + esc(S.error) + '</p><div class="btn-row"><button class="secondary" data-act="reload">Try again</button><button class="secondary" data-act="pick">Choose a sheet</button><button class="link" data-act="welcome">Back to start</button></div></div>'; return; }
    if (S.tab === 'settings') { v.innerHTML = settingsHtml(); return; }
    if (!a || a.empty) { v.innerHTML = emptyHtml(); return; }
    if (S.tab === 'week') v.innerHTML = weekHtml(a);
    if (S.tab === 'forecast') v.innerHTML = forecastHtml(a);
    if (S.tab === 'ledger') { v.innerHTML = ledgerHtml(a); const q = $('#q'); if (q && S.focusSearch) { q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  }

  // ---------------------------------------------------------------- welcome, connect, setup
  function welcomeHtml() {
    const ok = G.configured();
    const cur = D.guessCurrency();
    let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone; } catch (e) { /* ignore */ }
    const sunday = D.guessWeekStart(tz, navigator.language) === 0;
    return '<div class="welcome">' +
      '<h1 class="w-title">A weekly budget that learns from your own spending</h1>' +
      '<p class="w-lead">Keep your expenses in a Google Sheet you own. Veckopeng adds expenses to it, sorts them into categories and learns what a normal week costs you.</p>' +
      '<div class="choices">' +
      '<div class="choice' + (S.createOpen ? ' open' : '') + '"><h2>Start a new sheet</h2><p>Creates an expense sheet in your Google Drive, with starter categories you can change.</p>' +
      (S.createOpen && ok
        ? '<div class="create-form"><div class="row2"><div><label for="wCurrency">Currency</label><select id="wCurrency">' + currencyOptions(cur) + '</select></div>' +
          '<div><label for="wWeek">Weeks start on</label><select id="wWeek"><option value="1">Monday</option><option value="0"' + (sunday ? ' selected' : '') + '>Sunday</option></select></div></div>' +
          '<label for="wAim">Monthly spending aim (optional)</label><input id="wAim" inputmode="numeric" placeholder="Leave empty to skip">' +
          '<button class="primary" data-act="create">Create sheet in Google Drive</button></div>'
        : '<button class="primary" data-act="create-open"' + (ok ? '' : ' disabled') + '>Create a new sheet</button>') + '</div>' +
      '<div class="choice"><h2>Use a sheet I already have</h2><p>Pick it from your Google Drive. Your columns, formulas and formatting stay exactly as they are.</p>' +
      '<button class="primary" data-act="pick"' + (ok ? '' : ' disabled') + '>Choose a sheet</button></div>' +
      '</div>' +
      (ok ? '' : '<p class="note" style="margin-top:4px">Google sign-in is still being set up for this site. You can try the demo meanwhile.</p>') +
      '<p class="w-demo"><button class="link" data-act="demo">Try it with demo data first</button></p>' +
      '<p class="w-privacy small muted">Your expenses go from your browser straight to Google; Veckopeng has no server of its own. It can only open sheets it creates or that you pick, never the rest of your Drive. <a href="privacy.html">Privacy</a></p>' +
      '</div>';
  }
  function connectHtml() {
    return '<div class="welcome"><h1 class="w-title">Welcome back</h1><p class="w-lead">Sign in with Google to open “' + esc(S.sheet && S.sheet.title) + '”.</p>' +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" data-act="continue">Continue with Google</button><button class="secondary" data-act="pick">Use a different sheet</button></div>' +
      '<p class="w-demo"><button class="link" data-act="demo">Look at the demo instead</button></p></div>';
  }
  function colOptions(headers, sel, optional) {
    const n = Math.min(Math.max(headers.length, 6), WIDE + 1);
    let h = optional ? '<option value=""' + (sel == null ? ' selected' : '') + '>Not in this sheet</option>' : '<option value="">Choose a column</option>';
    for (let i = 0; i < n; i++) h += '<option value="' + i + '"' + (sel === i ? ' selected' : '') + '>' + G.colLetter(i) + (headers[i] ? ': ' + esc(String(headers[i]).slice(0, 30)) : '') + '</option>';
    return h;
  }
  function setupHtml() {
    const st = S.setup, p = st.preview;
    const tabInfo = st.info.tabs.find(t => t.title === st.tab);
    const headers = tabInfo.sample[st.headerRow] || [];
    const others = st.info.tabs.filter(t => t.title !== st.tab && t.header && JSON.stringify(t.header.cols) === JSON.stringify(cleanCols(st.cols)));
    let h = '<form id="setupForm" class="setup" onsubmit="return false">' +
      '<h1 class="w-title">Set up “' + esc(st.info.title) + '”</h1>' +
      '<p class="w-lead">Check what Veckopeng found and press Start. Nothing in your sheet changes until you add or edit an expense, and you can change all of this later in Settings.</p>';
    h += '<div class="panel"><h2>Where your expenses are</h2><div class="row2"><div><label for="sTab">Tab</label><select id="sTab" name="tab">' +
      st.info.tabs.map(t => '<option' + (t.title === st.tab ? ' selected' : '') + '>' + esc(t.title) + '</option>').join('') + '</select></div>' +
      '<div><label for="sHead">Header row</label><input id="sHead" name="headerRow" inputmode="numeric" value="' + (st.headerRow + 1) + '"></div></div>' +
      (others.length ? '<fieldset class="checks"><legend>Also read these tabs with the same columns</legend>' + others.map(t => '<label class="check"><input type="checkbox" data-extra-tab="' + esc(t.title) + '"' + (st.extra.has(t.title) ? ' checked' : '') + '> ' + esc(t.title) + '</label>').join('') + '</fieldset>' : '') +
      '<div class="cols">' +
      [['date', 'Date', false], ['desc', 'Description', false], ['amount', 'Amount', false], ['category', 'Category', true], ['account', 'Paid with', true]]
        .map(([k, label, opt]) => '<div><label for="c_' + k + '">' + label + '</label><select id="c_' + k + '" name="col_' + k + '">' + colOptions(headers, st.cols[k] == null ? null : st.cols[k], opt) + '</select></div>').join('') + '</div>' +
      '<label for="sSign">Spending is written as</label><select id="sSign" name="sign"><option value="-1"' + (st.expenseSign === -1 ? ' selected' : '') + '>Negative numbers, like -120</option><option value="1"' + (st.expenseSign === 1 ? ' selected' : '') + '>Positive numbers, like 120</option></select>' +
      (st.problem ? '<p class="form-msg err">' + esc(st.problem) + '</p>' : '<p class="hint">Found ' + plain.format(p.txCount) + ' expenses and payments' + (p.first ? ', from ' + dShort(p.first) + ' ' + p.first.slice(0, 4) + ' to ' + dShort(p.last) + ' ' + p.last.slice(0, 4) : '') + '.</p>') + '</div>';
    h += '<div class="panel"><h2>Money</h2><div class="row3"><div><label for="sCur">Currency</label><select id="sCur" name="currency">' + currencyOptions(st.currency) + '</select></div>' +
      '<div><label for="sAim">Monthly spending aim</label><input id="sAim" name="aim" inputmode="numeric" value="' + (st.aim || '') + '" placeholder="Optional"></div>' +
      '<div><label for="sWeek">Weeks start on</label><select id="sWeek" name="weekStart"><option value="1"' + (st.weekStart === 1 ? ' selected' : '') + '>Monday</option><option value="0"' + (st.weekStart === 0 ? ' selected' : '') + '>Sunday</option></select></div></div>' +
      '<p class="hint">The aim is what you want to spend in a month, leaving out anything marked Not counted below, such as rent or savings.' + (st.aim && D.findAim(tabInfo.sample) === st.aim ? ' This one was found in your sheet.' : '') + '</p></div>';
    if (p) {
      h += '<div class="panel"><h2>Your categories</h2><p class="hint" style="margin:4px 0 8px">' + esc(D.TYPES.everyday.label) + ': forecast every week. ' + esc(D.TYPES.fixed.label) + ': bills and subscriptions. ' + esc(D.TYPES.oneoff.label) + ': trips and other exceptions. ' + esc(D.TYPES.outside.label) + ': not spending, such as savings.</p>';
      if (!p.found.length) h += '<p class="muted">No categories in the sheet yet. Add your own in Settings after you start.</p>';
      h += p.found.map(c => '<div class="cat-row"><span class="cat-name">' + esc(c.name) + '<small>' + rowsText(c.rows) + '</small></span><select aria-label="Type for ' + esc(c.name) + '" data-type-for="' + esc(c.name) + '">' + typeOptions(st.types[c.name] || c.type) + '</select></div>').join('');
      if (p.suggestions.length) {
        h += '<h3 style="margin-top:18px">Suggested new categories</h3><p class="hint">Rows without a category that look alike. Adding one only changes Veckopeng’s settings; nothing is written to your sheet unless you choose to later.</p>' +
          p.suggestions.map(s => '<div class="cat-row"><label class="check"><input type="checkbox" data-accept="' + esc(s.name) + '"' + (st.accepted[s.name] && st.accepted[s.name].on ? ' checked' : '') + '> <span class="cat-name">' + esc(s.name) + '<small>' + rowsText(s.rows) + ', such as ' + esc(s.examples.join(', ')) + '</small></span></label><select aria-label="Type for ' + esc(s.name) + '" data-accept-type="' + esc(s.name) + '">' + typeOptions(st.accepted[s.name] ? st.accepted[s.name].type : s.type) + '</select></div>').join('');
      }
      h += '</div>';
      h += '<div class="panel"><h2>Left out of the forecast</h2><label class="check"><input type="checkbox" name="instalOn"' + (st.instalOn ? ' checked' : '') + '> Buy now, pay later instalments, such as Klarna or Afterpay' + (p.instalments ? ' (' + plain.format(p.instalments) + ' found)' : ' (none found)') + '</label>' +
        '<p class="hint">Also left out automatically: transfers between your own accounts, money coming in, and purchases far above your usual spend in a category. You can count any of them back in later.</p></div>';
    }
    h += '<div class="btn-row"><button class="primary" style="width:auto;margin:0" data-act="setup-start"' + (st.problem ? ' disabled' : '') + '>Start</button><button class="secondary" data-act="welcome">Cancel</button></div></form>';
    return h;
  }

  function emptyHtml() {
    return '<div class="panel empty"><h2>No expenses yet</h2><p>Add your first expense with the form. The weekly forecast starts once there are a few weeks of data.</p>' +
      (S.mode === 'live' ? '<p class="small muted">Your sheet: <a href="' + G.sheetUrl(S.sheet.id) + '" target="_blank" rel="noopener">' + esc(S.sheet.title) + '</a></p>' : '') + '</div>';
  }

  // ---------------------------------------------------------------- this week
  function stripSvg(c, max) {
    const W = 300, x = v => Math.min(W, (v / max) * W);
    const over = c.spent > c.budget;
    return '<svg viewBox="0 0 ' + W + ' 34" preserveAspectRatio="none" role="img" aria-label="' + esc(c.category + ': likely ' + money(c.low) + ' to ' + money(c.high) + ', budget ' + money(c.budget) + ', spent ' + money(c.spent)) + '">' +
      '<rect x="0" y="16" width="' + W + '" height="2" rx="1" fill="#E9EEF0"/>' +
      '<rect x="' + x(c.low) + '" y="6" width="' + Math.max(4, x(c.high) - x(c.low)) + '" height="22" rx="11" fill="#F3DFA6" stroke="#D9A21B" stroke-width="1.5" data-tip="Likely range: ' + esc(money(c.low) + ' – ' + money(c.high)) + '<br>Expected: ' + esc(money(c.forecast)) + '"/>' +
      '<rect x="0" y="13" width="' + Math.max(c.spent > 0 ? 4 : 0, x(c.spent)) + '" height="8" rx="4" fill="' + (over ? '#A8243A' : '#2D5B78') + '" data-tip="Spent so far: ' + esc(money(c.spent)) + '"/>' +
      '<rect x="' + (x(c.budget) - 1.5) + '" y="2" width="3" height="30" rx="1.5" fill="#18232E" data-tip="Suggested budget: ' + esc(money(c.budget)) + '"/>' +
      '</svg>';
  }
  function weekHtml(a) {
    if (!a.categories.length) return '<div class="panel empty"><h2>Not enough history yet</h2><p>Veckopeng needs a few weeks of day-to-day spending before it can forecast a week. Keep adding expenses; the budget appears here as soon as there is enough to learn from.</p></div>';
    const spent = a.categories.reduce((s, c) => s + c.spent, 0);
    const left = a.budgetTotal - spent;
    const pct = a.budgetTotal ? Math.min(100, spent / a.budgetTotal * 100) : 0;
    const max = Math.max(...a.categories.map(c => Math.max(c.high, c.spent, c.budget)), 1) * 1.08;
    const planning = a.today < a.targetWeek;
    const daysLeft = Math.max(1, Math.round((E.fromIso(a.targetWeekEnd) - E.fromIso(planning ? a.targetWeek : a.today)) / 864e5) + 1);
    let h = '<div class="panel hero"><h1 class="left' + (left < 0 ? ' over' : '') + '">' + (left < 0 ? esc(money(-left)) + ' over' : esc(money(left)) + ' left') + '</h1>' +
      '<p class="sub">' + (planning
        ? 'Suggested day-to-day budget for next week, ' + dShort(a.targetWeek) + ' – ' + dShort(a.targetWeekEnd) + ': ' + esc(money(a.budgetTotal)) + '.'
        : 'Spent ' + esc(money(spent)) + ' of a ' + esc(money(a.budgetTotal)) + ' day-to-day budget. ' + daysLeft + (daysLeft === 1 ? ' day' : ' days') + ' to go, about ' + esc(money(Math.max(0, left) / daysLeft)) + ' a day.') + '</p>' +
      '<div class="meter' + (left < 0 ? ' over' : '') + '"><span style="width:' + pct.toFixed(1) + '%"></span></div></div>';
    h += '<div class="panel"><h2>By category</h2><div class="strip">';
    const biggest = Math.max(...a.categories.map(c => c.forecast), 1);
    for (const c of a.categories) {
      if (c.forecast < biggest * 0.02 && c.spent === 0 && c.high < biggest * 0.05) continue;
      const over = c.spent > c.budget;
      h += '<div class="strip-row"><div class="strip-name">' + esc(c.category) + '<small>expect ' + esc(money(c.forecast)) + '</small></div>' + stripSvg(c, max) +
        '<div class="strip-fig"><b class="' + (over ? 'over' : '') + '">' + esc(money(c.spent)) + '</b><small>of ' + esc(money(c.budget)) + '</small></div></div>';
    }
    h += '</div><div class="legend"><span><i class="lg-band"></i>Likely range</span><span><i class="lg-budget"></i>Suggested budget</span><span><i class="lg-spent"></i>Spent this week</span></div></div>';

    const perMonth = a.expected * 365.25 / 12 / 7;
    const notes = [];
    if (a.aim) {
      if (a.expected > a.allowance + 1) notes.push(['warn', 'At your usual pace you would spend about ' + money(a.expected) + ' a week, ' + money(a.expected - a.allowance) + ' more than your aim leaves room for. The budgets above are scaled down to fit, but never below what a quieter week of yours has looked like.']);
      if (!a.aimReachable) notes.push(['warn', 'Even your quieter weeks add up to more than the aim allows after fixed costs. Either the aim or the fixed costs have to change; trimming day-to-day spending alone will not get there.']);
    } else notes.push(['', 'Set a monthly aim in Settings to get budgets that fit it. Until then the budget is simply what a usual week costs you.']);
    if (a.instalmentsMonthly > 0) notes.push([a.aim && a.instalmentsMonthly > a.aim * 0.25 ? 'warn' : '', 'Buy now, pay later instalments are left out of the forecast, but they averaged ' + money(a.instalmentsMonthly) + ' a month over the last three months. That money still leaves your account.']);
    if (a.weeksOfHistory < 9) notes.push(['', 'With ' + a.weeksOfHistory + (a.weeksOfHistory === 1 ? ' week' : ' weeks') + ' of history the forecast is still rough. It sharpens every week.']);
    h += '<div class="panel"><h2>' + (a.aim ? 'Against your monthly aim' : 'Your month') + '</h2><div class="facts" style="margin-top:14px">' +
      (a.aim ? '<div class="fact"><b>' + esc(money(a.aim)) + '</b><span>monthly aim</span></div>' : '') +
      '<div class="fact"><b>' + esc(money(a.fixedMonthly)) + '</b><span>fixed costs a month</span></div>' +
      '<div class="fact"><b>' + esc(money(perMonth)) + '</b><span>day-to-day spending a month at your current pace</span></div></div>' +
      notes.map(n => '<p class="note ' + n[0] + '" style="margin-top:16px">' + esc(n[1]) + '</p>').join('') + '</div>';
    return h;
  }

  // ---------------------------------------------------------------- how it learns
  function historySvg(c, weeks) {
    const n = Math.min(26, c.history.length);
    const y = c.history.slice(-n), wk = weeks.slice(-n), off = c.history.length - n;
    const preds = {}; c.backtest.forEach(b => { if (b.i >= off) preds[b.i - off] = b.predicted; });
    const W = 600, H = 150, padL = 44, padB = 20, padT = 6;
    const max = Math.max(...y, ...Object.values(preds), c.forecast, c.high, 1) * 1.1;
    const bw = (W - padL) / (n + 1);
    const yy = v => padT + (H - padB - padT) * (1 - v / max);
    const mag = Math.pow(10, Math.floor(Math.log10(max)));
    const step = mag * (max / mag > 5 ? 2 : max / mag > 2 ? 1 : 0.5);
    let s = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="Weekly ' + esc(c.category) + ' spending and what the model expected">';
    for (let g = 0; g <= max; g += step) s += '<line x1="' + padL + '" x2="' + W + '" y1="' + yy(g) + '" y2="' + yy(g) + '" stroke="#E9EEF0"/><text class="axis" x="' + (padL - 6) + '" y="' + (yy(g) + 4) + '" text-anchor="end">' + plain.format(g) + '</text>';
    y.forEach((v, i) => {
      const x = padL + i * bw + 2, h = Math.max(v > 0 ? 2 : 0, H - padB - yy(v));
      s += '<rect x="' + x + '" y="' + (H - padB - h) + '" width="' + Math.max(2, bw - 4) + '" height="' + h + '" rx="3" fill="#2D5B78"/>';
      s += '<rect x="' + (x - 2) + '" y="0" width="' + bw + '" height="' + (H - padB) + '" fill="transparent" data-tip="Week of ' + dShort(wk[i]) + '<br>Spent ' + esc(money(v)) + (preds[i] !== undefined ? '<br>Expected ' + esc(money(preds[i])) : '') + '"/>';
      if (i % 4 === 0) s += '<text class="axis" x="' + (x + bw / 2) + '" y="' + (H - 4) + '" text-anchor="middle">' + dShort(wk[i]) + '</text>';
    });
    const pts = Object.keys(preds).map(Number).sort((p, q) => p - q).map(i => [padL + i * bw + bw / 2, yy(preds[i])]);
    const nx = padL + n * bw + bw / 2;
    pts.push([nx, yy(c.forecast)]);
    if (pts.length > 1) s += '<polyline points="' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join(' ') + '" fill="none" stroke="#D9A21B" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
    s += '<rect x="' + (nx - bw / 2 + 3) + '" y="' + yy(c.high) + '" width="' + (bw - 6) + '" height="' + Math.max(2, yy(c.low) - yy(c.high)) + '" rx="3" fill="#F3DFA6" stroke="#D9A21B" stroke-width="1.5" data-tip="This week: expect ' + esc(money(c.forecast)) + '<br>Likely ' + esc(money(c.low) + ' – ' + money(c.high)) + '"/>';
    return s + '</svg>';
  }
  function forecastHtml(a) {
    let h = '<div class="panel"><h2>How the forecast learns</h2><p style="margin-top:10px;max-width:62ch">Every time Veckopeng opens, it rebuilds the forecast from every completed week in your sheet, so each finished week is new training data. For each category it replays your history week by week, lets ' + E.MODELS.length + ' forecasting methods predict each week from the weeks before it, and keeps the one that came closest, with recent weeks counting more. The likely range shows how far off that method has been.</p>' +
      '<div class="facts" style="margin-top:16px"><div class="fact"><b>' + a.weeksOfHistory + '</b><span>completed weeks learned from</span></div>' +
      (a.classifierAccuracy ? '<div class="fact"><b>' + Math.round(a.classifierAccuracy.accuracy * 100) + '%</b><span>of your own category choices the classifier gets right in a held-out test</span></div>' : '') +
      '<div class="fact"><b>' + plain.format(a.txs.filter(t => t.categorySource === 'model').length) + '</b><span>rows without a category, sorted by the classifier</span></div></div></div>';
    for (const c of a.categories) {
      const better = c.skill != null ? Math.round(c.skill * 100) : null;
      h += '<div class="panel cat-card"><div class="cat-head"><h3>' + esc(c.category) + '</h3><span class="muted small">' + esc(c.model.label) + '</span></div>' +
        '<p class="small muted">Expect ' + esc(money(c.forecast)) + ' this week (likely ' + esc(money(c.low) + ' – ' + money(c.high)) + ').' + (c.mae != null ? ' Typical miss: ' + esc(money(c.mae)) + (better != null ? (better > 0 ? ', ' + better + '% closer than repeating last week.' : '. No better than repeating last week yet; this category is hard to predict.') : '.') : '') + '</p>' +
        '<div class="chart">' + historySvg(c, a.weeks) + '</div>' +
        '<div class="chart-legend"><span><i class="lg-bar"></i>Spent that week</span><span><i class="lg-line"></i>What the model expected beforehand</span></div>' +
        '<details><summary>Show as table</summary><table class="data"><thead><tr><th>Week of</th><th class="num">Spent</th><th class="num">Expected</th></tr></thead><tbody>' +
        c.history.map((v, i) => { const b = c.backtest.find(x => x.i === i); return '<tr><td>' + dShort(a.weeks[i]) + '</td><td class="num">' + esc(money(v)) + '</td><td class="num">' + (b ? esc(money(b.predicted)) : '') + '</td></tr>'; }).slice(-26).reverse().join('') +
        '</tbody></table></details></div>';
    }
    const ignored = a.txs.filter(t => t.status === 'ignored' && t.amount < 0 && t.date >= E.addDays(a.targetWeek, -90));
    const groups = {};
    ignored.forEach(t => { const k = t.reason.replace(/^Not counted: .*/, 'Not counted (such as savings or rent)').replace(/^One-off: (?!far).*/, 'One-off categories'); (groups[k] = groups[k] || []).push(t); });
    h += '<div class="panel"><h2>Left out of the forecast</h2><p class="small muted" style="margin-top:6px">Last 90 days. If something here is part of your normal week, open it and count it; the forecast relearns at once.</p>';
    if (!ignored.length) h += '<p class="muted" style="margin-top:10px">Nothing in the last 90 days.</p>';
    for (const [reason, list] of Object.entries(groups).sort((x, y) => y[1].length - x[1].length)) {
      h += '<details style="margin-top:14px"><summary>' + esc(reason) + ' (' + list.length + ', ' + esc(money(list.reduce((s, t) => s - t.amount, 0))) + ')</summary>' + list.slice().reverse().map(txButton).join('') + '</details>';
    }
    return h + '</div>';
  }

  // ---------------------------------------------------------------- ledger
  function txButton(t) {
    const chips = [];
    if (t.category) chips.push('<span class="chip' + (t.categorySource === 'model' ? ' guess' : '') + '">' + esc(t.category) + (t.categorySource === 'model' ? ' (suggested)' : '') + '</span>');
    if (t.status === 'ignored') chips.push('<span class="chip off">Not in forecast</span>');
    return '<button class="tx" data-key="' + esc(t.tab + '\u0001' + t.row) + '"><span class="d">' + esc(t.desc || '(no description)') + '</span>' +
      '<span class="a' + (t.amount > 0 ? ' in' : '') + '">' + (t.amount > 0 ? '+' : '') + esc(money(t.amount)) + '</span>' +
      '<span class="m">' + esc(t.account) + chips.join('') + '</span></button>';
  }
  function ledgerHtml(a) {
    const q = D.fold(S.query.trim());
    let list = a.txs.slice().reverse();
    if (q) list = list.filter(t => D.fold(t.desc + ' ' + t.category + ' ' + t.account + ' ' + Math.abs(t.amount)).includes(q));
    const cutoff = E.addDays(a.today, -45);
    const shown = S.showAll || q ? list : list.filter(t => t.date >= cutoff);
    const guesses = a.txs.filter(t => t.categorySource === 'model' && t.amount < 0);
    const canWrite = S.config.tabs.every(t => t.cols.category != null);
    let h = '';
    if (guesses.length && canWrite) {
      h += '<div class="panel"><h2>' + plain.format(guesses.length) + ' rows have no category</h2><p class="small muted" style="margin-top:6px">Veckopeng has a suggestion for each, shown in yellow below. Writing them fills only empty category cells, so your sheet’s own totals can use them too. Check a few first.</p>' +
        '<div class="btn-row"><button class="secondary" data-act="fill-cats">Write ' + plain.format(guesses.length) + ' suggested categories to the sheet</button></div></div>';
    }
    h += '<div class="toolbar"><input type="search" id="q" placeholder="Search description, category or amount" value="' + esc(S.query) + '" aria-label="Search transactions"></div>';
    let day = '', body = '';
    for (const t of shown) {
      if (t.date !== day) { if (day) body += '</div>'; day = t.date; body += '<div class="day"><h3>' + dLong(t.date) + '</h3>'; }
      body += txButton(t);
    }
    if (day) body += '</div>';
    h += body || '<p class="muted">Nothing matches that search.</p>';
    if (!S.showAll && !q && list.length > shown.length) h += '<div class="btn-row"><button class="secondary" data-act="show-all">Show all ' + plain.format(list.length) + ' rows</button></div>';
    return h;
  }

  // ---------------------------------------------------------------- settings
  function settingsHtml() {
    const c = S.config;
    if (!c) return '';
    if (!S.catDraft) S.catDraft = c.categories.map(x => ({ name: x.name, orig: x.name, type: x.type, keywords: x.keywords.join(', ') }));
    const used = {};
    (S.a ? S.a.txs : []).forEach(t => { if (t.sheetCategory) used[D.fold(t.sheetCategory)] = (used[D.fold(t.sheetCategory)] || 0) + 1; });
    let h = '';
    if (S.mode === 'demo') {
      h += '<div class="panel"><h2>You are looking at demo data</h2><p class="small muted" style="margin-top:6px">Nothing here is saved. Connect a Google Sheet to use Veckopeng for real.</p><div class="btn-row"><button class="primary" style="width:auto;margin:0" data-act="welcome">Connect a sheet</button></div></div>';
    } else {
      h += '<div class="panel"><h2>Your sheet</h2><p style="margin-top:8px"><a href="' + G.sheetUrl(S.sheet.id) + '" target="_blank" rel="noopener">' + esc(S.sheet.title) + '</a> <span class="muted small">(' + c.tabs.map(t => esc(t.title)).join(', ') + ')</span></p>' +
        '<div class="btn-row"><button class="secondary" data-act="rescan">Change tabs or columns</button><button class="secondary" data-act="welcome">Use a different sheet</button><button class="secondary" data-act="signout">Sign out</button></div></div>';
    }
    h += '<form class="panel" id="budgetForm" onsubmit="return false"><h2>Budget</h2><div class="row3"><div><label for="bCur">Currency</label><select id="bCur" name="currency">' + currencyOptions(c.currency) + '</select></div>' +
      '<div><label for="bAim">Monthly spending aim</label><input id="bAim" name="aim" inputmode="numeric" value="' + (c.aim || '') + '" placeholder="None"></div>' +
      '<div><label for="bWeek">Weeks start on</label><select id="bWeek" name="weekStart"><option value="1"' + (c.weekStart === 1 ? ' selected' : '') + '>Monday</option><option value="0"' + (c.weekStart === 0 ? ' selected' : '') + '>Sunday</option></select></div></div>' +
      '<p class="hint">The aim covers everything except categories marked Not counted. Fixed costs come off it first; the rest becomes your weekly day-to-day budget.</p>' +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" data-act="save-budget">Save budget</button></div></form>';
    h += '<form class="panel" id="catForm" onsubmit="return false"><h2>Categories</h2><p class="hint" style="margin:4px 0 6px">“Counts as” decides how a category is treated. Shop names help Veckopeng sort new expenses before it has learned from your own choices.</p>' +
      '<div class="cat-table"><div class="cat-th" aria-hidden="true"><span>Name</span><span>Counts as</span><span>Shop names (optional)</span><span></span></div>' +
      S.catDraft.map((x, i) => {
        const n = used[D.fold(x.orig || x.name)] || 0;
        return '<div class="cat-tr"><input aria-label="Category name" data-cat="' + i + '" data-f="name" value="' + esc(x.name) + '"><select aria-label="Counts as" data-cat="' + i + '" data-f="type">' + typeOptions(x.type) + '</select>' +
          '<input aria-label="Shop names for ' + esc(x.name) + '" data-cat="' + i + '" data-f="keywords" value="' + esc(x.keywords) + '" placeholder="e.g. corner shop, market">' +
          (n ? '<span class="muted small" title="Used by ' + rowsText(n) + ' in your sheet">' + rowsText(n) + '</span>' : '<button type="button" class="link" data-act="del-cat" data-i="' + i + '">Remove</button>') + '</div>';
      }).join('') + '</div>' +
      '<div class="btn-row"><button type="button" class="secondary" data-act="add-cat">Add category</button>' +
      ((S.a && S.a.suggestions || []).filter(s => !S.catDraft.some(x => D.fold(x.name) === D.fold(s.name))).map(s => '<button type="button" class="secondary" data-act="add-suggested" data-name="' + esc(s.name) + '" data-type="' + s.type + '">Add ' + esc(s.name) + ' (' + rowsText(s.rows) + ' look like it)</button>').join('')) + '</div>' +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" data-act="save-cats">Save categories</button></div></form>';
    const manual = Object.keys(c.overrides.rows).length + Object.keys(c.overrides.merchants).length;
    h += '<form class="panel" id="rulesForm" onsubmit="return false"><h2>Left out of the forecast</h2>' +
      '<label class="check"><input type="checkbox" name="instalOn"' + (c.rules.instalments.on !== false ? ' checked' : '') + '> Leave out buy now, pay later instalments</label>' +
      '<label for="rInst">Words that mark an instalment</label><textarea id="rInst" name="instal" rows="2">' + esc(D.splitWords(c.rules.instalments.words).join(', ')) + '</textarea>' +
      '<label for="rTrans">Words that mark a transfer between your own accounts</label><textarea id="rTrans" name="transfer" rows="2">' + esc(D.splitWords(c.rules.transfers.words).join(', ')) + '</textarea>' +
      '<p class="hint">Small spelling mistakes still match. Transfers are also spotted when the same amount leaves one account and arrives in another within four days.</p>' +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" data-act="save-rules">Save rules</button>' +
      (manual ? '<button type="button" class="secondary" data-act="clear-overrides">Forget ' + manual + ' manual ' + (manual === 1 ? 'choice' : 'choices') + '</button>' : '') + '</div></form>';
    if (S.mode === 'live') h += '<div class="panel"><h2>This device</h2><p class="small muted" style="margin-top:6px">Veckopeng keeps only a link to your sheet and a short-lived Google sign-in in this browser. Your settings travel with the sheet itself.</p><div class="btn-row"><button class="danger" data-act="forget">Forget this device</button></div></div>';
    return h;
  }
  function readCatDraft() {
    document.querySelectorAll('#catForm [data-cat]').forEach(el => { const x = S.catDraft[Number(el.dataset.cat)]; if (x) x[el.dataset.f] = el.value; });
  }
  async function saveCategories() {
    readCatDraft();
    const draft = S.catDraft.map(x => ({ name: x.name.trim(), orig: x.orig, type: x.type, keywords: D.splitWords(x.keywords) })).filter(x => x.name);
    const renames = draft.filter(x => x.orig && x.orig !== x.name);
    const inSheet = renames.map(x => ({ x, n: S.a.txs.filter(t => D.fold(t.sheetCategory) === D.fold(x.orig)).length })).filter(r => r.n);
    if (inSheet.length) {
      const total = inSheet.reduce((s, r) => s + r.n, 0);
      if (!confirm('Also rename the category in ' + total + ' rows of your sheet? Choose Cancel to keep your sheet as it is; the old name would then come back as its own category.')) return;
      if (S.mode === 'live') { try { for (const r of inSheet) await G.renameCategory(S.sheet.id, S.config, r.x.orig, r.x.name); } catch (e) { return toast(e.message, true); } }
      else for (const r of inSheet) S.raw.forEach(row => { if (D.fold(row.category) === D.fold(r.x.orig)) row.category = r.x.name; });
    }
    S.config.categories = normalizeConfig({ categories: draft }).categories;
    S.catDraft = null;
    await persistConfig(true);
    await refreshData();
    render(); toast('Categories saved');
  }

  // ------------------------------------------------------------------ add form
  function fillForm() {
    const a = S.a; if (!a || !S.config) return;
    const cats = a.allCategories || S.config.categories;
    const sel = $('#fCat'), cur = sel.value;
    sel.innerHTML = '<option value="">No category</option>' + cats.map(c => '<option>' + esc(c.name) + '</option>').join('');
    if (cur) sel.value = cur;
    const counts = {};
    a.txs.forEach(t => { if (t.desc && t.amount < 0 && !/^(kortk|autogiro|swish|betalning|open banking|card purchase|pos )/i.test(t.desc)) counts[t.desc.trim()] = (counts[t.desc.trim()] || 0) + 1; });
    $('#merchantList').innerHTML = Object.entries(counts).sort((x, y) => y[1] - x[1]).slice(0, 80).map(([d]) => '<option value="' + esc(d) + '">').join('');
    const accounts = {}; a.txs.forEach(t => { if (t.account) accounts[t.account] = (accounts[t.account] || 0) + 1; });
    const accs = Object.keys(accounts).sort((x, y) => accounts[y] - accounts[x]);
    $('#accountList').innerHTML = accs.map(b => '<option value="' + esc(b) + '">').join('');
    $('#accountField').hidden = !S.config.tabs.every(t => t.cols.account != null);
    if (!$('#fAccount').value && accs[0]) $('#fAccount').value = accs[0];
    if (!$('#fDate').value) $('#fDate').value = todayIso();
  }
  let catTouched = false;
  function updateSuggestion() {
    const a = S.a; if (!a || catTouched) return;
    const desc = $('#fDesc').value, amt = E.parseAmount($('#fAmount').value);
    const s = desc.trim().length >= 2 ? E.suggest(a.model, desc, amt, $('#fAccount').value, a.seeds) : null;
    if (s) { $('#fCat').value = s.category; $('#catHint').textContent = s.source === 'history' ? 'Suggested from your history (' + Math.round(s.confidence * 100) + '% sure)' : 'Suggested from the shop name'; }
    else { $('#catHint').textContent = ''; }
  }
  function submitAdd(e) {
    e.preventDefault();
    const msg = $('#addMsg'); msg.className = 'form-msg'; msg.textContent = '';
    const amt = E.parseAmount($('#fAmount').value);
    const desc = $('#fDesc').value.trim();
    if (!(amt > 0)) { msg.className = 'form-msg err'; msg.textContent = 'Enter an amount above 0.'; $('#fAmount').focus(); return; }
    if (!desc) { msg.className = 'form-msg err'; msg.textContent = 'Add a description, for example the shop.'; $('#fDesc').focus(); return; }
    const out = document.querySelector('input[name="dir"]:checked').value === 'out';
    const exp = { date: $('#fDate').value || todayIso(), account: $('#fAccount').value.trim(), desc, category: $('#fCat').value, amount: out ? -amt : amt };
    const btn = $('#addBtn');
    const auth = S.mode === 'live' ? ensureToken() : Promise.resolve();
    btn.disabled = true; btn.textContent = 'Adding…';
    auth.then(async () => {
      let where = '';
      if (S.mode === 'demo') {
        S.raw.push({ tab: 'Expenses', row: S.raw.reduce((m, r) => Math.max(m, r.row), 1) + 1, date: exp.date, account: exp.account, desc: exp.desc, category: exp.category, amount: exp.amount * (S.config.expenseSign === 1 ? -1 : 1) });
        S.raw.sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : 0));
      } else {
        const r = await G.addExpense(S.sheet.id, S.config, exp);
        where = ' to ' + r.tab + ', row ' + r.row;
      }
      toast('Added ' + money(amt) + ' ' + desc + where);
      $('#fAmount').value = ''; $('#fDesc').value = ''; $('#catHint').textContent = ''; catTouched = false; $('#fDate').value = todayIso();
      closePanel();
      await refreshData(); render();
    }).catch(err => { msg.className = 'form-msg err'; msg.textContent = err.message; })
      .finally(() => { btn.disabled = false; btn.textContent = 'Add to sheet'; });
  }

  // ------------------------------------------------------------------ edit dialog
  function openEdit(t) {
    const cats = (S.a.allCategories || S.config.categories).map(c => c.name);
    const counted = t.status !== 'ignored';
    const f = $('#editForm');
    f.innerHTML = '<h2 id="editTitle">' + esc(t.desc || 'Expense') + '</h2><p class="muted small" style="margin-top:4px">' + dLong(t.date) + ', ' + esc(t.tab) + ' row ' + t.row + '</p>' +
      '<label for="eDesc">Description</label><input id="eDesc" value="' + esc(t.desc) + '">' +
      '<div class="row2"><div><label for="eAmt">Amount</label><input id="eAmt" inputmode="decimal" value="' + esc(String(Math.abs(t.amount))) + '"><p class="hint">' + (t.amount < 0 ? 'Money out' : 'Money in') + '</p></div>' +
      '<div><label for="eCat">Category</label><select id="eCat"><option value="">No category</option>' + cats.map(c => '<option' + (c === t.category ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></div></div>' +
      (t.categorySource === 'model' ? '<p class="hint">Suggested: ' + esc(t.category) + '. Save to write it to the sheet.</p>' : '') +
      (t.amount < 0 ? '<div class="note' + (counted ? '' : ' warn') + '" style="margin-top:16px"><p class="small"><b>' + (counted ? 'Counts toward your forecast.' : 'Left out of the forecast.') + '</b> ' + esc(t.reason || '') + '</p>' +
        '<div class="btn-row" style="margin-top:8px"><button type="button" class="link" data-ov="row">' + (counted ? 'Treat as a one-off' : 'Count this one') + '</button>' +
        (t.merchant ? '<button type="button" class="link" data-ov="merchant">' + (counted ? 'Always leave out ' : 'Always count ') + esc(t.merchant) + '</button>' : '') +
        (t.overridden ? '<button type="button" class="link" data-ov="reset">Let Veckopeng decide</button>' : '') + '</div></div>' : '') +
      '<div class="btn-row"><button class="primary" style="width:auto;margin:0" type="button" data-e="save">' + (S.mode === 'live' ? 'Save to sheet' : 'Save') + '</button><button class="secondary" type="button" data-e="cancel">Cancel</button><button class="danger" type="button" data-e="clear">Clear row</button></div><p class="form-msg" id="eMsg" role="status"></p>';
    const dlg = $('#editDialog');
    f.onclick = ev => {
      const b = ev.target.closest('button'); if (!b) return;
      const m = $('#eMsg');
      const needs = S.mode === 'live' && (b.dataset.e === 'save' || b.dataset.e === 'clear');
      (needs ? ensureToken() : Promise.resolve()).then(async () => {
        if (b.dataset.e === 'cancel') return dlg.close();
        if (b.dataset.e === 'save') {
          const amount = E.parseAmount($('#eAmt').value);
          if (!(amount > 0)) { m.className = 'form-msg err'; m.textContent = 'Amount must be a number above 0.'; return; }
          const ch = { desc: $('#eDesc').value.trim(), amount: t.amount < 0 ? -amount : amount, category: $('#eCat').value };
          b.disabled = true;
          if (S.mode === 'live') await G.updateRow(S.sheet.id, S.config, t, ch);
          else { const r = S.raw.find(x => x.row === t.row); Object.assign(r, { desc: ch.desc, category: ch.category, amount: ch.amount * (S.config.expenseSign === 1 ? -1 : 1) }); }
          dlg.close(); toast('Saved row ' + t.row); await refreshData(); return render();
        }
        if (b.dataset.e === 'clear') {
          if (!confirm('Clear the description, category and amount in row ' + t.row + '? The row itself stays, so nothing that refers to it breaks.')) return;
          if (S.mode === 'live') await G.clearRow(S.sheet.id, S.config, t);
          else { const r = S.raw.find(x => x.row === t.row); Object.assign(r, { desc: '', category: '', amount: '' }); }
          dlg.close(); toast('Cleared row ' + t.row); await refreshData(); return render();
        }
        if (b.dataset.ov) {
          const o = S.config.overrides;
          if (b.dataset.ov === 'reset') { delete o.rows[t.key]; delete o.merchants[t.merchant]; }
          else if (b.dataset.ov === 'row') o.rows[t.key] = counted ? 'ignored' : 'regular';
          else o.merchants[t.merchant] = counted ? 'ignored' : 'regular';
          persistConfig(); recompute(); dlg.close(); render();
          toast(b.dataset.ov === 'reset' ? 'Veckopeng decides again. Budgets updated.' : counted ? 'Left out of the forecast. Budgets updated.' : 'Counted in the forecast. Budgets updated.');
        }
      }).catch(err => { m.className = 'form-msg err'; m.textContent = err.message; b.disabled = false; });
    };
    dlg.showModal();
  }

  async function fillCategories() {
    const items = S.a.txs.filter(t => t.categorySource === 'model' && t.amount < 0).map(t => ({ tx: t, category: t.category }));
    if (!confirm('Write ' + items.length + ' suggested categories into empty category cells in your sheet?')) return;
    try {
      if (S.mode === 'live') {
        const r = await G.writeCategories(S.sheet.id, S.config, items);
        toast('Wrote ' + r.written + ' categories' + (r.skipped ? '; skipped ' + r.skipped + ' rows that changed in the sheet' : ''));
      } else { items.forEach(it => { const r = S.raw.find(x => x.row === it.tx.row); if (r) r.category = it.category; }); toast('Wrote ' + items.length + ' categories'); }
      await refreshData(); render();
    } catch (e) { toast(e.message, true); }
  }

  // ------------------------------------------------------------------ chrome & events
  let toastTimer;
  function toast(text, err) { const t = $('#toast'); t.textContent = text; t.className = 'toast show' + (err ? ' err' : ''); clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = 'toast'; }, 4200); }
  function openPanel() { $('#addPanel').classList.add('open'); $('#fab').setAttribute('aria-expanded', 'true'); setTimeout(() => $('#fAmount').focus(), 50); }
  function closePanel() { $('#addPanel').classList.remove('open'); $('#fab').setAttribute('aria-expanded', 'false'); }
  const authThen = fn => () => (S.mode === 'live' ? ensureToken() : Promise.resolve()).then(fn).catch(fail);

  const actions = {
    demo: startDemo,
    welcome: () => { S.createOpen = false; goWelcome(); },
    'create-open': () => { S.createOpen = true; render(); const c = $('#wCurrency'); if (c) c.focus(); },
    create: createSheet,
    pick: pickSheet,
    continue: continueLive,
    reload: () => (S.sheet ? continueLive() : goWelcome()),
    'show-all': () => { S.showAll = true; render(); },
    'fill-cats': authThen(fillCategories),
    'setup-start': () => ensureToken().then(finishSetup).catch(fail),
    rescan: () => ensureToken().then(async () => { S.screen = 'loading'; render(); await startSetup(await G.inspect(S.sheet.id)); }).catch(fail),
    signout: () => { G.signOut(); S.screen = 'connect'; S.a = null; S.raw = []; render(); toast('Signed out of Google'); },
    forget: () => { if (!confirm('Remove the link to your sheet and the Google sign-in from this browser? Your sheet itself is not touched.')) return; G.signOut(); store.del('sheet'); S.sheet = null; S.config = null; S.a = null; S.raw = []; goWelcome(); toast('This browser no longer remembers your sheet'); },
    'save-budget': authThen(() => {
      const f = $('#budgetForm');
      S.config.currency = f.elements.currency.value; S.config.aim = Number(String(f.elements.aim.value).replace(/[^\d.]/g, '')) || 0; S.config.weekStart = Number(f.elements.weekStart.value);
      setCurrency(); recompute(); render(); toast('Budget saved');
      return persistConfig(true);
    }),
    'add-cat': () => { readCatDraft(); S.catDraft.push({ name: '', orig: null, type: 'everyday', keywords: '' }); render(); const ins = document.querySelectorAll('#catForm [data-f="name"]'); ins[ins.length - 1].focus(); },
    'add-suggested': el => { readCatDraft(); S.catDraft.push({ name: el.dataset.name, orig: null, type: el.dataset.type, keywords: '' }); render(); },
    'del-cat': el => { readCatDraft(); S.catDraft.splice(Number(el.dataset.i), 1); render(); },
    'save-cats': authThen(saveCategories),
    'save-rules': authThen(() => {
      const f = $('#rulesForm');
      S.config.rules = { instalments: { on: f.elements.instalOn.checked, words: D.splitWords(f.elements.instal.value).join(', ') }, transfers: { words: D.splitWords(f.elements.transfer.value).join(', ') } };
      recompute(); render(); toast('Rules saved');
      return persistConfig(true);
    }),
    'clear-overrides': authThen(() => { S.config.overrides = { rows: {}, merchants: {} }; recompute(); render(); toast('Manual choices cleared'); return persistConfig(true); })
  };

  document.addEventListener('click', e => {
    const tab = e.target.closest('.tab');
    if (tab) { if ($('#catForm')) readCatDraft(); S.tab = tab.dataset.tab; S.focusSearch = false; render(); return; }
    const tx = e.target.closest('.tx');
    if (tx) { const [tabTitle, row] = tx.dataset.key.split('\u0001'); const t = S.a.txs.find(x => x.tab === tabTitle && String(x.row) === row); if (t) openEdit(t); return; }
    const act = e.target.closest('[data-act]');
    if (act && actions[act.dataset.act] && !act.disabled) { e.preventDefault(); actions[act.dataset.act](act); }
  });
  document.addEventListener('input', e => {
    if (e.target.id === 'q') { S.query = e.target.value; S.focusSearch = true; render(); }
    if (e.target.id === 'fDesc' || e.target.id === 'fAmount') updateSuggestion();
  });
  document.addEventListener('change', e => {
    const f = e.target.closest('#setupForm');
    if (!f) return;
    const tabChanged = e.target.name === 'tab' && e.target.value !== S.setup.tab;
    readSetupForm();
    if (tabChanged) {
      const t = S.setup.info.tabs.find(x => x.title === e.target.value);
      Object.assign(S.setup, { tab: t.title, extra: new Set(), headerRow: t.header ? t.header.headerRow : 0, cols: Object.assign({}, t.header ? t.header.cols : {}), autoSign: true, expenseSign: null });
      loadSetupTab(t.title).then(render).catch(fail);
      return;
    }
    if (['headerRow', 'sign'].includes(e.target.name) || /^col_/.test(e.target.name) || e.target.dataset.extraTab !== undefined || e.target.dataset.typeFor !== undefined) {
      (e.target.dataset.extraTab !== undefined ? loadSetupTab(S.setup.tab) : Promise.resolve(setupRecalc())).then(render).catch(fail);
    }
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

  // ------------------------------------------------------------------ start
  G.init();
  const saved = store.get('sheet');
  if (location.hash === '#demo') startDemo();
  else if (saved && saved.id) { S.mode = 'live'; S.sheet = saved; if (G.hasToken()) loadLive(); else { S.screen = 'connect'; render(); } }
  else goWelcome();
})();
