# Thiết kế: Sàn đấu văn phòng (thắng giữ ghế)

Ngày 2026-12-26. Trạng thái: **chờ chủ dự án duyệt**. Phần khung đã thống nhất trong trò chuyện: người thắng giữ ghế và làm chủ phòng, người thua về cuối hàng, trận sau tự bắt đầu, TV hiện chuỗi thắng. Các mục ghi **(đề xuất)** được thêm khi viết tài liệu, cần xem lại.

Đây là đợt 2 trong 3 đợt. Đợt 1 (thoại, danh hiệu, sàn) đã lên `main`. Đợt 3 là nội tại 12 tướng.

## Vì sao làm

Hiện nay chủ phòng luôn được ở lại, dù thua. Người thắng mà ngồi ghế P2 thì phải nhường chỗ cho hàng chờ. Vì vậy thắng không có ý nghĩa gì, và trận sau chỉ bắt đầu khi có người bấm. Cả phòng đứng quanh TV cần một lý do để muốn lên sàn: hạ người đang giữ ghế.

## Mục tiêu

- Thắng thì ở lại, thua thì xếp lại cuối hàng.
- Trận kế tiếp tự bắt đầu, không cần chủ phòng bấm. Người vừa được gọi lên chỉ cần chạm một lần để nhận lượt. Một người bỏ đi không làm cả phòng phải đợi.
- Nhìn TV là biết ai đang giữ ghế, thắng mấy trận liền, ai lên tiếp.

**Không làm lần này:** kỷ lục hay bảng xếp hạng lưu lâu dài, giải đấu chia nhánh, đánh theo đội, đặt cược, nối lại trận khi rớt mạng, chọn tướng trước khi tới lượt.

**Hỏng nếu:** người chờ thấy lâu quá nên bỏ đi, phòng bị kẹt vì một người không bấm, hai người chơi riêng thấy game khác đi khi không có ai chờ, hoặc cân bằng tướng thay đổi.

## Các phương án đã xét

| Phần | Phương án | Kết luận |
|---|---|---|
| Cách bật | Loại phòng riêng "Sàn đấu" | Loại: thêm một lựa chọn ở màn đầu, phải biết trước là sẽ đông |
| Cách bật | Công tắc cho chủ phòng | Loại: chủ phòng đổi liên tục, dễ tranh nhau bật tắt |
| Cách bật | **Tự có khi có người chờ (đề xuất)** | **Chọn:** hàng chờ đã có sẵn, không phải học gì thêm |
| Ghế của người thắng | Giữ nguyên bên trái hoặc phải | Loại: quyền chủ phòng đang gắn với P1 ở nhiều chỗ |
| Ghế của người thắng | **Chuyển sang P1** | **Đã chọn** |

## 1. Khi nào thành sàn đấu

- Có ít nhất một người trong hàng chờ khi trận kết thúc thì áp dụng luật giữ ghế.
- Không có ai chờ thì giữ như hiện nay: hai người bấm **ĐẤU LẠI** hoặc **CHỌN TƯỚNG**, không ai đổi ghế.
- Nếu có người vào hàng khi màn kết quả đang mở, đếm ngược 8 giây bắt đầu từ lúc đó. Nếu hàng chờ trống trước khi đổi ghế, các nút cũ hiện lại.
- **(đề xuất)** Ai bấm **VÀO ĐÁNH** ở phòng đã đủ hai người, hoặc đang đấu với CPU, thì vào thẳng hàng chờ. Hiện nay họ chỉ thành khán giả và phải tự bấm thêm **Vào hàng chờ**. Bấm **XEM TV** thì vẫn chỉ xem.

## 2. Một vòng

```
Trận kết thúc ─► Kết quả 8 giây ─► Đổi ghế ─► Nghỉ tối đa 15 giây ─► Trận mới
                 danh hiệu,        thắng: P1    chọn tướng,
                 lưu ảnh           thua: cuối   SẴN SÀNG
                                   hàng
```

