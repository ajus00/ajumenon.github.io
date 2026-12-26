// Axisymmetric drawn parts (cups, flanged cups): blank size, draw radii, holes and the draw plan.
import { V } from './step.js';
import * as Mt from './materials.js';
import { figure as fmt } from './words.js';
import { asked, from, lim } from './limits.js';

const TAU = Math.PI * 2;
const newellLen = P => { let x = 0, y = 0, z = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; x += (a[1] - b[1]) * (a[2] + b[2]); y += (a[2] - b[2]) * (a[0] + b[0]); z += (a[0] - b[0]) * (a[1] + b[1]); } return Math.hypot(x, y, z) / 2; };

// The closed runs of cut edges in one loop. A round wall has a seam, and a hole that sits on it shares its loop with the
// seam, so the runs are put together edge by edge.
function cutRuns(f, L, faces) {
  const E = [...new Set(L.edges.map(oe => oe.e))].filter(e => e.faces.some(x => x.f !== f.idx) && e.faces.every(x => x.f === f.idx || !faces[x.f].skin)), out = [];
  if (E.length && E.length === L.edges.length) return L.pts.length < 3 ? [] : [{ edges: E, pts: L.pts }];
  while (E.length) {
    const e = E.pop(), run = [e], pts = e.pts.slice(); let end = e.v1;
    while (end !== e.v0) { const k = E.findIndex(x => x.v0 === end || x.v1 === end); if (k < 0) break; const [x] = E.splice(k, 1), fwd = x.v0 === end; run.push(x); pts.push(...(fwd ? x.pts : x.pts.slice().reverse()).slice(1)); end = fwd ? x.v1 : x.v0; }
    if (end === e.v0 && pts.length > 3) out.push({ edges: run, pts: pts.slice(0, -1) });
  }
  return out;
}

