// Project data model, the built-in example, undo history and browser storage.
import { uid } from './geom.js';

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
export function floorElev(project, idx) {
  let e = 0;
  for (let i = 0; i < idx; i++) e += project.floors[i].height + SLAB;
  return e;
}
export function mkWall(a, b, t = 0.1, ext = false, openings = []) {
  return { id: uid(), a, b, t, ext, openings: openings.map((o) => ({ id: uid(), side: 1, hinge: 0, ...OPENING_DEFAULTS[o.type], ...o })) };
}
export function mkItem(cat, x, y, rot = 0, extra = {}) {
  return { id: uid(), cat, x, y, rot, ...extra };
}

// ---------------------------------------------------------------- example: 2 rok, 66.6 m², traced from a rental plan
// pixel coordinates of the original sketch, 44.7 px = 1 m, north points right on the plan.
export function demoProject() {
  const S = 44.7, P = (x, y) => [+((x - 222) / S).toFixed(3), +((y - 928) / S).toFixed(3)], m = (px) => +(px / S).toFixed(3);
  const f = newFloor('', 2.5);
  const W = (a, b, t, ext, ops = []) => { const w = mkWall(P(...a), P(...b), m(t), ext, ops.map((o) => ({ ...o, pos: m(o.pos), w: m(o.w) }))); f.walls.push(w); return w; };
  const slant = (y) => 694.99 - (y - 933) * 0.0846;
  // exterior
  W([324, 930.5], [slant(930.5), 930.5], 5, true);
  const yS0 = 930.5, yS1 = 1096;
  const sl = (y) => Math.hypot(slant(y) - slant(yS0), y - yS0);
  W([slant(yS0), yS0], [slant(yS1), yS1], 17.5, true, [
    { type: 'window', pos: sl(990) , w: 40, sill: 0.85, h: 1.3 },
    { type: 'window', pos: sl(1039), w: 24, sill: 0.85, h: 1.3 },
  ]);
  const bay = [[slant(1096), 1096], [682, 1100], [716, 1140], [713, 1182], [675, 1210]];
  W(bay[0], bay[1], 7, true);
  for (let i = 1; i < 4; i++) {
    const [a, b] = [bay[i], bay[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    W(a, b, 7, true, [{ type: 'window', pos: L / 2, w: L - 10, sill: 0.55, h: 1.6 }]);
  }
  W([675, 1210], [666, 1278.5], 13, true);
  W([666, 1278.5], [241.25, 1278.5], 13, true, [
    { type: 'window', pos: 666 - 516.5, w: 85, sill: 0.8, h: 1.35 },
    { type: 'window', pos: 666 - 328.5, w: 89, sill: 0.8, h: 1.35 },
  ]);
  W([241.25, 1278.5], [241.25, 1096], 4.5, true);
  W([241.25, 1096], [324, 1096], 4, true);
  W([324, 1096], [324, 930.5], 4, true, [{ type: 'entrance', pos: 1096 - 1053, w: 38, hinge: 1, side: -1 }]);
  // interior
  W([324, 1096], [slant(1096), 1096], 4, false, [
    { type: 'door', pos: 401.5 - 324, w: 39, hinge: 1, side: 1 },
    { type: 'passage', pos: 465.5 - 324, w: 49 },
  ]);
  W([426.5, 1096], [426.5, 1278.5], 3, false, [{ type: 'sliding', pos: 1211.5 - 1096, w: 41 }]);
  W([324, 1015.5], [525.5, 1015.5], 3, false, [
    { type: 'door', pos: 357.5 - 324, w: 39, hinge: 0, side: 1 },
    { type: 'door', pos: 496.5 - 324, w: 39, hinge: 1, side: 1 },
  ]);
  W([401.5, 930.5], [401.5, 1015.5], 19, false);
  W([525.5, 930.5], [525.5, 1096], 3, false, [{ type: 'door', pos: 1068.5 - 930.5, w: 39, hinge: 1, side: -1 }]);

  const R = (x, y, name, type) => f.rooms.push({ id: uid(), x: P(x, y)[0], y: P(x, y)[1], name, type });
  R(600, 1050, '', 'bedroom'); R(560, 1190, '', 'living'); R(330, 1190, '', 'kitchen');
  R(420, 1055, '', 'hall'); R(360, 970, '', 'closet'); R(470, 975, '', 'bath');

  // furniture, plan metres (x right, y down); rot clockwise, front of item faces +y at rot 0
  const bo = P(527, 933), lo = P(428, 1098), ko = P(244, 1098), ho = P(326, 1017), co = P(326, 933), wo = P(411, 933);
  const I = (cat, o, x, y, rot = 0, extra = {}) => f.items.push(mkItem(cat, +(o[0] + x).toFixed(3), +(o[1] + y).toFixed(3), rot, extra));
  // bedroom
  I('ikea-malm-160', bo, 2.05, 1.045, 0);
  I('ikea-kullen-2', bo, 0.945, 0.22, 0); I('ikea-kullen-2', bo, 3.155, 0.22, 0);
  I('ikea-brimnes-wardrobe', bo, 0.25, 1.24, -90);
  I('ikea-micke', bo, 3.03, 2.84, 90); I('ikea-flintan', bo, 2.45, 2.84, -90);
  I('deco-rug', bo, 2.05, 1.75, 0);
  I('ikea-hektar-pendant', bo, 2.0, 1.9, 0, { light: { on: true, bulb: 'ikea-kajplats-470', dim: 1, kelvin: 2700 } });
  I('clas-smoke', bo, 1.7, 2.3, 0);
  // living room with sleeping nook
  I('jysk-gaula-160', lo, 4.0, 1.03, 0); I('jysk-legs', lo, 4.0, 1.03, 0, { qty: 2 });
  I('ikea-kullen-2', lo, 5.03, 0.22, 0);
  I('ikea-vidga-track', lo, 2.75, 1.33, 90, { w: 2.54 });
  I('ikea-vidga-corner', lo, 4.455, 2.6, 0, { w: 1.89 });
  I('ikea-majgull-pair', lo, 4.0, 1.03, 0, { qty: 3 });
  I('ikea-micke', lo, 5.97, 1.375, 90); I('ikea-flintan', lo, 5.42, 1.375, -90);
  I('ikea-klippan-2', lo, 2.29, 1.40, 90);
  I('ikea-lack-coffee', lo, 1.175, 1.40, -90);
  I('ikea-lack-tv', lo, 0.13, 1.40, -90);
  I('deco-rug', lo, 1.25, 1.40, -90, { w: 2.0, d: 1.5, color: 0x8a9a8e });
  I('ikea-tagarp', lo, 2.35, 0.25, 0, { light: { on: true, bulb: 'hue-color-kit', dim: 0.8, kelvin: 2700, color: '#ffb36b' } });
  I('deco-plant', lo, 3.55, 3.55, 0);
  I('ikea-billy', lo, 4.58, 3.75, 180);
  I('ikea-nymane-spot4', lo, 1.3, 1.4, 90, { light: { on: true, bulb: 'gu10-led', dim: 1, kelvin: 2700 } });
  I('ikea-hektar-pendant', lo, 4.0, 1.1, 0, { light: { on: false, bulb: 'ikea-kajplats-470', dim: 0.6, kelvin: 2200 } });
  I('clas-smoke', lo, 1.6, 2.6, 0);
  // walk-in closet
  I('ikea-boaxel-125', co, 0.74, 0.2, 0);
  // kitchen
  I('ikea-skalsta-4', ko, 2.30, 2.25, 0);
  I('fix-tall', ko, 2.655, 0.3, 0);
  I('fix-kitchen', ko, 1.48, 0.31, 0, { w: 1.7 });
  I('fix-sink', ko, 0.31, 1.82, -90, { w: 2.44 });
  I('fix-fridge', ko, 0.31, 3.46, -90);
  I('ikea-hektar-pendant', ko, 2.3, 2.25, 0, { light: { on: true, bulb: 'ikea-solhetta-806', dim: 1, kelvin: 2700 } });
  I('ikea-dirigera', ko, 2.95, 0.75, 0, { elev: 0.9 });
  // hall
  I('ikea-tjusig-bench', ho, 0.6, 1.55, 180);
  I('ikea-tjusig-rack', ho, 0.6, 1.56, 180);
  I('ikea-nymane-led45', ho, 2.0, 0.85, 0, { light: { on: true, dim: 1, kelvin: 2700 } });
  I('clas-smoke', ho, 2.6, 0.85, 0);
  // bathroom (fixtures come with the flat)
  I('fix-shower', wo, 0.39, 0.46, 0);
  I('fix-basin', wo, 1.12, 0.24, 0);
  I('fix-wc', wo, 1.77, 0.34, 0);
  I('fix-washer', wo, 1.12, 1.48, 0);
  return { v: 1, name: 'Example: 2 rok, 66.6 m²', site: { place: 'Lund', lat: 55.705, lon: 13.191, north: 90 }, floors: [f], custom: [], updated: Date.now() };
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
