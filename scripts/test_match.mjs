// Phần quanh trận đấu: thoại theo cặp, danh hiệu, sàn đấu.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createStats, pickAwards, recordEvents } from '../shared/awards.js';
import { MatchPhase, emptyInput } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { FIGHTER_LIST, getFighterConfig } from '../shared/fighters.js';
import { FIGHTER_LINES, pickDialogue } from '../shared/dialogue.js';
import { RANDOM_STAGE, STAGES, isStageChoice, pickStage } from '../shared/stages.js';
import { cardFileName } from '../client/src/result-card.js';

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

function run(m, n) {
  const events = [];
  for (let i = 0; i < n; i += 1) events.push(...m.step({ p1: emptyInput(), p2: emptyInput() }));
  return events;
}

const introOf = (id) => getFighterConfig(id).quotes.intro;

console.log('Thoại theo cặp');

test('đủ 23 cặp vai trò', () => {
  const lines = new Set();
  for (const a of FIGHTER_LIST) {
    for (const b of FIGHTER_LIST) {
      if (a.id === b.id) continue;
      const talk = pickDialogue(a.id, b.id);
      assert.ok(talk?.open && talk.reply, `${a.name} – ${b.name}`);
      lines.add(talk.open);
    }
  }
  assert.equal(lines.size, 23);
});

test('người mở lời theo vai trò, không theo P1 hay P2', () => {
  for (const [p1, p2, first] of [['hoang', 'thanh', 'p2'], ['thanh', 'hoang', 'p1']]) {
    assert.deepEqual(pickDialogue(p1, p2), {
      first, open: 'Khách báo lỗi lần thứ mười rồi!', reply: 'Ctrl F5 chưa?',
    });
  }
});

test('chọn câu đáp', () => {
  const replies = [0, 0.5, 0.99].map((r) => pickDialogue('dat', 'gam', () => r).reply);
  assert.deepEqual(replies, ['Thế giao luôn máy bạn cho khách nhé?', 'Update module chưa?', 'Tài liệu có ghi không?']);
});

test('trùng tướng', () => {
  assert.equal(pickDialogue('dat', 'dat').first, 'p1');
  assert.equal(pickDialogue('gam', 'gam'), null);
});

test('câu riêng của cặp tướng được ưu tiên', () => {
  FIGHTER_LINES['dat|hoang'] = { first: 'hoang', open: 'Mở', replies: ['Đáp'] };
  try {
    assert.deepEqual(pickDialogue('dat', 'hoang'), { first: 'p2', open: 'Mở', reply: 'Đáp' });
    assert.deepEqual(pickDialogue('hoang', 'dat'), { first: 'p1', open: 'Mở', reply: 'Đáp' });
  } finally {
    delete FIGHTER_LINES['dat|hoang'];
  }
});

test('đối đáp trong trận', () => {
  const m = new FightingEngine('dat', 'gam', { dialogue: { first: 'p2', open: 'A', reply: 'B' } });
  const { p1, p2 } = m.fighters;
  const spoken = run(m, 1).filter((e) => e.type === 'quote');
  assert.deepEqual(spoken, [{ type: 'quote', slot: 'p2', text: 'A' }]);
  assert.deepEqual([p1.quoteText, p2.quoteText], ['', 'A']);
  run(m, 52);
  assert.equal(p1.quoteText, '');
  run(m, 2);
  assert.deepEqual([p1.quoteText, p2.quoteText], ['B', 'A']);
  run(m, 105);
  assert.deepEqual([p1.quoteText, p2.quoteText], ['B', '']);
  run(m, 60);
  assert.equal(p1.quoteText, '');
});

test('người đáp đang nói câu khác thì bỏ câu đáp', () => {
  const m = new FightingEngine('dat', 'gam', { dialogue: { first: 'p2', open: 'A', reply: 'B' } });
  run(m, 50);
  m.setQuote(m.fighters.p1, 'Á đau!');
  run(m, 10);
  assert.equal(m.fighters.p1.quoteText, 'Á đau!');
  run(m, 150);
  assert.equal(m.fighters.p1.quoteText, '');
});

test('hiệp sau và trận không có thoại dùng câu chào riêng', () => {
  const later = new FightingEngine('dat', 'gam', { dialogue: { first: 'p1', open: 'A', reply: 'B' } });
  later.round = 2;
  later.startRound();
  for (const m of [later, new FightingEngine('dat', 'gam')]) {
    run(m, 1);
    assert.deepEqual([m.fighters.p1.quoteText, m.fighters.p2.quoteText], [introOf('dat'), introOf('gam')]);
    run(m, 60);
    assert.equal(m.fighters.p1.quoteText, introOf('dat'));
  }
});

