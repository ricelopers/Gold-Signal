const CACHE = 'goldsignal-v1';
const FILES = ['./', 'index.html', 'app.js', 'engine.js', 'manifest.json', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(k => Promise.all(k.filter(x => x !== CACHE).map(x => caches.delete(x))))
));
self.addEventListener('fetch', e => {
  // Data harga tidak pernah di-cache agar tidak tampil sinyal basi.
  if (new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
