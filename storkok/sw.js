/* Keeps a copy of Storkok for when there is no connection. The network always comes first, so an update is never held back. */
const NAME = 'storkok-002cda57e5', FILES = ['./', 'prices.json', 'manifest.webmanifest', 'icon-192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('storkok-') && k !== NAME).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location).pathname)) return;
  const key = e.request.mode === 'navigate' ? './' : e.request, old = () => caches.open(NAME).then(c => c.match(key, { ignoreSearch: true }));
  e.respondWith((async () => {
    const net = fetch(e.request).then(async r => { if (r.ok) (await caches.open(NAME)).put(key, r.clone()); return r; });
    const slow = new Promise(done => setTimeout(done, 3500)).then(old);                  // a weak signal: use the copy after 3.5 seconds
    try { return await Promise.race([net, slow]) || await net; } catch { return await old() || Response.error(); }
  })());
});
