// A small street map that draws itself from files shipped with the page: no tiles, no outside servers.
// Map data: © OpenStreetMap contributors, Overture Maps Foundation. Each file has a detailed city level (c) and a wide region level (r).
import { html, useRef, useEffect, useState, Icon } from './ui.js?v=9d40cc79';
import { km } from './geo.js?v=9d40cc79';

const RAD = Math.PI / 180;
const X = (lng) => (lng + 180) / 360;
const Y = (lat) => (1 - Math.asinh(Math.tan(lat * RAD)) / Math.PI) / 2;
const EARTH = 40075016;

const files = new Map();
export function loadMap(id) {
  if (!files.has(id)) files.set(id, fetch(`maps/${encodeURIComponent(id)}.json`).then((r) => { if (!r.ok) throw new Error('no map'); return r.json(); }).then((m) => [m.c, m.r].map(prepareLevel)).catch(() => null));
  return files.get(id);
}

function prepareLevel(L) {
  return { ...L, x1: L.x0 + L.w / L.k, y1: L.y0 + L.h / L.k, drawn: {} };
}

/** Bundle the shapes of a layer into tiles, so that only what is on screen gets drawn. */
function chunks(L, key, closed) {
  if (L.drawn[key]) return L.drawn[key];
  const cells = new Map();
  const size = Math.max(L.w, L.h) / 12;
  const add = (rings) => {
    const id = Math.floor(rings[0][0] / size) + 64 * Math.floor(rings[0][1] / size);
    let c = cells.get(id);
    if (!c) cells.set(id, (c = { p: new Path2D(), x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity }));
    for (const r of rings) {
      let x = r[0];
      let y = r[1];
      c.p.moveTo(x, y);
      for (let i = 0; ;) {
        if (x < c.x0) c.x0 = x;
        if (x > c.x1) c.x1 = x;
        if (y < c.y0) c.y0 = y;
        if (y > c.y1) c.y1 = y;
        i += 2;
        if (i >= r.length) break;
        x += r[i];
        y += r[i + 1];
        c.p.lineTo(x, y);
      }
      if (closed) c.p.closePath();
    }
  };
  for (const s of L[key] || []) add(closed ? s : [s]);
  L.drawn[key] = [...cells.values()];
  L[key] = null; // the raw numbers are no longer needed
  return L.drawn[key];
}

/** Read theme colours through a probe element, so light-dark() resolves for us. */
function palette(el) {
  const probe = document.createElement('i');
  el.appendChild(probe);
  const read = (v) => { probe.style.color = `var(--map-${v})`; return getComputedStyle(probe).color; };
  const c = Object.fromEntries(['land', 'water', 'green', 'sand', 'ice', 'road', 'case', 'main', 'rail', 'text', 'halo', 'grid'].map((k) => [k, read(k)]));
  // A canvas can't read CSS variables, so the route colours are resolved here as well.
  c.day = Object.fromEntries(['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'accent-bg'].map((k) => { probe.style.color = `var(--${k})`; return [`var(--${k})`, getComputedStyle(probe).color]; }));
  c.font = getComputedStyle(el).fontFamily;
  probe.remove();
  return c;
}

const ease = (t) => 1 - (1 - t) ** 3;

/** A colour between two computed colours, such as "rgb(1, 2, 3)". */
function between(a, b, t) {
  if (t >= 1) return b;
  const [p, q] = [a, b].map((c) => (c.match(/[\d.]+/g) || []).map(Number));
  return p.length < 3 || q.length < 3 ? b : `rgb(${[0, 1, 2].map((i) => Math.round(p[i] + (q[i] - p[i]) * t)).join(' ')})`;
}

/** The pins that decide the first view: not the dimmed ones, and not far-away day trips unless there is nothing else. */
const lead = (pins) => {
  const lit = pins.filter((p) => !p.dim);
  const near = lit.filter((p) => !p.skip);
  return near.length ? near : lit.length ? lit : pins;
};

/** Nudge pins that would lie on top of each other apart, so that each one can be read and pressed. Works on [{ x, y, held? }]. */
function spread(list, gap = 25, limit = 15) {
  const home = list.map((p) => [p.x, p.y]);
  for (let turn = 0, moved = true; moved && turn < 12; turn++) {
    moved = false;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i];
        const b = list[j];
        let dx = b.x - a.x;
        let dy = b.y - a.y;
        let d = Math.hypot(dx, dy);
        if (d >= gap - 0.5 || (a.held && b.held)) continue;
        if (d < 0.5) { dx = Math.cos(j * 2.4); dy = Math.sin(j * 2.4); d = 1; } // the same address
        const push = (gap - d) / d / (a.held || b.held ? 1 : 2);
        if (!a.held) { a.x -= dx * push; a.y -= dy * push; }
        if (!b.held) { b.x += dx * push; b.y += dy * push; }
        moved = true;
      }
    }
    list.forEach((p, i) => {
      const [hx, hy] = home[i];
      const far = Math.hypot(p.x - hx, p.y - hy);
      if (far > limit) { p.x = hx + ((p.x - hx) * limit) / far; p.y = hy + ((p.y - hy) * limit) / far; }
    });
  }
}