console.log('Danh hiệu');

// Danh hiệu của người thắng P1 khi có số liệu cho trước.
function awardsFor(p1, p2 = {}, winner = 'p1') {
  const stats = createStats();
  Object.assign(stats.p1, p1);
  Object.assign(stats.p2, p2);
  return pickAwards(stats, winner);
}

test('đếm từ sự kiện', () => {
  const stats = createStats();
  const fighters = { p1: { hp: 300 }, p2: { hp: 0 } };
  const moves = ['punch', 'kick', 'sweep', 'projectile'];
  recordEvents(stats, [
    ...moves.map((move, i) => ({ type: 'hit', attackerSlot: 'p1', move, combo: i + 1 })),
    { type: 'hit', attackerSlot: 'p1', move: 'punch', combo: 1 },
    { type: 'block', slot: 'p2', move: 'punch' },
    { type: 'jump', slot: 'p1' },
    { type: 'ko', winnerSlot: 'p1', label: 'K.O.' },
  ], fighters);
  assert.deepEqual(stats.p1, {
    punch: 2, kick: 1, sweep: 1, projectile: 1, block: 0, jump: 1, combo: 4,
    lowestWinHp: 300, highestWinHp: 300,
  });
  assert.equal(stats.p2.block, 1);
  assert.equal(stats.p2.lowestWinHp, null);
  fighters.p1.hp = 12.4;
  recordEvents(stats, [{ type: 'ko', winnerSlot: 'p1', label: 'K.O.' }], fighters);
  assert.deepEqual([stats.p1.lowestWinHp, stats.p1.highestWinHp], [12.4, 300]);
});

test('đạt mốc mới có danh hiệu', () => {
  assert.equal(awardsFor({ sweep: 4 }).p1.label, 'Nhân viên của tháng');
  assert.deepEqual(awardsFor({ sweep: 5 }).p1, { id: 'sweep', label: 'Vua quét sàn', detail: 'Quét trúng 5 cú' });
});

test('mỗi mốc trong thiết kế', () => {
  const rows = [
    [{ block: 15 }, 'Thánh đỡ đòn', 'Đỡ được 15 đòn'],
    [{ combo: 5 }, 'Vua combo', 'Combo dài nhất 5 đòn'],
    [{ projectile: 14 }, 'Kho đạn văn phòng', 'Ném trúng 14 phát'],
    [{ kick: 38 }, 'Chân dài công sở', 'Đá trúng 38 cú'],
    [{ punch: 40 }, 'Tay nhanh hơn não', 'Đấm trúng 40 cú'],
    [{ jump: 20 }, 'Chân lò xo', 'Nhảy 20 lần'],
  ];
  for (const [stats, label, detail] of rows) {
    const { p1 } = awardsFor(stats);
    assert.deepEqual([p1.label, p1.detail], [label, detail]);
    const [[key, value]] = Object.entries(stats);
    assert.equal(awardsFor({ [key]: value - 1 }).p1.label, 'Nhân viên của tháng', label);
  }
});

test('lấy danh hiệu vượt mốc xa nhất', () => {
  assert.equal(awardsFor({ sweep: 12, kick: 45 }).p1.label, 'Vua quét sàn');
  assert.equal(awardsFor({ sweep: 6, kick: 90 }).p1.label, 'Chân dài công sở');
  assert.equal(awardsFor({ sweep: 5, kick: 38 }).p1.label, 'Vua quét sàn');
});

test('hai người không trùng danh hiệu, người thắng chọn trước', () => {
  const both = { sweep: 12, kick: 45 };
  const { p1, p2 } = awardsFor(both, both, 'p2');
  assert.deepEqual([p1.label, p2.label], ['Chân dài công sở', 'Vua quét sàn']);
});

test('không có gì nổi bật', () => {
  const { p1, p2 } = awardsFor({}, {}, 'p2');
  assert.deepEqual([p1.label, p2.label], ['Bao cát của tháng', 'Nhân viên của tháng']);
  assert.ok(p1.detail && p2.detail);
});

test('thắng khi gần hết máu hoặc gần đầy máu', () => {
  assert.deepEqual(awardsFor({ lowestWinHp: 36, highestWinHp: 36 }).p1,
    { id: 'comeback', label: 'Lội ngược dòng', detail: 'Thắng khi chỉ còn 36 máu' });
  assert.equal(awardsFor({ lowestWinHp: 37, highestWinHp: 37 }).p1.label, 'Nhân viên của tháng');
  assert.deepEqual(awardsFor({ lowestWinHp: 288, highestWinHp: 288 }).p1,
    { id: 'untouched', label: 'Không một vết xước', detail: 'Thắng khi còn 288 máu' });
  assert.equal(awardsFor({ lowestWinHp: 287, highestWinHp: 287 }).p1.label, 'Nhân viên của tháng');
  assert.equal(awardsFor({ lowestWinHp: 0.3, highestWinHp: 0.3 }).p1.detail, 'Thắng khi chỉ còn 1 máu');
});

