import {
  COMBAT,
  CPU_LEVELS,
  CPU_TUNING,
  DEFAULT_CPU_LEVEL,
  DT,
  COMEBACK_HP_RATIO,
  COMEBACK_DAMAGE_BONUS,
  PASSIVE_RAGE_PER_SECOND,
  DASH_SPEED,
  FLOOR_Y,
  GRAVITY,
  JUMP_VEL,
  MAX_HP,
  MAX_RAGE,
  PUSHBOX_HALF_WIDTH,
  ROUNDS_TO_WIN,
  ROUND_TIME,
  STAGE_LEFT,
  STAGE_RIGHT,
  FighterState,
  MatchPhase,
  emptyInput,
  isCpuLevel,
} from './constants.js?v=match1';
import { createStats, pickAwards, recordEvents } from './awards.js?v=match1';
import { getFighterConfig } from './fighters.js?v=match1';

const INPUT_BUFFER_TICKS = 6;
const MOTION_WINDOW_TICKS = 22; // Cửa sổ nhận tổ hợp phím ↓→ hoặc ←→ (~0.37s)
const LOB_GRAVITY = 1850;
const REPLY_DELAY_TICKS = 54;
const DIALOGUE_SECONDS = 2.6;

function normalizeInput(raw = {}) {
  const inp = { ...emptyInput(), ...raw };
  inp.punch = Boolean(inp.punch || inp.light || inp.special);
  inp.kick = Boolean(inp.kick || inp.heavy);
  inp.special1 = Boolean(inp.special1);
  inp.special2 = Boolean(inp.special2);
  inp.throw = Boolean(inp.throw);
  inp.left = Boolean(inp.left);
  inp.right = Boolean(inp.right);
  inp.up = Boolean(inp.up);
  inp.down = Boolean(inp.down);
  inp.guard = Boolean(inp.guard);
  return inp;
}

function createFighter(slot, fighterId, x, facing) {
  const cfg = getFighterConfig(fighterId);
  return {
    slot,
    fighterId: cfg.id,
    x,
    y: FLOOR_Y,
    vx: 0,
    vy: 0,
    facing,
    hp: MAX_HP,
    comebackActive: false,
    delayedHp: MAX_HP,
    rage: 25,
    state: FighterState.IDLE,
    stateTime: 0,
    stateDuration: 0,
    kdStage: null, // 'LAUNCH' | 'BOUNCE' | 'LIE' | 'WAKEUP'
    kdTimer: 0,
    attackHit: false,
    hitConfirmed: false, // Đòn cận chiến hiện tại đã trúng, không phải bị đỡ
    launches: 0,         // Số lần bị hất tung trong combo đang chịu
    blockTicks: 0,       // Số khung còn bị giữ thế đỡ
    throwSafeTicks: 0,   // Số khung chưa vật được sau khi hết bị giữ
    comboCount: 0,
    comboResetTimer: 0,
    command: null,
    jumpUsed: false,
    motionHistory: [],
    activeSpecial: null,
    dashCooldown: 0,
    invulnTimer: 0,
    hitFlash: 0,
    afterImages: [],
    burstRemaining: 0,
    burstTimer: 0,
    roundsWon: 0,
    aiPlan: null,
    aiQueue: [],
    aiNotice: null,
    prevInput: emptyInput(),
    quoteText: '',
    quoteTimer: 0,
  };
}

/**
 * Bộ máy mô phỏng đối kháng võ thuật thuần JS (dùng chung cho cả Server và Client).
 *   - Đấm tay 3 nhịp / Đá chân 2 nhịp / Ngồi đấm & Quét trụ
 *   - Nhảy đấm bổ (W+J) / Nhảy phi cước 45° (W+K) / Nhảy đá xoay lốc xoáy (W+Tới+K)
 *   - Tổ hợp chưởng kiểu Street Fighter / MK: ↓→+J (←→+J) = Skill 1, ↓→+K (←→+K) = Skill 2
 *   - Đỡ cao / Đỡ thấp / Phá đỡ LOW & OVERHEAD / Cúi né đạn cao
 *   - Quỹ đạo đạn: linear, low, lob, whip (chuột dây kéo), blast (ngón tay thối)
 *   - Ngã sàn 4 giai đoạn: LAUNCH -> BOUNCE -> LIE -> WAKEUP
 */
export class FightingEngine {
  // dialogue: lời đối đáp mở màn từ pickDialogue(). Không có thì mỗi tướng dùng câu chào riêng.
  constructor(p1FighterId = 'gam', p2FighterId = 'thanh', { dialogue = null, roundTime = ROUND_TIME } = {}) {
    this.roundTime = roundTime;
    this.dialogue = dialogue;
    this.p1FighterId = getFighterConfig(p1FighterId).id;
    this.p2FighterId = getFighterConfig(p2FighterId).id;
    this.resetMatch(this.p1FighterId, this.p2FighterId);
  }

  resetMatch(p1FighterId = this.p1FighterId, p2FighterId = this.p2FighterId) {
    this.p1FighterId = getFighterConfig(p1FighterId).id;
    this.p2FighterId = getFighterConfig(p2FighterId).id;
    this.round = 1;
    this.winnerSlot = null;
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.stats = createStats(); // Cộng dồn cả trận, kể cả hiệp phải đấu lại
    this.awards = null;
    this.startRound();
  }

  startRound() {
    this.phase = MatchPhase.INTRO;
    this.phaseTimer = 1.9;
    this.roundTimer = this.roundTime;
    this.hitstopTicks = 0;
    this.shakeTimer = 0;
    this.shakeIntensity = 0;
    this.bannerText = `ROUND ${this.round}`;
    this.replayRound = false;
    this.roundWinner = null;
    this.projectiles = [];
    this.effects = [];
    this.nextId = 1;
    this.tick = 0;

    const p1 = createFighter('p1', this.p1FighterId, 340, 1);
    const p2 = createFighter('p2', this.p2FighterId, 940, -1);
    p1.roundsWon = this.p1Rounds;
    p2.roundsWon = this.p2Rounds;
    this.fighters = { p1, p2 };
    this.pendingEvents = [{ type: 'round_intro', round: this.round }];
    this.pendingReply = null;
    if (this.dialogue && this.round === 1) {
      const { first, open, reply } = this.dialogue;
      this.setQuote(this.fighters[first], open, DIALOGUE_SECONDS);
      this.pendingReply = { slot: first === 'p1' ? 'p2' : 'p1', text: reply, ticks: REPLY_DELAY_TICKS };
      this.pendingEvents.push({ type: 'quote', slot: first, text: open });
      return;
    }
    this.setQuote(p1, getFighterConfig(p1.fighterId).quotes.intro, 2.2);
    this.setQuote(p2, getFighterConfig(p2.fighterId).quotes.intro, 2.2);
    this.pendingEvents.push({ type: 'quote', slot: 'p1', text: p1.quoteText });
  }

  updateReply(events) {
    if (!this.pendingReply || --this.pendingReply.ticks > 0) return;
    const { slot, text } = this.pendingReply;
    this.pendingReply = null;
    if (this.fighters[slot].quoteText) return; // Vừa trúng đòn và đang kêu
    this.setQuote(this.fighters[slot], text, DIALOGUE_SECONDS);
    events.push({ type: 'quote', slot, text });
  }

  setQuote(f, text, duration = 1.8) {
    f.quoteText = text;
    f.quoteTimer = duration;
  }

  step(rawInputs = {}) {
    const events = this.advance(rawInputs);
    recordEvents(this.stats, events, this.fighters);
    if (this.phase === MatchPhase.MATCH_OVER && !this.awards) {
      this.awards = pickAwards(this.stats, this.winnerSlot);
    }
    return events;
  }

