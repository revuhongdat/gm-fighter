# Thoại theo cặp, danh hiệu, sàn mới – Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mỗi trận có đối thoại theo vai trò, danh hiệu cho cả hai người kèm ảnh lưu được, và một trong 4 sàn.

**Architecture:** Ba module dữ liệu thuần trong `shared/` (thoại, danh hiệu, sàn), máy chủ và trình duyệt cùng dùng. Engine đếm số liệu trận và phát lời thoại; bên tạo trận (trình duyệt hoặc máy chủ) chọn thoại và sàn. Phần hình chỉ đọc kết quả.

**Tech Stack:** JavaScript ES modules, Node 24, Canvas 2D, `ws`. Test là script Node dùng `node:assert`.

**Spec:** `docs/superpowers/specs/2026-12-26-match-personality-design.md`

## Global Constraints

- Không đổi luật đánh, CPU hay chỉ số tướng. `simulate_balance.mjs 20` phải ra đúng số trận thắng của từng tướng như trước khi làm.
- `new FightingEngine(p1, p2)` không có tham số thứ ba phải chạy y như cũ, và engine không gọi thêm `Math.random`.
- Không thêm thư viện. `getSnapshot()` không bỏ trường nào.
- Chữ hiển thị và chú thích mã bằng tiếng Việt. Câu thoại, tên danh hiệu và mốc chép đúng theo spec.
- Đổi mã chống lưu đệm `?v=combat1` thành `?v=match1` ở mọi import và thẻ trong `client/` và `shared/`; giữ `network.js?v=rooms1`.
- Làm trên nhánh `feat/match-personality`, không commit thẳng vào `main`.

## Review Focus

1. Hai người cùng chọn một tướng: Dev và CSKH vẫn đối đáp, các vai trò khác dùng câu chào cũ, không lỗi (Task 1).
2. Hiệp hoà hoặc K.O. cùng lúc rồi đấu lại: số liệu danh hiệu cộng dồn, không mất (Task 2).
3. Khán giả vào giữa trận hoặc ngay lúc hết trận: thấy đúng sàn và đúng danh hiệu (Task 2, 4).
4. Chủ phòng rời đi, người còn lại lên làm chủ: đổi được sàn, giữ lựa chọn cũ (Task 4).
5. Bấm Lưu ảnh nhiều lần hoặc khi ảnh sàn chưa tải xong: không treo, ảnh vẫn có nội dung (Task 3).

## Các file

| File | Trách nhiệm |
|---|---|
| `shared/dialogue.js` (mới) | Câu thoại và hàm chọn |
| `shared/awards.js` (mới) | Đếm số liệu và chọn danh hiệu |
| `shared/stages.js` (mới) | Danh sách sàn và hàm chọn |
| `shared/engine.js` | Phát lời thoại, đếm số liệu, trả danh hiệu |
| `server/index.js` | Chọn thoại và sàn cho phòng mạng |
| `client/src/result-card.js` (mới) | Vẽ và tải ảnh kết quả |
| `client/src/main.js`, `renderer.js`, `index.html`, `*.css` | Nút chọn sàn, màn kết quả |
| `scripts/test_match.mjs` (mới) | Test ba module và engine |
| `scripts/test_ws.mjs` | Kiểm tra sàn và danh hiệu qua mạng |

---

### Task 1: Thoại theo cặp

**Files:** Create `shared/dialogue.js`, `scripts/test_match.mjs`; Modify `shared/engine.js`, `client/src/main.js`, `server/index.js`, `package.json`

**Interfaces – Produces:**
- `pickDialogue(p1Id, p2Id, random = Math.random): { first: 'p1' | 'p2', open: string, reply: string } | null`
- `FIGHTER_LINES`: đối tượng, khoá là hai mã tướng xếp theo bảng chữ cái nối bằng `|` (ví dụ `'dat|hoang'`), giá trị `{ first: <mã tướng>, open, replies: string[] }`. Ban đầu rỗng.
- `new FightingEngine(p1Id, p2Id, { dialogue = null } = {})`

