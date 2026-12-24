// A place without a guide: start with empty days and fill them in yourself.
import { html, Icon, Sheet, Stepper } from '../ui.js?v=9d40cc79';
import { today } from '../dates.js?v=9d40cc79';
import { dayWord } from '../create.js?v=9d40cc79';
import { useStore, createTrip, emptyGuide } from '../store.js?v=9d40cc79';
import { guideFor } from '../picker.js?v=9d40cc79';
import { closeSheet, openSheet, go, useTyped } from '../nav.js?v=9d40cc79';

export function AnywhereSheet({ name: asked, days: d0 = 5, start: s0 = null, pace, who, budget, likes = [] }) {
  const [name, setName] = useTyped('any-name', asked || '');
  const [days, setDays] = useTyped('any-days', d0);
  const [start, setStart] = useTyped('any-start', s0 || '');
  const ready = guideFor(name, useStore().index || []);
  const make = () => {
    const called = name.trim() || 'My trip';
    const id = createTrip(emptyGuide(called), { days, start: start || null, pace, who, budget, likes, blank: true, name: called });
    closeSheet();
    go(`trip-${id}`);
  };
  return html`<${Sheet} title="Plan another place" onClose=${closeSheet} foot=${html`<button type="button" class=${`btn ${ready ? 'soft' : ''}`} onClick=${make}><${Icon} name="plus" size=${18} />Start with empty days</button>`}>
    <div class="stack"><div class="form"><label class="full"><span>Where</span><input value=${name} maxlength="60" placeholder="Any city, island or region" onInput=${(e) => setName(e.target.value)} /></label>
        <div class="label"><span>How long</span><${Stepper} label="Number of days" value=${days} min=${1} max=${21} onChange=${setDays} unit=${dayWord} /></div>
        <label><span>First day (optional)</span><input type="date" min=${today()} value=${start} onInput=${(e) => setStart(e.target.value)} /></label></div>
      ${ready ? html`<div class="note row-flex" style="justify-content:space-between"><span>There is a ready-made guide for ${ready.name}, with photos and street maps.</span><button type="button" class="btn small" onClick=${() => { closeSheet(); openSheet('new', { dest: ready, days }); }}>Use it</button></div>`
        : html`<p class="muted">There is no guide for this place yet, so the days start empty. Add a stop with its Google Maps link and it shows on the map, with the travel time to the next one.</p>`}</div><//>`;
}

/** Only the copy inside Claude can ask Claude. */
export const AskSheet = null;
