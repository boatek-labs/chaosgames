/* Chaos Games service worker.
   Versioned shell cache; refresh scripts/styles while online and keep private routes out of cache. */
'use strict';

const CACHE = 'chaos-v2';
const CACHE_PREFIX = 'chaos-';
const SHELL = [
  '/', '/index.html', '/css/style.css', '/js/app.js', '/js/art.js',
  '/data/site.json', '/assets/logo-full.png', '/assets/logo-full-light.png',
  '/assets/icon-192.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  // Never intercept admin, downloads, or authenticated account routes.
  if (
    url.pathname.startsWith('/admin') ||
    url.pathname.startsWith('/api/admin') ||
    url.pathname.startsWith('/api/download') ||
    url.pathname.startsWith('/api/auth') ||
    url.pathname.startsWith('/api/account')
  ) return;

  const isCode = /\.(?:js|css)$/.test(url.pathname);
  const isData = url.pathname.startsWith('/api/') || url.pathname.endsWith('.json');
  const isNavigation = request.mode === 'navigate';

  // HTML, JSON data and executable/style assets are network-first.
  // Cached versions are used only when offline, so deployments are not hidden by stale JS.
  if (isCode || isData || isNavigation) {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response && response.ok) {
          const cache = await caches.open(CACHE);
          await cache.put(request, response.clone());
        }
        return response;
      } catch (error) {
        const cached = await caches.match(request);
        if (cached) return cached;
        if (isNavigation) {
          const shell = await caches.match('/index.html');
          if (shell) return shell;
        }
        throw error;
      }
    })());
    return;
  }

  // Images and other static media remain cache-first for faster repeat visits.
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