- [ ] **Step 1: Ghi mốc cân bằng.** Chạy `node scripts/simulate_balance.mjs 20`, lưu bảng vào thư mục tạm của kế hoạch để so ở Task 6.
- [ ] **Step 2: Viết test** trong `scripts/test_match.mjs`, dùng cùng kiểu hàm `test()` như `test_combat.mjs`:
  - `đủ 23 cặp vai trò`: với mọi cặp tướng khác nhau trong `FIGHTER_LIST`, `pickDialogue` trả về khác `null`, `open` và `reply` không rỗng.
  - `người mở lời theo vai trò`: `pickDialogue('hoang', 'thanh').first === 'p2'`, `pickDialogue('thanh', 'hoang').first === 'p1'`, cả hai có `open === 'Khách báo lỗi lần thứ mười rồi!'` và `reply === 'Ctrl F5 chưa?'`.
  - `chọn câu đáp`: `pickDialogue('dat', 'gam', () => r).reply` với r = 0; 0,5; 0,99 lần lượt là ba câu đáp của QA theo thứ tự trong spec.
  - `trùng tướng`: `('dat','dat')` có `first === 'p1'`; `('gam','gam')` trả về `null`.
  - `câu riêng được ưu tiên`: thêm tạm `FIGHTER_LINES['dat|hoang']`, kiểm tra kết quả ở cả hai thứ tự P1/P2, rồi xoá.
  - `đối đáp trong trận`: engine nhận dialogue `{ first: 'p2', open: 'A', reply: 'B' }`. Khung 1: `p2.quoteText === 'A'`, `p1.quoteText === ''`. Khung 53: p1 vẫn rỗng. Khung 55: `p1.quoteText === 'B'`, p2 vẫn `'A'`. Khung 160: p2 rỗng.
  - `hiệp sau dùng câu chào cũ`: gọi `startRound()` khi `round = 2` → hai bên có `quotes.intro` của mình.
  - `không truyền thoại thì như cũ`: hai bên có `quotes.intro` ngay khung 1.
- [ ] **Step 3:** Thêm `&& node scripts/test_match.mjs` vào `npm test`. Chạy `node scripts/test_match.mjs`. Expected: FAIL vì chưa có `shared/dialogue.js`.
- [ ] **Step 4: Viết `shared/dialogue.js`** với đủ 23 dòng của spec. Vai trò lấy từ `getFighterConfig(id).role`.
- [ ] **Step 5: Sửa engine.** Câu đáp chờ 54 khung kể từ đầu hiệp 1, đếm trong cùng vòng lặp đang giảm `quoteTimer`. Nếu người đáp đang nói câu khác vì trúng đòn thì bỏ câu đáp.
- [ ] **Step 6: Nối vào nơi tạo trận:** `startLocalMatch()` ở `main.js` và `startRoomMatch()` ở `server/index.js` truyền `{ dialogue: pickDialogue(...) }`. Đổi mã chống lưu đệm.
- [ ] **Step 7: Chạy** `npm test`. Expected: mọi dòng PASS.
- [ ] **Step 8: Xem trong trình duyệt** ở 1024×768 và 375×812, cặp Hoàng – Thanh và cặp Linh – Thuỷ: hai bong bóng không đè nhau, không tràn khung.
- [ ] **Step 9: Commit** `Give each matchup its own opening exchange`

### Task 2: Đếm số liệu và danh hiệu

**Files:** Create `shared/awards.js`; Modify `shared/engine.js`, `scripts/test_match.mjs`

**Interfaces – Produces:**
- `createStats(): { p1: Stats, p2: Stats }`, `Stats = { punch, kick, sweep, throw, projectile, block, jump, combo, lowestWinHp, highestWinHp }`; hai trường cuối là `null` khi chưa thắng hiệp nào
- `recordEvents(stats, events, fighters): void`
- `pickAwards(stats, winnerSlot): { p1: Award, p2: Award }`, `Award = { id, label, detail }`
- `engine.stats`; `getSnapshot().awards` là `null` cho tới `MATCH_OVER`

- [ ] **Step 1: Viết test:**
  - `đếm từ sự kiện`: sự kiện `hit` của p1 với `move` lần lượt `punch, kick, sweep, throw, projectile`, `combo` tới 5, cùng `block` của p2 và `jump` của p1 → từng ô bằng đúng số đã gửi, `combo === 5`.
  - `mốc`: 5 cú quét → không có Vua quét sàn; 6 cú → "Vua quét sàn", detail "Quét trúng 6 cú".
  - `lấy điểm cao nhất`: quét 12, đá 45 → Vua quét sàn.
  - `không trùng`: cả hai quét 12 → người thắng nhận Vua quét sàn, người thua nhận danh hiệu khác.
  - `mặc định`: số liệu bằng 0 → "Nhân viên của tháng" và "Bao cát của tháng".
  - `lội ngược dòng`: thắng hiệp khi còn 36 máu → "Lội ngược dòng"; 37 máu → không.
  - `không một vết xước`: thắng hiệp khi còn 288 máu → có; 287 → không.
  - `đấu lại không mất số liệu`: tăng `engine.stats.p1.sweep` lên 3, gọi `startRound()` → vẫn 3; gọi `resetMatch()` → 0.
  - `trong trận thật`: hai CPU Khó đánh tới hết trận → `awards` là `null` ở mọi khung trước `MATCH_OVER`, sau đó có hai danh hiệu khác nhau.
