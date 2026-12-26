// Project data model, the built-in example, undo history and browser storage.
import { uid, pointInPoly } from './geom.js';

export const DEFAULT_H = 2.5, SLAB = 0.25;
export const OPENING_DEFAULTS = {
  door: { w: 0.9, h: 2.05, sill: 0 },
  entrance: { w: 1.0, h: 2.1, sill: 0 },
  balconyDoor: { w: 0.9, h: 2.1, sill: 0 },
  passage: { w: 1.2, h: 2.1, sill: 0 },
  sliding: { w: 0.9, h: 2.05, sill: 0 },
  window: { w: 1.2, h: 1.3, sill: 0.85 },
};

export function newFloor(name = '', height = DEFAULT_H) {
  return { id: uid(), name, height, walls: [], rooms: [], balconies: [], items: [], image: null };
}
export function newProject() {
  return {
    v: 1, name: 'My home', site: { place: 'Stockholm', lat: 59.329, lon: 18.069, north: 0 },
    floors: [newFloor()], custom: [], updated: Date.now(),
  };
}
// A loft is a floor entry with `loft: { z, pts, rail, open, style }`. It belongs to the nearest full floor before it,
// sits z metres above that floor and shares its walls and ceiling.
export const LOFT_SLAB = 0.2;
export function newLoft(pts, z = 2.1) { return { ...newFloor('', 0), loft: { z, pts, rail: 0.9 } }; }
export function baseOf(project, idx) { let i = idx; while (i > 0 && project.floors[i].loft) i--; return i; }
export function loftsOf(project, idx) { const out = []; for (let i = idx + 1; i < project.floors.length && project.floors[i].loft; i++) out.push(i); return out; }
export function belowOf(project, idx) { for (let i = idx - 1; i >= 0; i--) if (!project.floors[i].loft) return i; return -1; }
export function roomHeight(project, idx) { const f = project.floors[idx]; return f.loft ? Math.max(0.4, project.floors[baseOf(project, idx)].height - f.loft.z) : f.height; }
export function floorElev(project, idx) {
  const b = baseOf(project, idx); let e = 0;
  for (let i = 0; i < b; i++) if (!project.floors[i].loft) e += project.floors[i].height + SLAB;
  return b === idx ? e : e + project.floors[idx].loft.z;
}
// A loft this low is a raised floor: nobody walks under it, so it is shown and edited together with the room.
// `loft.open` leaves the space underneath open instead of closing the front. `loft.style: 'wood'` gives the loft and its
// stair white posts under a timber handrail, and a panelled front; without it the railing is black metal.
export const RAISED_MAX = 1.5;
export const isRaised = (f) => !!f?.loft && f.loft.z <= RAISED_MAX;
export function raisedOf(project, idx) { return loftsOf(project, baseOf(project, idx)).filter((i) => isRaised(project.floors[i])); }
// floor finish of a room: the one chosen on its label, else the usual one for the type of room
export const FINISHES = ['wood', 'lino', 'tile', 'tileS'];
const ROOM_FLOOR = { kitchen: 'tile', bath: 'tileS' };
export const finishOf = (r) => (FINISHES.includes(r.label?.floor) ? r.label.floor : ROOM_FLOOR[r.type] || 'wood');
// the floor entries that are edited together when idx is open: a room with its raised floors, or a loft on its own
export function layersOf(project, idx) { return project.floors[idx].loft ? [idx] : [idx, ...raisedOf(project, idx)]; }
export function findItem(project, idx, id) {
  for (const fi of layersOf(project, idx)) { const it = project.floors[fi].items.find((q) => q.id === id); if (it) return { it, fi }; }
  return null;
}
// the loft a stair of depth d leads to: the one just past its top step, else the first
export function stairLoft(project, idx, it, d) {
  const r = (it.rot * Math.PI) / 180, k = d / 2 + 0.1, top = [it.x + k * Math.sin(r), it.y - k * Math.cos(r)], all = loftsOf(project, idx);
  return all.find((i) => pointInPoly(top, project.floors[i].loft.pts)) ?? all[0] ?? -1;
}
// everything drawn on a floor (and its lofts) follows when the scale of the plan changes; furniture keeps its size
export function rescaleFloor(project, idx, k, [ox, oy] = [0, 0]) {
  const X = (p) => [+(ox + (p[0] - ox) * k).toFixed(4), +(oy + (p[1] - oy) * k).toFixed(4)];
  for (const i of [idx, ...loftsOf(project, idx)]) {
    const f = project.floors[i];
    for (const w of f.walls) { w.a = X(w.a); w.b = X(w.b); w.t = +(w.t * k).toFixed(4); for (const o of w.openings || []) { o.pos = +(o.pos * k).toFixed(4); o.w = +(o.w * k).toFixed(4); } }
    for (const r of [...f.rooms, ...f.items]) [r.x, r.y] = X([r.x, r.y]);
    for (const b of f.balconies || []) b.pts = b.pts.map(X);
    if (f.loft) f.loft.pts = f.loft.pts.map(X);
    if (f.image) { [f.image.x, f.image.y] = X([f.image.x, f.image.y]); f.image.s *= k; }
  }
}
export function mkWall(a, b, t = 0.1, ext = false, openings = []) {
  return { id: uid(), a, b, t, ext, openings: openings.map((o) => ({ id: uid(), side: 1, hinge: 0, ...OPENING_DEFAULTS[o.type], ...o })) };
}
export function mkItem(cat, x, y, rot = 0, extra = {}) {
  return { id: uid(), cat, x, y, rot, ...extra };
}

// ---------------------------------------------------------------- undo
export class History {
  constructor(limit = 60) { this.stack = []; this.redoStack = []; this.limit = limit; }
  push(state) { this.stack.push(JSON.stringify(state)); if (this.stack.length > this.limit) this.stack.shift(); this.redoStack.length = 0; }
  undo(current) { if (!this.stack.length) return null; this.redoStack.push(JSON.stringify(current)); return JSON.parse(this.stack.pop()); }
  redo(current) { if (!this.redoStack.length) return null; this.stack.push(JSON.stringify(current)); return JSON.parse(this.redoStack.pop()); }
}

// ---------------------------------------------------------------- storage (IndexedDB, falls back to memory)
let dbp = null;
function db() {
  if (dbp) return dbp;
  dbp = new Promise((res) => {
    try {
      const r = indexedDB.open('hemplan', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => res(r.result); r.onerror = () => res(null);
    } catch (e) { res(null); }
  });
  return dbp;
}
export async function kvGet(key) {
  const d = await db(); if (!d) return null;
  return new Promise((res) => { const q = d.transaction('kv').objectStore('kv').get(key); q.onsuccess = () => res(q.result ?? null); q.onerror = () => res(null); });
}
export async function kvSet(key, val) {
  const d = await db(); if (!d) return false;
  return new Promise((res) => { const tx = d.transaction('kv', 'readwrite'); tx.objectStore('kv').put(val, key); tx.oncomplete = () => res(true); tx.onerror = () => res(false); });
}
