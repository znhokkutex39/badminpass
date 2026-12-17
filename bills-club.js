/**
 * BadminPass — Module giao diện gửi & theo dõi thu tiền buổi đánh cho CLB (window.BPBillsClub)
 * - Thuần ES2018, không framework, không thư viện ngoài, chạy tốt từ 375px (iPhone Safari / Android Chrome).
 * - Gắn vào app bằng: BPBillsClub.mount(el, ctx) — an toàn khi app gọi lại mỗi lần vẽ lại trang.
 * - Dùng các biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win / --ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPBillsClub = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const MAX_AMOUNT = 10000000;
  const PAY_BASE_URL = 'https://app.badminpass.com/pay.html#';
  const STYLE_ID = 'bp-bills-club-css';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      title: '💸 Thu tiền buổi đánh',
      need_login_title: 'Cần đăng nhập tài khoản CLB',
      need_login_desc: 'Hãy đăng nhập tài khoản chủ CLB hoặc người điều hành để cài đặt tài khoản ngân hàng và gửi tiền buổi cho thành viên.',
      loading: 'Đang tải dữ liệu…',
      retry: 'Thử lại',
      refresh: '↻ Làm mới',

      bank_title: '🏦 Tài khoản nhận tiền CLB',
      bank_edit: 'Đổi TK',
      bank_cancel: 'Huỷ',
      bank_search_ph: 'Tìm ngân hàng (VD: VCB, Techcombank, MB…)',
      bank_choose: 'Chọn ngân hàng',
      bank_selected: 'Đã chọn',
      bank_no_match: 'Không tìm thấy ngân hàng phù hợp.',
      bank_acc_no: 'Số tài khoản',
      bank_acc_no_ph: 'VD: 0011001932418',
      bank_acc_name: 'Tên chủ tài khoản (không dấu, in hoa)',
      bank_acc_name_ph: 'VD: NGUYEN VAN A',
      bank_acc_preview: 'Sẽ lưu:',
      bank_save: '💾 Lưu tài khoản nhận tiền',
      bank_saving: 'Đang lưu…',
      bank_saved: 'Đã lưu tài khoản nhận tiền.',
      bank_op_wait: 'Chủ CLB cần nhập tài khoản nhận tiền để tạo mã VietQR.',
      bank_missing_for_qr: 'CLB chưa cài tài khoản ngân hàng. Chủ CLB cần nhập tài khoản nhận tiền trước khi hiện mã QR.',

      send_section_title: '📋 Bảng gửi tiền buổi',
      send_toggle_open: '✏️ Chỉnh / gửi bổ sung',
      send_toggle_close: '▲ Thu gọn bảng gửi',
      send_col_send: 'Gửi',
      send_col_member: 'Thành viên',
      send_col_amount: 'Số tiền (đ)',
      send_empty_rows: 'Chưa có danh sách người chơi cho buổi này.',
      send_total_line: 'Chọn {n} người · Tổng {total}',
      send_note_ph: 'Ghi chú buổi đánh (không bắt buộc, VD: Sân 1-2 + 6 quả cầu)',
      send_btn: '📤 Gửi tiền buổi cho thành viên',
      send_btn_update: '📤 Cập nhật & gửi bổ sung',
      sending: 'Đang gửi…',
      send_confirm_title: 'Xác nhận gửi tiền buổi',
      send_confirm_body: 'Gửi {n} người, tổng {total}',
      send_confirm_locked_note: 'Khoản đã xác nhận thu hoặc đã miễn trước đó sẽ được giữ nguyên.',
      send_confirm_ok: 'Gửi ngay',
      send_done: 'Đã gửi tiền buổi cho {n} người.',
      send_done_locked: 'Đã cập nhật ({locked} khoản đã thu/miễn được giữ nguyên).',
      send_need_one: 'Hãy tích ít nhất 1 người để gửi.',

      list_summary: 'Đã thu {paid}/{totalPeople} người · {collected} / {total}',
      filter_all: 'Tất cả',
      filter_due: 'Chưa nộp',
      filter_reported: 'Đã báo chuyển',
      list_empty: 'Không có khoản nào trong mục này.',
      tag_guest: 'khách',
      tag_linked: '✓ TK',
      tag_paid_local: 'đã thu tại sân',
      st_due: 'Chưa nộp',
      st_reported: 'Đã báo chuyển',
      st_paid: 'Đã nhận ✓',
      st_waived: 'Miễn',
      st_cancelled: 'Đã huỷ',
      method_bank: 'chuyển khoản',
      method_cash: 'tiền mặt',
      code_lbl: 'Mã CK:',

      btn_paid_bank: 'Đã nhận CK',
      btn_paid_cash: 'Tiền mặt',
      btn_waive: 'Miễn',
      btn_edit_amt: 'Sửa tiền',
      btn_undo: 'Hoàn tác',
      btn_qr: 'QR',
      btn_share: 'Gửi link',
      btn_guest_qr: '📱 Hiện QR thu tiền khách',
      btn_guest_qr_count: '📱 Hiện QR thu tiền khách ({n})',

      modal_close: 'Đóng',
      modal_cancel: 'Huỷ',
      modal_confirm: 'Xác nhận',
      edit_amt_title: 'Sửa số tiền · {name}',
      edit_amt_lbl: 'Số tiền mới (đồng)',
      edit_amt_reason_lbl: 'Lý do (không bắt buộc)',
      edit_amt_reason_ph: 'VD: Về sớm 30 phút',
      edit_amt_reported_note: 'Khoản này đang ở trạng thái Đã báo chuyển; sửa số tiền sẽ đưa về Chưa nộp.',
      edit_amt_saved: 'Đã cập nhật số tiền.',

      undo_title: 'Hoàn tác về Chưa nộp · {name}',
      undo_desc: 'Bắt buộc nhập lý do khi hoàn tác khoản đã thu hoặc đã miễn.',
      undo_reason_lbl: 'Lý do hoàn tác',
      undo_reason_ph: 'VD: Nhầm người chuyển khoản',
      undo_need_reason: 'Vui lòng nhập lý do hoàn tác.',
      undo_done: 'Đã hoàn tác về Chưa nộp.',

      mark_paid_bank_done: 'Đã xác nhận nhận chuyển khoản.',
      mark_paid_cash_done: 'Đã xác nhận thu tiền mặt.',
      mark_waived_done: 'Đã miễn khoản này.',

      qr_title: 'Mã VietQR chuyển khoản',
      qr_guest_title: 'Quét mã thanh toán tại sân',
      qr_bank: 'Ngân hàng',
      qr_acc_no: 'Số tài khoản',
      qr_acc_name: 'Chủ tài khoản',
      qr_amount: 'Số tiền',
      qr_memo: 'Nội dung CK',
      qr_copy_acc: 'Chép STK',
      qr_copy_memo: 'Chép nội dung',
      qr_copied: 'Đã sao chép.',
      qr_no_lib: 'Không tạo được mã QR (thiếu bộ vẽ QR hoặc VietQR).',
      qr_no_unpaid_guest: 'Không còn khách vãng lai nào chưa nộp tiền.',

      share_msg: '{club} · Tiền cầu lông ngày {day} của {name}: {amount}. Mở link xem mã QR & báo đã chuyển:',
      share_copied: 'Đã sao chép link thanh toán.',

      err_NOT_OWNER: 'Chỉ chủ CLB mới được đổi tài khoản nhận tiền.',
      err_FORBIDDEN: 'Bạn không có quyền thực hiện thao tác này.',
      err_BAD_BIN: 'Vui lòng chọn ngân hàng hợp lệ.',
      err_BAD_ACCOUNT: 'Số tài khoản chỉ gồm chữ hoa không dấu hoặc số (4–19 ký tự).',
      err_BAD_ACCOUNT_NAME: 'Tên chủ tài khoản không dấu, in hoa (2–50 ký tự).',
      err_BAD_AMOUNT: 'Số tiền phải là số nguyên từ 0 đến 10.000.000đ.',
      err_BAD_STATE: 'Trạng thái khoản đã thay đổi. Đang tải lại…',
      err_LOCKED: 'Khoản này đã thu hoặc đã miễn nên không sửa được.',
      err_REASON_REQUIRED: 'Vui lòng nhập lý do.',
      err_NETWORK: 'Không kết nối được máy chủ. Vui lòng thử lại.',
      err_GENERIC: 'Có lỗi xảy ra ({code}). Vui lòng thử lại.'
    },
    en: {
      title: '💸 Session fee collection',
      need_login_title: 'Club account sign-in required',
      need_login_desc: 'Sign in with a club owner or operator account to configure the bank account and send session fees to members.',
      loading: 'Loading…',
      retry: 'Retry',
      refresh: '↻ Refresh',

      bank_title: '🏦 Club receiving bank account',
      bank_edit: 'Edit',
      bank_cancel: 'Cancel',
      bank_search_ph: 'Search bank (e.g. VCB, Techcombank, MB…)',
      bank_choose: 'Select bank',
      bank_selected: 'Selected',
      bank_no_match: 'No matching bank found.',
      bank_acc_no: 'Account number',
      bank_acc_no_ph: 'e.g. 0011001932418',
      bank_acc_name: 'Account holder name (uppercase, no accents)',
      bank_acc_name_ph: 'e.g. NGUYEN VAN A',
      bank_acc_preview: 'Will save:',
      bank_save: '💾 Save bank account',
      bank_saving: 'Saving…',
      bank_saved: 'Bank account saved.',
      bank_op_wait: 'The club owner needs to enter the receiving bank account to generate VietQR codes.',
      bank_missing_for_qr: 'No bank account configured yet. Ask the club owner to enter it before showing a QR code.',

      send_section_title: '📋 Send session fees',
      send_toggle_open: '✏️ Edit / add more',
      send_toggle_close: '▲ Hide send table',
      send_col_send: 'Send',
      send_col_member: 'Member',
      send_col_amount: 'Amount (VND)',
      send_empty_rows: 'No players calculated for this session yet.',
      send_total_line: 'Selected {n} players · Total {total}',
      send_note_ph: 'Session note (optional, e.g. Courts 1-2 + 6 shuttles)',
      send_btn: '📤 Send session fees to members',
      send_btn_update: '📤 Update & send new items',
      sending: 'Sending…',
      send_confirm_title: 'Confirm sending fees',
      send_confirm_body: 'Send to {n} players, total {total}',
      send_confirm_locked_note: 'Items already paid or waived will stay unchanged.',
      send_confirm_ok: 'Send now',
      send_done: 'Sent fees to {n} players.',
      send_done_locked: 'Updated ({locked} paid/waived items kept unchanged).',
      send_need_one: 'Select at least 1 player to send.',

      list_summary: 'Collected {paid}/{totalPeople} · {collected} / {total}',
      filter_all: 'All',
      filter_due: 'Unpaid',
      filter_reported: 'Reported',
      list_empty: 'No items match this filter.',
      tag_guest: 'guest',
      tag_linked: '✓ Acct',
      tag_paid_local: 'paid at venue',
      st_due: 'Unpaid',
      st_reported: 'Reported paid',
      st_paid: 'Paid ✓',
      st_waived: 'Waived',
      st_cancelled: 'Cancelled',
      method_bank: 'bank transfer',
      method_cash: 'cash',
      code_lbl: 'Code:',

      btn_paid_bank: 'Bank received',
      btn_paid_cash: 'Cash',
      btn_waive: 'Waive',
      btn_edit_amt: 'Edit amount',
      btn_undo: 'Undo',
      btn_qr: 'QR',
      btn_share: 'Send link',
      btn_guest_qr: '📱 Show guest payment QR',
      btn_guest_qr_count: '📱 Show guest payment QR ({n})',

      modal_close: 'Close',
      modal_cancel: 'Cancel',
      modal_confirm: 'Confirm',
      edit_amt_title: 'Edit amount · {name}',
      edit_amt_lbl: 'New amount (VND)',
      edit_amt_reason_lbl: 'Reason (optional)',
      edit_amt_reason_ph: 'e.g. Left 30 min early',
      edit_amt_reported_note: 'This item is marked Reported; changing the amount resets it to Unpaid.',
      edit_amt_saved: 'Amount updated.',

      undo_title: 'Undo to Unpaid · {name}',
      undo_desc: 'A reason is required to undo a paid or waived item.',
      undo_reason_lbl: 'Reason',
      undo_reason_ph: 'e.g. Wrong transfer matched',
      undo_need_reason: 'Please enter a reason.',
      undo_done: 'Reverted to Unpaid.',

      mark_paid_bank_done: 'Confirmed bank transfer.',
      mark_paid_cash_done: 'Confirmed cash payment.',
      mark_waived_done: 'Item waived.',

      qr_title: 'VietQR Bank Transfer',
      qr_guest_title: 'Scan to pay at court',
      qr_bank: 'Bank',
      qr_acc_no: 'Account No.',
      qr_acc_name: 'Account Name',
      qr_amount: 'Amount',
      qr_memo: 'Transfer Memo',
      qr_copy_acc: 'Copy Acct',
      qr_copy_memo: 'Copy Memo',
      qr_copied: 'Copied.',
      qr_no_lib: 'Unable to render QR (missing QR or VietQR module).',
      qr_no_unpaid_guest: 'No unpaid walk-in guests remaining.',

      share_msg: '{club} · Badminton fee ({day}) for {name}: {amount}. Open link for VietQR & confirm transfer:',
      share_copied: 'Payment link copied.',

      err_NOT_OWNER: 'Only the club owner can update the bank account.',
      err_FORBIDDEN: 'You do not have permission for this action.',
      err_BAD_BIN: 'Please select a valid bank.',
      err_BAD_ACCOUNT: 'Account number must be 4–19 uppercase letters or digits.',
      err_BAD_ACCOUNT_NAME: 'Account name must be 2–50 uppercase ASCII characters.',
      err_BAD_AMOUNT: 'Amount must be an integer between 0 and 10,000,000 VND.',
      err_BAD_STATE: 'Item status changed. Reloading…',
      err_LOCKED: 'Paid or waived items cannot be edited.',
      err_REASON_REQUIRED: 'Please enter a reason.',
      err_NETWORK: 'Network error. Please try again.',
      err_GENERIC: 'Something went wrong ({code}). Please try again.'
    },
    ja: {
      title: '💸 練習参加費の請求・集金',
      need_login_title: 'クラブアカウントでログインが必要です',
      need_login_desc: '振込先口座の設定やメンバーへの参加費送信を行うには、管理者または運営者アカウントでログインしてください。',
      loading: '読み込み中…',
      retry: '再試行',
      refresh: '↻ 更新',

      bank_title: '🏦 クラブの振込先口座',
      bank_edit: '口座を変更',
      bank_cancel: 'キャンセル',
      bank_search_ph: '銀行を検索（例: VCB, Techcombank, MB…）',
      bank_choose: '銀行を選択',
      bank_selected: '選択中',
      bank_no_match: '一致する銀行が見つかりません。',
      bank_acc_no: '口座番号',
      bank_acc_no_ph: '例: 0011001932418',
      bank_acc_name: '口座名義（半角英大文字）',
      bank_acc_name_ph: '例: NGUYEN VAN A',
      bank_acc_preview: '保存される名義:',
      bank_save: '💾 振込先口座を保存',
      bank_saving: '保存中…',
      bank_saved: '振込先口座を保存しました。',
      bank_op_wait: 'VietQRを作成するには、クラブ管理者が振込先口座を登録する必要があります。',
      bank_missing_for_qr: '振込先口座が未登録です。先にクラブ管理者が口座を登録してください。',

      send_section_title: '📋 参加費の送信リスト',
      send_toggle_open: '✏️ 金額修正・追加送信',
      send_toggle_close: '▲ 送信リストを閉じる',
      send_col_send: '送信',
      send_col_member: 'メンバー',
      send_col_amount: '金額 (ドン)',
      send_empty_rows: 'この練習回の参加者がまだありません。',
      send_total_line: '{n}名選択 · 合計 {total}',
      send_note_ph: 'メモ（任意・例: コート1-2 + シャトル6個）',
      send_btn: '📤 メンバーへ参加費を送信',
      send_btn_update: '📤 更新して追加送信',
      sending: '送信中…',
      send_confirm_title: '参加費の送信確認',
      send_confirm_body: '{n}名へ送信、合計 {total}',
      send_confirm_locked_note: 'すでに集金済み・免除の項目はそのまま保持されます。',
      send_confirm_ok: '送信する',
      send_done: '{n}名へ参加費を送信しました。',
      send_done_locked: '更新しました（集金済み・免除の{locked}件は保持）。',
      send_need_one: '送信する人を1名以上選んでください。',

      list_summary: '集金済 {paid}/{totalPeople}名 · {collected} / {total}',
      filter_all: 'すべて',
      filter_due: '未払い',
      filter_reported: '振込報告あり',
      list_empty: '該当する項目はありません。',
      tag_guest: 'ゲスト',
      tag_linked: '✓ 連携',
      tag_paid_local: '会場で受領済',
      st_due: '未払い',
      st_reported: '振込報告あり',
      st_paid: '確認済 ✓',
      st_waived: '免除',
      st_cancelled: '取消',
      method_bank: '振込',
      method_cash: '現金',
      code_lbl: '振込コード:',

      btn_paid_bank: '振込確認',
      btn_paid_cash: '現金',
      btn_waive: '免除',
      btn_edit_amt: '金額修正',
      btn_undo: '取り消し',
      btn_qr: 'QR',
      btn_share: 'リンク送信',
      btn_guest_qr: '📱 ゲスト集金用QRを表示',
      btn_guest_qr_count: '📱 ゲスト集金用QRを表示 ({n})',

      modal_close: '閉じる',
      modal_cancel: 'キャンセル',
      modal_confirm: '確定',
      edit_amt_title: '金額を修正 · {name}',
      edit_amt_lbl: '新しい金額（ドン）',
      edit_amt_reason_lbl: '理由（任意）',
      edit_amt_reason_ph: '例: 30分早退',
      edit_amt_reported_note: '振込報告ありの項目です。金額を変更すると未払いに戻ります。',
      edit_amt_saved: '金額を更新しました。',

      undo_title: '未払いに戻す · {name}',
      undo_desc: '確認済み・免除を取り消すには理由の入力が必要です。',
      undo_reason_lbl: '取り消す理由',
      undo_reason_ph: '例: 別の人の振込と誤認',
      undo_need_reason: '理由を入力してください。',
      undo_done: '未払いに戻しました。',

      mark_paid_bank_done: '振込を確認しました。',
      mark_paid_cash_done: '現金での受領を確認しました。',
      mark_waived_done: '免除に設定しました。',

      qr_title: 'VietQR 振込コード',
      qr_guest_title: 'コートでのQR決済',
      qr_bank: '銀行',
      qr_acc_no: '口座番号',
      qr_acc_name: '口座名義',
      qr_amount: '金額',
      qr_memo: '振込メモ',
      qr_copy_acc: '口座番号をコピー',
      qr_copy_memo: 'メモをコピー',
      qr_copied: 'コピーしました。',
      qr_no_lib: 'QRコードを作成できません（QR/VietQRモジュール未読込）。',
      qr_no_unpaid_guest: '未払いのビジターはいません。',

      share_msg: '{club} · {day}の参加費（{name}）: {amount}。リンクからQR表示・振込報告ができます:',
      share_copied: '支払いリンクをコピーしました。',

      err_NOT_OWNER: '振込先口座を変更できるのはクラブ管理者のみです。',
      err_FORBIDDEN: 'この操作の権限がありません。',
      err_BAD_BIN: '有効な銀行を選択してください。',
      err_BAD_ACCOUNT: '口座番号は4〜19文字の半角英大文字・数字のみです。',
      err_BAD_ACCOUNT_NAME: '口座名義は2〜50文字の半角英大文字・スペースのみです。',
      err_BAD_AMOUNT: '金額は0〜10,000,000ドンの整数で入力してください。',
      err_BAD_STATE: '状態が更新されています。再読み込みします…',
      err_LOCKED: '確認済み・免除の項目は変更できません。',
      err_REASON_REQUIRED: '理由を入力してください。',
      err_NETWORK: 'サーバーに接続できませんでした。もう一度お試しください。',
      err_GENERIC: 'エラーが発生しました（{code}）。もう一度お試しください。'
    }
  };

  /* ==========================================================================
   * TIỆN ÍCH CHUNG (ESCAPE HTML, TIỀN ĐỒNG NGUYÊN, NGÔN NGỮ, CSS)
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
   * Định dạng tiền Đồng Việt Nam (luôn số nguyên):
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

  /**
   * Chuẩn hoá số nguyên đồng từ chuỗi nhập: chỉ giữ chữ số, không âm, không lẻ, <= 10.000.000.
   */
  function parseIntMoney(raw) {
    const digits = String(raw == null ? '' : raw).replace(/\D/g, '');
    if (!digits) return 0;
    const n = parseInt(digits, 10);
    if (!Number.isInteger(n) || n < 0) return 0;
    return Math.min(MAX_AMOUNT, n);
  }

  function normalizeSearch(s) {
    return String(s == null ? '' : s)
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();
  }

  function normalizeAccName(ctx, s) {
    if (ctx && ctx.vietqr && typeof ctx.vietqr.normalizeName === 'function') {
      return ctx.vietqr.normalizeName(s);
    }
    return String(s == null ? '' : s)
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50)
      .trim();
  }

  function normalizeAccNo(s) {
    return String(s == null ? '' : s)
      .toUpperCase()
      .replace(/[^0-9A-Z]/g, '')
      .slice(0, 19);
  }

  function copyText(ctx, text, okKey) {
    const done = function () {
      if (ctx && typeof ctx.toast === 'function') ctx.toast(t(ctx, okKey || 'qr_copied'));
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () {
        fallbackCopy(text, done);
      });
    } else {
      fallbackCopy(text, done);
    }
  }

  function fallbackCopy(text, onDone) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      if (onDone) onDone();
    } catch (e) {}
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpbc-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpbc-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px}' +
      '.bpbc-title{font-size:17px;font-weight:800;margin:0}' +
      '.bpbc-sub{font-size:14px;color:var(--mut,#5d7066);margin:4px 0}' +
      '.bpbc-sec{border-top:1px solid var(--bd,#d9e5dd);padding-top:12px;margin-top:12px}' +
      '.bpbc-sec:first-of-type{border-top:0;padding-top:0;margin-top:0}' +
      '.bpbc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpbc-between{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '.bpbc-btn{font:inherit;font-size:14px;font-weight:700;min-height:40px;padding:8px 12px;border-radius:10px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.bpbc-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpbc-btn.big{width:100%;min-height:48px;font-size:16px;border-radius:12px;margin-top:10px}' +
      '.bpbc-btn.sec{background:transparent;color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpbc-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpbc-btn.warn{background:var(--warn-bg,#fef3c7);color:var(--warn,#d97706);border:1.5px solid var(--warn,#d97706)}' +
      '.bpbc-btn.dg{background:transparent;color:var(--dg,#c0392b);border:1px solid var(--dg,#c0392b)}' +
      '.bpbc-inp{width:100%;font:inherit;font-size:15px;min-height:42px;padding:8px 10px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--bg,#f3f7f4);color:var(--tx,#14231a)}' +
      '.bpbc-inp:focus{outline:2px solid var(--pri,#118a4a);outline-offset:-1px}' +
      '.bpbc-lbl{display:block;font-size:14px;font-weight:700;margin:10px 0 4px}' +
      '.bpbc-box{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 12px;margin:8px 0}' +
      '.bpbc-box.ok{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpbc-box.warn{background:var(--warn-bg,#fef3c7);border-color:var(--warn,#d97706);color:var(--warn,#d97706);font-weight:600}' +
      '.bpbc-box.err{background:var(--warn-bg,#fef3c7);border-color:var(--dg,#c0392b);color:var(--dg,#c0392b);font-weight:600}' +
      '.bpbc-bank-list{max-height:176px;overflow-y:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--bd,#d9e5dd);border-radius:10px;background:var(--card,#fff);margin-top:6px}' +
      '.bpbc-bank-opt{width:100%;text-align:left;background:transparent;color:var(--tx,#14231a);border:0;border-bottom:1px solid var(--bd,#d9e5dd);padding:9px 10px;min-height:42px;font:inherit;font-size:14px;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px}' +
      '.bpbc-bank-opt:last-child{border-bottom:0}' +
      '.bpbc-bank-opt.on{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);font-weight:700}' +
      '.bpbc-draft-row{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--bd,#d9e5dd)}' +
      '.bpbc-draft-row:last-child{border-bottom:0}' +
      '.bpbc-chk{width:22px;height:22px;accent-color:var(--pri,#118a4a);flex-shrink:0;cursor:pointer}' +
      '.bpbc-draft-info{flex:1;min-width:0}' +
      '.bpbc-draft-name{font-weight:700;font-size:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
      '.bpbc-amt-col{width:118px;flex-shrink:0;text-align:right}' +
      '.bpbc-amt-inp{width:100%;font:inherit;font-size:15px;font-weight:700;text-align:right;min-height:40px;padding:6px 8px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--bg,#f3f7f4);color:var(--tx,#14231a)}' +
      '.bpbc-amt-fmt{font-size:12px;color:var(--mut,#5d7066);margin-top:2px}' +
      '.bpbc-tag{display:inline-flex;align-items:center;padding:2px 7px;border-radius:999px;font-size:12px;font-weight:700;margin-left:4px;vertical-align:middle}' +
      '.bpbc-tag.guest{background:var(--warn-bg,#fef3c7);color:var(--warn,#d97706)}' +
      '.bpbc-tag.linked{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a)}' +
      '.bpbc-tag.due{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpbc-tag.reported{background:var(--warn,#d97706);color:#fff}' +
      '.bpbc-tag.paid{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border:1px solid var(--pri,#118a4a)}' +
      '.bpbc-tag.waived{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px dashed var(--bd,#d9e5dd)}' +
      '.bpbc-filters{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}' +
      '.bpbc-pill{font:inherit;font-size:13.5px;font-weight:700;min-height:40px;padding:6px 11px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--bg,#f3f7f4);color:var(--tx,#14231a);cursor:pointer}' +
      '.bpbc-pill.on{background:var(--pri,#118a4a);border-color:var(--pri,#118a4a);color:#fff}' +
      '.bpbc-item{border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 11px;margin:8px 0;background:var(--bg,#f3f7f4)}' +
      '.bpbc-item.is-reported{border:2px solid var(--warn,#d97706);background:var(--warn-bg,#fef3c7)}' +
      '.bpbc-item.is-paid{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpbc-item.is-waived{opacity:.78}' +
      '.bpbc-item-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}' +
      '.bpbc-item-amt{font-size:16px;font-weight:800;color:var(--pri,#118a4a);white-space:nowrap}' +
      '.bpbc-item-acts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}' +
      '.bpbc-item-acts .bpbc-btn{min-height:40px;padding:6px 10px;font-size:13.5px}' +
      '.bpbc-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:14px;z-index:80}' +
      '.bpbc-modal{width:100%;max-width:420px;max-height:92vh;overflow-y:auto;background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:16px;box-shadow:0 12px 32px rgba(0,0,0,.28)}' +
      '.bpbc-qr-wrap{display:flex;justify-content:center;align-items:center;background:#fff;border-radius:12px;padding:12px;margin:10px 0;border:1px solid var(--bd,#d9e5dd)}' +
      '.bpbc-qr-wrap svg{display:block;max-width:100%;height:auto}' +
      '.bpbc-kv{display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid var(--bd,#d9e5dd);font-size:14px}' +
      '.bpbc-kv:last-child{border-bottom:0}' +
      '.bpbc-kv span:first-child{color:var(--mut,#5d7066)}' +
      '.bpbc-kv b{text-align:right;word-break:break-word}' +
      '.bpbc-guest-amt{text-align:center;font-size:26px;font-weight:900;color:var(--pri,#118a4a);margin:4px 0}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI NỘI BỘ MODULE (BỀN VỮNG QUA CÁC LẦN APP GỌI LẠI mount(el, ctx))
   * ========================================================================== */
  const state = {
    el: null,
    ctx: null,
    scopeKey: '',
    loading: false,
    busy: false,
    loadError: '',
    bankLoaded: false,
    bank: null,             // { bin, accountNo, accountName } | null
    showBankForm: false,
    bankSearch: '',
    bankForm: { bin: '', accountNo: '', accountName: '' },
    billsLoaded: false,
    bills: [],              // billView[] từ máy chủ
    filter: 'all',          // 'all' | 'due' | 'reported'
    showSendEditor: true,
    draftNote: '',
    draftOrder: [],         // [playerId]
    draftById: Object.create(null), // playerId -> { playerId, name, amount, guest, linked, checked, edited }
    modal: null,            // null | { type: 'confirmSend'|'editAmount'|'undo'|'qr'|'guestQr', ... }
    escBound: false,
    reqSeq: 0
  };

  function scopeKeyOf(ctx) {
    return [
      ctx.clubName || '',
      ctx.clubShort || '',
      ctx.day || '',
      ctx.ses || '',
      ctx.role || ''
    ].join('|');
  }

  /**
   * Đồng bộ ctx.rows vào bảng nháp gửi tiền:
   * - Giữ lại số tiền/ô tích người dùng đang sửa dở nếu cùng buổi.
   * - Với dòng chưa sửa tay, cập nhật theo số tiền mới app vừa tính.
   */
  function syncDraftFromRows(rows, resetAll) {
    const list = Array.isArray(rows) ? rows : [];
    const nextOrder = [];
    const nextMap = Object.create(null);

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      if (!r || !r.playerId) continue;
      const pid = String(r.playerId);
      const amt = parseIntMoney(r.amount);
      const prev = (!resetAll && state.draftById[pid]) ? state.draftById[pid] : null;
      nextOrder.push(pid);
      nextMap[pid] = {
        playerId: pid,
        name: String(r.name || ''),
        guest: Boolean(r.guest),
        linked: Boolean(r.linked),
        paidLocal: Boolean(r.paid),
        amount: (prev && prev.edited) ? prev.amount : amt,
        // Người đã được đánh dấu "đã trả" ở tab Tính tiền: mặc định không tích gửi (tránh đòi tiền 2 lần)
        checked: (prev && prev.editedCheck) ? prev.checked : (amt > 0 && !r.paid),
        edited: prev ? prev.edited : false,
        editedCheck: prev ? prev.editedCheck : false
      };
    }

    state.draftOrder = nextOrder;
    state.draftById = nextMap;
  }

  function currentBill() {
    const ses = String((state.ctx && state.ctx.ses) || '');
    const day = String((state.ctx && state.ctx.day) || '');
    for (let i = 0; i < state.bills.length; i++) {
      const b = state.bills[i];
      if (b.day === day && String(b.ses || '') === ses) return b;
    }
    return state.bills.length ? state.bills[0] : null;
  }

  function linkedMapFromCtx() {
    const map = Object.create(null);
    const rows = (state.ctx && Array.isArray(state.ctx.rows)) ? state.ctx.rows : [];
    for (let i = 0; i < rows.length; i++) {
      if (rows[i] && rows[i].playerId && rows[i].linked) {
        map[String(rows[i].playerId)] = true;
      }
    }
    return map;
  }

  function formatApiError(ctx, res) {
    if (!res || res.status === 0) return t(ctx, 'err_NETWORK');
    const code = (res.j && res.j.code) ? String(res.j.code) : ('HTTP ' + String(res.status || ''));
    const key = 'err_' + code;
    if (T.vi[key]) return t(ctx, key);
    return tf(ctx, 'err_GENERIC', { code: code });
  }

  function notify(msg) {
    if (state.ctx && typeof state.ctx.toast === 'function') {
      state.ctx.toast(msg);
    }
  }

  /* ==========================================================================
   * GỌI API MÁY CHỦ (LUÔN TẢI LẠI TỪ MÁY CHỦ SAU MỌI THAO TÁC)
   * ========================================================================== */
  async function loadAll(force) {
    const ctx = state.ctx;
    if (!ctx || typeof ctx.api !== 'function') return;
    if (ctx.role !== 'owner' && ctx.role !== 'operator') return;
    if (state.loading && !force) return;

    const seq = ++state.reqSeq;
    const expectedScope = state.scopeKey;
    state.loading = true;
    state.loadError = '';
    render();

    try {
      const pair = await Promise.all([
        ctx.api('/api/club/bank', { action: 'get' }),
        ctx.api('/api/club/bills', { action: 'list', day: ctx.day })
      ]);
      if (seq !== state.reqSeq || expectedScope !== state.scopeKey) return;

      const bankRes = pair[0];
      const billsRes = pair[1];

      if (bankRes && bankRes.ok && bankRes.j && bankRes.j.ok) {
        state.bank = bankRes.j.bank || null;
        state.bankLoaded = true;
        if (!state.bank && ctx.role === 'owner') {
          state.showBankForm = true;
        }
      } else {
        state.loadError = formatApiError(ctx, bankRes);
      }

      if (billsRes && billsRes.ok && billsRes.j && billsRes.j.ok) {
        state.bills = Array.isArray(billsRes.j.bills) ? billsRes.j.bills : [];
        state.billsLoaded = true;
        state.fetchedAt = Date.now();
        // Nếu buổi này đã gửi bill rồi thì mặc định thu gọn bảng gửi nháp để ưu tiên bảng theo dõi thu
        if (currentBill()) {
          state.showSendEditor = false;
        }
      } else if (!state.loadError) {
        state.loadError = formatApiError(ctx, billsRes);
      }
    } catch (e) {
      if (seq !== state.reqSeq) return;
      state.loadError = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === state.reqSeq) {
        state.loading = false;
        render();
      }
    }
  }

  async function reloadBillsOnly(quiet) {
    const ctx = state.ctx;
    if (!ctx || typeof ctx.api !== 'function') return;
    const scope = state.scopeKey;
    let res = null;
    try { res = await ctx.api('/api/club/bills', { action: 'list', day: ctx.day }); }
    catch (e) { if (quiet) return; throw e; }
    if (scope !== state.scopeKey) return;
    if (res && res.ok && res.j && res.j.ok) {
      state.bills = Array.isArray(res.j.bills) ? res.j.bills : [];
      state.billsLoaded = true;
      state.fetchedAt = Date.now();
      // Nếu modal QR đang mở, cập nhật lại item mới nhất từ máy chủ
      if (state.modal && (state.modal.type === 'qr' || state.modal.type === 'guestQr')) {
        const bill = currentBill();
        if (bill) {
          const updated = bill.items.find(function (x) { return x.id === state.modal.itemId; });
          if (!updated || (updated.status !== 'due' && updated.status !== 'reported')) {
            if (state.modal.type === 'guestQr') {
              const nextGuest = bill.items.find(function (x) {
                return x.guest && (x.status === 'due' || x.status === 'reported');
              });
              if (nextGuest) {
                state.modal.itemId = nextGuest.id;
              } else {
                state.modal = null;
              }
            } else {
              state.modal = null;
            }
          }
        }
      }
    } else if (!quiet) {
      notify(formatApiError(ctx, res));
    }
  }

  // Quay lại app (vd. từ app ngân hàng / SePay vừa báo) sau ≥ 15 giây: tải lại danh sách thu tiền, không làm phiền
  // khi đang gõ (sửa số tiền, tài khoản ngân hàng) hay đang có hộp xác nhận mở
  const AUTO_REFRESH_MS = 15000;
  let visBound = false;
  function bindVisibilityRefresh() {
    if (visBound || typeof document === 'undefined' || !document.addEventListener) return;
    visBound = true;
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible') return;
      const ctx = state.ctx;
      if (!state.el || !document.contains(state.el) || !ctx || !state.billsLoaded) return;
      if (ctx.role !== 'owner' && ctx.role !== 'operator') return;
      if (state.loading || state.busy) return;
      if (state.modal && state.modal.type !== 'qr' && state.modal.type !== 'guestQr') return;
      const ae = document.activeElement;
      if (ae && state.el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return;
      if (Date.now() - (state.fetchedAt || 0) < AUTO_REFRESH_MS) return;
      state.fetchedAt = Date.now();
      reloadBillsOnly(true).then(function () { if (state.el && document.contains(state.el)) render(); }).catch(function () {});
    });
  }

  async function reloadBankOnly() {
    const ctx = state.ctx;
    if (!ctx || typeof ctx.api !== 'function') return;
    const res = await ctx.api('/api/club/bank', { action: 'get' });
    if (res && res.ok && res.j && res.j.ok) {
      state.bank = res.j.bank || null;
      state.bankLoaded = true;
    }
  }

  /* ==========================================================================
   * CÁC HÀNH ĐỘNG CỦA NGƯỜI DÙNG
   * ========================================================================== */
  async function saveBank() {
    const ctx = state.ctx;
    if (!ctx || state.busy || ctx.role !== 'owner') return;

    const bin = String(state.bankForm.bin || '').trim();
    const accountNo = normalizeAccNo(state.bankForm.accountNo);
    const accountName = normalizeAccName(ctx, state.bankForm.accountName);
    state.bankForm.accountNo = accountNo;
    state.bankForm.accountName = accountName;

    if (!/^\d{6}$/.test(bin)) {
      notify(t(ctx, 'err_BAD_BIN'));
      return;
    }
    if (!/^[0-9A-Z]{4,19}$/.test(accountNo)) {
      notify(t(ctx, 'err_BAD_ACCOUNT'));
      return;
    }
    if (!/^[A-Z0-9 ]{2,50}$/.test(accountName)) {
      notify(t(ctx, 'err_BAD_ACCOUNT_NAME'));
      return;
    }

    state.busy = true;
    render();
    try {
      const res = await ctx.api('/api/club/bank', {
        action: 'set',
        bin: bin,
        accountNo: accountNo,
        accountName: accountName
      });
      if (res && res.ok && res.j && res.j.ok) {
        await reloadBankOnly();
        state.showBankForm = false;
        notify(t(ctx, 'bank_saved'));
      } else {
        notify(formatApiError(ctx, res));
      }
    } catch (e) {
      notify(t(ctx, 'err_NETWORK'));
    } finally {
      state.busy = false;
      render();
    }
  }

  function getSelectedDraftItems() {
    const out = [];
    for (let i = 0; i < state.draftOrder.length; i++) {
      const d = state.draftById[state.draftOrder[i]];
      if (!d || !d.checked) continue;
      const amt = parseIntMoney(d.amount);
      out.push({
        playerId: d.playerId,
        name: d.name,
        amount: amt,
        guest: d.guest
      });
    }
    return out;
  }

  function openSendConfirm() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;
    const items = getSelectedDraftItems();
    if (!items.length) {
      notify(t(ctx, 'send_need_one'));
      return;
    }
    let total = 0;
    for (let i = 0; i < items.length; i++) {
      if (!Number.isInteger(items[i].amount) || items[i].amount < 0 || items[i].amount > MAX_AMOUNT) {
        notify(t(ctx, 'err_BAD_AMOUNT'));
        return;
      }
      total += items[i].amount;
    }
    state.modal = {
      type: 'confirmSend',
      items: items,
      count: items.length,
      total: total
    };
    render();
  }

  async function executeSendBill() {
    const ctx = state.ctx;
    if (!ctx || state.busy || !state.modal || state.modal.type !== 'confirmSend') return;
    const items = state.modal.items;

    state.busy = true;
    render();
    try {
      const res = await ctx.api('/api/club/bills', {
        action: 'send',
        day: ctx.day,
        ses: ctx.ses || '',
        note: state.draftNote || '',
        items: items
      });
      if (res && res.ok && res.j && res.j.ok) {
        const lockedCnt = Array.isArray(res.j.locked) ? res.j.locked.length : 0;
        state.modal = null;
        state.showSendEditor = false;
        await reloadBillsOnly();
        notify(lockedCnt > 0
          ? tf(ctx, 'send_done_locked', { locked: lockedCnt })
          : tf(ctx, 'send_done', { n: items.length }));
      } else {
        notify(formatApiError(ctx, res));
      }
    } catch (e) {
      notify(t(ctx, 'err_NETWORK'));
    } finally {
      state.busy = false;
      render();
    }
  }

  async function executeMark(itemId, status, method, reason) {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;

    if (status === 'due' && !String(reason || '').trim()) {
      notify(t(ctx, 'undo_need_reason'));
      return;
    }

    state.busy = true;
    render();
    try {
      const payload = { action: 'mark', itemId: itemId, status: status };
      if (method) payload.method = method;
      if (reason && String(reason).trim()) payload.reason = String(reason).trim();

      const res = await ctx.api('/api/club/bills', payload);
      if (res && res.ok && res.j && res.j.ok) {
        if (state.modal && state.modal.type === 'undo') state.modal = null;
        await reloadBillsOnly();
        if (status === 'paid' && method === 'bank') notify(t(ctx, 'mark_paid_bank_done'));
        else if (status === 'paid' && method === 'cash') notify(t(ctx, 'mark_paid_cash_done'));
        else if (status === 'waived') notify(t(ctx, 'mark_waived_done'));
        else if (status === 'due') notify(t(ctx, 'undo_done'));
      } else {
        notify(formatApiError(ctx, res));
        if (res && res.status === 409) await reloadBillsOnly();
      }
    } catch (e) {
      notify(t(ctx, 'err_NETWORK'));
    } finally {
      state.busy = false;
      render();
    }
  }

  async function executeEditAmount(itemId, rawAmount, reason) {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;
    const digits = String(rawAmount == null ? '' : rawAmount).replace(/\D/g, '');
    if (!digits) {
      notify(t(ctx, 'err_BAD_AMOUNT'));
      return;
    }
    const amt = parseInt(digits, 10);
    if (!Number.isInteger(amt) || amt < 0 || amt > MAX_AMOUNT) {
      notify(t(ctx, 'err_BAD_AMOUNT'));
      return;
    }

    state.busy = true;
    render();
    try {
      const payload = { action: 'amount', itemId: itemId, amount: amt };
      if (reason && String(reason).trim()) payload.reason = String(reason).trim();
      const res = await ctx.api('/api/club/bills', payload);
      if (res && res.ok && res.j && res.j.ok) {
        state.modal = null;
        await reloadBillsOnly();
        notify(t(ctx, 'edit_amt_saved'));
      } else {
        notify(formatApiError(ctx, res));
        if (res && res.status === 409) await reloadBillsOnly();
      }
    } catch (e) {
      notify(t(ctx, 'err_NETWORK'));
    } finally {
      state.busy = false;
      render();
    }
  }

  function openQrModal(itemId, isGuestMode) {
    const ctx = state.ctx;
    if (!ctx) return;
    if (!state.bank) {
      notify(t(ctx, 'bank_missing_for_qr'));
      return;
    }
    const bill = currentBill();
    if (!bill) return;
    let targetId = itemId;
    if (isGuestMode && !targetId) {
      const firstGuest = bill.items.find(function (x) {
        return x.guest && (x.status === 'due' || x.status === 'reported');
      });
      if (!firstGuest) {
        notify(t(ctx, 'qr_no_unpaid_guest'));
        return;
      }
      targetId = firstGuest.id;
    }
    state.modal = {
      type: isGuestMode ? 'guestQr' : 'qr',
      itemId: targetId
    };
    render();
  }

  function sharePaymentLink(bill, item) {
    const ctx = state.ctx;
    if (!ctx || !item) return;
    const url = PAY_BASE_URL + encodeURIComponent(item.payToken);
    const text = tf(ctx, 'share_msg', {
      club: ctx.clubName || ctx.clubShort || 'BadminPass',
      day: bill.day || ctx.day || '',
      name: item.name,
      amount: formatVnd(item.amount, curLang(ctx))
    });
    if (typeof ctx.share === 'function') {
      ctx.share(text, url);
    } else {
      copyText(ctx, text + ' ' + url, 'share_copied');
    }
  }

  /* ==========================================================================
   * DỰNG GIAO DIỆN (ESCAPE TOÀN BỘ DỮ LIỆU NGƯỜI DÙNG & MÁY CHỦ)
   * ========================================================================== */
  function bankNameOf(bin) {
    const vq = state.ctx && state.ctx.vietqr;
    if (vq && typeof vq.findBank === 'function') {
      const b = vq.findBank(bin);
      if (b) return b.short;
    }
    return bin || '';
  }

  function filterBanks(query) {
    const vq = state.ctx && state.ctx.vietqr;
    const banks = (vq && Array.isArray(vq.BANKS)) ? vq.BANKS : [];
    const q = normalizeSearch(query);
    if (!q) return banks;
    return banks.filter(function (b) {
      return normalizeSearch(b.short).indexOf(q) >= 0 ||
        normalizeSearch(b.name).indexOf(q) >= 0 ||
        normalizeSearch(b.code).indexOf(q) >= 0 ||
        String(b.bin).indexOf(q) >= 0;
    });
  }

  function bankListOptionsHtml(query) {
    const ctx = state.ctx;
    const list = filterBanks(query);
    if (!list.length) {
      return '<div style="padding:10px" class="bpbc-sub">' + esc(t(ctx, 'bank_no_match')) + '</div>';
    }
    return list.map(function (b) {
      const on = state.bankForm.bin === b.bin;
      return '<button type="button" class="bpbc-bank-opt' + (on ? ' on' : '') + '" data-bpbc-bin="' + esc(b.bin) + '">' +
        '<span><b>' + esc(b.short) + '</b> <span style="font-size:12.5px;color:var(--mut,#5d7066)">· ' + esc(b.name) + '</span></span>' +
        '<span style="font-size:12px;opacity:.8;flex-shrink:0">' + esc(b.bin) + '</span>' +
      '</button>';
    }).join('');
  }

  function renderBankSection() {
    const ctx = state.ctx;
    const isOwner = ctx.role === 'owner';

    if (state.bank && !state.showBankForm) {
      return '<div class="bpbc-sec">' +
        '<div class="bpbc-box ok">' +
          '<div class="bpbc-between">' +
            '<div>' +
              '<div style="font-weight:800">' + esc(t(ctx, 'bank_title')) + '</div>' +
              '<div style="font-size:14px;margin-top:2px"><b>' + esc(bankNameOf(state.bank.bin)) + '</b> · ' +
                esc(state.bank.accountNo) + ' · ' + esc(state.bank.accountName) + '</div>' +
            '</div>' +
            (isOwner
              ? '<button type="button" class="bpbc-btn sec" data-bpbc-act="open-bank-form">' + esc(t(ctx, 'bank_edit')) + '</button>'
              : ''
            ) +
          '</div>' +
        '</div>' +
      '</div>';
    }

    if (!isOwner) {
      return '<div class="bpbc-sec">' +
        '<div class="bpbc-box warn">' + esc(t(ctx, 'bank_op_wait')) + '</div>' +
      '</div>';
    }

    const selectedBank = state.bankForm.bin ? bankNameOf(state.bankForm.bin) : '';
    const normPreview = normalizeAccName(ctx, state.bankForm.accountName);

    return '<div class="bpbc-sec">' +
      '<div class="bpbc-between">' +
        '<b>' + esc(t(ctx, 'bank_title')) + '</b>' +
        (state.bank
          ? '<button type="button" class="bpbc-btn neu" data-bpbc-act="close-bank-form">' + esc(t(ctx, 'bank_cancel')) + '</button>'
          : ''
        ) +
      '</div>' +
      '<label class="bpbc-lbl" for="bpbc-bank-q">' + esc(t(ctx, 'bank_choose')) +
        (selectedBank ? ' <span class="bpbc-tag linked">' + esc(t(ctx, 'bank_selected')) + ': ' + esc(selectedBank) + ' (' + esc(state.bankForm.bin) + ')</span>' : '') +
      '</label>' +
      '<input type="text" id="bpbc-bank-q" class="bpbc-inp" placeholder="' + esc(t(ctx, 'bank_search_ph')) + '" value="' + esc(state.bankSearch) + '" autocomplete="off">' +
      '<div class="bpbc-bank-list" id="bpbc-bank-list">' + bankListOptionsHtml(state.bankSearch) + '</div>' +

      '<label class="bpbc-lbl" for="bpbc-acc-no">' + esc(t(ctx, 'bank_acc_no')) + '</label>' +
      '<input type="text" id="bpbc-acc-no" class="bpbc-inp" inputmode="text" maxlength="19" placeholder="' + esc(t(ctx, 'bank_acc_no_ph')) + '" value="' + esc(state.bankForm.accountNo) + '" autocomplete="off">' +

      '<label class="bpbc-lbl" for="bpbc-acc-name">' + esc(t(ctx, 'bank_acc_name')) + '</label>' +
      '<input type="text" id="bpbc-acc-name" class="bpbc-inp" maxlength="60" placeholder="' + esc(t(ctx, 'bank_acc_name_ph')) + '" value="' + esc(state.bankForm.accountName) + '" autocomplete="off">' +
      '<div class="bpbc-sub" id="bpbc-acc-name-pv">' +
        (normPreview ? (esc(t(ctx, 'bank_acc_preview')) + ' <b>' + esc(normPreview) + '</b>') : '') +
      '</div>' +

      '<button type="button" class="bpbc-btn big" data-bpbc-act="save-bank"' + (state.busy ? ' disabled' : '') + '>' +
        esc(state.busy ? t(ctx, 'bank_saving') : t(ctx, 'bank_save')) +
      '</button>' +
    '</div>';
  }

  function calcDraftSummary() {
    let count = 0;
    let total = 0;
    for (let i = 0; i < state.draftOrder.length; i++) {
      const d = state.draftById[state.draftOrder[i]];
      if (d && d.checked) {
        count++;
        total += parseIntMoney(d.amount);
      }
    }
    return { count: count, total: total };
  }

  function renderSendSection(hasSentBill) {
    const ctx = state.ctx;
    const lg = curLang(ctx);

    if (hasSentBill && !state.showSendEditor) {
      return '<div class="bpbc-sec">' +
        '<button type="button" class="bpbc-btn sec" style="width:100%" data-bpbc-act="toggle-send">' +
          esc(t(ctx, 'send_toggle_open')) +
        '</button>' +
      '</div>';
    }

    const sum = calcDraftSummary();
    let rowsHtml = '';
    if (!state.draftOrder.length) {
      rowsHtml = '<p class="bpbc-sub">' + esc(t(ctx, 'send_empty_rows')) + '</p>';
    } else {
      rowsHtml = state.draftOrder.map(function (pid) {
        const d = state.draftById[pid];
        return '<div class="bpbc-draft-row">' +
          '<input type="checkbox" class="bpbc-chk" data-draft-chk="' + esc(pid) + '"' + (d.checked ? ' checked' : '') + ' aria-label="' + esc(t(ctx, 'send_col_send') + ' ' + d.name) + '">' +
          '<div class="bpbc-draft-info">' +
            '<div class="bpbc-draft-name">' + esc(d.name) +
              (d.guest ? '<span class="bpbc-tag guest">' + esc(t(ctx, 'tag_guest')) + '</span>' : '') +
              (d.linked ? '<span class="bpbc-tag linked">' + esc(t(ctx, 'tag_linked')) + '</span>' : '') +
              (d.paidLocal ? '<span class="bpbc-tag linked" data-paid-local="1">' + esc(t(ctx, 'tag_paid_local')) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="bpbc-amt-col">' +
            '<input type="text" class="bpbc-amt-inp" inputmode="numeric" pattern="[0-9]*" data-draft-amt="' + esc(pid) + '" value="' + esc(String(d.amount)) + '" aria-label="' + esc(t(ctx, 'send_col_amount') + ' ' + d.name) + '">' +
            '<div class="bpbc-amt-fmt" data-draft-fmt="' + esc(pid) + '">' + esc(formatVnd(d.amount, lg)) + '</div>' +
          '</div>' +
        '</div>';
      }).join('');
    }

    return '<div class="bpbc-sec">' +
      '<div class="bpbc-between">' +
        '<b>' + esc(t(ctx, 'send_section_title')) + '</b>' +
        (hasSentBill
          ? '<button type="button" class="bpbc-btn neu" data-bpbc-act="toggle-send">' + esc(t(ctx, 'send_toggle_close')) + '</button>'
          : ''
        ) +
      '</div>' +
      '<div style="margin-top:6px">' + rowsHtml + '</div>' +
      '<div class="bpbc-box" style="margin-top:10px">' +
        '<div id="bpbc-draft-total" style="font-weight:800;font-size:15px">' +
          esc(tf(ctx, 'send_total_line', { n: sum.count, total: formatVnd(sum.total, lg) })) +
        '</div>' +
      '</div>' +
      '<input type="text" id="bpbc-draft-note" class="bpbc-inp" maxlength="300" placeholder="' + esc(t(ctx, 'send_note_ph')) + '" value="' + esc(state.draftNote) + '">' +
      '<button type="button" id="bpbc-send-btn" class="bpbc-btn big" data-bpbc-act="confirm-send"' +
        ((state.busy || sum.count === 0) ? ' disabled' : '') + '>' +
        esc(state.busy ? t(ctx, 'sending') : t(ctx, hasSentBill ? 'send_btn_update' : 'send_btn')) +
      '</button>' +
    '</div>';
  }

  function renderSentBillSection(bill) {
    const ctx = state.ctx;
    const lg = curLang(ctx);
    const linkedMap = linkedMapFromCtx();

    const activeItems = bill.items.filter(function (it) { return it.status !== 'cancelled'; });
    const dueCount = activeItems.filter(function (it) { return it.status === 'due'; }).length;
    const repCount = activeItems.filter(function (it) { return it.status === 'reported'; }).length;
    const unpaidGuests = activeItems.filter(function (it) {
      return it.guest && (it.status === 'due' || it.status === 'reported');
    });

    const filtered = activeItems.filter(function (it) {
      if (state.filter === 'due') return it.status === 'due';
      if (state.filter === 'reported') return it.status === 'reported';
      return true;
    });

    // Sắp xếp ưu tiên "Đã báo chuyển" lên đầu, tiếp đến "Chưa nộp", cuối cùng "Đã nhận" / "Miễn"
    const rank = { reported: 0, due: 1, paid: 2, waived: 3 };
    filtered.sort(function (a, b) {
      const ra = rank[a.status] !== undefined ? rank[a.status] : 9;
      const rb = rank[b.status] !== undefined ? rank[b.status] : 9;
      if (ra !== rb) return ra - rb;
      return String(a.name).localeCompare(String(b.name), 'vi');
    });

    const totals = bill.totals || { total: 0, collected: 0, pending: 0, people: 0, paidPeople: 0 };

    let listHtml = '';
    if (!filtered.length) {
      listHtml = '<p class="bpbc-sub">' + esc(t(ctx, 'list_empty')) + '</p>';
    } else {
      listHtml = filtered.map(function (it) {
        const isLinked = Boolean(linkedMap[it.playerId]);
        const canAction = (it.status === 'due' || it.status === 'reported');
        const canUndo = (it.status === 'paid' || it.status === 'waived');

        let statusText = t(ctx, 'st_' + it.status);
        if (it.status === 'paid' && it.method) {
          statusText += ' (' + t(ctx, it.method === 'cash' ? 'method_cash' : 'method_bank') + ')';
        }

        const itemCls = 'bpbc-item' +
          (it.status === 'reported' ? ' is-reported' : '') +
          (it.status === 'paid' ? ' is-paid' : '') +
          (it.status === 'waived' ? ' is-waived' : '');

        let actsHtml = '';
        if (canAction) {
          actsHtml =
            '<button type="button" class="bpbc-btn" data-bpbc-mark="paid-bank" data-id="' + esc(it.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_paid_bank')) + '</button>' +
            '<button type="button" class="bpbc-btn sec" data-bpbc-mark="paid-cash" data-id="' + esc(it.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_paid_cash')) + '</button>' +
            '<button type="button" class="bpbc-btn neu" data-bpbc-mark="waived" data-id="' + esc(it.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_waive')) + '</button>' +
            '<button type="button" class="bpbc-btn neu" data-bpbc-edit="' + esc(it.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_edit_amt')) + '</button>' +
            '<button type="button" class="bpbc-btn ' + (it.guest ? 'warn' : 'neu') + '" data-bpbc-qr="' + esc(it.id) + '" data-guest="' + (it.guest ? '1' : '0') + '">' +
              esc(it.guest ? t(ctx, 'btn_guest_qr') : t(ctx, 'btn_qr')) +
            '</button>' +
            '<button type="button" class="bpbc-btn neu" data-bpbc-share="' + esc(it.id) + '">' + esc(t(ctx, 'btn_share')) + '</button>';
        } else if (canUndo) {
          actsHtml =
            '<button type="button" class="bpbc-btn dg" data-bpbc-undo="' + esc(it.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_undo')) + '</button>';
        }

        return '<div class="' + itemCls + '">' +
          '<div class="bpbc-item-top">' +
            '<div style="min-width:0">' +
              '<div style="font-weight:800;font-size:15.5px;word-break:break-word">' + esc(it.name) +
                (it.guest ? '<span class="bpbc-tag guest">' + esc(t(ctx, 'tag_guest')) + '</span>' : '') +
                (isLinked ? '<span class="bpbc-tag linked">' + esc(t(ctx, 'tag_linked')) + '</span>' : '') +
              '</div>' +
              '<div style="margin-top:4px;display:flex;align-items:center;gap:6px;flex-wrap:wrap">' +
                '<span class="bpbc-tag ' + esc(it.status) + '">' + esc(statusText) + '</span>' +
                '<span class="bpbc-sub" style="margin:0;font-size:12.5px">' + esc(t(ctx, 'code_lbl')) + ' <b>BP' + esc(it.code) + '</b></span>' +
              '</div>' +
            '</div>' +
            '<div class="bpbc-item-amt">' + esc(formatVnd(it.amount, lg)) + '</div>' +
          '</div>' +
          (actsHtml ? '<div class="bpbc-item-acts">' + actsHtml + '</div>' : '') +
        '</div>';
      }).join('');
    }

    return '<div class="bpbc-sec">' +
      '<div class="bpbc-box ok">' +
        '<div style="font-weight:800;font-size:15.5px">' +
          esc(tf(ctx, 'list_summary', {
            paid: totals.paidPeople,
            totalPeople: totals.people,
            collected: formatVnd(totals.collected, lg),
            total: formatVnd(totals.total, lg)
          })) +
        '</div>' +
        (bill.note ? '<div class="bpbc-sub" style="margin:4px 0 0">' + esc(bill.note) + '</div>' : '') +
      '</div>' +
      (unpaidGuests.length
        ? '<button type="button" class="bpbc-btn warn big" style="margin-top:6px" data-bpbc-act="open-guest-qr">' +
            esc(tf(ctx, 'btn_guest_qr_count', { n: unpaidGuests.length })) +
          '</button>'
        : ''
      ) +
      '<div class="bpbc-filters">' +
        '<button type="button" class="bpbc-pill' + (state.filter === 'all' ? ' on' : '') + '" data-bpbc-filter="all">' +
          esc(t(ctx, 'filter_all')) + ' (' + activeItems.length + ')' +
        '</button>' +
        '<button type="button" class="bpbc-pill' + (state.filter === 'due' ? ' on' : '') + '" data-bpbc-filter="due">' +
          esc(t(ctx, 'filter_due')) + ' (' + dueCount + ')' +
        '</button>' +
        '<button type="button" class="bpbc-pill' + (state.filter === 'reported' ? ' on' : '') + '" data-bpbc-filter="reported">' +
          esc(t(ctx, 'filter_reported')) + ' (' + repCount + ')' +
        '</button>' +
      '</div>' +
      listHtml +
    '</div>';
  }

  function renderQrSvgSafe(payload, size) {
    const ctx = state.ctx;
    if (!ctx || !ctx.qr || typeof ctx.qr.svg !== 'function') return '';
    try {
      const svg = ctx.qr.svg(payload, { size: size });
      if (typeof svg === 'string' && /^<svg[\s>]/i.test(svg.trim())) {
        return svg;
      }
    } catch (e) {}
    return '';
  }

  function renderModal() {
    const m = state.modal;
    const ctx = state.ctx;
    if (!m || !ctx) return '';
    const lg = curLang(ctx);
    let inner = '';

    if (m.type === 'confirmSend') {
      inner =
        '<div style="font-size:17px;font-weight:800;margin-bottom:8px">' + esc(t(ctx, 'send_confirm_title')) + '</div>' +
        '<div class="bpbc-box ok" style="font-size:16px;font-weight:800">' +
          esc(tf(ctx, 'send_confirm_body', { n: m.count, total: formatVnd(m.total, lg) })) +
        '</div>' +
        (currentBill() ? '<p class="bpbc-sub">' + esc(t(ctx, 'send_confirm_locked_note')) + '</p>' : '') +
        '<div class="bpbc-row" style="justify-content:flex-end;margin-top:14px">' +
          '<button type="button" class="bpbc-btn neu" data-bpbc-modal="close"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'modal_cancel')) + '</button>' +
          '<button type="button" class="bpbc-btn" data-bpbc-modal="do-send"' + (state.busy ? ' disabled' : '') + '>' +
            esc(state.busy ? t(ctx, 'sending') : t(ctx, 'send_confirm_ok')) +
          '</button>' +
        '</div>';
    } else if (m.type === 'editAmount') {
      inner =
        '<div style="font-size:17px;font-weight:800;margin-bottom:8px">' + esc(tf(ctx, 'edit_amt_title', { name: m.name })) + '</div>' +
        (m.status === 'reported'
          ? '<div class="bpbc-box warn">' + esc(t(ctx, 'edit_amt_reported_note')) + '</div>'
          : ''
        ) +
        '<label class="bpbc-lbl" for="bpbc-m-amt">' + esc(t(ctx, 'edit_amt_lbl')) + '</label>' +
        '<input type="text" id="bpbc-m-amt" class="bpbc-inp" inputmode="numeric" pattern="[0-9]*" value="' + esc(String(m.amount)) + '">' +
        '<div class="bpbc-sub" id="bpbc-m-amt-fmt">' + esc(formatVnd(m.amount, lg)) + '</div>' +
        '<label class="bpbc-lbl" for="bpbc-m-reason">' + esc(t(ctx, 'edit_amt_reason_lbl')) + '</label>' +
        '<input type="text" id="bpbc-m-reason" class="bpbc-inp" maxlength="200" placeholder="' + esc(t(ctx, 'edit_amt_reason_ph')) + '" value="' + esc(m.reason || '') + '">' +
        '<div class="bpbc-row" style="justify-content:flex-end;margin-top:14px">' +
          '<button type="button" class="bpbc-btn neu" data-bpbc-modal="close"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'modal_cancel')) + '</button>' +
          '<button type="button" class="bpbc-btn" data-bpbc-modal="do-edit-amt"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'modal_confirm')) + '</button>' +
        '</div>';
    } else if (m.type === 'undo') {
      inner =
        '<div style="font-size:17px;font-weight:800;margin-bottom:6px">' + esc(tf(ctx, 'undo_title', { name: m.name })) + '</div>' +
        '<p class="bpbc-sub">' + esc(t(ctx, 'undo_desc')) + '</p>' +
        '<label class="bpbc-lbl" for="bpbc-u-reason">' + esc(t(ctx, 'undo_reason_lbl')) + '</label>' +
        '<input type="text" id="bpbc-u-reason" class="bpbc-inp" maxlength="200" placeholder="' + esc(t(ctx, 'undo_reason_ph')) + '" value="' + esc(m.reason || '') + '">' +
        '<div class="bpbc-row" style="justify-content:flex-end;margin-top:14px">' +
          '<button type="button" class="bpbc-btn neu" data-bpbc-modal="close"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'modal_cancel')) + '</button>' +
          '<button type="button" class="bpbc-btn dg" data-bpbc-modal="do-undo"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_undo')) + '</button>' +
        '</div>';
    } else if (m.type === 'qr' || m.type === 'guestQr') {
      const bill = currentBill();
      const item = bill ? bill.items.find(function (x) { return x.id === m.itemId; }) : null;
      const isGuestModal = m.type === 'guestQr';
      if (!bill || !item || !state.bank) {
        return '';
      }

      const unpaidGuests = isGuestModal
        ? bill.items.filter(function (x) { return x.guest && (x.status === 'due' || x.status === 'reported'); })
        : [];

      let memo = '';
      let payload = '';
      let qrErr = '';
      try {
        const vq = ctx.vietqr;
        if (!vq || typeof vq.buildPayload !== 'function' || typeof vq.memoFor !== 'function') {
          qrErr = t(ctx, 'qr_no_lib');
        } else {
          memo = vq.memoFor({
            code: item.code,
            clubShort: ctx.clubShort || ctx.clubName || '',
            day: bill.day || ctx.day || ''
          });
          payload = vq.buildPayload({
            bin: state.bank.bin,
            accountNo: state.bank.accountNo,
            amount: item.amount,
            memo: memo
          });
        }
      } catch (e) {
        qrErr = (e && e.code && T.vi['err_' + e.code]) ? t(ctx, 'err_' + e.code) : t(ctx, 'qr_no_lib');
      }

      const qrSize = isGuestModal ? 280 : 230;
      const svgHtml = (!qrErr && payload) ? renderQrSvgSafe(payload, qrSize) : '';

      const guestChipsHtml = (isGuestModal && unpaidGuests.length > 1)
        ? '<div class="bpbc-filters" style="margin-top:6px">' + unpaidGuests.map(function (g) {
            return '<button type="button" class="bpbc-pill' + (g.id === item.id ? ' on' : '') + '" data-bpbc-guest-pick="' + esc(g.id) + '">' +
              esc(g.name) + ' · ' + esc(formatVnd(g.amount, lg)) +
            '</button>';
          }).join('') + '</div>'
        : '';

      inner =
        '<div class="bpbc-between">' +
          '<b style="font-size:17px">' + esc(t(ctx, isGuestModal ? 'qr_guest_title' : 'qr_title')) + '</b>' +
          '<button type="button" class="bpbc-btn neu" data-bpbc-modal="close">' + esc(t(ctx, 'modal_close')) + '</button>' +
        '</div>' +
        guestChipsHtml +
        '<div style="text-align:center;margin-top:8px">' +
          '<div style="font-size:18px;font-weight:800">' + esc(item.name) +
            (item.guest ? '<span class="bpbc-tag guest">' + esc(t(ctx, 'tag_guest')) + '</span>' : '') +
          '</div>' +
          '<div class="bpbc-guest-amt">' + esc(formatVnd(item.amount, lg)) + '</div>' +
        '</div>' +
        (svgHtml
          ? '<div class="bpbc-qr-wrap">' + svgHtml + '</div>'
          : '<div class="bpbc-box err">' + esc(qrErr || t(ctx, 'qr_no_lib')) + '</div>'
        ) +
        '<div class="bpbc-box">' +
          '<div class="bpbc-kv"><span>' + esc(t(ctx, 'qr_bank')) + '</span><b>' + esc(bankNameOf(state.bank.bin)) + '</b></div>' +
          '<div class="bpbc-kv"><span>' + esc(t(ctx, 'qr_acc_no')) + '</span><b>' + esc(state.bank.accountNo) + '</b></div>' +
          '<div class="bpbc-kv"><span>' + esc(t(ctx, 'qr_acc_name')) + '</span><b>' + esc(state.bank.accountName) + '</b></div>' +
          '<div class="bpbc-kv"><span>' + esc(t(ctx, 'qr_memo')) + '</span><b>' + esc(memo || ('BP' + item.code)) + '</b></div>' +
        '</div>' +
        '<div class="bpbc-row" style="margin-top:10px">' +
          '<button type="button" class="bpbc-btn neu" style="flex:1" data-bpbc-copy="' + esc(state.bank.accountNo) + '">' + esc(t(ctx, 'qr_copy_acc')) + '</button>' +
          '<button type="button" class="bpbc-btn neu" style="flex:1" data-bpbc-copy="' + esc(memo || ('BP' + item.code)) + '">' + esc(t(ctx, 'qr_copy_memo')) + '</button>' +
        '</div>' +
        '<div class="bpbc-row" style="margin-top:8px">' +
          '<button type="button" class="bpbc-btn" style="flex:1" data-bpbc-mark="paid-bank" data-id="' + esc(item.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_paid_bank')) + '</button>' +
          '<button type="button" class="bpbc-btn sec" style="flex:1" data-bpbc-mark="paid-cash" data-id="' + esc(item.id) + '"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_paid_cash')) + '</button>' +
        '</div>';
    }

    return '<div class="bpbc-modal-bg" data-bpbc-backdrop="1">' +
      '<div class="bpbc-modal" role="dialog" aria-modal="true">' + inner + '</div>' +
    '</div>';
  }

  function render() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    ensureStyles();

    // Chưa đăng nhập tài khoản CLB -> chỉ hiện hướng dẫn đăng nhập
    if (ctx.role !== 'owner' && ctx.role !== 'operator') {
      el.innerHTML =
        '<div class="bpbc-card">' +
          '<div class="bpbc-title">' + esc(t(ctx, 'need_login_title')) + '</div>' +
          '<p class="bpbc-sub" style="margin-top:6px">' + esc(t(ctx, 'need_login_desc')) + '</p>' +
        '</div>';
      return;
    }

    const bill = currentBill();
    const headerHtml =
      '<div class="bpbc-head">' +
        '<h3 class="bpbc-title">' + esc(t(ctx, 'title')) + '</h3>' +
        '<button type="button" class="bpbc-btn neu" data-bpbc-act="refresh"' + (state.loading ? ' disabled' : '') + '>' +
          esc(state.loading ? t(ctx, 'loading') : t(ctx, 'refresh')) +
        '</button>' +
      '</div>';

    let bodyHtml = '';
    if (state.loading && !state.bankLoaded && !state.billsLoaded) {
      bodyHtml = '<p class="bpbc-sub">' + esc(t(ctx, 'loading')) + '</p>';
    } else {
      if (state.loadError) {
        bodyHtml += '<div class="bpbc-box err">' +
          '<div class="bpbc-between"><span>' + esc(state.loadError) + '</span>' +
          '<button type="button" class="bpbc-btn neu" data-bpbc-act="refresh">' + esc(t(ctx, 'retry')) + '</button></div>' +
        '</div>';
      }
      bodyHtml += renderBankSection();
      if (bill) {
        bodyHtml += renderSentBillSection(bill);
      }
      bodyHtml += renderSendSection(Boolean(bill));
    }

    el.innerHTML = '<div class="bpbc-card">' + headerHtml + bodyHtml + '</div>' + renderModal();
    bindEvents();
  }

  /* ==========================================================================
   * GẮN SỰ KIỆN TRONG PHẠM VI PHẦN TỬ el
   * ========================================================================== */
  function updateDraftSummaryDom() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;
    const sum = calcDraftSummary();
    const totalEl = el.querySelector('#bpbc-draft-total');
    if (totalEl) {
      totalEl.textContent = tf(ctx, 'send_total_line', {
        n: sum.count,
        total: formatVnd(sum.total, curLang(ctx))
      });
    }
    const sendBtn = el.querySelector('#bpbc-send-btn');
    if (sendBtn) {
      sendBtn.disabled = state.busy || sum.count === 0;
    }
  }

  function bindBankOptionClicks() {
    const el = state.el;
    if (!el) return;
    const opts = el.querySelectorAll('[data-bpbc-bin]');
    for (let i = 0; i < opts.length; i++) {
      opts[i].addEventListener('click', function () {
        state.bankForm.bin = this.getAttribute('data-bpbc-bin') || '';
        render();
      });
    }
  }

  function bindEvents() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    // Phím Esc đóng modal
    if (!state.escBound && typeof document !== 'undefined') {
      state.escBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev && ev.key === 'Escape' && state.modal && !state.busy) {
          state.modal = null;
          render();
        }
      });
    }

    // Các nút hành động chính
    const actBtns = el.querySelectorAll('[data-bpbc-act]');
    for (let i = 0; i < actBtns.length; i++) {
      actBtns[i].addEventListener('click', function () {
        const act = this.getAttribute('data-bpbc-act');
        if (act === 'refresh') {
          loadAll(true);
        } else if (act === 'open-bank-form') {
          state.bankForm = state.bank
            ? { bin: state.bank.bin, accountNo: state.bank.accountNo, accountName: state.bank.accountName }
            : { bin: '', accountNo: '', accountName: '' };
          state.bankSearch = '';
          state.showBankForm = true;
          render();
        } else if (act === 'close-bank-form') {
          state.showBankForm = false;
          render();
        } else if (act === 'save-bank') {
          saveBank();
        } else if (act === 'toggle-send') {
          state.showSendEditor = !state.showSendEditor;
          render();
        } else if (act === 'confirm-send') {
          openSendConfirm();
        } else if (act === 'open-guest-qr') {
          openQrModal(null, true);
        }
      });
    }

    // Ô tìm ngân hàng (lọc tại chỗ, không làm mất con trỏ bàn phím)
    const bankQ = el.querySelector('#bpbc-bank-q');
    if (bankQ) {
      bankQ.addEventListener('input', function () {
        state.bankSearch = this.value;
        const listEl = el.querySelector('#bpbc-bank-list');
        if (listEl) {
          listEl.innerHTML = bankListOptionsHtml(state.bankSearch);
          bindBankOptionClicks();
        }
      });
    }
    bindBankOptionClicks();

    // Ô số tài khoản (chỉ giữ [0-9A-Z])
    const accNoInp = el.querySelector('#bpbc-acc-no');
    if (accNoInp) {
      accNoInp.addEventListener('input', function () {
        const clean = normalizeAccNo(this.value);
        if (this.value !== clean) this.value = clean;
        state.bankForm.accountNo = clean;
      });
    }

    // Ô tên chủ tài khoản (hiển thị bản chuẩn hoá trực tiếp, chuẩn hoá ngay khi rời ô)
    const accNameInp = el.querySelector('#bpbc-acc-name');
    if (accNameInp) {
      accNameInp.addEventListener('input', function () {
        state.bankForm.accountName = this.value;
        const pv = el.querySelector('#bpbc-acc-name-pv');
        if (pv) {
          const norm = normalizeAccName(ctx, this.value);
          pv.innerHTML = norm ? (esc(t(ctx, 'bank_acc_preview')) + ' <b>' + esc(norm) + '</b>') : '';
        }
      });
      accNameInp.addEventListener('blur', function () {
        const norm = normalizeAccName(ctx, this.value);
        this.value = norm;
        state.bankForm.accountName = norm;
      });
    }

    // Bảng nháp gửi tiền: ô tích chọn và ô số tiền (chỉ nhận chữ số, cập nhật tổng tại chỗ)
    const draftChks = el.querySelectorAll('[data-draft-chk]');
    for (let i = 0; i < draftChks.length; i++) {
      draftChks[i].addEventListener('change', function () {
        const pid = this.getAttribute('data-draft-chk');
        const d = state.draftById[pid];
        if (!d) return;
        d.checked = Boolean(this.checked);
        d.editedCheck = true;
        updateDraftSummaryDom();
      });
    }

    const draftAmts = el.querySelectorAll('[data-draft-amt]');
    for (let i = 0; i < draftAmts.length; i++) {
      draftAmts[i].addEventListener('input', function () {
        const pid = this.getAttribute('data-draft-amt');
        const d = state.draftById[pid];
        if (!d) return;
        const cleanDigits = this.value.replace(/\D/g, '');
        const amt = cleanDigits ? Math.min(MAX_AMOUNT, parseInt(cleanDigits, 10)) : 0;
        const displayDigits = cleanDigits ? String(amt) : '';
        if (this.value !== displayDigits) this.value = displayDigits;
        d.amount = amt;
        d.edited = true;
        const fmtEl = el.querySelector('[data-draft-fmt="' + pid.replace(/"/g, '\\"') + '"]');
        if (fmtEl) fmtEl.textContent = formatVnd(amt, curLang(ctx));
        updateDraftSummaryDom();
      });
      draftAmts[i].addEventListener('blur', function () {
        const pid = this.getAttribute('data-draft-amt');
        const d = state.draftById[pid];
        if (!d) return;
        this.value = String(d.amount);
      });
    }

    const draftNoteInp = el.querySelector('#bpbc-draft-note');
    if (draftNoteInp) {
      draftNoteInp.addEventListener('input', function () {
        state.draftNote = this.value;
      });
    }

    // Bộ lọc danh sách đã gửi
    const filterBtns = el.querySelectorAll('[data-bpbc-filter]');
    for (let i = 0; i < filterBtns.length; i++) {
      filterBtns[i].addEventListener('click', function () {
        state.filter = this.getAttribute('data-bpbc-filter') || 'all';
        render();
      });
    }

    // Nút đánh dấu trạng thái (Đã nhận CK / Tiền mặt / Miễn)
    const markBtns = el.querySelectorAll('[data-bpbc-mark]');
    for (let i = 0; i < markBtns.length; i++) {
      markBtns[i].addEventListener('click', function () {
        const kind = this.getAttribute('data-bpbc-mark');
        const id = this.getAttribute('data-id');
        if (kind === 'paid-bank') executeMark(id, 'paid', 'bank', null);
        else if (kind === 'paid-cash') executeMark(id, 'paid', 'cash', null);
        else if (kind === 'waived') executeMark(id, 'waived', null, null);
      });
    }

    // Nút Sửa tiền
    const editBtns = el.querySelectorAll('[data-bpbc-edit]');
    for (let i = 0; i < editBtns.length; i++) {
      editBtns[i].addEventListener('click', function () {
        const id = this.getAttribute('data-bpbc-edit');
        const bill = currentBill();
        const item = bill ? bill.items.find(function (x) { return x.id === id; }) : null;
        if (!item) return;
        state.modal = {
          type: 'editAmount',
          itemId: item.id,
          name: item.name,
          status: item.status,
          amount: item.amount,
          reason: ''
        };
        render();
      });
    }

    // Nút Hoàn tác (bắt buộc nhập lý do)
    const undoBtns = el.querySelectorAll('[data-bpbc-undo]');
    for (let i = 0; i < undoBtns.length; i++) {
      undoBtns[i].addEventListener('click', function () {
        const id = this.getAttribute('data-bpbc-undo');
        const bill = currentBill();
        const item = bill ? bill.items.find(function (x) { return x.id === id; }) : null;
        if (!item) return;
        state.modal = {
          type: 'undo',
          itemId: item.id,
          name: item.name,
          reason: ''
        };
        render();
      });
    }

    // Nút mở QR cho từng khoản
    const qrBtns = el.querySelectorAll('[data-bpbc-qr]');
    for (let i = 0; i < qrBtns.length; i++) {
      qrBtns[i].addEventListener('click', function () {
        const id = this.getAttribute('data-bpbc-qr');
        const isG = this.getAttribute('data-guest') === '1';
        openQrModal(id, isG);
      });
    }

    // Nút gửi link pay.html#payToken
    const shareBtns = el.querySelectorAll('[data-bpbc-share]');
    for (let i = 0; i < shareBtns.length; i++) {
      shareBtns[i].addEventListener('click', function () {
        const id = this.getAttribute('data-bpbc-share');
        const bill = currentBill();
        const item = bill ? bill.items.find(function (x) { return x.id === id; }) : null;
        if (bill && item) sharePaymentLink(bill, item);
      });
    }

    // Sự kiện trong Modal
    const backdrop = el.querySelector('[data-bpbc-backdrop]');
    if (backdrop) {
      backdrop.addEventListener('click', function (ev) {
        if (ev.target === backdrop && !state.busy) {
          state.modal = null;
          render();
        }
      });
    }

    const modalBtns = el.querySelectorAll('[data-bpbc-modal]');
    for (let i = 0; i < modalBtns.length; i++) {
      modalBtns[i].addEventListener('click', function () {
        const cmd = this.getAttribute('data-bpbc-modal');
        if (cmd === 'close' && !state.busy) {
          state.modal = null;
          render();
        } else if (cmd === 'do-send') {
          executeSendBill();
        } else if (cmd === 'do-edit-amt' && state.modal) {
          const aInp = el.querySelector('#bpbc-m-amt');
          const rInp = el.querySelector('#bpbc-m-reason');
          executeEditAmount(state.modal.itemId, aInp ? aInp.value : '', rInp ? rInp.value : '');
        } else if (cmd === 'do-undo' && state.modal) {
          const uInp = el.querySelector('#bpbc-u-reason');
          executeMark(state.modal.itemId, 'due', null, uInp ? uInp.value : '');
        }
      });
    }

    // Ô nhập số tiền trong modal Sửa tiền (chỉ nhận chữ số)
    const mAmtInp = el.querySelector('#bpbc-m-amt');
    if (mAmtInp) {
      mAmtInp.addEventListener('input', function () {
        const cleanDigits = this.value.replace(/\D/g, '');
        const amt = cleanDigits ? Math.min(MAX_AMOUNT, parseInt(cleanDigits, 10)) : 0;
        const disp = cleanDigits ? String(amt) : '';
        if (this.value !== disp) this.value = disp;
        if (state.modal) state.modal.amount = amt;
        const fmt = el.querySelector('#bpbc-m-amt-fmt');
        if (fmt) fmt.textContent = formatVnd(amt, curLang(ctx));
      });
    }

    // Nút chuyển nhanh giữa các khách chưa nộp trong modal QR khách
    const guestPicks = el.querySelectorAll('[data-bpbc-guest-pick]');
    for (let i = 0; i < guestPicks.length; i++) {
      guestPicks[i].addEventListener('click', function () {
        if (state.modal) {
          state.modal.itemId = this.getAttribute('data-bpbc-guest-pick');
          render();
        }
      });
    }

    // Nút sao chép trong modal QR
    const copyBtns = el.querySelectorAll('[data-bpbc-copy]');
    for (let i = 0; i < copyBtns.length; i++) {
      copyBtns[i].addEventListener('click', function () {
        const val = this.getAttribute('data-bpbc-copy') || '';
        copyText(ctx, val, 'qr_copied');
      });
    }
  }

  /* ==========================================================================
   * HÀM XUẤT RA: mount(el, ctx), refresh(), reset(), formatVnd(), T
   * ========================================================================== */
  function mount(el, ctx) {
    if (!el || !ctx) return;
    bindVisibilityRefresh();
    const nextScope = scopeKeyOf(ctx);
    const scopeChanged = (nextScope !== state.scopeKey);

    state.el = el;
    state.ctx = ctx;

    if (scopeChanged) {
      state.scopeKey = nextScope;
      state.reqSeq++;
      state.loading = false;
      state.busy = false;
      state.loadError = '';
      state.bankLoaded = false;
      state.bank = null;
      state.showBankForm = false;
      state.bankSearch = '';
      state.bankForm = { bin: '', accountNo: '', accountName: '' };
      state.billsLoaded = false;
      state.bills = [];
      state.filter = 'all';
      state.showSendEditor = true;
      state.draftNote = '';
      state.modal = null;
      syncDraftFromRows(ctx.rows, true);
      render();
      if (ctx.role === 'owner' || ctx.role === 'operator') {
        loadAll(true);
      }
    } else {
      syncDraftFromRows(ctx.rows, false);
      render();
    }
  }

  function refresh() {
    return loadAll(true);
  }

  function reset() {
    state.scopeKey = '';
    state.modal = null;
    state.bills = [];
    state.bank = null;
  }

  return Object.freeze({
    T: T,
    formatVnd: formatVnd,
    mount: mount,
    refresh: refresh,
    reset: reset
  });
}));