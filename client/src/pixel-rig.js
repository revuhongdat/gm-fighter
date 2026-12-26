import { FighterState } from '/shared/constants.js?v=combat1';

/**
 * Bảng màu & kiểu dáng trang phục chuẩn của cả 12 nhân vật.
 * Đánh thường (đấm, đá, ngồi đánh dưới, nhảy đá) dùng cơ thể võ thuật tay không nhiều frame;
 * chỉ khi ra Skill 1 / Skill 2 mới rút đạo cụ văn phòng hoặc giơ ngón tay thối (Đạt)!
 */
const FIGHTER_LOOKS = {
  gam:   { skin: '#f1c29b', shirt: '#3a577f', shirt2: '#263b5a', collar: '#6485b0', pants: '#272c3c', shoe: '#2c3d5e', sole: '#f1f5f9', broad: 0, accent: '#f5c542', badge: 'flower' },
  thanh: { skin: '#f0be96', shirt: '#5b3926', shirt2: '#3f2618', collar: '#7d5239', pants: '#2d2c32', shoe: '#45352d', sole: '#f1f5f9', broad: 0, accent: '#ff7849' },
  dat:   { skin: '#ebb385', shirt: '#b6a072', shirt2: '#84714c', collar: '#d4bf92', pants: '#3a3c48', shoe: '#424856', sole: '#f1f5f9', broad: 2, accent: '#2ef4cc', polo: true },
  hoang: { skin: '#dea578', shirt: '#2b2f3a', shirt2: '#1a1d26', collar: '#434959', pants: '#282a34', shoe: '#262a32', sole: '#3484f5', broad: 3, accent: '#64a7ff' },
  trieu: { skin: '#eebc92', shirt: '#2e3a60', shirt2: '#1c2442', collar: '#455482', pants: '#7a7c86', shoe: '#282a32', sole: '#dce0e8', broad: 1, accent: '#ff637e' },
  thao:  { skin: '#f2c49e', shirt: '#b08ae0', shirt2: '#764ab0', collar: '#f8fafc', pants: '#383644', shoe: '#ece8f8', sole: '#925ae0', broad: 0, accent: '#c9a0ff' },
  uyen:  { skin: '#f4c6a4', shirt: '#f4a4c0', shirt2: '#d47498', collar: '#ffffff', pants: '#363844', shoe: '#f8fafc', sole: '#f472b6', broad: 0, accent: '#ff9bc9' },
  tham:  { skin: '#ecba90', shirt: '#76a8ee', shirt2: '#4874b8', collar: '#eef4ff', pants: '#2c345c', shoe: '#ebf2ff', sole: '#5a8ee4', broad: 0, accent: '#88cdff', stripe: true },
  linh:  { skin: '#f2c29a', shirt: '#c4c6d0', shirt2: '#8c8e9a', collar: '#e2e4ec', pants: '#303e70', shoe: '#f0f0f5', sole: '#dc3844', broad: 0, accent: '#ff746e' },
  an:    { skin: '#eebc92', shirt: '#48c630', shirt2: '#2c8c1c', collar: '#92f078', pants: '#3e424e', shoe: '#2a2e36', sole: '#70f052', broad: 1, accent: '#86ed76', hoodie: true },
  trung: { skin: '#e6ae82', shirt: '#2b3b52', shirt2: '#1a2536', collar: '#486082', pants: '#2c303a', shoe: '#232832', sole: '#f5c542', broad: 2, accent: '#ffe277', lanyard: true },
  thuy:  { skin: '#f0c098', shirt: '#d88c38', shirt2: '#a46220', collar: '#fdf2d8', pants: '#283048', shoe: '#f8fafc', sole: '#f59e0b', broad: 0, accent: '#ffbd59' },
};

// Giữ tọa độ tạo dáng cũ, vẽ mỗi chiều ở mật độ gấp đôi.
const SCALE = 2;
const W = 112 * SCALE;
const H = 112 * SCALE;
const MAX_CACHED_POSES = 144;
const OUTLINE_RGB = [18, 14, 28];

/**
 * Hệ thống tạo sprite cơ thể võ thuật Pixel Art 32-bit CPS-2 đa khớp trong bộ nhớ.
 * Mỗi pose được vẽ trên canvas 224×224, có viền mực riêng cho thân,
 * gắn đầu thật (head_idle.png / head_hurt.png), rồi lưu vào cache dùng lại khi render.
 */
