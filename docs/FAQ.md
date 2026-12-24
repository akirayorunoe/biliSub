# ❓ FAQ & xử lý sự cố

Dòng trạng thái trên nút **译** cho biết lỗi gì. Tra theo bảng dưới.

## Phụ đề / dịch

| Thông báo | Nguyên nhân | Cách xử lý |
|---|---|---|
| *Video không có phụ đề. Hãy đăng nhập Bilibili…* | Video không có CC, hoặc bạn chưa đăng nhập nên không thấy phụ đề AI | Đăng nhập Bilibili; hoặc nhập **Groq key** để nhận dạng giọng nói |
| *Chưa nhập Gemini API key → dùng Google Translate* | Chưa có key | Vẫn dịch được bằng Google. Muốn chất lượng cao hơn thì nhập key |
| *Gemini HTTP 429* | Hết lượt miễn phí theo phút/ngày | Chờ một lát (extension tự thử lại), hoặc đổi model sang `gemini-flash-lite-latest` |
| *Gemini HTTP 400 … API key not valid* | Key sai | Tạo lại key ở aistudio.google.com/apikey |
| *Gemini HTTP 404 … model* | Tên model không còn tồn tại | Đổi về `gemini-flash-latest` |
| *Line count mismatch* | AI trả sai số dòng | Extension tự chia nhỏ lô; vẫn lỗi thì chuyển Google cho lô đó |
| *Dùng Google Translate dự phòng* | Bộ dịch chính lỗi | Xem thông báo lỗi kèm theo |
| Phụ đề bị lệch hoặc thuộc video khác | Lỗi phía Bilibili với phụ đề AI | Bấm **↻ Dịch lại**, hoặc tải lại trang khi đã đăng nhập |
| Không thấy nút 译 | Extension chưa chạy trên trang | Tải lại trang; kiểm tra extension đã bật và (Firefox) đã **Cấp quyền** |
| Phụ đề không hiện khi toàn màn hình (mobile) | `m.bilibili.com` dùng toàn màn hình gốc của `<video>` | Bật **Desktop site** |

## ChatGPT Web

| Thông báo | Cách xử lý |
|---|---|
| *Không kết nối được tab chatgpt.com* | Mở <https://chatgpt.com>, đăng nhập, tải lại tab |
| *Không tìm thấy ô chat* | Tắt các popup trên chatgpt.com (cookie, cập nhật…); có thể OpenAI đã đổi giao diện, xem bên dưới |
| *ChatGPT không trả lời* | Hết lượt của gói Free, hoặc đang bị yêu cầu xác minh "tôi không phải robot". Mở tab chatgpt.com để xử lý |
| Tab ChatGPT tự mở ra | Đây là cách bộ dịch hoạt động; đừng đóng tab khi đang dịch |

**OpenAI đổi giao diện?** Sửa các selector trong `SEL` ở [`src/chatgpt-bridge.js`](../src/chatgpt-bridge.js) (ô nhập, nút gửi, nút dừng, tin nhắn assistant), rồi gửi PR.

## Tải video

| Thông báo | Nguyên nhân | Cách xử lý |
|---|---|---|
| *Tải luồng thất bại: HTTP 403* | Link luồng hết hạn (khoảng 2 giờ) hoặc CDN chặn | Đóng trang tải, bấm lại **⬇ Tải video** từ trang video |
| *Không lấy được luồng video* | Video cần đăng nhập/VIP, hoặc API đổi | Đăng nhập Bilibili; báo issue nếu vẫn lỗi |
| Trang tải bị treo hoặc đóng đột ngột | Hết RAM | Chọn chất lượng thấp hơn |
| *ffmpeg lỗi (mã 1)* | Xem **Nhật ký ffmpeg** ở cuối trang | Gửi log khi tạo issue |
| Chỉ có lựa chọn "Không phụ đề" | Video chưa có phụ đề hoặc bản dịch | Mở trang tải sau khi trình phát đã hiện phụ đề |
| *ffmpeg.wasm* không nạp được | Thiếu `vendor/` | Chạy `npm install` rồi reload extension |
| Không phát được video H.265 | Thiết bị cũ không hỗ trợ | Chọn chất lượng có **H.264** |
| Ghi cứng quá chậm | Mã hóa lại video bằng WebAssembly đơn luồng | Dùng phụ đề mềm, hoặc chọn 480P/720P |

## Câu hỏi chung

**Có thực sự miễn phí không?** Có. Gemini và Groq có gói free không cần thẻ, ChatGPT Web dùng tài khoản Free, còn Google Translate không cần key. Extension không có server và không thu phí.

**Có hỗ trợ YouTube hay trang khác không?** Hiện tại chỉ hỗ trợ Bilibili. Kiến trúc dùng adapter theo trang, xem [CONTRIBUTING.md](../CONTRIBUTING.md#thêm-trang-web-mới).

**Bản dịch được lưu ở đâu?** Trong `storage.local` của trình duyệt (80 video gần nhất). Xóa bằng nút trong Cài đặt.

**Có bị khóa tài khoản ChatGPT không?** Extension dùng giao diện như người thật, nhưng tự động hóa vẫn là vùng xám trong điều khoản của OpenAI. Nếu lo, hãy dùng Gemini.
