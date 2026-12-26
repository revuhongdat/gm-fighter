# Sàn đấu văn phòng – Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Khi có người chờ, người thắng giữ ghế và làm chủ phòng, người thua về cuối hàng, trận kế tiếp tự bắt đầu, TV cho biết ai đang thắng và ai lên tiếp.

**Architecture:** Luật đổi ghế, chuỗi thắng và kết thúc giờ nghỉ là hàm thuần trong `server/arena.js`. `server/index.js` gọi các hàm đó, giữ một hẹn giờ cho mỗi phòng và gửi trạng thái qua `room_update`. Trình duyệt chỉ hiển thị trạng thái nhận được và tự đếm lùi từ số giây máy chủ gửi.

**Tech Stack:** JavaScript ES modules, Node 24, Express, `ws`, Canvas 2D. Test là script Node dùng `node:assert`.

**Spec:** `docs/superpowers/specs/2026-12-26-office-arena-design.md`

## Global Constraints

- Luôn thắng 2 hiệp. Không đổi luật đánh, CPU, chỉ số tướng hay mốc danh hiệu. `simulate_balance.mjs 20` phải giống hệt trước khi làm.
- Kết quả 8 giây, nghỉ 15 giây, hiện chuỗi từ 2 trận, báo chặn chuỗi từ 3 trận, TV hiện tối đa 3 tên chờ.
- Không có ai chờ thì mọi thứ như cũ: **ĐẤU LẠI**, **CHỌN TƯỚNG**, không đổi ghế, không đếm ngược.
- Không thêm thư viện. Chữ hiển thị và chú thích mã bằng tiếng Việt, chép đúng theo spec.
- Tên người chơi chỉ đưa vào trang bằng `textContent` hoặc canvas.
- Tin mạng ghi số giây còn lại, không ghi giờ.
- Đổi `?v=match1` thành `?v=arena1` ở mọi file trong `client/` và `shared/`; giữ `network.js?v=rooms1`.
- Làm và commit thẳng trên `main` theo yêu cầu của chủ dự án. Chỉ đẩy lên GitHub khi được bảo.
- Repo không có `node_modules`: test qua mạng chạy trong một bản sao có sẵn `ws` và `express`.

## Review Focus

1. Người thắng ngồi P2: sang P1, giữ đúng chuỗi, tướng và ảnh kết quả của mình (Task 1, 2).
2. Có người vào hoặc rời hàng ngay lúc màn kết quả đang đếm: đồng hồ bật hoặc tắt đúng, không đổi ghế hai lần (Task 2).
3. Phòng bị xoá hoặc trận bắt đầu khi hẹn giờ còn chạy: hẹn giờ cũ không làm gì nữa (Task 2).
4. Nhiều người vắng mặt liên tiếp trong hàng: gọi lần lượt tới người có mặt, hết người thì về phòng thường (Task 2).
5. Người vào xem giữa giờ nghỉ, hoặc điện thoại vừa bị hạ từ người chơi xuống hàng chờ: thấy đúng màn giới thiệu, đúng số giây, không còn nút của người chơi (Task 3, 4).

## Các file

| File | Trách nhiệm |
|---|---|
| `server/arena.js` (mới) | Luật thuần: đổi ghế, chuỗi, kết thúc giờ nghỉ |
| `server/index.js` | Đồng hồ, chỗ ngồi, tin mạng |
| `shared/engine.js` | Nhận độ dài hiệp khi tạo trận |
| `scripts/test_arena.mjs` (mới) | Test luật thuần, nằm trong `npm test` |
| `scripts/test_arena_ws.mjs` (mới) | Tự chạy máy chủ với giờ ngắn, test nhiều vòng |
| `scripts/test_ws.mjs` | Đoạn `--queue` theo luật mới |
| `client/index.html`, `client/src/main.js`, `client/*.css` | Đếm ngược, chuỗi, màn giới thiệu trận |

---

### Task 1: Luật giữ ghế

