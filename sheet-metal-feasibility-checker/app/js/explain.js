// The reasoning in words. The page, the report, the JSON file and the command line all take their text from here,
// so an answer is explained the same way everywhere. No page elements in this file.
import { TSRC, fmtN as f } from './tooling.js';
import { typeName } from './layout.js';
import { cash, roughly } from './money.js';
import { PRICES, SCRAP, weeks } from './cost.js';
import { feedWindow } from './press.js';
import { most, lim } from './limits.js';
import { pinPlan } from './slugs.js';
import { startOf } from './start.js';

export const NB = '\u00a0';
export const low = s => s.charAt(0).toLowerCase() + s.slice(1), cap = s => (/^[a-z](?! ?=)/.test(s) ? s.charAt(0).toUpperCase() + s.slice(1) : s), dot = s => (/[.!?]$/.test(s) ? s : s + '.');
export { an } from './words.js';
export const usd = cash;
export const pct = x => f(x * 100, 0) + NB + '%';
// numbers as precise as they are useful
export const nice = x => { const a = Math.abs(x); return a >= 1000 ? Math.round(x).toLocaleString('en') : f(x, a >= 100 ? 0 : a >= 10 ? 1 : a >= 0.1 ? 2 : 3); };
const unit = u => (u ? (u[0] === '°' ? '' : NB) + u : '');
export const val = r => (typeof r.v === 'number' ? f(r.v, 2) : r.v) + unit(r.unit);
export const checkVal = c => (c.unit === '× safe' ? `Safety ${nice(c.v)}` : nice(c.v) + unit(c.unit));
export const mass = kg => (kg >= 0.1 ? f(kg, kg >= 10 ? 1 : 2) + NB + 'kg' : f(kg * 1000, kg < 0.00095 ? 2 : 1) + NB + 'g');
export const force = x => (x > 0 && x < 0.05 ? 'under 0.1' : f(x, x < 9.95 ? 1 : 0)) + NB + 'kN';
export const sourcesOf = ids => [...new Set(ids || [])].map(k => TSRC[k]).filter(Boolean);
export const STATE = { good: 'Passes', warn: 'Look at this', bad: 'Fails' };

// parts in the order a toolmaker reads them; the moving half of a bought spring is not a part of its own
// "station 2", or "stations 2 to 4" for a part that is used in several
export const stationOf = c => { const L = c.sts || []; if (!L.length) return ''; const n = L.map(k => k + 1), run = n.every((k, i) => !i || k === n[i - 1] + 1); return n.length === 1 ? `station ${n[0]}` : run && n.length > 2 ? `stations ${n[0]} to ${n[n.length - 1]}` : `stations ${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}`; };
const ORDER = ['plate', 'cut', 'bend', 'draw', 'pilot', 'guide', 'lifter', 'spring', 'screw'];
// A part that sits in both halves, or under several strippers, is one line; ids: the components it stands for.
const joined = L => { const M = new Map(); for (const c of L) { const k = [c.mat === 'bought' || c.role === 'screw' ? '' : c.base, c.name, c.size, c.mat].join('|'), q = M.get(k); if (!q) M.set(k, { ...c, ids: [c.id] }); else { q.qty += c.qty; q.ids.push(c.id); q.why = [...q.why, ...c.why.filter(w => !q.why.some(x => x.name === w.name))]; q.sts = q.sts || c.sts ? [...new Set([...(q.sts || []), ...(c.sts || [])])].sort((a, b) => a - b) : undefined; } } return [...M.values()]; };
export const partsOf = S => joined(S.comps.filter(c => c.grp !== 'strip' && !c.part)).map((c, i) => ({ c, i, k: ORDER.indexOf(c.role) < 0 ? 9 : ORDER.indexOf(c.role) })).sort((a, b) => (a.k && a.k < 4 && b.k && b.k < 4 ? a.c.st - b.c.st : 0) || a.k - b.k || (a.c.st ?? 0) - (b.c.st ?? 0) || a.i - b.i).map(q => q.c);