  advance(rawInputs) {
    const events = this.pendingEvents.splice(0, this.pendingEvents.length);
    const inputs = {
      p1: normalizeInput(rawInputs.p1),
      p2: normalizeInput(rawInputs.p2),
    };
    this.tick += 1;

    // Một lần giữ hướng lên chỉ nhảy một lần, kể cả khi phải chờ hết khựng hoặc hết đòn.
    if (!inputs.p1.up) this.fighters.p1.jumpUsed = false;
    if (!inputs.p2.up) this.fighters.p2.jumpUsed = false;

    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - DT);
    for (const f of [this.fighters.p1, this.fighters.p2]) {
      if (f.delayedHp > f.hp) f.delayedHp = Math.max(f.hp, f.delayedHp - 38 * DT);
      else f.delayedHp = f.hp;
      if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - DT);
      if (f.quoteTimer > 0) {
        f.quoteTimer = Math.max(0, f.quoteTimer - DT);
        if (f.quoteTimer === 0) f.quoteText = '';
      }
      if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - DT);
      if (f.dashCooldown > 0) f.dashCooldown = Math.max(0, f.dashCooldown - DT);
      if (f.comboResetTimer > 0) {
        f.comboResetTimer = Math.max(0, f.comboResetTimer - DT);
        if (f.comboResetTimer === 0) f.comboCount = 0;
      }
      for (let i = f.afterImages.length - 1; i >= 0; i -= 1) {
        f.afterImages[i].life -= DT;
        if (f.afterImages[i].life <= 0) f.afterImages.splice(i, 1);
      }
    }

    this.updateReply(events);

    for (let i = this.effects.length - 1; i >= 0; i -= 1) {
      this.effects[i].life -= DT;
      if (this.effects[i].life <= 0) this.effects.splice(i, 1);
    }

    if (this.phase === MatchPhase.FIGHT) {
      this.recordMotion(this.fighters.p1, inputs.p1);
      this.recordMotion(this.fighters.p2, inputs.p2);
      this.bufferCommand(this.fighters.p1, inputs.p1);
      this.bufferCommand(this.fighters.p2, inputs.p2);
    }

    if (this.hitstopTicks > 0) {
      this.hitstopTicks -= 1;
      this.savePrevInputs(inputs);
      return events;
    }

    if (this.phase === MatchPhase.INTRO) {
      this.phaseTimer -= DT;
      if (this.phaseTimer <= 0.75 && this.bannerText !== 'FIGHT!') {
        this.bannerText = 'FIGHT!';
        events.push({ type: 'fight_start' });
      }
      if (this.phaseTimer <= 0) {
        this.phase = MatchPhase.FIGHT;
        this.bannerText = '';
      }
      this.savePrevInputs(inputs);
      return events;
    }

    if (this.phase === MatchPhase.ROUND_OVER) {
      this.settleRoundOver(events);
      this.phaseTimer -= DT;
      if (this.phaseTimer <= 0) {
        if (this.p1Rounds >= ROUNDS_TO_WIN || this.p2Rounds >= ROUNDS_TO_WIN) {
          this.phase = MatchPhase.MATCH_OVER;
          this.winnerSlot = this.p1Rounds >= ROUNDS_TO_WIN ? 'p1' : 'p2';
          const loserSlot = this.winnerSlot === 'p1' ? 'p2' : 'p1';
          this.fighters[this.winnerSlot].state = FighterState.VICTORY;
          this.fighters[loserSlot].state = FighterState.DEFEAT;
          this.fighters[loserSlot].kdStage = 'LIE';
          const winnerCfg = getFighterConfig(this.fighters[this.winnerSlot].fighterId);
          this.bannerText = `${winnerCfg.name.toUpperCase()} WINS!`;
          this.setQuote(this.fighters[this.winnerSlot], winnerCfg.quotes.win, 99);
          events.push({ type: 'match_over', winnerSlot: this.winnerSlot, fighterId: winnerCfg.id });
        } else {
          if (!this.replayRound) this.round += 1;
          this.startRound();
          events.push(...this.pendingEvents.splice(0, this.pendingEvents.length));
        }
      }
      this.savePrevInputs(inputs);
      return events;
    }

    if (this.phase === MatchPhase.MATCH_OVER) {
      this.savePrevInputs(inputs);
      return events;
    }

    // === Pha FIGHT ===
    this.roundTimer = Math.max(0, this.roundTimer - DT);

    for (const f of [this.fighters.p1, this.fighters.p2]) {
      f.rage = Math.min(MAX_RAGE, f.rage + PASSIVE_RAGE_PER_SECOND * DT);
      // Chốt ngưỡng trước khi xét hai đòn trúng cùng tick để P1 và P2 hưởng lợi như nhau.
      f.comebackActive = f.hp > 0 && f.hp < MAX_HP * COMEBACK_HP_RATIO;
    }

    const { p1, p2 } = this.fighters;
    this.updateFacing(p1, p2);
    this.updateFacing(p2, p1);

    this.updateFighter(p1, inputs.p1, events);
    if (this.phase === MatchPhase.FIGHT) {
      this.updateFighter(p2, inputs.p2, events);
    }

    if (this.phase === MatchPhase.FIGHT) {
      this.resolvePushbox();
      // Xét đồng thời cả 2 đòn cận chiến để công bằng tuyệt đối cho P1 và P2
      const hit1 = this.checkMeleeHit(p1, p2);
      const hit2 = this.checkMeleeHit(p2, p1);
      if (hit1) {
        this.applyHit(p1, p2, hit1, events);
      }
      if (hit2) {
        this.applyHit(p2, p1, hit2, events);
      }
      // Xét vật sau đòn đánh: người vừa trúng đòn không còn ở thế vật, nên đánh thắng vật.
      this.tryThrow(p1, p2, events);
      this.tryThrow(p2, p1, events);
      for (const f of [p1, p2]) if (f.throwSafeTicks > 0) f.throwSafeTicks -= 1;
      this.updateProjectiles(events);
    }

    if (this.phase === MatchPhase.FIGHT) {
      const knockedOut = p1.hp <= 0 || p2.hp <= 0;
      if (knockedOut || this.roundTimer <= 0) {
        const tied = Math.abs(p1.hp - p2.hp) < 1e-8;
        const winnerSlot = tied ? null : p1.hp > p2.hp ? 'p1' : 'p2';
        const label = tied ? (knockedOut ? 'DOUBLE K.O.!' : 'HÒA!') : (knockedOut ? 'K.O.!' : 'TIME OVER!');
        this.finishRound(winnerSlot, label, events);
      }
    }

    this.savePrevInputs(inputs);
    return events;
  }

  savePrevInputs(inputs) {
    this.fighters.p1.prevInput = { ...inputs.p1 };
    this.fighters.p2.prevInput = { ...inputs.p2 };
  }

  recordMotion(f, input) {
    const fwd = f.facing === 1 ? input.right : input.left;
    const back = f.facing === 1 ? input.left : input.right;
    const down = input.down;
    const last = f.motionHistory.at(-1);
    if (!last || last.fwd !== fwd || last.back !== back || last.down !== down) {
      f.motionHistory.push({ tick: this.tick, fwd, back, down });
    }
    while (f.motionHistory.length > 0 && this.tick - f.motionHistory[0].tick > MOTION_WINDOW_TICKS) {
      f.motionHistory.shift();
    }
  }

  // Nhận tổ hợp ↓→ (Quarter-Circle Forward) hoặc ←→ (Back-Forward kiểu MK)
  matchSpecialMotion(f) {
    const hist = f.motionHistory;
    if (hist.length < 2) return false;
    let sawDown = false;
    let sawBack = false;
    for (let i = 0; i < hist.length; i += 1) {
      const h = hist[i];
      if (h.down) sawDown = true;
      if (h.back) sawBack = true;
      if (h.fwd && (sawDown || sawBack)) return true;
    }
    return false;
  }

  bufferCommand(f, input) {
    const pressed = (key) => input[key] && !f.prevInput[key];
    const dir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const cfg = getFighterConfig(f.fighterId);
    const onGround = f.y >= FLOOR_Y - 2;
    const hasMotion = onGround && this.matchSpecialMotion(f);
    const throwButton = onGround && pressed('throw');
    // Nút cảm ứng thay tổ hợp hướng. Cả hai cách đều chịu cùng luật Nộ, trạng thái và nối đòn.
    const special1 = (onGround && pressed('special1')) || (hasMotion && pressed('punch'));
    const special2 = (onGround && pressed('special2')) || (hasMotion && pressed('kick'));

    const justBufferedPunch =
      f.command?.key === 'punch' && INPUT_BUFFER_TICKS - f.command.ticks <= COMBAT.throw.inputTicks;

    let key = null;
    if (special1 && f.rage >= cfg.moves.special1.rageCost) {
      key = 'special1';
    } else if (special2 && f.rage >= cfg.moves.special2.rageCost) {
      key = 'special2';
    } else if (throwButton || (onGround && input.guard && (pressed('punch') || (pressed('guard') && justBufferedPunch)))) {
      key = 'throw';
    } else if (input.guard && dir && (pressed('guard') || pressed('left') || pressed('right'))) {
      key = 'dash';
    } else if (pressed('punch')) {
      key = 'punch';
    } else if (pressed('kick')) {
      key = 'kick';
    } else if (pressed('up')) {
      key = 'up';
    }

    if (!key) return;
    const isChainPunch =
      key === 'punch' && (f.state === FighterState.PUNCH_1 || f.state === FighterState.PUNCH_2);
    const isChainKick = key === 'kick' && f.state === FighterState.KICK_1;
    f.command = {
      key: isChainPunch ? 'chain_punch' : isChainKick ? 'chain_kick' : key,
      dir,
      down: input.down,
      ticks: INPUT_BUFFER_TICKS,
    };
  }

  updateFacing(f, opp) {
    if (this.canAct(f.state) && Math.abs(opp.x - f.x) > 8) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }
  }

  canAct(state) {
    return (
      state === FighterState.IDLE ||
      state === FighterState.WALK ||
      state === FighterState.CROUCH ||
      state === FighterState.GUARD_HIGH ||
      state === FighterState.GUARD_LOW
    );
  }

  isCrouchingState(state) {
    return (
      state === FighterState.CROUCH ||
      state === FighterState.GUARD_LOW ||
      state === FighterState.LOW_PUNCH ||
      state === FighterState.LOW_SWEEP
    );
  }

  isAttackState(state) {
    return (
      state === FighterState.PUNCH_1 ||
      state === FighterState.PUNCH_2 ||
      state === FighterState.PUNCH_3 ||
      state === FighterState.KICK_1 ||
      state === FighterState.KICK_2 ||
      state === FighterState.LOW_PUNCH ||
      state === FighterState.LOW_SWEEP ||
      state === FighterState.AIR_PUNCH ||
      state === FighterState.AIR_KICK ||
      state === FighterState.AIR_ROUNDHOUSE
    );
  }

  inCombo(f) {
    return f.state === FighterState.HURT_HIGH || f.state === FighterState.HURT_GUT || f.state === FighterState.KNOCKDOWN;
  }

  // Từ lúc chạm sàn tới khi đứng dậy thì không trúng đòn, nên không đòn nào khoá được người đang nằm.
  isHittable(f) {
    if (f.invulnTimer > 0) return false;
    if (f.state === FighterState.KNOCKDOWN && f.kdStage !== 'LAUNCH') return false;
    return !(this.inCombo(f) && f.launches >= COMBAT.maxLaunches);
  }

  isCancelableNormal(state) {
    return (
      state === FighterState.PUNCH_1 ||
      state === FighterState.PUNCH_2 ||
      state === FighterState.KICK_1 ||
      state === FighterState.LOW_PUNCH
    );
  }

  updateFighter(f, input, events) {
    const cfg = getFighterConfig(f.fighterId);
    const command = f.command;
    const key = command?.key;
    if (command && key !== 'chain_punch' && key !== 'chain_kick' && --command.ticks === 0) {
      f.command = null;
    }
    f.stateTime += DT;

    // Bắn phát đầu sau nhịp báo chiêu. Nếu trúng đòn trước khi bắn, lượt bắn bị hủy.
    if (f.burstRemaining > 0 && f.activeSpecial) {
      f.burstTimer -= DT;
      if (f.burstTimer <= 1e-8) {
        const spec = f.activeSpecial;
        const firstShot = Boolean(spec.startup) && f.burstRemaining === spec.burstCount;
        if (firstShot) events.push({ type: 'special_release', slot: f.slot, sfx: spec.sfx });
        this.spawnProjectile(f, spec, events, !firstShot);
        f.burstRemaining -= 1;
        f.burstTimer = f.activeSpecial.burstInterval;
      }
    }

    // Đang bị giữ thế đỡ: chỉ đổi được đỡ cao/thấp và vẫn tự đỡ dù đã nhả nút.
    if (f.blockTicks > 0) {
      f.blockTicks -= 1;
      // Cộng 1 vì bộ đếm còn bị trừ ngay cuối khung này.
      if (f.blockTicks === 0) f.throwSafeTicks = COMBAT.throw.safeTicks + 1;
      f.state = input.down ? FighterState.GUARD_LOW : FighterState.GUARD_HIGH;
      this.updateFighterPhysics(f);
      return;
    }

    // 1. Vật lý Ngã Sàn 4 giai đoạn
    if (f.state === FighterState.KNOCKDOWN) {
      this.updateKnockdown(f, events);
      return;
    }

    // 2. Bấm lệch vài khung: cú đấm vừa bắt đầu đổi thành vật, lướt vừa bắt đầu đổi thành vật hoặc chiêu.
    if (f.stateTime <= COMBAT.throw.inputTicks * DT + 1e-8) {
      const justPunched = f.state === FighterState.PUNCH_1 || f.state === FighterState.LOW_PUNCH;
      if (justPunched && !f.attackHit && input.guard && !f.prevInput.guard) {
        this.startThrow(f, events);
      } else if (f.state === FighterState.DASH && ['throw', 'special1', 'special2'].includes(key)) {
        f.invulnTimer = 0;
        f.dashCooldown = 0;
        if (key === 'throw') {
          this.startThrow(f, events);
        } else {
          f.command = null;
          f.motionHistory = [];
          this.startSpecial(f, cfg, key === 'special1' ? 1 : 2, events);
        }
      }
    }

    // 3. Special Cancel ngay sau đòn thường trên mặt đất
    if (
      this.isCancelableNormal(f.state) &&
      f.stateTime >= 0.08 &&
      (key === 'special1' || key === 'special2')
    ) {
      const spec = cfg.moves[key];
      if (f.rage >= spec.rageCost) {
        f.command = null;
        f.motionHistory = [];
        this.startSpecial(f, cfg, key === 'special1' ? 1 : 2, events);
        this.updateFighterPhysics(f);
        return;
      }
    }

    // 4. Hành động từ trạng thái tự do
    if (this.canAct(f.state)) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      f.command = null;

      if (key === 'special1' && f.rage >= cfg.moves.special1.rageCost) {
        f.motionHistory = [];
        this.startSpecial(f, cfg, 1, events);
      } else if (key === 'special2' && f.rage >= cfg.moves.special2.rageCost) {
        f.motionHistory = [];
        this.startSpecial(f, cfg, 2, events);
      } else if (key === 'throw') {
        this.startThrow(f, events);
      } else if (key === 'dash' && f.dashCooldown <= 0) {
        f.state = FighterState.DASH;
        f.stateTime = 0;
        f.stateDuration = 0.2;
        f.vx = command.dir * DASH_SPEED;
        f.invulnTimer = 0.16;
        f.dashCooldown = 0.52;
        events.push({ type: 'dash', slot: f.slot });
      } else if (key === 'punch') {
        if (input.down || command.down) {
          this.startAttack(f, FighterState.LOW_PUNCH, 0.26, cfg, events);
        } else {
          this.startAttack(f, FighterState.PUNCH_1, 0.22, cfg, events);
        }
      } else if (key === 'kick') {
        if (input.down || command.down) {
          this.startAttack(f, FighterState.LOW_SWEEP, 0.44, cfg, events);
        } else {
          this.startAttack(f, FighterState.KICK_1, 0.31, cfg, events);
        }
      } else if (input.guard) {
        f.state = input.down ? FighterState.GUARD_LOW : FighterState.GUARD_HIGH;
        f.vx = 0;
      } else if ((key === 'up' || (input.up && !f.jumpUsed)) && f.y >= FLOOR_Y - 1) {
        f.jumpUsed = true;
        f.state = FighterState.JUMP;
        f.stateTime = 0;
        f.vy = JUMP_VEL;
        const jumpDir = moveDir || (key === 'up' ? command.dir : 0);
        f.vx = jumpDir * cfg.stats.speed;
        events.push({ type: 'jump', slot: f.slot });
      } else if (input.down) {
        f.state = FighterState.CROUCH;
        f.vx = 0;
      } else if (moveDir !== 0) {
        f.state = FighterState.WALK;
        f.vx = moveDir * cfg.stats.speed;
      } else {
        f.state = FighterState.IDLE;
        f.vx = 0;
      }
    } else if (f.state === FighterState.JUMP) {
      const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const holdingForward = moveDir === f.facing;
      if (key === 'punch') {
        this.startAttack(f, FighterState.AIR_PUNCH, 0.28, cfg, events);
      } else if (key === 'kick') {
        // W + Tới + K: Nhảy đá xoay lốc xoáy trên không! W + K: Phi cước 45°!
        this.startAttack(
          f,
          holdingForward ? FighterState.AIR_ROUNDHOUSE : FighterState.AIR_KICK,
          holdingForward ? 0.42 : 0.34,
          cfg,
          events
        );
      } else if (moveDir !== 0) {
        f.vx = moveDir * cfg.stats.speed * 0.85;
      }
    }

    if (f.state === FighterState.DASH && this.tick % 2 === 0) {
      f.afterImages.push({ x: f.x, y: f.y, facing: f.facing, life: 0.16 });
    }

    // 5. Kết thúc state -> nối combo hoặc về đứng/ngồi
    const chainEarly = f.hitConfirmed && f.stateTime >= COMBAT.chainOnHit && (key === 'chain_punch' || key === 'chain_kick');
    if (f.stateDuration > 0 && (f.stateTime >= f.stateDuration || chainEarly)) {
      if (key === 'chain_punch' && f.state === FighterState.PUNCH_1) {
        this.startAttack(f, FighterState.PUNCH_2, 0.25, cfg, events);
      } else if (key === 'chain_punch' && f.state === FighterState.PUNCH_2) {
        this.startAttack(f, FighterState.PUNCH_3, 0.36, cfg, events);
      } else if (key === 'chain_kick' && f.state === FighterState.KICK_1) {
        this.startAttack(f, FighterState.KICK_2, 0.38, cfg, events);
      } else if (
        f.state === FighterState.DASH ||
        f.state === FighterState.THROW ||
        this.isAttackState(f.state) ||
        f.state === FighterState.SPECIAL_1 ||
        f.state === FighterState.SPECIAL_2 ||
        f.state === FighterState.HURT_HIGH ||
        f.state === FighterState.HURT_GUT
      ) {
        f.state = f.y < FLOOR_Y ? FighterState.JUMP : (input.down ? FighterState.CROUCH : FighterState.IDLE);
        f.stateTime = 0;
        f.stateDuration = 0;
        f.vx = 0;
        f.activeSpecial = null;
      }
    }

    this.updateFighterPhysics(f);
    if (
      f.y >= FLOOR_Y &&
      (f.state === FighterState.JUMP ||
        f.state === FighterState.AIR_PUNCH ||
        f.state === FighterState.AIR_KICK ||
        f.state === FighterState.AIR_ROUNDHOUSE)
    ) {
      f.state = input.down ? FighterState.CROUCH : FighterState.IDLE;
      f.stateTime = 0;
      f.stateDuration = 0;
    }
  }

  updateKnockdown(f, events) {
    this.updateFighterPhysics(f);
    if (f.kdStage === 'LAUNCH') {
      if (f.y >= FLOOR_Y && f.vy >= 0) {
        f.kdStage = 'BOUNCE';
        f.vy = -210;
        f.vx *= 0.45;
        f.stateTime = 0;
        this.shakeTimer = Math.max(this.shakeTimer, 0.16);
        this.shakeIntensity = Math.max(this.shakeIntensity, 7);
        this.effects.push({
          id: this.nextId++,
          kind: 'floor_dust',
          x: f.x,
          y: FLOOR_Y - 6,
          facing: f.facing,
          life: 0.36,
          maxLife: 0.36,
        });
        events.push({ type: 'floor_slam', slot: f.slot });
      }
    } else if (f.kdStage === 'BOUNCE') {
      if (f.y >= FLOOR_Y && f.vy >= 0) {
        f.kdStage = 'LIE';
        f.vx = 0;
        f.kdTimer = 0.44;
        f.stateTime = 0;
      }
    } else if (f.kdStage === 'LIE') {
      f.vx = 0;
      f.kdTimer -= DT;
      if (f.kdTimer <= 0) {
        f.kdStage = 'WAKEUP';
        f.kdTimer = 0.28;
        f.invulnTimer = 0.32;
        f.stateTime = 0;
      }
    } else {
      f.kdTimer -= DT;
      if (f.kdTimer <= 0) {
        f.state = FighterState.IDLE;
        f.kdStage = null;
        f.stateTime = 0;
        f.stateDuration = 0;
      }
    }
  }

  startAttack(f, state, duration, _cfg, events) {
    f.state = state;
    f.stateTime = 0;
    f.stateDuration = duration;
    f.attackHit = false;
    f.hitConfirmed = false;
    f.command = null;

    if (f.y >= FLOOR_Y - 1) {
      if (state === FighterState.LOW_SWEEP) f.vx = f.facing * 260;
      else if (state === FighterState.PUNCH_3 || state === FighterState.KICK_2) f.vx = f.facing * 195;
      else if (state === FighterState.LOW_PUNCH) f.vx = f.facing * 80;
      else f.vx = f.facing * 125;
    } else if (state === FighterState.AIR_ROUNDHOUSE) {
      // Lao nhẹ tới trước khi đá xoay lốc xoáy trên không
      f.vx = f.facing * 320;
      f.vy = Math.min(f.vy, -120);
    }

    const sfx =
      state === FighterState.LOW_SWEEP ? 'sweep_slide'
      : (state === FighterState.KICK_1 ||
         state === FighterState.KICK_2 ||
         state === FighterState.AIR_KICK ||
         state === FighterState.AIR_ROUNDHOUSE) ? 'kick_whoosh'
      : 'punch_whoosh';

    events.push({ type: 'melee_swing', slot: f.slot, state, sfx });
  }

  startThrow(f, events) {
    f.state = FighterState.THROW;
    f.stateTime = 0;
    f.stateDuration = COMBAT.throw.duration;
    f.vx = 0;
    f.attackHit = false; // Với đòn vật: đã qua khung có hiệu lực, dù trúng hay hụt
    f.command = null;
    events.push({ type: 'melee_swing', slot: f.slot, state: f.state, sfx: 'punch_whoosh' });
  }

  tryThrow(attacker, defender, events) {
    const { startupTicks, range, damage, knockback, breakSpeed } = COMBAT.throw;
    if (attacker.state !== FighterState.THROW || attacker.attackHit) return;
    if (attacker.stateTime < startupTicks * DT - 1e-8) return;
    attacker.attackHit = true;

    const dx = (defender.x - attacker.x) * attacker.facing;
    if (dx < -18 || dx > range || defender.y < FLOOR_Y - 1) return;
    if (!this.isHittable(defender) || this.inCombo(defender)) return;
    if (defender.blockTicks > 0 || defender.throwSafeTicks > 0) return;

    if (defender.state === FighterState.THROW && !defender.attackHit) {
      // Cả hai bật ra trong thế đỡ, để vận tốc không bị xoá ngay khi về đứng yên.
      for (const [f, direction] of [[attacker, -attacker.facing], [defender, attacker.facing]]) {
        f.state = FighterState.GUARD_HIGH;
        f.stateTime = 0;
        f.stateDuration = 0;
        f.command = null;
        f.blockTicks = COMBAT.blockstunTicks.light;
        f.vx = direction * breakSpeed;
      }
      const x = (attacker.x + defender.x) * 0.5;
      const y = defender.y - 120;
      this.hitstopTicks = Math.max(this.hitstopTicks, COMBAT.hitstopTicks.block);
      this.effects.push({ id: this.nextId++, kind: 'block_spark', x, y, facing: attacker.facing, life: 0.2, maxLife: 0.2 });
      this.pushCallout('GỠ VẬT!', x, defender.y - 210);
      events.push({ type: 'throw_break', x, y });
      return;
    }

    if (this.canAct(defender.state)) defender.state = FighterState.IDLE; // Vật phá mọi thế đỡ
    this.applyHit(attacker, defender, { damage, knockback, hitstun: 0, hitLevel: 'THROW', knockdown: true, move: 'throw' }, events);
    this.pushCallout('VẬT!', defender.x, defender.y - 210);
  }

  pushCallout(label, x, y) {
    this.effects.push({ id: this.nextId++, kind: 'callout', label, x, y, life: 0.55, maxLife: 0.55 });
  }

  startSpecial(f, cfg, index, events) {
    const spec = index === 1 ? cfg.moves.special1 : cfg.moves.special2;
    f.state = index === 1 ? FighterState.SPECIAL_1 : FighterState.SPECIAL_2;
    f.stateTime = 0;
    f.stateDuration = spec.duration ?? (spec.burstCount > 1 ? 0.52 : (spec.trajectory === 'blast' ? 0.56 : 0.44));
    f.vx = 0;
    f.rage = Math.max(0, f.rage - spec.rageCost);
    f.activeSpecial = spec;
    const quote = index === 1 ? cfg.quotes.special1 : cfg.quotes.special2;
    this.setQuote(f, quote, 1.25);

    events.push({
      type: 'special_cast',
      slot: f.slot,
      fighterId: f.fighterId,
      skillIndex: index,
      windup: spec.startup || 0,
      style: spec.projectileStyle,
      sfx: spec.sfx,
    });

    if (spec.startup) {
      f.burstRemaining = spec.burstCount;
      f.burstTimer = spec.startup;
      return;
    }
    this.spawnProjectile(f, spec, events);
    if (spec.burstCount > 1) {
      f.burstRemaining = spec.burstCount - 1;
      f.burstTimer = spec.burstInterval;
    }
  }

  spawnProjectile(f, spec, events, playPop = true) {
    const traj = spec.trajectory || 'linear';
    const isLob = traj === 'lob';
    const isLow = traj === 'low';
    const isBlast = traj === 'blast';
    const isWhip = traj === 'whip';

    const x = f.x + f.facing * (isBlast ? 135 : 78);
    let y = FLOOR_Y - (isLow ? 42 : isBlast ? 132 : isLob ? 150 : 138);
    if (spec.burstCount > 1 && !isLow) {
      y += (Math.random() - 0.5) * 18;
    }

    const vx = isBlast ? 0 : f.facing * spec.projectileSpeed;
    const vy = isLob ? -680 : 0;

    this.projectiles.push({
      id: this.nextId++,
      owner: f.slot,
      fighterId: f.fighterId,
      style: spec.projectileStyle,
      trajectory: traj,
      x,
      y,
      originX: f.x + f.facing * 52,
      originY: FLOOR_Y - 128,
      vx,
      vy,
      returning: false,
      radius: spec.projectileRadius,
      damage: spec.damage,
      knockback: spec.knockback,
      hitstun: spec.hitstun,
      knockdown: Boolean(spec.knockdown),
      facing: f.facing,
      life: spec.projectileLife ?? (isBlast ? 0.36 : isWhip ? 0.95 : 1.75),
    });

    if (playPop && (spec.burstCount > 1 || isWhip)) {
      events.push({ type: 'projectile_pop', slot: f.slot, sfx: spec.sfx });
    }
  }

  getHitWindow(state) {
    switch (state) {
      case FighterState.PUNCH_1: return { start: 0.05, end: 0.14 };
      case FighterState.PUNCH_2: return { start: 0.06, end: 0.16 };
      case FighterState.PUNCH_3: return { start: 0.08, end: 0.22 };
      case FighterState.KICK_1:  return { start: 0.08, end: 0.20 };
      case FighterState.KICK_2:  return { start: 0.11, end: 0.25 };
      case FighterState.LOW_PUNCH: return { start: 0.05, end: 0.16 };
      case FighterState.LOW_SWEEP: return { start: 0.11, end: 0.26 };
      case FighterState.AIR_PUNCH: return { start: 0.04, end: 0.22 };
      case FighterState.AIR_KICK:  return { start: 0.05, end: 0.26 };
      case FighterState.AIR_ROUNDHOUSE: return { start: 0.06, end: 0.32 };
      default: return { start: 0.06, end: 0.18 };
    }
  }

  checkMeleeHit(attacker, defender) {
    if (!this.isAttackState(attacker.state) || attacker.attackHit || !this.isHittable(defender)) return null;
    const hw = this.getHitWindow(attacker.state);
    if (attacker.stateTime < hw.start || attacker.stateTime > hw.end) return null;

    const cfg = getFighterConfig(attacker.fighterId);
    const s = attacker.state;
    const isOverhead =
      s === FighterState.AIR_PUNCH ||
      s === FighterState.AIR_KICK ||
      s === FighterState.AIR_ROUNDHOUSE;

    const reach =
      s === FighterState.LOW_SWEEP ? cfg.stats.reach + 32
      : s === FighterState.AIR_ROUNDHOUSE ? cfg.stats.reach + 36
      : s === FighterState.KICK_2 ? cfg.stats.reach + 28
      : s === FighterState.KICK_1 ? cfg.stats.reach + 18
      : s === FighterState.PUNCH_3 ? cfg.stats.reach + 10
      : cfg.stats.reach;

    const dx = (defender.x - attacker.x) * attacker.facing;
    const dy = Math.abs(defender.y - attacker.y);
    if (dx < -18 || dx > reach || dy > 165) return null;

    attacker.attackHit = true;

    let damage = cfg.stats.punchDamage;
    let knockback = 120;
    let hitstun = 0.22;
    let knockdown = false;
    let hitLevel = 'HIGH';
    const move =
      s === FighterState.LOW_SWEEP ? 'sweep'
      : (s === FighterState.KICK_1 || s === FighterState.KICK_2 ||
         s === FighterState.AIR_KICK || s === FighterState.AIR_ROUNDHOUSE) ? 'kick'
      : 'punch';

    if (s === FighterState.PUNCH_2) {
      damage = cfg.stats.punchDamage + 1;
      knockback = 155;
      hitstun = 0.24;
      hitLevel = 'MID';
    } else if (s === FighterState.PUNCH_3) {
      damage = cfg.stats.punchDamage + 4.5;
      knockback = 250;
      hitstun = 0.36;
      knockdown = true;
      hitLevel = 'HIGH';
    } else if (s === FighterState.KICK_1) {
      damage = cfg.stats.kickDamage;
      knockback = 210;
      hitstun = 0.26;
      hitLevel = 'MID';
    } else if (s === FighterState.KICK_2) {
      damage = cfg.stats.kickDamage + 3.5;
      knockback = 350;
      hitstun = 0.38;
      knockdown = true;
      hitLevel = 'HIGH';
    } else if (s === FighterState.LOW_PUNCH) {
      damage = cfg.stats.lowPunchDamage;
      knockback = 110;
      hitstun = 0.21;
      hitLevel = 'LOW';
    } else if (s === FighterState.LOW_SWEEP) {
      damage = cfg.stats.sweepDamage;
      knockback = 240;
      hitstun = 0.38;
      knockdown = true;
      hitLevel = 'LOW';
    } else if (s === FighterState.AIR_ROUNDHOUSE) {
      damage = cfg.stats.airRoundhouseDamage;
      knockback = 330;
      hitstun = 0.36;
      knockdown = true;
      hitLevel = 'OVERHEAD';
    } else if (isOverhead) {
      damage = cfg.stats.airDamage;
      knockback = 175;
      hitstun = 0.26;
      hitLevel = 'OVERHEAD';
    }

    return { damage, knockback, hitstun, hitLevel, knockdown, move };
  }

  // hit: { damage, knockback, hitstun, hitLevel, knockdown, move }
  applyHit(attacker, defender, hit, events, projectile = null) {
    if (!this.isHittable(defender)) return;
    const { knockback, hitstun, hitLevel, move } = hit;
    let { damage, knockdown } = hit;

    const direction = projectile ? projectile.facing : attacker.facing;
    const facingAttacker = projectile
      ? direction !== defender.facing
      : (attacker.x - defender.x) * defender.facing >= -15;

    let blocked = false;
    let guardBroken = null;
    if (facingAttacker) {
      if (defender.state === FighterState.GUARD_LOW) {
        if (hitLevel === 'OVERHEAD') guardBroken = 'OVERHEAD';
        else blocked = true;
      } else if (defender.state === FighterState.GUARD_HIGH) {
        if (hitLevel === 'LOW') guardBroken = 'LOW';
        else blocked = true;
      }
    }

    const hitY =
      projectile ? projectile.y
      : hitLevel === 'LOW' ? defender.y - 45
      : hitLevel === 'MID' ? defender.y - 108
      : defender.y - 155;
    const hitX = projectile ? defender.x - direction * 34 : (attacker.x + defender.x) * 0.5;

    if (blocked) {
      const chipDmg = Math.max(1, damage * 0.2);
      defender.hp = Math.max(1, defender.hp - chipDmg);
      defender.vx = direction * Math.abs(knockback) * 0.42;
      defender.blockTicks = knockdown ? COMBAT.blockstunTicks.heavy : COMBAT.blockstunTicks.light;
      defender.command = null;
      attacker.rage = Math.min(MAX_RAGE, attacker.rage + 4);
      defender.rage = Math.min(MAX_RAGE, defender.rage + 7);
      this.hitstopTicks = Math.max(this.hitstopTicks, COMBAT.hitstopTicks.block);
      this.effects.push({
        id: this.nextId++,
        kind: 'block_spark',
        x: hitX,
        y: hitY,
        facing: direction,
        life: 0.2,
        maxLife: 0.2,
      });
      events.push({ type: 'block', slot: defender.slot, move, x: hitX, y: hitY });
      return;
    }

    // Chỉ đòn trúng mới hưởng sát thương gỡ thế. Sát thương xuyên đỡ vẫn tính như trước.
    const comboing = this.inCombo(defender);
    if (!comboing) defender.launches = 0;
    if (defender.state === FighterState.KNOCKDOWN) knockdown = true; // Trúng khi đang bay thì bị hất tiếp
    attacker.comboCount = comboing ? attacker.comboCount + 1 : 1;
    if (attacker.comebackActive) damage *= 1 + COMEBACK_DAMAGE_BONUS;
    damage = Math.round(damage * (COMBAT.comboScale[attacker.comboCount - 1] ?? COMBAT.comboScaleMin) * 100) / 100;
    if (!projectile) attacker.hitConfirmed = true;
    defender.hp = Math.max(0, defender.hp - damage);
    const knockout = defender.hp <= 0;
    if (knockout) knockdown = true;
    defender.hitFlash = 0.13;
    defender.command = null;
    defender.blockTicks = 0;
    defender.burstRemaining = 0;

    if (knockdown) {
      defender.launches += 1;
      defender.state = FighterState.KNOCKDOWN;
      defender.kdStage = 'LAUNCH';
      defender.stateTime = 0;
      defender.stateDuration = 0;
      defender.vy = -510;
      defender.vx = direction * Math.max(240, knockback);
      defender.invulnTimer = 0.22;
    } else {
      defender.state = (hitLevel === 'MID' || hitLevel === 'LOW')
        ? FighterState.HURT_GUT
        : FighterState.HURT_HIGH;
      defender.stateTime = 0;
      defender.stateDuration = hitstun;
      defender.vx = projectile && projectile.trajectory === 'whip'
        ? -direction * 340
        : direction * knockback;
    }

    attacker.comboResetTimer = 1.65;
    attacker.rage = Math.min(MAX_RAGE, attacker.rage + (knockdown ? 10 : 6));
    defender.rage = Math.min(MAX_RAGE, defender.rage + (knockdown ? 11 : 7));

    this.effects.push({
      id: this.nextId++,
      kind: knockdown ? 'heavy_spark' : 'hit_spark',
      x: hitX,
      y: hitY,
      facing: direction,
      life: 0.25,
      maxLife: 0.25,
    });
    if (guardBroken) {
      this.pushCallout(guardBroken === 'LOW' ? 'LOW BREAK!' : 'OVERHEAD!', defender.x, defender.y - 210);
    }

    if (knockdown) {
      const defCfg = getFighterConfig(defender.fighterId);
      const q = defCfg.quotes.hit[Math.floor(Math.random() * defCfg.quotes.hit.length)];
      this.setQuote(defender, q, 1.05);
    }

    // Luồng nhận lệnh vẫn chạy trong lúc khựng.
    const { ko, heavy, light } = COMBAT.hitstopTicks;
    this.hitstopTicks = Math.max(this.hitstopTicks, knockout ? ko : knockdown ? heavy : light);
    const shakeTime = knockdown ? 0.22 : 0.09;
    if (shakeTime >= this.shakeTimer) {
      this.shakeTimer = shakeTime;
      this.shakeIntensity = knockdown ? 10 : 5;
    }

    events.push({
      type: 'hit',
      attackerSlot: attacker.slot,
      defenderSlot: defender.slot,
      damage,
      isHeavy: knockdown,
      move,
      hitLevel,
      guardBroken,
      combo: attacker.comboCount,
      x: hitX,
      y: hitY,
    });
  }

  updateProjectiles(events) {
    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      const p = this.projectiles[i];
      const attacker = this.fighters[p.owner];
      const defender = this.fighters[p.owner === 'p1' ? 'p2' : 'p1'];

      p.life -= DT;
      if (p.trajectory === 'whip') {
        p.originX = attacker.x + attacker.facing * 50;
        p.originY = attacker.y - 126;
        if (!p.returning && Math.abs(p.x - p.originX) >= 420) {
          p.returning = true;
          p.vx = -p.facing * Math.abs(p.vx) * 1.1;
        }
        p.x += p.vx * DT;
        if (p.returning && (p.x - p.originX) * p.facing <= 45) {
          this.projectiles.splice(i, 1);
          continue;
        }
      } else if (p.trajectory === 'lob') {
        p.x += p.vx * DT;
        p.vy += LOB_GRAVITY * DT;
        p.y += p.vy * DT;
        if (p.y >= FLOOR_Y - 18) {
          this.effects.push({
            id: this.nextId++,
            kind: 'floor_dust',
            x: p.x,
            y: FLOOR_Y - 6,
            facing: p.facing,
            life: 0.4,
            maxLife: 0.4,
          });
          events.push({ type: 'floor_slam', slot: defender.slot });
          this.projectiles.splice(i, 1);
          continue;
        }
      } else if (p.trajectory === 'blast') {
        p.x = attacker.x + attacker.facing * 135;
        p.y = attacker.y - 126;
      } else {
        p.x += p.vx * DT;
      }

      const defCrouch = this.isCrouchingState(defender.state);
      const defTopY = defender.y - (defCrouch ? 110 : 202);
      const defBottomY = defender.y - 6;

      const hitX = Math.abs(p.x - defender.x) <= p.radius + 36;
      const hitY = p.y + p.radius >= defTopY && p.y - p.radius <= defBottomY;
      const canHit = hitX && hitY && this.isHittable(defender) && !p.hasHit && !p.returning;

      if (canHit) {
        const hitLevel =
          p.trajectory === 'low' ? 'LOW'
          : p.trajectory === 'lob' ? 'OVERHEAD'
          : 'HIGH';
        this.applyHit(attacker, defender, { ...p, hitLevel, move: 'projectile' }, events, p);
        if (p.trajectory === 'blast') {
          p.hasHit = true;
        } else if (p.trajectory === 'whip') {
          p.returning = true;
          p.vx = -p.facing * Math.abs(p.vx) * 1.15;
          p.hasHit = true;
        } else {
          this.projectiles.splice(i, 1);
          continue;
        }
      }

      if (p.life <= 0 || p.x < -80 || p.x > 1360) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  finishRound(winnerSlot, label, events) {
    this.phase = MatchPhase.ROUND_OVER;
    this.phaseTimer = 2.0;
    this.bannerText = label;
    this.roundWinner = winnerSlot;
    if (!winnerSlot) {
      this.replayRound = true;
      events.push({ type: 'draw', label });
      return;
    }
    if (winnerSlot === 'p1') this.p1Rounds += 1;
    else this.p2Rounds += 1;
    this.fighters.p1.roundsWon = this.p1Rounds;
    this.fighters.p2.roundsWon = this.p2Rounds;
    events.push({ type: 'ko', winnerSlot, label });
  }

  // Sau khi hết khựng: người thua rơi xuống sàn rồi nằm, người thắng xong đòn rồi mới ăn mừng.
  settleRoundOver(events) {
    const { p1, p2 } = this.fighters;
    for (const f of [p1, p2]) {
      if (f.state === FighterState.VICTORY || f.state === FighterState.DEFEAT) {
        this.updateFighterPhysics(f);
        continue;
      }
      const opponent = f === p1 ? p2 : p1;
      const lost = f.hp <= 0 || this.roundWinner === opponent.slot;
      if (f.state === FighterState.KNOCKDOWN) this.updateKnockdown(f, events);
      else this.updateFighterPhysics(f);

      if (lost) {
        if (f.state !== FighterState.KNOCKDOWN || f.kdStage === 'LIE' || f.kdStage === 'WAKEUP') {
          f.state = FighterState.DEFEAT;
          f.kdStage = 'LIE';
        }
        continue;
      }
      if (f.state === FighterState.KNOCKDOWN) continue;
      f.stateTime += DT;
      if (f.y < FLOOR_Y) continue;
      const opponentFalling = opponent.state === FighterState.KNOCKDOWN && opponent.kdStage === 'LAUNCH';
      if (this.roundWinner === f.slot && !opponentFalling) {
        f.state = FighterState.VICTORY;
        f.stateTime = 0;
      } else if (f.stateTime >= f.stateDuration) {
        f.state = FighterState.IDLE;
      }
    }
  }

  updateFighterPhysics(f) {
    if (
      f.y >= FLOOR_Y - 1 &&
      f.state !== FighterState.WALK &&
      f.state !== FighterState.DASH &&
      !(f.state === FighterState.KNOCKDOWN && f.kdStage === 'LAUNCH')
    ) {
      f.vx *= 0.84;
      if (Math.abs(f.vx) < 8) f.vx = 0;
    }

    f.x += f.vx * DT;
    f.vy += GRAVITY * DT;
    f.y += f.vy * DT;

    if (f.y >= FLOOR_Y) {
      f.y = FLOOR_Y;
      f.vy = 0;
    }

    f.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, f.x));
  }

  resolvePushbox() {
    const p1 = this.fighters.p1;
    const p2 = this.fighters.p2;
    if (p1.state === FighterState.KNOCKDOWN || p2.state === FighterState.KNOCKDOWN) return;
    if (Math.abs(p1.y - p2.y) > 95) return;
    const minDist = PUSHBOX_HALF_WIDTH * 2;
    const dx = p2.x - p1.x;
    const absDx = Math.abs(dx);
    if (absDx < minDist) {
      const overlap = (minDist - absDx) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      p1.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, p1.x - dir * overlap));
      p2.x = Math.max(STAGE_LEFT, Math.min(STAGE_RIGHT, p2.x + dir * overlap));
    }
  }

  getSnapshot() {
    return {
      tick: this.tick,
      phase: this.phase,
      round: this.round,
      roundTimer: Math.ceil(this.roundTimer),
      bannerText: this.bannerText,
      winnerSlot: this.winnerSlot,
      awards: this.awards,
      shakeTimer: Number(this.shakeTimer.toFixed(3)),
      shakeIntensity: this.shakeIntensity,
      cutscene: null,
      fighters: {
        p1: this.serializeFighter(this.fighters.p1),
        p2: this.serializeFighter(this.fighters.p2),
      },
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        owner: p.owner,
        fighterId: p.fighterId,
        style: p.style,
        trajectory: p.trajectory,
        x: Math.round(p.x),
        y: Math.round(p.y),
        originX: Math.round(p.originX),
        originY: Math.round(p.originY),
        facing: p.facing,
        radius: p.radius,
      })),
      effects: this.effects.map((e) => ({
        id: e.id,
        kind: e.kind,
        label: e.label || '',
        x: Math.round(e.x),
        y: Math.round(e.y),
        facing: e.facing || 1,
        life: Number(e.life.toFixed(3)),
        maxLife: e.maxLife,
      })),
    };
  }

  serializeFighter(f) {
    return {
      slot: f.slot,
      fighterId: f.fighterId,
      x: Math.round(f.x),
      y: Math.round(f.y),
      facing: f.facing,
      hp: Math.round(f.hp),
      comebackActive: f.hp > 0 && f.hp < MAX_HP * COMEBACK_HP_RATIO,
      delayedHp: Number(f.delayedHp.toFixed(1)),
      rage: Math.floor(f.rage),
      state: f.state,
      kdStage: f.kdStage,
      stateTime: Number(f.stateTime.toFixed(3)),
      stateDuration: f.stateDuration,
      comboCount: f.comboCount,
      hitFlash: Number(f.hitFlash.toFixed(3)),
      roundsWon: f.roundsWon,
      quoteText: f.quoteText,
      afterImages: f.afterImages.map((a) => ({
        x: Math.round(a.x),
        y: Math.round(a.y),
        facing: a.facing,
        life: Number(a.life.toFixed(2)),
      })),
    };
  }
}

