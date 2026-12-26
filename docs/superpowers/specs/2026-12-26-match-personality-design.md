# Thiết kế: Thoại theo cặp, danh hiệu, sàn mới

Ngày 2026-12-26. Trạng thái: chủ dự án đã duyệt hướng làm trong trò chuyện. Các mục ghi **(đề xuất)** được thêm khi viết tài liệu, cần xem lại.

Đây là đợt 1 trong 3 đợt. Đợt 2 là Sàn đấu văn phòng (thắng giữ ghế). Đợt 3 là nội tại 12 tướng.

## Vì sao làm

Đánh xong một trận là hết, không có gì để cười hay kể lại. Trận nào cũng cùng một sàn, cùng một câu chào. Đợt này cho mỗi trận một chút chuyện riêng mà không đụng tới luật đánh.

## Mục tiêu

- Hai tướng gặp nhau thì đối đáp theo vai trò trong văn phòng.
- Sau trận, cả người thắng lẫn người thua có danh hiệu, và lưu được một tấm ảnh để gửi nhóm chat.
- Có 4 sàn, mặc định chọn ngẫu nhiên.

**Không làm lần này:** lưu lịch sử hay bảng xếp hạng, nút chia sẻ thẳng lên ứng dụng khác, sàn có vật cản hoặc luật riêng, giọng đọc.

**Hỏng nếu:** câu thoại che mất lúc đánh, sàn mới làm khó nhìn nhân vật, danh hiệu trận nào cũng giống nhau, hoặc kết quả cân bằng thay đổi.

## Các phương án đã xét

| Phần | Phương án | Kết luận |
|---|---|---|
| Thoại | Viết riêng 66 cặp tướng | Loại: nhiều câu, dễ nhạt |
| Thoại | **23 cặp vai trò, câu riêng cho cặp tướng được ưu tiên** | **Đã chọn** |
| Danh hiệu | Trình duyệt tự đếm từ sự kiện mạng | Loại: khán giả có thể bị bỏ bớt gói tin nên đếm sai |
| Danh hiệu | **Engine đếm, gửi kèm trạng thái cuối trận** | **Đã chọn:** chơi mạng và chơi tại chỗ ra cùng kết quả |
| Sàn | Vẽ bằng mã | Loại: không cùng phong cách với sàn hiện tại |
| Sàn | **Ảnh pixel 1280×720 cùng phong cách** | **Đã chọn** |

## 1. Thoại theo cặp

- Chỉ ở hiệp 1. Người mở lời nói ngay khi vào hiệp, người kia đáp sau 0,9 giây. Mỗi câu hiện 2,6 giây. **(đề xuất)** Không kéo dài phần giới thiệu, nên câu đáp còn hiện khoảng 1,6 giây đầu của trận.
- Hiệp 2 và 3 giữ câu chào riêng của từng tướng như hiện nay.
- Ai mở lời là do vai trò, không phụ thuộc P1 hay P2. Cùng vai trò thì P1 mở lời.
- Một câu mở có thể có nhiều câu đáp, mỗi trận chọn ngẫu nhiên một câu.
- Thứ tự tìm: câu riêng của cặp tướng, câu theo vai trò, rồi câu chào cũ. Danh sách câu riêng ban đầu để trống.
- Máy đấu máy khi đo cân bằng không dùng thoại, nên số liệu cũ vẫn so sánh được.

Vai trò: Dev (Đạt, Triều, Hoàng, An), CSKH (Thanh, Thảo, Uyên), QA (Gấm), BA (Thắm), Designer (Linh), PM (Trung), Kế toán (Thuỷ).

