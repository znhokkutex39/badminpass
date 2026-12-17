/*
 * Service worker — Quản lý CLB Cầu lông (v2)
 *
 * - Chỉ xử lý request CÙNG ORIGIN. Request tới Google Apps Script, Cloudflare Worker hay CDN
 *   được để trình duyệt tự xử lý và KHÔNG bao giờ bị lưu vào bộ nhớ đệm.
 * - Trang app (index.html): ưu tiên tải mới; mạng chậm quá 4 giây hoặc mất mạng thì mở bản đã lưu.
 * - Tệp tĩnh (manifest, icon): dùng bản đã lưu ngay, đồng thời cập nhật ngầm.
 * - Chỉ lưu phản hồi thành công (200) → không bao giờ lưu trang lỗi 404/500.
 *
 * Khi sửa tệp này hãy tăng số phiên bản để máy người dùng dọn bộ nhớ cũ.
 */
const CACHE_NAME = 'clb-caulong-v2-2';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png'
];
const NAV_TIMEOUT_MS = 4000;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      // Lưu từng tệp riêng: thiếu một tệp (ví dụ quên tải icon lên) không làm hỏng cả service worker
      .then((cache) => Promise.all(APP_SHELL.map((url) =>
        cache.add(new Request(url, { cache: 'reload' })).catch(() => null)
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const bgTasks = [];
  let doneBg;
  const bgPromise = new Promise((resolve) => { doneBg = resolve; });
  // Việc nền có thể được thêm sau khi trả trang (ví dụ cache.put khi mạng về chậm) → chờ đến khi hết việc mới
  const drain = () => {
    const n = bgTasks.length;
    return Promise.all(bgTasks).then(() => (bgTasks.length > n ? drain() : undefined));
  };
  event.waitUntil(bgPromise.then(drain));
  const resPromise = (req.mode === 'navigate')
    ? appPage(req, bgTasks)
    : staticAsset(req, bgTasks);
  event.respondWith(resPromise.finally(doneBg));
});

function offlineResponse() {
  return new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Ngoại tuyến</title><body style="font-family:system-ui,sans-serif;padding:24px;text-align:center">' +
    '<h2>🏸 Đang ngoại tuyến</h2><p>Máy này chưa có bản lưu của ứng dụng. Hãy mở lại khi có mạng.</p></body>',
    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
  );
}

function isCacheable(res) {
  return res && res.ok && res.status === 200 && res.type === 'basic';
}

async function appPage(req, bgTasks) {
  const cache = await caches.open(CACHE_NAME);
  const network = fetch(req).then((res) => {
    if (isCacheable(res)) {
      const copy = res.clone();
      bgTasks.push(cache.put('./index.html', copy).catch(() => null));
    }
    return res;
  });
  network.catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS, 'timeout'));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== 'timeout') return first;
    // Mạng chậm: mở bản đã lưu ngay, bản mới vẫn được tải ngầm cho lần sau
    const cached = await cache.match('./index.html');
    if (cached) {
      bgTasks.push(network.catch(() => null));
      return cached;
    }
    return await network;
  } catch (err) {
    const cached = (await cache.match('./index.html')) || (await cache.match('./'));
    return cached || offlineResponse();
  }
}

async function staticAsset(req, bgTasks) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(req, { ignoreSearch: true });
  const network = fetch(req).then((res) => {
    if (isCacheable(res)) {
      const copy = res.clone();
      bgTasks.push(cache.put(req, copy).catch(() => null));
    }
    return res;
  }).catch(() => null);
  if (cached) {
    bgTasks.push(network);
    return cached;
  }
  const res = await network;
  return res || new Response('', { status: 504, statusText: 'Offline' });
}
