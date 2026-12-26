// The tolerances that a CAD system wrote into a STEP AP242 file as data: sizes, distances and angles with their limits,
// and tolerances of form, direction and place. Every one comes with the faces it belongs to. Notes that are only drawn
// on the model hold lines instead of data: they are counted, and nothing more can be read from them.
// What a tolerance means for the part is worked out in tolerance.js.
import { En, Ref, Typed } from './step.js';

const WANT = /TOLERANCE|^DIMENSION|^DIRECTED_DIM|^ANGULAR_|^SHAPE_ASPECT_.*RELATIONSHIP$|_USAGE$|^DATUM|CALLOUT|^ANNOTATION|^TESSELLATED_ANNOTATION/;
const DEG = 180 / Math.PI;
const text = s => String(s ?? '').trim().toLowerCase();
const num = v => (typeof v === 'number' ? v : Array.isArray(v) ? num(v[0]) : v instanceof Typed ? num(v.v) : null);
const refs = v => (v instanceof Ref ? [v] : Array.isArray(v) ? v.flatMap(refs) : v instanceof Typed ? refs(v.v) : []);
const partsOf = en => (en.type === 'COMPLEX' ? en.parts : { [en.type]: en.args });
// the band of an ISO 286 grade in millimetres, from the tolerance unit i = 0.45·∛D + 0.001·D in micrometres
const GRADE = { 5: 7, 6: 10, 7: 16, 8: 25, 9: 40, 10: 64, 11: 100, 12: 160, 13: 250 };
export const fitBand = (fit, d) => { const g = GRADE[(String(fit).match(/\d+/) || [])[0]]; return g && d > 0 ? g * (0.45 * Math.cbrt(d) + 0.001 * d) / 1000 : null; };

