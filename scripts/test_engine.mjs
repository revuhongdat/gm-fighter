import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { COMEBACK_DAMAGE_BONUS, COMEBACK_HP_RATIO, CPU_LEVELS, DT, MAX_HP, FighterState, MatchPhase, emptyInput } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { FIGHTER_LIST, getFighterConfig } from '../shared/fighters.js';

const CLIENT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../client');

function stepFrames(engine, frames, p1Input = {}, p2Input = {}) {
  const all = [];
  for (let i = 0; i < frames; i += 1) {
    const evs = engine.step({
      p1: { ...emptyInput(), ...p1Input },
      p2: { ...emptyInput(), ...p2Input },
    });
    if (evs.length) all.push(...evs);
  }
  return all;
}

function duel(p1Id = 'dat', p2Id = 'hoang', distance = 115) {
  const m = new FightingEngine(p1Id, p2Id);
  stepFrames(m, 130);
  m.fighters.p1.x = 500;
  m.fighters.p2.x = 500 + distance;
  return m;
}

console.log('1) Bấm J, K, U đơn lẻ CHỈ ra đấm tay / đá chân võ thuật, KHÔNG bắn chưởng');
{
  const m = duel('dat', 'hoang', 360);
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { punch: true });
  assert.equal(m.fighters.p1.state, FighterState.PUNCH_1);
  assert.equal(m.projectiles.length, 0);
  stepFrames(m, 25);
  stepFrames(m, 1, { kick: true });
  assert.equal(m.fighters.p1.state, FighterState.KICK_1);
  assert.equal(m.projectiles.length, 0);
  stepFrames(m, 35);
  stepFrames(m, 1, { special: true }); // U đơn lẻ không có combo direction!
  assert.equal(m.fighters.p1.state, FighterState.PUNCH_1);
  assert.equal(m.projectiles.length, 0);
}

console.log('2) Đấm nối 3 nhịp (PUNCH_1 -> PUNCH_2 -> PUNCH_3 móc ngã sàn)');
{
  const m = duel('dat', 'hoang', 110);
  const swings = [];
  for (let i = 0; i < 85; i += 1) {
    const evs = m.step({ p1: { punch: i === 0 || i === 10 || i === 28 } });
    for (const e of evs) if (e.type === 'melee_swing') swings.push(e.state);
  }
  assert.deepEqual(swings, [FighterState.PUNCH_1, FighterState.PUNCH_2, FighterState.PUNCH_3]);
  assert.equal(m.fighters.p2.state, FighterState.KNOCKDOWN, 'Đấm móc nhịp 3 phải hất ngã đối thủ');
}

console.log('3) Đánh dưới S+J/S+K phá Đỡ đứng, bị chặn bởi Ngồi đỡ & quật ngã 4 pha');
{
  // S+K phá Đỡ đứng (GUARD_HIGH)
  const m = duel('trieu', 'hoang', 120);
  const hp0 = m.fighters.p2.hp;
  const evs = stepFrames(m, 22, { down: true, kick: true }, { guard: true });
  assert.ok(evs.some((e) => e.type === 'hit' && e.guardBroken === 'LOW'), 'S+K phải phá Đỡ đứng');
  assert.ok(m.fighters.p2.hp < hp0);
  assert.equal(m.fighters.p2.state, FighterState.KNOCKDOWN);
  assert.equal(m.fighters.p2.kdStage, 'LAUNCH');

  // Kiểm tra đủ 4 pha LAUNCH -> BOUNCE -> LIE -> WAKEUP -> IDLE
  const seen = new Set(['LAUNCH']);
  for (let i = 0; i < 160; i += 1) {
    stepFrames(m, 1);
    if (m.fighters.p2.kdStage) seen.add(m.fighters.p2.kdStage);
    if (m.fighters.p2.state === FighterState.IDLE && seen.has('WAKEUP')) break;
  }
  assert.deepEqual([...seen], ['LAUNCH', 'BOUNCE', 'LIE', 'WAKEUP']);
  assert.equal(m.fighters.p2.state, FighterState.IDLE);

  // S+K bị chặn bởi Ngồi đỡ (GUARD_LOW)
  const m2 = duel('trieu', 'hoang', 120);
  const blocked = stepFrames(m2, 22, { down: true, kick: true }, { guard: true, down: true });
  assert.ok(blocked.some((e) => e.type === 'block'));
}

