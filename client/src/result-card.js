import { getFighterConfig } from '../../shared/fighters.js?v=cup1';

const SIZE = 1080;
const FONT = 'Chakra Petch, sans-serif';
const PIXEL_FONT = 'Silkscreen, monospace';
const GOLD = '#f5c542';

const otherSlot = (slot) => (slot === 'p1' ? 'p2' : 'p1');

export function cardFileName(state) {
  const winner = state.fighters[state.winnerSlot];
  const loser = state.fighters[otherSlot(state.winnerSlot)];
  return `gymo-${winner.fighterId}-${winner.roundsWon}-${loser.roundsWon}-${loser.fighterId}.png`;
}

// Chữ dài thì thu nhỏ cỡ chữ cho vừa bề ngang.
export function fitText(ctx, text, x, y, maxWidth, size, font = FONT) {
  let px = size;
  do {
    ctx.font = `700 ${px}px ${font}`;
    px -= 2;
  } while (px > 16 && ctx.measureText(text).width > maxWidth);
  ctx.fillText(text, x, y, maxWidth);
}

// Ảnh nào chưa tải được thì để nền tối, phần chữ vẫn đủ.
export function drawResultCard(canvas, { state, names, images }) {
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b1220';
  ctx.fillRect(0, 0, SIZE, SIZE);
  if (images.stage) {
    const { width, height } = images.stage;
    ctx.drawImage(images.stage, (width - height) / 2, 0, height, height, 0, 0, SIZE, SIZE);
  }
  const shade = ctx.createLinearGradient(0, 0, 0, SIZE);
  shade.addColorStop(0, 'rgba(6, 10, 20, 0.72)');
  shade.addColorStop(1, 'rgba(6, 10, 20, 0.9)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, SIZE, SIZE);

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = GOLD;
  fitText(ctx, 'GYMO FIGHTER', SIZE / 2, 112, 900, 64, PIXEL_FONT);

  for (const slot of ['p1', 'p2']) {
    const fighter = state.fighters[slot];
    const cfg = getFighterConfig(fighter.fighterId);
    const won = slot === state.winnerSlot;
    const x = slot === 'p1' ? 60 : 640; // Mép trái cột, rộng 380
    const center = x + 190;
    const portrait = images.fighters[cfg.id]?.portrait;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(x, 170, 380, 380);
    if (portrait) ctx.drawImage(portrait, x, 170, 380, 380);
    ctx.lineWidth = 10;
    ctx.strokeStyle = won ? GOLD : '#475569';
    ctx.strokeRect(x, 170, 380, 380);
    if (won) {
      ctx.fillStyle = GOLD;
      ctx.fillRect(x - 5, 500, 390, 55);
      ctx.fillStyle = '#0f172a';
      fitText(ctx, 'CHIẾN THẮNG', center, 540, 360, 34);
    }

    ctx.fillStyle = '#fff';
    fitText(ctx, cfg.name.toUpperCase(), center, 620, 380, 52);
    ctx.fillStyle = '#94a3b8';
    fitText(ctx, names[slot], center, 662, 380, 30);

    const award = state.awards[slot];
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = won ? GOLD : '#64748b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x - 20, 700, 420, 150, 16);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = won ? GOLD : '#e2e8f0';
    fitText(ctx, award.label, center, 768, 376, 42);
    ctx.fillStyle = '#cbd5e1';
    fitText(ctx, award.detail, center, 818, 376, 28);
  }

  const { p1, p2 } = state.fighters;
  ctx.fillStyle = '#fff';
  fitText(ctx, `${p1.roundsWon}-${p2.roundsWon}`, SIZE / 2, 390, 180, 84, PIXEL_FONT);

  const winner = getFighterConfig(state.fighters[state.winnerSlot].fighterId);
  ctx.fillStyle = '#fff';
  fitText(ctx, `"${winner.quotes.win}"`, SIZE / 2, 950, 960, 40);
  ctx.fillStyle = '#94a3b8';
  fitText(ctx, `${winner.name} nói sau trận`, SIZE / 2, 1000, 960, 26);
}
