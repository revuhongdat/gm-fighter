import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';
import { FIGHTER_LIST } from '../shared/fighters.js';
import { TICK_RATE } from '../shared/constants.js';

const WS_URL = process.env.WS_URL || `ws://127.0.0.1:${process.env.PORT || 3000}`;

function connectClient() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(WS_URL);
    const msgs = [];
    ws.on('open', () => resolve({ ws, msgs }));
    ws.on('message', (data) => msgs.push({ ...JSON.parse(data.toString()), receivedAt: performance.now() }));
    ws.on('error', reject);
  });
}

function waitFor(client, predicate, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = setInterval(() => {
      const found = client.msgs.find(predicate);
      if (found) { clearInterval(timer); resolve(found); }
      else if (Date.now() - start > timeoutMs) {
        clearInterval(timer);
        reject(new Error(`Timeout chờ WS (${client.msgs.length} msgs)`));
      }
    }, 30);
  });
}

const p1 = await connectClient();
const p2 = await connectClient();
const tv = await connectClient();

p1.ws.send(JSON.stringify({ type: 'create_room', role: 'player', name: 'Đạt Test', fighterId: 'dat' }));
const roomCode = (await waitFor(p1, (m) => m.type === 'joined')).code;
console.log(`Đã tạo phòng: ${roomCode}`);

p1.ws.send(JSON.stringify({ type: 'toggle_ai_opponent', enabled: true }));
await waitFor(p1, (m) => m.type === 'room_update' && m.aiOpponent);
for (const fighter of FIGHTER_LIST) {
  p1.msgs.length = 0;
  p1.ws.send(JSON.stringify({ type: 'select_cpu', fighterId: fighter.id }));
  await waitFor(p1, (m) => m.type === 'room_update' && m.players.p2?.fighterId === fighter.id);
}
for (const level of ['easy', 'hard', 'normal']) {
  p1.msgs.length = 0;
  p1.ws.send(JSON.stringify({ type: 'select_cpu', level }));
  const room = await waitFor(p1, (m) => m.type === 'room_update' && m.aiLevel === level);
  assert.equal(room.players.p2.fighterId, FIGHTER_LIST.at(-1).id, 'Đổi mức khó phải giữ tướng CPU');
}
// Mức lạ bị bỏ qua, mức đang chọn giữ nguyên.
p1.msgs.length = 0;
p1.ws.send(JSON.stringify({ type: 'select_cpu', level: 'constructor' }));
p1.ws.send(JSON.stringify({ type: 'select_cpu', fighterId: 'dat' }));
assert.equal((await waitFor(p1, (m) => m.type === 'room_update' && m.players.p2?.fighterId === 'dat')).aiLevel, 'normal');
p1.ws.send(JSON.stringify({ type: 'toggle_ai_opponent', enabled: false }));
await waitFor(p1, (m) => m.type === 'room_update' && !m.aiOpponent);

p2.ws.send(JSON.stringify({ type: 'join_room', code: roomCode, role: 'player', name: 'Hoàng Test' }));
await waitFor(p2, (m) => m.type === 'joined' && m.slot === 'p2');
tv.ws.send(JSON.stringify({ type: 'join_room', code: roomCode, role: 'spectator' }));
await waitFor(tv, (m) => m.type === 'joined' && m.role === 'spectator');

// Chỉ chủ phòng đổi được sàn, giá trị lạ bị bỏ qua.
const stageAfter = async (client, stage, slot = 'p1') => {
  client.msgs.length = 0;
  client.ws.send(JSON.stringify({ type: 'select_stage', stage }));
  // Ready=true đánh dấu phản hồi sau select_stage, tránh đọc bản tin phòng cũ còn trên đường truyền.
  client.ws.send(JSON.stringify({ type: 'toggle_ready', ready: true }));
  const acknowledged = await waitFor(client, m => m.type === 'room_update' && m.players[slot]?.ready);
  client.ws.send(JSON.stringify({ type: 'toggle_ready', ready: false }));
  await waitFor(client, m => m.receivedAt >= acknowledged.receivedAt &&
    m.type === 'room_update' && m.players[slot]?.ready === false);
  return acknowledged.stage;
};
const settle = () => wait(100);
assert.equal(await stageAfter(p1, 'gymo'), 'gymo');
await settle();
assert.equal(await stageAfter(p2, 'random', 'p2'), 'gymo');
await settle();
assert.equal(await stageAfter(p1, 'constructor'), 'gymo');

