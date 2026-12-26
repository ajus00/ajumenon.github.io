// The article of a number the way it is read aloud: an 8, an 11.5, an 18, an 80, but a 1, a 110 and a 180.
export const an = n => (/^(8|1[18](?!\d))/.test(String(n)) ? 'an' : 'a');
// A number in a text: at most d decimals, half rounded up, no zeros at the end. 1.825 is 1.83, also when the computer holds it as 1.82499999999.
export const figure = (x, d = 1) => { const k = 10 ** d, v = Math.sign(x) * Math.round(Math.abs(x) * k + 1e-6) / k, s = (v === 0 ? 0 : v).toFixed(d); return s.includes('.') ? s.replace(/\.?0+$/, '') : s; };
// A number and its unit stay on one line. The files for other programs keep the plain space.
const UNIT = /(\d) (?=(?:mm²|cm²|m²|mm|cm|m|kN|N\/mm|N|MPa|kg|g|t|%|HRC)(?![\p{L}\d]))/gu;
// a tolerance stays with its size: 25 ±0.1 mm, Ø6.5 +0.1 / 0 mm
const BAND = /(\d) (?=±\d)|(\d) (?=[+-][\d.]+ \/ )|([+-][\d.]+) \/ (?=[+-]?\d)/g;
export const tie = s => s.replace(UNIT, '$1\u00a0').replace(BAND, (m, a, b, c) => (c ? `${c}\u00a0/\u00a0` : `${a || b}\u00a0`));
export const tieHtml = html => html.replace(/>[^<]+/g, tie);
export function tieAll(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: x => (/\d [\p{L}%±+/-]/u.test(x.data) && !x.parentElement.closest('textarea') ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) });
  while (walk.nextNode()) { const x = walk.currentNode, t = tie(x.data); if (t !== x.data) x.data = t; }
}
