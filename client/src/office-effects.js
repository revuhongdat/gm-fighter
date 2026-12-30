import { FIGHTER_LIST } from '/shared/fighters.js?v=art2';
import { FLOOR_Y, STAGE_WIDTH } from '/shared/constants.js?v=art2';

const TAU = 2 * Math.PI;
const INK = '#0b1024';
const WHITE = '#fffefa';
const RGB = ['#ff6d82', '#63ffbc', '#64c9ff'];
const emblems = new Map();

function emblem(style) {
  if (emblems.has(style)) return emblems.get(style);
  const fighter = FIGHTER_LIST.find(
    (f) => f.moves.special1.projectileStyle === style || f.moves.special2.projectileStyle === style
  );
  const color = fighter?.accentColor || '#b8eaff';
  const image = document.createElement('canvas');
  image.width = image.height = 64;
  const c = image.getContext('2d');
  c.scale(2, 2);
  c.lineJoin = 'round';
  c.lineCap = 'round';

  const fill = (tint, edge = INK) => {
    if (edge) {
      c.lineWidth = 3;
      c.strokeStyle = edge;
      c.stroke();
    }
    c.fillStyle = tint;
    c.fill();
  };
  const rect = (x, y, w, h, r, tint, edge) => {
    c.beginPath();
    c.roundRect(x, y, w, h, r);
    fill(tint, edge);
  };
  const disc = (x, y, radius, tint, edge) => {
    c.beginPath();
    c.arc(x, y, radius, 0, TAU);
    fill(tint, edge);
  };
  const path = (points, tint, edge) => {
    c.beginPath();
    for (let i = 0; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    fill(tint, edge);
  };

  switch (style) {
    case 'wired_mouse':
      // Chuột gaming đen có bánh lăn & đèn LED xanh ngọc của Đạt
      rect(7, 8, 18, 16, 7, '#1f2937');
      rect(8, 10, 8, 6, 3, '#374151', null);
      rect(16, 10, 8, 6, 3, '#374151', null);
      rect(15, 10, 2, 5, 1, '#2ef4cc', null);
      rect(11, 18, 10, 3, 1, '#2ef4cc', null);
      break;
    case 'middle_finger':
      // Bàn tay pixel lớn giơ ngón giữa comic của Đạt
      rect(7, 15, 18, 13, 4, '#f0be96');
      rect(13, 2, 6, 16, 2, '#f0be96');
      rect(8, 13, 4, 6, 1, '#e5aa80', null);
      rect(20, 13, 4, 6, 1, '#e5aa80', null);
      rect(15, 4, 2, 9, 0, '#ffe4c4', null);
      break;
    case 'tws_earbuds':
      // Tai nghe không dây TWS trắng bóng của Triều
      disc(15, 10, 7, '#f8fafc');
      disc(15, 10, 3.5, '#1e293b', null);
      rect(13, 14, 5, 13, 2, '#f8fafc');
      rect(14, 24, 3, 2, 0, '#ff637e', null);
      break;
    case 'dumbbell_lob':
      // Quả tạ tay phòng gym lục giác 20KG của Triều
      rect(10, 13, 12, 6, 1, '#94a3b8');
      rect(3, 6, 8, 20, 2, '#1e293b');
      rect(21, 6, 8, 20, 2, '#1e293b');
      rect(5, 9, 2, 14, 0, '#64748b', null);
      rect(23, 9, 2, 14, 0, '#64748b', null);
      break;
    case 'keyboard_throw':
      // Bàn phím cơ RGB đen của Hoàng
      rect(2, 9, 28, 14, 2, '#1e293b');
      for (let r = 0; r < 3; r += 1) {
        for (let k = 0; k < 6; k += 1) {
          rect(5 + k * 4, 12 + r * 3, 3, 2, 0, RGB[(k + r) % 3], null);
        }
      }
      break;
    case 'kettle_throw':
      // Ấm siêu tốc inox đang sôi bốc hơi của Hoàng
      path([6,10, 24,10, 27,25, 4,25], '#cbd5e1');
      rect(9, 7, 13, 3, 1, '#334155');
      path([23,12, 29,11, 29,21, 25,21], '#334155');
      rect(9, 13, 4, 9, 0, WHITE, null);
      rect(5, 24, 22, 3, 1, '#38bdf8', null);
      break;
    case 'mallet_lob':
      rect(14, 14, 4, 14, 1, '#92400e');
      rect(6, 5, 20, 12, 4, '#d97706');
      rect(9, 8, 14, 3, 1, '#fde047', null);
      break;
    case 'boba_cup_lob':
      path([9,8, 23,8, 21,28, 11,28], '#f3d5a5');
      rect(8, 6, 16, 3, 1, WHITE);
      rect(15, 2, 3, 8, 0, '#451a03');
      for (const [bx, by] of [[13,24],[17,24],[15,21],[19,21]]) disc(bx, by, 1.8, '#1c1008', null);
      break;
    case 'pen_tool':
      path([3, 12, 20, 5, 30, 16, 20, 27, 3, 20], '#f4f8ff');
      disc(18, 16, 3.5, INK, null);
      rect(4, 14.5, 14, 3, 0.5, INK, null);
      break;
    case 'color_storm':
      disc(16, 16, 10, '#fff3c7');
      for (let i = 0; i < RGB.length; i += 1) {
        const a = i * TAU / RGB.length;
        disc(16 + Math.cos(a) * 8, 16 + Math.sin(a) * 8, 5, RGB[i]);
      }
      break;
    case 'laptop_spin':
      rect(4, 11, 24, 14, 2, '#cbd5e1');
      rect(7, 14, 18, 8, 1, '#1e293b', null);
      rect(13, 16, 6, 4, 0, '#86ed76', null);
      break;
    case 'clipboard_low':
      rect(6, 5, 20, 23, 2, '#3b82f6');
      rect(9, 8, 14, 17, 1, WHITE, null);
      rect(11, 3, 10, 4, 1, '#94a3b8');
      rect(11, 12, 10, 2, 0, '#3b82f6', null);
      rect(11, 17, 7, 2, 0, '#3b82f6', null);
      break;
    case 'sound_wave':
    case 'mic_feedback_low':
      rect(7, 15, 5, 13, 1, '#7146be');
      rect(2, 11, 9, 10, 2, color);
      path([8,11, 20,4, 20,26, 8,21], color);
      path([9,12, 18,7, 18,11, 9,15], WHITE, null);
      break;
    case 'chat':
      path([7,5, 25,5, 29,9, 29,20, 25,24, 16,24, 8,30, 8,24, 3,20, 3,9], color);
      for (const x of [10, 16, 22]) disc(x, 16, 1.8, '#710d6a', null);
      disc(26, 6, 3.5, '#fc4065');
      break;
    case 'pink_phone_lob':
    case 'phone':
      rect(7, 3, 18, 26, 4, color);
      rect(9, 6, 14, 18, 2, '#1e293b', null);
      rect(12, 9, 8, 4, 1, WHITE, null);
      break;
    case 'flow':
      rect(5, 13, 22, 4, 1, WHITE);
      rect(10, 2, 12, 12, 2, color);
      rect(2, 19, 10, 10, 2, color);
      rect(19, 18, 11, 11, 2, '#43efb2');
      break;
    case 'brush':
      path([11,17, 26,3, 29,3, 29,7, 15,21], '#ffd36e');
      path([2,29, 5,25, 6,20, 10,17, 16,23, 14,27, 9,29], color);
      break;
    case 'cube':
      path([16,2, 29,9, 29,23, 16,30, 3,23, 3,9], color);
      path([3,9, 16,2, 29,9, 16,16], '#dcffaf', null);
      path([16,16, 29,9, 29,23, 16,30], '#1a9874', null);
      break;
    case 'crystal':
    case 'trophy_lob':
      path([9,3, 23,3, 30,11, 26,22, 16,30, 6,22, 2,11], color);
      path([4,11, 16,4, 28,11, 16,27], WHITE, null);
      disc(16, 15, 7, '#332651');
      break;
    case 'calculator_lob':
      rect(6, 3, 20, 26, 3, '#64748b');
      rect(9, 6, 14, 6, 1, '#e2e8f0', null);
      for (let r = 0; r < 3; r += 1) {
        for (let k = 0; k < 3; k += 1) {
          rect(9 + k * 5, 14 + r * 4, 3, 3, 0, r === 2 && k === 2 ? '#f59e0b' : WHITE, null);
        }
      }
      break;
    case 'error_packet':
      rect(2, 5, 28, 22, 3, color);
      rect(4, 11, 24, 14, 1, '#10334c', null);
      path([7,13, 14,18, 7,23, 7,20, 10,18, 7,16], WHITE, null);
      rect(21, 13, 4, 6, 1, '#ff667e', null);
      break;
    case 'berry':
      path([4,10, 10,7, 22,7, 28,10, 29,16, 24,24, 18,30, 14,30, 8,24, 3,16], '#ed2953');
      path([16,5, 24,3, 21,8, 26,11, 18,11, 15,15, 13,11, 6,10, 11,7, 9,3], '#90ee61');
      break;
    case 'coin':
    default:
      disc(16, 16, 14, '#c7640b');
      disc(15, 15, 13, '#ffe977', null);
      disc(15, 15, 10, color, '#ac5310');
      break;
  }
  const result = { image, color };
  emblems.set(style, result);
  return result;
}

export function drawOfficeProjectile(ctx, p, nowSec, reduceMotion = false) {
  const { image, color } = emblem(p.style);
  const r = p.radius;
  const pulse = nowSec * 13 + p.id;
  ctx.save();
  ctx.imageSmoothingEnabled = false;

  // Nếu là Chuột Dây (whip): vẽ dây cáp USB cong nối trực tiếp từ tay Đạt tới con chuột!
  if (p.style === 'wired_mouse') {
    const ox = (p.originX - p.x) * p.facing;
    const oy = p.originY - p.y;
    const bend = oy - Math.sin(nowSec * 22) * 16;
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(ox, oy);
    ctx.quadraticCurveTo(ox * 0.5, bend, -6, 0);
    ctx.stroke();
    ctx.strokeStyle = '#2ef4cc';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Xung ngắn bám đúng đường cáp. Đảo chiều khi chuột thu về, không kéo dài tầm nhìn của đòn.
    if (!reduceMotion && Math.hypot(ox, oy) > 24) {
      const direction = p.returning ? -1 : 1;
      const travel = (nowSec * 3.2 + p.id * 0.19) % 1;
      const tip = p.returning ? 1 - travel : travel;
      const span = Math.min(0.27, 56 / Math.hypot(ox, oy));
      ctx.beginPath();
      for (let i = 0; i <= 6; i += 1) {
        const t = Math.max(0, Math.min(1, tip - direction * span * (1 - i / 6)));
        const inv = 1 - t;
        const x = ox * inv - 6 * t * t;
        const y = oy * inv * inv + 2 * bend * inv * t;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#54f7ff';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.strokeStyle = '#edffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

  }

  // Nếu là Ngón Tay Thối của Đạt: vẽ sóng xung kích comic lớn + nhãn #@!*
  if (p.style === 'middle_finger') {
    ctx.drawImage(image, -36, -36, 72, 72);
    ctx.font = '700 22px Silkscreen, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff4d4f';
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 5;
    ctx.strokeText('#@!*', 0, -42);
    ctx.fillText('#@!*', 0, -42);
    ctx.restore();
    return;
  }

  // Hơi nước nóng bốc ra từ Ấm Nước của Hoàng
  if (p.style === 'kettle_throw') {
    for (let i = 0; i < 4; i += 1) {
      const sx = -18 - i * 10;
      const sy = -12 - ((nowSec * 60 + i * 9) % 24);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(sx, sy, 8 - i, 0, TAU);
      ctx.fill();
    }
  }

  // Ba nhịp bass nở ra sau tai nghe, để phần đầu của đạn luôn dễ đọc.
  if (p.style === 'tws_earbuds') {
    for (let i = 0; i < (reduceMotion ? 1 : 3); i += 1) {
      const age = reduceMotion ? 0.4 : (nowSec * 3.6 + p.id * 0.13 + i / 3) % 1;
      ctx.globalAlpha = (1 - age) * 0.78;
      ctx.strokeStyle = i === 0 ? '#ffe0f0' : '#ff637e';
      ctx.lineWidth = i === 0 ? 3 : 2;
      ctx.beginPath();
      ctx.ellipse(-r * (0.36 + age), 0, 6 + age * 10, r * (0.57 + age * 0.6),
        0, Math.PI * 0.52, Math.PI * 1.48);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  // Đường Bézier và các điểm neo cho Pen Tool, vòng sơn xoáy cho Bão Màu.
  if (p.style === 'pen_tool') {
    ctx.strokeStyle = '#71f6ff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-r * 3.9, r * 0.55);
    ctx.bezierCurveTo(-r * 2.7, -r, -r * 1.2, r * 0.55, r * 0.1, 0);
    ctx.stroke();
    ctx.fillStyle = '#fffefa';
    ctx.fillRect(-r * 3.9 - 3, r * 0.55 - 3, 6, 6);
    ctx.fillRect(-r * 1.55 - 3, -3, 6, 6);
  }

  // Hai nhánh chỉ là vệt đuôi, gặp nhau tại lõi đạn thay vì tạo thêm đạn giả.
  if (p.style === 'flow') {
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-r * 0.45, 0);
    ctx.lineTo(-r * 1.45, 0);
    ctx.lineTo(-r * 2.05, -r * 0.65);
    ctx.lineTo(-r * 3.0, -r * 0.65);
    ctx.moveTo(-r * 1.45, 0);
    ctx.lineTo(-r * 2.05, r * 0.65);
    ctx.lineTo(-r * 3.0, r * 0.65);
    ctx.strokeStyle = '#19334f';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = '#91e8ff';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    if (!reduceMotion) {
      const t = (nowSec * 4 + p.id * 0.19) % 1;
      ctx.fillStyle = '#e9fcff';
      const x = -r * (1.45 + t * 1.55);
      const y = r * 0.65 * Math.min(1, t * 2.6);
      ctx.fillRect(x - 2, -y - 2, 4, 4);
      ctx.fillRect(x - 2, y - 2, 4, 4);
    }
    ctx.restore();
  }

  // Vệt nằm trên mặt sàn và kéo về sau bảng kẹp. Không kéo hiệu ứng qua trước mũi đạn.
  if (p.style === 'clipboard_low') {
    ctx.save();
    const floor = FLOOR_Y - p.y - 6;
    const wake = ctx.createLinearGradient(-r * 3.4, 0, 0, 0);
    wake.addColorStop(0, '#54bbff00');
    wake.addColorStop(1, '#78dfffbd');
    ctx.fillStyle = wake;
    ctx.beginPath();
    ctx.moveTo(-r * 3.4, floor);
    ctx.quadraticCurveTo(-r * 1.1, floor - 3, 0, floor - 7);
    ctx.quadraticCurveTo(-r * 0.4, floor + 5, -r * 3.4, floor);
    ctx.fill();
    if (!reduceMotion) {
      ctx.fillStyle = '#a9e7ff';
      for (let i = 0; i < 4; i += 1) {
        const t = (nowSec * 3.5 + i * 0.25) % 1;
        ctx.globalAlpha = (1 - t) * 0.64;
        ctx.fillRect(-r * (0.48 + t * 2.5), floor - 3 - t * (5 + i), 3, 2);
      }
    }
    ctx.restore();
  }

  // Mỗi đạn là một bong bóng chat. Chỉ thêm hai pixel phía sau để giữ khoảng trống giữa các phát.
  if (p.style === 'chat' && !reduceMotion) {
    ctx.save();
    const pulse = (nowSec * 4 + p.id * 0.13) % 1;
    ctx.globalAlpha = (1 - pulse) * 0.55;
    ctx.fillStyle = '#ffb3dd';
    ctx.fillRect(-r * (0.9 + pulse * 0.45), -3, 4, 4);
    ctx.fillRect(-r * (1.26 + pulse * 0.45), 2, 2, 2);
    ctx.restore();
  }

  // Vệt đuôi tốc độ
  if (p.trajectory !== 'lob' && p.style !== 'pen_tool' && p.style !== 'tws_earbuds' && p.style !== 'flow' && p.style !== 'clipboard_low' && p.style !== 'chat') {
    for (let i = -1; i <= 1; i += 1) {
      const len = r * (1.8 - Math.abs(i) * 0.5);
      ctx.fillStyle = p.style === 'brush' ? RGB[i + 1] : i ? color : WHITE;
      ctx.globalAlpha = 0.65;
      ctx.fillRect(-len, Math.round(i * r * 0.42) - 2, len, 4);
    }
    ctx.globalAlpha = 1;
  }

  const spins =
    p.style === 'dumbbell_lob' ||
    p.style === 'mallet_lob' ||
    p.style === 'laptop_spin' ||
    p.style === 'boba_cup_lob' ||
    p.style === 'kettle_throw' ||
    p.style === 'pink_phone_lob' ||
    p.style === 'calculator_lob' ||
    p.style === 'cube';

  if (p.style === 'coin') ctx.scale(0.38 + 0.62 * Math.abs(Math.cos(pulse)), 1);
  if (p.style === 'keyboard_throw') ctx.rotate(Math.sin(nowSec * 19 + p.id) * 0.22);
  if (spins) ctx.rotate(nowSec * 12);
  ctx.drawImage(image, -r, -r, r * 2, r * 2);
  ctx.restore();
}

export function drawOfficeSuper(ctx, cs, impactT, nowSec) {
  const style = cs.style === 'friday_deploy' ? 'error_packet' : cs.style;
  const { image, color } = emblem(style);
  const t = Math.min(1, Math.max(0, impactT / 1.4));
  const enter = 1 - Math.pow(1 - Math.min(1, t * 7), 3);
  const alpha = Math.min(1, 6 * (1 - t));
  const direction = cs.attackerSlot === 'p1' ? 1 : -1;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(STAGE_WIDTH / 2, 223);

  for (let i = 0; i < 24; i += 1) {
    const x = ((i * 169 + impactT * (450 + (i % 4) * 90)) % 1600) - 800;
    const y = ((i * 89) % 218) - 108;
    ctx.fillStyle = style === 'brush' ? RGB[i % 3] : i % 5 ? color : WHITE;
    ctx.globalAlpha = alpha * (0.14 + (i % 3) * 0.1);
    ctx.fillRect(direction * x, y, direction * (70 + (i % 5) * 38), (i % 3) + 2);
  }

  ctx.globalAlpha = alpha;
  const radius = (92 + Math.sin(nowSec * 7) * 3) * enter;
  ctx.save();
  ctx.rotate(direction * (enter - 1) * 0.9 + 0.07 * Math.sin(impactT * 7));
  ctx.drawImage(image, -radius, -radius, radius * 2, radius * 2);
  ctx.restore();

  ctx.translate(0, 125 + (1 - enter) * 18);
  ctx.globalAlpha = alpha * enter;
  ctx.font = '700 42px "Chakra Petch", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const half = Math.max(157, Math.min(325, ctx.measureText(cs.impactLabel).width / 2 + 37));
  ctx.fillStyle = INK;
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-half + 16, -32);
  ctx.lineTo(half, -32);
  ctx.lineTo(half - 16, 32);
  ctx.lineTo(-half, 32);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = WHITE;
  ctx.fillText(cs.impactLabel, 0, 0, 2 * half - 45);
  ctx.restore();
}
