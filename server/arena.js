export const RESULT_SECONDS = 8;
export const BREAK_SECONDS = 15;
export const BROKEN_STREAK_MIN = 3;

// Người thắng thành P1, người đầu hàng lên P2, người thua về cuối hàng.
// p2 là null khi đấu CPU: CPU luôn nhường chỗ.
export function rotateSeats({ p1, p2, queue, winnerSlot }) {
  if (!queue.length) return { p1, p2, queue: [] };
  const [next, ...rest] = queue;
  if (p2 === null) return { p1, p2: next, queue: rest };
  const [winner, loser] = winnerSlot === 'p1' ? [p1, p2] : [p2, p1];
  return { p1: winner, p2: next, queue: [...rest, loser] };
}

// Chuỗi thắng sau một trận. broken là chuỗi vừa bị chặn, 0 nếu chưa đủ dài để nhắc tới.
export function applyResult({ p1, p2 }, winnerSlot, vsCpu) {
  if (vsCpu) return { p1, p2, broken: 0 };
  const ended = winnerSlot === 'p1' ? p2 : p1;
  return {
    p1: winnerSlot === 'p1' ? p1 + 1 : 0,
    p2: winnerSlot === 'p2' ? p2 + 1 : 0,
    broken: ended >= BROKEN_STREAK_MIN ? ended : 0,
  };
}

// Chỉ người mới lên mới phải nhận lượt. Người giữ ghế vừa đánh xong nên coi như có mặt.
export function breakOutcome({ p1Ready, p2Ready, p2Responded, timeUp }) {
  if (p1Ready && p2Ready) return 'start';
  if (!timeUp) return 'wait';
  return p2Responded ? 'start' : 'skip';
}
