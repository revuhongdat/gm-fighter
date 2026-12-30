import { CPU_LEVELS, DEFAULT_CPU_LEVEL, DT, MatchPhase, isCpuLevel } from '/shared/constants.js?v=art2';
import { blendFrames, NetworkFrames } from './motion.js?v=art2';
import { pickDialogue } from '/shared/dialogue.js?v=art2';
import { FightingEngine, computeAIInput } from '/shared/engine.js?v=pixelfx3';
import { FIGHTER_LIST, getFighterConfig } from '/shared/fighters.js?v=art2';
import { RANDOM_STAGE, STAGES, isStageChoice, pickStage } from '/shared/stages.js?v=art2';
import { SoundEngine } from './audio.js?v=art2';
import { NetworkClient } from './network.js?v=art2';
import { GameRenderer } from './renderer.js?v=pixelfx3';
import { cupCardFileName, drawCupCard } from './cup-card.js?v=art2';
import { matchTag, pauseLines, resultLine, stillIn } from './cup-text.js?v=art2';
import { renderCup, renderCupClock } from './cup-view.js?v=art2';
import { cardFileName, drawResultCard } from './result-card.js?v=art2';
import { TouchControls, touchLayout } from './touch.js?v=art2';

const sound = new SoundEngine();
const canvas = document.getElementById('game-canvas');
const renderer = new GameRenderer(canvas);

// Nhớ mức CPU giữa các lần mở game. Trình duyệt chặn lưu trữ thì dùng mức mặc định.
function loadCpuLevel() {
  try {
    const saved = localStorage.getItem('gymo-cpu-level');
    return isCpuLevel(saved) ? saved : DEFAULT_CPU_LEVEL;
  } catch { return DEFAULT_CPU_LEVEL; }
}

function loadStageChoice() {
  try {
    const saved = localStorage.getItem('gymo-stage');
    return isStageChoice(saved) ? saved : RANDOM_STAGE;
  } catch { return RANDOM_STAGE; }
}

const appState = {
  mode: 'ai',
  roomCode: null,
  mySlot: null,
  myName: '',
  p1Pick: 'dat',
  p2Pick: 'hoang',
  pickTurn: 'p1',
  ready: false,
  hostName: '',
  openSlots: 0,
  queueCount: 0,
  queuePosition: 0,
  aiInRoom: false,
  spectatorCount: 0,
  roomPlayers: { p1: null, p2: null },
  localEngine: null,
  netFrames: new NetworkFrames(),
  netNames: { p1: 'P1', p2: 'P2' },
  rafId: null,
  lastTime: 0,
  accumulator: 0,
  lastSentInputJson: '',
  paused: false,
  showedResult: false,
  result: null,
  cpuChosen: false,
  cpuLevel: loadCpuLevel(),
  roomCpuLevel: DEFAULT_CPU_LEVEL,
  stageChoice: loadStageChoice(),
  roomStageChoice: RANDOM_STAGE,
  lastStage: null,
  arena: {}, // Đếm ngược giữa hai trận: { step, endsAt, next, waiting }
  cup: null, // Giải đấu của phòng, xem cup-text.js
  cupSeat: null, // Chỗ của mình trong giải: { code, id, key, name }
  broken: null,
  missedTurn: false,
  answeredCall: false, // P2 đã chọn tướng hoặc sẵn sàng nên không bị mất lượt
};

const pressedKeys = new Set();
const tappedKeys = new Set();
const active = (code) => pressedKeys.has(code) || tappedKeys.has(code);
const touch = new TouchControls(document.getElementById('touch-controls'), sendInput);

// Xoá cả các lần chạm chưa được mô phỏng khi tạm dừng, đổi màn hình hoặc mất focus.
function clearInputs() {
  pressedKeys.clear();
  tappedKeys.clear();
  touch.reset();
  sendInput();
}

function readP1Input() {
  return touch.merge({
    left: active('KeyA'),
    right: active('KeyD'),
    up: active('KeyW'),
    down: active('KeyS'),
    punch: active('KeyJ') || active('KeyU'),
    kick: active('KeyK'),
    guard: active('KeyL'),
  }, 0);
}

function readP2Input() {
  return touch.merge({
    left: active('ArrowLeft'),
    right: active('ArrowRight'),
    up: active('ArrowUp'),
    down: active('ArrowDown'),
    punch: active('Digit1') || active('Numpad1') || active('Digit4') || active('Numpad4'),
    kick: active('Digit2') || active('Numpad2'),
    guard: active('Digit3') || active('Numpad3'),
  }, 1);
}

function readSinglePlayerInput() {
  const p1 = readP1Input();
  return {
    ...p1,
    left: p1.left || active('ArrowLeft'),
    right: p1.right || active('ArrowRight'),
    up: p1.up || active('ArrowUp'),
    down: p1.down || active('ArrowDown'),
  };
}

const screens = {
  title: document.getElementById('screen-title'),
  select: document.getElementById('screen-select'),
  match: document.getElementById('screen-match'),
};

function showScreen(name) {
  if (name !== 'match' && screens.match.classList.contains('active')) clearInputs();
  Object.entries(screens).forEach(([key, el]) => el.classList.toggle('active', key === name));
}

function showError(targetId, message) {
  const el = document.getElementById(targetId);
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 3500);
}

