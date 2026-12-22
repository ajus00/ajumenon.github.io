// 3D viewer: three.js scene, face highlighting, fold/unfold animation driven by the unfolding map.
import { V } from './step.js';

// resolve a CSS colour token (light-dark(), var()) to rgb via a probe element
export const cssVar = (el, name) => { const p = document.createElement('span'); p.style.cssText = `position:absolute;visibility:hidden;color:var(${name})`; el.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };

export class Viewer {
  constructor(host) {
    const T = window.THREE;
    this.T = T; this.host = host;
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.outputEncoding = T.sRGBEncoding;
    host.appendChild(this.renderer.domElement);
    this.renderer.domElement.setAttribute('aria-label', '3D view of the part. Drag to rotate, scroll or pinch to zoom.');
    this.renderer.domElement.setAttribute('role', 'img');
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(32, 1, 0.1, 1e6);
    this.controls = new T.OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true; this.controls.dampingFactor = 0.12;
    this.controls.addEventListener('change', () => this.request());
    const hemi = new T.HemisphereLight(0xffffff, 0x8a929e, 0.75); this.scene.add(hemi);
    this.key = new T.DirectionalLight(0xffffff, 0.85); this.scene.add(this.key);
    this.fill = new T.DirectionalLight(0xffffff, 0.3); this.scene.add(this.fill);
    this.group = new T.Group(); this.scene.add(this.group);
    this.lam = 1; this.hi = new Set(); this.hiSoft = new Set();
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.resize();
  }
  colors() {
    const el = this.host; const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const th = document.documentElement.dataset.theme; const isDark = th === 'dark' || (th !== 'light' && dark);
    return { base: new this.T.Color(isDark ? 0x9aa3b0 : 0xc4cad3), bend: new this.T.Color(isDark ? 0x7f8896 : 0xa9b1bd), hi: new this.T.Color().setStyle(cssVar(el, '--accent') || '#0a5bd3'), soft: new this.T.Color(isDark ? 0xc98b3a : 0xe0a24a), edge: new this.T.Color(isDark ? 0xe6e9ee : 0x2a2e35), edgeOpacity: isDark ? 0.55 : 0.5 };
  }
  resize() {
    const w = Math.max(10, this.host.clientWidth), h = Math.max(10, this.host.clientHeight);
    this.renderer.setSize(w, h, false); this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.request();
  }
  request() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(() => { this._raf = 0; this.controls.update(); this.renderer.render(this.scene, this.camera); });
  }
  clear() { while (this.group.children.length) { const c = this.group.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); } this.model = null; }
  // mesh: occt-style {attributes:{position,normal}, index, brep_faces:[{first,last}]}; an: analysis; folder: makeFolder(an) or null
  setModel(mesh, an, folder) {
    const T = this.T; this.clear();
    const pos = mesh.attributes.position.array, nor = mesh.attributes.normal ? mesh.attributes.normal.array : null, idx = mesh.index.array;
    const nTri = idx.length / 3;
    const P = new Float32Array(nTri * 9), N = new Float32Array(nTri * 9), C = new Float32Array(nTri * 9); const faceOfTri = new Int32Array(nTri).fill(-1);
    (mesh.brep_faces || []).forEach((bf, fi) => { for (let t = bf.first; t <= bf.last; t++) faceOfTri[t] = fi; });
    for (let t = 0; t < nTri; t++) for (let k = 0; k < 3; k++) { const v = idx[3 * t + k]; for (let c = 0; c < 3; c++) { P[9 * t + 3 * k + c] = pos[3 * v + c]; N[9 * t + 3 * k + c] = nor ? nor[3 * v + c] : 0; } }
    const geo = new T.BufferGeometry();
    geo.setAttribute('position', new T.BufferAttribute(P, 3)); geo.setAttribute('normal', new T.BufferAttribute(N, 3)); geo.setAttribute('color', new T.BufferAttribute(C, 3));
    if (!nor) geo.computeVertexNormals();
    const mat = new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.25, roughness: 0.48, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
    const m = new T.Mesh(geo, mat); this.group.add(m);
    // B-rep edges as crisp lines
    const segs = []; const edgeOwner = [];
    for (const e of an.edges || []) { const fs = new Set(e.faces.map(x => x.f)); if (fs.size < 2 && e.faces.length > 1) continue; const pts = e.pts; for (let i = 0; i + 1 < pts.length; i++) { segs.push(pts[i], pts[i + 1]); edgeOwner.push([...fs][0]); } }
    const EP = new Float32Array(segs.length * 3); segs.forEach((p, i) => { EP[3 * i] = p[0]; EP[3 * i + 1] = p[1]; EP[3 * i + 2] = p[2]; });
    const eg = new T.BufferGeometry(); eg.setAttribute('position', new T.BufferAttribute(EP, 3));
    const em = new T.LineBasicMaterial({ transparent: true }); const lines = new T.LineSegments(eg, em); this.group.add(lines);
    const bendFaces = new Set(); for (const b of an.bends || []) { b.faces.forEach(f => bendFaces.add(f)); (b.partnerFaces || []).forEach(f => bendFaces.add(f)); }
    this.model = { mesh: m, geo, lines, eg, P0: P.slice(), N0: N.slice(), E0: EP.slice(), faceOfTri, bendFaces, an, folder, fold: null, nTri };
    // fold maps (vertex -> flat point + region)
    if (folder) {
      try {
        const map = (arr) => { const n = arr.length / 3; const Y = new Float64Array(n * 3); const R = new Array(n); const cache = new Map();
          for (let i = 0; i < n; i++) { const X = [arr[3 * i], arr[3 * i + 1], arr[3 * i + 2]]; const key = Math.round(X[0] * 1e3) + ',' + Math.round(X[1] * 1e3) + ',' + Math.round(X[2] * 1e3); let r = cache.get(key); if (!r) { const reg = folder.regionOf(X); const y = folder.unfoldPoint(X, reg); r = { y, fi: reg ? reg.fi : null }; cache.set(key, r); } Y[3 * i] = r.y[0]; Y[3 * i + 1] = r.y[1]; Y[3 * i + 2] = r.y[2]; R[i] = r.fi; }
          return { Y, R }; };
        this.model.fold = { v: map(P), e: map(EP) };
      } catch (err) { console.warn('fold map failed', err); this.model.fold = null; }
    }
    this.lam = 1; this.paint(); this.orient(an); this.fit(); this.request();
  }
  orient(an) {
    // camera up = base face normal, so the part sits on its base
    const T = this.T; const bf = an.baseFrame;
    if (bf && bf.n) { this.camera.up.set(bf.n[0], bf.n[1], bf.n[2]); this.frame = bf; } else { this.camera.up.set(0, 0, 1); this.frame = { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] }; }
  }
  fit() {
    if (!this.model) return; const T = this.T; const g = this.model.geo; g.computeBoundingSphere(); const s = g.boundingSphere; if (!s) return;
    const c = s.center, r = Math.max(1e-3, s.radius); const f = this.frame;
    const dir = V.norm(V.add(V.add(V.mul(f.u, 0.9), V.mul(f.v, -1.25)), V.mul(f.n, 0.95)));
    const dist = r / Math.sin(this.camera.fov * Math.PI / 360) * 1.08 * Math.max(1, 1.25 / Math.max(0.6, this.camera.aspect));
    this.camera.position.set(c.x + dir[0] * dist, c.y + dir[1] * dist, c.z + dir[2] * dist);
    this.camera.near = dist / 100; this.camera.far = dist * 20; this.camera.updateProjectionMatrix();
    this.controls.target.set(c.x, c.y, c.z); this.controls.update();
    const kd = V.add(V.add(V.mul(f.u, -0.6), V.mul(f.v, -0.5)), V.mul(f.n, 1));
    this.key.position.set(c.x + kd[0] * dist, c.y + kd[1] * dist, c.z + kd[2] * dist); this.key.target.position.set(c.x, c.y, c.z); this.scene.add(this.key.target);
    this.fill.position.set(c.x - kd[0] * dist, c.y - kd[1] * dist, c.z + kd[2] * dist * 0.3);
    this.request();
  }
  paint() {
    if (!this.model) return; const col = this.colors(); const M = this.model; const C = M.geo.attributes.color.array;
    for (let t = 0; t < M.nTri; t++) { const fi = M.faceOfTri[t]; const c = this.hi.has(fi) ? col.hi : this.hiSoft.has(fi) ? col.soft : M.bendFaces.has(fi) ? col.bend : col.base; for (let k = 0; k < 3; k++) { C[9 * t + 3 * k] = c.r; C[9 * t + 3 * k + 1] = c.g; C[9 * t + 3 * k + 2] = c.b; } }
    M.geo.attributes.color.needsUpdate = true; M.lines.material.color = col.edge; M.lines.material.opacity = col.edgeOpacity; M.lines.material.needsUpdate = true; this.request();
  }
  highlight(faces, soft) { this.hi = new Set(faces || []); this.hiSoft = new Set(soft || []); this.paint(); }
  canFold() { return !!(this.model && this.model.fold); }
  setFold(lam) {
    const M = this.model; if (!M || !M.fold) return; this.lam = lam;
    const fo = M.folder; const pa = M.geo.attributes.position.array; const ea = M.eg.attributes.position.array;
    if (lam >= 0.9999) { pa.set(M.P0); M.geo.attributes.normal.array.set(M.N0); ea.set(M.E0); }
    else {
      const apply = (src, dst) => { const n = src.R.length; for (let i = 0; i < n; i++) { const fi = src.R[i]; if (fi == null) continue; const q = fo.foldPoint([src.Y[3 * i], src.Y[3 * i + 1], src.Y[3 * i + 2]], fi, lam); dst[3 * i] = q[0]; dst[3 * i + 1] = q[1]; dst[3 * i + 2] = q[2]; } };
      apply(M.fold.v, pa); apply(M.fold.e, ea); M.geo.computeVertexNormals();
    }
    M.geo.attributes.position.needsUpdate = true; M.geo.attributes.normal.needsUpdate = true; M.eg.attributes.position.needsUpdate = true; M.geo.computeBoundingSphere(); this.request();
  }
  snapshot() { this.renderer.render(this.scene, this.camera); try { return this.renderer.domElement.toDataURL('image/png'); } catch { return null; } }
}

