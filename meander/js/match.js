// Which destinations suit a month, a taste and a budget, and why.
import { MONTHS } from './dates.js?v=9d40cc79';
import { LIKES } from './plan.js?v=9d40cc79';
import { convert, money, roughly } from './ui.js?v=9d40cc79';

export const VIBES = { culture: 'Culture', food: 'Food', nature: 'Nature', beach: 'Beach', night: 'Nightlife', art: 'Art', photo: 'Views', adventure: 'Adventure', relax: 'Slow and relaxing', shop: 'Shopping', family: 'With children', offbeat: 'Offbeat' };
const STEPS = [110, 190]; // US dollars a day for one person

/** Wider areas inside a continent, by country. */
const WIDER = { 'Nordic countries': ['Denmark', 'Finland', 'Iceland', 'Norway', 'Sweden'], Scandinavia: ['Denmark', 'Norway', 'Sweden'] };
/** Everything a guide can be found under: its continent and the wider areas its country belongs to. */
export const areasOf = (d) => [d.region, ...Object.keys(WIDER).filter((a) => WIDER[a].includes(d.country))].filter(Boolean);
/** The choices for "where", as far as there are guides for them. */
export const AREAS = ['Nordic countries', 'Europe', 'Asia', 'Africa', 'Americas', 'Oceania'];

/** The budget choices, in words and in the reader's own money. */
export function dayBudgets(cur, rates) {
  if (!rates) return [['any', 'Any budget']];
  const [a, b] = STEPS.map((v) => money(roughly(convert(v, 'USD', cur, rates)), cur));
  return [['any', 'Any budget'], ['low', `Under ${a} a day`], ['mid', `${a} to ${b} a day`], ['high', `Over ${b} a day`]];
}

/** What a comfortable day costs per person, in dollars. */
export const usdDay = (d, rates, level = 1) => convert(d.day[level], d.cur, 'USD', rates) || 0;

export function inBudget(d, budget, rates) {
  if (budget === 'any') return true;
  const x = usdDay(d, rates);
  return budget === 'low' ? x < STEPS[0] : budget === 'high' ? x > STEPS[1] : x >= STEPS[0] && x <= STEPS[1];
}

/** "Apr to Jun" from the twelve monthly scores. */
export function bestMonths(best) {
  const top = Math.max(...best);
  const on = best.map((b) => b === top);
  if (on.every(Boolean)) return 'All year';
  const runs = [];
  for (let i = 0; i < 12; i++) {
    if (!on[i] || on[(i + 11) % 12]) continue;
    let n = 1;
    while (on[(i + n) % 12]) n++;
    runs.push([i, (i + n - 1) % 12]);
  }
  const s = (m) => MONTHS[m].slice(0, 3);
  return runs.map(([a, b]) => (a === b ? s(a) : `${s(a)} to ${s(b)}`)).join(', ');
}

/** Score out of about 100, with up to three plain reasons. */
export function match(d, { month, likes, budget }, rates, cur) {
  const reasons = [];
  let score = 0;
  const m = d.best[month];
  score += [-38, -14, 14, 30][m];
  if (m === 3) reasons.push(`At its best in ${MONTHS[month]}`);
  else if (m === 2) reasons.push(`A good time to go in ${MONTHS[month]}`);
  const strong = likes.filter((l) => (d.vibe[l] || 0) >= 3);
  likes.forEach((l) => { score += [-12, 2, 13, 21][d.vibe[l] || 0] / Math.sqrt(Math.max(1, likes.length)); });
  if (strong.length) reasons.push(`Strong on ${strong.slice(0, 3).map((l) => (VIBES[l] || LIKES[l]).toLowerCase()).join(', ').replace(/, ([^,]*)$/, ' and $1')}`);
  const usd = usdDay(d, rates);
  if (inBudget(d, budget, rates)) score += 16;
  else score -= 20;
  reasons.push(`About ${money(roughly(convert(d.day[1], d.cur, cur, rates)), cur)} a day per person`);
  return { d, score, reasons, usd };
}
