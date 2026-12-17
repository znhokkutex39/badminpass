/**
 * BadminPass — Module giao diện Ảnh đại diện & Cắt ảnh vuông (window.BPAvatar)
 * - UMD thuần ES2018 (window.BPAvatar trên trình duyệt, module.exports trên Node), không thư viện ngoài.
 * - BPAvatar.html(url, name, size): vòng tròn ảnh (chỉ nhận https://api.badminpass.com/a/…) hoặc chữ cái đầu.
 * - BPAvatar.card(el, ctx): thẻ "🖼️ Ảnh đại diện" ở trang Tài khoản kèm khung cắt vuông 192×192.
 * - Lưu ý riêng tư: Ảnh luôn được vẽ lại lên <canvas> 192×192 trước khi xuất toBlob,
 *   nên toàn bộ dữ liệu EXIF / vị trí GPS / thông tin máy ảnh trong ảnh gốc tự động bị loại bỏ.
 * - Dùng biến CSS có sẵn của app: --bg, --card, --tx, --mut, --pri, --bd, --dg, --warn, --win/--ok-bg.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPAvatar = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const ALLOWED_PREFIX = 'https://api.badminpass.com/a/';
  const API_PATH = '/api/player/avatar';
  const STYLE_ID = 'bp-avatar-css';
  const OUTPUT_SIZE = 192;
  const TARGET_MAX_BYTES = 45000;
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 4;

  // 6 màu nền dịu đạt độ tương phản cao (>= 4.5:1) với chữ trắng #ffffff
  const PALETTE = Object.freeze([
    '#15803d', // xanh lá
    '#1d4ed8', // xanh dương
    '#0f766e', // xanh ngọc
    '#b45309', // hổ phách trầm
    '#9d174d', // hồng mận
    '#4338ca'  // chàm
  ]);

  /* ==========================================================================
   * BẢNG NGÔN NGỮ 3 BỘ (vi / en / ja) — MỌI CHỮ HIỂN THỊ ĐI QUA t()
   * ========================================================================== */
  const T = {
    vi: {
      title: '🖼️ Ảnh đại diện',
      btn_pick: '📷 Chọn ảnh',
      btn_delete: 'Xoá ảnh',
      note: 'Ảnh hiện ở thẻ trình độ, danh sách CLB và bảng xếp hạng nơi tên bạn đã hiện. Xoá lúc nào cũng được.',
      loading: 'Đang tải…',
      crop_title: 'Cắt ảnh đại diện',
      crop_hint: 'Kéo ảnh để căn giữa, kéo thanh trượt hoặc véo 2 ngón để phóng to.',
      zoom_lbl: 'Phóng to',
      btn_save: 'Lưu',
      saving: 'Đang lưu ảnh…',
      btn_cancel: 'Huỷ',
      confirm_del_title: 'Xoá ảnh đại diện?',
      confirm_del_body: 'Ảnh đại diện của bạn sẽ bị xoá và quay về hình chữ cái đầu của tên.',
      confirm_del_ok: 'Xoá ảnh',
      deleting: 'Đang xoá…',
      toast_saved: 'Đã cập nhật ảnh đại diện.',
      toast_deleted: 'Đã xoá ảnh đại diện.',
      err_decode: 'Không đọc được ảnh này (có thể ảnh hỏng hoặc định dạng HEIC chưa hỗ trợ). Hãy thử chọn ảnh JPG/PNG hoặc chụp trực tiếp.',
      err_BAD_IMAGE: 'Ảnh không hợp lệ. Vui lòng chọn ảnh khác (JPG hoặc WebP).',
      err_BAD_SIZE: 'Ảnh sau khi nén vẫn vượt giới hạn kích thước. Hãy thử chọn ảnh đơn giản hơn.',
      err_TOO_MANY: 'Bạn đã đổi ảnh quá 10 lần hôm nay. Hãy thử lại vào ngày mai.',
      err_AVATARS_OFF: 'Máy chủ chưa bật tính năng ảnh đại diện.',
      err_NETWORK: 'Không kết nối được máy chủ. Kiểm tra mạng rồi thử lại.',
      err_GENERIC: 'Không thể lưu ảnh ({code}). Vui lòng thử lại.'
    },
    en: {
      title: '🖼️ Profile photo',
      btn_pick: '📷 Choose photo',
      btn_delete: 'Delete photo',
      note: 'Your photo appears on your level card, club lists, and rankings wherever your name is shown. You can delete it anytime.',
      loading: 'Loading…',
      crop_title: 'Crop profile photo',
      crop_hint: 'Drag to center, use the slider or pinch with two fingers to zoom.',
      zoom_lbl: 'Zoom',
      btn_save: 'Save',
      saving: 'Saving photo…',
      btn_cancel: 'Cancel',
      confirm_del_title: 'Delete profile photo?',
      confirm_del_body: 'Your photo will be removed and replaced with your initials.',
      confirm_del_ok: 'Delete photo',
      deleting: 'Deleting…',
      toast_saved: 'Profile photo updated.',
      toast_deleted: 'Profile photo deleted.',
      err_decode: 'Could not open this image (it may be corrupted or an unsupported HEIC format). Try a JPG/PNG photo or take a new photo.',
      err_BAD_IMAGE: 'Invalid image file. Please try another photo.',
      err_BAD_SIZE: 'The compressed image is still too large. Please try another photo.',
      err_TOO_MANY: 'You have changed your photo too many times today (max 10). Try again tomorrow.',
      err_AVATARS_OFF: 'Profile photos are not enabled on the server yet.',
      err_NETWORK: 'Could not reach the server. Check your connection and try again.',
      err_GENERIC: 'Could not save photo ({code}). Please try again.'
    },
    ja: {
      title: '🖼️ プロフィール写真',
      btn_pick: '📷 写真を選ぶ',
      btn_delete: '写真を削除',
      note: '写真はレベルカード・サークル名簿・順位表など、あなたの名前が表示される場所に表示されます。いつでも削除できます。',
      loading: '読み込み中…',
      crop_title: '写真をトリミング',
      crop_hint: 'ドラッグで位置を合わせ、スライダーまたは2本指ピンチで拡大できます。',
      zoom_lbl: '拡大',
      btn_save: '保存',
      saving: '保存中…',
      btn_cancel: 'キャンセル',
      confirm_del_title: 'プロフィール写真を削除しますか？',
      confirm_del_body: '写真を削除すると、名前の頭文字アイコンに戻ります。',
      confirm_del_ok: '削除する',
      deleting: '削除中…',
      toast_saved: 'プロフィール写真を更新しました。',
      toast_deleted: 'プロフィール写真を削除しました。',
      err_decode: 'この画像を読み込めませんでした（破損しているか未対応のHEIC形式の可能性があります）。JPG/PNGまたはカメラ撮影をお試しください。',
      err_BAD_IMAGE: '画像形式が無効です。別の写真をお試しください。',
      err_BAD_SIZE: '圧縮後の画像サイズが上限を超えています。別の写真をお試しください。',
      err_TOO_MANY: '本日の変更回数上限（10回）に達しました。明日お試しください。',
      err_AVATARS_OFF: 'サーバーでプロフィール写真機能がまだ有効になっていません。',
      err_NETWORK: 'サーバーに接続できませんでした。通信環境をご確認ください。',
      err_GENERIC: '保存できませんでした（{code}）。もう一度お試しください。'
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

  function isValidAvatarUrl(url) {
    if (typeof url !== 'string') return false;
    const s = url.trim();
    if (!s || /[\x00-\x1f\s"'<>]/.test(s)) return false;
    return s.indexOf(ALLOWED_PREFIX) === 0;
  }

  /**
   * Tính chữ cái đầu của tên (tối đa 2 ký tự):
   * - Tên tiếng Nhật / CJK (Kanji, Hiragana, Katakana): lấy ký tự đầu tiên ("佐藤 健太" -> "佐").
   * - Tên tiếng Việt (có dấu hoặc >= 3 từ): lấy chữ đầu của từ cuối ("Phạm Anh Tuấn" -> "T").
   * - Tên 2 từ Latin không dấu (VD: "John Doe"): lấy 2 chữ đầu ("JD").
   * - Tên 1 từ: lấy ký tự đầu in hoa ("An" -> "A").
   */
  function initialsOf(name) {
    const clean = String(name == null ? '' : name).trim().replace(/\s+/g, ' ');
    if (!clean) return '?';

    if (/[\u3040-\u30FF\u3400-\u9FFF\uF900-\uFAFF]/.test(clean)) {
      return Array.from(clean)[0] || '?';
    }

    const words = clean.split(' ').filter(Boolean);
    if (words.length === 1) {
      return (Array.from(words[0])[0] || '?').toLocaleUpperCase('vi');
    }

    const hasVnMarks = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(clean);
    if (hasVnMarks || words.length >= 3) {
      const lastWord = words[words.length - 1];
      return (Array.from(lastWord)[0] || '?').toLocaleUpperCase('vi');
    }

    const a = Array.from(words[0])[0] || '';
    const b = Array.from(words[words.length - 1])[0] || '';
    return (a + b).toLocaleUpperCase('vi').slice(0, 2) || '?';
  }

  function colorForName(name) {
    const s = String(name == null ? '' : name).trim().toLowerCase();
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619) >>> 0;
    }
    return PALETTE[h % PALETTE.length];
  }

  /* ==========================================================================
   * 1) BPAvatar.html(url, name, size)
   * ========================================================================== */
  function html(url, name, size) {
    const sz = Math.max(20, Math.min(256, Math.round(Number(size) || 40)));
    const bg = colorForName(name);
    const init = initialsOf(name);
    const fontSize = Math.max(11, Math.round(sz * (init.length > 1 ? 0.38 : 0.44)));

    const wrapStyle =
      'display:inline-flex;align-items:center;justify-content:center;position:relative;' +
      'width:' + sz + 'px;height:' + sz + 'px;border-radius:50%;overflow:hidden;flex-shrink:0;' +
      'background:' + bg + ';color:#fff;font-weight:800;font-size:' + fontSize + 'px;line-height:1;' +
      'vertical-align:middle;user-select:none';

    if (isValidAvatarUrl(url)) {
      const cleanUrl = url.trim();
      return '<span class="bpav" style="' + wrapStyle + '">' +
        '<span aria-hidden="true">' + esc(init) + '</span>' +
        '<img loading="lazy" decoding="async" alt="" src="' + esc(cleanUrl) + '" ' +
          'style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block">' +
      '</span>';
    }

    return '<span class="bpav" style="' + wrapStyle + '" aria-hidden="true">' +
      esc(init) +
    '</span>';
  }

  /* ==========================================================================
   * CSS TỰ CHÈN 1 LẦN (ID RIÊNG, BIẾN MÀU CÓ SẴN, NÚT >= 44PX, 375PX KHÔNG TRÀN)
   * ========================================================================== */
  function ensureStyles() {
    if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.bpav-card{background:var(--card,#fff);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:14px;margin:10px 0;color:var(--tx,#14231a);font-size:15px;line-height:1.45}' +
      '.bpav-ttl{font-size:17px;font-weight:800;margin:0 0 10px}' +
      '.bpav-main{display:flex;align-items:center;gap:14px;flex-wrap:wrap}' +
      '.bpav-acts{flex:1;min-width:170px;display:flex;flex-direction:column;gap:8px}' +
      '.bpav-btn{font:inherit;font-size:15px;font-weight:700;min-height:44px;padding:9px 14px;border-radius:11px;border:0;background:var(--pri,#118a4a);color:#fff;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;gap:6px;position:relative;overflow:hidden}' +
      '.bpav-btn:disabled{opacity:.5;cursor:not-allowed}' +
      '.bpav-btn.sec{background:transparent;color:var(--pri,#118a4a);border:1.5px solid var(--pri,#118a4a)}' +
      '.bpav-btn.neu{background:var(--bg,#f3f7f4);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd)}' +
      '.bpav-btn.dg{background:transparent;color:var(--dg,#c0392b);border:1.5px solid var(--dg,#c0392b)}' +
      '.bpav-file-inp{position:absolute;inset:0;opacity:0;cursor:pointer;font-size:100px}' +
      '.bpav-note{color:var(--mut,#5d7066);font-size:13.5px;margin:10px 0 0}' +
      '.bpav-err{background:var(--warn-bg,#fef3c7);color:var(--dg,#c0392b);border:1px solid var(--dg,#c0392b);border-radius:10px;padding:9px 11px;font-size:14px;font-weight:600;margin:8px 0}' +
      '.bpav-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.62);display:flex;align-items:center;justify-content:center;padding:14px;z-index:100}' +
      '.bpav-modal{width:100%;max-width:390px;max-height:94vh;overflow-y:auto;background:var(--card,#fff);color:var(--tx,#14231a);border:1px solid var(--bd,#d9e5dd);border-radius:14px;padding:16px;box-shadow:0 12px 32px rgba(0,0,0,.32)}' +
      '.bpav-crop-stage{position:relative;width:min(264px,calc(100vw - 64px));height:min(264px,calc(100vw - 64px));margin:10px auto;border-radius:12px;overflow:hidden;background:#111;touch-action:none;cursor:grab;user-select:none}' +
      '.bpav-crop-stage:active{cursor:grabbing}' +
      '.bpav-crop-stage canvas{width:100%;height:100%;display:block}' +
      '.bpav-crop-ring{position:absolute;inset:8px;border-radius:50%;border:2.5px solid #fff;box-shadow:0 0 0 999px rgba(0,0,0,.48);pointer-events:none}' +
      '.bpav-zoom-row{display:flex;align-items:center;gap:10px;margin:10px 0}' +
      '.bpav-zoom-row input[type=range]{flex:1;accent-color:var(--pri,#118a4a);height:32px;cursor:pointer}' +
      '.bpav-modal-acts{display:flex;gap:8px;justify-content:flex-end;margin-top:12px}' +
      '.bpav-modal-acts .bpav-btn{flex:1}';
    document.head.appendChild(style);
  }

  /* ==========================================================================
   * ĐỌC ẢNH, CẮT VUÔNG & NÉN 192×192 (LOẠI BỎ EXIF / GPS QUA CANVAS)
   * ========================================================================== */
  async function loadDrawableImage(file) {
    // Ưu tiên createImageBitmap với imageOrientation:'from-image' để ảnh chụp dọc iPhone không bị xoay sai
    if (typeof createImageBitmap === 'function') {
      try {
        const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
        if (bmp && bmp.width > 0 && bmp.height > 0) {
          return {
            source: bmp,
            width: bmp.width,
            height: bmp.height,
            dispose: function () {
              try { if (typeof bmp.close === 'function') bmp.close(); } catch (e) {}
            }
          };
        }
      } catch (e) {
        // Một số trình duyệt không nhận option imageOrientation -> thử không option hoặc fallback <img>
        try {
          const bmp2 = await createImageBitmap(file);
          if (bmp2 && bmp2.width > 0 && bmp2.height > 0) {
            return {
              source: bmp2,
              width: bmp2.width,
              height: bmp2.height,
              dispose: function () {
                try { if (typeof bmp2.close === 'function') bmp2.close(); } catch (e2) {}
              }
            };
          }
        } catch (e2) {}
      }
    }

    // Dự phòng bằng thẻ <img> + URL.createObjectURL
    const objUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise(function (resolve, reject) {
        const el = new Image();
        el.onload = function () { resolve(el); };
        el.onerror = function () { reject(new Error('IMG_DECODE_FAIL')); };
        el.src = objUrl;
      });
      const w = img.naturalWidth || img.width || 0;
      const h = img.naturalHeight || img.height || 0;
      if (!w || !h) {
        URL.revokeObjectURL(objUrl);
        throw new Error('IMG_DECODE_FAIL');
      }
      return {
        source: img,
        width: w,
        height: h,
        dispose: function () {
          try { URL.revokeObjectURL(objUrl); } catch (e) {}
        }
      };
    } catch (err) {
      try { URL.revokeObjectURL(objUrl); } catch (e) {}
      throw err;
    }
  }

  function canvasToBlobAsync(canvas, mime, quality) {
    return new Promise(function (resolve) {
      try {
        canvas.toBlob(function (blob) { resolve(blob || null); }, mime, quality);
      } catch (e) {
        resolve(null);
      }
    });
  }

  function blobToBase64(blob) {
    return new Promise(function (resolve, reject) {
      const reader = new FileReader();
      reader.onload = function () {
        const str = String(reader.result || '');
        const idx = str.indexOf(',');
        resolve(idx >= 0 ? str.slice(idx + 1) : str);
      };
      reader.onerror = function () { reject(new Error('READ_FAIL')); };
      reader.readAsDataURL(blob);
    });
  }

  /**
   * Xuất ảnh vuông 192×192 từ khung cắt:
   * - Vẽ lại lên <canvas> 192×192 nên mọi metadata EXIF / GPS trong ảnh gốc được loại bỏ hoàn toàn.
   * - Ưu tiên image/webp (0.82); nếu trình duyệt không hỗ trợ WebP -> image/jpeg (0.85).
   * - Nếu còn > 45.000 byte thì hạ chất lượng từng bước xuống tối thiểu 0.50.
   */
  async function exportCroppedAvatar(crop) {
    const outCanvas = document.createElement('canvas');
    outCanvas.width = OUTPUT_SIZE;
    outCanvas.height = OUTPUT_SIZE;
    const ctx2d = outCanvas.getContext('2d');
    ctx2d.fillStyle = '#ffffff';
    ctx2d.fillRect(0, 0, OUTPUT_SIZE, OUTPUT_SIZE);

    drawCropToContext(ctx2d, OUTPUT_SIZE, crop);

    // Thử WebP ở 0.82 trước
    let mime = 'image/webp';
    let quality = 0.82;
    let blob = await canvasToBlobAsync(outCanvas, 'image/webp', quality);

    // Safari cũ trả về image/png khi gọi toBlob('image/webp') -> chuyển sang JPEG 0.85
    if (!blob || blob.type !== 'image/webp') {
      mime = 'image/jpeg';
      quality = 0.85;
      blob = await canvasToBlobAsync(outCanvas, 'image/jpeg', quality);
    }

    if (!blob || (blob.type !== 'image/webp' && blob.type !== 'image/jpeg')) {
      throw new Error('ENCODE_FAIL');
    }

    // Hạ chất lượng từng bước nếu còn > 45.000 byte (tối thiểu 0.5)
    while (blob.size > TARGET_MAX_BYTES && quality > 0.505) {
      quality = Math.max(0.5, Math.round((quality - 0.08) * 100) / 100);
      const nextBlob = await canvasToBlobAsync(outCanvas, mime, quality);
      if (!nextBlob || nextBlob.type !== mime) break;
      blob = nextBlob;
    }

    const base64 = await blobToBase64(blob);
    return { mime: mime, data: base64, bytes: blob.size };
  }

  /**
   * Ràng buộc độ lệch (offsetX, offsetY theo hệ toạ độ chuẩn hoá [-1..1] của cạnh vuông)
   * để ảnh luôn phủ kín toàn bộ hình vuông cắt, không hở viền đen.
   */
  function clampCropOffsets(crop) {
    const iw = crop.img.width;
    const ih = crop.img.height;
    const baseScale = Math.max(1 / iw, 1 / ih); // vừa khít cạnh ngắn = 1.0
    const drawW = iw * baseScale * crop.zoom;
    const drawH = ih * baseScale * crop.zoom;
    const maxX = Math.max(0, (drawW - 1) / 2);
    const maxY = Math.max(0, (drawH - 1) / 2);
    crop.ox = Math.max(-maxX, Math.min(maxX, crop.ox));
    crop.oy = Math.max(-maxY, Math.min(maxY, crop.oy));
  }

  function drawCropToContext(ctx2d, canvasSize, crop) {
    clampCropOffsets(crop);
    const iw = crop.img.width;
    const ih = crop.img.height;
    const baseScale = Math.max(canvasSize / iw, canvasSize / ih);
    const drawW = iw * baseScale * crop.zoom;
    const drawH = ih * baseScale * crop.zoom;
    const dx = (canvasSize - drawW) / 2 + crop.ox * canvasSize;
    const dy = (canvasSize - drawH) / 2 + crop.oy * canvasSize;

    ctx2d.clearRect(0, 0, canvasSize, canvasSize);
    ctx2d.fillStyle = '#111111';
    ctx2d.fillRect(0, 0, canvasSize, canvasSize);
    ctx2d.imageSmoothingEnabled = true;
    ctx2d.imageSmoothingQuality = 'high';
    ctx2d.drawImage(crop.img.source, dx, dy, drawW, drawH);
  }

  /* ==========================================================================
   * 2) BPAvatar.card(el, ctx) — THẺ ẢNH ĐẠI DIỆN Ở TRANG TÀI KHOẢN
   * ========================================================================== */
  const state = {
    el: null,
    ctx: null,
    loaded: false,
    loading: false,
    busy: '',        // '' | 'save' | 'delete'
    url: null,
    error: '',
    crop: null,      // null | { img, zoom, ox, oy }
    confirmDel: false,
    reqSeq: 0,
    escBound: false
  };

  function unpackRes(res) {
    if (!res || typeof res !== 'object') return { ok: false, status: 0, j: { ok: false, code: 'NETWORK' } };
    if (res.j && typeof res.j === 'object') {
      return { ok: Boolean(res.ok), status: res.status || (res.ok ? 200 : 0), j: res.j };
    }
    if (res.json && typeof res.json === 'object') {
      const st = typeof res.status === 'number' ? res.status : 200;
      return { ok: st >= 200 && st < 300, status: st, j: res.json };
    }
    return { ok: Boolean(res.ok), status: res.ok ? 200 : 400, j: res };
  }

  function callApi(ctx, body) {
    return Promise.resolve(ctx.api(API_PATH, body)).then(unpackRes, function () {
      return { ok: false, status: 0, j: { ok: false, code: 'NETWORK' } };
    });
  }

  function notify(ctx, msg) {
    if (ctx && typeof ctx.toast === 'function') ctx.toast(msg);
  }

  function disposeCrop() {
    if (state.crop && state.crop.img && typeof state.crop.img.dispose === 'function') {
      state.crop.img.dispose();
    }
    state.crop = null;
  }

  function formatApiErr(ctx, res) {
    if (!res || res.status === 0) return t(ctx, 'err_NETWORK');
    const code = (res.j && res.j.code) ? String(res.j.code) : ('HTTP ' + String(res.status || ''));
    if (T.vi['err_' + code]) return t(ctx, 'err_' + code);
    return tf(ctx, 'err_GENERIC', { code: code });
  }

  async function loadCurrent() {
    const ctx = state.ctx;
    if (!ctx || typeof ctx.api !== 'function') return;
    const seq = ++state.reqSeq;
    state.loading = true;
    render();
    try {
      const res = await callApi(ctx, { action: 'get' });
      if (seq !== state.reqSeq) return;
      if (res.ok && res.j && res.j.ok) {
        state.url = res.j.url || null;
        state.loaded = true;
      }
    } finally {
      if (seq === state.reqSeq) {
        state.loading = false;
        render();
      }
    }
  }

  async function handleFileSelected(file) {
    const ctx = state.ctx;
    if (!ctx || !file) return;
    state.error = '';

    try {
      const drawable = await loadDrawableImage(file);
      disposeCrop();
      state.crop = { img: drawable, zoom: 1, ox: 0, oy: 0 };
      render();
    } catch (e) {
      state.error = t(ctx, 'err_decode');
      notify(ctx, state.error);
      render();
    }
  }

  async function handleSaveCrop() {
    const ctx = state.ctx;
    if (!ctx || !state.crop || state.busy) return;

    state.busy = 'save';
    state.error = '';
    render();

    try {
      const encoded = await exportCroppedAvatar(state.crop);
      if (encoded.bytes > 48000) {
        state.error = t(ctx, 'err_BAD_SIZE');
        notify(ctx, state.error);
        state.busy = '';
        render();
        return;
      }

      const res = await callApi(ctx, {
        action: 'set',
        mime: encoded.mime,
        data: encoded.data
      });

      if (res.ok && res.j && res.j.ok) {
        state.url = res.j.url || null;
        state.loaded = true;
        disposeCrop();
        notify(ctx, t(ctx, 'toast_saved'));
        if (typeof ctx.onChange === 'function') {
          try { ctx.onChange(state.url); } catch (e) {}
        }
      } else {
        state.error = formatApiErr(ctx, res);
        notify(ctx, state.error);
      }
    } catch (e) {
      state.error = t(ctx, 'err_decode');
      notify(ctx, state.error);
    } finally {
      state.busy = '';
      render();
    }
  }

  async function handleConfirmDelete() {
    const ctx = state.ctx;
    if (!ctx || state.busy) return;

    state.busy = 'delete';
    state.error = '';
    render();

    try {
      const res = await callApi(ctx, { action: 'delete' });
      if (res.ok && res.j && res.j.ok) {
        state.url = null;
        state.confirmDel = false;
        notify(ctx, t(ctx, 'toast_deleted'));
        if (typeof ctx.onChange === 'function') {
          try { ctx.onChange(null); } catch (e) {}
        }
      } else {
        state.error = formatApiErr(ctx, res);
        notify(ctx, state.error);
      }
    } finally {
      state.busy = '';
      render();
    }
  }

  function renderCropModal() {
    const ctx = state.ctx;
    if (!state.crop || !ctx) return '';
    return '<div class="bpav-modal-bg" data-bpav-bg="crop">' +
      '<div class="bpav-modal" role="dialog" aria-modal="true" aria-label="' + esc(t(ctx, 'crop_title')) + '">' +
        '<div style="font-size:17px;font-weight:800;margin-bottom:4px">' + esc(t(ctx, 'crop_title')) + '</div>' +
        '<p class="bpav-note" style="margin:0 0 6px">' + esc(t(ctx, 'crop_hint')) + '</p>' +
        (state.error ? '<div class="bpav-err" role="alert">' + esc(state.error) + '</div>' : '') +
        '<div class="bpav-crop-stage" id="bpav-crop-stage">' +
          '<canvas id="bpav-crop-canvas" width="264" height="264"></canvas>' +
          '<div class="bpav-crop-ring" aria-hidden="true"></div>' +
        '</div>' +
        '<div class="bpav-zoom-row">' +
          '<label for="bpav-zoom" style="font-size:13.5px;font-weight:700">' + esc(t(ctx, 'zoom_lbl')) + '</label>' +
          '<input type="range" id="bpav-zoom" min="1" max="4" step="0.01" value="' + esc(String(state.crop.zoom)) + '">' +
          '<span id="bpav-zoom-val" style="font-size:13px;font-weight:700;min-width:38px;text-align:right">' + esc(state.crop.zoom.toFixed(1) + '×') + '</span>' +
        '</div>' +
        '<div class="bpav-modal-acts">' +
          '<button type="button" class="bpav-btn neu" data-bpav="crop-cancel"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_cancel')) + '</button>' +
          '<button type="button" class="bpav-btn" data-bpav="crop-save"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy === 'save' ? 'saving' : 'btn_save')) +
          '</button>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderDeleteModal() {
    const ctx = state.ctx;
    if (!state.confirmDel || !ctx) return '';
    return '<div class="bpav-modal-bg" data-bpav-bg="del">' +
      '<div class="bpav-modal" role="dialog" aria-modal="true" aria-label="' + esc(t(ctx, 'confirm_del_title')) + '">' +
        '<div style="font-size:17px;font-weight:800;margin-bottom:6px">' + esc(t(ctx, 'confirm_del_title')) + '</div>' +
        '<p class="bpav-note" style="margin:0 0 12px">' + esc(t(ctx, 'confirm_del_body')) + '</p>' +
        '<div class="bpav-modal-acts">' +
          '<button type="button" class="bpav-btn neu" data-bpav="del-cancel"' + (state.busy ? ' disabled' : '') + '>' + esc(t(ctx, 'btn_cancel')) + '</button>' +
          '<button type="button" class="bpav-btn dg" data-bpav="del-ok"' + (state.busy ? ' disabled' : '') + '>' +
            esc(t(ctx, state.busy === 'delete' ? 'deleting' : 'confirm_del_ok')) +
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

    const hasPhoto = isValidAvatarUrl(state.url);
    const errInCard = (!state.crop && state.error)
      ? '<div class="bpav-err" role="alert">' + esc(state.error) + '</div>'
      : '';

    el.innerHTML =
      '<div class="bpav-card">' +
        '<h2 class="bpav-ttl">' + esc(t(ctx, 'title')) + '</h2>' +
        errInCard +
        '<div class="bpav-main">' +
          '<div>' + html(state.url, ctx.name, 96) + '</div>' +
          '<div class="bpav-acts">' +
            '<label class="bpav-btn">' +
              '<span>' + esc(t(ctx, 'btn_pick')) + '</span>' +
              '<input type="file" class="bpav-file-inp" id="bpav-file" accept="image/*">' +
            '</label>' +
            (hasPhoto
              ? '<button type="button" class="bpav-btn dg" data-bpav="ask-del"' + (state.busy ? ' disabled' : '') + '>' +
                  esc(t(ctx, 'btn_delete')) +
                '</button>'
              : ''
            ) +
          '</div>' +
        '</div>' +
        '<p class="bpav-note">' + esc(t(ctx, 'note')) + '</p>' +
      '</div>' +
      renderCropModal() +
      renderDeleteModal();

    bindEvents();
  }

  function bindCropStageEvents() {
    const el = state.el;
    const crop = state.crop;
    if (!el || !crop) return;

    const stage = el.querySelector('#bpav-crop-stage');
    const canvas = el.querySelector('#bpav-crop-canvas');
    const zoomInp = el.querySelector('#bpav-zoom');
    const zoomVal = el.querySelector('#bpav-zoom-val');
    if (!stage || !canvas) return;

    const ctx2d = canvas.getContext('2d');
    const redraw = function () {
      drawCropToContext(ctx2d, canvas.width, crop);
      if (zoomInp) zoomInp.value = String(crop.zoom);
      if (zoomVal) zoomVal.textContent = crop.zoom.toFixed(1) + '×';
    };
    redraw();

    if (zoomInp) {
      zoomInp.addEventListener('input', function () {
        const z = parseFloat(this.value);
        if (Number.isFinite(z)) {
          crop.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
          redraw();
        }
      });
    }

    // Kéo 1 ngón / chuột để dịch ảnh + véo 2 ngón (pinch) để phóng to 1×–4×
    const activePointers = new Map();
    let dragStart = null;
    let pinchStart = null;

    function dist2(a, b) {
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      return Math.sqrt(dx * dx + dy * dy);
    }

    stage.addEventListener('pointerdown', function (ev) {
      ev.preventDefault();
      try { stage.setPointerCapture(ev.pointerId); } catch (e) {}
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });

      if (activePointers.size === 1) {
        dragStart = { x: ev.clientX, y: ev.clientY, ox: crop.ox, oy: crop.oy };
        pinchStart = null;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        pinchStart = {
          dist: Math.max(1, dist2(pts[0], pts[1])),
          midX: (pts[0].x + pts[1].x) / 2,
          midY: (pts[0].y + pts[1].y) / 2,
          zoom: crop.zoom,
          ox: crop.ox,
          oy: crop.oy
        };
        dragStart = null;
      }
    });

    stage.addEventListener('pointermove', function (ev) {
      if (!activePointers.has(ev.pointerId)) return;
      ev.preventDefault();
      activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const rect = stage.getBoundingClientRect();
      const stageSize = Math.max(1, rect.width);

      if (activePointers.size === 1 && dragStart) {
        crop.ox = dragStart.ox + (ev.clientX - dragStart.x) / stageSize;
        crop.oy = dragStart.oy + (ev.clientY - dragStart.y) / stageSize;
        redraw();
      } else if (activePointers.size >= 2 && pinchStart) {
        const pts = Array.from(activePointers.values());
        const d = Math.max(1, dist2(pts[0], pts[1]));
        const midX = (pts[0].x + pts[1].x) / 2;
        const midY = (pts[0].y + pts[1].y) / 2;
        crop.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, pinchStart.zoom * (d / pinchStart.dist)));
        crop.ox = pinchStart.ox + (midX - pinchStart.midX) / stageSize;
        crop.oy = pinchStart.oy + (midY - pinchStart.midY) / stageSize;
        redraw();
      }
    });

    function onPointerEnd(ev) {
      activePointers.delete(ev.pointerId);
      if (activePointers.size === 1) {
        const pt = Array.from(activePointers.values())[0];
        dragStart = { x: pt.x, y: pt.y, ox: crop.ox, oy: crop.oy };
        pinchStart = null;
      } else if (activePointers.size === 0) {
        dragStart = null;
        pinchStart = null;
      }
    }
    stage.addEventListener('pointerup', onPointerEnd);
    stage.addEventListener('pointercancel', onPointerEnd);

    // Con lăn chuột hỗ trợ phóng to nhanh trên máy tính
    stage.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      const delta = ev.deltaY < 0 ? 0.15 : -0.15;
      crop.zoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, crop.zoom + delta));
      redraw();
    }, { passive: false });
  }

  function bindEvents() {
    const el = state.el;
    if (!el) return;

    if (!state.escBound && typeof document !== 'undefined') {
      state.escBound = true;
      document.addEventListener('keydown', function (ev) {
        if (ev && ev.key === 'Escape' && !state.busy) {
          if (state.crop) {
            disposeCrop();
            render();
          } else if (state.confirmDel) {
            state.confirmDel = false;
            render();
          }
        }
      });
    }

    const fileInp = el.querySelector('#bpav-file');
    if (fileInp) {
      fileInp.addEventListener('change', function () {
        const f = this.files && this.files[0];
        this.value = '';
        if (f) handleFileSelected(f);
      });
    }

    el.querySelectorAll('[data-bpav]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        const act = this.getAttribute('data-bpav');
        if (act === 'ask-del') {
          state.confirmDel = true;
          render();
        } else if (act === 'del-cancel' && !state.busy) {
          state.confirmDel = false;
          render();
        } else if (act === 'del-ok') {
          handleConfirmDelete();
        } else if (act === 'crop-cancel' && !state.busy) {
          disposeCrop();
          state.error = '';
          render();
        } else if (act === 'crop-save') {
          handleSaveCrop();
        }
      });
    });

    const bg = el.querySelector('[data-bpav-bg]');
    if (bg) {
      bg.addEventListener('click', function (ev) {
        if (ev.target === bg && !state.busy) {
          if (state.crop) disposeCrop();
          state.confirmDel = false;
          state.error = '';
          render();
        }
      });
    }

    if (state.crop) {
      bindCropStageEvents();
    }
  }

  function card(el, ctx) {
    if (!el || !ctx) return;
    const needFetch = (state.el !== el) || !state.loaded || ctx.force === true;
    state.el = el;
    state.ctx = ctx;

    if (needFetch) {
      loadCurrent();
    } else {
      render();
    }
  }

  function reset() {
    disposeCrop();
    state.loaded = false;
    state.loading = false;
    state.busy = '';
    state.url = null;
    state.error = '';
    state.confirmDel = false;
  }

  return Object.freeze({
    T: T,
    html: html,
    card: card,
    reset: reset,
    initialsOf: initialsOf
  });
}));