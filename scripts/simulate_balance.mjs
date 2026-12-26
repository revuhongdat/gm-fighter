// node scripts/simulate_balance.mjs [số trận mỗi cặp] [--bots] [--matchups id id ...]
import { MatchPhase, TICK_RATE } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { FIGHTER_LIST } from '../shared/fighters.js';

const count = Number(process.argv[2] ?? 5);
const maxTicks = 40_000;
const seed = 0x12345678;
const matchupFlag = process.argv.indexOf('--matchups');
const matchupIds = matchupFlag < 0 ? [] : process.argv.slice(matchupFlag + 1);
const playBots = process.argv.includes('--bots');
const results = [];
const rounds = [];
let timeouts = 0;
let finished = 0;
let stalled = 0;
const random = Math.random;
let state = seed;

// Bot chỉ lặp một chiêu ở P1. Vượt ngưỡng nghĩa là lại có một chiêu lặp thắng được CPU mức Khó.
const spam = (range, every, held, tapped) => (match) => {
  const { p1, p2 } = match.fighters;
  const toward = p2.x > p1.x ? { right: true } : { left: true };
  if (Math.abs(p2.x - p1.x) > range) return toward;
  return match.tick % every === 0 ? { ...held, ...tapped } : held;
};
const BOTS = [
  { name: 'quét', limit: 0.10, control: spam(185, 3, { down: true }, { kick: true }) },
  { name: 'đấm', limit: 0.45, control: spam(150, 4, {}, { punch: true }) },
  { name: 'vật', limit: 0.10, control: spam(120, 4, {}, { guard: true, punch: true }) },
  { name: 'đỡ', limit: 0.05, control: () => ({ guard: true }) },
];

function playMatch(i1, i2, i, control, onEvents) {
  // Giữ seed từng trận cố định để một trận dài hơn không đổi seed của các cặp còn lại.
  state = (seed ^ Math.imul(i1 * FIGHTER_LIST.length + i2 + 1, 0x9e3779b1) ^
    Math.imul(i + 1, 0x85ebca6b)) >>> 0;
  const match = new FightingEngine(FIGHTER_LIST[i1].id, FIGHTER_LIST[i2].id);
  let elapsed = 0;
  while (match.phase !== MatchPhase.MATCH_OVER && elapsed < maxTicks) {
    onEvents(match, match.step({ p1: control(match), p2: computeAIInput(match, 'p2') }));
    elapsed += 1;
  }
  return { winner: match.phase === MatchPhase.MATCH_OVER ? match.winnerSlot : null, elapsed };
}

try {
  Math.random = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  if (playBots) {
    console.table(BOTS.map(({ name, limit, control }) => {
      let wins = 0, games = 0;
      for (const i1 of FIGHTER_LIST.keys()) for (const i2 of FIGHTER_LIST.keys()) for (let i = 0; i < count; i += 1) {
        const { winner } = playMatch(i1, i2, i, control, () => {});
        if (!winner) { stalled += 1; continue; }
        wins += Number(winner === 'p1');
        games += 1;
      }
      const passed = wins / games <= limit;
      if (!passed) process.exitCode = 1;
      return { Bot: name, 'Thắng CPU': `${(100 * wins / games).toFixed(1)}%`, 'Ngưỡng': `${100 * limit}%`, 'Kết quả': passed ? 'đạt' : 'VƯỢT NGƯỠNG' };
    }));
  } else for (const [i1, p1] of FIGHTER_LIST.entries()) {
    for (const [i2, p2] of FIGHTER_LIST.entries()) {
      let winsP1 = 0, winsP2 = 0, ticks = 0;
      for (let i = 0; i < count; i += 1) {
        const { winner, elapsed } = playMatch(i1, i2, i, m => computeAIInput(m, 'p1'), (match, events) => {
          const end = events.find(e => e.type === 'ko' || e.type === 'draw');
          if (!end) return;
          // Trừ thời gian giới thiệu mỗi hiệp. Giữ thời gian khựng trong thời lượng thực.
          rounds.push(match.tick / TICK_RATE - 1.9);
          if (match.roundTimer <= 0) timeouts += 1;
        });
        if (!winner) { stalled += 1; continue; }
        if (winner === 'p1') winsP1 += 1;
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

if (results.length) console.table(FIGHTER_LIST.map((f) => {
  const games = results.filter((r) => (r.P1 === f.name || r.P2 === f.name) && r.P1 !== r.P2);
  const wins = games.reduce((n, r) => n + (r.P1 === f.name ? r.winsP1 : r.winsP2), 0);
  const total = games.reduce((n, r) => n + r.winsP1 + r.winsP2, 0);
  return { 'Nhân vật': f.name, Thắng: wins, 'Số trận': total, 'Tỉ lệ': total ? `${(100 * wins / total).toFixed(1)}%` : '—' };
}));
const selected = FIGHTER_LIST.filter(f => matchupIds.includes(f.id));
if (results.length && selected.length >= 2) {
  console.table(selected.flatMap((a, index) => selected.slice(index + 1).map(b => {
    const first = results.find(r => r.P1 === a.name && r.P2 === b.name);
    const second = results.find(r => r.P1 === b.name && r.P2 === a.name);
    return { 'Cặp đấu': `${a.name} – ${b.name}`, 'Bên đầu thắng': first.winsP1 + second.winsP2,
      'Bên sau thắng': first.winsP2 + second.winsP1 };
  })));
}
if (results.length) console.log(`Hoàn tất ${finished}/${finished + stalled} trận BO3.`);
if (rounds.length) {
  rounds.sort((a, b) => a - b);
  console.log(`Trung vị mỗi hiệp ${rounds[Math.floor(rounds.length / 2)].toFixed(1)} giây, ${rounds.filter(t => t <= 20).length}/${rounds.length} hiệp kết thúc trong 20 giây, ${timeouts} hiệp hết giờ (${(100 * timeouts / rounds.length).toFixed(1)}%).`);
}
if (stalled) {
  console.log(`${stalled} trận không kết thúc trong ${maxTicks} khung.`);
  process.exitCode = 1;
}
