# Zephyr Flow — Privacy Policy

**Effective date:** 2026-12-12
**Extension:** Zephyr Flow (Chrome extension, Manifest V3)
**Developer:** Đậu Xuân Anh
**Contact:** daukimxuananh@gmail.com

_Tiếng Việt ở phần sau (Vietnamese version below)._

---

## English

Zephyr Flow is a node editor that runs inside your browser. You connect prompt, image and video nodes, and the extension sends your requests to the image and video generation services **you choose** (Kling AI and Google Gemini) using **your own API keys**.

**In short:** everything you create is stored on your own computer. The developer does not run a server, does not receive your data, and does not use analytics, advertising or trackers.

### 1. What the extension stores on your device

All data below is stored locally in your browser profile (`chrome.storage.local`, plus `localStorage` for interface preferences). It never leaves your device except as described in section 2.

- **API keys** you enter for Kling AI and Google Gemini.
- **Your projects:** the node graph, prompts, settings, and the reference images/videos and generated images/videos attached to them.
- **Generation history:** up to 100 generated images or videos with small thumbnails, kept so you can reopen or download them.
- **Copied workflows:** a single clipboard slot used by "Copy workflow" / "Paste workflow".
- **Preferences:** model choices, theme (light/dark) and interface language.

Notes about API keys:

- Keys are stored **unencrypted** in the browser's extension storage. Anyone who can use your browser profile on your computer may be able to read them. Use keys with spending limits and delete them when you no longer need them.
- Keys are never shown back in the interface, and are never written into saved projects, history, exported files, logs or notifications.
- You can delete a saved key at any time with the "Delete key" button in the API settings.

### 2. Data sent over the network

The extension contacts only the services listed below, and only when **you** press Run (or add a reference by URL). No other network requests are made.

| Destination | What is sent | Why |
|---|---|---|
| Kling AI API (`api-singapore.klingai.com`) | Your Kling API key (as an authorization header), prompt text, generation settings, reference images, and the URLs of reference videos | To create and check image/video generation tasks |
| Google Gemini API (`generativelanguage.googleapis.com`) | Your Gemini API key (as an authorization header), prompt text, generation settings, reference images and, for models that accept them, reference videos | To create image/video generation tasks |
| The download address returned by the provider | Nothing about you: no API key, no cookies, no referrer | To download the finished image/video to your device |
| A website you point a reference image/video URL at | A plain download request with no cookies, no login information and no referrer | To fetch the image/video you asked to use as a reference |

- Kling AI and Google process the content you send under **their own** terms and privacy policies. Please read them: Kling AI (kling.ai) and Google (policies.google.com). The developer of Zephyr Flow has no access to that content, and cannot see or delete it.
- Downloading a reference from a website needs permission for that website. The browser asks you once per website, right after you press the button that needs it. If you decline, nothing is downloaded.

### 3. What we do **not** do

- We do not collect, receive or store your data on any server of ours. There is no developer server.
- We do not use analytics, telemetry, crash reporting, advertising, tracking pixels or fingerprinting.
- We do not sell or share your data with third parties, and we do not use it for credit, lending or any purpose unrelated to the extension's single purpose.
- We do not read the pages you browse, and we do not inject scripts into websites.
- We do not load or run remotely hosted code. All code is included in the extension package.

### 4. Permissions and why they are needed

- `storage` and `unlimitedStorage`: save your projects, history and settings on your device. Generated images and videos can be large.
- Access to `*.klingai.com` and `generativelanguage.googleapis.com`: call the two generation APIs and download Kling results.
- Optional access to other websites (requested one website at a time, only when you use a reference URL): download the reference image/video you pointed to.

### 5. Retention and deletion

Your data stays on your device until you remove it. You can delete a project, clear the generation history, or delete an API key from inside the extension. Uninstalling the extension removes all its stored data from your browser. Because the developer holds no copy of your data, there is nothing to delete on the developer's side. Content already sent to Kling AI or Google is governed by their policies.

### 6. Children

Zephyr Flow is not directed at children under 13 and does not knowingly collect any information from them.

### 7. Compliance

The use of information received by Zephyr Flow adheres to the Chrome Web Store User Data Policy, including the Limited Use requirements.

### 8. Changes to this policy

If this policy changes, the new version will be published at the same address with a new effective date. Material changes will also be noted in the extension's store listing.

### 9. Contact

Questions about this policy: daukimxuananh@gmail.com

---

## Tiếng Việt

Zephyr Flow là trình soạn thảo node chạy ngay trong trình duyệt. Bạn nối các node lời nhắc, ảnh, video; extension gửi yêu cầu tới dịch vụ tạo ảnh/video **do bạn chọn** (Kling AI và Google Gemini) bằng **khóa API của chính bạn**.

**Tóm lại:** mọi thứ bạn tạo đều nằm trên máy của bạn. Nhà phát triển không có máy chủ, không nhận dữ liệu của bạn, không dùng công cụ phân tích, quảng cáo hay theo dõi.

### 1. Extension lưu gì trên máy bạn

Mọi dữ liệu dưới đây được lưu cục bộ trong hồ sơ trình duyệt (`chrome.storage.local`, cùng `localStorage` cho tùy chọn giao diện). Dữ liệu không rời khỏi máy, trừ các trường hợp ở mục 2.

