// Offline-Modus: Die App-Dateien werden auf dem Handy zwischengespeichert.
// Bei jedem Öffnen kommt die App sofort aus dem Speicher; Updates werden im
// Hintergrund geladen und sind beim nächsten Öffnen aktiv.
// Bei jedem App-Update die Versionsnummer erhöhen.
const CACHE = 'gym-tracker-v6';
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'data.js', 'heatmap.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  const update = caches.open(CACHE).then(c =>
    fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; })
  );
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then(cached => cached || update)
  );
  e.waitUntil(update.catch(() => {}));
});
