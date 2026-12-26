import assert from 'node:assert/strict';
import { applyResult, breakOutcome, rotateSeats } from '../server/arena.js';

// Đổi ghế: người thắng thành P1, người đầu hàng lên P2, người thua về cuối hàng.
const seats = (winnerSlot, queue, p2 = 'B') => rotateSeats({ p1: 'A', p2, queue, winnerSlot });
assert.deepEqual(seats('p1', ['C', 'D']), { p1: 'A', p2: 'C', queue: ['D', 'B'] });
assert.deepEqual(seats('p2', ['C', 'D']), { p1: 'B', p2: 'C', queue: ['D', 'A'] });
assert.deepEqual(seats('p2', ['C']), { p1: 'B', p2: 'C', queue: ['A'] });
assert.deepEqual(seats('p2', []), { p1: 'A', p2: 'B', queue: [] }, 'Không ai chờ thì không đổi ghế');
// CPU luôn nhường chỗ, thắng hay thua.
for (const w of ['p1', 'p2']) assert.deepEqual(seats(w, ['C'], null), { p1: 'A', p2: 'C', queue: [] });
const waiting = ['C', 'D'];
seats('p1', waiting);
assert.deepEqual(waiting, ['C', 'D'], 'Không được sửa hàng chờ đầu vào');

// Chuỗi thắng.
assert.deepEqual(applyResult({ p1: 2, p2: 0 }, 'p1', false), { p1: 3, p2: 0, broken: 0 });
assert.deepEqual(applyResult({ p1: 4, p2: 0 }, 'p2', false), { p1: 0, p2: 1, broken: 4 });
assert.deepEqual(applyResult({ p1: 3, p2: 0 }, 'p2', false), { p1: 0, p2: 1, broken: 3 });
assert.deepEqual(applyResult({ p1: 2, p2: 0 }, 'p2', false), { p1: 0, p2: 1, broken: 0 });
assert.deepEqual(applyResult({ p1: 5, p2: 0 }, 'p2', true), { p1: 5, p2: 0, broken: 0 }, 'Đấu CPU không tính chuỗi');

// Giờ nghỉ.
const base = { p1Ready: false, p2Ready: false, p2Responded: false, timeUp: false };
assert.equal(breakOutcome(base), 'wait');
assert.equal(breakOutcome({ ...base, p1Ready: true, p2Responded: true }), 'wait');
assert.equal(breakOutcome({ ...base, p1Ready: true, p2Ready: true, p2Responded: true }), 'start');
assert.equal(breakOutcome({ ...base, p2Responded: true, timeUp: true }), 'start');
assert.equal(breakOutcome({ ...base, p1Ready: true, timeUp: true }), 'skip');

console.log('✅ TEST SÀN ĐẤU VĂN PHÒNG ĐỀU PASS!');