- [ ] **Step 2: Chạy** `node scripts/test_match.mjs`. Expected: FAIL vì chưa có `shared/awards.js`.
- [ ] **Step 3: Viết `shared/awards.js`**, bảng mốc là một mảng theo đúng thứ tự trong spec.
- [ ] **Step 4: Sửa engine.** Đổi tên thân hàm `step` hiện tại thành `advance`; `step(rawInputs)` gọi `advance`, rồi `recordEvents`, rồi trả về sự kiện. `stats` tạo mới trong `resetMatch`, không tạo trong `startRound`. Danh hiệu tính một lần khi vào `MATCH_OVER`.
- [ ] **Step 5: Chạy** `npm test`. Expected: mọi dòng PASS.
- [ ] **Step 6: Đo độ đa dạng** bằng script tạm: mọi cặp tướng, 2 trận mỗi cặp, chạy song song ba kiểu Khó–Khó, Vừa–Vừa, Dễ–Vừa. Expected: không danh hiệu nào vượt 35% tổng số; hai danh hiệu mặc định cộng lại dưới 60%. Lệch thì chỉnh mốc, sửa cả bảng trong spec và ghi số đo vào commit.
- [ ] **Step 7: Commit** `Award both players a title after each match`

### Task 3: Màn kết quả và ảnh

**Files:** Create `client/src/result-card.js`; Modify `client/index.html`, `client/src/main.js`, `client/style.css`, `client/touch.css`

**Interfaces:**
- Consumes: `state.awards` (Task 2), `renderer.images`
- Produces: `drawResultCard(canvas, { state, names, images }): void`, `cardFileName(state): string`

- [ ] **Step 1: Viết test** `tên file ảnh` trong `test_match.mjs`: Đạt thắng Hoàng 2–1 → `gymo-dat-2-1-hoang.png`; Hoàng ở P2 thắng 2–0 → `gymo-hoang-2-0-dat.png`. `result-card.js` không đụng tới `document` khi được import, để Node chạy được.
- [ ] **Step 2: Chạy** `node scripts/test_match.mjs`. Expected: FAIL vì chưa có file.
- [ ] **Step 3: Viết `result-card.js`**: ảnh 1080×1080, nội dung theo spec. Thiếu ảnh nào thì tô nền tối ở chỗ đó. Chờ `document.fonts.ready` ở phía gọi.
- [ ] **Step 4: Sửa màn kết quả:** thêm `#match-awards` gồm hai ô (tên người chơi, danh hiệu, dòng giải thích), thêm `#btn-save-card` "LƯU ẢNH", ẩn với khán giả. Nút tạm khoá trong lúc tạo ảnh.
- [ ] **Step 5: Chạy** `npm test`. Expected: PASS.
- [ ] **Step 6: Xem trong trình duyệt** ở 1024×768, 375×812, 812×375, 667×375 và chế độ TV: hai danh hiệu và mọi nút nằm trọn trong màn, nút cảm ứng cao từ 44px, không lỗi console. Tải ảnh, mở ra xem: chữ tiếng Việt đủ dấu, tên dài 20 ký tự không tràn.
- [ ] **Step 7: Commit** `Show titles on the result screen and save them as an image`

### Task 4: Chọn sàn

**Files:** Create `shared/stages.js`; Modify `client/src/main.js`, `client/src/renderer.js`, `client/index.html`, `client/style.css`, `client/mobile-lobby.css`, `server/index.js`, `scripts/test_match.mjs`, `scripts/test_ws.mjs`

**Interfaces – Produces:**
- `STAGES: { id, name, image }[]`, `RANDOM_STAGE = 'random'`; ban đầu chỉ có `gymo`, ba sàn còn lại thêm ở Task 5
- `isStageChoice(value): boolean`, `pickStage(choice, previousId = null, random = Math.random, stages = STAGES): string`
- `renderer.loadAssets(ids, stageId)`; `renderer.stageId`
- Tin nhắn `{ type: 'select_stage', stage }` từ P1 khi chưa đấu; `room_update.stage` là lựa chọn; `match_started.stage` là sàn đã chọn, gửi cả cho người vào giữa trận