| Mở lời | Câu mở | Người đáp | Câu đáp |
|---|---|---|---|
| Dev | Máy tôi vẫn chạy mà! | QA | Thế giao luôn máy bạn cho khách nhé? / Update module chưa? / Tài liệu có ghi không? |
| CSKH | Khách báo lỗi lần thứ mười rồi! | Dev | Ctrl F5 chưa? |
| BA | Yêu cầu có đổi chút xíu... | Dev | Chút xíu là đập đi làm lại hả? |
| Designer | Lệch 2 pixel rồi kìa! | Dev | Màn hình bạn lệch đó! |
| PM | Bao giờ xong? | Dev | Sắp xong. Vẫn sắp như hôm qua. |
| Kế toán | Bàn phím cơ mà ghi văn phòng phẩm? | Dev | Thì dùng trong văn phòng mà! |
| Dev | Ai viết đoạn code này vậy? | Dev | Git blame đi, tên bạn đó. |
| CSKH | Khách tìm ra bug trước QA luôn! | QA | Khách giỏi vậy, tuyển luôn đi! |
| QA | Tài liệu một đằng, app chạy một nẻo! | BA | Đằng đó là bản cũ rồi. |
| QA | Nút này bấm được không? | Designer | Không, để ngắm thôi. |
| PM | Test nhanh trong chiều nay nhé! | QA | Nhanh hay kỹ, chọn một! |
| QA | Tháng này tìm ra 99 bug! | Kế toán | Thưởng theo bug thì phá sản mất. |
| CSKH | Khách muốn thêm một nút nữa! | BA | Nút đó chốt bỏ ba lần rồi. |
| CSKH | Khách khen đẹp mà không biết bấm đâu! | Designer | Khen đẹp là được, cảm ơn! |
| CSKH | Khách hỏi bao giờ có tính năng mới? | PM | Cứ nói là sắp có. |
| Kế toán | Trà sữa này ghi vào chi phí nào? | CSKH | Chăm sóc khách hàng, khách là mình. |
| CSKH | Ca này bạn nhận nhé? | CSKH | Mình đang nghe máy... alo? |
| BA | Luồng này thiếu một màn hình! | Designer | Thừa ba màn hình thì có! |
| PM | Chốt yêu cầu chưa? | BA | Chốt rồi, chốt lần thứ năm. |
| Kế toán | Quy trình này cần mấy chữ ký? | BA | Vẽ hết sơ đồ mới đếm được. |
| PM | Chỉnh nhẹ thôi, chiều nay nhé! | Designer | Nhẹ là file final_final_03 đấy! |
| Kế toán | Mua font chữ mà tận năm triệu? | Designer | Rẻ rồi, chữ nào cũng đẹp! |
| Kế toán | Hoá đơn buổi team building đâu? | PM | Để mình họp rồi trả lời. |

## 2. Danh hiệu sau trận

Mỗi người nhận đúng một danh hiệu, hai người không trùng nhau. Điểm của danh hiệu là số đếm chia cho mốc. Chỉ xét danh hiệu đạt từ 1 điểm, lấy điểm cao nhất; bằng điểm thì lấy dòng trên. Người thắng chọn trước.

| Danh hiệu | Tính theo cả trận | Mốc | Dòng giải thích |
|---|---|---|---|
| Lội ngược dòng | Thắng một hiệp khi còn ≤ 10% máu | luôn 2 điểm | Thắng khi chỉ còn 21 máu |
| Không một vết xước | Thắng một hiệp khi còn ≥ 80% máu | luôn 2 điểm | Thắng khi còn 310 máu |
| Trùm vật | Số lần vật trúng | 2 | Vật trúng 3 lần |
| Vua quét sàn | Số cú quét trúng | 5 | Quét trúng 9 cú |
| Thánh đỡ đòn | Số đòn đỡ được | 15 | Đỡ được 21 đòn |
| Vua combo | Combo dài nhất | 5 | Combo dài nhất 6 đòn |
| Kho đạn văn phòng | Số phát chiêu trúng | 14 | Ném trúng 18 phát |
| Chân dài công sở | Số cú đá trúng | 38 | Đá trúng 50 cú |
| Tay nhanh hơn não | Số cú đấm trúng | 40 | Đấm trúng 52 cú |
| Chân lò xo | Số lần nhảy | 20 | Nhảy 25 lần |

Không đạt mốc nào thì người thắng nhận "Nhân viên của tháng", người thua nhận "Bao cát của tháng".

