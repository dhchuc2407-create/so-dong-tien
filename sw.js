// Lưu app để mở được khi không có mạng. Mỗi lần sửa app phải tăng VERSION.
const PREFIX = 'so-dong-tien-';
const VERSION = PREFIX + 'v5';
const FILES = ['./', 'index.html', 'css/app.css', 'js/app.js', 'js/ui.js', 'js/theme.js', 'js/charts.js', 'js/analysis.js', 'js/lens.js', 'js/core.js', 'js/vault.js', 'manifest.webmanifest', 'icons/wave.svg', 'fonts/bvp-latin-400.woff2', 'fonts/bvp-latin-600.woff2', 'fonts/bvp-latin-700.woff2', 'fonts/bvp-vietnamese-400.woff2', 'fonts/bvp-vietnamese-600.woff2', 'fonts/bvp-vietnamese-700.woff2', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())
));
self.addEventListener('activate', e => e.waitUntil(
  // Các trang khác cùng địa chỉ github.io dùng chung kho cache, nên chỉ xóa cache của app này.
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX) && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())
));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(e.request, { ignoreSearch: true })) || (e.request.mode === 'navigate' && (await c.match('./'))) || fetch(e.request)));
});
