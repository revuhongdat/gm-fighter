import { getFighterConfig } from '../../shared/fighters.js?v=cup1';
import { personName, roundName, sideNote, sideText } from './cup-text.js?v=cup1';
import { fitText } from './result-card.js?v=cup1';

const SIZE = 1080;
const PIXEL_FONT = 'Silkscreen, monospace';
const GOLD = '#f5c542';
const EDGE = 50;
const TOP = 480; // Sơ đồ nằm từ đây xuống
const BOTTOM = 1040;
const GAP = 44;
const ROW = 46;

const championOf = (cup) => cup.entrants.find((e) => e.id === cup.championId);

export function cupCardFileName(cup) {
  return `gymo-giai-dau-${championOf(cup).fighterId}-${cup.entrants.length}-nguoi.png`;
}

function drawBracket(ctx, cup) {
  const { size, rounds } = cup.bracket;
  const width = (SIZE - 2 * EDGE - GAP * (rounds.length - 1)) / rounds.length;
  const middle = (round, index) => TOP + 40 + ((BOTTOM - TOP - 40) * (index + 0.5)) / rounds[round].length;
  rounds.forEach((matches, round) => {
    const x = EDGE + round * (width + GAP);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#94a3b8';
    fitText(ctx, roundName(size, round), x + width / 2, TOP + 20, width, 26);
    matches.forEach((match, index) => {
      const y = middle(round, index);
      if (round + 1 < rounds.length) {
        const turn = x + width + GAP / 2;
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(x + width, y);
        ctx.lineTo(turn, y);
        ctx.lineTo(turn, middle(round + 1, index >> 1));
        ctx.lineTo(x + width + GAP, middle(round + 1, index >> 1));
        ctx.stroke();
      }
      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(x, y - ROW, width, 2 * ROW, 8);
      ctx.fill();
      ctx.stroke();
      [match.a, match.b].forEach((id, i) => {
        const line = y + (i ? ROW : 0) - 14;
        ctx.fillStyle = id !== null && match.winner === id ? GOLD : '#94a3b8';
        const note = sideNote(cup, match, i);
        ctx.textAlign = 'right';
        fitText(ctx, note, x + width - 12, line, 90, 24);
        const noteWidth = note ? ctx.measureText(note).width + 12 : 0;
        ctx.textAlign = 'left';
        fitText(ctx, sideText(cup, match, round, i), x + 12, line, width - 24 - noteWidth, 26);
      });
    });
  });
}

// Ảnh vuông: nhà vô địch ở trên, sơ đồ đầy đủ ở dưới. Thiếu ảnh tướng thì phần chữ vẫn đủ.
export function drawCupCard(canvas, { cup, images }) {
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  const back = ctx.createRadialGradient(SIZE / 2, 380, 60, SIZE / 2, 480, 800);
  back.addColorStop(0, '#1b2d50');
  back.addColorStop(1, '#05070d');
  ctx.fillStyle = back;
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  fitText(ctx, 'GYMO FIGHTER', SIZE / 2, 84, 900, 50, PIXEL_FONT);

  const champion = championOf(cup);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(EDGE + 5, 125, 310, 310);
  if (images.portrait) ctx.drawImage(images.portrait, EDGE + 5, 125, 310, 310);
  ctx.lineWidth = 10;
  ctx.strokeStyle = GOLD;
  ctx.strokeRect(EDGE + 5, 125, 310, 310);

  const left = 410;
  const room = SIZE - EDGE - left;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#e2e8f0';
  fitText(ctx, 'NHÀ VÔ ĐỊCH GIẢI VĂN PHÒNG', left, 185, room, 36);
  ctx.fillStyle = GOLD;
  fitText(ctx, champion.name, left, 280, room, 80);
  ctx.fillStyle = '#cbd5e1';
  fitText(ctx, `Tướng: ${getFighterConfig(champion.fighterId).name}`, left, 345, room, 34);
  if (cup.runnerUpId !== null) fitText(ctx, `Á quân: ${personName(cup, cup.runnerUpId)}`, left, 400, room, 34);
  drawBracket(ctx, cup);
}
