// keeping the game: on this device, and in your own private part of the page's storage when you are signed in.
// A second document there, 'home', can hold the plan of your own house. Nobody else's game can read either of them.
const KEY = 'naadu-1'; let db = null, uid = null, sent = 0, busy = false, last = null, timer = 0; export let own = null; try { own = JSON.parse(localStorage.getItem('naadu-home') || 'null'); } catch { } export const st = { cloud: false, memory: false, err: '' };
export function read() { try { const d = JSON.parse(localStorage.getItem(KEY) || 'null'); return d && d.v === 1 && d.n && d.done ? d : null; } catch { st.memory = true; return null; } }
// does this browser keep anything for the page? Some do not: private windows, storage that is switched off
export const keeps = (() => { try { const k = 'naadu-t'; localStorage.setItem(k, '1'); const ok = localStorage.getItem(k) === '1'; localStorage.removeItem(k); return ok; } catch { return false; } })();
let mem = null; export function write(s) { s.t = Date.now(); mem = s; const j = JSON.stringify(s); try { localStorage.setItem(KEY, j); st.memory = false; } catch { st.memory = true; } last = [j, s.t, s.name || '', s.day]; push(); }
// to your account: one at a time, and always the newest game
async function push() { if (!db || !last || busy) return; clearTimeout(timer); timer = 0; const a = last; if (a[1] === sent) return; busy = true; try { await db.collection('data/users/' + uid).doc('game').set({ v: 1, t: a[1], name: a[2], day: a[3], json: a[0] }); sent = a[1]; st.err = ''; } catch (e) { st.err = e && e.code === 'quota_exceeded' ? 'Your storage is full. The game is kept on this device.' : 'Your account cannot be reached. The game is kept on this device.'; } busy = false; if (last !== a) timer = setTimeout(push, 4000); }
// before the page loads again: wait until the newest game has reached your account. True when the game is kept somewhere
export async function flush(ms = 5000) { const t0 = Date.now(); let tries = 0; while (db && last && last[1] !== sent && Date.now() - t0 < ms) { if (!busy) { if (tries++ > 1) break; push(); } await new Promise(r => setTimeout(r, 70)); } return keeps || !!(db && last && last[1] === sent); }
export const safe = () => keeps || !!db;
// the land the address asks for: #drive-jkp is the driving practice in a town, #sweden-jkp the story there, #kerala the first screen
export function route() { let h = ''; try { h = decodeURIComponent(location.hash.slice(1)); } catch { } const m = /^(drive|sweden)-(jkp|gbg|sto)$/.exec(h); return m ? { k: m[1], id: m[2] } : h === 'kerala' ? { k: 'kerala' } : null; }
// to another land: the page loads again. The newest game goes to your account first, and the address says where to,
// so the journey also works where the browser keeps nothing
export let hopping = false; export async function hop(tag) { if (hopping) return; hopping = true; await flush(); try { if (location.hash.slice(1) !== tag) location.hash = tag; } catch { } location.reload(); }
export async function cloud() { // the newer one of the two saves wins
  const c = window.claude; if (!c || !c.use) return null; const soon = (p, ms) => Promise.race([p, new Promise((a, b) => setTimeout(() => b(new Error('slow')), ms))]); try { const [d, u] = await soon(Promise.all([c.use('db'), c.use('user')]), 6000); if (!d || !u) return null; const id = await soon(u.id(), 5000); if (!id) return null; db = d; uid = id; const at = db.collection('data/users/' + uid), [snap, hs] = await soon(Promise.all([at.doc('game').get(), at.doc('home').get().catch(() => null)]), 8000); st.cloud = true; if (hs && hs.exists && hs.data().json) { own = hs.data(); try { localStorage.setItem('naadu-home', JSON.stringify(own)); } catch { } } if (!snap.exists) return null; const q = snap.data(); if (!q || !q.json) return null; const o = JSON.parse(q.json); return o && o.v === 1 ? o : null; } catch { return null; }
}
export async function wipe() { mem = null; try { localStorage.removeItem(KEY); } catch { } if (db) try { await db.collection('data/users/' + uid).doc('game').delete(); } catch { } }
