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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';
const production = process.env.NODE_ENV === 'production';
const TICK_MS = 1000 / TICK_RATE;
const INPUT_KEYS = Object.keys(emptyInput());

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
    if (room.inMatch || room.aiOpponent || !room.players.p1 || room.players.p2) continue;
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

app.get('/api/server-info', (_req, res) => {
  // Khi triển khai sau reverse proxy, khách dùng chính địa chỉ đã mở để mời người khác.
  res.json(production ? { lanUrls: [] } : { port: PORT, lanUrls: getLanUrls(), activeRooms: rooms.size });
});

const server = http.createServer(app);
// Gói lệnh chỉ chứa tên, mã phòng hoặc trạng thái phím.
const wss = new WebSocketServer({ server, maxPayload: 8192 });
const rooms = new Map();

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
    players: {
      p1: room.players.p1
        ? { name: room.players.p1.name, fighterId: room.players.p1.fighterId, ready: room.players.p1.ready, isAI: false }
        : null,
      p2: room.aiOpponent
        ? { name: cpuName(room), fighterId: room.aiFighterId, ready: true, isAI: true }
        : room.players.p2
          ? { name: room.players.p2.name, fighterId: room.players.p2.fighterId, ready: room.players.p2.ready, isAI: false }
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
  room.players[slot] = { ...player, ws, ready: false };
  room.spectators.delete(ws);
  room.queue.delete(ws);
  ws._gymoMeta = { code: room.code, role: 'player', slot };
  sendJson(ws, { type: 'joined', code: room.code, role: 'player', slot });
}

function seatNextViewer(room) {
  if (room.inMatch || room.players.p2 || room.aiOpponent) return;
  for (const ws of room.queue) {
    room.queue.delete(ws);
    if (ws.readyState !== 1 || !room.spectators.has(ws)) continue;
    const slot = room.players.p1 ? 'p2' : 'p1';
    assignSeat(room, ws, slot, { name: ws._gymoMeta.name, fighterId: 'hoang' });
    if (slot === 'p2') break;
  }
}

// P1 giữ phòng. Khi có người chờ, nhường P2 (hoặc ghế CPU) ở trận kế tiếp.
function returnToLobby(room) {
  stopRoomLoop(room);
  if (room.players.p1) room.players.p1.ready = false;
  if (room.players.p2) room.players.p2.ready = false;
  if (room.queue.size && room.players.p1) {
    const guest = room.players.p2;
    if (guest) {
      room.spectators.add(guest.ws);
      guest.ws._gymoMeta = { code: room.code, role: 'spectator', slot: null, name: guest.name };
      sendJson(guest.ws, { type: 'joined', code: room.code, role: 'spectator', slot: null });
      room.players.p2 = null;
    }
    room.aiOpponent = false;
    seatNextViewer(room);
  }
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
  room.engine = new FightingEngine(p1Id, p2Id, { dialogue: pickDialogue(p1Id, p2Id) });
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
    room.timer = room.engine.phase === MatchPhase.MATCH_OVER
      ? null
      : setTimeout(loop, Math.max(1, Math.ceil(nextTick - performance.now())));
  };
  room.timer = setTimeout(loop, Math.ceil(TICK_MS));
}

function detachClient(ws) {
  const meta = ws._gymoMeta;
  if (!meta) return;
  const room = rooms.get(meta.code);
  if (!room) return;
  if (meta.role === 'spectator') {
    room.spectators.delete(ws);
    room.queue.delete(ws);
  } else if (meta.slot && room.players[meta.slot]?.ws === ws) {
    room.players[meta.slot] = null;
    const wasPlaying = room.inMatch;
    stopRoomLoop(room);
    if (room.players.p1) room.players.p1.ready = false;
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
    seatNextViewer(room);
  }
  ws._gymoMeta = null;
  if (!room.players.p1 && !room.players.p2 && room.spectators.size === 0) {
    stopRoomLoop(room);
    rooms.delete(room.code);
  } else {
    publishLobby(room);
  }
}

