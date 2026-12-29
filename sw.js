// Guarda la página completa para usarla sin internet.
// VERSION y ARCHIVOS los escribe `npm run version-sw`; no hace falta tocarlos a mano.
const VERSION = '0796649e6548';
const ARCHIVOS = [
  './',
  'css/estilos.css',
  'iconos/icono-180.png',
  'iconos/icono-192.png',
  'iconos/icono-512.png',
  'iconos/icono-mascara-512.png',
  'iconos/icono.svg',
  'index.html',
  'js/almacen.js',
  'js/app.js',
  'js/comandantes.js',
  'js/estadisticas.js',
  'js/juego.js',
  'js/sync.js',
  'js/ui.js',
  'js/util.js',
  'js/vista-datos.js',
  'js/vista-estadisticas.js',
  'js/vista-jugar.js',
  'js/vista-partida.js',
  'manifest.webmanifest',
];
const CACHE = `contador-commander-${VERSION}`;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(ARCHIVOS.map((a) => new Request(a, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => k.startsWith('contador-commander-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // Los pedidos a la planilla van siempre a la red.
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const guardado = await c.match(e.request.mode === 'navigate' ? './' : e.request, { ignoreSearch: true });
      return guardado || fetch(e.request);
    }),
  );
});
