# Nền combat – Kế hoạch triển khai

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chặn lặp đòn vô hạn, làm đỡ đòn có rủi ro, thêm đòn vật và tăng độ nặng, rồi cân bằng lại 12 tướng.

**Architecture:** Toàn bộ luật nằm trong `FightingEngine` (`shared/engine.js`), máy chủ và trình duyệt cùng chạy. Con số tập trung ở `COMBAT` và `CPU_TUNING` trong `shared/constants.js`. Phần hình và tiếng chỉ đọc trạng thái và sự kiện do engine phát ra.

**Tech Stack:** JavaScript ES modules, Node 24, Canvas 2D, Web Audio, `ws`. Test là script Node dùng `node:assert`.

**Spec:** `docs/superpowers/specs/2026-12-26-combat-foundation-design.md`

## Global Constraints

- Không đổi giao thức mạng, không thêm thư viện, không thêm nút. `getSnapshot()` không bỏ trường nào.
- Engine tính theo khung 1/60 giây; mọi số trong `COMBAT` có hậu tố `Ticks` là số khung.
- Khựng 5 / 9 / 3 / 24 khung (thường / quật ngã / bị đỡ / K.O.). Giữ thế đỡ 10 / 12 khung.
- Chữ hiển thị và chú thích mã bằng tiếng Việt.
- Máu 360, các luật Nộ, gỡ thế dưới 30% máu và sát thương xuyên đỡ giữ nguyên.
- Làm trên nhánh `feat/combat-foundation`, không commit thẳng vào `main`.

## Review Focus

1. Vừa đi tới vừa bấm Đỡ + Đấm, hoặc bấm lệch vài khung: phải ra vật, không ra lướt hay đấm (Task 4).
2. Đạn bay qua người đang nằm: bay tiếp, không biến mất và không gây sát thương (Task 1).
3. Hai bên cùng K.O.: cả hai nằm sàn, đấu lại đúng hiệp đó (Task 2).
4. Vật khi đối thủ sát tường, ở cả hai phía P1 và P2: đối thủ ngã rồi đứng dậy bình thường (Task 4).
5. Nhả nút đỡ trong lúc đang bị giữ thế đỡ: vẫn đỡ được cú kế tiếp (Task 3).

## Các file

| File | Trách nhiệm |
|---|---|
| `shared/constants.js` | Thêm `FighterState.THROW`, `COMBAT`, `CPU_TUNING` |
| `shared/engine.js` | Luật trúng đòn, đỡ, vật, K.O., CPU |
| `shared/fighters.js` | Chỉ số cân bằng (Task 7) |
| `client/src/pixel-rig.js`, `renderer.js`, `audio.js` | Tư thế vật, chữ báo, âm thanh |
| `client/index.html`, `client/src/main.js`, `touch.js` | Hướng dẫn nút |
| `scripts/test_combat.mjs` (mới) | Test luật mới |
| `scripts/test_engine.mjs` | Cập nhật mục 8 và 12 |
| `scripts/simulate_balance.mjs` | Thêm bot lặp đòn (Task 5) |

`scripts/test_combat.mjs` dùng ba hàm phụ, định nghĩa ở Task 1:
`run(m, n, p1 = {}, p2 = {})` chạy `n` khung và trả về mảng sự kiện; `duel(p1Id, p2Id, distance)` giống hàm cùng tên trong `test_engine.mjs`; `until(m, cond, p1, p2, max = 300)` chạy tới khi `cond(m)` đúng, quá `max` khung thì báo lỗi.

---

### Task 1: Ngã sàn và combo

**Files:** Modify `shared/constants.js`, `shared/engine.js`, `package.json`; Create `scripts/test_combat.mjs`

