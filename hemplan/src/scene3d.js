// 3D viewer: builds the whole project (all floors) from the plan data, with sun, lamps,
// overview (orbit) and walk modes.
import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { build, mat } from './builders.js';
import { wallDir, wallLen, itemCorners, pointInPoly, distToSeg } from './geom.js';
import { itemSpec, lampOutput, daylight, sunKelvin } from './lighting.js';
import { kelvinRGB } from './sun.js';
import { floorElev, roomHeight, baseOf, loftsOf, belowOf, SLAB, LOFT_SLAB } from './model.js';

const deg = Math.PI / 180;
const ROOM_FLOOR = { living: 'wood', bedroom: 'wood', hall: 'wood', closet: 'wood', loft: 'wood', other: 'wood', storage: 'wood', kitchen: 'tile', bath: 'tileS' };

function canvasTex(draw, size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
let floorMats = null;
function getFloorMats() {
  if (floorMats) return floorMats;
  const wood = canvasTex((g, s) => {
    g.fillStyle = '#d6bf98'; g.fillRect(0, 0, s, s);
    const rows = 4, h = s / rows; let seed = 3; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
    for (let r = 0; r < rows; r++) {
      let x = -rnd() * s;
      while (x < s) {
        const len = s * (0.6 + rnd() * 0.6), tone = 200 + rnd() * 30;
        g.fillStyle = `rgb(${tone + 14},${tone - 8},${tone - 50})`; g.fillRect(x, r * h, len, h);
        for (let k = 0; k < 6; k++) { g.strokeStyle = `rgba(120,90,50,${0.05 + rnd() * 0.06})`; g.beginPath(); const yy = r * h + rnd() * h; g.moveTo(x, yy); g.bezierCurveTo(x + len / 3, yy + 4 * (rnd() - 0.5), x + 2 * len / 3, yy + 4 * (rnd() - 0.5), x + len, yy); g.stroke(); }
        g.fillStyle = 'rgba(90,60,30,0.35)'; g.fillRect(x, r * h, 2, h);
        x += len;
      }
      g.fillStyle = 'rgba(90,60,30,0.3)'; g.fillRect(0, r * h, s, 2);
    }
  });
  const tile = (base, line, n) => canvasTex((g, s) => {
    g.fillStyle = base; g.fillRect(0, 0, s, s);
    g.strokeStyle = line; g.lineWidth = 3;
    for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(0, (i * s) / n); g.lineTo(s, (i * s) / n); g.stroke(); g.beginPath(); g.moveTo((i * s) / n, 0); g.lineTo((i * s) / n, s); g.stroke(); }
  });
  floorMats = {
    wood: new THREE.MeshStandardMaterial({ map: wood, roughness: 0.6 }),
    tile: new THREE.MeshStandardMaterial({ map: tile('#d8d5ce', '#bdb8ae', 2), roughness: 0.5 }),
    tileS: new THREE.MeshStandardMaterial({ map: tile('#d4dadb', '#aab4b6', 5), roughness: 0.4 }),
    scale: { wood: 2.0, tile: 1.2, tileS: 1.0 },
  };
  return floorMats;
}

