// Walkable 3D apartment: ajumenon.com/apartment-3d
// Build: npm i three esbuild && npx esbuild src/app.js --bundle --minify --format=esm --target=es2020 --outfile=app.min.js
// src/lib holds two three.js addons (OrbitControls, RoundedBoxGeometry), MIT licence, (c) three.js authors.
import * as THREE from 'three';
import { OrbitControls } from './lib/OrbitControls.js';
import { S, H, X, Z, walls, windows, bay, outline, bathFloor, doors, rooms, products, placements, extraListItems } from './data.js';
import { builders, mat, box } from './builders.js';

const fmt = (n) => n == null ? 'price n/a' : n.toLocaleString('sv-SE') + ' kr';
const ownerLabel = { A: 'Person A', B: 'Person B', shared: 'Shared' };
const hooks = { select: () => {}, focus: () => {}, ready: false };

// ------------------------------------------------------------------ shopping list
function buildList() {
  const rows = [];
  placements.forEach((pl, idx) => { if (pl.p) rows.push({ key: pl.p, owner: pl.owner, idx }); });
  for (const e of extraListItems) rows.push({ key: e.p, owner: e.owner, idx: null });
  const groups = [['A', 'Person A — bedroom'], ['B', 'Person B — living-room nook + walk-in closet'], ['shared', 'Shared — living room, kitchen, hall']];
  let html = '', total = 0;
  for (const [o, title] of groups) {
    const list = rows.filter((r) => r.owner === o);
    const sub = list.reduce((s, r) => s + (products[r.key].price || 0), 0); total += sub;
    html += `<h4><span>${title}</span><span class="sub">${fmt(sub)}</span></h4><ul>`;
    for (const r of list) {
      const p = products[r.key];
      html += `<li ${r.idx != null ? `data-idx="${r.idx}"` : ''}><div><b>${p.name}</b><small>${p.store} · ${p.size}</small></div><div class="pr">${fmt(p.price)}<a href="${p.url}" target="_blank" rel="noopener" aria-label="Open ${p.name} at ${p.store}">↗</a></div></li>`;
    }
    html += '</ul>';
  }
  document.getElementById('listBody').innerHTML = html;
  document.getElementById('total').textContent = fmt(total);
  document.getElementById('totalBtn').textContent = '· ' + fmt(total);
  document.querySelectorAll('#listBody li[data-idx]').forEach((li) => li.addEventListener('click', (e) => {
    if (e.target.closest('a') || !hooks.ready) return; hooks.focus(+li.dataset.idx);
  }));
}
function closeSheets() { document.querySelectorAll('.sheet').forEach((s) => s.classList.remove('show')); }
document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => {
  const s = document.getElementById(b.dataset.open), was = s.classList.contains('show');
  closeSheets(); hooks.select(null); if (!was) s.classList.add('show');
}));
document.querySelectorAll('.sheet .close').forEach((b) => b.addEventListener('click', closeSheets));
let hintTimer;
function hint(text) {
  const h = document.getElementById('hint'); h.textContent = text; h.classList.add('show');
  clearTimeout(hintTimer); hintTimer = setTimeout(() => h.classList.remove('show'), 4500);
}

buildList();

const webglOK = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; } })();
function no3D(msg) {
  const n = document.getElementById('no3d'); n.hidden = false;
  if (msg) n.querySelector('small').textContent = msg;
  document.querySelector('.seg').style.display = 'none';
  document.querySelector('.rooms').style.display = 'none';
}
if (!webglOK) no3D();
else { try { start3D(); } catch (e) { console.error(e); no3D('3D failed to start on this browser: ' + e.message); } }

