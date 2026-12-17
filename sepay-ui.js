/**
 * BadminPass — Module giao diện "⚡ Tự xác nhận chuyển khoản (tuỳ chọn)" qua SePay (window.BPSepay)
 * - UMD thuần ES2018 (window.BPSepay trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - Chỉ hiển thị khi ctx.role === 'owner' (chủ CLB); vai trò khác không vẽ gì.
 * - Gọi BPSepay.card(el, ctx) với ctx = { lang, role, api(path, body), toast }.
 * - Dùng các biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win / --ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPSepay = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-sepay-css';
  const SEPAY_API_PATH = '/api/club/sepay';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ 3 BỘ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      title: '⚡ Tự xác nhận chuyển khoản (tuỳ chọn)',
      loading: 'Đang kiểm tra trạng thái SePay…',
      retry: 'Thử lại',
      refresh: '↻ Làm mới',
      status_on: 'Đang bật',
      status_off: 'Đang tắt',

      intro_1: 'Khi bật, tiền về đúng nội dung và đúng số tiền thì app tự đánh dấu "Đã nhận" và báo cho VĐV.',
      intro_2: 'Cần tài khoản SePay (sepay.vn) nối với tài khoản ngân hàng nhận tiền của CLB; SePay có gói miễn phí giới hạn số giao dịch/tháng, nhiều hơn thì SePay thu phí — CLB tự trả cho SePay, BadminPass không thu gì.',
      intro_3: 'Chuyển sai số tiền thì app không tự xác nhận, chủ CLB tự kiểm.',
      btn_enable: '⚡ Bật tự xác nhận',
      enabling: 'Đang bật…',
      no_bank_err: 'Nhập tài khoản nhận tiền ở trên trước.',

      setup_title: '🔧 Cài đặt Webhook trên SePay',
      setup_step1: 'Vào my.sepay.vn → Tích hợp (Integrations) → Webhooks → "Thêm webhook".',
      setup_step2_pre: 'Bước Cơ bản: URL =',
      setup_step2_post: 'Loại sự kiện: Tiền vào; Content-Type để application/json; bật "Tự gửi lại khi máy chủ lỗi".',
      setup_step3: 'Bước Tài khoản: chọn tài khoản ngân hàng nhận tiền của CLB. KHÔNG bật "Bỏ qua giao dịch không có code".',
      setup_step4_pre: 'Bước Bảo mật: chọn API Key → dán khoá:',
      setup_key_warn: '⚠️ Khoá chỉ hiện một lần. Không gửi cho người khác.',
      setup_step5: 'Lưu. Trong menu ⋮ của webhook bấm "Gửi thử" → dòng "Lần nhận gần nhất" ở đây cập nhật. Sau đó chuyển thử một khoản tiền sân nhỏ thật để thấy app tự xác nhận.',
      btn_copy: 'Sao chép',
      btn_setup_done: '✓ Tôi đã dán xong trên SePay',
      toast_copied: 'Đã sao chép.',

      last_hook_lbl: 'Lần nhận gần nhất:',
      last_hook_never: 'Chưa nhận lần nào',
      hook_url_lbl: 'Địa chỉ Webhook:',
      btn_rotate: '🔄 Đổi khoá API',
      btn_disable: 'Tắt',
      working: 'Đang xử lý…',

      events_title: 'Giao dịch gần nhất',
      events_empty: 'Chưa có giao dịch tiền vào nào từ SePay.',
      ev_paid: '✅ Đã tự xác nhận · {name} · {amount}',
      ev_paid_noname: '✅ Đã tự xác nhận · {amount}',
      ev_amount_mismatch: '⚠️ Sai số tiền ({amount}) — kiểm tra tay',
      ev_multi: '⚠️ Nhiều mã trong một lần chuyển',
      ev_already_paid: '⚠️ Khoản này đã nhận trước đó — có thể chuyển 2 lần',
      ev_no_match: 'Tiền vào không có mã BadminPass',
      ev_wrong_account: '⚠️ Sai tài khoản nhận',

      confirm_rotate_title: 'Đổi khoá API SePay?',
      confirm_rotate_body: 'Khoá cũ sẽ hết hiệu lực ngay lập tức. Bạn cần dán khoá mới vào cấu hình Webhook trên my.sepay.vn.',
      confirm_rotate_ok: 'Đổi khoá ngay',
      btn_cancel: 'Huỷ',

      toast_enabled: 'Đã bật tự xác nhận chuyển khoản.',
      toast_rotated: 'Đã tạo khoá API mới. Hãy dán khoá này vào SePay.',
      toast_disabled: 'Đã tắt tự xác nhận chuyển khoản.',
      err_NETWORK: 'Không kết nối được máy chủ. Vui lòng thử lại.',
      err_NOT_OWNER: 'Chỉ chủ CLB mới được thay đổi cài đặt này.',
      err_GENERIC: 'Có lỗi xảy ra ({code}). Vui lòng thử lại.'
    },
    en: {
      title: '⚡ Auto-confirm bank transfers (optional)',
      loading: 'Checking SePay status…',
      retry: 'Try again',
      refresh: '↻ Refresh',
      status_on: 'Enabled',
      status_off: 'Disabled',

      intro_1: 'When enabled, incoming transfers with the exact memo code and amount are automatically marked "Paid" and the player is notified.',
      intro_2: 'Requires a SePay account (sepay.vn) connected to your club bank account; SePay offers a free monthly quota and charges directly above it — BadminPass charges nothing.',
      intro_3: 'Transfers with a mismatched amount are never auto-confirmed; the club owner checks them manually.',
      btn_enable: '⚡ Enable auto-confirm',
      enabling: 'Enabling…',
      no_bank_err: 'Please enter the club receiving bank account above first.',

      setup_title: '🔧 Set up Webhook on SePay',
      setup_step1: 'Open my.sepay.vn → Integrations → Webhooks → "Add webhook".',
      setup_step2_pre: 'Basic step: URL =',
      setup_step2_post: 'Event type: Money in; Content-Type: application/json; turn on "Retry on server error".',
      setup_step3: 'Account step: select the club receiving bank account. Do NOT enable "Ignore transactions without code".',
      setup_step4_pre: 'Security step: choose API Key → paste key:',
      setup_key_warn: '⚠️ This key is shown only once. Never share it with anyone.',
      setup_step5: 'Save. From the webhook ⋮ menu tap "Send test" → "Last received" below will update. Then try a small real transfer to see auto-confirm in action.',
      btn_copy: 'Copy',
      btn_setup_done: '✓ Done pasting into SePay',
      toast_copied: 'Copied.',

      last_hook_lbl: 'Last received:',
      last_hook_never: 'Never received yet',
      hook_url_lbl: 'Webhook URL:',
      btn_rotate: '🔄 Rotate API key',
      btn_disable: 'Turn off',
      working: 'Working…',

      events_title: 'Recent transfers',
      events_empty: 'No incoming SePay events yet.',
      ev_paid: '✅ Auto-confirmed · {name} · {amount}',
      ev_paid_noname: '✅ Auto-confirmed · {amount}',
      ev_amount_mismatch: '⚠️ Wrong amount ({amount}) — check manually',
      ev_multi: '⚠️ Multiple codes in one transfer',
      ev_already_paid: '⚠️ Already paid earlier — possible duplicate transfer',
      ev_no_match: 'Incoming transfer without a BadminPass code',
      ev_wrong_account: '⚠️ Wrong receiving account',

      confirm_rotate_title: 'Rotate SePay API key?',
      confirm_rotate_body: 'The old key stops working immediately. You will need to paste the new key into your webhook on my.sepay.vn.',
      confirm_rotate_ok: 'Rotate key',
      btn_cancel: 'Cancel',

      toast_enabled: 'Auto-confirm enabled.',
      toast_rotated: 'New API key generated. Paste it into SePay.',
      toast_disabled: 'Auto-confirm turned off.',
      err_NETWORK: 'Could not reach the server. Please try again.',
      err_NOT_OWNER: 'Only the club owner can change this setting.',
      err_GENERIC: 'Something went wrong ({code}). Please try again.'
    },
    ja: {
      title: '⚡ 銀行振込の自動確認（任意）',
      loading: 'SePay連携の状態を確認中…',
      retry: '再試行',
      refresh: '↻ 更新',
      status_on: '有効',
      status_off: '無効',

      intro_1: '有効にすると、振込コードと金額が一致する入金があった際に自動で「確認済み」になり、選手へ通知されます。',
      intro_2: 'クラブの受取口座を連携したSePayアカウント（sepay.vn）が必要です。SePayには月間無料枠があり、超過分はSePayへ直接お支払いください（BadminPassは無料です）。',
      intro_3: '金額が一致しない振込は自動確認されません。管理者が手動で確認してください。',
      btn_enable: '⚡ 自動確認を有効にする',
      enabling: '有効化中…',
      no_bank_err: '先に上の振込先口座を登録してください。',

      setup_title: '🔧 SePayでのWebhook設定手順',
      setup_step1: 'my.sepay.vn → Integrations → Webhooks →「Webhookを追加」を開きます。',
      setup_step2_pre: '基本設定：URL =',
      setup_step2_post: 'イベント種別：入金（Money in）、Content-Type：application/json、「サーバーエラー時に再送」をオンにします。',
      setup_step3: '口座設定：クラブの受取口座を選択。「コードなしの取引を無視」はオフのままにしてください。',
      setup_step4_pre: 'セキュリティ：API Keyを選択して下のキーを貼り付けます：',
      setup_key_warn: '⚠️ このキーは一度しか表示されません。他の人に共有しないでください。',
      setup_step5: '保存後、Webhookの ⋮ メニューから「テスト送信」を押すと下の「最終受信」が更新されます。その後、少額の振込で自動確認をお試しください。',
      btn_copy: 'コピー',
      btn_setup_done: '✓ SePayへの設定が完了しました',
      toast_copied: 'コピーしました。',

      last_hook_lbl: '最終受信:',
      last_hook_never: 'まだ受信していません',
      hook_url_lbl: 'Webhook URL:',
      btn_rotate: '🔄 APIキーを再発行',
      btn_disable: '無効にする',
      working: '処理中…',

      events_title: '最近の入金イベント',
      events_empty: 'SePayからの入金イベントはまだありません。',
      ev_paid: '✅ 自動確認済み · {name} · {amount}',
      ev_paid_noname: '✅ 自動確認済み · {amount}',
      ev_amount_mismatch: '⚠️ 金額不一致（{amount}）— 手動確認が必要',
      ev_multi: '⚠️ 1回の振込に複数コードが含まれています',
      ev_already_paid: '⚠️ すでに確認済みの項目です — 二重振込の可能性',
      ev_no_match: 'BadminPassコードのない入金',
      ev_wrong_account: '⚠️ 受取口座が一致しません',

      confirm_rotate_title: 'APIキーを再発行しますか？',
      confirm_rotate_body: '古いキーは直ちに無効になります。新しいキーを my.sepay.vn のWebhook設定へ貼り付け直してください。',
      confirm_rotate_ok: '再発行する',
      btn_cancel: 'キャンセル',

      toast_enabled: '自動確認を有効にしました。',
      toast_rotated: '新しいAPIキーを発行しました。SePayへ貼り付けてください。',
      toast_disabled: '自動確認を無効にしました。',
      err_NETWORK: 'サーバーに接続できませんでした。もう一度お試しください。',
      err_NOT_OWNER: 'クラブ管理者のみ変更できます。',
      err_GENERIC: 'エラーが発生しました（{code}）。もう一度お試しください。'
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

  function tf(ctx, key, vars) {
    let s = t(ctx, key);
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
   * Định dạng tiền Đồng Việt Nam (số nguyên): 60.000đ (vi), 60,000 VND (en), 60,000ドン (ja).
   */
  function formatVnd(amount, lang) {
    const n = Number.isFinite(Number(amount)) ? Math.trunc(Number(amount)) : 0;
    const lg = (lang && T[lang]) ? lang : 'vi';
    const sign = n < 0 ? '-' : '';
    const sep = lg === 'vi' ? '.' : ',';
    const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    if (lg === 'en') return sign + digits + ' VND';
    if (lg === 'ja') return sign + digits + 'ドン';
    return sign + digits + 'đ';
  }

  /**
   * Định dạng thời gian gọn "hh:mm dd/mm".
   */
  function formatTimeDm(ms) {
    if (!ms) return '';
    const d = new Date(Number(ms));
    if (isNaN(d.getTime())) return '';
    const p = function (v) { return String(v).padStart(2, '0'); };
    return p(d.getHours()) + ':' + p(d.getMinutes()) + ' ' + p(d.getDate()) + '/' + p(d.getMonth() + 1);
  }

  function unpackRes(res) {
    if (!res || typeof res !== 'object') return { ok: false, status: 0, j: { ok: false, code: 'NETWORK' } };
    if (res.j && typeof res.j === 'object') {
      const st = typeof res.status === 'number' ? res.status : (res.ok ? 200 : 0);
      return { ok: Boolean(res.ok), status: st, j: res.j };
    }
    if (res.json && typeof res.json === 'object') {
      const st = typeof res.status === 'number' ? res.status : 200;
      return { ok: st >= 200 && st < 300, status: st, j: res.json };
    }
    return { ok: Boolean(res.ok), status: res.ok ? 200 : 400, j: res };
  }

  function notify(ctx, msg) {
    if (ctx && typeof ctx.toast === 'function') ctx.toast(msg);
  }

  function copyText(ctx, text) {
    const val = String(text == null ? '' : text);
    let copied = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, val.length);
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}

    if (copied) {
      notify(ctx, t(ctx, 'toast_copied'));
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(val).then(function () {
          notify(ctx, t(ctx, 'toast_copied'));
        }, function () {});
      }
    } catch (e) {}
  }

  /* ==========================================================================
   * CSS TỰ CHÈN 1 LẦN (ID RIÊNG, BIẾN MÀU CÓ SẴN, 375PX KHÔNG TRÀN)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpsp-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpsp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}' +
      '.bpsp-ttl{font-size:16.5px;font-weight:800;margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}' +
      '.bpsp-mut{color:var(--mut,#5d7066);font-size:14px;margin:4px 0}' +
      '.bpsp-pill{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpsp-pill.on{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border-color:var(--pri,#118a4a)}' +
      '.bpsp-list{margin:8px 0 12px;padding-left:18px;font-size:14px;color:var(--tx,#14231a)}' +
      '.bpsp-list li{margin:5px 0}' +
      '.bpsp-box{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 12px;margin:8px 0}' +
      '.bpsp-box.ok{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpsp-box.err{background:var(--warn-bg,#fef3c7);border-color:var(--dg,#c0392b);color:var(--dg,#c0392b);font-weight:600}' +
      '.bpsp-setup{background:var(--bg,#f3f7f4);border:1.5px solid var(--pri,#118a4a);border-radius:12px;padding:12px;margin:10px 0}' +
      '.bpsp-steps{margin:8px 0 0;padding-left:18px;font-size:14px}' +
      '.bpsp-steps li{margin:8px 0;line-height:1.5}' +
      '.bpsp-copy-row{display:flex;align-items:center;gap:6px;margin:6px 0;flex-wrap:wrap}' +
      '.bpsp-code{flex:1;min-width:180px;display:block;font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:8px;padding:7px 9px;word-break:break-all;overflow-wrap:anywhere;user-select:all}' +
      '.bpsp-danger-note{color:var(--dg,#c0392b);font-weight:800;font-size:13.5px;margin:4px 0}' +
      '.bpsp-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpsp-between{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '.bpsp-btn{font:inherit;font-size:14px;font-weight:700;min-height:42px;padding:8px 12px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.bpsp-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpsp-btn.big{width:100%;min-height:46px;font-size:15.5px;border-radius:12px}' +
      '.bpsp-btn.sec{background:transparent;color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpsp-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpsp-btn.dg{background:transparent;color:var(--dg,#c0392b);border:1.5px solid var(--dg,#c0392b)}' +
      '.bpsp-btn.sm{min-height:40px;padding:6px 10px;font-size:13.5px;border-radius:10px}' +
      '.bpsp-ev{border:1px solid var(--bd,#d9e5dd);border-radius:11px;padding:9px 11px;margin:7px 0;background:var(--bg,#f3f7f4)}' +
      '.bpsp-ev.is-paid{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpsp-ev.is-warn{background:var(--warn-bg,#fef3c7);border-color:var(--warn,#d97706)}' +
      '.bpsp-ev-lbl{font-weight:700;font-size:14px;word-break:break-word}' +
      '.bpsp-ev-sub{font-size:12.5px;color:var(--mut,#5d7066);margin-top:3px;word-break:break-word}' +
      '.bpsp-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:95}' +
      '.bpsp-modal{width:100%;max-width:380px;background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:16px;box-shadow:0 12px 32px rgba(0,0,0,.28)}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI NỘI BỘ
   * ========================================================================== */
  const state = {
    el: null,
    ctx: null,
    scopeKey: '',
    loaded: false,
    loading: false,
    busy: false,
    error: '',
    enabled: false,
    hookUrl: null,
    hasKey: false,
    lastHookAt: null,
    bankSet: true,
    freshApiKey: '', // chỉ giữ trong RAM khi vừa enable lần đầu hoặc vừa rotate
    events: [],
    confirmRotate: false,
    reqSeq: 0,
    escBound: false
  };

  function scopeKeyOf(ctx) {
    return String(ctx.role || '') + '|' + String(ctx._scopeKey || '');
  }

  function callApi(ctx, body) {
    return Promise.resolve(ctx.api(SEPAY_API_PATH, body)).then(unpackRes, function () {
      return { ok: false, status: 0, j: { ok: false, code: 'NETWORK' } };
    });
  }

  async function loadAll() {
    const ctx = state.ctx;
    if (!ctx || ctx.role !== 'owner' || typeof ctx.api !== 'function') return;

    const seq = ++state.reqSeq;
    state.loading = true;
    state.error = '';
    render();

    try {
      const getRes = await callApi(ctx, { action: 'get' });
      if (seq !== state.reqSeq) return;

      if (!getRes.ok || !getRes.j || !getRes.j.ok) {
        const code = (getRes.j && getRes.j.code) || (getRes.status === 0 ? 'NETWORK' : ('HTTP ' + getRes.status));
        state.error = T.vi['err_' + code] ? t(ctx, 'err_' + code) : tf(ctx, 'err_GENERIC', { code: code });
        state.loading = false;
        render();
        return;
      }

      const d = getRes.j;
      state.enabled = Boolean(d.enabled);
      state.hookUrl = d.hookUrl || null;
      state.hasKey = Boolean(d.hasKey);
      state.lastHookAt = d.lastHookAt || null;
      state.bankSet = Boolean(d.bankSet);
      state.loaded = true;

      if (state.enabled || state.hasKey) {
        const evRes = await callApi(ctx, { action: 'events' });
        if (seq !== state.reqSeq) return;
        if (evRes.ok && evRes.j && evRes.j.ok && Array.isArray(evRes.j.events)) {
          state.events = evRes.j.events;
        }
      } else {
        state.events = [];
      }
    } catch (e) {
      if (seq !== state.reqSeq) return;
      state.error = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === state.reqSeq) {
        state.loading = false;
        render();
      }
    }
  }

  async function handleEnable() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;

    state.busy = true;
    state.error = '';
    render();

    try {
      const res = await callApi(ctx, { action: 'enable' });
      if (res.ok && res.j && res.j.ok) {
        state.enabled = true;
        state.hasKey = true;
        state.bankSet = true;
        if (res.j.hookUrl) state.hookUrl = res.j.hookUrl;
        if (res.j.apiKey) state.freshApiKey = String(res.j.apiKey);
        notify(ctx, t(ctx, 'toast_enabled'));
        await loadAll();
      } else if (res.j && res.j.code === 'NO_BANK') {
        state.bankSet = false;
        state.error = t(ctx, 'no_bank_err');
        notify(ctx, state.error);
      } else {
        const code = (res.j && res.j.code) || (res.status === 0 ? 'NETWORK' : ('HTTP ' + res.status));
        state.error = T.vi['err_' + code] ? t(ctx, 'err_' + code) : tf(ctx, 'err_GENERIC', { code: code });
        notify(ctx, state.error);
      }
    } finally {
      state.busy = false;
      render();
    }
  }

  async function handleRotate() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;

    state.busy = true;
    state.error = '';
    render();

    try {
      const res = await callApi(ctx, { action: 'rotate' });
      if (res.ok && res.j && res.j.ok && res.j.apiKey) {
        state.confirmRotate = false;
        state.freshApiKey = String(res.j.apiKey);
        if (res.j.hookUrl) state.hookUrl = res.j.hookUrl;
        notify(ctx, t(ctx, 'toast_rotated'));
        await loadAll();
      } else {
        const code = (res.j && res.j.code) || (res.status === 0 ? 'NETWORK' : ('HTTP ' + res.status));
        state.error = T.vi['err_' + code] ? t(ctx, 'err_' + code) : tf(ctx, 'err_GENERIC', { code: code });
        notify(ctx, state.error);
      }
    } finally {
      state.busy = false;
      render();
    }
  }

  async function handleDisable() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;

    state.busy = true;
    state.error = '';
    render();

    try {
      const res = await callApi(ctx, { action: 'disable' });
      if (res.ok && res.j && res.j.ok) {
        state.enabled = false;
        state.freshApiKey = '';
        notify(ctx, t(ctx, 'toast_disabled'));
        await loadAll();
      } else {
        const code = (res.j && res.j.code) || (res.status === 0 ? 'NETWORK' : ('HTTP ' + res.status));
        state.error = T.vi['err_' + code] ? t(ctx, 'err_' + code) : tf(ctx, 'err_GENERIC', { code: code });
        notify(ctx, state.error);
      }
    } finally {
      state.busy = false;
      render();
    }
  }

  /* ==========================================================================
   * DỰNG GIAO DIỆN (ESCAPE TOÀN BỘ DỮ LIỆU NGƯỜI DÙNG & MÁY CHỦ)
   * ========================================================================== */
  function renderSetupBox() {
    const ctx = state.ctx;
    if (!state.freshApiKey || !state.hookUrl) return '';

    return '<div class="bpsp-setup">' +
      '<b style="font-size:15.5px;color:var(--pri,#118a4a)">' + esc(t(ctx, 'setup_title')) + '</b>' +
      '<ol class="bpsp-steps">' +
        '<li>' + esc(t(ctx, 'setup_step1')) + '</li>' +
        '<li>' +
          esc(t(ctx, 'setup_step2_pre')) +
          '<div class="bpsp-copy-row">' +
            '<code class="bpsp-code">' + esc(state.hookUrl) + '</code>' +
            '<button type="button" class="bpsp-btn sec sm" data-bpsp-copy="' + esc(state.hookUrl) + '">' + esc(t(ctx, 'btn_copy')) + '</button>' +
          '</div>' +
          '<div>' + esc(t(ctx, 'setup_step2_post')) + '</div>' +
        '</li>' +
        '<li>' + esc(t(ctx, 'setup_step3')) + '</li>' +
        '<li>' +
          esc(t(ctx, 'setup_step4_pre')) +
          '<div class="bpsp-copy-row">' +
            '<code class="bpsp-code">' + esc(state.freshApiKey) + '</code>' +
            '<button type="button" class="bpsp-btn sec sm" data-bpsp-copy="' + esc(state.freshApiKey) + '">' + esc(t(ctx, 'btn_copy')) + '</button>' +
          '</div>' +
          '<div class="bpsp-danger-note">' + esc(t(ctx, 'setup_key_warn')) + '</div>' +
        '</li>' +
        '<li>' + esc(t(ctx, 'setup_step5')) + '</li>' +
      '</ol>' +
      '<button type="button" class="bpsp-btn sec big" style="margin-top:10px" data-bpsp="close-setup">' +
        esc(t(ctx, 'btn_setup_done')) +
      '</button>' +
    '</div>';
  }

  function renderEventLabel(ctx, ev) {
    const lg = curLang(ctx);
    const amt = formatVnd(ev.amount, lg);
    if (ev.result === 'paid') {
      return ev.name
        ? tf(ctx, 'ev_paid', { name: ev.name, amount: amt })
        : tf(ctx, 'ev_paid_noname', { amount: amt });
    }
    if (ev.result === 'amount_mismatch') return tf(ctx, 'ev_amount_mismatch', { amount: amt });
    if (ev.result === 'multi') return t(ctx, 'ev_multi');
    if (ev.result === 'already_paid') return t(ctx, 'ev_already_paid');
    if (ev.result === 'wrong_account') return t(ctx, 'ev_wrong_account');
    return t(ctx, 'ev_no_match');
  }

  function renderEventsList() {
    const ctx = state.ctx;
    const lg = curLang(ctx);

    // Ẩn 'disabled' và 'ignored_out', lấy tối đa 10 sự kiện gần nhất
    const visible = state.events.filter(function (ev) {
      return ev && ev.result !== 'disabled' && ev.result !== 'ignored_out';
    }).slice(0, 10);

    if (!visible.length) {
      return '<p class="bpsp-mut" style="margin-top:8px">' + esc(t(ctx, 'events_empty')) + '</p>';
    }

    return '<div style="margin-top:10px">' +
      '<b style="font-size:14.5px">' + esc(t(ctx, 'events_title')) + ' (' + visible.length + ')</b>' +
      visible.map(function (ev) {
        const cls = ev.result === 'paid'
          ? 'is-paid'
          : ((ev.result === 'amount_mismatch' || ev.result === 'multi' || ev.result === 'already_paid' || ev.result === 'wrong_account') ? 'is-warn' : '');
        const subParts = [];
        if (ev.at) subParts.push(formatTimeDm(ev.at));
        if (ev.result === 'no_match' || ev.result === 'multi' || ev.result === 'already_paid' || ev.result === 'wrong_account') {
          subParts.push(formatVnd(ev.amount, lg));
        }
        if (ev.content) subParts.push(ev.content);

        return '<div class="bpsp-ev ' + cls + '">' +
          '<div class="bpsp-ev-lbl">' + esc(renderEventLabel(ctx, ev)) + '</div>' +
          (subParts.length ? '<div class="bpsp-ev-sub">' + esc(subParts.join(' · ')) + '</div>' : '') +
        '</div>';
      }).join('') +
    '</div>';
  }

  function renderConfirmModal() {
    const ctx = state.ctx;
    if (!state.confirmRotate) return '';
    return '<div class="bpsp-modal-bg" data-bpsp-bg="1">' +
      '<div class="bpsp-modal" role="dialog" aria-modal="true" aria-label="' + esc(t(ctx, 'confirm_rotate_title')) + '">' +
        '<div style="font-size:17px;font-weight:800;margin-bottom:6px">' + esc(t(ctx, 'confirm_rotate_title')) + '</div>' +
        '<p class="bpsp-mut" style="margin:0 0 14px">' + esc(t(ctx, 'confirm_rotate_body')) + '</p>' +
        '<div class="bpsp-row" style="justify-content:flex-end">' +
          '<button type="button" class="bpsp-btn neu" data-bpsp="modal-cancel"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_cancel')) + '</button>' +
          '<button type="button" class="bpsp-btn" data-bpsp="modal-rotate"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy ? 'working' : 'confirm_rotate_ok')) +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function render() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    // Chỉ chủ CLB mới thấy thẻ này
    if (ctx.role !== 'owner') {
      el.innerHTML = '';
      return;
    }

    ensureStyles();

    let bodyHtml = '';
    if (state.loading && !state.loaded) {
      bodyHtml = '<p class="bpsp-mut">' + esc(t(ctx, 'loading')) + '</p>';
    } else {
      if (state.error) {
        bodyHtml += '<div class="bpsp-box err" role="alert">' + esc(state.error) + '</div>';
      }

      if (!state.enabled) {
        bodyHtml +=
          '<ul class="bpsp-list">' +
            '<li>' + esc(t(ctx, 'intro_1')) + '</li>' +
            '<li>' + esc(t(ctx, 'intro_2')) + '</li>' +
            '<li>' + esc(t(ctx, 'intro_3')) + '</li>' +
          '</ul>' +
          (!state.bankSet && !state.error
            ? '<div class="bpsp-box err">' + esc(t(ctx, 'no_bank_err')) + '</div>'
            : ''
          ) +
          '<button type="button" class="bpsp-btn big" data-bpsp="enable"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy ? 'enabling' : 'btn_enable')) +
          '</button>';
      } else {
        const lastTxt = state.lastHookAt ? formatTimeDm(state.lastHookAt) : t(ctx, 'last_hook_never');
        bodyHtml +=
          renderSetupBox() +
          '<div class="bpsp-box ok">' +
            '<div style="font-size:14px"><span>' + esc(t(ctx, 'last_hook_lbl')) + '</span> <b>' + esc(lastTxt) + '</b></div>' +
            (state.hookUrl && !state.freshApiKey
              ? '<div style="margin-top:6px">' +
                  '<div class="bpsp-mut" style="margin:0 0 4px;font-size:12.5px">' + esc(t(ctx, 'hook_url_lbl')) + '</div>' +
                  '<div class="bpsp-copy-row" style="margin:0">' +
                    '<code class="bpsp-code">' + esc(state.hookUrl) + '</code>' +
                    '<button type="button" class="bpsp-btn sec sm" data-bpsp-copy="' + esc(state.hookUrl) + '">' + esc(t(ctx, 'btn_copy')) + '</button>' +
                  '</div>' +
                '</div>'
              : ''
            ) +
          '</div>' +
          '<div class="bpsp-row" style="margin-top:8px">' +
            '<button type="button" class="bpsp-btn sec" style="flex:1" data-bpsp="ask-rotate"' + (state.busy ? ' disabled' : '') + '>' +
              esc(t(ctx, 'btn_rotate')) +
            '</button>' +
            '<button type="button" class="bpsp-btn dg" style="flex:1" data-bpsp="disable"' + (state.busy ? ' disabled' : '') + '>' +
              esc(t(ctx, state.busy ? 'working' : 'btn_disable')) +
            '</button>' +
          '</div>' +
          renderEventsList();
      }
    }

    el.innerHTML =
      '<div class="bpsp-card">' +
        '<div class="bpsp-head">' +
          '<div class="bpsp-ttl">' +
            '<span>' + esc(t(ctx, 'title')) + '</span>' +
            (state.loaded
              ? '<span class="bpsp-pill ' + (state.enabled ? 'on' : '') + '">' + esc(t(ctx, state.enabled ? 'status_on' : 'status_off')) + '</span>'
              : ''
            ) +
          '</div>' +
          (state.loaded
            ? '<button type="button" class="bpsp-btn neu sm" data-bpsp="refresh"' + (state.loading ? ' disabled' : '') + '>' +
                esc(t(ctx, state.loading ? 'loading' : 'refresh')) +
              '</button>'
            : ''
          ) +
        '</div>' +
        bodyHtml +
      '</div>' +
      renderConfirmModal();

    bindEvents();
  }

  function bindEvents() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    if (!state.escBound && typeof document !== 'undefined') {
      state.escBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev && ev.key === 'Escape' && state.confirmRotate && !state.busy) {
          state.confirmRotate = false;
          render();
        }
      });
    }

    el.querySelectorAll('[data-bpsp]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const act = this.getAttribute('data-bpsp');
        if (act === 'refresh') loadAll();
        else if (act === 'enable') handleEnable();
        else if (act === 'ask-rotate') { state.confirmRotate = true; render(); }
        else if (act === 'disable') handleDisable();
        else if (act === 'close-setup') { state.freshApiKey = ''; render(); }
        else if (act === 'modal-cancel' && !state.busy) { state.confirmRotate = false; render(); }
        else if (act === 'modal-rotate') handleRotate();
      });
    });

    el.querySelectorAll('[data-bpsp-copy]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        copyText(ctx, this.getAttribute('data-bpsp-copy') || '');
      });
    });

    const bg = el.querySelector('[data-bpsp-bg]');
    if (bg) {
      bg.addEventListener('click', function (ev) {
        if (ev.target === bg && !state.busy) {
          state.confirmRotate = false;
          render();
        }
      });
    }
  }

  /* ==========================================================================
   * API CÔNG KHAI: card(el, ctx), refresh(), reset(), formatVnd(), T
   * ========================================================================== */
  function card(el, ctx) {
    if (!el || !ctx) return;

    if (ctx.role !== 'owner') {
      state.el = el;
      state.ctx = ctx;
      state.scopeKey = scopeKeyOf(ctx);
      el.innerHTML = '';
      return;
    }

    const nextScope = scopeKeyOf(ctx);
    const changed = nextScope !== state.scopeKey;
    state.el = el;
    state.ctx = ctx;

    if (changed || !state.loaded || ctx.force === true) {
      state.scopeKey = nextScope;
      state.reqSeq++;
      state.loaded = false;
      state.loading = false;
      state.busy = false;
      state.error = '';
      state.confirmRotate = false;
      if (ctx._presetKey) state.freshApiKey = String(ctx._presetKey);
      else if (changed) state.freshApiKey = '';
      loadAll();
    } else {
      render();
    }
  }

  function refresh() {
    return loadAll();
  }

  function reset() {
    state.scopeKey = '';
    state.loaded = false;
    state.freshApiKey = '';
    state.events = [];
    state.confirmRotate = false;
  }

  return Object.freeze({
    T: T,
    formatVnd: formatVnd,
    card: card,
    refresh: refresh,
    reset: reset
  });
}));