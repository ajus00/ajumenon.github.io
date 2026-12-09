// Sun position (simplified NOAA / Astronomical Almanac, about ±0.5°), Swedish time, colour temperature.
const rad = Math.PI / 180, deg = 180 / Math.PI;

export const CITIES = [
  ['Malmö', 55.605, 13.003], ['Lund', 55.705, 13.191], ['Helsingborg', 56.046, 12.694], ['Göteborg', 57.709, 11.975],
  ['Jönköping', 57.783, 14.161], ['Linköping', 58.411, 15.622], ['Karlstad', 59.402, 13.511], ['Stockholm', 59.329, 18.069],
  ['Uppsala', 59.858, 17.639], ['Sundsvall', 62.391, 17.307], ['Östersund', 63.176, 14.636], ['Umeå', 63.826, 20.263],
  ['Luleå', 65.584, 22.155], ['Kiruna', 67.856, 20.225],
];

// sun azimuth (deg, clockwise from north) and elevation (deg) at a UTC timestamp
export function sunPosition(ms, lat, lon) {
  const d = ms / 86400000 + 2440587.5 - 2451545.0;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = ((18.697374558 + 24.06570982441908 * d) % 24 + 24) % 24;
  const ha = ((gmst * 15 + lon) * rad - ra);
  const la = lat * rad;
  const el = Math.asin(Math.sin(la) * Math.sin(dec) + Math.cos(la) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(la) - Math.sin(la) * Math.cos(ha));
  return { az: ((az * deg) % 360 + 360) % 360, el: el * deg };
}

// Sweden: CET (UTC+1), CEST (UTC+2) from last Sunday of March 01:00 UTC to last Sunday of October 01:00 UTC
function lastSunday(y, m) { const d = new Date(Date.UTC(y, m + 1, 0)); d.setUTCDate(d.getUTCDate() - d.getUTCDay()); return d; }
function isDST(utcMs) {
  const y = new Date(utcMs).getUTCFullYear();
  return utcMs >= lastSunday(y, 2).getTime() + 3600000 && utcMs < lastSunday(y, 9).getTime() + 3600000;
}
// local Swedish date + hour (float) -> UTC ms
export function localToUTC(dateStr, hour) {
  const [y, m, dd] = dateStr.split('-').map(Number);
  const base = Date.UTC(y, m - 1, dd);
  const cet = base + (hour - 1) * 3600000;
  return isDST(cet) ? base + (hour - 2) * 3600000 : cet;
}
export function dayInfo(dateStr, lat, lon) {
  let rise = null, set = null, maxEl = -90, maxAt = 12, prev = null;
  for (let h = 0; h <= 24.0001; h += 1 / 30) {
    const { el } = sunPosition(localToUTC(dateStr, h), lat, lon);
    if (el > maxEl) { maxEl = el; maxAt = h; }
    if (prev !== null) {
      if (prev < -0.833 && el >= -0.833 && rise === null) rise = h;
      if (prev >= -0.833 && el < -0.833) set = h;
    }
    prev = el;
  }
  return { rise, set, maxEl, maxAt, polarNight: maxEl < -0.833, midnightSun: rise === null && maxEl > -0.833 };
}
export const fmtH = (h) => (h == null ? '–' : `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60) % 60).padStart(2, '0')}`);

// Kelvin -> linear-ish sRGB (Tanner Helland approximation), returns [r,g,b] 0..1
export function kelvinRGB(k) {
  const t = k / 100; let r, g, b;
  if (t <= 66) { r = 255; g = 99.4708025861 * Math.log(t) - 161.1195681661; b = t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307; }
  else { r = 329.698727446 * Math.pow(t - 60, -0.1332047592); g = 288.1221695283 * Math.pow(t - 60, -0.0755148492); b = 255; }
  const c = (v) => Math.max(0, Math.min(255, v)) / 255;
  return [c(r), c(g), c(b)];
}
