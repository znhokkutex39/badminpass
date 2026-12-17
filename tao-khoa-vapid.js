// Tạo cặp khoá VAPID cho thông báo đẩy (chạy 1 lần trên máy của anh, trong thư mục badminton-sync):
//   node tao-khoa-vapid.js
// Rồi đặt 2 khoá vào máy chủ (dán khi được hỏi, KHÔNG gửi cho ai, KHÔNG lưu vào tệp nào trong thư mục deploy):
//   npx wrangler secret put VAPID_PUBLIC_KEY
//   npx wrangler secret put VAPID_PRIVATE_KEY
// Đổi khoá về sau thì mọi máy đang bật thông báo sẽ tự đăng ký lại khi mở trang Tài khoản.
const crypto = require('crypto');
const ecdh = crypto.createECDH('prime256v1');
ecdh.generateKeys();
const b64u = buf => Buffer.from(buf).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const pub = b64u(ecdh.getPublicKey());                                                   // 65 byte, dạng 04||X||Y
const priv = b64u(Buffer.concat([Buffer.alloc(32), ecdh.getPrivateKey()]).subarray(-32)); // đúng 32 byte
console.log('');
console.log('VAPID_PUBLIC_KEY  = ' + pub);
console.log('VAPID_PRIVATE_KEY = ' + priv);
console.log('');
console.log('Chép từng dòng (phần sau dấu =) khi lệnh "npx wrangler secret put ..." hỏi. Xong thì đóng cửa sổ này.');
