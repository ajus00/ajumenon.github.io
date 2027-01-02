// the screens in the family cars: speed and battery behind the wheel, the map in the middle. Only there when you look from the driver's seat
import { scene, S } from './gfx.js';
import { cam } from './player.js';
import * as ui from './ui.js';
import * as g from './game.js';
import * as fam from './family.js';
import { clamp } from './data.js';
const T = window.THREE, G = window.G, AT = { suv: [[-.38, 1.0196, .5038, .293, .103], [0, 1.035, .4950, .294, .144]], sedan: [[-.36, .8696, .4698, .273, .103], [0, .815, .4860, .258, .118]] };
let A = null, B = null, n = 0; const M = new T.Matrix4(), TURN = new T.Matrix4().makeRotationY(Math.PI), LEAN = new T.Matrix4().makeRotationX(.35).multiply(TURN);
function make(w, h) { const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = T.LinearFilter; const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: t, toneMapped: false, fog: false })); m.matrixAutoUpdate = false; m.frustumCulled = false; m.visible = false; scene.add(m); return { cv, c: cv.getContext('2d'), t, m }; }
const round = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, w, h, r) : c.rect(x, y, w, h); };
function dials(c, W, H, v) {
  c.fillStyle = '#0a0e13'; c.fillRect(0, 0, W, H); const ev = !!v.K.ev, own = v === g.mine.fam, k = own ? clamp(fam.o.fuel / 35) : .8, f = (s, w = 600) => { c.font = `${w} ${s}px Inter,system-ui,sans-serif`; }; c.textBaseline = 'alphabetic';
  // the hood hides the upper third and the wheel the middle, so everything stands left and right of it
  c.textAlign = 'center'; c.fillStyle = '#fff'; f(66, 700); c.fillText(Math.round(Math.abs(v.v) * 3.6), 82, 98); f(17); c.fillStyle = '#9fb0bf'; c.fillText('km/h', 82, 122);
  const col = k < .15 ? '#ff6a4a' : ev ? '#5fd08a' : '#ffbf3f'; c.strokeStyle = '#4a5866'; c.lineWidth = 3; round(c, 262, 52, 62, 26, 6); c.stroke(); c.fillStyle = col; round(c, 266, 56, Math.max(3, 54 * k), 18, 3); c.fill(); if (ev) { c.fillStyle = '#4a5866'; c.fillRect(326, 60, 4, 10); } f(20); c.fillStyle = '#dfe7ee'; c.textAlign = 'left'; c.fillText(ev ? Math.round(k * 100) + '%' : 'Fuel', 336, 72); c.textAlign = 'center';
  f(22, 700); ['P', 'R', 'D'].forEach((l, i) => { const on = i === (v.v < -.2 ? 1 : Math.abs(v.v) <= .2 ? 0 : 2); c.fillStyle = on ? '#fff' : '#4a5866'; c.fillText(l, 274 + i * 32, 114); });
}
export const on = () => !!(A && A.m.visible);
export function flip() { for (const k in AT) AT[k][0][0] = -AT[k][0][0]; }   // the wheel on the other side
export function draw() {
  const v = G.p && G.p.veh, k = v && cam.inside && AT[v.kind]; if (!k) { if (A && A.m.visible) A.m.visible = B.m.visible = false; return; } if (!A) { A = make(384, 132); B = make(384, 188); }
  for (const [o, p, R] of [[A, k[0], LEAN], [B, k[1], TURN]]) { o.m.visible = true; o.m.matrix.copy(v.m).multiply(M.makeTranslation(p[0], p[1], p[2])).multiply(R).multiply(M.makeScale(p[3], p[4], 1)); o.m.matrixWorldNeedsUpdate = true; o.m.material.color.setScalar(1 - .42 * S.uNight.value); }
  if (n++ % 6 === 0) { dials(A.c, A.cv.width, A.cv.height, v); A.t.needsUpdate = true; } if (n % 6 === 4) { const c = B.c, W = B.cv.width, H = B.cv.height, q = ui.T.cv, s = q ? q.width : 0; c.fillStyle = '#dfe6cc'; c.fillRect(0, 0, W, H); if (s > 40) c.drawImage(q, s * .09, s * .30, s * .82, s * .82 * H / W, 0, 0, W, H); B.t.needsUpdate = true; }
}
