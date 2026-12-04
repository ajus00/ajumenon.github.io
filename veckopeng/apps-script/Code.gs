/**
 * Kronor – a small JSON API on top of the "My Expenses" Google Sheet.
 *
 * It reads and writes the expense tabs exactly as they are laid out today
 * (A Date | B Bank | C Description | D Catogory | E Amount) and never touches
 * columns F onwards, formulas, formatting or other tabs.
 *
 * Setup (once): see README.md – paste this file into a new Apps Script project,
 * run setup(), then Deploy > New deployment > Web app.
 */

// Leave empty when the script is opened from the sheet (Extensions > Apps Script).
// For a standalone script, paste the ID from the sheet's URL: /spreadsheets/d/<ID>/edit
const SPREADSHEET_ID = '';
const HEADER = [/date/i, /bank/i, /desc/i, /cat/i, /amount/i]; // tabs with this header are expense tabs
const PROPS = PropertiesService.getScriptProperties();

// ------------------------------------------------------------------ setup

/** Run once from the editor. Creates the access token and prints it in the log. */
function setup() {
  let token = PROPS.getProperty('API_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '');
    PROPS.setProperty('API_TOKEN', token);
  }
  const tabs = expenseSheets_().map(s => s.getName());
  Logger.log('Expense tabs found: ' + tabs.join(', '));
  Logger.log('Your access token (paste it into the app): ' + token);
}

/** Run if you ever need to revoke access: issues a new token. */
function rotateToken() {
  PROPS.deleteProperty('API_TOKEN');
  setup();
}

// ------------------------------------------------------------------ HTTP

function doGet(e) {
  return handle_(e.parameter || {});
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse(e.postData.contents || '{}'); } catch (err) { return json_({ ok: false, error: 'Request body is not valid JSON.' }); }
  return handle_(body);
}