// quads for one room from the raster grid, skipping holes (stair openings)
function roomQuads(grid, rid, holes) {
  const { x0, y0, nx, ny, res, region } = grid, quads = [], open = new Map();
  for (let j = 0; j < ny; j++) {
    let i = 0;
    while (i < nx) {
      if (region[j * nx + i] !== rid) { i++; continue; }
      let e = i;
      while (e < nx && region[j * nx + e] === rid) e++;
      const runs = [];
      if (holes.length) {
        let s = i;
        for (let k = i; k <= e; k++) {
          const inHole = k < e && holes.some((h) => pointInPoly([x0 + (k + 0.5) * res, y0 + (j + 0.5) * res], h));
          if (k === e || inHole) { if (k > s) runs.push([s, k]); s = k + 1; }
        }
      } else runs.push([i, e]);
      for (const [a, b] of runs) {
        const key = a + ':' + b, prev = open.get(key);
        if (prev && prev.j === j) { prev.q[3] = y0 + (j + 1) * res; prev.j = j + 1; } else { const q = [x0 + a * res, y0 + j * res, x0 + b * res, y0 + (j + 1) * res]; quads.push(q); open.set(key, { q, j: j + 1 }); }
      }
      i = e;
    }
  }
  return quads;
}
// open edges of a loft: polygon sides away from walls, minus the stair opening, plus the sides of that opening
function loftRails(pts, walls, stairs) {
  // a wall that runs along the edge replaces the railing; one that the railing meets at an angle does not
  const nearWall = (p, d) => walls.some((w) => { const [x, y] = wallDir(w); return distToSeg(p, w.a, w.b) < w.t / 2 + (Math.abs(d[0] * y - d[1] * x) < 0.35 ? 0.16 : 0); }), out = [], STEP = 0.05;
  const run = (a, b, open) => {
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], n = Math.max(1, Math.round(L / STEP)); let s = -1;
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let i = 0; i <= n; i++) { const ok = i < n && open(at((i + 0.5) / n), dir); if (ok && s < 0) s = i; if (!ok && s >= 0) { if ((i - s) * (L / n) > 0.12) out.push([at(s / n), at(i / n)]); s = -1; } }
  };
  pts.forEach((p, i) => run(p, pts[(i + 1) % pts.length], (q, d) => !nearWall(q, d) && !stairs.some((c) => pointInPoly(q, c))));
  // stair corners: 0,1 at the top end, 2,3 at the bottom; people step off over the top edge
  for (const c of stairs) for (const [a, b] of [[c[1], c[2]], [c[3], c[0]]]) run(a, b, (q, d) => pointInPoly(q, pts) && !nearWall(q, d));
  return out;
}
// the building footprint on one floor (every cell that is a room or a wall, not outside)
function footprintQuads(grid) {
  const { x0, y0, nx, ny, res, region } = grid, quads = [], open = new Map();
  for (let j = 0; j < ny; j++) {
    let i = 0;
    while (i < nx) {
      if (region[j * nx + i] === 0) { i++; continue; }
      let e = i; while (e < nx && region[j * nx + e] !== 0) e++;
      const key = i + ':' + e, prev = open.get(key);
      if (prev && prev.j === j) { prev.q[3] = y0 + (j + 1) * res; prev.j = j + 1; } else { const q = [x0 + i * res, y0 + j * res, x0 + e * res, y0 + (j + 1) * res]; quads.push(q); open.set(key, { q, j: j + 1 }); }
      i = e;
    }
  }
  return quads;
}
function quadGeometry(quads, y, uvScale) {
  const pos = [], uv = [], idx = [];
  for (const [ax, ay, bx, by] of quads) {
    const n = pos.length / 3;
    pos.push(ax, y, ay, bx, y, ay, bx, y, by, ax, y, by);
    uv.push(ax / uvScale, -ay / uvScale, bx / uvScale, -ay / uvScale, bx / uvScale, -by / uvScale, ax / uvScale, -by / uvScale);
    idx.push(n, n + 2, n + 1, n, n + 3, n + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function createViewer(canvas, hooks = {}) {
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.75 : 2));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 400);
  camera.rotation.order = 'YXZ';
  const root = new THREE.Group(); scene.add(root);

  const hemi = new THREE.HemisphereLight(0xdfe9f5, 0x8a8070, 1); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2); sun.castShadow = true;
  sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  scene.add(sun); scene.add(sun.target);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(80, 48), new THREE.MeshStandardMaterial({ color: 0xd9ddd0, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.03; ground.receiveShadow = true; scene.add(ground);

  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true; orbit.dampingFactor = 0.08;
  orbit.addEventListener('start', () => { st.userOrbit = true; }); orbit.maxPolarAngle = Math.PI * 0.49; orbit.minDistance = 2; orbit.maxDistance = 80;

  const st = {
    mode: 'overview', floor: 0, showAbove: false, yaw: 0, pitch: -0.1, pos: new THREE.Vector2(), move: new THREE.Vector2(), keys: new Set(),
    project: null, analyses: [], bounds: null, colliders: [], itemGroups: new Map(), lamps: [], ceilings: [], uppers: [], white: [], labels: [], floorsRoot: [], sunInfo: { az: 180, el: 30 }, fitted: false, active: true, selected: null,
  };
  const EYE = 1.6, RADIUS = 0.2, SPEED = 1.5;
  let highlight = null;

  function clear() {
    root.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.userData.ownMap) o.material.map.dispose(); });
    root.clear(); st.itemGroups.clear(); st.lamps = []; st.colliders = []; st.ceilings = []; st.labels = []; st.floorsRoot = []; st.uppers = [];
    if (highlight) { scene.remove(highlight); highlight = null; }
  }

  // ------------------------------------------------------------------ build everything
  function rebuild(project, analyses, floorIdx) {
    clear();
    st.project = project; st.analyses = analyses; st.floor = floorIdx;
    const fm = getFloorMats();
    const wallSide = mat(0xf2f0ec, { roughness: 0.9, shadowSide: THREE.DoubleSide }), wallTop = mat(0x3d4043, { roughness: 0.9, shadowSide: THREE.DoubleSide });
    const wallMats = [wallSide, wallSide, wallTop, wallSide, wallSide, wallSide];
    const frameM = mat(0xfafafa, { roughness: 0.4 }), doorM = mat(0xf7f6f2, { roughness: 0.5 }), sillM = mat(0xe8e4dc, { roughness: 0.5 });
    const glassM = new THREE.MeshStandardMaterial({ color: 0xbfd9e6, transparent: true, opacity: 0.18, roughness: 0.05, metalness: 0.1, depthWrite: false });
    const roofM = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
    st.shadowOnly = roofM;
    const ceilM = new THREE.MeshStandardMaterial({ color: 0xf7f7f5, roughness: 0.95, side: THREE.BackSide }), slabM = new THREE.MeshStandardMaterial({ color: 0xf4f3f0, roughness: 0.9, shadowSide: THREE.DoubleSide });
    st.white = [ceilM, slabM];
    let bx0 = Infinity, bz0 = Infinity, bx1 = -Infinity, bz1 = -Infinity, topY = 0;
    project.floors.forEach((floor, fi) => {
      const grp = new THREE.Group(); grp.userData.floor = fi; root.add(grp); st.floorsRoot.push(grp);
      const loft = floor.loft, base = baseOf(project, fi), elev = floorElev(project, fi), H = roomHeight(project, fi), above = project.floors.some((f, i) => i > fi && !f.loft) && !loft;
      const an = analyses[fi];
      topY = Math.max(topY, elev + H);
      // tall rooms are cut open at about eye level in the overview; the rest of the wall still casts its shadow
      const here = base === baseOf(project, st.floor), top = loft ? H : here && st.floor !== fi ? project.floors[st.floor].loft.z + 1.15 : 2.6, cut = H > top + 0.15 ? top : Infinity;
      // ---- walls
      floor.walls.forEach((w, wi) => {
        const L = wallLen(w); if (L < 0.01) return;
        const [dx, dy] = wallDir(w), ang = Math.atan2(dy, dx), nx = -dy, ny = dx, ext = w.t / 2;
        const solidFloor = fi === st.floor || fi === baseOf(project, st.floor);
        const Ht = above ? H + SLAB - 0.004 - (wi % 5) * 0.0006 : H + (wi % 7) * 0.0007;
        const piece = (u0, u1, y0, y1, collide) => {
          if (u1 - u0 < 0.005 || y1 - y0 < 0.005) return;
          if (y1 > cut && y0 < cut) { piece(u0, u1, y0, cut, collide); piece(u0, u1, cut, y1, false); return; }
          const m = new THREE.Mesh(new THREE.BoxGeometry(u1 - u0, y1 - y0, w.t), wallMats);
          if (y0 >= cut) { m.userData.solid = wallMats; m.userData.fi = fi; st.uppers.push(m); }
          const uc = (u0 + u1) / 2;
          m.position.set(w.a[0] + dx * uc, elev + (y0 + y1) / 2, w.a[1] + dy * uc); m.rotation.y = -ang;
          m.castShadow = true; m.receiveShadow = true; grp.add(m);
          if (collide && solidFloor) st.colliders.push({ a: [w.a[0] + dx * u0, w.a[1] + dy * u0], b: [w.a[0] + dx * u1, w.a[1] + dy * u1], r: w.t / 2 });
        };
        const ops = [...(w.openings || [])].sort((p, q) => p.pos - q.pos);
        let u = -ext;
        for (const o of ops) {
          const o0 = Math.max(u, o.pos - o.w / 2), o1 = Math.min(L + ext, o.pos + o.w / 2);
          if (o1 <= o0) continue;
          piece(u, o0, 0, Ht, true);
          const sill = o.sill || 0, head = Math.min(H - 0.02, sill + o.h);
          if (sill > 0.01) piece(o0, o1, 0, sill, true);
          piece(o0, o1, head, Ht, false);
          if (o.type === 'window' || o.type === 'entrance') { if (solidFloor) st.colliders.push({ a: [w.a[0] + dx * o0, w.a[1] + dy * o0], b: [w.a[0] + dx * o1, w.a[1] + dy * o1], r: w.t / 2 }); }
          // ---- opening contents
          const ow = o1 - o0, oh = head - sill, uc = (o0 + o1) / 2;
          const cx = w.a[0] + dx * uc, cz = w.a[1] + dy * uc;
          const og = new THREE.Group(); og.position.set(cx, elev, cz); og.rotation.y = -ang; grp.add(og);
          const fbox = (bw, bh, bd, x, y0, z, m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), m); b.position.set(x, y0 + bh / 2, z); b.castShadow = m !== glassM; b.receiveShadow = true; og.add(b); return b; };
          if (o.type === 'window') {
            const fw = 0.05, fd = Math.min(0.08, w.t);
            fbox(ow, fw, fd, 0, sill, 0, frameM); fbox(ow, fw, fd, 0, head - fw, 0, frameM);
            fbox(fw, oh, fd, -ow / 2 + fw / 2, sill, 0, frameM); fbox(fw, oh, fd, ow / 2 - fw / 2, sill, 0, frameM);
            if (ow > 1.0) fbox(fw * 0.8, oh, fd, 0, sill, 0, frameM);
            const gl = fbox(ow - 2 * fw, oh - 2 * fw, 0.012, 0, sill + fw, 0, glassM); gl.castShadow = false; gl.renderOrder = 2;
            const info = an?.openingsInfo.find((q) => q.o === o);
            if (info?.out) { const inside = -(info.out[0] * nx + info.out[1] * ny); fbox(ow + 0.06, 0.025, 0.2, 0, sill - 0.025, inside * (w.t / 2 + 0.05), sillM); }
          } else if (o.type === 'door' || o.type === 'entrance' || o.type === 'balconyDoor') {
            const lw = ow - 0.04, lh = oh - 0.02, hingeU = (o.hinge ? 1 : -1) * (ow / 2 - 0.02), side = o.side || 1;
            fbox(0.04, oh, w.t + 0.01, -ow / 2 + 0.02, sill, 0, frameM); fbox(0.04, oh, w.t + 0.01, ow / 2 - 0.02, sill, 0, frameM); fbox(ow, 0.04, w.t + 0.01, 0, head - 0.04, 0, frameM);
            const leaf = new THREE.Group(); og.add(leaf);
            if (o.type === 'balconyDoor') {
              const f2 = 0.06;
              for (const [bw, bh, x, y] of [[lw, f2, 0, 0], [lw, f2, 0, lh - f2], [f2, lh, -lw / 2 + f2 / 2, 0], [f2, lh, lw / 2 - f2 / 2, 0], [lw, 0.5, 0, 0]]) { const b = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, 0.05), frameM); b.position.set(x, y + bh / 2, 0); b.castShadow = true; leaf.add(b); }
              const gl = new THREE.Mesh(new THREE.BoxGeometry(lw - 2 * f2, lh - 0.5 - f2, 0.01), glassM); gl.position.set(0, 0.5 + (lh - 0.5 - f2) / 2, 0); leaf.add(gl);
            } else {
              const b = new THREE.Mesh(new THREE.BoxGeometry(lw, lh, 0.04), doorM); b.position.set(0, lh / 2, 0); b.castShadow = true; b.receiveShadow = true; leaf.add(b);
              const hd = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.02, 0.05), mat(0xb8bcc0, { metalness: 0.6, roughness: 0.3 })); hd.position.set(-Math.sign(hingeU) * (lw / 2 - 0.08), 1.0, 0); leaf.add(hd);
            }
            // leaf rotates about its hinge; entrance doors are shown closed
            const pivot = new THREE.Group(); og.add(pivot); pivot.position.set(hingeU, sill + 0.01, 0); og.remove(leaf); pivot.add(leaf);
            leaf.position.set(-Math.sign(hingeU) * lw / 2, 0, 0);
            if (o.type !== 'entrance') {
              pivot.position.z = side * (w.t / 2);
              pivot.rotation.y = -Math.sign(hingeU) * side * 88 * deg;
            }
          } else if (o.type === 'sliding') {
            const b = new THREE.Mesh(new THREE.BoxGeometry(ow, oh - 0.02, 0.03), doorM); b.position.set(-ow * 0.85, sill + (oh - 0.02) / 2, (o.side || 1) * (w.t / 2 + 0.03)); b.castShadow = true; og.add(b);
          }
          u = o1;
        }
        piece(u, L + ext, 0, Ht, true);
      });
      // ---- floors, ceilings and the invisible roof that makes walls cast indoor shadows
      const holes = [];
      const under = loft ? base : belowOf(project, fi);
      if (under >= 0) for (const it of project.floors[under].items) { const sp = itemSpec(it, project.custom); if (sp.model === (loft ? 'loftStair' : 'stairs')) holes.push(itemCorners(it.x, it.y, sp.w, sp.d, it.rot)); }
      if (an) for (const r of an.rooms) {
        if (r.area < 0.6) continue;
        const quads = roomQuads(an.grid, r.rid, holes);
        const kind = ROOM_FLOOR[r.type] || 'wood';
        const fl = new THREE.Mesh(quadGeometry(quads, elev + 0.001, fm.scale[kind]), fm[kind]); fl.receiveShadow = true; grp.add(fl);
        if (loft) for (const [ax, ay, bx, by] of quads) { const b = new THREE.Mesh(new THREE.BoxGeometry(bx - ax, LOFT_SLAB, by - ay), slabM); b.position.set((ax + bx) / 2, elev - LOFT_SLAB / 2, (ay + by) / 2); b.castShadow = true; b.receiveShadow = true; grp.add(b); }
        else { const ce = new THREE.Mesh(quadGeometry(quads, elev + H, 1), ceilM); ce.visible = false; grp.add(ce); st.ceilings.push({ m: ce, fi }); }
        for (const q of quads) { bx0 = Math.min(bx0, q[0]); bz0 = Math.min(bz0, q[1]); bx1 = Math.max(bx1, q[2]); bz1 = Math.max(bz1, q[3]); }
        // label
        if (r.area >= 1.5) {
          const c = document.createElement('canvas'); c.width = 512; c.height = 160; const g = c.getContext('2d');
          g.fillStyle = 'rgba(255,255,255,0.88)'; g.beginPath(); g.roundRect(6, 6, 500, 148, 30); g.fill();
          const title = r.name || (['other', 'storage', 'shaft'].includes(r.type) ? '' : hooks.roomName?.(r.type) || '');
          g.textAlign = 'center'; g.textBaseline = 'middle';
          if (title) { g.fillStyle = '#1f2a2c'; g.font = '600 54px system-ui, Helvetica, Arial, sans-serif'; g.fillText(title, 256, 60, 480); }
          g.fillStyle = title ? '#5b6466' : '#1f2a2c'; g.font = title ? '400 42px system-ui, Helvetica, Arial, sans-serif' : '600 54px system-ui, Helvetica, Arial, sans-serif';
          g.fillText(`${r.area.toFixed(1)} m²`, 256, title ? 118 : 82);
          const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, sizeAttenuation: false, toneMapped: false }));
          sp.userData.ownMap = true; sp.position.set(r.cx, elev + (loft ? 0.9 : Math.min(H, cut)) + 0.45, r.cy); sp.renderOrder = 10; sp.userData.small = r.area < 5; sp.userData.fi = fi;
          grp.add(sp); st.labels.push(sp);
        }
      }
      if (loft) {
        const railM = mat(0x2f3235, { metalness: 0.5, roughness: 0.4 }), rh = loft.rail ?? 0.9;
        for (const [p, q] of loftRails(loft.pts, project.floors[base].walls, holes)) {
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]), rg = new THREE.Group(); rg.position.set((p[0] + q[0]) / 2, elev, (p[1] + q[1]) / 2); rg.rotation.y = -Math.atan2(q[1] - p[1], q[0] - p[0]); grp.add(rg);
          const bar = (w, h, d, x, y) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), railM); b.position.set(x, y, 0); b.castShadow = true; rg.add(b); };
          bar(len, 0.04, 0.05, 0, rh - 0.02); bar(len, 0.025, 0.03, 0, 0.09);
          for (let k = 0, n = Math.max(1, Math.round(len / 0.1)); k <= n; k++) bar(k % 10 && k !== n ? 0.012 : 0.035, rh - 0.04, k % 10 && k !== n ? 0.012 : 0.035, -len / 2 + (len * k) / n, (rh - 0.04) / 2);
          if (fi === st.floor) st.colliders.push({ a: p, b: q, r: 0.04 });
        }
      }
      if (an?.grid && !loft) {
        const roof = new THREE.Mesh(quadGeometry(footprintQuads(an.grid), elev + H + 0.005, 1), roofM);
        roof.castShadow = true; roof.userData.roof = true; grp.add(roof);
      }
      // ---- balconies
      for (const b of floor.balconies || []) {
        if (b.pts.length < 3) continue;
        const shape = new THREE.Shape(b.pts.map(([x, y]) => new THREE.Vector2(x, -y)));
        const slab = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }), mat(0xbdbab4, { roughness: 0.9 }));
        slab.rotation.x = -Math.PI / 2; slab.position.y = elev - 0.2; slab.castShadow = true; slab.receiveShadow = true; grp.add(slab);
        const rh = b.railing ?? 1.1, railM = mat(0x2f3235, { metalness: 0.5, roughness: 0.4 });
        for (let i = 0; i < b.pts.length; i++) {
          const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length], mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
          if (floor.walls.some((w) => distToSeg(mid, w.a, w.b) < w.t / 2 + 0.25)) continue;     // edge against the building
          const len = Math.hypot(q[0] - p[0], q[1] - p[1]), a2 = Math.atan2(q[1] - p[1], q[0] - p[0]);
          const rg = new THREE.Group(); rg.position.set(mid[0], elev - 0.04, mid[1]); rg.rotation.y = -a2; grp.add(rg);
          const top = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.06), railM); top.position.y = rh - 0.025; top.castShadow = true; rg.add(top);
          const panel = new THREE.Mesh(new THREE.BoxGeometry(len, rh - 0.15, 0.012), glassM); panel.position.y = 0.05 + (rh - 0.15) / 2; rg.add(panel);
          for (let k = 0, n = Math.max(1, Math.round(len / 1.2)); k <= n; k++) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.04, rh, 0.04), railM); post.position.set(-len / 2 + (len * k) / n, rh / 2, 0); post.castShadow = true; rg.add(post); }
          if (fi === st.floor) st.colliders.push({ a: p, b: q, r: 0.05 });
        }
        for (const [x, y] of b.pts) { bx0 = Math.min(bx0, x); bz0 = Math.min(bz0, y); bx1 = Math.max(bx1, x); bz1 = Math.max(bz1, y); }
      }
      // ---- items
      for (const it of floor.items) {
        const spec = itemSpec(it, project.custom);
        if (spec.listOnly) continue;
        if (spec.model === 'stairs') spec.h = H + (above ? SLAB : 0);
        if (spec.model === 'loftStair') { const l = loftsOf(project, fi)[0]; if (l) spec.h = project.floors[l].loft.z; }
        if (spec.model === 'curtain') spec.h = H;
        const g = build(spec);
        const y = spec.mount === 'ceiling' ? H : spec.mount === 'wall' ? spec.elev : (it.elev || 0);
        g.position.set(it.x, elev + y, it.y); g.rotation.y = -it.rot * deg;
        g.userData.itemId = it.id; g.userData.fi = fi;
        grp.add(g); st.itemGroups.set(it.id, g);
        if (fi === st.floor && y < 0.6) {
          const c = Math.cos(it.rot * deg), s = Math.sin(it.rot * deg);
          for (const [x1, z1, x2, z2] of g.userData.colliders ?? []) {
            const pts = [[x1, z1], [x2, z1], [x2, z2], [x1, z2]].map(([u, v]) => [it.x + u * c - v * s, it.y + u * s + v * c]);
            for (let k = 0; k < 4; k++) st.colliders.push({ a: pts[k], b: pts[(k + 1) % 4], r: 0 });
          }
        }
        const out = lampOutput(it, project.custom);
        if (out) {
          const la = g.userData.lightAt || [0, spec.h * 0.8, 0];
          let light;
          if (out.beam === 'spot') { light = new THREE.SpotLight(0xffffff, 0, 0, 0.75, 0.6, 2); light.target.position.set(it.x, elev, it.y); grp.add(light.target); }
          else light = new THREE.PointLight(0xffffff, 0, 0, 2);
          const lp = new THREE.Vector3(...la).applyAxisAngle(new THREE.Vector3(0, 1, 0), -it.rot * deg);
          light.position.set(it.x + lp.x, elev + y + lp.y, it.y + lp.z);
          grp.add(light);
          st.lamps.push({ id: it.id, light, glow: g.userData.glow || [], fi });
        }
      }
    });
    st.bounds = isFinite(bx0) ? { x0: bx0, z0: bz0, x1: bx1, z1: bz1, top: topY } : { x0: -5, z0: -5, x1: 5, z1: 5, top: 2.5 };
    // shadow camera covers the building
    const cx = (st.bounds.x0 + st.bounds.x1) / 2, cz = (st.bounds.z0 + st.bounds.z1) / 2, rad = Math.hypot(st.bounds.x1 - st.bounds.x0, st.bounds.z1 - st.bounds.z0) / 2 + 3 + topY;
    const sc = sun.shadow.camera; sc.left = -rad; sc.right = rad; sc.top = rad; sc.bottom = -rad; sc.near = Math.max(0.5, 58 - rad); sc.far = 62 + rad; sc.updateProjectionMatrix();
    sun.target.position.set(cx, 0, cz);
    ground.position.set(cx, -0.03, cz);
    applyVisibility(); updateLights(); setSun(st.sunInfo.az, st.sunInfo.el, st.sunInfo.northDeg);
    if (st.selected) select(st.selected, false);
    if (!st.fitted) { fitOverview(); st.fitted = true; }
    if (st.mode === 'walk') collide(st.pos);
  }

  function applyVisibility() {
    const walk = st.mode === 'walk', p = st.project, base = p ? baseOf(p, st.floor) : st.floor;
    // walking on a floor you see its lofts from below; standing on a loft you see the room it hangs in
    st.floorsRoot.forEach((g, fi) => { g.visible = fi <= st.floor || (st.showAbove && !walk) || (walk && p && baseOf(p, fi) === base); });
    for (const c of st.ceilings) c.m.visible = walk && c.fi === base;
    for (const m of st.uppers) m.material = walk || (st.showAbove && p && p.floors.some((f, i) => i > m.userData.fi && !f.loft)) || baseOf(p, m.userData.fi) !== base ? m.userData.solid : st.shadowOnly;
    for (const l of st.labels) l.visible = !walk && l.userData.fi === st.floor && !st.showAbove;
  }

  // ------------------------------------------------------------------ light
  let k = 0.01;
  function updateLights() {
    const p = st.project; if (!p) return;
    const base = baseOf(p, st.floor), an = st.analyses[base], near = [base, ...loftsOf(p, base)];
    const area = an ? an.rooms.filter((r) => r.area >= 0.6).reduce((s, r) => s + r.area, 0) : 20;
    let lm = 0;
    for (const fi of near) for (const it of p.floors[fi].items) { const o = lampOutput(it, p.custom); if (o) lm += o.lumen; }
    const dl = daylight(st.sunInfo.el);
    const skyIndoor = dl.sky * 0.025, lampAvg = (lm * 0.5) / Math.max(area, 5), lampBounce = (lm * 0.15) / Math.max(area, 5);
    const Eref = Math.max(18, skyIndoor + lampAvg);
    k = 2.2 / Eref;
    hemi.intensity = (skyIndoor + lampBounce + 1.5) * k + (st.mode === 'overview' ? 0.25 : 0.05);
    // light bounced off the floor reaches the ceiling and the underside of a loft
    for (const m of st.white) { m.emissive.copy(hemi.color).lerp(new THREE.Color(0xfff4e2), 0.5); m.emissiveIntensity = Math.min(0.34, hemi.intensity * 0.15); }
    const sunL = dl.direct * k;
    sun.intensity = st.sunInfo.el > 0 ? Math.min(sunL, st.mode === 'overview' ? 8 : 10) : 0;
    sun.castShadow = sun.intensity > 0;
    for (const L of st.lamps) {
      const it = p.floors[L.fi].items.find((i) => i.id === L.id), o = it && lampOutput(it, p.custom);
      if (!o) continue;
      const col = o.color ? new THREE.Color(o.color) : new THREE.Color().setRGB(...kelvinRGB(o.kelvin), THREE.SRGBColorSpace).lerp(new THREE.Color(1, 1, 1), 0.4);
      L.light.color.copy(col);
      const cd = L.light.isSpotLight ? o.lumen / (2 * Math.PI * (1 - Math.cos(0.75))) : o.lumen / (4 * Math.PI);
      L.light.intensity = cd * k;
      L.light.visible = L.fi <= st.floor || (st.mode === 'walk' && near.includes(L.fi));
      for (const g of L.glow) { g.emissive.copy(col); g.emissiveIntensity = o.lumen > 0 ? 0.4 + 1.6 * (o.lumen / Math.max(1, o.maxLumen)) : 0; }
    }
  }
  function setSun(az, el, northDeg) {
    st.sunInfo = { az, el, northDeg: northDeg ?? st.sunInfo.northDeg ?? 0 };
    const phi = (st.sunInfo.northDeg + az) * deg, ce = Math.cos(el * deg);
    const dir = new THREE.Vector3(Math.sin(phi) * ce, Math.sin(el * deg), -Math.cos(phi) * ce);
    sun.position.copy(sun.target.position).addScaledVector(dir, 60);
    sun.color.setRGB(...kelvinRGB(sunKelvin(el)), THREE.SRGBColorSpace).lerp(new THREE.Color(1, 1, 1), 0.35);
    const day = new THREE.Color(0x9cc3e6), dusk = new THREE.Color(0xe8a27a), night = new THREE.Color(0x10162a);
    const bg = el > 8 ? day : el > 0 ? dusk.clone().lerp(day, el / 8) : el > -6 ? night.clone().lerp(dusk, (el + 6) / 6) : night;
    scene.background = bg;
    hemi.color.copy(bg).lerp(new THREE.Color(0xffffff), 0.5);
    ground.material.color.set(el > 0 ? 0xd9ddd0 : 0x6d7166);
    updateLights();
  }

  // ------------------------------------------------------------------ camera
  function corners() {
    const b = st.bounds, out = [];
    const top = st.showAbove && st.project ? st.project.floors.length - 1 : st.floor;
    const yTop = !st.project ? 2.5 : st.project.floors[top].loft ? floorElev(st.project, top) + 1.15 : floorElev(st.project, top) + Math.min(2.6, st.project.floors[top].height);
    for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) for (const y of [0, yTop]) out.push(new THREE.Vector3(x, y, z));
    return out;
  }
  function fitOverview(insets = hooks.insets?.() || { top: 0.12, bottom: 0.2 }) {
    if (!st.bounds) return;
    resize(); st.userOrbit = false;
    const b = st.bounds, CX = (b.x0 + b.x1) / 2, CZ = (b.z0 + b.z1) / 2;
    const portrait = camera.aspect < 1, wide = b.x1 - b.x0 > b.z1 - b.z0;
    const polar = portrait ? 0.5 : 0.66, az = camera.aspect < 0.7 && wide ? Math.PI / 2 - 0.12 : 0.15;
    const yMin = -1 + 2 * insets.bottom, yMax = 1 - 2 * insets.top, xMax = 0.94;
    const elev = st.project ? floorElev(st.project, st.floor) : 0;
    orbit.target.set(CX, elev, CZ);
    const cs = corners().map((c) => { c.y += 0; return c; });
    const place = (d) => { camera.position.set(CX + d * Math.sin(polar) * Math.sin(az), elev + d * Math.cos(polar), CZ + d * Math.sin(polar) * Math.cos(az)); camera.lookAt(orbit.target); camera.updateMatrixWorld(); };
    const fits = () => cs.every((c) => { const v = c.clone().project(camera); return Math.abs(v.x) <= xMax && v.y >= yMin && v.y <= yMax && v.z < 1; });
    let lo = 2, hi = 120;
    for (let i = 0; i < 26; i++) { const mid = (lo + hi) / 2; place(mid); if (fits()) hi = mid; else lo = mid; }
    place(hi);
    const ys = cs.map((c) => c.clone().project(camera).y), mid = (Math.min(...ys) + Math.max(...ys)) / 2, want = (yMin + yMax) / 2;
    const shift = (mid - want) * Math.tan((camera.fov / 2) * deg) * camera.position.distanceTo(orbit.target) * 0.9;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion); up.y = 0;
    if (up.lengthSq() > 1e-6) { up.normalize().multiplyScalar(shift); orbit.target.add(up); camera.position.add(up); }
    orbit.update();
  }
  function scaleLabels() {
    const lh = (camera.aspect < 1 ? 0.03 : 0.036) * Math.tan((camera.fov / 2) * deg) / Math.tan(25 * deg);
    for (const sp of st.labels) { const kk = sp.userData.small ? 0.75 : 1; sp.scale.set(lh * kk * 3.2, lh * kk, 1); }
  }
  function spawn() {
    const an = st.analyses[st.floor]; if (!an) return;
    const rooms = an.rooms.filter((r) => r.area > 2).sort((a, b) => b.freeD - a.freeD);
    const pref = rooms.find((r) => r.type === 'hall') || rooms.find((r) => r.type === 'living') || rooms[0];
    if (!pref) return;
    st.pos.set(pref.freeAt[0], pref.freeAt[1]);
    const big = rooms.find((r) => r !== pref) || pref;
    st.yaw = Math.atan2(-(big.cx - st.pos.x), -(big.cy - st.pos.y)); st.pitch = -0.18;
  }
  function setMode(mode) {
    st.mode = mode;
    const walk = mode === 'walk';
    orbit.enabled = !walk;
    camera.fov = walk ? (camera.aspect < 1 ? 78 : 68) : 50; camera.near = walk ? 0.05 : 0.1; camera.updateProjectionMatrix();
    applyVisibility(); updateLights();
    if (walk) { spawn(); collide(st.pos); } else fitOverview();
  }
  function setFloor(fi) { st.floor = fi; }
  function collide(p) {
    for (let it = 0; it < 3; it++) for (const c of st.colliders) {
      const [ax, az] = c.a, [bx, bz] = c.b, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
      let t = ((p.x - ax) * dx + (p.y - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
      const cx = ax + t * dx, cz = az + t * dz, ex = p.x - cx, ez = p.y - cz, d = Math.hypot(ex, ez), R = RADIUS + c.r;
      if (d < R && d > 1e-6) { p.x = cx + (ex / d) * R; p.y = cz + (ez / d) * R; }
    }
  }

  // ------------------------------------------------------------------ input
  addEventListener('keydown', (e) => { if (e.target.closest('input,textarea,select')) return; st.keys.add(e.code); });
  addEventListener('keyup', (e) => st.keys.delete(e.code));
  const joy = document.getElementById('joy'), knob = joy?.querySelector('i');
  const ptrs = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect();
    const p = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), role: 'look' };
    if (st.mode === 'walk' && e.pointerType !== 'mouse' && e.clientX - r.left < r.width * 0.45 && joy) {
      p.role = 'joy'; joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('show');
    }
    ptrs.set(e.pointerId, p);
    if (st.mode === 'walk') canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (st.mode !== 'walk') return;
    if (p.role === 'joy') {
      let jx = e.clientX - p.x0, jy = e.clientY - p.y0; const r = Math.hypot(jx, jy), R = 48;
      if (r > R) { jx *= R / r; jy *= R / r; }
      knob.style.transform = `translate(${jx}px, ${jy}px)`; st.move.set(jx / R, -jy / R);
    } else { const kk = e.pointerType === 'mouse' ? 0.0042 : 0.0065; st.yaw += dx * kk; st.pitch = THREE.MathUtils.clamp(st.pitch + dy * kk, -1.2, 1.0); }
  });
  const endPtr = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId);
    if (p.role === 'joy') { st.move.set(0, 0); joy.classList.remove('show'); knob.style.transform = ''; }
    if (Math.hypot(e.clientX - p.x0, e.clientY - p.y0) < 8 && performance.now() - p.t < 400) pick(e.clientX, e.clientY);
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); st.move.set(0, 0); joy?.classList.remove('show'); });

  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(cx, cy) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hits = ray.intersectObjects(root.children, true).filter((h) => h.object.visible && h.object.material && h.object.material.colorWrite !== false && !(h.object.material.opacity < 0.3) && !h.object.isSprite);
    for (const h of hits) {
      let o = h.object;
      while (o && o !== root) { if (o.userData.itemId) { select(o.userData.itemId); hooks.onPick?.(o.userData.itemId, o.userData.fi); return; } o = o.parent; }
      break;   // first hit is a wall/floor
    }
    select(null); hooks.onPick?.(null);
  }
  function select(id, notify) {
    st.selected = id;
    if (highlight) { scene.remove(highlight); highlight.geometry.dispose(); highlight = null; }
    const g = id && st.itemGroups.get(id);
    if (!g) return;
    highlight = new THREE.BoxHelper(g, 0xe0703c); highlight.material.depthTest = false; highlight.renderOrder = 20; scene.add(highlight);
  }

  // ------------------------------------------------------------------ loop
  function resize() {
    const r = canvas.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
    renderer.setSize(r.width, r.height, false); camera.aspect = r.width / r.height;
    if (st.mode === 'walk') camera.fov = camera.aspect < 1 ? 78 : 68;
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(() => { const wasAspect = camera.aspect; resize(); if (st.mode === 'overview' && st.bounds && (!st.userOrbit || Math.abs(wasAspect - camera.aspect) > 0.2)) fitOverview(); }).observe(canvas);
  const timer = new THREE.Timer();
  const fwd = new THREE.Vector2(), right = new THREE.Vector2();
  renderer.setAnimationLoop(() => {
    if (!st.active) return;
    timer.update(); const dt = Math.min(timer.getDelta(), 0.05);
    const elev = st.project ? floorElev(st.project, st.floor) : 0;
    if (st.mode === 'walk') {
      let mx = st.move.x, my = st.move.y; const kk = st.keys;
      if (kk.has('KeyW') || kk.has('ArrowUp')) my += 1;
      if (kk.has('KeyS') || kk.has('ArrowDown')) my -= 1;
      if (kk.has('KeyA')) mx -= 1;
      if (kk.has('KeyD')) mx += 1;
      if (kk.has('ArrowLeft')) st.yaw += 1.8 * dt;
      if (kk.has('ArrowRight')) st.yaw -= 1.8 * dt;
      fwd.set(-Math.sin(st.yaw), -Math.cos(st.yaw)); right.set(Math.cos(st.yaw), -Math.sin(st.yaw));
      if (Math.hypot(mx, my) > 0.05) {
        const n = 1 / Math.max(1, Math.hypot(mx, my));
        st.pos.x += (fwd.x * my + right.x * mx) * n * SPEED * dt; st.pos.y += (fwd.y * my + right.y * mx) * n * SPEED * dt;
        collide(st.pos);
      }
      camera.position.set(st.pos.x, elev + EYE, st.pos.y); camera.rotation.set(st.pitch, st.yaw, 0);
    } else orbit.update();
    scaleLabels();
    if (highlight) highlight.update();
    renderer.render(scene, camera);
  });

  return {
    rebuild, updateLights, setSun, setMode, setFloor: (fi) => { setFloor(fi); applyVisibility(); updateLights(); if (st.mode === 'walk') { spawn(); } else fitOverview(); },
    select, fit: () => fitOverview(), resize,
    setActive: (a) => { st.active = a; if (a) resize(); },
    setShowAbove: (v) => { st.showAbove = v; applyVisibility(); },
    get mode() { return st.mode; }, state: st, camera, scene, renderer,
    focus(id) {
      const g = st.itemGroups.get(id); if (!g || st.mode === 'walk') return;
      const c = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3());
      const off = camera.position.clone().sub(orbit.target).setLength(7);
      orbit.target.copy(c); camera.position.copy(c).add(off); orbit.update();
    },
  };
}
