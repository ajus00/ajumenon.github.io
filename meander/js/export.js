// Things you can take with you: a calendar file, an offline copy with maps and photos, plain text and a backup.
import { schedule } from './views/plan.js?v=9d40cc79';
import { mapPicture } from './map.js?v=9d40cc79';
import { minutesIn } from './geo.js?v=9d40cc79';
import { photoFile } from './photos.js?v=9d40cc79';
import { mapsPlace, mapsRoute, money, plural, toast } from './ui.js?v=9d40cc79';
import { fmtDate, fmtRange, clockText, durText, addDays, pad } from './dates.js?v=9d40cc79';

/* ---------- Saving a file ---------- */

const TROUBLE = {
  declined: '',
  rate_limited: 'Another file is still waiting for your answer. Try again in a moment.',
  host_unavailable: 'This app can’t save files. Open the page in a browser to save it.',
};

/** Hand a file to the reader. Inside Claude the page asks the platform to save it; anywhere else it is a normal download. */
export async function saveFile(filename, data, type) {
  if (!window.claude || !window.claude.use) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    return true;
  }
  const files = await window.claude.use('downloads');
  if (!files) { toast('Saving files isn’t available in this view.'); return false; }
  try {
    await files.save({ filename, data });
    toast(`Saved ${filename}`);
    return true;
  } catch (e) {
    const text = TROUBLE[e && e.code] ?? 'The file could not be saved here.';
    if (text) toast(text);
    return false;
  }
}

const fileName = (trip, ext) => `${trip.name.replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'trip'}.${ext}`;

export const saveBackup = (trip) => saveFile(fileName(trip, 'json'), JSON.stringify({ app: 'meander', version: 1, trip }, null, 1), 'application/json');

/* ---------- Plain text ---------- */

const dayName = (d) => `Day ${d.i + 1}${d.date ? `, ${fmtDate(d.date)}` : ''}`;
const noteOf = (r) => r.item.note || '';

export function asText(trip, G) {
  const out = [trip.name, trip.start ? fmtRange(trip.start, trip.days.length) : plural(trip.days.length, 'day')];
  for (const d of schedule(trip, G)) {
    out.push('', `${dayName(d)}: ${d.day.title}`);
    if (d.day.note) out.push(d.day.note);
    d.rows.forEach((r) => {
      out.push(`${clockText(r.at)}  ${r.p.name}${r.p.dur ? ` (${durText(r.p.dur)})` : ''}`);
      if (noteOf(r) && r.item.k !== 'meal') out.push(`       ${noteOf(r)}`);
    });
    if (!d.rows.length) out.push('Nothing planned yet');
  }
  return out.join('\n');
}

/* ---------- Calendar ---------- */

/** UTC milliseconds for a wall-clock time in a time zone. */
function instant(iso, minutes, tz) {
  const [y, m, d] = iso.split('-').map(Number);
  const wall = Date.UTC(y, m - 1, d, 0, minutes);
  let ms = wall;
  for (let i = 0; i < 2; i++) {
    const seen = minutesIn(tz, ms);
    let off = seen - ((((wall / 6e4) % 1440) + 1440) % 1440);
    if (off > 720) off -= 1440;
    if (off < -720) off += 1440;
    ms -= off * 6e4;
  }
  return ms;
}

const ics = (s) => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/[,;]/g, (c) => `\\${c}`);
const compact = (iso) => iso.replace(/-/g, '');

/** Lines longer than 75 bytes continue on the next line after a space. */
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 74) return line;
  const out = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    if (size + n > 73) { out.push(cur); cur = ''; size = 0; }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

