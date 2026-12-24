// The destination field: type to search our guides, or name any other place.
import { html, useState, useRef, useEffect, Icon, Hero, plain } from './ui.js?v=9d40cc79';
import { get } from './store.js?v=9d40cc79';
import { areasOf } from './match.js?v=9d40cc79';
import { CLAUDE } from './host.js?v=9d40cc79';

export function searchPlaces(q, list) {
  const t = plain(q);
  if (!t) return list;
  const rank = (d) => {
    const n = plain(d.name);
    if (n.startsWith(t)) return 0;
    if (plain(d.country).startsWith(t)) return 1;
    if (t.length > 2 && (d.also || []).some((x) => plain(x).startsWith(t))) return 2;
    if (n.includes(t) || plain(d.country).includes(t)) return 3;
    if (areasOf(d).some((x) => plain(x).startsWith(t))) return 4;
    return 9;
  };
  return list.map((d) => [rank(d), d]).filter(([r]) => r < 9).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
}

/** The one guide that covers exactly this name, such as Iceland for "Reykjavik". A name that fits several, such as Lapland, gives none. */
export const guideFor = (name, list) => {
  const t = plain(name);
  if (t.length < 2) return null;
  const same = list.find((d) => plain(d.name) === t);
  const other = same ? [] : list.filter((d) => (d.also || []).some((x) => plain(x) === t));
  return same || (other.length === 1 ? other[0] : null);
};

/** value: { id, name } for one of ours, { own: 'Tbilisi' } for anywhere else, or null */
export function PlacePicker({ value, onPick, id = 'where', autoFocus = false, error }) {
  const places = get().index || [];
  const [text, setText] = useState(value ? value.name || value.own : '');
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const box = useRef();
  const input = useRef();
  useEffect(() => { setText(value ? value.name || value.own : ''); }, [value && (value.id || value.own)]);
  useEffect(() => { if (autoFocus) input.current.focus(); }, []);
  useEffect(() => { if (error) { input.current.focus(); setOpen(true); } }, [error]);
  useEffect(() => {
    const away = (e) => { if (!box.current.contains(e.target)) setOpen(false); };
    document.addEventListener('pointerdown', away);
    return () => document.removeEventListener('pointerdown', away);
  }, []);
  const same = value && text === (value.name || value.own);
  const found = same ? places : searchPlaces(text, places);
  const exact = !!guideFor(text, found);
  const options = [...found.map((d) => ({ d })), ...(text.trim().length > 1 && !same && !exact ? [{ own: text.trim() }] : [])];
  const pick = (o) => {
    if (!o) return;
    setOpen(false);
    setText(o.d ? o.d.name : o.own);
    onPick(o.d || { own: o.own });
  };
  const key = (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) { setOpen(true); return; }
      const next = (at + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      setAt(next);
      const row = box.current.querySelectorAll('.opt-row')[next];
      if (row) row.scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter' && open) { e.preventDefault(); pick(options[at]); } else if (e.key === 'Escape' && open) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
  };
  return html`<div class="combo" ref=${box}>
    <span class="field-ic"><${Icon} name="search" /></span>
    <input id=${id} ref=${input} type="text" role="combobox" aria-expanded=${String(open)} aria-controls=${`${id}-list`} aria-autocomplete="list" aria-activedescendant=${open && options[at] ? `${id}-${at}` : null} autocomplete="off" spellcheck=${false}
      placeholder="Kiruna, Lisbon, Tokyo…" value=${text} onFocus=${() => { setOpen(true); setAt(0); input.current.select(); }} onClick=${() => setOpen(true)}
      onInput=${(e) => { setText(e.target.value); setOpen(true); setAt(0); if (value) onPick(null); }} onKeyDown=${key} />
    ${open && options.length ? html`<div class="list" id=${`${id}-list`} role="listbox">
      ${options.map((o, i) => html`<button type="button" class="opt-row" role="option" id=${`${id}-${i}`} key=${o.d ? o.d.id : 'own'} tabindex="-1" aria-selected=${String(i === at)} onMouseMove=${() => i !== at && setAt(i)} onClick=${() => pick(o)}>
        ${o.d ? html`<${Hero} dest=${o.d} small /><span><b>${o.d.name}</b><small>${o.d.country}</small></span>` : html`<span class="ph ph-none t-view"><${Icon} name="spark" /></span><span><b>${o.own}</b><small>Not one of our guides. ${CLAUDE ? 'Claude can write one' : 'Start with empty days'}</small></span>`}
      </button>`)}</div>` : null}
  </div>`;
}
