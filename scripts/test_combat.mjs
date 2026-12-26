// Luật nền combat: ngã sàn, combo, độ nặng, giữ thế đỡ và đòn vật.
import assert from 'node:assert/strict';
import { FLOOR_Y, MAX_HP, FighterState as S, MatchPhase, emptyInput } from '../shared/constants.js';
import { FightingEngine } from '../shared/engine.js';
import { FIGHTER_LIST } from '../shared/fighters.js';

const failures = [];
function test(name, fn) {
  try {
    fn();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  ✗ ${name}\n    ${error.message.split('\n').join('\n    ')}`);
  }
}

function run(m, n, p1 = {}, p2 = {}) {
  const events = [];
  for (let i = 0; i < n; i += 1) {
    events.push(...m.step({ p1: { ...emptyInput(), ...p1 }, p2: { ...emptyInput(), ...p2 } }));
  }
  return events;
}

function duel(p1Id = 'dat', p2Id = 'hoang', distance = 110) {
  const m = new FightingEngine(p1Id, p2Id);
  run(m, 130);
  assert.equal(m.phase, MatchPhase.FIGHT);
  m.fighters.p1.x = 500;
  m.fighters.p2.x = 500 + distance;
  return m;
}

function until(m, cond, p1 = {}, p2 = {}, max = 300) {
  const events = [];
  for (let i = 0; i < max; i += 1) {
    if (cond(m)) return events;
    events.push(...run(m, 1, p1, p2));
  }
  assert.fail(`Quá ${max} khung mà chưa đạt: ${cond}`);
}

const hits = (events) => events.filter((e) => e.type === 'hit');
const press = (i, every, key) => (i % every === 0 ? { [key]: true } : {});

console.log('Ngã sàn và combo');

test('nằm sàn miễn đòn', () => {
  for (const stage of ['BOUNCE', 'LIE', 'WAKEUP']) {
    const m = duel('linh', 'hoang', 120);
    const { p1, p2 } = m.fighters;
    assert.equal(hits(until(m, () => p2.kdStage === 'LAUNCH', { down: true, kick: true })).length, 1);
    until(m, () => p2.kdStage === stage && p1.state === S.IDLE && m.hitstopTicks === 0 || p2.kdStage === null);
    // Pha nảy ngắn hơn thời gian hồi của cú quét, nên đặt lại pha cần kiểm tra.
    if (p2.kdStage !== stage) Object.assign(p2, { state: S.KNOCKDOWN, kdStage: stage, kdTimer: 0.4 });
    p2.invulnTimer = 0;
    p2.kdTimer = Math.max(p2.kdTimer, 0.4);
    p1.x = p2.x - 100;
    const hp = p2.hp;
    const events = run(m, 20, { down: true, kick: true });
    assert.ok(events.some((e) => e.type === 'melee_swing' && e.state === S.LOW_SWEEP), `${stage}: phải ra cú quét`);
    assert.equal(hits(events).length, 0, `${stage}: không được trúng đòn`);
    assert.equal(p2.hp, hp);
  }
});

test('đạn bay qua người nằm', () => {
  const m = duel('dat', 'hoang', 300);
  const { p1, p2 } = m.fighters;
  p2.rage = 100;
  Object.assign(p1, { state: S.KNOCKDOWN, kdStage: 'LIE', kdTimer: 2 });
  run(m, 1, {}, { special1: true });
  until(m, () => m.projectiles.length > 0);
  let lastX = m.projectiles[0].x;
  for (let i = 0; i < 100 && m.projectiles.length; i += 1) {
    run(m, 1);
    if (m.projectiles.length) lastX = m.projectiles[0].x;
  }
  assert.equal(p1.kdStage, 'LIE');
  assert.equal(p1.hp, MAX_HP);
  assert.ok(lastX < p1.x - 100, `Đạn dừng ở ${lastX}`);
});

test('J-J-J và K-K là combo thật', () => {
  for (const [key, count] of [['punch', 3], ['kick', 2]]) {
    for (const { id } of FIGHTER_LIST) {
      for (const distance of [90, 110, 130]) {
        const m = duel(id, 'hoang', distance);
        const events = [];
        for (let i = 0; i < 90; i += 1) events.push(...run(m, 1, press(i, 6, key), { guard: i >= 9 }));
        assert.ok(hits(events).some((e) => e.combo === count), `${id} ${key} ở ${distance}`);
      }
    }
  }
});

test('giảm sát thương theo thứ tự đòn', () => {
  const m = duel('dat', 'hoang', 110);
  const events = [];
  for (let i = 0; i < 70; i += 1) events.push(...run(m, 1, press(i, 6, 'punch')));
  assert.deepEqual(hits(events).slice(0, 3).map((e) => e.damage), [7.5, 8.5, 10.2]);
});

test('combo dài giảm dần tới mức sàn', () => {
  const m = duel('dat', 'hoang', 110);
  const { p1, p2 } = m.fighters;
  const dealt = [];
  for (let i = 0; i < 9; i += 1) {
    const events = [];
    m.applyHit(p1, p2, { damage: 10, knockback: 0, hitstun: 0.3, hitLevel: 'HIGH', knockdown: false, move: 'punch' }, events);
    dealt.push(events[0].damage);
  }
  assert.deepEqual(dealt, [10, 10, 8.5, 7, 5.5, 4.5, 3.5, 3, 3]);
});

test('đếm lại khi đối thủ thoát', () => {
  const m = duel('dat', 'hoang', 100);
  assert.equal(hits(run(m, 60, { punch: true })).length, 1);
  assert.equal(m.fighters.p2.state, S.IDLE);
  m.fighters.p2.x = m.fighters.p1.x + 100;
  assert.equal(hits(run(m, 20, { punch: true })).length, 0, 'Giữ nút không đấm tiếp');
  run(m, 1);
  assert.equal(hits(run(m, 20, { punch: true }))[0].combo, 1);
  assert.equal(m.fighters.p1.comboCount, 1);
});

test('giới hạn hất tung', () => {
  for (const [launches, expected] of [[1, 1], [2, 0]]) {
    const m = duel('dat', 'hoang', 100);
    const { p2 } = m.fighters;
    Object.assign(p2, { state: S.KNOCKDOWN, kdStage: 'LAUNCH', launches, y: FLOOR_Y - 90, vy: -500, vx: 0 });
    const events = hits(run(m, 12, { kick: true }));
    assert.equal(events.length, expected, `đã hất ${launches} lần`);
    if (expected) assert.deepEqual([p2.state, p2.kdStage, p2.launches], [S.KNOCKDOWN, 'LAUNCH', 2]);
  }
});

test('không khoá được bằng quét chân', () => {
  for (const id of ['dat', 'hoang', 'uyen', 'linh']) {
    const m = duel(id, 'hoang', 120);
    const { p1, p2 } = m.fighters;
    let count = 0;
    for (let i = 0; i < 600; i += 1) {
      const far = p2.x - p1.x > 185;
      const input = far ? { right: true } : { down: true, ...press(i, 3, 'kick') };
      count += hits(run(m, 1, input, count ? { guard: true, down: true } : {})).length;
    }
    assert.equal(count, 1, id);
  }
});

console.log('Độ nặng và K.O.');

const firstOf = (type) => (m, p1, p2 = {}) => {
  for (let i = 0; i < 60; i += 1) {
    const event = run(m, 1, p1, p2).find((e) => e.type === type);
    if (event) return event;
  }
  assert.fail(`Không có sự kiện ${type}`);
};
const nextHit = firstOf('hit');
const nextBlock = firstOf('block');

test('khựng theo loại đòn', () => {
  const light = duel();
  nextHit(light, { punch: true });
  assert.equal(light.hitstopTicks, 5);
  const heavy = duel();
  nextHit(heavy, { down: true, kick: true });
  assert.equal(heavy.hitstopTicks, 9);
  const blocked = duel();
  nextBlock(blocked, { punch: true }, { guard: true });
  assert.equal(blocked.hitstopTicks, 3);
});

test('K.O. giữ tư thế rồi mới ngã', () => {
  const m = duel();
  const { p1, p2 } = m.fighters;
  p2.hp = 3;
  nextHit(m, { punch: true });
  assert.equal(m.hitstopTicks, 24);
  assert.deepEqual([p2.hp, p2.state, p2.kdStage, p1.state], [0, S.KNOCKDOWN, 'LAUNCH', S.PUNCH_1]);
  const x = p2.x;
  run(m, 24);
  assert.deepEqual([p2.x, p2.kdStage, p1.state], [x, 'LAUNCH', S.PUNCH_1], 'Đứng yên trong lúc khựng');
  until(m, () => p2.kdStage !== 'LAUNCH' || p1.state === S.VICTORY);
  assert.notEqual(p2.kdStage, 'LAUNCH', 'Người thắng chờ đối thủ chạm sàn mới ăn mừng');
  until(m, () => p2.state === S.DEFEAT);
  assert.deepEqual([p1.state, p2.kdStage, m.phase], [S.VICTORY, 'LIE', MatchPhase.ROUND_OVER]);
  until(m, () => m.phase !== MatchPhase.ROUND_OVER);
  assert.equal(m.round, 2);
});

test('hai bên cùng K.O.', () => {
  const m = duel('dat', 'dat');
  const { p1, p2 } = m.fighters;
  p1.hp = 3;
  p2.hp = 3;
  run(m, 30, { punch: true }, { punch: true });
  assert.equal(m.phase, MatchPhase.ROUND_OVER);
  until(m, () => p1.state === S.DEFEAT && p2.state === S.DEFEAT);
  assert.deepEqual([p1.kdStage, p2.kdStage], ['LIE', 'LIE']);
  until(m, () => m.phase === MatchPhase.FIGHT);
  assert.equal(m.round, 1);
  assert.deepEqual([m.p1Rounds, m.p2Rounds], [0, 0]);
});

test('hết giờ', () => {
  const m = duel();
  m.fighters.p2.hp = 100;
  m.roundTimer = 0.01;
  run(m, 5);
  assert.deepEqual([m.fighters.p1.state, m.fighters.p2.state], [S.VICTORY, S.DEFEAT]);
});

test('hết giờ khi người thua đang bay: rơi xuống rồi nằm', () => {
  const m = duel();
  const { p1, p2 } = m.fighters;
  nextHit(m, { down: true, kick: true });
  until(m, () => m.hitstopTicks === 0);
  run(m, 5);
  m.roundTimer = 0.01;
  run(m, 1);
  assert.deepEqual([m.phase, p2.state, p2.kdStage], [MatchPhase.ROUND_OVER, S.KNOCKDOWN, 'LAUNCH']);
  until(m, () => p2.state === S.DEFEAT);
  assert.deepEqual([p1.state, p2.y, p2.kdStage], [S.VICTORY, FLOOR_Y, 'LIE']);
});

test('move đúng loại', () => {
  for (const [input, move] of [
    [{ punch: true }, 'punch'],
    [{ down: true, punch: true }, 'punch'],
    [{ kick: true }, 'kick'],
    [{ down: true, kick: true }, 'sweep'],
    [{ special1: true }, 'projectile'],
  ]) {
    assert.equal(nextHit(duel(), input).move, move);
    const guard = { guard: true, down: Boolean(input.down) };
    assert.equal(nextBlock(duel(), input, guard).move, move, `đỡ ${move}`);
  }
});

console.log('Giữ thế đỡ');

test('giữ thế đỡ theo loại đòn', () => {
  const light = duel();
  nextBlock(light, { punch: true }, { guard: true });
  assert.equal(light.fighters.p2.blockTicks, 10);
  const heavy = duel();
  nextBlock(heavy, { down: true, kick: true }, { guard: true, down: true });
  assert.equal(heavy.fighters.p2.blockTicks, 12);
});

test('giữ đúng số khung rồi mới cử động được', () => {
  const m = duel();
  const { p2 } = m.fighters;
  nextBlock(m, { punch: true }, { guard: true });
  run(m, 3 + 9, {}, { right: true });
  assert.equal(p2.state, S.GUARD_HIGH);
  run(m, 2, {}, { right: true });
  assert.equal(p2.state, S.WALK);
});

test('đổi thế trong lúc bị giữ', () => {
  const m = duel();
  nextBlock(m, { punch: true }, { guard: true });
  run(m, 5, {}, { guard: true, down: true });
  assert.ok(m.fighters.p2.blockTicks > 0);
  assert.equal(m.fighters.p2.state, S.GUARD_LOW);
});

test('nhả nút vẫn đỡ', () => {
  const m = duel();
  const { p1, p2 } = m.fighters;
  nextBlock(m, { punch: true }, { guard: true });
  p2.blockTicks = 40;
  const events = [];
  for (let i = 0; i < 40 && !events.some((e) => e.type === 'block' || e.type === 'hit'); i += 1) {
    events.push(...run(m, 1, press(i, 4, 'punch')));
  }
  assert.equal(p1.state, S.PUNCH_2);
  assert.deepEqual(events.filter((e) => e.type === 'block' || e.type === 'hit').map((e) => e.type), ['block']);
});

test('không đánh, nhảy, lướt được khi bị giữ', () => {
  for (const input of [{ punch: true }, { up: true }, { guard: true, right: true }, { kick: true }]) {
    const m = duel();
    const { p2 } = m.fighters;
    nextBlock(m, { punch: true }, { guard: true });
    p2.blockTicks = 30;
    for (let i = 0; i < 25; i += 1) {
      run(m, 1, {}, i % 2 ? input : {});
      assert.ok(p2.state === S.GUARD_HIGH || p2.state === S.GUARD_LOW, `${Object.keys(input)} → ${p2.state}`);
    }
  }
});

test('trúng đòn phá đỡ thì hết bị giữ', () => {
  const m = duel();
  nextBlock(m, { punch: true }, { guard: true });
  until(m, () => m.fighters.p1.state === S.IDLE, {}, { guard: true });
  m.fighters.p2.blockTicks = 30;
  nextHit(m, { down: true, punch: true }, { guard: true });
  assert.equal(m.fighters.p2.blockTicks, 0);
});

test('quét bị đỡ thì bị phản', () => {
  const m = duel();
  const { p1, p2 } = m.fighters;
  nextBlock(m, { down: true, kick: true }, { guard: true, down: true });
  until(m, () => p2.blockTicks === 0, {}, { guard: true, down: true });
  assert.equal(p1.state, S.LOW_SWEEP);
  for (let i = 0; ; i += 1) {
    assert.ok(i < 30 && p1.state === S.LOW_SWEEP, 'Đạt đã hồi trước khi bị phản');
    if (hits(run(m, 1, {}, { punch: true })).length) break;
  }
});

if (failures.length) {
  console.log(`\n❌ ${failures.length} test combat chưa qua: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\n✅ TEST NỀN COMBAT ĐỀU PASS!');