/** The centre and zoom that show all points inside a box, never closer than 900 m across, or 2.4 km for a single point. */
function viewOf(points, w, h, pad) {
  const list = points.filter((p) => p.lat != null);
  if (!list.length) return null;
  const xs = list.map((p) => X(p.lng));
  const ys = list.map((p) => Y(p.lat));
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const p = Math.min(pad, w / 5, h / 5);
  const closest = w / ((list.length > 1 ? 900 : 2400) / (EARTH * Math.cos(list[0].lat * RAD)));
  const z = Math.min(closest, (w - 2 * p) / Math.max(1e-9, x1 - x0), (h - 2 * p - 16) / Math.max(1e-9, y1 - y0));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 - 8 / z, z };
}

/** A still picture of a map with numbered pins, as a data URL. Always in light colours, for the offline copy. */
export async function mapPicture({ dest, pins, routes = [], w = 760, h = 420, scale = 1.5 }) {
  const levels = dest ? await loadMap(dest) : null;
  const view = viewOf(lead(pins), w, h, 50);
  if (!view) return '';
  const box = document.createElement('div');
  box.style.colorScheme = 'light';
  document.body.appendChild(box);
  const colors = palette(box);
  box.remove();
  const cv = document.createElement('canvas');
  cv.width = w * scale;
  cv.height = h * scale;
  paint({ w, h, dpr: scale, levels, colors, routes, pins, ...view }, cv, { children: [] });
  const g = cv.getContext('2d');
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `600 14px ${colors.font}`;
  const at = pins.map((p) => ({ x: (X(p.lng) - view.cx) * view.z + w / 2, y: (Y(p.lat) - view.cy) * view.z + h / 2 }));
  spread(at, 27);
  for (const [i, p] of pins.entries()) {
    const { x, y } = at[i];
    const r = p.text == null ? 7 : 14;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fillStyle = colors.day[p.color] || p.color;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = '#fff';
    g.stroke();
    if (p.text != null) { g.fillStyle = '#fff'; g.fillText(p.text, x, y + 0.5); }
  }
  return cv.toDataURL('image/jpeg', 0.82);
}

/**
 * props: dest (id of the map file, or null), pins [{ id, lat, lng, text?, icon?, color, name, dim?, sel?, skip? }], routes [{ color, points, dim? }],
 * focus (change this value to fit the pins again), home (what to show while there are no pins), onPin(id), inPage (the page scrolls with one finger on the map, two fingers move the map)
 */
