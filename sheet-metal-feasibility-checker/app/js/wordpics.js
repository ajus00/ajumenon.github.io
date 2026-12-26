// A small drawing for the words of the press shop: what the word means is drawn in the accent colour, everything around it
// in grey. No page elements here, only SVG text, so that the page and the saved word list show the same drawings.
import { P, arc, rect } from './sketch.js';
const W = 200, H = 100, TAU = Math.PI * 2, r1 = x => Math.round(x * 10) / 10;
const as = c => (d, x = '') => `<path class="${c}" d="${d}"${x}/>`, metal = as('skm'), tool = as('skt'), hot = as('skq'), open = as('sko'), line = as('skl'), mark = as('skv'), fault = as('skx'), zone = as('skz');
const L = (...p) => P(p), dash = ' stroke-dasharray="4 3"', ring = (x, y, r) => P(arc(x, y, r, 0, TAU, 36), true), say = (x, y, s, a = 'middle') => `<text class="skn" x="${r1(x)}" y="${r1(y)}" text-anchor="${a}">${s}</text>`;
// the piece the word is about, or one of those around it
const piece = on => (on ? hot : tool), sheet = on => (on ? hot : metal);
// an arrow from a to b; two: a head at both ends
const tip = (x, y, dx, dy) => `<path class="skd" d="${P([[x - dx * 8 - dy * 4, y - dy * 8 + dx * 4], [x, y], [x - dx * 8 + dy * 4, y - dy * 8 - dx * 4]], true)}"/>`;
function arrow(a, b, two = false) { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), u = [(b[0] - a[0]) / d, (b[1] - a[1]) / d], c = q => [q[0] + u[0] * 6, q[1] + u[1] * 6], e = [b[0] - u[0] * 6, b[1] - u[1] * 6]; return mark(P([two ? c(a) : a, e])) + tip(b[0], b[1], u[0], u[1]) + (two ? tip(a[0], a[1], -u[0], -u[1]) : ''); }
const grey = s => s.replace(/skv/g, 'skl').replace(/skd/g, 'ska');
// sheet seen from its edge: a line with the thickness w
const strip = (p, w, on = false) => { const d = P(p); return `<path class="ske" style="stroke-width:${w + 2.4}" d="${d}"/><path class="${on ? 'skr' : 'sks'}" style="stroke-width:${w}" d="${d}"/>`; };
// the same with one stretch of it in the accent colour, from point a to point b of the line
const partly = (p, w, a, b) => strip(p, w) + `<path class="skr" style="stroke-width:${w}" d="${P(p.slice(a, b + 1))}"/>`;
const round = (x, y, r, a0, a1, n = 8) => arc(x, y, r, a0 * TAU / 360, a1 * TAU / 360, n), spring = (x, y0, y1, w = 5) => line(P(Array.from({ length: 9 }, (_, i) => [x + (i % 2 ? w : -w) * (i > 0 && i < 8 ? 1 : 0), y0 + (y1 - y0) * i / 8])));
const flip = p => p.map(q => [W - q[0], q[1]]).reverse(); // the mirror image, so that a line can go on with it

