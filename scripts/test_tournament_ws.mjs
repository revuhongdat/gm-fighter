// Giải đấu qua mạng. Tự chạy một máy chủ có các mốc giờ ngắn.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';
import WebSocket from 'ws';

const PORT = Number(process.env.PORT || 3989);
const RESULT = 0.5;
const CALL = 1.5;
const AWAY = 1.5;
const EMPTY = 1.5;
const server = spawn(process.execPath, [fileURLToPath(new URL('../server/index.js', import.meta.url))], {
  env: {
    ...process.env, PORT, HOST: '127.0.0.1', ROUND_SECONDS: '2',
    ARENA_RESULT_SECONDS: String(RESULT), ARENA_BREAK_SECONDS: '2',
    CUP_CALL_SECONDS: String(CALL), CUP_AWAY_SECONDS: String(AWAY), CUP_RESUME_SECONDS: '0.3',
    CUP_HEARTBEAT_SECONDS: '1', CUP_CHAMPION_SECONDS: '2', CUP_EMPTY_SECONDS: String(EMPTY),
  },
  stdio: ['ignore', 'ignore', 'inherit'],
});
let serverExited = false;
server.on('exit', () => { serverExited = true; });
process.on('exit', () => server.kill());

const base = `http://127.0.0.1:${PORT}`;
const healthy = () => fetch(`${base}/healthz`).then((r) => r.ok, () => false);
for (let i = 0; !(await healthy()); i += 1) {
  assert.ok(i < 50 && !serverExited, 'Máy chủ không khởi động được');
  await wait(100);
}

class Client {
  constructor(name) {
    this.name = name;
    this.autoReady = false; // Được gọi thì bấm SẴN SÀNG ngay
    this.attacks = true; // Ở ghế P1 thì tấn công, P2 đứng yên: P1 luôn thắng
    this.reset();
  }

  reset() {
    this.msgs = [];
    this.slot = null;
    this.role = null;
    this.room = null;
    this.state = null;
  }

  async open(options) {
    const ws = new WebSocket(`ws://127.0.0.1:${PORT}`, options);
    this.ws = ws;
    ws.on('message', (data) => { if (this.ws === ws) this.receive(JSON.parse(data.toString())); });
    await new Promise((resolve, reject) => { ws.on('open', resolve); ws.on('error', reject); });
    return this;
  }

  receive(msg) {
    if (msg.type === 'game_state') {
      this.state = msg.state;
      this.fight(msg.state);
      return;
    }
    this.msgs.push(msg);
    if (msg.type === 'joined') { this.slot = msg.slot; this.role = msg.role; this.code = msg.code; }
    if (msg.type === 'cup_seat') this.me = msg;
    if (msg.type !== 'room_update') return;
    this.room = msg;
    if (this.autoReady && this.cup?.step === 'call' && this.slot && !msg.players[this.slot]?.ready) {
      this.send({ type: 'toggle_ready', ready: true });
    }
  }

  fight(state) {
    if (!this.attacks || this.slot !== 'p1' || state.phase !== 'FIGHT') return;
    const { p1, p2 } = state.fighters;
    if (Math.abs(p2.x - p1.x) > 130) {
      this.send({ type: 'input', input: { [p2.x > p1.x ? 'right' : 'left']: true } });
    } else {
      this.send({ type: 'input', input: { kick: true } });
      this.send({ type: 'input', input: {} });
    }
  }

  get cup() { return this.room?.cup; }
  send(msg) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(msg)); }
  count(type) { return this.msgs.filter((m) => m.type === type).length; }
  last(type) { return this.msgs.findLast((m) => m.type === type); }

  async until(what, cond, seconds = 5) {
    const end = performance.now() + seconds * 1000;
    while (!cond(this)) {
      if (performance.now() > end) {
        throw new Error(`${this.name} chờ mãi không thấy: ${what}. slot=${this.slot} phòng=${JSON.stringify(this.room)}`);
      }
      await wait(10);
    }
    return this;
  }
}

