/**
 * Cấu hình modular cho toàn bộ 12 nhân vật GYMO FIGHTER.
 *   - Đánh thường (J, K, S+J/K, W+J/K, W+Tới+K): Võ thuật tay không nhiều frame.
 *   - Skill 1 (↓→ + J hoặc ←→ + J): Chưởng / ném đạo cụ 1 (20 Nộ).
 *   - Skill 2 (↓→ + K hoặc ←→ + K): Chiêu đặc biệt / ném đồ 2 (25 Nộ).
 *   - Finish Him (I khi đầy 100 Nộ): Tuyệt chiêu điện ảnh.
 */
function buildFighter({
  id, name, role, title, color, prop, pet,
  playstyle, stats, special1, special2, finishHim, quotes,
}) {
  const artVersion = ['dat', 'tham', 'trieu'].includes(id) ? '-v2' : '';
  const folder = `/assets/fighters/${id}/`;
  const s1 = {
    inputLabel: '↓→ + J',
    rageCost: 20,
    damage: 10,
    trajectory: 'linear',
    burstCount: 1,
    burstInterval: 0,
    projectileSpeed: 720,
    projectileRadius: 24,
    knockback: 210,
    hitstun: 0.24,
    knockdown: false,
    sfx: 'send',
    ...special1,
  };
  const s2 = {
    inputLabel: '↓→ + K',
    rageCost: 25,
    damage: 16,
    trajectory: 'lob',
    burstCount: 1,
    burstInterval: 0,
    projectileSpeed: 490,
    projectileRadius: 26,
    knockback: 340,
    hitstun: 0.36,
    knockdown: true,
    sfx: 'slam',
    ...special2,
  };
  return {
    id,
    name,
    role,
    title,
    fullName: `${name} — ${title}`,
    accentColor: color,
    playstyle,
    assets: {
      portrait: `${folder}portrait${artVersion}.jpg`,
      headIdle: `${folder}head_idle${artVersion}.png`,
      headHurt: `${folder}head_hurt${artVersion}.png`,
      victory: `${folder}victory${artVersion}.png`,
    },
    stats: {
      speed: 375,
      reach: 160,
      punchDamage: 5.5,
      kickDamage: 9,
      lowPunchDamage: 4.5,
      sweepDamage: 11,
      airDamage: 8.5,
      airRoundhouseDamage: 11,
      superDamage: 40,
      ...stats,
    },
    moves: {
      melee: {
        punchName: 'Liên Hoàn Đấm Tay',
        kickName: 'Đá Tạt & Vòng Cầu',
        lowName: 'Ngồi Đấm / Quét Trụ',
        airName: 'Nhảy Phi Cước & Đá Xoay',
        propLabel: prop,
      },
      special: s1,
      special1: s1,
      special2: s2,
      finishHim: {
        cutsceneStyle: finishHim.cutsceneStyle || s1.projectileStyle,
        sfx: 'crash',
        ...finishHim,
      },
    },
    quotes: {
      intro: quotes.intro,
      win: quotes.win,
      special1: quotes.special1 || `${s1.name}!`,
      special2: quotes.special2 || `${s2.name}!`,
      hit: quotes.hit || ['Khoan đã!', 'Á đau!', 'Chưa xong đâu!'],
    },
    cameo: { label: pet },
  };
}

