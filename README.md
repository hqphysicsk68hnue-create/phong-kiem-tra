# Phòng kiểm tra

Bản mẫu trang giao đề kiểm tra online cho giáo viên.

## Có gì
- Nạp đề từ file Word (.docx), xem trước và sửa đáp án.
- Bốn phần: trắc nghiệm, đúng/sai (chấm từng ý), trả lời ngắn, tự luận.
- Quản lí lớp: thêm lớp, dán danh sách từ Excel để thêm, sửa hoặc thay toàn bộ học sinh, có xem trước thay đổi.
- AI gợi ý đáp án, barem và điểm tự luận; giáo viên duyệt mới có hiệu lực.
- Trộn đề theo nhóm g0 đến g3.
- Làm bài có hẹn giờ, cảnh báo và đếm số lần rời tab.
- Tự luận: học sinh gõ chữ hoặc nộp ảnh bài viết tay, giáo viên chấm theo lời giải và barem.

## Mẫu file Word
| Nội dung | Cách ghi |
|---|---|
| Phần | `PHẦN I`, `PHẦN II`, `PHẦN III`, `PHẦN IV` |
| Câu hỏi | `Câu 1.` |
| Đáp án đúng | Gạch chân hoặc tô đỏ chữ cái `A.` hoặc `a)` |
| Trả lời ngắn | `A. 2,5` hoặc `Đáp án: 2,5` |
| Tự luận | Lời giải đặt sau dòng `Lời giải:` |

Đặt ký hiệu trộn trên một dòng riêng phía trên nhóm câu: `<g0>` giữ nguyên, `<g1>` trộn câu hỏi, `<g2>` trộn đáp án, `<g3>` trộn cả hai.

## Giới hạn
Đây là bản mẫu, **chưa dùng để kiểm tra thật**:
- Đáp án nằm trong trang nên người xem có thể tìm thấy.
- Đề, bài làm và điểm chỉ lưu trên trình duyệt đang mở, không gửi về cho giáo viên.
- **Không đưa danh sách học sinh thật vào kho mã công khai.** Danh sách nhập trên trang chỉ nằm trong trình duyệt của người nhập.
- Các nút AI cần khóa của người dùng, nhập ở **Kết nối AI**: Gemini Flash (miễn phí, chỉ gợi ý đáp án và barem) hoặc Claude (trả phí, đủ chức năng). Khóa chỉ nằm trong trình duyệt. **Không ghi khóa API vào mã nguồn.**
- Điều khoản Gemini API không cho dùng trong trang mà người dưới 18 tuổi có thể truy cập: trước khi mở trang cho học sinh phải tách phần giáo viên ra trang riêng.

## Chạy thử trên máy
```
python3 -m http.server 8000
```
Mở `http://localhost:8000`.
