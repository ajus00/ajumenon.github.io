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
  drawers({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.55 });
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
    const shelves = []; for (let y = 0.06; y < h - 0.2; y += 0.36) shelves.push(y);
    shelves.forEach((y0, i) => {
      if (i > 0) box(g, w - 0.036, 0.018, d - 0.01, wm, 0, y0 - 0.018, 0.003);
      let x = -w / 2 + 0.03; const end = i % 2 ? w * 0.1 : w / 2 - 0.05;
      while (x < end) { const bw = 0.025 + rnd() * 0.03, bh = 0.2 + rnd() * 0.1; box(g, bw, bh, d * 0.7, mat(cols[Math.floor(rnd() * cols.length)], { roughness: 0.8 }), x + bw / 2, y0, 0.01, false); x += bw + 0.003; }
    });
    if (doors) {                                                           // solid panels below, glass above
      const y1 = h * 0.42, glass = new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.22, roughness: 0.05, depthWrite: false }), dw = w / 2 - 0.004, z = d / 2 + 0.008;
      for (const s of [-1, 1]) {
        const x = (s * w) / 4;
        box(g, dw, y1 - 0.02, 0.016, wm, x, 0.01, z);
        for (const [bw, bh, bx, by] of [[dw, 0.06, 0, y1], [dw, 0.06, 0, h - 0.07], [0.06, h - y1 - 0.01, -dw / 2 + 0.03, y1], [0.06, h - y1 - 0.01, dw / 2 - 0.03, y1]]) box(g, bw, bh, 0.016, wm, x + bx, by, z);
        box(g, dw - 0.12, h - y1 - 0.13, 0.004, glass, x, y1 + 0.06, z, false);
        cyl(g, 0.008, 0.008, 0.02, metal(), s * 0.03, y1 + 0.1, z + 0.012, 8).rotation.x = Math.PI / 2;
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
  // folds down at the back; no armrests, wooden legs
  sofaBed({ w, d, h, color }) {
    const g = new THREE.Group(), f = mat(color, { roughness: 0.97 }), fl = mat(new THREE.Color(color).multiplyScalar(1.07).getHex(), { roughness: 0.97 }), leg = mat(C.oak, { roughness: 0.6 }), half = (w - 0.02) / 2;
    for (const x of [-w / 2 + 0.12, w / 2 - 0.12]) for (const z of [-d / 2 + 0.22, d / 2 - 0.1]) cyl(g, 0.022, 0.015, 0.2, leg, x, 0, z, 10);
    box(g, w - 0.08, 0.05, d - 0.2, leg, 0, 0.17, 0.05);
    for (const s of [-1, 1]) {
      rbox(g, half, 0.18, d - 0.2, 0.05, fl, s * (half / 2 + 0.005), 0.22, 0.1);
      const b = rbox(g, half, h - 0.36, 0.17, 0.06, f, s * (half / 2 + 0.005), 0.36, -d / 2 + 0.16); b.rotation.x = -0.16;
    }
    rbox(g, 0.42, 0.34, 0.13, 0.06, mat(0xc9a06a, { roughness: 1 }), -w / 3, 0.4, -d / 2 + 0.34).rotation.x = -0.25;
    return solid(g, w, d);
  },
  lackTable({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.45 }), lw = 0.05;
    box(g, w, 0.05, d, wm, 0, h - 0.05, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, lw, h - 0.05, lw, wm, sx * (w / 2 - lw / 2), 0, sz * (d / 2 - lw / 2));
    box(g, w - 2 * lw, 0.02, d - 0.04, wm, 0, 0.1, 0);
    box(g, 0.22, 0.03, 0.16, mat(0x2e4a62), -w * 0.2, h, 0.05, false);
    return solid(g, w, d);
  },
  tvBench({ w, d, h, color }) {
    const g = new THREE.Group(), wm = mat(color, { roughness: 0.45 });
    box(g, w, 0.05, d, wm, 0, h - 0.05, 0);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.04, h - 0.05, 0.04, wm, sx * (w / 2 - 0.02), 0, sz * (d / 2 - 0.02));
    box(g, w - 0.08, 0.02, d - 0.04, wm, 0, 0.1, 0);
    box(g, 0.24, 0.015, 0.16, mat(0x1d1d1d), 0, h, 0, false);
    box(g, 0.04, 0.08, 0.03, mat(0x1d1d1d), 0, h + 0.01, -0.02, false);
    box(g, Math.min(1.1, w), Math.min(1.1, w) * 0.57, 0.035, mat(0x101215, { roughness: 0.25, emissive: 0x0b1620, emissiveIntensity: 0.5 }), 0, h + 0.07, -0.02);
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
  fridge({ w, d, h, color }) { const g = new THREE.Group(); box(g, w, h, d, mat(color, { roughness: 0.35 })); box(g, w - 0.04, 0.004, 0.003, mat(0xcccccc), 0, h * 0.6, d / 2 + 0.002, false); box(g, 0.02, 0.3, 0.03, metal(), w / 2 - 0.06, h * 0.65, d / 2 + 0.015, false); return solid(g, w, d); },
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
  loftStair({ w, d, h, color }) {
    const g = new THREE.Group(), low = h <= 1.5, n = low ? Math.max(2, Math.round(h / 0.17)) : Math.max(4, Math.round(h / 0.235)), run = d / (n - 1), wm = mat(color, { roughness: 0.6 }), len = Math.hypot(d, h), ang = Math.atan2(h, d);
    if (low) for (let i = 1; i < n; i++) { box(g, w - 0.05, 0.04, run + 0.02, wm, 0, (h * i) / n - 0.04, d / 2 - run * (i - 0.5) + 0.01); box(g, w - 0.05, h / n - 0.04, 0.018, mat(0xe9e4da, { roughness: 0.85 }), 0, (h * (i - 1)) / n, d / 2 - run * (i - 1) - 0.01); }
    else for (let i = 1; i < n; i++) box(g, w - 0.06, 0.03, 0.2, wm, 0, (h * i) / n - 0.03, d / 2 - (d * i) / n + 0.03);
    for (const s of [-1, 1]) {
      if (low) { const sh = new THREE.Shape([[-d / 2, 0], [d / 2, 0], [d / 2, h / n + 0.02], [-d / 2 + 0.01, h], [-d / 2, h]].map(([z, y]) => new THREE.Vector2(z, y))), side = add(g, new THREE.ExtrudeGeometry(sh, { depth: 0.03, bevelEnabled: false }), wm, s * (w / 2 - 0.015) + 0.015, 0, 0); side.rotation.y = -Math.PI / 2; }
      else { const r = box(g, 0.035, 0.16, len, wm, s * (w / 2 - 0.018), 0, 0); r.position.y = h / 2 - 0.05; r.rotation.x = ang; }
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
export const LAMP_MODELS = new Set(['pendant', 'spotBar', 'ceilingDisc', 'uplighter', 'tableLamp']);
export function build(spec) {
  const fn = B[spec.model] || B.box;
  const g = fn(spec);
  return g;
}
export const MODELS = Object.keys(B);