export class PixelRig {
  constructor() {
    this.cache = new Map();
    this.work = document.createElement('canvas');
    this.work.width = W;
    this.work.height = H;
    this.wctx = this.work.getContext('2d', { willReadFrequently: true });
    this.wctx.imageSmoothingEnabled = false;
  }

  clearCache() {
    this.cache.clear();
  }

  /**
   * Trả về canvas 224×224 đã dựng sẵn cho (fighterId, state, stateTime, kdStage, nowSec).
   */
  getFrame(fighterId, f, headIdle, headHurt, nowSec) {
    const { poseKey, cfg } = this.selectPose(fighterId, f, nowSec);
    const cacheKey = `${fighterId}:${poseKey}:${headIdle ? 1 : 0}:${headHurt ? 1 : 0}`;
    const cached = this.cache.get(cacheKey);
    if (cached) {
      this.cache.delete(cacheKey);
      this.cache.set(cacheKey, cached);
      return cached;
    }

    const look = FIGHTER_LOOKS[fighterId] || FIGHTER_LOOKS.dat;
    const headImg = cfg.hurtHead ? (headHurt || headIdle) : (headIdle || headHurt);
    const canvas = this.bakePose(look, cfg, headImg);
    // Giới hạn bộ nhớ canvas khi đổi qua nhiều nhân vật trên điện thoại.
    if (this.cache.size >= MAX_CACHED_POSES) this.cache.delete(this.cache.keys().next().value);
    this.cache.set(cacheKey, canvas);
    return canvas;
  }

