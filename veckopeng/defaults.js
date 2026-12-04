/*
 * Veckopeng defaults: starter categories, international keyword hints, currencies and
 * column-name detection. Nothing here is tied to one person, bank or country; every
 * value is a starting point the user can change in Settings.
 */
(function (root) {
  'use strict';

  // ---------------------------------------------------------------- category types
  // everyday – forecast every week and given a weekly budget
  // fixed    – bills and subscriptions: counted against the monthly aim, not budgeted weekly
  // oneoff   – trips and other one-off spending: shown, but never shapes the forecast
  // outside  – not part of spending at all (savings, investments, or rent if your aim leaves it out)
  const TYPES = {
    everyday: { label: 'Day-to-day', help: 'Forecast every week and given a weekly budget' },
    fixed: { label: 'Fixed costs', help: 'Bills and subscriptions. Counted against your monthly aim, not budgeted weekly' },
    oneoff: { label: 'One-off', help: 'Trips and other one-off spending. Kept out of the forecast' },
    outside: { label: 'Not counted', help: 'Savings, investments, or rent if your aim leaves it out' }
  };

  // ---------------------------------------------------------------- concepts
  // A concept is a kind of spending. Its keywords are starter hints only: the classifier
  // learns mostly from the categories you set yourself. A trailing * means "starts with".
  // A concept attaches to the first of your categories whose name matches one of its
  // `match` patterns, in order (so "Lunch Out" picks up lunch places, "Night Out" bars).
  const CONCEPTS = [
    {
      id: 'groceries', name: 'Groceries', type: 'everyday', match: [/grocer|supermarket|food ?shop|livsmedel|matvaror|^mat$|^food$|^groceries/],
      words: 'supermarket*|grocer*|groceries|lidl*|aldi*|ica|maxi ica|ica maxi|coop*|willys|hemkop|netto|city gross|tempo|mathem|matsmart|tesco*|sainsbury*|asda|morrisons|waitrose|walmart|kroger|safeway|costco|whole foods|trader joe*|carrefour*|auchan|leclerc|intermarche|monoprix|rewe|edeka|kaufland|penny|spar|albert heijn|jumbo|mercadona|conad|esselunga|migros|kiwi|rema|meny|prisma|k market|s market|bigbasket|dmart|reliance fresh|instacart|picnic|oda|food store|butcher'
    },
    {
      id: 'lunch', name: 'Lunch out', type: 'everyday', match: [/lunch|lunsj|mittag|^cafe|coffee|fika/, /eat|dining|restaurant|food ?out|takeaway/, /night|dinner|drinks|going out/],
      words: 'lunch*|cafe*|caf|coffee*|espresso*|kaffe*|starbucks|costa|pret|canteen|cafeteria|bakery|bageri|konditori|sandwich*|deli|fika|pressbyran|seven eleven|subway'
    },
    {
      id: 'evening', name: 'Night out', type: 'everyday', match: [/night|dinner|drinks|party|going out|middag|bar$/, /eat|dining|restaurant|food ?out|takeaway/, /lunch/],
      words: 'dinner*|bar|bars|pub*|drinks*|beer|cocktail*|nightclub|club|systembolaget|uber eats|wolt|foodora|deliveroo|doordash|grubhub|just eat|swiggy|zomato|takeaway|take away|bowling|shisha|karaoke'
    },
    {
      id: 'eatingout', name: 'Eating out', type: 'everyday', match: [/eat|dining|restaurant|food ?out|takeaway/, /night|dinner|drinks|going out/, /lunch/],
      words: 'restaurant*|pizza*|pizzeria|burger*|sushi|kebab*|falafel|mcdonald*|max burgers|burger king|kfc|domino*|five guys|bistro|diner|grill*|food court|street food|streetfood|noodle*|ramen|taco*|thai|curry'
    },
    {
      id: 'transport', name: 'Transport', type: 'everyday', match: [/transport|commut|transit|fuel|taxi|^car|^bus|resor$/],
      words: 'bus*|train*|metro|tram*|taxi*|uber trip|uber taxi|bolt|lyft|parking*|parkster|easypark|fuel|petrol|gas station|shell|circle k|preem|okq*|ingo|esso|bp|toll*|car wash|scooter*|voi|lime|tier|sl|sj|jlt|skanetrafiken|vasttrafik|ostgotatrafiken|region jonkoping*|lanstrafik*|ruter|hsl|tfl|oyster|mta|deutsche bahn|db bahn|sncf|ratp|renfe|trenitalia|ns|flixbus|vy|navigo'
    },
    {
      id: 'health', name: 'Health & fitness', type: 'everyday', match: [/health|fitness|\bgym|wellness|\bsports?\b|training|medical|pharma|halsa|traning/],
      words: 'gym*|fitness*|sats|nordic wellness|friskis*|actic|puregym|anytime fitness|yoga*|pilates|climb*|klatter*|swim*|sauna|physio*|pharmacy|apotek*|apotea|apohem|kronans|boots|cvs|walgreens|doctor|dentist*|tandlak*|clinic*|hospital|vardcentral*|protein*|supplement*|vitamin*|gymgrossis|bodylab|myprotein'
    },
    {
      id: 'subscriptions', name: 'Subscriptions', type: 'fixed', match: [/subscri|streaming|abonnemang|digital/, /\bbills?\b|utilit/],
      words: 'netflix|spotify|apple.com|apple bill|apple.com bill|itunes|icloud|google one|google storage|youtube premium|disney*|hbo|viaplay|prime video|amazon prime|amazon pri*|audible|storytel|bookbeat|chatgpt|openai|claude|anthropic|adobe|microsoft*|office|dropbox|patreon|duolingo|linkedin|notion|canva|github|playstation plus|game pass|uber one|lifesum|hinge|tinder|bumble|novoresume|novo resume'
    },
    {
      id: 'bills', name: 'Bills & utilities', type: 'fixed', match: [/\bbills?\b|utilit|insurance|phone|mobile|internet|electric|energy|rakning|forsakring/, /\brent\b|housing|hyra|mortgage|boende/],
      words: 'electricity|electric*|power bill|energy|vattenfall|ellevio|eon|fortum|tibber|water bill|gas bill|internet|broadband|bredband*|fiber|telia|tele|telenor|hallon|comviq|tre|three|vodafone|verizon|t mobile|lyca*|insurance|forsakring*|if skadefor*|folksam|trygg hansa|lansforsakringar|council tax|tv licence|radiotjanst'
    },
    {
      id: 'housing', name: 'Rent', type: 'outside', match: [/\brent\b|housing|hyra|mortgage|bolan|home loan|accommodation|boende/],
      words: 'rent|hyra|mortgage|landlord|housing|bostad*|hsb|riksbyggen|boplats*|letting'
    },
    {
      id: 'home', name: 'Home', type: 'everyday', match: [/^home|household|^hem$|hushall|furnish|^house$/],
      words: 'ikea*|jysk|clas ohlson|biltema|bauhaus|hornbach|byggmax|home depot|lowe*|kjell*|elgiganten|mediamarkt|media markt|netonnet|net on net|furniture|hardware|rusta|hemtex|granit|lagerhaus|ahlens'
    },
    {
      id: 'shopping', name: 'Shopping', type: 'everyday', match: [/shop|cloth|fashion|klader|personal|beauty|apparel/],
      words: 'amazon*|zalando|h&m|hm|zara|uniqlo|asos|shein|temu|ebay|etsy|boozt|dressmann|stadium|xxl|decathlon|lindex|kappahl|weekday|primark|nike|adidas|sephora|kicks|lyko|rituals|perfume*|parfym*'
    },
    {
      id: 'fun', name: 'Fun & hobbies', type: 'everyday', match: [/\bfun\b|hobb|leisure|entertain|culture|\bgames?\b|noje|fritid/],
      words: 'cinema|filmstaden|movie*|theatre|theater|concert*|ticketmaster|tickster|steam*|playstation|xbox|nintendo|game*|books|bookshop|bookstore|bokhandel|bokus|adlibris|akademibokhandeln|museum*|paintball|escape room|art|painting|lottery|lotto|svenska spel|postkod*|tradera'
    },
    {
      id: 'invest', name: 'Savings & investments', type: 'outside', match: [/invest|saving|^spar|pension|\bstocks?\b|\bfunds?\b|aktie|\bfond|crypto|\bisk\b/],
      words: 'avanza|nordnet|invest*|fund*|fond*|stocks|broker*|savings|sparkonto|isk|pension*|vanguard|fidelity|schwab|robinhood|etoro|trading|degiro|coinbase|binance|kraken|skilling|upstox|zerodha|groww'
    }
  ];

  // Categories for a brand-new sheet.
  const STARTER_CATEGORIES = [
    ['Groceries', 'everyday'], ['Eating out', 'everyday'], ['Transport', 'everyday'],
    ['Shopping', 'everyday'], ['Home', 'everyday'], ['Health & fitness', 'everyday'],
    ['Fun & hobbies', 'everyday'], ['Other', 'everyday'],
    ['Subscriptions', 'fixed'], ['Bills & utilities', 'fixed'],
    ['Rent', 'outside'], ['Savings & investments', 'outside']
  ].map(([name, type]) => ({ name, type, keywords: [] }));

  // Payments that pay off an earlier purchase in parts. Fuzzy-matched, so "Karna" or
  // "Rivertly" still count. "k*" is how some banks show Klarna merchants ("K*Zalando").
  const INSTALMENT_WORDS = ['klarna', 'k*', 'afterpay', 'affirm', 'clearpay', 'riverty', 'avarda', 'zip pay', 'zippay', 'sezzle', 'scalapay', 'paypal pay in', 'pay in 3', 'pay in 4', 'qliro', 'walley', 'resurs', 'svea'];
  // Money moved between your own accounts, or a card bill being paid.
  const TRANSFER_WORDS = ['transfer', 'overforing', 'own account', 'egen konto', 'credit card', 'credit card payment', 'card payment', 'credit refund', 'credit card refund', 'card bill', 'kreditkort', 'top up', 'topup', 'revolut', 'wise', 'payoneer'];

  // ---------------------------------------------------------------- currencies
  const CURRENCIES = ['SEK', 'EUR', 'USD', 'GBP', 'NOK', 'DKK', 'ISK', 'CHF', 'PLN', 'CZK', 'HUF', 'INR', 'CAD', 'AUD', 'NZD', 'JPY', 'CNY', 'SGD', 'AED', 'BRL', 'MXN', 'ZAR', 'TRY', 'KRW'];
  const CURRENCY_LOCALE = { SEK: 'sv-SE', NOK: 'nb-NO', DKK: 'da-DK', ISK: 'is-IS', CHF: 'de-CH', PLN: 'pl-PL', CZK: 'cs-CZ', HUF: 'hu-HU', INR: 'en-IN', USD: 'en-US', GBP: 'en-GB', CAD: 'en-CA', AUD: 'en-AU', NZD: 'en-NZ', JPY: 'ja-JP', CNY: 'zh-CN', SGD: 'en-SG', AED: 'en-AE', BRL: 'pt-BR', MXN: 'es-MX', ZAR: 'en-ZA', TRY: 'tr-TR', KRW: 'ko-KR' };
  const REGION_CURRENCY = {
    SE: 'SEK', NO: 'NOK', DK: 'DKK', IS: 'ISK', CH: 'CHF', LI: 'CHF', PL: 'PLN', CZ: 'CZK', HU: 'HUF', IN: 'INR', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', JP: 'JPY', CN: 'CNY', SG: 'SGD', AE: 'AED', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', TR: 'TRY', KR: 'KRW',
    DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', FI: 'EUR', IE: 'EUR', PT: 'EUR', GR: 'EUR', EE: 'EUR', LV: 'EUR', LT: 'EUR', SK: 'EUR', SI: 'EUR', LU: 'EUR', MT: 'EUR', CY: 'EUR', HR: 'EUR'
  };
  const TZ_REGION = {
    'Europe/Stockholm': 'SE', 'Europe/Oslo': 'NO', 'Europe/Copenhagen': 'DK', 'Atlantic/Reykjavik': 'IS', 'Europe/Zurich': 'CH', 'Europe/Warsaw': 'PL', 'Europe/Prague': 'CZ', 'Europe/Budapest': 'HU',
    'Asia/Kolkata': 'IN', 'Asia/Calcutta': 'IN', 'Europe/London': 'GB', 'Asia/Tokyo': 'JP', 'Asia/Shanghai': 'CN', 'Asia/Singapore': 'SG', 'Asia/Dubai': 'AE', 'America/Sao_Paulo': 'BR', 'America/Mexico_City': 'MX',
    'Africa/Johannesburg': 'ZA', 'Europe/Istanbul': 'TR', 'Asia/Seoul': 'KR', 'Pacific/Auckland': 'NZ',
    'America/Toronto': 'CA', 'America/Vancouver': 'CA', 'America/Edmonton': 'CA', 'America/Winnipeg': 'CA', 'America/Halifax': 'CA',
    'Europe/Berlin': 'DE', 'Europe/Paris': 'FR', 'Europe/Madrid': 'ES', 'Europe/Rome': 'IT', 'Europe/Amsterdam': 'NL', 'Europe/Brussels': 'BE', 'Europe/Vienna': 'AT', 'Europe/Helsinki': 'FI', 'Europe/Dublin': 'IE', 'Europe/Lisbon': 'PT', 'Europe/Athens': 'GR', 'Europe/Tallinn': 'EE', 'Europe/Riga': 'LV', 'Europe/Vilnius': 'LT', 'Europe/Bratislava': 'SK', 'Europe/Ljubljana': 'SI', 'Europe/Luxembourg': 'LU', 'Europe/Malta': 'MT', 'Asia/Nicosia': 'CY', 'Europe/Zagreb': 'HR'
  };

  function regionOf(timeZone, locale) {
    let region = TZ_REGION[timeZone];
    if (!region && /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit)|Pacific\/Honolulu)/.test(timeZone || '')) region = 'US';
    if (!region && /^Australia\//.test(timeZone || '')) region = 'AU';
    if (!region && locale) region = String(locale).split(/[-_]/)[1];
    return (region || '').toUpperCase();
  }
  function browserRegion() {
    try { return regionOf(Intl.DateTimeFormat().resolvedOptions().timeZone, typeof navigator !== 'undefined' ? navigator.language : ''); } catch (e) { return ''; }
  }
  // Currency written in the sheet itself: "120 kr", "€12", "SEK", "$4".
  function currencyFromText(text, region) {
    const t = String(text || '');
    if (/€|\bEUR\b/.test(t)) return 'EUR';
    if (/£|\bGBP\b/.test(t)) return 'GBP';
    if (/₹|\bINR\b/.test(t)) return 'INR';
    const code = t.match(/\b(SEK|NOK|DKK|ISK|USD|CAD|AUD|NZD|CHF|PLN|CZK|HUF|JPY|CNY|SGD|AED|BRL|MXN|ZAR|TRY|KRW)\b/);
    if (code) return code[1];
    if (/\d\s?kr\b|\bkr\s?-?\d/i.test(t)) return { NO: 'NOK', DK: 'DKK', IS: 'ISK' }[region] || 'SEK';
    if (/\$\s?\d|\d\s?\$/.test(t)) return { CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', MX: 'MXN' }[region] || 'USD';
    return null;
  }
  // Best guess at a currency: what the sheet itself shows, then where you are now,
  // then the sheet's own time zone and locale (often left at a default).
  function guessCurrency(timeZone, locale, text) {
    const here = browserRegion();
    const sheet = regionOf(timeZone, locale);
    return currencyFromText(text, here || sheet) || REGION_CURRENCY[here] || REGION_CURRENCY[sheet] || 'EUR';
  }

  // Weeks start on Sunday in a handful of countries; elsewhere on Monday.
  function guessWeekStart(timeZone, locale) {
    let region = TZ_REGION[timeZone];
    if (!region && /^(America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit)|Pacific\/Honolulu)/.test(timeZone || '')) region = 'US';
    if (!region && locale) region = String(locale).split(/[-_]/)[1];
    return ['US', 'CA', 'BR', 'JP', 'IL', 'PH', 'MX'].includes((region || '').toUpperCase()) ? 0 : 1;
  }

  function moneyFormatter(currency, fractions) {
    const loc = CURRENCY_LOCALE[currency] || (typeof navigator !== 'undefined' ? navigator.language : 'en');
    let f;
    try { f = new Intl.NumberFormat(loc, { style: 'currency', currency, currencyDisplay: 'narrowSymbol', maximumFractionDigits: fractions || 0, minimumFractionDigits: fractions || 0 }); }
    catch (e) { f = new Intl.NumberFormat(loc, { maximumFractionDigits: fractions || 0 }); }
    return v => f.format(fractions ? v : Math.round(v));
  }

  // ---------------------------------------------------------------- text matching
  function fold(s) {
    return String(s == null ? '' : s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/ß/g, 'ss').replace(/[øœ]/g, 'o').replace(/æ/g, 'ae').replace(/[−–—]/g, '-');
  }
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  function splitWords(list) {
    if (Array.isArray(list)) return list.map(w => String(w).trim()).filter(Boolean);
    return String(list || '').split(/[|,\n]/).map(w => w.trim()).filter(Boolean);
  }

  // Compiles keywords into one matcher over normalised text. Returns the longest match.
  function keywordMatcher(words) {
    const list = splitWords(words).map(w => fold(w).replace(/[^a-z0-9.&*' ]/g, ' ').replace(/\s+/g, ' ').trim()).filter(Boolean);
    const res = list.map(w => {
      const prefix = w.endsWith('*');
      const body = esc(prefix ? w.slice(0, -1) : w).replace(/\\\*/g, '\\*');
      return { w, len: w.length, re: new RegExp('(?:^| )' + body + (prefix ? '' : '(?= |$)')) };
    });
    return text => { let best = null; for (const r of res) if (r.re.test(text) && (!best || r.len > best.len)) best = r; return best ? best.w : null; };
  }

  // Damerau–Levenshtein distance ≤ 1 check, for catching typos such as "Karna" or "Revlout".
  function withinOne(a, b) {
    if (a === b) return true;
    const la = a.length, lb = b.length;
    if (Math.abs(la - lb) > 1) return false;
    let i = 0; while (i < la && i < lb && a[i] === b[i]) i++;
    if (la === lb) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
    return la > lb ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
  }

  // Matcher on raw folded text (keeps "*" so "K*Zalando" matches "k*"), with typo tolerance
  // for single words of five letters or more.
  function ruleMatcher(words) {
    const list = splitWords(words).map(w => fold(w).trim()).filter(Boolean);
    return raw => {
      const f = fold(raw);
      const starred = f.replace(/[^a-z0-9*&' ]/g, ' ').replace(/\s+/g, ' ').trim();
      const text = ' ' + f.replace(/[^a-z0-9&' ]/g, ' ').replace(/\s+/g, ' ').trim() + ' ';
      const tokens = text.trim().split(' ');
      for (const w of list) {
        if (w.endsWith('*') && w.length <= 3) { if (new RegExp('(^| )' + esc(w)).test(starred)) return w; continue; }
        if (text.includes(' ' + w + ' ') || (w.includes(' ') && text.includes(w))) return w;
        if (!w.includes(' ') && w.length >= 5 && tokens.some(t => t.length >= 4 && withinOne(t, w))) return w;
      }
      return null;
    };
  }

  // ---------------------------------------------------------------- categories ↔ concepts
  // For each concept, the user category it feeds (or null).
  function conceptMap(categories) {
    const names = categories.map(c => ({ c, f: fold(c.name) }));
    const out = {};
    for (const k of CONCEPTS) {
      out[k.id] = null;
      for (const re of k.match) { const hit = names.find(n => re.test(n.f)); if (hit) { out[k.id] = hit.c.name; break; } }
    }
    return out;
  }

  // Seed keyword lists per category name: concept hints + the user's own keywords.
  // Hints for kinds of spending you have no category for go to `fallback` (your Other).
  function seedKeywords(categories, fallback) {
    const map = conceptMap(categories);
    const seeds = {};
    for (const c of categories) seeds[c.name] = splitWords(c.keywords || []);
    for (const k of CONCEPTS) {
      const target = map[k.id] || (k.type === 'everyday' || k.type === 'fixed' ? fallback : null);
      if (target && seeds[target]) seeds[target] = seeds[target].concat(splitWords(k.words));
    }
    return seeds;
  }

  function guessType(name) {
    const f = fold(name);
    if (/trip|travel to|vacation|holiday|semester|resa till/.test(f)) return 'oneoff';
    for (const k of CONCEPTS) if (k.match[0].test(f)) return k.type;
    return 'everyday';
  }

  // ---------------------------------------------------------------- header detection
  const HEADERS = [
    ['date', /^(date|datum|day|dag|fecha|data|jour|tag|when|nar|transaction date|booking date|bokforingsdag|transaktionsdag)\b|date|datum/],
    ['amount', /amount|belopp|summa|^sum$|price|pris|cost|kostnad|^value$|betrag|montant|importe|spent|^total$/],
    ['category', /categ|catog|kategori|^type$|^typ$|^group$|^grupp$|^tag$/],
    ['account', /bank|account|konto|card|^kort$|paid with|payment method|^method$|^source$|wallet/],
    ['desc', /desc|beskrivning|^text$|merchant|payee|mottagare|item|details?|^name$|namn|note|memo|^what$|^vad$|transaction|purpose|specifi|rubrik|reference|referens/]
  ];

  // Finds the header row in the first rows of a tab and maps columns to fields.
  function detectColumns(rows) {
    let best = null;
    for (let r = 0; r < Math.min(rows.length, 15); r++) {
      const cells = rows[r] || [];
      const cols = {};
      const used = new Set();
      for (const [field, re] of HEADERS) {
        for (let c = 0; c < cells.length; c++) {
          if (used.has(c)) continue;
          const v = fold(cells[c]).trim();
          if (v && v.length < 40 && re.test(v)) { cols[field] = c; used.add(c); break; }
        }
      }
      const score = Object.keys(cols).length + (cols.date !== undefined ? 1 : 0) + (cols.amount !== undefined ? 1 : 0);
      if (cols.date !== undefined && cols.amount !== undefined && (!best || score > best.score)) best = { headerRow: r, cols, score };
    }
    return best;
  }

  // Looks for a label like "AIM expense below" / "Monthly budget" with a number next to it.
  function findAim(rows) {
    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      const cells = rows[r] || [];
      for (let c = 0; c < cells.length; c++) {
        const f = fold(cells[c]);
        if (!f || f.length > 40 || !/(aim|budget|goal|target|limit|mal)\b/.test(f) || /saving|spar|invest/.test(f)) continue;
        const cand = [rows[r + 1] && rows[r + 1][c], cells[c + 1]];
        for (const v of cand) { const n = typeof v === 'number' ? v : Number(String(v || '').replace(/[^\d.]/g, '')); if (n > 0 && n < 1e8 && /^\s*[\d\s.,]+\s*$/.test(String(v))) return n; }
      }
    }
    return 0;
  }

  const api = {
    TYPES, CONCEPTS, STARTER_CATEGORIES, INSTALMENT_WORDS, TRANSFER_WORDS, CURRENCIES,
    guessCurrency, currencyFromText, guessWeekStart, moneyFormatter, fold, splitWords, keywordMatcher, ruleMatcher, withinOne,
    conceptMap, seedKeywords, guessType, detectColumns, findAim
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Defaults = api;
})(typeof window !== 'undefined' ? window : this);
