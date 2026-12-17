/*
 * Service worker — Quản lý CLB Cầu lông (v2)
 *
 * - Chỉ xử lý request CÙNG ORIGIN. Request tới Google Apps Script, Cloudflare Worker hay CDN
 *   được để trình duyệt tự xử lý và KHÔNG bao giờ bị lưu vào bộ nhớ đệm.
 * - Trang app (index.html): ưu tiên tải mới; mạng chậm quá 4 giây hoặc mất mạng thì mở bản đã lưu.
 * - Trang Hướng dẫn / Quyền riêng tư được lưu dưới đúng tên của chúng (trước đây mọi trang đều bị lưu
 *   đè vào index.html → mở guide.html một lần là lần sau mất mạng app hiện trang hướng dẫn).
 * - Tệp tĩnh (manifest, icon): dùng bản đã lưu ngay, đồng thời cập nhật ngầm.
 * - Chỉ lưu phản hồi thành công (200) → không bao giờ lưu trang lỗi 404/500.
 * - Đường dẫn /__/… (đăng nhập Google qua Firebase) không đi qua service worker.
 *
 * Khi sửa tệp này hãy tăng số phiên bản để máy người dùng dọn bộ nhớ cũ.
 */
const CACHE_NAME = 'clb-caulong-v2-36';
const APP_SHELL = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png',
  './apple-touch-icon.png',
  './guide.html',
  './privacy.html',
  './account.html',
  './card.html',
  './share.html',
  './qr.js',
  './confirm.html',
  './checkin.html',
  './clubs.html',
  './giai.html',
  './giai-btc.html',
  './manifest-vdv.json',
  './pay.html',
  './vietqr.js',
  './bills-player.js',
  './bills-club.js',
  './scan.js',
  './install.js',
  './backup.js',
  './league-ui.js',
  './report-ui.js',
  './tinvite-ui.js',
  './terms.html',
  './bp-failover.js',
  './demo-data.js',
  './demo-tour.js',
  './push-ui.js',
  './avatar-ui.js',
  './sepay-ui.js'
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

/* Thông báo đẩy: máy chủ gửi nội dung đã mã hoá { t: tiêu đề, b: nội dung, u: đường dẫn trong app, g: nhóm, k: loại } */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = { b: event.data ? event.data.text() : '' }; }
  const u = (typeof d.u === 'string' && d.u.charAt(0) === '/' && d.u.charAt(1) !== '/') ? d.u : '/account.html';
  event.waitUntil(self.registration.showNotification(String(d.t || 'BadminPass').slice(0, 120), {
    body: String(d.b || '').slice(0, 240),
    tag: String(d.g || d.k || 'badminpass').slice(0, 64),
    renotify: true,
    icon: '/icon-192.png',
    data: { url: u }
  }));
});

/* Bấm vào thông báo: mở đúng trang (dùng lại cửa sổ app đang mở nếu có) */
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || '/account.html', self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const samePage = p => p === target.pathname || (target.pathname === '/' && (p === '/' || p === '/index.html'));
    for (const c of wins) {
      if (samePage(new URL(c.url).pathname)) {
        try { await c.focus(); if ('navigate' in c) await c.navigate(target.href); return; } catch (e) {}
      }
    }
    await self.clients.openWindow(target.href);
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Trang đăng nhập Google (/__/auth/…) đi thẳng tới Firebase, không bao giờ lưu bộ nhớ đệm
  if (url.pathname.startsWith('/__/')) return;
  // Link ngắn /c/ /s/ /clb/ (trang chuyển tiếp có ảnh xem trước): luôn hỏi máy chủ, không lưu mỗi mã một bản
  if (/^\/(c|s|clb|g)\//.test(url.pathname)) return;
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

/** Khoá lưu của một trang: thư mục gốc và index.html dùng chung './index.html'; trang khác giữ tên riêng. */
function pageKey(req) {
  const path = new URL(req.url).pathname;
  const name = path.slice(path.lastIndexOf('/') + 1);
  return (!name || name === 'index.html') ? './index.html' : './' + name;
}

async function appPage(req, bgTasks) {
  const cache = await caches.open(CACHE_NAME);
  const key = pageKey(req);
  const network = fetch(req).then((res) => {
    if (isCacheable(res)) {
      const copy = res.clone();
      bgTasks.push(cache.put(key, copy).catch(() => null));
    }
    return res;
  });
  network.catch(() => {});
  const timeout = new Promise((resolve) => setTimeout(resolve, NAV_TIMEOUT_MS, 'timeout'));
  try {
    const first = await Promise.race([network, timeout]);
    if (first !== 'timeout') return first;
    // Mạng chậm: mở bản đã lưu ngay, bản mới vẫn được tải ngầm cho lần sau
    const cached = await cache.match(key);
    if (cached) {
      bgTasks.push(network.catch(() => null));
      return cached;
    }
    return await network;
  } catch (err) {
    const cached = (await cache.match(key)) || (key === './index.html' ? await cache.match('./') : null);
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
