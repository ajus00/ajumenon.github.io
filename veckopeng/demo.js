/*
 * Synthetic demo data in the same shape the Apps Script API returns.
 * Invented merchants and amounts only – no real data ships with the public page.
 */
(function (root) {
  'use strict';
  function rng(seed) { return function () { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; }

  function build(todayIso) {
    const E = root.Engine;
    const r = rng(20261204);
    const pick = a => a[Math.floor(r() * a.length)];
    const rows = [];
    const start = E.addDays(E.weekStart(todayIso), -7 * 40);
    let row = 2;
    const push = (date, desc, cat, amount, bank) => rows.push({ row: row++, sheet: 'Demo 2026', a: date, b: bank || 'Main card', c: desc, d: cat, e: Math.round(amount * 100) / 100 });
    const label = () => r() < 0.55; // roughly half the rows have a category, like a real sheet

    for (let d = start; d <= todayIso; d = E.addDays(d, 1)) {
      const day = Number(d.slice(8, 10));
      const wd = (E.fromIso(d).getUTCDay() + 6) % 7;
      const season = 1 + 0.15 * Math.sin(Number(d.slice(5, 7)) / 12 * 2 * Math.PI);
      let any = false;
      if (day === 1) { push(d, 'Rent', 'Rent & others', -6200); push(d, 'Index fund', 'Investment', -1500); push(d, 'Phone plan', label() ? 'Subscriptions' : '', -199); any = true; }
      if (day === 3) { push(d, 'Music streaming', '', -129); any = true; }
      if (day === 14) { push(d, 'Cloud storage', '', -39); push(d, 'Klarna headphones', '', -349); any = true; }
      if (day === 26) { push(d, 'Electricity', 'Rent & others', -300 - r() * 250); push(d, 'Salary', '', 31000); any = true; }
      if (r() < (wd >= 5 ? 0.55 : 0.32)) { push(d, pick(['Lidl', 'ICA Nära', 'Hemköp', 'Coop']), label() ? 'Groceries' : '', -(120 + r() * 380) * season); any = true; }
      if (wd < 5 && r() < 0.45) { push(d, pick(['Lunch canteen', 'Falafel corner', 'Noodle bar', 'Café lunch']), label() ? 'Lunch Out' : '', -(95 + r() * 45)); any = true; }
      if (wd >= 4 && r() < 0.3) { push(d, pick(['Pub drinks', 'Pizza night', 'Burger dinner', 'Food delivery']), label() ? 'Night Out' : '', -(120 + r() * 320)); any = true; }
      if (r() < 0.08) { push(d, 'Bus ticket', label() ? 'Transportation' : '', -40); any = true; }
      if (day === 2) { push(d, 'Monthly bus card', 'Transportation', -305); any = true; }
      if (r() < 0.12) { push(d, pick(['Climbing gym', 'Sauna', 'Protein shake']), '', -(45 + r() * 120)); any = true; }
      if (r() < 0.06) { push(d, pick(['Bookshop', 'Second-hand market', 'Cinema']), '', -(80 + r() * 200)); any = true; }
      if (r() < 0.05) { push(d, pick(['IKEA', 'Hardware store']), '', -(90 + r() * 400)); any = true; }
      if (r() < 0.006) { push(d, 'New winter jacket', '', -2900); any = true; }
      if (!any) push(d, '', '', '');
    }
    // A short trip, tagged with its own category like a real sheet would.
    const trip = E.addDays(start, 7 * 22 + 3);
    push(trip, 'Hotel', 'Oslo trip', -2400); push(trip, 'Train tickets', 'Oslo trip', -690); push(E.addDays(trip, 1), 'Dinner', 'Oslo trip', -480);
    rows.sort((a, b) => (a.a < b.a ? -1 : a.a > b.a ? 1 : a.row - b.row));
    rows.forEach((x, i) => { x.row = i + 2; });
    return rows;
  }

  root.Demo = { build: build };
})(typeof window !== 'undefined' ? window : this);