- **Kết quả, 8 giây (đề xuất).** Màn kết quả có dòng "Trận kế tiếp sau 8". Người đang ở P1 có nút **TIẾP LUÔN** để bỏ qua phần còn lại.
- **Đổi ghế.** Người thắng thành P1 và chủ phòng, giữ tướng vừa dùng. Người thua xuống cuối hàng, không phải bấm gì, và có thể bấm **Rời hàng**. Người đầu hàng lên P2.
- **Nghỉ, tối đa 15 giây (đề xuất).** Hai người ở màn chọn tướng, có đồng hồ đếm ngược. Cả hai bấm **SẴN SÀNG** thì đánh ngay. Người mới lên thấy dòng "Chọn tướng hoặc bấm SẴN SÀNG để nhận lượt". Hết giờ thì tự đánh, miễn là họ đã nhận lượt (mục 3). Nút **BẮT ĐẦU TRẬN ĐẤU** ẩn trong lúc này, để chủ phòng không bắt đầu khi người kia chưa kịp chọn.
- **(đề xuất)** Máy chủ nhớ tướng mỗi người dùng gần nhất trong phòng. Hiện nay ai từ hàng chờ lên cũng bị đặt về Hoàng.

Người thua vẫn thấy lời mời lưu ảnh khi đã về hàng chờ. Lời mời này hiện đến khi trận kế tiếp bắt đầu, nên tính cả màn kết quả thì có ít nhất 8 giây, trừ khi P1 bấm **TIẾP LUÔN**.

## 3. Người vắng mặt và người rời đi

| Tình huống | Xử lý |
|---|---|
| Người vừa được gọi lên không chọn tướng, không bấm gì trong 15 giây **(đề xuất)** | Mất lượt, thành khán giả, ra khỏi hàng. Gọi người kế tiếp và đếm lại 15 giây |
| Người giữ ghế không bấm gì khi nghỉ | Trận vẫn bắt đầu. Nếu bỏ đi thật thì họ thua, về hàng, rồi mất lượt theo dòng trên |
| Người được gọi thoát khi đang nghỉ | Gọi người kế tiếp, đếm lại 15 giây |
| Người giữ ghế thoát khi đang nghỉ | Người kia thành P1, gọi người kế tiếp |
| Một người thoát giữa trận **(đề xuất)** | Trận huỷ. Người ở lại giữ ghế, chuỗi của họ không tăng và không mất |
| Không còn ai để gọi | Người giữ ghế về màn chọn tướng như phòng thường |

Rớt mạng được tính như thoát. Vào lại là người mới, chuỗi bắt đầu từ 0.

## 4. Chuỗi thắng

- Mỗi trận thắng người thật cộng 1. Thua thì về 0. Chuỗi gắn với người, không gắn với ghế, và mất khi rời phòng.
- Có tính cả khi chỉ có hai người đánh lại với nhau.
- **(đề xuất)** Trận với CPU không cộng và không làm mất chuỗi, để không ai đánh CPU Dễ lấy thành tích. CPU không bao giờ giữ ghế: có người chờ thì CPU nhường chỗ, như hiện nay.
- Từ 2 trận trở lên, tên người đó có thêm "🔥 3" trong trận, trên cả TV lẫn điện thoại.
- **(đề xuất)** Chặn được chuỗi từ 3 trận, màn kết quả có thêm dòng "HÀ chặn chuỗi 4 trận của ĐẠT".

## 5. TV giữa hai trận

Trong lúc nghỉ, TV và những người đang chờ thấy màn giới thiệu trận:

```
              TRẬN KẾ TIẾP · 12

     ĐẠT  🔥 3        VS        HÀ
     [ảnh tướng]             [ảnh tướng]
     ĐÃ SẴN SÀNG             ĐANG CHỌN…

        Sau đó: Minh · Lan · +2 người
           Vào phòng bằng mã  G2NK
```

- Ảnh tướng đổi ngay khi người chơi đổi lựa chọn.
- Danh sách hiện tối đa 3 tên rồi "+n người".
- Trong trận, góc TV có một dòng nhỏ "Kế tiếp: Minh". Dòng này không che thanh máu.
- Trên điện thoại của người chờ, nút hàng chờ vẫn hiện vị trí của họ. Người đứng đầu thấy "Sắp tới lượt bạn".