console.log('4) Nhảy phi cước (W+K) & Đá xoay trên không (W+Tới+K) phá Ngồi đỡ (OVERHEAD)');
{
  const m = duel('hoang', 'dat', 125);
  stepFrames(m, 1, { up: true });
  stepFrames(m, 8);
  stepFrames(m, 1, { kick: true }, { guard: true, down: true });
  assert.equal(m.fighters.p1.state, FighterState.AIR_KICK);
  const evs = stepFrames(m, 18, {}, { guard: true, down: true });
  assert.ok(evs.some((e) => e.type === 'hit' && e.guardBroken === 'OVERHEAD'), 'Nhảy phi cước phải phá Ngồi đỡ');

  const m2 = duel('hoang', 'dat', 135);
  stepFrames(m2, 1, { up: true, right: true });
  stepFrames(m2, 8);
  stepFrames(m2, 1, { right: true, kick: true }, { guard: true, down: true });
  assert.equal(m2.fighters.p1.state, FighterState.AIR_ROUNDHOUSE);
  const evs2 = stepFrames(m2, 20, {}, { guard: true, down: true });
  assert.ok(evs2.some((e) => e.type === 'hit' && e.guardBroken === 'OVERHEAD'));
}

console.log('5) Ngồi (S) cúi né được đạn linear tầm cao');
{
  const m = duel('trieu', 'dat', 450);
  m.fighters.p1.rage = 60;
  stepFrames(m, 1, { down: true }, { down: true });
  stepFrames(m, 1, { down: true, right: true }, { down: true });
  stepFrames(m, 1, { right: true, punch: true }, { down: true });
  assert.ok(m.projectiles.some((p) => p.style === 'tws_earbuds'));
  const hp0 = m.fighters.p2.hp;
  stepFrames(m, 70, {}, { down: true });
  assert.equal(m.fighters.p2.hp, hp0, 'Ngồi xuống phải cúi né được đạn ngang tầm cao');
}

console.log('6) Đạt: ↓→+J Phi Chuột Dây (kéo đối thủ lại gần) & ↓→+K Ngón Tay Thối (đánh ngã)');
{
  const m = duel('dat', 'hoang', 320);
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { down: true });
  stepFrames(m, 1, { down: true, right: true });
  stepFrames(m, 1, { right: true, punch: true });
  assert.equal(m.fighters.p1.state, FighterState.SPECIAL_1);
  stepFrames(m, 8);
  assert.ok(m.projectiles.some((p) => p.style === 'wired_mouse' && p.trajectory === 'whip'));
  const xBefore = m.fighters.p2.x;
  stepFrames(m, 35);
  assert.ok(m.fighters.p2.x < xBefore - 10, `Chuột dây phải kéo Hoàng lại gần Đạt (${xBefore} -> ${m.fighters.p2.x})`);

  // Skill 2: Ngón Tay Thối (←→+K)
  m.fighters.p1.x = 500;
  m.fighters.p2.x = 640;
  m.fighters.p1.state = FighterState.IDLE;
  m.fighters.p2.state = FighterState.IDLE;
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { left: true });
  stepFrames(m, 1, { right: true, kick: true });
  assert.equal(m.fighters.p1.state, FighterState.SPECIAL_2);
  stepFrames(m, 14);
  assert.ok(m.projectiles.some((p) => p.style === 'middle_finger' && p.trajectory === 'blast'));
  stepFrames(m, 8);
  assert.equal(m.fighters.p2.state, FighterState.KNOCKDOWN);
}

