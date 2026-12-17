# Triển khai Giai đoạn 0 (phần Claude)

Làm đúng thứ tự: **sao lưu → thêm cột D1 → Worker → app**. Bước 2 phải xong trước bước 3, vì Worker mới ghi vào cột `data_json`.

## 1. Sao lưu D1

```bash
npx wrangler d1 export badminton_db --remote --output=backup-truoc-gd0.sql
npx wrangler d1 time-travel info badminton_db
```
Ghi lại dòng `bookmark` in ra. Nếu cần quay lại: `npx wrangler d1 time-travel restore badminton_db --bookmark=<bookmark>`.

## 2. Thêm cột và bảng lưu trữ (chạy một lần)

```bash
npx wrangler d1 execute badminton_db --remote --file=migrations/0001_phase0.sql
```
Dùng trang quản trị Cloudflare thay cho dòng lệnh: D1 → `badminton_db` → Console, dán nội dung file `migrations/0001_phase0.sql`, chạy.
Chạy lần hai sẽ báo lỗi "duplicate column" ở 3 dòng `ALTER`; dữ liệu không bị ảnh hưởng.

## 3. Worker

Thay `worker.js` bằng file mới (giữ nguyên `wrangler.toml` của bạn), rồi:
```bash
npx wrangler deploy
```

## 4. App

- Tải `index.html`, `sw.js` lên chỗ đang host app (cùng thư mục với `manifest.json` và icon).
- `Code.gs`: dán vào Apps Script → Triển khai → Quản lý bản triển khai → sửa bản hiện có → Phiên bản mới (giữ nguyên URL).
- Trên mỗi máy: mở app, kéo tải lại 1–2 lần để nhận bản mới (bộ nhớ đệm đổi tên `clb-caulong-v2-1`).

## 5. Kiểm tra nhanh sau khi triển khai (2 máy)

- [ ] Máy A tích có mặt 10 người, chờ 30 giây: vẫn 10 người.
- [ ] Máy B đăng nhập: thấy đúng 10 người có mặt, đúng giới tính.
- [ ] Đặt G = 150 trên máy A; máy B bấm "Tải lại từ Cloud": G = 150.
- [ ] Gõ sai tên CLB ở màn hình đăng nhập: app hỏi có tạo CLB mới không; bấm Huỷ.
- [ ] "Kết thúc buổi" trên máy A: máy B tự dọn trận; Elo ở tab Tổng kết không về điểm khởi đầu.

## Tương thích

- App mới chạy được với Worker cũ: máy đang điều hành không còn mất điểm danh. Tuy vậy, máy thứ hai chỉ thấy đủ dữ liệu khi đã có Worker mới.
- App v2 và bản trước v2 chạy được với Worker mới, nhưng không còn tự tạo CLB khi gõ sai tên.
- Lần đồng bộ đầu tiên với Worker mới, mỗi máy gửi lại toàn bộ bản ghi một lần, để máy chủ có bản đầy đủ.
