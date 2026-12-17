/**
 * BadminPass — Bộ sinh dữ liệu CLB mẫu chạy hoàn toàn trên máy (window.BPDemo / module.exports)
 * - Thuần ES2018 (UMD), không thư viện ngoài, không gọi mạng.
 * - Dùng bộ sinh số ngẫu nhiên có seed (mulberry32) để cùng đầu vào luôn trả kết quả giống hệt nhau.
 * - Không gọi Date.now() bên trong khi đã truyền tham số today ('YYYY-MM-DD').
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.BPDemo = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const DEFAULT_SEED = 20261204;

  /* ==========================================================================
   * BẢNG DỮ LIỆU 3 NGÔN NGỮ (vi / en / ja) — MẶC ĐỊNH vi
   * 14 VĐV cố định cơ cấu: 9 nam ('m') + 5 nữ ('f'), trình độ trải đều
   * (3 pro, 4 good, 4 avg, 3 weak); 12 người đầu present: true hôm nay.
   * ========================================================================== */
  const ROSTER_SPEC = Object.freeze([
    { g: 'm', tier: 'pro',  present: true },
    { g: 'm', tier: 'pro',  present: true },
    { g: 'f', tier: 'pro',  present: true },
    { g: 'm', tier: 'good', present: true },
    { g: 'm', tier: 'good', present: true },
    { g: 'm', tier: 'good', present: true },
    { g: 'f', tier: 'good', present: true },
    { g: 'm', tier: 'avg',  present: true },
    { g: 'm', tier: 'avg',  present: true },
    { g: 'f', tier: 'avg',  present: true },
    { g: 'f', tier: 'avg',  present: true },
    { g: 'm', tier: 'weak', present: true },
    { g: 'm', tier: 'weak', present: false },
    { g: 'f', tier: 'weak', present: false }
  ]);

  const T = {
    vi: {
      clubName: 'CLB Mẫu BadminPass',
      currency: 'VND',
      flatFee: 60000,
      guestFee: 70000,
      names: [
        'Phạm Minh Tuấn',
        'Nguyễn Hoàng Long',
        'Trần Thảo Vy',
        'Lê Quốc Bảo',
        'Võ Thành Dũng',
        'Đặng Hữu Khánh',
        'Nguyễn Ngọc Hân',
        'Bùi Văn Nam',
        'Huỳnh Gia Huy',
        'Lê Minh Thư',
        'Đỗ Quỳnh Như',
        'Trương Đức Thịnh',
        'Phan Nhật Minh',
        'Ngô Lan Anh'
      ]
    },
    en: {
      clubName: 'BadminPass Demo Club',
      currency: 'USD',
      flatFee: 10,
      guestFee: 12,
      names: [
        'Daniel Brooks',
        'Liam Carter',
        'Hannah Collins',
        'Ethan Foster',
        'Noah Bennett',
        'Owen Hughes',
        'Chloe Parker',
        'Lucas Reed',
        'Mason Kelly',
        'Grace Miller',
        'Sophie Turner',
        'Ryan Cooper',
        'Jack Morris',
        'Emily Watson'
      ]
    },
    ja: {
      clubName: 'BadminPass デモクラブ',
      currency: 'JPY',
      flatFee: 1000,
      guestFee: 1200,
      names: [
        '佐藤 健太',
        '高橋 翔太',
        '鈴木 美咲',
        '田中 大輔',
        '伊藤 拓海',
        '渡辺 蓮',
        '山本 彩花',
        '中村 陽翔',
        '小林 陸',
        '加藤 結衣',
        '吉田 さくら',
        '山田 悠斗',
        '佐々木 颯太',
        '山口 陽菜'
      ]
    }
  };

  const TIER_POWER = Object.freeze({
    weak: 880,
    avg: 1000,
    good: 1120,
    pro: 1240
  });

  /* ==========================================================================
   * TIỆN ÍCH NGÀY & BỘ SINH SỐ NGẪU NHIÊN CÓ SEED (MULBERRY32)
   * ========================================================================== */
  function pickLang(raw) {
    return (raw && T[raw]) ? raw : 'vi';
  }

  /**
   * Bộ sinh số ngẫu nhiên mulberry32 (đồng nhất 100% với cùng seed nguyên 32-bit).
   */
  function mulberry32(seed) {
    let a = (Number(seed) >>> 0);
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function hashLangSeed(baseSeed, lang, todayStr) {
    let h = (Number(baseSeed) >>> 0) || DEFAULT_SEED;
    const tag = String(lang) + '|' + String(todayStr);
    for (let i = 0; i < tag.length; i++) {
      h = Math.imul(h ^ tag.charCodeAt(i), 2654435761) >>> 0;
    }
    return h >>> 0;
  }

  function parseYmd(str) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(str || '').trim());
    if (!m) return null;
    const y = parseInt(m[1], 10);
    const mo = parseInt(m[2], 10);
    const d = parseInt(m[3], 10);
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) {
      return null;
    }
    return dt;
  }

  function formatYmdUtc(dt) {
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const d = String(dt.getUTCDate()).padStart(2, '0');
    return y + '-' + m + '-' + d;
  }

  function shiftDays(ymd, deltaDays) {
    const dt = parseYmd(ymd);
    const shifted = new Date(dt.getTime() + deltaDays * 86400000);
    return formatYmdUtc(shifted);
  }

  function fallbackToday() {
    // Chỉ gọi Date.now() khi người gọi không truyền today
    const d = new Date(Date.now() + 7 * 3600000);
    return formatYmdUtc(d);
  }

  function randInt(rng, min, max) {
    return min + Math.floor(rng() * (max - min + 1));
  }

  function shuffleInPlace(arr, rng) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
    return arr;
  }

  /* ==========================================================================
   * SINH TỈ SỐ CẦU LÔNG HỢP LỆ THEO LUẬT BWF
   * - Bình thường: thắng 21, thua 8..19
   * - Kéo điểm từ 20 đều: 22-20, 23-21, ..., 29-27, hoặc chạm trần 30-28 / 30-29
   * ========================================================================== */
  function generateBadmintonScore(rng, ratingGapAbs) {
    // Trận cân kèo dễ kéo 20 đều hơn; trận lệch kèo thường cách biệt sâu hơn
    const deuceChance = ratingGapAbs <= 60 ? 0.24 : (ratingGapAbs <= 140 ? 0.12 : 0.04);
    if (rng() < deuceChance) {
      const extRoll = rng();
      if (extRoll < 0.45) return [22, 20];
      if (extRoll < 0.72) return [23, 21];
      if (extRoll < 0.87) return [24, 22];
      if (extRoll < 0.94) return [25, 23];
      if (extRoll < 0.98) return [26, 24];
      return rng() < 0.7 ? [30, 29] : [30, 28];
    }

    // Trận thắng 21 điểm: chênh lệch sức mạnh càng lớn điểm thua càng nghiêng về vùng thấp
    const baseMin = ratingGapAbs >= 180 ? 8 : (ratingGapAbs >= 90 ? 11 : 14);
    const baseMax = ratingGapAbs >= 180 ? 16 : 19;
    const loser = randInt(rng, baseMin, baseMax);
    return [21, loser];
  }

  /**
   * Chọn 4 VĐV khác nhau từ nhóm có mặt trong buổi, ưu tiên người chơi ít trận hơn để chia đều.
   */
  function pickFourPlayers(pool, countMap, rng) {
    const scored = pool.map(function (p) {
      return { p: p, c: countMap[p.id] || 0, r: rng() };
    });
    scored.sort(function (x, y) {
      return (x.c - y.c) || (x.r - y.r);
    });
    // Lấy từ nhóm 6 người ít trận nhất để cặp đấu đa dạng mà vẫn đều số trận
    const top = scored.slice(0, Math.min(6, scored.length));
    shuffleInPlace(top, rng);
    return [top[0].p, top[1].p, top[2].p, top[3].p];
  }

  /**
   * Tạo danh sách trận đôi đã xong cho 1 buổi đánh.
   */
  function generateSessionMatches(dayYmd, pool, matchCount, startSeq, rng) {
    const dt = parseYmd(dayYmd);
    // Giả định buổi đánh bắt đầu lúc 19:00 giờ Việt Nam (12:00 UTC)
    let cursorMs = dt.getTime() + 12 * 3600000;
    const playCounts = Object.create(null);
    const out = [];

    for (let i = 0; i < matchCount; i++) {
      const quartet = pickFourPlayers(pool, playCounts, rng);
      for (let q = 0; q < 4; q++) {
        playCounts[quartet[q].id] = (playCounts[quartet[q].id] || 0) + 1;
      }

      const a = [quartet[0], quartet[1]];
      const b = [quartet[2], quartet[3]];

      const powerA = (TIER_POWER[a[0].tier] + TIER_POWER[a[1].tier]) / 2;
      const powerB = (TIER_POWER[b[0].tier] + TIER_POWER[b[1].tier]) / 2;
      // Đường cong logistic kiểu Elo: trình cao thắng nhiều hơn nhưng luôn có xác suất bất ngờ
      const probA = 1 / (1 + Math.pow(10, (powerB - powerA) / 280));
      const win = rng() < probA ? 'a' : 'b';

      const sc = generateBadmintonScore(rng, Math.abs(powerA - powerB));
      const sa = win === 'a' ? sc[0] : sc[1];
      const sb = win === 'a' ? sc[1] : sc[0];

      const durationMin = randInt(rng, 10, 14);
      const at = cursorMs;
      const doneAt = at + durationMin * 60000;
      // Hai sân chạy song song: mỗi trận cách nhau 6–8 phút
      cursorMs += randInt(rng, 6, 8) * 60000;

      const seqNum = startSeq + i;
      out.push({
        id: 'demo_m' + String(seqNum).padStart(3, '0'),
        date: dayYmd,
        status: 'done',
        a: [a[0].id, a[1].id],
        b: [b[0].id, b[1].id],
        win: win,
        sa: sa,
        sb: sb,
        at: at,
        doneAt: doneAt
      });
    }

    return out;
  }

  /* ==========================================================================
   * HÀM CHÍNH: BPDemo.build({ lang, today, seed })
   * ========================================================================== */
  function build(opts) {
    const o = opts || {};
    const lang = pickLang(o.lang);
    const dict = T[lang];
    const todayStr = parseYmd(o.today) ? String(o.today).trim() : fallbackToday();
    const baseSeed = (typeof o.seed === 'number' && Number.isFinite(o.seed))
      ? (Math.trunc(o.seed) >>> 0)
      : DEFAULT_SEED;
    const rng = mulberry32(hashLangSeed(baseSeed, lang, todayStr));

    // 1. Tạo 14 VĐV (9 nam, 5 nữ, 12 người present: true hôm nay)
    const players = ROSTER_SPEC.map(function (spec, idx) {
      const num = String(idx + 1).padStart(2, '0');
      return {
        id: 'demo_p' + num,
        name: dict.names[idx],
        g: spec.g,
        tier: spec.tier,
        present: spec.present,
        presentDate: todayStr,
        wait: 0,
        lateOffset: 0,
        lastDone: 0
      };
    });

    // 2. Tạo 3 buổi trước (cách nhau 3–4 ngày tính từ today: -10, -7, -3) + buổi hôm nay (4 trận)
    const pastOffsets = [-10, -7, -3];
    const matches = [];
    let matchSeq = 1;

    for (let s = 0; s < pastOffsets.length; s++) {
      const sessionDay = shiftDays(todayStr, pastOffsets[s]);
      // Mỗi buổi trước chọn 11–13 VĐV đi đánh từ 14 thành viên
      const attendees = players.slice();
      shuffleInPlace(attendees, rng);
      const sessionPool = attendees.slice(0, randInt(rng, 11, 13));
      const count = randInt(rng, 10, 14);
      const list = generateSessionMatches(sessionDay, sessionPool, count, matchSeq, rng);
      matchSeq += list.length;
      for (let i = 0; i < list.length; i++) matches.push(list[i]);
    }

    // 4 trận hôm nay đã xong (chỉ chọn trong 12 người present: true hôm nay)
    const todayPresent = players.filter(function (p) { return p.present; });
    const todayMatches = generateSessionMatches(todayStr, todayPresent, 4, matchSeq, rng);
    for (let i = 0; i < todayMatches.length; i++) matches.push(todayMatches[i]);

    // 3. Cấu hình bill theo tiền tệ của ngôn ngữ
    const bill = {
      currency: dict.currency,
      billType: 'flat',
      flatFee: dict.flatFee,
      guestFee: dict.guestFee,
      paid: {}
    };

    return {
      clubName: dict.clubName,
      players: players,
      matches: matches,
      bill: bill
    };
  }

  return Object.freeze({
    T: T,
    build: build
  });
}));