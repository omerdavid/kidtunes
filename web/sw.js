// Network first, so a deployed update shows up at once; the cache is only for offline starts.
const CACHE = 'kidtunes';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const { request } = e;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  e.respondWith(
    fetch(request).then(res => {
      if (res.ok) {
        const copy = res.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(request, copy)));
      }
      return res;
    }).catch(async () => (await caches.match(request)) || Response.error())
  );
});
