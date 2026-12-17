/**
 * BadminPass — Hướng dẫn từng bước kiểu "chấm sáng" (spotlight tour) (window.BPDemoTour)
 * - UMD thuần ES2018 (window.BPDemoTour trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - Phủ nền tối mờ và khoét sáng quanh phần tử target bằng box-shadow 0 0 0 9999px rgba(0,0,0,.55),
 *   tự cập nhật vị trí khi cuộn trang hoặc xoay màn hình, không tràn màn hình 375px.
 * - Tự bỏ qua các bước mà phần tử target không tồn tại; bấm Esc để bỏ qua; dọn sạch listener sau khi kết thúc.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPDemoTour = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-demo-tour-css';
  const ROOT_ID = 'bp-demo-tour-root';
  const SPOT_PAD = 6;
  const VIEW_MARGIN = 12;

  /* ==========================================================================
   * BẢNG NGÔN NGỮ 3 BỘ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      btn_next: 'Tiếp ({cur}/{total})',
      btn_done: 'Xong',
      btn_skip: 'Bỏ qua',
      step_counter: 'Bước {cur}/{total}',
      s1_title: 'Tab VĐV',
      s1_text: 'Điểm danh ai có mặt hôm nay, thêm thành viên hoặc khách vãng lai chỉ với một chạm.',
      s2_title: 'Bốc thăm',
      s2_text: 'Bấm để chia cặp công bằng cho các sân trống, sau đó nhập điểm hoặc chọn đội thắng khi đánh xong.',
      s3_title: 'Tính tiền',
      s3_text: 'Tự chia tiền sân, cầu, nước theo buổi và gửi mã VietQR cho từng thành viên.',
      s4_title: 'Tổng kết',
      s4_text: 'Xem bảng xếp hạng Elo tự động, giải tháng và sao lưu dữ liệu CLB.',
      s5_title: 'Chế độ dùng thử',
      s5_text: 'Đây là CLB mẫu, dữ liệu chỉ ở trên máy. Bấm \'Tạo CLB thật\' khi sẵn sàng.'
    },
    en: {
      btn_next: 'Next ({cur}/{total})',
      btn_done: 'Done',
      btn_skip: 'Skip',
      step_counter: 'Step {cur}/{total}',
      s1_title: 'Players tab',
      s1_text: 'Check in who is present today, add club members or walk-in guests in one tap.',
      s2_title: 'Draw tab',
      s2_text: 'Tap to pair players fairly onto open courts, then record scores when a match finishes.',
      s3_title: 'Split Bill',
      s3_text: 'Automatically split court and shuttle fees and send VietQR payment codes to members.',
      s4_title: 'Rankings',
      s4_text: 'View club Elo standings, monthly league tables, and backup options.',
      s5_title: 'Demo mode',
      s5_text: 'This is a demo club stored only on your device. Tap \'Create real club\' when ready.'
    },
    ja: {
      btn_next: '次へ ({cur}/{total})',
      btn_done: '完了',
      btn_skip: 'スキップ',
      step_counter: 'ステップ {cur}/{total}',
      s1_title: 'メンバータブ',
      s1_text: '本日の参加者をチェックし、メンバーやゲストをすぐ追加できます。',
      s2_title: '組み合わせ',
      s2_text: 'タップして空きコートに自動でペアを配置し、試合後にスコアを入力します。',
      s3_title: '会計',
      s3_text: 'コート代やシャトル代を自動計算し、メンバーへQRコードを送れます。',
      s4_title: '成績表',
      s4_text: 'Eloランキング、月間リーグ、バックアップ機能を確認できます。',
      s5_title: 'デモモード',
      s5_text: 'これはデモクラブです（データはこの端末内のみ）。準備ができたら「本番クラブを作成」を押してください。'
    }
  };

  function pickLang(lg) {
    return (lg && T[lg]) ? lg : 'vi';
  }

  function t(lang, key) {
    const lg = pickLang(lang);
    return (T[lg] && T[lg][key]) || (T.vi && T.vi[key]) || String(key);
  }

  function tf(lang, key, vars) {
    let s = t(lang, key);
    if (vars) {
      Object.keys(vars).forEach(function (k) {
        s = s.split('{' + k + '}').join(String(vars[k]));
      });
    }
    return s;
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
   * Trả về 5 bước hướng dẫn mặc định theo ngôn ngữ (vi / en / ja).
   */
  function defaultSteps(lang) {
    const lg = pickLang(lang);
    return [
      { target: '#nav button:nth-child(1)', title: t(lg, 's1_title'), text: t(lg, 's1_text') },
      { target: '#nav button:nth-child(2)', title: t(lg, 's2_title'), text: t(lg, 's2_text') },
      { target: '#nav button:nth-child(3)', title: t(lg, 's3_title'), text: t(lg, 's3_text') },
      { target: '#nav button:nth-child(4)', title: t(lg, 's4_title'), text: t(lg, 's4_text') },
      { target: '#demo-banner',             title: t(lg, 's5_title'), text: t(lg, 's5_text') }
    ];
  }

  /* ==========================================================================
   * CSS TỰ CHÈN 1 LẦN (ID RIÊNG, BIẾN MÀU CÓ SẴN, Z-INDEX >= 9000)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpdt-root{position:fixed;inset:0;z-index:9500;pointer-events:none;font:15px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI","Hiragino Sans","Noto Sans JP",Roboto,sans-serif}' +
      '.bpdt-blocker{position:fixed;inset:0;z-index:9501;background:transparent;pointer-events:auto}' +
      '.bpdt-spot{position:fixed;z-index:9502;border-radius:12px;border:2px solid var(--pri,#118a4a);box-shadow:0 0 0 9999px rgba(0,0,0,.55);pointer-events:none;transition:top .18s ease,left .18s ease,width .18s ease,height .18s ease}' +
      '.bpdt-tip{position:fixed;z-index:9503;pointer-events:auto;width:min(340px,calc(100vw - 24px));max-width:calc(100vw - 24px);background:var(--card,#fff);color:var(--tx,#14231a);border:1.5px solid var(--pri,#118a4a);border-radius:14px;padding:14px;box-shadow:0 12px 32px rgba(0,0,0,.32)}' +
      '.bpdt-arrow{position:absolute;width:12px;height:12px;background:var(--card,#fff);border-left:1.5px solid var(--pri,#118a4a);border-top:1.5px solid var(--pri,#118a4a);transform:rotate(45deg);pointer-events:none}' +
      '.bpdt-arrow.top{top:-7px}' +
      '.bpdt-arrow.bottom{bottom:-7px;transform:rotate(225deg)}' +
      '.bpdt-meta{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px}' +
      '.bpdt-step-pill{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:800;background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a)}' +
      '.bpdt-ttl{font-size:16px;font-weight:800;margin:0 0 4px;color:var(--tx,#14231a)}' +
      '.bpdt-txt{font-size:14.5px;color:var(--mut,#5d7066);margin:0 0 12px;line-height:1.45}' +
      '.bpdt-acts{display:flex;align-items:center;justify-content:space-between;gap:8px}' +
      '.bpdt-btn{font:inherit;font-size:14.5px;font-weight:700;min-height:42px;padding:8px 14px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center}' +
      '.bpdt-btn.skip{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpdt-btn:focus-visible{outline:3px solid var(--pri,#118a4a);outline-offset:2px}' +
      '@media (prefers-reduced-motion:reduce){.bpdt-spot{transition:none}}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI & VỊ TRÍ CHẤM SÁNG
   * ========================================================================== */
  const state = {
    active: false,
    lang: 'vi',
    steps: [],
    index: 0,
    onEnd: null,
    rootEl: null,
    spotEl: null,
    tipEl: null,
    arrowEl: null,
    rafId: 0,
    onReposition: null,
    onKeyDown: null
  };

  function queryTarget(selector) {
    if (typeof document === 'undefined' || !selector || typeof selector !== 'string') return null;
    try {
      const el = document.querySelector(selector);
      if (!el) return null;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 && rect.height <= 0) return null;
      return el;
    } catch (e) {
      return null;
    }
  }

  function isElementInViewport(rect) {
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    const vw = window.innerWidth || document.documentElement.clientWidth || 0;
    return rect.top >= 16 && rect.bottom <= vh - 16 && rect.left >= 0 && rect.right <= vw;
  }

  function schedulePosition() {
    if (!state.active) return;
    if (state.rafId) return;
    const raf = window.requestAnimationFrame || function (fn) { return setTimeout(fn, 16); };
    state.rafId = raf(function () {
      state.rafId = 0;
      positionCurrent();
    });
  }

  function positionCurrent() {
    if (!state.active || !state.spotEl || !state.tipEl) return;
    const step = state.steps[state.index];
    if (!step) {
      finish(true);
      return;
    }

    const targetEl = queryTarget(step.target);
    if (!targetEl) {
      // Nếu phần tử biến mất giữa chừng -> tự bỏ qua bước này
      advanceStep(1);
      return;
    }

    const rect = targetEl.getBoundingClientRect();
    const vw = window.innerWidth || document.documentElement.clientWidth || 375;
    const vh = window.innerHeight || document.documentElement.clientHeight || 667;

    const spotLeft = Math.max(2, Math.round(rect.left - SPOT_PAD));
    const spotTop = Math.max(2, Math.round(rect.top - SPOT_PAD));
    const spotRight = Math.min(vw - 2, Math.round(rect.right + SPOT_PAD));
    const spotBottom = Math.min(vh - 2, Math.round(rect.bottom + SPOT_PAD));
    const spotW = Math.max(24, spotRight - spotLeft);
    const spotH = Math.max(24, spotBottom - spotTop);

    state.spotEl.style.left = spotLeft + 'px';
    state.spotEl.style.top = spotTop + 'px';
    state.spotEl.style.width = spotW + 'px';
    state.spotEl.style.height = spotH + 'px';

    // Đo kích thước thực của hộp chú thích để đặt trên hoặc dưới không tràn màn hình 375px
    const tipRect = state.tipEl.getBoundingClientRect();
    const tipW = tipRect.width || Math.min(340, vw - VIEW_MARGIN * 2);
    const tipH = tipRect.height || 160;
    const gap = 12;

    const spaceBelow = vh - (spotTop + spotH) - VIEW_MARGIN;
    const spaceAbove = spotTop - VIEW_MARGIN;

    let placeBelow = true;
    if (spaceBelow >= tipH + gap) {
      placeBelow = true;
    } else if (spaceAbove >= tipH + gap) {
      placeBelow = false;
    } else {
      placeBelow = spaceBelow >= spaceAbove;
    }

    let tipTop = placeBelow ? (spotTop + spotH + gap) : (spotTop - tipH - gap);
    tipTop = Math.max(VIEW_MARGIN, Math.min(vh - tipH - VIEW_MARGIN, Math.round(tipTop)));

    const targetCenterX = spotLeft + spotW / 2;
    let tipLeft = Math.round(targetCenterX - tipW / 2);
    tipLeft = Math.max(VIEW_MARGIN, Math.min(vw - tipW - VIEW_MARGIN, tipLeft));

    state.tipEl.style.left = tipLeft + 'px';
    state.tipEl.style.top = tipTop + 'px';

    if (state.arrowEl) {
      state.arrowEl.className = 'bpdt-arrow ' + (placeBelow ? 'top' : 'bottom');
      const arrowLeft = Math.max(18, Math.min(tipW - 30, Math.round(targetCenterX - tipLeft - 6)));
      state.arrowEl.style.left = arrowLeft + 'px';
    }
  }

  function renderStep() {
    if (!state.active || !state.tipEl) return;
    const step = state.steps[state.index];
    if (!step) {
      finish(true);
      return;
    }

    const targetEl = queryTarget(step.target);
    if (!targetEl) {
      advanceStep(1);
      return;
    }

    const cur = state.index + 1;
    const total = state.steps.length;
    const isLast = (cur === total);
    const nextLabel = isLast
      ? t(state.lang, 'btn_done')
      : tf(state.lang, 'btn_next', { cur: cur + 1, total: total });   // nút chỉ bước kế tiếp: Tiếp (2/5)

    state.tipEl.innerHTML =
      '<div class="bpdt-arrow top" id="bpdt-arrow" aria-hidden="true"></div>' +
      '<div class="bpdt-meta">' +
        '<span class="bpdt-step-pill">' + esc(tf(state.lang, 'step_counter', { cur: cur, total: total })) + '</span>' +
      '</div>' +
      '<div class="bpdt-ttl">' + esc(step.title || '') + '</div>' +
      '<p class="bpdt-txt">' + esc(step.text || '') + '</p>' +
      '<div class="bpdt-acts">' +
        '<button type="button" class="bpdt-btn skip" id="bpdt-skip">' + esc(t(state.lang, 'btn_skip')) + '</button>' +
        '<button type="button" class="bpdt-btn" id="bpdt-next">' + esc(nextLabel) + '</button>' +
      '</div>';

    state.arrowEl = state.tipEl.querySelector('#bpdt-arrow');

    const skipBtn = state.tipEl.querySelector('#bpdt-skip');
    if (skipBtn) {
      skipBtn.addEventListener('click', function () {
        finish(false);
      });
    }

    const nextBtn = state.tipEl.querySelector('#bpdt-next');
    if (nextBtn) {
      nextBtn.addEventListener('click', function () {
        if (isLast) finish(true);
        else advanceStep(1);
      });
      try { nextBtn.focus({ preventScroll: true }); } catch (e) {}
    }

    // Nếu phần tử target nằm ngoài vùng nhìn thấy thì cuộn mượt tới nó rồi định vị lại
    const rect = targetEl.getBoundingClientRect();
    if (!isElementInViewport(rect) && typeof targetEl.scrollIntoView === 'function') {
      try {
        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      } catch (e) {
        try { targetEl.scrollIntoView(true); } catch (e2) {}
      }
      setTimeout(positionCurrent, 180);
      setTimeout(positionCurrent, 420);
    }

    positionCurrent();
  }

  function advanceStep(delta) {
    let nextIdx = state.index + delta;
    while (nextIdx < state.steps.length) {
      if (queryTarget(state.steps[nextIdx].target)) {
        state.index = nextIdx;
        renderStep();
        return;
      }
      nextIdx++;
    }
    finish(true);
  }

  function cleanupDomAndListeners() {
    if (state.rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
      window.cancelAnimationFrame(state.rafId);
    }
    state.rafId = 0;

    if (state.onReposition && typeof window !== 'undefined') {
      window.removeEventListener('scroll', state.onReposition, true);
      window.removeEventListener('resize', state.onReposition);
      window.removeEventListener('orientationchange', state.onReposition);
      state.onReposition = null;
    }
    if (state.onKeyDown && typeof document !== 'undefined') {
      document.removeEventListener('keydown', state.onKeyDown);
      state.onKeyDown = null;
    }
    if (state.rootEl && state.rootEl.parentNode) {
      state.rootEl.parentNode.removeChild(state.rootEl);
    }

    state.active = false;
    state.rootEl = null;
    state.spotEl = null;
    state.tipEl = null;
    state.arrowEl = null;
    state.steps = [];
    state.index = 0;
  }

  function finish(completed) {
    const cb = state.onEnd;
    state.onEnd = null;
    cleanupDomAndListeners();
    if (typeof cb === 'function') {
      cb({ completed: Boolean(completed), skipped: !completed });
    }
  }

  function stop() {
    state.onEnd = null;
    cleanupDomAndListeners();
  }

  /* ==========================================================================
   * KHỞI ĐỘNG HƯỚNG DẪN: BPDemoTour.start({ lang, steps, onEnd })
   * ========================================================================== */
  function start(opts) {
    if (typeof document === 'undefined' || !document.body) return false;
    const o = opts || {};

    // Dọn phiên trước nếu đang mở
    if (state.active) stop();

    const lang = pickLang(o.lang);
    const rawSteps = (Array.isArray(o.steps) && o.steps.length) ? o.steps : defaultSteps(lang);

    // Lọc bỏ ngay những bước mà phần tử target không tồn tại trên trang
    const validSteps = [];
    for (let i = 0; i < rawSteps.length; i++) {
      const s = rawSteps[i];
      if (!s || !s.target) continue;
      if (queryTarget(s.target)) {
        validSteps.push({
          target: String(s.target),
          title: String(s.title || ''),
          text: String(s.text || '')
        });
      }
    }

    if (!validSteps.length) {
      if (typeof o.onEnd === 'function') {
        o.onEnd({ completed: false, skipped: true });
      }
      return false;
    }

    ensureStyles();

    const old = document.getElementById(ROOT_ID);
    if (old && old.parentNode) old.parentNode.removeChild(old);

    const root = document.createElement('div');
    root.id = ROOT_ID;
    root.className = 'bpdt-root';

    const blocker = document.createElement('div');
    blocker.className = 'bpdt-blocker';
    blocker.addEventListener('click', function (ev) {
      ev.stopPropagation();
    });

    const spot = document.createElement('div');
    spot.className = 'bpdt-spot';
    spot.setAttribute('aria-hidden', 'true');

    const tip = document.createElement('div');
    tip.className = 'bpdt-tip';
    tip.setAttribute('role', 'dialog');
    tip.setAttribute('aria-modal', 'true');

    root.appendChild(blocker);
    root.appendChild(spot);
    root.appendChild(tip);
    document.body.appendChild(root);

    state.active = true;
    state.lang = lang;
    state.steps = validSteps;
    state.index = 0;
    state.onEnd = typeof o.onEnd === 'function' ? o.onEnd : null;
    state.rootEl = root;
    state.spotEl = spot;
    state.tipEl = tip;

    state.onReposition = function () {
      schedulePosition();
    };
    window.addEventListener('scroll', state.onReposition, true);
    window.addEventListener('resize', state.onReposition);
    window.addEventListener('orientationchange', state.onReposition);

    state.onKeyDown = function (ev) {
      if (!state.active) return;
      if (ev && (ev.key === 'Escape' || ev.keyCode === 27)) {
        ev.preventDefault();
        finish(false);
      }
    };
    document.addEventListener('keydown', state.onKeyDown);

    renderStep();
    return true;
  }

  function isRunning() {
    return state.active;
  }

  return Object.freeze({
    T: T,
    defaultSteps: defaultSteps,
    start: start,
    stop: stop,
    isRunning: isRunning
  });
}));