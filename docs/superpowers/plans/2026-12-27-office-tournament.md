# Office Tournament Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 3–8 people in one room play a single-elimination tournament that runs itself after the draw, survives phones going to sleep, and shows its bracket on the TV.

**Architecture:** Bracket rules are pure functions in `server/bracket.js`. `server/tournament-room.js` owns the tournament's clock, seats, pauses and rejoins, and gets the few room helpers it needs passed in; `server/index.js` only routes messages to it. The browser gets one public `cup` object inside `room_update` and draws a full-screen panel from it.

**Tech Stack:** Node 24, Express, `ws`, plain JS ES modules, Canvas 2D. No new packages.

**Spec:** `docs/superpowers/specs/2026-12-27-office-tournament-design.md`

## Global Constraints

- Work on `main`. Do not push. Commit trailer: `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Screen text and code comments are Vietnamese; comments short, only where the why is not obvious.
- 3–8 entrants. Best of 3 (`ROUNDS_TO_WIN` unchanged). `shared/engine.js` and `shared/fighters.js` do not change.
- Seconds: result 8, call 30, away budget 30 per person per match, resume countdown 3, heartbeat timeout 10, organizer handover 30, champion screen 60, tournament with no living entrant present kept 120. One absence costs at least a sixth of the away budget (5 s). Defaults live in `server/tournament-room.js`; env vars shorten them for tests only: `ARENA_RESULT_SECONDS` (exists), `CUP_CALL_SECONDS`, `CUP_AWAY_SECONDS`, `CUP_RESUME_SECONDS`, `CUP_HEARTBEAT_SECONDS`, `CUP_CHAMPION_SECONDS`, `CUP_EMPTY_SECONDS`.
- Messages carry seconds left, never clock times. A seat key goes only to its owner: never in `room_update`, never in a URL.
- Player names reach the page through `textContent` or `fillText` only.
- Rooms without a tournament behave exactly as before. No existing test may be edited.
- Cache tag: replace every `?v=stages1` in `client/` and `shared/` with `?v=cup1`, and `network.js?v=rooms1` with `?v=cup1`, once, in Task 4.
- `node_modules` is absent in the repo root. Tests that open sockets run from a copy that has `express` and `ws`: copy `client server shared scripts` there first.

## Review Focus

1. Someone taps **BỎ GIẢI** or closes the page at the very moment a match ends or a call expires: exactly one result is recorded and the next match is called once. (Task 2)
2. Both finalists are away when the final is called, or everyone's connection drops at once: no crash, no endless loop, no champion made up. (Tasks 2, 3)
3. A person holds a direction key or the stick when the match pauses: after resuming, the fighter does not walk by itself, and still reacts to a key that stays held. (Tasks 3, 5)
4. The same phone reconnects while the server still thinks the old connection is alive: one seat, one person, the old socket becomes a viewer. (Task 3)
5. Names that are 20 characters long, identical, or contain `<b>`: the bracket keeps its columns and shows the text as typed. (Tasks 2, 4)

## File Structure

| File | Responsibility |
|---|---|
| `server/bracket.js` (new) | Draw, results, withdrawals, next match, standings. No network, no clock |
| `server/tournament-room.js` (new) | Tournament state of a room: steps, timers, entrants, pause, rejoin, public view |
| `server/index.js` | Route `cup_*` messages, pass helpers in, branch in `finishMatch` and `detachClient` |
| `client/src/cup-text.js` (new) | Pure wording: round names, personal line, match tag |
| `client/src/cup-view.js` (new) | Builds the panel's DOM from the public `cup` object |
| `client/src/cup-card.js` (new) | Draws the champion picture |
| `client/tournament.css` (new) | Panel, bracket columns, portrait list |
| `client/src/main.js`, `network.js`, `index.html` | Wiring, reconnect, buttons |
| `scripts/test_tournament.mjs` (new) | Bracket and wording tests, added to `npm test` |
| `scripts/test_tournament_ws.mjs` (new) | Network tests, starts its own server like `test_arena_ws.mjs` |

---

### Task 1: Bracket rules

**Files:**
- Create: `server/bracket.js`, `scripts/test_tournament.mjs`
- Modify: `package.json` (append `&& node scripts/test_tournament.mjs` to `test`)

**Interfaces — Produces:**

```js
// Match = { a, b, winner, score, note, done }
//   a, b, winner: entrant id or null. score: [aRounds, bRounds] or null.
//   note: null | 'bye' | 'absent' | 'withdrawn' | 'empty'
// Bracket = { size: 4 | 8, rounds: Match[][], out: { [id]: 'withdrawn' } }
export const MIN_ENTRANTS = 3, MAX_ENTRANTS = 8;
export function drawBracket(ids, random = Math.random) // -> Bracket, byes already advanced
export function nextMatch(bracket)                     // -> { round, index } | null
export function recordResult(bracket, { round, index }, { winner, score = null, note = null }) // mutates
export function withdraw(bracket, id)                  // mutates
export function isFinished(bracket)                    // -> boolean, the final is done
export function finalists(bracket)                     // -> { champion: id | null, runnerUp: id | null }
export function standing(bracket)                      // -> ids, champion first, then latest eliminated first
```

One private `settle(bracket)` runs after every change. For each match not done, in playing order, once both feeder matches are done (always true in round 0): a side is *empty* when its feeder produced no winner or it was a bye, and *gone* when its id is in `out`. Both sides empty or gone → done, `winner: null`, note `'empty'`. One side empty or gone → the other wins, note `'withdrawn'` if the missing side is gone, else `'bye'`. The winner moves to `rounds[round + 1][index >> 1]`, side `a` for an even index, `b` for an odd one. `nextMatch` returns the first match not done with both sides known; `settle` guarantees nobody in it is gone.

Bye placement: pairs `0..size/2-1`; the first half of the pairs is the top half of the bracket. Shuffle the pairs inside each half, then take them alternately from the two halves, starting with a random half. The first `size - ids.length` pairs taken get `b: null`.

- [ ] **Step 1: Write the failing tests** (`scripts/test_tournament.mjs`, same `test()`/`failures` shape as `scripts/test_arena.mjs`)

```js
test('đúng số trận với 3–8 người, luôn ra một nhà vô địch', () => {
  for (let n = 3; n <= 8; n += 1) for (let seed = 1; seed <= 200; seed += 1) {
    const random = seeded(seed);
    const ids = Array.from({ length: n }, (_, i) => i + 1);
    const b = drawBracket(ids, random);
    assert.equal(b.size, n <= 4 ? 4 : 8);
    assert.deepEqual(b.rounds[0].flatMap((m) => [m.a, m.b]).filter(Boolean).sort(), ids);
    assert.ok(b.rounds[0].every((m) => m.a !== null), 'Không cặp nào trống cả hai');
    let played = 0;
    for (let m; (m = nextMatch(b)); played += 1) {
      const { a, b: other } = b.rounds[m.round][m.index];
      recordResult(b, m, { winner: random() < 0.5 ? a : other, score: [2, 1] });
    }
    assert.equal(played, n - 1);
    assert.ok(isFinished(b) && ids.includes(finalists(b).champion));
    assert.deepEqual([...standing(b)].sort(), ids);
    assert.equal(standing(b)[0], finalists(b).champion);
    assert.equal(standing(b)[1], finalists(b).runnerUp);
  }
});
test('chỗ trống chia đều hai nửa', …)   // n = 6: one bye among pairs 0–1, one among 2–3; n = 5: halves differ by exactly 1
test('hết vòng này mới sang vòng sau, từ trên xuống', …) // n = 8: nextMatch order is 0/0,0/1,0/2,0/3,1/0,1/1,2/0
test('cả hai vắng: người chờ ở vòng sau vào thẳng', …)  // n = 4, record {winner: null, note: 'absent'} on 0/0, play 0/1 → its winner is champion, runnerUp null, final note 'bye'
test('chung kết cả hai vắng: không có nhà vô địch', …)  // finalists → { champion: null, runnerUp: null }, isFinished true
test('bỏ giải trước lượt, đối thủ chưa biết là ai', …) // n = 8, withdraw the winner of 0/0 before 0/1 is played → after 0/1 its winner is already in the final, note 'withdrawn'
test('bỏ giải khi đang tới lượt', …)                    // withdraw side a of nextMatch → b wins, note 'withdrawn', nextMatch moves on
test('mọi người khác bỏ giải: người còn lại vô địch ngay', …) // each n 3–8, withdraw n-1 people in random order → champion is the last one
test('bỏ giải hai lần, hoặc sau khi đã thua, không đổi gì', …) // deepEqual before and after
test('ghi kết quả cho trận đã xong không đổi gì', …)     // recordResult twice with different winners → first one stays
```

`seeded(seed)` is a small mulberry32 in the test file. Write out the bodies marked `…` from their comments.

- [ ] **Step 2:** Run `node scripts/test_tournament.mjs`. Expected: fails, `Cannot find module …/server/bracket.js`.
- [ ] **Step 3:** Implement `server/bracket.js` with the signatures and the `settle` rule above.
- [ ] **Step 4:** Run `npm test`. Expected: exit 0, the new file prints its ✅ line.
- [ ] **Step 5:** Commit `Add single-elimination bracket rules`.

---

### Task 2: A tournament from sign-up to champion

**Files:**
- Create: `server/tournament-room.js`, `scripts/test_tournament_ws.mjs`
- Modify: `server/index.js` (`serializeRoomLobby`, `finishMatch`, `startRoomMatch`, `detachClient`, the message handler, `/api/rooms`)

**Interfaces**

Consumes: all of Task 1.

Produces, `server/tournament-room.js`:

```js
export function createCups({ sendJson, publishLobby, assignSeat, seatViewer, startRoomMatch, stopRoomLoop, runRoomLoop, sendCurrentMatch, clearArena, deleteRoom })
// -> {
//   handle(room, ws, msg): boolean   true when the message was a cup message or is blocked during a cup
//   matchOver(room)                  called by finishMatch when room.cup exists
//   gone(room, ws, { left }): void   left: true for leave_room, false for a closed socket
//   view(room): object | null        the public cup object below
// }
```

`room.cup` is null in a normal room. Private state: `{ step, endsAt, timer, people: Map<id, Person>, organizer: id, bracket, current, responded: Set<id> }`, `Person = { id, key, name, fighterId, joined, ws, hidden, awayMs }`. Ids are 1, 2, 3… in sign-up order. `key` is `crypto.randomUUID()`.

Messages in: `cup_open`, `cup_join`, `cup_unjoin`, `cup_remove { id }`, `cup_draw`, `cup_cancel`, `cup_withdraw`, `cup_end`. Message out to one person: `{ type: 'cup_seat', code, id, key, name }`, sent when they first join, and to the opener.

Public view, `room_update.cup`:

```js
{ step: 'signup' | 'call' | 'fight' | 'paused' | 'result' | 'champion',
  secondsLeft, organizerId,
  entrants: [{ id, name, fighterId, away }],        // joined people only, sign-up order
  bracket: { size, rounds, out } | null,
  current: { round, index } | null,
  paused: null,                                      // Task 3 fills this
  championId: null, runnerUpId: null }
