// Sweden: the same body and the same wheels on another ground. Starts by itself when the save says you live there, or when you only want to practise driving
import { W, clamp, lerp, wrap } from './data.js';
import * as gfx from './gfx.js';
import * as phys from './phys.js';
import * as veh from './vehicles.js';
import * as act from './actors.js';
import * as input from './input.js';
import * as carphys from './carphys.js';
import * as props from './props.js';
import * as dash from './dash.js';
import { Player, follow, cam } from './player.js';
import * as g from './game.js';
import * as ui from './ui.js';
import * as snd from './sound.js';
import * as save from './save.js';
import * as phone from './phone.js';
import { C, openCity, nearestEdge, at, project } from './se_data.js';
import * as land from './se_land.js';
import * as traffic from './se_traffic.js';
import * as map from './se_map.js';
import * as coach from './se_coach.js';
import * as sg from './se_sign.js';
const T = window.THREE, G = window.G, f3 = new T.Vector3(), took = input.took; let fr = 0;
export const CITY = { jkp: ['Jönköping', 'Småland, by lake Vättern'], gbg: ['Göteborg', 'The west coast'], sto: ['Stockholm', 'The capital, on its islands'] };
export const X = { id: null, practice: false, mods: [], t: 0, car: null, snow: 0, rain: 0, freeze: false, S: null, menu: null, story: null };   // what the other Swedish modules hang on
export const kr = n => Math.round(n).toLocaleString('sv-SE').replace(/\u00a0|\u202f/g, ' ') + ' kr';
/* ---------- the light of the north ---------- */
export function setLight(h, r = Math.max(X.rain, X.snow * .55)) {
  const S = land.SE.season, a = S ? 4.4 : 8.4, b = S ? 21.6 : 16.0; let k; if (h >= a && h <= b) k = 6.1 + (h - a) / (b - a) * 12.5; else { const n = h < a ? h + 24 - b : h - b; k = (18.6 + n / (24 - (b - a)) * 11.5) % 24; }
  gfx.setTime(k, r); const d = gfx.light.sunDir; if (k > 6.1 && k < 18.6) { d.y *= S ? .8 : .42; d.normalize(); gfx.S.uSun.value.copy(d); } const f = gfx.scene.fog; f.far = [1500, 2100, 2700][gfx.Q.level] * lerp(1, .3, Math.max(X.rain * .8, X.snow)); f.near = 40; if (!S) gfx.renderer.toneMappingExposure *= .90; if (!S) gfx.S.uWet.value = X.rain;
}
/* ---------- snow that falls ---------- */
let snowM = null;
function makeSnow() { const n = 2800, P = new Float32Array(n * 3), r = Math.random; for (let i = 0; i < n; i++) P.set([r() * 40 - 20, r() * 24, r() * 40 - 20], i * 3); const ge = new T.BufferGeometry(); ge.setAttribute('position', new T.BufferAttribute(P, 3)); snowM = new T.Points(ge, new T.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { t: gfx.S.uTime, c: { value: new T.Vector3() }, a: { value: 0 }, n: gfx.S.uNight, px: { value: 300 } }, vertexShader: 'uniform float t,a,px; uniform vec3 c; varying float vA; void main(){ vec3 p=position; p.y=mod(p.y-t*(1.1+fract(position.x*.37)*.9),24.); p.x+=sin(t*.7+position.z)*.35; p.z+=cos(t*.5+position.x)*.35; vec3 w=vec3(mod(p.x-c.x+20.,40.)-20.+c.x,p.y+c.y-9.,mod(p.z-c.z+20.,40.)-20.+c.z); vec4 m=viewMatrix*vec4(w,1.); vA=smoothstep(.4,2.5,-m.z)*a*step(fract(position.z*.113),a*1.2); gl_PointSize=px*(.035+.03*fract(position.y*.71))/max(.6,-m.z); gl_Position=projectionMatrix*m; }', fragmentShader: 'uniform float n; varying float vA; void main(){ float d=length(gl_PointCoord-.5); if(d>.5||vA<.01) discard; gl_FragColor=vec4(mix(vec3(.97,.98,1.),vec3(.62,.68,.80),n*.8),(1.-d*2.)*.9*min(1.,vA*1.6)); }' })); snowM.frustumCulled = false; snowM.renderOrder = 8; gfx.scene.add(snowM); }
/* ---------- who you are here ---------- */
function heroSpec(look, winter) { if (!winter) return { ...act.heroLook(look, 'tee', { top: look.top || '', bot: look.bot || '' }), outfit: 'casual' }; const f = look.fem > .5 ? 1 : 0; return { plain: 1, fem: f, age: look.age || 24, lod: 0, origin: [.18, .2, .62], skin: look.skin || '#a9764f', hairCol: '#17110d', eyes: '#2e1c12', build: 0, tall: f ? 1.62 : 1.75, beard: 0, greyFrom: 52, outfit: 'puffer', cols: { top: look.top || (f ? '#7a2f3f' : '#27405f'), top2: '#1b2430', bot: '#2b3444', shoe: '#2a2320', keep: 1 }, hair: f ? 'pony' : 'short' }; }
export function dress() { const s = g.s, p = G.p; if (!p) return; p.a.p.set(heroSpec(s.look || phone.LOOK0, !land.SE.season)); }
/* ---------- your own car ---------- */
const CARS = { car: ['Small car', '#b9bcc0'], sedan: ['Family car', '#27405f'], suv: ['Electric car', '#e9eaeb'] };
let roof = null; function roofSign() { const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64; const c = cv.getContext('2d'); c.fillStyle = '#c4122b'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#fff'; c.font = '800 34px Inter,Arial,sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ÖVNINGSKÖR', 128, 34); const t = new T.CanvasTexture(cv); t.colorSpace = T.SRGBColorSpace; const m = new T.MeshLambertMaterial({ map: t }), d = new T.MeshLambertMaterial({ color: '#c4122b' }); roof = new T.Mesh(new T.BoxGeometry(.62, .17, .10), [d, d, d, d, m, m]); roof.matrixAutoUpdate = false; roof.visible = false; gfx.scene.add(roof); }
const M4 = new T.Matrix4(), M5 = new T.Matrix4();
export function giveCar(kind, x, z, yaw, o = {}) { if (X.car) { const i = traffic.own.indexOf(X.car); if (i >= 0) traffic.own.splice(i, 1); if (G.p.veh === X.car) { X.car.driver = null; G.p.veh = null; act.unsit(G.p.a); } } const v = new veh.Veh(kind, x, z, yaw, o.col || CARS[kind][1]); v.mine = 1; v.lights = 1; v.school = !!o.school; v.label = o.school ? 'The driving school’s car' : CARS[kind][0]; traffic.own.push(v); X.car = v; v.settle(); return v; }
// at the kerb of the nearest street, on the right side, nose in the direction of the traffic
export function dropCar() { const v = X.car; if (!v) return; const i = traffic.own.indexOf(v); if (i >= 0) traffic.own.splice(i, 1); if (G.p.veh === v) { v.driver = null; G.p.veh = null; act.unsit(G.p.a); } X.car = null; if (g.s && g.s.se && g.s.se.car) delete g.s.se.car[X.id]; }
export function kerbNear(x, z, r = 140) { const n = nearestEdge(x, z, r, e => !e.tunnel && !e.bridge && e.rk >= 2 && e.rk <= 6 && !e.rnd && e.len > 26 && !e.priv); if (!n) return null; const e = n.e, dir = e.ow ? 1 : n.side > 0 ? -1 : 1, lo = e.cut[0] + 9, hi = e.len - e.cut[1] - 9; for (const d of [0, 8, -8, 16, -16, 26, -26]) { const s = clamp(n.s + d, Math.min(lo, e.len / 2), Math.max(hi, e.len / 2)); if (e.cr.some(c => Math.abs(c.s - s) < 11)) continue; const q = at(e, s, dir > 0 ? -(e.cw / 2 - 1.05) : e.cw / 2 - 1.05), yaw = Math.atan2(q[2] * dir, q[3] * dir); if (traffic.own.some(v => Math.hypot(v.x - q[0], v.z - q[1]) < 5) || traffic.cars.some(v => Math.hypot(v.x - q[0], v.z - q[1]) < 7)) continue; return [q[0], q[1], yaw]; } return null; }
export function carHere() { const p = G.p, k = kerbNear(p.x, p.z); if (!k) return false; const v = X.car; if (!v || v === p.veh) return false; v.x = k[0]; v.z = k[1]; v.yaw = k[2]; v.v = v.sl = v.w = 0; v.hide = false; v.settle(); return true; }
/* ---------- the bottom of the screen while you drive: blinkers, the limit, the speed ---------- */
let D = null, limShown = -1, spdShown = -1;
function hudInit() { const h = ui.T.hud, d = ui.el('div', '#sedash', `<button id="bIL" class="ind" aria-label="Left indicator" aria-pressed="false"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 5 3 12l8 7v-4h10V9H11z" fill="currentColor"/></svg></button><canvas id="selim" width="92" height="92" role="img" aria-label="Speed limit"></canvas><div class="spd num"><b>0</b><small>km/h</small></div><button id="bIR" class="ind" aria-label="Right indicator" aria-pressed="false"><svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="m13 5 8 7-8 7v-4H3V9h10z" fill="currentColor"/></svg></button>`, h); d.hidden = true; D = { d, l: d.querySelector('#bIL'), r: d.querySelector('#bIR'), lim: d.querySelector('#selim'), spd: d.querySelector('.spd b') }; D.l.addEventListener('pointerdown', e => { blink(1); e.preventDefault(); }); D.r.addEventListener('pointerdown', e => { blink(2); e.preventDefault(); }); }
export function blink(k) { const v = G.p.veh; if (!v || v.K.two) return; v.ind = v.ind === k ? 0 : k; arm = 0; snd.play('tick'); }
let arm = 0; function blinkAuto(v) { if (!v.ind || v.ind > 2) { arm = 0; return; } const s = v.steer * (v.ind === 1 ? 1 : -1); if (s > .2) arm = 1; else if (arm && s < .04) { v.ind = 0; arm = 0; } }
function hud() { const p = G.p, v = p.veh, on = !!v && !v.K.two && !G.menu; if (D.d.hidden === on) D.d.hidden = !on; if (!on) return; const k = Math.round(Math.abs(v.v) * 3.6); if (k !== spdShown) { spdShown = k; D.spd.textContent = k; } const pl = traffic.T.pl, lim = pl ? pl.e.v : 0; if (lim !== limShown) { limShown = lim; const c = D.lim.getContext('2d'); c.clearRect(0, 0, 92, 92); if (lim > 7) c.drawImage(sg.picture('C31-' + lim, 92), 0, 0); else if (lim) c.drawImage(sg.picture('E9', 92), 0, 0); D.lim.setAttribute('aria-label', lim > 7 ? `Speed limit ${lim}` : lim ? 'Walking speed' : 'No limit known'); } const over = lim > 7 && k > lim + 3; D.d.classList.toggle('over', over); const ph = (gfx.S.uTime.value * 1.5) % 1 < .55; D.l.classList.toggle('on', (v.ind === 1 || v.ind === 3) && ph); D.r.classList.toggle('on', (v.ind === 2 || v.ind === 3) && ph); D.l.setAttribute('aria-pressed', v.ind === 1); D.r.setAttribute('aria-pressed', v.ind === 2); }
/* ---------- money ---------- */
export function pay(n, why) { const s = g.s; s.se.kr += n; if (why) { s.log.unshift([s.day, why, n]); s.log.length = Math.min(40, s.log.length); } money(); snd.play(n > 0 ? 'coin' : 'tick'); }
const money = () => { ui.T.money.textContent = X.practice ? '' : kr(g.s.se.kr); };
/* ---------- start ---------- */
export async function boot(o) {
  const { id, q, load } = o; X.id = id; X.q = q; X.practice = !!o.practice; document.documentElement.classList.add('se'); document.documentElement.classList.toggle('practice', X.practice); { const e = document.querySelector('#start'); if (e) { const ml = e.querySelector('.ml'), ld = e.querySelector('.ld'); if (ml) ml.textContent = 'Sverige'; if (ld) ld.textContent = `${CITY[id][0]}. ${X.practice ? 'Real streets, real signs, and a teacher in the seat beside you.' : 'Snow on the roofs, a key in your pocket, and everything you learnt at home.'}`; } }
  W.x0 = W.z0 = -1e7; W.x1 = W.z1 = -1e7 + 1; W.at = {}; load(.08); await openCity(id); load(.2); let n = 0; const st = X.practice ? (() => { const a = save.read(), s = g.START(); s.name = a ? a.name : ''; s.look = a ? a.look : null; try { Object.assign(s, { se: JSON.parse(localStorage.getItem('naadu-se') || 'null') || undefined }); } catch { } s.hour = s.se && s.se.hour || 11.5; return s; })() : o.state || save.read() || g.START(); g.setState(st); st.se ||= { kr: 0, pos: {}, car: {} }; st.se.pos ||= {}; st.se.car ||= {}; X.S = st.se;
  await Promise.all([gfx.textures('', () => load(.2 + ++n * .05)), veh.loadModels(''), (window.People.small = gfx.Q.level === 0, act.loadPeople(''))]); load(.6); gfx.addSky(); props.glowInit(); veh.mirror(['car', 'sedan', 'suv', 'bus']); dash.flip(); traffic.prepare(); land.watch(traffic.tileOn, traffic.tileOff); X.mods.push(traffic, coach); traffic.T.n = [14, 24, 34][gfx.Q.level]; traffic.T.np = [8, 14, 20][gfx.Q.level];
  land.SE.R = [300, 400, 520][gfx.Q.level]; land.season(q.has('summer') ? 1 : st.se.season != null ? st.se.season : new Date().getMonth() > 3 && new Date().getMonth() < 9 ? 1 : 0); land.init(); g.init(); makeSnow(); roofSign(); hudInit(); load(.7); if (q.has('snow')) X.snow = +q.get('snow') || .7; if (q.has('rain')) X.rain = +q.get('rain') || .6;
  G.p = new Player(heroSpec(st.look || phone.LOOK0, !land.SE.season)); const p0 = st.se.pos[id] || startPlace(); if (q.has('h')) st.hour = +q.get('h'); setLight(st.hour); gfx.environment();
  await land.ready(p0[0], p0[1], 220, f => load(.7 + f * .28)); G.p.at(p0[0], p0[1], p0[2] || 0); G.p.a.show(true); G.menu = false; G.all.length = 0; cam.fix = null; cam.tx = 1e9; G.life = { cars: traffic.cars, people: [] }; G.cold = !land.SE.season;
  { const c = st.se.car[id], k = c && land.loaded(c[1], c[2]) ? [c[1], c[2], c[3]] : kerbNear(p0[0], p0[1]); if (k && (X.practice || c)) giveCar(c ? c[0] : 'sedan', k[0], k[1], k[2], { school: X.practice || c && c[4] }); }
  G.setQuality = l => { gfx.quality(l); gfx.setShadow(); land.SE.R = [300, 400, 520][l]; traffic.T.n = [14, 24, 34][l]; traffic.T.np = [8, 14, 20][l]; };
  G.build1 = () => { const f = gfx.camera.getWorldDirection(f3), l = Math.hypot(f.x, f.z) || 1; land.step(G.p.x, G.p.z, f.x / l, f.z / l); };
  G.save = () => { const s = g.s; if (!s) return; const p = G.p; s.se.pos[id] = [+p.x.toFixed(1), +p.z.toFixed(1), +p.yaw.toFixed(2)]; s.se.season = land.SE.season; if (X.car && !X.car.hide) s.se.car[id] = [X.car.kind, +X.car.x.toFixed(1), +X.car.z.toFixed(1), +X.car.yaw.toFixed(2), X.car.school ? 1 : 0]; coach.keepStat(); if (X.practice) { s.se.hour = s.hour; try { localStorage.setItem('naadu-se', JSON.stringify(s.se)); } catch { } } else { s.land = id; save.write(s); } };
  G.step1 = step; G.render = render; G.se = { land, C, X, at, nearestEdge, setLight, traffic, coach, map, giveCar, carHere }; G.openMap = openMap; G.phone = pg => X.menu && X.menu.open(pg); G.toMenu = leave; ui.alt.mini = (cv, u) => { map.mini(cv, u); hud(); }; map.M.pins = pins;
  const [menu, story] = await Promise.all([import('./se_menu.js'), X.practice ? null : import('./se_story.js')]); X.menu = menu; menu.init(X); if (story) { X.story = story; await story.init(X); X.mods.push(story); }
}
// where you stand when you come to a town for the first time: in front of its main station, or else a quiet street near the middle
function startPlace() { const st = C.poi.filter(p => p[1] === 'station'), c = st.find(p => /central/i.test(p[0])) || st[0], x = c ? c[2] : 0, z = c ? c[3] : 0, k = kerbNear(x, z, 260) || kerbNear(0, 0, 900); if (k) { const s = Math.sin(k[2]), co = Math.cos(k[2]); return [k[0] - co * 2.35, k[1] + s * 2.35, k[2]]; } const e = nearestEdge(0, 0, 3000, e => !e.tunnel); const q = at(e.e, e.e.len / 2, -(e.e.cw / 2 + 2.2)); return [q[0], q[1], Math.atan2(q[2], q[3])]; }
export function begin() { ui.hud(true); phone.hideStart && phone.hideStart(); money(); ui.where(CITY[X.id][0], CITY[X.id][1]); if (X.practice && !X.S.told) { X.S.told = 1; setTimeout(() => ui.toast('<b>Your teacher’s car stands at the kerb</b><small>Get in, then open the phone: Driving school. Blinkers are Q and T, or the arrows beside the speed.</small>', 11000), 1500); } if (X.story) X.story.begin(); }
// away from this town: keep everything once more, say where you go, and keep nothing after that (the page saves again while it closes, and that must not bring you back)
const away = (tag, land) => { G.save(); if (X.practice) { try { land ? localStorage.setItem('naadu-go', JSON.stringify({ id: land, practice: 1 })) : localStorage.removeItem('naadu-go'); } catch { } } else { try { localStorage.removeItem('naadu-go'); } catch { } g.s.land = land; save.write(g.s); } G.save = () => { }; input.I.on = false; save.hop(tag); };
export function leave() { away('kerala', null); }
export function travel(id) { away((X.practice ? 'drive-' : 'sweden-') + id, id); }
/* ---------- the map, and pins on it ---------- */
function pins() { const o = []; if (X.car && !X.car.hide && X.car !== G.p.veh) o.push({ t: 'car', x: X.car.x, z: X.car.z, l: 'C', n: 'Your car', edge: 1 }); if (coach.K.route) o.push({ t: 'goal', x: coach.K.route.to[0], z: coach.K.route.to[1], edge: 1 }); if (X.story) o.push(...X.story.pins()); return o; }
function openMap() { if (g.inTalk()) return; map.big((x, z, name) => { if (coach.K.mode !== 'free') return ui.toast('The teacher decides the way in a lesson.'); if (coach.goTo(x, z, name)) { ui.toast(`<b>${name ? ui.esc(name) : 'The way is set'}</b><small>${(coach.K.route.len / 1000).toFixed(1)} km by car. Follow the blue line.</small>`, 4200); snd.play('tick'); } else ui.toast('No street leads there.'); }, ui.layer, ui.close, ui.ic); snd.play('open'); }
/* ---------- one step ---------- */
let whT = 0, strN = '', envT = 0, lampT = 0; const lampsNear = [];
function step(dt) {
  input.read(dt); if (G.bot) G.bot(); const p = G.p, I = input.I, s = g.s; cam.sens = g.SET.sens; cam.inv = g.SET.inv; X.t += dt; land.sigStep(X.t);
  if (p.veh) { const v = p.veh; if (v.auto && (Math.abs(I.y) > .3 || Math.abs(I.x) > .3 || I.gas || I.rev || I.brake) && !G.bot) { traffic.autopilot(null); v.sl = v.w = 0; v.halt = 0; ui.toast('<b>You drive</b><small>The teacher lets go of the wheel.</small>', 3000); } if (!v.auto) v[v.K.two ? 'drive' : 'real'](dt, I.gas || I.rev ? I.gas - I.rev : I.y, -I.x, I.brake, G.all); p.x = v.x; p.z = v.z; p.y = v.y; p.seated(dt, G); s.n.km += Math.abs(v.v) * dt / 1000; if (v.hitV > 2.6) { snd.play('hit', v, clamp(v.hitV / 9, .3, 1)); cam.shake = Math.min(.3, v.hitV * .02); coach.hit(v.hitV, v.touched); } v.hitV = 0; v.touched = null; blinkAuto(v); } else p.walk(dt, G);
  for (const v of G.all) { if (v.shut > 0) { v.shut -= dt; const k = clamp(v.shut / .4); v.door = Math.sign(v.door || 1) * 1.05 * k; if (v.shut <= 0) { v.door = 0; snd.play('door', v); } } if (v !== p.veh && (v.kx || v.kz || v.kw)) { carphys.knocked(v, dt); v.after(0); } }
  g.tick(dt); for (const k in g.npcs) g.npcs[k].step(dt); for (const m of X.mods) m.step && m.step(dt);
  // the clock, the sky
  if (!X.freeze) { s.hour += dt * g.RATE * (p.veh ? .6 : 1); if (s.hour >= 24) { s.hour -= 24; s.day++; } } G.hour = s.hour; setLight(s.hour); envT -= dt; if (envT <= 0) { envT = 2; gfx.environment(); }
  interact(dt); follow(dt, p, G);
}
function interact(dt) {
  const p = G.p, I = input.I, v = p.veh; if (g.inTalk() || !I.on) { ui.prompt(null); return; }
  whT -= dt; if (whT <= 0) { whT = .6; const n = nearestEdge(p.x, p.z, 14), nm = n ? n.e.name : ''; if (nm && nm !== strN) { strN = nm; if (v) ui.where('', nm); } G.street = nm; }
  const here = !p.busy && !p.air ? g.findSpot() : null, nv = v ? null : g.nearVeh(); ui.prompt(here ? here.text : null); if (took('act')) { if (here) here.fn(); else if (v) blink(2); } if (took('il')) blink(1); if (took('ir')) blink(2); const usable = nv && (nv.mine || nv.job); ui.buttons(v, !!usable, usable && nv.kind);
  if (took('veh')) { if (v) { if (v.lock) ui.toast(v.lock); else if (Math.abs(v.v) > 3.9) v.brakeOut = 1; else if (p.leave(G)) { snd.play('door'); v.ind = 0; X.story && X.story.on && X.story.on('out', v); } } else if (p.board) p.board = null; else if (usable) p.enter(nv, G, q => { snd.play('engine'); ui.where('', q.label || q.K.name); X.story && X.story.on && X.story.on('in', q); }); else if (nv) ui.toast('<b>Not yours</b><small>Your own car shows as C on the map.</small>'); }
  if (v && v.brakeOut) { v.v *= Math.exp(-dt * 3.4); if (Math.abs(v.v) < 3.5) { v.brakeOut = 0; if (p.leave(G)) snd.play('door'); } } if (v && took('radio') && !v.K.two) { const i = ((snd.station() < 0 ? 0 : snd.station()) + 1) % 4; snd.radio(i); ui.where('', snd.STATIONS[i]); } if (v && took('cam') && v.X.eye) { cam.inside = !cam.inside; snd.play('tick'); ui.where('', cam.inside ? 'From the driver’s seat' : 'From behind'); } if (v && I.horn && !G.horned) snd.play('honk', v); G.horned = I.horn; if (!v && snd.station() > 0) snd.radio(0);
  if (took('phone')) G.phone(); if (took('map')) G.openMap(); if (took('esc')) G.phone('set');
}
/* ---------- one picture ---------- */
function render(dt = .016) {
  const p = G.p, c = gfx.camera.position; window.People.eye = c; window.People.zoom = 58 / gfx.camera.fov; veh.beginDraw(); props.glowBegin(); for (const v of G.all) v.draw(Math.hypot(v.x - c.x, v.z - c.z)); if (p.veh && !G.all.includes(p.veh)) p.veh.draw(0); if (p.veh) p.veh.seat(p.a, dt, true);
  const f = gfx.camera.getWorldDirection(f3), l = Math.hypot(f.x, f.z) || 1, fx = f.x / l, fz = f.z / l; gfx.S.uTime.value += dt; for (const m of X.mods) m.draw && m.draw(c, dt, fx, fz); night(p, c); dash.draw(); g.frame(dt); props.flush(); veh.endDraw();
  if (roof) { const v = X.car; roof.visible = !!(v && v.school && !v.hide && Math.hypot(v.x - c.x, v.z - c.z) < 90); if (roof.visible) { roof.matrix.copy(v.m).multiply(M4.makeTranslation(0, v.X.size[1] + .07, -.1)).multiply(M5.makeRotationY(Math.PI / 2)); roof.matrixWorldNeedsUpdate = true; } }
  if (snowM) { const a = land.SE.season ? 0 : X.snow; snowM.visible = a > .02; if (snowM.visible) { const u = snowM.material.uniforms; u.c.value.copy(c); u.a.value = a; u.px.value = gfx.renderer.domElement.height * 1.1; } }
  gfx.S.uHero.value.set(p.x, p.y + 1.1, p.z, cam.fix ? -1 : p.veh ? 0 : 1); const a = gfx.Q.area; gfx.follow(p.x + fx * a * .45, p.z + fz * a * .45, p.y); gfx.renderer.info.reset(); fr++; gfx.renderer.shadowMap.needsUpdate = gfx.Q.level > 1 || fr % (gfx.Q.level ? 2 : 3) === 0; gfx.renderer.render(gfx.scene, gfx.camera); return gfx.renderer.info.render;
}
// lamps along the street and the beams of the cars, once it is dark
function night(p, c) {
  const n = gfx.S.uNight.value; if (n < .03) return; if (fr % 20 === 0 || !lampT) { lampT = 1; lampsNear.length = 0; for (const t of land.tiles.values()) { if (t.st !== 2 || !t.lamps) continue; const dx = Math.max(0, Math.abs(t.x0 + 128 - c.x) - 128), dz = Math.max(0, Math.abs(t.z0 + 128 - c.z) - 128); if (dx * dx + dz * dz > 170 * 170) continue; for (const q of t.lamps) { const d = (q[0] - c.x) ** 2 + (q[2] - c.z) ** 2; if (d < 170 * 170) lampsNear.push([d, q]); } } lampsNear.sort((a, b) => a[0] - b[0]); lampsNear.length = Math.min(lampsNear.length, 150); }
  for (let i = 0; i < lampsNear.length; i++) { const q = lampsNear[i][1]; props.halo(q[0], q[1], q[2], 1.05, .9, 1); if (i < 90) props.pool(q[0], land.top(q[0], q[2]) + .06, q[2], 8.5, 8.5, 0, .42, 1); }
  const beam = (v, k) => { for (const [x, y, z] of v.X.lamp) { const co = Math.cos(v.yaw), s = Math.sin(v.yaw), wx = v.x + x * co + z * s, wz = v.z - x * s + z * co; props.halo(wx, v.y + y, wz, .5 * k, .8 * k, 1); } const L = 7, s = Math.sin(v.yaw), co = Math.cos(v.yaw); props.pool(v.x + s * (v.K.hl + L * .85), v.y + .10, v.z + co * (v.K.hl + L * .85), 3.4, L, v.yaw, .8 * k, 1); }; if (p.veh) beam(p.veh, 1.15); for (const v of traffic.cars) if (Math.hypot(v.x - p.x, v.z - p.z) < 90) beam(v, .8);
}
void wrap; void project; void phys;
