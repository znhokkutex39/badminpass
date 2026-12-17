/**
 * BadminPass — Module thẻ hướng dẫn & cài đặt PWA vào màn hình chính (window.BPInstall)
 * - Thuần ES2018 (UMD: window.BPInstall trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - Gọi BPInstall.listen() sớm ngay khi tải trang để bắt sự kiện beforeinstallprompt trên Android/Chrome.
 * - Gọi BPInstall.card(el, { lang }) để vẽ thẻ cài đặt (tự ẩn khi đã cài, đã bấm "Để sau" trong 14 ngày,
 *   hoặc khi trình duyệt hiện tại không có cách cài phù hợp).
 * - Dùng các biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win/--ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPInstall = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const DISMISS_KEY = 'bp_install_dismiss_until';
  const DISMISS_DAYS = 14;
  const DISMISS_MS = DISMISS_DAYS * 24 * 60 * 60 * 1000;
  const STYLE_ID = 'bp-install-css';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t()
   * ========================================================================== */
  const T = {
    vi: {
      title: '📲 Thêm BadminPass vào màn hình chính',
      desc_android: 'Mở nhanh như ứng dụng, gọn toàn màn hình, không tốn dung lượng máy.',
      desc_ios: 'Mở nhanh như ứng dụng ngay từ màn hình chính iPhone / iPad chỉ với 3 bước:',
      btn_install: 'Cài đặt',
      btn_installing: 'Đang mở hộp cài đặt…',
      btn_later: 'Để sau',
      inapp_ios_title: 'Mở bằng Safari trước',
      inapp_ios_desc: 'Bạn đang mở trong Zalo hoặc Facebook. Hãy bấm nút ⋯ hoặc Chia sẻ rồi chọn "Mở bằng Safari", sau đó làm theo 3 bước dưới đây.',
      inapp_android_title: 'Mở bằng Chrome trước',
      inapp_android_desc: 'Bạn đang mở trong Zalo hoặc Facebook. Hãy bấm nút ⋯ ở góc trên rồi chọn "Mở bằng trình duyệt / Chrome" để cài ứng dụng.',
      ios_step_1_pre: 'Bấm nút ',
      ios_step_1_key: 'Chia sẻ',
      ios_step_1_post: ' ở thanh dưới Safari',
      ios_step_2_pre: 'Kéo xuống và chọn ',
      ios_step_2_key: 'Thêm vào MH chính',
      ios_step_3_pre: 'Bấm ',
      ios_step_3_key: 'Thêm',
      ios_step_3_post: ' ở góc trên bên phải',
      ios_add_badge: 'Thêm'
    },
    en: {
      title: '📲 Add BadminPass to Home Screen',
      desc_android: 'Open quickly like an app, full-screen, with almost zero storage used.',
      desc_ios: 'Open quickly from your iPhone / iPad Home Screen in 3 simple steps:',
      btn_install: 'Install',
      btn_installing: 'Opening install prompt…',
      btn_later: 'Later',
      inapp_ios_title: 'Open in Safari first',
      inapp_ios_desc: 'You are viewing this inside Zalo or Facebook. Tap ⋯ or Share and choose "Open in Safari", then follow the 3 steps below.',
      inapp_android_title: 'Open in Chrome first',
      inapp_android_desc: 'You are viewing this inside Zalo or Facebook. Tap ⋯ in the corner and choose "Open in browser / Chrome" to install.',
      ios_step_1_pre: 'Tap the ',
      ios_step_1_key: 'Share',
      ios_step_1_post: ' button at the bottom of Safari',
      ios_step_2_pre: 'Scroll down and tap ',
      ios_step_2_key: 'Add to Home Screen',
      ios_step_3_pre: 'Tap ',
      ios_step_3_key: 'Add',
      ios_step_3_post: ' in the top-right corner',
      ios_add_badge: 'Add'
    },
    ja: {
      title: '📲 BadminPassをホーム画面に追加',
      desc_android: 'アプリのようにすぐ開けて全画面で見やすく、容量もほとんど使いません。',
      desc_ios: 'iPhone / iPad のホーム画面からすぐ開けます（3ステップ）：',
      btn_install: 'インストール',
      btn_installing: '確認画面を開いています…',
      btn_later: 'あとで',
      inapp_ios_title: '先にSafariで開いてください',
      inapp_ios_desc: 'ZaloまたはFacebook内で開いています。⋯や共有ボタンから「Safariで開く」を選んでから、下の3ステップを行ってください。',
      inapp_android_title: '先にChromeで開いてください',
      inapp_android_desc: 'ZaloまたはFacebook内で開いています。右上の⋯から「ブラウザ／Chromeで開く」を選ぶとインストールできます。',
      ios_step_1_pre: 'Safari下部の ',
      ios_step_1_key: '共有',
      ios_step_1_post: ' ボタンを押します',
      ios_step_2_pre: '下にスクロールして ',
      ios_step_2_key: 'ホーム画面に追加',
      ios_step_3_pre: '右上の ',
      ios_step_3_key: '追加',
      ios_step_3_post: ' を押して完了です',
      ios_add_badge: '追加'
    }
  };

  function pickLang(lg) {
    return (lg && T[lg]) ? lg : 'vi';
  }

  function t(lang, key) {
    const lg = pickLang(lang);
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

  /* ==========================================================================
   * NHẬN DIỆN MÔI TRƯỜNG (STANDALONE, iOS, ZALO/FACEBOOK IN-APP)
   * ========================================================================== */
  function isStandalone() {
    if (typeof window === 'undefined') return false;
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) {
        return true;
      }
    } catch (e) {}
    try {
      if (window.navigator && window.navigator.standalone === true) {
        return true;
      }
    } catch (e) {}
    return false;
  }

  function getUserAgent(uaOverride) {
    if (typeof uaOverride === 'string') return uaOverride;
    return (typeof navigator !== 'undefined' && navigator.userAgent) ? navigator.userAgent : '';
  }

  function isIOSDevice(uaOverride) {
    const ua = getUserAgent(uaOverride);
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    // iPadOS Safari ở chế độ máy tính để bàn (platform MacIntel + cảm ứng đa điểm)
    if (!uaOverride && typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) {
      return true;
    }
    return false;
  }

  function isInAppBrowser(uaOverride) {
    const ua = getUserAgent(uaOverride);
    return /Zalo|FBAN|FBAV/i.test(ua);
  }

  function isAndroidDevice(uaOverride) {
    return /Android/i.test(getUserAgent(uaOverride));
  }

  /* ==========================================================================
   * LƯU TRẠNG THÁI "ĐỂ SAU" TRONG 14 NGÀY (localStorage bọc try/catch)
   * ========================================================================== */
  function getDismissUntil() {
    try {
      const raw = localStorage.getItem(DISMISS_KEY);
      if (!raw) return 0;
      const num = parseInt(raw, 10);
      return Number.isFinite(num) ? num : 0;
    } catch (e) {
      return 0;
    }
  }

  function isDismissed() {
    const until = getDismissUntil();
    return until > Date.now();
  }

  function dismiss() {
    const until = Date.now() + DISMISS_MS;
    try {
      localStorage.setItem(DISMISS_KEY, String(until));
    } catch (e) {}
    return until;
  }

  function resetDismiss() {
    try {
      localStorage.removeItem(DISMISS_KEY);
    } catch (e) {}
  }

  /* ==========================================================================
   * CSS THẺ CÀI ĐẶT (DÙNG BIẾN CSS CÓ SẴN CỦA APP, TƯƠNG THÍCH CHẾ ĐỘ TỐI)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpi-card{background:var(--card,#fff);border:1.5px solid var(--pri,#118a4a);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpi-head{display:flex;align-items:flex-start;justify-content:space-between;gap:8px}' +
      '.bpi-ttl{font-size:16px;font-weight:800;margin:0;color:var(--tx,#14231a)}' +
      '.bpi-desc{font-size:14px;color:var(--mut,#5d7066);margin:6px 0 10px}' +
      '.bpi-warn{background:var(--warn-bg,#fef3c7);border:1.5px solid var(--warn,#d97706);color:var(--tx,#14231a);border-radius:12px;padding:10px 12px;margin:8px 0 10px}' +
      '.bpi-warn-ttl{font-weight:800;font-size:14.5px;color:var(--warn,#d97706);margin:0 0 3px}' +
      '.bpi-warn-desc{font-size:13.5px;margin:0;color:var(--tx,#14231a)}' +
      '.bpi-steps{list-style:none;margin:8px 0 12px;padding:0;display:flex;flex-direction:column;gap:8px}' +
      '.bpi-step{display:flex;align-items:center;gap:10px;background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:9px 10px}' +
      '.bpi-step-num{width:24px;height:24px;border-radius:999px;background:var(--pri,#118a4a);color:#fff;font-size:13px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0}' +
      '.bpi-step-ico{width:38px;height:38px;border-radius:10px;background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--pri,#118a4a)}' +
      '.bpi-step-txt{flex:1;min-width:0;font-size:14px;line-height:1.4}' +
      '.bpi-step-txt b{color:var(--tx,#14231a)}' +
      '.bpi-add-pill{display:inline-flex;align-items:center;justify-content:center;padding:3px 7px;border-radius:7px;background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);font-size:12px;font-weight:800;border:1px solid var(--pri,#118a4a)}' +
      '.bpi-acts{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:8px}' +
      '.bpi-btn{font:inherit;font-size:15px;font-weight:700;min-height:42px;padding:8px 14px;border-radius:12px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;flex:1 1 auto}' +
      '.bpi-btn:disabled{opacity:.55;cursor:not-allowed}' +
      '.bpi-btn.sec{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px solid var(--bd,#d9e5dd);flex:0 1 auto;min-width:96px}';
    document.head.appendChild(style);
  }

  /* Biểu tượng SVG nội tuyến cho 3 bước hướng dẫn iOS Safari */
  function svgShareIcon() {
    return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 3v12"/>' +
      '<path d="M8 7l4-4 4 4"/>' +
      '<path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>' +
    '</svg>';
  }

  function svgAddHomeIcon() {
    return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<rect x="3" y="3" width="18" height="18" rx="4"/>' +
      '<path d="M12 8v8"/>' +
      '<path d="M8 12h8"/>' +
    '</svg>';
  }

  /* ==========================================================================
   * TRẠNG THÁI NỘI BỘ & BẮT SỰ KIỆN beforeinstallprompt / appinstalled
   * ========================================================================== */
  const state = {
    listening: false,
    deferredPrompt: null,
    installed: false,
    prompting: false,
    mountedEl: null,
    mountedOpts: null
  };

  function listen() {
    if (state.listening || typeof window === 'undefined') return;
    state.listening = true;

    window.addEventListener('beforeinstallprompt', function (ev) {
      if (ev && typeof ev.preventDefault === 'function') {
        ev.preventDefault();
      }
      state.deferredPrompt = ev;
      if (state.mountedEl && state.mountedOpts) {
        card(state.mountedEl, state.mountedOpts);
      }
    });

    window.addEventListener('appinstalled', function () {
      state.installed = true;
      state.deferredPrompt = null;
      state.prompting = false;
      if (state.mountedEl && state.mountedOpts) {
        card(state.mountedEl, state.mountedOpts);
      }
    });
  }

  /**
   * Xác định chế độ hiển thị cho thẻ cài đặt:
   * - 'none'         : không hiện gì (đã cài, đang standalone, đã bấm "Để sau" hoặc trình duyệt không hỗ trợ)
   * - 'android'      : hiện nút "Cài đặt" dùng beforeinstallprompt
   * - 'ios'          : hiện hướng dẫn 3 bước cho iPhone/iPad Safari
   * - 'ios-inapp'    : iPhone/iPad trong Zalo/Facebook -> nhắc mở Safari + 3 bước
   * - 'android-inapp': Android trong Zalo/Facebook -> nhắc mở Chrome
   */
  function resolveMode(opts) {
    const o = opts || {};

    // Chế độ mô phỏng tùy chọn (chỉ dùng cho trang demo)
    if (o._mockMode) {
      if (o._mockMode === 'standalone') return 'none';
      if (isDismissed() && !o._ignoreDismiss) return 'none';
      if (o._mockMode === 'android') return state.installed ? 'none' : 'android';
      if (o._mockMode === 'ios') return 'ios';
      if (o._mockMode === 'ios-inapp') return 'ios-inapp';
      if (o._mockMode === 'android-inapp') return 'android-inapp';
    }

    if (state.installed || isStandalone()) return 'none';
    if (isDismissed()) return 'none';

    if (state.deferredPrompt) return 'android';
    if (isIOSDevice()) {
      return isInAppBrowser() ? 'ios-inapp' : 'ios';
    }
    if (isAndroidDevice() && isInAppBrowser()) {
      return 'android-inapp';
    }
    return 'none';
  }

  async function triggerInstall(opts) {
    const o = opts || {};
    const promptObj = o._mockPrompt || state.deferredPrompt;
    if (!promptObj || state.prompting) return;

    state.prompting = true;
    if (state.mountedEl && state.mountedOpts) {
      card(state.mountedEl, state.mountedOpts);
    }

    try {
      await promptObj.prompt();
      const choice = promptObj.userChoice ? await promptObj.userChoice : null;
      if (!o._mockPrompt) {
        state.deferredPrompt = null;
      }
      if (choice && choice.outcome === 'accepted') {
        state.installed = true;
        if (typeof o.onInstalled === 'function') o.onInstalled();
      } else if (typeof o.onCancel === 'function') {
        o.onCancel();
      }
    } catch (e) {
      if (!o._mockPrompt) state.deferredPrompt = null;
    } finally {
      state.prompting = false;
      if (state.mountedEl && state.mountedOpts) {
        card(state.mountedEl, state.mountedOpts);
      }
    }
  }

  function renderIosSteps(lang) {
    return '<ol class="bpi-steps">' +
      '<li class="bpi-step">' +
        '<span class="bpi-step-num">1</span>' +
        '<span class="bpi-step-ico">' + svgShareIcon() + '</span>' +
        '<span class="bpi-step-txt">' +
          esc(t(lang, 'ios_step_1_pre')) + '<b>' + esc(t(lang, 'ios_step_1_key')) + '</b>' + esc(t(lang, 'ios_step_1_post')) +
        '</span>' +
      '</li>' +
      '<li class="bpi-step">' +
        '<span class="bpi-step-num">2</span>' +
        '<span class="bpi-step-ico">' + svgAddHomeIcon() + '</span>' +
        '<span class="bpi-step-txt">' +
          esc(t(lang, 'ios_step_2_pre')) + '<b>' + esc(t(lang, 'ios_step_2_key')) + '</b>' +
        '</span>' +
      '</li>' +
      '<li class="bpi-step">' +
        '<span class="bpi-step-num">3</span>' +
        '<span class="bpi-step-ico"><span class="bpi-add-pill">' + esc(t(lang, 'ios_add_badge')) + '</span></span>' +
        '<span class="bpi-step-txt">' +
          esc(t(lang, 'ios_step_3_pre')) + '<b>' + esc(t(lang, 'ios_step_3_key')) + '</b>' + esc(t(lang, 'ios_step_3_post')) +
        '</span>' +
      '</li>' +
    '</ol>';
  }

  /**
   * Vẽ thẻ "📲 Thêm BadminPass vào màn hình chính" vào phần tử el.
   * Trả về true nếu thẻ được hiển thị, false nếu bị ẩn (đã cài / standalone / đã bấm Để sau / không hỗ trợ).
   */
  function card(el, opts) {
    if (!el) return false;
    listen();

    const o = opts || {};
    const lang = pickLang(o.lang);
    state.mountedEl = el;
    state.mountedOpts = o;

    const mode = resolveMode(o);
    if (mode === 'none') {
      el.innerHTML = '';
      return false;
    }

    ensureStyles();

    let bodyHtml = '';
    if (mode === 'android') {
      bodyHtml =
        '<p class="bpi-desc">' + esc(t(lang, 'desc_android')) + '</p>' +
        '<div class="bpi-acts">' +
          '<button type="button" class="bpi-btn" id="bpi-install-btn"' + (state.prompting ? ' disabled' : '') + '>' +
            esc(t(lang, state.prompting ? 'btn_installing' : 'btn_install')) +
          '</button>' +
          '<button type="button" class="bpi-btn sec" id="bpi-later-btn"' + (state.prompting ? ' disabled' : '') + '>' +
            esc(t(lang, 'btn_later')) +
          '</button>' +
        '</div>';
    } else if (mode === 'ios' || mode === 'ios-inapp') {
      const warnHtml = mode === 'ios-inapp'
        ? '<div class="bpi-warn" role="note">' +
            '<div class="bpi-warn-ttl">🧭 ' + esc(t(lang, 'inapp_ios_title')) + '</div>' +
            '<p class="bpi-warn-desc">' + esc(t(lang, 'inapp_ios_desc')) + '</p>' +
          '</div>'
        : '';
      bodyHtml =
        warnHtml +
        '<p class="bpi-desc">' + esc(t(lang, 'desc_ios')) + '</p>' +
        renderIosSteps(lang) +
        '<div class="bpi-acts">' +
          '<button type="button" class="bpi-btn sec" style="width:100%" id="bpi-later-btn">' +
            esc(t(lang, 'btn_later')) +
          '</button>' +
        '</div>';
    } else if (mode === 'android-inapp') {
      bodyHtml =
        '<div class="bpi-warn" role="note">' +
          '<div class="bpi-warn-ttl">🌐 ' + esc(t(lang, 'inapp_android_title')) + '</div>' +
          '<p class="bpi-warn-desc">' + esc(t(lang, 'inapp_android_desc')) + '</p>' +
        '</div>' +
        '<div class="bpi-acts">' +
          '<button type="button" class="bpi-btn sec" style="width:100%" id="bpi-later-btn">' +
            esc(t(lang, 'btn_later')) +
          '</button>' +
        '</div>';
    }

    el.innerHTML =
      '<div class="bpi-card" role="region" aria-label="' + esc(t(lang, 'title')) + '">' +
        '<div class="bpi-head">' +
          '<div class="bpi-ttl">' + esc(t(lang, 'title')) + '</div>' +
        '</div>' +
        bodyHtml +
      '</div>';

    const installBtn = el.querySelector('#bpi-install-btn');
    if (installBtn) {
      installBtn.addEventListener('click', function () {
        triggerInstall(o);
      });
    }

    const laterBtn = el.querySelector('#bpi-later-btn');
    if (laterBtn) {
      laterBtn.addEventListener('click', function () {
        dismiss();
        el.innerHTML = '';
        if (typeof o.onDismiss === 'function') o.onDismiss();
      });
    }

    return true;
  }

  /**
   * Đặt lại cờ installed (tiện cho demo/kiểm thử).
   */
  function resetState() {
    state.installed = false;
    state.prompting = false;
    resetDismiss();
  }

  return Object.freeze({
    T: T,
    listen: listen,
    card: card,
    isStandalone: isStandalone,
    isIOS: isIOSDevice,
    isInAppBrowser: isInAppBrowser,
    isDismissed: isDismissed,
    getDismissUntil: getDismissUntil,
    dismiss: dismiss,
    resetDismiss: resetDismiss,
    resetState: resetState
  });
}));