```

Rules the code must follow:

- `cup_open`: only `meta.slot === 'p1'`, `!room.inMatch`, no cup. Allowed during the arena's `break` step: call `clearArena(room)` (pass it in). Turns the CPU off, clears the queue, `seatViewer` for both players, step `signup`, opener joined and organizer.
- During a cup `handle` swallows `join_queue`, `toggle_ai_opponent`, `select_cpu`, `select_stage`, `start_match`, `rematch`, `back_to_lobby`. It handles `select_fighter` and `toggle_ready` itself in step `call` (both mark the person as responded, both-ready starts the match). `input` passes through to the existing code.
- `join_room` into a room with a cup always gives a viewer, with `autoSpectator: true` when they asked to play.
- Names: cut to 20 characters; if taken, append ` 2`, ` 3`…, shortening the base so the whole stays within 20.
- `cup_draw`: organizer only, 3–8 joined. People who are away at that moment count and are drawn too. `cup_remove`: organizer only, step `signup`, only a person who is away.
- `callNext`: `nextMatch` → `assignSeat` side `a` as p1 and `b` as p2 (streak 0, `entrantId` on the player), step `call`, everybody else viewer. No next match → step `champion`.
- Present = responded and not away. In this task away means `ws` is null; Task 3 adds `hidden`. Both ready and both present → start at once. Call timeout: nobody present → `winner: null, note: 'absent'`; one present → that one wins, `note: 'absent'`; both → start.
- `matchOver`: record `winner` and `[p1.roundsWon, p2.roundsWon]`, step `result`, then `callNext`. No streaks, no `broken`.
- `cup_withdraw`: `withdraw(bracket, id)`. If the person is in `current` and the step is `call`, `fight` or `paused`: stop the loop, clear the seats, `callNext`. In step `result` the recorded result stays; only `out` changes. `gone(…, { left: true })` does the same, then drops the person's socket. In `signup` it only unjoins. `gone(…, { left: false })` sets `ws` to null and keeps the person; if they are fighting right now, treat it as `cup_withdraw` until Task 3 replaces that with the pause.
- `cup_cancel`: organizer only, any step before `champion`. Organizer to p1, everyone else viewer.
- `cup_end` (organizer) or 60 s: walk `standing(bracket)`, first two present people get p1 and p2, everyone else viewer.
- Every step change goes through one `setStep(room, step, seconds, onEnd)` that clears the previous timer, so a late timer can never act on a newer step.
- `/api/rooms` skips rooms with a cup.

Refactors in `server/index.js`, no behaviour change: cut the loop out of `startRoomMatch` as `runRoomLoop(room)`, and the "send the running match to a newcomer" block out of `join_room` as `sendCurrentMatch(room, ws)`.

- [ ] **Step 1: Write the failing network tests.** Copy the server start-up, `Client`, `until` and runner from `scripts/test_arena_ws.mjs` (port 3989; env `ARENA_RESULT_SECONDS 0.5`, `CUP_CALL_SECONDS 1.5`, `CUP_AWAY_SECONDS 1.5`, `CUP_RESUME_SECONDS 0.3`, `CUP_HEARTBEAT_SECONDS 1`, `CUP_CHAMPION_SECONDS 2`, `CUP_EMPTY_SECONDS 1.5`, `ROUND_SECONDS 3`). `Client` also stores `cup_seat` as `me`, and answers a call with `toggle_ready` when `autoReady` is true. Cases:

```
'giải 5 người chạy tới vô địch'      all autoReady; nobody sends start_match; 4 match_started; champion is an entrant;
                                      then champion p1, runner-up p2, room_update.cup === null
