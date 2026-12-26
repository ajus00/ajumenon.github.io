// Ground-truth plans in metres. walls: [ax,ay,bx,by,t,[openings]]  opening: [type, pos along, width, side, hinge]
export const PLANS = {
  // 3 rok ~74 m2
  tre: { area: 0, walls: [
    [0, 0, 10, 0, .35, [['window', 2, 1.4], ['window', 5, 1.0], ['window', 8.2, 1.6]]],
    [10, 0, 10, 8, .35, [['window', 2, 1.2], ['door', 6.2, .9, -1, 0]]],
    [10, 8, 0, 8, .35, [['window', 2, 1.8], ['window', 6, 1.8]]],
    [0, 8, 0, 0, .35, [['window', 2.2, 1.2]]],
    [3.6, 0, 3.6, 3.4, .1, [['door', 2.7, .85, -1, 0]]],
    [6.4, 0, 6.4, 3.4, .1, [['door', 2.7, .8, 1, 1]]],
    [0, 3.4, 10, 3.4, .1, [['door', 1.4, .85, -1, 1], ['door', 8, .85, -1, 0]]],
    [5.6, 4.7, 5.6, 8, .16, [['door', .8, .85, 1, 0]]],
    [0, 4.7, 5.6, 4.7, .16, [['passage', 3.2, 1.3]]],
  ], text: [['VARDAGSRUM', 2.4, 6.4], ['SOVRUM', 1.5, 1.6], ['BAD', 4.7, 1.4], ['SOV', 8, 1.6], ['KÖK', 7.6, 6], ['HALL', 6.8, 4.1]], boxes: [[9.2, 4.2, .6, 2.4], [4, .3, .6, .6], [5.6, .3, .6, .9]] },
  // studio ~28 m2 with thick party walls and neighbours' stubs
  etta: { walls: [
    [0, 0, 4.2, 0, .4, [['window', 2.1, 2.2]]],
    [4.2, 0, 4.2, 6.6, .2, []],
    [4.2, 6.6, 0, 6.6, .25, [['door', 1.3, .95, 1, 1]]],
    [0, 6.6, 0, 0, .2, []],
    [1.9, 6.6, 1.9, 4.3, .09, [['door', 1.2, .8, 1, 0]]],
    [0, 4.3, 1.9, 4.3, .12, []],
    [0, 4.3, -1.0, 4.3, .1, []], [4.2, 3, 5.2, 3, .1, []], [0, 0, -1.1, 0, .4, []], [4.2, 0, 5.3, 0, .4, []], [4.2, 6.6, 5.2, 6.6, .25, []],
  ], text: [['RUM', 2.1, 2.2], ['KÖK', 3.3, 4.2], ['BAD', .9, 5], ['HALL', 3, 5.6]], boxes: [[3.6, 3.4, .6, 1.8]], stubs: 5 },
  // small house, one floor ~105 m2
  hus: { walls: [
    [0, 0, 12.4, 0, .3, [['window', 2, 1.3], ['window', 5.4, 1.0], ['window', 8, .6], ['window', 10.8, 1.3]]],
    [12.4, 0, 12.4, 8.6, .3, [['window', 2, 1.3], ['window', 6.5, 2.2]]],
    [12.4, 8.6, 0, 8.6, .3, [['window', 2.4, 2.0], ['door', 6.6, 1.0, -1, 0], ['window', 10.4, 1.6]]],
    [0, 8.6, 0, 0, .3, [['window', 2, 1.3], ['window', 6.4, 1.3]]],
    [4, 0, 4, 3.8, .12, [['door', 3.2, .85, 1, 1]]], [7, 0, 7, 3.8, .12, [['door', 3.2, .85, -1, 0]]], [9.2, 0, 9.2, 3.8, .12, []],
    [0, 3.8, 12.4, 3.8, .12, [['door', 1.0, .85, -1, 0], ['door', 8.1, .75, 1, 0], ['door', 10, .85, -1, 1]]],
    [4.2, 5, 4.2, 8.6, .12, [['door', .9, .85, 1, 1]]], [0, 5, 4.2, 5, .12, []], [7.4, 5, 7.4, 8.6, .12, [['passage', 1.2, 1.4]]], [7.4, 5, 12.4, 5, .12, [['door', 3.6, .85, 1, 0]]],
  ], text: [['SOVRUM 1', 2, 2], ['SOVRUM 2', 5.5, 2], ['WC', 8.1, 2], ['SOVRUM 3', 10.8, 2], ['KÖK', 2, 6.8], ['HALL', 5.8, 7], ['VARDAGSRUM', 10, 7]], boxes: [[.2, 5.2, .6, 3.2], [7.2, .3, .6, .5]] },
};
export function svgOf(P, S, pad = 1.6, style = {}) {
  const xs = P.walls.flatMap((w) => [w[0], w[2]]), ys = P.walls.flatMap((w) => [w[1], w[3]]), x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad - (style.header ? 2.4 : 0), W = Math.round((Math.max(...xs) - x0 + pad) * S), H = Math.round((Math.max(...ys) - y0 + pad) * S);
  const X = (x) => ((x - x0) * S).toFixed(2), Y = (y) => ((y - y0) * S).toFixed(2), lw = Math.max(1, .012 * S), ink = style.ink || '#1a1a1a';
  let a = '', b = '';
  for (const [ax, ay, bx, by, t] of P.walls) { const L = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / L, dy = (by - ay) / L; a += `<line x1="${X(ax - dx * t / 2)}" y1="${Y(ay - dy * t / 2)}" x2="${X(bx + dx * t / 2)}" y2="${Y(by + dy * t / 2)}" stroke="${ink}" stroke-width="${t * S}"/>`; }
  for (const [ax, ay, bx, by, t, ops] of P.walls) {
    const L = Math.hypot(bx - ax, by - ay), dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy, ny = dx, Q = (u, v) => `${X(ax + dx * u + nx * v)},${Y(ay + dy * u + ny * v)}`;
    for (const [type, pos, w, side = 1, hinge = 0] of ops) {
      const u0 = pos - w / 2, u1 = pos + w / 2, h = t / 2;
      b += `<polygon points="${Q(u0, -h - .01)} ${Q(u1, -h - .01)} ${Q(u1, h + .01)} ${Q(u0, h + .01)}" fill="${style.fill && type !== 'window' ? style.fill : '#fff'}"/>`;
      const ln = (p, q) => `<polyline points="${p} ${q}" stroke="#333" stroke-width="${lw}" fill="none"/>`;
      if (type === 'window') { for (const v of [-h, -h * .15, h * .15, h]) b += ln(Q(u0, v), Q(u1, v)); }
      if (type === 'door') { const hu = hinge ? u1 : u0, d = hinge ? -1 : 1, r = w; const pts = []; for (let k = 0; k <= 16; k++) { const an = (k / 16) * Math.PI / 2; pts.push(Q(hu + d * r * Math.sin(an), side * (h + r * Math.cos(an)))); } b += ln(Q(hu, side * h), Q(hu, side * (h + r))) + `<polyline points="${pts.join(' ')}" stroke="#444" stroke-width="${lw}" fill="none"/>`; if (style.sill) b += ln(Q(u0, -h * .3), Q(u1, -h * .3)); }
    }
  }
  let c = '';
  for (const [x, y, w, h] of P.boxes || []) c += `<rect x="${X(x)}" y="${Y(y)}" width="${w * S}" height="${h * S}" fill="#fff" stroke="#555" stroke-width="${lw}"/>`;
  for (const [tx, x, y] of P.text || []) c += `<text x="${X(x)}" y="${Y(y)}" font-size="${.26 * S}" font-family="Arial, sans-serif" text-anchor="middle" fill="#111">${tx}</text>`;
  if (style.header) c += `<text x="${.8 * S}" y="${1.2 * S}" font-size="${.7 * S}" font-family="Arial" font-weight="700">Kv. Testet 5</text><text x="${W - 5 * S}" y="${.9 * S}" font-size="${.32 * S}" font-family="Arial">Storlek: 3 RoK</text><text x="${W - 5 * S}" y="${1.4 * S}" font-size="${.32 * S}" font-family="Arial">Area: 74 kvm</text><rect x="${.3 * S}" y="${2.0 * S}" width="${W - .6 * S}" height="${lw * 2}" fill="#333"/>`;
  const fillRect = style.fill ? `<rect x="${X(Math.min(...P.walls.slice(0, 4).map((w) => w[0])))}" y="${Y(Math.min(...P.walls.slice(0, 4).map((w) => w[1])))}" width="${(Math.max(...P.walls.slice(0, 4).map((w) => w[0]))) * S}" height="${(Math.max(...P.walls.slice(0, 4).map((w) => w[1]))) * S}" fill="${style.fill}"/>` : '';
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#fff"/>${fillRect}${a}${c}${b}</svg>`, W, H };
}
