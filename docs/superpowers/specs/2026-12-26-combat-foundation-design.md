# Thiết kế: Nền combat

Ngày 2026-12-26. Trạng thái: chủ dự án đã duyệt phương án B. Các mục ghi **(đề xuất)** được thêm trong lúc viết tài liệu, cần xem lại.

## Vì sao làm

Hiện chỉ cần lặp quét chân là thắng CPU 98–99% số trận, vì người đang nằm sàn vẫn trúng đòn. Người đỡ cử động lại ngay lập tức và không có cách nào phá thế đỡ ngoài đánh thấp hoặc nhảy đánh. Đòn đánh khựng quá ngắn nên thiếu lực. Thêm chế độ chơi lên nền này thì chế độ nào cũng thành trò lặp một chiêu.

## Mục tiêu

- Không chuỗi đòn nào khoá được đối thủ đến K.O.
- Có vòng khắc chế: đánh thắng vật, vật thắng đỡ, đỡ thắng đánh.
- Phân biệt được đòn nhẹ, đòn nặng, đỡ, vật và K.O. bằng cả mắt lẫn tai.
- 12 tướng thắng 42–58% trong giả lập CPU đấu CPU.

**Không làm lần này:** chế độ mới, nội tại tướng, tiêu Nộ để thoát combo, chiêu cường hoá, đưa lại chiêu kết liễu.

**Hỏng nếu:** người mới không bấm ra đòn vật, hiệp đấu lê thê, hoặc chơi mạng khác chơi tại chỗ.

## Các phương án đã xét

| | Nội dung | Kết luận |
|---|---|---|
| A. Vá tối thiểu | Bất tử khi nằm, tăng khựng | Loại: đỡ đòn vẫn quá lợi |
| **B. Đầy đủ** | A + choáng khi đỡ, đòn vật, giảm sát thương combo, CPU mới | **Đã chọn** |
| C. Hệ thống sâu | B + thoát combo bằng Nộ, chiêu cường hoá, đỡ chuẩn nhịp | Để sau: khó cho người mới |

## Luật mới

Đơn vị "khung" là 1/60 giây.

### 1. Ngã sàn và combo
- Từ lúc chạm sàn (`BOUNCE`, `LIE`, `WAKEUP`), nhân vật không trúng đòn nào. Đạn bay xuyên qua, không biến mất.
- Trong một combo, đối thủ bị hất tung tối đa 2 lần. Trúng đòn khi đang bay thì luôn bị hất tiếp.
- Sát thương theo thứ tự đòn: 100, 100, 85, 70, 55, 45, 35%, sau đó giữ 30%.
- Bộ đếm về 1 nếu lúc trúng đòn đối thủ không ở trạng thái choáng hoặc ngã.
- **(đề xuất)** Khi trúng đòn, chuỗi J-J-J và K-K nối sớm hơn, ở giây 0,17 của đòn trước. Hiện chuỗi này hở một khung, nên đối thủ đỡ được giữa hai cú dù màn hình vẫn báo combo. Khi bị đỡ hoặc đánh hụt, nhịp giữ nguyên.

### 2. Độ nặng
- Khựng: đòn thường 5 khung, đòn quật ngã 9, bị đỡ 3, K.O. 24.
- **(đề xuất)** Đòn K.O. luôn hất ngã. Trong lúc khựng, hai bên giữ nguyên tư thế ra đòn và trúng đòn; sau đó người thua rơi xuống sàn, người thắng mới ăn mừng. Hiện người thua nằm sàn ngay lập tức, nên khựng dài sẽ trông sai.
- Tiếng trúng đòn khác nhau cho đấm, đá, quét, vật và đạn.

### 3. Đỡ đòn
- Đỡ trúng thì bị giữ thế đỡ 10 khung (đòn thường) hoặc 12 khung (đòn quật ngã).
- Trong lúc đó đổi được đỡ cao/đỡ thấp, không đánh, nhảy hay lướt được, và vẫn tự đỡ dù đã nhả nút.
- Sát thương xuyên đỡ, luật phá đỡ thấp và nhảy đánh giữ nguyên.

