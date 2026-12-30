import { COMEBACK_DAMAGE_BONUS, FLOOR_Y, MAX_HP, MAX_RAGE, MatchPhase, STAGE_HEIGHT, STAGE_WIDTH, FighterState } from '/shared/constants.js?v=art2';
import { FIGHTER_LIST, getFighterConfig } from '/shared/fighters.js?v=art2';
import { STAGES } from '/shared/stages.js?v=art2';
import { drawOfficeProjectile, drawOfficeSuper } from './office-effects.js?v=pixelfx9';
import { drawSkillLayer, skillEffectByStyle, skillEffectFiles, signatureImpactByStyle } from './skill-fx.js?v=pixelfx9';
import { PixelRig } from './pixel-rig.js?v=art2';

// Tọa độ pivot tính từ điểm va chạm, cùng kích thước ô với các PNG đã xuất.
const IMPACT_ATLASES = {
  hit_spark: { file: 'hit-spark', w: 136, h: 80, frames: 9, x: 44, y: 44, scale: 1.1 },
  heavy_spark: { file: 'crit-hit', w: 216, h: 136, frames: 12, x: 84, y: 80, scale: 0.95 },
  block_spark: { file: 'shield-block', w: 148, h: 104, frames: 12, x: 57, y: 44, scale: 0.95, reverse: true },
  floor_dust: { file: 'ground-slam', w: 288, h: 208, frames: 15, x: 144, y: 164, scale: 0.85 },
};

const CALLOUT_COLORS = { 'LOW BREAK!': '#38bdf8' };

