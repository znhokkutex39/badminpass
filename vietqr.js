/**
 * BadminPass VietQR Payload Builder (EMVCo / NAPAS 247)
 * - UMD thuần ES2018: gắn window.BPVietQR trên trình duyệt, module.exports trên Node.
 * - Không vẽ mã QR (ứng dụng đã có qr.js vẽ từ chuỗi), chỉ sinh chuỗi VietQR và kiểm tra dữ liệu.
 * - Không phụ thuộc thư viện ngoài.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPVietQR = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  /**
   * Bảng thông báo đa ngôn ngữ (vi / en / ja), mặc định vi.
   */
  const T = {
    vi: {
      BAD_BIN: 'Mã BIN ngân hàng không hợp lệ hoặc chưa được hỗ trợ.',
      BAD_ACCOUNT: 'Số tài khoản chỉ gồm chữ hoa không dấu hoặc số (4–19 ký tự).',
      BAD_AMOUNT: 'Số tiền phải là số nguyên từ 0 đến 500.000.000đ.',
      BAD_MEMO: 'Nội dung chuyển khoản chỉ gồm chữ không dấu, số, khoảng trắng và tối đa 25 ký tự.',
      BAD_TLV: 'Dữ liệu TLV không hợp lệ.'
    },
    en: {
      BAD_BIN: 'Invalid or unsupported bank BIN.',
      BAD_ACCOUNT: 'Account number must be 4–19 uppercase letters or digits.',
      BAD_AMOUNT: 'Amount must be an integer between 0 and 500,000,000 VND.',
      BAD_MEMO: 'Transfer memo must contain only A–Z, 0–9, spaces and be at most 25 characters.',
      BAD_TLV: 'Invalid TLV field.'
    },
    ja: {
      BAD_BIN: '銀行BINが無効、または未対応です。',
      BAD_ACCOUNT: '口座番号は4〜19文字の半角英大文字・数字のみ使用できます。',
      BAD_AMOUNT: '金額は0〜500,000,000ドンの整数で入力してください。',
      BAD_MEMO: '振込メモは半角英大文字・数字・スペースのみで25文字以内にしてください。',
      BAD_TLV: 'TLVデータが無効です。'
    }
  };

  /**
   * Lấy câu thông báo theo mã và ngôn ngữ (mặc định vi).
   */
  function t(key, lang) {
    const lg = (lang && T[lang]) ? lang : 'vi';
    return (T[lg] && T[lg][key]) || (T.vi && T.vi[key]) || String(key);
  }

  /**
   * Tạo đối tượng Error có thuộc tính .code chuẩn hóa.
   */
  function makeError(code, lang) {
    const err = new Error(code + ': ' + t(code, lang));
    err.code = code;
    return err;
  }

  /**
   * Danh sách ngân hàng & ví hỗ trợ VietQR/NAPAS phổ biến tại Việt Nam.
   * Ghi chú kiểm tra BIN:
   * - KBank (Kasikornbank) có BIN NAPAS là 668888 (970463 là Kookmin Bank CN TP.HCM).
   * - CAKE (546034), Ubank (546035), Timo (963388) là BIN riêng theo danh sách VietQR/NAPAS.
   */
  const BANKS = Object.freeze([
    { bin: '970436', code: 'vcb', short: 'Vietcombank', name: 'Ngân hàng TMCP Ngoại thương Việt Nam' },
    { bin: '970415', code: 'icb', short: 'VietinBank', name: 'Ngân hàng TMCP Công thương Việt Nam' },
    { bin: '970418', code: 'bidv', short: 'BIDV', name: 'Ngân hàng TMCP Đầu tư và Phát triển Việt Nam' },
    { bin: '970405', code: 'vba', short: 'Agribank', name: 'Ngân hàng Nông nghiệp và Phát triển Nông thôn Việt Nam' },
    { bin: '970407', code: 'tcb', short: 'Techcombank', name: 'Ngân hàng TMCP Kỹ thương Việt Nam' },
    { bin: '970422', code: 'mb', short: 'MB', name: 'Ngân hàng TMCP Quân đội' },
    { bin: '970416', code: 'acb', short: 'ACB', name: 'Ngân hàng TMCP Á Châu' },
    { bin: '970432', code: 'vpb', short: 'VPBank', name: 'Ngân hàng TMCP Việt Nam Thịnh Vượng' },
    { bin: '970423', code: 'tpb', short: 'TPBank', name: 'Ngân hàng TMCP Tiên Phong' },
    { bin: '970403', code: 'stb', short: 'Sacombank', name: 'Ngân hàng TMCP Sài Gòn Thương Tín' },
    { bin: '970441', code: 'vib', short: 'VIB', name: 'Ngân hàng TMCP Quốc tế Việt Nam' },
    { bin: '970443', code: 'shb', short: 'SHB', name: 'Ngân hàng TMCP Sài Gòn - Hà Nội' },
    { bin: '970437', code: 'hdb', short: 'HDBank', name: 'Ngân hàng TMCP Phát triển Thành phố Hồ Chí Minh' },
    { bin: '970448', code: 'ocb', short: 'OCB', name: 'Ngân hàng TMCP Phương Đông' },
    { bin: '970426', code: 'msb', short: 'MSB', name: 'Ngân hàng TMCP Hàng Hải Việt Nam' },
    { bin: '970440', code: 'seab', short: 'SeABank', name: 'Ngân hàng TMCP Đông Nam Á' },
    { bin: '970431', code: 'eib', short: 'Eximbank', name: 'Ngân hàng TMCP Xuất Nhập khẩu Việt Nam' },
    { bin: '970449', code: 'lpb', short: 'LPBank', name: 'Ngân hàng TMCP Lộc Phát Việt Nam' },
    { bin: '970428', code: 'nab', short: 'Nam A Bank', name: 'Ngân hàng TMCP Nam Á' },
    { bin: '970409', code: 'bab', short: 'Bac A Bank', name: 'Ngân hàng TMCP Bắc Á' },
    { bin: '970425', code: 'abb', short: 'ABBANK', name: 'Ngân hàng TMCP An Bình' },
    { bin: '970433', code: 'vietbank', short: 'VietBank', name: 'Ngân hàng TMCP Việt Nam Thương Tín' },
    { bin: '970452', code: 'klb', short: 'KienlongBank', name: 'Ngân hàng TMCP Kiên Long' },
    { bin: '970412', code: 'pvcb', short: 'PVcomBank', name: 'Ngân hàng TMCP Đại Chúng Việt Nam' },
    { bin: '970429', code: 'scb', short: 'SCB', name: 'Ngân hàng TMCP Sài Gòn' },
    { bin: '970400', code: 'sgicb', short: 'Saigonbank', name: 'Ngân hàng TMCP Sài Gòn Công Thương' },
    { bin: '970438', code: 'bvb', short: 'BaoViet Bank', name: 'Ngân hàng TMCP Bảo Việt' },
    { bin: '970419', code: 'ncb', short: 'NCB', name: 'Ngân hàng TMCP Quốc Dân' },
    { bin: '970430', code: 'pgb', short: 'PGBank', name: 'Ngân hàng TMCP Thịnh vượng và Phát triển' },
    { bin: '970427', code: 'vab', short: 'VietABank', name: 'Ngân hàng TMCP Việt Á' },
    { bin: '970454', code: 'vccb', short: 'BVBank', name: 'Ngân hàng TMCP Bản Việt' },
    { bin: '546034', code: 'cake', short: 'CAKE', name: 'Ngân hàng số CAKE by VPBank' },
    { bin: '546035', code: 'ubank', short: 'Ubank', name: 'Ngân hàng số Ubank by VPBank' },
    { bin: '963388', code: 'timo', short: 'Timo', name: 'Ngân hàng số Timo by BVBank' },
    { bin: '668888', code: 'kbank', short: 'KBank', name: 'Ngân hàng Đại chúng TNHH Kasikornbank' },
    { bin: '970424', code: 'shbvn', short: 'Shinhan Bank', name: 'Ngân hàng TNHH MTV Shinhan Việt Nam' },
    { bin: '970457', code: 'wvn', short: 'Woori Bank', name: 'Ngân hàng TNHH MTV Woori Việt Nam' },
    { bin: '458761', code: 'hsbc', short: 'HSBC', name: 'Ngân hàng TNHH MTV HSBC (Việt Nam)' },
    { bin: '422589', code: 'cimb', short: 'CIMB', name: 'Ngân hàng TNHH MTV CIMB Việt Nam' },
    { bin: '970458', code: 'uob', short: 'UOB', name: 'Ngân hàng United Overseas Bank Việt Nam' },
    { bin: '970410', code: 'scvn', short: 'Standard Chartered', name: 'Ngân hàng TNHH MTV Standard Chartered Việt Nam' },
    { bin: '970439', code: 'pbvn', short: 'Public Bank', name: 'Ngân hàng TNHH MTV Public Việt Nam' },
    { bin: '970442', code: 'hlbvn', short: 'Hong Leong', name: 'Ngân hàng TNHH MTV Hong Leong Việt Nam' },
    { bin: '970434', code: 'ivb', short: 'Indovina', name: 'Ngân hàng TNHH Indovina' },
    { bin: '970421', code: 'vrb', short: 'VRB', name: 'Ngân hàng Liên doanh Việt - Nga' },
    { bin: '970414', code: 'oceanbank', short: 'MBV (OceanBank)', name: 'Ngân hàng TNHH MTV Việt Nam Hiện Đại' },
    { bin: '970408', code: 'gpb', short: 'GPBank', name: 'Ngân hàng TMCP Dầu Khí Toàn Cầu' },
    { bin: '970444', code: 'cbb', short: 'VCBNeo (CBBank)', name: 'Ngân hàng TNHH MTV Ngoại thương Công nghệ số' },
    { bin: '970406', code: 'dob', short: 'Vikki (DongA)', name: 'Ngân hàng TNHH MTV Số Vikki' },
    { bin: '970446', code: 'coopbank', short: 'Co-opBank', name: 'Ngân hàng Hợp tác xã Việt Nam' },
    { bin: '970462', code: 'kbhn', short: 'Kookmin HN', name: 'Ngân hàng Kookmin - Chi nhánh Hà Nội' },
    { bin: '970463', code: 'kbhcm', short: 'Kookmin HCM', name: 'Ngân hàng Kookmin - Chi nhánh TP. Hồ Chí Minh' },
    { bin: '970466', code: 'kebhanahcm', short: 'KEB Hana HCM', name: 'Ngân hàng KEB Hana - Chi nhánh TP. Hồ Chí Minh' },
    { bin: '970467', code: 'kebhanahn', short: 'KEB Hana HN', name: 'Ngân hàng KEB Hana - Chi nhánh Hà Nội' },
    { bin: '970455', code: 'ibkhn', short: 'IBK HN', name: 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh Hà Nội' },
    { bin: '970456', code: 'ibkhcm', short: 'IBK HCM', name: 'Ngân hàng Công nghiệp Hàn Quốc - Chi nhánh TP. Hồ Chí Minh' },
    { bin: '796500', code: 'dbs', short: 'DBS', name: 'DBS Bank Ltd - Chi nhánh TP. Hồ Chí Minh' },
    { bin: '801011', code: 'nhb', short: 'Nonghyup', name: 'Ngân hàng Nonghyup - Chi nhánh Hà Nội' },
    { bin: '533948', code: 'citibank', short: 'Citibank', name: 'Ngân hàng Citibank, N.A. - Chi nhánh Hà Nội' },
    { bin: '971005', code: 'vtlmoney', short: 'Viettel Money', name: 'Tổng Công ty Dịch vụ số Viettel' },
    { bin: '971011', code: 'vnptmoney', short: 'VNPT Money', name: 'Trung tâm Dịch vụ tài chính số VNPT' }
  ]);

  // Chỉ mục tra cứu nhanh theo BIN và mã viết tắt
  const BANK_BY_BIN = Object.create(null);
  const BANK_BY_CODE = Object.create(null);
  for (let i = 0; i < BANKS.length; i++) {
    BANK_BY_BIN[BANKS[i].bin] = BANKS[i];
    BANK_BY_CODE[BANKS[i].code] = BANKS[i];
  }

  // 8 ngân hàng phổ biến nhất cho danh sách nút mở nhanh app ngân hàng
  const POPULAR_APP_CODES = Object.freeze(['vcb', 'tcb', 'mb', 'acb', 'bidv', 'icb', 'vpb', 'tpb']);

  const MAX_AMOUNT = 500000000;
  const ACCOUNT_RE = /^[0-9A-Z]{4,19}$/;
  const MEMO_RE = /^[A-Z0-9 ]{1,25}$/;
  const CODE6_RE = /^[A-Z0-9]{6}$/;

  /**
   * Tra cứu ngân hàng theo BIN (6 chữ số) hoặc mã viết tắt (không phân biệt hoa/thường).
   */
  function findBank(binOrCode) {
    if (typeof binOrCode !== 'string') return null;
    const key = binOrCode.trim();
    return BANK_BY_BIN[key] || BANK_BY_CODE[key.toLowerCase()] || null;
  }

  /**
   * Chuyển chuỗi JS sang mảng byte UTF-8 (dùng TextEncoder nếu có, kèm fallback thuần JS).
   */
  function utf8Bytes(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const out = [];
    for (let i = 0; i < str.length; i++) {
      let cp = str.charCodeAt(i);
      if (cp >= 0xD800 && cp <= 0xDBFF && i + 1 < str.length) {
        const lo = str.charCodeAt(++i);
        cp = 0x10000 + ((cp - 0xD800) << 10) + (lo - 0xDC00);
      }
      if (cp < 0x80) {
        out.push(cp);
      } else if (cp < 0x800) {
        out.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
      } else if (cp < 0x10000) {
        out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
      } else {
        out.push(
          0xF0 | (cp >> 18),
          0x80 | ((cp >> 12) & 0x3F),
          0x80 | ((cp >> 6) & 0x3F),
          0x80 | (cp & 0x3F)
        );
      }
    }
    return out;
  }

  /**
   * 1) CRC-16/CCITT-FALSE trên byte UTF-8:
   * - Đa thức 0x1021, giá trị khởi đầu 0xFFFF, không đảo bit, không XOR cuối.
   * - Trả 4 ký tự HEX IN HOA (crc16("123456789") === "29B1").
   */
  function crc16(str) {
    const bytes = utf8Bytes(String(str == null ? '' : str));
    let crc = 0xFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc ^= (bytes[i] << 8);
      for (let bit = 0; bit < 8; bit++) {
        if (crc & 0x8000) {
          crc = ((crc << 1) ^ 0x1021) & 0xFFFF;
        } else {
          crc = (crc << 1) & 0xFFFF;
        }
      }
    }
    return crc.toString(16).toUpperCase().padStart(4, '0');
  }

  /**
   * 2) Tạo trường TLV: id (2 chữ số) + độ dài 2 chữ số (đếm theo ký tự) + value.
   */
  function tlv(id, value) {
    const tag = String(id == null ? '' : id);
    if (!/^\d{2}$/.test(tag)) {
      throw makeError('BAD_TLV');
    }
    const val = String(value == null ? '' : value);
    if (val.length > 99) {
      throw makeError('BAD_TLV');
    }
    return tag + String(val.length).padStart(2, '0') + val;
  }

  /**
   * Chuẩn hoá chuỗi tiếng Việt (bỏ dấu, đ->d, Đ->D, viết hoa, chỉ giữ [A-Z0-9 ], gộp khoảng trắng).
   */
  function cleanAsciiUpper(s) {
    return String(s == null ? '' : s)
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z0-9 ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * 5a) Chuẩn hoá nội dung chuyển khoản, cắt tối đa 25 ký tự.
   */
  function normalizeMemo(s) {
    return cleanAsciiUpper(s).slice(0, 25).trim();
  }

  /**
   * 5b) Chuẩn hoá tên chủ tài khoản, cắt tối đa 50 ký tự.
   */
  function normalizeName(s) {
    return cleanAsciiUpper(s).slice(0, 50).trim();
  }

  /**
   * Kiểm tra và chuẩn hoá bộ tham số chuyển khoản; ném lỗi BAD_* nếu sai.
   */
  function validateTransferInput(opts) {
    const o = opts || {};

    // Kiểm tra BIN
    if (typeof o.bin !== 'string' || !BANK_BY_BIN[o.bin]) {
      throw makeError('BAD_BIN');
    }

    // Kiểm tra số tài khoản: chỉ [0-9A-Z], dài 4–19
    if (typeof o.accountNo !== 'string' || !ACCOUNT_RE.test(o.accountNo)) {
      throw makeError('BAD_ACCOUNT');
    }

    // Kiểm tra số tiền: 0 / undefined / null là QR tĩnh; ngược lại phải là số nguyên 0..500.000.000
    let amount = 0;
    if (o.amount !== undefined && o.amount !== null) {
      if (typeof o.amount !== 'number' || !Number.isInteger(o.amount) || o.amount < 0 || o.amount > MAX_AMOUNT) {
        throw makeError('BAD_AMOUNT');
      }
      amount = o.amount;
    }

    // Kiểm tra nội dung CK: nếu có truyền thì sau khi chuẩn hoá phải chỉ còn [A-Z0-9 ], dài 1..25
    let memo = '';
    if (o.memo !== undefined && o.memo !== null && o.memo !== '') {
      if (typeof o.memo !== 'string') {
        throw makeError('BAD_MEMO');
      }
      const cleaned = cleanAsciiUpper(o.memo);
      if (!MEMO_RE.test(cleaned)) {
        throw makeError('BAD_MEMO');
      }
      memo = cleaned;
    }

    return {
      bin: o.bin,
      accountNo: o.accountNo,
      amount: amount,
      memo: memo
    };
  }

  /**
   * 3) Sinh chuỗi nội dung VietQR theo chuẩn EMVCo / NAPAS 247 (QRIBFTTA).
   */
  function buildPayload(opts) {
    const data = validateTransferInput(opts);

    const beneficiary = tlv('00', data.bin) + tlv('01', data.accountNo);
    const merchantInfo = tlv('00', 'A000000727') + tlv('01', beneficiary) + tlv('02', 'QRIBFTTA');

    const body =
      '000201' +
      '0102' + (data.amount > 0 ? '12' : '11') +
      tlv('38', merchantInfo) +
      tlv('53', '704') +
      (data.amount > 0 ? tlv('54', String(data.amount)) : '') +
      tlv('58', 'VN') +
      (data.memo ? tlv('62', tlv('08', data.memo)) : '') +
      '6304';

    return body + crc16(body);
  }

  /**
   * 7) Tạo danh sách link mở thẳng app ngân hàng cho 8 ngân hàng phổ biến nhất.
   * LƯU Ý: Đây là dịch vụ ngoài của VietQR (https://dl.vietqr.io/pay).
   * Nếu đường link không mở được trên thiết bị của người dùng thì người dùng vẫn có thể quét mã QR.
   */
  function bankAppLinks(opts) {
    const data = validateTransferInput(opts);
    const ba = encodeURIComponent(data.accountNo) + '@' + data.bin;
    const amPart = data.amount > 0 ? '&am=' + String(data.amount) : '';
    const tnPart = data.memo ? '&tn=' + encodeURIComponent(data.memo) : '';

    return POPULAR_APP_CODES.map(function (code) {
      const bank = BANK_BY_CODE[code];
      return {
        name: bank.short,
        url: 'https://dl.vietqr.io/pay?app=' + code + '&ba=' + ba + amPart + tnPart
      };
    });
  }

  /**
   * 8) Tạo nội dung CK duy nhất:
   * "BP" + code (6 ký tự [A-Z0-9]) + " " + clubShort (tối đa 8 ký tự, đã chuẩn hoá) + " " + ddmm.
   * Tổng độ dài tối đa 22 ký tự (luôn <= 25).
   */
  function memoFor(opts) {
    const o = opts || {};
    const code = String(o.code == null ? '' : o.code).trim().toUpperCase();
    if (!CODE6_RE.test(code)) {
      throw makeError('BAD_MEMO');
    }

    const clubShort = cleanAsciiUpper(o.clubShort || '').slice(0, 8).trim();

    let ddmm = '';
    if (o.day !== undefined && o.day !== null && o.day !== '') {
      if (o.day instanceof Date && !isNaN(o.day.getTime())) {
        ddmm = String(o.day.getDate()).padStart(2, '0') +
          String(o.day.getMonth() + 1).padStart(2, '0');
      } else {
        const raw = String(o.day).trim();
        let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (m) {
          ddmm = m[3] + m[2];
        } else if ((m = raw.match(/^(\d{2})[\/\-](\d{2})(?:[\/\-]\d{2,4})?$/))) {
          ddmm = m[1] + m[2];
        } else if (/^\d{4}$/.test(raw)) {
          ddmm = raw;
        } else {
          throw makeError('BAD_MEMO');
        }
      }
    }

    const parts = ['BP' + code];
    if (clubShort) parts.push(clubShort);
    if (ddmm) parts.push(ddmm);
    return parts.join(' ');
  }

  /**
   * Định dạng tiền Đồng Việt Nam (luôn số nguyên):
   * vi: "60.000đ", en: "60,000 VND", ja: "60,000ドン".
   */
  function formatVnd(amount, lang) {
    if (typeof amount !== 'number' || !Number.isInteger(amount)) {
      throw makeError('BAD_AMOUNT', lang);
    }
    const lg = (lang && T[lang]) ? lang : 'vi';
    const sign = amount < 0 ? '-' : '';
    const sep = lg === 'vi' ? '.' : ',';
    const digits = String(Math.abs(amount)).replace(/\B(?=(\d{3})+(?!\d))/g, sep);
    if (lg === 'en') return sign + digits + ' VND';
    if (lg === 'ja') return sign + digits + 'ドン';
    return sign + digits + 'đ';
  }

  return Object.freeze({
    T: T,
    t: t,
    BANKS: BANKS,
    findBank: findBank,
    crc16: crc16,
    tlv: tlv,
    normalizeMemo: normalizeMemo,
    normalizeName: normalizeName,
    buildPayload: buildPayload,
    bankAppLinks: bankAppLinks,
    memoFor: memoFor,
    formatVnd: formatVnd
  });
}));