export const FIGHTERS = {
  gam: buildFighter({
    id: 'gam', name: 'Gấm', role: 'QA / Tester', title: 'Thánh Soi Bug Hệ Tâm Linh',
    color: '#f5c542', prop: 'Mõ gỗ & Hoa sen', pet: 'Mèo Áo Xanh',
    stats: { speed: 358, reach: 162, punchDamage: 5.7, kickDamage: 9.8, superDamage: 40 },
    special1: {
      name: 'Hoa Sen Bắt Bug', projectileStyle: 'lotus_bug', trajectory: 'linear',
      damage: 12, projectileSpeed: 650, projectileRadius: 27, knockdown: true, sfx: 'lotus_cast',
    },
    special2: {
      name: 'Phi Mõ Gỗ', projectileStyle: 'mallet_lob', trajectory: 'lob',
      damage: 15, projectileSpeed: 495, projectileRadius: 24, sfx: 'wood_block',
    },
    finishHim: {
      name: 'NAM MÔ A DI ĐÀ LẠT!', cutsceneStyle: 'buddha_palm',
      preQuote: 'Nam mô a di Đà Lạt...', impactLabel: '404 - HẾT NGHIỆP BUG', sfx: 'buddha_gong',
    },
    quotes: {
      intro: 'Nam mô a di Đà Lạt... nay fix bug hay tạo nghiệp?',
      win: 'Nam mô a di Đà Lạt! Độ xong 1 ca nặng nghiệp!',
      special1: 'Hoa sen bắt bug!',
      special2: 'Gõ mõ khai sáng!',
      hit: ['Ớ! Chưa reproduce!', 'Kính tôi!', 'Tạo nghiệp rồi đấy!'],
    },
  }),

  thanh: buildFighter({
    id: 'thanh', name: 'Thanh', role: 'Customer Support', title: 'Chiến Thần Trà Sữa Hai Mặt',
    color: '#ff7849', prop: 'Trà sữa trân châu', pet: 'Rái Cá Áo Nâu',
    stats: { speed: 405, reach: 161, punchDamage: 6.4, kickDamage: 10.4, superDamage: 42 },
    special1: {
      name: 'Đại Bác Trân Châu', projectileStyle: 'boba_gatling', trajectory: 'linear',
      damage: 5.2, burstCount: 3, burstInterval: 0.10, projectileSpeed: 720, projectileRadius: 14,
      knockback: 110, hitstun: 0.16, knockdown: false, sfx: 'boba_pop',
    },
    special2: {
      name: 'Quăng Ly Full Topping', projectileStyle: 'boba_cup_lob', trajectory: 'lob',
      damage: 16, projectileSpeed: 485, projectileRadius: 26, sfx: 'milk_wave',
    },
    finishHim: {
      name: 'TẮT MIC XẢ VAN (!@#$% BÍP!)', cutsceneStyle: 'mute_mic_rage',
      preQuote: 'Dạ vâng, em cảm ơn anh/chị ạ~', impactLabel: '!@#$% BÍP! BÍP!', sfx: 'censor_beep',
    },
    quotes: {
      intro: 'Đợi xíu, hút miếng trà sữa lấy sức đã!',
      win: 'Dạ cảm ơn quý khách... ra sau cánh gà thì !@#$% BÍP!',
      special1: 'Ăn trân châu nè!',
      special2: 'Đỡ ly đường đen này!',
      hit: ['Đổ trà sữa bây giờ!', 'Khoan anh/chị ơi!', 'Ơ kìa khách vip!'],
    },
  }),

  dat: buildFighter({
    id: 'dat', name: 'Đạt', role: 'Developer', title: 'Cao Thủ Fix Nóng',
    color: '#2ef4cc', prop: 'Chuột dây & Ngón tay thối', pet: 'Rái cá áo lông nâu',
    playstyle: 'Áp sát · Kéo vào tầm đấm',
    stats: { speed: 400, reach: 165, punchDamage: 6, kickDamage: 9.1, sweepDamage: 11, superDamage: 41 },
    special1: {
      name: 'Phi Chuột Dây', projectileStyle: 'wired_mouse', trajectory: 'whip',
      damage: 14, projectileSpeed: 940, projectileRadius: 22,
      startup: 0.10, duration: 0.39, counter: 'Cúi né chuột hoặc đứng đỡ',
      knockback: -300, hitstun: 0.34, knockdown: false, sfx: 'whip_mouse',
    },
    special2: {
      name: 'Ngón Tay Thối', projectileStyle: 'middle_finger', trajectory: 'linear',
      damage: 18, projectileSpeed: 760, projectileRadius: 27,
      startup: 0.22, duration: 0.65, counter: 'Cúi né hoặc đứng đỡ',
      knockback: 420, hitstun: 0.42, knockdown: true, sfx: 'taunt_finger',
    },
    finishHim: {
      name: 'DEPLOY CHIỀU THỨ SÁU!', cutsceneStyle: 'friday_deploy',
      preQuote: 'Sửa một dòng thôi, không sao đâu...', impactLabel: '500 · SERVER ERROR', sfx: 'crash',
    },
    quotes: {
      intro: 'Sửa một dòng thôi, không sao đâu...',
      win: 'Fix xong rồi nhé. Đừng hỏi vì sao!',
      special1: 'Phi chuột kéo về!',
      special2: 'Tặng nè !#@$!',
      hit: ['Bug đâu ra thế!', 'Chưa commit mà!', 'Đừng động vào prod!'],
    },
  }),

  trieu: buildFighter({
    id: 'trieu', name: 'Triều', role: 'Developer', title: 'Cao Thủ Chế Độ Ngủ',
    color: '#ff637e', prop: 'Tai nghe TWS & Tạ 20kg', pet: 'Capybara',
    stats: { speed: 376, reach: 163, punchDamage: 5.5, kickDamage: 9.5, superDamage: 40 },
    special1: {
      name: 'Phi Tai Nghe TWS', projectileStyle: 'tws_earbuds', trajectory: 'linear',
      damage: 7, burstCount: 2, burstInterval: 0.14, projectileSpeed: 790, projectileRadius: 19,
      knockback: 185, hitstun: 0.22, knockdown: false, sfx: 'send',
    },
    special2: {
      name: 'Quăng Tạ Phòng Gym', projectileStyle: 'dumbbell_lob', trajectory: 'lob',
      damage: 18, projectileSpeed: 460, projectileRadius: 28,
      knockback: 380, hitstun: 0.4, knockdown: true, sfx: 'dumbbell_clang',
    },
    finishHim: {
      name: 'SLEEP MODE TOÀN HỆ THỐNG!', cutsceneStyle: 'berry',
      preQuote: 'Cho xin năm phút nữa thôi!', impactLabel: 'SLEEP MODE', sfx: 'crash',
    },
    quotes: {
      intro: 'Cho xin năm phút nữa thôi!',
      win: 'Cuối cùng cũng được nghỉ!',
      special1: 'Ăn tai nghe TWS nè!',
      special2: 'Đỡ quả tạ 20kg!',
      hit: ['Đang ngủ mà!', 'Mất bass rồi!', 'Ơ sao nặng thế!'],
    },
  }),

  hoang: buildFighter({
    id: 'hoang', name: 'Hoàng', role: 'Developer', title: 'Cao Thủ Ứng Dụng',
    color: '#64a7ff', prop: 'Bàn phím cơ & Ấm nước', pet: 'Mèo Đen',
    playstyle: 'Giữ tầm giữa · Đẩy lùi và chặn đường vào',
    stats: { speed: 383, reach: 163, punchDamage: 6.1, kickDamage: 10, superDamage: 40 },
    special1: {
      name: 'Phi Bàn Phím Cơ', projectileStyle: 'keyboard_throw', trajectory: 'linear',
      damage: 15, projectileSpeed: 880, projectileRadius: 25,
      startup: 0.067, duration: 0.37, counter: 'Cúi né bàn phím rồi áp sát',
      knockback: 370, hitstun: 0.28, knockdown: false, sfx: 'click',
    },
    special2: {
      name: 'Ném Ấm Nước Sôi', projectileStyle: 'kettle_throw', trajectory: 'lob',
      damage: 18, projectileSpeed: 485, projectileRadius: 33,
      startup: 0.13, duration: 0.47, counter: 'Đứng đỡ hoặc tránh điểm rơi',
      knockback: 360, hitstun: 0.38, knockdown: true, sfx: 'kettle_steam',
    },
    finishHim: {
      name: 'CẬP NHẬT BẮT BUỘC!', cutsceneStyle: 'phone',
      preQuote: 'Đã thử tắt đi bật lại chưa?', impactLabel: 'UPDATE 100%', sfx: 'crash',
    },
    quotes: {
      intro: 'Đã thử tắt đi bật lại chưa?',
      win: 'Bản mới chạy mượt rồi!',
      special1: 'Phi bàn phím nè!',
      special2: 'Coi chừng nước sôi!',
      hit: ['Rơi keycap rồi!', 'Nóng quá!', 'Đang build mà!'],
    },
  }),

  thao: buildFighter({
    id: 'thao', name: 'Thảo', role: 'Customer Support', title: 'Giọng Ca Tổng Đài',
    color: '#c9a0ff', prop: 'Loa cầm tay', pet: 'Thỏ Trắng',
    stats: { speed: 368, reach: 161, punchDamage: 6.2, kickDamage: 10 },
    special1: {
      name: 'Sóng Tổng Đài', projectileStyle: 'sound_wave', trajectory: 'linear',
      damage: 12, projectileSpeed: 700, projectileRadius: 27, knockdown: true, sfx: 'send',
    },
    special2: {
      name: 'Hú Mic Quét Sàn', projectileStyle: 'mic_feedback_low', trajectory: 'low',
      damage: 15, projectileSpeed: 640, projectileRadius: 24, sfx: 'censor_beep',
    },
    finishHim: {
      name: 'CẢ VĂN PHÒNG CÙNG NGHE!', cutsceneStyle: 'sound_wave',
      preQuote: 'Một, hai, ba... nghe rõ chưa ạ?', impactLabel: 'MAX VOLUME', sfx: 'crash',
    },
    quotes: {
      intro: 'Một, hai, ba... nghe rõ chưa ạ?',
      win: 'Âm thanh rõ rồi nhé!',
      special1: 'Alo nghe rõ không!',
      special2: 'Hú mic dưới chân!',
    },
  }),

  uyen: buildFighter({
    id: 'uyen', name: 'Uyên', role: 'Customer Support', title: 'Bậc Thầy Trả Lời Nhanh',
    color: '#ff9bc9', prop: 'Điện thoại hồng', pet: 'Corgi',
    stats: { speed: 404, reach: 161, punchDamage: 6.6, kickDamage: 10 },
    special1: {
      name: 'Tin Nhắn Liên Hoàn', projectileStyle: 'chat', trajectory: 'linear',
      damage: 5.2, burstCount: 3, burstInterval: 0.1, projectileSpeed: 820, projectileRadius: 18,
      knockback: 140, hitstun: 0.19, knockdown: false, sfx: 'send',
    },
    special2: {
      name: 'Ném Điện Thoại Hồng', projectileStyle: 'pink_phone_lob', trajectory: 'lob',
      damage: 15, projectileSpeed: 495, projectileRadius: 24, sfx: 'slam',
    },
    finishHim: {
      name: 'HỘP THƯ KHÔNG NGỦ!', cutsceneStyle: 'chat',
      preQuote: 'Em đã nhận được yêu cầu rồi ạ!', impactLabel: '99+ TIN NHẮN', sfx: 'crash',
    },
    quotes: {
      intro: 'Em đã nhận được yêu cầu rồi ạ!',
      win: 'Tất cả tin nhắn đều đã trả lời!',
      special1: 'Ting ting ting!',
      special2: 'Nhận cuộc gọi này!',
    },
  }),

  tham: buildFighter({
    id: 'tham', name: 'Thắm', role: 'BA', title: 'Kiến Trúc Sư Quy Trình',
    color: '#88cdff', prop: 'Bảng kẹp spec', pet: 'Rái Cá Sơ Mi Sọc',
    stats: { speed: 366, reach: 162, punchDamage: 5.7, kickDamage: 9.8 },
    special1: {
      name: 'Sơ Đồ Phân Nhánh', projectileStyle: 'flow', trajectory: 'linear',
      damage: 7, burstCount: 2, burstInterval: 0.19, projectileSpeed: 695, projectileRadius: 22,
      knockback: 190, hitstun: 0.22, knockdown: false, sfx: 'send',
    },
    special2: {
      name: 'Phi Bảng Kẹp Spec', projectileStyle: 'clipboard_low', trajectory: 'low',
      damage: 15, projectileSpeed: 660, projectileRadius: 24, sfx: 'slam',
    },
    finishHim: {
      name: 'CHỐT YÊU CẦU LẦN CUỐI!', cutsceneStyle: 'flow',
      preQuote: 'Mình thống nhất lại luồng nhé!', impactLabel: 'ĐÃ DUYỆT', sfx: 'crash',
    },
    quotes: {
      intro: 'Mình thống nhất lại luồng nhé!',
      win: 'Đã đủ tiêu chí nghiệm thu!',
      special1: 'Theo đúng diagram!',
      special2: 'Bổ sung spec nè!',
    },
  }),

  linh: buildFighter({
    id: 'linh', name: 'Linh', role: 'Designer', title: 'Phù Thuỷ Bảng Màu',
    color: '#ff746e', prop: 'Pen Tool & Bảng màu', pet: 'Mèo Tam Thể',
    playstyle: 'Đổi nhịp · Ra chiêu nhanh, ép đối thủ di chuyển',
    stats: { speed: 420, reach: 163, punchDamage: 6, kickDamage: 9.6, airDamage: 9.5, airRoundhouseDamage: 12 },
    special1: {
      // Một nét bút nhanh để ép từ xa. Đối thủ vẫn có thể cúi né hoặc đỡ.
      name: 'Pen Tool', projectileStyle: 'pen_tool', trajectory: 'linear',
      damage: 15, projectileSpeed: 1020, projectileRadius: 21,
      startup: 0.05, duration: 0.26, counter: 'Cúi né tia hoặc đứng đỡ',
      knockback: 215, hitstun: 0.24, knockdown: false, sfx: 'send',
    },
    special2: {
      // Bão Màu rơi từ trên xuống và quật ngã, cần nhắm theo đường cong.
      name: 'Bão Màu', projectileStyle: 'color_storm', trajectory: 'lob',
      damage: 18, projectileSpeed: 475, projectileRadius: 40,
      startup: 0.17, duration: 0.46, counter: 'Đứng đỡ hoặc chạy qua dưới cung bay', sfx: 'slam',
    },
    finishHim: {
      name: 'FINAL CỦA FINAL!', cutsceneStyle: 'brush',
      preQuote: 'Cho mình xin thêm chút màu nhé!', impactLabel: 'FINAL_FINAL_02', sfx: 'crash',
    },
    quotes: {
      intro: 'Cho mình xin thêm chút màu nhé!',
      win: 'Đẹp rồi, xuất file thôi!',
      special1: 'Kéo nét chuẩn nào!',
      special2: 'Bão Màu!',
    },
  }),

  an: buildFighter({
    id: 'an', name: 'An', role: 'Developer', title: 'Bậc Thầy Đóng Gói',
    color: '#86ed76', prop: 'Laptop bạc', pet: 'Ếch Xanh',
    stats: { speed: 356, reach: 162, punchDamage: 6, kickDamage: 9.5 },
    special1: {
      name: 'Khối Dữ Liệu', projectileStyle: 'cube', trajectory: 'linear',
      damage: 12, projectileSpeed: 660, projectileRadius: 27, knockdown: true, sfx: 'send',
    },
    special2: {
      name: 'Phi Laptop Xoay', projectileStyle: 'laptop_spin', trajectory: 'low',
      damage: 15, projectileSpeed: 650, projectileRadius: 25, sfx: 'slam',
    },
    finishHim: {
      name: 'BUILD MỘT LẦN LÀ XONG!', cutsceneStyle: 'cube',
      preQuote: 'Build xong là vào trận!', impactLabel: 'BUILD SUCCESS', sfx: 'crash',
    },
    quotes: {
      intro: 'Build xong là vào trận!',
      win: 'Chạy được trên mọi máy!',
      special1: 'Đóng container!',
      special2: 'Gập máy phi luôn!',
    },
  }),

  trung: buildFighter({
    id: 'trung', name: 'Trung', role: 'PM', title: 'Người Giữ Tiến Độ',
    color: '#ffe277', prop: 'Cúp pha lê', pet: 'Cú Mèo',
    stats: { speed: 354, reach: 164, punchDamage: 5.8, kickDamage: 9.2 },
    special1: {
      name: 'Đồng Hồ Hạn Chót', projectileStyle: 'crystal', trajectory: 'linear',
      damage: 12, projectileSpeed: 710, projectileRadius: 27, knockdown: true, sfx: 'send',
    },
    special2: {
      name: 'Giáng Cúp Pha Lê', projectileStyle: 'trophy_lob', trajectory: 'lob',
      damage: 16, projectileSpeed: 485, projectileRadius: 27, sfx: 'slam',
    },
    finishHim: {
      name: 'HỌP KHẨN TOÀN ĐỘI!', cutsceneStyle: 'crystal',
      preQuote: 'Mọi người còn vướng gì không?', impactLabel: 'DEADLINE 17:00', sfx: 'crash',
    },
    quotes: {
      intro: 'Mọi người còn vướng gì không?',
      win: 'Cảm ơn cả đội, đúng tiến độ!',
      special1: 'Tới deadline rồi!',
      special2: 'Cúp tiến độ đây!',
    },
  }),

  thuy: buildFighter({
    id: 'thuy', name: 'Thuỷ', role: 'Kế toán', title: 'Cao Thủ Cân Sổ',
    color: '#ffbd59', prop: 'Máy tính cầm tay', pet: 'Heo Đất',
    stats: { speed: 386, reach: 161, punchDamage: 6.4, kickDamage: 10.2 },
    special1: {
      name: 'Xu Vàng Liên Hoàn', projectileStyle: 'coin', trajectory: 'linear',
      damage: 5.2, burstCount: 3, burstInterval: 0.12, projectileSpeed: 760, projectileRadius: 18,
      knockback: 145, hitstun: 0.19, knockdown: false, sfx: 'send',
    },
    special2: {
      name: 'Ném Máy Tính Kế Toán', projectileStyle: 'calculator_lob', trajectory: 'lob',
      damage: 16, projectileSpeed: 495, projectileRadius: 25, sfx: 'click',
    },
    finishHim: {
      name: 'QUYẾT TOÁN CUỐI NĂM!', cutsceneStyle: 'coin',
      preQuote: 'Cho mình xin hoá đơn nhé!', impactLabel: 'SỔ ĐÃ CÂN', sfx: 'crash',
    },
    quotes: {
      intro: 'Cho mình xin hoá đơn nhé!',
      win: 'Khớp tới đồng cuối cùng!',
      special1: 'Cộng dồn tiền lãi!',
      special2: 'Thiếu hoá đơn rồi!',
    },
  }),
};

export const FIGHTER_LIST = Object.values(FIGHTERS);

export function getFighterConfig(id) {
  return Object.hasOwn(FIGHTERS, id) ? FIGHTERS[id] : FIGHTERS.gam;
}