  selectPose(fighterId, f, nowSec) {
    const s = f.state;
    const t = f.stateTime || 0;
    const dur = f.stateDuration || 0.3;
    const p = Math.min(0.999, t / Math.max(0.05, dur));

    if (s === FighterState.IDLE) {
      const idx = Math.floor(nowSec * 6 + (f.slot === 'p1' ? 0 : 1.5)) % 4;
      const b = [0, 1, 2, 1][idx];
      return {
        poseKey: `IDLE_${idx}`,
        cfg: {
          hipX: 54, hipY: 74 + b, lean: 0.06, headTilt: -0.02,
          bLeg: [-11, 108, -7, 92], fLeg: [11, 108, 12, 91],
          bArm: [17, -14 - b, 24, -2], fArm: [11, -11 - b, 14, 1],
          fOpen: false,
        },
      };
    }

    if (s === FighterState.WALK) {
      const idx = Math.floor(Math.abs(f.x) / 17) % 6;
      const strides = [
        { bl: [-17, 108, -10, 91], fl: [16, 108, 14, 90], b: 0 },
        { bl: [-8, 104, -6, 89], fl: [8, 108, 10, 92], b: -1 },
        { bl: [6, 105, 8, 89], fl: [-6, 108, -4, 92], b: -2 },
        { bl: [16, 108, 14, 90], fl: [-16, 108, -10, 91], b: 0 },
        { bl: [8, 108, 10, 92], fl: [-8, 104, -6, 89], b: -1 },
        { bl: [-6, 108, -4, 92], fl: [6, 105, 8, 89], b: -2 },
      ][idx];
      return {
        poseKey: `WALK_${idx}`,
        cfg: {
          hipX: 54, hipY: 74 + strides.b, lean: 0.14, headTilt: -0.04,
          bLeg: strides.bl, fLeg: strides.fl,
          bArm: [15, -13, 21, -2], fArm: [9, -9, 13, 2],
        },
      };
    }

    if (s === FighterState.CROUCH) {
      return {
        poseKey: 'CROUCH',
        cfg: {
          hipX: 52, hipY: 88, lean: 0.24, headTilt: -0.1,
          bLeg: [-14, 108, -2, 92], fLeg: [14, 108, 22, 95],
          bArm: [14, -10, 21, -1], fArm: [8, -6, 16, 3],
        },
      };
    }

    if (s === FighterState.GUARD_HIGH) {
      return {
        poseKey: 'GUARD_HIGH',
        cfg: {
          hipX: 51, hipY: 76, lean: -0.08, headTilt: 0.05,
          bLeg: [-12, 108, -8, 92], fLeg: [11, 108, 12, 91],
          bArm: [14, -22, 16, -6], fArm: [11, -19, 15, -4],
        },
      };
    }

    if (s === FighterState.GUARD_LOW) {
      return {
        poseKey: 'GUARD_LOW',
        cfg: {
          hipX: 50, hipY: 89, lean: 0.12, headTilt: 0.02,
          bLeg: [-15, 108, -2, 93], fLeg: [13, 108, 22, 96],
          bArm: [13, -18, 16, -4], fArm: [11, -14, 15, -1],
        },
      };
    }

    if (s === FighterState.DASH) {
      return {
        poseKey: 'DASH',
        cfg: {
          hipX: 56, hipY: 79, lean: 0.42, headTilt: -0.18,
          bLeg: [-24, 107, -14, 92], fLeg: [16, 108, 18, 93],
          bArm: [-12, -2, -2, -8], fArm: [16, -12, 8, -4],
        },
      };
    }

    if (s === FighterState.JUMP) {
      const idx = t < 0.14 ? 0 : t < 0.42 ? 1 : 2;
      const jumps = [
        { bl: [-10, 104, -4, 88], fl: [10, 96, 16, 80], lean: 0.14 },
        { bl: [-12, 95, -2, 84], fl: [6, 91, 16, 80], lean: 0.2 },
        { bl: [-13, 108, -7, 92], fl: [12, 106, 16, 90], lean: 0.08 },
      ][idx];
      return {
        poseKey: `JUMP_${idx}`,
        cfg: {
          hipX: 54, hipY: 70, lean: jumps.lean, headTilt: -0.05,
          bLeg: jumps.bl, fLeg: jumps.fl,
          bArm: [16, -20, 8, -10], fArm: [11, -14, 4, -5],
        },
      };
    }

    // === ĐẤM TAY 3 NHỊP (Jab -> Cross -> Uppercut) ===
    if (s === FighterState.PUNCH_1) {
      const idx = p < 0.25 ? 0 : p < 0.72 ? 1 : 2;
      const arm = idx === 1 ? [34, -18, 18, -17] : [18, -15, 10, -11];
      return {
        poseKey: `P1_${idx}`,
        cfg: {
          hipX: idx === 1 ? 57 : 54, hipY: 75, lean: idx === 1 ? 0.2 : 0.08,
          bLeg: [-14, 108, -8, 92], fLeg: [14, 108, 14, 91],
          bArm: [15, -10, 10, -2], fArm: arm,
        },
      };
    }

    if (s === FighterState.PUNCH_2) {
      const idx = p < 0.24 ? 0 : p < 0.74 ? 1 : 2;
      return {
        poseKey: `P2_${idx}`,
        cfg: {
          hipX: idx === 1 ? 59 : 54, hipY: 75, lean: idx === 1 ? 0.28 : 0.08,
          bLeg: [-18, 108, -10, 92], fLeg: [15, 108, 16, 91],
          bArm: idx === 1 ? [37, -17, 20, -17] : [14, -15, 8, -10],
          fArm: idx === 1 ? [-8, -6, 0, -2] : [14, -12, 8, -4],
        },
      };
    }

    if (s === FighterState.PUNCH_3) {
      // Uppercut móc trời đánh hất tung ngã sàn
      const idx = p < 0.22 ? 0 : p < 0.56 ? 1 : p < 0.8 ? 2 : 3;
      const cfg = idx === 0
        ? { hipY: 84, lean: 0.22, fArm: [8, -2, 4, 6], bArm: [14, -14, 8, -6] }
        : idx === 1 || idx === 2
          ? { hipY: 70, lean: -0.08, fArm: [24, -46, 22, -26], bArm: [-8, -2, -2, 2] }
          : { hipY: 75, lean: 0.08, fArm: [14, -16, 12, -4], bArm: [16, -12, 10, -2] };
      return {
        poseKey: `P3_${idx}`,
        cfg: {
          hipX: idx === 1 || idx === 2 ? 57 : 54, headTilt: idx === 1 ? -0.14 : 0,
          bLeg: [-16, 108, -10, 92], fLeg: [16, 108, 18, 90],
          ...cfg,
        },
      };
    }

    if (s === FighterState.THROW) {
      // Vươn hai tay chộp, ôm nhấc qua vai rồi thu về
      const idx = p < 0.25 ? 0 : p < 0.65 ? 1 : 2;
      const cfg = idx === 0
        ? { hipX: 57, hipY: 78, lean: 0.3, headTilt: -0.06, fArm: [30, -12, 30, -12], bArm: [30, -2, 28, -4] }
        : idx === 1
          ? { hipX: 50, hipY: 72, lean: -0.26, headTilt: 0.14, fArm: [18, -38, 8, -34], bArm: [10, -40, -2, -32] }
          : { hipX: 54, hipY: 76, lean: 0.12, fArm: [14, -6, 12, 2], bArm: [16, -8, 14, 0] };
      return {
        poseKey: `THROW_${idx}`,
        cfg: { bLeg: [-18, 108, -12, 92], fLeg: [18, 108, 20, 90], ...cfg },
      };
    }

    // === ĐÁ CHÂN 2 NHỊP (Side Kick -> Roundhouse Kick) ===
    if (s === FighterState.KICK_1) {
      const idx = p < 0.24 ? 0 : p < 0.72 ? 1 : 2;
      const fLeg = idx === 0 ? [12, 88, 22, 74] : idx === 1 ? [40, 62, 22, 66] : [14, 102, 18, 86];
      return {
        poseKey: `K1_${idx}`,
        cfg: {
          hipX: 52, hipY: 74, lean: idx === 1 ? -0.22 : -0.05, headTilt: idx === 1 ? 0.1 : 0,
          bLeg: [-6, 108, -4, 91], fLeg,
          bArm: [14, -14, 10, -4], fArm: [-10, -8, -4, -14],
        },
      };
    }

    if (s === FighterState.KICK_2) {
      // Đá vòng cầu cao quét qua mặt
      const idx = p < 0.26 ? 0 : p < 0.72 ? 1 : 2;
      const fLeg = idx === 0 ? [8, 96, 20, 82] : idx === 1 ? [42, 46, 22, 60] : [14, 104, 16, 88];
      return {
        poseKey: `K2_${idx}`,
        cfg: {
          hipX: 51, hipY: 73, lean: idx === 1 ? -0.34 : -0.08, headTilt: idx === 1 ? 0.18 : 0,
          bLeg: [-4, 108, -4, 91], fLeg,
          bArm: [-12, -16, -6, -8], fArm: [12, -20, 6, -12],
        },
      };
    }

    // === ĐÁNH PHÍA DƯỚI (S+J Ngồi đấm, S+K Quét trụ ngã) ===
    if (s === FighterState.LOW_PUNCH) {
      const idx = p < 0.22 ? 0 : p < 0.72 ? 1 : 2;
      return {
        poseKey: `LP_${idx}`,
        cfg: {
          hipX: idx === 1 ? 57 : 52, hipY: 89, lean: idx === 1 ? 0.3 : 0.18, headTilt: -0.08,
          bLeg: [-14, 108, -2, 93], fLeg: [14, 108, 22, 96],
          bArm: [10, -10, 6, -2], fArm: idx === 1 ? [34, -8, 18, -6] : [14, -7, 8, -2],
        },
      };
    }

    if (s === FighterState.LOW_SWEEP) {
      // Chống 1 tay xuống sàn gạch, xoạc thẳng chân quét sát sàn!
      const idx = p < 0.24 ? 0 : p < 0.72 ? 1 : 2;
      return {
        poseKey: `SWEEP_${idx}`,
        cfg: {
          hipX: idx === 1 ? 56 : 51, hipY: 96, lean: idx === 1 ? -0.25 : 0.15, headTilt: 0.08,
          bLeg: [-12, 107, -14, 98],
          fLeg: idx === 1 ? [45, 106, 24, 102] : [20, 106, 18, 96],
          bArm: [-16, 10, -10, 2], // Chống tay xuống sàn
          fArm: [-2, -16, 4, -8],
        },
      };
    }

    // === NHẢY ĐÁNH & NHẢY ĐÁ CÁC KIỂU (W+J, W+K, W+Tới+K) ===
    if (s === FighterState.AIR_PUNCH) {
      return {
        poseKey: 'AIR_PUNCH',
        cfg: {
          hipX: 54, hipY: 70, lean: 0.35, headTilt: -0.1,
          bLeg: [-14, 92, -4, 82], fLeg: [4, 94, 16, 80],
          bArm: [-8, -14, -2, -4], fArm: [34, -2, 18, -8],
        },
      };
    }

    if (s === FighterState.AIR_KICK) {
      // Phi cước 45° kiểu Ryu/Liu Kang!
      return {
        poseKey: 'AIR_KICK',
        cfg: {
          hipX: 50, hipY: 70, lean: -0.32, headTilt: 0.14,
          bLeg: [-10, 88, 2, 82], fLeg: [42, 92, 22, 80],
          bArm: [-14, -18, -6, -8], fArm: [12, -20, 4, -12],
        },
      };
    }

    if (s === FighterState.AIR_ROUNDHOUSE) {
      // Nhảy đá xoay lốc xoáy Hurricane Kick trên không!
      const idx = Math.floor(t * 20) % 4;
      const flips = [
        { bl: [-26, 76, -12, 74], fl: [44, 72, 22, 74], lean: -0.12 },
        { bl: [18, 86, 10, 78], fl: [-18, 84, -10, 78], lean: 0.12 },
        { bl: [44, 72, 22, 74], fl: [-26, 76, -12, 74], lean: 0.08 },
        { bl: [-18, 84, -10, 78], fl: [18, 86, 10, 78], lean: -0.08 },
      ][idx];
      return {
        poseKey: `AIR_SPIN_${idx}`,
        cfg: {
          hipX: 54, hipY: 69, lean: flips.lean, headTilt: 0,
          bLeg: flips.bl, fLeg: flips.fl,
          bArm: [-18, -14, -8, -8], fArm: [18, -14, 8, -8],
        },
      };
    }

    // === RA SKILL 1 / SKILL 2 (Tổ hợp ↓→+J / ↓→+K) ===
    if (s === FighterState.SPECIAL_1 || s === FighterState.SPECIAL_2) {
      const idx = p < 0.2 ? 0 : p < 0.78 ? 1 : 2;
      const isFinger = fighterId === 'dat' && s === FighterState.SPECIAL_2 && idx === 1;
      return {
        poseKey: `SP_${s === FighterState.SPECIAL_1 ? 1 : 2}_${idx}_${isFinger ? 'F' : 'N'}`,
        cfg: {
          hipX: idx === 1 ? 58 : 52, hipY: 76, lean: idx === 1 ? 0.24 : -0.1, headTilt: -0.04,
          bLeg: [-16, 108, -10, 92], fLeg: [16, 108, 16, 91],
          bArm: idx === 1 ? [28, -18, 14, -14] : [-8, -16, -2, -8],
          fArm: idx === 1 ? [34, -14, 18, -13] : [-12, -12, -4, -6],
          middleFinger: isFinger,
          fOpen: idx === 1 && !isFinger,
        },
      };
    }

    if (s === FighterState.SUPER_START) {
      return {
        poseKey: 'SUPER',
        cfg: {
          hipX: 54, hipY: 75, lean: -0.08, headTilt: -0.1,
          bLeg: [-16, 108, -10, 92], fLeg: [16, 108, 16, 91],
          bArm: [24, -36, 16, -20], fArm: [-18, -32, -10, -18],
          fOpen: true,
        },
      };
    }

    // === DÍNH ĐÒN CAO (ngửa mặt giật ra sau) & DÍNH ĐÒN BỤNG (gập bụng chữ C) ===
    if (s === FighterState.HURT_HIGH) {
      return {
        poseKey: 'HURT_HIGH',
        cfg: {
          hipX: 48, hipY: 77, lean: -0.34, headTilt: -0.28, hurtHead: true,
          bLeg: [-18, 108, -10, 92], fLeg: [16, 101, 20, 88],
          bArm: [-14, -24, -8, -10], fArm: [12, -26, 6, -12],
        },
      };
    }

    if (s === FighterState.HURT_GUT) {
      return {
        poseKey: 'HURT_GUT',
        cfg: {
          hipX: 49, hipY: 82, lean: 0.42, headTilt: 0.24, hurtHead: true,
          bLeg: [-14, 108, -8, 94], fLeg: [12, 108, 16, 96],
          bArm: [8, -2, 12, 4], fArm: [6, 0, 10, 6],
        },
      };
    }

    // === NGÃ SÀN 4 GIAI ĐOẠN THẬT (LAUNCH -> BOUNCE -> LIE -> WAKEUP) ===
    if (s === FighterState.KNOCKDOWN || s === FighterState.DEFEAT) {
      const stage = f.kdStage || 'LIE';
      if (stage === 'LAUNCH') {
        return {
          poseKey: 'KD_LAUNCH',
          cfg: {
            wholeRotate: -0.95, hipX: 54, hipY: 66, lean: -0.2, hurtHead: true,
            bLeg: [-12, 102, -4, 86], fLeg: [16, 90, 18, 78],
            bArm: [-18, -28, -8, -16], fArm: [16, -24, 10, -10],
          },
        };
      }
      if (stage === 'BOUNCE') {
        return {
          poseKey: 'KD_BOUNCE',
          cfg: {
            wholeRotate: -1.42, hipX: 52, hipY: 84, lean: 0.08, hurtHead: true,
            bLeg: [-6, 106, 2, 92], fLeg: [12, 98, 18, 88],
            bArm: [-14, -20, -6, -8], fArm: [14, -18, 8, -8],
          },
        };
      }
      if (stage === 'WAKEUP') {
        return {
          poseKey: 'KD_WAKEUP',
          cfg: {
            hipX: 52, hipY: 91, lean: 0.45, headTilt: -0.14,
            bLeg: [-16, 108, -4, 96], fLeg: [12, 108, 18, 94],
            bArm: [20, 16, 16, 6], fArm: [6, -6, 10, 4],
          },
        };
      }
      // LIE / DEFEAT: Nằm thẳng ngang mặt sàn gạch
      return {
        poseKey: 'KD_LIE',
        cfg: {
          wholeRotate: -1.57, hipX: 54, hipY: 95, lean: 0, hurtHead: true,
          bLeg: [-6, 124, -4, 110], fLeg: [4, 126, 4, 112],
          bArm: [-14, -12, -8, -4], fArm: [14, -6, 10, 2],
        },
      };
    }

    return {
      poseKey: 'IDLE_0',
      cfg: {
        hipX: 54, hipY: 74, lean: 0.06,
        bLeg: [-11, 108, -7, 92], fLeg: [11, 108, 12, 91],
        bArm: [17, -14, 24, -2], fArm: [11, -11, 14, 1],
      },
    };
  }