function handle_(p) {
  const token = PROPS.getProperty('API_TOKEN');
  if (!token) return json_({ ok: false, error: 'The script has no token yet. Run setup() in the Apps Script editor.' });
  if (p.token !== token) return json_({ ok: false, error: 'Wrong access token.' });

  const action = p.action || 'data';
  try {
    if (action === 'data') return json_(readAll_());
    const lock = LockService.getScriptLock();
    lock.waitLock(20000);
    try {
      if (action === 'add') return json_(addExpense_(p));
      if (action === 'update') return json_(updateRow_(p));
      if (action === 'updateMany') return json_(updateMany_(p.items || []));
      if (action === 'clear') return json_(clearRow_(p));
      if (action === 'override') return json_(setOverride_(p));
      if (action === 'aim') return json_(setAim_(p));
    } finally {
      lock.releaseLock();
    }
    return json_({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return json_({ ok: false, error: String(err && err.message || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ------------------------------------------------------------------ reading

function ss_() { return SPREADSHEET_ID ? SpreadsheetApp.openById(SPREADSHEET_ID) : SpreadsheetApp.getActiveSpreadsheet(); }

function expenseSheets_() {
  return ss_().getSheets().filter(sh => {
    if (sh.getLastRow() < 2) return false;
    const head = sh.getRange(1, 1, 1, 5).getDisplayValues()[0];
    return HEADER.every((re, i) => re.test(head[i]));
  });
}

function dateKey_(v, tz) {
  if (v instanceof Date) return Utilities.formatDate(v, tz, 'yyyy-MM-dd');
  return v === '' || v == null ? '' : String(v);
}

function readSheet_(sh, tz) {
  const n = sh.getLastRow() - 1;
  const values = sh.getRange(2, 1, n, 5).getValues();
  return values.map((r, i) => ({
    row: i + 2, sheet: sh.getName(),
    a: dateKey_(r[0], tz), b: r[1], c: r[2], d: r[3], e: r[4]
  }));
}

function readAll_() {
  const ss = ss_();
  const tz = ss.getSpreadsheetTimeZone();
  const sheets = expenseSheets_();
  let rows = [];
  sheets.forEach(sh => { rows = rows.concat(readSheet_(sh, tz)); });
  return {
    ok: true,
    sheets: sheets.map(s => s.getName()),
    rows: rows,
    aim: readAim_(sheets),
    overrides: overrides_(),
    serverTime: Utilities.formatDate(new Date(), tz, "yyyy-MM-dd'T'HH:mm:ss")
  };
}

// "AIM expense below" sits in column K of the yearly tab; the number is in the next row.
function readAim_(sheets) {
  const stored = Number(PROPS.getProperty('AIM'));
  if (stored > 0) return stored;
  for (const sh of sheets) {
    const vals = sh.getRange(1, 1, Math.min(20, sh.getLastRow()), sh.getLastColumn()).getValues();
    for (let r = 0; r < vals.length - 1; r++) {
      for (let c = 0; c < vals[r].length; c++) {
        if (/aim expense below/i.test(String(vals[r][c]))) {
          const v = Number(vals[r + 1][c]);
          if (v > 0) return v;
        }
      }
    }
  }
  return 10000;
}

function setAim_(p) {
  const v = Number(p.aim);
  if (!(v > 0)) throw new Error('The aim must be a positive number.');
  PROPS.setProperty('AIM', String(v));
  return { ok: true, aim: v };
}

// ------------------------------------------------------------------ writing

/**
 * Adds an expense on its date:
 *  1. If the date still has its pre-made empty row (C, D, E blank), fill that row.
 *  2. Otherwise insert one row inside that date's block, so the weekly and monthly
 *     SUM ranges that cover the date grow to include it.
 */
function addExpense_(p) {
  const date = String(p.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date must be yyyy-MM-dd.');
  const amount = Number(p.amount);
  if (!isFinite(amount) || amount === 0) throw new Error('Amount must be a number other than 0.');
  const desc = String(p.desc || '').trim();
  if (!desc) throw new Error('Add a description.');

  const ss = ss_(), tz = ss.getSpreadsheetTimeZone();
  const found = locateDate_(date, tz);
  if (!found) throw new Error('No row for ' + date + ' in any expense tab. Add the date to the sheet first (for a new year, create the new tab with the same columns).');
  const sh = found.sheet, rows = found.rows;
  const last = 6; // format is copied for A–F only, the summary columns are left alone

  let target = null;
  for (const r of rows) {
    const v = sh.getRange(r, 3, 1, 3).getValues()[0];
    if (v.every(x => x === '' || x === null)) { target = r; break; }
  }

  let inserted = false;
  if (!target) {
    const first = rows[0], lastRow = rows[rows.length - 1];
    const isSunday = new Date(date + 'T12:00:00Z').getUTCDay() === 0;
    let ref;
    if (rows.length >= 2) { sh.insertRowAfter(first); target = first + 1; ref = first; }
    else if (isSunday) { sh.insertRowBefore(lastRow); target = lastRow; ref = lastRow + 1; }
    else { sh.insertRowAfter(lastRow); target = lastRow + 1; ref = lastRow; }
    sh.getRange(ref, 1, 1, last).copyTo(sh.getRange(target, 1, 1, last), { formatOnly: true });
    sh.getRange(target, 1).setValue(sh.getRange(ref, 1).getValue());
    inserted = true;
  }

  sh.getRange(target, 2, 1, 4).setValues([[String(p.bank || 'Nordea'), desc, String(p.category || ''), amount]]);
  return { ok: true, sheet: sh.getName(), row: target, inserted: inserted };
}

// Finds the expense tab and rows that carry a given date (real dates or text dates).
function locateDate_(date, tz) {
  const year = Number(date.slice(0, 4));
  const months = ['january','february','march','april','may','june','july','august','september','october','november','december'];
  const md = months[Number(date.slice(5, 7)) - 1] + ' ' + Number(date.slice(8, 10)) + ',';
  for (const sh of expenseSheets_()) {
    const vals = sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues();
    const rows = [];
    let lastYear = null;
    vals.forEach((r, i) => {
      const v = r[0];
      if (v instanceof Date) {
        lastYear = Number(Utilities.formatDate(v, tz, 'yyyy'));
        if (Utilities.formatDate(v, tz, 'yyyy-MM-dd') === date) rows.push(i + 2);
      } else if (typeof v === 'string' && lastYear === year && v.toLowerCase().indexOf(md) !== -1) {
        rows.push(i + 2);
      }
    });
    if (rows.length) return { sheet: sh, rows: rows };
  }
  return null;
}

function sheetByName_(name) {
  const sh = ss_().getSheetByName(String(name || ''));
  if (!sh) throw new Error('Tab not found: ' + name);
  return sh;
}

// Guards against editing the wrong row if the sheet changed since the app loaded it.
function checkRow_(sh, row, expect) {
  const v = sh.getRange(row, 3, 1, 3).getValues()[0];
  const amt = typeof v[2] === 'number' ? v[2] : Number(String(v[2]).replace(',', '.'));
  if (String(v[0]).trim() !== String(expect.desc || '').trim() || Math.abs(amt - Number(expect.amount)) > 0.005) {
    throw new Error('That row changed in the sheet since the app loaded. Reload and try again.');
  }
}

function updateRow_(p) {
  const sh = sheetByName_(p.sheet), row = Number(p.row);
  checkRow_(sh, row, p.expect || {});
  if (p.category !== undefined) sh.getRange(row, 4).setValue(String(p.category));
  if (p.desc !== undefined) sh.getRange(row, 3).setValue(String(p.desc));
  if (p.bank !== undefined) sh.getRange(row, 2).setValue(String(p.bank));
  if (p.amount !== undefined) {
    const a = Number(p.amount);
    if (!isFinite(a) || a === 0) throw new Error('Amount must be a number other than 0.');
    sh.getRange(row, 5).setValue(a);
  }
  return { ok: true };
}

// Bulk category fill: [{sheet,row,expect,category}, ...]
function updateMany_(items) {
  items.forEach(updateRow_);
  return { ok: true, count: items.length };
}

/** Empties Description, Category and Amount. The row itself stays so no formula breaks. */
function clearRow_(p) {
  const sh = sheetByName_(p.sheet), row = Number(p.row);
  checkRow_(sh, row, p.expect || {});
  sh.getRange(row, 3, 1, 3).clearContent();
  return { ok: true };
}

// ------------------------------------------------------------------ learning overrides

function overrides_() {
  try { return JSON.parse(PROPS.getProperty('OVERRIDES') || '{"rows":{},"merchants":{}}'); }
  catch (e) { return { rows: {}, merchants: {} }; }
}

/** Your corrections to the one-off detector: per transaction (key) or per merchant. */
function setOverride_(p) {
  const o = overrides_();
  const bucket = p.scope === 'merchant' ? o.merchants : o.rows;
  const id = String(p.id || '');
  if (!id) throw new Error('Missing id.');
  if (p.value === 'regular' || p.value === 'ignored') bucket[id] = p.value; else delete bucket[id];
  PROPS.setProperty('OVERRIDES', JSON.stringify(o));
  return { ok: true, overrides: o };
}