// ways of carrying the part that cannot be built at any angle
export const dropped = P => Object.values(P.best).filter(c => c && !P.list.includes(c)).map(c => ({ name: typeName(c), why: low(c.why || '') }));
// the strip checked as if somebody else had drawn it: in one sentence, and point by point
export const proofLine = P => `The strip was checked again, as if somebody else had drawn it: ${P.win.detail.cup ? 'the blank is free to shrink before the first draw, and every hole is made once' : 'the cuts go all the way round the part, none of them runs into it, and every part comes loose at the end'}.`;
export const proofOf = P => (P.win.detail.proof ? P.win.detail.proof.items : []);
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
  const F = P.win.detail.F, d = P.die && P.die.press, q = P.press && (P.press.best || P.press.force), p = d && d.name ? { name: d.name, t: d.rated } : q && q.press; return `Together ${force(F.total)}: ${force(F.cut)} cutting, ${F.form ? `${force(F.form)} forming, ` : ''}${F.hold ? `${force(F.hold)} holding the blank, ` : ''}${force(F.strip)} stripping. ${p ? `That is ${f(F.total / 9.81 / p.t * 100, 0)} % of the ${p.name} press; ${most('load')} % is the limit.` : 'No press in the list is strong enough.'}`;
}
export const yearsOf = set => +(set.rates && set.rates.years) || 5;
// the layouts are compared with estimated dies; the chosen one is priced again once its die is drawn
export const redrawn = P => (P.die && P.cost && Math.abs(P.cost.total - P.win.cost.total) >= 0.005 ? ` With its die drawn, the one shown comes to ${cash(P.cost.total)} a part.` : '');
export const costNote = (P, set) => `Per part at ${set.volume.toLocaleString('en')} a year over ${yearsOf(set)} years. Metal is pitch × width × thickness, less the scrap value. So that the layouts can be compared, every die is estimated here from its size, punches, bends and stations.${redrawn(P)}`;
export const COST_HEAD = ['Layout', 'Metal', 'Press time', 'Set-up', 'Die', 'After the die', 'Total', 'Ranked at'];
export const costRows = P => P.list.map(q => [typeName(q) + (q === P.win ? ' (shown)' : ''), usd(q.cost.mat), usd(q.cost.press), usd(q.cost.setup), usd(q.cost.die), q.cost.after ? usd(q.cost.after) : '–', usd(q.cost.total), usd(q.score)]);
// why a layout is ranked dearer than it is
export const added = q => (q.cautions.length ? `${f(q.cautions.reduce((s, x) => s + x.add, 0) * 100, 0)} % added: ${q.cautions.map(x => x.text).join('; ')}` : '');
export const stripLine = P => `${typeName(P.win)}${P.kind === 'cup' ? '' : ` at ${P.win.deg}°`}`;
// is the die in good shape? one sentence
export function checkLine(S) { const bad = S.checks.filter(c => c.st !== 'good'); return bad.length ? `${bad.length} of ${S.checks.length} checks need${bad.length === 1 ? 's' : ''} a look.` : `All ${S.checks.length} checks pass.`; }

