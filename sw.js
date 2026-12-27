/* 서비스 워커: 한 버전의 모든 파일을 통째로 캐시(원자적 갱신)해 오프라인에서도 실행.
   파일을 고친 뒤에는 scripts/bump-version.sh <번호> 로 버전을 올리세요. (index.html의 ?v= 와 이 파일의 VERSION이 함께 바뀝니다) */
const VERSION = '37';
const CACHE = 'folio-v' + VERSION;
const V = '?v=' + VERSION;
const ASSETS = ['./', 'index.html', 'manifest.webmanifest', 'css/style.css' + V,
  ...['common', 'ui', 'folders', 'zip', 'docx', 'xlsx', 'xlsx-draw', 'pptx', 'home', 'docs', 'sheet', 'sheet-x', 'sheet-x2', 'sheet-x3', 'slides', 'tasks', 'memo', 'rrule', 'calendar', 'main'].map((n) => `js/${n}.js${V}`),
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  // cache:'reload' — 브라우저 HTTP 캐시를 거치지 않고 항상 서버의 최신 파일을 받음 (전부 성공해야 설치됨)
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => (k.startsWith('my-office-') || k.startsWith('folio-')) && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
// 현재 버전의 캐시에서만 응답 → 서로 다른 버전의 파일이 섞이지 않음
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: req.mode === 'navigate' });
    if (hit) return hit;
    if (req.mode === 'navigate') return (await cache.match('index.html')) || fetch(req);
    return fetch(req);
  })());
});