let lastHeard = 0;
const net = new NetworkClient((msg) => {
  lastHeard = performance.now();
  if (returning && ['error', 'cup_lost', 'joined'].includes(msg.type)) stopReturning();
  if (msg.type === 'cup_lost' || (msg.type === 'error' && appState.cup)) {
    appState.cupSeat ??= loadCupSeat();
    if (msg.cup) keepCupCard(msg.cup);
    const { result } = appState;
    forgetCupSeat();
    leaveToTitle();
    appState.result = result; // Mất phòng nhưng ảnh vẫn lưu được
    offerResultCard();
    showError('title-error', 'Giải đấu này đã kết thúc hoặc không còn phòng.');
    return;
  }
  if (msg.type === 'error') {
    showError(screens.title.classList.contains('active') ? 'title-error' : 'select-error', msg.message);
    return;
  }
  if (msg.type === 'joined') {
    appState.roomCode = msg.code;
    appState.mySlot = msg.slot;
    appState.ready = false;
    appState.queuePosition = 0;
    appState.missedTurn = Boolean(msg.missedTurn);
    appState.answeredCall = false;
    appState.arena = {};
    appState.netFrames = new NetworkFrames(3);
    stopRenderLoop();
    appState.mode = msg.role === 'spectator' ? 'spectator' : 'online';
    if (appState.mode === 'spectator') enterMatchScreen(true);
    else { showScreen('select'); renderSelectScreen(); }
    offerResultCard();
    return;
  }
  if (msg.type === 'room_update') {
    if (msg.code !== appState.roomCode) return;
    appState.spectatorCount = msg.spectatorCount || 0;
    appState.hostName = msg.hostName || '';
    appState.openSlots = msg.openSlots || 0;
    appState.queueCount = msg.queueCount || 0;
    appState.aiInRoom = Boolean(msg.aiOpponent);
    appState.roomCpuLevel = msg.aiLevel;
    appState.roomStageChoice = msg.stage;
    appState.roomPlayers = msg.players;
    appState.arena = { ...msg.arena, endsAt: performance.now() + 1000 * (msg.arena?.secondsLeft || 0) };
    const endsAt = ({ secondsLeft: left }) => performance.now() + 1000 * left;
    const cupEnded = appState.cup && !msg.cup;
    // Giải mới thì bỏ ảnh của giải trước.
    if (msg.cup?.step === 'signup' && !appState.cup) forgetResult();
    appState.cup = msg.cup && {
      ...msg.cup, endsAt: endsAt(msg.cup), paused: msg.cup.paused?.map((p) => ({ ...p, endsAt: endsAt(p) })),
    };
    if (!appState.cup && appState.cupSeat) forgetCupSeat();
    if (cupEnded && appState.result?.cup) offerResultCard();
    appState.broken = msg.broken || null;
    appState.ready = Boolean(msg.players[appState.mySlot]?.ready);
    if (msg.players.p1) appState.p1Pick = msg.players.p1.fighterId;
    if (msg.players.p2) appState.p2Pick = msg.players.p2.fighterId;
    updateRoomBadges();
    if (!msg.inMatch && screens.match.classList.contains('active') &&
        document.getElementById('disconnect-panel').classList.contains('hidden')) {
      if (appState.mode === 'online') { stopRenderLoop(); showScreen('select'); offerResultCard(); }
      else {
        appState.netFrames = new NetworkFrames(3);
        document.getElementById('match-over-panel').classList.add('hidden');
      }
    }
    if (screens.select.classList.contains('active')) renderSelectScreen();
    if (appState.showedResult) updateResultActions();
    renderArena();
    return;
  }
  if (msg.type === 'cup_seat') {
    appState.cupSeat = { code: msg.code, id: msg.id, key: msg.key, name: msg.name };
    saveCupSeat();
    reportPresence();
    return;
  }
  // Chỗ này vừa được mở ở máy khác.
  if (msg.type === 'cup_moved') {
    appState.cupSeat = null;
    return;
  }
  if (msg.type === 'queue_status') {
    appState.queuePosition = msg.position;
    if (msg.position) appState.missedTurn = false;
    updateRoomBadges();
    renderArena();
    return;
  }
  if (msg.type === 'match_started') {
    forgetResult();
    appState.netNames = { p1: msg.p1Name || 'P1', p2: msg.p2Name || 'P2' };
    appState.spectatorCount = msg.spectatorCount || 0;
    appState.netFrames = new NetworkFrames(appState.mode === 'spectator' ? 3 : 1.5);
    renderer.loadAssets([msg.p1FighterId, msg.p2FighterId], msg.stage);
    document.getElementById('match-over-panel').classList.add('hidden');
    document.getElementById('disconnect-panel').classList.add('hidden');
    appState.arena.step = null;
    appState.broken = null;
    enterMatchScreen(appState.mode === 'spectator');
    renderArena();
    return;
  }
  if (msg.type === 'game_state') {
    if (!appState.roomCode || !screens.match.classList.contains('active')) return;
    appState.netFrames.push(msg.state, performance.now());
    if (msg.spectatorCount != null && msg.spectatorCount !== appState.spectatorCount) {
      appState.spectatorCount = msg.spectatorCount;
      updateRoomBadges();
    }
    for (const ev of msg.events || []) sound.handleEvent(ev);
    return;
  }
  if (msg.type === 'opponent_left') {
    clearInputs();
    touch.root.inert = true;
    document.getElementById('btn-disconnect-save').classList.toggle('hidden', !appState.result);
    document.getElementById('disconnect-panel').classList.remove('hidden');
  }
}, returnToCup);

// ---- Giải đấu: giữ chỗ và tự vào lại ----

const SEAT_KEY = 'gymo-cup-seat';
const RETURN_DELAYS = [0, 1000, 2000, 4000, 5000]; // Từ lần thứ năm thì mỗi 5 giây
let returning = null; // { tries, timer } khi đang tìm cách vào lại

function saveCupSeat() {
  try { localStorage.setItem(SEAT_KEY, JSON.stringify(appState.cupSeat)); } catch { /* Tải lại trang thì mất chỗ. */ }
}

function loadCupSeat() {
  try { return JSON.parse(localStorage.getItem(SEAT_KEY)); } catch { return null; }
}

function forgetCupSeat() {
  // Không xoá nhầm chỗ mà một thẻ khác của trình duyệt đang giữ.
  if (loadCupSeat()?.key === appState.cupSeat?.key) {
    try { localStorage.removeItem(SEAT_KEY); } catch { /* Không có gì để xoá. */ }
  }
  appState.cupSeat = null;
}

function reportPresence() {
  if (appState.cupSeat) net.send({ type: 'presence', hidden: document.hidden });
}

function stopReturning() {
  clearTimeout(returning?.timer);
  returning = null;
  document.getElementById('reconnecting').classList.add('hidden');
}

// Chỉ tự nối lại khi phòng đang có giải. TV và khán giả không có chỗ nên vào lại như người xem.
function returnToCup() {
  if (!appState.cup || !appState.roomCode) return;
  clearInputs();
  document.getElementById('reconnecting').classList.remove('hidden');
  returning = { tries: 0, timer: null };
  tryReturn();
}

function tryReturn() {
  if (!returning) return;
  clearTimeout(returning.timer);
  const delay = RETURN_DELAYS[Math.min(returning.tries, RETURN_DELAYS.length - 1)];
  returning.tries += 1;
  returning.timer = setTimeout(async () => {
    try {
      await net.connect();
      if (!returning) return;
      const { cupSeat, roomCode, myName } = appState;
      net.send(cupSeat
        ? { type: 'cup_rejoin', code: cupSeat.code, key: cupSeat.key }
        : { type: 'join_room', code: roomCode, role: 'spectator', name: myName });
    } catch { tryReturn(); }
  }, delay);
}

function returnNow() {
  if (!returning) return;
  returning.tries = 0;
  tryReturn();
}
// Máy vừa thức dậy hoặc đổi mạng: kết nối cũ có thể đã chết mà trình duyệt chưa biết.
// Máy chủ luôn trả lời presence, nên im lặng nghĩa là phải nối lại.
function checkAlive() {
  if (returning) { returnNow(); return; }
  if (!appState.cupSeat) return;
  const asked = performance.now();
  reportPresence();
  setTimeout(() => {
    if (lastHeard >= asked || returning || document.hidden || !appState.cupSeat) return;
    net.disconnect();
    returnToCup();
  }, 2500);
}
window.addEventListener('online', checkAlive);

