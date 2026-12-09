// Parametric low-poly furniture. Every builder returns a THREE.Group whose
// origin is the footprint centre on the floor, front facing +Z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from './lib/RoundedBoxGeometry.js';

const mats = {};
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!mats[key]) mats[key] = new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, ...opts });
  return mats[key];
}
export const C = {
  white: 0xf4f3ef, offwhite: 0xeae6dd, oak: 0xc9a77c, walnut: 0x6b4a33, black: 0x232323, steel: 0xb8bcc0,
  grey: 0x8d9296, sand: 0xc8b8a0, sandDark: 0xb3a288, linen: 0xf1ede4, red: 0xb5412f, green: 0x5f7f5a,
  duvetA: 0xdfe7ec, duvetB: 0xe9e0d2, pillow: 0xfbfaf7,
};

function add(g, geo, material, x, y, z, cast = true) {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  m.castShadow = cast; m.receiveShadow = true;
  g.add(m);
  return m;
}
// box with bottom at y0
export function box(g, w, h, d, material, x = 0, y0 = 0, z = 0, cast = true) {
  return add(g, new THREE.BoxGeometry(w, h, d), material, x, y0 + h / 2, z, cast);
}
function rbox(g, w, h, d, r, material, x = 0, y0 = 0, z = 0) {
  r = Math.min(r, w / 2, h / 2, d / 2) * 0.999;
  return add(g, new RoundedBoxGeometry(w, h, d, 3, r), material, x, y0 + h / 2, z);
}
function cyl(g, rt, rb, h, material, x, y0, z, seg = 14) {
  return add(g, new THREE.CylinderGeometry(rt, rb, h, seg), material, x, y0 + h / 2, z);
}
function footprint(g, w, d) { g.userData.colliders = [[-w / 2, -d / 2, w / 2, d / 2]]; return g; }

