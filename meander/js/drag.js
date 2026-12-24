// Drag stops within and between days, with a mouse or a finger. The keyboard route is the "Move" choice in each stop's menu.
import { useEffect } from './ui.js?v=9d40cc79';

const EDGE = 110; // px from the top or bottom of the window where the page starts to scroll

/**
 * Watches one container. Rows are .stop[data-id] inside .stops[data-day], and dragging starts on a .grip.
 * onDrop(itemId, dayIndex, index) gets the position in the target list as it was before the drop.
 */
export function useDrag(ref, onDrop) {
  useEffect(() => {
    const root = ref.current;
    if (!root) return undefined;
    let d = null;

    const down = (e) => {
      const grip = e.target.closest('.grip');
      if (!grip || !root.contains(grip) || (e.pointerType === 'mouse' && e.button)) return;
      const row = grip.closest('.stop');
      if (!row) return;
      e.preventDefault();
      const r = row.getBoundingClientRect();
      d = { row, id: row.dataset.id, pointer: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, w: r.width, on: false, frame: 0, target: null };
      grip.setPointerCapture(e.pointerId);
      d.grip = grip;
    };

    const begin = () => {
      d.on = true;
      const g = d.row.cloneNode(true);
      g.className = 'stop ghost';
      g.style.width = `${d.w}px`;
      g.style.setProperty('--day', getComputedStyle(d.row).getPropertyValue('--day'));
      g.setAttribute('aria-hidden', 'true');
      document.body.appendChild(g);
      d.ghost = g;
      d.line = Object.assign(document.createElement('div'), { className: 'drop-line' });
      d.row.classList.add('lift');
      document.documentElement.classList.add('dragging');
      tick();
    };

    const locate = () => {
      const lists = [...root.querySelectorAll('.stops')];
      let best = null;
      for (const l of lists) {
        const r = l.getBoundingClientRect();
        const away = d.y < r.top ? r.top - d.y : d.y > r.bottom ? d.y - r.bottom : 0;
        if (!best || away < best.away) best = { l, away, r };
      }
      if (!best) return null;
      const rows = [...best.l.querySelectorAll(':scope > .stop')];
      let index = rows.length;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i].getBoundingClientRect();
        if (d.y < r.top + r.height / 2) { index = i; break; }
      }
      return { list: best.l, rows, index, day: +best.l.dataset.day };
    };

    const tick = () => {
      if (!d || !d.on) return;
      const h = window.innerHeight;
      const speed = d.y < EDGE ? -((EDGE - d.y) / EDGE) * 16 : d.y > h - EDGE ? ((d.y - (h - EDGE)) / EDGE) * 16 : 0;
      if (speed) window.scrollBy(0, speed);
      d.ghost.style.transform = `translate(${d.x - d.dx}px,${d.y - d.dy}px) rotate(1deg)`;
      const t = locate();
      if (t) {
        root.querySelectorAll('.stops.over').forEach((x) => x !== t.list && x.classList.remove('over'));
        if (!t.rows.length || (t.rows.length === 1 && t.rows[0] === d.row)) t.list.classList.add('over');
        if (t.rows.length) {
          const box = t.list.getBoundingClientRect();
          const y = t.index < t.rows.length ? t.rows[t.index].getBoundingClientRect().top - box.top - 3 : t.rows[t.rows.length - 1].getBoundingClientRect().bottom - box.top - 1;
          d.line.style.top = `${y}px`;
          if (d.line.parentNode !== t.list) t.list.appendChild(d.line);
        } else d.line.remove();
      }
      d.target = t;
      d.frame = requestAnimationFrame(tick);
    };

    const move = (e) => {
      if (!d || e.pointerId !== d.pointer) return;
      d.x = e.clientX;
      d.y = e.clientY;
      if (!d.on && Math.hypot(d.x - d.x0, d.y - d.y0) > 5) begin();
    };

    const finish = (keep) => {
      if (!d) return;
      const was = d;
      d = null;
      cancelAnimationFrame(was.frame);
      if (!was.on) return;
      was.ghost.remove();
      was.line.remove();
      was.row.classList.remove('lift');
      root.querySelectorAll('.stops.over').forEach((x) => x.classList.remove('over'));
      document.documentElement.classList.remove('dragging');
      if (keep && was.target) onDrop(was.id, was.target.day, was.target.index);
    };
    const up = (e) => { if (d && e.pointerId === d.pointer) finish(true); };
    const cancel = (e) => { if (d && e.pointerId === d.pointer) finish(false); };
    const key = (e) => { if (e.key === 'Escape' && d && d.on) { e.preventDefault(); finish(false); } };

    root.addEventListener('pointerdown', down);
    root.addEventListener('pointermove', move);
    root.addEventListener('pointerup', up);
    root.addEventListener('pointercancel', cancel);
    document.addEventListener('keydown', key);
    return () => {
      finish(false);
      root.removeEventListener('pointerdown', down);
      root.removeEventListener('pointermove', move);
      root.removeEventListener('pointerup', up);
      root.removeEventListener('pointercancel', cancel);
      document.removeEventListener('keydown', key);
    };
  }, [onDrop]);
}
