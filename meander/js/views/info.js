// Settings, photo and map credits, and a phrase shown large enough to hand over.
import { html, useRef, Icon, Sheet, currencies, toast } from '../ui.js?v=9d40cc79';
import { useStore, setPref, importTrip, storageBlocked } from '../store.js?v=9d40cc79';
import { useCredits } from './place.js?v=9d40cc79';
import { canSpeak, speak } from '../parts.js?v=9d40cc79';
import { closeSheet, closeAll, go } from '../nav.js?v=9d40cc79';
import { CLAUDE } from '../host.js?v=9d40cc79';

export function SettingsSheet() {
  const s = useStore();
  const file = useRef();
  const label = (c) => { try { return `${c}, ${new Intl.DisplayNames(['en'], { type: 'currency' }).of(c)}`; } catch { return c; } };
  const open = async (e) => {
    const f = e.target.files[0];
    e.target.value = '';
    if (!f) return;
    try {
      const x = JSON.parse(await f.text());
      const id = importTrip(x.trip || x);
      closeAll();
      go(`trip-${id}`);
      toast('Opened the backup');
    } catch {
      toast('That file isn’t a trip from this app.');
    }
  };
  const where = s.cloud === 'on' ? 'Your trips are saved to your Claude account and follow you to other devices.' : storageBlocked() ? 'This browser doesn’t let the page save anything. Save a backup before you close it.' : s.cloud === 'error' ? 'Your trips are saved in this browser. The copy in your account couldn’t be updated just now.' : `Your trips are saved in this browser. ${CLAUDE ? 'Open the page in Claude while signed in to keep them in your account.' : 'To open one on another device, send yourself its link or a backup from the Share button.'}`;
  return html`<${Sheet} title="Settings" onClose=${closeSheet}>
    <div class="stack" style="gap:24px"><label><span>Your currency</span><select value=${s.prefs.cur} onChange=${(e) => setPref({ cur: e.target.value })}>${currencies(s.rates).map((c) => html`<option value=${c} key=${c}>${label(c)}</option>`)}</select><span class="hint">Prices show in local money with a rough amount in yours.</span></label>
      <div class="way"><span class="bub"><${Icon} name=${s.cloud === 'on' ? 'check' : 'info'} /></span><div><b>Where your trips are</b><p>${where}</p></div></div>
      <div class="way"><span class="bub"><${Icon} name="upload" /></span><div><b>Open a backup</b><p>Bring in a trip you or a friend saved as a file.</p></div><button type="button" class="btn small soft" onClick=${() => file.current.click()}>Choose file</button><input ref=${file} type="file" accept=".json,application/json" hidden onChange=${open} /></div>
      <p><a class="more" href="#credits" onClick=${closeAll}>Photo and map credits</a></p></div><//>`;
}

/** props: text (local words), say (how it sounds), en, lang */
export function BigText({ text, say, en, lang }) {
  return html`<${Sheet} title=${en} onClose=${closeSheet} foot=${canSpeak ? html`<button type="button" class="btn" onClick=${() => speak(text.split(' / ')[0], lang)}><${Icon} name="speak" size=${18} />Say it</button>` : null}>
    <p class="big-phrase" lang=${lang}>${text}</p>${say && say !== text ? html`<p class="lead" style="text-align:center">${say}</p>` : null}<//>`;
}

export function Credits() {
  const { index } = useStore();
  const all = useCredits();
  const by = {};
  for (const [k, v] of Object.entries(all)) (by[k.split('/')[0]] = by[k.split('/')[0]] || []).push([k, v]);
  return html`<section class="band"><div class="wrap text"><h1>Credits</h1>
    <p class="lead" style="margin-top:16px">Every photo here was shared by its maker under a free licence. Thank you.</p>
    <div class="stack" style="margin:32px 0;gap:14px"><p><b>Photos.</b> From Wikimedia Commons and Flickr, under the Creative Commons licence named with each one. They were cropped, resized and saved again as WebP. The covers marked “enlarged” were small, so a program (Real-ESRGAN) drew them larger and filled in the fine detail.</p>
      <p><b>Maps.</b> © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>, available under the Open Database License, and <a href="https://overturemaps.org" target="_blank" rel="noopener">Overture Maps Foundation</a>. Simplified for this page.</p>
      <p><b>Weather.</b> Monthly averages from the climate tables on Wikipedia, under CC BY-SA 4.0. Rain days for Kiruna and Helsinki are from <a href="https://www.climatestotravel.com" target="_blank" rel="noopener">Climates to Travel</a>, and for Stockholm from <a href="https://www.wetterkontor.de" target="_blank" rel="noopener">WetterKontor</a>.</p>
      <p><b>Exchange rates.</b> Reference rates of 21 December 2026 from the <a href="https://www.banque-france.fr/en/statistics/rates-and-prices/exchange-rates-daily-parities-2026-12-21" target="_blank" rel="noopener">Banque de France</a>.</p>
      <p><b>Software.</b> Preact and htm (MIT and Apache 2.0). The icons are from Lucide (ISC) and the typeface is Inter (SIL Open Font License).</p></div>
    <h2 class="mid" style="margin-bottom:16px">Photo by photo</h2>
    ${(index || []).filter((d) => by[d.id]).map((d) => html`<details key=${d.id}><summary>${d.name} (${by[d.id].length})</summary><ul class="plain-links">${by[d.id].map(([k, c]) => html`<li key=${k}><a href=${c[3]} target="_blank" rel="noopener">${c[4]}</a>, ${c[0]}, ${c[2] ? html`<a href=${c[2]} target="_blank" rel="noopener">${c[1]}</a>` : c[1]}${c[5] ? ', enlarged' : ''}</li>`)}</ul></details>`)}</div></section>`;
}
