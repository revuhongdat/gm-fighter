// Giải đấu của một phòng: đăng ký, gọi người, ghi kết quả, kết thúc. Luật sơ đồ nằm ở bracket.js.
import { randomUUID } from 'node:crypto';
import {
  MAX_ENTRANTS, MIN_ENTRANTS, drawBracket, finalists, nextMatch, recordResult, standing, withdraw,
} from './bracket.js';
import { RESULT_SECONDS } from './arena.js';
import { getFighterConfig } from '../shared/fighters.js';

// Biến môi trường chỉ để test chạy nhanh.
const ms = (name, seconds) => 1000 * Number(process.env[name] || seconds);
const RESULT_MS = ms('ARENA_RESULT_SECONDS', RESULT_SECONDS);
const CALL_MS = ms('CUP_CALL_SECONDS', 30);
const CHAMPION_MS = ms('CUP_CHAMPION_SECONDS', 60);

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
  sendJson, publishLobby, assignSeat, seatViewer, startRoomMatch, stopRoomLoop, clearArena, deleteRoom,
}) {
  const personOf = (room, ws) => [...room.cup.people.values()].find((p) => p.ws === ws);
  const joinedPeople = (cup) => [...cup.people.values()].filter((p) => p.joined);
  const isAway = (person) => !person.ws;
  const currentMatch = ({ bracket, current }) => current && bracket.rounds[current.round][current.index];
  const isCurrent = (cup, id) => {
    const match = currentMatch(cup);
    return Boolean(match) && (match.a === id || match.b === id);
  };

  // Mọi lần đổi bước đi qua đây, nên hẹn giờ của bước cũ không bao giờ chạy vào bước mới.
  function setStep(room, step, duration = 0, onEnd = null) {
    const { cup } = room;
    clearTimeout(cup.timer);
    cup.step = step;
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
      person = { id: ++cup.lastId, key: randomUUID(), name, fighterId: fighterId || 'hoang', ws };
      cup.people.set(person.id, person);
    }
    person.name = uniqueName(person.name, new Set(joinedPeople(cup).map((p) => p.name)));
    person.joined = true;
    sendJson(ws, { type: 'cup_seat', code: room.code, id: person.id, key: person.key, name: person.name });
  }

  function passOrganizer(cup) {
    const next = joinedPeople(cup).find((p) => !isAway(p));
    if (next) cup.organizer = next.id;
  }

  // ---- Thi đấu ----

  function callNext(room) {
    const { cup } = room;
    cup.current = nextMatch(cup.bracket);
    cup.responded.clear();
    if (!cup.current) {
      reseat(room);
      setStep(room, 'champion', CHAMPION_MS, () => finish(room));
    } else {
      const { a, b } = currentMatch(cup);
      reseat(room, cup.people.get(a), cup.people.get(b));
      setStep(room, 'call', CALL_MS, () => checkCall(room, true));
    }
    publishLobby(room);
  }

  function checkCall(room, timeUp = false) {
    const { cup } = room;
    if (cup.step !== 'call') return;
    const ids = SLOTS.map(([, side]) => currentMatch(cup)[side]);
    const present = ids.filter((id) => cup.responded.has(id) && !isAway(cup.people.get(id)));
    const { p1, p2 } = room.players;
    if (present.length === 2 && (timeUp || (p1.ready && p2.ready))) {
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

  // Bỏ giải. Đang tới lượt thì gọi ngay trận kế; đang xem kết quả thì trận vừa rồi giữ nguyên.
  function drop(room, person) {
    const { cup } = room;
    if (!cup.bracket) person.joined = false;
    if (!person.joined) return;
    const interrupts = ['call', 'fight'].includes(cup.step) && isCurrent(cup, person.id);
    withdraw(cup.bracket, person.id);
    if (interrupts) callNext(room);
  }

  // ---- Kết thúc ----

  function close(room, p1, p2) {
    clearTimeout(room.cup.timer);
    reseat(room, p1, p2);
    for (const slot of ['p1', 'p2']) delete room.players[slot]?.entrantId;
    room.cup = null;
    publishLobby(room);
  }

  function finish(room) {
    const { cup } = room;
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
    if (!type.startsWith('cup_')) return BLOCKED.has(type);
    if (organizerActions[type]) {
      if (person?.id === cup.organizer) organizerActions[type](room, person, msg);
    } else if (type === 'cup_join') join(room, ws);
    else if (type === 'cup_unjoin' && person && cup.step === 'signup') person.joined = false;
    else if (type === 'cup_withdraw' && person?.joined && cup.bracket) drop(room, person);
    if (room.cup) publishLobby(room);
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
      if (left || (cup.step === 'fight' && isCurrent(cup, person.id))) drop(room, person);
      if (left && cup.organizer === person.id) passOrganizer(cup);
    }
    if (!room.spectators.size && !room.players.p1?.ws && !room.players.p2?.ws) {
      clearTimeout(cup.timer);
      deleteRoom(room);
    } else publishLobby(room);
  }

  function view(room) {
    const { cup } = room;
    if (!cup) return null;
    const { champion, runnerUp } = cup.bracket ? finalists(cup.bracket) : { champion: null, runnerUp: null };
    return {
      step: cup.step,
      secondsLeft: cup.endsAt === null ? 0 : Math.max(0, (cup.endsAt - performance.now()) / 1000),
      organizerId: cup.organizer,
      entrants: joinedPeople(cup).map((p) => ({ id: p.id, name: p.name, fighterId: p.fighterId, away: isAway(p) })),
      bracket: cup.bracket,
      current: cup.current,
      paused: null,
      championId: champion,
      runnerUpId: runnerUp,
    };
  }

  return { handle, matchOver, gone, view };
}
