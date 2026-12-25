import assert from 'node:assert/strict';
import { FightingEngine } from '../shared/engine.js';
import { blendFrames, NetworkFrames } from '../client/src/motion.js';

const engine = new FightingEngine('dat', 'hoang');
const a = engine.getSnapshot();
a.projectiles = [{ id: 3, x: 10, y: 0 }, { id: 4, x: 200, y: 10 }];
const b = structuredClone(a);
b.tick += 2;
b.fighters.p1.x += 12;
b.projectiles = [{ id: 4, x: 240, y: 4 }, { id: 5, x: 20, y: 20 }];
const half = blendFrames(a, b, 0.5);
assert.equal(half.fighters.p1.x, 346);
assert.equal(half.projectiles[0].x, 220);

const net = new NetworkFrames(3);
let prevX = 340, count = 0;
for (let i = 0; i < 90; i += 1) {
  const t = i * 1000 / 60;
  if (i % 2 === 0) {
    const frame = structuredClone(a);
    frame.tick = i;
    frame.fighters.p1.x += 6 * i;
    net.push(frame, t + (i % 5));
  }
  const x = net.sample(t).fighters.p1.x;
  assert.ok(x >= prevX && x <= 340 + 6 * i);
  if (x > prevX) count += 1;
  prevX = x;
}
assert.ok(count >= 84);
console.log('✅ test_motion.mjs PASS!');
