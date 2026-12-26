// Phần quanh trận đấu: thoại theo cặp, danh hiệu, sàn đấu.
import assert from 'node:assert/strict';
import { emptyInput } from '../shared/constants.js';
import { FightingEngine } from '../shared/engine.js';
import { FIGHTER_LIST, getFighterConfig } from '../shared/fighters.js';
import { FIGHTER_LINES, pickDialogue } from '../shared/dialogue.js';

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

if (failures.length) {
  console.log(`\n❌ ${failures.length} test hỏng`);
  process.exit(1);
}
console.log('✅ TEST THOẠI, DANH HIỆU, SÀN ĐỀU PASS!');