async function offerCupReturn() {
  const button = document.getElementById('btn-cup-return');
  const seat = loadCupSeat();
  button.classList.add('hidden');
  if (!seat?.code || !seat.key) return;
  try {
    const res = await fetch(`/api/cups/${encodeURIComponent(seat.code)}`, { cache: 'no-store' });
    const { running } = await res.json();
    if (!running) { localStorage.removeItem(SEAT_KEY); return; }
  } catch { return; }
  button.textContent = `🏆 VÀO LẠI GIẢI · ${seat.name} · ${seat.code}`;
  button.classList.remove('hidden');
}

document.getElementById('btn-cup-return').addEventListener('click', async () => {
  sound.unlock();
  const seat = loadCupSeat();
  if (!seat) return;
  appState.myName = seat.name;
  try {
    await net.connect();
    net.send({ type: 'cup_rejoin', code: seat.code, key: seat.key });
  } catch {
    showError('title-error', 'Không kết nối được server WebSocket!');
  }
});

function updateRoomBadges() {
  const lobbyBadge = document.getElementById('lobby-room-badge');
  const tvBadge = document.getElementById('tv-live-badge');
  const showRoom = Boolean(appState.roomCode);
  lobbyBadge.classList.toggle('hidden', !showRoom);
  document.getElementById('btn-copy-room').classList.toggle('hidden', !showRoom);
  if (showRoom) {
    document.getElementById('lobby-room-code').textContent = appState.roomCode;
    document.getElementById('lobby-room-summary').textContent =
      [appState.hostName, `${appState.openSlots} chỗ trống`, appState.queueCount ? `${appState.queueCount} chờ` : '']
        .filter(Boolean).join(' · ');
    document.getElementById('lobby-spec-count').textContent = appState.spectatorCount;
    document.getElementById('tv-room-code').textContent = `PHÒNG ${appState.roomCode}`;
    document.getElementById('tv-spec-count').textContent = appState.spectatorCount;
  }
  const queueButton = document.getElementById('btn-tv-queue');
  queueButton.classList.toggle('hidden', appState.mode !== 'spectator' || Boolean(appState.cup));
  queueButton.textContent = appState.queuePosition
    ? `Rời hàng (#${appState.queuePosition})`
    : 'Vào hàng chờ';
  tvBadge.classList.toggle('hidden', !(appState.mode === 'spectator' || (appState.mode === 'online' && screens.match.classList.contains('active'))));
}

const secondsUntil = (time) => Math.max(0, Math.ceil((time - performance.now()) / 1000));
const secondsLeft = () => secondsUntil((appState.cup || appState.arena).endsAt);

function setLine(id, text) {
  const el = document.getElementById(id);
  el.textContent = text;
  el.classList.toggle('hidden', !text);
}

function streakLabel(slot) {
  const streak = (!appState.localEngine && appState.roomPlayers[slot]?.streak) || 0;
  return streak >= 2 ? ` 🔥 ${streak}` : '';
}
// Tên trên thanh máu. Danh hiệu và ảnh kết quả vẫn dùng tên gốc.
const hudNames = () => ({
  p1: appState.netNames.p1 + streakLabel('p1'),
  p2: appState.netNames.p2 + streakLabel('p2'),
});

let arenaClock = null;

// Mọi chữ phụ thuộc sàn đấu. Tự gọi lại để đếm lùi khi đang nghỉ giữa hai trận.
function renderArena() {
  const { step, next = [], waiting = 0 } = appState.arena;
  const { broken } = appState;
  const watching = appState.mode === 'spectator';
  clearTimeout(arenaClock);
  if (step || appState.cup) arenaClock = setTimeout(renderArena, 250);

  setLine('match-broken', broken ? `${broken.by} chặn chuỗi ${broken.count} trận của ${broken.from}` : '');
  const cupStep = appState.cup?.step;
  setLine('match-next', cupStep === 'result' ? resultLine(appState.cup, secondsLeft())
    : step === 'result' ? `Trận kế tiếp sau ${secondsLeft()}` : '');
  if ((step === 'break' || cupStep === 'call') && !watching) renderBreakHint();

  const missed = watching && appState.missedTurn;
  const upNext = next.length ? `Kế tiếp: ${next[0]}` : '';
  const myTurn = appState.queuePosition === 1 ? 'Sắp tới lượt bạn' : '';
  renderCupPause();
  setLine('tv-next', watching ? (cupStep === 'fight' ? matchTag(appState.cup) : missed ? 'Bạn đã lỡ lượt' : myTurn || upNext) : '');
  renderCupPanel();

  const { p1, p2 } = appState.roomPlayers;
  const intro = watching && step === 'break' && Boolean(p1 && p2);
  document.getElementById('next-match-panel').classList.toggle('hidden', !intro);
  if (!intro) return;
  setLine('next-title', `TRẬN KẾ TIẾP · ${secondsLeft()}`);
  for (const [slot, player] of [['p1', p1], ['p2', p2]]) {
    const portrait = document.getElementById(`next-${slot}-portrait`);
    const { assets } = getFighterConfig(player.fighterId);
    if (portrait.getAttribute('src') !== assets.portrait) portrait.src = assets.portrait;
    setLine(`next-${slot}-name`, player.name);
    setLine(`next-${slot}-streak`, streakLabel(slot));
    setLine(`next-${slot}-ready`, player.ready ? 'ĐÃ SẴN SÀNG' : 'ĐANG CHỌN…');
  }
  const others = waiting > next.length ? [`+${waiting - next.length} người`] : [];
  setLine('next-queue', next.length ? `Sau đó: ${[...next, ...others].join(' · ')}` : '');
  setLine('next-missed', missed ? 'Bạn đã lỡ lượt. Bấm Vào hàng chờ để xếp lại.' : myTurn);
  setLine('next-code', `Vào phòng bằng mã ${appState.roomCode}`);
}

const cupOnScreen = () => Boolean(appState.cup) && appState.mode === 'spectator' &&
  ['signup', 'call', 'champion'].includes(appState.cup.step);

let drawnCup = null;

// Giữ lại để lưu được cả sau khi phòng đã trở về như thường. TV không có chỗ và không phải máy cảm ứng nên không có nút.
function keepCupCard(cup) {
  const person = appState.cupSeat || screens.match.classList.contains('touch-ui');
  if (cup.step !== 'champion' || cup.championId === null || !person || appState.result?.cup) return;
  const portrait = new Image();
  portrait.src = getFighterConfig(cup.entrants.find((e) => e.id === cup.championId).fighterId).assets.portrait;
  appState.result = { cup, portrait };
  document.getElementById('card-toast').classList.add('hidden');
}