- [ ] **Step 1: Viết test** trong `test_match.mjs`, truyền danh sách 4 sàn giả cho `pickStage`:
  - `ngẫu nhiên không lặp`: 200 lần gọi liên tiếp với `'random'`, truyền sàn trước đó → không lần nào trùng sàn liền trước, đủ cả 4 sàn xuất hiện.
  - `chỉ có một sàn`: danh sách 1 sàn, sàn trước là chính nó → trả về sàn đó.
  - `giá trị lạ`: `isStageChoice('constructor') === false`, `pickStage('constructor')` trả về một sàn có thật.
- [ ] **Step 2: Viết test mạng** trong `test_ws.mjs`: P1 gửi `select_stage` `gymo` → `room_update.stage === 'gymo'`; P2 gửi `random` → không đổi; P1 gửi `'constructor'` → không đổi; `match_started.stage === 'gymo'` ở cả P1 lẫn TV.
- [ ] **Step 3: Chạy** `node scripts/test_match.mjs`. Expected: FAIL vì chưa có `shared/stages.js`.
- [ ] **Step 4: Viết `shared/stages.js`** và sửa máy chủ. `room.stageChoice` thuộc về phòng, nên còn nguyên khi đổi chủ. `room.stageId` là sàn trận gần nhất.
- [ ] **Step 5: Sửa giao diện:** nút `#btn-stage` hiện "Sàn: <tên>", bấm để đổi vòng `random → từng sàn → random`. Lưu ở `localStorage` khoá `gymo-stage` khi chơi tại chỗ. Khách trong phòng thấy nút bị khoá. Nút ẩn khi `STAGES.length < 2`. `renderer` vẽ và ảnh kết quả dùng đúng sàn đang đấu.
- [ ] **Step 6: Chạy** `npm test`, rồi mở máy chủ tạm và chạy `node scripts/test_ws.mjs`. Expected: PASS.
- [ ] **Step 7: Xem trong trình duyệt** với danh sách sàn tạm có 2 mục: ở 375×812, 812×375, 667×375, cả ba kiểu chơi (CPU, 2 người, phòng mạng có bật CPU), nút Bắt đầu nằm trọn trong màn. Bỏ mục tạm sau khi xem.
- [ ] **Step 8: Commit** `Let players choose the stage`

### Task 5: Ba ảnh sàn

**Cần có trước:** ba file ảnh theo mục "Yêu cầu ảnh" của spec. Chưa có ảnh thì bỏ qua task này, làm Task 6, và báo chủ dự án.

**Files:** Create `client/assets/stage_meeting.jpg`, `stage_pantry.jpg`, `stage_elevator.jpg`; Modify `shared/stages.js`, `scripts/test_match.mjs`

- [ ] **Step 1: Viết test** `ảnh sàn có thật`: `STAGES` có 4 mục theo bảng trong spec; mỗi file tồn tại, bắt đầu bằng byte `FF D8`, tối đa 300 KB, kích thước đọc từ đầu file JPG là 1280×720.
- [ ] **Step 2: Chạy** `node scripts/test_match.mjs`. Expected: FAIL vì `STAGES` chỉ có 1 mục.
- [ ] **Step 3: Thêm ảnh** đã cắt về 1280×720 và nén, rồi thêm ba mục vào `STAGES`.
- [ ] **Step 4: Xem từng sàn trong trình duyệt** với Triều (áo tối) đấu Uyên (áo sáng): cả hai nổi rõ trên nền, chân đứng trên sàn chứ không trên tường, thanh máu dễ đọc. Gửi ảnh chụp ba sàn cho chủ dự án.
- [ ] **Step 5: Chạy** `npm test`. Expected: PASS. **Commit** `Add meeting room, pantry and elevator stages`

### Task 6: Kiểm tra cuối

- [ ] **Step 1:** Chạy song song `npm test`, `node scripts/simulate_balance.mjs 20`, `node scripts/simulate_balance.mjs 1 --bots`, và ba kiểu `test_ws.mjs` (thường, `--full`, `--full --queue`), mỗi kiểu một máy chủ ở cổng riêng. Expected: tất cả PASS; số trận thắng của từng tướng trùng với mốc ở Task 1.
- [ ] **Step 2:** Trong `--full`, sau `MATCH_OVER` kiểm tra TV nhận `awards` giống P1 và hai danh hiệu khác nhau.
- [ ] **Step 3:** Chơi trọn một trận tại chỗ và một trận qua phòng mạng trong trình duyệt, gồm một khán giả vào giữa trận. Expected: đúng thoại, đúng sàn, đúng danh hiệu, lưu được ảnh, không lỗi console.
- [ ] **Step 4: Commit** nếu có thay đổi: `Check titles and stages over the network`
