/* Keeps Yonder opening with no signal.
   The page: fetched fresh when online, the last copy when offline.
   The Firebase code: kept once fetched (its address names its version).
   The database itself is not touched here; Firebase handles that. */
const CACHE = 'yonder-v6';
const CORE = ['./', 'index.html', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'fonts/bricolage.woff2', 'fonts/inter.woff2', 'art/road.webp', 'art/dream.webp', 'art/book.webp', 'art/ready.webp', 'art/go.webp', 'art/mem.webp', 'art/eve.webp', 'art/go-east.webp'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.origin === 'https://www.gstatic.com' && url.pathname.startsWith('/firebasejs/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    })));
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    /* A weak signal is worse than none: after 4 seconds the last copy opens, and the new one is kept for next time. */
    const isApp = /\/(index\.html)?$/.test(url.pathname);
    const net = fetch(req).then(res => {
      if (res.ok && isApp) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('index.html', copy)); }
      return res;
    });
    const kept = () => caches.match(isApp ? 'index.html' : req);
    e.respondWith(Promise.race([net, new Promise(r => setTimeout(r, 4000))])
      .then(res => res || kept().then(k => k || net)).catch(() => kept().then(k => k || Response.error())));
    e.waitUntil(net.catch(() => {}));
    return;
  }

  e.respondWith(caches.match(req).then(hit => {
    const net = fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => hit);
    return hit || net;
  }));
});
