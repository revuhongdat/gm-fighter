const layers = {
  'arcane-orb': { w: 136, h: 112, x: 68, y: 54, opacity: 0.55 },
  'energy-disc': { w: 120, h: 52, x: 92, y: 26, opacity: 0.63 },
  'laser-bolt': { w: 128, h: 32, x: 108, y: 16, opacity: 0.58 },
  'energy-core': { w: 112, h: 100, x: 56, y: 52, opacity: 0.48 },
  'spell-charge': { w: 120, h: 86, x: 59, y: 58, opacity: 0.48 },
};

const groups = {
  'arcane-orb': ['lotus_bug', 'color_storm', 'kettle_throw', 'boba_cup_lob', 'crystal', 'trophy_lob'],
  'energy-disc': ['mallet_lob', 'dumbbell_lob', 'mic_feedback_low', 'sound_wave', 'clipboard_low', 'laptop_spin', 'coin'],
  'laser-bolt': ['boba_gatling', 'tws_earbuds', 'pen_tool', 'chat', 'wired_mouse'],
  'energy-core': ['keyboard_throw', 'pink_phone_lob', 'flow', 'cube', 'calculator_lob', 'middle_finger'],
};

export const skillEffectByStyle = Object.fromEntries(
  Object.entries(groups).flatMap(([effect, styles]) => styles.map(style => [style, effect]))
);

export const skillEffectFiles = Object.keys(layers);

export function drawSkillLayer(ctx, images, effect, phase, scale, x = 0, y = 0) {
  const image = images.get(effect);
  if (!image) return;
  const { w, h, opacity, x: pivotX, y: pivotY } = layers[effect];
  const frame = Math.min(7, Math.max(0, Math.floor(phase * 8)));
  // Vẽ sau lớp nền và trước đạo cụ. Giữ tâm hiệu ứng trùng với vật thể mô phỏng.
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha *= opacity;
  ctx.drawImage(image, (frame % 4) * w, Math.floor(frame / 4) * h, w, h,
    x - pivotX * scale, y - pivotY * scale, w * scale, h * scale);
  ctx.restore();
}
