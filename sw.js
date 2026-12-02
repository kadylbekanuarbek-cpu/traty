// Service worker «Траты» (шаг 11): приложение работает без интернета.
// Стратегия «сначала сеть»: есть интернет — берём свежие файлы и обновляем кэш,
// нет интернета (или ответ дольше 3 с) — отдаём из кэша.
// cache: 'no-cache' — всегда спрашиваем сервер, не изменился ли файл
// (иначе браузер до 10 минут отдаёт старую копию GitHub Pages).
// При изменении списка файлов увеличить версию — старый кэш удалится.
const CACHE = 'traty-v2';
const ASSETS = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.webmanifest',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png'
];
const NETWORK_TIMEOUT = 3000;

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function fromCache(request) {
  return caches.match(request, { ignoreSearch: true }).then(resp => {
    if (resp) return resp;
    if (request.mode === 'navigate') return caches.match('./index.html');
    return Response.error();
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  event.respondWith(new Promise(resolve => {
    let done = false;
    const finish = resp => { if (!done) { done = true; resolve(resp); } };
    const timer = setTimeout(() => finish(fromCache(request)), NETWORK_TIMEOUT);

    fetch(request.url, { cache: 'no-cache' }).then(resp => {
      clearTimeout(timer);
      if (resp.ok) {
        const copy = resp.clone();
        caches.open(CACHE).then(cache => cache.put(request, copy));
      }
      finish(resp);
    }).catch(() => {
      clearTimeout(timer);
      finish(fromCache(request));
    });
  }));
});
