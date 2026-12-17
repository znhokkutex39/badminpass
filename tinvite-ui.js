/**
 * BadminPass — Module giao diện Lời mời giải đấu của CLB (window.BPTourInvite)
 * - UMD thuần ES2018 (window.BPTourInvite trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - BPTourInvite.playerCard(el, ctx) : gắn vào trang Tài khoản VĐV, trả Promise<số lời mời chưa trả lời>.
 * - BPTourInvite.ownerCard(el, ctx)  : gắn vào trang Tổ chức giải (giai-btc.html).
 * - Dùng biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win / --ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPTourInvite = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-tinvite-css';
  const PLAYER_API_PATH = '/api/player/tour-invites';
  const OWNER_API_PATH = '/api/tour/club';

  /* ==========================================================================
   * BẢNG NGÔN NGỮ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t() / tf()
   * ========================================================================== */
  const T = {
    vi: {
      // Trang Tài khoản VĐV (playerCard)
      pl_title: '🏆 Lời mời giải đấu',
      pl_refresh: '↻ Làm mới',
      pl_loading: 'Đang tải lời mời giải đấu…',
      pl_retry: 'Thử lại',
      pl_empty: 'Bạn chưa có lời mời giải đấu nào từ CLB.',
      pl_pending_badge: '{n} chưa trả lời',
      pl_club_lbl: 'CLB mời: {club}',
      pl_btn_join: '✅ Tham gia',
      pl_btn_decline: 'Không tham gia',
      pl_btn_change: 'Đổi ý',
      pl_btn_open_reg: '📝 Mở trang đăng ký nội dung',
      pl_st_pending: 'Chưa trả lời',
      pl_st_join: '✅ Bạn đã chọn tham gia',
      pl_st_decline: 'Không tham gia',
      pl_reg_closed_note: 'Giải đã đóng đăng ký.',
      pl_draft_note: 'Giải đang chuẩn bị mở đăng ký.',
      pl_answering: 'Đang gửi…',
      pl_declined_ok: 'Đã ghi nhận: Không tham gia.',
      pl_joined_ok: 'Đã ghi nhận tham gia! Đang mở trang đăng ký nội dung…',

      // Trang Tổ chức giải (ownerCard)
      ow_title: '🏟️ Gắn giải với CLB & Mời thành viên',
      ow_sub: 'Gắn giải với CLB bạn quản lý để mời nhanh các thành viên đã nối tài khoản và đăng thông báo lên bảng tin CLB.',
      ow_loading: 'Đang tải trạng thái CLB…',
      ow_retry: 'Thử lại',
      ow_refresh: '↻ Làm mới',
      ow_no_clubs: 'Bạn chưa quản lý CLB nào (chủ CLB hoặc người điều hành).',
      ow_select_lbl: 'Chọn CLB quản lý',
      ow_select_none: '— Chọn một CLB —',
      ow_btn_attach: '🔗 Gắn CLB',
      ow_btn_detach: 'Gỡ gắn CLB',
      ow_attached_badge: 'Đã gắn: {club}',
      ow_btn_invite: '📣 Mời thành viên CLB',
      ow_inviting: 'Đang gửi lời mời…',
      ow_attached_ok: 'Đã gắn giải với CLB.',
      ow_detached_ok: 'Đã gỡ gắn CLB khỏi giải.',
      ow_invited_ok: 'Đã gửi lời mời tới {invited} thành viên mới (tổng {total}).',
      ow_invited_none: 'Tất cả {total} thành viên đã nối tài khoản đều đã nhận lời mời trước đó.',

      ow_stat_join: 'Tham gia',
      ow_stat_decline: 'Không',
      ow_stat_pending: 'Chưa trả lời',
      ow_filter_all: 'Tất cả',
      ow_list_empty: 'Chưa có thành viên nào được mời.',
      ow_filter_empty: 'Không có ai trong mục này.',
      ow_st_join: 'Tham gia',
      ow_st_decline: 'Không tham gia',
      ow_st_pending: 'Chưa trả lời',

      err_CLOSED: 'Giải đã đóng đăng ký, không thể đổi câu trả lời.',
      err_TOO_MANY: 'Bạn đã gửi lời mời tối đa 3 lần cho giải này trong hôm nay.',
      err_NO_CLUB: 'Hãy gắn giải với một CLB trước khi mời thành viên.',
      err_NOT_OWNER: 'Chỉ người tạo giải mới được thực hiện thao tác này.',
      err_NOT_CLUB_STAFF: 'Bạn cần là chủ CLB hoặc người điều hành của CLB này.',
      err_NOT_FOUND: 'Không tìm thấy giải đấu hoặc lời mời.',
      err_NETWORK: 'Không kết nối được máy chủ. Vui lòng thử lại.',
      err_GENERIC: 'Có lỗi xảy ra ({code}). Vui lòng thử lại.'
    },
    en: {
      pl_title: '🏆 Tournament invitations',
      pl_refresh: '↻ Refresh',
      pl_loading: 'Loading invitations…',
      pl_retry: 'Try again',
      pl_empty: 'You have no club tournament invitations yet.',
      pl_pending_badge: '{n} pending',
      pl_club_lbl: 'Invited by: {club}',
      pl_btn_join: '✅ Join',
      pl_btn_decline: 'Decline',
      pl_btn_change: 'Change answer',
      pl_btn_open_reg: '📝 Open event registration',
      pl_st_pending: 'Pending',
      pl_st_join: '✅ You chose to join',
      pl_st_decline: 'Declined',
      pl_reg_closed_note: 'Registration is closed.',
      pl_draft_note: 'Registration is opening soon.',
      pl_answering: 'Sending…',
      pl_declined_ok: 'Saved: Declined.',
      pl_joined_ok: 'Saved! Opening event registration…',

      ow_title: '🏟️ Link Club & Invite Members',
      ow_sub: 'Attach this tournament to a club you manage to invite linked members and post a notice to the club board.',
      ow_loading: 'Loading club invite status…',
      ow_retry: 'Try again',
      ow_refresh: '↻ Refresh',
      ow_no_clubs: 'You do not manage any clubs yet (owner or operator).',
      ow_select_lbl: 'Select your club',
      ow_select_none: '— Select a club —',
      ow_btn_attach: '🔗 Attach club',
      ow_btn_detach: 'Detach club',
      ow_attached_badge: 'Attached: {club}',
      ow_btn_invite: '📣 Invite club members',
      ow_inviting: 'Sending invites…',
      ow_attached_ok: 'Club attached to tournament.',
      ow_detached_ok: 'Club detached from tournament.',
      ow_invited_ok: 'Invited {invited} new members ({total} total).',
      ow_invited_none: 'All {total} linked members were already invited.',

      ow_stat_join: 'Joining',
      ow_stat_decline: 'Declined',
      ow_stat_pending: 'Pending',
      ow_filter_all: 'All',
      ow_list_empty: 'No members invited yet.',
      ow_filter_empty: 'No members in this filter.',
      ow_st_join: 'Joining',
      ow_st_decline: 'Declined',
      ow_st_pending: 'Pending',

      err_CLOSED: 'Registration is closed; you can no longer change your response.',
      err_TOO_MANY: 'You have reached the limit of 3 invite broadcasts today for this tournament.',
      err_NO_CLUB: 'Please attach a club before inviting members.',
      err_NOT_OWNER: 'Only the tournament creator can perform this action.',
      err_NOT_CLUB_STAFF: 'You must be an owner or operator of this club.',
      err_NOT_FOUND: 'Tournament or invitation not found.',
      err_NETWORK: 'Could not reach the server. Please try again.',
      err_GENERIC: 'Something went wrong ({code}). Please try again.'
    },
    ja: {
      pl_title: '🏆 大会への招待',
      pl_refresh: '↻ 更新',
      pl_loading: '大会の招待を読み込み中…',
      pl_retry: '再試行',
      pl_empty: 'サークルからの大会招待はまだありません。',
      pl_pending_badge: '未回答 {n}件',
      pl_club_lbl: '招待元サークル：{club}',
      pl_btn_join: '✅ 参加する',
      pl_btn_decline: '参加しない',
      pl_btn_change: '回答を変更',
      pl_btn_open_reg: '📝 種目エントリーページを開く',
      pl_st_pending: '未回答',
      pl_st_join: '✅ 参加予定',
      pl_st_decline: '不参加',
      pl_reg_closed_note: '受付は終了しました。',
      pl_draft_note: 'まもなく受付開始です。',
      pl_answering: '送信中…',
      pl_declined_ok: '不参加として回答しました。',
      pl_joined_ok: '参加を登録しました。エントリーページを開きます…',

      ow_title: '🏟️ サークル連携・メンバー招待',
      ow_sub: '管理しているサークルを紐づけると、アカウント連携済みメンバーへ一括招待とお知らせ投稿ができます。',
      ow_loading: '招待状況を読み込み中…',
      ow_retry: '再試行',
      ow_refresh: '↻ 更新',
      ow_no_clubs: '管理しているサークル（管理者・運営者）がありません。',
      ow_select_lbl: 'サークルを選択',
      ow_select_none: '— サークルを選択 —',
      ow_btn_attach: '🔗 紐づける',
      ow_btn_detach: '紐づけ解除',
      ow_attached_badge: '連携中：{club}',
      ow_btn_invite: '📣 サークルメンバーを招待',
      ow_inviting: '招待を送信中…',
      ow_attached_ok: 'サークルを紐づけました。',
      ow_detached_ok: 'サークルの紐づけを解除しました。',
      ow_invited_ok: '新しく{invited}名に招待を送りました（合計{total}名）。',
      ow_invited_none: '連携済みメンバー{total}名は全員すでに招待済みです。',

      ow_stat_join: '参加',
      ow_stat_decline: '不参加',
      ow_stat_pending: '未回答',
      ow_filter_all: 'すべて',
      ow_list_empty: 'まだメンバーは招待されていません。',
      ow_filter_empty: '該当するメンバーはいません。',
      ow_st_join: '参加',
      ow_st_decline: '不参加',
      ow_st_pending: '未回答',

      err_CLOSED: '受付が終了しているため回答を変更できません。',
      err_TOO_MANY: 'この大会の招待送信は本日3回の上限に達しました。',
      err_NO_CLUB: '招待する前にサークルを紐づけてください。',
      err_NOT_OWNER: '大会作成者のみ実行できます。',
      err_NOT_CLUB_STAFF: 'このサークルの管理者・運営者のみ操作できます。',
      err_NOT_FOUND: '大会または招待が見つかりません。',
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

  function formatDay(day, lang) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
    if (!m) return String(day || '');
    if (lang === 'ja') return m[1] + '/' + m[2] + '/' + m[3];
    return m[3] + '/' + m[2] + '/' + m[1];
  }

  function formatTime(ms, lang) {
    if (!ms) return '';
    try {
      const loc = lang === 'ja' ? 'ja-JP' : (lang === 'en' ? 'en-GB' : 'vi-VN');
      return new Date(Number(ms)).toLocaleString(loc, {
        day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
      });
    } catch (e) {
      return '';
    }
  }

  function unpackRes(res) {
    if (!res) return { ok: false, status: 0, j: { ok: false, code: 'NETWORK' } };
    const j = res.j || res.json || {};
    const status = typeof res.status === 'number' ? res.status : (res.ok ? 200 : 0);
    const ok = typeof res.ok === 'boolean' ? res.ok : (status >= 200 && status < 300);
    return { ok: ok, status: status, j: j };
  }

  function formatErr(ctx, res) {
    const u = unpackRes(res);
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
      '.bpti-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpti-head{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px}' +
      '.bpti-ttl{font-size:17px;font-weight:800;margin:0;display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpti-mut{color:var(--mut,#5d7066);font-size:14px;margin:4px 0}' +
      '.bpti-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.bpti-between{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}' +
      '.bpti-hot{display:inline-block;padding:2px 9px;border-radius:999px;font-size:12.5px;font-weight:800;background:var(--dg,#c0392b);color:#fff}' +
      '.bpti-pill{display:inline-flex;align-items:center;padding:3px 9px;border-radius:999px;font-size:12.5px;font-weight:700;border:1px solid var(--bd,#d9e5dd);background:var(--bg,#f3f7f4);color:var(--mut,#5d7066)}' +
      '.bpti-pill.join{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a);color:var(--pri,#118a4a)}' +
      '.bpti-pill.pending{background:var(--warn-bg,#fef3c7);border-color:var(--warn,#d97706);color:var(--warn,#d97706)}' +
      '.bpti-pill.decline{background:var(--bg,#f3f7f4);border-color:var(--bd,#d9e5dd);color:var(--mut,#5d7066)}' +
      '.bpti-msg{border-radius:11px;padding:9px 12px;font-size:14px;font-weight:600;margin:8px 0}' +
      '.bpti-msg.ok{background:var(--win,var(--ok-bg,#e1f5e8));color:var(--pri,#118a4a);border:1px solid var(--pri,#118a4a)}' +
      '.bpti-msg.err{background:var(--warn-bg,#fef3c7);color:var(--dg,#c0392b);border:1px solid var(--dg,#c0392b)}' +
      '.bpti-inv{border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:12px;margin:10px 0;background:var(--bg,#f3f7f4)}' +
      '.bpti-inv.is-pending{border:1.5px solid var(--pri,#118a4a);background:var(--card,#fff)}' +
      '.bpti-inv.is-join{border-color:var(--pri,#118a4a);background:var(--win,var(--ok-bg,#e1f5e8))}' +
      '.bpti-inv-name{font-size:16px;font-weight:800;margin:0 0 4px;word-break:break-word}' +
      '.bpti-inv-meta{font-size:14px;color:var(--mut,#5d7066);margin:2px 0}' +
      '.bpti-acts2{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}' +
      '.bpti-btn{font:inherit;font-size:14.5px;font-weight:700;min-height:42px;padding:8px 12px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;text-decoration:none}' +
      '.bpti-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpti-btn.big{width:100%;min-height:46px;font-size:15.5px;border-radius:12px}' +
      '.bpti-btn.sec{background:var(--card,#fff);color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpti-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpti-btn.dg{background:transparent;color:var(--dg,#c0392b);border:1.5px solid var(--dg,#c0392b)}' +
      '.bpti-btn.on{background:var(--pri,#118a4a);border-color:var(--pri,#118a4a);color:#fff}' +
      '.bpti-sel{width:100%;font:inherit;font-size:15px;min-height:44px;padding:8px 10px;border-radius:10px;border:1px solid var(--bd,#d9e5dd);background:var(--bg,#f3f7f4);color:var(--tx,#14231a)}' +
      '.bpti-stats{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}' +
      '.bpti-stat{background:var(--bg,#f3f7f4);border:1px solid var(--bd,#d9e5dd);border-radius:12px;padding:9px 6px;text-align:center}' +
      '.bpti-stat.s-join{background:var(--win,var(--ok-bg,#e1f5e8));border-color:var(--pri,#118a4a)}' +
      '.bpti-stat.s-pend{background:var(--warn-bg,#fef3c7);border-color:var(--warn,#d97706)}' +
      '.bpti-stat b{display:block;font-size:20px;line-height:1.15}' +
      '.bpti-stat span{display:block;font-size:12.5px;color:var(--mut,#5d7066);margin-top:2px}' +
      '.bpti-list-row{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:9px 0;border-bottom:1px solid var(--bd,#d9e5dd)}' +
      '.bpti-list-row:last-child{border-bottom:0}' +
      '.bpti-filters{display:flex;gap:6px;flex-wrap:wrap;margin:8px 0}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * 1) BPTourInvite.playerCard(el, ctx) — TRANG TÀI KHOẢN VĐV
   *    Trả về Promise<number> = số lời mời chưa trả lời (status === 'pending').
   * ========================================================================== */
  const plSt = {
    el: null,
    ctx: null,
    loaded: false,
    loading: false,
    answeringTid: '',
    changingMap: Object.create(null), // tid -> true khi VĐV bấm "Đổi ý"
    invites: [],
    error: '',
    notice: '',
    reqSeq: 0
  };

  function countPendingInvites() {
    let n = 0;
    for (let i = 0; i < plSt.invites.length; i++) {
      if (plSt.invites[i] && plSt.invites[i].status === 'pending') n++;
    }
    return n;
  }

  async function loadPlayerInvites() {
    const ctx = plSt.ctx;
    if (!ctx || typeof ctx.call !== 'function') return countPendingInvites();

    const seq = ++plSt.reqSeq;
    plSt.loading = true;
    plSt.error = '';
    renderPlayer();

    try {
      const path = ctx.path || PLAYER_API_PATH;
      const raw = await ctx.call(path, { action: 'list' });
      if (seq !== plSt.reqSeq) return countPendingInvites();
      const res = unpackRes(raw);
      if (res.ok && res.j && res.j.ok) {
        plSt.invites = Array.isArray(res.j.invites) ? res.j.invites : [];
        plSt.loaded = true;
      } else {
        plSt.error = formatErr(ctx, raw);
      }
    } catch (e) {
      if (seq !== plSt.reqSeq) return countPendingInvites();
      plSt.error = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === plSt.reqSeq) {
        plSt.loading = false;
        renderPlayer();
        if (ctx && typeof ctx.onCount === 'function') {
          try { ctx.onCount(countPendingInvites()); } catch (e) {}
        }
      }
    }
    return countPendingInvites();
  }

  async function submitPlayerAnswer(tid, answer) {
    const ctx = plSt.ctx;
    if (!ctx || typeof ctx.call !== 'function' || plSt.answeringTid) return;

    plSt.answeringTid = tid;
    plSt.error = '';
    plSt.notice = '';
    renderPlayer();

    try {
      const path = ctx.path || PLAYER_API_PATH;
      const raw = await ctx.call(path, { action: 'answer', tid: tid, answer: answer });
      const res = unpackRes(raw);
      if (res.ok && res.j && res.j.ok) {
        delete plSt.changingMap[tid];
        plSt.answeringTid = '';
        await loadPlayerInvites();
        if (answer === 'join') {
          const joinUrl = res.j.joinUrl || '';
          plSt.notice = t(ctx, 'pl_joined_ok');
          renderPlayer();
          if (joinUrl) {
            if (typeof ctx.onNavigate === 'function') {
              ctx.onNavigate(joinUrl);
            } else if (typeof window !== 'undefined' && window.location) {
              window.location.href = joinUrl;
            }
          }
        } else {
          plSt.notice = t(ctx, 'pl_declined_ok');
          renderPlayer();
        }
        return;
      }
      plSt.error = formatErr(ctx, raw);
      if (res.status === 409) {
        await loadPlayerInvites();
      }
    } catch (e) {
      plSt.error = t(ctx, 'err_NETWORK');
    } finally {
      plSt.answeringTid = '';
      renderPlayer();
    }
  }

  function renderPlayer() {
    const el = plSt.el;
    const ctx = plSt.ctx;
    if (!el || !ctx) return;

    ensureStyles();
    const lg = curLang(ctx);
    const pendingCnt = countPendingInvites();

    let bodyHtml = '';
    if (plSt.loading && !plSt.loaded) {
      bodyHtml = '<p class="bpti-mut">' + esc(t(ctx, 'pl_loading')) + '</p>';
    } else {
      if (plSt.notice) {
        bodyHtml += '<div class="bpti-msg ok" role="status">' + esc(plSt.notice) + '</div>';
      }
      if (plSt.error) {
        bodyHtml +=
          '<div class="bpti-msg err" role="alert">' +
            '<div class="bpti-between">' +
              '<span>' + esc(plSt.error) + '</span>' +
              '<button type="button" class="bpti-btn neu" data-bpti-p="refresh">' + esc(t(ctx, 'pl_retry')) + '</button>' +
            '</div>' +
          '</div>';
      }

      if (!plSt.invites.length && !plSt.error) {
        bodyHtml += '<p class="bpti-mut">' + esc(t(ctx, 'pl_empty')) + '</p>';
      } else {
        bodyHtml += plSt.invites.map(function (inv) {
          const canAns = (inv.canAnswer !== undefined) ? Boolean(inv.canAnswer) : Boolean(inv.regOpen);
          const isChanging = Boolean(plSt.changingMap[inv.tid]);
          const showChoiceBtns = canAns && (inv.status === 'pending' || isChanging);
          const isBusy = plSt.answeringTid === inv.tid;
          const joinUrl = inv.joinUrl || ('https://app.badminpass.com/giai.html?t=' + encodeURIComponent(inv.token || ''));

          const metaParts = [];
          if (inv.date) metaParts.push('📅 ' + formatDay(inv.date, lg));
          if (inv.venue) metaParts.push('📍 ' + inv.venue);

          let footerHtml = '';
          if (showChoiceBtns) {
            footerHtml =
              '<div class="bpti-acts2">' +
                '<button type="button" class="bpti-btn" data-bpti-ans="join" data-tid="' + esc(inv.tid) + '"' + (plSt.answeringTid ? ' disabled' : '') + '>' +
                  esc(isBusy ? t(ctx, 'pl_answering') : t(ctx, 'pl_btn_join')) +
                '</button>' +
                '<button type="button" class="bpti-btn neu" data-bpti-ans="decline" data-tid="' + esc(inv.tid) + '"' + (plSt.answeringTid ? ' disabled' : '') + '>' +
                  esc(t(ctx, 'pl_btn_decline')) +
                '</button>' +
              '</div>';
          } else {
            const stKey = inv.status === 'join' ? 'pl_st_join' : (inv.status === 'decline' ? 'pl_st_decline' : 'pl_st_pending');
            footerHtml =
              '<div class="bpti-between" style="margin-top:10px">' +
                '<span class="bpti-pill ' + esc(inv.status) + '">' + esc(t(ctx, stKey)) + '</span>' +
                (canAns
                  ? '<button type="button" class="bpti-btn neu" data-bpti-change="' + esc(inv.tid) + '">' + esc(t(ctx, 'pl_btn_change')) + '</button>'
                  : '<span class="bpti-mut" style="margin:0;font-size:13px">' + esc(t(ctx, 'pl_reg_closed_note')) + '</span>'
                ) +
              '</div>';
            if (inv.status === 'join' && inv.regOpen) {
              footerHtml +=
                '<a class="bpti-btn sec big" style="margin-top:8px" href="' + esc(joinUrl) + '" data-bpti-open="' + esc(joinUrl) + '">' +
                  esc(t(ctx, 'pl_btn_open_reg')) +
                '</a>';
            }
          }

          const cardCls = 'bpti-inv' + (inv.status === 'pending' ? ' is-pending' : (inv.status === 'join' ? ' is-join' : ''));
          return '<div class="' + cardCls + '">' +
            '<div class="bpti-inv-name">🏆 ' + esc(inv.name || '?') + '</div>' +
            (metaParts.length ? '<div class="bpti-inv-meta">' + esc(metaParts.join(' · ')) + '</div>' : '') +
            '<div class="bpti-inv-meta">' + esc(tf(ctx, 'pl_club_lbl', { club: inv.clubName || '' })) + '</div>' +
            (!inv.regOpen && canAns ? '<div class="bpti-mut" style="font-size:13px">' + esc(t(ctx, 'pl_draft_note')) + '</div>' : '') +
            footerHtml +
          '</div>';
        }).join('');
      }
    }

    el.innerHTML =
      '<div class="bpti-card">' +
        '<div class="bpti-head">' +
          '<h2 class="bpti-ttl">' +
            '<span>' + esc(t(ctx, 'pl_title')) + '</span>' +
            (pendingCnt > 0 ? '<span class="bpti-hot">' + esc(tf(ctx, 'pl_pending_badge', { n: pendingCnt })) + '</span>' : '') +
          '</h2>' +
          '<button type="button" class="bpti-btn neu" data-bpti-p="refresh"' + (plSt.loading ? ' disabled' : '') + '>' +
            esc(t(ctx, plSt.loading ? 'pl_loading' : 'pl_refresh')) +
          '</button>' +
        '</div>' +
        bodyHtml +
      '</div>';

    bindPlayerEvents();
  }

  function bindPlayerEvents() {
    const el = plSt.el;
    const ctx = plSt.ctx;
    if (!el || !ctx) return;

    el.querySelectorAll('[data-bpti-p="refresh"]').forEach(function (b) {
      b.addEventListener('click', function () {
        plSt.notice = '';
        loadPlayerInvites();
      });
    });

    el.querySelectorAll('[data-bpti-ans]').forEach(function (b) {
      b.addEventListener('click', function () {
        const ans = this.getAttribute('data-bpti-ans');
        const tid = this.getAttribute('data-tid');
        if (tid && ans) submitPlayerAnswer(tid, ans);
      });
    });

    el.querySelectorAll('[data-bpti-change]').forEach(function (b) {
      b.addEventListener('click', function () {
        const tid = this.getAttribute('data-bpti-change');
        if (tid) {
          plSt.changingMap[tid] = true;
          renderPlayer();
        }
      });
    });

    if (typeof ctx.onNavigate === 'function') {
      el.querySelectorAll('[data-bpti-open]').forEach(function (a) {
        a.addEventListener('click', function (ev) {
          ev.preventDefault();
          ctx.onNavigate(this.getAttribute('data-bpti-open'));
        });
      });
    }
  }

  function playerCard(el, ctx) {
    if (!el || !ctx) return Promise.resolve(0);
    const needFetch = !plSt.loaded || ctx.force === true;
    plSt.el = el;
    plSt.ctx = ctx;

    if (needFetch) {
      return loadPlayerInvites();
    }
    renderPlayer();
    return Promise.resolve(countPendingInvites());
  }

  /* ==========================================================================
   * 2) BPTourInvite.ownerCard(el, ctx) — TRANG TỔ CHỨC GIẢI (giai-btc.html)
   * ========================================================================== */
  const owSt = {
    el: null,
    ctx: null,
    tid: '',
    loading: false,
    loaded: false,
    busy: false,
    error: '',
    notice: '',
    attachedClubId: null,
    attachedClubName: null,
    selectedClubId: '',
    join: 0,
    decline: 0,
    pending: 0,
    list: [],
    filter: 'all', // 'all' | 'join' | 'pending' | 'decline'
    reqSeq: 0
  };

  function ownerNotify(msg) {
    if (owSt.ctx && typeof owSt.ctx.toast === 'function') {
      owSt.ctx.toast(msg);
    }
  }

  async function loadOwnerStatus() {
    const ctx = owSt.ctx;
    if (!ctx || typeof ctx.api !== 'function' || !ctx.tid) return;

    const seq = ++owSt.reqSeq;
    const path = ctx.path || OWNER_API_PATH;
    owSt.loading = true;
    owSt.error = '';
    renderOwner();

    try {
      const raw = await ctx.api(path, { action: 'status', tid: ctx.tid });
      if (seq !== owSt.reqSeq) return;
      const res = unpackRes(raw);
      if (res.ok && res.j && res.j.ok) {
        owSt.attachedClubId = res.j.clubId || null;
        owSt.attachedClubName = res.j.clubName || null;
        if (owSt.attachedClubId) {
          owSt.selectedClubId = owSt.attachedClubId;
        } else if (!owSt.selectedClubId && Array.isArray(ctx.clubs) && ctx.clubs.length === 1) {
          owSt.selectedClubId = ctx.clubs[0].clubId;
        }
        owSt.join = Number(res.j.join) || 0;
        owSt.decline = Number(res.j.decline) || 0;
        owSt.pending = Number(res.j.pending) || 0;
        owSt.list = Array.isArray(res.j.list) ? res.j.list : [];
        owSt.loaded = true;
      } else {
        owSt.error = formatErr(ctx, raw);
      }
    } catch (e) {
      if (seq !== owSt.reqSeq) return;
      owSt.error = t(ctx, 'err_NETWORK');
    } finally {
      if (seq === owSt.reqSeq) {
        owSt.loading = false;
        renderOwner();
      }
    }
  }

  async function ownerAttach(clubId) {
    const ctx = owSt.ctx;
    if (!ctx || owSt.busy || !clubId) return;
    const path = ctx.path || OWNER_API_PATH;

    owSt.busy = true;
    owSt.error = '';
    owSt.notice = '';
    renderOwner();

    try {
      const raw = await ctx.api(path, { action: 'attach', tid: ctx.tid, clubId: clubId });
      const res = unpackRes(raw);
      if (res.ok && res.j && res.j.ok) {
        owSt.notice = t(ctx, 'ow_attached_ok');
        ownerNotify(owSt.notice);
        await loadOwnerStatus();
      } else {
        owSt.error = formatErr(ctx, raw);
      }
    } catch (e) {
      owSt.error = t(ctx, 'err_NETWORK');
    } finally {
      owSt.busy = false;
      renderOwner();
    }
  }

  async function ownerDetach() {
    const ctx = owSt.ctx;
    if (!ctx || owSt.busy) return;
    const path = ctx.path || OWNER_API_PATH;

    owSt.busy = true;
    owSt.error = '';
    owSt.notice = '';
    renderOwner();

    try {
      const raw = await ctx.api(path, { action: 'detach', tid: ctx.tid });
      const res = unpackRes(raw);
      if (res.ok && res.j && res.j.ok) {
        owSt.attachedClubId = null;
        owSt.attachedClubName = null;
        owSt.notice = t(ctx, 'ow_detached_ok');
        ownerNotify(owSt.notice);
        await loadOwnerStatus();
      } else {
        owSt.error = formatErr(ctx, raw);
      }
    } catch (e) {
      owSt.error = t(ctx, 'err_NETWORK');
    } finally {
      owSt.busy = false;
      renderOwner();
    }
  }

  async function ownerInviteMembers() {
    const ctx = owSt.ctx;
    if (!ctx || owSt.busy) return;
    const path = ctx.path || OWNER_API_PATH;

    // Nếu người dùng đã chọn CLB trong dropdown nhưng chưa bấm Gắn CLB, tự gắn trước rồi mời
    if (!owSt.attachedClubId && owSt.selectedClubId) {
      await ownerAttach(owSt.selectedClubId);
      if (!owSt.attachedClubId) return;
    }
    if (!owSt.attachedClubId) {
      owSt.error = t(ctx, 'err_NO_CLUB');
      renderOwner();
      return;
    }

    owSt.busy = true;
    owSt.error = '';
    owSt.notice = '';
    renderOwner();

    try {
      const raw = await ctx.api(path, { action: 'invite', tid: ctx.tid });
      const res = unpackRes(raw);
      if (res.ok && res.j && res.j.ok) {
        const invited = Number(res.j.invited) || 0;
        const total = Number(res.j.total) || 0;
        owSt.notice = invited > 0
          ? tf(ctx, 'ow_invited_ok', { invited: invited, total: total })
          : tf(ctx, 'ow_invited_none', { total: total });
        ownerNotify(owSt.notice);
        await loadOwnerStatus();
      } else {
        owSt.error = formatErr(ctx, raw);
      }
    } catch (e) {
      owSt.error = t(ctx, 'err_NETWORK');
    } finally {
      owSt.busy = false;
      renderOwner();
    }
  }

  function clubLabelById(clubs, cid, fallback) {
    for (let i = 0; i < clubs.length; i++) {
      if (clubs[i].clubId === cid) return clubs[i].clubName || cid;
    }
    return fallback || cid || '';
  }

  function renderOwner() {
    const el = owSt.el;
    const ctx = owSt.ctx;
    if (!el || !ctx) return;

    ensureStyles();
    const lg = curLang(ctx);
    const clubs = Array.isArray(ctx.clubs) ? ctx.clubs : [];

    let bodyHtml = '';
    if (owSt.loading && !owSt.loaded) {
      bodyHtml = '<p class="bpti-mut">' + esc(t(ctx, 'ow_loading')) + '</p>';
    } else {
      if (owSt.notice) {
        bodyHtml += '<div class="bpti-msg ok" role="status">' + esc(owSt.notice) + '</div>';
      }
      if (owSt.error) {
        bodyHtml +=
          '<div class="bpti-msg err" role="alert">' +
            '<div class="bpti-between">' +
              '<span>' + esc(owSt.error) + '</span>' +
              '<button type="button" class="bpti-btn neu" data-bpti-o="refresh">' + esc(t(ctx, 'ow_retry')) + '</button>' +
            '</div>' +
          '</div>';
      }

      if (!clubs.length && !owSt.attachedClubId) {
        bodyHtml += '<p class="bpti-mut">' + esc(t(ctx, 'ow_no_clubs')) + '</p>';
      } else {
        const optsHtml =
          '<option value="">' + esc(t(ctx, 'ow_select_none')) + '</option>' +
          clubs.map(function (c) {
            return '<option value="' + esc(c.clubId) + '"' + (owSt.selectedClubId === c.clubId ? ' selected' : '') + '>' +
              esc(c.clubName || c.clubId) +
            '</option>';
          }).join('');

        const needsAttachBtn = Boolean(owSt.selectedClubId && owSt.selectedClubId !== owSt.attachedClubId);
        const attachedLabel = owSt.attachedClubId
          ? clubLabelById(clubs, owSt.attachedClubId, owSt.attachedClubName)
          : '';

        bodyHtml +=
          '<label for="bpti-club-sel" style="display:block;font-size:14px;font-weight:700;margin:8px 0 4px">' +
            esc(t(ctx, 'ow_select_lbl')) +
          '</label>' +
          '<select id="bpti-club-sel" class="bpti-sel"' + (owSt.busy ? ' disabled' : '') + '>' + optsHtml + '</select>';

        if (attachedLabel) {
          bodyHtml +=
            '<div class="bpti-between" style="margin-top:8px">' +
              '<span class="bpti-pill join">' + esc(tf(ctx, 'ow_attached_badge', { club: attachedLabel })) + '</span>' +
              '<button type="button" class="bpti-btn dg" style="min-height:38px;padding:6px 10px;font-size:13.5px" data-bpti-o="detach"' + (owSt.busy ? ' disabled' : '') + '>' +
                esc(t(ctx, 'ow_btn_detach')) +
              '</button>' +
            '</div>';
        }

        if (needsAttachBtn) {
          bodyHtml +=
            '<button type="button" class="bpti-btn sec big" style="margin-top:8px" data-bpti-o="attach"' + (owSt.busy ? ' disabled' : '') + '>' +
              esc(t(ctx, 'ow_btn_attach')) +
            '</button>';
        }

        bodyHtml +=
          '<button type="button" class="bpti-btn big" style="margin-top:10px" data-bpti-o="invite"' +
            ((owSt.busy || (!owSt.attachedClubId && !owSt.selectedClubId)) ? ' disabled' : '') + '>' +
            esc(t(ctx, owSt.busy ? 'ow_inviting' : 'ow_btn_invite')) +
          '</button>';

        // Bộ đếm Tham gia / Không / Chưa trả lời
        const total = owSt.join + owSt.decline + owSt.pending;
        bodyHtml +=
          '<div class="bpti-stats">' +
            '<div class="bpti-stat s-join"><b>' + esc(String(owSt.join)) + '</b><span>' + esc(t(ctx, 'ow_stat_join')) + '</span></div>' +
            '<div class="bpti-stat s-pend"><b>' + esc(String(owSt.pending)) + '</b><span>' + esc(t(ctx, 'ow_stat_pending')) + '</span></div>' +
            '<div class="bpti-stat"><b>' + esc(String(owSt.decline)) + '</b><span>' + esc(t(ctx, 'ow_stat_decline')) + '</span></div>' +
          '</div>';

        if (!total) {
          bodyHtml += '<p class="bpti-mut">' + esc(t(ctx, 'ow_list_empty')) + '</p>';
        } else {
          const filtered = owSt.list.filter(function (item) {
            return owSt.filter === 'all' || item.status === owSt.filter;
          });

          bodyHtml +=
            '<div class="bpti-filters">' +
              '<button type="button" class="bpti-btn neu' + (owSt.filter === 'all' ? ' on' : '') + '" style="min-height:38px;padding:5px 10px;font-size:13px" data-bpti-of="all">' +
                esc(t(ctx, 'ow_filter_all')) + ' (' + total + ')' +
              '</button>' +
              '<button type="button" class="bpti-btn neu' + (owSt.filter === 'join' ? ' on' : '') + '" style="min-height:38px;padding:5px 10px;font-size:13px" data-bpti-of="join">' +
                esc(t(ctx, 'ow_stat_join')) + ' (' + owSt.join + ')' +
              '</button>' +
              '<button type="button" class="bpti-btn neu' + (owSt.filter === 'pending' ? ' on' : '') + '" style="min-height:38px;padding:5px 10px;font-size:13px" data-bpti-of="pending">' +
                esc(t(ctx, 'ow_stat_pending')) + ' (' + owSt.pending + ')' +
              '</button>' +
              '<button type="button" class="bpti-btn neu' + (owSt.filter === 'decline' ? ' on' : '') + '" style="min-height:38px;padding:5px 10px;font-size:13px" data-bpti-of="decline">' +
                esc(t(ctx, 'ow_stat_decline')) + ' (' + owSt.decline + ')' +
              '</button>' +
            '</div>';

          if (!filtered.length) {
            bodyHtml += '<p class="bpti-mut">' + esc(t(ctx, 'ow_filter_empty')) + '</p>';
          } else {
            bodyHtml += '<div>' + filtered.map(function (it) {
              const stLbl = t(ctx, 'ow_st_' + it.status);
              const timeTxt = formatTime(it.at, lg);
              return '<div class="bpti-list-row">' +
                '<div style="min-width:0">' +
                  '<div style="font-weight:700;word-break:break-word">' + esc(it.name) + '</div>' +
                  (timeTxt ? '<div class="bpti-mut" style="margin:0;font-size:12px">' + esc(timeTxt) + '</div>' : '') +
                '</div>' +
                '<span class="bpti-pill ' + esc(it.status) + '">' + esc(stLbl) + '</span>' +
              '</div>';
            }).join('') + '</div>';
          }
        }
      }
    }

    el.innerHTML =
      '<div class="bpti-card">' +
        '<div class="bpti-head">' +
          '<h2 class="bpti-ttl">' + esc(t(ctx, 'ow_title')) + '</h2>' +
          '<button type="button" class="bpti-btn neu" data-bpti-o="refresh"' + (owSt.loading ? ' disabled' : '') + '>' +
            esc(t(ctx, owSt.loading ? 'ow_loading' : 'ow_refresh')) +
          '</button>' +
        '</div>' +
        '<p class="bpti-mut">' + esc(t(ctx, 'ow_sub')) + '</p>' +
        bodyHtml +
      '</div>';

    bindOwnerEvents();
  }

  function bindOwnerEvents() {
    const el = owSt.el;
    if (!el) return;

    const sel = el.querySelector('#bpti-club-sel');
    if (sel) {
      sel.addEventListener('change', function () {
        owSt.selectedClubId = this.value;
        owSt.error = '';
        renderOwner();
      });
    }

    el.querySelectorAll('[data-bpti-o]').forEach(function (b) {
      b.addEventListener('click', function () {
        const act = this.getAttribute('data-bpti-o');
        if (act === 'refresh') {
          owSt.notice = '';
          loadOwnerStatus();
        } else if (act === 'attach') {
          ownerAttach(owSt.selectedClubId);
        } else if (act === 'detach') {
          ownerDetach();
        } else if (act === 'invite') {
          ownerInviteMembers();
        }
      });
    });

    el.querySelectorAll('[data-bpti-of]').forEach(function (b) {
      b.addEventListener('click', function () {
        owSt.filter = this.getAttribute('data-bpti-of') || 'all';
        renderOwner();
      });
    });
  }

  function ownerCard(el, ctx) {
    if (!el || !ctx) return;
    const tidChanged = String(ctx.tid || '') !== owSt.tid;
    owSt.el = el;
    owSt.ctx = ctx;

    if (tidChanged || !owSt.loaded || ctx.force === true) {
      owSt.tid = String(ctx.tid || '');
      owSt.reqSeq++;
      owSt.loaded = false;
      owSt.loading = false;
      owSt.busy = false;
      owSt.error = '';
      owSt.notice = '';
      owSt.attachedClubId = null;
      owSt.attachedClubName = null;
      owSt.selectedClubId = '';
      owSt.filter = 'all';
      loadOwnerStatus();
    } else {
      renderOwner();
    }
  }

  function reset() {
    plSt.loaded = false;
    plSt.invites = [];
    plSt.changingMap = Object.create(null);
    plSt.error = '';
    plSt.notice = '';
    owSt.tid = '';
    owSt.loaded = false;
    owSt.list = [];
    owSt.attachedClubId = null;
    owSt.error = '';
    owSt.notice = '';
  }

  return Object.freeze({
    T: T,
    playerCard: playerCard,
    ownerCard: ownerCard,
    reset: reset
  });
}));