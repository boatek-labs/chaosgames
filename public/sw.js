/* Offline shell: site works offline after first visit; game data refreshes whenever online. */
const CACHE = 'chaos-v1';
const SHELL = ['/', '/index.html', '/css/style.css', '/js/app.js', '/js/art.js', '/data/site.json',
  '/assets/logo-full.png', '/assets/logo-full-light.png', '/assets/icon-192.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/download') || url.pathname.startsWith('/api/admin') || url.pathname.startsWith('/admin')) return; // never cache builds or admin
  // network first for data, cache first for static assets
  if (url.pathname.startsWith('/api/') || url.pathname.endsWith('.json') || e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).then((r) => { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match('/index.html'))));
  } else {
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })));
  }
});
