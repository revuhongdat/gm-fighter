import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DT, FighterState, MatchPhase, emptyInput } from '../shared/constants.js';
import { FightingEngine } from '../shared/engine.js';
import { FIGHTER_LIST } from '../shared/fighters.js';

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
  assert.ok(mh.projectiles.some((p) => p.style === 'keyboard_throw'));
  stepFrames(mh, 40);
  mh.fighters.p1.state = FighterState.IDLE;
  mh.fighters.p1.rage = 100;
  stepFrames(mh, 1, { down: true });
  stepFrames(mh, 1, { right: true, kick: true });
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
  assert.ok(m.projectiles.some((p) => p.style === fighter.moves.special1.projectileStyle), `${fighter.id} skill 1 lỗi`);
  stepFrames(m, 45);
  m.fighters.p1.state = FighterState.IDLE;
  m.fighters.p1.rage = 100;
  stepFrames(m, 1, { down: true });
  stepFrames(m, 1, { right: true, kick: true });
  assert.ok(m.projectiles.some((p) => p.style === fighter.moves.special2.projectileStyle), `${fighter.id} skill 2 lỗi`);
  stepFrames(m, 45);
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

console.log('12) Đòn quật ngã khựng 4 tick, đỡ chỉ khựng 1 tick và tạo tia riêng');
{
  const m = duel('dat', 'hoang', 125);
  const hit = stepFrames(m, 1, { special2: true });
  assert.ok(hit.some(e => e.type === 'hit' && e.isHeavy));
  assert.ok(m.effects.some(e => e.kind === 'heavy_spark'));
  const time = m.roundTimer;
  const x = m.fighters.p2.x;
  stepFrames(m, 4);
  assert.equal(m.roundTimer, time);
  assert.equal(m.fighters.p2.x, x);
  stepFrames(m, 1);
  assert.equal(m.roundTimer, time - DT);
  assert.ok(m.fighters.p2.x > x);

  const guarded = duel('dat', 'hoang', 125);
  const block = stepFrames(guarded, 1, { special2: true }, { guard: true });
  assert.ok(block.some(e => e.type === 'block'));
  assert.ok(guarded.effects.some(e => e.kind === 'block_spark'));
  assert.equal(guarded.hitstopTicks, 1);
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

console.log('\n✅ TẤT CẢ UNIT TEST V2.0 (VÕ THUẬT, NHẢY ĐÁ, ĐÁNH DƯỚI, COMBO 2 SKILL, 12 TƯỚNG) ĐỀU PASS!');