wss.on('connection', (ws) => {
  ws._gymoMeta = null;
  // Cô lập kết nối bị lỗi để những phòng còn lại tiếp tục chơi.
  ws.on('error', () => ws.terminate());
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
      };
      rooms.set(code, room);
      if (role === 'spectator') {
        room.spectators.add(ws);
        ws._gymoMeta = { code, role: 'spectator', slot: null, name: (msg.name?.trim() || 'Khán giả').slice(0, 20) };
        sendJson(ws, { type: 'joined', code, role: 'spectator', slot: null });
      } else {
        room.players.p1 = { ws, name: (msg.name || 'Người chơi 1').slice(0, 20), fighterId: getFighterConfig(msg.fighterId || 'dat').id, ready: false };
        ws._gymoMeta = { code, role: 'player', slot: 'p1' };
        sendJson(ws, { type: 'joined', code, role: 'player', slot: 'p1' });
      }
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
        room.spectators.add(ws);
        ws._gymoMeta = { code, role: 'spectator', slot: null, name: (msg.name?.trim() || 'Khán giả').slice(0, 20) };
        sendJson(ws, { type: 'joined', code, role: 'spectator', slot: null });
      } else if (!room.players.p1) {
        room.players.p1 = { ws, name: (msg.name || 'Người chơi 1').slice(0, 20), fighterId: getFighterConfig(msg.fighterId || 'dat').id, ready: false };
        ws._gymoMeta = { code, role: 'player', slot: 'p1' };
        sendJson(ws, { type: 'joined', code, role: 'player', slot: 'p1' });
      } else if (!room.players.p2 && !room.aiOpponent) {
        room.players.p2 = { ws, name: (msg.name || 'Người chơi 2').slice(0, 20), fighterId: getFighterConfig(msg.fighterId || 'hoang').id, ready: false };
        ws._gymoMeta = { code, role: 'player', slot: 'p2' };
        sendJson(ws, { type: 'joined', code, role: 'player', slot: 'p2' });
      } else {
        room.spectators.add(ws);
        ws._gymoMeta = { code, role: 'spectator', slot: null, name: (msg.name?.trim() || 'Khán giả').slice(0, 20) };
        sendJson(ws, { type: 'joined', code, role: 'spectator', slot: null, autoSpectator: true });
      }
      publishLobby(room);
      if (room.inMatch && room.engine) {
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
      return;
    }

    if (msg.type === 'leave_room') { detachClient(ws); return; }
    const meta = ws._gymoMeta;
    if (!meta) return;
    const room = rooms.get(meta.code);
    if (!room) return;

    if (msg.type === 'join_queue' && meta.role === 'spectator') {
      room.queue.add(ws);
      seatNextViewer(room);
      publishLobby(room);
    } else if (msg.type === 'leave_queue' && meta.role === 'spectator') {
      room.queue.delete(ws);
      publishLobby(room);
    } else if (msg.type === 'select_fighter' && meta.role === 'player' && !room.inMatch && room.players[meta.slot]) {
      room.players[meta.slot].fighterId = getFighterConfig(msg.fighterId).id;
      publishLobby(room);
    } else if (msg.type === 'toggle_ai_opponent' && meta.slot === 'p1' && !room.inMatch) {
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
      publishLobby(room);
    } else if (msg.type === 'start_match' && meta.role === 'player' && !room.inMatch) {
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
        if (meta.slot === 'p1') returnToLobby(room);
      } else startRoomMatch(room);
    } else if (msg.type === 'back_to_lobby' && meta.role === 'player' &&
        (!room.inMatch || room.engine?.phase === MatchPhase.MATCH_OVER)) {
      if (!room.queue.size || meta.slot === 'p1') returnToLobby(room);
    }
  });
  ws.on('close', () => detachClient(ws));
});

server.listen(PORT, HOST, () => {
  console.log(`\n🥊 GYMO FIGHTER (SSD v2.0) đang chạy!`);
  console.log(`   Local : http://localhost:${PORT}`);
  for (const url of getLanUrls()) console.log(`   LAN   : ${url}`);
  console.log('');
});
