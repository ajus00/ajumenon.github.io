// What the new version of a part means for the die of the old one. The new version is laid into that die first: the same
// layout and pitch, and every tool in the station it has now, wherever that still works. Then both strips are compared
// tool by tool: which punches stay, where steel is missing, and what the change costs before the design, before heat
// treatment and after the steel is cut.
import { G } from './geom2d.js';
import { cutsOf, gapOf, move } from './stations.js';
import { typeName, turned } from './layout.js';
import { evaluate, planTooling } from './pipeline.js';
import { PRICES, toolPrice, tryShare } from './cost.js';
import { holeLabel } from './checks.js';
import { cash, roughly } from './money.js';
import { clearance, fmtN as f, LIFT } from './tooling.js';
import { difference, union } from './loops.js';
import { lim } from './limits.js';
import { cap, low } from './explain.js';

const D2R = Math.PI / 180, sum = L => L.reduce((s, v) => s + v, 0), sub2 = (a, b) => [a[0] - b[0], a[1] - b[1]], back = M => new Map([...(M || [])].map(([a, b]) => [b, a]));
const list = L => (L.length < 2 ? L.join('') : `${L.slice(0, -1).join(', ')} and ${L[L.length - 1]}`), many = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
// 1, 2, 3 and 6 as "1 to 3 and 6"; two in a row stay "1 and 2"
export const runs = L => { const R = []; for (const x of L) { const r = R[R.length - 1]; if (r && r[1] === x - 1) r[1] = x; else R.push([x, x]); } return list(R.flatMap(([a, b]) => (b - a > 1 ? [`${a} to ${b}`] : b > a ? [a, b] : [a]))); };

