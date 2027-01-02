// the one object everything shares; made before anything else runs
window.G = { all: [], hour: 9.5, menu: true, paused: false };
// a file of numbers (.bin). Where the page is kept such files may come as "downloads" and be refused to the page itself; then the same
// file waits beside it as text (.txt, base64). After the first refusal nobody asks for .bin again
let asText = false;
export async function bin(u) {
  if (!asText) { try { const r = await fetch(u); if (r.ok) return await r.arrayBuffer(); } catch { } }
  const r = await fetch(u.replace(/\.bin$/, '.txt')); if (!r.ok) throw new Error('a file of the game is missing (' + u.split('/').slice(-2).join('/') + ')'); asText = true;
  const s = atob((await r.text()).trim()), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a.buffer;
}
