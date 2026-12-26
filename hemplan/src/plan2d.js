// 2D plan editor on a canvas: draw and edit walls, openings, rooms, balconies and furniture.
import { dist, distToSeg, projT, wallDir, wallLen, itemCorners, pointInPoly, openEdges, uid } from './geom.js';
import { mkWall, OPENING_DEFAULTS, baseOf, loftsOf, belowOf, isRaised, raisedOf, layersOf, findItem, stairLoft } from './model.js';
import { itemSpec, lampOutput } from './lighting.js';

const ROOM_FILL = { living: '#efe6d6', bedroom: '#e3e9ef', kitchen: '#e9efe3', bath: '#dfecef', hall: '#f1ece4', closet: '#ece8f0', loft: '#efe3d2', storage: '#eeeeea', other: '#f3f1ec', shaft: '#d9d9d6' };
const deg = Math.PI / 180;
const OPEN_TOOLS = { tDoor: 'door', tWindow: 'window', tPassage: 'passage', tBalconyDoor: 'balconyDoor' };

export function createPlan(canvas, app) {
  const ctx = canvas.getContext('2d');
  const view = { cx: 4, cy: 3, z: 60 };
  const st = { tool: 'select', sel: null, draft: [], measure: [], hover: null, drag: null, pinch: null };
  let W = 1, H = 1, dpr = 1, fitLater = false;
  const ptrs = new Map();

  const floor = () => app.project().floors[app.floorIdx()];
  const an = () => app.analysis(app.floorIdx());
  const base = () => app.project().floors[baseOf(app.project(), app.floorIdx())];
  // a loft borrows the walls of the room it hangs in
  const allWalls = () => { const f = floor(); return f.loft ? base().walls.concat(f.walls) : f.walls; };
  // raised floors are edited together with the room: every item in view, and the loft that is selected
  const itemsHere = () => layersOf(app.project(), app.floorIdx()).flatMap((i) => app.project().floors[i].items);
  const itemById = (id) => findItem(app.project(), app.floorIdx(), id)?.it;
  const loftById = (id) => app.project().floors.find((f) => f.id === id && f.loft);
  const edgesOf = (li) => { const p = app.project(), b = baseOf(p, li), B = p.floors[b]; return openEdges(p.floors[li].loft.pts, B.walls, B.items.filter((it) => itemSpec(it, p.custom).model === 'loftStair' && stairLoft(p, b, it, itemSpec(it, p.custom).d) === li).map((it) => { const sp = itemSpec(it, p.custom); return itemCorners(it.x, it.y, sp.w, sp.d, it.rot); })); };
  const toPlan = (sx, sy) => [(sx - W / 2) / view.z + view.cx, (sy - H / 2) / view.z + view.cy];
  const toScr = (x, y) => [(x - view.cx) * view.z + W / 2, (y - view.cy) * view.z + H / 2];
  const tol = () => 12 / view.z;

  function resize() {
    const r = canvas.getBoundingClientRect(); dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.max(1, r.width); H = Math.max(1, r.height);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    if (fitLater && W > 40) { fitLater = false; fit(); } else draw();
  }
  new ResizeObserver(resize).observe(canvas);

  // ------------------------------------------------------------------ drawing
  const planT = () => ctx.setTransform(view.z * dpr, 0, 0, view.z * dpr, (W / 2 - view.cx * view.z) * dpr, (H / 2 - view.cy * view.z) * dpr);
  const scrT = () => ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  function label(text, x, y, opts = {}) {
    const [sx, sy] = toScr(x, y);
    ctx.font = `${opts.weight || 500} ${opts.size || 12}px system-ui, -apple-system, Segoe UI, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (opts.bg) { const w = ctx.measureText(text).width + 10, h = (opts.size || 12) + 8; ctx.fillStyle = opts.bg; ctx.beginPath(); ctx.roundRect(sx - w / 2, sy - h / 2 + (opts.dy || 0), w, h, h / 2); ctx.fill(); }
    if (opts.halo) { ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.strokeText(text, sx, sy + (opts.dy || 0)); }
    ctx.fillStyle = opts.color || '#1f2a2c'; ctx.fillText(text, sx, sy + (opts.dy || 0));
  }
  function wallPieces(w) {
    const L = wallLen(w), ext = w.t / 2, ops = [...(w.openings || [])].sort((a, b) => a.pos - b.pos), out = [];
    let u = -ext;
    for (const o of ops) { const o0 = Math.max(u, o.pos - o.w / 2), o1 = Math.min(L + ext, o.pos + o.w / 2); if (o1 <= o0) continue; out.push([u, o0]); u = o1; }
    out.push([u, L + ext]);
    return out;
  }
  function quad(w, u0, u1, off0, off1) {
    const [dx, dy] = wallDir(w), nx = -dy, ny = dx;
    const P = (u, o) => [w.a[0] + dx * u + nx * o, w.a[1] + dy * u + ny * o];
    return [P(u0, off0), P(u1, off0), P(u1, off1), P(u0, off1)];
  }
  function poly(pts) { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.closePath(); }
  function drawOpening(w, o, selected) {
    const [dx, dy] = wallDir(w), nx = -dy, ny = dx, t = w.t, px = 1 / view.z;
    const u0 = o.pos - o.w / 2, u1 = o.pos + o.w / 2;
    ctx.lineWidth = px * (selected ? 2.5 : 1.2); ctx.strokeStyle = selected ? '#e0703c' : '#2b2e31';
    if (o.type === 'window') {
      ctx.fillStyle = '#ffffff'; poly(quad(w, u0, u1, -t / 2, t / 2)); ctx.fill(); ctx.stroke();
      const q = quad(w, u0, u1, -t * 0.12, t * 0.12); ctx.beginPath(); ctx.moveTo(...q[0]); ctx.lineTo(...q[1]); ctx.moveTo(...q[3]); ctx.lineTo(...q[2]); ctx.stroke();
      return;
    }
    if (o.type === 'passage') { ctx.setLineDash([4 * px, 3 * px]); const q = quad(w, u0, u1, -t / 2, t / 2); ctx.beginPath(); ctx.moveTo(...q[0]); ctx.lineTo(...q[1]); ctx.moveTo(...q[3]); ctx.lineTo(...q[2]); ctx.stroke(); ctx.setLineDash([]); return; }
    if (o.type === 'sliding') {
      const s = o.side || 1, q = quad(w, u0 - o.w * 0.7, u1 - o.w * 0.7, s * (t / 2 + 0.02), s * (t / 2 + 0.05));
      ctx.fillStyle = '#fff'; poly(q); ctx.fill(); ctx.stroke(); return;
    }
    // swing door
    const s = o.side || 1, hu = o.hinge ? u1 : u0, ou = o.hinge ? u0 : u1;
    const hx = w.a[0] + dx * hu + nx * s * (t / 2), hy = w.a[1] + dy * hu + ny * s * (t / 2);
    const len = o.w;
    ctx.beginPath(); ctx.moveTo(hx, hy); ctx.lineTo(hx + nx * s * len, hy + ny * s * len);
    ctx.lineWidth = px * (selected ? 3 : 2); ctx.stroke();
    const a0 = Math.atan2(ny * s, nx * s), a1 = Math.atan2(dy * Math.sign(ou - hu), dx * Math.sign(ou - hu));
    let dlt = a1 - a0; while (dlt > Math.PI) dlt -= 2 * Math.PI; while (dlt < -Math.PI) dlt += 2 * Math.PI;
    ctx.beginPath(); ctx.arc(hx, hy, len, a0, a1, dlt < 0); ctx.lineWidth = px; ctx.setLineDash([3 * px, 3 * px]); ctx.stroke(); ctx.setLineDash([]);
    if (o.type === 'balconyDoor') { ctx.beginPath(); ctx.moveTo(hx + nx * s * len * 0.2, hy + ny * s * len * 0.2); ctx.lineTo(hx + nx * s * len * 0.9, hy + ny * s * len * 0.9); ctx.strokeStyle = '#5aa0c8'; ctx.lineWidth = px * 3; ctx.stroke(); }
  }
  function drawItem(it, sel) {
    const spec = itemSpec(it, app.project().custom);
    if (spec.listOnly) return;
    const pts = itemCorners(it.x, it.y, spec.w, spec.d, it.rot), px = 1 / view.z;
    const lamp = lampOutput(it, app.project().custom);
    const up = spec.mount === 'ceiling' || spec.mount === 'wall';
    if (lamp) {
      const r = Math.max(0.09, Math.min(spec.w, spec.d) / 2);
      if (lamp.lumen > 0) { const g = ctx.createRadialGradient(it.x, it.y, 0, it.x, it.y, 1.2); g.addColorStop(0, 'rgba(255,200,90,0.35)'); g.addColorStop(1, 'rgba(255,200,90,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(it.x, it.y, 1.2, 0, 7); ctx.fill(); }
      if (spec.model === 'spotBar') { poly(pts); ctx.fillStyle = '#fff'; ctx.fill(); }
      ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 7); ctx.fillStyle = lamp.lumen > 0 ? '#ffd36b' : '#ffffff'; ctx.fill();
      ctx.lineWidth = px * (sel ? 2.5 : 1.2); ctx.strokeStyle = sel ? '#e0703c' : '#6b6b6b'; ctx.stroke();
      ctx.beginPath(); ctx.moveTo(it.x - r * 0.7, it.y - r * 0.7); ctx.lineTo(it.x + r * 0.7, it.y + r * 0.7); ctx.moveTo(it.x + r * 0.7, it.y - r * 0.7); ctx.lineTo(it.x - r * 0.7, it.y + r * 0.7); ctx.stroke();
      return;
    }
    if (spec.model === 'smokeAlarm') { for (const [r, f] of [[0.09, '#ffffff'], [0.025, '#59605f']]) { ctx.beginPath(); ctx.arc(it.x, it.y, r, 0, 7); ctx.fillStyle = f; ctx.fill(); if (r > 0.05) { ctx.lineWidth = px * (sel ? 2.5 : 1.1); ctx.strokeStyle = sel ? '#e0703c' : '#59605f'; ctx.stroke(); } } return; }
    if (spec.model === 'rug') { poly(pts); ctx.fillStyle = hex(spec.color, 0.45); ctx.fill(); if (sel) { ctx.lineWidth = 2.5 * px; ctx.strokeStyle = '#e0703c'; ctx.stroke(); } return; }
    if (spec.model === 'diningSet') {
      const c = Math.cos(it.rot * deg), s = Math.sin(it.rot * deg), q = (u0, v0, u1, v1) => poly([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => [it.x + u * c - v * s, it.y + u * s + v * c]));
      const tw = spec.w - 0.04, td = Math.max(0.6, spec.d - 0.9), n = Math.max(1, Math.round(tw / 0.65)); ctx.lineWidth = px * 1.1; ctx.strokeStyle = '#59605f'; ctx.fillStyle = '#fff';
      for (let i = 0; i < n; i++) for (const sg of [-1, 1]) { const u = -tw / 2 + (tw * (i + 0.5)) / n, v = sg * (td / 2 + 0.18); q(u - 0.22, v - 0.22, u + 0.22, v + 0.22); ctx.fill(); ctx.stroke(); }
      q(-tw / 2, -td / 2, tw / 2, td / 2); ctx.fill(); ctx.stroke();
      if (sel) { poly(pts); ctx.lineWidth = 2.5 * px; ctx.strokeStyle = '#e0703c'; ctx.stroke(); }
      nameTag(it, spec); return;
    }
    if (spec.model === 'ovalTable') {
      const a = it.rot * deg, c = Math.cos(a), s = Math.sin(a), long = spec.w >= spec.d, r = Math.min(spec.w, spec.d) / 2, l = Math.abs(spec.w - spec.d) / 2, b = a + (long ? 0 : Math.PI / 2), at = (k) => [it.x + (long ? k * c : -k * s), it.y + (long ? k * s : k * c)];
      ctx.beginPath(); ctx.arc(...at(l), r, b - Math.PI / 2, b + Math.PI / 2); ctx.arc(...at(-l), r, b + Math.PI / 2, b + 1.5 * Math.PI); ctx.closePath();
      ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = px * (sel ? 2.5 : 1.1); ctx.strokeStyle = sel ? '#e0703c' : '#59605f'; ctx.stroke();
      nameTag(it, spec); return;
    }
    if (spec.model === 'curtain') {
      const c = Math.cos(it.rot * deg), s = Math.sin(it.rot * deg), n = Math.max(4, Math.round(spec.w / 0.1));
      ctx.beginPath();
      for (let i = 0; i <= n * 4; i++) { const u = -spec.w / 2 + (spec.w * i) / (n * 4), v = Math.sin((i / 4) * Math.PI * 2 / 2) * 0.03; const x = it.x + u * c - v * s, y = it.y + u * s + v * c; i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.lineWidth = px * (sel ? 3 : 1.8); ctx.strokeStyle = sel ? '#e0703c' : '#7d8a86'; ctx.stroke(); return;
    }
    if (spec.model === 'cornerShower') {
      const c = Math.cos(it.rot * deg), sn = Math.sin(it.rot * deg), W2 = spec.w / 2, D2 = spec.d / 2, r = Math.min(spec.w, spec.d) * 0.62, q = [[-W2, D2], [W2, D2]];
      for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; q.push([W2 - r + r * Math.cos(a), -D2 + r - r * Math.sin(a)]); }
      q.push([-W2, -D2]); poly(q.map(([u, v]) => [it.x + u * c - v * sn, it.y + u * sn + v * c]));
    } else poly(pts);
    ctx.fillStyle = spec.store === 'FIX' ? '#ecebe6' : up ? 'rgba(255,255,255,0.55)' : '#ffffff'; ctx.fill();
    ctx.lineWidth = px * (sel ? 2.5 : 1.1); ctx.strokeStyle = sel ? '#e0703c' : '#59605f';
    if (up) ctx.setLineDash([4 * px, 3 * px]);
    ctx.stroke(); ctx.setLineDash([]);
    // simple glyphs
    const c = Math.cos(it.rot * deg), s = Math.sin(it.rot * deg), L = (u, v) => [it.x + u * c - v * s, it.y + u * s + v * c];
    ctx.lineWidth = px; ctx.strokeStyle = '#8a908f';
    const line = (u0, v0, u1, v1) => { ctx.beginPath(); ctx.moveTo(...L(u0, v0)); ctx.lineTo(...L(u1, v1)); ctx.stroke(); };
    const rect = (u0, v0, u1, v1) => { poly([L(u0, v0), L(u1, v0), L(u1, v1), L(u0, v1)]); ctx.stroke(); };
    const { w, d } = spec;
    switch (spec.model) {
      case 'bedFrame': case 'continentalBed': {
        const two = w > 1.2, pw = two ? w / 2 - 0.12 : w - 0.2;
        for (const cx of two ? [-w / 4, w / 4] : [0]) rect(cx - pw / 2, -d / 2 + 0.1, cx + pw / 2, -d / 2 + 0.45);
        line(-w / 2 + 0.05, -d / 2 + 0.6, w / 2 - 0.05, -d / 2 + 0.6); break;
      }
      case 'sofa': rect(-w / 2, -d / 2, w / 2, -d / 2 + 0.2); rect(-w / 2, -d / 2 + 0.2, -w / 2 + 0.16, d / 2); rect(w / 2 - 0.16, -d / 2 + 0.2, w / 2, d / 2); break;
      case 'sofaBed': rect(-w / 2, -d / 2, w / 2, -d / 2 + 0.22); break;
      case 'spindleChair': ctx.lineWidth = 0.035; ctx.strokeStyle = '#59605f'; line(-w / 2 + 0.03, -d / 2 + 0.03, w / 2 - 0.03, -d / 2 + 0.03); break;
      case 'bench': case 'vase': break;
      case 'sideboard': line(-w / 2, d / 2 - 0.04, w / 2, d / 2 - 0.04); line(0, d / 2 - 0.04, 0, d / 2); break;
      case 'trolley': rect(-w / 2 + 0.03, -d / 2 + 0.03, w / 2 - 0.03, d / 2 - 0.03); break;
      case 'tvBench': { const tw = (spec.tv || Math.min(1.1, w)) / 2; ctx.lineWidth = 0.05; ctx.strokeStyle = '#2b2e31'; line(-tw, -d / 2 + 0.07, tw, -d / 2 + 0.07); break; }
      case 'bookcase': line(-w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05); if (spec.doors) line(0, d / 2 - 0.05, 0, d / 2); break;
      case 'wardrobe': case 'tallCabinet': case 'fridge': line(-w / 2, -d / 2, w / 2, d / 2); line(w / 2, -d / 2, -w / 2, d / 2); break;
      case 'kitchenRun': line(-w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05); { const m = spec.flip ? -1 : 1; if (spec.sink) rect(-m * w * 0.25 - 0.25, -0.2, -m * w * 0.25 + 0.25, 0.2); if (spec.hob) for (const du of [-0.13, 0.13]) for (const dv of [-0.11, 0.11]) { ctx.beginPath(); ctx.arc(...L(m * w * 0.22 + du, dv), 0.08, 0, 7); ctx.stroke(); } } break;
      case 'kitchenWall': {
        const f = spec.flip ? -1 : 1, k = w / spec.mods.reduce((q, m) => q + m.w, 0); let u = -w / 2;
        ctx.save(); ctx.setLineDash([3 * px, 3 * px]); line(-w / 2, -d / 2 + 0.33, w / 2, -d / 2 + 0.33); ctx.restore();                     // wall cabinets
        for (const m of spec.mods) {
          const mw = m.w * k, x = f * (u + mw / 2); u += mw; if (u < w / 2 - 0.01) line(f * u, -d / 2, f * u, d / 2);
          if (m.b === 'cooker') for (const du of [-0.13, 0.13]) for (const dv of [-0.11, 0.13]) { ctx.beginPath(); ctx.arc(...L(x + du, dv), 0.08, 0, 7); ctx.stroke(); }
          if (m.b === 'sink') rect(x - mw * 0.33, -0.15, x + mw * 0.33, 0.21);
          if (m.b === 'dw') { line(x - mw / 2, d / 2 - 0.05, x + mw / 2, d / 2 - 0.05); line(x - 0.07, d / 2 - 0.025, x + 0.07, d / 2 - 0.025); }
        }
        break;
      }
      case 'toilet': ctx.beginPath(); ctx.ellipse(...L(0, 0.08), w * 0.42, d * 0.32, it.rot * deg, 0, 7); ctx.stroke(); break;
      case 'basin': ctx.beginPath(); ctx.ellipse(...L(0, 0.03), w * 0.35, d * 0.3, it.rot * deg, 0, 7); ctx.stroke(); break;
      case 'shower': line(-w / 2, -d / 2, w / 2, d / 2); line(w / 2, -d / 2, -w / 2, d / 2); break;
      case 'stairs': { const n = Math.max(3, Math.round(2.7 / 0.18)); for (let i = 1; i < n; i++) line(-w / 2, -d / 2 + (d * i) / n, w / 2, -d / 2 + (d * i) / n); line(0, d / 2 - 0.1, 0, -d / 2 + 0.2); line(0, -d / 2 + 0.2, -0.1, -d / 2 + 0.35); line(0, -d / 2 + 0.2, 0.1, -d / 2 + 0.35); break; }
      case 'loftStair': { const n = 5; for (let i = 1; i < n; i++) line(-w / 2, -d / 2 + (d * i) / n, w / 2, -d / 2 + (d * i) / n); line(0, d / 2 - 0.08, 0, -d / 2 + 0.06); line(0, -d / 2 + 0.06, -0.13, -d / 2 + 0.17); line(0, -d / 2 + 0.06, 0.13, -d / 2 + 0.17); break; }
      case 'washerTower': case 'washer': ctx.beginPath(); ctx.arc(it.x, it.y, Math.min(w, d) * 0.32, 0, 7); ctx.stroke(); line(-w / 2, d / 2 - 0.05, w / 2, d / 2 - 0.05); break;
      case 'officeChair': ctx.beginPath(); ctx.arc(it.x, it.y, Math.min(w, d) * 0.35, 0, 7); ctx.stroke(); break;
      default: line(-w / 2 + 0.03, d / 2 - 0.03, w / 2 - 0.03, d / 2 - 0.03);   // front edge
    }
    nameTag(it, spec);
  }
  // the item's name, along its long side when it does not fit across; small furniture stays unnamed until you zoom in
  function nameTag(it, spec) {
    const w = spec.w, d = spec.model === 'diningSet' ? Math.max(0.6, spec.d - 0.9) : spec.d, fix = spec.store === 'FIX', z = view.z;       // a dining set is named on the table, not across the chairs
    if (['plant', 'officeChair', 'spindleChair', 'vase', 'hub', 'smokeAlarm', 'loftStair', 'stairs', 'kitchenWall'].includes(spec.model) || (fix ? z <= 45 || Math.min(w, d) * z <= 26 : Math.min(w, d) * z < 11)) return;
    const full = spec.name.replace(/\s*[\d,.]+\s*(×|x)\s*[\d,.]+.*$/, '').split(/[,(+/]/)[0].trim(), kind = app.t('short.' + spec.model);
    const c = Math.cos(it.rot * deg), s = Math.sin(it.rot * deg), across = (w * Math.abs(c) + d * Math.abs(s)) * z - 8, tall = (w * Math.abs(s) + d * Math.abs(c)) * z;
    // clear of the pillows, the sofa back and the screen
    const v = { bedFrame: 0.3, continentalBed: 0.3, sofaBed: 0.11, sofa: 0.1, tvBench: 0.06 }[spec.model] || 0, clear = Math.max(w, d) * z - (v === 0.3 && d > w ? 0.6 * z : 6);
    ctx.save(); scrT(); ctx.font = '500 10px system-ui, -apple-system, Segoe UI, sans-serif';
    let ang = null, text = full;
    for (const q of fix ? [full] : [full, /^[A-ZÅÄÖÉ]{3,}\b/.exec(full)?.[0], kind.startsWith('short.') ? '' : kind].filter(Boolean)) {
      const len = ctx.measureText(q).width;
      if (len <= Math.min(across, s * s > 0.5 ? clear : Infinity) && tall > 12) ang = 0;
      else if (len <= clear) { ang = ((((w >= d ? it.rot : it.rot + 90) + 90) % 180) + 180) % 180 - 90; if (ang > 89) ang = -90; }
      if (ang !== null) { text = q; break; }
    }
    if (ang === null && z > 45 && Math.min(w, d) * z > 26) { while (text.length > 3 && ctx.measureText(text).width > across) text = text.slice(0, -2).trim() + '…'; if (ctx.measureText(text).width <= across) ang = 0; }
    if (ang !== null) { ctx.translate(...toScr(it.x - v * s, it.y + v * c)); ctx.rotate(ang * deg); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = '#5b6466'; ctx.fillText(text, 0, 0.5); }
    ctx.restore(); planT();
  }
  const hex = (n, a) => `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;

  function draw() {
    const p = app.project(); if (!p) return;
    const fl = floor(), A = an(), px = 1 / view.z, sel = st.sel;
    scrT(); ctx.fillStyle = '#f6f5f1'; ctx.fillRect(0, 0, W, H);
    planT();
    // grid
    const [gx0, gy0] = toPlan(0, 0), [gx1, gy1] = toPlan(W, H), step = view.z > 70 ? 0.5 : view.z > 18 ? 1 : 5;
    ctx.lineWidth = px; ctx.beginPath();
    for (let x = Math.floor(gx0 / step) * step; x < gx1; x += step) { ctx.moveTo(x, gy0); ctx.lineTo(x, gy1); }
    for (let y = Math.floor(gy0 / step) * step; y < gy1; y += step) { ctx.moveTo(gx0, y); ctx.lineTo(gx1, y); }
    ctx.strokeStyle = 'rgba(0,0,0,0.05)'; ctx.stroke();
    // plan picture
    const img = fl.image && app.image(fl);
    if (img && fl.image.show !== false) { ctx.globalAlpha = fl.image.opacity ?? 0.5; ctx.imageSmoothingEnabled = true; ctx.drawImage(img, fl.image.x, fl.image.y, img.naturalWidth * fl.image.s, img.naturalHeight * fl.image.s); ctx.globalAlpha = 1; }
    // floor below, faint
    const fi = app.floorIdx(), below = fl.loft ? -1 : belowOf(p, fi);
    if (fl.loft) {
      for (const w of base().walls) { ctx.fillStyle = '#a9adab'; for (const [u0, u1] of wallPieces(w)) { poly(quad(w, u0, u1, -w.t / 2, w.t / 2)); ctx.fill(); } }
      ctx.globalAlpha = 0.45; for (const w of base().walls) for (const o of w.openings || []) if (o.type === 'window') drawOpening(w, o, false); ctx.globalAlpha = 1;
    }
    if (below >= 0) { ctx.strokeStyle = 'rgba(80,90,100,0.35)'; ctx.setLineDash([6 * px, 4 * px]); ctx.lineWidth = px * 1.5; for (const w of p.floors[below].walls) { ctx.beginPath(); ctx.moveTo(...w.a); ctx.lineTo(...w.b); ctx.stroke(); } ctx.setLineDash([]); }
    // rooms
    if (A) for (const r of A.rooms) {
      ctx.fillStyle = ROOM_FILL[r.type] || ROOM_FILL.other; if (img && fl.image.show !== false) ctx.globalAlpha = 0.55;
      ctx.beginPath(); for (const q of r.rects) ctx.rect(q[0], q[1], q[2] - q[0], q[3] - q[1]); ctx.fill(); ctx.globalAlpha = 1;
      if (sel?.kind === 'room' && sel.rid === r.rid) { ctx.fillStyle = 'rgba(224,112,60,0.12)'; ctx.fill(); }
    }
    if (fl.loft) { ctx.globalAlpha = 0.6; for (const it of base().items) if (itemSpec(it, p.custom).model === 'loftStair') drawItem(it, false); ctx.globalAlpha = 1; }
    // raised floors of this room
    const raised = fl.loft ? [] : raisedOf(p, fi);
    for (const li of raised) { if (img && fl.image.show !== false) ctx.globalAlpha = 0.55; poly(p.floors[li].loft.pts); ctx.fillStyle = '#e4d1b0'; ctx.fill(); ctx.globalAlpha = 1; }
    // balconies
    for (const b of fl.balconies || []) {
      poly(b.pts); ctx.fillStyle = '#e3e1dc'; ctx.fill();
      ctx.save(); ctx.clip(); ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = px; ctx.beginPath();
      const xs = b.pts.map((q) => q[0]), ys = b.pts.map((q) => q[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
      for (let k = x0 - (y1 - y0); k < x1; k += 0.15) { ctx.moveTo(k, y1); ctx.lineTo(k + (y1 - y0), y0); }
      ctx.stroke(); ctx.restore();
      poly(b.pts); ctx.lineWidth = px * (sel?.kind === 'balcony' && sel.id === b.id ? 2.5 : 1.5); ctx.strokeStyle = sel?.kind === 'balcony' && sel.id === b.id ? '#e0703c' : '#59605f'; ctx.stroke();
    }
    // items on the floor, under walls
    const items = [...fl.items, ...raised.flatMap((li) => p.floors[li].items)].sort((a, b) => zOrder(a) - zOrder(b));
    for (const it of items) if (zOrder(it) < 2) drawItem(it, sel?.kind === 'item' && sel.id === it.id);
    // walls
    ctx.fillStyle = '#2b2e31';
    for (const w of fl.walls) for (const [u0, u1] of wallPieces(w)) { poly(quad(w, u0, u1, -w.t / 2, w.t / 2)); ctx.fill(); }
    for (const w of fl.walls) for (const o of w.openings || []) drawOpening(w, o, sel?.kind === 'opening' && sel.id === o.id);
    for (const it of items) if (zOrder(it) >= 2) drawItem(it, sel?.kind === 'item' && sel.id === it.id);
    // the front of a raised floor, with its railing
    for (const li of raised) {
      const L = p.floors[li].loft;
      for (const [a, b] of edgesOf(li)) {
        ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.lineWidth = 0.05; ctx.strokeStyle = '#7a5c3a'; ctx.stroke();
        if ((L.rail ?? 0.9) >= 0.2) { const n = Math.max(1, Math.round(dist(a, b) / 0.5)); ctx.fillStyle = '#2f3235'; for (let k = 0; k <= n; k++) { ctx.beginPath(); ctx.arc(a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, 0.035, 0, 7); ctx.fill(); } }
      }
    }
    // lofts: outline on their own level, dashed over the room below
    for (const li of fl.loft ? [fi] : loftsOf(p, fi)) {
      const L = p.floors[li].loft, on = sel?.kind === 'loft' && p.floors[li].id === sel.id; if (raised.includes(li) && !on) continue;
      poly(L.pts); ctx.lineWidth = px * (on ? 2.5 : li === fi ? 2 : 1.6); ctx.strokeStyle = on ? '#e0703c' : '#7a5c3a'; if (li !== fi && !raised.includes(li)) ctx.setLineDash([7 * px, 5 * px]); ctx.stroke(); ctx.setLineDash([]);
      if (on) for (const e of L.pts) { ctx.beginPath(); ctx.arc(e[0], e[1], 6 * px, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#e0703c'; ctx.lineWidth = 2 * px; ctx.stroke(); }
    }
    // selected wall
    if (sel?.kind === 'wall') {
      const w = fl.walls.find((q) => q.id === sel.id);
      if (w) {
        poly(quad(w, -w.t / 2, wallLen(w) + w.t / 2, -w.t / 2, w.t / 2)); ctx.lineWidth = 2.5 * px; ctx.strokeStyle = '#e0703c'; ctx.stroke();
        for (const e of [w.a, w.b]) { ctx.beginPath(); ctx.arc(e[0], e[1], 7 * px, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); }
      }
    }
    if (sel?.kind === 'balcony') { const b = fl.balconies.find((q) => q.id === sel.id); if (b) for (const e of b.pts) { ctx.beginPath(); ctx.arc(e[0], e[1], 6 * px, 0, 7); ctx.fillStyle = '#fff'; ctx.fill(); ctx.strokeStyle = '#e0703c'; ctx.lineWidth = 2 * px; ctx.stroke(); } }
    // drafts
    const hov = st.hover;
    if (st.tool === 'tWall' || st.tool === 'tBalcony' || st.tool === 'tLoft') {
      const pts = [...st.draft]; if (hov && pts.length) pts.push(hov.p);
      if (pts.length) {
        ctx.beginPath(); pts.forEach((q, i) => (i ? ctx.lineTo(...q) : ctx.moveTo(...q)));
        ctx.lineWidth = st.tool === 'tWall' ? app.wallT() : 2 * px; ctx.strokeStyle = 'rgba(224,112,60,0.7)'; ctx.lineCap = 'butt'; ctx.stroke();
        for (const q of st.draft) { ctx.beginPath(); ctx.arc(q[0], q[1], 5 * px, 0, 7); ctx.fillStyle = '#e0703c'; ctx.fill(); }
      }
    }
    if (hov && ['tWall', 'tBalcony', 'tLoft', 'tMeasure', 'tCalibrate'].includes(st.tool)) { ctx.beginPath(); ctx.arc(hov.p[0], hov.p[1], (hov.snap ? 7 : 4) * px, 0, 7); ctx.strokeStyle = hov.snap ? '#1f8a70' : '#e0703c'; ctx.lineWidth = 2 * px; ctx.stroke(); }
    if (st.measure.length) {
      const m = [...st.measure]; if (m.length === 1 && hov) m.push(hov.p);
      ctx.beginPath(); ctx.moveTo(...m[0]); if (m[1]) ctx.lineTo(...m[1]); ctx.strokeStyle = st.tool === 'tCalibrate' ? '#2f6fd0' : '#1f8a70'; ctx.lineWidth = 2 * px; ctx.setLineDash([6 * px, 4 * px]); ctx.stroke(); ctx.setLineDash([]);
      for (const q of m) { ctx.beginPath(); ctx.arc(q[0], q[1], 4 * px, 0, 7); ctx.fillStyle = ctx.strokeStyle; ctx.fill(); }
    }
    // ---- screen-space labels
    scrT();
    if (A) for (const r of A.rooms) {
      const area = r.area - (r.under || 0), [lx, ly] = r.at; if (area < 1.2) continue;
      const big = area * view.z * view.z > 9000;
      const name = r.name || (r.type !== 'other' && r.type !== 'storage' && r.type !== 'shaft' ? app.t('roomTypes.' + r.type) : '');
      if (name && big) label(name, lx, ly, { size: 13, weight: 600, dy: -8, halo: true });
      if (area * view.z * view.z > 2500) label(`${area.toFixed(1)} m²`, lx, ly, { size: 11, color: '#5b6466', dy: name && big ? 8 : 0, halo: true });
    }
    for (const li of raised) {
      const f = p.floors[li], r = [...(app.analysis(li)?.rooms || [])].sort((a, b) => b.area - a.area)[0]; if (!r) continue;
      label(f.name || app.t('loft'), r.at[0], r.at[1], { size: 13, weight: 600, dy: -14, halo: true }); label(`${r.area.toFixed(1)} m²`, r.at[0], r.at[1], { size: 11, color: '#5b6466', dy: 1, halo: true });
      label(`+${f.loft.z.toFixed(2).replace(/0$/, '')} m`, r.at[0], r.at[1], { size: 11, color: '#7a5c3a', dy: 15, halo: true });
    }
    if (!fl.loft) for (const li of loftsOf(p, fi)) { if (raised.includes(li)) continue; const P = p.floors[li].loft.pts, x = P.reduce((q, e) => q + e[0], 0) / P.length, y = P.reduce((q, e) => q + e[1], 0) / P.length; label(p.floors[li].name || app.t('loft'), x, y, { size: 12, weight: 600, color: '#7a5c3a', halo: true }); }
    if (sel?.kind === 'wall') { const w = fl.walls.find((q) => q.id === sel.id); if (w) { const [dx, dy] = wallDir(w); label(`${wallLen(w).toFixed(2)} m`, (w.a[0] + w.b[0]) / 2 - dy * (w.t / 2 + 16 / view.z), (w.a[1] + w.b[1]) / 2 + dx * (w.t / 2 + 16 / view.z), { bg: '#e0703c', color: '#fff', size: 11 }); } }
    if (sel?.kind === 'item') { const it = itemById(sel.id); if (it) { const sp = itemSpec(it, p.custom); if (!sp.listOnly) label(`${Math.round(sp.w * 100)} × ${Math.round(sp.d * 100)} cm`, it.x, it.y + Math.max(sp.w, sp.d) / 2 + 18 / view.z, { bg: '#e0703c', color: '#fff', size: 11 }); } }
    if (st.draft.length && hov && st.tool === 'tWall') { const a = st.draft[st.draft.length - 1]; label(`${dist(a, hov.p).toFixed(2)} m`, (a[0] + hov.p[0]) / 2, (a[1] + hov.p[1]) / 2 - 14 / view.z, { bg: 'rgba(224,112,60,0.95)', color: '#fff', size: 11 }); }
    if (st.measure.length) { const m = [...st.measure]; if (m.length === 1 && hov) m.push(hov.p); if (m[1]) label(`${dist(m[0], m[1]).toFixed(2)} m`, (m[0][0] + m[1][0]) / 2, (m[0][1] + m[1][1]) / 2 - 14 / view.z, { bg: '#1f8a70', color: '#fff', size: 11 }); }
    // compass with sun
    const north = p.site?.north || 0, cxs = W - 36, cys = 106, sunAz = app.sunAz?.();
    ctx.save(); ctx.translate(cxs, cys);
    ctx.beginPath(); ctx.arc(0, 0, 22, 0, 7); ctx.fillStyle = 'rgba(255,255,255,0.92)'; ctx.fill(); ctx.strokeStyle = '#c9c6bd'; ctx.lineWidth = 1; ctx.stroke();
    if (sunAz && sunAz.el > -0.8) { const a = (north + sunAz.az) * deg; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.sin(a) * 17, -Math.cos(a) * 17); ctx.strokeStyle = '#f0a020'; ctx.lineWidth = 2; ctx.stroke(); ctx.beginPath(); ctx.arc(Math.sin(a) * 17, -Math.cos(a) * 17, 4, 0, 7); ctx.fillStyle = '#f5b82e'; ctx.fill(); }
    ctx.rotate(north * deg);
    ctx.beginPath(); ctx.moveTo(0, -18); ctx.lineTo(6, 4); ctx.lineTo(0, 0); ctx.lineTo(-6, 4); ctx.closePath(); ctx.fillStyle = '#c0392b'; ctx.fill();
    ctx.fillStyle = '#1f2a2c'; ctx.font = '700 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('N', 0, 12);
    ctx.restore();
    // scale bar
    const lens = [0.5, 1, 2, 5, 10], m = lens.find((l) => l * view.z > 60) || 10, bx = 14, by = H - 16;
    ctx.fillStyle = '#1f2a2c'; ctx.fillRect(bx, by, m * view.z, 3); ctx.fillRect(bx, by - 5, 2, 8); ctx.fillRect(bx + m * view.z - 2, by - 5, 2, 8);
    ctx.font = '500 11px system-ui'; ctx.textAlign = 'left'; ctx.textBaseline = 'bottom'; ctx.fillText(`${m} m`, bx, by - 6);
  }
  const zOrder = (it) => { const s = itemSpec(it, app.project().custom); return s.model === 'rug' ? 0 : s.model === 'spindleChair' ? 0.5 : s.mount === 'ceiling' ? 3 : s.mount === 'wall' ? 2 : lampOutput(it, app.project().custom) ? 2.5 : (it.elev || 0) > 0.3 ? 1.5 : 1; };

  // ------------------------------------------------------------------ hit testing & snapping
  function hit(p) {
    const fl = floor(), T = tol(), sel = st.sel;
    if (sel?.kind === 'wall') { const w = fl.walls.find((q) => q.id === sel.id); if (w) for (const e of ['a', 'b']) if (dist(p, w[e]) < T * 1.6) return { kind: 'node', id: w.id, end: e }; }
    if (sel?.kind === 'balcony') { const b = fl.balconies.find((q) => q.id === sel.id); if (b) for (let i = 0; i < b.pts.length; i++) if (dist(p, b.pts[i]) < T * 1.5) return { kind: 'bnode', id: b.id, i }; }
    const on = sel?.kind === 'loft' && loftById(sel.id); if (on) for (let i = 0; i < on.loft.pts.length; i++) if (dist(p, on.loft.pts[i]) < T * 1.6) return { kind: 'lnode', id: on.id, i };
    const items = itemsHere().filter((it) => !itemSpec(it, app.project().custom).listOnly).sort((a, b) => zOrder(b) - zOrder(a));
    for (const it of items) {
      const sp = itemSpec(it, app.project().custom);
      const pts = itemCorners(it.x, it.y, Math.max(sp.w, T * 1.5), Math.max(sp.d, T * 1.5), it.rot);
      if (sp.model === 'rug') continue;
      if (pointInPoly(p, pts)) return { kind: 'item', id: it.id };
    }
    for (const w of fl.walls) for (const o of w.openings || []) {
      const u = projT(p, w.a, w.b) * wallLen(w);
      if (Math.abs(u - o.pos) <= o.w / 2 && distToSeg(p, w.a, w.b) <= w.t / 2 + T) return { kind: 'opening', id: o.id, wallId: w.id };
    }
    for (const w of fl.walls) if (distToSeg(p, w.a, w.b) <= w.t / 2 + T * 0.6) return { kind: 'wall', id: w.id };
    for (const it of items) { const sp = itemSpec(it, app.project().custom); if (sp.model === 'rug' && pointInPoly(p, itemCorners(it.x, it.y, sp.w, sp.d, it.rot))) return { kind: 'item', id: it.id }; }
    for (const b of fl.balconies || []) if (pointInPoly(p, b.pts)) return { kind: 'balcony', id: b.id };
    if (fl.loft) return pointInPoly(p, fl.loft.pts) ? { kind: 'loft', id: fl.id } : null;
    for (const li of raisedOf(app.project(), app.floorIdx())) { const f = app.project().floors[li]; if (pointInPoly(p, f.loft.pts)) return { kind: 'loft', id: f.id }; }
    const A = an(); const rid = A?.grid?.at(p[0], p[1]);
    if (rid > 0) return { kind: 'room', rid, p };
    return null;
  }
  // snap a point for drawing: wall ends, points on walls, axis alignment, 5 cm
  function snapPoint(p, from, exclude) {
    const fl = floor(), walls = allWalls(), T = tol() * 1.3;
    let best = null, bd = T;
    for (const w of walls) for (const e of [w.a, w.b]) { if (exclude?.includes(e)) continue; const d = dist(p, e); if (d < bd) { bd = d; best = e.slice(); } }
    for (const q of st.draft) { const d = dist(p, q); if (d < bd) { bd = d; best = q.slice(); } }
    for (const li of layersOf(app.project(), app.floorIdx())) for (const e of app.project().floors[li].loft?.pts || []) { if (exclude?.includes(e)) continue; const d = dist(p, e); if (d < bd) { bd = d; best = e.slice(); } }
    for (const b of fl.balconies || []) for (const e of b.pts) { const d = dist(p, e); if (d < bd) { bd = d; best = e.slice(); } }
    if (best) return { p: best, snap: true };
    let q = p.slice();
    if (from) {
      const dx = q[0] - from[0], dy = q[1] - from[1], len = Math.hypot(dx, dy), ang = Math.atan2(dy, dx), step = 45 * deg;
      const sa = Math.round(ang / step) * step;
      if (Math.abs(ang - sa) < 6 * deg) { const L = Math.round(len / 0.05) * 0.05; q = [from[0] + Math.cos(sa) * L, from[1] + Math.sin(sa) * L]; }
    }
    // align with other wall ends horizontally / vertically
    let ax = null, ay = null, bdx = T * 0.8, bdy = T * 0.8;
    for (const w of walls) for (const e of [w.a, w.b]) { if (exclude?.includes(e)) continue; if (Math.abs(e[0] - q[0]) < bdx) { bdx = Math.abs(e[0] - q[0]); ax = e[0]; } if (Math.abs(e[1] - q[1]) < bdy) { bdy = Math.abs(e[1] - q[1]); ay = e[1]; } }
    if (ax !== null && (!from || Math.abs(from[0] - q[0]) > 0.01)) q[0] = ax;
    if (ay !== null && (!from || Math.abs(from[1] - q[1]) > 0.01)) q[1] = ay;
    // onto a wall centre line
    for (const w of walls) {
      if (exclude?.some((e) => e === w.a || e === w.b)) continue;
      const d = distToSeg(q, w.a, w.b);
      if (d < w.t / 2 + T * 0.5) { const t = Math.max(0, Math.min(1, projT(q, w.a, w.b))); return { p: [w.a[0] + (w.b[0] - w.a[0]) * t, w.a[1] + (w.b[1] - w.a[1]) * t], snap: true }; }
    }
    return { p: q, snap: ax !== null || ay !== null };
  }
  // push an item against nearby walls (back or side to the wall face)
  function snapItem(it, p) {
    const P = app.project(), fi = app.floorIdx(), sp = itemSpec(it, P.custom), walls = allWalls().concat((P.floors[fi].loft ? (isRaised(P.floors[fi]) ? [fi] : []) : sp.model === 'loftStair' ? [] : raisedOf(P, fi)).flatMap(edgesOf).map(([a, b]) => ({ a, b, t: 0.05 })));
    let x = p[0], y = p[1];
    if (sp.mount === 'ceiling') return [x, y];
    for (let pass = 0; pass < 2; pass++) {
      for (const w of walls) {
        const [dx, dy] = wallDir(w), nx = -dy, ny = dx, wa = Math.atan2(dy, dx) / deg;
        const rel = ((((it.rot - wa) % 90) + 135) % 90) - 45; if (Math.abs(rel) > 3) continue;
        const t = projT([x, y], w.a, w.b), L = wallLen(w); if (t * L < -0.3 || t * L > L + 0.3) continue;
        const off = (x - w.a[0]) * nx + (y - w.a[1]) * ny, side = Math.sign(off) || 1;
        const r = ((it.rot - wa) % 180 + 180) % 180, half = Math.abs(r - 90) < 3 ? sp.w / 2 : sp.d / 2;
        const want = side * (w.t / 2 + half + 0.005), gap = Math.abs(off) - Math.abs(want);
        if (gap > -0.25 && gap < 0.12) { x += nx * (want - off); y += ny * (want - off); }
      }
    }
    return [x, y];
  }

  // Known-length taps land on the nearest wall face, and the second tap lines up square with the first.
  function snapFace(p, from) {
    const T = tol() * 1.8; let q = p.slice();
    const face = (pt) => {
      let best = null, bd = T;
      for (const w of allWalls()) {
        const L = wallLen(w), [dx, dy] = wallDir(w), u = projT(pt, w.a, w.b) * L; if (u < -w.t || u > L + w.t) continue;
        const off = (pt[0] - w.a[0]) * -dy + (pt[1] - w.a[1]) * dx;
        for (const sg of [-1, 1]) { const d = Math.abs(off - (sg * w.t) / 2); if (d < bd) { bd = d; const m = (sg * w.t) / 2 - off; best = [pt[0] - dy * m, pt[1] + dx * m]; } }
      }
      return best;
    };
    if (from) { const dx = Math.abs(q[0] - from[0]), dy = Math.abs(q[1] - from[1]); if (dy < dx * 0.14) q[1] = from[1]; else if (dx < dy * 0.14) q[0] = from[0]; }
    const f = face(q); if (!f) return { p: q };
    if (from && q[1] === from[1]) f[1] = from[1]; else if (from && q[0] === from[0]) f[0] = from[0];
    return { p: f, snap: true };
  }

  // ------------------------------------------------------------------ editing helpers
  function nodesAt(pt) { const out = []; for (const w of floor().walls) for (const e of ['a', 'b']) if (dist(w[e], pt) < 0.012) out.push([w, e]); return out; }
  function addOpening(type, p) {
    const fl = floor(); let best = null, bd = Infinity;
    for (const w of fl.walls) { const d = distToSeg(p, w.a, w.b); if (d < bd) { bd = d; best = w; } }
    if (!best || bd > best.t / 2 + tol() * 2) { app.hint(app.t('tapWall')); return; }
    const L = wallLen(best), def = OPENING_DEFAULTS[type], wdt = Math.min(def.w, L - 0.1);
    if (wdt < 0.4) { app.hint(app.t('wallShort')); return; }
    const pos = Math.max(wdt / 2 + 0.05, Math.min(L - wdt / 2 - 0.05, projT(p, best.a, best.b) * L));
    app.begin();
    const o = { id: uid(), type, ...def, w: wdt, pos, side: 1, hinge: 0 };
    best.openings = best.openings || []; best.openings.push(o);
    st.sel = { kind: 'opening', id: o.id, wallId: best.id };
    app.changed(); app.select(st.sel);
  }
  function finishDraft() {
    if (st.tool === 'tBalcony' && st.draft.length >= 3) {
      app.begin(); const b = { id: uid(), pts: st.draft.map((q) => q.slice()), railing: 1.1 }; floor().balconies.push(b);
      st.sel = { kind: 'balcony', id: b.id }; app.changed(); app.select(st.sel);
    }
    if (st.tool === 'tLoft' && st.draft.length >= 3) { const pts = st.draft.map((q) => [+q[0].toFixed(3), +q[1].toFixed(3)]); st.draft = []; app.addLoft(pts); return; }
    st.draft = []; draw();
  }
  function tapTool(p) {
    const t = st.tool;
    if (t === 'tWall') {
      const s = snapPoint(p, st.draft[st.draft.length - 1]); const q = s.p;
      if (st.draft.length && dist(q, st.draft[st.draft.length - 1]) < 0.05) { st.draft = []; draw(); return; }     // tap the last point again: finish
      if (st.draft.length) {
        app.begin();
        floor().walls.push(mkWall(st.draft[st.draft.length - 1].slice(), q.slice(), app.wallT(), false));
        app.changed();
        if (st.draft.length > 1 && dist(q, st.draft[0]) < 0.02) { st.draft = []; draw(); return; }                  // closed loop
      }
      st.draft.push(q); draw(); return;
    }
    if (t === 'tBalcony' || t === 'tLoft') {
      const s = snapPoint(p, st.draft[st.draft.length - 1]);
      if (st.draft.length >= 3 && dist(s.p, st.draft[0]) < tol()) { finishDraft(); return; }
      st.draft.push(s.p); draw(); return;
    }
    if (OPEN_TOOLS[t]) { addOpening(OPEN_TOOLS[t], p); return; }
    if (t === 'tRoom') {
      const A = an(), rid = A?.grid?.at(p[0], p[1]);
      if (!(rid > 0)) { app.hint(app.t('tapRoom')); return; }
      const r = A.byRid.get(rid);
      if (!r.label) { app.begin(); const lab = { id: uid(), x: p[0], y: p[1], name: '', type: r.area > 14 ? 'living' : r.area > 7 ? 'bedroom' : 'other' }; floor().rooms.push(lab); app.changed(); }
      st.sel = { kind: 'room', rid: an().grid.at(p[0], p[1]), p }; app.select(st.sel); draw(); return;
    }
    if (t === 'tMeasure' || t === 'tCalibrate') {
      if (st.measure.length >= 2) st.measure = [];
      const s = t === 'tMeasure' ? snapPoint(p) : snapFace(p, st.measure[0]);
      st.measure.push(s.p);
      if (st.measure.length === 2 && t === 'tCalibrate') { const [a, b] = st.measure; st.measure = []; app.calibrate(a, b); }
      draw(); return;
    }
    // select
    const h = hit(p);
    st.sel = h && !['node', 'bnode', 'lnode'].includes(h.kind) ? h : h ? st.sel : null;
    app.select(st.sel); draw();
  }

  // ------------------------------------------------------------------ pointer handling
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    ptrs.set(e.pointerId, { sx, sy, x0: sx, y0: sy, t: performance.now() });
    if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()];
      if (st.drag?.started && st.drag.kind !== 'pan') { if (st.drag.kind === 'item') app.settle(st.drag.target.id); app.changed(); }
      st.drag = null;
      st.pinch = { d0: Math.hypot(a.sx - b.sx, a.sy - b.sy), z0: view.z, mid: toPlan((a.sx + b.sx) / 2, (a.sy + b.sy) / 2) };
      return;
    }
    const p = toPlan(sx, sy);
    let kind = 'pan', target = null;
    if (st.tool === 'select' && e.button !== 1) {
      const h = hit(p);
      const isSel = (q) => st.sel && q && st.sel.kind === q.kind && (st.sel.id === q.id) && q.kind !== 'room';
      if (h?.kind === 'item' || h?.kind === 'node' || h?.kind === 'bnode' || h?.kind === 'lnode') { kind = h.kind; target = h; }
      else if (h && isSel(h) && (h.kind === 'wall' || h.kind === 'opening' || h.kind === 'balcony')) { kind = h.kind; target = h; }
    }
    st.drag = { kind, target, start: p, view0: { ...view }, started: false, button: e.button };
  });
  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, p = toPlan(sx, sy);
    const P = ptrs.get(e.pointerId);
    if (!P) {
      if (e.pointerType === 'mouse' && ['tWall', 'tBalcony', 'tLoft', 'tMeasure', 'tCalibrate'].includes(st.tool)) { st.hover = st.tool === 'tCalibrate' ? snapFace(p, st.measure.length === 1 ? st.measure[0] : null) : snapPoint(p, st.tool === 'tMeasure' ? null : st.draft[st.draft.length - 1]); draw(); }
      return;
    }
    P.sx = sx; P.sy = sy;
    if (st.pinch && ptrs.size >= 2) {
      const [a, b] = [...ptrs.values()], d = Math.hypot(a.sx - b.sx, a.sy - b.sy);
      view.z = Math.max(8, Math.min(400, (st.pinch.z0 * d) / st.pinch.d0));
      const mx = (a.sx + b.sx) / 2, my = (a.sy + b.sy) / 2;
      view.cx = st.pinch.mid[0] - (mx - W / 2) / view.z; view.cy = st.pinch.mid[1] - (my - H / 2) / view.z;
      draw(); return;
    }
    const D = st.drag; if (!D) return;
    if (!D.started) { if (Math.hypot(sx - P.x0, sy - P.y0) < (e.pointerType === 'mouse' ? 3 : 7)) return; D.started = true; if (D.kind !== 'pan') app.begin(); }
    const fl = floor();
    if (D.kind === 'pan') { view.cx = D.view0.cx - (sx - P.x0) / view.z; view.cy = D.view0.cy - (sy - P.y0) / view.z; draw(); return; }
    if (D.kind === 'item') {
      const it = itemById(D.target.id); if (!it) return;
      if (!D.off) D.off = [it.x - D.start[0], it.y - D.start[1]];
      const raw = [p[0] + D.off[0], p[1] + D.off[1]], s = e.altKey ? raw : snapItem(it, raw);
      it.x = +s[0].toFixed(3); it.y = +s[1].toFixed(3);
      if (!st.sel || st.sel.id !== it.id) { st.sel = { kind: 'item', id: it.id }; app.select(st.sel); }
      app.changed({ live: true }); return;
    }
    if (D.kind === 'node') {
      const w = fl.walls.find((q) => q.id === D.target.id); if (!w) return;
      if (!D.nodes) D.nodes = nodesAt(w[D.target.end]);
      const other = w[D.target.end === 'a' ? 'b' : 'a'];
      const s = snapPoint(p, other, D.nodes.map(([ww, en]) => ww[en]));
      for (const [ww, en] of D.nodes) ww[en] = [+s.p[0].toFixed(3), +s.p[1].toFixed(3)];
      st.hover = s; app.changed({ live: true }); return;
    }
    if (D.kind === 'wall') {
      const w = fl.walls.find((q) => q.id === D.target.id); if (!w) return;
      if (!D.orig) { D.orig = { a: w.a.slice(), b: w.b.slice() }; D.nodes = [...nodesAt(w.a), ...nodesAt(w.b)].map(([ww, en]) => [ww, en, ww[en].slice()]); }
      const [dx, dy] = wallDir(w), nx = -dy, ny = dx, k = Math.round(((p[0] - D.start[0]) * nx + (p[1] - D.start[1]) * ny) / 0.01) * 0.01;
      for (const [ww, en, o] of D.nodes) {
        // connected walls stretch; their far end stays
        ww[en] = [+(o[0] + nx * k).toFixed(3), +(o[1] + ny * k).toFixed(3)];
      }
      app.changed({ live: true }); return;
    }
    if (D.kind === 'opening') {
      const w = fl.walls.find((q) => q.id === D.target.wallId), o = w?.openings.find((q) => q.id === D.target.id); if (!o) return;
      const L = wallLen(w); o.pos = +Math.max(o.w / 2, Math.min(L - o.w / 2, projT(p, w.a, w.b) * L)).toFixed(3);
      app.changed({ live: true }); return;
    }
    if (D.kind === 'bnode') {
      const b = fl.balconies.find((q) => q.id === D.target.id); if (!b) return;
      const s = snapPoint(p, null, [b.pts[D.target.i]]); b.pts[D.target.i] = s.p; app.changed({ live: true }); return;
    }
    if (D.kind === 'lnode' && loftById(D.target.id)) { const P = loftById(D.target.id).loft.pts, s = snapPoint(p, null, [P[D.target.i]]); P[D.target.i] = [+s.p[0].toFixed(3), +s.p[1].toFixed(3)]; st.hover = s; app.changed({ live: true }); return; }
    if (D.kind === 'balcony') {
      const b = fl.balconies.find((q) => q.id === D.target.id); if (!b) return;
      if (!D.orig) D.orig = b.pts.map((q) => q.slice());
      b.pts = D.orig.map(([x, y]) => [x + p[0] - D.start[0], y + p[1] - D.start[1]]); app.changed({ live: true });
    }
  });
  const up = (e) => {
    const P = ptrs.get(e.pointerId); ptrs.delete(e.pointerId);
    if (st.pinch) { if (ptrs.size < 2) st.pinch = null; st.drag = null; return; }
    const D = st.drag; st.drag = null;
    if (!P || !D) return;
    if (D.started) { st.hover = null; if (D.kind === 'item') app.settle(D.target.id); if (D.kind === 'lnode') app.settle(); if (D.kind !== 'pan') app.changed(); return; }
    if (e.type === 'pointercancel') return;
    tapTool(toPlan(P.sx, P.sy));
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('pointerleave', () => { if (st.hover) { st.hover = null; draw(); } });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = canvas.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top, p = toPlan(sx, sy);
    view.z = Math.max(8, Math.min(400, view.z * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015))));
    view.cx = p[0] - (sx - W / 2) / view.z; view.cy = p[1] - (sy - H / 2) / view.z; draw();
  }, { passive: false });
  canvas.addEventListener('dblclick', () => { if (st.tool === 'tWall') { st.draft = []; draw(); } if (st.tool === 'tBalcony' || st.tool === 'tLoft') finishDraft(); });

  function fit(pad = 40) {
    if (W < 40 || H < 40) { fitLater = true; return; }
    const fl = floor(); let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); };
    for (const w of allWalls()) {
      add(...w.a); add(...w.b); if (fl.loft) continue;
      const [dx, dy] = wallDir(w);                                         // doors that open outwards need room too
      for (const o of w.openings || []) if (['door', 'entrance', 'balconyDoor'].includes(o.type)) { const sd = (o.side || 1) * (w.t / 2 + o.w); add(w.a[0] + dx * o.pos - dy * sd, w.a[1] + dy * o.pos + dx * sd); }
    }
    for (const b of fl.balconies || []) for (const q of b.pts) add(...q);
    const img = fl.image && app.image(fl);
    if (!isFinite(x0) && img) { add(fl.image.x, fl.image.y); add(fl.image.x + img.naturalWidth * fl.image.s, fl.image.y + img.naturalHeight * fl.image.s); }
    if (!isFinite(x0)) { add(0, 0); add(8, 6); }
    const ins = app.planInsets?.() || { top: 60, bottom: 60 }; if (W < 600) pad = 14;
    view.z = Math.max(8, Math.min(200, Math.min((W - 2 * pad) / (x1 - x0 || 1), (H - ins.top - ins.bottom - pad) / (y1 - y0 || 1))));
    view.cx = (x0 + x1) / 2; view.cy = (y0 + y1) / 2 - (ins.top - ins.bottom) / 2 / view.z;
    draw();
  }

  return {
    draw, fit, resize,
    setTool(t) { st.tool = t; st.draft = []; st.measure = []; st.hover = null; if (t !== 'select') { st.sel = null; app.select(null); } draw(); },
    get tool() { return st.tool; },
    finishDraft,
    get sel() { return st.sel; },
    setSel(s) { st.sel = s; draw(); },
    view, viewRect: () => [toPlan(0, 0), toPlan(W, H)],
    reveal(x, y) {
      const [sx, sy] = toScr(x, y), small = W < 700, top = 80, bottom = small ? H * 0.55 : H - 100;
      if (sx > 30 && sx < W - 30 && sy > top && sy < bottom) return;
      view.cx = x; view.cy = y + (small ? (H / 2 - (top + bottom) / 2) / view.z : 0); draw();
    },
    center: () => [view.cx, view.cy],
  };
}