function renderCupPause() {
  const { cup } = appState;
  const paused = cup?.step === 'paused' && screens.match.classList.contains('active');
  const panel = document.getElementById('cup-pause');
  const changed = paused === panel.classList.contains('hidden');
  if (changed) {
    panel.classList.toggle('hidden', !paused);
    touch.root.inert = appState.showedResult;
    if (paused) clearInputs();
    appState.lastSentInputJson = ''; // Máy chủ đã xoá phím, nên phím nào còn giữ phải gửi lại
  }
  if (!paused) {
    if (changed) sendInput();
    return;
  }
  // Đếm ngược thì cho đặt ngón tay sẵn, máy chủ chưa nhận phím.
  touch.root.inert = cup.paused.length > 0;
  const lines = pauseLines(cup, secondsLeft(), ({ endsAt }) => secondsUntil(endsAt));
  panel.replaceChildren(...lines.map((text) => {
    const line = document.createElement('div');
    line.textContent = text;
    return line;
  }));
}

// Sơ đồ chỉ dựng lại khi có tin mới, đồng hồ thì chạy mỗi nhịp.
function renderCupPanel() {
  const { cup } = appState;
  screens.match.classList.toggle('cup-on', Boolean(cup));
  document.getElementById('cup-panel').classList.toggle('hidden', !cupOnScreen());
  // Hai nút này phải bấm được ở mọi bước, cả khi đang chọn tướng hay đang đánh.
  const myId = appState.cupSeat?.id;
  const exits = {
    withdraw: Boolean(cup) && stillIn(cup, myId),
    cancel: Boolean(cup) && cup.step !== 'champion' && cup.organizerId === myId,
  };
  for (const button of document.querySelectorAll('[data-cup-exit]')) {
    button.classList.toggle('hidden', !exits[button.dataset.cupExit]);
  }
  if (!cupOnScreen()) return;
  if (drawnCup !== cup) {
    keepCupCard(cup);
    renderCup(cup, { myId, roomCode: appState.roomCode, canSave: Boolean(appState.result?.cup) });
  }
  drawnCup = cup;
  renderCupClock(cup, appState.roomPlayers, secondsLeft());
}

function renderBreakHint() {
  // Trong giải thì cả hai phải nhận lượt, ở sàn đấu chỉ người mới lên.
  const mustAnswer = (appState.cup || appState.mySlot === 'p2') && !appState.answeredCall;
  const hint = document.getElementById('select-hint');
  hint.classList.add('counting');
  hint.classList.toggle('urgent', mustAnswer);
  hint.textContent = mustAnswer
    ? `Chọn tướng hoặc bấm SẴN SÀNG để nhận lượt · ${secondsLeft()}`
    : `${appState.cup && !appState.ready ? 'Bấm SẴN SÀNG để đánh ngay ·' : 'Trận bắt đầu sau'} ${secondsLeft()}`;
}

const currentStageChoice = () =>
  (appState.mode === 'online' ? appState.roomStageChoice : appState.stageChoice);

