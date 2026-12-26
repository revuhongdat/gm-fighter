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
    m.applyHit(p1, p2, 100 / 10, 0, 0.3, 'HIGH', false, events);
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

if (failures.length) {
  console.log(`\n❌ ${failures.length} test combat chưa qua: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\n✅ TEST NỀN COMBAT ĐỀU PASS!');
