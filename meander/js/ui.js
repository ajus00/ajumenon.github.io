// Small building blocks shared by every screen.
import { html, render, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from './vendor/preact-htm.js?v=9d40cc79';
import { ICONS } from './icons.js?v=9d40cc79';
import { photoNow, photoOf, whenNear } from './photos.js?v=9d40cc79';

export { html, render, useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback };

/** The line icons are trusted constants from icons.js, never user text. */
export function Icon({ name, size = 20, class: cls = '', label }) {
  return html`<svg class=${`ic ${cls}`} width=${size} height=${size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"
    role=${label ? 'img' : null} aria-label=${label || null} aria-hidden=${label ? null : 'true'} dangerouslySetInnerHTML=${{ __html: ICONS[name] || ICONS.pin }}></svg>`;
}

export const TYPES = {
  sacred: ['Temples and churches', 'temple'], view: ['View', 'view'], museum: ['Museum', 'museum'], park: ['Park', 'leaf'], area: ['Neighbourhood', 'area'], bar: ['Bar', 'glass'], show: ['Show', 'show'],
  sight: ['Sight', 'camera'], food: ['Food', 'fork'], cafe: ['Café', 'coffee'], trip: ['Day trip', 'compass'], nature: ['Nature', 'leaf'], activity: ['Experience', 'activity'], beach: ['Beach', 'wave'], market: ['Market', 'market'],
  custom: ['Your own', 'pin'],
};
export const typeName = (t) => (TYPES[t] || TYPES.custom)[0];
export const typeIcon = (t) => (TYPES[t] || TYPES.custom)[1];

/** Photo of a place, or a calm tinted tile with its icon when there is no picture. Small ones are for lists. */
export function Photo({ dest, place, alt = '', class: cls = '', eager = false, small = false }) {
  const box = useRef();
  const key = dest && place && place.img ? `${dest}/${place.id}` : '';
  const [late, setLate] = useState({}); // the photo that arrived after the first drawing: { key, src }
  const [bad, setBad] = useState(''); // the key of a photo that could not be shown
  const now = key && bad !== key ? photoNow(dest, place, small) : '';
  const src = now === null && late.key === key ? late.src : now;
  const wait = src === null;
  useEffect(() => {
    if (!wait) return undefined;
    let on = true;
    const load = () => photoOf(dest, place, small).then((x) => on && setLate({ key, src: x }));
    const stop = eager ? load() : whenNear(box.current, load);
    return () => { on = false; if (!eager) stop(); };
  }, [key, wait]);
  if (src === '') return html`<span class=${`ph ph-none t-${(place && place.type) || 'custom'} ${cls}`} aria-hidden="true"><${Icon} name=${typeIcon(place && place.type)} size=${28} /></span>`;
  return html`<span class=${`ph ${cls}`} ref=${box}>${src ? html`<img src=${src} alt=${alt} loading=${eager ? 'eager' : 'lazy'} decoding="async" onError=${() => setBad(key)} />` : null}</span>`;
}

export function Hero({ dest, alt = '', class: cls = '', eager = false, small = false }) {
  const [broken, setBroken] = useState(false);
  useEffect(() => setBroken(false), [dest && dest.id]);
  if (!dest || !dest.hero || broken) return html`<span class=${`ph ph-none t-view ${cls}`} aria-hidden="true"><${Icon} name="globe" size=${36} /></span>`;
  return html`<span class=${`ph ${cls}`}><img src=${`img/${dest.id}/hero${small ? '-s' : ''}.webp`} alt=${alt} loading=${eager ? 'eager' : 'lazy'} decoding="async" fetchpriority=${eager ? 'high' : null} onError=${() => setBroken(true)} /></span>`;
}

export function Seg({ label, value, options, onChange, class: cls = '' }) {
  return html`<div class=${`seg ${cls}`} role="group" aria-label=${label}>
    ${options.map(([v, text]) => html`<button type="button" key=${v} aria-pressed=${String(value === v)} onClick=${() => onChange(v)}>${text}</button>`)}
  </div>`;
}

export function Chip({ on, onClick, icon, children, ...rest }) {
  return html`<button type="button" class="chip" aria-pressed=${String(!!on)} onClick=${onClick} ...${rest}>${icon ? html`<${Icon} name=${icon} size=${17} />` : null}${children}</button>`;
}

export function Stepper({ label, value, min = 1, max = 30, onChange, unit }) {
  return html`<div class="stepper" role="group" aria-label=${label}>
    <button type="button" class="round" aria-label="Fewer" disabled=${value <= min} onClick=${() => onChange(Math.max(min, value - 1))}><${Icon} name="minus" size=${18} /></button>
    <output aria-live="polite"><b class="num">${value}</b> ${unit ? unit(value) : ''}</output>
    <button type="button" class="round" aria-label="More" disabled=${value >= max} onClick=${() => onChange(Math.min(max, value + 1))}><${Icon} name="plus" size=${18} /></button>
  </div>`;
}

/** A dialog: a sheet from the bottom on phones, a centred panel on larger screens. Escape and the backdrop close it. */
export function Sheet({ title, onClose, children, wide = false, foot, bare = false }) {
  const ref = useRef();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current;
    const back = document.activeElement;
    if (!d.open) d.showModal();
    document.documentElement.classList.add('locked');
    const cancel = (e) => { e.preventDefault(); close.current(); };
    d.addEventListener('cancel', cancel);
    return () => {
      d.removeEventListener('cancel', cancel);
      if (d.open) d.close();
      if (!document.querySelector('dialog[open]')) document.documentElement.classList.remove('locked');
      if (back && back.isConnected && back.focus) back.focus({ preventScroll: true });
    };
  }, []);
  return html`<dialog ref=${ref} class=${`sheet ${wide ? 'wide' : ''} ${bare ? 'bare' : ''}`} aria-label=${title} onMouseDown=${(e) => e.target === ref.current && onClose()}>
    <div class="sheet-in">
      <header class="sheet-head"><h2>${title}</h2><button type="button" class="round" aria-label="Close" onClick=${onClose}><${Icon} name="x" /></button></header>
      <div class="sheet-body">${children}</div>
      ${foot ? html`<footer class="sheet-foot">${foot}</footer>` : null}
    </div>
  </dialog>`;
}