function renderSelectScreen() {
  const grid = document.getElementById('roster-grid');
  grid.innerHTML = '';

  FIGHTER_LIST.forEach((f) => {
    const isP1 = appState.p1Pick === f.id;
    const isP2 = appState.p2Pick === f.id;
    const card = document.createElement('button');
    card.type = 'button';
    card.dataset.fighter = f.id;
    card.className = 'roster-card';
    if (isP1 && isP2) card.classList.add('picked-both');
    else if (isP1) card.classList.add('picked-p1');
    else if (isP2) card.classList.add('picked-p2');

    card.innerHTML = `
      <div class="pick-badges">
        <span>${isP1 ? '<span class="pick-badge p1">P1</span>' : ''}</span>
        <span>${isP2 ? '<span class="pick-badge p2">P2</span>' : ''}</span>
      </div>
      <img src="${f.assets.portrait}" alt="${f.name}" />
      <div class="roster-info">
        <strong>${f.name}</strong>
        <small>${f.role}</small>
      </div>
    `;

    card.addEventListener('click', () => {
      sound.unlock();
      sound.officeClick();
      if (appState.mode === 'online') {
        appState.answeredCall = true;
        net.send({ type: 'select_fighter', fighterId: f.id });
      } else if (appState.mode === 'ai') {
        appState.p1Pick = f.id;
        if (!appState.cpuChosen && appState.p2Pick === f.id) {
          const next = (FIGHTER_LIST.indexOf(f) + 1) % FIGHTER_LIST.length;
          appState.p2Pick = FIGHTER_LIST[next].id;
        }
      } else {
        if (appState.pickTurn === 'p1') { appState.p1Pick = f.id; appState.pickTurn = 'p2'; }
        else { appState.p2Pick = f.id; appState.pickTurn = 'p1'; }
      }
      renderSelectScreen();
    });
    grid.appendChild(card);
  });

  renderSlotCard('p1', appState.p1Pick);
  renderSlotCard('p2', appState.p2Pick);

  const isOnline = appState.mode === 'online';
  const chooseCPU = appState.mode === 'ai' || (isOnline && appState.mySlot === 'p1' && appState.aiInRoom);
  document.getElementById('cpu-chooser').classList.toggle('hidden', !chooseCPU);
  document.getElementById('cpu-name').textContent = getFighterConfig(appState.p2Pick).name;
  const cpuLevel = isOnline ? appState.roomCpuLevel : appState.cpuLevel;
  for (const btn of document.querySelectorAll('[data-cpu-level]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.cpuLevel === cpuLevel));
  }
  const stageButton = document.getElementById('btn-stage');
  const stage = STAGES.find((s) => s.id === currentStageChoice());
  document.getElementById('stage-name').textContent = stage ? stage.name : 'Ngẫu nhiên';
  const inCup = isOnline && Boolean(appState.cup);
  stageButton.classList.toggle('hidden', STAGES.length < 2 || inCup);
  stageButton.disabled = isOnline && appState.mySlot !== 'p1';
  const hint = document.getElementById('select-hint');
  const inBreak = isOnline && (appState.arena.step === 'break' || inCup);
  document.getElementById('btn-open-cup').classList.toggle('hidden', !isOnline || appState.mySlot !== 'p1' || inCup);
  hint.classList.remove('counting', 'urgent');
  document.getElementById('btn-ready').classList.toggle('hidden', !isOnline);
  document.getElementById('ai-room-toggle-wrap').classList.toggle('hidden', !(isOnline && appState.mySlot === 'p1' && !inBreak));
  document.getElementById('chk-room-ai').checked = appState.aiInRoom;

  const btnStart = document.getElementById('btn-start-match');
  if (isOnline) {
    hint.innerHTML = `Bạn ở vị trí <b>${appState.mySlot?.toUpperCase() || 'KHÁN GIẢ'}</b> — mã phòng <b>${appState.roomCode}</b>`;
    document.getElementById('btn-ready').textContent = appState.ready ? 'HUỶ SẴN SÀNG' : 'SẴN SÀNG ✔';
    btnStart.classList.toggle('hidden', appState.mySlot !== 'p1' || inBreak);
    if (inBreak) renderBreakHint();
  } else if (appState.mode === 'ai') {
    hint.innerHTML = 'Chọn tướng của bạn · dùng <b>‹ ›</b> để đổi đối thủ CPU';
    btnStart.classList.remove('hidden');
  } else {
    hint.innerHTML = `Local 1v1 — lượt chọn tiếp theo: <b>${appState.pickTurn.toUpperCase()}</b>`;
    btnStart.classList.remove('hidden');
  }
  updateRoomBadges();
}

function renderSlotCard(slot, fighterId) {
  const f = getFighterConfig(fighterId);
  const preview = document.getElementById(`${slot}-selected-preview`);
  const moves = document.getElementById(`${slot}-move-list`);
  const nameEl = document.getElementById(`${slot}-name-label`);
  const statusEl = document.getElementById(`${slot}-status-badge`);

  if (appState.mode === 'online') {
    const info = appState.roomPlayers[slot];
    nameEl.textContent = info ? `· ${info.name}` : '· Đang chờ...';
    statusEl.classList.remove('hidden');
    statusEl.textContent = info?.ready ? (info.isAI ? 'CPU SẴN SÀNG' : 'ĐÃ SẴN SÀNG ✔') : (info ? 'CHƯA SẴN SÀNG' : 'TRỐNG');
    statusEl.classList.toggle('ready', Boolean(info?.ready));
  } else {
    nameEl.textContent = slot === 'p2' && appState.mode === 'ai' ? '· CPU' : '';
    statusEl.classList.add('hidden');
  }

  preview.innerHTML = `
    <img src="${f.assets.portrait}" alt="${f.name}" />
    <h3>${f.name}</h3>
    <span class="role-tag">${f.playstyle || f.role}</span>
  `;

  const skillDetails = (move, fallback = '') => move.counter
    ? `<span class="counter-tip">${move.rageCost} Nộ · ${move.counter}</span>`
    : `<span>${fallback}${move.rageCost} Nộ</span>`;

  if (touchLayout.matches) {
    moves.innerHTML = `
      <div class="move-item"><strong>Đấm / Đá</strong><span>Chạm liên tiếp để nối đòn</span></div>
      <div class="move-item"><strong>↓ + Đấm / Đá</strong><span>Đấm thấp hoặc quét chân</span></div>
      <div class="move-item"><strong>Nộ tăng khi trúng đòn hoặc đánh trúng</strong></div>
      <div class="move-item"><strong>[1] ${f.moves.special1.name}</strong>${skillDetails(f.moves.special1)}</div>
      <div class="move-item"><strong>[2] ${f.moves.special2.name}</strong>${skillDetails(f.moves.special2)}</div>
    `;
    return;
  }
  const isP2Local = slot === 'p2' && appState.mode === 'local';
  const jKey = isP2Local ? '1' : 'J';
  const kKey = isP2Local ? '2' : 'K';
  const downKey = isP2Local ? '↓' : 'S';
  const upKey = isP2Local ? '↑' : 'W';

  moves.innerHTML = `
    <div class="move-item"><strong>[${jKey} / ${kKey} / ${upKey}+${kKey}] Võ tay không</strong><span>Đấm 3 nhịp, Đá 2 nhịp, Nhảy phi cước & Đá xoay</span></div>
    <div class="move-item"><strong>[${downKey}+${jKey} / ${downKey}+${kKey}] Đánh dưới</strong><span>Đấm thấp & Quét trụ ngã sàn (phá đỡ đứng)</span></div>
    <div class="move-item"><strong>Nộ</strong><span>Chỉ tăng khi trúng đòn hoặc đánh trúng đối thủ</span></div>
    <div class="move-item"><strong>[↓→ + ${jKey}] Skill 1: ${f.moves.special1.name}</strong>${skillDetails(f.moves.special1, `Hoặc ←→+${jKey} · `)}</div>
    <div class="move-item"><strong>[↓→ + ${kKey}] Skill 2: ${f.moves.special2.name}</strong>${skillDetails(f.moves.special2, `Hoặc ←→+${kKey} · `)}</div>
  `;
}

function enterMatchScreen(isTvMode) {
  pressedKeys.clear();
  tappedKeys.clear();
  touch.setup(appState);
  touch.root.inert = false;
  appState.lastSentInputJson = '';
  appState.paused = false;
  appState.showedResult = false;
  document.getElementById('pause-panel').classList.add('hidden');
  document.getElementById('btn-pause').classList.toggle('hidden', !appState.localEngine);
  showScreen('match');
  screens.match.classList.toggle('tv-mode', isTvMode);
  document.getElementById('p2-controls-group').classList.toggle('hidden', appState.mode !== 'local');
  document.getElementById('match-over-panel').classList.add('hidden');
  document.getElementById('disconnect-panel').classList.add('hidden');
  updateRoomBadges();
  sound.startBgm();
  startRenderLoop();
}

function startLocalMatch() {
  forgetResult();
  appState.localEngine = new FightingEngine(appState.p1Pick, appState.p2Pick, {
    dialogue: pickDialogue(appState.p1Pick, appState.p2Pick),
  });
  appState.netNames = {
    p1: appState.myName || 'P1',
    p2: appState.mode === 'ai' ? `CPU · ${CPU_LEVELS[appState.cpuLevel].label}` : 'P2',
  };
  appState.lastStage = pickStage(appState.stageChoice, appState.lastStage);
  renderer.loadAssets([appState.p1Pick, appState.p2Pick], appState.lastStage);
  enterMatchScreen(false);
}

function syncMatchUI(state) {
  touch.update(state);
  if (appState.showedResult || state.phase !== MatchPhase.MATCH_OVER || !state.winnerSlot) return;
  appState.showedResult = true;
  clearInputs();
  touch.root.inert = true;
  document.getElementById('btn-pause').classList.add('hidden');
  const winner = state.fighters[state.winnerSlot];
  const cfg = getFighterConfig(winner.fighterId);
  document.getElementById('match-over-title').textContent = `${cfg.name.toUpperCase()} CHIẾN THẮNG!`;
  document.getElementById('match-over-quote').textContent = `"${cfg.quotes.win}"`;
  // Chụp lại cả ảnh sàn: trận kế tiếp có thể đổi sàn trong lúc ảnh kết quả đang được tạo.
  appState.result = state.awards && appState.mode !== 'spectator'
    ? { state, names: { ...appState.netNames }, images: { ...renderer.images } }
    : null;
  renderAwards(state, appState.netNames);
  updateResultActions();
  document.getElementById('match-over-panel').classList.remove('hidden');
  appState.missedTurn = false; // Chỉ nhắc tới hết trận kế tiếp
  renderArena();
}

// Đối thủ thoát hoặc về phòng chờ thì màn kết quả biến mất, nên vẫn mời lưu ảnh.
function offerResultCard() {
  document.getElementById('card-toast-text').textContent = appState.result?.cup ? 'Ảnh nhà vô địch' : 'Ảnh kết quả trận vừa rồi';
  document.getElementById('card-toast').classList.toggle('hidden', !appState.result);
}

function forgetResult() {
  appState.result = null;
  offerResultCard();
}

function renderAwards(state, names) {
  const list = document.getElementById('match-awards');
  list.classList.toggle('hidden', !state.awards); // Máy chủ bản cũ chưa gửi danh hiệu
  if (!state.awards) return;
  list.replaceChildren(...['p1', 'p2'].map((slot) => {
    const { label, detail } = state.awards[slot];
    const box = document.createElement('div');
    box.className = `match-award ${slot}`;
    box.classList.toggle('winner', slot === state.winnerSlot);
    const fighter = getFighterConfig(state.fighters[slot].fighterId).name;
    for (const [className, text] of [['who', `${fighter} · ${names[slot]}`], ['label', label], ['detail', detail]]) {
      const line = document.createElement('div');
      line.className = `match-award-${className}`;
      line.textContent = text;
      box.append(line);
    }
    return box;
  }));
}

async function saveResultCard({ currentTarget: button }) {
  const { result } = appState;
  if (!result || button.disabled) return;
  button.disabled = true;
  try {
    // Trình duyệt chỉ tải bộ chữ tiếng Việt khi cần, nên phải gọi trước khi vẽ. Mất mạng hoặc quá chậm thì dùng phông có sẵn.
    const fonts = Promise.all(['700 40px "Chakra Petch"', '700 40px Silkscreen']
      .map((font) => document.fonts.load(font, 'GYMO 0123 Đấu trường ễộ'))).catch(() => {});
    await Promise.race([fonts, new Promise((resolve) => { setTimeout(resolve, 3000); })]);
    const card = document.createElement('canvas');
    if (result.cup) {
      // Ảnh tướng hỏng thì vẫn lưu được phần chữ.
      const portrait = await result.portrait.decode().then(() => result.portrait, () => null);
      drawCupCard(card, { cup: result.cup, images: { portrait } });
    } else drawResultCard(card, result);
    const blob = await new Promise((resolve) => card.toBlob(resolve, 'image/png'));
    if (!blob) return;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = result.cup ? cupCardFileName(result.cup) : cardFileName(result.state);
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  } finally {
    button.disabled = false;
  }
}

function updateResultActions() {
  const isSpec = appState.mode === 'spectator' || Boolean(appState.cup);
  const hasQueue = appState.mode === 'online' && appState.queueCount > 0;
  const guestWaiting = hasQueue && appState.mySlot !== 'p1';
  const rematch = document.getElementById('btn-rematch');
  rematch.textContent = hasQueue ? 'TIẾP LUÔN' : 'ĐẤU LẠI';
  rematch.classList.toggle('hidden', isSpec || guestWaiting);
  document.getElementById('btn-back-lobby').classList.toggle('hidden', isSpec || hasQueue);
  document.getElementById('btn-save-card').classList.toggle('hidden', !appState.result);
}

function startRenderLoop() {
  if (appState.rafId) cancelAnimationFrame(appState.rafId);
  appState.lastTime = performance.now();
  appState.accumulator = 0;

  const engine = appState.localEngine;
  let current = engine?.getSnapshot();
  let previous = null;
  const loop = (now) => {
    const elapsed = Math.max(0, Math.min(0.1, (now - appState.lastTime) / 1000));
    appState.lastTime = now;
    const nowSec = now / 1000;
    if (appState.paused) { appState.rafId = null; return; }

    if (engine) {
      appState.accumulator += elapsed;
      while (appState.accumulator >= DT && current.phase !== MatchPhase.MATCH_OVER) {
        const inputs = appState.mode === 'ai'
          ? { p1: readSinglePlayerInput(), p2: computeAIInput(engine, 'p2', appState.cpuLevel) }
          : { p1: readP1Input(), p2: readP2Input() };
        const events = engine.step(inputs);
        tappedKeys.clear();
        for (const ev of events) sound.handleEvent(ev);
        previous = current;
        current = engine.getSnapshot();
        appState.accumulator -= DT;
      }
      renderer.render(blendFrames(previous, current, appState.accumulator / DT), hudNames(), nowSec);
      syncMatchUI(current);
    } else {
      const frame = appState.netFrames.sample(now);
      if (frame) {
        renderer.render(frame, hudNames(), nowSec);
        syncMatchUI(frame);
      } else {
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#090d16';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.font = '700 28px Chakra Petch, sans-serif';
        ctx.fillStyle = '#f5c542';
        ctx.textAlign = 'center';
        ctx.fillText(`Đang chờ trận đấu tại PHÒNG ${appState.roomCode || ''}...`, canvas.width / 2, canvas.height / 2);
      }
    }

    appState.rafId = requestAnimationFrame(loop);
  };
  appState.rafId = requestAnimationFrame(loop);
}

function stopRenderLoop() {
  if (appState.rafId) { cancelAnimationFrame(appState.rafId); appState.rafId = null; }
  sound.stopBgm();
}

function leaveToTitle() {
  stopReturning();
  if (appState.cupSeat) forgetCupSeat();
  forgetResult();
  stopRenderLoop();
  showScreen('title');
  net.send({ type: 'leave_room' });
  appState.roomCode = null;
  appState.mySlot = null;
  appState.localEngine = null;
  appState.netFrames = new NetworkFrames();
  appState.aiInRoom = false;
  appState.arena = {};
  appState.cup = null;
  appState.broken = null;
  appState.missedTurn = false;
  renderArena();
  screens.match.classList.remove('tv-mode');
  document.getElementById('tv-live-badge').classList.add('hidden');
  offerCupReturn();
}

// Nút thoát: người còn trong giải được hỏi lại.
function askToLeave() {
  if (appState.cup && stillIn(appState.cup, appState.cupSeat?.id) &&
      !window.confirm('Thoát là bỏ giải. Bạn chắc chứ?')) return;
  leaveToTitle();
}

function sendInput() {
  if (appState.mode !== 'online' || !appState.mySlot || !screens.match.classList.contains('active')) return;
  const input = readSinglePlayerInput();
  const json = JSON.stringify(input);
  if (json === appState.lastSentInputJson) return;
  appState.lastSentInputJson = json;
  net.send({ type: 'input', input });
}

function pauseLocal(paused) {
  if (!appState.localEngine || appState.showedResult || appState.paused === paused ||
      !screens.match.classList.contains('active')) return;
  clearInputs();
  appState.paused = paused;
  touch.root.inert = paused;
  document.getElementById('pause-panel').classList.toggle('hidden', !paused);
  if (paused) { stopRenderLoop(); document.getElementById('btn-resume').focus(); }
  else { sound.startBgm(); startRenderLoop(); }
}

window.addEventListener('keydown', (e) => {
  sound.unlock();
  if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || !screens.match.classList.contains('active')) return;
  if (e.code === 'KeyP' || e.code === 'Escape') { pauseLocal(!appState.paused); return; }
  if (e.code === 'KeyF') { document.getElementById('btn-fullscreen').click(); return; }
  if (appState.paused || appState.showedResult || appState.mode === 'spectator') return;
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (appState.localEngine && !pressedKeys.has(e.code)) tappedKeys.add(e.code);
  pressedKeys.add(e.code);
  sendInput();
});

