// 3D view of the die set (three.js): every part as it was designed. The die opens as it does in the press,
// comes apart in layers, can be cut through and shows what each part is. Renders only when something changes.
import { V } from './step.js';
import { cssVar } from './viewer.js';
import { Names, anchors, crossings, letter, places, room } from './names.js';

const HATCH = { plate: 1, strip: 0, bend: 1, draw: 1 }; // as in a section drawing, punches, pins, springs and screws stay plain
const GROUP = { lower: 'lower', eject: 'lower', lift: 'lower', liftspring: 'lower', strip: 'strip', stripper: 'stripper', spring: 'stripper', upper: 'upper' };
export const GROUPS = [['upper', 'Upper half'], ['stripper', 'Stripper'], ['strip', 'Strip'], ['lower', 'Lower half']];
// layer in the taken-apart view, counted from the die plate
function layer(c) {
  const k = c.key || '', n = c.name; if (k.startsWith('sg')) return { upper: 4.1, stripper: 2.6 }[c.grp] ?? 0; // spring pins stay in their punch or plate
  switch (c.grp) {
    case 'lower': return k === 'riser' ? -1.9 : c.role === 'screw' || /cap|housing/i.test(n) || c.role === 'spring' ? -2.6 : /shoe/i.test(n) || k === 'post' ? -1.25 : c.role === 'bend' || c.role === 'draw' ? 0.55 : 0;
    case 'liftspring': return -0.7; case 'lift': return 0.75; case 'eject': return c.role === 'spring' ? -1.9 : 0.95;
    case 'strip': return 1.6; case 'stripper': return c.role === 'bend' ? 2.15 : k.startsWith('sh') ? 7.6 : k.startsWith('cs') ? 3.1 : c.role === 'spring' ? 3.3 : 2.6;
    case 'spring': return 3.5;
    default: return ['cut', 'bend', 'draw', 'pilot'].includes(c.role) || k === 'gpin' ? 4.1 : c.role === 'screw' ? 7.6 : c.role === 'spring' ? 5.9 : /Punch plate/.test(n) ? 5 : /Backing/.test(n) ? 5.7 : 6.5;
  }
}
// the parts that carry their name in the view: the big plates and the strip
const NAMED = c => { const k = c.key || ''; return k === 'riser' ? 'Risers' : k === 'strip0' ? 'Strip' : k.startsWith('pl|') ? c.name.replace(/, section \d+$/, '').replace(', station', '') : null; };
// where the name of a plate may point at its cut face: close to both ends
const CUTS = Array.from({ length: 13 }, (_, j) => [0.025 * j, 1 - 0.025 * j]).flat();
// outward normal of a face at a point; null when the surface has no simple formula
function normalAt(f, p) {
  const s = f.surf, k = f.sense ? 1 : -1; if (s.type === 'plane') return V.mul(s.ax.z, k); if (!s.ax) return null;
  const q = V.sub(p, s.ax.o), h = V.dot(q, s.ax.z), r = V.sub(q, V.mul(s.ax.z, h)), l = V.len(r); if (l < 1e-9) return null; const u = V.mul(r, 1 / l);
  if (s.type === 'cylinder') return V.mul(u, k); if (s.type === 'cone') return V.mul(V.add(V.mul(u, Math.cos(s.semi)), V.mul(s.ax.z, -Math.sin(s.semi))), k);
  if (s.type === 'torus') return V.mul(V.norm(V.sub(q, V.mul(u, s.R))), k); return null;
}
// lines of a solid where two faces meet at an angle
function sharpLines(S) {
  const out = []; for (const e of S.edges.values()) { if (e.faces.length === 2) { const m = e.pts[e.pts.length >> 1], a = normalAt(S.faces[e.faces[0].f], m), b = normalAt(S.faces[e.faces[1].f], m); if (a && b ? V.dot(a, b) > 0.97 : !a && !b) continue; } for (let i = 0; i + 1 < e.pts.length; i++) out.push(e.pts[i], e.pts[i + 1]); }
  return out;
}
// die spring: a coil of flat wire standing on z = 0, L high, with closed ends
function coil(D, L) {
  const ro = D / 2 - 0.2, ri = D / 4 + 0.4, h = 0.13 * D, turns = Math.max(3, Math.round(L / (0.27 * D))), n = turns * 18, P = [], N = [], I = [], at = i => { const a = i / 18 * 2 * Math.PI, z = h / 2 + (L - h) * i / n; return { c: Math.cos(a), s: Math.sin(a), z }; };
  const strip = (f, g, m) => { const b = P.length / 3; for (let i = 0; i <= n; i++) { const q = at(i); for (const w of [f, g]) { P.push(q.c * w[0], q.s * w[0], q.z + w[1]); const k = m(q); N.push(k[0], k[1], k[2]); } if (i < n) { const a = b + 2 * i; I.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } } }, u = h / 2;
  strip([ro, u], [ro, -u], q => [q.c, q.s, 0]); strip([ri, -u], [ri, u], q => [-q.c, -q.s, 0]); strip([ri, u], [ro, u], () => [0, 0, 1]); strip([ro, -u], [ri, -u], () => [0, 0, -1]);
  for (const [i, d] of [[0, -1], [n, 1]]) { const q = at(i), b = P.length / 3; for (const w of [[ri, -u], [ro, -u], [ro, u], [ri, u]]) { P.push(q.c * w[0], q.s * w[0], q.z + w[1]); N.push(-q.s * d, q.c * d, 0); } I.push(...(d < 0 ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2])); }
  // every triangle has to face outwards, because the section is drawn on the back faces
  for (let i = 0; i < I.length; i += 3) { const v = k => [P[3 * I[k]], P[3 * I[k] + 1], P[3 * I[k] + 2]], a = v(i), q = V.cross(V.sub(v(i + 1), a), V.sub(v(i + 2), a)); if (V.dot(q, [N[3 * I[i]], N[3 * I[i] + 1], N[3 * I[i] + 2]]) < 0) { const k = I[i + 1]; I[i + 1] = I[i + 2]; I[i + 2] = k; } }
  return { P: new Float32Array(P), N: new Float32Array(N), I: new Uint32Array(I) };
}

