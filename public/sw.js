/* Chaos Games service worker: offline shell only. Never caches API calls, account or admin pages. */
const CACHE = 'cg-shell-v3';
const SHELL = ['/', '/css/style.css', '/js/core.js', '/js/art.js', '/js/home.js', '/js/game.js', '/js/post.js', '/js/community.js', '/js/pages.js', '/js/i18n.js', '/game.html', '/post.html', '/team.html', '/press.html', '/support.html', '/roadmap.html',
  '/assets/logo-full.png', '/assets/logo-full-light.png', '/assets/icon-192.png', '/assets/chaos-hero.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/^\/(api|admin|account|reset-password|verify-email|confirm-|unsubscribe)/.test(u.pathname)) return; // always network
  if (e.request.mode === 'navigate') {
    // network first so content is fresh; fall back to cached shell offline
    e.respondWith(fetch(e.request).catch(() => caches.match(u.pathname.startsWith('/games/') ? '/game.html' : u.pathname.startsWith('/devlog/') ? '/post.html' : '/')));
    return;
  }
  // static assets: stale-while-revalidate
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; }).catch(() => hit);
    return hit || net;
  }));
});