'không đủ 3 người thì không bốc được' cup_draw with 2 joined → still signup
'chỉ P1 mở được, chỉ người tổ chức bốc và huỷ'
'mở giải trong lúc nghỉ giữa hai trận' 4 people, one match played, P1 opens during `break` → signup, queue empty, no match starts by itself
'đủ 8 người thì người thứ 9 không vào được'
'trùng tên và tên dài'               three people called 'Nguyễn Văn Anh Tuấn 1' → all different, all ≤ 20 characters
'một người vắng thì đối thủ đi tiếp' one side never answers → note 'absent', right winner, tournament goes on
'cả hai vắng ở chung kết'            3 people, nobody answers any call → step champion, championId null, server healthy
'bỏ giải lúc đang gọi, đang đánh, đang xem kết quả'  three rooms in parallel; one result per match, next match called once
'huỷ giải lúc đang đánh'             organizer is p1, no cup, a normal match can start
'vào phòng giữa giải'                viewer, same cup view as the others, cannot join the queue, cannot join the cup
'mã giữ chỗ không lộ'                no message except cup_seat contains any client's key
'phòng thường không đổi'             room_update.cup is null and a normal match runs
```

- [ ] **Step 2:** Run `node scripts/test_tournament_ws.mjs` in the copy that has `node_modules`. Expected: the cases fail waiting for `cup`.
- [ ] **Step 3:** Do the two refactors, then run `test_ws.mjs --full`, `test_ws.mjs --full --queue` and `test_arena_ws.mjs` (own ports, in parallel). Expected: all pass, unchanged.
- [ ] **Step 4:** Implement `server/tournament-room.js` and the routing.
- [ ] **Step 5:** Run `npm test` and the four network runs again. Expected: all pass; whole tournament file under 60 s.
- [ ] **Step 6:** Commit `Run a tournament from sign-up to champion on the server`.

---

### Task 3: Keep a seat when a phone goes away

**Files:**
- Modify: `server/tournament-room.js`, `server/index.js`, `scripts/test_tournament_ws.mjs`

**Interfaces**

Consumes: `createCups`, `runRoomLoop`, `sendCurrentMatch`.

Produces: messages in `presence { hidden: boolean }` and `cup_rejoin { code, key }`; `cup_rejoin` works on a socket that is in no room and answers `{ type: 'cup_lost' }` when the room, cup or key does not exist. `GET /api/cups/:code` → `{ running: boolean }`. In the view, `paused: [{ id, secondsLeft }]` lists whoever is away in step `paused`, empty while the 3-second countdown runs (`secondsLeft` of the cup is then that countdown).

Rules:

- A person is *away* when `ws` is null or `hidden` is true.
- Away while in `current` during `fight`: `stopRoomLoop` but keep `room.inMatch` and the engine, empty both input queues and both inputs, step `paused`. The person's `awayMs` is 0 when a match starts. Coming back adds `max(time away, budget / 6)`; time away counts live against what is left, so with nothing left the next absence loses at once.
- Someone away can never win. When a person's budget runs out: opponent present → the opponent wins, `note: 'absent'`, score as it stood. Opponent also away → keep waiting; the opponent returning in time wins, the opponent running out too gives `winner: null`.
- Everybody in `current` back → 3 s countdown → step `fight`, `runRoomLoop`. Away again during the countdown → paused again.
- Rejoin: the person's old socket, if any, becomes a viewer; the new one leaves `spectators`, gets `joined` with the right role and slot, then `cup_seat`, then the running match through `sendCurrentMatch` when `room.inMatch`, then `room_update`.
- Heartbeat: one server-wide interval pings sockets in rooms with a cup and terminates those silent longer than the timeout. Rooms without a cup are not touched.
- Organizer away for 30 s (same constant as the away budget) → the earliest joined person who is present becomes organizer. Nobody present → keep.
- No joined, not eliminated person is present (viewers and the TV do not count): freeze the cup. Clear its timer, pause a running match, stop charging anybody's `awayMs`. The first living entrant back unfreezes it: step `call` starts its 30 s again with `responded` empty, `paused` goes on, other steps restart their timer. After 120 s frozen: act like `cup_cancel` with everybody a viewer, or `deleteRoom` when no socket is open. Steps `signup` and `champion` never freeze; there the room is deleted after 120 s without any open socket.
- In `signup`, away people stay on the list.

- [ ] **Step 1: Write the failing tests**

```
'rớt giữa trận, về kịp'            same hp, round and round timer before and after; fight goes on; the opponent saw paused [{id}]
'rớt giữa trận, quá giờ'           opponent wins, note 'absent', next match called
'rớt hai lần, cộng dồn quá giờ'    each absence shorter than the limit, the sum longer → loses
'bật tắt liên tục'                 hidden on and off 7 times, each about 20 ms → loses although the time away is far below the limit
'cả hai vắng, một người về kịp'    A leaves, then B 0.5 s later; A's budget ends; B returns in time → B wins
'sẵn sàng rồi mới vắng'            both ready, one hidden just before → no start until back; still hidden at the deadline → loses
'vắng lúc đăng ký'                 stays on the list as away, counts for the draw, organizer can remove them, cannot remove someone present
'ẩn trang cũng là tạm vắng'        presence hidden:true pauses, hidden:false resumes
'phím đang giữ được xoá khi dừng'  send right:true, pause, resume without sending input → x does not change; then send right:true again → it does
'máy im lặng thì bị ngắt'          client opened with { autoPong: false } → away after the heartbeat timeout
'kết nối cũ còn sống'              rejoin with the same key from a second socket → old one role spectator, new one in the slot, one entrant
'mã sai, phòng không có'           cup_lost, nothing else changes
'người tổ chức biến mất'           organizerId moves to the earliest present person
'mọi người chơi rớt, TV còn nối'   longer than the call time → no results recorded; one returns → step call with full time
'cả phòng rớt hẳn'                 after CUP_EMPTY_SECONDS /api/cups/CODE is { running: false }, server healthy
'huỷ giải lúc đang dừng'           normal room, no error afterwards
```

- [ ] **Step 2:** Run them. Expected: the new cases fail, Task 2's pass.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test` and all four network runs in parallel. Expected: all pass.
- [ ] **Step 5:** Commit `Hold a tournament seat through a dropped connection`.

