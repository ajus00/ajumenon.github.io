// Parametric low-poly furniture. Every builder gets the item spec (w, d, h, colour, …) and returns
// a THREE.Group whose origin is the footprint centre on the floor, front facing +Z.
// Ceiling-mounted builders put their origin at the ceiling and build downwards.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './lib/RoundedBoxGeometry.js';

const mats = {};
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats[key]) mats[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts });
  return mats[key];
}
const C = { white: 0xf4f3ef, oak: 0xc9a77c, walnut: 0x6b4a33, black: 0x232323, steel: 0xb8bcc0, grey: 0x8d9296, linen: 0xf1ede4, pillow: 0xfbfaf7, green: 0x5f7f5a };
const metal = () => mat(C.steel, { metalness: 0.6, roughness: 0.3 });

function add(g, geo, material, x, y, z, cast = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
  g.add(m); return m;
}
export function box(g, w, h, d, material, x = 0, y0 = 0, z = 0, cast = true) { return add(g, new THREE.BoxGeometry(Math.max(w, 0.001), Math.max(h, 0.001), Math.max(d, 0.001)), material, x, y0 + h / 2, z, cast); }
function rbox(g, w, h, d, r, material, x = 0, y0 = 0, z = 0) {
  r = Math.min(r, w / 2, h / 2, d / 2) * 0.999;
  return add(g, new RoundedBoxGeometry(Math.max(w, 0.01), Math.max(h, 0.01), Math.max(d, 0.01), 3, r), material, x, y0 + h / 2, z);
}
function cyl(g, rt, rb, h, material, x, y0, z, seg = 14) { return add(g, new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y0 + h / 2, z); }
let tiles = null;
// wide white wall tiles with a fine grey joint; one repeat is 33 × 10.5 cm
function tileMat() {
  if (tiles) return tiles;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#eeeeec'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#c9c8c4'; g.fillRect(0, 0, 256, 3); g.fillRect(0, 0, 2, 128);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return (tiles = new THREE.MeshStandardMaterial({ map: t, roughness: 0.25 }));
}
function tilePanel(g, w, h, x, y0, z, turn = 0) {
  const geo = new THREE.PlaneGeometry(w, h), uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 0.33, (uv.getY(i) * h) / 0.105);
  const m = add(g, geo, tileMat(), x, y0 + h / 2, z, false); m.rotation.y = turn; return m;
}
// round bar with turned beads, from a to b
const LATHE = [[0.55, 0], [0.62, 0.08], [0.95, 0.12], [0.62, 0.16], [0.88, 0.34], [1, 0.46], [0.62, 0.66], [0.95, 0.7], [0.62, 0.74], [0.75, 0.9], [0.6, 1]];
function turned(g, r, a, b, m) {
  const v = new THREE.Vector3().subVectors(b, a), len = v.length(), c = add(g, new THREE.LatheGeometry(LATHE.map(([q, t]) => new THREE.Vector2(q * r, t * len)), r < 0.01 ? 5 : r < 0.015 ? 6 : 8), m, 0, 0, 0);
  c.position.copy(a); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()); return c;
}
const furs = {}; let hair = null;
function fleece(g, rx, ry, rz, color, x, y, z) {
  if (!hair) {
    const c = document.createElement('canvas'); c.width = c.height = 256; const k = c.getContext('2d'); let seed = 5; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    k.fillStyle = '#d8d8d8'; k.fillRect(0, 0, 256, 256); k.lineCap = 'round';
    for (let i = 0; i < 2600; i++) { const v = Math.round(120 + rnd() * 135), a = rnd() * 6.3, l = 8 + rnd() * 16, px = rnd() * 256, py = rnd() * 256; k.strokeStyle = `rgba(${v},${v},${v},0.55)`; k.lineWidth = 0.8 + rnd() * 1.6; k.beginPath(); k.moveTo(px, py); k.quadraticCurveTo(px + Math.cos(a) * l * 0.5, py + Math.sin(a) * l * 0.5 + 3, px + Math.cos(a) * l, py + Math.sin(a) * l); k.stroke(); }
    hair = new THREE.CanvasTexture(c); hair.colorSpace = THREE.SRGBColorSpace; hair.wrapS = hair.wrapT = THREE.RepeatWrapping; hair.anisotropy = 4;
  }
  const geo = new THREE.SphereGeometry(1, 30, 8), p = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), t = Math.atan2(c, a), k = 1 + 0.05 * Math.sin(t * 5 + 1) + 0.035 * Math.sin(t * 11) + 0.02 * Math.sin(t * 19 + 2); p.setXYZ(i, a * k, b * (1 + 0.25 * Math.sin(a * 9 + c * 4) * Math.cos(c * 8)), c * k); uv.setXY(i, a * 0.5 + 0.5, c * 0.5 + 0.5); }
  geo.scale(rx, ry, rz); geo.computeVertexNormals();
  return add(g, geo, (furs[color] = furs[color] || new THREE.MeshStandardMaterial({ color, map: hair, roughness: 1 })), x, y, z);
}
// amber wickerwork for a lamp shade
let weave = null;
function weaveMat() {
  if (!weave) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 96; const k = c.getContext('2d');
    k.fillStyle = '#eaa845'; k.fillRect(0, 0, 256, 96); k.strokeStyle = '#7c4a1d'; k.lineWidth = 2.5;
    for (let r = 0; r < 3; r++) for (let i = 0; i < 16; i++) { k.beginPath(); k.moveTo(i * 16, r * 32); k.lineTo(i * 16 + 8, r * 32 + 32); k.lineTo(i * 16 + 16, r * 32); k.stroke(); }
    k.lineWidth = 5; for (let r = 0; r <= 3; r++) { k.beginPath(); k.moveTo(0, r * 32); k.lineTo(256, r * 32); k.stroke(); }
    weave = new THREE.CanvasTexture(c); weave.colorSpace = THREE.SRGBColorSpace;
  }
  return new THREE.MeshStandardMaterial({ map: weave, emissiveMap: weave, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, side: THREE.DoubleSide });
}
const glowMat = (c = 0xfff4e0, k = 1.4) => mat(0xffffff, { emissive: c, emissiveIntensity: k });
const solid = (g, w, d) => { g.userData.colliders = [[-w / 2, -d / 2, w / 2, d / 2]]; return g; };
const soft = (g) => { g.userData.colliders = []; return g; };