- **Khóa API** Kling AI và Google Gemini do bạn nhập.
- **Dự án của bạn:** sơ đồ node, lời nhắc, cài đặt, cùng ảnh/video tham chiếu và ảnh/video đã tạo gắn với dự án.
- **Lịch sử đã tạo:** tối đa 100 ảnh/video đã tạo kèm ảnh thu nhỏ, để bạn mở lại hoặc tải xuống.
- **Workflow đã sao chép:** một ô nhớ tạm dùng cho "Sao chép workflow" / "Dán workflow".
- **Tùy chọn:** model đã chọn, chế độ sáng/tối và ngôn ngữ giao diện.

Về khóa API:

- Khóa được lưu **không mã hóa** trong bộ nhớ extension của trình duyệt. Ai dùng được hồ sơ trình duyệt trên máy bạn có thể đọc được khóa. Hãy dùng khóa có đặt hạn mức chi tiêu và xóa khóa khi không dùng nữa.
- Khóa không bao giờ được hiện lại trên giao diện và không bao giờ được ghi vào dự án đã lưu, lịch sử, tệp xuất, nhật ký hay thông báo.
- Bạn có thể xóa khóa đã lưu bất cứ lúc nào bằng nút "Xóa khóa" trong phần Cài đặt API.

### 2. Dữ liệu được gửi qua mạng

Extension chỉ liên lạc với các dịch vụ trong bảng dưới, và chỉ khi **bạn** bấm Chạy (hoặc thêm tham chiếu bằng URL). Không có yêu cầu mạng nào khác.

| Nơi nhận | Nội dung gửi | Mục đích |
|---|---|---|
| Kling AI API (`api-singapore.klingai.com`) | Khóa API Kling (trong header xác thực), lời nhắc, cài đặt tạo, ảnh tham chiếu và URL video tham chiếu | Tạo và kiểm tra tác vụ tạo ảnh/video |
| Google Gemini API (`generativelanguage.googleapis.com`) | Khóa API Gemini (trong header xác thực), lời nhắc, cài đặt tạo, ảnh tham chiếu và, với model nhận video tham chiếu, cả video | Tạo tác vụ tạo ảnh/video |
| Địa chỉ tải do nhà cung cấp trả về | Không gửi gì về bạn: không khóa API, không cookie, không trang nguồn | Tải ảnh/video đã tạo về máy |
| Website bạn trỏ URL ảnh/video tham chiếu tới | Một yêu cầu tải thông thường, không cookie, không thông tin đăng nhập, không trang nguồn | Lấy ảnh/video bạn muốn dùng làm tham chiếu |

- Kling AI và Google xử lý nội dung bạn gửi theo điều khoản và chính sách quyền riêng tư **của họ**; bạn nên đọc: Kling AI (kling.ai) và Google (policies.google.com). Nhà phát triển Zephyr Flow không truy cập được nội dung đó, không xem và không xóa được.
- Tải tham chiếu từ một website cần quyền truy cập website đó. Trình duyệt hỏi bạn một lần cho mỗi website, ngay sau khi bạn bấm nút cần dùng. Nếu bạn từ chối, sẽ không có gì được tải.

### 3. Những điều chúng tôi **không** làm

- Không thu thập, nhận hay lưu dữ liệu của bạn trên bất kỳ máy chủ nào của chúng tôi. Không có máy chủ của nhà phát triển.
- Không dùng phân tích, đo lường từ xa, báo lỗi tự động, quảng cáo, pixel theo dõi hay nhận dạng thiết bị.
- Không bán hay chia sẻ dữ liệu của bạn cho bên thứ ba, không dùng cho mục đích tín dụng, cho vay hay bất kỳ mục đích nào không liên quan đến chức năng duy nhất của extension.
- Không đọc nội dung các trang bạn duyệt web và không chèn mã vào website.
- Không tải hay chạy mã lưu ở máy chủ từ xa. Toàn bộ mã nằm sẵn trong gói extension.

### 4. Quyền và lý do cần

- `storage` và `unlimitedStorage`: lưu dự án, lịch sử và cài đặt trên máy bạn. Ảnh và video đã tạo có thể rất nặng.
- Truy cập `*.klingai.com` và `generativelanguage.googleapis.com`: gọi hai API tạo ảnh/video và tải kết quả của Kling.
- Truy cập tùy chọn tới website khác (xin từng website một, chỉ khi bạn dùng URL tham chiếu): tải ảnh/video tham chiếu bạn đã trỏ tới.

### 5. Thời gian lưu và xóa dữ liệu

Dữ liệu ở trên máy bạn cho tới khi bạn xóa. Bạn có thể xóa dự án, xóa lịch sử đã tạo hoặc xóa khóa API ngay trong extension. Gỡ extension sẽ xóa toàn bộ dữ liệu nó lưu trong trình duyệt. Vì nhà phát triển không giữ bản sao dữ liệu của bạn nên không có gì cần xóa ở phía nhà phát triển. Nội dung đã gửi tới Kling AI hoặc Google thuộc chính sách của họ.

### 6. Trẻ em

Zephyr Flow không dành cho trẻ em dưới 13 tuổi và không cố ý thu thập thông tin của các em.

### 7. Tuân thủ

Việc sử dụng thông tin mà Zephyr Flow nhận được tuân thủ Chính sách dữ liệu người dùng của Chrome Web Store, kể cả các yêu cầu Sử dụng có giới hạn (Limited Use).

### 8. Thay đổi chính sách

Khi chính sách thay đổi, bản mới được đăng tại cùng địa chỉ kèm ngày hiệu lực mới. Thay đổi quan trọng cũng được ghi trong trang giới thiệu của extension trên cửa hàng.

### 9. Liên hệ

Câu hỏi về chính sách này: daukimxuananh@gmail.com
