import './core.js';
import { loadWorld, W, ground, clamp, lerp } from './data.js';
import * as gfx from './gfx.js';
import * as world from './world.js';
import * as plants from './plants.js';
import * as weeds from './weeds.js';
import * as phys from './phys.js';
import * as veh from './vehicles.js';
import * as act from './actors.js';
import * as input from './input.js';
import * as props from './props.js';
import * as life from './life.js';
import * as bridges from './bridges.js';
import * as land2 from './land2.js';
import * as fam from './family.js';
import * as places2 from './places2.js';
import * as famst from './famstories.js';
import * as dash from './dash.js';
import * as carphys from './carphys.js';
import { Player, follow, cam } from './player.js';
const T = window.THREE, G = Object.assign(window.G, { gfx, world, plants, weeds, phys, veh, act, input, cam, W, props, life, bridges, land2, carphys });
import * as g from './game.js';
import * as ui from './ui.js';
import * as snd from './sound.js';
import * as mis from './missions.js';
import * as build from './build.js';
import * as home from './home.js';
import * as phone from './phone.js';
import * as save from './save.js';
import { V, onSize, full, root } from './stage.js';
import * as transit from './transit.js';
import * as khaki from './khaki.js';
import * as folk from './folk.js';
import * as fun from './fun.js';
import * as gear from './gear.js';
import * as street from './street.js';
import * as water from './water.js';
import * as vo from './voice.js';
import * as chat from './chatter.js';
import * as evening from './evening.js';
import * as beasts2 from './beasts.js';
import * as meet from './meet.js';
import * as guide from './guide.js';
import { doors } from './houses.js';
Object.assign(G, { g, ui, snd, mis_: mis, build, home, phone_: phone, save_: save, fam, places2, famst, transit, khaki, folk, fun, gear, street_: street, water, vo, chat, evening, meet, guide, voice: vo.voice, hail: chat.hail, hailLine: chat.line, doorOf: b => doors.get(b.i) });
const q = new URLSearchParams(location.search), cv = document.getElementById('view'), f3 = new T.Vector3(); let fr = 0, pr = 1, avg = 16, cool = 4, last = 0, saveT = 25, running = false;
G.minutes = g.RATE * 60; G.sound = (n, at) => snd.play(n, at); G.step = (s, v, w) => snd.step(s, v, w);
const base = () => { const l = gfx.Q.level; return Math.max(.8, Math.min([1.5, 2, 2][l], window.devicePixelRatio || 1, Math.sqrt([.9e6, 2e6, 4.2e6][l] / (V.w * V.h)))); }; G.setQuality = l => { const L = gfx.Q.level; gfx.quality(l); gfx.setShadow(); pr = base(); size(); cool = 4; if (L !== l) plants.updatePlants(gfx.camera.position, 0, 1, true); };
let dirty = false, gone = false; const size = () => { dirty = true; gfx.size(V.w, V.h, pr); ui.open && ui.open.redraw && ui.open.redraw(); };
/* ---------- one step of the world ---------- */
G.step1 = dt => {
  input.read(dt); if (G.bot) G.bot(); const p = G.p, I = input.I; cam.sens = g.SET.sens; cam.inv = g.SET.inv; if (p.boat || p.pass) { p.st = 1; } else if (p.veh) { const v = p.veh, ox = v.x, oz = v.z; v[v.K.two ? 'drive' : 'real'](dt, I.gas || I.rev ? I.gas - I.rev : I.y, -I.x, I.brake, G.all); p.x = v.x; p.z = v.z; p.y = v.y; p.seated(dt, G); if (g.s) g.s.n.km += Math.hypot(v.x - ox, v.z - oz) / 1000; if (v.hitV > 2.6) { snd.play('hit', v, clamp(v.hitV / 9, .3, 1)); cam.shake = Math.min(.3, v.hitV * .02); if (v.touched && v.touched.ai) g.reckless(1, 'You ran into somebody.'); if (!mis.cur || !mis.cur.tick) v.hitV = 0; v.touched = null; } else if (!mis.cur || !mis.cur.tick) v.hitV = 0; } else { const ox = p.x, oz = p.z; p.walk(dt, G); if (g.s && p.x < 8000 && !(p.busy && p.busy.stay)) { const [x, z] = g.pushOut(p.x, p.z, .27); p.x = x; p.z = z; g.s.n.km += Math.hypot(p.x - ox, p.z - oz) / 1000; } }
  for (const v of G.all) { if (v.shut > 0) { v.shut -= dt; const k = clamp(v.shut / .4); v.door = Math.sign(v.door || 1) * 1.05 * k; if (v.shut <= 0) { v.door = 0; snd.play('door', v); } } if (v !== p.veh && (v.kx || v.kz || v.kw)) { carphys.knocked(v, dt); v.after(0); } }
  if (g.s) { g.step(dt); transit.step(dt); folk.step(dt); folk.reached(); fun.step(dt); street.step(dt); chat.step(dt); evening.step(dt); meet.step(dt); meet.rest(dt); mis.step(dt); home.step(dt); fam.step(dt); build.step(dt); } life.step(dt, G); follow(dt, p, G);
};
G.build1 = () => land2.step(G.p.x, G.p.z);
G.onDodge = (p, v, f) => { if (v > 5.5) { if (p.d < 30) { snd.play('swoosh'); chat.dodged(p, v); } g.reckless(1, 'Somebody had to jump out of your way.'); } }; G.onBump = v => { snd.play('honk', v); };
/* ---------- one picture ---------- */
G.render = (dt = .016) => {
  const p = G.p, c = gfx.camera.position; window.People.eye = c; window.People.zoom = 58 / gfx.camera.fov; veh.beginDraw(); for (const v of G.all) v.draw(Math.hypot(v.x - c.x, v.z - c.z)); if (p.veh && !G.all.includes(p.veh)) p.veh.draw(0); if (p.veh) { p.veh.seat(p.a, dt, true); if (p.veh.kind === 'scooter') life.helmet(p.a, [.75, .72, .66]); } life.draw(c, dt); const f = gfx.camera.getWorldDirection(f3), l = Math.hypot(f.x, f.z) || 1, fx = f.x / l, fz = f.z / l; gfx.S.uTime.value += dt; props.draw(c, fx, fz, gfx.S.uTime.value, dt); lights(p); if (g.s) { mis.draw(gfx.S.uTime.value); mis.seatAll(dt); home.draw(); fam.draw(dt); places2.draw(); transit.draw(dt); fun.draw(dt); water.draw(dt); street.draw(); evening.draw(); meet.draw(); gear.draw(); dash.draw(); g.frame(dt); } props.flush(); veh.endDraw();
  gfx.S.uHero.value.set(p.x, p.y + 1.1, p.z, cam.fix ? -1 : p.veh || p.pass || p.boat || p.x > 8000 ? 0 : 1); const a = gfx.Q.area; gfx.follow(p.x + fx * a * .45, p.z + fz * a * .45, p.y); world.cull(c.x, c.z, gfx.Q.far); land2.cull(c.x, c.z, gfx.Q.far); if (p.x < 8000) plants.updatePlants(c, fx, fz); weeds.update(c, fx, fz); gfx.renderer.info.reset(); fr++; gfx.renderer.shadowMap.needsUpdate = gfx.Q.level > 1 || fr % (gfx.Q.level ? 2 : 3) === 0; gfx.renderer.render(gfx.scene, gfx.camera); return gfx.renderer.info.render;
};
function lights(p) { const n = gfx.S.uNight.value; if (n < .03) return; const beam = (v, k) => { for (const [x, y, z] of v.X.lamp) { const c = Math.cos(v.yaw), s = Math.sin(v.yaw), wx = v.x + x * c + z * s, wz = v.z - x * s + z * c; props.halo(wx, v.y + y, wz, .5 * k, .8 * k, 1); } const L = 7, c = Math.sin(v.yaw), s = Math.cos(v.yaw); props.pool(v.x + c * (v.K.hl + L * .85), v.y + .10, v.z + s * (v.K.hl + L * .85), v.K.two ? 2.4 : 3.4, L, v.yaw, .8 * k, 1); }; if (p.veh && p.veh.kind !== 'cycle') { p.veh.lights = 1; beam(p.veh, 1.15); } for (const v of life.cars) if (v.kind !== 'cycle' && Math.hypot(v.x - p.x, v.z - p.z) < 90) beam(v, .8); }
/* ---------- the loop ---------- */
function loop(t) {
  requestAnimationFrame(loop); if (document.hidden) return; const ms = Math.min(120, t - last); last = t; const dt = Math.min(.05, ms / 1000); if (!running || gone) return; if (G.paused) { if (dirty || fr++ % 12 === 0) { dirty = false; G.render(0); } return; } fluent(ms, dt); /* before drawing: a new size empties the picture */ input.I.free = !G.menu && !G.making; if (G.menu) menuCam(dt); if (dt > .034) { G.step1(dt / 2); G.step1(dt / 2); } else G.step1(dt); G.build1(); G.render(dt); snd.tick(dt, G); vo.tick(dt, G); hud(dt); dirty = false;
}
/* ---------- keeps the picture fluent: fewer pixels when it stutters, more when there is room ---------- */
const Z = { top: 9, wait: 25, n: 0, a0: 0, rest: 0, w: 25, r: 30 };
function fluent(ms, dt) {
  avg += (ms - avg) * .06; cool -= dt; if (cool > 0) return; cool = .8; if (Z.rest > 0) { Z.rest -= .8; return; } const b = base(), lo = b * .55;
  if (avg > 24.5) {
    if (!Z.n++) Z.a0 = avg; if (Z.n > 3 && avg > Z.a0 * .92 || pr <= lo * 1.01) { // fewer pixels do not help: fewer things, or the screen itself is set to a slow clock
      Z.n = 0; if (avg > 36 && gfx.Q.level > 0 && g.SET.q == null) { G.setQuality(gfx.Q.level - 1); cool = 5; } else { Z.rest = Z.r; Z.r = Math.min(600, Z.r * 2); if (avg > Z.a0 * .92) { Z.top = 9; pr = b; size(); } } return; }
    if (Z.top < 9) Z.w = Math.min(240, Z.w * 1.7); Z.top = pr * .97; Z.wait = Z.w; pr = Math.max(lo, pr * .86); size(); cool = 1.6;
  } else if (avg < 18.4 && pr < Math.min(b, Z.top)) { Z.n = 0; pr = Math.min(b, Z.top, pr * 1.08); size(); cool = 2.5; } else { if (avg < 21) Z.n = 0; if (Z.top < b && (Z.wait -= .8) < 0) { Z.top *= 1.12; Z.wait = Z.w; } }
}
let hT = 0; function hud(dt) { if (!g.s || G.menu) return; hT -= dt; if (hT <= 0) { hT = .05; ui.minimap(); ui.stats(g.s); ui.drive(dash.on() ? null : G.p.veh, G.p.veh && G.p.veh.fam ? fam.o.fuel : null); /* inside, the car shows it itself */ const H = ui.T.hud.classList; H.toggle('still', !input.I.on); } saveT -= dt; if (saveT < 0) { saveT = 25; if (!mis.cur) G.save(); } }
/* ---------- the camera of the start screen ---------- */
const FLY = [[-254.6, 2.5, -274.6, -250.2, 3.0, -286.6], [-222, 2.6, -262, -262, 5, -300], [-300, 24, -330, -150, 2, -262], [-600, 12, 10, -500, 2, -110], [300, 26, 78, 240, 2, 0], [-470, 9, 90, -360, 2, 40]]; let flyT = 0, flyI = 0; function menuCam(dt) { flyT += dt; if (flyT > 13) { flyT = 0; flyI = (flyI + 1) % FLY.length; life.reset(); } const [x, y, z, a, b, c] = FLY[flyI], k = flyT / 13, dx = (a - x) * .10 * k, dz = (c - z) * .10 * k, sx = (c - z) * .07 * k, sz = -(a - x) * .07 * k; const low = V.w < V.h ? Math.hypot(a - x, c - z) * .24 : 0; cam.fix = { x: x + dx + sx, y: Math.max(y, ground(x + dx, z + dz) + 1.4), z: z + dz + sz, tx: a, ty: b - low, tz: c, fov: V.w < V.h ? 66 : 50, cut: 1 }; G.p.x = lerp(x, a, .4); G.p.z = lerp(z, c, .4); G.p.y = 0; }
/* ---------- saving ---------- */
G.save = () => { const s = g.s; if (!s || G.menu) return; const p = G.p; s.lit = g.packLit(); if (p.x < 8000 && !p.boat && !p.pass) s.pos = [+p.x.toFixed(1), +p.z.toFixed(1), +p.yaw.toFixed(2)]; else s.pos = null; s.vpos = {}; for (const k in g.mine) { const v = g.mine[k]; s.vpos[k] = [+v.x.toFixed(1), +v.z.toFixed(1), +v.yaw.toFixed(2)]; } save.write(s); };
G.hold = () => { G.paused = true; input.letGo(); for (const k in input.pads) input.pads[k] = false; }; G.resume = () => { G.paused = false; input.clearTaps(); }; G.phone = pg => phone.open(pg); G.openMap = () => { if (g.inTalk()) return; ui.bigMap((x, z, pins, r) => { let b = null; for (const p of pins) { const d = Math.hypot(p.x - x, p.z - z); if (d < Math.max(r, 10) && (!b || d < b[0])) b = [d, p]; } if (mis.cur) return ui.toast('First finish what you started.'); g.setTarget(b ? b[1].x : x, b ? b[1].z : z, { own: 1 }); G.route = g.way(G.p.x > 8000 ? G.homeAt[0] : G.p.x, G.p.x > 8000 ? G.homeAt[1] : G.p.z, b ? b[1].x : x, b ? b[1].z : z, true); }); }; G.ending = phone.ending; G.jobPins = mis.pins;
/* ---------- begin ---------- */
function put(st) { const s = st; g.begin(s); fam.begin(s); build.begin(); const p = G.p; home.wear(s.wear || 'tee'); for (const k in s.own) if (s.own[k] && g.LEND[k]) { const v = (s.vpos || {})[k] || [mis.STALL[0] - 3.6 - Object.keys(g.LEND).indexOf(k) * 2.6, mis.STALL[1] - 1.2, 1.2]; g.lend(k, ...v, true); } for (const k in s.rent || {}) if (s.rent[k] > g.now() && (s.vpos || {})['r' + k]) g.hire(k, s.vpos['r' + k]); mis.restore(); if (s.canal) mis.egrets(); if (s.pos && !(ground(s.pos[0], s.pos[1]) < -.6)) p.at(...s.pos); else p.at(...home.outside()); cam.fix = null; cam.tx = 1e9; cam.pitch = .17; life.reset(); G.menu = false; gfx.setTime(s.hour, 0); gfx.environment(); cool = 4; land2.L2.uBrook.value = s.brook ? 0 : .75; if (s.brook) famst.egrets(); famst.soil(); }
G.famTalk = async n => { const m = mis.offer(n.id); if (!m || mis.cur) return false; mis.start(m); return true; };
async function newGame() {
  const p = G.p; G.menu = false; p.a.show(true); const X = -262, Z = -262; p.at(X, Z, 2.5); life.reset(); gfx.setTime(8, 0); gfx.environment(); G.making = true; input.I.on = false; const tall = V.w < V.h, y = 2.5, d = tall ? 3.6 : 3.1; cam.fix = { x: X + Math.sin(y) * d, y: 1.35, z: Z + Math.cos(y) * d, tx: X + (tall ? 0 : Math.cos(y) * .85), ty: tall ? .42 : .98, tz: Z - (tall ? 0 : Math.sin(y) * .85), fov: 40, cut: 1 }; const w = await phone.make(); await ui.fade(true); G.making = false; const s = g.START(); s.fam = fam.DEF(); s.told.fam = 1; s.name = w.name; s.look = w.look; s.top = w.top; s.wear = 'tee'; s.wearv = { tee: 1 }; put(s); const k5 = fam.plan().spots.bed, b = fam.P(k5[4], k5[5]); p.at(b[0], b[1], fam.yawOf(-1, 0), fam.F); cam.fix = null; cam.yaw = fam.yawOf(...(fam.plan().spots.look || [-.8, .5])); cam.pitch = .62; cam.zoom = 1.22; input.I.on = true; ui.hud(true); await g.nap(.4); await ui.fade(false); famst.morning(); }
