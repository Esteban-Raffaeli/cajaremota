/* CajaRemota · funciona sin internet
   Guarda en la compu los archivos de la app para que abra aunque se corte la conexión.
   Cuando subas una versión nueva, cambiá el número de VERSION para que todas las cajas la bajen. */
const VERSION = 'cr-8';
const ARCHIVOS = ['index.html', 'app.html', 'dueno.html', 'manifest.webmanifest', 'dueno.webmanifest', 'icono.svg',
  'icono-192.png', 'icono-512.png', 'icono-maskable-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  // Lo que va al servidor (ventas, soporte, pagos) nunca se guarda: si no hay internet, la app lo pone en la cola.
  if (e.request.method !== 'GET' || url.pathname.includes('/api/') || url.origin !== location.origin) return;
  // Primero intenta traer lo último de internet; si no hay conexión, usa la copia guardada.
  e.respondWith(
    fetch(e.request)
      .then(r => { const copia = r.clone(); caches.open(VERSION).then(c => c.put(e.request, copia)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