// Last-resort tessellation from the analysis (planes and cylinders) if tess.js fails on a body.
export function fallbackMesh(an) {
  const E = window.earcut; const pos = [], nor = [], idx = [], brep_faces = [];
  for (const f of an.faces) {
    const first = idx.length / 3;
    try {
      if (f.kind === 'plane' && f.poly2 && f.poly2.outer.length >= 3 && E) {
        const rings = [f.poly2.outer, ...f.poly2.holes]; const flatArr = [], holes = []; rings.forEach((r, i) => { if (i) holes.push(flatArr.length / 2); r.forEach(p => flatArr.push(p[0], p[1])); });
        const tri = E(flatArr, holes); const base = pos.length / 3; const fr = f.frame;
        for (let i = 0; i < flatArr.length; i += 2) { const p = V.add(f.p0, V.add(V.mul(fr.u, flatArr[i]), V.mul(fr.v, flatArr[i + 1]))); pos.push(...p); nor.push(...f.n); }
        for (let i = 0; i < tri.length; i += 3) idx.push(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
      } else if (f.kind === 'cyl' && E) {
        const ax = f.axis; const rings = [];
        for (const L of f.loops) { let prev = null; const R = []; for (const p of L.pts) { const q = V.sub(p, ax.o); let a = Math.atan2(V.dot(q, ax.y), V.dot(q, ax.x)); if (prev !== null) { while (a - prev > Math.PI) a -= 2 * Math.PI; while (a - prev < -Math.PI) a += 2 * Math.PI; } prev = a; R.push([a, V.dot(q, ax.d)]); } if (R.length >= 3) rings.push(R); }
        if (rings.length) {
          rings.sort((a, b) => Math.abs(area2(b)) - Math.abs(area2(a)));
          const flatArr = [], holes = []; rings.forEach((r, i) => { if (i) holes.push(flatArr.length / 2); r.forEach(p => flatArr.push(p[0] * f.r, p[1])); });
          const tri = E(flatArr, holes); const base = pos.length / 3;
          for (let i = 0; i < flatArr.length; i += 2) { const a = flatArr[i] / f.r, z = flatArr[i + 1]; const radial = V.add(V.mul(ax.x, Math.cos(a)), V.mul(ax.y, Math.sin(a))); pos.push(...V.add(ax.o, V.add(V.mul(radial, f.r), V.mul(ax.d, z)))); nor.push(...V.mul(radial, f.convex ? 1 : -1)); }
          for (let i = 0; i < tri.length; i += 3) idx.push(base + tri[i], base + tri[i + 1], base + tri[i + 2]);
        }
      }
    } catch (e) { /* skip face */ }
    brep_faces.push({ first, last: idx.length / 3 - 1 });
  }
  return { attributes: { position: { array: new Float32Array(pos) }, normal: { array: new Float32Array(nor) } }, index: { array: new Uint32Array(idx) }, brep_faces };
}
function area2(P) { let a = 0; for (let i = 0, n = P.length; i < n; i++) { const p = P[i], q = P[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }
