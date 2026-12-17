/**
 * BadminPass — Báo cáo năm của CLB (window.BPReport)
 * - UMD thuần ES2018 (window.BPReport trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - BPReport.card(el, ctx): gắn vào tab Tổng kết của app CLB. ctx = { lang, clubName, cur, shuttlePrice, fmtMoney(n),
 *   api(path, body) → { status, ok, j }, toast(msg), share(text), flush() }.
 * - Số liệu từ máy chủ (/api/club/report): buổi, giờ hoạt động (trận đầu → trận cuối mỗi buổi), trận, VĐV, số cầu,
 *   tiền sân / cầu / nước, đã tính thu, đã thu; giải đấu; trận đánh thêm bị báo sai / bị từ chối; CLB hoạt động từ.
 * - Ô tính "mua cầu sỉ hay lẻ": giá sỉ mỗi ống, số ống mỗi thùng (nhớ trên máy này).
 * - Gọi lại card() mỗi lần app vẽ lại: giữ trạng thái, chỉ tải khi mở và tối đa 5 phút một lần.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BPReport = factory();
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STYLE_ID = 'bp-report-css';
  const TUBE = 12;   // 1 ống cầu = 12 quả

  const T = {
    vi: {
      title: '📒 Báo cáo năm của CLB',
      sub: 'Giờ hoạt động, số trận, số cầu, tiền sân theo từng tháng: dùng như báo cáo tài chính cả năm.',
      open: 'Xem báo cáo', loading: 'Đang tổng hợp…', err: 'Chưa tải được báo cáo. Kiểm tra mạng rồi thử lại.', retry: 'Thử lại',
      since: '🗓 Hoạt động từ {d} · {age}', since_none: '🗓 Chưa có trận nào trên app.', play_days: '{n} ngày đã đánh',
      age_y: '{y} năm', age_m: '{m} tháng', age_d: '{d} ngày',
      t_ses: 'Buổi', t_hours: 'Giờ hoạt động', t_play: 'giờ sân có người đánh: {h}', t_matches: 'Trận', t_visits: 'Lượt VĐV',
      t_shuttles: 'Cầu đã dùng', t_shuttles_v: '{n} quả', t_tubes: '≈ {n} ống', t_charged: 'Đã tính thu', t_paid: 'đã thu: {m}',
      dash: '—', months_h: 'Theo tháng', c_m: 'Tháng', c_ses: 'Buổi', c_h: 'Giờ', c_n: 'Trận', c_sh: 'Cầu', c_chg: 'Tính thu', c_paid: 'Đã thu', c_total: 'Cả năm',
      money_h: '💰 Thu – chi', court: 'Tiền sân', shuttle: 'Tiền cầu', water: 'Nước', cost: 'Tổng chi', overtime: 'Phụ thu lố giờ',
      charged: 'Đã tính thu', paid: 'Đã thu', unpaid: 'Còn chưa thu', diff: 'Chênh lệch thu – chi',
      flat_note: '{n} buổi tính giá cố định: không có tiền sân, tiền cầu chi tiết.',
      cover_note: '{a}/{b} buổi có sổ thu tiền. Buổi đang diễn ra vào sổ sau khi bấm "🏁 Kết thúc buổi đánh"; buổi cũ hơn 90 ngày trước bản cập nhật này không có số tiền.',
      sh_h: '🏸 Cầu: mua sỉ hay mua lẻ?', sh_none: 'Chưa có số cầu: nhập "Số cầu" mỗi buổi ở tab Tính tiền (cách tính theo khoản).',
      sh_avg: 'Trung bình {s} quả mỗi buổi · {m} quả mỗi tháng (≈ {t} ống)', sh_retail: 'Giá lẻ đang tính: {p}/quả ({tp}/ống 12 quả)',
      sh_ws: 'Giá sỉ mỗi ống (12 quả)', sh_carton: 'Số ống mỗi thùng', sh_ph_ws: 'vd 290000', sh_ph_ct: 'vd 50',
      sh_save: 'Mua sỉ rẻ hơn {d}/quả → tiết kiệm ≈ {m}/tháng, ≈ {y}/năm theo mức dùng trung bình.',
      sh_nosave: 'Giá sỉ này không rẻ hơn giá lẻ đang tính.', sh_carton_last: '1 thùng ({c} ống = {q} quả) dùng hết trong ≈ {mo} tháng (≈ {w} tuần).',
      sh_carton_cost: 'Tiền 1 thùng: {m}.',
      tour_h: '🏆 Giải đấu & trận đánh thêm', tour_line: '{n} giải · {m} trận đã mở · {d} trận xong · {w} bỏ cuộc · {c} khiếu nại BTC ghi nhận',
      tour_none: 'Chưa có giải đấu nào trong năm.', tour_item: '{name} — {m} trận, {c} khiếu nại',
      extra_line: 'Trận đánh thêm ngoài giờ: {o} trận mở · {x} bị báo sai tỉ số · {r} bị chủ CLB từ chối', extra_rate: 'Tỉ lệ góp ý tiêu cực: {p}%',
      extra_none: 'Chưa có trận đánh thêm nào trong năm.',
      notes: 'Giờ hoạt động = từ lúc trận đầu tiên lên sân tới lúc trận cuối cùng xong của mỗi buổi. Giờ sân có người đánh = cộng thời gian từng trận trên mọi sân. Trận cũ chưa ghi giờ lên sân được ước theo sân (8–40 phút một trận).',
      copy: '📋 Sao chép báo cáo', reload: '↻ Tải lại', copied: 'Đã chép báo cáo',
      x_title: '📒 Báo cáo năm {y} — {club}', x_since: 'Hoạt động từ {d} ({age})',
      x_main: '• {s} buổi · {h} giờ hoạt động · {n} trận · {v} lượt VĐV', x_sh: '• Cầu: {q} quả (≈ {t} ống) · tiền cầu {m}',
      x_money: '• Tiền sân {c} · nước {w} · tổng chi {cost}', x_chg: '• Đã tính thu {chg} · đã thu {paid}',
      x_tour: '• Giải đấu: {n} giải, {m} trận, {c} khiếu nại', x_extra: '• Trận đánh thêm: {o} mở, {x} bị báo sai, {r} bị từ chối',
      x_months: 'Theo tháng:', x_month: '{m}: {s} buổi · {h} giờ · {n} trận{sh}{chg}', x_month_sh: ' · {q} quả cầu', x_month_chg: ' · thu {m}',
      hours_u: '{h} giờ', mon: ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12']
    },
    en: {
      title: '📒 Club yearly report',
      sub: 'Active hours, matches, shuttles and court money by month: a full-year financial report.',
      open: 'View report', loading: 'Putting it together…', err: 'Could not load the report. Check the connection and try again.', retry: 'Try again',
      since: '🗓 Active since {d} · {age}', since_none: '🗓 No matches on the app yet.', play_days: '{n} play days',
      age_y: '{y} yr', age_m: '{m} mo', age_d: '{d} days',
      t_ses: 'Sessions', t_hours: 'Active hours', t_play: 'court time in play: {h}', t_matches: 'Matches', t_visits: 'Player visits',
      t_shuttles: 'Shuttles used', t_shuttles_v: '{n}', t_tubes: '≈ {n} tubes', t_charged: 'Charged', t_paid: 'collected: {m}',
      dash: '—', months_h: 'By month', c_m: 'Month', c_ses: 'Sess.', c_h: 'Hours', c_n: 'Matches', c_sh: 'Shuttles', c_chg: 'Charged', c_paid: 'Collected', c_total: 'Year',
      money_h: '💰 Money in & out', court: 'Court', shuttle: 'Shuttles', water: 'Water', cost: 'Total cost', overtime: 'Overtime extra',
      charged: 'Charged', paid: 'Collected', unpaid: 'Not yet collected', diff: 'Charged minus cost',
      flat_note: '{n} sessions used a flat fee: no court/shuttle breakdown.',
      cover_note: '{a}/{b} sessions are in the money ledger. A running session is added after "🏁 End Session"; sessions older than 90 days before this update have no money data.',
      sh_h: '🏸 Shuttles: buy wholesale or retail?', sh_none: 'No shuttle counts yet: enter "Shuttles" for each session in the Bill tab (itemized mode).',
      sh_avg: 'Average {s} per session · {m} per month (≈ {t} tubes)', sh_retail: 'Retail price used: {p} each ({tp} per tube of 12)',
      sh_ws: 'Wholesale price per tube (12)', sh_carton: 'Tubes per carton', sh_ph_ws: 'e.g. 290000', sh_ph_ct: 'e.g. 50',
      sh_save: 'Wholesale is {d} cheaper per shuttle → saves ≈ {m}/month, ≈ {y}/year at average use.',
      sh_nosave: 'This wholesale price is not cheaper than the retail price used.', sh_carton_last: 'One carton ({c} tubes = {q} shuttles) lasts ≈ {mo} months (≈ {w} weeks).',
      sh_carton_cost: 'One carton costs {m}.',
      tour_h: '🏆 Tournaments & extra matches', tour_line: '{n} tournaments · {m} matches opened · {d} played · {w} walkovers · {c} complaints logged by organizers',
      tour_none: 'No tournaments this year.', tour_item: '{name} — {m} matches, {c} complaints',
      extra_line: 'Extra matches outside club hours: {o} opened · {x} disputed scores · {r} rejected by the owner', extra_rate: 'Negative feedback rate: {p}%',
      extra_none: 'No extra matches this year.',
      notes: 'Active hours = from the first match going on court to the last match finishing, per session. Court time in play = all match times added across courts. Older matches without a court start time are estimated per court (8–40 min each).',
      copy: '📋 Copy report', reload: '↻ Reload', copied: 'Report copied',
      x_title: '📒 {y} yearly report — {club}', x_since: 'Active since {d} ({age})',
      x_main: '• {s} sessions · {h} active hours · {n} matches · {v} player visits', x_sh: '• Shuttles: {q} (≈ {t} tubes) · cost {m}',
      x_money: '• Court {c} · water {w} · total cost {cost}', x_chg: '• Charged {chg} · collected {paid}',
      x_tour: '• Tournaments: {n}, {m} matches, {c} complaints', x_extra: '• Extra matches: {o} opened, {x} disputed, {r} rejected',
      x_months: 'By month:', x_month: '{m}: {s} sessions · {h} h · {n} matches{sh}{chg}', x_month_sh: ' · {q} shuttles', x_month_chg: ' · charged {m}',
      hours_u: '{h} h', mon: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    },
    ja: {
      title: '📒 クラブの年間レポート',
      sub: '月ごとの活動時間・試合数・シャトル数・コート代。1年分の会計報告として使えます。',
      open: 'レポートを見る', loading: '集計中…', err: 'レポートを読み込めませんでした。通信を確認してもう一度お試しください。', retry: '再試行',
      since: '🗓 {d}から活動 · {age}', since_none: '🗓 アプリでの試合はまだありません。', play_days: '活動{n}日',
      age_y: '{y}年', age_m: '{m}か月', age_d: '{d}日',
      t_ses: '回数', t_hours: '活動時間', t_play: 'コート使用時間: {h}', t_matches: '試合', t_visits: '延べ参加',
      t_shuttles: '使用シャトル', t_shuttles_v: '{n}球', t_tubes: '≈ {n}筒', t_charged: '請求額', t_paid: '集金済み: {m}',
      dash: '—', months_h: '月別', c_m: '月', c_ses: '回', c_h: '時間', c_n: '試合', c_sh: 'シャトル', c_chg: '請求', c_paid: '集金', c_total: '年間',
      money_h: '💰 収支', court: 'コート代', shuttle: 'シャトル代', water: '飲み物', cost: '支出合計', overtime: '延長料金',
      charged: '請求額', paid: '集金済み', unpaid: '未集金', diff: '請求額 − 支出',
      flat_note: '定額制の回が{n}回あります（コート代・シャトル代の内訳なし）。',
      cover_note: '{a}/{b}回が会計記録に入っています。進行中の回は「🏁 練習終了」の後に入ります。この更新より90日以上前の回には金額がありません。',
      sh_h: '🏸 シャトルはまとめ買いがお得？', sh_none: 'シャトル数がまだありません。精算タブ（内訳方式）で毎回「シャトル数」を入力してください。',
      sh_avg: '1回平均{s}球 · 1か月{m}球（≈ {t}筒）', sh_retail: '現在の単価: 1球{p}（12球入り1筒{tp}）',
      sh_ws: 'まとめ買い価格（1筒12球）', sh_carton: '1箱あたりの筒数', sh_ph_ws: '例 2900', sh_ph_ct: '例 50',
      sh_save: 'まとめ買いは1球あたり{d}安い → 平均使用量で月≈{m}、年≈{y}の節約。',
      sh_nosave: 'この価格は現在の単価より安くありません。', sh_carton_last: '1箱（{c}筒 = {q}球）は≈{mo}か月（≈{w}週）で使い切ります。',
      sh_carton_cost: '1箱の代金: {m}。',
      tour_h: '🏆 大会・追加試合', tour_line: '大会{n}件 · 組まれた試合{m} · 終了{d} · 不戦{w} · 主催者が記録した苦情{c}',
      tour_none: '今年の大会はありません。', tour_item: '{name} — {m}試合、苦情{c}',
      extra_line: 'クラブ時間外の追加試合: {o}試合作成 · スコア異議{x} · 代表が却下{r}', extra_rate: '否定的なフィードバックの割合: {p}%',
      extra_none: '今年の追加試合はありません。',
      notes: '活動時間 = 各回で最初の試合がコートに入ってから最後の試合が終わるまで。コート使用時間 = 全コートの試合時間の合計。コート開始時刻のない古い試合はコートごとに推定（1試合8〜40分）。',
      copy: '📋 レポートをコピー', reload: '↻ 再読み込み', copied: 'レポートをコピーしました',
      x_title: '📒 {y}年 年間レポート — {club}', x_since: '{d}から活動（{age}）',
      x_main: '• {s}回 · 活動{h}時間 · {n}試合 · 延べ{v}人', x_sh: '• シャトル: {q}球（≈ {t}筒）· シャトル代 {m}',
      x_money: '• コート代 {c} · 飲み物 {w} · 支出合計 {cost}', x_chg: '• 請求 {chg} · 集金済み {paid}',
      x_tour: '• 大会: {n}件、{m}試合、苦情{c}', x_extra: '• 追加試合: 作成{o}、異議{x}、却下{r}',
      x_months: '月別:', x_month: '{m}: {s}回 · {h}時間 · {n}試合{sh}{chg}', x_month_sh: ' · シャトル{q}球', x_month_chg: ' · 請求{m}',
      hours_u: '{h}時間', mon: ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
    }
  };

  const st = { key: '', el: null, ctx: null, open: false, year: 0, cache: Object.create(null), loading: false, err: false, seq: 0 };

  function L() { const l = st.ctx && st.ctx.lang; return T[l] ? l : 'vi'; }
  function t(k) { const v = T[L()][k]; return v === undefined ? T.vi[k] : v; }
  function tf(k, o) { return String(t(k)).replace(/\{(\w+)\}/g, (m, n) => (o && o[n] !== undefined ? o[n] : m)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function loc() { return L() === 'vi' ? 'vi-VN' : (L() === 'ja' ? 'ja-JP' : 'en-GB'); }
  function num(n, d) { const v = Number(n) || 0; try { return v.toLocaleString(loc(), { maximumFractionDigits: d == null ? 0 : d }); } catch (e) { return String(Math.round(v)); } }
  function money(n) { const f = st.ctx && st.ctx.fmtMoney; return f ? f(Math.round((Number(n) || 0) * 100) / 100) : num(n); }
  function hours(h) { return tf('hours_u', { h: num(h, 1) }); }
  function fmtDate(d) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || ''));
    if (!m) return '';
    return L() === 'ja' ? m[1] + '/' + m[2] + '/' + m[3] : m[3] + '/' + m[2] + '/' + m[1];
  }
  function todayKey() { const n = new Date(); return n.getFullYear() + '-' + String(n.getMonth() + 1).padStart(2, '0') + '-' + String(n.getDate()).padStart(2, '0'); }
  /** Tuổi CLB: "1 năm 9 tháng" / "5 tháng" / "12 ngày". */
  function ageText(since, today) {
    const a = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(since || '')), b = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(today || todayKey()));
    if (!a || !b) return '';
    let months = (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2])) - (Number(b[3]) < Number(a[3]) ? 1 : 0);
    if (months < 1) {
      const days = Math.max(1, Math.round((Date.parse(b[0] + 'T00:00:00Z') - Date.parse(a[0] + 'T00:00:00Z')) / 864e5) + 1);
      return tf('age_d', { d: days });
    }
    const y = Math.floor(months / 12), mo = months % 12;
    return [y ? tf('age_y', { y }) : '', mo ? tf('age_m', { m: mo }) : ''].filter(Boolean).join(' ');
  }
  function prefKey() { return 'bp_rp_' + (st.ctx && st.ctx.clubName || ''); }
  function prefs() { try { return JSON.parse(localStorage.getItem(prefKey())) || {}; } catch (e) { return {}; } }
  function savePrefs(p) { try { localStorage.setItem(prefKey(), JSON.stringify(p)); } catch (e) {} }

  function injectStyle() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const s = document.createElement('style');
    s.id = STYLE_ID;
    s.textContent = [
      '.bprp summary{cursor:pointer;font-weight:700;min-height:44px;display:flex;align-items:center;gap:8px;list-style:none}',
      '.bprp summary::-webkit-details-marker{display:none}',
      '.bprp summary .bprp-chev{margin-left:auto;color:var(--mut);transition:transform .15s}',
      '.bprp details[open] summary .bprp-chev{transform:rotate(90deg)}',
      '.bprp .bprp-sub{margin:4px 0 0;font-size:13px;line-height:1.45}',
      '.bprp .bprp-since{margin:10px 0 6px;font-weight:700;font-size:14px}',
      '.bprp .bprp-tiles{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:10px 0}',
      '@media (min-width:520px){.bprp .bprp-tiles{grid-template-columns:repeat(3,minmax(0,1fr))}}',
      '.bprp .bprp-tile{border:1px solid var(--bd);border-radius:12px;padding:10px 12px;min-width:0}',
      '.bprp .bprp-tile span{display:block;font-size:12.5px;color:var(--mut)}',
      '.bprp .bprp-tile b{display:block;font-size:19px;line-height:1.25;margin-top:2px;overflow-wrap:anywhere}',
      '.bprp .bprp-tile small{display:block;font-size:12px;color:var(--mut);margin-top:2px;overflow-wrap:anywhere}',
      '.bprp h4{margin:16px 0 6px;font-size:15px}',
      '.bprp .bprp-tbl{overflow-x:auto;-webkit-overflow-scrolling:touch;border:1px solid var(--bd);border-radius:10px}',
      '.bprp table{border-collapse:collapse;width:100%;font-size:13px;min-width:520px}',
      '.bprp th,.bprp td{padding:7px 8px;text-align:right;white-space:nowrap;border-bottom:1px solid var(--bd)}',
      '.bprp th:first-child,.bprp td:first-child{text-align:left;position:sticky;left:0;background:var(--card)}',
      '.bprp tr.bprp-empty td{color:var(--mut)}',
      '.bprp tr.bprp-tot td{font-weight:700;border-bottom:0}',
      '.bprp .bprp-kv{display:grid;grid-template-columns:1fr auto;gap:4px 12px;font-size:14px}',
      '.bprp .bprp-kv b{text-align:right}',
      '.bprp .bprp-kv .bprp-strong{font-weight:700;border-top:1px solid var(--bd);padding-top:4px}',
      '.bprp .bprp-in{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin:8px 0}',
      '.bprp .bprp-in label{font-size:12.5px;color:var(--mut);display:block}',
      '.bprp .bprp-in input{width:100%;min-height:44px;box-sizing:border-box}',
      '.bprp .bprp-ok{background:var(--ok-bg,rgba(22,163,74,.1));border-radius:10px;padding:8px 10px;font-size:13.5px;margin:6px 0}',
      '.bprp .bprp-p{margin:6px 0;font-size:13.5px;line-height:1.5}',
      '.bprp .bprp-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}',
      '.bprp .bprp-acts button{min-height:44px}',
      '.bprp .bprp-note{font-size:12.5px;line-height:1.5;color:var(--mut);margin:10px 0 0}'
    ].join('\n');
    document.head.appendChild(s);
  }

  function data() { return st.cache[st.year] && st.cache[st.year].d; }

  async function load(force) {
    const ctx = st.ctx;
    if (!ctx || typeof ctx.api !== 'function') return;
    const c = st.cache[st.year];
    if (!force && c && Date.now() - c.at < 5 * 60000) return;
    const seq = ++st.seq;
    st.loading = true; st.err = false;
    render();
    let r = null;
    try { r = await ctx.api('/api/club/report', { year: st.year }); } catch (e) { r = null; }
    if (seq !== st.seq) return;
    st.loading = false;
    if (r && r.ok && r.j && r.j.ok) {
      st.cache[r.j.year] = { at: Date.now(), d: r.j };
      st.year = r.j.year;
    } else st.err = true;
    render();
  }

  function sinceHtml(d) {
    if (!d.since) return '<p class="bprp-since">' + esc(t('since_none')) + '</p>';
    return '<p class="bprp-since" id="bprpSince">' + esc(tf('since', { d: fmtDate(d.since), age: ageText(d.since) })) +
      (d.playDaysAll ? ' · ' + esc(tf('play_days', { n: num(d.playDaysAll) })) : '') + '</p>';
  }

  function tile(label, value, small) {
    return '<div class="bprp-tile"><span>' + esc(label) + '</span><b>' + esc(value) + '</b>' + (small ? '<small>' + esc(small) + '</small>' : '') + '</div>';
  }

  function shuttleStats(d) {
    const tot = d.total;
    if (tot.shuttles == null || !(tot.shuttles > 0)) return null;
    const monthsWith = d.months.filter(x => x.shuttles != null && x.shuttleSessions > 0).length || 1;
    const perMonth = tot.shuttles / monthsWith, perSes = tot.shuttles / Math.max(1, tot.shuttleSessions);
    const retail = tot.shuttleCost > 0 ? tot.shuttleCost / tot.shuttles : (Number(st.ctx.shuttlePrice) || 0);
    return { perMonth, perSes, retail };
  }

  function shuttleHtml(d) {
    const s = shuttleStats(d);
    let h = '<h4>' + esc(t('sh_h')) + '</h4>';
    if (!s) return h + '<p class="bprp-p mut">' + esc(t('sh_none')) + '</p>';
    const p = prefs(), ws = Number(p.ws) || 0, ct = Number(p.ct) || 0;
    h += '<p class="bprp-p">' + esc(tf('sh_avg', { s: num(s.perSes, 1), m: num(s.perMonth), t: num(s.perMonth / TUBE, 1) })) + '</p>';
    if (s.retail > 0) h += '<p class="bprp-p">' + esc(tf('sh_retail', { p: money(s.retail), tp: money(s.retail * TUBE) })) + '</p>';
    h += '<div class="bprp-in"><div><label for="bprpWs">' + esc(t('sh_ws')) + '</label><input id="bprpWs" type="number" inputmode="numeric" min="0" step="any" data-pref="ws" value="' + (ws || '') + '" placeholder="' + esc(t('sh_ph_ws')) + '"></div>' +
      '<div><label for="bprpCt">' + esc(t('sh_carton')) + '</label><input id="bprpCt" type="number" inputmode="numeric" min="0" step="1" data-pref="ct" value="' + (ct || '') + '" placeholder="' + esc(t('sh_ph_ct')) + '"></div></div>';
    return h + '<div id="bprpShOut">' + shuttleOutHtml(d) + '</div>';
  }

  /** Kết quả ô tính cầu (vẽ lại riêng khi gõ giá, không vẽ lại cả thẻ: không mất chỗ đang gõ). */
  function shuttleOutHtml(d) {
    const s = shuttleStats(d);
    if (!s) return '';
    const p = prefs(), ws = Number(p.ws) || 0, ct = Number(p.ct) || 0;
    const out = [];
    if (ws > 0 && s.retail > 0) {
      const diff = s.retail - ws / TUBE;
      out.push(diff > 0 ? tf('sh_save', { d: money(diff), m: money(diff * s.perMonth), y: money(diff * s.perMonth * 12) }) : t('sh_nosave'));
    }
    if (ct > 0 && s.perMonth > 0) {
      const mo = ct * TUBE / s.perMonth;
      out.push(tf('sh_carton_last', { c: num(ct), q: num(ct * TUBE), mo: num(mo, 1), w: num(mo * 52 / 12) }));
      if (ws > 0) out.push(tf('sh_carton_cost', { m: money(ct * ws) }));
    }
    return out.length ? '<div class="bprp-ok">' + out.map(x => esc(x)).join('<br>') + '</div>' : '';
  }

  function moneyHtml(d) {
    const tot = d.total;
    if (!tot.ledgerSessions) return '<h4>' + esc(t('money_h')) + '</h4><p class="bprp-p mut">' + esc(tf('cover_note', { a: 0, b: num(tot.sessions) })) + '</p>';
    const cost = tot.court + tot.shuttleCost + tot.water;
    const row = (k, v, strong) => '<span' + (strong ? ' class="bprp-strong"' : '') + '>' + esc(t(k)) + '</span><b' + (strong ? ' class="bprp-strong"' : '') + '>' + esc(money(v)) + '</b>';
    let h = '<h4>' + esc(t('money_h')) + '</h4><div class="bprp-kv" id="bprpMoney">' +
      row('court', tot.court) + row('shuttle', tot.shuttleCost) + row('water', tot.water) + row('cost', cost, true) +
      row('charged', tot.charged) + (tot.overtime ? row('overtime', tot.overtime) : '') + row('paid', tot.paid) + row('unpaid', Math.max(0, tot.charged - tot.paid)) +
      // Chênh lệch chỉ tính các buổi có chi phí chi tiết (buổi giá cố định không có tiền sân/cầu)
      (cost > 0 ? row('diff', (tot.flatSessions && tot.chargedItemized != null ? tot.chargedItemized : tot.charged) - cost, true) : '') + '</div>';
    if (tot.flatSessions) h += '<p class="bprp-note">' + esc(tf('flat_note', { n: num(tot.flatSessions) })) + '</p>';
    if (tot.ledgerSessions < tot.sessions) h += '<p class="bprp-note">' + esc(tf('cover_note', { a: num(tot.ledgerSessions), b: num(tot.sessions) })) + '</p>';
    return h;
  }

  function tourHtml(d) {
    const tr = d.tours, tot = d.total;
    let h = '<h4>' + esc(t('tour_h')) + '</h4>';
    h += '<p class="bprp-p" id="bprpTour">' + esc(tr.count ? tf('tour_line', { n: num(tr.count), m: num(tr.matches), d: num(tr.done), w: num(tr.walkover), c: num(tr.complaints) }) : t('tour_none')) + '</p>';
    if (tr.list && tr.list.length) h += '<p class="bprp-p mut">' + tr.list.slice(-5).map(x => esc(tf('tour_item', { name: x.name || '…', m: num(x.matches), c: num(x.complaints) }))).join('<br>') + '</p>';
    if (tot.extraOpened) {
      const bad = tot.extraDisputed + tot.extraRejected;
      h += '<p class="bprp-p" id="bprpExtra">' + esc(tf('extra_line', { o: num(tot.extraOpened), x: num(tot.extraDisputed), r: num(tot.extraRejected) })) +
        '<br><span class="mut">' + esc(tf('extra_rate', { p: num(Math.min(100, 100 * bad / tot.extraOpened), 1) })) + '</span></p>';
    } else h += '<p class="bprp-p mut" id="bprpExtra">' + esc(t('extra_none')) + '</p>';
    return h;
  }

  function tableHtml(d) {
    const mon = t('mon'), cm = todayKey().slice(0, 7);
    const dash = t('dash');
    let h = '<h4>' + esc(t('months_h')) + '</h4><div class="bprp-tbl"><table id="bprpTable"><thead><tr><th>' + esc(t('c_m')) + '</th><th>' + esc(t('c_ses')) + '</th><th>' + esc(t('c_h')) +
      '</th><th>' + esc(t('c_n')) + '</th><th>' + esc(t('c_sh')) + '</th><th>' + esc(t('c_chg')) + '</th><th>' + esc(t('c_paid')) + '</th></tr></thead><tbody>';
    // Bỏ các tháng trống ở đầu năm (CLB mới dùng app giữa năm) và các tháng chưa tới
    const first = d.months.findIndex(x => x.matches || x.ledgerSessions);
    d.months.forEach((x, i) => {
      const empty = !x.matches && !x.ledgerSessions;
      if (empty && (x.m > cm || (first >= 0 && i < first))) return;
      h += '<tr' + (empty ? ' class="bprp-empty"' : '') + '><td>' + esc(mon[i]) + '</td><td>' + (empty ? dash : num(x.sessions)) + '</td><td>' + (empty ? dash : num(x.hours, 1)) +
        '</td><td>' + (empty ? dash : num(x.matches)) + '</td><td>' + (x.shuttles == null ? dash : num(x.shuttles)) + '</td><td>' + (x.ledgerSessions ? esc(money(x.charged)) : dash) +
        '</td><td>' + (x.ledgerSessions ? esc(money(x.paid)) : dash) + '</td></tr>';
    });
    const tot = d.total;
    h += '<tr class="bprp-tot"><td>' + esc(t('c_total')) + '</td><td>' + num(tot.sessions) + '</td><td>' + num(tot.hours, 1) + '</td><td>' + num(tot.matches) + '</td><td>' +
      (tot.shuttles == null ? dash : num(tot.shuttles)) + '</td><td>' + (tot.ledgerSessions ? esc(money(tot.charged)) : dash) + '</td><td>' + (tot.ledgerSessions ? esc(money(tot.paid)) : dash) + '</td></tr>';
    return h + '</tbody></table></div>';
  }

  /** Báo cáo dạng chữ (gửi Zalo, dán vào sổ). */
  function reportText(d) {
    const tot = d.total, mon = t('mon'), L0 = [];
    L0.push(tf('x_title', { y: d.year, club: (st.ctx && st.ctx.clubName) || '' }));
    if (d.since) L0.push(tf('x_since', { d: fmtDate(d.since), age: ageText(d.since) }));
    L0.push(tf('x_main', { s: num(tot.sessions), h: num(tot.hours, 1), n: num(tot.matches), v: num(tot.visits) }));
    if (tot.shuttles != null && tot.shuttles > 0) L0.push(tf('x_sh', { q: num(tot.shuttles), t: num(tot.shuttles / TUBE, 1), m: money(tot.shuttleCost) }));
    if (tot.ledgerSessions) {
      L0.push(tf('x_money', { c: money(tot.court), w: money(tot.water), cost: money(tot.court + tot.shuttleCost + tot.water) }));
      L0.push(tf('x_chg', { chg: money(tot.charged), paid: money(tot.paid) }));
    }
    if (d.tours.count) L0.push(tf('x_tour', { n: num(d.tours.count), m: num(d.tours.matches), c: num(d.tours.complaints) }));
    if (tot.extraOpened) L0.push(tf('x_extra', { o: num(tot.extraOpened), x: num(tot.extraDisputed), r: num(tot.extraRejected) }));
    const rows = d.months.map((x, i) => (!x.matches && !x.ledgerSessions) ? '' : tf('x_month', {
      m: mon[i], s: num(x.sessions), h: num(x.hours, 1), n: num(x.matches),
      sh: x.shuttles ? tf('x_month_sh', { q: num(x.shuttles) }) : '', chg: x.ledgerSessions ? tf('x_month_chg', { m: money(x.charged) }) : ''
    })).filter(Boolean);
    if (rows.length) { L0.push(''); L0.push(t('x_months')); rows.forEach(x => L0.push(x)); }
    return L0.join('\n');
  }

  function bodyHtml() {
    const d = data();
    if (st.loading && !d) return '<p class="bprp-p mut">' + esc(t('loading')) + '</p>';
    if (st.err && !d) return '<p class="bprp-p">' + esc(t('err')) + '</p><button type="button" class="sec sm" data-act="reload">' + esc(t('retry')) + '</button>';
    if (!d) return '';
    const tot = d.total;
    const years = (d.years && d.years.length > 1) ? '<div class="chip-row" style="margin:8px 0">' + d.years.map(y =>
      '<button type="button" class="chip-opt' + (y === st.year ? ' on' : '') + '" data-year="' + y + '">' + y + '</button>').join('') + '</div>' : '';
    let h = sinceHtml(d) + years;
    h += '<div class="bprp-tiles" id="bprpTiles">' +
      tile(t('t_ses'), num(tot.sessions)) +
      tile(t('t_hours'), hours(tot.hours), tf('t_play', { h: hours(tot.playHours) })) +
      tile(t('t_matches'), num(tot.matches)) +
      tile(t('t_visits'), num(tot.visits)) +
      tile(t('t_shuttles'), tot.shuttles == null ? t('dash') : tf('t_shuttles_v', { n: num(tot.shuttles) }), tot.shuttles ? tf('t_tubes', { n: num(tot.shuttles / TUBE, 1) }) : '') +
      tile(t('t_charged'), tot.ledgerSessions ? money(tot.charged) : t('dash'), tot.ledgerSessions ? tf('t_paid', { m: money(tot.paid) }) : '') + '</div>';
    h += tableHtml(d) + moneyHtml(d) + shuttleHtml(d) + tourHtml(d);
    h += '<p class="bprp-note">' + esc(t('notes')) + '</p>';
    h += '<div class="bprp-acts"><button type="button" class="sec sm" data-act="copy" id="bprpCopy">' + esc(t('copy')) + '</button>' +
      '<button type="button" class="sec sm" data-act="reload">' + esc(st.loading ? t('loading') : t('reload')) + '</button></div>';
    return h;
  }

  function render() {
    const el = st.el;
    if (!el || (typeof document !== 'undefined' && !document.body.contains(el))) return;
    el.innerHTML = '<div class="card bprp" id="bprpCard"><details' + (st.open ? ' open' : '') + '><summary><span>' + esc(t('title')) + '</span><span class="bprp-chev">›</span></summary>' +
      '<p class="bprp-sub mut">' + esc(t('sub')) + '</p>' + (st.open ? bodyHtml() : '') + '</details></div>';
    const det = el.querySelector('details');
    if (det) det.addEventListener('toggle', function () {
      if (det.open === st.open) return;
      st.open = det.open;
      if (st.open) { render(); load(false); } else render();
    });
  }

  function onClick(e) {
    const b = e.target && e.target.closest ? e.target.closest('[data-act],[data-year]') : null;
    if (!b) return;
    if (b.getAttribute('data-year')) {
      st.year = Number(b.getAttribute('data-year'));
      render();
      load(false);
      return;
    }
    const act = b.getAttribute('data-act');
    if (act === 'reload') {
      if (st.ctx && typeof st.ctx.flush === 'function') st.ctx.flush();
      load(true);
    } else if (act === 'copy') {
      const d = data();
      if (d && st.ctx && typeof st.ctx.share === 'function') st.ctx.share(reportText(d));
    }
  }
  function onChange(e) {
    const i = e.target;
    if (!i || !i.getAttribute || !i.getAttribute('data-pref')) return;
    const p = prefs(), v = Number(i.value);
    p[i.getAttribute('data-pref')] = v > 0 ? v : 0;
    savePrefs(p);
    const out = st.el && st.el.querySelector('#bprpShOut'), d = data();
    if (out && d) out.innerHTML = shuttleOutHtml(d);
  }

  function card(el, ctx) {
    if (!el || !ctx) return;
    injectStyle();
    const key = String(ctx.clubName || '') + '|' + String(ctx.lang || '');
    if (key.split('|')[0] !== st.key.split('|')[0]) {
      st.cache = Object.create(null); st.open = false; st.err = false; st.loading = false; st.seq++;
      st.year = new Date().getFullYear();
    }
    st.key = key; st.el = el; st.ctx = ctx;
    if (!st.year) st.year = new Date().getFullYear();
    el.onclick = onClick;
    el.onchange = onChange;
    render();
    if (st.open) load(false);
  }

  return { card, _test: { ageText, reportText: d => reportText(d), shuttleStats, st, T } };
}));
