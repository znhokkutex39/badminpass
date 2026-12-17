/**
 * BadminPass — Module giao diện "Tiền sân" cho trang Tài khoản VĐV (window.BPBillsPlayer)
 * - Thuần ES2018, không framework, không thư viện ngoài, tương thích iPhone Safari & Android Chrome (>= 375px).
 * - Gắn vào trang Tài khoản bằng:
 *     BPBillsPlayer.render(el, ctx) -> Promise<number> (trả về số khoản chưa nộp)
 * - Dùng biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win/--ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPBillsPlayer = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-bills-player-css';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      title: '💳 Tiền sân',
      refresh: '↻ Làm mới',
      loading: 'Đang tải danh sách tiền sân…',
      retry: 'Thử lại',
      empty_all: 'Bạn chưa có khoản tiền sân nào.',
      unpaid_badge: '{n} chưa nộp',
      sec_due: 'Cần nộp ({n})',
      sec_reported: 'Đã báo chuyển · chờ CLB xác nhận ({n})',
      sec_history: 'Lịch sử đã nộp ({n})',
      tap_to_pay: 'Bấm để hiện mã VietQR & chuyển khoản ▾',
      tap_to_hide: 'Thu gọn ▲',
      guide: 'Mở app ngân hàng → Quét QR → số tiền và nội dung đã điền sẵn → Xác nhận',
      no_bank: 'CLB chưa nhập tài khoản nhận tiền, hãy trả trực tiếp cho chủ CLB.',
      lbl_bank: 'Ngân hàng',
      lbl_acc_no: 'Số tài khoản',
      lbl_acc_name: 'Chủ tài khoản',
      lbl_amount: 'Số tiền',
      lbl_memo: 'Nội dung CK',
      copy: 'Sao chép',
      copied: 'Đã sao chép',
      open_bank_apps: 'Mở app ngân hàng',
      open_bank_note: 'Nếu link không tự mở app, hãy quét mã QR phía trên.',
      btn_reported_send: '✅ Tôi đã chuyển',
      btn_reporting: 'Đang gửi báo chuyển…',
      reported_done: 'Đã báo chuyển khoản! Chờ CLB xác nhận đã nhận tiền.',
      st_due: 'Chưa nộp',
      st_reported: 'Đã báo chuyển',
      st_paid: 'Đã nhận ✓',
      st_waived: 'Miễn',
      method_bank: 'chuyển khoản',
      method_cash: 'tiền mặt',
      qr_err: 'Không tạo được mã QR. Bạn có thể chép thông tin chuyển khoản bên dưới.',
      err_NETWORK: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
      err_BAD_STATE: 'Trạng thái khoản này vừa thay đổi. Đang tải lại…',
      err_NOT_FOUND: 'Không tìm thấy khoản thanh toán này.',
      err_TOO_MANY: 'Bạn thao tác quá nhiều lần hôm nay. Vui lòng thử lại sau.',
      err_GENERIC: 'Có lỗi xảy ra ({code}). Vui lòng thử lại.'
    },
    en: {
      title: '💳 Court fees',
      refresh: '↻ Refresh',
      loading: 'Loading court fees…',
      retry: 'Try again',
      empty_all: 'You have no court fee items yet.',
      unpaid_badge: '{n} unpaid',
      sec_due: 'Due ({n})',
      sec_reported: 'Reported paid · waiting for club ({n})',
      sec_history: 'Payment history ({n})',
      tap_to_pay: 'Tap to view VietQR & pay ▾',
      tap_to_hide: 'Hide ▲',
      guide: 'Open banking app → Scan QR → amount and memo are pre-filled → Confirm',
      no_bank: 'The club has not added a bank account yet. Please pay the club owner directly.',
      lbl_bank: 'Bank',
      lbl_acc_no: 'Account number',
      lbl_acc_name: 'Account holder',
      lbl_amount: 'Amount',
      lbl_memo: 'Transfer memo',
      copy: 'Copy',
      copied: 'Copied',
      open_bank_apps: 'Open banking app',
      open_bank_note: 'If a button does not open your banking app, scan the QR code above.',
      btn_reported_send: '✅ I have transferred',
      btn_reporting: 'Submitting…',
      reported_done: 'Transfer reported! Waiting for the club to confirm.',
      st_due: 'Unpaid',
      st_reported: 'Reported paid',
      st_paid: 'Received ✓',
      st_waived: 'Waived',
      method_bank: 'bank transfer',
      method_cash: 'cash',
      qr_err: 'Could not render QR code. You can copy the transfer details below.',
      err_NETWORK: 'Could not reach the server. Check your connection and try again.',
      err_BAD_STATE: 'This item status changed. Reloading…',
      err_NOT_FOUND: 'This fee item was not found.',
      err_TOO_MANY: 'Too many requests today. Please try again later.',
      err_GENERIC: 'Something went wrong ({code}). Please try again.'
    },
    ja: {
      title: '💳 コート代・参加費',
      refresh: '↻ 更新',
      loading: '参加費を読み込み中…',
      retry: '再試行',
      empty_all: '参加費の請求はまだありません。',
      unpaid_badge: '未払い {n}件',
      sec_due: 'お支払い待ち（{n}）',
      sec_reported: '振込報告済み・クラブ確認待ち（{n}）',
      sec_history: '支払い履歴（{n}）',
      tap_to_pay: 'タップしてVietQRを表示・お支払い ▾',
      tap_to_hide: '閉じる ▲',
      guide: '銀行アプリを開く → QRを読み取る → 金額とメモは入力済み → 確定',
      no_bank: 'クラブの振込先口座が未登録です。管理者へ直接お支払いください。',
      lbl_bank: '銀行',
      lbl_acc_no: '口座番号',
      lbl_acc_name: '口座名義',
      lbl_amount: '金額',
      lbl_memo: '振込メモ',
      copy: 'コピー',
      copied: 'コピーしました',
      open_bank_apps: '銀行アプリを開く',
      open_bank_note: 'アプリが開かない場合は、上のQRコードを読み取ってください。',
      btn_reported_send: '✅ 振込しました',
      btn_reporting: '送信中…',
      reported_done: '振込を報告しました。クラブの確認をお待ちください。',
      st_due: '未払い',
      st_reported: '振込報告済み',
      st_paid: '確認済み ✓',
      st_waived: '免除',
      method_bank: '振込',
      method_cash: '現金',
      qr_err: 'QRコードを作成できませんでした。下の口座情報をコピーしてください。',
      err_NETWORK: 'サーバーに接続できませんでした。通信環境を確認してください。',
      err_BAD_STATE: '状態が更新されています。再読み込みします…',
      err_NOT_FOUND: '該当する請求が見つかりません。',
      err_TOO_MANY: '本日の操作上限に達しました。しばらくしてからお試しください。',
      err_GENERIC: 'エラーが発生しました（{code}）。もう一度お試しください。'
    }
  };

  /* ==========================================================================
   * TIỆN ÍCH CHUNG (ESCAPE HTML, TIỀN ĐỒNG NGUYÊN, NGÔN NGỮ, SAO CHÉP)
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
   * Định dạng tiền Đồng Việt Nam (số nguyên):
   * vi: 60.000đ | en: 60,000 VND | ja: 60,000ドン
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

  function formatDay(day, lang) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    if (!m) return String(day || '');
    if (lang === 'ja') return m[1] + '/' + m[2] + '/' + m[3];
    if (lang === 'en') return m[3] + '/' + m[2] + '/' + m[1];
    return m[3] + '/' + m[2] + '/' + m[1];
  }

  function copyText(text, onDone) {
    let copied = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = String(text == null ? '' : text);
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, ta.value.length);
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {}

    if (copied) {
      if (onDone) onDone();
      return;
    }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(String(text == null ? '' : text)).then(function () {
          if (onDone) onDone();
        }, function () {});
      }
    } catch (e) {}
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpbp-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpbp-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px}' +
      '.bpbp-title{font-size:17px;font-weight:800;margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpbp-badge-hot{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12.5px;font-weight:800;background:var(--dg,#c0392b);color:#fff}' +
      '.bpbp-mut{color:var(--mut,#5d7066);font-size:14px;margin:4px 0}' +
      '.bpbp-sec-lbl{font-size:13.5px;font-weight:800;color:var(--mut,#5d7066);margin:12px 0 6px;text-transform:uppercase;letter-spacing:.02em}' +
      '.bpbp-msg{border-radius:10px;padding:10px 12px;font-size:14px;font-weight:600;margin:8px 0}' +
      '.bpbp-msg.ok{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border:1px solid var(--pri,#118a4a)}' +
      '.bpbp-msg.err{background:var(--warn-bg,#fef3c7);color:var(--dg,#c0392b);border:1px solid var(--dg,#c0392b)}' +
      '.bpbp-msg.warn{background:var(--warn-bg,#fef3c7);color:var(--warn,#d97706);border:1px solid var(--warn,#d97706)}' +
      '.bpbp-item{border:1px solid var(--bd,#d9e5dd);border-radius:12px;background:var(--bg,#f3f7f4);margin:8px 0;overflow:hidden}' +
      '.bpbp-item.is-due{border:1.5px solid var(--pri,#118a4a);background:var(--card,#fff)}' +
      '.bpbp-item.is-reported{border:1.5px solid var(--warn,#d97706);background:var(--warn-bg,#fef3c7)}' +
      '.bpbp-item.is-paid{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpbp-item-btn{width:100%;text-align:left;background:transparent;color:var(--tx,#14231a);border:0;padding:12px;cursor:pointer;font:inherit;display:block}' +
      '.bpbp-item-row{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}' +
      '.bpbp-club{font-weight:800;font-size:15.5px;word-break:break-word}' +
      '.bpbp-amt-big{font-size:21px;font-weight:900;color:var(--pri,#118a4a);white-space:nowrap;line-height:1.2}' +
      '.bpbp-amt-sm{font-size:16px;font-weight:800;color:var(--tx,#14231a);white-space:nowrap}' +
      '.bpbp-pill{display:inline-block;padding:2px 8px;border-radius:999px;font-size:12px;font-weight:700;margin-top:4px}' +
      '.bpbp-pill.due{background:var(--warn-bg,#fef3c7);color:var(--warn,#d97706)}' +
      '.bpbp-pill.reported{background:var(--warn,#d97706);color:#fff}' +
      '.bpbp-pill.paid{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border:1px solid var(--pri,#118a4a)}' +
      '.bpbp-pill.waived{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px dashed var(--bd,#d9e5dd)}' +
      '.bpbp-tap-hint{font-size:13px;font-weight:700;color:var(--pri,#118a4a);margin-top:6px}' +
      '.bpbp-panel{border-top:1px solid var(--bd,#d9e5dd);padding:12px;background:var(--bg,#f3f7f4)}' +
      '.bpbp-guide{background:var(--win,var(--ok-bg,#e1f5e8));border:1px solid var(--pri,#118a4a);border-radius:10px;padding:9px 11px;font-size:14px;font-weight:600;color:var(--tx,#14231a);margin-bottom:10px}' +
      '.bpbp-qr{display:flex;justify-content:center;align-items:center;background:#fff;border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:12px;margin:8px 0}' +
      '.bpbp-qr svg{display:block;max-width:100%;height:auto}' +
      '.bpbp-kv-box{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:4px 10px;margin:10px 0}' +
      '.bpbp-kv{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--bd,#d9e5dd);font-size:14px}' +
      '.bpbp-kv:last-child{border-bottom:0}' +
      '.bpbp-kv-l{min-width:0;flex:1}' +
      '.bpbp-kv-k{display:block;font-size:12.5px;color:var(--mut,#5d7066)}' +
      '.bpbp-kv-v{display:block;font-weight:800;font-size:15px;word-break:break-word}' +
      '.bpbp-btn{font:inherit;font-size:14px;font-weight:700;min-height:40px;padding:8px 12px;border-radius:10px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none}' +
      '.bpbp-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpbp-btn.big{width:100%;min-height:48px;font-size:16px;border-radius:12px;margin-top:10px}' +
      '.bpbp-btn.sec{background:var(--card,#fff);color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpbp-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpbp-copy-btn{flex-shrink:0;min-height:40px;padding:6px 11px;font-size:13.5px}' +
      '.bpbp-apps-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:6px}' +
      '.bpbp-app-link{font:inherit;font-size:14px;font-weight:700;min-height:42px;padding:8px 10px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--card,#fff);color:var(--tx,#14231a);text-decoration:none;display:flex;align-items:center;justify-content:center;text-align:center}' +
      '.bpbp-hist-toggle{width:100%;background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:10px;min-height:44px;padding:8px 12px;font:inherit;font-size:14.5px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:space-between;margin-top:10px}' +
      '.bpbp-hist-item{padding:10px 12px}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI NỘI BỘ
   * ========================================================================== */
  const state = {
    el: null,
    ctx: null,
    loaded: false,
    loading: false,
    items: [],
    error: '',
    notice: '',
    expandedId: '',
    historyOpen: false,
    reportingId: '',
    copiedKey: '',
    copiedTimer: null,
    reqSeq: 0
  };

  function countUnpaid(items) {
    let n = 0;
    const list = Array.isArray(items) ? items : state.items;
    for (let i = 0; i < list.length; i++) {
      if (list[i] && list[i].status === 'due') n++;
    }
    return n;
  }

  function formatApiError(ctx, res) {
    if (!res || res.status === 0) return t(ctx, 'err_NETWORK');
    const code = (res.json && res.json.code) ? String(res.json.code) : ('HTTP ' + String(res.status || ''));
    const key = 'err_' + code;
    if (T.vi[key]) return t(ctx, key);
    return tf(ctx, 'err_GENERIC', { code: code });
  }

  function buildPaymentInfo(ctx, item) {
    const vq = ctx && ctx.vietqr;
    const bank = item && item.bank;
    if (!bank) return null;

    let bankShort = bank.bin;
    if (vq && typeof vq.findBank === 'function') {
      const b = vq.findBank(bank.bin);
      if (b) bankShort = b.short;
    }

    let memo = 'BP' + String(item.code || '');
    let payload = '';
    let appLinks = [];
    let qrSvg = '';
    let qrErr = '';

    try {
      if (vq && typeof vq.memoFor === 'function') {
        memo = vq.memoFor({
          code: item.code,
          clubShort: item.clubName || '',
          day: item.day || ''
        });
      }
      if (vq && typeof vq.buildPayload === 'function') {
        payload = vq.buildPayload({
          bin: bank.bin,
          accountNo: bank.accountNo,
          amount: item.amount,
          memo: memo
        });
      }
      if (vq && typeof vq.bankAppLinks === 'function') {
        appLinks = vq.bankAppLinks({
          bin: bank.bin,
          accountNo: bank.accountNo,
          amount: item.amount,
          memo: memo
        });
      }
      if (payload && ctx && ctx.qr && typeof ctx.qr.svg === 'function') {
        const svg = ctx.qr.svg(payload, { size: 224 });
        if (typeof svg === 'string' && /^<svg[\s>]/i.test(svg.trim())) {
          qrSvg = svg;
        }
      }
      if (!qrSvg) qrErr = t(ctx, 'qr_err');
    } catch (e) {
      qrErr = t(ctx, 'qr_err');
    }

    return {
      bankShort: bankShort,
      accountNo: bank.accountNo,
      accountName: bank.accountName,
      memo: memo,
      qrSvg: qrSvg,
      qrErr: qrErr,
      appLinks: appLinks
    };
  }

  /* ==========================================================================
   * GỌI API: LIST & REPORT
   * ========================================================================== */
  async function loadList() {
    const ctx = state.ctx;
    if (!ctx || typeof ctx.call !== 'function') return countUnpaid();

    const seq = ++state.reqSeq;
    state.loading = true;
    state.error = '';
    draw();

    try {
      const res = await ctx.call('/api/player/bills', { action: 'list' });
      if (seq !== state.reqSeq) return countUnpaid();

      if (res && res.status === 200 && res.json && res.json.ok) {
        state.items = Array.isArray(res.json.items) ? res.json.items : [];
        state.loaded = true;
        state.fetchedAt = Date.now();
        // Nếu khoản đang mở không còn ở trạng thái due thì đóng khung chi tiết
        if (state.expandedId) {
          const cur = state.items.find(function (x) { return x.id === state.expandedId; });
          if (!cur || cur.status !== 'due') state.expandedId = '';
        }
      } else {
        state.error = formatApiError(ctx, res);
      }
    } catch (e) {
      if (seq !== state.reqSeq) return countUnpaid();
      state.error = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === state.reqSeq) {
        state.loading = false;
        draw();
        if (ctx && typeof ctx.onCount === 'function') {
          try { ctx.onCount(countUnpaid()); } catch (e) {}
        }
      }
    }
    return countUnpaid();
  }

  async function reportPaid(itemId) {
    const ctx = state.ctx;
    if (!ctx || typeof ctx.call !== 'function' || state.reportingId) return;

    state.reportingId = itemId;
    state.error = '';
    state.notice = '';
    draw();

    try {
      const res = await ctx.call('/api/player/bills', { action: 'report', itemId: itemId });
      if (res && res.status === 200 && res.json && res.json.ok) {
        state.expandedId = '';
        state.notice = t(ctx, 'reported_done');
        await loadList();
      } else {
        state.error = formatApiError(ctx, res);
        if (res && res.status === 409) {
          await loadList();
        }
      }
    } catch (e) {
      state.error = t(ctx, 'err_NETWORK');
    } finally {
      state.reportingId = '';
      draw();
    }
  }

  /* ==========================================================================
   * DỰNG GIAO DIỆN (ESCAPE TOÀN BỘ DỮ LIỆU NGƯỜI DÙNG & MÁY CHỦ)
   * ========================================================================== */
  function renderDuePanel(item) {
    const ctx = state.ctx;
    const lg = curLang(ctx);
    const isReporting = state.reportingId === item.id;

    let bankBlock = '';
    if (!item.bank) {
      bankBlock = '<div class="bpbp-msg warn">' + esc(t(ctx, 'no_bank')) + '</div>';
    } else {
      const pay = buildPaymentInfo(ctx, item);
      const copyBtn = function (ckey, val) {
        const isDone = state.copiedKey === ckey;
        return '<button type="button" class="bpbp-btn sec bpbp-copy-btn" data-bpbp-copy="' + esc(val) + '" data-ckey="' + esc(ckey) + '">' +
          esc(isDone ? t(ctx, 'copied') : t(ctx, 'copy')) +
        '</button>';
      };

      const appsHtml = pay.appLinks.length
        ? '<div style="margin-top:10px">' +
            '<div style="font-size:13.5px;font-weight:700">' + esc(t(ctx, 'open_bank_apps')) + '</div>' +
            '<div class="bpbp-apps-grid">' +
              pay.appLinks.map(function (lk) {
                return '<a class="bpbp-app-link" href="' + esc(lk.url) + '" target="_blank" rel="noopener noreferrer">' +
                  esc(lk.name) +
                '</a>';
              }).join('') +
            '</div>' +
            '<p class="bpbp-mut" style="font-size:12.5px;margin-top:6px">' + esc(t(ctx, 'open_bank_note')) + '</p>' +
          '</div>'
        : '';

      bankBlock =
        '<div class="bpbp-guide">' + esc(t(ctx, 'guide')) + '</div>' +
        (pay.qrSvg
          ? '<div class="bpbp-qr">' + pay.qrSvg + '</div>'
          : '<div class="bpbp-msg warn">' + esc(pay.qrErr || t(ctx, 'qr_err')) + '</div>'
        ) +
        '<div class="bpbp-kv-box">' +
          '<div class="bpbp-kv"><div class="bpbp-kv-l"><span class="bpbp-kv-k">' + esc(t(ctx, 'lbl_bank')) + '</span><span class="bpbp-kv-v">' + esc(pay.bankShort) + '</span></div></div>' +
          '<div class="bpbp-kv"><div class="bpbp-kv-l"><span class="bpbp-kv-k">' + esc(t(ctx, 'lbl_acc_no')) + '</span><span class="bpbp-kv-v">' + esc(pay.accountNo) + '</span></div>' + copyBtn('acc:' + item.id, pay.accountNo) + '</div>' +
          '<div class="bpbp-kv"><div class="bpbp-kv-l"><span class="bpbp-kv-k">' + esc(t(ctx, 'lbl_acc_name')) + '</span><span class="bpbp-kv-v">' + esc(pay.accountName) + '</span></div></div>' +
          '<div class="bpbp-kv"><div class="bpbp-kv-l"><span class="bpbp-kv-k">' + esc(t(ctx, 'lbl_amount')) + '</span><span class="bpbp-kv-v">' + esc(formatVnd(item.amount, lg)) + '</span></div>' + copyBtn('amt:' + item.id, String(item.amount)) + '</div>' +
          '<div class="bpbp-kv"><div class="bpbp-kv-l"><span class="bpbp-kv-k">' + esc(t(ctx, 'lbl_memo')) + '</span><span class="bpbp-kv-v">' + esc(pay.memo) + '</span></div>' + copyBtn('memo:' + item.id, pay.memo) + '</div>' +
        '</div>' +
        appsHtml;
    }

    return '<div class="bpbp-panel">' +
      bankBlock +
      '<button type="button" class="bpbp-btn big" data-bpbp-report="' + esc(item.id) + '"' + (state.reportingId ? ' disabled' : '') + '>' +
        esc(isReporting ? t(ctx, 'btn_reporting') : t(ctx, 'btn_reported_send')) +
      '</button>' +
    '</div>';
  }

  function renderDueList(list) {
    const ctx = state.ctx;
    const lg = curLang(ctx);
    if (!list.length) return '';

    return '<div class="bpbp-sec-lbl">' + esc(tf(ctx, 'sec_due', { n: list.length })) + '</div>' +
      list.map(function (it) {
        const isOpen = state.expandedId === it.id;
        return '<div class="bpbp-item is-due">' +
          '<button type="button" class="bpbp-item-btn" data-bpbp-toggle="' + esc(it.id) + '" aria-expanded="' + (isOpen ? 'true' : 'false') + '">' +
            '<div class="bpbp-item-row">' +
              '<div style="min-width:0">' +
                '<div class="bpbp-club">' + esc(it.clubName) + '</div>' +
                '<div class="bpbp-mut" style="margin:2px 0 0">' + esc(formatDay(it.day, lg)) + ' · BP' + esc(it.code) + '</div>' +
                '<span class="bpbp-pill due">' + esc(t(ctx, 'st_due')) + '</span>' +
              '</div>' +
              '<div class="bpbp-amt-big">' + esc(formatVnd(it.amount, lg)) + '</div>' +
            '</div>' +
            '<div class="bpbp-tap-hint">' + esc(t(ctx, isOpen ? 'tap_to_hide' : 'tap_to_pay')) + '</div>' +
          '</button>' +
          (isOpen ? renderDuePanel(it) : '') +
        '</div>';
      }).join('');
  }

  function renderReportedList(list) {
    const ctx = state.ctx;
    const lg = curLang(ctx);
    if (!list.length) return '';

    return '<div class="bpbp-sec-lbl">' + esc(tf(ctx, 'sec_reported', { n: list.length })) + '</div>' +
      list.map(function (it) {
        return '<div class="bpbp-item is-reported bpbp-hist-item">' +
          '<div class="bpbp-item-row">' +
            '<div style="min-width:0">' +
              '<div class="bpbp-club">' + esc(it.clubName) + '</div>' +
              '<div class="bpbp-mut" style="margin:2px 0 0">' + esc(formatDay(it.day, lg)) + ' · BP' + esc(it.code) + '</div>' +
              '<span class="bpbp-pill reported">' + esc(t(ctx, 'st_reported')) + '</span>' +
            '</div>' +
            '<div class="bpbp-amt-sm">' + esc(formatVnd(it.amount, lg)) + '</div>' +
          '</div>' +
        '</div>';
      }).join('');
  }

  function renderHistoryList(list) {
    const ctx = state.ctx;
    const lg = curLang(ctx);
    if (!list.length) return '';

    const rowsHtml = state.historyOpen
      ? list.map(function (it) {
          let stText = t(ctx, 'st_' + it.status);
          if (it.status === 'paid' && it.method) {
            stText += ' (' + t(ctx, it.method === 'cash' ? 'method_cash' : 'method_bank') + ')';
          }
          const cls = it.status === 'paid' ? 'is-paid' : '';
          return '<div class="bpbp-item ' + cls + ' bpbp-hist-item">' +
            '<div class="bpbp-item-row">' +
              '<div style="min-width:0">' +
                '<div class="bpbp-club">' + esc(it.clubName) + '</div>' +
                '<div class="bpbp-mut" style="margin:2px 0 0">' + esc(formatDay(it.day, lg)) + ' · BP' + esc(it.code) + '</div>' +
                '<span class="bpbp-pill ' + esc(it.status) + '">' + esc(stText) + '</span>' +
              '</div>' +
              '<div class="bpbp-amt-sm">' + esc(formatVnd(it.amount, lg)) + '</div>' +
            '</div>' +
          '</div>';
        }).join('')
      : '';

    return '<button type="button" class="bpbp-hist-toggle" data-bpbp-hist="1" aria-expanded="' + (state.historyOpen ? 'true' : 'false') + '">' +
      '<span>' + esc(tf(ctx, 'sec_history', { n: list.length })) + '</span>' +
      '<span>' + (state.historyOpen ? '▲' : '▼') + '</span>' +
    '</button>' + rowsHtml;
  }

  function draw() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    ensureStyles();

    const dueList = state.items.filter(function (x) { return x.status === 'due'; });
    const repList = state.items.filter(function (x) { return x.status === 'reported'; });
    const histList = state.items.filter(function (x) { return x.status === 'paid' || x.status === 'waived'; });

    let bodyHtml = '';
    if (state.loading && !state.loaded) {
      bodyHtml = '<p class="bpbp-mut">' + esc(t(ctx, 'loading')) + '</p>';
    } else {
      if (state.notice) {
        bodyHtml += '<div class="bpbp-msg ok" role="status">' + esc(state.notice) + '</div>';
      }
      if (state.error) {
        bodyHtml += '<div class="bpbp-msg err" role="alert">' +
          '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">' +
            '<span>' + esc(state.error) + '</span>' +
            '<button type="button" class="bpbp-btn neu" data-bpbp-refresh="1">' + esc(t(ctx, 'retry')) + '</button>' +
          '</div>' +
        '</div>';
      }

      if (!dueList.length && !repList.length && !histList.length && !state.error) {
        bodyHtml += '<p class="bpbp-mut">' + esc(t(ctx, 'empty_all')) + '</p>';
      } else {
        bodyHtml += renderDueList(dueList);
        bodyHtml += renderReportedList(repList);
        bodyHtml += renderHistoryList(histList);
      }
    }

    el.innerHTML =
      '<div class="bpbp-card">' +
        '<div class="bpbp-head">' +
          '<h2 class="bpbp-title">' +
            '<span>' + esc(t(ctx, 'title')) + '</span>' +
            (dueList.length ? '<span class="bpbp-badge-hot">' + esc(tf(ctx, 'unpaid_badge', { n: dueList.length })) + '</span>' : '') +
          '</h2>' +
          '<button type="button" class="bpbp-btn neu" data-bpbp-refresh="1"' + (state.loading ? ' disabled' : '') + '>' +
            esc(state.loading ? t(ctx, 'loading') : t(ctx, 'refresh')) +
          '</button>' +
        '</div>' +
        bodyHtml +
      '</div>';

    bindEvents();
  }

  function bindEvents() {
    const el = state.el;
    if (!el) return;

    const refreshBtns = el.querySelectorAll('[data-bpbp-refresh]');
    for (let i = 0; i < refreshBtns.length; i++) {
      refreshBtns[i].addEventListener('click', function () {
        state.notice = '';
        loadList();
      });
    }

    const toggleBtns = el.querySelectorAll('[data-bpbp-toggle]');
    for (let i = 0; i < toggleBtns.length; i++) {
      toggleBtns[i].addEventListener('click', function () {
        const id = this.getAttribute('data-bpbp-toggle');
        state.expandedId = (state.expandedId === id) ? '' : id;
        draw();
      });
    }

    const histBtn = el.querySelector('[data-bpbp-hist]');
    if (histBtn) {
      histBtn.addEventListener('click', function () {
        state.historyOpen = !state.historyOpen;
        draw();
      });
    }

    const copyBtns = el.querySelectorAll('[data-bpbp-copy]');
    for (let i = 0; i < copyBtns.length; i++) {
      copyBtns[i].addEventListener('click', function () {
        const val = this.getAttribute('data-bpbp-copy') || '';
        const ckey = this.getAttribute('data-ckey') || '';
        copyText(val, function () {
          state.copiedKey = ckey;
          clearTimeout(state.copiedTimer);
          draw();
          state.copiedTimer = setTimeout(function () {
            state.copiedKey = '';
            draw();
          }, 1800);
        });
      });
    }

    const reportBtns = el.querySelectorAll('[data-bpbp-report]');
    for (let i = 0; i < reportBtns.length; i++) {
      reportBtns[i].addEventListener('click', function () {
        const id = this.getAttribute('data-bpbp-report');
        if (id) reportPaid(id);
      });
    }
  }

  /* ==========================================================================
   * HÀM XUẤT RA: render(el, ctx), refresh(), getUnpaidCount(), reset(), formatVnd(), T
   * ========================================================================== */
  // Quay lại trang (vd. vừa chuyển khoản trong app ngân hàng) sau ≥ 15 giây: tải lại để thấy ngay khoản CLB / SePay vừa xác nhận
  const AUTO_REFRESH_MS = 15000;
  let visBound = false;
  function bindVisibilityRefresh() {
    if (visBound || typeof document === 'undefined' || !document.addEventListener) return;
    visBound = true;
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      if (!state.el || !document.contains(state.el) || !state.loaded || state.loading || state.reportingId) return;
      if (Date.now() - (state.fetchedAt || 0) < AUTO_REFRESH_MS) return;
      loadList();
    });
  }

  function render(el, ctx) {
    if (!el || !ctx) return Promise.resolve(0);
    bindVisibilityRefresh();
    // Đang tải dở thì chỉ vẽ lại (trang tài khoản vẽ lại nhiều lần khi các phần khác tải xong)
    const needFetch = (!state.loaded && !state.loading) || (ctx.force === true);
    state.el = el;
    state.ctx = ctx;

    if (needFetch) {
      return loadList();
    }
    draw();
    return Promise.resolve(countUnpaid());
  }

  function refresh() {
    return loadList();
  }

  function getUnpaidCount() {
    return countUnpaid();
  }

  // Bản sao danh sách khoản đã tải (để trang Tài khoản ghi tóm tắt "chờ CLB xác nhận")
  function getItems() {
    return state.items.map(function (x) { return Object.assign({}, x); });
  }

  function reset() {
    state.loaded = false;
    state.loading = false;
    state.items = [];
    state.error = '';
    state.notice = '';
    state.expandedId = '';
    state.historyOpen = false;
    state.reportingId = '';
    state.copiedKey = '';
  }

  return Object.freeze({
    T: T,
    formatVnd: formatVnd,
    render: render,
    refresh: refresh,
    getUnpaidCount: getUnpaidCount,
    getItems: getItems,
    reset: reset
  });
}));