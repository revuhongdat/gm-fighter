import { getFighterConfig } from '../../shared/fighters.js?v=cup1';
import { matchName, personName, personalLine, roundName, sideNote, sideText, stillIn } from './cup-text.js?v=cup1';

const MIN_ENTRANTS = 3;
const MAX_ENTRANTS = 8;

const byId = (id) => document.getElementById(id);
// Tên người chơi luôn đi qua textContent, không ghép vào HTML.
function el(tag, className, text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}
const show = (id, visible) => byId(id).classList.toggle('hidden', !visible);

function signUpList(cup, organizer) {
  const list = el('div', 'cup-people');
  for (const { id, name, away } of cup.entrants) {
    const person = el('div', 'cup-person');
    person.classList.toggle('away', away);
    person.append(el('span', '', name));
    if (organizer && away) {
      const remove = el('button', 'cup-remove', '✕');
      remove.type = 'button';
      remove.dataset.remove = id;
      remove.setAttribute('aria-label', `Xoá ${name}`);
      person.append(remove);
    }
    list.append(person);
  }
  return list;
}

function matchBox(cup, match, round, index) {
  const box = el('div', 'cup-match');
  const { current } = cup;
  box.classList.toggle('current', cup.step !== 'champion' && current?.round === round && current.index === index);
  [match.a, match.b].forEach((id, i) => {
    const side = el('div', 'cup-side');
    side.classList.toggle('winner', match.done && id !== null && match.winner === id);
    side.classList.toggle('lost', match.done && match.winner !== id);
    side.classList.toggle('away', !match.done && Boolean(cup.entrants.find((e) => e.id === id)?.away));
    side.append(el('span', 'cup-name', sideText(cup, match, round, i)), el('span', 'cup-score', sideNote(cup, match, i)));
    box.append(side);
  });
  return box;
}

function championView(cup) {
  const root = el('div', 'cup-final');
  const champion = cup.entrants.find((e) => e.id === cup.championId);
  if (champion) {
    const hero = el('div', 'cup-champion');
    const portrait = el('img', '');
    portrait.src = getFighterConfig(champion.fighterId).assets.portrait;
    portrait.alt = '';
    const words = el('div', '');
    words.append(el('small', '', 'NHÀ VÔ ĐỊCH'), el('strong', '', champion.name));
    if (cup.runnerUpId !== null) words.append(el('span', '', `Á quân: ${personName(cup, cup.runnerUpId)}`));
    hero.append(portrait, words);
    root.append(hero);
  }
  root.append(bracketView(cup));
  return root;
}

function bracketView(cup) {
  const { size, rounds } = cup.bracket;
  const root = el('div', 'cup-bracket');
  rounds.forEach((matches, round) => {
    const column = el('section', 'cup-round');
    // Cầm dọc thì vòng đang đánh lên đầu danh sách.
    column.style.setProperty('--list-order', round === cup.current?.round ? -1 : round);
    const list = el('div', 'cup-matches');
    list.append(...matches.map((match, index) => {
      const slot = el('div', 'cup-slot');
      slot.append(matchBox(cup, match, round, index));
      return slot;
    }));
    column.append(el('h3', '', roundName(size, round)), list);
    root.append(column);
  });
  return root;
}

// Dòng gọi trận, chạy lại mỗi nhịp đồng hồ.
export function renderCupClock(cup, players, seconds) {
  const line = byId('cup-next');
  if (cup.step === 'champion') { line.textContent = `Về phòng chờ sau ${seconds}`; return; }
  if (cup.step !== 'call') { line.replaceChildren(); return; }
  const { bracket: { size, rounds }, current: { round, index } } = cup;
  const match = rounds[round][index];
  const pair = el('span', 'cup-pair');
  ['p1', 'p2'].forEach((slot, i) => {
    const player = players[slot];
    if (i) pair.append(el('i', '', '–'));
    const side = el('span', 'cup-called');
    const { away } = cup.entrants.find((e) => e.id === (i ? match.b : match.a));
    const status = away ? 'TẠM VẮNG' : player?.ready ? 'ĐÃ SẴN SÀNG' : 'ĐANG CHỌN…';
    side.append(el('b', '', player?.name ?? ''), el('small', '', status));
    pair.append(side);
  });
  line.replaceChildren(el('span', 'cup-count', `${matchName(size, round, index)} · ${seconds}`), pair);
}

export function renderCup(cup, { myId, roomCode, canSave }) {
  const ended = cup.step === 'champion';
  const signUp = cup.step === 'signup';
  const organizer = cup.organizerId === myId && myId !== undefined;
  const joined = cup.entrants.some((e) => e.id === myId);
  const count = cup.entrants.length;
  byId('cup-title').textContent = signUp ? `GIẢI ĐẤU VĂN PHÒNG · ${count}/${MAX_ENTRANTS}`
    : ended && cup.championId === null ? 'GIẢI KẾT THÚC, KHÔNG CÓ NHÀ VÔ ĐỊCH' : 'GIẢI ĐẤU VĂN PHÒNG';
  byId('cup-code').textContent = signUp ? `Vào phòng bằng mã ${roomCode}` : roomCode;
  byId('cup-body').replaceChildren(signUp ? signUpList(cup, organizer) : ended ? championView(cup) : bracketView(cup));
  byId('cup-mine').textContent = personalLine(cup, myId);
  show('btn-cup-join', signUp && !joined);
  byId('btn-cup-join').disabled = count >= MAX_ENTRANTS;
  show('btn-cup-unjoin', signUp && joined);
  show('btn-cup-draw', signUp && organizer);
  byId('btn-cup-draw').disabled = count < MIN_ENTRANTS;
  byId('btn-cup-draw').textContent = count < MIN_ENTRANTS ? `CẦN ${MIN_ENTRANTS} NGƯỜI` : 'BỐC THĂM';
  show('btn-cup-withdraw', cup.step === 'call' && stillIn(cup, myId));
  show('btn-cup-cancel', !ended && organizer);
  show('btn-cup-save', ended && canSave);
  show('btn-cup-end', ended && organizer);
}