// ---------- the new version in the old die ----------
// how planStrip has to lay the new part so that it runs in the die of the old one
export function sameLayout(cmp, LA) {
  if (!LA || !LA.win) return null; const w = LA.win, D = w.detail;
  const key = [D.p, D.N, D.lift, ...D.ops.map(o => `${o.kind}${o.st}${(o.polys[0] ? G.centroid(o.polys[0]) : []).map(v => Math.round(v * 100))}`), [...cmp.holes].join(), [...cmp.bends].join(), [...cmp.features].join()].join('|');
  return { type: w.type, die: { p: D.p, lift: D.lift, key, spin: cmp.spin, sits: part => sits(cmp, LA, part), match: ops => sameJob(cmp, D, ops), lies: (part, deg, half) => liesIn(cmp, LA, part, deg, half) } };
}
// what both versions have, as pairs [old, new]
const both = (M, L, K) => [...(M || [])].map(([i, j]) => [L.find(x => x.id === i), K.find(x => x.id === j)]).filter(([x, y]) => x && y), middle = b => [b.p[0] + b.dir[0] * b.len / 2 + b.u[0] * b.BA / 2, b.p[1] + b.dir[1] * b.len / 2 + b.u[1] * b.BA / 2];
// the shift that puts the new flat pattern (TB) over the old one (TA), and how much agrees on it: holes and bends that both
// have count most, a pilot hole more than another one, corners of the outline least
function shiftOf(cmp, LA, TA, part, TB) {
  const old = LA.part, votes = new Map(), pins = LA.win.detail.pilots, corners = (P, T) => { const L = P.filter((p, i) => { const a = P[(i || P.length) - 1], b = P[(i + 1) % P.length]; return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 0.1 * Math.hypot(...sub2(p, a)) * Math.hypot(...sub2(b, p)); }); return L.filter((_, i) => i % Math.ceil(L.length / 40) === 0).map(T.pt); };
  const vote = (p, q, n) => { const d = sub2(q, p), k = d.map(x => Math.round(x * 20)).join(), v = votes.get(k) || { n: 0, d }; v.n += n; votes.set(k, v); };
  for (const [p, q] of both(cmp.holes, old.holes, part.holes)) vote(TA.pt(p.c), TB.pt(q.c), pins.some(z => z.hole === p.id) ? 30 : 10); for (const [p, q] of both(cmp.bends, old.bends, part.bends)) vote(TA.pt(middle(p)), TB.pt(middle(q)), 10); for (const [p, q] of both(cmp.features, old.feats, part.feats)) if (p.c && q.c) vote(TA.pt(p.c), TB.pt(q.c), 5);
  const A = corners(old.outer, TA), B = corners(part.outer, TB); for (const p of A) for (const q of B) vote(p, q, 1); return [...votes.values()].sort((x, y) => y.n - x.n)[0] || { n: 0, d: [0, 0] };
}
// which side of the new part is up, and its angle: every bend and shape goes the way it goes in the old die, and as much as
// possible lies where the old die has it. The angles to try come from the bends, the holes and the long sides
function sits(cmp, LA, part) {
  const old = LA.part, TA = turned(old, LA.win.deg).T, H = both(cmp.holes, old.holes, part.holes), B = both(cmp.bends, old.bends, part.bends), ways = [...B, ...both(cmp.features, old.feats, part.feats)], side = G.minRect(old.outer).ang; let best = null;
  if (LA.draw) return { deg: 0, flip: part.flip };
  for (const flip of [part.flip, !part.flip]) {
    const same = ways.filter(([x, y]) => (x.up !== old.flip) === (y.up !== flip)).length, P = { ...part, flip }, T0 = turned(P, 0).T, turns = new Set(), arc = v => Math.atan2(v[1], v[0]), add = (u, v, k) => { for (let i = 0; i < k; i++) { let d = (arc(u) - arc(v)) / D2R + 360 / k * i; if (Math.abs(d - 2 * Math.round(d / 2)) < 0.02) d = 2 * Math.round(d / 2); turns.add(Math.round((((d % 360) + 360) % 360) * 1e4) / 1e4 % 360); } };
    for (const [x, y] of B) add(TA.vec(x.dir), T0.vec(y.dir), 2); for (const [x, y] of H.slice(1)) { const u = sub2(TA.pt(x.c), TA.pt(H[0][0].c)), v = sub2(T0.pt(y.c), T0.pt(H[0][1].c)); if (Math.hypot(...u) > 3 && Math.hypot(...v) > 3) add(u, v, 1); }
    const a = G.minRect(part.outer).ang; add(TA.vec([Math.cos(side), Math.sin(side)]), T0.vec([Math.cos(a), Math.sin(a)]), 4);
    for (const deg of turns) { const n = shiftOf(cmp, LA, TA, P, turned(P, deg).T).n + 100 * same; if (!best || n > best.n) best = { n, deg, flip }; }
  }
  return best;
}
// where the old die has the part and its tabs, seen from the new part. half: seen from the other edge of the strip
function liesIn(cmp, LA, part, deg, half = false) {
  const D = LA.win.detail, h = half ? 180 : 0, TA = turned(LA.part, LA.win.deg + h).T, s = shiftOf(cmp, LA, TA, part, turned(part, deg + h).T).d, c = LA.part.c0, put = T => (T && !T.none ? { ...T, x: T.x == null ? null : T.x + s[0], y: T.y + s[1] } : null);
  return { dx: D.parts[0].pt ? D.parts[0].pt(c)[0] - turned(LA.part, LA.win.deg).T.pt(c)[0] - s[0] : null, tab: put(LA.win.tab), tab2: put(LA.win.tab2) };
}
// the operation of the old strip that does the job of each one of the new strip: the same hole, bend or shape; cuts
// along the outline by their name and place
function sameJob(cmp, D, ops) {
  const hole = back(cmp.holes), bend = back(cmp.bends), feat = back(cmp.features), out = new Map(), used = new Set(), take = (o, q) => { if (q) { used.add(q); out.set(o, q); } }, near = (o, q) => Math.hypot(...sub2(G.centroid(o.polys[0]), G.centroid(q.polys[0]))), word = o => o.name.replace(/\d+/g, '');
  const hit = q => [!!q.restrike, !!q.close, !!q.flatten, !!q.joggle, q.items && q.items[0] ? q.items[0].from : 0].join(), pairs = [];
  for (const o of ops) {
    const L = D.ops.filter(q => !used.has(q) && (q.part ?? 0) === (o.part ?? 0));
    if (o.hole != null && !o.relief) take(o, hole.has(o.hole) ? L.find(q => q.hole === hole.get(o.hole)) : null);
    else if (o.pre != null) take(o, L.find(q => q.pre != null && q.pre === feat.get(o.pre)));
    else if (o.kind === 'shape') take(o, L.find(q => q.kind === 'shape' && (o.x.hole != null ? hole.has(o.x.hole) && q.x.hole === hole.get(o.x.hole) : q.feat === feat.get(o.feat))));
    else if (o.kind === 'form') { const ids = o.bends.map(b => bend.get(b)), S = L.filter(q => q.kind === 'form' && hit(q) === hit(o)).map(q => [q, q.bends.filter(b => ids.includes(b)).length]).filter(x => x[1]).sort((x, y) => y[1] - x[1]); if (S.length) take(o, S[0][0]); }
    else if (o.kind === 'draw') take(o, L.find(q => q.kind === 'draw' && !!q.strike === !!o.strike && q.i === o.i));
    else if (['pilot', 'cutoff', 'blank'].includes(o.kind)) take(o, L.find(q => q.kind === o.kind));
  }
  for (const o of ops) if (!out.has(o) && o.polys.length && (o.kind === 'notch' || o.relief)) for (const q of D.ops) if (!used.has(q) && q.polys.length && q.kind === o.kind && word(q) === word(o) && (q.part ?? 0) === (o.part ?? 0)) pairs.push([near(o, q), o, q]);
  for (const [, o, q] of pairs.sort((x, y) => x[0] - y[0])) if (!out.has(o) && !used.has(q)) take(o, q); return out;
}

// both dies, step by step, so that a page stays usable while it waits. old and now: { an, base }. set: the settings of the new
// version, locked: the locked holes of the old one, agreed: the changes that were agreed for it, pick: its layout, chosen by
// hand. free: the plan of the new version by itself. basis: what the old die was made for. 'drawn' is the old file as it is,
// 'agreed' the old file with the agreed changes. A part that cannot be made as drawn has no die, so then the agreed changes
// count anyway: 'needed'
export function* bothDies({ old, now, cmp, set, locked = [], agreed = [], basis = 'drawn', pick = null, free = null, draw = null }) {
  if (!cmp || !cmp.bends || cmp.same || cmp.alike < 0.15) return { die: null, why: cmp && cmp.same ? 'The two files hold the same part, so the die stays as it is.' : '' }; const plan = (v, s, lay) => { const r = evaluate(v.an, v.base, s); return r.ok && !r.stop ? planTooling(r, s, lay, draw) : null; };
  let LA = null, on = agreed.length ? basis : 'drawn'; if (on === 'drawn') { LA = plan(old, { ...set, locked, mods: [] }, pick); yield; if (!LA && agreed.length) on = 'needed'; } if (on !== 'drawn') { LA = plan(old, { ...set, locked, mods: agreed }, pick); yield; }
  const none = why => ({ die: null, basis: on, why }); if (!LA) return none(`The old version cannot be made ${on === 'drawn' ? 'as it was drawn' : 'yet, not even with the changes that were agreed'}, so there is no die to compare with.`); if (!LA.win) return none(`The old version has no progressive die: ${LA.fail}.`);
  const lay = sameLayout(cmp, LA), LB = plan(now, set, lay); yield; if (!LB) return none('The new version cannot be made as it is drawn. Its die is compared once that is settled.');
  const alone = free || plan(now, set, null); if (!free) yield; if (!LB.win && !(alone && alone.win)) return none(`The new version has no progressive die: ${LB.fail}.`);
  return { die: dieChanges(LA, LB, lay, cmp, alone), basis: on, why: '' };
}