**Interfaces — Produces:**
- `COMBAT.comboScale = [1, 1, 0.85, 0.7, 0.55, 0.45, 0.35]`, `COMBAT.comboScaleMin = 0.3`, `COMBAT.maxLaunches = 2`, `COMBAT.chainOnHit = 0.17`
- `engine.inCombo(f): boolean` – đang `HURT_HIGH`, `HURT_GUT` hoặc `KNOCKDOWN`
- `engine.isHittable(f): boolean` – sai khi còn bất tử, khi `KNOCKDOWN` mà `kdStage !== 'LAUNCH'`, hoặc khi `inCombo(f)` và `f.launches >= COMBAT.maxLaunches`
- Trường nhân vật mới: `launches: 0`, `hitConfirmed: false`

- [ ] **Step 1: Hỏi chủ dự án có muốn đổi `comboScale` không.** Không trả lời thì dùng giá trị trên. Giảm gắt hơn làm trận xoay quanh đọc đối thủ; giảm nhẹ hơn thưởng cho người luyện combo.

- [ ] **Step 2: Viết test** trong `scripts/test_combat.mjs`:
  - `nằm sàn miễn đòn`: Linh quét trúng Hoàng ở khoảng cách 120. Ở mỗi pha `BOUNCE`, `LIE`, `WAKEUP`, đặt Linh cách 100 rồi quét tiếp → 0 sự kiện `hit`, máu không đổi.
  - `đạn bay qua người nằm`: Hoàng tung `special2`, Đạt cách 300 bị đặt `KNOCKDOWN`/`LIE` với `kdTimer = 2` → máu Đạt là `MAX_HP`, vị trí x cuối của đạn lớn hơn x của Đạt.
  - `J-J-J là combo thật`: với cả 12 tướng, khoảng cách 90, 110, 130, đối thủ giữ đỡ từ khung 9, bấm J mỗi 6 khung → có `hit` với `combo === 3`. Tương tự K-K → `combo === 2`.
  - `giảm sát thương`: Đạt đánh Hoàng ở 110 bằng J-J-J → sát thương `[7.5, 8.5, 10.2]`.
  - `đếm lại khi đối thủ thoát`: Đạt đấm trúng, chờ 60 khung, đấm trúng lần nữa → `comboCount === 1`.
  - `giới hạn hất tung`: đối thủ `KNOCKDOWN`/`LAUNCH`, `launches = 2`, đang ở trên không → đá không gây `hit`.
  - `không khoá được bằng quét chân`: Đạt, Hoàng, Uyên, Linh quét liên tục khi ở gần; đối thủ ngồi đỡ từ sau cú đầu → sau 600 khung chỉ có 1 sự kiện `hit`.

- [ ] **Step 3: Chạy** `node scripts/test_combat.mjs`. Expected: FAIL ở `nằm sàn miễn đòn`.

- [ ] **Step 4: Cài đặt** trong `shared/engine.js`:
  - `checkMeleeHit`, `updateProjectiles` và `applyHit` đều dùng `isHittable`, thay cho kiểm tra `invulnTimer` hiện có. Nhờ vậy đòn và đạn không bị tiêu hao khi gặp người nằm.
  - `applyHit` xét `inCombo(defender)` trước khi đổi trạng thái: sai thì `launches = 0` và `comboCount = 1`; đúng thì `comboCount += 1`. Hệ số lấy theo số đòn đã trúng trước đó, làm tròn 2 chữ số, tính sau thưởng gỡ thế.
  - Trúng người đang `KNOCKDOWN` luôn là đòn quật ngã. Mỗi lần quật ngã cộng `launches`.
  - Đòn cận chiến trúng (không phải bị đỡ) đặt `attacker.hitConfirmed = true`; `startAttack` đặt lại `false`. Khi `hitConfirmed` và `stateTime >= COMBAT.chainOnHit`, `chain_punch` và `chain_kick` được nối ngay thay vì chờ hết `stateDuration`.

- [ ] **Step 5: Sửa lệnh test** trong `package.json`: `"test": "node scripts/test_engine.mjs && node scripts/test_combat.mjs && node scripts/test_motion.mjs"`.

- [ ] **Step 6: Chạy** `npm test`. Expected: PASS.

