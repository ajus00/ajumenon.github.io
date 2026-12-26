// How high a collar can be pulled up. Four things limit it: the metal inside it, its height over the thickness, the edge of
// the small hole that it is pulled from, and the punch for that hole. The edge is stretched to the middle of the wall. A
// higher collar needs a smaller hole, so its edge is stretched further and cracks first.
import { minPunchDia, rimOf } from './materials.js';
import { lim } from './limits.js';
import { STD_T, threadOf } from './rules.js';
import { collarBlank } from './features.js';

// SPARE: the small hole is a tenth larger than the limit, because small cracks begin there
export const SPARE = 1.1;
const EPS = 1e-6, step = v => Math.round(v * 20) / 20, LOW = 1.25; // lower than this × t it is hardly a collar, unless it was drawn or asked for so low

// f: the collar as it is drawn. now, best: the small hole and its stretch as drawn, and at the height H that holds with this
// wall (null: none holds). In both, bad: the edge cracks, thin: the small hole is too small for its punch. punch: the punch is
// what limits the height. H1: the height that the thickness allows. wall: the widest wall that holds at H1, not for a thread,
// which cuts into it. sheet: the next usual thickness in which the collar holds three threads
export function collarOf(f, t, mat) {
  const hat = lim('collar'), th = threadOf(f.d), thread = th && th.kind !== 'free' ? th : null;
  const at = (H, wall, T = t) => { const z = collarBlank({ ...f, D: f.d + 2 * wall, over: H - T }, T), rim = rimOf(mat, z.pre / T), least = minPunchDia(mat, T), thin = z.pre > 0 && z.pre < least - EPS, safe = z.pre > 0 && z.stretch * SPARE <= 1 + rim.most + EPS; return { ...z, H, wall, rim, least, thin, safe, bad: z.stretch > 1 + rim.most + EPS, ok: safe && !thin }; };
  const top = hat.must * t, H1 = Math.floor(Math.min(top, f.H) * 20 + 1e-4) / 20, now = at(f.H, f.wall), low = Math.min(LOW * t, H1); let H = H1, wall = null;
  while (H >= low && !at(H, f.wall).ok) H = step(H - 0.05); const best = H >= low - EPS ? at(H, f.wall) : null, next = best && H < H1 - EPS ? at(step(H + 0.05), f.wall) : null;
  if (!thread && (!best || H < H1 - EPS)) for (let w = step(f.wall - 0.05); w >= 0.5 * t - EPS && !wall; w = step(w - 0.05)) if (at(H1, w).ok) wall = w;
  const three = thread ? 3 * thread.pitch : 0, few = !!thread && (best ? Math.min(f.H, best.H) : 0) < three - EPS, sheet = few ? (mat.stock || STD_T).find(T => T > t + EPS && hat.must * T >= three - EPS && f.wall >= 0.5 * T - EPS && at(three, f.wall, T).ok) || null : null;
  return { hat, top, now, best, punch: !!next && next.safe && next.thin, H1, wall, thread, three, few, sheet, full: f.need > f.have, tall: f.H > top + 1e-3 };
}