/** A small menu anchored to its button. items: [icon, label, action, danger?] or null to skip. */
export function Menu({ label = 'More', items, icon = 'more', class: cls = 'round' }) {
  const [open, setOpen] = useState(false);
  const [side, setSide] = useState('');
  const box = useRef();
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); setOpen(false); box.current.querySelector('button').focus(); }
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const all = [...box.current.querySelectorAll('.menu button')];
        const i = all.indexOf(document.activeElement);
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length].focus();
      }
    };
    document.addEventListener('pointerdown', away);
    box.current.addEventListener('keydown', key);
    const node = box.current;
    const r = box.current.getBoundingClientRect();
    // Open towards the side with room, clear of the bars at the top and bottom.
    const need = items.filter(Boolean).length * 44 + 16;
    const below = window.innerHeight - r.bottom - 76;
    const above = r.top - 116;
    setSide(below >= need || below >= above ? '' : 'up');
    return () => { document.removeEventListener('pointerdown', away); node.removeEventListener('keydown', key); };
  }, [open]);
  return html`<div class="menu-box" ref=${box}>
    <button type="button" class=${cls} aria-label=${label} aria-haspopup="menu" aria-expanded=${String(open)} onClick=${() => setOpen(!open)}><${Icon} name=${icon} /></button>
    ${open ? html`<div class=${`menu ${side}`} role="menu">${items.filter(Boolean).map(([ic, text, act, danger]) => html`<button type="button" role="menuitem" key=${text} class=${danger ? 'danger' : ''} onClick=${() => { setOpen(false); act(); }}><${Icon} name=${ic} size=${18} />${text}</button>`)}</div>` : null}
  </div>`;
}

/** Text that turns into a field when you press it. */
export function EditText({ value, onSave, label, class: cls = '', tag = 'span', max = 80 }) {
  const [on, setOn] = useState(false);
  const input = useRef();
  useEffect(() => { if (on && input.current) { input.current.focus(); input.current.select(); } }, [on]);
  const done = (keep) => {
    const v = input.current ? input.current.value.trim() : '';
    setOn(false);
    if (keep && v && v !== value) onSave(v);
  };
  if (on) return html`<input ref=${input} class=${`edit-text ${cls}`} aria-label=${label} maxlength=${max} defaultValue=${value} onBlur=${() => done(true)} onKeyDown=${(e) => { if (e.key === 'Enter') done(true); if (e.key === 'Escape') { e.stopPropagation(); done(false); } }} />`;
  return html`<${tag} class=${cls}><button type="button" class="as-text" title=${label} onClick=${() => setOn(true)}>${value}<${Icon} name="edit" size=${15} class="pen" /></button></${tag}>`;
}

/* ---------- Money ---------- */