---

### Task 4: Sign-up and bracket on the TV and phones

**Files:**
- Create: `client/src/cup-text.js`, `client/src/cup-view.js`, `client/tournament.css`
- Modify: `client/index.html`, `client/src/main.js`, `scripts/test_tournament.mjs`, cache tags everywhere

**Interfaces — Produces:**

```js
// cup-text.js — pure, imported by the node test
export function roundName(size, round)          // 'TỨ KẾT' | 'BÁN KẾT' | 'CHUNG KẾT'
export function matchName(size, round, index)   // 'BÁN KẾT 1', the final has no number
export function matchTag(cup)                   // 'BÁN KẾT 1 · Kế tiếp: Triều – Uyên', without the second part when unknown
export function personalLine(cup, myId)         // table below
// cup-view.js
export function renderCup(root, cup, { myId, roomCode, seconds, portrait })
```

`personalLine`, first match wins:

| State | Text |
|---|---|
| not an entrant | `''` |
| `signup` | `Bạn đã đăng ký` |
| champion is me | `Bạn vô địch!` |
| in `out` | `Bạn đã bỏ giải` |
| lost, or absent | `Bạn dừng ở tứ kết` / `bán kết` / `chung kết` |
| in `current`, step `call` | `Tới lượt bạn` |
| opponent known, k undone matches before mine | `Bạn gặp LAN, trận kế tiếp` (k = 0) or `Bạn gặp LAN, còn k trận nữa` |
| opponent unknown, feeder pair known | `Bạn chờ người thắng cặp Minh – Lan` |
| otherwise | `Bạn chờ đối thủ` |

