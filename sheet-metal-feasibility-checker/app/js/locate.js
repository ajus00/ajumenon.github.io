// Where a tolerance of the STEP file lies on the part: between which openings, edges, bends and flat faces, and how many
// bends lie between them. That follows from the model alone, so it is worked out once. What can be held there changes
// with the grade and the way of making the part: tolerance.js.
import { V } from './step.js';
import { G } from './geom2d.js';
import { fmtN as f } from './tooling.js';
import { holeFeature } from './rules.js';
import { holeLabel } from './checks.js';

const DEG = 180 / Math.PI, low = s => s.charAt(0).toLowerCase() + s.slice(1), cap = s => s.charAt(0).toUpperCase() + s.slice(1), uniq = L => [...new Set(L)];
const list = L => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`);
const same = (a, b) => Math.abs(V.dot(a, b)) > 0.9995;
export const fine = x => f(x, Math.abs(x) < 0.0995 ? 3 : 2);
export const plusMinus = (x, unit) => `±${fine(x)}${unit === '°' ? '' : ' '}${unit}`;

// ---------- the features of the part ----------
// Every face of the model as an opening, a bend, a flat face or a cut edge. far: the bends between it and the face that
// stays put, once for every flat face it touches
function featuresOf(an, base) {
  const F = an.faces, node = an.unfold.node, out = new Map(), set = (i, q) => { if (!out.has(i)) out.set(i, { key: `f${i}`, face: i, ...q }); }, to = i => new Set(an.chainOf(i));
  for (const h of base.inner) { const q = h.relief == null ? holeFeature(h) : {}; if (q.face != null) for (const i of h.wallFaces) set(i, { kind: 'opening', key: h.id, hole: h.id, label: holeLabel(q), r: q.type === 'round' ? q.d / 2 : null, p: an.unflat(q.face, q.c), n: F[q.face].n, far: [to(q.face)] }); }
  for (const x of an.features || []) if (x.face != null && node.has(x.face) && x.c && x.kind !== 'lance') for (const i of [...x.faces, ...(x.facesB || [])]) set(i, { kind: 'opening', key: x.id, formed: true, label: x.kind === 'half' ? 'Half shear' : cap(x.kind), p: an.unflat(x.face, x.c), n: F[x.face].n, far: [to(x.face)] });
  for (const b of an.bends) if (b.node != null) for (const i of [...b.faces, ...b.partnerFaces]) set(i, { kind: 'bend', key: `b${b.id}`, bend: b.id, far: [new Set([...an.chainOf(b.parentFace), b.id])] });
  const flat = (i, on, back) => set(i, { kind: 'flat', on, back, n: F[i].n, p: F[i].p0, far: [to(on)] });
  for (const i of node.keys()) if (F[i].kind === 'plane') flat(i, i, false);
  for (const q of an.pairs || []) for (const [i, j] of [[q.a, q.b], [q.b, q.a]]) if (node.has(i) && F[i].kind === 'plane' && F[j].kind === 'plane') flat(j, i, true);
  for (const s of an.flat.bsegs) { if (s.other == null) continue; const q = out.get(s.other), x = F[s.other], wall = x.kind === 'plane'; if (q && q.kind === 'edge') q.far.push(to(s.fi)); else set(s.other, { kind: 'edge', n: wall ? x.n : null, p: wall ? x.p0 : x.axis ? x.axis.o : x.pts[0], far: [to(s.fi)] }); }
  return out;
}
const RANK = ['opening', 'edge', 'bend', 'flat'], ONE = { opening: 'an opening', bend: 'a bend', edge: 'a cut edge', flat: 'a flat face' }, MANY = { opening: 'openings', bend: 'bends', edge: 'cut edges', flat: 'flat faces' };
const nameOf = x => (x.kind === 'opening' ? low(x.label) : x.kind === 'bend' ? `bend ${x.bend + 1}` : x.kind === 'flat' ? (x.far[0].size ? `the flange at bend ${[...x.far[0]].pop() + 1}` : 'the main face') : ONE[x.kind]);
const plural = (n, s) => `${n} ${s.replace(/^(emboss)?(half shear|\w[\w-]*)?/, (m, e) => (e ? 'embosses' : `${m}s`))}`;
export function namesOf(L) {
  const T = uniq(L.map(nameOf)), K = uniq(L.map(x => x.kind)), of = k => L.filter(x => x.kind === k);
  if (T.length === 1) return L.length === 1 || !['opening', 'edge'].includes(K[0]) ? T[0] : K[0] === 'opening' ? plural(L.length, T[0]) : `${L.length} cut edges`;
  return list(K.map(k => { const q = of(k); return q.length === 1 ? nameOf(q[0]) : uniq(q.map(nameOf)).length === 1 && k === 'opening' ? plural(q.length, nameOf(q[0])) : `${q.length} ${MANY[k]}`; }));
}

// ---------- from one feature to another ----------
// the bends between them; one whose axis runs along the direction moves nothing in it
function between(an, a, b, dir = null) {
  const ways = a.far.flatMap(p => b.far.map(q => [...[...p].filter(x => !q.has(x)), ...[...q].filter(x => !p.has(x))].filter(x => !dir || !same(an.bends[x].axis.d, dir)))); return ways.sort((x, y) => x.length - y.length)[0] || [];
}
// Direction and length in the model, with the bends on the way. value: the dimension on the drawing. Between two
// openings it may be the full distance or only its part along an edge, so the direction that fits is taken.
function wayOf(an, a, b, value = null) {
  const wall = x => x.kind !== 'opening' && x.n && x.p, A = wall(a) ? a : wall(b) ? b : null, B = A === a ? b : a;
  if (A) { if (wall(B) && !same(A.n, B.n)) return { turned: true, bends: between(an, a, b) }; return { now: B.p ? Math.abs(V.dot(V.sub(B.p, A.p), A.n)) : null, bends: between(an, a, b, A.n) }; }
  if (!a.p || !b.p) return { now: null, bends: between(an, a, b) }; const d = V.sub(a.p, b.p), L = V.len(d); if (L < 1e-6) return { now: 0, bends: between(an, a, b) };
  if (value == null) return { now: L, bends: between(an, a, b) }; const fr = an.baseFrame, axes = between(an, a, b).map(i => an.bends[i].axis.d), D = [d, fr.u, fr.v, fr.n, ...axes, ...[a.n, b.n].filter(Boolean).flatMap(n => axes.map(o => V.cross(n, o)))].filter(x => V.len(x) > 1e-3).map(V.norm), off = x => Math.abs(Math.abs(V.dot(d, x)) - value), dir = D.sort((x, y) => off(x) - off(y))[0];
  return { now: Math.abs(V.dot(d, dir)), bends: between(an, a, b, dir) };
}
// the flat faces and cut edges of a width, sorted into its two sides
function sidesOf(L) {
  const S = []; if (L.length < 2 || !L.every(x => x.kind !== 'opening' && x.n && x.p)) return null;
  for (const x of L) { const s = S.find(q => same(q[0].n, x.n) && Math.abs(V.dot(V.sub(x.p, q[0].p), x.n)) < 0.02); if (s) s.push(x); else S.push([x]); } return S.length === 2 && same(S[0][0].n, S[1][0].n) ? S : null;
}
// The length in the model that the dimension on the drawing means, to compare the two: from wall to wall, or from a wall to
// the middle or the rim of a round opening. Between two openings the direction is not certain, so nothing is compared.
function asDrawn({ a, b, w }, value) {
  const H = [a, b].filter(x => x.kind === 'opening'); if (!a.n || !b.n || H.length > 1 || (H.length && !H[0].r)) return null; return !H.length ? w.now : [w.now, w.now - H[0].r, w.now + H[0].r].sort((x, y) => Math.abs(x - value) - Math.abs(y - value))[0];
}
// which question of tolerance.js two features ask, with n bends between them
function pairOf(a, b, n) {
  const has = k => a.kind === k || b.kind === k, both = k => a.kind === k && b.kind === k; if (n > 1) return 'hole-hole-2'; if (has('bend') || has('flat')) return !n && has('flat') && !has('bend') ? null : has('opening') ? 'hole-bend' : has('edge') ? 'edge-bend' : null;
  return both('opening') ? (n ? 'hole-hole-1' : 'hole-hole') : n ? 'hole-hole-1' : 'hole-edge';
}

// why a tolerance has no answer
const NOT = {
  thickness: 'The mill sets the thickness, not the press. Compare it with the tolerance of the sheet you buy.', radius: 'In a die the punch shapes the inside radius, so it repeats. On a press brake it follows the opening of the V.', formed: 'A formed shape gets its size in the try-out.', sunk: 'The depth and width of a countersink are set in the try-out.',
  cutangle: 'Both edges are cut, so the angle between them follows the tool.', square: 'A cut edge has a rollover, a bright band and a slanted break. How square it is depends on the cutting clearance.', upright: 'A pierced hole stands square to the sheet by itself.', datum: 'It names no datum, so nothing says where the opening has to lie.',
  lost: 'The app could not find the features it belongs to.', none: 'The app has no value for this kind of tolerance.', cup: 'The app judges tolerances on flat and bent parts only.',
};
const PLACED = ['position', 'symmetry', 'concentricity', 'coaxiality', 'circular runout', 'total runout'], TURNED = ['perpendicularity', 'parallelism', 'angularity'], ROUND = ['roundness', 'cylindricity'];

// pmi: what pmi.js read. Every tolerance that touches this body becomes
//   { id, name, text: as on the drawing, short: for a title, unit, zone, round, value: half the band, or the zone, note, faces, holes,
//     checks: the questions it asks, [{ kind, tol, n: bends between, bends, holes: its own openings, mates: those it is measured from, of }], why: the reason when it asks none }
// off: dimensions that differ from the model; plain: dimensions without a tolerance; drawn: notes that are only lines
export function locate(pmi, an, base) {
  if (!pmi) return null; const F = an.faces, faceOf = new Map(F.flatMap(q => [q.id, ...(q.also || [])].map(id => [id, q.idx]))), edgeOf = new Map(an.edges.map(e => [e.id, e])), whole = !!(base && an.unfold && an.unfold.ok), own = whole ? featuresOf(an, base) : new Map(), out = [], off = []; let plain = 0;
  const at = p => {
    const I = p.faces.map(id => faceOf.get(id)).filter(i => i != null), E = p.edges.map(id => edgeOf.get(id)).filter(Boolean), beside = e => e.faces.map(x => own.get(x.f)).filter(Boolean).sort((a, b) => RANK.indexOf(a.kind) - RANK.indexOf(b.kind))[0], cone = i => F[i].kind === 'cone';
    const L = [...new Map([...I.map(i => own.get(i)), ...E.map(beside)].filter(Boolean).map(x => [x.key, x])).values()]; return { L, faces: uniq([...I, ...L.map(x => x.face)]), given: I, sunk: I.length + E.length > 0 && I.every(cone) && E.every(e => e.faces.some(x => cone(x.f))), here: p.all || I.length + E.length > 0, all: p.all };
  };
  const sinkOf = L => { const H = L.filter(x => x.kind === 'opening'); return `the countersink${H.length > 1 ? 's' : ''}${H.length ? ` of ${namesOf(H)}` : ''}`; }, NONE = { L: [], faces: [], given: [], here: false }, ids = L => uniq(L.map(x => x.hole).filter(Boolean)), check = (kind, tol, bends = [], L = [], M = []) => ({ kind, tol, n: bends.length, bends, holes: ids(L), mates: ids(M), of: ['opening', 'edge', 'flat'].find(k => [...L, ...M].some(x => x.kind === k)) || null });
  // the same question asked by several features is asked once, for all of them
  const merge = C => { const M = new Map(); for (const c of C) { const k = `${c.kind}|${c.n}|${c.of}`, m = M.get(k); if (m) Object.assign(m, { tol: Math.min(m.tol, c.tol), bends: uniq([...m.bends, ...c.bends]), holes: uniq([...m.holes, ...c.holes]), mates: uniq([...m.mates, ...c.mates]) }); else M.set(k, { ...c }); } return [...M.values()]; };

  // ---- sizes, distances and angles ----
  for (const d of pmi.dims) {
    const [P, Q = NONE] = d.on.map(at); if (!P || !(P.here || Q.here)) continue; if (d.lo == null || d.exact || d.aside) { plain++; continue; }
    const unit = d.what === 'angle' ? '°' : 'mm', half = (d.up - d.lo) / 2, mid = Math.abs(d.up + d.lo) < 1e-6, rad = /radius/.test(d.name), dia = /diameter/.test(d.name), all = [...P.L, ...Q.L], is = k => all.length > 0 && all.every(x => x.kind === k), flats = is('flat') && uniq(all.map(x => x.on)).length === 1; let [A, B] = [P.L, Q.L], checks = [], why = null, now = null;
    if (d.what === 'size' && !rad && !dia && !flats) [A, B] = sidesOf(A) || [A, B]; // a width between two faces
    const one = is('opening') && (!B.length || (A.length === B.length && A.every(a => B.some(b => b.key === a.key)))); // the size of one opening, or of a pattern
    if (!whole) why = NOT.cup;
    else if (P.sunk && (Q === NONE || Q.sunk)) why = NOT.sunk;
    else if (d.what === 'angle') { const a = A.find(x => x.kind === 'flat'), b = B.find(x => x.kind === 'flat'), L = a && b ? between(an, a, b) : A.filter(x => x.kind === 'bend').map(x => x.bend); if (L.length) checks = [check('angle', half / L.length, L)]; else why = all.some(x => x.kind === 'edge') ? NOT.cutangle : NOT.lost; }
    else if (flats) { why = NOT.thickness; now = an.t; }
    else if (one) { if (all.every(x => x.formed)) why = NOT.formed; else checks = [check('hole', half * (rad ? 2 : 1), [], A)]; const R = P.given.map(i => F[i]); if ((rad || dia) && R.length && R.every(q => q.kind === 'cyl' && Math.abs(q.r - R[0].r) < 1e-6)) now = R[0].r * (dia ? 2 : 1); }
    else if (B.length) {
      const T = A.flatMap(a => B.map(b => ({ a, b, w: wayOf(an, a, b, d.value) }))).filter(x => !x.w.turned && x.w.now != null).sort((x, y) => Math.abs(x.w.now - d.value) - Math.abs(y.w.now - d.value))[0], k = T && pairOf(T.a, T.b, T.w.bends.length);
      if (k) { checks = [check(k, half, T.w.bends, [T.a], [T.b])]; now = asDrawn(T, d.value); } else why = NOT.lost;
    } else if (A.some(x => x.kind === 'bend')) why = NOT.radius; else if (is('edge')) checks = [check(rad || dia ? 'hole' : 'hole-edge', half * (rad ? 2 : 1), [], A)]; else why = NOT.lost;
    const angle = checks[0] && checks[0].kind === 'angle' ? checks[0] : null, at1 = angle ? `at bend ${list(angle.bends.map(b => b + 1))}` : '', sign = x => `${x > 0 ? '+' : ''}${fine(x)}`, who = flats ? 'the sheet' : why === NOT.sunk ? sinkOf(all) : A.length ? namesOf(A) : rad ? 'a radius' : dia ? 'a diameter' : d.what === 'angle' ? 'an angle' : 'a size', two = B.length && !one && !flats && why !== NOT.sunk ? namesOf(B) : null, pm = d.fit || plusMinus(half, unit);
    const x = { id: `d${d.id}`, name: angle ? `Angle ${at1}` : cap(two ? `${who} to ${two}` : who), text: `${dia ? 'Ø' : rad ? 'R ' : ''}${f(d.value, 2)} ${d.fit || (mid ? plusMinus(d.up, unit) : `${sign(d.up)} / ${sign(d.lo)}${unit === '°' ? '°' : ' mm'}`)}`, short: `${pm} ${angle ? at1 : two ? `from ${who} to ${two}` : `on ${who}`}`, unit, zone: false, round: false, value: +half.toFixed(5), checks, why, faces: uniq([...P.faces, ...Q.faces]), holes: ids(all),
      note: !checks.length ? '' : d.fit ? `${d.fit} is a band of ${f(2 * half, 3)} mm here.` : !mid ? `The tool aims at the middle, so it counts as ${plusMinus(half, unit)}.` : angle && angle.n > 1 ? `${angle.n} bends share it, ${plusMinus(angle.tol, unit)} each.` : '' };
    out.push(x); if (now != null && Math.abs(now - d.value) > Math.max(Math.abs(d.lo), Math.abs(d.up)) + 0.02) off.push({ id: x.id, name: x.name, says: d.value, now, dia, faces: x.faces, holes: x.holes });
  }

  // ---- tolerances of form, direction and place ----
  const tall = (x, b) => { const n = V.cross(x.n, an.bends[b].axis.d), S = F[x.face].pts.map(p => V.dot(p, n)); return Math.max(...S) - Math.min(...S); }, span = x => { const p = base.facePolys.get(x.on), r = p && G.minRect(p.pts); return r ? Math.max(r.w, r.h) : 100; };
  for (const d of pmi.forms) {
    const P = at({ faces: d.on.flatMap(p => p.faces), edges: d.on.flatMap(p => p.edges), all: d.on.some(p => p.all) }); if (!P.here) continue;
    const D = d.datums.map(q => ({ ...at(q), letter: q.letter })), A = P.all ? [...own.values()].filter(x => !x.back) : P.L, of = k => A.filter(x => x.kind === k), H = of('opening'), E = of('edge'), S = of('flat'), w = d.value, profile = /profile/.test(d.what), round = d.round || (d.what === 'position' && H.length > 0 && H.every(x => /^Hole/.test(x.label))), half = round ? w / (2 * Math.SQRT2) : w / 2, sides = `Half the zone to each side, so ${plusMinus(half, 'mm')}.`; let checks = [], why = null, note = '';
    const even = () => { const L = d.per || Math.max(100, ...S.map(span)); if (Math.abs(L - 100) > 0.5) note = `${f(w, 2)} mm over ${f(L, 0)} mm is ${f(w * 100 / L, 2)} mm over 100 mm.`; return [check('flat', w * 100 / L)]; };
    // To every datum that says where the feature lies. A face the hole stands square on says only how it stands.
    // Without a datum, two flat faces are compared with each other.
    const pair = (a, b) => { const q = wayOf(an, a, b), k = a.key === b.key || q.turned || (a.kind === 'opening' && b.kind === 'flat' && a.n && same(a.n, b.n)) ? null : pairOf(a, b, q.bends.length); return k ? [check(k, half, q.bends, [a], [b])] : []; }, refs = D.length ? D.flatMap(q => q.L) : profile ? S.slice(0, 1) : [], place = L => L.flatMap(a => refs.flatMap(b => pair(a, b)));
    // how far a flange may lean, from the zone over its height
    const lean = L => { const b = refs.find(x => x.kind === 'flat'); return b ? L.flatMap(a => { const n = between(an, a, b); if (!n.length) return []; const h = tall(a, n[0]), g = Math.atan((profile ? w / 2 : w) / Math.max(h, 1)) * DEG; note = `${f(w, 2)} mm over the ${f(h, 0)} mm of the flange is ${plusMinus(g, '°')}.${n.length > 1 ? ` ${n.length} bends share it, ${plusMinus(g / n.length, '°')} each.` : ''}`; return [check('angle', g / n.length, n)]; }) : []; };
    if (!whole) why = NOT.cup; else if (P.sunk) why = NOT.sunk;
    else if (d.what === 'flatness' && S.length) checks = even();
    else if (ROUND.includes(d.what) && H.length + E.length) { checks = [check('hole', w, [], [...H, ...E])]; note = 'One punch makes it, so it is as round as its size is close.'; }
    else if (PLACED.includes(d.what) && H.length + E.length) { checks = place([...H, ...E]); if (!checks.length) checks = H.slice(1).flatMap(b => pair(b, H[0])); if (!checks.length) why = NOT.datum; else note = round ? `A round zone of Ø${f(w, 2)} mm lets it be off by ${plusMinus(half, 'mm')} both ways at once.${d.mods.includes('maximum material requirement') ? ' What a larger hole gives back is not counted.' : ''}` : sides; }
    else if (TURNED.includes(d.what)) { checks = lean(S); if (!checks.length) why = H.length ? NOT.upright : E.length ? NOT.square : NOT.none; }
    else if (profile && A.length) { checks = [...lean(S), ...place([...S, ...E, ...H]), ...(E.length ? [check('hole-edge', half, [], E)] : []), ...(H.length ? [check('hole', half, [], H)] : [])]; if (!checks.length && S.length) checks = even(); if (!checks.length) why = NOT.none; else note = note || sides; }
    else why = A.length ? NOT.none : NOT.lost;
    const what = cap(d.what.replace('surface profile', 'profile').replace('circular ', '')), who = P.all ? 'the whole part' : why === NOT.sunk ? sinkOf(A) : A.length ? namesOf(A) : 'a feature', letters = uniq(D.map(q => q.letter).filter(Boolean)), zone = `${round ? 'Ø' : ''}${f(w, 3)} mm`;
    out.push({ id: `g${d.id}`, name: `${what} of ${who}`, text: `${zone}${letters.length ? ` to ${list(letters)}` : ''}${d.per ? ` in every ${f(d.per, 0)} mm` : ''}`, short: `${what} ${zone} of ${who}`, unit: 'mm', zone: true, round, value: +w.toFixed(5), checks: merge(checks), why, note, faces: P.faces, holes: ids(H) });
  }
  return { list: out, off, plain, drawn: pmi.drawn };
}
