import { TICK_RATE } from '../../shared/constants.js?v=combat1';

const mix = (a, b, t) => a + (b - a) * t;

export function blendFrames(before, after, fraction) {
  if (!before || before.round !== after.round || before.phase !== after.phase ||
      before.tick >= after.tick || fraction >= 1) return after;
  const t = Math.max(0, fraction);
  const fighters = {};
  for (const slot of ['p1', 'p2']) {
    const a = before.fighters[slot];
    const b = after.fighters[slot];
    if (a.fighterId !== b.fighterId) return after;
    fighters[slot] = {
      ...b,
      x: mix(a.x, b.x, t),
      y: mix(a.y, b.y, t),
      delayedHp: mix(a.delayedHp, b.delayedHp, t),
      stateTime: a.state === b.state && a.stateTime <= b.stateTime
        ? mix(a.stateTime, b.stateTime, t) : b.stateTime,
    };
  }
  const projectiles = after.projectiles.map((b) => {
    const a = before.projectiles.find((p) => p.id === b.id);
    return a ? { ...b, x: mix(a.x, b.x, t), y: mix(a.y, b.y, t) } : b;
  });
  const effects = after.effects.map((b) => {
    const a = before.effects.find((e) => e.id === b.id);
    return a ? { ...b, life: mix(a.life, b.life, t) } : b;
  });
  let cutscene = after.cutscene;
  if (cutscene && before.cutscene) {
    cutscene = { ...cutscene, elapsed: mix(before.cutscene.elapsed, cutscene.elapsed, t) };
  }
  return { ...after, fighters, projectiles, effects, cutscene };
}

export class NetworkFrames {
  constructor(delayTicks = 1.5) {
    this.delay = delayTicks;
    this.frames = [];
    this.offset = null;
    this.playhead = 0;
  }

  push(frame, now) {
    const last = this.frames.at(-1);
    const offset = now * TICK_RATE / 1000 - frame.tick;
    if (!last || frame.round !== last.round || frame.phase !== last.phase ||
        frame.tick - last.tick > 8 || Math.abs(offset - this.offset) > 8) {
      this.frames.length = 0;
      this.offset = offset;
      this.playhead = frame.tick;
    } else if (frame.tick <= last.tick) {
      return;
    } else {
      this.offset += (offset - this.offset) * 0.08;
    }
    this.frames.push(frame);
    if (this.frames.length > 10) this.frames.shift();
  }

  sample(now) {
    const frames = this.frames;
    if (!frames.length) return null;
    const tick = now * TICK_RATE / 1000 - this.offset - this.delay;
    this.playhead = Math.max(this.playhead, Math.min(tick, frames.at(-1).tick));
    while (frames.length > 1 && frames[1].tick <= this.playhead) frames.shift();
    const [a, b] = frames;
    if (!b || this.playhead <= a.tick) return a;
    return blendFrames(a, b, (this.playhead - a.tick) / (b.tick - a.tick));
  }
}