console.log('7) Triều (TWS + Quăng Tạ parabol) & Hoàng (Bàn Phím + Ấm Nước parabol)');
{
  const mt = duel('trieu', 'hoang', 380);
  mt.fighters.p1.rage = 100;
  stepFrames(mt, 1, { down: true });
  stepFrames(mt, 1, { right: true, kick: true });
  assert.ok(mt.projectiles.some((p) => p.style === 'dumbbell_lob' && p.trajectory === 'lob'));
  const y0 = mt.projectiles[0].y;
  stepFrames(mt, 5);
  assert.ok(mt.projectiles[0].y < y0, 'Quả tạ phải bay vòng cung lên trên trước khi rơi');

  const mh = duel('hoang', 'dat', 380);
  mh.fighters.p1.rage = 100;
  stepFrames(mh, 1, { down: true });
  stepFrames(mh, 1, { right: true, punch: true });
  stepFrames(mh, 8);
  assert.ok(mh.projectiles.some((p) => p.style === 'keyboard_throw'));
  stepFrames(mh, 40);
  mh.fighters.p1.state = FighterState.IDLE;
  mh.fighters.p1.rage = 100;
  stepFrames(mh, 1, { down: true });
  stepFrames(mh, 1, { right: true, kick: true });
  stepFrames(mh, 11);
  assert.ok(mh.projectiles.some((p) => p.style === 'kettle_throw' && p.trajectory === 'lob'));
}

console.log('8) Kiểm tra đủ 12 nhân vật: tài nguyên ảnh tồn tại (>500B), Skill 1, Skill 2 và vô hiệu hóa chiêu kết liễu');
assert.equal(FIGHTER_LIST.length, 12);
for (const fighter of FIGHTER_LIST) {
  for (const [name, url] of Object.entries(fighter.assets)) {
    const filePath = path.join(CLIENT_DIR, url.replace(/^\//, ''));
    assert.ok(fs.existsSync(filePath), `Thiếu file ${name} của ${fighter.id}: ${filePath}`);
    assert.ok(fs.statSync(filePath).size > 500, `File ${name} của ${fighter.id} quá nhỏ`);
  }
  const m = duel(fighter.id, fighter.id === 'gam' ? 'thanh' : 'gam', 320);
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { down: true });
  stepFrames(m, 1, { right: true, punch: true });
  stepFrames(m, Math.ceil((fighter.moves.special1.startup || 0) / DT));
  assert.ok(m.projectiles.some((p) => p.style === fighter.moves.special1.projectileStyle), `${fighter.id} skill 1 lỗi`);
  stepFrames(m, 45);
  while (m.hitstopTicks > 0) stepFrames(m, 1);
  m.fighters.p1.state = FighterState.IDLE;
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { down: true });
  stepFrames(m, 1, { right: true, kick: true });
  stepFrames(m, Math.ceil((fighter.moves.special2.startup || 0) / DT));
  assert.ok(m.projectiles.some((p) => p.style === fighter.moves.special2.projectileStyle), `${fighter.id} skill 2 lỗi`);
  stepFrames(m, 45);
  while (m.hitstopTicks > 0) stepFrames(m, 1);
  m.fighters.p1.state = FighterState.IDLE;
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { super: true });
  assert.equal(m.phase, MatchPhase.FIGHT);
  assert.equal(m.fighters.p1.rage, 100);
}

console.log('9) Nút chiêu cảm ứng ở cả hai hướng, trừ Nộ đúng một lần khi giữ');
for (const slot of ['p1', 'p2']) {
  for (const index of [1, 2]) {
    const m = duel('dat', 'hoang', 360);
    const f = m.fighters[slot];
    const key = `special${index}`;
    const move = FIGHTER_LIST.find((fighter) => fighter.id === f.fighterId).moves[key];
    const input = { [slot]: { [key]: true } };
    f.rage = 100;
    const events = m.step(input);
    assert.equal(f.state, FighterState[`SPECIAL_${index}`]);
    assert.equal(f.rage, 100 - move.rageCost);
    assert.ok(events.some((e) => e.type === 'special_cast' && e.slot === slot && e.style === move.projectileStyle));
    // Giữ tới khi hết thời gian hồi cũng không được tự tung chiêu lần nữa.
    for (let i = 0; i < 60; i++) {
      assert.ok(!m.step(input).some((e) => e.type === 'special_cast'));
    }
  }
}

