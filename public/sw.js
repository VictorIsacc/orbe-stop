const prefix = 'orbe-stop:' + new URL(self.registration.scope).pathname + ':';
const cacheName = prefix + 'v26';
const shell = ['./', './style.css?v=0.2.19', './app.js?v=0.2.19', './game.js?v=0.2.8', './game.js', './rooms.js?v=0.2.19', './transport.js?v=0.2.19', './qr.js', './words.js', './lan-invite.js',
  './online-ui.js?v=0.2.19', './cloud.js?v=0.2.19', './firebase-config.js', './sounds.js?v=0.2.19', './assets/stop.wav?v=4', './assets/siguiente-ronda.wav',
  './manifest.webmanifest', './assets/logo.svg', './assets/icon-192.png', './assets/icon-512.png',
  './assets/icon-maskable.png', './assets/apple-touch.png', './assets/share.png?v=0.2.19', './assets/orbe-symbol.webp', './assets/orbe-seal.webp', './assets/orbe-wordmark.webp'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName)
    .then(cache => cache.addAll(shell.map(path => new Request(new URL(path, self.registration.scope), { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(prefix) && key !== cacheName)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
    const client = clients.find(item => item.url.startsWith(self.registration.scope));
    return client ? client.focus() : self.clients.openWindow(self.registration.scope);
  }));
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