### 4. Đòn vật
- Bấm **Đỡ + Đấm** khi đứng trên sàn. Bàn phím P1 là L+J, P2 là 3+1; cảm ứng chạm nút **Vật**, vì Đỡ và Đấm nằm cùng một ngón cái.
- Hai nút lệch nhau tối đa 3 khung, nút nào trước cũng được, kể cả khi đang đi tới.
- Thứ tự ưu tiên: chiêu (↓→ + Đấm), vật, lướt, đấm. Đi tới + Đỡ mà không có Đấm vẫn là lướt.
- Có hiệu lực ở khung thứ 5, tầm 125, cả động tác 0,45 giây, sát thương 16, đối thủ ngã. Phá mọi thế đỡ.
- Không vật được người đang bay, đang choáng, đang ngã, đang bị giữ thế đỡ, hoặc trong 6 khung ngay sau khi hết bị giữ.
- Hai bên cùng vật thì bật ra, không ai mất máu, hiện chữ "GỠ VẬT!".

### 5. CPU
- Ba mức Dễ, Vừa, Khó đã có trước kế hoạch này (`CPU_LEVELS`). Hành vi mới bên dưới phải nhân với hệ số của từng mức, để mức Dễ không mạnh lên.
- Đỡ chuỗi đấm/đá, phản công khi đối thủ hụt hoặc bị đỡ đòn nặng, đá giữ tầm khi đối thủ áp sát.
- Vật người đang đỡ (20% mỗi lượt quyết định), thỉnh thoảng vật bất ngờ (3%).

### 6. Cân bằng
- Chỉ chỉnh chỉ số và chiêu trong `shared/fighters.js`, giữ lối chơi của từng tướng.
- Máu là 360, chủ dự án tăng từ 240 để trận lâu kết thúc hơn. Nếu hơn 5% số hiệp bị hết giờ thì hỏi chủ dự án về máu hoặc thời gian hiệp.

## Ràng buộc

- Một bộ mô phỏng dùng chung cho máy chủ và trình duyệt. Không đổi giao thức mạng, không thêm thư viện, không thêm nút.
- `getSnapshot()` chỉ được thêm trạng thái mới, không bỏ trường cũ.
- Chữ trên màn hình bằng tiếng Việt.

## Số liệu bản thử

Đo trên bản sao tạm với CPU mới và máu 240, trước khi có `CPU_LEVELS`, chưa cân bằng tướng. Với máu 360, thời gian hiệp sẽ dài hơn và cần đo lại:

| | Hiện tại | Bản thử |
|---|---|---|
| Bot chỉ quét chân thắng CPU | 98–99% | 0% |
| Bot chỉ đấm J thắng CPU | 63% | 31% |
| Bot chỉ vật / chỉ đỡ thắng CPU | – / 0% | 0% / 0% |
| Combo mạnh nhất tìm được | Tới K.O. hoặc gần hết máu (4 tướng) | 11–16% máu (6 tướng) |
| Trung bình mỗi hiệp | khoảng 28 giây | khoảng 45 giây |
| Tỉ lệ thắng của tướng | 36–73% | 29–73% |

Số cân bằng lấy từ CPU đấu CPU, chưa có người chơi thật. Đạt (73%), Uyên (30%) và Thanh (29%) cần chỉnh nhiều nhất.

## Kết quả sau khi làm

Đo bằng `simulate_balance.mjs 20` và `--bots`, máu 360, CPU mức Khó:

- 12 tướng thắng 43,9–56,6%. Hai bộ số ngẫu nhiên khác cũng nằm trong 42–58%.
- Bot quét 0%, đấm 20%, vật 0%, đỡ 0%.
- Trung vị mỗi hiệp 61 giây, không hiệp nào hết giờ.
- Mức Dễ và Vừa được chỉnh lại vì CPU biết đỡ, phản công và vật nên mạnh hơn trước.

## Để người làm tự quyết

Hình dáng cụ thể của tư thế vật, tần số âm thanh, và cách chia hàm bên trong `shared/engine.js`.
