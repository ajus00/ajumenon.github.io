// A destination guide: highlights, food, map, seasons and the practical things.
import { html, useState, useEffect, useMemo, Icon, Hero, Seg, money, roughly, convert, plural, signed } from '../ui.js?v=9d40cc79';
import { useStore, useGuide } from '../store.js?v=9d40cc79';
import { bestMonths } from '../match.js?v=9d40cc79';
import { MONTHS, today, monthOf, toISO, addDays, fmtDate, seasonText } from '../dates.js?v=9d40cc79';
import { darkness, moonLit } from '../geo.js?v=9d40cc79';
import { MapView } from '../map.js?v=9d40cc79';
import { typeIcon } from '../ui.js?v=9d40cc79';
import { isFood, inSeason } from '../plan.js?v=9d40cc79';
import { startTrip } from '../create.js?v=9d40cc79';
import { PlaceCard, LocalTime, timeGap, MonthChart, Phrases, Converter } from '../parts.js?v=9d40cc79';
import { openSheet } from '../nav.js?v=9d40cc79';
import { TripCard } from './trips.js?v=9d40cc79';

export const TONES = { food: 'var(--d2)', cafe: 'var(--d2)', bar: 'var(--d2)', market: 'var(--d2)', nature: 'var(--d6)', park: 'var(--d6)', beach: 'var(--d1)', view: 'var(--d1)', museum: 'var(--d7)', show: 'var(--d7)', sacred: 'var(--d4)', activity: 'var(--d5)', trip: 'var(--d5)' };
export const toneOf = (type) => TONES[type] || 'var(--accent-bg)';

const SECTIONS = [['see', 'Highlights'], ['eat', 'Food'], ['map', 'Map'], ['when', 'When to go'], ['know', 'Good to know']];

export function Guide({ id }) {
  const s = useStore();
  const { guide: g, error } = useGuide(id);
  const d = s.index.find((x) => x.id === id);
  const [busy, setBusy] = useState(false);
  if (!d || error) {
    return html`<div class="band"><div class="empty"><${Icon} name="compass" size=${36} /><h1 class="mid">${d ? 'This guide didn’t load' : 'We don’t have that guide'}</h1><p>${d ? 'Check your connection and try again.' : 'Pick one of ours, or let Claude plan any other place.'}</p><a class="btn" href="#explore">See all guides</a></div></div>`;
  }
  const cost = (n) => money(roughly(convert(d.day[n], d.cur, s.prefs.cur, s.rates)), s.prefs.cur, { beside: d.cur });
  const mine = s.trips.filter((t) => t.dest === id);
  const quick = async () => { setBusy(true); await startTrip(d, { days: d.days[1] }); setBusy(false); };
  return html`
    <section class="cover"><${Hero} dest=${d} eager /><div class="wrap" style="width:100%"><p class="country">${d.country}</p><h1>${d.name}</h1><p class="lead">${d.line}.</p>
      <div class="actions"><button type="button" class="btn" disabled=${busy} onClick=${quick}>${busy ? 'Planning…' : `Plan ${plural(d.days[1], 'day')} here`}</button><button type="button" class="btn line" onClick=${() => openSheet('new', { dest: d })}>Choose dates and pace</button></div></div></section>
    <section class="band slim-band"><div class="wrap facts">
      <div class="fact"><b>${bestMonths(d.best)}</b><span>Best months to go</span></div>
      <div class="fact"><b>${d.days[0]} to ${d.days[2]} days</b><span>A good length, ${d.days[1]} is ideal</span></div>
      <div class="fact"><b>${cost(1)} a day</b><span>Comfortable, per person without flights</span></div>
      <div class="fact"><b><${LocalTime} tz=${d.tz} /></b><span>${timeGap(d.tz)}</span></div></div></section>
    ${g ? html`<${Body} g=${g} d=${d} cost=${cost} mine=${mine} />` : html`<div class="loading"><span class="spin" role="status" aria-label="Loading"></span></div>`}`;
}

function SubNav() {
  const [at, setAt] = useState('see');
  useEffect(() => {
    const f = () => {
      let now = 'see';
      for (const [k] of SECTIONS) { const el = document.getElementById(`s-${k}`); if (el && el.getBoundingClientRect().top < 200) now = k; }
      setAt(now);
    };
    addEventListener('scroll', f, { passive: true });
    f();
    return () => removeEventListener('scroll', f);
  }, []);
  const jump = (k) => document.getElementById(`s-${k}`).scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  return html`<nav class="sub-nav" aria-label="In this guide">${SECTIONS.map(([k, name]) => html`<button type="button" key=${k} aria-current=${at === k ? 'true' : null} onClick=${() => jump(k)}>${name}</button>`)}</nav>`;
}