  bakePose(look, cfg, headImg) {
    const out = document.createElement('canvas');
    out.width = W;
    out.height = H;
    const octx = out.getContext('2d');
    octx.imageSmoothingEnabled = true;
    octx.imageSmoothingQuality = 'high';

    const c = this.wctx;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, W, H);
    c.save();
    c.scale(SCALE, SCALE);

    if (cfg.wholeRotate) {
      c.translate(56, cfg.hipY);
      c.rotate(cfg.wholeRotate);
      c.translate(-56, -cfg.hipY);
    }

    const hx = cfg.hipX ?? 54;
    const hy = cfg.hipY ?? 74;
    const lean = cfg.lean ?? 0;
    const shX = Math.round(hx + Math.sin(lean) * 26);
    const shY = Math.round(hy - Math.cos(lean) * 26);
    const torsoW = 14 + (look.broad || 0);

    // Tiện ích vẽ đốt chi bằng viên nang pixel
    const drawLimb = (x0, y0, kx, ky, x1, y1, w, color) => {
      c.strokeStyle = color;
      c.lineWidth = w;
      c.lineCap = 'round';
      c.lineJoin = 'round';
      c.beginPath();
      c.moveTo(Math.round(x0), Math.round(y0));
      c.lineTo(Math.round(kx), Math.round(ky));
      c.lineTo(Math.round(x1), Math.round(y1));
      c.stroke();
    };