// ---------- every tool of a strip ----------
const print = P => { const r = G.minRect(P); return [Math.abs(G.area(P)), G.perimeter(P), Math.max(r.w, r.h), Math.min(r.w, r.h)]; }, like = (x, y) => x.length === y.length && x.every((v, i) => Math.abs(v - y[i]) < 0.03 + 5e-4 * Math.abs(v));
// what a cut is called: "hole Ø6.8", "the slot between parts"
const cutName = (L, o) => { const h = o.hole != null && !o.relief && L.part.holes.find(q => q.id === o.hole), c = !h && L.draw && L.draw.holes.find(q => q.id === o.hole), n = low(o.name); return h ? low(holeLabel(h)) : c ? `hole Ø${f(c.d, 2)}` : o.kind === 'cutoff' ? 'the cut-off' : o.kind === 'blank' ? (/\d/.test(n) ? `the blank of ${n.replace(/^blank /, '')}` : 'the blank') : o.hole != null && !o.relief ? n : `the ${n.replace(', ', ' of ')}`; };
// kind and v are what toolPrice asks for; sig is the same for two tools that can stand in for each other
export function toolsOf(L) {
  const D = L.win.detail, t = L.t, out = [];
  for (const o of D.ops) {
    const add = q => out.push({ op: o, st: o.st, part: o.part ?? 0, ...q }); for (const P of cutsOf(o)) add({ group: 'cut', kind: 'cut', v: G.perimeter(P), name: cutName(L, o), sig: print(P), at: G.centroid(P), P });
    for (const i of o.items || []) add({ group: 'bend', kind: o.restrike ? 'strike' : 'bend', v: i.len, bend: i.bend, part: i.part, name: `bend ${i.bend + 1}`, sig: [i.R, i.ang, i.len, i.from || 0, o.restrike ? 1 : 0, t], at: i.p, P: i.foot });
    if (o.kind === 'shape') add({ group: 'form', kind: o.sub, v: 0, name: low(o.name), sig: [...print(o.ring), o.tall, o.x.d || 0, o.x.H || o.x.depth || 0, t], at: o.c, P: o.ring });
    if (o.kind === 'draw') D.parts.forEach((q, i) => add({ group: 'draw', kind: 'draw', v: o.stage.d, part: i, name: `the ${low(o.name)}`, sig: [o.stage.from || 0, o.stage.d, o.stage.rd, o.stage.H, t], at: q.c, P: o.polys[i] }));
  }
  return out;
}

