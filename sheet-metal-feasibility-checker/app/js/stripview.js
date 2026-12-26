// The strip as a drawing: every station after its stroke, seen from above, with the tools that act there.
// Outlines come from the same station plan as the dies and the STEP files, so nothing is drawn by hand.
import { G } from './geom2d.js';
import { esc } from './charts.js';
import { difference, union, intersection, growPoly, shrink, fitLoop, loopPts } from './loops.js';
import { stripShape, cutsOf, bendsAt, pose, move, disc } from './stations.js';
import { startFor } from './explain.js';

const D2R = Math.PI / 180;
const memo = new WeakMap();

// flat metal and bent flanges of every station, seen from above
function shapes(plan) {
  const D = plan.win.detail; if (memo.has(D)) return memo.get(D); const { part, t } = plan, Z = stripShape(D), cut = [], bent = [];
  if (D.kind === 'form') for (let k = 0; k < D.N; k++) for (const q of D.parts) {
    const A = new Map(bendsAt(D, k).filter(i => i.part === q.i && i.ang > 0.5).map(i => [i.bend, i.ang])); if (!A.size) continue;
    const T = pose(part, A, t), P = z => { const w = q.pt(z); return [w[0] + k * D.p, w[1]]; }, seen = new Set();
    for (const b of part.bends) if (A.has(b.id)) {
      const u = b.u, d = b.dir, a = A.get(b.id) * D2R, at = (v, s) => [b.p[0] + d[0] * v + u[0] * s, b.p[1] + d[1] * v + u[1] * s]; cut.push([[at(-0.02, -0.005), at(b.len + 0.02, -0.005), at(b.len + 0.02, b.BA + 0.01), at(-0.02, b.BA + 0.01)].map(P)]);
      // the bend itself, laid over its frame
      const flat = part.chain.get(b.near).every(id => !A.has(id)); if (flat) { const s1 = (b.R + t) * Math.sin(Math.min(a, Math.PI / 2)); bent.push({ k, bend: b.id, up: b.hi, zone: true, poly: [at(0, 0), at(b.len, 0), at(b.len, s1), at(0, s1)].map(P) }); }
      for (const fid of b.moving) {
        if (seen.has(fid)) continue; seen.add(fid); const face = part.facePts.get(fid), M = T.get(fid); if (!face || !M) continue; cut.push([face.map(P)]);
        const put = (z, h) => P([M.o[0] + M.x[0] * z[0] + M.y[0] * z[1] + M.z[0] * h, M.o[1] + M.x[1] * z[0] + M.y[1] * z[1] + M.z[1] * h]), lo = face.map(z => put(z, 0)), hi = face.map(z => put(z, t)), side = lo.map((p0, i) => { const j = (i + 1) % lo.length; return [p0, lo[j], hi[j], hi[i]]; }).filter(Q => Math.abs(G.area(Q)) > 1e-4);
        const all = [lo, hi, ...side].filter(Q => Math.abs(G.area(Q)) > 1e-4); if (all.length) for (const g of union(all.map(Q => [Q]))) bent.push({ k, bend: b.id, up: b.hi, poly: g[0] });
      }
    }
  }
  const shaped = D.ops.filter(o => o.kind === 'shape'); for (const o of shaped) if (o.sub === 'lance') for (let k = o.st; k < D.N; k++) cut.push([move(o.ring, k * D.p)]);
  const flat = g => (cut.length ? difference([g], cut) : [g]).filter(q => Math.abs(G.area(q[0])) > 0.02), strip = Z.strip.flatMap(flat), own = [];
  // where the part lies in the strip
  for (let k = 0; k < D.N; k++) for (const q of D.parts) { const P = D.cup ? disc([q.c[0] + k * D.p, q.c[1]], k < D.cup.first ? D.cup.db / 2 : D.cup.Rf, 90) : move(q.poly, k * D.p); own.push(...intersection(strip, [[P]]).filter(g => Math.abs(G.area(g[0])) > 0.02)); }
  // formed features as they look from above, in every station that still holds the metal around them
  const all = [...strip, ...Z.parts.flatMap(flat)], held = P => all.some(g => P.every(z => G.inside(z, g[0]) || G.distToPoly(z, g[0]) < 0.3) && !g.slice(1).some(h => h !== P && G.inside(G.centroid(P), h) && Math.abs(G.area(h)) > 1.5 * Math.abs(G.area(P)))), marks = [];
  for (const o of shaped) for (let k = o.st; k < D.N; k++) {
    if (o.x.face !== part.base && D.kind === 'form' && !bendsFlat(D, part, o, k)) continue; const dx = k * D.p, R0 = move(o.look || o.ring, dx); if (!held(o.sub === 'lance' ? growPoly(R0, 0.6) : R0)) continue;
    if (o.sub === 'lance') { const i = o.tab, w = Math.max(plan.t, (i.R + plan.t) * Math.sin(Math.min(i.ang, 90) * D2R) + Math.max(0, i.reach * Math.cos(i.ang * D2R))), at = (v, s) => [i.p[0] + i.dir[0] * v + i.u[0] * s + dx, i.p[1] + i.dir[1] * v + i.u[1] * s]; marks.push({ k, fill: true, poly: [at(0, 0), at(i.len, 0), at(i.len, w), at(0, w)] }); continue; }
    const c = [o.c[0] + dx, o.c[1]]; if (o.sub === 'collar' || o.sub === 'sink') { marks.push({ k, fill: true, poly: disc(c, o.x.D / 2, 60), hole: disc(c, (o.x.d || o.x.D * 0.6) / 2, 60) }); continue; }
    marks.push({ k, fill: true, poly: R0 }); if (o.sub === 'emboss' || o.sub === 'rib') { const I = shrink(fitLoop(R0, 1e-3), Math.min(plan.t, 0.25 * o.x.w)); if (I) marks.push({ k, poly: loopPts(I, 0.1) }); } for (const e of o.open || []) marks.push({ k, slit: e.map(z => [z[0] + dx, z[1]]) });
  }
  const out = { D, Z, strip, parts: Z.parts.flatMap(flat), bent, own, marks }; memo.set(D, out); return out;
}
// true while the flange that carries a feature still lies flat in the strip
const bendsFlat = (D, part, o, k) => { const chain = part.chain.get(o.x.face) || [], done = new Set(bendsAt(D, k).filter(i => i.part === o.part && i.ang > 0.5).map(i => i.bend)); return !chain.some(id => done.has(id)); };
let count = 0;
const n1 = x => (Math.round(x * 10) / 10).toString();