// ---------- a die in section, with one of its parts in the accent colour ----------
function die(k) {
  const on = q => piece(k === q), shut = k === 'shut', riser = k === 'riser', y = riser ? -4 : 0, R = (x, y0, w, h) => rect(x, y0 + y, w, h), right = shut ? 172 : 194;
  const pin = P([[126, 20 + y], [134, 20 + y], [134, 60 + y], [132.5, 65 + y], [130, 67 + y], [127.5, 65 + y], [126, 60 + y]], true);
  return on('shoe')(R(22, 3, 146, 12)) + on('shoe')(R(22, 76, 146, 13)) + on('post')(R(27, 15, 8, 61)) + on('post')(R(155, 15, 8, 61)) + on('backing')(R(42, 15, 106, 5)) + on('pplate')(R(42, 20, 106, 11)) + [54, 74, 140].map(x => spring(x, 31 + y, 45 + y, 4)).join('')
    + on('dieplate')(R(42, 59, 106, 17)) + open(R(88, 59, 24, 30)) + open(R(125.5, 59, 9, 12)) + on('stripper')(R(42, 45, 106, 9)) + sheet(k === 'coil')(R(6, 54, right - 6, 5)) + on('lifter')(P([[62, 59 + y], [70, 59 + y], [70, 76 + y], [62, 76 + y]], true)) + (k === 'lifter' ? spring(66, 76, 89, 3.5) + arrow([66, 57], [66, 39]) : '')
    + on('punch')(P([[87, 20 + y], [113, 20 + y], [113, 24 + y], [110, 24 + y], [110, 58 + y], [90, 58 + y], [90, 24 + y], [87, 24 + y]], true)) + on('pilot')(pin) + sheet(k === 'slug')(R(90, 64, 20, 5)) + sheet(k === 'slug')(R(90, 80, 20, 5))
    + (riser ? hot(rect(30, 86, 26, 12)) + hot(rect(134, 86, 26, 12)) : '') + (shut ? arrow([184, 3], [184, 89], true) + line(L([168, 3], [190, 3])) + line(L([168, 89], [190, 89])) : '');
}
// ---------- the strip from above, moving to the right ----------
const FLAT = [[0, 14], [53, 14], [53, 62], [70, 62], [70, 54], [60, 54], [60, 16], [92, 16], [92, 54], [82, 54], [82, 62], [116, 62], [116, 54], [106, 54], [106, 16], [138, 16], [138, 54], [128, 54], [128, 62], [200, 62], [200, 77], [0, 77]], X4 = [30, 76, 122, 168];
function band(k, more = '') {
  const parts = [[60, 16, 32, 38], [106, 16, 32, 38], [152, 8, 32, 38]].map(q => sheet(k === 'use')(rect(...q))).join('');
  return metal(P(FLAT, true)) + (k === 'use' ? parts : metal(rect(152, 8, 32, 38))) + (k === 'carrier' ? hot(rect(0, 62, W, 15)) : '') + zone(rect(106, 16, 32, 9)) + line(L([106, 25], [138, 25])) + X4.map((x, i) => open(ring(x, i === 3 ? 28 : 37, 5))).join('') + X4.map(x => (k === 'pilot' ? hot : open)(ring(x, 69.5, 4))).join('') + more;
}
// ---------- a press brake in section. dip: how far the punch goes ----------
const SHOULDER = [64, 136], vee = (on = false) => piece(on)(P([[28, 98], [28, 56], [SHOULDER[0], 56], [100, 92], [SHOULDER[1], 56], [172, 56], [172, 98]], true)), nose = (y, on = false) => piece(on)(P([[90, 2], [110, 2], [110, y - 26], [102, y], [98, y], [90, y - 26]], true));
const bent = (dip, slope, reach, w) => { const c = [100, dip], a = [100 - reach, dip - reach * slope]; return strip([a, [96, dip - 4 * slope], c, [104, dip - 4 * slope], [100 + reach, a[1]]], w); };
// ---------- a drawing punch, its ring and the blank holder ----------
function cup(k) {
  const half = [[36, 53], [66, 53], ...round(66, 63, 10, 270, 360).slice(1), [76, 74], ...round(84, 74, 8, 180, 90).slice(1)]; return tool(P([[30, 57], [62, 57], ...round(62, 67, 10, 270, 360), [72, 98], [30, 98]], true)) + tool(P(flip([[30, 57], [62, 57], ...round(62, 67, 10, 270, 360), [72, 98], [30, 98]]), true)) + strip([...half, ...flip(half)], 5) + piece(k === 'holder')(rect(30, 36, 44, 13)) + piece(k === 'holder')(rect(126, 36, 44, 13)) + piece(k === 'draw')(P([[80, 2], [120, 2], [120, 72], [117, 78], [83, 78], [80, 72]], true)) + (k === 'holder' ? arrow([52, 12], [52, 33]) + arrow([148, 12], [148, 33]) : arrow([100, 10], [100, 40]));
}
// ---------- the tensile test: stress against stretch ----------
const PULL = [[26, 90], [44, 46], ...Array.from({ length: 12 }, (_, i) => { const u = (i + 1) / 12; return [44 + 88 * u, 46 - 28 * (1 - (1 - u) ** 2)]; }), [150, 21], [164, 31]], axes = line(L([26, 6], [26, 90], [190, 90])) + mark(P(PULL), ' style="stroke:var(--ink);stroke-width:1.6"'), dot = (x, y) => hot(ring(x, y, 4.5));
// ---------- presses side by side ----------
const frame = (x, w = 48) => line(P([[x, 98], [x, 6], [x + w, 6], [x + w, 98]])) + tool(rect(x + 6, 10, w - 12, 12)) + tool(rect(x + 6, 74, w - 12, 14));
const rollers = (x, r) => tool(ring(x, 50 - r - 3, r)) + tool(ring(x, 50 + r + 3, r)) + line(L([x - 3, 50 - r - 3], [x + 3, 50 - r - 3])) + line(L([x - 3, 50 + r + 3], [x + 3, 50 + r + 3]));

