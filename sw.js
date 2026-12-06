/* Service Worker - عالباب
   غيّر رقم النسخة VERSION كل ما تعدّل على الموقع لتتحدّث الكاش عند الزبائن */
const VERSION = 'v2';
const STATIC_CACHE = 'static-' + VERSION;
const RUNTIME_CACHE = 'runtime-' + VERSION;
const IMAGE_CACHE = 'images-' + VERSION;
const MAX_IMAGES = 150;

const PRECACHE = [
  './',
  './offline.html',
  './manifest.webmanifest',
  './icon-192.png',
  './icon-512.png',
  './apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((k) => ![STATIC_CACHE, RUNTIME_CACHE, IMAGE_CACHE].includes(k))
          .map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

async function trimCache(name, max) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length > max) {
    await Promise.all(keys.slice(0, keys.length - max).map((k) => cache.delete(k)));
  }
}

async function staleWhileRevalidate(request, cacheName, trimTo) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  const network = fetch(request)
    .then((res) => {
      if (res && (res.ok || res.type === 'opaque')) {
        cache.put(request, res.clone()).then(() => trimTo && trimCache(cacheName, trimTo));
      }
      return res;
    })
    .catch(() => cached);
  return cached || network;
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // 1) صفحات الموقع: الشبكة أولاً (دايماً أحدث نسخة)، ثم الكاش، ثم صفحة "لا يوجد اتصال"
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(STATIC_CACHE).then((c) => c.put('./', copy));
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(STATIC_CACHE);
          return (await cache.match('./')) || (await cache.match('./offline.html'));
        })
    );
    return;
  }

  // 2) بيانات Supabase (API / تسجيل الدخول / الطلبات): دايماً من الشبكة، بدون كاش
  if (url.hostname.endsWith('.supabase.co') && !url.pathname.startsWith('/storage/v1/object/public/')) {
    return;
  }

  // 3) الصور (منتجات، بانرات، أقسام): من الكاش بسرعة وتتحدّث بالخلفية
  if (req.destination === 'image') {
    event.respondWith(staleWhileRevalidate(req, IMAGE_CACHE, MAX_IMAGES));
    return;
  }

  // 4) ملفات الموقع + مكتبات CDN
  if (url.origin === self.location.origin || url.hostname === 'cdn.jsdelivr.net') {
    event.respondWith(staleWhileRevalidate(req, RUNTIME_CACHE));
  }
});

