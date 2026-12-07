// Service worker: caches every file of the app on first visit so it works with no internet.
// Scoped to this folder (/spin-match/) and only ever touches caches named "spin-match-...".
// BUILD-START (written by scripts/build.mjs)
const VERSION = 'db6add3d5e';
const ASSETS = [
 "./",
 "app.js",
 "engine.js",
 "icons/apple-touch-icon.png",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "index.html",
 "levels.js",
 "manifest.webmanifest",
 "shapes.js",
 "style.css",
 "vendor/three/LICENSE.txt",
 "vendor/three/three.module.min.js",
 "view3d.js"
];
// BUILD-END

const CACHE = 'spin-match-' + VERSION;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(ASSETS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('spin-match-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  const url = new URL(req.url);
  // Only this app's own files: other games on the same site are left to the network.
  if (req.method !== 'GET' || url.origin !== self.location.origin || !url.href.startsWith(self.registration.scope)) return;
  event.respondWith(
    caches.match(req, { ignoreSearch: true, cacheName: CACHE }).then((hit) => {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('./', { cacheName: CACHE });
      return fetch(req);
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data !== 'version') return;
  // Reply on the channel port when one is given, otherwise to the page that asked.
  const to = (event.ports && event.ports[0]) || event.source;
  if (to) to.postMessage({ version: VERSION });
});
