# 🏗️ Kiến trúc

## Luồng xử lý

```
www/m.bilibili.com ── src/content.js
  1. bvid + p từ URL ─► api.bilibili.com/x/web-interface/view        → aid, cid, title, desc
  2. x/player/wbi/v2?aid&cid ─► danh sách phụ đề                       (CC người làm > ai-zh > khác)
     └─ không có ─► x/player/playurl (audio nhỏ nhất) ─► background: Groq Whisper (src/asr.js)
  3. runtime.connect('translate') ─► src/background.js
        • chia lô 40–80 dòng, bắt đầu từ vị trí đang xem
        • ngữ cảnh: tiêu đề + mô tả + 6 dòng trước (kèm bản dịch) + 3 dòng sau
        • provider (src/providers.js): Gemini | ChatGPT Web | OpenAI-compatible | Google
        • lỗi ─► thử lại ─► chia đôi lô ─► Google dự phòng
        • cache storage.local theo provider|lang|bvid:cid:source
  4. Overlay Shadow DOM trong container của player, đồng bộ bằng binary search + rAF

Tải video ── 译 menu ─► content lấy x/player/wbi/playurl (DASH) ─► background mở download.html
  download.js: fetch luồng (DNR gắn Referer) ─► ffmpeg.wasm
     soft  : -c copy + 3 track mov_text/srt
     burn  : libass (subtitles=sub.ass:fontsdir=/fonts) + libx264 ultrafast
     sidecar / srt-only
```

## Cấu trúc thư mục

| File | Vai trò |
|---|---|
| `manifest.json` | MV3 dùng chung: Chrome đọc `background.service_worker`, Firefox đọc `background.scripts` |
| `src/content.js` | Adapter Bilibili, overlay, nút 译, đồng bộ video, theo dõi điều hướng SPA |
| `src/background.js` | Điều phối job dịch, cache, router message, mở trang tải |
| `src/providers.js` | Prompt, đọc kết quả AI trả về, các provider |
| `src/chatgpt-web.js` | Quản lý tab chatgpt.com (phía background) |
| `src/chatgpt-bridge.js` | Content script trên chatgpt.com: gõ prompt, chờ, đọc câu trả lời |
| `src/asr.js` | Groq Whisper |
| `src/bili-net.js` | Rule declarativeNetRequest gắn `Referer` cho CDN Bilibili (chỉ cho request của extension) |
| `src/subformat.js` | Tạo SRT/ASS, mã ISO 639-2 |
| `src/settings.js` | Giá trị mặc định, danh sách ngôn ngữ và provider |
| `options.html/js` | Trang cài đặt (cũng là popup) |
| `download.html/js` | Trang tải video |
| `scripts/vendor-ffmpeg.mjs` | Copy ffmpeg.wasm từ node_modules vào `vendor/` (chạy ở postinstall) |
| `tests/` | Unit test (`node --test`) |

## Lý do chọn giải pháp (đã nghiên cứu)

| Dự án | License | Kết luận |
|---|---|---|
| [IndieKKY/bilibili-subtitle](https://github.com/IndieKKY/bilibili-subtitle) | MIT | Dùng lại cách lấy phụ đề: `x/web-interface/view` → `x/player/wbi/v2?aid&cid`, không cần ký WBI, gửi cookie |
| [ChatGPTBox](https://github.com/ChatGPTBox-dev/chatGPTBox) | MIT | Gọi thẳng `backend-api/conversation` nên phải tự làm sentinel, proof-of-work và Arkose. OpenAI đổi các cơ chế này liên tục (PoW đổi lại vào 5/2026). **Không theo.** Thay vào đó điều khiển giao diện thật của chatgpt.com, để trang tự xử lý Turnstile/PoW |
| gpt4free, chat2api | GPL / khác | Cần server riêng. Hỗ trợ gián tiếp qua provider "OpenAI-compatible" |
| [ffmpeg.wasm](https://github.com/ffmpegwasm/ffmpeg.wasm) | MIT + GPL core | Ghép DASH, mov_text, libass, x264 ngay trong trình duyệt. Dùng bản single-thread vì extension page không có SharedArrayBuffer |
| Immersive Translate | Đóng mã nguồn | Không dùng được |
| Endpoint Edge Translator | — | `edge.microsoft.com/translate/auth` đã trả 404, bỏ |
| Google `gtx` | — | Bị giới hạn theo IP rất nhanh, nên chỉ làm dự phòng; endpoint chính là `translate-pa` (dịch trang của Chrome) |

## Quyết định thiết kế
- **Không có bước build/bundler.** JS thuần + ES modules để dễ đọc, dễ đóng góp. Content script là file classic (MV3 không hỗ trợ module cho content script).
- **Một job dịch = một Port.** Khi MV3 service worker bị thu hồi, content tự kết nối lại và nhờ cache nên tiếp tục ngay chỗ dừng.
- **DNR Referer chỉ áp cho `tabIds: [-1, tab trang tải]`.** Không đụng tới request của chính trang Bilibili.
- **JSON schema** (Gemini) và parser chịu lỗi (fence, object, đánh số) để luôn ra đúng số dòng.
