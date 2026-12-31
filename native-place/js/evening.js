// when the lamps come on, the drum group practises in the street: five drums, two pairs of cymbals, and whoever has feet
import { pick, lerp } from './data.js';
import * as gfx from './gfx.js';
import * as phys from './phys.js';
import * as g from './game.js';
import * as fun from './fun.js';
import * as vo from './voice.js';
import { stamp, lin } from './vehicles.js';
const T = window.THREE, G = window.G, R = Math.random, M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v3 = new T.Vector3(), one = new T.Vector3(1, 1, 1), RED = lin('#b3202a'), GOLD = lin('#e2b23c'), GREY = [.5, .5, .5];
let F = null, t0 = 0;
function make() {
  const [X, Z] = fun.spots.drum, yw = fun.drumYaw(), fx = Math.sin(yw), fz = Math.cos(yw), n = []; F = { X, Z, n, d: [], c: [] };
  const add = (cast, side, fwd, turn, clip, dye, fem = 0) => { const h = phys.solve(X + fz * side + fx * fwd, Z - fx * side + fz * fwd, .3, 0, 1.6), I = window.People.cast()[cast], D = window.People.DYE[cast]; if (Math.hypot(h.x - X, h.z - Z) > 9) return null; const o = G.extraP(null, { age: 30 }, h.x, h.z, yw + turn, clip, { still: true, look: { cast, fem, age: cast === 'oldman' ? 66 : 28, lod: 0, tall: I.h * lerp(.96, 1.04, R()), skinTo: .78 + R() * .3, dye: dye || (D ? pick(R, D) : {}) } }); n.push(o); return o; };
  for (let i = 0; i < 5; i++) { const o = (i - 2) * 1.05; F.d.push(add(i % 2 ? 'student' : 'mundu', o, -.35 - .22 * Math.abs(i - 2), -o * .08, 'drum_fast', { top: '#d8a21c' })); }
  for (const s of [-3.3, 3.3]) F.c.push(add('mundu', s, .35, -s * .2, 'clapping', { top: '#efe9dc' }));
  const Q = [6, 9, 13][gfx.Q.level], W_ = [['student', 'dance_wild'], ['selvan', 'dance_fun'], ['churidar', 'clapping', 1], ['student', 'dance_circle'], ['oldman', 'idle_back'], ['tourist', 'photo', 1], ['house', 'clapping', 1], ['mundu', 'dance_fun'], ['churidar', 'selfie', 1], ['office', 'clapping'], ['saree', 'idle_hips', 1], ['student', 'dance_wild'], ['scarf', 'clapping', 1]];
  for (let i = 0; i < Q; i++) { const [c, clip, fem] = W_[i], a = (i / Q - .5) * 2.5, r = 4.4 + (i % 3) * .95; add(c, Math.sin(a) * r, Math.cos(a) * r, Math.PI + a, clip, null, fem || 0); }
  vo.festival({ x: X, z: Z });
}
function stop() { for (const o of F.n) if (o) o.kill(); F = null; vo.festival(null); }
export function step(dt) {
  if ((t0 -= dt) > 0) return; t0 = .5; const at = fun.spots.drum, s = g.s, p = G.p; if (!at || !s) return; const on = s.hour > 17.2 && s.hour < 21.4 && gfx.light.rain < .3 && p.x < 8000 && !(G.mis && G.mis_.cur && G.mis_.cur.m.id === 'j-drum'), d = Math.hypot(p.x - at[0], p.z - at[1]);
  if (!F && on && d < 100) { make(); if (s.told.drum !== s.day && d < 80) { s.told.drum = s.day; G.ui.toast('<b>Drums!</b><small>The drum group practises for the festival, until nine in the evening. You may join in.</small>', 6000); } } else if (F && (!on || d > 135)) stop();
}
const put = (k, x, y, z, rx, ry, rz, c, sc = 1) => { M.compose(v3.set(x, y, z), q.setFromEuler(e.set(rx, ry, rz, 'YXZ')), one.set(sc, sc, sc)); stamp('fun.' + k, M, c, GOLD, 12); };
export function draw() {
  if (!F) return; const c = gfx.camera.position; if (Math.hypot(F.X - c.x, F.Z - c.z) > 70) return;
  for (const o of F.d) { const a = o && o.a; if (!a || !a.g.visible) continue; const f = [Math.sin(a.yaw), Math.cos(a.yaw)]; put('chenda', a.x + f[0] * .30, a.y + .96, a.z + f[1] * .30, 0, a.yaw, .10, RED); for (const h of ['R', 'L']) { const m = fun.hand(a, h).elements; put('stick', m[12], m[13], m[14], 1.1, a.yaw, 0, GREY); } }
  for (const o of F.c) { const a = o && o.a; if (!a || !a.g.visible) continue; for (const h of ['R', 'L']) { const m = fun.hand(a, h).elements; put('cymbal', m[12], m[13], m[14], 0, a.yaw, 1.45, GOLD); } }
}
export const live = () => !!F;
