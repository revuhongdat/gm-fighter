import { getFighterConfig } from './fighters.js?v=stages1';

// Câu riêng cho một cặp tướng, được ưu tiên hơn câu theo vai trò.
// Khoá là hai mã tướng xếp theo bảng chữ cái, ví dụ:
//   'dat|hoang': { first: 'dat', open: 'Câu mở', replies: ['Câu đáp'] },
export const FIGHTER_LINES = {};

const DEV = 'Developer';
const CS = 'Customer Support';
const QA = 'QA / Tester';
const BA = 'BA';
const DESIGNER = 'Designer';
const PM = 'PM';
const ACCOUNTANT = 'Kế toán';

// [vai mở lời, câu mở, vai đáp, các câu đáp để chọn ngẫu nhiên]
const ROLE_LINES = [
  [DEV, 'Máy tôi vẫn chạy mà!', QA,
    ['Thế giao luôn máy bạn cho khách nhé?', 'Update module chưa?', 'Tài liệu có ghi không?']],
  [CS, 'Khách báo lỗi lần thứ mười rồi!', DEV, ['Ctrl F5 chưa?']],
  [BA, 'Yêu cầu có đổi chút xíu...', DEV, ['Chút xíu là đập đi làm lại hả?']],
  [DESIGNER, 'Lệch 2 pixel rồi kìa!', DEV, ['Màn hình bạn lệch đó!']],
  [PM, 'Bao giờ xong?', DEV, ['Sắp xong. Vẫn sắp như hôm qua.']],
  [ACCOUNTANT, 'Bàn phím cơ mà ghi văn phòng phẩm?', DEV, ['Thì dùng trong văn phòng mà!']],
  [DEV, 'Ai viết đoạn code này vậy?', DEV, ['Git blame đi, tên bạn đó.']],
  [CS, 'Khách tìm ra bug trước QA luôn!', QA, ['Khách giỏi vậy, tuyển luôn đi!']],
  [QA, 'Tài liệu một đằng, app chạy một nẻo!', BA, ['Đằng đó là bản cũ rồi.']],
  [QA, 'Nút này bấm được không?', DESIGNER, ['Không, để ngắm thôi.']],
  [PM, 'Test nhanh trong chiều nay nhé!', QA, ['Nhanh hay kỹ, chọn một!']],
  [QA, 'Tháng này tìm ra 99 bug!', ACCOUNTANT, ['Thưởng theo bug thì phá sản mất.']],
  [CS, 'Khách muốn thêm một nút nữa!', BA, ['Nút đó chốt bỏ ba lần rồi.']],
  [CS, 'Khách khen đẹp mà không biết bấm đâu!', DESIGNER, ['Khen đẹp là được, cảm ơn!']],
  [CS, 'Khách hỏi bao giờ có tính năng mới?', PM, ['Cứ nói là sắp có.']],
  [ACCOUNTANT, 'Trà sữa này ghi vào chi phí nào?', CS, ['Chăm sóc khách hàng, khách là mình.']],
  [CS, 'Ca này bạn nhận nhé?', CS, ['Mình đang nghe máy... alo?']],
  [BA, 'Luồng này thiếu một màn hình!', DESIGNER, ['Thừa ba màn hình thì có!']],
  [PM, 'Chốt yêu cầu chưa?', BA, ['Chốt rồi, chốt lần thứ năm.']],
  [ACCOUNTANT, 'Quy trình này cần mấy chữ ký?', BA, ['Vẽ hết sơ đồ mới đếm được.']],
  [PM, 'Chỉnh nhẹ thôi, chiều nay nhé!', DESIGNER, ['Nhẹ là file final_final_03 đấy!']],
  [ACCOUNTANT, 'Mua font chữ mà tận năm triệu?', DESIGNER, ['Rẻ rồi, chữ nào cũng đẹp!']],
  [ACCOUNTANT, 'Hoá đơn buổi team building đâu?', PM, ['Để mình họp rồi trả lời.']],
];

// Trả về null khi cặp này không có câu nào, lúc đó mỗi tướng dùng câu chào riêng.
export function pickDialogue(p1Id, p2Id, random = Math.random) {
  const p1 = getFighterConfig(p1Id);
  const p2 = getFighterConfig(p2Id);
  const own = FIGHTER_LINES[[p1.id, p2.id].sort().join('|')];
  let first;
  let open;
  let replies;
  if (own) {
    first = own.first === p1.id ? 'p1' : 'p2';
    ({ open, replies } = own);
  } else {
    const line = ROLE_LINES.find(([opener, , replier]) =>
      (opener === p1.role && replier === p2.role) || (opener === p2.role && replier === p1.role));
    if (!line) return null;
    first = line[0] === p1.role ? 'p1' : 'p2';
    [, open, , replies] = line;
  }
  return { first, open, reply: replies[Math.floor(random() * replies.length)] };
}
