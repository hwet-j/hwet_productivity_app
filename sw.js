/* 서비스 워커: 앱 파일을 캐시해 오프라인에서도 실행. 파일을 수정하면 VERSION을 올리세요. */
const VERSION = 'v6';
const CACHE = 'my-office-' + VERSION;
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css',
  'js/common.js', 'js/ui.js', 'js/home.js', 'js/docs.js', 'js/sheet.js', 'js/slides.js', 'js/tasks.js', 'js/memo.js', 'js/calendar.js', 'js/main.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('my-office-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 캐시 우선 + 백그라운드 갱신(다음 실행 때 새 버전 반영)
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    const net = fetch(req).then((res) => { if (res.ok) cache.put(req, res.clone()); return res; }).catch(() => null);
    if (hit) { e.waitUntil(net); return hit; }
    const res = await net;
    if (res) return res;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || Response.error();
    return Response.error();
  })());
});
