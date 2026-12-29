// Lets phones install the videoke, and shows a friendly page when there is no internet.
// Nothing else is kept, so an update to the site is never hidden by an old copy.
const KEEP = 'videoke-offline-1';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(KEEP).then(c => c.add(new Request('/offline.html', { cache: 'reload' }))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(all => Promise.all(all.filter(k => k !== KEEP).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  if (e.request.mode === 'navigate') e.respondWith(fetch(e.request).catch(() => caches.match('/offline.html')));
});