**Files:**
- Create: `server/arena.js`, `scripts/test_arena.mjs`
- Modify: `package.json` (thêm `node scripts/test_arena.mjs` vào `test`)

**Interfaces:**
- Produces:
  - `RESULT_SECONDS = 8`, `BREAK_SECONDS = 15`, `BROKEN_STREAK_MIN = 3`
  - `rotateSeats({ p1, p2, queue, winnerSlot }) → { p1, p2, queue }`. Phần tử là giá trị bất kỳ, `p2: null` nghĩa là CPU. Không sửa mảng đầu vào.
  - `applyResult({ p1, p2 }, winnerSlot, vsCpu) → { p1, p2, broken }`. Hai số chuỗi mới, `broken` là chuỗi vừa bị chặn nếu từ 3 trở lên, còn lại là 0.
  - `breakOutcome({ p1Ready, p2Ready, p2Responded, timeUp }) → 'start' | 'skip' | 'wait'`

- [ ] **Step 0:** Trước khi sửa gì, lưu kết quả `node scripts/simulate_balance.mjs 20` ra một file ngoài git để so ở Task 2 và 4.
- [ ] **Step 1: Viết test hỏng**

```js
const seats = (winnerSlot, queue, p2 = 'B') => rotateSeats({ p1: 'A', p2, queue, winnerSlot });
assert.deepEqual(seats('p1', ['C', 'D']), { p1: 'A', p2: 'C', queue: ['D', 'B'] });
assert.deepEqual(seats('p2', ['C', 'D']), { p1: 'B', p2: 'C', queue: ['D', 'A'] });
assert.deepEqual(seats('p2', ['C']), { p1: 'B', p2: 'C', queue: ['A'] });
assert.deepEqual(seats('p2', []), { p1: 'A', p2: 'B', queue: [] });
// CPU luôn nhường chỗ, thắng hay thua.
for (const w of ['p1', 'p2']) assert.deepEqual(seats(w, ['C'], null), { p1: 'A', p2: 'C', queue: [] });

assert.deepEqual(applyResult({ p1: 2, p2: 0 }, 'p1', false), { p1: 3, p2: 0, broken: 0 });
assert.deepEqual(applyResult({ p1: 4, p2: 0 }, 'p2', false), { p1: 0, p2: 1, broken: 4 });
assert.deepEqual(applyResult({ p1: 2, p2: 0 }, 'p2', false), { p1: 0, p2: 1, broken: 0 });
assert.deepEqual(applyResult({ p1: 5, p2: 0 }, 'p2', true), { p1: 5, p2: 0, broken: 0 });

const base = { p1Ready: false, p2Ready: false, p2Responded: false, timeUp: false };
assert.equal(breakOutcome(base), 'wait');
assert.equal(breakOutcome({ ...base, p1Ready: true, p2Responded: true }), 'wait');
assert.equal(breakOutcome({ ...base, p1Ready: true, p2Ready: true, p2Responded: true }), 'start');
assert.equal(breakOutcome({ ...base, p2Responded: true, timeUp: true }), 'start');
assert.equal(breakOutcome({ ...base, p1Ready: true, timeUp: true }), 'skip');
```

- [ ] **Step 2:** Run `node scripts/test_arena.mjs`. Expected: lỗi không tìm thấy `server/arena.js`.
- [ ] **Step 3:** Viết `server/arena.js` theo Interfaces.
- [ ] **Step 4:** Run `npm test`. Expected: mọi script in ✅, thoát 0.
- [ ] **Step 5:** Commit `Add winner-stays seat rules`.

---

### Task 2: Phòng tự chạy vòng đấu

**Files:**
- Modify: `server/index.js`, `shared/engine.js` (constructor và `roundTimer` đầu hiệp), `scripts/test_ws.mjs` (đoạn `--queue`)
- Create: `scripts/test_arena_ws.mjs`

