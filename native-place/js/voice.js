// recorded sound: what people say in Malayalam (with the meaning on the screen), the sound of a street, a garden, a bus and the rain, and two pieces of music
import { clamp } from './data.js';
import { S, light, camera } from './gfx.js';
import * as snd from './sound.js';
import { VO, LOOP } from './voicelines.js';
const R = Math.random, buf = {}, wait = {}, seen = {}, live = [], beds = {}; let A = null, B = null, vox = null, low = null, base = 'snd/';
export const say = { on: 1, cap: 1, vol: 1 };              // from the settings page
const ready = () => { const b = snd.bus(); if (!b.A || b.A.state !== 'running') return false; if (A !== b.A) { A = b.A; B = b; vox = A.createGain(); vox.gain.value = say.vol; vox.connect(b.out); try { low = new (window.OfflineAudioContext || window.webkitOfflineAudioContext)(1, 1, 24000); } catch { low = null; } } return true; };
const load = (n, small) => wait[n] || (wait[n] = fetch(base + n + '.mp3').then(r => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then(b => { const d = (c, x) => new Promise((ok, no) => { const p = c.decodeAudioData(x, ok, no); if (p && p.catch) p.catch(no); }); return small && low ? d(low, b.slice(0)).catch(() => d(A, b)) : d(A, b); }).then(b => buf[n] = b).catch(() => { delete wait[n]; return null; }));
/* ---------- who has which voice ---------- */
const spec = o => o && (o.spec || o.p && o.p.spec || o.a && o.a.p && o.a.p.spec) || {}, h32 = t => { let h = 7; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }; let n0 = 0;
export function voiceOf(o) { if (!o) return null; if (o._vo) return o._vo; const s = spec(o), age = s.age || 34, f = s.fem > .5, k = o.id ? h32(o.id) : n0++; if (age < 17) return null; return o._vo = f ? age > 48 ? 'woman3' : age < 29 ? ['woman2', 'woman4'][k % 2] : ['woman1', 'woman4', 'woman2', 'woman1'][k % 4] : age > 55 ? ['man3', 'man2'][k % 2] : age < 28 ? 'man4' : ['man1', 'man2', 'man4', 'man3'][k % 4]; }
const place = at => { const p = at && (at.x != null ? at : at.a); return p ? snd.place(p, 38) : [1, 0]; };
// one line. key: 'hi', 're', 'horn', 'thx', 'stop-fk' … o: { v: voice, cap: 0 = no text, who: name in front, wait: seconds }
export function voice(key, at, o = {}) {
  if (!say.on || !ready()) return null; if (key.startsWith('hi-')) key = 'hi'; const w = o.v || (key.startsWith('stop-') || key.startsWith('cond-') ? 'conductor' : voiceOf(at)), l = w && VO[w] && VO[w][key]; if (!l) return null; const t = A.currentTime;
  for (const q of live) if (q.w === w && q.end > t || !o.force && q.end > t && q.at !== at && live.filter(x => x.end > t).length > 1) return null; if (!o.force && place(at)[0] < .04) return null;
  const k = w + key; let i = o.n ?? (R() * l.length | 0); if (o.n == null && l.length > 1 && i === seen[k]) i = (i + 1) % l.length; seen[k] = i; const [s0, len, ml, en] = l[i], pr = o.v ? 1 : at && (at._pr = at._pr || .95 + R() * .1) || 1, q = { w, at, end: t + len / pr + .15 + (o.wait || 0), len, ml, en }; live.push(q);
  load(w, true).then(b => { if (!b || !A || A.currentTime > q.end + 4) return; const t = A.currentTime + (o.wait || 0), n = A.createBufferSource(), g = A.createGain(), [v, p] = place(at); n.buffer = b; n.playbackRate.value = pr; g.gain.value = v * (o.k || 1); n.connect(g); if (A.createStereoPanner) { const c = A.createStereoPanner(); c.pan.value = p; g.connect(c); c.connect(vox); q.p = c; } else g.connect(vox); n.start(t, Math.max(0, s0 - .03), len + .06); q.g = g; q.k = o.k || 1; q.end = t + len / pr + .1; });
  if (say.cap && o.cap !== 0 && window.G.ui && window.G.ui.cap) setTimeout(() => window.G.ui.cap(ml, en, len / pr + 1.4, o.who), (o.wait || 0) * 1000); return q;
}
export const talking = () => { if (!A) return false; const t = A.currentTime; return live.some(q => q.end > t); };
export const warm = (...l) => { if (ready()) l.forEach(n => load(n, true)); };
/* ---------- loops: a street, a garden, the rain, a bus, the festival ---------- */
function bed(n, v, pr) { let b = beds[n]; if (!b) { if (v < .012) return; b = beds[n] = { g: A.createGain() }; b.g.gain.value = 0; b.g.connect(n === 'festival' || n === 'busin' ? B.sfx : B.amb); if (n === 'festival' && A.createStereoPanner) { b.g.disconnect(); b.p = A.createStereoPanner(); b.g.connect(b.p); b.p.connect(B.sfx); } load(n).then(u => { if (!u) { delete beds[n]; return; } const s = A.createBufferSource(); s.buffer = u; s.loop = true; s.loopStart = .15; s.loopEnd = .15 + LOOP[n]; s.connect(b.g); s.start(0, .15 + R() * LOOP[n] * .9); b.s = s; }); } b.g.gain.setTargetAtTime(v, A.currentTime, .45); if (pr && b.s) b.s.playbackRate.setTargetAtTime(pr, A.currentTime, .3); }
/* ---------- music: the theme comes at the start and now and then, never over talk ---------- */
let au = null, mg = null, next = 0, mw = 0; const DUR = 90;
function theme() { if (!au) { try { au = new Audio(base + 'walk.mp3'); au.preload = 'auto'; mg = A.createGain(); mg.gain.value = 0; A.createMediaElementSource(au).connect(mg); mg.connect(B.mus); } catch { au = null; return; } } try { au.currentTime = 0; const p = au.play(); if (p && p.catch) p.catch(() => { mw = 0; }); mw = 1; } catch { } }
export const music = (on = true) => { if (!ready()) { next = 0; return; } if (on) { next = A.currentTime + 420 + R() * 240; theme(); } else mw = 0; };
let fest = null; export const festival = at => { fest = at; };   // the drum group plays there
let tk = 0; export function tick(dt, G) {
  if (!ready()) return; const t = A.currentTime, P = G.p, c = camera.position, inn = c.x > 8000, night = S.uNight.value; vox.gain.setTargetAtTime(say.vol, t, .1);
  for (let i = live.length - 1; i >= 0; i--) { const q = live[i]; if (q.end < t) { live.splice(i, 1); continue; } if (q.g) { const [v, p] = place(q.at); q.g.gain.setTargetAtTime(v * q.k, t, .06); if (q.p) q.p.pan.setTargetAtTime(p, t, .08); } }
  if (mg) { const on = mw && !(snd.station() > 0) && !(au && au.ended), v = on ? (live.length || G.g.inTalk && G.g.inTalk() ? .16 : G.menu ? .8 : .46) : 0; mg.gain.setTargetAtTime(v, t, on ? .8 : 1.2); if (au && au.ended) mw = 0; } if (G.g.s && !G.menu && !G.mis && !P.veh && !P.pass && !inn && !(snd.station() > 0) && next && t > next) { next = t + 420 + R() * 240; theme(); }
  if ((tk -= dt) > 0) return; tk = .4; const rain = clamp(light.rain || 0), far = c.x > 1500, town = far ? G.land2.townness ? G.land2.townness(c.x, c.z) : .3 : 1, day = 1 - night, bus = P.pass && !P.pass.boat && !P.pass.cab && P.pass.v;
  bed('street', inn ? .03 : town * (.10 + .26 * day) * (1 - rain * .5) * (bus ? .25 : 1)); bed('garden', inn ? .02 : (1 - town * .85) * (.05 + .55 * day) * (1 - rain * .8) * (bus ? .1 : 1)); bed('rain', rain * (inn ? .16 : bus ? .34 : .62)); bed('busin', bus ? .20 + clamp(Math.abs(bus.v) / 12) * .5 : 0, bus ? .82 + clamp(Math.abs(bus.v) / 12) * .3 : 1);
  if (fest || beds.festival) { const [v, p] = fest ? snd.place(fest, 135) : [0, 0]; bed('festival', v * .95); if (beds.festival && beds.festival.p) beds.festival.p.pan.setTargetAtTime(p, t, .2); }
}
export const where = b => { base = b; };
