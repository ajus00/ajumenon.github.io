// Two small pictures for every finding: how it is drawn now, and how it works. They are drawn to scale from the numbers
// of the part itself, so a hole that is 4 mm too close looks 4 mm too close. No page elements here, only SVG text.
import { figure } from './words.js';
const TAU = Math.PI * 2, W = 200, H = 136, SIZE = 20; // SIZE: the largest size the labels are shown in (see .skn in the style sheet), so that they never run into the drawing
const wide = s => [...s].reduce((a, c) => a + (/[mw]/.test(c) ? 0.86 : /[.,il\s]/.test(c) ? 0.3 : /[Ø°±\dA-Z]/.test(c) ? 0.64 : 0.57), 0) * SIZE;
const f = (x, d = 2) => figure(x, d);
const r1 = x => Math.round(x * 10) / 10;
export const P = (L, close = false) => 'M' + L.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L') + (close ? 'Z' : '');
export const arc = (cx, cy, r, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const ellipse = (cx, cy, rx, ry) => P(Array.from({ length: 40 }, (_, i) => [cx + rx * Math.cos(i / 40 * TAU), cy + ry * Math.sin(i / 40 * TAU)]), true);
const metal = (d, x = '') => `<path class="skm" d="${d}"${x}/>`, tool = d => `<path class="skt" d="${d}"/>`, thin = L => `<path class="skl" d="${P(L)}"/>`, dash = L => `<path class="skl" stroke-dasharray="4 3" d="${P(L)}"/>`, zone = d => `<path class="skz" d="${d}"/>`;
export const rect = (x, y, w, h) => P([[x, y], [x + w, y], [x + w, y + h], [x, y + h]], true);
const text = (x, y, s, a = 'middle') => `<text class="skn" x="${r1(x)}" y="${r1(y)}" text-anchor="${a}">${s}</text>`;
// a tear: a short zigzag in the colour of a fault
const tear = (x, y, dx, dy) => { const n = [-dy, dx], q = [0, 1, -1, 1, 0].map((k, i) => [x + dx * i / 4 + n[0] * 0.13 * k, y + dy * i / 4 + n[1] * 0.13 * k]); return `<path class="skx" d="${P(q)}"/>`; };
const head = (x, y, dx, dy) => `<path class="ska" d="${P([[x - dx * 6 - dy * 2.6, y - dy * 6 + dx * 2.6], [x, y], [x - dx * 6 + dy * 2.6, y - dy * 6 - dx * 2.6]], true)}"/>`;
// dimension lines; a short one gets its arrows and its number outside
function across(x0, x1, y, s, from = null) {
  const a = Math.min(x0, x1), b = Math.max(x0, x1), ext = from != null ? thin([[x0, from], [x0, y + 4]]) + thin([[x1, from], [x1, y + 4]]) : '', w = wide(s); if (b - a >= 24) { const mid = Math.max(w / 2 + 2, Math.min(W - w / 2 - 2, (a + b) / 2)); return ext + thin([[a, y], [b, y]]) + head(a, y, -1, 0) + head(b, y, 1, 0) + text(mid, y + 17, s); }
  const right = b + 16 + w < W; return ext + thin([[a - 12, y], [a, y]]) + thin([[b, y], [b + 12, y]]) + head(a, y, 1, 0) + head(b, y, -1, 0) + (right ? text(b + 16, y + 5.5, s, 'start') : text(a - 16, y + 5.5, s, 'end'));
}
function upright(y0, y1, x, s, side = 1, from = null) {
  const a = Math.min(y0, y1), b = Math.max(y0, y1), ext = from != null ? thin([[from, y0], [x + 4 * side, y0]]) + thin([[from, y1], [x + 4 * side, y1]]) : '', long = b - a >= 20; return ext + (long ? thin([[x, a], [x, b]]) + head(x, a, 0, -1) + head(x, b, 0, 1) : thin([[x, a - 11], [x, a]]) + thin([[x, b], [x, b + 11]]) + head(x, a, 0, 1) + head(x, b, 0, -1)) + text(x + 6 * side, (a + b) / 2 + 5.5, s, side > 0 ? 'start' : 'end');
}
// an opening: a is half its size along the dimension line, b across it
const opening = (kind, x, y, a, b, bad) => { const r = Math.min(a, b), k = Math.PI / 2, d = kind === 'round' ? ellipse(x, y, a, b) : kind === 'slot' ? P([...arc(x + a - r, y + b - r, r, 0, k), ...arc(x - a + r, y + b - r, r, k, 2 * k), ...arc(x - a + r, y - b + r, r, 2 * k, 3 * k), ...arc(x + a - r, y - b + r, r, 3 * k, 4 * k)], true) : rect(x - a, y - b, 2 * a, 2 * b); return `<path class="skh${bad ? ' skbad' : ''}" d="${d}"/>`; };
// to scale as long as the distance shown stays large enough to see; a very long opening is cut short instead
const scale = (s, whole, far) => (far * whole >= 20 ? Math.min(s, whole) : s);
// how far an opening reaches along a direction and across it
const reach = (h, n) => { const L = Math.hypot(n[0], n[1]) || 1, e = (x, y) => { const q = h.pts.map(p => p[0] * x + p[1] * y); return Math.max(...q) - Math.min(...q); }; return { kind: h.type, w: h.type === 'round' ? h.w : e(n[0] / L, n[1] / L), l: h.type === 'round' ? h.w : e(-n[1] / L, n[0] / L) }; };
const mm = x => f(x); // as on a drawing: millimetres, without the unit

// ---------- section of a 90° bend: base to the left, flange up; origin in the outside corner ----------
function angleSection(R, t, legX, legY, x0, y0, s) {
  const X = x => x0 - x * s, Y = y => y0 - y * s, map = L => L.map(p => [X(p[0]), Y(p[1])]), o = R + t; return P([...map([[legX, 0]]), ...map(arc(o, o, o, -Math.PI / 2, -Math.PI).map(p => [p[0], p[1]])), ...map([[0, legY], [t, legY]]), ...map(R > 0.01 ? arc(o, o, R, Math.PI, Math.PI * 1.5) : [[t, t]]), ...map([[legX, t]])], true);
}

// ---------- the pictures. v: the value to show, bad: as it is now ----------
const PIC = {
  // looking at the flat face; the outside of the bent part is the line on the left
  holeBend({ w, l, kind, sb, need, now, cross }, v, bad) {
    const far = Math.max(now, need), s = scale(Math.min(150 / (far + 0.75 * w), 60 / w), 77 / l, far), x0 = 26, y0 = 8, h = 92, cy = y0 + h / 2, hx = x0 + v * s, rw = w * s / 2, rh = l * s / 2, pull = bad ? (cross ? 1.32 : 1.16) : 1;
    return metal(rect(x0, y0, W - x0 - 4, h)) + zone(rect(x0, y0, sb * s, h)) + thin([[x0 + sb * s, y0], [x0 + sb * s, y0 + h]]) + opening(kind, hx - (kind === 'round' ? (pull - 1) * rw * 0.6 : 0), cy, rw * pull, Math.min(rh, h * 0.42), bad) + dash([[hx, cy - 6], [hx, y0 + h + 4]]) + across(x0, hx, y0 + h + 10, mm(v), y0 + h);
  },
  holeEdge({ w, l, kind, need, now }, v, bad) {
    const far = Math.max(now, need), s = scale(Math.min(130 / (far + 0.75 * w), 62 / w), 77 / l, far), x0 = 26, y0 = 8, h = 92, cy = y0 + h / 2, hx = x0 + v * s, rw = w * s / 2, rh = Math.min(l * s / 2, h * 0.42), b = bad ? 7 : 0;
    return metal(P([[x0, y0], ...(b ? arc(0, 0, 1, -Math.PI / 2, Math.PI / 2, 12).map(p => [x0 - b * p[0], cy + p[1] * Math.min(rh * 1.25, h / 2 - 2)]) : []), [x0, y0 + h], [W - 4, y0 + h], [W - 4, y0]], true)) + opening(kind, hx, cy, rw, rh, bad) + (bad ? tear(x0 - b, cy, Math.max(4, hx - rw - x0 + b), 0) : '') + dash([[hx, cy], [hx, y0 + h + 4]]) + across(x0, hx, y0 + h + 10, mm(v), y0 + h);
  },
  holeHole({ A, B, need, now }, v, bad) {
    const gap = Math.max(now, need), s = scale(Math.min(168 / (A.w + B.w + gap), 70 / Math.max(Math.min(A.w, A.l), Math.min(B.w, B.l))), 77 / Math.max(A.l, B.l), 2 * gap), y0 = 8, h = 92, cy = y0 + h / 2, x0 = (W - (A.w + B.w + gap) * s) / 2, a = x0 + A.w * s, b = a + v * s, one = (q, x) => opening(q.kind, x, cy, q.w * s / 2, Math.min(q.l * s / 2, h * 0.42), bad), c = (a + b) / 2;
    return metal(rect(4, y0, W - 8, h)) + one(A, a - A.w * s / 2) + one(B, b + B.w * s / 2) + (bad ? tear(c, cy - 16, 0, 32) : '') + across(a, b, y0 + h + 10, mm(v), cy);
  },
  // punch, sheet and die in section
  punch({ t, need, now }, v, bad) {
    const s = Math.min(38 / t, 70 / Math.max(now, need || 0, t)), y = 68, d = v * s, c = W / 2, th = t * s, lean = bad ? 5 : 0; return tool(P([[c - d / 2, 6], [c + d / 2, 6], ...(bad ? [[c + d / 2 + lean, 34]] : []), [c + d / 2, y - 2], [c - d / 2, y - 2], ...(bad ? [[c - d / 2 + lean, 34]] : [])], true)) + (bad ? tear(c - d / 2 + lean - 4, 36, d + 8, 4) : '') + metal(rect(10, y, W - 20, th)) + dash([[c - d / 2, y], [c - d / 2, y + th]]) + dash([[c + d / 2, y], [c + d / 2, y + th]]) + across(c - d / 2, c + d / 2, y + th + 8, `Ø${f(v)}`, y + th);
  },
  radius({ t, need, now, crack }, v, bad) {
    const big = Math.max(now, need), leg = big + t + Math.max(2.2 * t, 0.8 * big), s = Math.min(150 / (leg * 1.25), 112 / leg), x0 = 168, y0 = 122, o = v + t, c = [x0 - o * s, y0 - o * s], k = Math.SQRT1_2, q = [c[0] + v * s * k, c[1] + v * s * k]; let h = metal(angleSection(v, t, leg * 1.25, leg, x0, y0, s));
    if (bad && crack) for (const a of [0.55, 0.8, 1.05]) h += tear(c[0] + o * s * Math.cos(a), c[1] + o * s * Math.sin(a), -Math.cos(a) * t * s * 0.5, -Math.sin(a) * t * s * 0.5);
    return h + (v * s > 14 ? thin([c, q]) + head(q[0], q[1], k, k) + text(c[0] - 4, c[1] - 3, `R ${f(v)}`, 'end') : thin([[q[0] - 26, q[1] - 20], q]) + head(q[0], q[1], 0.79, 0.61) + text(q[0] - 30, q[1] - 20, `R ${f(v)}`, 'end'));
  },
  // inside and outside radius that do not belong together
  uneven({ t, R, out }, v, bad) {
    const o = bad ? out : R + t, big = Math.max(out, R + t), leg = big + 2.4 * t, s = Math.min(150 / (leg * 1.25), 100 / leg), X = x => 168 - x * s, Y = y => 110 - y * s, L = [[leg * 1.25, 0], ...arc(o, o, o, -Math.PI / 2, -Math.PI), [0, leg], [t, leg], ...arc(R + t, R + t, Math.max(R, 0.01), Math.PI, Math.PI * 1.5), [leg * 1.25, t]].map(p => [X(p[0]), Y(p[1])]);
    return metal(P(L, true)) + text(X(R + t) - 6, Y(R + t) - 2, `inside R ${f(R)}`, 'end') + text(X(leg * 1.2), 129, `outside R ${f(o)}`, 'start') + (bad ? `<path class="skx" d="${P(arc(X(o), Y(o), o * s, 0.2, Math.PI / 2 - 0.2))}"/>` : '');
  },
  steps({ t, t2 }, v, bad) {
    const s = 44 / Math.max(t, t2), y = 92, a = t * s, b = (bad ? t2 : t) * s; return metal(P([[14, y], [W - 14, y], [W - 14, y - b], [W / 2, y - b], [W / 2, y - a], [14, y - a]], true)) + upright(y, y - a, 34, mm(t), 1) + upright(y, y - b, W - 72, mm(bad ? t2 : t), 1);
  },
  // looking down on a tab that is bent; the bend starts inside the sheet
  relief({ w, d, z }, v, bad) {
    const s = Math.min(26 / Math.max(w, 0.1), 40 / (z + d)), top = 56, ba = Math.max(10, z * s), x0 = 40, x1 = 104, sw = w * s, sd = ba + d * s, L = bad ? [[6, 6], [W - 6, 6], [W - 6, top + ba], [x1, top + ba], [x1, 128], [x0, 128], [x0, top + ba], [6, top + ba]] : [[6, 6], [W - 6, 6], [W - 6, top + ba], [x1 + sw, top + ba], [x1 + sw, top + ba - sd], [x1, top + ba - sd], [x1, 128], [x0, 128], [x0, top + ba - sd], [x0 - sw, top + ba - sd], [x0 - sw, top + ba], [6, top + ba]];
    return metal(P(L, true)) + zone(rect(x0, top, x1 - x0, ba)) + thin([[x0, top], [x1, top]]) + thin([[x0, top + ba], [x1, top + ba]]) + text(72, top + ba / 2 + 5.5, 'bend') + (bad ? tear(x0, top + ba, -4, -ba - 8) + tear(x1, top + ba, 4, -ba - 8) : across(x0 - sw, x0, top + ba + 12, mm(w)) + upright(top, top - d * s, x1 + sw + 10, mm(d), 1, x1 + sw));
  },
  // sheet across the V of a press brake, before the stroke
  vdie({ t, V, need, now }, v, bad) {
    const s = Math.min(92 / V, 80 / Math.max(need, now)), c = 104, y = 70, half = V * s / 2, end = c - v * s * 0.96, th = Math.max(4, t * s), tilt = bad && v < need ? 9 : 0; return tool(P([[8, y], [c - half, y], [c, y + Math.min(46, half * 1.05)], [c + half, y], [W - 6, y], [W - 6, H], [8, H]], true)) + metal(P([[end, y - th + tilt], [c + 4, y - th + tilt * 0.2], [W - 10, y - th - tilt * 0.5], [W - 10, y - tilt * 0.5], [c + 4, y + tilt * 0.2], [end, y + tilt]], true)) + tool(P([[c - 9, 4], [c + 9, 4], [c + 9, y - th - 22], [c + 1.5, y - th - 1], [c - 1.5, y - th - 1], [c - 9, y - th - 22]], true)) + (bad ? `<path class="skx" d="${P([[end - 7, y - 9], [end - 2, y + 8]])}"/>` : '') + thin([[end, y - th], [end, 20]]) + thin([[end, 24], [c, 24]]) + head(end, 24, -1, 0) + head(c, 24, 1, 0) + text(Math.min((end + c) / 2, c - 13 - wide(mm(v)) / 2), 43, mm(v)) + text(c, H - 4, `V ${f(V)}`);
  },
  // flange wiped down over a block; what is straight below the radius is what the punch can push on
  wipe({ t, R, need, now }, v, bad) {
    const s = 88 / Math.max(need, now, R + 2.5 * t), x0 = 118, y0 = 16, o = R + t, X = x => x0 + x * s, Y = y => y0 + y * s, map = L => L.map(p => [X(p[0]), Y(p[1])]); // outside corner at the top right
    return tool(P([...map([[-o - 60 / s, t], [-o, t], ...arc(-o, o, R, -Math.PI / 2, 0), [-t, 118 / s]]), [X(-o) - 60, Y(118 / s)]], true)) + metal(P(map([[-o - 60 / s, 0], ...arc(-o, o, o, -Math.PI / 2, 0), [0, v], [-t, v], ...arc(-o, o, R, 0, -Math.PI / 2), [-o - 60 / s, t]]), true)) + tool(rect(X(0) + 1, y0 + Math.max(0, v * s - 24) + (bad ? 6 : -18), 22, 60)) + upright(y0, Y(v), X(0) + 34, mm(v), 1, X(0));
  },
  strip({ need, now }, v, bad) {
    const s = Math.min(40 / Math.max(need, now), 14), b = Math.max(3, v * s), y0 = 18, x1 = 138; return metal(P([[8, y0], [x1 + b, y0], [x1 + b, 104], [x1, 104], [x1, y0 + 40], [8, y0 + 40]], true), bad ? ' style="transform-origin:138px 58px"' : '') + (bad ? `<path class="skx" d="${P([[x1 - 4, 92], [x1 + b / 2, 74], [x1 + b + 5, 62]])}"/>` : '') + across(x1, x1 + b, 114, mm(v), 104);
  },
  slot({ need, now }, v) { const s = Math.min(40 / Math.max(need, now), 14), g = Math.max(3, v * s), c = 100; return metal(P([[8, 10], [W - 8, 10], [W - 8, 104], [c + g / 2, 104], [c + g / 2, 44], [c - g / 2, 44], [c - g / 2, 104], [8, 104]], true)) + across(c - g / 2, c + g / 2, 114, mm(v), 104); },
  // the wanted angle, and how far the flange comes back
  spring({ angle, lo, hi, held }, v, bad) {
    const x0 = 48, y0 = 108, L = 90, at = d => { const k = Math.PI - (angle + d) * Math.PI / 180; return [x0 + L * Math.cos(k), y0 - L * Math.sin(k)]; }, w = 7;
    const leg = d => { const e = at(d), n = [-(e[1] - y0) / L * w, (e[0] - x0) / L * w]; return P([[x0, y0], e, [e[0] + n[0], e[1] + n[1]], [x0 + n[0], y0 + n[1]]], true); }, base = metal(rect(x0 - 2, y0 - w / 2, 132, w)), g = bad ? [lo, hi] : [-held, held], Q = Array.from({ length: 9 }, (_, i) => at(g[0] + (g[1] - g[0]) * i / 8));
    return base + `<path class="${bad ? 'skf' : 'skg'}" d="${P([[x0, y0], ...Q], true)}"/>` + `<path class="skm" style="fill-opacity:.55" d="${leg(bad ? (lo + hi) / 2 : 0)}"/>` + dash([[x0, y0], [x0 + (at(0)[0] - x0) * 1.06, y0 + (at(0)[1] - y0) * 1.06]]) + text(W - 6, 30, `target ${f(angle, 0)}°`, 'end') + text(x0 - 2, 133, bad ? `opens ${f(lo, 1)} to ${f(hi, 1)}°` : `holds ±${f(held, 1)}°`, 'start');
  },
  // one corner of an opening, with the die steel around it
  corner({ need, now }, v, bad) {
    const s = 34 / Math.max(need, 0.2), R = Math.min(60, v * s), x0 = 50, y0 = 100, L = [[186, y0], ...(R > 0.5 ? arc(x0 + R, y0 - R, R, Math.PI / 2, Math.PI) : [[x0, y0]]), [x0, 8]]; return tool(rect(8, 8, 180, 120)) + `<path class="sko" d="${P([...L, [186, 8]], true)}"/>` + (bad ? tear(x0, y0, -24, 20) : '') + (R > 12 ? thin([[x0 + R, y0 - R], [x0 + R - R * Math.SQRT1_2, y0 - R + R * Math.SQRT1_2]]) + text(x0 + R + 5, y0 - R + 2, `R ${f(v)}`, 'start') : text(x0 + 16, y0 - 14, `R ${f(v)}`, 'start')) + text(180, 30, 'opening', 'end');
  },
  hem({ t, gap }, v, bad) {
    const s = Math.min(20 / t, 12), g = v * s, th = t * s, x1 = 150, y0 = 96, o = g / 2 + th; return metal(P([[30, y0], [x1, y0], ...arc(x1, y0 - o, o, Math.PI / 2, -Math.PI / 2), [88, y0 - 2 * o], [88, y0 - 2 * o + th], [x1, y0 - 2 * o + th], ...arc(x1, y0 - o, g / 2, -Math.PI / 2, Math.PI / 2), [30, y0 - th]], true)) + (bad ? [-0.5, 0, 0.5].map(a => tear(x1 + o * Math.cos(a), y0 - o + o * Math.sin(a), -Math.cos(a) * th * 0.6, -Math.sin(a) * th * 0.6)).join('') : '') + (g > 3 ? upright(y0 - th, y0 - th - g, 74, '', -1) + text(64, y0 - th - 6, mm(v), 'end') : text(100, y0 + 24, 'pressed flat'));
  },
  // a hem or a lip of a given depth
  lip({ t, R, need, now }, v, bad) {
    const s = 104 / Math.max(need, now), th = Math.max(5, Math.min(16, t * s)), g = Math.max(1, Math.min(14, 2 * R * s)), x1 = 168, y0 = 84, o = g / 2 + th, xe = x1 + o - v * s; return metal(P([[10, y0], [x1, y0], ...arc(x1, y0 - o, o, Math.PI / 2, -Math.PI / 2), [Math.min(x1, xe), y0 - 2 * o], [Math.min(x1, xe), y0 - 2 * o + th], [x1, y0 - 2 * o + th], ...arc(x1, y0 - o, g / 2, -Math.PI / 2, Math.PI / 2), [10, y0 - th]], true)) + across(xe, x1 + o, 100, mm(v), y0);
  },
  channel({ web, t, need, now }, v, bad) {
    const s = Math.min(96 / Math.max(need, now), 70 / web), w = web * s, h = v * s, th = Math.max(4, Math.min(9, t * s)), inside = w > wide('width') + 6, x0 = inside ? 48 : 92 - w / 2, y0 = 126, line = y0 - th - w; return metal(P([[x0 - th, y0 - h], [x0, y0 - h], [x0, y0 - th], [x0 + w, y0 - th], [x0 + w, y0 - h], [x0 + w + th, y0 - h], [x0 + w + th, y0], [x0 - th, y0]], true)) + dash([[x0 - th - (inside ? 14 : 4), line], [x0 + w + th, line]]) + (inside ? text(x0 + w / 2, line + 19, 'width') : text(x0 - th - 7, line + 5.5, 'width', 'end')) + (bad ? `<path class="skx" d="${P([[x0 - th / 2, line - 3], [x0 - th / 2, y0 - h]])}"/>` : '') + upright(y0, y0 - h, x0 + w + th + 8, mm(v), 1);
  },
  offset({ web, t }) { const s = Math.min(9, 24 / Math.max(web, t)), th = Math.max(8, Math.min(14, t * s)), h = Math.max(6, web * s) + th, y = 124; return metal(P([[14, y], [96, y], [108, y - h], [186, y - h], [186, y - h - th], [100, y - h - th], [88, y - th], [14, y - th]], true)) + tool(rect(70, 4, 100, 18)) + thin([[120, 24], [120, y - h - th - 4]]) + head(120, y - h - th - 4, 0, 1) + text(130, 44, 'one hit', 'start'); },
  // half of the section: the axis of the hole is the dashed line on the left. Dashed too: the sheet up to the small hole, before it is pulled up.
  // punch: that hole is the fault, so it gets the mark and its size, and the rim gets none
  collar({ d, t, need, now, wall, small, punch }, v, bad) {
    const top = Math.max(need, now), q = wall || 0.55 * t, s = Math.min(102 / (d / 2 + q + 2 * t), 92 / Math.max(top, 2 * t)), y0 = 118, x0 = 18, X = x => x0 + x * s, Y = y => y0 - y * s, e = d / 2 + q, before = r => dash([[X(d / 2), Y(t)], [X(r), Y(t)], [X(r), Y(0)], [X(d / 2), Y(0)]]) + text(Math.max(x0 + (punch ? wide(mm(2 * r)) / 2 + 12 : 24), (X(r) + X(d / 2)) / 2), Y(0) + 15, punch ? `Ø${mm(2 * r)}` : 'before') + (punch && bad ? `<path class="skx" d="${P([[X(r), Y(t) - 2], [X(r), Y(0) + 2]])}"/>` : ''); return dash([[x0, 10], [x0, 130]]) + metal(P([[X(e + 2 * t), Y(0)], [X(d / 2), Y(0)], [X(d / 2), Y(v)], [X(e), Y(v)], [X(e), Y(t)], [X(e + 2 * t), Y(t)]], true)) + (small ? before(small[bad ? 0 : 1] / 2) : '') + (bad && !punch ? tear(X(d / 2) - 3, Y(v) + 4, q * s + 6, 7) : '') + upright(Y(0), Y(v), X(e + 2 * t) + 14, mm(v), 1, X(e));
  },
  emboss({ t, w, need, now }, v, bad) {
    const top = Math.max(need, now), s = Math.min(16, 74 / (top + t)), y0 = 112, th = t * s, h = v * s, a = Math.min(w * s / 2, 62), sl = Math.max(4, Math.min(16, h * 0.4)), up = [[8, y0], [100 - a, y0], [100 - a + sl, y0 - h], [100 + a - sl, y0 - h], [100 + a, y0], [192, y0]], lo = up.map(p => [p[0], p[1] - th]).reverse(); return metal(P([...up, ...lo], true)) + (bad ? tear(100 - a + sl - 5, y0 - h - th + 2, 8, 10) + tear(100 + a - sl + 5, y0 - h - th + 2, -8, 10) : '') + upright(y0, y0 - h, 100, mm(v), 1);
  },
  // a pin pushed out of the sheet from above. only: what the model has of it, a pin or a hole with nothing on the other side
  half({ t, w, need, now, only }, v, bad) {
    const top = Math.max(need, now), s = Math.min(18, 76 / (t + top), 84 / w), y0 = Math.max(28, (H - (t + top) * s) / 2 - 6), th = t * s, h = v * s, a = Math.max(9, w * s / 2), c = 70, e = 132, up = bad && only === 'pin' ? [[8, y0], [e, y0]] : [[8, y0], [c - a, y0], [c - a, y0 + h], [c + a, y0 + h], [c + a, y0], [e, y0]], lo = bad && only === 'hole' ? [[e, y0 + th], [8, y0 + th]] : [[e, y0 + th], [c + a, y0 + th], [c + a, y0 + th + h], [c - a, y0 + th + h], [c - a, y0 + th], [8, y0 + th]], z = bad && only === 'hole' ? y0 : y0 + th;
    return metal(P([...up, ...lo], true)) + (bad && !only && h > 0.55 * th ? tear(c - a, y0 + h, 0, th - h) + tear(c + a, y0 + h, 0, th - h) : '') + upright(z, z + h, e + 14, mm(v), 1, c + a);
  },
  lance({ need, now }, v) { const s = Math.min(70 / Math.max(need, now), 12), w = Math.max(4, v * s), c = 100; return metal(rect(8, 8, W - 16, 92)) + `<path class="sko" d="${P([[c - w / 2 - 3, 28], [c + w / 2 + 3, 28], [c + w / 2 + 3, 84], [c - w / 2 - 3, 84]], true)}"/>` + metal(rect(c - w / 2, 34, w, 50)) + zone(rect(c - w / 2, 74, w, 10)) + across(c - w / 2, c + w / 2, 110, mm(v), 84); },
  // the sheet on one side of the hole
  sink({ t, angle, need, now }, v, bad) {
    const k = Math.tan(angle * Math.PI / 360), s = Math.min(60 / t, 50 / (Math.max(need, now) * k)), y0 = 34, th = t * s, a = 122, b = a - v * s * k; return metal(P([[8, y0], [b, y0], [a, y0 + v * s], [a, y0 + th], [8, y0 + th]], true)) + (bad ? tear(a, y0 + th, -13, -4) : '') + upright(y0, y0 + v * s, a + 16, mm(v), 1, a) + upright(y0, y0 + th, 20, `t ${f(t)}`, 1) + text(158, y0 + th + 20, 'hole');
  },
  // half a drawn cup: the radius at the bottom, or the one under the flange
  cup({ t, need, now, at }, v, bad) {
    const big = Math.max(need, now), s = Math.min(64 / (big + t), 16), th = Math.max(4, t * s), r = v * s, xw = 110, top = 20, bot = 120, rb = at === 'bottom' ? r : 10, rt = at === 'bottom' ? 10 : r; // wall at xw, flange to the right, bottom to the left
    const mid = [[10, bot], ...arc(xw - rb - th / 2, bot - rb - th / 2, rb + th / 2, Math.PI / 2, 0), ...arc(xw + rt + th / 2, top + rt + th / 2, rt + th / 2, Math.PI, Math.PI * 1.5), [190, top]], c = at === 'bottom' ? [xw - rb - th / 2, bot - rb - th / 2] : [xw + rt + th / 2, top + rt + th / 2]; const k = Math.SQRT1_2 * (at === 'bottom' ? 1 : -1), e = [c[0] + r * k, c[1] + r * k]; return `<path class="skm" style="fill:none;stroke-width:${r1(th + 1.6)}" d="${P(mid)}"/><path class="skw" style="stroke-width:${r1(th)}" d="${P(mid)}"/>` + (bad ? (at === 'bottom' ? tear(c[0] + (rb + th) * 0.72, c[1] + (rb + th) * 0.72, -8, -8) : tear(c[0] - (rt + th) * 0.72, c[1] - (rt + th) * 0.72, 8, 8)) : '') + (r > 12 ? thin([c, e]) + head(e[0], e[1], k, k) : '') + text(at === 'bottom' ? c[0] - 6 : Math.min(172, c[0] + 4), c[1] + (at === 'bottom' ? -6 : 17), `R ${f(v)}`, at === 'bottom' ? 'end' : 'middle');
  },
  draws({ d, blank }) { const s = 86 / blank, n = d.length, y = 104, row = [`<path class="skw" style="stroke-width:4" d="${P([[8, y], [8 + blank * s * 0.62, y]])}"/>` + text(8 + blank * s * 0.31, y + 20, `Ø${f(blank, 0)}`)]; let x = 8 + blank * s * 0.62 + 12, h = 20; for (const q of d) { const w = q * s * 0.62; h += 40 / n; row.push(`<path class="skw" style="stroke-width:4" d="${P([[x - 5, y - h], [x + 2, y - h], [x + 2, y], [x + 2 + w, y], [x + 2 + w, y - h], [x + 9 + w, y - h]])}"/>` + text(x + 2 + w / 2, y + 20, `Ø${f(q, 0)}`)); x += w + 20; } return row.join(''); },
};
const svg = (inner, label) => `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${inner}</svg>`;

// which picture belongs to a finding, and its numbers. Null when a picture would say nothing.
function plan(i, res) {
  const { t, meas } = res, c = i.cad, w0 = i.where || {}, h = meas && w0.hole ? meas.holes.find(x => x.id === w0.hole) : null, b = w0.bend != null && res.design.bends ? res.design.bends.find(x => x.id === w0.bend) : null, two = (id, a, now = c.now, need = c.need) => ({ id, a: { ...a, now, need }, now, need }), code = i.code.replace(/^(emboss|collar|half)-(edge|bend|hole)$/, '$2');
  if (['not-sheet', 'unit', 'drawn-shape'].includes(i.code)) return null;
  switch (code) {
    case 'hole-bend': case 'hole-crosses-bend': if (!h || !b || !c) return null; { const sb = meas.setback ? meas.setback.get(b.id) : b.R + t; return two('holeBend', { ...reach(h, b.u || [1, 0]), sb, cross: code === 'hole-crosses-bend' }); }
    case 'hole-edge': return h && c ? two('holeEdge', reach(h, [h.edge.b[0] - h.edge.a[0], h.edge.b[1] - h.edge.a[1]])) : null;
    case 'hole-hole': { const q = meas.pairs.find(x => x.b === w0.hole && c && Math.abs(x.d - c.now) < 1e-6), o = q && meas.holes.find(x => x.id === q.a), n = q && [q.pb[0] - q.pa[0], q.pb[1] - q.pa[1]]; return h && o ? two('holeHole', { A: reach(o, n), B: reach(h, n) }) : null; }
    case 'hole-small': case 'hole-lt-t': return h ? { id: 'punch', a: { t, now: h.w, need: c ? c.need : t }, now: h.w, need: c ? c.need : null } : null;
    case 'bend-crack': case 'bend-sharp': case 'no-radius': return two('radius', { t, crack: code !== 'bend-sharp' }); case 'uneven': return b ? { id: 'uneven', a: { t, R: b.R, out: b.rOut }, now: b.rOut, need: b.R + t } : null; case 'two-thick': return { id: 'steps', a: { t, t2: c.now }, now: c.now, need: t };
    case 'relief-missing': { const m = i.fixes[0].mod[0], z = res.design.bends.find(x => x.id === m.bend); return { id: 'relief', a: { w: m.w, d: m.d, z: z ? z.BA : 2 * t }, now: 0, need: m.w, say: ['No relief: the corners tear', `${f(m.w)} mm wide, ${f(m.d)} mm past the bend`] }; }
    case 'flange-short': return i.vdie ? two('vdie', { t, V: i.vdie }) : two('wipe', { t, R: b ? b.R : t });
    case 'web-narrow': return two('strip', {}); case 'gap-narrow': return two('slot', {}); case 'sharp-corner': return two('corner', {});
    case 'springback': { const s = i.spring, die = res.route === 'die'; return { id: 'spring', a: { angle: b ? b.angle : 90, lo: s.lo, hi: s.hi, held: die ? s.held : s.free }, now: 1, need: 1, say: ['After the tool opens', die ? 'After a restrike' : 'Corrected on the first parts'] }; }
    case 'hem': return c ? two('hem', { t }) : { id: 'hem', a: { t }, now: null, need: b ? 2 * b.R : 0, say: [null, 'Folded in three hits'] }; case 'hem-return': return two('lip', { t, R: b ? b.R : 0 }); case 'u-narrow': return two('channel', { web: c.need, t }); case 'offset': { const o = meas.offsets.find(q => q.b === w0.bend); return o ? { id: 'offset', a: { web: o.web, t }, now: null, need: 1, say: [null, 'Both bends in one hit'] } : null; }
    case 'collar': case 'collar-rim': case 'collar-info': { const x = meas.features.find(q => q.id === w0.feature); return x ? (c ? two('collar', { d: x.d, t, wall: x.wall, small: i.small, punch: i.punch }) : { id: 'collar', a: { d: x.d, t, wall: x.wall, now: x.H, need: x.H, small: i.small }, now: null, need: x.H, say: [null, 'Pierced first, then pulled up'] }) : null; }
    case 'emboss': { const x = meas.features.find(q => q.id === w0.feature); return x ? two('emboss', { t, w: x.w }) : null; } case 'half': case 'half-low': { const x = meas.features.find(q => q.id === w0.feature); return x ? two('half', { t, w: x.w }) : null; } case 'blind': case 'boss': { const x = i.place, h = Math.min(x.h, 0.5 * t); return { id: 'half', a: { t, w: x.w, need: h, now: x.h, only: code === 'boss' ? 'pin' : 'hole' }, now: x.h, need: h, say: ['Nothing on the other side', `Half shear, ${f(h, 2)} mm high`] }; }
    case 'lance-width': return two('lance', {}); case 'sink': return h && h.sink ? two('sink', { t, angle: h.sink.angle }) : null;
    case 'draw-radius': return two('cup', { t, at: 'bottom' }); case 'draw-radius-die': return two('cup', { t, at: 'top' }); case 'draw-stages': { const d = res.ctx.draw; return { id: 'draws', a: { d: d.stages.map(s => s.to), blank: d.Dblank }, now: null, need: 1, say: [null, 'Blank and draws, to scale'] }; }
    default: return null;
  }
}
// the figure for a finding: one or two pictures with a line below each. bare: only the picture of how it works, without words
export function sketch(i, res, bare = false) {
  let p; try { p = plan(i, res); } catch { p = null; } if (!p || (bare && p.need == null)) return ''; const draw = PIC[p.id], c = i.cad, say = p.say || ['As drawn', c ? `${c.exact ? 'Exactly' : c.most ? 'At most' : 'At least'} ${f(c.need)} mm` : 'Better'], one = (v, bad, words) => `<div class="${bad ? 'skb' : 'skgood'}">${svg(draw(p.a, v, bad), words)}<figcaption>${words}</figcaption></div>`;
  if (bare) return svg(draw(p.a, p.need, false), say[1]);
  const both = [p.now != null ? one(p.now, true, say[0]) : '', p.need != null ? one(p.need, false, say[1]) : ''].filter(Boolean); return both.length ? `<figure class="sk${both.length === 1 ? ' one' : ''}">${both.join('')}</figure>` : '';
}
