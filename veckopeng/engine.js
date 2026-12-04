/*
 * Veckopeng engine: parsing, categorisation, one-off detection and weekly forecasting.
 * Pure functions, no DOM. Runs in the browser (window.Engine) and in Node (module.exports).
 *
 * Everything user-specific comes from `config`:
 *   categories: [{ name, type: 'everyday'|'fixed'|'oneoff'|'outside', keywords: [] }]
 *   expenseSign: -1 when spending is stored as negative numbers, +1 when positive
 *   weekStart: 1 (Monday) or 0 (Sunday), aim: monthly spending aim (0 = none)
 *   rules: { instalments: { on, words }, transfers: { words } }
 *   overrides: { rows: { key: 'regular'|'ignored' }, merchants: { merchant: ... } }
 *   dateOrder: 'dmy' | 'mdy' (only used for text dates such as 4/12/2026)
 *
 * Raw rows: { tab, row, date, account, desc, category, amount } where date is a
 * spreadsheet serial number, an ISO date or the cell's text.
 */
(function (root) {
  'use strict';
  const D = (typeof module !== 'undefined' && module.exports) ? require('./defaults.js') : root.Defaults;
  const fold = D.fold;
  const DAY = 86400000;

  // ---------------------------------------------------------------- text
  const PREFIXES = /^(kortkop|kortkob|card purchase|card payment|purchase|pos|visa|mastercard|debit card|kop|autogiro|direct debit|swish (betalning|inbetalning|aterbetalning)|(betalning|open banking) (bg|pg) [\d-]+|bankgiro|plusgiro)\s+(\d{6}\s+)?/;
  function normalizeDesc(s) {
    let t = fold(s);
    for (let i = 0; i < 3; i++) t = t.replace(PREFIXES, '');
    return t.replace(/\bswish\b/g, ' ').replace(/(\D)(\d)/g, '$1 $2').replace(/[0-9]+/g, ' ')
      .replace(/[^a-z.&' ]/g, ' ').replace(/(^|\s)[.']+|[.']+(\s|$)/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function merchantKey(s) {
    const words = normalizeDesc(s).split(' ').filter(w => w.length > 1 && !/^(ab|se|com|the|och|and|for|with|inc|ltd|gmbh|oy|as)$/.test(w));
    return words.slice(0, 2).join(' ');
  }

  // ---------------------------------------------------------------- numbers
  function parseAmount(v, decimalComma) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    let s = String(v).trim();
    if (!s) return NaN;
    const neg = /^\(.*\)$/.test(s) || /[-−–]/.test(s);
    s = s.replace(/[^\d.,]/g, '');
    if (!s) return NaN;
    const lc = s.lastIndexOf(','), ld = s.lastIndexOf('.');
    if (lc > -1 && ld > -1) s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
    else if (lc > -1) s = (!decimalComma && /^\d{1,3}(,\d{3})+$/.test(s)) ? s.replace(/,/g, '') : s.replace(/,(?=.*,)/g, '').replace(',', '.');
    else if (ld > -1 && /^\d{1,3}(\.\d{3}){2,}$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return isFinite(n) ? (neg ? -n : n) : NaN;
  }

  // ---------------------------------------------------------------- dates
  function iso(d) { return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
  function fromIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function addDays(s, n) { return iso(new Date(fromIso(s).getTime() + n * DAY)); }
  function weekStart(s, ws) { ws = ws == null ? 1 : ws; const d = fromIso(s); return iso(new Date(d.getTime() - ((d.getUTCDay() - ws + 7) % 7) * DAY)); }
  function serialToIso(n) { return n > 20000 && n < 80000 ? iso(new Date(Date.UTC(1899, 11, 30) + Math.floor(n) * DAY)) : null; }
  function isoToSerial(s) { return Math.round((fromIso(s).getTime() - Date.UTC(1899, 11, 30)) / DAY); }

  const MONTHS = {};
  [['january', 'jan', 'januari', 'januar', 'janvier', 'enero'], ['february', 'feb', 'februari', 'februar', 'fevrier', 'febrero'], ['march', 'mar', 'mars', 'marz', 'marzo'],
    ['april', 'apr', 'avril', 'abril'], ['may', 'maj', 'mai', 'mayo'], ['june', 'jun', 'juni', 'juin', 'junio'], ['july', 'jul', 'juli', 'juillet', 'julio'],
    ['august', 'aug', 'augusti', 'aout', 'agosto'], ['september', 'sep', 'sept', 'septembre', 'septiembre'], ['october', 'oct', 'okt', 'oktober', 'octobre', 'octubre'],
    ['november', 'nov', 'novembre', 'noviembre'], ['december', 'dec', 'dezember', 'decembre', 'diciembre']
  ].forEach((names, i) => names.forEach(n => { MONTHS[n] = i; }));

  // Resolves a date cell. Text dates without a year take the year of the row above.
  function resolveDate(v, prevIso, order) {
    if (v == null || v === '') return null;
    if (typeof v === 'number') return serialToIso(v);
    const s = fold(String(v)).trim();
    let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return iso(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])));
    m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{2,4})\b/);
    if (m) {
      let [a, b, y] = [+m[1], +m[2], +m[3]]; if (y < 100) y += 2000;
      const [d, mo] = order === 'mdy' ? [b, a] : [a, b];
      if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return iso(new Date(Date.UTC(y, mo - 1, d)));
    }
    const words = s.split(/[^a-z0-9]+/).filter(Boolean);
    let month = -1, day = 0, year = 0;
    for (const w of words) {
      if (month < 0 && MONTHS[w] !== undefined) { month = MONTHS[w]; continue; }
      if (/^\d{4}$/.test(w)) year = +w;
      else if (/^\d{1,2}$/.test(w) && !day) day = +w;
    }
    if (month < 0 || !day) return null;
    if (!year) {
      year = prevIso ? +prevIso.slice(0, 4) : new Date().getUTCFullYear();
      if (prevIso && month < +prevIso.slice(5, 7) - 1 - 6) year += 1;
    }
    return iso(new Date(Date.UTC(year, month, day)));
  }

  // ---------------------------------------------------------------- statistics
  function median(a) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function quantile(a, q) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const p = (s.length - 1) * q; const lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); }
  function niceRound(v) { if (v <= 0) return 0; const step = Math.max(1, Math.pow(10, Math.floor(Math.log10(v)) - 1)); return Math.round(v / step) * step; }

  // ---------------------------------------------------------------- parsing
  function parseRows(raw, config) {
    const sign = config && config.expenseSign === 1 ? -1 : 1;
    const out = [];
    let prev = null, prevTab = null;
    for (const r of raw) {
      if (r.tab !== prevTab) { prev = null; prevTab = r.tab; }
      const date = resolveDate(r.date, prev, config && config.dateOrder) || (r.date === '' || r.date == null ? prev : null);
      if (date) prev = date;
      const amount = parseAmount(r.amount, config && config.decimalComma) * sign;
      if (!date || !isFinite(amount) || amount === 0) continue;
      const desc = String(r.desc == null ? '' : r.desc).trim();
      out.push({
        row: r.row, tab: r.tab, date, account: String(r.account == null ? '' : r.account).trim(),
        desc, sheetCategory: String(r.category == null ? '' : r.category).trim(), amount,
        norm: normalizeDesc(desc), merchant: merchantKey(desc)
      });
    }
    return out;
  }
  function txKey(t) { return t.date + '|' + t.norm + '|' + Math.round(t.amount * 100); }

  // ---------------------------------------------------------------- classifier
  function amountBuckets(txs) {
    const a = txs.filter(t => t.amount < 0).map(t => -t.amount);
    return [0.2, 0.4, 0.6, 0.8].map(q => quantile(a, q));
  }
  function features(t, buckets) {
    const f = [];
    for (const w of t.norm.split(' ').filter(w => w.length > 1)) {
      f.push('w:' + w);
      const p = '^' + w + '$';
      for (let i = 0; i + 3 <= p.length; i++) f.push('g:' + p.slice(i, i + 3));
    }
    const a = Math.abs(t.amount);
    let b = 0; while (b < buckets.length && a > buckets[b]) b++;
    f.push('amt:' + b);
    return f;
  }

  /*
   * Multinomial naive Bayes. Training labels are the categories you set in the sheet
   * (weight 3) plus rows matched by keyword hints (weight 1). The hints only get a
   * category started; your own labels dominate as soon as there are a few of them.
   */
  function trainClassifier(txs, catByName, seeds, buckets) {
    const cls = {}, vocab = new Set();
    let total = 0;
    for (const t of txs) {
      if (t.amount >= 0) continue;
      let label = null, w = 0;
      const own = catByName[fold(t.sheetCategory)];
      if (own && own.type !== 'oneoff') { label = own.name; w = 3; }
      else if (!t.sheetCategory) { const s = seeds(t.norm); if (s) { label = s; w = 1; } }
      if (!label) continue;
      const c = cls[label] || (cls[label] = { n: 0, tok: 0, f: {} });
      c.n += w; total += w;
      for (const ft of features(t, buckets)) { c.f[ft] = (c.f[ft] || 0) + w; c.tok += w; vocab.add(ft); }
    }
    return { cls, total, V: vocab.size || 1, buckets };
  }

  function classify(model, t) {
    const feats = features(t, model.buckets);
    const scores = [];
    for (const [label, c] of Object.entries(model.cls)) {
      let s = Math.log(c.n / model.total);
      for (const ft of feats) s += Math.log(((c.f[ft] || 0) + 0.5) / (c.tok + 0.5 * model.V));
      scores.push([label, s]);
    }
    if (!scores.length) return { category: '', confidence: 0 };
    const mx = Math.max(...scores.map(x => x[1]));
    const exps = scores.map(([l, s]) => [l, Math.exp(s - mx)]);
    const z = exps.reduce((a, x) => a + x[1], 0);
    exps.sort((a, b) => b[1] - a[1]);
    const win = model.cls[exps[0][0]];
    const evidence = feats.filter(ft => ft.startsWith('w:') && win.f[ft]).length;
    return { category: exps[0][0], confidence: exps[0][1] / z, evidence };
  }

  // "Which category does this text hint at", from concept hints plus your own keywords.
  function seedFinder(categories, fallback) {
    const seeds = D.seedKeywords(categories, fallback);
    const matchers = Object.entries(seeds).filter(([, w]) => w.length).map(([name, w]) => ({ name, m: D.keywordMatcher(w) }));
    return norm => {
      let best = null, len = 0;
      for (const { name, m } of matchers) { const hit = m(norm); if (hit && hit.length > len) { best = name; len = hit.length; } }
      return best;
    };
  }

  // ---------------------------------------------------------------- categories
  // Categories used in the sheet but missing from settings, with a suggested type.
  // A category whose rows all fall within a month (a trip, a move) is suggested as one-off.
  function discoverCategories(parsed, config) {
    const known = new Set(config.categories.map(c => fold(c.name)));
    const seen = {};
    for (const t of parsed) {
      if (!t.sheetCategory || known.has(fold(t.sheetCategory))) continue;
      const s = seen[t.sheetCategory] || (seen[t.sheetCategory] = { name: t.sheetCategory, n: 0, first: t.date, last: t.date });
      s.n++; if (t.date < s.first) s.first = t.date; if (t.date > s.last) s.last = t.date;
    }
    return Object.values(seen).sort((a, b) => b.n - a.n).map(s => {
      let type = D.guessType(s.name);
      const span = (fromIso(s.last) - fromIso(s.first)) / DAY;
      const generic = D.CONCEPTS.some(k => k.match[0].test(fold(s.name))) || /other|misc|ovrigt/.test(fold(s.name));
      if (type === 'everyday' && !generic && s.n >= 3 && span <= 31) type = 'oneoff';
      return { name: s.name, type, keywords: [], rows: s.n };
    });
  }

  // Kinds of spending with no category of their own yet, e.g. 60 rows that look like
  // subscriptions in a sheet without a Subscriptions category.
  function categorySuggestions(txs, categories) {
    const map = D.conceptMap(categories);
    const out = [];
    for (const k of D.CONCEPTS) {
      if (map[k.id] || k.id === 'lunch' || k.id === 'evening') continue;
      if (k.id === 'eatingout' && (map.lunch || map.evening)) continue;
      const m = D.keywordMatcher(k.words);
      const hits = txs.filter(t => t.amount < 0 && t.categorySource !== 'sheet' && m(t.norm));
      if (hits.length >= 5) out.push({ name: k.name, type: k.type, rows: hits.length, examples: [...new Set(hits.map(t => t.merchant))].slice(0, 4) });
    }
    return out.sort((a, b) => b.rows - a.rows);
  }

  // ---------------------------------------------------------------- annotation
  function annotate(parsed, config) {
    const categories = config.categories.concat(discoverCategories(parsed, config));
    const catByName = {};
    for (const c of categories) catByName[fold(c.name)] = c;
    const other = categories.find(c => /^(other|others|misc|miscellaneous|ovrigt|sonstiges|autre|otros)$/.test(fold(c.name)));
    const seeds = seedFinder(categories, other && other.name);
    const buckets = amountBuckets(parsed);
    const model = trainClassifier(parsed, catByName, seeds, buckets);
    const rules = config.rules || {};
    const instal = rules.instalments && rules.instalments.on === false ? () => null : D.ruleMatcher((rules.instalments && rules.instalments.words) || D.INSTALMENT_WORDS);
    const transfer = D.ruleMatcher((rules.transfers && rules.transfers.words) || D.TRANSFER_WORDS);
    const overrides = config.overrides || { rows: {}, merchants: {} };

    const txs = parsed.map(t => {
      const o = Object.assign({}, t);
      const own = catByName[fold(t.sheetCategory)];
      if (own) { o.category = own.name; o.categorySource = 'sheet'; }
      else if (t.amount < 0) {
        // Never seen this merchant and no keyword hint: Other is more honest than a guess.
        const p = classify(model, t);
        const s = seeds(t.norm);
        if (s && (p.confidence < 0.5 || !p.evidence)) o.category = s;
        else if (other && (!p.evidence || p.confidence < 0.4)) o.category = other.name;
        else o.category = p.category;
        o.confidence = p.evidence || s ? p.confidence : 0; o.categorySource = o.category ? 'model' : 'none';
      } else { o.category = ''; o.categorySource = 'none'; }
      o.type = (catByName[fold(o.category)] || {}).type || 'everyday';
      o.instalment = !!instal(t.desc);
      o.transfer = !!transfer(t.desc);
      return o;
    });

    // Opposite amounts within four days are one transfer seen from both accounts
    // (paying the card bill, moving money to savings), or a purchase and its refund.
    const pos = txs.filter(t => t.amount > 0);
    for (const t of txs) {
      if (t.amount >= 0 || t.transfer) continue;
      const match = pos.find(p => !p.paired && Math.abs(p.amount + t.amount) < 0.005 && Math.abs(fromIso(p.date) - fromIso(t.date)) <= 4 * DAY);
      if (match) { match.paired = true; t.transfer = true; t.pairedWith = match.row; }
    }

    // Typical purchase size, so thresholds work in any currency.
    const spend = txs.filter(t => t.amount < 0 && !t.transfer && (t.type === 'everyday' || t.type === 'fixed')).map(t => -t.amount);
    const typical = median(spend) || 1;

    const byCat = {};
    for (const t of txs) if (t.type === 'everyday' && t.amount < 0 && !t.instalment && !t.transfer) (byCat[t.category] = byCat[t.category] || []).push(-t.amount);
    const limits = {};
    for (const [c, xs] of Object.entries(byCat)) {
      const m = median(xs), mad = median(xs.map(x => Math.abs(x - m))) * 1.4826;
      limits[c] = Math.max(m + 5 * mad, 3 * m, 8 * typical);
    }

    // Same merchant, about the same amount, about once a month: a pass or membership.
    const monthly = new Set();
    const byMerchant = {};
    for (const t of txs) if (t.type === 'everyday' && t.amount <= -0.8 * typical && !t.instalment && t.merchant) (byMerchant[t.merchant] = byMerchant[t.merchant] || []).push(t);
    for (const [m, list] of Object.entries(byMerchant)) {
      if (list.length < 3) continue;
      const dates = list.map(t => fromIso(t.date).getTime()).sort((a, b) => a - b);
      const gaps = dates.slice(1).map((d, i) => (d - dates[i]) / DAY);
      const regular = gaps.filter(g => g >= 24 && g <= 38).length / gaps.length >= 0.7;
      const amts = list.map(t => -t.amount), md = median(amts);
      if (regular && amts.filter(a => Math.abs(a - md) / md < 0.15).length / amts.length >= 0.75) monthly.add(m);
    }

    for (const t of txs) {
      let status, reason;
      if (t.amount > 0) { status = 'ignored'; reason = t.paired ? 'Transfer between your own accounts' : 'Money in (income, refund or sale)'; }
      else if (t.transfer) { status = 'ignored'; reason = 'Transfer between your own accounts'; }
      else if (t.type === 'outside') { status = 'ignored'; reason = 'Not counted: ' + t.category; }
      else if (t.instalment) { status = 'ignored'; reason = 'Buy now, pay later instalment'; }
      else if (t.type === 'oneoff') { status = 'ignored'; reason = 'One-off: ' + t.category; }
      else if (t.type === 'fixed') { status = 'fixed'; reason = 'Fixed cost: ' + t.category; }
      else if (monthly.has(t.merchant)) { status = 'fixed'; reason = 'Paid about once a month (pass or membership)'; }
      else if (-t.amount > limits[t.category]) { status = 'ignored'; reason = 'One-off: far above your usual ' + t.category.toLowerCase() + ' spend'; }
      else { status = 'regular'; reason = ''; }
      t.autoStatus = status;
      t.key = txKey(t);
      const ov = overrides.rows[t.key] || overrides.merchants[t.merchant];
      if (ov && t.amount < 0) {
        t.overridden = true;
        if (ov === 'regular') {
          status = t.type === 'fixed' ? 'fixed' : 'regular'; reason = 'You marked this as part of a normal week';
          if (t.type !== 'everyday' && t.type !== 'fixed') t.type = 'everyday';
        } else { status = 'ignored'; reason = 'You marked this as a one-off'; }
      }
      t.status = status; t.reason = reason;
    }
    return { txs, model, limits, typical, categories, seeds };
  }

  // ---------------------------------------------------------------- forecasting
  const MODELS = [];
  for (const k of [4, 8, 13]) MODELS.push({ id: 'mean' + k, label: 'Average of last ' + k + ' weeks', f: h => { const s = h.slice(-k); return s.reduce((a, b) => a + b, 0) / s.length; } });
  for (const k of [4, 8, 13]) MODELS.push({ id: 'median' + k, label: 'Median of last ' + k + ' weeks', f: h => median(h.slice(-k)) });
  for (const a of [0.1, 0.2, 0.35, 0.5]) MODELS.push({
    id: 'ewma' + a, label: 'Weighted average (recent weeks count ' + (a >= 0.35 ? 'most' : 'more') + ')',
    f: h => { let s = median(h.slice(0, Math.min(4, h.length))); for (const x of h) s = a * x + (1 - a) * s; return s; }
  });
  MODELS.push({
    id: 'trend', label: 'Recent trend (8-week line)', f: h => {
      const s = h.slice(-8), n = s.length; if (n < 4) return median(s);
      const mx = (n - 1) / 2, my = s.reduce((a, b) => a + b, 0) / n;
      let num = 0, den = 0; s.forEach((y, i) => { num += (i - mx) * (y - my); den += (i - mx) ** 2; });
      return Math.max(0, my + (num / den) * (n - mx));
    }
  });

  /*
   * Walk-forward model selection: at each past week t, every method forecasts y[t]
   * from y[0..t-1]. The method with the lowest recency-weighted squared error wins
   * (squared error targets the expected weekly cost, which is what a budget needs).
   * Every completed week adds a test point, so the choice is re-learned weekly.
   */
  function fitCategory(y, minTrain) {
    minTrain = minTrain || 6;
    const T = y.length;
    if (T < minTrain + 3) {
      return { forecast: T ? y.reduce((a, b) => a + b, 0) / T : 0, low: quantile(y, 0.25), high: quantile(y, 0.75), model: { id: 'mean', label: 'Average so far (not enough weeks to compare methods yet)' }, mae: null, skill: null, backtest: [] };
    }
    const results = MODELS.map(m => ({ m, err: 0, abs: 0, res: [], preds: [] }));
    let naiveErr = 0, wsum = 0;
    for (let t = minTrain; t < T; t++) {
      const h = y.slice(0, t);
      const w = Math.pow(0.5, (T - 1 - t) / 13);
      for (const r of results) {
        const p = Math.max(0, r.m.f(h));
        r.err += w * (y[t] - p) ** 2; r.abs += w * Math.abs(y[t] - p); r.res.push(y[t] - p); r.preds.push(p);
      }
      naiveErr += w * (y[t] - h[h.length - 1]) ** 2; wsum += w;
    }
    results.sort((a, b) => a.err - b.err);
    const best = results[0];
    const forecast = Math.max(0, best.m.f(y));
    const recent = best.res.slice(-26);
    return {
      forecast,
      low: Math.max(0, Math.min(forecast, forecast + quantile(recent, 0.2))),
      high: Math.max(forecast, forecast + quantile(recent, 0.8)),
      model: { id: best.m.id, label: best.m.label },
      mae: best.abs / wsum,
      skill: naiveErr > 0 ? 1 - Math.sqrt(best.err / naiveErr) : null,
      backtest: best.preds.map((p, i) => ({ i: minTrain + i, predicted: p, actual: y[minTrain + i] }))
    };
  }

  /*
   * Full analysis. The target week is the current week, or the next one on the last
   * day of the week (so on that evening you plan the coming week).
   */
  function analyse(raw, opts) {
    opts = opts || {};
    const config = opts.config;
    const ws = config.weekStart == null ? 1 : config.weekStart;
    const now = new Date();
    const today = opts.today || iso(new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())));
    const parsed = parseRows(raw, config);
    const ann = annotate(parsed, config);
    const txs = ann.txs;
    const newCategories = ann.categories.slice(config.categories.length);
    if (!txs.length) return { empty: true, txs, today, newCategories, model: ann.model, seeds: ann.seeds, allCategories: ann.categories, suggestions: [] };

    const thisWeek = weekStart(today, ws);
    const lastDay = addDays(thisWeek, 6) === today;
    const targetWeek = lastDay ? addDays(thisWeek, 7) : thisWeek;
    const lastComplete = addDays(targetWeek, -7);
    const dated = txs.filter(t => t.date <= addDays(lastComplete, 6));
    const first = dated.length ? dated.reduce((m, t) => (t.date < m ? t.date : m), dated[0].date) : today;
    const weeks = [];
    for (let w = weekStart(first, ws); w <= lastComplete; w = addDays(w, 7)) weeks.push(w);
    const idx = Object.fromEntries(weeks.map((w, i) => [w, i]));
    const series = {};
    for (const c of ann.categories) if (c.type === 'everyday') series[c.name] = weeks.map(() => 0);
    for (const t of txs) {
      if (t.status !== 'regular') continue;
      if (!series[t.category]) series[t.category] = weeks.map(() => 0); // counted after an override
      const i = idx[weekStart(t.date, ws)];
      if (i !== undefined) series[t.category][i] -= t.amount;
    }

    const categories = [];
    for (const [cat, y] of Object.entries(series)) {
      if (!y.some(v => v > 0)) continue;
      categories.push(Object.assign({ category: cat, history: y }, fitCategory(y)));
    }
    categories.sort((a, b) => b.forecast - a.forecast);

    const spent = {};
    for (const t of txs) if (weekStart(t.date, ws) === targetWeek && t.amount < 0 && t.status === 'regular') spent[t.category] = (spent[t.category] || 0) - t.amount;

    // Fixed costs and instalments per month: median of the last three full months.
    const curMonth = today.slice(0, 7);
    const months = {};
    for (const t of txs) {
      if (t.amount >= 0) continue;
      const m = t.date.slice(0, 7); if (m >= curMonth) continue;
      const b = months[m] || (months[m] = { fixed: 0, instalments: 0 });
      if (t.status === 'fixed') b.fixed -= t.amount;
      if (t.instalment && t.status === 'ignored' && !t.overridden) b.instalments -= t.amount;
    }
    const recentMonths = Object.keys(months).sort().slice(-3);
    const fixedMonthly = median(recentMonths.map(m => months[m].fixed));
    const instalmentsMonthly = median(recentMonths.map(m => months[m].instalments));

    // Budget: share what the monthly aim leaves after fixed costs across day-to-day
    // categories, never below what a quieter week of yours looks like.
    const aim = Number(config.aim) || 0;
    const weeksPerMonth = 365.25 / 12 / 7;
    const expected = categories.reduce((a, c) => a + c.forecast, 0);
    const floor = categories.reduce((a, c) => a + c.low, 0);
    const allowance = aim > 0 ? Math.max(0, (aim - fixedMonthly) / weeksPerMonth) : expected;
    const scale = aim > 0 && expected > allowance && expected > 0 ? allowance / expected : 1;
    for (const c of categories) {
      c.budget = niceRound(Math.max(c.low, c.forecast * scale));
      c.spent = spent[c.category] || 0;
    }

    return {
      today, targetWeek, targetWeekEnd: addDays(targetWeek, 6), lastComplete, weekStart: ws,
      weeksOfHistory: weeks.length, weeks, categories, expected, allowance, floor, aim,
      budgetTotal: categories.reduce((a, c) => a + c.budget, 0),
      fixedMonthly, instalmentsMonthly, aimReachable: !aim || floor <= allowance,
      txs, limits: ann.limits, typical: ann.typical, model: ann.model, seeds: ann.seeds,
      allCategories: ann.categories, newCategories,
      suggestions: categorySuggestions(txs, ann.categories),
      classifierAccuracy: opts.skipAccuracy ? null : classifierAccuracy(parsed, ann.categories)
    };
  }

  // Five-fold check of the classifier on rows you categorised yourself.
  function classifierAccuracy(parsed, categories) {
    const catByName = {}; for (const c of categories) catByName[fold(c.name)] = c;
    const labelled = parsed.filter(t => catByName[fold(t.sheetCategory)] && catByName[fold(t.sheetCategory)].type !== 'oneoff' && t.amount < 0);
    if (labelled.length < 20) return null;
    const other = categories.find(c => /^(other|others|misc|miscellaneous|ovrigt|sonstiges|autre|otros)$/.test(fold(c.name)));
    const seeds = seedFinder(categories, other && other.name), buckets = amountBuckets(parsed);
    let ok = 0, n = 0;
    for (let k = 0; k < 5; k++) {
      const test = new Set(labelled.filter((_, i) => i % 5 === k));
      const m = trainClassifier(parsed.filter(t => !test.has(t)), catByName, seeds, buckets);
      for (const t of test) { n++; if (classify(m, t).category === catByName[fold(t.sheetCategory)].name) ok++; }
    }
    return { accuracy: ok / n, n };
  }

  // Category suggestion while typing a new expense.
  function suggest(model, desc, amount, account, seeds) {
    const t = { norm: normalizeDesc(desc), amount: -Math.abs(amount || 1), account: account || '' };
    if (!t.norm) return null;
    const p = classify(model, t);
    if (p.category && p.evidence) return Object.assign(p, { source: 'history' });
    const s = seeds && seeds(t.norm);
    return s ? { category: s, confidence: 0, evidence: 0, source: 'keyword' } : null;
  }

  const api = {
    normalizeDesc, merchantKey, parseAmount, resolveDate, serialToIso, isoToSerial, parseRows,
    annotate, discoverCategories, classify, suggest, fitCategory, analyse,
    weekStart, addDays, iso, fromIso, txKey, median, quantile, niceRound, MODELS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== 'undefined' ? window : this);
