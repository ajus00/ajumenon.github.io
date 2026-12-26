// Daylight model, lamp output, light scenes and simple lux estimates.
import { byId } from './catalog.js';

// rough clear-sky daylight (lux) from sun elevation in degrees
export function daylight(el) {
  if (el <= -6) return { direct: 0, sky: 3 };                      // night: a little city/moon light
  if (el <= 0) return { direct: 0, sky: 3 + 400 * Math.pow((el + 6) / 6, 2) };   // civil twilight
  const sinEl = Math.sin((el * Math.PI) / 180);
  const am = 1 / (sinEl + 0.50572 * Math.pow(el + 6.07995, -1.6364));
  const dni = 110000 * Math.pow(0.7, Math.pow(am, 0.678));       // direct normal
  const sky = 400 + 18000 * Math.pow(sinEl, 0.7);                 // diffuse horizontal
  return { direct: dni, sky };
}
// warm low sun, white high sun
export function sunKelvin(el) { return el <= 0 ? 2000 : Math.min(5800, 2000 + 3800 * Math.min(1, el / 25)); }

export function lookup(id, custom = []) { return byId[id] || custom.find((c) => c.id === id) || null; }
export function itemSpec(it, custom) {
  const c = lookup(it.cat, custom) || { name: '?', model: 'box', w: 0.5, d: 0.5, h: 0.5, color: 0xcccccc };
  return { ...c, name: it.name || c.name, w: it.w ?? c.w, d: it.d ?? c.d, h: it.h ?? c.h, color: it.color ?? c.color, pad: it.pad ?? c.pad, elev: it.elev ?? c.elev ?? 0, flip: !!it.flip };
}
export function isLamp(spec) { return !!spec.light; }
export function bulbOf(it, spec, custom) {
  if (!spec.light || spec.light.socket === 'integrated') return null;
  return lookup(it.light?.bulb, custom) || null;
}
// what a lamp is actually doing right now
export function lampOutput(it, custom) {
  const spec = itemSpec(it, custom);
  if (!spec.light) return null;
  const st = it.light || {}, bulb = bulbOf(it, spec, custom);
  const smart = spec.light.smart || bulb?.bulb?.smart || 'none';
  const kRange = spec.light.socket === 'integrated' ? [spec.light.kelvin || 2700, spec.light.kelvin || 2700] : bulb?.bulb?.kelvin || [2700, 2700];
  const perSocket = spec.light.socket === 'integrated' ? spec.light.lumen || 0 : bulb?.bulb?.lumen || 0;
  const sockets = spec.light.sockets || 1;
  const dimmable = smart !== 'none';
  const dim = dimmable ? Math.max(0.01, Math.min(1, st.dim ?? 1)) : 1;
  const kelvin = Math.max(kRange[0], Math.min(kRange[1], st.kelvin ?? kRange[1]));
  const lumen = st.on === false ? 0 : perSocket * sockets * dim;
  return { lumen, kelvin, color: smart === 'color' && st.color && st.useColor ? st.color : null, smart, kRange, sockets, bulb, beam: spec.light.beam, maxLumen: perSocket * sockets };
}

// scenes only change smart bulbs; plain bulbs keep their manual state
export const SCENES = {
  morning: { on: true, dim: 0.8, kelvin: 4000 },
  day: { on: true, dim: 1, kelvin: 5000 },
  evening: { on: true, dim: 0.6, kelvin: 2700 },
  cosy: { on: true, dim: 0.3, kelvin: 2200, color: '#ff9a3c' },
  movie: { rooms: { living: { on: true, dim: 0.1, kelvin: 2200, color: '#3050ff' } }, other: { on: false } },
  night: { rooms: { hall: { on: true, dim: 0.05, kelvin: 2200 }, bath: { on: true, dim: 0.05, kelvin: 2200 } }, other: { on: false } },
  off: { on: false, all: true },
};
export function applyScene(name, floors, custom, roomTypeAt) {
  const sc = SCENES[name];
  for (const [fi, f] of floors.entries()) for (const it of f.items) {
    const out = lampOutput(it, custom); if (!out) continue;
    if (out.smart === 'none' && !sc.all) continue;
    let s = sc;
    if (sc.rooms) s = sc.rooms[roomTypeAt(fi, it.x, it.y)] || sc.other;
    it.light = { ...(it.light || {}), on: s.on };
    if (s.dim != null) it.light.dim = s.dim;
    if (s.kelvin != null) it.light.kelvin = s.kelvin;
    if (s.color && out.smart === 'color') { it.light.color = s.color; it.light.useColor = true; } else if (s.on) it.light.useColor = false;
  }
}
// average horizontal illuminance in a room from its lamps (lumen method, utilisation ~0.5)
export function roomLux(lumens, area) { return area > 0 ? (lumens * 0.5) / area : 0; }
export const LUX_TARGET = { living: [100, 150], bedroom: [60, 150], kitchen: [150, 200], hall: [100, 150], bath: [150, 300], closet: [100, 150], loft: [60, 150] };
