// Sàn đấu văn phòng qua mạng. Tự chạy một máy chủ có giờ nghỉ và hiệp đấu ngắn.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';

const PORT = Number(process.env.PORT || 3987);
const BREAK = 2;
const server = spawn(process.execPath, [fileURLToPath(new URL('../server/index.js', import.meta.url))], {
  env: { ...process.env, PORT, HOST: '127.0.0.1', ARENA_RESULT_SECONDS: '1', ARENA_BREAK_SECONDS: String(BREAK), ROUND_SECONDS: '3' },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let serverExited = false;
server.on('exit', () => { serverExited = true; });
process.on('exit', () => server.kill());

const healthy = () => fetch(`http://127.0.0.1:${PORT}/healthz`).then((r) => r.ok, () => false);
for (let i = 0; !(await healthy()); i += 1) {
  assert.ok(i < 50 && !serverExited, 'Máy chủ không khởi động được');
  await wait(100);
}

class Client {
  constructor(name) {
    this.name = name;
    this.msgs = [];
    this.slot = null;
    this.room = null;
    this.queue = 0;
    this.attacks = false;
  }

  async open() {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}`);
    this.ws.on('message', (data) => this.receive(JSON.parse(data.toString())));
    await new Promise((resolve, reject) => { this.ws.on('open', resolve); this.ws.on('error', reject); });
    return this;
  }

  receive(msg) {
    if (msg.type === 'game_state') {
      this.state = msg.state;
      this.fight(msg.state);
      return;
    }
    this.msgs.push(msg);
    if (msg.type === 'joined') { this.slot = msg.slot; this.code = msg.code; }
    if (msg.type === 'room_update') this.room = msg;
    if (msg.type === 'queue_status') this.queue = msg.position;
  }

  // Đi tới rồi đá liên tục, đứng bên nào cũng được.
  fight(state) {
    if (!this.attacks || !this.slot || state.phase !== 'FIGHT') return;
    const me = state.fighters[this.slot];
    const other = state.fighters[this.slot === 'p1' ? 'p2' : 'p1'];
    if (Math.abs(other.x - me.x) > 130) {
      this.send({ type: 'input', input: { [other.x > me.x ? 'right' : 'left']: true } });
    } else {
      this.send({ type: 'input', input: { kick: true } });
      this.send({ type: 'input', input: {} });
    }
  }

  send(msg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  count(type) { return this.msgs.filter((m) => m.type === type).length; }
  last(type) { return this.msgs.findLast((m) => m.type === type); }

  async until(what, cond, seconds = 5) {
    const end = performance.now() + seconds * 1000;
    while (!cond(this)) {
      if (performance.now() > end) {
        throw new Error(`${this.name} chờ mãi không thấy: ${what}. slot=${this.slot} hàng=${this.queue} phòng=${JSON.stringify(this.room)}`);
      }
      await wait(15);
    }
    return this;
  }
}

// Người đầu tiên tạo phòng, người thứ hai vào đánh, những người sau vào hàng chờ theo thứ tự.
async function openRoom(names, { cpu = false } = {}) {
  const people = await Promise.all(names.map((name) => new Client(name).open()));
  const [host, ...others] = people;
  host.send({ type: 'create_room', role: 'player', name: host.name, fighterId: 'dat' });
  await host.until('tạo phòng', (c) => c.room);
  if (cpu) {
    host.send({ type: 'toggle_ai_opponent', enabled: true });
    host.send({ type: 'select_cpu', level: 'easy' });
    await host.until('bật CPU', (c) => c.room.aiOpponent && c.room.aiLevel === 'easy');
  }
  for (const person of others) {
    person.send({ type: 'join_room', role: 'player', code: host.code, name: person.name });
    await person.until('vào phòng', (c) => c.slot || c.queue);
  }
  return people;
}

const step = (name) => (c) => c.room?.arena.step === name;
const matches = (n) => (c) => c.count('match_started') >= n;
const start = async (host) => { host.send({ type: 'start_match' }); await host.until('trận đầu bắt đầu', matches(1)); };
const seats = (c) => [c.room.players.p1?.name, c.room.players.p2?.name];

const cases = {
  async 'hai vòng tự chạy, người thắng ở P2 giữ ghế'() {
    const [a, b, c, d] = await openRoom(['A', 'B', 'C', 'D']);
    assert.deepEqual([a.slot, b.slot, c.queue, d.queue], ['p1', 'p2', 1, 2]);
    b.send({ type: 'select_fighter', fighterId: 'thuy' });
    b.attacks = true;
    await start(a);
    await a.until('màn kết quả đếm ngược', step('result'), 40);
    assert.equal(a.room.inMatch, true);
    assert.equal(a.room.players.p2.streak, 1);
    assert.deepEqual(a.room.arena.next, ['C', 'D']);
    await b.until('lên P1', (x) => x.slot === 'p1');
    await c.until('lên P2', (x) => x.slot === 'p2' && step('break')(x));
    await a.until('về cuối hàng', (x) => x.slot === null && x.queue === 2);
    await b.until('thấy giờ nghỉ', step('break'));
    assert.deepEqual(seats(b), ['B', 'C']);
    assert.equal(b.room.hostName, 'B');
    assert.equal(b.room.players.p1.fighterId, 'thuy', 'Người thắng giữ tướng vừa dùng');
    assert.equal(b.room.players.p1.streak, 1, 'Chuỗi đi theo người, không theo ghế');
    assert.deepEqual(b.room.arena.next, ['D', 'A']);
    c.send({ type: 'select_fighter', fighterId: 'an' });
    await d.until('trận hai tự bắt đầu', matches(2));
    const second = d.last('match_started');
    assert.deepEqual([second.p1Name, second.p2Name, second.p1FighterId, second.p2FighterId], ['B', 'C', 'thuy', 'an']);
    await b.until('thắng tiếp', (x) => x.room.players.p1.streak === 2, 40);
    await c.until('C về hàng', (x) => x.slot === null && x.queue === 2, 10);
    // Hai người mất lượt liên tiếp, C quay lại: vẫn còn tướng đã chọn.
    await c.until('C lên lại', (x) => x.slot === 'p2', 10);
    await c.until('phòng cập nhật', (x) => x.room.players.p2?.name === 'C');
    assert.equal(c.room.players.p2.fighterId, 'an', 'Nhớ tướng dùng gần nhất');
    return [a, b, c, d];
  },

  async 'sẵn sàng sớm thì đánh ngay, chủ phòng không ép được'() {
    const [a, b, c] = await openRoom(['A', 'B', 'C']);
    a.attacks = true;
    await start(a);
    await c.until('lên P2', (x) => x.slot === 'p2' && step('break')(x), 40);
    a.send({ type: 'start_match' });
    a.send({ type: 'back_to_lobby' });
    a.send({ type: 'toggle_ai_opponent', enabled: true });
    a.send({ type: 'toggle_ready', ready: true });
    await a.until('A sẵn sàng', (x) => x.room.players.p1.ready);
    assert.equal(a.count('match_started'), 1);
    assert.equal(step('break')(a), true);
    assert.ok(a.room.arena.secondsLeft > 0.5, 'Vẫn còn giờ nghỉ');
    c.send({ type: 'toggle_ready', ready: true });
    await a.until('trận hai bắt đầu', matches(2), 0.5);
    return [a, b, c];
  },

  async 'người vắng mặt mất lượt, gọi tới người có mặt'() {
    const [a, b, c, d] = await openRoom(['A', 'B', 'C', 'D']);
    a.attacks = true;
    await start(a);
    for (const absent of [c, d]) {
      await absent.until('được gọi lên', (x) => x.slot === 'p2', 40);
      await absent.until('mất lượt', (x) => x.last('joined').missedTurn && x.slot === null, BREAK + 1);
      await absent.until('ra khỏi hàng', (x) => x.queue === 0);
      assert.equal(a.count('match_started'), 1);
    }
    await b.until('người thua cũ được gọi', (x) => x.slot === 'p2');
    assert.ok(!b.last('joined').missedTurn);
    b.send({ type: 'select_fighter', fighterId: 'linh' });
    await a.until('trận hai bắt đầu', matches(2));
    assert.equal(a.last('match_started').p2Name, 'B');
    return [a, b, c, d];
  },

  async 'người giữ ghế chỉ phải bấm SẴN SÀNG một lần'() {
    const [a, b, c, d] = await openRoom(['A', 'B', 'C', 'D']);
    a.attacks = true;
    await start(a);
    await c.until('được gọi lên', (x) => x.slot === 'p2' && step('break')(x), 40);
    a.send({ type: 'toggle_ready', ready: true });
    await d.until('C vắng mặt, tới D', (x) => x.slot === 'p2', BREAK + 1);
    d.ws.close();
    await b.until('D thoát, tới B', (x) => x.slot === 'p2');
    b.send({ type: 'toggle_ready', ready: true });
    await a.until('trận hai bắt đầu ngay', matches(2), 0.5);
    // Trận sau phải bấm lại từ đầu.
    c.send({ type: 'join_queue' });
    await c.until('được gọi lần nữa', (x) => x.slot === 'p2' && step('break')(x), 40);
    assert.equal(c.room.players.p1.ready, false);
    return [a, b, c, d];
  },

  async 'vào đánh khi màn kết quả đang mở'() {
    const [a, b] = await openRoom(['A', 'B']);
    a.attacks = true;
    await start(a);
    await a.until('có kết quả', (x) => x.room.players.p1.streak === 1, 40);
    const late = await new Client('Muộn').open();
    late.send({ type: 'join_room', role: 'player', code: a.code, name: 'Muộn' });
    await late.until('nhận trận và kết quả', (x) => x.state && x.room);
    await wait(60);
    // match_started xoá đồng hồ trên máy khách, nên trạng thái phòng phải tới sau.
    const types = late.msgs.map((m) => m.type);
    assert.ok(types.lastIndexOf('room_update') > types.indexOf('match_started'), types.join(' '));
    assert.equal(late.room.arena.step, 'result');
    return [a, b, late];
  },

  async 'hết người để gọi thì về phòng thường'() {
    const [a, b, c] = await openRoom(['A', 'B', 'C']);
    a.attacks = true;
    await start(a);
    await c.until('được gọi lên', (x) => x.slot === 'p2', 40);
    b.ws.close();
    await a.until('hết giờ nghỉ', (x) => step(null)(x) && !x.room.players.p2, BREAK + 2);
    assert.deepEqual([a.slot, a.room.inMatch, a.room.players.p1.streak], ['p1', false, 1]);
    // Phòng thường: có người vào thì chủ phòng tự bấm bắt đầu.
    c.send({ type: 'join_queue' });
    await c.until('lên P2', (x) => x.slot === 'p2');
    await wait(BREAK * 1000 + 300);
    assert.equal(a.count('match_started'), 1);
    a.send({ type: 'start_match' });
    await a.until('bấm bắt đầu được', matches(2));
    return [a, b, c];
  },

  async 'vào và rời hàng khi màn kết quả đang mở'() {
    const [a, b] = await openRoom(['A', 'B']);
    const tv = await new Client('TV').open();
    tv.send({ type: 'join_room', role: 'spectator', code: a.code, name: 'TV' });
    a.attacks = true;
    await start(a);
    await a.until('có kết quả', (x) => x.room.players.p1.streak === 1, 40);
    assert.equal(a.room.arena.step, null, 'Không ai chờ thì không đếm');
    await wait(1300);
    assert.deepEqual([a.room.inMatch, seats(a)], [true, ['A', 'B']]);
    tv.send({ type: 'join_queue' });
    await a.until('bắt đầu đếm', step('result'));
    tv.send({ type: 'leave_queue' });
    await a.until('ngừng đếm', step(null));
    await wait(1300);
    assert.deepEqual([a.room.inMatch, seats(a)], [true, ['A', 'B']]);
    a.send({ type: 'rematch' });
    await a.until('đấu lại như cũ', matches(2));
    assert.deepEqual(seats(a), ['A', 'B']);
    return [a, b, tv];
  },

  async 'chỉ P1 bỏ qua được màn kết quả, không đổi ghế hai lần'() {
    const [a, b, c, d] = await openRoom(['A', 'B', 'C', 'D']);
    a.attacks = true;
    await start(a);
    await a.until('có kết quả', step('result'), 40);
    b.send({ type: 'rematch' });
    b.send({ type: 'back_to_lobby' });
    await wait(150);
    assert.equal(a.room.arena.step, 'result');
    a.send({ type: 'rematch' });
    a.send({ type: 'rematch' });
    await c.until('lên P2', (x) => x.slot === 'p2');
    // Hẹn giờ của màn kết quả đã huỷ, C phải còn nguyên ghế.
    await wait(1300);
    assert.deepEqual([c.slot, seats(a), a.room.arena.next], ['p2', ['A', 'C'], ['D', 'B']]);
    return [a, b, c, d];
  },

  async 'rời giữa trận: người ở lại giữ ghế và chuỗi'() {
    const [a, b, c, d] = await openRoom(['A', 'B', 'C', 'D']);
    a.attacks = true;
    await start(a);
    await c.until('lên P2', (x) => x.slot === 'p2', 40);
    c.send({ type: 'toggle_ready', ready: true });
    await a.until('trận hai bắt đầu', matches(2));
    c.ws.close();
    await d.until('được gọi lên', (x) => x.slot === 'p2' && step('break')(x));
    await a.until('vào giờ nghỉ', step('break'));
    assert.deepEqual([a.slot, a.room.players.p1.streak, a.room.inMatch], ['p1', 1, false]);
    assert.equal(a.count('opponent_left'), 0);
    return [a, b, c, d];
  },

  async 'người giữ ghế rời lúc nghỉ'() {
    const [a, b, c] = await openRoom(['A', 'B', 'C']);
    a.attacks = true;
    await start(a);
    await c.until('lên P2', (x) => x.slot === 'p2' && step('break')(x), 40);
    await wait(700);
    a.ws.close();
    await c.until('thành P1', (x) => x.slot === 'p1' && x.room.players.p2?.name === 'B');
    assert.equal(c.room.hostName, 'C');
    assert.ok(c.room.arena.step === 'break' && c.room.arena.secondsLeft > BREAK - 0.5, 'Đếm lại từ đầu');
    b.send({ type: 'toggle_ready', ready: true });
    await b.until('trận mới bắt đầu', matches(2));
    return [a, b, c];
  },

  async 'người thắng rời ngay ở màn kết quả'() {
    const [a, b, c] = await openRoom(['A', 'B', 'C']);
    a.attacks = true;
    await start(a);
    await a.until('có kết quả', step('result'), 40);
    a.ws.close();
    await b.until('thành P1', (x) => x.slot === 'p1' && step('break')(x));
    assert.deepEqual([seats(b), b.room.players.p1.streak], [['B', 'C'], 0]);
    await wait(1200);
    assert.deepEqual(seats(b), ['B', 'C'], 'Hẹn giờ cũ không được đổi ghế');
    return [a, b, c];
  },

  async 'vào phòng đủ người, vào xem lúc nghỉ'() {
    const [a, b, c] = await openRoom(['A', 'B', 'C']);
    assert.equal(c.last('joined').role, 'spectator');
    const tv = await new Client('TV').open();
    tv.send({ type: 'join_room', role: 'spectator', code: a.code, name: 'TV' });
    await tv.until('vào xem', (x) => x.room);
    await wait(60);
    assert.equal(tv.queue, 0, 'Chỉ xem thì không vào hàng');
    a.attacks = true;
    await start(a);
    await a.until('giờ nghỉ', step('break'), 40);
    const late = await new Client('Muộn').open();
    late.send({ type: 'join_room', role: 'spectator', code: a.code, name: 'Muộn' });
    await late.until('vào xem', (x) => x.room);
    const { arena, players } = late.msgs.find((m) => m.type === 'room_update');
    assert.equal(arena.step, 'break');
    assert.ok(arena.secondsLeft > 0 && arena.secondsLeft <= BREAK, `còn ${arena.secondsLeft}`);
    assert.deepEqual([arena.next, arena.waiting, players.p1.streak], [['B'], 1, 1]);
    return [a, b, c, tv, late];
  },

  async 'đấu CPU không tính chuỗi, CPU nhường ghế'() {
    const [a, b] = await openRoom(['A', 'B'], { cpu: true });
    assert.equal(b.queue, 1, 'Phòng đang đấu CPU thì vào hàng');
    a.attacks = true;
    await start(a);
    await b.until('lên P2', (x) => x.slot === 'p2' && step('break')(x), 60);
    assert.deepEqual([seats(b), b.room.aiOpponent, b.room.players.p1.streak], [['A', 'B'], false, 0]);
    return [a, b];
  },

  async 'danh sách chờ chỉ gửi 3 tên'() {
    const people = await openRoom(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    const [a] = people;
    await a.until('đủ 5 người chờ', (x) => x.room.arena.waiting === 5);
    assert.deepEqual(a.room.arena.next, ['C', 'D', 'E']);
    return people;
  },

  async 'xoá phòng khi đang đếm'() {
    const rooms = await Promise.all([openRoom(['A', 'B', 'C']), openRoom(['A', 'B', 'C'])]);
    await Promise.all(rooms.map(async ([a, b, c], i) => {
      a.attacks = true;
      await start(a);
      await a.until('đang đếm', step(i ? 'break' : 'result'), 40);
      for (const person of [a, b, c]) person.ws.close();
    }));
    await wait(3000);
    assert.ok(await healthy(), 'Máy chủ phải còn chạy');
    return rooms.flat();
  },
};

const only = process.argv[2];
const results = await Promise.allSettled(Object.entries(cases)
  .filter(([name]) => !only || name.includes(only))
  .map(async ([name, run]) => {
    try {
      for (const person of await run()) person.ws.close();
      console.log(`  ✓ ${name}`);
    } catch (error) {
      console.log(`  ✗ ${name}\n    ${error.message.split('\n').join('\n    ')}`);
      throw error;
    }
  }));
const failed = results.filter((r) => r.status === 'rejected').length;
if (failed || serverExited) {
  console.log(`\n❌ ${failed} ca chưa qua${serverExited ? ', máy chủ đã dừng' : ''}`);
  process.exit(1);
}
console.log('\n✅ TEST SÀN ĐẤU QUA MẠNG ĐỀU PASS!');
process.exit(0);
