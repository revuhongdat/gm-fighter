// Sơ đồ giải đấu loại trực tiếp. Chỉ có luật, không biết gì về mạng và đồng hồ.
export const MIN_ENTRANTS = 3;
export const MAX_ENTRANTS = 8;

const emptyMatch = () => ({ a: null, b: null, winner: null, score: null, note: null, done: false });

function shuffled(list, random) {
  const result = [...list];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Các cặp nhận chỗ trống: lấy xen kẽ hai nửa sơ đồ để không nửa nào nhẹ hơn hẳn.
function byePairs(pairs, count, random) {
  const half = pairs / 2;
  const indexes = Array.from({ length: pairs }, (_, i) => i);
  const [first, second] = shuffled([indexes.slice(0, half), indexes.slice(half)], random)
    .map((side) => shuffled(side, random));
  return new Set(first.flatMap((pair, i) => [pair, second[i]]).slice(0, count));
}

export function drawBracket(ids, random = Math.random) {
  const size = ids.length <= 4 ? 4 : 8;
  const rounds = [];
  for (let pairs = size / 2; pairs >= 1; pairs /= 2) rounds.push(Array.from({ length: pairs }, emptyMatch));
  const order = shuffled(ids, random);
  const byes = byePairs(size / 2, size - ids.length, random);
  rounds[0].forEach((match, i) => {
    match.a = order.pop();
    if (!byes.has(i)) match.b = order.pop();
  });
  const bracket = { size, rounds, out: {} };
  settle(bracket);
  return bracket;
}

function finish(bracket, round, index, result) {
  Object.assign(bracket.rounds[round][index], result, { done: true });
  const next = bracket.rounds[round + 1]?.[index >> 1];
  if (next) next[index % 2 ? 'b' : 'a'] = result.winner;
}

const ready = ({ rounds }, round, index) =>
  round === 0 || (rounds[round - 1][index * 2].done && rounds[round - 1][index * 2 + 1].done);

// Xử các trận không cần đánh. Đi từ vòng đầu nên một lượt là đủ.
function settle(bracket) {
  const gone = (id) => id !== null && Boolean(bracket.out[id]);
  bracket.rounds.forEach((matches, round) => matches.forEach((match, index) => {
    if (match.done || !ready(bracket, round, index)) return;
    const { a, b } = match;
    const playable = [a, b].filter((id) => id !== null && !gone(id));
    if (playable.length === 2) return;
    const winner = playable[0] ?? null;
    const note = winner === null ? 'empty' : gone(a) || gone(b) ? 'withdrawn' : 'bye';
    finish(bracket, round, index, { winner, note });
  }));
}

export function nextMatch(bracket) {
  for (const [round, matches] of bracket.rounds.entries()) {
    const index = matches.findIndex((m, i) => !m.done && ready(bracket, round, i));
    if (index >= 0) return { round, index };
  }
  return null;
}

export function recordResult(bracket, { round, index }, { winner, score = null, note = null }) {
  if (bracket.rounds[round][index].done) return;
  finish(bracket, round, index, { winner, score, note });
  settle(bracket);
}

export function isAlive(bracket, id) {
  return !bracket.out[id] && !bracket.rounds.flat()
    .some((m) => m.done && m.winner !== id && (m.a === id || m.b === id));
}

export function withdraw(bracket, id) {
  if (isFinished(bracket) || !isAlive(bracket, id)) return;
  bracket.out[id] = 'withdrawn';
  settle(bracket);
}

export const isFinished = (bracket) => bracket.rounds.at(-1)[0].done;

export function finalists(bracket) {
  const { a, b, winner } = bracket.rounds.at(-1)[0];
  if (winner === null) return { champion: null, runnerUp: null };
  return { champion: winner, runnerUp: winner === a ? b : a };
}

// Vô địch đứng đầu, rồi tới người bị loại muộn hơn.
export function standing(bracket) {
  const ids = [finalists(bracket).champion, ...bracket.rounds.toReversed().flat().flatMap((m) => [m.a, m.b])];
  return [...new Set(ids.filter((id) => id !== null))];
}
