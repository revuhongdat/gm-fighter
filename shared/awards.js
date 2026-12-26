import { MAX_HP } from './constants.js?v=match1';

const shownHp = (hp) => Math.max(1, Math.round(hp));
// Đếm so với mốc: từ 1 điểm trở lên mới được xét.
const count = (key, target) => (s) => s[key] / target;

// Điểm cao nhất thắng, bằng điểm thì dòng trên thắng.
const AWARDS = [
  { id: 'comeback', label: 'Lội ngược dòng',
    score: (s) => (s.lowestWinHp !== null && s.lowestWinHp <= MAX_HP * 0.1 ? 2 : 0),
    detail: (s) => `Thắng khi chỉ còn ${shownHp(s.lowestWinHp)} máu` },
  { id: 'untouched', label: 'Không một vết xước',
    score: (s) => (s.highestWinHp !== null && s.highestWinHp >= MAX_HP * 0.8 ? 2 : 0),
    detail: (s) => `Thắng khi còn ${shownHp(s.highestWinHp)} máu` },
  { id: 'throw', label: 'Trùm vật', score: count('throw', 2), detail: (s) => `Vật trúng ${s.throw} lần` },
  { id: 'sweep', label: 'Vua quét sàn', score: count('sweep', 5), detail: (s) => `Quét trúng ${s.sweep} cú` },
  { id: 'block', label: 'Thánh đỡ đòn', score: count('block', 15), detail: (s) => `Đỡ được ${s.block} đòn` },
  { id: 'combo', label: 'Vua combo', score: count('combo', 5), detail: (s) => `Combo dài nhất ${s.combo} đòn` },
  { id: 'projectile', label: 'Kho đạn văn phòng', score: count('projectile', 14), detail: (s) => `Ném trúng ${s.projectile} phát` },
  { id: 'kick', label: 'Chân dài công sở', score: count('kick', 38), detail: (s) => `Đá trúng ${s.kick} cú` },
  { id: 'punch', label: 'Tay nhanh hơn não', score: count('punch', 40), detail: (s) => `Đấm trúng ${s.punch} cú` },
  { id: 'jump', label: 'Chân lò xo', score: count('jump', 20), detail: (s) => `Nhảy ${s.jump} lần` },
];
const WINNER_DEFAULT = { id: 'employee', label: 'Nhân viên của tháng', detail: 'Làm đều tay, thắng đều đều' };
const LOSER_DEFAULT = { id: 'punchbag', label: 'Bao cát của tháng', detail: 'Chịu đòn thay cả phòng' };

const emptyStats = () => ({
  punch: 0, kick: 0, sweep: 0, throw: 0, projectile: 0, block: 0, jump: 0, combo: 0,
  lowestWinHp: null, highestWinHp: null,
});

export const createStats = () => ({ p1: emptyStats(), p2: emptyStats() });

export function recordEvents(stats, events, fighters) {
  for (const e of events) {
    if (e.type === 'hit') {
      const s = stats[e.attackerSlot];
      s[e.move] += 1;
      s.combo = Math.max(s.combo, e.combo);
    } else if (e.type === 'block' || e.type === 'jump') {
      stats[e.slot][e.type] += 1;
    } else if (e.type === 'ko') {
      const s = stats[e.winnerSlot];
      const { hp } = fighters[e.winnerSlot];
      s.lowestWinHp = Math.min(s.lowestWinHp ?? hp, hp);
      s.highestWinHp = Math.max(s.highestWinHp ?? hp, hp);
    }
  }
}

function pickAward(stats, fallback, takenId) {
  let best = null;
  let bestScore = 0;
  for (const award of AWARDS) {
    const score = award.score(stats);
    if (award.id === takenId || score < 1 || score <= bestScore) continue;
    best = award;
    bestScore = score;
  }
  return best ? { id: best.id, label: best.label, detail: best.detail(stats) } : { ...fallback };
}

export function pickAwards(stats, winnerSlot) {
  const loserSlot = winnerSlot === 'p1' ? 'p2' : 'p1';
  const winner = pickAward(stats[winnerSlot], WINNER_DEFAULT);
  const loser = pickAward(stats[loserSlot], LOSER_DEFAULT, winner.id);
  return { [winnerSlot]: winner, [loserSlot]: loser };
}
