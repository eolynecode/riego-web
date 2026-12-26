// Red primero; si no hay señal, la última copia guardada.
const CACHE = 'riego-web-v7';
const ARCHIVOS = ['./', 'index.html', 'css/estilos.css', 'fuentes/figtree.woff2', 'js/app.js', 'js/datos.js', 'js/simulador.js', 'js/riego.js', 'js/estimacion.js', 'js/clima.js', 'js/referencias.js', 'js/grafico.js', 'js/calicata.js', 'manifest.webmanifest', 'iconos/icono-192.png', 'iconos/icono-512.png'];
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('riego-web-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => {
    if (r.ok) { const copia = r.clone(); e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, copia))); }
    return r;
  }).catch(async () => (await caches.match(e.request, { ignoreSearch: true })) ?? Response.error()));
});
