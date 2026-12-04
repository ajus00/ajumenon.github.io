/*
 * Veckopeng ↔ Google Sheets, straight from the browser.
 *
 * Sign-in uses Google Identity Services with the drive.file scope: the app can only
 * open spreadsheets it created or that the user picks in the Google Picker, never the
 * rest of their Drive. Data goes from the browser to Google and nowhere else.
 *
 * Writing keeps the sheet's own layout: a new expense fills the empty row its date
 * already has, or a row is inserted inside that date's block, so SUM ranges that cover
 * the date grow to include it. Only the mapped cells are ever written.
 */
(function (root) {
  'use strict';
  const node = typeof module !== 'undefined' && module.exports;
  const E = node ? require('./engine.js') : root.Engine;
  const D = node ? require('./defaults.js') : root.Defaults;
  const BASE = 'https://sheets.googleapis.com/v4/spreadsheets';
  const SCOPE = 'https://www.googleapis.com/auth/drive.file';
  const META_KEY = 'veckopeng';
  const META_LIMIT = 28000; // Google allows 30,000 characters of metadata per spreadsheet

  const settings = () => root.VECKOPENG_GOOGLE || {};
  const configured = () => { const s = settings(); return !!(s.clientId && s.apiKey && s.appId); };

  // ---------------------------------------------------------------- small helpers
  function colLetter(i) { let s = '', n = i + 1; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
  const quote = t => "'" + String(t).replace(/'/g, "''") + "'";
  const sheetUrl = id => 'https://docs.google.com/spreadsheets/d/' + encodeURIComponent(id) + '/edit';
  const maxCol = tab => Math.max(...Object.values(tab.cols).filter(v => v != null));
  const cell = (sheetId, row1, col0) => ({ sheetId, startRowIndex: row1 - 1, endRowIndex: row1, startColumnIndex: col0, endColumnIndex: col0 + 1 });
  const rowRange = (sheetId, row1, cols) => ({ sheetId, startRowIndex: row1 - 1, endRowIndex: row1, startColumnIndex: 0, endColumnIndex: cols });
  const isBlank = v => v === '' || v == null;
  function setCell(sheetId, row1, col0, value) {
    const v = value == null || value === '' ? {} : { userEnteredValue: typeof value === 'number' ? { numberValue: value } : { stringValue: String(value) } };
    return { updateCells: { range: cell(sheetId, row1, col0), rows: [{ values: [v] }], fields: 'userEnteredValue' } };
  }

  // ---------------------------------------------------------------- token
  const store = {
    get() { try { const t = JSON.parse(localStorage.getItem('veckopeng.gtoken') || 'null'); return t && t.exp > Date.now() + 60000 ? t : null; } catch (e) { return null; } },
    set(t) { try { localStorage.setItem('veckopeng.gtoken', JSON.stringify(t)); } catch (e) { /* private mode */ } },
    del() { try { localStorage.removeItem('veckopeng.gtoken'); } catch (e) { /* ignore */ } }
  };
  let token = node ? null : store.get();
  let tokenClient = null, pending = null;
  const loaded = {};
  function loadScript(src) {
    if (!loaded[src]) loaded[src] = new Promise((res, rej) => {
      const s = document.createElement('script'); s.src = src; s.async = true; s.onload = res;
      s.onerror = () => { delete loaded[src]; rej(new Error('Could not load Google sign-in. Check your connection and try again.')); };
      document.head.appendChild(s);
    });
    return loaded[src];
  }
  let readyPromise = null;
  // Load Google's scripts early, so the sign-in pop-up can open straight from a click.
  function init() {
    if (!configured() || readyPromise) return readyPromise;
    readyPromise = Promise.all([
      loadScript('https://accounts.google.com/gsi/client').then(() => {
        tokenClient = root.google.accounts.oauth2.initTokenClient({
          client_id: settings().clientId, scope: SCOPE, callback: onToken, error_callback: onTokenError
        });
      }),
      loadScript('https://apis.google.com/js/api.js').then(() => new Promise(res => root.gapi.load('picker', res)))
    ]);
    readyPromise.catch(() => { readyPromise = null; });
    return readyPromise;
  }
  function onToken(r) {
    const p = pending; pending = null;
    if (!p) return;
    if (r.error) return p.reject(new Error('Google sign-in did not finish (' + r.error + ').'));
    if (!root.google.accounts.oauth2.hasGrantedAllScopes(r, SCOPE)) return p.reject(new Error('Veckopeng needs permission to the sheets you open with it. Sign in again and allow access.'));
    token = { value: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 };
    store.set(token);
    p.resolve(token.value);
  }
  function onTokenError(e) {
    const p = pending; pending = null;
    if (!p) return;
    const t = e && e.type;
    p.reject(new Error(t === 'popup_failed_to_open' ? 'Your browser blocked the Google sign-in window. Allow pop-ups for this site, then try again.'
      : t === 'popup_closed' ? 'The Google sign-in window closed before sign-in finished.' : 'Google sign-in did not finish. Try again.'));
  }
  // Call straight from a click handler: the pop-up is only allowed during a user action.
  function signIn() {
    if (!tokenClient) return Promise.reject(new Error(configured() ? 'Google sign-in is still loading. Try again in a moment.' : 'Google sign-in is not set up for this site yet.'));
    return new Promise((resolve, reject) => { pending = { resolve, reject }; tokenClient.requestAccessToken({ prompt: '' }); });
  }
  function signOut() {
    if (token && root.google && root.google.accounts) { try { root.google.accounts.oauth2.revoke(token.value, () => {}); } catch (e) { /* ignore */ } }
    token = null; store.del();
  }
  const hasToken = () => !!(token && token.exp > Date.now() + 60000);

  // ---------------------------------------------------------------- picker
  function pick() {
    return init().then(() => new Promise(resolve => {
      const G = root.google.picker;
      const view = new G.DocsView(G.ViewId.SPREADSHEETS).setIncludeFolders(true).setSelectFolderEnabled(false).setMode(G.DocsViewMode.LIST);
      const picker = new G.PickerBuilder()
        .addView(view).enableFeature(G.Feature.NAV_HIDDEN)
        .setOAuthToken(token.value).setDeveloperKey(settings().apiKey).setAppId(settings().appId)
        .setOrigin(root.location.protocol + '//' + root.location.host)
        .setTitle('Choose your expense sheet')
        .setCallback(d => {
          if (d[G.Response.ACTION] === G.Action.PICKED) { const doc = d[G.Response.DOCUMENTS][0]; resolve({ id: doc[G.Document.ID], name: doc[G.Document.NAME] }); }
          else if (d[G.Response.ACTION] === G.Action.CANCEL) resolve(null);
        }).build();
      picker.setVisible(true);
    }));
  }

  // ---------------------------------------------------------------- REST
  function apiError(status, body) {
    const msg = body && body.error && body.error.message || '';
    const e = new Error(
      status === 401 ? 'Your Google sign-in has expired. Sign in again to continue.'
        : status === 403 ? 'Veckopeng can only open sheets you created or picked in it, and this one is not available to it. Choose the sheet again.'
          : status === 404 ? 'The sheet was not found. It may have been deleted or moved to the bin.'
            : status === 429 ? 'Google is limiting requests. Wait a minute, then try again.'
              : 'Google Sheets answered with an error (' + status + (msg ? ': ' + msg : '') + ').');
    e.code = status === 401 ? 'auth' : status === 403 ? 'access' : status === 404 ? 'gone' : 'api';
    return e;
  }
  async function call(method, path, body) {
    if (!hasToken()) { const e = new Error('Sign in with Google to continue.'); e.code = 'auth'; throw e; }
    let res;
    try {
      res = await fetch(BASE + path, { method, headers: { Authorization: 'Bearer ' + token.value, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    } catch (err) { const e = new Error('Could not reach Google Sheets. Check your connection.'); e.code = 'network'; throw e; }
    const j = await res.json().catch(() => ({}));
    if (res.status === 401) { token = null; store.del(); }
    if (!res.ok) throw apiError(res.status, j);
    return j;
  }
  async function batchGet(id, ranges, formatted) {
    if (!ranges.length) return [];
    const qs = ranges.map(r => 'ranges=' + encodeURIComponent(r)).join('&') + '&majorDimension=ROWS&valueRenderOption=' + (formatted ? 'FORMATTED_VALUE' : 'UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER');
    const j = await call('GET', '/' + id + '/values:batchGet?' + qs);
    return (j.valueRanges || []).map(v => v.values || []);
  }
  const batchUpdate = (id, requests) => call('POST', '/' + id + ':batchUpdate', { requests });

  // ---------------------------------------------------------------- reading
  // Spreadsheet title, tabs with detected columns, and any saved Veckopeng settings.
  async function inspect(id) {
    const meta = await call('GET', '/' + id + '?fields=' + encodeURIComponent('spreadsheetId,properties(title,locale,timeZone),sheets(properties(sheetId,title,index,sheetType,gridProperties(rowCount,columnCount))),developerMetadata(metadataId,metadataKey,metadataValue)'));
    // Chart sheets and connected data sources have no cells to read; skip them.
    const tabs = (meta.sheets || []).map(s => s.properties).filter(t => !t.sheetType || t.sheetType === 'GRID').slice(0, 40);
    let samples;
    try { samples = await batchGet(id, tabs.map(t => quote(t.title) + '!A1:Z15'), true); }
    catch (e) {
      if (e.code !== 'api') throw e;
      samples = [];
      for (const t of tabs) { try { samples.push((await batchGet(id, [quote(t.title) + '!A1:Z15'], true))[0]); } catch (e2) { samples.push([]); } }
    }
    let saved = null;
    const md = (meta.developerMetadata || []).find(m => m.metadataKey === META_KEY);
    if (md) { try { saved = { metadataId: md.metadataId, config: JSON.parse(md.metadataValue) }; } catch (e) { saved = { metadataId: md.metadataId, config: null }; } }
    return {
      id, title: meta.properties.title, locale: meta.properties.locale, timeZone: meta.properties.timeZone, saved,
      tabs: tabs.map((t, i) => ({ title: t.title, sheetId: t.sheetId, rowCount: (t.gridProperties || {}).rowCount || 0, sample: samples[i] || [], header: D.detectColumns(samples[i] || []) }))
    };
  }

  // Data rows (below the header) of each configured tab, unformatted.
  async function readTabs(id, tabs) {
    const vr = await batchGet(id, tabs.map(t => quote(t.title) + '!A' + (t.headerRow + 2) + ':' + colLetter(maxCol(t))));
    return tabs.map((t, i) => (vr[i] || []).map((cells, j) => ({ row: t.headerRow + 2 + j, cells })));
  }

  // Engine rows from tab data.
  function toRaw(tabs, data) {
    const out = [];
    tabs.forEach((t, i) => {
      const c = t.cols;
      for (const r of data[i] || []) {
        const g = k => (c[k] == null ? '' : r.cells[c[k]]);
        if ([g('date'), g('desc'), g('amount'), g('category')].every(isBlank)) continue;
        out.push({ tab: t.title, row: r.row, date: g('date'), account: g('account'), desc: g('desc'), category: g('category'), amount: g('amount') });
      }
    });
    return out;
  }

  // ---------------------------------------------------------------- where a new expense goes
  function rowInfo(tab, rows, dateOrder) {
    const c = tab.cols;
    let prev = null;
    return rows.map(r => {
      const raw = r.cells[c.date];
      const d = isBlank(raw) ? null : E.resolveDate(raw, prev, dateOrder);
      if (d) prev = d;
      const blank = ['desc', 'category', 'amount'].filter(k => c[k] != null).every(k => isBlank(r.cells[c[k]]));
      const any = r.cells.some(v => !isBlank(v));
      return { row: r.row, date: d, serial: typeof raw === 'number', blank, any };
    });
  }

  /*
   * Plans where an expense dated `date` goes in one tab:
   *  - fill:   the date has a row with empty description, category and amount
   *  - insert: one row inside the date's block: below its last row, or above it on the
   *            last day of the week (so a weekly SUM ending on that row grows).
   *  - append / insert by date when the date has no row yet.
   * Row numbers are 1-based, as in the sheet.
   */
  function planAdd(tab, rows, date, opts) {
    const ws = opts && opts.weekStart != null ? opts.weekStart : 1;
    const info = rowInfo(tab, rows, opts && opts.dateOrder);
    const same = info.filter(x => x.date === date);
    if (same.length) {
      const slot = same.find(x => x.blank);
      if (slot) return { kind: 'fill', row: slot.row };
      // After the day's last row keeps entries in the order they were made. On the last day
      // of the week it goes above that row instead, inside a weekly SUM that ends there.
      const lastDay = E.addDays(E.weekStart(date, ws), 6) === date;
      const end = same[same.length - 1].row;
      if (lastDay) return { kind: 'insert', at: end, inheritBefore: false, dateFrom: end + 1 };
      return { kind: 'insert', at: end + 1, inheritBefore: true, dateFrom: end };
    }
    const dated = info.filter(x => x.date);
    const lastRow = Math.max(tab.headerRow + 1, ...info.filter(x => x.any).map(x => x.row));
    const realDate = dated.filter(x => x.serial).map(x => x.row);
    const dateFormatFrom = realDate.length ? realDate[realDate.length - 1] : null;
    const maxDate = dated.reduce((m, x) => (x.date > m ? x.date : m), '');
    if (!dated.length || date > maxDate) {
      return { kind: 'append', at: lastRow + 1, formatFrom: lastRow > tab.headerRow + 1 ? lastRow : null, dateFormatFrom };
    }
    const before = dated.filter(x => x.date < date);
    if (!before.length) return { kind: 'insert', at: tab.headerRow + 2, inheritBefore: false, dateFrom: null, dateFormatFrom: dateFormatFrom && dateFormatFrom + 1 };
    const prev = before.reduce((m, x) => (x.row > m.row ? x : m), before[0]);
    return { kind: 'insert', at: prev.row + 1, inheritBefore: true, dateFrom: null, dateFormatFrom: dateFormatFrom && (dateFormatFrom > prev.row ? dateFormatFrom + 1 : dateFormatFrom) };
  }

  // Which configured tab a date belongs to.
  function chooseTab(tabs, data, date, opts) {
    const infos = tabs.map((t, i) => rowInfo(t, data[i] || [], opts && opts.dateOrder));
    let i = infos.findIndex(info => info.some(x => x.date === date));
    if (i >= 0) return i;
    const ranges = infos.map(info => { const d = info.filter(x => x.date).map(x => x.date).sort(); return d.length ? [d[0], d[d.length - 1]] : null; });
    i = ranges.findIndex(r => r && r[0] <= date && date <= r[1]);
    if (i >= 0) return i;
    let best = 0;
    ranges.forEach((r, k) => { if (r && (!ranges[best] || r[1] > ranges[best][1])) best = k; });
    return best;
  }

  function buildAddRequests(tab, plan, v, rowCount) {
    const sid = tab.sheetId, c = tab.cols, width = maxCol(tab) + 1;
    const reqs = [];
    let target;
    if (plan.kind === 'fill') target = plan.row;
    else if (plan.kind === 'insert') {
      reqs.push({ insertDimension: { range: { sheetId: sid, dimension: 'ROWS', startIndex: plan.at - 1, endIndex: plan.at }, inheritFromBefore: plan.inheritBefore } });
      target = plan.at;
    } else {
      target = plan.at;
      if (rowCount != null && target > rowCount) reqs.push({ appendDimension: { sheetId: sid, dimension: 'ROWS', length: target - rowCount } });
      if (plan.formatFrom) reqs.push({ copyPaste: { source: rowRange(sid, plan.formatFrom, width), destination: rowRange(sid, target, width), pasteType: 'PASTE_FORMAT' } });
    }
    if (plan.kind !== 'fill') {
      if (plan.dateFrom) reqs.push({ copyPaste: { source: cell(sid, plan.dateFrom, c.date), destination: cell(sid, target, c.date), pasteType: 'PASTE_NORMAL' } });
      else {
        if (plan.dateFormatFrom) reqs.push({ copyPaste: { source: cell(sid, plan.dateFormatFrom, c.date), destination: cell(sid, target, c.date), pasteType: 'PASTE_FORMAT' } });
        else reqs.push({ repeatCell: { range: cell(sid, target, c.date), cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' } } }, fields: 'userEnteredFormat.numberFormat' } });
        reqs.push(setCell(sid, target, c.date, E.isoToSerial(v.date)));
      }
    }
    if (c.account != null) reqs.push(setCell(sid, target, c.account, v.account || ''));
    reqs.push(setCell(sid, target, c.desc, v.desc));
    if (c.category != null) reqs.push(setCell(sid, target, c.category, v.category || ''));
    reqs.push(setCell(sid, target, c.amount, v.amount));
    return { requests: reqs, row: target };
  }

  const sheetSign = config => (config.expenseSign === 1 ? -1 : 1); // internal (spend < 0) → sheet

  async function addExpense(id, config, exp) {
    const tabs = config.tabs;
    const data = await readTabs(id, tabs);
    const opts = { weekStart: config.weekStart, dateOrder: config.dateOrder };
    const i = chooseTab(tabs, data, exp.date, opts);
    const tab = tabs[i];
    const plan = planAdd(tab, data[i], exp.date, opts);
    let rowCount = null;
    if (plan.kind === 'append') {
      const meta = await call('GET', '/' + id + '?fields=' + encodeURIComponent('sheets(properties(sheetId,gridProperties(rowCount)))'));
      const s = (meta.sheets || []).find(x => x.properties.sheetId === tab.sheetId);
      rowCount = s ? s.properties.gridProperties.rowCount : null;
    }
    const v = Object.assign({}, exp, { amount: exp.amount * sheetSign(config) });
    const built = buildAddRequests(tab, plan, v, rowCount);
    await batchUpdate(id, built.requests);
    return { tab: tab.title, row: built.row, inserted: plan.kind !== 'fill' };
  }

  // ---------------------------------------------------------------- editing existing rows
  function tabOf(config, title) { const t = config.tabs.find(x => x.title === title); if (!t) throw new Error('The tab "' + title + '" is no longer set up in Veckopeng. Check Settings.'); return t; }
  function matches(tab, cells, tx, config) {
    const desc = String(isBlank(cells[tab.cols.desc]) ? '' : cells[tab.cols.desc]).trim();
    const amt = E.parseAmount(cells[tab.cols.amount], config.decimalComma);
    return desc === String(tx.desc || '').trim() && Math.abs(amt - tx.amount * sheetSign(config)) < 0.005;
  }
  async function guard(id, config, tx) {
    const tab = tabOf(config, tx.tab);
    const r = await call('GET', '/' + id + '/values/' + encodeURIComponent(quote(tab.title) + '!A' + tx.row + ':' + colLetter(maxCol(tab)) + tx.row) + '?valueRenderOption=UNFORMATTED_VALUE&dateTimeRenderOption=SERIAL_NUMBER');
    if (!matches(tab, (r.values && r.values[0]) || [], tx, config)) {
      const e = new Error('That row changed in the sheet since Veckopeng loaded it. Reload and try again.'); e.code = 'changed'; throw e;
    }
    return tab;
  }
  async function updateRow(id, config, tx, ch) {
    const tab = await guard(id, config, tx), c = tab.cols, sid = tab.sheetId, reqs = [];
    if (ch.desc !== undefined) reqs.push(setCell(sid, tx.row, c.desc, ch.desc));
    if (ch.category !== undefined && c.category != null) reqs.push(setCell(sid, tx.row, c.category, ch.category));
    if (ch.amount !== undefined) reqs.push(setCell(sid, tx.row, c.amount, ch.amount * sheetSign(config)));
    if (ch.account !== undefined && c.account != null) reqs.push(setCell(sid, tx.row, c.account, ch.account));
    if (reqs.length) await batchUpdate(id, reqs);
  }
  // Empties description, category and amount. The row stays, so formulas that point at it keep working.
  async function clearRow(id, config, tx) {
    const tab = await guard(id, config, tx), c = tab.cols;
    await batchUpdate(id, ['desc', 'category', 'amount'].filter(k => c[k] != null).map(k => setCell(tab.sheetId, tx.row, c[k], '')));
  }
  // Writes categories into rows that still look the way the app last saw them.
  async function writeCategories(id, config, items) {
    const data = await readTabs(id, config.tabs);
    const reqs = [];
    let skipped = 0;
    for (const it of items) {
      const i = config.tabs.findIndex(t => t.title === it.tx.tab);
      const tab = config.tabs[i];
      const r = i >= 0 && (data[i] || []).find(x => x.row === it.tx.row);
      if (!r || !matches(tab, r.cells, it.tx, config) || tab.cols.category == null) { skipped++; continue; }
      reqs.push(setCell(tab.sheetId, it.tx.row, tab.cols.category, it.category));
    }
    for (let k = 0; k < reqs.length; k += 400) await batchUpdate(id, reqs.slice(k, k + 400));
    return { written: reqs.length, skipped };
  }
  async function renameCategory(id, config, from, to) {
    const data = await readTabs(id, config.tabs);
    const reqs = [];
    config.tabs.forEach((t, i) => {
      if (t.cols.category == null) return;
      for (const r of data[i] || []) if (D.fold(r.cells[t.cols.category]).trim() === D.fold(from).trim()) reqs.push(setCell(t.sheetId, r.row, t.cols.category, to));
    });
    for (let k = 0; k < reqs.length; k += 400) await batchUpdate(id, reqs.slice(k, k + 400));
    return reqs.length;
  }

  // ---------------------------------------------------------------- settings in the sheet
  // Stored as invisible developer metadata on the spreadsheet: no new tab, no visible change.
  async function saveConfig(id, config, metadataId) {
    const c = JSON.parse(JSON.stringify(config));
    let value = JSON.stringify(c);
    const keys = Object.keys(c.overrides.rows).sort();
    while (value.length > META_LIMIT && keys.length) { delete c.overrides.rows[keys.shift()]; value = JSON.stringify(c); }
    if (metadataId) {
      try {
        await batchUpdate(id, [{ updateDeveloperMetadata: { dataFilters: [{ developerMetadataLookup: { metadataId } }], developerMetadata: { metadataValue: value }, fields: 'metadataValue' } }]);
        return metadataId;
      } catch (e) { if (e.code !== 'api') throw e; }
    }
    const r = await batchUpdate(id, [{ createDeveloperMetadata: { developerMetadata: { metadataKey: META_KEY, metadataValue: value, location: { spreadsheet: true }, visibility: 'DOCUMENT' } } }]);
    return r.replies[0].createDeveloperMetadata.developerMetadata.metadataId;
  }

  // ---------------------------------------------------------------- new sheet
  async function createSpreadsheet(title) {
    let timeZone = 'Etc/UTC';
    try { timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || timeZone; } catch (e) { /* ignore */ }
    const head = ['Date', 'Account', 'Description', 'Category', 'Amount'];
    const s = await call('POST', '', {
      properties: { title, timeZone },
      sheets: [{
        properties: { title: 'Expenses', gridProperties: { rowCount: 1000, columnCount: 5, frozenRowCount: 1 } },
        data: [{ startRow: 0, startColumn: 0, rowData: [{ values: head.map(h => ({ userEnteredValue: { stringValue: h }, userEnteredFormat: { textFormat: { bold: true } } })) }] }]
      }]
    });
    const sheetId = s.sheets[0].properties.sheetId;
    const col = (c, from) => ({ sheetId, startRowIndex: from, endRowIndex: 1000, startColumnIndex: c, endColumnIndex: c + 1 });
    await batchUpdate(s.spreadsheetId, [
      { repeatCell: { range: col(0, 1), cell: { userEnteredFormat: { numberFormat: { type: 'DATE', pattern: 'yyyy-mm-dd' } } }, fields: 'userEnteredFormat.numberFormat' } },
      { repeatCell: { range: col(4, 1), cell: { userEnteredFormat: { numberFormat: { type: 'NUMBER', pattern: '#,##0.00' } } }, fields: 'userEnteredFormat.numberFormat' } },
      { updateDimensionProperties: { range: { sheetId, dimension: 'COLUMNS', startIndex: 2, endIndex: 3 }, properties: { pixelSize: 260 }, fields: 'pixelSize' } }
    ]);
    return { id: s.spreadsheetId, title, tab: { title: 'Expenses', sheetId, headerRow: 0, cols: { date: 0, account: 1, desc: 2, category: 3, amount: 4 } } };
  }

  const api = {
    configured, init, signIn, signOut, hasToken, pick, inspect, readTabs, toRaw,
    planAdd, chooseTab, buildAddRequests, addExpense, updateRow, clearRow, writeCategories, renameCategory,
    saveConfig, createSpreadsheet, colLetter, sheetUrl,
    _setToken(v, exp) { token = v ? { value: v, exp: exp || Date.now() + 3600000 } : null; }
  };
  if (node) module.exports = api;
  else root.GSheets = api;
})(typeof window !== 'undefined' ? window : this);
