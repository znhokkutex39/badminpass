/**
 * BadminPass — Module giao diện Giải tháng CLB & VĐV (window.BPLeague)
 * - UMD thuần ES2018 (window.BPLeague trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - BPLeague.clubCard(el, ctx)   : gắn vào tab Tổng kết của app chủ CLB / người điều hành.
 * - BPLeague.playerCard(el, ctx) : gắn vào trang Tài khoản của VĐV.
 * - Tương thích màn hình 375px+: bảng cuộn ngang trong khung, cột Tên dính bên trái (position: sticky).
 * - Dùng biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win / --ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPLeague = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-league-css';
  const CLUB_API_PATH = '/api/club/league';
  const PLAYER_API_PATH = '/api/player/league';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      club_title: '🏆 Giải tháng của CLB',
      club_sub: 'Tự tính từ các trận đã đánh trong tháng, không cần nhập thêm và không đổi Elo.',
      need_login: 'Đăng nhập tài khoản chủ CLB hoặc người điều hành để xem và bật giải tháng.',
      loading: 'Đang tải bảng giải tháng…',
      retry: 'Thử lại',
      refresh: '↻ Làm mới',
      on_label: 'Bật giải tháng',
      on_owner_only: 'Chỉ chủ CLB mới bật/tắt và chỉnh luật giải tháng.',
      status_on: 'Đang bật',
      status_off: 'Đang tắt',
      status_closed: '🔒 Đã chốt',
      status_live: '🟢 Đang tính',

      rules_title: 'Luật tính điểm',
      rule_win: 'Thắng (1–5)',
      rule_loss: 'Thua (0–2)',
      rule_min: 'Trận tối thiểu (0–40)',
      rule_summary: 'Thắng +{w}đ · Thua +{l}đ · Tối thiểu {m} trận',
      btn_save_rules: '💾 Lưu cài đặt',
      saving: 'Đang lưu…',
      toast_saved: 'Đã lưu cài đặt giải tháng.',

      month_lbl: 'Chọn tháng:',
      month_tag_closed: ' (đã chốt)',
      month_this: 'Tháng này',
      month_prev: 'Tháng trước',

      col_rank: '#',
      col_name: 'Tên',
      col_played: 'Tr',
      col_won: 'T',
      col_lost: 'B',
      col_pts: 'Điểm',
      col_diff: '±',
      col_form: '5 trận',

      unqualified_sep: 'Chưa đủ trận (< {m} trận)',
      empty_month: 'Chưa có trận nào của thành viên trong tháng {month}.',

      btn_close_month: '🔒 Chốt tháng {month}',
      btn_reclose_month: '🔄 Chốt lại tháng',
      btn_share: '📤 Chia sẻ bảng',
      closing: 'Đang chốt…',
      toast_closed: 'Đã chốt bảng giải tháng {month}.',
      toast_copied: 'Đã sao chép bảng xếp hạng.',

      modal_close_title: 'Chốt bảng giải tháng {month}?',
      modal_close_desc: 'Sau khi chốt, bảng xếp hạng tháng {month} sẽ cố định và trao 🥇🥈🥉 cho 3 hạng đầu đủ điều kiện.',
      modal_reclose_title: 'Chốt lại tháng {month}',
      modal_reclose_desc: 'Tháng này đã được chốt trước đó. Bắt buộc nhập lý do để cập nhật lại bảng chốt.',
      modal_reason_lbl: 'Lý do chốt lại',
      modal_reason_ph: 'VD: Sửa tỉ số trận bị nhập nhầm',
      modal_need_reason: 'Vui lòng nhập lý do chốt lại.',
      modal_cancel: 'Huỷ',
      modal_confirm: 'Xác nhận',

      share_hdr: '🏆 GIẢI THÁNG {month} — {club}',
      share_closed_tag: ' (ĐÃ CHỐT)',
      share_unqual_hdr: '--- Chưa đủ {m} trận ---',
      share_line: '{rank} {name}: {pts}đ ({w}T-{l}B, ±{diff})',

      // Trang Tài khoản VĐV
      player_title: '🏆 Giải tháng CLB',
      player_empty: 'Chưa có CLB nào bạn tham gia bật giải tháng.',
      player_rank_qual: 'Bạn đang hạng {rank}/{total} · Đã đủ điều kiện ✓',
      player_rank_need: 'Bạn đang hạng {rank}/{total} · cần thêm {need} trận để đủ điều kiện',
      player_not_played: 'Bạn chưa có trận nào trong tháng này · cần {need} trận để đủ điều kiện',
      player_you: 'Bạn',

      err_NOT_OWNER: 'Chỉ chủ CLB mới được thực hiện thao tác này.',
      err_BAD_RULES: 'Luật không hợp lệ (Thắng 1–5, Thua 0–2, Trận tối thiểu 0–40).',
      err_MONTH_NOT_PAST: 'Chỉ chốt được các tháng đã qua.',
      err_ALREADY_CLOSED: 'Tháng này đã được chốt. Cần nhập lý do để chốt lại.',
      err_NETWORK: 'Không kết nối được máy chủ. Vui lòng thử lại.',
      err_GENERIC: 'Có lỗi xảy ra ({code}). Vui lòng thử lại.'
    },
    en: {
      club_title: '🏆 Club Monthly League',
      club_sub: 'Auto-calculated from matches played this month. No extra entry and Elo is unchanged.',
      need_login: 'Sign in with a club owner or operator account to view or manage the monthly league.',
      loading: 'Loading monthly league…',
      retry: 'Try again',
      refresh: '↻ Refresh',
      on_label: 'Enable monthly league',
      on_owner_only: 'Only the club owner can toggle or edit league rules.',
      status_on: 'Enabled',
      status_off: 'Disabled',
      status_closed: '🔒 Closed',
      status_live: '🟢 Live',

      rules_title: 'Scoring rules',
      rule_win: 'Win (1–5)',
      rule_loss: 'Loss (0–2)',
      rule_min: 'Min matches (0–40)',
      rule_summary: 'Win +{w} · Loss +{l} · Min {m} matches',
      btn_save_rules: '💾 Save settings',
      saving: 'Saving…',
      toast_saved: 'League settings saved.',

      month_lbl: 'Month:',
      month_tag_closed: ' (closed)',
      month_this: 'This month',
      month_prev: 'Last month',

      col_rank: '#',
      col_name: 'Name',
      col_played: 'P',
      col_won: 'W',
      col_lost: 'L',
      col_pts: 'Pts',
      col_diff: '±',
      col_form: 'Last 5',

      unqualified_sep: 'Not enough matches (< {m})',
      empty_month: 'No member matches recorded in {month}.',

      btn_close_month: '🔒 Close {month}',
      btn_reclose_month: '🔄 Re-close month',
      btn_share: '📤 Share table',
      closing: 'Closing…',
      toast_closed: 'Closed monthly league for {month}.',
      toast_copied: 'Standings copied.',

      modal_close_title: 'Close monthly league for {month}?',
      modal_close_desc: 'Once closed, the {month} standings are locked and 🥇🥈🥉 are awarded to the top 3 qualified players.',
      modal_reclose_title: 'Re-close {month}',
      modal_reclose_desc: 'This month is already closed. A reason is required to re-close and update the frozen table.',
      modal_reason_lbl: 'Reason',
      modal_reason_ph: 'e.g. Fixed a mistyped match score',
      modal_need_reason: 'Please enter a reason.',
      modal_cancel: 'Cancel',
      modal_confirm: 'Confirm',

      share_hdr: '🏆 MONTHLY LEAGUE {month} — {club}',
      share_closed_tag: ' (FINAL)',
      share_unqual_hdr: '--- Below {m} matches ---',
      share_line: '{rank} {name}: {pts} pts ({w}W-{l}L, {diff})',

      player_title: '🏆 Club Monthly League',
      player_empty: 'None of your clubs have the monthly league enabled yet.',
      player_rank_qual: 'You are ranked {rank}/{total} · Qualified ✓',
      player_rank_need: 'You are ranked {rank}/{total} · need {need} more matches to qualify',
      player_not_played: 'No matches played this month yet · need {need} matches to qualify',
      player_you: 'You',

      err_NOT_OWNER: 'Only the club owner can perform this action.',
      err_BAD_RULES: 'Invalid rules (Win 1–5, Loss 0–2, Min matches 0–40).',
      err_MONTH_NOT_PAST: 'Only past months can be closed.',
      err_ALREADY_CLOSED: 'This month is already closed. Provide a reason to re-close.',
      err_NETWORK: 'Could not reach the server. Please try again.',
      err_GENERIC: 'Something went wrong ({code}). Please try again.'
    },
    ja: {
      club_title: '🏆 クラブ月間リーグ',
      club_sub: 'その月の試合結果から自動集計されます。追加の入力は不要で、Eloには影響しません。',
      need_login: '月間リーグの確認・設定には、管理者または運営者アカウントでログインしてください。',
      loading: '月間リーグを読み込み中…',
      retry: '再試行',
      refresh: '↻ 更新',
      on_label: '月間リーグを有効にする',
      on_owner_only: '設定の変更はクラブ管理者のみ行えます。',
      status_on: '有効',
      status_off: '無効',
      status_closed: '🔒 確定済み',
      status_live: '🟢 集計中',

      rules_title: 'ポイント設定',
      rule_win: '勝ち (1–5)',
      rule_loss: '負け (0–2)',
      rule_min: '規定試合数 (0–40)',
      rule_summary: '勝ち +{w}点 · 負け +{l}点 · 規定 {m}試合',
      btn_save_rules: '💾 設定を保存',
      saving: '保存中…',
      toast_saved: '月間リーグの設定を保存しました。',

      month_lbl: '対象月:',
      month_tag_closed: '（確定）',
      month_this: '今月',
      month_prev: '先月',

      col_rank: '順',
      col_name: '名前',
      col_played: '試',
      col_won: '勝',
      col_lost: '敗',
      col_pts: '点',
      col_diff: '±',
      col_form: '直近5試合',

      unqualified_sep: '規定試合数未満（{m}試合未満）',
      empty_month: '{month}のメンバー試合記録はまだありません。',

      btn_close_month: '🔒 {month}を確定する',
      btn_reclose_month: '🔄 再確定する',
      btn_share: '📤 順位表を共有',
      closing: '確定中…',
      toast_closed: '{month}の月間リーグを確定しました。',
      toast_copied: '順位表をコピーしました。',

      modal_close_title: '{month}の順位を確定しますか？',
      modal_close_desc: '確定すると{month}の順位表が固定され、規定試合数を満たした上位3名に🥇🥈🥉が付与されます。',
      modal_reclose_title: '{month}を再確定',
      modal_reclose_desc: 'すでに確定済みの月です。再確定するには理由の入力が必要です。',
      modal_reason_lbl: '再確定の理由',
      modal_reason_ph: '例: 誤入力したスコアを修正',
      modal_need_reason: '理由を入力してください。',
      modal_cancel: 'キャンセル',
      modal_confirm: '確定',

      share_hdr: '🏆 月間リーグ {month} — {club}',
      share_closed_tag: '（確定）',
      share_unqual_hdr: '--- 規定{m}試合未満 ---',
      share_line: '{rank} {name}: {pts}点 ({w}勝{l}敗, {diff})',

      player_title: '🏆 クラブ月間リーグ',
      player_empty: '月間リーグを有効にしている所属クラブはまだありません。',
      player_rank_qual: '現在 {rank}/{total}位 · 規定試合数クリア ✓',
      player_rank_need: '現在 {rank}/{total}位 · 規定達成まであと{need}試合',
      player_not_played: '今月はまだ試合がありません · 規定まで{need}試合',
      player_you: 'あなた',

      err_NOT_OWNER: 'この操作はクラブ管理者のみ実行できます。',
      err_BAD_RULES: '設定値が範囲外です（勝ち1〜5、負け0〜2、規定0〜40）。',
      err_MONTH_NOT_PAST: '過去の月のみ確定できます。',
      err_ALREADY_CLOSED: 'すでに確定済みです。再確定には理由が必要です。',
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

  function localCurrentMonth() {
    const d = new Date(Date.now() - 4 * 3600000);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  }

  function buildLast12Months(baseMonth) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(baseMonth || ''));
    let y = m ? parseInt(m[1], 10) : new Date().getFullYear();
    let mo = m ? parseInt(m[2], 10) : (new Date().getMonth() + 1);
    const out = [];
    for (let i = 0; i < 12; i++) {
      out.push(y + '-' + String(mo).padStart(2, '0'));
      mo--;
      if (mo === 0) { mo = 12; y--; }
    }
    return out;
  }

  function fmtMonthDisplay(month, lang) {
    const m = /^(\d{4})-(\d{2})$/.exec(String(month || ''));
    if (!m) return String(month || '');
    if (lang === 'ja') return m[1] + '年' + parseInt(m[2], 10) + '月';
    return m[2] + '/' + m[1];
  }

  function fmtDiff(n) {
    const v = Math.trunc(Number(n) || 0);
    return (v > 0 ? '+' : '') + String(v);
  }

  function rankDisplay(row, closed) {
    if (closed && row.qualified) {
      if (row.rank === 1) return '🥇';
      if (row.rank === 2) return '🥈';
      if (row.rank === 3) return '🥉';
    }
    return String(row.rank || '');
  }

  function formDotsHtml(form) {
    const list = Array.isArray(form) ? form : [];
    if (!list.length) return '<span class="bpl-mut">—</span>';
    return '<span class="bpl-form">' + list.map(function (c) {
      const win = (c === 'W');
      return '<span class="bpl-dot ' + (win ? 'w' : 'l') + '" title="' + esc(c) + '" aria-label="' + esc(c) + '"></span>';
    }).join('') + '</span>';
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

  function unpackApiResponse(res) {
    if (!res) return { ok: false, status: 0, j: { ok: false, code: 'NETWORK' } };
    const j = res.j || res.json || {};
    const status = typeof res.status === 'number' ? res.status : (res.ok ? 200 : 0);
    const ok = (typeof res.ok === 'boolean') ? res.ok : (status >= 200 && status < 300);
    return { ok: ok, status: status, j: j };
  }

  function formatApiError(ctx, res) {
    const u = unpackApiResponse(res);
    if (u.status === 0) return t(ctx, 'err_NETWORK');
    const code = (u.j && u.j.code) ? String(u.j.code) : ('HTTP ' + u.status);
    if (T.vi['err_' + code]) return t(ctx, 'err_' + code);
    return tf(ctx, 'err_GENERIC', { code: code });
  }

  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpl-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpl-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px}' +
      '.bpl-ttl{font-size:17px;font-weight:800;margin:0;display:flex;align-items:center;gap:6px;flex-wrap:wrap}' +
      '.bpl-mut{color:var(--mut,#5d7066);font-size:13.5px;margin:4px 0}' +
      '.bpl-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpl-between{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '.bpl-pill{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpl-pill.on{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border-color:var(--pri,#118a4a)}' +
      '.bpl-pill.closed{background:var(--warn-bg,#fef3c7);color:var(--warn,#d97706);border-color:var(--warn,#d97706)}' +
      '.bpl-box{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:10px 12px;margin:8px 0}' +
      '.bpl-box.ok{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpl-box.warn{background:var(--warn-bg,#fef3c7);border-color:var(--warn,#d97706);color:var(--warn,#d97706);font-weight:600}' +
      '.bpl-box.err{background:var(--warn-bg,#fef3c7);border-color:var(--dg,#c0392b);color:var(--dg,#c0392b);font-weight:600}' +
      '.bpl-toggle{display:flex;align-items:center;gap:10px;font-weight:700;font-size:15px;cursor:pointer;min-height:40px}' +
      '.bpl-toggle input{width:22px;height:22px;accent-color:var(--pri,#118a4a);cursor:pointer;flex-shrink:0}' +
      '.bpl-rules-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:8px}' +
      '.bpl-field label{display:block;font-size:12.5px;font-weight:700;color:var(--mut,#5d7066);margin-bottom:4px}' +
      '.bpl-inp{width:100%;font:inherit;font-size:15px;font-weight:700;min-height:40px;padding:7px 8px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--card,#fff);color:var(--tx,#14231a);text-align:center}' +
      '.bpl-inp.left{text-align:left;font-weight:500}' +
      '.bpl-sel{font:inherit;font-size:14.5px;font-weight:700;min-height:40px;padding:6px 10px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--bg,#f3f7f4);color:var(--tx,#14231a)}' +
      '.bpl-btn{font:inherit;font-size:14px;font-weight:700;min-height:40px;padding:8px 12px;border-radius:10px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px}' +
      '.bpl-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpl-btn.big{width:100%;min-height:46px;font-size:15.5px;border-radius:12px}' +
      '.bpl-btn.sec{background:transparent;color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpl-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpl-btn.on{background:var(--pri,#118a4a);color:#fff;border-color:var(--pri,#118a4a)}' +
      /* Bảng cuộn ngang 375px + cột tên dính bên trái */
      '.bpl-tbl-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:10px -4px 6px;border:1px solid var(--bd,#d9e5dd);border-radius:12px;background:var(--card,#fff)}' +
      '.bpl-tbl{width:100%;min-width:450px;border-collapse:separate;border-spacing:0;font-size:14px}' +
      '.bpl-tbl th,.bpl-tbl td{padding:8px 6px;border-bottom:1px solid var(--bd,#d9e5dd);text-align:center;white-space:nowrap;background:var(--card,#fff)}' +
      '.bpl-tbl th{font-size:12.5px;font-weight:700;color:var(--mut,#5d7066);background:var(--bg,#f3f7f4)}' +
      '.bpl-tbl tr:last-child td{border-bottom:0}' +
      '.bpl-tbl .col-rank{width:38px;font-weight:800}' +
      '.bpl-tbl .col-name{position:sticky;left:0;z-index:2;text-align:left;font-weight:700;max-width:148px;overflow:hidden;text-overflow:ellipsis;box-shadow:2px 0 0 var(--bd,#d9e5dd)}' +
      '.bpl-tbl th.col-name{z-index:3}' +
      '.bpl-tbl .col-pts{font-weight:900;color:var(--pri,#118a4a);font-size:15px}' +
      '.bpl-tbl tr.is-mine td{background:var(--win,var(--ok-bg,#e1f5e8));font-weight:800}' +
      '.bpl-tbl tr.is-unqual td{opacity:.72}' +
      '.bpl-tbl tr.bpl-sep-row td{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);font-size:12.5px;font-weight:700;text-align:left;padding:6px 10px;border-top:1.5px dashed var(--bd,#d9e5dd)}' +
      '.bpl-tbl tr.bpl-gap-row td{background:var(--bg,#f3f7f4);color:var(--mut,#5d7066);font-weight:700;padding:4px}' +
      '.bpl-form{display:inline-flex;align-items:center;gap:4px;vertical-align:middle}' +
      '.bpl-dot{display:inline-block;width:9px;height:9px;border-radius:50%}' +
      '.bpl-dot.w{background:var(--pri,#118a4a)}' +
      '.bpl-dot.l{background:var(--dg,#c0392b)}' +
      '.bpl-you-tag{display:inline-block;padding:1px 6px;border-radius:999px;font-size:11px;font-weight:800;background:var(--pri,#118a4a);color:#fff;margin-left:5px}' +
      '.bpl-club-sec{border-top:1px solid var(--bd,#d9e5dd);padding-top:12px;margin-top:12px}' +
      '.bpl-club-sec:first-of-type{border-top:0;padding-top:0;margin-top:0}' +
      '.bpl-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px;z-index:95}' +
      '.bpl-modal{width:100%;max-width:390px;background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:16px;box-shadow:0 12px 32px rgba(0,0,0,.28)}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * DỰNG BẢNG XẾP HẠNG CHUNG (CÓ CỘT TÊN STICKY + DÒNG PHÂN CÁCH CHƯA ĐỦ TRẬN)
   * ========================================================================== */
  function renderStandingsTableHtml(ctx, rows, opts) {
    const minM = Number(opts.minMatches) || 0;
    const closed = Boolean(opts.closed);
    const compact = Boolean(opts.compact);

    if (!rows.length) {
      return '<p class="bpl-mut">' + esc(tf(ctx, 'empty_month', { month: opts.month || '' })) + '</p>';
    }

    const bodyParts = [];
    let sepInserted = false;
    let hasQualBefore = false;

    for (let i = 0; i < rows.length; i++) {
      const item = rows[i];
      if (item && item._gap) {
        bodyParts.push('<tr class="bpl-gap-row"><td colspan="8">⋯</td></tr>');
        continue;
      }

      if (item.qualified) {
        hasQualBefore = true;
      } else if (!sepInserted && minM > 0) {
        sepInserted = true;
        bodyParts.push(
          '<tr class="bpl-sep-row"><td colspan="8">' +
            esc(tf(ctx, 'unqualified_sep', { m: minM })) +
          '</td></tr>'
        );
      }

      const cls = (item.mine ? 'is-mine ' : '') + (!item.qualified && hasQualBefore ? 'is-unqual' : (!item.qualified ? 'is-unqual' : ''));
      const rk = rankDisplay(item, closed);
      const youBadge = item.mine ? '<span class="bpl-you-tag">' + esc(t(ctx, 'player_you')) + '</span>' : '';

      bodyParts.push(
        '<tr class="' + cls.trim() + '">' +
          '<td class="col-rank">' + esc(rk) + '</td>' +
          '<td class="col-name" title="' + esc(item.name) + '">' + esc(item.name) + youBadge + '</td>' +
          '<td>' + esc(String(item.played)) + '</td>' +
          '<td>' + esc(String(item.won)) + '</td>' +
          '<td>' + esc(String(item.lost)) + '</td>' +
          '<td class="col-pts">' + esc(String(item.points)) + '</td>' +
          '<td>' + esc(fmtDiff(item.diff)) + '</td>' +
          '<td>' + formDotsHtml(item.form) + '</td>' +
        '</tr>'
      );
    }

    return '<div class="bpl-tbl-wrap">' +
      '<table class="bpl-tbl"' + (compact ? ' style="min-width:420px"' : '') + '>' +
        '<thead><tr>' +
          '<th class="col-rank">' + esc(t(ctx, 'col_rank')) + '</th>' +
          '<th class="col-name">' + esc(t(ctx, 'col_name')) + '</th>' +
          '<th>' + esc(t(ctx, 'col_played')) + '</th>' +
          '<th>' + esc(t(ctx, 'col_won')) + '</th>' +
          '<th>' + esc(t(ctx, 'col_lost')) + '</th>' +
          '<th>' + esc(t(ctx, 'col_pts')) + '</th>' +
          '<th>' + esc(t(ctx, 'col_diff')) + '</th>' +
          '<th>' + esc(t(ctx, 'col_form')) + '</th>' +
        '</tr></thead>' +
        '<tbody>' + bodyParts.join('') + '</tbody>' +
      '</table>' +
    '</div>';
  }

  /* ==========================================================================
   * 1) BPLeague.clubCard(el, ctx) — TAB TỔNG KẾT APP CHỦ CLB
   * ========================================================================== */
  const clubSt = {
    el: null,
    ctx: null,
    scopeKey: '',
    loading: false,
    loaded: false,
    busy: false,
    error: '',
    on: false,
    rules: { win: 3, loss: 1, minMatches: 8, tieBreak: ['points', 'winRate', 'diff', 'matches'] },
    draftOn: false,
    draftRules: { win: 3, loss: 1, minMatches: 8 },
    draftDirty: false,
    month: localCurrentMonth(),
    currentMonth: localCurrentMonth(),
    closed: false,
    closedMonths: [],
    table: [],
    modal: null, // null | { reclose: boolean, reason: string }
    reqSeq: 0,
    escBound: false
  };

  function clubScopeKey(ctx) {
    return [ctx.role || '', ctx.clubName || ''].join('|');
  }

  function clubToast(msg) {
    if (clubSt.ctx && typeof clubSt.ctx.toast === 'function') {
      clubSt.ctx.toast(msg);
    }
  }

  async function loadClubLeague(targetMonth) {
    const ctx = clubSt.ctx;
    if (!ctx || typeof ctx.api !== 'function') return;
    if (ctx.role !== 'owner' && ctx.role !== 'operator') return;

    const reqMonth = targetMonth || clubSt.month || localCurrentMonth();
    const seq = ++clubSt.reqSeq;
    clubSt.loading = true;
    clubSt.error = '';
    renderClub();

    try {
      const raw = await ctx.api(CLUB_API_PATH, { action: 'get', month: reqMonth });
      if (seq !== clubSt.reqSeq) return;
      const res = unpackApiResponse(raw);
      if (res.ok && res.j && res.j.ok) {
        clubSt.on = Boolean(res.j.on);
        clubSt.rules = res.j.clubRules || res.j.rules || clubSt.rules;
        clubSt.month = res.j.month || reqMonth;
        clubSt.currentMonth = res.j.currentMonth || localCurrentMonth();
        clubSt.closed = Boolean(res.j.closed);
        clubSt.closedMonths = Array.isArray(res.j.closedMonths) ? res.j.closedMonths : [];
        clubSt.table = Array.isArray(res.j.table) ? res.j.table : [];
        if (!clubSt.draftDirty) {
          clubSt.draftOn = clubSt.on;
          clubSt.draftRules = {
            win: clubSt.rules.win,
            loss: clubSt.rules.loss,
            minMatches: clubSt.rules.minMatches
          };
        }
        clubSt.loaded = true;
      } else {
        clubSt.error = formatApiError(ctx, raw);
      }
    } catch (e) {
      if (seq !== clubSt.reqSeq) return;
      clubSt.error = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === clubSt.reqSeq) {
        clubSt.loading = false;
        renderClub();
      }
    }
  }

  async function saveClubSettings() {
    const ctx = clubSt.ctx;
    if (!ctx || ctx.role !== 'owner' || clubSt.busy) return;

    const win = parseInt(String(clubSt.draftRules.win), 10);
    const loss = parseInt(String(clubSt.draftRules.loss), 10);
    const minMatches = parseInt(String(clubSt.draftRules.minMatches), 10);

    if (!Number.isInteger(win) || win < 1 || win > 5 ||
        !Number.isInteger(loss) || loss < 0 || loss > 2 ||
        !Number.isInteger(minMatches) || minMatches < 0 || minMatches > 40) {
      clubToast(t(ctx, 'err_BAD_RULES'));
      return;
    }

    clubSt.busy = true;
    renderClub();
    try {
      const raw = await ctx.api(CLUB_API_PATH, {
        action: 'set',
        on: clubSt.draftOn,
        rules: { win: win, loss: loss, minMatches: minMatches }
      });
      const res = unpackApiResponse(raw);
      if (res.ok && res.j && res.j.ok) {
        clubSt.draftDirty = false;
        clubToast(t(ctx, 'toast_saved'));
        await loadClubLeague(clubSt.month);
      } else {
        clubToast(formatApiError(ctx, raw));
      }
    } catch (e) {
      clubToast(t(ctx, 'err_NETWORK'));
    } finally {
      clubSt.busy = false;
      renderClub();
    }
  }

  async function executeCloseMonth(reason) {
    const ctx = clubSt.ctx;
    if (!ctx || ctx.role !== 'owner' || clubSt.busy) return;
    if (clubSt.closed && !String(reason || '').trim()) {
      clubToast(t(ctx, 'modal_need_reason'));
      return;
    }

    clubSt.busy = true;
    renderClub();
    try {
      const payload = { action: 'close', month: clubSt.month };
      if (reason && String(reason).trim()) payload.reason = String(reason).trim();
      const raw = await ctx.api(CLUB_API_PATH, payload);
      const res = unpackApiResponse(raw);
      if (res.ok && res.j && res.j.ok) {
        clubSt.modal = null;
        clubToast(tf(ctx, 'toast_closed', { month: fmtMonthDisplay(clubSt.month, curLang(ctx)) }));
        await loadClubLeague(clubSt.month);
      } else {
        clubToast(formatApiError(ctx, raw));
      }
    } catch (e) {
      clubToast(t(ctx, 'err_NETWORK'));
    } finally {
      clubSt.busy = false;
      renderClub();
    }
  }

  function buildShareTableText() {
    const ctx = clubSt.ctx;
    const lg = curLang(ctx);
    const clubName = (ctx && ctx.clubName) ? ctx.clubName : 'BadminPass';
    const lines = [
      tf(ctx, 'share_hdr', { month: fmtMonthDisplay(clubSt.month, lg), club: clubName }) +
        (clubSt.closed ? t(ctx, 'share_closed_tag') : ''),
      tf(ctx, 'rule_summary', {
        w: clubSt.rules.win,
        l: clubSt.rules.loss,
        m: clubSt.rules.minMatches
      }),
      '────────────────────'
    ];

    let sepDone = false;
    for (let i = 0; i < clubSt.table.length; i++) {
      const row = clubSt.table[i];
      if (!row.qualified && !sepDone && clubSt.rules.minMatches > 0) {
        sepDone = true;
        lines.push(tf(ctx, 'share_unqual_hdr', { m: clubSt.rules.minMatches }));
      }
      const rk = clubSt.closed && row.qualified && row.rank <= 3
        ? rankDisplay(row, true)
        : (row.rank + '.');
      lines.push(tf(ctx, 'share_line', {
        rank: rk,
        name: row.name,
        pts: row.points,
        w: row.won,
        l: row.lost,
        diff: fmtDiff(row.diff)
      }));
    }
    return lines.join('\n');
  }

  function handleShareClubTable() {
    const ctx = clubSt.ctx;
    if (!ctx) return;
    const text = buildShareTableText();
    if (typeof ctx.share === 'function') {
      ctx.share(text);
    } else {
      copyText(text, function () {
        clubToast(t(ctx, 'toast_copied'));
      });
    }
  }

  function renderClubModal() {
    const ctx = clubSt.ctx;
    const m = clubSt.modal;
    if (!m || !ctx) return '';
    const lg = curLang(ctx);
    const mDisp = fmtMonthDisplay(clubSt.month, lg);
    const isRe = m.reclose;

    return '<div class="bpl-modal-bg" data-bpl-bg="1">' +
      '<div class="bpl-modal" role="dialog" aria-modal="true">' +
        '<div style="font-size:17px;font-weight:800;margin-bottom:6px">' +
          esc(tf(ctx, isRe ? 'modal_reclose_title' : 'modal_close_title', { month: mDisp })) +
        '</div>' +
        '<p class="bpl-mut" style="margin:0 0 10px">' +
          esc(tf(ctx, isRe ? 'modal_reclose_desc' : 'modal_close_desc', { month: mDisp })) +
        '</p>' +
        (isRe
          ? '<label style="display:block;font-size:13.5px;font-weight:700;margin-bottom:4px" for="bpl-reclose-reason">' + esc(t(ctx, 'modal_reason_lbl')) + '</label>' +
            '<input type="text" id="bpl-reclose-reason" class="bpl-inp left" maxlength="200" placeholder="' + esc(t(ctx, 'modal_reason_ph')) + '" value="' + esc(m.reason || '') + '">'
          : ''
        ) +
        '<div class="bpl-row" style="justify-content:flex-end;margin-top:14px">' +
          '<button type="button" class="bpl-btn neu" data-bpl-modal="cancel"' + (clubSt.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'modal_cancel')) + '</button>' +
          '<button type="button" class="bpl-btn" data-bpl-modal="confirm"' + (clubSt.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, clubSt.busy ? 'closing' : 'modal_confirm')) +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderClub() {
    const el = clubSt.el;
    const ctx = clubSt.ctx;
    if (!el || !ctx) return;

    ensureStyles();

    if (ctx.role !== 'owner' && ctx.role !== 'operator') {
      el.innerHTML =
        '<div class="bpl-card">' +
          '<div class="bpl-ttl">' + esc(t(ctx, 'club_title')) + '</div>' +
          '<p class="bpl-mut" style="margin-top:6px">' + esc(t(ctx, 'need_login')) + '</p>' +
        '</div>';
      return;
    }

    const lg = curLang(ctx);
    const isOwner = ctx.role === 'owner';
    const months12 = buildLast12Months(clubSt.currentMonth);
    const closedSet = new Set(clubSt.closedMonths);
    const isPastMonth = clubSt.month < clubSt.currentMonth;

    let bodyHtml = '';
    if (clubSt.loading && !clubSt.loaded) {
      bodyHtml = '<p class="bpl-mut">' + esc(t(ctx, 'loading')) + '</p>';
    } else if (clubSt.error && !clubSt.loaded) {
      bodyHtml =
        '<div class="bpl-box err">' +
          '<div class="bpl-between">' +
            '<span>' + esc(clubSt.error) + '</span>' +
            '<button type="button" class="bpl-btn neu" data-bpl="refresh">' + esc(t(ctx, 'retry')) + '</button>' +
          '</div>' +
        '</div>';
    } else {
      // Khối cấu hình bật/tắt + 3 ô luật (chủ CLB chỉnh được; operator xem chỉ đọc)
      const rulesBox = isOwner
        ? '<div class="bpl-box">' +
            '<label class="bpl-toggle">' +
              '<input type="checkbox" id="bpl-on-chk"' + (clubSt.draftOn ? ' checked' : '') + '>' +
              '<span>' + esc(t(ctx, 'on_label')) + '</span>' +
            '</label>' +
            '<div class="bpl-rules-grid">' +
              '<div class="bpl-field">' +
                '<label for="bpl-r-win">' + esc(t(ctx, 'rule_win')) + '</label>' +
                '<input type="number" id="bpl-r-win" class="bpl-inp" inputmode="numeric" min="1" max="5" value="' + esc(String(clubSt.draftRules.win)) + '">' +
              '</div>' +
              '<div class="bpl-field">' +
                '<label for="bpl-r-loss">' + esc(t(ctx, 'rule_loss')) + '</label>' +
                '<input type="number" id="bpl-r-loss" class="bpl-inp" inputmode="numeric" min="0" max="2" value="' + esc(String(clubSt.draftRules.loss)) + '">' +
              '</div>' +
              '<div class="bpl-field">' +
                '<label for="bpl-r-min">' + esc(t(ctx, 'rule_min')) + '</label>' +
                '<input type="number" id="bpl-r-min" class="bpl-inp" inputmode="numeric" min="0" max="40" value="' + esc(String(clubSt.draftRules.minMatches)) + '">' +
              '</div>' +
            '</div>' +
            '<button type="button" class="bpl-btn big" style="margin-top:10px" data-bpl="save-rules"' + (clubSt.busy ? ' disabled' : '') + '>' +
              esc(t(ctx, clubSt.busy ? 'saving' : 'btn_save_rules')) +
            '</button>' +
          '</div>'
        : '<div class="bpl-box">' +
            '<div style="font-weight:700">' + esc(tf(ctx, 'rule_summary', {
              w: clubSt.rules.win, l: clubSt.rules.loss, m: clubSt.rules.minMatches
            })) + '</div>' +
            '<div class="bpl-mut" style="margin:2px 0 0">' + esc(t(ctx, 'on_owner_only')) + '</div>' +
          '</div>';

      // Bộ chọn tháng (tháng này + 11 tháng trước)
      const monthOptions = months12.map(function (m) {
        const tag = closedSet.has(m) ? t(ctx, 'month_tag_closed') : '';
        return '<option value="' + esc(m) + '"' + (m === clubSt.month ? ' selected' : '') + '>' +
          esc(fmtMonthDisplay(m, lg) + tag) +
        '</option>';
      }).join('');

      const monthBar =
        '<div class="bpl-between" style="margin-top:10px">' +
          '<div class="bpl-row">' +
            '<label for="bpl-month-sel" style="font-weight:700;font-size:14px">' + esc(t(ctx, 'month_lbl')) + '</label>' +
            '<select id="bpl-month-sel" class="bpl-sel">' + monthOptions + '</select>' +
          '</div>' +
          '<span class="bpl-pill ' + (clubSt.closed ? 'closed' : 'on') + '">' +
            esc(t(ctx, clubSt.closed ? 'status_closed' : 'status_live')) +
          '</span>' +
        '</div>';

      const tableHtml = renderStandingsTableHtml(ctx, clubSt.table, {
        minMatches: clubSt.rules.minMatches,
        closed: clubSt.closed,
        month: fmtMonthDisplay(clubSt.month, lg)
      });

      const actBtns = [];
      if (isOwner && isPastMonth) {
        actBtns.push(
          '<button type="button" class="bpl-btn ' + (clubSt.closed ? 'sec' : '') + '" style="flex:1" data-bpl="ask-close"' + (clubSt.busy ? ' disabled' : '') + '>' +
            esc(clubSt.closed
              ? t(ctx, 'btn_reclose_month')
              : tf(ctx, 'btn_close_month', { month: fmtMonthDisplay(clubSt.month, lg) })) +
          '</button>'
        );
      }
      if (clubSt.table.length > 0) {
        actBtns.push(
          '<button type="button" class="bpl-btn sec" style="flex:1" data-bpl="share">' +
            esc(t(ctx, 'btn_share')) +
          '</button>'
        );
      }

      bodyHtml = rulesBox + monthBar + tableHtml +
        (actBtns.length ? '<div class="bpl-row" style="margin-top:10px">' + actBtns.join('') + '</div>' : '');
    }

    el.innerHTML =
      '<div class="bpl-card">' +
        '<div class="bpl-head">' +
          '<div class="bpl-ttl">' +
            '<span>' + esc(t(ctx, 'club_title')) + '</span>' +
            (clubSt.loaded
              ? '<span class="bpl-pill ' + (clubSt.on ? 'on' : '') + '">' + esc(t(ctx, clubSt.on ? 'status_on' : 'status_off')) + '</span>'
              : ''
            ) +
          '</div>' +
          '<button type="button" class="bpl-btn neu" data-bpl="refresh"' + (clubSt.loading ? ' disabled' : '') + '>' +
            esc(t(ctx, clubSt.loading ? 'loading' : 'refresh')) +
          '</button>' +
        '</div>' +
        '<p class="bpl-mut">' + esc(t(ctx, 'club_sub')) + '</p>' +
        bodyHtml +
      '</div>' +
      renderClubModal();

    bindClubEvents();
  }

  function bindClubEvents() {
    const el = clubSt.el;
    if (!el) return;

    if (!clubSt.escBound && typeof document !== 'undefined') {
      clubSt.escBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev && ev.key === 'Escape' && clubSt.modal && !clubSt.busy) {
          clubSt.modal = null;
          renderClub();
        }
      });
    }

    const onChk = el.querySelector('#bpl-on-chk');
    if (onChk) {
      onChk.addEventListener('change', function () {
        clubSt.draftOn = Boolean(this.checked);
        clubSt.draftDirty = true;
      });
    }

    const bindRuleInput = function (id, key) {
      const inp = el.querySelector(id);
      if (!inp) return;
      inp.addEventListener('input', function () {
        clubSt.draftRules[key] = this.value;
        clubSt.draftDirty = true;
      });
    };
    bindRuleInput('#bpl-r-win', 'win');
    bindRuleInput('#bpl-r-loss', 'loss');
    bindRuleInput('#bpl-r-min', 'minMatches');

    const monthSel = el.querySelector('#bpl-month-sel');
    if (monthSel) {
      monthSel.addEventListener('change', function () {
        clubSt.month = this.value;
        loadClubLeague(clubSt.month);
      });
    }

    el.querySelectorAll('[data-bpl]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const act = this.getAttribute('data-bpl');
        if (act === 'refresh') loadClubLeague(clubSt.month);
        else if (act === 'save-rules') saveClubSettings();
        else if (act === 'ask-close') {
          clubSt.modal = { reclose: clubSt.closed, reason: '' };
          renderClub();
        } else if (act === 'share') handleShareClubTable();
      });
    });

    const bg = el.querySelector('[data-bpl-bg]');
    if (bg) {
      bg.addEventListener('click', function (ev) {
        if (ev.target === bg && !clubSt.busy) {
          clubSt.modal = null;
          renderClub();
        }
      });
    }

    el.querySelectorAll('[data-bpl-modal]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const cmd = this.getAttribute('data-bpl-modal');
        if (cmd === 'cancel' && !clubSt.busy) {
          clubSt.modal = null;
          renderClub();
        } else if (cmd === 'confirm') {
          const rInp = el.querySelector('#bpl-reclose-reason');
          executeCloseMonth(rInp ? rInp.value : '');
        }
      });
    });
  }

  function clubCard(el, ctx) {
    if (!el || !ctx) return;
    const nextScope = clubScopeKey(ctx);
    const changed = nextScope !== clubSt.scopeKey;

    clubSt.el = el;
    clubSt.ctx = ctx;

    if (changed) {
      clubSt.scopeKey = nextScope;
      clubSt.reqSeq++;
      clubSt.loaded = false;
      clubSt.loading = false;
      clubSt.busy = false;
      clubSt.error = '';
      clubSt.draftDirty = false;
      clubSt.modal = null;
      clubSt.month = localCurrentMonth();
      clubSt.currentMonth = clubSt.month;
      renderClub();
      if (ctx.role === 'owner' || ctx.role === 'operator') {
        loadClubLeague(clubSt.month);
      }
    } else {
      renderClub();
    }
  }

  /* ==========================================================================
   * 2) BPLeague.playerCard(el, ctx) — TRANG TÀI KHOẢN VĐV
   * ========================================================================== */
  const plSt = {
    el: null,
    ctx: null,
    loaded: false,
    loading: false,
    error: '',
    clubs: [],
    tabByClub: Object.create(null), // clubId -> 'current' | 'previous'
    reqSeq: 0
  };

  async function loadPlayerLeague() {
    const ctx = plSt.ctx;
    if (!ctx || typeof ctx.call !== 'function') return;

    const seq = ++plSt.reqSeq;
    plSt.loading = true;
    plSt.error = '';
    renderPlayer();

    try {
      const raw = await ctx.call(PLAYER_API_PATH, { action: 'list' });
      if (seq !== plSt.reqSeq) return;
      const res = unpackApiResponse(raw);
      if (res.ok && res.j && res.j.ok) {
        plSt.clubs = Array.isArray(res.j.clubs) ? res.j.clubs : [];
        plSt.loaded = true;
      } else {
        plSt.error = formatApiError(ctx, raw);
      }
    } catch (e) {
      if (seq !== plSt.reqSeq) return;
      plSt.error = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === plSt.reqSeq) {
        plSt.loading = false;
        renderPlayer();
      }
    }
  }

  function compactTop10PlusMine(fullTable) {
    const top10 = fullTable.slice(0, 10);
    const mineOutside = fullTable.find(function (r, idx) { return idx >= 10 && r.mine; });
    if (!mineOutside) return top10;
    const out = top10.slice();
    if (mineOutside.rank > 11) out.push({ _gap: true });
    out.push(mineOutside);
    return out;
  }

  function renderPlayer() {
    const el = plSt.el;
    const ctx = plSt.ctx;
    if (!el || !ctx) return;

    ensureStyles();
    const lg = curLang(ctx);

    let bodyHtml = '';
    if (plSt.loading && !plSt.loaded) {
      bodyHtml = '<p class="bpl-mut">' + esc(t(ctx, 'loading')) + '</p>';
    } else if (plSt.error && !plSt.loaded) {
      bodyHtml =
        '<div class="bpl-box err">' +
          '<div class="bpl-between">' +
            '<span>' + esc(plSt.error) + '</span>' +
            '<button type="button" class="bpl-btn neu" data-bpl-p="refresh">' + esc(t(ctx, 'retry')) + '</button>' +
          '</div>' +
        '</div>';
    } else if (!plSt.clubs.length) {
      bodyHtml = '<p class="bpl-mut">' + esc(t(ctx, 'player_empty')) + '</p>';
    } else {
      bodyHtml = plSt.clubs.map(function (c) {
        const activeTab = plSt.tabByClub[c.clubId] === 'previous' ? 'previous' : 'current';
        const pack = (activeTab === 'previous') ? c.previous : c.current;
        const mDisp = fmtMonthDisplay(pack.month, lg);
        const rules = pack.rules || c.rules || { win: 3, loss: 1, minMatches: 8 };

        let myLine = '';
        if (pack.myRank !== null && pack.myRank !== undefined) {
          myLine = pack.needMatches > 0
            ? tf(ctx, 'player_rank_need', { rank: pack.myRank, total: pack.totalPlayers, need: pack.needMatches })
            : tf(ctx, 'player_rank_qual', { rank: pack.myRank, total: pack.totalPlayers });
        } else {
          myLine = tf(ctx, 'player_not_played', { need: pack.needMatches });
        }

        const displayRows = compactTop10PlusMine(pack.table || []);
        const tblHtml = renderStandingsTableHtml(ctx, displayRows, {
          minMatches: rules.minMatches,
          closed: pack.closed,
          month: mDisp,
          compact: true
        });

        return '<div class="bpl-club-sec">' +
          '<div class="bpl-between">' +
            '<b style="font-size:16px">🏟️ ' + esc(c.clubName) + '</b>' +
            '<span class="bpl-pill ' + (pack.closed ? 'closed' : 'on') + '">' +
              esc(t(ctx, pack.closed ? 'status_closed' : 'status_live')) +
            '</span>' +
          '</div>' +
          '<div class="bpl-row" style="margin-top:8px">' +
            '<button type="button" class="bpl-btn neu' + (activeTab === 'current' ? ' on' : '') + '" style="flex:1" data-bpl-ptab="current" data-cid="' + esc(c.clubId) + '">' +
              esc(t(ctx, 'month_this') + ' (' + fmtMonthDisplay(c.current.month, lg) + ')') +
            '</button>' +
            '<button type="button" class="bpl-btn neu' + (activeTab === 'previous' ? ' on' : '') + '" style="flex:1" data-bpl-ptab="previous" data-cid="' + esc(c.clubId) + '">' +
              esc(t(ctx, 'month_prev') + ' (' + fmtMonthDisplay(c.previous.month, lg) + ')') +
            '</button>' +
          '</div>' +
          '<div class="bpl-box ok" style="font-weight:700;font-size:14.5px">' + esc(myLine) + '</div>' +
          tblHtml +
        '</div>';
      }).join('');
    }

    el.innerHTML =
      '<div class="bpl-card">' +
        '<div class="bpl-head">' +
          '<div class="bpl-ttl">' + esc(t(ctx, 'player_title')) + '</div>' +
          '<button type="button" class="bpl-btn neu" data-bpl-p="refresh"' + (plSt.loading ? ' disabled' : '') + '>' +
            esc(t(ctx, plSt.loading ? 'loading' : 'refresh')) +
          '</button>' +
        '</div>' +
        bodyHtml +
      '</div>';

    const refBtn = el.querySelector('[data-bpl-p="refresh"]');
    if (refBtn) {
      refBtn.addEventListener('click', function () {
        loadPlayerLeague();
      });
    }

    el.querySelectorAll('[data-bpl-ptab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const cid = this.getAttribute('data-cid');
        const tb = this.getAttribute('data-bpl-ptab');
        if (cid) {
          plSt.tabByClub[cid] = tb;
          renderPlayer();
        }
      });
    });
  }

  function playerCard(el, ctx) {
    if (!el || !ctx) return;
    const needFetch = !plSt.loaded || ctx.force === true;
    plSt.el = el;
    plSt.ctx = ctx;

    if (needFetch) {
      loadPlayerLeague();
    } else {
      renderPlayer();
    }
  }

  function reset() {
    clubSt.scopeKey = '';
    clubSt.loaded = false;
    clubSt.modal = null;
    plSt.loaded = false;
    plSt.clubs = [];
  }

  return Object.freeze({
    T: T,
    clubCard: clubCard,
    playerCard: playerCard,
    reset: reset
  });
}));