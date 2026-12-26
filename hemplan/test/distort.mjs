import sharp from 'sharp';
let seed = 7; export const reseed = (s) => { seed = s; }; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
export async function raster(svg) { const { data, info } = await sharp(Buffer.from(svg)).flatten({ background: '#fff' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) }; }
const px = (im, x, y, c) => { x = Math.max(0, Math.min(im.width - 1.001, x)); y = Math.max(0, Math.min(im.height - 1.001, y)); const i = x | 0, j = y | 0, u = x - i, v = y - j, k = (j * im.width + i) * 4 + c, W = im.width * 4, d = im.data; const r = i + 1 < im.width ? 4 : 0, b = j + 1 < im.height ? W : 0; return (d[k] * (1 - u) + d[k + r] * u) * (1 - v) + (d[k + b] * (1 - u) + d[k + b + r] * u) * v; };
// photo of a page: out size, rotation, perspective (p,q), page size share, light, moire, noise, surroundings
export function photo(im, o) {
  const W = o.w || 1500, H = o.h || 2000, out = new Uint8ClampedArray(W * H * 4), k = (o.fill || .86) * Math.min(W / im.width, H / im.height), c = Math.cos((o.rot || 0) * Math.PI / 180), s = Math.sin((o.rot || 0) * Math.PI / 180), P = (o.p || 0) / W, Q = (o.q || 0) / H, sur = o.around ?? 60;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const X = x - W / 2, Y = y - H / 2, w = 1 + P * X + Q * Y, a = X / w, b = Y / w, u = (a * c + b * s) / k + im.width / 2, v = (-a * s + b * c) / k + im.height / 2, q = (y * W + x) * 4;
    const inside = u > 0 && v > 0 && u < im.width - 1 && v < im.height - 1;
    const light = (o.light ? 1 - o.light * (.5 + .5 * Math.sin(x / W * 2.2 + y / H * 1.7 + .5)) : 1) * (o.shadow && x > W * .55 + (y - H / 2) * .3 ? 1 - o.shadow * Math.min(1, (x - W * .55 - (y - H / 2) * .3) / 60) : 1);
    const mo = o.moire ? o.moire * (Math.sin(x * 2.1 + y * .23) * .6 + Math.sin(x * .35 - y * .31) * .5) : 0;
    for (let ch = 0; ch < 3; ch++) { let v0 = inside ? px(im, u, v, ch) : sur; v0 = (o.black ?? 0) + v0 * ((o.white ?? 255) - (o.black ?? 0)) / 255; out[q + ch] = v0 * light * (o.tint ? o.tint[ch] : 1) + mo * (ch === 1 ? 1 : -.6) + (rnd() - .5) * (o.noise || 0); }
    out[q + 3] = 255;
  }
  return { width: W, height: H, data: out };
}
export function letterbox(im, top, bottom, tone = 0) { const H = im.height + top + bottom, d = new Uint8ClampedArray(im.width * H * 4).fill(tone); for (let i = 3; i < d.length; i += 4) d[i] = 255; d.set(im.data, top * im.width * 4); return { width: im.width, height: H, data: d }; }
export async function jpeg(im, q = 80, blur = 0) { let s = sharp(Buffer.from(im.data.buffer, im.data.byteOffset, im.data.byteLength), { raw: { width: im.width, height: im.height, channels: 4 } }).removeAlpha(); if (blur) s = s.blur(blur); const b = await s.jpeg({ quality: q }).toBuffer(); const { data, info } = await sharp(b).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { width: info.width, height: info.height, data: new Uint8ClampedArray(data) }; }