    const drawShoe = (fx, fy, dark) => {
      c.fillStyle = dark ? look.shirt2 : look.shoe;
      c.fillRect(Math.round(fx - 4), Math.round(fy - 4), 12, 6);
      c.fillStyle = look.sole;
      c.fillRect(Math.round(fx - 4), Math.round(fy + 1), 12, 2);
    };

    const drawHand = (px, py, isOpen, middleFinger) => {
      c.fillStyle = look.skin;
      const rx = Math.round(px);
      const ry = Math.round(py);
      if (middleFinger) {
        // Vẽ rõ bàn tay pixel giơ ngón giữa (của Đạt Skill 2!)
        c.fillRect(rx - 4, ry - 4, 10, 9);
        c.fillRect(rx - 1, ry - 15, 4, 12); // Ngón giữa dựng thẳng
        c.fillStyle = '#fff';
        c.fillRect(rx, ry - 14, 1, 8);
      } else if (isOpen) {
        c.fillRect(rx - 4, ry - 5, 9, 9);
      } else {
        c.fillRect(rx - 4, ry - 4, 8, 8);
      }
    };

    // 1. Chân sau (tối hơn nhẹ để tạo chiều sâu)
    const [blx, bly, bkx, bky] = cfg.bLeg;
    drawLimb(hx - 4, hy + 2, hx + bkx, bky, hx + blx, bly, 10, look.pants);
    drawShoe(hx + blx, bly, false);

