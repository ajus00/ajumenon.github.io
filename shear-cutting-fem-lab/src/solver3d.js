'use strict';
/* =====================================================================
   Shear-cutting FEM solver, 3D (shaped punches)
   Explicit dynamic, updated Lagrangian, linear tetrahedra with nodally
   averaged volumetric strain rate (average nodal pressure type,
   Bonet & Burton 1998), the 3D counterpart of the 2D solver in solver.js.
   - Punch outline: rounded rectangle (rectangle, square, slot or round
     punch) with corner radius r. A quarter of the punch is modelled with
     two symmetry planes; long straight sides are cut off at 2.5 t from
     the corner with plane-strain planes (no tangential motion), which is
     exact where the straight cut is already plane strain.
   - Mesh: band of hexahedra (6 tetrahedra each) that follows the cut
     line: graded across the clearance gap exactly as the 2D section,
     uniform through the thickness, graded along the outline towards the
     corner.
   - J2 plasticity, Jaumann rate, radial return with Newton, Swift-Voce
     hardening, Johnson-Cook rate and thermal factors, adiabatic heating.
   - Normalised Cockcroft-Latham damage, element deletion.
   - Rigid punch, die and stripper: the 2D edge profile of each tool is
     swept along the punch outline (die opening = outline + clearance),
     kinematic contact with Coulomb friction.
   Units: mm, N, s, MPa, tonne. Needs BS (solver.js).
   ===================================================================== */

