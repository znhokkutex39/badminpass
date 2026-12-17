/**
 * BadminPass — Module sao lưu & link dữ liệu trực tiếp cho CLB (window.BPBackup)
 * - UMD thuần ES2018 (window.BPBackup trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - Thay mục "Xuất CSV" trong tab Tổng kết của app chủ CLB.
 * - Gọi BPBackup.card(el, ctx) mỗi khi app vẽ lại trang; module tự giữ trạng thái và chỉ tải token khi đổi ngữ cảnh.
 * - Dùng biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win / --ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPBackup = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-backup-css';
  const MAX_NOTE_CHARS = 60000;
  const MAX_RECENT_MATCHES = 30;
  const EXPORT_PATH = '/api/club/export';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      card_title: '💾 Sao lưu & Dữ liệu CLB',

      // Phần 1: Lưu bản sao vào Ghi chú
      note_title: '📝 Lưu bản sao vào Ghi chú',
      note_desc: 'Tạo bản tóm tắt dễ đọc (bảng xếp hạng, 30 trận gần nhất, tiền buổi) để lưu vào Ghi chú, Google Keep hoặc Zalo "Cloud của tôi".',
      note_btn_share: '📝 Lưu bản sao vào Ghi chú',
      note_btn_preview: '👁️ Xem trước',
      note_btn_hide_preview: '🙈 Ẩn xem trước',
      note_btn_copy: '📋 Sao chép văn bản',
      note_copied: 'Đã sao chép, dán vào Ghi chú',
      note_shared: 'Đã mở bảng chia sẻ.',
      note_char_count: '{n} ký tự',
      note_doc_title: 'Bản sao CLB {club}',
      note_hdr_club: '🏸 {club}',
      note_hdr_time: 'Thời gian lưu: {time}',
      note_sec_rank: '📊 BẢNG XẾP HẠNG ({n} VĐV)',
      note_rank_empty: '(Chưa có dữ liệu xếp hạng)',
      note_rank_line: '{rank}. {name} — Elo {elo} — {matches} trận / {wins} thắng',
      note_sec_recent: '⚔️ {n} TRẬN GẦN NHẤT',
      note_recent_empty: '(Chưa có trận nào)',
      note_recent_more: '… (đã ẩn {n} trận cũ hơn để gọn bản ghi)',
      note_sec_money: '💰 TIỀN BUỔI GẦN NHẤT ({day})',
      note_money_line: 'Đã thu: {collected} | Chưa thu: {pending}',
      note_win_mark: ' (Thắng)',
      note_g_m: 'Nam',
      note_g_f: 'Nữ',

      // Phần 2: Tải file sao lưu JSON
      json_title: '⬇️ Tải file sao lưu (.json)',
      json_desc: 'Tải toàn bộ dữ liệu trên máy thành tệp .json để lưu dự phòng dài hạn.',
      json_btn: '⬇️ Tải file sao lưu (.json)',
      json_missing: 'Tính năng tải file .json chưa được kết nối.',

      // Phần 3: Link dữ liệu Google Sheets / Excel
      link_title: '🔗 Link dữ liệu cho Google Sheets / Excel',
      link_owner_only: 'Chỉ chủ CLB bật được.',
      link_need_login: 'Đăng nhập tài khoản chủ CLB để bật link dữ liệu cho Google Sheets / Excel.',
      link_loading: 'Đang kiểm tra trạng thái link dữ liệu…',
      link_retry: 'Thử lại',
      link_off_desc: 'Bật để lấy 4 đường link CSV tự cập nhật, dán trực tiếp vào Google Sheets hoặc Excel.',
      link_btn_enable: '🔗 Bật link dữ liệu',
      link_enabling: 'Đang tạo link…',
      link_enabled_toast: 'Đã bật link dữ liệu CSV.',
      link_warning: '⚠️ Ai có link đều xem được dữ liệu này. Đừng đăng công khai.',

      kind_players: 'Danh sách VĐV',
      kind_matches: 'Trận 90 ngày',
      kind_elo: 'Elo 90 ngày',
      kind_bills: 'Tiền sân',

      btn_copy_link: 'Sao chép link',
      btn_copy_formula: 'Sao chép công thức',
      toast_link_copied: 'Đã sao chép link.',
      toast_formula_copied: 'Đã sao chép công thức =IMPORTDATA(...).',

      guide_toggle: '📖 Hướng dẫn dán vào Google Sheets & Excel',
      guide_sheets_title: 'Cách 1: Google Sheets (tự cập nhật)',
      guide_sheets_steps: 'Mở bảng tính Google Sheets → chọn ô A1 → bấm "Sao chép công thức" ở trên rồi dán vào ô A1. Google Sheets tự cập nhật dữ liệu khoảng 1 giờ/lần.',
      guide_excel_title: 'Cách 2: Microsoft Excel',
      guide_excel_steps: 'Mở Excel → thẻ Dữ liệu (Data) → Từ web (From Web) → dán link vừa sao chép → bấm Tải (Load). Khi cần số liệu mới, bấm Làm mới (Refresh).',

      btn_rotate: '🔄 Đổi link',
      btn_disable: 'Tắt link',
      working: 'Đang xử lý…',

      confirm_rotate_title: 'Đổi sang link dữ liệu mới?',
      confirm_rotate_body: 'Link cũ sẽ hết hiệu lực ngay lập tức. Các bảng Google Sheets hoặc Excel đang dùng link cũ sẽ cần dán lại link mới.',
      confirm_rotate_ok: 'Đổi link ngay',
      toast_rotated: 'Đã đổi link mới. Link cũ đã hết hiệu lực.',

      confirm_disable_title: 'Tắt link dữ liệu?',
      confirm_disable_body: 'Mọi link dữ liệu đang dùng trên Google Sheets và Excel sẽ ngừng hoạt động ngay lập tức.',
      confirm_disable_ok: 'Tắt link',
      toast_disabled: 'Đã tắt link dữ liệu.',

      btn_cancel: 'Huỷ',
      err_NOT_OWNER: 'Chỉ chủ CLB mới được thực hiện thao tác này.',
      err_NETWORK: 'Không kết nối được máy chủ. Vui lòng thử lại.',
      err_GENERIC: 'Có lỗi xảy ra ({code}). Vui lòng thử lại.'
    },
    en: {
      card_title: '💾 Backup & Club Data',

      note_title: '📝 Save backup to Notes',
      note_desc: 'Create a readable summary (standings, last 30 matches, latest session fees) to save in Notes, Google Keep, or chat.',
      note_btn_share: '📝 Save backup to Notes',
      note_btn_preview: '👁️ Preview',
      note_btn_hide_preview: '🙈 Hide preview',
      note_btn_copy: '📋 Copy text',
      note_copied: 'Copied, paste it into Notes',
      note_shared: 'Opened share sheet.',
      note_char_count: '{n} chars',
      note_doc_title: '{club} Backup',
      note_hdr_club: '🏸 {club}',
      note_hdr_time: 'Saved at: {time}',
      note_sec_rank: '📊 STANDINGS ({n} players)',
      note_rank_empty: '(No standings data yet)',
      note_rank_line: '{rank}. {name} — Elo {elo} — {matches} matches / {wins} wins',
      note_sec_recent: '⚔️ LAST {n} MATCHES',
      note_recent_empty: '(No matches yet)',
      note_recent_more: '… ({n} older matches omitted to keep note compact)',
      note_sec_money: '💰 LATEST SESSION FEES ({day})',
      note_money_line: 'Collected: {collected} | Pending: {pending}',
      note_win_mark: ' (Won)',
      note_g_m: 'M',
      note_g_f: 'F',

      json_title: '⬇️ Download backup file (.json)',
      json_desc: 'Download all local club data as a .json file for long-term backup.',
      json_btn: '⬇️ Download backup file (.json)',
      json_missing: 'JSON backup download is not connected.',

      link_title: '🔗 Live Data Links for Google Sheets / Excel',
      link_owner_only: 'Only the club owner can enable this.',
      link_need_login: 'Sign in as the club owner to enable live data links for Google Sheets / Excel.',
      link_loading: 'Checking data link status…',
      link_retry: 'Retry',
      link_off_desc: 'Enable to get 4 auto-updating CSV links you can paste directly into Google Sheets or Excel.',
      link_btn_enable: '🔗 Enable data links',
      link_enabling: 'Enabling…',
      link_enabled_toast: 'CSV data links enabled.',
      link_warning: '⚠️ Anyone with this link can view this data. Do not post it publicly.',

      kind_players: 'Player list',
      kind_matches: 'Matches (90d)',
      kind_elo: 'Elo (90d)',
      kind_bills: 'Court fees',

      btn_copy_link: 'Copy link',
      btn_copy_formula: 'Copy formula',
      toast_link_copied: 'Link copied.',
      toast_formula_copied: 'Copied =IMPORTDATA(...) formula.',

      guide_toggle: '📖 How to use in Google Sheets & Excel',
      guide_sheets_title: 'Option 1: Google Sheets (auto-updates)',
      guide_sheets_steps: 'Open Google Sheets → select cell A1 → tap "Copy formula" above and paste into A1. Google Sheets refreshes roughly once per hour.',
      guide_excel_title: 'Option 2: Microsoft Excel',
      guide_excel_steps: 'Open Excel → Data → From Web → paste the copied link → Load. Click Refresh whenever you want updated numbers.',

      btn_rotate: '🔄 Rotate link',
      btn_disable: 'Disable link',
      working: 'Working…',

      confirm_rotate_title: 'Generate a new data link?',
      confirm_rotate_body: 'The old link will stop working immediately. Any Google Sheets or Excel workbook using the old link will need the new one.',
      confirm_rotate_ok: 'Rotate now',
      toast_rotated: 'Link rotated. The old link is no longer valid.',

      confirm_disable_title: 'Disable data links?',
      confirm_disable_body: 'All live links used in Google Sheets and Excel will stop working immediately.',
      confirm_disable_ok: 'Disable link',
      toast_disabled: 'Data links disabled.',

      btn_cancel: 'Cancel',
      err_NOT_OWNER: 'Only the club owner can perform this action.',
      err_NETWORK: 'Could not reach the server. Please try again.',
      err_GENERIC: 'Something went wrong ({code}). Please try again.'
    },
    ja: {
      card_title: '💾 バックアップ・データ連携',

      note_title: '📝 メモにバックアップを保存',
      note_desc: '順位表・直近30試合・直近の参加費を読みやすいテキストにまとめ、メモアプリやGoogle Keep、LINE等に保存できます。',
      note_btn_share: '📝 メモにバックアップを保存',
      note_btn_preview: '👁️ プレビュー',
      note_btn_hide_preview: '🙈 プレビューを閉じる',
      note_btn_copy: '📋 テキストをコピー',
      note_copied: 'コピーしました。メモに貼り付けてください',
      note_shared: '共有メニューを開きました。',
      note_char_count: '{n}文字',
      note_doc_title: '{club} バックアップ',
      note_hdr_club: '🏸 {club}',
      note_hdr_time: '保存日時: {time}',
      note_sec_rank: '📊 順位表（{n}名）',
      note_rank_empty: '（順位データはまだありません）',
      note_rank_line: '{rank}. {name} — Elo {elo} — {matches}試合 / {wins}勝',
      note_sec_recent: '⚔️ 直近{n}試合',
      note_recent_empty: '（試合履歴はまだありません）',
      note_recent_more: '…（文字数制限のため古い{n}試合を省略しました）',
      note_sec_money: '💰 直近の参加費（{day}）',
      note_money_line: '回収済み: {collected} | 未回収: {pending}',
      note_win_mark: '（勝）',
      note_g_m: '男',
      note_g_f: '女',

      json_title: '⬇️ バックアップファイルを保存 (.json)',
      json_desc: '端末内のクラブデータをすべて .json ファイルとして保存します。',
      json_btn: '⬇️ バックアップファイルを保存 (.json)',
      json_missing: '.json ダウンロード機能が接続されていません。',

      link_title: '🔗 Googleスプレッドシート / Excel用データリンク',
      link_owner_only: 'クラブ管理者のみ有効化できます。',
      link_need_login: 'データリンクを有効にするには、クラブ管理者アカウントでログインしてください。',
      link_loading: 'データリンクの状態を確認中…',
      link_retry: '再試行',
      link_off_desc: '有効にすると、GoogleスプレッドシートやExcelに直接貼り付けられる4種類のCSVリンクが発行されます。',
      link_btn_enable: '🔗 データリンクを有効にする',
      link_enabling: '作成中…',
      link_enabled_toast: 'CSVデータリンクを有効にしました。',
      link_warning: '⚠️ このリンクを知っている人は誰でもデータを閲覧できます。公開しないでください。',

      kind_players: 'メンバー一覧',
      kind_matches: '試合（90日）',
      kind_elo: 'Elo推移（90日）',
      kind_bills: '参加費・会計',

      btn_copy_link: 'リンクをコピー',
      btn_copy_formula: '数式をコピー',
      toast_link_copied: 'リンクをコピーしました。',
      toast_formula_copied: '=IMPORTDATA(...) 数式をコピーしました。',

      guide_toggle: '📖 Googleスプレッドシート・Excelでの使い方',
      guide_sheets_title: '方法1：Googleスプレッドシート（自動更新）',
      guide_sheets_steps: 'スプレッドシートを開き、セルA1を選択して上の「数式をコピー」を貼り付けます。約1時間ごとに自動更新されます。',
      guide_excel_title: '方法2：Microsoft Excel',
      guide_excel_steps: 'Excel →「データ」→「Webから」→ コピーしたリンクを貼り付けて「読み込み」。更新するときは「すべて更新」を押します。',

      btn_rotate: '🔄 リンクを変更',
      btn_disable: 'リンクを無効化',
      working: '処理中…',

      confirm_rotate_title: '新しいリンクに変更しますか？',
      confirm_rotate_body: '古いリンクはすぐに使えなくなります。連携中のスプレッドシートやExcelは新しいリンクに差し替えてください。',
      confirm_rotate_ok: '変更する',
      toast_rotated: '新しいリンクに変更しました。古いリンクは無効です。',

      confirm_disable_title: 'データリンクを無効にしますか？',
      confirm_disable_body: 'GoogleスプレッドシートやExcelで使っているリンクがすべて停止します。',
      confirm_disable_ok: '無効にする',
      toast_disabled: 'データリンクを無効にしました。',

      btn_cancel: 'キャンセル',
      err_NOT_OWNER: 'この操作はクラブ管理者のみ実行できます。',
      err_NETWORK: 'サーバーに接続できませんでした。もう一度お試しください。',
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

  function formatDateTimeNow(lang) {
    const d = new Date();
    const pad = function (x) { return String(x).padStart(2, '0'); };
    const hhmm = pad(d.getHours()) + ':' + pad(d.getMinutes());
    const dd = pad(d.getDate());
    const mm = pad(d.getMonth() + 1);
    const yyyy = d.getFullYear();
    if (lang === 'ja') return yyyy + '/' + mm + '/' + dd + ' ' + hhmm;
    return dd + '/' + mm + '/' + yyyy + ' ' + hhmm;
  }

  function notify(ctx, msg) {
    if (ctx && typeof ctx.toast === 'function') {
      ctx.toast(msg);
    }
  }

  /**
   * Sao chép văn bản: ưu tiên textarea + execCommand('copy') (tương thích tốt iOS/iFrame),
   * dự phòng navigator.clipboard.writeText.
   */
  function copyText(text, onDone) {
    const val = String(text == null ? '' : text);
    let copied = false;
    try {
      const ta = document.createElement('textarea');
      ta.value = val;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '0';
      ta.style.left = '-9999px';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      ta.setSelectionRange(0, val.length);
      copied = document.execCommand('copy');
      document.body.removeChild(ta);
    } catch (e) {
      copied = false;
    }

    if (copied) {
      if (onDone) onDone();
      return;
    }

    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        navigator.clipboard.writeText(val).then(function () {
          if (onDone) onDone();
        }, function () {});
      }
    } catch (e) {}
  }

  /* ==========================================================================
   * TẠO VĂN BẢN DỄ ĐỌC CHO GHI CHÚ (TỐI ĐA 60.000 KÝ TỰ, CẮT BỚT TRẬN CŨ)
   * ========================================================================== */
  function buildNoteText(ctx) {
    const lg = curLang(ctx);
    const snap = (ctx && typeof ctx.snapshot === 'function') ? (ctx.snapshot() || {}) : {};
    const clubName = (ctx && ctx.clubName) ? String(ctx.clubName) : 'BadminPass';

    const playersRaw = Array.isArray(snap.players) ? snap.players.slice() : [];
    playersRaw.sort(function (a, b) {
      const ea = Number(a && a.elo) || 0;
      const eb = Number(b && b.elo) || 0;
      if (eb !== ea) return eb - ea;
      const wa = Number(a && a.wins) || 0;
      const wb = Number(b && b.wins) || 0;
      if (wb !== wa) return wb - wa;
      return String((a && a.name) || '').localeCompare(String((b && b.name) || ''), 'vi');
    });

    const headLines = [
      tf(ctx, 'note_hdr_club', { club: clubName }),
      tf(ctx, 'note_hdr_time', { time: formatDateTimeNow(lg) }),
      '────────────────────',
      tf(ctx, 'note_sec_rank', { n: playersRaw.length })
    ];

    if (!playersRaw.length) {
      headLines.push(t(ctx, 'note_rank_empty'));
    } else {
      for (let i = 0; i < playersRaw.length; i++) {
        const p = playersRaw[i] || {};
        const gMark = p.g === 'm' ? ' ♂' : (p.g === 'f' ? ' ♀' : '');
        headLines.push(tf(ctx, 'note_rank_line', {
          rank: i + 1,
          name: String(p.name || '?') + gMark,
          elo: (p.elo !== null && p.elo !== undefined && p.elo !== '') ? Math.round(Number(p.elo)) : '—',
          matches: Math.max(0, Math.trunc(Number(p.matches) || 0)),
          wins: Math.max(0, Math.trunc(Number(p.wins) || 0))
        }));
      }
    }

    // Khối tiền buổi gần nhất (nếu có) — đặt cố định ở cuối để luôn giữ lại khi cắt trận cũ
    const moneyLines = [];
    if (snap.money && typeof snap.money === 'object') {
      moneyLines.push('────────────────────');
      moneyLines.push(tf(ctx, 'note_sec_money', { day: String(snap.money.day || '') }));
      moneyLines.push(tf(ctx, 'note_money_line', {
        collected: formatVnd(snap.money.collected || 0, lg),
        pending: formatVnd(snap.money.pending || 0, lg)
      }));
    }

    // Chuẩn bị tối đa 30 trận gần nhất (ưu tiên trận mới ở đầu, cắt dần trận cũ phía cuối)
    let recentRaw = Array.isArray(snap.recent) ? snap.recent.slice() : [];
    if (recentRaw.length > 1) {
      const firstD = String((recentRaw[0] && recentRaw[0].date) || '');
      const lastD = String((recentRaw[recentRaw.length - 1] && recentRaw[recentRaw.length - 1].date) || '');
      if (firstD && lastD && firstD < lastD) {
        recentRaw.reverse();
      }
    }
    recentRaw = recentRaw.slice(0, MAX_RECENT_MATCHES);

    const matchLines = recentRaw.map(function (m) {
      const aNames = Array.isArray(m.a) ? m.a.filter(Boolean).join(' & ') : String(m.a || '?');
      const bNames = Array.isArray(m.b) ? m.b.filter(Boolean).join(' & ') : String(m.b || '?');
      const hasScore = m.sa !== null && m.sa !== undefined && m.sa !== '' &&
        m.sb !== null && m.sb !== undefined && m.sb !== '';
      const scorePart = hasScore ? (' (' + m.sa + '–' + m.sb + ')') : '';
      const winA = m.win === 'a' ? t(ctx, 'note_win_mark') : '';
      const winB = m.win === 'b' ? t(ctx, 'note_win_mark') : '';
      const dayPart = m.date ? ('[' + String(m.date) + '] ') : '';
      return dayPart + aNames + winA + ' vs ' + bNames + winB + scorePart;
    });

    const headBlock = headLines.join('\n');
    const tailBlock = moneyLines.length ? ('\n' + moneyLines.join('\n')) : '';

    const assemble = function (keptMatches, omittedCount) {
      const mid = ['────────────────────', tf(ctx, 'note_sec_recent', { n: keptMatches.length })];
      if (!keptMatches.length && omittedCount === 0) {
        mid.push(t(ctx, 'note_recent_empty'));
      } else {
        for (let i = 0; i < keptMatches.length; i++) mid.push(keptMatches[i]);
        if (omittedCount > 0) mid.push(tf(ctx, 'note_recent_more', { n: omittedCount }));
      }
      return headBlock + '\n' + mid.join('\n') + tailBlock;
    };

    // Thử đầy đủ 30 trận; nếu vượt 60.000 ký tự thì cắt bớt dần các trận cũ nhất ở cuối
    let kept = matchLines.length;
    let text = assemble(matchLines, 0);
    while (text.length > MAX_NOTE_CHARS && kept > 0) {
      kept--;
      text = assemble(matchLines.slice(0, kept), matchLines.length - kept);
    }

    if (text.length > MAX_NOTE_CHARS) {
      text = text.slice(0, MAX_NOTE_CHARS - 1) + '…';
    }
    return text;
  }

  /* ==========================================================================
   * CSS TỰ CHÈN 1 LẦN (ID RIÊNG, BIẾN MÀU CÓ SẴN, KHÔNG TRÀN Ở 375PX)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpbk-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpbk-main-ttl{font-size:17px;font-weight:800;margin:0 0 8px}' +
      '.bpbk-sec{border-top:1px solid var(--bd,#d9e5dd);padding-top:12px;margin-top:12px}' +
      '.bpbk-sec:first-of-type{border-top:0;padding-top:0;margin-top:0}' +
      '.bpbk-sec-ttl{font-size:15.5px;font-weight:800;margin:0 0 4px}' +
      '.bpbk-mut{color:var(--mut,#5d7066);font-size:14px;margin:4px 0 8px}' +
      '.bpbk-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpbk-between{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '.bpbk-btn{font:inherit;font-size:14.5px;font-weight:700;min-height:42px;padding:8px 12px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.bpbk-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpbk-btn.big{width:100%;min-height:46px;font-size:15.5px;border-radius:12px}' +
      '.bpbk-btn.sec{background:transparent;color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpbk-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpbk-btn.dg{background:transparent;color:var(--dg,#c0392b);border:1.5px solid var(--dg,#c0392b)}' +
      '.bpbk-btn.sm{min-height:40px;padding:6px 10px;font-size:13.5px;border-radius:10px}' +
      '.bpbk-preview{margin-top:8px;background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px}' +
      '.bpbk-preview pre{margin:6px 0 0;font:13px/1.45 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;white-space:pre-wrap;word-break:break-word;max-height:240px;overflow-y:auto;color:var(--tx,#14231a)}' +
      '.bpbk-warn{background:var(--warn-bg,#fef3c7);border:1.5px solid var(--warn,#d97706);color:var(--warn,#d97706);border-radius:11px;padding:9px 11px;font-size:14px;font-weight:700;margin:8px 0}' +
      '.bpbk-err{background:var(--warn-bg,#fef3c7);border:1px solid var(--dg,#c0392b);color:var(--dg,#c0392b);border-radius:11px;padding:9px 11px;font-size:14px;font-weight:600;margin:8px 0}' +
      '.bpbk-info{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);color:var(--mut,#5d7066);border-radius:11px;padding:10px 12px;font-size:14px;margin:6px 0}' +
      '.bpbk-link-item{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 11px;margin:8px 0}' +
      '.bpbk-link-lbl{font-weight:800;font-size:14.5px;margin-bottom:4px}' +
      '.bpbk-link-url{display:block;font:12.5px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:var(--mut,#5d7066);background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:8px;padding:6px 8px;word-break:break-all;overflow-wrap:anywhere;user-select:all}' +
      '.bpbk-link-acts{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-top:8px}' +
      '.bpbk-guide{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 12px;margin:10px 0}' +
      '.bpbk-guide>summary{font-weight:700;font-size:14.5px;cursor:pointer;min-height:36px;display:flex;align-items:center;justify-content:space-between;list-style:none}' +
      '.bpbk-guide>summary::-webkit-details-marker{display:none}' +
      '.bpbk-guide>summary::after{content:"▾";color:var(--mut,#5d7066)}' +
      '.bpbk-guide[open]>summary::after{content:"▴"}' +
      '.bpbk-guide-b{margin-top:8px;font-size:14px;line-height:1.5}' +
      '.bpbk-guide-b b{display:block;margin-top:8px;color:var(--pri,#118a4a)}' +
      '.bpbk-guide-b b:first-child{margin-top:0}' +
      '.bpbk-guide-b p{margin:3px 0 0;color:var(--tx,#14231a)}' +
      '.bpbk-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:90}' +
      '.bpbk-modal{width:100%;max-width:380px;background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:16px;box-shadow:0 12px 32px rgba(0,0,0,.28)}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * TRẠNG THÁI NỘI BỘ (GIỮ QUA CÁC LẦN APP GỌI LẠI BPBackup.card(el, ctx))
   * ========================================================================== */
  const state = {
    el: null,
    ctx: null,
    scopeKey: '',
    previewOpen: false,
    guideOpen: false,
    tokenLoaded: false,
    loading: false,
    busy: false,
    token: null,
    loadError: '',
    confirmAction: '', // '' | 'rotate' | 'disable'
    reqSeq: 0,
    escBound: false
  };

  function scopeKeyOf(ctx) {
    return [
      ctx.role || '',
      ctx.clubName || '',
      ctx.apiBase || ''
    ].join('|');
  }

  function cleanApiBase(ctx) {
    const raw = (ctx && ctx.apiBase) ? String(ctx.apiBase) : 'https://api.badminpass.com';
    return raw.replace(/\/+$/, '');
  }

  function csvUrlFor(ctx, token, kind) {
    const lg = curLang(ctx);
    return cleanApiBase(ctx) + '/x/' + encodeURIComponent(token) + '/' + kind + '.csv?lang=' + encodeURIComponent(lg);
  }

  function formatApiError(ctx, res) {
    if (!res || res.status === 0) return t(ctx, 'err_NETWORK');
    const code = (res.j && res.j.code) ? String(res.j.code) : ('HTTP ' + String(res.status || ''));
    if (T.vi['err_' + code]) return t(ctx, 'err_' + code);
    return tf(ctx, 'err_GENERIC', { code: code });
  }

  /* ==========================================================================
   * GỌI API /api/club/export (GET / CREATE / ROTATE / DISABLE)
   * ========================================================================== */
  async function loadToken(force) {
    const ctx = state.ctx;
    if (!ctx || ctx.role !== 'owner' || typeof ctx.api !== 'function') return;
    if (state.loading && !force) return;

    const seq = ++state.reqSeq;
    const expectedScope = state.scopeKey;
    state.loading = true;
    state.loadError = '';
    render();

    try {
      const res = await ctx.api(EXPORT_PATH, { action: 'get' });
      if (seq !== state.reqSeq || expectedScope !== state.scopeKey) return;
      if (res && res.ok && res.j && res.j.ok) {
        state.token = res.j.token || null;
        state.tokenLoaded = true;
      } else {
        state.loadError = formatApiError(ctx, res);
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

  async function runExportAction(action) {
    const ctx = state.ctx;
    if (!ctx || ctx.role !== 'owner' || typeof ctx.api !== 'function' || state.busy) return;

    state.busy = true;
    state.loadError = '';
    render();

    try {
      const res = await ctx.api(EXPORT_PATH, { action: action });
      if (res && res.ok && res.j && res.j.ok) {
        state.token = res.j.token || null;
        state.tokenLoaded = true;
        state.confirmAction = '';
        if (action === 'create') notify(ctx, t(ctx, 'link_enabled_toast'));
        else if (action === 'rotate') notify(ctx, t(ctx, 'toast_rotated'));
        else if (action === 'disable') notify(ctx, t(ctx, 'toast_disabled'));
      } else {
        notify(ctx, formatApiError(ctx, res));
      }
    } catch (e) {
      notify(ctx, t(ctx, 'err_NETWORK'));
    } finally {
      state.busy = false;
      render();
    }
  }

  /* ==========================================================================
   * HÀNH ĐỘNG PHẦN 1 (CHIA SẺ / SAO CHÉP GHI CHÚ) & PHẦN 2 (TẢI .JSON)
   * ========================================================================== */
  async function handleShareToNotes() {
    const ctx = state.ctx;
    if (!ctx) return;
    const text = buildNoteText(ctx);
    const title = tf(ctx, 'note_doc_title', { club: ctx.clubName || 'BadminPass' });

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({ title: title, text: text });
        notify(ctx, t(ctx, 'note_shared'));
        return;
      } catch (err) {
        // Người dùng chủ động đóng bảng chia sẻ -> không ép sao chép
        if (err && err.name === 'AbortError') return;
      }
    }

    copyText(text, function () {
      notify(ctx, t(ctx, 'note_copied'));
    });
  }

  function handleDownloadJson() {
    const ctx = state.ctx;
    if (!ctx) return;
    if (typeof ctx.downloadBackup === 'function') {
      ctx.downloadBackup();
    } else {
      notify(ctx, t(ctx, 'json_missing'));
    }
  }

  /* ==========================================================================
   * DỰNG GIAO DIỆN (ESCAPE TOÀN BỘ DỮ LIỆU ĐẦU VÀO)
   * ========================================================================== */
  function renderNoteSection() {
    const ctx = state.ctx;
    let previewHtml = '';
    if (state.previewOpen) {
      const noteText = buildNoteText(ctx);
      previewHtml =
        '<div class="bpbk-preview">' +
          '<div class="bpbk-between">' +
            '<span class="bpbk-mut" style="margin:0">' + esc(tf(ctx, 'note_char_count', { n: noteText.length })) + '</span>' +
            '<button type="button" class="bpbk-btn sec sm" data-bpbk="copy-note">' + esc(t(ctx, 'note_btn_copy')) + '</button>' +
          '</div>' +
          '<pre>' + esc(noteText) + '</pre>' +
        '</div>';
    }

    return '<div class="bpbk-sec">' +
      '<div class="bpbk-sec-ttl">' + esc(t(ctx, 'note_title')) + '</div>' +
      '<p class="bpbk-mut">' + esc(t(ctx, 'note_desc')) + '</p>' +
      '<button type="button" class="bpbk-btn big" data-bpbk="share-note">' + esc(t(ctx, 'note_btn_share')) + '</button>' +
      '<div style="margin-top:8px">' +
        '<button type="button" class="bpbk-btn neu sm" style="width:100%" data-bpbk="toggle-preview" aria-expanded="' + (state.previewOpen ? 'true' : 'false') + '">' +
          esc(t(ctx, state.previewOpen ? 'note_btn_hide_preview' : 'note_btn_preview')) +
        '</button>' +
      '</div>' +
      previewHtml +
    '</div>';
  }

  function renderJsonSection() {
    const ctx = state.ctx;
    return '<div class="bpbk-sec">' +
      '<div class="bpbk-sec-ttl">' + esc(t(ctx, 'json_title')) + '</div>' +
      '<p class="bpbk-mut">' + esc(t(ctx, 'json_desc')) + '</p>' +
      '<button type="button" class="bpbk-btn sec big" data-bpbk="download-json">' + esc(t(ctx, 'json_btn')) + '</button>' +
    '</div>';
  }

  function renderExportSection() {
    const ctx = state.ctx;
    let inner = '';

    if (ctx.role === 'operator') {
      inner = '<div class="bpbk-info">' + esc(t(ctx, 'link_owner_only')) + '</div>';
    } else if (ctx.role !== 'owner') {
      inner = '<div class="bpbk-info">' + esc(t(ctx, 'link_need_login')) + '</div>';
    } else if (state.loading && !state.tokenLoaded) {
      inner = '<p class="bpbk-mut">' + esc(t(ctx, 'link_loading')) + '</p>';
    } else if (state.loadError && !state.tokenLoaded) {
      inner =
        '<div class="bpbk-err">' +
          '<div class="bpbk-between">' +
            '<span>' + esc(state.loadError) + '</span>' +
            '<button type="button" class="bpbk-btn neu sm" data-bpbk="retry-load">' + esc(t(ctx, 'link_retry')) + '</button>' +
          '</div>' +
        '</div>';
    } else if (!state.token) {
      inner =
        '<p class="bpbk-mut">' + esc(t(ctx, 'link_off_desc')) + '</p>' +
        '<button type="button" class="bpbk-btn big" data-bpbk="create-link"' + (state.busy ? ' disabled' : '') + '>' +
          esc(t(ctx, state.busy ? 'link_enabling' : 'link_btn_enable')) +
        '</button>';
    } else {
      const kinds = [
        { key: 'players', lbl: 'kind_players' },
        { key: 'matches', lbl: 'kind_matches' },
        { key: 'elo', lbl: 'kind_elo' },
        { key: 'bills', lbl: 'kind_bills' }
      ];
      const rowsHtml = kinds.map(function (k) {
        const url = csvUrlFor(ctx, state.token, k.key);
        const formula = '=IMPORTDATA("' + url + '")';
        return '<div class="bpbk-link-item">' +
          '<div class="bpbk-link-lbl">' + esc(t(ctx, k.lbl)) + '</div>' +
          '<code class="bpbk-link-url">' + esc(url) + '</code>' +
          '<div class="bpbk-link-acts">' +
            '<button type="button" class="bpbk-btn neu sm" data-bpbk-copy="' + esc(url) + '" data-bpbk-ck="link">' + esc(t(ctx, 'btn_copy_link')) + '</button>' +
            '<button type="button" class="bpbk-btn sec sm" data-bpbk-copy="' + esc(formula) + '" data-bpbk-ck="formula">' + esc(t(ctx, 'btn_copy_formula')) + '</button>' +
          '</div>' +
        '</div>';
      }).join('');

      inner =
        '<div class="bpbk-warn" role="note">' + esc(t(ctx, 'link_warning')) + '</div>' +
        rowsHtml +
        '<details class="bpbk-guide" id="bpbk-guide"' + (state.guideOpen ? ' open' : '') + '>' +
          '<summary>' + esc(t(ctx, 'guide_toggle')) + '</summary>' +
          '<div class="bpbk-guide-b">' +
            '<b>' + esc(t(ctx, 'guide_sheets_title')) + '</b>' +
            '<p>' + esc(t(ctx, 'guide_sheets_steps')) + '</p>' +
            '<b>' + esc(t(ctx, 'guide_excel_title')) + '</b>' +
            '<p>' + esc(t(ctx, 'guide_excel_steps')) + '</p>' +
          '</div>' +
        '</details>' +
        '<div class="bpbk-row" style="margin-top:10px">' +
          '<button type="button" class="bpbk-btn sec" style="flex:1" data-bpbk="ask-rotate"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy ? 'working' : 'btn_rotate')) +
          '</button>' +
          '<button type="button" class="bpbk-btn dg" style="flex:1" data-bpbk="ask-disable"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy ? 'working' : 'btn_disable')) +
          '</button>' +
        '</div>';
    }

    return '<div class="bpbk-sec">' +
      '<div class="bpbk-sec-ttl">' + esc(t(ctx, 'link_title')) + '</div>' +
      inner +
    '</div>';
  }

  function renderConfirmModal() {
    const ctx = state.ctx;
    if (!state.confirmAction) return '';
    const isRotate = state.confirmAction === 'rotate';
    const titleKey = isRotate ? 'confirm_rotate_title' : 'confirm_disable_title';
    const bodyKey = isRotate ? 'confirm_rotate_body' : 'confirm_disable_body';
    const okKey = isRotate ? 'confirm_rotate_ok' : 'confirm_disable_ok';

    return '<div class="bpbk-modal-bg" data-bpbk-backdrop="1">' +
      '<div class="bpbk-modal" role="dialog" aria-modal="true" aria-label="' + esc(t(ctx, titleKey)) + '">' +
        '<div style="font-size:17px;font-weight:800;margin-bottom:6px">' + esc(t(ctx, titleKey)) + '</div>' +
        '<p class="bpbk-mut" style="margin:0 0 14px">' + esc(t(ctx, bodyKey)) + '</p>' +
        '<div class="bpbk-row" style="justify-content:flex-end">' +
          '<button type="button" class="bpbk-btn neu" data-bpbk="modal-cancel"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_cancel')) + '</button>' +
          '<button type="button" class="bpbk-btn ' + (isRotate ? '' : 'dg') + '" data-bpbk="modal-confirm"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy ? 'working' : okKey)) +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function render() {
    const el = state.el;
    const ctx = state.ctx;
    if (!el || !ctx) return;

    ensureStyles();

    el.innerHTML =
      '<div class="bpbk-card">' +
        '<div class="bpbk-main-ttl">' + esc(t(ctx, 'card_title')) + '</div>' +
        renderNoteSection() +
        renderJsonSection() +
        renderExportSection() +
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
        if (ev && ev.key === 'Escape' && state.confirmAction && !state.busy) {
          state.confirmAction = '';
          render();
        }
      });
    }

    const btns = el.querySelectorAll('[data-bpbk]');
    for (let i = 0; i < btns.length; i++) {
      btns[i].addEventListener('click', function () {
        const act = this.getAttribute('data-bpbk');
        if (act === 'share-note') {
          handleShareToNotes();
        } else if (act === 'toggle-preview') {
          state.previewOpen = !state.previewOpen;
          render();
        } else if (act === 'copy-note') {
          copyText(buildNoteText(ctx), function () {
            notify(ctx, t(ctx, 'note_copied'));
          });
        } else if (act === 'download-json') {
          handleDownloadJson();
        } else if (act === 'retry-load') {
          loadToken(true);
        } else if (act === 'create-link') {
          runExportAction('create');
        } else if (act === 'ask-rotate') {
          state.confirmAction = 'rotate';
          render();
        } else if (act === 'ask-disable') {
          state.confirmAction = 'disable';
          render();
        } else if (act === 'modal-cancel' && !state.busy) {
          state.confirmAction = '';
          render();
        } else if (act === 'modal-confirm' && state.confirmAction) {
          runExportAction(state.confirmAction);
        }
      });
    }

    const copyBtns = el.querySelectorAll('[data-bpbk-copy]');
    for (let i = 0; i < copyBtns.length; i++) {
      copyBtns[i].addEventListener('click', function () {
        const val = this.getAttribute('data-bpbk-copy') || '';
        const ck = this.getAttribute('data-bpbk-ck');
        copyText(val, function () {
          notify(ctx, t(ctx, ck === 'formula' ? 'toast_formula_copied' : 'toast_link_copied'));
        });
      });
    }

    const guide = el.querySelector('#bpbk-guide');
    if (guide) {
      guide.addEventListener('toggle', function () {
        state.guideOpen = Boolean(guide.open);
      });
    }

    const bg = el.querySelector('[data-bpbk-backdrop]');
    if (bg) {
      bg.addEventListener('click', function (ev) {
        if (ev.target === bg && !state.busy) {
          state.confirmAction = '';
          render();
        }
      });
    }
  }

  /* ==========================================================================
   * API CÔNG KHAI: card(el, ctx), buildNoteText(ctx), refresh(), reset(), formatVnd(), T
   * ========================================================================== */
  function card(el, ctx) {
    if (!el || !ctx) return;
    const nextScope = scopeKeyOf(ctx);
    const scopeChanged = (nextScope !== state.scopeKey);

    state.el = el;
    state.ctx = ctx;

    if (scopeChanged) {
      state.scopeKey = nextScope;
      state.reqSeq++;
      state.tokenLoaded = false;
      state.loading = false;
      state.busy = false;
      state.token = null;
      state.loadError = '';
      state.confirmAction = '';
      render();
      if (ctx.role === 'owner') {
        loadToken(true);
      }
    } else {
      render();
    }
  }

  function refresh() {
    return loadToken(true);
  }

  function reset() {
    state.scopeKey = '';
    state.tokenLoaded = false;
    state.token = null;
    state.previewOpen = false;
    state.guideOpen = false;
    state.confirmAction = '';
    state.loadError = '';
  }

  return Object.freeze({
    T: T,
    formatVnd: formatVnd,
    buildNoteText: buildNoteText,
    card: card,
    refresh: refresh,
    reset: reset
  });
}));