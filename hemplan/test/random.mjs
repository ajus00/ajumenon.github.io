// held-out check: random flats, random drawing style, random photo. No tuning against these.
import { svgOf } from './plans.mjs'; import { raster, photo, letterbox, jpeg, reseed } from './distort.mjs'; import { readPhoto } from '../src/detect.js'; import { analyzeFloor } from '../src/geom.js'; 
let S0 = +(process.argv[2] || 1000); const N = +(process.argv[3] || 60); let sd; const R = () => ((sd = (sd * 48271) % 2147483647) / 2147483647), U = (a, b) => a + (b - a) * R(), pick = (l) => l[Math.floor(R() * l.length)];
function flat() {
  const W = U(5, 12), H = U(5, 10), te = U(.18, .42), ti = U(.08, .15), rooms = [[0, 0, W, H]], inner = [];
  const nSplit = 2 + Math.floor(R() * 4);
  for (let i = 0; i < nSplit; i++) { rooms.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1])); const [x0, y0, x1, y1] = rooms[0], w = x1 - x0, h = y1 - y0; if (w * h < 8 || Math.max(w, h) < 3.6) break; rooms.shift(); if (w > h) { const x = x0 + w * U(.36, .64); inner.push([x, y0, x, y1]); rooms.push([x0, y0, x, y1], [x, y0, x1, y1]); } else { const y = y0 + h * U(.36, .64); inner.push([x0, y, x1, y]); rooms.push([x0, y0, x1, y], [x0, y, x1, y1]); } }
  const free = (len, used, w, near) => { for (let k = 0; k < 40; k++) { const p = U(w / 2 + .3, len - w / 2 - .3); if (p > 0 && used.every(([a, b]) => p + w / 2 + .25 < a || p - w / 2 - .25 > b)) return p; } return null; };
  // where other walls meet a wall: keep openings clear of those points
  const meets = (w) => inner.flatMap((q) => { if (q === w) return []; const vert = w[0] === w[2], qv = q[0] === q[2]; if (vert === qv) return []; const hit = vert ? (Math.abs(q[0] - w[0]) < .01 || Math.abs(q[2] - w[0]) < .01) && q[1] > w[1] && q[1] < w[3] ? q[1] - w[1] : null : (Math.abs(q[1] - w[1]) < .01 || Math.abs(q[3] - w[1]) < .01) && q[0] > w[0] && q[0] < w[2] ? q[0] - w[0] : null; return hit == null ? [] : [[hit - .1, hit + .1]]; });
  const walls = []; const door = U(.78, .92);
  const outer = [[0, 0, W, 0], [W, 0, W, H], [W, H, 0, H], [0, H, 0, 0]], e = Math.floor(R() * 4);
  outer.forEach((w, i) => { const L = Math.hypot(w[2] - w[0], w[3] - w[1]), used = inner.flatMap((q) => { const l = []; for (const [x, y] of [[q[0], q[1]], [q[2], q[3]]]) { const d = Math.abs((x - w[0]) * (w[3] - w[1]) - (y - w[1]) * (w[2] - w[0])) / L; if (d < .01) { const u = ((x - w[0]) * (w[2] - w[0]) + (y - w[1]) * (w[3] - w[1])) / L; l.push([u - .1, u + .1]); } } return l; }), ops = [];
    if (i === e) { const p = free(L, used, .95); if (p) { ops.push(['door', p, .95, -1, Math.round(R())]); used.push([p - .48, p + .48]); } }
    else for (let k = 0; k < (L > 7 ? 2 : 1); k++) { const ww = U(.7, 2.1), p = free(L, used, ww); if (p) { ops.push(['window', p, ww]); used.push([p - ww / 2, p + ww / 2]); } }
    walls.push([...w, te, ops]); });
  for (const w of inner) { const L = Math.hypot(w[2] - w[0], w[3] - w[1]), used = meets(w), ops = [], n = L > 5 ? 2 : 1; for (let k = 0; k < n; k++) { const pass = R() < .2, ww = pass ? U(.9, 1.4) : door, p = free(L, used, ww); if (p) { ops.push(pass ? ['passage', p, ww] : ['door', p, ww, pick([-1, 1]), Math.round(R())]); used.push([p - ww / 2, p + ww / 2]); } } walls.push([...w, ti, ops]); }
  let stubs = 0; if (R() < .5) { for (const s of [[0, H * .5, -U(.6, 1.2), H * .5, ti], [W, H * .3, W + U(.6, 1.2), H * .3, ti]]) if (inner.every((q) => Math.abs(q[1] - s[1]) > .4)) { walls.push([...s, []]); stubs++; } }
  return { walls, stubs, text: rooms.map(([a, b, c, d]) => [pick(['RUM', 'KÖK', 'SOVRUM', 'HALL', 'BAD', 'VARDAGSRUM']), (a + c) / 2, (b + d) / 2]), boxes: R() < .6 ? [[te / 2 + .02, H - te / 2 - .02 - .6 - .01, .6, .6]] : [] };
}
let full = 0, roomsOk = 0, opHit = 0, opAll = 0, opExtra = 0, errs = []; const t0 = performance.now(); let tmax = 0;
for (let i = 0; i < N; i++) {
  sd = S0 + i * 7919; for (let k = 0; k < 5; k++) R(); reseed(S0 + i);
  const P = flat(), style = { ink: pick(['#000', '#111', '#222', '#3a3a3a', '#4a4038']), fill: pick([undefined, undefined, '#dfe9e6', '#efe7d8', '#cfdfe4']), header: R() < .4, sill: R() < .4 }, kind = pick(['clean', 'screen', 'paper', 'shot', 'tilt']);
  let im = await raster(svgOf(P, kind === 'clean' ? U(34, 80) : 90, 1.6, style).svg);
  if (kind !== 'clean') im = await jpeg(photo(im, { w: 1500, h: pick([1500, 2000]), rot: kind === 'tilt' ? U(-12, 12) : U(-3, 3), p: U(-.1, .1), q: U(-.1, .1), light: U(.1, .35), shadow: kind === 'paper' && R() < .5 ? U(.2, .4) : 0, moire: kind === 'paper' ? 0 : U(4, 15), noise: U(4, 14), white: U(195, 235), black: U(18, 42), around: U(20, 130), fill: U(.7, .92), tint: [1, U(.95, 1), U(.86, 1)] }), 80, U(.4, 1.1));
  if (kind === 'shot') im = letterbox(im, 300, 300);
  const main = P.stubs ? P.walls.slice(0, -P.stubs) : P.walls, ops = main.flatMap((w) => w[5]), T = analyzeFloor({ walls: main.map(([ax, ay, bx, by, t]) => ({ a: [ax, ay], b: [bx, by], t, openings: [] })) }).rooms.filter((r) => r.area > .6).map((r) => r.area).sort((a, b) => b - a);
  const t1 = performance.now(), d = readPhoto(im); tmax = Math.max(tmax, performance.now() - t1); const s = d.mpp || 1, got = d.walls.length ? analyzeFloor({ walls: d.walls.map((w) => ({ a: w.a.map((v) => v * s), b: w.b.map((v) => v * s), t: w.t * s, openings: [] })) }).rooms.filter((r) => r.area > .6).map((r) => r.area).sort((a, b) => b - a) : [];
  const tt = T.reduce((a, b) => a + b, 0), gg = got.reduce((a, b) => a + b, 0), rOk = got.length === T.length && T.every((a, k) => Math.abs(got[k] / gg - a / tt) < .03), cnt = (l, t) => l.filter((q) => q === t).length, A = ops.map((o) => o[0]), B = d.walls.flatMap((w) => w.openings.map((o) => o.type));
  let hit = 0; for (const t of ['door', 'window', 'passage']) hit += Math.min(cnt(A, t), cnt(B, t)); opHit += hit; opAll += A.length; opExtra += Math.max(0, B.length - hit); if (rOk) roomsOk++; const ok = rOk && hit === A.length && B.length === A.length; if (ok) full++;
  else { errs.push(`${i} ${kind}: rooms ${got.length}/${T.length}${rOk ? '' : ' x'}, openings right ${hit}/${A.length}, found ${B.length}; size x${Math.sqrt(gg / tt).toFixed(2)}`); }
}
console.log(errs.join('\n')); console.log(`every room and opening right: ${full}/${N} | all rooms right: ${roomsOk}/${N} | openings right: ${opHit}/${opAll} (${(100 * opHit / opAll).toFixed(1)}%), extra ${opExtra} | ${((performance.now() - t0) / N / 1000).toFixed(1)} s each, slowest read ${(tmax / 1000).toFixed(1)} s`);