const KINDS = [['all', 'All'], ['must', 'Must-see'], ['do', 'To do'], ['trip', 'Day trips']];
const isDo = (p) => ['activity', 'show', 'beach', 'nature'].includes(p.type);

function Body({ g, d, mine }) {
  const s = useStore();
  const [kind, setKind] = useState('all');
  const [more, setMore] = useState(false);
  const sights = useMemo(() => g.places.filter((p) => !isFood(p)).sort((a, b) => b.must - a.must), [g]);
  const food = useMemo(() => g.places.filter(isFood).sort((a, b) => b.must - a.must), [g]);
  const list = sights.filter((p) => (kind === 'all' ? true : kind === 'must' ? p.must === 3 : kind === 'trip' ? p.type === 'trip' : isDo(p)));
  const shown = more ? list : list.slice(0, 9);
  const [moreFood, setMoreFood] = useState(false);
  return html`<${SubNav} />
    <section class="band" id="s-see"><div class="wrap">
      <div class="split" style="align-items:start"><div><h2>Highlights</h2><p class="lead" style="margin-top:14px">${g.intro}</p></div>
        <div class="card moment"><h3>The moment to plan around</h3><p class="lead">${g.moment}</p></div></div>
      ${mine.length ? html`<div style="margin-top:48px"><h3 style="margin-bottom:16px">Your trips here</h3><div class="trips">${mine.map((t) => html`<${TripCard} key=${t.id} trip=${t} />`)}</div></div>` : null}
      <div style="margin:clamp(36px,5vw,60px) 0 24px"><${Seg} label="Show" value=${kind} options=${KINDS} onChange=${(k) => { setKind(k); setMore(false); }} /></div>
      <div class="places">${shown.map((p) => html`<${PlaceCard} key=${p.id} g=${g} p=${p} />`)}</div>
      ${list.length > shown.length ? html`<p style="margin-top:36px;text-align:center"><button type="button" class="btn soft" onClick=${() => setMore(true)}>Show all ${list.length}</button></p>` : null}
    </div></section>

    <section class="band bg-soft" id="s-eat"><div class="wrap">
      <div class="split-head"><div><h2>What to eat</h2><p>Order these at least once.</p></div></div>
      <ul class="dishes">${g.eat.map(([n, t]) => html`<li key=${n}><b>${n}</b><span>${t}</span></li>`)}</ul>
      <h3 style="margin:clamp(40px,5vw,60px) 0 22px">Where to eat and drink</h3>
      <div class="places">${(moreFood ? food : food.slice(0, 6)).map((p) => html`<${PlaceCard} key=${p.id} g=${g} p=${p} />`)}</div>
      ${food.length > 6 && !moreFood ? html`<p style="margin-top:36px;text-align:center"><button type="button" class="btn soft" onClick=${() => setMoreFood(true)}>Show all ${food.length}</button></p>` : null}
    </div></section>

    <section class="band" id="s-map"><div class="wrap wide"><div class="split-head"><div><h2>Everything on one map</h2><p>Press a pin for details.</p></div></div><${GuideMap} g=${g} /></div></section>

    <section class="band bg-soft" id="s-when"><div class="wrap"><${When} g=${g} /></div></section>
    <section class="band" id="s-know"><div class="wrap"><${Know} g=${g} d=${d} s=${s} /></div></section>
    <section class="band bg-accent"><div class="wrap"><div class="head" style="margin-bottom:0"><h2>Ready for ${g.name}?</h2><p class="lead">Pick your days and get a full plan with places, meals and travel times. Everything in it can be changed.</p>
      <div class="actions"><button type="button" class="btn" onClick=${() => openSheet('new', { dest: d })}>Plan my trip</button></div></div></div></section>`;
}

function GuideMap({ g }) {
  const [show, setShow] = useState('all');
  const [wide, setWide] = useState(false);
  const list = g.places.filter((p) => (show === 'all' ? true : show === 'eat' ? isFood(p) : show === 'must' ? p.must === 3 : !isFood(p)));
  // The first view leaves out far-away day trips, so the streets are readable.
  const pins = list.filter((p) => wide || g.loop || p.type !== 'trip').map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, icon: typeIcon(p.type), color: toneOf(p.type), name: p.name, dim: show === 'all' && p.must === 1 }));
  const trips = !g.loop && g.places.some((p) => p.type === 'trip');
  return html`<div class="row-flex" style="margin-bottom:18px"><${Seg} label="Pins to show" value=${show} options=${[['all', 'All'], ['must', 'Must-see'], ['see', 'See and do'], ['eat', 'Food']]} onChange=${setShow} />
      ${trips ? html`<button type="button" class="chip" aria-pressed=${String(wide)} onClick=${() => setWide(!wide)}><${Icon} name="compass" size=${17} />Day trips too</button>` : null}</div>
    <${MapView} inPage dest=${g.id} pins=${pins} focus=${show + wide} onPin=${(id) => openSheet('place', { dest: g.id, id })} label=${`Map of ${g.name}`} />`;
}

