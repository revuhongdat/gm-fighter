# Thiết kế: Giải đấu văn phòng (chia nhánh, thua là loại)

Ngày 2026-12-27. Trạng thái: **chủ dự án đã duyệt**, chọn "thua là loại". Các mục ghi **(đề xuất)** được thêm khi viết tài liệu và đã được duyệt cùng. Các mục ghi **(bổ sung)** được làm rõ sau khi duyệt, từ một lượt soát độc lập.

## Vì sao làm

Sàn đấu "thắng giữ ghế" hợp để chơi lai rai, nhưng không có điểm kết thúc. Giải đấu cho cả nhóm một buổi chơi có mở màn, có chung kết và có một nhà vô địch. Cả nhóm nhìn chung một TV, mỗi người cầm điện thoại của mình.

## Mục tiêu

- 3–8 người trong một phòng, đánh tới khi còn một người.
- Nhìn TV là biết ai gặp ai, ai đã bị loại, trận kế là trận nào.
- Sau khi bốc thăm, giải tự chạy. Một người vắng mặt không làm cả phòng phải đợi lâu.
- Điện thoại tắt màn hình hay rớt mạng chốc lát thì không mất chỗ trong giải.

**Không làm lần này:** nhánh thua, tranh hạng ba, xếp hạt giống, đánh theo đội (2v2), giải nhiều phòng, CPU điền chỗ trống, lưu kết quả các giải cũ, vào lại phòng thường khi rớt mạng, chạy tiếp giải sau khi máy chủ khởi động lại.

**Hỏng nếu:** giải bị kẹt vì một người; người đang thắng mất chỗ vì điện thoại tắt màn hình; người ở xa TV không đọc được sơ đồ; phòng không mở giải bị đổi cách chơi.

## Các phương án đã xét

| Phần | Phương án | Kết luận |
|---|---|---|
| Thể thức | **Thua là loại** | **Đã chọn:** 8 người 7 trận, khoảng 20–40 phút |
| Thể thức | Có nhánh thua | Loại: 14–15 trận, 40–80 phút |
| Thể thức | Vòng đầu 1 hiệp | Loại: nhanh nhất nhưng dễ thua vì xui |
| Cách mở | Loại phòng riêng "Giải đấu" ở màn đầu | Loại: phải biết trước là đủ người |
| Cách mở | **Nút trong phòng đang có (đề xuất)** | **Chọn:** đang chơi lai rai, đủ người thì mở giải |
| Rớt mạng | Tính là thua ngay, như phòng thường | Loại: giải dài, điện thoại chắc chắn sẽ có lúc tắt màn hình |
| Rớt mạng | **Giữ chỗ, dừng trận và chờ có hạn (đề xuất)** | **Chọn:** xem mục 5 |

## 1. Mở giải và đăng ký

- Chủ phòng (P1) thấy nút **MỞ GIẢI** ở màn chọn tướng. **(bổ sung)** Nút có cả trong lúc nghỉ 15 giây giữa hai trận, vì phòng đông thì đó là lúc duy nhất P1 ở màn này. Mở giải sẽ huỷ trận sắp gọi, nên có hỏi lại. Ai đang giữ ghế P1 cũng mở được, vì P1 là chủ phòng theo luật sàn đấu. Nút luôn hiện, kể cả khi chưa đủ người, để chủ phòng biết là có. Nếu đang bật CPU thì mở giải sẽ tắt CPU.
- Mở giải thì mọi người rời ghế và cùng thấy màn đăng ký. Người mở giải là **người tổ chức**, được đăng ký sẵn. Hàng chờ và chuỗi thắng của phòng bị xoá.
- Những người khác bấm **THAM GIA**, bấm lại để rút. Tối đa 8 người, đủ 8 thì nút mờ đi. TV không bấm nên chỉ xem.
- Ai vào phòng bằng **VÀO ĐÁNH** lúc này thì tới màn đăng ký như mọi người, vẫn phải bấm **THAM GIA**.
- Người tổ chức bấm **BỐC THĂM** khi có từ 3 người, hoặc **HUỶ GIẢI** để phòng trở lại như thường. Màn đăng ký không có giờ hạn.
- **(bổ sung)** Người đăng ký mà tạm vắng vẫn giữ tên, hiện mờ, và vẫn tính vào số 3 tới 8 người. Người tổ chức xoá được tên đang mờ. Bốc thăm khi còn tên mờ thì được hỏi lại, đồng ý thì họ vẫn có trong sơ đồ.
- Hai người trùng tên thì người sau được thêm số: "Hà", "Hà 2".

