// Giải đấu: luật chia nhánh và các dòng chữ trên màn hình.
import assert from 'node:assert/strict';
import {
  drawBracket, finalists, isFinished, nextMatch, recordResult, standing, withdraw,
} from '../server/bracket.js';

const failures = [];
function test(name, run) {
  try {
    run();
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures.push(name);
    console.log(`  ✗ ${name}\n    ${error.message.split('\n').slice(0, 12).join('\n    ')}`);
  }
}

// Số ngẫu nhiên lặp lại được, để ca hỏng chạy lại vẫn hỏng.
function seeded(seed) {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const idsUpTo = (n) => Array.from({ length: n }, (_, i) => i + 1);
const matchAt = (b, { round, index }) => b.rounds[round][index];
const byNumber = (list) => [...list].sort((x, y) => x - y);
// Đánh trận kế tiếp, bên a thắng nếu không nói khác.
function play(b, side = 'a') {
  const at = nextMatch(b);
  recordResult(b, at, { winner: matchAt(b, at)[side], score: side === 'a' ? [2, 0] : [0, 2] });
  return at;
}

console.log('Chia nhánh');

test('đúng số trận với 3–8 người, luôn ra một nhà vô địch', () => {
  for (let n = 3; n <= 8; n += 1) for (let seed = 1; seed <= 200; seed += 1) {
    const random = seeded(seed);
    const ids = idsUpTo(n);
    const b = drawBracket(ids, random);
    assert.equal(b.size, n <= 4 ? 4 : 8);
    assert.deepEqual(byNumber(b.rounds[0].flatMap((m) => [m.a, m.b]).filter(Boolean)), ids);
    assert.ok(b.rounds[0].every((m) => m.a !== null), 'Không cặp nào trống cả hai');
    let played = 0;
    for (let m; (m = nextMatch(b)); played += 1) {
      assert.ok(played < n, 'Giải không được kéo dài mãi');
      const { a, b: other } = matchAt(b, m);
      recordResult(b, m, { winner: random() < 0.5 ? a : other, score: [2, 1] });
    }
    assert.equal(played, n - 1);
    const { champion, runnerUp } = finalists(b);
    assert.ok(isFinished(b) && ids.includes(champion));
    assert.deepEqual(byNumber(standing(b)), ids);
    assert.deepEqual(standing(b).slice(0, 2), [champion, runnerUp]);
  }
});

test('chỗ trống chia đều hai nửa', () => {
  const orders = new Set();
  for (let seed = 1; seed <= 200; seed += 1) for (const n of [3, 5, 6, 7]) {
    const b = drawBracket(idsUpTo(n), seeded(seed));
    const half = b.size / 4;
    const byes = [b.rounds[0].slice(0, half), b.rounds[0].slice(half)]
      .map((pairs) => pairs.filter((m) => m.b === null).length);
    assert.equal(byes[0] + byes[1], b.size - n);
    assert.equal(Math.abs(byes[0] - byes[1]), (b.size - n) % 2, `${n} người: ${byes}`);
    if (n === 5) orders.add(byes.join());
  }
  assert.equal(orders.size, 2, 'Nửa có nhiều chỗ trống hơn phải ngẫu nhiên');
});

test('người vào thẳng có mặt sẵn ở vòng sau', () => {
  const b = drawBracket(idsUpTo(3), seeded(1));
  const index = b.rounds[0].findIndex((m) => m.b === null);
  const bye = b.rounds[0][index];
  assert.deepEqual([bye.done, bye.winner, bye.note], [true, bye.a, 'bye']);
  assert.equal(b.rounds[1][0][index ? 'b' : 'a'], bye.a);
});

test('hết vòng này mới sang vòng sau, từ trên xuống', () => {
  const b = drawBracket(idsUpTo(8), seeded(3));
  const order = [];
  while (nextMatch(b)) { const { round, index } = play(b); order.push(`${round}/${index}`); }
  assert.deepEqual(order, ['0/0', '0/1', '0/2', '0/3', '1/0', '1/1', '2/0']);
});

test('cả hai vắng: người chờ ở vòng sau vào thẳng', () => {
  const b = drawBracket(idsUpTo(4), seeded(4));
  recordResult(b, nextMatch(b), { winner: null, note: 'absent' });
  play(b, 'b');
  const { champion, runnerUp } = finalists(b);
  assert.deepEqual([champion, runnerUp], [b.rounds[0][1].b, null]);
  assert.deepEqual([b.rounds[1][0].note, isFinished(b), nextMatch(b)], ['bye', true, null]);
});

test('chung kết cả hai vắng: không có nhà vô địch', () => {
  const b = drawBracket(idsUpTo(4), seeded(5));
  play(b); play(b);
  recordResult(b, nextMatch(b), { winner: null, note: 'absent' });
  assert.deepEqual(finalists(b), { champion: null, runnerUp: null });
  assert.ok(isFinished(b));
  assert.equal(nextMatch(b), null);
});

test('ai cũng vắng suốt giải thì vẫn kết thúc', () => {
  for (const n of [3, 5, 8]) {
    const b = drawBracket(idsUpTo(n), seeded(n));
    for (let i = 0; nextMatch(b); i += 1) {
      assert.ok(i < n);
      recordResult(b, nextMatch(b), { winner: null, note: 'absent' });
    }
    assert.ok(isFinished(b));
    assert.deepEqual(byNumber(standing(b)), idsUpTo(n));
  }
});

test('bỏ giải trước lượt, đối thủ chưa biết là ai', () => {
  const b = drawBracket(idsUpTo(8), seeded(6));
  play(b);
  withdraw(b, b.rounds[0][0].winner);
  assert.equal(b.rounds[1][0].done, false, 'Còn phải chờ người thắng cặp dưới');
  play(b);
  const semi = b.rounds[1][0];
  assert.deepEqual([semi.done, semi.winner, semi.note], [true, b.rounds[0][1].winner, 'withdrawn']);
  assert.equal(b.rounds[2][0].a, b.rounds[0][1].winner);
});

test('bỏ giải khi đang tới lượt', () => {
  const b = drawBracket(idsUpTo(4), seeded(7));
  const [first] = b.rounds[0];
  withdraw(b, first.a);
  assert.deepEqual([first.done, first.winner, first.note, first.score], [true, first.b, 'withdrawn', null]);
  assert.deepEqual(nextMatch(b), { round: 0, index: 1 });
});

test('mọi người khác bỏ giải: người còn lại vô địch ngay', () => {
  for (let n = 3; n <= 8; n += 1) for (let seed = 1; seed <= 50; seed += 1) {
    const random = seeded(seed);
    const b = drawBracket(idsUpTo(n), random);
    const leaving = idsUpTo(n).sort(() => random() - 0.5);
    const last = leaving.pop();
    for (const id of leaving) withdraw(b, id);
    assert.deepEqual([finalists(b).champion, nextMatch(b), isFinished(b)], [last, null, true]);
  }
});

test('bỏ giải hai lần, hoặc sau khi đã thua hay vô địch, không đổi gì', () => {
  const b = drawBracket(idsUpTo(4), seeded(8));
  play(b);
  const unchanged = (id) => {
    const before = structuredClone(b);
    withdraw(b, id);
    assert.deepEqual(b, before);
  };
  unchanged(b.rounds[0][0].b); // Đã thua
  withdraw(b, b.rounds[0][0].a);
  unchanged(b.rounds[0][0].a); // Lần hai
  play(b);
  assert.ok(isFinished(b));
  unchanged(finalists(b).champion);
});

test('ghi kết quả cho trận đã xong không đổi gì', () => {
  const b = drawBracket(idsUpTo(4), seeded(9));
  const at = play(b);
  const before = structuredClone(b);
  recordResult(b, at, { winner: matchAt(b, at).b, score: [0, 2] });
  assert.deepEqual(b, before);
});

if (failures.length) {
  console.log(`\n❌ ${failures.length} test hỏng`);
  process.exit(1);
}
console.log('✅ TEST GIẢI ĐẤU ĐỀU PASS!');