// ---------- the comparison ----------
const PULL = 0, CUT = 1, STEEL = 2; // what a station needs: a punch taken out, steel taken away, or steel where a hole is now
const FLOOR = 5, SMALL = 0.05, PLAY = 0.25; // steel under a pocket, mm; an area that does not count, mm²; what the width of a strip varies anyway, mm
const within = (P, Q) => P.every(z => G.inside(z, Q) || G.distToPoly(z, Q) < 0.03), size = L => sum(L.map(g => Math.abs(G.area(g[0])) - sum(g.slice(1).map(h => Math.abs(G.area(h))))));
// LB: the new part in the layout of the old one, planTooling(…, sameLayout(cmp, LA)). free: its best layout without a die.
// The new part may lie shifted in the old die. Either most tools keep their place and one hole moves, or the hole stays and
// all others move, so the shifts that most tools share are tried and the cheapest one counts
export function dieChanges(LA, LB, lay = null, cmp = null, free = null) {
  const first = changesAt(LA, LB, lay, cmp, free, 0); if (!first || first.every || first.cost[2].v < 1) return first;
  return Array.from({ length: Math.min(4, first.shifts) - 1 }, (_, i) => changesAt(LA, LB, lay, cmp, free, i + 1)).reduce((a, b) => (b.cost[2].v < a.cost[2].v - 1 ? b : a), first);
}
// how far the strip rises: cups have it from the lifters of the die
const riseOf = L => L.win.detail.lift ?? (L.die ? L.die.lift : null);
function changesAt(LA, LB, lay, cmp, free, nth) {
  if (!LA || !LB || !LA.win) return null; if (!LB.win) LB = free; if (!LB || !LB.win) return null; const DA = LA.win.detail, DB = LB.win.detail, p = DB.p, row = (name, was, now, unit = 'mm', d = 0.01) => ({ name, was, now, unit, diff: Math.abs(was - now) > d }), strip = [row('Strip width', DA.W, DB.W), row('Pitch', DA.p, DB.p), row('Stations', DA.N, DB.N, '', 0.5), ...([LA, LB].every(L => riseOf(L) != null) ? [row('Strip rises', riseOf(LA), riseOf(LB))] : [])];
  const fits = LA.win.type === LB.win.type, lost = fits ? null : LB.best[LA.win.type], lies = fits && (!lay || LB.laid == null || Math.abs(LB.win.deg - LB.laid) < 0.01); if (fits && lay) for (const [o, q] of lay.die.match(DB.ops)) if (o.was == null) o.was = q.id; const A = toolsOf(LA), B = toolsOf(LB), pair = new Map(), used = new Set(), link = (b, a) => { pair.set(b, a); used.add(a); }, hole = back(cmp && cmp.holes), bend = back(cmp && cmp.bends), every = !fits || !lies || strip[1].diff || DB.N > DA.N;
  // the tool that does the same job, then any tool with the same outline that is not needed elsewhere
  const away2 = (x, b) => Math.hypot(...sub2(x.at, b.at));
  if (fits) for (const b of B) { const a = A.filter(x => !used.has(x) && x.group === b.group && b.op.was != null && x.op.id === b.op.was && x.part === b.part && (b.bend == null || !cmp || x.bend === bend.get(b.bend))).sort((x, y) => !like(x.sig, b.sig) - !like(y.sig, b.sig) || away2(x, b) - away2(y, b))[0]; if (a) link(b, a); }
  for (const b of B) if (!pair.has(b)) { const a = A.filter(x => !used.has(x) && x.group === b.group && like(x.sig, b.sig)).sort((x, y) => Math.abs(x.st - b.st) - Math.abs(y.st - b.st) || away2(x, b) - away2(y, b))[0]; if (a) link(b, a); }
  // a shift that most tools and pilots share is only the new zero point of the drawing; a pilot counts in every station it holds
  const pins = DB.pilots.map(q => [DA.pilots.filter(z => (q.hole != null ? z.hole != null && z.hole === hole.get(q.hole) : z.hole == null)).sort((x, y) => Math.hypot(...sub2(x.c, q.c)) - Math.hypot(...sub2(y.c, q.c)))[0] || null, q]), votes = new Map(), vote = (d, n) => { const k = d.map(x => Math.round(x * 20)).join(), v = votes.get(k) || { n: 0, d }; v.n += n; votes.set(k, v); };
  for (const [b, a] of pair) if (a.st === b.st && like(a.sig, b.sig)) vote(sub2(b.at, a.at), 1); for (const [z, q] of pins) if (z) vote(sub2(q.c, z.c), DA.N - 1); const off = [...votes.values()].sort((x, y) => y.n - x.n)[nth]?.d || [0, 0], away = d => Math.hypot(...sub2(d, off)), here = P => move(P, ...off);
  for (const b of B) { const a = pair.get(b); b.was = a || null; b.same = !!a && like(a.sig, b.sig); b.by = a ? away(sub2(b.at, a.at)) : 0; b.stays = b.same && a.st === b.st && b.by <= 0.06; }
  // an old punch also stays when only the joint to its neighbour would lie elsewhere: it cuts nothing that has to stay,
  // and the other cuts take what it leaves
  if (!every) for (const b of B) if (b.group === 'cut' && !b.stays && b.was && b.was.st === b.st && ['notch', 'cutoff'].includes(b.op.kind)) {
    const old = here(b.was.P), other = B.filter(x => x.group === 'cut' && x !== b), copies = P => [-1, 0, 1].map(k => [move(P, k * p)]), left = difference([[b.P]], union([...copies(old), ...other.flatMap(x => copies(x.P))])), more = difference([[old]], union([...copies(b.P), ...other.filter(x => x.st <= b.st).flatMap(x => copies(x.P))]));
    if (size(left) < SMALL && size(more) < SMALL) Object.assign(b, { P: old, at: G.centroid(old), sig: b.was.sig, v: b.was.v, same: true, stays: true, by: 0 });
  }
  // another thickness needs another clearance: the punch stays, its opening does not
  const gap = [clearance(LA.mat, LA.t), clearance(LB.mat, LB.t)], other = Math.abs(gap[1] - gap[0]) > 0.1 * gap[0]; if (other) for (const b of B) if (b.group === 'cut' && b.stays) Object.assign(b, { stays: false, clear: true });
  const gone = A.filter(a => !used.has(a)), jobs = [], job = (st, level, kind, name, o = {}) => jobs.push({ st, level, kind, name, ...o }), pilots = [];
  if (!every) {
    // an opening can only grow. Where the old one is not swallowed by the new one, steel is missing
    const still = new Set(B.filter(b => b.stays).map(b => b.was)), holes = A.filter(a => a.group === 'cut' && !still.has(a)).map(a => ({ st: a.st, P: here(a.P) })), lacks = b => b.group !== 'cut' || (b.clear ? gap[1] < gap[0] : holes.some(h => h.st === b.st && !within(h.P, b.P) && gapOf([h.P], [b.P], 0) < DB.wall - 0.05));
    for (const b of B) if (!b.stays) job(b.st, lacks(b) ? STEEL : CUT, !b.was ? 'new' : !b.same ? 'other' : b.clear ? 'clear' : b.was.st !== b.st ? 'station' : 'moved', b.name, { group: b.group, tool: b, was: b.was, by: b.by, gap });
    for (const b of B) if (!b.stays && b.was && b.was.st !== b.st) job(b.was.st, PULL, 'leaves', b.name, { group: b.group, tool: b });
    for (const a of gone) job(a.st, PULL, 'gone', a.name, { group: a.group });
    // the pilots stand in every station after the one that makes their holes
    for (const [z, q] of pins) { const by = z ? away(sub2(q.c, z.c)) : null, h = q.hole != null ? LB.part.holes.find(x => x.id === q.hole) : null, made = DB.ops.find(o => (h ? o.hole === q.hole && cutsOf(o).length : o.kind === 'pilot')), from = (made ? made.st : 0) + 1; const size = z && Math.abs(z.d - q.d) > 0.03 ? [z.d, q.d] : null; if (z && by <= 0.06 && !size) continue; const name = h ? low(holeLabel(h)) : 'the strip'; pilots.push({ name, by, size, from: from + 1, to: DB.N }); for (let st = from; st < DB.N; st++) job(st, z && by <= 0.06 && size[1] > size[0] ? CUT : STEEL, 'pilot', name, { by, size }); }
    for (const z of DA.pilots) if (!pins.some(x => x[0] === z)) { const h = z.hole != null ? LA.part.holes.find(x => x.id === z.hole) : null, name = h ? low(holeLabel(h)) : 'the strip'; pilots.push({ name, gone: true }); for (let st = 1; st < DA.N; st++) job(st, PULL, 'nopilot', name); }
    // the pocket under a flange or a shape, in its own station and in every later one
    const H = LA.die ? LA.die.lev.H : null, seen = new Set(), rooms = D => D.wins.flatMap(w => Array.from({ length: w.st1 - w.st0 + 2 }, (_, i) => ({ ...w, st: w.st0 - 1 + i }))), old = rooms(DA);
    for (const w of rooms(DB)) {
      const L = old.filter(q => q.st === w.st && q.up === w.up && within(w.tight, here(q.poly))), deep = L.length ? w.h - Math.max(...L.map(q => q.h)) : null, k = `${w.st}|${w.bend}|${w.feat}|${w.part}`; if ((L.length && deep <= 1) || seen.has(k)) continue; seen.add(k);
      job(w.st, !w.up && H && w.h + 2 + FLOOR > H ? STEEL : CUT, 'pocket', w.feat ? low(w.name) : `the flange of bend ${w.bend + 1}`, { by: deep, up: w.up });
    }
  }
  // guides stand at the edge of the strip. A strip that could be narrower runs in them as it is, a wider one does not
  const edges = fits ? [off[1] > PLAY, DB.W - off[1] - DA.W > PLAY] : [false, false], guides = LA.die && fits ? sum(edges.map((e, i) => (e ? LA.die.guided[i] : 0))) : 0, wider = edges[0] || edges[1]; if (fits && !every && !wider) Object.assign(strip[0], { now: DA.W, diff: false });
  const stations = every ? DB.stations.map(s => s.n) : [...new Set(jobs.map(j => j.st + 1))].sort((x, y) => x - y), section = st => { const J = LA.die && LA.die.joints; if (!J || J.length < 3) return null; const x = (st + 0.5) * DA.p; return Math.max(1, J.findIndex(v => v > x)); };
  const by = every ? [] : stations.map(n => { const L = jobs.filter(j => j.st === n - 1); return { n, level: Math.max(...L.map(j => j.level)), section: section(n - 1), jobs: jobText(L) }; });
  const R = { shifts: votes.size, fits, every, lies, strip, tools: B, keep: every ? [] : B.filter(b => b.stays), again: B.filter(b => b.same && (every || !b.stays)), fresh: B.filter(b => !b.same), gone, stations, by, pilots, lost: DA.pilots.filter(z => z.hole != null && !pins.some(x => x[0] === z)).map(z => low(holeLabel(LA.part.holes.find(x => x.id === z.hole)))), wider, guides, why: lost && lost.why ? lost.why : null, jobs };
  const own = fits ? LB : free || LB; R.answer = answerText(R, LA, LB); R.cost = changeCost(LA, LB, R, free); R.tool = [LA.cost.tool, own.cost.tool]; R.unit = [LA.cost.total, own.cost.total]; R.way = [LA, own].map(L => typeName(L.win)); R.say = costText(R); return R;
}