- [ ] **Step 7: Commit** `git commit -m "Stop hits on grounded fighters and scale combo damage"`

### Task 2: Độ nặng và K.O.

**Files:** Modify `shared/constants.js`, `shared/engine.js`, `scripts/test_engine.mjs`; Test `scripts/test_combat.mjs`

**Interfaces — Produces:** `COMBAT.hitstopTicks = { light: 5, heavy: 9, block: 3, ko: 24 }`; trường engine `roundWinner: 'p1' | 'p2' | null`; sự kiện `hit` và `block` có thêm `move: 'punch' | 'kick' | 'sweep' | 'throw' | 'projectile'`.

- [ ] **Step 1: Viết test:**
  - `khựng theo loại đòn`: `hitstopTicks` ngay khi chạm là 5 với đấm, 9 với quét, 3 khi bị đỡ.
  - `K.O. giữ tư thế rồi mới ngã`: Hoàng còn 3 máu, Đạt đấm trúng → khựng 24, Hoàng `KNOCKDOWN`, Đạt vẫn `PUNCH_1`. Chạy tiếp tới khi Hoàng `DEFEAT` → Đạt `VICTORY`, pha `ROUND_OVER`.
  - `hai bên cùng K.O.`: Đạt gặp Đạt, mỗi bên 3 máu, cùng đấm → cả hai `DEFEAT` với `kdStage === 'LIE'`; pha `FIGHT` kế tiếp vẫn là `round === 1`.
  - `hết giờ`: Hoàng 100 máu, `roundTimer = 0.01` → sau 5 khung Đạt `VICTORY`, Hoàng `DEFEAT`.
  - `move đúng loại`: J → `punch`, K → `kick`, S+K → `sweep`, `special1` → `projectile`.

- [ ] **Step 2: Chạy** `node scripts/test_combat.mjs`. Expected: FAIL ở `khựng theo loại đòn`.

- [ ] **Step 3: Cài đặt:**
  - Đòn làm máu về 0 luôn là đòn quật ngã và dùng khựng `ko`.
  - `finishRound` chỉ lưu `roundWinner`. Nhánh `ROUND_OVER` của `step` đặt `VICTORY` cho người thắng khi đã chạm sàn, và chạy `updateKnockdown` cho người thua tới `LIE` rồi chuyển `DEFEAT`, không để đứng dậy.
  - Trận hoà: ai hết máu thì `DEFEAT` với `kdStage = 'LIE'` ngay trong `finishRound`. `startRound` xoá `roundWinner`.

- [ ] **Step 4: Cập nhật `scripts/test_engine.mjs`:**
  - Mục 12: đổi tên thành "khựng 9 khung, đỡ khựng 3 khung"; `stepFrames(m, 4)` thành `stepFrames(m, 9)`; `guarded.hitstopTicks` kỳ vọng 3 ngay khi có sự kiện `block` (chạy từng khung tới lúc đó).
  - Mục 8: sau mỗi `stepFrames(m, 45)`, chạy tiếp tới khi `hitstopTicks === 0` trước khi ép về `IDLE`.

- [ ] **Step 5: Chạy** `npm test`. Expected: PASS.

- [ ] **Step 6: Commit** `git commit -m "Give hits more weight and let knockouts play out"`

### Task 3: Giữ thế đỡ

**Files:** Modify `shared/constants.js`, `shared/engine.js`; Test `scripts/test_combat.mjs`

**Interfaces — Produces:** `COMBAT.blockstunTicks = { light: 10, heavy: 12 }`; trường nhân vật `blockTicks: 0`, `throwSafeTicks: 0`.

