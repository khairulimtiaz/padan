/* Lets the app open without internet. Online, it always fetches the newest version first. */
const CACHE = 'padan-8';
const FILES = ['./', 'index.html', 'style.css?v=8', 'engine.js?v=8', 'store.js?v=8', 'photo.js?v=8', 'extras.js?v=8', 'app.js?v=8', 'kind.js?v=8', 'manifest.webmanifest', 'fonts/dynapuff.woff2', 'fonts/nunito.woff2', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('padan-') && n !== CACHE && n !== 'padan-cutter-1').map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  // The cutter is large and never changes, so keep the first copy.
  if (e.request.url.includes('/vendor/')) return e.respondWith(caches.open('padan-cutter-1').then(async c => await c.match(e.request) || fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })));
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), saved = () => cache.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request, { cache: 'no-cache' }).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; });
    const slow = new Promise(r => setTimeout(r, 3000, null));
    try { return await Promise.race([net, slow]) || await saved() || await net; } catch (err) { net.catch(() => {}); return await saved() || Response.error(); }
  })());
});
