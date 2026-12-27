import http from 'http';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { CPU_LEVELS, DEFAULT_CPU_LEVEL, MatchPhase, TICK_RATE, emptyInput, isCpuLevel } from '../shared/constants.js';
import { FightingEngine, computeAIInput } from '../shared/engine.js';
import { pickDialogue } from '../shared/dialogue.js';
import { FIGHTERS, FIGHTER_LIST, getFighterConfig } from '../shared/fighters.js';
import { RANDOM_STAGE, isStageChoice, pickStage } from '../shared/stages.js';
import { BREAK_SECONDS, RESULT_SECONDS, applyResult, breakOutcome, rotateSeats } from './arena.js';
import { HEARTBEAT_MS, createCups } from './tournament-room.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const production = process.env.NODE_ENV === 'production';
const TICK_MS = 1000 / TICK_RATE;
const INPUT_KEYS = Object.keys(emptyInput());
// Ba biến môi trường này chỉ để test chạy nhanh.
const RESULT_MS = 1000 * Number(process.env.ARENA_RESULT_SECONDS || RESULT_SECONDS);
const BREAK_MS = 1000 * Number(process.env.ARENA_BREAK_SECONDS || BREAK_SECONDS);
const ROUND_TIME = Number(process.env.ROUND_SECONDS) || undefined;

const app = express();
app.disable('x-powered-by');
// Kiểm tra dịch vụ mà không tạo phòng hay khởi động mô phỏng.
app.get('/healthz', (_req, res) => res.json({ ok: true, fighters: FIGHTER_LIST.length }));
app.use('/shared', express.static(path.join(ROOT_DIR, 'shared')));
app.use(express.static(path.join(ROOT_DIR, 'client')));

function getLanUrls() {
  if (HOST === '127.0.0.1') return [`http://127.0.0.1:${PORT}`];
  const urls = [];
  const nets = os.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) urls.push(`http://${net.address}:${PORT}`);
    }
  }
  if (urls.length === 0) urls.push(`http://localhost:${PORT}`);
  return urls;
}

// Hiển thị phòng còn chỗ, kèm tên chủ phòng và số người đã sẵn sàng.
app.get('/api/rooms', (_req, res) => {
  const available = [];
  for (const room of rooms.values()) {
    if (room.inMatch || room.cup || room.aiOpponent || !room.players.p1 || room.players.p2) continue;
    available.push({
      code: room.code,
      hostName: room.players.p1.name,
      openSlots: 1,
      readyCount: Number(room.players.p1.ready),
    });
    if (available.length >= 30) break;
  }
  res.set('Cache-Control', 'no-store').json({ codes: available.map(room => room.code), rooms: available });
});

app.get('/api/cups/:code', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ running: Boolean(rooms.get(req.params.code)?.cup) });
});

app.get('/api/server-info', (_req, res) => {
  // Khi triển khai sau reverse proxy, khách dùng chính địa chỉ đã mở để mời người khác.
  res.json(production ? { lanUrls: [] } : { port: PORT, lanUrls: getLanUrls(), activeRooms: rooms.size });
});

const server = http.createServer(app);
// Gói lệnh chỉ chứa tên, mã phòng hoặc trạng thái phím.
const wss = new WebSocketServer({ server, maxPayload: 8192 });
const rooms = new Map();
const cups = createCups({
  sendJson, publishLobby, assignSeat, seatViewer, startRoomMatch, stopRoomLoop, runRoomLoop,
  sendCurrentMatch, clearArena, deleteRoom,
});
setInterval(() => cups.beat(rooms.values()), HEARTBEAT_MS).unref();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 4; i += 1) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? generateRoomCode() : code;
}

function sendJson(ws, payload) {
  if (ws && ws.readyState === 1) ws.send(JSON.stringify(payload));
}