// ---------- in words ----------
const tool = j => ({ cut: 'punch', bend: 'bending tool', form: 'forming tool', draw: 'drawing tool' })[j.group];
// what is different about a tool that is made anew
function another(j) {
  const a = j.was, b = j.tool; if (a.name !== b.name && b.group === 'cut') return ` instead of ${a.name}`; const [x, y] = [a.sig, b.sig];
  if (b.group === 'bend') { const L = [x[0] !== y[0] && !like([x[0]], [y[0]]) ? `radius ${f(y[0], 2)} instead of ${f(x[0], 2)} mm` : '', !like([x[1]], [y[1]]) ? `${f(y[1])}° instead of ${f(x[1])}°` : '', !like([x[2]], [y[2]]) ? `${f(y[2], 2)} instead of ${f(x[2], 2)} mm long` : '', x[5] !== y[5] ? 'for the other thickness' : ''].filter(Boolean); return L.length ? `: ${list(L)}` : ''; }
  if (b.group === 'form' && !like([x[4]], [y[4]])) return `: ${f(y[4], 2)} instead of ${f(x[4], 2)} mm high`;
  return b.group === 'cut' && like([x[3]], [y[3]]) && !like([x[2]], [y[2]]) ? `, ${f(Math.abs(y[2] - x[2]), 2)} mm ${y[2] > x[2] ? 'longer' : 'shorter'}` : ', in another shape';
}
const inHole = n => (n === 'the strip' ? '' : `in ${n} `);
const SAYS = {
  new: j => `New ${tool(j)} for ${j.name}`, other: j => `New ${tool(j)} for ${j.name}${another(j)}`, moved: j => `The ${tool(j)} for ${j.name} stays, but its place moves by ${f(j.by, 2)} mm`, station: j => `The ${tool(j)} for ${j.name} comes from station ${j.was.st + 1}`, gone: j => `The ${tool(j)} for ${j.name} is taken out`,
  clear: j => `The punch for ${j.name} stays. Its opening gets ${f(j.gap[1], 2)} instead of ${f(j.gap[0], 2)} mm clearance`, pilot: j => `The pilot ${inHole(j.name)}${[j.by == null ? 'is new' : j.by > 0.06 ? `moves by ${f(j.by, 2)} mm` : '', j.size && j.by != null ? `gets Ø${f(j.size[1], 2)} instead of Ø${f(j.size[0], 2)}` : ''].filter(Boolean).join(' and ')}`, nopilot: j => `The pilot ${inHole(j.name)}is taken out`, leaves: j => `The ${tool(j)} for ${j.name} goes to station ${j.tool.st + 1}`, pocket: j => `The pocket for ${j.name} is cut ${j.by == null ? 'wider' : `${f(j.by)} mm ${j.up ? 'higher' : 'deeper'}`}`,
};
// "hole Ø6.8", "hole Ø4.2" and "the cut-off" as "holes Ø6.8 and Ø4.2 and the cut-off"
const inOne = L => { const H = L.filter(n => /^hole Ø/.test(n)); return H.length < 2 ? list(L) : list([`holes ${H.map(n => n.slice(5)).join(', ').replace(/, ([^,]*)$/, ' and $1')}`, ...L.filter(n => !H.includes(n))]); };
function jobText(L) {
  const M = new Map(), C = L.filter(j => j.kind === 'clear'); if (C.length > 1) { const n = [...new Set(C.map(j => j.name))]; M.set(`The punches for ${inOne(n)} stay. Their openings get ${f(C[0].gap[1], 2)} instead of ${f(C[0].gap[0], 2)} mm clearance`, 1); L = L.filter(j => j.kind !== 'clear'); }
  for (const j of L) { const t = SAYS[j.kind](j); M.set(t, (M.get(t) || 0) + 1); }
  return [...M].map(([t, n]) => `${t}${n > 1 ? ` (${n} places)` : ''}.`);
}
const NEED = [() => 'a punch is only taken out.', () => 'steel only has to be taken away, so the plates stay.', L => `new ${L.length > 1 ? 'inserts' : 'insert'} in the die plate, the stripper and the punch plate, because steel is missing where the old openings are.`], where = L => `${L.length > 1 ? 'Stations' : 'Station'} ${runs(L)}`;
function answerText(R, LA, LB) {
  const [, p, N, lift = {}] = R.strip, more = [], n = R.tools.length, reuse = R.keep.length + R.again.length;
  if (!R.fits) return `The old layout does not work for the new part${R.why ? `: ${R.why}` : ''}. It needs another die.`;
  for (const q of R.pilots) if (q.gone) more.push(q.name === 'the strip' ? 'The pilot between the parts is not needed any more.' : `${cap(q.name)} lined up the strip. The new version does not have it, so its pilot is taken out.`); else more.push(`${q.name === 'the strip' ? 'A hole between the parts' : cap(q.name)} lines up the strip, so its pilot ${q.by == null ? 'is new' : 'changes'} in stations ${runs(Array.from({ length: q.to - q.from + 1 }, (_, i) => q.from + i))}.`);
  if (lift.diff && lift.now > LIFT.most) more.push(`The strip rises ${f(lift.now, 0)} mm in every stroke, ${f(lift.was, 0)} mm before. ${lim('lift').own ? 'Your shop' : 'This app'} allows ${LIFT.most} mm in a new die, so ask tooling whether press and lifters take it.`);
  else if (!R.every && lift.now > lift.was + 0.4) more.push(`The strip rises ${f(lift.now)} mm instead of ${f(lift.was)} mm, so the lifters need a longer stroke.`);
  if (R.wider && !R.every) more.push(`The strip gets wider, so the stock guides${R.guides ? ` and ${many(R.guides, 'guide lifter')}` : ''} move.`);
  if (R.every) return [`Every station changes, because ${!R.lies ? 'the part lies differently in the strip' : [p.diff ? `the pitch ${p.now > p.was ? 'grows' : 'shrinks'} from ${f(p.was)} to ${f(p.now)} mm` : '', N.now > N.was ? `the die needs ${N.now} stations instead of ${N.was}` : ''].filter(Boolean).join(' and ')}. All plates are new.`, ...R.lost.map(n => `${cap(n)} lined up the strip, and the new version does not have it.`), reuse ? `${reuse} of ${n} tools keep their shape and can be used again.` : 'No tool can be used again.', ...more].join(' ');
  if (!R.stations.length) return [R.wider ? 'All stations stay as they are.' : 'Nothing in the die changes.', ...more].join(' ');
  const at = k => R.by.filter(b => b.level === k).map(b => b.n), kinds = [STEEL, CUT, PULL].filter(k => at(k).length), n1 = R.stations.length, all = LB.win.detail.N, one = kinds.length === 1 ? `: ${NEED[kinds[0]](R.stations)}` : '.';
  return [n1 === all ? `All ${all} stations have to be opened${one}` : one !== '.' ? `${where(R.stations)}${n1 > 1 ? ` (${n1} of ${all}) have` : ` of ${all} has`} to be opened${one}` : `${cap(many(n1, 'station'))} of ${all} have to be opened.`, ...(one === '.' ? kinds.map(k => `${where(at(k))}: ${NEED[k](at(k))}`) : []), ...more].join(' ');
}

