// Giải đấu: luật chia nhánh và các dòng chữ trên màn hình.
import assert from 'node:assert/strict';
import {
  drawBracket, finalists, isFinished, nextMatch, recordResult, standing, withdraw,
} from '../server/bracket.js';
import { NetworkClient } from '../client/src/network.js';
import { cupCardFileName } from '../client/src/cup-card.js';
import { matchName, matchTag, pauseLines, personalLine, resultLine, roundName, sideNote, sideText, stillIn } from '../client/src/cup-text.js';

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

console.log('Chữ trên màn hình');

const NAMES = ['Đạt', 'Hà', 'Minh', 'Lan', 'Triều', 'Uyên', 'An', 'Gấm'];
// Đối tượng cup như máy chủ gửi, sơ đồ không xáo để biết trước ai gặp ai: 1–2, 3–4, 5–6, 7–8.
function cupOf(n, step = 'call') {
  const bracket = drawBracket(idsUpTo(n), () => 0.999999);
  const cup = {
    step, bracket, current: null, championId: null,
    entrants: idsUpTo(n).map((id) => ({ id, name: NAMES[id - 1], fighterId: 'dat', away: false })),
  };
  cup.sync = () => { cup.current = nextMatch(bracket); cup.championId = finalists(bracket).champion; return cup; };
  return cup.sync();
}
const pairs = (cup) => cup.bracket.rounds[0].map((m) => [m.a, m.b]);
const nameOf = (id) => NAMES[id - 1];

test('tên vòng và tên trận', () => {
  assert.deepEqual([0, 1, 2].map((r) => roundName(8, r)), ['TỨ KẾT', 'BÁN KẾT', 'CHUNG KẾT']);
  assert.deepEqual([0, 1].map((r) => roundName(4, r)), ['BÁN KẾT', 'CHUNG KẾT']);
  assert.deepEqual([matchName(8, 0, 2), matchName(8, 2, 0)], ['TỨ KẾT 3', 'CHUNG KẾT']);
});

test('dòng ở góc TV', () => {
  const cup = cupOf(4, 'fight');
  const [, [c, d]] = pairs(cup);
  assert.equal(matchTag(cup), `BÁN KẾT 1 · Kế tiếp: ${nameOf(c)} – ${nameOf(d)}`);
  play(cup.bracket); cup.sync();
  assert.equal(matchTag(cup), 'BÁN KẾT 2', 'Chưa biết ai vào chung kết');
  play(cup.bracket); cup.sync();
  assert.equal(matchTag(cup), 'CHUNG KẾT');
});

test('dòng riêng của từng người', () => {
  const cup = cupOf(8);
  const [[a, b], [c, d], [e]] = pairs(cup);
  const line = (id) => personalLine(cup, id);
  assert.equal(line(undefined), '');
  assert.equal(line(99), '');
  assert.equal(line(a), 'Tới lượt bạn');
  assert.equal(line(c), `Bạn gặp ${nameOf(d)}, còn 1 trận nữa`);
  play(cup.bracket); cup.sync();
  assert.equal(line(c), 'Tới lượt bạn');
  assert.equal(line(a), `Bạn chờ người thắng cặp ${nameOf(c)} – ${nameOf(d)}`);
  assert.equal(line(b), 'Bạn dừng ở tứ kết');
  withdraw(cup.bracket, e); cup.sync();
  assert.equal(line(e), 'Bạn đã bỏ giải');
  play(cup.bracket); cup.sync();
  assert.equal(line(a), `Bạn gặp ${nameOf(c)}, còn 1 trận nữa`);
  play(cup.bracket); // Tứ kết cuối
  play(cup.bracket); cup.sync(); // Bán kết 1: a thắng
  assert.equal(line(c), 'Bạn dừng ở bán kết');
  play(cup.bracket);
  const [semi] = [cup.bracket.rounds[1][1]];
  assert.equal(semi.done, true);
  cup.sync();
  assert.equal(line(a), 'Tới lượt bạn');
  play(cup.bracket); cup.sync(); cup.step = 'champion';
  assert.equal(line(a), 'Bạn vô địch!');
  assert.equal(line(semi.winner), 'Bạn dừng ở chung kết');
});

test('trận mình ngay sau, đối thủ còn xa', () => {
  const cup = cupOf(8, 'result');
  const [[a, b], [c, d]] = pairs(cup);
  play(cup.bracket); // Trận 1 vừa xong, cup.current vẫn là trận 1
  assert.equal(personalLine(cup, c), `Bạn gặp ${nameOf(d)}, trận kế tiếp`);
  assert.equal(personalLine(cup, b), 'Bạn dừng ở tứ kết');
  const eight = cupOf(8);
  play(eight.bracket); play(eight.bracket); play(eight.bracket); play(eight.bracket);
  play(eight.bracket); eight.sync();
  assert.match(personalLine(eight, a), /^Bạn chờ người thắng cặp /);
  const three = cupOf(8);
  recordResult(three.bracket, { round: 0, index: 0 }, { winner: null, note: 'absent' });
  assert.equal(personalLine(three, a), 'Bạn dừng ở tứ kết');
});

