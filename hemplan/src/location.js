// Location input: coordinates, map links (read locally) or an address (looked up with OpenStreetMap Nominatim).
const num = (s) => parseFloat(String(s).replace(',', '.'));
function dms(text) {
  // 57°46'59"N 14°09'38"E
  const re = /(\d{1,3})[°º]\s*(\d{1,2})?['′]?\s*(\d{1,2}(?:[.,]\d+)?)?["″]?\s*([NSEWÖVnsewöv])/g;
  const parts = [...text.matchAll(re)];
  if (parts.length < 2) return null;
  const val = (m) => { let v = num(m[1]) + (m[2] ? num(m[2]) / 60 : 0) + (m[3] ? num(m[3]) / 3600 : 0); if (/[SWVswv]/.test(m[4])) v = -v; return { v, ns: /[NSns]/.test(m[4]) }; };
  const a = val(parts[0]), b = val(parts[1]);
  return a.ns ? [a.v, b.v] : [b.v, a.v];
}
export function parseLocation(text) {
  const t = text.trim();
  const pats = [
    /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/,                                  // google maps @lat,lon,zoom
    /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/,                                 // google maps place data
    /[?&#](?:q|query|ll|center|mlat)=(-?\d+\.\d+)(?:,|%2C|&mlon=)\s*(-?\d+\.\d+)/i,
    /map=\d+\/(-?\d+\.\d+)\/(-?\d+\.\d+)/,                            // openstreetmap.org/#map=17/lat/lon
    /^\s*(-?\d{1,2}(?:[.,]\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:[.,]\d+)?)\s*$/,
    /^\s*(-?\d{1,2}\.\d+)\s*,\s*(-?\d{1,3}\.\d+)\s*$/,
  ];
  for (const re of pats) {
    const m = t.match(re);
    if (m) { const lat = num(m[1]), lon = num(m[2]); if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) return { lat, lon }; }
  }
  const d = dms(t); if (d) return { lat: d[0], lon: d[1] };
  return null;
}
export const isShortLink = (t) => /goo\.gl|maps\.app\.goo/i.test(t);
export async function geocode(q, lang = 'en') {
  const go = async (extra) => {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&addressdetails=0${extra}&accept-language=${lang}&q=${encodeURIComponent(q)}`;
    const r = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('lookup failed (' + r.status + ')');
    return (await r.json()).map((x) => ({ name: x.display_name, lat: +x.lat, lon: +x.lon }));
  };
  const se = await go('&countrycodes=se');
  return se.length ? se : go('');
}
export const inSweden = (lat, lon) => lat > 55 && lat < 69.2 && lon > 10.5 && lon < 24.3;
