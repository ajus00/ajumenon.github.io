// Numbers on the part: one button for every finding, beside the place it belongs to, with a thin line in between.
// The 3D view and the flat pattern both use it: they only say where a place is on the screen.
import { esc } from './charts.js';
import { PIN as R, spread } from './pins.js';

const put = (b, x, y) => { b.style.translate = `calc(${x.toFixed(1)}px - 50%) calc(${y.toFixed(1)}px - 50%)`; };
export class Marks {
  constructor(host, onPick) {
    this.items = []; this.sel = null; this.el = document.createElement('div'); this.el.className = 'marks'; this.el.innerHTML = '<svg aria-hidden="true"></svg>'; this.svg = this.el.firstChild; host.append(this.el);
    this.el.addEventListener('click', e => { const b = e.target.closest('.mk[data-id]'); if (b && onPick) onPick(b.dataset.id); });
  }
  // list: { id, n (text on the button), cls, label (for the reader), at (whatever project() understands), tag (a plain name, no line) }
  set(list, sel = null) {
    for (const q of this.items) q.b.remove(); this.sel = sel; this.items = list.map(q => { const b = document.createElement(q.tag ? 'span' : 'button'); b.className = `mk ${q.tag ? 'bendtag' : q.cls || ''}${q.id === sel && !q.tag ? ' on' : ''}`; b.textContent = q.n; if (!q.tag) { b.type = 'button'; b.dataset.id = q.id; b.setAttribute('aria-label', q.label || q.n); b.title = q.label || ''; b.setAttribute('aria-pressed', String(q.id === sel)); } this.el.append(b); return { ...q, b }; });
  }
  // project(at): { x, y } in pixels, or null; mid: the middle of the drawing, away from which the numbers move
  place(project, mid) {
    const w = this.el.clientWidth, h = this.el.clientHeight, L = [], T = []; if (!w || !this.items.length) { this.svg.innerHTML = ''; return; }
    const B = this.cover(), under = (x, y, r) => B.find(b => x > b[0] - r && x < b[2] + r && y > b[1] - r && y < b[3] + r);
    for (const q of this.items) { const p = project(q.at); if (!p || !isFinite(p.x) || p.x < -8 || p.y < -8 || p.x > w + 8 || p.y > h + 8 || under(p.x, p.y, -3)) { q.b.style.visibility = 'hidden'; continue; } q.b.style.visibility = ''; q.p = p; if (q.tag) T.push(q); else L.push(q); }
    if (L.length) spread(L, mid, [R + 4, this.top + R, w - R - 4, h - R - 4], 1, under);
    this.svg.innerHTML = L.map(q => { const dx = q.p.x - q.x, dy = q.p.y - q.y, d = Math.hypot(dx, dy) || 1, on = q.id === this.sel; return `<g class="${q.far ? 'far' : ''}${on ? ' on' : ''}"><line x1="${(q.x + dx / d * R).toFixed(1)}" y1="${(q.y + dy / d * R).toFixed(1)}" x2="${q.p.x.toFixed(1)}" y2="${q.p.y.toFixed(1)}"/><circle cx="${q.p.x.toFixed(1)}" cy="${q.p.y.toFixed(1)}" r="3.5"/></g>`; }).join('');
    for (const q of L) put(q.b, q.x, q.y);
    // plain names step aside where a number stands
    T.forEach((q, i) => {
      q.hw ??= q.b.offsetWidth / 2; const { x, y } = q.p, hit = ([a, b]) => L.some(o => Math.abs(o.x - x - a) < q.hw + R + 4 && Math.abs(o.y - y - b) < R + 16) || T.slice(0, i).some(o => Math.abs(o.x - x - a) < q.hw + o.hw + 4 && Math.abs(o.y - y - b) < 30);
      const at = [[0, 0], [0, -34], [0, 34], [-q.hw - 30, 0], [q.hw + 30, 0], [0, -62], [0, 62]].find(o => !hit(o)) || [0, 0]; q.x = x + at[0]; q.y = y + at[1]; put(q.b, q.x, q.y);
    });
  }
  // far: places that lie behind the part
  dim(test) { let any = false; for (const q of this.items) { if (q.tag) continue; const far = !!test(q.at); if (far !== !!q.far) { q.far = far; q.b.classList.toggle('far', far); any = true; } } return any; }
  // room for the controls above the drawing
  top = 62;
  // the controls that lie over it, as [x0, y0, x1, y1]: no number hides behind them
  cover = () => [];
}
export { esc };