```
        GIẢI ĐẤU VĂN PHÒNG · 5/8
     Đạt   Hà   Minh   Lan   Triều
     Vào phòng bằng mã  G2NK
```

## 2. Bốc thăm

- Xếp ngẫu nhiên hoàn toàn. Bốc xong không ai vào thêm được.
- 3–4 người dùng sơ đồ 4 chỗ, 5–8 người dùng sơ đồ 8 chỗ. Chỗ trống nghĩa là được **vào thẳng** vòng sau.
- Mỗi cặp vòng đầu có ít nhất một người. Chỗ trống chia đều cho hai nửa sơ đồ, nên 6 người thì mỗi nửa có một người vào thẳng.
- Thứ tự đánh: hết vòng này mới sang vòng sau, trong vòng thì từ trên xuống.

| Số người | Số trận | Ước tính thời gian |
|---|---|---|
| 3 | 2 | 6–11 phút |
| 4 | 3 | 9–17 phút |
| 6 | 5 | 15–27 phút |
| 8 | 7 | 21–38 phút |

Tính từ CPU đấu CPU (2 phút 41 tới 5 phút một trận) cộng khoảng 25 giây giữa hai trận. Người thật có thể khác.

## 3. Một trận trong giải

```
Gọi hai người ─► Trận đấu ─► Kết quả 8 giây ─► Gọi trận kế
tối đa 30 giây   thắng 2 hiệp   danh hiệu, ảnh
```

- **Gọi, tối đa 30 giây (đề xuất).** Hai người được gọi tới màn chọn tướng, có đồng hồ đếm ngược, tướng dùng gần nhất được chọn sẵn. Cả hai bấm **SẴN SÀNG** thì đánh ngay.
- Chọn tướng hoặc bấm **SẴN SÀNG** là đã nhận lượt. **(bổ sung)** Có mặt nghĩa là đã nhận lượt và không tạm vắng (mục 5). Cả hai đã sẵn sàng mà một người đang tạm vắng thì chờ họ về, tối đa tới khi hết 30 giây.
- Hết giờ mà cả hai có mặt thì tự đánh.
- Người đứng trên trong sơ đồ là P1, người dưới là P2. Hai bên như nhau, P1 không có quyền gì thêm khi đang có giải.
- Luật đánh, số hiệp, máu và danh hiệu giữ nguyên. Sàn theo lựa chọn của người tổ chức trước khi mở giải.
- Màn kết quả không có **ĐẤU LẠI**, **CHỌN TƯỚNG** và **TIẾP LUÔN**. Nút lưu ảnh vẫn còn.
- Người thua ở lại xem tiếp như khán giả.

## 4. Vắng mặt và bỏ giải

| Tình huống | Xử lý |
|---|---|
| Hết 30 giây, một người không có mặt | Người đó thua, đối thủ vào vòng sau. Sơ đồ ghi "vắng" |
| Hết 30 giây, cả hai không có mặt **(đề xuất)** | Cả hai bị loại. Ai chờ ở vòng sau thì được vào thẳng tiếp |
| Chung kết mà cả hai không có mặt **(đề xuất)** | Giải kết thúc, không có nhà vô địch |
| Bấm **BỎ GIẢI**, có hỏi lại | Thua ngay trận đang đánh hoặc trận kế tiếp của mình. Sơ đồ ghi "bỏ giải" |
| Chỉ còn một người chưa bị loại | Người đó vô địch ngay, không phải đánh thêm |
| Bỏ đăng ký trước khi bốc thăm | Chỉ bị xoá tên |

Người đã bỏ giải hoặc đã bị loại không vào lại giải đó được, nhưng vẫn xem được.

## 5. Rớt mạng và tắt màn hình

