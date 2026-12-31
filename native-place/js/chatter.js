// who calls out what in the street: the fish man, the flower woman, men at the nets, friends on their way, somebody you nearly ran over
import { wrap } from './data.js';
import * as life from './life.js';
import * as props from './props.js';
import * as g from './game.js';
import { voice, voiceOf, talking, say as vs } from './voice.js';
const G = window.G, R = Math.random, dist = (a, x, z) => Math.hypot(a.x - x, a.z - z);
export const setting = () => { const v = g.SET.vo ?? 2; vs.on = v > 0 ? 1 : 0; vs.cap = v > 1 ? 1 : 0; };
/* ---------- the first word of a talk ---------- */
const OWN = { babu: ['babu', 'man2'], ma: ['ma', 'woman3'], pa: ['pa', 'man3'], master: ['master', 'man1'], shaji: ['auto', 'man4'] };
export function hail(n, o = {}) { // returns the line that is spoken, so that the words on the screen fit
  if (!n || G.pub_mute) return null; const now = performance.now(); if (n._hiT && now - n._hiT < 45000) return null; const id = n.id, h = g.s ? g.s.hour : 9; let q = null; const k = OWN[id];
  if (id === 'ma' || id === 'pa') { n._vo = k[1]; q = h < 9 && R() < .7 || id === 'pa' && R() < .5 ? voice(id, n, { ...o, cap: 0, n: id === 'ma' ? 0 : h < 9 ? 2 : 1 }) : voice(id === 'ma' ? 'ma' : 'hi', n, { ...o, cap: 0, n: id === 'ma' ? 1 : undefined }); } else if (k) { n._vo = k[1]; q = voice(R() < .75 ? k[0] : 'hi', n, { ...o, cap: 0 }); } else q = voice('hi', n, { ...o, cap: 0 });
  if (q) n._hiT = now; return q;
}
export const line = q => q && vs.cap ? q.ml + ' · ' + q.en : null;
/* ---------- sellers and workers ---------- */
const CALL = { biju: ['fish', 'man2', 'market0'], thanka: ['flower', 'woman4', ''], ammini: ['veg', 'woman4', ''], ramla: ['hi', 'woman1', ''] }; let t0 = 6, hornT = 0, runT = 0;
export function step(dt) {
  const p = G.p, s = g.s; if (!s || !vs.on) return; hornT -= dt; runT -= dt;
  if (p.x < 8000 && !G.mis_.cur || p.x < 8000 && G.mis) {
    // the horn: people do not like it
    if (p.veh && G.honk === .4 && hornT < 0) { hornT = 7; let b = null; for (const w of life.people) if (w.on && w.d < 16 && (!b || w.d < b.d)) b = w; if (b && R() < .8) { b.pause = Math.max(b.pause || 0, 1.6); b.face = p; setTimeout(() => voice('horn', b.a), 450); } }
    // running into somebody on foot
    if (!p.veh && !p.pass && p.speed > 3.2 && runT < 0) for (const w of life.people) if (w.on && w.d < 3 && dist(w.a, p.x, p.z) < .72) { runT = 5; w.pause = 1.8; w.face = p; w.a.play('head-shake', { once: 1 }); voice('re', w.a, { force: 1 }); break; }
  }
  if ((t0 -= dt) > 0) return; t0 = 2.2 + R() * 2.4; if (p.x > 8000 || talking() || g.inTalk()) return; const h = s.hour, c = [];
  for (const f of G.folk.folk) { const n = f.n, k = CALL[f.id]; if (!k || !n.a || n.held || n.d > 26 || h < 7 || h > 19.5) continue; if (f.id === 'biju' && !(h > 10.5 && h < 16)) continue; c.push([n, k[0], k[1], 3]); }
  for (const n of G.street_.scene()) { if (!n.a || n.d > 15) continue; const id = n.scene.c.id; if (id === 'lotto') c.push([n, 'lottery', 'man3', 2.4]); else if (id === 'tea') c.push([n, 'hi', null, .7]); else if (/gossip|chat|boys|cards|family|pair/.test(id)) c.push([n, R() < .8 ? 'hi' : 'thx', null, 1.2]); else if (id === 'police') void 0; }
  if (props.stalls) for (const q of props.stalls) if (dist(q, p.x, p.z) < 22 && h > 6 && h < 20.5) c.push([q, 'tea', 'man2', 1]);
  if (h > 5 && h < 18.5 && props.nets) props.nets.forEach((q, i) => { if (dist(q, p.x, p.z) < 30) c.push([q, 'net', 'man3', i % 2 ? .5 : 1.4]); });
  for (const w of life.people) if (w.on && w.d < 13 && (w.lead || w.chat)) c.push([w.a, R() < .7 ? 'hi' : 'thx', null, .5]);
  if (!c.length || R() < .35) return; let sum = 0; for (const x of c) sum += x[3]; let r = R() * sum; for (const [o, k, v, w] of c) if ((r -= w) <= 0) { const d = dist(o.a || o, p.x, p.z); if (v && o.id) o._vo = v; voice(k, o, { v: v || undefined, cap: k === 'hi' || k === 'thx' ? d < 4 ? 1 : 0 : d < 18 ? 1 : 0, k: k === 'hi' || k === 'thx' ? .62 : 1 }); break; }
}
export const dodged = (w, v) => { if (v > 3 && R() < .85) setTimeout(() => voice('re', w.a, { force: 1 }), 180); };
export { voice, voiceOf };
