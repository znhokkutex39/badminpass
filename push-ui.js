/**
 * BadminPass — Module giao diện thẻ "🔔 Thông báo" cho trang Tài khoản (window.BPPush)
 * - UMD thuần ES2018 (window.BPPush trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - Gọi BPPush.card(el, ctx):
 *     ctx = { lang, api(path, body) -> Promise<json>, isStaff: bool, toast(msg) }
 * - Dùng biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win/--ok-bg.
 * - Tương thích màn hình 375px+, iPhone Safari (PWA iOS 16.4+) và Android Chrome.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPPush = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-push-ui-css';
  const PUSH_API_PATH = '/api/player/push';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t()
   * ========================================================================== */
  const T = {
    vi: {
      title: '🔔 Thông báo',
      loading: 'Đang kiểm tra trạng thái thông báo…',
      unsupported: 'Trình duyệt trên máy này chưa hỗ trợ thông báo đẩy.',
      push_off: 'Máy chủ chưa bật thông báo.',

      ios_title: 'Thêm BadminPass ra màn hình chính để nhận thông báo',
      ios_note: 'Cần iOS 16.4 trở lên.',
      ios_step1: 'Bấm nút Chia sẻ ở thanh dưới Safari',
      ios_step2: 'Chọn "Thêm vào MH chính"',
      ios_step3: 'Mở BadminPass từ biểu tượng trên màn hình chính rồi bật thông báo ở đây',

      denied_title: 'Thông báo đang bị chặn',
      denied_desc: 'Bạn đã từ chối quyền thông báo cho BadminPass. Hãy mở Cài đặt trình duyệt hoặc Cài đặt điện thoại → Thông báo → Cho phép BadminPass, sau đó tải lại trang.',

      off_desc: 'Nhận thông báo khi CLB gửi tiền sân, xác nhận đã nhận tiền, mời dự giải hoặc có tin nhắn mới.',
      btn_enable: '🔔 Bật thông báo trên máy này',
      enabling: 'Đang bật thông báo…',
      enabled_badge: 'Đang bật trên máy này',
      perm_cancelled: 'Bạn chưa cấp quyền thông báo.',

      prefs_title: 'Nhận thông báo cho:',
      pref_bills: '💳 Tiền sân',
      pref_tour: '🏆 Giải đấu',
      pref_msgs: '💬 Tin nhắn CLB',
      pref_club: '👑 Việc của CLB (VĐV báo đã chuyển, tin nhắn, xin vào CLB)',

      btn_test: '📨 Gửi thử',
      testing: 'Đang gửi thử…',
      btn_disable: 'Tắt trên máy này',
      disabling: 'Đang tắt…',

      toast_enabled: 'Đã bật thông báo trên máy này.',
      toast_saved: 'Đã lưu tuỳ chọn thông báo.',
      toast_test_sent: 'Đã gửi thông báo thử! Kiểm tra thanh thông báo trong vài giây.',
      toast_disabled: 'Đã tắt thông báo trên máy này.',
      toast_too_many: 'Bạn thao tác quá nhiều lần hôm nay. Hãy thử lại sau.',
      toast_err: 'Không thể thực hiện. Kiểm tra mạng rồi thử lại.'
    },
    en: {
      title: '🔔 Notifications',
      loading: 'Checking notification status…',
      unsupported: 'This browser does not support push notifications.',
      push_off: 'Push notifications are not enabled on the server yet.',

      ios_title: 'Add BadminPass to Home Screen for notifications',
      ios_note: 'Requires iOS 16.4 or later.',
      ios_step1: 'Tap the Share button at the bottom of Safari',
      ios_step2: 'Choose "Add to Home Screen"',
      ios_step3: 'Open BadminPass from the Home Screen icon, then turn on notifications here',

      denied_title: 'Notifications are blocked',
      denied_desc: 'You previously blocked notifications for BadminPass. Open your browser or phone Settings → Notifications → Allow BadminPass, then reload this page.',

      off_desc: 'Get notified when your club sends court fees, confirms payment, invites you to a tournament, or sends a message.',
      btn_enable: '🔔 Enable notifications on this device',
      enabling: 'Enabling…',
      enabled_badge: 'Enabled on this device',
      perm_cancelled: 'Notification permission was not granted.',

      prefs_title: 'Notify me about:',
      pref_bills: '💳 Court fees',
      pref_tour: '🏆 Tournaments',
      pref_msgs: '💬 Club messages',
      pref_club: '👑 Club duties (transfer reports, messages, join requests)',

      btn_test: '📨 Send test',
      testing: 'Sending…',
      btn_disable: 'Turn off on this device',
      disabling: 'Turning off…',

      toast_enabled: 'Notifications enabled on this device.',
      toast_saved: 'Notification preferences saved.',
      toast_test_sent: 'Test notification queued! Check your notifications in a moment.',
      toast_disabled: 'Notifications turned off on this device.',
      toast_too_many: 'Too many attempts today. Please try again later.',
      toast_err: 'Something went wrong. Check your connection and try again.'
    },
    ja: {
      title: '🔔 プッシュ通知',
      loading: '通知の状態を確認しています…',
      unsupported: 'このブラウザはプッシュ通知に対応していません。',
      push_off: 'サーバーで通知機能がまだ有効になっていません。',

      ios_title: 'ホーム画面に追加してから通知を有効にしてください',
      ios_note: 'iOS 16.4以降が必要です。',
      ios_step1: 'Safari下部の「共有」ボタンを押します',
      ios_step2: '「ホーム画面に追加」を選びます',
      ios_step3: 'ホーム画面のアイコンからBadminPassを開き、ここで通知をオンにします',

      denied_title: '通知がブロックされています',
      denied_desc: 'BadminPassの通知が拒否されています。ブラウザまたは端末の設定 → 通知から許可に変更し、ページを再読み込みしてください。',

      off_desc: '参加費の請求、受領確認、大会への招待、クラブからのメッセージを受け取れます。',
      btn_enable: '🔔 この端末で通知をオンにする',
      enabling: '設定中…',
      enabled_badge: 'この端末でオン',
      perm_cancelled: '通知の許可が得られませんでした。',

      prefs_title: '受け取る通知：',
      pref_bills: '💳 参加費・会計',
      pref_tour: '🏆 大会',
      pref_msgs: '💬 クラブのメッセージ',
      pref_club: '👑 クラブ運営（振込報告・メッセージ・参加申請）',

      btn_test: '📨 テスト送信',
      testing: '送信中…',
      btn_disable: 'この端末でオフにする',
      disabling: '解除中…',

      toast_enabled: 'この端末で通知を有効にしました。',
      toast_saved: '通知設定を保存しました。',
      toast_test_sent: 'テスト通知を送信しました。数秒以内に届きます。',
      toast_disabled: 'この端末での通知をオフにしました。',
      toast_too_many: '本日の操作上限に達しました。しばらくしてお試しください。',
      toast_err: '処理できませんでした。通信状況を確認してください。'
    }
  };

  /* ==========================================================================
   * TIỆN ÍCH CHUNG
   * ========================================================================== */
  function curLang(ctx) {
    const lg = ctx && ctx.lang;
    return (lg && T[lg]) ? lg : 'vi';
  }

  function t(ctx, key) {
    const lg = curLang(ctx);
    return (T[lg] && T[lg][key]) || (T.vi && T.vi[key]) || String(key);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function notify(ctx, msg) {
    if (ctx && typeof ctx.toast === 'function') {
      ctx.toast(msg);
    }
  }

  function b64uToBytes(str) {
    const padLen = (4 - (str.length % 4)) % 4;
    const b64 = (str + '='.repeat(padLen)).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }

  function bytesEqual(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function defaultPrefs() {
    return { bills: true, tour: true, msgs: true, club: true };
  }

  function normPrefs(p) {
    const d = defaultPrefs();
    if (!p || typeof p !== 'object') return d;
    return {
      bills: typeof p.bills === 'boolean' ? p.bills : d.bills,
      tour: typeof p.tour === 'boolean' ? p.tour : d.tour,
      msgs: typeof p.msgs === 'boolean' ? p.msgs : d.msgs,
      club: typeof p.club === 'boolean' ? p.club : d.club
    };
  }

  function unpackJson(res) {
    if (!res || typeof res !== 'object') return { ok: false, code: 'NETWORK' };
    if (res.json && typeof res.json === 'object') return res.json;
    if (res.j && typeof res.j === 'object') return res.j;
    return res;
  }

  /**
   * Đoán nhãn thiết bị từ userAgent: "iPhone" / "Android" / "Máy tính".
   */
  function guessDeviceLabel(ua) {
    const s = String(ua || '');
    if (/iPhone|iPad|iPod/i.test(s)) return 'iPhone';
    if (/Android/i.test(s)) return 'Android';
    return 'Máy tính';
  }

  /**
   * Trừu tượng hoá môi trường trình duyệt (mặc định đọc API thật; demo có thể truyền ctx._env).
   */
  function getEnv(ctx) {
    if (ctx && ctx._env) return ctx._env;
    const hasWin = typeof window !== 'undefined';
    const hasNav = typeof navigator !== 'undefined';
    const ua = hasNav ? (navigator.userAgent || '') : '';
    const isIOS = /iPhone|iPad|iPod/i.test(ua) ||
      (hasNav && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    let standalone = false;
    try {
      standalone = Boolean(
        (hasNav && navigator.standalone === true) ||
        (hasWin && window.matchMedia && window.matchMedia('(display-mode: standalone)').matches)
      );
    } catch (e) {}
    const supported = Boolean(
      hasNav && 'serviceWorker' in navigator &&
      hasWin && 'PushManager' in window &&
      hasWin && 'Notification' in window
    );
    return {
      ua: ua,
      isIOS: isIOS,
      standalone: standalone,
      supported: supported,
      getPermission: function () {
        return (hasWin && window.Notification) ? window.Notification.permission : 'default';
      },
      requestPermission: function () {
        return window.Notification.requestPermission();
      },
      getRegistration: function () {
        // Claude: không treo mãi khi trang chưa có service worker (ví dụ mở qua http hoặc trình duyệt chặn)
        return Promise.race([
          navigator.serviceWorker.ready,
          new Promise(function (_, reject) { setTimeout(function () { reject(new Error('SW_TIMEOUT')); }, 8000); })
        ]);
      }
    };
  }

  /* ==========================================================================
   * CSS TỰ CHÈN 1 LẦN (ID RIÊNG, BIẾN MÀU CÓ SẴN, 375PX KHÔNG TRÀN)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpps-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpps-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}' +
      '.bpps-ttl{font-size:17px;font-weight:800;margin:0}' +
      '.bpps-mut{color:var(--mut,#5d7066);font-size:14px;margin:4px 0 8px}' +
      '.bpps-badge{display:inline-flex;align-items:center;padding:2px 10px;border-radius:999px;font-size:12.5px;font-weight:700;background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border:1px solid var(--pri,#118a4a)}' +
      '.bpps-box{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 12px;margin:8px 0}' +
      '.bpps-box.warn{background:var(--warn-bg,#fef3c7);border-color:var(--warn,#d97706);color:var(--tx,#14231a)}' +
      '.bpps-box.err{background:var(--warn-bg,#fef3c7);border-color:var(--dg,#c0392b);color:var(--dg,#c0392b);font-weight:600}' +
      '.bpps-steps{list-style:none;margin:8px 0 6px;padding:0;display:flex;flex-direction:column;gap:7px}' +
      '.bpps-step{display:flex;align-items:flex-start;gap:9px;background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:10px;padding:8px 10px;font-size:14px}' +
      '.bpps-step-n{width:22px;height:22px;border-radius:999px;background:var(--pri,#118a4a);color:#fff;font-size:12.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;margin-top:1px}' +
      '.bpps-prefs{display:flex;flex-direction:column;margin:8px 0 12px}' +
      '.bpps-pref{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid var(--bd,#d9e5dd);cursor:pointer;min-height:44px}' +
      '.bpps-pref:last-child{border-bottom:0}' +
      '.bpps-pref-lbl{flex:1;min-width:0;font-size:14.5px;font-weight:600;word-break:break-word}' +
      '.bpps-sw{position:relative;width:46px;height:26px;flex-shrink:0}' +
      '.bpps-sw input{position:absolute;inset:0;opacity:0;margin:0;cursor:pointer}' +
      '.bpps-sw-track{position:absolute;inset:0;border-radius:999px;background:var(--bd,#d9e5dd);transition:background .15s}' +
      '.bpps-sw-track::after{content:"";position:absolute;top:3px;left:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.25);transition:transform .15s}' +
      '.bpps-sw input:checked + .bpps-sw-track{background:var(--pri,#118a4a)}' +
      '.bpps-sw input:checked + .bpps-sw-track::after{transform:translateX(20px)}' +
      '.bpps-sw input:disabled + .bpps-sw-track{opacity:.55}' +
      '.bpps-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpps-btn{font:inherit;font-size:14.5px;font-weight:700;min-height:42px;padding:8px 12px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.bpps-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpps-btn.big{width:100%;min-height:48px;font-size:15.5px;border-radius:12px}' +
      '.bpps-btn.sec{background:transparent;color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpps-btn.dg{background:transparent;color:var(--dg,#c0392b);border:1.5px solid var(--dg,#c0392b)}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI NỘI BỘ
   * ========================================================================== */
  const state = {
    el: null,
    ctx: null,
    envKey: '',
    mode: 'loading', // loading | unsupported | ios_install | denied | push_off | off | on
    busy: '',        // '' | 'enable' | 'prefs' | 'test' | 'disable'
    endpoint: '',
    prefs: defaultPrefs(),
    reqSeq: 0
  };

  function apiCall(ctx, body) {
    return Promise.resolve(ctx.api(PUSH_API_PATH, body)).then(unpackJson, function () {
      return { ok: false, code: 'NETWORK' };
    });
  }

  /**
   * Kiểm tra môi trường + tự đồng bộ trạng thái với máy chủ.
   * Nếu trình duyệt đang có subscription mà máy chủ báo subscribed: false -> tự đăng ký lại không hỏi người dùng.
   */
  async function syncStatus() {
    const ctx = state.ctx;
    if (!ctx) return;
    const env = getEnv(ctx);
    const seq = ++state.reqSeq;

    // 1. iPhone/iPad chưa mở từ màn hình chính -> hiện hướng dẫn 3 bước (cần iOS 16.4+)
    if (env.isIOS && !env.standalone) {
      state.mode = 'ios_install';
      render();
      return;
    }

    // 2. Thiếu serviceWorker / PushManager / Notification
    if (!env.supported) {
      state.mode = 'unsupported';
      render();
      return;
    }

    // 3. Quyền đang bị chặn
    if (env.getPermission() === 'denied') {
      state.mode = 'denied';
      render();
      return;
    }

    state.mode = 'loading';
    render();

    try {
      const reg = await env.getRegistration();
      if (seq !== state.reqSeq) return;
      const sub = (reg && reg.pushManager) ? await reg.pushManager.getSubscription() : null;
      if (seq !== state.reqSeq) return;

      if (!sub || !sub.endpoint) {
        // Kiểm tra nhanh xem máy chủ có bật push hay trả PUSH_OFF không
        const keyRes = await apiCall(ctx, { action: 'key' });
        if (seq !== state.reqSeq) return;
        if (keyRes && keyRes.code === 'PUSH_OFF') {
          state.mode = 'push_off';
        } else {
          state.endpoint = '';
          state.mode = 'off';
        }
        render();
        return;
      }

      const stRes = await apiCall(ctx, { action: 'status', endpoint: sub.endpoint });
      if (seq !== state.reqSeq) return;

      if (stRes && stRes.code === 'PUSH_OFF') {
        state.mode = 'push_off';
        render();
        return;
      }

      if (stRes && stRes.ok && stRes.subscribed) {
        state.endpoint = sub.endpoint;
        state.prefs = normPrefs(stRes.prefs);
        state.mode = 'on';
        render();
        return;
      }

      // Trình duyệt có subscription nhưng máy chủ báo subscribed: false (khoá đổi / DB mới) -> tự đăng ký lại
      if (stRes && stRes.ok && stRes.subscribed === false) {
        const reOk = await silentResubscribe(ctx, env, reg, sub, seq);
        if (seq !== state.reqSeq) return;
        if (!reOk && state.mode !== 'push_off') {
          state.endpoint = '';
          state.mode = 'off';
        }
        render();
        return;
      }

      // Lỗi mạng khi kiểm tra -> vẫn giữ trạng thái off nhẹ nhàng
      state.endpoint = sub.endpoint;
      state.mode = 'off';
      render();
    } catch (e) {
      if (seq !== state.reqSeq) return;
      state.mode = 'off';
      render();
    }
  }

  /**
   * Tự đăng ký lại ngầm (không xin lại quyền người dùng) khi trình duyệt có sub nhưng server báo subscribed: false.
   */
  async function silentResubscribe(ctx, env, reg, existingSub, seq) {
    const keyRes = await apiCall(ctx, { action: 'key' });
    if (seq !== state.reqSeq) return false;
    if (keyRes && keyRes.code === 'PUSH_OFF') {
      state.mode = 'push_off';
      return false;
    }
    if (!keyRes || !keyRes.ok || !keyRes.publicKey) return false;

    let activeSub = existingSub;
    try {
      const serverKeyBytes = b64uToBytes(keyRes.publicKey);
      const curKeyBuf = existingSub.options && existingSub.options.applicationServerKey;
      const curKeyBytes = curKeyBuf ? new Uint8Array(curKeyBuf) : null;

      // Nếu khoá VAPID của máy chủ khác với khoá của subscription cũ -> huỷ sub cũ và tạo sub mới
      if (curKeyBytes && !bytesEqual(curKeyBytes, serverKeyBytes)) {
        try { await existingSub.unsubscribe(); } catch (e) {}
        activeSub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: serverKeyBytes
        });
      }
    } catch (e) {
      return false;
    }

    if (seq !== state.reqSeq || !activeSub) return false;
    const subJson = typeof activeSub.toJSON === 'function' ? activeSub.toJSON() : activeSub;
    const subRes = await apiCall(ctx, {
      action: 'subscribe',
      sub: subJson,
      lang: curLang(ctx),
      label: guessDeviceLabel(env.ua)
    });
    if (seq !== state.reqSeq) return false;

    if (subRes && subRes.code === 'PUSH_OFF') {
      state.mode = 'push_off';
      return false;
    }
    if (subRes && subRes.ok) {
      state.endpoint = activeSub.endpoint;
      state.prefs = normPrefs(subRes.prefs);
      state.mode = 'on';
      return true;
    }
    return false;
  }

  /* ==========================================================================
   * HÀNH ĐỘNG CỦA NGƯỜI DÙNG: BẬT / ĐỔI PREFS / GỬI THỬ / TẮT
   * ========================================================================== */
  async function handleEnable() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;
    const env = getEnv(ctx);

    state.busy = 'enable';
    render();

    try {
      const perm = await env.requestPermission();
      if (perm === 'denied') {
        state.mode = 'denied';
        state.busy = '';
        render();
        return;
      }
      if (perm !== 'granted') {
        notify(ctx, t(ctx, 'perm_cancelled'));
        state.busy = '';
        render();
        return;
      }

      const keyRes = await apiCall(ctx, { action: 'key' });
      if (keyRes && keyRes.code === 'PUSH_OFF') {
        state.mode = 'push_off';
        state.busy = '';
        render();
        return;
      }
      if (!keyRes || !keyRes.ok || !keyRes.publicKey) {
        notify(ctx, t(ctx, 'toast_err'));
        state.busy = '';
        render();
        return;
      }

      const reg = await env.getRegistration();
      const appKey = b64uToBytes(keyRes.publicKey);
      let sub = await reg.pushManager.getSubscription();
      if (sub) {
        const curBuf = sub.options && sub.options.applicationServerKey;
        if (curBuf && !bytesEqual(new Uint8Array(curBuf), appKey)) {
          try { await sub.unsubscribe(); } catch (e) {}
          sub = null;
        }
      }
      if (!sub) {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appKey
        });
      }

      const subJson = typeof sub.toJSON === 'function' ? sub.toJSON() : sub;
      const subRes = await apiCall(ctx, {
        action: 'subscribe',
        sub: subJson,
        lang: curLang(ctx),
        label: guessDeviceLabel(env.ua)
      });

      if (subRes && subRes.code === 'PUSH_OFF') {
        state.mode = 'push_off';
      } else if (subRes && subRes.ok) {
        state.endpoint = sub.endpoint;
        state.prefs = normPrefs(subRes.prefs);
        state.mode = 'on';
        notify(ctx, t(ctx, 'toast_enabled'));
      } else if (subRes && subRes.code === 'TOO_MANY') {
        notify(ctx, t(ctx, 'toast_too_many'));
      } else {
        notify(ctx, t(ctx, 'toast_err'));
      }
    } catch (e) {
      notify(ctx, t(ctx, 'toast_err'));
    } finally {
      state.busy = '';
      render();
    }
  }

  async function handleTogglePref(key, checked) {
    const ctx = state.ctx;
    if (!ctx || state.busy || !state.endpoint) return;

    const prev = Object.assign({}, state.prefs);
    const next = Object.assign({}, state.prefs);
    next[key] = Boolean(checked);
    state.prefs = next;
    state.busy = 'prefs';
    render();

    try {
      const res = await apiCall(ctx, {
        action: 'prefs',
        endpoint: state.endpoint,
        prefs: next,
        lang: curLang(ctx)
      });
      if (res && res.code === 'PUSH_OFF') {
        state.mode = 'push_off';
      } else if (res && res.ok) {
        state.prefs = normPrefs(res.prefs || next);
        notify(ctx, t(ctx, 'toast_saved'));
      } else {
        state.prefs = prev;
        notify(ctx, t(ctx, 'toast_err'));
      }
    } catch (e) {
      state.prefs = prev;
      notify(ctx, t(ctx, 'toast_err'));
    } finally {
      state.busy = '';
      render();
    }
  }

  async function handleSendTest() {
    const ctx = state.ctx;
    if (!ctx || state.busy || !state.endpoint) return;

    state.busy = 'test';
    render();

    try {
      const res = await apiCall(ctx, { action: 'test', endpoint: state.endpoint });
      if (res && res.code === 'PUSH_OFF') {
        state.mode = 'push_off';
      } else if (res && res.ok) {
        notify(ctx, t(ctx, 'toast_test_sent'));
      } else if (res && res.code === 'TOO_MANY') {
        notify(ctx, t(ctx, 'toast_too_many'));
      } else {
        notify(ctx, t(ctx, 'toast_err'));
      }
    } catch (e) {
      notify(ctx, t(ctx, 'toast_err'));
    } finally {
      state.busy = '';
      render();
    }
  }

  async function handleDisable() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;
    const env = getEnv(ctx);

    state.busy = 'disable';
    render();

    try {
      let endpoint = state.endpoint;
      try {
        const reg = await env.getRegistration();
        const sub = (reg && reg.pushManager) ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          if (!endpoint) endpoint = sub.endpoint;
          await sub.unsubscribe();
        }
      } catch (e) {}

      if (endpoint) {
        const res = await apiCall(ctx, { action: 'unsubscribe', endpoint: endpoint });
        if (res && res.code === 'PUSH_OFF') {
          state.mode = 'push_off';
          state.endpoint = '';
          state.busy = '';
          render();
          return;
        }
      }
      state.endpoint = '';
      state.mode = 'off';
      notify(ctx, t(ctx, 'toast_disabled'));
    } catch (e) {
      notify(ctx, t(ctx, 'toast_err'));
    } finally {
      state.busy = '';
      render();
    }
  }

  /* ==========================================================================
   * DỰNG GIAO DIỆN (ESCAPE TOÀN BỘ CHUỖI)
   * ========================================================================== */
  function renderSwitchRow(ctx, key, labelKey) {
    const checked = Boolean(state.prefs[key]);
    return '<label class="bpps-pref">' +
      '<span class="bpps-pref-lbl">' + esc(t(ctx, labelKey)) + '</span>' +
      '<span class="bpps-sw">' +
        '<input type="checkbox" data-bpps-pref="' + esc(key) + '"' + (checked ? ' checked' : '') + (state.busy ? ' disabled' : '') + '>' +
        '<span class="bpps-sw-track" aria-hidden="true"></span>' +
      '</span>' +
    '</label>';
  }

  function render() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    ensureStyles();

    let bodyHtml = '';
    const m = state.mode;

    if (m === 'loading') {
      bodyHtml = '<p class="bpps-mut">' + esc(t(ctx, 'loading')) + '</p>';
    } else if (m === 'unsupported') {
      bodyHtml = '<p class="bpps-mut" style="margin-bottom:0">' + esc(t(ctx, 'unsupported')) + '</p>';
    } else if (m === 'push_off') {
      bodyHtml = '<div class="bpps-box warn" style="margin-bottom:0">' + esc(t(ctx, 'push_off')) + '</div>';
    } else if (m === 'ios_install') {
      bodyHtml =
        '<div style="font-weight:700;font-size:15px;margin-bottom:4px">' + esc(t(ctx, 'ios_title')) + '</div>' +
        '<ol class="bpps-steps">' +
          '<li class="bpps-step"><span class="bpps-step-n">1</span><span>' + esc(t(ctx, 'ios_step1')) + '</span></li>' +
          '<li class="bpps-step"><span class="bpps-step-n">2</span><span>' + esc(t(ctx, 'ios_step2')) + '</span></li>' +
          '<li class="bpps-step"><span class="bpps-step-n">3</span><span>' + esc(t(ctx, 'ios_step3')) + '</span></li>' +
        '</ol>' +
        '<p class="bpps-mut" style="margin:4px 0 0">' + esc(t(ctx, 'ios_note')) + '</p>';
    } else if (m === 'denied') {
      bodyHtml =
        '<div class="bpps-box err">' +
          '<div style="margin-bottom:4px">' + esc(t(ctx, 'denied_title')) + '</div>' +
          '<div style="font-weight:500;color:var(--tx,#14231a)">' + esc(t(ctx, 'denied_desc')) + '</div>' +
        '</div>';
    } else if (m === 'off') {
      bodyHtml =
        '<p class="bpps-mut">' + esc(t(ctx, 'off_desc')) + '</p>' +
        '<button type="button" class="bpps-btn big" data-bpps="enable"' + (state.busy ? ' disabled' : '') + '>' +
          esc(t(ctx, state.busy === 'enable' ? 'enabling' : 'btn_enable')) +
        '</button>';
    } else if (m === 'on') {
      bodyHtml =
        '<div style="font-size:13.5px;font-weight:700;color:var(--mut,#5d7066);margin-top:4px">' + esc(t(ctx, 'prefs_title')) + '</div>' +
        '<div class="bpps-prefs">' +
          renderSwitchRow(ctx, 'bills', 'pref_bills') +
          renderSwitchRow(ctx, 'tour', 'pref_tour') +
          renderSwitchRow(ctx, 'msgs', 'pref_msgs') +
          (ctx.isStaff ? renderSwitchRow(ctx, 'club', 'pref_club') : '') +
        '</div>' +
        '<div class="bpps-row">' +
          '<button type="button" class="bpps-btn sec" style="flex:1" data-bpps="test"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy === 'test' ? 'testing' : 'btn_test')) +
          '</button>' +
          '<button type="button" class="bpps-btn dg" style="flex:1" data-bpps="disable"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy === 'disable' ? 'disabling' : 'btn_disable')) +
          '</button>' +
        '</div>';
    }

    el.innerHTML =
      '<div class="bpps-card">' +
        '<div class="bpps-head">' +
          '<h2 class="bpps-ttl">' + esc(t(ctx, 'title')) + '</h2>' +
          (m === 'on' ? '<span class="bpps-badge">' + esc(t(ctx, 'enabled_badge')) + '</span>' : '') +
        '</div>' +
        bodyHtml +
      '</div>';

    bindEvents();
  }

  function bindEvents() {
    const el = state.el;
    if (!el) return;

    const enableBtn = el.querySelector('[data-bpps="enable"]');
    if (enableBtn) enableBtn.addEventListener('click', handleEnable);

    const testBtn = el.querySelector('[data-bpps="test"]');
    if (testBtn) testBtn.addEventListener('click', handleSendTest);

    const disBtn = el.querySelector('[data-bpps="disable"]');
    if (disBtn) disBtn.addEventListener('click', handleDisable);

    el.querySelectorAll('[data-bpps-pref]').forEach(function (inp) {
      inp.addEventListener('change', function () {
        const key = this.getAttribute('data-bpps-pref');
        if (key) handleTogglePref(key, this.checked);
      });
    });
  }

  /* ==========================================================================
   * API CÔNG KHAI: card(el, ctx), refresh(), reset(), T
   * ========================================================================== */
  function card(el, ctx) {
    if (!el || !ctx) return;
    const nextEnvKey = ctx._envKey || 'real';
    const needSync = (state.el !== el) || (nextEnvKey !== state.envKey) || ctx.force === true;

    state.el = el;
    state.ctx = ctx;

    if (needSync) {
      state.envKey = nextEnvKey;
      state.busy = '';
      syncStatus();
    } else {
      render();
    }
  }

  function refresh() {
    return syncStatus();
  }

  function reset() {
    state.envKey = '';
    state.mode = 'loading';
    state.busy = '';
    state.endpoint = '';
    state.prefs = defaultPrefs();
  }

  return Object.freeze({
    T: T,
    guessDeviceLabel: guessDeviceLabel,
    card: card,
    refresh: refresh,
    reset: reset
  });
}));