async function openRoom(names) {
  const people = await Promise.all(names.map((name) => new Client(name).open()));
  const [host, ...others] = people;
  host.send({ type: 'create_room', role: 'player', name: host.name, fighterId: 'dat' });
  await host.until('tạo phòng', (c) => c.room);
  for (const person of others) {
    person.send({ type: 'join_room', role: 'player', code: host.code, name: person.name });
    await person.until('vào phòng', (c) => c.room);
  }
  return people;
}

const step = (name) => (c) => c.cup?.step === name;
const joined = (n) => (c) => c.cup?.entrants.length === n;
const entrant = (c, id) => c.cup.entrants.find((e) => e.id === id);
const results = (cup) => cup.bracket.rounds.flat().filter((m) => m.done);

async function signUp(names) {
  const people = await openRoom(names);
  const [host, ...others] = people;
  host.send({ type: 'cup_open' });
  await host.until('mở đăng ký', (c) => step('signup')(c) && c.me);
  for (const person of others) {
    person.send({ type: 'cup_join' });
    await person.until('có chỗ', (c) => c.me);
  }
  await host.until('đủ người', joined(names.length));
  return people;
}

async function startCup(names, { autoReady = false } = {}) {
  const people = await signUp(names);
  for (const person of people) person.autoReady = autoReady;
  people[0].send({ type: 'cup_draw' });
  await Promise.all(people.map((c) => c.until('bốc thăm xong', (x) => x.cup?.bracket)));
  return people;
}

const current = (c) => {
  const { round, index } = c.cup.current;
  return c.cup.bracket.rounds[round][index];
};
const byId = (people, id) => people.find((c) => c.me.id === id);
// Hai người đang được gọi: [bên a = P1, bên b = P2].
const called = (people) => {
  const { a, b } = current(people[0]);
  return [byId(people, a), byId(people, b)];
};
const readyUp = (...people) => people.forEach((c) => c.send({ type: 'toggle_ready', ready: true }));
async function startFight(people) {
  await people[0].until('gọi trận', step('call'));
  const pair = called(people);
  readyUp(...pair);
  await Promise.all(pair.map((c) => c.until('đang đánh', (x) => step('fight')(x) && x.state?.phase === 'FIGHT')));
  return pair;
}

const hide = (client, hidden) => client.send({ type: 'presence', hidden });
// Mở kết nối mới rồi nhận lại chỗ, như điện thoại vừa có mạng.
async function rejoin(client, options) {
  client.reset();
  await client.open(options);
  client.send({ type: 'cup_rejoin', code: client.me.code, key: client.me.key });
  return client.until('vào lại giải', (c) => c.cup);
}