export function drawSetup(an, mat, over = {}) {
  const walls = an.drawnWalls || []; if (!walls.length) return null;
  const t = over.t || an.t;
  const wall = walls.slice().sort((a, b) => b.d * b.h - a.d * a.h)[0];
  const ax = wall.axis; const d = wall.d;
  const ex = V.perp(ax.d), ey = V.cross(ax.d, ex); // a fixed zero direction, so holes keep their angle
  const radial = p => { const q = V.sub(p, ax.o); const z = V.dot(q, ax.d); return { rho: V.len(V.sub(q, V.mul(ax.d, z))), z, phi: Math.atan2(V.dot(q, ey), V.dot(q, ex)) }; };
  const faces = an.faces;
  // mid-surface area: mean of the two skins (hole areas added back below)
  const skinA = faces.filter(f => f.skin && f.side === an.sideA), skinB = faces.filter(f => f.skin && f.side !== an.sideA);
  const area = fs => fs.reduce((s, f) => s + (f.area || 0), 0);
  let Amid = (area(skinA) + area(skinB)) / 2;
  // corner radii from tori (punch side: torus inside the wall radius; die side: outside)
  let punchR = null, dieR = null; const zone = { wall: [], punch: [], die: [], flange: [], bottom: [] };
  for (const f of faces) if (f.skin && f.kind === 'torus') {
    const tr = f.fit; const inner = tr.r - t / 2 > 0 ? tr.r : tr.r; // minor radius of this skin
    const mid = tr.R < d / 2 ? 'punch' : 'die'; zone[mid].push(f.idx);
    if (mid === 'punch') punchR = punchR == null ? inner : Math.min(punchR, inner); else dieR = dieR == null ? inner : Math.min(dieR, inner);
  }
  // cut boundaries on side A: closed runs of edges that end at a wall of the sheet
  const loops = [];
  for (const f of skinA) for (const L of f.loops) for (const E of cutRuns(f, L, faces)) {
    const c = E.pts.reduce((s, p) => V.add(s, p), [0, 0, 0]).map(x => x / E.pts.length);
    const rc = radial(c); const rr = E.pts.map(p => radial(p).rho); const per = E.pts.reduce((s, p, i) => s + V.dist(p, E.pts[(i + 1) % E.pts.length]), 0);
    const g = E.edges.map(e => e.curve), whole = f.kind === 'plane' && g.every(q => q && q.type === 'circle' && Math.abs(q.r - g[0].r) < 1e-4 && V.dist(q.ax.o, g[0].ax.o) < 1e-3) ? g[0].r : null; // a true circle: its radius, not the points along it
    loops.push({ face: f, edges: E.edges, c, r: whole, rho: rc.rho, phi: rc.phi, z: rc.z, rMean: rr.reduce((s, x) => s + x, 0) / rr.length, rMax: Math.max(...rr), per: whole ? 2 * Math.PI * whole : per, A: whole ? Math.PI * whole * whole : f.kind === 'plane' ? newellLen(E.pts) : (per / Math.PI) ** 2 * Math.PI / 4 });
  }
  const centred = loops.filter(l => l.rho < 0.1 * d);
  const trim = centred.sort((a, b) => b.rMean - a.rMean)[0] || null;
  const holes = loops.filter(l => l !== trim).map((l, i) => {
    const dh = l.per / Math.PI; // equivalent diameter
    const loc = l.face.kind === 'plane' ? (l.rho > d / 2 ? 'flange' : 'bottom') : 'wall';
    Amid += l.A; // pierced after drawing: the blank is solid there
    return { id: 'd' + i, loc, d: dh, rho: l.rho, phi: l.phi, z: l.z, face: l.face.idx, wallFaces: [...new Set(l.edges.flatMap(e => e.faces.map(x => x.f)).filter(x => !faces[x].skin))] };
  });
  // flange: planar side-A face outside the wall
  const flangeFace = skinA.filter(f => f.kind === 'plane' && Math.abs(Math.abs(V.dot(f.n, ax.d)) - 1) < 1e-3).map(f => ({ f, r: f.loops.flatMap(L => L.pts).map(p => radial(p).rho) })).filter(x => Math.min(...x.r) > d / 2 - 1e-6).sort((a, b) => Math.max(...b.r) - Math.max(...a.r))[0] || null;
  const bottomFace = skinA.filter(f => f.kind === 'plane' && Math.abs(Math.abs(V.dot(f.n, ax.d)) - 1) < 1e-3).map(f => ({ f, r: f.loops.flatMap(L => L.pts).map(p => radial(p).rho) })).filter(x => Math.max(...x.r) < d / 2 + 1e-6).sort((a, b) => Math.max(...b.r) - Math.max(...a.r))[0] || null;
  for (const f of faces) if (f.skin) { if (f.kind === 'cyl' && Math.abs(Math.abs(V.dot(f.axis.d, ax.d)) - 1) < 1e-3 && Math.abs(f.r - d / 2) < 1.6 * t) zone.wall.push(f.idx); else if (f.kind === 'plane' && Math.abs(Math.abs(V.dot(f.n, ax.d)) - 1) < 1e-3) { const r = f.loops.flatMap(L => L.pts).map(p => radial(p).rho); if (Math.max(...r) < d / 2 + 1e-6) zone.bottom.push(f.idx); else if (Math.min(...r) > d / 2 - 1.5 * t) zone.flange.push(f.idx); } }
  const flangeD = flangeFace ? 2 * Math.max(...flangeFace.r) : null;
  const flangeIn = flangeFace ? Math.min(...flangeFace.r) : null; // start of the die radius on the flange
  const bottomOut = bottomFace ? Math.max(...bottomFace.r) : null; // start of the punch radius on the bottom
  const floor = bottomFace || flangeFace, low = floor ? radial(floor.f.loops[0].pts[0]).z : 0;
  for (const h of holes) {
    h.up = Math.abs(h.z - low); // above the flat bottom
    if (h.loc === 'flange' && flangeIn != null) { h.toRadius = h.rho - h.d / 2 - flangeIn; h.toEdge = flangeD / 2 - (h.rho + h.d / 2); }
    if (h.loc === 'bottom' && bottomOut != null) { h.toRadius = bottomOut - (h.rho + h.d / 2); h.toEdge = null; }
  }
  // radii changed in the app (one-click fixes) override the model's radii
  const punchR0 = punchR, dieR0 = dieR;
  if (over.punchR != null) { if (punchR0 != null) for (const h of holes) if (h.loc === 'bottom' && h.toRadius != null) h.toRadius -= over.punchR - punchR0; punchR = over.punchR; }
  if (over.dieR != null) { if (dieR0 != null) for (const h of holes) if (h.loc === 'flange' && h.toRadius != null) h.toRadius -= over.dieR - dieR0; dieR = over.dieR; }
  const D0 = Math.sqrt(4 * Amid / Math.PI);
  // earing (planar anisotropy): ear height grows with the radial draw-in of the blank edge
  const { rbar, dr } = Mt.anisotropy(mat);
  const Dout = (flangeD || d + 2 * t);
  const earH = Db => Math.abs(dr) < 0.1 ? 0 : 0.25 * Math.abs(dr) * Math.max(0, (Db - Dout) / 2);
  const blankOf = D => { const size = trim => Math.ceil((D + 2 * trim) * 2 - 1e-6) / 2; let trim = Math.max(2 * t, 0.025 * D), B = size(trim); if (earH(B) + 0.5 > trim) { trim = earH(B) + 0.5; B = size(trim); } return [trim, B]; };
  const [trimAllow, Dblank] = blankOf(D0); // trimAllow: per side, for ears and an uneven rim
  const plan = Mt.drawPlan(mat, t, Dblank, d);
  // how many millimetres lower the cup has to be to save a draw: each takes 4·d from the square of the blank diameter
  let lower = null; if (plan.stages.length > 1) for (let by = 1; by < wall.h && lower == null; by++) if (Mt.drawPlan(mat, t, blankOf(Math.sqrt(D0 * D0 - 4 * d * by))[1], d).stages.length < plan.stages.length) lower = by;
  // height of the shell (axial extent of side-A skin)
  let zmin = Infinity, zmax = -Infinity; for (const f of skinA) for (const L of f.loops) for (const p of L.pts) { const z = radial(p).z; zmin = Math.min(zmin, z); zmax = Math.max(zmax, z); }
  const H = zmax - zmin;
  // thinning estimate at the punch radius and earing (planar anisotropy)
  const thin = thinning(plan, t, punchR);
  const earing = Math.abs(dr) < 0.1 ? null : { pos: dr > 0 ? '0° and 90° to rolling' : '45° to rolling', h: earH(Dblank) };
  return { zone, t, axis: ax, d, h: wall.h, H, lower, punchR, dieR, punchR0, dieR0, flangeD, D0, Dblank, trimAllow, holes, thin, rbar, dr, earing, wallStrain: Math.log(d / Dblank), ...plan };
}

