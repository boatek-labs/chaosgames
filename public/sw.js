/* Chaos Games service worker: offline shell only. Never caches API calls, account or admin pages. */
const CACHE = 'cg-shell-v72';
const SHELL = ['/', '/css/style.css', '/css/game-theme.css', '/js/core.js', '/js/game-details.js', '/js/art.js', '/js/home.js', '/js/game.js', '/js/post.js', '/js/community.js', '/js/pages.js', '/js/ideas.js', '/js/i18n.js', '/js/events.js', '/js/creator.js', '/js/notifications.js', '/js/admin-engagement.js',
  '/game.html', '/post.html', '/team.html', '/press.html', '/support.html', '/roadmap.html', '/events.html', '/creator.html', '/notifications.html', '/admin-engagement.html',
  '/assets/logo-full.png', '/assets/logo-full-light.png', '/assets/icon-192.png', '/assets/chaos-hero.jpg'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data ? event.data.text() : '' }; }
  const title = String(data.title || 'Chaos Games').slice(0, 100);
  const options = { body: String(data.body || '').slice(0, 220), icon: '/assets/icon-192.png', badge: '/assets/icon-192.png',
    tag: String(data.tag || 'chaos-games').slice(0, 100), data: { url: typeof data.url === 'string' && data.url.startsWith('/') && !data.url.startsWith('//') ? data.url : '/events' } };
  event.waitUntil(self.registration.showNotification(title, options));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const path = event.notification.data && event.notification.data.url || '/events';
  event.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const target = new URL(path, self.location.origin).href;
    for (const client of list) if (client.url === target && 'focus' in client) return client.focus();
    return clients.openWindow(target);
  }));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/^\/(api|admin|account|reset-password|verify-email|confirm-|unsubscribe)/.test(u.pathname)) return; // always network
  if (e.request.mode === 'navigate') {
    // network first so content is fresh; fall back to cached shell offline
    e.respondWith(fetch(e.request).catch(() => caches.match(u.pathname.startsWith('/games/') ? '/game.html' : u.pathname.startsWith('/devlog/') ? '/post.html' : '/')));
    return;
  }
  const save = (r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return r; };
  // styles and scripts: network first, so a new page is never shown with the previous design
  if (/\.(css|js)$/.test(u.pathname)) {
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(save).catch(() => caches.match(e.request)));
    return;
  }
  // other static assets: stale-while-revalidate
  e.respondWith(caches.match(e.request).then((hit) => {
    const net = fetch(e.request).then(save).catch(() => hit);
    return hit || net;
  }));
});
