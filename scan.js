/**
 * BadminPass — Module quét mã QR bằng camera ngay trong trang web (window.BPScan)
 * - Thuần ES2018, không framework, chạy tốt trên iPhone Safari & Android Chrome (>= 375px).
 * - Ưu tiên window.BarcodeDetector (Android Chrome); nếu máy không hỗ trợ (iPhone Safari)
 *   hoặc khi giải mã ảnh tải lên thì tự nạp jsQR 1 lần từ cdnjs.
 * - Kiểm tra an toàn: chỉ chấp nhận đường dẫn bắt đầu bằng https://app.badminpass.com/
 *   hoặc http://localhost (để thử nghiệm).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPScan = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const JSQR_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/jsQR/1.4.0/jsQR.min.js';
  const STYLE_ID = 'bp-scan-css';
  const OVERLAY_ID = 'bp-scan-overlay';
  const SCAN_INTERVAL_MS = 110; // ~9 khung hình/giây (trong khoảng 8–10 lần/giây để đỡ nóng máy)
  const MAX_FRAME_SIDE = 480;   // giảm cạnh dài khung hình về ~480px khi quét bằng canvas

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t()
   * ========================================================================== */
  const T = {
    vi: {
      title: '📷 Quét mã QR BadminPass',
      close: 'Đóng',
      flash_on: '🔦 Bật đèn',
      flash_off: '🔦 Tắt đèn',
      opening_camera: 'Đang mở camera…',
      loading_decoder: 'Đang tải bộ giải mã QR…',
      scan_hint: 'Đưa mã QR BadminPass vào giữa khung hình',
      pick_image: '🖼️ Chọn ảnh chụp mã',
      decoding_image: 'Đang đọc mã QR từ ảnh…',
      no_camera_guide: 'Dùng camera của điện thoại quét mã, hoặc chọn ảnh chụp mã',
      cam_denied_detail: 'Trình duyệt chưa được cấp quyền camera hoặc thiết bị không có camera sau.',
      retry_camera: '↻ Thử mở lại camera',
      not_bp_title: 'Mã này không phải của BadminPass',
      not_bp_note: 'Vì an toàn, ứng dụng không tự mở đường dẫn bên ngoài.',
      no_qr_in_img: 'Không tìm thấy mã QR trong ảnh. Hãy chụp rõ nét và gần hơn rồi thử lại.',
      decoder_err: 'Không tải được bộ giải mã QR. Hãy kiểm tra kết nối mạng rồi thử lại.',
      dismiss_warn: 'Quét mã khác'
    },
    en: {
      title: '📷 Scan BadminPass QR',
      close: 'Close',
      flash_on: '🔦 Flash on',
      flash_off: '🔦 Flash off',
      opening_camera: 'Opening camera…',
      loading_decoder: 'Loading QR decoder…',
      scan_hint: 'Place the BadminPass QR code inside the frame',
      pick_image: '🖼️ Choose QR photo',
      decoding_image: 'Reading QR code from image…',
      no_camera_guide: 'Use your phone camera to scan the code, or choose a photo of the code',
      cam_denied_detail: 'Camera access was denied or no camera is available on this device.',
      retry_camera: '↻ Try camera again',
      not_bp_title: 'This code is not from BadminPass',
      not_bp_note: 'For your safety, external links are not opened automatically.',
      no_qr_in_img: 'No QR code found in this image. Please try a clearer photo.',
      decoder_err: 'Could not load QR decoder. Check your network connection and try again.',
      dismiss_warn: 'Scan another'
    },
    ja: {
      title: '📷 BadminPass QRスキャン',
      close: '閉じる',
      flash_on: '🔦 ライトON',
      flash_off: '🔦 ライトOFF',
      opening_camera: 'カメラを起動しています…',
      loading_decoder: 'QR読み取り機能を読み込み中…',
      scan_hint: 'BadminPassのQRコードを枠内に合わせてください',
      pick_image: '🖼️ QR画像を選ぶ',
      decoding_image: '画像からQRコードを読み取り中…',
      no_camera_guide: 'スマホのカメラで読み取るか、QRコードの写真を選んでください',
      cam_denied_detail: 'カメラの許可がないか、この端末ではカメラを利用できません。',
      retry_camera: '↻ カメラを再試行',
      not_bp_title: 'このコードはBadminPassのものではありません',
      not_bp_note: '安全のため、外部リンクは自動で開きません。',
      no_qr_in_img: '画像からQRコードが見つかりませんでした。はっきり写った写真をお試しください。',
      decoder_err: 'QR読み取り機能を読み込めませんでした。通信環境をご確認のうえ再試行してください。',
      dismiss_warn: '別のコードをスキャン'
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

  /**
   * Kiểm tra đường dẫn hợp lệ của BadminPass:
   * - Chỉ cho phép bắt đầu bằng https://app.badminpass.com/
   * - Hoặc http://localhost (có thể kèm :port và đường dẫn) để thử nghiệm nội bộ.
   * - Chặn các dạng giả mạo như http://localhost.evil.com/ hay chứa ký tự điều khiển.
   */
  function isAllowedUrl(raw) {
    if (typeof raw !== 'string') return false;
    const s = raw.trim();
    if (!s || /[\x00-\x1f\s]/.test(s)) return false;
    if (s.indexOf('https://app.badminpass.com/') === 0) return true;
    if (/^http:\/\/localhost(?::\d+)?(\/|$)/.test(s)) return true;
    return false;
  }

  /* ==========================================================================
   * TẢI THƯ VIỆN jsQR MỘT LẦN (CHỈ KHI CẦN)
   * ========================================================================== */
  let jsQRPromise = null;

  function loadJsQR() {
    if (typeof window !== 'undefined' && typeof window.jsQR === 'function') {
      return Promise.resolve(window.jsQR);
    }
    if (jsQRPromise) return jsQRPromise;

    jsQRPromise = new Promise(function (resolve, reject) {
      if (typeof document === 'undefined') {
        reject(new Error('NO_DOM'));
        return;
      }
      const existing = document.getElementById('bp-jsqr-script');
      if (existing) {
        existing.addEventListener('load', function () {
          if (typeof window.jsQR === 'function') resolve(window.jsQR);
          else {
            jsQRPromise = null;
            reject(new Error('JSQR_MISSING'));
          }
        }, { once: true });
        existing.addEventListener('error', function () {
          jsQRPromise = null;
          reject(new Error('JSQR_LOAD_ERR'));
        }, { once: true });
        return;
      }

      const sc = document.createElement('script');
      sc.id = 'bp-jsqr-script';
      sc.src = JSQR_CDN;
      sc.async = true;
      sc.crossOrigin = 'anonymous';
      sc.onload = function () {
        if (typeof window.jsQR === 'function') {
          resolve(window.jsQR);
        } else {
          jsQRPromise = null;
          reject(new Error('JSQR_MISSING'));
        }
      };
      sc.onerror = function () {
        if (sc.parentNode) sc.parentNode.removeChild(sc);
        jsQRPromise = null;
        reject(new Error('JSQR_LOAD_ERR'));
      };
      document.head.appendChild(sc);
    });

    return jsQRPromise;
  }

  /**
   * Kiểm tra và khởi tạo BarcodeDetector hỗ trợ 'qr_code' nếu trình duyệt có sẵn.
   */
  async function createNativeDetector() {
    if (typeof window === 'undefined' || typeof window.BarcodeDetector !== 'function') {
      return null;
    }
    try {
      if (typeof window.BarcodeDetector.getSupportedFormats === 'function') {
        const formats = await window.BarcodeDetector.getSupportedFormats();
        if (!Array.isArray(formats) || formats.indexOf('qr_code') < 0) {
          return null;
        }
      }
      return new window.BarcodeDetector({ formats: ['qr_code'] });
    } catch (e) {
      return null;
    }
  }

  /* ==========================================================================
   * CSS LỚP PHỦ TOÀN MÀN HÌNH (DÙNG BIẾN CSS CỦA APP)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpscan-ov{position:fixed;inset:0;z-index:9999;background:var(--bg,#0f1a14);color:var(--tx,#14231a);display:flex;flex-direction:column;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px)}' +
      '.bpscan-bar{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 14px;background:var(--card,#fff);border-bottom:1px solid var(--bd,#d9e5dd);flex-shrink:0}' +
      '.bpscan-ttl{font-size:16px;font-weight:800;margin:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bpscan-bar-acts{display:flex;align-items:center;gap:6px;flex-shrink:0}' +
      '.bpscan-btn{font:inherit;font-size:14px;font-weight:700;min-height:42px;padding:8px 12px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.bpscan-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpscan-btn.sec{background:var(--card,#fff);color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpscan-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpscan-btn.flash-on{background:var(--warn,#d97706);color:#fff;border-color:var(--warn,#d97706)}' +
      '.bpscan-btn.big{width:100%;min-height:48px;font-size:16px;border-radius:12px}' +
      '.bpscan-stage{position:relative;flex:1;min-height:240px;background:#000;overflow:hidden;display:flex;align-items:center;justify-content:center}' +
      '.bpscan-video{width:100%;height:100%;object-fit:cover;display:block}' +
      '.bpscan-reticle-wrap{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;pointer-events:none}' +
      '.bpscan-reticle{width:min(70vw,260px);height:min(70vw,260px);border-radius:16px;box-shadow:0 0 0 9999px rgba(0,0,0,0.48);position:relative}' +
      '.bpscan-corner{position:absolute;width:28px;height:28px;border:4px solid var(--pri,#2fb26a)}' +
      '.bpscan-corner.tl{top:-2px;left:-2px;border-right:0;border-bottom:0;border-top-left-radius:14px}' +
      '.bpscan-corner.tr{top:-2px;right:-2px;border-left:0;border-bottom:0;border-top-right-radius:14px}' +
      '.bpscan-corner.bl{bottom:-2px;left:-2px;border-right:0;border-top:0;border-bottom-left-radius:14px}' +
      '.bpscan-corner.br{bottom:-2px;right:-2px;border-left:0;border-top:0;border-bottom-right-radius:14px}' +
      '.bpscan-laser{position:absolute;left:12px;right:12px;top:50%;height:2px;background:var(--pri,#2fb26a);opacity:.85;animation:bpscan-line 2.2s ease-in-out infinite}' +
      '@keyframes bpscan-line{0%,100%{transform:translateY(-96px)}50%{transform:translateY(96px)}}' +
      '@media (prefers-reduced-motion:reduce){.bpscan-laser{animation:none}}' +
      '.bpscan-status-pill{position:absolute;top:14px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.68);color:#fff;padding:6px 12px;border-radius:999px;font-size:13.5px;font-weight:600;max-width:90%;text-align:center;pointer-events:none}' +
      '.bpscan-fallback{flex:1;display:flex;align-items:center;justify-content:center;padding:18px;overflow-y:auto}' +
      '.bpscan-fb-card{width:100%;max-width:440px;background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:18px 16px;text-align:center}' +
      '.bpscan-fb-ico{font-size:42px;line-height:1.1;margin-bottom:8px}' +
      '.bpscan-fb-msg{font-size:16px;font-weight:700;margin:0 0 6px;color:var(--tx,#14231a)}' +
      '.bpscan-fb-sub{font-size:14px;color:var(--mut,#5d7066);margin:0 0 14px}' +
      '.bpscan-foot{background:var(--card,#fff);border-top:1px solid var(--bd,#d9e5dd);padding:12px 14px;flex-shrink:0;display:flex;flex-direction:column;gap:8px}' +
      '.bpscan-foot-in{max-width:520px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:8px}' +
      '.bpscan-hint{margin:0;text-align:center;font-size:14px;color:var(--mut,#5d7066)}' +
      '.bpscan-alert{border-radius:12px;padding:10px 12px;font-size:14px;background:var(--warn-bg,#fef3c7);border:1.5px solid var(--dg,#c0392b);color:var(--dg,#c0392b)}' +
      '.bpscan-alert-ttl{font-weight:800;margin-bottom:4px}' +
      '.bpscan-raw{background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:8px;padding:6px 8px;margin:6px 0;font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;word-break:break-all;max-height:76px;overflow-y:auto}' +
      '.bpscan-file-lbl{position:relative;overflow:hidden}' +
      '.bpscan-file-inp{position:absolute;inset:0;opacity:0;cursor:pointer;font-size:100px}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI PHIÊN QUÉT HIỆN TẠI
   * ========================================================================== */
  const state = {
    open: false,
    sessionId: 0,
    lang: 'vi',
    onResult: null,
    overlayEl: null,
    videoEl: null,
    canvasEl: null,
    ctx2d: null,
    stream: null,
    track: null,
    torchSupported: false,
    torchOn: false,
    detector: null,      // BarcodeDetector nếu có
    useJsQR: false,
    timerId: null,
    scanningFrame: false,
    cameraMode: true,    // true = đang dùng camera, false = fallback chọn ảnh
    lastBadText: '',
    lastBadAt: 0,
    prevOverflow: '',
    escHandler: null,
    hideHandler: null
  };

  function stopTracks(stream) {
    if (!stream || typeof stream.getTracks !== 'function') return;
    const tracks = stream.getTracks();
    for (let i = 0; i < tracks.length; i++) {
      try { tracks[i].stop(); } catch (e) {}
    }
  }

  function stopCameraLoop() {
    if (state.timerId !== null) {
      clearTimeout(state.timerId);
      state.timerId = null;
    }
    state.scanningFrame = false;
    if (state.videoEl) {
      try { state.videoEl.pause(); } catch (e) {}
      try { state.videoEl.srcObject = null; } catch (e) {}
    }
    stopTracks(state.stream);
    state.stream = null;
    state.track = null;
    state.torchSupported = false;
    state.torchOn = false;
  }

  function close() {
    state.sessionId++;
    state.open = false;
    stopCameraLoop();

    if (state.escHandler && typeof document !== 'undefined') {
      document.removeEventListener('keydown', state.escHandler);
      state.escHandler = null;
    }
    if (state.hideHandler && typeof window !== 'undefined') {
      window.removeEventListener('pagehide', state.hideHandler);
      state.hideHandler = null;
    }
    if (state.overlayEl && state.overlayEl.parentNode) {
      state.overlayEl.parentNode.removeChild(state.overlayEl);
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.style.overflow = state.prevOverflow;
    }

    state.overlayEl = null;
    state.videoEl = null;
    state.canvasEl = null;
    state.ctx2d = null;
    state.detector = null;
    state.useJsQR = false;
    state.onResult = null;
    state.lastBadText = '';
  }

  /* ==========================================================================
   * CẬP NHẬT UI TRONG LỚP PHỦ
   * ========================================================================== */
  function setStatusPill(text) {
    if (!state.overlayEl) return;
    const pill = state.overlayEl.querySelector('#bpscan-pill');
    if (!pill) return;
    if (text) {
      pill.textContent = text;
      pill.style.display = '';
    } else {
      pill.textContent = '';
      pill.style.display = 'none';
    }
  }

  function clearWarning() {
    if (!state.overlayEl) return;
    const box = state.overlayEl.querySelector('#bpscan-alert-slot');
    if (box) box.innerHTML = '';
    state.lastBadText = '';
  }

  function showWarning(titleText, scannedText, noteText) {
    if (!state.overlayEl) return;
    const slot = state.overlayEl.querySelector('#bpscan-alert-slot');
    if (!slot) return;
    slot.innerHTML =
      '<div class="bpscan-alert" role="alert">' +
        '<div class="bpscan-alert-ttl">' + esc(titleText) + '</div>' +
        (scannedText ? '<div class="bpscan-raw">' + esc(scannedText) + '</div>' : '') +
        (noteText ? '<div style="font-size:13px;margin-bottom:6px">' + esc(noteText) + '</div>' : '') +
        '<button type="button" class="bpscan-btn neu" style="min-height:40px;width:100%" id="bpscan-dismiss-warn">' +
          esc(t(state.lang, 'dismiss_warn')) +
        '</button>' +
      '</div>';
    const btn = slot.querySelector('#bpscan-dismiss-warn');
    if (btn) {
      btn.addEventListener('click', function () {
        clearWarning();
      });
    }
  }

  function updateFlashButton() {
    if (!state.overlayEl) return;
    const btn = state.overlayEl.querySelector('#bpscan-flash');
    if (!btn) return;
    if (!state.torchSupported || !state.cameraMode) {
      btn.style.display = 'none';
      return;
    }
    btn.style.display = 'inline-flex';
    btn.className = 'bpscan-btn ' + (state.torchOn ? 'flash-on' : 'neu');
    btn.setAttribute('aria-pressed', state.torchOn ? 'true' : 'false');
    btn.textContent = t(state.lang, state.torchOn ? 'flash_off' : 'flash_on');
  }

  async function toggleFlash() {
    if (!state.track || !state.torchSupported) return;
    const next = !state.torchOn;
    try {
      await state.track.applyConstraints({ advanced: [{ torch: next }] });
      state.torchOn = next;
      updateFlashButton();
    } catch (e) {
      // Một số máy Android báo hỗ trợ torch nhưng từ chối constraint -> ẩn nút đèn
      state.torchSupported = false;
      state.torchOn = false;
      updateFlashButton();
    }
  }

  function switchToFallbackView(detailMsg) {
    stopCameraLoop();
    state.cameraMode = false;
    updateFlashButton();
    if (!state.overlayEl) return;

    const stage = state.overlayEl.querySelector('#bpscan-stage');
    const fallback = state.overlayEl.querySelector('#bpscan-fallback');
    const hint = state.overlayEl.querySelector('#bpscan-hint');
    const detailEl = state.overlayEl.querySelector('#bpscan-fb-sub');

    if (stage) stage.style.display = 'none';
    if (fallback) fallback.style.display = 'flex';
    if (hint) hint.style.display = 'none';
    if (detailEl && detailMsg) detailEl.textContent = detailMsg;
  }

  function switchToCameraView() {
    state.cameraMode = true;
    if (!state.overlayEl) return;
    const stage = state.overlayEl.querySelector('#bpscan-stage');
    const fallback = state.overlayEl.querySelector('#bpscan-fallback');
    const hint = state.overlayEl.querySelector('#bpscan-hint');
    if (stage) stage.style.display = 'flex';
    if (fallback) fallback.style.display = 'none';
    if (hint) hint.style.display = '';
    updateFlashButton();
  }

  /* ==========================================================================
   * XỬ LÝ KẾT QUẢ GIẢI MÃ & KIỂM TRA AN TOÀN
   * ========================================================================== */
  function handleDecodedValue(rawValue) {
    const val = String(rawValue == null ? '' : rawValue).trim();
    if (!val) return false;

    if (isAllowedUrl(val)) {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        try { navigator.vibrate(50); } catch (e) {}
      }
      const cb = state.onResult;
      close();
      if (typeof cb === 'function') {
        cb(val);
      }
      return true;
    }

    // Mã không phải của BadminPass -> hiển thị cảnh báo + chuỗi đã quét, KHÔNG tự mở
    const now = Date.now();
    if (val !== state.lastBadText || now - state.lastBadAt > 1500) {
      state.lastBadText = val;
      state.lastBadAt = now;
      showWarning(
        t(state.lang, 'not_bp_title'),
        val,
        t(state.lang, 'not_bp_note')
      );
    }
    return false;
  }

  /* ==========================================================================
   * VÒNG QUÉT KHUNG HÌNH CAMERA (8–10 LẦN/GIÂY, CANVAS ~480px)
   * ========================================================================== */
  function scheduleNextFrame(sessionId) {
    if (!state.open || sessionId !== state.sessionId || !state.cameraMode) return;
    state.timerId = setTimeout(function () {
      scanCameraFrame(sessionId);
    }, SCAN_INTERVAL_MS);
  }

  async function scanCameraFrame(sessionId) {
    if (!state.open || sessionId !== state.sessionId || !state.cameraMode) return;
    if (state.scanningFrame) {
      scheduleNextFrame(sessionId);
      return;
    }
    const video = state.videoEl;
    if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      scheduleNextFrame(sessionId);
      return;
    }

    state.scanningFrame = true;
    try {
      let decoded = '';

      if (state.detector) {
        const codes = await state.detector.detect(video);
        if (sessionId !== state.sessionId || !state.open) return;
        if (Array.isArray(codes) && codes.length > 0 && codes[0].rawValue) {
          decoded = String(codes[0].rawValue);
        }
      } else if (state.useJsQR && typeof window.jsQR === 'function') {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        const scale = Math.min(1, MAX_FRAME_SIDE / Math.max(vw, vh));
        const cw = Math.max(1, Math.round(vw * scale));
        const ch = Math.max(1, Math.round(vh * scale));

        if (!state.canvasEl) {
          state.canvasEl = document.createElement('canvas');
          state.ctx2d = state.canvasEl.getContext('2d', { willReadFrequently: true });
        }
        if (state.canvasEl.width !== cw) state.canvasEl.width = cw;
        if (state.canvasEl.height !== ch) state.canvasEl.height = ch;

        state.ctx2d.drawImage(video, 0, 0, cw, ch);
        const imgData = state.ctx2d.getImageData(0, 0, cw, ch);
        const res = window.jsQR(imgData.data, cw, ch, { inversionAttempts: 'dontInvert' });
        if (res && res.data) {
          decoded = String(res.data);
        }
      }

      if (decoded && handleDecodedValue(decoded)) {
        return; // Đã đóng lớp phủ & gọi onResult
      }
    } catch (e) {
      // Bỏ qua lỗi đọc khung hình lẻ để không làm gián đoạn vòng quét
    } finally {
      state.scanningFrame = false;
    }

    scheduleNextFrame(sessionId);
  }

  /* ==========================================================================
   * KHỞI ĐỘNG CAMERA + CHỌN BỘ GIẢI MÃ (BarcodeDetector HOẶC jsQR)
   * ========================================================================== */
  async function startCamera(sessionId) {
    switchToCameraView();
    setStatusPill(t(state.lang, 'opening_camera'));
    clearWarning();

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      switchToFallbackView(t(state.lang, 'cam_denied_detail'));
      return;
    }

    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false
      });
    } catch (err) {
      // Nếu thiết bị không có camera sau (VD: máy tính chỉ có webcam trước), thử mở camera mặc định
      if (err && (err.name === 'OverconstrainedError' || err.name === 'ConstraintNotSatisfiedError')) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (err2) {
          stream = null;
        }
      }
    }

    // Người dùng đã bấm Đóng trong lúc đợi cấp quyền camera -> tắt ngay track để tránh rò rỉ camera
    if (sessionId !== state.sessionId || !state.open) {
      stopTracks(stream);
      return;
    }

    if (!stream) {
      switchToFallbackView(t(state.lang, 'cam_denied_detail'));
      return;
    }

    state.stream = stream;
    const tracks = stream.getVideoTracks();
    state.track = tracks.length ? tracks[0] : null;

    // Kiểm tra hỗ trợ đèn flash (torch)
    state.torchSupported = false;
    state.torchOn = false;
    if (state.track && typeof state.track.getCapabilities === 'function') {
      try {
        const caps = state.track.getCapabilities();
        if (caps && caps.torch) {
          state.torchSupported = true;
        }
      } catch (e) {}
    }
    updateFlashButton();

    const video = state.videoEl;
    if (!video) {
      stopCameraLoop();
      return;
    }
    video.srcObject = stream;
    try {
      await video.play();
    } catch (e) {}

    if (sessionId !== state.sessionId || !state.open) {
      stopCameraLoop();
      return;
    }

    // Ưu tiên BarcodeDetector; nếu không có thì tải jsQR một lần
    const nativeDetector = await createNativeDetector();
    if (sessionId !== state.sessionId || !state.open) return;

    if (nativeDetector) {
      state.detector = nativeDetector;
      state.useJsQR = false;
      setStatusPill('');
      scheduleNextFrame(sessionId);
      return;
    }

    setStatusPill(t(state.lang, 'loading_decoder'));
    try {
      await loadJsQR();
      if (sessionId !== state.sessionId || !state.open) return;
      state.detector = null;
      state.useJsQR = true;
      setStatusPill('');
      scheduleNextFrame(sessionId);
    } catch (e) {
      if (sessionId !== state.sessionId || !state.open) return;
      setStatusPill('');
      showWarning(t(state.lang, 'decoder_err'), '', '');
    }
  }

  /* ==========================================================================
   * GIẢI MÃ ẢNH CHỤP MÃ QR BẰNG jsQR (<input type="file">)
   * ========================================================================== */
  function decodeImageElementWithJsQR(imgEl, jsQR) {
    const nw = imgEl.naturalWidth || imgEl.width || 0;
    const nh = imgEl.naturalHeight || imgEl.height || 0;
    if (!nw || !nh) return '';

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    // Thử ở kích thước vừa (~1024px) trước, nếu chưa thấy thử thêm 512px để bắt tốt ảnh độ phân giải cao
    const sizes = Math.max(nw, nh) > 640 ? [1024, 512] : [Math.max(nw, nh)];

    for (let i = 0; i < sizes.length; i++) {
      const scale = Math.min(1, sizes[i] / Math.max(nw, nh));
      const w = Math.max(1, Math.round(nw * scale));
      const h = Math.max(1, Math.round(nh * scale));
      canvas.width = w;
      canvas.height = h;
      ctx.drawImage(imgEl, 0, 0, w, h);
      const data = ctx.getImageData(0, 0, w, h);
      const res = jsQR(data.data, w, h, { inversionAttempts: 'attemptBoth' });
      if (res && res.data) return String(res.data);
    }
    return '';
  }

  async function handleFilePicked(file) {
    if (!file) return;
    const sessionId = state.sessionId;
    clearWarning();
    setStatusPill(t(state.lang, 'decoding_image'));

    let objUrl = '';
    try {
      const jsQR = await loadJsQR();
      if (sessionId !== state.sessionId || !state.open) return;

      objUrl = URL.createObjectURL(file);
      const img = await new Promise(function (resolve, reject) {
        const im = new Image();
        im.onload = function () { resolve(im); };
        im.onerror = function () { reject(new Error('IMG_LOAD_ERR')); };
        im.src = objUrl;
      });
      if (sessionId !== state.sessionId || !state.open) return;

      const decoded = decodeImageElementWithJsQR(img, jsQR);
      setStatusPill('');
      if (!decoded) {
        showWarning(t(state.lang, 'no_qr_in_img'), '', '');
        return;
      }
      handleDecodedValue(decoded);
    } catch (err) {
      if (sessionId !== state.sessionId || !state.open) return;
      setStatusPill('');
      const msgKey = (err && (err.message === 'JSQR_LOAD_ERR' || err.message === 'JSQR_MISSING'))
        ? 'decoder_err'
        : 'no_qr_in_img';
      showWarning(t(state.lang, msgKey), '', '');
    } finally {
      if (objUrl) {
        try { URL.revokeObjectURL(objUrl); } catch (e) {}
      }
    }
  }

  /* ==========================================================================
   * DỰNG LỚP PHỦ TOÀN MÀN HÌNH & MỞ CAMERA
   * ========================================================================== */
  function buildOverlay() {
    ensureStyles();

    const old = document.getElementById(OVERLAY_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    const ov = document.createElement('div');
    ov.id = OVERLAY_ID;
    ov.className = 'bpscan-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', t(state.lang, 'title'));

    ov.innerHTML =
      '<div class="bpscan-bar">' +
        '<h2 class="bpscan-ttl">' + esc(t(state.lang, 'title')) + '</h2>' +
        '<div class="bpscan-bar-acts">' +
          '<button type="button" class="bpscan-btn neu" id="bpscan-flash" style="display:none" aria-pressed="false">' +
            esc(t(state.lang, 'flash_on')) +
          '</button>' +
          '<button type="button" class="bpscan-btn neu" id="bpscan-close">' +
            esc(t(state.lang, 'close')) +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="bpscan-stage" id="bpscan-stage">' +
        '<video class="bpscan-video" id="bpscan-video" playsinline muted autoplay></video>' +
        '<div class="bpscan-reticle-wrap" aria-hidden="true">' +
          '<div class="bpscan-reticle">' +
            '<span class="bpscan-corner tl"></span>' +
            '<span class="bpscan-corner tr"></span>' +
            '<span class="bpscan-corner bl"></span>' +
            '<span class="bpscan-corner br"></span>' +
            '<div class="bpscan-laser"></div>' +
          '</div>' +
        '</div>' +
        '<div class="bpscan-status-pill" id="bpscan-pill" style="display:none"></div>' +
      '</div>' +

      '<div class="bpscan-fallback" id="bpscan-fallback" style="display:none">' +
        '<div class="bpscan-fb-card">' +
          '<div class="bpscan-fb-ico" aria-hidden="true">📷</div>' +
          '<p class="bpscan-fb-msg">' + esc(t(state.lang, 'no_camera_guide')) + '</p>' +
          '<p class="bpscan-fb-sub" id="bpscan-fb-sub">' + esc(t(state.lang, 'cam_denied_detail')) + '</p>' +
          '<label class="bpscan-btn big bpscan-file-lbl">' +
            '<span>' + esc(t(state.lang, 'pick_image')) + '</span>' +
            '<input type="file" class="bpscan-file-inp" id="bpscan-file-fb" accept="image/*" capture="environment">' +
          '</label>' +
          '<button type="button" class="bpscan-btn sec big" style="margin-top:10px" id="bpscan-retry">' +
            esc(t(state.lang, 'retry_camera')) +
          '</button>' +
        '</div>' +
      '</div>' +

      '<div class="bpscan-foot">' +
        '<div class="bpscan-foot-in">' +
          '<div id="bpscan-alert-slot"></div>' +
          '<p class="bpscan-hint" id="bpscan-hint">' + esc(t(state.lang, 'scan_hint')) + '</p>' +
          '<label class="bpscan-btn sec big bpscan-file-lbl">' +
            '<span>' + esc(t(state.lang, 'pick_image')) + '</span>' +
            '<input type="file" class="bpscan-file-inp" id="bpscan-file-bar" accept="image/*" capture="environment">' +
          '</label>' +
        '</div>' +
      '</div>';

    state.prevOverflow = document.body ? document.body.style.overflow : '';
    if (document.body) document.body.style.overflow = 'hidden';
    document.body.appendChild(ov);

    state.overlayEl = ov;
    state.videoEl = ov.querySelector('#bpscan-video');
    if (state.videoEl) {
      state.videoEl.setAttribute('playsinline', '');
      state.videoEl.setAttribute('muted', '');
      state.videoEl.muted = true;
    }

    const closeBtn = ov.querySelector('#bpscan-close');
    if (closeBtn) closeBtn.addEventListener('click', close);

    const flashBtn = ov.querySelector('#bpscan-flash');
    if (flashBtn) flashBtn.addEventListener('click', toggleFlash);

    const retryBtn = ov.querySelector('#bpscan-retry');
    if (retryBtn) {
      retryBtn.addEventListener('click', function () {
        startCamera(state.sessionId);
      });
    }

    const bindFile = function (sel) {
      const inp = ov.querySelector(sel);
      if (!inp) return;
      inp.addEventListener('change', function () {
        const f = this.files && this.files[0];
        this.value = '';
        if (f) handleFilePicked(f);
      });
    };
    bindFile('#bpscan-file-fb');
    bindFile('#bpscan-file-bar');

    state.escHandler = function (ev) {
      if (ev && (ev.key === 'Escape' || ev.keyCode === 27)) {
        close();
      }
    };
    document.addEventListener('keydown', state.escHandler);

    state.hideHandler = function () {
      close();
    };
    window.addEventListener('pagehide', state.hideHandler);
  }

  /**
   * Mở lớp phủ quét mã QR toàn màn hình.
   * @param {{ lang?: 'vi'|'en'|'ja', onResult?: (url: string) => void }} opts
   */
  function open(opts) {
    const o = opts || {};
    if (state.open) close();

    state.sessionId++;
    state.open = true;
    state.lang = pickLang(o.lang);
    state.onResult = typeof o.onResult === 'function' ? o.onResult : null;
    state.lastBadText = '';
    state.lastBadAt = 0;

    buildOverlay();
    startCamera(state.sessionId);
  }

  return Object.freeze({
    T: T,
    open: open,
    close: close,
    isAllowedUrl: isAllowedUrl
  });
}));