export function convert(amount, from, to, rates) {
  if (amount == null || !rates || !rates[from] || !rates[to]) return null;
  return (amount / rates[from]) * rates[to];
}

export const currencies = (rates) => Object.keys(rates || {}).filter((k) => /^[A-Z]{3}$/.test(k)).sort();

const signOf = (cur) => { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency').value; } catch { return cur; } };

/**
 * Whole numbers for everyday prices, cents only for small amounts.
 * beside: another currency shown close by. When both share a sign, such as Swedish and Norwegian kroner, this amount gets its code: "SEK 190".
 */
export function money(amount, cur, { exact = false, beside = null } = {}) {
  if (amount == null || Number.isNaN(amount)) return '';
  const small = Math.abs(amount) < 10 && Math.abs(amount) % 1 > 0.004;
  const digits = exact || small ? (['JPY', 'KRW', 'IDR', 'ISK', 'HUF'].includes(cur) ? 0 : 2) : 0;
  try {
    return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: beside && beside !== cur && signOf(beside) === signOf(cur) ? 'code' : 'narrowSymbol', minimumFractionDigits: Math.abs(amount) % 1 > 0.004 ? digits : 0, maximumFractionDigits: digits }).format(amount);
  } catch {
    return `${Math.round(amount)} ${cur}`;
  }
}

/** Converted prices are rounded, because they are only a guide. */
export function roughly(amount) {
  if (amount == null) return null;
  const a = Math.abs(amount);
  const step = a >= 10000 ? 500 : a >= 1000 ? 50 : a >= 200 ? 10 : a >= 50 ? 5 : a >= 10 ? 1 : 0.5;
  return Math.round(amount / step) * step;
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const LETTERS = { ø: 'o', æ: 'ae', ð: 'd', þ: 'th', ß: 'ss', ł: 'l', ı: 'i' };
/** For searching: lower case and without accents, so "tromso" finds Tromsø. */
export const plain = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[øæðþßłı]/g, (c) => LETTERS[c]).trim();
/** A temperature below zero gets a real minus sign, not a hyphen. */
export const signed = (n) => String(n).replace('-', '−');

/* ---------- Toasts ---------- */

let show = () => {};
/** toast('Removed Alfama', { undo: fn }) */
export const toast = (text, opts = {}) => show({ text, ...opts, id: Math.random() });

export function Toasts() {
  const [t, setT] = useState(null);
  const timer = useRef();
  const box = useRef();
  show = (x) => {
    clearTimeout(timer.current);
    setT(x);
    timer.current = setTimeout(() => setT(null), x.undo ? 7000 : 3600);
  };
  // The message sits in the top layer, so it also shows above an open dialog.
  useLayoutEffect(() => {
    const b = box.current;
    if (!b.showPopover) return;
    if (b.matches(':popover-open')) b.hidePopover();
    if (t) b.showPopover();
  }, [t && t.id]);
  return html`<div class="toasts" ref=${box} popover="manual" role="status" aria-live="polite">${t ? html`<div class="toast" key=${t.id}><span>${t.text}</span>${t.undo ? html`<button type="button" onClick=${() => { t.undo(); setT(null); }}><${Icon} name="undo" size=${17} />Undo</button>` : null}</div>` : null}</div>`;
}

/** Open Google Maps for a place or a list of stops. Plain links, so they work everywhere. */
export function mapsPlace(p, city) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${p.name} ${city || ''}`.trim())}`;
}
export function mapsRoute(points, mode = 'transit') {
  const at = (p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`;
  const list = points.filter((p) => p.lat != null);
  if (list.length < 2) return null;
  const mid = list.slice(1, -1).slice(0, 9).map(at).join('|');
  // Google Maps only takes stops along the way for driving, walking and cycling.
  const m = mid ? (mode === 'driving' ? 'driving' : 'walking') : mode;
  return `https://www.google.com/maps/dir/?api=1&origin=${at(list[0])}&destination=${at(list[list.length - 1])}${mid ? `&waypoints=${encodeURIComponent(mid)}` : ''}&travelmode=${m}`;
}

export function useStored(key, initial) {
  const [v, setV] = useState(() => {
    try { const s = localStorage.getItem(key); return s == null ? initial : JSON.parse(s); } catch { return initial; }
  });
  const set = (x) => { setV(x); try { localStorage.setItem(key, JSON.stringify(x)); } catch { /* storage may be blocked */ } };
  return [v, set];
}

/** Width of an element, kept up to date. */
export function useWidth(ref) {
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return w;
}

export function useMedia(query) {
  const [on, setOn] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const f = () => setOn(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [query]);
  return on;
}
