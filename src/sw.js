// Offline copy of the whole site. scripts/build.js fills in the cache name (a hash of every file) and the file list,
// so any change to the site installs a fresh cache. Only same-origin GETs are answered; card data never passes here.
const CACHE = '%CACHE%';
const FILES = [/* FILES */];

self.addEventListener('install', (event) => {
  // 'reload' skips the HTTP cache, which on GitHub Pages could still hold the previous version's files.
  const requests = FILES.map((file) => new Request(file, { cache: 'reload' }));
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(requests)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('cpcs-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  const navigate = request.mode === 'navigate';
  // The site root is cached as index.html; the query (utm_source=cpck from the app) must not miss it.
  const key = navigate && url.pathname === new URL('./', location).pathname ? 'index.html' : request;
  // ignoreVary: the hosts send Vary: Accept-Encoding, and WebKit keeps Accept-Encoding out of the requests a worker
  // sees (bugs.webkit.org 184447), so a Vary check can miss on iOS. The cache is opened by name rather than through
  // the cacheName option of caches.match, which leaves no doubt about which cache answers (MDN Cache.match).
  // Cache first, so the installed app opens at once online too. The cache holds one whole build, so files never mix;
  // after a deploy the new worker installs in the background and the new build shows from the next launch.
  event.respondWith(
    caches.open(CACHE)
      .then((cache) => cache.match(key, { ignoreSearch: navigate, ignoreVary: true }))
      .then((hit) => hit ?? fetch(request)),
  );
});