// opt: { width, sel (station 0-based or null), minPitch }
export function planSvg(plan, opt = {}) {
  const { D, Z, strip, parts, bent, own, marks } = shapes(plan), uid = 'sv' + ++count, { p, W, N } = D, avail = Math.max(300, opt.width || 900), x0 = Math.max(Z.x0, -0.42 * p), x1 = Z.x1 + 0.02 * p, padL = 46, padR = 14, padB = 58;
  const minS = (opt.minPitch ?? 104) / p, s = Math.max(Math.min((avail - padL - padR) / (x1 - x0), 420 / W, 6), minS), heads = D.stations.map(q => twoLines(short(q.name), Math.max(6, Math.floor(p * s / 7.4)))), padT = heads.some(L => L.length > 1) ? 68 : 52, w = Math.ceil((x1 - x0) * s + padL + padR), h = Math.ceil(W * s + padT + padB), X = x => padL + (x - x0) * s, Y = y => padT + (W - y) * s, sel = opt.sel ?? null;
  const path = P => 'M' + P.map(q => X(q[0]).toFixed(1) + ' ' + Y(q[1]).toFixed(1)).join('L') + 'Z', ring = g => g.map(path).join(''), line = (a, b, x = '') => `<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" ${x}/>`;
  let v = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="Strip layout with ${N} stations, pitch ${n1(p)} mm, width ${n1(W)} mm" style="display:block"><defs><marker id="${uid}a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 1 9 5 0 9z" fill="var(--ink-3)"/></marker><clipPath id="${uid}c"><rect x="${padL}" y="${padT - 6}" width="${w - padL - padR}" height="${W * s + 12}"/></clipPath></defs>`;
  if (sel != null) v += `<rect x="${X(sel * p).toFixed(1)}" y="0" width="${(p * s).toFixed(1)}" height="${(padT + W * s + 8).toFixed(1)}" rx="10" fill="var(--accent)" fill-opacity=".09"/>`;
  // metal: strip, then the parts in it a shade darker, then what is already bent
  v += `<g clip-path="url(#${uid}c)">`; for (const g of strip) v += `<path d="${ring(g)}" fill="var(--metal-fill)" fill-rule="evenodd" stroke="none"/>`; for (const g of own) v += `<path d="${ring(g)}" fill="var(--part-fill)" fill-rule="evenodd" stroke="none"/>`; for (const g of strip) v += `<path d="${ring(g)}" fill="none" stroke="var(--ink-2)" stroke-width="1" stroke-linejoin="round"/>`;
  for (const g of parts) v += `<path d="${ring(g)}" fill="var(--formed-fill)" fill-rule="evenodd" stroke="var(--ink)" stroke-width="1.5" stroke-linejoin="round"/>`;
  for (const b of bent) v += `<path d="${path(b.poly)}" fill="${b.zone ? 'var(--bent-fill)' : 'var(--formed-fill)'}" stroke="var(--ink-2)" stroke-width=".9" stroke-linejoin="round"/>`;
  for (const m of marks) v += m.slit ? line([X(m.slit[0][0]), Y(m.slit[0][1])], [X(m.slit[1][0]), Y(m.slit[1][1])], 'stroke="var(--ink)" stroke-width="2.2" stroke-linecap="round"') : `<path d="${path(m.poly)}${m.hole ? path(m.hole) : ''}" fill="${m.fill ? 'var(--bent-fill)' : 'none'}" fill-rule="evenodd" stroke="var(--ink-2)" stroke-width=".9" stroke-linejoin="round"/>`;
  if (D.cup) { const st = D.ops.filter(o => o.kind === 'draw'); for (let k = D.cup.first; k < N; k++) { const g = st.filter(o => o.st <= k).pop().stage; for (const q of D.parts) { const open = D.ops.filter(o => o.loc === 'bottom' && o.part === q.i && o.st <= k).flatMap(o => o.rounds), ring = (c, r) => `M${X(c[0] - r + k * p).toFixed(1)} ${Y(c[1]).toFixed(1)}a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 0 ${(2 * r * s).toFixed(1)} 0a${(r * s).toFixed(1)} ${(r * s).toFixed(1)} 0 1 0 ${(-2 * r * s).toFixed(1)} 0Z`;
    for (const [r, f, sw] of [[g.d / 2 + g.rd + 0.5 * plan.t, 'none', .8], [(g.d + plan.t) / 2, 'var(--formed-fill)', 1.2], [(g.d - plan.t) / 2 - g.rp, 'none', .8]]) v += `<path d="${ring(q.c, r)}${f === 'none' ? '' : open.map(h => ring(h.c, h.d / 2)).join('')}" fill="${f}" fill-rule="evenodd" stroke="var(--ink-2)" stroke-width="${sw}"/>`; } } }
  // tools of each station
  for (const o of D.ops) {
    const dim = sel != null && sel !== o.st ? ' opacity=".28"' : '', pen = c => `fill="${c}" fill-opacity=".3" stroke="${c}" stroke-width="1.4" stroke-linejoin="round"${dim}`;
    for (const P of cutsOf(o)) v += `<path d="${path(move(P, o.st * p))}" ${pen(o.kind === 'pilot' ? 'var(--tool-pilot)' : 'var(--tool-cut)')}/>`;
    if (o.kind === 'draw') for (const q of D.parts) v += `<circle cx="${X(q.c[0] + o.st * p).toFixed(1)}" cy="${Y(q.c[1]).toFixed(1)}" r="${(o.stage.d / 2 * s).toFixed(1)}" ${pen('var(--tool-form)')}/>`;
    if (o.items) for (const i of o.items) v += `<path d="${path(move(i.foot, o.st * p))}" ${pen('var(--tool-form)')}/>`;
    if (o.kind === 'shape') v += `<path d="${path(move(o.tab ? o.tab.foot : o.look || o.ring, o.st * p))}" ${pen('var(--tool-form)')}/>`;
  }
  v += '</g>';
  // station heads, dimensions, feed
  for (const q of D.stations) { const c = X((q.n - 0.5) * p), L = heads[q.n - 1]; v += `<g class="st-hit" data-st="${q.n - 1}" role="button" tabindex="0" aria-label="Station ${q.n}: ${esc(q.name)}" aria-pressed="${sel === q.n - 1}"><rect x="${X((q.n - 1) * p).toFixed(1)}" y="0" width="${(p * s).toFixed(1)}" height="${(padT + W * s).toFixed(1)}" fill="transparent"/><text x="${c.toFixed(1)}" y="17" text-anchor="middle" class="sn">${q.n}</text><text x="${c.toFixed(1)}" y="36" text-anchor="middle" class="sl"><title>${esc(q.name)}</title>${L.map((x, i) => (i ? `<tspan x="${c.toFixed(1)}" dy="16">${esc(x)}</tspan>` : esc(x))).join('')}</text></g>`; if (q.n > 1) v += line([X((q.n - 1) * p), padT - 8], [X((q.n - 1) * p), padT + W * s + 8], 'stroke="var(--line)" stroke-width="1"'); }
  // the front edge of a new strip at its first stroke
  const x1st = X(startFor(plan).x); v += `<g><title>Front edge of a new strip at its first stroke, ${n1(startFor(plan).x)} mm from the start of station 1</title>${line([x1st, padT - 6], [x1st, padT + W * s + 6], 'stroke="var(--ink)" stroke-width="1.8" stroke-dasharray="7 4"')}</g>`;
  const yb = padT + W * s + 20, xl = padL - 16, ends = `stroke="var(--ink-3)" stroke-width="1" marker-start="url(#${uid}a)" marker-end="url(#${uid}a)"`;
  v += line([X(0.5 * p), yb], [X(1.5 * p), yb], ends) + `<text x="${X(p).toFixed(1)}" y="${yb + 17}" text-anchor="middle" class="dim">pitch ${n1(p)} mm</text>` + line([xl, Y(0)], [xl, Y(W)], ends) + `<text x="${xl - 8}" y="${(Y(W / 2)).toFixed(1)}" text-anchor="middle" class="dim" transform="rotate(-90 ${xl - 8} ${(Y(W / 2)).toFixed(1)})">${n1(W)} mm</text>`;
  if (N > 2) { const a = X(1.62 * p), b = Math.min(X(N * p) - 10, a + Math.max(60, p * s)); v += line([a, yb], [b, yb], `stroke="var(--ink-3)" stroke-width="1.25" marker-end="url(#${uid}a)"`) + `<text x="${((a + b) / 2).toFixed(1)}" y="${yb + 17}" text-anchor="middle" class="dim">feed and grain</text>`; }
  return { svg: v + '</svg>', w, h };
}
// a name in one line of n letters, or in two of similar length where the station is narrow
function twoLines(s, n) {
  const W = s.split(' '), cut = x => (x.length > n ? x.slice(0, n - 1).trim() + '…' : x); if (s.length <= n || W.length < 2) return [cut(s)];
  return W.slice(1).map((_, i) => [W.slice(0, i + 1).join(' '), W.slice(i + 1).join(' ')]).sort((a, b) => Math.max(a[0].length, a[1].length) - Math.max(b[0].length, b[1].length))[0].map(cut);
}
// a station name short enough to stand above its station
const WORDS = [[/^Pierce pilots$/, 'pilots'], [/^Pierce /, ''], [/^(\d+) pre-holes?$/, '$1 pre-holes'], [/^1 holes$/, '1 hole'], [/^Hourglass slot$/, 'slots'], [/^Slots beside the edges$/, 'slots'], [/^Trim and release cup (\d)$/, 'trim $1'], [/^Slot between parts$/, 'slot'], [/^(Upper |Lower )?[Nn]otch$/, 'notch'], [/^Cut off and bends? /, 'cut off, bend '], [/^Cut off$/, 'cut off'], [/^Restrike .*/, 'restrike'], [/^Trim the flange and release$/, 'trim'], [/^Blank the part$/, 'blank'], [/^Blank part (\d)$/, 'blank $1'], [/^(?:Pull up|Coin|Cut and fold|Cut and form|Press) (?:the )?(.*)$/, '$1'], [/^Close (bend \d+) to .*/, 'close $1'], [/^(Flatten|Close) hem \d+$/, (_, a) => `${a.toLowerCase()} hem`], [/^Offset, .*/, 'offset']];
export function short(name) {
  const L = name.split(' + ').map(x => WORDS.reduce((a, [r, w]) => a.replace(r, w), x)), n = L.filter(x => x === 'notch').length, out = L.filter((x, i) => L.indexOf(x) === i).map(x => (x === 'notch' && n > 1 ? 'notches' : x)).join(', '); return out.charAt(0).toUpperCase() + out.slice(1);
}
export const LEGEND = D => [...(D.ops.some(o => o.kind === 'pilot' && o.polys.length) ? [['var(--tool-pilot)', 'Pilot holes']] : []), ['var(--tool-cut)', 'Cut in this station'], ...(D.cup ? [['var(--tool-form)', 'Drawn in this station']] : D.ops.some(o => o.kind === 'shape') ? [['var(--tool-form)', D.kind === 'flat' ? 'Formed in this station' : 'Bent or formed in this station']] : D.kind !== 'flat' ? [['var(--tool-form)', 'Bent in this station']] : [])];
// the same drawing as a file of its own: colours and type written out
const INK = { 'metal-fill': '#e4e7ec', 'part-fill': '#cfd5de', 'formed-fill': '#d6e4fb', 'bent-fill': '#aac8f4', 'tool-cut': '#d65410', 'tool-form': '#0a5bd3', 'tool-pilot': '#0b7a4b', ink: '#111216', 'ink-2': '#474b53', 'ink-3': '#60656e', line: '#d9dce1', accent: '#0a5bd3' };
export function stripSvgFile(plan, width = 1400) {
  const { svg } = planSvg(plan, { width }), css = '<style>text{font-family:-apple-system,"Segoe UI",Roboto,Arial,sans-serif}.sn{font-size:15px;font-weight:600;fill:#111216}.sl{font-size:13px;fill:#474b53}.dim{font-size:13px;fill:#60656e}</style>';
  return svg.replace(/var\(--([a-z0-9-]+)\)/g, (m, k) => INK[k] || '#000').replace('<defs>', css + '<defs>').replace('display:block', 'display:block;background:#fff');
}