G.toMenu = async () => { if (ui.open) ui.close(); G.save(); await ui.fade(true); if (mis.cur) g.stopAll('quiet'); await 0; ui.hud(false); if (G.p.veh) { G.p.veh.v = 0; G.p.veh.driver = null; act.unsit(G.p.a); G.p.veh = null; } G.menu = true; vo.music(false); snd.radio(0); input.I.manual = 0; gfx.scene.fog.far = gfx.Q.far; ui.fade(false); front(); };
async function front() { G.p.a.show(false); ui.hud(false); phone.startScreen(); gfx.setTime(16.7, 0); gfx.environment(); const loc = save.read(), c = await Promise.race([cl, new Promise(r => setTimeout(() => r(null), 2500))]); const old = c && (!loc || c.t > loc.t) ? c : loc; const a = await phone.menu(old); if (a === 'go' && old && old.land) { let no = false; try { no = !!sessionStorage.getItem('naadu-nose'); } catch { } if (!no) { save.write(old); G.save = () => { }; save.hop('sweden-' + old.land); return; } old.land = null; setTimeout(() => ui.toast('<b>Sweden could not be loaded</b><small>You are in Kerala for now.</small>', 8000), 3000); } full(); vo.music(); vo.warm('man1', 'woman1'); phone.hideStart(); snd.radio(0); if (a === 'new') return newGame(); await ui.fade(true); G.p.a.show(true); if (old.top) Object.assign(home.WEAR.tee[2], { top: old.top, bot: old.bot }); put(old); ui.hud(true); await ui.fade(false); ui.where('Day ' + old.day, g.ZONES[g.zoneAt(G.p.x, G.p.z)][0]); famst.called().then(() => setTimeout(mis.nextUp, 2600, 8000)); }
let cl = Promise.resolve(null);
(async () => {
  ui.init(G); ui.hud(false); phone.startScreen(); phone.loading(.05); cl = save.cloud().catch(() => null); const S = g.SET, sm = matchMedia('(pointer:coarse)').matches, mem = navigator.deviceMemory || 8, core = navigator.hardwareConcurrency || 4; gfx.quality(q.has('q') ? +q.get('q') : S.q != null ? S.q : sm ? (mem < 4 || core < 4 ? 0 : 1) : core < 6 ? 1 : 2); try { gfx.start(cv); } catch (e) { document.querySelector('#start .ld').textContent = 'This browser cannot show 3D pictures (WebGL). Try another browser or device.'; document.getElementById('load').hidden = true; throw e; }
  // a link or the back button asks for the driving practice in another town: load it
  addEventListener('hashchange', () => { const r = save.route(); if (save.hopping || !r || r.k !== 'drive') return; const X = G.se && G.se.X; if (X && X.practice && X.id === r.id) return; try { if (!G.menu) G.save(); } catch { } location.reload(); });
  // another land: Sweden has its own ground and its own rules, and starts by itself
  { let go = null, no = false; try { go = JSON.parse(localStorage.getItem('naadu-go') || 'null'); no = !!sessionStorage.getItem('naadu-nose'); } catch { } const R = save.route(); if (R && R.k === 'kerala') go = null; else if (R && R.k === 'drive') go = { id: R.id, practice: 1 }; let o = save.read(); const practice = q.has('practice') || !!(go && go.practice) || !!q.get('se') && !q.has('story');
    // the story: of the game on this device and the one in your account, the newer one says where you are
    if (!practice && !q.has('kerala') && !q.has('bot') && !no && (o && o.land || R && R.k === 'sweden' && !save.keeps)) { const c = await Promise.race([cl, new Promise(r => setTimeout(() => r(null), o ? 2500 : 7000))]); if (c && (!o || c.t > o.t)) o = c; }
    const id = q.get('se') || (go && go.id) || (o && o.land); if (id && !q.has('kerala') && !no && ['jkp', 'gbg', 'sto'].includes(id)) { try { const se = await import('./se.js'); await se.boot({ id, cv, q, load: phone.loading, practice, state: practice ? null : o }); input.listen(cv, document.getElementById('stick')); pr = base(); size(); onSize(() => { pr = Math.min(pr, base()); size(); }); phone.loading(1); gfx.onLost(() => { gone = true; G.save(); snd.pause(true); ui.lost(true); }, ok => { if (!ok) return; gone = false; dirty = true; snd.pause(document.hidden); ui.lost(false); });
        try { window.claude?.hot?.snapshot?.(() => { G.save(); return {}; }); } catch { } document.addEventListener('visibilitychange', () => { snd.pause(document.hidden); if (document.hidden) G.save(); }); addEventListener('pagehide', () => G.save()); for (const n of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(n, () => { snd.start(); snd.volume(g.SET.vol, g.SET.mus); }, { passive: true });
        G.look = (x, y, z, tx, ty, tz, fov = 62) => { cam.fix = { x, y, z, tx, ty, tz, fov, cut: 1 }; follow(.016, G.p, G); return G.render(); }; if (q.has('bot')) { gfx.size(V.w, V.h, 1); window.ready = true; return; } running = true; requestAnimationFrame(t => { last = t; loop(t); }); window.ready = true; se.begin(); return; } catch (e) { console.log('SWEDEN', e.stack || e); if (q.has('bot')) throw e; try { localStorage.removeItem('naadu-go'); sessionStorage.setItem('naadu-nose', '1'); } catch { } try { location.hash = 'kerala'; } catch { } const l = document.querySelector('#start .ld'); if (l) l.textContent = 'Sweden could not be loaded. Going back to Kerala.'; setTimeout(() => location.reload(), 1600); return; } } }
  const tick = async f => { phone.loading(f); await new Promise(r => setTimeout(r, 0)); }; await Promise.all([loadWorld(''), land2.load('')]); mis.clear(); await tick(.16); land2.ground2(); await tick(.2); let n = 0; await Promise.all([gfx.textures('', () => phone.loading(.2 + ++n * .06)), veh.loadModels(''), (window.People.small = gfx.Q.level === 0, act.loadPeople('')), beasts2.load('')]); await tick(.5); const st = world.build(); let f; while ((f = st()) < 1) await tick(.5 + f * .16); land2.merge(); places2.plan(); for (const f2 of land2.terrain()) await tick(.66 + f2 * .1); world.water(); gfx.addSky(); await tick(.78); phys.init(); bridges.build(world.mats.world); plants.buildPlants(); weeds.build(); await tick(.86); props.build(); land2.furnish(); G.p = new Player({ ...phone.LOOK0, outfit: 'casual', cols: { top: '#2f7f95', bot: '#39465a', shoe: '#2c2a2a' } }); G.p.at(-262, -262, 0); life.init(G); await tick(.94); g.init(); mis.people(); mis.things(); mis.locals(); home.init(); fam.init(); G.homeWay = fam.homeWay; if (save.own) fam.own(save.own); cl.then(() => fam.own(save.own)); places2.build(); mis.spotsInit(); { const v = (a, b, h, c, d, k) => { const p = fam.P(a, b), t = fam.P(c, d); FLY.splice(1, 0, [p[0], fam.Y + h, p[1], t[0], fam.Y + k, t[1]]); }; v(20, -13, 5.5, 7, 3, 2.6); FLY.push([3260, land2.height(3180, 620) + 24, 640, 3134, land2.height(3134, 560) + 4, 520]); } gfx.setTime(+(q.get('h') || 16.7), +(q.get('rain') || 0)); gfx.environment(); input.listen(cv, document.getElementById('stick')); pr = base(); size(); onSize(() => { pr = Math.min(pr, base()); size(); }); phone.loading(1); gfx.onLost(() => { gone = true; G.save(); snd.pause(true); ui.lost(true); }, ok => { if (!ok) return; gone = false; dirty = true; plants.pictures(); weeds.again(); snd.pause(document.hidden); ui.lost(false); });
  try { window.claude?.hot?.snapshot?.(() => { G.save(); return {}; }); } catch { } document.addEventListener('visibilitychange', () => { snd.pause(document.hidden); if (document.hidden) G.save(); }); addEventListener('pagehide', () => G.save()); for (const n of ['pointerdown', 'pointerup', 'click', 'keydown']) addEventListener(n, () => { snd.start(); snd.volume(g.SET.vol, g.SET.mus); }, { passive: true }); chat.setting();
  G.look = (x, y, z, tx, ty, tz, fov = 62) => { cam.fix = { x, y, z, tx, ty, tz, fov, cut: 1 }; follow(.016, G.p, G); G.render(); }; if (q.has('bot')) { gfx.size(V.w, V.h, 1); G.p.a.show(true); G.newState = o => { const s = g.START(); Object.assign(s, { name: 'Test', look: { ...phone.LOOK0 }, wear: 'tee', wearv: { tee: 1 } }, o || {}); put(s); phone.hideStart(); ui.hud(true); return s; }; window.ready = true; return; }
  running = true; requestAnimationFrame(t => { last = t; loop(t); }); window.ready = true; front();
})().catch(e => { console.log('BOOT', e.stack || e); const l = document.querySelector('#start .ld'); const m = String(e.message || e); if (l && !window.ready) l.textContent = /webgl/i.test(m) ? 'This browser cannot show 3D here. Try Safari, Chrome or Edge, with graphics acceleration switched on.' : 'The game could not start: ' + m.replace(/\.+$/, '') + '. Reload the page to try again.'; });