## 6. Thời gian chờ: cần bạn quyết

Tôi cho CPU đấu CPU, mỗi mức 132 trận. Người thật có thể khác.

| | Đủ hiệp (thắng 2) | 1 hiệp |
|---|---|---|
| CPU Khó đấu Khó, trận giữa | 2 phút 41 | 1 phút 07 |
| CPU Vừa đấu Vừa, trận giữa | 5 phút | 1 phút 49 |
| Phòng 4 người: thua xong chờ 2 trận, cộng tối đa 23 giây mỗi lần nghỉ | 6–11 phút | 3–4,5 phút |
| Danh hiệu mặc định, mốc hiện nay | 20–52% | 85–94% |
| Danh hiệu mặc định, mốc giảm một nửa | không đổi | 30–55% |

- **A. Nhanh khi đông (đề xuất).** Có từ 2 người chờ lúc trận bắt đầu thì đánh 1 hiệp, đầu trận ghi "TRẬN NHANH · 1 HIỆP". Chỉ một người chờ hoặc không có ai chờ thì vẫn đủ hiệp.
- **B. Luôn đủ hiệp.** Trận dài như bạn muốn khi tăng máu, nhưng phòng 4 người phải chờ lâu gấp đôi.
- **C. Luôn 1 hiệp khi có người chờ.** Nhanh nhất, nhưng phòng 3 người cũng mất phần gỡ hoà.

Chọn A hoặc C thì các mốc đếm quét, đỡ, ném, đá, đấm, nhảy giảm một nửa (làm tròn lên) ở trận 1 hiệp. Mốc vật (2), combo (5) và hai mốc máu giữ nguyên. Máu, sát thương và tướng không đổi ở cả ba cách.

## 7. Kỹ thuật

- Luật đổi ghế, chuỗi và gọi người kế tiếp nằm trong một module riêng, là hàm thuần, thử được mà không cần mạng. `server/index.js` chỉ gọi module này, giữ đồng hồ và gửi tin.
- Mọi đồng hồ chạy trên máy chủ. Tin gửi đi ghi **số giây còn lại**, không ghi giờ, vì đồng hồ các máy có thể lệch nhau.
- Mỗi phòng chỉ có một hẹn giờ cho kết quả và nghỉ. Hẹn giờ này bị huỷ khi trận bắt đầu, khi đổi người và khi phòng bị xoá.
- `room_update` có thêm trạng thái sàn đấu: đang ở bước nào, còn mấy giây, chuỗi của hai người, tên những người chờ. Người vào giữa chừng nhận đủ trạng thái này.
- Số hiệp cần thắng là tuỳ chọn khi tạo trận, mặc định 2. Đo cân bằng dùng mặc định nên so được với số cũ.
- Thời gian 8 giây và 15 giây chỉnh ngắn được khi chạy test.
- Tên người chơi luôn được hiện như văn bản thuần, không chèn vào HTML.

## 8. Cách kiểm tra

- **Test luật:** P1 thắng, P2 thắng, 1 và nhiều người chờ, đấu CPU, từng dòng trong bảng mục 3, chuỗi cộng, về 0 và giữ nguyên.
- **Test qua mạng:** 4 kết nối đánh ít nhất hai vòng liền mà không ai bấm bắt đầu; người vào giữa lúc nghỉ thấy đúng số giây; phòng bị xoá khi đang đếm không gây lỗi.
- **Không đổi phần cũ:** test hiện có vẫn qua, trừ đoạn hàng chờ trong `test_ws.mjs`, vì đoạn đó đang kiểm tra luật "chủ phòng luôn ở lại". Kết quả đo cân bằng giống hệt trước.
- **Danh hiệu trận 1 hiệp:** loại mặc định không quá 60% ở cả ba cặp mức CPU đã đo.
- **Xem bằng mắt:** màn giới thiệu trận ở cỡ TV và điện thoại ngang, dọc; tên dài 20 ký tự; hàng chờ trống và hơn 3 người.

## Để người làm tự quyết

Hiệu ứng chuyển màn, âm thanh đếm ngược, màu và vị trí chính xác của "🔥" miễn là không che thanh máu.