function broadcastRoom(room, payload) {
  const msg = JSON.stringify(payload);
  for (const slot of ['p1', 'p2']) {
    const p = room.players[slot];
    if (p?.ws?.readyState === 1) p.ws.send(msg);
  }
  for (const specWs of room.spectators) {
    if (specWs.bufferedAmount > 0 && payload.type === 'game_state' && payload.state.phase !== MatchPhase.MATCH_OVER) continue;
    if (specWs.readyState === 1) specWs.send(msg);
  }
}

function cpuName(room) {
  return `CPU · ${CPU_LEVELS[room.aiLevel].label}`;
}

function serializeRoomLobby(room) {
  return {
    type: 'room_update',
    code: room.code,
    inMatch: room.inMatch,
    aiOpponent: room.aiOpponent,
    aiLevel: room.aiLevel,
    stage: room.stageChoice,
    spectatorCount: room.spectators.size,
    hostName: room.players.p1?.name || '',
    openSlots: room.inMatch ? 0 : Number(!room.players.p1) + Number(!room.players.p2 && !room.aiOpponent),
    queueCount: room.queue.size,
    // Gửi số giây còn lại vì đồng hồ các máy có thể lệch nhau.
    arena: {
      step: room.arena?.step ?? null,
      secondsLeft: room.arena ? Math.max(0, (room.arena.endsAt - performance.now()) / 1000) : 0,
      next: [...room.queue].slice(0, 3).map((ws) => ws._gymoMeta.name),
      waiting: room.queue.size,
    },
    broken: room.broken,
    cup: cups.view(room),
    players: {
      p1: room.players.p1
        ? { name: room.players.p1.name, fighterId: room.players.p1.fighterId, ready: room.players.p1.ready, streak: room.players.p1.streak, isAI: false }
        : null,
      p2: room.aiOpponent
        ? { name: cpuName(room), fighterId: room.aiFighterId, ready: true, streak: 0, isAI: true }
        : room.players.p2
          ? { name: room.players.p2.name, fighterId: room.players.p2.fighterId, ready: room.players.p2.ready, streak: room.players.p2.streak, isAI: false }
          : null,
    },
  };
}

function publishLobby(room) {
  broadcastRoom(room, serializeRoomLobby(room));
  let position = 0;
  for (const viewer of room.spectators) {
    if (!room.queue.has(viewer)) sendJson(viewer, { type: 'queue_status', position: 0 });
  }
  for (const viewer of room.queue) sendJson(viewer, { type: 'queue_status', position: ++position });
}

function assignSeat(room, ws, slot, player) {
  room.players[slot] = { streak: 0, ...player, ws, ready: false };
  room.spectators.delete(ws);
  room.queue.delete(ws);
  ws._gymoMeta = { code: room.code, role: 'player', slot };
  sendJson(ws, { type: 'joined', code: room.code, role: 'player', slot });
}

// fighterId là tướng dùng gần nhất, để khi tới lượt không phải chọn lại.
function seatViewer(room, ws, { name, fighterId }, extra) {
  room.spectators.add(ws);
  ws._gymoMeta = { code: room.code, role: 'spectator', slot: null, name, fighterId };
  sendJson(ws, { type: 'joined', code: room.code, role: 'spectator', slot: null, ...extra });
}

function seatNextViewer(room) {
  if (room.inMatch || room.players.p2 || room.aiOpponent) return;
  for (const ws of room.queue) {
    room.queue.delete(ws);
    if (ws.readyState !== 1 || !room.spectators.has(ws)) continue;
    const slot = room.players.p1 ? 'p2' : 'p1';
    assignSeat(room, ws, slot, { name: ws._gymoMeta.name, fighterId: ws._gymoMeta.fighterId || 'hoang' });
    if (slot === 'p2') break;
  }
}

function deleteRoom(room) {
  stopRoomLoop(room);
  clearArena(room);
  rooms.delete(room.code);
}

function returnToLobby(room) {
  stopRoomLoop(room);
  if (room.players.p1) room.players.p1.ready = false;
  if (room.players.p2) room.players.p2.ready = false;
  publishLobby(room);
}

// ---- Sàn đấu văn phòng: có người chờ thì thắng giữ ghế ----

