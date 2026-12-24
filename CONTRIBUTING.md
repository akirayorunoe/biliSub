# 🤝 Đóng góp

Cảm ơn bạn đã quan tâm! Mọi issue và PR đều được hoan nghênh.

## Chuẩn bị
```bash
git clone <repo-url> && cd bilisub-translate
npm install
npm run start:chrome     # hoặc start:firefox; tự reload khi sửa code
```

## Trước khi gửi PR
```bash
npm run check            # unit test + web-ext lint, phải pass
```
- Giữ JS thuần, không thêm bundler. Content script phải là script classic (không `import`).
- Thông báo cho người dùng viết bằng tiếng Việt, ngắn gọn.
- Thêm test cho logic thuần (parser, định dạng phụ đề, prompt) trong `tests/`.
- Tăng `version` ở **cả** `manifest.json` và `package.json` khi phát hành.

## Báo lỗi
Vui lòng gửi kèm:
- Trình duyệt và phiên bản (Chrome 1xx / Firefox Android 1xx…), bộ dịch đang dùng
- Link video
- Dòng trạng thái trên nút 译, hoặc **Nhật ký ffmpeg** (khi tải video)
- Console log: `F12` trên trang Bilibili; với background thì mở `chrome://extensions` → *Inspect views: service worker*

## Những chỗ hay hỏng
| Khi | Sửa ở |
|---|---|
| chatgpt.com đổi giao diện | `SEL` trong `src/chatgpt-bridge.js` |
| Bilibili đổi API phụ đề/luồng | `Bili` trong `src/content.js` |
| Bilibili đổi DOM trình phát | `UI.attach()` (selector container) trong `src/content.js` |
| Model Gemini đổi tên | `DEFAULTS.geminiModel` trong `src/settings.js`, datalist trong `options.html` |

## Thêm bộ dịch mới
Trong `src/providers.js`, viết hàm `xxxSession(settings, meta)` trả về `{ name, chunkSize, translate(lines, ctx) }`. Hàm `translate` phải trả về mảng có **đúng** `lines.length` chuỗi. Dùng `buildSystemPrompt` / `buildUserPrompt` / `parseTranslations`. Sau đó đăng ký trong `createSession` và `PROVIDERS` (`src/settings.js`), rồi thêm host vào `host_permissions`.

## Thêm trang web mới
1. Viết một adapter giống `Bili` trong `src/content.js`: `parseId()` để nhận diện video theo URL, và hàm lấy cues dạng `[{ from, to, text }]` (giây).
2. Thêm domain vào `content_scripts.matches` và `host_permissions`.
3. Phần dịch, overlay và cache dùng lại nguyên vẹn.