export function MapView({ dest, pins, routes = [], focus, home = null, onPin, inPage = false, class: cls = '', label = 'Map', pad = 46, children }) {
  const box = useRef();
  const canvas = useRef();
  const layer = useRef();
  const me = useRef(null);
  const [hint, setHint] = useState('');
  const [state, setState] = useState('loading');

  if (!me.current) me.current = { cx: 0.5, cy: 0.5, z: 1e6, w: 0, h: 0, levels: null, colors: null, anim: 0, frame: 0, pins: [], routes: [] };
  const m = me.current;
  m.pins = pins;
  m.routes = routes;

  const draw = () => {
    if (m.frame) return;
    m.frame = requestAnimationFrame(() => { m.frame = 0; paint(m, canvas.current, layer.current); });
  };

  /** Show all pins that are lit. */
  const fit = (animate = true) => {
    const lit = lead(m.pins);
    const to = m.w ? viewOf(lit.length || !home ? lit : [home], m.w, m.h, pad) : null;
    if (to) go(to, animate);
  };

  const go = (to, animate) => {
    cancelAnimationFrame(m.anim);
    if (!animate || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      Object.assign(m, to);
      draw();
      return;
    }
    const from = { cx: m.cx, cy: m.cy, z: m.z };
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / 420);
      const e = ease(t);
      m.z = from.z * (to.z / from.z) ** e;
      // Move in step with the zoom so the target glides in instead of swinging past.
      const f = Math.abs(to.z / from.z - 1) < 0.02 ? e : (1 / from.z - 1 / m.z) / (1 / from.z - 1 / to.z);
      m.cx = from.cx + (to.cx - from.cx) * f;
      m.cy = from.cy + (to.cy - from.cy) * f;
      draw();
      if (t < 1) m.anim = requestAnimationFrame(step);
    };
    m.anim = requestAnimationFrame(step);
  };

  const zoomAt = (factor, px = m.w / 2, py = m.h / 2, animate = false) => {
    const lat = Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * m.cy))));
    const max = m.w / (240 / (EARTH * lat));
    const region = m.levels && m.levels[1];
    const min = Math.max(m.w / (900000 / (EARTH * lat)), region ? m.w / ((region.x1 - region.x0) * 1.15) : 0); // no further out than the drawn region
    const z = Math.min(max, Math.max(Math.min(min, m.z), m.z * factor));
    const x = m.cx + (px - m.w / 2) / m.z;
    const y = m.cy + (py - m.h / 2) / m.z;
    go({ z, cx: x - (px - m.w / 2) / z, cy: y - (py - m.h / 2) / z }, animate);
  };

  // Load the map file
  useEffect(() => {
    let on = true;
    m.levels = null;
    setState('loading');
    if (!dest) { setState('plain'); draw(); return undefined; }
    loadMap(dest).then((l) => {
      if (!on) return;
      m.levels = l;
      setState(l ? 'ready' : 'plain');
      draw();
    });
    return () => { on = false; };
  }, [dest]);

  // Size and theme
  useEffect(() => {
    const el = box.current;
    const theme = () => { m.colors = palette(el); draw(); };
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      const first = !m.w;
      const changed = Math.abs(r.width - m.w) > 40 || Math.abs(r.height - m.h) > 80;
      m.w = r.width;
      m.h = r.height;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.current.width = Math.round(m.w * dpr);
      canvas.current.height = Math.round(m.h * dpr);
      m.dpr = dpr;
      if (!m.colors) m.colors = palette(el);
      if (first || (changed && !m.touched)) fit(false);
      draw();
    });
    ro.observe(el);
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', theme);
    const mo = new MutationObserver(theme);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => { ro.disconnect(); mq.removeEventListener('change', theme); mo.disconnect(); cancelAnimationFrame(m.anim); cancelAnimationFrame(m.frame); m.frame = 0; };
  }, []);

  // Fit when asked, and redraw when the pins change
  useEffect(() => {
    m.touched = false;
    fit();
  }, [focus]);
  // A pin that lands outside the picture brings the map along, unless the reader has moved it.
  useEffect(() => {
    if (!m.touched && lead(pins).some((p) => Math.abs(X(p.lng) - m.cx) * m.z > m.w / 2 || Math.abs(Y(p.lat) - m.cy) * m.z > m.h / 2)) fit();
  }, [lead(pins).map((p) => `${p.lat},${p.lng}`).join(' ')]);
  useEffect(draw);

  // Dragging, pinching, wheel
  useEffect(() => {
    const el = box.current;
    const active = new Map();
    let last = null;
    let moved = false;
    const spot = (e) => { const r = el.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    const gather = () => {
      const p = [...active.values()];
      if (!p.length) return null;
      const x = p.reduce((s, a) => s + a.x, 0) / p.length;
      const y = p.reduce((s, a) => s + a.y, 0) / p.length;
      return { x, y, d: p.length > 1 ? Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y) : 0 };
    };
    let hintTimer;
    const say = (text) => { setHint(text); clearTimeout(hintTimer); hintTimer = setTimeout(() => setHint(''), 1500); };
    const down = (e) => {
      if (e.target.closest('.map-ui') || (e.pointerType === 'mouse' && e.button)) return;
      cancelAnimationFrame(m.anim);
      active.set(e.pointerId, spot(e));
      last = gather();
      if (active.size === 1) moved = false;
    };
    const move = (e) => {
      if (!active.has(e.pointerId)) return;
      active.set(e.pointerId, spot(e));
      const g = gather();
      if (inPage && e.pointerType === 'touch' && active.size < 2) return;
      if (!moved && Math.hypot(g.x - last.x, g.y - last.y) < 4 && active.size === 1) return;
      if (!moved) { moved = true; m.touched = true; try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } }
      m.cx -= (g.x - last.x) / m.z;
      m.cy -= (g.y - last.y) / m.z;
      if (g.d && last.d) zoomAt(g.d / last.d, g.x, g.y);
      last = g;
      draw();
    };
    const up = (e) => {
      // The browser takes the finger over when it starts to scroll the page.
      if (e.type === 'pointercancel' && inPage && active.size === 1) say('Use two fingers to move the map');
      active.delete(e.pointerId);
      last = gather();
    };
    const twoFingers = (e) => { if (e.touches.length > 1 && e.cancelable) e.preventDefault(); };
    const click = (e) => { if (moved) { e.stopPropagation(); e.preventDefault(); moved = false; } };
    const wheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) { say('Hold Ctrl or ⌘ while you scroll to zoom'); return; }
      e.preventDefault();
      m.touched = true;
      const p = spot(e);
      zoomAt(Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.006)), p.x, p.y);
    };
    const dbl = (e) => { if (e.target.closest('.map-ui')) return; m.touched = true; const p = spot(e); zoomAt(2, p.x, p.y, true); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('click', click, true);
    el.addEventListener('wheel', wheel, { passive: false });
    el.addEventListener('dblclick', dbl);
    el.addEventListener('touchmove', twoFingers, { passive: false });
    return () => {
      clearTimeout(hintTimer);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('click', click, true);
      el.removeEventListener('wheel', wheel);
      el.removeEventListener('dblclick', dbl);
      el.removeEventListener('touchmove', twoFingers);
    };
  }, [inPage]);

  const refit = () => { m.touched = false; fit(); };
  return html`<div class=${`map ${inPage ? 'in-page' : ''} ${cls}`} ref=${box} role="region" aria-label=${label}>
    <canvas ref=${canvas} aria-hidden="true"></canvas>
    <div class="map-pins" ref=${layer}>
      ${pins.map((p) => html`<button type="button" key=${p.id} class=${`pin ${p.sel ? 'sel' : ''} ${p.dim ? 'dim' : ''} ${p.text != null ? 'num' : ''}`} style=${`--pin:${p.color}`} aria-label=${p.name} title=${p.name} onClick=${() => onPin && onPin(p.id)}>
        ${p.text != null ? p.text : html`<${Icon} name=${p.icon} size=${15} />`}</button>`)}
    </div>
    <div class="map-ui zoom">
      <button type="button" aria-label="Zoom in" onClick=${() => zoomAt(1.8, m.w / 2, m.h / 2, true)}><${Icon} name="plus" /></button>
      <button type="button" aria-label="Zoom out" onClick=${() => zoomAt(1 / 1.8, m.w / 2, m.h / 2, true)}><${Icon} name="minus" /></button>
      <button type="button" aria-label="Show all pins" onClick=${refit}><${Icon} name="target" /></button>
    </div>
    ${hint ? html`<p class="map-hint">${hint}</p>` : null}
    <p class="map-credit map-ui">${state === 'plain' ? 'Simple map without streets' : html`<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>, Overture`}</p>
    ${children}
  </div>`;
}

