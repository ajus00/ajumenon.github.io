// Distances, travel-time estimates, sunrise and sunset, dark hours and the moon, all worked out on the device.

const RAD = Math.PI / 180;

/** Great-circle distance in kilometres. */
export function km(a, b) {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * How people get around once a walk is too long.
 * speed: average km/h on short hops, long: average on rides over 12 km, bend: how much longer roads are than a straight line, wait: fixed minutes.
 */
export const MOVES = {
  metro: { label: 'by metro or bus', speed: 19, long: 30, bend: 1.35, wait: 9, google: 'transit' },
  tram: { label: 'by tram or bus', speed: 16, long: 28, bend: 1.35, wait: 7, google: 'transit' },
  bus: { label: 'by bus', speed: 20, long: 34, bend: 1.4, wait: 10, google: 'transit' },
  rail: { label: 'by train or bus', speed: 28, long: 40, bend: 1.35, wait: 9, google: 'transit' },
  taxi: { label: 'by taxi', speed: 20, long: 40, bend: 1.35, wait: 6, google: 'driving' },
  car: { label: 'by car', speed: 32, long: 55, bend: 1.4, wait: 5, google: 'driving' },
  hill: { label: 'by car', speed: 25, long: 34, bend: 1.5, wait: 5, google: 'driving' },
  slowcar: { label: 'by car', speed: 24, long: 28, bend: 1.4, wait: 5, google: 'driving' },
  roadtrip: { label: 'by car', speed: 40, long: 74, bend: 1.25, wait: 4, google: 'driving' },
};

const WALK_LIMIT_KM = 1.35;

/** Estimated journey between two points: { min, km, walk }. */
export function leg(a, b, move = 'metro') {
  if (!a || !b || a.lat == null || b.lat == null) return null;
  const d = km(a, b);
  if (d < 0.03) return { min: 0, km: 0, walk: true };
  if (d <= WALK_LIMIT_KM) return { min: Math.max(2, Math.round(((d * 1.28) / 4.7) * 60)), km: d * 1.28, walk: true };
  const m = MOVES[move] || MOVES.metro;
  const road = d * m.bend;
  return { min: Math.round((m.wait + (road / (d > 12 ? m.long : m.speed)) * 60) / 5) * 5, km: road, walk: false };
}

/** Julian centuries and days since the year 2000, the clock that sky formulas run on. */
const since2000 = (ms) => ms / 864e5 + 2440587.5 - 2451545;

const HORIZON = -0.833; // the upper edge of the sun touches the horizon
const TWILIGHT = -6; // still light enough outside to walk and take photos
const NIGHT = -12; // dark enough to see the northern lights well

/**
 * When the sun passes a height, in degrees, on a calendar date: { rise, set } as UTC milliseconds.
 * It is 'up' when the sun stays above that height all day, and 'down' when it never gets there.
 */
export function sun(lat, lng, y, m, d, height = HORIZON) {
  const noonUTC = Date.UTC(y, m - 1, d, 12) - (lng / 15) * 3600e3;
  const days = since2000(noonUTC);
  const g = (357.529 + 0.98560028 * days) * RAD;
  const q = 280.459 + 0.98564736 * days;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * days) * RAD;
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD;
  const eq = ((((q - ra) % 360) + 540) % 360) - 180; // equation of time, in degrees
  const cosH = (Math.sin(height * RAD) - Math.sin(lat * RAD) * Math.sin(dec)) / (Math.cos(lat * RAD) * Math.cos(dec));
  if (cosH < -1) return 'up';
  if (cosH > 1) return 'down';
  const half = (Math.acos(cosH) / RAD / 15) * 3600e3;
  const transit = noonUTC - (eq / 15) * 3600e3;
  return { rise: transit - half, set: transit + half };
}

/** Minutes after local midnight in a time zone, for a UTC instant. */
export function minutesIn(tz, ms) {
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms));
  const v = (t) => +p.find((x) => x.type === t).value;
  return v('hour') * 60 + v('minute');
}

const sunOn = (place, iso, height) => { const [y, m, d] = iso.split('-').map(Number); return sun(place.lat, place.lng, y, m, d, height); };
/** Evening times can fall after midnight. They then count on from 24:00. */
const evening = (place, ms) => { const t = minutesIn(place.tz, ms); return t < 720 ? t + 1440 : t; };

/**
 * The light on one day, in minutes after local midnight.
 * kind: 'day', or 'midnight' and 'polar' when the sun doesn't set or doesn't rise.
 * rise and set: sunrise and sunset, null when there are none. dawn and dusk: when it is light enough to be out and about.
 */
export function daylight(place, iso) {
  const s = sunOn(place, iso, HORIZON);
  const t = sunOn(place, iso, TWILIGHT);
  const light = t === 'up' ? { dawn: 0, dusk: 1440 } : t === 'down' ? { dawn: 720, dusk: 720 } : { dawn: minutesIn(place.tz, t.rise), dusk: evening(place, t.set) };
  if (light.dawn > 720) light.dawn = 0; // first light just before midnight
  if (s === 'up' || s === 'down') return { kind: s === 'up' ? 'midnight' : 'polar', rise: null, set: null, ...light };
  return { kind: 'day', rise: minutesIn(place.tz, s.rise), set: evening(place, s.set), ...light };
}

/** The dark hours of the night that starts on a date, or null when it never gets dark. `to` counts on past midnight. */
export function darkness(place, iso, nextIso) {
  const a = sunOn(place, iso, NIGHT);
  const b = sunOn(place, nextIso, NIGHT);
  if (a === 'up' || b === 'up') return null;
  const from = a === 'down' ? 720 : evening(place, a.set);
  const to = 1440 + (b === 'down' ? 720 : minutesIn(place.tz, b.rise));
  return to > from ? { from, to } : null;
}

/** How much of the moon is lit, from 0 to 1. The main terms of Meeus, Astronomical Algorithms, chapter 48. */
export function moonLit(ms) {
  const T = since2000(ms) / 36525;
  const D = (297.8501921 + 445267.1114034 * T) * RAD;
  const M = (357.5291092 + 35999.0502909 * T) * RAD;
  const N = (134.9633964 + 477198.8675055 * T) * RAD;
  const i = Math.PI - D - (6.289 * Math.sin(N) - 2.1 * Math.sin(M) + 1.274 * Math.sin(2 * D - N) + 0.658 * Math.sin(2 * D) + 0.214 * Math.sin(2 * N) + 0.11 * Math.sin(D)) * RAD;
  return (1 + Math.cos(i)) / 2;
}