- [ ] **Step 1: Viết test:**
  - `giữ thế đỡ`: `blockTicks` ngay khi chạm là 10 với đấm, 12 với quét (đỡ thấp).
  - `đổi thế trong lúc bị giữ`: chuyển từ Đỡ sang Đỡ + xuống → `GUARD_LOW`.
  - `nhả nút vẫn đỡ`: Đạt J-J, Hoàng nhả Đỡ ngay sau `block` đầu, đặt `blockTicks = 40` để cú hai chạm trong lúc còn bị giữ → cú hai là `block`, không phải `hit`.
  - `không đánh, nhảy, lướt được khi bị giữ`: bấm Đấm, Lên, Đỡ + hướng → trạng thái vẫn là một trong hai thế đỡ.
  - `quét bị đỡ thì bị phản`: Hoàng ngồi đỡ cú quét của Đạt ở 110 rồi bấm J ngay khi hết bị giữ → Đạt trúng đòn trước khi quay về `IDLE`.

- [ ] **Step 2: Chạy** `node scripts/test_combat.mjs`. Expected: FAIL ở `giữ thế đỡ`.

- [ ] **Step 3: Cài đặt:** nhánh bị đỡ của `applyHit` đặt `blockTicks` theo `knockdown` và xoá `command`. Khi `blockTicks > 0`, `updateFighter` chỉ trừ bộ đếm, đặt thế đỡ theo nút xuống, chạy vật lý rồi thoát. Về 0 thì đặt `throwSafeTicks = 6`. Trúng đòn thì xoá `blockTicks`.

- [ ] **Step 4: Chạy** `npm test`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Hold defenders in guard briefly after a block"`

### Task 4: Đòn vật

**Files:** Modify `shared/constants.js`, `shared/engine.js`; Test `scripts/test_combat.mjs`

**Interfaces**
- Consumes: `blockTicks`, `throwSafeTicks`, `isHittable`, `inCombo`, `move`
- Produces: `FighterState.THROW = 'THROW'`; `COMBAT.throw = { damage: 16, range: 125, startupTicks: 5, duration: 0.45, knockback: 260, safeTicks: 6, inputTicks: 3 }`; `engine.tryThrow(attacker, defender, events): void`; sự kiện `{ type: 'throw_break', x, y }`; `hitLevel: 'THROW'`

- [ ] **Step 1: Viết test** (Đạt gặp Hoàng ở 110 nếu không ghi khác):
  - `vật phá cả hai thế đỡ`: `damage === 16`, `move === 'throw'`, đối thủ `KNOCKDOWN`.
  - `đấm thắng vật`: cùng khung, P1 vật, P2 đấm → đúng 1 `hit`, `attackerSlot === 'p2'`.
  - `vật trượt`: không có `hit` khi cách 150, khi đối thủ đã nhảy 3 khung, khi đối thủ có `blockTicks = 20`, và khi `throwSafeTicks = 6`.
  - `cùng vật thì gỡ`: 1 sự kiện `throw_break`, không có `hit`, máu cả hai là `MAX_HP`.
  - `thứ tự nút`: ở khoảng cách 200, các chuỗi sau đều ra `THROW`: L+J cùng khung; J trước L và L trước J, lệch 1, 2, 3 khung; các chuỗi đó khi đã giữ tiến 20 khung; giữ L 30 khung rồi J. Lặp lại trường hợp lướt với `attackHit = true` có sẵn từ đòn trước.
  - `ưu tiên`: tiến + L không có J vẫn ra `DASH`; giữ xuống + L, rồi bấm tiến + L + J cùng khung khi đủ Nộ thì ra `SPECIAL_1`.
  - `sát tường, cả hai phía`: P1 vật P2 ở x = 1190 và P2 vật P1 ở x = 90 → sau 200 khung người bị vật `IDLE`, `y === FLOOR_Y`, x trong khoảng 90–1190.

- [ ] **Step 2: Chạy** `node scripts/test_combat.mjs`. Expected: FAIL ở `vật phá cả hai thế đỡ`.