/* ---------- Painting ---------- */

const WIDTHS = [
  // metres per pixel up to -> width in pixels for r1 r2 r3 r4 r5
  [2, [13, 11, 9, 7, 2.2]], [4, [9, 8, 6.5, 4.6, 1.5]], [8, [7, 5.6, 4.2, 2.6, 1]], [16, [5, 4, 2.6, 1.3, 0]], [32, [3.8, 2.8, 1.5, 0.6, 0]], [70, [2.8, 1.9, 0.8, 0, 0]], [160, [2.2, 1.2, 0, 0, 0]], [420, [1.7, 0.8, 0, 0, 0]], [Infinity, [1.2, 0.5, 0, 0, 0]],
];

function paint(m, cv, pinLayer) {
  if (!cv || !m.w || !m.colors) return;
  const g = cv.getContext('2d');
  const { w, h, z, cx, cy, dpr, colors: C } = m;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.fillStyle = C.land;
  g.fillRect(0, 0, w, h);
  const sx = (x) => (x - cx) * z + w / 2;
  const sy = (y) => (y - cy) * z + h / 2;
  const lat = Math.cos(Math.atan(Math.sinh(Math.PI * (1 - 2 * cy))));
  const mpp = (EARTH * lat) / z; // metres per pixel
  const taken = [];

  if (m.levels) {
    const [city, region] = m.levels;
    const x0 = cx - w / 2 / z, x1 = cx + w / 2 / z, y0 = cy - h / 2 / z, y1 = cy + h / 2 / z;
    const inside = x0 > city.x0 && x1 < city.x1 && y0 > city.y0 && y1 < city.y1;
    const touches = x1 > city.x0 && x0 < city.x1 && y1 > city.y0 && y0 < city.y1;
    const cityFits = touches && (city.x1 - city.x0) * z > w * 0.55;
    // Parks belong to the city level only. They fade as the view outgrows it, so its edge does not show as a green square.
    const share = ((Math.min(x1, city.x1) - Math.max(x0, city.x0)) * (Math.min(y1, city.y1) - Math.max(y0, city.y0))) / ((x1 - x0) * (y1 - y0));
    const t = Math.min(1, Math.max(0, (share - 0.5) / 0.4));
    if (!inside) level(g, m, region, mpp, false, C, dpr);
    if (cityFits) {
      if (!inside) {
        g.setTransform(dpr, 0, 0, dpr, 0, 0); // the region level left its own scale behind
        g.save();
        g.beginPath();
        g.rect(sx(city.x0), sy(city.y0), (city.x1 - city.x0) * z, (city.y1 - city.y0) * z);
        g.clip();
        g.fillStyle = C.land;
        g.fillRect(0, 0, w, h);
      }
      level(g, m, city, mpp, true, { ...C, green: between(C.land, C.green, t), sand: between(C.land, C.sand, t) }, dpr);
      if (!inside) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.restore(); }
    }
  } else {
    grid(g, m, C, mpp);
  }

  // Routes
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.lineCap = g.lineJoin = 'round';
  for (const r of m.routes) {
    g.globalAlpha = r.dim ? 0.3 : 1;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i];
      if (a.lat == null || b.lat == null) continue;
      const ax = sx(X(a.lng)), ay = sy(Y(a.lat)), bx = sx(X(b.lng)), by = sy(Y(b.lat));
      const len = Math.hypot(bx - ax, by - ay);
      if (len < 3) continue;
      const walk = km(a, b) <= 1.35;
      // A slight bow keeps there-and-back legs apart.
      const nx = (-(by - ay) / len) * Math.min(26, len * 0.09);
      const ny = ((bx - ax) / len) * Math.min(26, len * 0.09);
      const line = () => { g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo((ax + bx) / 2 + nx, (ay + by) / 2 + ny, bx, by); g.stroke(); };
      g.setLineDash([]);
      g.strokeStyle = C.halo;
      g.lineWidth = 6;
      line();
      g.setLineDash(walk ? [1, 7] : []);
      g.strokeStyle = C.day[r.color] || r.color;
      g.lineWidth = walk ? 4 : 3;
      line();
    }
  }
  g.setLineDash([]);
  g.globalAlpha = 1;

  // Pins sit in the page, so they can be pressed and read out
  const nodes = pinLayer.children;
  const at = m.pins.map((p) => ({ x: sx(X(p.lng)), y: sy(Y(p.lat)), held: p.sel }));
  spread(at.filter((_, i) => !m.pins[i].dim));
  m.pins.forEach((p, i) => {
    const n = nodes[i];
    if (!n) return;
    const { x, y } = at[i];
    const off = x < -30 || x > w + 30 || y < -30 || y > h + 30;
    n.style.visibility = off ? 'hidden' : '';
    if (!off) { n.style.translate = `${x.toFixed(1)}px ${y.toFixed(1)}px`; taken.push([x - 17, y - 17, x + 17, y + 17]); }
  });

  if (m.levels) labels(g, m, mpp, taken, sx, sy, C);
  scaleBar(g, w, h, mpp, C);
}

