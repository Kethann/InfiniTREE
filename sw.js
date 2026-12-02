const CACHE = 'infinitree-v53';
const ASSETS = ['./', './index.html', './app-shell.css', './premium.css', './device.css', './relationship-reader.js', './relationship-reader.css', './assets/brand-mark.svg', './family-circle.css', './family-circle.js', './relationship-language.js', './relationship-diagram.js', './relationship-map.js', './relationship-map.css', './event-schema.js', './event-invitations.js', './family-history.js', './model.js', './person-photos.js', './landscape.js', './garden-storage.js', './garden-app.js', './assets/family-tree.svg', './assets/neighborhood-house.svg', './assets/garden-landscape.svg', './manifest.webmanifest'];
self.addEventListener('install', event => event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('infinitree-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  if (new URL(event.request.url).pathname.startsWith('/api/')) return;
  event.respondWith(fetch(event.request).catch(() => caches.open(CACHE).then(cache => cache.match(event.request)).then(response => response || Response.error())));
});
