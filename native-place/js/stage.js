// the stage: always a wide picture. An upright phone or tablet gets the game turned by a quarter; a tall window on a computer gets a wide picture in the middle
export const V = { w: 1, h: 1, turned: false, x: 0, y: 0, W: 0, touch: matchMedia('(pointer:coarse)').matches };
const st = document.getElementById('stage'), H = document.documentElement, subs = []; export const root = () => st; export const onSize = f => { subs.push(f); };
const typing = () => { const a = document.activeElement; return !!a && /INPUT|TEXTAREA/.test(a.tagName) && a.type !== 'range' && a.type !== 'checkbox'; };
export function fit() {
  const W = innerWidth, Hh = innerHeight; if (!W || !Hh) return; if (typing() && V.touch && W === V.W) return;   // a keyboard on the screen is no new shape
  const touch = V.touch || H.classList.contains('touch'), turn = touch && Hh > W * 1.02; let w = turn ? Hh : W, h = turn ? W : Hh, x = 0, y = 0; if (!turn && h > w * .8) { h = Math.round(w * .62); y = Math.round((Hh - h) / 2); }
  Object.assign(V, { w, h, turned: turn, x, y, W }); const s = st.style; s.width = w + 'px'; s.height = h + 'px'; s.transform = turn ? `translate(${W}px,0) rotate(90deg)` : `translate(${x}px,${y}px)`; s.setProperty('--vw', w / 100 + 'px'); s.setProperty('--vh', h / 100 + 'px');
  H.classList.toggle('turned', turn); H.classList.toggle('short', h <= 520); H.classList.toggle('wide', w >= 1100 && h >= 640); H.classList.toggle('narrow', w <= 600); for (const f of subs) f(w, h);
}
export const at = e => V.turned ? [e.clientY, V.W - e.clientX] : [e.clientX - V.x, e.clientY - V.y];         // where a finger is on the stage
let rT = 0; const later = () => { fit(); clearTimeout(rT); rT = setTimeout(fit, 260); }; addEventListener('resize', later); addEventListener('orientationchange', later); if (window.visualViewport) visualViewport.addEventListener('resize', later);
addEventListener('focusout', () => setTimeout(() => { if (!typing()) { scrollTo(0, 0); fit(); } }, 60));
export async function full() {                              // the whole screen, and lying down, where the browser lets a page ask for it
  if (!V.touch || /iPhone|iPad|Macintosh/.test(navigator.userAgent)) return; try { if (!document.fullscreenElement && H.requestFullscreen) await H.requestFullscreen({ navigationUI: 'hide' }); } catch { } try { await screen.orientation.lock('landscape'); } catch { }
}
/* a keyboard that turns with the game: the one of the phone would stand on its side */
let kb = null; const isText = t => t && t.tagName === 'INPUT' && (t.type === 'text' || t.type === 'search'); document.addEventListener('pointerdown', e => { if (isText(e.target)) e.target.setAttribute('inputmode', V.turned ? 'none' : 'text'); }, true);
document.addEventListener('focusin', e => { if (V.turned && isText(e.target)) keys(e.target); });
export function keys(inp) {
  if (kb) kb.remove(); kb = document.createElement('div'); kb.id = 'kb'; const rows = ['QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM']; let cap = !inp.value; const draw = () => { kb.innerHTML = `<div class="in"><div class="v">${inp.value.replace(/[&<]/g, '') || '<i>Write here</i>'}</div>${rows.map((r, i) => `<div>${[...r].map(c => `<button data-c="${cap ? c : c.toLowerCase()}">${cap ? c : c.toLowerCase()}</button>`).join('')}${i === 2 ? '<button data-b class="w" aria-label="Delete">⌫</button>' : ''}</div>`).join('')}<div><button data-c=" " class="s">space</button><button data-ok class="w a">OK</button></div></div>`; }; draw(); st.append(kb);
  kb.onpointerdown = e => { e.preventDefault(); const b = e.target.closest('button'); if (!b) { if (e.target === kb) done(); return; } if (b.dataset.ok != null) return done(); const m = inp.maxLength > 0 ? inp.maxLength : 40; if (b.dataset.b != null) inp.value = inp.value.slice(0, -1); else if (inp.value.length < m) inp.value += b.dataset.c; cap = !inp.value || inp.value.endsWith(' '); inp.dispatchEvent(new Event('input', { bubbles: true })); draw(); };
  const done = () => { if (!kb) return; kb.remove(); kb = null; inp.blur(); inp.dispatchEvent(new Event('change', { bubbles: true })); };
}
fit();