window.addEventListener('keyup', (e) => {
  if (pressedKeys.delete(e.code)) sendInput();
});

function releaseInputs() {
  clearInputs();
  pauseLocal(true);
}
window.addEventListener('blur', releaseInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseInputs();
  else {
    if (appState.cup) appState.answeredCall = appState.ready; // Cả phòng cùng vắng thì máy chủ gọi lại từ đầu
    checkAlive();
    return;
  }
  reportPresence();
});
// Khi xoay máy, vị trí cũ của cần ảo không còn khớp với ngón tay.
matchMedia('(orientation: landscape)').addEventListener('change', () => touch.reset());
touchLayout.addEventListener('change', () => {
  if (screens.match.classList.contains('active')) touch.setup(appState);
  if (screens.select.classList.contains('active')) renderSelectScreen();
});

document.getElementById('btn-pause').addEventListener('click', () => pauseLocal(true));
document.getElementById('btn-resume').addEventListener('click', () => pauseLocal(false));
document.getElementById('btn-paused-menu').addEventListener('click', leaveToTitle);

for (const btn of document.querySelectorAll('[data-cpu-step]')) {
  btn.addEventListener('click', () => {
    const idx = FIGHTER_LIST.findIndex((f) => f.id === appState.p2Pick);
    const next = (idx + Number(btn.dataset.cpuStep) + FIGHTER_LIST.length) % FIGHTER_LIST.length;
    const fighterId = FIGHTER_LIST[next].id;
    if (appState.mode === 'online') net.send({ type: 'select_cpu', fighterId });
    else { appState.cpuChosen = true; appState.p2Pick = fighterId; renderSelectScreen(); }
  });
}

