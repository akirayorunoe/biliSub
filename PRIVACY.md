# Chính sách quyền riêng tư – BiliSub Translate

BiliSub Translate **không có server riêng** và **không thu thập, lưu trữ hay bán** bất kỳ dữ liệu nào của bạn.

## Dữ liệu được xử lý và gửi đi đâu
| Dữ liệu | Gửi tới | Khi nào |
|---|---|---|
| Nội dung phụ đề, tiêu đề, mô tả video | **Bộ dịch bạn chọn**: Google Gemini API, chatgpt.com (qua tab của bạn), endpoint OpenAI-compatible bạn cấu hình, hoặc Google Translate | Khi dịch |
| Audio của video | Groq (Whisper) | Chỉ khi video không có phụ đề **và** bạn đã nhập Groq key |
| Yêu cầu tới Bilibili (thông tin video, phụ đề, luồng) | bilibili.com và CDN của Bilibili, kèm cookie đăng nhập của bạn | Khi xem/tải video |
| Font phụ đề | cdn.jsdelivr.net | Khi ghi cứng phụ đề lần đầu |

Mỗi dịch vụ bên thứ ba áp dụng chính sách riêng của họ.

## Lưu trên máy bạn
API key, cài đặt và bản dịch đã lưu đệm (tối đa 80 video) được lưu trong `storage.local` của trình duyệt và không bao giờ rời khỏi máy, trừ API key được gửi tới chính dịch vụ tương ứng. Gỡ extension hoặc bấm "Xóa bộ nhớ đệm" để xóa.

## Liên hệ
Mở issue trên repo GitHub của dự án.