console.log('10) Chiêu cảm ứng tuân thủ Nộ, trạng thái trên không và thời điểm nối đòn');
{
  const m = duel('dat', 'hoang', 360);
  m.fighters.p1.rage = 0;
  stepFrames(m, 1, { special1: true }, { up: true });
  assert.equal(m.fighters.p1.state, FighterState.IDLE, 'Thiếu Nộ không được tự chuyển sang đấm');
  stepFrames(m, 1, {}, { special2: true });
  assert.equal(m.fighters.p2.state, FighterState.JUMP);
  assert.equal(m.fighters.p2.command, null, 'Đang nhảy không được lưu lệnh tung chiêu');
  assert.equal(m.projectiles.length, 0);

  // Chạm và nhả ngay sau đòn đấm, chiêu chỉ ra khi đủ thời gian nối đòn.
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { punch: true });
  stepFrames(m, 1, { special2: true });
  assert.equal(m.fighters.p1.state, FighterState.PUNCH_1);
  stepFrames(m, 4);
  assert.equal(m.fighters.p1.state, FighterState.SPECIAL_2);
}

console.log('11) Giữ hướng chéo khi đang hồi đòn, tự nhảy một lần khi được phép');
{
  const m = duel('linh', 'hoang', 520);
  stepFrames(m, 1, { kick: true });
  const firstX = m.fighters.p1.x;
  const held = { up: true, right: true };
  const events = stepFrames(m, 84, held);
  assert.equal(events.filter(e => e.type === 'jump' && e.slot === 'p1').length, 1);
  assert.ok(m.fighters.p1.x > firstX);
  stepFrames(m, 1);
  const jump = stepFrames(m, 1, { up: true, left: true });
  assert.ok(jump.some(e => e.type === 'jump'));
  assert.ok(m.fighters.p1.vx < 0);
}

console.log('12) Đòn quật ngã khựng 9 khung, đỡ khựng 3 khung và tạo tia riêng');
{
  const m = duel('dat', 'hoang', 125);
  stepFrames(m, 1, { special2: true });
  let hit = [];
  for (let i = 0; i < 14 && !hit.some(e => e.type === 'hit'); i += 1) hit = stepFrames(m, 1);
  assert.ok(hit.some(e => e.type === 'hit' && e.isHeavy));
  assert.ok(m.effects.some(e => e.kind === 'heavy_spark'));
  const time = m.roundTimer;
  const x = m.fighters.p2.x;
  stepFrames(m, 9);
  assert.equal(m.roundTimer, time);
  assert.equal(m.fighters.p2.x, x);
  stepFrames(m, 1);
  assert.equal(m.roundTimer, time - DT);
  assert.ok(m.fighters.p2.x > x);

  const guarded = duel('dat', 'hoang', 125);
  stepFrames(guarded, 1, { special2: true }, { guard: true });
  let block = [];
  for (let i = 0; i < 14 && !block.some(e => e.type === 'block'); i += 1) block = stepFrames(guarded, 1, {}, { guard: true });
  assert.ok(block.some(e => e.type === 'block'));
  assert.ok(guarded.effects.some(e => e.kind === 'block_spark'));
  assert.equal(guarded.hitstopTicks, 3);
}

console.log('13) Trân Châu bắn 3 viên, có tầm giới hạn và cúi né được');
for (const [distance, crouch, shouldHit] of [[350, false, true], [350, true, false], [680, false, false]]) {
  const m = duel('thanh', 'dat', distance);
  const defense = crouch ? { down: true } : {};
  stepFrames(m, 1, {}, defense);
  const events = stepFrames(m, 1, { special1: true }, defense);
  events.push(...stepFrames(m, 100, {}, defense));
  assert.equal(events.filter(e => e.type === 'projectile_pop').length, 3);
  assert.equal(events.some(e => e.type === 'hit'), shouldHit);
  assert.equal(m.projectiles.length, 0);
}