Hiện nay máy chủ nhận ra một người qua kết nối của họ, nên đứt kết nối là thành người lạ. Trong giải, mỗi người được cấp một **mã giữ chỗ** bí mật khi đăng ký. Trình duyệt giữ mã này và dùng nó để nhận lại chỗ.

- **Tạm vắng** là khi kết nối đứt, khi trang bị ẩn (tắt màn hình, chuyển ứng dụng), hoặc khi máy không trả lời máy chủ quá 10 giây.
- **Tạm vắng giữa hai trận:** không sao, tên trong sơ đồ mờ đi. Tới lượt mà chưa về thì theo mục 4.
- **Tạm vắng giữa trận (đề xuất):** trận dừng lại ngay. TV và đối thủ thấy "HÀ mất kết nối · chờ 30". Về kịp thì đếm 3 giây rồi đánh tiếp đúng chỗ đang dở.
- Mỗi người có **tổng cộng 30 giây chờ cho cả trận**, không tính lại sau mỗi lần, để không ai tắt màn hình câu giờ. Hết 30 giây thì thua trận đó.
- **(bổ sung)** Mỗi lần vắng tính ít nhất 5 giây, dù về ngay, để không ai bật tắt màn hình liên tục phá đòn của đối thủ.
- **(bổ sung)** Người đang vắng không thể thắng. Một người hết giờ trong lúc đối thủ cũng vắng thì chờ tiếp: đối thủ về kịp thì thắng, đối thủ cũng hết giờ thì theo dòng "cả hai không có mặt".
- **Về lại khi trang còn mở:** tự nối lại và về đúng chỗ, không phải bấm gì.
- **Về lại sau khi tải lại hoặc đóng trang:** màn đầu có nút **VÀO LẠI GIẢI**, kèm tên và mã phòng. Nút chỉ hiện khi giải đó còn đang chạy.
- Cùng một mã mở ở hai nơi thì nơi mới nhất được giữ chỗ, nơi cũ thành khán giả.
- Nút **Thoát** trong giải: người còn trong giải được hỏi "Thoát là bỏ giải". Đồng ý thì tính như **BỎ GIẢI**.
- Người tổ chức vắng quá 30 giây thì quyền **BỐC THĂM** và **HUỶ GIẢI** chuyển cho người đăng ký sớm nhất đang có mặt.
- **(bổ sung)** Không còn người nào chưa bị loại có mặt, ví dụ khi Wi-Fi cả văn phòng rớt, thì mọi đồng hồ dừng và không ai bị xử thua, dù TV còn nối hay không. Người đầu tiên về thì giải chạy tiếp, trận đang gọi được đếm lại 30 giây. Sau 2 phút không ai về thì huỷ giải; phòng không còn kết nối nào thì xoá luôn.
- **(bổ sung)** TV và khán giả cũng tự nối lại khi đang có giải. Họ không có chỗ để giữ nên chỉ vào lại phòng như khán giả.

Phòng thường giữ nguyên cách cũ: đứt kết nối là thoát phòng.

## 6. TV và điện thoại

**Giữa hai trận,** TV và người xem thấy sơ đồ:

```
              GIẢI ĐẤU VĂN PHÒNG · G2NK
 TỨ KẾT             BÁN KẾT           CHUNG KẾT
 Đạt     2 ┐
 Hà      1 ┘── Đạt      ┐
 Minh    0 ┐            ├──── ?
 Lan     2 ┘── Lan      ┘
 Triều     ┐
 (thẳng)   ┘── Triều    ┐
 Uyên    2 ┐            ├──── ?
 An      0 ┘── Uyên     ┘

      TRẬN KẾ · 24     ĐẠT  –  LAN
              ĐÃ SẴN SÀNG   ĐANG CHỌN…
```

- Người thắng đậm màu, người bị loại mờ đi, cặp đang gọi có viền sáng. Số bên cạnh là số hiệp thắng.
- 8 người vừa một màn 1280×720, không phải cuộn. Tên dài được cắt bằng "…".
- Trong trận, góc TV ghi vòng và trận kế: "BÁN KẾT 1 · Kế tiếp: Triều – Uyên".
- **Điện thoại cầm ngang** thấy cùng sơ đồ, thu nhỏ. **Cầm dọc** thì thấy danh sách theo vòng, vòng đang đánh ở trên cùng.
- Trên điện thoại luôn có một dòng riêng cho mình: "Bạn gặp LAN, còn 2 trận nữa", "Tới lượt bạn", "Bạn dừng ở bán kết", hoặc "Bạn đang chờ người thắng cặp dưới".
- Vào phòng giữa giải thì thành khán giả và thấy đúng sơ đồ hiện tại. Nút **Vào hàng chờ** ẩn suốt giải.