test('đấu lại hiệp không mất số liệu', () => {
  const m = new FightingEngine('dat', 'hoang');
  m.stats.p1.sweep = 3;
  m.startRound();
  assert.equal(m.stats.p1.sweep, 3);
  m.resetMatch();
  assert.equal(m.stats.p1.sweep, 0);
});

test('trong trận thật', () => {
  const m = new FightingEngine('dat', 'hoang');
  const hits = { p1: 0, p2: 0 };
  for (let i = 0; i < 40000 && m.phase !== MatchPhase.MATCH_OVER; i += 1) {
    assert.equal(m.getSnapshot().awards, null);
    const events = m.step({ p1: computeAIInput(m, 'p1', 'hard'), p2: computeAIInput(m, 'p2', 'hard') });
    for (const e of events) if (e.type === 'hit') hits[e.attackerSlot] += 1;
  }
  const { awards } = m.getSnapshot();
  assert.ok(awards.p1.label && awards.p2.label && awards.p1.id !== awards.p2.id);
  for (const slot of ['p1', 'p2']) {
    const s = m.stats[slot];
    assert.equal(s.punch + s.kick + s.sweep + s.projectile, hits[slot]);
  }
  assert.ok(m.stats[m.winnerSlot].lowestWinHp > 0);
  m.step();
  assert.deepEqual(m.getSnapshot().awards, awards);
  m.resetMatch();
  assert.equal(m.getSnapshot().awards, null);
});

test('tên file ảnh kết quả', () => {
  const state = (p1, p1Rounds, p2, p2Rounds, winnerSlot) => ({
    winnerSlot,
    fighters: { p1: { fighterId: p1, roundsWon: p1Rounds }, p2: { fighterId: p2, roundsWon: p2Rounds } },
  });
  assert.equal(cardFileName(state('dat', 2, 'hoang', 1, 'p1')), 'gymo-dat-2-1-hoang.png');
  assert.equal(cardFileName(state('dat', 0, 'hoang', 2, 'p2')), 'gymo-hoang-2-0-dat.png');
});

console.log('Sàn đấu');

const FOUR = ['a', 'b', 'c', 'd'].map((id) => ({ id }));

test('ngẫu nhiên không lặp sàn vừa đấu', () => {
  const seen = new Set();
  let previous = null;
  for (let i = 0; i < 200; i += 1) {
    const stage = pickStage(RANDOM_STAGE, previous, Math.random, FOUR);
    assert.notEqual(stage, previous);
    seen.add(stage);
    previous = stage;
  }
  assert.equal(seen.size, 4);
  assert.equal(pickStage(RANDOM_STAGE, 'a', () => 0.99, FOUR), 'd');
});

test('chọn đích danh thì được lặp lại', () => {
  assert.equal(pickStage('b', 'b', Math.random, FOUR), 'b');
});

test('bốn sàn, ảnh JPG 1280×720 không quá 300 KB', () => {
  assert.deepEqual(STAGES.map((s) => s.id), ['gymo', 'meeting', 'pantry', 'elevator']);
  for (const { id, image } of STAGES) {
    const file = readFileSync(new URL(`../client${image}`, import.meta.url));
    assert.ok(file.length <= 300 * 1024, `${id} nặng ${file.length} byte`);
    // Kích thước nằm sau dấu FF C0 (JPG thường) hoặc FF C2 (tải dần): 2 byte cao, 2 byte rộng.
    let at = 2;
    while (![0xc0, 0xc2].includes(file[at + 1])) at += 2 + file.readUInt16BE(at + 2);
    assert.deepEqual([file.readUInt16BE(at + 7), file.readUInt16BE(at + 5)], [1280, 720], id);
  }
});

test('chỉ có một sàn', () => {
  assert.equal(pickStage(RANDOM_STAGE, 'a', Math.random, FOUR.slice(0, 1)), 'a');
});

test('giá trị lạ', () => {
  for (const value of ['constructor', '', null, undefined, 3]) {
    assert.equal(isStageChoice(value), false);
    const picked = pickStage(value);
    assert.ok(STAGES.some((s) => s.id === picked));
  }
  assert.ok(isStageChoice(RANDOM_STAGE) && isStageChoice('gymo'));
});

if (failures.length) {
  console.log(`\n❌ ${failures.length} test hỏng`);
  process.exit(1);
}
console.log('✅ TEST THOẠI, DANH HIỆU, SÀN ĐỀU PASS!');