- [ ] **Step 3: Cài đặt:**
  - `bufferCommand`: thêm lệnh `throw` khi giữ Đỡ và vừa bấm Đấm trên sàn, xét sau hai chiêu và trước `dash`.
  - `updateFighter`: đổi `PUNCH_1` (vừa bấm thêm Đỡ) hoặc `DASH` (có lệnh `throw`) thành `THROW` nếu mới bắt đầu tối đa `inputTicks` khung. `PUNCH_1` chỉ đổi khi chưa trúng ai. Đổi từ `DASH` thì xoá bất tử, hồi lướt và vận tốc.
  - `tryThrow` chạy đúng một lần ở khung `startupTicks`, theo điều kiện ở mục 4 của spec. Đối thủ cũng đang `THROW` thì cả hai về `IDLE`, vận tốc 520 theo hướng ra xa. Còn lại gọi `applyHit` với thế đỡ đã bị bỏ.
  - Thêm hiệu ứng `callout` với nhãn `VẬT!` và `GỠ VẬT!`.

- [ ] **Step 4: Chạy** `npm test`. Expected: PASS.

- [ ] **Step 5: Commit** `git commit -m "Add a guard-breaking throw on guard plus punch"`

### Task 5: CPU và công cụ đo

**Files:** Modify `shared/constants.js`, `shared/engine.js` (`computeAIInput`), `scripts/simulate_balance.mjs`

**Interfaces — Produces:** `CPU_TUNING = { guardString: 0.2, punish: 0.35, poke: 0.2, throwGuarding: 0.2, throwNeutral: 0.03 }`; cờ `--bots` cho `simulate_balance.mjs`.

- [ ] **Step 1: Thêm `--bots`.** Mỗi bot điều khiển P1 đấu CPU qua đủ 144 cặp tướng và in tỉ lệ thắng, dùng cùng cách đặt seed như phần giả lập hiện có:
  - `quét`: ở trong 185 thì giữ xuống và bấm đá mỗi 3 khung, ngoài tầm thì tiến.
  - `đấm`: ở trong 150 thì bấm đấm mỗi 4 khung, ngoài tầm thì tiến.
  - `vật`: ở trong 120 thì bấm Đỡ + Đấm mỗi 4 khung, ngoài tầm thì tiến.
  - `đỡ`: luôn giữ Đỡ.
  - Bot nào vượt ngưỡng thì in rõ và đặt `process.exitCode = 1`. Ngưỡng: quét ≤ 10%, đấm ≤ 45%, vật ≤ 10%, đỡ ≤ 5%.

- [ ] **Step 2: Chạy** `node scripts/simulate_balance.mjs 1 --bots`. Expected: FAIL ở bot đấm.

- [ ] **Step 3: Cài đặt trong `computeAIInput`:**
  - Đối thủ đang `PUNCH_3`, `KICK_2` hoặc `LOW_SWEEP` quá 0,2 giây và trong tầm tay: bấm Đấm với xác suất `punish`. Xét trước `aiPlan`.
  - Đối thủ đang `PUNCH_1`, `PUNCH_2`, `KICK_1` trong tầm: giữ Đỡ 16 khung với xác suất `guardString`.
  - Khoảng cách từ tầm tay tới tầm tay + 60 và đối thủ không `IDLE`: bấm Đá với xác suất `poke`.
  - Trong tầm vật và đối thủ không bị giữ thế đỡ: vật với xác suất `throwGuarding` nếu họ đang đỡ, `throwNeutral` nếu không.

  - Áp dụng `CPU_LEVELS`: `punish`, `poke`, `throwGuarding`, `throwNeutral` nhân với `level.combo`; `guardString` đi qua `noticesThreat` với `level.defend`. Bot ở `--bots` đo với mức Khó.
  - Test 17 trong `test_engine.mjs` (Dễ thua Vừa, Vừa thua Khó) phải vẫn qua.

- [ ] **Step 4: Chạy** lại lệnh ở Step 2, rồi `npm test`. Expected: PASS. Nếu bot đấm vượt 45%, tăng `poke` từng 0,05, tối đa 0,35.

- [ ] **Step 5: Commit** `git commit -m "Teach the CPU to guard, punish, space and throw"`

### Task 6: Hình, tiếng và hướng dẫn

