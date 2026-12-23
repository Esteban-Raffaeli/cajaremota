/* CajaRemota · funciona sin internet
   Guarda en la compu los archivos de la app para que abra aunque se corte la conexión.
   Cuando subas una versión nueva, cambiá el número de VERSION para que todas las cajas la bajen. */
const VERSION = 'cr-11';
const ARCHIVOS = [
  'index.html',
  'app.html',
  'dueno.html',
  'manifest.webmanifest',
  'dueno.webmanifest',
  'icono.svg',
  'icono-192.png',
  'icono-512.png',
  'icono-maskable-512.png',
  'apple-touch-icon.png',
  'assets/css/tokens.css',
  'assets/css/caja.css',
  'assets/css/dueno.css',
  'assets/css/inicio.css',
  'assets/js/core/crypto.js',
  'assets/js/core/env.js',
  'assets/js/core/formato.js',
  'assets/js/core/http.js',
  'assets/js/core/pwa.js',
  'assets/js/core/storage.js',
  'assets/js/domain/cierres.js',
  'assets/js/domain/estadisticas.js',
  'assets/js/domain/fiado.js',
  'assets/js/domain/medios-pago.js',
  'assets/js/domain/planillas.js',
  'assets/js/domain/productos.js',
  'assets/js/domain/seed.js',
  'assets/js/nichos/base.js',
  'assets/js/nichos/catalogo.js',
  'assets/js/nichos/registro.js',
  'assets/js/ui/dom.js',
  'assets/js/ui/modal.js',
  'assets/js/ui/notificaciones.js',
  'assets/js/ui/sonidos.js',
  'assets/js/ui/temas.js',
  'assets/js/pos/estado.js',
  'assets/js/pos/main.js',
  'assets/js/pos/nube.js',
  'assets/js/pos/teclado.js',
  'assets/js/pos/tickets.js',
  'assets/js/pos/vista-ajustes.js',
  'assets/js/pos/vista-caja.js',
  'assets/js/pos/vista-cierre.js',
  'assets/js/pos/vista-facturas.js',
  'assets/js/pos/vista-fiado.js',
  'assets/js/pos/vista-panel.js',
  'assets/js/pos/vista-productos.js',
  'assets/js/pos/vista-soporte.js',
  'assets/js/dueno/main.js',
  'assets/js/inicio/main.js',
];

self.addEventListener('install', e => {
  e.waitUntil(
    caches.open(VERSION).then(c =>
      Promise.all(ARCHIVOS.map(u => fetch(u, { cache: 'reload' }).then(r => {
        if (!r.ok) throw new Error(u);
        return c.put(u, r);
      })))
    ).then(() => self.skipWaiting())
  );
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