// ---------- one table for the whole strip: what every station does and what it needs ----------
export const STATION_HEAD = ['No.', 'What happens', 'Cuts', 'Forms', 'Pilots', 'Lifters', 'What is cut out', 'Sensor'];
// { n, cells: [{ t, open }] }; open: something is missing there and has to be solved
export function stationTable(L, T = null) {
  const D = L.win.detail, p = D.p, N = D.N, first = D.stations.findIndex((s, k) => T && pilotsAt(T, k)), lift = T ? T.lifter.spots.map(q => q.x / p) : [], push = pinPlan(D, L.mat, L.t);
  return D.stations.map((s, k) => {
    const ops = D.ops.filter(o => o.st === k), cut = ops.reduce((a, o) => a + (o.Fcut || 0), 0), form = ops.reduce((a, o) => a + (o.Fform || 0), 0), np = T ? pilotsAt(T, k) : null, nl = lift.filter(x => x >= k && x < k + 1).length, near = lift.some(x => x > k - 0.5 && x < k + 1.5), last = k === N - 1, out = ops.some(o => o.kind === 'blank'), off = ops.some(o => o.kind === 'cutoff'), slug = ops.some(o => o.kind !== 'shape' && o.Fcut > 0);
    const kN = x => (x > 0 ? force(x) : '–'), work = cut + form > 0, pins = push.reduce((a, q) => a + (q.o.st === k ? q.pins.length : 0), 0), gone = out ? 'The part, through the die' : off ? 'The link, through the die; the part slides off' : slug ? 'Slugs, through the die' : '–';
    return { n: s.n, cells: [{ t: String(s.n) }, { t: s.name }, { t: kN(cut) }, { t: kN(form) }, np == null ? { t: 'not drawn' } : np ? { t: String(np) } : k === 0 ? { t: 'pierced here' } : work ? { t: 'none', open: true } : { t: '–' }, T == null ? { t: 'not drawn' } : nl ? { t: String(nl) } : near || T.lift < 5 ? { t: '–' } : { t: 'none near', open: true }, { t: gone + (pins ? `; ${pins} spring pin${pins > 1 ? 's' : ''}` : '') }, { t: [...(k === first ? ['Feed, at a pilot'] : []), ...(last ? ['Part out'] : [])].join('; ') || '–' }] };
  });
}
const pilotsAt = (T, k) => (T.pins && T.pins[k]) || 0;
// what the table cannot show: pins against slugs, where the slugs go, and the sensors
export function stationNote(L) {
  const n = L.die ? L.die.plungers : pinPlan(L.win.detail, L.mat, L.t).reduce((a, q) => a + q.pins.length, 0);
  return `${n ? `A spring pin pushes the slug off its punch where the punch is at least ${f(lim('slug').must)} mm wide and has room for one: ${n} pin${n > 1 ? 's' : ''} in this die. ` : ''}Slugs and parts fall through the lower shoe and the opening of the press table. Three sensors are in the price but not in the 3D model: the feed, at a pilot; the part as it leaves; and the stripper, which stays up when a slug lies under it.`;
}
// where a new strip starts: from the die, or worked out from the strip alone
export const startFor = L => (L.die && L.die.start) || startOf(L.win.detail, L.t);
export const START_HEAD = ['Station', 'Tool that the front edge crosses', 'At stroke', 'Force on one side'];
export const startRows = S => S.cross.map(q => [String(q.st + 1), `${q.name}${q.n > 1 ? `, ${q.n} tools` : ''}`, String(q.stroke), force(q.kN)]);