export function asCalendar(trip, G) {
  const tz = G && G.tz;
  const at = (iso, min) => {
    if (!tz) return `${compact(addDays(iso, Math.floor(min / 1440)))}T${pad(Math.floor((min % 1440) / 60))}${pad(min % 60)}00`;
    return `${new Date(instant(iso, min, tz)).toISOString().slice(0, 16).replace(/[-:]/g, '')}00Z`;
  };
  /** An open meal such as "Dinner around Chiado" has only a neighbourhood. */
  const where = (r) => [r.item.k === 'meal' ? '' : r.p.name, r.p.area, G && G.name].filter((x, i, all) => x && all.indexOf(x) === i).join(', ');
  const now = `${new Date().toISOString().slice(0, 19).replace(/[-:]/g, '')}Z`;
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Meander//Trip planner//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${ics(trip.name)}`];
  const event = (uid, lines) => out.push('BEGIN:VEVENT', `UID:${uid}@meander`, `DTSTAMP:${now}`, ...lines.filter(Boolean), 'END:VEVENT');
  event(trip.id, [`DTSTART;VALUE=DATE:${compact(trip.start)}`, `DTEND;VALUE=DATE:${compact(addDays(trip.start, trip.days.length))}`, `SUMMARY:${ics(trip.name)}`, 'TRANSP:TRANSPARENT']);
  for (const d of schedule(trip, G)) {
    for (const r of d.rows) {
      event(r.item.id, [
        `DTSTART:${at(d.date, r.at)}`, `DTEND:${at(d.date, r.at + Math.max(15, Math.min(r.p.dur || 60, 1439)))}`, `SUMMARY:${ics(r.p.name)}`,
        where(r) ? `LOCATION:${ics(where(r))}` : null,
        r.p.lat != null ? `GEO:${r.p.lat.toFixed(5)};${r.p.lng.toFixed(5)}` : null,
        noteOf(r) || r.p.tip ? `DESCRIPTION:${ics([noteOf(r), r.p.tip].filter(Boolean).join('\n'))}` : null,
      ]);
    }
  }
  for (const b of trip.bookings || []) {
    if (!b.date) continue;
    const name = b.title || b.kind;
    const info = [b.code ? `Code ${b.code}` : '', b.note].filter(Boolean).join('\n');
    // Flights and trains leave from anywhere, so their time is kept as the clock on the ticket shows it.
    event(b.id, [
      ...(b.time != null ? [`DTSTART:${compact(b.date)}T${pad(Math.floor(b.time / 60))}${pad(b.time % 60)}00`, 'DURATION:PT1H'] : [`DTSTART;VALUE=DATE:${compact(b.date)}`, `DTEND;VALUE=DATE:${compact(b.until && b.until > b.date ? b.until : addDays(b.date, 1))}`]),
      `SUMMARY:${ics(name)}`, info ? `DESCRIPTION:${ics(info)}` : null,
    ]);
  }
  out.push('END:VCALENDAR');
  return `${out.map(fold).join('\r\n')}\r\n`;
}

