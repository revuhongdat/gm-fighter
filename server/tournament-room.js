// Giải đấu của một phòng: đăng ký, gọi người, dừng trận khi có người rớt mạng, kết thúc.
// Luật sơ đồ nằm ở bracket.js.
import { randomUUID } from 'node:crypto';
import {
  MAX_ENTRANTS, MIN_ENTRANTS, drawBracket, finalists, isAlive, isFinished, nextMatch, recordResult, standing, withdraw,
} from './bracket.js';
import { RESULT_SECONDS } from './arena.js';
import { emptyInput } from '../shared/constants.js';
import { getFighterConfig } from '../shared/fighters.js';

// Biến môi trường chỉ để test chạy nhanh.
const ms = (name, seconds) => 1000 * Number(process.env[name] || seconds);
const RESULT_MS = ms('ARENA_RESULT_SECONDS', RESULT_SECONDS);
const CALL_MS = ms('CUP_CALL_SECONDS', 30);
const CHAMPION_MS = ms('CUP_CHAMPION_SECONDS', 60);
const RESUME_MS = ms('CUP_RESUME_SECONDS', 3);
const AWAY_MS = ms('CUP_AWAY_SECONDS', 30); // Tổng giờ vắng mỗi người trong một trận
const MIN_AWAY_MS = AWAY_MS / 6; // Vắng một thoáng cũng tính chừng này, để không ai bật tắt màn hình phá đòn
const EMPTY_MS = ms('CUP_EMPTY_SECONDS', 120);
const PINGS_BEFORE_CUT = 3;
export const HEARTBEAT_MS = ms('CUP_HEARTBEAT_SECONDS', 10) / PINGS_BEFORE_CUT;

const NAME_LIMIT = 20;
const SLOTS = [['p1', 'a'], ['p2', 'b']];
// Các nút của phòng thường không có tác dụng khi đang có giải.
const BLOCKED = new Set(['join_queue', 'leave_queue', 'toggle_ai_opponent', 'select_cpu', 'select_stage',
  'start_match', 'rematch', 'back_to_lobby']);