function level(g, m, L, mpp, city, C, dpr) {
  const { z, cx, cy, w, h } = m;
  const s = z / L.k;
  const ox = (L.x0 - cx) * z + w / 2;
  const oy = (L.y0 - cy) * z + h / 2;
  g.setTransform(s * dpr, 0, 0, s * dpr, ox * dpr, oy * dpr);
  const vx0 = -ox / s, vy0 = -oy / s, vx1 = (w - ox) / s, vy1 = (h - oy) / s;
  const seen = (key, closed) => chunks(L, key, closed).filter((c) => c.x1 >= vx0 && c.x0 <= vx1 && c.y1 >= vy0 && c.y0 <= vy1);
  const fill = (key, color) => { g.fillStyle = color; for (const c of seen(key, true)) g.fill(c.p, 'evenodd'); };
  const stroke = (key, color, px) => { if (px <= 0) return; g.strokeStyle = color; g.lineWidth = px / s; for (const c of seen(key, false)) g.stroke(c.p); };
  g.lineCap = g.lineJoin = 'round';
  g.setLineDash([]);
  if (city) { fill('green', C.green); fill('sand', C.sand); }
  fill('ice', C.ice);
  stroke('river', C.water, mpp < 6 ? 3.5 : mpp < 30 ? 2 : 1);
  fill('water', C.water);
  const px = WIDTHS.find((x) => mpp <= x[0])[1];
  if (city) {
    if (px[4]) { g.setLineDash(mpp < 4 ? [4 / s, 4 / s] : []); stroke('r5', C.case, px[4]); g.setLineDash([]); }
    if (mpp < 40) { stroke('rail', C.rail, mpp < 6 ? 2.4 : 1.2); }
    if (mpp < 14) { stroke('r4', C.case, px[3] + 1.6); stroke('r3', C.case, px[2] + 1.8); stroke('r2', C.case, px[1] + 2); stroke('r1', C.case, px[0] + 2); }
    stroke('r4', mpp < 14 ? C.road : C.case, px[3]);
    stroke('r3', mpp < 34 ? C.road : C.case, px[2]);
  }
  stroke('r2', mpp < 90 ? C.road : C.case, px[1]);
  if (mpp >= 14) stroke('r1', C.case, px[0] + 1.4);
  stroke('r1', C.main, px[0]);
}