var BS3 = (function () {
  const PI = Math.PI;

  /* ---------- punch outline (rounded rectangle, quarter model) ----------
     Plan coordinates (x, z); the punch axis is y. Half sizes A (x), B (z), corner radius r.
     The modelled quarter runs from the plane z = zs (segment 1: straight side x = A) over the
     corner arc to the plane x = xe (segment 3: straight side z = B). */
  function outline(shape, t, trunc) {
    const kind = shape.kind || 'rect';
    let a = +shape.a || 20, b = +shape.b || 10, r = +shape.r;
    if (kind === 'round') { b = a; r = a / 2; }
    if (kind === 'square') { b = a; }
    if (kind === 'slot') { r = Math.min(a, b) / 2; }
    const A = a / 2, B = b / 2;
    const rmin = Math.min(A, B, Math.max(0.2 * t, 0.2));
    r = Math.min(Math.min(A, B), Math.max(rmin, isFinite(r) ? r : t));
    const Ltr = trunc == null ? 2.5 * t : trunc;
    const L1 = Math.max(0, B - r), L3 = Math.max(0, A - r);
    const L1p = Math.min(L1, Ltr), L3p = Math.min(L3, Ltr);
    const zs = B - r - L1p, xe = A - r - L3p;
    const xiA = -0.5 * r;
    const arcL = r * PI / 2;
    const O = { kind, a, b, A, B, r, L1, L3, L1p, L3p, zs, xe, xiA, arcL, Ltr, full: L1p >= L1 - 1e-9 && L3p >= L3 - 1e-9 };
    // point on the outline offset by xi (outside > 0), segment seg (1 side, 2 arc, 3 side), fraction u
    O.exact = function (xi, seg, u) {
      if (seg === 1) return [A + xi, zs + u * L1p];
      if (seg === 2) { const th = u * PI / 2, rr = r + xi; return [A - r + rr * Math.cos(th), B - r + rr * Math.sin(th)]; }
      return [A - r - u * L3p, B + xi];
    };
    // mesh mapping: exact offsets for xi >= xiA, affine shrink towards (xe, zs) inside
    O.plan = function (xi, seg, u) {
      if (xi >= xiA) return O.exact(xi, seg, u);
      const p = O.exact(xiA, seg, u);
      const lx = 1 - (xiA - xi) / (A + xiA - xe), lz = 1 - (xiA - xi) / (B + xiA - zs);
      return [xe + lx * (p[0] - xe), zs + lz * (p[1] - zs)];
    };
    O.room = Math.min(A + xiA - xe, B + xiA - zs);
    // perimeter of the full punch
    O.perim = 4 * (L1 + L3) + 2 * PI * r;
    O.area = 4 * A * B - (4 - PI) * r * r;
    return O;
  }
  // signed distance from the outline of a rounded rectangle (half sizes A, B, radius r) and outward plan normal
  function sdRR(x, z, A, B, r, o) {
    const ax = Math.abs(x), az = Math.abs(z), qx = ax - (A - r), qz = az - (B - r);
    const sx = x < 0 ? -1 : 1, sz = z < 0 ? -1 : 1;
    if (qx > 0 && qz > 0) { const L = Math.hypot(qx, qz); o.d = L - r; o.nx = sx * qx / L; o.nz = sz * qz / L; }
    else if (qx > qz) { o.d = qx - r; o.nx = sx; o.nz = 0; }
    else { o.d = qz - r; o.nx = 0; o.nz = sz; }
    return o;
  }
  // stations along the outline (at xi = 0): seg, u, arc length s, tributary length
  function stations(O, dsC, dsMax) {
    const st = [];
    const add = (seg, u, s) => st.push({ seg, u, s });
    let s = 0;
    if (O.L1p > 1e-9) {
      const sp = BS.graded(O.L1p, dsC, 1.3, dsMax).reverse();
      let acc = 0; add(1, 0, 0);
      for (const d of sp) { acc += d; add(1, Math.min(1, acc / O.L1p), acc); }
      s = O.L1p; st.pop();
    }
    const nA = Math.min(36, Math.max(3, Math.ceil(O.arcL / dsC)));
    for (let i = 0; i <= nA; i++) add(2, i / nA, s + O.arcL * i / nA);
    s += O.arcL;
    if (O.L3p > 1e-9) {
      const sp = BS.graded(O.L3p, dsC, 1.3, dsMax);
      let acc = 0;
      for (const d of sp) { acc += d; add(3, Math.min(1, acc / O.L3p), s + acc); }
    }
    for (let k = 0; k < st.length; k++) {
      const a = k > 0 ? st[k].s - st[k - 1].s : 0, b = k < st.length - 1 ? st[k + 1].s - st[k].s : 0;
      st[k].w = 0.5 * (a + b);
    }
    return st;
  }

  function maxPrincipal(a, b, c, d, e, f) { // xx yy zz xy yz zx
    const q = (a + b + c) / 3, p1 = d * d + e * e + f * f;
    const p2 = (a - q) * (a - q) + (b - q) * (b - q) + (c - q) * (c - q) + 2 * p1;
    const p = Math.sqrt(p2 / 6);
    if (p < 1e-9) return q;
    const B11 = (a - q) / p, B22 = (b - q) / p, B33 = (c - q) / p, B12 = d / p, B23 = e / p, B13 = f / p;
    const det = B11 * (B22 * B33 - B23 * B23) - B12 * (B12 * B33 - B23 * B13) + B13 * (B12 * B23 - B22 * B13);
    let r = det / 2; if (r < -1) r = -1; else if (r > 1) r = 1;
    return q + 2 * p * Math.cos(Math.acos(r) / 3);
  }

  function run(P, progress) {
    const tStart = Date.now();
    const t = P.t, mat = P.mat;
    const E = mat.E, nu = mat.nu, rho = mat.rho || 7.85e-9;
    const G = E / (2 * (1 + nu)), lam = E * nu / ((1 + nu) * (1 - 2 * nu));
    const cd = Math.sqrt((lam + 2 * G) / rho);
    const flow = BS.makeFlow(mat.flow);
    const rateC = mat.rateC || 0, rateRef = mat.rateRef || 1e-3;
    const T0 = 293, Tm = mat.Tm || 1773, mT = mat.mT || 1.0;
    const rhoCp = mat.rhoCp || 3.611, betaTQ = mat.betaTQ == null ? 0.9 : mat.betaTQ;
    const epsF = Math.max(0.02, (P.frac && P.frac.ef) || 0.6);
    const mu = P.mu == null ? 0.1 : P.mu;
    const vReal = Math.max(0.1, P.vReal || 100);
    const heatOn = P.thermal !== 'isothermal' && vReal >= 5;
    const NT = Math.max(6, Math.round(P.nT || 12));
    const h = t / NT;
    const warnings = [];
    if (P.thermal !== 'isothermal' && !heatOn) warnings.push('Low punch speed: temperature rise treated as negligible (isothermal).');

    /* --- geometry --- */
    const c = P.clr * t;
    const O = outline(P.shape || {}, t, P.trunc);
    const specP = BS.specFromLegacy(P, 'punch'), specD = BS.specFromLegacy(P, 'die');
    const Lfar = Math.max(10 * t, 20);
    const pEdge = BS.buildProfile(specP, Lfar), dEdge = BS.buildProfile(specD, Lfar);
    const sGap = Math.max(0.02, 0.01 * t);
    const sEdge = BS.buildProfile({ kind: 'radius', r: Math.min(0.1, 0.1 * t) }, Lfar);
    const pExt = Math.min(0.25 * t, pEdge.ext), dExt = Math.min(0.25 * t, dEdge.ext);
    if (pEdge.ext > 0.3 * t || dEdge.ext > 0.3 * t) warnings.push('Edge modification larger than 0.3 t: the fine mesh covers only 0.25 t around the edge.');

    /* --- section grid across the cut line (xi) --- */
    let xi0 = Math.max(-3 * t, O.xiA - 0.85 * O.room);
    const xi1 = c + 2.5 * t;
    if (xi0 > -0.6 * t) warnings.push('Small punch: the slug is modelled only ' + (-xi0).toFixed(2) + ' mm inside the cutting edge.');
    const nGapMin = Math.max(4, Math.round(P.nGap || 4));
    let g0 = -0.25 * c - 0.6 * pExt, g1 = c + 0.25 * c + 0.6 * dExt;
    if (g0 < xi0) g0 = xi0;
    const ng = Math.max(nGapMin, Math.round((g1 - g0) / h)), wg = (g1 - g0) / ng;
    const xf0 = Math.max(xi0, Math.min(g0, -(0.25 * t + 1.2 * pExt))), xf1 = Math.max(g1, c + 0.25 * t + 1.2 * dExt);
    const gr = 1.3, hmax = Math.max(t / 3, h);
    const toH = (L) => BS.graded(L, Math.min(h, wg * 1.3), 1.3, h);
    const lf = toH(g0 - xf0).reverse(), rf = toH(xf1 - g1);
    const left = BS.graded(xf0 - xi0, h * gr, gr, hmax).reverse();
    const right = BS.graded(xi1 - xf1, h * gr, gr, hmax);
    const xs = [xi0]; let xx = xi0;
    const push = (arr, end) => { for (const s of arr) { xx += s; xs.push(xx); } xs[xs.length - 1] = end; xx = end; };
    push(left, xf0); push(lf, g0);
    for (let i = 0; i < ng; i++) { xx += wg; xs.push(xx); } xs[xs.length - 1] = g1; xx = g1;
    push(rf, xf1); push(right, xi1);
    for (let i = xs.length - 1; i > 0; i--) if (xs[i] - xs[i - 1] < 1e-9) xs.splice(i, 1);
    const nx = xs.length - 1, ny = NT;

    /* --- stations along the outline --- */
    const dsC = Math.max(h, (P.dsF || 1.6) * h), dsMax = 0.5 * t;
    const ST = stations(O, dsC, dsMax);
    const nk = ST.length - 1;
    const nI = nx + 1, nJ = ny + 1, nIJ = nI * nJ;
    const nN = nIJ * (nk + 1);
    const ne = 6 * nx * ny * nk;
    if (ne > (P.maxElems || 900000)) throw new Error('3D mesh too large (' + ne + ' elements): use a smaller punch or a coarser quality.');

    const X = new Float64Array(nN), Y = new Float64Array(nN), Z = new Float64Array(nN);
    const VX = new Float64Array(nN), VY = new Float64Array(nN), VZ = new Float64Array(nN);
    const FX = new Float64Array(nN), FY = new Float64Array(nN), FZ = new Float64Array(nN);
    const M = new Float64Array(nN), NV = new Float64Array(nN), NW = new Float64Array(nN);
    const XI0 = new Float64Array(nN), FIX = new Uint8Array(nN), FL = new Uint8Array(nN), nAct = new Uint8Array(nN).fill(1);
    const KN = new Int32Array(nN);
    // FIX bits: 1 fix vx, 4 fix vz. FL bits: 1 top, 2 bottom, 4 punch flank contact, 8 die flank contact, 16 punch, 32 die
    for (let k = 0; k <= nk; k++) {
      const S = ST[k];
      for (let i = 0; i <= nx; i++) {
        const p = O.plan(xs[i], S.seg, S.u);
        for (let j = 0; j <= ny; j++) {
          const n = i + nI * (j + nJ * k);
          X[n] = p[0]; Y[n] = j * h; Z[n] = p[1]; XI0[n] = xs[i]; KN[n] = k;
          if (j === ny) FL[n] |= 1; if (j === 0) FL[n] |= 2;
          if (i === 0 || i === nx) FIX[n] |= 5;
          if (k === 0) FIX[n] |= 4;
          if (k === nk) FIX[n] |= 1;
        }
      }
    }
    // tetrahedra: Kuhn split of each hexahedron along its main diagonal
    const CN = new Int32Array(4 * ne);
    const KUHN = [[0, 1, 2, 6], [0, 2, 3, 6], [0, 3, 7, 6], [0, 7, 4, 6], [0, 4, 5, 6], [0, 5, 1, 6]];
    let e = 0;
    const hv = new Int32Array(8);
    for (let k = 0; k < nk; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const b0 = i + nI * (j + nJ * k);
      hv[0] = b0; hv[1] = b0 + 1; hv[2] = b0 + 1 + nI; hv[3] = b0 + nI;
      hv[4] = b0 + nIJ; hv[5] = b0 + 1 + nIJ; hv[6] = b0 + 1 + nI + nIJ; hv[7] = b0 + nI + nIJ;
      for (const T of KUHN) {
        let a = hv[T[0]], b = hv[T[1]], cc = hv[T[2]], d = hv[T[3]];
        const v6 = vol6(a, b, cc, d);
        if (v6 < 0) { const q = b; b = cc; cc = q; }
        CN[4 * e] = a; CN[4 * e + 1] = b; CN[4 * e + 2] = cc; CN[4 * e + 3] = d; e++;
      }
    }
    function vol6(a, b, cc, d) {
      const ax = X[b] - X[a], ay = Y[b] - Y[a], az = Z[b] - Z[a];
      const bx = X[cc] - X[a], by = Y[cc] - Y[a], bz = Z[cc] - Z[a];
      const qx = X[d] - X[a], qy = Y[d] - Y[a], qz = Z[d] - Z[a];
      return ax * (by * qz - bz * qy) - ay * (bx * qz - bz * qx) + az * (bx * qy - by * qx);
    }
    // node -> element adjacency (CSR)
    const NEc = new Int32Array(nN + 1);
    for (let i = 0; i < 4 * ne; i++) NEc[CN[i] + 1]++;
    for (let n = 0; n < nN; n++) NEc[n + 1] += NEc[n];
    const NEl = new Int32Array(4 * ne); { const fill = NEc.slice(0, nN); for (let q = 0; q < ne; q++) for (let k = 0; k < 4; k++) NEl[fill[CN[4 * q + k]]++] = q; }

    const S6 = new Float64Array(6 * ne), EPS = new Float64Array(ne), DAM = new Float64Array(ne), TE = new Float64Array(ne).fill(T0);
    const V0 = new Float64Array(ne), ME = new Float64Array(ne), MF = new Float64Array(ne).fill(1);
    const GR = new Float64Array(12 * ne), LD = new Float64Array(10 * ne); // shape-function gradients; D (6), W (3), V
    const eAct = new Uint8Array(ne).fill(1);
    let Lmin0 = 1e30;
    function altMin(a, b, cc, d, v6) {
      // smallest altitude = 3 V / largest face area = v6 / (2 * max area)
      const fa = (p, q, r) => {
        const ux = X[q] - X[p], uy = Y[q] - Y[p], uz = Z[q] - Z[p], wx = X[r] - X[p], wy = Y[r] - Y[p], wz = Z[r] - Z[p];
        const cx = uy * wz - uz * wy, cy = uz * wx - ux * wz, cz = ux * wy - uy * wx; return Math.sqrt(cx * cx + cy * cy + cz * cz);
      };
      const A2 = Math.max(fa(a, b, cc), fa(a, b, d), fa(a, cc, d), fa(b, cc, d));
      return v6 / A2;
    }
    for (let q = 0; q < ne; q++) {
      const a = CN[4 * q], b = CN[4 * q + 1], cc = CN[4 * q + 2], d = CN[4 * q + 3];
      const v6 = vol6(a, b, cc, d);
      V0[q] = v6 / 6;
      const L = altMin(a, b, cc, d, v6); if (L < Lmin0) Lmin0 = L;
    }

    /* --- time step & mass scaling (as the 2D solver) --- */
    const CFL = 0.6;
    const Sdesign = (P.maxStroke || 1.0) * t;
    const vSim = 1000;
    const Ttot = Sdesign / vSim;
    const dtc0 = CFL * Lmin0 / cd;
    // number of steps: at least P.steps, and enough that the mass scaling stays below msMax
    // (kinetic energy below a few % of the internal energy, checked in the validation runs)
    const msMax = P.msMax || 15000;
    const Ntarget = Math.max(800, P.steps || 2000, Math.ceil(Ttot / (dtc0 * Math.sqrt(msMax))));
    let dt = Ttot / Ntarget;
    let MS = Math.pow(dt / dtc0, 2);
    if (MS < 1) { MS = 1; dt = dtc0; }
    const rhoS = rho * MS, dtFull = dt, Ltarget = Lmin0;
    const betaD = 0.08 * dt;
    const phiLo = 1 / 16, s1m = 0.025 * t, s2m = 0.09 * t;
    const phiOf = (sk) => { if (sk <= s1m) return phiLo; if (sk >= s2m) return 1; const u = (sk - s1m) / (s2m - s1m); return Math.exp(Math.log(phiLo) * (1 - u * u * (3 - 2 * u))); };
    let phi = phiLo;
    function recomputeMasses() {
      M.fill(0);
      for (let q = 0; q < ne; q++) {
        if (!eAct[q]) continue;
        const mm = rhoS * V0[q] * MF[q] * phi / 4;
        M[CN[4 * q]] += mm; M[CN[4 * q + 1]] += mm; M[CN[4 * q + 2]] += mm; M[CN[4 * q + 3]] += mm;
      }
      for (let n = 0; n < nN; n++) if (M[n] <= 0 && nAct[n]) { nAct[n] = 0; VX[n] = VY[n] = VZ[n] = 0; }
    }
    recomputeMasses();
    const wa = -0.5 * pExt, wb = c + 0.5 * dExt;
    const wRef = (x) => { if (x <= wa) return 1; if (x >= wb) return 0; const u = (x - wa) / (wb - wa); return 1 - u * u * (3 - 2 * u); };
    const DMP = new Float32Array(nN), VREF = new Float32Array(nN);
    const dampLo = -0.45 * t - pExt, dampHi = c + 0.45 * t + dExt;
    for (let n = 0; n < nN; n++) {
      const x = XI0[n];
      VREF[n] = -vSim * wRef(x); VY[n] = VREF[n];
      if (x < dampLo) DMP[n] = Math.min(1, (dampLo - x) / (0.3 * t));
      else if (x > dampHi) DMP[n] = Math.min(1, (x - dampHi) / (0.3 * t));
    }

    /* --- tools (2D profiles swept along the outline; local X = sx (xi - ox)) --- */
    const tools = [
      { name: 'punch', T: pEdge, ox: 0, oy: t, sx: 1, sy: 1, vy: 0, Fy: 0 },
      { name: 'die', T: dEdge, ox: c, oy: 0, sx: -1, sy: -1, vy: 0, Fy: 0 },
      { name: 'stripper', T: sEdge, ox: sGap, oy: t, sx: -1, sy: 1, vy: 0, Fy: 0 }
    ];
    const Hh = { g: 0, nx: 0, ny: 0, prim: 0, s: 0 }, SD = { d: 0, nx: 0, nz: 0 };
    const binK = new Float64Array(nk + 1), accK = new Float64Array(nk + 1), peakK = new Float64Array(nk + 1);

    /* --- outputs --- */
    const nFrames = P.nFrames == null ? 30 : P.nFrames;
    const frames = [];
    const hist = { s: [], F: [], Fm: [], KE: [], IE: [] };
    let stroke = 0, step = 0, Fmax = 0, sFmax = 0, IE = 0;
    let sepStroke = -1, crackP = -1, crackD = -1, ndel = 0, ndist = 0, stopAt = -1;
    let accF = 0, accN = 0, Fcur = 0, FcurM = 0;
    const pending = [];
    const topRef = () => t - 0.5 * stroke;
    const tribK = ST.map(s => s.w);
    const fullScale = (Fm, kk) => {
      // force of the whole punch from the quarter model: add the cut-off straight lengths at the
      // plane-strain force per length measured next to the truncation planes
      let f1 = 0, f3 = 0;
      if (O.L1 - O.L1p > 1e-9) f1 = (kk[0] + kk[1]) / Math.max(1e-9, tribK[0] + tribK[1]);
      if (O.L3 - O.L3p > 1e-9) f3 = (kk[nk] + kk[nk - 1]) / Math.max(1e-9, tribK[nk] + tribK[nk - 1]);
      return 4 * (Fm + f1 * (O.L1 - O.L1p) + f3 * (O.L3 - O.L3p));
    };

    function nodalField(arr, out) {
      out.fill(0); const cnt = new Float32Array(nN);
      for (let q = 0; q < ne; q++) { if (!eAct[q]) continue; const v = arr(q); for (let k = 0; k < 4; k++) { const n = CN[4 * q + k]; out[n] += v; cnt[n]++; } }
      for (let n = 0; n < nN; n++) if (cnt[n]) out[n] /= cnt[n];
      return out;
    }
    function elemStress(q, o) {
      const s = 6 * q, sxx = S6[s], syy = S6[s + 1], szz = S6[s + 2], sxy = S6[s + 3], syz = S6[s + 4], szx = S6[s + 5];
      const p = (sxx + syy + szz) / 3, dx = sxx - p, dy = syy - p, dz = szz - p;
      const vm = Math.sqrt(1.5 * (dx * dx + dy * dy + dz * dz + 2 * (sxy * sxy + syz * syz + szx * szx)));
      o.vm = vm; o.p = p; o.s1 = maxPrincipal(sxx, syy, szz, sxy, syz, szx); return o;
    }
    function saveFrame(final) {
      const fr = { stroke, punchY: tools[0].oy, F: Fcur, final: !!final, X: new Float32Array(3 * nN), act: eAct.slice() };
      for (let n = 0; n < nN; n++) { fr.X[3 * n] = X[n]; fr.X[3 * n + 1] = Y[n]; fr.X[3 * n + 2] = Z[n]; }
      const vm = new Float32Array(ne), s1 = new Float32Array(ne), pr = new Float32Array(ne), o = { vm: 0, p: 0, s1: 0 };
      for (let q = 0; q < ne; q++) { if (!eAct[q]) continue; elemStress(q, o); vm[q] = o.vm; s1[q] = o.s1; pr[q] = o.p; }
      fr.eps = nodalField(q => EPS[q], new Float32Array(nN));
      fr.vm = nodalField(q => vm[q], new Float32Array(nN));
      fr.s1 = nodalField(q => s1[q], new Float32Array(nN));
      fr.p = nodalField(q => -pr[q], new Float32Array(nN));
      fr.tri = nodalField(q => vm[q] > 1 ? Math.max(-2, Math.min(2, pr[q] / vm[q])) : 0, new Float32Array(nN));
      fr.dam = nodalField(q => Math.min(1, DAM[q]), new Float32Array(nN));
      fr.T = nodalField(q => TE[q] - 273.15, new Float32Array(nN));
      frames.push(fr);
    }
    function deleteElem(q, kind) {
      if (!eAct[q]) return;
      eAct[q] = 0; ndel++; if (kind === 2) ndist++;
      if (kind === 1) {
        let yc = 0, xc = 0; for (let k = 0; k < 4; k++) { yc += Y[CN[4 * q + k]] / 4; xc += XI0[CN[4 * q + k]] / 4; }
        if (yc > 0.5 * topRef()) { if (crackP < 0) crackP = stroke; } else if (crackD < 0) crackD = stroke;
        for (let k = 0; k < 4; k++) FL[CN[4 * q + k]] |= 64;
      }
    }
    // connectivity between strip and slug
    const visit = new Int32Array(ne); let stamp = 0;
    function reach(seed, target, mark) {
      if (!eAct[seed]) return false;
      stamp++; const stk = [seed]; visit[seed] = stamp; if (mark) mark[seed] = 1;
      while (stk.length) {
        const q = stk.pop(); if (q === target) return true;
        for (let k = 0; k < 4; k++) {
          const n = CN[4 * q + k];
          for (let p = NEc[n]; p < NEc[n + 1]; p++) { const f = NEl[p]; if (visit[f] !== stamp && eAct[f]) { visit[f] = stamp; if (mark) mark[f] = 1; stk.push(f); } }
        }
      }
      return false;
    }
    const hexId = (i, j, k) => 6 * (i + nx * (j + ny * k));
    const kMid = Math.floor(nk / 2), jMid = Math.floor(ny / 2);
    const seedStrip = hexId(nx - 1, jMid, kMid), seedSlug = hexId(0, jMid, kMid);
    // per layer of hexahedra between two stations: stroke at which the layer is cut through
    const perLayer = 6 * nx * ny, sepK = new Float64Array(nk).fill(-1);
    function layerCut(k) {
      const a = hexId(nx - 1, jMid, k), b = hexId(0, jMid, k), lo = k * perLayer, hi = lo + perLayer;
      let sa = -1, sb = -1;
      for (let q = a; q < a + 6; q++) if (eAct[q]) { sa = q; break; }
      for (let q = b; q < b + 6; q++) if (eAct[q]) { sb = q; break; }
      if (sa < 0 || sb < 0) return true;
      stamp++; const stk = [sa]; visit[sa] = stamp;
      while (stk.length) {
        const q = stk.pop(); if (q >= b && q < b + 6) return false;
        for (let kk = 0; kk < 4; kk++) {
          const n = CN[4 * q + kk];
          for (let p = NEc[n]; p < NEc[n + 1]; p++) { const f = NEl[p]; if (f >= lo && f < hi && visit[f] !== stamp && eAct[f]) { visit[f] = stamp; stk.push(f); } }
        }
      }
      return true;
    }

    /* ======================= time loop ======================= */
    let nextFrame = 0;
    const frameDs = nFrames > 0 ? Sdesign / nFrames : 1e9;
    const histEvery = Math.max(2, Math.round(Ntarget / 400));
    const maxSteps = Math.round(Ntarget * 1.35) + 1000;
    let sepChecked = 0, done = false, separated = false, lastProg = 0;
    if (nFrames > 0) saveFrame(false);

    while (!done) {
      step++;
      const phiN = phiOf(stroke);
      if (phiN !== phi) { const kf = phiN / phi; for (let n = 0; n < nN; n++) M[n] *= kf; phi = phiN; }
      dt = dtFull * Math.sqrt(phi);
      const rateScale = vReal / vSim, dtPhys = dt * vSim / vReal;
      tools[0].vy = -vSim;
      for (const T of tools) T.Fy = 0;
      binK.fill(0);

      // 1. velocities
      const cdt = (separated ? 0.004 : stroke < 0.04 * t ? 0.06 : 0.025);
      for (let n = 0; n < nN; n++) {
        if (!nAct[n]) continue;
        const im = dt / M[n];
        VX[n] -= FX[n] * im; VY[n] -= FY[n] * im; VZ[n] -= FZ[n] * im;
        const dmp = DMP[n];
        if (dmp > 0) { const kq = cdt * dmp; VX[n] -= kq * VX[n]; VZ[n] -= kq * VZ[n]; VY[n] -= kq * (VY[n] - VREF[n]); }
        const fx = FIX[n]; if (fx & 1) VX[n] = 0; if (fx & 4) VZ[n] = 0;
      }
      // 2. contact
      for (let ti = 0; ti < 3; ti++) {
        const TL = tools[ti], oyN = TL.oy + TL.vy * dt, sx = TL.sx, sy = TL.sy, pr = TL.T;
        const flankFlag = ti === 0 ? 4 : 8, anyFlag = ti === 0 ? 16 : 32;
        for (let n = 0; n < nN; n++) {
          if (!nAct[n]) continue;
          const yn = Y[n] + VY[n] * dt, Yl = sy * (yn - oyN);
          if (Yl < pr.win.y0) continue;
          const xn = X[n] + VX[n] * dt, zn = Z[n] + VZ[n] * dt;
          sdRR(xn, zn, O.A, O.B, O.r, SD);
          const Xl = sx * (SD.d - TL.ox);
          if (Xl > pr.win.x1) continue;
          if (!BS.hitProfile(pr, Xl, Yl, Hh)) continue;
          const nxi = sx * Hh.nx, nyg = sy * Hh.ny;
          const gx = nxi * SD.nx, gy = nyg, gz = nxi * SD.nz;
          const m = M[n], dvn = Hh.g / dt;
          let vx = VX[n] + gx * dvn, vy = VY[n] + gy * dvn, vz = VZ[n] + gz * dvn;
          const rx = vx, ry = vy - TL.vy, rz = vz;
          const rn = rx * gx + ry * gy + rz * gz;
          const tx = rx - rn * gx, ty = ry - rn * gy, tz = rz - rn * gz;
          const vt = Math.sqrt(tx * tx + ty * ty + tz * tz), dvmax = mu * dvn;
          if (vt <= dvmax) { vx -= tx; vy -= ty; vz -= tz; }
          else { const kq = dvmax / vt; vx -= kq * tx; vy -= kq * ty; vz -= kq * tz; }
          const fx = FIX[n]; if (fx & 1) vx = 0; if (fx & 4) vz = 0;
          const fy = m * (vy - VY[n]) / dt;
          VX[n] = vx; VY[n] = vy; VZ[n] = vz;
          TL.Fy -= fy;
          if (ti === 0) binK[KN[n]] -= fy;
          if (ti < 2) { FL[n] |= anyFlag; if (Hh.prim === 2) FL[n] |= flankFlag; }
        }
      }
      // 3. positions
      for (let n = 0; n < nN; n++) { if (!nAct[n]) continue; X[n] += VX[n] * dt; Y[n] += VY[n] * dt; Z[n] += VZ[n] * dt; FX[n] = 0; FY[n] = 0; FZ[n] = 0; NV[n] = 0; NW[n] = 0; }
      for (const T of tools) T.oy += T.vy * dt;
      stroke = t - tools[0].oy;

      // 4. element pass 1: gradients, rate of deformation, nodal volume change
      for (let q = 0; q < ne; q++) {
        if (!eAct[q]) continue;
        const a = CN[4 * q], b = CN[4 * q + 1], cc = CN[4 * q + 2], d = CN[4 * q + 3];
        const x0 = X[a], y0 = Y[a], z0 = Z[a];
        const ax = X[b] - x0, ay = Y[b] - y0, az = Z[b] - z0;
        const bx = X[cc] - x0, by = Y[cc] - y0, bz = Z[cc] - z0;
        const qx = X[d] - x0, qy = Y[d] - y0, qz = Z[d] - z0;
        // rows of J^-1 = (b x q, q x a, a x b) / det
        const c1x = by * qz - bz * qy, c1y = bz * qx - bx * qz, c1z = bx * qy - by * qx;
        const det = ax * c1x + ay * c1y + az * c1z;
        if (!(det > 1e-16)) { pending.push(q, 2); continue; }
        const id = 1 / det;
        const g1x = c1x * id, g1y = c1y * id, g1z = c1z * id;
        const g2x = (qy * az - qz * ay) * id, g2y = (qz * ax - qx * az) * id, g2z = (qx * ay - qy * ax) * id;
        const g3x = (ay * bz - az * by) * id, g3y = (az * bx - ax * bz) * id, g3z = (ax * by - ay * bx) * id;
        const g0x = -(g1x + g2x + g3x), g0y = -(g1y + g2y + g3y), g0z = -(g1z + g2z + g3z);
        const o = 12 * q;
        GR[o] = g0x; GR[o + 1] = g0y; GR[o + 2] = g0z; GR[o + 3] = g1x; GR[o + 4] = g1y; GR[o + 5] = g1z;
        GR[o + 6] = g2x; GR[o + 7] = g2y; GR[o + 8] = g2z; GR[o + 9] = g3x; GR[o + 10] = g3y; GR[o + 11] = g3z;
        const va = VX[a], vb = VX[b], vc = VX[cc], vd = VX[d];
        const ua = VY[a], ub = VY[b], uc = VY[cc], ud = VY[d];
        const wa_ = VZ[a], wb_ = VZ[b], wc = VZ[cc], wd = VZ[d];
        const Lxx = va * g0x + vb * g1x + vc * g2x + vd * g3x, Lxy = va * g0y + vb * g1y + vc * g2y + vd * g3y, Lxz = va * g0z + vb * g1z + vc * g2z + vd * g3z;
        const Lyx = ua * g0x + ub * g1x + uc * g2x + ud * g3x, Lyy = ua * g0y + ub * g1y + uc * g2y + ud * g3y, Lyz = ua * g0z + ub * g1z + uc * g2z + ud * g3z;
        const Lzx = wa_ * g0x + wb_ * g1x + wc * g2x + wd * g3x, Lzy = wa_ * g0y + wb_ * g1y + wc * g2y + wd * g3y, Lzz = wa_ * g0z + wb_ * g1z + wc * g2z + wd * g3z;
        const V = det / 6;
        const l = 10 * q;
        LD[l] = Lxx; LD[l + 1] = Lyy; LD[l + 2] = Lzz; LD[l + 3] = 0.5 * (Lxy + Lyx); LD[l + 4] = 0.5 * (Lyz + Lzy); LD[l + 5] = 0.5 * (Lzx + Lxz);
        LD[l + 6] = 0.5 * (Lxy - Lyx); LD[l + 7] = 0.5 * (Lxz - Lzx); LD[l + 8] = 0.5 * (Lyz - Lzy); LD[l + 9] = V;
        const vdv = V * (Lxx + Lyy + Lzz);
        NV[a] += vdv; NV[b] += vdv; NV[cc] += vdv; NV[d] += vdv; NW[a] += V; NW[b] += V; NW[cc] += V; NW[d] += V;
      }
      // 5. element pass 2: stress update and internal forces
      let dIE = 0;
      const guard = (step & 15) === 0;
      for (let q = 0; q < ne; q++) {
        if (!eAct[q]) continue;
        const a = CN[4 * q], b = CN[4 * q + 1], cc = CN[4 * q + 2], d = CN[4 * q + 3];
        const l = 10 * q, V = LD[l + 9];
        if (!(V > 0)) continue;
        let Dxx = LD[l], Dyy = LD[l + 1], Dzz = LD[l + 2];
        const Dxy = LD[l + 3], Dyz = LD[l + 4], Dzx = LD[l + 5];
        const W12 = LD[l + 6], W13 = LD[l + 7], W23 = LD[l + 8];
        const dvbar = 0.25 * (NV[a] / NW[a] + NV[b] / NW[b] + NV[cc] / NW[cc] + NV[d] / NW[d]);
        const corr = (dvbar - (Dxx + Dyy + Dzz)) / 3;
        Dxx += corr; Dyy += corr; Dzz += corr;
        const s = 6 * q;
        let sxx = S6[s], syy = S6[s + 1], szz = S6[s + 2], sxy = S6[s + 3], syz = S6[s + 4], szx = S6[s + 5];
        // Jaumann rotation: sigma += dt (W sigma - sigma W)
        {
          const A_ = W12 * dt, B_ = W13 * dt, C_ = W23 * dt;
          const R11 = A_ * sxy + B_ * szx, R12 = A_ * syy + B_ * syz, R13 = A_ * syz + B_ * szz;
          const R21 = -A_ * sxx + C_ * szx, R22 = -A_ * sxy + C_ * syz, R23 = -A_ * szx + C_ * szz;
          const R31 = -B_ * sxx - C_ * sxy, R32 = -B_ * sxy - C_ * syy, R33 = -B_ * szx - C_ * syz;
          sxx += 2 * R11; syy += 2 * R22; szz += 2 * R33; sxy += R12 + R21; syz += R23 + R32; szx += R13 + R31;
        }
        const tr = (Dxx + Dyy + Dzz) * dt;
        sxx += lam * tr + 2 * G * Dxx * dt; syy += lam * tr + 2 * G * Dyy * dt; szz += lam * tr + 2 * G * Dzz * dt;
        sxy += 2 * G * Dxy * dt; syz += 2 * G * Dyz * dt; szx += 2 * G * Dzx * dt;
        const p = (sxx + syy + szz) / 3;
        let dxx = sxx - p, dyy = syy - p, dzz = szz - p;
        const seq = Math.sqrt(1.5 * (dxx * dxx + dyy * dyy + dzz * dzz + 2 * (sxy * sxy + syz * syz + szx * szx)));
        const ep = EPS[q];
        let fac = 1;
        if (rateC > 0) {
          const dm = (Dxx + Dyy + Dzz) / 3, ex = Dxx - dm, ey = Dyy - dm, ez = Dzz - dm;
          const edot = Math.sqrt((2 / 3) * (ex * ex + ey * ey + ez * ez + 2 * (Dxy * Dxy + Dyz * Dyz + Dzx * Dzx))) * rateScale;
          if (edot > rateRef) fac *= 1 + rateC * Math.log(edot / rateRef);
        }
        if (heatOn && TE[q] > T0) { const th = Math.min(0.95, Math.pow((TE[q] - T0) / (Tm - T0), mT)); fac *= 1 - th; }
        const sy0 = flow.s(ep) * fac;
        if (seq > sy0) {
          let dep = (seq - sy0) / (3 * G + flow.h(ep) * fac);
          for (let it = 0; it < 6; it++) {
            const gk = seq - 3 * G * dep - flow.s(ep + dep) * fac;
            const dd = gk / (3 * G + flow.h(ep + dep) * fac);
            dep += dd; if (Math.abs(dd) < 1e-12 + 1e-9 * dep) break;
          }
          if (dep < 0) dep = 0;
          const seqN = Math.max(1e-6, seq - 3 * G * dep), ratio = seqN / seq;
          dxx *= ratio; dyy *= ratio; dzz *= ratio; sxy *= ratio; syz *= ratio; szx *= ratio;
          sxx = dxx + p; syy = dyy + p; szz = dzz + p;
          EPS[q] = ep + dep;
          if (heatOn) TE[q] += betaTQ * 0.5 * (sy0 + seqN) * dep / rhoCp;
          const s1 = maxPrincipal(sxx, syy, szz, sxy, syz, szx);
          if (s1 > 0) { DAM[q] += (s1 / seqN) * dep / epsF; if (DAM[q] >= 1) pending.push(q, 1); }
        }
        S6[s] = sxx; S6[s + 1] = syy; S6[s + 2] = szz; S6[s + 3] = sxy; S6[s + 4] = syz; S6[s + 5] = szx;
        dIE += V * (sxx * Dxx + syy * Dyy + szz * Dzz + 2 * (sxy * Dxy + syz * Dyz + szx * Dzx)) * dt;
        const vtr = Dxx + Dyy + Dzz, lb = lam * vtr;
        const Sxx = sxx + betaD * (lb + 2 * G * Dxx), Syy = syy + betaD * (lb + 2 * G * Dyy), Szz = szz + betaD * (lb + 2 * G * Dzz);
        const Sxy = sxy + betaD * 2 * G * Dxy, Syz = syz + betaD * 2 * G * Dyz, Szx = szx + betaD * 2 * G * Dzx;
        const o = 12 * q;
        for (let k = 0; k < 4; k++) {
          const gx = GR[o + 3 * k], gy = GR[o + 3 * k + 1], gz = GR[o + 3 * k + 2], n = CN[4 * q + k];
          FX[n] += V * (Sxx * gx + Sxy * gy + Szx * gz);
          FY[n] += V * (Sxy * gx + Syy * gy + Syz * gz);
          FZ[n] += V * (Szx * gx + Syz * gy + Szz * gz);
        }
        if (guard) {
          const Le = altMin(a, b, cc, d, 6 * V);
          if (Le < Ltarget / 7.5) pending.push(q, 2);
          else MF[q] = Le < Ltarget ? Math.min(60, (Ltarget / Le) * (Ltarget / Le)) : 1;
        }
      }
      IE += dIE;
      let dirty = guard;
      if (pending.length) { for (let i = 0; i < pending.length; i += 2) deleteElem(pending[i], pending[i + 1]); pending.length = 0; dirty = true; }
      if (dirty) recomputeMasses();

      // 6. bookkeeping
      accF += tools[0].Fy; accN++;
      for (let k = 0; k <= nk; k++) accK[k] += binK[k];
      if (step % histEvery === 0) {
        FcurM = accF / accN;
        for (let k = 0; k <= nk; k++) accK[k] /= accN;
        Fcur = fullScale(FcurM, accK);
        let KE = 0; for (let n = 0; n < nN; n++) if (nAct[n]) { const dvy = VY[n] - VREF[n]; KE += 0.5 * M[n] * (VX[n] * VX[n] + dvy * dvy + VZ[n] * VZ[n]); }
        hist.s.push(stroke); hist.F.push(Fcur); hist.Fm.push(FcurM); hist.KE.push(KE * 4); hist.IE.push(IE * 4);
        if (Fcur > Fmax) { Fmax = Fcur; sFmax = stroke; peakK.set(accK); }
        accK.fill(0); accF = 0; accN = 0;
      }
      if (nFrames > 0 && stroke >= nextFrame + frameDs) { nextFrame += frameDs; saveFrame(false); }
      if (ndel > 0 && !separated && step - sepChecked >= 30) {
        sepChecked = step;
        for (let k = 0; k < nk; k++) if (sepK[k] < 0 && layerCut(k)) sepK[k] = stroke;
        if (!reach(seedStrip, seedSlug, null)) { separated = true; sepStroke = stroke; stopAt = stroke + 0.04 * t; }
      }
      if (separated && stroke >= stopAt) done = true;
      if (!separated && Fmax > 0 && stroke > 0.25 * t && Fcur < 0.004 * Fmax && hist.F.length > 5) { done = true; separated = true; sepStroke = stroke; warnings.push('Force dropped to ~0 before full separation was detected.'); }
      if (step >= maxSteps || stroke >= Sdesign * 1.15) { done = true; if (!separated) warnings.push('No complete separation within the simulated stroke.'); }
      if (progress && step - lastProg >= 100) { lastProg = step; progress(Math.min(0.99, stroke / (separated ? stopAt : Sdesign * 0.8)), stroke); }
    }
    if (nFrames >= 0) saveFrame(true);

    /* ---------- cut edge along the outline ---------- */
    const mStrip = new Uint8Array(ne), mSlug = new Uint8Array(ne);
    reach(seedStrip, -1, mStrip); reach(seedSlug, -1, mSlug);
    const nStrip = new Uint8Array(nN), nSlug = new Uint8Array(nN);
    for (let q = 0; q < ne; q++) { if (!eAct[q]) continue; for (let k = 0; k < 4; k++) { if (mStrip[q]) nStrip[CN[4 * q + k]] = 1; if (mSlug[q]) nSlug[CN[4 * q + k]] = 1; } }
    // when a thin ligament was left (force-drop stop) both sets overlap: split by the original side of the cut
    for (let n = 0; n < nN; n++) if (nStrip[n] && nSlug[n]) { if (XI0[n] > 0.5 * c) nSlug[n] = 0; else nStrip[n] = 0; }
    // per station: rollover from the top surface at the cut, sheared (burnish) height from the stroke at which the
    // station was cut through (sheared height = penetration until the crack runs through, minus the rollover),
    // fracture = the rest. The burr comes from the edge-rounding model, as in the 2D lab.
    const SDc = { d: 0, nx: 0, nz: 0 };
    const finalS = sepStroke > 0 ? sepStroke : stroke;
    const cutAt = (k) => { const a = k > 0 ? sepK[k - 1] : -1, b = k < nk ? sepK[k] : -1; const v = [a, b].filter(x => x > 0); return v.length ? Math.max(...v) : finalS; };
    function zones(k, mask, flip) {
      const base = nIJ * k, jTop = flip ? 0 : ny;
      let top = Infinity;
      for (let i = 0; i <= nx; i++) {
        const n = base + i + nI * jTop; if (!mask[n]) continue;
        sdRR(X[n], Z[n], O.A, O.B, O.r, SDc);
        const xi = flip ? c - SDc.d : SDc.d;
        if (xi < -0.3 * t || xi > c + 0.6 * t) continue;
        const y = flip ? t - Y[n] : Y[n]; if (y < top) top = y;
      }
      if (!isFinite(top)) return null;
      const rollover = Math.min(0.6 * t, Math.max(0, t - top));
      const burnish = Math.max(0, Math.min(t - rollover, cutAt(k) - rollover));
      return { rollover: rollover / t, burnish: burnish / t, fracture: Math.max(0, 1 - (rollover + burnish) / t), cut: cutAt(k) };
    }
    const edges = ST.map((S, k) => ({ s: S.s, seg: S.seg, u: S.u, hole: separated ? zones(k, nStrip, false) : null, f: peakK[k] / Math.max(1e-9, S.w) }));
    const avgOver = (seg) => {
      const sel = edges.filter(e => e.seg === seg && e.hole); if (!sel.length) return null;
      const o = { rollover: 0, burnish: 0, fracture: 0 }; for (const e of sel) for (const k in o) o[k] += e.hole[k] / sel.length; return o;
    };
    const straight = O.L1p > 0 || O.L3p > 0 ? [avgOver(1), avgOver(3)].filter(Boolean) : [];
    const edgeStraight = straight.length ? straight.reduce((a, b) => ({ rollover: (a.rollover + b.rollover) / 2, burnish: (a.burnish + b.burnish) / 2, fracture: (a.fracture + b.fracture) / 2 })) : null;
    const corner = edges.filter(e => e.seg === 2 && Math.abs(e.u - 0.5) < 0.26 && e.hole);
    const edgeCorner = corner.length ? corner.reduce((a, e) => { for (const k in a) a[k] += e.hole[k] / corner.length; return a; }, { rollover: 0, burnish: 0, fracture: 0 }) : null;
    // force per length at the peak: straight sides and corner
    const fS = edges.filter(e => e.seg !== 2 && e.s > 0), fC = edges.filter(e => e.seg === 2 && Math.abs(e.u - 0.5) < 0.26);
    const mean = (a) => a.length ? a.reduce((s, e) => s + e.f, 0) / a.length : null;

    return {
      mode: '3d', t, c, clr: P.clr, shape: { kind: O.kind, a: O.a, b: O.b, A: O.A, B: O.B, r: O.r, perim: O.perim, area: O.area, full: O.full },
      geo: { Ltr: O.Ltr, zs: O.zs, xe: O.xe, L1: O.L1, L1p: O.L1p, L3: O.L3, L3p: O.L3p, xiA: O.xiA, xi0, xi1, xs, ny, h },
      stations: ST.map(s => ({ seg: s.seg, u: s.u, s: s.s, w: s.w })),
      tools: { punch: { spec: specP, y0: t }, die: { spec: specD }, stripper: { ox: sGap } },
      conn: CN, nN, ne, frames, hist, Fmax, sFmax, separated, sepStroke, crackP, crackD,
      edges, edgeStraight, edgeCorner, fStraight: mean(fS), fCorner: mean(fC),
      Wcut: hist.F.reduce((acc, f, i) => i ? acc + 0.5 * (f + hist.F[i - 1]) * (hist.s[i] - hist.s[i - 1]) : 0, 0),
      mesh: { nx, ny, nk, ne, nN, Lmin: Lmin0 }, sepK: Array.from(sepK),
      numerics: { steps: step, dt, massScale: MS, cpu: (Date.now() - tStart) / 1000, deleted: ndel, distDeleted: ndist, keRatio: hist.IE.length ? Math.max(...hist.KE.slice(Math.floor(hist.KE.length * 0.1)).map((k, i) => k / Math.max(1e-9, hist.IE[i + Math.floor(hist.KE.length * 0.1)]))) : 0, heatOn },
      warnings
    };
  }

  return { run, outline, stations, sdRR, maxPrincipal };
})();

if (typeof self !== 'undefined' && typeof self.postMessage === 'function' && typeof window === 'undefined') {
  const prev2d = self.onmessage;
  self.onmessage = function (ev) {
    const msg = ev.data;
    if (msg.cmd !== 'run3d') { if (prev2d) prev2d(ev); return; }
    try {
      const R = BS3.run(msg.P, (p, s) => self.postMessage({ type: 'progress', id: msg.id, p, s }));
      self.postMessage({ type: 'done', id: msg.id, R });
    } catch (e) {
      self.postMessage({ type: 'error', id: msg.id, message: e.message + '\n' + (e.stack || '') });
    }
  };
}
if (typeof module !== 'undefined') module.exports = BS3;