// Chủ phòng rời đi: người còn lại làm chủ, giữ sàn cũ và đổi được sàn.
const host = await connectClient();
const guest = await connectClient();
host.ws.send(JSON.stringify({ type: 'create_room', role: 'player', name: 'Chủ cũ', fighterId: 'dat' }));
const otherCode = (await waitFor(host, (m) => m.type === 'joined')).code;
guest.ws.send(JSON.stringify({ type: 'join_room', code: otherCode, role: 'player', name: 'Chủ mới' }));
await waitFor(guest, (m) => m.type === 'joined' && m.slot === 'p2');
assert.equal(await stageAfter(host, 'gymo'), 'gymo');
host.ws.close();
await waitFor(guest, (m) => m.type === 'joined' && m.slot === 'p1');
assert.equal((await waitFor(guest, (m) => m.type === 'room_update' && m.hostName === 'Chủ mới')).stage, 'gymo');
await settle();
assert.equal(await stageAfter(guest, 'random'), 'random');
guest.ws.close();

p1.ws.send(JSON.stringify({ type: 'start_match' }));
assert.equal((await waitFor(p1, (m) => m.type === 'match_started')).stage, 'gymo');
assert.equal((await waitFor(tv, (m) => m.type === 'match_started')).stage, 'gymo');
const late = await connectClient();
late.ws.send(JSON.stringify({ type: 'join_room', code: roomCode, role: 'spectator' }));
assert.equal((await waitFor(late, (m) => m.type === 'match_started')).stage, 'gymo', 'Người vào giữa trận phải thấy đúng sàn');
late.ws.close();

const fightStateP1 = await waitFor(p1, (m) => m.type === 'game_state' && m.state.phase === 'FIGHT', 4000);
const initialX = fightStateP1.state.fighters.p1.x;
p1.ws.send(JSON.stringify({ type: 'input', input: { right: true } }));
const movedTv = await waitFor(tv, (m) => m.type === 'game_state' && m.state.fighters.p1.x > initialX + 15, 3000);
assert.equal(movedTv.spectatorCount, 1);
// Dừng ở xa để đòn tức thì của Đạt không ngắt lệnh Hoàng nếu hai gói đến lệch một tick.
p1.ws.send(JSON.stringify({ type: 'input', input: {} }));

const startTick = movedTv.state.tick;
const last = await waitFor(tv, (m) => m.type === 'game_state' && m.state.tick >= startTick + TICK_RATE);
const states = tv.msgs.filter((m) => m.type === 'game_state' && m.state.tick >= startTick && m.state.tick <= last.state.tick);
const rate = (states.length - 1) * 1000 / (last.receivedAt - movedTv.receivedAt);
assert.ok(rate > TICK_RATE * 0.8 && rate < TICK_RATE * 1.2, `Nhịp TV bất thường: ${rate.toFixed(1)} Hz`);
console.log(`TV trung bình ${rate.toFixed(1)} Hz. Chọn đủ ${FIGHTER_LIST.length} tướng cho CPU.`);

// Chạm và nhả trước tick kế tiếp. Máy chủ phải giữ được cả hai lệnh và phát đúng chiêu cho TV.
for (const [client, input] of [[p1, { special2: true }], [p2, { special1: true }]]) {
  client.ws.send(JSON.stringify({ type: 'input', input }));
  client.ws.send(JSON.stringify({ type: 'input', input: {} }));
}
for (const [slot, index] of [['p1', 2], ['p2', 1]]) {
  await waitFor(tv, (m) => m.events?.some((e) => e.type === 'special_cast' && e.slot === slot && e.skillIndex === index));
}
console.log('TV nhận đúng chiêu khi P1 và P2 chạm nhanh.');

