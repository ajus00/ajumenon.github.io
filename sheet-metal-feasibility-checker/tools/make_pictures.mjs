// Takes the pictures of the project page and the README from the running app, so that they always show what it does now.
//
//   npm install playwright                       once, in any folder above this one
//   node tools/make_pictures.mjs                 all of them
//   node tools/make_pictures.mjs strip die       only these
//
// assets/part-<sample>.webp    the sample parts on a clear ground; assets/pins.json says where their numbers sit
// assets/<name>.jpg            what the app shows, with -phone for narrow screens and -dark for the dark theme
// examples/                    the page to sign and the report of the sample bracket and the list of words, as the app saves them
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { SAMPLES } from '../app/js/panels.js';
import { wordsHtml } from '../app/js/export.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), assets = path.join(root, 'assets'), want = process.argv.slice(2);
let playwright; try { playwright = createRequire(process.env.PLAYWRIGHT || import.meta.url)('playwright'); } catch { console.error('This script needs Playwright: npm install playwright'); process.exit(1); }

// ---------- the app on a local address ----------
const MIME = { html: 'text/html', js: 'text/javascript', json: 'application/json', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', jpg: 'image/jpeg' };
const server = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = path.join(root, u.endsWith('/') ? u + 'index.html' : u); if (!f.startsWith(root) || !fs.existsSync(f)) { r.writeHead(404); r.end(); return; } r.writeHead(200, { 'content-type': MIME[f.split('.').pop()] || 'application/octet-stream' }); r.end(fs.readFileSync(f)); });
await new Promise(done => server.listen(0, '127.0.0.1', done)); const home = `http://127.0.0.1:${server.address().port}`;
const browser = await playwright.chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

