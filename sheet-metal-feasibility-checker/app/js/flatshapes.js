// What formed shapes leave in the flat pattern: the lines that are cut before a shape is pressed, and the outline of the
// shape, which is not cut. The picture, the DXF, the SVG and the length of the cut all use this list.
import { G } from './geom2d.js';

const circle = (c, r, n = 72) => Array.from({ length: n }, (_, i) => { const a = 2 * Math.PI * i / n; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)]; });
const f1 = x => String(Math.round(x * 10) / 10), f2 = x => String(Math.round(x * 100) / 100), WORD = { emboss: 'Emboss', rib: 'Rib', louvre: 'Louvre', bridge: 'Bridge', lance: 'Tab', half: 'Half shear' };
// what a formed shape is called everywhere on the page; n: its number, for a shape the app does not know
export const shapeName = (x, n = '') => (x.kind === 'collar' ? `Collar Ø${f2(x.d)}` : (x.kind === 'emboss' || x.kind === 'half') && x.round ? `${WORD[x.kind]} Ø${f1(x.d)}` : WORD[x.kind] ? `${WORD[x.kind]} ${f1(x.w)} × ${f1(x.l)}` : `Shape ${n}`.trim());
// the hole a collar is pulled up from, mm, in steps of 0.05
export const preHole = x => Math.round(Math.max(x.pre || 0, 0.45 * x.d, 1) * 20) / 20;
// a slit starts where the relief at its end stops, so that nothing is cut twice
function after(P, reliefs) {
  for (const R of reliefs) {
    let i = 0; const on = p => G.distToPoly(p, R) < 1e-2; if (!on(P[0]) && !G.inside(P[0], R)) continue; while (i + 2 < P.length && on(P[i + 1])) i++;
    const far = R.filter(q => G.segDist(q, P[i], P[i + 1]) < 1e-2).sort((a, b) => Math.hypot(b[0] - P[i][0], b[1] - P[i][1]) - Math.hypot(a[0] - P[i][0], a[1] - P[i][1]))[0]; P = [far || P[i], ...P.slice(i + 1)];
  }
  return P.slice();
}
// features and holes as measured. cut: closed outlines, slit: open lines, form: outlines that are pressed, not cut
export function flatShapes(features, holes) {
  const out = [], side = x => (x.up ? 'up' : 'down');
  for (const x of features) {
    const name = shapeName(x);
    if (x.kind === 'collar') out.push({ id: x.id, name, cut: [circle(x.c, preHole(x) / 2)], slit: [], form: [x.ring], note: `Collar Ø${f1(x.d)} ${side(x)}, ${f1(x.H)} high, first hole Ø${preHole(x)}` });
    else if (x.kind === 'emboss' || x.kind === 'rib' || x.kind === 'half') out.push({ id: x.id, name, cut: [], slit: [], form: [x.ring], note: `${WORD[x.kind]} ${side(x)} ${x.kind === 'half' ? f2(x.h) : f1(x.h)}` });
    else if (x.kind === 'louvre' || x.kind === 'bridge') out.push({ id: x.id, name, cut: [], slit: x.open || [], form: [x.ring], note: `${WORD[x.kind]} ${side(x)} ${f1(x.h)}` });
    else if (x.kind === 'lance') { const R = holes.filter(h => h.relief === x.bend).map(h => h.pts); out.push({ id: x.id, name, cut: x.wide ? [x.ring] : [], slit: x.wide || !x.path ? [] : [after(after(x.path, R).reverse(), R).reverse()], form: [], note: null }); }
  }
  for (const h of holes) { const s = h.sink || h.bore; if (s && h.type === 'round') out.push({ id: 's' + h.id, name: `${h.sink ? 'Countersink' : 'Counterbore'} Ø${f1(s.D)}`, cut: [], slit: [], form: [circle(h.c, s.D / 2)], note: `${h.sink ? 'Countersink' : 'Counterbore'} Ø${f1(s.D)}${h.sink ? ` ${Math.round(s.angle)}°` : ''}, ${s.onHost ? 'this' : 'far'} side` }); }
  return out;
}
export const shapeCut = shapes => shapes.reduce((s, x) => s + x.cut.reduce((a, P) => a + G.perimeter(P), 0) + x.slit.reduce((a, P) => a + G.perimeter(P, false), 0), 0);
