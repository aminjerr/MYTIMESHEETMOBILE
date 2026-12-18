const CACHE_NAME = 'timesheet-pwa-v25';
const PRECACHE_URLS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/icon.svg'
];

function cacheKeyForRequest(req) {
  const url = new URL(req.url);
  return `${url.origin}${url.pathname}`;
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.allSettled(
      PRECACHE_URLS.map(async asset => {
        const res = await fetch(asset, { cache: 'no-cache' });
        if (res.ok) {
          await cache.put(asset, res);
        }
      })
    );
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key !== CACHE_NAME)
        .map(key => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // Navigation / HTML: network-first so updates arrive immediately
  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const networkRes = await fetch(req);
        if (networkRes && networkRes.ok && !networkRes.redirected && networkRes.type === 'basic') {
          await cache.put('./index.html', networkRes.clone());
        }
        return networkRes;
      } catch {
        const cachedPage = await cache.match('./index.html') || await cache.match('./');
        return cachedPage || new Response('Offline', { status: 503, statusText: 'Offline' });
      }
    })());
    return;
  }

  // Static assets: stale-while-revalidate with normalized keys (no query string)
  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const key = cacheKeyForRequest(req);
    const cached = await cache.match(key);

    const fetchPromise = fetch(req).then(async networkRes => {
      if (networkRes && networkRes.ok && !networkRes.redirected && networkRes.type === 'basic') {
        await cache.put(key, networkRes.clone()).catch(() => {});
      }
      return networkRes;
    }).catch(() => null);

    if (cached) {
      event.waitUntil(fetchPromise);
      return cached;
    }

    const networkRes = await fetchPromise;
    return networkRes || new Response('Offline', { status: 503, statusText: 'Offline' });
  })());
});