if (process.argv.includes('--full')) {
  const rotate = process.argv.includes('--queue');
  const extra = rotate ? await connectClient() : null;
  if (rotate) {
    extra.ws.send(JSON.stringify({ type: 'join_room', role: 'spectator', code: roomCode, name: 'Người xem 2' }));
    await waitFor(extra, m => m.type === 'joined' && m.role === 'spectator');
    tv.ws.send(JSON.stringify({ type: 'join_queue' }));
    await waitFor(tv, m => m.type === 'queue_status' && m.position === 1);
    extra.ws.send(JSON.stringify({ type: 'join_queue' }));
    await waitFor(extra, m => m.type === 'queue_status' && m.position === 2);
    tv.ws.send(JSON.stringify({ type: 'leave_queue' }));
    const first = await waitFor(extra, m => m.type === 'queue_status' && m.position === 1);
    tv.ws.send(JSON.stringify({ type: 'join_queue' }));
    await waitFor(tv, m => m.type === 'queue_status' && m.position === 2 && m.receivedAt >= first.receivedAt);
  }
  const attack = (data) => {
    const { state } = JSON.parse(data.toString());
    if (state?.phase !== 'FIGHT') return;
    const { p1: me, p2: other } = state.fighters;
    if (me.state !== 'WALK' && me.state !== 'IDLE') return;
    if (other.x - me.x > 130) {
      if (me.state !== 'WALK') p1.ws.send(JSON.stringify({ type: 'input', input: { right: true } }));
    } else {
      p1.ws.send(JSON.stringify({ type: 'input', input: { kick: true } }));
      p1.ws.send(JSON.stringify({ type: 'input', input: {} }));
    }
  };
  p1.ws.on('message', attack);
  await waitFor(tv, (m) => m.state?.phase === 'MATCH_OVER', 70000);
  p1.ws.off('message', attack);
  await wait(200);
  assert.equal(tv.msgs.filter((m) => m.state?.phase === 'MATCH_OVER').length, 1);
  const isOver = (m) => m.state?.phase === 'MATCH_OVER';
  const { awards } = tv.msgs.find(isOver).state;
  assert.ok(awards.p1.label && awards.p2.label && awards.p1.id !== awards.p2.id);
  assert.deepEqual(p1.msgs.find(isOver).state.awards, awards);
  const afterMatch = await connectClient();
  afterMatch.ws.send(JSON.stringify({ type: 'join_room', code: roomCode, role: 'spectator' }));
  assert.deepEqual((await waitFor(afterMatch, isOver)).state.awards, awards, 'Người vào sau trận phải thấy danh hiệu');
  afterMatch.ws.close();
  tv.msgs.length = 0; // Chỉ xét INTRO mới sau yêu cầu tái đấu.
  p1.ws.send(JSON.stringify({ type: 'rematch' }));
  if (rotate) {
    await waitFor(extra, m => m.type === 'joined' && m.slot === 'p2');
    await waitFor(p2, m => m.type === 'joined' && m.role === 'spectator');
    const lobby = await waitFor(tv, m => m.type === 'room_update' && !m.inMatch && m.players.p2?.name === 'Người xem 2');
    assert.equal(lobby.hostName, 'Đạt Test');
    assert.equal(lobby.players.p2.ready, false);
    assert.equal(lobby.queueCount, 2, 'Người thua cũng vào hàng');
    await waitFor(tv, m => m.type === 'queue_status' && m.position === 1);
    await waitFor(p2, m => m.type === 'queue_status' && m.position === 2);
    extra.ws.close();
    await waitFor(tv, m => m.type === 'joined' && m.slot === 'p2');
    console.log('Người thắng giữ ghế, người thua về cuối hàng, lấp chỗ khi có người rời.');
  } else {
    await waitFor(tv, (m) => m.state?.phase === 'INTRO' && m.state.round === 1);
    console.log('Kết thúc BO3 & Rematch TV PASS!');
  }
}

p1.ws.close(); p2.ws.close(); tv.ws.close();
console.log('✅ TEST WEBSOCKET V2.0 PASS 100%!');
