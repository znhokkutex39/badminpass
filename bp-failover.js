/*
 * BadminPass – tự chuyển sang máy chủ dự phòng.
 * Nạp TRƯỚC mọi script khác của trang. Bọc window.fetch: yêu cầu tới https://api.badminpass.com/… sẽ
 *   - đi thẳng tới máy dự phòng nếu đang dùng dự phòng (Apps Script "BadminPass – Dự phòng" báo đang bật và chính máy dự phòng xác nhận);
 *   - nếu máy chính không vào được (lỗi mạng) → hỏi Apps Script (Google) xem có máy dự phòng đang bật không → gửi lại sang đó;
 *   - nếu máy chính trả 503 MOVED → chuyển sang địa chỉ máy chính chỉ ra.
 * Địa chỉ Apps Script do máy chính cho biết (GET /api/failover-config, mỗi ngày một lần) và lưu trong máy.
 * Không đổi gì khi không có dự phòng: mọi yêu cầu vẫn đi như cũ.
 */
(function () {
  'use strict';
  if (window.BPFailover) return;
  var PRIMARY = 'https://api.badminpass.com';
  var K_CFG = 'bp_fo_cfg';      // { url, at }   địa chỉ Apps Script (từ máy chính)
  var K_ALT = 'bp_fo_alt';      // { base, at }  máy dự phòng đang dùng
  var CFG_TTL = 24 * 3600e3;
  var ALT_RECHECK = 10 * 60e3;  // đang dùng dự phòng: 10 phút hỏi lại Apps Script một lần (để quay về máy chính)
  var PROBE_GAP = 30e3;         // máy chính lỗi: tối đa 30 giây hỏi Apps Script một lần
  var orig = window.fetch ? window.fetch.bind(window) : null;
  if (!orig) return;

  function rd(k) { try { return JSON.parse(localStorage.getItem(k) || 'null'); } catch (e) { return null; } }
  function wr(k, v) { try { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  function okHttps(u) { return typeof u === 'string' && /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u.replace(/\/+$/, '')); }
  function clean(u) { return String(u || '').replace(/\/+$/, ''); }

  // Trang đang mở trên chính máy dự phòng (người dùng mới vào bằng địa chỉ dự phòng)
  var host = location.hostname;
  var onBackupHost = location.protocol === 'https:' && host !== 'app.badminpass.com' && !/\.workers\.dev$/.test(host) && host !== 'localhost' && host !== '127.0.0.1';

  function alt() { var a = rd(K_ALT); return a && okHttps(a.base) ? a.base : ''; }
  var lastAltCheck = 0;
  function setAlt(base) { if (base) { wr(K_ALT, { base: clean(base), at: Date.now() }); lastAltCheck = Date.now(); } else wr(K_ALT, null); }

  function timeout(p, ms) {
    return new Promise(function (ok, bad) {
      var t = setTimeout(function () { bad(new Error('timeout')); }, ms);
      p.then(function (v) { clearTimeout(t); ok(v); }, function (e) { clearTimeout(t); bad(e); });
    });
  }
  function getJson(url, ms) {
    return timeout(orig(url, { cache: 'no-store', credentials: 'omit' }), ms || 8000).then(function (r) { return r.json(); });
  }

  // Máy dự phòng tự xác nhận đang bật
  function backupSaysOn(base) {
    return getJson(clean(base) + '/api/backup/status', 8000).then(function (j) { return !!(j && j.backup && j.mode === 'bat'); }, function () { return false; });
  }

  var probing = null, lastProbe = 0;
  // Hỏi Apps Script: đang dùng máy nào? Trả base dự phòng ('' = máy chính)
  function probe(force) {
    if (probing) return probing;
    if (!force && Date.now() - lastProbe < PROBE_GAP) return Promise.resolve(alt());
    lastProbe = Date.now();
    var cfg = rd(K_CFG);
    probing = Promise.resolve().then(function () {
      if (!cfg || !cfg.url) return onBackupHost ? location.origin : '';
      return getJson(cfg.url + (cfg.url.indexOf('?') < 0 ? '?' : '&') + 'a=config', 10000).then(function (j) {
        if (j && j.ok && j.active && okHttps(j.url)) return clean(j.url);
        if (j && j.ok && !j.active) return onBackupHost ? location.origin : '';
        return alt();
      }, function () { return alt() || (onBackupHost ? location.origin : ''); });
    }).then(function (base) {
      if (!base) { setAlt(''); return ''; }
      return backupSaysOn(base).then(function (on) {
        setAlt(on ? base : '');
        // Apps Script báo bật mà máy dự phòng chưa kịp chuyển chế độ: hỏi lại sau 5 giây thay vì 30
        if (!on) lastProbe = Date.now() - PROBE_GAP + 5000;
        return on ? clean(base) : '';
      });
    }).then(function (b) { probing = null; return b; }, function () { probing = null; return alt(); });
    return probing;
  }

  // Mỗi ngày hỏi máy chính địa chỉ Apps Script (và máy chính có đang báo chuyển không)
  var learning = false;
  // Chỉ app CLB và trang Tài khoản hỏi (người dùng thường xuyên); trang công khai (thẻ, giải, thanh toán…) dùng chung
  // địa chỉ đã lưu trong máy, không gửi thêm yêu cầu cho người xem lướt qua
  var learnHere = /^\/(index\.html|account\.html)?$/.test(location.pathname);
  function learn() {
    if (learning || !learnHere) return;
    var c = rd(K_CFG);
    if (c && Date.now() - c.at < CFG_TTL) return;
    learning = true;
    timeout(orig(PRIMARY + '/api/failover-config', { cache: 'no-store' }), 10000).then(function (r) { learning = false; return r.json(); }, function (e) { learning = false; throw e; }).then(function (j) {
      if (!j || !j.ok) return;
      wr(K_CFG, { url: /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(j.url || '') ? j.url : '', at: Date.now() });
      if (okHttps(j.moved)) backupSaysOn(j.moved).then(function (on) { if (on) setAlt(j.moved); });
    }).catch(function () {});
  }

  function rewrite(url, base) { return clean(base) + url.slice(PRIMARY.length); }

  /* ---------- Phân làn: cao tốc / đường phố ----------
   * Cao tốc: đồng bộ, đăng nhập, mọi thao tác người dùng (gửi tin, ghi nhận tiền, duyệt…) — đi ngay.
   * Đường phố: việc nền (làm mới thông tin CLB, Google Sheets, danh sách, bảng xếp hạng, ảnh…) — chờ khi cao tốc
   * đang có xe (tối đa 8 giây), mỗi lúc tối đa 2 yêu cầu, để mạng yếu dành cho dữ liệu thao tác.
   * Mọi yêu cầu tới máy chủ đều có giờ chờ tối đa (app tự đặt thì dùng của app): không bao giờ treo mãi. */
  var SLOW_PATHS = /^\/api\/(club\/(info|sheets|avatar-list|league|requests|export|staff|profile)|player\/league|failover-config)(\/|$)/;
  var SLOW_ACTIONS = /"action"\s*:\s*"(list|unread|status|history|peek|summary|stats)"/;
  var LONG_PATHS = /^\/api\/(account\/avatar|club\/avatar|club\/export)/;
  var fastIn = 0, slowIn = 0, slowQ = [], pumpT = null;
  function laneOf(path, init) {
    if (SLOW_PATHS.test(path)) return 'slow';
    if (init && typeof init.body === 'string' && SLOW_ACTIONS.test(init.body.slice(0, 400))) return 'slow';
    return 'fast';
  }
  function pumpSlow() {
    while (slowQ.length && slowIn < 2) {
      var it = slowQ[0];
      if (fastIn > 0 && Date.now() - it.at < 8000) {
        if (!pumpT) pumpT = setTimeout(function () { pumpT = null; pumpSlow(); }, 150);
        return;
      }
      slowQ.shift(); slowIn++; it.go();
    }
  }
  function laneRun(lane, run) {
    if (lane === 'fast') {
      fastIn++;
      return run().then(function (r) { fastIn--; pumpSlow(); return r; }, function (e) { fastIn--; pumpSlow(); throw e; });
    }
    return new Promise(function (ok, bad) {
      slowQ.push({ at: Date.now(), go: function () {
        run().then(function (r) { slowIn--; pumpSlow(); ok(r); }, function (e) { slowIn--; pumpSlow(); bad(e); });
      } });
      pumpSlow();
    });
  }
  // Giờ chờ tối đa (app không tự đặt): cao tốc 20 giây, đường phố 25 giây, tải ảnh / xuất dữ liệu 60 giây
  function withTimeout(path, lane, init) {
    if (init && init.signal) return { init: init, done: function () {} };
    if (typeof AbortController !== 'function') return { init: init, done: function () {} };
    var ac = new AbortController();
    var ms = LONG_PATHS.test(path) ? 60000 : (lane === 'slow' ? 25000 : 20000);
    var tm = setTimeout(function () { try { ac.abort(); } catch (e) {} }, ms);
    var i2 = Object.assign({}, init || {}, { signal: ac.signal });
    return { init: i2, done: function () { clearTimeout(tm); } };
  }

  function isMoved(res) {
    if (!res || res.status !== 503) return Promise.resolve('');
    return res.clone().json().then(function (j) { return j && j.code === 'MOVED' && okHttps(j.to) ? clean(j.to) : ''; }, function () { return ''; });
  }
  function isStandby(res) {
    if (!res || res.status !== 503) return Promise.resolve(false);
    return res.clone().json().then(function (j) { return !!(j && j.code === 'STANDBY'); }, function () { return false; });
  }

  function wrapped(input, init) {
    var url0 = typeof input === 'string' ? input : (input && input.url) || '';
    if (url0.indexOf(PRIMARY + '/') !== 0 || typeof input !== 'string') return route(input, init);
    var path = url0.slice(PRIMARY.length).split('?')[0];
    var lane = laneOf(path, init);
    return laneRun(lane, function () {
      var t = withTimeout(path, lane, init);
      return route(input, t.init).then(function (r) { t.done(); return r; }, function (e) { t.done(); throw e; });
    });
  }
  function route(input, init) {
    var url = typeof input === 'string' ? input : (input && input.url) || '';
    // Chỉ xử lý yêu cầu tới máy chính, dạng fetch('https://api…', {…}) (nội dung gửi lại được)
    if (url.indexOf(PRIMARY + '/') !== 0 || typeof input !== 'string' || (init && init.body && typeof init.body !== 'string')) {
      return orig(input, init);
    }
    if (url.indexOf(PRIMARY + '/api/failover-config') === 0) return orig(input, init);
    var a = alt();
    if (a) {
      if (Date.now() - lastAltCheck > ALT_RECHECK) { lastAltCheck = Date.now(); probe(true); }
      return orig(rewrite(url, a), init).then(function (res) {
        return isStandby(res).then(function (sb) {
          if (!sb) return res;
          setAlt('');           // máy dự phòng đã về chế độ chờ → dùng lại máy chính
          return orig(input, init);
        });
      }, function (err) {
        // Máy dự phòng không vào được: thử máy chính
        return orig(input, init).then(function (res) { setAlt(''); return res; }, function () { throw err; });
      });
    }
    return orig(input, init).then(function (res) {
      return isMoved(res).then(function (to) {
        if (!to) { if (res.ok) learn(); return res; }
        return backupSaysOn(to).then(function (on) {
          if (!on) return res;
          setAlt(to);
          return orig(rewrite(url, to), init);
        });
      });
    }, function (err) {
      if (init && init.signal && init.signal.aborted) { probe(false); throw err; }   // app tự huỷ (quá giờ): vẫn dò để lần sau đi đúng chỗ
      return probe(false).then(function (b) {
        if (!b) throw err;
        return orig(rewrite(url, b), init);
      });
    });
  }

  window.fetch = wrapped;
  window.BPFailover = {
    active: function () { return !!alt(); },
    onBackup: onBackupHost,
    base: function () { return alt() || PRIMARY; },
    // Đăng nhập Google: trên máy dự phòng dùng chính tên miền đó (máy dự phòng chuyển tiếp /__/auth),
    // trên app.badminpass.com khi đang dự phòng dùng tên miền gốc của Firebase (app.badminpass.com có thể không vào được)
    authDomain: function (def) {
      if (onBackupHost) return host;
      if (host === 'app.badminpass.com' && alt()) return 'badminpass.firebaseapp.com';
      return def || 'app.badminpass.com';
    },
    probe: function () { return probe(true); },
    lanes: function () { return { fast: fastIn, slow: slowIn, queued: slowQ.length }; },
    _reset: function () { wr(K_ALT, null); wr(K_CFG, null); lastProbe = 0; lastAltCheck = 0; }
  };
  // Chỉ hỏi máy chính khi trang thật sự dùng máy chủ (CLB mẫu, trang không đồng bộ: không gửi gì thêm)
  if (onBackupHost) probe(true);
})();