console.log('14) Sáu chiêu có báo trước và có cách phòng thủ ở cả hai phía');
const counters = [
  ['dat', 1, 310, { down: true }, 'dodge'],
  ['dat', 2, 135, { guard: true }, 'guard'],
  ['hoang', 1, 480, { down: true }, 'dodge'],
  ['hoang', 2, 365, { guard: true }, 'guard'],
  ['linh', 1, 720, { down: true }, 'dodge'],
  ['linh', 2, 450, { guard: true }, 'guard'],
];
for (const [id, index, distance, defense, result] of counters) {
  for (const slot of ['p1', 'p2']) {
    const other = slot === 'p1' ? 'p2' : 'p1';
    const opponent = id === 'dat' ? 'hoang' : 'dat';
    for (const defend of [false, true]) {
      const m = slot === 'p1' ? duel(id, opponent, distance) : duel(opponent, id, distance);
      m.fighters.p1.x = 240;
      m.fighters.p2.x = 240 + distance;
      m.fighters[slot].rage = 100;
      const input = defend ? defense : {};
      const config = FIGHTER_LIST.find(f => f.id === id).moves[`special${index}`];
      const startup = m.step({ [slot]: { [`special${index}`]: true }, [other]: input });
      assert.ok(startup.some(e => e.type === 'special_cast' && e.windup > 0));
      for (let i = 1; i < Math.ceil(config.startup / DT); i++) {
        m.step({ [other]: input });
        assert.equal(m.projectiles.length, 0, `${id} phóng trước lúc báo chiêu`);
      }
      const events = [];
      for (let i = 0; i < 100; i++) events.push(...m.step({ [other]: input }));
      assert.ok(events.some(e => e.type === 'special_release'));
      assert.equal(events.some(e => e.type === 'hit' && e.attackerSlot === slot), !defend, `${id} chiêu ${index} ${slot}`);
      assert.equal(events.some(e => e.type === 'block'), defend && result === 'guard');
    }
  }
}

for (const [id, distance, dir] of [['hoang', 365, 'right'], ['linh', 450, 'left']]) {
  const m = duel(id, 'dat', distance);
  m.fighters.p1.x = 190;
  m.fighters.p2.x = 190 + distance;
  const events = stepFrames(m, 1, { special2: true }, { [dir]: true });
  events.push(...stepFrames(m, 40, {}, { [dir]: true }), ...stepFrames(m, 39));
  assert.ok(events.some(e => e.type === 'special_release'));
  assert.equal(events.some(e => e.type === 'hit'), false);
}

console.log('15) Có thể ngắt Bão Màu trước lúc phóng và phản công Đạt sau khi lùi né');
{
  const m = duel('linh', 'dat', 125);
  const events = stepFrames(m, 1, { special2: true }, { punch: true });
  events.push(...stepFrames(m, 40));
  assert.ok(events.some(e => e.type === 'hit' && e.defenderSlot === 'p1'));
  assert.ok(events.every(e => e.type !== 'special_release' || e.slot !== 'p1'));

  const whiff = duel('dat', 'linh', 145);
  const dodge = stepFrames(whiff, 1, { special2: true }, { right: true });
  dodge.push(...stepFrames(whiff, 21, {}, { right: true }));
  dodge.push(...stepFrames(whiff, 1, {}, { left: true, guard: true }));
  dodge.push(...stepFrames(whiff, 12, {}, { left: true }));
  assert.equal(whiff.fighters.p1.state, FighterState.SPECIAL_2);
  dodge.push(...stepFrames(whiff, 1, {}, { punch: true }));
  dodge.push(...stepFrames(whiff, 12));
  assert.ok(dodge.every(e => e.type !== 'hit' || e.attackerSlot !== 'p1'), 'Đòn tầm gần phải hụt khi lùi ra ngoài');
  assert.ok(dodge.some(e => e.type === 'hit' && e.attackerSlot === 'p2'), 'Linh phải có thể áp sát phản công');
}