Page:

- `#cup-panel` is a child of `#screen-match`, covers the whole screen, above `#stage-frame` and the footer. Shown for viewers in `signup`, `call` and `champion` (Task 6), hidden in `fight`, `paused`, `result`.
- It holds: title, list or bracket, personal line, room code, a ✕ on away names for the organizer in `signup`, and the buttons `THAM GIA`/`RÚT`, `BỐC THĂM`, `HUỶ GIẢI`, `BỎ GIẢI`, `THOÁT`. `BỐC THĂM` is visible to the organizer and disabled below 3; `THAM GIA` is disabled at 8. `HUỶ GIẢI`, `BỎ GIẢI`, `BỐC THĂM` with someone away, and `THOÁT` for someone still in the tournament ask with `window.confirm`; the last one says `Thoát là bỏ giải. Bạn chắc chứ?`.
- `btn-open-cup` (**MỞ GIẢI**) sits next to `btn-stage`, visible when `mode === 'online' && mySlot === 'p1' && !cup`, also during the 15 s break; then it asks `Mở giải sẽ huỷ trận sắp gọi. Tiếp tục?`. In a call, `btn-stage`, the CPU switch and `btn-start-match` are hidden, and the hint uses `renderBreakHint` with both slots required to answer.
- Bracket: one CSS grid column per round, sizes in container units so 8 people fit 1280×720 without scrolling; names in one line with `text-overflow: ellipsis`; connector lines with borders. Winner bold, loser dimmed, current pair outlined, away people at half opacity. Notes: `(thẳng)`, `vắng`, `bỏ giải`.
- Portrait phones: the same data as a list grouped by round, the current round first.
- `tv-next` shows `matchTag` in `fight`. In step `result`, `match-next` shows `Trận kế tiếp sau n`; `btn-rematch` and `btn-back-lobby` are hidden during a cup. `btn-tv-queue` is hidden during a cup.

