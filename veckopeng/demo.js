/*
 * Invented demo data in euros, in the same shape the sheet layer returns.
 * No real person's data ships with the public page.
 */
(function (root) {
  'use strict';
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  function build(todayIso) {
    const E = root.Engine, D = root.Defaults;
    const r = rng(20261204);
    const pick = a => a[Math.floor(r() * a.length)];
    const rows = [];
    const start = E.addDays(E.weekStart(todayIso, 1), -7 * 40);
    // Spending is stored as positive numbers in this demo sheet, money in as negative.
    const push = (date, desc, category, amount, account) => rows.push({ tab: 'Expenses', row: 0, date, account: account || 'Debit card', desc, category, amount: Math.round(amount * 100) / 100 });
    const label = () => r() < 0.6;
    for (let d = start; d <= todayIso; d = E.addDays(d, 1)) {
      const day = Number(d.slice(8, 10));
      const wd = (E.fromIso(d).getUTCDay() + 6) % 7;
      const season = 1 + 0.12 * Math.sin(Number(d.slice(5, 7)) / 12 * 2 * Math.PI);
      if (day === 1) { push(d, 'Rent', 'Rent', 780, 'Bank transfer'); push(d, 'Index fund', 'Savings & investments', 150, 'Bank transfer'); push(d, 'Phone plan', label() ? 'Bills & utilities' : '', 19); }
      if (day === 3) push(d, 'Music streaming', '', 10.99);
      if (day === 14) { push(d, 'Cloud storage', '', 2.99); push(d, 'Klarna headphones', '', 34.9); }
      if (day === 25) { push(d, 'Electricity', 'Bills & utilities', 30 + r() * 25); push(d, 'Salary', '', -2650, 'Bank transfer'); }
      if (day === 2) push(d, 'Monthly bus pass', 'Transport', 49);
      if (r() < (wd >= 5 ? 0.55 : 0.32)) push(d, pick(['Fresh market', 'Corner grocer', 'Supermarket', 'Organic shop']), label() ? 'Groceries' : '', (12 + r() * 38) * season);
      if (wd < 5 && r() < 0.45) push(d, pick(['Lunch canteen', 'Falafel corner', 'Noodle bar', 'Cafe lunch']), label() ? 'Eating out' : '', 9.5 + r() * 4.5);
      if (wd >= 4 && r() < 0.3) push(d, pick(['Pub drinks', 'Pizza night', 'Burger dinner', 'Food delivery']), label() ? 'Eating out' : '', 12 + r() * 32);
      if (r() < 0.07) push(d, 'Bus ticket', label() ? 'Transport' : '', 3.2);
      if (r() < 0.11) push(d, pick(['Climbing gym', 'Sauna', 'Pharmacy']), '', 5 + r() * 14);
      if (r() < 0.06) push(d, pick(['Bookshop', 'Cinema', 'Concert tickets']), label() ? 'Fun & hobbies' : '', 8 + r() * 25);
      if (r() < 0.05) push(d, pick(['Furniture store', 'Hardware store']), label() ? 'Home' : '', 9 + r() * 40);
      if (r() < 0.04) push(d, pick(['Online shop', 'Clothing store']), label() ? 'Shopping' : '', 15 + r() * 45);
      if (r() < 0.006) push(d, 'New winter jacket', 'Shopping', 290);
    }
    const trip = E.addDays(start, 7 * 22 + 3);
    push(trip, 'Hotel', 'Trip to Lisbon', 240); push(trip, 'Flights', 'Trip to Lisbon', 189); push(E.addDays(trip, 1), 'Dinner by the river', 'Trip to Lisbon', 48);
    rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    rows.forEach((x, i) => { x.row = i + 2; });

    const config = {
      v: 1, demo: true, currency: 'EUR', aim: 1150, weekStart: 1, expenseSign: 1, dateOrder: 'dmy',
      tabs: [{ title: 'Expenses', sheetId: 0, headerRow: 0, cols: { date: 0, account: 1, desc: 2, category: 3, amount: 4 } }],
      categories: D.STARTER_CATEGORIES.map(c => Object.assign({}, c)).concat([{ name: 'Trip to Lisbon', type: 'oneoff', keywords: [] }]),
      rules: { instalments: { on: true, words: D.INSTALMENT_WORDS.join(', ') }, transfers: { words: D.TRANSFER_WORDS.join(', ') } },
      overrides: { rows: {}, merchants: {} }
    };
    return { rows, config };
  }

  root.Demo = { build };
})(typeof window !== 'undefined' ? window : this);