console.log('16) Máu 360, Nộ tăng chậm và chỉ gỡ thế khi dưới 30% máu');
{
  const idle = duel('dat', 'hoang', 540);
  assert.equal(idle.fighters.p1.hp, 360);
  const initialRage = idle.fighters.p1.rage;
  stepFrames(idle, 60);
  assert.ok(Math.abs(idle.fighters.p1.rage - initialRage - 2.25) < 1e-8);
  const threshold = MAX_HP * COMEBACK_HP_RATIO;
  const punch = getFighterConfig('dat').stats.punchDamage;
  const boosted = Math.round(punch * (1 + COMEBACK_DAMAGE_BONUS) * 100) / 100;
  for (const [hp, guard, expected] of [[threshold, false, punch], [threshold - 1, false, boosted], [threshold - 1, true, punch * 0.2]]) {
    const m = duel('dat', 'hoang', 125);
    m.fighters.p1.hp = hp;
    const events = stepFrames(m, 10, { punch: true }, { guard });
    assert.equal(m.getSnapshot().fighters.p1.comebackActive, hp < threshold);
    if (guard) assert.ok(events.some(e => e.type === 'block'));
    else assert.equal(events.find(e => e.type === 'hit')?.damage, expected);
    assert.ok(Math.abs(m.fighters.p2.hp - (MAX_HP - expected)) < 1e-8);
  }

  const both = duel('dat', 'dat', 125);
  both.fighters.p1.hp = threshold;
  both.fighters.p2.hp = threshold;
  const hits = stepFrames(both, 10, { punch: true }, { punch: true }).filter(e => e.type === 'hit');
  assert.equal(hits.length, 2);
  assert.equal(hits[0].damage, hits[1].damage, 'Đòn trúng cùng tick không được kích gỡ thế cho riêng người đánh sau');
}

console.log('17) CPU Dễ thua Vừa, Vừa thua Khó, và không nhận mức lạ');
{
  // Seed cố định để kết quả không đổi giữa các lần chạy.
  const random = Math.random;
  let seed = 20261226;
  Math.random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const winRate = (weak, strong) => {
    let wins = 0;
    let games = 0;
    for (const [i, a] of FIGHTER_LIST.entries()) {
      const b = FIGHTER_LIST[(i + 5) % FIGHTER_LIST.length];
      for (const slot of ['p1', 'p2']) {
        const m = new FightingEngine(a.id, b.id);
        for (let t = 0; t < 40_000 && m.phase !== MatchPhase.MATCH_OVER; t += 1) {
          m.step({
            p1: computeAIInput(m, 'p1', slot === 'p1' ? strong : weak),
            p2: computeAIInput(m, 'p2', slot === 'p2' ? strong : weak),
          });
        }
        assert.equal(m.phase, MatchPhase.MATCH_OVER);
        wins += Number(m.winnerSlot === slot);
        games += 1;
      }
    }
    return wins / games;
  };
  try {
    assert.deepEqual(Object.keys(CPU_LEVELS), ['easy', 'normal', 'hard']);
    assert.ok(winRate('easy', 'normal') >= 0.7, 'Mức Vừa phải thắng rõ mức Dễ');
    assert.ok(winRate('normal', 'hard') >= 0.7, 'Mức Khó phải thắng rõ mức Vừa');
    const m = duel('dat', 'hoang', 300);
    for (const level of ['constructor', '', null]) assert.ok(computeAIInput(m, 'p2', level));
  } finally {
    Math.random = random;
  }
}

console.log('\n✅ TẤT CẢ UNIT TEST V2.0 (VÕ THUẬT, NHẢY ĐÁ, ĐÁNH DƯỚI, COMBO 2 SKILL, 12 TƯỚNG) ĐỀU PASS!');