- [ ] **Step 1:** Write failing tests in `scripts/test_tournament.mjs`: every row of the `personalLine` table, `matchTag` with and without a known next pair, round names for sizes 4 and 8. Build the `cup` objects with `drawBracket` and `recordResult`, not by hand.
- [ ] **Step 2:** Run it. Expected: `Cannot find module …/client/src/cup-text.js`.
- [ ] **Step 3:** Implement `cup-text.js`. Run `npm test`. Expected: exit 0.
- [ ] **Step 4:** Implement the panel, CSS, wiring and cache tags. `grep -rn "v=stages1\|v=rooms1" client shared` must print nothing.
- [ ] **Step 5:** Look at it: a scratch script fills a room with 3, 5 and 8 socket clients (one named `<b>Hà</b>`, one with 20 wide characters) and stops at sign-up, at a call in round 1, and at the final. Screenshots at 1280×720, 1920×1080, 812×375, 667×375 and 375×812. Expected: nothing scrolls sideways, no overlap, the bracket is readable at 1280×720, the name with `<b>` shows as typed.
- [ ] **Step 6:** Commit `Show tournament sign-up and bracket`.

---

### Task 5: Come back by itself on the phone

**Files:**
- Modify: `client/src/network.js`, `client/src/main.js`, `client/index.html`, `client/tournament.css`

