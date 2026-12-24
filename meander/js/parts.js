// Pieces that more than one screen uses: place cards, prices, opening hours, local time, small charts and phrases.
import { html, useState, useEffect, useRef, Icon, Photo, money, roughly, convert, signed, toast, typeName, useWidth } from './ui.js?v=9d40cc79';
import { useStore, isSaved, toggleSaved } from './store.js?v=9d40cc79';
import { clockText, durText, MONTHS, WEEKDAYS } from './dates.js?v=9d40cc79';
import { openSheet } from './nav.js?v=9d40cc79';

/* ---------- Words for a place ---------- */

/** "Free", "¥500" or "€18 (about $21)". */
export function costText(cost, cur, prefs, rates, { short = false } = {}) {
  if (cost == null) return '';
  if (cost === 0) return 'Free';
  const here = money(cost, cur);
  if (short || cur === prefs.cur) return here;
  const home = convert(cost, cur, prefs.cur, rates);
  return home == null ? here : `${here} (about ${money(roughly(home), prefs.cur, { beside: cur })})`;
}

export function hoursText(p) {
  if (!p.hours) return 'Open any time';
  const [a, b] = p.hours;
  if (a <= 0 && b >= 1440) return 'Open all day';
  return `${clockText(a)} to ${b >= 1440 ? (b === 1440 ? 'midnight' : clockText(b)) : clockText(b)}`;
}

export function closedText(p) {
  if (!p.closed || !p.closed.length) return 'No regular closing day';
  const names = [...p.closed].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => `${WEEKDAYS[d]}s`);
  return names.length > 4 ? `Open only on ${WEEKDAYS.map((_, i) => i).filter((i) => !p.closed.includes(i)).map((i) => `${WEEKDAYS[i]}s`).join(' and ')}` : `Closed ${names.join(', ').replace(/, ([^,]*)$/, ' and $1')}`;
}

export const SLOT_NAMES = { m: 'Early morning', b: 'Breakfast', l: 'Lunch', a: 'Afternoon', s: 'Sunset', d: 'Dinner', e: 'Evening' };
export const slotText = (p) => (p.slots && p.slots.length && p.slots.length < 3 ? p.slots.map((s) => SLOT_NAMES[s]).filter(Boolean).join(' or ').toLowerCase().replace(/^./, (c) => c.toUpperCase()) : 'Any time of day');
export const bookText = (p) => (p.book === 2 ? 'Book ahead' : p.book === 1 ? 'Booking helps' : '');

/* ---------- Place cards ---------- */

export function Heart({ dest, place, class: cls = 'round heart' }) {
  useStore();
  const on = isSaved(dest, place.id);
  return html`<button type="button" class=${cls} aria-pressed=${String(on)} aria-label=${on ? `Remove ${place.name} from saved places` : `Save ${place.name}`} onClick=${() => { toggleSaved(dest, place.id); toast(on ? `Removed ${place.name}` : `Saved ${place.name}`); }}><${Icon} name="heart" /></button>`;
}

export function PlaceCard({ g, p }) {
  const { prefs, rates } = useStore();
  const facts = [p.type === 'trip' ? p.area : `${typeName(p.type)} · ${p.area}`, p.dur ? durText(p.dur) : null, costText(p.cost, g.cur, prefs, rates, { short: true })].filter(Boolean);
  return html`<article class="place"><${Photo} dest=${g.id} place=${p} />
    <div class="act"><${Heart} dest=${g.id} place=${p} /></div>
    <div><h3><button type="button" onClick=${() => openSheet('place', { dest: g.id, id: p.id })}>${p.name}</button></h3>
      <p class="sub">${facts.join(' · ')}</p><p class="blurb">${p.blurb}</p>
      ${p.must === 3 || p.book === 2 ? html`<p class="row-flex" style="margin-top:8px;gap:6px">${p.must === 3 ? html`<span class="badge must">Must-see</span>` : null}${p.book === 2 ? html`<span class="badge">Book ahead</span>` : null}</p>` : null}</div></article>`;
}

/* ---------- Time ---------- */

function wall(tz, ms) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(ms)).map((x) => [x.type, +x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}

/** Hours between here and there, such as "9 hours ahead of you". */
export function timeGap(tz) {
  const now = Math.floor(Date.now() / 6e4) * 6e4;
  const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const h = (wall(tz, now) - wall(here, now)) / 36e5;
  if (!h) return 'Same time as you';
  const n = Math.abs(h);
  const whole = Math.floor(n);
  const text = n % 1 ? `${whole ? `${whole} h ` : ''}${Math.round((n % 1) * 60)} min` : `${n} ${n === 1 ? 'hour' : 'hours'}`;
  return `${text} ${h > 0 ? 'ahead of' : 'behind'} you`;
}

export function LocalTime({ tz }) {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 15000); return () => clearInterval(t); }, []);
  return html`<span class="num">${new Intl.DateTimeFormat('en-GB', { timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date())}</span>`;
}

/* ---------- Charts ---------- */

const letter = (i) => MONTHS[i][0];

