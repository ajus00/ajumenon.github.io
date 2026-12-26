// The general tolerance of the title block. It gives every size without a tolerance of its own one of the classes of
// ISO 2768, also the sizes over a bend, and those vary more than sizes that are cut. Here are the values, and the sizes
// of the part they count for. Whether they are held is judged in tolerance.js.
import { holeLabel } from './checks.js';
import { isHem } from './sheet.js';

export const CLASSES = { f: 'fine', m: 'medium', c: 'coarse', v: 'very coarse' };
// the class in a note such as "ISO 2768-mK", or null
export const classIn = text => (/^\s*(?:(?:DIN\s+)?(?:EN\s+)?(?:ISO\s*)?2768(?:-1)?[\s-]*)?([fmcv])[hkl]?\s*$/i.exec(text) || [])[1]?.toLowerCase() || null;
// the line of the title block. K: { cut, bent }, the class for what is cut and the one for sizes over a bend
export const isoText = K => `ISO 2768-${K.cut}${K.bent === K.cut ? '' : K.bent ? `, and ISO 2768-${K.bent} for sizes over a bend` : ', with tolerances of their own for sizes over a bend'}`;
// ISO 2768-1:1989, tables 1 and 3: plus or minus, by the size in mm, and in degrees by the shorter side of the angle
const SIZE = [3, 6, 30, 120, 400, 1000, 2000, 4000], SIDE = [10, 50, 120, 400, Infinity];
const LINEAR = { f: [0.05, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, null], m: [0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 2], c: [0.2, 0.3, 0.5, 0.8, 1.2, 2, 3, 4], v: [null, 0.5, 1, 1.5, 2.5, 4, 6, 8] }, FINE = [1, 1 / 2, 1 / 3, 1 / 6, 1 / 12];
const ANGLE = { f: FINE, m: FINE, c: [1.5, 1, 1 / 2, 1 / 4, 1 / 6], v: [3, 2, 1, 1 / 2, 1 / 3] };
export const linear = (cls, x) => { const i = SIZE.findIndex(s => x <= s + 1e-9); return x < 0.5 || i < 0 ? null : LINEAR[cls][i]; };
export const angular = (cls, side) => ANGLE[cls][SIDE.findIndex(s => side <= s + 1e-9)];
export const asks = (cls, x) => (x.kind === 'angle' ? angular : linear)(cls, x.size);

const dot = (a, b) => a[0] * b[0] + a[1] * b[1], sub = (a, b) => [a[0] - b[0], a[1] - b[1]], span = L => [Math.min(...L), Math.max(...L)];
// The sizes of the part that a drawing of it would give, measured outside:
// { kind, what, size (the shorter side for an angle), bent: over a bend, n: bends between, bends, holes, of }
export function sizesOf(res) {
  const { design: D, meas: M } = res, out = [], open = D.bends.filter(b => !isHem(b.angle)), sb = b => M.setback.get(b.id), put = (kind, what, size, x = {}) => out.push({ kind, what, size, bent: kind !== 'hole', n: 1, bends: [], holes: [], of: null, ...x });
  for (const h of M.holes) if (h.relief == null) { const what = holeLabel(h), L = h.type === 'round' ? [h.d] : [h.w, h.l]; for (const s of L) put('hole', what, s, { n: 0, holes: [h.id], of: 'opening' }); }
  for (const b of open) {
    const fl = M.flanges.find(f => f.bend === b.id) || {}, L = ['child', 'parent'].map(k => fl[k]).filter(s => s && s.med != null), long = s => s.med + sb(b); if (!L.length) continue;
    put('angle', `Angle at bend ${b.id + 1}`, Math.min(...L.map(long)), { bends: [b.id] });
    // a face that ends at another bend is measured across both
    for (const s of L) if (!M.duos.some(d => d.face === s.face && (d.a === b.id || d.b === b.id))) put('edge-bend', `Edge to bend ${b.id + 1}`, long(s), { bends: [b.id], of: 'edge' });
  }
  for (const d of M.duos) { const L = [d.a, d.b].map(i => open.find(b => b.id === i)); if (L.every(Boolean)) put('hole-hole-2', `Across bends ${Math.min(d.a, d.b) + 1} and ${Math.max(d.a, d.b) + 1}`, d.web + sb(L[0]) + sb(L[1]), { n: 2, bends: [d.a, d.b], of: 'flat' }); }
  for (const h of M.holes) if (h.relief == null) for (const q of h.bends) {
    const b = open.find(x => x.id === q.bend); if (!b || q.crosses || (h.face !== b.parentFace && h.face !== b.childFace)) continue; const [a, z] = span(h.pts.map(p => dot(sub(p, b.entry[0]), b.u))), mid = (a + z) / 2;
    put('hole-bend', `${holeLabel(h)} to bend ${b.id + 1}`, (mid > b.BA / 2 ? mid - b.BA : -mid) + sb(b), { bends: [b.id], holes: [h.id], of: 'opening' });
  }
  return out.filter(x => x.size > 0);
}