for (const [id, { label }] of Object.entries(CPU_LEVELS)) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'ghost-btn';
  btn.dataset.cpuLevel = id;
  btn.textContent = label;
  btn.addEventListener('click', () => {
    appState.cpuLevel = id;
    try { localStorage.setItem('gymo-cpu-level', id); } catch { /* Vẫn dùng được trong phiên này. */ }
    if (appState.mode === 'online') net.send({ type: 'select_cpu', level: id });
    else renderSelectScreen();
  });
  document.getElementById('cpu-levels').append(btn);
}

document.getElementById('btn-stage').addEventListener('click', () => {
  sound.unlock();
  sound.officeClick();
  const choices = [RANDOM_STAGE, ...STAGES.map((s) => s.id)];
  const stage = choices[(choices.indexOf(currentStageChoice()) + 1) % choices.length];
  if (appState.mode === 'online') { net.send({ type: 'select_stage', stage }); return; }
  appState.stageChoice = stage;
  try { localStorage.setItem('gymo-stage', stage); } catch { /* Vẫn dùng được trong phiên này. */ }
  renderSelectScreen();
});

document.getElementById('btn-mode-ai').addEventListener('click', () => {
  sound.unlock();
  appState.mode = 'ai';
  appState.cpuChosen = false;
  appState.roomCode = null;
  appState.p1Pick = 'dat';
  appState.p2Pick = 'hoang';
  showScreen('select');
  renderSelectScreen();
});

document.getElementById('btn-mode-local').addEventListener('click', () => {
  sound.unlock();
  appState.mode = 'local';
  appState.roomCode = null;
  appState.p1Pick = 'dat';
  appState.p2Pick = 'trieu';
  appState.pickTurn = 'p1';
  showScreen('select');
  renderSelectScreen();
});

document.getElementById('btn-mode-create-room').addEventListener('click', async () => {
  sound.unlock();
  appState.myName = document.getElementById('input-player-name').value.trim() || 'Người chơi 1';
  try {
    await net.connect();
    net.send({ type: 'create_room', role: 'player', name: appState.myName, fighterId: 'dat' });
  } catch {
    showError('title-error', 'Không kết nối được server WebSocket!');
  }
});

async function joinRoomByRole(role) {
  sound.unlock();
  const code = document.getElementById('input-room-code').value.trim().toUpperCase();
  if (!/^[A-Z0-9]{4}$/.test(code)) { showError('title-error', 'Nhập mã phòng gồm 4 ký tự!'); return; }
  appState.myName = document.getElementById('input-player-name').value.trim() || 'Đồng nghiệp';
  try {
    await net.connect();
    net.send({ type: 'join_room', code, role, name: appState.myName });
  } catch {
    showError('title-error', 'Không kết nối được server WebSocket!');
  }
}

const roomBrowser = document.getElementById('room-browser');
const roomInput = document.getElementById('input-room-code');
const invitedRoom = new URLSearchParams(window.location.search).get('room')?.trim().toUpperCase();
if (invitedRoom && /^[A-Z0-9]{4}$/.test(invitedRoom)) roomInput.value = invitedRoom;

async function refreshRooms() {
  const list = document.getElementById('room-list');
  list.textContent = 'Đang tải…';
  try {
    const res = await fetch('/api/rooms', { cache: 'no-store' });
    if (!res.ok) throw new Error('Không tải được danh sách phòng');
    const { rooms } = await res.json();
    list.textContent = rooms.length ? '' : 'Chưa có phòng nào đang chờ.';
    for (const { code, hostName, openSlots, readyCount } of rooms) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ghost-btn room-entry';
      const heading = document.createElement('strong');
      heading.textContent = `${code} · ${hostName}`;
      const info = document.createElement('span');
      info.textContent = `${openSlots} chỗ trống · ${readyCount}/2 sẵn sàng`;
      btn.append(heading, info);
      btn.setAttribute('aria-label', 'Vào phòng ' + code);
      btn.addEventListener('click', () => {
        roomInput.value = code;
        joinRoomByRole('player');
      });
      list.appendChild(btn);
    }
  } catch {
    list.textContent = 'Không tải được danh sách phòng.';
  }
}