function bedding(g, w, l, top) {
  rbox(g, w - 0.04, 0.07, l * 0.68, 0.03, mat(0xdfe7ec, { roughness: 0.95 }), 0, top, l * 0.14);
  rbox(g, w - 0.02, 0.025, 0.28, 0.012, mat(0xc7b9a3, { roughness: 0.95 }), 0, top + 0.06, l * 0.38);
  const two = w > 1.2, pw = two ? (w - 0.16) / 2 : w - 0.2;
  for (const x of two ? [-(pw / 2 + 0.03), pw / 2 + 0.03] : [0]) rbox(g, pw, 0.13, 0.42, 0.06, mat(C.pillow, { roughness: 0.95 }), x, top, -l / 2 + 0.3);
}
const B = {
  bedFrame({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.5 }), mw = w - 0.16, ml = d - 0.09;
    box(g, w, h, 0.05, wm, 0, 0, -d / 2 + 0.025);
    box(g, w, 0.38, 0.05, wm, 0, 0, d / 2 - 0.025);
    for (const s of [-1, 1]) box(g, 0.03, 0.3, d - 0.1, wm, s * (w / 2 - 0.015), 0.08, 0);
    rbox(g, mw, 0.2, ml, 0.04, mat(C.linen, { roughness: 0.9 }), 0, 0.3, 0.01);
    bedding(g, mw, ml, 0.5);
    return solid(g, w, d);
  },
  continentalBed({ w, d, color }) {
    const g = new THREE.Group(), legH = 0.15, fab = mat(color, { roughness: 0.95 }), fab2 = mat(new THREE.Color(color).multiplyScalar(0.88).getHex(), { roughness: 0.95 });
    for (const x of [-w / 2 + 0.05, 0, w / 2 - 0.05]) for (const z of [-d / 2 + 0.05, d / 2 - 0.05]) cyl(g, 0.017, 0.017, legH, metal(), x, 0, z);
    const parts = w > 1.2 ? [-1, 1] : [0], pw = w > 1.2 ? w / 2 - 0.004 : w;
    for (const s of parts) rbox(g, pw, 0.28, d, 0.02, fab2, s * w / 4, legH, 0);
    for (const s of parts) rbox(g, pw, 0.24, d, 0.04, fab, s * w / 4, legH + 0.28, 0);
    rbox(g, w, 0.08, d, 0.035, mat(0xe9dfcf, { roughness: 0.95 }), 0, legH + 0.52, 0);
    bedding(g, w, d, legH + 0.6);
    return solid(g, w, d);
  },
  // plain: no handles, a shadow gap above each drawer front
  drawers({ w, d, h, color, plain }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.55 });
    if (plain) {
      const n = Math.max(1, Math.round(h / 0.23)), t = 0.022, fh = (h - t - 0.03) / n, dark = mat(new THREE.Color(color).multiplyScalar(0.6).getHex());
      box(g, w, t, d, wm, 0, h - t, 0); for (const s of [-1, 1]) box(g, 0.02, h - t, d - 0.02, wm, s * (w / 2 - 0.01), 0, -0.01);
      box(g, w - 0.04, h - t - 0.03, d - 0.04, dark, 0, 0.03, -0.02);
      for (let i = 0; i < n; i++) box(g, w - 0.004, fh - 0.03, 0.02, wm, 0, 0.03 + i * fh, d / 2 - 0.01);
      return solid(g, w, d);
    }
    box(g, w, h, d, wm);
    const n = Math.max(1, Math.round(h / 0.25));
    for (let i = 1; i < n; i++) box(g, w - 0.02, 0.004, 0.002, mat(0xcfcac0), 0, (h * i) / n, d / 2 + 0.001, false);
    for (let i = 0; i < n; i++) box(g, 0.06, 0.012, 0.015, metal(), 0, (h * (i + 0.5)) / n, d / 2 + 0.006, false);
    return solid(g, w, d);
  },
  wardrobe({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.5 });
    box(g, w, h, d, wm);
    const doors = Math.max(1, Math.round(w / 0.5));
    for (let i = 1; i < doors; i++) box(g, 0.004, h - 0.12, 0.003, mat(0xcfcac0), -w / 2 + (w * i) / doors, 0.1, d / 2 + 0.001, false);
    box(g, w - 0.02, 0.08, 0.003, mat(0xe2ded6), 0, 0.01, d / 2 + 0.001, false);
    for (let i = 0; i < doors; i++) box(g, 0.012, 0.16, 0.02, metal(), -w / 2 + (w * (i + (i % 2 ? 0.12 : 0.88))) / doors, h * 0.52, d / 2 + 0.01, false);
    return solid(g, w, d);
  },
  bookcase({ w, d, h, color, doors }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.55 });
    for (const s of [-1, 1]) box(g, 0.018, h, d, wm, s * (w / 2 - 0.009), 0, 0);
    box(g, w, 0.018, d, wm, 0, h - 0.018, 0); box(g, w, 0.06, d, wm, 0, 0, 0);
    box(g, w, h, 0.005, mat(0xe8e5de), 0, 0, -d / 2 + 0.003);
    const cols = [0x2e4a62, 0xb5412f, 0xd9b46a, 0x5f7f5a, 0x8a6f9e, 0xe6dfd2, 0x3b3b3b, 0xc76b4a];
    let seed = Math.round(w * 1000 + h * 100); const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    const shelves = []; if (doors) shelves.push(...[0.06, 0.4, 0.72, 1.03, 1.36].map((y) => (y * h) / 2.02)); else for (let y = 0.06; y < h - 0.2; y += 0.36) shelves.push(y);
    shelves.forEach((y0, i) => {
      if (i > 0) box(g, w - 0.036, 0.018, d - 0.01, wm, 0, y0 - 0.018, 0.003);
      if (doors && i !== 3) return;
      let x = -w / 2 + 0.03; const end = doors ? -w * 0.06 : i % 2 ? w * 0.1 : w / 2 - 0.05;
      while (x < end) { const bw = 0.025 + rnd() * 0.03, bh = 0.2 + rnd() * 0.1; box(g, bw, bh, d * 0.7, mat(cols[Math.floor(rnd() * cols.length)], { roughness: 0.8 }), x + bw / 2, y0, 0.01, false); x += bw + 0.003; }
    });
    if (doors) {                                                           // framed doors: panel below, glass above
      const y0 = 0.09, y1 = h * 0.5, y2 = h - 0.01, f = 0.055, glass = new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.2, roughness: 0.05, depthWrite: false }), dw = w / 2 - 0.004, z = d / 2 + 0.009;
      for (const y of [1.59, 1.79]) box(g, w - 0.04, 0.006, d - 0.04, mat(0xd3e2de, { transparent: true, opacity: 0.5, roughness: 0.1 }), 0, (y * h) / 2.02, 0, false);
      for (const [u, y, r, q, c] of [[-0.19, 1.796, 0.06, 0.12, 0xd9b3a4], [0.24, 1.796, 0.05, 0.1, 0x8a5a3c], [0.12, 2.02, 0.045, 0.08, 0x5d5a55], [0.28, 2.02, 0.05, 0.08, 0x8d8a78]]) cyl(g, r, r * 0.85, q, mat(c, { roughness: 0.8 }), u * (w / 0.8), (y * h) / 2.02, 0, 18);
      for (const s of [-1, 1]) {
        const x = (s * w) / 4;
        for (const u of [-1, 1]) box(g, f, y2 - y0, 0.018, wm, x + u * (dw / 2 - f / 2), y0, z);
        for (const y of [y0, y1, y2 - f]) box(g, dw - 2 * f, f, 0.018, wm, x, y, z);
        box(g, dw - 2 * f, y1 - y0 - f, 0.008, wm, x, y0 + f, z - 0.004); box(g, dw - 2 * f, y2 - y1 - 2 * f, 0.004, glass, x, y1 + f, z, false);
        cyl(g, 0.011, 0.009, 0.02, wm, s * 0.028, y1 + 0.02, z + 0.018, 10).rotation.x = Math.PI / 2;
      }
    }
    return solid(g, w, d);
  },
  cubeShelf({ w, d, h, color, cols = 2, rows = 2 }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.5 }), tk = 0.038;
    for (let i = 0; i <= cols; i++) box(g, tk, h, d, wm, -w / 2 + tk / 2 + ((w - tk) * i) / cols, 0, 0);
    for (let j = 0; j <= rows; j++) box(g, w, tk, d, wm, 0, ((h - tk) * j) / rows, 0);
    const fill = [0xd6cbb8, 0x3b3b3b, 0x7d8a99, 0xb79f86];
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if ((i + j) % 2 === 0) {
      const cw = (w - tk) / cols - tk, ch = (h - tk) / rows - tk;
      box(g, cw * 0.9, ch * 0.85, d * 0.85, mat(fill[(i + 2 * j) % 4], { roughness: 0.9 }), -w / 2 + tk + cw / 2 + ((w - tk) * i) / cols, tk + ((h - tk) * j) / rows, 0, false);
    }
    return solid(g, w, d);
  },
  wallShelving({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.45 }), mt = mat(color, { metalness: 0.3, roughness: 0.4 });
    const posts = Math.max(2, Math.round(w / 0.6) + 1);
    for (let i = 0; i < posts; i++) box(g, 0.025, h - 0.02, 0.02, mt, -w / 2 + 0.01 + ((w - 0.02) * i) / (posts - 1), 0.01, -d / 2 + 0.01);
    box(g, w, 0.02, d, wm, 0, h - 0.11, 0);
    box(g, w / 2 - 0.02, 0.02, d, wm, -w / 4, h * 0.8, 0);
    for (const y of [0.25, 0.6, 0.95, 1.3].filter((y) => y < h * 0.75)) box(g, w / 2 - 0.08, 0.12, d - 0.1, mat([0xd6cbb8, 0x7d8a99, 0x3b3b3b, 0xb79f86][Math.round(y * 3) % 4]), -w / 4, y + 0.02, 0.01, false);
    cyl(g, 0.012, 0.012, w / 2 - 0.04, mt, w / 4, h * 0.77, 0).rotation.z = Math.PI / 2;
    const cols = [0x2f3b4c, 0x9aa7b0, 0xc9b79c, 0x5b6b5d, 0xe6e1d6, 0x7a3f36, 0x30302f];
    for (let i = 0, n = Math.floor((w / 2 - 0.08) / 0.045); i < n; i++) { const len = 0.55 + ((i * 37) % 5) * 0.12; box(g, 0.035, len, d * 0.85, mat(cols[i % cols.length], { roughness: 0.95 }), 0.04 + i * 0.045, h * 0.77 - len, 0, false); }
    return solid(g, w, d);
  },
  desk({ w, d, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.5 });
    box(g, w, 0.03, d, wm, 0, 0.72, 0);
    box(g, Math.min(0.35, w * 0.33), 0.72, d - 0.02, wm, w / 2 - Math.min(0.35, w * 0.33) / 2, 0, 0);
    box(g, 0.025, 0.72, d - 0.02, wm, -w / 2 + 0.0125, 0, 0);
    box(g, 0.32, 0.015, 0.22, mat(0x9ea3a8, { metalness: 0.5, roughness: 0.4 }), -w * 0.12, 0.75, 0.05, false);
    const scr = box(g, 0.32, 0.21, 0.01, mat(0x1b1e22, { emissive: 0x2c3e50, emissiveIntensity: 0.4, roughness: 0.2 }), -w * 0.12, 0.765, -0.06, false); scr.rotation.x = -0.25;
    return solid(g, w, d);
  },
  officeChair() {
    const g = new THREE.Group(), k = mat(C.black, { roughness: 0.6 });
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; box(g, 0.3, 0.03, 0.04, k, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15).rotation.y = -a; cyl(g, 0.025, 0.025, 0.05, k, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 8); }
    cyl(g, 0.025, 0.03, 0.34, mat(0x555555, { metalness: 0.5, roughness: 0.3 }), 0, 0.09, 0);
    rbox(g, 0.48, 0.08, 0.47, 0.03, k, 0, 0.43, 0.02);
    rbox(g, 0.46, 0.55, 0.04, 0.02, mat(0x2b2b2b, { roughness: 0.9 }), 0, 0.58, -0.22).rotation.x = -0.1;
    return soft(g);
  },
  sofa({ w, d, h, color }) {
    const g = new THREE.Group(), f = mat(color, { roughness: 0.97 }), fl = mat(new THREE.Color(color).multiplyScalar(1.08).getHex(), { roughness: 0.97 });
    for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) for (const z of [-d / 2 + 0.08, d / 2 - 0.08]) cyl(g, 0.015, 0.015, 0.11, metal(), x, 0, z, 8);
    rbox(g, w, 0.22, d, 0.05, f, 0, 0.11, 0);
    rbox(g, w, h - 0.22, 0.2, 0.07, f, 0, 0.22, -d / 2 + 0.1);
    for (const s of [-1, 1]) rbox(g, 0.16, 0.3, d, 0.06, f, s * (w / 2 - 0.08), 0.25, 0);
    const seats = Math.max(1, Math.round((w - 0.32) / 0.7)), sw = (w - 0.34) / seats;
    for (let i = 0; i < seats; i++) rbox(g, sw - 0.02, 0.12, d - 0.26, 0.05, fl, -w / 2 + 0.17 + sw * (i + 0.5), 0.31, 0.1);
    rbox(g, 0.42, 0.36, 0.13, 0.06, mat(0xc9a06a, { roughness: 1 }), -w / 4, 0.42, -d / 2 + 0.26).rotation.x = -0.2;
    return solid(g, w, d);
  },
  // oval or round table on turned legs; w is the long side
  ovalTable({ w, d, h, color }) {
    const g = new THREE.Group(), m = mat(color, { roughness: 0.35 }), m2 = mat(new THREE.Color(color).multiplyScalar(0.8).getHex(), { roughness: 0.45 }), r = d / 2, L = Math.max(0, w / 2 - r);
    const ring = (q) => { const sh = new THREE.Shape(); sh.absarc(L, 0, q, -Math.PI / 2, Math.PI / 2, false); sh.absarc(-L, 0, q, Math.PI / 2, (3 * Math.PI) / 2, false); return sh; };
    const slab = (q, t, y, mm) => { const e = add(g, new THREE.ExtrudeGeometry(ring(q), { depth: t, bevelEnabled: false, curveSegments: 20 }), mm, 0, y, 0); e.rotation.x = -Math.PI / 2; return e; };
    slab(r, 0.022, h - 0.022, m); slab(r - 0.045, 0.066, h - 0.088, m2);
    const lx = L + r * 0.66, lz = r * 0.66;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(g, 0.062, 0.09, 0.062, m2, sx * lx, h - 0.112, sz * lz); cyl(g, 0.028, 0.024, 0.05, m2, sx * lx, h - 0.17, sz * lz, 12); cyl(g, 0.03, 0.017, h - 0.2, m, sx * lx, 0.03, sz * lz, 12); cyl(g, 0.017, 0.012, 0.03, m2, sx * lx, 0, sz * lz, 10); }
    return solid(g, w, d);
  },
  // wooden chair with a spindle back and a fleece on the seat; the back is at -z
  spindleChair({ h = 0.86, color, pad }) {
    const g = new THREE.Group(), m = mat(color, { roughness: 0.4 }), V = (x, y, z) => new THREE.Vector3(x, y, z);
    const seat = cyl(g, 0.232, 0.215, 0.036, m, 0, 0.405, 0.005, 26); seat.scale.z = 0.95;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) turned(g, 0.021, V(sx * 0.14, 0.41, sz * 0.13), V(sx * 0.2, 0, sz * 0.195), m);
    for (const sx of [-1, 1]) turned(g, 0.013, V(sx * 0.175, 0.17, -0.17), V(sx * 0.175, 0.17, 0.17), m); turned(g, 0.013, V(-0.175, 0.17, 0), V(0.175, 0.17, 0), m);
    for (const s of [-1, 1]) turned(g, 0.017, V(s * 0.17, 0.435, -0.165), V(s * 0.215, h - 0.045, -0.226), m);
    for (const u of [-0.6, -0.2, 0.2, 0.6]) turned(g, 0.0085, V(u * 0.18, 0.435, -0.2), V(u * 0.215, h - 0.05, -0.262 + 0.045 * u * u), m);
    const c = new THREE.Shape(); c.moveTo(-0.238, -0.03);
    c.bezierCurveTo(-0.24, -0.002, -0.215, -0.004, -0.19, -0.018); c.bezierCurveTo(-0.14, -0.034, -0.09, 0, 0, 0); c.bezierCurveTo(0.09, 0, 0.14, -0.034, 0.19, -0.018); c.bezierCurveTo(0.215, -0.004, 0.24, -0.002, 0.238, -0.03);
    c.bezierCurveTo(0.235, -0.058, 0.2, -0.054, 0.15, -0.058); c.bezierCurveTo(0.08, -0.066, -0.08, -0.066, -0.15, -0.058); c.bezierCurveTo(-0.2, -0.054, -0.235, -0.058, -0.238, -0.03);
    const rail = new THREE.ExtrudeGeometry(c, { depth: 0.022, bevelEnabled: false, curveSegments: 8 }), rp = rail.attributes.position;
    for (let i = 0; i < rp.count; i++) rp.setZ(i, rp.getZ(i) + 0.8 * rp.getX(i) ** 2);
    rail.computeVertexNormals(); add(g, rail, m, 0, h, -0.273);
    if (pad) fleece(g, 0.215, 0.032, 0.205, pad, 0, 0.452, 0.02);
    return solid(g, 0.46, 0.46);
  },
  bench({ w, d, h, color }) {
    const g = new THREE.Group(), f = mat(color, { roughness: 0.85 }), k = mat(C.black, { roughness: 0.5 }), leg = Math.min(0.17, h * 0.36);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, 0.018, 0.012, leg, k, sx * (w / 2 - 0.06), 0, sz * (d / 2 - 0.05), 10);
    rbox(g, w - 0.02, h - leg - 0.07, d - 0.02, 0.02, f, 0, leg, 0); rbox(g, w, 0.09, d, 0.035, mat(new THREE.Color(color).multiplyScalar(1.18).getHex(), { roughness: 0.85 }), 0, h - 0.085, 0);
    for (let i = 0, n = Math.max(2, Math.round(w / 0.22)); i < n; i++) for (const z of [-d / 5, d / 5]) cyl(g, 0.012, 0.012, 0.004, f, -w / 2 + (w * (i + 0.5)) / n, h + 0.003, z, 8);
    return solid(g, w, d);
  },
  sideboard({ w, d, h, color }) {
    const g = new THREE.Group(), m = mat(color, { roughness: 0.7 }), line = mat(new THREE.Color(color).multiplyScalar(0.72).getHex());
    box(g, w, h - 0.09, d - 0.018, m, 0, 0.09, -0.009); for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.05, 0.09, 0.05, m, sx * (w / 2 - 0.025), 0, sz * (d / 2 - 0.034));
    for (const s of [-1, 1]) { box(g, w / 2 - 0.004, h - 0.12, 0.018, m, (s * w) / 4, 0.105, d / 2 - 0.009); box(g, w / 2 - 0.13, h - 0.25, 0.002, mat(new THREE.Color(color).multiplyScalar(0.93).getHex(), { roughness: 0.75 }), (s * w) / 4, 0.17, d / 2 + 0.001, false); cyl(g, 0.012, 0.012, 0.02, line, s * 0.045, h * 0.62, d / 2 + 0.01, 10).rotation.x = Math.PI / 2; }
    return solid(g, w, d);
  },
  // three tiers on castors; things: a kettle, a coffee maker and packets on it
  trolley({ w, d, h, color, things }) {
    const g = new THREE.Group(), k = mat(color, { roughness: 0.6, metalness: 0.2 });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { box(g, 0.018, h - 0.06, 0.018, k, sx * (w / 2 - 0.01), 0.06, sz * (d / 2 - 0.01)); cyl(g, 0.028, 0.028, 0.02, k, sx * (w / 2 - 0.02), 0.018, sz * (d / 2 - 0.02), 12).rotation.x = Math.PI / 2; }
    for (const y of [0.1, 0.44, h - 0.1]) { box(g, w - 0.02, 0.008, d - 0.02, k, 0, y, 0); for (const s of [-1, 1]) { box(g, w - 0.02, 0.05, 0.008, k, 0, y, s * (d / 2 - 0.01)); box(g, 0.008, 0.05, d - 0.02, k, s * (w / 2 - 0.01), y, 0); } }
    for (const s of [-1, 1]) box(g, 0.018, 0.018, d - 0.02, k, s * (w / 2 - 0.01), h - 0.018, 0);
    if (things) {
      const st = mat(0xb4b6b6, { metalness: 0.3, roughness: 0.35 }), bl = mat(0x1c1c1e, { roughness: 0.5 }), t = h - 0.092;
      cyl(g, 0.062, 0.08, 0.17, st, -w / 2 + 0.13, t, 0.02, 18); box(g, 0.02, 0.13, 0.05, bl, -w / 2 + 0.13, t + 0.03, -0.09, false);
      box(g, 0.17, 0.3, 0.2, st, w / 2 - 0.13, t, 0); box(g, 0.175, 0.03, 0.205, bl, w / 2 - 0.13, t + 0.28, 0, false);
      [[0xb23a34, 0.12, 0.2], [0x2f4a78, 0.1, 0.17], [0x7a3b2c, 0.11, 0.14], [0xd9c9a4, 0.08, 0.2]].forEach(([c, bw, bh], i) => box(g, bw, bh, 0.12, mat(c, { roughness: 0.9 }), -w / 2 + 0.09 + i * 0.105, 0.45, 0, false));
      [0x23301f, 0x3a1f1c, 0x5b4632, 0x1d2226].forEach((c, i) => cyl(g, 0.034, 0.036, 0.25, mat(c, { roughness: 0.3 }), -w / 2 + 0.08 + i * 0.1, 0.11, (i % 2) * 0.06 - 0.03, 12));
    }
    return solid(g, w, d);
  },
  // folds down at the back; no armrests, wooden legs
  sofaBed({ w, d, h, color, pad, flip }) {
    const g = new THREE.Group(), f = mat(color, { roughness: 0.97 }), fl = mat(new THREE.Color(color).multiplyScalar(1.07).getHex(), { roughness: 0.97 }), leg = mat(C.oak, { roughness: 0.6 }), n = Math.max(2, Math.round(w / 0.85)), cw = (w - 0.01 * (n - 1)) / n;
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [-d / 2 + 0.22, d / 2 - 0.1]) cyl(g, 0.022, 0.015, 0.2, leg, x, 0, z, 10);
    box(g, w - 0.08, 0.05, d - 0.2, leg, 0, 0.17, 0.05);
    for (let i = 0; i < n; i++) {
      const x = -w / 2 + cw / 2 + i * (cw + 0.01); rbox(g, cw, 0.18, d - 0.2, 0.05, fl, x, 0.22, 0.1);
      const b = rbox(g, cw, h - 0.36, 0.17, 0.06, f, x, 0.36, -d / 2 + 0.16); b.rotation.x = -0.16;
    }
    rbox(g, 0.42, 0.34, 0.13, 0.06, mat(pad || 0xc9a06a, { roughness: 1 }), ((flip ? 1 : -1) * w) / 3, 0.4, -d / 2 + 0.34).rotation.x = -0.25;
    return solid(g, w, d);
  },
  lackTable({ w, d, h, color, bare }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.45 }), lw = 0.05;
    box(g, w, 0.05, d, wm, 0, h - 0.05, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, lw, h - 0.05, lw, wm, sx * (w / 2 - lw / 2), 0, sz * (d / 2 - lw / 2));
    if (!bare) { box(g, w - 2 * lw, 0.02, d - 0.04, wm, 0, 0.1, 0); box(g, 0.22, 0.03, 0.16, mat(0x2e4a62), -w * 0.2, h, 0.05, false); }
    return solid(g, w, d);
  },
  tvBench({ w, d, h, color, tv }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.45 }), tw = tv || Math.min(1.1, w);
    box(g, w, 0.05, d, wm, 0, h - 0.05, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.04, h - 0.05, 0.04, wm, sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02));
    box(g, w - 0.08, 0.02, d - 0.04, wm, 0, 0.1, 0);
    if (tv) for (const s of [-1, 1]) { const ft = box(g, 0.34, 0.012, 0.02, metal(), s * tw * 0.24, h + 0.012, 0.09, false); ft.rotation.y = s * 0.45; } else box(g, 0.24, 0.015, 0.16, mat(0x1d1d1d), 0, h, 0, false);
    box(g, 0.04, 0.08, 0.03, mat(0x1d1d1d), 0, h + 0.01, tv ? 0.09 : -0.02, false);
    box(g, tw, tw * 0.575, 0.035, mat(0x101215, { roughness: 0.25, emissive: 0x0b1620, emissiveIntensity: tv ? 0.15 : 0.5 }), 0, h + 0.07, tv ? 0.09 : -0.02);
    return solid(g, w, d);
  },
  diningSet({ w, d, color, chairColor = 0xb5412f }) {
    const g = new THREE.Group(), k = mat(0x3a3a3a, { roughness: 0.5, metalness: 0.3 });
    const tw = w - 0.04, td = Math.max(0.6, d - 0.9);
    box(g, tw, 0.03, td, mat(color, { roughness: 0.6 }), 0, 0.72, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.04, 0.72, 0.04, k, sx * (tw / 2 - 0.06), 0, sz * (td / 2 - 0.06));
    const per = Math.max(1, Math.round(tw / 0.65));
    for (let i = 0; i < per; i++) {
      const x = -tw / 2 + (tw * (i + 0.5)) / per;
      for (const [z, r] of [[-td / 2 - 0.18, 0], [td / 2 + 0.18, Math.PI]]) {
        const c = new THREE.Group(), cm = mat(chairColor, { roughness: 0.5 });
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(c, 0.011, 0.011, 0.45, k, sx * 0.19, 0, sz * 0.18, 8);
        rbox(c, 0.46, 0.05, 0.44, 0.02, cm, 0, 0.44, 0.01);
        rbox(c, 0.45, 0.34, 0.04, 0.02, cm, 0, 0.5, -0.21).rotation.x = -0.12;
        c.position.set(x, 0, z); c.rotation.y = r; g.add(c);
      }
    }
    g.userData.colliders = [[-w / 2, -d / 2, w / 2, d / 2]];
    return g;
  },
  balconySet({ w, d, color }) {
    const g = new THREE.Group(), k = mat(color, { roughness: 0.6, metalness: 0.3 });
    cyl(g, 0.21, 0.21, 0.02, k, 0, 0.6, 0, 20); cyl(g, 0.015, 0.015, 0.6, k, 0, 0, 0);
    for (const s of [-1, 1]) {
      const x = s * (w / 2 - 0.3);
      box(g, 0.56, 0.04, 0.55, k, x, 0.42, 0); box(g, 0.56, 0.45, 0.03, k, x, 0.45, -0.26);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.025, 0.42, 0.025, k, x + sx * 0.26, 0, sz * 0.25);
      rbox(g, 0.5, 0.06, 0.48, 0.02, mat(0xd8cdb8, { roughness: 1 }), x, 0.46, 0.02);
    }
    return solid(g, w, d);
  },
  shoeBench({ w, d, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.5 });
    box(g, w, 0.03, d, wm, 0, 0.47, 0);
    for (const s of [-1, 1]) box(g, 0.04, 0.47, d, wm, s * (w / 2 - 0.02), 0, 0);
    const sc = [0x2b2b2b, 0xe9e5dc, 0x7b5a40, 0x2c4a6b, 0xb5412f];
    for (let i = 0, n = Math.floor((w - 0.1) / 0.2); i < n; i++) box(g, 0.1, 0.09, d * 0.8, mat(sc[i % 5]), -w / 2 + 0.15 + i * 0.2, i % 2 ? 0.31 : 0.13, 0, false);
    return solid(g, w, d);
  },
  hatRack({ w, d, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.5 }), elev = -0.02;
    for (const s of [-1, 1]) box(g, 0.03, 0.25, d, wm, s * (w / 2 - 0.02), elev + 0.02, 0);
    for (const z of [-0.08, 0.06]) cyl(g, 0.009, 0.009, w - 0.04, metal(), 0, elev + 0.25, z, 8).rotation.z = Math.PI / 2;
    [0x2f3b4c, 0x7a3f36, 0xc9b79c].forEach((c, i) => rbox(g, 0.32, 0.85, 0.12, 0.05, mat(c, { roughness: 1 }), -w / 3 + i * (w / 3), elev - 0.75, -0.04));
    return soft(g);
  },
  curtain({ w, h, color }) {
    const g = new THREE.Group(), Ht = h;
    box(g, w + 0.03, 0.03, 0.05, mat(0xffffff, { roughness: 0.4 }), 0, Ht - 0.03, 0, false);
    const folds = Math.max(4, Math.round(w / 0.1)), geo = new THREE.PlaneGeometry(w, Ht - 0.1, folds * 4, 1), pos = geo.attributes.position;
    for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(((pos.getX(k) + w / 2) / w) * folds * Math.PI * 2) * 0.035);
    geo.computeVertexNormals();
    const m = add(g, geo, mat(color, { roughness: 1, side: THREE.DoubleSide }), 0, (Ht - 0.1) / 2 + 0.02, 0);
    m.castShadow = true;
    return soft(g);
  },
  rug({ w, d, color }) { const g = new THREE.Group(); box(g, w, 0.012, d, mat(color, { roughness: 1 }), 0, 0.002, 0, false); g.userData.decor = true; return soft(g); },
  plant({ w, h }) {
    const g = new THREE.Group(), s = Math.max(0.4, h / 1.3);
    cyl(g, w * 0.44, w * 0.33, 0.32 * s, mat(0xd9d2c5, { roughness: 0.8 }), 0, 0, 0);
    for (let i = 0; i < 7; i++) { const a = i * 0.9, hh = (0.6 + (i % 3) * 0.25) * s; add(g, new THREE.SphereGeometry(0.16 * s, 8, 6), mat(i % 2 ? 0x4f7a4a : 0x6b9461, { roughness: 1 }), Math.cos(a) * 0.12 * s, 0.32 * s + hh, Math.sin(a) * 0.12 * s).scale.set(1, 1.6, 0.6); }
    return solid(g, w * 0.9, w * 0.9);
  },
  // ---- lamps: userData.lightAt = local light position; userData.glow = emissive materials
  pendant({ w, color }) {
    const g = new THREE.Group(), drop = 0.65, r = w / 2;
    cyl(g, 0.05, 0.05, 0.02, mat(0xffffff), 0, -0.02, 0);
    cyl(g, 0.004, 0.004, drop - 0.2, mat(0x222222), 0, -drop + 0.2, 0, 6);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.35, r, 0.2, 24, 1, true), mat(color, { roughness: 0.5, metalness: 0.4, side: THREE.DoubleSide }));
    shade.position.y = -drop + 0.1; g.add(shade);
    const bulb = add(g, new THREE.SphereGeometry(0.05, 12, 8), new THREE.MeshStandardMaterial({ color: 0xfff6e8, emissive: 0xffffff, emissiveIntensity: 0 }), 0, -drop + 0.04, 0, false);
    g.userData.glow = [bulb.material]; g.userData.lightAt = [0, -drop - 0.02, 0];
    return soft(g);
  },
  spotBar({ w, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.4 });
    box(g, w, 0.03, 0.06, wm, 0, -0.03, 0);
    const glows = [];
    for (let i = 0; i < 4; i++) {
      const x = -w / 2 + 0.08 + ((w - 0.16) * i) / 3;
      cyl(g, 0.035, 0.035, 0.08, wm, x, -0.12, 0);
      const lens = add(g, new THREE.CylinderGeometry(0.028, 0.028, 0.005, 16), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0 }), x, -0.125, 0, false);
      glows.push(lens.material);
    }
    g.userData.glow = glows; g.userData.lightAt = [0, -0.2, 0];
    return soft(g);
  },
  ceilingDisc({ w }) {
    const g = new THREE.Group();
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 });
    const disc = add(g, new THREE.CylinderGeometry(w / 2, w / 2 - 0.02, 0.07, 32), m, 0, -0.035, 0, false);
    g.userData.glow = [disc.material]; g.userData.lightAt = [0, -0.15, 0];
    return soft(g);
  },
  uplighter({ h, color }) {
    const g = new THREE.Group(), k = mat(color);
    cyl(g, 0.12, 0.12, 0.02, k, 0, 0, 0);
    cyl(g, 0.01, 0.01, h - 0.22, k, 0, 0.02, 0);
    const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.06, 0.2, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.9, side: THREE.DoubleSide, transparent: true, opacity: 0.92 }));
    bowl.position.y = h - 0.1; g.add(bowl);
    g.userData.glow = [bowl.material]; g.userData.lightAt = [0, h + 0.05, 0];
    g.userData.colliders = [[-0.12, -0.12, 0.12, 0.12]];
    return g;
  },
  floorLamp({ w, h, color }) {
    const g = new THREE.Group(), sh = Math.min(0.32, h * 0.22);
    cyl(g, w * 0.36, w * 0.36, 0.02, mat(color), 0, 0, 0, 20); cyl(g, 0.009, 0.009, h - sh * 0.4, mat(color), 0, 0.02, 0, 8);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.4, w / 2, sh, 28, 1, true), new THREE.MeshStandardMaterial({ color: 0xfffdf6, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, side: THREE.DoubleSide }));
    shade.position.y = h - sh / 2; g.add(shade);
    g.userData.glow = [shade.material]; g.userData.lightAt = [0, h - sh * 0.45, 0]; g.userData.colliders = [[-0.1, -0.1, 0.1, 0.1]];
    return g;
  },
  // a pot with a plant and a bent branch that carries a small woven shade
  branchLamp({ h, color }) {
    const g = new THREE.Group(), brass = mat(0xb0873c, { metalness: 0.55, roughness: 0.35 }), bark = mat(0x6e4a30, { roughness: 1 });
    cyl(g, 0.085, 0.05, 0.13, brass, 0, 0, 0, 18); cyl(g, 0.09, 0.09, 0.015, brass, 0, 0.125, 0, 18);
    const pts = [[0, 0.12], [0.03, h * 0.35], [-0.02, h * 0.6], [0.02, h * 0.82], [-0.03, h * 0.97], [-0.11, h - 0.012]].map(([x, y]) => new THREE.Vector3(x, y, 0));
    add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.014, 7), bark, 0, 0, 0);
    for (let i = 0; i < 7; i++) { const a = i * 0.95, l = add(g, new THREE.SphereGeometry(0.055, 8, 6), mat(i % 2 ? 0x5d8a45 : 0x7da65a, { roughness: 1 }), Math.cos(a) * 0.09, 0.2 + (i % 3) * 0.05, Math.sin(a) * 0.09); l.scale.set(1.3, 0.35, 0.8); l.rotation.z = 0.5; }
    const y = h - 0.54; cyl(g, 0.004, 0.004, 0.34, mat(0x8a7a5c), -0.11, y + 0.19, 0, 6);
    const shade = add(g, new THREE.CylinderGeometry(0.066, 0.072, 0.19, 24, 1, true), weaveMat(), -0.11, y + 0.095, 0, false);
    g.userData.glow = [shade.material]; g.userData.lightAt = [-0.11, y + 0.08, 0];
    return soft(g);
  },
  // a twig on the wall with small lights along it
  twigLight({ w, h, color }) {
    const g = new THREE.Group(), bark = mat(color, { roughness: 1 }), glow = new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffffff, emissiveIntensity: 0 }), V = (x, y) => new THREE.Vector3(x * w, y * h, 0.03);
    const twig = (r, ...p) => add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(p), 14, r, 6), bark, 0, 0, 0);
    twig(0.011, V(0.1, 0), V(-0.05, 0.3), V(0.08, 0.6), V(0, 1)); twig(0.006, V(0.05, 0.55), V(0.3, 0.8), V(0.5, 0.92)); twig(0.006, V(-0.03, 0.28), V(-0.3, 0.5), V(-0.5, 0.58));
    for (const [x, y] of [[0.06, 0.12], [-0.03, 0.34], [0.07, 0.55], [0.03, 0.78], [0, 0.98], [0.3, 0.8], [0.48, 0.92], [-0.28, 0.49]]) add(g, new THREE.SphereGeometry(0.009, 8, 6), glow, x * w, y * h, 0.045, false);
    g.userData.glow = [glow]; g.userData.lightAt = [0, h * 0.55, 0.12];
    return soft(g);
  },
  // glass vase with dried flowers and a small potted conifer next to it
  vase({ w, h }) {
    const g = new THREE.Group(), stem = mat(0x6d7f4c, { roughness: 1 }), glass = new THREE.MeshStandardMaterial({ color: 0xdfeae6, transparent: true, opacity: 0.4, roughness: 0.1, depthWrite: false }), x0 = w * 0.2, x1 = -w * 0.24;
    cyl(g, 0.018, 0.045, h * 0.42, glass, x0, 0, 0, 18);
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4, t = 0.35 + (i % 4) * 0.2, red = i % 3 === 0, tip = new THREE.Vector3(x0 + Math.cos(a) * 0.1 * t, h * (0.62 + 0.28 * ((i * 7) % 5) / 5), Math.sin(a) * 0.1 * t);
      add(g, new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(x0, 0.01, 0), new THREE.Vector3(x0, h * 0.42, 0), tip]), 8, 0.0016, 4), stem, 0, 0, 0, false);
      for (let k = 0; k < (red ? 1 : 4); k++) add(g, new THREE.SphereGeometry(red ? 0.016 : 0.007, 7, 5), mat(red ? 0x9b3148 : 0xefe9dc, { roughness: 1 }), tip.x + (red ? 0 : Math.cos(k * 1.7) * 0.016), tip.y + (red ? 0 : (k % 2) * 0.014), tip.z + (red ? 0 : Math.sin(k * 1.7) * 0.016), false);
    }
    cyl(g, 0.055, 0.045, h * 0.37, mat(0x2f4468, { roughness: 0.6 }), x1, 0, 0, 16);
    for (let i = 0; i < 6; i++) { const c = add(g, new THREE.ConeGeometry(0.075 - i * 0.01, h * 0.17, 9), mat(0x35603a, { roughness: 1 }), x1, h * (0.43 + i * 0.09), 0); c.rotation.y = i; }
    return soft(g);
  },
  ceilingSpot({ w, h }) {
    const g = new THREE.Group(); cyl(g, w / 2, w / 2, h, mat(0xfafafa, { roughness: 0.4 }), 0, -h, 0, 24);
    const lens = add(g, new THREE.CylinderGeometry(w * 0.38, w * 0.38, 0.004, 20), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0 }), 0, -h - 0.001, 0, false);
    g.userData.glow = [lens.material]; g.userData.lightAt = [0, -h - 0.03, 0];
    return soft(g);
  },
  // light under the wall cabinets; the cabinets draw the lamps themselves
  workLight({ w }) { const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0 }); box(g, Math.max(0.1, w * 0.12), 0.004, 0.03, m, 0, -0.004, 0, false); g.userData.glow = [m]; g.userData.lightAt = [0, -0.12, 0.12]; return soft(g); },
  tableLamp({ w, h, color }) {
    const g = new THREE.Group();
    cyl(g, w * 0.3, w * 0.35, 0.03, mat(color), 0, 0, 0);
    cyl(g, 0.01, 0.01, h * 0.6, mat(color), 0, 0.03, 0);
    const shade = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.32, w / 2, h * 0.4, 24, 1, true), new THREE.MeshStandardMaterial({ color: 0xfff3dc, emissive: 0xffffff, emissiveIntensity: 0, roughness: 1, side: THREE.DoubleSide }));
    shade.position.y = h * 0.8; g.add(shade);
    g.userData.glow = [shade.material]; g.userData.lightAt = [0, h * 0.75, 0];
    return soft(g);
  },
  hub({ w, h }) { const g = new THREE.Group(); cyl(g, w / 2, w / 2, h, mat(0xffffff, { roughness: 0.4 }), 0, 0, 0, 20); return soft(g); },
  smokeAlarm({ w }) {
    const g = new THREE.Group(); cyl(g, w / 2, w / 2, 0.04, mat(0xffffff, { roughness: 0.5 }), 0, -0.04, 0, 20);
    cyl(g, 0.006, 0.006, 0.004, mat(0xff3020, { emissive: 0xff2010, emissiveIntensity: 0.8 }), 0.02, -0.044, 0, 8);
    return soft(g);
  },
  // ---- fixtures
  // A kitchen wall described from left to right, seen from the room: mods = [{ w, b, u }]. b: cab, cooker, dw (dishwasher), sink, none;
  // u (wall cabinet): door, hood, micro, none. The wall cabinets reach up to h, with small doors at the top when they are tall;
  // end: 1 or -1 puts tiles on the side wall there too.
  kitchenWall({ w, d, h: top, color, mods, end = 0, flip }) {
    if (flip) { mods = mods.map((m) => ({ ...m, hinge: m.hinge === 'r' ? 'l' : 'r' })).reverse(); end = -end; }
    const g = new THREE.Group(), k = w / mods.reduce((q, m) => q + m.w, 0), cab = mat(color, { roughness: 0.5 }), gap = mat(0xb9b3a6), dark = mat(0x3a3b3d, { roughness: 0.55 }), steel = mat(0xb4b6b6, { metalness: 0.3, roughness: 0.35 }), white = mat(0xf4f3ee, { roughness: 0.3 }), black = mat(0x0d0e10, { roughness: 0.12 });
    const zf = d / 2, uz = -d / 2 + 0.335, U0 = 1.41, J = top > 2.3 ? top - 0.23 : 0, grip = mat(0x98958e, { metalness: 0.15, roughness: 0.45 }), bar = (x, y, vertical, z) => { box(g, vertical ? 0.01 : 0.14, vertical ? 0.14 : 0.01, 0.007, grip, x, y, z + 0.028, false); for (const q of vertical ? [[0, 0], [0, 0.13]] : [[-0.065, 0], [0.065, 0]]) box(g, 0.01, 0.01, 0.028, grip, x + q[0], y + q[1], z + 0.012, false); };
    const front = (x, mw, y0, y1, z, m = cab) => box(g, mw - 0.005, y1 - y0 - 0.005, 0.018, m, x, y0 + 0.0025, z - 0.009);
    box(g, w, 0.13, d - 0.09, mat(0xd6d3cc, { roughness: 0.8 }), 0, 0, -0.045);                                        // plinth
    const upper = (x, mw, y0) => { if (J > y0 + 0.1) { front(x, mw, y0, J, uz); front(x, mw, J, top, uz); } else front(x, mw, y0, top, uz); };
    let x0 = -w / 2;
    for (const m of mods) {
      const mw = m.w * k, x = x0 + mw / 2, hs = m.hinge === 'r' ? -1 : 1, hx = x + hs * (mw / 2 - 0.045);
      if (m.b !== 'none') {
        if (m.b !== 'cooker') { box(g, mw, 0.73, d - 0.02, gap, x, 0.13, -0.01); box(g, mw, 0.04, d + 0.005, m.b === 'cab' ? dark : steel, x, 0.86, 0.002); }
        if (m.b === 'cab') { front(x, mw, 0.13, 0.86, zf + 0.008); bar(hx, 0.7, true, zf + 0.008); }
        if (m.b === 'sink') {
          front(x, mw, 0.13, 0.86, zf + 0.008); bar(hx, 0.7, true, zf + 0.008);
          box(g, mw * 0.66, 0.006, 0.36, mat(0x7f8589, { metalness: 0.6, roughness: 0.35 }), x, 0.899, 0.03, false);
          cyl(g, 0.013, 0.016, 0.2, steel, x, 0.9, -d / 2 + 0.09); const arc = add(g, new THREE.TorusGeometry(0.1, 0.011, 8, 16, Math.PI), steel, x, 1.1, -d / 2 + 0.19); arc.rotation.y = Math.PI / 2; cyl(g, 0.011, 0.011, 0.05, steel, x, 1.05, -d / 2 + 0.29, 8);
        }
        if (m.b === 'dw') { front(x, mw, 0.13, 0.74, zf + 0.01, white); front(x, mw, 0.74, 0.86, zf + 0.014, white); box(g, 0.13, 0.045, 0.004, black, x, 0.785, zf + 0.015, false); }
        if (m.b === 'cooker') {
          box(g, mw - 0.006, 0.88, d - 0.01, white, x, 0.01, 0); box(g, mw - 0.004, 0.012, d - 0.03, black, x, 0.89, -0.01);
          for (const [a, b, r] of [[-0.14, -0.13, 0.075], [0.14, -0.13, 0.095], [-0.14, 0.13, 0.095], [0.14, 0.13, 0.075]]) cyl(g, r, r, 0.003, mat(0x26282b), x + a, 0.902, b - 0.01, 20);
          box(g, mw - 0.012, 0.1, 0.02, white, x, 0.785, zf); for (let i = 0; i < 6; i++) { const kn = cyl(g, 0.02, 0.022, 0.024, mat(0xe9e7e0, { roughness: 0.4 }), x - 0.23 + i * 0.075 + (i > 2 ? 0.085 : 0), 0.835, zf + 0.022, 14); kn.rotation.x = Math.PI / 2; kn.position.y = 0.835; }
          box(g, mw - 0.03, 0.47, 0.022, black, x, 0.29, zf, true); box(g, mw - 0.14, 0.018, 0.03, white, x, 0.715, zf + 0.02, false); box(g, mw - 0.02, 0.2, 0.014, white, x, 0.05, zf + 0.002);
        }
      }
      if (m.u && m.u !== 'none') {
        const hh = top - U0;
        if (m.u !== 'hood') box(g, mw, hh, 0.31, gap, x, U0, -d / 2 + 0.155);
        if (m.u !== 'hood') cyl(g, 0.032, 0.032, 0.006, glowMat(0xfff0d8, 1.2), x, U0 - 0.006, -d / 2 + 0.13, 16);          // spotlight underneath
        if (m.u === 'door') { upper(x, mw, U0); bar(hx, U0 + 0.08, true, uz); }
        if (m.u === 'micro') {
          upper(x, mw, 1.94); bar(x - mw / 2 + 0.045, 2.02, true, uz); front(x, mw, 1.82, 1.94, uz); front(x, mw, U0, 1.82, uz + 0.012, white);
          box(g, mw * 0.5, 0.2, 0.004, black, x - mw * 0.1, U0 + 0.12, uz + 0.014, false); box(g, 0.05, 0.05, 0.004, black, x + mw * 0.32, U0 + 0.29, uz + 0.014, false); const kn = cyl(g, 0.016, 0.018, 0.02, white, x + mw * 0.32, U0 + 0.12, uz + 0.024, 12); kn.rotation.x = Math.PI / 2; kn.position.y = U0 + 0.14;
        }
        if (m.u === 'hood') {                                                                                       // a hood behind a flap that stands out at the bottom
          box(g, mw, top - 1.99, 0.31, gap, x, 1.99, -d / 2 + 0.155); upper(x, mw, 1.99); box(g, mw, 1.99 - U0 - 0.05, 0.28, gap, x, U0 + 0.05, -d / 2 + 0.14);
          const fl = new THREE.Group(); fl.position.set(x, 1.99, uz - 0.009); fl.rotation.x = -0.2; g.add(fl); box(fl, mw - 0.005, 0.57, 0.018, cab, 0, -0.575, 0); box(fl, 0.14, 0.012, 0.025, steel, 0, -0.52, 0.018, false);
          box(g, mw - 0.12, 0.008, 0.16, glowMat(0xf2f6ff, 1.1), x, U0 + 0.045, -d / 2 + 0.2, false);
        }
      }
      x0 += mw;
    }
    tilePanel(g, w, U0 - 0.9, 0, 0.9, -d / 2 + 0.006);
    if (end) { tilePanel(g, d - 0.01, U0 - 0.9, end * (w / 2 - 0.004), 0.9, 0, -end * Math.PI / 2); box(g, 0.01, U0 - 0.9, 0.012, white, end * (w / 2 - 0.006), 0.9, d / 2 - 0.004, false); }
    return solid(g, w, d);
  },
  kitchenRun({ w, d, color, sink, hob, flip }) {
    const g = new THREE.Group(), sx = flip ? -1 : 1, cab = mat(color, { roughness: 0.5 }), top = mat(0x8f8a83, { roughness: 0.4 });
    box(g, w, 0.86, d - 0.02, cab, 0, 0, -0.01); box(g, w + 0.02, 0.04, d, top, 0, 0.86, 0);
    box(g, w, 0.7, 0.35, cab, 0, 1.45, -d / 2 + 0.175);
    for (let x = -w / 2 + 0.6; x < w / 2 - 0.01; x += 0.6) { box(g, 0.003, 0.8, 0.002, mat(0xd9d5cc), x, 0.03, d / 2 - 0.02 + 0.001, false); box(g, 0.003, 0.66, 0.002, mat(0xd9d5cc), x, 1.47, -d / 2 + 0.351, false); }
    if (sink) { box(g, 0.5, 0.012, 0.4, mat(0xc0c4c8, { metalness: 0.7, roughness: 0.25 }), -sx * w * 0.25, 0.9, 0.02, false); cyl(g, 0.012, 0.012, 0.28, mat(0xc0c4c8, { metalness: 0.8, roughness: 0.2 }), -sx * w * 0.25, 0.9, -d / 2 + 0.1); }
    if (hob) {
      box(g, 0.58, 0.01, 0.52, mat(0x141414, { roughness: 0.2 }), sx * w * 0.22, 0.9, 0, false);
      for (const dx of [-0.13, 0.13]) for (const dz of [-0.11, 0.11]) cyl(g, 0.08, 0.08, 0.004, mat(0x333333), sx * w * 0.22 + dx, 0.91, dz, 16);
      box(g, 0.56, 0.5, 0.003, mat(0x4a4d50, { roughness: 0.15, metalness: 0.3 }), sx * w * 0.22, 0.25, d / 2 - 0.018, false);
    }
    return solid(g, w, d);
  },
  // split: height of the joint between freezer (below) and fridge
  fridge({ w, d, h, color, split }) { const g = new THREE.Group(), y = split || h * 0.6; box(g, w, h, d, mat(color, { roughness: 0.35 })); box(g, w - 0.01, 0.008, 0.004, mat(0x9d9d9b), 0, y, d / 2 + 0.001, false); if (split) for (const a of [y - 0.51, y + 0.015]) box(g, 0.025, 0.5, 0.03, mat(0xe6e5e0, { roughness: 0.4 }), w / 2 - 0.03, a, d / 2 + 0.014, false); else box(g, 0.02, 0.3, 0.03, metal(), w / 2 - 0.06, h * 0.65, d / 2 + 0.015, false); return solid(g, w, d); },
  tallCabinet({ w, d, h, color }) { const g = new THREE.Group(); box(g, w, h, d, mat(color, { roughness: 0.5 })); box(g, w - 0.02, 0.004, 0.003, mat(0xd9d5cc), 0, h * 0.45, d / 2 + 0.001, false); return solid(g, w, d); },
  toilet({ w, d }) {
    const g = new THREE.Group(), wm = mat(0xffffff, { roughness: 0.25 });
    box(g, w * 0.95, 0.38, 0.16, wm, 0, 0.4, -d / 2 + 0.08);
    rbox(g, w * 0.95, 0.4, d - 0.13, 0.12, wm, 0, 0, 0.065);
    return solid(g, w, d);
  },
  basin({ w, d }) {
    const g = new THREE.Group();
    box(g, w - 0.02, 0.45, d - 0.03, mat(0xd8d2c6), 0, 0.35, -0.01);
    box(g, w, 0.08, d, mat(0xffffff, { roughness: 0.25 }), 0, 0.8, 0);
    box(g, w * 0.85, 0.65, 0.02, mat(0xd3dde2, { metalness: 0.15, roughness: 0.08 }), 0, 1.1, -d / 2 + 0.01, false);
    return solid(g, w, d);
  },
  shower({ w, d }) {
    const g = new THREE.Group();
    box(g, w, 0.03, d, mat(0xe6e6e3), 0, 0, 0, false);
    const glass = new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.25, roughness: 0.05 });
    box(g, 0.008, 2.0, d, glass, w / 2, 0.03, 0, false).castShadow = false;
    cyl(g, 0.012, 0.012, 1.1, metal(), -w / 2 + 0.06, 1.0, -d / 2 + 0.06);
    cyl(g, 0.09, 0.09, 0.015, metal(), -w / 2 + 0.2, 2.05, -d / 2 + 0.2);
    g.userData.colliders = [[-w / 2, -d / 2, w / 2 + 0.01, d / 2]];
    return g;
  },
  washer({ w, d, h }) {
    const g = new THREE.Group(); box(g, w, h, d, mat(0xf3f3f3, { roughness: 0.3 }));
    cyl(g, 0.17, 0.17, 0.02, mat(0x9aa6ad, { metalness: 0.3, roughness: 0.2 }), 0, h * 0.42, d / 2, 20).rotation.x = Math.PI / 2;
    return solid(g, w, d);
  },
  washerTower({ w, d, h }) {
    const g = new THREE.Group(), e = h / 2;
    for (const y of [0, e + 0.01]) { box(g, w, e - 0.01, d, mat(0xf3f3f3, { roughness: 0.3 }), 0, y, 0); cyl(g, 0.17, 0.17, 0.02, mat(0x9aa6ad, { metalness: 0.3, roughness: 0.2 }), 0, y + e * 0.45, d / 2, 20).rotation.x = Math.PI / 2; }
    return solid(g, w, d);
  },
  // the two straight sides stand against walls at -x and +z, the rounded glass front faces the room
  cornerShower({ w, d }) {
    const g = new THREE.Group(), r = Math.min(w, d) * 0.62, pts = [[-w / 2, d / 2], [w / 2, d / 2]], n = 10;
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI / 2; pts.push([w / 2 - r + r * Math.cos(a), -d / 2 + r - r * Math.sin(a)]); }
    pts.push([-w / 2, -d / 2]);
    const sh = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
    const tray = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.05, bevelEnabled: false }), mat(0xf1f1ee, { roughness: 0.35 })); tray.rotation.x = -Math.PI / 2; tray.receiveShadow = true; g.add(tray);
    const glass = new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.22, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false });
    for (let i = 1; i + 1 < pts.length; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.01) continue; const p = new THREE.Mesh(new THREE.PlaneGeometry(L, 1.9), glass); p.position.set((x0 + x1) / 2, 1.0, (z0 + z1) / 2); p.rotation.y = -Math.atan2(z1 - z0, x1 - x0); g.add(p); }
    cyl(g, 0.012, 0.012, 1.1, metal(), -w / 2 + 0.05, 1.0, d / 2 - 0.05); cyl(g, 0.09, 0.09, 0.015, metal(), -w / 2 + 0.2, 2.05, d / 2 - 0.2);
    return solid(g, w, d);
  },
  // stair to a loft: starts at +z, arrives at -z. Up to a raised floor it climbs in ordinary steps, up to a high loft it is steep and open.
  loftStair({ w, d, h, color, rail: kind, railTo = 1 }) {
    const g = new THREE.Group(), low = h <= 1.5, n = low ? Math.max(2, Math.round(h / 0.17)) : Math.max(4, Math.round(h / 0.235)), run = d / (n - 1), wm = mat(color, { roughness: 0.6 }), len = Math.hypot(d, h), ang = Math.atan2(h, d);
    if (low) for (let i = 1; i < n; i++) { box(g, w - 0.05, 0.04, run + 0.02, wm, 0, (h * i) / n - 0.04, d / 2 - run * (i - 0.5) + 0.01); box(g, w - 0.05, h / n - 0.04, 0.018, mat(0xe9e4da, { roughness: 0.85 }), 0, (h * (i - 1)) / n, d / 2 - run * (i - 1) - 0.01); }
    else for (let i = 1; i < n; i++) box(g, w - 0.06, 0.03, 0.2, wm, 0, (h * i) / n - 0.03, d / 2 - (d * i) / n + 0.03);
    for (const s of [-1, 1]) {
      if (low) { const sh = new THREE.Shape([[-d / 2, 0], [d / 2, 0], [d / 2, h / n + 0.02], [-d / 2 + 0.01, h], [-d / 2, h]].map(([z, y]) => new THREE.Vector2(z, y))), side = add(g, new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), wm, s * (w / 2 - 0.015) + 0.015, 0, 0); side.rotation.y = -Math.PI / 2; }
      else { const r = box(g, 0.035, 0.16, len, wm, s * (w / 2 - 0.018), 0, 0); r.position.y = h / 2 - 0.05; r.rotation.x = ang; }
    }
    if (kind === 'wood') {                                                 // white posts under a timber handrail that follows the nosings, up to the edge of the loft
      const wt = mat(0xf3f1ec, { roughness: 0.6 }), tm = mat(0x9c6d43, { roughness: 0.6 }), x = w / 2 - 0.02, h0 = h / n, slope = (h - h0) / d, z0 = d / 2 - 0.05, L = Math.max(0.2, d * railTo - 0.05), at = (k) => h0 + slope * (0.05 + L * k), m = Math.max(1, Math.round(L / 0.12));
      for (let i = 1; i <= m; i++) box(g, 0.026, 0.98, 0.032, wt, x, at(i / m) - 0.1, z0 - (L * i) / m);
      box(g, 0.065, at(0) + 1.02, 0.065, wt, x, 0, z0);
      const hr = box(g, 0.07, 0.085, L * Math.hypot(1, slope), tm, x, 0, z0 - L / 2); hr.position.y = at(0.5) + 0.9; hr.rotation.x = Math.atan(slope);
      return solid(g, w, d);
    }
    const rail = mat(0x33373a, { metalness: 0.5, roughness: 0.4 }), up = low ? 0.88 : 0.72, r = box(g, 0.035, 0.035, len * (low ? 1 : 0.92), rail, w / 2 - 0.018, 0, 0); r.position.y = h / 2 + up; r.rotation.x = ang;
    for (const f of low ? [0.03, 0.5, 0.97] : [0.12, 0.5, 0.88]) box(g, 0.025, up + 0.02, 0.025, rail, w / 2 - 0.018, h * f, d / 2 - d * f);
    return solid(g, w, d);
  },
  stairs({ w, d, h, color }) {
    const g = new THREE.Group(), n = Math.max(3, Math.round(h / 0.18)), run = d / n, wm = mat(color, { roughness: 0.6 });
    for (let i = 0; i < n; i++) box(g, w, (h * (i + 1)) / n, run, wm, 0, 0, d / 2 - run * (i + 0.5));
    const rail = mat(0x333333, { metalness: 0.5, roughness: 0.4 });
    const len = Math.hypot(d, h), ang = Math.atan2(h, d);
    const r = box(g, 0.04, 0.04, len, rail, w / 2 - 0.02, 0, 0); r.position.y = h / 2 + 0.9; r.rotation.x = ang;
    return solid(g, w, d);
  },
  radiator({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.4 });
    for (let x = -w / 2 + 0.02; x < w / 2; x += 0.05) box(g, 0.03, h, d, wm, x, 0.12, 0);
    return solid(g, w, d);
  },
  box({ w, d, h, color }) { const g = new THREE.Group(); rbox(g, w, h, d, 0.01, mat(color, { roughness: 0.6 })); return solid(g, w, d); },
};
export const LAMP_MODELS = new Set(['pendant', 'spotBar', 'ceilingDisc', 'uplighter', 'tableLamp', 'floorLamp', 'branchLamp', 'twigLight', 'ceilingSpot', 'workLight']);
// Joins the parts of a piece that share a material, which keeps detailed furniture quick to draw.
export function merge(g) {
  const sets = new Map(), v = new THREE.Vector3(), nm = new THREE.Matrix3(), at = new THREE.Matrix4(); let parts = 0;
  g.updateMatrixWorld(true); const home = g.matrixWorld.clone().invert();
  g.traverse((m) => { if (!m.isMesh) return; parts++; const k = [m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder].join(); (sets.get(k) || sets.set(k, []).get(k)).push(m); });
  if (parts <= sets.size) return g;
  const out = [];
  for (const list of sets.values()) {
    let nv = 0, ni = 0; for (const { geometry: q } of list) { nv += q.attributes.position.count; ni += q.index ? q.index.count : q.attributes.position.count; }
    const P = new Float32Array(nv * 3), N = new Float32Array(nv * 3), U = new Float32Array(nv * 2), I = new Uint32Array(ni); let o = 0, oi = 0;
    for (const m of list) {
      const { position: p, normal: n, uv } = m.geometry.attributes, idx = m.geometry.index; at.multiplyMatrices(home, m.matrixWorld); nm.getNormalMatrix(at);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(at).toArray(P, (o + i) * 3); v.fromBufferAttribute(n, i).applyNormalMatrix(nm).toArray(N, (o + i) * 3);
        if (uv) { U[(o + i) * 2] = uv.getX(i); U[(o + i) * 2 + 1] = uv.getY(i); }
      }
      if (idx) for (let i = 0; i < idx.count; i++) I[oi++] = o + idx.getX(i); else for (let i = 0; i < p.count; i++) I[oi++] = o + i;
      o += p.count; m.geometry.dispose();
    }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(N, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(U, 2)); geo.setIndex(new THREE.BufferAttribute(I, 1));
    const q = new THREE.Mesh(geo, list[0].material); q.castShadow = list[0].castShadow; q.receiveShadow = list[0].receiveShadow; q.renderOrder = list[0].renderOrder; out.push(q);
  }
  g.clear(); g.add(...out); return g;
}
export function build(spec) {
  const fn = B[spec.model] || B.box;
  return merge(fn(spec));
}
export const MODELS = Object.keys(B);