function When({ g }) {
  const now = monthOf(today()) - 1;
  const c = g.climate;
  const words = ['', 'quieter or harder', 'good', 'best'];
  const range = (a) => [Math.min(...a), Math.max(...a)];
  const wet = c && Math.min(...c.lo) < 0 ? ['Rain or snow', 'with rain or snow'] : ['Rainy days', 'with rain'];
  return html`<div class="split" style="align-items:start"><div class="stack" style="gap:22px"><div><h2>When to go</h2><p class="lead" style="margin-top:14px">${g.bestNote}</p></div>
      <div class="months" role="img" aria-label=${`How good each month is: ${g.best.map((b, i) => `${MONTHS[i]} ${words[b]}`).join(', ')}`}>${g.best.map((b, i) => html`<div key=${i} class=${i === now ? 'now' : ''} title=${`${MONTHS[i]}: ${words[b]}`}><i class=${`b${b}`} style=${`height:${[0, 14, 28, 46][b]}px`}></i><span>${MONTHS[i][0]}</span></div>`)}</div>
      <p class="small">Tall bars are the best months. The outlined one is now.</p></div>
    <div class="card"><h3 style="margin-bottom:6px">What’s on</h3><ul class="events">${g.events.map(([m, n, t]) => html`<li key=${n}><time>${m ? MONTHS[m - 1] : 'All year'}</time><div><b>${n}</b><span>${t}</span></div></li>`)}</ul></div></div>
    ${c ? html`<div class="two-col" style="margin-top:clamp(36px,5vw,60px)">
      <${MonthChart} title="Temperature" note="Average daily low to high, °C" high=${c.hi} low=${c.lo} now=${now} say=${(i) => `${signed(c.lo[i])} to ${signed(c.hi[i])} °C`} />
      ${c.rain ? html`<${MonthChart} title=${wet[0]} note="Average number of days in the month" high=${c.rain} now=${now} say=${(i) => `${plural(c.rain[i], 'day')} ${wet[1]}`} />`
        : c.mm ? html`<${MonthChart} title="Rain" note="Average in the month, mm" high=${c.mm} now=${now} say=${(i) => `${c.mm[i]} mm of rain`} />` : null}</div>
      <details style="margin-top:22px"><summary>See the numbers in a table</summary><div class="scroll"><table><thead><tr><th>Month</th><th class="r">High °C</th><th class="r">Low °C</th><th class="r">${c.rain ? (wet[0] === 'Rainy days' ? wet[0] : 'Days with rain or snow') : 'Rain mm'}</th></tr></thead><tbody>${MONTHS.map((m, i) => html`<tr key=${m}><td>${m}</td><td class="r">${signed(c.hi[i])}</td><td class="r">${signed(c.lo[i])}</td><td class="r">${(c.rain || c.mm || [])[i]}</td></tr>`)}</tbody></table></div></details>
      <p class="hint" style="margin-top:12px">Highs run from ${signed(range(c.hi)[0])} to ${signed(range(c.hi)[1])} °C over the year.</p>` : null}
    ${g.aurora ? html`<${Lights} g=${g} now=${now} />` : null}`;
}

/** The next dates with a new moon that fall in a season. */
function newMoons(season, count = 4) {
  const lit = (iso) => moonLit(Date.parse(`${iso}T22:00:00Z`));
  const out = [];
  let iso = today();
  for (let i = 0; i < 400 && out.length < count; i++, iso = addDays(iso, 1)) {
    if (inSeason({ season }, iso) && lit(iso) <= lit(addDays(iso, -1)) && lit(iso) < lit(addDays(iso, 1))) out.push(iso);
  }
  return out;
}