    // 2. Tay sau
    const [bax, bay, bex, bey] = cfg.bArm;
    drawLimb(shX + 3, shY + 2, shX + bex, shY + bey, shX + bax, shY + bay, 7, look.shirt2);
    drawHand(shX + bax, shY + bay, false, false);

    // 3. Thân áo (cel-shaded 2 sắc độ)
    c.save();
    c.translate(hx, hy);
    c.rotate(lean);
    c.fillStyle = look.pants;
    c.fillRect(-Math.round(torsoW / 2), -3, torsoW, 8);
    c.fillStyle = '#1b1a22';
    c.fillRect(-Math.round(torsoW / 2), -4, torsoW, 3);
    c.fillStyle = look.shirt;
    c.fillRect(-Math.round(torsoW / 2), -28, torsoW, 25);
    c.fillStyle = look.shirt2;
    c.fillRect(-Math.round(torsoW / 2), -28, 4, 24);
    c.fillStyle = look.collar;
    c.fillRect(-4, -29, 8, 5);
    if (look.stripe) {
      c.fillStyle = '#eef4ff';
      c.fillRect(-4, -25, 2, 20);
      c.fillRect(1, -25, 2, 20);
    }
    if (look.lanyard) {
      c.fillStyle = '#f5c542';
      c.fillRect(-3, -27, 2, 16);
      c.fillRect(2, -27, 2, 16);
      c.fillRect(-1, -12, 4, 5);
    }
    if (look.badge === 'flower') {
      c.fillStyle = '#fef3c7';
      c.fillRect(2, -20, 3, 3);
    }
    c.restore();

