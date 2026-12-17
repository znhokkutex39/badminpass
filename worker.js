/*
 * Cloudflare Worker — đồng bộ CLB Cầu lông (Giai đoạn 0)
 *
 * Thay đổi so với bản trước:
 *  1. Lưu NGUYÊN bản ghi app gửi lên (cột data_json) và trả về nguyên bản ghi (cờ full:true).
 *     Trước đây chỉ lưu vài cột nên mất giới tính, trình độ, ngày có mặt, khoá cặp, hệ số G...
 *  2. "Kết thúc buổi" (purgeMatches) không xoá thật: trận đã xong được chép vào club_match_archive,
 *     các trận trên bảng đồng bộ được đánh dấu xoá để mọi máy cùng dọn (cờ archived:true).
 *  3. Không tự tạo CLB khi gõ sai mã: chỉ tạo khi app gửi createClub:true (người dùng đã xác nhận).
 *  4. Xoá một bản ghi không ghi đè dữ liệu cũ (giữ để tra cứu).
 *  5. Ghi nhiều thay đổi trong một lần gọi D1 (batch).
 * Bản ghi cũ chưa có data_json vẫn đọc được như trước.
 *
 * Giai đoạn 2, bước 0 — khoá cửa vào:
 *  6. Chỉ trình duyệt mở từ trang app (ALLOWED_ORIGINS) mới gọi được; trang lạ bị từ chối (403).
 *  7. Sai khoá CLB nhiều lần: khoá IP 15 phút; CLB bị dò từ nhiều IP thì chặn các IP đã sai.
 *  8. Mỗi IP tạo tối đa 5 CLB/ngày.
 *  9. Giới hạn kích thước từng bản ghi.
 * Bảng auth_guard tự tạo, không cần chạy thêm lệnh SQL.
 *
 * Giai đoạn 2, bước 1 — ID toàn cầu cho VĐV (app không đổi gì):
 * 10. Mỗi VĐV thành viên (không phải khách) được máy chủ cấp một ID toàn cầu "bp_" + 16 ký tự,
 *     ghi ở bảng players; club_player_links nối (CLB, mã VĐV trong CLB) → ID toàn cầu.
 *     Sau này một người đi nhiều CLB sẽ được nối về một ID (khi có tài khoản VĐV).
 * 11. Mỗi trận đã xong được ghi thêm 1 dòng cho từng VĐV ở bảng match_players
 *     (thắng/thua, điểm, có phải khách không). Không lưu tên trong bảng này.
 *     Xem trận theo ID toàn cầu: match_players JOIN club_player_links ON (club_id, player_id).
 * 12. Phần ghi ID chạy riêng sau khi đồng bộ đã lưu xong: nếu lỗi, đồng bộ vẫn chạy bình thường,
 *     chạy lại migrations/0002_global_ids.sql để bù.
 * Các bảng mới tự tạo khi Worker khởi động.
 *
 * Giai đoạn 2, bước 2 — tài khoản (trang account.html, chưa nối vào CLB):
 * 13. Đăng nhập do Firebase Authentication lo (Google, email + mật khẩu). Worker chỉ kiểm tra
 *     mã đăng nhập (ID token RS256) bằng khoá công khai của Google, không cần thư viện.
 * 14. Bảng accounts chỉ giữ mã tài khoản Firebase, cách đăng nhập, ngày đồng ý chính sách và
 *     xác nhận đủ 16 tuổi. KHÔNG lưu email, tên, ảnh (Firebase giữ).
 * 15. /api/account/session: tạo tài khoản lần đầu (phải đã xác minh email, đồng ý chính sách,
 *     qua Turnstile nếu đã đặt TURNSTILE_SECRET) hoặc trả thông tin tài khoản.
 *     /api/account/delete: xoá tài khoản, chỉ khi vừa đăng nhập trong 5 phút.
 *
 * Giai đoạn 2, bước 3a — mã riêng cho từng máy:
 * 16. /api/club/login: đúng mật khẩu CLB → cấp mã máy "bpd_…" (ngẫu nhiên 256 bit). Máy chủ chỉ giữ
 *     bản băm SHA-256 của mã (bảng club_devices). Tạo CLB mới cũng qua đây (createClub:true).
 * 17. /api/sync, /api/restore nhận deviceToken thay cho clubKey. clubKey vẫn dùng được (máy chưa cập nhật).
 *     Mã sai → BAD_TOKEN (tính vào khoá IP); máy bị gỡ → DEVICE_REVOKED.
 * 18. /api/club/logout: xoá mã của máy đang đăng xuất.
 *
 * Gói lớn (bước 3b, 3c, lõi bước 4):
 * 19. Chủ CLB: /api/club/claim (tài khoản + mật khẩu CLB hiện tại → nhận CLB, đặt mật khẩu mới một lần),
 *     /api/club/password. Mật khẩu mới băm PBKDF2 (20.000 vòng, chỉ chạy lúc đăng nhập/đổi mật khẩu).
 * 20. /api/club/account-login: chủ CLB và người điều hành vào CLB bằng tài khoản (quên mật khẩu CLB cũng vào được).
 * 21. Người điều hành: /api/club/invite (chủ tạo link, 72 giờ, dùng 1 lần), /api/club/invite-info, /api/club/join (phải có tài khoản).
 *     /api/club/staff, /api/club/remove: chủ xem và gỡ người, gỡ máy.
 * 22. VĐV: /api/player/join-request (xin vào CLB), /api/club/requests + /api/club/decide (chủ/người điều hành duyệt,
 *     nối tài khoản với tên VĐV trong CLB), /api/player/me (CLB, Elo cuối buổi, trận), /api/player/leave.
 * 23. /api/club/sheets: sao lưu Google Sheets đi qua máy chủ bằng mã bí mật SHEETS_RELAY_SECRET, máy không cần mật khẩu CLB.
 *
 * Thẻ trình độ + trang kết quả giao lưu:
 * 24. /api/player/card (tài khoản): VĐV bật/tắt/đổi link thẻ trình độ, tự đặt tên hiện trên thẻ.
 *     /api/public/card: ai có link đều xem được (Elo cuối buổi, số trận, thắng, độ tin cậy) — không có tên CLB,
 *     không có tên người khác.
 * 25. /api/club/share (mã máy): CLB tạo/thu hồi trang kết quả một buổi (ảnh chụp dữ liệu do app gửi, đã lọc lại).
 *     /api/public/share: ai có link đều xem được. Link là chuỗi ngẫu nhiên 144 bit, không đoán được.
 * 26. Chống gian lận thẻ: chỉ tính trình độ, số trận, độ tin cậy từ CLB "đủ điều kiện" (có chủ CLB, ít nhất
 *     8 VĐV khác nhau không phải khách, ít nhất 3 ngày có trận). Trận ở CLB khác ghi riêng một dòng.
 * 27. Trận tự ghi (/api/player/self): VĐV ghi trận đánh ở nơi không dùng app, tối đa 10 trận/ngày; đối thủ mở
 *     link/QR (/api/public/confirm) để xác nhận hoặc báo sai trong 7 ngày.
 *     QUY TẮC: trận tự ghi CHỈ LÀ LỊCH SỬ THI ĐẤU. Không bao giờ đưa vào Elo, bậc trình độ, độ tin cậy, số trận CLB
 *     hay xếp hạng liên CLB (μ/σ) sau này, để VĐV không ghi bừa để tăng hoặc cố tình làm giảm điểm.
 * 28. Lịch sử Elo (elo_history): mỗi lần app gửi ảnh chụp Elo MỚI (eloSnapshot.at đổi; app gửi sau mỗi lần Elo đổi,
 *     không chỉ cuối buổi), lưu Elo từng VĐV theo ngày (giữ 400 ngày, chỉ ghi dòng có Elo đổi). Thẻ trình độ hiện Elo cao nhất 6 tháng ở các CLB đủ điều kiện, để không ai cố tình
 *     thua cho tụt bậc mà qua mắt ban tổ chức giải.
 *     Elo CLB bản 2 (app chấm lại toàn bộ lịch sử): ảnh chụp có thêm v=2, since (ngày CLB đổi cách tính) và s (± từng
 *     người). "Cao nhất 6 tháng" chỉ lấy lịch sử từ since trở đi (không trộn Elo cách tính cũ); thẻ hiện Elo ± và độ
 *     tin cậy không cao hơn mức ± cho phép. Xét hạng giải và ghép trận luôn dùng Elo, không trừ ±.
 *     Máy CLB hỏi /api/club/link (status) nhận thêm rt: Điểm BadminPass (≥ 10 trận) của VĐV đã nối tài khoản,
 *     làm điểm xuất phát Elo cho người mới vào CLB.
 * 29. Mã QR cho khách: máy CLB mở mã theo ngày (/api/club/checkin, mã máy). Khách quét → checkin.html →
 *     /api/public/checkin (cần tài khoản): máy chủ tạo VĐV khách trong CLB (đồng bộ về các máy như mọi bản ghi),
 *     kèm trình độ lấy từ thẻ; Elo khách cố định = số cao hơn giữa Elo hiện tại và Elo cao nhất 6 tháng.
 *     club_visits giữ liên kết tài khoản ↔ VĐV khách (400 ngày) để thẻ hiện lịch sử giao lưu có CLB chứng kiến.
 *     Thành viên CLB (đã nối tài khoản) quét mã: không tạo khách, tự tích "có mặt" cho chính VĐV đó.
 * 30. Tìm CLB: chủ CLB tự bật hồ sơ công khai (/api/club/profile): khu vực, sân, lịch, trình độ, nhận khách, liên hệ,
 *     vị trí (làm tròn ~100 m). /api/public/clubs: ai cũng tìm được (chữ, khu vực, ngày, trình độ, gần tôi), kèm số liệu
 *     tự động (thành viên, số buổi 30 ngày, lần đánh gần nhất, CLB đủ điều kiện). CLB lộ ra bằng mã công khai (pid),
 *     không lộ mã đăng nhập CLB; xin vào CLB từ danh bạ dùng pid.
 * 37. Tin nhắn và bảng thông báo: thành viên (đã nối, đang chờ duyệt hoặc đã có tin) nhắn CLB qua /api/player/msg;
 *     chủ CLB, người điều hành đọc/trả lời, đăng thông báo qua /api/club/msg. /api/club/info có unreadMsgs.
 *     Tin giữ 180 ngày, tối đa 1000 ký tự, 30 tin/ngày/người; thông báo giữ 30 cái mới nhất. Thông báo chỉ thành viên đã nối thấy.
 * 36. Nối tài khoản với VĐV có sẵn: máy CLB (/api/club/link, mã máy) tạo mã cho một VĐV trong danh sách (hạn 7 ngày,
 *     dùng 1 lần, mở lại dùng lại mã còn hạn); /api/public/link xem trước; /api/player/link nối: tài khoản nhận luôn
 *     lịch sử trận, Elo của VĐV đó. Tài khoản đang nối với VĐV khác trong cùng CLB thì chuyển sang. "status" cho máy CLB
 *     biết VĐV nào đã nối (dấu ✓), "unlink" gỡ nối.
 * 35. Giải đấu: /api/tour/manage (ban tổ chức, cần tài khoản), /api/tour/ref (trọng tài, link có mã), /api/public/tournament
 *     (giai.html: xem, đăng ký). Xem chú thích "Giải đấu (Phần 3)" bên dưới.
 * 34. Điểm BadminPass (điểm chung giữa các CLB): mô hình Weng–Lin (Bradley–Terry đầy đủ, như OpenSkill), mỗi người có
 *     μ (điểm) và σ (độ bất định). Chỉ dùng trận CÓ NGƯỜI CHỨNG KIẾN: match_players ở CLB đủ điều kiện (buổi CLB, khách
 *     quét mã) và trận giải. Không dùng trận tự ghi, trận đánh thêm, trận giao lưu nhập về (đã có ở CLB chủ nhà).
 *     Người = tài khoản ("u:uid") nếu đã nối, không thì ID toàn cầu ("g:gid"); khách không có tài khoản: điểm cố định theo
 *     trình độ ước lượng, không cập nhật. Tính dần khi đồng bộ (tối đa 40 trận/lần), theo thứ tự thời gian của từng CLB.
 *     Hiển thị: 1000 + (μ − 25) × 59 (cùng thang với Elo 400 điểm), ± 59σ. club_links nối các CLB có chung người chơi
 *     → thẻ biết "đã đối chiếu với N CLB" hay "chưa đối chiếu".
 * 33. Giao lưu 2 CLB: CLB chủ nhà mở mã giao lưu (mã khách kèm tên CLB khách). Khách chọn đội (CLB khách / khác).
 *     Trận ở CLB chủ nhà ghi như buổi thường. Chủ CLB khách (/api/club/exchange) xem các buổi có thành viên của mình
 *     làm khách và nhập kết quả về CLB mình: thành viên nối với VĐV của CLB khách, người của CLB chủ nhà thành khách
 *     (Elo cố định từ ảnh chụp Elo của CLB chủ nhà), trận ext = "exchange", nửa Elo, không tính tiền, không xếp lượt.
 * 32. VĐV tự do: tự chọn trình độ ước lượng ở trang Tài khoản (/api/player/prefs). Chỉ dùng khi chưa có trình độ từ CLB:
 *     điền sẵn khi quét mã khách, thẻ ghi rõ "tự đánh giá". Không bao giờ tính như trình độ thật.
 * 31. Trận đánh thêm (ngoài giờ CLB): thành viên tạo trận (/api/player/extra) → mã QR 30 phút (checkin.html, mode extra)
 *     → người tạo nhập tỉ số → một người bên thua (không phải người nhập) xác nhận → CHỦ CLB DUYỆT (/api/club/extra).
 *     Duyệt: chỉ trận đôi, cả 4 người là thành viên CLB, mỗi người tối đa 10 trận được duyệt trong 7 ngày. Trận được duyệt
 *     vào club_matches với ext = "extra", half = true: app tính nửa Elo, không đưa vào tính tiền, xếp lượt, tổng kết buổi;
 *     máy chủ không đưa vào match_players (không tính số trận thẻ, điều kiện CLB, điểm chung). Trận có người ngoài CLB
 *     hoặc trận đơn chỉ là lịch sử.
 */

const CORS_HEADERS = {
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, x-club-key",
  "Access-Control-Max-Age": "86400"
};
// Trang được phép gọi máy chủ. Thêm trang khác bằng biến ALLOWED_ORIGINS trong wrangler.toml (cách nhau dấu phẩy).
// app.badminpass.com: địa chỉ chính; bocthamcaulong…workers.dev: địa chỉ cũ, giữ trong thời gian chuyển
const DEFAULT_ORIGINS = "https://app.badminpass.com,https://bocthamcaulong.touanfamu.workers.dev";

const GUARD_WINDOW_MS = 15 * 60 * 1000;   // cửa sổ đếm lần sai
const GUARD_LOCK_MS = 15 * 60 * 1000;     // thời gian khoá
const IP_MAX_FAILS = 10;                  // một IP sai 10 lần trong 15 phút → khoá IP đó
const CLUB_MAX_FAILS = 30;                // một CLB bị sai 30 lần (mọi IP) → chặn mọi IP đã từng sai với CLB này
const CREATE_PER_IP_DAY = 5;              // mỗi IP tạo tối đa 5 CLB/ngày
const ACCOUNTS_PER_IP_DAY = 50;           // mỗi IP tạo tối đa 50 tài khoản/ngày (cả CLB đăng ký chung Wi-Fi sân)
const MAX_RECORD_BYTES = 16 * 1024;       // VĐV, trận
const MAX_META_BYTES = 256 * 1024;        // cấu hình CLB (có bảng tiền các ca)

const MAX_CHANGES = 500;               // mỗi lần đồng bộ app gửi tối đa 40
const ARCHIVE_DEFAULT_DAYS = 120;      // /api/restore trả lịch sử trận trong khoảng này nếu app không nói
const ARCHIVE_MAX_ROWS = 5000;
// Tài khoản (Firebase Authentication)
const DEFAULT_FIREBASE_PROJECT = "badminpass";
const FIREBASE_CERTS_URL = "https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com";
const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
const CONSENT_VERSION = "2026-12-10";        // đổi khi privacy.html / terms.html đổi nội dung chính
// Bản trước: app cũ còn trong bộ nhớ đệm (chưa gửi `cv`) vẫn tạo được tài khoản và không bị hỏi đồng ý mãi
const CONSENT_PREV = "2026-11-29";
const REAUTH_MAX_AGE_S = 300;                // xoá tài khoản: phải đăng nhập lại trong 5 phút
const CLOCK_SKEW_S = 60;
const DEVICE_IDLE_DROP_MS = 180 * 24 * 3600 * 1000;   // máy không dùng 180 ngày: tự xoá mã
const PBKDF2_ITER = 20000;
const INVITE_TTL_MS = 72 * 3600 * 1000;
const NEW_KEY_MIN = 8;
const DEFAULT_SHEET_URL = "https://script.google.com/macros/s/AKfycbzt58MRQMGJnELbs8Nsh6nnRvEZ9-QZM1Cs8pw73xahhH-u2ZpDZDfOOGe_8O71FhrT/exec";
const TOMBSTONE_KEEP_MS = 30 * 24 * 3600 * 1000; // dấu xoá giữ 30 ngày để máy offline lâu vẫn nhận được

async function hashKey(clubId, secret) {
  const data = new TextEncoder().encode(`${clubId}:${secret}`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function jsonRes(obj, status = 200) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

function parseArr(text) {
  if (!text) return null;
  try { const v = JSON.parse(text); return Array.isArray(v) ? v : null; } catch { return null; }
}

function parseObj(text) {
  if (!text) return null;
  try {
    const v = JSON.parse(text);
    return (v && typeof v === "object" && !Array.isArray(v)) ? v : null;
  } catch {
    return null;
  }
}

function isDateKey(s) {
  return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

function dateKeyDaysAgo(days) {
  return new Date(Date.now() - days * 24 * 3600 * 1000).toISOString().slice(0, 10);
}

/* ---------- Khoá cửa vào ---------- */

function allowedOrigins(env) {
  return String((env && env.ALLOWED_ORIGINS) || DEFAULT_ORIGINS)
    .split(",").map(s => s.trim().replace(/\/+$/, "")).filter(Boolean);
}

/** null = không có Origin (công cụ, không phải trình duyệt); true/false = trang có được phép không */
function originAllowed(request, env) {
  const o = request.headers.get("Origin");
  if (!o) return null;
  return allowedOrigins(env).includes(o.replace(/\/+$/, ""));
}

function withCors(res, request, env) {
  // Nâng cấp WebSocket (đường cao tốc): trả nguyên, không dựng lại (Response 101 phải giữ webSocket)
  if (res.status === 101 || res.webSocket) return res;
  const h = new Headers(res.headers);
  for (const [k, v] of Object.entries(CORS_HEADERS)) h.set(k, v);
  const o = request.headers.get("Origin");
  if (o && originAllowed(request, env)) h.set("Access-Control-Allow-Origin", o);
  h.set("Vary", "Origin");
  return new Response(res.body, { status: res.status, headers: h });
}

/* Bảng Worker tự tạo (giống schema.sql). Một lần gọi D1 mỗi lần Worker khởi động. */
const AUTO_SCHEMA = [
  "CREATE TABLE IF NOT EXISTS auth_guard (k TEXT PRIMARY KEY, fails INTEGER NOT NULL DEFAULT 0, window_start INTEGER NOT NULL DEFAULT 0, locked_until INTEGER NOT NULL DEFAULT 0)",
  `CREATE TABLE IF NOT EXISTS players (
  gid TEXT PRIMARY KEY,
  kind TEXT NOT NULL DEFAULT 'club',
  home_club TEXT NOT NULL,
  display_name TEXT NOT NULL DEFAULT '',
  gender TEXT,
  account_uid TEXT,
  merged_into TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS club_player_links (
  club_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  gid TEXT NOT NULL,
  linked_at INTEGER NOT NULL,
  how TEXT NOT NULL DEFAULT 'auto',
  PRIMARY KEY (club_id, player_id)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_links_gid ON club_player_links (gid)",
  `CREATE TABLE IF NOT EXISTS match_players (
  club_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  side TEXT NOT NULL,
  slot INTEGER NOT NULL,
  player_id TEXT NOT NULL,
  match_date TEXT NOT NULL,
  is_guest INTEGER NOT NULL DEFAULT 0,
  won INTEGER NOT NULL DEFAULT 0,
  pts_for INTEGER,
  pts_against INTEGER,
  played_at INTEGER,
  PRIMARY KEY (club_id, match_id, side, slot)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_mp_player ON match_players (club_id, player_id, match_date)",
  `CREATE TABLE IF NOT EXISTS player_cards (
  uid TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_cards_token ON player_cards (token)",
  `CREATE TABLE IF NOT EXISTS session_shares (
  token TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  share_key TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_shares_club ON session_shares (club_id, share_key)",
  `CREATE TABLE IF NOT EXISTS self_matches (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  match_date TEXT NOT NULL,
  place TEXT,
  me TEXT NOT NULL,
  partner TEXT,
  opp1 TEXT NOT NULL,
  opp2 TEXT,
  pts_for INTEGER NOT NULL,
  pts_against INTEGER NOT NULL,
  won INTEGER NOT NULL,
  confirm_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  answered_at INTEGER,
  created_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_self_uid ON self_matches (uid, created_at)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_self_code ON self_matches (confirm_code)",
  `CREATE TABLE IF NOT EXISTS elo_history (
  club_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  day TEXT NOT NULL,
  elo INTEGER NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (club_id, player_id, day)
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS club_checkins (
  token TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  day TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_checkins_club ON club_checkins (club_id)",
  `CREATE TABLE IF NOT EXISTS club_visits (
  club_id TEXT NOT NULL,
  day TEXT NOT NULL,
  uid TEXT NOT NULL,
  player_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, day, uid)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_visits_uid ON club_visits (uid)",
  `CREATE TABLE IF NOT EXISTS club_profiles (
  club_id TEXT PRIMARY KEY,
  pid TEXT NOT NULL,
  listed INTEGER NOT NULL DEFAULT 0,
  data_json TEXT NOT NULL,
  lat REAL,
  lng REAL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_pid ON club_profiles (pid)",
  `CREATE TABLE IF NOT EXISTS extra_matches (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  token TEXT NOT NULL,
  creator_uid TEXT NOT NULL,
  size INTEGER NOT NULL,
  day TEXT NOT NULL,
  status TEXT NOT NULL,
  data_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_extra_token ON extra_matches (token)",
  "CREATE INDEX IF NOT EXISTS idx_extra_club ON extra_matches (club_id, status)",
  `CREATE TABLE IF NOT EXISTS extra_players (
  id TEXT NOT NULL,
  uid TEXT NOT NULL,
  side TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (id, uid)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_extra_uid ON extra_players (uid, at)",
  `CREATE TABLE IF NOT EXISTS account_prefs (
  uid TEXT PRIMARY KEY,
  self_tier TEXT,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS club_exchanges (
  token TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  day TEXT NOT NULL,
  guest_name TEXT NOT NULL,
  created_at INTEGER NOT NULL
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS exchange_members (
  host_club TEXT NOT NULL,
  day TEXT NOT NULL,
  uid TEXT NOT NULL,
  player_id TEXT NOT NULL,
  team TEXT NOT NULL,
  home_club TEXT,
  imported INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (host_club, day, uid)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_exm_home ON exchange_members (home_club, imported)",
  `CREATE TABLE IF NOT EXISTS ratings (
  pkey TEXT PRIMARY KEY,
  mu REAL NOT NULL,
  sigma REAL NOT NULL,
  n INTEGER NOT NULL,
  clubs TEXT NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS rated_matches (
  club_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  at INTEGER NOT NULL,
  PRIMARY KEY (club_id, match_id)
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS club_links (
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  PRIMARY KEY (a, b)
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS tournaments (
  id TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  owner_uid TEXT NOT NULL,
  ref_token TEXT NOT NULL,
  status TEXT NOT NULL,
  data_json TEXT NOT NULL,
  events_json TEXT NOT NULL,
  draw_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_tour_token ON tournaments (token)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_tour_ref ON tournaments (ref_token)",
  "CREATE INDEX IF NOT EXISTS idx_tour_owner ON tournaments (owner_uid, updated_at)",
  `CREATE TABLE IF NOT EXISTS t_entries (
  tid TEXT NOT NULL,
  id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  uid1 TEXT,
  uid2 TEXT,
  status TEXT NOT NULL,
  partner_code TEXT,
  seed INTEGER,
  data_json TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (tid, id)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_tent_uid1 ON t_entries (uid1)",
  "CREATE INDEX IF NOT EXISTS idx_tent_uid2 ON t_entries (uid2)",
  `CREATE TABLE IF NOT EXISTS t_matches (
  tid TEXT NOT NULL,
  id TEXT NOT NULL,
  event_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  grp TEXT NOT NULL,
  round INTEGER NOT NULL,
  slot INTEGER NOT NULL,
  a TEXT NOT NULL,
  b TEXT NOT NULL,
  court TEXT NOT NULL,
  time TEXT NOT NULL,
  status TEXT NOT NULL,
  games_json TEXT NOT NULL,
  winner TEXT,
  data_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (tid, id)
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS t_log (
  tid TEXT NOT NULL,
  at INTEGER NOT NULL,
  uid TEXT,
  action TEXT NOT NULL,
  detail TEXT
)`,
  "CREATE INDEX IF NOT EXISTS idx_tlog ON t_log (tid, at)",
  `CREATE TABLE IF NOT EXISTS club_devices (
  token_hash TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  uid TEXT,
  via TEXT NOT NULL,
  label TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  revoked_at INTEGER
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_devices_club ON club_devices (club_id)",
  `CREATE TABLE IF NOT EXISTS club_members (
  club_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  role TEXT NOT NULL,
  email TEXT,
  added_at INTEGER NOT NULL,
  added_by TEXT,
  PRIMARY KEY (club_id, uid)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_members_uid ON club_members (uid)",
  `CREATE TABLE IF NOT EXISTS club_invites (
  code_hash TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  role TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_by TEXT,
  used_at INTEGER
) WITHOUT ROWID`,
  `CREATE TABLE IF NOT EXISTS join_requests (
  club_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  status TEXT NOT NULL,
  decided_by TEXT,
  decided_at INTEGER,
  player_id TEXT,
  PRIMARY KEY (club_id, uid)
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_join_uid ON join_requests (uid)",
  `CREATE TABLE IF NOT EXISTS accounts (
  uid TEXT PRIMARY KEY,
  provider TEXT,
  consent_version TEXT NOT NULL,
  consent_at INTEGER NOT NULL,
  age16_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL
) WITHOUT ROWID`,
  // Mã QR nối tài khoản với một VĐV có sẵn trong CLB (giữ lịch sử trận, Elo)
  `CREATE TABLE IF NOT EXISTS link_invites (
  token TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_uid TEXT,
  used_at INTEGER
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_link_inv_player ON link_invites (club_id, player_id)",
  // Tin nhắn riêng giữa một thành viên và CLB (chủ CLB, người điều hành đọc và trả lời)
  `CREATE TABLE IF NOT EXISTS club_messages (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  from_club INTEGER NOT NULL DEFAULT 0,
  author_uid TEXT,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  read_at INTEGER
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_msg_thread ON club_messages (club_id, uid, created_at)",
  "CREATE INDEX IF NOT EXISTS idx_msg_uid ON club_messages (uid, created_at)",
  // Bảng thông báo của CLB
  `CREATE TABLE IF NOT EXISTS club_notices (
  id TEXT PRIMARY KEY,
  club_id TEXT NOT NULL,
  body TEXT NOT NULL,
  author_uid TEXT,
  created_at INTEGER NOT NULL
) WITHOUT ROWID`,
  "CREATE INDEX IF NOT EXISTS idx_notice_club ON club_notices (club_id, created_at)",
  // Sao lưu Google Sheets: máy chủ tự gửi bù mỗi đêm (srv_at: mốc trận đã gửi; dev_at: lần máy CLB gửi đủ thành công)
  `CREATE TABLE IF NOT EXISTS sheet_backup (
  club_id TEXT PRIMARY KEY,
  srv_at INTEGER NOT NULL DEFAULT 0,
  dev_at INTEGER NOT NULL DEFAULT 0,
  ok_at INTEGER NOT NULL DEFAULT 0,
  try_at INTEGER NOT NULL DEFAULT 0,
  fails INTEGER NOT NULL DEFAULT 0,
  n INTEGER NOT NULL DEFAULT 0,
  err TEXT
) WITHOUT ROWID`,
  // Google Sheets trả lời chậm / không tới được khi máy CLB gửi: máy chủ nhận việc và gửi bù ở lượt Cron kế tiếp
  "CREATE TABLE IF NOT EXISTS sheet_due (club_id TEXT PRIMARY KEY, due_at INTEGER NOT NULL) WITHOUT ROWID"
];

let schemaReady = false;
async function ensureGuard(env) {
  if (schemaReady) return;
  try {
    await env.DB.batch(AUTO_SCHEMA.map(s => env.DB.prepare(s)));
  } catch (e) {
    // Bảng ID toàn cầu tạo lỗi: vẫn phải có auth_guard để máy chủ chạy; phần ID tự bỏ qua (có try/catch riêng)
    console.error("auto schema failed", e && e.message);
    await env.DB.prepare(AUTO_SCHEMA[0]).run();
  }
  schemaReady = true;
}

/** Đọc trạng thái khoá của IP, của CLB và lượt sai của IP với CLB này (một lần đọc). */
async function guardState(env, ip, clubId) {
  await ensureGuard(env);
  const keys = ["ip:" + ip, "club:" + clubId, "ipclub:" + ip + ":" + clubId];
  const rs = await env.DB.prepare("SELECT k, fails, window_start, locked_until FROM auth_guard WHERE k IN (?, ?, ?)")
    .bind(...keys).all();
  const by = {};
  for (const r of (rs.results || [])) by[r.k] = r;
  return { ip: by[keys[0]], club: by[keys[1]], ipClub: by[keys[2]] };
}

function guardBlocked(st, now) {
  if (st.ip && st.ip.locked_until > now) return st.ip.locked_until;
  // CLB đang bị dò: chặn những IP đã sai với CLB này; máy đang dùng đúng khoá vẫn vào được
  if (st.club && st.club.locked_until > now && st.ipClub && st.ipClub.window_start > now - GUARD_WINDOW_MS) return st.club.locked_until;
  return 0;
}

function failStmt(env, k, max, now) {
  return env.DB.prepare(`
    INSERT INTO auth_guard (k, fails, window_start, locked_until) VALUES (?1, 1, ?2, CASE WHEN 1 >= ?3 THEN ?2 + ?4 ELSE 0 END)
    ON CONFLICT(k) DO UPDATE SET
      fails = CASE WHEN auth_guard.window_start < ?2 - ?5 THEN 1 ELSE auth_guard.fails + 1 END,
      window_start = CASE WHEN auth_guard.window_start < ?2 - ?5 THEN ?2 ELSE auth_guard.window_start END,
      locked_until = CASE
        WHEN (CASE WHEN auth_guard.window_start < ?2 - ?5 THEN 1 ELSE auth_guard.fails + 1 END) >= ?3 THEN ?2 + ?4
        ELSE auth_guard.locked_until END
  `).bind(k, now, max, GUARD_LOCK_MS, GUARD_WINDOW_MS);
}

async function recordFail(env, ip, clubId, now) {
  await env.DB.batch([
    failStmt(env, "ip:" + ip, IP_MAX_FAILS, now),
    failStmt(env, "club:" + clubId, CLUB_MAX_FAILS, now),
    failStmt(env, "ipclub:" + ip + ":" + clubId, 1e9, now)
  ]);
}

/** Đếm số CLB một IP đã tạo trong 24 giờ. Trả về true nếu còn được tạo. */
async function allowCreate(env, ip, now) {
  return allowPerDay(env, "create:" + ip, CREATE_PER_IP_DAY, now);
}

/** Bộ đếm theo ngày trong auth_guard: còn dưới max thì cộng 1 và trả true. */
async function allowPerDay(env, k, max, now) {
  await ensureGuard(env);
  const r = await env.DB.prepare("SELECT fails, window_start FROM auth_guard WHERE k = ?").bind(k).first();
  const day = 24 * 3600 * 1000;
  if (r && r.window_start > now - day && r.fails >= max) return false;
  await env.DB.prepare(`
    INSERT INTO auth_guard (k, fails, window_start, locked_until) VALUES (?1, 1, ?2, 0)
    ON CONFLICT(k) DO UPDATE SET
      fails = CASE WHEN auth_guard.window_start < ?2 - ?3 THEN 1 ELSE auth_guard.fails + 1 END,
      window_start = CASE WHEN auth_guard.window_start < ?2 - ?3 THEN ?2 ELSE auth_guard.window_start END
  `).bind(k, now, day).run();
  return true;
}

function hexOf(buf) {
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

async function pbkdf2Hex(key, saltHex, iter) {
  const salt = new Uint8Array(saltHex.match(/../g).map(h => parseInt(h, 16)));
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(key), "PBKDF2", false, ["deriveBits"]);
  return hexOf(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter }, k, 256));
}

/** Băm mật khẩu CLB mới: pbkdf2$<vòng>$<muối>$<băm> */
async function hashNewKey(key) {
  const salt = hexOf(crypto.getRandomValues(new Uint8Array(16)));
  return "pbkdf2$" + PBKDF2_ITER + "$" + salt + "$" + (await pbkdf2Hex(key, salt, PBKDF2_ITER));
}

const isPbkdf2 = h => typeof h === "string" && h.startsWith("pbkdf2$");

/** So mật khẩu với bản băm đã lưu (kiểu cũ SHA-256 hoặc PBKDF2). */
async function keyMatches(stored, clubId, key) {
  if (isPbkdf2(stored)) {
    const [, iter, salt, hash] = stored.split("$");
    return (await pbkdf2Hex(key, salt, Number(iter))) === hash;
  }
  return stored === (await hashKey(clubId, key));
}

async function verifyClub(env, clubId, clubKey, clubName, allowCreate, opts) {
  opts = opts || {};
  const expectedHash = await hashKey(clubId, clubKey);
  const existing = await env.DB.prepare(
    "SELECT club_id, secret_hash, club_name FROM clubs WHERE club_id = ?"
  ).bind(clubId).first();

  if (!existing) {
    if (!allowCreate) {
      return { ok: false, status: 404, code: "CLUB_NOT_FOUND", error: "Club not found" };
    }
    const name = String(clubName || clubId).slice(0, 80);
    await env.DB.prepare(
      "INSERT INTO clubs (club_id, secret_hash, club_name, updated_at) VALUES (?, ?, ?, ?)"
    ).bind(clubId, expectedHash, name, Date.now()).run();
    return { ok: true, isNew: true, clubName: name };
  }
  if (isPbkdf2(existing.secret_hash)) {
    // Mật khẩu mới (PBKDF2) chỉ kiểm tra lúc đăng nhập; app cũ gửi mật khẩu mỗi lần đồng bộ thì phải đăng nhập lại
    if (!opts.slowOk) return { ok: false, status: 401, code: "LOGIN_AGAIN", error: "Sign in again" };
    if (!(await keyMatches(existing.secret_hash, clubId, clubKey))) {
      return { ok: false, status: 401, code: "BAD_KEY", error: "Unauthorized clubKey" };
    }
  } else if (existing.secret_hash !== expectedHash) {
    return { ok: false, status: 401, code: "BAD_KEY", error: "Unauthorized clubKey" };
  }
  return { ok: true, isNew: false, clubName: existing.club_name || String(clubName || clubId) };
}

/* ---------- Mã riêng cho từng máy ---------- */

async function sha256Hex(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("");
}

function newDeviceToken() {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return "bpd_" + btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function verifyDevice(env, clubId, token, now) {
  if (!/^bpd_[A-Za-z0-9_-]{40,60}$/.test(token)) return { ok: false, status: 401, code: "BAD_TOKEN", error: "Unknown device" };
  const h = await sha256Hex(token);
  const row = await env.DB.prepare(
    "SELECT d.club_id, d.revoked_at, d.last_seen_at, c.club_name FROM club_devices d JOIN clubs c ON c.club_id = d.club_id WHERE d.token_hash = ?"
  ).bind(h).first();
  if (!row || row.club_id !== clubId) return { ok: false, status: 401, code: "BAD_TOKEN", error: "Unknown device" };
  if (row.revoked_at) return { ok: false, status: 401, code: "DEVICE_REVOKED", error: "This device was removed from the club" };
  // Ghi lần dùng gần nhất tối đa 1 lần/ngày (giữ hạn mức ghi D1)
  if (now - row.last_seen_at > 24 * 3600 * 1000) {
    await env.DB.prepare("UPDATE club_devices SET last_seen_at = ? WHERE token_hash = ?").bind(now, h).run();
  }
  return { ok: true, isNew: false, clubName: row.club_name, deviceHash: h };
}

function deviceLabel(body) {
  return String(body.deviceLabel || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 80);
}

/** Cấp mã máy mới; trả về mã (chỉ lần này), máy chủ giữ bản băm. */
async function issueDevice(env, clubId, uid, via, label, now, extra) {
  const token = newDeviceToken();
  const h = await sha256Hex(token);
  await env.DB.batch([
    env.DB.prepare(
      "INSERT INTO club_devices (token_hash, club_id, uid, via, label, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(h, clubId, uid || null, via, label, now, now),
    // Dọn mã của máy lâu không dùng
    env.DB.prepare("DELETE FROM club_devices WHERE club_id = ? AND last_seen_at < ?").bind(clubId, now - DEVICE_IDLE_DROP_MS)
  ].concat(extra || []));
  return { token, hash: h };
}

async function handleClubLogin(env, clubId, body, auth, now) {
  const d = await issueDevice(env, clubId, null, body.upgrade === true ? "upgrade" : "password", deviceLabel(body), now);
  return jsonRes({ ok: true, api: 4, deviceToken: d.token, clubName: auth.clubName, isNew: !!auth.isNew });
}

/* ---------- Đọc bản ghi: ưu tiên data_json, bản cũ thì dựng lại từ cột ---------- */

function legacyMaps(metaRow) {
  const bill = metaRow ? (parseObj(metaRow.bill_json) || {}) : {};
  return {
    g: (bill._gMap && typeof bill._gMap === "object") ? bill._gMap : null,
    t: (bill._tMap && typeof bill._tMap === "object") ? bill._tMap : null
  };
}

function playerFromRow(r, maps) {
  const d = stripEdit(parseObj(r.data_json));
  if (d) { d.id = r.player_id; return { data: d, full: true }; }
  const out = {
    id: r.player_id, name: r.name, present: r.present === 1,
    wait: r.wait, lateOffset: r.late_offset, last: r.last_seq
  };
  // Bản ghi cũ: giới tính/trình độ từng được giấu trong bill._gMap/_tMap
  if (maps && maps.g && maps.g[r.player_id]) out.g = maps.g[r.player_id];
  if (maps && maps.t && maps.t[r.player_id]) out.tier = maps.t[r.player_id];
  return { data: out, full: false };
}

function matchFromRow(r) {
  const d = stripEdit(parseObj(r.data_json));
  if (d) { d.id = r.match_id; return { data: d, full: true }; }
  let a = [], b = [];
  try { a = JSON.parse(r.a_json || "[]"); } catch {}
  try { b = JSON.parse(r.b_json || "[]"); } catch {}
  return {
    data: {
      id: r.match_id, date: r.match_date, round: r.round_num, court: r.court_num,
      status: r.status, a, b, sa: r.sa, sb: r.sb, win: r.win_side
    },
    full: false
  };
}

function metaFromRow(r) {
  const d = parseObj(r.data_json);
  if (d) return { data: d, full: true };
  return {
    data: {
      lang: r.lang, courts: r.courts, auto: r.auto_draw === 1,
      rebalanceQ: r.rebalance_q === 1, matchMode: r.match_mode,
      bill: parseObj(r.bill_json) || {}
    },
    full: false
  };
}

/* ---------- Ghi ---------- */

/* ---------- Không ghi đè nhầm ----------
 * Mỗi bản ghi VĐV / trận giữ "thời điểm sửa" (_e trong data_json, theo giờ máy chủ).
 * App mới gửi kèm e (giờ nó sửa, đã chỉnh theo giờ máy chủ): chỉ ghi khi e ≥ thời điểm sửa đang lưu — bản gửi lại muộn
 * (mạng yếu) hay bản sửa cũ hơn không đè bản mới hơn của máy khác. App cũ không gửi e: ghi như trước.
 * Máy chủ tự sửa (duyệt trận đánh thêm, khách quét QR, giải…) coi như sửa lúc now. */
const EDIT_SKEW_MS = 5000, EDIT_MAX_AGE_MS = 30 * 86400e3;
function editTime(ch, now) {
  if (!ch || !ch._client) return now;
  const e = Number(ch.e);
  if (!Number.isFinite(e) || e <= 0) return null;
  return Math.min(now + EDIT_SKEW_MS, Math.max(now - EDIT_MAX_AGE_MS, Math.round(e)));
}
function withEdit(obj, e) {
  if (e === null) return JSON.stringify(obj);
  const o = Object.assign({}, obj); o._e = e; return JSON.stringify(o);
}
function stripEdit(d) { if (d && typeof d === "object") delete d._e; return d; }

function playerStmt(env, clubId, ch, now) {
  const p = ch.data || {};
  const del = ch.del ? 1 : 0;
  const e = editTime(ch, now);
  return env.DB.prepare(`
    INSERT INTO club_players (club_id, player_id, name, present, wait, late_offset, last_seq, deleted, updated_at, data_json)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
    ON CONFLICT(club_id, player_id) DO UPDATE SET
      name        = CASE WHEN excluded.deleted = 1 THEN club_players.name        ELSE excluded.name        END,
      present     = CASE WHEN excluded.deleted = 1 THEN 0                        ELSE excluded.present     END,
      wait        = CASE WHEN excluded.deleted = 1 THEN club_players.wait        ELSE excluded.wait        END,
      late_offset = CASE WHEN excluded.deleted = 1 THEN club_players.late_offset ELSE excluded.late_offset END,
      last_seq    = CASE WHEN excluded.deleted = 1 THEN club_players.last_seq    ELSE excluded.last_seq    END,
      data_json   = CASE WHEN excluded.deleted = 1
                      THEN (CASE WHEN ?11 IS NULL THEN club_players.data_json ELSE json_set(COALESCE(club_players.data_json, '{}'), '$._e', ?11) END)
                      ELSE excluded.data_json END,
      deleted     = excluded.deleted,
      updated_at  = excluded.updated_at
    WHERE ?11 IS NULL OR ?11 >= COALESCE(json_extract(club_players.data_json, '$._e'), 0)
  `).bind(
    clubId, String(p.id), String(p.name || ""), (!del && p.present) ? 1 : 0,
    Number(p.wait || 0), Number(p.lateOffset || 0), Number(p.last || 0),
    del, now, del ? null : withEdit(p, e), e
  );
}

function matchStmt(env, clubId, ch, now) {
  const m = ch.data || {};
  const del = ch.del ? 1 : 0;
  const e = editTime(ch, now);
  const num = v => (v === null || v === undefined || v === "" || !isFinite(Number(v))) ? null : Number(v);
  return env.DB.prepare(`
    INSERT INTO club_matches (club_id, match_id, match_date, round_num, court_num, status, a_json, b_json, sa, sb, win_side, deleted, updated_at, data_json)
    VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)
    ON CONFLICT(club_id, match_id) DO UPDATE SET
      match_date = CASE WHEN excluded.deleted = 1 THEN club_matches.match_date ELSE excluded.match_date END,
      round_num  = CASE WHEN excluded.deleted = 1 THEN club_matches.round_num  ELSE excluded.round_num  END,
      court_num  = CASE WHEN excluded.deleted = 1 THEN club_matches.court_num  ELSE excluded.court_num  END,
      status     = CASE WHEN excluded.deleted = 1 THEN club_matches.status     ELSE excluded.status     END,
      a_json     = CASE WHEN excluded.deleted = 1 THEN club_matches.a_json     ELSE excluded.a_json     END,
      b_json     = CASE WHEN excluded.deleted = 1 THEN club_matches.b_json     ELSE excluded.b_json     END,
      sa         = CASE WHEN excluded.deleted = 1 THEN club_matches.sa         ELSE excluded.sa         END,
      sb         = CASE WHEN excluded.deleted = 1 THEN club_matches.sb         ELSE excluded.sb         END,
      win_side   = CASE WHEN excluded.deleted = 1 THEN club_matches.win_side   ELSE excluded.win_side   END,
      data_json  = CASE WHEN excluded.deleted = 1
                     THEN (CASE WHEN ?15 IS NULL THEN club_matches.data_json ELSE json_set(COALESCE(club_matches.data_json, '{}'), '$._e', ?15) END)
                     ELSE excluded.data_json END,
      deleted    = excluded.deleted,
      updated_at = excluded.updated_at
    WHERE ?15 IS NULL OR ?15 >= COALESCE(json_extract(club_matches.data_json, '$._e'), 0)
  `).bind(
    clubId, String(m.id), String(m.date || ""), Number(m.round || 1),
    m.court ? Number(m.court) : null, String(m.status || "queued"),
    JSON.stringify(Array.isArray(m.a) ? m.a : []), JSON.stringify(Array.isArray(m.b) ? m.b : []),
    num(m.sa), num(m.sb), (m.win === "a" || m.win === "b") ? m.win : null,
    del, now, del ? null : withEdit(m, e), e
  );
}

function metaStmt(env, clubId, ch, now) {
  const meta = ch.data || {};
  return env.DB.prepare(`
    INSERT INTO club_meta (club_id, lang, courts, auto_draw, rebalance_q, match_mode, bill_json, updated_at, data_json)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(club_id) DO UPDATE SET
      lang = excluded.lang, courts = excluded.courts, auto_draw = excluded.auto_draw,
      rebalance_q = excluded.rebalance_q, match_mode = excluded.match_mode,
      bill_json = excluded.bill_json, updated_at = excluded.updated_at, data_json = excluded.data_json
  `).bind(
    clubId, String(meta.lang || "vi"), Number(meta.courts || 1),
    meta.auto ? 1 : 0, meta.rebalanceQ !== false ? 1 : 0,
    String(meta.matchMode || "random"), JSON.stringify(meta.bill || {}), now, JSON.stringify(meta)
  );
}

/** Ghi Elo cuối buổi của từng VĐV vào lịch sử theo ngày (giờ Việt Nam), xoá bản cũ hơn 400 ngày. */
/**
 * Ghi Elo vào lịch sử theo ngày. App gửi ảnh chụp Elo sau MỖI lần có trận xong (không chỉ cuối buổi), nên:
 * 1 câu lệnh cho cả CLB (gói miễn phí giới hạn số câu/lần gọi), chỉ dòng có Elo đổi mới bị ghi lại,
 * dọn dòng quá 400 ngày chỉ ở ảnh chụp đầu tiên của một ngày mới.
 */
function eloHistoryStmts(env, clubId, snap, now, oldAt) {
  // Đồng hồ máy chạy nhanh không được ghi ngày tương lai (giữ mốc cao lâu hơn 6 tháng)
  const at = Math.min(isFinite(snap.at) ? snap.at : now, now);
  const day = new Date(at + 7 * 3600000).toISOString().slice(0, 10);
  const r = {};
  for (const [pid, e] of Object.entries(snap.r).slice(0, 300)) {
    if (typeof e !== "number" || !isFinite(e) || e < 0 || e > 4000 || !pid || pid.length > 80) continue;
    r[pid] = Math.round(e);
  }
  const stmts = [env.DB.prepare(
    `INSERT INTO elo_history (club_id, player_id, day, elo, at)
     SELECT ?1, j.key, ?2, j.value, ?3 FROM json_each(?4) j WHERE j.type = 'integer'
     ON CONFLICT(club_id, player_id, day) DO UPDATE SET elo = excluded.elo, at = excluded.at
     WHERE elo_history.elo != excluded.elo`
  ).bind(clubId, day, at, JSON.stringify(r))];
  const oldDay = typeof oldAt === "number" && isFinite(oldAt) ? new Date(Math.min(oldAt, now) + 7 * 3600000).toISOString().slice(0, 10) : "";
  if (oldDay !== day) stmts.push(env.DB.prepare("DELETE FROM elo_history WHERE club_id = ? AND day < ?").bind(clubId, dateKeyDaysAgo(400)));
  return stmts;
}

/** Kết thúc buổi: chép trận đã xong sang bảng lưu trữ, đánh dấu xoá mọi trận trên bảng đồng bộ. */
function purgeStmts(env, clubId, now, before) {
  const upTo = before ? " AND match_date < ?" : "";
  const args = before ? [before] : [];
  return [
    env.DB.prepare(`
      INSERT OR REPLACE INTO club_match_archive (club_id, match_id, match_date, data_json, archived_at)
      SELECT club_id, match_id, match_date,
        COALESCE(json_remove(data_json, '$._e'), json_object(
          'id', match_id, 'date', match_date, 'round', round_num, 'court', court_num, 'status', status,
          'a', json(a_json), 'b', json(b_json), 'sa', sa, 'sb', sb, 'win', win_side)),
        ?
      FROM club_matches
      WHERE club_id = ? AND deleted = 0 AND status = 'done' AND win_side IN ('a', 'b')${upTo}
    `).bind(now, clubId, ...args),
    env.DB.prepare(
      "UPDATE club_matches SET deleted = 1, updated_at = ? WHERE club_id = ? AND deleted = 0" + upTo
    ).bind(now, clubId, ...args),
    env.DB.prepare(
      "DELETE FROM club_matches WHERE club_id = ? AND deleted = 1 AND updated_at < ?"
    ).bind(clubId, now - TOMBSTONE_KEEP_MS)
  ];
}

/* ---------- ID toàn cầu ----------
 * Chỉ xử lý các dòng vừa ghi trong lần đồng bộ này (updated_at = now, có chỉ mục), nên đọc ít dòng.
 * Câu lệnh chỉ ghi khi có thay đổi thật (VĐV mới, đổi tên, trận mới xong, sửa điểm) để giữ hạn mức ghi của D1.
 */

// Khách (p.guest = true) không có ID toàn cầu
const NOT_GUEST = "COALESCE(CASE WHEN json_valid(data_json) THEN json_extract(data_json, '$.guest') END, 0) = 0";

const SQL_LINK_NEW = `
  INSERT OR IGNORE INTO club_player_links (club_id, player_id, gid, linked_at, how)
  SELECT club_id, player_id, 'bp_' || lower(hex(randomblob(8))), ?2, 'auto'
  FROM club_players
  WHERE club_id = ?1 AND updated_at = ?2 AND deleted = 0 AND ${NOT_GUEST}`;

const SQL_PLAYER_UPSERT = `
  INSERT INTO players (gid, kind, home_club, display_name, gender, created_at, updated_at)
  SELECT l.gid, 'club', cp.club_id, cp.name,
    CASE WHEN json_valid(cp.data_json) THEN json_extract(cp.data_json, '$.g') END, ?2, ?2
  FROM club_players cp
  JOIN club_player_links l ON l.club_id = cp.club_id AND l.player_id = cp.player_id
  WHERE cp.club_id = ?1 AND cp.updated_at = ?2 AND cp.deleted = 0
  ON CONFLICT(gid) DO UPDATE SET
    display_name = excluded.display_name, gender = excluded.gender, updated_at = excluded.updated_at
  WHERE players.home_club = excluded.home_club AND players.account_uid IS NULL
    AND (players.display_name IS NOT excluded.display_name OR players.gender IS NOT excluded.gender)`;

// Trận vừa đổi mà không còn "đã xong" (bị xoá, sửa về đang đánh) hoặc bớt người: bỏ dòng cũ.
// Trận đã lưu trữ (Kết thúc buổi) giữ nguyên.
const SQL_MP_STALE = `
  DELETE FROM match_players
  WHERE club_id = ?1
    AND match_id IN (SELECT match_id FROM club_matches WHERE club_id = ?1 AND updated_at = ?2)
    AND NOT EXISTS (SELECT 1 FROM club_match_archive a WHERE a.club_id = ?1 AND a.match_id = match_players.match_id)
    AND NOT EXISTS (
      SELECT 1 FROM club_matches m
      WHERE m.club_id = ?1 AND m.match_id = match_players.match_id
        AND m.deleted = 0 AND m.status = 'done' AND m.win_side IN ('a', 'b')
        AND match_players.slot < json_array_length(CASE WHEN match_players.side = 'a' THEN m.a_json ELSE m.b_json END))`;

const SQL_MP_UPSERT = `
  INSERT INTO match_players (club_id, match_id, side, slot, player_id, match_date, is_guest, won, pts_for, pts_against, played_at)
  SELECT m.club_id, m.match_id, s.side, CAST(j.key AS INTEGER), CAST(j.value AS TEXT), m.match_date,
    CASE WHEN json_valid(cp.data_json) THEN (CASE WHEN json_extract(cp.data_json, '$.guest') THEN 1 ELSE 0 END) ELSE 0 END,
    CASE WHEN m.win_side = s.side THEN 1 ELSE 0 END,
    CASE WHEN s.side = 'a' THEN m.sa ELSE m.sb END,
    CASE WHEN s.side = 'a' THEN m.sb ELSE m.sa END,
    COALESCE(CASE WHEN json_valid(m.data_json) THEN COALESCE(json_extract(m.data_json, '$.doneAt'), json_extract(m.data_json, '$.at')) END, m.updated_at)
  FROM club_matches m
  JOIN (SELECT 'a' AS side UNION ALL SELECT 'b' AS side) s
  JOIN json_each(CASE WHEN s.side = 'a' THEN m.a_json ELSE m.b_json END) j
  LEFT JOIN club_players cp ON cp.club_id = m.club_id AND cp.player_id = CAST(j.value AS TEXT)
  WHERE m.club_id = ?1 AND m.updated_at = ?2 AND m.deleted = 0 AND m.status = 'done' AND m.win_side IN ('a', 'b')
    AND j.value IS NOT NULL
    AND COALESCE(CASE WHEN json_valid(m.data_json) THEN json_extract(m.data_json, '$.ext') END, '') = ''
  ON CONFLICT(club_id, match_id, side, slot) DO UPDATE SET
    player_id = excluded.player_id, match_date = excluded.match_date, is_guest = excluded.is_guest,
    won = excluded.won, pts_for = excluded.pts_for, pts_against = excluded.pts_against, played_at = excluded.played_at
  WHERE match_players.player_id IS NOT excluded.player_id OR match_players.match_date IS NOT excluded.match_date
    OR match_players.is_guest IS NOT excluded.is_guest OR match_players.won IS NOT excluded.won
    OR match_players.pts_for IS NOT excluded.pts_for OR match_players.pts_against IS NOT excluded.pts_against
    OR match_players.played_at IS NOT excluded.played_at`;

function globalIdStmts(env, clubId, now, hasPlayers, hasMatches) {
  const out = [];
  if (hasPlayers) {
    out.push(env.DB.prepare(SQL_LINK_NEW).bind(clubId, now));
    out.push(env.DB.prepare(SQL_PLAYER_UPSERT).bind(clubId, now));
  }
  if (hasMatches) {
    out.push(env.DB.prepare(SQL_MP_STALE).bind(clubId, now));
    out.push(env.DB.prepare(SQL_MP_UPSERT).bind(clubId, now));
  }
  return out;
}

/* ---------- Tài khoản: kiểm tra mã đăng nhập Firebase ----------
 * Theo https://firebase.google.com/docs/auth/admin/verify-id-tokens (mục "third-party JWT library"):
 * alg RS256, kid có trong danh sách khoá của Google, exp ở tương lai, iat và auth_time ở quá khứ,
 * aud = mã dự án, iss = https://securetoken.google.com/<mã dự án>, sub khác rỗng.
 */

function authError(code, status) {
  const e = new Error(code);
  e.code = code;
  e.status = status || 401;
  return e;
}

function b64urlBytes(s) {
  s = String(s).replace(/-/g, "+").replace(/_/g, "/");
  while (s.length % 4) s += "=";
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function b64urlJson(s) {
  return JSON.parse(new TextDecoder().decode(b64urlBytes(s)));
}

// Đọc một phần tử DER (tag, độ dài, vị trí)
function derAt(buf, off) {
  if (off + 2 > buf.length) throw new Error("bad DER");
  let len = buf[off + 1];
  let p = off + 2;
  if (len & 0x80) {
    const n = len & 0x7f;
    if (n < 1 || n > 4) throw new Error("bad DER");
    len = 0;
    for (let i = 0; i < n; i++) len = len * 256 + buf[p++];
  }
  if (p + len > buf.length) throw new Error("bad DER");
  return { tag: buf[off], start: off, body: p, end: p + len };
}

/** Lấy SubjectPublicKeyInfo từ chứng chỉ X.509 (PEM) để importKey("spki"). */
function spkiFromPem(pem) {
  const b64 = String(pem).replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = b64urlBytes(b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""));
  const cert = derAt(der, 0);
  const tbs = derAt(der, cert.body);
  let p = tbs.body;
  let el = derAt(der, p);
  if (el.tag === 0xa0) p = el.end;                 // [0] version
  for (let i = 0; i < 5; i++) p = derAt(der, p).end; // serial, chữ ký, bên cấp, thời hạn, chủ thể
  el = derAt(der, p);
  if (el.tag !== 0x30) throw new Error("bad certificate");
  return der.slice(el.start, el.end);
}

let fbKeys = { keys: null, exp: 0, fetchedAt: 0 };

async function firebaseKeys(now, force) {
  if (!force && fbKeys.keys && now < fbKeys.exp) return fbKeys.keys;
  let res;
  try { res = await fetch(FIREBASE_CERTS_URL); } catch (e) { res = null; }
  if (!res || !res.ok) {
    if (fbKeys.keys) return fbKeys.keys;            // tạm dùng khoá cũ
    throw authError("AUTH_UNAVAILABLE", 503);
  }
  const pems = await res.json();
  const keys = Object.create(null);     // kid lạ như "__proto__" không trỏ vào thuộc tính có sẵn của Object
  for (const kid of Object.keys(pems || {})) {
    try {
      keys[kid] = await crypto.subtle.importKey("spki", spkiFromPem(pems[kid]),
        { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    } catch (e) { /* bỏ khoá hỏng */ }
  }
  const m = /max-age=(\d+)/i.exec(res.headers.get("Cache-Control") || "");
  const ttl = Math.max(60, Math.min(m ? Number(m[1]) : 3600, 6 * 3600));
  fbKeys = { keys, exp: now + ttl * 1000, fetchedAt: now };
  return keys;
}

async function verifyFirebaseToken(token, env, now) {
  const projectId = env.FIREBASE_PROJECT_ID || DEFAULT_FIREBASE_PROJECT;
  const parts = String(token || "").split(".");
  if (parts.length !== 3 || parts.some(x => !x) || token.length > 8192) throw authError("TOKEN_INVALID");
  let header, payload;
  try { header = b64urlJson(parts[0]); payload = b64urlJson(parts[1]); } catch (e) { throw authError("TOKEN_INVALID"); }
  if (!header || header.alg !== "RS256" || typeof header.kid !== "string") throw authError("TOKEN_INVALID");
  const pick = ks => (Object.prototype.hasOwnProperty.call(ks, header.kid) ? ks[header.kid] : null);
  let key = pick(await firebaseKeys(now, false));
  if (!key && now - fbKeys.fetchedAt > 60 * 1000) {  // Google vừa đổi khoá
    key = pick(await firebaseKeys(now, true));
  }
  if (!key) throw authError("TOKEN_INVALID");
  let ok = false;
  try {
    ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlBytes(parts[2]), new TextEncoder().encode(parts[0] + "." + parts[1]));
  } catch (e) { ok = false; }
  if (!ok) throw authError("TOKEN_INVALID");
  const t = Math.floor(now / 1000);
  if (!payload || typeof payload !== "object") throw authError("TOKEN_INVALID");
  if (typeof payload.exp !== "number" || payload.exp <= t) throw authError("TOKEN_EXPIRED");
  if (typeof payload.iat !== "number" || payload.iat > t + CLOCK_SKEW_S) throw authError("TOKEN_INVALID");
  if (typeof payload.auth_time !== "number" || payload.auth_time > t + CLOCK_SKEW_S) throw authError("TOKEN_INVALID");
  if (payload.aud !== projectId || payload.iss !== "https://securetoken.google.com/" + projectId) throw authError("TOKEN_INVALID");
  if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 128) throw authError("TOKEN_INVALID");
  return {
    uid: payload.sub,
    emailVerified: payload.email_verified === true,
    provider: (payload.firebase && typeof payload.firebase.sign_in_provider === "string") ? payload.firebase.sign_in_provider : "",
    email: typeof payload.email === "string" ? payload.email.slice(0, 200) : "",
    authAgeS: t - payload.auth_time
  };
}

async function verifyTurnstile(env, token, ip) {
  if (!env.TURNSTILE_SECRET) return true;            // chưa bật Turnstile
  if (!token || typeof token !== "string" || token.length > 2048) return false;
  const form = new FormData();
  form.append("secret", env.TURNSTILE_SECRET);
  form.append("response", token);
  if (ip && ip !== "unknown") form.append("remoteip", ip);
  try {
    const res = await fetch(TURNSTILE_VERIFY_URL, { method: "POST", body: form });
    const j = await res.json();
    return !!(j && j.success === true);
  } catch (e) {
    return false;
  }
}

function accountView(row, cv) {
  // App mới gửi `cv` (bản nó hiện cho người dùng) → phải đồng ý bản mới nhất; app cũ chỉ hiện được bản trước
  const need = cv === CONSENT_VERSION ? CONSENT_VERSION : CONSENT_PREV;
  return {
    provider: row.provider || "",
    createdAt: row.created_at,
    consentVersion: row.consent_version,
    consentCurrent: row.consent_version === CONSENT_VERSION || (need === CONSENT_PREV && row.consent_version === CONSENT_PREV)
  };
}

async function handleAccount(request, env, path, body) {
  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (path !== "/api/account/session" && path !== "/api/account/delete") {
    return jsonRes({ ok: false, error: "Not found" }, 404);
  }
  await ensureGuard(env);
  const ipRow = await env.DB.prepare("SELECT locked_until FROM auth_guard WHERE k = ?").bind("ip:" + ip).first();
  if (ipRow && ipRow.locked_until > now) {
    const res = jsonRes({ ok: false, code: "TOO_MANY_ATTEMPTS", error: "Too many failed attempts, try again later", retryAfter: Math.ceil((ipRow.locked_until - now) / 1000) }, 429);
    res.headers.set("Retry-After", String(Math.ceil((ipRow.locked_until - now) / 1000)));
    return res;
  }

  let who;
  try {
    who = await verifyFirebaseToken(body.idToken, env, now);
  } catch (e) {
    if (e.code === "TOKEN_INVALID") await failStmt(env, "ip:" + ip, IP_MAX_FAILS, now).run();
    return jsonRes({ ok: false, code: e.code || "TOKEN_INVALID", error: "Sign-in check failed" }, e.status || 401);
  }
  const row = await env.DB.prepare("SELECT * FROM accounts WHERE uid = ?").bind(who.uid).first();

  if (path === "/api/account/delete") {
    if (who.authAgeS > REAUTH_MAX_AGE_S) return jsonRes({ ok: false, code: "REAUTH_REQUIRED", error: "Sign in again to delete" }, 401);
    await env.DB.batch([
      env.DB.prepare("DELETE FROM accounts WHERE uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE players SET account_uid = NULL, updated_at = ? WHERE account_uid = ?").bind(now, who.uid),
      env.DB.prepare("DELETE FROM club_members WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM join_requests WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM player_cards WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM self_matches WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM club_visits WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM extra_players WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM account_prefs WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM exchange_members WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM club_messages WHERE uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE club_messages SET author_uid = NULL WHERE author_uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE club_notices SET author_uid = NULL WHERE author_uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE link_invites SET used_uid = NULL WHERE used_uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE bill_items SET paid_by = NULL WHERE paid_by = ?").bind(who.uid),
      env.DB.prepare("UPDATE bill_log SET by_uid = NULL WHERE by_uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE session_bills SET created_by = NULL WHERE created_by = ?").bind(who.uid),
      env.DB.prepare("UPDATE club_bank SET updated_by = NULL WHERE updated_by = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM ratings WHERE pkey = ?").bind("u:" + who.uid),
      env.DB.prepare("UPDATE t_entries SET uid1 = NULL WHERE uid1 = ?").bind(who.uid),
      env.DB.prepare("UPDATE t_entries SET uid2 = NULL WHERE uid2 = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM t_invites WHERE uid = ?").bind(who.uid),
      env.DB.prepare("DELETE FROM t_invites WHERE tid IN (SELECT id FROM tournaments WHERE owner_uid = ?)").bind(who.uid),
      env.DB.prepare("DELETE FROM t_club WHERE tid IN (SELECT id FROM tournaments WHERE owner_uid = ?)").bind(who.uid),
      env.DB.prepare("DELETE FROM t_matches WHERE tid IN (SELECT id FROM tournaments WHERE owner_uid = ?)").bind(who.uid),
      env.DB.prepare("DELETE FROM t_entries WHERE tid IN (SELECT id FROM tournaments WHERE owner_uid = ?)").bind(who.uid),
      env.DB.prepare("DELETE FROM t_log WHERE tid IN (SELECT id FROM tournaments WHERE owner_uid = ?)").bind(who.uid),
      env.DB.prepare("DELETE FROM tournaments WHERE owner_uid = ?").bind(who.uid),
      env.DB.prepare("UPDATE club_devices SET revoked_at = ? WHERE uid = ? AND revoked_at IS NULL").bind(now, who.uid),
      ...pushDeleteUserStmts(env, who.uid),
      env.DB.prepare("UPDATE club_sepay SET updated_by = NULL WHERE updated_by = ?").bind(who.uid),
      env.DB.prepare("UPDATE avatar_hidden SET by_uid = NULL WHERE by_uid = ?").bind(who.uid)
    ]);
    try { await avatarDeleteUser(env, who.uid); } catch (e) { console.error("avatar delete", e && e.message); }
    return jsonRes({ ok: true, deleted: !!row });
  }

  // /api/account/session. Email + mật khẩu: phải xác minh email trước (tài khoản Google luôn đã xác minh)
  if (!who.emailVerified) return jsonRes({ ok: false, code: "EMAIL_NOT_VERIFIED", error: "Verify your email first" }, 403);
  if (row) {
    const consent = body.consent;
    const stmts = [];
    // Đồng ý bản chính sách mới
    if (row.consent_version !== CONSENT_VERSION && consent && consent.version === CONSENT_VERSION && consent.privacy === true) {
      stmts.push(env.DB.prepare("UPDATE accounts SET consent_version = ?, consent_at = ? WHERE uid = ?").bind(CONSENT_VERSION, now, who.uid));
      row.consent_version = CONSENT_VERSION;
      row.consent_at = now;
    }
    // Ghi lần dùng gần nhất tối đa 1 lần/ngày (giữ hạn mức ghi D1)
    if (now - row.last_seen_at > 24 * 3600 * 1000) {
      stmts.push(env.DB.prepare("UPDATE accounts SET last_seen_at = ? WHERE uid = ?").bind(now, who.uid));
    }
    if (stmts.length) await env.DB.batch(stmts);
    return jsonRes({ ok: true, created: false, account: accountView(row, body.cv || (consent && consent.version)) });
  }

  const consent = body.consent;
  if (!consent || typeof consent !== "object") {
    return jsonRes({ ok: false, code: "ACCOUNT_NOT_FOUND", consentVersion: CONSENT_VERSION, error: "No account yet" }, 404);
  }
  if ((consent.version !== CONSENT_VERSION && consent.version !== CONSENT_PREV) || consent.privacy !== true || consent.age16 !== true) {
    return jsonRes({ ok: false, code: "CONSENT_REQUIRED", consentVersion: CONSENT_VERSION, error: "Accept the privacy policy and confirm age 16+" }, 400);
  }
  if (!(await verifyTurnstile(env, body.turnstile, ip))) {
    return jsonRes({ ok: false, code: "TURNSTILE_FAILED", error: "Bot check failed" }, 403);
  }
  if (!(await allowPerDay(env, "acct:" + ip, ACCOUNTS_PER_IP_DAY, now))) {
    return jsonRes({ ok: false, code: "TOO_MANY_ACCOUNTS", error: "Too many new accounts from this network today" }, 429);
  }
  const provider = String(who.provider || "").slice(0, 40);
  await env.DB.prepare(
    "INSERT OR IGNORE INTO accounts (uid, provider, consent_version, consent_at, age16_at, created_at, last_seen_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(who.uid, provider, consent.version, now, now, now, now).run();
  const fresh = await env.DB.prepare("SELECT * FROM accounts WHERE uid = ?").bind(who.uid).first();
  return jsonRes({ ok: true, created: true, account: accountView(fresh, consent.version) });
}

/* ---------- Chủ CLB, người điều hành, VĐV (gói lớn) ---------- */

const ADMIN_PATHS = new Set([
  "/api/club/info", "/api/club/claim", "/api/club/account-login", "/api/club/password",
  "/api/club/invite", "/api/club/invite-info", "/api/club/join", "/api/club/staff", "/api/club/remove", "/api/club/transfer",
  "/api/club/requests", "/api/club/decide", "/api/club/sheets", "/api/club/share", "/api/club/checkin", "/api/club/profile", "/api/club/extra", "/api/club/exchange",
  "/api/club/link", "/api/club/msg", "/api/club/bank", "/api/club/bills", "/api/club/export", "/api/club/league",
  "/api/club/sepay", "/api/club/avatars", "/api/club/avatar-list", "/api/club/ledger", "/api/club/report", "/api/club/bank-view"
]);

function maskEmail(e) {
  const m = /^([^@]{0,2})[^@]*(@.*)$/.exec(String(e || ""));
  return m ? m[1] + "***" + m[2] : "";
}

function newInviteCode() {
  const b = crypto.getRandomValues(new Uint8Array(18));
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function badKeyFormat(k) {
  return typeof k !== "string" || k.length < NEW_KEY_MIN || k.length > 128;
}

async function roleOf(env, clubId, uid) {
  const r = await env.DB.prepare("SELECT role FROM club_members WHERE club_id = ? AND uid = ?").bind(clubId, uid).first();
  return r ? r.role : null;
}

/** Tài khoản BadminPass hợp lệ (đã xác minh email, đã tạo tài khoản). Trả {who} hoặc {res}. */
async function authAccount(env, body, ip, now) {
  let who;
  try {
    who = await verifyFirebaseToken(body.idToken, env, now);
  } catch (e) {
    if (e.code === "TOKEN_INVALID") await failStmt(env, "ip:" + ip, IP_MAX_FAILS, now).run();
    return { res: jsonRes({ ok: false, code: e.code || "TOKEN_INVALID", error: "Sign-in check failed" }, e.status || 401) };
  }
  if (!who.emailVerified) return { res: jsonRes({ ok: false, code: "EMAIL_NOT_VERIFIED", error: "Verify your email first" }, 403) };
  const acc = await env.DB.prepare("SELECT uid FROM accounts WHERE uid = ?").bind(who.uid).first();
  if (!acc) return { res: jsonRes({ ok: false, code: "ACCOUNT_REQUIRED", error: "Create your BadminPass account first" }, 403) };
  return { who };
}

/** Bảo đảm VĐV trong CLB đã có ID toàn cầu; trả { gid, account_uid }. */
async function ensurePlayerGid(env, clubId, playerId, now) {
  await env.DB.batch([
    env.DB.prepare(
      "INSERT OR IGNORE INTO club_player_links (club_id, player_id, gid, linked_at, how) VALUES (?, ?, 'bp_' || lower(hex(randomblob(8))), ?, 'auto')"
    ).bind(clubId, playerId, now),
    env.DB.prepare(
      `INSERT OR IGNORE INTO players (gid, kind, home_club, display_name, gender, created_at, updated_at)
       SELECT l.gid, 'club', l.club_id, cp.name, CASE WHEN json_valid(cp.data_json) THEN json_extract(cp.data_json, '$.g') END, ?, ?
       FROM club_player_links l JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id
       WHERE l.club_id = ? AND l.player_id = ?`
    ).bind(now, now, clubId, playerId)
  ]);
  return env.DB.prepare(
    "SELECT l.gid, p.account_uid FROM club_player_links l LEFT JOIN players p ON p.gid = l.gid WHERE l.club_id = ? AND l.player_id = ?"
  ).bind(clubId, playerId).first();
}

async function playerProfile(env, uid) {
  const links = (await env.DB.prepare(
    `SELECT l.club_id, l.player_id, c.club_name, cp.name, m.data_json AS meta_json
     FROM players p
     JOIN club_player_links l ON l.gid = p.gid
     JOIN clubs c ON c.club_id = l.club_id
     LEFT JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id
     LEFT JOIN club_meta m ON m.club_id = l.club_id
     WHERE p.account_uid = ? LIMIT 20`
  ).bind(uid).all()).results || [];
  const stats = (await env.DB.prepare(
    `SELECT mp.club_id, COUNT(*) AS n, SUM(mp.won) AS w
     FROM players p JOIN club_player_links l ON l.gid = p.gid
     JOIN match_players mp ON mp.club_id = l.club_id AND mp.player_id = l.player_id
     WHERE p.account_uid = ? GROUP BY mp.club_id`
  ).bind(uid).all()).results || [];
  const recent = (await env.DB.prepare(
    `SELECT * FROM (
       SELECT mp.club_id, mp.match_id, mp.match_date, mp.side, mp.won, mp.pts_for, mp.pts_against, mp.player_id,
              ROW_NUMBER() OVER (PARTITION BY mp.club_id ORDER BY mp.match_date DESC, mp.played_at DESC) AS rn
       FROM players p JOIN club_player_links l ON l.gid = p.gid
       JOIN match_players mp ON mp.club_id = l.club_id AND mp.player_id = l.player_id
       WHERE p.account_uid = ?
     ) WHERE rn <= 10`
  ).bind(uid).all()).results || [];
  const others = recent.length ? ((await env.DB.prepare(
    `SELECT o.club_id, o.match_id, o.side, o.is_guest, cp.name
     FROM players p JOIN club_player_links l ON l.gid = p.gid
     JOIN match_players me ON me.club_id = l.club_id AND me.player_id = l.player_id
     JOIN match_players o ON o.club_id = me.club_id AND o.match_id = me.match_id AND o.player_id != me.player_id
     LEFT JOIN club_players cp ON cp.club_id = o.club_id AND cp.player_id = o.player_id
     WHERE p.account_uid = ?`
  ).bind(uid).all()).results || []) : [];
  const requests = (await env.DB.prepare(
    "SELECT r.club_id, c.club_name, r.status, r.created_at FROM join_requests r JOIN clubs c ON c.club_id = r.club_id WHERE r.uid = ? AND r.status != 'approved'"
  ).bind(uid).all()).results || [];

  const clubs = links.map(l => {
    const st = stats.find(x => x.club_id === l.club_id) || { n: 0, w: 0 };
    const meta = parseObj(l.meta_json) || {};
    const snap = meta.eloSnapshot && typeof meta.eloSnapshot === "object" ? meta.eloSnapshot : null;
    const elo = snap && snap.r && typeof snap.r[l.player_id] === "number" ? Math.round(snap.r[l.player_id]) : null;
    const matches = recent.filter(r => r.club_id === l.club_id).map(r => {
      const os = others.filter(o => o.club_id === r.club_id && o.match_id === r.match_id);
      const nm = o => (o.is_guest ? "" : (o.name || "")) || "?";
      return {
        date: r.match_date, won: r.won === 1, ptsFor: r.pts_for, ptsAgainst: r.pts_against,
        partners: os.filter(o => o.side === r.side).map(nm),
        opponents: os.filter(o => o.side !== r.side).map(nm)
      };
    });
    return {
      clubId: l.club_id, clubName: l.club_name, name: l.name || "", elo, eloAt: snap && snap.at ? snap.at : null,
      played: st.n || 0, won: st.w || 0, matches
    };
  });
  return { clubs, requests: requests.map(r => ({ clubId: r.club_id, clubName: r.club_name, status: r.status, createdAt: r.created_at })) };
}

/* ---------- Thẻ trình độ + trang kết quả giao lưu ---------- */

const CARD_NAME_MAX = 30;
const SHARE_MAX_BYTES = 64 * 1024;
const SHARES_PER_CLUB = 60;

function newPublicToken() {
  return newInviteCode(); // 18 byte ngẫu nhiên = 24 ký tự base64url
}

/** Khoá so trùng tên VĐV (giống app): bỏ qua hoa/thường, khoảng trắng thừa, kiểu gõ dấu. */
function plNameKey(v) { return String(v == null ? "" : v).normalize("NFC").replace(/\s+/g, " ").trim().toLowerCase(); }

function cleanText(v, max) {
  return String(v == null ? "" : v).replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

/** Bậc trình độ theo Elo, cùng mốc với app (Yếu 900, TB 1000, Khá 1100, Giỏi 1200). */
function tierOfElo(e) {
  if (typeof e !== "number") return null;
  if (e < 950) return "weak";
  if (e < 1050) return "avg";
  if (e < 1150) return "good";
  return "pro";
}

function reliabilityOf(played, clubs, pm) {
  let r = played < 20 ? "low" : (played < 60 || clubs < 2) ? "medium" : "high";
  // Elo CLB bản 2 có độ bất định ±: còn rộng thì độ tin cậy không thể cao hơn mức đó
  if (typeof pm === "number") {
    const byPm = pm > 120 ? "low" : pm > 75 ? "medium" : "high", rank = { low: 0, medium: 1, high: 2 };
    if (rank[byPm] < rank[r]) r = byPm;
  }
  return r;
}

/** Mốc CLB chuyển sang Elo bản 2 (ảnh chụp có v=2 và since). Lịch sử Elo trước mốc tính theo cách cũ: không dùng để lấy
 *  "Elo cao nhất 6 tháng" (xét hạng giải, cờ "vừa tụt điểm") để đổi cách tính không làm xáo trộn hạng. */
function eloSinceOf(snap) {
  return snap && snap.v === 2 && /^\d{4}-\d{2}-\d{2}$/.test(String(snap.since || "")) ? snap.since : null;
}

async function handleCard(env, uid, body, now) {
  const action = String(body.action || "get");
  const row = await env.DB.prepare("SELECT token, display_name FROM player_cards WHERE uid = ?").bind(uid).first();
  if (action === "get") {
    return jsonRes(row ? { ok: true, enabled: true, token: row.token, displayName: row.display_name } : { ok: true, enabled: false });
  }
  if (action === "preview") {
    // Xem trước nội dung thẻ (kể cả khi chưa bật thẻ) + lý do từng CLB chưa được tính
    const card = await cardForUid(env, { uid, display_name: row ? row.display_name : "" }, { preview: true });
    return jsonRes({ ok: true, enabled: !!row, card });
  }
  if (action === "disable") {
    await env.DB.prepare("DELETE FROM player_cards WHERE uid = ?").bind(uid).run();
    return jsonRes({ ok: true, enabled: false });
  }
  if (action === "enable" || action === "rotate") {
    const name = cleanText(body.displayName != null ? body.displayName : (row && row.display_name), CARD_NAME_MAX);
    if (!name) return jsonRes({ ok: false, code: "NAME_REQUIRED", error: "Enter the name to show on your card" }, 400);
    const token = (!row || action === "rotate") ? newPublicToken() : row.token;
    await env.DB.prepare(
      `INSERT INTO player_cards (uid, token, display_name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(uid) DO UPDATE SET token = excluded.token, display_name = excluded.display_name, updated_at = excluded.updated_at`
    ).bind(uid, token, name, now, now).run();
    return jsonRes({ ok: true, enabled: true, token, displayName: name });
  }
  return jsonRes({ ok: false, error: "Unknown action" }, 400);
}

const QUAL_MIN_PLAYERS = 8;
const QUAL_MIN_DAYS = 3;

/** CLB "đủ điều kiện" để tính trình độ: có chủ CLB, ≥ 8 VĐV không phải khách, ≥ 3 ngày có trận. */
/** Điều kiện tính vào thẻ của từng CLB: Map(club_id → { owner, np, nd, ok }). */
async function clubQualInfo(env, clubIds) {
  const info = new Map();
  clubIds = [...new Set(clubIds)];
  if (!clubIds.length) return info;
  const qs = clubIds.map(() => "?").join(",");
  const owners = new Set(((await env.DB.prepare(
    `SELECT club_id FROM club_members WHERE role = 'owner' AND club_id IN (${qs})`
  ).bind(...clubIds).all()).results || []).map(r => r.club_id));
  const size = (await env.DB.prepare(
    `SELECT club_id, COUNT(DISTINCT player_id) AS np, COUNT(DISTINCT match_date) AS nd
     FROM match_players WHERE is_guest = 0 AND club_id IN (${qs}) GROUP BY club_id`
  ).bind(...clubIds).all()).results || [];
  for (const id of clubIds) {
    const r = size.find(x => x.club_id === id) || { np: 0, nd: 0 };
    const owner = owners.has(id), np = r.np || 0, nd = r.nd || 0;
    info.set(id, { owner, np, nd, ok: owner && np >= QUAL_MIN_PLAYERS && nd >= QUAL_MIN_DAYS });
  }
  return info;
}

async function qualifiedClubs(env, clubIds) {
  const ok = new Set();
  for (const [id, q] of await clubQualInfo(env, clubIds)) if (q.ok) ok.add(id);
  return ok;
}

async function publicCard(env, token) {
  const card = await env.DB.prepare("SELECT uid, display_name FROM player_cards WHERE token = ?").bind(token).first();
  if (!card) return null;
  return cardForUid(env, card);
}

/** Số liệu thẻ của một tài khoản ({uid, display_name}); dùng cho thẻ công khai và khi khách check-in. */
async function cardForUid(env, card, opts) {
  const links = (await env.DB.prepare(
    `SELECT l.club_id, l.player_id, m.data_json AS meta_json, c.club_name
     FROM players p JOIN club_player_links l ON l.gid = p.gid
     LEFT JOIN club_meta m ON m.club_id = l.club_id
     LEFT JOIN clubs c ON c.club_id = l.club_id
     WHERE p.account_uid = ? LIMIT 20`
  ).bind(card.uid).all()).results || [];
  const since = dateKeyDaysAgo(30);
  const per = (await env.DB.prepare(
    `SELECT mp.club_id, COUNT(*) AS n, SUM(mp.won) AS w,
            SUM(CASE WHEN mp.match_date >= ? THEN 1 ELSE 0 END) AS n30,
            SUM(CASE WHEN mp.match_date >= ? THEN mp.won ELSE 0 END) AS w30,
            MAX(mp.match_date) AS last
     FROM players p JOIN club_player_links l ON l.gid = p.gid
     JOIN match_players mp ON mp.club_id = l.club_id AND mp.player_id = l.player_id
     WHERE p.account_uid = ? GROUP BY mp.club_id`
  ).bind(since, since, card.uid).all()).results || [];
  const qinfo = await clubQualInfo(env, per.map(r => r.club_id).concat(opts && opts.preview ? links.map(l => l.club_id) : []));
  const qual = new Set([...qinfo].filter(([, q]) => q.ok).map(([id]) => id));
  const recent = (await env.DB.prepare(
    `SELECT mp.club_id, mp.match_date, mp.won, mp.pts_for, mp.pts_against
     FROM players p JOIN club_player_links l ON l.gid = p.gid
     JOIN match_players mp ON mp.club_id = l.club_id AND mp.player_id = l.player_id
     WHERE p.account_uid = ? ORDER BY mp.match_date DESC, mp.played_at DESC LIMIT 60`
  ).bind(card.uid).all()).results || [];

  let played = 0, won = 0, n30 = 0, w30 = 0, clubs = 0, last = null, eloSum = 0, eloW = 0, eloAt = 0, otherPlayed = 0, otherClubs = 0, sdSum = 0, sdW = 0;
  for (const r of per) {
    if (!qual.has(r.club_id)) { otherPlayed += r.n || 0; if (r.n > 0) otherClubs++; continue; }
    played += r.n || 0; won += r.w || 0; n30 += r.n30 || 0; w30 += r.w30 || 0;
    if (r.n > 0) clubs++;
    if (r.last && (!last || r.last > last)) last = r.last;
  }
  for (const l of links) {
    if (!qual.has(l.club_id)) continue;
    const meta = parseObj(l.meta_json) || {};
    const snap = meta.eloSnapshot && typeof meta.eloSnapshot === "object" ? meta.eloSnapshot : null;
    const e = snap && snap.r && typeof snap.r[l.player_id] === "number" ? snap.r[l.player_id] : null;
    const sd = snap && snap.s && typeof snap.s[l.player_id] === "number" ? snap.s[l.player_id] : null;
    const st = per.find(x => x.club_id === l.club_id);
    if (e !== null && st && st.n > 0) {
      eloSum += e * st.n; eloW += st.n;
      if (sd !== null) { sdSum += sd * st.n; sdW += st.n; }
    }
    if (snap && typeof snap.at === "number" && snap.at > eloAt) eloAt = snap.at;
  }
  const elo = eloW ? Math.round(eloSum / eloW) : null;
  // ± của Elo (ước lượng giữa, KHÔNG trừ đi): chỉ có khi mọi CLB tính thẻ đã gửi độ bất định
  const pm = elo !== null && sdW === eloW ? Math.round(sdSum / sdW) : null;

  // Elo cao nhất 6 tháng ở các CLB đủ điều kiện (lịch sử + ảnh chụp hiện tại)
  let peak = null, peakDay = null;
  const hist = (await env.DB.prepare(
    `SELECT h.club_id, h.elo, h.day FROM players p JOIN club_player_links l ON l.gid = p.gid
     JOIN elo_history h ON h.club_id = l.club_id AND h.player_id = l.player_id
     LEFT JOIN club_meta m ON m.club_id = l.club_id
     WHERE p.account_uid = ? AND h.day >= ?
       AND (json_extract(m.data_json, '$.eloSnapshot.v') IS NOT 2 OR h.day >= COALESCE(json_extract(m.data_json, '$.eloSnapshot.since'), ''))
     ORDER BY h.elo DESC LIMIT 50`
  ).bind(card.uid, dateKeyDaysAgo(183)).all()).results || [];
  for (const h of hist) { if (qual.has(h.club_id) && (peak === null || h.elo > peak)) { peak = h.elo; peakDay = h.day; } }
  for (const l of links) {
    if (!qual.has(l.club_id)) continue;
    const snap = (parseObj(l.meta_json) || {}).eloSnapshot;
    const e = snap && snap.r && typeof snap.r[l.player_id] === "number" ? Math.round(snap.r[l.player_id]) : null;
    if (e !== null && typeof snap.at === "number" && snap.at > Date.now() - 183 * 86400000 && (peak === null || e > peak)) {
      peak = e; peakDay = new Date(Math.min(snap.at, Date.now()) + 7 * 3600000).toISOString().slice(0, 10);
    }
  }

  const sm = await env.DB.prepare(
    `SELECT COUNT(*) AS n,
            SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) AS c,
            SUM(CASE WHEN status = 'disputed' THEN 1 ELSE 0 END) AS d
     FROM self_matches WHERE uid = ?`
  ).bind(card.uid).first() || {};
  const selfRecent = (await env.DB.prepare(
    `SELECT match_date, won, pts_for, pts_against, place FROM self_matches
     WHERE uid = ? AND status = 'confirmed' ORDER BY match_date DESC, created_at DESC LIMIT 5`
  ).bind(card.uid).all()).results || [];

  // Giao lưu có CLB chứng kiến (quét mã khách): số buổi, số CLB, trận và thắng khi làm khách
  const vis = await env.DB.prepare(
    `SELECT COUNT(*) AS s, COUNT(DISTINCT v.club_id) AS c,
            (SELECT COUNT(*) FROM club_visits v2 JOIN match_players mp ON mp.club_id = v2.club_id AND mp.player_id = v2.player_id WHERE v2.uid = ?) AS n,
            (SELECT COALESCE(SUM(mp.won), 0) FROM club_visits v2 JOIN match_players mp ON mp.club_id = v2.club_id AND mp.player_id = v2.player_id WHERE v2.uid = ?) AS w
     FROM club_visits v WHERE v.uid = ?`
  ).bind(card.uid, card.uid, card.uid).first() || {};

  const pref = await env.DB.prepare("SELECT self_tier FROM account_prefs WHERE uid = ?").bind(card.uid).first();
  const global = await globalRatingOf(env, card.uid);
  const achievements = await achievementsOf(env, card.uid);
  return {
    global, achievements,
    name: card.display_name, elo, pm, tier: tierOfElo(elo), reliability: reliabilityOf(played, clubs, pm), selfTier: pref ? pref.self_tier : null,
    visits: { sessions: vis.s || 0, clubs: vis.c || 0, played: vis.n || 0, won: vis.w || 0 },
    peak6m: peak === null ? null : { elo: peak, tier: tierOfElo(peak), day: peakDay },
    played, won, clubs, last30: { played: n30, won: w30 }, lastPlayed: last, eloAt: eloAt || null,
    recent: recent.filter(r => qual.has(r.club_id)).slice(0, 10).map(r => ({ date: r.match_date, won: r.won === 1, ptsFor: r.pts_for, ptsAgainst: r.pts_against })),
    other: { played: otherPlayed, clubs: otherClubs },
    avatar: await avatarUrlsForUids(env, [card.uid]).then(m => m.get(card.uid) || null, () => null),
    self: {
      recorded: sm.n || 0, confirmed: sm.c || 0, disputed: sm.d || 0,
      recent: selfRecent.map(r => ({ date: r.match_date, won: r.won === 1, ptsFor: r.pts_for, ptsAgainst: r.pts_against, place: r.place || "" }))
    },
    // Chỉ chủ tài khoản xem (trang Tài khoản → 🪪): từng CLB có được tính vào thẻ không, thiếu điều kiện gì.
    // Thẻ công khai KHÔNG có phần này (không lộ tên CLB).
    ...(opts && opts.preview ? { clubList: links.map(l => {
      const q = qinfo.get(l.club_id) || { owner: false, np: 0, nd: 0, ok: false };
      const st = per.find(x => x.club_id === l.club_id) || {};
      const snap = (parseObj(l.meta_json) || {}).eloSnapshot;
      const e = snap && snap.r && typeof snap.r[l.player_id] === "number" ? Math.round(snap.r[l.player_id]) : null;
      return {
        name: l.club_name || l.club_id, counted: q.ok, owner: q.owner, players: q.np, days: q.nd,
        need: { players: QUAL_MIN_PLAYERS, days: QUAL_MIN_DAYS },
        elo: e, eloAt: e !== null && snap && typeof snap.at === "number" ? snap.at : null, played: st.n || 0, won: st.w || 0
      };
    }) } : {})
  };
}

/* ---------- Lịch sử đấu của VĐV (trang Tài khoản → Trận đấu) ----------
 * Gom mọi trận của tài khoản trong 365 ngày: trận CLB (đã nối), trận làm khách ở CLB khác (club_visits),
 * giải đấu (t_entries/t_matches), trận đánh thêm đã xác nhận, trận tự ghi đã xác nhận.
 * Chỉ để VĐV tự xem: không đổi số trận trên thẻ công khai, điều kiện CLB hay Điểm BadminPass.
 * Trả về: tổng, chuỗi thắng, điểm nhấn (đồng đội, kỳ phùng, khắc tinh), Elo nội bộ theo ngày, danh sách ngày
 * (gọn) và chi tiết trận của 3 ngày gần nhất; chi tiết ngày khác lấy bằng { day }.
 */
const HIST_DAYS = 365;
const HIST_MAX_ROWS = 4000;

async function histMatches(env, uid, from, to) {
  const rows = (await env.DB.prepare(
    `SELECT * FROM (
       SELECT 'club' AS kind, me.club_id, me.match_id, me.match_date AS d, me.side, me.slot, me.won, me.pts_for AS pf, me.pts_against AS pa,
              me.played_at AS t, o.side AS os, o.player_id AS op, o.is_guest AS og, cp.name AS oname, c.club_name AS cname
       FROM players p JOIN club_player_links l ON l.gid = p.gid
       JOIN match_players me ON me.club_id = l.club_id AND me.player_id = l.player_id AND me.match_date >= ?2 AND me.match_date <= ?3
       LEFT JOIN match_players o ON o.club_id = me.club_id AND o.match_id = me.match_id AND NOT (o.side = me.side AND o.slot = me.slot)
       LEFT JOIN club_players cp ON cp.club_id = o.club_id AND cp.player_id = o.player_id
       LEFT JOIN clubs c ON c.club_id = me.club_id
       WHERE p.account_uid = ?1
       UNION ALL
       SELECT 'visit', me.club_id, me.match_id, me.match_date, me.side, me.slot, me.won, me.pts_for, me.pts_against,
              me.played_at, o.side, o.player_id, o.is_guest, cp.name, c.club_name
       FROM club_visits v
       JOIN match_players me ON me.club_id = v.club_id AND me.player_id = v.player_id AND me.match_date = v.day AND me.match_date >= ?2 AND me.match_date <= ?3
       LEFT JOIN match_players o ON o.club_id = me.club_id AND o.match_id = me.match_id AND NOT (o.side = me.side AND o.slot = me.slot)
       LEFT JOIN club_players cp ON cp.club_id = o.club_id AND cp.player_id = o.player_id
       LEFT JOIN clubs c ON c.club_id = me.club_id
       WHERE v.uid = ?1
     ) ORDER BY d DESC, t DESC LIMIT ?4`
  ).bind(uid, from, to, HIST_MAX_ROWS).all()).results || [];
  const byId = new Map();
  for (const r of rows) {
    const key = r.kind + "|" + r.club_id + "|" + r.match_id;
    let m = byId.get(key);
    if (!m) {
      m = { k: r.kind, d: r.d, t: r.t || 0, w: r.won === 1, pf: r.pf, pa: r.pa, lb: r.cname || "", with: [], vs: [] };
      byId.set(key, m);
    }
    if (r.op == null) continue;
    const who = { key: r.og ? "" : "c:" + r.club_id + ":" + r.op, name: r.og ? "" : (r.oname || "") };
    (r.os === r.side ? m.with : m.vs).push(who);
  }
  const out = [...byId.values()];

  // Giải đấu: mọi giải có tên mình (cả giải nội bộ lẫn giải mở; trận đôi giải nội bộ đã vào club_matches nhưng
  // không vào match_players nên không bị trùng)
  const ents = (await env.DB.prepare(
    `SELECT e.tid, e.id, t.data_json AS tdata, t.events_json FROM t_entries e JOIN tournaments t ON t.id = e.tid
     WHERE (e.uid1 = ?1 OR e.uid2 = ?1) AND e.status = 'ok' LIMIT 60`
  ).bind(uid).all()).results || [];
  const tours = new Map();
  for (const e of ents) {
    const info = parseObj(e.tdata) || {};
    if (!tours.has(e.tid)) tours.set(e.tid, { info, events: parseArr(e.events_json) || [], mine: new Set() });
    tours.get(e.tid).mine.add(e.id);
  }
  const tids = [...tours.keys()];
  if (tids.length) {
    const tm = await inChunks(tids, part => env.DB.prepare(
      `SELECT tid, id, event_id, a, b, status, games_json, winner, updated_at FROM t_matches
       WHERE tid IN (${part.map(() => "?").join(",")}) AND status = 'done' AND winner IN ('a', 'b')`
    ).bind(...part).all().then(r => r.results || []));
    const te = await inChunks(tids, part => env.DB.prepare(
      `SELECT tid, id, data_json FROM t_entries WHERE tid IN (${part.map(() => "?").join(",")})`
    ).bind(...part).all().then(r => r.results || []));
    const players = new Map(te.map(e => [e.tid + "|" + e.id, ((parseObj(e.data_json) || {}).players || [])]));
    for (const m of tm) {
      const T = tours.get(m.tid);
      const side = T.mine.has(m.a) ? "a" : (T.mine.has(m.b) ? "b" : null);
      if (!side) continue;
      const vnDay = new Date((Number(m.updated_at) || Date.now()) + 7 * 3600e3).toISOString().slice(0, 10);
      const d = isDateKey(T.info.date) && T.info.date <= vnDay ? T.info.date : vnDay;
      if (d < from || d > to) continue;
      const games = (parseArr(m.games_json) || []).filter(g => Array.isArray(g) && g.length === 2).map(g => [Number(g[0]) || 0, Number(g[1]) || 0]);
      const mineG = games.map(g => side === "a" ? g : [g[1], g[0]]);
      const ps = side === "a" ? [m.a, m.b] : [m.b, m.a];
      const pl = id => players.get(m.tid + "|" + id) || [];
      const ev = T.events.find(x => x && x.id === m.event_id) || {};
      out.push({
        k: "tour", d, t: Number(m.updated_at) || 0, w: m.winner === side,
        pf: mineG.reduce((x, g) => x + g[0], 0), pa: mineG.reduce((x, g) => x + g[1], 0), games: mineG,
        lb: cleanText([T.info.name, ev.name].filter(Boolean).join(" · "), 120),
        with: pl(ps[0]).filter(x => x && x.uid !== uid).map(x => ({ key: x.uid ? "u:" + x.uid : "", name: cleanText(x.name, 40) })),
        vs: pl(ps[1]).filter(Boolean).map(x => ({ key: x.uid ? "u:" + x.uid : "", name: cleanText(x.name, 40) }))
      });
    }
  }

  // Trận đánh thêm (đã xác nhận / chủ CLB đã duyệt)
  const ex = (await env.DB.prepare(
    `SELECT e.id, e.day, e.status, e.data_json, e.updated_at, c.club_name FROM extra_players x JOIN extra_matches e ON e.id = x.id
     LEFT JOIN clubs c ON c.club_id = e.club_id
     WHERE x.uid = ?1 AND e.status IN ('confirmed', 'history', 'approved') AND e.day >= ?2 AND e.day <= ?3 LIMIT 300`
  ).bind(uid, from, to).all()).results || [];
  for (const r of ex) {
    const d = parseObj(r.data_json) || {};
    const side = (d.a || []).some(x => x.uid === uid) ? "a" : ((d.b || []).some(x => x.uid === uid) ? "b" : null);
    if (!side || !d.win) continue;
    const other = side === "a" ? "b" : "a";
    out.push({
      k: "extra", d: r.day, t: Number(d.scoredAt) || Number(r.updated_at) || 0, w: d.win === side,
      pf: side === "a" ? d.sa : d.sb, pa: side === "a" ? d.sb : d.sa, lb: r.club_name || "",
      with: (d[side] || []).filter(x => x.uid !== uid).map(x => ({ key: x.uid ? "u:" + x.uid : "", name: cleanText(x.name, 40) })),
      vs: (d[other] || []).map(x => ({ key: x.uid ? "u:" + x.uid : "", name: cleanText(x.name, 40) }))
    });
  }

  // Trận tự ghi (đối thủ đã xác nhận)
  const sm = (await env.DB.prepare(
    `SELECT match_date, place, partner, opp1, opp2, pts_for, pts_against, won, created_at FROM self_matches
     WHERE uid = ?1 AND status = 'confirmed' AND match_date >= ?2 AND match_date <= ?3 LIMIT 300`
  ).bind(uid, from, to).all()).results || [];
  for (const r of sm) {
    out.push({
      k: "self", d: r.match_date, t: Number(r.created_at) || 0, w: r.won === 1, pf: r.pts_for, pa: r.pts_against, lb: cleanText(r.place || "", 60),
      with: r.partner ? [{ key: "", name: cleanText(r.partner, 40) }] : [],
      vs: [r.opp1, r.opp2].filter(Boolean).map(n => ({ key: "", name: cleanText(n, 40) }))
    });
  }
  out.sort((x, y) => x.d < y.d ? 1 : x.d > y.d ? -1 : (y.t - x.t));
  return out;
}

function histMatchOut(m) {
  const nm = x => x.name || "";
  return {
    d: m.d, k: m.k, w: m.w, pf: m.pf ?? null, pa: m.pa ?? null, games: m.games || undefined, lb: m.lb || "",
    with: m.with.map(nm), vs: m.vs.map(nm)
  };
}

async function playerHistory(env, uid, body) {
  const today = new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10);
  if (body && body.day !== undefined) {
    const day = String(body.day || "");
    if (!isDateKey(day)) return { ok: false, code: "BAD_DATE" };
    const ms = await histMatches(env, uid, day, day);
    return { ok: true, day, matches: ms.map(histMatchOut) };
  }
  const from = dateKeyDaysAgo(HIST_DAYS);
  const all = await histMatches(env, uid, from, "9999-12-31");

  // Tổng và chuỗi thắng (từ trận cũ nhất đến mới nhất)
  let played = 0, won = 0, cur = 0, best = 0, bestDay = null;
  for (let i = all.length - 1; i >= 0; i--) {
    const m = all[i];
    played++;
    if (m.w) { won++; cur++; if (cur > best) { best = cur; bestDay = m.d; } } else cur = 0;
  }
  // Điểm nhấn: chỉ người có danh tính (không tính khách); đồng đội ≥ 3 trận chung, đối thủ ≥ 3 lần gặp
  const pt = new Map(), op = new Map();
  const bump = (map, x, w) => {
    if (!x.key) return;
    const v = map.get(x.key) || { name: x.name, n: 0, w: 0 };
    v.n++; if (w) v.w++; if (x.name) v.name = v.name || x.name;
    map.set(x.key, v);
  };
  for (const m of all) { m.with.forEach(x => bump(pt, x, m.w)); m.vs.forEach(x => bump(op, x, m.w)); }
  const pick = (map, score) => [...map.values()].filter(v => v.n >= 3 && v.name).sort((a, b) => score(b) - score(a) || b.n - a.n)[0] || null;
  const partner = pick(pt, v => v.w / v.n);
  const rival = pick(op, v => v.n);
  const nemesisC = pick(op, v => (v.n - v.w) / v.n);
  const nemesis = nemesisC && nemesisC.n - nemesisC.w > nemesisC.w ? nemesisC : null;

  // Danh sách ngày (gọn): số trận, thắng, loại, nhãn
  const days = new Map();
  for (const m of all) {
    const x = days.get(m.d) || { d: m.d, n: 0, w: 0, k: [], lb: "" };
    x.n++; if (m.w) x.w++;
    if (!x.k.includes(m.k)) x.k.push(m.k);
    if (!x.lb && m.lb) x.lb = m.lb;
    days.set(m.d, x);
  }

  // Elo nội bộ theo ngày ở các CLB đã nối + ảnh chụp hiện tại, hạng trong CLB
  const links = (await env.DB.prepare(
    `SELECT l.club_id, l.player_id, c.club_name, m.data_json AS meta_json FROM players p JOIN club_player_links l ON l.gid = p.gid
     LEFT JOIN clubs c ON c.club_id = l.club_id LEFT JOIN club_meta m ON m.club_id = l.club_id
     WHERE p.account_uid = ? LIMIT 20`
  ).bind(uid).all()).results || [];
  const hist = links.length ? ((await env.DB.prepare(
    `SELECT h.club_id, h.day, h.elo FROM players p JOIN club_player_links l ON l.gid = p.gid
     JOIN elo_history h ON h.club_id = l.club_id AND h.player_id = l.player_id
     WHERE p.account_uid = ? AND h.day >= ? ORDER BY h.day`
  ).bind(uid, dateKeyDaysAgo(400)).all()).results || []) : [];
  const clubN = new Map();
  for (const m of all) if (m.k === "club") clubN.set(m.lb, (clubN.get(m.lb) || 0) + 1);
  const clubs = links.map(l => {
    const snap = (parseObj(l.meta_json) || {}).eloSnapshot;
    const r = snap && snap.r && typeof snap.r === "object" ? snap.r : {};
    const mine = typeof r[l.player_id] === "number" ? Math.round(r[l.player_id]) : null;
    const vals = Object.values(r).filter(v => typeof v === "number");
    const series = hist.filter(h => h.club_id === l.club_id).map(h => ({ d: h.day, e: h.elo }));
    const v2 = eloSinceOf(snap) || "";
    let peak = null, peakDay = null;
    for (const h of series) if (h.d >= dateKeyDaysAgo(183) && h.d >= v2 && (peak === null || h.e > peak)) { peak = h.e; peakDay = h.d; }
    if (mine !== null && (peak === null || mine > peak)) { peak = mine; peakDay = today; }
    // Elo đổi trong ngày = Elo cuối ngày − Elo cuối lần đánh trước (không tính bước nhảy ở mốc đổi cách tính)
    for (let i = 0; i < series.length; i++) {
      const x = days.get(series[i].d);
      if (x && i > 0 && !(v2 && series[i - 1].d < v2 && series[i].d >= v2)) x.ed = (x.ed || 0) + series[i].e - series[i - 1].e;
    }
    return {
      name: l.club_name || l.club_id, elo: mine, eloAt: mine !== null && snap && typeof snap.at === "number" ? snap.at : null,
      rank: mine !== null ? 1 + vals.filter(v => v > mine).length : null, of: vals.length || null,
      played: clubN.get(l.club_name || "") || 0,
      peak, peakDay, since: v2 || null, pm: snap && snap.s && typeof snap.s[l.player_id] === "number" ? snap.s[l.player_id] : null,
      series: series.filter(h => h.d >= dateKeyDaysAgo(183)).slice(-200)
    };
  });
  clubs.sort((a, b) => b.played - a.played);

  // Chi tiết trận gửi kèm: 3 ngày gần nhất theo giờ Việt Nam (app tự chọn hôm nay/hôm qua theo giờ máy)
  const recentFrom = new Date(Date.now() + 7 * 3600e3 - 3 * 864e5).toISOString().slice(0, 10);
  return {
    ok: true, today, recentFrom,
    summary: { played, won, streak: cur, best, bestDay, first: all.length ? all[all.length - 1].d : null },
    highlights: {
      partner: partner && { name: partner.name, n: partner.n, w: partner.w },
      rival: rival && { name: rival.name, n: rival.n, w: rival.w },
      nemesis: nemesis && { name: nemesis.name, n: nemesis.n, l: nemesis.n - nemesis.w }
    },
    clubs,
    days: [...days.values()].slice(0, 400),
    recent: all.filter(m => m.d >= recentFrom).slice(0, 80).map(histMatchOut)
  };
}

/* ---------- Xin vào CLB (bằng mã CLB hoặc mã công khai pid từ Tìm CLB) ---------- */
async function joinRequest(env, clubId, who, body, now) {
  const club = clubId ? await env.DB.prepare("SELECT club_name FROM clubs WHERE club_id = ?").bind(clubId).first() : null;
  if (!club) return jsonRes({ ok: false, code: "CLUB_NOT_FOUND", error: "Club not found" }, 404);
  const name = String(body.name || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 60);
  if (!name) return jsonRes({ ok: false, code: "NAME_REQUIRED", error: "Enter the name you use at the club" }, 400);
  const linked = await env.DB.prepare(
    "SELECT 1 AS x FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE p.account_uid = ? AND l.club_id = ?"
  ).bind(who.uid, clubId).first();
  if (linked) return jsonRes({ ok: false, code: "ALREADY_MEMBER", error: "Already linked to this club" }, 409);
  if (!(await allowPerDay(env, "jr:" + who.uid, 20, now))) return jsonRes({ ok: false, code: "TOO_MANY_REQUESTS", error: "Too many requests today" }, 429);
  await env.DB.prepare(
    `INSERT INTO join_requests (club_id, uid, name, created_at, status) VALUES (?, ?, ?, ?, 'pending')
     ON CONFLICT(club_id, uid) DO UPDATE SET name = excluded.name, created_at = excluded.created_at, status = 'pending',
       decided_by = NULL, decided_at = NULL, player_id = NULL`
  ).bind(clubId, who.uid, name, now).run();
  await pushSafe(async () => {
    const staff = (await staffUids(env, clubId, false)).filter(u => u !== who.uid);
    if (staff.length) await pushNotify(env, staff, "join_req", { club: club.club_name, name, tag: clubId }, now);
  });
  return jsonRes({ ok: true, clubName: club.club_name });
}

/* ---------- Tìm CLB: hồ sơ công khai do chủ CLB tự bật ---------- */

const PROFILE_LIMITS = { name: 60, area: 60, district: 60, venue: 80, address: 120, time: 40, guestFee: 40, contact: 120, about: 400 };
const PARAM_CHUNK = 90;   // D1: tối đa 100 tham số mỗi câu lệnh

async function inChunks(ids, fn) {
  const out = [];
  for (let i = 0; i < ids.length; i += PARAM_CHUNK) out.push(...(await fn(ids.slice(i, i + PARAM_CHUNK))));
  return out;
}

function cleanProfile(src, clubName) {
  const d = src && typeof src === "object" ? src : {};
  const p = {};
  for (const k of Object.keys(PROFILE_LIMITS)) p[k] = cleanText(d[k], PROFILE_LIMITS[k]);
  if (!p.name) p.name = cleanText(clubName, PROFILE_LIMITS.name);
  p.days = Array.isArray(d.days) ? [...new Set(d.days.map(Number).filter(x => Number.isInteger(x) && x >= 1 && x <= 7))].sort() : [];
  p.levels = Array.isArray(d.levels) ? TIERS.filter(x => d.levels.includes(x)) : [];
  p.guests = d.guests === true;
  p.lang = ["vi", "en", "ja"].includes(d.lang) ? d.lang : "vi";
  return p;
}

function cleanCoord(v, max) {
  const n = Number(v);
  return (v === null || v === undefined || v === "" || !isFinite(n) || Math.abs(n) > max) ? null : Math.round(n * 1000) / 1000;
}

async function handleProfile(env, clubId, body, now) {
  const club = await env.DB.prepare("SELECT club_name FROM clubs WHERE club_id = ?").bind(clubId).first();
  const row = await env.DB.prepare("SELECT pid, listed, data_json, lat, lng FROM club_profiles WHERE club_id = ?").bind(clubId).first();
  if (body.action !== "save") {
    return jsonRes({ ok: true, listed: !!(row && row.listed), pid: row ? row.pid : null,
      profile: row ? Object.assign(parseObj(row.data_json) || {}, { lat: row.lat, lng: row.lng }) : cleanProfile({}, club && club.club_name) });
  }
  const prof = cleanProfile(body.profile, club && club.club_name);
  const lat = cleanCoord(body.profile && body.profile.lat, 90), lng = cleanCoord(body.profile && body.profile.lng, 180);
  const listed = body.listed === true;
  if (listed && (!prof.area || !prof.venue)) return jsonRes({ ok: false, code: "PROFILE_INCOMPLETE", error: "Area and venue are required to list the club" }, 400);
  const pid = row ? row.pid : newPublicToken().slice(0, 12);
  await env.DB.prepare(
    `INSERT INTO club_profiles (club_id, pid, listed, data_json, lat, lng, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(club_id) DO UPDATE SET listed = excluded.listed, data_json = excluded.data_json, lat = excluded.lat, lng = excluded.lng, updated_at = excluded.updated_at`
  ).bind(clubId, pid, listed ? 1 : 0, JSON.stringify(prof), lat, lng, now).run();
  return jsonRes({ ok: true, listed, pid, profile: Object.assign(prof, { lat, lng }) });
}

function foldText(s) {
  return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "d").toLowerCase();
}

function distKm(a, b, c, d) {
  const r = x => x * Math.PI / 180;
  const h = Math.sin(r(c - a) / 2) ** 2 + Math.cos(r(a)) * Math.cos(r(c)) * Math.sin(r(d - b) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

async function publicClubs(env, body) {
  const onePid = /^[A-Za-z0-9_-]{8,40}$/.test(String(body.pid || "")) ? String(body.pid) : null;
  const rows = onePid
    ? ((await env.DB.prepare("SELECT club_id, pid, data_json, lat, lng, updated_at FROM club_profiles WHERE pid = ? AND listed = 1").bind(onePid).all()).results || [])
    : ((await env.DB.prepare("SELECT club_id, pid, data_json, lat, lng, updated_at FROM club_profiles WHERE listed = 1 ORDER BY updated_at DESC LIMIT 500").all()).results || []);
  if (onePid && !rows.length) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const q = foldText(cleanText(body.q, 60)), day = Number(body.day), level = TIERS.includes(body.level) ? body.level : null;
  const lat = cleanCoord(body.lat, 90), lng = cleanCoord(body.lng, 180);
  let list = rows.map(r => Object.assign({ _id: r.club_id, pid: r.pid, lat: r.lat, lng: r.lng }, parseObj(r.data_json) || {}));
  list = list.filter(c =>
    (!q || foldText([c.name, c.area, c.district, c.venue, c.address].join(" ")).includes(q)) &&
    (!(day >= 1 && day <= 7) || (c.days || []).includes(day)) &&
    (!level || !(c.levels || []).length || c.levels.includes(level)) &&
    (body.guests !== true || c.guests === true));
  const ids = list.map(c => c._id);
  const since = dateKeyDaysAgo(30);
  const members = await inChunks(ids, part => env.DB.prepare(
    `SELECT club_id, COUNT(*) AS n FROM club_players WHERE deleted = 0 AND ${NOT_GUEST} AND club_id IN (${part.map(() => "?").join(",")}) GROUP BY club_id`
  ).bind(...part).all().then(r => r.results || []));
  const acts = await inChunks(ids, part => env.DB.prepare(
    `SELECT club_id, MAX(match_date) AS last, MIN(match_date) AS first, COUNT(DISTINCT match_date) AS days,
            COUNT(DISTINCT CASE WHEN match_date >= ? THEN match_date END) AS s30
     FROM match_players WHERE club_id IN (${part.map(() => "?").join(",")}) GROUP BY club_id`
  ).bind(since, ...part).all().then(r => r.results || []));
  const qual = new Set();
  for (let i = 0; i < ids.length; i += PARAM_CHUNK) for (const x of await qualifiedClubs(env, ids.slice(i, i + PARAM_CHUNK))) qual.add(x);
  const mMap = new Map(members.map(r => [r.club_id, r.n])), aMap = new Map(acts.map(r => [r.club_id, r]));
  const linkedSet = new Set(await inChunks(ids, part => env.DB.prepare(
    `SELECT DISTINCT a FROM club_links WHERE a IN (${part.map(() => "?").join(",")})`
  ).bind(...part).all().then(r => (r.results || []).map(x => x.a))));
  const out = list.map(c => {
    const a = aMap.get(c._id) || {};
    const o = {
      pid: c.pid, name: c.name, area: c.area, district: c.district, venue: c.venue, address: c.address, days: c.days || [], time: c.time,
      levels: c.levels || [], guests: !!c.guests, guestFee: c.guestFee, contact: c.contact, about: c.about, lang: c.lang,
      members: mMap.get(c._id) || 0, sessions30: a.s30 || 0, lastActive: a.last || null, qualified: qual.has(c._id),
      since: a.first || null, playDays: a.days || 0,   // hoạt động từ (trận đầu tiên trên app) + số ngày đã đánh: tăng độ tin cậy
      transparent: qual.has(c._id) && linkedSet.has(c._id) && (a.s30 || 0) >= 2,
      lat: c.lat, lng: c.lng, dist: (lat !== null && lng !== null && c.lat !== null && c.lng !== null) ? Math.round(distKm(lat, lng, c.lat, c.lng) * 10) / 10 : null
    };
    return o;
  });
  out.sort((x, y) => (x.dist !== null && y.dist !== null) ? x.dist - y.dist
    : (x.dist !== null ? -1 : y.dist !== null ? 1 : (String(y.lastActive || "").localeCompare(String(x.lastActive || "")) || y.members - x.members)));
  if (onePid) return jsonRes({ ok: true, club: out[0] });
  return jsonRes({ ok: true, total: out.length, clubs: out.slice(0, 60) });
}

/* ---------- Sổ thu tiền từng buổi & báo cáo năm ----------
 * App máy CLB tự gửi bảng tiền mỗi buổi (đúng số trong tab Tính tiền: tiền sân, số cầu, tiền cầu, nước, lố giờ,
 * từng người phải trả, đã thu chưa) lên club_ledger / ledger_items. Gửi theo NGÀY: mỗi lần gửi thay trọn các buổi
 * của ngày đó (ngày đổi từ 1 buổi sang 2 buổi không bị đếm trùng). Chỉ ghi dòng thật sự đổi để giữ hạn mức ghi D1.
 * - POST /api/club/ledger  { clubId, deviceToken, days: [{ day, ss: [{ ses, d: {...}, r: [{ p, a, pd, n, g }] }] }] }
 * - POST /api/club/report  { clubId, deviceToken, year } → báo cáo 12 tháng: buổi, giờ hoạt động (từ trận đầu tới
 *   trận cuối mỗi buổi), giờ sân có người đánh, trận, VĐV, số cầu, chi phí, đã tính thu, đã thu; giải đấu; trận đánh thêm.
 * - POST /api/player/stats { idToken, year } → VĐV xem riêng: trận, phút thi đấu, tiền sân theo tháng (không công khai).
 * Thời lượng trận: lúc lên sân (on) → lúc xong (doneAt). Trận cũ chưa có "on": dựng lại theo sân (trận trên cùng sân
 * bắt đầu khi trận trước xong), giới hạn 8–40 phút, không có giờ thì tính 15 phút.
 */
const LEDGER_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS club_ledger (club_id TEXT NOT NULL, day TEXT NOT NULL, ses TEXT NOT NULL, data_json TEXT NOT NULL, updated_at INTEGER NOT NULL, PRIMARY KEY (club_id, day, ses)) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS ledger_items (club_id TEXT NOT NULL, day TEXT NOT NULL, ses TEXT NOT NULL, player_id TEXT NOT NULL, amount REAL NOT NULL, paid INTEGER NOT NULL DEFAULT 0, n INTEGER NOT NULL DEFAULT 0, guest INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (club_id, day, ses, player_id)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_ledger_items_player ON ledger_items (club_id, player_id, day)',
  // Bộ đếm theo tháng (trận đánh thêm: xo = đã mở, xd = bị báo sai, xr = chủ CLB từ chối). Dòng "_t0" = mốc bắt đầu đếm.
  'CREATE TABLE IF NOT EXISTS club_counts (club_id TEXT NOT NULL, month TEXT NOT NULL, k TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (club_id, month, k)) WITHOUT ROWID'
];
AUTO_SCHEMA.push(...LEDGER_SCHEMA);

// Gói nhỏ: gói miễn phí của Cloudflare giới hạn số câu lệnh D1 mỗi lần gọi (app gửi tối đa 3 ngày mỗi lần)
const LEDGER_MAX_DAYS = 3, LEDGER_MAX_SES = 4, LEDGER_MAX_ROWS = 160, LEDGER_MAX_STMTS = 42;
const DUR_MIN_MS = 8 * 60000, DUR_MAX_MS = 40 * 60000, DUR_DEF_MS = 15 * 60000, SPAN_MAX_MS = 12 * 3600000;

function ledgerNum(v, max) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 && n <= max ? Math.round(n * 100) / 100 : 0;
}
function ledgerInt(v, max) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= max ? n : 0;
}
function ledgerTs(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 1.5e12 && n < 4e12 ? Math.round(n) : 0;
}
function cleanLedgerData(d) {
  const x = d && typeof d === "object" ? d : {};
  return {
    s: ledgerTs(x.s), e: ledgerTs(x.e), n: ledgerInt(x.n, 2000), p: ledgerInt(x.p, 1000),
    cur: /^[A-Z]{3}$/.test(String(x.cur || "")) ? String(x.cur) : "VND",
    flat: x.flat ? 1 : 0, mode: cleanText(x.mode, 12),
    court: ledgerNum(x.court, 1e9), sh: x.sh == null || x.flat ? null : ledgerInt(x.sh, 5000), shp: ledgerNum(x.shp, 1e7),
    shuttle: ledgerNum(x.shuttle, 1e9), water: ledgerNum(x.water, 1e9), ot: ledgerNum(x.ot, 1e9),
    chg: ledgerNum(x.chg, 1e10), paid: ledgerNum(x.paid, 1e10)
  };
}
function cleanLedgerRows(list) {
  const out = [], seen = new Set();
  for (const r of (Array.isArray(list) ? list : []).slice(0, LEDGER_MAX_ROWS)) {
    const p = cleanText(r && r.p, 64);
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push({ p, a: ledgerNum(r.a, 1e9), pd: r.pd ? 1 : 0, n: ledgerInt(r.n, 200), g: r.g ? 1 : 0 });
  }
  return out;
}

async function handleLedger(env, clubId, body, now) {
  const days = Array.isArray(body.days) ? body.days.slice(0, LEDGER_MAX_DAYS) : [];
  const lo = dateKeyDaysAgo(400), hi = dateKeyDaysAgo(-2);
  const stmts = [];
  let n = 0;
  for (const x of days) {
    const day = String((x && x.day) || "");
    if (!isDateKey(day) || day < lo || day > hi) continue;
    const ss = [], keys = new Set();
    for (const s of (Array.isArray(x.ss) ? x.ss : []).slice(0, LEDGER_MAX_SES)) {
      const ses = cleanText(s && s.ses, 40);
      if (keys.has(ses)) continue;
      keys.add(ses);
      ss.push({ ses, d: cleanLedgerData(s && s.d), r: cleanLedgerRows(s && s.r) });
    }
    if (stmts.length + 2 + 3 * ss.length > LEDGER_MAX_STMTS) break;   // phần còn lại app gửi lần sau
    const keep = JSON.stringify(ss.map(s => s.ses));
    // Buổi không còn trong ngày (đổi cách chia buổi, xoá hết trận): bỏ
    stmts.push(env.DB.prepare("DELETE FROM club_ledger WHERE club_id = ? AND day = ? AND ses NOT IN (SELECT value FROM json_each(?))").bind(clubId, day, keep));
    stmts.push(env.DB.prepare("DELETE FROM ledger_items WHERE club_id = ? AND day = ? AND ses NOT IN (SELECT value FROM json_each(?))").bind(clubId, day, keep));
    for (const s of ss) {
      const rows = JSON.stringify(s.r);
      stmts.push(env.DB.prepare(
        `INSERT INTO club_ledger (club_id, day, ses, data_json, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(club_id, day, ses) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at
         WHERE club_ledger.data_json IS NOT excluded.data_json`
      ).bind(clubId, day, s.ses, JSON.stringify(s.d), now));
      stmts.push(env.DB.prepare(
        "DELETE FROM ledger_items WHERE club_id = ? AND day = ? AND ses = ? AND player_id NOT IN (SELECT json_extract(value, '$.p') FROM json_each(?))"
      ).bind(clubId, day, s.ses, rows));
      if (s.r.length) stmts.push(env.DB.prepare(
        `INSERT INTO ledger_items (club_id, day, ses, player_id, amount, paid, n, guest)
         SELECT ?1, ?2, ?3, json_extract(value, '$.p'), json_extract(value, '$.a'), json_extract(value, '$.pd'), json_extract(value, '$.n'), json_extract(value, '$.g')
         FROM json_each(?4) WHERE true
         ON CONFLICT(club_id, day, ses, player_id) DO UPDATE SET amount = excluded.amount, paid = excluded.paid, n = excluded.n, guest = excluded.guest
         WHERE ledger_items.amount IS NOT excluded.amount OR ledger_items.paid IS NOT excluded.paid
            OR ledger_items.n IS NOT excluded.n OR ledger_items.guest IS NOT excluded.guest`
      ).bind(clubId, day, s.ses, rows));
    }
    n++;
  }
  if (stmts.length) await env.DB.batch(stmts);
  return jsonRes({ ok: true, days: n });
}

/** Bộ đếm trận đánh thêm: lần đầu (chưa có mốc "_t0") chép số đang có trong bảng, sau đó cộng theo sự kiện. */
function countSeedStmts(env, clubId, now) {
  const fresh = "NOT EXISTS (SELECT 1 FROM club_counts WHERE club_id = ?1 AND month = '-' AND k = '_t0')";
  const seed = (k, cond) => env.DB.prepare(
    `INSERT OR IGNORE INTO club_counts (club_id, month, k, n)
     SELECT ?1, substr(day, 1, 7), '${k}', COUNT(*) FROM extra_matches WHERE club_id = ?1 ${cond} AND ${fresh} GROUP BY substr(day, 1, 7)`
  ).bind(clubId);
  return [
    seed("xo", ""), seed("xd", "AND status = 'disputed'"), seed("xr", "AND status = 'rejected'"),
    env.DB.prepare("INSERT OR IGNORE INTO club_counts (club_id, month, k, n) VALUES (?, '-', '_t0', ?)").bind(clubId, now)
  ];
}
function countIncStmt(env, clubId, day, k) {
  return env.DB.prepare(
    "INSERT INTO club_counts (club_id, month, k, n) VALUES (?, ?, ?, 1) ON CONFLICT(club_id, month, k) DO UPDATE SET n = n + 1"
  ).bind(clubId, String(day || "").slice(0, 7), k);
}

/** Giờ của từng trận, tính ngay trong D1 (không tốn CPU của Worker, CLB lớn cả năm vài chục nghìn trận):
 *  bắt đầu = lúc lên sân (on); trận cũ chưa có "on" = max(lúc tạo, lúc trận trước trên cùng sân xong);
 *  thời lượng 8–40 phút (nhập kết quả muộn không kéo dài trận); không có giờ = 15 phút.
 *  daysSql: câu con trả (club_id, match_date) cần tính. Trả bảng x(club_id, id, d, ses, dur, start). */
function matchDurCte(daysSql) {
  const cols = (t) => `${t}.club_id, ${t}.match_id AS id, ${t}.match_date AS d, COALESCE(json_extract(${t}.data_json, '$.ses'), '') AS ses,
      json_extract(${t}.data_json, '$.court') AS court, json_extract(${t}.data_json, '$.at') AS at,
      json_extract(${t}.data_json, '$.on') AS st, json_extract(${t}.data_json, '$.doneAt') AS done`;
  const ok = (t) => `json_valid(${t}.data_json) AND COALESCE(json_extract(${t}.data_json, '$.ext'), '') = ''`;
  return `days AS (${daysSql}),
    m AS (
      SELECT ${cols("a")} FROM club_match_archive a JOIN days ON days.club_id = a.club_id AND days.match_date = a.match_date WHERE ${ok("a")}
      UNION ALL
      SELECT ${cols("c")} FROM club_matches c JOIN days ON days.club_id = c.club_id AND days.match_date = c.match_date
      WHERE c.deleted = 0 AND c.status = 'done' AND c.win_side IN ('a', 'b') AND ${ok("c")}
        AND NOT EXISTS (SELECT 1 FROM club_match_archive z WHERE z.club_id = c.club_id AND z.match_id = c.match_id)),
    p AS (SELECT m.*, LAG(done) OVER (PARTITION BY club_id, d, ses, COALESCE(CAST(court AS TEXT), '#' || id) ORDER BY done) AS prev FROM m),
    q AS (SELECT club_id, id, d, ses, done, CASE WHEN st > 0 THEN st ELSE MAX(COALESCE(at, 0), COALESCE(prev, 0)) END AS s0 FROM p),
    r AS (SELECT q.*, CASE WHEN done > 0 AND s0 > 0 AND done - s0 > 0 THEN done - s0 END AS raw FROM q),
    x AS (SELECT club_id, id, d, ses,
      CASE WHEN raw IS NULL THEN ${DUR_DEF_MS} WHEN raw > ${DUR_MAX_MS} THEN ${DUR_MAX_MS} WHEN raw < ${DUR_MIN_MS} THEN ${DUR_MIN_MS} ELSE raw END AS dur,
      CASE WHEN raw IS NULL THEN (CASE WHEN done > 0 THEN done - ${DUR_DEF_MS} ELSE 0 END) WHEN raw < ${DUR_MIN_MS} THEN done - ${DUR_MIN_MS} ELSE s0 END AS start
      FROM r)`;
}

function yearOf(body, now) {
  const yNow = new Date(now + 7 * 3600000).getUTCFullYear();
  const y = Number(body && body.year);
  return { year: Number.isInteger(y) && y >= 2020 && y <= yNow + 1 ? y : yNow, yNow };
}
function emptyMonths(year) {
  return Array.from({ length: 12 }, (_, i) => year + "-" + String(i + 1).padStart(2, "0"));
}

async function clubReport(env, clubId, body, now) {
  const { year, yNow } = yearOf(body, now);
  const from = year + "-01-01", to = year + "-12-31";
  const t0 = Date.UTC(year, 0, 1) - 7 * 3600000, t1 = Date.UTC(year + 1, 0, 1) - 7 * 3600000;
  await env.DB.batch(countSeedStmts(env, clubId, now));
  const [fa, fl, pl, lg, cn, tr] = await env.DB.batch([
    env.DB.prepare("SELECT MIN(match_date) AS d, COUNT(DISTINCT match_date) AS n FROM club_match_archive WHERE club_id = ?").bind(clubId),
    env.DB.prepare("SELECT MIN(match_date) AS d FROM club_matches WHERE club_id = ? AND deleted = 0 AND status = 'done'").bind(clubId),
    env.DB.prepare(
      `SELECT substr(match_date, 1, 7) AS m, COUNT(DISTINCT CASE WHEN is_guest = 0 THEN player_id END) AS mem,
              COUNT(DISTINCT CASE WHEN is_guest = 1 THEN player_id END) AS gst, COUNT(DISTINCT match_date || '|' || player_id) AS visits
       FROM match_players WHERE club_id = ? AND match_date >= ? AND match_date <= ? GROUP BY m`
    ).bind(clubId, from, to),
    env.DB.prepare("SELECT day, ses, data_json FROM club_ledger WHERE club_id = ? AND day >= ? AND day <= ?").bind(clubId, from, to),
    env.DB.prepare("SELECT month, k, n FROM club_counts WHERE club_id = ? AND month >= ? AND month <= ?").bind(clubId, year + "-01", year + "-12"),
    env.DB.prepare(
      `SELECT t.id, json_extract(t.data_json, '$.name') AS name, json_extract(t.data_json, '$.date') AS date, t.status, t.created_at,
         (SELECT COUNT(*) FROM t_matches m WHERE m.tid = t.id) AS n,
         (SELECT COUNT(*) FROM t_matches m WHERE m.tid = t.id AND m.status = 'done') AS done,
         (SELECT COUNT(*) FROM t_matches m WHERE m.tid = t.id AND m.status = 'walkover') AS wo,
         (SELECT COUNT(*) FROM t_log l WHERE l.tid = t.id AND l.action = 'complaint') AS cmp
       FROM tournaments t
       WHERE (t.id IN (SELECT tid FROM t_club WHERE club_id = ?1)
              OR t.owner_uid IN (SELECT uid FROM club_members WHERE club_id = ?1 AND role = 'owner'))
         AND t.created_at >= ?2 AND t.created_at < ?3
       ORDER BY t.created_at`
    ).bind(clubId, t0, t1)
  ]);
  const firsts = [(fa.results || [])[0], (fl.results || [])[0]].map(r => r && r.d).filter(Boolean).sort();
  const since = firsts[0] || null;

  const M = new Map(emptyMonths(year).map(m => [m, {
    m, ses: 0, span: 0, play: 0, matches: 0, mem: 0, gst: 0, visits: 0,
    lg: 0, court: 0, sh: 0, shKnown: 0, shuttle: 0, water: 0, ot: 0, chg: 0, chgItem: 0, paid: 0, flat: 0,
    xo: 0, xd: 0, xr: 0
  }]));
  // Mỗi buổi (ngày + mã buổi): số trận, giờ sân có người đánh, lúc trận đầu lên sân, lúc trận cuối xong
  const sesRows = (await env.DB.prepare(
    `WITH ${matchDurCte("SELECT DISTINCT club_id, match_date FROM club_match_archive WHERE club_id = ?1 AND match_date >= ?2 AND match_date <= ?3 UNION SELECT DISTINCT club_id, match_date FROM club_matches WHERE club_id = ?1 AND match_date >= ?2 AND match_date <= ?3 AND deleted = 0 AND status = 'done'")}
     SELECT d, ses, COUNT(*) AS n, SUM(dur) AS play, MIN(CASE WHEN start > 0 THEN start END) AS s, MAX(CASE WHEN start > 0 THEN start + dur END) AS e
     FROM x GROUP BY d, ses`
  ).bind(clubId, from, to).all()).results || [];
  const timedDays = new Set(sesRows.filter(r => r.s > 0).map(r => r.d)), countedDays = new Set();
  for (const r of sesRows) {
    const x = M.get(String(r.d).slice(0, 7));
    if (!x) continue;
    x.matches += r.n || 0; x.play += r.play || 0;
    if (r.s > 0) { x.ses++; x.span += Math.min(SPAN_MAX_MS, Math.max(0, (r.e || 0) - r.s)); }
    else if (!timedDays.has(r.d) && !countedDays.has(r.d)) { countedDays.add(r.d); x.ses++; }   // trận cũ không có giờ: 1 buổi/ngày
  }
  for (const r of (pl.results || [])) { const x = M.get(r.m); if (x) { x.mem = r.mem || 0; x.gst = r.gst || 0; x.visits = r.visits || 0; } }
  let cur = null, curAt = "";
  for (const r of (lg.results || [])) {
    const x = M.get(String(r.day).slice(0, 7)), d = parseObj(r.data_json);
    if (!x || !d) continue;
    x.lg++;
    if (d.flat) x.flat++;
    else { x.court += d.court || 0; x.shuttle += d.shuttle || 0; x.water += d.water || 0; x.chgItem += d.chg || 0; if (d.sh != null) { x.sh += d.sh; x.shKnown++; } }
    x.ot += d.ot || 0; x.chg += d.chg || 0; x.paid += d.paid || 0;
    if (d.cur && r.day >= curAt) { cur = d.cur; curAt = r.day; }
  }
  for (const r of (cn.results || [])) { const x = M.get(r.month); if (x && (r.k === "xo" || r.k === "xd" || r.k === "xr")) x[r.k] = r.n || 0; }

  const months = [...M.values()].map(x => ({
    m: x.m, sessions: x.ses, hours: Math.round(x.span / 360000) / 10, playHours: Math.round(x.play / 360000) / 10, matches: x.matches,
    members: x.mem, guests: x.gst, visits: x.visits,
    ledgerSessions: x.lg, flatSessions: x.flat, court: x.court, shuttles: x.shKnown ? x.sh : null, shuttleSessions: x.shKnown,
    shuttleCost: x.shuttle, water: x.water, overtime: x.ot, charged: x.chg, chargedItemized: x.chgItem, paid: x.paid,
    extraOpened: x.xo, extraDisputed: x.xd, extraRejected: x.xr
  }));
  const sum = k => months.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const tours = (tr.results || []).map(r => ({ name: r.name || "", date: r.date || null, status: r.status, matches: r.n || 0, done: r.done || 0, walkover: r.wo || 0, complaints: r.cmp || 0 }));
  const firstYear = since ? Number(since.slice(0, 4)) : yNow;
  return jsonRes({
    ok: true, year, since, playDaysAll: ((fa.results || [])[0] || {}).n || 0, cur: cur || null,
    years: Array.from({ length: Math.max(1, yNow - Math.min(firstYear, yNow) + 1) }, (_, i) => Math.min(firstYear, yNow) + i),
    months,
    total: {
      sessions: sum("sessions"), hours: Math.round(sum("hours") * 10) / 10, playHours: Math.round(sum("playHours") * 10) / 10, matches: sum("matches"),
      visits: sum("visits"), ledgerSessions: sum("ledgerSessions"), flatSessions: sum("flatSessions"), court: sum("court"),
      shuttles: months.some(x => x.shuttles != null) ? sum("shuttles") : null, shuttleSessions: sum("shuttleSessions"), shuttleCost: sum("shuttleCost"),
      water: sum("water"), overtime: sum("overtime"), charged: sum("charged"), chargedItemized: sum("chargedItemized"), paid: sum("paid"),
      extraOpened: sum("extraOpened"), extraDisputed: sum("extraDisputed"), extraRejected: sum("extraRejected")
    },
    tours: {
      count: tours.length, matches: tours.reduce((s, x) => s + x.matches, 0), done: tours.reduce((s, x) => s + x.done, 0),
      walkover: tours.reduce((s, x) => s + x.walkover, 0), complaints: tours.reduce((s, x) => s + x.complaints, 0), list: tours.slice(-20)
    }
  });
}

/** VĐV xem riêng: số trận, phút thi đấu ở CLB và tiền sân theo tháng (gồm cả lần làm khách ở CLB khác). */
async function playerStats(env, uid, body, now) {
  const { year, yNow } = yearOf(body, now);
  const from = year + "-01-01", to = year + "-12-31";
  const pairs = `pairs AS (
      SELECT l.club_id, l.player_id FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE p.account_uid = ?1
      UNION SELECT club_id, player_id FROM club_visits WHERE uid = ?1)`;
  const mine = `mine AS (SELECT DISTINCT mp.club_id, mp.match_id, mp.match_date FROM match_players mp
      JOIN pairs y ON mp.club_id = y.club_id AND mp.player_id = y.player_id WHERE mp.match_date >= ?2 AND mp.match_date <= ?3)`;
  const [mp, money] = await env.DB.batch([
    env.DB.prepare(`WITH ${pairs}, ${mine}, ${matchDurCte("SELECT DISTINCT club_id, match_date FROM mine")}
      SELECT substr(mine.match_date, 1, 7) AS m, COUNT(*) AS n, SUM(COALESCE(x.dur, ${DUR_DEF_MS})) AS ms
      FROM mine LEFT JOIN x ON x.club_id = mine.club_id AND x.id = mine.match_id GROUP BY m`).bind(uid, from, to),
    env.DB.prepare(`WITH ${pairs} SELECT substr(li.day, 1, 7) AS m, COALESCE(json_extract(cl.data_json, '$.cur'), 'VND') AS cur,
        SUM(li.amount) AS amt, SUM(CASE WHEN li.paid = 1 THEN li.amount ELSE 0 END) AS paid, COUNT(*) AS ses
      FROM ledger_items li JOIN pairs x ON li.club_id = x.club_id AND li.player_id = x.player_id
      LEFT JOIN club_ledger cl ON cl.club_id = li.club_id AND cl.day = li.day AND cl.ses = li.ses
      WHERE li.day >= ?2 AND li.day <= ?3 AND li.amount > 0 GROUP BY m, cur`).bind(uid, from, to)
  ]);
  const M = new Map(emptyMonths(year).map(m => [m, { m, matches: 0, minutes: 0, money: [] }]));
  for (const r of (mp.results || [])) {
    const x = M.get(r.m);
    if (x) { x.matches = r.n || 0; x.minutes = (r.ms || 0) / 60000; }
  }
  for (const r of (money.results || [])) {
    const x = M.get(r.m);
    if (x) x.money.push({ cur: r.cur, amount: Math.round((r.amt || 0) * 100) / 100, paid: Math.round((r.paid || 0) * 100) / 100, sessions: r.ses || 0 });
  }
  const months = [...M.values()].map(x => Object.assign(x, { minutes: Math.round(x.minutes) }));
  const totMoney = new Map();
  for (const x of months) for (const mo of x.money) {
    const t = totMoney.get(mo.cur) || { cur: mo.cur, amount: 0, paid: 0, sessions: 0 };
    t.amount += mo.amount; t.paid += mo.paid; t.sessions += mo.sessions; totMoney.set(mo.cur, t);
  }
  return {
    ok: true, year, years: Array.from({ length: Math.min(5, yNow - 2024 + 1) }, (_, i) => yNow - i).filter(y => y >= 2024),
    months,
    total: { matches: months.reduce((s, x) => s + x.matches, 0), minutes: months.reduce((s, x) => s + x.minutes, 0), money: [...totMoney.values()] }
  };
}

/* ---------- Trận đánh thêm ngoài giờ CLB ---------- */

const EXTRA_JOIN_MS = 30 * 60 * 1000;
const EXTRA_SCORE_MS = 24 * 3600 * 1000;
const EXTRA_PER_DAY = 10;
const EXTRA_WEEK_MAX = 10;

async function memberOf(env, uid, clubId) {
  return env.DB.prepare(
    `SELECT l.player_id, cp.name FROM players p JOIN club_player_links l ON l.gid = p.gid
     LEFT JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id
     WHERE p.account_uid = ? AND l.club_id = ? LIMIT 1`
  ).bind(uid, clubId).first();
}

function extraView(r, uid, clubName) {
  const d = parseObj(r.data_json) || {};
  const sides = { a: d.a || [], b: d.b || [] };
  const mine = sides.a.some(x => x.uid === uid) ? "a" : (sides.b.some(x => x.uid === uid) ? "b" : null);
  const all = sides.a.concat(sides.b);
  const loser = d.win ? (d.win === "a" ? "b" : "a") : null;
  const losers = loser ? sides[loser].filter(x => x.uid !== d.scoredBy) : [];
  const canConfirm = r.status === "scored" && !!mine && uid !== d.scoredBy &&
    (losers.length ? losers.some(x => x.uid === uid) : true);
  const full = sides.a.length === r.size / 2 && sides.b.length === r.size / 2;
  return {
    id: r.id, club: clubName || "", day: r.day, size: r.size, status: r.status,
    a: sides.a.map(x => x.name), b: sides.b.map(x => x.name), sa: d.sa ?? null, sb: d.sb ?? null, win: d.win || null,
    mine, creator: r.creator_uid === uid, joinOpen: r.status === "open" && r.expires_at > Date.now() && !full,
    token: r.creator_uid === uid && r.status === "open" ? r.token : undefined, expiresAt: r.expires_at,
    counts: r.size === 4 && all.length === 4 && all.every(x => x.member),
    canScore: r.creator_uid === uid && ["open", "scored", "disputed"].includes(r.status) && full && r.created_at + EXTRA_SCORE_MS > Date.now(),
    canConfirm
  };
}

async function handleExtraPlayer(env, uid, body, now) {
  const action = String(body.action || "list");
  if (action === "list") {
    const rows = (await env.DB.prepare(
      `SELECT e.*, c.club_name FROM extra_players x JOIN extra_matches e ON e.id = x.id JOIN clubs c ON c.club_id = e.club_id
       WHERE x.uid = ? AND e.created_at > ? ORDER BY e.created_at DESC LIMIT 30`
    ).bind(uid, now - 60 * 864e5).all()).results || [];
    return jsonRes({ ok: true, items: rows.map(r => extraView(r, uid, r.club_name)) });
  }
  if (action === "create") {
    const clubId = String(body.clubId || "");
    const mem = await memberOf(env, uid, clubId);
    if (!mem) return jsonRes({ ok: false, code: "NOT_MEMBER", error: "You are not linked to this club" }, 403);
    const size = Number(body.size) === 2 ? 2 : 4;
    const day = String(body.day || "");
    const dt = Date.parse(day + "T12:00:00Z");
    if (!isDateKey(day) || !isFinite(dt) || Math.abs(dt - now) > 2 * 864e5) return jsonRes({ ok: false, code: "BAD_DATE", error: "Bad date" }, 400);
    if (!(await allowPerDay(env, "extra:" + uid, EXTRA_PER_DAY, now))) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many extra matches today" }, 429);
    const id = "x" + newPublicToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 10).toLowerCase();
    const token = newPublicToken();
    const data = { a: [{ uid, name: mem.name || "?", pid: mem.player_id, member: true }], b: [] };
    await env.DB.batch([
      ...countSeedStmts(env, clubId, now),   // trước khi thêm trận mới: lần đầu chép số đang có
      countIncStmt(env, clubId, day, "xo"),
      env.DB.prepare("INSERT INTO extra_matches (id, club_id, token, creator_uid, size, day, status, data_json, created_at, expires_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?)")
        .bind(id, clubId, token, uid, size, day, JSON.stringify(data), now, now + EXTRA_JOIN_MS, now),
      env.DB.prepare("INSERT INTO extra_players (id, uid, side, at) VALUES (?, ?, 'a', ?)").bind(id, uid, now),
      env.DB.prepare("DELETE FROM extra_matches WHERE status IN ('open', 'scored', 'disputed') AND created_at < ?").bind(now - 30 * 864e5)
    ]);
    return jsonRes({ ok: true, id, token, expiresAt: now + EXTRA_JOIN_MS });
  }
  const r = await env.DB.prepare("SELECT e.*, c.club_name FROM extra_matches e JOIN clubs c ON c.club_id = e.club_id WHERE e.id = ?").bind(String(body.id || "")).first();
  const inIt = r ? await env.DB.prepare("SELECT side FROM extra_players WHERE id = ? AND uid = ?").bind(r.id, uid).first() : null;
  if (!r || !inIt) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const d = parseObj(r.data_json) || {};
  const v = extraView(r, uid, r.club_name);
  const save = (status, extra) => env.DB.prepare("UPDATE extra_matches SET status = ?, data_json = ?, updated_at = ? WHERE id = ?")
    .bind(status, JSON.stringify(Object.assign(d, extra || {})), now, r.id).run();
  if (action === "cancel") {
    if (!v.creator || !["open", "scored", "disputed"].includes(r.status)) return jsonRes({ ok: false, code: "CANNOT_CANCEL", error: "Cannot cancel" }, 409);
    await env.DB.batch([env.DB.prepare("DELETE FROM extra_matches WHERE id = ?").bind(r.id), env.DB.prepare("DELETE FROM extra_players WHERE id = ?").bind(r.id)]);
    return jsonRes({ ok: true, cancelled: true });
  }
  if (action === "score") {
    if (!v.canScore) return jsonRes({ ok: false, code: "CANNOT_SCORE", error: "Cannot enter the score now" }, 409);
    const sa = body.sa, sb = body.sb;
    if (!Number.isInteger(sa) || !Number.isInteger(sb) || sa < 0 || sb < 0 || sa > 99 || sb > 99 || sa === sb) return jsonRes({ ok: false, code: "BAD_SCORE", error: "Invalid score" }, 400);
    await save("scored", { sa, sb, win: sa > sb ? "a" : "b", scoredBy: uid, scoredAt: now });
    return jsonRes({ ok: true, status: "scored" });
  }
  if (action === "confirm" || action === "dispute") {
    if (!v.canConfirm) return jsonRes({ ok: false, code: "CANNOT_CONFIRM", error: "Only a player on the losing side can confirm" }, 409);
    const st = action === "confirm" ? (v.counts ? "confirmed" : "history") : "disputed";
    if (st === "disputed") {
      // Báo sai tỉ số: đếm vào báo cáo năm của CLB (bảng trận đánh thêm tự xoá trận bị báo sai sau 30 ngày)
      await env.DB.batch([...countSeedStmts(env, r.club_id, now), countIncStmt(env, r.club_id, r.day, "xd"),
        env.DB.prepare("UPDATE extra_matches SET status = ?, data_json = ?, updated_at = ? WHERE id = ?")
          .bind(st, JSON.stringify(Object.assign(d, { answeredBy: uid, answeredAt: now })), now, r.id)]);
    } else await save(st, { answeredBy: uid, answeredAt: now });
    return jsonRes({ ok: true, status: st });
  }
  return jsonRes({ ok: false, error: "Unknown action" }, 400);
}

/** Trang checkin.html ở chế độ trận đánh thêm: xem, xem trước, vào một bên. */
async function extraCheckin(request, env, r, body, now) {
  const d = parseObj(r.data_json) || { a: [], b: [] };
  if (r.status !== "open" || r.expires_at < now) return jsonRes({ ok: false, code: "EXPIRED", error: "Code expired" }, 410);
  const creator = (d.a.concat(d.b).find(x => x.uid === r.creator_uid) || {}).name || "";
  const info = { ok: true, mode: "extra", club: { name: r.club_name || "" }, match: { creator, size: r.size, sides: { a: d.a.map(x => x.name), b: d.b.map(x => x.name) }, expiresAt: r.expires_at } };
  if (!body.action) return jsonRes(info);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const a = await authAccount(env, body, ip, now);
  if (a.res) return a.res;
  const uid = a.who.uid;
  const mem = await memberOf(env, uid, r.club_id);
  const cardRow = await env.DB.prepare("SELECT display_name FROM player_cards WHERE uid = ?").bind(uid).first();
  const joined = d.a.concat(d.b).some(x => x.uid === uid);
  if (body.action === "preview") {
    return jsonRes({ ok: true, me: { cardName: mem ? mem.name : (cardRow ? cardRow.display_name : null), tier: null, elo: null, peak6m: null, reliability: "low", selfRated: false, alreadyJoined: joined, member: !!mem, gender: null } });
  }
  if (body.action !== "join") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  if (joined) return jsonRes({ ok: false, code: "ALREADY_JOINED", error: "Already joined" }, 409);
  const side = body.side === "b" ? "b" : (body.side === "a" ? "a" : null);
  if (!side) return jsonRes({ ok: false, code: "SIDE_REQUIRED", error: "Choose a side" }, 400);
  if (d[side].length >= r.size / 2) return jsonRes({ ok: false, code: "SIDE_FULL", error: "That side is full" }, 409);
  const name = mem ? (mem.name || "?") : (cleanText(body.displayName, CARD_NAME_MAX) || (cardRow && cardRow.display_name) || "?");
  d[side].push({ uid, name, pid: mem ? mem.player_id : null, member: !!mem });
  await env.DB.batch([
    env.DB.prepare("UPDATE extra_matches SET data_json = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(d), now, r.id),
    env.DB.prepare("INSERT INTO extra_players (id, uid, side, at) VALUES (?, ?, ?, ?)").bind(r.id, uid, side, now)
  ]);
  return jsonRes({ ok: true, status: "joined", name });
}

/** Chủ CLB: xem trận đánh thêm chờ duyệt, duyệt (vào lịch sử CLB, nửa Elo) hoặc từ chối. */
async function handleExtraOwner(env, clubId, who, body, now) {
  const action = String(body.action || "list");
  if (action === "list") {
    const rows = (await env.DB.prepare(
      "SELECT * FROM extra_matches WHERE club_id = ? AND (status = 'confirmed' OR (status IN ('approved', 'rejected') AND updated_at > ?)) ORDER BY created_at DESC LIMIT 50"
    ).bind(clubId, now - 14 * 864e5).all()).results || [];
    return jsonRes({ ok: true, items: rows.map(r => extraView(r, who.uid, "")) });
  }
  const r = await env.DB.prepare("SELECT * FROM extra_matches WHERE id = ? AND club_id = ?").bind(String(body.id || ""), clubId).first();
  if (!r) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  if (r.status !== "confirmed") return jsonRes({ ok: false, code: "NOT_PENDING", error: "Not waiting for approval" }, 409);
  const d = parseObj(r.data_json) || {};
  if (action === "reject") {
    await env.DB.batch([...countSeedStmts(env, clubId, now), countIncStmt(env, clubId, r.day, "xr"),
      env.DB.prepare("UPDATE extra_matches SET status = 'rejected', data_json = ?, updated_at = ? WHERE id = ?")
        .bind(JSON.stringify(Object.assign(d, { decidedBy: who.uid })), now, r.id)]);
    return jsonRes({ ok: true, status: "rejected" });
  }
  if (action !== "approve") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  const all = (d.a || []).concat(d.b || []);
  if (r.size !== 4 || all.length !== 4 || !all.every(x => x.member && x.pid)) return jsonRes({ ok: false, code: "HISTORY_ONLY", error: "Only doubles between club members can be approved" }, 409);
  const busy = [];
  for (const x of all) {
    const n = (await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM extra_players p JOIN extra_matches e ON e.id = p.id WHERE p.uid = ? AND e.status = 'approved' AND e.updated_at > ?"
    ).bind(x.uid, now - 7 * 864e5).first()).n;
    if (n >= EXTRA_WEEK_MAX) busy.push(x.name);
  }
  if (busy.length) return jsonRes({ ok: false, code: "WEEKLY_LIMIT", names: busy, error: "Weekly limit reached for: " + busy.join(", ") }, 409);
  const mid = "x" + r.id.slice(1);
  const data = {
    id: mid, date: r.day, round: 0, court: 0, status: "done", a: d.a.map(x => x.pid), b: d.b.map(x => x.pid),
    aNames: d.a.map(x => x.name), bNames: d.b.map(x => x.name), sa: d.sa, sb: d.sb, win: d.win,
    ext: "extra", half: true, at: r.created_at, doneAt: d.scoredAt || r.updated_at
  };
  await env.DB.batch([
    matchStmt(env, clubId, { data }, now),
    env.DB.prepare("UPDATE extra_matches SET status = 'approved', data_json = ?, updated_at = ? WHERE id = ?")
      .bind(JSON.stringify(Object.assign(d, { decidedBy: who.uid, matchId: mid })), now, r.id)
  ]);
  await hubNotify(env, clubId, "", now);
  return jsonRes({ ok: true, status: "approved", matchId: mid });
}

/* ---------- Giao lưu 2 CLB: chủ CLB khách nhập kết quả về CLB mình ---------- */

async function exchangeGroups(env, clubId) {
  return (await env.DB.prepare(
    `SELECT x.host_club, x.day, c.club_name, COUNT(*) AS n FROM exchange_members x JOIN clubs c ON c.club_id = x.host_club
     WHERE x.home_club = ? AND x.imported = 0 GROUP BY x.host_club, x.day ORDER BY x.day DESC LIMIT 20`
  ).bind(clubId).all()).results || [];
}

function shortHash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(36);
}

async function handleExchangeImport(env, clubId, body, now) {
  const action = String(body.action || "list");
  const groups = await exchangeGroups(env, clubId);
  if (action === "list") {
    const out = [];
    for (const g of groups) {
      const pids = ((await env.DB.prepare("SELECT player_id FROM exchange_members WHERE host_club = ? AND day = ? AND home_club = ? AND imported = 0").bind(g.host_club, g.day, clubId).all()).results || []).map(r => r.player_id);
      const n = pids.length ? (await env.DB.prepare(
        `SELECT COUNT(DISTINCT match_id) AS n FROM match_players WHERE club_id = ? AND match_date = ? AND player_id IN (${pids.map(() => "?").join(",")})`
      ).bind(g.host_club, g.day, ...pids.slice(0, 80)).first()).n : 0;
      out.push({ key: shortHash(g.host_club + "|" + g.day), host: g.club_name, day: g.day, members: g.n, matches: n });
    }
    return jsonRes({ ok: true, items: out });
  }
  const g = groups.find(x => shortHash(x.host_club + "|" + x.day) === String(body.key || ""));
  if (!g) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const mem = (await env.DB.prepare("SELECT uid, player_id FROM exchange_members WHERE host_club = ? AND day = ? AND home_club = ? AND imported = 0").bind(g.host_club, g.day, clubId).all()).results || [];
  if (action === "dismiss") {
    await env.DB.prepare("UPDATE exchange_members SET imported = 2 WHERE host_club = ? AND day = ? AND home_club = ? AND imported = 0").bind(g.host_club, g.day, clubId).run();
    return jsonRes({ ok: true, dismissed: true });
  }
  if (action !== "import") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  // Khách của CLB chủ nhà → VĐV của CLB mình
  const mine = new Map();
  for (const m of mem) { const me = await memberOf(env, m.uid, clubId); if (me) mine.set(m.player_id, { pid: me.player_id, name: me.name || "?" }); }
  const rows = mine.size ? ((await env.DB.prepare(
    `SELECT mp.match_id, mp.side, mp.slot, mp.player_id, mp.won, mp.pts_for, mp.played_at FROM match_players mp
     WHERE mp.club_id = ? AND mp.match_date = ? AND mp.match_id IN (SELECT match_id FROM match_players WHERE club_id = ? AND match_date = ? AND player_id IN (${[...mine.keys()].map(() => "?").join(",")}))`
  ).bind(g.host_club, g.day, g.host_club, g.day, ...[...mine.keys()].slice(0, 80)).all()).results || []) : [];
  const hostMeta = await env.DB.prepare("SELECT data_json FROM club_meta WHERE club_id = ?").bind(g.host_club).first();
  const snap = ((parseObj(hostMeta && hostMeta.data_json) || {}).eloSnapshot || {}).r || {};
  const others = [...new Set(rows.filter(r => !mine.has(r.player_id)).map(r => r.player_id))];
  const hp = new Map();
  for (let i = 0; i < others.length; i += PARAM_CHUNK) {
    const part = others.slice(i, i + PARAM_CHUNK);
    for (const r of ((await env.DB.prepare(`SELECT player_id, name, data_json FROM club_players WHERE club_id = ? AND player_id IN (${part.map(() => "?").join(",")})`).bind(g.host_club, ...part).all()).results || [])) hp.set(r.player_id, r);
  }
  const base = { weak: 900, good: 1100, pro: 1200 };
  const stmts = [], guestIds = new Map();
  for (const pid of others) {
    const r = hp.get(pid) || {};
    const d = parseObj(r.data_json) || {};
    const elo = typeof snap[pid] === "number" ? Math.round(snap[pid]) : (d.visit && d.visit.elo) || base[d.tier] || 1000;
    const id = "xg" + shortHash(g.host_club + "|" + pid);
    guestIds.set(pid, { id, name: (r.name || "?") + " (" + g.club_name + ")" });
    stmts.push(playerStmt(env, clubId, { data: { id, name: (r.name || "?") + " (" + g.club_name + ")", g: d.g === "f" ? "f" : "m", tier: TIERS.includes(d.tier) ? d.tier : "",
      guest: true, guestLast: g.day, present: false, presentDate: g.day, wait: 0, lateOffset: 0, lastDone: 0, visit: { elo, cur: elo, ext: 1 } } }, now));
  }
  const byMatch = new Map();
  for (const r of rows) { if (!byMatch.has(r.match_id)) byMatch.set(r.match_id, []); byMatch.get(r.match_id).push(r); }
  let n = 0;
  for (const [mid, ps] of byMatch) {
    const side = s => ps.filter(x => x.side === s).sort((x, y) => x.slot - y.slot);
    const A = side("a"), B = side("b");
    if (A.length !== 2 || B.length !== 2) continue;
    const map = x => mine.has(x.player_id) ? mine.get(x.player_id) : { pid: guestIds.get(x.player_id).id, name: guestIds.get(x.player_id).name };
    const a = A.map(map), b = B.map(map);
    const data = {
      id: "e" + shortHash(g.host_club + "|" + mid), date: g.day, round: 0, court: 0, status: "done",
      a: a.map(x => x.pid), b: b.map(x => x.pid), aNames: a.map(x => x.name), bNames: b.map(x => x.name),
      sa: A[0].pts_for, sb: B[0].pts_for, win: A[0].won ? "a" : "b", ext: "exchange", half: true, from: g.club_name, at: A[0].played_at || now, doneAt: A[0].played_at || now
    };
    stmts.push(matchStmt(env, clubId, { data }, now));
    n++;
  }
  stmts.push(env.DB.prepare("UPDATE exchange_members SET imported = 1 WHERE host_club = ? AND day = ? AND home_club = ? AND imported = 0").bind(g.host_club, g.day, clubId));
  await env.DB.batch(stmts);
  if (n) await hubNotify(env, clubId, "", now);
  return jsonRes({ ok: true, imported: n });
}

/* ---------- Điểm BadminPass: Weng–Lin (Bradley–Terry đầy đủ) cho đánh đôi ---------- */

const WL = { mu: 25, sigma: 25 / 3, beta: 25 / 6, tau: 25 / 300, kappa: 0.0001 };
// Đổi μ sang thang Elo: trận đôi, khi σ nhỏ c ≈ √2·β nên 1 μ ≈ (400/ln10)·2/(√2·β) ≈ 59 điểm Elo
const ELO_PER_MU = 59;
const RATE_BATCH = 40;
const TIER_ELO = { weak: 900, avg: 1000, good: 1100, pro: 1200 };

function muOfElo(e) { return WL.mu + (e - 1000) / ELO_PER_MU; }
function displayRating(mu) { return Math.round(1000 + (mu - WL.mu) * ELO_PER_MU); }
function certaintyOf(sigma) { return sigma < 2 ? "high" : (sigma < 3.5 ? "medium" : "low"); }

/**
 * Một trận 2 đội (Weng & Lin 2011, thuật toán 1, Bradley–Terry đầy đủ). teams = [[{mu, sigma, fixed}], [...]],
 * winner = 0 | 1. Trả về teams mới (người fixed giữ nguyên). Thuần, không đụng cơ sở dữ liệu (để kiểm thử, mô phỏng).
 */
function wlRate(teams, winner) {
  const T = teams.map(team => team.map(p => p.fixed ? Object.assign({}, p) : Object.assign({}, p, { sigma: Math.sqrt(p.sigma * p.sigma + WL.tau * WL.tau) })));
  const agg = T.map(team => ({ mu: team.reduce((s, p) => s + p.mu, 0), s2: team.reduce((s, p) => s + p.sigma * p.sigma, 0) }));
  const out = T.map(team => team.map(p => Object.assign({}, p)));
  for (let i = 0; i < 2; i++) {
    const q = 1 - i;
    const c = Math.sqrt(agg[i].s2 + agg[q].s2 + 2 * WL.beta * WL.beta);
    const pi = 1 / (1 + Math.exp((agg[q].mu - agg[i].mu) / c));
    const s = winner === i ? 1 : 0;
    const omega = (agg[i].s2 / c) * (s - pi);
    const gamma = Math.sqrt(agg[i].s2) / c;
    const delta = gamma * (agg[i].s2 / (c * c)) * pi * (1 - pi);
    out[i] = T[i].map(p => {
      if (p.fixed) return p;
      const share = (p.sigma * p.sigma) / agg[i].s2;
      return Object.assign({}, p, { mu: p.mu + share * omega, sigma: p.sigma * Math.sqrt(Math.max(1 - share * delta, WL.kappa)) });
    });
  }
  return out;
}

/** Tính điểm chung cho các trận chưa tính của một CLB đủ điều kiện, theo thứ tự thời gian. */
async function rateClubMatches(env, clubId, now, limit) {
  if (!(await qualifiedClubs(env, [clubId])).has(clubId)) return 0;
  const todo = (await env.DB.prepare(
    `SELECT mp.match_id, MIN(COALESCE(mp.played_at, 0)) AS t FROM match_players mp
     LEFT JOIN rated_matches r ON r.club_id = mp.club_id AND r.match_id = mp.match_id
     WHERE mp.club_id = ? AND r.match_id IS NULL GROUP BY mp.match_id ORDER BY t, mp.match_id LIMIT ?`
  ).bind(clubId, limit).all()).results || [];
  if (!todo.length) return 0;
  const ids = todo.map(r => r.match_id);
  const rows = await inChunks(ids, part => env.DB.prepare(
    `SELECT match_id, side, slot, player_id, won, is_guest FROM match_players WHERE club_id = ? AND match_id IN (${part.map(() => "?").join(",")})`
  ).bind(clubId, ...part).all().then(r => r.results || []));
  const pids = [...new Set(rows.map(r => r.player_id))];
  const links = await inChunks(pids, part => env.DB.prepare(
    `SELECT l.player_id, p.gid, p.account_uid FROM club_player_links l JOIN players p ON p.gid = l.gid WHERE l.club_id = ? AND l.player_id IN (${part.map(() => "?").join(",")})`
  ).bind(clubId, ...part).all().then(r => r.results || []));
  const visits = await inChunks(pids, part => env.DB.prepare(
    `SELECT player_id, uid FROM club_visits WHERE club_id = ? AND player_id IN (${part.map(() => "?").join(",")})`
  ).bind(clubId, ...part).all().then(r => r.results || []));
  const cps = await inChunks(pids, part => env.DB.prepare(
    `SELECT player_id, data_json FROM club_players WHERE club_id = ? AND player_id IN (${part.map(() => "?").join(",")})`
  ).bind(clubId, ...part).all().then(r => r.results || []));
  const keyOf = new Map(), prior = new Map();
  for (const l of links) keyOf.set(l.player_id, l.account_uid ? "u:" + l.account_uid : "g:" + l.gid);
  for (const v of visits) keyOf.set(v.player_id, "u:" + v.uid);
  for (const c of cps) {
    const d = parseObj(c.data_json) || {};
    const e = (d.visit && d.visit.elo) || TIER_ELO[d.tier] || 1000;
    prior.set(c.player_id, muOfElo(e));
  }
  const keys = [...new Set([...keyOf.values()])];
  const cur = new Map((await inChunks(keys, part => env.DB.prepare(
    `SELECT * FROM ratings WHERE pkey IN (${part.map(() => "?").join(",")})`
  ).bind(...part).all().then(r => r.results || []))).map(r => [r.pkey, { mu: r.mu, sigma: r.sigma, n: r.n, clubs: JSON.parse(r.clubs || "[]") }]));
  const touched = new Set();
  const get = pid => {
    const k = keyOf.get(pid);
    if (!k) return { key: null, mu: prior.get(pid) || WL.mu, sigma: WL.sigma, fixed: true };
    if (!cur.has(k)) cur.set(k, { mu: prior.get(pid) || WL.mu, sigma: WL.sigma, n: 0, clubs: [] });
    const r = cur.get(k);
    return { key: k, mu: r.mu, sigma: r.sigma, fixed: false };
  };
  const byMatch = new Map();
  for (const r of rows) { if (!byMatch.has(r.match_id)) byMatch.set(r.match_id, []); byMatch.get(r.match_id).push(r); }
  const stmts = [];
  for (const mid of ids) {
    const ps = byMatch.get(mid) || [];
    const A = ps.filter(x => x.side === "a"), B = ps.filter(x => x.side === "b");
    stmts.push(env.DB.prepare("INSERT OR IGNORE INTO rated_matches (club_id, match_id, at) VALUES (?, ?, ?)").bind(clubId, mid, now));
    if (!A.length || !B.length || A.length !== B.length) continue;
    const teams = [A.map(x => get(x.player_id)), B.map(x => get(x.player_id))];
    if (teams[0].concat(teams[1]).every(p => p.fixed)) continue;
    const res = wlRate(teams, A[0].won ? 0 : 1);
    for (const p of res[0].concat(res[1])) {
      if (p.fixed || !p.key) continue;
      const r = cur.get(p.key);
      r.mu = p.mu; r.sigma = p.sigma; r.n += 1;
      touched.add(p.key);
    }
  }
  for (const k of touched) {
    const r = cur.get(k);
    if (!r.clubs.includes(clubId)) {
      for (const other of r.clubs) {
        stmts.push(env.DB.prepare("INSERT OR IGNORE INTO club_links (a, b) VALUES (?, ?)").bind(clubId, other));
        stmts.push(env.DB.prepare("INSERT OR IGNORE INTO club_links (a, b) VALUES (?, ?)").bind(other, clubId));
      }
      r.clubs = r.clubs.concat([clubId]).slice(-12);
    }
    stmts.push(env.DB.prepare(
      `INSERT INTO ratings (pkey, mu, sigma, n, clubs, updated_at) VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(pkey) DO UPDATE SET mu = excluded.mu, sigma = excluded.sigma, n = excluded.n, clubs = excluded.clubs, updated_at = excluded.updated_at`
    ).bind(k, r.mu, r.sigma, r.n, JSON.stringify(r.clubs), now));
  }
  await env.DB.batch(stmts);
  return ids.length;
}

/** Điểm chung của một tài khoản cho thẻ: điểm, ±, độ chắc chắn, số CLB đã nối thước. */
async function globalRatingOf(env, uid) {
  const r = await env.DB.prepare("SELECT mu, sigma, n, clubs FROM ratings WHERE pkey = ?").bind("u:" + uid).first();
  if (!r) return null;
  const clubs = JSON.parse(r.clubs || "[]");
  let linked = clubs.length;
  if (clubs.length) {
    const q = await env.DB.prepare(
      `WITH RECURSIVE reach(c) AS (SELECT ? UNION SELECT b FROM club_links JOIN reach ON club_links.a = reach.c LIMIT 500) SELECT COUNT(*) AS n FROM reach`
    ).bind(clubs[0]).first();
    linked = Math.max(linked, q ? q.n : 0);
  }
  const rating = displayRating(r.mu);
  return { rating, pm: Math.round(r.sigma * ELO_PER_MU), certainty: certaintyOf(r.sigma), n: r.n, tier: tierOfElo(rating), linkedClubs: linked, calibrated: linked >= 2 };
}

/* ---------- Giải đấu (Phần 3) ----------
 * Ban tổ chức (tài khoản BadminPass) tạo giải, nội dung, mở đăng ký; VĐV đăng ký trên giai.html bằng tài khoản.
 * Xét hạng: "điểm xét giải" = số cao nhất giữa Elo hiện tại, Elo cao nhất 6 tháng và Điểm BadminPass (khi đủ 10 trận),
 * nên cố tình thua để xuống hạng không có tác dụng. Cờ xem lại: ít dữ liệu, tự đánh giá, chưa đối chiếu, vừa tụt điểm.
 * Đóng đăng ký → máy chủ sinh hạt bốc thăm ngẫu nhiên, công bố SHA-256 trước; bốc thăm xong công bố hạt để ai cũng
 * kiểm lại. Vòng bảng xếp hạng theo BWF GCR 16.2; nhánh loại trực tiếp: hạt giống theo thứ tự chuẩn, miễn đấu cho hạt
 * giống cao, tách đội cùng CLB khi có thể; nhất bảng/nhì bảng ở hai nửa nhánh. Kết thúc giải: trận giải vào Điểm BadminPass.
 */
const T_KINDS = ["MD", "WD", "XD", "MS", "WS"];
const T_GAMES = { one_31: { n: 1, cap: 31, min: 1 }, one_21: { n: 1, cap: 25, min: 1 }, bo3_21: { n: 3, cap: 30, min: 2 }, bo3_15: { n: 3, cap: 21, min: 2 } };
const T_MINUTES = { one_31: 25, one_21: 20, bo3_15: 30, bo3_21: 40 };
const T_MAX_EVENTS = 12, T_MAX_ENTRIES = 128;

function tDoubles(kind) { return kind === "MD" || kind === "WD" || kind === "XD"; }
function hexRng(hex) {
  let a = parseInt(hex.slice(0, 8), 16) >>> 0, b = parseInt(hex.slice(8, 16), 16) >>> 0, c = parseInt(hex.slice(16, 24), 16) >>> 0, d = parseInt(hex.slice(24, 32), 16) >>> 0;
  return () => { // sfc32
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    let t = (a + b) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); d = (d + 1) | 0; t = (t + d) | 0; c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}
function shuffled(arr, rng) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function seedOrder(m) { let o = [1]; while (o.length < m) { const n = o.length * 2; o = o.flatMap(s => [s, n + 1 - s]); } return o; }
function nextPow2(n) { let m = 2; while (m < n) m *= 2; return m; }

function cleanEvent(e, i) {
  const d = e && typeof e === "object" ? e : {};
  const kind = T_KINDS.includes(d.kind) ? d.kind : "MD";
  const rule = d.rule && (d.rule.type === "pair_sum" || d.rule.type === "each_max") && Number(d.rule.max) > 0
    ? { type: tDoubles(kind) ? d.rule.type : "each_max", max: Math.round(Number(d.rule.max)) } : null;
  const f = d.format || {};
  const g = f.games || {};
  const games = { group: T_GAMES[g.group] ? g.group : "one_31", ko: T_GAMES[g.ko] ? g.ko : "one_31", final: T_GAMES[g.final] ? g.final : "bo3_21" };
  return {
    id: /^[a-z0-9]{1,8}$/.test(d.id || "") ? d.id : "e" + (i + 1), name: cleanText(d.name, 60) || ("Nội dung " + (i + 1)), kind, rule,
    format: { groupSize: [0, 3, 4, 5].includes(Number(f.groupSize)) ? Number(f.groupSize) : 4, advance: Number(f.advance) === 1 ? 1 : 2, games }
  };
}
function cleanTourInfo(d) {
  const x = d && typeof d === "object" ? d : {};
  const reg = Number(x.regCloseAt);
  return {
    name: cleanText(x.name, 80) || "Giải cầu lông", date: isDateKey(x.date) ? x.date : null, venue: cleanText(x.venue, 80), organizer: cleanText(x.organizer, 60),
    note: cleanText(x.note, 400), regCloseAt: isFinite(reg) && reg > 0 ? reg : null,
    courts: Math.min(20, Math.max(1, Math.round(Number(x.courts) || 4))), start: /^\d{2}:\d{2}$/.test(x.start || "") ? x.start : "08:00",
    minRest: Math.min(60, Math.max(0, Math.round(Number(x.minRest) || 20)))
  };
}

/** Điểm xét giải của một tài khoản: cao nhất giữa Elo hiện tại, Elo cao nhất 6 tháng, Điểm BadminPass (đủ 10 trận). */
async function tourRatingOf(env, uid) {
  const prof = await env.DB.prepare("SELECT display_name FROM player_cards WHERE uid = ?").bind(uid).first();
  const c = await cardForUid(env, { uid, display_name: prof ? prof.display_name : null });
  const g = c.global;
  const cand = [c.elo, c.peak6m && c.peak6m.elo, g && g.n >= 10 ? g.rating : null].filter(x => typeof x === "number");
  const flags = [];
  let rating = cand.length ? Math.max(...cand) : null, selfRated = false;
  if (rating === null) { rating = TIER_ELO[c.selfTier] || 1000; selfRated = true; flags.push("self"); }
  if (c.played + (g ? g.n : 0) < 20) flags.push("few");
  if (g && !g.calibrated) flags.push("uncalibrated");
  if (c.elo && c.peak6m && c.peak6m.elo - c.elo >= 75) flags.push("drop");
  const certainty = g ? g.certainty : (c.reliability === "high" ? "high" : c.reliability === "medium" ? "medium" : "low");
  return { rating: Math.round(rating), certainty, selfRated, flags, cardName: c.name };
}

function entryView(e) {
  const d = parseObj(e.data_json) || {};
  return { id: e.id, eventId: e.event_id, status: e.status, seed: e.seed || null, club: d.club || null, note: d.note || "", ratingSum: d.ratingSum || 0,
    players: (d.players || []).map(p => ({ name: p.name, rating: p.rating, certainty: p.certainty, selfRated: !!p.selfRated, flags: p.flags || [], verified: !!p.uid })) };
}

/** Bảng xếp hạng một bảng theo BWF GCR 16.2. */
function groupTable(entryIds, matches, rng) {
  const st = new Map(entryIds.map(id => [id, { entry: id, played: 0, won: 0, lost: 0, gf: 0, ga: 0, pf: 0, pa: 0 }]));
  const h2h = new Map();
  for (const m of matches) {
    if (m.status !== "done" && m.status !== "walkover") continue;
    if (!st.has(m.a) || !st.has(m.b) || !m.winner) continue;
    const A = st.get(m.a), B = st.get(m.b), games = parseArr(m.games_json) || [];
    A.played++; B.played++;
    if (m.winner === "a") { A.won++; B.lost++; h2h.set(m.a + ">" + m.b, 1); } else { B.won++; A.lost++; h2h.set(m.b + ">" + m.a, 1); }
    for (const [x, y] of games) { A.pf += x; A.pa += y; B.pf += y; B.pa += x; if (x > y) { A.gf++; B.ga++; } else if (y > x) { B.gf++; A.ga++; } }
  }
  const beats = (x, y) => h2h.has(x.entry + ">" + y.entry) ? -1 : (h2h.has(y.entry + ">" + x.entry) ? 1 : 0);
  function resolve(list, step) {
    if (list.length <= 1) return list;
    if (list.length === 2) { const b = beats(list[0], list[1]); return b <= 0 ? list : [list[1], list[0]]; }
    const key = step === 0 ? (x => x.gf - x.ga) : step === 1 ? (x => x.pf - x.pa) : null;
    if (!key) return shuffled(list, rng);
    const groups = new Map();
    for (const x of list) { const k = key(x); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
    return [...groups.keys()].sort((a, b) => b - a).flatMap(k => { const g = groups.get(k); return g.length === list.length ? resolve(g, step + 1) : resolve(g, g.length === 2 ? 0 : step + 1); });
  }
  const byWon = new Map();
  for (const x of st.values()) { if (!byWon.has(x.won)) byWon.set(x.won, []); byWon.get(x.won).push(x); }
  const order = [...byWon.keys()].sort((a, b) => b - a).flatMap(k => resolve(byWon.get(k), 0));
  return order.map((x, i) => ({ entry: x.entry, played: x.played, won: x.won, lost: x.lost, gamesDiff: x.gf - x.ga, pointsDiff: x.pf - x.pa, rank: i + 1 }));
}

function roundRobin(ids) {
  const a = ids.slice(); if (a.length % 2) a.push(null);
  const n = a.length, rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) { const x = a[i], y = a[n - 1 - i]; if (x && y) pairs.push([x, y]); }
    rounds.push(pairs);
    a.splice(1, 0, a.pop());
  }
  return rounds;
}

/** Bốc thăm một nội dung: trả về { groups:[{name, entries}], ko:{ size, slots:[entryId|"A1"|null] } } */
function drawEvent(ev, entries, rng) {
  const sorted = entries.slice().sort((x, y) => (y.ratingSum - x.ratingSum) || (x.id < y.id ? -1 : 1));
  sorted.forEach((e, i) => { e.seed = i + 1; });
  const club = e => e.club || null;
  if (!ev.format.groupSize) {
    const M = nextPow2(sorted.length), order = seedOrder(M), slots = new Array(M).fill(null);
    const nSeeds = Math.min(sorted.length, Math.max(2, M / 4));
    // Hạt giống 1, 2 cố định; 3–4, 5–8, 9–16 bốc thăm trong nhóm vị trí của mình
    let tiers = [[1], [2]]; for (let k = 3; k <= nSeeds; k *= 2) tiers.push(Array.from({ length: Math.min(k, nSeeds - k + 1) }, (_, i) => k + i));
    for (const tier of tiers) {
      const pos = tier.map(s => order.indexOf(s)), who = shuffled(tier, rng);
      pos.forEach((p, i) => { slots[p] = sorted[who[i] - 1].id; });
    }
    // Miễn đấu: vị trí của các hạt giống ảo N+1..M (đối diện hạt giống cao); còn lại bốc ngẫu nhiên, tách cùng CLB
    const byeSeeds = new Set(Array.from({ length: M - sorted.length }, (_, i) => sorted.length + 1 + i));
    const free = order.map((s, p) => p).filter(p => slots[p] === null && !byeSeeds.has(order[p]));
    const rest = shuffled(sorted.slice(nSeeds), rng);
    const freeSh = shuffled(free, rng);
    rest.forEach((e, i) => { slots[freeSh[i]] = e.id; });
    for (let p = 0; p < M; p += 2) {
      const x = sorted.find(e => e.id === slots[p]), y = sorted.find(e => e.id === slots[p + 1]);
      if (x && y && club(x) && club(x) === club(y) && x.seed > nSeeds) {
        for (let q = 0; q < M; q += 2) {
          if (q === p) continue;
          const z = sorted.find(e => e.id === slots[q]), w = sorted.find(e => e.id === slots[q + 1]);
          if (z && z.seed > nSeeds && club(z) !== club(y) && (!w || club(x) !== club(w))) { [slots[p], slots[q]] = [slots[q], slots[p]]; break; }
        }
      }
    }
    return { groups: [], ko: { size: M, slots } };
  }
  const G = Math.max(1, Math.ceil(sorted.length / ev.format.groupSize));
  const names = "ABCDEFGHIJKLMNOP".slice(0, G).split("");
  const groups = names.map(n => ({ name: n, entries: [] }));
  // Nồi 1: hạt giống 1 → A, 2 → B, 3–4 bốc vào C/D …; các nồi sau bốc ngẫu nhiên, tránh trùng CLB trong bảng
  for (let pot = 0; pot * G < sorted.length; pot++) {
    const inPot = sorted.slice(pot * G, pot * G + G);
    let targets = groups.slice();
    if (pot === 0) {
      inPot.forEach((e, i) => { if (i < 2) groups[i].entries.push(e); });
      const rem = shuffled(groups.slice(Math.min(2, inPot.length)), rng);
      inPot.slice(2).forEach((e, i) => rem[i].entries.push(e));
      continue;
    }
    // Đội có nhiều bảng "trùng CLB" nhất chọn trước, để tách cùng CLB được nhiều nhất
    const conflicts = e => groups.filter(g => club(e) && g.entries.some(x => club(x) === club(e))).length;
    for (const e of shuffled(inPot, rng).sort((x, y) => conflicts(y) - conflicts(x))) {
      const open = targets.filter(g => g.entries.length === pot);
      const good = open.filter(g => !club(e) || !g.entries.some(x => club(x) === club(e)));
      const pick = (good.length ? good : open)[Math.floor(rng() * (good.length ? good : open).length)];
      pick.entries.push(e);
      targets = targets.filter(g => g !== pick);
    }
  }
  const adv = Math.min(ev.format.advance, Math.max(1, Math.min(...groups.map(g => g.entries.length))));
  const Q = G * adv;
  if (Q < 2) return { groups: groups.map(g => ({ name: g.name, entries: g.entries.map(e => e.id) })), ko: { size: 0, slots: [] } };
  const M = nextPow2(Q), order = seedOrder(M), slots = new Array(M).fill(null);
  names.forEach((n, i) => { slots[order.indexOf(i + 1)] = n + "1"; });
  if (adv === 2) {
    const half = p => (p < M / 2 ? 0 : 1);
    for (let i = 0; i < G; i++) {
      const winnerPos = slots.indexOf(names[i] + "1");
      const empty = slots.map((s, p) => p).filter(p => slots[p] === null && order[p] <= Q);
      const opposite = empty.filter(p => half(p) !== half(winnerPos));
      const prefer = (opposite.length ? opposite : empty).sort((x, y) => {
        const fx = /1$/.test(slots[x ^ 1] || "") ? 0 : 1, fy = /1$/.test(slots[y ^ 1] || "") ? 0 : 1; return fx - fy || x - y;
      });
      if (prefer.length) slots[prefer[0]] = names[i] + "2";
    }
  }
  return { groups: groups.map(g => ({ name: g.name, entries: g.entries.map(e => e.id) })), ko: { size: M, slots } };
}

async function tourLoad(env, id) {
  const t = await env.DB.prepare("SELECT * FROM tournaments WHERE id = ?").bind(id).first();
  if (!t) return null;
  const entries = (await env.DB.prepare("SELECT * FROM t_entries WHERE tid = ? ORDER BY created_at").bind(id).all()).results || [];
  const matches = (await env.DB.prepare("SELECT * FROM t_matches WHERE tid = ? ORDER BY event_id, stage DESC, round, slot").bind(id).all()).results || [];
  return { t, info: parseObj(t.data_json) || {}, events: parseArr(t.events_json) || [], draw: parseObj(t.draw_json) || {}, entries, matches };
}

/** Dữ liệu công khai theo hợp đồng của giai.html (G6). */
function tourPublic(T) {
  const rngFor = evId => hexRng((T.draw.seed || "0".repeat(32)).slice(0, 24) + shortHash(evId).padStart(8, "0").slice(0, 8));
  const events = T.events.map(ev => {
    const ents = T.entries.filter(e => e.event_id === ev.id && e.status !== "rejected").map(entryView);
    const ms = T.matches.filter(m => m.event_id === ev.id);
    const gm = ms.filter(m => m.stage === "g");
    const gNames = [...new Set(gm.map(m => m.grp))].sort();
    const dd = (T.draw.events || {})[ev.id] || {};
    const groups = (dd.groups || []).map(g => ({ name: g.name, table: groupTable(g.entries, gm.filter(m => m.grp === g.name), rngFor(ev.id + g.name)), matches: gm.filter(m => m.grp === g.name).map(m => m.id) }));
    const ko = ms.filter(m => m.stage === "k");
    const rounds = [...new Set(ko.map(m => m.round))].sort((a, b) => a - b).map(r => ko.filter(m => m.round === r).sort((x, y) => x.slot - y.slot).map(m => {
      const d = parseObj(m.data_json) || {};
      return { id: m.id, a: m.a || null, b: m.b || null, fromA: d.fromA || null, fromB: d.fromB || null, match: m.id };
    }));
    return {
      id: ev.id, name: ev.name, kind: ev.kind, rule: ev.rule, format: ev.format, entries: ents, groups, bracket: rounds,
      matches: ms.map(m => ({ id: m.id, a: m.a || null, b: m.b || null, court: m.court || "", time: m.time || "", status: m.status, games: parseArr(m.games_json) || [], winner: m.winner || null, stage: m.stage, round: m.round }))
    };
  });
  return {
    name: T.info.name, date: T.info.date, venue: T.info.venue, organizer: T.info.organizer, note: T.info.note, status: T.t.status, regCloseAt: T.info.regCloseAt,
    events, draw: { hash: T.draw.hash || null, seed: T.draw.revealed ? T.draw.seed : null, at: T.draw.at || null }
  };
}

function tourMatchStmt(env, tid, m, now) {
  return env.DB.prepare(
    `INSERT INTO t_matches (tid, id, event_id, stage, grp, round, slot, a, b, court, time, status, games_json, winner, data_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tid, id) DO UPDATE SET a = excluded.a, b = excluded.b, court = excluded.court, time = excluded.time, status = excluded.status,
       games_json = excluded.games_json, winner = excluded.winner, data_json = excluded.data_json, updated_at = excluded.updated_at`
  ).bind(tid, m.id, m.event_id, m.stage, m.grp || "", m.round || 0, m.slot || 0, m.a || "", m.b || "", m.court || "", m.time || "", m.status || "scheduled",
    m.games_json || "[]", m.winner || null, m.data_json || "{}", now);
}

/** Điền nhánh: sau vòng bảng (nhất/nhì bảng) và sau mỗi trận loại trực tiếp; miễn đấu tự đi tiếp. */
function tourAdvance(T, now) {
  const changed = [];
  for (const ev of T.events) {
    const ms = T.matches.filter(m => m.event_id === ev.id);
    const gm = ms.filter(m => m.stage === "g"), ko = ms.filter(m => m.stage === "k");
    const dd = (T.draw.events || {})[ev.id] || {};
    const pos = {};
    if (gm.length && gm.every(m => m.status === "done" || m.status === "walkover")) {
      for (const g of dd.groups || []) {
        const rng = hexRng((T.draw.seed || "0".repeat(32)).slice(0, 24) + shortHash(ev.id + g.name).padStart(8, "0").slice(0, 8));
        groupTable(g.entries, gm.filter(m => m.grp === g.name), rng).forEach(r => { pos[g.name + r.rank] = r.entry; });
      }
    }
    const byId = new Map(ko.map(m => [m.id, m]));
    const rounds = [...new Set(ko.map(m => m.round))].sort((a, b) => a - b);
    for (const r of rounds) {
      for (const m of ko.filter(x => x.round === r)) {
        const d = parseObj(m.data_json) || {};
        let a = m.a, b = m.b;
        const fill = (cur, from) => cur || (from && /^[A-P]\d$/.test(from) ? (pos[from] || "") : cur);
        a = fill(a, d.fromA); b = fill(b, d.fromB);
        if (r > rounds[0]) {
          const prevA = byId.get("k-" + ev.id + "-" + (r - 1) + "-" + (2 * m.slot)), prevB = byId.get("k-" + ev.id + "-" + (r - 1) + "-" + (2 * m.slot + 1));
          const w = pm => pm && pm.winner ? (pm.winner === "a" ? pm.a : pm.b) : "";
          a = a || w(prevA); b = b || w(prevB);
        }
        let status = m.status, winner = m.winner;
        // Miễn đấu ở vòng đầu: một bên trống hẳn (không có ai sẽ vào) → bên kia đi tiếp
        const emptyA = !a && r === rounds[0] && !d.fromA, emptyB = !b && r === rounds[0] && !d.fromB;
        if (status === "scheduled" && ((a && emptyB) || (b && emptyA))) { status = "walkover"; winner = a ? "a" : "b"; }
        if (a !== m.a || b !== m.b || status !== m.status || winner !== m.winner) {
          Object.assign(m, { a, b, status, winner }); changed.push(m);
        }
      }
    }
  }
  return changed;
}

/** Xếp lịch: chia trận vào sân theo giờ, mỗi đội nghỉ tối thiểu minRest phút giữa hai trận. */
function tourSchedule(T) {
  const [hh, mm] = (T.info.start || "08:00").split(":").map(Number);
  const start = hh * 60 + mm, courts = Array.from({ length: T.info.courts || 4 }, () => start);
  const free = new Map();
  const dur = m => { const ev = T.events.find(e => e.id === m.event_id) || { format: { games: {} } }; const g = m.stage === "g" ? ev.format.games.group : ((m.data_json || "").includes('"final":true') ? ev.format.games.final : ev.format.games.ko); return T_MINUTES[g] || 25; };
  const order = T.matches.filter(m => m.status === "scheduled" || m.status === "walkover").slice().sort((x, y) => (x.stage === y.stage ? 0 : (x.stage === "g" ? -1 : 1)) || x.round - y.round || (x.event_id < y.event_id ? -1 : 1) || x.slot - y.slot);
  const evGroupEnd = new Map();
  for (const m of order) {
    if (m.status === "walkover") continue;
    let ready = start;
    for (const e of [m.a, m.b]) if (e && free.has(e)) ready = Math.max(ready, free.get(e) + (T.info.minRest || 0));
    if (m.stage === "k") ready = Math.max(ready, (evGroupEnd.get(m.event_id + ":" + (m.round - 1)) || evGroupEnd.get(m.event_id + ":g") || start) + (T.info.minRest || 0));
    let ci = 0;
    for (let i = 1; i < courts.length; i++) if (Math.max(courts[i], ready) < Math.max(courts[ci], ready)) ci = i;
    const t0 = Math.max(courts[ci], ready), t1 = t0 + dur(m);
    courts[ci] = t1;
    m.court = String(ci + 1); m.time = String(Math.floor(t0 / 60) % 24).padStart(2, "0") + ":" + String(t0 % 60).padStart(2, "0");
    for (const e of [m.a, m.b]) if (e) free.set(e, t1);
    const k = m.event_id + ":" + (m.stage === "g" ? "g" : m.round);
    evGroupEnd.set(k, Math.max(evGroupEnd.get(k) || 0, t1));
  }
  return order;
}

function validGames(code, games, winner) {
  const f = T_GAMES[code] || T_GAMES.one_31;
  if (!Array.isArray(games) || !games.length || games.length > f.n) return null;
  let wa = 0, wb = 0;
  for (const g of games) {
    if (!Array.isArray(g) || g.length !== 2 || !g.every(x => Number.isInteger(x) && x >= 0 && x <= f.cap) || g[0] === g[1]) return null;
    if (g[0] > g[1]) wa++; else wb++;
  }
  const need = f.n === 1 ? 1 : 2;
  if (Math.max(wa, wb) !== need || (f.n === 3 && games.length > wa + wb)) return null;
  return wa > wb ? "a" : "b";
}

async function tourCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(b, x => A[x % A.length]).join("");
}

async function handleTourManage(env, uid, body, now) {
  const action = String(body.action || "list");
  if (action === "list") {
    const rows = (await env.DB.prepare("SELECT id, token, status, data_json, updated_at FROM tournaments WHERE owner_uid = ? ORDER BY updated_at DESC LIMIT 30").bind(uid).all()).results || [];
    return jsonRes({ ok: true, items: rows.map(r => ({ id: r.id, token: r.token, status: r.status, info: parseObj(r.data_json) || {} })) });
  }
  if (action === "create") {
    if (!(await allowPerDay(env, "tour:" + uid, 5, now))) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many tournaments today" }, 429);
    const id = "t" + newPublicToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 9).toLowerCase();
    const info = cleanTourInfo(body.info), events = (Array.isArray(body.events) ? body.events : []).slice(0, T_MAX_EVENTS).map(cleanEvent);
    await env.DB.prepare("INSERT INTO tournaments (id, token, owner_uid, ref_token, status, data_json, events_json, draw_json, created_at, updated_at) VALUES (?, ?, ?, ?, 'draft', ?, ?, '{}', ?, ?)")
      .bind(id, newPublicToken(), uid, newPublicToken(), JSON.stringify(info), JSON.stringify(events), now, now).run();
    return jsonRes({ ok: true, id });
  }
  const T = await tourLoad(env, String(body.id || ""));
  if (!T || T.t.owner_uid !== uid) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const tid = T.t.id;
  const log = (act, detail) => env.DB.prepare("INSERT INTO t_log (tid, at, uid, action, detail) VALUES (?, ?, ?, ?, ?)").bind(tid, now, uid, act, cleanText(detail, 300));
  const adminView = async () => {
    const L = (await env.DB.prepare("SELECT at, action, detail FROM t_log WHERE tid = ? ORDER BY at DESC LIMIT 100").bind(tid).all()).results || [];
    const U = await tourLoad(env, tid);
    return jsonRes({ ok: true, id: tid, token: U.t.token, refToken: U.t.ref_token, status: U.t.status, info: U.info, events: U.events, t: tourPublic(U),
      entries: U.entries.map(e => Object.assign(entryView(e), { partnerCode: e.status === "waiting" ? e.partner_code : undefined })), log: L });
  };
  if (action === "get") return adminView();
  if (action === "save") {
    const info = cleanTourInfo(body.info);
    let events = T.events;
    if (Array.isArray(body.events)) {
      if (["draw", "running", "finished"].includes(T.t.status)) return jsonRes({ ok: false, code: "LOCKED", error: "Events are locked after the draw" }, 409);
      events = body.events.slice(0, T_MAX_EVENTS).map(cleanEvent);
      const ids = new Set(); events.forEach((e, i) => { while (ids.has(e.id)) e.id = "e" + (i + 1) + "x"; ids.add(e.id); });
    }
    await env.DB.prepare("UPDATE tournaments SET data_json = ?, events_json = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(info), JSON.stringify(events), now, tid).run();
    return adminView();
  }
  if (action === "status") {
    const to = String(body.status || "");
    const allowed = { draft: ["registration"], registration: ["closed", "draft"], closed: ["registration"], draw: ["running"], running: ["finished"] };
    if (!(allowed[T.t.status] || []).includes(to)) return jsonRes({ ok: false, code: "BAD_STATUS", error: "Cannot change status" }, 409);
    let draw = T.draw;
    if (to === "closed" && !draw.hash) {
      const seed = hexOf(crypto.getRandomValues(new Uint8Array(16)));
      draw = { seed, hash: await sha256Hex(seed), at: null, revealed: false };
    }
    await env.DB.batch([env.DB.prepare("UPDATE tournaments SET status = ?, draw_json = ?, updated_at = ? WHERE id = ?").bind(to, JSON.stringify(draw), now, tid), log("status", to)]);
    if (to === "finished") {
      // Giải nội bộ (mọi VĐV có tài khoản là thành viên CLB gắn với giải): trận đôi vào Elo CLB; trận đơn vẫn vào Điểm BadminPass.
      // Giải mở (có VĐV CLB khác hoặc không gắn CLB): mọi trận vào Điểm BadminPass như trước.
      let scope = "open";
      try { scope = await tourEloScope(env, tid); } catch (e) { console.error("tour scope", e && e.message); }
      if (scope === "club") {
        try {
          const imp = await tourClubImport(env, tid, now);
          if (imp) await log("club_elo", imp.club + ": " + imp.n + " / " + imp.total).run();
        } catch (e) { console.error("tour club import", e && e.message); }
        try { await rateTournament(env, tid, now, ev => !tDoubles(ev && ev.kind)); } catch (e) { console.error("rate tournament", e && e.message); }
      } else {
        try { await rateTournament(env, tid, now); } catch (e) { console.error("rate tournament", e && e.message); }
      }
    }
    return adminView();
  }
  if (action === "entry") {
    const e = T.entries.find(x => x.id === String(body.entryId || ""));
    if (!e) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Entry not found" }, 404);
    const op = String(body.op || ""), note = cleanText(body.note, 200);
    const d = parseObj(e.data_json) || {};
    if (["draw", "running", "finished"].includes(T.t.status) && op !== "withdraw") return jsonRes({ ok: false, code: "LOCKED", error: "Entries are locked after the draw" }, 409);
    if ((op === "rating" || op === "approve" || op === "reject") && !note && (op !== "approve" || e.status === "review")) return jsonRes({ ok: false, code: "NOTE_REQUIRED", error: "Write a reason" }, 400);
    let status = e.status;
    if (op === "approve") status = "ok";
    else if (op === "reject") status = "rejected";
    else if (op === "withdraw") status = "withdrawn";
    else if (op === "rating") {
      const idx = Number(body.player) || 0, val = Math.round(Number(body.rating));
      if (!d.players || !d.players[idx] || !(val >= 500 && val <= 2500)) return jsonRes({ ok: false, code: "BAD_RATING", error: "Invalid rating" }, 400);
      d.players[idx].rating = val; d.players[idx].manual = true;
      d.ratingSum = d.players.reduce((s, p) => s + p.rating, 0);
    } else return jsonRes({ ok: false, error: "Unknown op" }, 400);
    d.note = note || d.note;
    await env.DB.batch([env.DB.prepare("UPDATE t_entries SET status = ?, data_json = ? WHERE tid = ? AND id = ?").bind(status, JSON.stringify(d), tid, e.id),
      log("entry:" + op, (d.players || []).map(p => p.name).join(" + ") + (op === "rating" ? " → " + body.rating : "") + (note ? " · " + note : ""))]);
    return adminView();
  }
  if (action === "manual") {
    if (["draw", "running", "finished"].includes(T.t.status)) return jsonRes({ ok: false, code: "LOCKED", error: "Locked" }, 409);
    const ev = T.events.find(x => x.id === body.eventId);
    if (!ev) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Event not found" }, 404);
    const ps = (Array.isArray(body.players) ? body.players : []).slice(0, tDoubles(ev.kind) ? 2 : 1).map(p => ({ name: cleanText(p && p.name, 40), rating: Math.round(Number(p && p.rating) || 1000), certainty: "low", selfRated: true, flags: ["manual"] }));
    if (ps.length !== (tDoubles(ev.kind) ? 2 : 1) || ps.some(p => !p.name)) return jsonRes({ ok: false, code: "NAMES_REQUIRED", error: "Enter names" }, 400);
    const eid = "n" + newPublicToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toLowerCase();
    const d = { players: ps, ratingSum: ps.reduce((s, p) => s + p.rating, 0), club: cleanText(body.club, 60) || null, note: cleanText(body.note, 200) };
    await env.DB.batch([env.DB.prepare("INSERT INTO t_entries (tid, id, event_id, uid1, uid2, status, partner_code, seed, data_json, created_at) VALUES (?, ?, ?, NULL, NULL, 'review', NULL, NULL, ?, ?)").bind(tid, eid, ev.id, JSON.stringify(d), now),
      log("entry:manual", ps.map(p => p.name).join(" + "))]);
    return adminView();
  }
  if (action === "draw") {
    if (T.t.status !== "closed" || !T.draw.seed) return jsonRes({ ok: false, code: "BAD_STATUS", error: "Close registration first" }, 409);
    const stmts = [env.DB.prepare("DELETE FROM t_matches WHERE tid = ?").bind(tid)];
    const drawEv = {};
    for (const ev of T.events) {
      const ents = T.entries.filter(e => e.event_id === ev.id && e.status === "ok").map(e => { const d = parseObj(e.data_json) || {}; return { id: e.id, ratingSum: d.ratingSum || 0, club: d.club || null }; });
      if (ents.length < 2) { drawEv[ev.id] = { groups: [], skipped: true }; continue; }
      const rng = hexRng(T.draw.seed.slice(0, 24) + shortHash(ev.id).padStart(8, "0").slice(0, 8));
      const res = drawEvent(ev, ents, rng);
      drawEv[ev.id] = { groups: res.groups };
      for (const e of ents) stmts.push(env.DB.prepare("UPDATE t_entries SET seed = ? WHERE tid = ? AND id = ?").bind(e.seed, tid, e.id));
      let n = 0;
      for (const g of res.groups) roundRobin(g.entries).forEach((pairs, r) => pairs.forEach(([a, b]) => stmts.push(tourMatchStmt(env, tid, { id: "g-" + ev.id + "-" + g.name + "-" + (++n), event_id: ev.id, stage: "g", grp: g.name, round: r + 1, slot: n, a, b }, now))));
      const M = res.ko.size;
      for (let r = 1, size = M; size >= 2; r++, size /= 2) {
        for (let s = 0; s < size / 2; s++) {
          const d = { final: size === 2 };
          let a = "", b = "";
          if (r === 1) {
            const sa = res.ko.slots[2 * s], sb = res.ko.slots[2 * s + 1];
            if (sa && /^[A-P]\d$/.test(sa)) d.fromA = sa; else a = sa || "";
            if (sb && /^[A-P]\d$/.test(sb)) d.fromB = sb; else b = sb || "";
          }
          stmts.push(tourMatchStmt(env, tid, { id: "k-" + ev.id + "-" + r + "-" + s, event_id: ev.id, stage: "k", round: r, slot: s, a, b, data_json: JSON.stringify(d) }, now));
        }
      }
    }
    const draw = Object.assign({}, T.draw, { at: now, revealed: true, events: drawEv });
    stmts.push(env.DB.prepare("UPDATE tournaments SET status = 'draw', draw_json = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(draw), now, tid));
    stmts.push(log("draw", "seed " + T.draw.seed));
    await env.DB.batch(stmts);
    const U = await tourLoad(env, tid);
    const ch = tourAdvance(U, now);
    const sch = tourSchedule(U);
    await env.DB.batch(ch.concat(sch).map(m => tourMatchStmt(env, tid, m, now)));
    return adminView();
  }
  if (action === "schedule") {
    const info = Object.assign({}, T.info, cleanTourInfo(Object.assign({}, T.info, body.info || {})));
    T.info = info;
    const sch = tourSchedule(T);
    const stmts = sch.map(m => tourMatchStmt(env, tid, m, now));
    stmts.push(env.DB.prepare("UPDATE tournaments SET data_json = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify(info), now, tid));
    await env.DB.batch(stmts);
    return adminView();
  }
  if (action === "complaint") {
    const text = cleanText(body.text, 300);
    if (!text) return jsonRes({ ok: false, code: "TEXT_REQUIRED", error: "Describe the complaint" }, 400);
    const e = T.entries.find(x => x.id === body.entryId);
    let evidence = "";
    if (e) { const v = entryView(e); evidence = " [" + v.players.map(p => p.name + " " + p.rating + (p.flags.length ? " (" + p.flags.join(",") + ")" : "")).join(" + ") + "]"; }
    await log("complaint", text + evidence).run();
    return adminView();
  }
  if (action === "score") return tourScore(env, T, body, now, log);
  return jsonRes({ ok: false, error: "Unknown action" }, 400);
}

async function tourScore(env, T, body, now, log) {
  const tid = T.t.id;
  if (!["draw", "running"].includes(T.t.status)) return jsonRes({ ok: false, code: "BAD_STATUS", error: "Not running" }, 409);
  const m = T.matches.find(x => x.id === String(body.matchId || ""));
  if (!m) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Match not found" }, 404);
  if (!m.a || !m.b) return jsonRes({ ok: false, code: "NOT_READY", error: "Both sides are not known yet" }, 409);
  const ev = T.events.find(e => e.id === m.event_id);
  const d = parseObj(m.data_json) || {};
  const code = m.stage === "g" ? ev.format.games.group : (d.final ? ev.format.games.final : ev.format.games.ko);
  if (body.status === "playing") { m.status = "playing"; }
  else if (body.status === "walkover") {
    if (body.winner !== "a" && body.winner !== "b") return jsonRes({ ok: false, code: "BAD_SCORE", error: "Pick the winner" }, 400);
    Object.assign(m, { status: "walkover", winner: body.winner, games_json: "[]" });
  } else {
    const w = validGames(code, body.games, null);
    if (!w) return jsonRes({ ok: false, code: "BAD_SCORE", error: "Invalid score for " + code }, 400);
    Object.assign(m, { status: "done", winner: w, games_json: JSON.stringify(body.games) });
  }
  const ch = tourAdvance(T, now);
  const stmts = [tourMatchStmt(env, tid, m, now)].concat(ch.filter(x => x !== m).map(x => tourMatchStmt(env, tid, x, now)));
  if (T.t.status === "draw") stmts.push(env.DB.prepare("UPDATE tournaments SET status = 'running', updated_at = ? WHERE id = ?").bind(now, tid));
  if (log) stmts.push(log("score", m.id + " " + (body.status || "done") + " " + JSON.stringify(body.games || body.winner || "")));
  await env.DB.batch(stmts);
  return jsonRes({ ok: true, match: { id: m.id, status: m.status, winner: m.winner } });
}

/** Trọng tài: link có mã trọng tài (không cần tài khoản) xem danh sách trận và nhập tỉ số. */
async function handleTourReferee(env, body, now) {
  const ref = String(body.ref || "");
  const t = /^[A-Za-z0-9_-]{20,40}$/.test(ref) ? await env.DB.prepare("SELECT id FROM tournaments WHERE ref_token = ?").bind(ref).first() : null;
  if (!t) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const T = await tourLoad(env, t.id);
  if (body.action === "score") return tourScore(env, T, body, now, null);
  return jsonRes({ ok: true, t: tourPublic(T) });
}

/** Trang công khai: xem giải, đăng ký (cần tài khoản). */
async function publicTournament(request, env, body) {
  const now = Date.now();
  const token = String(body.token || "");
  const row = /^[A-Za-z0-9_-]{20,40}$/.test(token) ? await env.DB.prepare("SELECT id FROM tournaments WHERE token = ?").bind(token).first() : null;
  if (!row) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const T = await tourLoad(env, row.id);
  if (T.t.status === "draft") return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  if (!body.action) return jsonRes({ ok: true, t: tourPublic(T) });
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const a = await authAccount(env, body, ip, now);
  if (a.res) return a.res;
  const uid = a.who.uid;
  if (body.action === "me") {
    const r = await tourRatingOf(env, uid);
    const mine = T.entries.filter(e => e.uid1 === uid || e.uid2 === uid).map(e => Object.assign(entryView(e), { partnerCode: e.status === "waiting" && e.uid1 === uid ? e.partner_code : undefined }));
    return jsonRes({ ok: true, me: { cardName: r.cardName, rating: r.rating, certainty: r.certainty, selfRated: r.selfRated, flags: r.flags }, entries: mine });
  }
  if (body.action !== "register") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  if (T.t.status !== "registration" || (T.info.regCloseAt && T.info.regCloseAt < now)) return jsonRes({ ok: false, code: "REG_CLOSED", error: "Registration is closed" }, 410);
  const ev = T.events.find(e => e.id === body.eventId);
  if (!ev) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Event not found" }, 404);
  if (T.entries.some(e => e.event_id === ev.id && (e.uid1 === uid || e.uid2 === uid) && e.status !== "rejected")) return jsonRes({ ok: false, code: "ALREADY_REGISTERED", error: "Already registered" }, 409);
  if (T.entries.filter(e => e.event_id === ev.id).length >= T_MAX_ENTRIES) return jsonRes({ ok: false, code: "FULL", error: "Event is full" }, 409);
  const r = await tourRatingOf(env, uid);
  const prof = await playerProfile(env, uid);
  const me = { uid, name: cleanText(body.displayName, 40) || r.cardName || (prof.clubs[0] && prof.clubs[0].name) || "?", rating: r.rating, certainty: r.certainty, selfRated: r.selfRated, flags: r.flags };
  const club = (prof.clubs[0] && prof.clubs[0].clubName) || null;
  const over = (players) => {
    if (!ev.rule) return null;
    if (ev.rule.type === "each_max") { const p = players.find(x => x.rating > ev.rule.max); return p ? p.name + " " + p.rating + " > " + ev.rule.max : null; }
    const sum = players.reduce((s, x) => s + x.rating, 0);
    return players.length === 2 && sum > ev.rule.max ? "Tổng " + sum + " > " + ev.rule.max : null;
  };
  const statusOf = players => players.some(p => p.flags.some(f => ["few", "self", "uncalibrated", "drop"].includes(f))) ? "review" : "ok";
  if (tDoubles(ev.kind)) {
    const code = String(body.partnerCode || "").toUpperCase();
    if (code) {
      const e = T.entries.find(x => x.event_id === ev.id && x.partner_code === code && x.status === "waiting");
      if (!e) return jsonRes({ ok: false, code: "BAD_CODE", error: "Partner code not found" }, 404);
      if (e.uid1 === uid) return jsonRes({ ok: false, code: "BAD_CODE", error: "That is your own code" }, 409);
      const d = parseObj(e.data_json) || {};
      const players = (d.players || []).concat([me]);
      const o = over(players);
      if (o) return jsonRes({ ok: false, code: "OVER_LIMIT", detail: o, error: "Over the level limit" }, 403);
      d.players = players; d.ratingSum = players.reduce((s, x) => s + x.rating, 0);
      const st = statusOf(players);
      await env.DB.prepare("UPDATE t_entries SET uid2 = ?, status = ?, data_json = ? WHERE tid = ? AND id = ?").bind(uid, st, JSON.stringify(d), T.t.id, e.id).run();
      return jsonRes({ ok: true, entry: { id: e.id, status: st } });
    }
    const o = over([me]);
    if (o) return jsonRes({ ok: false, code: "OVER_LIMIT", detail: o, error: "Over the level limit" }, 403);
    const pc = await tourCode();
    const eid = "n" + newPublicToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toLowerCase();
    await env.DB.prepare("INSERT INTO t_entries (tid, id, event_id, uid1, uid2, status, partner_code, seed, data_json, created_at) VALUES (?, ?, ?, ?, NULL, 'waiting', ?, NULL, ?, ?)")
      .bind(T.t.id, eid, ev.id, uid, pc, JSON.stringify({ players: [me], ratingSum: me.rating, club }), now).run();
    return jsonRes({ ok: true, entry: { id: eid, status: "waiting" }, partnerCode: pc });
  }
  const o = over([me]);
  if (o) return jsonRes({ ok: false, code: "OVER_LIMIT", detail: o, error: "Over the level limit" }, 403);
  const eid = "n" + newPublicToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 8).toLowerCase();
  const st = statusOf([me]);
  await env.DB.prepare("INSERT INTO t_entries (tid, id, event_id, uid1, uid2, status, partner_code, seed, data_json, created_at) VALUES (?, ?, ?, ?, NULL, ?, NULL, NULL, ?, ?)")
    .bind(T.t.id, eid, ev.id, uid, st, JSON.stringify({ players: [me], ratingSum: me.rating, club }), now).run();
  return jsonRes({ ok: true, entry: { id: eid, status: st } });
}

/** Kết thúc giải: trận giải (người chứng kiến là ban tổ chức) vào Điểm BadminPass; nối các CLB của người dự giải. */
async function rateTournament(env, tid, now, eventFilter) {
  const T = await tourLoad(env, tid);
  const evById = new Map(T.events.map(e => [e.id, e]));
  const ent = new Map(T.entries.map(e => [e.id, parseObj(e.data_json) || {}]));
  const uidsOf = id => (ent.get(id) || {}).players || [];
  const keys = [...new Set(T.entries.flatMap(e => [e.uid1, e.uid2]).filter(Boolean).map(u => "u:" + u))];
  const cur = new Map((await inChunks(keys, part => env.DB.prepare(`SELECT * FROM ratings WHERE pkey IN (${part.map(() => "?").join(",")})`).bind(...part).all().then(r => r.results || [])))
    .map(r => [r.pkey, { mu: r.mu, sigma: r.sigma, n: r.n, clubs: JSON.parse(r.clubs || "[]") }]));
  const node = "t:" + tid, touched = new Set();
  const done = T.matches.filter(m => m.status === "done" && m.a && m.b && m.winner && (!eventFilter || eventFilter(evById.get(m.event_id)))).sort((x, y) => (x.time || "").localeCompare(y.time || "") || x.round - y.round);
  for (const m of done) {
    const side = id => uidsOf(id).map(p => {
      if (!p.uid) return { key: null, mu: muOfElo(p.rating || 1000), sigma: WL.sigma, fixed: true };
      const k = "u:" + p.uid;
      if (!cur.has(k)) cur.set(k, { mu: muOfElo(p.rating || 1000), sigma: WL.sigma, n: 0, clubs: [] });
      const r = cur.get(k); return { key: k, mu: r.mu, sigma: r.sigma, fixed: false };
    });
    const A = side(m.a), B = side(m.b);
    if (!A.length || A.length !== B.length) continue;
    const res = wlRate([A, B], m.winner === "a" ? 0 : 1);
    for (const p of res[0].concat(res[1])) { if (p.fixed) continue; const r = cur.get(p.key); r.mu = p.mu; r.sigma = p.sigma; r.n++; touched.add(p.key); }
  }
  const stmts = [];
  for (const k of touched) {
    const r = cur.get(k);
    for (const c of r.clubs) { stmts.push(env.DB.prepare("INSERT OR IGNORE INTO club_links (a, b) VALUES (?, ?)").bind(c, node)); stmts.push(env.DB.prepare("INSERT OR IGNORE INTO club_links (a, b) VALUES (?, ?)").bind(node, c)); }
    if (!r.clubs.includes(node)) r.clubs = r.clubs.concat([node]).slice(-12);
    stmts.push(env.DB.prepare(`INSERT INTO ratings (pkey, mu, sigma, n, clubs, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(pkey) DO UPDATE SET mu = excluded.mu, sigma = excluded.sigma, n = excluded.n, clubs = excluded.clubs, updated_at = excluded.updated_at`).bind(k, r.mu, r.sigma, r.n, JSON.stringify(r.clubs), now));
  }
  if (stmts.length) await env.DB.batch(stmts);
}

/** Thành tích giải của một tài khoản (giải đã kết thúc): vô địch, á quân, đồng hạng ba. */
async function achievementsOf(env, uid) {
  const rows = (await env.DB.prepare(
    `SELECT e.tid, e.id, e.event_id, t.data_json, t.events_json FROM t_entries e JOIN tournaments t ON t.id = e.tid
     WHERE (e.uid1 = ? OR e.uid2 = ?) AND t.status = 'finished' ORDER BY t.updated_at DESC LIMIT 20`
  ).bind(uid, uid).all()).results || [];
  const out = [];
  for (const r of rows) {
    const ko = (await env.DB.prepare("SELECT id, round, a, b, winner FROM t_matches WHERE tid = ? AND event_id = ? AND stage = 'k' AND winner IS NOT NULL").bind(r.tid, r.event_id).all()).results || [];
    if (!ko.length) continue;
    const last = Math.max(...ko.map(m => m.round));
    const fin = ko.find(m => m.round === last);
    let place = null;
    if (fin && (fin.a === r.id || fin.b === r.id)) place = (fin.winner === "a" ? fin.a : fin.b) === r.id ? 1 : 2;
    else if (ko.some(m => m.round === last - 1 && (m.a === r.id || m.b === r.id))) place = 3;
    if (!place) continue;
    const info = parseObj(r.data_json) || {}, ev = (parseArr(r.events_json) || []).find(e => e.id === r.event_id) || {};
    out.push({ tournament: info.name || "", event: ev.name || "", date: info.date || null, place });
    if (out.length >= 5) break;
  }
  return out;
}

/* ---------- Mã QR cho khách (check-in) ---------- */

const CHECKIN_MAX_TTL_MS = 36 * 3600 * 1000;   // mã sống tối đa 36 giờ (app gửi giờ hết hạn = hết ngày trên máy CLB)
const VISITS_PER_CLUB_DAY = 80;
const VISITS_PER_UID_DAY = 6;
const VISIT_KEEP_DAYS = 400;
const TIERS = ["weak", "avg", "good", "pro"];

/** Máy CLB: mở mã của ngày (dùng lại mã còn hạn), đổi mã, hoặc đóng mã. */
async function handleCheckinCode(env, clubId, body, now) {
  const action = String(body.action || "open");
  if (action === "close") {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM club_exchanges WHERE club_id = ?").bind(clubId),
      env.DB.prepare("DELETE FROM club_checkins WHERE club_id = ?").bind(clubId)
    ]);
    return jsonRes({ ok: true, closed: true });
  }
  const day = String(body.day || "");
  const exp = Number(body.expiresAt);
  if (!isDateKey(day) || !isFinite(exp) || exp <= now || exp > now + CHECKIN_MAX_TTL_MS) {
    return jsonRes({ ok: false, code: "BAD_DAY", error: "Invalid day or expiry" }, 400);
  }
  const guest = body.mode === "exchange" ? cleanText(body.guest, 60) : "";
  if (body.mode === "exchange" && !guest) return jsonRes({ ok: false, code: "GUEST_CLUB_REQUIRED", error: "Enter the guest club name" }, 400);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM club_exchanges WHERE club_id = ? AND token IN (SELECT token FROM club_checkins WHERE club_id = ? AND (expires_at < ? OR day <> ?))").bind(clubId, clubId, now, day),
    env.DB.prepare("DELETE FROM club_checkins WHERE club_id = ? AND (expires_at < ? OR day <> ?)").bind(clubId, now, day)
  ]);
  // Mã khách thường và mã giao lưu (theo tên CLB khách) là các mã khác nhau
  const cur = guest
    ? await env.DB.prepare("SELECT k.token, k.expires_at FROM club_checkins k JOIN club_exchanges x ON x.token = k.token WHERE k.club_id = ? AND k.day = ? AND x.guest_name = ? ORDER BY k.created_at DESC LIMIT 1").bind(clubId, day, guest).first()
    : await env.DB.prepare("SELECT token, expires_at FROM club_checkins WHERE club_id = ? AND day = ? AND token NOT IN (SELECT token FROM club_exchanges WHERE club_id = ?) ORDER BY created_at DESC LIMIT 1").bind(clubId, day, clubId).first();
  if (cur && action === "rotate") {
    await env.DB.batch([env.DB.prepare("DELETE FROM club_checkins WHERE token = ?").bind(cur.token), env.DB.prepare("DELETE FROM club_exchanges WHERE token = ?").bind(cur.token)]);
  }
  let row = action === "rotate" ? null : cur;
  if (!row) {
    row = { token: newPublicToken(), expires_at: exp };
    const ins = [env.DB.prepare("INSERT INTO club_checkins (token, club_id, day, expires_at, created_at) VALUES (?, ?, ?, ?, ?)").bind(row.token, clubId, day, exp, now)];
    if (guest) ins.push(env.DB.prepare("INSERT INTO club_exchanges (token, club_id, day, guest_name, created_at) VALUES (?, ?, ?, ?, ?)").bind(row.token, clubId, day, guest, now));
    await env.DB.batch(ins);
  }
  const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM club_visits WHERE club_id = ? AND day = ?").bind(clubId, day).first()).n;
  return jsonRes({ ok: true, token: row.token, day, expiresAt: row.expires_at, joined: n, mode: guest ? "exchange" : "visit", guest: guest || undefined });
}

/** Trang checkin.html: xem mã, xem trước thông tin sẽ chia sẻ, vào buổi (tạo VĐV khách trong CLB). */
async function publicCheckin(request, env, body) {
  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const token = String(body.token || "");
  const row = /^[A-Za-z0-9_-]{20,40}$/.test(token)
    ? await env.DB.prepare("SELECT k.club_id, k.day, k.expires_at, c.club_name FROM club_checkins k JOIN clubs c ON c.club_id = k.club_id WHERE k.token = ?").bind(token).first()
    : null;
  if (!row) {
    const ex = /^[A-Za-z0-9_-]{20,40}$/.test(token)
      ? await env.DB.prepare("SELECT e.*, c.club_name FROM extra_matches e JOIN clubs c ON c.club_id = e.club_id WHERE e.token = ?").bind(token).first()
      : null;
    if (ex) return extraCheckin(request, env, ex, body, now);
    return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  }
  if (row.expires_at < now) return jsonRes({ ok: false, code: "EXPIRED", error: "Code expired" }, 410);
  const clubName = row.club_name || row.club_id;
  const xch = await env.DB.prepare("SELECT guest_name FROM club_exchanges WHERE token = ?").bind(token).first();
  if (!body.action) {
    return jsonRes(xch ? { ok: true, mode: "exchange", club: { name: clubName }, day: row.day, exchange: { host: clubName, guest: xch.guest_name } }
      : { ok: true, mode: "visit", club: { name: clubName }, day: row.day });
  }
  if (body.action !== "preview" && body.action !== "join") return jsonRes({ ok: false, error: "Unknown action" }, 400);

  await ensureGuard(env);
  const ipRow = await env.DB.prepare("SELECT locked_until FROM auth_guard WHERE k = ?").bind("ip:" + ip).first();
  if (ipRow && ipRow.locked_until > now) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many attempts" }, 429);
  const a = await authAccount(env, body, ip, now);
  if (a.res) return a.res;
  const uid = a.who.uid;

  const [mem, cardRow, gRow, visit] = await Promise.all([
    env.DB.prepare("SELECT 1 AS x FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE p.account_uid = ? AND l.club_id = ? LIMIT 1").bind(uid, row.club_id).first(),
    env.DB.prepare("SELECT display_name FROM player_cards WHERE uid = ?").bind(uid).first(),
    env.DB.prepare("SELECT gender FROM players WHERE account_uid = ? AND gender IN ('m', 'f') LIMIT 1").bind(uid).first(),
    env.DB.prepare("SELECT player_id FROM club_visits WHERE club_id = ? AND day = ? AND uid = ?").bind(row.club_id, row.day, uid).first()
  ]);
  const c = await cardForUid(env, { uid, display_name: cardRow ? cardRow.display_name : null });
  const me = {
    cardName: c.name || null, tier: c.tier, elo: c.elo, peak6m: c.peak6m ? { elo: c.peak6m.elo, tier: c.peak6m.tier } : null,
    reliability: c.reliability, selfRated: false, alreadyJoined: !!visit, member: !!mem, gender: gRow ? gRow.gender : null,
    selfTier: c.selfTier || null
  };
  if (body.action === "preview") return jsonRes({ ok: true, me });

  // Thành viên đã nối tài khoản quét mã vào buổi: tự tích "có mặt" (người điều hành vẫn bỏ tích được trên máy CLB)
  if (mem) {
    const pr = await env.DB.prepare(
      `SELECT cp.player_id, cp.name, cp.data_json FROM players p JOIN club_player_links l ON l.gid = p.gid
       JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id
       WHERE p.account_uid = ? AND l.club_id = ? AND cp.deleted = 0 LIMIT 1`
    ).bind(uid, row.club_id).first();
    const pd = pr ? parseObj(pr.data_json) : null;
    if (!pd) return jsonRes({ ok: false, code: "IS_MEMBER", error: "You are a member of this club" }, 409);
    if (pd.present === true && pd.presentDate === row.day) return jsonRes({ ok: true, status: "present", already: true, name: pr.name || pd.name || "" });
    const data = Object.assign({}, pd, { id: pr.player_id, present: true, presentDate: row.day });
    await env.DB.batch([playerStmt(env, row.club_id, { data }, now)]);
    await hubNotify(env, row.club_id, "", now);
    return jsonRes({ ok: true, status: "present", name: pr.name || pd.name || "" });
  }
  if (visit) return jsonRes({ ok: false, code: "ALREADY_JOINED", error: "Already joined" }, 409);
  const name = cleanText(String(body.displayName || "").normalize("NFC"), CARD_NAME_MAX);
  if (!name) return jsonRes({ ok: false, code: "NAME_REQUIRED", error: "Enter a name" }, 400);
  const g = body.g === "m" || body.g === "f" ? body.g : null;
  if (!g) return jsonRes({ ok: false, code: "GENDER_REQUIRED", error: "Choose gender" }, 400);
  let tier = c.tier, selfRated = false;
  if (!tier) {
    if (!TIERS.includes(body.estimate)) return jsonRes({ ok: false, code: "ESTIMATE_REQUIRED", error: "Choose an estimated level" }, 400);
    tier = body.estimate; selfRated = true;
  }
  const nDay = (await env.DB.prepare("SELECT COUNT(*) AS n FROM club_visits WHERE club_id = ? AND day = ?").bind(row.club_id, row.day).first()).n;
  if (nDay >= VISITS_PER_CLUB_DAY || !(await allowPerDay(env, "visit:" + uid, VISITS_PER_UID_DAY, now))) {
    return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many check-ins today" }, 429);
  }

  // Tên trùng với người đã có trong CLB (không phân biệt hoa/thường, khoảng trắng, kiểu gõ dấu): không nhận,
  // khách thêm ký tự / biệt danh. (lower() của SQLite chỉ đổi chữ không dấu: "A SƠN" ≠ "A Sơn" → so bằng JS.)
  const want = plNameKey(name);
  const clash = ((await env.DB.prepare("SELECT name, data_json FROM club_players WHERE club_id = ? AND deleted = 0").bind(row.club_id).all()).results || [])
    .some(r => { const d = parseObj(r.data_json) || {}; return !d.anon && plNameKey(d.name || r.name) === want; });
  if (clash) return jsonRes({ ok: false, code: "NAME_TAKEN", error: "This name is already used in the club. Add a character or nickname." }, 409);
  const shown = name;

  // Elo dùng để xếp cặp ở CLB chủ nhà: số cao hơn giữa Elo hiện tại và Elo cao nhất 6 tháng
  const pairElo = Math.max(c.elo || 0, c.peak6m ? c.peak6m.elo : 0) || null;
  const playerId = "v" + newPublicToken().replace(/[^A-Za-z0-9]/g, "").slice(0, 9).toLowerCase();
  const data = {
    id: playerId, name: shown, g, tier, guest: true, guestLast: row.day,
    present: true, presentDate: row.day, wait: 2, lateOffset: 0, lastDone: 0,
    visit: { elo: pairElo, cur: c.elo, peak: c.peak6m ? c.peak6m.elo : null, rel: c.reliability, self: selfRated, at: now }
  };
  let xm = null;
  if (xch) {
    const team = body.team === "guest" ? "guest" : "other";
    data.visit.team = team;
    if (team === "guest") data.visit.from = xch.guest_name;
    // CLB nhà của khách (để chủ CLB đó nhập kết quả): CLB khác CLB chủ nhà mà tài khoản đã nối, ưu tiên tên khớp
    const homes = (await env.DB.prepare(
      "SELECT DISTINCT l.club_id, c.club_name FROM players p JOIN club_player_links l ON l.gid = p.gid JOIN clubs c ON c.club_id = l.club_id WHERE p.account_uid = ? AND l.club_id <> ?"
    ).bind(uid, row.club_id).all()).results || [];
    const want = foldText(xch.guest_name);
    const home = team === "guest" ? (homes.find(h => foldText(h.club_name) === want) || homes[0] || null) : null;
    xm = env.DB.prepare("INSERT OR REPLACE INTO exchange_members (host_club, day, uid, player_id, team, home_club, imported, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)")
      .bind(row.club_id, row.day, uid, playerId, team, home ? home.club_id : null, now);
  }
  try {
    await env.DB.batch([
      env.DB.prepare("INSERT INTO club_visits (club_id, day, uid, player_id, created_at) VALUES (?, ?, ?, ?, ?)").bind(row.club_id, row.day, uid, playerId, now),
      playerStmt(env, row.club_id, { data }, now),
      env.DB.prepare("DELETE FROM club_visits WHERE uid = ? AND day < ?").bind(uid, dateKeyDaysAgo(VISIT_KEEP_DAYS))
    ].concat(xm ? [xm] : []));
  } catch (e) {
    return jsonRes({ ok: false, code: "ALREADY_JOINED", error: "Already joined" }, 409);
  }
  await hubNotify(env, row.club_id, "", now);
  return jsonRes({ ok: true, status: "joined", name: shown });
}


/* ---------- Nối tài khoản với VĐV có sẵn trong CLB (mã QR riêng từng VĐV) ----------
 * Máy CLB (đã đăng nhập CLB) bấm 🔗 cạnh tên VĐV → mã 24 ký tự, dùng 1 lần, hết hạn sau 7 ngày.
 * VĐV quét → trang Tài khoản → "Đúng, tôi là …" → tài khoản nhận luôn lịch sử trận, Elo của VĐV đó.
 * Máy CLB đưa mã tận tay nên không cần chủ CLB duyệt thêm.
 */
const LINK_TTL_MS = 7 * 24 * 3600 * 1000;

async function rosterPlayer(env, clubId, playerId) {
  const p = await env.DB.prepare("SELECT name, deleted, data_json FROM club_players WHERE club_id = ? AND player_id = ?").bind(clubId, playerId).first();
  if (!p || p.deleted) return null;
  const d = parseObj(p.data_json) || {};
  if (d.guest) return null;
  return { name: p.name || d.name || "" };
}

async function handleLinkInvite(env, clubId, body, now) {
  const action = String(body.action || "invite");
  if (action === "status") {
    const rows = (await env.DB.prepare(
      `SELECT l.player_id, r.mu, r.sigma, r.n FROM club_player_links l JOIN players p ON p.gid = l.gid
       LEFT JOIN ratings r ON r.pkey = 'u:' || p.account_uid
       WHERE l.club_id = ? AND p.account_uid IS NOT NULL LIMIT 1000`
    ).bind(clubId).all()).results || [];
    // Điểm BadminPass đáng tin (≥ 10 trận) của VĐV đã nối tài khoản: máy CLB dùng làm điểm xuất phát Elo cho người mới vào CLB
    const rt = {};
    for (const r of rows) {
      if (r.mu === null || r.mu === undefined || (r.n || 0) < 10) continue;
      rt[r.player_id] = { e: displayRating(r.mu), pm: Math.round(r.sigma * ELO_PER_MU), n: r.n };
    }
    return jsonRes({ ok: true, linked: rows.map(r => r.player_id), rt });
  }
  const playerId = String(body.playerId || "");
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(playerId)) return jsonRes({ ok: false, code: "BAD_PLAYER", error: "Unknown player" }, 400);
  const rp = await rosterPlayer(env, clubId, playerId);
  if (!rp) return jsonRes({ ok: false, code: "BAD_PLAYER", error: "Pick a club member (not a guest); sync first if just added" }, 404);
  if (action === "unlink") {
    const l = await env.DB.prepare("SELECT gid FROM club_player_links WHERE club_id = ? AND player_id = ?").bind(clubId, playerId).first();
    if (l) await env.DB.prepare("UPDATE players SET account_uid = NULL, kind = 'club', updated_at = ? WHERE gid = ?").bind(now, l.gid).run();
    return jsonRes({ ok: true, linked: false });
  }
  if (action !== "invite") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  const g = await ensurePlayerGid(env, clubId, playerId, now);
  const linked = !!(g && g.account_uid);
  let inv = await env.DB.prepare(
    "SELECT token, expires_at FROM link_invites WHERE club_id = ? AND player_id = ? AND used_at IS NULL AND expires_at > ? ORDER BY expires_at DESC LIMIT 1"
  ).bind(clubId, playerId, now + 24 * 3600 * 1000).first();
  if (!inv) {
    if (!(await allowPerDay(env, "lk:" + clubId, 300, now))) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many link codes today" }, 429);
    inv = { token: newPublicToken(), expires_at: now + LINK_TTL_MS };
    await env.DB.batch([
      env.DB.prepare("INSERT INTO link_invites (token, club_id, player_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?)").bind(inv.token, clubId, playerId, now, inv.expires_at),
      env.DB.prepare("DELETE FROM link_invites WHERE expires_at < ?").bind(now - LINK_TTL_MS)
    ]);
  }
  return jsonRes({ ok: true, token: inv.token, expiresAt: inv.expires_at, linked, playerName: rp.name });
}

async function linkInviteRow(env, token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return null;
  return env.DB.prepare(
    `SELECT i.*, c.club_name, cp.name AS player_name FROM link_invites i JOIN clubs c ON c.club_id = i.club_id
     LEFT JOIN club_players cp ON cp.club_id = i.club_id AND cp.player_id = i.player_id WHERE i.token = ?`
  ).bind(token).first();
}

/** Xem trước (không cần đăng nhập): mã này nối với VĐV nào, CLB nào. */
async function publicLinkPeek(request, env, body) {
  const now = Date.now();
  const r = await linkInviteRow(env, String(body.token || ""));
  if (!r || r.expires_at < now) {
    await failStmt(env, "ip:" + (request.headers.get("CF-Connecting-IP") || "unknown"), IP_MAX_FAILS, now).run();
    return jsonRes({ ok: false, code: "LINK_INVALID", error: "This link code is invalid or expired" }, 404);
  }
  return jsonRes({ ok: true, clubName: r.club_name || "", playerName: r.player_name || "", used: !!r.used_at, expiresAt: r.expires_at });
}

async function linkAccept(env, uid, body, now) {
  const r = await linkInviteRow(env, String(body.token || ""));
  if (!r || r.expires_at < now) return jsonRes({ ok: false, code: "LINK_INVALID", error: "This link code is invalid or expired" }, 404);
  const done = { ok: true, clubId: r.club_id, clubName: r.club_name || "", playerName: r.player_name || "" };
  if (r.used_at) return r.used_uid === uid ? jsonRes(Object.assign(done, { already: true })) : jsonRes({ ok: false, code: "LINK_USED", error: "This link code was already used" }, 409);
  const rp = await rosterPlayer(env, r.club_id, r.player_id);
  if (!rp) return jsonRes({ ok: false, code: "BAD_PLAYER", error: "This player is no longer in the club" }, 404);
  const g = await ensurePlayerGid(env, r.club_id, r.player_id, now);
  if (!g || !g.gid) return jsonRes({ ok: false, code: "BAD_PLAYER", error: "Player not ready, try again" }, 409);
  if (g.account_uid && g.account_uid !== uid) return jsonRes({ ok: false, code: "PLAYER_TAKEN", error: "This player is linked to another account" }, 409);
  // Tài khoản đang nối với VĐV khác trong cùng CLB (ví dụ tên mới tạo khi xin vào CLB): chuyển sang VĐV này
  const others = (await env.DB.prepare(
    "SELECT p.gid FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE p.account_uid = ? AND l.club_id = ? AND l.player_id != ?"
  ).bind(uid, r.club_id, r.player_id).all()).results || [];
  const stmts = others.map(o => env.DB.prepare("UPDATE players SET account_uid = NULL, kind = 'club', updated_at = ? WHERE gid = ?").bind(now, o.gid));
  stmts.push(
    env.DB.prepare("UPDATE players SET account_uid = ?, kind = 'account', updated_at = ? WHERE gid = ?").bind(uid, now, g.gid),
    env.DB.prepare("UPDATE link_invites SET used_uid = ?, used_at = ? WHERE token = ?").bind(uid, now, r.token),
    env.DB.prepare("UPDATE join_requests SET status = 'approved', decided_at = ?, player_id = ? WHERE club_id = ? AND uid = ? AND status = 'pending'").bind(now, r.player_id, r.club_id, uid)
  );
  await env.DB.batch(stmts);
  return jsonRes(Object.assign(done, { moved: others.length > 0 }));
}

/* ---------- Tin nhắn riêng thành viên ↔ CLB, bảng thông báo CLB ---------- */
const MSG_MAX = 1000, NOTICE_MAX = 1000, MSG_KEEP_DAYS = 180, NOTICES_KEEP = 30;

function cleanMsg(v, max) {
  return String(v == null ? "" : v).replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, " ")
    .replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}
function msgView(m) { return { id: m.id, fromClub: m.from_club === 1, body: m.body, at: m.created_at, read: !!m.read_at }; }

/** Tên hiện cho người gửi: tên trong danh sách CLB nếu đã nối, rồi tên trên thẻ, rồi tên khi xin vào CLB. */
async function memberNames(env, clubId, uids) {
  const out = {};
  if (!uids.length) return out;
  for (let i = 0; i < uids.length; i += PARAM_CHUNK - 2) {
    const chunk = uids.slice(i, i + PARAM_CHUNK - 2);
    const q = chunk.map(() => "?").join(",");
    const a = (await env.DB.prepare(
      `SELECT p.account_uid AS uid, cp.name FROM players p JOIN club_player_links l ON l.gid = p.gid
       JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id WHERE l.club_id = ? AND p.account_uid IN (${q})`
    ).bind(clubId, ...chunk).all()).results || [];
    a.forEach(r => { if (r.name) out[r.uid] = { name: r.name, member: true }; });
    const b = (await env.DB.prepare(`SELECT uid, display_name FROM player_cards WHERE uid IN (${q})`).bind(...chunk).all()).results || [];
    b.forEach(r => { if (!out[r.uid] && r.display_name) out[r.uid] = { name: r.display_name, member: false }; });
    const c = (await env.DB.prepare(`SELECT uid, name FROM join_requests WHERE club_id = ? AND uid IN (${q})`).bind(clubId, ...chunk).all()).results || [];
    c.forEach(r => { if (!out[r.uid] && r.name) out[r.uid] = { name: r.name, member: false }; });
  }
  return out;
}

async function handleClubMsg(env, clubId, who, role, body, now) {
  const action = String(body.action || "threads");
  if (action === "threads") {
    // Một truy vấn cho cả danh sách (gói miễn phí: tối đa 50 truy vấn mỗi lần gọi)
    const rows = (await env.DB.prepare(
      `SELECT uid, body, from_club, last, unread FROM (
         SELECT uid, body, from_club, ROW_NUMBER() OVER (PARTITION BY uid ORDER BY created_at DESC) AS rn,
                MAX(created_at) OVER (PARTITION BY uid) AS last,
                SUM(CASE WHEN from_club = 0 AND read_at IS NULL THEN 1 ELSE 0 END) OVER (PARTITION BY uid) AS unread
         FROM club_messages WHERE club_id = ?) WHERE rn = 1 ORDER BY last DESC LIMIT 100`
    ).bind(clubId).all()).results || [];
    const names = await memberNames(env, clubId, rows.map(r => r.uid));
    return jsonRes({ ok: true, threads: rows.map(r => ({ uid: r.uid, name: (names[r.uid] || {}).name || "", member: !!(names[r.uid] || {}).member, last: r.last, unread: r.unread || 0, preview: { body: String(r.body || "").slice(0, 80), fromClub: r.from_club === 1 } })) });
  }
  if (action === "thread" || action === "reply") {
    const uid = String(body.uid || "");
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(uid)) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Unknown member" }, 404);
    if (action === "reply") {
      const text = cleanMsg(body.text, MSG_MAX);
      if (!text) return jsonRes({ ok: false, code: "EMPTY", error: "Write a message" }, 400);
      const known = await env.DB.prepare("SELECT 1 AS x FROM club_messages WHERE club_id = ? AND uid = ? LIMIT 1").bind(clubId, uid).first()
        || await env.DB.prepare("SELECT 1 AS x FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE l.club_id = ? AND p.account_uid = ? LIMIT 1").bind(clubId, uid).first();
      if (!known) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Unknown member" }, 404);
      if (!(await allowPerDay(env, "msgc:" + clubId, 500, now))) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many messages today" }, 429);
      await env.DB.prepare("INSERT INTO club_messages (id, club_id, uid, from_club, author_uid, body, created_at) VALUES (?, ?, ?, 1, ?, ?, ?)")
        .bind(newPublicToken(), clubId, uid, who.uid, text, now).run();
      await pushSafe(async () => pushNotify(env, [uid], "msg_club", { club: await clubNameOf(env, clubId), tag: clubId }, now));
    }
    const rows = (await env.DB.prepare(
      "SELECT * FROM (SELECT * FROM club_messages WHERE club_id = ? AND uid = ? ORDER BY created_at DESC LIMIT 100) ORDER BY created_at"
    ).bind(clubId, uid).all()).results || [];
    await env.DB.prepare("UPDATE club_messages SET read_at = ? WHERE club_id = ? AND uid = ? AND from_club = 0 AND read_at IS NULL").bind(now, clubId, uid).run();
    const names = await memberNames(env, clubId, [uid]);
    return jsonRes({ ok: true, uid, name: (names[uid] || {}).name || "", member: !!(names[uid] || {}).member, messages: rows.map(msgView) });
  }
  if (action === "notices") {
    const rows = (await env.DB.prepare("SELECT id, body, created_at FROM club_notices WHERE club_id = ? ORDER BY created_at DESC LIMIT ?").bind(clubId, NOTICES_KEEP).all()).results || [];
    return jsonRes({ ok: true, notices: rows.map(r => ({ id: r.id, body: r.body, at: r.created_at })) });
  }
  if (action === "notice") {
    const text = cleanMsg(body.text, NOTICE_MAX);
    if (!text) return jsonRes({ ok: false, code: "EMPTY", error: "Write the notice" }, 400);
    if (!(await allowPerDay(env, "ntc:" + clubId, 30, now))) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many notices today" }, 429);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO club_notices (id, club_id, body, author_uid, created_at) VALUES (?, ?, ?, ?, ?)").bind(newPublicToken(), clubId, text, who.uid, now),
      env.DB.prepare(`DELETE FROM club_notices WHERE club_id = ? AND id NOT IN (SELECT id FROM club_notices WHERE club_id = ? ORDER BY created_at DESC LIMIT ?)`).bind(clubId, clubId, NOTICES_KEEP)
    ]);
    await pushSafe(async () => {
      const rows = (await env.DB.prepare(
        "SELECT DISTINCT p.account_uid AS uid FROM club_player_links l JOIN players p ON p.gid = l.gid WHERE l.club_id = ? AND p.account_uid IS NOT NULL AND p.account_uid != ? LIMIT 200"
      ).bind(clubId, who.uid).all()).results || [];
      if (rows.length) await pushNotify(env, rows.map(r => r.uid), "msg_club", { club: await clubNameOf(env, clubId), tag: clubId }, now);
    });
    return handleClubMsg(env, clubId, who, role, { action: "notices" }, now);
  }
  if (action === "notice-del") {
    await env.DB.prepare("DELETE FROM club_notices WHERE club_id = ? AND id = ?").bind(clubId, String(body.id || "")).run();
    return handleClubMsg(env, clubId, who, role, { action: "notices" }, now);
  }
  return jsonRes({ ok: false, error: "Unknown action" }, 400);
}

/** Các CLB của tài khoản: CLB đã nối + CLB đang chờ duyệt + CLB đã có tin nhắn. */
async function playerClubIds(env, uid) {
  const linked = (await env.DB.prepare(
    "SELECT DISTINCT l.club_id FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE p.account_uid = ? LIMIT 20"
  ).bind(uid).all()).results || [];
  const other = (await env.DB.prepare(
    `SELECT club_id FROM join_requests WHERE uid = ? AND status = 'pending'
     UNION SELECT DISTINCT club_id FROM club_messages WHERE uid = ? LIMIT 20`
  ).bind(uid, uid).all()).results || [];
  return { linked: linked.map(r => r.club_id), other: other.map(r => r.club_id).filter(c => !linked.some(l => l.club_id === c)) };
}

async function handlePlayerMsg(env, uid, body, now) {
  const action = String(body.action || "list");
  const mine = await playerClubIds(env, uid);
  if (action === "list") {
    const ids = mine.linked.concat(mine.other).slice(0, 20);
    if (!ids.length) return jsonRes({ ok: true, clubs: [] });
    // Gom truy vấn theo danh sách CLB (gói miễn phí: tối đa 50 truy vấn mỗi lần gọi)
    const q = ids.map(() => "?").join(",");
    const clubs = (await env.DB.prepare(`SELECT club_id, club_name FROM clubs WHERE club_id IN (${q})`).bind(...ids).all()).results || [];
    const memberIds = ids.filter(c => mine.linked.includes(c));
    const notices = memberIds.length ? ((await env.DB.prepare(
      `SELECT * FROM (SELECT id, club_id, body, created_at, ROW_NUMBER() OVER (PARTITION BY club_id ORDER BY created_at DESC) AS rn
       FROM club_notices WHERE club_id IN (${memberIds.map(() => "?").join(",")})) WHERE rn <= 10 ORDER BY created_at DESC`
    ).bind(...memberIds).all()).results || []) : [];
    const msgs = (await env.DB.prepare(
      `SELECT * FROM (SELECT *, ROW_NUMBER() OVER (PARTITION BY club_id ORDER BY created_at DESC) AS rn
       FROM club_messages WHERE uid = ? AND club_id IN (${q})) WHERE rn <= 50 ORDER BY created_at`
    ).bind(uid, ...ids).all()).results || [];
    const staff = new Set(((await env.DB.prepare(`SELECT DISTINCT club_id FROM club_members WHERE club_id IN (${q})`).bind(...ids).all()).results || []).map(r => r.club_id));
    const names = Object.fromEntries(clubs.map(c => [c.club_id, c.club_name]));
    const out = ids.filter(cid => cid in names).map(cid => {
      const mm = msgs.filter(m => m.club_id === cid);
      return {
        clubId: cid, clubName: names[cid] || cid, member: mine.linked.includes(cid), canMessage: staff.has(cid),
        notices: notices.filter(n => n.club_id === cid).map(n => ({ id: n.id, body: n.body, at: n.created_at })),
        messages: mm.map(msgView), unread: mm.filter(m => m.from_club === 1 && !m.read_at).length
      };
    });
    return jsonRes({ ok: true, clubs: out });
  }
  const cid = String(body.clubId || "");
  if (!mine.linked.includes(cid) && !mine.other.includes(cid)) return jsonRes({ ok: false, code: "NOT_MEMBER", error: "You are not linked to this club" }, 403);
  if (action === "read") {
    await env.DB.prepare("UPDATE club_messages SET read_at = ? WHERE club_id = ? AND uid = ? AND from_club = 1 AND read_at IS NULL").bind(now, cid, uid).run();
    return jsonRes({ ok: true });
  }
  if (action !== "send") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  const text = cleanMsg(body.text, MSG_MAX);
  if (!text) return jsonRes({ ok: false, code: "EMPTY", error: "Write a message" }, 400);
  const staff = await env.DB.prepare("SELECT 1 AS x FROM club_members WHERE club_id = ? LIMIT 1").bind(cid).first();
  if (!staff) return jsonRes({ ok: false, code: "NO_STAFF", error: "This club has no owner yet to read messages" }, 409);
  if (!(await allowPerDay(env, "msg:" + uid, 30, now))) return jsonRes({ ok: false, code: "TOO_MANY", error: "Too many messages today" }, 429);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO club_messages (id, club_id, uid, from_club, author_uid, body, created_at) VALUES (?, ?, ?, 0, ?, ?, ?)").bind(newPublicToken(), cid, uid, uid, text, now),
    env.DB.prepare("DELETE FROM club_messages WHERE created_at < ?").bind(now - MSG_KEEP_DAYS * 86400000)
  ]);
  await pushSafe(async () => {
    const staff = (await staffUids(env, cid, false)).filter(u => u !== uid);
    if (!staff.length) return;
    const nm = (await memberNames(env, cid, [uid]))[uid] || {};
    await pushNotify(env, staff, "msg_member", { club: await clubNameOf(env, cid), name: nm.name || "", tag: uid.slice(0, 12) }, now);
  });
  return jsonRes({ ok: true });
}

/* ---------- Tiền buổi: gửi cho thành viên, VietQR (khối do Gemini viết theo hợp đồng G8, Claude soát và kiểm thử) ---------- */
/**
 * BadminPass — Khối xử lý máy chủ tính năng "Gửi tiền buổi đánh cho thành viên"
 * Dán trực tiếp vào worker.js (Cloudflare Workers + D1 SQLite, ES2018, không dùng export default).
 *
 * Phụ thuộc có sẵn từ worker.js:
 *   - jsonRes(obj, status = 200) -> Response JSON
 *   - newPublicToken() -> chuỗi ngẫu nhiên 24 ký tự [A-Za-z0-9_-]
 *   - cleanText(v, max) -> chuỗi đã bỏ ký tự điều khiển, gộp khoảng trắng, cắt max
 *   - allowPerDay(env, key, max, now) -> Promise<boolean>
 *
 * ============================================================================
 * HỢP ĐỒNG API (cho kiểm thử tự động)
 * ============================================================================
 *
 * Quy ước chung:
 *   - Tiền luôn là số nguyên đồng (VND): Number.isInteger(x) && x >= 0 && x <= 10000000.
 *     Sai -> 400 { ok: false, code: "BAD_AMOUNT" }.
 *   - Trạng thái khoản (bill_items.status):
 *     "due" | "reported" | "paid" | "waived" | "cancelled"
 *   - Chuyển trạng thái hợp lệ:
 *     + CLB (owner/operator):
 *         due | reported -> paid (bắt buộc method: "bank" | "cash")
 *         due | reported -> waived
 *         due | reported -> cancelled
 *         paid | waived  -> due (hoàn tác, bắt buộc reason không rỗng)
 *     + VĐV / khách (report):
 *         due -> reported
 *     + Mọi chuyển trạng thái khác -> 409 { ok: false, code: "BAD_STATE" }.
 *   - Sửa số tiền (action "amount"):
 *     + Chỉ khi status là "due" hoặc "reported" (nếu "reported" thì quay về "due", xóa reportedAt).
 *     + Nếu "paid" hoặc "waived" -> 409 { ok: false, code: "LOCKED" }.
 *     + Nếu "cancelled" -> 409 { ok: false, code: "BAD_STATE" }.
 *   - Tổng trong billView.totals (không tính khoản "cancelled"; khoản "waived" không tính vào công nợ):
 *     {
 *       total: collected + pending,
 *       collected: tổng amount của khoản status === "paid",
 *       pending: tổng amount của khoản status === "due" || "reported",
 *       people: số khoản status trong ["due", "reported", "paid"],
 *       paidPeople: số khoản status === "paid"
 *     }
 *   - Cấu trúc billItem:
 *     { id, playerId, name, guest: boolean, amount, code, payToken, status, method, reportedAt, paidAt }
 *   - Cấu trúc billView:
 *     { id, day, ses, note, items: billItem[], totals }
 *
 * ----------------------------------------------------------------------------
 * 1) handleClubBank(env, clubId, role, uid, body, now)
 * ----------------------------------------------------------------------------
 * - action: "get" (role: "owner" | "operator", khác -> 403 FORBIDDEN)
 *   Req:  { action: "get" }
 *   Res:  200 { ok: true, bank: { bin, accountNo, accountName } | null }
 *
 * - action: "set" (chỉ role: "owner", khác -> 403 NOT_OWNER)
 *   Req:  { action: "set", bin: "970436", accountNo: "0011001932418", accountName: "NGUYEN VAN A" }
 *   Res:  200 { ok: true, bank: { bin, accountNo, accountName } }
 *   Err:  403 NOT_OWNER
 *         400 BAD_BIN          (bin không đúng 6 chữ số)
 *         400 BAD_ACCOUNT      (accountNo không khớp /^[0-9A-Z]{4,19}$/)
 *         400 BAD_ACCOUNT_NAME (accountName không khớp /^[A-Z0-9 ]{2,50}$/ sau trim)
 *         400 BAD_ACTION
 *
 * ----------------------------------------------------------------------------
 * 2) handleClubBills(env, clubId, role, uid, body, now)
 *    (role: "owner" | "operator", khác -> 403 FORBIDDEN)
 * ----------------------------------------------------------------------------
 * - action: "send"
 *   Req:  {
 *           action: "send",
 *           day: "YYYY-MM-DD",
 *           ses: "" (tùy chọn),
 *           note: "..." (tùy chọn),
 *           items: [{ playerId, name, amount, guest }]  // 1..120 khoản
 *         }
 *   Res:  200 { ok: true, bill: billView, locked: string[] }
 *         (locked = danh sách playerId đã ở trạng thái paid/waived nên giữ nguyên)
 *   Err:  400 BAD_DAY | BAD_ITEMS | TOO_MANY_ITEMS | DUPLICATE_PLAYER | BAD_AMOUNT
 *         500 CODE_COLLISION (rất hiếm, sau 5 lần thử lại trùng code)
 *
 * - action: "list"
 *   Req:  { action: "list", day?: "YYYY-MM-DD" }
 *   Res:  200 { ok: true, bills: billView[] }  // tối đa 20 bill gần nhất (hoặc trong ngày)
 *   Err:  400 BAD_DAY
 *
 * - action: "mark"
 *   Req:  { action: "mark", itemId, status: "paid"|"waived"|"cancelled"|"due", method?: "bank"|"cash", reason?: "..." }
 *   Res:  200 { ok: true, item: billItem }
 *   Err:  400 BAD_ITEM | BAD_STATUS | BAD_METHOD | REASON_REQUIRED
 *         404 NOT_FOUND
 *         409 BAD_STATE
 *
 * - action: "amount"
 *   Req:  { action: "amount", itemId, amount, reason?: "..." }
 *   Res:  200 { ok: true, item: billItem }
 *   Err:  400 BAD_ITEM | BAD_AMOUNT
 *         404 NOT_FOUND
 *         409 LOCKED | BAD_STATE
 *
 * ----------------------------------------------------------------------------
 * 3) handlePlayerBills(env, uid, body, now)
 * ----------------------------------------------------------------------------
 * - action: "list"
 *   Req:  { action: "list" }
 *   Res:  200 {
 *           ok: true,
 *           items: [{
 *             id, billId, clubId, clubName, day, ses, name, amount,
 *             status, code, payToken, method, reportedAt, paidAt,
 *             bank: { bin, accountNo, accountName } | null
 *           }]
 *         } // tối đa 30 khoản gần nhất, bỏ "cancelled"
 *
 * - action: "report"
 *   Req:  { action: "report", itemId }
 *   Res:  200 { ok: true, itemId, status: "reported", reportedAt }
 *   Err:  400 BAD_ITEM
 *         404 NOT_FOUND (không tồn tại hoặc không thuộc VĐV uid)
 *         409 BAD_STATE (không ở trạng thái "due")
 *         429 TOO_MANY  (vượt 50 lần/ngày: allowPerDay("billrep:" + uid, 50))
 *
 * ----------------------------------------------------------------------------
 * 4) handlePublicBill(env, body, now)   (không cần đăng nhập, link pay.html#payToken)
 * ----------------------------------------------------------------------------
 * - action: "get"
 *   Req:  { action: "get", token }
 *   Res:  200 {
 *           ok: true,
 *           item: { name, clubName, day, amount, status, code },
 *           bank: { bin, accountNo, accountName } | null
 *         } // KHÔNG trả playerId, clubId, billId hay các khoản khác
 *   Err:  404 NOT_FOUND
 *
 * - action: "report"
 *   Req:  { action: "report", token }
 *   Res:  200 { ok: true, status: "reported", reportedAt }
 *   Err:  404 NOT_FOUND
 *         409 BAD_STATE (không ở trạng thái "due")
 *         429 TOO_MANY  (vượt 5 lần/ngày: allowPerDay("billpub:" + token, 5))
 * ============================================================================
 */

const BILL_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS club_bank (club_id TEXT PRIMARY KEY, bin TEXT NOT NULL, account_no TEXT NOT NULL, account_name TEXT NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS session_bills (id TEXT PRIMARY KEY, club_id TEXT NOT NULL, day TEXT NOT NULL, ses TEXT NOT NULL DEFAULT \'\', note TEXT, created_at INTEGER NOT NULL, created_by TEXT, updated_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_session_bills_club_day_ses ON session_bills (club_id, day, ses)',
  'CREATE TABLE IF NOT EXISTS bill_items (id TEXT PRIMARY KEY, bill_id TEXT NOT NULL, club_id TEXT NOT NULL, player_id TEXT NOT NULL, name TEXT NOT NULL, guest INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL, code TEXT NOT NULL, pay_token TEXT NOT NULL, status TEXT NOT NULL, method TEXT, reported_at INTEGER, paid_at INTEGER, paid_by TEXT, updated_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_bill_items_bill_player ON bill_items (bill_id, player_id)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_bill_items_code ON bill_items (code)',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_bill_items_pay_token ON bill_items (pay_token)',
  'CREATE INDEX IF NOT EXISTS idx_bill_items_club_player ON bill_items (club_id, player_id)',
  'CREATE TABLE IF NOT EXISTS bill_log (id TEXT PRIMARY KEY, club_id TEXT NOT NULL, item_id TEXT NOT NULL, at INTEGER NOT NULL, by_uid TEXT, action TEXT NOT NULL, old_value TEXT, new_value TEXT, reason TEXT) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_bill_log_item_at ON bill_log (item_id, at)'
];

/* ------------------------------ Hằng & tiện ích nội bộ ------------------------------ */

const BILL_MAX_AMOUNT = 10000000;
const BILL_MAX_ITEMS = 120;
const BILL_CODE_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
const BILL_STATUS_SET = new Set(['due', 'reported', 'paid', 'waived', 'cancelled']);
const BILL_METHOD_SET = new Set(['bank', 'cash']);
const BILL_BIN_RE = /^\d{6}$/;
const BILL_ACCOUNT_RE = /^[0-9A-Z]{4,19}$/;
const BILL_ACCOUNT_NAME_RE = /^[A-Z0-9 ]{2,50}$/;
const BILL_TOKEN_RE = /^[A-Za-z0-9_-]{24}$/;

// Kích thước lô truy vấn đảm bảo mỗi câu SQL <= 100 tham số bind và tổng <= 40 câu/lần gọi:
// - Insert bill_items: 3 tham số chung + 8 tham số/dòng -> 12 dòng = 99 tham số (120 dòng = 10 câu)
// - Update bill_items: 2 tham số chung + 6 tham số/dòng -> 16 dòng = 98 tham số (120 dòng = 8 câu)
// - Insert bill_log:   3 tham số chung + 6 tham số/dòng -> 16 dòng = 99 tham số (240 dòng = 15 câu)
const BILL_INSERT_CHUNK = 12;
const BILL_UPDATE_CHUNK = 16;
const BILL_LOG_CHUNK = 16;

function billNow(now) {
  return (typeof now === 'number' && Number.isInteger(now) && now > 0) ? now : Date.now();
}

function billIsValidAmount(x) {
  return typeof x === 'number' && Number.isInteger(x) && x >= 0 && x <= BILL_MAX_AMOUNT;
}

function billIsValidDay(day) {
  if (typeof day !== 'string') return false;
  const m = day.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

/**
 * Sinh mã 6 ký tự [A-Z0-9] ngẫu nhiên (loại bỏ sai lệch modulo bằng lấy mẫu từ chối < 252).
 */
function billGenCode6(avoidSet) {
  for (let attempt = 0; attempt < 20; attempt++) {
    let out = '';
    while (out.length < 6) {
      const buf = new Uint8Array(12);
      crypto.getRandomValues(buf);
      for (let i = 0; i < buf.length && out.length < 6; i++) {
        if (buf[i] < 252) {
          out += BILL_CODE_ALPHABET[buf[i] % 36];
        }
      }
    }
    if (!avoidSet || !avoidSet.has(out)) {
      if (avoidSet) avoidSet.add(out);
      return out;
    }
  }
  return outCodeFallback(avoidSet);
}

function outCodeFallback(avoidSet) {
  const buf = new Uint8Array(6);
  crypto.getRandomValues(buf);
  let s = '';
  for (let i = 0; i < 6; i++) s += BILL_CODE_ALPHABET[buf[i] % 36];
  if (avoidSet) avoidSet.add(s);
  return s;
}

function billIsUniqueErr(err, colPattern) {
  const msg = String((err && err.message) || err || '');
  if (!/UNIQUE/i.test(msg)) return false;
  return colPattern ? colPattern.test(msg) : true;
}

function billFormatItem(r) {
  return {
    id: r.id,
    playerId: r.player_id,
    name: r.name,
    guest: Boolean(r.guest),
    amount: r.amount,
    code: r.code,
    payToken: r.pay_token,
    status: r.status,
    method: r.method || null,
    reportedAt: r.reported_at || null,
    paidAt: r.paid_at || null
  };
}

function billCalcTotals(items) {
  let collected = 0;
  let pending = 0;
  let people = 0;
  let paidPeople = 0;

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.status === 'paid') {
      collected += it.amount;
      people++;
      paidPeople++;
    } else if (it.status === 'due' || it.status === 'reported') {
      pending += it.amount;
      people++;
    }
    // status === 'waived' hoặc 'cancelled' không cộng vào công nợ
  }

  return {
    total: collected + pending,
    collected: collected,
    pending: pending,
    people: people,
    paidPeople: paidPeople
  };
}

function billFormatView(billRow, itemRows) {
  const items = itemRows.map(billFormatItem);
  return {
    id: billRow.id,
    day: billRow.day,
    ses: billRow.ses || '',
    note: billRow.note || '',
    items: items,
    totals: billCalcTotals(items)
  };
}

/**
 * Tạo mảng câu lệnh INSERT bill_items theo lô (tối đa 99 tham số/câu).
 */
function billInsertItemsStmts(db, billId, clubId, ts, rows) {
  const stmts = [];
  for (let i = 0; i < rows.length; i += BILL_INSERT_CHUNK) {
    const chunk = rows.slice(i, i + BILL_INSERT_CHUNK);
    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
    const sql =
      'WITH c(bill_id, club_id, updated_at) AS (SELECT ?, ?, ?), ' +
      'v(id, player_id, name, guest, amount, code, pay_token, status) AS (VALUES ' + placeholders + ') ' +
      'INSERT INTO bill_items (id, bill_id, club_id, player_id, name, guest, amount, code, pay_token, status, updated_at) ' +
      'SELECT v.id, c.bill_id, c.club_id, v.player_id, v.name, v.guest, v.amount, v.code, v.pay_token, v.status, c.updated_at ' +
      'FROM v CROSS JOIN c';
    const params = [billId, clubId, ts];
    for (let j = 0; j < chunk.length; j++) {
      const r = chunk[j];
      params.push(r.id, r.playerId, r.name, r.guest, r.amount, r.code, r.payToken, r.status);
    }
    stmts.push(db.prepare(sql).bind.apply(db.prepare(sql), params));
  }
  return stmts;
}

/**
 * Tạo mảng câu lệnh UPDATE bill_items theo lô (tối đa 98 tham số/câu).
 */
function billUpdateItemsStmts(db, clubId, ts, rows) {
  const stmts = [];
  for (let i = 0; i < rows.length; i += BILL_UPDATE_CHUNK) {
    const chunk = rows.slice(i, i + BILL_UPDATE_CHUNK);
    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
    const sql =
      'WITH v(id, name, guest, amount, status, reported_at) AS (VALUES ' + placeholders + ') ' +
      'UPDATE bill_items SET ' +
      'name = (SELECT v.name FROM v WHERE v.id = bill_items.id), ' +
      'guest = (SELECT v.guest FROM v WHERE v.id = bill_items.id), ' +
      'amount = (SELECT v.amount FROM v WHERE v.id = bill_items.id), ' +
      'status = (SELECT v.status FROM v WHERE v.id = bill_items.id), ' +
      'reported_at = (SELECT v.reported_at FROM v WHERE v.id = bill_items.id), ' +
      'updated_at = ? ' +
      'WHERE club_id = ? AND id IN (SELECT id FROM v)';
    const params = [];
    for (let j = 0; j < chunk.length; j++) {
      const r = chunk[j];
      params.push(r.id, r.name, r.guest, r.amount, r.status, r.reportedAt);
    }
    params.push(ts, clubId);
    const prep = db.prepare(sql);
    stmts.push(prep.bind.apply(prep, params));
  }
  return stmts;
}

/**
 * Tạo mảng câu lệnh INSERT bill_log theo lô (tối đa 99 tham số/câu).
 */
function billInsertLogsStmts(db, clubId, ts, byUid, logs) {
  const stmts = [];
  for (let i = 0; i < logs.length; i += BILL_LOG_CHUNK) {
    const chunk = logs.slice(i, i + BILL_LOG_CHUNK);
    const placeholders = chunk.map(() => '(?, ?, ?, ?, ?, ?)').join(', ');
    const sql =
      'WITH c(club_id, at, by_uid) AS (SELECT ?, ?, ?), ' +
      'v(id, item_id, action, old_value, new_value, reason) AS (VALUES ' + placeholders + ') ' +
      'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
      'SELECT v.id, c.club_id, v.item_id, c.at, c.by_uid, v.action, v.old_value, v.new_value, v.reason ' +
      'FROM v CROSS JOIN c';
    const params = [clubId, ts, byUid || null];
    for (let j = 0; j < chunk.length; j++) {
      const l = chunk[j];
      params.push(l.id, l.itemId, l.action, l.oldValue, l.newValue, l.reason);
    }
    const prep = db.prepare(sql);
    stmts.push(prep.bind.apply(prep, params));
  }
  return stmts;
}

function billSafeBind(db, sql, params) {
  const prep = db.prepare(sql);
  return prep.bind.apply(prep, params);
}

/* ============================================================================
 * 1) handleClubBank(env, clubId, role, uid, body, now)
 * ============================================================================ */
async function handleClubBank(env, clubId, role, uid, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = billNow(now);

  if (action === 'get') {
    if (role !== 'owner' && role !== 'operator') {
      return jsonRes({ ok: false, code: 'FORBIDDEN' }, 403);
    }
    const row = await env.DB.prepare(
      'SELECT bin, account_no, account_name FROM club_bank WHERE club_id = ?'
    ).bind(clubId).first();
    return jsonRes({
      ok: true,
      bank: row ? { bin: row.bin, accountNo: row.account_no, accountName: row.account_name } : null
    });
  }

  if (action === 'set') {
    if (role !== 'owner') {
      return jsonRes({ ok: false, code: 'NOT_OWNER' }, 403);
    }
    const bin = typeof b.bin === 'string' ? b.bin.trim() : '';
    if (!BILL_BIN_RE.test(bin)) {
      return jsonRes({ ok: false, code: 'BAD_BIN' }, 400);
    }
    const accountNo = typeof b.accountNo === 'string' ? b.accountNo.trim() : '';
    if (!BILL_ACCOUNT_RE.test(accountNo)) {
      return jsonRes({ ok: false, code: 'BAD_ACCOUNT' }, 400);
    }
    const accountName = typeof b.accountName === 'string' ? b.accountName.trim() : '';
    if (!BILL_ACCOUNT_NAME_RE.test(accountName)) {
      return jsonRes({ ok: false, code: 'BAD_ACCOUNT_NAME' }, 400);
    }

    await env.DB.prepare(
      'INSERT INTO club_bank (club_id, bin, account_no, account_name, updated_at, updated_by) ' +
      'VALUES (?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(club_id) DO UPDATE SET ' +
      'bin = excluded.bin, account_no = excluded.account_no, account_name = excluded.account_name, ' +
      'updated_at = excluded.updated_at, updated_by = excluded.updated_by'
    ).bind(clubId, bin, accountNo, accountName, ts, uid || null).run();

    return jsonRes({
      ok: true,
      bank: { bin: bin, accountNo: accountNo, accountName: accountName }
    });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 2) handleClubBills(env, clubId, role, uid, body, now)
 * ============================================================================ */
/* Giữ dung lượng D1 (gói miễn phí 500MB): buổi đã thu xong giữ 180 ngày, buổi còn khoản chưa thu giữ 365 ngày.
 * Chạy khi CLB gửi tiền buổi mới; mỗi lần xoá tối đa 20 buổi cũ (kèm khoản + nhật ký) để không vượt giới hạn truy vấn. */
const BILL_KEEP_SETTLED_DAYS = 180;
const BILL_KEEP_ANY_DAYS = 365;
async function billPrune(env, clubId, now) {
  const cutSettled = dateKeyDaysAgo(BILL_KEEP_SETTLED_DAYS), cutAny = dateKeyDaysAgo(BILL_KEEP_ANY_DAYS);
  const old = await env.DB.prepare(
    "SELECT id FROM session_bills WHERE club_id = ? AND day < ? AND (day < ? OR NOT EXISTS " +
    "(SELECT 1 FROM bill_items bi WHERE bi.bill_id = session_bills.id AND bi.status IN ('due', 'reported'))) LIMIT 20"
  ).bind(clubId, cutSettled, cutAny).all();
  const ids = ((old && old.results) || []).map(r => r.id);
  if (!ids.length) return 0;
  const ph = ids.map(() => "?").join(", ");
  await env.DB.batch([
    billSafeBind(env.DB, "DELETE FROM bill_log WHERE item_id IN (SELECT id FROM bill_items WHERE bill_id IN (" + ph + "))", ids),
    billSafeBind(env.DB, "DELETE FROM bill_items WHERE bill_id IN (" + ph + ")", ids),
    billSafeBind(env.DB, "DELETE FROM session_bills WHERE club_id = ? AND id IN (" + ph + ")", [clubId].concat(ids))
  ]);
  return ids.length;
}

async function handleClubBills(env, clubId, role, uid, body, now) {
  if (role !== 'owner' && role !== 'operator') {
    return jsonRes({ ok: false, code: 'FORBIDDEN' }, 403);
  }
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = billNow(now);

  if (action === 'send') {
    await billPrune(env, clubId, ts);
    return billClubSend(env, clubId, uid, b, ts);
  }
  if (action === 'list') {
    return billClubList(env, clubId, b);
  }
  if (action === 'mark') {
    return billClubMark(env, clubId, uid, b, ts);
  }
  if (action === 'amount') {
    return billClubAmount(env, clubId, uid, b, ts);
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

async function billClubSend(env, clubId, uid, b, ts) {
  const day = typeof b.day === 'string' ? b.day.trim() : '';
  if (!billIsValidDay(day)) {
    return jsonRes({ ok: false, code: 'BAD_DAY' }, 400);
  }
  const ses = cleanText(b.ses == null ? '' : b.ses, 40);
  const hasNote = Object.prototype.hasOwnProperty.call(b, 'note');
  const cleanNote = hasNote ? (cleanText(b.note == null ? '' : b.note, 300) || null) : null;

  if (!Array.isArray(b.items) || b.items.length === 0) {
    return jsonRes({ ok: false, code: 'BAD_ITEMS' }, 400);
  }
  if (b.items.length > BILL_MAX_ITEMS) {
    return jsonRes({ ok: false, code: 'TOO_MANY_ITEMS' }, 400);
  }

  // Kiểm tra từng khoản trước khi đụng tới D1
  const normalizedItems = [];
  const seenPlayers = new Set();
  for (let i = 0; i < b.items.length; i++) {
    const raw = b.items[i];
    if (!raw || typeof raw !== 'object') {
      return jsonRes({ ok: false, code: 'BAD_ITEMS' }, 400);
    }
    const playerId = cleanText(raw.playerId == null ? '' : raw.playerId, 80);
    const name = cleanText(raw.name == null ? '' : raw.name, 80);
    if (!playerId || !name) {
      return jsonRes({ ok: false, code: 'BAD_ITEMS' }, 400);
    }
    if (seenPlayers.has(playerId)) {
      return jsonRes({ ok: false, code: 'DUPLICATE_PLAYER' }, 400);
    }
    if (!billIsValidAmount(raw.amount)) {
      return jsonRes({ ok: false, code: 'BAD_AMOUNT' }, 400);
    }
    seenPlayers.add(playerId);
    normalizedItems.push({
      playerId: playerId,
      name: name,
      amount: raw.amount,
      guest: raw.guest ? 1 : 0
    });
  }

  // Thử tối đa 5 lần trong trường hợp hiếm gặp trùng UNIQUE(code) hoặc race tạo bill cùng lúc
  for (let attempt = 0; attempt < 5; attempt++) {
    let billRow = await env.DB.prepare(
      'SELECT id, club_id, day, ses, note, created_at, created_by, updated_at ' +
      'FROM session_bills WHERE club_id = ? AND day = ? AND ses = ?'
    ).bind(clubId, day, ses).first();

    const isNewBill = !billRow;
    let existingRows = [];
    if (!isNewBill) {
      const resEx = await env.DB.prepare(
        'SELECT id, bill_id, club_id, player_id, name, guest, amount, code, pay_token, status, method, reported_at, paid_at, paid_by, updated_at ' +
        'FROM bill_items WHERE bill_id = ?'
      ).bind(billRow.id).all();
      existingRows = (resEx && resEx.results) ? resEx.results : [];
    }

    const billId = isNewBill ? newPublicToken() : billRow.id;
    const effectiveNote = isNewBill ? cleanNote : (hasNote ? cleanNote : billRow.note);

    const existingByPlayer = Object.create(null);
    const usedCodes = new Set();
    for (let i = 0; i < existingRows.length; i++) {
      existingByPlayer[existingRows[i].player_id] = existingRows[i];
      usedCodes.add(existingRows[i].code);
    }

    const toInsert = [];
    const toUpdate = [];
    const logs = [];
    const locked = [];

    for (let i = 0; i < normalizedItems.length; i++) {
      const it = normalizedItems[i];
      const ex = existingByPlayer[it.playerId];

      if (!ex) {
        const initStatus = it.amount === 0 ? 'waived' : 'due';
        const itemId = newPublicToken();
        toInsert.push({
          id: itemId,
          playerId: it.playerId,
          name: it.name,
          guest: it.guest,
          amount: it.amount,
          code: billGenCode6(usedCodes),
          payToken: newPublicToken(),
          status: initStatus
        });
        logs.push({
          id: newPublicToken(),
          itemId: itemId,
          action: 'create',
          oldValue: null,
          newValue: initStatus + ':' + String(it.amount),
          reason: null
        });
      } else if (ex.status === 'paid' || ex.status === 'waived') {
        // Khoản đã nộp hoặc đã miễn: giữ nguyên, trả về trong danh sách locked
        locked.push(it.playerId);
      } else {
        // Khoản chưa paid/waived (due, reported, cancelled): cập nhật amount/name/guest
        let nextStatus = ex.status;
        let nextReportedAt = ex.reported_at || null;
        if (it.amount === 0) {
          nextStatus = 'waived';
          nextReportedAt = null;
        } else if (ex.status === 'cancelled') {
          nextStatus = 'due';
          nextReportedAt = null;
        } else if (ex.status === 'reported' && ex.amount !== it.amount) {
          // Đổi số tiền trên khoản đã báo chuyển -> quay về due
          nextStatus = 'due';
          nextReportedAt = null;
        }

        const amountChanged = ex.amount !== it.amount;
        const statusChanged = ex.status !== nextStatus;
        const metaChanged = ex.name !== it.name || Number(ex.guest) !== it.guest;

        if (amountChanged || statusChanged || metaChanged) {
          toUpdate.push({
            id: ex.id,
            name: it.name,
            guest: it.guest,
            amount: it.amount,
            status: nextStatus,
            reportedAt: nextReportedAt
          });
          if (amountChanged) {
            logs.push({
              id: newPublicToken(),
              itemId: ex.id,
              action: 'amount',
              oldValue: String(ex.amount),
              newValue: String(it.amount),
              reason: null
            });
          }
          if (statusChanged) {
            logs.push({
              id: newPublicToken(),
              itemId: ex.id,
              action: 'status',
              oldValue: ex.status,
              newValue: nextStatus,
              reason: null
            });
          }
        }
      }
    }

    const stmts = [];
    if (isNewBill) {
      stmts.push(
        env.DB.prepare(
          'INSERT INTO session_bills (id, club_id, day, ses, note, created_at, created_by, updated_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        ).bind(billId, clubId, day, ses, effectiveNote, ts, uid || null, ts)
      );
    } else if (toInsert.length > 0 || toUpdate.length > 0 || (hasNote && cleanNote !== billRow.note)) {
      stmts.push(
        env.DB.prepare(
          'UPDATE session_bills SET note = ?, updated_at = ? WHERE id = ? AND club_id = ?'
        ).bind(effectiveNote, ts, billId, clubId)
      );
    }

    if (toInsert.length > 0) {
      stmts.push.apply(stmts, billInsertItemsStmts(env.DB, billId, clubId, ts, toInsert));
    }
    if (toUpdate.length > 0) {
      stmts.push.apply(stmts, billUpdateItemsStmts(env.DB, clubId, ts, toUpdate));
    }
    if (logs.length > 0) {
      stmts.push.apply(stmts, billInsertLogsStmts(env.DB, clubId, ts, uid, logs));
    }

    try {
      if (stmts.length > 0) {
        await env.DB.batch(stmts);
      }
    } catch (err) {
      // Trùng code / pay_token hoặc trùng bill do 2 yêu cầu đồng thời -> thử lại
      if (attempt < 4 && (billIsUniqueErr(err, /code|pay_token/i) || (isNewBill && billIsUniqueErr(err, /session_bills/i)))) {
        continue;
      }
      if (billIsUniqueErr(err, /code|pay_token/i)) {
        return jsonRes({ ok: false, code: 'CODE_COLLISION' }, 500);
      }
      throw err;
    }

    const finalBill = isNewBill
      ? { id: billId, club_id: clubId, day: day, ses: ses, note: effectiveNote }
      : { id: billId, club_id: clubId, day: billRow.day, ses: billRow.ses, note: effectiveNote };

    const finalItemsRes = await env.DB.prepare(
      'SELECT id, bill_id, club_id, player_id, name, guest, amount, code, pay_token, status, method, reported_at, paid_at, paid_by, updated_at ' +
      'FROM bill_items WHERE bill_id = ? ORDER BY guest ASC, name ASC, id ASC'
    ).bind(billId).all();
    const finalItems = (finalItemsRes && finalItemsRes.results) ? finalItemsRes.results : [];

    // Thông báo cho người có khoản MỚI cần nộp (khoản sửa lại không báo lần nữa); mỗi người thấy đúng số tiền của mình
    const fresh = toInsert.filter(x => x.status === 'due');
    if (fresh.length) await pushSafe(async () => {
      const map = await uidsOfClubPlayers(env, clubId, finalBill.day, fresh.map(x => x.playerId));
      if (!map.size) return;
      const club = await clubNameOf(env, clubId);
      const entries = [];
      for (const x of fresh) for (const u of (map.get(x.playerId) || [])) entries.push({ uid: u, data: { club, amount: x.amount, day: finalBill.day, tag: x.id } });
      await pushQueue(env, entries, 'bill_new', ts);
    });
    return jsonRes({
      ok: true,
      bill: billFormatView(finalBill, finalItems),
      locked: locked
    });
  }

  return jsonRes({ ok: false, code: 'CODE_COLLISION' }, 500);
}

async function billClubList(env, clubId, b) {
  let billRows = [];
  if (b.day !== undefined && b.day !== null && b.day !== '') {
    const day = typeof b.day === 'string' ? b.day.trim() : '';
    if (!billIsValidDay(day)) {
      return jsonRes({ ok: false, code: 'BAD_DAY' }, 400);
    }
    const res = await env.DB.prepare(
      'SELECT id, club_id, day, ses, note, created_at, created_by, updated_at ' +
      'FROM session_bills WHERE club_id = ? AND day = ? ' +
      'ORDER BY created_at DESC, id DESC LIMIT 20'
    ).bind(clubId, day).all();
    billRows = (res && res.results) ? res.results : [];
  } else {
    const res = await env.DB.prepare(
      'SELECT id, club_id, day, ses, note, created_at, created_by, updated_at ' +
      'FROM session_bills WHERE club_id = ? ' +
      'ORDER BY day DESC, created_at DESC, id DESC LIMIT 20'
    ).bind(clubId).all();
    billRows = (res && res.results) ? res.results : [];
  }

  if (billRows.length === 0) {
    return jsonRes({ ok: true, bills: [] });
  }

  // Lấy toàn bộ khoản của <= 20 bill trong đúng 1 câu truy vấn (<= 20 tham số)
  const billIds = billRows.map((r) => r.id);
  const placeholders = billIds.map(() => '?').join(', ');
  const itemSql =
    'SELECT id, bill_id, club_id, player_id, name, guest, amount, code, pay_token, status, method, reported_at, paid_at, paid_by, updated_at ' +
    'FROM bill_items WHERE bill_id IN (' + placeholders + ') ' +
    'ORDER BY guest ASC, name ASC, id ASC';
  const itemRes = await billSafeBind(env.DB, itemSql, billIds).all();
  const allItems = (itemRes && itemRes.results) ? itemRes.results : [];

  const byBill = Object.create(null);
  for (let i = 0; i < allItems.length; i++) {
    const it = allItems[i];
    if (!byBill[it.bill_id]) byBill[it.bill_id] = [];
    byBill[it.bill_id].push(it);
  }

  const bills = billRows.map((br) => billFormatView(br, byBill[br.id] || []));
  return jsonRes({ ok: true, bills: bills });
}

async function billClubMark(env, clubId, uid, b, ts) {
  const itemId = cleanText(b.itemId == null ? '' : b.itemId, 80);
  if (!itemId) {
    return jsonRes({ ok: false, code: 'BAD_ITEM' }, 400);
  }
  const targetStatus = typeof b.status === 'string' ? b.status.trim() : '';
  if (!BILL_STATUS_SET.has(targetStatus)) {
    return jsonRes({ ok: false, code: 'BAD_STATUS' }, 400);
  }

  const row = await env.DB.prepare(
    'SELECT id, bill_id, club_id, player_id, name, guest, amount, code, pay_token, status, method, reported_at, paid_at, paid_by, updated_at ' +
    'FROM bill_items WHERE id = ? AND club_id = ?'
  ).bind(itemId, clubId).first();

  if (!row) {
    return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
  }

  const cur = row.status;
  const reason = cleanText(b.reason == null ? '' : b.reason, 200) || null;
  let nextMethod = null;
  let nextReportedAt = row.reported_at || null;
  let nextPaidAt = null;
  let nextPaidBy = null;
  let logNewValue = targetStatus;

  if (targetStatus === 'paid') {
    if (cur !== 'due' && cur !== 'reported') {
      return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
    }
    const method = typeof b.method === 'string' ? b.method.trim() : '';
    if (!BILL_METHOD_SET.has(method)) {
      return jsonRes({ ok: false, code: 'BAD_METHOD' }, 400);
    }
    nextMethod = method;
    nextPaidAt = ts;
    nextPaidBy = uid || null;
    logNewValue = 'paid:' + method;
  } else if (targetStatus === 'waived' || targetStatus === 'cancelled') {
    if (cur !== 'due' && cur !== 'reported') {
      return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
    }
    nextMethod = null;
    nextPaidAt = null;
    nextPaidBy = null;
  } else if (targetStatus === 'due') {
    if (cur !== 'paid' && cur !== 'waived') {
      return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
    }
    if (!reason) {
      return jsonRes({ ok: false, code: 'REASON_REQUIRED' }, 400);
    }
    nextMethod = null;
    nextReportedAt = null;
    nextPaidAt = null;
    nextPaidBy = null;
  } else {
    // CLB không chuyển sang "reported"
    return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
  }

  // Claude: ghi nhật ký NGAY sau câu UPDATE và chỉ khi nó thật sự đổi 1 dòng (2 máy bấm cùng lúc: chỉ 1 dòng nhật ký)
  const results = await env.DB.batch([
    env.DB.prepare(
      'UPDATE bill_items SET status = ?, method = ?, reported_at = ?, paid_at = ?, paid_by = ?, updated_at = ? ' +
      'WHERE id = ? AND club_id = ? AND status = ?'
    ).bind(targetStatus, nextMethod, nextReportedAt, nextPaidAt, nextPaidBy, ts, itemId, clubId, cur),
    env.DB.prepare(
      'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
      'SELECT ?, ?, ?, ?, ?, ?, ?, ?, ? WHERE changes() = 1'
    ).bind(newPublicToken(), clubId, itemId, ts, uid || null, 'mark', cur, logNewValue, reason),
    env.DB.prepare(
      'UPDATE session_bills SET updated_at = ? WHERE id = ? AND club_id = ?'
    ).bind(ts, row.bill_id, clubId)
  ]);

  if (!results[0] || !results[0].meta || results[0].meta.changes === 0) {
    return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
  }

  const updated = Object.assign({}, row, {
    status: targetStatus,
    method: nextMethod,
    reported_at: nextReportedAt,
    paid_at: nextPaidAt,
    paid_by: nextPaidBy,
    updated_at: ts
  });
  if (targetStatus === 'paid') await pushSafe(async () => {
    const bill = await env.DB.prepare('SELECT day FROM session_bills WHERE id = ?').bind(row.bill_id).first();
    const map = await uidsOfClubPlayers(env, clubId, bill && bill.day, [row.player_id]);
    const uids = map.get(row.player_id) || [];
    if (uids.length) await pushNotify(env, uids, 'bill_paid', { club: await clubNameOf(env, clubId), amount: row.amount, tag: row.id }, ts);
  });
  return jsonRes({ ok: true, item: billFormatItem(updated) });
}

async function billClubAmount(env, clubId, uid, b, ts) {
  const itemId = cleanText(b.itemId == null ? '' : b.itemId, 80);
  if (!itemId) {
    return jsonRes({ ok: false, code: 'BAD_ITEM' }, 400);
  }
  if (!billIsValidAmount(b.amount)) {
    return jsonRes({ ok: false, code: 'BAD_AMOUNT' }, 400);
  }
  const newAmount = b.amount;
  const reason = cleanText(b.reason == null ? '' : b.reason, 200) || null;

  const row = await env.DB.prepare(
    'SELECT id, bill_id, club_id, player_id, name, guest, amount, code, pay_token, status, method, reported_at, paid_at, paid_by, updated_at ' +
    'FROM bill_items WHERE id = ? AND club_id = ?'
  ).bind(itemId, clubId).first();

  if (!row) {
    return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
  }
  if (row.status === 'paid' || row.status === 'waived') {
    return jsonRes({ ok: false, code: 'LOCKED' }, 409);
  }
  if (row.status !== 'due' && row.status !== 'reported') {
    return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
  }

  const nextStatus = 'due';
  const nextReportedAt = null;
  const statusChanged = row.status !== nextStatus;
  const amountChanged = row.amount !== newAmount;

  if (!amountChanged && !statusChanged) {
    return jsonRes({ ok: true, item: billFormatItem(row) });
  }

  const stmts = [
    env.DB.prepare(
      'UPDATE bill_items SET amount = ?, status = ?, reported_at = ?, updated_at = ? ' +
      'WHERE id = ? AND club_id = ? AND status = ?'
    ).bind(newAmount, nextStatus, nextReportedAt, ts, itemId, clubId, row.status),
    env.DB.prepare(
      'UPDATE session_bills SET updated_at = ? WHERE id = ? AND club_id = ?'
    ).bind(ts, row.bill_id, clubId)
  ];

  if (amountChanged) {
    stmts.push(
      env.DB.prepare(
        'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(newPublicToken(), clubId, itemId, ts, uid || null, 'amount', String(row.amount), String(newAmount), reason)
    );
  }
  if (statusChanged) {
    stmts.push(
      env.DB.prepare(
        'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(newPublicToken(), clubId, itemId, ts, uid || null, 'status', row.status, nextStatus, reason)
    );
  }

  const results = await env.DB.batch(stmts);
  if (!results[0] || !results[0].meta || results[0].meta.changes === 0) {
    return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
  }

  const updated = Object.assign({}, row, {
    amount: newAmount,
    status: nextStatus,
    reported_at: nextReportedAt,
    updated_at: ts
  });
  return jsonRes({ ok: true, item: billFormatItem(updated) });
}

/* ============================================================================
 * 3) handlePlayerBills(env, uid, body, now)
 * ============================================================================ */
/* Khoản tiền của một tài khoản (2 tham số uid):
 * - VĐV đã nối tài khoản với tên trong CLB (club_player_links);
 * - Khách vào buổi bằng mã QR (club_visits): chỉ khoản của đúng ngày khách đến, đúng mã khách. */
const BILL_MINE_SQL =
  'SELECT bi.id FROM players p JOIN club_player_links l ON l.gid = p.gid ' +
  'JOIN bill_items bi ON bi.club_id = l.club_id AND bi.player_id = l.player_id WHERE p.account_uid = ? ' +
  'UNION SELECT bi.id FROM club_visits v JOIN session_bills sb ON sb.club_id = v.club_id AND sb.day = v.day ' +
  'JOIN bill_items bi ON bi.bill_id = sb.id AND bi.player_id = v.player_id WHERE v.uid = ?';

async function handlePlayerBills(env, uid, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = billNow(now);

  if (action === 'list') {
    const res = await env.DB.prepare(
      'SELECT bi.id, bi.bill_id, bi.club_id, bi.name, bi.amount, bi.status, bi.code, bi.pay_token, ' +
      'bi.method, bi.reported_at, bi.paid_at, sb.day, sb.ses, ' +
      'c.club_name, cb.bin AS bank_bin, cb.account_no AS bank_account_no, cb.account_name AS bank_account_name ' +
      'FROM (' + BILL_MINE_SQL + ') mine ' +
      'JOIN bill_items bi ON bi.id = mine.id ' +
      'JOIN session_bills sb ON sb.id = bi.bill_id ' +
      'LEFT JOIN clubs c ON c.club_id = bi.club_id ' +
      'LEFT JOIN club_bank cb ON cb.club_id = bi.club_id ' +
      'WHERE bi.status != \'cancelled\' ' +
      'ORDER BY sb.day DESC, bi.updated_at DESC, bi.id DESC ' +
      'LIMIT 30'
    ).bind(uid, uid).all();

    const rows = (res && res.results) ? res.results : [];
    const items = rows.map((r) => ({
      id: r.id,
      billId: r.bill_id,
      clubId: r.club_id,
      clubName: r.club_name || r.club_id,
      day: r.day,
      ses: r.ses || '',
      name: r.name,
      amount: r.amount,
      status: r.status,
      code: r.code,
      payToken: r.pay_token,
      method: r.method || null,
      reportedAt: r.reported_at || null,
      paidAt: r.paid_at || null,
      bank: r.bank_bin
        ? { bin: r.bank_bin, accountNo: r.bank_account_no, accountName: r.bank_account_name }
        : null
    }));

    return jsonRes({ ok: true, items: items });
  }

  if (action === 'report') {
    const itemId = cleanText(b.itemId == null ? '' : b.itemId, 80);
    if (!itemId) {
      return jsonRes({ ok: false, code: 'BAD_ITEM' }, 400);
    }

    const allowed = await allowPerDay(env, 'billrep:' + uid, 50, ts);
    if (!allowed) {
      return jsonRes({ ok: false, code: 'TOO_MANY' }, 429);
    }

    const row = await env.DB.prepare(
      'SELECT bi.id, bi.bill_id, bi.club_id, bi.status, bi.name, bi.amount ' +
      'FROM (' + BILL_MINE_SQL + ') mine ' +
      'JOIN bill_items bi ON bi.id = mine.id ' +
      'WHERE bi.id = ? ' +
      'LIMIT 1'
    ).bind(uid, uid, itemId).first();

    if (!row) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }
    if (row.status !== 'due') {
      return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
    }

    const results = await env.DB.batch([
      env.DB.prepare(
        'UPDATE bill_items SET status = \'reported\', reported_at = ?, updated_at = ? ' +
        'WHERE id = ? AND status = \'due\''
      ).bind(ts, ts, row.id),
      env.DB.prepare(
        'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
        'SELECT ?, ?, ?, ?, ?, \'report\', \'due\', \'reported\', NULL WHERE changes() = 1'
      ).bind(newPublicToken(), row.club_id, row.id, ts, uid)
    ]);

    if (!results[0] || !results[0].meta || results[0].meta.changes === 0) {
      return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
    }

    await pushSafe(async () => {
      const staff = (await staffUids(env, row.club_id, false)).filter(u => u !== uid);
      if (staff.length) await pushNotify(env, staff, 'bill_reported', { club: await clubNameOf(env, row.club_id), name: row.name, amount: row.amount, tag: row.id }, ts);
    });
    return jsonRes({ ok: true, itemId: row.id, status: 'reported', reportedAt: ts });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 4) handlePublicBill(env, body, now)
 * ============================================================================ */
async function handlePublicBill(env, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const token = typeof b.token === 'string' ? b.token.trim() : '';
  const ts = billNow(now);

  if (action !== 'get' && action !== 'report') {
    return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
  }
  if (!BILL_TOKEN_RE.test(token)) {
    return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
  }

  if (action === 'get') {
    const row = await env.DB.prepare(
      'SELECT bi.name, bi.amount, bi.status, bi.code, sb.day, c.club_name, ' +
      'cb.bin AS bank_bin, cb.account_no AS bank_account_no, cb.account_name AS bank_account_name ' +
      'FROM bill_items bi ' +
      'JOIN session_bills sb ON sb.id = bi.bill_id ' +
      'LEFT JOIN clubs c ON c.club_id = bi.club_id ' +
      'LEFT JOIN club_bank cb ON cb.club_id = bi.club_id ' +
      'WHERE bi.pay_token = ? ' +
      'LIMIT 1'
    ).bind(token).first();

    if (!row) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }

    // Chỉ trả đúng các trường công khai, tuyệt đối không lộ playerId / clubId / khoản khác
    return jsonRes({
      ok: true,
      item: {
        name: row.name,
        clubName: row.club_name || '',
        day: row.day,
        amount: row.amount,
        status: row.status,
        code: row.code
      },
      bank: row.bank_bin
        ? { bin: row.bank_bin, accountNo: row.bank_account_no, accountName: row.bank_account_name }
        : null
    });
  }

  // action === 'report'
  const allowed = await allowPerDay(env, 'billpub:' + token, 5, ts);
  if (!allowed) {
    return jsonRes({ ok: false, code: 'TOO_MANY' }, 429);
  }

  const row = await env.DB.prepare(
    'SELECT id, club_id, status, name, amount FROM bill_items WHERE pay_token = ? LIMIT 1'
  ).bind(token).first();

  if (!row) {
    return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
  }
  if (row.status !== 'due') {
    return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
  }

  const results = await env.DB.batch([
    env.DB.prepare(
      'UPDATE bill_items SET status = \'reported\', reported_at = ?, updated_at = ? ' +
      'WHERE id = ? AND status = \'due\''
    ).bind(ts, ts, row.id),
    env.DB.prepare(
      'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
      'SELECT ?, ?, ?, ?, NULL, \'public_report\', \'due\', \'reported\', NULL WHERE changes() = 1'
    ).bind(newPublicToken(), row.club_id, row.id, ts)
  ]);

  if (!results[0] || !results[0].meta || results[0].meta.changes === 0) {
    return jsonRes({ ok: false, code: 'BAD_STATE' }, 409);
  }

  await pushSafe(async () => {
    const staff = await staffUids(env, row.club_id, false);
    if (staff.length) await pushNotify(env, staff, 'bill_reported', { club: await clubNameOf(env, row.club_id), name: row.name, amount: row.amount, tag: row.id }, ts);
  });
  return jsonRes({ ok: true, status: 'reported', reportedAt: ts });
}

// Bảng của phần tiền buổi tự tạo cùng các bảng khác
AUTO_SCHEMA.push(...BILL_SCHEMA);


/* ---------- Sao lưu: link dữ liệu CSV cho Google Sheets / Excel (Gemini G13, Claude soát + nối route) ---------- */
/**
 * BadminPass — Khối máy chủ "Link dữ liệu trực tiếp" (CSV cho Google Sheets =IMPORTDATA & Excel)
 * Dán trực tiếp vào worker.js (Cloudflare Workers + D1 SQLite, ES2018, không dùng export default).
 *
 * Phụ thuộc có sẵn từ worker.js:
 *   - jsonRes(obj, status = 200) -> Response JSON
 *   - newPublicToken() -> chuỗi ngẫu nhiên 24 ký tự [A-Za-z0-9_-]
 *   - cleanText(v, max) -> chuỗi đã bỏ ký tự điều khiển, gộp khoảng trắng, cắt max
 *   - allowPerDay(env, key, max, now) -> Promise<boolean>
 *   - parseObj(str) -> JSON.parse an toàn, lỗi trả null
 *   - dateKeyDaysAgo(n) -> "YYYY-MM-DD"
 *
 * ============================================================================
 * HỢP ĐỒNG API
 * ============================================================================
 * 1) handleClubExport(env, clubId, role, uid, body, now)   (chỉ role === "owner", khác -> 403 NOT_OWNER)
 *    - { action: "get" }     -> 200 { ok: true, token: string | null }
 *    - { action: "create" }  -> 200 { ok: true, token: string }
 *    - { action: "rotate" }  -> 200 { ok: true, token: string }
 *    - { action: "disable" } -> 200 { ok: true, token: null }
 *
 * 2) handleExportGet(env, url, now)   (GET /x/<token>/<kind>.csv?lang=vi|en|ja)
 *    - kind: "players" | "matches" | "elo" | "bills"
 *    - 200 text/csv; charset=utf-8 (có UTF-8 BOM "\uFEFF", Cache-Control: public, max-age=300)
 *    - 404 text/plain "Not found" (sai đường dẫn, token sai định dạng hoặc không tồn tại)
 *    - 429 text/plain "Too many requests" (vượt allowPerDay("x:" + token, 300, now))
 * ============================================================================
 */

const EXPORT_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS club_exports (club_id TEXT PRIMARY KEY, token TEXT NOT NULL, created_at INTEGER NOT NULL, created_by TEXT) WITHOUT ROWID',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_club_exports_token ON club_exports (token)',
  'CREATE INDEX IF NOT EXISTS idx_mp_club_date ON match_players (club_id, match_date)'
];

const EXPORT_PATH_RE = /^\/x\/([A-Za-z0-9_-]{24})\/(players|matches|elo|bills)\.csv$/;
const EXPORT_RATE_PER_DAY = 300;
const EXPORT_LIMIT_PLAYERS = 500;
const EXPORT_LIMIT_MATCHES = 3000;
const EXPORT_LIMIT_ELO = 5000;
const EXPORT_LIMIT_BILLS = 5000;

/**
 * Bảng tiêu đề cột và nhãn giá trị theo 3 ngôn ngữ vi / en / ja (mặc định vi).
 */
const EXPORT_T = {
  vi: {
    guest: 'Khách',
    g_m: 'Nam',
    g_f: 'Nữ',
    tier_weak: 'Yếu',
    tier_avg: 'Trung bình',
    tier_good: 'Khá',
    tier_pro: 'Giỏi',
    st_due: 'Chưa nộp',
    st_reported: 'Đã báo chuyển',
    st_paid: 'Đã nhận',
    st_waived: 'Miễn',
    m_bank: 'Chuyển khoản',
    m_cash: 'Tiền mặt',
    h_players: ['Tên', 'Giới tính', 'Trình độ', 'Elo', 'Số trận 90 ngày', 'Thắng 90 ngày', 'Lần đánh cuối'],
    h_matches: ['Ngày', 'Đội A', 'Đội B', 'Điểm A', 'Điểm B', 'Đội thắng'],
    h_elo: ['Ngày', 'Tên', 'Elo'],
    h_bills: ['Ngày', 'Tên', 'Số tiền', 'Trạng thái', 'Cách nhận']
  },
  en: {
    guest: 'Guest',
    g_m: 'Male',
    g_f: 'Female',
    tier_weak: 'Beginner',
    tier_avg: 'Average',
    tier_good: 'Good',
    tier_pro: 'Pro',
    st_due: 'Unpaid',
    st_reported: 'Reported paid',
    st_paid: 'Paid',
    st_waived: 'Waived',
    m_bank: 'Bank transfer',
    m_cash: 'Cash',
    h_players: ['Name', 'Gender', 'Tier', 'Elo', 'Matches (90d)', 'Wins (90d)', 'Last played'],
    h_matches: ['Date', 'Team A', 'Team B', 'Score A', 'Score B', 'Winner'],
    h_elo: ['Date', 'Name', 'Elo'],
    h_bills: ['Date', 'Name', 'Amount', 'Status', 'Method']
  },
  ja: {
    guest: 'ゲスト',
    g_m: '男性',
    g_f: '女性',
    tier_weak: '初級',
    tier_avg: '中級',
    tier_good: '中上級',
    tier_pro: '上級',
    st_due: '未払い',
    st_reported: '振込報告済み',
    st_paid: '確認済み',
    st_waived: '免除',
    m_bank: '振込',
    m_cash: '現金',
    h_players: ['名前', '性別', 'レベル', 'Elo', '試合数(90日)', '勝数(90日)', '最終参加日'],
    h_matches: ['日付', 'チームA', 'チームB', '得点A', '得点B', '勝者'],
    h_elo: ['日付', '名前', 'Elo'],
    h_bills: ['日付', '名前', '金額', '状態', '支払方法']
  }
};

function exportLang(raw) {
  const k = String(raw || '').trim().toLowerCase();
  return EXPORT_T[k] ? k : 'vi';
}

function exportT(lang, key) {
  const dict = EXPORT_T[lang] || EXPORT_T.vi;
  return dict[key] !== undefined ? dict[key] : (EXPORT_T.vi[key] || '');
}

function exportNow(now) {
  return (typeof now === 'number' && Number.isInteger(now) && now > 0) ? now : Date.now();
}

function exportIsUniqueErr(err, colPattern) {
  const msg = String((err && err.message) || err || '');
  if (!/UNIQUE/i.test(msg)) return false;
  return colPattern ? colPattern.test(msg) : true;
}

function exportTextRes(text, status) {
  return new Response(String(text), {
    status: status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

/**
 * Chuẩn hoá và escape một ô CSV theo RFC 4180 + chặn chèn công thức (CSV Formula Injection).
 * - Ô chuỗi bắt đầu bằng =, +, -, @ (kể cả đứng sau khoảng trắng/tab) được thêm dấu ' ở đầu.
 * - Bọc ngoặc kép nếu có dấu phẩy, ngoặc kép hoặc ký tự xuống dòng.
 */
function exportCsvCell(val) {
  if (val === null || val === undefined) return '';
  if (typeof val === 'number') {
    if (!Number.isFinite(val)) return '';
    return String(val);
  }
  let s = String(val);
  if (/^[\t\r ]*[=+\-@]|^[\t\r]/.test(s)) {
    s = "'" + s;
  }
  if (/[",\r\n]/.test(s)) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

function exportCsvRow(cells) {
  return cells.map(exportCsvCell).join(',');
}

function exportBuildCsv(header, rows) {
  const lines = [exportCsvRow(header)];
  for (let i = 0; i < rows.length; i++) {
    lines.push(exportCsvRow(rows[i]));
  }
  return '\uFEFF' + lines.join('\r\n');
}

function exportGenderLabel(lang, g) {
  if (g === 'm') return exportT(lang, 'g_m');
  if (g === 'f') return exportT(lang, 'g_f');
  return '';
}

function exportTierLabel(lang, tier) {
  if (tier === 'weak') return exportT(lang, 'tier_weak');
  if (tier === 'avg') return exportT(lang, 'tier_avg');
  if (tier === 'good') return exportT(lang, 'tier_good');
  if (tier === 'pro') return exportT(lang, 'tier_pro');
  return '';
}

function exportBillStatusLabel(lang, status) {
  if (status === 'due') return exportT(lang, 'st_due');
  if (status === 'reported') return exportT(lang, 'st_reported');
  if (status === 'paid') return exportT(lang, 'st_paid');
  if (status === 'waived') return exportT(lang, 'st_waived');
  return '';
}

function exportBillMethodLabel(lang, method) {
  if (method === 'bank') return exportT(lang, 'm_bank');
  if (method === 'cash') return exportT(lang, 'm_cash');
  return '';
}

/**
 * Làm sạch tên xuất CSV nhưng giữ nguyên dấu phẩy/ngoặc kép/xuống dòng hợp lệ nếu cần,
 * đồng thời cắt giới hạn ký tự và bảo vệ không bao giờ xuất dữ liệu nhạy cảm.
 */
function exportSafeDisplayName(rawName) {
  const s = String(rawName == null ? '' : rawName)
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '')
    .trim()
    .slice(0, 80);
  return s;
}

/* ============================================================================
 * 2) handleClubExport(env, clubId, role, uid, body, now)
 * ============================================================================ */
async function handleClubExport(env, clubId, role, uid, body, now) {
  if (role !== 'owner') {
    return jsonRes({ ok: false, code: 'NOT_OWNER' }, 403);
  }

  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = exportNow(now);

  if (action === 'get') {
    const row = await env.DB.prepare(
      'SELECT token FROM club_exports WHERE club_id = ? LIMIT 1'
    ).bind(clubId).first();
    return jsonRes({ ok: true, token: row ? row.token : null });
  }

  if (action === 'create') {
    const existing = await env.DB.prepare(
      'SELECT token FROM club_exports WHERE club_id = ? LIMIT 1'
    ).bind(clubId).first();
    if (existing && existing.token) {
      return jsonRes({ ok: true, token: existing.token });
    }

    for (let attempt = 0; attempt < 5; attempt++) {
      const token = newPublicToken();
      try {
        await env.DB.prepare(
          'INSERT INTO club_exports (club_id, token, created_at, created_by) VALUES (?, ?, ?, ?)'
        ).bind(clubId, token, ts, uid || null).run();
        return jsonRes({ ok: true, token: token });
      } catch (err) {
        if (exportIsUniqueErr(err, /club_id/i)) {
          const raced = await env.DB.prepare(
            'SELECT token FROM club_exports WHERE club_id = ? LIMIT 1'
          ).bind(clubId).first();
          if (raced && raced.token) {
            return jsonRes({ ok: true, token: raced.token });
          }
        }
        if (attempt < 4 && exportIsUniqueErr(err, /token/i)) {
          continue;
        }
        throw err;
      }
    }
    return jsonRes({ ok: false, code: 'TOKEN_COLLISION' }, 500);
  }

  if (action === 'rotate') {
    for (let attempt = 0; attempt < 5; attempt++) {
      const token = newPublicToken();
      try {
        await env.DB.prepare(
          'INSERT INTO club_exports (club_id, token, created_at, created_by) VALUES (?, ?, ?, ?) ' +
          'ON CONFLICT(club_id) DO UPDATE SET ' +
          'token = excluded.token, created_at = excluded.created_at, created_by = excluded.created_by'
        ).bind(clubId, token, ts, uid || null).run();
        return jsonRes({ ok: true, token: token });
      } catch (err) {
        if (attempt < 4 && exportIsUniqueErr(err, /token/i)) {
          continue;
        }
        throw err;
      }
    }
    return jsonRes({ ok: false, code: 'TOKEN_COLLISION' }, 500);
  }

  if (action === 'disable') {
    await env.DB.prepare(
      'DELETE FROM club_exports WHERE club_id = ?'
    ).bind(clubId).run();
    return jsonRes({ ok: true, token: null });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 3) handleExportGet(env, url, now) — GET /x/<token>/<kind>.csv?lang=vi|en|ja
 * ============================================================================ */
async function handleExportGet(env, url, now) {
  let u;
  try {
    u = (url instanceof URL) ? url : new URL(String(url));
  } catch (e) {
    return exportTextRes('Not found', 404);
  }

  const m = u.pathname.match(EXPORT_PATH_RE);
  if (!m) {
    return exportTextRes('Not found', 404);
  }

  const token = m[1];
  const kind = m[2];
  const lang = exportLang(u.searchParams.get('lang'));
  const ts = exportNow(now);

  // Truy vấn D1 #1: tìm club_id theo token
  const expRow = await env.DB.prepare(
    'SELECT club_id FROM club_exports WHERE token = ? LIMIT 1'
  ).bind(token).first();
  if (!expRow || !expRow.club_id) {
    return exportTextRes('Not found', 404);
  }

  // Giới hạn tần suất 300 lượt/ngày theo token (thường 1-2 truy vấn D1 trong worker.js)
  const allowed = await allowPerDay(env, 'x:' + token, EXPORT_RATE_PER_DAY, ts);
  if (!allowed) {
    return exportTextRes('Too many requests', 429);
  }

  const clubId = expRow.club_id;
  let csvText = '';

  // Mỗi loại xuất chỉ dùng đúng 1 truy vấn D1 dữ liệu (tổng <= 4 truy vấn D1/lần gọi)
  if (kind === 'players') {
    csvText = await exportPlayersCsv(env, clubId, lang);
  } else if (kind === 'matches') {
    csvText = await exportMatchesCsv(env, clubId, lang);
  } else if (kind === 'elo') {
    csvText = await exportEloCsv(env, clubId, lang);
  } else {
    csvText = await exportBillsCsv(env, clubId, lang);
  }

  return new Response(csvText, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'X-Content-Type-Options': 'nosniff'
    }
  });
}

/* ------------------------------ Các truy vấn xuất CSV ------------------------------ */

/**
 * players.csv: Tên, Giới tính, Trình độ, Elo mới nhất, Số trận 90 ngày, Thắng 90 ngày, Lần đánh cuối.
 * Bỏ VĐV deleted=1 và khách (guest=true). Tối đa 500 dòng.
 */
async function exportPlayersCsv(env, clubId, lang) {
  const since90 = dateKeyDaysAgo(90);
  const res = await env.DB.prepare(
    'WITH latest_elo AS (' +
      'SELECT player_id, elo, ROW_NUMBER() OVER (PARTITION BY player_id ORDER BY day DESC, at DESC) AS rn ' +
      'FROM elo_history WHERE club_id = ?' +
    '), ' +
    'stats90 AS (' +
      'SELECT player_id, COUNT(*) AS played, ' +
      'SUM(CASE WHEN won = 1 THEN 1 ELSE 0 END) AS won, ' +
      'MAX(match_date) AS last_day ' +
      'FROM match_players ' +
      'WHERE club_id = ? AND match_date >= ? AND is_guest = 0 ' +
      'GROUP BY player_id' +
    ') ' +
    'SELECT cp.player_id, cp.name, cp.data_json, le.elo, ' +
      'COALESCE(s.played, 0) AS played, COALESCE(s.won, 0) AS won, s.last_day ' +
    'FROM club_players cp ' +
    'LEFT JOIN latest_elo le ON le.player_id = cp.player_id AND le.rn = 1 ' +
    'LEFT JOIN stats90 s ON s.player_id = cp.player_id ' +
    'WHERE cp.club_id = ? AND cp.deleted = 0 ' +
    'ORDER BY cp.name ASC, cp.player_id ASC'
  ).bind(clubId, clubId, since90, clubId).all();

  const rawRows = (res && res.results) ? res.results : [];
  const out = [];

  for (let i = 0; i < rawRows.length && out.length < EXPORT_LIMIT_PLAYERS; i++) {
    const r = rawRows[i];
    const data = parseObj(r.data_json);
    if (data && (data.guest === true || data.anon === true)) {
      continue;
    }
    const name = exportSafeDisplayName(r.name || (data && data.name) || '');
    const gender = exportGenderLabel(lang, data && data.g);
    const tier = exportTierLabel(lang, data && data.tier);
    const elo = (r.elo !== null && r.elo !== undefined) ? Number(r.elo) : '';
    const played = Number(r.played || 0);
    const won = Number(r.won || 0);
    const lastDay = r.last_day ? String(r.last_day) : '';
    out.push([name, gender, tier, elo, played, won, lastDay]);
  }

  return exportBuildCsv(exportT(lang, 'h_players'), out);
}

/**
 * matches.csv: Ngày, Đội A (nối bằng " & "), Đội B, Điểm A, Điểm B, Đội thắng.
 * 90 ngày gần nhất, tối đa 3000 dòng trận. Khách chỉ ghi "Khách".
 */
async function exportMatchesCsv(env, clubId, lang) {
  const since90 = dateKeyDaysAgo(90);
  const res = await env.DB.prepare(
    'WITH recent_matches AS (' +
      'SELECT match_id, MAX(match_date) AS md, MAX(played_at) AS pa ' +
      'FROM match_players ' +
      'WHERE club_id = ? AND match_date >= ? ' +
      'GROUP BY match_id ' +
      'ORDER BY md DESC, pa DESC, match_id DESC ' +
      'LIMIT ?' +
    ') ' +
    'SELECT mp.match_id, mp.side, mp.slot, mp.match_date, mp.is_guest, ' +
      'mp.won, mp.pts_for, mp.pts_against, ' +
      'cp.name AS player_name, cp.data_json AS player_json ' +
    'FROM recent_matches rm ' +
    'JOIN match_players mp ON mp.club_id = ? AND mp.match_id = rm.match_id ' +
    'LEFT JOIN club_players cp ON cp.club_id = mp.club_id AND cp.player_id = mp.player_id ' +
    'ORDER BY rm.md DESC, rm.pa DESC, rm.match_id DESC, mp.side ASC, mp.slot ASC'
  ).bind(clubId, since90, EXPORT_LIMIT_MATCHES, clubId).all();

  const rawRows = (res && res.results) ? res.results : [];
  const guestLabel = exportT(lang, 'guest');
  const order = [];
  const byMatch = Object.create(null);

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    let rec = byMatch[r.match_id];
    if (!rec) {
      rec = {
        date: String(r.match_date || ''),
        a: [],
        b: [],
        sa: '',
        sb: '',
        winner: ''
      };
      byMatch[r.match_id] = rec;
      order.push(rec);
    }

    const pData = parseObj(r.player_json);
    const isGuest = Number(r.is_guest) === 1 || Boolean(pData && (pData.guest === true || pData.anon === true));
    const displayName = isGuest
      ? guestLabel
      : (exportSafeDisplayName(r.player_name || (pData && pData.name) || '') || '?');

    if (r.side === 'a') {
      rec.a.push(displayName);
      if (r.pts_for !== null && r.pts_for !== undefined) rec.sa = Number(r.pts_for);
      if (r.pts_against !== null && r.pts_against !== undefined) rec.sb = Number(r.pts_against);
      if (Number(r.won) === 1) rec.winner = 'a';
    } else if (r.side === 'b') {
      rec.b.push(displayName);
      if (r.pts_for !== null && r.pts_for !== undefined) rec.sb = Number(r.pts_for);
      if (r.pts_against !== null && r.pts_against !== undefined) rec.sa = Number(r.pts_against);
      if (Number(r.won) === 1) rec.winner = 'b';
    }
  }

  const out = [];
  for (let i = 0; i < order.length; i++) {
    const rec = order[i];
    const teamA = rec.a.join(' & ');
    const teamB = rec.b.join(' & ');
    const winnerName = rec.winner === 'a' ? teamA : (rec.winner === 'b' ? teamB : '');
    out.push([rec.date, teamA, teamB, rec.sa, rec.sb, winnerName]);
  }

  return exportBuildCsv(exportT(lang, 'h_matches'), out);
}

/**
 * elo.csv: Ngày, Tên, Elo — 90 ngày gần nhất, tối đa 5000 dòng. Khách chỉ ghi "Khách".
 */
async function exportEloCsv(env, clubId, lang) {
  const since90 = dateKeyDaysAgo(90);
  const res = await env.DB.prepare(
    'SELECT e.day, e.elo, cp.name AS player_name, cp.data_json AS player_json ' +
    'FROM elo_history e ' +
    'LEFT JOIN club_players cp ON cp.club_id = e.club_id AND cp.player_id = e.player_id ' +
    'WHERE e.club_id = ? AND e.day >= ? ' +
    'ORDER BY e.day DESC, e.at DESC, e.player_id ASC ' +
    'LIMIT ?'
  ).bind(clubId, since90, EXPORT_LIMIT_ELO).all();

  const rawRows = (res && res.results) ? res.results : [];
  const guestLabel = exportT(lang, 'guest');
  const out = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const pData = parseObj(r.player_json);
    const isGuest = Boolean(pData && (pData.guest === true || pData.anon === true));
    const displayName = isGuest
      ? guestLabel
      : (exportSafeDisplayName(r.player_name || (pData && pData.name) || '') || '?');
    out.push([String(r.day || ''), displayName, Number(r.elo)]);
  }

  return exportBuildCsv(exportT(lang, 'h_elo'), out);
}

/**
 * bills.csv: Ngày, Tên, Số tiền, Trạng thái, Cách nhận — 180 ngày gần nhất, bỏ 'cancelled'.
 * Khách chỉ ghi "Khách", không xuất số tài khoản ngân hàng hay pay_token.
 */
async function exportBillsCsv(env, clubId, lang) {
  const since180 = dateKeyDaysAgo(180);
  let rawRows = [];

  try {
    const res = await env.DB.prepare(
      'SELECT sb.day, bi.name, bi.amount, bi.status, bi.method, bi.guest, cp.data_json AS player_json ' +
      'FROM bill_items bi ' +
      'JOIN session_bills sb ON sb.id = bi.bill_id ' +
      'LEFT JOIN club_players cp ON cp.club_id = bi.club_id AND cp.player_id = bi.player_id ' +
      'WHERE bi.club_id = ? AND sb.day >= ? AND bi.status != \'cancelled\' ' +
      'ORDER BY sb.day DESC, bi.name ASC, bi.id ASC ' +
      'LIMIT ?'
    ).bind(clubId, since180, EXPORT_LIMIT_BILLS).all();
    rawRows = (res && res.results) ? res.results : [];
  } catch (err) {
    const msg = String((err && err.message) || err || '');
    if (/no such table/i.test(msg)) {
      return exportBuildCsv(exportT(lang, 'h_bills'), []);
    }
    if (/no such column/i.test(msg)) {
      // Dự phòng nếu bảng bill_items tối giản không có cột guest/player_id/id
      const resMin = await env.DB.prepare(
        'SELECT sb.day, bi.name, bi.amount, bi.status, bi.method ' +
        'FROM bill_items bi ' +
        'JOIN session_bills sb ON sb.id = bi.bill_id ' +
        'WHERE bi.club_id = ? AND sb.day >= ? AND bi.status != \'cancelled\' ' +
        'ORDER BY sb.day DESC, bi.name ASC ' +
        'LIMIT ?'
      ).bind(clubId, since180, EXPORT_LIMIT_BILLS).all();
      rawRows = (resMin && resMin.results) ? resMin.results : [];
    } else {
      throw err;
    }
  }

  const guestLabel = exportT(lang, 'guest');
  const out = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    const pData = parseObj(r.player_json);
    const isGuest = Number(r.guest) === 1 || Boolean(pData && (pData.guest === true || pData.anon === true));
    const displayName = isGuest ? guestLabel : exportSafeDisplayName(r.name || '');
    out.push([
      String(r.day || ''),
      displayName,
      Number(r.amount || 0),
      exportBillStatusLabel(lang, r.status),
      exportBillMethodLabel(lang, r.method)
    ]);
  }

  return exportBuildCsv(exportT(lang, 'h_bills'), out);
}

/* ---------- Giải tháng của CLB (Gemini G15, Claude soát + nối route) ---------- */
/**
 * BadminPass — Khối máy chủ "Giải tháng của CLB"
 * Dán trực tiếp vào worker.js (Cloudflare Workers + D1 SQLite, ES2018, không dùng export default).
 *
 * Phụ thuộc có sẵn từ worker.js:
 *   - jsonRes(obj, status = 200) -> Response JSON
 *   - newPublicToken() -> chuỗi ngẫu nhiên 24 ký tự [A-Za-z0-9_-]
 *   - cleanText(v, max) -> chuỗi đã bỏ ký tự điều khiển, gộp khoảng trắng, cắt max
 *   - allowPerDay(env, key, max, now) -> Promise<boolean>
 *   - parseObj(str) -> JSON.parse an toàn, lỗi trả null
 *   - dateKeyDaysAgo(n) -> "YYYY-MM-DD"
 *
 * ============================================================================
 * HỢP ĐỒNG API
 * ============================================================================
 * Luật giải tháng (rules):
 *   { win: 3, loss: 1, minMatches: 8, tieBreak: ['points', 'winRate', 'diff', 'matches'] }
 *   Giới hạn: win (1..5), loss (0..2), minMatches (0..40).
 *
 * 1) handleClubLeague(env, clubId, role, uid, body, now)   (role: 'owner' | 'operator')
 *    - action "get"   { month? }            -> { ok, on, rules, month, closed, closedAt, reopen, table, closedMonths }
 *    - action "set"   { on, rules }         -> (chỉ owner) { ok, on, rules }
 *    - action "close" { month, reason? }    -> (chỉ owner, chỉ tháng đã qua) { ok, month, closedAt, table, reopen }
 *      + Đã chốt mà không gửi reason -> 409 { ok: false, code: 'ALREADY_CLOSED' }
 *      + Tháng hiện tại / tương lai  -> 400 { ok: false, code: 'MONTH_NOT_PAST' }
 *
 * 2) handlePlayerLeague(env, uid, body, now)
 *    - Trả tối đa 3 CLB mà VĐV đã nối tài khoản và CLB đang bật giải tháng (on_flag = 1).
 *    - Mỗi CLB gồm bảng tháng này (current) và tháng trước (previous), đánh dấu mine: true ở dòng của VĐV.
 *    - Res: { ok, month, prevMonth, clubs: [{ clubId, clubName, rules, current, previous }] }
 *
 * 3) handlePublicLeague(env, body, now?)
 *    - Req: { clubId, month? }
 *    - Chỉ trả khi club_league.on_flag = 1 (ngược lại -> 404 NOT_FOUND).
 *    - Res: { ok, clubName, month, closed, rules, top: [...10 hạng đầu, KHÔNG có playerId] }
 *
 * Giới hạn D1: mọi hàm dùng <= 4 truy vấn D1 mỗi lần gọi (mục tiêu <= 8).
 * ============================================================================
 */

const LEAGUE_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS club_league (club_id TEXT PRIMARY KEY, on_flag INTEGER NOT NULL DEFAULT 0, rules_json TEXT NOT NULL, updated_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE TABLE IF NOT EXISTS league_months (club_id TEXT NOT NULL, month TEXT NOT NULL, table_json TEXT NOT NULL, closed_at INTEGER NOT NULL, PRIMARY KEY (club_id, month)) WITHOUT ROWID'
];

const LEAGUE_MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const LEAGUE_TIE_KEYS = ['points', 'winRate', 'diff', 'matches'];
const LEAGUE_TIE_SET = new Set(LEAGUE_TIE_KEYS);
const LEAGUE_DEFAULT_RULES = Object.freeze({
  win: 3,
  loss: 1,
  minMatches: 8,
  tieBreak: ['points', 'winRate', 'diff', 'matches']
});

/* ------------------------------ Tiện ích nội bộ ------------------------------ */

function leagueNow(now) {
  return (typeof now === 'number' && Number.isInteger(now) && now > 0) ? now : Date.now();
}

/**
 * Tháng hiện tại theo giờ Việt Nam (UTC+7) khi có now, hoặc theo dateKeyDaysAgo(0).
 */
function leagueCurrentMonth(now) {
  if (typeof now === 'number' && Number.isFinite(now) && now > 0) {
    return new Date(now + 7 * 3600000).toISOString().slice(0, 7);
  }
  const dk = String(dateKeyDaysAgo(0) || '');
  if (dk.length >= 7) return dk.slice(0, 7);
  return new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 7);
}

/**
 * Tính tháng liền trước của chuỗi 'YYYY-MM'.
 */
function leaguePrevMonth(month) {
  const y = parseInt(month.slice(0, 4), 10);
  const m = parseInt(month.slice(5, 7), 10);
  if (m === 1) return String(y - 1) + '-12';
  return String(y) + '-' + String(m - 1).padStart(2, '0');
}

function leagueDefaultRulesCopy() {
  return {
    win: LEAGUE_DEFAULT_RULES.win,
    loss: LEAGUE_DEFAULT_RULES.loss,
    minMatches: LEAGUE_DEFAULT_RULES.minMatches,
    tieBreak: LEAGUE_DEFAULT_RULES.tieBreak.slice()
  };
}

/**
 * Chuẩn hoá rules đọc từ D1 (luôn trả về object hợp lệ).
 */
function leagueParseRules(rulesJson) {
  const raw = (typeof rulesJson === 'string') ? parseObj(rulesJson) : rulesJson;
  const def = leagueDefaultRulesCopy();
  if (!raw || typeof raw !== 'object') return def;

  const win = (Number.isInteger(raw.win) && raw.win >= 1 && raw.win <= 5) ? raw.win : def.win;
  const loss = (Number.isInteger(raw.loss) && raw.loss >= 0 && raw.loss <= 2) ? raw.loss : def.loss;
  const minMatches = (Number.isInteger(raw.minMatches) && raw.minMatches >= 0 && raw.minMatches <= 40) ? raw.minMatches : def.minMatches;

  let tieBreak = def.tieBreak;
  if (Array.isArray(raw.tieBreak) && raw.tieBreak.length > 0) {
    const clean = [];
    for (let i = 0; i < raw.tieBreak.length; i++) {
      const k = String(raw.tieBreak[i] || '');
      if (LEAGUE_TIE_SET.has(k) && clean.indexOf(k) < 0) clean.push(k);
    }
    if (clean.length > 0) {
      for (let j = 0; j < LEAGUE_TIE_KEYS.length; j++) {
        if (clean.indexOf(LEAGUE_TIE_KEYS[j]) < 0) clean.push(LEAGUE_TIE_KEYS[j]);
      }
      tieBreak = clean;
    }
  }

  return { win: win, loss: loss, minMatches: minMatches, tieBreak: tieBreak };
}

/**
 * Kiểm tra chặt chẽ rules người dùng gửi lên (action "set").
 * Trả { ok: true, rules } hoặc { ok: false }.
 */
function leagueValidateRulesInput(raw, fallbackRules) {
  if (!raw || typeof raw !== 'object') return { ok: false };
  const base = fallbackRules || leagueDefaultRulesCopy();

  const win = raw.win !== undefined ? raw.win : base.win;
  const loss = raw.loss !== undefined ? raw.loss : base.loss;
  const minMatches = raw.minMatches !== undefined ? raw.minMatches : base.minMatches;

  if (typeof win !== 'number' || !Number.isInteger(win) || win < 1 || win > 5) return { ok: false };
  if (typeof loss !== 'number' || !Number.isInteger(loss) || loss < 0 || loss > 2) return { ok: false };
  if (typeof minMatches !== 'number' || !Number.isInteger(minMatches) || minMatches < 0 || minMatches > 40) return { ok: false };

  let tieBreak = Array.isArray(base.tieBreak) ? base.tieBreak.slice() : LEAGUE_DEFAULT_RULES.tieBreak.slice();
  if (raw.tieBreak !== undefined) {
    if (!Array.isArray(raw.tieBreak) || raw.tieBreak.length === 0 || raw.tieBreak.length > LEAGUE_TIE_KEYS.length) {
      return { ok: false };
    }
    const seen = new Set();
    const cleaned = [];
    for (let i = 0; i < raw.tieBreak.length; i++) {
      const k = raw.tieBreak[i];
      if (typeof k !== 'string' || !LEAGUE_TIE_SET.has(k) || seen.has(k)) {
        return { ok: false };
      }
      seen.add(k);
      cleaned.push(k);
    }
    tieBreak = cleaned;
  }

  return {
    ok: true,
    rules: { win: win, loss: loss, minMatches: minMatches, tieBreak: tieBreak }
  };
}

/**
 * Xếp hạng bảng giải tháng theo luật:
 * - Đủ trận (qualified = true) xếp trước chưa đủ trận (qualified = false).
 * - Trong cùng nhóm, so lần lượt theo rules.tieBreak ('points', 'winRate', 'diff', 'matches').
 * - Cuối cùng so tên (vi) và playerId để thứ tự luôn ổn định.
 */
function leagueRankRows(rawRows, rules) {
  const r = leagueParseRules(rules);
  const rows = [];

  for (let i = 0; i < rawRows.length; i++) {
    const row = rawRows[i];
    const pData = parseObj(row.player_json);
    if (pData && (pData.guest === true || pData.anon === true)) {
      continue;
    }

    const played = Number(row.played) || 0;
    const won = Number(row.won) || 0;
    const lost = Math.max(0, played - won);
    const diff = Number(row.diff) || 0;
    const points = won * r.win + lost * r.loss;
    const exactRate = played > 0 ? (won / played) : 0;
    const winRate = played > 0 ? Math.round(exactRate * 1000) / 10 : 0;
    const qualified = played >= r.minMatches;

    // 5 trận gần nhất theo thứ tự thời gian (trái = cũ hơn, phải = mới nhất)
    const form = [row.f5, row.f4, row.f3, row.f2, row.f1].filter(function (x) {
      return x === 'W' || x === 'L';
    });

    const name = cleanText(row.player_name || (pData && pData.name) || '', 80) || '?';

    rows.push({
      playerId: String(row.player_id),
      name: name,
      played: played,
      won: won,
      lost: lost,
      points: points,
      diff: diff,
      winRate: winRate,
      _exactRate: exactRate,
      form: form,
      qualified: qualified,
      note: qualified ? '' : 'chưa đủ trận'
    });
  }

  const tieBreak = r.tieBreak;
  rows.sort(function (a, b) {
    if (a.qualified !== b.qualified) return a.qualified ? -1 : 1;
    for (let i = 0; i < tieBreak.length; i++) {
      const k = tieBreak[i];
      if (k === 'points' && b.points !== a.points) return b.points - a.points;
      if (k === 'winRate' && b._exactRate !== a._exactRate) return b._exactRate - a._exactRate;
      if (k === 'diff' && b.diff !== a.diff) return b.diff - a.diff;
      if (k === 'matches' && b.played !== a.played) return b.played - a.played;
    }
    const nc = a.name.localeCompare(b.name, 'vi');
    if (nc !== 0) return nc;
    return a.playerId.localeCompare(b.playerId);
  });

  return rows.map(function (item, idx) {
    return {
      rank: idx + 1,
      playerId: item.playerId,
      name: item.name,
      played: item.played,
      won: item.won,
      lost: item.lost,
      points: item.points,
      diff: item.diff,
      winRate: item.winRate,
      form: item.form,
      qualified: item.qualified,
      note: item.note
    };
  });
}

function leagueBindMany(db, sql, params) {
  const prep = db.prepare(sql);
  return prep.bind.apply(prep, params);
}

/* ============================================================================
 * 2) leagueTable(env, clubId, month 'YYYY-MM', rules)
 *    Đúng 1 truy vấn GROUP BY trên match_players (is_guest = 0, match_date trong tháng)
 * ============================================================================ */
async function leagueTable(env, clubId, month, rules) {
  if (typeof month !== 'string' || !LEAGUE_MONTH_RE.test(month)) {
    return [];
  }
  const startDay = month + '-01';
  const endDay = month + '-31';

  const sql =
    'WITH ranked AS (' +
      'SELECT ' +
        'mp.player_id, ' +
        'mp.won, ' +
        'CASE WHEN mp.pts_for IS NOT NULL AND mp.pts_against IS NOT NULL THEN (mp.pts_for - mp.pts_against) ELSE 0 END AS pt_diff, ' +
        'ROW_NUMBER() OVER (PARTITION BY mp.player_id ORDER BY mp.match_date DESC, mp.played_at DESC, mp.match_id DESC) AS rn ' +
      'FROM match_players mp ' +
      'WHERE mp.club_id = ? AND mp.is_guest = 0 AND mp.match_date >= ? AND mp.match_date <= ?' +
    ') ' +
    'SELECT ' +
      'r.player_id, ' +
      'cp.name AS player_name, ' +
      'cp.data_json AS player_json, ' +
      'COUNT(*) AS played, ' +
      'SUM(CASE WHEN r.won = 1 THEN 1 ELSE 0 END) AS won, ' +
      'SUM(CASE WHEN r.won = 0 THEN 1 ELSE 0 END) AS lost, ' +
      'SUM(r.pt_diff) AS diff, ' +
      'MAX(CASE WHEN r.rn = 1 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f1, ' +
      'MAX(CASE WHEN r.rn = 2 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f2, ' +
      'MAX(CASE WHEN r.rn = 3 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f3, ' +
      'MAX(CASE WHEN r.rn = 4 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f4, ' +
      'MAX(CASE WHEN r.rn = 5 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f5 ' +
    'FROM ranked r ' +
    'LEFT JOIN club_players cp ON cp.club_id = ? AND cp.player_id = r.player_id ' +
    'GROUP BY r.player_id';

  const res = await env.DB.prepare(sql).bind(clubId, startDay, endDay, clubId).all();
  const rawRows = (res && res.results) ? res.results : [];
  return leagueRankRows(rawRows, rules);
}

/**
 * Truy vấn gộp 1 câu cho nhiều CLB trong cùng một tháng (phục vụ handlePlayerLeague giữ <= 4 truy vấn).
 */
async function leagueTablesForClubs(env, clubIds, month, rulesByClub) {
  const out = Object.create(null);
  for (let i = 0; i < clubIds.length; i++) out[clubIds[i]] = [];
  if (!clubIds.length || !LEAGUE_MONTH_RE.test(month)) return out;

  const startDay = month + '-01';
  const endDay = month + '-31';
  const ph = clubIds.map(() => '?').join(', ');

  const sql =
    'WITH ranked AS (' +
      'SELECT ' +
        'mp.club_id, ' +
        'mp.player_id, ' +
        'mp.won, ' +
        'CASE WHEN mp.pts_for IS NOT NULL AND mp.pts_against IS NOT NULL THEN (mp.pts_for - mp.pts_against) ELSE 0 END AS pt_diff, ' +
        'ROW_NUMBER() OVER (PARTITION BY mp.club_id, mp.player_id ORDER BY mp.match_date DESC, mp.played_at DESC, mp.match_id DESC) AS rn ' +
      'FROM match_players mp ' +
      'WHERE mp.club_id IN (' + ph + ') AND mp.is_guest = 0 AND mp.match_date >= ? AND mp.match_date <= ?' +
    ') ' +
    'SELECT ' +
      'r.club_id, ' +
      'r.player_id, ' +
      'cp.name AS player_name, ' +
      'cp.data_json AS player_json, ' +
      'COUNT(*) AS played, ' +
      'SUM(CASE WHEN r.won = 1 THEN 1 ELSE 0 END) AS won, ' +
      'SUM(CASE WHEN r.won = 0 THEN 1 ELSE 0 END) AS lost, ' +
      'SUM(r.pt_diff) AS diff, ' +
      'MAX(CASE WHEN r.rn = 1 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f1, ' +
      'MAX(CASE WHEN r.rn = 2 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f2, ' +
      'MAX(CASE WHEN r.rn = 3 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f3, ' +
      'MAX(CASE WHEN r.rn = 4 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f4, ' +
      'MAX(CASE WHEN r.rn = 5 THEN (CASE WHEN r.won = 1 THEN \'W\' ELSE \'L\' END) END) AS f5 ' +
    'FROM ranked r ' +
    'LEFT JOIN club_players cp ON cp.club_id = r.club_id AND cp.player_id = r.player_id ' +
    'GROUP BY r.club_id, r.player_id';

  const params = clubIds.concat([startDay, endDay]);
  const res = await leagueBindMany(env.DB, sql, params).all();
  const rows = (res && res.results) ? res.results : [];

  const grouped = Object.create(null);
  for (let i = 0; i < rows.length; i++) {
    const cid = rows[i].club_id;
    if (!grouped[cid]) grouped[cid] = [];
    grouped[cid].push(rows[i]);
  }
  for (let i = 0; i < clubIds.length; i++) {
    const cid = clubIds[i];
    out[cid] = leagueRankRows(grouped[cid] || [], rulesByClub[cid]);
  }
  return out;
}

/* ============================================================================
 * 3) handleClubLeague(env, clubId, role, uid, body, now)
 * ============================================================================ */
async function handleClubLeague(env, clubId, role, uid, body, now) {
  if (role !== 'owner' && role !== 'operator') {
    return jsonRes({ ok: false, code: 'FORBIDDEN' }, 403);
  }

  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = leagueNow(now);
  const curMonth = leagueCurrentMonth(ts);

  // action "get": 2–3 truy vấn D1
  if (action === 'get') {
    const month = (b.month !== undefined && b.month !== null && b.month !== '')
      ? String(b.month).trim()
      : curMonth;
    if (!LEAGUE_MONTH_RE.test(month)) {
      return jsonRes({ ok: false, code: 'BAD_MONTH' }, 400);
    }

    const cfgRow = await env.DB.prepare(
      'SELECT on_flag, rules_json FROM club_league WHERE club_id = ? LIMIT 1'
    ).bind(clubId).first();

    const on = Boolean(cfgRow && Number(cfgRow.on_flag) === 1);
    const rules = cfgRow ? leagueParseRules(cfgRow.rules_json) : leagueDefaultRulesCopy();

    const closedRes = await env.DB.prepare(
      'SELECT month, table_json, closed_at FROM league_months WHERE club_id = ? ORDER BY month DESC LIMIT 24'
    ).bind(clubId).all();
    const closedRows = (closedRes && closedRes.results) ? closedRes.results : [];
    const closedMonths = closedRows.map((x) => x.month);

    const closedMatch = closedRows.find((x) => x.month === month);
    let table = [];
    let closed = false;
    let closedAt = null;
    let reopen = [];
    let usedRules = rules;

    if (closedMatch) {
      const snap = parseObj(closedMatch.table_json) || {};
      table = Array.isArray(snap.table) ? snap.table : [];
      if (snap.rules) usedRules = leagueParseRules(snap.rules);
      closed = true;
      closedAt = Number(closedMatch.closed_at) || null;
      reopen = Array.isArray(snap.reopen) ? snap.reopen : [];
    } else {
      table = await leagueTable(env, clubId, month, rules);
    }

    return jsonRes({
      ok: true,
      on: on,
      rules: usedRules,
      clubRules: rules,
      month: month,
      currentMonth: curMonth,
      closed: closed,
      closedAt: closedAt,
      reopen: reopen,
      table: table,
      closedMonths: closedMonths
    });
  }

  // action "set": chỉ owner, 1–2 truy vấn D1
  if (action === 'set') {
    if (role !== 'owner') {
      return jsonRes({ ok: false, code: 'NOT_OWNER' }, 403);
    }
    const existing = await env.DB.prepare(
      'SELECT on_flag, rules_json FROM club_league WHERE club_id = ? LIMIT 1'
    ).bind(clubId).first();

    const prevOn = Boolean(existing && Number(existing.on_flag) === 1);
    const prevRules = existing ? leagueParseRules(existing.rules_json) : leagueDefaultRulesCopy();

    const nextOn = (b.on !== undefined) ? Boolean(b.on) : prevOn;
    let nextRules = prevRules;
    if (b.rules !== undefined) {
      const checked = leagueValidateRulesInput(b.rules, prevRules);
      if (!checked.ok) {
        return jsonRes({ ok: false, code: 'BAD_RULES' }, 400);
      }
      nextRules = checked.rules;
    }

    await env.DB.prepare(
      'INSERT INTO club_league (club_id, on_flag, rules_json, updated_at) VALUES (?, ?, ?, ?) ' +
      'ON CONFLICT(club_id) DO UPDATE SET on_flag = excluded.on_flag, rules_json = excluded.rules_json, updated_at = excluded.updated_at'
    ).bind(clubId, nextOn ? 1 : 0, JSON.stringify(nextRules), ts).run();

    return jsonRes({ ok: true, on: nextOn, rules: nextRules });
  }

  // action "close": chỉ owner, chỉ tháng đã qua (< curMonth), tối đa 4 truy vấn D1
  if (action === 'close') {
    if (role !== 'owner') {
      return jsonRes({ ok: false, code: 'NOT_OWNER' }, 403);
    }
    const month = typeof b.month === 'string' ? b.month.trim() : '';
    if (!LEAGUE_MONTH_RE.test(month)) {
      return jsonRes({ ok: false, code: 'BAD_MONTH' }, 400);
    }
    if (month >= curMonth) {
      return jsonRes({ ok: false, code: 'MONTH_NOT_PAST' }, 400);
    }

    const cfgRow = await env.DB.prepare(
      'SELECT rules_json FROM club_league WHERE club_id = ? LIMIT 1'
    ).bind(clubId).first();
    const rules = cfgRow ? leagueParseRules(cfgRow.rules_json) : leagueDefaultRulesCopy();

    const existingClosed = await env.DB.prepare(
      'SELECT table_json, closed_at FROM league_months WHERE club_id = ? AND month = ? LIMIT 1'
    ).bind(clubId, month).first();

    const reason = cleanText(b.reason == null ? '' : b.reason, 200);
    let reopenList = [];

    if (existingClosed) {
      if (!reason) {
        return jsonRes({ ok: false, code: 'ALREADY_CLOSED' }, 409);
      }
      const prevSnap = parseObj(existingClosed.table_json) || {};
      reopenList = Array.isArray(prevSnap.reopen) ? prevSnap.reopen.slice() : [];
      reopenList.push({
        at: ts,
        by: uid || null,
        reason: reason,
        prevClosedAt: Number(existingClosed.closed_at) || null
      });
    }

    const table = await leagueTable(env, clubId, month, rules);
    const snapshot = {
      month: month,
      rules: rules,
      table: table,
      closedBy: uid || null,
      reopen: reopenList
    };

    if (existingClosed) {
      await env.DB.prepare(
        'UPDATE league_months SET table_json = ?, closed_at = ? WHERE club_id = ? AND month = ?'
      ).bind(JSON.stringify(snapshot), ts, clubId, month).run();
    } else {
      await env.DB.prepare(
        'INSERT INTO league_months (club_id, month, table_json, closed_at) VALUES (?, ?, ?, ?)'
      ).bind(clubId, month, JSON.stringify(snapshot), ts).run();
    }

    return jsonRes({
      ok: true,
      month: month,
      closedAt: ts,
      table: table,
      reopen: reopenList
    });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 4) handlePlayerLeague(env, uid, body, now)
 *    Tối đa 3 CLB đang bật giải tháng, trả bảng tháng này + tháng trước (<= 4 truy vấn D1)
 * ============================================================================ */
async function handlePlayerLeague(env, uid, body, now) {
  const ts = leagueNow(now);
  const curMonth = leagueCurrentMonth(ts);
  const prevMonth = leaguePrevMonth(curMonth);

  // Truy vấn #1: lấy tối đa 3 CLB mà VĐV là thành viên và có bật giải tháng
  const clubRes = await env.DB.prepare(
    'SELECT l.club_id, MIN(l.player_id) AS player_id, c.club_name, cl.rules_json, cl.updated_at ' +
    'FROM players p ' +
    'JOIN club_player_links l ON l.gid = p.gid ' +
    'JOIN club_league cl ON cl.club_id = l.club_id AND cl.on_flag = 1 ' +
    'LEFT JOIN clubs c ON c.club_id = l.club_id ' +
    'WHERE p.account_uid = ? ' +
    'GROUP BY l.club_id ' +
    'ORDER BY cl.updated_at DESC, l.club_id ASC ' +
    'LIMIT 3'
  ).bind(uid).all();

  const clubRows = (clubRes && clubRes.results) ? clubRes.results : [];
  if (!clubRows.length) {
    return jsonRes({ ok: true, month: curMonth, prevMonth: prevMonth, clubs: [] });
  }

  const clubIds = clubRows.map((c) => c.club_id);
  const rulesByClub = Object.create(null);
  for (let i = 0; i < clubRows.length; i++) {
    rulesByClub[clubRows[i].club_id] = leagueParseRules(clubRows[i].rules_json);
  }

  // Truy vấn #2: kiểm tra bảng đã chốt của 2 tháng cho cả 3 CLB
  const ph = clubIds.map(() => '?').join(', ');
  const closedSql =
    'SELECT club_id, month, table_json, closed_at ' +
    'FROM league_months ' +
    'WHERE club_id IN (' + ph + ') AND month IN (?, ?)';
  const closedRes = await leagueBindMany(env.DB, closedSql, clubIds.concat([curMonth, prevMonth])).all();
  const closedMap = Object.create(null);
  const closedList = (closedRes && closedRes.results) ? closedRes.results : [];
  for (let i = 0; i < closedList.length; i++) {
    closedMap[closedList[i].club_id + '|' + closedList[i].month] = closedList[i];
  }

  // Truy vấn #3 & #4 (nếu cần): tính bảng trực tiếp cho các CLB chưa chốt ở tháng này / tháng trước
  const openCurIds = clubIds.filter((cid) => !closedMap[cid + '|' + curMonth]);
  const openPrevIds = clubIds.filter((cid) => !closedMap[cid + '|' + prevMonth]);

  const liveCur = openCurIds.length
    ? await leagueTablesForClubs(env, openCurIds, curMonth, rulesByClub)
    : Object.create(null);
  const livePrev = openPrevIds.length
    ? await leagueTablesForClubs(env, openPrevIds, prevMonth, rulesByClub)
    : Object.create(null);

  function buildMonthPack(clubRow, month, liveMap) {
    const cid = clubRow.club_id;
    const myPid = String(clubRow.player_id);
    const closedRow = closedMap[cid + '|' + month];
    let rawTable = [];
    let usedRules = rulesByClub[cid];
    let closed = false;
    let closedAt = null;

    if (closedRow) {
      const snap = parseObj(closedRow.table_json) || {};
      rawTable = Array.isArray(snap.table) ? snap.table : [];
      if (snap.rules) usedRules = leagueParseRules(snap.rules);
      closed = true;
      closedAt = Number(closedRow.closed_at) || null;
    } else {
      rawTable = liveMap[cid] || [];
    }

    let myRank = null;
    let myPlayed = 0;
    let myQualified = false;
    const table = rawTable.map(function (row, idx) {
      const rank = row.rank || (idx + 1);
      const isMine = String(row.playerId || '') === myPid;
      if (isMine) {
        myRank = rank;
        myPlayed = Number(row.played) || 0;
        myQualified = Boolean(row.qualified);
      }
      return {
        rank: rank,
        name: row.name,
        played: Number(row.played) || 0,
        won: Number(row.won) || 0,
        lost: Number(row.lost) || 0,
        points: Number(row.points) || 0,
        diff: Number(row.diff) || 0,
        winRate: Number(row.winRate) || 0,
        form: Array.isArray(row.form) ? row.form : [],
        qualified: Boolean(row.qualified),
        note: row.qualified ? '' : 'chưa đủ trận',
        mine: isMine
      };
    });

    const minM = usedRules.minMatches || 0;
    const needMatches = myRank !== null
      ? (myQualified ? 0 : Math.max(0, minM - myPlayed))
      : minM;

    return {
      month: month,
      closed: closed,
      closedAt: closedAt,
      rules: usedRules,
      myRank: myRank,
      totalPlayers: table.length,
      needMatches: needMatches,
      table: table
    };
  }

  const clubs = clubRows.map(function (cr) {
    return {
      clubId: cr.club_id,
      clubName: cr.club_name || cr.club_id,
      rules: rulesByClub[cr.club_id],
      current: buildMonthPack(cr, curMonth, liveCur),
      previous: buildMonthPack(cr, prevMonth, livePrev)
    };
  });

  return jsonRes({
    ok: true,
    month: curMonth,
    prevMonth: prevMonth,
    clubs: clubs
  });
}

/* ============================================================================
 * 5) handlePublicLeague(env, body, now?)
 *    Chỉ trả khi on_flag = 1; trả tên CLB, tháng, 10 hạng đầu (KHÔNG lộ playerId)
 * ============================================================================ */
async function handlePublicLeague(env, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const clubId = cleanText(b.clubId == null ? '' : b.clubId, 80);
  if (!clubId) {
    return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
  }

  const month = (b.month !== undefined && b.month !== null && b.month !== '')
    ? String(b.month).trim()
    : leagueCurrentMonth(now);
  if (!LEAGUE_MONTH_RE.test(month)) {
    return jsonRes({ ok: false, code: 'BAD_MONTH' }, 400);
  }

  // Truy vấn #1: kiểm tra CLB có bật giải tháng không
  const cfgRow = await env.DB.prepare(
    'SELECT cl.on_flag, cl.rules_json, c.club_name ' +
    'FROM club_league cl ' +
    'LEFT JOIN clubs c ON c.club_id = cl.club_id ' +
    'WHERE cl.club_id = ? LIMIT 1'
  ).bind(clubId).first();

  if (!cfgRow || Number(cfgRow.on_flag) !== 1) {
    return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
  }

  const rules = leagueParseRules(cfgRow.rules_json);

  // Truy vấn #2: kiểm tra tháng đã chốt chưa
  const closedRow = await env.DB.prepare(
    'SELECT table_json, closed_at FROM league_months WHERE club_id = ? AND month = ? LIMIT 1'
  ).bind(clubId, month).first();

  let fullTable = [];
  let closed = false;
  if (closedRow) {
    const snap = parseObj(closedRow.table_json) || {};
    fullTable = Array.isArray(snap.table) ? snap.table : [];
    closed = true;
  } else {
    // Truy vấn #3: tính bảng trực tiếp
    fullTable = await leagueTable(env, clubId, month, rules);
  }

  // Chỉ lấy 10 hạng đầu và tuyệt đối không xuất playerId
  const top = fullTable.slice(0, 10).map(function (row, idx) {
    return {
      rank: row.rank || (idx + 1),
      name: row.name,
      played: Number(row.played) || 0,
      won: Number(row.won) || 0,
      points: Number(row.points) || 0,
      qualified: Boolean(row.qualified)
    };
  });

  return jsonRes({
    ok: true,
    clubName: cfgRow.club_name || clubId,
    month: month,
    closed: closed,
    top: top
  });
}

/* ---------- Giải nội bộ CLB: gắn giải với CLB, mời thành viên (Gemini G16, Claude soát + nối route) ---------- */
/**
 * BadminPass — Khối máy chủ "Gắn giải đấu với CLB & Mời thành viên CLB"
 * Dán trực tiếp vào worker.js (Cloudflare Workers + D1 SQLite, ES2018, không dùng export default).
 *
 * Phụ thuộc có sẵn từ worker.js:
 *   - jsonRes(obj, status = 200) -> Response JSON
 *   - newPublicToken() -> chuỗi ngẫu nhiên 24 ký tự [A-Za-z0-9_-]
 *   - cleanText(v, max) -> chuỗi đã bỏ ký tự điều khiển, gộp khoảng trắng, cắt max
 *   - allowPerDay(env, key, max, now) -> Promise<boolean>
 *   - parseObj(str) -> JSON.parse an toàn, lỗi trả null
 *   - dateKeyDaysAgo(n) -> "YYYY-MM-DD"
 *
 * ============================================================================
 * HỢP ĐỒNG API
 * ============================================================================
 * 1) handleTourClub(env, uid, body, now)   (chỉ tournaments.owner_uid === uid)
 *    - action "attach" { tid, clubId }
 *      + Kiểm tra uid là owner/operator của clubId trong club_members -> ghi t_club.
 *      + Res: 200 { ok: true, tid, clubId }
 *    - action "detach" { tid }
 *      + Xoá dòng t_club của giải.
 *      + Res: 200 { ok: true, tid, clubId: null }
 *    - action "invite" { tid }
 *      + Giải phải đã gắn t_club và uid là owner/operator của CLB đó.
 *      + Giới hạn: allowPerDay(env, "tinv:" + tid, 3, now) -> vượt trả 429 TOO_MANY.
 *      + INSERT ... SELECT một câu (tối đa 300 thành viên đã nối tài khoản chưa có lời mời),
 *        đăng 1 thông báo vào club_notices: "🏆 <tên giải> – <ngày>: bấm Tham gia ở trang Tài khoản".
 *      + Res: 200 { ok: true, invited, total }
 *    - action "status" { tid }
 *      + Res: 200 { ok: true, clubId, clubName, join, decline, pending, list: [{ name, status, at }] }
 *      + KHÔNG trả uid trong danh sách.
 *
 * 2) handlePlayerTourInvites(env, uid, body, now)
 *    - action "list"
 *      + 30 lời mời gần nhất của uid (bỏ giải 'finished' quá 7 ngày).
 *      + Res: 200 { ok: true, invites: [{ tid, token, name, date, venue, clubName, status, regOpen, canAnswer, joinUrl }] }
 *    - action "answer" { tid, answer: "join" | "decline" }
 *      + Chỉ cho trả lời khi giải đang 'registration' hoặc 'draft' (khác -> 409 CLOSED).
 *      + Res: 200 { ok: true, status: "join", joinUrl: "https://app.badminpass.com/giai.html?t=<token>" }
 *             hoặc { ok: true, status: "decline" }
 *
 * 3) tourEloScope(env, tid) -> Promise<"club" | "open">
 *    - Trả "club" khi giải có t_club VÀ mọi VĐV đã xác minh trong t_entries (uid1, uid2)
 *      đều là thành viên đã nối tài khoản của CLB đó; ngược lại trả "open".
 * ============================================================================
 */

const TINVITE_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS t_club (tid TEXT PRIMARY KEY, club_id TEXT NOT NULL, created_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_t_club_club ON t_club (club_id)',
  'CREATE TABLE IF NOT EXISTS t_invites (tid TEXT NOT NULL, uid TEXT NOT NULL, club_id TEXT NOT NULL, status TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (tid, uid)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_t_invites_uid ON t_invites (uid, at)'
];

const TINVITE_MAX_BATCH = 300;
const TINVITE_MAX_PER_DAY = 3;
const TINVITE_FINISHED_KEEP_DAYS = 7;
const TINVITE_JOIN_BASE = 'https://app.badminpass.com/giai.html?t=';

/* ------------------------------ Tiện ích nội bộ ------------------------------ */

function tinvNow(now) {
  return (typeof now === 'number' && Number.isInteger(now) && now > 0) ? now : Date.now();
}

function tinvParseTourMeta(dataJson) {
  const d = parseObj(dataJson) || {};
  const info = (d.info && typeof d.info === 'object') ? d.info : d;
  return {
    name: cleanText(d.name || info.name || '', 120),
    date: cleanText(d.date || info.date || '', 20),
    venue: cleanText(d.venue || info.venue || '', 120),
    finishedAt: Number(d.finishedAt || info.finishedAt || 0) || 0
  };
}

function tinvIsFinishedExpired(tourStatus, meta, inviteAt, ts) {
  if (tourStatus !== 'finished') return false;
  const cutoffMs = ts - TINVITE_FINISHED_KEEP_DAYS * 86400000;
  if (meta.finishedAt > 0) {
    return meta.finishedAt < cutoffMs;
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(meta.date)) {
    const cutoffDay = dateKeyDaysAgo(TINVITE_FINISHED_KEEP_DAYS);
    return meta.date < cutoffDay;
  }
  return (Number(inviteAt) || 0) < cutoffMs;
}

async function tinvRequireTourOwner(env, uid, rawTid) {
  const tid = cleanText(rawTid == null ? '' : rawTid, 80);
  if (!tid) {
    return { err: jsonRes({ ok: false, code: 'BAD_TID' }, 400) };
  }
  const tour = await env.DB.prepare(
    'SELECT id, token, owner_uid, status, data_json FROM tournaments WHERE id = ? LIMIT 1'
  ).bind(tid).first();
  if (!tour) {
    return { err: jsonRes({ ok: false, code: 'NOT_FOUND' }, 404) };
  }
  if (tour.owner_uid !== uid) {
    return { err: jsonRes({ ok: false, code: 'NOT_OWNER' }, 403) };
  }
  return { tid: tid, tour: tour };
}

async function tinvIsClubStaff(env, clubId, uid) {
  const row = await env.DB.prepare(
    'SELECT role FROM club_members WHERE club_id = ? AND uid = ? AND role IN (\'owner\', \'operator\') LIMIT 1'
  ).bind(clubId, uid).first();
  return Boolean(row);
}

/* ============================================================================
 * 2) handleTourClub(env, uid, body, now)
 * ============================================================================ */
async function handleTourClub(env, uid, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = tinvNow(now);

  if (action !== 'attach' && action !== 'detach' && action !== 'invite' && action !== 'status') {
    return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
  }

  const owned = await tinvRequireTourOwner(env, uid, b.tid);
  if (owned.err) return owned.err;
  const tid = owned.tid;
  const tour = owned.tour;

  // --- action "attach": gắn giải với 1 CLB mà uid là owner/operator ---
  if (action === 'attach') {
    const clubId = cleanText(b.clubId == null ? '' : b.clubId, 80);
    if (!clubId) {
      return jsonRes({ ok: false, code: 'BAD_CLUB' }, 400);
    }
    const isStaff = await tinvIsClubStaff(env, clubId, uid);
    if (!isStaff) {
      return jsonRes({ ok: false, code: 'NOT_CLUB_STAFF' }, 403);
    }

    await env.DB.prepare(
      'INSERT INTO t_club (tid, club_id, created_at) VALUES (?, ?, ?) ' +
      'ON CONFLICT(tid) DO UPDATE SET club_id = excluded.club_id, created_at = excluded.created_at'
    ).bind(tid, clubId, ts).run();

    return jsonRes({ ok: true, tid: tid, clubId: clubId });
  }

  // --- action "detach": gỡ gắn CLB khỏi giải ---
  if (action === 'detach') {
    await env.DB.prepare(
      'DELETE FROM t_club WHERE tid = ?'
    ).bind(tid).run();
    return jsonRes({ ok: true, tid: tid, clubId: null });
  }

  // --- action "invite": tạo lời mời hàng loạt bằng 1 câu INSERT ... SELECT + đăng thông báo CLB ---
  if (action === 'invite') {
    const tc = await env.DB.prepare(
      'SELECT club_id FROM t_club WHERE tid = ? LIMIT 1'
    ).bind(tid).first();
    if (!tc || !tc.club_id) {
      return jsonRes({ ok: false, code: 'NO_CLUB' }, 400);
    }
    const clubId = tc.club_id;

    const isStaff = await tinvIsClubStaff(env, clubId, uid);
    if (!isStaff) {
      return jsonRes({ ok: false, code: 'NOT_CLUB_STAFF' }, 403);
    }

    const allowed = await allowPerDay(env, 'tinv:' + tid, TINVITE_MAX_PER_DAY, ts);
    if (!allowed) {
      return jsonRes({ ok: false, code: 'TOO_MANY' }, 429);
    }

    // Tạo lời mời cho mọi thành viên đã nối tài khoản của CLB chưa có lời mời (tối đa 300) trong 1 câu SQL
    const insRes = await env.DB.prepare(
      'INSERT OR IGNORE INTO t_invites (tid, uid, club_id, status, at) ' +
      'SELECT ?, p.account_uid, ?, \'pending\', ? ' +
      'FROM club_player_links l ' +
      'JOIN players p ON p.gid = l.gid ' +
      'LEFT JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id ' +
      'WHERE l.club_id = ? ' +
        'AND p.account_uid IS NOT NULL AND p.account_uid != \'\' ' +
        'AND (cp.deleted IS NULL OR cp.deleted = 0) ' +
        'AND NOT EXISTS (SELECT 1 FROM t_invites ti WHERE ti.tid = ? AND ti.uid = p.account_uid) ' +
      'GROUP BY p.account_uid ' +
      'LIMIT ?'
    ).bind(tid, clubId, ts, clubId, tid, TINVITE_MAX_BATCH).run();

    const invited = Number((insRes && insRes.meta && insRes.meta.changes) || 0);

    // Đăng 1 thông báo vào bảng club_notices của CLB
    const meta = tinvParseTourMeta(tour.data_json);
    const tName = meta.name || 'Giải đấu';
    const noticeBody = '🏆 ' + tName + (meta.date ? (' – ' + meta.date) : '') + ': bấm Tham gia ở trang Tài khoản';
    await env.DB.prepare(
      'INSERT INTO club_notices (id, club_id, body, author_uid, created_at) VALUES (?, ?, ?, ?, ?)'
    ).bind(newPublicToken(), clubId, noticeBody, uid || null, ts).run();

    if (invited > 0) await pushSafe(async () => {
      const rows = (await env.DB.prepare(
        "SELECT uid FROM t_invites WHERE tid = ? AND club_id = ? AND at = ? AND status = 'pending' LIMIT 200"
      ).bind(tid, clubId, ts).all()).results || [];
      if (rows.length) await pushNotify(env, rows.map(r => r.uid), 'tour_invite', { club: await clubNameOf(env, clubId), tour: tName, tag: tid }, ts);
    });

    const cntRow = await env.DB.prepare(
      'SELECT COUNT(*) AS total FROM t_invites WHERE tid = ? AND club_id = ?'
    ).bind(tid, clubId).first();
    const total = Number((cntRow && cntRow.total) || 0);

    return jsonRes({ ok: true, invited: invited, total: total });
  }

  // --- action "status": tổng hợp trạng thái lời mời cho người tạo giải (KHÔNG lộ uid) ---
  const tcRow = await env.DB.prepare(
    'SELECT tc.club_id, c.club_name ' +
    'FROM t_club tc ' +
    'LEFT JOIN clubs c ON c.club_id = tc.club_id ' +
    'WHERE tc.tid = ? LIMIT 1'
  ).bind(tid).first();

  if (!tcRow || !tcRow.club_id) {
    return jsonRes({
      ok: true,
      clubId: null,
      clubName: null,
      join: 0,
      decline: 0,
      pending: 0,
      list: []
    });
  }

  const clubId = tcRow.club_id;
  const rowsRes = await env.DB.prepare(
    'SELECT ti.status, ti.at, COALESCE(MAX(cp.name), \'?\') AS player_name ' +
    'FROM t_invites ti ' +
    'LEFT JOIN players p ON p.account_uid = ti.uid ' +
    'LEFT JOIN club_player_links l ON l.gid = p.gid AND l.club_id = ti.club_id ' +
    'LEFT JOIN club_players cp ON cp.club_id = ti.club_id AND cp.player_id = l.player_id ' +
    'WHERE ti.tid = ? AND ti.club_id = ? ' +
    'GROUP BY ti.uid ' +
    'ORDER BY CASE ti.status WHEN \'join\' THEN 0 WHEN \'pending\' THEN 1 ELSE 2 END ASC, ti.at DESC'
  ).bind(tid, clubId).all();

  const rawRows = (rowsRes && rowsRes.results) ? rowsRes.results : [];
  let joinCnt = 0;
  let declineCnt = 0;
  let pendingCnt = 0;
  const list = [];

  for (let i = 0; i < rawRows.length; i++) {
    const r = rawRows[i];
    if (r.status === 'join') joinCnt++;
    else if (r.status === 'decline') declineCnt++;
    else pendingCnt++;

    // Tuyệt đối không xuất uid ra danh sách
    list.push({
      name: cleanText(r.player_name || '?', 80) || '?',
      status: r.status,
      at: Number(r.at) || 0
    });
  }

  return jsonRes({
    ok: true,
    clubId: clubId,
    clubName: tcRow.club_name || clubId,
    join: joinCnt,
    decline: declineCnt,
    pending: pendingCnt,
    list: list
  });
}

/* ============================================================================
 * 3) handlePlayerTourInvites(env, uid, body, now)
 * ============================================================================ */
async function handlePlayerTourInvites(env, uid, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = tinvNow(now);

  if (action === 'list') {
    const res = await env.DB.prepare(
      'SELECT ti.tid, ti.club_id, ti.status AS invite_status, ti.at, ' +
        't.token, t.status AS tour_status, t.data_json, ' +
        'c.club_name ' +
      'FROM t_invites ti ' +
      'JOIN tournaments t ON t.id = ti.tid ' +
      'LEFT JOIN clubs c ON c.club_id = ti.club_id ' +
      'WHERE ti.uid = ? ' +
      'ORDER BY ti.at DESC ' +
      'LIMIT 60'
    ).bind(uid).all();

    const rawRows = (res && res.results) ? res.results : [];
    const invites = [];

    for (let i = 0; i < rawRows.length && invites.length < 30; i++) {
      const r = rawRows[i];
      const meta = tinvParseTourMeta(r.data_json);
      if (tinvIsFinishedExpired(r.tour_status, meta, r.at, ts)) {
        continue;
      }
      invites.push({
        tid: r.tid,
        token: r.token,
        name: meta.name,
        date: meta.date,
        venue: meta.venue,
        clubName: r.club_name || r.club_id,
        status: r.invite_status,
        regOpen: r.tour_status === 'registration',
        canAnswer: r.tour_status === 'registration' || r.tour_status === 'draft',
        joinUrl: TINVITE_JOIN_BASE + encodeURIComponent(r.token)
      });
    }

    return jsonRes({ ok: true, invites: invites });
  }

  if (action === 'answer') {
    const tid = cleanText(b.tid == null ? '' : b.tid, 80);
    const answer = typeof b.answer === 'string' ? b.answer.trim() : '';
    if (!tid) {
      return jsonRes({ ok: false, code: 'BAD_TID' }, 400);
    }
    if (answer !== 'join' && answer !== 'decline') {
      return jsonRes({ ok: false, code: 'BAD_ANSWER' }, 400);
    }

    const row = await env.DB.prepare(
      'SELECT ti.status AS invite_status, t.token, t.status AS tour_status ' +
      'FROM t_invites ti ' +
      'JOIN tournaments t ON t.id = ti.tid ' +
      'WHERE ti.tid = ? AND ti.uid = ? ' +
      'LIMIT 1'
    ).bind(tid, uid).first();

    if (!row) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }
    if (row.tour_status !== 'registration' && row.tour_status !== 'draft') {
      return jsonRes({ ok: false, code: 'CLOSED' }, 409);
    }

    await env.DB.prepare(
      'UPDATE t_invites SET status = ?, at = ? WHERE tid = ? AND uid = ?'
    ).bind(answer, ts, tid, uid).run();

    if (answer === 'join') {
      return jsonRes({
        ok: true,
        status: 'join',
        joinUrl: TINVITE_JOIN_BASE + encodeURIComponent(row.token)
      });
    }
    return jsonRes({ ok: true, status: 'decline' });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 4) tourEloScope(env, tid) -> Promise<'club' | 'open'>
 *    'club' khi giải có t_club VÀ mọi VĐV đã xác minh trong t_entries (uid1, uid2)
 *    đều là thành viên đã nối tài khoản của CLB đó; còn lại 'open'.
 * ============================================================================ */
async function tourEloScope(env, tid) {
  const cleanTid = cleanText(tid == null ? '' : tid, 80);
  if (!cleanTid) return 'open';

  const tc = await env.DB.prepare(
    'SELECT club_id FROM t_club WHERE tid = ? LIMIT 1'
  ).bind(cleanTid).first();
  if (!tc || !tc.club_id) {
    return 'open';
  }

  const clubId = tc.club_id;
  const clubCte =
    'club_uids AS (' +
      'SELECT DISTINCT p.account_uid AS uid ' +
      'FROM club_player_links l ' +
      'JOIN players p ON p.gid = l.gid ' +
      'LEFT JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id ' +
      'WHERE l.club_id = ? ' +
        'AND p.account_uid IS NOT NULL AND p.account_uid != \'\' ' +
        'AND (cp.deleted IS NULL OR cp.deleted = 0)' +
    ') ';

  const sqlWithStatus =
    'WITH entry_uids AS (' +
      'SELECT uid1 AS uid FROM t_entries WHERE tid = ? AND uid1 IS NOT NULL AND uid1 != \'\' AND (status IS NULL OR status NOT IN (\'rejected\', \'withdrawn\')) ' +
      'UNION ' +
      'SELECT uid2 AS uid FROM t_entries WHERE tid = ? AND uid2 IS NOT NULL AND uid2 != \'\' AND (status IS NULL OR status NOT IN (\'rejected\', \'withdrawn\'))' +
    '), ' + clubCte +
    'SELECT (SELECT COUNT(*) FROM entry_uids e WHERE NOT EXISTS (SELECT 1 FROM club_uids c WHERE c.uid = e.uid)) AS outside_cnt';

  const sqlMinimal =
    'WITH entry_uids AS (' +
      'SELECT uid1 AS uid FROM t_entries WHERE tid = ? AND uid1 IS NOT NULL AND uid1 != \'\' ' +
      'UNION ' +
      'SELECT uid2 AS uid FROM t_entries WHERE tid = ? AND uid2 IS NOT NULL AND uid2 != \'\'' +
    '), ' + clubCte +
    'SELECT (SELECT COUNT(*) FROM entry_uids e WHERE NOT EXISTS (SELECT 1 FROM club_uids c WHERE c.uid = e.uid)) AS outside_cnt';

  let row = null;
  try {
    row = await env.DB.prepare(sqlWithStatus).bind(cleanTid, cleanTid, clubId).first();
  } catch (err) {
    const msg = String((err && err.message) || err || '');
    if (/no such column/i.test(msg)) {
      row = await env.DB.prepare(sqlMinimal).bind(cleanTid, cleanTid, clubId).first();
    } else if (/no such table/i.test(msg)) {
      return 'club';
    } else {
      throw err;
    }
  }

  return (row && Number(row.outside_cnt) === 0) ? 'club' : 'open';
}

/**
 * Giải nội bộ → Elo CLB. Mỗi trận ĐÔI đã xong (không tính trận bỏ cuộc) mà cả 4 VĐV đều nối được với thành viên
 * của CLB gắn với giải được ghi vào club_matches với ext = "tour": app CLB đưa thẳng vào lịch sử, tính Elo như trận
 * thường (không nửa Elo), không tính tiền, không xếp lượt; máy chủ không đưa vào match_players (không tính 2 lần
 * vào Điểm BadminPass). Mã trận cố định theo giải + trận nên chạy lại không nhân đôi. 1 câu ghi cho cả giải.
 */
async function tourClubImport(env, tid, now) {
  const tc = await env.DB.prepare(
    "SELECT tc.club_id, c.club_name FROM t_club tc LEFT JOIN clubs c ON c.club_id = tc.club_id WHERE tc.tid = ? LIMIT 1"
  ).bind(tid).first();
  if (!tc || !tc.club_id) return null;
  const T = await tourLoad(env, tid);
  if (!T) return null;
  const kindOf = new Map(T.events.map(e => [e.id, e.kind]));
  const ent = new Map(T.entries.map(e => [e.id, parseObj(e.data_json) || {}]));
  const done = T.matches.filter(m => m.status === "done" && m.a && m.b && (m.winner === "a" || m.winner === "b") && tDoubles(kindOf.get(m.event_id)));
  const uidsOf = id => ((ent.get(id) || {}).players || []).map(p => (p && typeof p.uid === "string") ? p.uid : "");
  const uids = [...new Set(done.flatMap(m => uidsOf(m.a).concat(uidsOf(m.b))).filter(Boolean))];
  const club = tc.club_name || tc.club_id;
  if (!uids.length) return { club, n: 0, total: done.length };
  const rows = await inChunks(uids, part => env.DB.prepare(
    `SELECT p.account_uid AS uid, l.player_id, cp.name FROM club_player_links l
     JOIN players p ON p.gid = l.gid
     JOIN club_players cp ON cp.club_id = l.club_id AND cp.player_id = l.player_id
     WHERE l.club_id = ? AND cp.deleted = 0 AND p.account_uid IN (${part.map(() => "?").join(",")})
     ORDER BY l.linked_at`
  ).bind(tc.club_id, ...part).all().then(r => r.results || []));
  const member = new Map();
  for (const r of rows) if (!member.has(r.uid)) member.set(r.uid, { pid: r.player_id, name: r.name || "?" });
  // Ngày của trận: ngày giải (không sau hôm nay, giờ Việt Nam)
  const todayVN = new Date(now + 7 * 3600 * 1000).toISOString().slice(0, 10);
  const day = isDateKey(T.info.date) && T.info.date <= todayVN ? T.info.date : todayVN;
  const tourName = cleanText(T.info.name, 80);
  const list = [];
  for (const m of done) {
    const A = uidsOf(m.a).map(u => member.get(u)), B = uidsOf(m.b).map(u => member.get(u));
    if (A.length !== 2 || B.length !== 2 || A.concat(B).some(x => !x)) continue;
    if (new Set(A.concat(B).map(x => x.pid)).size !== 4) continue;
    const games = (parseArr(m.games_json) || []).filter(g => Array.isArray(g) && g.length === 2);
    const sa = games.length ? games.reduce((s, g) => s + (Number(g[0]) || 0), 0) : null;
    const sb = games.length ? games.reduce((s, g) => s + (Number(g[1]) || 0), 0) : null;
    const at = Number(m.updated_at) || now;
    list.push({
      id: "t" + (await sha256Hex(tid + "|" + m.id)).slice(0, 15), date: day, round: 1, court: 0, status: "done",
      a: A.map(x => x.pid), b: B.map(x => x.pid), aNames: A.map(x => x.name), bNames: B.map(x => x.name),
      sa, sb, win: m.winner, ext: "tour", tour: tourName, tid, at, doneAt: at
    });
  }
  if (list.length) {
    await env.DB.prepare(
      `INSERT INTO club_matches (club_id, match_id, match_date, round_num, court_num, status, a_json, b_json, sa, sb, win_side, deleted, updated_at, data_json)
       SELECT ?1, json_extract(j.value, '$.id'), json_extract(j.value, '$.date'), 1, NULL, 'done', json_extract(j.value, '$.a'), json_extract(j.value, '$.b'),
         json_extract(j.value, '$.sa'), json_extract(j.value, '$.sb'), json_extract(j.value, '$.win'), 0, ?2, j.value
       FROM json_each(?3) j WHERE 1
       ON CONFLICT(club_id, match_id) DO UPDATE SET match_date = excluded.match_date, status = excluded.status, a_json = excluded.a_json,
         b_json = excluded.b_json, sa = excluded.sa, sb = excluded.sb, win_side = excluded.win_side, deleted = 0,
         updated_at = excluded.updated_at, data_json = excluded.data_json`
    ).bind(tc.club_id, now, JSON.stringify(list)).run();
  }
  return { club, n: list.length, total: done.length };
}

AUTO_SCHEMA.push(...EXPORT_SCHEMA, ...LEAGUE_SCHEMA, ...TINVITE_SCHEMA);

/* =====================================================================================================
 * Đợt G20–G23 (Gemini viết theo đề, Claude soát, nối và kiểm thử):
 *  - webpush.js: gửi thông báo đẩy (RFC 8291/8188/8292, chỉ WebCrypto + fetch, chặn địa chỉ lạ)
 *  - push-server.js: đăng ký máy, hàng đợi thông báo, gửi dần (Claude sửa giới hạn 40/ngày thành 1 truy vấn)
 *  - sepay-server.js: tự xác nhận chuyển khoản qua SePay (tuỳ chọn của từng CLB, đúng mã + đúng số tiền)
 *  - avatar-server.js: ảnh đại diện, dữ liệu ảnh ở D1 riêng (binding AVATARS)
 * ===================================================================================================== */
/**
 * BadminPass — Thư viện gửi Web Push (RFC 8291 + RFC 8188 + RFC 8292 + RFC 8030)
 * - Chạy trực tiếp trên Cloudflare Workers và Node 22+, CHỈ dùng WebCrypto (crypto.subtle) và fetch.
 * - Không dùng import/export ES module, không dùng Buffer, không dùng require -> dán thẳng vào worker.js.
 * - Xuất module.exports khi chạy trên Node để chạy bộ kiểm thử độc lập (webpush.test.js).
 */

const WP_B64U_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const WP_B64U_REV = (function () {
  const tbl = new Int8Array(128);
  tbl.fill(-1);
  for (let i = 0; i < WP_B64U_CHARS.length; i++) {
    tbl[WP_B64U_CHARS.charCodeAt(i)] = i;
  }
  return tbl;
})();

const WP_ENC = new TextEncoder();
const WP_INFO_WEBPUSH = WP_ENC.encode('WebPush: info\0');
const WP_INFO_CEK = WP_ENC.encode('Content-Encoding: aes128gcm\0');
const WP_INFO_NONCE = WP_ENC.encode('Content-Encoding: nonce\0');

const WP_RECORD_SIZE = 4096;
const WP_MAX_PLAINTEXT = 3000;
const WP_JWT_TTL_SEC = 12 * 3600;
const WP_JWT_REFRESH_MARGIN_SEC = 3600;
const WP_TOPIC_RE = /^[A-Za-z0-9_-]{1,32}$/;
const WP_URGENCY_SET = new Set(['very-low', 'low', 'normal', 'high']);

// Bộ nhớ đệm theo isolate: nhập khoá riêng VAPID 1 lần và tái sử dụng JWT theo aud
const _wpKeyCache = new Map();
const _wpJwtCache = new Map();

/* ============================================================================
 * 1) b64u(bytes) / b64uDecode(str) — Base64url không có dấu "="
 * ============================================================================ */

function b64u(bytes) {
  let u8;
  if (bytes instanceof Uint8Array) {
    u8 = bytes;
  } else if (bytes instanceof ArrayBuffer) {
    u8 = new Uint8Array(bytes);
  } else if (ArrayBuffer.isView(bytes)) {
    u8 = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  } else {
    throw new Error('BAD_BYTES');
  }

  let out = '';
  const len = u8.length;
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const a = u8[i];
    const b = u8[i + 1];
    const c = u8[i + 2];
    out +=
      WP_B64U_CHARS[a >> 2] +
      WP_B64U_CHARS[((a & 3) << 4) | (b >> 4)] +
      WP_B64U_CHARS[((b & 15) << 2) | (c >> 6)] +
      WP_B64U_CHARS[c & 63];
  }
  const rem = len - i;
  if (rem === 1) {
    const a = u8[i];
    out += WP_B64U_CHARS[a >> 2] + WP_B64U_CHARS[(a & 3) << 4];
  } else if (rem === 2) {
    const a = u8[i];
    const b = u8[i + 1];
    out +=
      WP_B64U_CHARS[a >> 2] +
      WP_B64U_CHARS[((a & 3) << 4) | (b >> 4)] +
      WP_B64U_CHARS[(b & 15) << 2];
  }
  return out;
}

function b64uDecode(str) {
  if (typeof str !== 'string') {
    throw new Error('BAD_BASE64URL');
  }
  const clean = str.trim().replace(/=+$/, '');
  const len = clean.length;
  if (len === 0) return new Uint8Array(0);
  const rem = len & 3;
  if (rem === 1) {
    throw new Error('BAD_BASE64URL');
  }

  const outLen = (len >> 2) * 3 + (rem === 2 ? 1 : (rem === 3 ? 2 : 0));
  const out = new Uint8Array(outLen);
  let oi = 0;
  let i = 0;

  function valAt(idx) {
    const code = clean.charCodeAt(idx);
    if (code >= 128) throw new Error('BAD_BASE64URL');
    const v = WP_B64U_REV[code];
    if (v < 0) throw new Error('BAD_BASE64URL');
    return v;
  }

  for (; i + 3 < len; i += 4) {
    const v0 = valAt(i);
    const v1 = valAt(i + 1);
    const v2 = valAt(i + 2);
    const v3 = valAt(i + 3);
    out[oi++] = (v0 << 2) | (v1 >> 4);
    out[oi++] = ((v1 & 15) << 4) | (v2 >> 2);
    out[oi++] = ((v2 & 3) << 6) | v3;
  }

  if (rem === 2) {
    const v0 = valAt(i);
    const v1 = valAt(i + 1);
    out[oi++] = (v0 << 2) | (v1 >> 4);
  } else if (rem === 3) {
    const v0 = valAt(i);
    const v1 = valAt(i + 1);
    const v2 = valAt(i + 2);
    out[oi++] = (v0 << 2) | (v1 >> 4);
    out[oi++] = ((v1 & 15) << 4) | (v2 >> 2);
  }

  return out;
}

function wpConcat(parts) {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].length;
  const out = new Uint8Array(total);
  let off = 0;
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i], off);
    off += parts[i].length;
  }
  return out;
}

function wpNowMs(now) {
  return (typeof now === 'number' && Number.isFinite(now) && now > 0) ? now : Date.now();
}

/* ============================================================================
 * 2) vapidKeys(publicB64u, privateB64u) -> Promise<{ pub: Uint8Array(65), priv: CryptoKey }>
 * ============================================================================ */

async function vapidKeys(publicB64u, privateB64u) {
  if (typeof publicB64u !== 'string' || typeof privateB64u !== 'string') {
    throw new Error('BAD_VAPID_KEYS');
  }
  const pubClean = publicB64u.trim().replace(/=+$/, '');
  const privClean = privateB64u.trim().replace(/=+$/, '');
  const cacheKey = pubClean + ':' + privClean;

  const cached = _wpKeyCache.get(cacheKey);
  if (cached) return cached;

  const pub = b64uDecode(pubClean);
  if (pub.length !== 65 || pub[0] !== 0x04) {
    throw new Error('BAD_VAPID_PUBLIC_KEY');
  }
  const privBytes = b64uDecode(privClean);
  if (privBytes.length !== 32) {
    throw new Error('BAD_VAPID_PRIVATE_KEY');
  }

  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    x: b64u(pub.subarray(1, 33)),
    y: b64u(pub.subarray(33, 65)),
    d: b64u(privBytes)
  };

  const promise = crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  ).then(function (priv) {
    return { pub: pub, priv: priv };
  }, function (err) {
    _wpKeyCache.delete(cacheKey);
    throw err;
  });

  if (_wpKeyCache.size >= 16) _wpKeyCache.clear();
  _wpKeyCache.set(cacheKey, promise);
  return promise;
}

/* ============================================================================
 * 3) vapidAuth(endpoint, keys, subject, now) -> Promise<string>
 *    Trả "vapid t=<JWT>, k=<publicB64u>" (RFC 8292, lưu đệm JWT theo aud)
 * ============================================================================ */

async function vapidAuth(endpoint, keys, subject, now) {
  if (!keys || !(keys.pub instanceof Uint8Array) || keys.pub.length !== 65 || !keys.priv) {
    throw new Error('BAD_VAPID_KEYS');
  }
  if (typeof subject !== 'string' || !subject.trim()) {
    throw new Error('BAD_VAPID_SUBJECT');
  }

  let aud;
  try {
    aud = new URL(String(endpoint)).origin;
  } catch (e) {
    throw new Error('BAD_ENDPOINT');
  }
  if (!aud || aud === 'null') {
    throw new Error('BAD_ENDPOINT');
  }

  const pubB64u = b64u(keys.pub);
  const subClean = subject.trim();
  const nowSec = Math.floor(wpNowMs(now) / 1000);
  const cacheKey = aud + '|' + subClean + '|' + pubB64u;

  const cached = _wpJwtCache.get(cacheKey);
  if (cached) {
    const remaining = cached.exp - nowSec;
    if (remaining >= WP_JWT_REFRESH_MARGIN_SEC && remaining <= WP_JWT_TTL_SEC + 60) {
      return 'vapid t=' + cached.jwt + ', k=' + pubB64u;
    }
  }

  const exp = nowSec + WP_JWT_TTL_SEC;
  const headerB64 = b64u(WP_ENC.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const payloadB64 = b64u(WP_ENC.encode(JSON.stringify({ aud: aud, exp: exp, sub: subClean })));
  const signingInput = headerB64 + '.' + payloadB64;

  // WebCrypto ECDSA P-256 SHA-256 trả trực tiếp r||s 64 byte (IEEE P1363), không cần chuyển DER
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    keys.priv,
    WP_ENC.encode(signingInput)
  );
  const jwt = signingInput + '.' + b64u(new Uint8Array(sigBuf));

  if (_wpJwtCache.size >= 64) _wpJwtCache.clear();
  _wpJwtCache.set(cacheKey, { jwt: jwt, exp: exp });

  return 'vapid t=' + jwt + ', k=' + pubB64u;
}

/* ============================================================================
 * 4) encryptPayload(plaintext, sub, opts) -> Promise<Uint8Array>
 *    Mã hoá aes128gcm (RFC 8291 §3.3–3.4 + RFC 8188), 1 bản ghi duy nhất
 * ============================================================================ */

async function encryptPayload(plaintext, sub, opts) {
  let plainBytes;
  if (typeof plaintext === 'string') {
    plainBytes = WP_ENC.encode(plaintext);
  } else if (plaintext instanceof Uint8Array) {
    plainBytes = plaintext;
  } else if (plaintext instanceof ArrayBuffer) {
    plainBytes = new Uint8Array(plaintext);
  } else {
    throw new Error('BAD_PLAINTEXT');
  }

  if (plainBytes.length > WP_MAX_PLAINTEXT) {
    const err = new Error('PAYLOAD_TOO_LARGE');
    err.code = 'PAYLOAD_TOO_LARGE';
    throw err;
  }

  if (!sub || !sub.keys || typeof sub.keys.p256dh !== 'string' || typeof sub.keys.auth !== 'string') {
    throw new Error('BAD_SUBSCRIPTION');
  }

  const uaPublic = b64uDecode(sub.keys.p256dh);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('BAD_UA_PUBLIC_KEY');
  }
  const authSecret = b64uDecode(sub.keys.auth);
  if (authSecret.length !== 16) {
    throw new Error('BAD_AUTH_SECRET');
  }

  const o = opts || {};

  // 1. Lấy hoặc sinh cặp khoá ECDH tạm (as_public 65 byte + as_private)
  let asPublic;
  let asPrivateKey;
  if (o.asKeyPair) {
    const kp = o.asKeyPair;
    if (!(kp.publicKey instanceof Uint8Array) || kp.publicKey.length !== 65 || kp.publicKey[0] !== 0x04) {
      throw new Error('BAD_AS_PUBLIC_KEY');
    }
    asPublic = kp.publicKey;
    if (kp.privateKey) {
      asPrivateKey = kp.privateKey;
    } else if (kp.privateJwk && typeof kp.privateJwk === 'object') {
      const srcJwk = kp.privateJwk;
      const ecdhJwk = {
        kty: srcJwk.kty || 'EC',
        crv: srcJwk.crv || 'P-256',
        x: srcJwk.x || b64u(asPublic.subarray(1, 33)),
        y: srcJwk.y || b64u(asPublic.subarray(33, 65)),
        d: srcJwk.d
      };
      asPrivateKey = await crypto.subtle.importKey(
        'jwk',
        ecdhJwk,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        ['deriveBits']
      );
    } else {
      throw new Error('BAD_AS_PRIVATE_KEY');
    }
  } else {
    const gen = await crypto.subtle.generateKey(
      { name: 'ECDH', namedCurve: 'P-256' },
      false,
      ['deriveBits']
    );
    asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', gen.publicKey));
    asPrivateKey = gen.privateKey;
  }

  // 2. Lấy hoặc sinh salt 16 byte
  let salt;
  if (o.salt !== undefined) {
    if (!(o.salt instanceof Uint8Array) || o.salt.length !== 16) {
      throw new Error('BAD_SALT');
    }
    salt = o.salt;
  } else {
    salt = new Uint8Array(16);
    crypto.getRandomValues(salt);
  }

  // 3. ECDH(as_private, ua_public) -> ecdh_secret (32 byte)
  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    uaPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );
  const ecdhSecret = await crypto.subtle.deriveBits(
    { name: 'ECDH', public: uaPublicKey },
    asPrivateKey,
    256
  );

  // 4. RFC 8291 §3.3: PRK_key = HKDF-Extract(auth_secret, ecdh_secret), IKM = HKDF-Expand(PRK_key, key_info, 32)
  const keyInfo = wpConcat([WP_INFO_WEBPUSH, uaPublic, asPublic]);
  const ecdhHkdfKey = await crypto.subtle.importKey('raw', ecdhSecret, 'HKDF', false, ['deriveBits']);
  const ikm = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: authSecret, info: keyInfo },
    ecdhHkdfKey,
    256
  );

  // 5. RFC 8188: PRK = HKDF-Extract(salt, IKM) -> CEK (16 byte) & NONCE (12 byte)
  const ikmHkdfKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveKey', 'deriveBits']);
  const cekKey = await crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: salt, info: WP_INFO_CEK },
    ikmHkdfKey,
    { name: 'AES-GCM', length: 128 },
    false,
    ['encrypt']
  );
  const nonce = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt: salt, info: WP_INFO_NONCE },
    ikmHkdfKey,
    96
  );

  // 6. Bản rõ + 0x02 (dấu bản ghi cuối) -> AES-128-GCM
  const padded = new Uint8Array(plainBytes.length + 1);
  padded.set(plainBytes, 0);
  padded[plainBytes.length] = 0x02;

  const cipherBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: 128 },
    cekKey,
    padded
  );
  const ciphertext = new Uint8Array(cipherBuf);

  // 7. Header RFC 8188 (86 byte): salt(16) || rs(4, big-endian 4096) || idlen(1 = 65) || as_public(65)
  const header = new Uint8Array(86);
  header.set(salt, 0);
  const dv = new DataView(header.buffer, header.byteOffset, header.byteLength);
  dv.setUint32(16, WP_RECORD_SIZE, false);
  header[20] = 65;
  header.set(asPublic, 21);

  return wpConcat([header, ciphertext]);
}

/* ============================================================================
 * 5a) isAllowedEndpoint(url) — Chặn SSRF, chỉ cho phép các Push Service chuẩn
 * ============================================================================ */

const WP_EXACT_HOSTS = new Set([
  'fcm.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com'
]);

const WP_SUBDOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function wpIsValidSubdomainOf(host, suffix) {
  if (!host.endsWith(suffix)) return false;
  const prefix = host.slice(0, host.length - suffix.length);
  if (!prefix) return false;
  const labels = prefix.split('.');
  for (let i = 0; i < labels.length; i++) {
    if (!WP_SUBDOMAIN_LABEL_RE.test(labels[i])) return false;
  }
  return true;
}

function isAllowedEndpoint(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  let u;
  try {
    u = new URL(url);
  } catch (e) {
    return false;
  }
  if (u.protocol !== 'https:') return false;
  if (u.username || u.password) return false;
  if (u.port && u.port !== '443') return false;

  const host = u.hostname.toLowerCase();
  if (!host) return false;
  if (WP_EXACT_HOSTS.has(host)) return true;
  if (wpIsValidSubdomainOf(host, '.push.apple.com')) return true;
  if (wpIsValidSubdomainOf(host, '.notify.windows.com')) return true;
  return false;
}

/* ============================================================================
 * 5b) sendPush(sub, payloadObj, opts) -> Promise<{ ok, status, gone, retry }>
 * ============================================================================ */

async function sendPush(sub, payloadObj, opts) {
  if (!sub || typeof sub.endpoint !== 'string' || !isAllowedEndpoint(sub.endpoint)) {
    return { ok: false, status: 0, gone: true, retry: false };
  }

  const o = opts || {};
  const fetchFn = typeof o.fetchFn === 'function' ? o.fetchFn : fetch;
  const ttl = (typeof o.ttl === 'number' && Number.isInteger(o.ttl) && o.ttl >= 0) ? o.ttl : 86400;
  const urgency = (typeof o.urgency === 'string' && WP_URGENCY_SET.has(o.urgency)) ? o.urgency : 'normal';

  let topic = null;
  if (o.topic !== undefined && o.topic !== null && o.topic !== '') {
    if (typeof o.topic !== 'string' || !WP_TOPIC_RE.test(o.topic)) {
      throw new Error('BAD_TOPIC');
    }
    topic = o.topic;
  }

  let plaintext;
  if (typeof payloadObj === 'string' || payloadObj instanceof Uint8Array || payloadObj instanceof ArrayBuffer) {
    plaintext = payloadObj;
  } else {
    plaintext = JSON.stringify(payloadObj == null ? {} : payloadObj);
  }

  const keys = o.keys;
  if (!keys || !keys.priv || !keys.pub) {
    throw new Error('BAD_VAPID_KEYS');
  }
  const effectiveKeys = (typeof o.publicB64u === 'string' && o.publicB64u.trim())
    ? { pub: b64uDecode(o.publicB64u), priv: keys.priv }
    : keys;

  const results = await Promise.all([
    encryptPayload(plaintext, sub, o.encryptOpts),
    vapidAuth(sub.endpoint, effectiveKeys, o.subject, o.now)
  ]);

  const body = results[0];
  const authHeader = results[1];

  const headers = {
    'Authorization': authHeader,
    'Content-Encoding': 'aes128gcm',
    'Content-Type': 'application/octet-stream',
    'TTL': String(ttl),
    'Urgency': urgency
  };
  if (topic) {
    headers['Topic'] = topic;
  }

  let res;
  try {
    res = await fetchFn(sub.endpoint, {
      method: 'POST',
      headers: headers,
      body: body,
      redirect: 'manual'
    });
  } catch (err) {
    return { ok: false, status: 0, gone: false, retry: true };
  }

  const status = Number(res && res.status) || 0;
  if (status === 200 || status === 201 || status === 202) {
    return { ok: true, status: status, gone: false, retry: false };
  }
  if (status === 404 || status === 410) {
    return { ok: false, status: status, gone: true, retry: false };
  }
  if (status === 429 || status >= 500 || status === 0) {
    return { ok: false, status: status, gone: false, retry: true };
  }
  return { ok: false, status: status, gone: false, retry: false };
}

/**
 * BadminPass — Khối xử lý máy chủ Web Push (dán vào worker.js ngay sau webpush.js)
 * - Không dùng export default, không dùng import/export ES module, không tự kiểm tra đăng nhập.
 * - Phụ thuộc có sẵn từ worker.js:
 *     jsonRes(obj, status=200), newPublicToken(), cleanText(v, max), parseObj(str),
 *     allowPerDay(env, key, max, now), sha256Hex(text), inChunks(ids, fn)
 * - Phụ thuộc có sẵn từ webpush.js:
 *     b64uDecode(str), vapidKeys(pub, priv), isAllowedEndpoint(url), sendPush(sub, payload, opts)
 *
 * Biến môi trường:
 *   env.VAPID_PUBLIC_KEY, env.VAPID_PRIVATE_KEY (base64url)
 *   Thiếu khoá -> mọi hàm gửi bỏ qua yên lặng; handlePlayerPush trả { ok: false, code: 'PUSH_OFF' }.
 */

const PUSH_SUBJECT = 'mailto:touanfamu@gmail.com';

const PUSH_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS push_subs (id TEXT PRIMARY KEY, uid TEXT NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL DEFAULT \'vi\', prefs TEXT NOT NULL, label TEXT, created_at INTEGER NOT NULL, last_ok_at INTEGER, fails INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_push_subs_uid ON push_subs (uid)',
  'CREATE TABLE IF NOT EXISTS push_outbox (id TEXT PRIMARY KEY, uid TEXT NOT NULL, kind TEXT NOT NULL, data_json TEXT NOT NULL, created_at INTEGER NOT NULL, next_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_push_outbox_next ON push_outbox (next_at)',
  // Claude: đếm số thông báo mỗi người mỗi ngày (giờ Việt Nam) trong 1 truy vấn, thay cho allowPerDay từng người
  // (allowPerDay tốn 2 truy vấn/người: gửi tiền cho CLB 30 người sẽ vượt giới hạn 50 truy vấn của gói miễn phí)
  'CREATE TABLE IF NOT EXISTS push_daily (uid TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (uid, day)) WITHOUT ROWID'
];

const PUSH_MAX_DEVICES_PER_UID = 6;
const PUSH_MAX_NOTIFY_UIDS = 200;
const PUSH_MAX_NOTIFY_PER_DAY = 40;
const PUSH_MAX_SUB_PER_DAY = 30;
const PUSH_MAX_TEST_PER_DAY = 5;
const PUSH_MAX_AGE_MS = 24 * 3600 * 1000;
const PUSH_MAX_RETRIES = 3;
const PUSH_MAX_NONRETRY_FAILS = 5;
const PUSH_RETRY_DELAYS_MS = [60 * 1000, 5 * 60 * 1000, 30 * 60 * 1000];
const PUSH_MAX_TEXT_LEN = 120;

const PUSH_DEFAULT_PREFS = Object.freeze({
  bills: true,
  tour: true,
  msgs: true,
  club: true
});

/**
 * Cấu hình 9 loại thông báo: nhóm prefs (null = luôn gửi), đường dẫn mở khi bấm, độ ưu tiên.
 */
const PUSH_KINDS = Object.freeze({
  bill_new:      { pref: 'bills', url: '/account.html?go=bills', urgency: 'normal' },
  bill_paid:     { pref: 'bills', url: '/account.html?go=bills', urgency: 'normal' },
  tour_invite:   { pref: 'tour',  url: '/account.html?go=tour',  urgency: 'normal' },
  msg_club:      { pref: 'msgs',  url: '/account.html?go=msgs',  urgency: 'normal' },
  bill_reported: { pref: 'club',  url: '/?go=bill',              urgency: 'high' },
  bill_mismatch: { pref: 'club',  url: '/?go=bill',              urgency: 'high' },
  msg_member:    { pref: 'club',  url: '/?go=msgs',              urgency: 'normal' },
  join_req:      { pref: 'club',  url: '/?go=stats',             urgency: 'normal' },
  owner_new:     { pref: 'club',  url: '/?acct=1',               urgency: 'normal' },
  test:          { pref: null,    url: '/account.html',          urgency: 'high' }
});

/**
 * Bảng chuỗi thông báo 3 ngôn ngữ (vi / en / ja), mặc định vi. Không chứa HTML.
 */
const PUSH_T = {
  vi: {
    bill_new_t: '💳 Tiền sân {club}',
    bill_new_b: 'Khoản {amount} ngày {day}. Bấm để xem mã QR chuyển khoản.',
    bill_paid_t: '✅ Đã xác nhận tiền sân',
    bill_paid_b: '{club} đã xác nhận nhận {amount} của bạn.',
    bill_paid_auto_b: '{club} đã tự động xác nhận nhận {amount} của bạn.',
    tour_invite_t: '🏆 Mời dự giải từ {club}',
    tour_invite_b: 'Bạn được mời tham gia giải {tour}. Bấm để xem và trả lời.',
    msg_club_t: '💬 Tin nhắn từ {club}',
    msg_club_b: '{club} vừa gửi tin nhắn hoặc thông báo mới. Bấm để xem.',
    bill_reported_t: '💸 {name} báo đã chuyển',
    bill_reported_b: '{club}: {name} vừa báo chuyển {amount}. Bấm để đối chiếu.',
    bill_mismatch_t: '⚠️ Tiền vào chưa khớp · {club}',
    bill_mismatch_b: 'Nhận {amount} ({content}) nhưng chưa khớp khoản nào. Bấm để kiểm tra.',
    msg_member_t: '💬 Tin nhắn mới · {club}',
    msg_member_b: '{name} vừa gửi tin nhắn cho CLB. Bấm để đọc và trả lời.',
    join_req_t: '🙋 Xin vào CLB {club}',
    join_req_b: '{name} muốn tham gia CLB. Bấm để xem và duyệt.',
    owner_new_t: '👑 Bạn là chủ CLB {club}',
    owner_new_b: 'Quyền chủ CLB vừa được chuyển cho bạn. Bấm để mở app CLB.',
    test_t: '🔔 Thử thông báo BadminPass',
    test_b: 'Thông báo đang hoạt động tốt trên thiết bị này!'
  },
  en: {
    bill_new_t: '💳 Court fee · {club}',
    bill_new_b: '{amount} on {day}. Tap to view VietQR transfer code.',
    bill_paid_t: '✅ Court fee confirmed',
    bill_paid_b: '{club} confirmed receiving {amount} from you.',
    bill_paid_auto_b: '{club} automatically confirmed receiving {amount} from you.',
    tour_invite_t: '🏆 Tournament invite · {club}',
    tour_invite_b: 'You are invited to {tour}. Tap to view and reply.',
    msg_club_t: '💬 Message from {club}',
    msg_club_b: '{club} sent a new message or notice. Tap to open.',
    bill_reported_t: '💸 {name} reported transfer',
    bill_reported_b: '{club}: {name} reported paying {amount}. Tap to verify.',
    bill_mismatch_t: '⚠️ Unmatched payment · {club}',
    bill_mismatch_b: 'Received {amount} ({content}) with no matching fee. Tap to check.',
    msg_member_t: '💬 New message · {club}',
    msg_member_b: '{name} sent a message to the club. Tap to read and reply.',
    join_req_t: '🙋 Join request · {club}',
    join_req_b: '{name} wants to join the club. Tap to review.',
    owner_new_t: '👑 You now own {club}',
    owner_new_b: 'Club ownership was transferred to you. Tap to open the club app.',
    test_t: '🔔 BadminPass Test Notification',
    test_b: 'Push notifications are working on this device!'
  },
  ja: {
    bill_new_t: '💳 参加費 · {club}',
    bill_new_b: '{day}分 {amount}。タップして振込QRコードを表示。',
    bill_paid_t: '✅ 参加費を確認しました',
    bill_paid_b: '{club}が{amount}の受領を確認しました。',
    bill_paid_auto_b: '{club}が{amount}の入金を自動確認しました。',
    tour_invite_t: '🏆 大会への招待 · {club}',
    tour_invite_b: '「{tour}」に招待されました。タップして確認・回答。',
    msg_club_t: '💬 {club}からのお知らせ',
    msg_club_b: '{club}から新しいメッセージまたはお知らせが届きました。',
    bill_reported_t: '💸 {name}さんが振込報告',
    bill_reported_b: '{club}：{name}さんが{amount}の振込を報告しました。',
    bill_mismatch_t: '⚠️ 未一致の入金 · {club}',
    bill_mismatch_b: '{amount}（{content}）の入金が請求と一致しませんでした。',
    msg_member_t: '💬 新着メッセージ · {club}',
    msg_member_b: '{name}さんからクラブへメッセージが届きました。',
    join_req_t: '🙋 参加申請 · {club}',
    join_req_b: '{name}さんから参加リクエストが届きました。',
    owner_new_t: '👑 {club}の管理者になりました',
    owner_new_b: 'クラブの管理者権限があなたに移されました。タップしてアプリを開きます。',
    test_t: '🔔 BadminPass テスト通知',
    test_b: 'この端末でのプッシュ通知は正常に動作しています！'
  }
};

/* ------------------------------ Tiện ích nội bộ ------------------------------ */

function pushNow(now) {
  return (typeof now === 'number' && Number.isFinite(now) && now > 0) ? Math.trunc(now) : Date.now();
}

function pushHasKeys(env) {
  return Boolean(
    env &&
    typeof env.VAPID_PUBLIC_KEY === 'string' && env.VAPID_PUBLIC_KEY.trim() &&
    typeof env.VAPID_PRIVATE_KEY === 'string' && env.VAPID_PRIVATE_KEY.trim()
  );
}

function pushCleanLang(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return (s === 'vi' || s === 'en' || s === 'ja') ? s : 'vi';
}

function pushDefaultPrefs() {
  return {
    bills: PUSH_DEFAULT_PREFS.bills,
    tour: PUSH_DEFAULT_PREFS.tour,
    msgs: PUSH_DEFAULT_PREFS.msgs,
    club: PUSH_DEFAULT_PREFS.club
  };
}

function pushNormalizePrefs(raw, base) {
  const src = (typeof raw === 'string') ? parseObj(raw) : raw;
  const fallback = base || pushDefaultPrefs();
  if (!src || typeof src !== 'object') {
    return {
      bills: Boolean(fallback.bills),
      tour: Boolean(fallback.tour),
      msgs: Boolean(fallback.msgs),
      club: Boolean(fallback.club)
    };
  }
  return {
    bills: typeof src.bills === 'boolean' ? src.bills : Boolean(fallback.bills),
    tour: typeof src.tour === 'boolean' ? src.tour : Boolean(fallback.tour),
    msgs: typeof src.msgs === 'boolean' ? src.msgs : Boolean(fallback.msgs),
    club: typeof src.club === 'boolean' ? src.club : Boolean(fallback.club)
  };
}

/**
 * Định dạng tiền Đồng Việt Nam (số nguyên): 60.000đ (vi), 60,000 VND (en), 60,000ドン (ja).
 */
function pushFormatVnd(amount, lang) {
  const n = Number.isFinite(Number(amount)) ? Math.trunc(Number(amount)) : 0;
  const lg = pushCleanLang(lang);
  const sign = n < 0 ? '-' : '';
  const sep = lg === 'vi' ? '.' : ',';
  const digits = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
  if (lg === 'en') return sign + digits + ' VND';
  if (lg === 'ja') return sign + digits + 'ドン';
  return sign + digits + 'đ';
}

function pushFormatShortDay(day, lang) {
  const s = String(day || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return cleanText(s, 16);
  if (lang === 'ja') return m[2] + '/' + m[3];
  return m[3] + '/' + m[2];
}

function pushStripHtmlAndCut(str, maxLen) {
  const cleaned = cleanText(String(str == null ? '' : str).replace(/[<>]/g, ''), maxLen || PUSH_MAX_TEXT_LEN);
  return cleaned;
}

function pushFmtTemplate(lang, key, vars) {
  const dict = PUSH_T[lang] || PUSH_T.vi;
  let tpl = dict[key] || PUSH_T.vi[key] || '';
  if (vars) {
    const keys = Object.keys(vars);
    for (let i = 0; i < keys.length; i++) {
      const k = keys[i];
      tpl = tpl.split('{' + k + '}').join(String(vars[k] == null ? '' : vars[k]));
    }
  }
  return pushStripHtmlAndCut(tpl, PUSH_MAX_TEXT_LEN);
}

function pushSlug(raw, maxLen) {
  return String(raw == null ? '' : raw)
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9_-]+/g, '')
    .slice(0, maxLen || 16);
}

/**
 * Tạo payload Web Push { t, b, u, g, k } + topic hợp lệ (<= 32 ký tự [A-Za-z0-9_-]) theo lang của từng máy.
 */
function pushBuildMessage(kind, data, lang) {
  const cfg = PUSH_KINDS[kind];
  const lg = pushCleanLang(lang);
  const d = (data && typeof data === 'object') ? data : {};

  const club = pushStripHtmlAndCut(d.club || 'BadminPass', 40);
  const name = pushStripHtmlAndCut(d.name || '', 40);
  const tour = pushStripHtmlAndCut(d.tour || '', 50);
  const content = pushStripHtmlAndCut(d.content || '', 40);
  const amount = pushFormatVnd(d.amount || 0, lg);
  const day = pushFormatShortDay(d.day || '', lg);

  const vars = {
    club: club,
    name: name,
    tour: tour,
    content: content,
    amount: amount,
    day: day
  };

  const title = pushFmtTemplate(lg, kind + '_t', vars);
  const bodyKey = (kind === 'bill_paid' && d.auto) ? 'bill_paid_auto_b' : (kind + '_b');
  const body = pushFmtTemplate(lg, bodyKey, vars);

  const refRaw = d.tag || d.day || d.tour || d.club || d.name || '0';
  const refSlug = pushSlug(refRaw, 16) || '0';
  const tag = (kind + ':' + refSlug).slice(0, 32);
  const topic = (kind + '_' + refSlug).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32) || 'bp';

  return {
    payload: {
      t: title,
      b: body,
      u: cfg ? cfg.url : '/account.html',
      g: tag,
      k: kind
    },
    topic: topic,
    urgency: (cfg && cfg.urgency) ? cfg.urgency : 'normal'
  };
}

function pushSafeBind(db, sql, params) {
  const prep = db.prepare(sql);
  return prep.bind.apply(prep, params);
}

/* ============================================================================
 * 3) handlePlayerPush(env, uid, body, now) — đường dẫn /api/player/push
 * ============================================================================ */
async function handlePlayerPush(env, uid, body, now) {
  if (!pushHasKeys(env)) {
    return jsonRes({ ok: false, code: 'PUSH_OFF' }, 503);
  }

  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = pushNow(now);

  if (action === 'key') {
    return jsonRes({ ok: true, publicKey: env.VAPID_PUBLIC_KEY.trim() });
  }

  if (action === 'subscribe') {
    const allowed = await allowPerDay(env, 'ps:' + uid, PUSH_MAX_SUB_PER_DAY, ts);
    if (!allowed) {
      return jsonRes({ ok: false, code: 'TOO_MANY' }, 429);
    }

    const sub = b.sub;
    if (!sub || typeof sub !== 'object' || typeof sub.endpoint !== 'string' || !isAllowedEndpoint(sub.endpoint)) {
      return jsonRes({ ok: false, code: 'BAD_ENDPOINT' }, 400);
    }
    const keys = sub.keys;
    if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
      return jsonRes({ ok: false, code: 'BAD_KEYS' }, 400);
    }

    let p256dhBytes;
    let authBytes;
    try {
      p256dhBytes = b64uDecode(keys.p256dh);
      authBytes = b64uDecode(keys.auth);
    } catch (e) {
      return jsonRes({ ok: false, code: 'BAD_KEYS' }, 400);
    }
    if (p256dhBytes.length !== 65 || p256dhBytes[0] !== 0x04) {
      return jsonRes({ ok: false, code: 'BAD_KEYS' }, 400);
    }
    if (authBytes.length !== 16) {
      return jsonRes({ ok: false, code: 'BAD_KEYS' }, 400);
    }

    const endpoint = sub.endpoint.trim();
    const id = await sha256Hex(endpoint);
    const lang = pushCleanLang(b.lang);
    const label = cleanText(b.label == null ? '' : b.label, 40) || null;

    // Kiểm tra dòng hiện có của chính endpoint này và danh sách máy của uid để giữ thứ tự xoá máy cũ nhất chính xác
    const existingRes = await env.DB.prepare(
      'SELECT id, uid, prefs, created_at FROM push_subs WHERE uid = ? OR id = ? ORDER BY created_at ASC, id ASC'
    ).bind(uid, id).all();
    const rows = (existingRes && existingRes.results) ? existingRes.results : [];

    let existingSame = null;
    let maxCreated = 0;
    const uidOtherRows = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (r.id === id) existingSame = r;
      if (r.uid === uid) {
        if (Number(r.created_at) > maxCreated) maxCreated = Number(r.created_at);
        if (r.id !== id) uidOtherRows.push(r);
      }
    }

    // Nếu endpoint đang thuộc chính uid này và client không gửi prefs -> giữ prefs cũ;
    // nếu là máy mới hoặc chuyển từ uid khác -> dùng mặc định kết hợp prefs gửi lên.
    const basePrefs = (existingSame && existingSame.uid === uid)
      ? pushNormalizePrefs(existingSame.prefs, pushDefaultPrefs())
      : pushDefaultPrefs();
    const prefs = (b.prefs !== undefined) ? pushNormalizePrefs(b.prefs, basePrefs) : basePrefs;

    // Đảm bảo created_at tăng chặt trong trường hợp đăng ký nhiều máy cùng một mốc ms
    const createdAt = (existingSame && existingSame.uid === uid)
      ? Number(existingSame.created_at)
      : (ts > maxCreated ? ts : (maxCreated + 1));

    const stmts = [
      env.DB.prepare(
        'INSERT INTO push_subs (id, uid, endpoint, p256dh, auth, lang, prefs, label, created_at, last_ok_at, fails) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0) ' +
        'ON CONFLICT(id) DO UPDATE SET ' +
        'uid = excluded.uid, endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, ' +
        'lang = excluded.lang, prefs = excluded.prefs, label = excluded.label, created_at = excluded.created_at, ' +
        'fails = 0'
      ).bind(id, uid, endpoint, keys.p256dh.trim(), keys.auth.trim(), lang, JSON.stringify(prefs), label, createdAt)
    ];

    // Giữ tối đa 6 máy cho uid: nếu thêm máy mới khiến vượt 6 -> xoá máy cũ nhất
    const overflow = (uidOtherRows.length + 1) - PUSH_MAX_DEVICES_PER_UID;
    if (overflow > 0) {
      const toDrop = uidOtherRows.slice(0, overflow).map((r) => r.id);
      const ph = toDrop.map(() => '?').join(', ');
      stmts.push(pushSafeBind(env.DB, 'DELETE FROM push_subs WHERE uid = ? AND id IN (' + ph + ')', [uid].concat(toDrop)));
    }

    await env.DB.batch(stmts);
    return jsonRes({ ok: true, prefs: prefs });
  }

  if (action === 'status') {
    const endpoint = typeof b.endpoint === 'string' ? b.endpoint.trim() : '';
    if (!endpoint) {
      return jsonRes({ ok: true, subscribed: false, prefs: pushDefaultPrefs() });
    }
    const id = await sha256Hex(endpoint);
    const row = await env.DB.prepare(
      'SELECT prefs FROM push_subs WHERE id = ? AND uid = ? LIMIT 1'
    ).bind(id, uid).first();

    if (!row) {
      return jsonRes({ ok: true, subscribed: false, prefs: pushDefaultPrefs() });
    }
    return jsonRes({
      ok: true,
      subscribed: true,
      prefs: pushNormalizePrefs(row.prefs, pushDefaultPrefs())
    });
  }

  if (action === 'prefs') {
    const endpoint = typeof b.endpoint === 'string' ? b.endpoint.trim() : '';
    if (!endpoint) {
      return jsonRes({ ok: false, code: 'BAD_ENDPOINT' }, 400);
    }
    const id = await sha256Hex(endpoint);
    const row = await env.DB.prepare(
      'SELECT prefs, lang FROM push_subs WHERE id = ? AND uid = ? LIMIT 1'
    ).bind(id, uid).first();
    if (!row) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }

    const curPrefs = pushNormalizePrefs(row.prefs, pushDefaultPrefs());
    const nextPrefs = pushNormalizePrefs(b.prefs, curPrefs);
    const nextLang = (b.lang !== undefined && b.lang !== null && b.lang !== '')
      ? pushCleanLang(b.lang)
      : pushCleanLang(row.lang);

    await env.DB.prepare(
      'UPDATE push_subs SET prefs = ?, lang = ? WHERE id = ? AND uid = ?'
    ).bind(JSON.stringify(nextPrefs), nextLang, id, uid).run();

    return jsonRes({ ok: true, prefs: nextPrefs });
  }

  if (action === 'unsubscribe') {
    const endpoint = typeof b.endpoint === 'string' ? b.endpoint.trim() : '';
    if (endpoint) {
      const id = await sha256Hex(endpoint);
      await env.DB.prepare(
        'DELETE FROM push_subs WHERE id = ? AND uid = ?'
      ).bind(id, uid).run();
    }
    return jsonRes({ ok: true });
  }

  if (action === 'test') {
    const endpoint = typeof b.endpoint === 'string' ? b.endpoint.trim() : '';
    if (!endpoint) {
      return jsonRes({ ok: false, code: 'BAD_ENDPOINT' }, 400);
    }
    const allowed = await allowPerDay(env, 'pt:' + uid, PUSH_MAX_TEST_PER_DAY, ts);
    if (!allowed) {
      return jsonRes({ ok: false, code: 'TOO_MANY' }, 429);
    }

    const id = await sha256Hex(endpoint);
    const row = await env.DB.prepare(
      'SELECT id FROM push_subs WHERE id = ? AND uid = ? LIMIT 1'
    ).bind(id, uid).first();
    if (!row) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }

    await env.DB.prepare(
      'INSERT INTO push_outbox (id, uid, kind, data_json, created_at, next_at, attempts) VALUES (?, ?, \'test\', ?, ?, ?, 0)'
    ).bind(newPublicToken(), uid, JSON.stringify({ endpointId: id }), ts, ts).run();

    return jsonRes({ ok: true });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 4) pushQueue(env, entries, kind, now) / pushNotify(env, uids, kind, data, now) -> Promise<number>
 *    (Claude viết lại: mỗi người có thể có nội dung riêng, ví dụ số tiền; giới hạn 40/ngày đếm trong 1 truy vấn)
 * ============================================================================ */
function pushDayKey(ts) {
  return new Date(ts + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

async function pushQueue(env, entries, kind, now) {
  if (!pushHasKeys(env)) return 0;
  if (!PUSH_KINDS[kind]) return 0;
  if (!Array.isArray(entries) || entries.length === 0) return 0;

  const ts = pushNow(now);
  const day = pushDayKey(ts);
  const byUid = new Map();
  for (let i = 0; i < entries.length && byUid.size < PUSH_MAX_NOTIFY_UIDS; i++) {
    const e = entries[i];
    const u = (e && typeof e.uid === 'string') ? e.uid.trim() : '';
    if (!u || byUid.has(u)) continue;
    byUid.set(u, JSON.stringify((e.data && typeof e.data === 'object') ? e.data : {}));
  }
  if (!byUid.size) return 0;

  // Chống làm phiền: tối đa 40 thông báo/người/ngày (1 truy vấn đọc cho tối đa 90 người)
  const uids = Array.from(byUid.keys());
  const rows = await inChunks(uids, function (part) {
    return pushSafeBind(env.DB, 'SELECT uid, n FROM push_daily WHERE day = ? AND uid IN (' + part.map(() => '?').join(', ') + ')', [day].concat(part))
      .all().then(function (r) { return (r && r.results) ? r.results : []; });
  });
  const used = new Map();
  for (let i = 0; i < rows.length; i++) used.set(rows[i].uid, Number(rows[i].n) || 0);
  const allowed = uids.filter(function (u) { return (used.get(u) || 0) < PUSH_MAX_NOTIFY_PER_DAY; });
  if (!allowed.length) return 0;

  // 30 người/câu: chèn hàng đợi (3 + 3×30 = 93 tham số) và cộng bộ đếm ngày (2×30 = 60 tham số), tất cả trong 1 batch
  const CHUNK = 30;
  const stmts = [];
  for (let i = 0; i < allowed.length; i += CHUNK) {
    const part = allowed.slice(i, i + CHUNK);
    const params = [kind, ts, ts];
    const dParams = [];
    for (let j = 0; j < part.length; j++) {
      params.push(newPublicToken(), part[j], byUid.get(part[j]));
      dParams.push(part[j], day);
    }
    stmts.push(pushSafeBind(env.DB,
      'WITH c(kind, created_at, next_at) AS (SELECT ?, ?, ?), ' +
      'v(id, uid, data_json) AS (VALUES ' + part.map(() => '(?, ?, ?)').join(', ') + ') ' +
      'INSERT INTO push_outbox (id, uid, kind, data_json, created_at, next_at, attempts) ' +
      'SELECT v.id, v.uid, c.kind, v.data_json, c.created_at, c.next_at, 0 FROM v CROSS JOIN c', params));
    stmts.push(pushSafeBind(env.DB,
      'INSERT INTO push_daily (uid, day, n) VALUES ' + part.map(() => '(?, ?, 1)').join(', ') +
      ' ON CONFLICT(uid, day) DO UPDATE SET n = push_daily.n + 1', dParams));
  }
  await env.DB.batch(stmts);
  return allowed.length;
}

async function pushNotify(env, uids, kind, data, now) {
  if (!Array.isArray(uids)) return 0;
  return pushQueue(env, uids.map(function (u) { return { uid: u, data: data }; }), kind, now);
}

/* ============================================================================
 * 5) pushDrain(env, now, opts = { max: 10 }) -> Promise<{ sent, gone, retried, dropped }>
 *    Tổng truy vấn D1 mỗi lần gọi <= 8 (2 đọc + gom tất cả ghi vào 1 batch).
 * ============================================================================ */
async function pushDrain(env, now, opts) {
  const summary = { sent: 0, gone: 0, retried: 0, dropped: 0 };
  if (!pushHasKeys(env)) return summary;

  const ts = pushNow(now);
  const rawMax = (opts && typeof opts.max === 'number' && Number.isInteger(opts.max) && opts.max > 0) ? opts.max : 10;
  const max = Math.min(40, rawMax);

  // Truy vấn D1 #1 (Claude): GIỮ CHỖ các dòng đến hạn trong 1 câu (đẩy next_at lên 2 phút) rồi mới gửi,
  // để 2 lần gửi chạy cùng lúc (2 yêu cầu gần nhau, hoặc yêu cầu + Cron) không gửi trùng một thông báo.
  const leaseUntil = ts + 2 * 60 * 1000;
  const outboxRes = await env.DB.prepare(
    'UPDATE push_outbox SET next_at = ? WHERE id IN (' +
      'SELECT id FROM push_outbox WHERE next_at <= ? ORDER BY next_at ASC, created_at ASC, id ASC LIMIT ?' +
    ') RETURNING id, uid, kind, data_json, created_at, next_at, attempts'
  ).bind(leaseUntil, ts, max).all();

  const outboxRows = ((outboxRes && outboxRes.results) ? outboxRes.results : []).slice().sort(function (a, b) {
    return (Number(a.created_at) - Number(b.created_at)) || String(a.id).localeCompare(String(b.id));
  });
  if (!outboxRows.length) return summary;
  const handledIds = new Set();

  const outboxDeleteIds = [];
  const activeRows = [];
  const activeUids = [];
  const seenUids = new Set();

  for (let i = 0; i < outboxRows.length; i++) {
    const row = outboxRows[i];
    const age = ts - (Number(row.created_at) || 0);
    if (!PUSH_KINDS[row.kind] || age > PUSH_MAX_AGE_MS || Number(row.attempts) > PUSH_MAX_RETRIES) {
      outboxDeleteIds.push(row.id);
      summary.dropped++;
      continue;
    }
    activeRows.push(row);
    if (!seenUids.has(row.uid)) {
      seenUids.add(row.uid);
      activeUids.push(row.uid);
    }
  }

  let subsByUid = Object.create(null);
  if (activeUids.length > 0) {
    // Truy vấn D1 #2: lấy toàn bộ máy của các uid liên quan trong đúng 1 truy vấn
    const ph = activeUids.map(() => '?').join(', ');
    const subsRes = await pushSafeBind(
      env.DB,
      'SELECT id, uid, endpoint, p256dh, auth, lang, prefs, fails FROM push_subs WHERE uid IN (' + ph + ')',
      activeUids
    ).all();
    const subsRows = (subsRes && subsRes.results) ? subsRes.results : [];
    for (let i = 0; i < subsRows.length; i++) {
      const s = subsRows[i];
      if (!subsByUid[s.uid]) subsByUid[s.uid] = [];
      subsByUid[s.uid].push(s);
    }
  }

  let keys = null;
  if (activeRows.length > 0) {
    keys = await vapidKeys(env.VAPID_PUBLIC_KEY.trim(), env.VAPID_PRIVATE_KEY.trim());
  }

  const subOkIds = new Set();
  const subGoneIds = new Set();
  const subFailCounts = Object.create(null); // subId -> new fails count
  const outboxUpdates = [];                  // { id, attempts, nextAt, dataJson }
  let sendsDone = 0;

  for (let i = 0; i < activeRows.length; i++) {
    const row = activeRows[i];
    const cfg = PUSH_KINDS[row.kind];
    const data = parseObj(row.data_json) || {};
    const alreadySent = new Set(Array.isArray(data._sent) ? data._sent : []);
    const userSubs = subsByUid[row.uid] || [];

    const targets = [];
    for (let j = 0; j < userSubs.length; j++) {
      const sub = userSubs[j];
      if (subGoneIds.has(sub.id)) continue;
      if (alreadySent.has(sub.id)) continue;
      if (row.kind === 'test') {
        if (sub.id !== data.endpointId) continue;
      } else if (cfg.pref) {
        const prefs = pushNormalizePrefs(sub.prefs, pushDefaultPrefs());
        if (!prefs[cfg.pref]) continue;
      }
      targets.push(sub);
    }

    if (targets.length === 0) {
      outboxDeleteIds.push(row.id);
      handledIds.add(row.id);
      continue;
    }

    // Đã hết ngân sách gửi của lần chạy này -> dừng lại, giữ nguyên các dòng chưa gửi cho lần sau
    if (sendsDone >= max) {
      break;
    }

    // Nếu không đủ ngân sách gửi hết tất cả máy của dòng này và đã gửi ít nhất 1 push trước đó -> để nguyên dòng cho lần sau
    if (sendsDone > 0 && sendsDone + targets.length > max) {
      break;
    }
    handledIds.add(row.id);

    let needRetry = false;
    let partialLeft = false;
    const newlyDoneSubs = [];

    for (let j = 0; j < targets.length; j++) {
      if (sendsDone >= max) {
        partialLeft = true;
        break;
      }
      const sub = targets[j];
      const built = pushBuildMessage(row.kind, data, sub.lang);

      sendsDone++;
      let res;
      try {
        res = await sendPush(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          built.payload,
          {
            keys: keys,
            publicB64u: env.VAPID_PUBLIC_KEY.trim(),
            subject: PUSH_SUBJECT,
            ttl: 86400,
            urgency: built.urgency,
            topic: built.topic,
            now: ts
          }
        );
      } catch (err) {
        res = { ok: false, status: 0, gone: false, retry: true };
      }

      if (res && res.ok) {
        summary.sent++;
        subOkIds.add(sub.id);
        delete subFailCounts[sub.id];
        newlyDoneSubs.push(sub.id);
      } else if (res && res.gone) {
        summary.gone++;
        subGoneIds.add(sub.id);
        subOkIds.delete(sub.id);
        delete subFailCounts[sub.id];
        newlyDoneSubs.push(sub.id);
      } else if (res && res.retry) {
        needRetry = true;
      } else {
        // Lỗi không retry (400/403...): đếm lỗi liên tiếp, đủ 5 lần thì xoá máy
        const baseFails = subFailCounts[sub.id] !== undefined
          ? subFailCounts[sub.id]
          : (subOkIds.has(sub.id) ? 0 : (Number(sub.fails) || 0));
        const nextFails = baseFails + 1;
        subOkIds.delete(sub.id);
        if (nextFails >= PUSH_MAX_NONRETRY_FAILS) {
          subGoneIds.add(sub.id);
          delete subFailCounts[sub.id];
        } else {
          subFailCounts[sub.id] = nextFails;
        }
        newlyDoneSubs.push(sub.id);
      }
    }

    if (needRetry) {
      const nextAttempts = (Number(row.attempts) || 0) + 1;
      if (nextAttempts > PUSH_MAX_RETRIES) {
        outboxDeleteIds.push(row.id);
        summary.dropped++;
      } else {
        const delayMs = PUSH_RETRY_DELAYS_MS[nextAttempts - 1] || PUSH_RETRY_DELAYS_MS[PUSH_RETRY_DELAYS_MS.length - 1];
        const nextData = Object.assign({}, data);
        if (newlyDoneSubs.length > 0) {
          const merged = Array.from(new Set((Array.isArray(data._sent) ? data._sent : []).concat(newlyDoneSubs)));
          nextData._sent = merged;
        }
        outboxUpdates.push({
          id: row.id,
          attempts: nextAttempts,
          nextAt: ts + delayMs,
          dataJson: JSON.stringify(nextData)
        });
        summary.retried++;
      }
    } else if (partialLeft) {
      // Một user có nhiều máy hơn max -> ghi nhớ các máy đã gửi xong để lần sau gửi nốt không trùng
      const nextData = Object.assign({}, data);
      nextData._sent = Array.from(new Set((Array.isArray(data._sent) ? data._sent : []).concat(newlyDoneSubs)));
      outboxUpdates.push({
        id: row.id,
        attempts: Number(row.attempts) || 0,
        nextAt: Number(row.next_at) || ts,
        dataJson: JSON.stringify(nextData)
      });
    } else {
      outboxDeleteIds.push(row.id);
    }
  }

  // Gom toàn bộ cập nhật vào 1 env.DB.batch([...]) -> tổng truy vấn D1 luôn <= 8
  const stmts = [];

  // Dòng đã giữ chỗ nhưng chưa tới lượt (hết ngân sách lần này): trả lại ngay cho lần gửi sau
  const releaseIds = activeRows.map(function (r) { return r.id; }).filter(function (id) { return !handledIds.has(id); });
  if (releaseIds.length > 0) {
    stmts.push(pushSafeBind(env.DB, 'UPDATE push_outbox SET next_at = ? WHERE id IN (' + releaseIds.map(() => '?').join(', ') + ')', [ts].concat(releaseIds)));
  }

  if (outboxDeleteIds.length > 0) {
    const ph = outboxDeleteIds.map(() => '?').join(', ');
    stmts.push(pushSafeBind(env.DB, 'DELETE FROM push_outbox WHERE id IN (' + ph + ')', outboxDeleteIds));
  }

  if (outboxUpdates.length > 0) {
    // 4 tham số/dòng -> tối đa 24 dòng/câu (96 tham số <= 100)
    const UPD_CHUNK = 24;
    for (let i = 0; i < outboxUpdates.length; i += UPD_CHUNK) {
      const part = outboxUpdates.slice(i, i + UPD_CHUNK);
      const placeholders = part.map(() => '(?, ?, ?, ?)').join(', ');
      const sql =
        'WITH v(id, attempts, next_at, data_json) AS (VALUES ' + placeholders + ') ' +
        'UPDATE push_outbox SET ' +
        'attempts = (SELECT v.attempts FROM v WHERE v.id = push_outbox.id), ' +
        'next_at = (SELECT v.next_at FROM v WHERE v.id = push_outbox.id), ' +
        'data_json = (SELECT v.data_json FROM v WHERE v.id = push_outbox.id) ' +
        'WHERE id IN (SELECT id FROM v)';
      const params = [];
      for (let j = 0; j < part.length; j++) {
        params.push(part[j].id, part[j].attempts, part[j].nextAt, part[j].dataJson);
      }
      stmts.push(pushSafeBind(env.DB, sql, params));
    }
  }

  const goneList = Array.from(subGoneIds);
  if (goneList.length > 0) {
    const ph = goneList.map(() => '?').join(', ');
    stmts.push(pushSafeBind(env.DB, 'DELETE FROM push_subs WHERE id IN (' + ph + ')', goneList));
  }

  const okList = Array.from(subOkIds).filter((id) => !subGoneIds.has(id));
  if (okList.length > 0) {
    const ph = okList.map(() => '?').join(', ');
    stmts.push(pushSafeBind(
      env.DB,
      'UPDATE push_subs SET last_ok_at = ?, fails = 0 WHERE id IN (' + ph + ')',
      [ts].concat(okList)
    ));
  }

  const failIds = Object.keys(subFailCounts).filter((id) => !subGoneIds.has(id));
  if (failIds.length > 0) {
    const placeholders = failIds.map(() => '(?, ?)').join(', ');
    const sql =
      'WITH v(id, fails) AS (VALUES ' + placeholders + ') ' +
      'UPDATE push_subs SET fails = (SELECT v.fails FROM v WHERE v.id = push_subs.id) ' +
      'WHERE id IN (SELECT id FROM v)';
    const params = [];
    for (let i = 0; i < failIds.length; i++) {
      params.push(failIds[i], subFailCounts[failIds[i]]);
    }
    stmts.push(pushSafeBind(env.DB, sql, params));
  }

  if (stmts.length > 0) {
    await env.DB.batch(stmts);
  }

  return summary;
}

/* ============================================================================
 * 6) pushCron(env, now) — Gọi mỗi 10 phút từ Cron Trigger
 * ============================================================================ */
async function pushCron(env, now) {
  const ts = pushNow(now);
  const res = await pushDrain(env, ts, { max: 25 });
  if (env && env.DB) {
    // Claude: bảng push_daily dọn 1 lần/ngày trong scheduled (cronDaily), không quét cả bảng mỗi 5 phút
    await env.DB.prepare('DELETE FROM push_outbox WHERE created_at < ?').bind(ts - PUSH_MAX_AGE_MS).run();
  }
  return res;
}

/* ============================================================================
 * 7) pushDeleteUserStmts(env, uid) — Mảng câu lệnh xoá dữ liệu push khi xoá tài khoản
 * ============================================================================ */
function pushDeleteUserStmts(env, uid) {
  return [
    env.DB.prepare('DELETE FROM push_subs WHERE uid = ?').bind(uid),
    env.DB.prepare('DELETE FROM push_outbox WHERE uid = ?').bind(uid),
    env.DB.prepare('DELETE FROM push_daily WHERE uid = ?').bind(uid)
  ];
}
/**
 * BadminPass — Khối xử lý máy chủ tích hợp SePay (tự xác nhận chuyển khoản tiền sân)
 * Dán trực tiếp vào worker.js (Cloudflare Workers + D1 SQLite, ES2018, không dùng export default).
 *
 * Phụ thuộc có sẵn từ worker.js:
 *   - jsonRes(obj, status = 200) -> Response JSON
 *   - newPublicToken() -> chuỗi ngẫu nhiên 24 ký tự [A-Za-z0-9_-]
 *   - cleanText(v, max) -> chuỗi đã bỏ ký tự điều khiển, gộp khoảng trắng, cắt max
 *   - parseObj(str) -> JSON.parse an toàn, lỗi trả null
 *   - allowPerDay(env, key, max, now) -> Promise<boolean>
 *   - sha256Hex(text) -> Promise<hex>
 *   - inChunks(ids, fn) -> chia mảng thành lô nhỏ an toàn cho giới hạn bind
 *
 * ============================================================================
 * HỢP ĐỒNG API
 * ============================================================================
 * 1) handleClubSepay(env, clubId, role, uid, body, now)   — /api/club/sepay (CHỈ role === 'owner')
 *    - action 'get'     -> { ok: true, enabled, hookUrl|null, hasKey, lastHookAt, bankSet }
 *    - action 'enable'  -> 409 NO_BANK nếu chưa có club_bank;
 *                          lần đầu tạo hook_id + apiKey (32 ký tự [A-Za-z0-9]), trả { ok, enabled: true, hookUrl, apiKey };
 *                          bật lại sau khi tắt: giữ hook_id & key_hash cũ, trả { ok, enabled: true, hookUrl, apiKey: null }.
 *    - action 'rotate'  -> giữ hook_id, đổi key_hash mới, trả { ok: true, apiKey, hookUrl }.
 *    - action 'disable' -> enabled = 0 (giữ hook_id), trả { ok: true, enabled: false }.
 *    - action 'events'  -> 30 sự kiện gần nhất { ok: true, events: [{ at, amount, content, result, itemId, name }] }.
 *
 * 2) handleSepayHook(env, hookId, request, now)   — POST /hook/sepay/<hookId>
 *    Trả về object nội bộ: { response: Response, notify: null | { kind, ... } }
 *    - Sai hookId -> response 404 '{"success":false}', notify: null
 *    - Sai/thiếu Authorization: Apikey <key> -> response 401 '{"success":false}', notify: null
 *    - Vượt allowPerDay('sh:' + hookId, 500) -> response 429 '{"success":false}', notify: null
 *    - Body > 8 KB / JSON hỏng / id hoặc transferAmount không hợp lệ -> response 400 '{"success":false}', notify: null
 *    - Từ đó trở đi LUÔN trả response 200 '{"success":true}'.
 *      notify:
 *        + 'paid': { kind: 'bill_paid', itemId, playerId, amount }
 *        + 'amount_mismatch' | 'multi' | 'already_paid': { kind: 'bill_mismatch', amount, content }
 *        + các trạng thái còn lại / trùng txn_id: null
 *
 * 3) sepayDeleteClubStmts(env, clubId) -> mảng câu lệnh xoá club_sepay & sepay_events khi xoá CLB.
 * ============================================================================
 */

const SEPAY_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS club_sepay (club_id TEXT PRIMARY KEY, hook_id TEXT NOT NULL, key_hash TEXT NOT NULL, enabled INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, updated_by TEXT, last_hook_at INTEGER) WITHOUT ROWID',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_club_sepay_hook ON club_sepay (hook_id)',
  'CREATE TABLE IF NOT EXISTS sepay_events (club_id TEXT NOT NULL, txn_id TEXT NOT NULL, at INTEGER NOT NULL, amount INTEGER NOT NULL, content TEXT, result TEXT NOT NULL, item_id TEXT, PRIMARY KEY (club_id, txn_id)) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_sepay_events_club_at ON sepay_events (club_id, at)',
  'CREATE INDEX IF NOT EXISTS idx_sepay_events_at ON sepay_events (at)'
];

const SEPAY_HOOK_BASE = 'https://api.badminpass.com/hook/sepay/';
const SEPAY_HOOK_ID_RE = /^[A-Za-z0-9_-]{24}$/;
const SEPAY_KEY_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SEPAY_KEY_LEN = 32;
const SEPAY_MAX_BODY_BYTES = 8192;
const SEPAY_MAX_AMOUNT = 500000000;
const SEPAY_MAX_HOOKS_PER_DAY = 500;
const SEPAY_ENC = new TextEncoder();

/* ------------------------------ Tiện ích nội bộ ------------------------------ */

function sepayNow(now) {
  return (typeof now === 'number' && Number.isFinite(now) && now > 0) ? Math.trunc(now) : Date.now();
}

function sepayHookResponse(success, status) {
  return new Response(success ? '{"success":true}' : '{"success":false}', {
    status: status,
    headers: { 'Content-Type': 'application/json; charset=utf-8' }
  });
}

function sepayHookUrl(hookId) {
  return SEPAY_HOOK_BASE + hookId;
}

/**
 * Sinh khoá API ngẫu nhiên 32 ký tự [A-Za-z0-9] bằng crypto.getRandomValues (lấy mẫu từ chối < 248).
 */
function sepayGenApiKey() {
  let out = '';
  while (out.length < SEPAY_KEY_LEN) {
    const buf = new Uint8Array(64);
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && out.length < SEPAY_KEY_LEN; i++) {
      if (buf[i] < 248) {
        out += SEPAY_KEY_ALPHABET[buf[i] % 62];
      }
    }
  }
  return out;
}

/**
 * So sánh 2 chuỗi hex hash trong thời gian hằng số (chống tấn công đo thời gian).
 */
function sepayConstTimeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const lenA = a.length;
  const lenB = b.length;
  const len = Math.max(lenA, lenB);
  let diff = lenA ^ lenB;
  for (let i = 0; i < len; i++) {
    const ca = i < lenA ? a.charCodeAt(i) : 0;
    const cb = i < lenB ? b.charCodeAt(i) : 0;
    diff |= (ca ^ cb);
  }
  return diff === 0;
}

function sepayNormAccount(raw) {
  return String(raw == null ? '' : raw).replace(/\s+/g, '').toUpperCase();
}

/**
 * Làm sạch nội dung chuyển khoản trước khi lưu sepay_events / gửi thông báo:
 * cắt 160 ký tự và che số tài khoản đầy đủ nếu ngân hàng ghi kèm trong nội dung.
 */
function sepaySanitizeContent(rawContent, bankAccNo, incomingAccNo) {
  let text = cleanText(rawContent == null ? '' : rawContent, 160);
  const masks = [sepayNormAccount(bankAccNo), sepayNormAccount(incomingAccNo)];
  for (let i = 0; i < masks.length; i++) {
    const acc = masks[i];
    if (acc && acc.length >= 6) {
      const re = new RegExp(acc.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
      text = text.replace(re, '***');
    }
  }
  return text;
}

/**
 * Tìm tất cả mã 6 ký tự [A-Z0-9] đứng ngay sau "BP" trong content và code:
 * - Bỏ dấu tiếng Việt (đ -> d, Đ -> D), viết hoa.
 * - Quét cả bản giữ nguyên khoảng trắng/ký tự phân cách lẫn bản bỏ hết ký tự ngoài [A-Z0-9]
 *   để bắt được cả mã bị ngân hàng dính liền chữ khác ("MBVCB.123.bp3k7q2m.CLBAN") hay bị chèn dấu ("BP-3K7Q2M").
 */
function sepayExtractCodes(content, codeField) {
  const found = [];
  const seen = new Set();

  function addCandidate(c) {
    if (c.length === 6 && !seen.has(c) && found.length < 20) {
      seen.add(c);
      found.push(c);
    }
  }

  function scanString(raw) {
    if (typeof raw !== 'string' || !raw.trim()) return;
    const asciiUpper = raw
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase();

    const compact = asciiUpper.replace(/[^A-Z0-9]+/g, '');
    const sources = [asciiUpper, compact];

    for (let sIdx = 0; sIdx < sources.length; sIdx++) {
      const src = sources[sIdx];
      let pos = 0;
      while (pos < src.length) {
        const hit = src.indexOf('BP', pos);
        if (hit < 0) break;
        const cand = src.slice(hit + 2, hit + 8);
        if (/^[A-Z0-9]{6}$/.test(cand)) {
          addCandidate(cand);
        }
        pos = hit + 1;
      }
    }
  }

  scanString(content);
  scanString(codeField);

  // Nếu SePay tách sẵn trường code đúng 6 ký tự [A-Z0-9] không kèm tiền tố BP
  if (typeof codeField === 'string') {
    const cleanCode = codeField.trim().toUpperCase();
    if (/^[A-Z0-9]{6}$/.test(cleanCode)) {
      addCandidate(cleanCode);
    }
  }

  return found;
}

function sepayBindMany(db, sql, params) {
  const prep = db.prepare(sql);
  return prep.bind.apply(prep, params);
}

/* ============================================================================
 * 2) handleClubSepay(env, clubId, role, uid, body, now) — /api/club/sepay
 * ============================================================================ */
async function handleClubSepay(env, clubId, role, uid, body, now) {
  if (role !== 'owner') {
    return jsonRes({ ok: false, code: 'NOT_OWNER' }, 403);
  }

  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = sepayNow(now);

  if (action === 'get') {
    const row = await env.DB.prepare(
      'SELECT cs.hook_id, cs.key_hash, cs.enabled, cs.last_hook_at, cb.account_no AS bank_acc ' +
      'FROM (SELECT ? AS club_id) q ' +
      'LEFT JOIN club_sepay cs ON cs.club_id = q.club_id ' +
      'LEFT JOIN club_bank cb ON cb.club_id = q.club_id'
    ).bind(clubId).first();

    const hasRow = Boolean(row && row.hook_id);
    return jsonRes({
      ok: true,
      enabled: Boolean(hasRow && Number(row.enabled) === 1),
      hookUrl: hasRow ? sepayHookUrl(row.hook_id) : null,
      hasKey: Boolean(hasRow && row.key_hash),
      lastHookAt: (hasRow && row.last_hook_at) ? Number(row.last_hook_at) : null,
      bankSet: Boolean(row && row.bank_acc)
    });
  }

  if (action === 'enable') {
    const check = await env.DB.prepare(
      'SELECT cs.hook_id, cs.key_hash, cb.account_no AS bank_acc ' +
      'FROM (SELECT ? AS club_id) q ' +
      'LEFT JOIN club_sepay cs ON cs.club_id = q.club_id ' +
      'LEFT JOIN club_bank cb ON cb.club_id = q.club_id'
    ).bind(clubId).first();

    if (!check || !check.bank_acc) {
      return jsonRes({ ok: false, code: 'NO_BANK' }, 409);
    }

    // Đã từng tạo trước đó -> chỉ bật lại enabled = 1, giữ nguyên hook_id và khoá cũ (không trả apiKey)
    if (check.hook_id && check.key_hash) {
      await env.DB.prepare(
        'UPDATE club_sepay SET enabled = 1, updated_at = ?, updated_by = ? WHERE club_id = ?'
      ).bind(ts, uid || null, clubId).run();

      return jsonRes({
        ok: true,
        enabled: true,
        hookUrl: sepayHookUrl(check.hook_id),
        apiKey: null
      });
    }

    // Lần đầu bật: tạo hook_id và khoá API mới 32 ký tự, chỉ lưu key_hash
    const apiKey = sepayGenApiKey();
    const keyHash = await sha256Hex(apiKey);

    for (let attempt = 0; attempt < 5; attempt++) {
      const hookId = newPublicToken();
      try {
        await env.DB.prepare(
          'INSERT INTO club_sepay (club_id, hook_id, key_hash, enabled, created_at, updated_at, updated_by, last_hook_at) ' +
          'VALUES (?, ?, ?, 1, ?, ?, ?, NULL)'
        ).bind(clubId, hookId, keyHash, ts, ts, uid || null).run();

        return jsonRes({
          ok: true,
          enabled: true,
          hookUrl: sepayHookUrl(hookId),
          apiKey: apiKey
        });
      } catch (err) {
        const msg = String((err && err.message) || err || '');
        if (attempt < 4 && /UNIQUE/i.test(msg) && /hook_id/i.test(msg)) {
          continue;
        }
        throw err;
      }
    }
    return jsonRes({ ok: false, code: 'HOOK_COLLISION' }, 500);
  }

  if (action === 'rotate') {
    const existing = await env.DB.prepare(
      'SELECT hook_id FROM club_sepay WHERE club_id = ? LIMIT 1'
    ).bind(clubId).first();
    if (!existing || !existing.hook_id) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }

    const apiKey = sepayGenApiKey();
    const keyHash = await sha256Hex(apiKey);

    await env.DB.prepare(
      'UPDATE club_sepay SET key_hash = ?, updated_at = ?, updated_by = ? WHERE club_id = ?'
    ).bind(keyHash, ts, uid || null, clubId).run();

    return jsonRes({
      ok: true,
      apiKey: apiKey,
      hookUrl: sepayHookUrl(existing.hook_id)
    });
  }

  if (action === 'disable') {
    await env.DB.prepare(
      'UPDATE club_sepay SET enabled = 0, updated_at = ?, updated_by = ? WHERE club_id = ?'
    ).bind(ts, uid || null, clubId).run();

    return jsonRes({ ok: true, enabled: false });
  }

  if (action === 'events') {
    const res = await env.DB.prepare(
      'SELECT se.at, se.amount, se.content, se.result, se.item_id, bi.name AS item_name ' +
      'FROM sepay_events se ' +
      'LEFT JOIN bill_items bi ON bi.id = se.item_id AND bi.club_id = se.club_id ' +
      'WHERE se.club_id = ? ' +
      'ORDER BY se.at DESC, se.txn_id DESC ' +
      'LIMIT 30'
    ).bind(clubId).all();

    const rows = (res && res.results) ? res.results : [];
    const events = rows.map(function (r) {
      return {
        at: Number(r.at) || 0,
        amount: Number(r.amount) || 0,
        content: r.content || '',
        result: r.result,
        itemId: r.item_id || null,
        name: r.item_name || null
      };
    });

    return jsonRes({ ok: true, events: events });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 3) handleSepayHook(env, hookId, request, now) — POST /hook/sepay/<hookId>
 *    Trả { response: Response, notify: null | { kind, ... } }
 *    Tổng truy vấn D1 mỗi lần gọi <= 10.
 * ============================================================================ */
async function handleSepayHook(env, hookId, request, now) {
  const ts = sepayNow(now);

  // a. Kiểm tra định dạng hookId và tồn tại trong club_sepay (Truy vấn #1)
  if (typeof hookId !== 'string' || !SEPAY_HOOK_ID_RE.test(hookId)) {
    return { response: sepayHookResponse(false, 404), notify: null };
  }

  const hookRow = await env.DB.prepare(
    'SELECT cs.club_id, cs.key_hash, cs.enabled, cb.account_no AS bank_account_no ' +
    'FROM club_sepay cs ' +
    'LEFT JOIN club_bank cb ON cb.club_id = cs.club_id ' +
    'WHERE cs.hook_id = ? LIMIT 1'
  ).bind(hookId).first();

  if (!hookRow || !hookRow.club_id) {
    return { response: sepayHookResponse(false, 404), notify: null };
  }

  // b. Xác thực header "Authorization: Apikey <khoá>" với so sánh hằng thời gian
  const authHeader = (request && request.headers && typeof request.headers.get === 'function')
    ? request.headers.get('Authorization')
    : null;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Apikey ')) {
    return { response: sepayHookResponse(false, 401), notify: null };
  }
  const rawKey = authHeader.slice(7);
  if (!rawKey || /\s/.test(rawKey) || rawKey.length > 128) {
    return { response: sepayHookResponse(false, 401), notify: null };
  }

  const gotHash = await sha256Hex(rawKey);
  if (!sepayConstTimeEqual(gotHash, String(hookRow.key_hash || ''))) {
    return { response: sepayHookResponse(false, 401), notify: null };
  }

  // Giới hạn tần suất 500 lượt/ngày theo hookId (Truy vấn #2)
  const allowed = await allowPerDay(env, 'sh:' + hookId, SEPAY_MAX_HOOKS_PER_DAY, ts);
  if (!allowed) {
    return { response: sepayHookResponse(false, 429), notify: null };
  }

  // c. Kiểm tra kích thước body <= 8 KB, JSON hợp lệ, id & transferAmount nguyên dương
  const contentLenHdr = request.headers.get('Content-Length');
  if (contentLenHdr !== null) {
    const cl = Number(contentLenHdr);
    if (Number.isFinite(cl) && cl > SEPAY_MAX_BODY_BYTES) {
      return { response: sepayHookResponse(false, 400), notify: null };
    }
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch (e) {
    return { response: sepayHookResponse(false, 400), notify: null };
  }
  if (SEPAY_ENC.encode(rawText).length > SEPAY_MAX_BODY_BYTES) {
    return { response: sepayHookResponse(false, 400), notify: null };
  }

  const payload = parseObj(rawText);
  if (!payload || Array.isArray(payload)) {
    return { response: sepayHookResponse(false, 400), notify: null };
  }

  const txnNum = payload.id;
  const amount = payload.transferAmount;
  if (typeof txnNum !== 'number' || !Number.isInteger(txnNum) || txnNum <= 0) {
    return { response: sepayHookResponse(false, 400), notify: null };
  }
  if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0 || amount > SEPAY_MAX_AMOUNT) {
    return { response: sepayHookResponse(false, 400), notify: null };
  }

  // d. Từ đây trở đi LUÔN trả 200 '{"success":true}' để SePay không gửi lại
  const clubId = hookRow.club_id;
  const txnId = String(txnNum);
  const safeContent = sepaySanitizeContent(payload.content || payload.code || '', hookRow.bank_account_no, payload.accountNumber);

  // Kiểm tra nhanh các trường hợp không cần đối chiếu khoản (disabled / ignored_out / wrong_account)
  let earlyResult = null;
  if (Number(hookRow.enabled) !== 1) {
    earlyResult = 'disabled';
  } else if (payload.transferType !== 'in') {
    earlyResult = 'ignored_out';
  } else {
    const incomingAcc = sepayNormAccount(payload.accountNumber);
    const expectedAcc = sepayNormAccount(hookRow.bank_account_no);
    if (!expectedAcc || incomingAcc !== expectedAcc) {
      earlyResult = 'wrong_account';
    }
  }

  if (earlyResult) {
    await env.DB.batch([
      env.DB.prepare(
        'INSERT OR IGNORE INTO sepay_events (club_id, txn_id, at, amount, content, result, item_id) ' +
        'VALUES (?, ?, ?, ?, ?, ?, NULL)'
      ).bind(clubId, txnId, ts, amount, safeContent, earlyResult),
      env.DB.prepare(
        'UPDATE club_sepay SET last_hook_at = ? WHERE club_id = ?'
      ).bind(ts, clubId)
    ]);
    return { response: sepayHookResponse(true, 200), notify: null };
  }

  // Chống trùng giao dịch theo (club_id, txn_id) bằng INSERT OR IGNORE (Truy vấn #3)
  const dedupRes = await env.DB.prepare(
    'INSERT OR IGNORE INTO sepay_events (club_id, txn_id, at, amount, content, result, item_id) ' +
    'VALUES (?, ?, ?, ?, ?, \'processing\', NULL)'
  ).bind(clubId, txnId, ts, amount, safeContent).run();

  if (!dedupRes || !dedupRes.meta || dedupRes.meta.changes === 0) {
    // SePay gửi lại giao dịch đã xử lý -> không làm gì thêm, vẫn trả {"success":true}
    await env.DB.prepare(
      'UPDATE club_sepay SET last_hook_at = ? WHERE club_id = ?'
    ).bind(ts, clubId).run();
    return { response: sepayHookResponse(true, 200), notify: null };
  }

  // Tìm tất cả mã BP + 6 ký tự [A-Z0-9] trong content & code
  const codes = sepayExtractCodes(payload.content, payload.code);
  let matchedRows = [];
  if (codes.length > 0) {
    // Truy vấn #4: tra bill_items của chính CLB này khớp các mã tìm được
    const ph = codes.map(() => '?').join(', ');
    const qRes = await sepayBindMany(
      env.DB,
      'SELECT id, bill_id, player_id, name, amount, code, status ' +
      'FROM bill_items ' +
      'WHERE club_id = ? AND code IN (' + ph + ') AND status != \'cancelled\'',
      [clubId].concat(codes)
    ).all();
    matchedRows = (qRes && qRes.results) ? qRes.results : [];
  }

  const openRows = [];
  const paidOrWaivedRows = [];
  for (let i = 0; i < matchedRows.length; i++) {
    const r = matchedRows[i];
    if (r.status === 'due' || r.status === 'reported') {
      openRows.push(r);
    } else if (r.status === 'paid' || r.status === 'waived') {
      paidOrWaivedRows.push(r);
    }
  }

  // Trường hợp 1: Đúng 1 khoản đang mở và khớp đúng số tiền -> tự động xác nhận paid trong 1 batch nguyên tử
  if (openRows.length === 1 && Number(openRows[0].amount) === amount) {
    const item = openRows[0];
    const logId = newPublicToken();
    const reason = 'SePay #' + txnId;

    // Batch (5 câu lệnh, tổng tối đa 9 truy vấn D1/lần gọi):
    // 1. UPDATE bill_items chỉ khi status vẫn đúng trạng thái vừa đọc (chống 2 webhook đồng thời)
    // 2. INSERT bill_log CHỈ khi UPDATE vừa đổi đúng 1 dòng (WHERE changes() = 1)
    // 3. UPDATE sepay_events đặt result='paid' nếu bước 2 vừa chèn 1 dòng, ngược lại 'already_paid'
    // 4. UPDATE session_bills.updated_at
    // 5. UPDATE club_sepay.last_hook_at
    const batchRes = await env.DB.batch([
      env.DB.prepare(
        'UPDATE bill_items SET status = \'paid\', method = \'bank\', paid_at = ?, paid_by = \'sepay\', updated_at = ? ' +
        'WHERE id = ? AND club_id = ? AND status = ?'
      ).bind(ts, ts, item.id, clubId, item.status),
      env.DB.prepare(
        'INSERT INTO bill_log (id, club_id, item_id, at, by_uid, action, old_value, new_value, reason) ' +
        'SELECT ?, ?, ?, ?, NULL, \'auto\', ?, \'paid:bank\', ? ' +
        'WHERE changes() = 1'
      ).bind(logId, clubId, item.id, ts, item.status, reason),
      env.DB.prepare(
        'UPDATE sepay_events SET result = CASE WHEN changes() = 1 THEN \'paid\' ELSE \'already_paid\' END, item_id = ? ' +
        'WHERE club_id = ? AND txn_id = ?'
      ).bind(item.id, clubId, txnId),
      env.DB.prepare(
        'UPDATE session_bills SET updated_at = ? WHERE id = ? AND club_id = ?'
      ).bind(ts, item.bill_id, clubId),
      env.DB.prepare(
        'UPDATE club_sepay SET last_hook_at = ? WHERE club_id = ?'
      ).bind(ts, clubId)
    ]);

    const didPay = Boolean(batchRes && batchRes[0] && batchRes[0].meta && batchRes[0].meta.changes === 1);
    const notify = didPay
      ? { kind: 'bill_paid', itemId: item.id, playerId: item.player_id, amount: amount }
      : { kind: 'bill_mismatch', amount: amount, content: safeContent };

    return { response: sepayHookResponse(true, 200), notify: notify };
  }

  // Các trường hợp không tự xác nhận: xác định result & notify
  let finalResult = 'no_match';
  let finalItemId = null;
  let notify = null;

  if (openRows.length === 1) {
    finalResult = 'amount_mismatch';
    finalItemId = openRows[0].id;
    notify = { kind: 'bill_mismatch', amount: amount, content: safeContent };
  } else if (openRows.length > 1) {
    finalResult = 'multi';
    finalItemId = null;
    notify = { kind: 'bill_mismatch', amount: amount, content: safeContent };
  } else if (paidOrWaivedRows.length > 0) {
    finalResult = 'already_paid';
    finalItemId = paidOrWaivedRows.length === 1 ? paidOrWaivedRows[0].id : null;
    notify = { kind: 'bill_mismatch', amount: amount, content: safeContent };
  }

  await env.DB.batch([
    env.DB.prepare(
      'UPDATE sepay_events SET result = ?, item_id = ? WHERE club_id = ? AND txn_id = ?'
    ).bind(finalResult, finalItemId, clubId, txnId),
    env.DB.prepare(
      'UPDATE club_sepay SET last_hook_at = ? WHERE club_id = ?'
    ).bind(ts, clubId)
  ]);

  return { response: sepayHookResponse(true, 200), notify: notify };
}

/* ============================================================================
 * 4) sepayDeleteClubStmts(env, clubId) — Xoá cấu hình & sự kiện SePay của CLB
 * ============================================================================ */
function sepayDeleteClubStmts(env, clubId) {
  return [
    env.DB.prepare('DELETE FROM club_sepay WHERE club_id = ?').bind(clubId),
    env.DB.prepare('DELETE FROM sepay_events WHERE club_id = ?').bind(clubId)
  ];
}
/**
 * BadminPass — Khối xử lý máy chủ Ảnh đại diện (dán trực tiếp vào worker.js)
 * - Không dùng export default, không dùng import/export ES module, không dùng Buffer.
 * - Lưu metadata & danh sách ẩn theo CLB trên env.DB; lưu dữ liệu nhị phân ảnh trên D1 riêng env.AVATARS.
 * - Phụ thuộc có sẵn từ worker.js:
 *     jsonRes(obj, status=200), newPublicToken(), cleanText(v, max), parseObj(str),
 *     allowPerDay(env, key, max, now), sha256Hex(text), inChunks(ids, fn)
 *
 * ============================================================================
 * HỢP ĐỒNG API
 * ============================================================================
 * 1) handlePlayerAvatar(env, uid, body, now) — /api/player/avatar (uid đã đăng nhập)
 *    - action 'get'    -> 200 { ok: true, url: string | null }
 *    - action 'set'    { mime: 'image/webp'|'image/jpeg', data: base64 }
 *                      -> 200 { ok: true, url: 'https://api.badminpass.com/a/<akey>.<webp|jpg>' }
 *                      -> 400 BAD_IMAGE | BAD_SIZE, 429 TOO_MANY, 503 AVATARS_OFF
 *    - action 'delete' -> 200 { ok: true, url: null }
 *
 * 2) handleAvatarGet(env, url, request) — GET / HEAD /a/<akey>.<webp|jpg>
 *    - 200 ảnh nhị phân, Content-Type chuẩn, Cache-Control: public, max-age=31536000, immutable
 *    - 404 text/plain khi sai định dạng, không tồn tại hoặc lệch đuôi
 *
 * 3) avatarUrlsForUids(env, uids) -> Promise<Map<uid, url>>
 * 4) avatarsForClub(env, clubId)  -> Promise<{ [player_id]: url }>
 * 5) handleClubAvatar(env, clubId, role, uid, body, now) — /api/club/avatars (owner | operator)
 *    - action 'list'   -> 200 { ok: true, avatars: { [player_id]: url }, hidden: [player_id...] }
 *    - action 'hide'   { playerId } -> 200 { ok: true, playerId, hidden: true }
 *    - action 'unhide' { playerId } -> 200 { ok: true, playerId, hidden: false }
 * 6) avatarDeleteUser(env, uid) -> xoá sạch blob (env.AVATARS) + meta & hidden (env.DB)
 * ============================================================================
 */

const AVATAR_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS avatar_meta (uid TEXT PRIMARY KEY, akey TEXT NOT NULL, mime TEXT NOT NULL, bytes INTEGER NOT NULL, updated_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE UNIQUE INDEX IF NOT EXISTS idx_avatar_meta_akey ON avatar_meta (akey)',
  'CREATE TABLE IF NOT EXISTS avatar_hidden (club_id TEXT NOT NULL, uid TEXT NOT NULL, at INTEGER NOT NULL, by_uid TEXT, PRIMARY KEY (club_id, uid)) WITHOUT ROWID'
];

const AVATAR_BLOB_SCHEMA = [
  'CREATE TABLE IF NOT EXISTS avatar_blobs (akey TEXT PRIMARY KEY, uid TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, created_at INTEGER NOT NULL) WITHOUT ROWID',
  'CREATE INDEX IF NOT EXISTS idx_avatar_blobs_uid ON avatar_blobs (uid)'
];

const AVATAR_URL_BASE = 'https://api.badminpass.com/a/';
const AVATAR_PATH_RE = /^\/a\/([A-Za-z0-9_-]{24})\.(webp|jpg)$/;
const AVATAR_MIN_BYTES = 200;
const AVATAR_MAX_BYTES = 48000;
const AVATAR_MAX_B64_CHARS = 70000;
const AVATAR_MAX_SET_PER_DAY = 10;

// Bảng giải mã base64 chuẩn thuần JS (không phụ thuộc Buffer)
const AV_B64_REV = (function () {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const tbl = new Int8Array(128);
  tbl.fill(-1);
  for (let i = 0; i < chars.length; i++) {
    tbl[chars.charCodeAt(i)] = i;
  }
  return tbl;
})();

/* ------------------------------ Tiện ích nội bộ ------------------------------ */

function avatarNow(now) {
  return (typeof now === 'number' && Number.isFinite(now) && now > 0) ? Math.trunc(now) : Date.now();
}

function avatarUrlFor(akey, mime) {
  const ext = (mime === 'image/webp') ? '.webp' : '.jpg';
  return AVATAR_URL_BASE + akey + ext;
}

/**
 * Giải mã chuỗi base64 chuẩn sang Uint8Array; trả null nếu chuỗi không hợp lệ.
 */
function avatarDecodeBase64(str) {
  if (typeof str !== 'string') return null;
  const clean = str.replace(/\s+/g, '');
  const len = clean.length;
  if (len === 0 || (len & 3) !== 0) return null;

  let pad = 0;
  if (clean.charCodeAt(len - 1) === 61) pad++;
  if (len >= 2 && clean.charCodeAt(len - 2) === 61) pad++;

  const outLen = (len >> 2) * 3 - pad;
  const out = new Uint8Array(outLen);
  let oi = 0;

  for (let i = 0; i < len; i += 4) {
    const c0 = clean.charCodeAt(i);
    const c1 = clean.charCodeAt(i + 1);
    const c2 = clean.charCodeAt(i + 2);
    const c3 = clean.charCodeAt(i + 3);
    const isLast = (i + 4 === len);

    if (c0 >= 128 || c1 >= 128) return null;
    const v0 = AV_B64_REV[c0];
    const v1 = AV_B64_REV[c1];
    if (v0 < 0 || v1 < 0) return null;

    let v2 = 0;
    let v3 = 0;
    const pad2 = (isLast && c2 === 61);
    const pad3 = (isLast && c3 === 61);
    if (pad2 && !pad3) return null;

    if (!pad2) {
      if (c2 >= 128) return null;
      v2 = AV_B64_REV[c2];
      if (v2 < 0) return null;
    }
    if (!pad3) {
      if (c3 >= 128) return null;
      v3 = AV_B64_REV[c3];
      if (v3 < 0) return null;
    }

    out[oi++] = (v0 << 2) | (v1 >> 4);
    if (!pad2) out[oi++] = ((v1 & 15) << 4) | (v2 >> 2);
    if (!pad3) out[oi++] = ((v2 & 3) << 6) | v3;
  }

  return out;
}

/**
 * Kiểm tra chữ ký byte đầu (và byte cuối với JPEG) khớp tuyệt đối với MIME khai báo:
 * - WebP: "RIFF" (byte 0..3) và "WEBP" (byte 8..11).
 * - JPEG: bắt đầu FF D8 FF và kết thúc FF D9.
 */
function avatarMatchesMime(bytes, mime) {
  if (!(bytes instanceof Uint8Array)) return false;
  const n = bytes.length;
  if (mime === 'image/webp') {
    if (n < 12) return false;
    return (
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    );
  }
  if (mime === 'image/jpeg') {
    if (n < 5) return false;
    return (
      bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF &&
      bytes[n - 2] === 0xFF && bytes[n - 1] === 0xD9
    );
  }
  return false;
}

/**
 * Chuẩn hoá cột BLOB đọc từ D1 / SQLite (có thể là Uint8Array, ArrayBuffer hoặc mảng số) về Uint8Array.
 */
function avatarToUint8Array(raw) {
  if (!raw) return null;
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (ArrayBuffer.isView(raw)) {
    return new Uint8Array(raw.buffer, raw.byteOffset, raw.byteLength);
  }
  if (Array.isArray(raw)) {
    return new Uint8Array(raw);
  }
  if (typeof raw === 'object' && typeof raw.length === 'number') {
    return new Uint8Array(raw);
  }
  return null;
}

function avatarSafeBind(db, sql, params) {
  const prep = db.prepare(sql);
  return prep.bind.apply(prep, params);
}

/* ============================================================================
 * 2) handlePlayerAvatar(env, uid, body, now) — /api/player/avatar
 * ============================================================================ */
async function handlePlayerAvatar(env, uid, body, now) {
  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = avatarNow(now);

  if (action === 'get') {
    const row = await env.DB.prepare(
      'SELECT akey, mime FROM avatar_meta WHERE uid = ? LIMIT 1'
    ).bind(uid).first();
    return jsonRes({
      ok: true,
      url: row ? avatarUrlFor(row.akey, row.mime) : null
    });
  }

  if (!env || !env.AVATARS) {
    return jsonRes({ ok: false, code: 'AVATARS_OFF' }, 503);
  }

  if (action === 'set') {
    const mime = typeof b.mime === 'string' ? b.mime.trim().toLowerCase() : '';
    if (mime !== 'image/webp' && mime !== 'image/jpeg') {
      return jsonRes({ ok: false, code: 'BAD_IMAGE' }, 400);
    }

    if (typeof b.data !== 'string' || !b.data) {
      return jsonRes({ ok: false, code: 'BAD_IMAGE' }, 400);
    }
    if (b.data.length > AVATAR_MAX_B64_CHARS) {
      return jsonRes({ ok: false, code: 'BAD_SIZE' }, 400);
    }

    const bytes = avatarDecodeBase64(b.data);
    if (!bytes) {
      return jsonRes({ ok: false, code: 'BAD_IMAGE' }, 400);
    }
    if (bytes.length < AVATAR_MIN_BYTES || bytes.length > AVATAR_MAX_BYTES) {
      return jsonRes({ ok: false, code: 'BAD_SIZE' }, 400);
    }
    if (!avatarMatchesMime(bytes, mime)) {
      return jsonRes({ ok: false, code: 'BAD_IMAGE' }, 400);
    }

    const allowed = await allowPerDay(env, 'av:' + uid, AVATAR_MAX_SET_PER_DAY, ts);
    if (!allowed) {
      return jsonRes({ ok: false, code: 'TOO_MANY' }, 429);
    }

    const oldMeta = await env.DB.prepare(
      'SELECT akey FROM avatar_meta WHERE uid = ? LIMIT 1'
    ).bind(uid).first();
    const oldAkey = (oldMeta && oldMeta.akey) ? String(oldMeta.akey) : null;

    // Bước (1): chèn blob mới vào env.AVATARS
    let newAkey = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = newPublicToken();
      try {
        await env.AVATARS.prepare(
          'INSERT INTO avatar_blobs (akey, uid, mime, data, created_at) VALUES (?, ?, ?, ?, ?)'
        ).bind(candidate, uid, mime, bytes, ts).run();
        newAkey = candidate;
        break;
      } catch (err) {
        const msg = String((err && err.message) || err || '');
        if (attempt < 4 && /UNIQUE/i.test(msg)) continue;
        throw err;
      }
    }
    if (!newAkey) {
      return jsonRes({ ok: false, code: 'KEY_COLLISION' }, 500);
    }

    // Bước (2): ghi đè avatar_meta trong env.DB
    try {
      await env.DB.prepare(
        'INSERT INTO avatar_meta (uid, akey, mime, bytes, updated_at) VALUES (?, ?, ?, ?, ?) ' +
        'ON CONFLICT(uid) DO UPDATE SET ' +
        'akey = excluded.akey, mime = excluded.mime, bytes = excluded.bytes, updated_at = excluded.updated_at'
      ).bind(uid, newAkey, mime, bytes.length, ts).run();
    } catch (err) {
      // Cố gắng dọn blob mới vừa ghi nếu bước (2) thất bại
      try {
        await env.AVATARS.prepare('DELETE FROM avatar_blobs WHERE akey = ?').bind(newAkey).run();
      } catch (e) {}
      throw err;
    }

    // Bước (3): xoá blob cũ trong env.AVATARS (lỗi bước này thì bỏ qua)
    if (oldAkey && oldAkey !== newAkey) {
      try {
        await env.AVATARS.prepare('DELETE FROM avatar_blobs WHERE akey = ?').bind(oldAkey).run();
      } catch (e) {}
    }

    return jsonRes({ ok: true, url: avatarUrlFor(newAkey, mime) });
  }

  if (action === 'delete') {
    const oldMeta = await env.DB.prepare(
      'SELECT akey FROM avatar_meta WHERE uid = ? LIMIT 1'
    ).bind(uid).first();

    await env.DB.prepare('DELETE FROM avatar_meta WHERE uid = ?').bind(uid).run();

    try {
      if (oldMeta && oldMeta.akey) {
        await env.AVATARS.prepare('DELETE FROM avatar_blobs WHERE akey = ? OR uid = ?').bind(oldMeta.akey, uid).run();
      } else {
        await env.AVATARS.prepare('DELETE FROM avatar_blobs WHERE uid = ?').bind(uid).run();
      }
    } catch (e) {}

    return jsonRes({ ok: true, url: null });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

/* ============================================================================
 * 3) handleAvatarGet(env, url, request) — GET/HEAD /a/<akey>.<webp|jpg>
 * ============================================================================ */
async function handleAvatarGet(env, url, request) {
  const method = (request && request.method) ? String(request.method).toUpperCase() : 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405 });
  }
  const isHead = (method === 'HEAD');

  let u;
  try {
    u = (url instanceof URL) ? url : new URL(String(url));
  } catch (e) {
    return new Response('Not found', { status: 404 });
  }

  const m = u.pathname.match(AVATAR_PATH_RE);
  if (!m) {
    return new Response('Not found', { status: 404 });
  }

  const akey = m[1];
  const ext = m[2];
  const expectedMime = (ext === 'webp') ? 'image/webp' : 'image/jpeg';

  const cfCache = (typeof caches !== 'undefined' && caches && caches.default) ? caches.default : null;
  const cacheKey = cfCache ? new Request(u.origin + u.pathname, { method: 'GET' }) : null;

  if (cfCache && cacheKey) {
    try {
      const hit = await cfCache.match(cacheKey);
      if (hit) {
        return isHead ? new Response(null, { status: hit.status, headers: hit.headers }) : hit;
      }
    } catch (e) {}
  }

  if (!env || !env.AVATARS) {
    return new Response('Not found', { status: 404 });
  }

  const row = await env.AVATARS.prepare(
    'SELECT mime, data FROM avatar_blobs WHERE akey = ? LIMIT 1'
  ).bind(akey).first();

  if (!row || row.mime !== expectedMime) {
    return new Response('Not found', { status: 404 });
  }

  const bytes = avatarToUint8Array(row.data);
  if (!bytes || bytes.byteLength === 0) {
    return new Response('Not found', { status: 404 });
  }

  const headers = {
    'Content-Type': row.mime,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'cross-origin',
    'Content-Length': String(bytes.byteLength)
  };

  const fullRes = new Response(bytes, { status: 200, headers: headers });

  if (cfCache && cacheKey) {
    try {
      await cfCache.put(cacheKey, fullRes.clone());
    } catch (e) {}
  }

  return isHead ? new Response(null, { status: 200, headers: headers }) : fullRes;
}

/* ============================================================================
 * 4) avatarUrlsForUids, avatarsForClub, handleClubAvatar, avatarDeleteUser
 * ============================================================================ */

async function avatarUrlsForUids(env, uids) {
  const map = new Map();
  if (!Array.isArray(uids) || uids.length === 0) return map;

  const uniq = [];
  const seen = new Set();
  for (let i = 0; i < uids.length; i++) {
    const u = typeof uids[i] === 'string' ? uids[i].trim() : '';
    if (!u || seen.has(u)) continue;
    seen.add(u);
    uniq.push(u);
  }
  if (!uniq.length) return map;

  const rows = await inChunks(uniq, async function (part) {
    const ph = part.map(() => '?').join(', ');
    const res = await avatarSafeBind(
      env.DB,
      'SELECT uid, akey, mime FROM avatar_meta WHERE uid IN (' + ph + ')',
      part
    ).all();
    return (res && res.results) ? res.results : [];
  });

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r && r.uid && r.akey && r.mime) {
      map.set(r.uid, avatarUrlFor(r.akey, r.mime));
    }
  }
  return map;
}

async function avatarsForClub(env, clubId) {
  const out = Object.create(null);
  const res = await env.DB.prepare(
    'SELECT l.player_id, am.akey, am.mime ' +
    'FROM club_player_links l ' +
    'JOIN players p ON p.gid = l.gid ' +
    'JOIN avatar_meta am ON am.uid = p.account_uid ' +
    'LEFT JOIN avatar_hidden ah ON ah.club_id = l.club_id AND ah.uid = p.account_uid ' +
    'WHERE l.club_id = ? AND ah.uid IS NULL'
  ).bind(clubId).all();

  const rows = (res && res.results) ? res.results : [];
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (r && r.player_id && r.akey && r.mime) {
      out[r.player_id] = avatarUrlFor(r.akey, r.mime);
    }
  }
  return out;
}

async function handleClubAvatar(env, clubId, role, uid, body, now) {
  if (role !== 'owner' && role !== 'operator') {
    return jsonRes({ ok: false, code: 'FORBIDDEN' }, 403);
  }

  const b = (body && typeof body === 'object') ? body : {};
  const action = String(b.action || '');
  const ts = avatarNow(now);

  if (action === 'list') {
    const avatars = await avatarsForClub(env, clubId);
    const hidRes = await env.DB.prepare(
      'SELECT DISTINCT l.player_id ' +
      'FROM club_player_links l ' +
      'JOIN players p ON p.gid = l.gid ' +
      'JOIN avatar_hidden ah ON ah.club_id = l.club_id AND ah.uid = p.account_uid ' +
      'WHERE l.club_id = ?'
    ).bind(clubId).all();
    const hidRows = (hidRes && hidRes.results) ? hidRes.results : [];
    const hidden = hidRows.map((r) => r.player_id).filter(Boolean);

    return jsonRes({ ok: true, avatars: avatars, hidden: hidden });
  }

  if (action === 'hide' || action === 'unhide') {
    const playerId = cleanText(b.playerId == null ? '' : b.playerId, 80);
    if (!playerId) {
      return jsonRes({ ok: false, code: 'BAD_PLAYER' }, 400);
    }

    const linkRow = await env.DB.prepare(
      'SELECT p.account_uid AS target_uid ' +
      'FROM club_player_links l ' +
      'JOIN players p ON p.gid = l.gid ' +
      'WHERE l.club_id = ? AND l.player_id = ? ' +
      'LIMIT 1'
    ).bind(clubId, playerId).first();

    if (!linkRow || !linkRow.target_uid) {
      return jsonRes({ ok: false, code: 'NOT_FOUND' }, 404);
    }

    if (action === 'hide') {
      await env.DB.prepare(
        'INSERT INTO avatar_hidden (club_id, uid, at, by_uid) VALUES (?, ?, ?, ?) ' +
        'ON CONFLICT(club_id, uid) DO UPDATE SET at = excluded.at, by_uid = excluded.by_uid'
      ).bind(clubId, linkRow.target_uid, ts, uid || null).run();
      return jsonRes({ ok: true, playerId: playerId, hidden: true });
    }

    await env.DB.prepare(
      'DELETE FROM avatar_hidden WHERE club_id = ? AND uid = ?'
    ).bind(clubId, linkRow.target_uid).run();
    return jsonRes({ ok: true, playerId: playerId, hidden: false });
  }

  return jsonRes({ ok: false, code: 'BAD_ACTION' }, 400);
}

async function avatarDeleteUser(env, uid) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM avatar_meta WHERE uid = ?').bind(uid),
    env.DB.prepare('DELETE FROM avatar_hidden WHERE uid = ?').bind(uid)
  ]);
  if (env && env.AVATARS) {
    await env.AVATARS.prepare('DELETE FROM avatar_blobs WHERE uid = ?').bind(uid).run();
  }
}

/* Cơ sở dữ liệu ảnh (D1 riêng): tạo bảng 1 lần mỗi isolate. Chưa gắn AVATARS thì tính năng ảnh tự tắt. */
let avatarSchemaReady = false;
async function ensureAvatarDb(env) {
  if (avatarSchemaReady || !env || !env.AVATARS) return;
  await env.AVATARS.batch(AVATAR_BLOB_SCHEMA.map(s => env.AVATARS.prepare(s)));
  avatarSchemaReady = true;
}

/* ---------- Thông báo đẩy gắn với việc của CLB (lỗi thông báo không bao giờ làm hỏng việc chính) ---------- */
// Sau các yêu cầu này: gửi ngay tối đa 8 thông báo đang chờ (phần còn lại do Cron 5 phút gửi tiếp)
const PUSH_DRAIN_PATHS = new Set(["/api/club/bills", "/api/player/bills", "/api/public/bill", "/api/club/msg", "/api/player/msg",
  "/api/player/join-request", "/api/player/tour-club", "/api/player/push"]);

async function pushSafe(fn) {
  try { await fn(); } catch (e) { console.error("push notify", e && e.message); }
}

async function clubNameOf(env, clubId) {
  const r = await env.DB.prepare("SELECT club_name FROM clubs WHERE club_id = ?").bind(clubId).first();
  return (r && r.club_name) || clubId;
}

async function staffUids(env, clubId, ownerOnly) {
  const rows = (await env.DB.prepare("SELECT uid FROM club_members WHERE club_id = ?" + (ownerOnly ? " AND role = 'owner'" : "")).bind(clubId).all()).results || [];
  return rows.map(r => r.uid);
}

/** VĐV của CLB → tài khoản: thành viên đã nối + khách đã vào buổi bằng mã QR ngày đó. Trả Map(player_id → [uid]). */
async function uidsOfClubPlayers(env, clubId, day, playerIds) {
  const out = new Map();
  const ids = [...new Set((playerIds || []).filter(Boolean).map(String))];
  for (let i = 0; i < ids.length; i += 40) {
    const part = ids.slice(i, i + 40), ph = part.map(() => "?").join(",");
    const rows = (await env.DB.prepare(
      `SELECT l.player_id AS pid, p.account_uid AS uid FROM club_player_links l JOIN players p ON p.gid = l.gid
         WHERE l.club_id = ? AND p.account_uid IS NOT NULL AND p.account_uid != '' AND l.player_id IN (${ph})
       UNION SELECT v.player_id AS pid, v.uid AS uid FROM club_visits v WHERE v.club_id = ? AND v.day = ? AND v.player_id IN (${ph})`
    ).bind(clubId, ...part, clubId, String(day || ""), ...part).all()).results || [];
    for (const r of rows) {
      if (!r.uid) continue;
      if (!out.has(r.pid)) out.set(r.pid, []);
      if (!out.get(r.pid).includes(r.uid)) out.get(r.pid).push(r.uid);
    }
  }
  return out;
}

/** Sau khi SePay tự xác nhận (báo VĐV) hoặc tiền vào chưa khớp (báo chủ CLB). */
async function sepayNotify(env, hookId, n, now) {
  const cs = await env.DB.prepare("SELECT club_id FROM club_sepay WHERE hook_id = ?").bind(hookId).first();
  if (!cs) return;
  const club = await clubNameOf(env, cs.club_id);
  if (n.kind === "bill_paid") {
    const it = await env.DB.prepare("SELECT bi.player_id, bi.amount, sb.day FROM bill_items bi JOIN session_bills sb ON sb.id = bi.bill_id WHERE bi.id = ? AND bi.club_id = ?").bind(n.itemId, cs.club_id).first();
    if (!it) return;
    const map = await uidsOfClubPlayers(env, cs.club_id, it.day, [it.player_id]);
    await pushNotify(env, map.get(it.player_id) || [], "bill_paid", { club, amount: it.amount, auto: true, tag: n.itemId }, now);
  } else if (n.kind === "bill_mismatch") {
    await pushNotify(env, await staffUids(env, cs.club_id, true), "bill_mismatch", { club, amount: n.amount, content: n.content || "" }, now);
  }
}

AUTO_SCHEMA.push(...PUSH_SCHEMA, ...SEPAY_SCHEMA, ...AVATAR_SCHEMA);


/* ---------- Trận tự ghi + xác nhận của đối thủ ---------- */

const SELF_PER_DAY = 10;
const SELF_CONFIRM_DAYS = 7;
const SELF_KEEP_PENDING_DAYS = 30;

function selfItem(r) {
  return {
    id: r.id, date: r.match_date, place: r.place || "", me: r.me, partner: r.partner || "", opp1: r.opp1, opp2: r.opp2 || "",
    ptsFor: r.pts_for, ptsAgainst: r.pts_against, won: r.won === 1, code: r.confirm_code, status: r.status,
    answeredAt: r.answered_at || null, createdAt: r.created_at,
    expired: r.status === "pending" && Date.now() - r.created_at > SELF_CONFIRM_DAYS * 86400000
  };
}

async function handleSelfMatches(env, uid, body, now) {
  const action = String(body.action || "list");
  if (action === "list" || action === "create") {
    // Trận chờ xác nhận quá 30 ngày thì xoá (của mọi người, bảng nhỏ nên rẻ)
    await env.DB.prepare("DELETE FROM self_matches WHERE status = 'pending' AND created_at < ?").bind(now - SELF_KEEP_PENDING_DAYS * 86400000).run();
  }
  if (action === "list") {
    const rows = (await env.DB.prepare(
      "SELECT * FROM self_matches WHERE uid = ? ORDER BY match_date DESC, created_at DESC LIMIT 50"
    ).bind(uid).all()).results || [];
    return jsonRes({ ok: true, items: rows.map(selfItem) });
  }
  if (action === "delete") {
    const r = await env.DB.prepare("DELETE FROM self_matches WHERE id = ? AND uid = ? AND status = 'pending'").bind(String(body.id || ""), uid).run();
    const n = r && r.meta ? r.meta.changes : 0;
    return n ? jsonRes({ ok: true }) : jsonRes({ ok: false, code: "CANNOT_DELETE", error: "Only unconfirmed matches can be deleted" }, 409);
  }
  if (action !== "create") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  const m = body.match || {};
  const date = String(m.date || "");
  // Ngày theo giờ địa phương của VĐV: chấp nhận tới "hôm nay" ở múi giờ sớm nhất (UTC+14)
  const latest = new Date(now + 14 * 3600000).toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > latest || date < dateKeyDaysAgo(SELF_CONFIRM_DAYS)) {
    return jsonRes({ ok: false, code: "BAD_DATE", error: "Date must be within the last 7 days" }, 400);
  }
  const me = cleanText(m.me, 40), partner = cleanText(m.partner, 40), opp1 = cleanText(m.opp1, 40), opp2 = cleanText(m.opp2, 40), place = cleanText(m.place, 40);
  if (!me || !opp1) return jsonRes({ ok: false, code: "NAMES_REQUIRED", error: "Your name and at least one opponent are required" }, 400);
  if (!!partner !== !!opp2) return jsonRes({ ok: false, code: "SIDES_MISMATCH", error: "Singles: no partner and one opponent. Doubles: a partner and two opponents" }, 400);
  const pf = Number(m.ptsFor), pa = Number(m.ptsAgainst);
  if (!Number.isInteger(pf) || !Number.isInteger(pa) || pf < 0 || pa < 0 || pf > 99 || pa > 99 || pf === pa) {
    return jsonRes({ ok: false, code: "BAD_SCORE", error: "Enter both scores (0-99, not a draw)" }, 400);
  }
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM self_matches WHERE uid = ? AND created_at > ?").bind(uid, now - 86400000).first();
  if (recent && recent.n >= SELF_PER_DAY) return jsonRes({ ok: false, code: "TOO_MANY", error: "At most 10 self-recorded matches per day" }, 429);
  const row = {
    id: newPublicToken(), uid, match_date: date, place, me, partner, opp1, opp2, pts_for: pf, pts_against: pa,
    won: pf > pa ? 1 : 0, confirm_code: newPublicToken(), status: "pending", answered_at: null, created_at: now
  };
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO self_matches (id, uid, match_date, place, me, partner, opp1, opp2, pts_for, pts_against, won, confirm_code, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`
    ).bind(row.id, uid, date, place, me, partner, opp1, opp2, pf, pa, row.won, row.confirm_code, now)
  ]);
  return jsonRes({ ok: true, item: selfItem(row) });
}

/** Trang xác nhận: ai có link (đối thủ) xem trận và trả lời một lần, trong 7 ngày. */
async function publicConfirm(env, code, body) {
  const r = await env.DB.prepare("SELECT * FROM self_matches WHERE confirm_code = ?").bind(code).first();
  if (!r) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  const expired = Date.now() - r.created_at > SELF_CONFIRM_DAYS * 86400000;
  const view = () => ({
    date: r.match_date, place: r.place || "", me: r.me, partner: r.partner || "", opp1: r.opp1, opp2: r.opp2 || "",
    ptsFor: r.pts_for, ptsAgainst: r.pts_against, won: r.won === 1, status: r.status, expired: r.status === "pending" && expired
  });
  const action = String(body.action || "get");
  if (action === "get") return jsonRes({ ok: true, match: view() });
  if (action !== "confirm" && action !== "dispute") return jsonRes({ ok: false, error: "Unknown action" }, 400);
  if (r.status !== "pending") return jsonRes({ ok: false, code: "ALREADY_ANSWERED", match: view() }, 409);
  if (expired) return jsonRes({ ok: false, code: "EXPIRED", match: view() }, 410);
  const status = action === "confirm" ? "confirmed" : "disputed";
  const now = Date.now();
  const res = await env.DB.prepare(
    "UPDATE self_matches SET status = ?, answered_at = ? WHERE confirm_code = ? AND status = 'pending'"
  ).bind(status, now, code).run();
  if (!res || !res.meta || !res.meta.changes) return jsonRes({ ok: false, code: "ALREADY_ANSWERED", match: view() }, 409);
  r.status = status; r.answered_at = now;
  return jsonRes({ ok: true, match: view() });
}

/** Lọc dữ liệu buổi do app gửi: chỉ giữ đúng các trường trang kết quả cần, cắt độ dài. */
function cleanShareData(d) {
  if (!d || typeof d !== "object") return null;
  const date = String(d.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const int = (v, lo, hi) => (typeof v === "number" && isFinite(v)) ? Math.max(lo, Math.min(hi, Math.round(v))) : null;
  const players = (Array.isArray(d.players) ? d.players : []).slice(0, 200).map(p => ({
    n: cleanText(p && p.n, 40) || "?",
    g: p && (p.g === "m" || p.g === "f") ? p.g : null,
    guest: !!(p && p.guest),
    w: int(p && p.w, 0, 999) || 0,
    l: int(p && p.l, 0, 999) || 0,
    e: int(p && p.e, 0, 4000),
    de: int(p && p.de, -999, 999)
  }));
  const np = players.length;
  const side = a => (Array.isArray(a) ? a : []).slice(0, 2).map(i => int(i, 0, 199)).filter(i => i !== null && i < np);
  const matches = (Array.isArray(d.matches) ? d.matches : []).slice(0, 500).map(m => ({
    a: side(m && m.a), b: side(m && m.b),
    sa: int(m && m.sa, 0, 99), sb: int(m && m.sb, 0, 99),
    win: m && (m.win === "a" || m.win === "b") ? m.win : null
  })).filter(m => m.a.length && m.b.length);
  return {
    date, session: cleanText(d.session, 30), hideNames: !!d.hideNames, lang: ["vi", "en", "ja"].includes(d.lang) ? d.lang : "vi",
    players, matches
  };
}

async function handleShare(env, clubId, body, now) {
  const key = cleanText(body.shareKey, 60);
  if (!key) return jsonRes({ ok: false, error: "Missing shareKey" }, 400);
  if (body.action === "revoke") {
    await env.DB.prepare("DELETE FROM session_shares WHERE club_id = ? AND share_key = ?").bind(clubId, key).run();
    return jsonRes({ ok: true, revoked: true });
  }
  const data = cleanShareData(body.data);
  if (!data) return jsonRes({ ok: false, code: "BAD_DATA", error: "Invalid session data" }, 400);
  const json = JSON.stringify(data);
  if (json.length > SHARE_MAX_BYTES) return jsonRes({ ok: false, code: "TOO_LARGE", error: "Session too large to share" }, 413);
  const old = await env.DB.prepare("SELECT token FROM session_shares WHERE club_id = ? AND share_key = ?").bind(clubId, key).first();
  const token = old ? old.token : newPublicToken();
  const stmts = [env.DB.prepare(
    `INSERT INTO session_shares (token, club_id, share_key, data_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(club_id, share_key) DO UPDATE SET data_json = excluded.data_json, updated_at = excluded.updated_at`
  ).bind(token, clubId, key, json, now, now)];
  if (!old) {
    // Mỗi CLB giữ tối đa SHARES_PER_CLUB trang, trang cũ nhất tự xoá
    stmts.push(env.DB.prepare(
      `DELETE FROM session_shares WHERE club_id = ? AND token NOT IN
         (SELECT token FROM session_shares WHERE club_id = ? ORDER BY updated_at DESC LIMIT ?)`
    ).bind(clubId, clubId, SHARES_PER_CLUB));
  }
  await env.DB.batch(stmts);
  return jsonRes({ ok: true, token, players: data.players.length, matches: data.matches.length });
}

async function handlePublic(env, path, body) {
  const token = String(body.token || "");
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  if (path === "/api/public/confirm") return publicConfirm(env, token, body);
  if (path === "/api/public/card") {
    const card = await publicCard(env, token);
    return card ? jsonRes({ ok: true, card }) : jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  }
  const row = await env.DB.prepare(
    "SELECT s.data_json, s.updated_at, c.club_name FROM session_shares s JOIN clubs c ON c.club_id = s.club_id WHERE s.token = ?"
  ).bind(token).first();
  if (!row) return jsonRes({ ok: false, code: "NOT_FOUND", error: "Not found" }, 404);
  return jsonRes({ ok: true, clubName: row.club_name || "", updatedAt: row.updated_at, data: parseObj(row.data_json) });
}

async function handleClubAdmin(request, env, path, body) {
  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  await ensureGuard(env);
  const ipRow = await env.DB.prepare("SELECT locked_until FROM auth_guard WHERE k = ?").bind("ip:" + ip).first();
  if (ipRow && ipRow.locked_until > now) {
    return jsonRes({ ok: false, code: "TOO_MANY_ATTEMPTS", error: "Too many failed attempts, try again later", retryAfter: Math.ceil((ipRow.locked_until - now) / 1000) }, 429);
  }
  const clubId = String(body.clubId || "").trim();
  const label = deviceLabel(body);

  // ----- Không cần tài khoản -----
  if (path === "/api/club/invite-info") {
    const code = String(body.code || "");
    const row = /^[A-Za-z0-9_-]{20,40}$/.test(code)
      ? await env.DB.prepare("SELECT i.*, c.club_name FROM club_invites i JOIN clubs c ON c.club_id = i.club_id WHERE i.code_hash = ?").bind(await sha256Hex(code)).first()
      : null;
    if (!row || row.used_at || row.expires_at < now) {
      await failStmt(env, "ip:" + ip, IP_MAX_FAILS, now).run();
      return jsonRes({ ok: false, code: "INVITE_INVALID", error: "Invite link is invalid or expired" }, 404);
    }
    return jsonRes({ ok: true, clubId: row.club_id, clubName: row.club_name, role: row.role, expiresAt: row.expires_at });
  }

  if (path === "/api/club/info" || path === "/api/club/sheets" || path === "/api/club/share" || path === "/api/club/checkin" || path === "/api/club/link" || path === "/api/club/avatar-list" ||
      path === "/api/club/ledger" || path === "/api/club/report" || path === "/api/club/bank-view") {
    const dev = await verifyDevice(env, clubId, String(body.deviceToken || ""), now);
    if (!dev.ok) {
      if (dev.code === "BAD_TOKEN") await recordFail(env, ip, clubId, now);
      return jsonRes({ ok: false, code: dev.code, error: dev.error }, 401);
    }
    if (path === "/api/club/share") return handleShare(env, clubId, body, now);
    if (path === "/api/club/checkin") return handleCheckinCode(env, clubId, body, now);
    if (path === "/api/club/link") return handleLinkInvite(env, clubId, body, now);
    if (path === "/api/club/avatar-list") return jsonRes({ ok: true, avatars: await avatarsForClub(env, clubId) });
    if (path === "/api/club/ledger") return handleLedger(env, clubId, body, now);
    if (path === "/api/club/report") return clubReport(env, clubId, body, now);
    if (path === "/api/club/bank-view") {
      // Máy CLB (mã máy) đọc tài khoản nhận tiền để hiện mã QR chuyển khoản tại sân; chỉ chủ CLB đổi được (/api/club/bank)
      const row = await env.DB.prepare("SELECT bin, account_no, account_name FROM club_bank WHERE club_id = ?").bind(clubId).first();
      return jsonRes({ ok: true, bank: row ? { bin: row.bin, accountNo: row.account_no, accountName: row.account_name } : null });
    }
    if (path === "/api/club/sheets") {
      if (!env.SHEETS_RELAY_SECRET) return jsonRes({ ok: false, code: "RELAY_NOT_CONFIGURED", error: "Sheets relay is not set up" }, 501);
      const payload = body.payload && typeof body.payload === "object" ? body.payload : {};
      const data = Object.assign({}, payload, { clubId, clubName: payload.clubName || dev.clubName, relaySecret: env.SHEETS_RELAY_SECRET });
      delete data.clubKey;
      // Chờ Google Sheets tối đa SHEETS_RELAY_WAIT_MS: lâu hơn thì điện thoại (nhất là iPhone, ~60 giây) tự cắt kết nối
      // và báo "Failed to fetch" dù Google vẫn ghi xong. Chậm / không tới được / Google lỗi tạm thời → máy chủ nhận việc,
      // gửi bù từ dữ liệu trên máy chủ ở lượt Cron kế tiếp (vài phút), máy CLB coi như đã giao.
      const queue = async (why) => {
        await env.DB.prepare("INSERT INTO sheet_due (club_id, due_at) VALUES (?, ?) ON CONFLICT(club_id) DO UPDATE SET due_at = excluded.due_at")
          .bind(clubId, now).run();
        return jsonRes({ ok: true, queued: true, code: "QUEUED", why });
      };
      // Chỉ bản sao lưu mới giao lại được (máy chủ tự dựng lại từ dữ liệu của nó); đọc lịch sử từ Sheets thì vẫn chờ như cũ
      const canQueue = payload.action === "backup_badminton";
      const ac = new AbortController();
      const timer = canQueue ? setTimeout(() => ac.abort(), Number(env.SHEETS_RELAY_WAIT_MS) || SHEETS_RELAY_WAIT_MS) : null;
      let res, text;
      try {
        res = await fetch(env.SHEET_URL || DEFAULT_SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data), signal: ac.signal });
        text = await res.text();
      } catch (e) {
        if (canQueue) return queue(ac.signal.aborted ? "slow" : "unreachable");
        return jsonRes({ ok: false, code: "SHEETS_UNREACHABLE", error: "Google Sheets unreachable" }, 502);
      } finally { if (timer) clearTimeout(timer); }
      const j = parseObj(text);
      if (!j) {
        if (canQueue && res.status >= 500) return queue("http " + res.status);
        return jsonRes({ ok: false, code: "SHEETS_BAD_RESPONSE", error: "Google Sheets returned an unexpected reply (HTTP " + res.status + ")" }, 502);
      }
      // Lỗi tạm thời phía Google (bận, quá thời gian…) → giao lại; lỗi 4xx (sai mã, sai dữ liệu) thì báo ngay cho máy
      if (canQueue && j.ok !== true && !(Number(j.code) >= 400 && Number(j.code) < 500)) return queue("sheets " + String(j.error || j.code || "error").slice(0, 80));
      if (j.ok === true && payload.action === "backup_badminton" && payload.full === true) {
        // Máy gửi bản ĐẦY ĐỦ (Kết thúc buổi: mọi trận trên máy) → đêm nay máy chủ không cần gửi bù các trận trước lúc này
        try {
          await env.DB.prepare(
            `INSERT INTO sheet_backup (club_id, dev_at) VALUES (?, ?)
             ON CONFLICT(club_id) DO UPDATE SET dev_at = MAX(sheet_backup.dev_at, excluded.dev_at)`
          ).bind(clubId, now).run();
        } catch (e) { console.error("sheet_backup", e && e.message); }
      }
      return jsonRes(j);
    }
    const club = await env.DB.prepare("SELECT secret_hash FROM clubs WHERE club_id = ?").bind(clubId).first();
    const owner = await env.DB.prepare("SELECT uid, email FROM club_members WHERE club_id = ? AND role = 'owner'").bind(clubId).first();
    let myRole = null, pending = 0;
    if (body.idToken) {
      try { myRole = await roleOf(env, clubId, (await verifyFirebaseToken(body.idToken, env, now)).uid); } catch (e) { myRole = null; }
    }
    let pendingExtra = 0, pendingExchange = 0, unreadMsgs = 0;
    if (myRole) {
      pending = (await env.DB.prepare("SELECT COUNT(*) AS n FROM join_requests WHERE club_id = ? AND status = 'pending'").bind(clubId).first()).n;
      unreadMsgs = (await env.DB.prepare("SELECT COUNT(*) AS n FROM club_messages WHERE club_id = ? AND from_club = 0 AND read_at IS NULL").bind(clubId).first()).n;
    }
    if (myRole === "owner") {
      pendingExtra = (await env.DB.prepare("SELECT COUNT(*) AS n FROM extra_matches WHERE club_id = ? AND status = 'confirmed'").bind(clubId).first()).n;
      pendingExchange = (await env.DB.prepare("SELECT COUNT(*) AS n FROM (SELECT 1 FROM exchange_members WHERE home_club = ? AND imported = 0 GROUP BY host_club, day)").bind(clubId).first()).n;
    }
    return jsonRes({
      ok: true, hasOwner: !!owner, ownerEmail: owner ? maskEmail(owner.email) : "", myRole,
      pendingRequests: pending, pendingExtra, pendingExchange, unreadMsgs, newPassword: !!(club && isPbkdf2(club.secret_hash)), relay: !!env.SHEETS_RELAY_SECRET,
      sheets: await sheetBackupInfo(env, clubId)
    });
  }

  // ----- Cần tài khoản BadminPass -----
  const a = await authAccount(env, body, ip, now);
  if (a.res) return a.res;
  const who = a.who;

  if (path === "/api/player/join-request") {
    let jcid = clubId;
    if (!jcid && /^[A-Za-z0-9_-]{8,40}$/.test(String(body.pid || ""))) {
      const pr = await env.DB.prepare("SELECT club_id FROM club_profiles WHERE pid = ? AND listed = 1").bind(String(body.pid)).first();
      jcid = pr ? pr.club_id : "";
    }
    return joinRequest(env, jcid, who, body, now);
  }
  if (path === "/api/player/me") {
    const prof = await playerProfile(env, who.uid);
    let avatar = null;
    try { avatar = (await avatarUrlsForUids(env, [who.uid])).get(who.uid) || null; } catch (e) { avatar = null; }
    const staffRow = await env.DB.prepare("SELECT 1 AS x FROM club_members WHERE uid = ? LIMIT 1").bind(who.uid).first();
    return jsonRes(Object.assign({ ok: true }, prof, { avatar, staff: !!staffRow }));
  }
  if (path === "/api/player/push") return handlePlayerPush(env, who.uid, body, now);
  if (path === "/api/player/avatar") { await ensureAvatarDb(env); return handlePlayerAvatar(env, who.uid, body, now); }
  if (path === "/api/player/card") return handleCard(env, who.uid, body, now);
  if (path === "/api/player/history") { const r = await playerHistory(env, who.uid, body); return jsonRes(r, r.ok ? 200 : 400); }
  if (path === "/api/player/stats") return jsonRes(await playerStats(env, who.uid, body, now));
  if (path === "/api/player/extra") return handleExtraPlayer(env, who.uid, body, now);
  if (path === "/api/player/tour") return handleTourManage(env, who.uid, body, now);
  if (path === "/api/player/prefs") {
    if (body.action === "save") {
      const tier = TIERS.includes(body.selfTier) ? body.selfTier : null;
      await env.DB.prepare("INSERT INTO account_prefs (uid, self_tier, updated_at) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET self_tier = excluded.self_tier, updated_at = excluded.updated_at")
        .bind(who.uid, tier, now).run();
      return jsonRes({ ok: true, selfTier: tier });
    }
    const pr = await env.DB.prepare("SELECT self_tier FROM account_prefs WHERE uid = ?").bind(who.uid).first();
    return jsonRes({ ok: true, selfTier: pr ? pr.self_tier : null });
  }
  if (path === "/api/player/self") return handleSelfMatches(env, who.uid, body, now);
  if (path === "/api/player/link") return linkAccept(env, who.uid, body, now);
  if (path === "/api/player/msg") return handlePlayerMsg(env, who.uid, body, now);
  if (path === "/api/player/bills") return handlePlayerBills(env, who.uid, body, now);
  if (path === "/api/player/league") return handlePlayerLeague(env, who.uid, body, now);
  if (path === "/api/player/tour-invites") return handlePlayerTourInvites(env, who.uid, body, now);
  if (path === "/api/player/tour-club") return handleTourClub(env, who.uid, body, now);
  if (path === "/api/player/leave") {
    await env.DB.batch([
      env.DB.prepare(
        "UPDATE players SET account_uid = NULL, kind = 'club', updated_at = ? WHERE account_uid = ? AND gid IN (SELECT gid FROM club_player_links WHERE club_id = ?)"
      ).bind(now, who.uid, clubId),
      env.DB.prepare("DELETE FROM join_requests WHERE club_id = ? AND uid = ?").bind(clubId, who.uid)
    ]);
    return jsonRes({ ok: true });
  }

  if (path === "/api/club/account-login") {
    if (!clubId) {
      const rows = (await env.DB.prepare(
        "SELECT m.club_id, m.role, c.club_name FROM club_members m JOIN clubs c ON c.club_id = m.club_id WHERE m.uid = ? ORDER BY c.club_name"
      ).bind(who.uid).all()).results || [];
      return jsonRes({ ok: true, clubs: rows.map(r => ({ clubId: r.club_id, clubName: r.club_name, role: r.role })) });
    }
    const role = await roleOf(env, clubId, who.uid);
    if (!role) return jsonRes({ ok: false, code: "NOT_MEMBER", error: "This account has no role in the club" }, 403);
    const club = await env.DB.prepare("SELECT club_name FROM clubs WHERE club_id = ?").bind(clubId).first();
    const d = await issueDevice(env, clubId, who.uid, "account", label, now);
    return jsonRes({ ok: true, deviceToken: d.token, clubId, clubName: club ? club.club_name : clubId, role });
  }

  if (path === "/api/club/join") {
    const code = String(body.code || "");
    const inv = /^[A-Za-z0-9_-]{20,40}$/.test(code)
      ? await env.DB.prepare("SELECT i.*, c.club_name FROM club_invites i JOIN clubs c ON c.club_id = i.club_id WHERE i.code_hash = ?").bind(await sha256Hex(code)).first()
      : null;
    if (!inv || inv.used_at || inv.expires_at < now) {
      await failStmt(env, "ip:" + ip, IP_MAX_FAILS, now).run();
      return jsonRes({ ok: false, code: "INVITE_INVALID", error: "Invite link is invalid or expired" }, 404);
    }
    const used = await env.DB.prepare("UPDATE club_invites SET used_by = ?, used_at = ? WHERE code_hash = ? AND used_at IS NULL").bind(who.uid, now, inv.code_hash).run();
    if (!used.meta || used.meta.changes !== 1) return jsonRes({ ok: false, code: "INVITE_INVALID", error: "Invite link was already used" }, 404);
    const role = (await roleOf(env, inv.club_id, who.uid)) || inv.role;
    const d = await issueDevice(env, inv.club_id, who.uid, "invite", label, now, [
      env.DB.prepare(
        "INSERT OR IGNORE INTO club_members (club_id, uid, role, email, added_at, added_by) VALUES (?, ?, ?, ?, ?, ?)"
      ).bind(inv.club_id, who.uid, inv.role, who.email, now, inv.created_by)
    ]);
    return jsonRes({ ok: true, deviceToken: d.token, clubId: inv.club_id, clubName: inv.club_name, role });
  }

  const club = clubId ? await env.DB.prepare("SELECT club_name, secret_hash FROM clubs WHERE club_id = ?").bind(clubId).first() : null;
  if (!club) return jsonRes({ ok: false, code: "CLUB_NOT_FOUND", error: "Club not found" }, 404);

  if (path === "/api/club/claim") {
    const st = await guardState(env, ip, clubId);
    const until = guardBlocked(st, now);
    if (until) return jsonRes({ ok: false, code: "TOO_MANY_ATTEMPTS", error: "Too many wrong club keys, try again later", retryAfter: Math.ceil((until - now) / 1000) }, 429);
    if (badKeyFormat(body.newKey)) return jsonRes({ ok: false, code: "WEAK_KEY", error: "New club password needs at least " + NEW_KEY_MIN + " characters" }, 400);
    if (!(await keyMatches(club.secret_hash, clubId, String(body.clubKey || "")))) {
      await recordFail(env, ip, clubId, now);
      return jsonRes({ ok: false, code: "BAD_KEY", error: "Wrong club password" }, 401);
    }
    if (await keyMatches(club.secret_hash, clubId, body.newKey)) return jsonRes({ ok: false, code: "SAME_KEY", error: "Choose a new password" }, 400);
    const ins = await env.DB.prepare(
      `INSERT INTO club_members (club_id, uid, role, email, added_at, added_by)
       SELECT ?, ?, 'owner', ?, ?, NULL WHERE NOT EXISTS (SELECT 1 FROM club_members WHERE club_id = ? AND role = 'owner')
       ON CONFLICT(club_id, uid) DO UPDATE SET role = 'owner', email = excluded.email`
    ).bind(clubId, who.uid, who.email, now, clubId).run();
    if (!ins.meta || ins.meta.changes !== 1) return jsonRes({ ok: false, code: "HAS_OWNER", error: "This club already has an owner" }, 409);
    const stmts = [env.DB.prepare("UPDATE clubs SET secret_hash = ?, updated_at = ? WHERE club_id = ?").bind(await hashNewKey(body.newKey), now, clubId)];
    if (typeof body.deviceToken === "string" && body.deviceToken) {
      stmts.push(env.DB.prepare("UPDATE club_devices SET uid = ? WHERE token_hash = ? AND club_id = ?").bind(who.uid, await sha256Hex(body.deviceToken), clubId));
    }
    await env.DB.batch(stmts);
    return jsonRes({ ok: true, role: "owner" });
  }

  const role = await roleOf(env, clubId, who.uid);
  const staff = role === "owner" || role === "operator";
  if (!staff) return jsonRes({ ok: false, code: "NOT_MEMBER", error: "This account has no role in the club" }, 403);

  if (path === "/api/club/msg") return handleClubMsg(env, clubId, who, role, body, now);
  if (path === "/api/club/bank") return handleClubBank(env, clubId, role, who.uid, body, now);
  if (path === "/api/club/bills") return handleClubBills(env, clubId, role, who.uid, body, now);
  if (path === "/api/club/export") return handleClubExport(env, clubId, role, who.uid, body, now);
  if (path === "/api/club/league") return handleClubLeague(env, clubId, role, who.uid, body, now);
  if (path === "/api/club/sepay") return handleClubSepay(env, clubId, role, who.uid, body, now);
  if (path === "/api/club/avatars") return handleClubAvatar(env, clubId, role, who.uid, body, now);
  if (path === "/api/club/requests") {
    const rows = (await env.DB.prepare(
      "SELECT uid, name, created_at FROM join_requests WHERE club_id = ? AND status = 'pending' ORDER BY created_at LIMIT 100"
    ).bind(clubId).all()).results || [];
    return jsonRes({ ok: true, requests: rows.map(r => ({ uid: r.uid, name: r.name, createdAt: r.created_at })) });
  }
  if (path === "/api/club/decide") {
    const req = await env.DB.prepare("SELECT * FROM join_requests WHERE club_id = ? AND uid = ?").bind(clubId, String(body.uid || "")).first();
    if (!req || req.status !== "pending") return jsonRes({ ok: false, code: "REQUEST_NOT_FOUND", error: "No pending request" }, 404);
    if (body.approve !== true) {
      await env.DB.prepare("UPDATE join_requests SET status = 'rejected', decided_by = ?, decided_at = ? WHERE club_id = ? AND uid = ?").bind(who.uid, now, clubId, req.uid).run();
      return jsonRes({ ok: true, status: "rejected" });
    }
    const playerId = String(body.playerId || "");
    const p = await env.DB.prepare("SELECT deleted, data_json FROM club_players WHERE club_id = ? AND player_id = ?").bind(clubId, playerId).first();
    const pd = p ? (parseObj(p.data_json) || {}) : null;
    if (!p || p.deleted || (pd && pd.guest)) return jsonRes({ ok: false, code: "BAD_PLAYER", error: "Pick a club member (not a guest)" }, 400);
    const g = await ensurePlayerGid(env, clubId, playerId, now);
    if (!g || !g.gid) return jsonRes({ ok: false, code: "BAD_PLAYER", error: "Player not ready, sync and try again" }, 409);
    if (g.account_uid && g.account_uid !== req.uid) return jsonRes({ ok: false, code: "PLAYER_TAKEN", error: "This player is linked to another account" }, 409);
    const other = await env.DB.prepare(
      "SELECT 1 AS x FROM players p JOIN club_player_links l ON l.gid = p.gid WHERE p.account_uid = ? AND l.club_id = ? AND l.player_id != ?"
    ).bind(req.uid, clubId, playerId).first();
    if (other) return jsonRes({ ok: false, code: "ALREADY_LINKED", error: "This account is linked to another player in the club" }, 409);
    await env.DB.batch([
      env.DB.prepare("UPDATE players SET account_uid = ?, kind = 'account', updated_at = ? WHERE gid = ?").bind(req.uid, now, g.gid),
      env.DB.prepare("UPDATE join_requests SET status = 'approved', decided_by = ?, decided_at = ?, player_id = ? WHERE club_id = ? AND uid = ?").bind(who.uid, now, playerId, clubId, req.uid)
    ]);
    return jsonRes({ ok: true, status: "approved" });
  }

  if (role !== "owner") return jsonRes({ ok: false, code: "NOT_OWNER", error: "Only the club owner can do this" }, 403);

  if (path === "/api/club/profile") return handleProfile(env, clubId, body, now);
  if (path === "/api/club/extra") return handleExtraOwner(env, clubId, who, body, now);
  if (path === "/api/club/exchange") return handleExchangeImport(env, clubId, body, now);

  if (path === "/api/club/password") {
    if (badKeyFormat(body.newKey)) return jsonRes({ ok: false, code: "WEAK_KEY", error: "New club password needs at least " + NEW_KEY_MIN + " characters" }, 400);
    await env.DB.prepare("UPDATE clubs SET secret_hash = ?, updated_at = ? WHERE club_id = ?").bind(await hashNewKey(body.newKey), now, clubId).run();
    return jsonRes({ ok: true });
  }
  if (path === "/api/club/invite") {
    if (!(await allowPerDay(env, "inv:" + clubId, 20, now))) return jsonRes({ ok: false, code: "TOO_MANY_INVITES", error: "Too many invites today" }, 429);
    const code = newInviteCode();
    await env.DB.batch([
      env.DB.prepare(
        "INSERT INTO club_invites (code_hash, club_id, role, created_by, created_at, expires_at) VALUES (?, ?, 'operator', ?, ?, ?)"
      ).bind(await sha256Hex(code), clubId, who.uid, now, now + INVITE_TTL_MS),
      env.DB.prepare("DELETE FROM club_invites WHERE club_id = ? AND expires_at < ?").bind(clubId, now - 7 * 24 * 3600 * 1000)
    ]);
    return jsonRes({ ok: true, code, expiresAt: now + INVITE_TTL_MS });
  }
  if (path === "/api/club/staff") {
    const members = (await env.DB.prepare("SELECT uid, role, email, added_at FROM club_members WHERE club_id = ? ORDER BY added_at").bind(clubId).all()).results || [];
    const devices = (await env.DB.prepare(
      "SELECT token_hash, uid, via, label, created_at, last_seen_at, revoked_at FROM club_devices WHERE club_id = ? ORDER BY last_seen_at DESC LIMIT 200"
    ).bind(clubId).all()).results || [];
    const emailOf = {};
    members.forEach(m => { emailOf[m.uid] = m.email; });
    return jsonRes({
      ok: true,
      members: members.map(m => ({ uid: m.uid, role: m.role, email: m.email || "", addedAt: m.added_at, me: m.uid === who.uid })),
      devices: devices.map(d => ({
        id: d.token_hash, label: d.label || "", via: d.via, email: d.uid ? (emailOf[d.uid] || "") : "",
        createdAt: d.created_at, lastSeenAt: d.last_seen_at, revoked: !!d.revoked_at
      }))
    });
  }
  // Chuyển quyền chủ CLB cho một người điều hành (đã vào CLB bằng tài khoản). Chủ cũ thành người điều hành.
  // Hai câu lệnh trong một lô (giao dịch): hạ mình chỉ khi người nhận đang là người điều hành; nâng người nhận chỉ khi mình vừa được hạ.
  if (path === "/api/club/transfer") {
    if (body.confirm !== true) return jsonRes({ ok: false, code: "CONFIRM_REQUIRED", error: "Confirm the transfer" }, 400);
    const to = typeof body.uid === "string" ? body.uid : "";
    if (!to || to === who.uid) return jsonRes({ ok: false, code: "BAD_TARGET", error: "Pick another organizer" }, 400);
    const target = await env.DB.prepare("SELECT role, email FROM club_members WHERE club_id = ? AND uid = ?").bind(clubId, to).first();
    if (!target || target.role !== "operator") return jsonRes({ ok: false, code: "NOT_OPERATOR", error: "Ownership can only go to an organizer who joined with an account" }, 400);
    const out = await env.DB.batch([
      env.DB.prepare(
        "UPDATE club_members SET role = 'operator' WHERE club_id = ? AND uid = ? AND role = 'owner' AND EXISTS (SELECT 1 FROM club_members WHERE club_id = ? AND uid = ? AND role = 'operator')"
      ).bind(clubId, who.uid, clubId, to),
      env.DB.prepare(
        "UPDATE club_members SET role = 'owner', added_by = ? WHERE club_id = ? AND uid = ? AND role = 'operator' AND EXISTS (SELECT 1 FROM club_members WHERE club_id = ? AND uid = ? AND role = 'operator')"
      ).bind(who.uid, clubId, to, clubId, who.uid)
    ]);
    if (!out[1] || !out[1].meta || out[1].meta.changes !== 1) return jsonRes({ ok: false, code: "TRANSFER_FAILED", error: "Could not transfer, reload and try again" }, 409);
    await pushSafe(() => pushNotify(env, [to], "owner_new", { club: club.club_name || clubId, tag: clubId }, now));
    return jsonRes({ ok: true, role: "operator", owner: { uid: to, email: target.email || "" } });
  }
  if (path === "/api/club/remove") {
    let r;
    if (body.uid) {
      if (body.uid === who.uid) return jsonRes({ ok: false, code: "CANNOT_REMOVE_SELF", error: "The owner cannot remove themselves" }, 400);
      const out = await env.DB.batch([
        env.DB.prepare("DELETE FROM club_members WHERE club_id = ? AND uid = ? AND role != 'owner'").bind(clubId, String(body.uid)),
        env.DB.prepare("UPDATE club_devices SET revoked_at = ? WHERE club_id = ? AND uid = ? AND revoked_at IS NULL").bind(now, clubId, String(body.uid))
      ]);
      r = (out[0].meta.changes || 0) + (out[1].meta.changes || 0);
    } else if (body.deviceId) {
      r = (await env.DB.prepare("UPDATE club_devices SET revoked_at = ? WHERE club_id = ? AND token_hash = ? AND revoked_at IS NULL").bind(now, clubId, String(body.deviceId)).run()).meta.changes;
    } else if (body.allExcept) {
      r = (await env.DB.prepare(
        "UPDATE club_devices SET revoked_at = ? WHERE club_id = ? AND token_hash != ? AND revoked_at IS NULL AND (uid IS NULL OR uid != ?)"
      ).bind(now, clubId, String(body.allExcept), who.uid).run()).meta.changes;
    } else {
      return jsonRes({ ok: false, error: "Nothing to remove" }, 400);
    }
    return jsonRes({ ok: true, removed: r || 0 });
  }
  return jsonRes({ ok: false, error: "Not found" }, 404);
}

/* ---------- Xử lý request ---------- */

async function handleSync(env, clubId, body, auth) {
  const now = Date.now();
  const since = Number(body.since || 0);
  const changes = Array.isArray(body.changes) ? body.changes : [];
  if (changes.length > MAX_CHANGES) return jsonRes({ ok: false, error: "Too many changes" }, 413);
  for (const ch of changes) {
    if (!ch || !ch.data) continue;
    const size = JSON.stringify(ch.data).length;
    if (size > (ch.kind === "meta" ? MAX_META_BYTES : MAX_RECORD_BYTES)) {
      return jsonRes({ ok: false, code: "RECORD_TOO_LARGE", error: "Record too large: " + ch.kind + ":" + String(ch.data.id || "") }, 413);
    }
  }

  // Ảnh chụp Elo mới? So với bản đang lưu TRƯỚC khi ghi đè meta.
  const snapCh = changes.find(ch => ch && ch.kind === "meta" && !ch.del && ch.data && ch.data.eloSnapshot &&
    typeof ch.data.eloSnapshot.at === "number" && ch.data.eloSnapshot.r && typeof ch.data.eloSnapshot.r === "object");
  let newSnap = null, oldSnapAt = null;
  if (snapCh) {
    try {
      const old = await env.DB.prepare("SELECT data_json FROM club_meta WHERE club_id = ?").bind(clubId).first();
      const oldSnap = old ? (parseObj(old.data_json) || {}).eloSnapshot : null;
      if (!oldSnap || oldSnap.at !== snapCh.data.eloSnapshot.at) newSnap = snapCh.data.eloSnapshot;
      if (oldSnap && typeof oldSnap.at === "number") oldSnapAt = oldSnap.at;
    } catch (e) { newSnap = null; }
  }

  const stmts = [], recIdx = [];   // recIdx[i] = mã bản ghi của câu lệnh i (VĐV / trận có kèm thời điểm sửa)
  if (body.purgeMatches === true) stmts.push(...purgeStmts(env, clubId, now));
  else if (isDateKey(body.purgeBefore)) stmts.push(...purgeStmts(env, clubId, now, body.purgeBefore));   // app tự kết thúc buổi ngày cũ
  for (const ch of changes) {
    if (!ch || !ch.data) continue;
    ch._client = true;
    if (ch.kind === "p" && ch.data.id) { recIdx[stmts.length] = Number.isFinite(Number(ch.e)) ? "p:" + ch.data.id : null; stmts.push(playerStmt(env, clubId, ch, now)); }
    else if (ch.kind === "m" && ch.data.id) { recIdx[stmts.length] = Number.isFinite(Number(ch.e)) ? "m:" + ch.data.id : null; stmts.push(matchStmt(env, clubId, ch, now)); }
    else if (ch.kind === "meta" && !ch.del) stmts.push(metaStmt(env, clubId, ch, now));
  }
  const stale = [];
  if (stmts.length) {
    const res = await env.DB.batch(stmts);
    res.forEach((r, i) => { if (recIdx[i] && r && r.meta && r.meta.changes === 0) stale.push(recIdx[i]); });
  }
  // Đường cao tốc: báo các máy khác của CLB đồng bộ ngay
  if (stmts.length > stale.length) await hubNotify(env, clubId, auth && auth.deviceHash, now);

  if (newSnap) {
    try { await env.DB.batch(eloHistoryStmts(env, clubId, newSnap, now, oldSnapAt)); }
    catch (e) { console.error("elo_history failed", clubId, e && e.message); }
  }

  // ID toàn cầu: lô riêng, lỗi ở đây không làm hỏng đồng bộ (dữ liệu CLB đã lưu ở trên)
  const hasP = changes.some(ch => ch && ch.kind === "p" && ch.data && ch.data.id);
  const hasM = changes.some(ch => ch && ch.kind === "m" && ch.data && ch.data.id);
  if (hasP || hasM) {
    try {
      await env.DB.batch(globalIdStmts(env, clubId, now, hasP, hasM));
    } catch (e) {
      console.error("global id index failed", clubId, e && e.message);
    }
  }
  if (hasM) {
    try { await rateClubMatches(env, clubId, now, RATE_BATCH); }
    catch (e) { console.error("rating failed", clubId, e && e.message); }
  }

  const [metaAll, pRows, mRows] = await Promise.all([
    env.DB.prepare("SELECT * FROM club_meta WHERE club_id = ?").bind(clubId).first(),
    env.DB.prepare("SELECT * FROM club_players WHERE club_id = ? AND updated_at > ?").bind(clubId, since).all(),
    env.DB.prepare(`
      SELECT m.*, EXISTS(SELECT 1 FROM club_match_archive a WHERE a.club_id = m.club_id AND a.match_id = m.match_id) AS in_archive
      FROM club_matches m WHERE m.club_id = ? AND m.updated_at > ?
    `).bind(clubId, since).all()
  ]);

  const maps = legacyMaps(metaAll);
  const out = [];
  for (const r of (pRows.results || [])) {
    if (r.deleted === 1) { out.push({ id: "p:" + r.player_id, kind: "p", del: true, data: { id: r.player_id } }); continue; }
    const x = playerFromRow(r, maps);
    out.push({ id: "p:" + r.player_id, kind: "p", del: false, full: x.full, data: x.data });
  }
  for (const r of (mRows.results || [])) {
    if (r.deleted === 1) {
      out.push({ id: "m:" + r.match_id, kind: "m", del: true, archived: r.in_archive === 1, data: { id: r.match_id } });
      continue;
    }
    const x = matchFromRow(r);
    out.push({ id: "m:" + r.match_id, kind: "m", del: false, full: x.full, data: x.data });
  }
  if (metaAll && metaAll.updated_at > since) {
    const x = metaFromRow(metaAll);
    out.push({ id: "meta", kind: "meta", del: false, full: x.full, data: x.data });
  }
  // Bản gửi lên cũ hơn bản đang có (máy khác sửa sau): trả bản đang có để app lấy theo
  if (stale.length) {
    const want = (k) => stale.filter(x => x.charAt(0) === k).map(x => x.slice(2));
    const [ps, ms] = [want("p"), want("m")];
    const q = (n) => Array(n).fill("?").join(",");
    const [sp, sm] = await Promise.all([
      ps.length ? env.DB.prepare(`SELECT * FROM club_players WHERE club_id = ? AND player_id IN (${q(ps.length)})`).bind(clubId, ...ps).all() : { results: [] },
      ms.length ? env.DB.prepare(`SELECT * FROM club_matches WHERE club_id = ? AND match_id IN (${q(ms.length)})`).bind(clubId, ...ms).all() : { results: [] }
    ]);
    const byId = new Map(out.map((c, i) => [c.id, i]));
    const put = (c) => { c.stale = true; if (byId.has(c.id)) out[byId.get(c.id)] = c; else out.push(c); };
    for (const r of (sp.results || [])) {
      if (r.deleted === 1) put({ id: "p:" + r.player_id, kind: "p", del: true, data: { id: r.player_id } });
      else { const x = playerFromRow(r, maps); put({ id: "p:" + r.player_id, kind: "p", del: false, full: x.full, data: x.data }); }
    }
    for (const r of (sm.results || [])) {
      if (r.deleted === 1) put({ id: "m:" + r.match_id, kind: "m", del: true, data: { id: r.match_id } });
      else { const x = matchFromRow(r); put({ id: "m:" + r.match_id, kind: "m", del: false, full: x.full, data: x.data }); }
    }
  }
  const resp = { ok: true, api: 2, now, changes: out };
  if (stale.length) resp.stale = stale;
  return jsonRes(resp);
}

async function handleRestore(env, clubId, body, auth) {
  const now = Date.now();
  const archiveFrom = isDateKey(body.archiveFrom) ? body.archiveFrom : dateKeyDaysAgo(ARCHIVE_DEFAULT_DAYS);
  const [metaRow, pRes, mRes, aRes] = await Promise.all([
    env.DB.prepare("SELECT * FROM club_meta WHERE club_id = ?").bind(clubId).first(),
    env.DB.prepare("SELECT * FROM club_players WHERE club_id = ? AND deleted = 0").bind(clubId).all(),
    env.DB.prepare("SELECT * FROM club_matches WHERE club_id = ? AND deleted = 0").bind(clubId).all(),
    env.DB.prepare(
      "SELECT data_json FROM club_match_archive WHERE club_id = ? AND match_date >= ? ORDER BY match_date LIMIT ?"
    ).bind(clubId, archiveFrom, ARCHIVE_MAX_ROWS).all()
  ]);
  const maps = legacyMaps(metaRow);
  const meta = metaRow ? metaFromRow(metaRow).data : {};
  const state = Object.assign({
    lang: "vi", courts: 1, auto: true, rebalanceQ: true, matchMode: "random", bill: {}
  }, meta, {
    clubId,
    clubName: auth.clubName,
    players: (pRes.results || []).map(r => playerFromRow(r, maps).data),
    matches: (mRes.results || []).map(r => matchFromRow(r).data),
    archived: (aRes.results || []).map(r => stripEdit(parseObj(r.data_json))).filter(Boolean)
  });
  return jsonRes({ ok: true, api: 2, now, isNew: !!auth.isNew, state });
}

/* ---------- Sao lưu Google Sheets: máy chủ tự gửi bù mỗi đêm ----------
 * Máy CLB gửi bản sao lưu sau mỗi trận (gom 60 giây) và khi bấm "Kết thúc buổi". Nhưng máy có thể tắt app ngay sau
 * trận cuối, mất mạng, hoặc không ai bấm "Kết thúc buổi" → Google Sheets thiếu trận. Mỗi đêm 00:30–06:00 giờ Việt Nam
 * (mỗi lượt Cron 5 phút tối đa SHEETS_NIGHT_PER_TICK CLB), máy chủ tự gửi các trận đã xong mà Sheets có thể còn thiếu:
 * trận đổi sau lần máy chủ gửi trước (srv_at) và sau lần máy CLB gửi bản đầy đủ (dev_at). Trận đã yên ít nhất 20 phút.
 * Lỗi: thử lại sau 25 phút, tối đa 4 lần/đêm. Cần SHEETS_RELAY_SECRET (máy chủ) = RELAY_SECRET (Apps Script).
 * Gói gửi giống app (Code.gs upsert theo mã trận nên gửi trùng không sao): danh sách VĐV + trận (tên, giới tính,
 * tỷ số hoặc Thắng/Bại, ca, giờ theo múi giờ CLB) + trận đã xoá. Không gửi trận đánh thêm / giao lưu / giải (ext).
 */
const SHEETS_NIGHT_PER_TICK = 3, SHEETS_MAX_ROWS = 1500, SHEETS_RELAY_WAIT_MS = 25000;
/** Việc máy CLB giao lại (Google Sheets chậm khi máy gửi): mỗi lượt Cron gửi bù tối đa 2 CLB; lỗi thì thử lại sau 10 phút,
 *  6 lần không được thì để lượt gửi bù ban đêm lo (lỗi vẫn hiện ở tab Tổng kết của CLB). */
async function sheetsDue(env, t) {
  const rows = (await env.DB.prepare(
    `SELECT d.club_id, d.due_at, b.fails FROM sheet_due d LEFT JOIN sheet_backup b ON b.club_id = d.club_id
     WHERE d.due_at < ? AND (b.club_id IS NULL OR b.try_at < ?) ORDER BY d.due_at LIMIT 2`
  ).bind(t - 60e3, t - 10 * 60e3).all()).results || [];
  for (const r of rows) {
    let out = { ok: false };
    try { out = await sheetsExportClub(env, r.club_id, t); } catch (e) { console.error("sheets due", r.club_id, e && e.message); }
    if (out.ok || (r.fails || 0) >= 5) {
      await env.DB.prepare("DELETE FROM sheet_due WHERE club_id = ? AND due_at <= ?").bind(r.club_id, r.due_at).run();
    }
  }
}
function sheetsNightSlot(t) {
  const m = Math.floor((((t + 7 * 3600e3) % 86400e3) + 86400e3) % 86400e3 / 60000);
  return m >= 30 && m < 360;
}
async function sheetBackupInfo(env, clubId) {
  try {
    const r = await env.DB.prepare("SELECT ok_at, try_at, fails, err, n FROM sheet_backup WHERE club_id = ?").bind(clubId).first();
    return r ? { okAt: r.ok_at || null, tryAt: r.try_at || null, err: r.fails ? (r.err || "error") : null, n: r.n || 0 } : null;
  } catch (e) { return null; }
}
async function sheetsNightly(env, t) {
  if (!env.SHEETS_RELAY_SECRET) return;
  const rows = (await env.DB.prepare(
    `SELECT m.club_id FROM club_matches m LEFT JOIN sheet_backup b ON b.club_id = m.club_id
     WHERE m.deleted = 0 AND m.status = 'done' AND m.updated_at > ? AND m.updated_at < ?
       AND m.updated_at > COALESCE(b.srv_at, 0) AND m.updated_at > COALESCE(b.dev_at, 0)
       AND (b.club_id IS NULL OR (b.try_at < ? AND (b.fails < 4 OR b.try_at < ?)))
     GROUP BY m.club_id ORDER BY MAX(m.updated_at) LIMIT ?`
  ).bind(t - 30 * 864e5, t - 20 * 60e3, t - 25 * 60e3, t - 12 * 3600e3, SHEETS_NIGHT_PER_TICK).all()).results || [];
  for (const r of rows) {
    try { await sheetsExportClub(env, r.club_id, t); }
    catch (e) { console.error("sheets nightly", r.club_id, e && e.message); }
  }
}
function sheetsHhmm(ms, tz) {
  if (!ms) return "";
  try { return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: tz }).format(new Date(Number(ms))); }
  catch (e) { return new Date(Number(ms) + 7 * 3600e3).toISOString().slice(11, 16); }
}
const SHEETS_TXT = { vi: { w: "Thắng", l: "Bại", guest: "Khách" }, en: { w: "Win", l: "Loss", guest: "Guest" }, ja: { w: "勝", l: "敗", guest: "ゲスト" } };
/** Gói backup_badminton cho một CLB từ dữ liệu trên máy chủ (cùng dạng app gửi). */
async function sheetsPayloadForClub(env, clubId, sinceAt) {
  const head = await env.DB.prepare(
    "SELECT c.club_name, m.data_json, m.lang, m.bill_json FROM clubs c LEFT JOIN club_meta m ON m.club_id = c.club_id WHERE c.club_id = ?"
  ).bind(clubId).first();
  if (!head) return null;
  const meta = parseObj(head.data_json) || {};
  const lang = ["vi", "en", "ja"].includes(meta.lang) ? meta.lang : (["vi", "en", "ja"].includes(head.lang) ? head.lang : "vi");
  const tx = SHEETS_TXT[lang];
  let tz = typeof meta.tz === "string" && /^[A-Za-z_]+\/[A-Za-z_\/+-]+$/.test(meta.tz) ? meta.tz : "Asia/Ho_Chi_Minh";
  try { new Intl.DateTimeFormat("en-GB", { timeZone: tz }); } catch (e) { tz = "Asia/Ho_Chi_Minh"; }
  const maps = legacyMaps(head);
  const pRows = (await env.DB.prepare("SELECT * FROM club_players WHERE club_id = ?").bind(clubId).all()).results || [];
  const P = new Map(), roster = [];
  const snap = meta.eloSnapshot && meta.eloSnapshot.r && typeof meta.eloSnapshot.r === "object" ? meta.eloSnapshot.r : {};
  const snapS = meta.eloSnapshot && meta.eloSnapshot.s && typeof meta.eloSnapshot.s === "object" ? meta.eloSnapshot.s : {};
  const v2 = !!(meta.eloSnapshot && meta.eloSnapshot.v === 2);
  for (const r of pRows) {
    const p = playerFromRow(r, maps).data;
    const g = p.g === "f" || p.g === "m" ? p.g : "";
    P.set(r.player_id, { name: String(p.name || r.name || ""), g, guest: !!p.guest });
    if (r.deleted || p.guest) continue;
    // Ảnh chụp Elo chỉ có Elo hiệu dụng (r) và ± (s); Elo gốc của nữ = hiệu dụng − G (G theo cấu hình CLB)
    const has = typeof snap[r.player_id] === "number";
    const eff = has ? Math.round(snap[r.player_id]) : null;
    const gOff = meta.eloSnapshot && typeof meta.eloSnapshot.g === "number" ? meta.eloSnapshot.g : Number(meta.genderOffset || 0);
    const raw = has ? (g === "f" ? Math.round(eff - gOff) : eff) : null;
    const pl = { id: r.player_id, name: String(p.name || r.name || ""), g, tier: p.tier || "", present: !!p.present, lateOffset: Number(p.lateOffset) || 0 };
    if (has) { pl.elo = raw; pl.effElo = eff; if (typeof snapS[r.player_id] === "number") pl.kFactor = snapS[r.player_id]; }
    roster.push(pl);
  }
  const mRows = (await env.DB.prepare(
    `SELECT m.*, (SELECT 1 FROM club_match_archive a WHERE a.club_id = m.club_id AND a.match_id = m.match_id) AS arch
     FROM club_matches m WHERE m.club_id = ? AND m.updated_at > ? ORDER BY m.updated_at DESC LIMIT ?`
  ).bind(clubId, sinceAt, SHEETS_MAX_ROWS).all()).results || [];
  const num = v => (v === null || v === undefined || v === "" || isNaN(Number(v))) ? null : Number(v);
  const winOf = m => { const a = num(m.sa), b = num(m.sb); if (a !== null && b !== null && a !== b) return a > b ? "a" : "b"; return m.win === "a" || m.win === "b" ? m.win : null; };
  const gtok = v => (v === "f" || v === "m") ? v : "";
  const matches = [], deletedIds = [];
  let maxUpd = sinceAt;
  for (const r of mRows) {
    if (r.updated_at > maxUpd) maxUpd = r.updated_at;
    const m = matchFromRow(r).data;
    const w = winOf(m), done = (m.status ? m.status === "done" : !!w) && !!w;
    if (r.deleted) { if (done && !r.arch && !m.ext) deletedIds.push(r.match_id); continue; }
    if (!done || m.ext) continue;
    const A = Array.isArray(m.a) ? m.a : [], B = Array.isArray(m.b) ? m.b : [];
    if (A.length < 2 || B.length < 2) continue;
    const nm = (id, i, names) => {
      const p = P.get(id);
      if (p && p.guest) return tx.guest + " " + (p.g === "f" ? "♀" : "♂");
      return String((Array.isArray(names) && names[i]) || (p && p.name) || "?");
    };
    const gg = (tok, id) => gtok(tok) || ((P.get(id) || {}).g || "");
    const sid = id => { const p = P.get(id); return p && !p.guest ? String(id) : ""; };   // mã VĐV cho Sheets (khách: trống)
    const na = num(m.sa), nb = num(m.sb), hasScore = na !== null && nb !== null;
    matches.push({
      id: r.match_id, date: String(m.date || r.match_date || ""), round: m.round || 1, court: m.court || "",
      a1: nm(A[0], 0, m.aNames), a2: nm(A[1], 1, m.aNames), b1: nm(B[0], 0, m.bNames), b2: nm(B[1], 1, m.bNames),
      a1id: sid(A[0]), a2id: sid(A[1]), b1id: sid(B[0]), b2id: sid(B[1]),
      ga1: gg(m.ga1, A[0]), ga2: gg(m.ga2, A[1]), gb1: gg(m.gb1, B[0]), gb2: gg(m.gb2, B[1]),
      odds: String(m.odds || (m.preOdds && m.preOdds.pA !== undefined ? m.preOdds.pA + "-" + m.preOdds.pB : "")),
      ses: m.ses || "", tStart: sheetsHhmm(m.on || m.at, tz), tEnd: sheetsHhmm(m.doneAt, tz),   // giờ vào sân (trận cũ: giờ bốc thăm)
      sa: hasScore ? na : (w === "a" ? tx.w : tx.l), sb: hasScore ? nb : (w === "b" ? tx.w : tx.l), win: w
    });
  }
  return {
    clubName: head.club_name, maxUpd,
    payload: {
      action: "backup_badminton", eloV: v2 ? 2 : undefined, lang, date: new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10),
      genderOffset: Number(meta.genderOffset || 0), autoGenderOffset: !!meta.autoGenderOffset,
      players: roster, matches: matches.reverse(), deletedIds, source: "server-nightly"
    }
  };
}
async function sheetsExportClub(env, clubId, t) {
  const b = await env.DB.prepare("SELECT srv_at FROM sheet_backup WHERE club_id = ?").bind(clubId).first();
  const since = Math.max(b ? b.srv_at : 0, t - 30 * 864e5);
  const built = await sheetsPayloadForClub(env, clubId, since);
  let ok = false, err = "", n = 0, maxUpd = since;
  if (built) {
    maxUpd = built.maxUpd; n = built.payload.matches.length;
    const data = Object.assign({}, built.payload, { clubId, clubName: built.clubName, relaySecret: env.SHEETS_RELAY_SECRET });
    try {
      const res = await fetch(env.SHEET_URL || DEFAULT_SHEET_URL, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify(data) });
      const j = parseObj(await res.text());
      ok = !!(j && j.ok === true);
      if (!ok) err = String((j && j.error) || ("HTTP " + res.status)).slice(0, 300);
    } catch (e) { err = "Google Sheets unreachable"; }
  } else err = "Club not found";
  if (ok) {
    await env.DB.prepare(
      `INSERT INTO sheet_backup (club_id, srv_at, ok_at, try_at, fails, n, err) VALUES (?, ?, ?, ?, 0, ?, NULL)
       ON CONFLICT(club_id) DO UPDATE SET srv_at = excluded.srv_at, ok_at = excluded.ok_at, try_at = excluded.try_at, fails = 0, n = excluded.n, err = NULL`
    ).bind(clubId, maxUpd, t, t, n).run();
  } else {
    await env.DB.prepare(
      `INSERT INTO sheet_backup (club_id, try_at, fails, err) VALUES (?, ?, 1, ?)
       ON CONFLICT(club_id) DO UPDATE SET try_at = excluded.try_at, fails = CASE WHEN sheet_backup.try_at < ? THEN 1 ELSE sheet_backup.fails + 1 END, err = excluded.err`
    ).bind(clubId, t, err, t - 12 * 3600e3).run();
  }
  return { ok, err, n };
}

/** Lượt Cron lúc 03:00–03:04 giờ Việt Nam: việc dọn dẹp quét cả bảng chỉ chạy 1 lần/ngày (Cron chạy mỗi 5 phút). */
function cronDailySlot(t) {
  const m = Math.floor((((t + 7 * 3600e3) % 86400e3) + 86400e3) % 86400e3 / 60000);
  return m >= 180 && m < 185;
}
async function cronDaily(env, t) {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM push_daily WHERE day < ?").bind(pushDayKey(t - 2 * 24 * 3600 * 1000)),
    // Sự kiện SePay giữ tối đa 180 ngày (đã ghi trong Chính sách quyền riêng tư)
    env.DB.prepare("DELETE FROM sepay_events WHERE at < ?").bind(t - 180 * 24 * 3600 * 1000)
  ]);
}


/* ---------- Đường cao tốc: kết nối giữ sẵn giữa máy chủ và các máy của CLB ----------
 * Mỗi CLB một Durable Object "ClubHub" (SQLite, miễn phí) giữ các WebSocket của máy CLB đang mở app.
 * Chỉ truyền TÍN HIỆU nhỏ ("có thay đổi mới"), dữ liệu vẫn đi qua /api/sync như cũ (đủ, đúng thứ tự, có kiểm tra):
 * máy A gửi trận → máy chủ ghi xong → báo hub → hub báo máy B, C → B, C đồng bộ ngay (dưới 1 giây thay vì tối đa 20 giây).
 * Hub dùng chế độ ngủ đông (WebSocket Hibernation): kết nối im lặng không tốn thời gian chạy; "ping" được trả "pong"
 * tự động không đánh thức hub. Không có hub (máy dự phòng, chưa khai báo binding) → app tự quay về hỏi định kỳ.
 */
const HUB_PROTO = "bp1";
async function hubConnect(request, env, url) {
  if (!env.CLUB_HUB) return jsonRes({ ok: false, code: "NO_HUB", error: "Realtime hub not configured" }, 501);
  if ((request.headers.get("Upgrade") || "").toLowerCase() !== "websocket") return jsonRes({ ok: false, code: "EXPECTED_WEBSOCKET", error: "Expected WebSocket" }, 426);
  const clubId = String(url.searchParams.get("clubId") || "").trim();
  // Mã máy đi trong Sec-WebSocket-Protocol ("bp1, bpd.<mã>") để không nằm trên địa chỉ (nhật ký, lịch sử)
  const protos = String(request.headers.get("Sec-WebSocket-Protocol") || "").split(",").map(x => x.trim());
  const tokP = protos.find(x => x.startsWith("bpd."));
  const token = tokP ? tokP.slice(4) : "";
  if (!clubId || !token || !protos.includes(HUB_PROTO)) return jsonRes({ ok: false, code: "BAD_TOKEN", error: "Unknown device" }, 401);
  const now = Date.now();
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const st = await guardState(env, ip, clubId);
  if (guardBlocked(st, now)) return jsonRes({ ok: false, code: "TOO_MANY_ATTEMPTS", error: "Too many attempts" }, 429);
  const auth = await verifyDevice(env, clubId, token, now);
  if (!auth.ok) {
    if (auth.code === "BAD_TOKEN") await recordFail(env, ip, clubId, now);
    return jsonRes({ ok: false, code: auth.code, error: auth.error }, auth.status || 401);
  }
  const stub = env.CLUB_HUB.get(env.CLUB_HUB.idFromName(clubId));
  const fw = new Request("https://hub/ws?d=" + encodeURIComponent(auth.deviceHash.slice(0, 16)), { headers: request.headers });
  return stub.fetch(fw);
}

async function hubNotify(env, clubId, deviceHash, now) {
  if (!env.CLUB_HUB) return;
  try {
    const stub = env.CLUB_HUB.get(env.CLUB_HUB.idFromName(clubId));
    const p = stub.fetch("https://hub/notify", { method: "POST", body: JSON.stringify({ from: deviceHash ? deviceHash.slice(0, 16) : "", at: now }) });
    // Không để việc báo làm chậm đồng bộ của máy gửi
    await Promise.race([p, new Promise(ok => setTimeout(ok, 800))]);
  } catch (e) { console.error("hub notify", clubId, e && e.message); }
}

export class ClubHub {
  constructor(state, env) {
    this.state = state;
    try { state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong")); } catch (e) {}
  }
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/ws") {
      const d = String(url.searchParams.get("d") || "").slice(0, 16);
      const pair = new WebSocketPair();
      this.state.acceptWebSocket(pair[1], [d || "x"]);
      try { pair[1].send(JSON.stringify({ t: "hi", at: Date.now() })); } catch (e) {}
      return new Response(null, { status: 101, webSocket: pair[0], headers: { "Sec-WebSocket-Protocol": HUB_PROTO } });
    }
    if (url.pathname === "/notify" && request.method === "POST") {
      let b = {};
      try { b = await request.json(); } catch (e) {}
      const msg = JSON.stringify({ t: "chg", at: Number(b.at) || Date.now() });
      let n = 0;
      for (const ws of this.state.getWebSockets()) {
        const tags = this.state.getTags ? this.state.getTags(ws) : [];
        if (b.from && tags.includes(b.from)) continue;
        try { ws.send(msg); n++; } catch (e) {}
      }
      return new Response(JSON.stringify({ ok: true, sent: n }), { headers: { "Content-Type": "application/json" } });
    }
    return new Response("Not found", { status: 404 });
  }
  async webSocketMessage(ws, message) { /* app chỉ gửi "ping" (tự trả lời); bỏ qua mọi thứ khác */ }
  async webSocketClose(ws, code, reason) { try { ws.close(code, reason); } catch (e) {} }
  async webSocketError(ws) { try { ws.close(1011, "error"); } catch (e) {} }
}

export default {
  async fetch(request, env, ctx) {
    let raw;
    try { raw = await handle(request, env); }
    catch (e) {
      console.error("unhandled", e && e.stack || e);
      raw = jsonRes({ ok: false, code: "SERVER_ERROR", error: "Server error: " + String((e && e.message) || e).slice(0, 160) }, 500);
    }
    const res = withCors(raw, request, env);
    // Thông báo vừa xếp hàng: gửi ngay vài cái sau khi trả lời (không làm chậm yêu cầu); còn lại Cron gửi tiếp
    if (ctx && typeof ctx.waitUntil === "function" && request.method === "POST" && pushHasKeys(env)) {
      const p = new URL(request.url).pathname;
      if (PUSH_DRAIN_PATHS.has(p) || p.startsWith("/hook/sepay/")) {
        ctx.waitUntil(pushDrain(env, Date.now(), { max: 8 }).catch(e => console.error("push drain", e && e.message)));
      }
    }
    return res;
  },
  // Cron (wrangler.toml [triggers]): gửi nốt thông báo đang chờ, dọn hàng đợi cũ
  async scheduled(event, env, ctx) {
    if (movedTo(env)) return;   // máy dự phòng đang làm thay: không gửi thông báo / Sheets từ dữ liệu cũ ở đây
    ctx.waitUntil((async () => {
      await ensureGuard(env);
      const t = Number(event && event.scheduledTime) || Date.now();
      if (pushHasKeys(env)) await pushCron(env, t);
      if (cronDailySlot(t)) await cronDaily(env, t);
      if (env.SHEETS_RELAY_SECRET) await sheetsDue(env, t).catch(e => console.error("sheets due", e && e.message));
      if (sheetsNightSlot(t)) await sheetsNightly(env, t);
    })().catch(e => console.error("cron", e && e.message)));
  }
};

/* ---------- Dự phòng ---------- */
// BACKUP_CONFIG_URL: địa chỉ /exec của Apps Script "BadminPass – Dự phòng" (app lưu lại, dùng khi máy này không vào được)
// BACKUP_ACTIVE_URL: đặt khi máy dự phòng đang thay máy này (https://…) → máy này báo MOVED cho mọi yêu cầu /api
function failoverConfigUrl(env) {
  const u = String((env && env.BACKUP_CONFIG_URL) || "").trim();
  return /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(u) ? u : "";
}
function movedTo(env) {
  const u = String((env && env.BACKUP_ACTIVE_URL) || "").trim().replace(/\/+$/, "");
  return /^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) ? u : "";
}

async function handle(request, env) {
    const url = new URL(request.url);
    // Máy dự phòng đang thay máy này: chuyển tiếp báo chuyển khoản SePay, đưa link CSV / ảnh sang máy dự phòng
    if (movedTo(env)) {
      if (request.method === "POST" && url.pathname.startsWith("/hook/sepay/")) {
        const fw = await fetch(movedTo(env) + url.pathname + url.search, { method: "POST", headers: request.headers, body: await request.arrayBuffer() });
        return new Response(fw.body, { status: fw.status, headers: fw.headers });
      }
      if ((request.method === "GET" || request.method === "HEAD") && (url.pathname.startsWith("/x/") || url.pathname.startsWith("/a/"))) {
        return Response.redirect(movedTo(env) + url.pathname + url.search, 307);
      }
    }
    // Link dữ liệu CSV (Google Sheets =IMPORTDATA, Excel "Từ web"): GET, không có Origin, chỉ cần mã bí mật trong đường dẫn
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/x/")) {
      try { await ensureGuard(env); return await handleExportGet(env, url, Date.now()); }
      catch (e) { return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
    }
    // Ảnh đại diện: GET công khai, lưu đệm 1 năm (địa chỉ đổi khi đổi ảnh)
    if ((request.method === "GET" || request.method === "HEAD") && url.pathname.startsWith("/a/")) {
      try { await ensureAvatarDb(env); return await handleAvatarGet(env, url, request); }
      catch (e) { return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } }); }
    }
    // SePay gọi từ máy chủ của họ (không có Origin): tự xác nhận chuyển khoản cho CLB đã bật
    if (request.method === "POST" && url.pathname.startsWith("/hook/sepay/")) {
      await ensureGuard(env);
      const hookId = url.pathname.slice("/hook/sepay/".length);
      const now = Date.now();
      const r = await handleSepayHook(env, hookId, request, now);
      if (r.notify) await pushSafe(() => sepayNotify(env, hookId, r.notify, now));
      return r.response;
    }
    // Trang lạ (bản sao app đặt ở tên miền khác) không được dùng máy chủ này
    if (originAllowed(request, env) === false) {
      return jsonRes({ ok: false, code: "ORIGIN_NOT_ALLOWED", error: "Origin not allowed" }, 403);
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204 });
    // Dự phòng: app hỏi mỗi ngày một lần để biết hỏi ai khi máy chủ này không vào được (Apps Script "BadminPass – Dự phòng")
    if (url.pathname === "/api/failover-config" && request.method === "GET") {
      return jsonRes({ ok: true, url: failoverConfigUrl(env), moved: movedTo(env) });
    }
    // Máy dự phòng đang thay máy này (anh đặt BACKUP_ACTIVE_URL): báo app chuyển, không ghi gì ở đây để khỏi lệch dữ liệu
    if (movedTo(env) && url.pathname.startsWith("/api/")) {
      return jsonRes({ ok: false, code: "MOVED", to: movedTo(env), error: "Server moved to backup" }, 503);
    }
    // Đường cao tốc: kết nối giữ sẵn (WebSocket) của các máy trong CLB
    if (url.pathname === "/api/hub") return hubConnect(request, env, url);
    if (request.method !== "POST") return jsonRes({ ok: false, error: "Method not allowed" }, 405);

    let body;
    try { body = await request.json(); } catch { return jsonRes({ ok: false, error: "Invalid JSON" }, 400); }
    if (!body || typeof body !== "object") return jsonRes({ ok: false, error: "Invalid JSON" }, 400);

    if (url.pathname.startsWith("/api/account/")) return handleAccount(request, env, url.pathname, body);
    if (url.pathname === "/api/public/card" || url.pathname === "/api/public/share" || url.pathname === "/api/public/confirm") return handlePublic(env, url.pathname, body);
    if (url.pathname === "/api/public/link") return publicLinkPeek(request, env, body);
    if (url.pathname === "/api/public/bill") return handlePublicBill(env, body, Date.now());
    if (url.pathname === "/api/public/league") return handlePublicLeague(env, body, Date.now());
    if (url.pathname === "/api/public/checkin") return publicCheckin(request, env, body);
    if (url.pathname === "/api/public/clubs") return publicClubs(env, body);
    if (url.pathname === "/api/public/tournament") return publicTournament(request, env, body);
    if (url.pathname === "/api/tour/ref") return handleTourReferee(env, body, Date.now());
    if (url.pathname.startsWith("/api/player/") || ADMIN_PATHS.has(url.pathname)) return handleClubAdmin(request, env, url.pathname, body);

    const clubId = String(body.clubId || "").trim();
    const clubKey = String(body.clubKey || request.headers.get("x-club-key") || "").trim();
    const deviceToken = typeof body.deviceToken === "string" ? body.deviceToken.trim() : "";
    const path = url.pathname;
    const isRestore = path === "/api/restore";
    const isLogin = path === "/api/club/login";
    const isLogout = path === "/api/club/logout";
    if (!isRestore && !isLogin && !isLogout && path !== "/api/sync") return jsonRes({ ok: false, error: "Not found" }, 404);
    // Đăng nhập luôn cần mật khẩu; các lệnh khác dùng mã máy (hoặc mật khẩu với app chưa cập nhật)
    const useDevice = !isLogin && !!deviceToken;
    if (!clubId || (isLogin ? !clubKey : (!clubKey && !deviceToken))) {
      return jsonRes({ ok: false, error: "Missing clubId or clubKey" }, 400);
    }

    const now = Date.now();
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const st = await guardState(env, ip, clubId);
    const until = guardBlocked(st, now);
    if (until) {
      const res = jsonRes({ ok: false, code: "TOO_MANY_ATTEMPTS", error: "Too many wrong club keys, try again later", retryAfter: Math.ceil((until - now) / 1000) }, 429);
      res.headers.set("Retry-After", String(Math.ceil((until - now) / 1000)));
      return res;
    }

    let auth;
    if (useDevice) {
      auth = await verifyDevice(env, clubId, deviceToken, now);
      if (!auth.ok) {
        if (auth.code === "BAD_TOKEN") await recordFail(env, ip, clubId, now);
        return jsonRes({ ok: false, code: auth.code, error: auth.error }, auth.status || 401);
      }
    } else {
      // Chỉ tạo CLB mới khi đăng nhập và người dùng đã xác nhận tạo
      const wantCreate = (isRestore || isLogin) && body.createClub === true;
      if (wantCreate) {
        const exists = await env.DB.prepare("SELECT 1 AS x FROM clubs WHERE club_id = ?").bind(clubId).first();
        if (!exists && !(await allowCreate(env, ip, now))) {
          return jsonRes({ ok: false, code: "TOO_MANY_CLUBS", error: "Too many new clubs from this network today" }, 429);
        }
      }
      auth = await verifyClub(env, clubId, clubKey, body.clubName, wantCreate, { slowOk: isLogin });
      if (!auth.ok) {
        if (auth.code === "BAD_KEY") await recordFail(env, ip, clubId, now);
        return jsonRes({ ok: false, code: auth.code, error: auth.error }, auth.status || 401);
      }
    }

    if (isLogin) return handleClubLogin(env, clubId, body, auth, now);
    if (isLogout) {
      if (useDevice) await env.DB.prepare("DELETE FROM club_devices WHERE token_hash = ?").bind(auth.deviceHash).run();
      return jsonRes({ ok: true });
    }
    return isRestore ? handleRestore(env, clubId, body, auth) : handleSync(env, clubId, body, auth);
}
