// Kích thước chuẩn màn hình logic 16:9 dùng chung cho server và client
export const STAGE_WIDTH = 1280;
export const STAGE_HEIGHT = 720;
export const FLOOR_Y = 640;
export const STAGE_LEFT = 90;
export const STAGE_RIGHT = 1190;

// Thông số luật thi đấu BO3
export const MAX_HP = 360;
export const COMEBACK_HP_RATIO = 0.30;
export const COMEBACK_DAMAGE_BONUS = 0.15;
export const PASSIVE_RAGE_PER_SECOND = 2.25;
export const MAX_RAGE = 100;
export const ROUND_TIME = 99;
export const ROUNDS_TO_WIN = 2;

// Mức khó của CPU. Máu và sát thương như người chơi, chỉ khác độ nhanh nhạy:
//   pauseChance / pauseTicks: xác suất mỗi tick đứng nghĩ, và thời gian đứng nghĩ
//   defend: tỉ lệ kịp thấy mỗi đòn hoặc viên đạn để đỡ, né
//   juggles: có đánh tiếp người đang bị hất tung hay không
//   combo / special: hệ số tần suất nối đòn và tung chiêu
export const CPU_LEVELS = {
  easy: { label: 'Dễ', pauseChance: 0.32, pauseTicks: 52, defend: 0.25, juggles: false, combo: 0.35, special: 0.4 },
  normal: { label: 'Vừa', pauseChance: 0.25, pauseTicks: 44, defend: 0.4, juggles: false, combo: 0.6, special: 0.6 },
  hard: { label: 'Khó', pauseChance: 0, pauseTicks: 0, defend: 1, juggles: true, combo: 1, special: 1 },
};
// Xác suất mỗi tick CPU chọn một hành động khi đủ điều kiện, trước khi nhân hệ số của từng mức.
export const CPU_TUNING = {
  guardString: 0.2,   // Đỡ chuỗi đấm, đá thường
  punish: 0.35,       // Đấm khi đối thủ hụt hoặc bị đỡ đòn nặng
  poke: 0.2,          // Đá giữ tầm khi đối thủ đang di chuyển hoặc ra đòn
  throwGuarding: 0.2, // Vật người đang đỡ
  throwNeutral: 0.03, // Vật bất ngờ
  closeIn: 0.3,       // Bước vào tầm vật khi đối thủ đang đỡ
};
export const DEFAULT_CPU_LEVEL = 'normal';

export function isCpuLevel(id) {
  return typeof id === 'string' && Object.hasOwn(CPU_LEVELS, id);
}

// Vòng lặp mô phỏng cố định 60Hz
export const TICK_RATE = 60;
export const DT = 1 / TICK_RATE;

// Thông số vật lý di chuyển
export const GRAVITY = 2400;
export const JUMP_VEL = -900;
export const WALK_SPEED = 360;
export const DASH_SPEED = 780;
export const PUSHBOX_HALF_WIDTH = 44;

// Luật combat. Hậu tố Ticks là số khung 1/60 giây.
export const COMBAT = {
  // Phần sát thương còn lại của đòn thứ 1, 2, 3... trong combo. Hết bảng thì giữ comboScaleMin.
  comboScale: [1, 1, 0.85, 0.7, 0.55, 0.45, 0.35],
  comboScaleMin: 0.3,
  maxLaunches: 2,     // Số lần hất tung tối đa trong một combo
  chainOnHit: 0.17,   // Giây sớm nhất để nối J-J-J và K-K khi đòn trước đã trúng
  hitstopTicks: { light: 5, heavy: 9, block: 3, ko: 24 },
  blockstunTicks: { light: 10, heavy: 12 }, // Bị giữ thế đỡ, không tính lúc khựng
  throw: {
    damage: 16,
    range: 125,
    startupTicks: 5,  // Khung đòn vật có hiệu lực
    duration: 0.45,
    knockback: 260,
    safeTicks: 6,     // Số khung chưa vật được đối thủ sau khi hết bị giữ thế đỡ
    inputTicks: 3,    // Đỡ và Đấm được bấm lệch nhau tối đa chừng này khung
    breakSpeed: 520,  // Vận tốc bật ra khi hai bên cùng vật
  },
};

// Trạng thái nhân vật (Võ thuật tay không + Đánh dưới + Nhảy đá các kiểu + 2 Skill + Ngã sàn 4 pha)
export const FighterState = {
  IDLE: 'IDLE',
  WALK: 'WALK',
  CROUCH: 'CROUCH',
  JUMP: 'JUMP',
  GUARD_HIGH: 'GUARD_HIGH',
  GUARD_LOW: 'GUARD_LOW',
  DASH: 'DASH',
  THROW: 'THROW',
  PUNCH_1: 'PUNCH_1',
  PUNCH_2: 'PUNCH_2',
  PUNCH_3: 'PUNCH_3',
  KICK_1: 'KICK_1',
  KICK_2: 'KICK_2',
  LOW_PUNCH: 'LOW_PUNCH',
  LOW_SWEEP: 'LOW_SWEEP',
  AIR_PUNCH: 'AIR_PUNCH',
  AIR_KICK: 'AIR_KICK',
  AIR_ROUNDHOUSE: 'AIR_ROUNDHOUSE',
  SPECIAL_1: 'SPECIAL_1',
  SPECIAL_2: 'SPECIAL_2',
  SUPER_START: 'SUPER_START',
  HURT_HIGH: 'HURT_HIGH',
  HURT_GUT: 'HURT_GUT',
  KNOCKDOWN: 'KNOCKDOWN',
  VICTORY: 'VICTORY',
  DEFEAT: 'DEFEAT',
};

// Pha của trận đấu
export const MatchPhase = {
  INTRO: 'INTRO',
  FIGHT: 'FIGHT',
  FINISH_CUTSCENE: 'FINISH_CUTSCENE',
  ROUND_OVER: 'ROUND_OVER',
  MATCH_OVER: 'MATCH_OVER',
};

// Input rỗng mặc định
export function emptyInput() {
  return {
    left: false,
    right: false,
    up: false,
    down: false,
    punch: false,
    kick: false,
    light: false,   // Alias cho J
    heavy: false,   // Alias cho K
    special: false, // Alias cũ cho U -> cũng chỉ ra đấm tay nếu không vuốt tổ hợp
    special1: false, // Nút chiêu cảm ứng, tách khỏi U và các đòn thường
    special2: false,
    throw: false,    // Nút Vật cảm ứng, thay cho Đỡ + Đấm
    guard: false,
  };
}