roomBrowser.addEventListener('toggle', () => { if (roomBrowser.open) refreshRooms(); });
document.getElementById('btn-refresh-rooms').addEventListener('click', refreshRooms);
document.getElementById('btn-join-player').addEventListener('click', () => joinRoomByRole('player'));
document.getElementById('btn-join-spectator').addEventListener('click', () => joinRoomByRole('spectator'));

document.getElementById('btn-copy-lan').addEventListener('click', () => {
  const url = document.getElementById('lan-url-text').textContent;
  navigator.clipboard?.writeText(url).catch(() => {});
  const btn = document.getElementById('btn-copy-lan');
  btn.textContent = 'ĐÃ COPY!';
  setTimeout(() => { btn.textContent = 'COPY'; }, 1200);
});

document.getElementById('btn-select-back').addEventListener('click', askToLeave);
document.getElementById('btn-copy-room').addEventListener('click', async (event) => {
  if (!appState.roomCode) return;
  const url = new URL('/', location.origin);
  url.searchParams.set('room', appState.roomCode);
  const btn = event.currentTarget;
  try {
    await navigator.clipboard.writeText(url.href);
    btn.textContent = 'ĐÃ COPY';
    setTimeout(() => { btn.textContent = 'LINK MỜI'; }, 1500);
  } catch {
    window.prompt('Sao chép link mời vào phòng', url.href);
  }
});
document.getElementById('chk-room-ai').addEventListener('change', (e) => {
  net.send({ type: 'toggle_ai_opponent', enabled: e.target.checked });
  if (e.target.checked) net.send({ type: 'select_cpu', level: appState.cpuLevel });
});
document.getElementById('btn-ready').addEventListener('click', () => {
  sound.unlock();
  appState.ready = !appState.ready;
  appState.answeredCall = true;
  net.send({ type: 'toggle_ready', ready: appState.ready });
  renderSelectScreen();
});
document.getElementById('btn-start-match').addEventListener('click', () => {
  sound.unlock();
  if (appState.mode === 'online') net.send({ type: 'start_match' });
  else startLocalMatch();
});
document.getElementById('btn-tv-queue').addEventListener('click', () => {
  net.send({ type: appState.queuePosition ? 'leave_queue' : 'join_queue' });
});
document.getElementById('btn-rematch').addEventListener('click', () => {
  sound.unlock();
  if (appState.mode === 'online') net.send({ type: 'rematch' });
  else startLocalMatch();
});
document.getElementById('btn-back-lobby').addEventListener('click', () => {
  forgetResult();
  stopRenderLoop();
  if (appState.mode === 'online') { net.send({ type: 'back_to_lobby' }); showScreen('select'); }
  else { showScreen('select'); renderSelectScreen(); }
});
document.getElementById('btn-match-menu').addEventListener('click', askToLeave);
for (const id of ['btn-cup-save', 'btn-save-card', 'btn-disconnect-save', 'btn-toast-save']) {
  document.getElementById(id).addEventListener('click', saveResultCard);
}
document.getElementById('btn-toast-close').addEventListener('click', forgetResult);
document.getElementById('btn-leave-match').addEventListener('click', askToLeave);

document.getElementById('btn-open-cup').addEventListener('click', () => {
  sound.unlock();
  if (appState.arena.step === 'break' && !window.confirm('Mở giải sẽ huỷ trận sắp gọi. Tiếp tục?')) return;
  net.send({ type: 'cup_open' });
});
// [nút, tin gửi đi, câu hỏi lại nếu cần]
const someoneAway = () => appState.cup.entrants.filter((e) => e.away).map((e) => e.name).join(', ');
for (const [id, type, question] of [
  ['btn-cup-join', 'cup_join'],
  ['btn-cup-unjoin', 'cup_unjoin'],
  ['btn-cup-draw', 'cup_draw', () => someoneAway() && `Đang vắng: ${someoneAway()}. Vẫn bốc thăm?`],
  ['btn-cup-end', 'cup_end'],
]) {
  document.getElementById(id).addEventListener('click', () => {
    sound.unlock();
    const text = question?.();
    if (!text || window.confirm(text)) net.send({ type });
  });
}
const EXIT_QUESTIONS = { withdraw: 'Bỏ giải thì không vào lại được. Bạn chắc chứ?', cancel: 'Huỷ cả giải đấu?' };
for (const button of document.querySelectorAll('[data-cup-exit]')) {
  button.addEventListener('click', () => {
    const exit = button.dataset.cupExit;
    if (window.confirm(EXIT_QUESTIONS[exit])) net.send({ type: `cup_${exit}` });
  });
}
document.getElementById('cup-body').addEventListener('click', ({ target }) => {
  if (target.dataset.remove) net.send({ type: 'cup_remove', id: Number(target.dataset.remove) });
});
document.getElementById('btn-cup-leave').addEventListener('click', askToLeave);
document.getElementById('btn-cup-fullscreen').classList.toggle('hidden', !document.fullscreenEnabled);
document.getElementById('btn-cup-fullscreen').addEventListener('click', () => document.getElementById('btn-fullscreen').click());
document.getElementById('btn-disconnect-lobby').addEventListener('click', () => {
  forgetResult();
  stopRenderLoop();
  document.getElementById('disconnect-panel').classList.add('hidden');
  net.send({ type: 'back_to_lobby' });
  showScreen('select');
});
document.getElementById('btn-disconnect-menu').addEventListener('click', askToLeave);
document.getElementById('btn-toggle-bgm').addEventListener('click', (e) => {
  sound.unlock();
  sound.bgmEnabled = !sound.bgmEnabled;
  if (sound.bgmEnabled && !appState.paused) sound.startBgm();
  else sound.stopBgm();
  e.target.textContent = sound.bgmEnabled ? '🔊 Nhạc' : '🔇 Nhạc';
});
document.getElementById('btn-toggle-sfx').addEventListener('click', (e) => {
  sound.sfxEnabled = !sound.sfxEnabled;
  e.target.textContent = sound.sfxEnabled ? '🔔 SFX' : '🔕 SFX';
});
document.getElementById('btn-toggle-crt').addEventListener('click', () => {
  document.getElementById('crt-overlay').classList.toggle('hidden');
});
document.getElementById('btn-fullscreen').classList.toggle('hidden', !document.fullscreenEnabled);
document.getElementById('btn-fullscreen').addEventListener('click', () => {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
});

(async function init() {
  renderer.loadAssets();
  offerCupReturn();
  try {
    const res = await fetch('/api/server-info');
    const info = await res.json();
    // Dùng tên miền bên ngoài thay vì IP máy chủ nội bộ khi chia sẻ game qua HTTPS.
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname);
    document.getElementById('lan-url-text').textContent =
      (local && info.lanUrls?.[0]) || window.location.origin;
  } catch {
    document.getElementById('lan-url-text').textContent = window.location.origin;
  }
})();