**Interfaces:**
- Consumes: toàn bộ Produces của Task 1.
- Produces:
  - `new FightingEngine(p1, p2, { dialogue, roundTime })`, `roundTime` mặc định `ROUND_TIME`.
  - Biến môi trường chỉ dùng khi test: `ARENA_RESULT_SECONDS`, `ARENA_BREAK_SECONDS`, `ROUND_SECONDS`.
  - `room_update` thêm `arena: { step: 'result' | 'break' | null, secondsLeft, next: string[], waiting }`, `players.p1.streak`, `players.p2.streak` (CPU là 0), và `broken: { by, from, count } | null` với `by`, `from` là tên người chơi. `next` có tối đa 3 tên, `waiting` là tổng số người chờ, `secondsLeft` là số lẻ, bằng 0 khi `step` là `null`.
  - `joined` thêm `missedTurn: true` khi người vừa được gọi bị mất lượt.

**Quy tắc cài đặt:**
- Chuỗi nằm trên đối tượng người chơi `room.players[slot].streak`, đi theo người khi đổi ghế. Người từ hàng chờ lên bắt đầu từ 0.
- Tướng gần nhất nằm trên `ws._gymoMeta.fighterId`, còn nguyên khi thành khán giả. Chưa có thì là `hoang`.
- `room.arena = { step, endsAt, p2Responded }` và một `room.arenaTimer`. Một hàm `clearArena(room)` xoá cả hai, được gọi khi bắt đầu trận, khi đổi bước và khi xoá phòng.
- Một hàm `syncArena(room)`: đang ở `MATCH_OVER`, có hàng chờ và chưa có bước nào thì bắt đầu bước `result`; hàng chờ trống khi đang `result` thì xoá bước. Gọi khi trận vừa kết thúc và mỗi khi hàng chờ đổi.
- Khi trận kết thúc: gửi `game_state` cuối trước, rồi `applyResult`, `syncArena`, `publishLobby`. Mỗi trận chỉ cộng chuỗi một lần.
- Hết bước `result` hoặc P1 gửi `rematch` / `back_to_lobby`: `rotateSeats`, gửi `joined` cho những người đổi vai hoặc đổi ghế, rồi vào bước `break`. P2 gửi hai lệnh này khi có hàng chờ thì bị bỏ qua, như hiện nay.
- Trong bước `break`: `select_fighter` hoặc `toggle_ready` của P2 đặt `p2Responded`. Mỗi thay đổi gọi `breakOutcome`. `start_match` và `back_to_lobby` bị bỏ qua.
- `'skip'`: P2 thành khán giả ngoài hàng chờ và nhận `missedTurn`, gọi người kế tiếp rồi đếm lại. Không còn ai thì `clearArena`, phòng về trạng thái thường.
- Có người rời ghế giữa trận, lúc kết quả hoặc lúc nghỉ: giữ cách nhường P1 hiện có, gọi người kế tiếp. Đủ hai người thì vào `break` mới, thiếu người thì `clearArena`. Chuỗi của người ở lại không đổi.
- `join_room` không phải khán giả, khi phòng đủ người hoặc đang đấu CPU: thành khán giả và vào luôn hàng chờ.

- [ ] **Step 1: Viết `scripts/test_arena_ws.mjs`.** Script tự chạy `server/index.js` bằng `spawn` ở cổng riêng với `ARENA_RESULT_SECONDS=1`, `ARENA_BREAK_SECONDS=2`, `ROUND_SECONDS=3`, và tắt máy chủ khi xong hoặc khi lỗi. Người cần thắng đi tới và đá, người kia đứng yên. Các ca, mỗi ca một phòng, chạy song song:

| Ca | Kiểm tra |
|---|---|
| Hai vòng tự chạy | A, B đánh, C, D chờ. B (P2) thắng: B nhận `joined` P1, C nhận P2, hàng là D rồi A. C chọn tướng `an`. Không ai gửi `start_match` hay `rematch`, vẫn có `match_started` thứ hai với tên B và C, `p2FighterId` là `an`. B thắng tiếp: `players.p1.streak` là 2 |
| Sẵn sàng sớm | Cả hai `toggle_ready` thì `match_started` đến trước khi hết giờ nghỉ. `start_match` trong lúc nghỉ không có tác dụng |
| Vắng mặt | C và D không gửi gì: C nhận `missedTurn`, tới D cũng vậy, tới người thua cũ. Người này chọn tướng thì trận bắt đầu |
| Hết người | Hàng chỉ có người vắng mặt và người thua cũ đã thoát: `arena.step` về `null`, P1 vẫn ở phòng |
| Vào hàng muộn | Màn kết quả không có ai chờ thì `step` là `null`. Khán giả `join_queue` thì `step` là `result`. `leave_queue` thì lại `null` |
| Rời giữa trận | A có chuỗi 1, B thoát giữa trận, C đang chờ: A vẫn P1, chuỗi 1, C lên P2, `step` là `break` |
| Chủ phòng thoát lúc nghỉ | P2 thành P1, người kế tiếp thành P2, đếm lại |
| Vào phòng đủ người | `join_room` vai `player` nhận `queue_status` vị trí 1. Vai `spectator` nhận vị trí 0 |
| Vào xem lúc nghỉ | `room_update` đầu tiên có `step: 'break'`, `0 < secondsLeft <= 2`, `next` đúng thứ tự |
| Đấu CPU | Người chơi thắng hay thua CPU: chuỗi không đổi, có người chờ thì vẫn giữ P1 |
| Xoá phòng khi đang đếm | Mọi người thoát lúc `result` và lúc `break`: `/healthz` vẫn trả `ok` sau 3 giây |

- [ ] **Step 2:** Run `node scripts/test_arena_ws.mjs`. Expected: hỏng ở ca đầu vì chưa có `arena`, và không để lại tiến trình máy chủ nào.
- [ ] **Step 3:** Thêm `roundTime` vào engine, rồi sửa `server/index.js` theo quy tắc cài đặt.
- [ ] **Step 4:** Sửa đoạn `--queue` của `test_ws.mjs`: sau `rematch`, người thua cũng vào hàng, nên `lobby.queueCount` là 2, `tv` ở vị trí 1, `p2` ở vị trí 2. Sửa câu in cuối đoạn cho đúng luật mới.
- [ ] **Step 5:** Chạy song song: `npm test`, `node scripts/test_arena_ws.mjs`, `test_ws.mjs` ở ba kiểu (không tham số, `--full`, `--full --queue`), `node scripts/simulate_balance.mjs 20`. Expected: tất cả thoát 0, cân bằng giống hệt bản lưu trước khi làm.
- [ ] **Step 6:** Commit `Keep the winner on stage and start the next match automatically`.

---

### Task 3: Màn kết quả, chọn tướng và chuỗi thắng

**Files:**
- Modify: `client/index.html`, `client/src/main.js`, `client/style.css`, `client/touch.css`, `client/mobile-lobby.css`; mã chống lưu đệm ở mọi file

**Interfaces:**
- Consumes: `arena`, `streak`, `broken`, `missedTurn` từ Task 2.
- Produces:
  - `appState.arena = { step, endsAt, next, waiting }`, `endsAt` tính từ `performance.now()` của máy đang xem.
  - `secondsLeft() → số nguyên >= 0`, làm tròn lên.
  - `renderArena()`: cập nhật mọi chữ phụ thuộc sàn đấu, được gọi khi có `room_update`, `queue_status` và mỗi 250 ms khi đang có bước.
  - `hudNames() → { p1, p2 }`: `appState.netNames` kèm ` 🔥 n` khi chuỗi từ 2. Chỉ truyền cho `renderer.render`; danh hiệu và ảnh kết quả vẫn dùng `netNames`.

- [ ] **Step 1:** Màn kết quả thêm `#match-broken` và `#match-next`:
  - `#match-broken`: `{by} chặn chuỗi {count} trận của {from}`, ẩn khi `broken` là `null`.
  - `#match-next`: `Trận kế tiếp sau {n}`, chỉ hiện ở bước `result`, cả trên TV.
  - `#btn-rematch` là **TIẾP LUÔN** cho P1 khi có người chờ, thay cho **TRẬN KẾ TIẾP**.