function clearArena(room) {
  clearTimeout(room.arenaTimer);
  room.arena = null;
}

function startArenaStep(room, step, ms, onEnd) {
  clearArena(room);
  room.arena = { step, endsAt: performance.now() + ms, p2Responded: false };
  room.arenaTimer = setTimeout(onEnd, ms);
}

// Gọi khi trận vừa xong hoặc hàng chờ thay đổi: chỉ đếm ngược màn kết quả khi có người chờ.
function syncArena(room) {
  if (!room.inMatch || room.engine.phase !== MatchPhase.MATCH_OVER) return;
  if (room.queue.size && !room.arena) startArenaStep(room, 'result', RESULT_MS, () => rotateRoom(room));
  else if (!room.queue.size && room.arena) clearArena(room);
}

function finishMatch(room) {
  if (room.cup) {
    cups.matchOver(room);
    publishLobby(room);
    return;
  }
  const { p1, p2 } = room.players;
  const { winnerSlot } = room.engine;
  const result = applyResult({ p1: p1.streak, p2: p2?.streak ?? 0 }, winnerSlot, room.aiOpponent);
  p1.streak = result.p1;
  if (p2) p2.streak = result.p2;
  const [winner, loser] = winnerSlot === 'p1' ? [p1, p2] : [p2, p1];
  room.broken = result.broken ? { by: winner.name, from: loser.name, count: result.broken } : null;
  syncArena(room);
  publishLobby(room);
}

// Hết màn kết quả: người thắng thành P1, người thua về cuối hàng, người đầu hàng lên P2.
function rotateRoom(room) {
  const { p1, p2 } = room.players;
  const seats = rotateSeats({
    p1: p1.ws, p2: room.aiOpponent ? null : p2.ws, queue: [...room.queue], winnerSlot: room.engine.winnerSlot,
  });
  stopRoomLoop(room);
  room.aiOpponent = false;
  room.players = { p1: null, p2: null };
  for (const player of [p1, p2]) {
    if (!player) continue;
    player.ready = false;
    if (player.ws !== seats.p1) seatViewer(room, player.ws, player);
    else if (player === p1) room.players.p1 = player;
    else assignSeat(room, player.ws, 'p1', player);
  }
  // Người lên P2 vẫn đứng đầu hàng để callNextPlayer gọi, bỏ qua nếu vừa rớt mạng.
  room.queue = new Set([seats.p2, ...seats.queue]);
  callNextPlayer(room);
  publishLobby(room);
}

function callNextPlayer(room) {
  seatNextViewer(room);
  const { p1, p2 } = room.players;
  if (p1 && p2) startArenaStep(room, 'break', BREAK_MS, () => checkBreak(room, true));
  else clearArena(room);
}

function checkBreak(room, timeUp = false) {
  if (room.arena?.step !== 'break') return;
  const { p1, p2 } = room.players;
  const outcome = breakOutcome({
    p1Ready: p1.ready, p2Ready: p2.ready, p2Responded: room.arena.p2Responded, timeUp,
  });
  if (outcome === 'start') startRoomMatch(room);
  if (outcome !== 'skip') return;
  room.players.p2 = null;
  seatViewer(room, p2.ws, p2, { missedTurn: true });
  callNextPlayer(room);
  publishLobby(room);
}

function stopRoomLoop(room) {
  clearTimeout(room.timer);
  room.timer = null;
  room.inMatch = false;
}

function startRoomMatch(room) {
  const p1Id = room.players.p1?.fighterId || 'dat';
  const p2Id = room.aiOpponent ? room.aiFighterId : room.players.p2?.fighterId || 'hoang';

  stopRoomLoop(room);
  clearArena(room);
  room.broken = null;
  room.engine = new FightingEngine(p1Id, p2Id, { dialogue: pickDialogue(p1Id, p2Id), roundTime: ROUND_TIME });
  room.stageId = pickStage(room.stageChoice, room.stageId);
  room.inMatch = true;
  room.inputs = { p1: emptyInput(), p2: emptyInput() };
  room.inputQueue = { p1: [], p2: [] };

  broadcastRoom(room, {
    type: 'match_started',
    code: room.code,
    p1FighterId: p1Id,
    p2FighterId: p2Id,
    stage: room.stageId,
    p1Name: room.players.p1?.name || 'P1',
    p2Name: room.aiOpponent ? cpuName(room) : room.players.p2?.name || 'P2',
    spectatorCount: room.spectators.size,
  });
  publishLobby(room);
  runRoomLoop(room);
}

