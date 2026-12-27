// Sàn chỉ là hình nền 1280×720, không đổi luật. Thêm sàn: bỏ ảnh vào client/assets rồi thêm một dòng.
export const STAGES = [
  { id: 'gymo', name: 'Phòng gym', image: '/assets/stage_gymo.jpg' },
  { id: 'meeting', name: 'Phòng họp', image: '/assets/stage_meeting.jpg' },
  { id: 'pantry', name: 'Pantry', image: '/assets/stage_pantry.jpg' },
  { id: 'elevator', name: 'Sảnh thang máy', image: '/assets/stage_elevator.jpg' },
];
export const RANDOM_STAGE = 'random';

export const isStageChoice = (value) => value === RANDOM_STAGE || STAGES.some((s) => s.id === value);

// Chọn đích danh thì lấy đúng sàn đó, còn lại lấy ngẫu nhiên và tránh sàn của trận ngay trước.
export function pickStage(choice, previousId = null, random = Math.random, stages = STAGES) {
  if (stages.some((s) => s.id === choice)) return choice;
  const others = stages.filter((s) => s.id !== previousId);
  const pool = others.length ? others : stages;
  return pool[Math.floor(random() * pool.length)].id;
}