**Kết thúc giải:** màn vô địch có ảnh tướng, tên nhà vô địch, tên á quân và sơ đồ đầy đủ. Nút **LƯU ẢNH** lưu màn này thành ảnh, như ảnh kết quả trận. Người tổ chức bấm **KẾT THÚC GIẢI**, hoặc sau 60 giây, thì phòng trở lại như thường: nhà vô địch là P1, á quân là P2, còn lại là khán giả. Ai đang vắng thì bỏ qua và lấy người kế tiếp theo thứ tự bị loại muộn nhất.

**HUỶ GIẢI** giữa chừng, có hỏi lại: trận đang đánh dừng, không có nhà vô địch, người tổ chức là P1, còn lại là khán giả.

## 7. Kỹ thuật

- Luật sơ đồ nằm trong một module riêng gồm các hàm thuần: bốc thăm (nhận hàm ngẫu nhiên từ ngoài để test được), ghi kết quả, tìm trận kế, bỏ giải. Không biết gì về mạng và đồng hồ.
- Phần giữ đồng hồ, gọi người, dừng trận và nối lại nằm trong một file máy chủ khác. `server/index.js` đã gần 500 dòng nên chỉ gọi sang.
- Trong giải, người chơi được nhận ra bằng mã số riêng, kết nối chỉ là thứ gắn vào và thay được. Mã giữ chỗ chỉ gửi cho chính người đó, không bao giờ có trong tin gửi cả phòng.
- Dừng trận là dừng vòng mô phỏng trên máy chủ, giữ nguyên trạng thái bộ máy đánh nhau. `shared/engine.js` không đổi. Phím đang giữ được xoá khi dừng.
- `room_update` có thêm phần giải đấu: bước, số giây còn lại, sơ đồ, cặp đang gọi, ai tạm vắng, ai là người tổ chức. Người vào giữa chừng nhận đủ.
- Mọi đồng hồ chạy trên máy chủ, tin gửi ghi số giây còn lại. Các mốc 8, 30, 30, 60 và 120 giây chỉnh ngắn được khi chạy test.
- Danh sách phòng công khai không hiện phòng đang có giải.
- Tên người chơi luôn được hiện như văn bản thuần.
- Dữ liệu giải nằm trong bộ nhớ máy chủ. Máy chủ khởi động lại thì mất giải, như mọi phòng hiện nay.

## 8. Cách kiểm tra

- **Test luật:** 3 tới 8 người, mỗi cỡ bốc thăm nhiều lần: đúng số trận, không cặp nào trống cả hai, chỗ trống chia đều, luôn ra đúng một nhà vô địch. Từng dòng trong bảng mục 4, ở vòng đầu, bán kết và chung kết.
- **Test qua mạng:** giải 5 người chạy từ đăng ký tới vô địch mà không ai bấm bắt đầu trận; đứt kết nối giữa trận rồi về kịp, về trễ, về hai lần vượt tổng 30 giây; tải lại trang; mã giữ chỗ sai; người tổ chức biến mất; vào phòng giữa giải; huỷ giải lúc đang đánh, đang gọi và đang dừng.
- **Không đổi phần cũ:** mọi test hiện có vẫn qua, không sửa test nào.
- **Xem bằng mắt:** sơ đồ 3, 5 và 8 người trên TV, điện thoại ngang và dọc; tên dài 20 ký tự; ảnh vô địch.
- **Cần thử trên điện thoại thật:** tắt màn hình giữa trận trên iPhone và Android rồi mở lại.

## Để người làm tự quyết

Hiệu ứng bốc thăm, âm thanh, màu và nét của đường nối sơ đồ, cách trình bày danh sách theo vòng khi cầm dọc.