function start3D() {
  // ------------------------------------------------------------------ renderer / scene
  const canvas = document.getElementById('scene');
  const isTouch = matchMedia('(pointer: coarse)').matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1.75 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xeef0ec);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.05, 200);
  camera.rotation.order = 'YXZ';

  scene.add(new THREE.HemisphereLight(0xffffff, 0xcab9a0, 1.35));
  const sun = new THREE.DirectionalLight(0xfff1dc, 1.7);
  sun.position.set(14, 18, 12);
  sun.target.position.set(5.5, 0, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(isTouch ? 1024 : 2048, isTouch ? 1024 : 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 60 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));

  const CX = X(470), CZ = Z(1106);           // apartment centre (m)

  // ------------------------------------------------------------------ textures
  function canvasTex(draw, size = 512) {
    const c = document.createElement('canvas'); c.width = c.height = size;
    draw(c.getContext('2d'), size);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  const woodTex = canvasTex((g, s) => {
    let seed = 3; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const rows = 8, rh = s / rows;
    for (let i = 0; i < rows; i++) {
      let x = -r() * s;
      while (x < s) {
        const len = s * (0.35 + r() * 0.4), l = 74 + r() * 10;
        g.fillStyle = `hsl(33, ${38 + r() * 10}%, ${l}%)`;
        g.fillRect(x, i * rh, len, rh);
        g.globalAlpha = 0.08; g.fillStyle = '#6b4a2b';
        for (let k = 0; k < 6; k++) g.fillRect(x, i * rh + r() * rh, len, 1);
        g.globalAlpha = 1; g.fillStyle = 'rgba(90,60,30,0.35)';
        g.fillRect(x, i * rh, 1.5, rh);
        x += len;
      }
      g.fillStyle = 'rgba(90,60,30,0.3)'; g.fillRect(0, i * rh, s, 1.5);
    }
  });
  woodTex.repeat.set(0.62, 0.62);                 // 512 px texture ≈ 1.6 m
  const tileTex = canvasTex((g, s) => {
    g.fillStyle = '#d9dbd9'; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#b9bcbb'; g.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * s / 4, 0); g.lineTo(i * s / 4, s); g.stroke(); g.beginPath(); g.moveTo(0, i * s / 4); g.lineTo(s, i * s / 4); g.stroke(); }
  });
  tileTex.repeat.set(1.25, 1.25);

  // ------------------------------------------------------------------ geometry helpers
  const shapeFrom = (poly) => new THREE.Shape(poly.map(([px, py]) => new THREE.Vector2(X(px), -Z(py))));
  function extrude(poly, y0, y1, material) {
    const geo = new THREE.ExtrudeGeometry(shapeFrom(poly), { depth: y1 - y0, bevelEnabled: false });
    const m = new THREE.Mesh(geo, material);
    m.rotation.x = -Math.PI / 2; m.position.y = y0;
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  function flat(poly, y, material) {
    const m = new THREE.Mesh(new THREE.ShapeGeometry(shapeFrom(poly)), material);
    m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
    return m;
  }

  // ------------------------------------------------------------------ the flat
  const flatRoot = new THREE.Group(); scene.add(flatRoot);
  const wallMat = mat(0xf6f4ef, { roughness: 0.9 });
  const extMat = mat(0xe7e3db, { roughness: 0.9 });
  const shaftMat = mat(0xe4e1da, { roughness: 0.9 });
  const colliderSegs = [];
  function addPolySegs(pts) { for (let i = 0; i < pts.length; i++) colliderSegs.push([pts[i], pts[(i + 1) % pts.length]]); }

  for (const w of walls) {
    const m = extrude(w.poly, w.y0, w.y1, w.tag === 'shaft' ? shaftMat : w.tag === 'ext' ? extMat : wallMat);
    if (w.kind === 'lintel') m.userData.lintel = true;
    flatRoot.add(m);
    if (w.kind !== 'lintel') addPolySegs(w.poly.map(([px, py]) => [X(px), Z(py)]));
  }
  // floors
  const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48), mat(0xe4e3dc, { roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.position.set(CX, -0.02, CZ); ground.receiveShadow = true; scene.add(ground);
  flatRoot.add(flat(outline, 0, new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.65 })));
  flatRoot.add(flat(bathFloor, 0.003, new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.4 })));
  const ceiling = flat(outline, H, mat(0xfbfbf9, { roughness: 1, side: THREE.BackSide }));
  ceiling.receiveShadow = false; ceiling.visible = false; flatRoot.add(ceiling);

  // windows
  const glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe4ee, transparent: true, opacity: 0.22, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide, depthWrite: false });
  const frameMat = mat(0xffffff, { roughness: 0.4 });
  function windowPane(a, b, sill, head, thick = 0.12, mullions = 1) {
    const ax = X(a[0]), az = Z(a[1]), bx = X(b[0]), bz = Z(b[1]);
    const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
    const g = new THREE.Group(); g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = -ang;
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(len, head - sill), glassMat);
    glass.position.y = (sill + head) / 2; glass.renderOrder = 5; g.add(glass);
    box(g, len, 0.05, thick, frameMat, 0, sill, 0); box(g, len, 0.05, thick, frameMat, 0, head - 0.05, 0);
    for (const s of [-1, 1]) box(g, 0.05, head - sill, thick, frameMat, s * (len / 2 - 0.025), sill, 0);
    for (let i = 1; i <= mullions; i++) box(g, 0.04, head - sill, thick * 0.8, frameMat, -len / 2 + (len * i) / (mullions + 1), sill, 0);
    box(g, len, 0.025, 0.22, mat(0xf2f0ea), 0, sill - 0.025, 0);                      // window board
    flatRoot.add(g);
  }
  for (const w of windows) windowPane(w.a, w.b, w.sill, w.head, 0.1, Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]) > 60 ? 1 : 0);
  // bay window: sill + head blocks, glass, posts
  {
    const t = bay.thick / S;
    for (let i = 0; i < bay.pts.length - 1; i++) {
      const [a, b] = [bay.pts[i], bay.pts[i + 1]];
      const ax = X(a[0]), az = Z(a[1]), bx = X(b[0]), bz = Z(b[1]);
      const len = Math.hypot(bx - ax, bz - az), ang = Math.atan2(bz - az, bx - ax);
      const g = new THREE.Group(); g.position.set((ax + bx) / 2, 0, (az + bz) / 2); g.rotation.y = -ang;
      box(g, len, bay.sill, t + 0.06, extMat, 0, 0, 0);
      const lin = box(g, len, H - bay.head, t + 0.06, extMat, 0, bay.head, 0); lin.userData.lintel = true;
      flatRoot.add(g);
      windowPane(a, b, bay.sill, bay.head, 0.09, 1);
      // collision along the bay
      const nx = -Math.sin(ang) * (t / 2 + 0.03), nz = Math.cos(ang) * (t / 2 + 0.03);
      colliderSegs.push([[ax + nx, az + nz], [bx + nx, bz + nz]], [[ax - nx, az - nz], [bx - nx, bz - nz]]);
    }
    for (const p of bay.pts.slice(1, 3)) { const g = new THREE.Group(); box(g, 0.14, H, 0.14, extMat, X(p[0]), 0, Z(p[1])); flatRoot.add(g); }
  }
  // doors
  for (const d of doors) {
    const hx = X(d.hinge[0]), hz = Z(d.hinge[1]), tx = X(d.to[0]), tz = Z(d.to[1]);
    const len = Math.hypot(tx - hx, tz - hz), ang = Math.atan2(tz - hz, tx - hx);
    const g = new THREE.Group(); g.position.set((hx + tx) / 2, 0, (hz + tz) / 2); g.rotation.y = -ang;
    box(g, len, 2.04, 0.04, mat(d.open ? 0xfbfaf8 : 0x5c5953, { roughness: 0.45 }), 0, 0.005, 0);
    box(g, 0.12, 0.02, 0.05, mat(0xb8bcc0, { metalness: 0.7, roughness: 0.3 }), len / 2 - 0.08, 1.0, d.open ? 0.04 : -0.04, false);
    flatRoot.add(g);
    if (!d.open) colliderSegs.push([[hx, hz], [tx, tz]]);
  }

  // ------------------------------------------------------------------ furniture
  const furnRoot = new THREE.Group(); scene.add(furnRoot);
  const itemGroups = [];                       // {group, key, owner, room}
  function roomToWorld(room, lx, lz) { const o = rooms[room].o; return [X(o[0]) + lx, Z(o[1]) + lz]; }
  placements.forEach((pl, idx) => {
    const g = builders[pl.b](pl);
    const [wx, wz] = roomToWorld(pl.room, pl.x, pl.z);
    g.position.set(wx, 0, wz);
    g.rotation.y = THREE.MathUtils.degToRad(pl.rot);
    furnRoot.add(g);
    g.userData.placement = idx;
    if (pl.p) { g.userData.product = pl.p; itemGroups.push({ group: g, key: pl.p, owner: pl.owner, room: pl.room, idx }); }
    // colliders (local rects -> world polygons)
    const rects = g.userData.colliders ?? [];
    const c = Math.cos(g.rotation.y), s = Math.sin(g.rotation.y);
    for (const [x1, z1, x2, z2] of rects) {
      const pts = [[x1, z1], [x2, z1], [x2, z2], [x1, z2]].map(([x, z]) => [wx + x * c + z * s, wz - x * s + z * c]);
      addPolySegs(pts);
    }
  });

  // room labels (overview only)
  const labelRoot = new THREE.Group(); scene.add(labelRoot);
  for (const [key, r] of Object.entries(rooms)) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 160;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(255,255,255,0.88)'; g.beginPath(); g.roundRect(6, 6, 500, 148, 30); g.fill();
    g.fillStyle = '#1f2a2c'; g.font = '600 56px Inter, Helvetica, Arial, sans-serif'; g.textAlign = 'center';
    g.fillText(r.name, 256, 72);
    g.fillStyle = '#5b6466'; g.font = '400 40px Inter, Helvetica, Arial, sans-serif';
    g.fillText(`${r.sv} · ${r.area.toFixed(1)} m²`, 256, 125);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, sizeAttenuation: false }));
    const small = key === 'klk' || key === 'wc';
    sp.userData.small = small;
    const [lx, lz] = roomToWorld(key, r.label[0], r.label[1]);
    sp.position.set(lx, H + 0.45, lz); sp.renderOrder = 10;
    labelRoot.add(sp);
  }

  // ------------------------------------------------------------------ controls
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true; orbit.dampingFactor = 0.08;
  orbit.maxPolarAngle = Math.PI * 0.47; orbit.minDistance = 3; orbit.maxDistance = 40;
  orbit.target.set(CX, 0.4, CZ);

  const state = { mode: 'overview', yaw: 0, pitch: -0.08, pos: new THREE.Vector2(), move: new THREE.Vector2(), keys: new Set() };
  const EYE = 1.6, RADIUS = 0.2, SPEED = 1.5;

  const bboxCorners = [];
  for (const x of [X(222), X(719)]) for (const z of [Z(928), Z(1285)]) for (const y of [0, H]) bboxCorners.push(new THREE.Vector3(x, y, z));
  function fitOverview() {
    const portrait = camera.aspect < 1;
    const polar = portrait ? 0.5 : 0.68, az = portrait ? 1.5 : 0.12;   // portrait: view from the east so the long side runs up the screen
    const yMin = portrait ? -0.6 : -0.72, yMax = portrait ? 0.7 : 0.8, xMax = 0.94;
    orbit.target.set(CX, 0, CZ);
    const place = (d) => {
      camera.position.set(CX + d * Math.sin(polar) * Math.sin(az), d * Math.cos(polar), CZ + d * Math.sin(polar) * Math.cos(az));
      camera.lookAt(orbit.target); camera.updateMatrixWorld();
    };
    const fits = () => bboxCorners.every((c) => { const v = c.clone().project(camera); return Math.abs(v.x) <= xMax && v.y >= yMin && v.y <= yMax && v.z < 1; });
    let lo = 3, hi = 80;
    for (let i = 0; i < 28; i++) { const mid = (lo + hi) / 2; place(mid); if (fits()) hi = mid; else lo = mid; }
    place(hi);
    // nudge the target so the model sits in the middle of the free area between header and dock
    const ys = bboxCorners.map((c) => c.clone().project(camera).y), mid = (Math.min(...ys) + Math.max(...ys)) / 2, want = (yMin + yMax) / 2;
    const shift = (mid - want) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * camera.position.distanceTo(orbit.target) * 0.9;
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    up.y = 0; if (up.lengthSq() > 1e-6) { up.normalize().multiplyScalar(shift); orbit.target.add(up); camera.position.add(up); }
    const lh = (portrait ? 0.04 : 0.042) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / Math.tan(THREE.MathUtils.degToRad(25));
    for (const sp of labelRoot.children) { const k = sp.userData.small ? 0.78 : 1; sp.scale.set(lh * k * 3.2, lh * k, 1); }
    orbit.update();
  }
  function setMode(mode, roomKey) {
    state.mode = mode;
    const walk = mode === 'walk';
    orbit.enabled = !walk;
    ceiling.visible = walk; labelRoot.visible = !walk;
    camera.fov = walk ? (camera.aspect < 1 ? 88 : 72) : 50; camera.near = walk ? 0.05 : 0.1; camera.updateProjectionMatrix();
    document.body.classList.toggle('walking', walk);
    document.querySelectorAll('[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === mode));
    if (walk) teleport(roomKey || 'hall'); else fitOverview();
    hint(walk ? (isTouch ? 'Left thumb: move · Right thumb: look · Tap furniture for details' : 'WASD / arrows to move · drag to look · click furniture for details')
              : (isTouch ? 'Drag to orbit · pinch to zoom · tap furniture for details' : 'Drag to orbit · scroll to zoom · click furniture for details'));
  }
  function teleport(key) {
    const r = rooms[key]; const [x, z] = roomToWorld(key, r.spawn[0], r.spawn[1]);
    state.pos.set(x, z); state.yaw = r.spawn[2]; state.pitch = r.spawn[3] ?? -0.12;
    document.querySelectorAll('.rooms button').forEach((b) => b.classList.toggle('on', b.dataset.room === key));
  }
  function collide(p) {
    for (let it = 0; it < 3; it++) {
      for (const [[ax, az], [bx, bz]] of colliderSegs) {
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
        let t = ((p.x - ax) * dx + (p.y - az) * dz) / l2; t = Math.max(0, Math.min(1, t));
        const cx = ax + t * dx, cz = az + t * dz, ex = p.x - cx, ez = p.y - cz, d = Math.hypot(ex, ez);
        if (d < RADIUS && d > 1e-6) { p.x = cx + (ex / d) * RADIUS; p.y = cz + (ez / d) * RADIUS; }
      }
    }
  }
  // keyboard
  addEventListener('keydown', (e) => { if (e.target.closest('input,textarea')) return; state.keys.add(e.code); });
  addEventListener('keyup', (e) => state.keys.delete(e.code));

  // pointer: look / joystick / tap
  const joy = document.getElementById('joy'), knob = joy.querySelector('i');
  const ptrs = new Map();
  canvas.addEventListener('pointerdown', (e) => {
    const p = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t: performance.now(), role: 'look' };
    if (state.mode === 'walk' && e.pointerType !== 'mouse' && e.clientX < innerWidth * 0.45) {
      p.role = 'joy'; joy.style.left = e.clientX + 'px'; joy.style.top = e.clientY + 'px'; joy.classList.add('show');
    }
    ptrs.set(e.pointerId, p);
    if (state.mode === 'walk') canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (state.mode !== 'walk') return;
    if (p.role === 'joy') {
      let jx = e.clientX - p.x0, jy = e.clientY - p.y0; const r = Math.hypot(jx, jy), R = 48;
      if (r > R) { jx *= R / r; jy *= R / r; }
      knob.style.transform = `translate(${jx}px, ${jy}px)`;
      state.move.set(jx / R, -jy / R);
    } else {
      const k = e.pointerType === 'mouse' ? 0.0042 : 0.0065;
      state.yaw += dx * k; state.pitch = THREE.MathUtils.clamp(state.pitch + dy * k, -1.2, 1.0);
    }
  });
  function endPtr(e) {
    const p = ptrs.get(e.pointerId); if (!p) return; ptrs.delete(e.pointerId);
    if (p.role === 'joy') { state.move.set(0, 0); joy.classList.remove('show'); knob.style.transform = ''; }
    const moved = Math.hypot(e.clientX - p.x0, e.clientY - p.y0);
    if (moved < 8 && performance.now() - p.t < 400) pick(e.clientX, e.clientY);
  }
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', (e) => { ptrs.delete(e.pointerId); state.move.set(0, 0); joy.classList.remove('show'); });

  // ------------------------------------------------------------------ picking + info card
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let highlight = null;
  function pick(cx, cy) {
    ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const targets = [furnRoot, flatRoot];
    const hits = ray.intersectObjects(targets, true).filter((h) => h.object.visible && !(h.object.material && h.object.material.opacity < 0.3));
    for (const h of hits) {
      let o = h.object;
      while (o && o !== furnRoot && o !== flatRoot) { if (o.userData.product) return select(o); o = o.parent; }
      if (o === flatRoot) break;                               // a wall is in front
    }
    select(null);
  }
  function select(group) {
    if (highlight) { scene.remove(highlight); highlight.geometry.dispose(); highlight = null; }
    const card = document.getElementById('card');
    if (!group) { card.classList.remove('show'); return; }
    const it = itemGroups.find((i) => i.group === group);
    const pr = products[it.key];
    highlight = new THREE.BoxHelper(group, 0xe0703c); highlight.material.depthTest = false; highlight.renderOrder = 20;
    scene.add(highlight);
    card.querySelector('.store').textContent = pr.store;
    card.querySelector('h3').textContent = pr.name;
    card.querySelector('.detail').textContent = pr.detail;
    card.querySelector('.size').textContent = pr.size;
    card.querySelector('.who').textContent = ownerLabel[it.owner] + ' · ' + rooms[it.room].name;
    card.querySelector('.price').textContent = fmt(pr.price);
    const a = card.querySelector('a'); a.href = pr.url; a.textContent = `Open at ${pr.store} ↗`;
    card.classList.add('show');
  }
  document.querySelector('#card .x').onclick = () => select(null);
  function focusItem(idx) {
    const it = itemGroups.find((i) => i.idx === idx);
    if (!it) return;
    closeSheets();
    if (state.mode === 'walk') setMode('overview');
    const b = new THREE.Box3().setFromObject(it.group), c = b.getCenter(new THREE.Vector3());
    const off = camera.position.clone().sub(orbit.target).setLength(7.5);
    tween(orbit.target.clone(), c, camera.position.clone(), c.clone().add(off));
    select(it.group);
  }
  let tw = null;
  function tween(t0, t1, p0, p1) { tw = { t0, t1, p0, p1, s: performance.now() }; }

  // ------------------------------------------------------------------ loop
  function resize() {
    const w = innerWidth, h = innerHeight;
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (state.mode === 'overview' && !tw) fitOverview();
  }
  addEventListener('resize', resize);
  resize();
  setMode('overview');

  const timer = new THREE.Timer();
  const fwd = new THREE.Vector2(), right = new THREE.Vector2();
  renderer.setAnimationLoop(() => {
    timer.update(); const dt = Math.min(timer.getDelta(), 0.05);
    if (state.mode === 'walk') {
      let mx = state.move.x, my = state.move.y;
      const k = state.keys;
      if (k.has('KeyW') || k.has('ArrowUp')) my += 1;
      if (k.has('KeyS') || k.has('ArrowDown')) my -= 1;
      if (k.has('KeyA')) mx -= 1;
      if (k.has('KeyD')) mx += 1;
      if (k.has('ArrowLeft')) state.yaw += 1.8 * dt;
      if (k.has('ArrowRight')) state.yaw -= 1.8 * dt;
      fwd.set(-Math.sin(state.yaw), -Math.cos(state.yaw)); right.set(Math.cos(state.yaw), -Math.sin(state.yaw));
      const len = Math.min(1, Math.hypot(mx, my));
      if (len > 0.05) {
        const n = 1 / Math.max(1, Math.hypot(mx, my));
        state.pos.x += (fwd.x * my + right.x * mx) * n * SPEED * dt;
        state.pos.y += (fwd.y * my + right.y * mx) * n * SPEED * dt;
        collide(state.pos);
      }
      camera.position.set(state.pos.x, EYE, state.pos.y);
      camera.rotation.set(state.pitch, state.yaw, 0);
    } else {
      if (tw) {
        const t = Math.min(1, (performance.now() - tw.s) / 700), e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
        orbit.target.lerpVectors(tw.t0, tw.t1, e); camera.position.lerpVectors(tw.p0, tw.p1, e);
        if (t >= 1) tw = null;
      }
      orbit.update();
    }
    if (highlight) highlight.update();
    renderer.render(scene, camera);
  });
  document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => setMode(b.dataset.mode)));
  document.querySelectorAll('.rooms button').forEach((b) => b.addEventListener('click', () => {
    if (state.mode !== 'walk') setMode('walk', b.dataset.room); else teleport(b.dataset.room);
  }));
  hooks.select = select; hooks.focus = focusItem; hooks.ready = true;
    window.__app = { setMode, teleport, state, camera, scene, colliderSegs, itemGroups };
}