const CAP_V = `varying vec3 vW;
void main(){ vec4 p = vec4(position, 1.);
#ifdef USE_INSTANCING
p = instanceMatrix * p;
#endif
p = modelMatrix * p; vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }`;
// Where the first surface behind the cutting plane is the inside of a solid, the line of sight entered that solid
// through the plane: the pixel belongs to its cut face. The hatching is laid out on the plane itself.
const CAP_F = `uniform vec4 uP; uniform vec3 uC, uU; uniform float uA, uS; uniform mat4 uM; varying vec3 vW;
void main(){ float a = dot(uP.xyz, vW) + uP.w, b = dot(uP.xyz, cameraPosition) + uP.w; if (a < 0. || b > 0.) discard;
vec3 e = vW - cameraPosition, q = cameraPosition + e * (b / (b - a)); vec4 c = uM * vec4(vW - normalize(e) * .4, 1.); gl_FragDepthEXT = clamp(c.z / c.w * .5 + .5, 0., 1.);
vec3 k = uC; if (uA != 0.) { float h = (dot(q, uU) + uA * q.z) * .7071 / uS, w = fwidth(h) * 1.1, d = abs(fract(h) - .5); k = mix(k * .52, k, smoothstep(w * .5, w * 1.2, d)); }
gl_FragColor = vec4(k, 1.);
#include <encodings_fragment>
}`;