/** What can be known ahead about the northern lights: the dark hours in each month and the nights without a moon. */
function Lights({ g, now }) {
  const year = +today().slice(0, 4);
  const hours = useMemo(() => MONTHS.map((_, i) => {
    const iso = toISO(year, i + 1, 15);
    const night = darkness(g, iso, addDays(iso, 1));
    return night ? Math.round((night.to - night.from) / 60) : 0;
  }), [g]);
  const moons = useMemo(() => newMoons(g.aurora).map((m) => fmtDate(m, { day: 'numeric', month: 'long' })), [g]);
  return html`<div class="card split" style="margin-top:clamp(36px,5vw,60px)">
    <div class="stack" style="gap:14px"><h3>Northern lights</h3>
      <p>They need a dark sky, no clouds and an active sun. Only the dark part is known far ahead: the season here is ${seasonText(g.aurora)}.</p>
      <p class="muted">Clouds and the sun can be forecast a few days ahead at best, so give it several nights. Faint lights show best around a new moon: ${moons.join(', ').replace(/, ([^,]*)$/, ' and $1')}.</p>
      <p class="muted">Pick your dates and every day of your plan shows its dark hours and the moon.</p>
      <p><a class="more" href="https://www.swpc.noaa.gov/products/aurora-30-minute-forecast" target="_blank" rel="noopener">See tonight’s forecast from NOAA</a></p></div>
    <${MonthChart} title="Dark hours" note="Per night, in the middle of the month" high=${hours} now=${now} say=${(i) => (hours[i] ? plural(hours[i], 'dark hour') : 'no real darkness')} /></div>`;
}

const Ticks = ({ list, icon = 'check' }) => html`<ul class="ticks">${list.map((t) => html`<li key=${t}><${Icon} name=${icon} size=${20} /><span>${t}</span></li>`)}</ul>`;

function Know({ g, s }) {
  const names = ['Careful', 'Comfortable', 'Treat yourself'];
  return html`<div class="split-head"><h2>Good to know</h2></div><div class="good">
    ${g.now.length ? html`<article class="card"><h3>New and changed</h3><${Ticks} list=${g.now} icon="info" /></article>` : null}
    <article class="card"><h3>Tips that save time and money</h3><${Ticks} list=${g.tips} icon="bulb" /></article>
    <article class="card"><h3>Arriving and getting around</h3><dl class="pairs long"><div><dt>Arriving</dt><dd>${g.air}</dd></div><div><dt>Getting around</dt><dd>${g.around}</dd></div></dl></article>
    <article class="card"><h3>The practical things</h3><dl class="pairs"><div><dt>Language</dt><dd>${g.know.language}</dd></div><div><dt>Plug</dt><dd>${g.know.plug}</dd></div><div><dt>Tap water</dt><dd>${g.know.water}</dd></div><div><dt>Tipping</dt><dd>${g.know.tipping}</dd></div><div><dt>Emergency</dt><dd>${g.know.sos}</dd></div></dl></article>
    ${g.swap.length ? html`<article class="card"><h3>Skip the queue</h3><ul class="ticks">${g.swap.map(([a, b]) => html`<li key=${a}><${Icon} name="swap" size=${20} /><span><b>${a}?</b> Try ${lower(b)}.</span></li>`)}</ul></article>` : null}
    <article class="card"><h3>Where to stay</h3><dl class="pairs">${g.stay.map(([n, t]) => html`<div key=${n}><dt style="color:var(--ink);font-weight:600">${n}</dt><dd class="muted">${t}</dd></div>`)}</dl></article>
    <article class="card"><h3>What a day costs</h3><dl class="pairs">${g.day.map((v, i) => html`<div key=${i}><dt>${names[i]}</dt><dd><b class="num">${money(v, g.cur)}</b>${g.cur === s.prefs.cur ? '' : html` <span class="muted num">about ${money(roughly(convert(v, g.cur, s.prefs.cur, s.rates)), s.prefs.cur, { beside: g.cur })}</span>`}</dd></div>`)}</dl>
      <p class="hint" style="margin:6px 0 20px">Per person with a shared room, food, transport and tickets. Flights are not included.</p><${Converter} cur=${g.cur} /></article>
    <article class="card"><h3>A few words go a long way</h3><${Phrases} g=${g} /></article>
  </div>
  <p class="small" style="margin-top:28px;max-width:75ch">Checked in December 2026 with ${g.src.map(([n, u], i) => html`${i ? (i === g.src.length - 1 ? ' and ' : ', ') : ''}<a href=${u} target="_blank" rel="noopener">${n}</a>`)}. Prices, hours and entry rules change, so check your government’s travel advice and each place’s own site before you go.</p>`;
}

const KEEP = /^(I\b|[A-Z]{2}|[A-ZÀ-Þ][\p{L}’'-]+ ([A-ZÀ-Þ]|\d))/u;
/** Lower-case the first letter unless the text starts with a name. */
const lower = (t) => (KEEP.test(t) ? t : /^(The|A|An|Any|Go|Take|Walk|Early|Late|Its|One|Two|Free|Small|Smaller|Another)\b/.test(t) ? t[0].toLowerCase() + t.slice(1) : t);