// m: the model of step.js. k: 25.4 for a file whose numbers are inches although it says millimetres.
// dims: { id, what: 'size' | 'distance' | 'angle', name, value, lo, up, fit, most, least, on: [place, place] }
// forms: { id, what: 'flatness', 'position' …, value, on: [place], datums: [{ letter, ...place }], round, per, mods }
// place: { faces, edges: STEP ids, all: the whole body }. Lengths in mm, angles in degrees.
export function readPmi(m, k = 1) {
  const kinds = new Map(), of = t => kinds.get(t) || [], push = (M, key, v) => { if (!M.has(key)) M.set(key, []); M.get(key).push(v); };
  for (const [id, en] of m.ents) for (const [t, args] of en.type === 'COMPLEX' ? Object.entries(en.parts) : [[en.type, en.args]]) if (WANT.test(t)) push(kinds, t, { id, args, en });

  // ---- where something lies: a named aspect of the shape, its parts, and the faces and edges they point to ----
  const used = new Map(), under = new Map(), over = new Map();
  for (const t of ['GEOMETRIC_ITEM_SPECIFIC_USAGE', 'ITEM_IDENTIFIED_REPRESENTATION_USAGE']) for (const { args } of of(t)) for (const a of refs(args[2])) for (const r of refs(args[4])) push(used, a.id, r);
  for (const t of ['SHAPE_ASPECT_RELATIONSHIP', 'SHAPE_ASPECT_DERIVING_RELATIONSHIP']) for (const { args, en } of of(t)) { if (en.type === 'COMPLEX' && Object.keys(en.parts).some(x => /LOCATION/.test(x))) continue; const [a, b] = [args[2], args[3]]; if (a instanceof Ref && b instanceof Ref) { push(under, a.id, b.id); push(over, b.id, a.id); } }
  const placeOf = (...ids) => {
    const P = { faces: [], edges: [], all: false }, seen = new Set(), items = new Set();
    const item = r => { if (items.has(r.id)) return; items.add(r.id); const t = m.typeOf(r); if (/FACE/.test(t)) P.faces.push(r.id); else if (t === 'EDGE_CURVE') P.edges.push(r.id); else if (/BREP|SHELL/.test(t)) P.all = true; else if (t === 'SET_REPRESENTATION_ITEM' || t === 'LIST_REPRESENTATION_ITEM') refs(m.args(r)).forEach(item); };
    const walk = id => { if (seen.has(id)) return; seen.add(id); (used.get(id) || []).forEach(item); (under.get(id) || []).forEach(walk); }; ids.forEach(walk); return P;
  };

  // ---- values ----
  const measure = r => { const en = m.e(r); if (!en) return null; const a = Object.entries(partsOf(en)).find(([t, x]) => /MEASURE/.test(t) && x.length > 1), v = a && num(a[1].find(x => typeof x !== 'string' && num(x) != null)); if (v == null) return null; const u = m.unitOf(refs(a[1]).pop()); return u && u.kind === 'angle' ? v * u.k * DEG : v * (u ? u.k * k : m.lenScale); };
  const limits = (a, b) => { let lo = measure(a), up = measure(b); if (lo == null || up == null) return {}; if (lo > 0 && Math.abs(lo - up) < 1e-9) lo = -lo; return { lo: Math.min(lo, up), up: Math.max(lo, up) }; };

  // ---- sizes, distances and angles ----
  const dims = new Map(), dim = r => {
    if (dims.has(r.id)) return dims.get(r.id); const en = m.e(r); if (!en) return null; const L = Object.entries(partsOf(en)), two = L.find(([t, x]) => /LOCATION|RELATIONSHIP/.test(t) && x.length > 3), one = two ? null : L.find(([t, x]) => /SIZE/.test(t) && x.length > 1); if (!two && !one) return null;
    const j = one && /WITH_DATUM/.test(one[0]) ? 4 : 0, name = text(two ? two[1][0] : one[1][j + 1]), q = { id: r.id, what: L.some(([t]) => /^ANGULAR/.test(t)) ? 'angle' : two ? 'distance' : 'size', name, value: null, lo: null, up: null, on: (two ? [two[1][2], two[1][3]] : [one[1][j]]).filter(x => x instanceof Ref).map(x => placeOf(x.id)) }; dims.set(r.id, q); return q;
  };
  for (const { args: [d, rep] } of of('DIMENSIONAL_CHARACTERISTIC_REPRESENTATION')) {
    const D = dim(d), en = m.e(rep); if (!D || !en) continue; const P = partsOf(en), items = refs((P.REPRESENTATION && P.REPRESENTATION[1]) || (P.SHAPE_DIMENSION_REPRESENTATION || [])[1]), at = {};
    for (const r of items) {
      const e = m.e(r); if (!e) continue; const Q = partsOf(e); if (Q.DESCRIPTIVE_REPRESENTATION_ITEM) { const s = text(Q.DESCRIPTIVE_REPRESENTATION_ITEM[1]); if (/theoretical|basic|exact/.test(s)) D.exact = true; if (/auxiliary|reference/.test(s)) D.aside = true; continue; }
      const v = measure(r); if (v == null) continue; const name = text((Q.REPRESENTATION_ITEM || Object.values(Q).find(a => typeof a[0] === 'string') || [''])[0]), qual = refs(Q.QUALIFIED_REPRESENTATION_ITEM || []).map(x => text((m.args(x) || [])[0]));
      if (/upper/.test(name)) at.up = v; else if (/lower/.test(name)) at.lo = v; else if (D.value == null) D.value = v; if (qual.includes('maximum')) D.most = true; if (qual.includes('minimum')) D.least = true;
    }
    if (at.up != null && at.lo != null) { if (D.value == null) D.value = (at.up + at.lo) / 2; D.lo = at.lo - D.value; D.up = at.up - D.value; }
  }
  for (const { args: [range, d] } of of('PLUS_MINUS_TOLERANCE')) {
    const D = dim(d), en = m.e(range); if (!D || !en) continue; if (en.type === 'TOLERANCE_VALUE') Object.assign(D, limits(en.args[0], en.args[1]));
    else if (en.type === 'LIMITS_AND_FITS') { D.fit = `${en.args[0]}${en.args[2]}`; const w = fitBand(D.fit, D.value); if (w) { D.lo = -w / 2; D.up = w / 2; } }
  }

  // ---- tolerances of form, direction and place ----
  const datum = r => { const en = m.e(r); if (!en) return []; const P = partsOf(en); if (P.DATUM) return [{ letter: String(P.DATUM[4] ?? '').trim(), ...placeOf(r.id, ...(over.get(r.id) || [])) }]; const a = P.DATUM_REFERENCE_COMPARTMENT || P.DATUM_REFERENCE_ELEMENT; return refs(P.DATUM_SYSTEM ? P.DATUM_SYSTEM[4] : a ? a[4] : P.DATUM_REFERENCE ? P.DATUM_REFERENCE[1] : []).flatMap(datum); };
  const zone = new Map(); for (const { args } of of('TOLERANCE_ZONE')) for (const r of refs(args[4])) { const f = m.args(refs(args[5])[0]); zone.set(r.id, text(f && f[0])); }
  const forms = []; for (const [t, L] of kinds) {
    const what = (t.match(/^(\w+)_TOLERANCE$/) || [])[1]; if (!what || /GEOMETRIC|PLUS_MINUS/.test(what)) continue;
    for (const { id, args, en } of L) {
      const P = partsOf(en), a = args.length > 3 ? args : P.GEOMETRIC_TOLERANCE, target = a && refs(a[3])[0], value = a && measure(refs(a[2])[0]); if (!target || value == null) continue; const D = dim(target), z = zone.get(id) || '', per = P.GEOMETRIC_TOLERANCE_WITH_DEFINED_UNIT;
      forms.push({ id, what: what.toLowerCase().replace(/_/g, ' '), value, on: D ? D.on : [placeOf(target.id)], datums: refs((P.GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE || [])[0] || args[4]).flatMap(datum), round: /cylind|circular/.test(z), per: per ? measure(refs(per[0])[0]) : null, mods: ((P.GEOMETRIC_TOLERANCE_WITH_MODIFIERS || [])[0] || []).map(x => (x instanceof En ? text(x.v).replace(/_/g, ' ') : '')).filter(Boolean) });
    }
  }
  // Open CASCADE writes angles in degrees and calls them radians. More than a full turn gives it away
  const turns = [...dims.values()].filter(q => q.what === 'angle'); if (turns.some(q => Math.abs(q.value) > 360.5)) for (const q of turns) for (const x of ['value', 'lo', 'up']) if (q[x] != null) q[x] /= DEG;
  const drawn = of('DRAUGHTING_CALLOUT').length || [...kinds].filter(([t]) => /^(TESSELLATED_)?ANNOTATION_.*OCCURRENCE$/.test(t)).reduce((s, [, L]) => s + L.length, 0);
  return { dims: [...dims.values()], forms, drawn };
}