**Interfaces**

Consumes: `cup_seat`, `cup_rejoin`, `cup_lost`, `presence`, `/api/cups/:code`, `cup.paused`.

Produces: `NetworkClient` constructor gains a second argument `onClose()`, called when an open connection closes without `disconnect()`.

- `cup_seat` is kept in `appState.cupSeat` and in `localStorage['gymo-cup-seat']` as `{ code, key, name }`; removed on `cup_lost`, on **BỎ GIẢI**, and when `room_update.cup` becomes null.
- With a seat and a closed connection: try `connect()` then `cup_rejoin` after 0, 1, 2, 4, then every 5 s, and at once on `visibilitychange` to visible and on `online`. Meanwhile show `Mất kết nối, đang vào lại…`. No seat but the last `room_update` had a cup (the TV, viewers): same retries, with `join_room`, role `spectator`, same code and name. If the server answers `error` or `cup_lost`, go to the title screen. No cup → nothing changes from today.
- `visibilitychange` sends `presence` whenever there is a seat, and once more after every rejoin.
- Title screen: with a saved seat whose `/api/cups/:code` says `running`, show **VÀO LẠI GIẢI** with name and room code. Not running → delete the saved seat.
- Step `paused`: panel over the stage with `HÀ mất kết nối · chờ 24`, two lines when both are away, `Tiếp tục sau 3` in the countdown. `clearInputs()` and `lastSentInputJson = ''` when it appears, touch controls inert until `fight`.