**Files:** Modify `client/src/pixel-rig.js`, `client/src/renderer.js`, `client/src/audio.js`, `client/src/main.js`, `client/src/touch.js`, `client/index.html`

**Interfaces — Consumes:** `FighterState.THROW`, `move`, `throw_break`, nhãn `callout`

- [ ] **Step 1: Tư thế vật** trong `selectPose`: 3 nhịp theo `p` (vươn tay dưới 0,25; ôm và nhấc tới 0,65; thu về), `poseKey` là `THROW_0..2`, dùng cùng cấu trúc `cfg` với `PUNCH_3`.

- [ ] **Step 2: Âm thanh:** đổi thành `hit(isHeavy, move)`. Đấm giữ tiếng hiện có; đá trầm và dài hơn; quét có tiếng trượt; vật có tiếng va sàn nặng; đạn có tiếng cao và ngắn. `throw_break` dùng tiếng riêng, gần với `block()`.

- [ ] **Step 3: Chữ báo:** `drawEffect` tô `VẬT!` màu `#ff7135`, `GỠ VẬT!` màu `#66e3ff`; các nhãn cũ giữ màu.

- [ ] **Step 4: Hướng dẫn nút:** thêm `L+J Vật` và `3+1 Vật` vào thanh điều khiển; thêm dòng "Đỡ + Đấm: Vật, phá thế đỡ" vào danh sách chiêu ở cả bản bàn phím và cảm ứng; thêm "Đỡ + Đấm: Vật" vào `.pad-tips`.

- [ ] **Step 5: Đổi mã phiên bản** `?v=` của mọi file đã sửa thành `?v=combat1` tại mọi nơi import (hiện phần lớn là `cpu1`). Import `/shared/constants.js` chưa có `?v=` trong các file client đã sửa cũng thêm vào. Kiểm tra: `grep -rnE "(constants|engine|fighters|renderer|audio|pixel-rig|touch|main)\.js\?v=" client shared` chỉ còn `combat1`.

- [ ] **Step 6: Xem trong trình duyệt**, máy tính và khung 375×812: vật trúng, gỡ vật, đỡ, K.O.; bảng chiêu không tràn; console không có lỗi. Trên cảm ứng, giữ Đỡ rồi chạm Đấm phải ra vật.

- [ ] **Step 7: Chạy** `npm test`. Expected: PASS. **Commit** `git commit -m "Show and voice throws and distinct hit types"`

### Task 7: Cân bằng và kiểm tra cuối

**Files:** Modify `shared/fighters.js`; `scripts/test_engine.mjs` nếu chỉ số của Đạt đổi (mục 16 gắn với cú đấm 7,5)

- [ ] **Step 1: Đo mốc:** `node scripts/simulate_balance.mjs 20`. Ghi bảng tỉ lệ vào mô tả commit.

- [ ] **Step 2: Chỉnh từng vòng**, mỗi vòng tối đa 3 tướng lệch nhất, mỗi chỉ số tối đa 10%:
  - Đạt: giảm `punchDamage`, `kickDamage` trước; giữ khả năng kéo và áp sát.
  - Uyên, Thanh, Thuỷ (chiêu 1 bắn 3 viên): tăng sát thương mỗi viên hoặc tốc độ trước.

- [ ] **Step 3: Đạt khi** chạy 20 trận mỗi cặp cho cả 12 tướng trong 42–58%, và `--bots` vẫn qua. Hơn 5% số hiệp bị hết giờ thì dừng và hỏi chủ dự án về máu hoặc thời gian hiệp. Sau 8 vòng chưa đạt thì báo lại bảng số, không nới ngưỡng.

- [ ] **Step 4: Kiểm tra cuối:** `npm test`; chạy máy chủ rồi `node scripts/test_ws.mjs`; chơi thử một trận tại chỗ và một trận qua phòng mạng.

- [ ] **Step 5: Commit** `git commit -m "Rebalance fighters for the new combat rules"`