function uniqueName(name, taken) {
  const base = name.slice(0, NAME_LIMIT);
  if (!taken.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base.slice(0, NAME_LIMIT - String(n).length - 1).trimEnd()} ${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

export function createCups({
  sendJson, publishLobby, assignSeat, seatViewer, startRoomMatch, stopRoomLoop, runRoomLoop,
  sendCurrentMatch, clearArena, deleteRoom,
}) {
  const personOf = (room, ws) => [...room.cup.people.values()].find((p) => p.ws === ws);
  const joinedPeople = (cup) => [...cup.people.values()].filter((p) => p.joined);
  const isAway = (person) => !person.ws || person.hidden;
  const currentMatch = ({ bracket, current }) => current && bracket.rounds[current.round][current.index];
  const isCurrent = (cup, id) => {
    const match = currentMatch(cup);
    return Boolean(match) && (match.a === id || match.b === id);
  };

  const currentPeople = (cup) => {
    const { a, b } = currentMatch(cup);
    return [cup.people.get(a), cup.people.get(b)];
  };
  const sockets = (room) => [...room.spectators, room.players.p1?.ws, room.players.p2?.ws].filter(Boolean);

  // Mọi lần đổi bước đi qua đây, nên hẹn giờ của bước cũ không bao giờ chạy vào bước mới.
  function setStep(room, step, duration = 0, onEnd = null) {
    const { cup } = room;
    clearTimeout(cup.timer);
    cup.step = step;
    cup.resuming = false;
    cup.endsAt = duration ? performance.now() + duration : null;
    cup.timer = onEnd && setTimeout(onEnd, duration);
  }

  // ---- Ghế ----

  function seat(room, slot, person) {
    const { id, name, fighterId, ws } = person;
    if (ws) assignSeat(room, ws, slot, { name, fighterId, entrantId: id });
    else room.players[slot] = { name, fighterId, entrantId: id, streak: 0, ready: false, ws: null };
  }

  // Dừng trận, xếp hai người mới vào ghế, ai rời ghế thì thành khán giả.
  function reseat(room, p1 = null, p2 = null) {
    stopRoomLoop(room);
    const before = Object.values(room.players).filter(Boolean);
    room.players = { p1: null, p2: null };
    for (const player of before) {
      if (player.ws && player.ws !== p1?.ws && player.ws !== p2?.ws) seatViewer(room, player.ws, player);
    }
    if (p1) seat(room, 'p1', p1);
    if (p2) seat(room, 'p2', p2);
  }

  // ---- Đăng ký ----

  function open(room, ws) {
    clearArena(room);
    room.aiOpponent = false;
    room.broken = null;
    room.queue.clear();
    room.cup = {
      step: 'signup', endsAt: null, timer: null,
      people: new Map(), lastId: 0, organizer: null,
      bracket: null, current: null, responded: new Set(),
      frozen: false, emptyTimer: null, organizerAwaySince: null, organizerTimer: null,
    };
    reseat(room);
    join(room, ws);
    room.cup.organizer = personOf(room, ws).id;
  }

  function join(room, ws) {
    const { cup } = room;
    if (cup.step !== 'signup' || joinedPeople(cup).length >= MAX_ENTRANTS) return;
    let person = personOf(room, ws);
    if (person?.joined) return;
    if (!person) {
      const { name, fighterId } = ws._gymoMeta;
      person = { id: ++cup.lastId, key: randomUUID(), name, fighterId: fighterId || 'hoang', ws, hidden: false, awaySince: null, awayMs: 0 };
      cup.people.set(person.id, person);
    }
    person.name = uniqueName(person.name, new Set(joinedPeople(cup).map((p) => p.name)));
    person.joined = true;
    sendSeat(room, person);
  }

  // Mã giữ chỗ chỉ gửi cho chính người đó.
  const sendSeat = (room, { ws, id, key, name }) => sendJson(ws, { type: 'cup_seat', code: room.code, id, key, name });

  function passOrganizer(cup) {
    const next = joinedPeople(cup).find((p) => !isAway(p));
    if (!next) return;
    cup.organizer = next.id;
    cup.organizerAwaySince = null;
  }

  // ---- Thi đấu ----

  function callNext(room) {
    const { cup } = room;
    cup.current = nextMatch(cup.bracket);
    if (!cup.current) {
      reseat(room);
      setStep(room, 'champion', CHAMPION_MS, () => finish(room));
    } else {
      const { a, b } = currentMatch(cup);
      reseat(room, cup.people.get(a), cup.people.get(b));
      startCall(room);
    }
    publishLobby(room);
    syncPresence(room);
  }

  function startCall(room) {
    room.cup.responded.clear();
    for (const player of Object.values(room.players)) player.ready = false;
    setStep(room, 'call', CALL_MS, () => checkCall(room, true));
  }

  function checkCall(room, timeUp = false) {
    const { cup } = room;
    if (cup.step !== 'call') return;
    const ids = SLOTS.map(([, side]) => currentMatch(cup)[side]);
    const present = ids.filter((id) => cup.responded.has(id) && !isAway(cup.people.get(id)));
    const { p1, p2 } = room.players;
    if (present.length === 2 && (timeUp || (p1.ready && p2.ready))) {
      for (const person of currentPeople(cup)) Object.assign(person, { awaySince: null, awayMs: 0 });
      setStep(room, 'fight');
      startRoomMatch(room);
    } else if (timeUp) {
      recordResult(cup.bracket, cup.current, { winner: present[0] ?? null, note: 'absent' });
      callNext(room);
    }
  }

  function matchOver(room) {
    const { cup, engine, players } = room;
    const { p1Rounds, p2Rounds, winnerSlot } = engine;
    recordResult(cup.bracket, cup.current, { winner: players[winnerSlot].entrantId, score: [p1Rounds, p2Rounds] });
    setStep(room, 'result', RESULT_MS, () => callNext(room));
  }

  // ---- Rớt mạng, tắt màn hình ----

  // Giữ nguyên bộ máy đánh nhau, chỉ dừng vòng mô phỏng.
  function pause(room) {
    stopRoomLoop(room);
    room.inMatch = true;
    room.inputs = { p1: emptyInput(), p2: emptyInput() };
    room.inputQueue = { p1: [], p2: [] };
    setStep(room, 'paused');
  }

  const awayLeft = ({ awayMs, awaySince }) =>
    Math.max(0, AWAY_MS - awayMs - (awaySince === null ? 0 : performance.now() - awaySince));

  function countAway(cup) {
    const now = performance.now();
    for (const person of currentPeople(cup)) {
      if (isAway(person)) person.awaySince ??= now;
      else if (person.awaySince !== null) {
        person.awayMs += Math.max(MIN_AWAY_MS, now - person.awaySince);
        person.awaySince = null;
      }
    }
  }

  // Người đang vắng không thể thắng: hết giờ mà đối thủ cũng vắng thì còn chờ đối thủ.
  function checkPause(room) {
    const { cup } = room;
    const away = currentPeople(cup).filter(isAway);
    if (!away.length) {
      if (cup.resuming) return;
      setStep(room, 'paused', RESUME_MS, () => {
        setStep(room, 'fight');
        publishLobby(room);
        runRoomLoop(room);
      });
      cup.resuming = true;
      return;
    }
    const left = Math.max(...away.map(awayLeft));
    if (left > 0) {
      setStep(room, 'paused', left, () => checkPause(room));
      return;
    }
    const winner = currentPeople(cup).find((p) => !isAway(p))?.id ?? null;
    const { p1Rounds, p2Rounds } = room.engine;
    recordResult(cup.bracket, cup.current, { winner, score: [p1Rounds, p2Rounds], note: 'absent' });
    callNext(room);
  }

  // Không còn ai để đánh tiếp thì mọi đồng hồ dừng, thường là do Wi-Fi cả văn phòng rớt.
  function setFrozen(room, frozen) {
    const { cup } = room;
    if (cup.frozen === frozen) return;
    cup.frozen = frozen;
    if (frozen) {
      if (cup.step === 'fight') pause(room);
      if (cup.step === 'paused') {
        for (const person of currentPeople(cup)) {
          person.awayMs = AWAY_MS - awayLeft(person);
          person.awaySince = null;
        }
      }
      setStep(room, cup.step);
    } else if (cup.step === 'call') startCall(room);
    else if (cup.step === 'result') setStep(room, 'result', RESULT_MS, () => callNext(room));
  }

  function setEmptyTimer(room, on) {
    const { cup } = room;
    if (!on) {
      clearTimeout(cup.emptyTimer);
      cup.emptyTimer = null;
    } else cup.emptyTimer ??= setTimeout(() => close(room), EMPTY_MS);
  }

  function checkOrganizer(room) {
    const { cup } = room;
    clearTimeout(cup.organizerTimer);
    if (!isAway(cup.people.get(cup.organizer))) { cup.organizerAwaySince = null; return; }
    cup.organizerAwaySince ??= performance.now();
    const left = AWAY_MS - (performance.now() - cup.organizerAwaySince);
    if (left > 0) cup.organizerTimer = setTimeout(() => { checkOrganizer(room); publishLobby(room); }, left);
    else passOrganizer(cup);
  }

  // Gọi mỗi khi có người vắng, về lại hoặc bị loại.
  function syncPresence(room) {
    const { cup } = room;
    checkOrganizer(room);
    if (cup.step === 'signup' || cup.step === 'champion') {
      setFrozen(room, false);
      setEmptyTimer(room, !sockets(room).length);
      return;
    }
    // Đã có kết quả chung kết thì không chờ ai nữa.
    const playable = isFinished(cup.bracket) || joinedPeople(cup).some((p) => isAlive(cup.bracket, p.id) && !isAway(p));
    setFrozen(room, !playable);
    setEmptyTimer(room, !playable);
    if (!playable) return;
    if (cup.step === 'call') checkCall(room);
    if (cup.step !== 'fight' && cup.step !== 'paused') return;
    countAway(cup);
    if (cup.step === 'fight' && currentPeople(cup).some(isAway)) pause(room);
    if (cup.step === 'paused') checkPause(room);
  }

  // Kết nối mới nhận lại chỗ bằng mã. Kết nối cũ còn sống thì thành khán giả.
  function rejoin(room, ws, key) {
    const person = room?.cup && [...room.cup.people.values()].find((p) => p.key === key);
    if (!person) {
      // Về sau khi giải đã xong thì vẫn được nhận kết quả để lưu ảnh.
      const last = room?.lastCup;
      sendJson(ws, { type: 'cup_lost', cup: last?.keys.has(key) ? last.cup : null });
      return;
    }
    const slot = ['p1', 'p2'].find((s) => room.players[s]?.entrantId === person.id);
    if (person.ws) {
      seatViewer(room, person.ws, person);
      sendJson(person.ws, { type: 'cup_moved' });
    }
    person.ws = ws;
    person.hidden = false;
    if (slot) {
      room.players[slot].ws = ws;
      ws._gymoMeta = { code: room.code, role: 'player', slot };
      sendJson(ws, { type: 'joined', code: room.code, role: 'player', slot });
    } else seatViewer(room, ws, person);
    sendSeat(room, person);
    if (room.inMatch) sendCurrentMatch(room, ws);
    syncPresence(room);
    publishLobby(room);
  }

  // Điện thoại ngủ thì kết nối có thể treo rất lâu mới đứt, nên phải hỏi thăm.
  function beat(rooms) {
    for (const room of rooms) {
      if (!room.cup) continue;
      for (const ws of sockets(room)) {
        ws._missedPings = (ws._missedPings || 0) + 1;
        if (ws._missedPings > PINGS_BEFORE_CUT) ws.terminate();
        else ws.ping();
      }
    }
  }

  // Bỏ giải. Đang tới lượt thì gọi ngay trận kế; đang xem kết quả thì trận vừa rồi giữ nguyên.
  function drop(room, person) {
    const { cup } = room;
    if (!cup.bracket) person.joined = false;
    if (!person.joined) return;
    const interrupts = ['call', 'fight', 'paused'].includes(cup.step) && isCurrent(cup, person.id);
    withdraw(cup.bracket, person.id);
    if (interrupts) callNext(room);
  }

  // ---- Kết thúc ----

  function close(room, p1, p2) {
    const { cup } = room;
    for (const timer of [cup.timer, cup.emptyTimer, cup.organizerTimer]) clearTimeout(timer);
    if (!sockets(room).length) { deleteRoom(room); return; }
    reseat(room, p1, p2);
    for (const slot of ['p1', 'p2']) delete room.players[slot]?.entrantId;
    room.cup = null;
    publishLobby(room);
  }

  function finish(room) {
    const { cup } = room;
    room.lastCup = { cup: view(room), keys: new Set([...cup.people.values()].map((p) => p.key)) };
    const present = standing(cup.bracket).map((id) => cup.people.get(id)).filter((p) => !isAway(p));
    close(room, present[0], present[1]);
  }

  // ---- Tin từ người chơi ----

  const organizerActions = {
    cup_draw(room) {
      const { cup } = room;
      const ids = joinedPeople(cup).map((p) => p.id);
      if (cup.step !== 'signup' || ids.length < MIN_ENTRANTS) return;
      cup.bracket = drawBracket(ids);
      callNext(room);
    },
    cup_remove(room, person, { id }) {
      const target = room.cup.people.get(id);
      if (room.cup.step === 'signup' && target?.joined && isAway(target)) target.joined = false;
    },
    cup_cancel(room, person) {
      if (room.cup.step !== 'champion') close(room, person);
    },
    cup_end(room) {
      if (room.cup.step === 'champion') finish(room);
    },
  };

  const seatActions = {
    select_fighter(room, player, { fighterId }) {
      player.fighterId = getFighterConfig(fighterId).id;
      room.cup.people.get(player.entrantId).fighterId = player.fighterId;
    },
    toggle_ready(room, player, { ready }) {
      player.ready = Boolean(ready);
    },
  };

  // Trả về true khi tin đã được xử lý, hoặc không được phép trong lúc có giải.
  function handle(room, ws, msg) {
    const { type } = msg;
    if (!room.cup) {
      if (type === 'cup_open' && ws._gymoMeta.slot === 'p1' && !room.inMatch) {
        open(room, ws);
        publishLobby(room);
      }
      return type.startsWith('cup_');
    }
    const { cup } = room;
    const person = personOf(room, ws);
    if (seatActions[type]) {
      const player = room.players[ws._gymoMeta.slot];
      if (cup.step === 'call' && player) {
        seatActions[type](room, player, msg);
        cup.responded.add(player.entrantId);
        publishLobby(room);
        checkCall(room);
      }
      return true;
    }
    if (type === 'presence' && person) {
      person.hidden = Boolean(msg.hidden);
      syncPresence(room);
      publishLobby(room);
      return true;
    }
    if (!type.startsWith('cup_')) return BLOCKED.has(type);
    if (organizerActions[type]) {
      if (person?.id === cup.organizer) organizerActions[type](room, person, msg);
    } else if (type === 'cup_join') join(room, ws);
    else if (type === 'cup_unjoin' && person && cup.step === 'signup') person.joined = false;
    else if (type === 'cup_withdraw' && person?.joined && cup.bracket) drop(room, person);
    if (!room.cup) return true;
    syncPresence(room);
    publishLobby(room);
    return true;
  }

  // left: bấm thoát. Không thì là đứt kết nối.
  function gone(room, ws, { left }) {
    const { cup } = room;
    const person = personOf(room, ws);
    room.spectators.delete(ws);
    for (const player of Object.values(room.players)) if (player?.ws === ws) player.ws = null;
    if (person) {
      person.ws = null;
      if (left) drop(room, person);
      if (left && cup.organizer === person.id) passOrganizer(cup);
    }
    // Mọi người đều tự bấm thoát thì không còn ai để chờ.
    const nobodyReturns = !joinedPeople(cup).some((p) => !cup.bracket || isAlive(cup.bracket, p.id));
    if (!sockets(room).length && nobodyReturns) { close(room); return; }
    syncPresence(room);
    publishLobby(room);
  }

  function view(room) {
    const { cup } = room;
    if (!cup) return null;
    const { champion, runnerUp } = cup.bracket ? finalists(cup.bracket) : { champion: null, runnerUp: null };
    return {
      step: cup.step,
      frozen: cup.frozen, // Không còn ai để đánh, mọi đồng hồ đang dừng
      secondsLeft: cup.endsAt === null ? 0 : Math.max(0, (cup.endsAt - performance.now()) / 1000),
      organizerId: cup.organizer,
      entrants: joinedPeople(cup).map((p) => ({ id: p.id, name: p.name, fighterId: p.fighterId, away: isAway(p) })),
      bracket: cup.bracket,
      current: cup.current,
      paused: cup.step === 'paused'
        ? currentPeople(cup).filter(isAway).map((p) => ({ id: p.id, secondsLeft: awayLeft(p) / 1000 }))
        : null,
      championId: champion,
      runnerUpId: runnerUp,
    };
  }

  return { handle, matchOver, gone, rejoin, beat, view };
}