- [ ] **Step 2:** Màn chọn tướng ở bước `break`: ẩn `#btn-start-match` và công tắc CPU. `#select-hint` là `Trận bắt đầu sau {n}`. P2 chưa chọn gì thì là `Chọn tướng hoặc bấm SẴN SÀNG để nhận lượt · {n}`, chữ nổi bật.
- [ ] **Step 3:** Truyền `hudNames()` cho hai chỗ gọi `renderer.render`. Hết bước hoặc rời phòng thì dừng nhịp 250 ms và xoá `appState.arena`.
- [ ] **Step 4:** Đổi `?v=match1` thành `?v=arena1`. Run `grep -rn "v=match1" client shared`. Expected: không còn dòng nào.
- [ ] **Step 5: Xem trong trình duyệt** với bản sao có giờ ngắn, ở 375×812, 812×375, 667×375, 1024×768:
  - Người thắng từ P2 và người thua đều thấy đúng màn, đúng nút, vẫn lưu được ảnh trận vừa rồi.
  - Đếm ngược hiện ở mọi cỡ màn, mọi nút nằm trong màn hình.
  - Tên 20 ký tự kèm `🔥 12` không tràn khỏi thanh máu.
  - Hai người không có ai chờ: màn kết quả và chọn tướng giống trước.
  - Console không có lỗi.
- [ ] **Step 6:** Run `npm test`. Expected: thoát 0. Commit `Show the countdown and win streak to players`.

---

### Task 4: TV và người chờ

**Files:**
- Modify: `client/index.html`, `client/src/main.js`, `client/style.css`, `client/touch.css`

**Interfaces:**
- Consumes: `appState.arena`, `secondsLeft()`, `renderArena()` từ Task 3.

- [ ] **Step 1:** Thêm `#next-match-panel` trong `#stage-frame`, chỉ hiện với khán giả ở bước `break`, theo khung hình ở mục 5 của spec:
  - Tiêu đề `TRẬN KẾ TIẾP · {n}`.
  - Mỗi bên: ảnh `assets.portrait`, tên người chơi, `🔥 n` khi chuỗi từ 2, `ĐÃ SẴN SÀNG` hoặc `ĐANG CHỌN…`.
  - `Sau đó: Minh · Lan · Hà · +2 người`, ẩn khi không có ai chờ.
  - `Vào phòng bằng mã {code}`.
- [ ] **Step 2:** Thêm `#tv-next` vào `#tv-live-badge`: `Kế tiếp: {next[0]}` khi đang đánh, ẩn khi không có ai chờ. Người đang đứng đầu hàng thấy `Sắp tới lượt bạn`.
- [ ] **Step 3:** Khi nhận `missedTurn`, màn giới thiệu có thêm dòng `Bạn đã lỡ lượt. Bấm Vào hàng chờ để xếp lại.` Dòng này mất khi vào hàng, rời phòng hoặc trận bắt đầu.
- [ ] **Step 4: Xem trong trình duyệt** ở 1920×1080, 812×375, 375×812:
  - Đổi tướng hoặc sẵn sàng thì TV đổi theo ngay. Vào xem giữa giờ nghỉ thấy đúng số giây.
  - 0, 1, 3 và 5 người chờ; tên 20 ký tự; tên có `<b>` hiện nguyên văn.
  - `#tv-next` không che thanh máu, và nút hàng chờ bấm được trên điện thoại.
  - Hết giờ nghỉ thì màn giới thiệu biến mất cùng lúc trận bắt đầu.
- [ ] **Step 5:** Chạy lại toàn bộ lệnh ở Task 2 Step 5. Expected: tất cả thoát 0, cân bằng giống hệt.
- [ ] **Step 6:** Commit `Introduce the next match on the TV`.

---

Sau Task 4: một lượt rà soát độc lập trên toàn bộ thay đổi, theo mục Review Focus.
