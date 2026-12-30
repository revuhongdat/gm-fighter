const layers = {
  'arcane-orb': { w: 136, h: 112, x: 68, y: 54, opacity: 0.55 },
  'energy-disc': { w: 120, h: 52, x: 92, y: 26, opacity: 0.63 },
  'laser-bolt': { w: 128, h: 32, x: 108, y: 16, opacity: 0.58 },
  'energy-core': { w: 112, h: 100, x: 56, y: 52, opacity: 0.48 },
  'storm-paint': { w: 84, h: 118, x: 40, y: 70, opacity: 0.62, aspectY: 0.67 },
  'hotline-wave': { w: 140, h: 60, x: 86, y: 37, opacity: 0.77, aspectY: 0.83 },
  'mic-floor-wave': { w: 88, h: 43, x: 68, y: 21, opacity: 0.84, aspectY: 0.53 },
  'keyboard-zap': { w: 108, h: 68, x: 64, y: 36, opacity: 0.74 },
  'storm-burst': { w: 153, h: 144, x: 78, y: 68, opacity: 0.78, aspectY: 0.8 },
  'dat-palm-launch': { w: 159, h: 53, x: 48, y: 30, opacity: 0.72, aspectY: 0.8 },
  'milk-tea-splash': { w: 126, h: 64, x: 63, y: 51, opacity: 0.9 },
  'pink-phone-spark': { w: 136, h: 80, x: 44, y: 44, opacity: 0.83 },
  'spell-charge': { w: 120, h: 86, x: 59, y: 58, opacity: 0.48 },
};

const groups = {
  'storm-paint': ['color_storm'],
  'keyboard-zap': ['keyboard_throw'],
  'hotline-wave': ['sound_wave'],
  'mic-floor-wave': ['mic_feedback_low'],
  'arcane-orb': ['kettle_throw', 'crystal', 'trophy_lob'],
  'energy-disc': ['mallet_lob', 'dumbbell_lob', 'laptop_spin', 'coin'],
  'laser-bolt': ['pen_tool'],
  'energy-core': ['cube', 'calculator_lob'],
};

export const skillEffectByStyle = Object.fromEntries(
  Object.entries(groups).flatMap(([effect, styles]) => styles.map(style => [style, effect]))
);

export const signatureImpactByStyle = { color_storm: 'storm-burst', keyboard_throw: 'keyboard-zap', boba_cup_lob: 'milk-tea-splash', pink_phone_lob: 'pink-phone-spark' };

export const skillEffectFiles = Object.keys(layers);

export function drawSkillLayer(ctx, images, effect, phase, scale, x = 0, y = 0) {
  const image = images.get(effect);
  if (!image) return;
  const { w, h, opacity, x: pivotX, y: pivotY, aspectY = 1 } = layers[effect];
  const frame = Math.min(7, Math.max(0, Math.floor(phase * 8)));
  // Vẽ sau lớp nền và trước đạo cụ. Giữ tâm hiệu ứng trùng với vật thể mô phỏng.
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.globalAlpha *= opacity;
  ctx.drawImage(image, (frame % 4) * w, Math.floor(frame / 4) * h, w, h,
    x - pivotX * scale, y - pivotY * scale * aspectY, w * scale, h * scale * aspectY);
  ctx.restore();
}