export class GameRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: false });
    this.images = { stage: null, fighters: {} };
    this.stageId = null;
    this.loads = new Map();
    this.impactAtlases = new Map();
    this.skillAtlases = new Map();
    this.rig = new PixelRig();
    this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Cỡ chữ theo kích thước hiển thị của sàn đấu, không đọc layout ở mỗi khung hình.
    new ResizeObserver(([entry]) => {
      this.compact = entry.contentRect.width < 800;
    }).observe(canvas);
  }

  async loadAssets(ids = [], stageId = STAGES[0].id) {
    const targetIds = ids && ids.length > 0 ? ids : FIGHTER_LIST.map((f) => f.id);
    const load = (src) => {
      if (!this.loads.has(src)) {
        const image = new Image();
        image.src = src;
        const ready = image.decode().then(() => image).catch(() => {
          this.loads.delete(src);
          return null;
        });
        this.loads.set(src, ready);
      }
      return this.loads.get(src);
    };

    if (stageId !== this.stageId) {
      this.stageId = stageId;
      this.images.stage = null;
    }
    if (!ids.length) for (const { image } of STAGES) load(image); // Mở game: tải sẵn mọi sàn
    const stageImage = (STAGES.find((s) => s.id === stageId) || STAGES[0]).image;
    const stage = load(stageImage).then((img) => { if (this.stageId === stageId) this.images.stage = img; });
    const tasks = [...new Set(targetIds)].filter((id) => !this.images.fighters[id]).map(async (id) => {
      const entries = Object.entries(getFighterConfig(id).assets);
      const sprites = await Promise.all(entries.map(async ([name, url]) => [name, await load(url)]));
      this.images.fighters[id] = Object.fromEntries(sprites);
    });
    const effects = Object.entries(IMPACT_ATLASES).map(async ([kind, atlas]) => {
      const image = await load(`/assets/vfx/pixelfx/${atlas.file}.png`);
      if (image) this.impactAtlases.set(kind, image);
    });
    const skills = skillEffectFiles.map(async name => {
      const image = await load(`/assets/vfx/pixelfx/${name}.png`);
      if (image) this.skillAtlases.set(name, image);
    });
    await Promise.all([stage, ...tasks, ...effects, ...skills]);
  }

  render(state, playerNames = { p1: 'P1', p2: 'P2' }, nowSec = 0) {
    if (!state) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'medium';

    ctx.save();
    if (!this.reduceMotion && state.shakeTimer > 0 && state.shakeIntensity > 0) {
      const amplitude = Math.min(9, state.shakeIntensity * 0.63) * Math.min(1, state.shakeTimer * 8);
      ctx.fillStyle = '#0b1018';
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
      ctx.translate(Math.round(Math.sin(state.shakeTimer * 115) * amplitude), Math.round(Math.sin(state.shakeTimer * 89) * amplitude * 0.64));
    }

    if (this.images.stage) {
      ctx.drawImage(this.images.stage, 0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    ctx.fillStyle = 'rgba(0, 0, 0, 0.08)';
    ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);

    if (state.phase === MatchPhase.FINISH_CUTSCENE && state.cutscene) {
      ctx.fillStyle = 'rgba(6, 8, 16, 0.72)';
      ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
    }

    const p1 = state.fighters.p1;
    const p2 = state.fighters.p2;
    const isMirror = p1.fighterId === p2.fighterId;
    const order =
      state.phase === MatchPhase.FINISH_CUTSCENE && state.cutscene?.attackerSlot === 'p1'
        ? [p2, p1]
        : [p1, p2];

    for (const f of order) {
      this.drawFighter(ctx, f, isMirror, state.phase, nowSec);
    }

    for (const ef of state.effects) if (ef.kind === 'dat_palm_launch') this.drawEffect(ctx, ef);
    for (const proj of state.projectiles) this.drawProjectile(ctx, proj, nowSec);
    for (const ef of state.effects) if (ef.kind !== 'dat_palm_launch') this.drawEffect(ctx, ef);

    if (state.phase === MatchPhase.FINISH_CUTSCENE && state.cutscene) {
      this.drawCutscene(ctx, state.cutscene, nowSec);
    }

    if (state.phase !== MatchPhase.MATCH_OVER && state.phase !== MatchPhase.FINISH_CUTSCENE) {
      for (const f of [p1, p2]) {
        if (f.quoteText) {
          let quoteOffset = f.state === FighterState.CROUCH || f.state === FighterState.GUARD_LOW ? 215 : 285;
          if (this.compact) quoteOffset += 16;
          // Hai người đứng gần thì xếp chồng, để câu mở và câu đáp không đè nhau.
          if (f === p2 && p1.quoteText && Math.abs(p1.x - p2.x) < (this.compact ? 460 : 300)) {
            quoteOffset += this.compact ? 54 : 44;
          }
          this.drawSpeechBubble(ctx, f.x, f.y - quoteOffset, f.quoteText);
        }
      }
    }

    if (state.phase === MatchPhase.MATCH_OVER && state.winnerSlot) {
      this.drawVictoryStage(ctx, state.fighters[state.winnerSlot], nowSec);
    }

    ctx.restore();
    this.drawHUD(ctx, state, playerNames, nowSec);
    if (state.bannerText && state.phase !== MatchPhase.MATCH_OVER) {
      this.drawBanner(ctx, state.bannerText, nowSec);
    }
    ctx.restore();
  }

  drawFighter(ctx, f, isMirror, phase, nowSec) {
    const set = this.images.fighters[f.fighterId] || {};
    const cfg = getFighterConfig(f.fighterId);
    const frameCanvas = this.rig.getFrame(f.fighterId, f, set.headIdle, set.headHurt, nowSec);
    const isLying =
      (f.state === FighterState.KNOCKDOWN && f.kdStage === 'LIE') ||
      f.state === FighterState.DEFEAT;

    // Bóng oval dưới chân nhân vật (dài hơn khi nằm sàn)
    const heightOffFloor = Math.max(0, FLOOR_Y - f.y);
    const shadowScale = Math.max(0.45, 1 - heightOffFloor / 360);
    const rx = isLying ? 102 : 62;
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(f.x, FLOOR_Y - 4, rx * shadowScale, 14 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    const slotColor = f.slot === 'p1' ? '#ef4444' : '#3b82f6';
    ctx.strokeStyle = isMirror ? slotColor : `${slotColor}99`;
    ctx.lineWidth = isMirror ? 4 : 2;
    ctx.beginPath();
    ctx.ellipse(f.x, FLOOR_Y - 4, rx + 4, 16, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Dư ảnh khi lướt Dash
    for (const ghost of f.afterImages || []) {
      ctx.save();
      ctx.globalAlpha = Math.max(0.08, ghost.life * 2.2);
      ctx.translate(ghost.x, ghost.y);
      ctx.scale(ghost.facing, 1);
      ctx.drawImage(frameCanvas, -140, -270, 280, 280);
      ctx.restore();
    }

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.facing, 1);

    if (f.hitFlash > 0 && !this.reduceMotion) {
      ctx.globalAlpha = 0.72 + 0.28 * Math.cos(f.hitFlash * 56);
    }

    // Giữ nguyên kích thước nhân vật trong sàn đấu khi nâng độ phân giải sprite.
    ctx.drawImage(frameCanvas, -140, -270, 280, 280);
    ctx.globalAlpha = 1;

    // Vòng sáng co về tay báo thời điểm phóng chiêu, dùng cùng stateTime trên cả TV.
    const move = f.state === FighterState.SPECIAL_1 ? cfg.moves.special1
      : f.state === FighterState.SPECIAL_2 ? cfg.moves.special2 : null;
    if (move?.startup && f.stateTime < move.startup) {
      const progress = f.stateTime / move.startup;
      const x = 78;
      const y = -135;
      const radius = 32 - 20 * progress;
      if (!this.reduceMotion) drawSkillLayer(ctx, this.skillAtlases, 'spell-charge', progress, 0.7, x, y);
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = cfg.accentColor;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#fff5cf';
      ctx.beginPath();
      ctx.arc(x, y, 4 + 5 * progress, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vệt quyền cước chi tiết theo từng đòn đánh
    this.drawMeleeTrail(ctx, f, cfg, nowSec);

    // Khiên đỡ cao / đỡ thấp
    if (f.state === FighterState.GUARD_HIGH || f.state === FighterState.GUARD_LOW) {
      const low = f.state === FighterState.GUARD_LOW;
      const sy = low ? -78 : -132;
      const sr = low ? 52 : 70;
      ctx.save();
      ctx.strokeStyle = low ? '#38bdf8' : cfg.accentColor;
      ctx.fillStyle = low ? 'rgba(56,189,248,0.22)' : `${cfg.accentColor}33`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(40, sy, sr, -Math.PI * 0.45, Math.PI * 0.45);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(36, sy, 20, sr, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.restore();

    // 3 ngôi sao choáng pixel xoay vòng trên đầu khi nằm sàn
    if (isLying) {
      ctx.save();
      const sx = f.x - f.facing * 72;
      const sy = FLOOR_Y - 56;
      for (let i = 0; i < 3; i += 1) {
        const a = nowSec * 5 + i * (Math.PI * 2 / 3);
        const px = sx + Math.cos(a) * 28;
        const py = sy + Math.sin(a) * 10;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 2;
        ctx.fillRect(px - 5, py - 5, 10, 10);
        ctx.strokeRect(px - 5, py - 5, 10, 10);
      }
      ctx.restore();
    }

    // Nhãn P1/P2 nhỏ trên đầu
    if (phase !== MatchPhase.MATCH_OVER && !f.quoteText && phase !== MatchPhase.FINISH_CUTSCENE && !isLying) {
      const tagY = f.state === FighterState.CROUCH || f.state === FighterState.GUARD_LOW ? 196 : 256;
      ctx.save();
      ctx.font = this.compact ? '700 26px Silkscreen, monospace' : '700 14px Silkscreen, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = slotColor;
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 4;
      ctx.strokeText(f.slot.toUpperCase(), f.x, f.y - tagY);
      ctx.fillText(f.slot.toUpperCase(), f.x, f.y - tagY);
      ctx.restore();
    }
  }

  drawMeleeTrail(ctx, f, cfg, nowSec) {
    const s = f.state;
    const p = Math.min(1, f.stateTime / Math.max(0.05, f.stateDuration || 0.3));
    if (p > 0.78) return;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (0.78 - p) * 3.2);
    ctx.lineCap = 'square';

    if (s === FighterState.PUNCH_1 || s === FighterState.PUNCH_2) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(45, -135);
      ctx.lineTo(132, -138);
      ctx.stroke();
    } else if (s === FighterState.PUNCH_3) {
      // Vệt đấm móc Uppercut dựng đứng lên trời
      ctx.strokeStyle = cfg.accentColor;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(46, -130, 82, 0.5, -1.35, true);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (s === FighterState.KICK_1 || s === FighterState.KICK_2) {
      ctx.strokeStyle = cfg.accentColor;
      ctx.lineWidth = s === FighterState.KICK_2 ? 14 : 10;
      ctx.beginPath();
      ctx.arc(38, s === FighterState.KICK_2 ? -128 : -106, s === FighterState.KICK_2 ? 102 : 84, 0.45, -0.95, true);
      ctx.stroke();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (s === FighterState.LOW_PUNCH) {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.moveTo(35, -72);
      ctx.lineTo(118, -70);
      ctx.stroke();
    } else if (s === FighterState.LOW_SWEEP) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(40, -18, 92, 0.15, -0.7, true);
      ctx.stroke();
    } else if (s === FighterState.AIR_KICK) {
      // Vệt phi cước 45° chéo xuống
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.moveTo(28, -110);
      ctx.lineTo(128, -42);
      ctx.stroke();
    } else if (s === FighterState.AIR_ROUNDHOUSE) {
      // Vòng gió lốc xoáy quanh chân khi nhảy đá xoay!
      ctx.strokeStyle = cfg.accentColor;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.ellipse(0, -82, 118, 28, Math.sin(nowSec * 18) * 0.12, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, -82, 92, 20, -Math.sin(nowSec * 18) * 0.12, 0, Math.PI * 1.4);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawProjectile(ctx, p, nowSec) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.facing, 1);
    const layer = skillEffectByStyle[p.style];
    if (layer && !this.reduceMotion) {
      const scale = Math.max(0.48, Math.min(0.95, p.radius / 34));
      drawSkillLayer(ctx, this.skillAtlases, layer, (nowSec * 2 + p.id * 0.17) % 1, scale);
    }

    if (p.style === 'lotus_bug') {
      // Cánh quay quanh lõi đạn, không để lại các đốm trông như đạn phụ.
      const r = p.radius;
      ctx.save();
      if (!this.reduceMotion) ctx.rotate(nowSec * 4 + p.id * 0.29);
      ctx.lineWidth = 2.5;
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#68252c';
      for (let i = 0; i < 8; i += 1) {
        ctx.rotate(Math.PI / 4);
        ctx.fillStyle = i % 2 ? '#f78f9e' : '#ffb4bb';
        ctx.beginPath();
        ctx.moveTo(r * 0.40, 0);
        ctx.quadraticCurveTo(r * 0.76, -r * 0.46, r * 1.15, 0);
        ctx.quadraticCurveTo(r * 0.76, r * 0.46, r * 0.40, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
      ctx.fillStyle = '#dc2626';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 13px Silkscreen, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fff';
      ctx.fillText('BUG', 0, 4);
    } else if (p.style === 'boba_gatling') {
      // Mỗi viên có vệt riêng, ngắn hơn khoảng cách giữa các viên và nằm sau lõi.
      const tail = p.radius * 2.9;
      const glow = ctx.createLinearGradient(-tail, 0, -p.radius * 0.45, 0);
      glow.addColorStop(0, '#f59e0b00');
      glow.addColorStop(1, '#ffca75e0');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.moveTo(-tail, 0);
      ctx.lineTo(-p.radius * 0.48, -p.radius * 0.41);
      ctx.lineTo(-p.radius * 0.48, p.radius * 0.41);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#29170a';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(-4, -5, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      drawOfficeProjectile(ctx, p, nowSec, this.reduceMotion);
    }

    ctx.restore();
  }

  drawEffect(ctx, ef) {
    const progress = 1 - ef.life / ef.maxLife;
    ctx.save();
    ctx.translate(ef.x, ef.y);

    if (ef.kind === 'dat_palm_launch') {
      if (!this.reduceMotion) {
        ctx.scale(ef.facing || 1, 1);
        ctx.globalAlpha = Math.max(0, 1 - progress);
        drawSkillLayer(ctx, this.skillAtlases, 'dat-palm-launch', progress, 0.70);
      }
      ctx.restore();
      return;
    }

    // Tạ chỉ tạo sóng chấn động sau khi chạm sàn. Giữ vòng thấp để không che đấu thủ.
    if (ef.kind === 'floor_dust' && ef.style === 'dumbbell_lob' && !this.reduceMotion) {
      const radius = 20 + 112 * progress;
      ctx.globalAlpha = (1 - progress) * 0.82;
      ctx.strokeStyle = '#ffe0a1';
      ctx.lineWidth = 2.5 + 2 * (1 - progress);
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.16, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Phi Mõ Gỗ nở vòng từ đúng điểm chạm, vòng sát sàn dẹt theo phối cảnh.
    if (ef.style === 'mallet_lob' && !this.reduceMotion) {
      const phase = Math.max(0, Math.min(1, progress));
      const onFloor = ef.kind === 'floor_dust';
      const radius = 10 + (onFloor ? 72 : 48) * phase;
      ctx.save();
      ctx.globalAlpha *= (1 - phase) * 0.9;
      ctx.strokeStyle = '#ffe498';
      ctx.lineWidth = 4 - phase * 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * (onFloor ? 0.20 : 0.82), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    const signature = signatureImpactByStyle[ef.style];
    if (signature && !this.reduceMotion) {
      const phase = Math.max(0, Math.min(1, progress));
      ctx.save();
      ctx.globalAlpha *= Math.min(1, (1 - phase) * 2.5);
      drawSkillLayer(ctx, this.skillAtlases, signature, phase, 0.85);
      ctx.restore();
    }
    const atlas = IMPACT_ATLASES[ef.kind];
    const image = this.impactAtlases.get(ef.kind);
    if (atlas && image && !this.reduceMotion) {
      // Dùng tuổi effect từ snapshot để TV và người chơi thấy cùng khung.
      const phase = Math.max(0, Math.min(1, progress));
      const frame = Math.min(atlas.frames - 1, Math.floor(phase * atlas.frames));
      const { w, h, scale } = atlas;
      ctx.scale((ef.facing || 1) * (atlas.reverse ? -1 : 1), 1);
      ctx.imageSmoothingEnabled = false;
      ctx.globalAlpha = Math.min(1, (1 - phase) * 3);
      ctx.drawImage(image, (frame % 4) * w, Math.floor(frame / 4) * h, w, h,
        -atlas.x * scale, -atlas.y * scale, w * scale, h * scale);
      ctx.restore();
      return;
    }

    if (ef.kind === 'floor_dust') {
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.fillStyle = '#e2e8f0';
      for (let i = -3; i <= 3; i += 1) {
        const dx = i * (18 + progress * 24);
        const dy = -Math.abs(Math.sin(progress * Math.PI)) * (12 + (3 - Math.abs(i)) * 4);
        const r = (10 + (3 - Math.abs(i)) * 3) * (1 - progress * 0.4);
        ctx.beginPath();
        ctx.arc(dx, dy, Math.max(2, r), 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (ef.kind === 'callout') {
      ctx.globalAlpha = Math.max(0, 1 - progress * 0.8);
      ctx.translate(0, -progress * 26);
      ctx.font = '700 24px Silkscreen, monospace';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 6;
      ctx.strokeText(ef.label, 0, 0);
      ctx.fillStyle = CALLOUT_COLORS[ef.label] ?? '#facc15';
      ctx.fillText(ef.label, 0, 0);
    } else {
      const blocked = ef.kind === 'block_spark';
      const heavy = ef.kind === 'heavy_spark';
      const strength = heavy ? 66 : 41;
      const radius = strength * (0.42 + progress * 0.9);
      const tint = blocked ? '#66e3ff' : heavy ? '#ff7135' : '#ffd66b';
      ctx.globalAlpha = Math.max(0, 1 - progress);
      ctx.scale(ef.facing || 1, 1);

      // Vòng xanh báo đỡ. Đòn trúng có lõi sáng và tia sắc hướng theo lực đánh.
      if (blocked || heavy) {
        ctx.beginPath();
        ctx.ellipse(0, 0, (blocked ? 0.6 : 1) * radius, radius * 0.9, 0, 0, Math.PI * 2);
        ctx.strokeStyle = tint;
        ctx.lineWidth = (blocked ? 5 : 3) * (1 - progress * 0.7);
        ctx.stroke();
      }

      const rays = blocked ? 5 : heavy ? 9 : 7;
      for (let i = 0; i < rays; i += 1) {
        const angle = i * Math.PI * 2 / rays + (ef.id % 5) * 0.13;
        const length = radius * (0.72 + (i % 3) * 0.24);
        const width = (heavy ? 9 : 5) * (1 - progress * 0.7);
        ctx.save();
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(length, 0);
        ctx.lineTo(radius * 0.24, -width);
        ctx.lineTo(radius * 0.10, 0);
        ctx.lineTo(radius * 0.24, width);
        ctx.closePath();
        ctx.fillStyle = tint;
        ctx.fill();
        ctx.restore();
      }
      ctx.fillStyle = blocked ? '#e9faff' : '#fff3d0';
      ctx.beginPath();
      ctx.arc(0, 0, (heavy ? 16 : 10) * (1 - progress * 0.8), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawCutscene(ctx, cs, nowSec) {
    const t = cs.elapsed;
    const set = this.images.fighters[cs.fighterId];
    ctx.save();
    if (t < 1.35) {
      const slide = Math.min(1, t / 0.22);
      const isLeft = cs.attackerSlot === 'p1';
      ctx.fillStyle = `${getFighterConfig(cs.fighterId).accentColor}62`;
      ctx.fillRect(0, 190, STAGE_WIDTH, 260);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, 190); ctx.lineTo(STAGE_WIDTH, 190);
      ctx.moveTo(0, 450); ctx.lineTo(STAGE_WIDTH, 450);
      ctx.stroke();

      if (set?.portrait) {
        const px = isLeft ? -260 + slide * 360 : STAGE_WIDTH + 260 - slide * 360;
        ctx.drawImage(set.portrait, px - 120, 198, 244, 244);
      }
      ctx.textAlign = 'center';
      ctx.font = '700 44px Chakra Petch, sans-serif';
      ctx.fillStyle = '#fef08a';
      ctx.strokeStyle = '#000';
      ctx.lineWidth = 8;
      const headText = cs.isFinishHim ? '⚡ FINISH HIM! ⚡' : '★ SUPER COMBO! ★';
      ctx.strokeText(headText, STAGE_WIDTH / 2 + (isLeft ? 100 : -100), 268);
      ctx.fillText(headText, STAGE_WIDTH / 2 + (isLeft ? 100 : -100), 268);
      ctx.font = '700 32px Chakra Petch, sans-serif';
      ctx.fillStyle = '#fff';
      ctx.strokeText(cs.title, STAGE_WIDTH / 2 + (isLeft ? 100 : -100), 342);
      ctx.fillText(cs.title, STAGE_WIDTH / 2 + (isLeft ? 100 : -100), 342);
      ctx.font = '600 22px Chakra Petch, sans-serif';
      ctx.fillStyle = '#fde68a';
      ctx.fillText(`"${cs.preQuote}"`, STAGE_WIDTH / 2 + (isLeft ? 100 : -100), 395);
    } else {
      const impactT = t - 1.35;
      if (cs.style === 'buddha_palm') {
        ctx.fillStyle = 'rgba(255, 215, 64, 0.25)';
        ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
        const dropProgress = Math.min(1, impactT / 0.28);
        const palmY = -280 + dropProgress * 460;
        ctx.save();
        ctx.translate(STAGE_WIDTH / 2, palmY);
        ctx.fillStyle = '#facc15';
        ctx.strokeStyle = '#92400e';
        ctx.lineWidth = 8;
        ctx.beginPath(); ctx.roundRect(-125, -40, 250, 210, 48); ctx.fill(); ctx.stroke();
        for (let i = -2; i <= 2; i += 1) {
          ctx.beginPath(); ctx.roundRect(i * 46 - 18, -145 + Math.abs(i) * 14, 36, 125, 18); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#991b1b';
        ctx.font = '700 32px Chakra Petch, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('404', 0, 50);
        ctx.font = '700 22px Chakra Petch, sans-serif';
        ctx.fillText('HẾT NGHIỆP BUG', 0, 92);
        ctx.restore();
        for (let i = 0; i < 24; i += 1) {
          const fx = ((i * 97 + impactT * 90) % (STAGE_WIDTH + 60)) - 30;
          const fy = ((i * 67 + impactT * 260) % STAGE_HEIGHT);
          ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(fx, fy, 9, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#b45309'; ctx.beginPath(); ctx.arc(fx, fy, 3.5, 0, Math.PI * 2); ctx.fill();
        }
      } else if (cs.style !== 'mute_mic_rage') {
        drawOfficeSuper(ctx, cs, impactT, nowSec);
      } else {
        ctx.fillStyle = !this.reduceMotion && impactT % 0.2 < 0.1 ? 'rgba(220, 38, 38, 0.42)' : 'rgba(124, 45, 18, 0.45)';
        ctx.fillRect(0, 0, STAGE_WIDTH, STAGE_HEIGHT);
        ctx.save();
        ctx.translate(STAGE_WIDTH / 2, 180);
        ctx.fillStyle = '#111827'; ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 8;
        ctx.beginPath(); ctx.arc(0, 0, 68, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.fillRect(-14, -34, 28, 44);
        ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 12;
        ctx.beginPath(); ctx.moveTo(-46, -46); ctx.lineTo(46, 46); ctx.stroke();
        ctx.restore();
        const curses = ['!@#$%', 'BÍP!!', '&*?!', 'BÍP!', '#$@%!', 'TOANG!'];
        ctx.font = '700 54px Silkscreen, Chakra Petch, sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#000'; ctx.lineWidth = 8;
        for (let i = 0; i < 6; i += 1) {
          const cx = 170 + i * 190 + Math.sin(nowSec * 30 + i) * 18;
          const cy = 340 + Math.cos(nowSec * 25 + i * 2) * 58;
          ctx.fillStyle = i % 2 === 0 ? '#fef08a' : '#ff4d4f';
          ctx.strokeText(curses[i], cx, cy); ctx.fillText(curses[i], cx, cy);
        }
      }
    }
    ctx.restore();
  }

  drawVictoryStage(ctx, winner, nowSec) {
    const set = this.images.fighters[winner.fighterId];
    const cfg = getFighterConfig(winner.fighterId);
    ctx.save();
    for (let i = 0; i < 22; i += 1) {
      const px = (i * 113 + nowSec * 45) % STAGE_WIDTH;
      const py = (i * 59 + nowSec * 120) % (STAGE_HEIGHT - 160);
      ctx.fillStyle = i % 3 === 0 ? cfg.accentColor : i % 3 === 1 ? '#38bdf8' : '#fff';
      ctx.fillRect(px, py, 8, 8);
    }
    if (set?.victory) {
      ctx.drawImage(set.victory, STAGE_WIDTH / 2 - 205, 118 + Math.sin(nowSec * 4) * 5, 410, 350);
    }
    ctx.font = '700 18px Chakra Petch, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde68a';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 5;
    ctx.strokeText(`Cameo ăn mừng: ${cfg.cameo.label}`, STAGE_WIDTH / 2, 112);
    ctx.fillText(`Cameo ăn mừng: ${cfg.cameo.label}`, STAGE_WIDTH / 2, 112);
    ctx.restore();
  }

  drawSpeechBubble(ctx, x, y, text) {
    ctx.save();
    ctx.font = this.compact ? '700 27px Chakra Petch, sans-serif' : '700 15px Chakra Petch, sans-serif';
    const maxW = this.compact ? 450 : 290;
    const w = Math.min(maxW, Math.max(90, ctx.measureText(text).width + 24));
    const h = this.compact ? 46 : 36;
    const bx = Math.max(12, Math.min(STAGE_WIDTH - w - 12, x - w / 2));
    const by = Math.max(115, y);
    ctx.fillStyle = '#fffdf0';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(bx, by, w, h, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#0f172a';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, bx + w / 2, by + h / 2 + 1, maxW - 18);
    ctx.restore();
  }

  drawHUD(ctx, state, playerNames, nowSec) {
    const p1 = state.fighters.p1;
    const p2 = state.fighters.p2;
    const p1Cfg = getFighterConfig(p1.fighterId);
    const p2Cfg = getFighterConfig(p2.fighterId);
    const barW = 420;
    const barH = 26;
    const topY = 26;
    const p1Portrait = this.images.fighters[p1.fighterId]?.portrait;
    const p2Portrait = this.images.fighters[p2.fighterId]?.portrait;

    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 4;
    ctx.fillRect(18, 16, 78, 78);
    if (p1Portrait) ctx.drawImage(p1Portrait, 20, 18, 74, 74);
    ctx.strokeRect(18, 16, 78, 78);

    ctx.strokeStyle = '#3b82f6';
    ctx.fillRect(STAGE_WIDTH - 96, 16, 78, 78);
    if (p2Portrait) ctx.drawImage(p2Portrait, STAGE_WIDTH - 94, 18, 74, 74);
    ctx.strokeRect(STAGE_WIDTH - 96, 16, 78, 78);

    this.drawHealthBar(ctx, 108, topY, barW, barH, p1, false);
    this.drawHealthBar(ctx, STAGE_WIDTH - 108 - barW, topY, barW, barH, p2, true);
    this.drawRageBar(ctx, 108, topY + 34, 300, 16, p1.rage, false);
    this.drawRageBar(ctx, STAGE_WIDTH - 108 - 300, topY + 34, 300, 16, p2.rage, true);

    ctx.font = this.compact ? '700 29px Chakra Petch, sans-serif' : '700 18px Chakra Petch, sans-serif';
    ctx.textBaseline = 'alphabetic';
    const nameY = topY + (this.compact ? 83 : 72);
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 4;
    ctx.textAlign = 'left';
    const p1Label = `${p1Cfg.name.toUpperCase()} · ${playerNames.p1 || 'P1'}`;
    ctx.strokeText(p1Label, 110, nameY, barW);
    ctx.fillStyle = '#fff';
    ctx.fillText(p1Label, 110, nameY, barW);

    ctx.textAlign = 'right';
    const p2Label = `${playerNames.p2 || 'P2'} · ${p2Cfg.name.toUpperCase()}`;
    ctx.strokeText(p2Label, STAGE_WIDTH - 110, nameY, barW);
    ctx.fillText(p2Label, STAGE_WIDTH - 110, nameY, barW);

    for (let i = 0; i < 2; i += 1) {
      ctx.fillStyle = i < p1.roundsWon ? '#facc15' : '#1e293b';
      ctx.strokeStyle = '#000'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(432 + i * 24, topY + 42, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = i < p2.roundsWon ? '#facc15' : '#1e293b';
      ctx.beginPath(); ctx.arc(STAGE_WIDTH - 432 - i * 24, topY + 42, 8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    }

    ctx.fillStyle = '#0f172a'; ctx.strokeStyle = '#f5c542'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.roundRect(STAGE_WIDTH / 2 - 48, 16, 96, 68, 10); ctx.fill(); ctx.stroke();
    ctx.font = '700 40px Silkscreen, monospace';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = state.roundTimer <= 15 ? '#ef4444' : '#fef08a';
    ctx.fillText(String(state.roundTimer).padStart(2, '0'), STAGE_WIDTH / 2, 52);

    if (p1.comboCount >= 2) this.drawComboBadge(ctx, 130, 165, p1.comboCount, '#f5c542', 'left');
    if (p2.comboCount >= 2) this.drawComboBadge(ctx, STAGE_WIDTH - 130, 165, p2.comboCount, '#38bdf8', 'right');
    ctx.restore();
  }

  drawHealthBar(ctx, x, y, w, h, { hp, delayedHp, comebackActive }, alignRight) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    const hpW = Math.max(0, (hp / MAX_HP) * w);
    const delayW = Math.max(hpW, (delayedHp / MAX_HP) * w);
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(alignRight ? x + w - delayW : x, y, delayW, h);
    const grad = ctx.createLinearGradient(x, y, x, y + h);
    if (comebackActive) { grad.addColorStop(0, '#fb923c'); grad.addColorStop(1, '#ef4444'); }
    else { grad.addColorStop(0, '#fde047'); grad.addColorStop(1, '#22c55e'); }
    ctx.fillStyle = grad;
    ctx.fillRect(alignRight ? x + w - hpW : x, y, hpW, h);
    ctx.strokeStyle = comebackActive ? '#fcb35b' : '#f8fafc';
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.font = `700 ${this.compact ? 24 : 19}px Chakra Petch, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = comebackActive
      ? `${hp}/${MAX_HP}  ·  +${Math.round(COMEBACK_DAMAGE_BONUS * 100)}% SÁT THƯƠNG`
      : `${hp}/${MAX_HP}`;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 4;
    ctx.strokeText(label, x + w / 2, y + h / 2, w - 12);
    ctx.fillStyle = '#fff';
    ctx.fillText(label, x + w / 2, y + h / 2, w - 12);
  }

  drawRageBar(ctx, x, y, w, h, rage, alignRight) {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
    const fillW = Math.max(0, (rage / MAX_RAGE) * w);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(alignRight ? x + w - fillW : x, y, fillW, h);
    ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2; ctx.strokeRect(x, y, w, h);
  }

  drawComboBadge(ctx, x, y, count, color, align) {
    ctx.save();
    ctx.textAlign = align;
    ctx.font = '700 32px Silkscreen, monospace';
    ctx.strokeStyle = '#000'; ctx.lineWidth = 6;
    ctx.strokeText(`${count} HIT!`, x, y);
    ctx.fillStyle = color;
    ctx.fillText(`${count} HIT!`, x, y);
    ctx.font = '700 14px Chakra Petch, sans-serif';
    ctx.fillStyle = '#fff';
    ctx.strokeText('COMBO', x, y + 22);
    ctx.fillText('COMBO', x, y + 22);
    ctx.restore();
  }

  drawBanner(ctx, text, nowSec) {
    ctx.save();
    const scale = 1 + Math.sin(nowSec * 12) * 0.04;
    ctx.translate(STAGE_WIDTH / 2, STAGE_HEIGHT * 0.44);
    ctx.scale(scale, scale);
    ctx.font = '700 72px Chakra Petch, Silkscreen, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#000'; ctx.lineWidth = 12;
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = text.includes('FINISH') || text.includes('K.O.') ? '#ef4444' : '#facc15';
    ctx.fillText(text, 0, 0);
    ctx.restore();
  }
}
