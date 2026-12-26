// Luật nền combat: ngã sàn, combo, độ nặng, giữ thế đỡ và đòn vật.
import assert from 'node:assert/strict';
import { FLOOR_Y, MAX_HP, FighterState as S, MatchPhase, emptyInput } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { FIGHTER_LIST, getFighterConfig } from '../shared/fighters.js';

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
  const punch = getFighterConfig('dat').stats.punchDamage;
  const m = duel('dat', 'hoang', 110);
  const events = [];
  for (let i = 0; i < 70; i += 1) events.push(...run(m, 1, press(i, 6, 'punch')));
  assert.deepEqual(hits(events).slice(0, 3).map((e) => e.damage), [punch, punch + 1, Math.round((punch + 4.5) * 85) / 100]);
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

console.log('Đòn vật');

const THROW = { guard: true, punch: true };
const thrown = (m, p2 = {}) => {
  const events = run(m, 1, THROW, p2);
  assert.equal(m.fighters.p1.state, S.THROW);
  return events.concat(run(m, 12, {}, p2));
};

test('vật phá cả hai thế đỡ', () => {
  for (const guard of [{ guard: true }, { guard: true, down: true }]) {
    const m = duel();
    run(m, 5, {}, guard);
    const [hit, ...rest] = hits(thrown(m, guard));
    assert.equal(rest.length, 0);
    assert.deepEqual([hit.damage, hit.move, hit.hitLevel, hit.attackerSlot], [16, 'throw', 'THROW', 'p1']);
    assert.equal(m.fighters.p2.state, S.KNOCKDOWN);
    assert.ok(m.effects.some((e) => e.label === 'VẬT!'));
  }
});

test('vật có hiệu lực đúng khung thứ 5', () => {
  const m = duel();
  run(m, 1, THROW);
  assert.equal(hits(run(m, 4)).length, 0);
  assert.equal(hits(run(m, 1)).length, 1);
});

test('đánh thắng vật', () => {
  // Đá chạm đúng khung vật có hiệu lực, nên hai trường hợp phủ cả sớm hơn lẫn cùng lúc.
  for (const attack of [{ punch: true }, { kick: true }]) {
    const m = duel();
    const events = hits(run(m, 1, THROW, attack).concat(run(m, 12)));
    assert.deepEqual(events.map((e) => e.attackerSlot), ['p2'], Object.keys(attack)[0]);
  }
});

test('vật trượt', () => {
  const cases = {
    'ngoài tầm': () => duel('dat', 'hoang', 150),
    'đang nhảy': () => { const m = duel(); run(m, 3, {}, { up: true }); return m; },
    'đang bị giữ thế đỡ': () => { const m = duel(); run(m, 1, {}, { guard: true }); m.fighters.p2.blockTicks = 20; return m; },
    'vừa hết bị giữ': () => { const m = duel(); m.fighters.p2.throwSafeTicks = 6; return m; },
    'đang choáng': () => { const m = duel(); Object.assign(m.fighters.p2, { state: S.HURT_HIGH, stateDuration: 1 }); return m; },
    'đang bất tử': () => { const m = duel(); m.fighters.p2.invulnTimer = 1; return m; },
  };
  for (const [name, setup] of Object.entries(cases)) assert.equal(hits(thrown(setup())).length, 0, name);
});

test('chưa vật được trong đúng 6 khung sau khi hết bị giữ', () => {
  for (const [wait, expected] of [[1, 0], [2, 1]]) {
    const m = duel();
    run(m, 1, {}, { guard: true });
    m.fighters.p2.blockTicks = 1;
    run(m, wait);
    assert.equal(hits(thrown(m)).length, expected, `vật chạm ở khung ${wait + 5}`);
  }
});

test('cùng vật thì gỡ và bật ra', () => {
  for (const delay of [0, 2, 4]) {
    const m = duel();
    const { p1, p2 } = m.fighters;
    const events = [];
    for (let i = 0; i < 40; i += 1) events.push(...run(m, 1, i === 0 ? THROW : {}, i === delay ? THROW : {}));
    assert.equal(events.filter((e) => e.type === 'throw_break').length, 1, `lệch ${delay}`);
    assert.equal(hits(events).length, 0);
    assert.deepEqual([p1.hp, p2.hp, p1.state, p2.state], [MAX_HP, MAX_HP, S.IDLE, S.IDLE]);
    assert.ok(p2.x - p1.x > 180, `Chỉ bật ra ${p2.x - p1.x}`);
  }
});

