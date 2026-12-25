import { MatchPhase, TICK_RATE } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { FIGHTER_LIST } from '../shared/fighters.js';

const count = Number(process.argv[2] ?? 5);
const maxTicks = 20_000;
const seed = 0x12345678;
const results = [];
let finished = 0;
let stalled = 0;
const random = Math.random;
let state = seed;

try {
  Math.random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (const p1 of FIGHTER_LIST) {
    for (const p2 of FIGHTER_LIST) {
      let winsP1 = 0, winsP2 = 0, ticks = 0;
      for (let i = 0; i < count; i += 1) {
        const match = new FightingEngine(p1.id, p2.id);
        let elapsed = 0;
        while (match.phase !== MatchPhase.MATCH_OVER && elapsed < maxTicks) {
          match.step({ p1: computeAIInput(match, 'p1'), p2: computeAIInput(match, 'p2') });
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
console.log(`Hoàn tất ${finished}/${finished + stalled} trận BO3.`);
if (stalled) process.exitCode = 1;
