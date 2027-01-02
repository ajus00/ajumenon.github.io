// Swedish road signs, drawn here line by line: one sheet of pictures for the world and for the sign book
const T = window.THREE, S = 128, COLS = 16;
const Y = '#ffd100', R = '#c4122b', B = '#0b5fae', K = '#141414', Wt = '#ffffff', GR = '#0a7d3e';
// code: [Swedish name, what it means, what you do]; size in metres [w, h]
export const INFO = {
  A9: ['Varning för farthinder', 'Speed bump ahead', 'Slow down before the bump, not on it.'],
  A13: ['Varning för övergångsställe', 'Pedestrian crossing ahead', 'Be ready to stop: people on the crossing go first.'],
  A15: ['Varning för barn', 'Children', 'A school or playground is near. Keep the speed low and look between parked cars.'],
  A22: ['Varning för flerfärgssignal', 'Traffic lights ahead', 'Be ready to stop at the lights.'],
  A30: ['Varning för cirkulationsplats', 'Roundabout ahead', 'Slow down. You give way to everybody who is already in the roundabout.'],
  A37: ['Varning för korsning med spårväg', 'Tram line crossing', 'Trams cannot brake quickly or steer round you. Let them pass.'],
  B1: ['Väjningsplikt', 'Give way', 'You must give way to traffic on the road you are entering. Slow down in good time so that they can see you will wait.'],
  B2: ['Stopplikt', 'Stop', 'Stop completely at the stop line, even if the road is empty. Then give way.'],
  B3: ['Övergångsställe', 'Pedestrian crossing', 'You must give way to people who are on the crossing or about to step onto it. Never overtake just before a crossing.'],
  B4: ['Huvudled', 'Priority road', 'Traffic from side roads gives way to you. Parking on the road is not allowed.'],
  B5: ['Huvudled upphör', 'End of priority road', 'From here the right-hand rule or the next signs decide.'],
  C1: ['Förbud mot infart med fordon', 'No entry', 'You may not drive in here. The street is one-way towards you.'],
  C2: ['Förbud mot trafik med fordon', 'No vehicles', 'No driving in either direction.'],
  C3: ['Förbud mot trafik med motordrivet fordon', 'No motor vehicles', 'Cars and motorcycles may not drive here. A plate below can allow buses.'],
  C25L: ['Förbud mot vänstersväng', 'No left turn', 'You may not turn left at this junction.'],
  C25R: ['Förbud mot högersväng', 'No right turn', 'You may not turn right at this junction.'],
  C27: ['Förbud mot U-sväng', 'No U-turn', 'You may not turn round here.'],
  C31: ['Hastighetsbegränsning', 'Speed limit', 'The highest speed allowed, in km/h, from this sign on. It is a limit, not a target: snow and ice ask for less.'],
  C35: ['Förbud mot att parkera fordon', 'No parking', 'You may stop to let somebody in or out, but not park.'],
  C39: ['Förbud mot att stanna och parkera', 'No stopping', 'You may not stop at all, except for the traffic itself.'],
  D1S: ['Påbjuden körriktning', 'Ahead only', 'You must drive straight on.'],
  D1R: ['Påbjuden körriktning', 'Turn right only', 'You must turn right.'],
  D1L: ['Påbjuden körriktning', 'Turn left only', 'You must turn left.'],
  D2: ['Påbjuden körbana', 'Keep right', 'Pass the island on the side the arrow shows.'],
  D3: ['Cirkulationsplats', 'Roundabout', 'Drive anticlockwise. Give way when you enter, signal right when you leave.'],
  E1: ['Motorväg', 'Motorway', 'Only motor vehicles. No stopping, no turning round, no reversing. Join by matching the speed of the traffic.'],
  E9: ['Gångfartsområde', 'Walking-speed area', 'Drive no faster than people walk, about 7 km/h, and give way to everybody on foot.'],
  E16: ['Enkelriktad trafik', 'One-way street', 'All traffic goes in the direction of the arrow.'],
  E17: ['Återvändsväg', 'No through road', 'The road ends: there is no way out at the other end.'],
  E19: ['Parkering', 'Parking', 'You may park here. A plate below gives the hours and the price.'],
  E22: ['Busshållplats', 'Bus stop', 'Do not stop or park within 20 metres before and 5 metres after the sign. Let a bus pull out when the limit is 50 or lower.'],
};
export const SIZE = { A: [.9, .9], B1: [.9, .9], B2: [.8, .8], B3: [.62, .62], B4: [.68, .68], B5: [.68, .68], C: [.68, .68], D: [.62, .62], E1: [.8, .8], E9: [.62, .62], E16: [.95, .34], E17: [.55, .55], E19: [.5, .5], E22: [.5, .5], T: [.6, .3] };
export const sizeOf = k => SIZE[k] || SIZE[k.slice(0, 2)] || SIZE[k[0]] || [.6, .6];
const cells = {}; let cv = null, n = 0; export let tex = null;
export const cell = k => cells[k];                         // [u0, v0, u1, v1]
const path = (c, pts, close = true) => { c.beginPath(); pts.forEach(([x, y], i) => i ? c.lineTo(x, y) : c.moveTo(x, y)); if (close) c.closePath(); };
function man(c, x, y, h, dir = 1) { c.strokeStyle = c.fillStyle = K; c.lineCap = c.lineJoin = 'round'; c.beginPath(); c.arc(x + dir * h * .03, y + h * .09, h * .095, 0, 7); c.fill(); c.lineWidth = h * .13; path(c, [[x, y + h * .25], [x - dir * h * .03, y + h * .56]], false); c.stroke(); c.lineWidth = h * .105; path(c, [[x - dir * h * .03, y + h * .56], [x + dir * h * .12, y + h * .76], [x + dir * h * .24, y + h * .98]], false); c.stroke(); path(c, [[x - dir * h * .03, y + h * .56], [x - dir * h * .10, y + h * .78], [x - dir * h * .26, y + h * .95]], false); c.stroke(); c.lineWidth = h * .08; path(c, [[x, y + h * .27], [x + dir * h * .16, y + h * .40], [x + dir * h * .26, y + h * .52]], false); c.stroke(); path(c, [[x, y + h * .27], [x - dir * h * .15, y + h * .42], [x - dir * h * .20, y + h * .56]], false); c.stroke(); }
const warn = c => { c.lineJoin = 'round'; path(c, [[64, 14], [117, 108], [11, 108]]); c.fillStyle = Y; c.fill(); c.lineWidth = 11; c.strokeStyle = R; c.stroke(); };
const ring = c => { c.beginPath(); c.arc(64, 64, 52, 0, 7); c.fillStyle = Y; c.fill(); c.lineWidth = 12; c.strokeStyle = R; c.stroke(); };
const disc = c => { c.beginPath(); c.arc(64, 64, 57, 0, 7); c.fillStyle = B; c.fill(); c.lineWidth = 3; c.strokeStyle = Wt; c.beginPath(); c.arc(64, 64, 54, 0, 7); c.stroke(); };
const rr = (c, x, y, w, h, r) => { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); };
const square = (c, col = B) => { rr(c, 6, 6, 116, 116, 10); c.fillStyle = col; c.fill(); rr(c, 10, 10, 108, 108, 7); c.lineWidth = 3; c.strokeStyle = Wt; c.stroke(); };
const slash = c => { c.strokeStyle = R; c.lineWidth = 11; c.lineCap = 'butt'; path(c, [[27, 27], [101, 101]], false); c.stroke(); };
// an arrow along points, with a head
function arrow(c, pts, w, col, head = 2.6) { c.strokeStyle = c.fillStyle = col; c.lineWidth = w; c.lineCap = 'butt'; c.lineJoin = 'round'; const a = pts[pts.length - 2], b = pts[pts.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy), ux = dx / l, uy = dy / l, hl = w * head * .9, base = [b[0] - ux * hl, b[1] - uy * hl]; path(c, [...pts.slice(0, -1), base], false); c.stroke(); path(c, [b, [base[0] - uy * w * head * .55, base[1] + ux * w * head * .55], [base[0] + uy * w * head * .55, base[1] - ux * w * head * .55]]); c.fill(); }
const car = (c, x, y, w) => { c.fillStyle = K; rr(c, x, y + w * .16, w, w * .2, w * .06); c.fill(); path(c, [[x + w * .2, y + w * .17], [x + w * .3, y], [x + w * .7, y], [x + w * .82, y + w * .17]]); c.fill(); for (const q of [.22, .78]) { c.beginPath(); c.arc(x + w * q, y + w * .37, w * .085, 0, 7); c.fill(); } };
const DRAW = {
  A9: c => { warn(c); c.fillStyle = K; c.beginPath(); c.moveTo(34, 92); c.lineTo(46, 92); c.quadraticCurveTo(64, 56, 82, 92); c.lineTo(94, 92); c.lineTo(94, 98); c.lineTo(34, 98); c.closePath(); c.fill(); },
  A13: c => { warn(c); man(c, 64, 50, 40, -1); c.fillStyle = K; for (let i = 0; i < 5; i++) c.fillRect(38 + i * 11, 94, 6, 8); },
  A15: c => { warn(c); man(c, 53, 56, 38, -1); man(c, 76, 64, 30, -1); },
  A22: c => { warn(c); c.fillStyle = K; rr(c, 54, 44, 20, 54, 5); c.fill(); [['#e11', 53], [Y, 71], ['#1a2', 89]].forEach(([q, y]) => { c.fillStyle = q; c.beginPath(); c.arc(64, y, 6.2, 0, 7); c.fill(); }); },
  A30: c => { warn(c); for (let i = 0; i < 3; i++) { const a0 = i * 2.094 - .3, pts = []; for (let k = 0; k <= 6; k++) { const a = a0 - k * .27; pts.push([64 + Math.cos(a) * 17, 79 + Math.sin(a) * 17]); } arrow(c, pts, 5.5, K, 2.2); } },
  A37: c => { warn(c); c.fillStyle = K; rr(c, 48, 52, 32, 40, 5); c.fill(); c.fillStyle = Y; c.fillRect(52, 58, 24, 14); c.fillStyle = K; c.fillRect(63, 42, 2, 10); c.fillRect(54, 42, 20, 2.5); for (const x of [52, 72]) c.fillRect(x, 92, 4, 6); },
  B1: c => { c.lineJoin = 'round'; path(c, [[11, 20], [117, 20], [64, 114]]); c.fillStyle = Y; c.fill(); c.lineWidth = 12; c.strokeStyle = R; c.stroke(); },
  B2: c => { const p = []; for (let i = 0; i < 8; i++) { const a = Math.PI / 8 + i * Math.PI / 4; p.push([64 + Math.cos(a) * 60, 64 + Math.sin(a) * 60]); } path(c, p); c.fillStyle = R; c.fill(); const q = p.map(([x, y]) => [64 + (x - 64) * .91, 64 + (y - 64) * .91]); path(c, q); c.lineWidth = 3; c.strokeStyle = Wt; c.stroke(); c.fillStyle = Wt; c.font = '800 37px Inter,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('STOP', 64, 66); },
  B3: c => { square(c); c.lineJoin = 'round'; path(c, [[64, 20], [108, 100], [20, 100]]); c.fillStyle = Y; c.fill(); man(c, 66, 44, 42, -1); c.fillStyle = K; for (let i = 0; i < 5; i++) c.fillRect(40 + i * 11, 90, 6, 7); },
  B4: c => { path(c, [[64, 4], [124, 64], [64, 124], [4, 64]]); c.fillStyle = Wt; c.fill(); c.lineWidth = 2; c.strokeStyle = K; c.stroke(); path(c, [[64, 19], [109, 64], [64, 109], [19, 64]]); c.fillStyle = Y; c.fill(); c.lineWidth = 1.5; c.stroke(); },
  B5: c => { DRAW.B4(c); c.strokeStyle = K; c.lineWidth = 2.6; for (let i = -2; i <= 2; i++) { path(c, [[32 + i * 5, 96 + i * 5], [96 + i * 5, 32 + i * 5]], false); c.stroke(); } },
  C1: c => { c.beginPath(); c.arc(64, 64, 58, 0, 7); c.fillStyle = R; c.fill(); c.fillStyle = Y; c.fillRect(20, 53, 88, 22); },
  C2: c => ring(c),
  C3: c => { ring(c); car(c, 40, 68, 48); c.strokeStyle = K; c.lineWidth = 4; c.lineCap = 'round'; for (const x of [48, 80]) { c.beginPath(); c.arc(x, 52, 6.5, 0, 7); c.stroke(); } path(c, [[48, 52], [60, 40], [74, 40], [80, 52]], false); c.stroke(); },
  C25L: c => { ring(c); arrow(c, [[76, 98], [76, 66], [64, 54], [36, 54]], 9, K, 2); slash(c); },
  C25R: c => { ring(c); arrow(c, [[52, 98], [52, 66], [64, 54], [92, 54]], 9, K, 2); slash(c); },
  C27: c => { ring(c); c.strokeStyle = K; c.lineWidth = 9; c.lineCap = 'butt'; c.beginPath(); c.moveTo(80, 98); c.lineTo(80, 58); c.arc(64, 58, 16, 0, Math.PI, true); c.lineTo(48, 70); c.stroke(); path(c, [[48, 92], [34, 68], [62, 68]]); c.fillStyle = K; c.fill(); slash(c); },
  C35: c => { c.beginPath(); c.arc(64, 64, 52, 0, 7); c.fillStyle = B; c.fill(); c.lineWidth = 12; c.strokeStyle = R; c.stroke(); slash(c); },
  C39: c => { DRAW.C35(c); c.strokeStyle = R; c.lineWidth = 11; path(c, [[101, 27], [27, 101]], false); c.stroke(); },
  D1S: c => { disc(c); arrow(c, [[64, 104], [64, 24]], 13, Wt, 1.9); },
  D1R: c => { disc(c); arrow(c, [[46, 104], [46, 70], [58, 58], [102, 58]], 12, Wt, 1.9); },
  D1L: c => { disc(c); arrow(c, [[82, 104], [82, 70], [70, 58], [26, 58]], 12, Wt, 1.9); },
  D2: c => { disc(c); arrow(c, [[38, 38], [92, 92]], 13, Wt, 1.9); },
  D3: c => { disc(c); for (let i = 0; i < 3; i++) { const a0 = i * 2.094 - .3, pts = []; for (let k = 0; k <= 6; k++) { const a = a0 - k * .27; pts.push([64 + Math.cos(a) * 30, 64 + Math.sin(a) * 30]); } arrow(c, pts, 9, Wt, 2); } },
  E1: c => { square(c, GR); c.fillStyle = Wt; path(c, [[44, 106], [52, 24], [60, 24], [58, 106]]); c.fill(); path(c, [[70, 106], [68, 24], [76, 24], [84, 106]]); c.fill(); c.fillRect(26, 50, 76, 9); c.fillRect(30, 59, 6, 12); c.fillRect(92, 59, 6, 12); },
  E9: c => { square(c); c.fillStyle = Wt; path(c, [[70, 52], [90, 30], [110, 52], [110, 74], [70, 74]]); c.fill(); c.save(); c.globalCompositeOperation = 'source-over'; const m = (x, y, h) => { c.strokeStyle = c.fillStyle = Wt; c.lineCap = 'round'; c.beginPath(); c.arc(x, y + h * .1, h * .1, 0, 7); c.fill(); c.lineWidth = h * .13; path(c, [[x, y + h * .26], [x, y + h * .6]], false); c.stroke(); c.lineWidth = h * .1; path(c, [[x, y + h * .6], [x + h * .18, y + h]], false); c.stroke(); path(c, [[x, y + h * .6], [x - h * .18, y + h]], false); c.stroke(); path(c, [[x - h * .2, y + h * .42], [x + h * .2, y + h * .42]], false); c.stroke(); }; m(34, 26, 50); m(56, 50, 28); c.restore(); c.fillStyle = Wt; rr(c, 24, 88, 52, 12, 4); c.fill(); path(c, [[34, 88], [40, 80], [60, 80], [66, 88]]); c.fill(); c.fillStyle = B; for (const x of [36, 64]) { c.beginPath(); c.arc(x, 100, 5, 0, 7); c.fill(); } c.fillStyle = Wt; for (const x of [36, 64]) { c.beginPath(); c.arc(x, 100, 3.4, 0, 7); c.fill(); } },
  E16R: c => { rr(c, 3, 42, 122, 44, 6); c.fillStyle = B; c.fill(); rr(c, 6, 45, 116, 38, 4); c.lineWidth = 2.5; c.strokeStyle = Wt; c.stroke(); arrow(c, [[20, 64], [110, 64]], 12, Wt, 1.8); },
  E16L: c => { rr(c, 3, 42, 122, 44, 6); c.fillStyle = B; c.fill(); rr(c, 6, 45, 116, 38, 4); c.lineWidth = 2.5; c.strokeStyle = Wt; c.stroke(); arrow(c, [[108, 64], [18, 64]], 12, Wt, 1.8); },
  E17: c => { square(c); c.fillStyle = Wt; c.fillRect(54, 52, 20, 58); c.fillStyle = R; c.fillRect(32, 30, 64, 22); },
  E19: c => { square(c); c.fillStyle = Wt; c.font = '800 88px Inter,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', 64, 69); },
  E22: c => { square(c); rr(c, 22, 22, 84, 84, 6); c.fillStyle = Wt; c.fill(); c.fillStyle = K; rr(c, 36, 34, 56, 52, 7); c.fill(); c.fillStyle = Wt; rr(c, 41, 40, 46, 22, 3); c.fill(); for (const x of [44, 78]) { c.beginPath(); c.arc(x + 3, 74, 4, 0, 7); c.fill(); } c.fillStyle = K; c.fillRect(40, 86, 9, 8); c.fillRect(79, 86, 9, 8); },
  Tbus: c => { rr(c, 4, 34, 120, 60, 6); c.fillStyle = Y; c.fill(); c.lineWidth = 4; c.strokeStyle = R; c.stroke(); c.fillStyle = K; c.font = '700 21px Inter,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('Gäller ej', 64, 54); c.fillText('buss', 64, 77); },
  back: c => { c.fillStyle = '#8f9498'; c.fillRect(0, 0, 128, 128); },
  backo: c => { c.beginPath(); c.arc(64, 64, 58, 0, 7); c.fillStyle = '#8f9498'; c.fill(); },
  backt: c => { c.lineJoin = 'round'; path(c, [[64, 14], [117, 108], [11, 108]]); c.fillStyle = '#8f9498'; c.fill(); c.lineWidth = 11; c.strokeStyle = '#8f9498'; c.stroke(); },
  backv: c => { c.lineJoin = 'round'; path(c, [[11, 20], [117, 20], [64, 114]]); c.fillStyle = '#8f9498'; c.fill(); c.lineWidth = 12; c.strokeStyle = '#8f9498'; c.stroke(); },
  // arrows painted on the road: the picture is stretched to 1.4 x 4.6 m
  ar_through: c => arrow(c, [[64, 124], [64, 6]], 20, Wt, 1.9),
  ar_left: c => arrow(c, [[82, 124], [82, 60], [66, 44], [12, 44]], 20, Wt, 1.7),
  ar_right: c => arrow(c, [[46, 124], [46, 60], [62, 44], [116, 44]], 20, Wt, 1.7),
  ar_tl: c => { arrow(c, [[76, 124], [76, 6]], 18, Wt, 1.9); arrow(c, [[76, 96], [60, 80], [10, 80]], 16, Wt, 1.7); },
  ar_tr: c => { arrow(c, [[52, 124], [52, 6]], 18, Wt, 1.9); arrow(c, [[52, 96], [68, 80], [118, 80]], 16, Wt, 1.7); },
  ar_lr: c => { c.fillStyle = Wt; c.fillRect(55, 60, 18, 64); arrow(c, [[64, 52], [10, 52]], 18, Wt, 1.7); arrow(c, [[64, 52], [118, 52]], 18, Wt, 1.7); },
};
for (const v of [5, 7, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]) DRAW['C31-' + v] = c => { ring(c); c.fillStyle = K; c.font = `800 ${v >= 100 ? 44 : 58}px Inter,Arial,sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(String(v), 64, 68); };
export function sheet() {                                  // the canvas with all signs; made once
  if (cv) return cv; cv = document.createElement('canvas'); cv.width = S * COLS; cv.height = S * 4; const c = cv.getContext('2d'); n = 0;
  for (const k in DRAW) { const x = (n % COLS) * S, y = Math.floor(n / COLS) * S; c.save(); c.translate(x, y); c.beginPath(); c.rect(0, 0, S, S); c.clip(); DRAW[k](c); c.restore(); cells[k] = [(x + 1) / cv.width, (y + 1) / cv.height, (x + S - 1) / cv.width, (y + S - 1) / cv.height]; n++; }
  return cv;
}
export function texture() { if (tex) return tex; tex = new T.CanvasTexture(sheet()); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 8; tex.flipY = false; tex.generateMipmaps = true; tex.minFilter = T.LinearMipmapLinearFilter; return tex; }
// one sign as a small picture for the book
export function picture(k, px = 96) { sheet(); const q = cells[k] || cells[k.startsWith('C31') ? 'C31-50' : 'back'], o = document.createElement('canvas'); o.width = o.height = px; o.getContext('2d').drawImage(cv, q[0] * cv.width - 1, q[1] * cv.height - 1, S, S, 0, 0, px, px); return o; }
export const shapeBack = k => k[0] === 'A' ? 'backt' : k === 'B1' ? 'backv' : /^(C|D|B2)/.test(k) ? 'backo' : 'back';
/* ---------- words on signs: names of bus stops, places on direction signs ---------- */
const TW = 256, TH = 64, TC = 4, TR = 16; let tcv = null, tctx = null; export let ttex = null; const free = []; let dirty = false;
export function words() { if (ttex) return ttex; tcv = document.createElement('canvas'); tcv.width = TW * TC; tcv.height = TH * TR; tctx = tcv.getContext('2d'); for (let i = TC * TR - 1; i >= 0; i--) free.push(i); ttex = new T.CanvasTexture(tcv); ttex.colorSpace = T.SRGBColorSpace; ttex.anisotropy = 4; ttex.flipY = false; return ttex; }
// kind 0: white plate with black letters (bus stop), 1: blue direction sign. Gives the place in the sheet, or null when it is full
export function word(text, kind) {
  words(); if (!free.length) return null; const i = free.pop(), x = (i % TC) * TW, y = Math.floor(i / TC) * TH, c = tctx; c.save(); c.translate(x, y); c.clearRect(0, 0, TW, TH); rr(c, 2, 2, TW - 4, TH - 4, 7); c.fillStyle = kind ? B : Wt; c.fill(); c.lineWidth = 3; c.strokeStyle = kind ? Wt : K; rr(c, 5, 5, TW - 10, TH - 10, 5); c.stroke(); c.fillStyle = kind ? Wt : K; c.textAlign = 'center'; c.textBaseline = 'middle';
  const L = String(text).split('|').filter(Boolean).slice(0, 2); let fs = L.length > 1 ? 23 : 30; c.font = `700 ${fs}px Inter,Arial,sans-serif`; const wmax = Math.max(...L.map(l => c.measureText(l).width)); if (wmax > TW - 22) { fs *= (TW - 22) / wmax; c.font = `700 ${fs}px Inter,Arial,sans-serif`; } L.forEach((l, k) => c.fillText(l, TW / 2, L.length > 1 ? 20 + k * 26 : 33)); c.restore(); dirty = true;
  return { i, uv: [(x + 1) / tcv.width, (y + 1) / tcv.height, (x + TW - 1) / tcv.width, (y + TH - 1) / tcv.height] };
}
export const unword = w => { if (w) free.push(w.i); };
export function flush() { if (dirty && ttex) { ttex.needsUpdate = true; dirty = false; } }