// ---------- beds
function bedding(g, w, l, top, duvetColor) {
  rbox(g, w - 0.04, 0.07, l * 0.68, 0.03, mat(duvetColor, { roughness: 0.95 }), 0, top, l * 0.14);
  rbox(g, w - 0.02, 0.025, 0.28, 0.012, mat(0xc7b9a3, { roughness: 0.95 }), 0, top + 0.06, l * 0.38); // throw
  const pw = w > 1.2 ? (w - 0.16) / 2 : w - 0.2;
  const xs = w > 1.2 ? [-(pw / 2 + 0.03), pw / 2 + 0.03] : [0];
  for (const x of xs) rbox(g, pw, 0.13, 0.42, 0.06, mat(C.pillow, { roughness: 0.95 }), x, top, -l / 2 + 0.3);
}
export function malmBed() {
  const g = new THREE.Group(), W = 1.76, L = 2.09, wm = mat(C.white, { roughness: 0.5 });
  box(g, W, 1.0, 0.05, wm, 0, 0, -L / 2 + 0.025);            // headboard 100 cm
  box(g, W, 0.38, 0.05, wm, 0, 0, L / 2 - 0.025);             // footboard
  for (const s of [-1, 1]) box(g, 0.03, 0.3, L - 0.1, wm, s * (W / 2 - 0.015), 0.08, 0);
  rbox(g, 1.6, 0.2, 2.0, 0.04, mat(C.linen, { roughness: 0.9 }), 0, 0.3, 0);
  bedding(g, 1.6, 2.0, 0.5, C.duvetA);
  return footprint(g, W, L);
}
export function continentalBed() {
  const g = new THREE.Group(), W = 1.6, L = 2.0, legH = 0.15;
  const fab = mat(C.sand, { roughness: 0.95 }), fab2 = mat(C.sandDark, { roughness: 0.95 });
  for (const x of [-0.75, 0, 0.75]) for (const z of [-0.95, 0.95]) cyl(g, 0.017, 0.017, legH, mat(C.steel, { metalness: 0.6, roughness: 0.3 }), x, 0, z);
  for (const s of [-1, 1]) rbox(g, W / 2 - 0.004, 0.28, L, 0.02, fab2, s * W / 4, legH, 0);    // two bases
  for (const s of [-1, 1]) rbox(g, W / 2 - 0.004, 0.24, L, 0.04, fab, s * W / 4, legH + 0.28, 0); // two spring mattresses
  rbox(g, W, 0.08, L, 0.035, mat(0xe9dfcf, { roughness: 0.95 }), 0, legH + 0.52, 0);                  // RESA topper
  bedding(g, W, L, legH + 0.6, C.duvetB);
  return footprint(g, W, L);
}
// ---------- storage
export function kullen(pl) {
  const g = new THREE.Group(), wm = mat(C.white, { roughness: 0.55 });
  box(g, 0.35, 0.49, 0.40, wm);
  for (const y of [0.245]) box(g, 0.33, 0.004, 0.002, mat(0xcfcac0), 0, y, 0.201, false);
  for (const y of [0.12, 0.37]) box(g, 0.06, 0.012, 0.015, mat(0xbfc2c4, { metalness: 0.5 }), 0, y, 0.205, false);
  if (pl.lamp) {
    cyl(g, 0.05, 0.06, 0.03, mat(0xd8d2c6), 0, 0.49, -0.05);
    cyl(g, 0.008, 0.008, 0.25, mat(0x999999), 0, 0.52, -0.05);
    const shade = cyl(g, 0.08, 0.11, 0.14, mat(0xfff3dc, { emissive: 0xffd9a0, emissiveIntensity: 0.55, roughness: 1 }), 0, 0.72, -0.05);
    shade.castShadow = false;
  }
  return footprint(g, 0.35, 0.40);
}
export function brimnes() {
  const g = new THREE.Group(), wm = mat(C.white, { roughness: 0.5 });
  box(g, 0.78, 1.9, 0.50, wm);
  box(g, 0.004, 1.78, 0.003, mat(0xcfcac0), 0, 0.1, 0.251, false);
  box(g, 0.76, 0.08, 0.003, mat(0xe2ded6), 0, 0.01, 0.251, false);
  for (const s of [-1, 1]) box(g, 0.012, 0.16, 0.02, mat(0xbfc2c4, { metalness: 0.5 }), s * 0.035, 1.0, 0.26, false);
  return footprint(g, 0.78, 0.50);
}
export function billy() {
  const g = new THREE.Group(), wm = mat(C.white, { roughness: 0.55 }), W = 0.8, D = 0.28, Ht = 2.02;
  for (const s of [-1, 1]) box(g, 0.018, Ht, D, wm, s * (W / 2 - 0.009), 0, 0);
  box(g, W, 0.018, D, wm, 0, Ht - 0.018, 0); box(g, W, 0.06, D, wm, 0, 0, 0);
  box(g, W, Ht, 0.005, mat(0xe8e5de), 0, 0, -D / 2 + 0.003);
  const shelves = [0.06, 0.42, 0.78, 1.14, 1.5, 1.82];
  const bookCols = [0x2e4a62, 0xb5412f, 0xd9b46a, 0x5f7f5a, 0x8a6f9e, 0xe6dfd2, 0x3b3b3b, 0xc76b4a];
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  shelves.forEach((y0, i) => {
    if (i > 0) box(g, W - 0.036, 0.018, D - 0.01, wm, 0, y0 - 0.018, 0.003);
    if (i === shelves.length - 1) return;
    let x = -W / 2 + 0.03; const end = (i % 2 ? 0.1 : W / 2 - 0.05);
    while (x < end) {
      const bw = 0.025 + rnd() * 0.03, bh = 0.2 + rnd() * 0.1;
      box(g, bw, bh, 0.18 + rnd() * 0.05, mat(bookCols[Math.floor(rnd() * bookCols.length)], { roughness: 0.8 }), x + bw / 2, y0, 0.01, false);
      x += bw + 0.003;
    }
    if (i % 2) { cyl(g, 0.05, 0.04, 0.12, mat(0xd8cfc0), 0.25, y0, 0.0); }
  });
  return footprint(g, W, D);
}
export function boaxel() {
  const g = new THREE.Group(), W = 1.25, D = 0.40, wm = mat(C.white, { roughness: 0.45 }), metal = mat(C.white, { metalness: 0.3, roughness: 0.4 });
  for (const x of [-W / 2 + 0.01, 0, W / 2 - 0.01]) box(g, 0.025, 2.0, 0.02, metal, x, 0.01, -D / 2 + 0.01);
  for (const [x0, x1] of [[-W / 2, 0], [0, W / 2]]) box(g, x1 - x0 - 0.01, 0.02, D, wm, (x0 + x1) / 2, 1.9, 0);
  box(g, W / 2 - 0.02, 0.02, D, wm, -W / 4, 1.6, 0);
  // left: shelves + baskets ; right: clothes rail with hanging clothes
  for (const y of [0.25, 0.6, 0.95, 1.3]) {
    const b = box(g, W / 2 - 0.04, 0.16, D - 0.04, mat(0xffffff, { wireframe: false, transparent: true, opacity: 0.55 }), -W / 4, y, 0.01, false);
    box(g, W / 2 - 0.08, 0.1, D - 0.1, mat([0xd6cbb8, 0x7d8a99, 0x3b3b3b, 0xb79f86][Math.round(y * 3) % 4]), -W / 4, y + 0.02, 0.01, false);
    b.renderOrder = 2;
  }
  cyl(g, 0.012, 0.012, W / 2 - 0.04, metal, W / 4, 1.55, 0).rotation.z = Math.PI / 2;
  const cols = [0x2f3b4c, 0x9aa7b0, 0xc9b79c, 0x5b6b5d, 0xe6e1d6, 0x7a3f36, 0x30302f];
  for (let i = 0; i < 12; i++) {
    const x = 0.04 + i * 0.045, len = 0.55 + ((i * 37) % 5) * 0.12;
    box(g, 0.035, len, 0.34, mat(cols[i % cols.length], { roughness: 0.95 }), x, 1.55 - len, 0.0, false);
  }
  box(g, W / 2 - 0.03, 0.02, D, metal, W / 4, 0.12, 0);
  for (let i = 0; i < 4; i++) box(g, 0.1, 0.08, 0.26, mat([0x222222, 0xf1f1f1, 0x7b5a40, 0x2c4a6b][i]), 0.06 + i * 0.14, 0.14, 0.0, false);
  return footprint(g, W, D);
}
// ---------- desks & seating
export function micke() {
  const g = new THREE.Group(), wm = mat(C.white, { roughness: 0.5 });
  box(g, 1.05, 0.03, 0.5, wm, 0, 0.72, 0);
  box(g, 0.35, 0.72, 0.48, wm, 0.34, 0, 0);
  box(g, 0.33, 0.003, 0.002, mat(0xcfcac0), 0.34, 0.58, 0.241, false);
  box(g, 0.025, 0.72, 0.48, wm, -0.5, 0, 0);
  box(g, 0.66, 0.35, 0.015, wm, -0.15, 0.37, -0.22);
  // laptop + lamp
  box(g, 0.32, 0.015, 0.22, mat(0x9ea3a8, { metalness: 0.5, roughness: 0.4 }), -0.15, 0.75, 0.05, false);
  const scr = box(g, 0.32, 0.21, 0.01, mat(0x1b1e22, { emissive: 0x2c3e50, emissiveIntensity: 0.6, roughness: 0.2 }), -0.15, 0.765, -0.06, false);
  scr.rotation.x = -0.25;
  cyl(g, 0.06, 0.06, 0.02, mat(0x222222), 0.33, 0.75, -0.12);
  cyl(g, 0.008, 0.008, 0.38, mat(0x222222), 0.33, 0.77, -0.12);
  cyl(g, 0.04, 0.07, 0.08, mat(0x222222, { emissive: 0xfff0c8, emissiveIntensity: 0.15 }), 0.33, 1.1, -0.05);
  return footprint(g, 1.05, 0.5);
}
export function flintan() {
  const g = new THREE.Group(), k = mat(C.black, { roughness: 0.6 });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2, leg = box(g, 0.3, 0.03, 0.04, k, Math.cos(a) * 0.15, 0.06, Math.sin(a) * 0.15);
    leg.rotation.y = -a;
    cyl(g, 0.025, 0.025, 0.05, k, Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 8);
  }
  cyl(g, 0.025, 0.03, 0.34, mat(0x555555, { metalness: 0.5, roughness: 0.3 }), 0, 0.09, 0);
  rbox(g, 0.48, 0.08, 0.47, 0.03, k, 0, 0.43, 0.02);
  const back = rbox(g, 0.46, 0.55, 0.04, 0.02, mat(0x2b2b2b, { roughness: 0.9 }), 0, 0.58, -0.22);
  back.rotation.x = -0.1;
  g.userData.colliders = [];                    // chairs get pushed aside, don't block walking
  return g;
}
export function klippan() {
  const g = new THREE.Group(), f = mat(C.grey, { roughness: 0.97 }), fl = mat(0x9aa0a4, { roughness: 0.97 });
  for (const x of [-0.82, 0.82]) for (const z of [-0.36, 0.36]) cyl(g, 0.015, 0.015, 0.11, mat(C.steel, { metalness: 0.6, roughness: 0.3 }), x, 0, z, 8);
  rbox(g, 1.8, 0.22, 0.88, 0.05, f, 0, 0.11, 0);
  rbox(g, 1.8, 0.44, 0.2, 0.07, f, 0, 0.22, -0.34);
  for (const s of [-1, 1]) rbox(g, 0.16, 0.3, 0.88, 0.06, f, s * 0.82, 0.25, 0);
  for (const s of [-1, 1]) rbox(g, 0.72, 0.12, 0.62, 0.05, fl, s * 0.37, 0.31, 0.1);
  rbox(g, 0.42, 0.36, 0.13, 0.06, mat(0xc9a06a, { roughness: 1 }), -0.45, 0.42, -0.18).rotation.x = -0.2;
  rbox(g, 0.4, 0.34, 0.12, 0.06, mat(0x3f5b6e, { roughness: 1 }), 0.48, 0.42, -0.18).rotation.x = -0.15;
  return footprint(g, 1.8, 0.88);
}
function lackFrame(g, W, D, Hh, legW) {
  const wm = mat(C.white, { roughness: 0.45 });
  box(g, W, 0.05, D, wm, 0, Hh - 0.05, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, legW, Hh - 0.05, legW, wm, sx * (W / 2 - legW / 2), 0, sz * (D / 2 - legW / 2));
  box(g, W - 2 * legW, 0.02, D - 0.04, wm, 0, 0.1, 0);
}
export function lackTable() {
  const g = new THREE.Group();
  lackFrame(g, 0.9, 0.55, 0.45, 0.05);
  box(g, 0.22, 0.03, 0.16, mat(0x2e4a62), -0.2, 0.45, 0.05, false);
  cyl(g, 0.04, 0.035, 0.09, mat(0xe8e1d4), 0.22, 0.45, -0.08);
  return footprint(g, 0.9, 0.55);
}
export function lackTV(pl) {
  const g = new THREE.Group();
  lackFrame(g, 0.9, 0.26, 0.45, 0.04);
  if (pl.tv) {
    box(g, 0.24, 0.015, 0.16, mat(0x1d1d1d), 0, 0.45, 0, false);
    box(g, 0.04, 0.08, 0.03, mat(0x1d1d1d), 0, 0.46, -0.02, false);
    box(g, 0.9, 0.52, 0.035, mat(0x101215, { roughness: 0.25, emissive: 0x0b1620, emissiveIntensity: 0.6 }), 0, 0.52, -0.02);
  }
  return footprint(g, 0.9, 0.26);
}
// ---------- dining
function shellChair(g, x, z, rot) {
  const c = new THREE.Group(), red = mat(C.red, { roughness: 0.5 }), k = mat(C.black, { roughness: 0.5, metalness: 0.3 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const leg = cyl(c, 0.011, 0.011, 0.45, k, sx * 0.19, 0, sz * 0.18, 8);
    leg.rotation.z = sx * 0.05; leg.rotation.x = -sz * 0.05;
  }
  rbox(c, 0.46, 0.05, 0.44, 0.02, red, 0, 0.44, 0.01);
  const back = rbox(c, 0.45, 0.34, 0.04, 0.02, red, 0, 0.5, -0.21); back.rotation.x = -0.12;
  c.position.set(x, 0, z); c.rotation.y = rot; g.add(c);
}
export function skalsta() {
  const g = new THREE.Group(), k = mat(0x3a3a3a, { roughness: 0.5, metalness: 0.3 });
  box(g, 1.4, 0.03, 0.8, mat(C.walnut, { roughness: 0.6 }), 0, 0.72, 0);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.04, 0.72, 0.04, k, sx * 0.64, 0, sz * 0.34);
  for (const x of [-0.35, 0.35]) { shellChair(g, x, -0.58, 0); shellChair(g, x, 0.58, Math.PI); }
  cyl(g, 0.06, 0.04, 0.16, mat(0xe7e2d8), 0, 0.75, 0);
  add(g, new THREE.SphereGeometry(0.1, 10, 8), mat(C.green, { roughness: 1 }), 0, 0.95, 0);
  g.userData.colliders = [[-0.72, -0.85, 0.72, 0.85]];
  return g;
}
// ---------- hall
export function tjusigBench() {
  const g = new THREE.Group(), wm = mat(C.white, { roughness: 0.5 }), st = mat(C.steel, { metalness: 0.6, roughness: 0.3 });
  box(g, 1.08, 0.03, 0.34, wm, 0, 0.47, 0);
  for (const s of [-1, 1]) box(g, 0.04, 0.47, 0.34, wm, s * 0.52, 0, 0);
  for (const y of [0.12, 0.3]) for (const z of [-0.1, 0.1]) { const t = cyl(g, 0.01, 0.01, 1.0, st, 0, y, z, 8); t.rotation.z = Math.PI / 2; t.position.y = y; }
  const shoeC = [0x2b2b2b, 0xe9e5dc, 0x7b5a40, 0x2c4a6b, 0xb5412f];
  for (let i = 0; i < 5; i++) box(g, 0.1, 0.09, 0.27, mat(shoeC[i]), -0.4 + i * 0.2, i % 2 ? 0.31 : 0.13, 0, false);
  return footprint(g, 1.08, 0.34);
}
export function tjusigRack() {
  const g = new THREE.Group(), wm = mat(C.white, { roughness: 0.5 }), st = mat(C.steel, { metalness: 0.6, roughness: 0.3 });
  for (const s of [-1, 1]) box(g, 0.03, 0.25, 0.32, wm, s * 0.38, 1.62, 0);
  for (const z of [-0.08, 0.06]) { const t = cyl(g, 0.009, 0.009, 0.76, st, 0, 1.85, z, 8); t.rotation.z = Math.PI / 2; t.position.y = 1.85; }
  const coat = [0x2f3b4c, 0x7a3f36, 0xc9b79c];
  coat.forEach((c, i) => rbox(g, 0.32, 0.85, 0.12, 0.05, mat(c, { roughness: 1 }), -0.25 + i * 0.25, 0.85, -0.04));
  g.userData.colliders = [];
  return g;
}
// ---------- decor
export function rug(pl) {
  const g = new THREE.Group();
  const m = box(g, pl.w, 0.012, pl.d, mat(pl.color, { roughness: 1 }), 0, 0.002, 0, false);
  m.castShadow = false; g.userData.colliders = []; g.userData.decor = true;
  return g;
}
export function plant(pl) {
  const g = new THREE.Group(), s = pl.big ? 1 : 0.6;
  cyl(g, 0.16 * s, 0.12 * s, 0.32 * s, mat(0xd9d2c5, { roughness: 0.8 }), 0, 0, 0);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9, h = (0.6 + (i % 3) * 0.25) * s;
    const leaf = add(g, new THREE.SphereGeometry(0.16 * s, 8, 6), mat(i % 2 ? 0x4f7a4a : 0x6b9461, { roughness: 1 }), Math.cos(a) * 0.12 * s, 0.32 * s + h, Math.sin(a) * 0.12 * s);
    leaf.scale.set(1, 1.6, 0.6);
  }
  g.userData.colliders = [[-0.18, -0.18, 0.18, 0.18]]; g.userData.decor = true;
  return g;
}
export function floorLamp() {
  const g = new THREE.Group(), k = mat(C.black);
  cyl(g, 0.14, 0.14, 0.02, k, 0, 0, 0);
  cyl(g, 0.01, 0.01, 1.45, k, 0, 0.02, 0);
  const sh = cyl(g, 0.14, 0.2, 0.25, mat(0xfff3dc, { emissive: 0xffd9a0, emissiveIntensity: 0.5, roughness: 1 }), 0, 1.4, 0);
  sh.castShadow = false;
  g.userData.colliders = [[-0.14, -0.14, 0.14, 0.14]]; g.userData.decor = true;
  return g;
}
// curtains along a path (room-local metres), with an opening between two distances
export function curtains(pl) {
  const g = new THREE.Group(), Ht = 2.5;
  const fab = mat(0xcfd2cf, { roughness: 1, side: THREE.DoubleSide });
  const track = mat(0xffffff, { roughness: 0.4 });
  let dist = 0;
  for (let i = 0; i < pl.path.length - 1; i++) {
    const [x0, z0] = pl.path[i], [x1, z1] = pl.path[i + 1];
    const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(z1 - z0, x1 - x0);
    const t = box(g, len + 0.03, 0.03, 0.05, track, (x0 + x1) / 2, Ht - 0.03, (z0 + z1) / 2, false);
    t.rotation.y = -ang;
    // fabric pieces: skip the opening
    const segs = [];
    const a = dist, b = dist + len;
    const o0 = pl.openFrom, o1 = pl.openTo;
    if (o1 <= a || o0 >= b) segs.push([0, len]);
    else { if (o0 > a) segs.push([0, o0 - a]); if (o1 < b) segs.push([o1 - a, len]); }
    for (const [s0, s1] of segs) {
      const L = s1 - s0, folds = Math.max(4, Math.round(L / 0.1)), n = folds * 4;
      const geo = new THREE.PlaneGeometry(L, Ht - 0.1, n, 1);
      const pos = geo.attributes.position;
      for (let k = 0; k < pos.count; k++) {
        const u = pos.getX(k);
        pos.setZ(k, Math.sin(((u + L / 2) / L) * folds * Math.PI * 2) * 0.035);
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, fab);
      const mid = (s0 + s1) / 2;
      m.position.set(x0 + Math.cos(ang) * mid, (Ht - 0.1) / 2 + 0.02, z0 + Math.sin(ang) * mid);
      m.rotation.y = -ang;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    }
    dist += len;
  }
  g.userData.colliders = []; // soft: you can walk through
  return g;
}
// built-in kitchen (room-local coordinates, origin = kitchen inner corner)
export function kitchen() {
  const g = new THREE.Group(), cab = mat(0xf2f0ea, { roughness: 0.5 }), top = mat(0x8f8a83, { roughness: 0.4 }), S = 44.7;
  const L = (px) => px / S;
  // top run (along hall wall) z 0..0.6, x 0.63..2.33 ; tall ST cabinet 2.33..2.98
  box(g, 1.7, 0.86, 0.6, cab, 0.63 + 0.85, 0, 0.3); box(g, 1.72, 0.04, 0.62, top, 0.63 + 0.86, 0.86, 0.31);
  box(g, 0.65, 2.1, 0.6, cab, 2.655, 0, 0.3);
  box(g, 1.7, 0.7, 0.35, cab, 0.63 + 0.85, 1.45, 0.175);
  box(g, 0.6, 2.5, 0.58, mat(0xebe9e3), 0.3, 0, 0.29);                    // ODEF shaft corner
  // left run x 0..0.63, z 0.6..3.04 ; fridge z 3.04..3.89
  box(g, 0.6, 0.86, 2.44, cab, 0.3, 0, 0.6 + 1.22); box(g, 0.63, 0.04, 2.44, top, 0.315, 0.86, 0.6 + 1.22);
  box(g, 0.35, 0.7, 2.44, cab, 0.175, 1.45, 0.6 + 1.22);
  for (let z = 0.6; z < 3.0; z += 0.6) box(g, 0.003, 0.8, 0.58, mat(0xd9d5cc), 0.601, 0.03, z + 0.3, false);
  // sink
  box(g, 0.4, 0.012, 0.5, mat(0xc0c4c8, { metalness: 0.7, roughness: 0.25 }), 0.3, 0.9, L(1159.5 - 1098), false);
  cyl(g, 0.012, 0.012, 0.28, mat(0xc0c4c8, { metalness: 0.8, roughness: 0.2 }), 0.1, 0.9, L(1159.5 - 1098));
  // hob
  box(g, 0.52, 0.01, 0.58, mat(0x141414, { roughness: 0.2 }), 0.3, 0.9, L(1204 - 1098), false);
  for (const dx of [-0.11, 0.11]) for (const dz of [-0.13, 0.13]) cyl(g, 0.08, 0.08, 0.004, mat(0x333333), 0.3 + dx, 0.91, L(1204 - 1098) + dz, 16);
  box(g, 0.003, 0.5, 0.56, mat(0x4a4d50, { roughness: 0.15, metalness: 0.3 }), 0.602, 0.25, L(1204 - 1098), false);
  box(g, 0.004, 0.03, 0.4, mat(0xb8bcc0, { metalness: 0.7, roughness: 0.3 }), 0.606, 0.68, L(1204 - 1098), false);
  // fridge/freezer
  box(g, 0.62, 1.86, 0.62, mat(0xf7f7f5, { roughness: 0.35 }), 0.31, 0, 3.04 + 0.42);
  box(g, 0.003, 0.004, 0.6, mat(0xcccccc), 0.621, 1.1, 3.46, false);
  g.userData.colliders = [[0, 0, 2.98, 0.6], [0, 0.6, 0.63, 3.89]];
  return g;
}
// bathroom fixtures (room-local, origin = WC inner corner)
export function bathroom() {
  const g = new THREE.Group(), S = 44.7, L = (px) => px / S, w = mat(0xffffff, { roughness: 0.25 });
  const glass = new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.25, roughness: 0.05 });
  box(g, L(31), 0.03, L(37), mat(0xe6e6e3), L(2 + 15.5), 0, L(2 + 18.5), false);           // shower tray
  const gl = box(g, 0.008, 2.0, L(37), glass, L(33), 0.03, L(2 + 18.5), false); gl.castShadow = false;
  cyl(g, 0.012, 0.012, 1.1, mat(0xc0c4c8, { metalness: 0.8, roughness: 0.2 }), 0.06, 1.0, 0.06);
  cyl(g, 0.09, 0.09, 0.015, mat(0xc0c4c8, { metalness: 0.8 }), 0.18, 2.05, 0.18);
  // basin with cabinet
  box(g, L(26), 0.45, L(18), mat(0xd8d2c6), L(37 + 13), 0.35, L(3 + 9));
  box(g, L(26), 0.08, L(18) + 0.02, w, L(37 + 13), 0.8, L(3 + 10));
  box(g, 0.5, 0.65, 0.02, mat(0xd3dde2, { metalness: 0.15, roughness: 0.08 }), L(37 + 13), 1.1, 0.012, false);
  // toilet
  const tz = L(18);
  box(g, 0.36, 0.38, 0.16, w, L(79), 0.4, 0.08);
  rbox(g, 0.36, 0.4, 0.52, 0.12, w, L(79), 0, tz + 0.03);
  // washing machine space (dashed on plan)
  box(g, 0.56, 0.85, 0.5, mat(0xf3f3f3, { roughness: 0.3 }), L(37 + 12), 0, L(59 + 10.5));
  cyl(g, 0.17, 0.17, 0.02, mat(0x9aa6ad, { metalness: 0.3, roughness: 0.2 }), L(37 + 12), 0.4, L(59 + 10.5) - 0.26, 20).rotation.x = Math.PI / 2;
  box(g, L(12), 2.5, L(26), mat(0xebe9e3), L(100 + 6), 0, L(1 + 13));                      // ODEF shaft
  g.userData.colliders = [[0, 0, L(33), L(40)], [L(37), 0, L(63), L(21)], [L(70), 0, L(87), 0.6], [L(37), L(57), L(37) + 0.58, L(82)], [L(100), 0, L(112), L(27)]];
  return g;
}
export const builders = { malmBed, continentalBed, kullen, brimnes, billy, boaxel, micke, flintan, klippan, lackTable, lackTV, skalsta, tjusigBench, tjusigRack, rug, plant, floorLamp, curtains, kitchen, bathroom };
