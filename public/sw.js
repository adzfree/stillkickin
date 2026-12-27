/**
 * StillKickin Service Worker
 *
 * Stale-while-revalidate for static assets.
 * Pre-cache manifest is injected at build time by the generate-sw Vite plugin.
 * Network requests time out at 5 s so offline loads fail fast.
 */

const CACHE_NAME = 'stillkickin-v2';
const NETWORK_TIMEOUT_MS = 5000;

// ── Pre-cache manifest (replaced at build) ─────

const PRECACHE_URLS = "__PRECACHE_MANIFEST__";

// ── Network with timeout ───────────────────────

function fetchWithTimeout(request) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), NETWORK_TIMEOUT_MS);
    fetch(request).then(
      (res) => { clearTimeout(timer); resolve(res); },
      (err) => { clearTimeout(timer); reject(err); }
    );
  });
}

// ── Strip headers that defeat offline cache use ─

const STRIP_HEADERS = ['cache-control', 'pragma', 'expires'];

function cleanResponse(response) {
  if (!response) return response;
  const headers = new Headers();
  for (const [key, value] of response.headers) {
    if (!STRIP_HEADERS.includes(key.toLowerCase())) {
      headers.set(key, value);
    }
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

// ── Install: pre-cache core assets ──────────────

self.addEventListener('install', (event) => {
  const urls = Array.isArray(PRECACHE_URLS) ? PRECACHE_URLS : [];
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return Promise.allSettled(
        urls.map((url) =>
          cache.add(url).catch((err) => {
            console.warn('SW pre-cache miss:', url, err.message);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

// ── Activate: clean old caches ──────────────────

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// ── Fetch: network-first for navigation, stale-while-revalidate for assets ──

self.addEventListener('fetch', (event) => {
  if (!Array.isArray(PRECACHE_URLS)) return;
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/__vite')) return;

  // Navigation requests (HTML shell): network-first so new deploys appear on
  // the first open when online, falling back to cache offline.
  if (event.request.mode === 'navigate') {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) => {
        return fetchWithTimeout(event.request)
          .then((response) => {
            if (response && response.status === 200) {
              cache.put(event.request, cleanResponse(response.clone()));
            }
            return response;
          })
          .catch(() =>
            cache.match(event.request)
              .then((cached) => cached || cache.match('/'))
              .then((cached) => (cached ? cleanResponse(cached) : undefined))
          );
      })
    );
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.match(event.request).then((cached) => {
        const fetchPromise = fetchWithTimeout(event.request).then((response) => {
          if (response && response.status === 200) {
            // Store a clean copy so Cache-Control doesn't bite us offline
            cache.put(event.request, cleanResponse(response.clone()));
          }
          return response;
        }).catch(() => cached ? cleanResponse(cached) : undefined);

        return cached ? cleanResponse(cached) : fetchPromise;
      });
    })
  );
});
