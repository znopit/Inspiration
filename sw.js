// Network first, cache as fallback, so the app opens offline.
const VERSION = 'v6';
const CACHE = 'inspiration-' + VERSION;
const CORE = [
  './', 'index.html', 'manifest.webmanifest', 'css/app.css',
  'js/app.js', 'js/store.js', 'js/color.js', 'js/ui.js', 'js/panel.js',
  'js/home.js', 'js/wall.js', 'js/index.js', 'js/boards.js',
  'fonts/InterDisplay-Medium.woff', 'fonts/InterDisplay-SemiBold.woff',
  'fonts/Inter-Regular.woff', 'fonts/Inter-Medium.woff', 'fonts/CrimsonText-Italic.woff', 'fonts/InterDisplay-Black.woff',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png'
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || caches.match('index.html')))
  );
});
