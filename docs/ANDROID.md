# 📱 Dùng BiliSub Translate trên Android

Chrome Android **không chạy extension**. Lựa chọn tốt nhất là **Firefox for Android**: hỗ trợ extension MV3 chính thức và chạy đúng bản extension dùng trên desktop.

| Trình duyệt | Hỗ trợ | Ghi chú |
|---|---|---|
| **Firefox (Release/Beta)** | ✅ Khuyên dùng | Cần file `.xpi` **đã ký** (ký miễn phí, xem bên dưới) |
| Firefox Nightly | ✅ | Có thể tắt kiểm tra chữ ký để cài bản chưa ký |
| Chrome | ❌ | Không hỗ trợ extension |
| Edge Android | ❌ | Chỉ cài được extension trong danh sách của Microsoft |
| Kiwi | ❌ | Đã ngừng phát triển (01/2025) |
| Lemur, Quetta, các trình duyệt Chromium khác | ⚠️ Chưa thử | Một số cho cài file zip/crx. Bạn có thể thử bằng file zip |

---

## 1. Ký `.xpi` miễn phí qua AMO

Firefox bản thường chỉ cài extension đã được Mozilla ký. Chế độ **unlisted** ký tự động trong vài phút, không công khai extension và hoàn toàn miễn phí.

1. Tạo tài khoản tại <https://addons.mozilla.org>.
2. Lấy API key tại <https://addons.mozilla.org/developers/addon/api/key/>. Bạn sẽ có **JWT issuer** và **JWT secret**.
3. Trên máy tính, trong thư mục repo:

   ```bash
   npm install
   # macOS / Linux / Git Bash
   export WEB_EXT_API_KEY="user:12345:67"
   export WEB_EXT_API_SECRET="xxxxxxxx"
   # PowerShell
   # $env:WEB_EXT_API_KEY="user:12345:67"; $env:WEB_EXT_API_SECRET="xxxxxxxx"

   npm run sign
   ```
4. File đã ký nằm ở `web-ext-artifacts/*.xpi`. Chép file này sang điện thoại (USB, Google Drive, Telegram…).

> Mỗi lần ký cần tăng `version` trong `manifest.json` (AMO không ký lại cùng một version).

## 2. Cài `.xpi` lên Firefox Android

1. Cài **Firefox** từ Google Play.
2. Mở **Settings → About Firefox**, chạm vào **logo Firefox 5 lần** cho tới khi thấy thông báo *"Debug menu enabled"*.
3. Quay lại **Settings**. Kéo xuống sẽ thấy mục **Install add-on from file**.
4. Chọn file `.xpi`, rồi bấm **Add** để cấp quyền.
5. Mở **⋮ → Extensions → BiliSub Translate → Settings**:
   - Nếu thấy khung đỏ **"Cần cấp quyền"**, bấm **Cấp quyền**.
   - Nhập Gemini key (hoặc chọn bộ dịch khác), rồi **Lưu → Dịch thử**.

### Firefox Nightly: cài bản chưa ký (cho dev)
`about:config` → `xpinstall.signatures.required` = `false`. Sau đó cài file `.zip`/`.xpi` chưa ký theo các bước ở trên.

## 3. Xem video trên điện thoại

1. Mở <https://www.bilibili.com> và **đăng nhập**. Phụ đề AI cần đăng nhập.
2. **Nên bật "Desktop site"** (⋮ → *Desktop site*):
   - `m.bilibili.com` hay chặn bằng popup "mở app", giới hạn chất lượng và dùng chế độ toàn màn hình gốc của `<video>`. Ở chế độ đó overlay phụ đề có thể không hiện.
   - Bản desktop dùng trình phát đầy đủ nên phụ đề vẫn hiện khi toàn màn hình.
3. Mở video. Nút **译** nằm góc trái dưới. Chạm vào để đổi chế độ hiển thị, tải video hoặc dịch lại.
4. Nên xoay ngang và dùng toàn màn hình của trình phát Bilibili (nút ⛶ trong player).

### Chọn bộ dịch trên điện thoại
- **Gemini:** tốt nhất cho mobile vì không cần mở thêm tab.
- **ChatGPT Web:** chạy được, nhưng cần đăng nhập chatgpt.com trong Firefox Android. Extension sẽ mở thêm một tab ngầm; đừng đóng tab đó khi đang dịch. Firefox Android có thể làm chậm tab ngầm, nên dịch sẽ chậm hơn trên desktop.

### Tải video trên điện thoại
- Chọn **720P hoặc 480P**. Toàn bộ video nằm trong RAM, và Firefox Android thường chỉ xử lý ổn file dưới khoảng 600MB.
- **Phụ đề mềm (MKV)** + **MX Player / VLC / Just Player** là lựa chọn nhanh nhất.
- **Ghi cứng phụ đề** trên điện thoại rất chậm (có thể gấp 3–5 lần thời lượng video). Hãy giữ màn hình sáng và để tab tải ở phía trước.
- File được lưu vào thư mục **Downloads** của Firefox.

## 4. Phát triển trực tiếp trên điện thoại (USB)

1. Điện thoại: bật **Developer options → USB debugging**. Firefox: **Settings → Remote debugging via USB** = bật.
2. Máy tính: cài [Android platform-tools](https://developer.android.com/tools/releases/platform-tools) (`adb`).
3. Cắm cáp và chạy `adb devices` để lấy ID thiết bị.
4. Chạy:
   ```bash
   # Firefox Nightly (mặc định là org.mozilla.fenix)
   npm run start:android -- --android-device=<ID>
   # Firefox Release
   npm run start:android -- --android-device=<ID> --firefox-apk=org.mozilla.firefox
   ```
   Extension được nạp tạm thời và tự reload mỗi khi bạn sửa code.
5. Debug: trên desktop Firefox mở `about:debugging` → **Setup → USB** để kết nối, rồi **Inspect** tab hoặc extension.
