/* STEP Graph Parser · https://ajumenon.com/step-graph/
   (c) Aju Sukumaran Menon.
   Reads a STEP (ISO 10303-21) file and builds: the face adjacency graph with convexity,
   the PMI layer (datums, geometric tolerances, dimensions), the B-rep topology graph and
   the raw entity reference graph. Pure JavaScript, no dependencies; runs in a browser,
   a Web Worker or Node. Explained step by step at https://ajumenon.com/step-graph/how-it-works/ */
/* API:
   parseStep(text) -> {schema, entities: Map(id -> {id, parts:[{name,args}], type})}
   buildGraphs(model) -> {faces, links, topo, pmi, raw, summary} */
const StepGraph = (() => {
  function splitStatements(data) {
    const out = []; let start = 0, inStr = false, depth = 0;
    for (let i = 0; i < data.length; i++) {
      const c = data[i];
      if (inStr) { if (c === "'") { if (data[i + 1] === "'") i++; else inStr = false; } continue; }
      if (c === "'") { inStr = true; continue; }
      if (c === '/' && data[i + 1] === '*') { const e = data.indexOf('*/', i + 2); i = e < 0 ? data.length : e + 1; continue; }
      if (c === '(') depth++; else if (c === ')') depth--;
      else if (c === ';' && depth === 0) { out.push(data.slice(start, i)); start = i + 1; }
    }
    return out;
  }
  function parseArgs(s) {
    let i = 0;
    const ws = () => { while (i < s.length && /\s/.test(s[i])) i++; };
    function value() {
      ws(); const c = s[i];
      if (c === '#') { let j = i + 1; while (/[0-9]/.test(s[j])) j++; const r = +s.slice(i + 1, j); i = j; return { r }; }
      if (c === "'") { let j = i + 1, v = ''; for (;;) { if (s[j] === "'") { if (s[j + 1] === "'") { v += "'"; j += 2; continue; } break; } v += s[j++]; if (j >= s.length) break; } i = j + 1; return v; }
      if (c === '$') { i++; return null; }
      if (c === '*') { i++; return '*'; }
      if (c === '.') { const j = s.indexOf('.', i + 1); const e = s.slice(i + 1, j); i = j + 1; return { e }; }
      if (c === '(') { i++; return list(); }
      if (c === '"') { const j = s.indexOf('"', i + 1); const v = s.slice(i + 1, j); i = j + 1; return { b: v }; }
      if (/[A-Za-z_]/.test(c)) { let j = i; while (/[A-Za-z0-9_]/.test(s[j])) j++; const t = s.slice(i, j).toUpperCase(); i = j; ws(); if (s[i] === '(') { i++; return { t, v: list() }; } return { t, v: [] }; }
      let j = i; while (j < s.length && /[0-9eE+\-.]/.test(s[j])) j++; const n = parseFloat(s.slice(i, j)); i = j; return n;
    }
    function list() { const a = []; ws(); if (s[i] === ')') { i++; return a; } for (;;) { a.push(value()); ws(); if (s[i] === ',') { i++; continue; } if (s[i] === ')') { i++; return a; } if (i >= s.length) return a; i++; } }
    return { value, list, get pos() { return i; }, set pos(p) { i = p; } };
  }
  function parseEntity(body) {
    body = body.trim();
    if (body[0] === '(') {
      const p = parseArgs(body); p.pos = 1; const parts = [];
      for (;;) {
        while (p.pos < body.length && /\s/.test(body[p.pos])) p.pos++;
        if (p.pos >= body.length || body[p.pos] === ')') break;
        const v = p.value(); if (v && v.t) parts.push({ name: v.t, args: v.v }); else break;
      }
      return parts;
    }
    const m = /^([A-Za-z0-9_]+)\s*\(/.exec(body); if (!m) return [];
    const p = parseArgs(body); p.pos = m[0].length;
    return [{ name: m[1].toUpperCase(), args: p.list() }];
  }
  function parseStep(text) {
    const t0 = Date.now();
    const schemaM = /FILE_SCHEMA\s*\(\s*\(\s*'([^']*)'/i.exec(text);
    const di = text.search(/\bDATA\s*;/i);
    if (di < 0) throw new Error('No DATA section: this does not look like a STEP Part 21 file.');
    const rest = text.slice(text.indexOf(';', di) + 1);
    const end = rest.search(/\bENDSEC\s*;\s*END-ISO-10303-21/i);
    const data = end >= 0 ? rest.slice(0, end) : rest;
    const entities = new Map();
    for (const st of splitStatements(data)) {
      const m = /^\s*#(\d+)\s*=\s*([\s\S]*)$/.exec(st); if (!m) continue;
      const parts = parseEntity(m[2]); if (!parts.length) continue;
      entities.set(+m[1], { id: +m[1], parts, type: parts.map(p => p.name).join('+') });
    }
    return { schema: schemaM ? schemaM[1].replace(/\s+/g, ' ').trim() : 'unknown', entities, ms: Date.now() - t0 };
  }

  // ---------- helpers ----------
  const has = (e, n) => e && e.parts.some(p => p.name === n);
  const part = (e, n) => e && (e.parts.find(p => p.name === n) || null);
  const A = e => e ? e.parts[0].args : [];
  function refsOf(x, acc = []) { if (Array.isArray(x)) x.forEach(y => refsOf(y, acc)); else if (x && typeof x === 'object') { if ('r' in x) acc.push(x.r); else if (x.v) refsOf(x.v, acc); } return acc; }
  function firstNumber(x) { if (typeof x === 'number') return x; if (Array.isArray(x)) { for (const y of x) { const n = firstNumber(y); if (n !== null) return n; } } else if (x && x.v) return firstNumber(x.v); return null; }
  const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: a => Math.hypot(a[0], a[1], a[2]) };
  V.norm = a => { const l = V.len(a) || 1; return V.mul(a, 1 / l); };
  const r6 = x => Math.round(x * 1e6) / 1e6;

  function buildGraphs(model) {
    const E = model.entities, get = id => E.get(id);
    const point = id => { const e = get(id); return e && has(e, 'CARTESIAN_POINT') ? (A(e)[1] || []).concat([0, 0, 0]).slice(0, 3) : null; };
    const dir = id => { const e = get(id); return e && has(e, 'DIRECTION') ? V.norm((A(e)[1] || []).concat([0, 0, 0]).slice(0, 3)) : null; };
    const axis = id => { const e = get(id); if (!e) return null; const a = A(e); return { loc: point(a[1] && a[1].r), z: (a[2] && dir(a[2].r)) || [0, 0, 1], x: (a[3] && dir(a[3].r)) || null }; };
    const vpoint = id => { const e = get(id); return e && has(e, 'VERTEX_POINT') ? point(A(e)[1].r) : null; };

    // units
    let unit = 'unknown', angleUnit = 'radian';
    const ctxUnits = new Set(); for (const e of E.values()) { const g = part(e, 'GLOBAL_UNIT_ASSIGNED_CONTEXT'); if (g) refsOf(g.args).forEach(r => ctxUnits.add(r)); }
    for (const e of E.values()) {
      if (ctxUnits.size && !ctxUnits.has(e.id)) continue;
      if (has(e, 'LENGTH_UNIT') && unit !== 'unknown') continue;
      if (has(e, 'LENGTH_UNIT')) { const si = part(e, 'SI_UNIT'); const cb = part(e, 'CONVERSION_BASED_UNIT'); if (si) unit = ((si.args[0] && si.args[0].e) ? si.args[0].e.toLowerCase() : '') + (si.args[1] && si.args[1].e ? si.args[1].e.toLowerCase() : 'metre'); else if (cb) unit = String(cb.args[0]).toLowerCase(); }
      if (has(e, 'PLANE_ANGLE_UNIT') && has(e, 'CONVERSION_BASED_UNIT')) angleUnit = 'degree';
    }
    unit = unit.replace('millimetre', 'mm').replace(/^metre$/, 'm');
    const toRad = a => angleUnit === 'degree' ? a * Math.PI / 180 : a;

    // geometry kind of a surface or curve
    const GEO = ['B_SPLINE_SURFACE_WITH_KNOTS', 'RATIONAL_B_SPLINE_SURFACE', 'B_SPLINE_SURFACE', 'B_SPLINE_CURVE_WITH_KNOTS', 'RATIONAL_B_SPLINE_CURVE', 'B_SPLINE_CURVE'];
    function geoKind(e) {
      if (!e) return 'none';
      for (const g of GEO) if (has(e, g)) return g.includes('SURFACE') ? 'B_SPLINE_SURFACE' : 'B_SPLINE_CURVE';
      if (e.parts.length === 1) return e.parts[0].name;
      return e.parts.map(p => p.name).find(n => /_SURFACE$|_CURVE$|^LINE$|^CIRCLE$|^ELLIPSE$/.test(n)) || e.type;
    }
    const SHORT = { PLANE: 'plane', CYLINDRICAL_SURFACE: 'cylinder', CONICAL_SURFACE: 'cone', SPHERICAL_SURFACE: 'sphere', TOROIDAL_SURFACE: 'torus', DEGENERATE_TOROIDAL_SURFACE: 'torus', B_SPLINE_SURFACE: 'b-spline', SURFACE_OF_REVOLUTION: 'revolved', SURFACE_OF_LINEAR_EXTRUSION: 'extruded', OFFSET_SURFACE: 'offset', LINE: 'line', CIRCLE: 'circle', ELLIPSE: 'ellipse', B_SPLINE_CURVE: 'b-spline', SURFACE_CURVE: 'surface curve', SEAM_CURVE: 'seam', INTERSECTION_CURVE: 'intersection', POLYLINE: 'polyline', TRIMMED_CURVE: 'trimmed' };
    const short = k => SHORT[k] || k.toLowerCase();
    function surfInfo(id) {
      const e = get(id), k = geoKind(e), a = A(e), info = { type: short(k), stepType: k };
      if (['PLANE', 'CYLINDRICAL_SURFACE', 'CONICAL_SURFACE', 'SPHERICAL_SURFACE', 'TOROIDAL_SURFACE'].includes(k)) info.ax = axis(a[1] && a[1].r);
      if (k === 'CYLINDRICAL_SURFACE' || k === 'SPHERICAL_SURFACE') info.radius = r6(a[2]);
      if (k === 'CONICAL_SURFACE') { info.radius = r6(a[2]); info.semiAngleDeg = r6(toRad(a[3]) * 180 / Math.PI); }
      if (k === 'TOROIDAL_SURFACE') { info.majorRadius = r6(a[2]); info.minorRadius = r6(a[3]); }
      return info;
    }
    // resolve SURFACE_CURVE / SEAM_CURVE to their 3D curve
    function curveEntity(id) { let e = get(id); for (let k = 0; k < 4 && e && (has(e, 'SURFACE_CURVE') || has(e, 'SEAM_CURVE') || has(e, 'INTERSECTION_CURVE')); k++) e = get(A(e)[1].r); return e; }
    function curveInfo(id) {
      const e = curveEntity(id), k = geoKind(e), a = A(e), info = { type: short(k) };
      if (k === 'CIRCLE') { info.radius = r6(a[2]); info.ax = axis(a[1].r); }
      if (k === 'B_SPLINE_CURVE' && e) { const p = part(e, 'B_SPLINE_CURVE') || e.parts[0]; const lst = p.args.find(x => Array.isArray(x) && x.length > 1 && x.every(y => y && y.r)); if (lst) info.cps = lst.map(y => point(y.r)).filter(Boolean); }
      return info;
    }

    // ---------- topology ----------
    const bodies = [], faceOrder = [], faceBody = new Map();
    const SOLIDS = ['MANIFOLD_SOLID_BREP', 'BREP_WITH_VOIDS', 'SHELL_BASED_SURFACE_MODEL', 'FACETED_BREP'];
    for (const e of E.values()) if (SOLIDS.some(s => has(e, s))) bodies.push(e.id);
    function shellFaces(sid) { const s = get(sid); return s && (has(s, 'CLOSED_SHELL') || has(s, 'OPEN_SHELL') || has(s, 'ORIENTED_CLOSED_SHELL')) ? refsOf(A(s)[1]) : []; }
    bodies.forEach((bid, bi) => {
      const b = get(bid), refs = refsOf(A(b).slice(1));
      for (const sid of refs) for (const f of shellFaces(sid)) if (!faceBody.has(f)) { faceBody.set(f, bi); faceOrder.push(f); }
    });
    for (const e of E.values()) if ((has(e, 'ADVANCED_FACE') || has(e, 'FACE_SURFACE')) && !faceBody.has(e.id)) { faceBody.set(e.id, -1); faceOrder.push(e.id); }

    const faces = [], faceIdx = new Map(), edgeUse = new Map(), topoNodes = [], topoLinks = [];
    const topoSeen = new Set(); const tnode = (id, kind, extra = {}) => { if (!topoSeen.has(id)) { topoSeen.add(id); topoNodes.push({ id: '#' + id, kind, ...extra }); } };
    bodies.forEach((bid, bi) => { tnode(bid, 'body', { step: get(bid).type, body: bi }); for (const sid of refsOf(A(get(bid)).slice(1))) { if (get(sid)) { tnode(sid, 'shell', { step: get(sid).type }); topoLinks.push({ source: '#' + bid, target: '#' + sid }); for (const f of shellFaces(sid)) topoLinks.push({ source: '#' + sid, target: '#' + f }); } } });

    faceOrder.forEach((fid, i) => {
      const f = get(fid), a = A(f), label = 'F' + (i + 1);
      const s = surfInfo(a[2] && a[2].r), sameSense = !(a[3] && a[3].e === 'F');
      const node = { id: label, step: fid, body: faceBody.get(fid), surface: s.type, stepSurface: s.stepType, sameSense, loops: 0, innerLoops: 0, edges: 0, seams: 0 };
      for (const k of ['radius', 'semiAngleDeg', 'majorRadius', 'minorRadius']) if (s[k] !== undefined) node[k] = s[k];
      const pts = [];
      tnode(fid, 'face', { face: label, surface: s.type });
      for (const b of refsOf(a[1])) {
        const be = get(b); if (!be) continue; const ba = A(be);
        const bOrient = !(ba[2] && ba[2].e === 'F'); node.loops++; if (has(be, 'FACE_BOUND') && !has(be, 'FACE_OUTER_BOUND')) node.innerLoops++;
        const loop = get(ba[1] && ba[1].r); if (!loop) continue;
        tnode(loop.id, 'loop'); topoLinks.push({ source: '#' + fid, target: '#' + loop.id, outer: has(be, 'FACE_OUTER_BOUND') });
        if (!has(loop, 'EDGE_LOOP')) continue;
        for (const oe of refsOf(A(loop)[1])) {
          const o = get(oe); if (!o) continue; const oa = A(o);
          const ec = oa[3] && oa[3].r, oOrient = !(oa[4] && oa[4].e === 'F');
          node.edges++;
          const eca = A(get(ec)); if (eca.length) { const p1 = vpoint(eca[1] && eca[1].r), p2 = vpoint(eca[2] && eca[2].r); if (p1) pts.push(p1); if (p2) pts.push(p2); }
          if (!edgeUse.has(ec)) edgeUse.set(ec, []);
          edgeUse.get(ec).push({ face: label, fid, sense: (oOrient ? 1 : -1) * (bOrient ? 1 : -1) });
          tnode(ec, 'edge'); topoLinks.push({ source: '#' + loop.id, target: '#' + ec });
        }
      }
      if (node.loops) node.innerLoops = Math.max(node.innerLoops, 0);
      if (pts.length) { const c = pts.reduce((s, p) => V.add(s, p), [0, 0, 0]); node.centroid = V.mul(c, 1 / pts.length).map(r6); }
      node._s = s; faces.push(node); faceIdx.set(label, node);
    });
    // vertices in topology
    for (const ec of edgeUse.keys()) { const a = A(get(ec)); for (const k of [1, 2]) { const v = a[k] && a[k].r; if (v && get(v)) { tnode(v, 'vertex', { xyz: vpoint(v) }); topoLinks.push({ source: '#' + ec, target: '#' + v }); } } }

    // ---------- geometry at an edge: point, tangent, outward normals ----------
    function edgeGeom(ec) {
      const a = A(get(ec)); const p1 = vpoint(a[1] && a[1].r), p2 = vpoint(a[2] && a[2].r), same = !(a[4] && a[4].e === 'F');
      const ci = curveInfo(a[3] && a[3].r); let P = null, T = null, length = null;
      if (ci.type === 'line' && p1 && p2) { P = V.mul(V.add(p1, p2), .5); T = V.norm(V.sub(p2, p1)); length = V.len(V.sub(p2, p1)); }
      else if (ci.type === 'circle' && p1 && p2 && ci.ax && ci.ax.loc) {
        const C = ci.ax.loc, z = ci.ax.z, x = ci.ax.x || V.norm(V.cross(z, Math.abs(z[0]) < .9 ? [1, 0, 0] : [0, 1, 0])), y = V.cross(z, x);
        const ang = p => { const d = V.sub(p, C); return Math.atan2(V.dot(d, y), V.dot(d, x)); };
        let a1 = ang(p1), a2 = ang(p2); let sweep;
        if (V.len(V.sub(p1, p2)) < 1e-9) sweep = 2 * Math.PI; else { sweep = same ? a2 - a1 : a1 - a2; while (sweep <= 0) sweep += 2 * Math.PI; }
        const am = same ? a1 + sweep / 2 : a1 - sweep / 2;
        const rad = V.add(V.mul(x, Math.cos(am)), V.mul(y, Math.sin(am)));
        P = V.add(C, V.mul(rad, ci.radius)); T = V.mul(V.cross(z, rad), same ? 1 : -1); length = ci.radius * sweep;
      } else if (ci.cps && ci.cps.length > 1) {
        const c = ci.cps; if (same) { P = c[0]; T = V.norm(V.sub(c[1], c[0])); } else { P = c[c.length - 1]; T = V.norm(V.sub(c[c.length - 2], c[c.length - 1])); }
      } else if (p1 && p2) { P = p1; T = V.len(V.sub(p2, p1)) > 1e-12 ? V.norm(V.sub(p2, p1)) : null; }
      return { P, T, length, curve: ci.type, radius: ci.radius };
    }
    function normalAt(face, P) {
      const s = face._s, ax = s.ax; if (!ax || !ax.loc || !P) return null;
      const sg = face.sameSense ? 1 : -1, z = ax.z, d = V.sub(P, ax.loc), radial = V.norm(V.sub(d, V.mul(z, V.dot(d, z))));
      let n = null;
      if (s.type === 'plane') n = z;
      else if (s.type === 'cylinder') n = radial;
      else if (s.type === 'sphere') n = V.norm(d);
      else if (s.type === 'cone') { const t = Math.tan(face.semiAngleDeg * Math.PI / 180), sgn = (face.radius + V.dot(d, z) * t) < 0 ? -1 : 1; n = V.norm(V.sub(radial, V.mul(z, sgn * t))); }
      else if (s.type === 'torus') {
        const R = face.majorRadius, r = face.minorRadius, Q1 = V.add(ax.loc, V.mul(radial, R)), Q2 = V.sub(ax.loc, V.mul(radial, R));
        const e1 = Math.abs(V.len(V.sub(P, Q1)) - r), e2 = Math.abs(V.len(V.sub(P, Q2)) - r);
        n = e2 < e1 - 1e-9 ? V.norm(V.sub(Q2, P)) : V.norm(V.sub(P, Q1));
      }
      return n ? V.mul(n, sg) : null;
    }

    // ---------- face adjacency links ----------
    const linkMap = new Map();
    for (const [ec, uses] of edgeUse) {
      if (uses.length === 2 && uses[0].fid === uses[1].fid) { faceIdx.get(uses[0].face).seams++; continue; }
      const g = edgeGeom(ec);
      for (let i = 0; i < uses.length; i++) for (let j = i + 1; j < uses.length; j++) {
        const u = uses[i], w = uses[j]; if (u.fid === w.fid) continue;
        const [s, t] = u.face < w.face ? [u, w] : [w, u];
        const key = s.face + '|' + t.face;
        let conv = 'unknown', dihedral = null;
        const n1 = normalAt(faceIdx.get(u.face), g.P), n2 = normalAt(faceIdx.get(w.face), g.P);
        if (n1 && n2 && g.T) {
          const c = Math.max(-1, Math.min(1, V.dot(n1, n2))), between = Math.acos(c) * 180 / Math.PI;
          if (between < 3) { conv = 'smooth'; dihedral = 180; }
          else { const sgn = V.dot(V.cross(n1, n2), V.mul(g.T, u.sense)); conv = sgn > 0 ? 'convex' : 'concave'; dihedral = r6(conv === 'convex' ? 180 - between : 180 + between); }
        }
        if (!linkMap.has(key)) linkMap.set(key, { source: s.face, target: t.face, rel: 'adjacent', sharedEdges: 0, length: 0, curves: [], convexity: conv, dihedralDeg: dihedral, stepEdges: [] });
        const L = linkMap.get(key); L.sharedEdges++; L.stepEdges.push(ec); if (g.length !== null && L.length !== null) L.length = r6(L.length + g.length); else L.length = null; if (!L.curves.includes(g.curve)) L.curves.push(g.curve);
        if (L.convexity !== conv) L.convexity = L.convexity === 'unknown' ? conv : (conv === 'unknown' ? L.convexity : 'mixed');
      }
    }
    const links = [...linkMap.values()];
    for (const f of faces) { f.degree = 0; delete f._s; }
    for (const l of links) { faceIdx.get(l.source).degree++; faceIdx.get(l.target).degree++; }

    // ---------- PMI ----------
    const stepToFace = new Map(faces.map(f => [f.step, f.id]));
    const aspectFaces = new Map();
    for (const e of E.values()) if (has(e, 'GEOMETRIC_ITEM_SPECIFIC_USAGE')) {
      const a = part(e, 'GEOMETRIC_ITEM_SPECIFIC_USAGE').args; const sa = a[2] && a[2].r;
      for (const it of refsOf(a[4])) { const fl = stepToFace.get(it); if (fl) { if (!aspectFaces.has(sa)) aspectFaces.set(sa, new Set()); aspectFaces.get(sa).add(fl); } }
    }
    // composite aspects: pull member faces through SHAPE_ASPECT_RELATIONSHIP
    const sars = [...E.values()].filter(e => has(e, 'SHAPE_ASPECT_RELATIONSHIP') || has(e, 'DIMENSIONAL_LOCATION') || has(e, 'DIMENSIONAL_LOCATION_WITH_PATH'));
    for (const e of sars) { const a = A(e), rel = a[2] && a[2].r, red = a[3] && a[3].r; const re = get(rel); if (re && (has(re, 'COMPOSITE_SHAPE_ASPECT') || has(re, 'COMPOSITE_GROUP_SHAPE_ASPECT') || has(re, 'CENTRE_OF_SYMMETRY')) && aspectFaces.has(red)) { if (!aspectFaces.has(rel)) aspectFaces.set(rel, new Set()); aspectFaces.get(rel).forEach || 0; aspectFaces.get(red).forEach(f => aspectFaces.get(rel).add(f)); } }
    const facesOf = sa => [...(aspectFaces.get(sa) || [])];

    const pmiNodes = [], pmiLinks = [], datumByStep = new Map();
    for (const e of E.values()) if (has(e, 'DATUM') && !has(e, 'DATUM_FEATURE')) {
      const a = part(e, 'DATUM').args, letter = (a[4] || a[0] || '').toString() || ('#' + e.id);
      const id = 'Datum ' + letter; datumByStep.set(e.id, id);
      if (!pmiNodes.find(n => n.id === id)) pmiNodes.push({ id, kind: 'datum', label: letter, step: e.id });
    }
    for (const e of sars) { const a = A(e), x = get(a[2] && a[2].r), y = get(a[3] && a[3].r); if (!x || !y) continue;
      const [df, d] = has(x, 'DATUM_FEATURE') && has(y, 'DATUM') ? [x, y] : has(y, 'DATUM_FEATURE') && has(x, 'DATUM') ? [y, x] : [null, null];
      if (df && datumByStep.has(d.id)) for (const f of facesOf(df.id)) pmiLinks.push({ source: datumByStep.get(d.id), target: f, rel: 'defined_on' }); }
    // datum features with no DATUM entity
    for (const e of E.values()) if (has(e, 'DATUM_FEATURE') && ![...pmiLinks].some(l => l.rel === 'defined_on' && facesOf(e.id).includes(l.target))) {
      const fl = facesOf(e.id); if (!fl.length) continue; const id = 'Datum feature #' + e.id;
      pmiNodes.push({ id, kind: 'datum', label: 'DF', step: e.id }); fl.forEach(f => pmiLinks.push({ source: id, target: f, rel: 'defined_on' }));
    }
    const DATUM_WALK = ['DATUM_SYSTEM', 'DATUM_REFERENCE_COMPARTMENT', 'DATUM_REFERENCE_ELEMENT', 'DATUM_REFERENCE', 'COMMON_DATUM', 'DATUM'];
    function datumsFrom(x) { const found = new Set(), stack = refsOf(x); let guard = 0;
      while (stack.length && guard++ < 500) { const id = stack.pop(), e = get(id); if (!e || !DATUM_WALK.some(n => has(e, n))) continue; if (has(e, 'DATUM') && datumByStep.has(id)) { found.add(datumByStep.get(id)); continue; } for (const p of e.parts) stack.push(...refsOf(p.args.slice(p.name === 'DATUM_REFERENCE_COMPARTMENT' || p.name === 'DATUM_SYSTEM' ? 2 : 0))); }
      return [...found]; }
    const GT_MOD = /^GEOMETRIC_TOLERANCE(_WITH_.*)?$|^UNEQUALLY_DISPOSED_GEOMETRIC_TOLERANCE$|^MODIFIED_GEOMETRIC_TOLERANCE$/;
    for (const e of E.values()) {
      const tp = e.parts.find(p => /_TOLERANCE$/.test(p.name) && p.name !== 'PLUS_MINUS_TOLERANCE');
      if (!tp) continue;
      const gt = part(e, 'GEOMETRIC_TOLERANCE') || tp; const a = gt.args;
      const kind = (e.parts.map(p => p.name).find(n => /_TOLERANCE$/.test(n) && !GT_MOD.test(n)) || 'GEOMETRIC_TOLERANCE').replace(/_TOLERANCE$/, '').toLowerCase().replace(/_/g, ' ');
      let mag = a[2]; if (mag && mag.r) mag = firstNumber(A(get(mag.r))); else mag = firstNumber(mag);
      const wdr = part(e, 'GEOMETRIC_TOLERANCE_WITH_DATUM_REFERENCE');
      const datums = datumsFrom(wdr ? wdr.args : (has(e, 'GEOMETRIC_TOLERANCE') ? [] : a.slice(4)));
      const fl = facesOf(a[3] && a[3].r);
      const id = 'T#' + e.id;
      pmiNodes.push({ id, kind: 'tolerance', tolType: kind, value: mag, datums, label: kind + (mag !== null ? ' ' + mag : '') + (datums.length ? ' | ' + datums.map(d => d.replace('Datum ', '')).join(' ') : ''), step: e.id });
      fl.forEach(f => pmiLinks.push({ source: id, target: f, rel: 'applies_to' }));
      datums.forEach(d => pmiLinks.push({ source: id, target: d, rel: 'references' }));
    }
    // dimensions with plus-minus tolerances
    const pm = new Map(); for (const e of E.values()) if (has(e, 'PLUS_MINUS_TOLERANCE')) { const a = A(e); const tv = get(a[0] && a[0].r); let lo = null, hi = null; if (tv && has(tv, 'TOLERANCE_VALUE')) { const ta = A(tv); lo = firstNumber(ta[0] && ta[0].r ? A(get(ta[0].r)) : ta[0]); hi = firstNumber(ta[1] && ta[1].r ? A(get(ta[1].r)) : ta[1]); } pm.set(a[1] && a[1].r, { lo, hi }); }
    const dimVal = new Map(); for (const e of E.values()) if (has(e, 'DIMENSIONAL_CHARACTERISTIC_REPRESENTATION')) { const a = A(e); const rep = get(a[1] && a[1].r); if (rep) { const items = refsOf(A(rep)[1]); const v = items.map(i => firstNumber(A(get(i)))).find(x => x !== null); if (v !== undefined) dimVal.set(a[0] && a[0].r, v); } }
    for (const e of E.values()) {
      const size = has(e, 'DIMENSIONAL_SIZE') || has(e, 'ANGULAR_SIZE') || has(e, 'DIMENSIONAL_SIZE_WITH_PATH'), loc = has(e, 'DIMENSIONAL_LOCATION') || has(e, 'ANGULAR_LOCATION') || has(e, 'DIMENSIONAL_LOCATION_WITH_PATH');
      if (!size && !loc) continue; const a = A(e); const id = 'Dim#' + e.id; const t = pm.get(e.id); const v = dimVal.get(e.id);
      const name = size ? String(a[1] || 'size') : String(a[0] || 'location');
      pmiNodes.push({ id, kind: 'dimension', dimType: size ? 'size' : 'location', name, value: v ?? null, plus: t ? t.hi : null, minus: t ? t.lo : null, label: (size ? 'size ' : 'location ') + (v ?? '') + (t ? ` (${t.lo}/${t.hi})` : ''), step: e.id });
      const targets = size ? facesOf(a[0] && a[0].r) : [...facesOf(a[2] && a[2].r), ...facesOf(a[3] && a[3].r)];
      targets.forEach(f => pmiLinks.push({ source: id, target: f, rel: 'applies_to' }));
    }
    const graphical = [...E.values()].filter(e => e.parts.some(p => /^(DRAUGHTING_CALLOUT|ANNOTATION_.*OCCURRENCE|TESSELLATED_ANNOTATION_OCCURRENCE)$/.test(p.name))).length;
    // dedupe pmi links
    const seenL = new Set(); const pmiL = pmiLinks.filter(l => { const k = l.source + '>' + l.target + '>' + l.rel; if (seenL.has(k)) return false; seenL.add(k); return true; });

    // ---------- raw entity graph ----------
    const typeCounts = {}; const rawLinks = [];
    for (const e of E.values()) { typeCounts[e.type] = (typeCounts[e.type] || 0) + 1; }
    function rawGraph() { const nodes = [], ls = []; for (const e of E.values()) { nodes.push({ id: '#' + e.id, type: e.type }); e.parts.forEach(p => p.args.forEach((arg, i) => refsOf(arg).forEach(r => { if (E.has(r)) ls.push({ source: '#' + e.id, target: '#' + r, attribute: p.name + '[' + i + ']' }); }))); } return { directed: true, multigraph: true, graph: { kind: 'STEP entity reference graph', schema: model.schema }, nodes, links: ls }; }

    const counts = { plane: 0 }; faces.forEach(f => counts[f.surface] = (counts[f.surface] || 0) + 1);
    const conv = {}; links.forEach(l => conv[l.convexity] = (conv[l.convexity] || 0) + 1);
    return {
      faces, links, pmiNodes, pmiLinks: pmiL, rawGraph,
      topo: { directed: true, multigraph: false, graph: { kind: 'B-rep topology: body > shell > face > loop > edge > vertex' }, nodes: topoNodes, links: topoLinks },
      summary: { schema: model.schema, entities: E.size, parseMs: model.ms, unit, bodies: bodies.length, faces: faces.length, adjacencies: links.length, edgeCurves: edgeUse.size, surfaceCounts: counts, convexity: conv, seams: faces.reduce((s, f) => s + f.seams, 0), tolerances: pmiNodes.filter(n => n.kind === 'tolerance').length, datums: pmiNodes.filter(n => n.kind === 'datum').length, dimensions: pmiNodes.filter(n => n.kind === 'dimension').length, graphicalPmi: graphical, typeCounts }
    };
  }

  function faceGraphJSON(G, withPmi) {
    const nodes = G.faces.map(f => ({ kind: 'face', ...f }));
    const links = G.links.map(l => ({ ...l }));
    if (withPmi) { G.pmiNodes.forEach(n => nodes.push({ ...n })); G.pmiLinks.forEach(l => links.push({ ...l })); }
    return { directed: false, multigraph: false, graph: { kind: 'Face adjacency graph' + (withPmi ? ' with PMI layer' : ''), schema: G.summary.schema, unit: G.summary.unit }, nodes, links };
  }
  function toGraphML(gj) {
    const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
    const nk = new Set(), ek = new Set(); gj.nodes.forEach(n => Object.keys(n).forEach(k => k !== 'id' && nk.add(k))); gj.links.forEach(l => Object.keys(l).forEach(k => !['source', 'target'].includes(k) && ek.add(k)));
    const val = v => Array.isArray(v) ? v.join(' ') : (v && typeof v === 'object' ? JSON.stringify(v) : v);
    let s = '<?xml version="1.0" encoding="UTF-8"?>\n<graphml xmlns="http://graphml.graphdrawing.org/xmlns">\n';
    [...nk].forEach(k => s += `<key id="n_${esc(k)}" for="node" attr.name="${esc(k)}" attr.type="string"/>\n`);
    [...ek].forEach(k => s += `<key id="e_${esc(k)}" for="edge" attr.name="${esc(k)}" attr.type="string"/>\n`);
    s += `<graph id="G" edgedefault="${gj.directed ? 'directed' : 'undirected'}">\n`;
    gj.nodes.forEach(n => { s += `<node id="${esc(n.id)}">`; Object.entries(n).forEach(([k, v]) => { if (k !== 'id' && v !== undefined && v !== null) s += `<data key="n_${esc(k)}">${esc(val(v))}</data>`; }); s += '</node>\n'; });
    gj.links.forEach((l, i) => { s += `<edge id="e${i}" source="${esc(l.source)}" target="${esc(l.target)}">`; Object.entries(l).forEach(([k, v]) => { if (!['source', 'target'].includes(k) && v !== undefined && v !== null) s += `<data key="e_${esc(k)}">${esc(val(v))}</data>`; }); s += '</edge>\n'; });
    return s + '</graph>\n</graphml>\n';
  }
  function facesCSV(G) {
    const cols = ['id', 'step', 'body', 'surface', 'radius', 'semiAngleDeg', 'majorRadius', 'minorRadius', 'loops', 'innerLoops', 'edges', 'seams', 'degree', 'sameSense', 'centroid'];
    const q = v => v === undefined || v === null ? '' : Array.isArray(v) ? '"' + v.join(' ') + '"' : String(v);
    return cols.join(',') + '\n' + G.faces.map(f => cols.map(c => q(f[c])).join(',')).join('\n') + '\n';
  }
  function linksCSV(G) {
    const cols = ['source', 'target', 'convexity', 'dihedralDeg', 'sharedEdges', 'length', 'curves'];
    return cols.join(',') + '\n' + G.links.map(l => cols.map(c => Array.isArray(l[c]) ? '"' + l[c].join(' ') + '"' : (l[c] ?? '')).join(',')).join('\n') + '\n';
  }
  return { parseStep, buildGraphs, faceGraphJSON, toGraphML, facesCSV, linksCSV };
})();
if (typeof module !== 'undefined') module.exports = StepGraph;