/** Twelve bars. low: draws a bar from low to high instead of from zero. */
export function MonthChart({ title, note, high, low, unit, say, now }) {
  const box = useRef();
  const w = useWidth(box) || 320;
  const [at, setAt] = useState(null);
  const H = low ? 176 : 150;
  const top = 24;
  const floor = H - (low ? 44 : 26);
  const max = Math.max(...high, 1);
  const min = low ? Math.min(...low) : 0;
  const y = (v) => floor - ((v - min) / Math.max(1, max - min)) * (floor - top);
  const step = w / 12;
  const bw = Math.max(8, Math.min(24, step - 8));
  const shape = (x, y0, y1) => {
    const r = Math.min(4, bw / 2, Math.max(0, (y1 - y0) / 2));
    return low ? `M${x} ${y0 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y1 - r}q0 ${r} ${-r} ${r}h${-(bw - 2 * r)}q${-r} 0 ${-r} ${-r}Z`
      : `M${x} ${y1}V${y0 + r}q0 ${-r} ${r} ${-r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${y1}Z`;
  };
  return html`<figure class="chart" ref=${box}><figcaption><h4>${title}</h4><span class="small">${note}</span></figcaption>
    <svg width=${w} height=${H} viewBox=${`0 0 ${w} ${H}`} role="img" aria-label=${`${title}. ${high.map((v, i) => `${MONTHS[i]} ${say(i)}`).join(', ')}`} onPointerLeave=${() => setAt(null)}>
      ${high.map((v, i) => {
        const x = i * step + (step - bw) / 2;
        const y0 = Math.min(y(v), floor - 2);
        const y1 = low ? Math.max(y(low[i]), y0 + 6) : floor;
        return html`<g key=${i} onPointerEnter=${() => setAt(i)} onPointerDown=${() => setAt(i)}><rect class="hit" x=${i * step} y="0" width=${step} height=${H} />
          <path class=${`bar-shape ${at != null && at !== i ? 'quiet' : ''} ${now === i ? 'now' : ''}`} d=${shape(x, y0, y1)} />
          <text x=${i * step + step / 2} y=${y0 - 7} text-anchor="middle">${signed(v)}</text>
          ${low ? html`<text class="axis" x=${i * step + step / 2} y=${y1 + 16} text-anchor="middle">${signed(low[i])}</text>` : null}
          <text class="axis" x=${i * step + step / 2} y=${H - 5} text-anchor="middle">${step > 38 ? MONTHS[i].slice(0, 3) : letter(i)}</text></g>`;
      })}
    </svg>
    ${at != null ? html`<div class="tip" style=${`left:${Math.min(w - 70, Math.max(70, at * step + step / 2))}px;top:${Math.max(30, 42 + y(high[at]) - 24)}px`}>${MONTHS[at]}: ${say(at)}${unit || ''}</div>` : null}
  </figure>`;
}

/* ---------- Phrases ---------- */

export const canSpeak = 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function';
export function speak(text, lang) {
  const voices = speechSynthesis.getVoices();
  const two = lang.slice(0, 2).toLowerCase();
  const voice = voices.find((v) => v.lang.replace('_', '-').toLowerCase() === lang.toLowerCase()) || voices.find((v) => v.lang.toLowerCase().startsWith(two));
  if (voices.length && !voice) { toast('This device has no voice for that language.'); return; }
  const u = new SpeechSynthesisUtterance(text);
  u.lang = lang;
  if (voice) u.voice = voice;
  u.rate = 0.85;
  speechSynthesis.cancel();
  speechSynthesis.speak(u);
}

export function Phrases({ g }) {
  if (canSpeak) speechSynthesis.getVoices(); // the first call starts loading the list
  return html`<div>${g.phrases.map(([en, local, say]) => html`<div class="phrase" key=${en}>
    <button type="button" class="as-plain" title="Show it large" onClick=${() => openSheet('big', { text: local, say, en, lang: g.lang })}><b lang=${g.lang}>${local}</b><span>${en}${say && say !== local ? ` · ${say}` : ''}</span></button>
    ${canSpeak ? html`<button type="button" class="round" aria-label=${`Hear “${en}”`} onClick=${() => speak(local.split(' / ')[0], g.lang)}><${Icon} name="speak" /></button>` : null}</div>`)}</div>`;
}

/* ---------- Money converter ---------- */

export function Converter({ cur }) {
  const { prefs, rates } = useStore();
  const day = rates && rates.date;
  const home = prefs.cur === cur ? (cur === 'USD' ? 'EUR' : 'USD') : prefs.cur;
  const nice = (x) => { const p = 10 ** Math.floor(Math.log10(x)); return Math.max(1, Math.round(x / p) * p); };
  const [v, setV] = useState(null);
  const base = v == null ? nice(convert(20, 'USD', cur, rates) || 20) : v;
  const [flip, setFlip] = useState(false);
  const [a, b] = flip ? [home, cur] : [cur, home];
  const out = convert(+base || 0, a, b, rates);
  return html`<div class="conv"><label><span>${a}</span><input type="number" min="0" step="any" inputmode="decimal" value=${base} onInput=${(e) => setV(e.target.value)} /></label>
    <button type="button" class="round" aria-label="Convert the other way" onClick=${() => { setV(out == null ? base : Math.round(out * 100) / 100); setFlip(!flip); }}><${Icon} name="swap" /></button>
    <div class="label"><span>${b}</span><output class="conv-out num">${out == null ? '' : money(out, b, { exact: true })}</output></div>
    <p class="hint">Reference rate from ${day ? `${+day.slice(8)} ${MONTHS[+day.slice(5, 7) - 1]} ${day.slice(0, 4)}` : 'this month'}. Your bank’s rate will differ a little.</p></div>`;
}