test('chưa biết cả cặp mình phải chờ', () => {
  const cup = cupOf(8);
  // Hai tứ kết đầu và bán kết 1 xong, tứ kết 3–4 chưa đánh: chung kết chưa có cặp bán kết 2.
  play(cup.bracket); play(cup.bracket);
  recordResult(cup.bracket, { round: 1, index: 0 }, { winner: cup.bracket.rounds[1][0].a, score: [2, 0] });
  cup.sync();
  assert.equal(personalLine(cup, cup.bracket.rounds[1][0].a), 'Bạn chờ đối thủ');
});

test('đăng ký, và còn trong giải hay không', () => {
  const cup = { ...cupOf(3), step: 'signup', bracket: null, current: null };
  assert.equal(personalLine(cup, 1), 'Bạn đã đăng ký');
  assert.equal(stillIn(cup, 1), false, 'Chưa bốc thăm thì thoát không mất gì');
  const running = cupOf(4);
  const [[a, b], [c]] = pairs(running);
  play(running.bracket);
  withdraw(running.bracket, c);
  assert.deepEqual([a, b, c, 99, undefined].map((id) => stillIn(running, id)), [true, false, false, false, false]);
});

test('ô trong sơ đồ và tên tệp ảnh', () => {
  const three = cupOf(3);
  const [bye, real] = three.bracket.rounds[0][0].note === 'bye' ? three.bracket.rounds[0] : [...three.bracket.rounds[0]].reverse();
  const empty = bye.a === null ? 0 : 1;
  assert.deepEqual([sideText(three, bye, 0, empty), sideNote(three, bye, empty)], ['(thẳng)', '']);
  assert.equal(sideText(three, real, 0, 0), nameOf(real.a));
  assert.equal(three.bracket.rounds[1][0].a === null ? sideText(three, three.bracket.rounds[1][0], 1, 0) : '?', '?');
  play(three.bracket);
  assert.deepEqual([0, 1].map((i) => sideNote(three, real, i)).sort(), real.score.map(String).sort());
  const four = cupOf(4);
  const [first, second] = four.bracket.rounds[0];
  withdraw(four.bracket, first.a);
  recordResult(four.bracket, { round: 0, index: 1 }, { winner: second.a, note: 'absent' });
  assert.deepEqual([0, 1].map((i) => sideNote(four, first, i)), ['bỏ giải', '']);
  assert.deepEqual([0, 1].map((i) => sideNote(four, second, i)), ['', 'vắng']);
  const eight = cupOf(8);
  eight.championId = 1;
  assert.equal(cupCardFileName(eight), 'gymo-giai-dau-dat-8-nguoi.png');
});

test('nhà vô địch thoát thì không bị báo là bỏ giải', () => {
  const cup = cupOf(4);
  play(cup.bracket); play(cup.bracket); play(cup.bracket); cup.sync();
  assert.equal(stillIn(cup, cup.championId), false);
});

test('dòng đếm giờ khi xem kết quả và khi dừng', () => {
  const cup = cupOf(4, 'result');
  play(cup.bracket);
  assert.equal(resultLine(cup, 8), 'Trận kế tiếp sau 8');
  play(cup.bracket); play(cup.bracket);
  assert.equal(resultLine(cup, 8), 'Lễ trao giải sau 8');
  const frozen = 'Mọi người đang vắng, giải tạm dừng';
  assert.equal(resultLine({ ...cupOf(4, 'result'), frozen: true }, 0), frozen);
  const paused = { ...cupOf(4, 'paused'), paused: [{ id: 1, left: 24 }, { id: 2, left: 9 }] };
  assert.deepEqual(pauseLines(paused, 0, (p) => p.left), ['Đạt mất kết nối · chờ 24', 'Hà mất kết nối · chờ 9']);
  assert.deepEqual(pauseLines({ ...paused, paused: [] }, 3), ['Tiếp tục sau 3']);
  assert.deepEqual(pauseLines({ ...paused, frozen: true }, 0), [frozen]);
});

console.log('Kết nối của trình duyệt');

test('ổ cắm cũ đóng muộn không làm hỏng kết nối mới', () => {
  const sockets = [];
  globalThis.window = { location: { protocol: 'http:', host: 'x' } };
  globalThis.WebSocket = class extends EventTarget {
    static OPEN = 1;
    readyState = 0;
    constructor() { super(); sockets.push(this); }
    open() { this.readyState = 1; this.dispatchEvent(new Event('open')); }
    close() { this.readyState = 2; }
    die() { this.readyState = 3; this.dispatchEvent(new Event('error')); this.dispatchEvent(new Event('close')); }
  };
  let drops = 0;
  const net = new NetworkClient(() => {}, () => { drops += 1; });
  net.connect().catch(() => {});
  sockets[0].open();
  net.disconnect(); // Kết nối chết lặng, trang tự bỏ rồi nối lại
  net.pending = null; // Lần bắt tay đầu đã xong; ở đây chưa kịp qua một nhịp
  net.connect().catch(() => {});
  sockets[1].open();
  sockets[0].die();
  assert.equal(net.connected, true);
  assert.equal(drops, 0);
  sockets[1].die();
  assert.equal(drops, 1, 'Lần rớt sau vẫn phải được báo để tự vào lại');
});

if (failures.length) {
  console.log(`\n❌ ${failures.length} test hỏng`);
  process.exit(1);
}
console.log('✅ TEST GIẢI ĐẤU ĐỀU PASS!');