    // 4. Chân trước
    const [flx, fly, fkx, fky] = cfg.fLeg;
    drawLimb(hx + 3, hy + 2, hx + fkx, fky, hx + flx, fly, 10, look.pants);
    drawShoe(hx + flx, fly, false);

    // 5. Tay trước
    const [fax, fay, fex, fey] = cfg.fArm;
    drawLimb(shX - 3, shY + 3, shX + fex, shY + fey, shX + fax, shY + fay, 8, look.shirt);
    drawHand(shX + fax, shY + fay, cfg.fOpen, cfg.middleFinger);

    c.restore();

    // 6. Giữ viền mực mảnh ở độ phân giải mới.
    const id = c.getImageData(0, 0, W, H);
    const d = id.data;
    const copy = new Uint8ClampedArray(d);
    for (let y = 1; y < H - 1; y += 1) {
      for (let x = 1; x < W - 1; x += 1) {
        const idx = (y * W + x) * 4;
        if (copy[idx + 3] < 80) {
          const n =
            copy[idx - 4 + 3] > 180 ||
            copy[idx + 4 + 3] > 180 ||
            copy[idx - W * 4 + 3] > 180 ||
            copy[idx + W * 4 + 3] > 180;
          if (n) {
            d[idx] = OUTLINE_RGB[0];
            d[idx + 1] = OUTLINE_RGB[1];
            d[idx + 2] = OUTLINE_RGB[2];
            d[idx + 3] = 235;
          }
        }
      }
    }
    octx.putImageData(id, 0, 0);

    // 7. Gắn đầu thật (head_idle.png / head_hurt.png) xoay theo góc cổ
    if (headImg) {
      octx.save();
      octx.scale(SCALE, SCALE);
      if (cfg.wholeRotate) {
        octx.translate(56, cfg.hipY);
        octx.rotate(cfg.wholeRotate);
        octx.translate(-56, -cfg.hipY);
      }
      const neckX = Math.round(shX + Math.sin(lean) * 3);
      const neckY = Math.round(shY - Math.cos(lean) * 3);
      octx.translate(neckX, neckY);
      octx.rotate((cfg.headTilt || 0) + lean * 0.35);
      // Vẽ trực tiếp từ ảnh đầu 96×96 để giữ chi tiết khuôn mặt.
      const scale = 0.42;
      const hw = Math.round(96 * scale);
      const hh = Math.round(96 * scale);
      octx.drawImage(headImg, -Math.round(48 * scale), -Math.round(80 * scale), hw, hh);
      octx.restore();
    }

    return out;
  }
}