function runRoomLoop(room) {
  let nextTick = performance.now() + TICK_MS;
  const loop = () => {
    const now = performance.now();
    nextTick = Math.max(nextTick, now - 5 * TICK_MS);
    const events = [];
    let advanced = false;
    while (now >= nextTick) {
      for (const slot of ['p1', 'p2']) {
        if (room.inputQueue[slot].length) room.inputs[slot] = room.inputQueue[slot].shift();
      }
      if (room.aiOpponent) room.inputs.p2 = computeAIInput(room.engine, 'p2', room.aiLevel);
      const stepEvents = room.engine.step(room.inputs);
      if (stepEvents.length > 0) events.push(...stepEvents);
      advanced = true;
      nextTick += TICK_MS;
      if (room.engine.phase === MatchPhase.MATCH_OVER) break;
    }
    if (advanced) {
      broadcastRoom(room, {
        type: 'game_state',
        state: room.engine.getSnapshot(),
        events,
        spectatorCount: room.spectators.size,
      });
    }
    if (room.engine.phase === MatchPhase.MATCH_OVER) {
      room.timer = null;
      finishMatch(room);
    } else {
      room.timer = setTimeout(loop, Math.max(1, Math.ceil(nextTick - performance.now())));
    }
  };
  room.timer = setTimeout(loop, Math.ceil(TICK_MS));
}

// Cho người vừa vào giữa trận.
function sendCurrentMatch(room, ws) {
  sendJson(ws, {
    type: 'match_started', code: room.code,
    p1FighterId: room.engine.p1FighterId, p2FighterId: room.engine.p2FighterId,
    stage: room.stageId,
    p1Name: room.players.p1?.name || 'P1',
    p2Name: room.aiOpponent ? cpuName(room) : room.players.p2?.name || 'P2',
    spectatorCount: room.spectators.size,
  });
  sendJson(ws, { type: 'game_state', state: room.engine.getSnapshot(), events: [], spectatorCount: room.spectators.size });
}

const viewerName = (msg) => (msg.name?.trim() || 'Khán giả').slice(0, 20);
const newPlayer = (msg, fallbackName, fallbackFighter) => ({
  name: (msg.name || fallbackName).slice(0, 20),
  fighterId: getFighterConfig(msg.fighterId || fallbackFighter).id,
});

// left: người dùng chủ động rời phòng, không phải đứt kết nối.
function detachClient(ws, left = true) {
  const meta = ws._gymoMeta;
  if (!meta) return;
  const room = rooms.get(meta.code);
  if (!room) return;
  if (room.cup) {
    ws._gymoMeta = null;
    cups.gone(room, ws, { left });
    return;
  }
  if (meta.role === 'spectator') {
    room.spectators.delete(ws);
    room.queue.delete(ws);
    syncArena(room);
  } else if (meta.slot && room.players[meta.slot]?.ws === ws) {
    room.players[meta.slot] = null;
    const wasPlaying = room.inMatch;
    const onBreak = room.arena?.step === 'break';
    stopRoomLoop(room);
    // Đang nghỉ mà người được gọi thoát thì người giữ ghế không phải bấm lại.
    if (room.players.p1 && !onBreak) room.players.p1.ready = false;
    if (meta.slot === 'p1') {
      room.aiOpponent = false;
      const guest = room.players.p2;
      if (guest) {
        room.players.p2 = null;
        assignSeat(room, guest.ws, 'p1', guest);
      }
    } else if (wasPlaying && room.queue.size === 0) {
      broadcastRoom(room, { type: 'opponent_left', slot: meta.slot });
    }
    // Trận huỷ: người ở lại giữ ghế và chuỗi, người kế tiếp lên thay.
    if (wasPlaying || onBreak) callNextPlayer(room);
    else seatNextViewer(room);
  }
  ws._gymoMeta = null;
  if (!room.players.p1 && !room.players.p2 && room.spectators.size === 0) {
    deleteRoom(room);
  } else {
    publishLobby(room);
  }
}

