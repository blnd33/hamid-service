// Keeps the app itself on the device so it opens at once. Stock always comes live from the
// shop computer and is never stored here, so nobody can sell from an old count.
const CACHE = 'hamid-app-1';

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const page = await fetch('/', { cache: 'no-store' });
      const files = [...(await page.clone().text()).matchAll(/"(\/assets\/[^"]+)"/g)].map((m) => m[1]);
      await cache.addAll(files);
      await cache.put('/', page);
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

async function openPage(request) {
  const cache = await caches.open(CACHE);
  try {
    const page = await fetch(request);
    if (page.ok) await cache.put('/', page.clone());
    return page;
  } catch {
    return (await cache.match('/')) ?? Response.error();
  }
}

async function openAsset(request) {
  const cache = await caches.open(CACHE);
  const stored = await cache.match(request);
  if (stored) return stored;
  const file = await fetch(request);
  if (file.ok) await cache.put(request, file.clone());
  return file;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  if (request.mode === 'navigate') event.respondWith(openPage(request));
  // Asset names change whenever their contents do, so a stored copy is always right.
  else if (url.pathname.startsWith('/assets/')) event.respondWith(openAsset(request));
});
