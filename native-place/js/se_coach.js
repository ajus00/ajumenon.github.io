// the driving teacher: says where to go, watches what you do, and tells you which rule it was. Lessons, the test, the book of signs
import { clamp, lerp, wrap } from './data.js';
import * as gfx from './gfx.js';
import * as phys from './phys.js';
import * as ui from './ui.js';
import * as snd from './sound.js';
import * as g from './game.js';
import { C, at, nearestEdge } from './se_data.js';
import * as land from './se_land.js';
import * as TR from './se_traffic.js';
import * as map from './se_map.js';
import * as sg from './se_sign.js';
const G = window.G, R = Math.random, esc = ui.esc;
export const K = { on: true, hints: true, voice: 0, mode: 'free', faults: [], t: 0, dist: 0, route: null, legs: [], onEnd: null, quiet: false };
try { Object.assign(K, JSON.parse(localStorage.getItem('naadu-coach') || '{}')); } catch { } K.mode = 'free'; K.faults = []; K.route = null; K.legs = [];
export const keep = () => { try { localStorage.setItem('naadu-coach', JSON.stringify({ hints: K.hints, voice: K.voice, on: K.on })); } catch { } };
/* ---------- what can go wrong, and the rule behind it ---------- */
// title, the rule, how grave: 1 small, 2 serious (fails a test), 3 dangerous
export const RULE = {
  speed: ['Too fast', 'The number on the sign is the highest speed allowed (hastighetsbegränsning), not a target. On snow, less is right.', 1],
  speed2: ['Far too fast', 'This is a serious offence. Where people walk, every km/h counts: the risk that somebody dies when hit is many times higher at 50 than at 30.', 2],
  red: ['Red light', 'Rött betyder stopp. You passed the stop line at red.', 3],
  yellow: ['Yellow light', 'Gult means stop too, unless you are so close that braking would be dangerous. You had room to stop.', 1],
  stop: ['Stop sign', 'Stopplikt: the wheels must stand still at the stop line, even when the road is empty. Then you give way.', 2],
  giveway: ['You did not give way', 'Väjningsplikt: traffic on the road you enter goes first. Slow down early, so that the others can see that you will wait.', 2],
  right: ['The right-hand rule', 'Högerregeln: where no sign and no light decide, the one who comes from your right goes first. That is most small streets where people live.', 2],
  rnd: ['Roundabout', 'Cirkulationsplats: those who are in the roundabout go first. You wait at the line until there is room.', 2],
  exit: ['Out of a driveway', 'Utfartsregeln: out of a car park, a driveway, a petrol station or a walking-speed street you give way to everybody.', 2],
  zebra: ['Pedestrian crossing', 'Övergångsställe: you must let people cross who are on the crossing or about to step onto it.', 2],
  oneway: ['Against a one-way street', 'Enkelriktat: all traffic goes the way of the arrow. The red sign with the yellow bar means no entry.', 3],
  side: ['Wrong side of the road', 'Högertrafik: in Sweden you drive on the right, and as far to the right as the road allows.', 2],
  kerb: ['On the pavement', 'Pavements and cycle paths belong to people on foot and on bicycles.', 2],
  blink: ['No indicator', 'Ge tecken: signal in good time before you turn or change lane, so that others can read what you will do.', 1],
  blinkrnd: ['Roundabout: no indicator', 'Signal to the right when you leave a roundabout. Then those who wait can drive in.', 1],
  gap: ['Too close', 'Keep three seconds to the car in front (tresekundersregeln), and more on snow and ice.', 1],
  forced: ['Somebody had to brake for you', 'You may drive in, turn or change lane only when nobody else has to brake or swerve.', 2],
  crash: ['Collision', 'Look far ahead, keep your distance, and choose a speed at which you can stop within what you can see.', 3],
  bump: ['You touched something', 'Slow down where it is narrow. A scratch is cheap here.', 1],
  ped: ['You hit a person', 'Nothing on the road is worse than this. People on foot have no protection at all.', 4]
};
const cool = {}; let img = {};
const pic = k => img[k] || (img[k] = sg.picture(k, 72).toDataURL());
export function fault(k, extra = '') {
  if (!K.on || K.demo && TR.AP) return; const now = K.t; if (cool[k] > now) return; if (K.debug) K.debug(k, S); cool[k] = now + (k === 'speed' || k === 'gap' ? 14 : k === 'blink' ? 6 : 5); const [title, rule, sev] = RULE[k], p = G.p; K.faults.push({ k, t: now, x: p.x, z: p.z, extra, sev }); stat.f[k] = (stat.f[k] || 0) + 1;
  if (K.mode !== 'test' && !K.quiet) { ui.toast(`<b class="bad">${esc(title)}${extra ? ' · ' + esc(extra) : ''}</b><small>${esc(rule)}</small>`, sev > 1 ? 9000 : 6500); snd.play(sev > 1 ? 'bad' : 'tick'); } else snd.play('tick');
}
/* ---------- words: English on the screen, Swedish below, one of them aloud ---------- */
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'], ORDSV = ['', 'första', 'andra', 'tredje', 'fjärde', 'femte', 'sjätte'];
function phrase(m, d) {
  const onto = m.name ? ` onto ${m.name}` : '', in_ = m.name ? ` in på ${m.name}` : '', D = d > 30 ? `In ${d} m` : 'Now', Dsv = d > 30 ? `Om ${d} meter` : 'Nu'; let en, sv, ar;
  if (m.k === 'L') { en = `turn left${onto}`; sv = `sväng vänster${in_}`; ar = 'L'; } else if (m.k === 'R') { en = `turn right${onto}`; sv = `sväng höger${in_}`; ar = 'R'; } else if (m.k === 'U') { en = 'turn round'; sv = 'vänd'; ar = 'U'; }
  else if (m.k === 'rnd') { en = `at the roundabout, take the ${ORD[Math.min(6, m.n)]} exit`; sv = `i rondellen, ta ${ORDSV[Math.min(6, m.n)]} avfarten`; ar = 'O'; } else if (m.k === 'exit') { en = `leave the roundabout${onto}`; sv = `kör ut ur rondellen${in_}`; ar = 'R'; } else { en = 'you are there. Stop at the side of the road'; sv = 'du är framme. Stanna vid kanten'; ar = 'E'; }
  return { en: `${D}, ${en}`, sv: `${Dsv}, ${sv}`, ar, d };
}
const ARROW = { L: 'M17 20V11a3 3 0 0 0-3-3H6m0 0 4-4M6 8l4 4', R: 'M7 20V11a3 3 0 0 1 3-3h8m0 0-4-4m4 4-4 4', U: 'M17 20V9a5 5 0 0 0-10 0v7m0 0-3.500-3.500M7 16l3.500-3.500', O: 'M12 21v-5m0 0a4 4 0 1 1 4-4h4m0 0-3-3m3 3-3 3', E: 'M12 21s6-5.400 6-10a6 6 0 0 0-12 0c0 4.600 6 10 6 10z', S: 'M12 20V5m-5 5 5-5 5 5' };
const arrow = k => `<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ARROW[k] || ARROW.S}"/></svg>`;
let spoke = ''; export function speak(en, sv) { if (!K.voice || !window.speechSynthesis) return; try { const t = K.voice === 2 ? sv : en; if (t === spoke) return; spoke = t; speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = K.voice === 2 ? 'sv-SE' : 'en-GB'; u.rate = 1.02; u.volume = clamp(g.SET.vol, 0, 1); speechSynthesis.speak(u); } catch { } }
/* ---------- the way: one leg after the other ---------- */
let prog = { i: 0, m: 0, off: 0, said: -1, saidNow: -1 };
// a way from where the car is, in the direction it faces, through the places given: nobody turns round on the spot
// where a way begins: on the street and in the direction the tracker (or the teacher's hands) has the car
function origin() { const p = G.p, v = p.veh, a = TR.AP; if (!v) return [p.x, p.z, p.yaw, {}]; if (a && a.v === v) { const e = a.cn ? a.cn.to.e : a.e, dir = a.cn ? a.cn.to.dir : a.dir, u = a.cn ? 1 : a.u; return [p.x, p.z, v.yaw, { from: { e, s: clamp(dir > 0 ? u : e.len - u, .1, e.len - .1) }, dir }]; } const pl = TR.T.pl, mv = Math.abs(v.v) > 2; if (pl && !pl.node && pl.al > .8 && !(pl.e.ow && pl.dir < 0)) return [p.x, p.z, v.yaw, { from: { e: pl.e, s: clamp(pl.dir > 0 ? pl.u : pl.e.len - pl.u, .1, pl.e.len - .1) }, dir: pl.dir, moving: mv }, 1]; return [p.x, p.z, v.yaw, { moving: mv }]; }
function wayVia(pts) { const [x, z, yaw, o, soft] = origin(); return map.routeVia(x, z, pts, yaw, o) || (soft && !o.moving ? map.routeVia(x, z, pts, yaw, { from: o.from }) : null); }
const wayTo = (x, z) => wayVia([[x, z]]);
export function goTo(x, z, name) { const r = wayTo(x, z); if (!r) return false; setRoute(r); K.dest = name || ''; return true; }
function setRoute(r) { K.route = r; map.M.route = r; prog = { i: 0, m: 0, off: 0, said: -1, saidNow: -1 }; }
export function clearRoute() { K.route = null; map.M.route = null; K.legs = []; ui.goal(''); }
function guide(dt) {
  const r = K.route, pl = TR.T.pl, p = G.p; if (!r) return; if (!pl) { if (Math.hypot(p.x - r.to[0], p.z - r.to[1]) < 30 && !K.legs.length) arrive(); return; }
  // where am I on it
  let found = -1; for (let i = prog.i; i < Math.min(r.steps.length, prog.i + 5); i++) if (r.steps[i].e === pl.e && r.steps[i].dir === pl.dir) { found = i; break; } if (found < 0) { if (!pl.node && pl.al > .8) prog.off += dt; if (prog.off > 2.2 && Math.abs(G.p.veh.v) > 1) { prog.off = 0; const left = (r.vias || []).filter(q => q.i > prog.i).map(q => q.e ? [q.x, q.z, q.e, q.dir, q.u] : [q.x, q.z]), nx = wayVia(left.length ? left : [r.to]); if (nx) { const onEnd = K.onEnd; setRoute(nx); K.onEnd = onEnd; if (K.mode !== 'test') ui.toast('<b>New way</b><small>Ny rutt. A wrong turn is no fault: drive on calmly.</small>', 3500); speak('New route', 'Ny rutt'); } } return; } prog.off = 0; prog.i = found;
  const st = r.steps[found], s = pl.dir > 0 ? pl.u : st.e.len - pl.u, done = st.d0 + Math.abs(s - st.a); while (prog.m < r.man.length - 1 && (r.man[prog.m].i < found || r.man[prog.m].d < done - 6)) prog.m++; const m = r.man[prog.m], d = Math.max(0, m.d - done), last = m.k === 'end';
  if (last && K.legs.length && d < 60 && !pl.node && pl.al > .85) { const nx = K.legs.shift(), q = wayTo(nx[0], nx[1]); if (q) { const onEnd = K.onEnd; setRoute(q); K.onEnd = onEnd; return; } }
  if (last && d < 22 && Math.abs(p.veh.v) < .4) return arrive();
  const dd = d > 950 ? Math.round(d / 100) * 100 : d > 95 ? Math.round(d / 50) * 50 : d > 30 ? Math.round(d / 10) * 10 : 0, ph = phrase(m, dd), far = d > 320 && !last; ui.goal(`<span class="nav">${arrow(far ? 'S' : ph.ar)}<b>${d > 30 ? (d >= 1000 ? (d / 1000).toFixed(1) + ' km' : dd + ' m') : 'Now'}</b><span>${esc(far ? 'Follow the road' : ph.en.replace(/^[^,]*, /, '').replace(/^./, c => c.toUpperCase()))}</span></span>`, far ? '' : `<i lang="sv">${esc(ph.sv.replace(/^[^,]*, /, '').replace(/^./, c => c.toUpperCase()))}</i>`);
  const v = Math.abs(p.veh.v), early = clamp(v * 11, 110, 330); if (!last && d < early && d > 45 && prog.said !== prog.m) { prog.said = prog.m; speak(ph.en, ph.sv); } if (d < (last ? 60 : 32) && prog.saidNow !== prog.m) { prog.saidNow = prog.m; const q = phrase(m, 0); speak(q.en.replace('Now, ', ''), q.sv.replace('Nu, ', '')); }
}
function arrive() { const f = K.onEnd; clearRoute(); K.onEnd = null; if (f) f(); else { ui.toast(`<b>You are there</b><small>${K.dest ? esc(K.dest) : 'Du är framme.'}</small>`); speak('You have arrived', 'Du är framme'); } }
/* ---------- the examiner ---------- */
const S = { ia: [0, 0, 0], sp1: 0, duty: -9, told: -9, forcedAt: -9, prev: null, over: 0, overMax: 0, stopped: -1, yel: null, lastLight: -1, entry: null, wrongT: 0, kerbT: 0, gapT: 0, indWas: 0, indT: 0, front: 0, hinted: -1, laneT: 9, exitT: 9, forced: 0, lim: 0, zone: 0 };
export const stat = { f: {}, km: 0, drives: 0, tests: {}, quiz: [0, 0] }; try { Object.assign(stat, JSON.parse(localStorage.getItem('naadu-drive') || '{}')); } catch { } export const keepStat = () => { try { localStorage.setItem('naadu-drive', JSON.stringify(stat)); } catch { } };
const HINT = { 0: [null, 'No sign, no light: the right-hand rule', 'Högerregeln. Give way to traffic from your right.'], 1: ['B4', 'You are on the priority road', 'Huvudled. Side roads give way to you. Look all the same.'], 2: ['B1', 'Give way', 'Väjningsplikt. Those on the road ahead go first.'], 3: ['B2', 'Stop sign', 'Stopplikt. Stand still at the line, then give way.'], 4: [null, 'Traffic lights', 'Trafiksignal. Yellow already means stop if you can.'], 5: [null, 'You come out of a driveway', 'Utfartsregeln. Give way to everybody, people on the pavement too.'], 7: ['D3', 'Roundabout', 'Cirkulationsplats. Give way to those inside. Signal right when you leave.'] };
function hint(ctl) { const h = HINT[ctl]; if (!h || K.mode === 'test' || !K.hints || K.quiet) return; ui.toast(`${h[0] ? `<img class="sgn" alt="" src="${pic(h[0])}">` : ''}<b>${esc(h[1])}</b><small>${esc(h[2])}</small>`, 5200); }
export function hit(speed, other) { if (!K.on || !G.p.veh) return; if (other && other.ai && Math.abs(S.sp1) < .6 && other.ai.sp > .8) { ui.toast('<b>Somebody ran into you</b><small>You stood still: not your fault.</small>', 3500); return; } if (other && (other.ai || other.parked)) fault(speed > 5 ? 'crash' : 'bump'); else fault(speed > 6 ? 'crash' : 'bump'); }
function watch(dt) {
  const p = G.p, v = p.veh, pl = TR.T.pl, sp = Math.abs(v.v), kmh = sp * 3.6; K.dist += sp * dt; stat.km += sp * dt / 1000; S.laneT += dt; S.exitT += dt; if (v.ind !== S.indWas) { S.indWas = v.ind; S.indT = 0; } else S.indT += dt; if (v.ind) S.lastInd = [v.ind, K.t]; for (let i = 1; i < 3; i++) S.ia[i] = v.ind === i ? Math.min(3, S.ia[i] + dt) : Math.max(0, S.ia[i] - dt * .45);
  // people: the car must never reach them
  for (const w of TR.peds) { if (!w.on) continue; const dx = w.a.x - v.x, dz = w.a.z - v.z; if (dx > 6 || dx < -6 || dz > 6 || dz < -6 || Math.abs((w.a.y || 0) - v.y) > 1.8) continue; const sy = Math.sin(v.yaw), cy = Math.cos(v.yaw), f = dx * sy + dz * cy, l = dx * cy - dz * sy; if (Math.abs(f) < v.K.hl + .12 && Math.abs(l) < v.K.hw + .06) { if (sp > 1.1 && f * (v.v < 0 ? -1 : 1) > v.K.hl * .3) { S.pedInfo = [w.st, +f.toFixed(1), +l.toFixed(1), land.matAt(w.a.x, w.a.z), +sp.toFixed(1), !!w.onRoad]; return struck(w); } const k = (l < 0 ? -1 : 1) * (v.K.hw + .3 - Math.abs(l)); w.a.x += cy * k; w.a.z -= sy * k; } }
  S.sp1 = v.v;
  if (!pl) { S.prev = null; return; } const e = pl.e, f = pl.dir > 0 ? 1 : 0, key = e.i * 2 + f, ctl = e.ctl[f], N = C.N[pl.dir > 0 ? e.b : e.a], pv = S.prev;
  // the limit
  const lim = e.v; S.lim = lim; const over = kmh - lim - (lim <= 7 ? 5 : 3); if (over > 0 && !pl.node) { S.over += dt; S.overMax = Math.max(S.overMax, kmh - lim); if (S.over > 1.6) { fault(S.overMax > 20 || lim <= 30 && S.overMax > 10 ? 'speed2' : 'speed', `${Math.round(kmh)} where ${lim <= 7 ? 'walking speed' : lim} is allowed`); S.over = 0; S.overMax = 0; } } else { S.over = Math.max(0, S.over - dt * 2); if (!S.over) S.overMax = 0; }
  if (!pl.node) {
    // on the way to the end of the street
    if (N.j && pl.ds < 75) { if (ctl === 3 && pl.ds < 8.5 && pl.ds > -1.6 && sp < .35) S.stopped = key; if (ctl === 4) { const li = land.light(e.sig[f]); if (li === 3 && S.lastLight === 2) S.yel = { ds: pl.ds, v: sp, key }; S.lastLight = li; } else S.lastLight = -1; if (pl.ds < 70 && pl.ds > 16 && sp > 2 && S.hinted !== key && pl.al > .8) { S.hinted = key; hint(ctl); } }
    // the line at a light: red there is red, whatever the light shows later
    if (ctl === 4 && N.j && pv && pv.key === key && pv.ds > 0 && pl.ds <= 0 && sp > 1 && v.v > 0) { S.lineKey = key; const li = land.light(e.sig[f]); if (li < 2) fault('red'); else if (li === 3 && S.yel && S.yel.key === key && S.yel.ds > S.yel.v * S.yel.v / 7 + S.yel.v + 2) fault('yellow'); }
    // stripes across the street
    const front = pl.u + v.K.hl; if (pv && pv.key === key && v.v > 0) for (const c of e.cr) { const uc = pl.dir > 0 ? c.s : e.len - c.s; if (S.front < uc - 1.8 && front >= uc - 1.8 && sp > 1.2) { if (c.k === 1 && c.sig >= 0 && C.sg[c.sig >> 1] && C.sg[c.sig >> 1][2] === 2 && land.light(c.sig) < 2) fault('red'); else { const w = TR.crossBusy(c); if (w > sp / 8 + 1) fault('zebra'); } } } S.front = front;
    // the wrong way, the wrong side, the pavement
    if (pl.wrong && sp > 2 && pl.al > .7) { S.wrongT += dt; if (e.ow && S.wrongT > .9) fault('oneway'); else if (!e.ow && e.cw >= 5.6 && e.rk >= 3 && S.wrongT > 4) { fault('side'); S.wrongT = 0; } } else S.wrongT = 0;
    // a lane to the side
    if (pv && pv.key === key && pv.k !== pl.k && pl.n >= 2 && sp > 4 && pl.ds > 14 && pl.u > 14) { const want = pl.k > pv.k ? 2 : 1, li = S.lastInd; if (!(li && li[0] === want && K.t - li[1] < 1.5)) fault('blink'); S.laneT = 0; S.cancel = K.t + 1.4; }
    // too near the one in front
    let gap = 1e9, ls = 0; for (const b of e.q[pl.dir > 0 ? 0 : 1]) if (b !== TR.me && b.v !== v && b.u > pl.u && Math.abs(b.off - pl.side) < 1.6 && !b.cn) { const d = b.u - pl.u - v.K.hl - b.hl; if (d < gap) { gap = d; ls = b.sp; } } if (sp > 8 && gap / sp < .9 && ls > 3) { S.gapT += dt; if (S.gapT > 2.5) { fault('gap'); S.gapT = 0; } } else S.gapT = Math.max(0, S.gapT - dt);
    if (S.entry && pl.al > .6) leaveNode(e, v);
  } else if (!S.entry && pv && !pv.node && pv.ds < 14) enterNode(pv.e, pv.dir > 0 ? 1 : 0, pv.key, pv.u, pl.node, sp, v);
  if (pl.node) { S.nodeWas = pl.node; S.nodeT = K.t; } if (pl.node && S.entry && S.entry.node !== pl.node) { const en = S.entry, ring = en.ring, E = en.E, ri = en.ri; if (!ring && !E.rnd && !e.rnd) { leaveNode(e, v, true); S.entry = { E, f: en.f, ind: S.ia.slice(), yaw: v.yaw, ring: false, ri: 0, real: false, node: pl.node, chain: true }; } else en.node = pl.node; void ri; } if (pl.node && S.entry) { const en = S.entry; if (e.rnd) en.ring = true; if ((en.ring || en.E.rnd) && v.ind === 2) en.ri = K.t; if (!en.real && pl.node.e.filter(([e3]) => e3.rk >= 2 && !e3.tunnel).length >= 3) en.real = true; }
  // the pavement
  const m = land.matAt(v.x, v.z); if ((m === 1 || m === 2 || m === 4) && sp > 1.2 && !pl.node && !e.bridge && Math.abs(pl.side) > e.cw / 2 + .25) { S.kerbT += dt; if (S.kerbT > .9) { fault('kerb'); S.kerbT = 0; } } else S.kerbT = 0;
  // somebody braked hard because of you
  const fo = TR.T.forced; if (fo && fo.t > S.forced) { S.forced = fo.t; const fa = fo.a, shares = fa.cn ? fa.cn.node === S.nodeWas && K.t - S.nodeT < 6 && !(fa.cn.turn === 'U') : fa.e === e, atDuty = fa.cn ? fa.cn.node === S.dutyNode : true; const r = S.h && shares ? TR.rel(S.h, fo.a) : ''; S.forcedRel = r; if (shares && sp > 1.5 && K.t - S.told > 5 && (S.laneT < 3 && r === 'same' || atDuty && K.t - S.duty < 5 && (S.dutyEc === 0 ? r === 'right' : r !== 'same'))) fault('forced'); else S.forcedAt = K.t; }
  if (S.cancel && K.t > S.cancel) { S.cancel = 0; if (v.ind && v.ind < 3) v.ind = 0; }
  S.prev = { e, dir: pl.dir, u: pl.u, ds: pl.ds, node: pl.node, k: pl.k, key };
}
// out of the crossing again: was the blinker on? What counts is how far the car has turned, whatever the map calls the streets
function leaveNode(e, v, soft) {
  const en = S.entry; S.entry = null; if (!en) return; const li = en.ind, dy = wrap(v.yaw - en.yaw); S.leftT = K.t;
  if ((en.E.rnd || en.ring) && !e.rnd) { if (!(en.ri && K.t - en.ri < 1.5)) fault('blinkrnd'); } else S.dbg = [+dy.toFixed(2), +en.yaw.toFixed(2), +v.yaw.toFixed(2), en.E.name + '#' + en.E.i, e.name + '#' + e.i, li.map(x => +x.toFixed(1))]; if (!e.rnd && !en.ring && en.real && Math.abs(dy) > .95 && (e === en.E || map.turnAt(en.E, en.f, e, TR.T.pl && TR.T.pl.dir > 0 ? 0 : 1) !== 'S')) { if (!(li && li[dy > 0 ? 1 : 2] > .5 || en.chain && S.ia[dy > 0 ? 1 : 2] > .25)) fault('blink'); if (dy > 0 && K.t - S.forcedAt < 4 && S.forcedRel === 'opp' && K.t - S.told > 5) fault('forced'); }
  if (!soft) { S.exitT = 0; S.cancel = K.t + .8; }
}
// into the crossing: what did the signs and lights say?
function enterNode(E, ef, ekey, u, node, sp, v) {
  const ec = E.ctl[ef]; if (sp > 1 && v.v > 0) {
    if (ec === 4 && S.lineKey !== ekey) { const li = land.light(E.sig[ef]); if (li < 2) fault('red'); else if (li === 3 && S.yel && S.yel.key === ekey && S.yel.ds > S.yel.v * S.yel.v / 7 + S.yel.v + 2) fault('yellow'); } S.lineKey = -1;
    if (ec === 3 && S.stopped !== ekey) fault('stop'); S.h = E.hd[ef]; S.ec = ec; if (ec === 2 || ec === 3 || ec === 5 || ec === 7 || ec === 0) { S.duty = K.t; S.dutyNode = node; S.dutyEc = ec; }
    if (ec !== 4 && ec !== 8 && ec !== 6) { const me = TR.me, was = [me.e, me.dir, me.u, me.nx]; me.e = E; me.dir = ef ? 1 : -1; me.u = u; me.nx = null; me.halted = 1; const ok = TR.mayEnter(me, true), wk = TR.why.k, b = TR.why.b; [me.e, me.dir, me.u, me.nx] = was; if (!ok && b && !b.player && b.v !== v) { let near = false; if (wk === 'in') near = Math.hypot(b.v.x - v.x, b.v.z - v.z) < 10 && b.sp > 1.5 && (ec === 2 || ec === 3 || ec === 5 || ec === 7); else near = TR.why.t < 2.3 && b.sp > 2; if (near) { S.told = K.t; fault(wk === 'in' ? (ec === 7 ? 'rnd' : ec === 5 ? 'exit' : 'giveway') : wk === 'right' ? 'right' : wk === 'rnd' ? 'rnd' : wk === 'exit' ? 'exit' : 'giveway'); } } }
  }
  S.nodeWas = node; S.nodeT = K.t; const li = S.ia.slice(); S.entry = { E, f: ef, ind: li, yaw: v.yaw, ring: false, ri: 0, node, chain: K.t - (S.leftT || -9) < 2.5, real: node.e.filter(([e3]) => e3.rk >= 2 && !e3.tunnel).length >= 3 }; S.stopped = -1; S.yel = null;
}
async function struck(w) {
  if (K.ending) return; K.ending = true; const v = G.p.veh; v.v = 0; v.sl = 0; v.w = 0; w.on = false; w.a.show(false); fault('ped'); G.input.I.on = false; await ui.fade(true, '', 900); v.v = 0; await g.nap(.6); ui.fade(false);
  if (!G.bot && !/[?&]bot/.test(location.search)) await ui.ask('You hit a person', 'Nothing on the road is worse than this. In real life nobody can undo it. Here you get another chance: slower where people walk, and the foot on the brake before every crossing.', [{ t: 'I understand' }]); G.input.I.on = true; K.ending = false; if (K.mode === 'lesson' || K.mode === 'test') finish(true);
}
export function step(dt) { K.t += dt; const v = G.p.veh; if (K.demo && !TR.AP && K.mode === 'lesson') { K.demo = false; K.faults = []; K.dist = 0; K.t0 = K.t; } if (!v || v.K.two) { S.prev = null; S.entry = null; if (K.route) guide(dt); return; } if (K.on && !K.ending) watch(dt); if (K.route) guide(dt); if (K.tick) K.tick(dt); }
export const limit = () => S.lim;
/* ---------- lessons ---------- */
// what a lesson looks for on the way: r right-hand rule, g give way, z zebra, l lights, o roundabout, f fast road, s stop sign
export const LESSONS = [
  { id: 'l1', t: 'Quiet streets', sv: 'Högerregeln', en: 'the right-hand rule', w: 'rrzr', km: 1.6, intro: 'Streets where people live have no signs at the corners. There the right-hand rule decides: whoever comes from your right goes first. Keep right, keep it slow, and look into every side street.' },
  { id: 'l2', t: 'Signs at the corner', sv: 'Väjningsplikt och huvudled', en: 'give way, and the priority road', w: 'gzgr', km: 2.2, intro: 'The triangle on its point means give way. The yellow diamond means you are on the priority road. At a crossing with stripes, people on foot go first.' },
  { id: 'l3', t: 'Lights and lanes', sv: 'Trafiksignaler och körfält', en: 'traffic lights and lanes', w: 'lzll', km: 2.6, intro: 'In the middle of town lights decide. Choose your lane early, signal before you move, and stop at yellow if you can do it calmly.' },
  { id: 'l4', t: 'Roundabouts', sv: 'Cirkulationsplats', en: 'roundabouts', w: 'ogol', km: 3, intro: 'Give way to those who are inside. Drive anticlockwise. Signal to the right when you pass the exit before yours.' },
  { id: 'l5', t: 'Faster roads', sv: 'Landsväg och motorväg', en: 'country road and motorway', w: 'folg', km: 4.5, intro: 'On faster roads everything happens further ahead. Look far, keep three seconds to the car in front, and match the speed of the others when you join.' }
];
let feat = null;
// what a lesson can be about: [street, end, x, z, dx, dz] is a place 30 m before a crossing, and the direction you drive there
function features() { if (feat) return feat; feat = { r: [], g: [], z: [], l: [], o: [], f: [], s: [] }; const MP = map.mainPart(G.p.x, G.p.z), put = (l, e, s) => { if (!MP[e.i * 2 + (s ? 0 : 1)]) return; const u = s ? e.len - Math.min(30, e.len * .5) : Math.min(30, e.len * .5), q = at(e, u, 0), k = s ? 1 : -1; l.push([e, s, q[0], q[1], q[2] * k, q[3] * k, u]); }; for (const e of C.E) { if (e.tunnel || e.priv || e.drive || e.bus || e.len < 45 || e.rk < 3) continue; for (const s of [0, 1]) { if (e.ow && s === 0) continue; const c = e.ctl[s], N = C.N[s ? e.b : e.a]; if (!N.j) continue; if (c === 0 && e.rk === 3 && e.v <= 40) put(feat.r, e, s); else if (c === 2) put(feat.g, e, s); else if (c === 3) put(feat.s, e, s); else if (c === 4 && e.sig[s] >= 0) put(feat.l, e, s); else if (c === 7) put(feat.o, e, s); } if (e.cr.some(c => c.k === 0) && e.rk >= 3 && e.rk <= 6) put(feat.z, e, 1); if (e.v >= 70 && e.rk >= 6 && e.len > 150) put(feat.f, e, 1); } return feat; }
// a way that passes what the lesson is about, beginning near you. For each next place the eight likeliest are tried along the streets
// (a crossing 200 m away can be a kilometre's drive, when its street must be entered from the far side), and the one is taken
// whose drive is nearest to the wanted length. After each crossing the way goes on into one of its streets: that is the turn to practise
function plan(w, km) {
  const F = features(), MP = map.mainPart(G.p.x, G.p.z), [x0, z0, yaw, o] = origin(), ch = map.chain(x0, z0, yaw, o), pts = []; if (!ch) return pts; const leg = Math.max(220, km * 1000 / w.length - 75), want = leg / 1.7; let x = x0, z = z0, hx = yaw != null ? Math.sin(yaw) : 0, hz = yaw != null ? Math.cos(yaw) : 0;
  for (const c0 of w) { const top = []; for (const c of F[c0] || []) { const ex = c[2] - x, ez = c[3] - z, d = Math.hypot(ex, ez); if (d < 90) continue; const sc = Math.abs(d - want) + (ex * hx + ez * hz < -.15 * d ? 200 : 0) + (ex * c[4] + ez * c[5] < .15 * d ? 200 : 0); if (top.length < 8 || sc < top[top.length - 1][0]) { if (pts.some(q => Math.hypot(q[0] - c[2], q[1] - c[3]) < 90)) continue; let k = top.length; top.push(null); while (k > 0 && top[k - 1][0] > sc) { top[k] = top[k - 1]; k--; } top[k] = [sc, c]; if (top.length > 8) top.pop(); } }
    let best = null, bs = 1e9; for (const max of [300, 0]) { for (const [, c] of max ? top : top.slice(0, 3)) { const v = [c[2], c[3], c[0], c[1] ? 1 : -1, c[6]], l = ch.len(v, max); if (l < 0) continue; const sc = Math.abs(l - leg) + R() * 70; if (sc < bs) { bs = sc; best = [c, v]; } } if (best) break; } if (!best) { if (window.PLANDBG) window.PLANDBG.push(c0 + ': none of ' + top.length + ' can be reached'); continue; }
    const [c, v] = best, e = c[0], s = c[1], nd = C.N[s ? e.b : e.a]; ch.add(v); pts.push(v); x = c[2]; z = c[3]; hx = c[4]; hz = c[5];
    const outs = nd.e.filter(([e2, s2]) => e2 !== e && !(e2.ow && s2 === 1) && e2.rk >= 2 && !e2.tunnel && !e2.priv && !e2.bus && e2.len > 40 && MP[e2.i * 2 + (s2 === 0 ? 0 : 1)] && map.turnAt(e, s, e2, s2) !== 'U'); for (let n = outs.length; n > 0; n--) { const i = R() * n | 0, out = outs[i]; outs[i] = outs[n - 1]; const u2 = out[1] === 0 ? Math.min(45, out[0].len * .6) : out[0].len - Math.min(45, out[0].len * .6), q2 = at(out[0], u2, 0), k = out[1] === 0 ? 1 : -1, v2 = [q2[0], q2[1], out[0], k, u2], l2 = ch.len(v2, 60); if (l2 < 0 || l2 > 160) continue; ch.add(v2); pts.push(v2); x = q2[0]; z = q2[1]; hx = q2[2] * k; hz = q2[3] * k; break; } }
  return pts;
}
export async function lesson(L, o = {}) {
  const p = G.p; if (!p.veh) { ui.toast('<b>Get into the car first</b><small>The teacher sits beside you.</small>'); return false; } const test = L === 'test', T_ = test ? { t: 'The driving test', sv: 'Uppkörning', w: 'rglzogl', km: 3.6, intro: 'Through town, where the examiner says, and the examiner says nothing else. A wrong turn is no fault. One serious fault and it is over: take your time.' } : L;
  // the way first, so that you hear how long it is. Streets bend and one-way streets send you round, so a way is longer than its places are apart: plan again, closer together, until it is about as long as wanted
  let r = null, f = 1, err = 9; for (let k = 0; k < 3; k++) { const pts = plan(T_.w, T_.km * f); if (!pts.length) break; const q = wayVia(pts); if (!q) { f *= .85; continue; } const ratio = q.len / (T_.km * 1000), e = Math.abs(Math.log(ratio)) + Math.max(0, T_.w.length * 2 - (q.vias || []).length) * .12; if (e < err) { err = e; r = q; } if (e < .2) break; f = clamp(f / ratio, .3, 1.5); }
  if (!r) { ui.toast('No way found from here. Drive to another street and try again.'); return false; }
  const mins = Math.max(2, Math.round(r.len / 5.6 / 60)), opts = test ? [{ t: 'Start' }, { t: 'Not now' }] : [{ t: 'Start' }, { t: 'The teacher drives first' }, { t: 'Not now' }], i = o.skipAsk ? 0 : await ui.ask(`${T_.t} · ${T_.sv}`, `${esc(T_.intro)}<br><br>This way is ${(r.len / 1000).toFixed(1)} km, about ${mins} minutes.`, opts); if (!(i >= 0) || i === opts.length - 1) return false; if (!p.veh) return false; const demo = !test && i === 1;
  K.mode = test ? 'test' : 'lesson'; K.faults = []; K.dist = 0; K.t0 = K.t; for (const k in cool) cool[k] = 0; setRoute(r); K.legs = []; K.cur = T_; K.onEnd = () => finish(false); K.done = o.done || null; K.demo = demo; if (demo) { TR.autopilot(p.veh, r); ui.toast('<b>Watch and listen</b><small>The teacher drives and says what comes. Touch the wheel or a pedal to take over.</small>', 8000); } speak(test ? 'The test begins. Drive off when you are ready.' : 'Drive off when you are ready.', test ? 'Provet börjar. Kör när du är redo.' : 'Kör när du är redo.'); return true;
}
function finish(aborted) {
  if (K.demo && !aborted) { const L = K.cur; K.demo = false; clearRoute(); K.mode = 'free'; TR.autopilot(null); ui.ask('That was the way', `${esc(L.t)}: now you. The same kind of streets, at your own speed.`, [{ t: 'I drive it now' }, { t: 'Later' }]).then(i => { if (i === 0) lesson(L, { skipAsk: true, done: K.done }); else K.done = null; }); return; } K.demo = false;
  const L = K.cur, test = K.mode === 'test', fs = K.faults, by = {}; for (const f of fs) (by[f.k] ||= []).push(f); const grave = fs.filter(f => f.sev >= 2).length, small = fs.filter(f => f.sev === 1).length, pass = !aborted && grave === 0 && small <= (test ? 5 : 99), min = Math.max(1, Math.round((K.t - K.t0) / 60)); clearRoute(); K.mode = 'free'; stat.drives++; if (test) { const c = stat.tests[C.id] ||= [0, 0]; c[0]++; if (pass) c[1]++; } keepStat();
  const rows = Object.keys(by).sort((a, b) => RULE[b][2] - RULE[a][2]).map(k => `<div class="li na flt s${RULE[k][2]}"><b>${by[k].length > 1 ? by[k].length + ' × ' : ''}${esc(RULE[k][0])}</b><small>${esc(RULE[k][1])}</small></div>`).join('');
  const head = test ? (pass ? 'Godkänd · Passed' : 'Underkänd · Not yet') : aborted ? 'The lesson ends here' : grave ? 'Done, with things to work on' : small ? 'Well driven' : 'A clean drive';
  const d = ui.layer('scr', `<div class="dlg rep" role="dialog" aria-label="How it went"><h2>${head}</h2><p>${esc(L.t)} · ${(K.dist / 1000).toFixed(1)} km in ${min} min${fs.length ? ` · ${fs.length} ${fs.length > 1 ? 'remarks' : 'remark'}` : ''}</p>${rows || '<div class="li na"><b>Nothing to remark</b><small>Right speed, right place, and everybody could read what you were going to do.</small></div>'}<button class="btn" data-x>Done</button></div>`); d.onclick = e => { if (e.target.closest('[data-x]')) ui.close(); }; snd.play(pass ? 'star' : 'tick'); speak(pass ? 'Well done.' : 'We will practise that again.', pass ? 'Bra kört.' : 'Det övar vi på igen.'); const f = K.done; K.done = null; if (f) f(pass, fs);
}
export const stopLesson = () => { if (K.mode === 'lesson' || K.mode === 'test') finish(true); else clearRoute(); };
/* ---------- ice: how far the car goes before it stands ---------- */
export async function ice() {
  const p = G.p, v = p.veh; if (!v) { ui.toast('<b>Get into the car first</b>'); return; } const pl = TR.T.pl; let best = null; const cand = []; for (const e of C.E) if (!e.tunnel && !e.bridge && e.rk >= 3 && e.rk <= 5 && e.len > 240 && !e.cr.length && e.v >= 40) { const a = at(e, 10, 0, [0, 0, 0, 0]), b = at(e, e.len - 10, 0, [0, 0, 0, 0]); if (a[2] * b[2] + a[3] * b[3] > .985) cand.push([Math.hypot(a[0] - p.x, a[1] - p.z), e]); } cand.sort((a, b) => a[0] - b[0]); best = cand[0] && cand[0][1]; void pl;
  if (!best) { ui.toast('No long straight street is near. Try in another part of town.'); return; } const i = await ui.ask('Ice · Halkbana', 'Three runs on the same straight street: dry, packed snow, and bare ice. Each time you speed up to 50 km/h and brake as hard as you can at the cones. Watch how far the car goes.', [{ t: 'Start' }, { t: 'Not now' }]); if (i !== 0) return;
  const e = best, dir = e.ow ? 1 : 1, off = TR.laneOff(e, dir, 0), A = TR.place(e, dir, off, 12, [0, 0, 0, 0]), yaw = Math.atan2(A[2], A[3]), was = [TR.T.busy, phys.env.mu, K.on], mark = TR.place(e, dir, off, 150, [0, 0, 0, 0]); TR.T.busy = 0; TR.reset(); K.quiet = true; K.on = false; const res = [];
  const cones = []; for (const sd of [-1, 1]) for (const du of [0, 6]) { const q = TR.place(e, dir, off + sd * 2.1, 150 + du, [0, 0, 0, 0]), m = new window.THREE.Mesh(new window.THREE.ConeGeometry(.16, .55, 10), new window.THREE.MeshLambertMaterial({ color: '#f26a1b' })); m.position.set(q[0], land.height(q[0], q[1]) + .28, q[1]); gfx.scene.add(m); cones.push(m); }
  try { for (const [name, sv, mu] of [['Dry road', 'Torr väg', 1], ['Packed snow', 'Packad snö', .42], ['Bare ice', 'Blankis', .14]]) {
      await ui.fade(true, '', 300); v.x = A[0]; v.z = A[1]; v.yaw = yaw; v.v = 0; v.sl = 0; v.w = 0; v.settle(); p.x = v.x; p.z = v.z; G.cam.yaw = yaw; phys.env.mu = () => mu; await g.nap(.3); ui.fade(false); ui.goal(`<b>${name} · ${sv}</b> Speed up to 50 km/h, brake hard at the cones`, ''); speak(`${name}. Speed up to fifty and brake hard at the cones.`, `${sv}. Öka till femtio och bromsa hårt vid konerna.`);
      let at0 = null, v0 = 0; await g.until(() => { const u = (v.x - A[0]) * A[2] + (v.z - A[1]) * A[3]; if (at0 == null && u > 138 - 0) { if (G.input.I.brake || G.input.I.y < -.3 || G.input.I.rev > .3) { at0 = u; v0 = Math.abs(v.v); } else if (u > 175) { at0 = u; v0 = Math.abs(v.v); } } return at0 != null && Math.abs(v.v) < .25 || u > e.len - 14 || !p.veh; }); if (!p.veh) break; const u = (v.x - A[0]) * A[2] + (v.z - A[1]) * A[3], d = at0 != null ? u - at0 : 0; res.push([name, sv, Math.round(v0 * 3.6), d]); ui.big(`${d.toFixed(0)} m`, `${name}, from ${Math.round(v0 * 3.6)} km/h`, [], 2600); await g.nap(2.8); }
  } finally { [TR.T.busy, phys.env.mu, K.on] = was; K.quiet = false; for (const m of cones) { m.removeFromParent(); m.geometry.dispose(); } ui.goal(''); void mark; }
  if (res.length) { const d = ui.layer('scr', `<div class="dlg rep" role="dialog" aria-label="Braking distances"><h2>How far the car went</h2><p>The same car, the same driver, the same brake.</p>${res.map(r => `<div class="li na"><b>${r[3].toFixed(0)} m · ${esc(r[0])}</b><small>${esc(r[1])}, from ${r[2]} km/h</small></div>`).join('')}<p>Twice the speed is about four times the distance. On ice the only brake that works is to be slow before you need it.</p><button class="btn" data-x>Done</button></div>`); d.onclick = ev => { if (ev.target.closest('[data-x]')) ui.close(); }; }
}
/* ---------- the book of signs, and questions about them ---------- */
const BOOK = ['B1', 'B2', 'B3', 'B4', 'B5', 'C1', 'C2', 'C3', 'C31-40', 'C25L', 'C27', 'C35', 'C39', 'D1R', 'D2', 'D3', 'E1', 'E9', 'E16R', 'E17', 'E19', 'E22', 'A9', 'A13', 'A15', 'A22', 'A30', 'A37'], info = k => sg.INFO[k.replace(/-\d+$/, '').replace(/^E16R$/, 'E16').replace(/^(C25)L$/, '$1L')] || sg.INFO[k];
export function book() { const d = ui.layer('scr', `<div class="ph" role="dialog" aria-label="Signs"><header><h2>Signs · Vägmärken</h2><button class="ib" data-x aria-label="Close">${ui.ic('x')}</button></header><div class="pg">${BOOK.map(k => { const q = info(k); return q ? `<div class="li sig"><img alt="" src="${pic(k)}"><b>${esc(q[1])}</b><small><i lang="sv">${esc(q[0])}</i> · ${esc(q[2])}</small></div>` : ''; }).join('')}</div></div>`); d.onclick = e => { if (e.target.closest('[data-x]') || e.target === d) ui.close(); }; }
export async function quiz(n = 8) {
  const pool = BOOK.filter(k => info(k)), qs = []; while (qs.length < n) { const k = pool[R() * pool.length | 0]; if (!qs.includes(k)) qs.push(k); } let ok = 0;
  for (let i = 0; i < qs.length; i++) { const k = qs[i], q = info(k), opts = [q[1]]; while (opts.length < 4) { const o = info(pool[R() * pool.length | 0])[1]; if (!opts.includes(o)) opts.push(o); } opts.sort(() => R() - .5); const a = await new Promise(res => { const d = ui.layer('scr', `<div class="dlg quiz" role="dialog" aria-label="Question ${i + 1}"><p>${i + 1} of ${qs.length}</p><img alt="A road sign" src="${pic(k)}"><h2>What does this sign say?</h2><div class="opts">${opts.map((o, j) => `<button class="btn s" data-i="${j}">${esc(o)}</button>`).join('')}</div></div>`, () => { if (!d.ok) res(-1); }); d.onclick = e => { const b = e.target.closest('[data-i]'); if (!b) return; d.ok = 1; ui.close(); res(+b.dataset.i); }; }); if (a < 0) return; const right = opts[a] === q[1]; if (right) ok++; snd.play(right ? 'star' : 'bad');
    const go = await ui.ask(right ? 'Right' : `It is: ${q[1]}`, `<i lang="sv">${esc(q[0])}</i>. ${esc(q[2])}`, [{ t: i < qs.length - 1 ? 'Next' : 'Done' }]); if (go < 0) return; }
  stat.quiz = [stat.quiz[0] + ok, stat.quiz[1] + qs.length]; keepStat(); ui.toast(`<b>${ok} of ${qs.length} right</b><small>${ok === qs.length ? 'You read the road like a local.' : 'Open the book of signs and look at the ones you missed.'}</small>`, 7000);
}
export const RULES = [['Keep right', 'Högertrafik. Drive on the right, overtake on the left.'], ['The right-hand rule', 'Högerregeln. No sign, no light: the one from the right goes first.'], ['Priority road', 'Huvudled, the yellow diamond. Side roads give way. No parking on it.'], ['Give way and stop', 'Väjningsplikt, the triangle on its point. Stopplikt, the red octagon: a full stop, always.'], ['Out of a driveway', 'Utfartsregeln. From car parks, driveways, petrol stations and walking-speed streets you give way to everybody.'], ['People on foot', 'At a crossing without lights you let them cross. Never overtake just before one.'], ['Speed without a sign', 'Bashastighet: 50 km/h in built-up areas, 70 outside. Signs change it, and many towns use 30 and 40.'], ['Lights on', 'Dipped headlights at all times, also in daylight.'], ['Winter', 'From 1 December to 31 March winter tyres are required when the roads are wintry.'], ['Roundabouts', 'Give way to those inside. Signal right when you leave.'], ['Trams', 'They cannot swerve and brake slowly. Let them pass, and never stop on the tracks.'], ['Bus stops', 'Where the limit is 50 or lower, let a bus pull out when it signals.']];
void lerp; void wrap; void nearestEdge;
