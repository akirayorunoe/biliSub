<div align="center">

<img src="icons/icon128.png" width="96" alt="">

# BiliSub Translate

**Dịch phụ đề video Bilibili bằng AI, hiểu ngữ cảnh cả video, hiển thị song ngữ. Tải video kèm phụ đề đã dịch.**
**100% miễn phí · Chrome / Edge / Firefox · Firefox Android**

[Tính năng](#-tính-năng) · [Cài đặt](#-cài-đặt) · [Sử dụng](#-sử-dụng) · [Android](docs/ANDROID.md) · [FAQ](docs/FAQ.md) · [Kiến trúc](docs/ARCHITECTURE.md) · [Đóng góp](CONTRIBUTING.md)

</div>

---

## ✨ Tính năng

- 🎯 **Dịch sát nghĩa theo ngữ cảnh.** Mỗi lô phụ đề được gửi kèm tiêu đề, mô tả video, các câu trước (đã dịch) và các câu sau. AI tự sửa lỗi nhận dạng giọng nói và giữ xưng hô (tôi/bạn/anh/em…) nhất quán suốt video. Có từ điển thuật ngữ riêng.
- 🤖 **Nhiều bộ dịch, đều miễn phí:**
  | Bộ dịch | Cần gì | Chất lượng |
  |---|---|---|
  | Google Gemini *(mặc định)* | API key miễn phí, 1 phút, không cần thẻ | ★★★★★ |
  | ChatGPT Web | Tài khoản chatgpt.com (kể cả Free), **không cần API key** | ★★★★★ |
  | OpenAI-compatible | Groq / OpenRouter `:free` / Ollama / chat2api… | ★★★–★★★★ |
  | Google Translate | Không cần gì cả | ★★★ |

  Không nhập key nào vẫn chạy được (tự dùng Google Translate). Bộ dịch chính lỗi thì tự chuyển sang Google.
- 🗣️ **Video không có phụ đề?** Nhận dạng giọng nói bằng Whisper large-v3 qua Groq (key miễn phí).
- 📺 **Song ngữ ngay trên trình phát:** bản dịch + bản gốc, chữ tự co theo kích thước video, hoạt động cả khi toàn màn hình.
- ⬇️ **Tải video kèm phụ đề dịch** (ffmpeg.wasm chạy ngay trong trình duyệt, không cần server):
  - Phụ đề mềm MP4/MKV gồm 3 track: bản dịch / song ngữ / gốc. Nhanh vì không mã hóa lại.
  - Ghi cứng phụ đề vào hình (song ngữ hoặc chỉ bản dịch).
  - Hoặc tải file `.srt`.
- 📱 **Android:** chạy trên Firefox Android, nút điều khiển to vừa ngón tay.
- ⚡ Bản dịch được lưu đệm theo video. Dịch đoạn đang xem trước. Theo kịp khi chuyển tập hoặc video (SPA).

## 📦 Cài đặt

### Cách 1 – Tải bản build sẵn (Chrome / Edge)
Vào **[Releases](https://github.com/akirayorunoe/biliSub/releases/latest)**, tải `bilisub_translate-x.y.z.zip`, **giải nén**, rồi làm theo bước *Load unpacked* bên dưới (chọn thư mục vừa giải nén).

File `.xpi` cho Firefox / Android chỉ có trong Release khi repo đã cấu hình khóa ký AMO. Nếu chưa có, bạn tự ký miễn phí theo [docs/ANDROID.md](docs/ANDROID.md#1-ký-xpi-miễn-phí-qua-amo).

### Cách 2 – Build từ mã nguồn
Cần [Node.js](https://nodejs.org) ≥ 18 và Git.

```bash
git clone <repo-url> bilisub-translate
cd bilisub-translate
npm install        # cài dependencies + tự copy ffmpeg.wasm vào vendor/
npm run build      # → web-ext-artifacts/bilisub_translate-<version>.zip
```

> ⚠️ Nhớ chạy `npm install` trước khi nạp extension. Thiếu thư mục `vendor/` thì chức năng **tải video** không chạy.

### 🖥️ Chrome / Edge / Brave / Opera (desktop)
1. Mở `chrome://extensions` (Edge: `edge://extensions`).
2. Bật **Developer mode** (góc phải trên).
3. Bấm **Load unpacked**, chọn thư mục repo (thư mục có `manifest.json`).
4. Ghim icon extension lên thanh công cụ.

Cập nhật: `git pull && npm install`, rồi bấm ↻ **Reload** ở thẻ extension.

### 🦊 Firefox (desktop)
- **Thử nhanh:** `about:debugging#/runtime/this-firefox` → **Load Temporary Add-on…** → chọn `manifest.json`. Extension sẽ mất khi tắt Firefox.
- **Cài cố định:** ký miễn phí qua AMO bằng `npm run sign` (xem [docs/ANDROID.md](docs/ANDROID.md#1-ký-xpi-miễn-phí-qua-amo)), rồi kéo file `.xpi` vào Firefox.

### 📱 Android
Chrome Android **không hỗ trợ extension**, nên hãy dùng **Firefox for Android**. Hướng dẫn chi tiết từng bước: **[docs/ANDROID.md](docs/ANDROID.md)**.

Tóm tắt: ký `.xpi` (miễn phí) → Firefox Android → *Settings → About Firefox* → chạm logo 5 lần → *Install add-on from file*.

### 🍎 iOS
Chưa hỗ trợ (Safari bắt buộc đóng gói bằng Xcode và phát hành qua App Store).

## 🚀 Sử dụng

### Bước 1 – Chọn bộ dịch (khuyên dùng, 1 phút)
Bấm icon extension (Android: *menu ⋮ → Extensions → BiliSub Translate*) để mở **Cài đặt**:

<details open>
<summary><b>Gemini (khuyên dùng)</b></summary>

1. Vào <https://aistudio.google.com/apikey> và đăng nhập Google.
2. **Create API key**, rồi copy key (`AIza…`).
3. Dán vào ô *Gemini API key* → **Lưu** → **Dịch thử**.

Gặp lỗi 429 (hết lượt free) thì đổi model sang `gemini-flash-lite-latest`.
</details>

<details>
<summary><b>ChatGPT Web (không cần API key)</b></summary>

1. Đăng nhập <https://chatgpt.com> trong **cùng trình duyệt**.
2. Trong Cài đặt chọn *ChatGPT Web* → **Lưu** → **Dịch thử**.
3. Extension tự mở một tab chatgpt.com ở chế độ *chat tạm thời* (không lưu lịch sử). **Đừng đóng tab đó** khi đang dịch.

Cả video được dịch trong một hội thoại nên ChatGPT nhớ ngữ cảnh. Lưu ý: tự động hóa giao diện web là vùng xám trong điều khoản của OpenAI, và gói Free bị giới hạn lượt.
</details>

<details>
<summary><b>Groq / OpenRouter / Ollama / chat2api (OpenAI-compatible)</b></summary>

| Dịch vụ | Base URL | Model gợi ý |
|---|---|---|
| Groq (free) | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` |
| OpenRouter (free) | `https://openrouter.ai/api/v1` | model có đuôi `:free` |
| Ollama (máy bạn) | `http://localhost:11434/v1` | `qwen2.5:7b` |
| chat2api (tự host proxy ChatGPT) | `http://<server>:5005/v1` | `gpt-4o-mini` |
</details>

<details>
<summary><b>Groq key cho video không có phụ đề (tùy chọn)</b></summary>

Tạo key miễn phí ở <https://console.groq.com/keys>, dán vào ô *Groq API key*. Key này chỉ được dùng khi video không có phụ đề CC/AI.
</details>

### Bước 2 – Xem video
1. **Đăng nhập Bilibili.** Phụ đề AI (`ai-zh`) chỉ trả về khi đã đăng nhập.
2. Mở bất kỳ video nào, ví dụ <https://www.bilibili.com/video/BV18g1MzqEQa/>.
3. Góc trái dưới có nút **译** hiện trạng thái (🟡 đang dịch · 🟢 xong · 🔴 lỗi). Phụ đề song ngữ hiện ngay trên video.
4. Chạm nút **译** để mở menu:
   - **Hiển thị:** Song ngữ → Chỉ bản dịch → Tắt
   - **⬇ Tải video (kèm phụ đề dịch)**
   - **↻ Dịch lại video này** (xóa cache, dịch lại)
   - **⚙ Cài đặt**
5. Tắt CC gốc của Bilibili để phụ đề không bị chồng lên nhau.

### Bước 3 – Tải video (tùy chọn)
**译 → ⬇ Tải video** mở trang tải xuống:

| Chế độ | Tốc độ | Dùng khi |
|---|---|---|
| **Nhúng phụ đề mềm** (MP4/MKV) | ⚡ Nhanh | Xem bằng VLC, MX Player, mpv, Just Player… (đổi track phụ đề được) |
| **Ghi cứng vào hình** | 🐢 Chậm | Cần phụ đề hiện ở mọi nơi (đăng lại, gửi Zalo, điện thoại không chọn được track) |
| Video + `.srt` riêng | ⚡ Nhanh | Muốn sửa phụ đề sau |
| Chỉ `.srt` | Tức thì | Chỉ cần phụ đề |

Mẹo: trên điện thoại nên chọn **720P/480P**. Chế độ ghi cứng ở 1080P rất chậm và tốn RAM.

## ⚙️ Cài đặt chi tiết

| Tùy chọn | Mô tả |
|---|---|
| Ngôn ngữ đích | vi, en, ja, ko, zh-TW, th, id, fr, es, de, ru |
| Bộ dịch | Gemini / ChatGPT Web / OpenAI-compatible / Google |
| Tự chuyển Google khi lỗi | Bật mặc định. Giúp video luôn có phụ đề |
| Từ điển thuật ngữ | Mỗi dòng một cặp `gốc = dịch`, ví dụ `UP主 = uploader` |
| Chế độ hiển thị / Cỡ chữ | Song ngữ, chỉ bản dịch, tắt; 0.6×–2× |
| Xóa bộ nhớ đệm | Xóa toàn bộ bản dịch đã lưu |

## 🔒 Quyền riêng tư
Không có server riêng, không thu thập dữ liệu. Phụ đề chỉ được gửi tới bộ dịch **bạn chọn**. API key lưu trong `storage.local` của trình duyệt. Chi tiết: [PRIVACY.md](PRIVACY.md).

## 🚀 Phát hành (maintainer)
1. Tăng `version` ở `manifest.json` và `package.json`, rồi commit.
2. `git tag v<version> && git push origin v<version>`
3. GitHub Actions ([release.yml](.github/workflows/release.yml)) tự test, build và tạo Release kèm file `.zip`.
4. *(Tùy chọn)* Thêm secrets `AMO_JWT_ISSUER` và `AMO_JWT_SECRET` (*Settings → Secrets and variables → Actions*) để Release kèm thêm file `.xpi` đã ký cho Firefox/Android.

## 🛠️ Phát triển

```bash
npm install            # deps + vendor ffmpeg.wasm
npm test               # unit test (node:test)
npm run lint           # web-ext lint (chuẩn AMO)
npm run check          # test + lint
npm run build          # zip → web-ext-artifacts/
npm run start:chrome   # mở Chromium với extension, tự reload khi sửa code
npm run start:firefox  # tương tự với Firefox
npm run start:android -- --android-device=<adb-id>   # chạy trên điện thoại qua USB
npm run sign           # ký .xpi qua AMO (cần WEB_EXT_API_KEY/SECRET)
```

Cấu trúc mã nguồn và lý do chọn giải pháp: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Gặp lỗi: [docs/FAQ.md](docs/FAQ.md).

## 🤝 Đóng góp
Rất hoan nghênh issue và PR. Xem [CONTRIBUTING.md](CONTRIBUTING.md), đặc biệt khi Bilibili hoặc chatgpt.com đổi giao diện/API.

## 📄 Giấy phép
Mã nguồn: [MIT](LICENSE). Bản build có kèm `@ffmpeg/core` (GPL-2.0-or-later). Xem [LICENSE](LICENSE).

> Dự án không liên kết với Bilibili, OpenAI hay Google. Chỉ tải và dùng nội dung bạn có quyền sử dụng, và tôn trọng bản quyền của người sáng tạo.