// ---------- what the change costs, by how far the die is ----------
// shares, all of them this app's own values. AGAIN: what the openings are of the price of a tool. SMALL_JOB: what a station
// takes in which only a pilot, a pocket or a punch that comes out changes, of design, plates and assembly
const AGAIN = 0.5, SMALL_JOB = 0.25, LITTLE = ['pilot', 'nopilot', 'pocket', 'gone', 'leaves'];
// weight of the plates that carry the openings, kg. Without a drawn die: their usual share of its weight
const openPlates = L => (L.die ? sum(L.die.comps.filter(c => c.role === 'plate' && /^(Die plate|Stripper|Punch plate)/.test(c.name)).map(c => c.kg * c.qty)) : 0.33 * L.cost.kg);
export const STAGES = [['design', 'Before the design', 'Nothing is drawn yet.'], ['soft', 'Before heat treatment', 'The die is designed and its plates are machined, but they are still soft. No punch is made.'], ['cut', 'After the steel is cut', 'Punches, openings and plates are finished.']];
function changeCost(LA, LB, R, free) {
  const P = PRICES, mat = LB.mat, t = LB.t, L = R.fits ? LB : free || LB, a = LA.cost.tool, b = L.cost.tool, NA = LA.win.detail.N, NB = LB.win.detail.N, out = STAGES.map(([id, name, when]) => ({ id, name, when, lines: [], v: 0 })), add = (k, name, v, how) => { if (Math.abs(v) > 0.5) out[k].lines.push({ name, v, how }); }, price = L => sum(L.map(x => toolPrice(x.kind, x.v, mat, t)));
  if (R.fits && !R.stations.length && !R.wider) return out;
  const whole = !R.fits, plate = openPlates(LA) / NA, S = R.by.map(q => ({ ...q, little: R.jobs.filter(j => j.st === q.n - 1).every(j => LITTLE.includes(j.kind)) })), some = L => { const a = L.filter(q => !q.little).length, b = L.length - a; return { n: a + SMALL_JOB * b, say: v => [a ? `${many(a, 'station')} × ${v(1)}` : '', b ? `${b}${a ? ' more' : ` ${b > 1 ? 'stations' : 'station'}`} with little to do × ${v(SMALL_JOB)}` : ''].filter(Boolean).join(' + ') }; };
  const open = some(S.filter(q => q.level > PULL)), steel = some(S.filter(q => q.level === STEEL)), all = some(S), inserts = [P.kg * plate * steel.n, `${steel.say(k => `${f(k * plate, k * plate < 10 ? 1 : 0)} kg`)}, at ${cash(P.kg)} a kg`], every = (n, v) => [n * v, `${many(n, 'station')} × ${cash(v)}`], take = (L, v) => [L.n * v, L.say(k => cash(k * v))];
  for (const k of [0, 1]) add(k, 'Another price of the die', b - a, `${cash(b)} for the new version${whole ? ' in its best layout' : ''}, ${cash(a)} for the old one`);
  // before heat treatment: what was already drawn and machined for the stations that change
  const lostSt = whole || R.every ? every(NA, P.designSt) : take(open, P.designSt); add(1, 'Design that is lost', (whole ? P.design0 : 0) + lostSt[0], `${whole ? `${cash(P.design0)} + ` : ''}${lostSt[1]}`);
  if (whole || R.every) add(1, 'Plates that are lost', P.kg * LA.cost.kg, `${f(LA.cost.kg, 0)} kg × ${cash(P.kg)}`); else add(1, 'New inserts', ...inserts);
  // after the steel is cut: everything in these stations once more
  if (whole) add(2, 'Another die', b, 'nothing of the old one fits');
  else {
    const work = R.again, small = R.jobs.filter(j => ['pocket', 'pilot'].includes(j.kind)).length, half = `half the price of ${work.length > 1 ? 'these tools' : 'this tool'}`;
    add(2, 'New tools with their openings', price(R.fresh), many(R.fresh.length, 'tool')); add(2, 'Openings cut again', AGAIN * (price(work) + P.punch * small), [work.length ? `${many(work.length, 'tool')} that ${work.length > 1 ? 'stay' : 'stays'}, ${half}` : '', small ? `${many(small, 'place')} for pilots and pockets × ${cash(AGAIN * P.punch)}` : ''].filter(Boolean).join('; '));
    add(2, 'Design', ...(R.every ? every(NB, P.designSt) : take(open, P.designSt))); if (R.every) add(2, 'Plates', P.kg * LB.cost.kg, `${f(LB.cost.kg, 0)} kg × ${cash(P.kg)}`); else add(2, 'New inserts', ...inserts);
    add(2, 'Assembly', ...(R.every ? every(NB, P.station) : take(all, P.station))); if (R.wider || R.every) add(2, 'Guides of the strip', P.entry + AGAIN * P.punch * R.guides, `${cash(P.entry)}${R.guides ? ` + ${many(R.guides, 'guide lifter')} × ${cash(AGAIN * P.punch)}` : ''}`);
    const share = tryShare(mat, LB.win.detail.cup ? 1 : 0); add(2, 'Trying it out again', share * sum(out[2].lines.map(l => l.v)), `${Math.round(100 * share)} % of the lines above`); add(2, 'First samples', P.samples, 'one set');
  }
  for (const s of out) s.v = sum(s.lines.map(l => l.v)); if (!whole && out[2].v > b) Object.assign(out[2], { lines: [{ name: 'A new die', v: b, how: `changing the old one would cost ${cash(out[2].v)}` }], v: b, anew: true }); return out;
}
// the amounts in words: an estimate, so two figures that count
const LITTLE_MONEY = 50;
export const stageText = s => { const v = roughly(Math.abs(s.v)); return Math.abs(s.v) < 1 ? 'nothing' : Math.abs(s.v) < LITTLE_MONEY ? 'next to nothing' : s.v < 0 ? `about ${v} less` : s.id === 'design' ? `about ${v} more` : `about ${v}`; };
export const shareText = d => `${Math.round(100 * d.cost[2].v / d.tool[1])} % of a new die`;
function costText(R) {
  const [a, b, c] = R.cost, v = x => roughly(Math.abs(x)); if (c.v < 1) return 'The change costs nothing in the die.';
  return [Math.abs(a.v) < LITTLE_MONEY ? 'Before the design starts, the change costs next to nothing.' : `Before the design starts, the die gets about ${v(a.v)} ${a.v > 0 ? 'more expensive' : 'cheaper'}.`,
    b.v < 0 ? `Once its plates are machined, the die still gets about ${v(b.v)} cheaper.` : `Once its plates are machined, the change costs about ${v(b.v)}.`,
    c.anew || !R.fits ? `After the steel is cut, it takes a new die for about ${v(c.v)}.` : `After the steel is cut, the change costs about ${v(c.v)}, ${shareText(R)}.`].join(' ');
}

