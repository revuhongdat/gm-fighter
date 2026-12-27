// Câu chữ của giải đấu, tính từ phần cup trong room_update. Không đụng tới trang.
const ROUND_NAMES = ['CHUNG KẾT', 'BÁN KẾT', 'TỨ KẾT'];

export const roundName = (size, round) => ROUND_NAMES[Math.log2(size) - 1 - round];

export function matchName(size, round, index) {
  const name = roundName(size, round);
  return 2 ** (round + 1) === size ? name : `${name} ${index + 1}`;
}

const has = (match, id) => match.a === id || match.b === id;
export const personName = (cup, id) => cup.entrants.find((e) => e.id === id)?.name ?? '';
const pairName = (cup, { a, b }) => `${personName(cup, a)} – ${personName(cup, b)}`;

// Mọi trận theo đúng thứ tự đánh.
const inOrder = ({ rounds }) => rounds.flatMap((matches, round) => matches.map((match, index) => ({ match, round, index })));

export function matchTag(cup) {
  const { bracket, current } = cup;
  const name = matchName(bracket.size, current.round, current.index);
  const next = inOrder(bracket).find(({ match, round, index }) => !match.done && match.a !== null && match.b !== null &&
    !(round === current.round && index === current.index));
  return next ? `${name} · Kế tiếp: ${pairName(cup, next.match)}` : name;
}

const lostIn = (bracket, id) => inOrder(bracket).find(({ match }) => match.done && has(match, id) && match.winner !== id);

// Thoát lúc này có mất chỗ trong giải không.
export function stillIn(cup, id) {
  return Boolean(cup.bracket) && !cup.bracket.rounds.at(-1)[0].done && cup.entrants.some((e) => e.id === id) &&
    !cup.bracket.out[id] && !lostIn(cup.bracket, id);
}

export function personalLine(cup, id) {
  const { bracket, current, step } = cup;
  if (!cup.entrants.some((e) => e.id === id)) return '';
  if (!bracket) return 'Bạn đã đăng ký';
  if (cup.championId === id) return 'Bạn vô địch!';
  if (bracket.out[id]) return 'Bạn đã bỏ giải';
  const lost = lostIn(bracket, id);
  if (lost) return `Bạn dừng ở ${roundName(bracket.size, lost.round).toLowerCase()}`;
  const left = inOrder(bracket).filter(({ match }) => !match.done);
  const before = left.findIndex(({ match }) => has(match, id));
  const { match, round, index } = left[before];
  if (step === 'call' && current.round === round && current.index === index) return 'Tới lượt bạn';
  const opponent = match.a === id ? match.b : match.a;
  if (opponent !== null) {
    return `Bạn gặp ${personName(cup, opponent)}, ${before ? `còn ${before} trận nữa` : 'trận kế tiếp'}`;
  }
  const feeder = bracket.rounds[round - 1][index * 2 + (match.a === id ? 1 : 0)];
  if (feeder.a !== null && feeder.b !== null) return `Bạn chờ người thắng cặp ${pairName(cup, feeder)}`;
  return 'Bạn chờ đối thủ';
}

// Chữ trong một ô của sơ đồ: tên ở bên trái, tỉ số hoặc lý do ở bên phải. i là 0 (trên) hoặc 1 (dưới).
export function sideText(cup, match, round, i) {
  const id = i ? match.b : match.a;
  if (id !== null) return personName(cup, id);
  if (round === 0) return '(thẳng)';
  return match.done ? '—' : '?';
}

export function sideNote(cup, match, i) {
  const id = i ? match.b : match.a;
  if (match.score) return String(match.score[i]);
  if (id === null || !match.done || match.winner === id) return '';
  if (cup.bracket.out[id]) return 'bỏ giải';
  return match.note === 'absent' ? 'vắng' : '';
}

const FROZEN = 'Mọi người đang vắng, giải tạm dừng';

export function resultLine(cup, seconds) {
  if (cup.frozen) return FROZEN;
  return `${cup.bracket.rounds.at(-1)[0].done ? 'Lễ trao giải' : 'Trận kế tiếp'} sau ${seconds}`;
}

export function pauseLines(cup, seconds, awaySeconds) {
  if (cup.frozen) return [FROZEN];
  if (!cup.paused.length) return [`Tiếp tục sau ${seconds}`];
  return cup.paused.map((p) => `${personName(cup, p.id)} mất kết nối · chờ ${awaySeconds(p)}`);
}