const cases = {
  async 'giải 5 người chạy tới vô địch'() {
    const people = await signUp(['A', 'B', 'C', 'D', 'E']);
    const tv = await new Client('TV').open();
    tv.send({ type: 'join_room', role: 'spectator', code: people[0].code });
    await tv.until('thấy đăng ký', step('signup'));
    for (const person of people) person.autoReady = true;
    people[0].send({ type: 'cup_draw' });
    await tv.until('trận đầu', step('fight'));
    await tv.until('kết quả trận đầu', step('result'), 40);
    const { round, index } = tv.cup.current;
    const first = tv.cup.bracket.rounds[round][index];
    assert.deepEqual([first.winner, first.score, first.note], [first.a, [2, 0], null]);
    await tv.until('vô địch', step('champion'), 90);
    const { championId, runnerUpId, bracket } = tv.cup;
    assert.equal(tv.count('match_started'), 4);
    assert.equal(bracket.rounds[2][0].winner, championId);
    assert.ok(people.every((c) => c.slot === null), 'Màn vô địch thì không ai còn ngồi ghế');
    await tv.until('phòng về như thường', (c) => c.room.cup === null);
    const [champion, runnerUp] = [byId(people, championId), byId(people, runnerUpId)];
    await champion.until('giữ ghế P1', (c) => c.slot === 'p1');
    await runnerUp.until('giữ ghế P2', (c) => c.slot === 'p2');
    assert.equal(tv.room.players.p1.name, champion.name);
    return [...people, tv];
  },

  async 'không đủ 3 người thì không bốc được'() {
    const people = await signUp(['A', 'B']);
    people[0].send({ type: 'cup_draw' });
    await wait(150);
    assert.equal(people[0].cup.step, 'signup');
    return people;
  },

  async 'chỉ P1 mở được, chỉ người tổ chức bốc và huỷ'() {
    const [a, b, c] = await openRoom(['A', 'B', 'C']);
    for (const other of [b, c]) other.send({ type: 'cup_open' });
    await wait(150);
    assert.equal(a.cup, null);
    a.send({ type: 'cup_open' });
    for (const other of [b, c]) {
      await other.until('đăng ký', step('signup'));
      other.send({ type: 'cup_join' });
    }
    await a.until('đủ người', joined(3));
    for (const type of ['cup_draw', 'cup_cancel', 'cup_end']) b.send({ type });
    b.send({ type: 'cup_remove', id: c.me.id });
    await wait(150);
    assert.deepEqual([a.cup.step, a.cup.entrants.length, a.cup.organizerId], ['signup', 3, a.me.id]);
    a.send({ type: 'cup_cancel' });
    await b.until('huỷ', (x) => x.room.cup === null);
    assert.deepEqual([b.slot, b.room.players.p1?.name, b.room.players.p2], [null, 'A', null]);
    return [a, b, c];
  },

  async 'mở giải trong lúc nghỉ giữa hai trận'() {
    const people = await openRoom(['A', 'B', 'C', 'D']);
    const [a, b] = people;
    a.send({ type: 'start_match' });
    await a.until('nghỉ', (c) => c.room.arena.step === 'break', 40);
    const matches = a.count('match_started');
    a.send({ type: 'cup_open' });
    await b.until('đăng ký', step('signup'));
    assert.equal(b.room.queueCount, 0);
    await wait(2300); // Quá giờ nghỉ của sàn đấu
    assert.deepEqual([a.count('match_started'), a.cup.step], [matches, 'signup']);
    return people;
  },

  async 'đăng ký rồi rút, người thứ 9 không vào được'() {
    const people = await openRoom(['1', '2', '3', '4', '5', '6', '7', '8', '9']);
    const [host, ...others] = people;
    host.send({ type: 'cup_open' });
    await host.until('đăng ký', step('signup'));
    const ninth = others.pop();
    others.forEach((c) => c.send({ type: 'cup_join' }));
    await host.until('đủ 8', joined(8));
    ninth.send({ type: 'cup_join' });
    await wait(150);
    assert.deepEqual([host.cup.entrants.length, ninth.me], [8, undefined]);
    host.send({ type: 'cup_unjoin' });
    await host.until('rút', joined(7));
    ninth.send({ type: 'cup_join' });
    await ninth.until('vào thế chỗ', (c) => c.me);
    host.send({ type: 'cup_draw' });
    await host.until('người tổ chức không đấu vẫn bốc được', step('call'));
    return people;
  },

  async 'trùng tên và tên dài'() {
    const name = 'Nguyễn Văn Anh Tuấn1';
    assert.equal(name.length, 20);
    const people = await signUp([name, name, name]);
    const names = people[0].cup.entrants.map((e) => e.name);
    assert.equal(names[0], name);
    assert.equal(new Set(names).size, 3);
    assert.ok(names.every((n) => n.length <= 20), names.join());
    assert.ok(names[1].endsWith(' 2') && names[2].endsWith(' 3'), names.join());
    assert.equal(people[1].me.name, names[1]);
    return people;
  },

  async 'một người vắng thì đối thủ đi tiếp'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    await people[0].until('gọi', step('call'));
    const [first, second] = called(people);
    second.send({ type: 'select_fighter', fighterId: 'an' }); // Chọn tướng cũng là nhận lượt
    await people[0].until('trận sau', (c) => c.cup.current?.index === 1);
    const match = people[0].cup.bracket.rounds[0][0];
    assert.deepEqual([match.winner, match.note, match.score], [second.me.id, 'absent', null]);
    assert.equal(entrant(people[0], second.me.id).fighterId, 'an', 'Nhớ tướng vừa chọn');
    assert.equal(first.slot, null);
    return people;
  },

  async 'cả hai chỉ chọn tướng thì hết giờ tự đánh'() {
    const people = await startCup(['A', 'B', 'C']);
    await people[0].until('gọi', step('call'));
    for (const c of called(people)) c.send({ type: 'select_fighter', fighterId: 'an' });
    await wait(300);
    assert.equal(people[0].cup.step, 'call');
    await people[0].until('đánh', step('fight'));
    return people;
  },

  async 'cả hai vắng tới tận chung kết'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    await people[0].until('hết giải', step('champion'), 10);
    const { championId, runnerUpId, bracket } = people[0].cup;
    assert.deepEqual([championId, runnerUpId, bracket.rounds[1][0].note], [null, null, 'empty']);
    await people[0].until('về phòng thường', (c) => c.room.cup === null);
    assert.ok(people[0].room.players.p1, 'Vẫn có chủ phòng');
    return people;
  },

  async 'bỏ giải lúc đang gọi'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    await people[0].until('gọi', step('call'));
    const [quitter, other] = called(people);
    quitter.send({ type: 'cup_withdraw' });
    await people[0].until('trận sau', (c) => c.cup.current?.index === 1);
    const match = people[0].cup.bracket.rounds[0][0];
    assert.deepEqual([match.winner, match.note], [other.me.id, 'withdrawn']);
    assert.equal(people[0].cup.bracket.out[quitter.me.id], 'withdrawn');
    assert.equal(quitter.role, 'spectator', 'Vẫn được ở lại xem');
    return people;
  },

  async 'thoát phòng lúc đang đánh là thua'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [, quitter] = await startFight(people);
    const watcher = people.find((c) => c.slot === null);
    quitter.send({ type: 'leave_room' });
    await watcher.until('trận sau', (c) => step('call')(c) && c.cup.current.index === 1);
    assert.equal(watcher.cup.bracket.rounds[0][0].note, 'withdrawn');
    assert.equal(watcher.room.inMatch, false);
    await wait(300);
    assert.equal(watcher.count('match_started'), 1, 'Trận kế tiếp chỉ được gọi, chưa đánh');
    return people;
  },

  async 'bỏ giải lúc đang xem kết quả'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [winner] = await startFight(people);
    await people[0].until('kết quả', step('result'), 40);
    winner.send({ type: 'cup_withdraw' });
    await people[0].until('trận hai', (c) => step('call')(c) && c.cup.current.index === 1);
    assert.deepEqual(people[0].cup.bracket.rounds[0][0].score, [2, 0], 'Kết quả đã có thì giữ nguyên');
    const [next] = called(people);
    readyUp(next);
    await people[0].until('vô địch', step('champion'), 10);
    assert.equal(people[0].cup.championId, next.me.id);
    return people;
  },

  async 'mọi người khác bỏ giải thì vô địch ngay'() {
    const people = await startCup(['A', 'B', 'C', 'D', 'E', 'F']);
    const [last, ...others] = people;
    others.forEach((c) => c.send({ type: 'cup_withdraw' }));
    await last.until('vô địch', step('champion'), 1);
    assert.equal(last.cup.championId, last.me.id);
    return people;
  },

  async 'huỷ giải lúc đang đánh'() {
    const people = await startCup(['A', 'B', 'C']);
    await startFight(people);
    const [host] = people;
    host.send({ type: 'cup_cancel' });
    await host.until('phòng thường', (c) => c.room.cup === null && c.slot === 'p1');
    assert.deepEqual([host.room.inMatch, host.room.players.p2], [false, null]);
    people[1].send({ type: 'join_queue' });
    await people[1].until('vào ghế', (c) => c.slot === 'p2');
    host.send({ type: 'start_match' });
    await host.until('đánh thường', (c) => c.room.inMatch && c.state?.phase === 'FIGHT');
    return people;
  },

  async 'vào phòng giữa giải'() {
    const people = await startCup(['A', 'B', 'C']);
    await startFight(people);
    const late = await new Client('Muộn').open();
    late.send({ type: 'join_room', role: 'player', code: people[0].code, name: 'Muộn' });
    await late.until('thấy trận', (c) => c.count('match_started') === 1 && c.state && c.cup);
    assert.deepEqual(late.cup.bracket, people[0].cup.bracket);
    late.send({ type: 'join_queue' });
    late.send({ type: 'cup_join' });
    await wait(150);
    assert.deepEqual([late.role, late.room.queueCount, late.cup.entrants.length, late.me], ['spectator', 0, 3, undefined]);
    const { rooms } = await (await fetch(`${base}/api/rooms`)).json();
    assert.ok(!rooms.some((r) => r.code === late.code), 'Phòng đang có giải không hiện trong danh sách');
    return [...people, late];
  },

  async 'mã giữ chỗ không lộ'() {
    const people = await startCup(['A', 'B', 'C']);
    await startFight(people);
    for (const { me } of people) {
      assert.ok(me.key.length >= 32);
      for (const other of people) {
        const seen = JSON.stringify(other.msgs.filter((m) => !(other.me === me && m.type === 'cup_seat')));
        assert.ok(!seen.includes(me.key), `Mã của ${me.name} lọt sang ${other.name}`);
      }
    }
    return people;
  },

  async 'rớt giữa trận, về kịp thì đánh tiếp'() {
    const people = await startCup(['A', 'B', 'C']);
    const [p1, p2] = await startFight(people);
    await p1.until('đã trúng đòn', (c) => c.state.fighters.p2.hp < 360);
    p2.ws.close();
    await p1.until('dừng', step('paused'));
    assert.deepEqual(p1.cup.paused.map((x) => x.id), [p2.me.id]);
    assert.ok(p1.cup.paused[0].secondsLeft <= AWAY && p1.cup.paused[0].secondsLeft > 0);
    assert.equal(entrant(p1, p2.me.id).away, true);
    const before = p1.state;
    await wait(400);
    assert.equal(p1.state, before, 'Đang dừng thì không có khung hình mới');
    await rejoin(p2);
    assert.equal(p2.slot, 'p2');
    assert.equal(p2.count('match_started'), 1);
    assert.deepEqual([p2.state.fighters.p2.hp, p2.state.round, p2.state.roundTimer],
      [before.fighters.p2.hp, before.round, before.roundTimer]);
    await p1.until('đếm lại', (c) => step('paused')(c) && c.cup.paused.length === 0);
    await p1.until('đánh tiếp', step('fight'));
    await p1.until('có khung hình mới', (c) => c.state !== before);
    await p1.until('hết trận', step('result'), 40);
    return people;
  },

  async 'rớt giữa trận quá giờ thì thua'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [p1, p2] = await startFight(people);
    p1.ws.close();
    await p2.until('gọi trận sau', (c) => step('call')(c) && c.cup.current.index === 1);
    const match = p2.cup.bracket.rounds[0][0];
    assert.deepEqual([match.winner, match.note, match.score], [p2.me.id, 'absent', [0, 0]]);
    await rejoin(p1);
    assert.equal(p1.role, 'spectator', 'Thua rồi thì về làm khán giả');
    return people;
  },

  async 'rớt hai lần, cộng dồn quá giờ'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [p1, p2] = await startFight(people);
    p1.attacks = false;
    hide(p2, true);
    await wait(AWAY * 600);
    hide(p2, false);
    await p1.until('đánh tiếp', step('fight'));
    hide(p2, true);
    const began = performance.now();
    await p1.until('xử thua', (c) => c.cup.bracket.rounds[0][0].done);
    const took = (performance.now() - began) / 1000;
    assert.ok(took > AWAY * 0.2 && took < AWAY * 0.7, `Lần hai chỉ còn ${took} giây`);
    assert.equal(p1.cup.bracket.rounds[0][0].winner, p1.me.id);
    return people;
  },

  async 'bật tắt màn hình liên tục'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [p1, p2] = await startFight(people);
    p1.attacks = false;
    let pauses = 0;
    for (; pauses < 12 && !p1.cup.bracket.rounds[0][0].done; pauses += 1) {
      hide(p2, true);
      await wait(20);
      hide(p2, false);
      await p1.until('đánh tiếp hoặc xử thua', (c) => c.cup.bracket.rounds[0][0].done || step('fight')(c));
    }
    assert.equal(pauses, 7, 'Mỗi lần tính ít nhất một phần sáu');
    assert.equal(p1.cup.bracket.rounds[0][0].note, 'absent');
    return people;
  },

  async 'cả hai vắng, một người về kịp thì thắng'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [p1, p2] = await startFight(people);
    const watcher = people.find((c) => !c.slot);
    hide(p1, true);
    await wait(AWAY * 500);
    hide(p2, true);
    await wait(AWAY * 800);
    assert.equal(watcher.cup.step, 'paused', 'P1 hết giờ nhưng P2 cũng vắng nên chưa ai thắng');
    hide(p2, false);
    await watcher.until('xử', (c) => c.cup.bracket.rounds[0][0].done, 1);
    assert.equal(watcher.cup.bracket.rounds[0][0].winner, p2.me.id);
    return people;
  },

  async 'cả hai vắng quá giờ thì cùng bị loại'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [p1, p2] = await startFight(people);
    const watcher = people.find((c) => !c.slot);
    hide(p1, true);
    hide(p2, true);
    await watcher.until('trận sau', (c) => c.cup.current?.index === 1);
    const match = watcher.cup.bracket.rounds[0][0];
    assert.deepEqual([match.winner, match.note], [null, 'absent']);
    return people;
  },

  async 'phím đang giữ được xoá khi dừng'() {
    const people = await startCup(['A', 'B', 'C']);
    const [p1, p2] = await startFight(people);
    p1.attacks = false;
    p1.send({ type: 'input', input: {} });
    p2.send({ type: 'input', input: { left: true } });
    const start = p2.state.fighters.p2.x;
    await p2.until('đang đi', (c) => c.state.fighters.p2.x < start - 10);
    hide(p1, true);
    await p2.until('dừng', step('paused'));
    hide(p1, false);
    await p2.until('đánh tiếp', step('fight'));
    await wait(150);
    const { x } = p2.state.fighters.p2;
    await wait(200);
    assert.equal(p2.state.fighters.p2.x, x, 'Không được tự đi');
    p2.send({ type: 'input', input: { left: true } });
    await p2.until('đi tiếp', (c) => c.state.fighters.p2.x < x, 1);
    return people;
  },

  async 'máy im lặng thì bị ngắt'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const [p1, p2] = await startFight(people);
    p2.ws.close();
    await p1.until('dừng', step('paused'));
    await rejoin(p2, { autoPong: false });
    await p1.until('đánh tiếp', step('fight'));
    await p1.until('máy chủ tự thấy vắng', step('paused'), 3);
    assert.equal(p2.ws.readyState === WebSocket.OPEN, false);
    return people;
  },

  async 'kết nối cũ còn sống thì nhường chỗ'() {
    const people = await startCup(['A', 'B', 'C']);
    const [p1, p2] = await startFight(people);
    const again = await new Client('Máy khác').open();
    again.me = p2.me;
    again.send({ type: 'cup_rejoin', code: p2.code, key: p2.me.key });
    await again.until('nhận chỗ', (c) => c.slot === 'p2' && c.cup);
    await p2.until('nhường chỗ', (c) => c.role === 'spectator' && c.last('cup_moved'));
    assert.equal(p1.cup.entrants.length, 3);
    p2.ws.close();
    await wait(200);
    assert.equal(p1.cup.step, 'fight', 'Máy cũ đi thì trận không dừng');
    return [...people, again];
  },

  async 'mã sai hoặc phòng không có'() {
    const people = await startCup(['A', 'B', 'C']);
    const stranger = await new Client('Lạ').open();
    for (const [code, key] of [[people[0].code, 'sai'], ['ZZZZ', people[0].me.key], [people[0].code, undefined], [undefined, undefined]]) {
      stranger.msgs = [];
      stranger.send({ type: 'cup_rejoin', code, key });
      await stranger.until('bị từ chối', (c) => c.last('cup_lost'), 1);
    }
    assert.equal(stranger.room, null);
    const running = async (code) => (await (await fetch(`${base}/api/cups/${code}`)).json()).running;
    assert.deepEqual([await running(people[0].code), await running('ZZZZ')], [true, false]);
    return [...people, stranger];
  },

  async 'người tổ chức biến mất'() {
    const people = await signUp(['A', 'B', 'C', 'D']);
    const [host, second, third] = people;
    host.ws.close();
    hide(second, true);
    await third.until('đổi người tổ chức', (c) => c.cup.organizerId === third.me.id);
    third.send({ type: 'cup_draw' });
    await third.until('bốc được', step('call'));
    return people;
  },

  async 'vắng lúc đăng ký'() {
    const people = await signUp(['A', 'B', 'C', 'D']);
    const [host, b, c] = people;
    b.ws.close();
    hide(c, true);
    await host.until('mờ đi', (x) => entrant(x, b.me.id).away && entrant(x, c.me.id).away);
    host.send({ type: 'cup_remove', id: people[3].me.id }); // Đang có mặt thì không xoá được
    host.send({ type: 'cup_remove', id: b.me.id });
    await host.until('xoá người vắng', joined(3));
    assert.deepEqual(host.cup.entrants.map((e) => e.name), ['A', 'C', 'D']);
    host.send({ type: 'cup_draw' });
    await host.until('người vắng vẫn được bốc', step('call'));
    assert.equal(host.cup.bracket.rounds[0].flatMap((m) => [m.a, m.b]).filter(Boolean).length, 3);
    return people;
  },

  async 'sẵn sàng rồi mới vắng'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    await people[0].until('gọi', step('call'));
    const [p1, p2] = called(people);
    const watcher = people.find((c) => !c.slot);
    readyUp(p1);
    hide(p1, true);
    await watcher.until('thấy P1 vắng', (c) => entrant(c, p1.me.id).away);
    readyUp(p2);
    await wait(300);
    assert.equal(watcher.cup.step, 'call', 'Chưa đánh khi một người đang vắng');
    hide(p1, false);
    await watcher.until('về thì đánh', step('fight'), 1);
    hide(p2, true);
    await watcher.until('trận sau', (c) => step('call')(c) && c.cup.current.index === 1);
    const [q1, q2] = called(people);
    readyUp(q1);
    hide(q1, true);
    await watcher.until('thấy vắng', (c) => entrant(c, q1.me.id).away);
    readyUp(q2);
    await watcher.until('hết giờ', (c) => c.cup.bracket.rounds[0][1].done);
    assert.equal(watcher.cup.bracket.rounds[0][1].winner, q2.me.id);
    return people;
  },

  async 'vô địch rớt mạng ngay sau chung kết vẫn được vinh danh'() {
    const people = await startCup(['A', 'B', 'C']);
    const [winner, other] = await startFight(people);
    const last = people.find((c) => c !== winner && c !== other);
    last.send({ type: 'cup_withdraw' }); // Trận này thành trận cuối
    await other.until('kết quả', step('result'), 40);
    winner.ws.close();
    await other.until('vô địch', step('champion'));
    assert.deepEqual([other.cup.championId, other.cup.bracket.rounds[1][0].winner], [winner.me.id, winner.me.id]);
    return people;
  },

  async 'người xem ra vào không làm đếm lại từ đầu'() {
    const people = await startCup(['A', 'B', 'C']);
    const [p1, p2] = await startFight(people);
    const watcher = people.find((c) => !c.slot);
    hide(p2, true);
    await p1.until('dừng', step('paused'));
    hide(p2, false);
    let hidden = false;
    const spam = setInterval(() => hide(watcher, (hidden = !hidden)), 60);
    try { await p1.until('đánh tiếp đúng giờ', step('fight'), 0.8); } finally { clearInterval(spam); }
    return people;
  },

  async 'mọi người chơi rớt, TV còn nối'() {
    const people = await startCup(['A', 'B', 'C', 'D']);
    const tv = await new Client('TV').open();
    tv.send({ type: 'join_room', role: 'spectator', code: people[0].code });
    await tv.until('gọi', step('call'));
    for (const c of people) c.ws.close();
    await wait(CALL * 800);
    assert.equal(results(tv.cup).length, 0);
    assert.equal(tv.cup.frozen, true, 'TV phải biết đồng hồ đang dừng');
    await rejoin(people[2]);
    assert.ok(tv.cup.step === 'call' && tv.cup.secondsLeft > CALL * 0.9, 'Đếm lại từ đầu');
    assert.equal(tv.cup.frozen, false);
    await tv.until('rồi mới tính', (c) => results(c.cup).length > 0);
    return [...people, tv];
  },

  async 'cả phòng rớt giữa trận, về đủ thì đánh tiếp'() {
    const people = await startCup(['A', 'B', 'C']);
    const [p1, p2] = await startFight(people);
    for (const c of people) c.ws.close();
    await wait(EMPTY * 600);
    await Promise.all(people.map((c) => rejoin(c)));
    await p1.until('đánh tiếp', step('fight'));
    assert.deepEqual([p1.slot, p2.slot], ['p1', 'p2']);
    return people;
  },

  async 'cả phòng rớt hẳn thì xoá phòng, chỉ còn TV thì huỷ giải'() {
    const [people, watched] = await Promise.all([startCup(['A', 'B', 'C']), startCup(['A', 'B', 'C'])]);
    const tv = await new Client('TV').open();
    tv.send({ type: 'join_room', role: 'spectator', code: watched[0].code });
    await tv.until('thấy giải', (c) => c.cup);
    for (const c of [...people, ...watched]) c.ws.close();
    await tv.until('huỷ giải', (c) => c.room.cup === null);
    await wait(200);
    const res = await (await fetch(`${base}/api/cups/${people[0].code}`)).json();
    assert.equal(res.running, false);
    const late = await new Client('Muộn').open();
    late.send({ type: 'join_room', role: 'player', code: people[0].code, name: 'Muộn' });
    await late.until('phòng không còn', (c) => c.last('error'));
    return [tv, late];
  },

  async 'huỷ giải lúc đang dừng'() {
    const people = await startCup(['A', 'B', 'C']);
    const [, p2] = await startFight(people);
    hide(p2, true);
    await people[0].until('dừng', step('paused'));
    people[0].send({ type: 'cup_cancel' });
    await people[0].until('phòng thường', (c) => c.room.cup === null);
    await wait(AWAY * 1000);
    assert.deepEqual([people[0].room.inMatch, people[0].slot], [false, 'p1']);
    return people;
  },

  async 'về sau khi giải đã xong thì vẫn nhận kết quả'() {
    const people = await startCup(['A', 'B', 'C']);
    const [late, other, winner] = people;
    late.send({ type: 'cup_withdraw' });
    await winner.until('đã bỏ', (c) => c.cup.bracket.out[late.me.id]);
    late.ws.close();
    other.send({ type: 'cup_withdraw' });
    await winner.until('vô địch', step('champion'));
    await winner.until('giải xong', (c) => c.room.cup === null);
    const ask = async (key) => {
      const c = await new Client('Về muộn').open();
      c.send({ type: 'cup_rejoin', code: winner.code, key });
      await c.until('trả lời', (x) => x.last('cup_lost'));
      return c;
    };
    const [back, stranger] = await Promise.all([ask(late.me.key), ask('sai')]);
    assert.deepEqual([back.last('cup_lost').cup.step, back.last('cup_lost').cup.championId], ['champion', winner.me.id]);
    assert.equal(stranger.last('cup_lost').cup, null, 'Mã sai thì không cho biết gì');
    return [...people, back, stranger];
  },

  async 'phòng thường không đổi'() {
    const people = await openRoom(['A', 'B']);
    for (const type of ['cup_join', 'cup_draw', 'cup_cancel', 'cup_withdraw', 'cup_end', 'cup_remove']) people[0].send({ type });
    people[0].send({ type: 'start_match' });
    await people[1].until('đánh', (c) => c.state?.phase === 'FIGHT');
    assert.equal(people[1].room.cup, null);
    return people;
  },
};

const only = process.argv[2];
const outcomes = await Promise.allSettled(Object.entries(cases)
  .filter(([name]) => !only || name.includes(only))
  .map(async ([name, run]) => {
    try {
      for (const person of await run()) person.ws.close();
      console.log(`  ✓ ${name}`);
    } catch (error) {
      console.log(`  ✗ ${name}\n    ${error.message.split('\n').slice(0, 14).join('\n    ').slice(0, 1500)}`);
      throw error;
    }
  }));
await wait(300);
const failed = outcomes.filter((r) => r.status === 'rejected').length;
if (failed || serverExited || !(await healthy())) {
  console.log(`\n❌ ${failed} ca chưa qua${serverExited ? ', máy chủ đã dừng' : ''}`);
  process.exit(1);
}
console.log('\n✅ TEST GIẢI ĐẤU QUA MẠNG ĐỀU PASS!');
process.exit(0);