// How much thinner the sheet gets in the bottom corner: more near the limit of the first draw, and more at a radius below 4 t.
const sharper = (t, R) => 1 + 0.3 * Math.max(0, (4 * t - (R ?? 4 * t)) / (4 * t));
const thinning = (plan, t, R) => (0.06 + 0.14 * Math.pow(Math.min(1.2, (plan.stages.length ? plan.stages[0].beta : 1) / plan.b1), 3)) * sharper(t, R);
const SAFE = 0.1; // stretch that is kept between the corner and the forming limit
// what that means for this cup in a grade: thinner, longer, and how far that is from splitting
function corner(dr, m, t, R) { const thin = thinning(Mt.drawPlan(m, t, dr.Dblank, dr.d), t, R), z = Mt.flcZone(m, t, -Math.log(1 - thin), 0); return { thin, e: thin / (1 - thin), lim: Mt.flc0(m, t), zone: z.zone, margin: z.margin }; }
// the draws it takes when the first one is small enough to keep that distance
function gentler(dr, m, t, R) {
  const e = Mt.flc0(m, t) - SAFE, share = Math.cbrt((e / (1 + e) / sharper(t, R) - 0.06) / 0.14); if (!(share > 0.5)) return null;
  const S = Mt.drawPlan(m, t, dr.Dblank, dr.d, Math.min(share, 0.94)).stages; return S.length > dr.stages.length && S.length <= 5 ? S : null;
}

