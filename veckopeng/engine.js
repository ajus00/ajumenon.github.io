/*
 * Kronor engine: parsing, categorisation, one-off detection and weekly forecasting.
 * Pure functions, no DOM. Runs in the browser (window.Engine) and in Node (module.exports).
 *
 * Input: raw rows as returned by the Apps Script API
 *   { row, sheet, a, b, c, d, e }  -> Date, Bank, Description, Category, Amount
 *   a is "yyyy-MM-dd" when the cell is a real date, otherwise the cell text
 *   (e.g. "Saturday, August 1,") which is resolved against neighbouring rows.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- categories
  // Categories as they are written in the sheet's "Catogory" column.
  const CATEGORIES = [
    'Groceries', 'Lunch Out', 'Night Out', 'Transportation',
    'Gym/training/wellness', 'Hobbies/Leisure', 'Home', 'Other',
    'Subscriptions', 'Monthly payment', 'Rent & others', 'Investment'
  ];

  // How each category is treated by the forecaster.
  //   flex     – day-to-day spending you control week to week (forecast + budget)
  //   fixed    – recurring commitments (counted against the monthly aim, not forecast weekly)
  //   ignored  – never counted as spending (investments)
  const KIND = {
    'Groceries': 'flex', 'Lunch Out': 'flex', 'Night Out': 'flex', 'Transportation': 'flex',
    'Gym/training/wellness': 'flex', 'Hobbies/Leisure': 'flex', 'Home': 'flex', 'Other': 'flex',
    'Subscriptions': 'fixed', 'Monthly payment': 'fixed', 'Rent & others': 'fixed',
    'Investment': 'ignored'
  };

  // Seed rules: merchant patterns seen in the sheet. They label training data for the
  // classifier; the classifier then generalises to merchants the rules don't know.
  const RULES = [
    ['Investment', /\b(avanza|nordnet|nordnent|skilling|coinbase|upstox)\b|nordea (invest|fund)|overforing \d|^overforing/],
    ['Monthly payment', /\b(klarna|karna|riverty|rivertly|avarda|wagner)\b|^k\*|autogiro k\*/],
    ['Rent & others', /\b(rent|hyra|electricity|internet|bredband\d?|if|if skadefors|insurance|insurace|tele ?2|sulf|vardagspaket)\b|^nordea ?$|^noredea$/],
    ['Subscriptions', /\b(apple|spotify|hallon|claude|caude|chatgpt|netflix|youtube|amazon pri\w*|uber one|uber \*?one|lyca|novo ?resume|novoresume|higgsfield|linkedin|lifesum|hinge|steamgames|investing\.com)\b/],
    ['Transportation', /\b(jlt|sl|sj|region jonk\w*|bolt|taxi|bus|vy|navigo|quickk|scooter|parkster|freetrailer|train|bus 4 you)\b|uber taxi|uber \*? ?trip/],
    ['Gym/training/wellness', /\b(nordic wellness|nw|friskis|gym\w*|actic|climb\w*|klattervigoren|kalttervigoren|sauna|protein|shake|supplements?|bulk|armwres\w*|selecta|gymgrossis|blood test|apotek\w*|apotea|apohem|kronans)\b/],
    ['Groceries', /\b(lidl\w*|ica|hemkop|coop|willys|daachi|indian store|myway|maxi|city gross|netto|aroma|rudenstams)\b/],
    ['Lunch Out', /\b(lunch|jibs|jbs|jibls|liban deli|mr rice|guv\w*naren|fc grup\w*|kapte?n falafel|kaptain falafel|tast of beirut|bryggan|rio|werket|espresso house|espreses|dallu?cc?i|coffee|cafe|caf|max burgers?|kajen|grill|bent gastronomi|konditori)\b/],
    ['Night Out', /\b(uber ?eats|wolt|dinner|bar|drinks?|bongo|murphys|pitchers|shooters|systembolaget|pizza|kebab|basta|torst|bowling|shisha|mochi|ice cream|gelato|stuk)\b/],
    ['Home', /\b(ikea|jysk|clas ohlson|biltema|kjell|net ?on ?net|erikshjalpen|plants?)\b/],
    ['Hobbies/Leisure', /\b(tradera|vinted|paintball|art|painting|museum|book\w*|game|show|lottery|postkod)\b/]
  ];

  // Not spending at all: moving money between your own accounts.
  const TRANSFER = /(credit (card )?refund|nordea premi\w*|premium refund|platinum credit card|nordea credit card|betalning pg|revolut|revlout|revlut)/;
  // Buy-now-pay-later: instalments of a purchase made earlier. Ignored by the forecaster.
  const INSTALMENT = /\b(klarna|karna|riverty|rivertly|avarda)\b|^k\*|autogiro k\*/;

  // ---------------------------------------------------------------- utilities
  const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july',
    'august', 'september', 'october', 'november', 'december'];
  const DAY = 86400000;

  function fold(s) {
    return String(s || '').toLowerCase()
      .replace(/[åä]/g, 'a').replace(/ö/g, 'o').replace(/é/g, 'e').replace(/ü/g, 'u');
  }

  // Strip bank-import noise: "Kortköp 260801 LIDL370JONKOPINGSODR" -> "lidl jonkopingsodr"
  function normalizeDesc(s) {
    let t = fold(s);
    t = t.replace(/^(kortkop|kortköp)\s+\d{6}\s*/, '')
      .replace(/^autogiro\s+/, '')
      .replace(/^swish (betalning|inbetalning|aterbetalning)\s+/, '')
      .replace(/\bswish\b/g, ' ')
      .replace(/^(betalning|open banking) (bg|pg) [\d-]+\s*/, '')
      .replace(/(\D)(\d)/g, '$1 $2')
      .replace(/[0-9]+/g, ' ')
      .replace(/[^a-z*.\s]/g, ' ')
      .replace(/\s+/g, ' ').trim();
    return t;
  }

  // Short display name for a merchant: first one or two meaningful words.
  function merchantKey(s) {
    const n = normalizeDesc(s).replace(/^k\*/, '');
    const words = n.split(' ').filter(w => w.length > 1 && !/^(ab|se|com|the|och|and|for|with)$/.test(w));
    return words.slice(0, 2).join(' ') || n;
  }

  function parseAmount(v) {
    if (typeof v === 'number') return v;
    if (v == null) return NaN;
    let s = String(v).trim().replace(/\s|kr|sek/gi, '');
    if (!s) return NaN;
    if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) s = s.replace(/\./g, '');
    s = s.replace(',', '.');
    const n = Number(s);
    return isFinite(n) ? n : NaN;
  }

  function iso(d) {
    const y = d.getUTCFullYear(), m = d.getUTCMonth() + 1, dd = d.getUTCDate();
    return y + '-' + String(m).padStart(2, '0') + '-' + String(dd).padStart(2, '0');
  }
  function fromIso(s) { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); }
  function addDays(s, n) { return iso(new Date(fromIso(s).getTime() + n * DAY)); }
  function weekStart(s) { const d = fromIso(s); const wd = (d.getUTCDay() + 6) % 7; return iso(new Date(d.getTime() - wd * DAY)); }

  // Resolve text dates like "Saturday, August 1," using the previous resolved date's year.
  function resolveDate(a, prevIso) {
    if (!a) return null;
    const s = String(a).trim();
    if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
    const m = fold(s).match(/(january|february|march|april|may|june|july|august|september|october|november|december)\s+(\d{1,2})/);
    if (!m) return null;
    const month = MONTHS.indexOf(m[1]), day = Number(m[2]);
    let year = prevIso ? Number(prevIso.slice(0, 4)) : new Date().getUTCFullYear();
    if (prevIso && month < Number(prevIso.slice(5, 7)) - 1 - 6) year += 1; // crossed new year
    return iso(new Date(Date.UTC(year, month, day)));
  }

  // ---------------------------------------------------------------- parsing
  function parseRows(raw) {
    const out = [];
    let prev = null;
    for (const r of raw) {
      const date = resolveDate(r.a, prev) || prev;
      if (date) prev = date;
      const amount = parseAmount(r.e);
      if (!date || !isFinite(amount) || amount === 0) continue;
      const desc = String(r.c == null ? '' : r.c).trim();
      const cat = String(r.d == null ? '' : r.d).trim();
      out.push({
        row: r.row, sheet: r.sheet, date, bank: String(r.b || '').trim(),
        desc, sheetCategory: cat, amount,
        norm: normalizeDesc(desc), merchant: merchantKey(desc)
      });
    }
    return out;
  }

  function txKey(t) { return t.date + '|' + t.norm + '|' + Math.round(t.amount * 100); }

  // ---------------------------------------------------------------- classifier
  function ruleCategory(norm) {
    for (const [cat, re] of RULES) if (re.test(norm)) return cat;
    return null;
  }

  function features(t) {
    const f = [];
    const words = t.norm.split(' ').filter(w => w.length > 1);
    for (const w of words) {
      f.push('w:' + w);
      const p = '^' + w + '$';
      for (let i = 0; i + 3 <= p.length; i++) f.push('g:' + p.slice(i, i + 3));
    }
    const a = Math.abs(t.amount);
    f.push('amt:' + (a < 60 ? 0 : a < 150 ? 1 : a < 400 ? 2 : a < 1000 ? 3 : 4));
    if (t.bank) f.push('bank:' + fold(t.bank));
    return f;
  }

  // Multinomial naive Bayes with Laplace smoothing. Labels: the sheet's own categories
  // (weight 3, these are your decisions) plus rule-matched rows (weight 1).
  function trainClassifier(txs) {
    const cls = {}, vocab = new Set();
    let total = 0;
    for (const t of txs) {
      if (t.amount >= 0) continue;
      let label = null, w = 0;
      if (KIND[t.sheetCategory]) { label = t.sheetCategory; w = 3; }
      else { const r = ruleCategory(t.norm); if (r) { label = r; w = 1; } }
      if (!label) continue;
      const c = cls[label] || (cls[label] = { n: 0, tok: 0, f: {} });
      c.n += w; total += w;
      for (const ft of features(t)) { c.f[ft] = (c.f[ft] || 0) + w; c.tok += w; vocab.add(ft); }
    }
    return { cls, total, V: vocab.size || 1 };
  }

  function classify(model, t) {
    const feats = features(t);
    const scores = [];
    for (const [label, c] of Object.entries(model.cls)) {
      let s = Math.log(c.n / model.total);
      for (const ft of feats) s += Math.log(((c.f[ft] || 0) + 0.5) / (c.tok + 0.5 * model.V));
      scores.push([label, s]);
    }
    if (!scores.length) return { category: 'Other', confidence: 0 };
    const mx = Math.max(...scores.map(x => x[1]));
    const exps = scores.map(([l, s]) => [l, Math.exp(s - mx)]);
    const z = exps.reduce((a, x) => a + x[1], 0);
    exps.sort((a, b) => b[1] - a[1]);
    return { category: exps[0][0], confidence: exps[0][1] / z, alternatives: exps.slice(1, 3).map(x => x[0]) };
  }

  // Leave-one-out style check of the classifier on rows you categorised yourself.
  function classifierAccuracy(txs) {
    const labelled = txs.filter(t => KIND[t.sheetCategory] && t.amount < 0);
    if (labelled.length < 20) return null;
    let ok = 0, n = 0;
    const folds = 5;
    for (let k = 0; k < folds; k++) {
      const test = labelled.filter((_, i) => i % folds === k);
      const train = txs.filter(t => !test.includes(t));
      const m = trainClassifier(train);
      for (const t of test) { n++; if (classify(m, t).category === t.sheetCategory) ok++; }
    }
    return { accuracy: ok / n, n };
  }

  // ---------------------------------------------------------------- annotation
  function median(a) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
  function quantile(a, q) { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const p = (s.length - 1) * q; const lo = Math.floor(p), hi = Math.ceil(p); return s[lo] + (s[hi] - s[lo]) * (p - lo); }

  /*
   * Decide, for every transaction, its category and whether it counts as regular
   * spending. Returns new objects with: category, categorySource, kind, status, reason.
   * status: 'regular' | 'fixed' | 'ignored'
   * overrides: { rows: {txKey: 'regular'|'ignored'}, merchants: {merchant: 'regular'|'ignored'} }
   */
  function annotate(parsed, overrides) {
    overrides = overrides || { rows: {}, merchants: {} };
    const model = trainClassifier(parsed);
    const tripCats = new Set();

    const txs = parsed.map(t => {
      const o = Object.assign({}, t);
      if (KIND[t.sheetCategory]) { o.category = t.sheetCategory; o.categorySource = 'sheet'; }
      else if (t.sheetCategory) { o.category = t.sheetCategory; o.categorySource = 'sheet'; tripCats.add(t.sheetCategory); }
      else if (t.amount < 0) {
        const p = classify(model, t);
        const rule = ruleCategory(t.norm);
        o.category = (p.confidence < 0.5 && rule) ? rule : (p.confidence < 0.4 ? 'Other' : p.category);
        o.confidence = p.confidence;
        o.categorySource = 'model';
      } else { o.category = ''; o.categorySource = 'none'; }
      o.kind = KIND[o.category] || (o.category ? 'trip' : 'none');
      o.instalment = INSTALMENT.test(t.norm);
      return o;
    });

    // Robust per-category thresholds for one-off purchases (flex categories only).
    const byCat = {};
    for (const t of txs) if (t.kind === 'flex' && t.amount < 0 && !t.instalment && !TRANSFER.test(t.norm)) (byCat[t.category] = byCat[t.category] || []).push(-t.amount);
    const limits = {};
    for (const [c, xs] of Object.entries(byCat)) {
      const m = median(xs), mad = median(xs.map(x => Math.abs(x - m))) * 1.4826;
      limits[c] = Math.max(m + 5 * mad, 3 * m, 1000);
    }

    // Same merchant, about the same amount, about once a month: a pass or membership, not day-to-day.
    const monthly = new Set();
    const byMerchant = {};
    for (const t of txs) if (t.kind === 'flex' && t.amount <= -150 && !t.instalment) (byMerchant[t.merchant] = byMerchant[t.merchant] || []).push(t);
    for (const [m, list] of Object.entries(byMerchant)) {
      const months = new Set(list.map(t => t.date.slice(0, 7)));
      if (months.size < 3 || list.length > months.size * 1.3) continue;
      const amts = list.map(t => -t.amount), md = median(amts);
      if (amts.filter(a => Math.abs(a - md) / md < 0.15).length / amts.length >= 0.75) monthly.add(m);
    }

    for (const t of txs) {
      let status, reason;
      if (t.amount > 0) { status = 'ignored'; reason = TRANSFER.test(t.norm) ? 'Card payment / transfer' : 'Money in (income, refund or sale)'; }
      else if (TRANSFER.test(t.norm)) { status = 'ignored'; reason = 'Transfer between your own accounts'; }
      else if (t.kind === 'ignored') { status = 'ignored'; reason = 'Investment'; }
      else if (t.instalment) { status = 'ignored'; reason = 'Klarna-style instalment (paid off over time)'; }
      else if (t.kind === 'trip') { status = 'ignored'; reason = 'Trip spending (' + t.category + ')'; }
      else if (t.kind === 'fixed') { status = 'fixed'; reason = t.category === 'Rent & others' ? 'Rent and bills' : 'Recurring commitment'; }
      else if (t.kind === 'flex' && monthly.has(t.merchant) && t.amount <= -150) { status = 'fixed'; reason = 'Monthly payment (pass or membership)'; }
      else if (t.kind === 'flex' && -t.amount > limits[t.category]) { status = 'ignored'; reason = 'One-off: far above your usual ' + t.category.toLowerCase() + ' spend'; }
      else { status = 'regular'; reason = ''; }
      t.autoStatus = status;
      const ov = overrides.rows[txKey(t)] || overrides.merchants[t.merchant];
      if (ov && t.amount < 0) {
        t.overridden = true;
        if (ov === 'regular') { status = t.kind === 'fixed' ? 'fixed' : 'regular'; reason = 'You marked this as regular'; if (t.kind !== 'flex' && t.kind !== 'fixed') { t.kind = 'flex'; t.category = t.category && KIND[t.category] ? t.category : 'Other'; } }
        else { status = 'ignored'; reason = 'You marked this as one-off'; }
      }
      t.status = status; t.reason = reason; t.key = txKey(t);
    }
    return { txs, model, limits, tripCategories: [...tripCats] };
  }

  // ---------------------------------------------------------------- weekly series
  function weeklySeries(txs, firstWeek, lastWeek) {
    const weeks = [];
    for (let w = firstWeek; w <= lastWeek; w = addDays(w, 7)) weeks.push(w);
    const idx = Object.fromEntries(weeks.map((w, i) => [w, i]));
    const series = {};
    for (const c of CATEGORIES) if (KIND[c] === 'flex') series[c] = weeks.map(() => 0);
    for (const t of txs) {
      if (t.status !== 'regular' || !series[t.category]) continue;
      const i = idx[weekStart(t.date)];
      if (i !== undefined) series[t.category][i] += -t.amount;
    }
    return { weeks, series };
  }

  // ---------------------------------------------------------------- forecasting
  // Candidate models; each maps a history (oldest first) to a point forecast.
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
  const NAIVE = h => h[h.length - 1];

  /*
   * Walk-forward model selection: at each past week t, every model forecasts y[t]
   * from y[0..t-1]. The model with the lowest recency-weighted absolute error wins.
   * Adding a completed week adds a new test point, so the choice is re-learned weekly.
   */
  function fitCategory(y, minTrain) {
    minTrain = minTrain || 6;
    const T = y.length;
    if (T < minTrain + 3) {
      const f = median(y);
      return { forecast: f, low: quantile(y, 0.25), high: quantile(y, 0.75), model: { id: 'median', label: 'Median (not enough history yet)' }, mae: null, skill: null, backtest: [] };
    }
    const results = MODELS.map(m => ({ m, err: 0, abs: 0, res: [], preds: [] }));
    let naiveErr = 0, wsum = 0;
    for (let t = minTrain; t < T; t++) {
      const h = y.slice(0, t);
      const age = T - 1 - t;
      const w = Math.pow(0.5, age / 13); // half-life of 13 weeks
      for (const r of results) {
        const p = Math.max(0, r.m.f(h));
        r.err += w * (y[t] - p) ** 2; r.abs += w * Math.abs(y[t] - p); r.res.push(y[t] - p); r.preds.push(p);
      }
      naiveErr += w * (y[t] - NAIVE(h)) ** 2; wsum += w;
    }
    results.sort((a, b) => a.err - b.err);
    const best = results[0];
    const forecast = Math.max(0, best.m.f(y));
    const recentRes = best.res.slice(-26);
    return {
      forecast,
      low: Math.max(0, forecast + quantile(recentRes, 0.2)),
      high: Math.max(0, forecast + quantile(recentRes, 0.8)),
      model: { id: best.m.id, label: best.m.label },
      mae: best.abs / wsum,
      skill: naiveErr > 0 ? 1 - Math.sqrt(best.err / naiveErr) : null,
      backtest: best.preds.map((p, i) => ({ i: minTrain + i, predicted: p, actual: y[minTrain + i] }))
    };
  }

  /*
   * Full analysis. `today` is "yyyy-MM-dd". The target week is the current week,
   * or the next one when today is Sunday (so on Sunday evening you plan Monday on).
   */
  function analyse(raw, opts) {
    opts = opts || {};
    const today = opts.today || iso(new Date(Date.UTC(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())));
    const parsed = parseRows(raw);
    const ann = annotate(parsed, opts.overrides);
    const txs = ann.txs;
    if (!txs.length) return { empty: true, txs };

    const thisWeek = weekStart(today);
    const isSunday = fromIso(today).getUTCDay() === 0;
    const targetWeek = isSunday ? addDays(thisWeek, 7) : thisWeek;
    const lastComplete = addDays(targetWeek, -7);
    const dated = txs.filter(t => t.date <= addDays(lastComplete, 6));
    const firstWeek = weekStart(dated.length ? dated.reduce((m, t) => t.date < m ? t.date : m, dated[0].date) : today);
    const hist = weeklySeries(txs, firstWeek, lastComplete);

    const categories = [];
    for (const [cat, y] of Object.entries(hist.series)) {
      const total = y.reduce((a, b) => a + b, 0);
      if (total <= 0) continue;
      const fit = fitCategory(y);
      categories.push(Object.assign({ category: cat, history: y }, fit));
    }
    categories.sort((a, b) => b.forecast - a.forecast);

    // Spent so far in the target week.
    const spent = {};
    let spentFixed = 0;
    for (const t of txs) {
      if (weekStart(t.date) !== targetWeek || t.amount >= 0) continue;
      if (t.status === 'regular') spent[t.category] = (spent[t.category] || 0) - t.amount;
      if (t.status === 'fixed') spentFixed -= t.amount;
    }

    // Fixed monthly commitments: median of the last three full months, rent excluded
    // (the sheet's "Overall expenses so far (without investment & rent)" convention).
    const monthOf = d => d.slice(0, 7);
    const curMonth = monthOf(today);
    const months = {};
    for (const t of txs) {
      if (t.amount >= 0) continue;
      const m = monthOf(t.date); if (m >= curMonth) continue;
      const bucket = months[m] || (months[m] = { fixed: 0, instalments: 0, rent: 0 });
      if (t.status === 'fixed' && t.category !== 'Rent & others') bucket.fixed -= t.amount;
      if (t.status === 'fixed' && t.category === 'Rent & others') bucket.rent -= t.amount;
      if (t.instalment && t.status === 'ignored') bucket.instalments -= t.amount;
    }
    const lastMonths = Object.keys(months).sort().slice(-3);
    const fixedMonthly = median(lastMonths.map(m => months[m].fixed));
    const instalmentsMonthly = median(lastMonths.map(m => months[m].instalments));
    const rentMonthly = median(lastMonths.map(m => months[m].rent));

    // Budget: share the monthly aim, after fixed costs, across flex categories.
    const aim = opts.monthlyAim || 10000;
    const weeksPerMonth = 365.25 / 12 / 7;
    const allowance = Math.max(0, (aim - fixedMonthly) / weeksPerMonth);
    const expected = categories.reduce((a, c) => a + c.forecast, 0);
    const floor = categories.reduce((a, c) => a + c.low, 0);
    let scale = expected > allowance && expected > 0 ? allowance / expected : 1;
    for (const c of categories) {
      c.budget = Math.round(Math.max(c.low, c.forecast * scale) / 10) * 10;
      c.spent = spent[c.category] || 0;
    }
    const budgetTotal = categories.reduce((a, c) => a + c.budget, 0);

    return {
      today, targetWeek, targetWeekEnd: addDays(targetWeek, 6), lastComplete,
      weeksOfHistory: hist.weeks.length, weeks: hist.weeks,
      categories, expected, allowance, floor, budgetTotal, aim,
      fixedMonthly, instalmentsMonthly, rentMonthly,
      aimReachable: floor <= allowance,
      spentFixedThisWeek: spentFixed,
      txs, limits: ann.limits, tripCategories: ann.tripCategories,
      classifierAccuracy: opts.skipAccuracy ? null : classifierAccuracy(parsed),
      model: ann.model
    };
  }

  // Suggest a category for a new expense while you type.
  function suggest(model, desc, amount, bank) {
    const t = { norm: normalizeDesc(desc), amount: -Math.abs(amount || 100), bank: bank || '' };
    if (!t.norm) return null;
    const p = classify(model, t);
    const rule = ruleCategory(t.norm);
    if (p.confidence < 0.5 && rule) return { category: rule, confidence: 0.5 };
    return p;
  }

  const api = {
    CATEGORIES, KIND, normalizeDesc, merchantKey, parseAmount, resolveDate, parseRows,
    annotate, trainClassifier, classify, suggest, weeklySeries, fitCategory, analyse,
    weekStart, addDays, iso, fromIso, txKey, median, quantile, MODELS
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Engine = api;
})(typeof window !== 'undefined' ? window : this);
