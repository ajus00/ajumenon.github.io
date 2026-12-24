// First screen: plan bar, your trips, all destinations, a matcher and a way to go anywhere.
import { html, useState, useMemo, Icon, Hero, Chip, Sheet, money, roughly, convert, plural, useStored } from '../ui.js?v=9d40cc79';
import { useStore } from '../store.js?v=9d40cc79';
import { MONTHS, today, monthOf } from '../dates.js?v=9d40cc79';
import { PlanBar, startTrip } from '../create.js?v=9d40cc79';
import { searchPlaces } from '../picker.js?v=9d40cc79';
import { match, bestMonths, inBudget, dayBudgets, areasOf, AREAS, VIBES } from '../match.js?v=9d40cc79';
import { TripCard } from './trips.js?v=9d40cc79';
import { openSheet, closeSheet, go, useTyped } from '../nav.js?v=9d40cc79';
import { CLAUDE } from '../host.js?v=9d40cc79';

const dayCost = (d, s) => money(roughly(convert(d.day[1], d.cur, s.prefs.cur, s.rates)), s.prefs.cur);

export function DestCard({ d, s, tag }) {
  return html`<a class="dest" href=${`#go-${d.id}`}><${Hero} dest=${d} small />${tag ? html`<span class="tag">${tag}</span>` : null}
    <div class="txt"><h3>${d.name}</h3><p class="line">${d.line}</p><div class="meta"><span>${bestMonths(d.best)}</span><span>${dayCost(d, s)} a day</span></div></div></a>`;
}

/** A different opening picture every day, from places that are good to visit about now. */
function feature(list) {
  const t = today();
  const m = monthOf(t) - 1;
  const wide = list.filter((d) => d.hero);
  const pool = wide.filter((d) => Math.max(d.best[m], d.best[(m + 1) % 12], d.best[(m + 2) % 12]) === 3);
  const use = pool.length ? pool : wide;
  return use.length ? use[Math.floor(Date.parse(t) / 864e5) % use.length] : null;
}

export function Explore() {
  const s = useStore();
  const [q, setQ] = useTyped('find', '');
  const [area, setArea] = useTyped('find-area', 'any');
  const [vibe, setVibe] = useTyped('find-taste', null);
  const [month, setMonth] = useTyped('find-month', 'any');
  const [budget, setBudget] = useTyped('find-budget', 'any');
  const all = s.index || [];
  const f = useMemo(() => feature(all), [all]);
  const found = useMemo(() => {
    let l = searchPlaces(q, all);
    if (area !== 'any') l = l.filter((d) => areasOf(d).includes(area));
    if (vibe) {
      const strong = l.filter((d) => d.vibe[vibe] === 3);
      l = strong.length > 5 ? strong : l.filter((d) => d.vibe[vibe] >= 2).sort((a, b) => b.vibe[vibe] - a.vibe[vibe]);
    }
    if (month !== 'any') l = l.filter((d) => d.best[+month] >= 2).sort((a, b) => b.best[+month] - a.best[+month]);
    if (budget !== 'any') l = l.filter((d) => inBudget(d, budget, s.rates));
    return l;
  }, [q, area, vibe, month, budget, all]);
  const clear = () => { setQ(''); setArea('any'); setVibe(null); setMonth('any'); setBudget('any'); };
  const mine = [...s.trips, ...s.shared];
  return html`
    <section class="open"><${Hero} dest=${f} eager />
      ${f ? html`<a class="where" href=${`#go-${f.id}`}><${Icon} name="pin" size=${16} />${f.name}, ${f.country}</a>` : null}
      <div class="wrap"><h1>Where to next?</h1><p class="lead">Choose a place and a number of days. You get a full plan to make your own.</p><${PlanBar} /></div>
    </section>
    ${mine.length ? html`<section class="band"><div class="wrap"><div class="split-head"><h2>Your trips</h2>${mine.length > 3 ? html`<a class="more" href="#trips">All ${mine.length} trips</a>` : null}</div>
      <div class="trips">${mine.slice(0, 3).map((t) => html`<${TripCard} key=${t.id} trip=${t} />`)}</div></div></section>` : null}
    <section class=${`band ${mine.length ? 'bg-soft' : ''}`} id="places"><div class="wrap">
      <div class="split-head"><div><h2>Find a place you’ll love</h2><p>${plural(all.length, 'guide')} with must-sees, food, maps and honest tips.</p></div>
        <button type="button" class="btn soft" onClick=${() => openSheet('surprise')}><${Icon} name="dice" />Surprise me</button></div>
      <div class="filters">
        <div class="picks"><div class="search"><${Icon} name="search" /><input type="search" aria-label="Search destinations" placeholder="Search a city or country" value=${q} onInput=${(e) => setQ(e.target.value)} /></div>
          <select aria-label="Part of the world" value=${area} onChange=${(e) => setArea(e.target.value)}><option value="any">Anywhere</option>${AREAS.filter((a) => all.some((d) => areasOf(d).includes(a))).map((a) => html`<option value=${a}>${a}</option>`)}</select>
          <select aria-label="Month of travel" value=${month} onChange=${(e) => setMonth(e.target.value)}><option value="any">Any month</option>${MONTHS.map((m, i) => html`<option value=${String(i)}>${m}</option>`)}</select>
          <select aria-label="Budget per person" value=${budget} onChange=${(e) => setBudget(e.target.value)}>${dayBudgets(s.prefs.cur, s.rates).map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select></div>
        <div class="chips scrolls">${Object.entries(VIBES).filter(([k]) => k !== 'shop').map(([k, v]) => html`<${Chip} key=${k} on=${vibe === k} onClick=${() => setVibe(vibe === k ? null : k)}>${v}<//>`)}</div>
      </div>
      ${found.length ? html`<div class="dests">${found.map((d) => html`<${DestCard} key=${d.id} d=${d} s=${s} tag=${month !== 'any' && d.best[+month] === 3 ? `Best in ${MONTHS[+month]}` : null} />`)}</div>`
        : s.index ? html`<div class="empty"><${Icon} name="compass" size=${36} /><h2>No guide matches</h2><p>${q.trim().length > 1 ? `We have no guide for “${q.trim()}”, but ${CLAUDE ? 'Claude can plan it' : 'you can plan it yourself'}.` : 'Try fewer filters.'}</p>
          <div class="row-flex">${q.trim().length > 1 ? html`<button type="button" class="btn" onClick=${() => openSheet('anywhere', { name: q.trim() })}>Plan ${q.trim()}</button>` : null}<button type="button" class="btn soft" onClick=${clear}>Clear filters</button></div></div>` : null}
    </div></section>
    <${Matcher} />
    <section class="band"><div class="wrap split"><div class="stack"><h2>Going somewhere else?</h2><p class="lead">${CLAUDE ? 'Name any place on earth. Claude writes a small guide for it and plans your days the same way.' : 'Name any place on earth and start with empty days. Add your own stops, and keep the map, bookings and budget in one place.'}</p>
      <div class="actions"><button type="button" class="btn" onClick=${() => openSheet('anywhere', {})}>Plan another place</button></div></div>
      <${Collage} list=${all} /></div></section>`;
}

function Collage({ list }) {
  const pics = ['iceland', 'marrakech', 'cusco', 'bali'].map((id) => list.find((d) => d.id === id)).filter(Boolean);
  return html`<div aria-hidden="true" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;align-items:end">${pics.map((d, i) => html`<${Hero} dest=${d} small class="tall" key=${d.id} />`)}
    <style>.tall{height:clamp(150px,24vw,300px);border-radius:22px}.tall:nth-child(odd){margin-bottom:34px}</style></div>`;
}

/** Four questions, live answers. */
function Matcher() {
  const s = useStore();
  const now = monthOf(today()) - 1;
  const [a, setA] = useStored('meander-match', { month: (now + 3) % 12, likes: ['food', 'culture'], budget: 'any' });
  const top = useMemo(() => (s.index || []).map((d) => match(d, a, s.rates, s.prefs.cur)).sort((x, y) => y.score - x.score).slice(0, 3), [a, s.index, s.prefs.cur]);
  const flip = (k) => setA({ ...a, likes: a.likes.includes(k) ? a.likes.filter((x) => x !== k) : [...a.likes, k] });
  return html`<section class="band bg-aurora"><div class="wrap match"><div class="stack" style="gap:22px"><h2>Not sure where?</h2><p class="muted">Tell us when and what you enjoy. The three best fits show up right away.</p>
      <label><span>When</span><select value=${String(a.month)} onChange=${(e) => setA({ ...a, month: +e.target.value })}>${MONTHS.map((m, i) => html`<option value=${String(i)}>${m}</option>`)}</select></label>
      <div class="label">What you enjoy<div class="chips">${Object.entries(VIBES).map(([k, v]) => html`<${Chip} key=${k} on=${a.likes.includes(k)} onClick=${() => flip(k)}>${v}<//>`)}</div></div>
      <label><span>Budget per person</span><select value=${a.budget} onChange=${(e) => setA({ ...a, budget: e.target.value })}>${dayBudgets(s.prefs.cur, s.rates).map(([v, t]) => html`<option value=${v}>${t}</option>`)}</select></label></div>
    <div class="res" aria-live="polite">${top.map(({ d, reasons }) => html`<article class="res-card" key=${d.id}><${Hero} dest=${d} small /><div><h3><a href=${`#go-${d.id}`}>${d.name}</a></h3><ul>${reasons.map((r) => html`<li key=${r}>${r}</li>`)}</ul></div></article>`)}</div></div></section>`;
}

export function Surprise() {
  const s = useStore();
  const m = monthOf(today()) - 1;
  const draw = (not) => {
    const pool = (s.index || []).filter((d) => d.id !== not).flatMap((d) => Array(1 + Math.max(d.best[(m + 1) % 12], d.best[(m + 2) % 12])).fill(d));
    return pool[Math.floor(Math.random() * pool.length)];
  };
  const [d, setD] = useState(() => draw());
  const [busy, setBusy] = useState(false);
  if (!d) return null;
  return html`<${Sheet} title=${`How about ${d.name}?`} onClose=${closeSheet} foot=${html`<button type="button" class="btn soft" onClick=${() => setD(draw(d.id))}><${Icon} name="dice" />Another</button><a class="btn soft" href=${`#go-${d.id}`} onClick=${(e) => { e.preventDefault(); go(`go-${d.id}`); }}>Guide</a><button type="button" class="btn" disabled=${busy} onClick=${async () => { setBusy(true); await startTrip(d, { days: d.days[1] }); setBusy(false); }}>Plan ${plural(d.days[1], 'day')}</button>`}>
    <div class="lead-ph" key=${d.id}><${Hero} dest=${d} alt=${`${d.name}, ${d.country}`} eager /></div>
    <p class="lead">${d.line}.</p>
    <div class="quick"><div><b>${bestMonths(d.best)}</b><span>Best time</span></div><div><b>${d.days[0]} to ${d.days[2]} days</b><span>Good length</span></div><div><b>${dayCost(d, s)}</b><span>A comfortable day, per person</span></div></div>
  <//>`;
}