// three.js and the typeface come from the copies that tools/build_desktop.py keeps, when they are there
const kept = path.join(root, 'desktop', 'web'), offline = fs.existsSync(path.join(kept, 'lib', 'three.min.js'));
const ready = async page => { await page.waitForFunction(() => { const a = document.querySelector('#answer'); return document.querySelector('#vstatus').hidden && a.children.length && !a.classList.contains('busy'); }, null, { timeout: 60000 }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(400); };
// opens a sample part and takes the steps: a selector is clicked, a function gets the page
async function open(o) {
  const ctx = await browser.newContext({ viewport: { width: o.w, height: o.h }, colorScheme: o.dark ? 'dark' : 'light', deviceScaleFactor: o.scale || 2, reducedMotion: 'reduce', acceptDownloads: true }), page = await ctx.newPage();
  page.on('pageerror', e => { console.error(e); process.exitCode = 1; });
  if (offline) {
    const give = (file, contentType) => ({ body: fs.readFileSync(path.join(kept, file)), contentType, headers: { 'access-control-allow-origin': '*' } });
    await ctx.route(/cdn\.jsdelivr\.net/, r => r.fulfill(give(`lib/${r.request().url().split('/').pop()}`, 'text/javascript')));
    await ctx.route(/fonts\.googleapis\.com/, r => r.fulfill({ contentType: 'text/css', body: "@font-face{font-family:Inter;font-weight:100 900;src:url(https://fonts.gstatic.com/inter.woff2) format('woff2')}" }));
    await ctx.route(/fonts\.gstatic\.com/, r => r.fulfill(give('fonts/inter-latin-opsz-normal.woff2', 'font/woff2')));
  }
  await page.goto(`${home}/app/?sample=${o.sample || 'faulty'}${o.next ? '&next' : ''}`); await ready(page); for (const s of o.steps || []) { if (typeof s === 'string') await page.click(s); else await s(page); await ready(page); } return { ctx, page };
}
const step = v => `[data-act=step][data-v=${v}]`;
// sets some elements of the page side by side, one card for every list
const cards = (...lists) => page => page.evaluate(lists => {
  document.querySelectorAll('#panel details').forEach(d => { d.open = true; }); const out = document.createElement('div'); out.id = 'cards'; out.style.cssText = `position:absolute;z-index:99;left:0;top:0;display:grid;grid-template-columns:repeat(${lists.length},${innerWidth < 640 ? innerWidth : 424}px);gap:20px;align-items:stretch;background:var(--bg-2)`;
  const found = lists.map(L => L.map(q => { if (!q.startsWith('=')) return document.querySelector(q); const h = document.createElement('h3'); h.textContent = q.slice(1); h.style.margin = 0; return h; }));
  for (const list of found) { const c = document.createElement('div'); c.style.cssText = 'display:grid;gap:18px;align-content:start;padding:26px 24px;border-radius:20px;background:var(--surface);box-shadow:0 0 0 1px var(--ring)'; c.append(...list); out.append(c); }
  document.body.append(out);
}, lists);
// takes things out of the picture that would be cut in half
const without = (...L) => page => page.addStyleTag({ content: `${L.join(',')}{visibility:hidden!important}` });
// the part of the page that holds all of these elements
const around = (page, list, pad = 0) => page.evaluate(([L, pad]) => { const B = L.map(q => document.querySelector(q).getBoundingClientRect()), x = Math.max(0, Math.min(...B.map(b => b.left)) - pad), y = Math.min(...B.map(b => b.top)) - pad; return { x: x + scrollX, y: y + scrollY, width: Math.min(innerWidth, Math.max(...B.map(b => b.right)) + pad) - x, height: Math.max(...B.map(b => b.bottom)) - y + pad }; }, [list, pad]);

// ---------- the sample parts on a clear ground ----------
async function part(id) {
  const { ctx, page } = await open({ sample: id, w: 1200, h: 800 });
  const got = await page.evaluate(async () => {
    const { stage } = await import('/app/js/app.js'), v = stage.viewer, size = (w, h) => { v.host.style.cssText = `position:fixed;inset:auto;left:0;top:0;width:${w}px;height:${h}px`; }, pause = () => new Promise(r => setTimeout(r, 300)); v.light = true; v.marks.top = 4;
    const R = v.renderer, cam = v.camera, draw = (w, h) => { R.render(v.scene, cam); const k = document.createElement('canvas'); k.width = w; k.height = h; const g = k.getContext('2d'); g.drawImage(R.domElement, 0, 0, w, h); return [k, g]; };
    // the part fills the picture, whatever its shape: how much of it is covered, in parts of its width and height
    const cover = (w, h) => { const [, g] = draw(w, h), D = g.getImageData(0, 0, w, h).data; let a = w, b = h, c = 0, d = 0; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (D[4 * (y * w + x) + 3] > 40) { a = Math.min(a, x); c = Math.max(c, x + 1); b = Math.min(b, y); d = Math.max(d, y + 1); } return { x: (a + c) / 2 / w - 0.5, y: (b + d) / 2 / h - 0.5, w: (c - a) / w, h: (d - b) / h }; };
    // the numbers keep their size on a phone, so they are placed for two sizes of the picture
    let box; const place = async (w, h) => { size(w, h); v.resize(); cam.zoom = 1; cam.clearViewOffset(); v.fit(); await pause(); const c = cover(w, h); cam.zoom = Math.min(0.86 / c.w, 0.84 / c.h); cam.setViewOffset(w, h, c.x * cam.zoom * w, c.y * cam.zoom * h, w, h); box = [c.w, c.h].map(q => +(q * cam.zoom * 100).toFixed(1)); v.request(); await pause(); const at = (x, y) => [x / w * 100, y / h * 100].map(q => +q.toFixed(1)); return v.marks.items.filter(q => !q.tag && q.p && q.b.style.visibility !== 'hidden').map(q => ({ n: q.n, cls: q.cls, at: at(q.x, q.y), to: at(q.p.x, q.p.y) })); };
    const small = await place(380, 260), wide = await place(760, 520); v.hi = new Set(); v.hiSoft = new Set(); v.paint();
    R.setPixelRatio(2); R.setSize(760, 520, false); return { url: draw(1520, 1040)[0].toDataURL('image/webp', 0.92), wide, small, box };
  });
  fs.writeFileSync(path.join(assets, `part-${id}.webp`), Buffer.from(got.url.split(',')[1], 'base64')); await ctx.close(); console.log(`part-${id}.webp`); return [id, { wide: got.wide, small: got.small, box: got.box }];
}

// ---------- pictures of the app ----------
const finding = [step('findings'), '[data-act=pick]'], apart = [step('die'), '[data-mode=apart]'];
// version 2 in the die of version 1: the change that nobody agreed is lit up, and the amounts are in view
const costs = [page => page.waitForSelector('#panel .stages'), '#panel [data-act=look][data-id^=cmp]', page => page.evaluate(() => { const h = [...document.querySelectorAll('#panel h4')].find(q => q.textContent.startsWith('If a die')); h.id = 'oldDie'; const p = document.querySelector('#panel'); p.scrollTop += h.getBoundingClientRect().top - p.getBoundingClientRect().top - 14; }), '#fitBtn'];
const SHOTS = {
  app: { wide: { w: 1440, h: 900, steps: finding } },
  card: { wide: { w: 1440, h: 900, scale: 5 / 6, steps: finding, light: true } }, // for links and lists of projects, 1200 by 750
  change: { wide: { w: 1180, h: 860, steps: finding, clip: ['#stage', '#panel'] }, phone: { w: 390, h: 1500, steps: [...finding, without('#answer', '.rail', '.top')], clip: ['.find.on'], pad: 10 } },
  metal: { wide: { w: 1440, h: 2400, steps: [step('material'), cards(['=DC01, 2 mm', '#panel .scale', '#panel .figs'], ['=Flow curve', '#ch-flow', '#ct-flow'])], clip: ['#cards'] }, phone: { w: 390, h: 2400, steps: [step('material'), cards(['=DC01, 2 mm', '#panel .scale', '#panel .figs'])], clip: ['#cards'] } },
  price: { wide: { w: 1440, h: 2400, steps: [step('process'), cards(['=Ways of making it', '#panel .picks'], ['=Which way at which volume', '#ch-cost', '=What one part costs', '#panel table'])], clip: ['#cards'] }, phone: { w: 390, h: 2400, steps: [step('process'), cards(['=Ways of making it', '#panel .picks'])], clip: ['#cards'] } },
  strip: { wide: { w: 1612, h: 1000, steps: [step('strip'), without('#stripHint', '.sbar')], clip: ['#stripTitle', '#stripSvg', '#stripLegend'], pad: 20 }, phone: { w: 390, h: 1400, steps: [step('strip'), without('#stripHint', '.sbar', '#answer')], clip: ['#stripTitle', '#stripSvg', '#stripLegend'], pad: 14 } },
  die: { wide: { w: 1612, h: 900, steps: apart, clip: ['#stage'] }, phone: { w: 390, h: 1400, steps: [...apart, without('#answer')], clip: ['#stage'] } },
  next: { wide: { w: 1180, h: 860, next: true, steps: costs, clip: ['#stage', '#panel'] }, phone: { w: 390, h: 1700, next: true, steps: [...costs, without('#answer', '.rail', '.top')], clip: ['#oldDie', '#panel .stages'], pad: 14 } },
};
async function shot([name, form, dark]) {
  const o = SHOTS[name][form], { ctx, page } = await open({ ...o, dark }), file = path.join(assets, `${name}${form === 'phone' ? '-phone' : ''}${dark ? '-dark' : ''}.jpg`);
  await page.mouse.move(0, 0); await page.screenshot({ path: file, type: 'jpeg', quality: 82, ...(o.clip ? { clip: await around(page, o.clip, o.pad), fullPage: true } : {}) }); await ctx.close(); console.log(path.basename(file), `${(fs.statSync(file).size / 1024).toFixed(0)} KB`);
}

// ---------- the two pages that the app saves ----------
async function examples() {
  const dir = path.join(root, 'examples'); fs.mkdirSync(dir, { recursive: true }); const { ctx, page } = await open({ w: 1440, h: 900, steps: [step('findings'), '[data-act=fixall]', step('meeting')] });
  for (const kind of ['sign', 'report']) { const [d] = await Promise.all([page.waitForEvent('download'), page.click(`[data-act=save][data-v=${kind}]`)]); await d.saveAs(path.join(dir, d.suggestedFilename())); console.log(`examples/${d.suggestedFilename()}`); }
  fs.writeFileSync(path.join(dir, 'press-shop-words.html'), wordsHtml()); console.log('examples/press-shop-words.html');
  // the page to sign, as it comes out of the printer
  const paper = await ctx.newPage(); await paper.setViewportSize({ width: 794, height: 1123 }); await paper.emulateMedia({ media: 'print', colorScheme: 'light' }); await paper.goto(`${home}/examples/faulty-page-to-sign.html`); await paper.addStyleTag({ content: 'html{background:#fff}body{width:auto!important;margin:0!important;padding:46px 46px 0!important}' }); await paper.evaluate(() => document.fonts.ready); await paper.screenshot({ path: path.join(assets, 'sign.jpg'), type: 'jpeg', quality: 84 }); await ctx.close(); console.log('sign.jpg');
}

// ---------- three at a time ----------
const is = n => !want.length || want.includes(n), jobs = []; let pins = null;
if (is('parts')) { pins = {}; for (const { id } of SAMPLES) jobs.push(async () => { const [k, v] = await part(id); pins[k] = v; }); }
for (const [name, forms] of Object.entries(SHOTS)) if (is(name)) for (const form of Object.keys(forms)) for (const dark of forms[form].light ? [false] : [false, true]) jobs.push(() => shot([name, form, dark]));
if (is('examples')) jobs.push(examples);
await Promise.all([1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));
if (pins) fs.writeFileSync(path.join(assets, 'pins.json'), JSON.stringify(Object.fromEntries(SAMPLES.map(s => [s.id, pins[s.id]]))) + '\n');
await browser.close(); server.close();
