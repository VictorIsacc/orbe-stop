const prefix = 'orbe-stop:' + new URL(self.registration.scope).pathname + ':';
const cacheName = prefix + 'v11';
const shell = ['./', './style.css?v=0.2.7', './app.js?v=0.2.7', './game.js?v=0.2.7', './game.js', './rooms.js', './transport.js', './qr.js', './words.js',
  './online-ui.js?v=0.2.7', './cloud.js', './firebase-config.js', './sounds.js',
  './manifest.webmanifest', './assets/logo.svg', './assets/icon-192.png', './assets/icon-512.png',
  './assets/icon-maskable.png', './assets/apple-touch.png', './assets/share.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(shell.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  const request = event.request;
  const url = new URL(request.url);
  const scope = new URL(self.registration.scope);
  if (request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)
    || url.pathname.startsWith(scope.pathname + 'api/')) return;
  event.respondWith(caches.open(cacheName).then(async cache => {
    if (request.mode === 'navigate') {
      try { return await fetch(request, { cache: 'no-cache' }); } catch { return (await cache.match('./')) || Response.error(); }
    }
    return (await cache.match(request)) || fetch(request);
  }));
});
