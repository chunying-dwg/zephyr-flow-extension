# Nội dung dán vào Chrome Web Store Developer Dashboard

Dán nguyên văn (tiếng Anh) vào các ô tương ứng. Phần tiếng Việt chỉ để bạn đọc hiểu.

## Store listing

**Name:** Zephyr Flow
**Summary (≤132 ký tự):** A drag-and-drop node editor for generating images and videos with your own Kling AI and Google Gemini API keys.
**Category:** Tools (Công cụ). Phương án phụ: Art & Design. "Productivity" không còn là danh mục hiện hành.

**Description:** xem `store/listing-description.md` (bản tiếng Anh cho ngôn ngữ mặc định, bản tiếng Việt cho phần địa hóa).

**Ảnh chụp màn hình và ô quảng cáo nhỏ:** nằm trong `store/screenshots/`, JPEG 1280×800 (ô quảng cáo nhỏ 440×280).

- "Ảnh chụp màn hình hiển thị ở mọi ngôn ngữ": tải 4 ảnh trong `store/screenshots/en/` (giao diện tiếng Anh, khớp với ngôn ngữ mặc định).
- "Ảnh chụp màn hình đã bản địa hóa" (nếu dashboard đòi cho ngôn ngữ Vietnamese): tải 4 ảnh trong `store/screenshots/vi/`.
- "Ô quảng cáo nhỏ": `promo-tile-440x280.jpg` cùng thư mục (en cho mọi ngôn ngữ, vi cho bản địa hóa).
- Ảnh kết quả và ảnh tham chiếu trong các ảnh chụp là tranh minh họa vẽ bằng canvas, KHÔNG phải đầu ra AI thật. Muốn thay bằng kết quả thật thì chạy dịch vụ thật (tốn phí, do bạn tự quyết) rồi chụp lại.
- Tạo lại bằng script: `store-shots.mjs` trong thư mục tạm của phiên làm việc (không nằm trong repo).

## Privacy tab

**Single purpose:**
A node-based editor that sends the user's prompts and reference media to Kling AI and Google Gemini, using the user's own API keys, to generate images and videos.

**Permission justifications:**

- `storage`: Saves the user's projects, generation history, settings and API keys locally in chrome.storage.local.
- `unlimitedStorage`: Projects and history contain generated images and videos stored as data, which exceed the default storage quota.
- Host permission `https://*.klingai.com/*`: Calls the Kling AI API (api-singapore.klingai.com) and downloads the generated results.
- Host permission `https://generativelanguage.googleapis.com/*`: Calls the Google Gemini API to generate images and videos.
- Optional host permissions `https://*/*` and `http://*/*`: Not requested at install. Requested one website at a time, only after the user presses Run or a download button with a reference image/video URL they supplied, so the extension can download that file (some models require the file to be sent directly). Without it, nothing is downloaded from that website. The extension does not read or modify any web page.

**Remote code:** No, I am not using remote code.

**Data usage (ô Data collection):**

Tôi đề xuất tick hai mục sau, bạn tự quyết định lại nếu thấy khác:

- Authentication information: khóa API do người dùng nhập, lưu cục bộ, chỉ gửi tới Kling/Google làm header xác thực.
- Website content (text, images, videos): lời nhắc và ảnh/video tham chiếu do người dùng cung cấp, chỉ gửi tới Kling/Google khi người dùng bấm Chạy.

Không tick: personally identifiable information, health, financial, personal communications, location, web history, user activity.

Ba ô cam kết cuối cùng đều tick (đúng với sản phẩm này):
- Không bán hoặc chuyển dữ liệu người dùng cho bên thứ ba ngoài các trường hợp được phép.
- Không dùng hay chuyển dữ liệu cho mục đích không liên quan đến chức năng duy nhất.
- Không dùng hay chuyển dữ liệu để xác định mức tín nhiệm hoặc cho vay.

**Privacy policy URL:** https://chunying-dwg.github.io/zephyr-flow-extension/ (đã đăng 2026-12-12 từ nhánh `gh-pages`; nguồn là `store/privacy-policy.md`)

## Distribution

Gợi ý lần đầu: Visibility = Unlisted (chỉ ai có link mới cài được) hoặc Private (chỉ nhóm tester). Chuyển sang Public sau khi đã duyệt xong và kiểm tra thực tế.

## Việc còn lại

1. Dán URL chính sách ở trên vào ô "Privacy policy URL".
2. Tải ảnh chụp màn hình và ô quảng cáo nhỏ trong `store/screenshots/` (xem phần trên).
3. Tải `store/zephyr-flow-0.9.10.zip` lên dashboard.
4. Sửa chính sách thì sửa `store/privacy-policy.md`, tạo lại trang bằng `md2html.py` rồi đẩy lại nhánh `gh-pages`.
