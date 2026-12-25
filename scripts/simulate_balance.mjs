import { MatchPhase, TICK_RATE } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { FIGHTER_LIST } from '../shared/fighters.js';

const count = Number(process.argv[2] ?? 5);
const maxTicks = 20_000;
const seed = 0x12345678;
const matchupFlag = process.argv.indexOf('--matchups');
const matchupIds = matchupFlag < 0 ? [] : process.argv.slice(matchupFlag + 1);
const results = [];
const rounds = [];
let finished = 0;
let stalled = 0;
const random = Math.random;
let state = seed;

try {
  Math.random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (const [i1, p1] of FIGHTER_LIST.entries()) {
    for (const [i2, p2] of FIGHTER_LIST.entries()) {
      let winsP1 = 0, winsP2 = 0, ticks = 0;
      for (let i = 0; i < count; i += 1) {
        // Giữ seed từng trận cố định để một trận dài hơn không đổi seed của các cặp còn lại.
        state = (seed ^ Math.imul(i1 * FIGHTER_LIST.length + i2 + 1, 0x9e3779b1) ^
          Math.imul(i + 1, 0x85ebca6b)) >>> 0;
        const match = new FightingEngine(p1.id, p2.id);
        let elapsed = 0;
        while (match.phase !== MatchPhase.MATCH_OVER && elapsed < maxTicks) {
          const events = match.step({ p1: computeAIInput(match, 'p1'), p2: computeAIInput(match, 'p2') });
          if (events.some(e => e.type === 'ko' || e.type === 'draw')) {
            // Trừ thời gian giới thiệu mỗi hiệp. Giữ thời gian khựng trong thời lượng thực.
            rounds.push(match.tick / TICK_RATE - 1.9);
          }
          elapsed += 1;
        }
        if (match.phase !== MatchPhase.MATCH_OVER) { stalled += 1; continue; }
        if (match.winnerSlot === 'p1') winsP1 += 1;
        else winsP2 += 1;
        ticks += elapsed;
      }
      finished += winsP1 + winsP2;
      results.push({ P1: p1.name, P2: p2.name, winsP1, winsP2, avgSec: (winsP1 + winsP2) ? (ticks / TICK_RATE / (winsP1 + winsP2)).toFixed(1) : '—' });
    }
  }
} finally {
  Math.random = random;
}

console.table(FIGHTER_LIST.map((f) => {
  const games = results.filter((r) => (r.P1 === f.name || r.P2 === f.name) && r.P1 !== r.P2);
  const wins = games.reduce((n, r) => n + (r.P1 === f.name ? r.winsP1 : r.winsP2), 0);
  const total = games.reduce((n, r) => n + r.winsP1 + r.winsP2, 0);
  return { 'Nhân vật': f.name, Thắng: wins, 'Số trận': total, 'Tỉ lệ': total ? `${(100 * wins / total).toFixed(1)}%` : '—' };
}));
const selected = FIGHTER_LIST.filter(f => matchupIds.includes(f.id));
if (selected.length >= 2) {
  console.table(selected.flatMap((a, index) => selected.slice(index + 1).map(b => {
    const first = results.find(r => r.P1 === a.name && r.P2 === b.name);
    const second = results.find(r => r.P1 === b.name && r.P2 === a.name);
    return { 'Cặp đấu': `${a.name} – ${b.name}`, 'Bên đầu thắng': first.winsP1 + second.winsP2,
      'Bên sau thắng': first.winsP2 + second.winsP1 };
  })));
}
console.log(`Hoàn tất ${finished}/${finished + stalled} trận BO3.`);
if (rounds.length) {
  rounds.sort((a, b) => a - b);
  console.log(`Trung vị mỗi hiệp ${rounds[Math.floor(rounds.length / 2)].toFixed(1)} giây, ${rounds.filter(t => t <= 20).length}/${rounds.length} hiệp kết thúc trong 20 giây.`);
}
if (stalled) process.exitCode = 1;
