// Addresses and dialogs. Every screen has a plain hash address, such as #go-lisbon or #trip-abc.
import { useState, useEffect } from './vendor/preact-htm.js?v=9d40cc79';

const read = () => (location.hash || '').replace(/^#/, '') || 'explore';

export function useRoute() {
  const [r, setR] = useState(read);
  useEffect(() => {
    const f = () => setR(read());
    addEventListener('hashchange', f);
    f(); // The address may have changed between the first drawing and now.
    return () => removeEventListener('hashchange', f);
  }, []);
  return r;
}

export function go(hash) {
  closeAll();
  if (read() === hash) scrollTo({ top: 0 });
  else location.hash = hash;
}

let stack = [];
let n = 0;
const listeners = new Set();
const emit = () => listeners.forEach((f) => f(stack));

/** Open a dialog by name. The app decides which component draws it. */
export function openSheet(kind, props = {}) {
  stack = [...stack, { kind, props, key: ++n }];
  emit();
}
export function closeSheet() {
  stack = stack.slice(0, -1);
  emit();
}
export function closeAll() {
  if (!stack.length) return;
  stack = [];
  emit();
}
// Going back, or following a link inside a dialog, leaves the dialog behind.
addEventListener('hashchange', closeAll);

export function useSheets() {
  const [s, setS] = useState(stack);
  useEffect(() => {
    listeners.add(setS);
    setS(stack);
    return () => listeners.delete(setS);
  }, []);
  return s;
}

/* ---------- Half-typed forms ---------- */

// A new version of the page reloads it. The open dialogs and what was typed go along, so nobody has to type it twice.
const typed = {};
let kept = {};

export const keep = () => ({ sheets: stack.map(({ kind, props }) => ({ kind, props })), typed });
export function putBack(d) {
  if (!d) return;
  if (Array.isArray(d.sheets)) stack = d.sheets.map(({ kind, props }) => ({ kind, props: props || {}, key: ++n }));
  kept = { ...d.typed };
}

/** Like useState, for what people type. The key names the field. */
export function useTyped(key, initial) {
  const [v, setV] = useState(() => {
    if (key in kept) {
      const was = kept[key];
      delete kept[key];
      return was;
    }
    return typeof initial === 'function' ? initial() : initial;
  });
  typed[key] = v;
  useEffect(() => () => { delete typed[key]; }, []);
  return [v, setV];
}