function labels(g, m, mpp, taken, sx, sy, C) {
  const { w, h } = m;
  const [city, region] = m.levels;
  const near = (city.x1 - city.x0) * m.z > w * 0.9;
  const lists = near ? [city.lab] : [region.lab, city.lab];
  const L0 = near ? [city] : [region, city];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  let count = 0;
  lists.forEach((list, li) => {
    const L = L0[li];
    // Where towns are few, as in Lapland, villages show from further out, and a name moves aside for the pins on top of it.
    const wide = !near && li === 0;
    const towns = wide ? list.filter(([x, y, rank]) => { const px = sx(L.x0 + x / L.k), py = sy(L.y0 + y / L.k); return rank <= 2 && px > 0 && px < w && py > 0 && py < h; }).length : 99;
    for (const [x, y, rank, text] of list) {
      if (count > 26) return;
      if (rank >= 3 && mpp > (towns < 5 ? 260 : 26)) continue;
      if (rank >= 5 && mpp > 9) continue;
      if (rank === 2 && mpp > 420) continue;
      const px = sx(L.x0 + x / L.k);
      const py = sy(L.y0 + y / L.k);
      if (px < 10 || px > w - 10 || py < 12 || py > h - 26) continue;
      const size = rank === 1 ? 15 : rank === 2 ? 13.5 : 12.5;
      g.font = `${rank <= 2 ? 600 : 500} ${size}px ${C.font}`;
      const half = g.measureText(text).width / 2 + 5;
      if (px - half < 4 || px + half > w - 4) continue;
      const at = (d) => [px - half, py + d - size * 0.7, px + half, py + d + size * 0.7];
      const free = (b) => !taken.some((t) => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1]);
      const d = (wide ? [0, 28, -28, 44, -44] : [0]).find((o) => free(at(o)));
      if (d === undefined) continue;
      taken.push(at(d));
      g.strokeStyle = C.halo;
      g.lineWidth = 3.5;
      g.strokeText(text, px, py + d);
      g.fillStyle = C.text;
      g.fillText(text, px, py + d);
      count++;
    }
  });
}

