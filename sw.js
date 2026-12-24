const CACHE_NAME = 'pixel-adventure-v9';
const ASSETS = [
  './', './index.html', './style.css', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png',
  './js/save.js?v=8', './js/config.js?v=8', './js/audio.js?v=8', './js/engine.js?v=8',
  './js/phase.js?v=8', './js/role.js?v=8', './js/entities.js?v=8', './js/levels.js?v=8',
  './js/render.js?v=8', './js/main.js?v=8'
];

self.addEventListener('install', (e) => {
  // 单个资源失败不应导致整个 SW 安装失败
  e.waitUntil(
    caches.open(CACHE_NAME)
      .then((c) => Promise.allSettled(ASSETS.map((a) => c.add(a))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(
    keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
  )).then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  const isHtml = e.request.mode === 'navigate' ||
                 url.pathname.endsWith('/') || url.pathname.endsWith('index.html');

  // HTML 走「网络优先」：避免「旧 HTML + 新 JS」版本错配导致界面崩溃
  if (isHtml) {
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put('./index.html', copy));
        }
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // 其余静态资源「缓存优先」
  e.respondWith(
    caches.match(e.request).then((cached) => cached || fetch(e.request).then((res) => {
      if (res && res.ok) {
        const copy = res.clone();
        caches.open(CACHE_NAME).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