const PIC = {
  // the part
  blank: () => hot(P([[62, 6], [138, 6], [138, 24], [178, 24], [178, 76], [138, 76], [138, 94], [62, 94], [62, 76], [22, 76], [22, 24], [62, 24]], true)) + [[[62, 24], [138, 24]], [[138, 24], [138, 76]], [[138, 76], [62, 76]], [[62, 76], [62, 24]]].map(p => line(P(p), `${dash} style="stroke:var(--surface);stroke-width:1.6"`)).join(''),
  burr: () => tool(rect(122, 2, 60, 74)) + tool(rect(14, 66, 100, 32)) + metal(P([[14, 40], [110, 40], ...round(110, 48, 8, 270, 360), [118, 64], [14, 64]], true)) + hot(P([[110, 64], [118, 58], [118, 79]], true)) + arrow([84, 88], [112, 73]),
  relief: () => metal(P([[8, 8], [192, 8], [192, 58], [142, 58], [142, 36], [132, 36], [132, 96], [68, 96], [68, 36], [58, 36], [58, 58], [8, 58]], true)) + hot(rect(58, 36, 10, 22)) + hot(rect(132, 36, 10, 22)) + zone(rect(68, 42, 64, 14)) + line(L([68, 42], [132, 42])) + line(L([68, 56], [132, 56])),
  web: () => metal(rect(10, 8, 180, 84)) + hot(rect(90, 26, 14, 48)) + open(rect(32, 26, 58, 48)) + open(rect(104, 26, 58, 48)),
  flange: () => partly([[18, 82], [122, 82], ...round(122, 66, 16, 90, 0).slice(1), [138, 12]], 11, 9, 10),
  hem: () => partly([[18, 74], [140, 74], ...round(140, 63, 11, 90, -90, 10).slice(1), [84, 52]], 9, 1, 12),
  offset: () => partly([[14, 78], [80, 78], ...round(80, 68, 10, 90, 45, 4).slice(1), [107, 45], ...round(114, 52, 10, 225, 270, 4).slice(1), [186, 42]], 10, 1, 9),
  emboss: () => partly([[10, 76], [54, 76], ...round(54, 68, 8, 90, 40, 4).slice(1), [70, 58], ...round(78, 63, 8, 220, 270, 4).slice(1), ...flip([[10, 76], [54, 76], ...round(54, 68, 8, 90, 40, 4).slice(1), [70, 58], ...round(78, 63, 8, 220, 270, 4).slice(1)])], 8, 1, 20),
  half: () => tool(rect(78, 2, 44, 42)) + metal(P([[10, 34], [77, 34], [77, 45], [123, 45], [123, 34], [190, 34], [190, 62], [123, 62], [123, 74], [77, 74], [77, 62], [10, 62]], true)) + hot(rect(77, 45, 46, 29)) + tool(rect(24, 65, 50, 31)) + tool(rect(126, 65, 50, 31)),
  louvre: () => strip([[104, 80], [190, 80]], 7) + partly([[10, 80], [56, 80], ...round(56, 70, 10, 90, 50, 4).slice(1), [84, 52], ...round(94, 62, 14, 230, 270, 4).slice(1), [128, 48]], 7, 1, 11) + arrow([172, 62], [130, 66]),
  collar: () => { const a = [[12, 84], [58, 84], ...round(58, 72, 12, 90, 0).slice(1), [70, 34]]; return partly(a, 9, 1, 10) + partly(flip(a), 9, 0, 9) + line(L([100, 12], [100, 96]), dash); },
  lance: () => strip([[8, 40], [70, 40]], 9) + partly([[8, 40], [92, 40], ...round(92, 52, 12, 270, 360).slice(1), [104, 90]], 9, 1, 10) + strip([[150, 40], [192, 40]], 9) + line(L([114, 40], [144, 40]), dash),
  sink: () => { const a = [[8, 38], [58, 38], [80, 60], [80, 78], [8, 78]]; return metal(P(a, true)) + metal(P(flip(a), true)) + mark(L([58, 38], [80, 60]), ' style="stroke-width:4"') + mark(L([142, 38], [120, 60]), ' style="stroke-width:4"') + line(P([[60, 37], [140, 37], [116, 61], [116, 96], [84, 96], [84, 61]], true), dash); },
  bore: () => { const a = [[8, 38], [62, 38], [62, 58], [80, 58], [80, 82], [8, 82]]; return metal(P(a, true)) + metal(P(flip(a), true)) + mark(L([62, 38], [62, 58], [80, 58]), ' style="stroke-width:4"') + mark(L([138, 38], [138, 58], [120, 58]), ' style="stroke-width:4"'); },
  grain: () => metal(rect(10, 10, 180, 66)) + [20, 30, 40, 50, 60].map(y => line(L([16, y + 3], [184, y + 3]))).join('') + arrow([40, 89], [160, 89], true),
  // bending
  t: () => metal(rect(10, 26, 120, 22)) + line(L([130, 26], [160, 26])) + line(L([130, 48], [160, 48])) + arrow([152, 26], [152, 48], true) + say(164, 42, 't', 'start') + line(L([10, 48], [10, 84])) + line(L([54, 48], [54, 84])) + arrow([10, 76], [54, 76], true) + say(62, 81, '2 t', 'start'),
  rt: () => { const c = [96, 34]; return strip([[8, 85], [96, 85], ...round(96, 34, 51, 90, 0, 14).slice(1), [147, 4]], 26) + arrow(c, [96 + 38 * Math.SQRT1_2, 34 + 38 * Math.SQRT1_2]) + say(90, 38, 'R', 'end') + arrow([24, 72], [24, 98], true) + say(34, 90, 't', 'start'); },
  k: () => strip([[4, 70], [104, 70], ...round(104, 12, 58, 90, 0, 14).slice(1), [162, 0]], 40) + mark(P([[4, 66], [104, 66], ...round(104, 12, 54, 90, 0, 14).slice(1), [158, 0]]), dash) + arrow([76, 50], [76, 66], true) + say(84, 63, 'K · t', 'start') + arrow([22, 50], [22, 90], true) + say(30, 86, 't', 'start'),
  neutral: () => strip([[8, 85], [96, 85], ...round(96, 34, 51, 90, 0, 14).slice(1), [147, 4]], 26) + mark(P([[8, 82], [96, 82], ...round(96, 34, 48, 90, 0, 14).slice(1), [144, 4]]), dash),
  allow: () => partly([[14, 80], [92, 80], ...round(92, 44, 36, 90, 0, 14).slice(1), [128, 8]], 15, 1, 15) + line(L([92, 44], [92, 94])) + line(L([92, 44], [142, 44])),
  spring: () => strip([[14, 86], [88, 86], ...round(88, 70, 16, 90, 22).slice(1), [128.5, 9]], 9) + line(L([104, 74], [104, 8]), dash) + mark(P(arc(88, 86, 70, -1.34, -1.12, 6))) + tip(118.6, 23.2, 0.9, 0.44),
  over: () => strip([[14, 86], [88, 86], ...round(88, 70, 16, 90, -20).slice(1), [81, 10]], 9) + line(L([104, 74], [104, 8]), dash) + mark(P(arc(88, 86, 70, -1.34, -1.5, 6))) + tip(92.9, 16.2, -1, 0.07),
  air: () => vee() + bent(72, 0.52, 62, 7) + nose(68) + mark(ring(100, 74, 13)) + mark(ring(65, 53, 7)) + mark(ring(135, 53, 7)),
  bottom: () => vee() + bent(86, 1, 50, 7) + nose(81) + mark(L([68, 60], [90, 82]), ' style="stroke-width:4"') + mark(L([132, 60], [110, 82]), ' style="stroke-width:4"'),
  coin: () => vee() + bent(87, 1, 50, 7) + nose(85, true) + arrow([72, 6], [72, 36]) + arrow([128, 6], [128, 36]),
  v: () => vee(true) + bent(50, 0, 74, 7) + nose(38) + arrow([SHOULDER[0], 68], [SHOULDER[1], 68], true) + say(100, 86, 'V'),
  brake: () => tool(rect(14, 4, 172, 22)) + hot(P([[24, 26], [176, 26], [176, 40], [172, 46], [28, 46], [24, 40]], true)) + metal(rect(56, 46, 88, 24)) + tool(rect(20, 72, 20, 12)) + tool(rect(160, 72, 20, 12)) + tool(rect(14, 84, 172, 14)) + metal(P([[56, 70], [144, 70], [156, 86], [44, 86]], true)) + arrow([190, 30], [190, 58]),
  restrike: () => tool(P([[14, 44], [84, 44], ...round(84, 58, 14, 270, 360), [98, 98], [14, 98]], true)) + strip([[14, 38], [84, 38], ...round(84, 58, 20, 270, 360, 10).slice(1), [104, 92]], 9) + hot(P([[112, 4], [160, 4], [160, 74], [112, 74], [112, 48], [104, 40], [96, 33], [100, 29], [112, 26]], true)) + grey(arrow([136, 14], [136, 60])),
  // ways to make it
  prog: () => tool(rect(38, 4, 156, 13)) + [[52, 12], [84, 20], [118, 14], [150, 22]].map(([x, w]) => tool(rect(x, 17, w, 30))).join('') + tool(rect(38, 54, 156, 20)) + strip([[14, 50], [176, 50]], 4) + metal(ring(16, 66, 14)) + line(ring(16, 66, 9)) + line(ring(16, 66, 4.5)) + strip([[178, 82], [190, 82], [194, 80], [194, 92]], 4, true) + arrow([60, 88], [120, 88]),
  compound: () => tool(rect(20, 2, 160, 10)) + hot(rect(40, 12, 24, 36)) + hot(rect(136, 12, 24, 36)) + hot(rect(92, 12, 16, 42)) + metal(rect(8, 50, 184, 7)) + tool(rect(66, 57, 24, 32)) + tool(rect(110, 57, 24, 32)) + tool(rect(20, 88, 160, 10)) + line(L([65, 50], [65, 57])) + line(L([135, 50], [135, 57])) + line(L([91, 50], [91, 57])) + line(L([109, 50], [109, 57])),
  transfer: () => tool(rect(8, 4, 184, 12)) + [28, 82, 136].map(x => tool(rect(x, 16, 36, 18))).join('') + [28, 82, 136].map(x => tool(rect(x, 74, 36, 14))).join('') + tool(rect(8, 88, 184, 10)) + strip([[32, 69], [60, 69]], 4) + strip([[84, 69], [104, 69], ...round(104, 63, 6, 90, 0).slice(1), [110, 52]], 4) + strip([[142, 52], [142, 63], ...round(148, 63, 6, 180, 90).slice(1), [160, 69], ...round(160, 63, 6, 90, 0).slice(1), [166, 52]], 4) + mark(L([14, 44], [186, 44]), ' style="stroke-width:4"') + [22, 72, 126, 178].map(x => mark(L([x, 44], [x, 64]), ' style="stroke-width:4"')).join(''),
  turret: () => metal(rect(8, 10, 184, 80)) + [[38, 26], [52, 26], [66, 26], [80, 26], [94, 26], [108, 26], [122, 26], [122, 40], [122, 54]].map(([x, y]) => open(rect(x, y, 16, 16))).join('') + hot(rect(122, 66, 16, 16)) + [40, 58, 76].map(x => open(ring(x, 66, 6))).join('') + arrow([156, 40], [156, 74]),
  laser: () => metal(P([[10, 62], [160, 62], [190, 90], [40, 90]], true)) + tool(P([[86, 4], [114, 4], [114, 26], [104, 42], [96, 42], [86, 26]], true)) + mark(L([100, 42], [100, 75]), ' style="stroke-width:3"') + mark(P([[60, 70], [92, 70], [100, 75], [112, 84], [76, 84]])),
  line: () => frame(6, 54) + frame(73, 54) + frame(140, 54) + strip([[20, 68], [46, 68]], 4) + strip([[86, 68], [106, 68], ...round(106, 62, 6, 90, 0).slice(1), [112, 52]], 4) + strip([[155, 52], [155, 62], ...round(161, 62, 6, 180, 90).slice(1), [173, 68], ...round(173, 62, 6, 90, 0).slice(1), [179, 52]], 4) + [[50, 84], [117, 151]].map(([a, b]) => arrow([a, 42], [b, 42])).join(''),
  fine: () => hot(rect(16, 6, 58, 33)) + hot(rect(126, 6, 58, 33)) + hot(P([[56, 39], [64, 39], [60, 45]], true)) + hot(P([[136, 39], [144, 39], [140, 45]], true)) + metal(rect(8, 41, 184, 15)) + tool(rect(77, 2, 46, 40)) + tool(rect(16, 57, 59, 40)) + tool(rect(125, 57, 59, 40)) + hot(rect(77, 57, 46, 40)) + line(L([76, 41], [76, 56])) + line(L([124, 41], [124, 56])),
  roll: () => strip([[4, 50], [196, 50]], 4) + rollers(32, 17) + rollers(78, 17) + rollers(124, 17) + rollers(170, 17) + arrow([90, 95], [126, 95]),
  redraw: () => strip([[8, 90], [46, 90]], 5) + strip([[60, 56], [66, 56], [66, 90], [112, 90], [112, 56], [118, 56]], 5) + strip([[138, 14], [144, 14], [144, 90], [176, 90], [176, 14], [182, 14]], 5, true) + arrow([92, 34], [130, 34]),
  hydro: () => tool(P([[24, 98], [24, 40], [60, 40], [66, 46], [66, 78], [74, 84], [126, 84], [134, 78], [134, 46], [140, 40], [176, 40], [176, 98]], true)) + strip([[30, 36], [58, 36], ...round(58, 48, 12, 270, 360, 5).slice(1), [70, 70], [80, 80], [120, 80], [130, 70], [130, 48], ...round(142, 48, 12, 180, 270, 5).slice(1), [170, 36]], 5) + tool(rect(24, 8, 152, 14)) + [84, 100, 116].map(x => arrow([x, 26], [x, 66])).join(''),
  cutoff: () => band('', hot(rect(164, 47, 8, 14))),
  piercing: () => metal(rect(8, 22, 184, 56)) + [40, 84].map(x => open(ring(x, 50, 13))).join('') + hot(ring(150, 50, 13)) + arrow([150, 68], [150, 96]),
  blanking: () => metal(rect(4, 10, 192, 62)) + open(ring(36, 41, 8)) + open(rect(76, 21, 48, 40)) + open(rect(140, 21, 48, 40)) + hot(rect(76, 32, 48, 40)) + open(ring(100, 52, 8)) + arrow([100, 74], [100, 98]),
  // strip
  coil: () => metal(ring(46, 50, 42)) + [35, 28, 21].map(r => mark(ring(46, 50, r))).join('') + open(ring(46, 50, 14)) + strip([[46, 92], [150, 92]], 4, true) + tool(rect(150, 62, 44, 26)) + tool(rect(150, 94, 44, 6)) + arrow([92, 78], [138, 78]),
  strip: () => band('') + mark(rect(1.5, 12, 197, 67), ' style="stroke-width:3"') + arrow([70, 90], [130, 90]),
  station: () => band('', mark(rect(99, 6, 46, 78), ' style="stroke-width:3"')), pitch: () => band('', line(L([76, 74], [76, 96])) + line(L([122, 74], [122, 96])) + arrow([76, 90], [122, 90], true)), carrier: () => band('carrier'), skeleton: () => hot(rect(4, 10, 192, 80)) + [14, 74, 134].map(x => open(P([[x, 20], [x + 30, 20], [x + 30, 38], [x + 50, 38], [x + 50, 80], [x, 80]], true))).join(''), use: () => band('use'),
  strap: () => metal(rect(0, 2, W, 11)) + metal(rect(0, 87, W, 11)) + [50, 150].map(x => { const a = [[x + 26, 13], [x + 30, 20], [x + 26, 24], [x + 16, 23], [x + 14, 30]], b = a.map(q => [2 * x - q[0], 100 - q[1]]); return strip(a, 5, true) + strip(b, 5, true) + metal(ring(x, 50, 24)) + metal(ring(x, 50, 15)); }).join(''),
  link: () => metal(P([[8, 16], [52, 16], [52, 40], [74, 40], [74, 16], [118, 16], [118, 40], [140, 40], [140, 16], [184, 16], [184, 84], [140, 84], [140, 60], [118, 60], [118, 84], [74, 84], [74, 60], [52, 60], [52, 84], [8, 84]], true)) + hot(rect(52, 40, 22, 20)) + hot(rect(118, 40, 22, 20)) + [30, 96, 162].map(x => open(ring(x, 50, 8))).join(''),
  joint: () => metal(rect(4, 10, 192, 80)) + open(P([[30, 24], [104, 24], [104, 46], [30, 46]], true)) + open(P([[96, 24], [170, 24], [170, 74], [148, 74], [148, 46], [96, 46]], true)) + hot(rect(96, 24, 8, 22)) + arrow([100, 82], [100, 50]),
  pilot: () => die('pilot'), notch: () => band('', hot(rect(92, 14, 14, 48))),
  idle: () => tool(rect(8, 4, 184, 14)) + [24, 116, 162].map(x => tool(rect(x, 18, 16, 36))).join('') + mark(rect(70, 18, 16, 36), ' stroke-dasharray="4 3"') + strip([[4, 58], [196, 58]], 5) + tool(rect(8, 62, 184, 30)),
  slug: () => die('slug'),
  // die
  punch: () => die('punch'), dieplate: () => die('dieplate'), stripper: () => die('stripper'), lifter: () => die('lifter'), shoe: () => die('shoe'), pplate: () => die('pplate'), backing: () => die('backing'), post: () => die('post'), shut: () => die('shut'), riser: () => die('riser'),
  stripping: () => tool(rect(80, 2, 40, 74)) + metal(rect(8, 48, 70, 14)) + metal(rect(122, 48, 70, 14)) + tool(rect(8, 70, 66, 28)) + tool(rect(126, 70, 66, 28)) + grey(arrow([100, 60], [100, 12])) + arrow([44, 14], [44, 45]) + arrow([156, 14], [156, 45]),
  guide: () => strip([[70, 34], [190, 34]], 7) + hot(P([[40, 12], [80, 12], [80, 26], [70, 26], [70, 42], [80, 42], [80, 98], [40, 98]], true)) + tool(rect(8, 56, 30, 42)) + tool(rect(82, 56, 110, 42)),
  clear: () => tool(rect(64, 2, 72, 48)) + metal(rect(8, 50, 184, 14)) + tool(rect(8, 64, 44, 34)) + tool(rect(148, 64, 44, 34)) + hot(rect(52, 64, 12, 34)) + hot(rect(136, 64, 12, 34)) + line(L([64, 50], [64, 98]), dash) + line(L([136, 50], [136, 98]), dash),
  land: () => { const a = [[14, 24], [74, 24], [74, 50], [62, 96], [14, 96]]; return tool(P(a, true)) + tool(P(flip(a), true)) + mark(L([74, 24], [74, 50]), ' style="stroke-width:5"') + mark(L([126, 24], [126, 50]), ' style="stroke-width:5"') + metal(rect(77, 36, 46, 7)) + metal(rect(77, 62, 46, 7)); },
  cam: () => tool(P([[128, 2], [176, 2], [176, 62], [152, 62], [128, 30]], true)) + hot(P([[88, 34], [126, 34], [150, 66], [150, 82], [88, 82]], true)) + hot(rect(62, 50, 26, 12)) + tool(rect(14, 82, 172, 16)) + strip([[18, 78], [44, 78], ...round(44, 68, 10, 90, 0).slice(1), [54, 22]], 6) + grey(arrow([186, 6], [186, 36])) + arrow([112, 26], [70, 26]),
  insert: () => tool(rect(12, 14, 176, 72)) + hot(rect(62, 26, 76, 48)) + open(ring(108, 50, 13)) + open(ring(34, 50, 9)) + open(ring(166, 50, 9)),
  shim: () => tool(P([[12, 44], [66, 44], [66, 92], [134, 92], [134, 44], [188, 44], [188, 98], [12, 98]], true)) + tool(rect(68, 14, 64, 70)) + hot(rect(68, 85, 64, 6)),
  stroke: () => line(P([[20, 98], [20, 4], [180, 4], [180, 98]])) + tool(rect(52, 14, 96, 18)) + tool(rect(52, 82, 96, 16)) + line(rect(52, 58, 96, 18), dash) + arrow([100, 34], [100, 76], true),
  ram: () => line(P([[20, 98], [20, 4], [180, 4], [180, 98]])) + hot(rect(48, 12, 104, 22)) + tool(rect(66, 34, 68, 14)) + tool(rect(66, 68, 68, 14)) + tool(rect(40, 82, 120, 16)) + arrow([168, 14], [168, 44], true),
  window: () => line(ring(100, 50, 40)) + mark(P(round(100, 50, 40, 180, 360, 24)), ' style="stroke-width:6"') + line(L([100, 50], [100, 10])) + tool(ring(100, 50, 5)) + tool(ring(100, 10, 5)) + strip([[4, 50], [46, 50]], 4) + arrow([66, 34], [90, 34]),
  hrc: () => tool(rect(20, 58, 160, 36)) + open(P([[84, 58], [116, 58], [100, 72]], true)) + hot(P([[82, 4], [118, 4], [118, 53], [100, 70], [82, 53]], true)) + arrow([140, 14], [140, 46]),
  load: () => tool(rect(14, 14, 172, 72)) + [[40, 34], [40, 66], [76, 50], [150, 50]].map(([x, y]) => open(ring(x, y, 7))).join('') + line(L([100, 8], [100, 92]), dash) + line(L([8, 50], [192, 50]), dash) + hot(ring(70, 50, 5)) + arrow([100, 26], [70, 26]),
  gas: () => tool(rect(30, 10, 60, 14)) + hot(rect(42, 44, 36, 50)) + tool(rect(54, 24, 12, 22)) + line(L([42, 54], [78, 54])) + arrow([110, 78], [110, 30]) + grey([126, 146, 166].map(x => arrow([x, 78], [x, 30])).join('')),
  dowel: () => tool(rect(24, 14, 152, 34)) + tool(rect(24, 48, 152, 40)) + hot(rect(56, 14, 16, 66)) + tool(P([[122, 14], [146, 14], [146, 28], [140, 28], [140, 78], [128, 78], [128, 28], [122, 28]], true)) + [56, 62, 68, 74].map(y => line(L([128, y], [140, y - 3]))).join(''),
  // material and drawing
  Rp: () => axes + line(L([26, 46], [44, 46]), dash) + dot(44, 46), Rm: () => axes + line(L([26, 18], [132, 18]), dash) + dot(132, 18), A: () => axes + line(L([164, 31], [150, 90]), dash) + arrow([26, 90], [150, 90], true), n: () => axes + mark(P(PULL.slice(1, 14)), ' style="stroke-width:5"'),
  dp: () => metal(rect(10, 8, 180, 84)) + [[10, 34, 46, 26, 62, 8], [46, 26, 70, 48, 104, 36, 112, 8], [70, 48, 60, 92], [104, 36, 142, 54, 190, 40], [142, 54, 132, 92], [70, 48, 96, 70, 132, 92]].map(q => line(P(q.reduce((a, v, i) => (i % 2 ? a[a.length - 1].push(v) : a.push([v]), a), [])))).join('') + [[46, 26, 9, 6], [70, 48, 8, 10], [104, 36, 10, 6], [142, 54, 9, 8], [96, 70, 11, 6], [160, 24, 8, 5], [30, 70, 8, 6], [164, 78, 9, 5]].map(([x, y, a, b]) => hot(P(arc(0, 0, 1, 0, TAU, 14).map(p => [x + a * p[0], y + b * p[1]]), true))).join(''),
  neck: () => metal(P([[6, 26], [70, 26], ...arc(100, 10, 34, 2.65, 0.49, 10).map(q => [q[0], q[1] - 6]).slice(1, -1), [130, 26], [194, 26], [194, 74], [130, 74], ...arc(100, 90, 34, -0.49, -2.65, 10).map(q => [q[0], q[1] + 6]).slice(1, -1), [70, 74], [6, 74]], true)) + hot(rect(92, 38, 16, 24)) + arrow([40, 50], [10, 50]) + arrow([160, 50], [190, 50]),
  strain: () => metal(rect(20, 14, 100, 24)) + metal(rect(20, 56, 100, 24)) + hot(rect(120, 56, 40, 24)) + arrow([164, 68], [190, 68]) + line(L([120, 8], [120, 90]), dash),
  r: () => metal(rect(20, 10, 160, 22)) + line(rect(20, 62, 160, 22), dash) + hot(rect(48, 63, 104, 20)) + arrow([22, 48], [46, 48]) + arrow([178, 48], [154, 48]),
  dr: () => metal(P(Array.from({ length: 72 }, (_, i) => { const a = i / 72 * TAU, q = 38 + 5 * Math.cos(4 * a); return [100 + q * Math.cos(a), 50 + q * Math.sin(a)]; }), true)) + open(ring(100, 50, 22)) + mark(ring(100, 50, 38), dash) + arrow([8, 50], [48, 50]),
  ear: () => { const top = Array.from({ length: 41 }, (_, i) => [50 + 100 * i / 40, 24 + 7 * Math.cos(i / 40 * 2 * TAU)]); return metal(P([...top, [150, 84], ...round(140, 84, 10, 0, 90), ...round(60, 84, 10, 90, 180)], true)) + mark(P(top), ' style="stroke-width:4"') + line(L([44, 34], [156, 34]), dash); },
  ldr: () => mark(ring(100, 50, 44)) + metal(ring(100, 50, 22)) + grey(arrow([56, 50], [144, 50], true)) + arrow([78, 62], [122, 62], true),
  holder: () => cup('holder'), draw: () => cup('draw'),
  flc: () => line(L([10, 90], [190, 90])) + line(L([90, 4], [90, 90])) + zone(P([[18, 4], [90, 56], [186, 30], [186, 4]], true)) + mark(P([[18, 4], [54, 30], [80, 50], [90, 56], [104, 52], [140, 41], [186, 30]]), ' style="stroke-width:3.4"') + dot(66, 70).replace('skq', 'skt') + fault(L([128, 18], [138, 28])) + fault(L([138, 18], [128, 28])),
};
// the drawing of a word, or nothing
export const wordPic = id => (PIC[id] ? `<svg class="wp" viewBox="0 0 ${W} ${H}" aria-hidden="true">${PIC[id]()}</svg>` : '');
export const DRAWN = Object.keys(PIC);
// how a way of making the part works: one drawing for each step, with a line below it
const BRAKE = ['brake', 'A press brake makes one straight bend at a time.'], STEPS = {
  laser: () => [['laser', 'A laser cuts the flat blank. No tool of its own, so a change is free.']], turret: o => [['turret', o.note]], compound: o => [[o.how, o.note]], line: o => [['line', o.note]],
  // a strip can leave the draws or some of the bends to other tools
  prog: o => (/draw die/.test(o.name) ? [['blanking', 'The strip only gives the round blanks.'], ['draw', 'Separate dies draw the cup.']] : /press brake/.test(o.name) ? [['prog', 'The strip moves on by one step at every stroke. It leaves some bends open.']] : [['prog', 'The strip moves on by one step at every stroke, and a finished part falls out at the end.']]),
  transfer: () => [['transfer', 'Grippers carry the loose parts from die to die in one large press. For parts that a strip cannot carry.']], fine: () => [['fine', 'The sheet is clamped hard while it is cut. Smooth, square edges, worth it when the edge has to work as a surface.']],
  roll: () => [['roll', 'Pairs of rolls bend a long strip a little more at every step. Holes are punched before the rolls.']], 'draw-single': o => [['draw', o.note]], hydro: () => [['hydro', 'Oil or a roller presses the sheet into one half of a tool. Slow, but the tool is cheap.']],
};
export const howItWorks = o => [...(STEPS[o.id] ? STEPS[o.id](o) : []), ...(/press brake/.test(o.name) ? [BRAKE] : [])];