test('vật hụt rồi thì bị vật, không được tính là gỡ', () => {
  const m = duel('dat', 'hoang', 200);
  run(m, 8, {}, THROW);
  assert.equal(m.fighters.p2.state, S.THROW);
  m.fighters.p2.x = m.fighters.p1.x + 110;
  assert.equal(hits(thrown(m)).length, 1);
});

test('thứ tự nút', () => {
  for (const base of [{}, { right: true }, { down: true }]) {
    for (const tapped of [true, false]) {
      for (const [first, second] of [['punch', 'guard'], ['guard', 'punch']]) {
        for (const gap of [0, 1, 2, 3]) {
          const m = duel('dat', 'hoang', 200);
          const { p1, p2 } = m.fighters;
          run(m, 20, base);
          p2.x = p1.x + 200;
          p1.attackHit = true; // Cờ còn sót từ đòn trước không được làm hỏng cú vật.
          const label = `${first}→${second} lệch ${gap}${base.right ? ', đang đi tới' : base.down ? ', đang ngồi' : ''}`;
          const keepFirst = first === 'guard' || !tapped;
          if (gap) run(m, 1, { ...base, [first]: true });
          if (gap > 1) run(m, gap - 1, { ...base, [first]: keepFirst });
          run(m, 1, { ...base, [first]: keepFirst || gap === 0, [second]: true });
          assert.equal(p1.state, S.THROW, label);
          assert.equal(p1.invulnTimer, 0, label);
          p2.x = p1.x + 100;
          assert.equal(hits(run(m, 6, base)).length, 1, `${label}: vật phải trúng`);
        }
      }
    }
  }
  const held = duel('dat', 'hoang', 200);
  run(held, 30, { guard: true });
  run(held, 1, THROW);
  assert.equal(held.fighters.p1.state, S.THROW);
});

test('lùi hoặc ngồi rồi áp vào: Đỡ + Đấm không được chỉ ra lướt', () => {
  for (const before of [{ left: true }, { down: true }]) {
    for (const [button, state] of [['punch', S.SPECIAL_1], ['kick', S.SPECIAL_2]]) {
      for (const rage of [100, 0]) {
        for (const gap of [0, 1, 2, 3]) {
          const m = duel('dat', 'hoang', 200);
          const { p1 } = m.fighters;
          run(m, 6, before);
          run(m, 4, { right: true });
          p1.rage = rage;
          const forward = { right: true, guard: true };
          if (gap) run(m, gap, forward);
          run(m, 1, { ...forward, [button]: true });
          const label = `${Object.keys(before)[0]} → tới, ${button} lệch ${gap}, Nộ ${rage}`;
          const expected = rage ? state : button === 'punch' ? S.THROW : S.DASH;
          assert.equal(p1.state, expected, label);
          if (expected !== S.DASH) assert.equal(p1.invulnTimer, 0, label);
        }
      }
    }
  }
});

test('bấm vật lúc đang hồi đòn thì ra vật khi hồi xong', () => {
  for (const [first, second] of [['punch', 'guard'], ['guard', 'punch']]) {
    const m = duel('dat', 'hoang', 300);
    const { p1 } = m.fighters;
    run(m, 1, { down: true, punch: true });
    assert.equal(p1.state, S.LOW_PUNCH);
    run(m, 11);
    run(m, 1, { [first]: true });
    run(m, 1, { [first]: true });
    run(m, 1, { punch: true, guard: true });
    assert.equal(p1.state, S.LOW_PUNCH);
    run(m, 4);
    assert.equal(p1.state, S.THROW, `${first} trước ${second}`);
  }
});

test('ưu tiên giữa chiêu, vật, lướt và đấm', () => {
  const dash = duel('dat', 'hoang', 200);
  run(dash, 1, { right: true, guard: true });
  assert.equal(dash.fighters.p1.state, S.DASH);

  const special = duel('dat', 'hoang', 200);
  special.fighters.p1.rage = 100;
  run(special, 3, { down: true, guard: true });
  run(special, 1, { right: true, guard: true, punch: true });
  assert.equal(special.fighters.p1.state, S.SPECIAL_1);

  const late = duel('dat', 'hoang', 200);
  run(late, 1, { punch: true });
  run(late, 4, { punch: true });
  run(late, 1, { punch: true, guard: true });
  assert.equal(late.fighters.p1.state, S.PUNCH_1, 'Quá 3 khung thì vẫn là đấm');
});