function grid(g, m, C, mpp) {
  const step = [250, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000].find((s) => s / mpp > 60) || 200000;
  const px = step / mpp;
  g.strokeStyle = C.grid;
  g.lineWidth = 1;
  g.beginPath();
  const x0 = (((m.w / 2 - m.cx * m.z) % px) + px) % px;
  const y0 = (((m.h / 2 - m.cy * m.z) % px) + px) % px;
  for (let x = x0; x < m.w; x += px) { g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, m.h); }
  for (let y = y0; y < m.h; y += px) { g.moveTo(0, Math.round(y) + 0.5); g.lineTo(m.w, Math.round(y) + 0.5); }
  g.stroke();
}

function scaleBar(g, w, h, mpp, C) {
  const metres = [50, 100, 200, 500, 1000, 2000, 5000, 10000, 20000, 50000, 100000, 200000].find((s) => s / mpp > 54) || 200000;
  const px = metres / mpp;
  const text = metres >= 1000 ? `${metres / 1000} km` : `${metres} m`;
  const x = 14, y = h - 14;
  const path = () => { g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x, y); g.lineTo(x + px, y); g.lineTo(x + px, y - 5); g.stroke(); };
  g.lineJoin = 'miter';
  g.strokeStyle = C.halo; g.lineWidth = 4; path();
  g.strokeStyle = C.text; g.lineWidth = 1.5; path();
  g.font = `500 13px ${C.font}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.lineWidth = 3.5; g.strokeStyle = C.halo; g.strokeText(text, x + 4, y - 8);
  g.fillStyle = C.text; g.fillText(text, x + 4, y - 8);
}
