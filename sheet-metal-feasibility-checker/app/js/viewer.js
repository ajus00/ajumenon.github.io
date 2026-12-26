// 3D viewer: three.js scene, numbers at the findings, face highlighting, zoom to one place, fold/unfold animation
// driven by the unfolding map.
import { V } from './step.js';
import { Marks } from './marks.js';

const CALM = matchMedia('(prefers-reduced-motion: reduce)');

// resolve a CSS colour token (light-dark(), var()) to rgb via a probe element
export const cssVar = (el, name) => { const p = document.createElement('span'); p.style.cssText = `position:absolute;visibility:hidden;color:var(${name})`; el.appendChild(p); const c = getComputedStyle(p).color; p.remove(); return c; };

export class Viewer {
  constructor(host, { onPick = null } = {}) {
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
    this.marks = new Marks(host, onPick); this.controls.addEventListener('start', () => { this.fly = 0; this.touched = true; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host);
    this.resize();
  }
  colors() {
    const el = this.host; const dark = matchMedia('(prefers-color-scheme: dark)').matches;
    const th = document.documentElement.dataset.theme; const isDark = !this.light && (th === 'dark' || (th !== 'light' && dark));
    return { base: new this.T.Color(isDark ? 0x9aa3b0 : 0xc4cad3), bend: new this.T.Color(isDark ? 0x7f8896 : 0xa9b1bd), hi: new this.T.Color().setStyle(cssVar(el, '--accent') || '#0a5bd3'), soft: new this.T.Color(isDark ? 0xc98b3a : 0xe0a24a), edge: new this.T.Color(isDark ? 0xe6e9ee : 0x2a2e35), edgeOpacity: isDark ? 0.55 : 0.5 };
  }
  resize() {
    const w = Math.max(10, this.host.clientWidth), h = Math.max(10, this.host.clientHeight);
    this.renderer.setSize(w, h, false); this.renderer.domElement.style.width = '100%'; this.renderer.domElement.style.height = '100%';
    const was = this.camera.aspect; this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); if (this.model && !this.touched && Math.abs(was - w / h) > 0.01) this.fit(false); this.request();
  }
  request() {
    if (this._raf) return;
    this._raf = requestAnimationFrame(now => { this._raf = 0; if (this.fly) this.flyOn(now); this.controls.update(); this.renderer.render(this.scene, this.camera); this.label(); });
  }
  clear() { while (this.group.children.length) { const c = this.group.children.pop(); c.geometry && c.geometry.dispose(); c.material && c.material.dispose(); } this.model = null; }
  // mesh: occt-style {attributes:{position,normal}, index, brep_faces:[{first,last}]}; an: analysis; folder: makeFolder(an) or null
  // keep: the camera stays where it is
  setModel(mesh, an, folder, keep = false) {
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
    this.lam = 1; this.paint(); geo.computeBoundingSphere(); geo.computeBoundingBox(); this.R = geo.boundingSphere.radius; if (!keep) { this.orient(an); this.touched = false; this.fit(); } this.request();
  }
  orient(an) {
    // camera up = base face normal, so the part sits on its base. A pocket or a pin that no press makes is shown from its side
    const b0 = an.baseFrame, odd = b0 && b0.n ? (an.warnings || []).filter(w => w.code === 'blind' || w.code === 'boss').flatMap(w => w.faces).map(i => an.faces[i]).filter(f => f && f.kind === 'plane').reduce((s, f) => s + V.dot(f.n, b0.n) * (f.area || 0), 0) : 0;
    const bf = odd < -1e-6 ? { ...b0, v: V.mul(b0.v, -1), n: V.mul(b0.n, -1) } : b0;
    if (bf && bf.n) { this.camera.up.set(bf.n[0], bf.n[1], bf.n[2]); this.frame = bf; } else { this.camera.up.set(0, 0, 1); this.frame = { u: [1, 0, 0], v: [0, 1, 0], n: [0, 0, 1] }; }
  }
  // the whole part fills the picture; the view turns back to the standard corner unless turn is false
  // the side the part is first seen from
  home() { const f = this.frame; return f ? V.norm(V.add(V.add(V.mul(f.u, 0.9), V.mul(f.v, -1.25)), V.mul(f.n, 0.95))) : null; }
  fit(turn = true) {
    if (!this.model) return; if (turn) this.touched = false; const T = this.T, g = this.model.geo; g.computeBoundingSphere(); g.computeBoundingBox(); const sp = g.boundingSphere; if (!sp || !(sp.radius > 0)) return; const f = this.frame, c = g.boundingBox.getCenter(new T.Vector3());
    const dir = turn ? this.home() : this.camera.position.clone().sub(this.controls.target).normalize().toArray();
    const dist = this.reach(dir, c) * 1.12, light = V.add(V.add(V.mul(f.u, -0.6), V.mul(f.v, -0.5)), V.mul(f.n, 1)); this.R = sp.radius; this.fly = 0;
    this.camera.position.set(c.x + dir[0] * dist, c.y + dir[1] * dist, c.z + dir[2] * dist); this.camera.near = dist / 200; this.camera.far = dist * 30; this.camera.updateProjectionMatrix(); this.controls.target.copy(c); this.controls.update();
    this.key.position.set(c.x + light[0] * dist, c.y + light[1] * dist, c.z + light[2] * dist); this.key.target.position.copy(c); this.scene.add(this.key.target); this.fill.position.set(c.x - light[0] * dist, c.y - light[1] * dist, c.z + light[2] * dist * 0.3); this.request();
  }
  // distance from which every corner of the part is inside the picture, seen along dir
  reach(dir, c) {
    const T = this.T, b = this.model.geo.boundingBox, d = new T.Vector3(...dir), up = this.camera.up.clone(), r = new T.Vector3().crossVectors(up, d).normalize(), u = new T.Vector3().crossVectors(d, r), ty = Math.tan(this.camera.fov * Math.PI / 360), tx = ty * this.camera.aspect; let m = 1e-3;
    for (let i = 0; i < 8; i++) { const q = new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c), z = q.dot(d); m = Math.max(m, z + Math.abs(q.dot(r)) / tx, z + Math.abs(q.dot(u)) / (ty * 0.84)); } return m;
  }
  // moves the camera to one place; n: the way the surface looks there; size: what should fill about a third of the picture
  focus(p, n, size) {
    if (!this.model) return; this.touched = true; const T = this.T, P = new T.Vector3(...p), look = this.camera.position.clone().sub(this.controls.target).normalize(), R = this.R || 1, D = Math.min(this.reach(look.toArray(), P), Math.max(size * 3.2, R * 0.55) / Math.tan(this.camera.fov * Math.PI / 360)); let dir = look;
    const N = n ? new T.Vector3(...n) : null, tries = [look]; if (N) for (const s of [1, -1]) for (const k of [0.7, 1.6]) tries.push(look.clone().add(N.clone().multiplyScalar(k * s)).normalize()); if (N) tries.push(N.clone().add(this.camera.up.clone().multiplyScalar(0.35)).normalize(), N.clone().negate().add(this.camera.up.clone().multiplyScalar(0.35)).normalize());
    for (const d of tries) if (!this.hidden(P, P.clone().addScaledVector(d, D)) && (!N || Math.abs(d.dot(N)) > 0.22)) { dir = d; break; }
    const to = { p: P.clone().addScaledVector(dir, D), t: P }; if (CALM.matches) { this.camera.position.copy(to.p); this.controls.target.copy(to.t); this.request(); return; } this.fly = { from: { p: this.camera.position.clone(), t: this.controls.target.clone() }, to, at: 0 }; this.request();
  }
  flyOn(now) {
    const F = this.fly; if (!F.at) F.at = now; const x = Math.min(1, (now - F.at) / 460), e = x * x * (3 - 2 * x), t = F.from.t.clone().lerp(F.to.t, e), a = F.from.p.clone().sub(F.from.t), b = F.to.p.clone().sub(F.to.t), d = a.length() + (b.length() - a.length()) * e, dir = a.normalize().lerp(b.normalize(), e).normalize(); this.controls.target.copy(t); this.camera.position.copy(t).addScaledVector(dir, d); if (x >= 1) this.fly = 0; else setTimeout(() => this.request(), 0);
  }
  // does the part cover this point, seen from the camera?
  hidden(P, from = this.camera.position) {
    const M = this.model; if (!M) return false; const T = this.T, d = P.clone().sub(from), L = d.length(), ray = new T.Raycaster(from.clone(), d.divideScalar(L), 0, L - (this.R || 1) * 0.012); M.mesh.updateMatrixWorld(); return ray.intersectObject(M.mesh, false).length > 0;
  }
  // ---------- numbers ----------
  setMarks(list, sel) { const M = this.model; this.marks.set(list.map(q => ({ ...q, at: { p: q.p, was: q.p } })), sel); if (M && M.fold && this.lam < 0.9999) this.moveMarks(); this.dimT = 0; this.request(); }
  moveMarks() { const M = this.model, fo = M && M.folder; for (const q of this.marks.items) { const a = q.at; if (!fo) continue; if (!a.flat) { const reg = fo.regionOf(a.was); a.flat = reg ? { y: fo.unfoldPoint(a.was, reg), fi: reg.fi } : { fi: null }; } a.p = a.flat.fi == null || this.lam >= 0.9999 ? a.was : fo.foldPoint(a.flat.y, a.flat.fi, this.lam); } }
  label() {
    if (!this.model) return; const T = this.T, w = this.host.clientWidth, h = this.host.clientHeight, v = new T.Vector3(), to = p => { v.set(p[0], p[1], p[2]).project(this.camera); return v.z > 1 ? null : { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; }, c = this.model.geo.boundingSphere ? this.model.geo.boundingSphere.center : null, mid = c && to(c.toArray()); this.marks.place(a => to(a.p), mid || { x: w / 2, y: h / 2 });
    clearTimeout(this.dimT); this.dimT = setTimeout(() => { if (this.marks.dim(a => this.hidden(new T.Vector3(...a.p)))) this.marks.place(a => to(a.p), mid || { x: w / 2, y: h / 2 }); }, 140);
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
    M.geo.attributes.position.needsUpdate = true; M.geo.attributes.normal.needsUpdate = true; M.eg.attributes.position.needsUpdate = true; M.geo.computeBoundingSphere(); this.moveMarks(); this.request();
  }
  // comes closer until the part fills the picture but for a margin on each side, given as a share of it
  close(mx, my) {
    const T = this.T, c = this.camera, t = this.controls.target, P = this.model.geo.attributes.position.array, v = new T.Vector3(), r = new T.Vector3(), u = new T.Vector3(), f = new T.Vector3(), ty = Math.tan(c.fov * Math.PI / 360);
    for (let k = 0; k < 4; k++) {
      c.lookAt(t); c.updateMatrixWorld(); c.matrixWorld.extractBasis(r, u, f); let x0 = 9, x1 = -9, y0 = 9, y1 = -9; for (let i = 0; i < P.length; i += 3) { v.set(P[i], P[i + 1], P[i + 2]).project(c); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
      const d = c.position.distanceTo(t), s = Math.max((x1 - x0) / (2 - 4 * mx), (y1 - y0) / (2 - 4 * my)), go = r.multiplyScalar((x0 + x1) / 2 * d * ty * c.aspect).add(u.multiplyScalar((y0 + y1) / 2 * d * ty)); t.add(go); c.position.add(go).sub(t).multiplyScalar(s).add(t);
    }
    c.lookAt(t); c.updateMatrixWorld();
  }
  // the corner from which most of these places can be seen: the standard one unless another shows more, from above if possible
  corner(pts) {
    const T = this.T, f = this.frame, D = (this.R || 1) * 6, P = pts.map(p => new T.Vector3(...p)); let best = null;
    for (const n of [0.95, -0.95]) for (const [u, v] of [[0.9, -1.25], [-0.9, -1.25], [0.9, 1.25], [-0.9, 1.25]]) { const d = V.norm(V.add(V.add(V.mul(f.u, u), V.mul(f.v, v)), V.mul(f.n, n))), k = P.filter(p => !this.hidden(p, p.clone().addScaledVector(new T.Vector3(...d), D))).length; if (!best || k > best.k) best = { d, k }; } return best.d;
  }
  // a picture for the report on a light ground; the view the user has set up comes back.
  // pts: places on the part, dir: the way to look, or nothing for the corner that shows most of them.
  // Returns { src, w, h, dir, mid, at: [{ x, y, far }] }: the picture and where the places are in it
  picture(pts = [], dir = null, w = 1200, h = 760) {
    if (!this.model) return null; const T = this.T, R = this.renderer, c = this.camera, keep = { pr: R.getPixelRatio(), pos: c.position.clone(), tgt: this.controls.target.clone(), near: c.near, far: c.far, hi: this.hi, touched: this.touched }; let out = null;
    try {
      this.light = true; R.setPixelRatio(1); R.setSize(w, h, false); R.setClearColor(0xf4f5f7, 1); c.aspect = w / h; this.hi = new Set(); this.paint(); this.fit(); dir = dir || this.corner(pts); const D = c.position.distanceTo(this.controls.target); c.position.copy(this.controls.target).addScaledVector(new T.Vector3(...dir), D); this.close(0.11, 0.12); R.render(this.scene, c); const to = p => { const v = new T.Vector3(...p).project(c); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h }; };
      out = { src: R.domElement.toDataURL('image/jpeg', 0.88), w, h, dir, mid: to(this.model.geo.boundingSphere.center.toArray()), at: pts.map(p => ({ ...to(p), far: this.hidden(new T.Vector3(...p)) })) };
    } catch (e) { console.warn(e.message); }
    finally { this.light = false; R.setClearColor(0x000000, 0); R.setPixelRatio(keep.pr); this.hi = keep.hi; this.touched = keep.touched; this.resize(); c.position.copy(keep.pos); c.near = keep.near; c.far = keep.far; c.updateProjectionMatrix(); this.controls.target.copy(keep.tgt); this.controls.update(); this.touched = keep.touched; this.paint(); } return out;
  }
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