export class DieView {
  constructor(host, { onPick = null } = {}) {
    const T = window.THREE; this.T = T; this.host = host; this.onPick = onPick; this.items = []; this.hidden = new Set(); this.sel = new Set(); this.s = 0; this.e = 0; this.feed = 0; this.cut = null;
    this.renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); this.renderer.outputEncoding = T.sRGBEncoding; this.renderer.localClippingEnabled = true;
    const el = this.renderer.domElement; el.setAttribute('role', 'img'); el.setAttribute('aria-label', '3D view of the die set. Drag to rotate, scroll or pinch to zoom, click a part to see what it is.'); host.appendChild(el); this.names = new Names(host);
    this.scene = new T.Scene(); this.camera = new T.PerspectiveCamera(28, 1, 1, 1e5); this.camera.up.set(0, 0, 1);
    this.controls = new T.OrbitControls(this.camera, el); this.controls.enableDamping = true; this.controls.dampingFactor = 0.12; this.controls.addEventListener('change', () => this.request());
    this.scene.environment = this.studio(); this.key = new T.DirectionalLight(0xffffff, 0.55); this.fill = new T.DirectionalLight(0xffffff, 0.15); this.scene.add(this.key, this.fill, this.key.target, this.fill.target);
    this.plane = new T.Plane(new T.Vector3(0, 1, 0), 1e6); this.uni = { uP: { value: new T.Vector4(0, 1, 0, 1e6) }, uU: { value: new T.Vector3(1, 0, 0) }, uS: { value: 4 }, uM: { value: new T.Matrix4() } };
    this.root = new T.Group(); this.scene.add(this.root); this.floor = this.shadow(); this.scene.add(this.floor);
    let d = null; el.addEventListener('pointerdown', ev => { d = [ev.clientX, ev.clientY]; }); el.addEventListener('pointerup', ev => { if (d && Math.hypot(ev.clientX - d[0], ev.clientY - d[1]) < 5) this.pick(ev); d = null; });
    this.ro = new ResizeObserver(() => this.resize()); this.ro.observe(host); this.resize();
  }
  dark() { const th = document.documentElement.dataset.theme; return th === 'dark' || (th !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches); }
  // soft boxes around the die give the steel something to reflect
  studio() {
    const T = this.T, g = new T.PMREMGenerator(this.renderer), S = new T.Scene(), box = (w, d, h, x, y, z, c) => { const m = new T.Mesh(new T.BoxGeometry(w, d, h), new T.MeshBasicMaterial({ color: new T.Color(c, c, c), side: T.DoubleSide })); m.position.set(x, y, z); S.add(m); };
    box(40, 40, 24, 0, 0, 4, 0.42); box(16, 10, 0.2, -4, -4, 15, 4.2); box(0.2, 16, 9, -19, -2, 5, 2.4); box(18, 0.2, 7, 3, -19, 6, 1.5); box(0.2, 12, 8, 19, 4, 5, 1.1); box(40, 40, 0.2, 0, 0, -7.8, 0.22);
    const t = g.fromScene(S, 0.035).texture; g.dispose(); return t;
  }
  shadow() {
    const T = this.T, c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d'), r = g.createRadialGradient(64, 64, 6, 64, 64, 63); r.addColorStop(0, 'rgba(0,0,0,.34)'); r.addColorStop(0.55, 'rgba(0,0,0,.16)'); r.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128);
    const m = new T.Mesh(new T.PlaneGeometry(1, 1), new T.MeshBasicMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })); m.renderOrder = -1; return m;
  }
  resize() {
    const w = Math.max(10, this.host.clientWidth), h = Math.max(10, this.host.clientHeight); this.renderer.setSize(w, h, false); const st = this.renderer.domElement.style; st.width = st.height = '100%';
    const was = this.camera.aspect; this.lens(w, h); if (this.S && Math.abs(was - this.camera.aspect) > 0.05) this.fit(true); this.request();
  }
  // the names need room at the right, so the die stands in the middle of what is left
  lens(w, h) { const c = this.camera, k = room(w); this.free = (w - k) / h; c.aspect = (w + k) / h; if (k) c.setViewOffset(w + k, h, k, 0, w, h); else c.clearViewOffset(); c.updateProjectionMatrix(); }
  request() { if (!this._raf && !this.asleep) this._raf = requestAnimationFrame(() => { this._raf = 0; this.controls.update(); this.render(); }); }
  render(h = this.host.clientHeight) {
    const c = this.camera; c.updateMatrixWorld(); this.uni.uM.value.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse);
    // hatch lines keep about the same distance on the screen, in steps of two
    const px = 2 * c.position.distanceTo(this.controls.target) * Math.tan(c.fov * Math.PI / 360) / Math.max(1, h); this.uni.uS.value = 2 ** Math.round(Math.log2(px * 9)); this.renderer.render(this.scene, c); this.names.place(this.plates(this.host.clientWidth, this.host.clientHeight));
  }
  // tells of a place along a cut at d across the axis i, at the height z, whether it is on the metal of this part or in one of its holes
  metal(q, i, d, z) {
    const key = [i, d, z].join(); if (q.metal && q.metal.key === key) return q.metal.on; const v = new this.T.Vector3(), P = q.mesh.geometry.attributes.position.array, I = q.mesh.geometry.index.array, X = [], j = 1 - i; d += 1e-4; z += 0.0137;
    q.W = q.W || q.M.map(M => { const W = new Float32Array(P.length); for (let k = 0; k < P.length; k += 3) { v.set(P[k], P[k + 1], P[k + 2]).applyMatrix4(M); W[k] = v.x; W[k + 1] = v.y; W[k + 2] = v.z; } return W; });
    // a triangle that goes through the cut leaves a line on it, and that line crosses the height z once at every wall
    for (const W of q.W) for (let k = 0; k < I.length; k += 3) {
      const L = []; for (let n = 0; n < 3; n++) { const a = 3 * I[k + n], b = 3 * I[k + (n + 1) % 3], e = W[a + i] - d, f = W[b + i] - d; if (e * f < 0) { const g = e / (e - f); L.push([W[a + j] + g * (W[b + j] - W[a + j]), W[a + 2] + g * (W[b + 2] - W[a + 2]) - z]); } }
      if (L.length === 2 && L[0][1] * L[1][1] < 0) X.push(L[0][0] + (L[1][0] - L[0][0]) * L[0][1] / (L[0][1] - L[1][1]));
    }
    X.sort((a, b) => a - b); const on = x => X.some((a, k) => k % 2 === 0 && x > a - 0.01 && x < X[k + 1] + 0.01); q.metal = { key, on }; return on;
  }
  // the named parts that can be seen now, each with the place where the line of its name ends
  plates(w, h) {
    const B = [], v = new this.T.Vector3(), e = this.camera.position, c = this.cut; if (!this.S) return B;
    for (const q of this.items) {
      const name = NAMED(q.c), b = q.box, dx = q.c.grp === 'strip' ? this.feed : 0, dz = q.dz || 0; if (!name || this.hidden.has(q.grp)) continue; const lo = [b.min.x + dx, b.min.y, (name === 'Strip' ? b.max.z - 1 : b.min.z) + dz], hi = [b.max.x + dx, b.max.y, b.max.z + dz];
      // the strip has lost its parts and its scrap towards the end, and the risers are two bars: their names point at an edge that is there
      const P = (name === 'Strip' || name === 'Risers') && q.lines ? q.lines.geometry.attributes.position.array : null, move = p => [p[0] + dx, p[1], p[2] + dz], edges = () => (q.on = q.on || places(P)).map(move); let on = P && !c ? edges() : null;
      // in a cut die a name points at the cut face, and a plate that the cut misses has none
      if (c) {
        const i = c.axis === 'x' ? 0 : 1, d = this.cutAt, a = lo[1 - i], b = hi[1 - i], z = (lo[2] + hi[2]) / 2; if (P) { on = crossings(P, i, d - (i ? 0 : dx)).map(move); if (!on.length) on = edges().filter(p => (i ? p[1] > d : p[0] < d)); }
        else if (lo[i] < d && hi[i] > d) on = CUTS.map(k => a + (b - a) * k).filter(this.metal(q, i, d, z - dz)).map(x => (i ? [x, d, z] : [d, x, z])); else continue;
        if (i) lo[1] = Math.max(lo[1], d); else hi[0] = Math.min(hi[0], d);
      }
      if (lo[0] < hi[0] && lo[1] < hi[1]) B.push({ name, lo, hi, on });
    }
    const L = anchors(B, [e.x, e.y, e.z], p => { v.set(...p).project(this.camera); const x = (v.x + 1) / 2 * w, y = (1 - v.y) / 2 * h; return Math.abs(v.z) < 1 && x > 0 && x < w && y > 0 && y < h ? { x, y } : null; });
    // on a cut face the names stand in the order of their places, which keeps the lines clear of each other
    if (c) for (const q of L) q.row = q.y; return L;
  }
  clear() { for (const q of this.items) for (const o of [q.mesh, q.cap, q.lines, q.ghost]) if (o) { this.root.remove(o); o.geometry.dispose(); o.material.dispose(); if (o.dispose) o.dispose(); } this.items = []; this.S = null; this.sel = new Set(); this.ref = null; }
  setDie(S) {
    const T = this.T; this.stop(); this.clear(); this.S = S; const M = new T.Matrix4(), ax = [new T.Vector3(), new T.Vector3(), new T.Vector3()], v = new T.Vector3();
    for (const c of S.comps) {
      const g = new T.BufferGeometry(), k = c.coil ? coil(c.coil.D, c.coil.L) : null, m = c.mesh; g.setAttribute('position', new T.BufferAttribute(k ? k.P : m.attributes.position.array, 3)); g.setAttribute('normal', new T.BufferAttribute(k ? k.N : m.attributes.normal.array, 3)); g.setIndex(new T.BufferAttribute(k ? k.I : m.index.array, 1)); g.computeBoundingBox();
      const col = new T.Color(c.color).convertSRGBToLinear(), mat = new T.MeshStandardMaterial({ color: col, metalness: 0.55, roughness: 0.42, envMapIntensity: 1, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, clippingPlanes: [this.plane] });
      const cap = new T.ShaderMaterial({ vertexShader: CAP_V, fragmentShader: CAP_F, side: T.BackSide, uniforms: { ...this.uni, uC: { value: new T.Color() }, uA: { value: HATCH[c.role] ? (c.id % 2 ? 1 : -1) : 0 } }, extensions: { fragDepth: true, derivatives: true } });
      const q = { c, mesh: new T.InstancedMesh(g, mat, c.at.length), cap: new T.InstancedMesh(g, cap, c.at.length), col, grp: GROUP[c.grp] || 'lower', layer: layer(c), M: [], box: new T.Box3() }; q.mesh.frustumCulled = q.cap.frustumCulled = false; q.mesh.userData.item = q;
      c.at.forEach((a, i) => { const y = V.cross(a.z, a.x); M.makeBasis(ax[0].set(...a.x), ax[1].set(...y), ax[2].set(...a.z)); M.setPosition(a.o[0], a.o[1], a.o[2]); q.M.push(M.clone()); q.mesh.setMatrixAt(i, M); q.cap.setMatrixAt(i, M); q.box.union(g.boundingBox.clone().applyMatrix4(M)); });
      if (!c.coil) { const L = sharpLines(c.solid), P = new Float32Array(L.length * 3 * c.at.length); let n = 0; for (const m4 of q.M) for (const p of L) { v.set(p[0], p[1], p[2]).applyMatrix4(m4); P[n++] = v.x; P[n++] = v.y; P[n++] = v.z; } const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.BufferAttribute(P, 3)); q.lines = new T.LineSegments(lg, new T.LineBasicMaterial({ transparent: true, clippingPlanes: [this.plane] })); q.lines.frustumCulled = false; }
      for (const o of [q.mesh, q.cap, q.lines]) if (o) this.root.add(o); this.items.push(q);
    }
    this.len = S.shoe.x1 - S.shoe.x0; this.gap = Math.max(52, 0.11 * this.len); this.range = S.press.stroke; this.paint(); if (this.cut) this.section(this.cut.axis, this.cut.f); this.fit(false); this.request();
  }
  // how far a part has moved when the press has opened by s, and how much a spring has grown
  motion(c, s) {
    const S = this.S, sec = S.secs[c.sec || 0] || S.secs[0], pad = Math.max(0, s - sec.travel), strip = Math.min(S.lift, Math.max(0, s - Math.max(...S.secs.map(q => q.travel))));
    switch (c.grp) { case 'upper': return [s, 0]; case 'stripper': return [pad, 0]; case 'spring': return [pad, s - pad]; case 'strip': return [c.name === 'Finished part' && S.D.kind !== 'form' ? 0 : strip, 0]; case 'lift': return [strip, 0]; case 'liftspring': return [0, strip]; case 'eject': return [Math.min(c.drop || 0, strip), 0]; default: return [0, 0]; }
  }
  place() {
    if (!this.S) return; const T = this.T, m = new T.Matrix4();
    for (const q of this.items) { const [z, grow] = this.motion(q.c, this.s), dz = z + q.layer * this.gap * this.e, dx = q.c.grp === 'strip' ? this.feed : 0; q.dz = dz; q.grow = grow; for (const o of [q.mesh, q.cap, q.lines, q.ghost]) if (o) o.position.set(dx, 0, dz); if (q.c.coil && q.was !== grow) { q.was = grow; q.M.forEach((M, i) => { m.copy(M).scale(new T.Vector3(1, 1, (q.c.coil.L + grow) / q.c.coil.L)); for (const o of [q.mesh, q.cap, q.ghost]) if (o) { o.setMatrixAt(i, m); o.instanceMatrix.needsUpdate = true; } }); } }
    this.request();
  }
  bounds() { const b = new this.T.Box3(), c = new this.T.Box3(), v = new this.T.Vector3(); for (const q of this.items) if (!this.hidden.has(q.grp)) { c.copy(q.box).translate(v.set(0, 0, q.dz)); c.max.z += q.grow || 0; b.union(c); } return b; }
  // keep: the viewing direction stays, only distance and centre follow the size of the die
  fit(keep, look = [0.62, -1.3, 0.86]) {
    if (!this.S) return; const T = this.T, b = this.bounds(); if (b.isEmpty()) return; const c = b.getCenter(new T.Vector3()), sz = b.getSize(new T.Vector3()), dir = keep && this.dist ? this.camera.position.clone().sub(this.controls.target).normalize() : new T.Vector3(...look).normalize();
    // distance at which every corner of the box lies inside the picture
    const f = dir.clone().negate(), r = new T.Vector3().crossVectors(f, this.camera.up).normalize(), u = new T.Vector3().crossVectors(r, f), ty = Math.tan(this.camera.fov * Math.PI / 360), tx = ty * this.free; let dist = 0;
    for (let i = 0; i < 8; i++) { const p = new T.Vector3(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).sub(c), z = -p.dot(f); dist = Math.max(dist, Math.abs(p.dot(r)) / tx + z, Math.abs(p.dot(u)) / ty + z); }
    this.dist = dist * 1.07; const rad = sz.length() / 2; this.camera.position.copy(c).addScaledVector(dir, this.dist); this.camera.near = Math.max(0.5, this.dist / 200); this.camera.far = this.dist * 12 + rad * 4; this.camera.updateProjectionMatrix(); this.controls.target.copy(c); this.controls.update(); this.light(b, c, rad); this.ref = { c, d: this.dist }; this.request();
  }
  light(b, c, rad) { this.key.position.set(c.x - rad * 0.9, c.y - rad * 1.1, c.z + rad * 2); this.key.target.position.copy(c); this.fill.position.set(c.x + rad * 1.6, c.y - rad * 0.4, c.z + rad * 0.4); this.fill.target.position.copy(c); const s = b.getSize(new this.T.Vector3()); this.floor.scale.set(s.x * 1.35, s.y * 1.6, 1); this.floor.position.set(c.x, c.y, b.min.z - 0.5); }
  // follow a change of size without touching the angle or the zoom the user has chosen
  follow() {
    if (!this.ref) return; const b = this.bounds(); if (b.isEmpty()) return; const T = this.T, c = b.getCenter(new T.Vector3()), rad = b.getSize(new T.Vector3()).length() / 2, was = this.radius || rad, k = rad / was, off = this.camera.position.clone().sub(this.controls.target).multiplyScalar(k), d = c.clone().sub(this.ref.c);
    this.controls.target.add(d); this.camera.position.copy(this.controls.target).add(off); this.camera.near = Math.max(0.5, off.length() / 200); this.camera.far = off.length() * 12 + rad * 4; this.camera.updateProjectionMatrix(); this.ref.c = c; this.radius = rad; this.light(b, c, rad); this.request();
  }
  size() { const b = this.bounds(); this.radius = b.isEmpty() ? null : b.getSize(new this.T.Vector3()).length() / 2; }
  open(f) { this.stop(); this.size(); this.s = f * this.range; this.place(); this.follow(); }
  apart(f) { this.stop(); this.size(); this.e = f; this.place(); this.follow(); }
  // cut along the strip (axis y) or across it (axis x); f runs from the front to the back of the die, null = whole
  section(axis, f) {
    this.cut = f == null ? null : { axis, f }; const S = this.S, n = this.plane.normal; if (!this.cut || !S) { n.set(0, 1, 0); this.plane.constant = 1e6; } else { const b = S.shoe, d = axis === 'y' ? b.y0 + (b.y1 - b.y0) * f : b.x1 - (b.x1 - b.x0) * f; if (axis === 'y') { n.set(0, 1, 0); this.plane.constant = -d; } else { n.set(-1, 0, 0); this.plane.constant = d; } this.cutAt = d; }
    this.uni.uP.value.set(n.x, n.y, n.z, this.plane.constant); this.uni.uU.value.set(axis === 'x' ? 0 : 1, axis === 'x' ? 1 : 0, 0); for (const q of this.items) q.cap.visible = !!this.cut && !this.hidden.has(q.grp); this.request();
  }
  show(grp, on) { if (on) this.hidden.delete(grp); else this.hidden.add(grp); this.paint(); }
  select(ids) { this.sel = new Set(ids == null ? [] : [].concat(ids)); this.paint(); }
  paint() {
    const T = this.T, dark = this.dark(), acc = new T.Color().setStyle(cssVar(this.host, '--accent') || '#0a5bd3').convertSRGBToLinear(), edge = new T.Color(dark ? 0x0a0c10 : 0x1f242c), white = new T.Color(0xffffff);
    for (const q of this.items) {
      const on = this.sel.has(q.c.id), vis = !this.hidden.has(q.grp); q.mesh.visible = vis; q.cap.visible = vis && !!this.cut; if (q.lines) { q.lines.visible = vis; q.lines.material.color.copy(edge); q.lines.material.opacity = dark ? 0.7 : 0.5; }
      q.mesh.material.color.copy(on ? acc : q.col); q.cap.material.uniforms.uC.value.copy(on ? acc : q.col).lerp(white, on ? 0.15 : 0.32);
      // the chosen part shines through whatever covers it
      if (on && !q.ghost) { q.ghost = new T.InstancedMesh(q.mesh.geometry, new T.MeshBasicMaterial({ color: acc, transparent: true, opacity: 0.3, depthTest: false, depthWrite: false }), q.c.at.length); q.ghost.frustumCulled = false; q.ghost.renderOrder = 5; q.M.forEach((M, i) => q.ghost.setMatrixAt(i, M)); q.was = null; this.root.add(q.ghost); q.ghost.position.copy(q.mesh.position); }
      if (!on && q.ghost) { this.root.remove(q.ghost); q.ghost.material.dispose(); q.ghost.dispose(); q.ghost = null; } if (q.ghost) q.ghost.visible = true;
    }
    this.place(); this.request();
  }
  pick(ev) {
    if (!this.S) return; const T = this.T, r = this.renderer.domElement.getBoundingClientRect(), ray = new T.Raycaster(); ray.setFromCamera({ x: (ev.clientX - r.left) / r.width * 2 - 1, y: -(ev.clientY - r.top) / r.height * 2 + 1 }, this.camera); this.root.updateMatrixWorld(true);
    // where the die is cut, the first surface behind the plane belongs to the part that is cut
    const L = this.items.filter(q => q.mesh.visible).map(q => { q.mesh.material.side = T.DoubleSide; return q.mesh; }), hit = ray.intersectObjects(L, false).find(h => this.plane.distanceToPoint(h.point) >= -1e-6); for (const m of L) m.material.side = T.FrontSide;
    const id = hit ? hit.object.userData.item.c.id : null, next = id == null || (this.sel.size === 1 && this.sel.has(id)) ? null : id; this.select(next); if (this.onPick) this.onPick(next);
  }
  // strokes of the press, one step after the other so that each can be told: the punches leave the strip (out), the lifters
  // raise it (lift), it moves on by one pitch (feed), the pilots find their holes (pilot), the stripper clamps the strip
  // (hold), the tools cut and form (work). The drawn strip shows every station after its stroke, so when the tools close on
  // the strip that has moved on, it looks the same again.
  // say(step): called whenever the next one starts
  play(n = 2, done = null, say = null) {
    this.stop(); const S = this.S; if (!S) return; let was = ''; const T1 = 10000, back = this.s, H = this.range, tr = Math.max(...S.secs.map(q => q.travel)), ease = x => x * x * (3 - 2 * x), seg = (x, a, b) => ease(Math.min(1, Math.max(0, (x - a) / (b - a)))), NEXT = [['out', 0.16], ['lift', 0.36], ['feed', 0.5], ['pilot', 0.68], ['hold', 0.8], ['work', 2]]; this.size(); const t0 = performance.now();
    const step = now => {
      const t = (now - t0) / T1; if (t >= n) { this.stop(); this.s = back; this.place(); if (done) done(); return; } const x = t % 1, down = seg(x, 0.8, 0.96);
      this.s = tr * (seg(x, 0.02, 0.14) - down) + (H - tr) * (seg(x, 0.16, 0.34) - seg(x, 0.5, 0.67)); this.feed = down > 0.985 ? 0 : S.D.p * seg(x, 0.36, 0.49); this.place(); const ph = NEXT.find(q => x < q[1])[0]; if (say && ph !== was) say((was = ph)); this.play_ = requestAnimationFrame(step);
    };
    this.whenDone = done; this.play_ = requestAnimationFrame(step);
  }
  stop() { if (this.play_) { cancelAnimationFrame(this.play_); this.play_ = 0; this.feed = 0; if (this.S) this.place(); const d = this.whenDone; this.whenDone = null; if (d) d(); } }
  // pictures for the report, always on a light ground: the die taken apart, and cut along the strip. The view the user
  // has set up comes back afterwards.
  pictures(w = 1400, h = 860) {
    if (!this.S) return []; const c = this.camera, R = this.renderer, pr = R.getPixelRatio(), keep = { s: this.s, e: this.e, cut: this.cut, sel: this.sel, hidden: this.hidden, dark: this.dark, dist: this.dist, ref: this.ref, radius: this.radius, pos: c.position.clone(), tgt: this.controls.target.clone(), near: c.near, far: c.far }, out = []; this.stop();
    const set = q => { this.s = q.s; this.e = q.e; this.section(q.cut ? q.cut.axis : 'y', q.cut ? q.cut.f : null); this.paint(); };
    try {
      R.setPixelRatio(1); R.setSize(w, h, false); R.setClearColor(0xf4f5f7, 1); this.lens(w, h); this.dark = () => false; this.sel = new Set(); this.hidden = new Set();
      for (const [q, text] of [[{ s: 0, e: 0.6 }, 'The die set taken apart: upper half, stripper, strip and lower half.'], [{ s: 0, e: 0, cut: { axis: 'y', f: 0.5 }, look: [0.3, -1.4, 0.55] }, 'Closed and cut along the middle of the strip.']]) { set(q); this.fit(false, q.look); this.controls.update(); this.render(h); const pic = document.createElement('canvas'), g = pic.getContext('2d'); pic.width = w; pic.height = h; g.drawImage(R.domElement, 0, 0, w, h); letter(g, this.plates(w, h), w, h); out.push([pic.toDataURL('image/jpeg', 0.86), text]); }
    } catch (e) { console.warn('no pictures of the die:', e.message); } finally {
      delete this.dark; R.setClearColor(0x000000, 0); R.setPixelRatio(pr); this.sel = keep.sel; this.hidden = keep.hidden; this.dist = keep.dist; set(keep); this.resize(); c.position.copy(keep.pos); c.near = keep.near; c.far = keep.far; c.updateProjectionMatrix(); this.controls.target.copy(keep.tgt); this.controls.update(); this.ref = keep.ref; this.radius = keep.radius; this.render();
    }
    return out;
  }
}