wss.on('connection', (ws) => {
  ws._gymoMeta = null;
  // Cô lập kết nối bị lỗi để những phòng còn lại tiếp tục chơi.
  ws.on('error', () => ws.terminate());
  ws.on('pong', () => { ws._missedPings = 0; });
  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.name != null && typeof msg.name !== 'string') return;
    if (msg.fighterId != null && typeof msg.fighterId !== 'string') return;
    if (msg.code != null && typeof msg.code !== 'string') return;

    if (msg.type === 'create_room') {
      detachClient(ws);
      const code = generateRoomCode();
      const role = msg.role === 'spectator' ? 'spectator' : 'player';
      const room = {
        code, players: { p1: null, p2: null }, spectators: new Set(), queue: new Set(),
        inMatch: false, aiOpponent: false, aiFighterId: 'hoang', aiLevel: DEFAULT_CPU_LEVEL,
        stageChoice: RANDOM_STAGE, stageId: null, // stageId: sàn của trận gần nhất
        engine: null, inputs: { p1: emptyInput(), p2: emptyInput() }, timer: null,
        arena: null, arenaTimer: null, // Bước đếm ngược giữa hai trận: 'result' hoặc 'break'
        broken: null, // Chuỗi thắng vừa bị chặn ở trận gần nhất
        cup: null, // Giải đấu đang chạy, xem tournament-room.js
      };
      rooms.set(code, room);
      if (role === 'spectator') seatViewer(room, ws, { name: viewerName(msg) });
      else assignSeat(room, ws, 'p1', newPlayer(msg, 'Người chơi 1', 'dat'));
      publishLobby(room);
      return;
    }

    if (msg.type === 'join_room') {
      const code = String(msg.code || '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) { sendJson(ws, { type: 'error', message: `Không tìm thấy phòng ${code}. Chủ phòng cần giữ sảnh mở trên cùng địa chỉ game.` }); return; }
      if (ws._gymoMeta?.code === code) return;
      detachClient(ws);
      if (msg.role === 'spectator') {
        seatViewer(room, ws, { name: viewerName(msg) });
      } else if (room.cup) {
        seatViewer(room, ws, { name: viewerName(msg) }, { autoSpectator: true });
      } else if (!room.players.p1) {
        assignSeat(room, ws, 'p1', newPlayer(msg, 'Người chơi 1', 'dat'));
      } else if (!room.players.p2 && !room.aiOpponent) {
        assignSeat(room, ws, 'p2', newPlayer(msg, 'Người chơi 2', 'hoang'));
      } else {
        // Muốn đánh nhưng hết ghế thì xếp hàng luôn.
        seatViewer(room, ws, { name: viewerName(msg) }, { autoSpectator: true });
        room.queue.add(ws);
        syncArena(room);
      }
      if (room.inMatch && room.engine) sendCurrentMatch(room, ws);
      // Gửi sau match_started, vì máy khách xoá đồng hồ sàn đấu khi có trận mới.
      publishLobby(room);
      return;
    }

    if (msg.type === 'leave_room') { detachClient(ws); return; }
    const meta = ws._gymoMeta;
    if (msg.type === 'cup_rejoin' && !meta) { cups.rejoin(rooms.get(msg.code), ws, msg.key); return; }
    if (!meta) return;
    const room = rooms.get(meta.code);
    if (!room) return;
    if (cups.handle(room, ws, msg)) return;

    if (msg.type === 'join_queue' && meta.role === 'spectator') {
      room.queue.add(ws);
      seatNextViewer(room);
      syncArena(room);
      publishLobby(room);
    } else if (msg.type === 'leave_queue' && meta.role === 'spectator') {
      room.queue.delete(ws);
      syncArena(room);
      publishLobby(room);
    } else if (msg.type === 'select_fighter' && meta.role === 'player' && !room.inMatch && room.players[meta.slot]) {
      room.players[meta.slot].fighterId = getFighterConfig(msg.fighterId).id;
      if (room.arena && meta.slot === 'p2') room.arena.p2Responded = true;
      publishLobby(room);
    } else if (msg.type === 'toggle_ai_opponent' && meta.slot === 'p1' && !room.inMatch && !room.arena) {
      if (msg.enabled && room.players.p2) {
        sendJson(ws, { type: 'error', message: 'Đã có người chơi thứ hai trong phòng!' });
        return;
      }
      room.aiOpponent = Boolean(msg.enabled);
      if (!room.aiOpponent) seatNextViewer(room);
      if (room.aiOpponent) room.aiFighterId = FIGHTER_LIST.find((f) => f.id !== room.players.p1.fighterId)?.id || 'hoang';
      publishLobby(room);
    } else if (msg.type === 'select_cpu' && meta.slot === 'p1' && room.aiOpponent && !room.inMatch) {
      if (typeof msg.fighterId === 'string' && Object.hasOwn(FIGHTERS, msg.fighterId)) room.aiFighterId = msg.fighterId;
      if (isCpuLevel(msg.level)) room.aiLevel = msg.level;
      publishLobby(room);
    } else if (msg.type === 'select_stage' && meta.slot === 'p1' && !room.inMatch && isStageChoice(msg.stage)) {
      room.stageChoice = msg.stage;
      publishLobby(room);
    } else if (msg.type === 'toggle_ready' && meta.role === 'player' && room.players[meta.slot]) {
      room.players[meta.slot].ready = Boolean(msg.ready);
      if (room.arena && meta.slot === 'p2') room.arena.p2Responded = true;
      publishLobby(room);
      checkBreak(room);
    } else if (msg.type === 'start_match' && meta.role === 'player' && !room.inMatch && !room.arena) {
      if (room.players.p1 && (room.aiOpponent || room.players.p2)) startRoomMatch(room);
      else sendJson(ws, { type: 'error', message: 'Cần đủ P1 & P2 (hoặc bật Đấu AI) để bắt đầu!' });
    } else if (msg.type === 'input' && meta.role === 'player' && room.inMatch && room.timer) {
      const input = emptyInput();
      for (const key of INPUT_KEYS) input[key] = Boolean(msg.input?.[key]);
      const queue = room.inputQueue[meta.slot];
      const last = queue.at(-1);
      const before = queue.at(-2) || room.inputs[meta.slot];
      if (last && !INPUT_KEYS.some((key) => before[key] !== last[key] && last[key] !== input[key])) queue.pop();
      if (queue.length >= 4) queue.shift();
      queue.push(input);
    } else if (msg.type === 'rematch' && meta.role === 'player' && room.inMatch && room.engine?.phase === MatchPhase.MATCH_OVER) {
      if (room.queue.size) {
        if (meta.slot === 'p1') rotateRoom(room);
      } else startRoomMatch(room);
    } else if (msg.type === 'back_to_lobby' && meta.role === 'player' &&
        (room.inMatch ? room.engine.phase === MatchPhase.MATCH_OVER : !room.arena)) {
      if (!room.inMatch || !room.queue.size) returnToLobby(room);
      else if (meta.slot === 'p1') rotateRoom(room);
    }
  });
  ws.on('close', () => detachClient(ws, false));
});

server.listen(PORT, HOST, () => {
  console.log(`\n🥊 GYMO FIGHTER (SSD v2.0) đang chạy!`);
  console.log(`   Local : http://localhost:${PORT}`);
  for (const url of getLanUrls()) console.log(`   LAN   : ${url}`);
  console.log('');
});