// ---------- the same words for the page, the report, the data file and the command line ----------
export const NEEDS = ['a tool comes out', 'steel is taken away', 'new inserts'];
// both versions side by side: [what, old, new]
export const sideBySide = d => [...d.strip.map(r => [r.name, ...[r.was, r.now].map(v => `${f(v, 1)}${r.unit ? ` ${r.unit}` : ''}`)]), ...(d.way[0] === d.way[1] ? [] : [['Layout', ...d.way]]), ['Price of the die', ...d.tool.map(v => roughly(v))], ['Price of a part', ...d.unit.map(v => cash(v))]];
// tools by name with their stations, the same name once: "2 punches for hole Ø12 (station 4)"
export function toolNames(L) {
  const M = new Map(); for (const x of L) { const k = `${tool(x)}|${x.name}`; M.set(k, [...(M.get(k) || []), x.st + 1]); }
  return [...M].map(([k, S]) => { const [w, name] = k.split('|'), n = S.length, U = [...new Set(S)].sort((x, y) => x - y); return `${n > 1 ? `${n} ${w}${w === 'punch' ? 'es' : 's'}` : w} for ${name} (${U.length > 1 ? 'stations' : 'station'} ${runs(U)})`; });
}
// what the die compared with was made for, when it is not the old file as it was drawn
export const aboutOld = (basis, old) => (basis === 'needed' ? `${old} cannot be made as it was drawn. So this is about a die for it with the changes that were agreed.` : basis === 'agreed' ? `This is about a die for ${old} with the changes that were agreed for it.` : '');
export function otherWay(res, old) {
  const c = res.rec && res.rec.chosen, o = c && c.o; if (!o || o.id === 'prog') return '';
  return `For this volume the choice is ${o.say || low(o.name)}. ${o.tool < 1 ? 'It needs no tool of its own, so a change costs only new programs.' : 'What a change costs in its tools is not worked out here.'} The rest counts if there is a progressive die for ${old}.`;
}
export const REWORK_WHY = [
  { q: 'How are the two dies compared?', a: 'The new version is laid into the old die first.', how: 'It gets the same layout and the same pitch, and every tool stays in its station wherever that still works. Then both strips are compared tool by tool, with the pilots and the pockets under the flanges. Only when the old layout no longer works does the new version need another die.', src: ['own'] },
  { q: 'When does a station need a new insert?', a: 'When steel is missing.', how: 'Machining only takes steel away, so an opening that grows is cut larger. An opening that moves would leave its old hole beside the new edge. That place is cut out and filled with an insert, in the die plate, the stripper and the punch plate.', src: ['physics'] },
  { q: 'Why does heat treatment make the difference?', a: 'Soft steel can still be milled and drilled.', how: 'Hardened plates are cut by wire erosion and ground instead, and by then the punches are made as well. That is why the same change costs much more after heat treatment.', src: ['diemaking', 'progflight'] },
  { q: 'Where do the amounts come from?', a: 'From the price of the die on this page.', how: 'Design, tools, openings, plates, assembly and try-out count with the same prices as in a new die, so your own prices count too. Two shares are values of this app: cutting an opening again costs half as much as its tool, and a station where only a pilot, a pocket or a removed tool changes takes a quarter of the work of a station. No public source gives amounts by stage, so ask your toolmaker.', src: ['own'] },
];
