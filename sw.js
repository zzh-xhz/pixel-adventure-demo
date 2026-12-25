const CACHE_NAME = 'pixel-adventure-v23';
const ASSETS = [
  './', './index.html', './style.css', './manifest.json', './icon.svg', './icon-192.png', './icon-512.png',
  './js/save.js?v=22', './js/config.js?v=22', './js/bestiary.js?v=22', './js/difficulty.js?v=22', './js/accessibility.js?v=22',
  './js/audio.js?v=22', './js/engine.js?v=22',
  './js/hints.js?v=22', './js/phase.js?v=22', './js/role.js?v=22', './js/ult.js?v=22', './js/entities.js?v=22', './js/level-loader.js?v=22',
  './js/levels.js?v=22', './js/mechanics.js?v=22', './js/room-gen.js?v=22', './js/meta.js?v=22',
  './js/telemetry.js?v=22', './js/daily.js?v=22', './js/abyss.js?v=22', './js/abyss-buffs.js?v=22',
  './js/render.js?v=22', './js/main.js?v=22',
  './levels/daily-rooms.json', './levels/abyss-rooms.json', './levels/meta-content.json',
  './levels/level-01.json', './levels/level-02.json', './levels/level-03.json',
  './levels/level-04.json', './levels/level-05.json', './levels/level-06.json',
  './levels/level-07.json', './levels/level-08.json', './levels/level-09.json',
  './levels/level-10.json', './levels/level-11.json', './levels/level-12.json'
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

  // 其余静态资源「缓存优先」，关卡 JSON 与房间库已在 install 阶段预缓存供离线加载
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