/* ---------- Offline copy ---------- */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeLink = (u) => (/^https:\/\//i.test(u || '') ? esc(u) : '');

async function thumb(file, w = 320, h = 240) {
  try {
    if (!file) return '';
    const bmp = await createImageBitmap(file);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const k = Math.max(w / bmp.width, h / bmp.height);
    c.getContext('2d').drawImage(bmp, (w - bmp.width * k) / 2, (h - bmp.height * k) / 2, bmp.width * k, bmp.height * k);
    return c.toDataURL('image/jpeg', 0.78);
  } catch {
    return '';
  }
}

const OFFLINE_CSS = `:root{color-scheme:light dark;--bg:light-dark(#fff,#0e1012);--soft:light-dark(#f4f5f7,#191c21);--ink:light-dark(#111216,#f2f3f5);--ink-2:light-dark(#474b53,#b9bec7);--ink-3:light-dark(#60656e,#959aa3);--line:light-dark(#e2e4e8,#2b2f36);--accent:light-dark(#0f766e,#2dd4bf)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:400 17px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif}main{max-width:760px;margin:0 auto;padding:28px 18px 60px}h1{font-size:clamp(2rem,8vw,3rem);line-height:1.08;letter-spacing:-.02em;margin:0}h2{font-size:1.5rem;line-height:1.2;letter-spacing:-.015em;margin:0}h3{font-size:1.125rem;margin:0}p{margin:0}a{color:var(--accent)}img{display:block;max-width:100%;border-radius:16px}
.top{margin-bottom:22px;color:var(--ink-2)}.cover{width:100%;aspect-ratio:2/1;object-fit:cover;margin-bottom:20px}.jump{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 0;padding:0;list-style:none}.jump a{display:inline-flex;align-items:center;min-height:44px;padding:0 16px;border-radius:99px;background:var(--soft);color:var(--ink);text-decoration:none}
section{margin-top:44px}.day p.when{color:var(--ink-3);font-weight:500}.day .note{margin-top:10px;padding:12px 16px;border-radius:12px;background:var(--soft)}.map{margin:16px 0 6px;width:100%}.stop{display:grid;grid-template-columns:60px 1fr 104px;gap:12px;padding:14px 0;border-top:1px solid var(--line);break-inside:avoid}.stop time{font-weight:600;font-variant-numeric:tabular-nums}.stop i{display:grid;place-items:center;width:26px;height:26px;margin-top:4px;border-radius:50%;background:var(--day);color:#fff;font-size:13px;font-weight:600;line-height:1;font-style:normal}.stop p{color:var(--ink-2);font-size:.9375rem}.stop small{color:var(--ink-3);font-size:.875rem}.stop img{width:104px;height:78px;object-fit:cover;border-radius:12px}
.pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.3fr);gap:14px;padding:10px 0;border-top:1px solid var(--line)}.pair span{color:var(--ink-2)}ul.plain{margin:8px 0 0;padding-left:20px}ul.plain li{margin:6px 0}.credits{color:var(--ink-3);font-size:.8125rem}
@media(max-width:460px){.stop{grid-template-columns:54px 1fr}.stop img{grid-column:2}}@media print{body{font-size:12px}main{max-width:none;padding:0}.jump{display:none}section{margin-top:20px}.day{break-inside:auto}.map{max-height:220px;object-fit:cover}}`;

/** One page with everything: plan, maps, photos, bookings, phrases and tips. It opens without internet and prints well. */
export async function asOfflinePage(trip, G, onStep = () => {}) {
  const days = schedule(trip, G);
  const own = !G || G.own;
  let credits = {};
  if (!own) credits = await fetch('data/credits.json').then((r) => r.json()).catch(() => ({}));
  const used = [];
  const cover = !own && G.hero ? await thumb(await fetch(`img/${G.id}/hero.webp`).then((r) => (r.ok ? r.blob() : null)).catch(() => null), 1200, 600) : '';
  if (cover) used.push(`${G.id}/hero`);
  const DAY = ['#2171ca', '#c35118', '#007a60', '#976800', '#bb3d72', '#007c15', '#5f44cb', '#bf2d2e'];
  const parts = [];
  for (const d of days) {
    onStep(`Day ${d.i + 1} of ${days.length}`);
    const color = DAY[d.i] || '#60656e';
    let n = 0;
    const pins = [];
    const rows = [];
    for (const r of d.rows) {
      const meal = r.item.k === 'meal';
      const no = meal ? '' : ++n;
      if (r.p.lat != null) pins.push({ lat: r.p.lat, lng: r.p.lng, text: meal ? null : String(no), color, skip: r.p.type === 'trip' });
      const img = !own && r.item.p && r.p.img ? await thumb(await photoFile(G.id, r.p)) : '';
      if (img) used.push(`${G.id}/${r.p.id}`);
      const facts = [r.p.area, r.p.dur ? durText(r.p.dur) : '', G && r.p.cost ? money(r.p.cost, G.cur) : ''].filter(Boolean).map(esc).join(' · ');
      rows.push(`<div class="stop"><div><time>${clockText(r.at)}</time>${no ? `<i>${no}</i>` : ''}</div><div><h3>${esc(r.p.name)}</h3><small>${facts}</small>${r.p.blurb ? `<p>${esc(r.p.blurb)}</p>` : ''}${noteOf(r) ? `<p>${esc(noteOf(r))}</p>` : ''}${r.p.tip ? `<p><b>Tip:</b> ${esc(r.p.tip)}</p>` : ''}${meal ? '' : `<p><a href="${esc(mapsPlace(r.p, G ? G.name : ''))}">Open in Google Maps</a></p>`}</div>${img ? `<img src="${img}" alt="">` : ''}</div>`);
    }
    const line = [d.c.from, ...d.rows.filter((r) => r.p.lat != null && r.p.type !== 'trip').map((r) => r.p), d.c.to].filter(Boolean);
    const map = pins.length ? await mapPicture({ dest: own ? null : G.id, pins, routes: line.length > 1 ? [{ color, points: line }] : [] }).catch(() => '') : '';
    const route = mapsRoute(line, 'walking');
    parts.push(`<section class="day" id="day${d.i + 1}" style="--day:${color}"><p class="when">${esc(dayName(d))}</p><h2>${esc(d.day.title)}</h2>${d.day.note ? `<p class="note">${esc(d.day.note)}</p>` : ''}${map ? `<img class="map" src="${map}" alt="Map of day ${d.i + 1}">` : ''}${rows.join('') || '<p>Nothing planned yet.</p>'}${route ? `<p><a href="${esc(route)}">Open the day’s route in Google Maps</a></p>` : ''}</section>`);
  }
  onStep('Finishing');
  const pair = (a, b) => `<div class="pair"><b>${esc(a)}</b><span>${b}</span></div>`;
  const book = (trip.bookings || []).map((b) => pair(b.title || b.kind, [b.date ? esc(fmtDate(b.date)) : '', b.time != null ? clockText(b.time) : '', b.code ? `code ${esc(b.code)}` : '', esc(b.note), safeLink(b.link) ? `<a href="${safeLink(b.link)}">Link</a>` : ''].filter(Boolean).join(', '))).join('');
  const know = G && G.know ? [['Emergency', G.know.sos], ['Language', G.know.language], ['Money', G.cur], ['Plugs', G.know.plug], ['Tap water', G.know.water], ['Tipping', G.know.tipping], ['From the airport', G.air], ['Getting around', G.around]].filter((x) => x[1]).map(([a, b]) => pair(a, esc(b))).join('') : '';
  const say = G && G.phrases && G.phrases.length ? G.phrases.map(([en, local, sound]) => pair(en, `${esc(local)}${sound && sound !== local ? `<br><small>${esc(sound)}</small>` : ''}`)).join('') : '';
  const list = (title, id, body) => (body ? `<section id="${id}"><h2>${title}</h2>${body}</section>` : '');
  const seen = [...new Set(used)].map((k) => credits[k] && `${esc(credits[k][4])} by ${esc(credits[k][0])}, ${esc(credits[k][1])}, <a href="${safeLink(credits[k][3])}">source</a>`).filter(Boolean);
  const jump = [...days.map((d) => [`day${d.i + 1}`, `Day ${d.i + 1}`]), book ? ['bookings', 'Bookings'] : null, know ? ['know', 'Good to know'] : null, say ? ['say', 'Phrases'] : null].filter(Boolean);
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(trip.name)}</title><style>${OFFLINE_CSS}</style></head><body><main>
${cover ? `<img class="cover" src="${cover}" alt="">` : ''}<h1>${esc(trip.name)}</h1><p class="top">${esc(trip.start ? fmtRange(trip.start, trip.days.length) : plural(trip.days.length, 'day'))}, ${esc(trip.people.join(', '))}</p>
<ul class="jump">${jump.map(([id, t]) => `<li><a href="#${id}">${t}</a></li>`).join('')}</ul>
${trip.notes ? `<section><h2>Notes</h2><p style="white-space:pre-wrap">${esc(trip.notes)}</p></section>` : ''}
${parts.join('\n')}
${list('Bookings', 'bookings', book)}
${list('Good to know', 'know', know + (G && G.tips && G.tips.length ? `<ul class="plain">${G.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''))}
${list('Phrases', 'say', say)}
<section class="credits"><p>Made with Meander. Hours and prices change, so check before you go.${own ? '' : ' Map: © OpenStreetMap contributors, Overture Maps Foundation.'}</p>${seen.length ? `<p>Photos, cropped and resized: ${seen.join('; ')}.</p>` : ''}</section>
</main></body></html>`;
}

export const names = { calendar: (t) => fileName(t, 'ics'), page: (t) => fileName(t, 'html') };