test('sát tường, cả hai phía', () => {
  for (const [attacker, x, defenderX] of [['p1', 1080, 1190], ['p2', 200, 90]]) {
    const m = duel();
    const victim = m.fighters[attacker === 'p1' ? 'p2' : 'p1'];
    m.fighters[attacker].x = x;
    victim.x = defenderX;
    const events = attacker === 'p1' ? run(m, 1, THROW) : run(m, 1, {}, THROW);
    assert.deepEqual(hits(events.concat(run(m, 200))).map((e) => e.move), ['throw']);
    assert.equal(victim.state, S.IDLE);
    assert.equal(victim.y, FLOOR_Y);
    assert.ok(victim.x >= 90 && victim.x <= 1190);
  }
});

console.log('CPU');

// Đếm việc CPU (P2) làm trong n khung trước một P1 đứng yên theo input cho sẵn.
const watchCPU = (level, p1Input, n, onStep = () => {}) => {
  const random = Math.random;
  let seed = 20261226;
  Math.random = () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  try {
    const m = duel('dat', 'hoang', 110);
    const events = [];
    for (let i = 0; i < n; i += 1) {
      onStep(m);
      events.push(...m.step({ p1: { ...emptyInput(), ...p1Input }, p2: computeAIInput(m, 'p2', level) }));
    }
    return events;
  } finally {
    Math.random = random;
  }
};

test('nút Vật cảm ứng ra vật bằng một lần chạm', () => {
  const setups = {
    'đứng yên': {},
    'đang đi tới': { right: true },
    'đang giữ Đỡ': { guard: true },
  };
  for (const [name, held] of Object.entries(setups)) {
    const m = duel();
    run(m, 8, held);
    m.fighters.p1.x = 500; m.fighters.p2.x = 610;
    const events = run(m, 1, { ...held, throw: true });
    events.push(...run(m, 30, held));
    assert.deepEqual(hits(events).map((e) => e.move), ['throw'], name);
  }
  // Lùi rồi tiến là tổ hợp chiêu 1 của nút Đấm. Nút Vật vẫn phải ra vật dù đủ Nộ.
  const m = duel();
  m.fighters.p1.rage = 100;
  run(m, 3, { left: true }); run(m, 3, { right: true });
  m.fighters.p1.x = 500; m.fighters.p2.x = 610;
  assert.deepEqual(hits([...run(m, 1, { right: true, throw: true }), ...run(m, 30)]).map((e) => e.move), ['throw'], 'sau khi lùi rồi tiến');
  // Trên không thì nút này không làm gì.
  const air = duel();
  run(air, 12, { up: true });
  assert.ok(air.fighters.p1.y < FLOOR_Y - 2);
  assert.equal(hits([...run(air, 1, { throw: true }), ...run(air, 60)]).length, 0, 'trên không');
});

test('CPU vật người đang đỡ, mức Dễ ít hơn mức Khó', () => {
  const throws = (level, input) => watchCPU(level, input, 10_800, (m) => { m.fighters.p1.hp = MAX_HP; m.roundTimer = 60; })
    .filter((e) => e.type === 'hit' && e.move === 'throw').length;
  const hard = throws('hard', { guard: true });
  assert.ok(hard >= 5, `Khó vật ${hard} lần`);
  assert.ok(throws('easy', { guard: true }) < hard);
  assert.ok(throws('hard', {}) < hard, 'Đối thủ không đỡ thì vật ít hơn');
});

test('CPU không vung đòn vào người nằm sàn', () => {
  const events = watchCPU('hard', {}, 300, (m) => {
    Object.assign(m.fighters.p1, { state: S.KNOCKDOWN, kdStage: 'LIE', kdTimer: 1 });
  });
  assert.equal(events.filter((e) => e.type === 'melee_swing' && e.slot === 'p2').length, 0);
});

test('CPU phản công cú quét bị đỡ', () => {
  let punished = 0;
  const events = watchCPU('hard', {}, 1200, (m) => {
    const { p1, p2 } = m.fighters;
    Object.assign(p1, { state: S.LOW_SWEEP, stateTime: 0.3, stateDuration: 9, attackHit: true, x: 500, invulnTimer: 1 });
    p2.x = 600;
    punished += Number(p2.state === S.PUNCH_1 && p2.stateTime === 0);
  });
  assert.ok(events.length && punished >= 18, `Phản công ${punished} lần`);
});

if (failures.length) {
  console.log(`\n❌ ${failures.length} test combat chưa qua: ${failures.join(', ')}`);
  process.exit(1);
}
console.log('\n✅ TEST NỀN COMBAT ĐỀU PASS!');