Các mốc lấy từ khoảng 790 trận máy đấu máy, rồi hạ nhẹ để hai danh hiệu mặc định chỉ còn khoảng 22% (hai máy Khó), 33% (hai máy Vừa) và 54% (Dễ gặp Vừa). Người thật đánh khác máy, nên sau khi chơi thử có thể phải chỉnh.

**Màn kết quả** hiện hai danh hiệu, mỗi bên một ô, dưới câu thắng trận. TV cũng hiện.

**Ảnh kết quả** 1080×1080, tải về dạng PNG qua nút **LƯU ẢNH**: nền là sàn vừa đấu, chân dung và tên hai người, tỉ số hiệp, danh hiệu kèm dòng giải thích, câu thắng trận, chữ "GYMO FIGHTER". Tên file `gymo-dat-2-1-hoang.png`. TV không có nút này. Khi chơi mạng mà đối thủ thoát hoặc về phòng chờ, game vẫn mời lưu ảnh; nếu đối thủ bấm Đấu lại thì trận mới bắt đầu ngay và ảnh cũ không còn.

## 3. Sàn đấu

| Mã | Tên hiển thị | Ảnh |
|---|---|---|
| `gymo` | Phòng gym | `stage_gymo.jpg` (đang có) |
| `meeting` | Phòng họp | `stage_meeting.jpg` |
| `pantry` | Pantry | `stage_pantry.jpg` |
| `elevator` | Sảnh thang máy | `stage_elevator.jpg` |

- Nút "Sàn: Ngẫu nhiên" ở màn chọn tướng, bấm để đổi vòng qua các sàn. Trình duyệt nhớ lựa chọn khi chơi tại chỗ.
- Trong phòng mạng chỉ chủ phòng (P1) đổi được, người khác thấy tên sàn. Máy chủ chọn sàn khi bắt đầu trận, để mọi máy và TV giống nhau.
- Ngẫu nhiên không lặp lại sàn của trận ngay trước.
- Sàn chỉ là hình nền: chiều rộng, vị trí sàn và luật giữ nguyên.
- Ảnh chưa tải được thì vẫn đánh bình thường trên nền tối như hiện nay.

### Yêu cầu ảnh

JPG 1280×720, tối đa 300 KB, nhìn thẳng ngang tầm mắt. Đường tiếp giáp tường và sàn ở khoảng 68% chiều cao. Nhân vật đứng ở 89% chiều cao và cao khoảng 200 điểm ảnh, nên dải giữa cần thoáng, ít chi tiết sáng gắt. Không có người, không có chữ đọc được.

Mô tả dùng chung, kèm ảnh sàn hiện tại làm mẫu phong cách:

> Background for a 2D pixel-art fighting game, 16:9, same pixel size, outline weight, palette and lighting as the reference image; take only its style, not its objects or sign. Straight-on eye-level view, flat side-scrolling stage. The wall meets the floor at 68% of the image height; below it is an open, clean floor with subtle perspective lines, completely empty across the full width. Keep the middle band behind the fighters calm and medium-dark. No people, no characters, no readable text, letters, numbers or logos.

- **Phòng họp:** `A modern Vietnamese startup office meeting room: long table pushed against the back wall, office chairs, a large wall screen showing simple colored charts, a whiteboard full of sticky notes and arrows, glass wall with a city skyline at sunset, a potted plant.`
- **Pantry:** `A cosy office pantry: counter with coffee machine, microwave, water dispenser, a tall fridge covered in magnets and notes, shelves of instant noodles and snacks, hanging warm lamps, bar stools pushed against the back wall, green tile backsplash.`
- **Sảnh thang máy:** `An office elevator lobby at night: three brushed-metal elevator doors, the middle one half open with warm light, glowing round call buttons, dark marble walls with thin cyan and red neon strips, potted plants, a security desk at the far right edge.`

## Để người làm tự quyết

- Bố cục màn kết quả và ảnh, miễn không che mất nút trên màn 375×812, 812×375, 667×375.
- Vị trí nút chọn sàn, miễn nút Bắt đầu vẫn nằm trọn trong các màn đó.
