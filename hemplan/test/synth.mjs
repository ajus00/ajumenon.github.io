import { PLANS, svgOf } from './plans.mjs'; import { raster, photo, letterbox, jpeg, reseed } from './distort.mjs'; import { readPhoto } from '../src/detect.js'; import { analyzeFloor } from '../src/geom.js'; 
const only = process.argv[2];
const CASES = {
  clean: async (P) => raster(svgOf(P, 60).svg),
  header: async (P) => raster(svgOf(P, 60, 1.6, { header: true, fill: '#cfe0df', sill: true }).svg),
  lowres: async (P) => jpeg(await raster(svgOf(P, 34).svg), 70),
  screen: async (P) => jpeg(photo(await raster(svgOf(P, 90, 1.6, { header: true, fill: '#c9dcdb' }).svg), { rot: -1.2, p: .05, q: .06, light: .22, moire: 14, noise: 10, white: 205, black: 24, around: 90, tint: [1, .98, .93] }), 82, .8),
  paper: async (P) => jpeg(photo(await raster(svgOf(P, 90, 1.6, { header: true }).svg), { rot: 2.5, p: -.08, q: .1, light: .3, shadow: .4, noise: 14, white: 225, black: 40, around: 70, tint: [1, .96, .86] }), 80, 1.0),
  tilted: async (P) => jpeg(photo(await raster(svgOf(P, 90).svg), { rot: 9, p: .12, q: -.1, light: .2, noise: 10, white: 215, black: 35, around: 50 }), 80, .8),
  shot: async (P) => letterbox(await jpeg(photo(await raster(svgOf(P, 80, 1.6, { header: true, fill: '#dfe7dd' }).svg), { w: 1206, h: 1600, rot: .8, p: .03, q: .03, light: .25, moire: 12, noise: 8, white: 200, black: 22, around: 120 }), 80, .8), 500, 520),
};
let bad = 0, n = 0;
for (const [pn, P] of Object.entries(PLANS)) {
  const main = P.stubs ? P.walls.slice(0, -P.stubs) : P.walls, truth = analyzeFloor({ walls: main.map(([ax, ay, bx, by, t]) => ({ a: [ax, ay], b: [bx, by], t, openings: [] })) }), tr = truth.rooms.map((r) => r.area).sort((a, b) => b - a), tot = tr.reduce((a, b) => a + b, 0), ops = main.flatMap((w) => w[5]), cnt = (t) => ops.filter((o) => o[0] === t).length;
  for (const [cn, make] of Object.entries(CASES)) {
    if (only && !(pn + '/' + cn).includes(only)) continue;
    reseed(7); const img = await make(P), d = readPhoto(img), r = { image: d.pic, info: d.info }, s = d.mpp; n++;
    const an = d.walls.length ? analyzeFloor({ walls: d.walls.map((w) => ({ a: w.a.map((v) => v * s), b: w.b.map((v) => v * s), t: w.t * s, openings: [] })) }) : { rooms: [] };
    const got = an.rooms.filter((x) => x.area > .6).map((x) => x.area).sort((a, b) => b - a), gt = got.reduce((a, b) => a + b, 0), o2 = d.walls.flatMap((w) => w.openings), c2 = (t) => o2.filter((o) => o.type === t).length;
    // compare shapes with the scale taken out: room shares of the total
    const share = got.length === tr.length ? Math.max(...tr.map((a, i) => Math.abs(got[i] / gt - a / tot))) : 9, lin = Math.sqrt(gt / tot);
    const ok = got.length === tr.length && share < .02 && c2('window') === cnt('window') && c2('door') === cnt('door') && c2('passage') === cnt('passage') && Math.abs(lin - 1) < .1;
    if (!ok) bad++;
    console.log((ok ? 'ok  ' : 'BAD ') + `${pn}/${cn}`.padEnd(13), `rooms ${got.length}/${tr.length}`, `share err ${(share * 100).toFixed(1)}%`, `size ×${lin.toFixed(3)}`, `win ${c2('window')}/${cnt('window')} door ${c2('door')}/${cnt('door')} open ${c2('passage')}/${cnt('passage')}`, `tilt ${r.info.tilt} ${d.basis}`);
  }
}
console.log(bad ? `${bad} of ${n} differ` : `all ${n} match`);