- [ ] **Step 1:** Implement the parts above. The server side is covered by Task 3's tests; this task is checked in a real browser.
- [ ] **Step 2:** Check in the browser against a server with default times and one socket client as opponent. For each, write down what the screen showed: (a) close the page's socket from the console mid-match → comes back by itself, same health; (b) reload mid-match → title screen offers **VÀO LẠI GIẢI**, tapping it returns to the fight; (c) hide the tab for 5 s → paused for the opponent, then resumes; (d) hold → while (a) happens → after resuming the fighter stands still until the key is pressed again, and a key pressed during the countdown works; (e) kill the server → the message stays, no error storm in the console; (f) an ordinary two-person room: closing the socket behaves as before; (g) the TV tab loses its socket during a tournament → comes back as a viewer with the current bracket.
- [ ] **Step 3:** Run `npm test` and the network runs. Expected: all pass.
- [ ] **Step 4:** Commit `Rejoin a tournament automatically after a drop`.

---

### Task 6: Champion screen and picture

**Files:**
- Create: `client/src/cup-card.js`
- Modify: `client/src/cup-view.js`, `client/src/main.js`, `client/index.html`, `client/tournament.css`, `scripts/test_tournament.mjs`

**Interfaces — Produces:**

```js
export function cupCardFileName(cup)                    // 'gymo-giai-dau-<fighterId>-<n>-nguoi.png'
export function drawCupCard(canvas, { cup, images })    // 1080×1080, same frame and fonts as drawResultCard
```

Move `fitText` out of `result-card.js` as a named export and use it in both.

- Champion step: portrait, `NHÀ VÔ ĐỊCH`, name, `Á quân: …` when there is one, full bracket, **LƯU ẢNH** for everybody except the TV, **KẾT THÚC GIẢI** for the organizer, seconds left. No champion → `GIẢI KẾT THÚC, KHÔNG CÓ NHÀ VÔ ĐỊCH`, no picture button.
- The cup object used for the picture is kept when the step appears, so saving still works after the room returns to normal (reuse `card-toast`).

- [ ] **Step 1:** Write a failing test for `cupCardFileName` (`dat`, 8 entrants → `gymo-giai-dau-dat-8-nguoi.png`). Run it. Expected: module not found.
- [ ] **Step 2:** Implement. Run `npm test`. Expected: exit 0.
- [ ] **Step 3:** Look at the screen at the five sizes of Task 4 and at the saved picture with 3, 5 and 8 people, long names, no runner-up, and no champion.
- [ ] **Step 4:** Commit `Crown the champion and save the bracket picture`.

---

## After the last task

- `npm test`, `test_ws.mjs`, `test_ws.mjs --full`, `test_ws.mjs --full --queue`, `test_arena_ws.mjs`, `test_tournament_ws.mjs`: the network runs in parallel on their own ports. Expected: all exit 0. Run `test_tournament_ws.mjs` three times in a row to catch timing luck.
- `git diff --stat <first commit>^ -- shared/engine.js shared/fighters.js shared/constants.js` shows only cache tags.
- One full tournament with 8 socket clients and default times in the browser as TV: note the total time against the spec's 21–38 minutes estimate, using CPU-like clients. Run it in the background while the final review reads the code.
- One independent review of the whole range, on the most capable model, with the Review Focus above.
- Not testable here: locking the screen on a real iPhone and Android phone. Say so in the final message.