// design object for a drawn part: the flat blank is a disc
export function drawnDesign(an, dr) {
  const n = 120, r = dr.Dblank / 2; const pts = []; for (let i = 0; i < n; i++) { const a = TAU * i / n; pts.push([r * Math.cos(a), r * Math.sin(a)]); }
  return { t: dr.t || an.t, bends: [], features: [], drill: new Set(), after: [], subtree: new Map(), outer: [{ pts, tags: pts.map(() => -1), segs: [] }], inner: [], facePolys: new Map(), an, pafm: new Set(dr.holes.map(h => h.id)), reliefs: [], matId: null, tNew: null, drawn: true };
}

// the place of a number on the wall, the flange or a radius of a cup. ring: how far around the axis it sits from the side the
// viewer looks at, in degrees
const TURN = { wall: -20, punch: 15, die: 40, flange: -50, bottom: 0 };
export const onCup = (dr, z) => (dr.zone && dr.zone[z] && dr.zone[z].length ? { faces3: dr.zone[z], ring: TURN[z], axis: dr.axis } : undefined);
// test, tests: where the rules that passed are written down, see runChecks
export function drawChecks(dr, ctx, push, SRC, test, tests) {
  const t = ctx.t, mat = ctx.mat, dMin = Mt.minPunchDia(mat, t), half = x => Math.ceil(x * 2 - 1e-6) / 2;
  const rule = (code, name, v, need, text, atMost = false) => { test(code, v, need, null, atMost); const q = tests.get(code); q.name = name; if (text && q.v === v) q.text = text; };
  for (const h of dr.holes) { rule('hole-small', 'Smallest opening', h.d, Math.max(dMin, t)); if (h.toRadius != null) rule('hole-bend', 'Openings to the radii', h.toRadius, 2 * t); if (h.toEdge != null) rule('hole-edge', 'Openings to the edge', h.toEdge, lim('holeEdge').better * t); }
  for (const s of dr.stages) rule('draw-ratio', 'Draw ratio of every draw', s.beta, s.lim, `${dr.stages.length > 1 ? 'the closest draw' : 'it'} uses ${fmt(s.beta, 2)} of ${fmt(s.lim, 2)}`, true);
  if (dr.punchR != null) rule('draw-radius', 'Radius at the bottom', dr.punchR, 4 * t); if (dr.dieR != null) rule('draw-radius-die', 'Radius under the flange', dr.dieR, 5 * t); rule('draw-wrinkle', 'Blank thickness against its diameter', dr.relT, 1.5, `${fmt(dr.relT, 2)} %, at least 1.5 %`);
  for (const h of dr.holes) {
    const lab = `Hole Ø${fmt(h.d, 2)} in the ${h.loc}`, where = { hole: h.id, faces3: h.wallFaces };
    if (h.d < Math.max(dMin, t)) push({ code: 'hole-small', sev: h.d < dMin ? 'major' : 'minor', title: `${lab} is very small`, because: h.d < dMin ? 'The punch for it would break.' : 'A punch thinner than the sheet wears out fast.', detail: `The smallest hole a punch survives in ${fmt(t, 2)} mm ${mat.short} is about Ø${fmt(Math.max(dMin, t), 2)}.`, cad: { what: 'Diameter', now: h.d, need: Math.max(dMin, t) }, src: SRC.holeDia, where });
    if (h.toRadius != null && h.toRadius < 2 * t) push({ code: 'hole-bend', sev: h.toRadius < t ? 'major' : 'minor', title: `${lab} is ${fmt(h.toRadius, 2)} mm from the ${h.loc === 'flange' ? 'upper' : 'bottom'} radius`, because: 'The metal beside a drawn radius still moves when it is pressed to size, and pulls the hole out of round.', detail: `Keep 2 t = ${fmt(2 * t)} mm, or pierce the hole after the last hit.`, cad: { what: 'Edge of the hole to the start of the radius', now: h.toRadius, need: 2 * t }, src: SRC.holeBend, where });
    const E = lim('holeEdge'), rim = E.better * t; if (h.toEdge != null && h.toEdge < rim) push({ code: 'hole-edge', sev: h.toEdge < E.must * t ? 'major' : 'minor', title: `${lab} is ${fmt(h.toEdge, 2)} mm from the edge of the flange`, because: 'The narrow strip beside the hole bulges outwards.', detail: `Keep ${fmt(E.better, 2)} t = ${fmt(rim)} mm.${E.own ? ` ${asked('holeEdge')}` : ''}`, cad: { what: 'Edge of the hole to the edge of the flange', now: h.toEdge, need: rim }, src: from('holeEdge', SRC.holeEdge), where });
    if (h.loc === 'wall') push({ code: 'hole-wall', sev: 'info', add: 'cam', title: `${lab} is pierced from the side`, because: 'The press only moves up and down, so a cam turns the stroke sideways.', detail: 'It is made after drawing. The price includes the cam.', src: SRC.cam, where });
  }
  const at = z => onCup(dr, z), n = dr.stages.length, why = `Blank Ø${fmt(dr.Dblank)} mm to a Ø${fmt(dr.d)} mm cup is a draw ratio of ${fmt(dr.beta, 2)}. In ${mat.short} at d/t = ${fmt(dr.d / t, 0)} one draw manages ${fmt(dr.one, 2)}, a redraw ${fmt(dr.bn, 2)}.`;
  if (n > 1) push({ code: 'draw-stages', sev: n > 3 ? 'major' : 'minor', add: 'draws', title: `This cup needs ${n} draws`, because: 'In one draw the bottom would tear off.', detail: `${why} Plan: ${dr.stages.map(q => `Ø${fmt(q.to)}`).join(', then ')}. Every draw is one more station. ${dr.lower ? `A cup ${dr.lower} mm lower takes ${n > 2 ? `${n - 1} draws` : 'one draw'}.` : 'A wider cup needs fewer.'}`, src: SRC.draw, where: at('wall') });
  else push({ code: 'draw-one', sev: 'info', title: 'One draw is enough', because: `It uses ${fmt(100 * (dr.beta - 1) / (dr.one - 1), 0)} % of what one draw manages.`, detail: why, src: SRC.draw, where: at('wall') });
  if (dr.relT < 1.5) { const thinBlank = dr.relT < 0.5; push({ code: 'draw-wrinkle', sev: thinBlank ? 'ask' : 'info', add: 'holder', ...(thinBlank ? { ask: `Can you draw a blank of Ø${fmt(dr.Dblank)} × ${fmt(t, 2)} mm without wrinkles?` } : {}), title: `Thin blank: ${fmt(dr.relT, 2)} % of its diameter`, because: 'The rim is squeezed while it moves inwards, and a thin one folds into wrinkles.', detail: `A blank holder presses on it with about ${fmt(dr.pBH, 1)} MPa, ${fmt(dr.BHF / 1000, 0)} kN in the first draw (Siebel).${thinBlank ? ` Below 0.5 % that alone is often not enough: tooling may need draw beads, or a press that controls this force during the stroke. Neither is in the price. From ${fmt(Math.ceil(0.05 * dr.Dblank - 0.01) / 10)} mm sheet on, or with a blank below Ø${fmt(t / 0.005, 0)} mm, the usual holder does it.` : ''}`, src: SRC.wrinkle, where: at('flange') || at('wall') }); }
  const pc = x => fmt(100 * x, 0), R4 = half(4 * t), tight = dr.punchR != null && dr.punchR < 4 * t - 1e-6, now = corner(dr, mat, t, dr.punchR), then = tight ? corner(dr, mat, t, R4) : now, cured = now.zone !== 'safe' && then.zone === 'safe', splits = now.zone === 'fail' && then.zone !== 'fail';
  if (tight) push({ code: 'draw-radius', sev: splits ? 'critical' : cured || dr.punchR < 2 * t ? 'major' : 'minor', add: 'restrike', title: `Bottom radius ${fmt(dr.punchR)} mm is tight`, because: 'The bottom corner carries the whole pulling force. That is where cups tear.', detail: `The sheet is stretched by about ${pc(now.e)} % there, and ${mat.short} splits from ${pc(now.lim)} %. With ${fmt(R4)} mm it is ${pc(then.e)} %. Drawn with 4 t or more, then pressed to size in one more hit. From ${fmt(R4)} mm on that hit is not needed.`, cad: { what: 'Inside radius at the bottom', now: dr.punchR, need: R4 }, src: SRC.punchRadius, where: at('punch'), fixes: [{ label: `Bottom radius ${fmt(R4)} mm`, opt: !cured && !splits && dr.punchR >= 2 * t, mod: { type: 'drawR', which: 'punch', R: R4 } }] });
  if (dr.dieR != null && dr.dieR < 5 * t - 1e-6) push({ code: 'draw-radius-die', sev: dr.dieR < 3 * t ? 'major' : 'minor', add: 'restrike', title: `Upper radius ${fmt(dr.dieR)} mm is tight`, because: 'The sheet is pulled over this edge. A sharp one holds it back until the wall tears.', detail: `Drawn with 5 t or more, then pressed to size in one more hit. From ${fmt(half(5 * t))} mm on that hit is not needed.`, cad: { what: 'Radius under the flange', now: dr.dieR, need: half(5 * t) }, src: SRC.dieRadius, where: at('die'), fixes: [{ label: `Upper radius ${fmt(half(5 * t))} mm`, opt: dr.dieR >= 3 * t, mod: { type: 'drawR', which: 'die', R: half(5 * t) } }] });
  if (dr.earing) push({ code: 'earing', sev: 'info', title: 'The rim comes out wavy', because: `Rolled sheet stretches differently along and across its grain (Δr = ${fmt(dr.dr, 2)}), which gives four ears.`, detail: `About ${fmt(dr.earing.h)} mm high, ${dr.dr > 0 ? 'along and across the rolling direction' : 'at 45° to it'}. The blank carries ${fmt(dr.trimAllow)} mm a side to cut them off.`, src: SRC.earing, where: at('flange') || at('wall') });
  rule('draw-thin', 'Thinning at the bottom corner', now.e, now.zone === 'safe' ? Math.max(now.lim, now.e) : now.e * 0.99, `about ${pc(now.thin)} % thinner, which is ${pc(now.e)} % stretch; this grade splits from ${pc(now.lim)} %`, true);
  // the larger radius does not solve it: another grade of the same family, or a smaller first draw
  if (then.zone !== 'safe') {
    const R = tight ? R4 : dr.punchR, fits = m => !m.range || (t >= m.range[0] - 1e-6 && t <= m.range[1] + 1e-6), close = then.margin < SAFE / 2;
    const g = Mt.allMaterials().find(m => m.group === mat.group && m !== mat && m.Rp >= 0.6 * mat.Rp && (m.cor || 0) >= (mat.cor || 0) && fits(m) && corner(dr, m, t, R).zone === 'safe'), S = gentler(dr, mat, t, R);
    push({
      code: 'draw-thin', sev: then.zone === 'fail' ? 'critical' : close ? 'ask' : 'minor', ...(then.zone !== 'fail' && close ? { ask: `Can you plan the draws so that the bottom corner gets less than ${pc(then.thin)} % thinner?` } : {}),
      title: `The bottom corner gets about ${pc(then.thin)} % thinner`, because: then.zone === 'fail' ? 'The sheet splits there.' : 'That is close to the point where the sheet splits.',
      detail: `${tight ? `That is with ${fmt(R4)} mm radius. ` : ''}${pc(then.thin)} % thinner means ${pc(then.e)} % longer, because the volume stays the same. ${mat.short} splits from ${pc(then.lim)} % stretch in that corner (FLC0), and good practice stays 10 % below that.${S ? ` A first draw to Ø${fmt(S[0].to)} instead of Ø${fmt(dr.stages[0].to)} mm keeps that distance. The cup then takes ${S.length} draws instead of ${n > 1 ? n : 'one'}.` : ''}`,
      src: SRC.flc, where: at('punch'), fixes: g ? [{ label: `${g.short} instead of ${mat.short}`, note: `It splits from ${pc(Mt.flc0(g, t))} % stretch${g.Rp < mat.Rp * 0.98 ? `, but it is softer: it yields at ${g.Rp} instead of ${mat.Rp} MPa` : ''}`, opt: true, grade: g.id }] : [],
    });
  }
}
