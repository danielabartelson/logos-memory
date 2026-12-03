// Offline support. Network first: when online you always get the newest files from GitHub;
// when offline the last saved copy is used. Change CACHE to clear old copies.
const CACHE = 'logos-memory-v0.5.1';
const CORE = ['./', 'index.html', 'app.js', 'style.css', 'manifest.webmanifest', 'icon.png', 'fonts/DMMono-Regular.woff2', 'data/lists.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true })));
});
