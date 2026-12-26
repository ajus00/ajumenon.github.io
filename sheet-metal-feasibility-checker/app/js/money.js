// Prices are worked out in US dollars. People see them in the currency of their shop, at the exchange rate they give.
export const CURRENCY = { USD: '$', EUR: '€', GBP: '£', CHF: 'CHF ', SEK: 'SEK ', PLN: 'PLN ', INR: '₹', JPY: '¥', CNY: 'CN¥', CAD: 'CA$', AUD: 'A$', MXN: 'MX$', BRL: 'R$', KRW: '₩' };
const now = { code: 'USD', rate: 1 };
export function setMoney(code = 'USD', rate = 1) { now.code = CURRENCY[code] ? code : 'USD'; now.rate = now.code === 'USD' ? 1 : +rate > 0 ? +rate : 1; }
export const money = () => ({ ...now, sign: CURRENCY[now.code] });
export const toShop = x => x * now.rate, fromShop = x => x / now.rate;
const group = (x, d = 0) => x.toLocaleString('en', { minimumFractionDigits: d, maximumFractionDigits: d });
// one amount: cents below a hundred, a third decimal below ten cents, whole numbers above. A little is never printed as nothing
const digits = a => (a >= 100 || a === 0 ? 0 : a >= 0.0995 ? 2 : 3);
export const cash = x => { const v = toShop(x), a = Math.abs(v); return a > 0 && a < 0.0005 ? `under ${CURRENCY[now.code]}0.001` : (v < 0 ? '−' : '') + CURRENCY[now.code] + group(a, digits(a)); };
// money as an estimate deserves it: two figures that count
const step = a => (a >= 1e5 ? 5000 : a >= 2e4 ? 1000 : a >= 2000 ? 500 : a >= 200 ? 50 : 10);
export const roughly = x => { const v = toShop(x), s = step(Math.abs(v)), r = Math.round(v / s) * s; return v && !r ? `under ${CURRENCY[now.code]}${s}` : (r < 0 ? '−' : '') + CURRENCY[now.code] + group(Math.abs(r)); };
// from … to, with the sign once
export const between = (a, b, rough = false) => { const f = rough ? roughly : cash, x = f(a), y = f(b), s = CURRENCY[now.code]; return x === y ? x : x + ' to ' + (y.startsWith(s) ? y.slice(s.length) : y); };
