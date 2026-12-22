// The reasoning in words. The page, the report, the JSON file and the command line all take their text from here,
// so an answer is explained the same way everywhere. No page elements in this file.
import { TSRC, fmtN as f } from './tooling.js';
import { typeName } from './layout.js';

export const NB = '\u00a0';
export const low = s => s.charAt(0).toLowerCase() + s.slice(1), cap = s => (/^[a-z](?! ?=)/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s), dot = s => (/[.!?]$/.test(s) ? s : s + '.');
// "an" before 8, 11, 18, 80 … when read aloud
export const an = n => (/^(8|11$|18$)/.test(String(n)) ? 'an' : 'a');
export const usd = x => '$' + (Math.abs(x) < 1 ? x.toFixed(3) : Math.abs(x) < 100 ? x.toFixed(2) : Math.round(x).toLocaleString('en'));
export const pct = x => f(x * 100, 0) + NB + '%';
// numbers as precise as they are useful
export const nice = x => { const a = Math.abs(x); return a >= 1000 ? Math.round(x).toLocaleString('en') : f(x, a >= 100 ? 0 : a >= 10 ? 1 : a >= 0.1 ? 2 : 3); };
export const val = r => `${typeof r.v === 'number' ? f(r.v, 2) : r.v}${r.unit ? NB + r.unit : ''}`;
export const checkVal = c => (c.unit === '× safe' ? `Safety ${nice(c.v)}` : `${nice(c.v)}${NB}${c.unit}`);
export const mass = kg => (kg >= 0.1 ? f(kg, kg >= 10 ? 1 : 2) + NB + 'kg' : f(kg * 1000, 1) + NB + 'g');
export const sourcesOf = ids => [...new Set(ids || [])].map(k => TSRC[k]).filter(Boolean);
export const STATE = { good: 'Passes', warn: 'Look at this', bad: 'Fails' };

// parts in the order a toolmaker reads them; the moving half of a bought spring is not a part of its own
// "station 2", or "stations 2 to 4" for a part that is used in several
export const stationOf = c => { const L = c.sts || []; if (!L.length) return ''; const n = L.map(k => k + 1), run = n.every((k, i) => !i || k === n[i - 1] + 1); return n.length === 1 ? `station ${n[0]}` : run && n.length > 2 ? `stations ${n[0]} to ${n[n.length - 1]}` : `stations ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
const ORDER = ['plate', 'cut', 'bend', 'draw', 'pilot', 'guide', 'lifter', 'spring', 'screw'];
export const partsOf = S => S.comps.filter(c => c.grp !== 'strip' && !c.part).map((c, i) => ({ c, i, k: ORDER.indexOf(c.role) < 0 ? 9 : ORDER.indexOf(c.role) })).sort((a, b) => (a.k && a.k < 4 && b.k && b.k < 4 ? a.c.st - b.c.st : 0) || a.k - b.k || (a.c.st ?? 0) - (b.c.st ?? 0) || a.i - b.i).map(q => q.c);

// ways of carrying the part that cannot be built at any angle
export const dropped = P => Object.values(P.best).filter(c => c && !P.list.includes(c)).map(c => ({ name: typeName(c), why: low(c.why || '') }));
// how the strip was found: [[step, what happened], …]
export function searchSteps(P) {
  const all = Object.values(P.scan).flat(), okN = all.filter(c => c.ok || (c.detail && c.nSt)).length, D = P.win.detail, why = new Map(), kinds = Object.keys(P.scan).length;
  for (const q of all) if (q.why && !P.list.includes(q)) { const k = q.why.replace(/\d+(\.\d+)?/g, '#'); why.set(k, { n: (why.get(k)?.n || 0) + 1, t: q.why }); }
  const top = [...why.values()].sort((a, b) => b.n - a.n).slice(0, 3);
  return [
    [`${P.tried} layouts priced`, `${kinds} ways of carrying the part${P.kind === 'cup' ? '. A round blank is the same at every angle' : ', each at every 2° of part angle'}. The pitch is the smallest that keeps the gap the punch needs between two neighbours.`],
    [`${okN} follow the rules`, top.length ? `The others were dropped: ${top.map(q => `${q.n} because ${low(q.t)}`).join('; ')}.` : 'No layout broke a rule.'],
    [`${P.list.length} designed in full`, `The cheapest angle of every way is laid out station by station. A cut moves on when it would leave less than ${f(D.wall)} mm of steel beside another opening.`],
    ['One chosen', 'The lowest price wins. A layout that is harder to run gets a share added first.'],
  ];
}
// what this die leaves to others, and what to watch while running it
export function leftOver(P) {
  const w = P.win, D = w.detail, by = new Map(); for (const s of D.second) by.set(s.why, [...(by.get(s.why) || []), s.name.replace(/^Hole /, '')]);
  return [...[...by].map(([why, n]) => `Hole${n.length > 1 ? 's' : ''} ${n.length > 1 ? n.slice(0, -1).join(', ') + ' and ' + n[n.length - 1] : n[0]}: ${why}`), ...(w.brake ? [`${P.part.bends.length} bend${P.part.bends.length > 1 ? 's are' : ' is'} made on a press brake after this die`] : []), ...(w.press2 ? ['The cup is drawn from this blank in separate dies'] : []), ...w.cautions.map(q => q.text), ...(P.over ? [P.over] : [])].map(s => dot(cap(s)));
}
export function loadLine(P) {
  const F = P.win.detail.F; return `Together ${f(F.total, 0)} kN: ${f(F.cut, 0)} kN cutting, ${F.form ? f(F.form, 0) + ' kN forming, ' : ''}${F.hold ? f(F.hold, 0) + ' kN holding the blank, ' : ''}${f(F.strip, 0)} kN stripping. ${cap(an(P.press))} ${P.press} t press is loaded to ${f(F.total / 9.81 / P.press * 100, 0)} %.`;
}
export const costNote = (P, set) => `Per part at ${set.volume.toLocaleString('en')} a year over ${set.years} years. Metal is pitch × width × thickness, less the scrap value. The die costs about ${usd(Math.round(P.win.cost.tool / 100) * 100)}: a base price plus an amount per station that grows with pitch × width.`;
export const COST_HEAD = ['Layout', 'Metal', 'Press time', 'Set-up', 'Die', 'After the die', 'Total', 'Ranked at'];
export const costRows = P => P.list.map(q => [typeName(q) + (q === P.win ? ' (shown)' : ''), usd(q.cost.mat), usd(q.cost.press), usd(q.cost.setup), usd(q.cost.die), q.cost.after ? usd(q.cost.after) : '–', usd(q.cost.total), usd(q.score)]);
// why a layout is ranked dearer than it is
export const added = q => (q.cautions.length ? `${f(q.cautions.reduce((s, x) => s + x.add, 0) * 100, 0)} % added: ${q.cautions.map(x => x.text).join('; ')}` : '');
export const stripLine = P => `${typeName(P.win)}${P.kind === 'cup' ? '' : ` at ${P.win.deg}°`}`;
// is the die in good shape? one sentence
export function checkLine(S) { const bad = S.checks.filter(c => c.st !== 'good'); return bad.length ? `${bad.length} of ${S.checks.length} checks need${bad.length === 1 ? 's' : ''} a look.` : `All ${S.checks.length} checks pass.`; }