// Mỗi đòn hoặc viên đạn chỉ được xét một lần, nếu không CPU mức thấp vẫn đỡ được nhờ thử lại mỗi tick.
function noticesThreat(me, key, chance) {
  if (chance >= 1) return true;
  if (me.aiNotice?.key !== key) me.aiNotice = { key, seen: Math.random() < chance };
  return me.aiNotice.seen;
}

// Không truyền mức thì CPU chơi hết sức, dùng cho giả lập cân bằng.
export function computeAIInput(engine, aiSlot = 'p2', levelId = 'hard') {
  const input = emptyInput();
  if (engine.phase !== MatchPhase.FIGHT || engine.hitstopTicks > 0) return input;

  const me = engine.fighters[aiSlot];
  const opp = engine.fighters[aiSlot === 'p1' ? 'p2' : 'p1'];
  const cfg = getFighterConfig(me.fighterId);
  const level = CPU_LEVELS[isCpuLevel(levelId) ? levelId : DEFAULT_CPU_LEVEL];
  const dist = opp.x - me.x;
  const absDist = Math.abs(dist);
  const towardKey = dist > 0 ? 'right' : 'left';
  const awayKey = dist > 0 ? 'left' : 'right';

  if (me.aiQueue && me.aiQueue.length > 0) {
    const step = me.aiQueue.shift();
    if (step) Object.assign(input, step);
    return input;
  }

  if (!engine.canAct(me.state)) {
    me.aiPlan = null;
    if (me.state === FighterState.JUMP && absDist < 240 && me.stateTime > 0.1 && Math.random() < 0.18 * level.combo) {
      input[towardKey] = Math.random() < 0.55;
      input.kick = true;
      return input;
    }
    if (engine.isAttackState(me.state) && !me.command && me.stateTime >= 0.06) {
      if ((me.state === FighterState.PUNCH_1 || me.state === FighterState.PUNCH_2) && Math.random() < 0.24 * level.combo) {
        input.punch = true;
      } else if (me.state === FighterState.KICK_1 && Math.random() < 0.22 * level.combo) {
        input.kick = true;
      }
    }
    return input;
  }

  // Đối thủ đang hồi đòn nặng: phản công ngay, kể cả khi đang định làm việc khác.
  const recovering = opp.stateTime > 0.2 &&
    (opp.state === FighterState.PUNCH_3 || opp.state === FighterState.KICK_2 || opp.state === FighterState.LOW_SWEEP);
  if (recovering && absDist <= cfg.stats.reach && Math.random() < CPU_TUNING.punish * level.combo) {
    me.aiPlan = null;
    input.punch = true;
    return input;
  }

  if (me.aiPlan && me.aiPlan.until > engine.tick) {
    for (const k of me.aiPlan.keys) input[k] = true;
    return input;
  }

  // Người đã chạm sàn không trúng đòn, nên đứng chờ họ dậy.
  if (opp.state === FighterState.KNOCKDOWN && (!level.juggles || opp.kdStage !== 'LAUNCH')) return input;
  if (level.pauseChance > 0 && Math.random() < level.pauseChance) {
    me.aiPlan = { keys: [], until: engine.tick + level.pauseTicks };
    return input;
  }

  const incoming = engine.projectiles.find(
    (p) => p.owner !== aiSlot && Math.abs(p.x - me.x) < 280 && (me.x - p.x) * p.vx > 0
  );
  if (!incoming && !engine.isAttackState(opp.state)) me.aiNotice = null;
  if (incoming && noticesThreat(me, incoming.id, level.defend)) {
    if (incoming.trajectory === 'low') {
      if (Math.random() < 0.55) {
        input.guard = true;
        input.down = true;
        me.aiPlan = { keys: ['guard', 'down'], until: engine.tick + 16 };
      } else {
        input.up = true;
      }
    } else if (incoming.trajectory === 'linear' && Math.random() < 0.5) {
      input.down = true;
      me.aiPlan = { keys: ['down'], until: engine.tick + 18 };
    } else {
      input.guard = true;
      me.aiPlan = { keys: ['guard'], until: engine.tick + 16 };
    }
    return input;
  }

  if (engine.isAttackState(opp.state) && absDist <= getFighterConfig(opp.fighterId).stats.reach + 36 &&
      noticesThreat(me, opp.state, level.defend)) {
    if ((opp.state === FighterState.LOW_SWEEP || opp.state === FighterState.LOW_PUNCH) && Math.random() < 0.52) {
      input.guard = true;
      input.down = true;
      me.aiPlan = { keys: ['guard', 'down'], until: engine.tick + 14 };
      return input;
    }
    if ((opp.state === FighterState.KICK_2 || opp.state === FighterState.PUNCH_3) && Math.random() < 0.4) {
      input.guard = true;
      me.aiPlan = { keys: ['guard'], until: engine.tick + 12 };
      return input;
    }
    if ((opp.state === FighterState.PUNCH_1 || opp.state === FighterState.PUNCH_2 || opp.state === FighterState.KICK_1) &&
        Math.random() < CPU_TUNING.guardString) {
      input.guard = true;
      me.aiPlan = { keys: ['guard'], until: engine.tick + 16 };
      return input;
    }
  }

  const throwable = opp.blockTicks <= 0 && opp.throwSafeTicks <= 0 && opp.y >= FLOOR_Y - 1 && !engine.inCombo(opp);
  const guarding = opp.state === FighterState.GUARD_HIGH || opp.state === FighterState.GUARD_LOW;
  if (absDist <= COMBAT.throw.range && throwable) {
    if (Math.random() < (guarding ? CPU_TUNING.throwGuarding : CPU_TUNING.throwNeutral) * level.combo) {
      input.guard = true;
      input.punch = true;
      return input;
    }
  }

  if (guarding && absDist > COMBAT.throw.range && absDist <= cfg.stats.reach + 60 &&
      Math.random() < CPU_TUNING.closeIn * level.combo) {
    input[towardKey] = true;
    me.aiPlan = { keys: [towardKey], until: engine.tick + 10 };
    return input;
  }

  if (absDist > cfg.stats.reach && absDist <= cfg.stats.reach + 60 && opp.state !== FighterState.IDLE && !guarding &&
      Math.random() < CPU_TUNING.poke * level.combo) {
    input.kick = true;
    return input;
  }

  if (absDist > cfg.stats.reach - 6) {
    const roll = Math.random();
    if (absDist > 260 && absDist < 540 && me.rage >= cfg.moves.special2.rageCost && roll < 0.028 * level.special) {
      me.aiQueue = [
        { down: true },
        { down: true, [towardKey]: true },
        { [towardKey]: true, kick: true },
      ];
      input.down = true;
      return input;
    }
    if (absDist > 220 && me.rage >= cfg.moves.special1.rageCost && roll < 0.045 * level.special) {
      me.aiQueue = [
        { down: true },
        { down: true, [towardKey]: true },
        { [towardKey]: true, punch: true },
      ];
      input.down = true;
      return input;
    }
    if (absDist > 190 && absDist < 310 && roll < 0.075) {
      // Nhảy phi cước áp sát!
      input.up = true;
      input[towardKey] = true;
      return input;
    }
    input[towardKey] = true;
    return input;
  }

  const roll = Math.random();
  if (roll < 0.24) {
    input.punch = true;
  } else if (roll < 0.39) {
    input.kick = true;
  } else if (roll < 0.48) {
    input.down = true;
    input.punch = true;
  } else if (roll < 0.57) {
    input.down = true;
    input.kick = true;
  } else if (roll < 0.57 + 0.05 * level.special && me.rage >= cfg.moves.special2.rageCost) {
    me.aiQueue = [
      { down: true },
      { down: true, [towardKey]: true },
      { [towardKey]: true, kick: true },
    ];
    input.down = true;
  } else if (roll < 0.67) {
    input.up = true;
    input[towardKey] = true;
  } else {
    const keys = roll < 0.78 ? [awayKey] : roll < 0.87 ? ['guard'] : ['down'];
    me.aiPlan = { keys, until: engine.tick + 8 };
    for (const k of keys) input[k] = true;
  }
  return input;
}
