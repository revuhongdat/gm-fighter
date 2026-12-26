// Luật nền combat: ngã sàn, combo, độ nặng, giữ thế đỡ và Nộ.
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

console.log('Nộ');

// Nộ hai bên nhận thêm sau khi p1 ra đòn
function rageGain(m, frames, p1Input, p2Input = {}) {
  const { p1, p2 } = m.fighters;
  Object.assign(p1, { rage: 40 });
  Object.assign(p2, { rage: 40 });
  const events = run(m, 1, p1Input, p2Input).concat(run(m, frames, {}, p2Input));
  return { events, p1: p1.rage - 40, p2: p2.rage - 40 };
}

test('trúng đòn được nhiều Nộ, ra đòn trúng được ít hơn', () => {
  for (const [name, input] of [['đấm', { punch: true }], ['quét', { down: true, kick: true }]]) {
    const gain = rageGain(duel(), 30, input);
    assert.equal(hits(gain.events).length, 1, name);
    assert.ok(gain.p1 > 0 && gain.p1 <= gain.p2 / 2, `${name}: đánh +${gain.p1}, dính +${gain.p2}`);
  }
});

test('đánh vào thế đỡ không ai được Nộ', () => {
  const gain = rageGain(duel(), 30, { punch: true }, { guard: true });
  assert.ok(gain.events.some((e) => e.type === 'block'));
  assert.deepEqual([gain.p1, gain.p2], [0, 0]);
});

test('chiêu trúng không hoàn Nộ cho người tung', () => {
  for (const id of ['thanh', 'dat', 'hoang']) {
    const gain = rageGain(duel(id, 'an', 260), 90, { special1: true });
    assert.ok(hits(gain.events).length >= 1, id);
    assert.equal(gain.p1, -getFighterConfig(id).moves.special1.rageCost, id);
    assert.ok(gain.p2 > 0, id);
  }
});

console.log('\nNgã sàn và combo');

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
  assert.deepEqual(hits(events).slice(0, 3).map((e) => e.damage), [punch, punch + 1, Math.round((punch + 4.5) * 0.85 * 100) / 100]);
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

console.log('Chiêu của 12 tướng');

// Chạy trọn một chiêu vào đối thủ đứng yên, trả về tổng sát thương.
const skillDamage = (id, skill, distance) => {
  const m = duel(id, 'gam', distance);
  m.fighters.p1.x = 95;
  m.fighters.p2.x = 95 + distance;
  m.fighters.p1.rage = 100;
  return hits(run(m, 1, { [skill]: true }).concat(run(m, 150))).reduce((sum, e) => sum + e.damage, 0);
};

test('mọi chiêu với tới khoảng nửa sàn, không chiêu nào bắn hết sàn', () => {
  for (const { id } of FIGHTER_LIST) for (const skill of ['special1', 'special2']) {
    let far = 0;
    for (let d = 90; d <= 1090; d += 10) if (skillDamage(id, skill, d)) far = d;
    assert.ok(far >= 540 && far <= 580, `${id} ${skill} tới ${far}`);
  }
});

test('mọi chiêu bay thẳng đều cúi né được', () => {
  for (const { id, moves } of FIGHTER_LIST) for (const skill of ['special1', 'special2']) {
    if (!['linear', 'whip'].includes(moves[skill].trajectory)) continue;
    // Đạn chùm lệch cao thấp ngẫu nhiên, nên xét cả hai mức xa nhất.
    for (const extreme of [0, 0.999999]) {
      const random = Math.random;
      Math.random = () => extreme;
      try {
        const m = duel(id, 'gam', 300);
        m.fighters.p1.rage = 100;
        run(m, 5, {}, { down: true });
        const events = run(m, 1, { [skill]: true }, { down: true }).concat(run(m, 100, {}, { down: true }));
        assert.equal(hits(events).length, 0, `${id} ${skill}`);
      } finally {
        Math.random = random;
      }
    }
  }
});

test('sát thương cùng loại chiêu chênh nhau không quá 30%', () => {
  for (const [skill, distance] of [['special1', 300], ['special2', 480]]) {
    const all = FIGHTER_LIST.map(({ id }) => skillDamage(id, skill, distance));
    assert.ok(Math.min(...all) > 0, `${skill} có tướng đánh trượt: ${all}`);
    assert.ok(Math.max(...all) / Math.min(...all) <= 1.3, `${skill}: ${all.map((d) => d.toFixed(1))}`);
  }
});

console.log('Tổ hợp nút');

test('Đỡ + Đấm chỉ ra đấm, không còn vật', () => {
  for (const order of [['guard', 'punch'], ['punch', 'guard']]) {
    const m = duel();
    run(m, 1, { [order[0]]: true });
    run(m, 1, { guard: true, punch: true });
    assert.equal(m.fighters.p1.state, S.PUNCH_1, order.join(' → '));
  }
  // Trang cũ còn mở trên điện thoại vẫn có thể gửi nút vật.
  const old = duel();
  assert.equal(hits(run(old, 40, { throw: true })).length, 0);
});

test('lùi hoặc ngồi rồi áp vào: đủ Nộ thì ra chiêu, thiếu Nộ thì lướt', () => {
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
          const expected = rage ? state : S.DASH;
          assert.equal(p1.state, expected, label);
          if (expected !== S.DASH) assert.equal(p1.invulnTimer, 0, label);
        }
      }
    }
  }
});

test('ưu tiên giữa chiêu và lướt', () => {
  const dash = duel('dat', 'hoang', 200);
  run(dash, 1, { right: true, guard: true });
  assert.equal(dash.fighters.p1.state, S.DASH);

  const special = duel('dat', 'hoang', 200);
  special.fighters.p1.rage = 100;
  run(special, 3, { down: true, guard: true });
  run(special, 1, { right: true, guard: true, punch: true });
  assert.equal(special.fighters.p1.state, S.SPECIAL_1);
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

test('CPU không tung chiêu khi đối thủ ngoài tầm', () => {
  const far = [];
  watchCPU('hard', {}, 10_800, (m) => {
    const { p1, p2 } = m.fighters;
    m.roundTimer = 60; p1.hp = MAX_HP; p2.rage = 100;
    if (p2.state === S.SPECIAL_1 && p2.stateTime === 0) far.push(Math.abs(p1.x - p2.x));
    if (m.tick % 120 === 0 && p2.state === S.IDLE) { p1.x = 100; p2.x = 1100; }
  });
  assert.ok(far.length > 5, `Chỉ tung ${far.length} lần`);
  assert.ok(Math.max(...far) <= 580, `Tung ở ${Math.max(...far)}`);
});

test('CPU phá thế đỡ, mức Dễ ít hơn mức Khó', () => {
  const breaks = (level, input) => watchCPU(level, input, 10_800, (m) => { m.fighters.p1.hp = MAX_HP; m.roundTimer = 60; })
    .filter((e) => e.type === 'hit' && e.guardBroken).length;
  for (const guard of [{ guard: true }, { guard: true, down: true }]) {
    const hard = breaks('hard', guard);
    assert.ok(hard >= 25, `Khó phá ${hard} lần, đỡ ${guard.down ? 'thấp' : 'cao'}`);
    assert.ok(breaks('easy', guard) < hard);
  }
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
