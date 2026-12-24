// Starting a trip: the quick bar on the first screen and the fuller "New trip" dialog.
import { html, useState, useEffect, Seg, Chip, Stepper, Sheet, toast, useStored } from './ui.js?v=9d40cc79';
import { useStore, loadGuide, createTrip } from './store.js?v=9d40cc79';
import { LIKES, PACES } from './plan.js?v=9d40cc79';
import { today, addDays, fmtRange } from './dates.js?v=9d40cc79';
import { PlacePicker } from './picker.js?v=9d40cc79';
import { go, openSheet, closeSheet, useTyped } from './nav.js?v=9d40cc79';

export const WHO = [['solo', 'Just me'], ['couple', 'Two of us'], ['family', 'Family'], ['friends', 'Friends']];
export const BUDGETS = [['low', 'Careful'], ['mid', 'Comfortable'], ['high', 'Treat']];
export const dayWord = (n) => (n === 1 ? 'day' : 'days');

/** Load the guide, make the trip and open it. */
export async function startTrip(place, o) {
  try {
    const G = await loadGuide(place.id);
    const id = createTrip(G, o);
    try { if (!o.blank) sessionStorage.setItem('fresh', id); } catch { /* only used for a one-time panel */ }
    go(`trip-${id}`);
    return id;
  } catch {
    toast('The guide didn’t load. Check your connection and try again.');
    return null;
  }
}

export function PlanBar() {
  const [place, setPlace] = useTyped('bar-place', null);
  const [days, setDays] = useTyped('bar-days', 4);
  const [start, setStart] = useTyped('bar-start', '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const choose = (p) => {
    setPlace(p);
    setError('');
    if (p && p.days) setDays(p.days[1]);
  };
  const make = async () => {
    if (!place) { setError('Pick a place first.'); return; }
    if (place.own) { openSheet('anywhere', { name: place.own, days, start: start || null }); return; }
    setBusy(true);
    await startTrip(place, { days, start: start || null });
    setBusy(false);
  };
  return html`<form class="planbar" onSubmit=${(e) => { e.preventDefault(); make(); }}>
    <div class="label wide"><label for="where">Where</label><${PlacePicker} value=${place} onPick=${choose} error=${error} /></div>
    <div class="label"><span>How long</span><${Stepper} label="Number of days" value=${days} min=${1} max=${21} onChange=${setDays} unit=${dayWord} /></div>
    <label><span>First day (optional)</span><input type="date" min=${today()} value=${start} onInput=${(e) => setStart(e.target.value)} /></label>
    <button class="btn" disabled=${busy}>${busy ? 'Planning…' : 'Plan my trip'}</button>
    ${error ? html`<p class="err-line wide" role="alert">${error}</p>` : null}
  </form>`;
}

export function NewTrip({ dest = null, days: d0 = null }) {
  const { saved, index } = useStore();
  const [place, setPlace] = useTyped('new-place', dest);
  const [days, setDays] = useTyped('new-days', d0 || (dest && dest.days ? dest.days[1] : 4));
  const [start, setStart] = useTyped('new-start', '');
  const [taste, setTaste] = useStored('meander-taste', { pace: 'balanced', who: 'couple', budget: 'mid', likes: [] });
  const [blank, setBlank] = useTyped('new-blank', false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (place && place.id && !place.days) setPlace((index || []).find((x) => x.id === place.id) || place); }, []);
  const n = place && place.id ? (saved[place.id] || []).length : 0;
  const set = (patch) => setTaste({ ...taste, ...patch });
  const make = async () => {
    if (!place) { setError('Pick a place first.'); return; }
    if (place.own) { closeSheet(); openSheet('anywhere', { name: place.own, days, start: start || null, ...taste }); return; }
    setBusy(true);
    const id = await startTrip(place, { days, start: start || null, blank, ...taste });
    setBusy(false);
    if (id) closeSheet();
  };
  return html`<${Sheet} title="New trip" onClose=${closeSheet} foot=${html`<button type="button" class="btn" disabled=${busy} onClick=${make}>${blank ? 'Start an empty trip' : busy ? 'Planning…' : 'Plan my trip'}</button>`}>
    <div class="stack" style="gap:22px">
      <div class="label"><label for="new-where">Where</label><${PlacePicker} id="new-where" value=${place} onPick=${(p) => { setPlace(p); setError(''); if (p && p.days) setDays(p.days[1]); }} error=${error} />
        ${error ? html`<span class="err-line" role="alert">${error}</span>` : null}</div>
      <div class="form">
        <div class="label"><span>How long</span><${Stepper} label="Number of days" value=${days} min=${1} max=${21} onChange=${setDays} unit=${dayWord} /></div>
        <label><span>First day (optional)</span><input type="date" min=${today()} value=${start} onInput=${(e) => setStart(e.target.value)} /></label>
      </div>
      <div class="label">Who’s going<${Seg} label="Who’s going" value=${taste.who} options=${WHO} onChange=${(who) => set({ who })} /></div>
      <div class="label">Pace<${Seg} label="Pace" value=${taste.pace} options=${Object.entries(PACES).map(([k, v]) => [k, v.label])} onChange=${(pace) => set({ pace })} /><span class="hint">${PACES[taste.pace].hint}</span></div>
      <div class="label">Budget<${Seg} label="Budget" value=${taste.budget} options=${BUDGETS} onChange=${(budget) => set({ budget })} /></div>
      <div class="label">What you enjoy<div class="chips">${Object.entries(LIKES).map(([k, v]) => html`<${Chip} key=${k} on=${taste.likes.includes(k)} onClick=${() => set({ likes: taste.likes.includes(k) ? taste.likes.filter((x) => x !== k) : [...taste.likes, k] })}>${v}<//>`)}</div></div>
      ${n ? html`<p class="note">Your ${n === 1 ? 'saved place' : `${n} saved places`} here will be planned in first.</p>` : null}
      <label class="row-flex" style="display:flex"><input type="checkbox" checked=${blank} onChange=${(e) => setBlank(e.target.checked)} /><span>Leave the days empty, I’ll fill them myself</span></label>
      ${start ? html`<p class="hint">${fmtRange(start, days)}, home on ${new Intl.DateTimeFormat('en-GB', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${addDays(start, days - 1)}T00:00:00Z`))}</p>` : null}
    </div>
  <//>`;
}