// what one step more or less changes, so that a designer sees where the money is
export function drivers(L, set) {
  const D = L.win.detail, m = L.mat, t = L.t, n = set.volume * yearsOf(set), out = L.win.out, credit = set.rates && set.rates.scrapCredit ? +set.rates.scrapCredit : SCRAP[m.group] || 0.15, metal = mm2 => mm2 * t * m.rho * 1e-9 * m.price * (1 - credit) / out, tool = v => v * (1 + PRICES.tryout) / n, F = L.cost.lines, hits = D.ops.filter(o => /^Restrike/.test(o.name)).length;
  return [
    ['1 mm of strip width', metal(D.p), `${f(D.p)} mm of pitch × 1 mm × ${f(t, 2)} mm of sheet, less the scrap value`], ['1 mm of pitch', metal(D.W), `${f(D.W)} mm of width × 1 mm × ${f(t, 2)} mm of sheet, less the scrap value`],
    ['1 station', tool(PRICES.designSt + PRICES.station), `about ${roughly((PRICES.designSt + PRICES.station) * (1 + PRICES.tryout))} of die: design, assembly and try-out`], ['1 punched hole', tool(PRICES.punch), `about ${roughly(PRICES.punch * (1 + PRICES.tryout))} for the punch and its opening`],
    ...(hits ? [['The restrike', tool((PRICES.designSt + PRICES.station) * hits + (F.find(l => l.name === 'Restrike') || { v: 0 }).v), `${hits} station${hits > 1 ? 's' : ''} that press${hits > 1 ? '' : 'es'} ${D.cup ? 'the radii and the flange' : 'the angle'} to size`]] : []),
  ];
}
// what one part costs, line by line: name, money, how
export function priceLines(r, V, years) {
  const o = r.rec.chosen.o, whole = x => Math.round(x).toLocaleString('en'), L = [['Metal', o.mat, `${mass(r.meas.area * r.t * r.mat.rho * 1e-9)} of part, ${f(o.util * 100, 0)} % of the sheet used`], ...o.steps.map(s => [s.name, s.s * s.rate / 3600, s.what + (s.rate ? `, ${cash(s.rate)} an hour` : '')])];
  if (o.extra > 0.0005) L.push([o.id === 'prog' && r.plan && r.plan.win && r.plan.win.brake ? 'Bending and other work after the die' : 'Work after the main step', o.extra, 'deburring, drilling, milling, handling']);
  L.push(['Set-up', o.piece(V) - o.mat - o.cycle, `${cash(o.setup)} a batch, one batch a month`]); if (o.tool > 1) L.push(['Tooling', o.tool / Math.max(1, V * years), `${roughly(o.tool)} spread over ${whole(V * years)} parts in ${f(years, 1)} years`]); return L;
}
// what making the metal of one part has caused before it reaches the press shop, as kg of CO2e; scrap that is melted again
// is not credited. Averages: worldsteel, worldstainless and European Aluminium (docs/references.md)
export function carbon(r, o) { const k = r.mat.co2; if (!k || !o.util) return null; const kg = r.S.area * r.t * r.mat.rho * 1e-9 / Math.max(0.05, o.util), v = kg * k; return { kg, k, v, text: `Making the metal for one part causes about ${mass(v)} of CO₂e: ${mass(kg)} of sheet × ${f(k)} kg a kg, an average for this kind of metal. Less scrap or thinner sheet lowers it.` }; }
// what an extra step costs, in words for a button
export const stepCost = (add, set) => { const n = set.volume * yearsOf(set), c = { station: PRICES.designSt + PRICES.station, cam: PRICES.cam + PRICES.designSt + PRICES.station }[add]; return add === 'second' ? `drilled in a second operation, about ${usd(PRICES.drill)} a part` : c ? `${add === 'cam' ? 'a side cam' : 'one more station'}, about ${roughly(c * (1 + PRICES.tryout))} of tool, ${usd(c * (1 + PRICES.tryout) / n)} a part` : ''; };

// the ram over one turn of the press: while it is higher than "free", the strip can move
export function feedChart(P) {
  const S = P.S, h = a => S / 2 * (1 - Math.cos(a * Math.PI / 180)), win = feedWindow(P.free, S), a0 = 180 - win / 2, a1 = 180 + win / 2, pts = Array.from({ length: 121 }, (_, i) => [i * 3, h(i * 3)]), top = pts.filter(q => q[0] > a0 && q[0] < a1);
  return { win, cfg: { aria: `Height of the ram over one turn. The strip can move for ${f(win, 0)} degrees.`, height: 230, x: { min: 0, max: 360, ticks: [0, 90, 180, 270, 360], label: 'Crank angle, degrees', fmt: v => v + '°' }, y: { min: 0, max: S * 1.08, label: 'Height of the ram, mm' }, series: [{ name: 'Ram', color: 'var(--s1)', pts }], areas: win > 0 ? [{ pts: [[a0, P.free], ...top, [a1, P.free]], fill: 'color-mix(in srgb,var(--s1) 18%,transparent)' }] : [], labels: win > 60 ? [{ x: 180, y: P.free + (S - P.free) * 0.36, text: `${f(win, 0)}° to feed`, anchor: 'middle' }] : [], marks: [{ x: a0, y: P.free, label: `strip free at ${f(P.free, 0)} mm`, color: 'var(--s1)', anchor: 'end', dx: -10, dy: -8, tip: [['Height', f(P.free, 0) + ' mm'], ['Angle', f(a0, 0) + '°']] }], tipTitle: x => `${f(x, 0)}°`, tipFmt: v => f(v, 0) + ' mm' } };
}
export { weeks };
