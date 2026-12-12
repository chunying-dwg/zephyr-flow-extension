# Zephyr Flow — trình soạn dự án (Workflow Editor)

Chrome extension (Manifest V3) mở một cửa sổ **trình soạn dự án dạng node** (workflow) để dựng chuỗi sinh
ảnh / video bằng kéo thả. Giao diện dùng [React Flow](https://reactflow.dev) (`@xyflow/react` 13) +
React 19 + zustand, build bằng Vite.

> Trạng thái (v0.9.10): **đã nối API sinh ảnh/video của từng hãng, bằng khóa của chính bạn. Không còn mô hình ngôn ngữ (LLM) nào.**
> - Node **Agent là nơi render**: chọn **Nhà cung cấp → Model → khóa riêng của hãng đó** (hiện có **Kling AI** và **Google Gemini**), ghép lời nhắc từ các
>   node Lời nhắc nối vào rồi gọi thẳng **API chính thức của hãng** (không qua trung gian; bản cũ dùng Runway đã bỏ hẳn), theo dõi tiến trình.
> - Node **Tạo ảnh/video là nơi nhận kết quả**: hiện ảnh/video do Agent nối tới nó sinh ra, kèm nút Tải xuống. Node này **không có mục Chạy** (chỉ Agent chạy).
> - **Khung (tỷ lệ) và thời lượng video đặt riêng từng Agent** (hai ô chọn xổ xuống trong thẻ Agent), không còn thiết lập chung cho cả dự án; node Tạo ảnh/video lấy khung từ Agent nối vào nó.
> - **Tự lưu:** dự án tự ghi vào danh sách **Mở dự án** khoảng 3 giây sau khi bạn ngừng sửa, không cần bấm Lưu.
>
> **Mỗi lần chạy tính phí vào tài khoản của bạn ở hãng đó.** **Chưa thử được với khóa thật** (bản này được kiểm bằng `fetch` giả trong unit test và Kling giả
> trong Playwright), nên hãy chạy thử thứ ngắn / rẻ trước. Extension không tự động hóa giao diện web của dịch vụ nào — chỉ gọi API chính thức.

## Cài vào Chrome

```bash
bun install
bun run build        # ra thư mục dist/
```

1. Mở `chrome://extensions`, bật **Developer mode**
2. **Load unpacked** → chọn thư mục **`dist/`** (không phải thư mục gốc)
3. Bấm icon extension → mở cửa sổ **Zephyr Flow** (bấm lại thì đưa cửa sổ đó lên trước)

Khi sửa code: `bun run watch` để build lại tự động, rồi bấm nút reload ở thẻ extension và đóng/mở lại
cửa sổ editor.

## Sinh ảnh / video (Kling AI, Google Gemini)

**Cách dùng nhanh:** bấm nút chìa khóa (**Cài đặt API**) → chọn **Nhà cung cấp** (Kling AI hoặc Google Gemini) → chọn **Model video** → dán **khóa API của hãng đó**
(mỗi hãng một khóa riêng, lưu riêng); **chất lượng và model ảnh thì chọn lúc tạo dự án** (nút **Dự án mới**, xem mục *Thiết lập của dự án*); **khung và thời lượng đặt ở thẻ Agent**
→ nối `Lời nhắc → Agent → Tạo ảnh/video` → chuột phải vào node **Agent** → **Chạy**.

**Thẻ Agent và Cài đặt API là MỘT nơi cài đặt, hiện ở hai chỗ**: bấm vào node Agent sẽ thấy đúng *Nhà cung cấp → Model → Khóa* đã lưu ở Cài đặt API (tự điền), và đổi ở đâu
thì nơi kia cập nhật ngay.

- **Chọn theo thứ tự Nhà cung cấp → Model → Khóa.** Đổi nhà cung cấp thì model video nhảy về model đầu tiên của hãng đó; ô khóa luôn là khóa của hãng đang chọn
  (chỉ báo *Đã có khóa / Chưa có khóa*, không bao giờ hiện lại khóa). Model ảnh (chọn ở hộp thoại **Dự án mới**) có thể thuộc hãng khác với model video — khi đó Agent cần
  khóa của hãng đó; thiếu khóa thì báo **trước khi gọi mạng** và nêu tên hãng. **Không có trung gian nào**: extension gọi thẳng API của từng hãng (bản cũ dùng Runway đã bỏ hẳn).
- **Kling AI** (`https://api-singapore.klingai.com`, header `Authorization: Bearer <khóa>`): video `POST /text-to-video/kling-4.0`, ảnh `POST /image-generation/kling-4.0`;
  hỏi kết quả `GET /tasks?task_ids=<id>` mỗi 5 giây (tối đa 15 phút). Kết quả của Kling giữ 30 ngày và link có chống nhúng trực tiếp, nên extension **tải về và lưu vào dự án**
  (tải **không gửi khóa**). Mã lỗi `code` của Kling (khóa sai, hết hạn mức / nợ phí, chính sách nội dung, giới hạn tốc độ / số tác vụ, chặn IP…) được dịch ra câu dễ hiểu.
- **Google Gemini** (`https://generativelanguage.googleapis.com/v1beta/interactions`, header `x-goog-api-key`): **Veo và Imagen đã ngừng** trên Gemini API, nên video dùng
  **Gemini Omni 1.2 Flash** (`gemini-omni-1.2-flash`) và ảnh dùng họ **Nano Banana**. Kết quả trả thẳng trong phản hồi (base64); nếu phản hồi chưa xong thì hỏi lại `GET /interactions/{id}`.
  ⚠️ Tài liệu Gemini khuyên video lớn (trên khoảng 4 MB) nên nhận qua URI; **bản này chỉ nhận dạng trả thẳng** và chưa hỗ trợ dạng URI, nên video dài / độ phân giải cao có thể bị API
  từ chối hoặc không đọc được (lỗi của API sẽ hiện nguyên văn).
- **Model (đã đối chiếu tài liệu chính thức; danh sách ở `src/lib/gen-models.ts`):**

  | | Model | Hãng | Tỷ lệ | Thời lượng (giây) | Độ phân giải |
  | --- | --- | --- | --- | --- | --- |
  | Video | Kling 4.0 | Kling AI | 1:1, 16:9, 9:16, 4:3, 3:4 | 3, 5, 8, 10 (mặc định), 15, 20, 30 | 720p, 1080p, 4K |
  | Video | Gemini Omni 1.2 Flash | Google Gemini | 16:9, 9:16 | 3, 5, 8, 10 (mặc định), 15 | 360p, 720p, 1080p, 4K |
  | Ảnh | Kling Image 4.0 (mặc định) | Kling AI | 1:1, 16:9, 9:16, 4:3, 3:4 | — | 2K, 4K, 8K |
  | Ảnh | Nano Banana 3 | Google Gemini | 1:1, 16:9, 9:16, 4:3, 3:4 | — | 1K, 2K, 4K, 8K |
  | Ảnh | Nano Banana 2 · Nano Banana Pro | Google Gemini | 1:1, 16:9, 9:16, 4:3, 3:4 | — | 1K, 2K, 4K |

  **Thêm model mới = đọc tài liệu schema của model đó rồi mới thêm vào bảng, không thêm ID theo trí nhớ.**
- **Tỷ lệ (khung) và thời lượng:** đặt **riêng từng Agent** trong thẻ Agent (mặc định **3:4** / **10 giây**; thời lượng chỉ dùng cho node Tạo video). Gemini Omni chỉ có 16:9 và 9:16. Chọn model không hỗ trợ khung của Agent thì Agent báo lỗi
  **trước khi gọi mạng** (nêu các tỷ lệ hợp lệ **và các model dùng được cho tỷ lệ đó**; thẻ Agent cũng cảnh báo ngay), không tốn phí.
  Lời nhắc dài hơn giới hạn của model (khi hãng có nêu) cũng bị chặn tại chỗ.
- **Chi phí:** extension **không ước tính** phí (hai API không trả ước tính ở bước tạo). **Mọi lần Chạy — kể cả ▶ Chạy dự án, chạy toàn bộ Agent — đều tính phí
  vào tài khoản của bạn ở hãng đó.** Lệnh tạo tác vụ **không bao giờ tự gửi lại** (tránh tính tiền hai lần); chỉ việc hỏi tiến trình mới được thử lại khi lỗi mạng tạm thời
  (tối đa 3 lần liên tiếp). Chờ quá 15 phút thì dừng chờ, nhưng tác vụ vẫn có thể chạy xong (và tính phí) ở phía hãng — lỗi có nêu mã tác vụ.
- **Quyền host** (đã khai trong `manifest.json`, cần **Reload extension** sau khi cập nhật): `https://*.klingai.com/*` và `https://generativelanguage.googleapis.com/*`.
  Ngoài ra manifest khai **`optional_host_permissions`** (`https://*/*`, `http://*/*`) nhưng **không cấp sẵn quyền nào**: chỉ khi chạy Agent với model gửi video trực tiếp (Gemini Omni) và có video bằng URL,
  extension mới xin quyền cho **đúng tên miền của video đó** (Chrome hiện hộp thoại một lần cho mỗi tên miền, chỉ lúc bạn bấm Chạy). Từ chối thì dừng trước khi gọi API, chưa tốn phí. Kling tự tải URL nên không xin quyền nào.
  ⚠️ Tài liệu Kling **không nêu tên miền của máy chủ chứa file kết quả**; mẫu `*.klingai.com` là phỏng đoán hợp lý, chưa kiểm chứng. Nếu tải kết quả bị chặn, lỗi sẽ **nêu đúng tên miền**
  (`Không tải được kết quả từ …`) để bổ sung vào manifest.
- **Ảnh tham chiếu (Kling):** ảnh nối vào cổng tham chiếu của Agent được gửi kèm (`refer_image`): video đi qua `POST /omni-video/kling-4.0`, ảnh qua `/image-generation/kling-4.0`; tối đa 10 ảnh.
  Ảnh trong extension lưu dạng WebP mà Kling chỉ nhận JPEG/PNG nên được đổi lúc chạy (PNG nếu có vùng trong suốt, còn lại JPEG), gửi **base64 trần** (tài liệu Kling không nêu có tiền tố `data:` hay không; nếu bị từ chối, Kling báo lỗi 1201
  ngay lúc tạo tác vụ nên chưa tốn units). Mỗi ảnh có tên `@image_1`, `@image_2`… theo thứ tự dây (thẻ Agent liệt kê); **extension không sửa lời nhắc của bạn** — muốn chỉ rõ vai trò thì tự viết `@image_1` vào node Lời nhắc
  (không nhắc thì Kling tự suy ra, nhật ký có ghi chú). Kiểm trước khi gọi mạng: mỗi cạnh ≥ 300px, tỷ lệ 2:5…5:2, ≤ 30MB, ≤ 10 ảnh; ảnh không đạt thì dừng và nêu rõ `@tên` + tên file.
  Phí ảnh tham chiếu theo bảng giá của Kling (video: không tính riêng; ảnh: 0.8 units / ảnh tham chiếu).
- **Ảnh tham chiếu (Gemini: Nano Banana và Omni):** cùng cổng tham chiếu của Agent, nhưng gửi trong `input` của Interactions API dưới dạng **mảng khối phẳng**: `[{type:"image", data (base64 trần), mime_type}, …, {type:"text", text}]`
  (ảnh trước, lời nhắc sau, đúng thứ tự các ví dụ nhiều ảnh của tài liệu). Không có ảnh thì `input` vẫn là chuỗi lời nhắc như trước. Tối đa theo tài liệu (đọc 2026-12-12): **Nano Banana 3 / 2: 14 ảnh** (10 vật thể + 4 nhân vật),
  **Nano Banana Pro: 14 ảnh** (6 vật thể + 5 nhân vật + 3 phong cách), **Gemini Omni 1.2 Flash: 6 ảnh**; vượt thì Agent dừng trước khi gọi mạng. Ảnh vẫn được đổi sang JPEG/PNG như với Kling (mỗi khối kèm `mime_type`).
  - **Gemini không có cú pháp `@tên`**: tài liệu dặn mô tả vai trò từng ảnh bằng lời theo vị trí (“ảnh đầu tiên”, “ảnh thứ hai”), nên ảnh được gửi **theo thứ tự nối dây** và **extension không sửa lời nhắc của bạn**. Nhật ký ghi thứ tự (`1 (mèo.webp), 2 (logo.webp)`) để bạn viết lời nhắc cho khớp; ghi chú “chưa nhắc tới @tên” chỉ có với Kling.
  - **Giới hạn kiểm trước khi gọi mạng:** chỉ khi có node Kling cùng nhận ảnh thì mới áp cạnh ≥ 300px / tỷ lệ 2:5…5:2 của Kling (một bản ảnh dùng chung cho các node nhận). Chỉ Gemini nhận thì không áp các giới hạn đó (tài liệu Gemini không nêu); **tổng dung lượng ảnh ≤ 15MB** mỗi lần
    (tài liệu nêu 20MB cho cả yêu cầu khi gửi trực tiếp, base64 phình thêm 1/3; các trang khác của tài liệu nêu số lớn hơn nhưng không thống nhất nên lấy số thấp để báo trước thay vì để hãng từ chối).
  - **Chưa kiểm bằng lần gọi thật:** schema lấy từ tài liệu và đã kiểm bằng Gemini giả; chưa có lần gọi Gemini thật nào với ảnh tham chiếu (cần khóa và tốn tiền).
- **Thêm ảnh / video vào node (không còn hộp thoại "Thêm ảnh / video"):** có 3 cách, đều tác động thẳng lên node, không mở hộp thoại nào của extension:
  - **Bấm vào ô trống** của node Ảnh/Video (hoặc chuột phải → **Chọn file** / **Đổi file**) → mở **thẳng hộp thoại chọn file của hệ điều hành**, nhận cả ảnh lẫn video (`image/*,video/*`). Video chọn từ máy chỉ để xem với Kling (không gửi được); với Gemini Omni thì được gửi, xem *Video tham chiếu gửi trực tiếp*.
  - **Kéo thả file** vào node (hoặc vào canvas), như trước.
  - **Dán URL** (`Ctrl/⌘ + V`, `src/lib/paste-media.ts`): chữ trong clipboard phải là **một URL** (một dòng, có `scheme://`); không phải URL thì extension **bỏ qua** để Ctrl+V không bị cướp (đang gõ trong ô nhập hoặc đang mở hộp thoại cũng bỏ qua). Đích là node Ảnh/Video **đang chọn (đúng một node) và còn trống**; không thì tạo **node Ảnh/Video mới** trong vùng đang nhìn thấy. Node đã có nội dung **không bị ghi đè** (muốn thay thì *Đổi file* hoặc xóa rồi dán). Link có đuôi video (`.mp4 .mov .m4v .webm .mkv .avi`) chỉ **lưu URL** (không tải); link khác được **tải về như ảnh**, và nếu máy chủ trả `video/*` thì chuyển sang lưu URL video. Dạng URL nhưng không dùng được (scheme lạ, có `user:pass@`, quá dài) → toast nêu lý do.
  - **Kiểm model trước khi thêm video** (`src/lib/ref-allow.ts`; áp cho cả dán URL, kéo thả và chọn file): video có thể tới model nào được tính theo (1) node đã nối vào cổng tham chiếu của Agent → các node Tạo ảnh/video mà Agent đó nối tới; (2) chưa nối → mọi node Tạo ảnh/video **đang bật**; (3) dự án chưa có node Tạo nào → định dạng mặc định của dự án. Mỗi chế độ ứng với một model (video → model video của máy, ảnh → model ảnh của dự án). **Không model nào nhận video** (ví dụ Kling Image 4.0, Nano Banana) → toast báo lỗi nêu tên model, **không thêm** (kéo thả thì bỏ luôn node trống vừa tạo). Model lạ (id không có trong danh sách) thì không chặn. Ảnh không bao giờ bị chặn.
  Phần **"model đang dùng nhận gì"** ở **Cài đặt API**, mục *Ảnh / video tham chiếu* ngay dưới ô Model (`RefSupportNotes`, dựng trong `GenSetup` khi `refNotes`; thẻ Agent giữ gọn nên không hiện mục này): nêu từng model nhận gì (vd. `Model video · Kling 4.0: nhận tối đa 10 ảnh và 5 video tham chiếu`, `Model ảnh · Nano Banana 3: nhận tối đa 14 ảnh tham chiếu; video tham chiếu chưa được nối cho model này`; model không nhận gì thì dòng được tô cảnh báo bằng vạch xanh),
- **Ảnh bằng URL (dán vào canvas):** dán link trực tiếp tới file ảnh → extension **tải ảnh về**, thu nhỏ còn tối đa 2048px, mã hóa WebP và lưu trong dự án y như ảnh chọn từ máy (`src/lib/image-url.ts`, đích dán xem trên). Khác URL video của Kling (chỉ gửi URL đi), ảnh ở đây được tải về thật nên:
  - Cần **quyền truy cập tên miền** của ảnh: Chrome hỏi **một lần cho mỗi tên miền** ngay lúc dán (manifest chỉ khai `optional_host_permissions`, không xin mọi trang lúc cài). Từ chối thì báo *Chưa được cấp quyền truy cập {tên miền}* bằng toast.
  - Tải bằng `fetch` **không cookie** (`credentials: "omit"`), **không gửi referer** (`referrerPolicy: "no-referrer"`), tối đa **60 giây** và **25MB**; máy chủ trả trang web / JSON thì báo *không phải file ảnh*; kiểu nội dung "chung chung" (`application/octet-stream`) vẫn thử giải mã.
  - Đang tải hiện toast *Đang tải ảnh từ {tên miền}…*; lỗi hiện bằng toast (nêu tên miền và mã lỗi, **không bao giờ nêu cả URL** vì có thể mang chữ ký, và **không tạo node thừa**). Node đích bị xóa giữa chừng thì ảnh vẫn vào một node mới.
  - Node chỉ giữ ảnh đã mã hóa (`assetId`) và tên lấy từ đường dẫn (không mang query), **không lưu URL**.
- **Video tham chiếu bằng URL (Kling):** dán **URL công khai** của video vào canvas (Ctrl/⌘ + V, xem trên) rồi nối node vào cổng tham chiếu của Agent. Video được gửi kèm
  dưới dạng `feature_video` (`url` + `id`) trong `POST /omni-video/kling-4.0`, đặt sau các ảnh; mỗi video có tên `@video_1`, `@video_2`… theo thứ tự dây (thẻ Agent liệt kê). Như ảnh, **extension không sửa lời nhắc**.
  Chỉ nhận URL vì Kling không nhận Base64 cho video: **video tải từ máy chỉ để xem trong dự án, không được gửi đi** (Agent ghi cảnh báo nêu số lượng).
  - **Extension không tự tải hay kiểm tra video**: chỉ kiểm URL (http/https, không có `user:pass@`, ≤ 2048 ký tự) và nhắc nếu không có đuôi `.mp4`/`.mov`; Kling mới là bên tải, nên URL phải truy cập được từ internet
    (link có chữ ký còn hạn, không cần đăng nhập). Quy định của Kling (đọc 2026-12-12): `.mp4`/`.mov`, ≤ 300MB, mỗi video và tổng thời lượng 3–30 giây, cạnh 700–4553px, tỷ lệ 2:5…5:2, 24–60 fps, tối đa 5 video; ảnh + video tham chiếu ≤ 15; vi phạm thì Kling từ chối ngay lúc tạo tác vụ.
  - **Phí:** có video đầu vào thì Kling tính theo **tổng thời lượng video vào + video ra** (Kling 4.0, units/giây: 720p 0.6 · 1080p 0.9 · 4K 2.1 khi có video đầu vào, so với 1.0 · 1.5 · 3.5 khi không có); nhật ký nhắc điều này mỗi lần chạy.
  - **Riêng tư:** URL có thể mang chữ ký nên nhật ký, thông báo, thẻ Agent và nhãn node chỉ hiện `host/đường dẫn` (không có phần `?…`); URL đầy đủ nằm trong lệnh gửi Kling và trong dự án đã lưu (để mở lại chạy được), nên cũng nằm trong **file dự án tải xuống**: link có chữ ký hãy coi như bí mật khi gửi file dự án cho người khác.
  - Model nhận video tham chiếu bằng URL: Kling 4.0 (video). Kling Tạo ảnh và Nano Banana chưa nối video: bỏ qua video, nhật ký có cảnh báo nêu model. Với Nano Banana 3 / 2 tài liệu có nêu video đầu vào nhưng ví dụ chỉ là URL YouTube hoặc Files API và không nêu giới hạn, nên chưa nối.
- **Video tham chiếu gửi trực tiếp (Gemini Omni 1.2 Flash, v0.9.5):** Omni **có** nhận video tham chiếu (tài liệu chính thức, kiểm 12/12/2026), nhưng **không nhận URL**: tài liệu chỉ nêu Files API hoặc base64 (`{type:"video", mime_type, data}`) và không nói URL https công khai có được nhận không. Vì vậy extension **tự lấy video rồi nhúng base64** vào `input`
  (ảnh trước, video giữa, lời nhắc cuối, đúng thứ tự mọi ví dụ của tài liệu); video nằm ở node Ảnh/Video bằng **URL** (extension tải về lúc chạy) hoặc bằng **file đã có trong dự án** (không cần mạng; kết quả video đã sinh của một node Tạo video nối làm tham chiếu cũng dùng được, nếu đủ ngắn).
  - **Giới hạn theo tài liệu Omni:** chỉ khi tạo video **mới** (không sửa / kéo dài video); **mỗi video tối đa 3 giây**; **tối đa 3 video nếu video đầu ra dài 3–10 giây, chỉ 1 video nếu 11–15 giây** (chọn thời lượng ở thẻ Agent); tiếng trong video bị bỏ qua; không dùng URL YouTube; tối đa 6 ảnh. Tài liệu **không nêu** dung lượng tối đa của video nhúng (một trang khác nêu 20MB cho cả yêu cầu) nên extension dùng mức an toàn **15MB tổng cho ảnh + video**.
  - **Kiểm trước khi gọi API tính phí:** số video theo thời lượng đầu ra (kiểm trước cả khi tải), định dạng (MP4, WebM, MOV, MPEG, AVI, FLV, WMV, 3GPP, theo tên MIME của Gemini API; `video/quicktime` được đổi thành `video/mov`), dung lượng, và **thời lượng do chính Chrome đo** (chặt: dài hơn 3 giây dù chỉ một chút cũng bị chặn, báo thời lượng đo được). Video không dùng được thì Agent dừng, nêu số thứ tự + `host/đường dẫn` + lý do, **chưa tốn phí**.
  - **Tải URL:** `fetch` không kèm cookie, không gửi referrer, tối đa 60 giây, dừng ngay khi vượt mức dung lượng; **không theo được máy chủ chuyển hướng sang tên miền khác** nếu chưa có quyền tên miền đó (lỗi nêu rõ, hãy dùng link trực tiếp tới file). Cần quyền tên miền: xem *Quyền host*.
  - **`task`:** có video tham chiếu thì extension đặt `generation_config.video_config.task = "reference_to_video"` (giá trị tài liệu liệt kê, mô tả là "tạo video từ media tham chiếu"). Tài liệu khuyên thử không đặt `task` trước, nhưng **không có ví dụ nào về video tham chiếu khi tạo video mới** (chỉ có sửa / kéo dài), và video kèm lời nhắc có thể bị hiểu là sửa / kéo dài; nên đặt để tránh tốn phí cho một chế độ sai. Hằng số `GEMINI_VIDEO_REF_TASK` ở `gemini.ts`. Chỉ ảnh thì không đặt `task`.
  - **Không có cú pháp `@tên`** (như ảnh): video theo thứ tự nối, lời nhắc không bị sửa; nhật ký dặn nhắc bằng lời ("video đầu tiên") và nói rõ video chỉ là tham chiếu. Tài liệu còn **cảnh báo dùng nhiều video cùng lúc có thể giảm chất lượng** (dù cho phép tới 3): hai video trở lên thì có cảnh báo (không chặn).
  - **Chưa gọi Gemini thật với video tham chiếu** (cần khóa của bạn và tốn tiền; chưa rõ giá của video đầu vào). Kiểm thử chạy trên Chrome thật với Gemini và máy chủ video **giả**.
  - **Riêng tư:** dữ liệu video chỉ nằm trong thân yêu cầu gửi tới Google; nhật ký / thông báo / thẻ Agent chỉ nêu `host/đường dẫn`, thời lượng và dung lượng. URL (có thể mang chữ ký) vẫn nằm trong dự án đã lưu như video của Kling.
- **Chưa làm:** chưa có image-to-video theo khung đầu/cuối, các model cũ của Kling (3.0, 2.x…) hay model Gemini khác; chưa có hãng khác (OpenAI, Luma, Runway…). Nhà cung cấp và model video là cài đặt chung của máy (không theo từng dự án).

## 4 loại node

| Node | Cổng vào | Cổng ra | Dùng để |
| --- | --- | --- | --- |
| **Ảnh/Video** | — | Ảnh/Video | Giữ ảnh hoặc video tham chiếu. **Khung mặc định tỉ lệ 3:4 (đứng)**; ảnh/video nằm gọn trong khung (không cắt, không méo), kéo giãn node thì khung đổi theo chiều cao đã kéo (kéo thả file vào node, hoặc bấm vào ô trống / chuột phải → **Chọn file** để mở thẳng hộp thoại chọn file của hệ điều hành; dán URL ảnh / video bằng `Ctrl/⌘ + V`; đã có nội dung thì chuột phải → **Đổi file**. Video URL hiện thẻ liên kết, nút × để xóa URL). **Thêm video chỉ được khi model sẽ nhận nó có nhận video tham chiếu** (xem *Kiểm model trước khi thêm video* bên dưới). Chân node nằm **ngoài khung**, ngay dưới mép dưới, chữ nhỏ (8px): tên file góc trái; góc phải là ngày giờ thêm file (`yyyy-mm-dd HH:mm`, ví dụ `2026-12-11 16:32`; rê chuột để xem thêm giây), video có thêm thời lượng (m:ss) đứng trước: `0:03 · 2026-12-11 16:32`. Đổi file thì giờ tính lại; node lưu từ bản cũ chưa có giờ thì không hiện |
| **Lời nhắc** | — | Văn bản | Văn bản mô tả (prompt) |
| **Agent** | Ảnh/Video tham chiếu, Lời nhắc (văn bản) | Kết quả (tới Tạo ảnh/video) | **Nơi render.** Chỉ là một biểu tượng chip AI lớn (132 × 132, không kéo giãn, không có ô nhập). Nhà cung cấp, Model, Khóa API và nhật ký đặt ở thẻ Agent mở khi bấm vào node (xem mục Agent). Ghép lời nhắc từ các node Lời nhắc nối vào rồi gọi API của hãng cho **từng** node Tạo ảnh/video mà nó nối tới. Tình trạng chạy hiện bằng chip phía trên node khi đã chạy |
| **Tạo ảnh/video** | Kết quả từ Agent | Kết quả (Ảnh/Video) | **Nơi nhận kết quả** do Agent nối vào nó sinh ra (node này không có model / khóa riêng: Agent dùng model video chọn ở **Cài đặt API** hoặc thẻ Agent, model ảnh chọn lúc tạo dự án); định dạng lấy từ dự án, khung (tỷ lệ) lấy từ Agent nối vào nó (chưa nối thì 3:4); **không có mục Chạy** (chỉ Agent chạy). Chưa có kết quả thì ô kết quả hiện ảnh mặc định (khung có mặt trời và núi; chế độ video có thêm nút phát). **Đã có kết quả thì hiện ảnh/video đó trong khung, kèm nút Tải xuống ở góc phải trên** (file tên `<tên dự án>-<số thứ tự>.<đuôi theo dữ liệu>`, ví dụ `Dự án mới-1.mp4`) |

**Kích thước:** Ảnh/Video, Lời nhắc và Tạo ảnh/video cùng bề rộng (300px); chỉ chiều cao là kéo giãn được — kéo
thanh nhỏ ở mép dưới node (hiện khi rê chuột hoặc chọn node). Nội dung lấp đầy khung: khung ảnh/video, ô lời nhắc, và
khung kết quả (giữ đúng tỷ lệ đã chọn, nằm gọn giữa). Có chiều cao tối thiểu theo từng loại node; chưa kéo
thì node tự co theo nội dung. Node Agent là ngoại lệ: vuông 132px, cố định.

**Đánh số:** mỗi node có **số thứ tự riêng theo loại** ngay sau tên ở tiêu đề (`Ảnh/Video 1`, `Ảnh/Video 2`, `Lời nhắc 1`,
`Tạo ảnh/video 1`…), hiện cả khi node còn trống. Node Agent không có tên nên chỉ hiện số (`1`) phía trên biểu tượng. Số tính theo thứ tự
node trong dự án và **suy ra từ danh sách, không lưu vào file**: xóa / hoàn tác / nhân bản node thì số tự đánh lại liền mạch.

**Luồng nối (một luồng duy nhất):** `Ảnh/Video` + `Lời nhắc` → `Agent` → `Tạo ảnh/video`.
- `Lời nhắc` → cổng **Lời nhắc** của `Agent`: chữ của mọi node Lời nhắc nối vào được ghép (theo thứ tự dây, bỏ đoạn trùng, cách nhau một dòng trống) rồi gửi **nguyên văn** cho hãng.
- `Ảnh/Video` → cổng ảnh/video tham chiếu của `Agent`: **ảnh** được gửi kèm (xem *Ảnh tham chiếu*), **video** gửi kèm khi có URL công khai (Kling; xem *Video tham chiếu bằng URL*) hoặc khi model nhận video trực tiếp (Gemini Omni, cả URL lẫn file; xem *Video tham chiếu gửi trực tiếp*).
- `Agent` → `Tạo ảnh/video`: mỗi node Tạo ảnh/video nhận **một kết quả riêng** (một lượt gọi API), theo định dạng của chính node đó và khung / thời lượng của Agent; một Agent nối được tới nhiều node.
- `Tạo ảnh/video` **chỉ nhận dây từ Agent**, và chỉ từ **một** Agent (hai Agent sẽ tốn hai lượt sinh mà chỉ giữ một kết quả); `Agent` **chỉ nối ra Tạo ảnh/video**
  (không nối Agent với Agent, không nối Lời nhắc hay Ảnh/Video thẳng vào Tạo ảnh/video). Tạo ảnh/video không có cổng tham chiếu.
- Kết quả của Tạo ảnh/video vẫn nối được làm Ảnh/Video tham chiếu cho một Agent sau (không tạo vòng lặp).
- Chỉ nối được cổng cùng kiểu (`media` ↔ `media`, `text` ↔ `text`). Cổng vào của Agent nhận nhiều dây. Không cho tạo vòng
  lặp hay nối trùng; nối bị từ chối thì có thông báo nêu lý do.
- Dự án lưu từ bản cũ có dây không còn hợp lệ (Lời nhắc / Ảnh/Video nối thẳng vào Tạo ảnh/video, Agent → Agent, Agent thứ hai vào cùng một Tạo ảnh/video…)
  thì **các dây đó bị bỏ khi mở**; node và dữ liệu còn nguyên, trừ chỉ dẫn / model / lời nhắc đã soạn của Agent-LLM bản cũ (không còn dùng, bỏ khi đọc).
  Bản đã lưu trong storage chỉ đổi khi bạn lưu lại.

## Thao tác

| Việc | Cách làm |
| --- | --- |
| Thêm node | Bấm **+** rồi **kéo** loại node vào vùng làm việc, hoặc bấm vào mục đó để thêm vào chỗ trống đầu tiên trong vùng đang nhìn |
| Thêm ảnh/video | **Kéo file từ máy thả lên vùng làm việc** → tạo node Ảnh/Video; thả lên node có sẵn → thay nội dung |
| Di chuyển node | Kéo phần tiêu đề |
| Giãn chiều cao node | Kéo thanh nhỏ ở mép dưới node (bề rộng cố định). Hoàn tác được; chiều cao được lưu cùng dự án |
| Nối dây | Kéo từ cổng tròn này sang cổng tròn kia (cổng hợp lệ sáng lên kèm tên, cổng sai mờ đi). Cổng không ghi chữ: icon máy quay = ảnh/video, icon **T** = text; rê chuột để xem tên cổng |
| Xóa dây | Bấm vào dây rồi nhấn `Delete` / `Backspace` |
| Thêm node tại chỗ | **Bấm chuột phải vào vùng trống của canvas** → menu *Thêm node tại đây* (Ảnh/Video, Lời nhắc, Agent, Tạo ảnh/video): node mới nằm đúng chỗ bấm (căn giữa theo chiều ngang, tiêu đề dưới con trỏ), được chọn sẵn, hoàn tác được. Bấm chuột phải lên node vẫn ra menu của node; trong ô nhập thì ra menu gốc của trình duyệt. Đã sao chép workflow thì menu này có thêm mục **Dán workflow**. Kéo canvas bằng nút phải không mở menu. Cuộn chuột, Esc hoặc bấm ra ngoài thì menu đóng |
| Xóa node | Chọn rồi `Delete` / `Backspace`, hoặc bấm chuột phải vào node → **Xóa**. **Luôn hỏi xác nhận** (nêu số node đang xóa); hoàn tác được. Xóa riêng dây nối thì không hỏi |
| Nhân bản node | Bấm chuột phải vào node → **Nhân bản** (đang chọn nhiều node thì nhân bản cả nhóm, kèm dây nối giữa chúng) |
| Sao chép / Dán workflow | **Chọn một nhóm node** (kéo khung chọn trên vùng trống) rồi **bấm chuột phải vào khung nét đứt bao quanh nhóm** (kể cả khoảng trống giữa các node trong khung) hoặc vào một node trong nhóm → **Sao chép workflow (n node)** (chọn một node thì ghi *Sao chép node*); cũng có `Ctrl/⌘ + C`. Bản chép gồm **các node, dây nối giữa chúng (dây ra ngoài nhóm bị bỏ) và đúng những ảnh / video nhóm đang dùng**. Dán: **chuột phải vào vùng trống → Dán workflow (n node)** (mục này chỉ hiện khi đã chép gì đó; góc trên-trái của nhóm nằm đúng chỗ bấm) hoặc `Ctrl/⌘ + V` (đặt vào chỗ trống đủ rộng trong vùng đang nhìn thấy). **Id mới hoàn toàn** cho node và dây, nhóm vừa dán được chọn sẵn (kéo đi / xóa luôn cả nhóm nếu dán nhầm), một lần `Ctrl/⌘ + Z` gỡ cả nhóm; dán được **nhiều lần** và **sang dự án khác** (bản chép nằm ở khóa `flowClipboard`, một ô cho cả máy, còn sau khi tải lại trang). Khác *Nhân bản*: nhân bản tạo bản sao ngay cạnh trong cùng dự án, còn sao chép / dán đi qua dự án và thẻ khác. Đang gõ trong ô nhập, đang bôi đen chữ hoặc đang mở hộp thoại thì `Ctrl/⌘ + C` / `V` là của trình duyệt như thường. **Không bao giờ chép khóa API.** Clipboard của hệ điều hành chỉ nhận một dòng đánh dấu `[Zephyr Flow workflow:<id> · n nodes]` (không có nội dung) để `Ctrl/⌘ + V` nhận ra; trình duyệt không cho ghi thì bản chép vẫn nằm trong storage và dán được bằng menu chuột phải |
| Tắt / bật node | Bấm **nút nguồn** (⏻) ở cuối tiêu đề node (cũng có ở đầu thẻ Agent), hoặc chuột phải → **Tắt node** / **Bật node** (chọn nhiều node thì áp dụng cả nhóm: còn node đang bật thì "Tắt n node", đã tắt hết thì "Bật n node"). Một lần đổi là một mốc hoàn tác. Xem *Tắt / bật node* ở mục Agent |
| Chọn / đổi file của node Ảnh/Video | Bấm vào ô trống của node, hoặc bấm chuột phải vào node → **Chọn file** (node trống) / **Đổi file** (node đã có file) |
| Chạy một node | Bấm chuột phải vào node **Agent** → **Chạy** (node **Tạo ảnh/video** là nơi nhận kết quả nên **không có mục Chạy**). Chạy **Agent** = render cho **mọi** node Tạo ảnh/video nối ra từ nó (Agent tự mở thẻ để xem nhật ký). Khi Agent đang xử lý, mục này **đổi thành Dừng** (xem hàng *Dừng tiến trình*) |
| Mở thẻ Agent | **Bấm vào node Agent** (không giữ `Shift`/`Ctrl`/`⌘`): thẻ nổi bên phải với Nhà cung cấp → Model → Khóa (cùng dữ liệu với Cài đặt API), **Khung (tỷ lệ)** và **Thời lượng video** của riêng Agent này (hai ô chọn xổ xuống), tóm tắt dây nối và nhật ký. Đóng bằng nút × hoặc `Esc`; bấm node khác không đóng thẻ |
| Dừng tiến trình | Đang chạy thì có sẵn **nút Dừng** ở lớp phủ "đang xử lý" của node **Agent** và node **Tạo ảnh/video**, ở thẻ Agent, và mục **Dừng** (thay cho Chạy) trong menu chuột phải; nút **▶ Chạy dự án** ở thanh công cụ trái đổi thành **Dừng tất cả**. Dừng lượt chạy riêng của một Agent thì **chỉ Agent đó** dừng (Agent khác đang chạy riêng vẫn chạy); đang **Chạy dự án** mà dừng một Agent thì **cả dự án dừng** (các Agent sau thường cần kết quả của nó). Agent về *Chưa chạy*, không báo lỗi, kết quả cũ (nếu có) giữ nguyên. Extension **ngừng chờ và ngừng hỏi tiến trình**, nhưng **không gọi API hủy của hãng** (chưa có tài liệu chính thức để kiểm chứng): tác vụ đã gửi vẫn có thể chạy xong và **vẫn tính phí** ở phía Kling / Gemini, kết quả không được nhận về. Nhật ký của Agent ghi rõ điều này kèm **mã tác vụ** để tra lại trên trang của hãng |
| Lịch sử đã tạo | Nút **đồng hồ quay ngược** ở thanh icon bên phải (sau Lưu thành). Mỗi ảnh / video nhận về đều được giữ lại, **kể cả khi node bị chạy lại, xóa hay dự án bị xóa**. Mỗi mục: ảnh xem trước, lời nhắc, loại, model, khung, thời lượng, thời điểm, tên dự án lúc sinh, dung lượng. Nút: **Xem** (phát / xem ngay trong hộp thoại), **Tải xuống** (`<tên dự án>-<yyyymmdd>-<hhmmss>.<đuôi>`), **Thêm vào vùng làm việc** (tạo node Ảnh/Video mới trong dự án đang mở, có thể dùng làm tham chiếu), **Chép lời nhắc**, **Xóa**; chân hộp thoại có **Xóa hết**. Chi tiết lưu trữ: mục *Lưu trữ* |
| Nhân bản dự án | Hộp thoại **Mở dự án** → nút **Nhân bản** ở mỗi dòng: tạo dự án mới tên `<tên> (bản sao)` (rồi `(bản sao 2)`, `(bản sao 3)`…, nhân bản một bản sao không chồng hậu tố), có id mới, mang theo **toàn bộ node, dây nối, ảnh / video, kết quả đã sinh và tiến trình**; bản gốc không bị đụng. Không bao giờ chép khóa API (khóa không nằm trong dự án) |
| Chọn nhiều | Kéo khung trên nền trống (công cụ **Chọn**), hoặc `Shift` + bấm |
| Di chuyển vùng làm việc | Cuộn bánh xe / 2 ngón, công cụ **✥** (`H`), giữ `Space` rồi kéo, hoặc kéo bằng chuột giữa |
| Zoom | `Ctrl/⌘` + cuộn, hoặc nút **− +** |
| Vừa khung nhìn | Nút ⤢ góc dưới phải |
| Hoàn tác / làm lại | `Ctrl/⌘ + Z`, `Ctrl/⌘ + Shift + Z` (hoặc `Ctrl + Y`) |
| Chọn tất cả | `Ctrl/⌘ + A` |
| Sao chép / dán nhóm node | `Ctrl/⌘ + C` / `Ctrl/⌘ + V` (xem hàng *Sao chép / Dán workflow*) |
| Đổi công cụ | `V` = Chọn, `H` = Kéo vùng làm việc |
| Lưu / Lưu thành | `Ctrl/⌘ + S` / `Ctrl/⌘ + Shift + S` (không bắt buộc: dự án cũng tự lưu sau khoảng 3 giây ngừng sửa, xem mục *Lưu trữ*) |
| Sắp xếp tự động | Nút dưới nhóm Hoàn tác/Làm lại/Đặt lại: xếp node thành cột từ trái sang phải theo chiều dây nối, hết chồng nhau; hoàn tác được (`Ctrl/⌘ + Z`) |
| Cài đặt API | Nút chìa khóa. **Nhà cung cấp** (Kling AI / Google Gemini) → **Model video** → **khóa riêng của hãng đó** (nhập / thay / xóa); cùng khối với thẻ Agent. Mọi thay đổi **lưu ngay**, không có nút Lưu; hộp thoại cao hơn màn hình thì phần thân cuộn được, nút Đóng luôn thấy (xem mục *Sinh ảnh / video*, *Agent* và *Lưu trữ*) |
| Dự án mới / Mở / Lưu / Lưu thành / Lịch sử | Thanh icon dọc ở góc trên bên phải (rê chuột để xem tên) |
| Đặt lại | Thanh công cụ bên trái, ngay sau Hoàn tác / Làm lại |
| Tạo dự án mới (đặt tên, định dạng) | Nút **Dự án mới** ở **đầu** thanh icon bên phải, hoặc nút cùng tên trong hộp thoại **Mở**. Hộp thoại hỏi: **Tên dự án**, **Định dạng** (Ảnh / Video), rồi **model ảnh** và **chất lượng** (xem *Thiết lập của dự án*); khung và thời lượng không hỏi ở đây vì đặt riêng từng Agent. `Enter` để tạo, `Esc` để hủy. Đang có thay đổi chưa lưu thì sẽ hỏi trước khi bỏ |
| Tải một dự án về máy | Hộp thoại **Mở dự án** → nút **Tải xuống** ở mỗi dòng. Ra file `<tên dự án>.json` (ký tự không hợp lệ trong tên file được thay bằng `_`) chứa tên, các node và dây nối, ảnh/video, tiến trình; là **bản đã Lưu**, không phải phần đang sửa dở. **Không bao giờ chứa khóa API** (khóa nằm riêng trong `chrome.storage.local`). Chưa có nhập lại từ file |
| Đổi ngôn ngữ (Việt / Anh) | Nút **quả địa cầu** (kèm mã `VI` / `EN`) ở thanh icon bên phải, ngay trên nút chế độ sáng/tối. Đổi ngay, không cần tải lại; mặc định tiếng Việt (xem mục *Đa ngôn ngữ*) |
| Chế độ sáng / tối | Nút mặt trời / mặt trăng ở **dưới cùng** thanh icon bên phải; mặc định là tối (xem mục Lưu trữ). Chế độ sáng có **nền xám nhạt** (`#e4e7ec`), node và thanh công cụ màu trắng nổi lên trên nền |
| Đổi tên dự án | Ô tên trong "đảo" nhỏ nổi ở giữa đáy vùng làm việc (bo góc 14px như các thanh công cụ) (chấm xanh bên cạnh = còn thay đổi chưa lưu, sẽ tự lưu sau vài giây). Bên phải ô tên là **thông tin của dự án** (vd. `Video · 1080p`; chỉ để xem, khung / thời lượng không nằm ở đây) |
| Đổi khung / thời lượng | Bấm vào node **Agent** để mở thẻ Agent → ô **Khung (tỷ lệ)** / **Thời lượng video**. Áp cho **mọi node Tạo ảnh/video mà Agent đó nối tới**, không đụng Agent khác; **kết quả đã sinh được giữ nguyên**, các lần chạy sau sinh theo cài đặt mới. Khung mà model hiện tại không hỗ trợ được đánh dấu *model chưa hỗ trợ* kèm cảnh báo. Hoàn tác được (`Ctrl/⌘ + Z`) |

Phím tắt không hoạt động khi đang gõ trong ô nhập.

### Thiết lập của dự án (chọn lúc tạo)

Hộp thoại **Dự án mới** hỏi: **Tên**, **Định dạng** và các thiết lập sinh ảnh/video bên dưới. **Khung (tỷ lệ) và thời lượng video không phải của dự án** mà của từng Agent
(xem mục *Agent*). Node Tạo ảnh/video **không có ô chọn riêng**: nó nhận định dạng của dự án lúc được thêm (video có nút phát), khung xem trước lấy từ Agent nối vào nó
(chưa nối thì 3:4); nhân bản thì giữ nguyên. Dự án cũ lưu từ bản còn ô chọn vẫn giữ giá trị riêng của từng node.

| Chọn ở hộp thoại | Khi nào hiện | Giá trị chọn được |
| --- | --- | --- |
| **Chất lượng (độ phân giải)** của video | Định dạng Video | Kling 4.0: 720p / 1080p / 4K. Gemini Omni 1.2 Flash: 360p / 720p / 1080p / 4K |
| **Model ảnh** | Định dạng **Ảnh** | Kling Image 4.0 (mặc định) / Nano Banana 3 / Nano Banana 2 / Nano Banana Pro. Có thể thuộc **hãng khác** với model video: khi đó cần khóa của hãng đó |
| **Chất lượng (độ phân giải)** của ảnh | Định dạng Ảnh | Kling Image 4.0: 2K / 4K / 8K. Nano Banana 3: 1K / 2K / 4K / 8K. Nano Banana 2 và Pro: 1K / 2K / 4K |

- Mọi ô chất lượng có lựa chọn đầu **Mặc định của model** = **không gửi** tham số, để hãng dùng mặc định của model đó. Mức cao hơn thường tốn
  phí nhiều hơn. Các giá trị lấy từ tài liệu chính thức của từng hãng (đọc 2026-12-11), **chưa gọi thử với khóa thật**.
- **Model video KHÔNG nằm ở đây** mà ở Cài đặt API (cài đặt của máy), còn **thời lượng** ở thẻ Agent. Vì thời lượng / chất lượng video phụ thuộc model video, nếu sau
  này bạn đổi model video mà giá trị không còn hợp lệ thì lúc chạy: thời lượng được đưa về mặc định của model (có ghi nhật ký), tham số chất
  lượng bị bỏ (có ghi nhật ký). Nhật ký của node còn có dòng **Thông số gửi** (model · tỷ lệ · thời lượng · chất lượng) trước khi gọi mạng.
- Hộp thoại chỉ cho chọn giá trị hợp lệ của model đang dùng và đảo tên dự án hiện gọn `Video · 1080p` / `Ảnh · 2K` (chỉ chữ, không bấm được; model ảnh nằm ở tooltip).
- Thiết lập được lưu cùng dự án (`defaults` và `defaults.gen` trong bản lưu / bản nháp / file tải về), nên Lưu → Mở lại vẫn đúng. **Dự án đầu tiên và dự án mới
  mặc định Ảnh**, Kling Image 4.0, không gửi tham số chất lượng. Bản lưu cũ chưa có `defaults` mở ra **Ảnh**; bản lưu chưa có
  `gen` thì dùng mặc định của từng model. Model ảnh đã bỏ khỏi bảng (ví dụ model Runway của bản cũ) được đưa về mặc định khi đọc, và chất lượng cũ không thuộc model mới thì bị bỏ.
- **Dữ liệu cũ tự chuyển sang Agent:** dự án còn lưu khung / thời lượng ở cấp dự án (`defaults.ratio`, `defaults.gen.videoDuration`) hoặc ở node Tạo ảnh/video (`data.ratio`) được đọc lại
  thành khung / thời lượng của **Agent** (khung: của node Tạo ảnh/video đầu tiên mà Agent nối tới, không có thì của dự án, không có nữa thì 3:4; thời lượng: của dự án, không có thì 10 giây).
  Các trường cũ bị bỏ khi lưu lại.
- **Chất lượng và model ảnh** chỉ chọn được lúc tạo; muốn khác thì tạo dự án mới. Khung và thời lượng đổi được bất cứ lúc nào ở thẻ Agent.
  Hoàn tác / làm lại không đụng tới thiết lập chất lượng / model ảnh.

## Agent (nơi render)

Agent **không gọi mô hình ngôn ngữ nào**. Nó là nơi gọi API sinh ảnh/video: gom lời nhắc từ các node **Lời nhắc** nối vào, rồi gọi API của hãng sở hữu model cho
từng node **Tạo ảnh/video** mà nó nối tới.

### Thẻ Agent

Bấm vào node Agent để mở **thẻ Agent** (nổi bên phải vùng làm việc, rộng 360px; canvas tự dịch sang trái nếu thẻ che node vừa bấm):

- **Nhà cung cấp → Model video → Khóa API** của hãng đó: **tự điền từ giá trị đã lưu** — cùng một dữ liệu với hộp thoại Cài đặt API (`genSettings` + khóa), sửa ở đâu cũng được và
  nơi kia cập nhật ngay (không cần mở lại thẻ). Ô khóa chỉ báo *Đã có khóa / Chưa có khóa* (có khóa thì ô nhập hiện dấu chấm che, không đọc ngược), có **Lưu khóa** / **Xóa khóa**
  (hỏi xác nhận); khóa không nằm trong dự án hay bản nháp. Bên dưới có dòng **Model ảnh của dự án**; nếu model ảnh thuộc hãng khác model video thì có thêm ô khóa của hãng đó.
- **Khung (tỷ lệ) và Thời lượng video** của riêng Agent này (hai ô chọn xổ xuống đặt cạnh nhau): áp cho mọi node Tạo ảnh/video mà Agent nối tới, không ảnh hưởng Agent khác. Khung mà model không hỗ trợ
  được đánh dấu *model chưa hỗ trợ* và có cảnh báo nêu các tỷ lệ hợp lệ cùng các model dùng được; thời lượng lấy theo **model video đang chọn** (chỉ dùng cho node Tạo video).
- **Tóm tắt dây nối**: số node Lời nhắc nối vào (hoặc "đang để trống" / "chưa nối"), các node Tạo ảnh/video sẽ nhận kết quả (vd. `Video 3:4`), và các ảnh tham chiếu với tên `@image_n` và video tham chiếu với tên `@video_n` (cùng cảnh báo nếu có video tải từ máy chưa gửi được).
- **Nhật ký** của riêng Agent đó (dòng `giờ · nội dung`, JSON kèm theo tô màu; nút sao chép; tự cuộn xuống dòng mới
  trừ khi bạn đang cuộn lên đọc). Chỉ giữ trong bộ nhớ, tối đa 500 dòng cho cả editor, **không lưu** qua lần mở sau.
  Chuỗi dài trong JSON bị cắt (160 ký tự) để không đổ nguyên data URL vào nhật ký.

### Tắt / bật node

Mỗi node có **công tắc** (nút nguồn ở cuối tiêu đề; `role="switch"`, `aria-checked`). **Node tắt = coi như không có khi chạy**, nhưng **dây và nội dung giữ nguyên** (bật lại là dùng tiếp, không phải nối lại):

| Node tắt | Khi chạy |
| --- | --- |
| **Lời nhắc** | Chữ của nó không được gửi (không tính vào số node Lời nhắc). Mọi Lời nhắc đều tắt thì Agent báo thiếu lời nhắc |
| **Ảnh / Video** (file hoặc URL) | Không được gửi làm tham chiếu |
| **Tạo ảnh/video** | Không nhận kết quả (không gọi API cho nó); kết quả đã có vẫn giữ trong node, nhưng cũng **không** dùng làm tham chiếu cho Agent khác. Mọi node nhận đều tắt thì Agent báo chưa nối tới node nhận nào |
| **Agent** | Không chạy: chuột phải → Chạy báo *Agent đang tắt* (không gọi mạng); **Chạy dự án** bỏ qua nó; Chạy dự án khi mọi Agent đều tắt thì báo *Mọi Agent đang tắt* |

- Nhật ký của Agent ghi rõ `Bỏ qua n node đang tắt đã nối với Agent này` (để hiểu vì sao lời nhắc / tham chiếu "biến mất"); thẻ Agent có thêm dòng đó trong phần tóm tắt và một ghi chú khi chính Agent đang tắt.
- **Cách vẽ:** node tắt có viền nét đứt, thân mờ, chip **Đã tắt** thế chỗ chip tiến trình; dây chạm node tắt mờ và nét đứt. Nút nguồn giữ nguyên độ đậm (viền + màu nhấn) để còn thấy mà bật lại. Ô nhập của node tắt vẫn sửa được.
- **Thứ tự chạy** (`runOrder`) coi dây chạm node tắt như không có (Agent A → Tạo ảnh tắt → Agent B thì B không phải chờ A). **Tiến trình** (chip dự án, toast tổng kết, danh sách Mở dự án) không tính node tắt, và không tính node Tạo ảnh/video mà mọi Agent nối vào đều tắt (không Agent nào ra kết quả cho nó).
- **Lưu trữ:** cờ nằm trong `data.disabled` (`NodeFlags` ở `src/types.ts`), **chỉ có khi `true`**: bật lại thì bỏ hẳn trường, nên node bật luôn giống hệt node chưa từng tắt (bản lưu, mốc hoàn tác). Đi theo dự án lưu, bản nháp và nhân bản (bản sao của node tắt cũng tắt); bản lưu cũ không có trường nên đọc ra là đang bật. Giá trị lạ (`false`, chuỗi, số) đọc thành đang bật.
- Mã: `src/graph/disabled.ts` (hàm thuần), `store.setNodesDisabled`, `src/components/NodePower.tsx` (công tắc), `planAgentRun` / `runOrder` / `progressOf` / `runNode`.

### Cách chạy

- **Chạy Agent** (chuột phải → Chạy): `planAgentRun` (`src/graph/run-plan.ts`) ghép lời nhắc và liệt kê node nhận; `renderTargets` (`src/lib/run-engine.ts`) **kiểm tra HẾT trước khi gọi mạng
  lần nào** — có node Lời nhắc, có chữ, có node nhận, mỗi node nhận dựng được yêu cầu (model / tỷ lệ / độ dài lời nhắc hợp lệ) và có khóa của hãng sở hữu từng model — rồi gọi `callGenerate`
  (`src/lib/provider.ts`) lần lượt từng node nhận: đúng **một lượt gọi cho mỗi node**, không tự gửi lại. Cấu hình sai thì dừng ở bước kiểm tra, chưa tốn đồng nào.
- **Lỗi ở một node nhận thì dừng**: node đó báo *Có lỗi*, các node sau chưa chạy, Agent báo kèm lý do. Node nhận đang xử lý thì bị bỏ qua (có cảnh báo trong nhật ký).
- **Dừng** (`cancelRun` / `cancelAllRuns` trong `run-engine.ts`): mỗi Agent có một `AbortController` riêng, truyền xuống tận `kling.ts` / `gemini.ts` (chờ giữa các lần hỏi tiến trình cũng ngắt ngay, không đợi hết nhịp). Dừng giữa chừng thì Agent về *Chưa chạy*, **không báo lỗi**. `runProject` dừng ngay khi một Agent bị dừng, và **Dừng tất cả** (`cancelAllRuns`) còn chặn các Agent chưa tới lượt, nên không Agent nào bị tính phí thêm sau khi bấm. Dừng không gọi API hủy của hãng (xem hàng *Dừng tiến trình* ở mục *Thao tác*).
- **Node Tạo ảnh/video không có mục Chạy**: nó là nơi nhận kết quả; muốn chạy lại thì chạy Agent nối vào nó (render cho mọi node Agent đó nối tới).
- **Chạy dự án (▶)** chạy lần lượt mọi Agent theo thứ tự phụ thuộc (Agent sinh ảnh dùng làm tham chiếu cho Agent sau thì chạy trước); node Tạo ảnh/video không tự chạy riêng nên không bị tính phí hai lần.
  Một Agent lỗi không chặn Agent khác.
- **Video tải từ máy chưa được gửi đi khi dùng Kling** (Kling chỉ nhận URL): chạy vẫn tiếp tục, nhật ký của Agent có cảnh báo nêu số lượng. Với Gemini Omni thì video từ máy **được gửi** (nếu đủ ngắn / nhẹ). Ảnh tham chiếu gửi theo mục *Ảnh tham chiếu*, video theo mục *Video tham chiếu bằng URL* (Kling) hoặc *Video tham chiếu gửi trực tiếp* (Omni).

Mỗi lượt render: `callGenerate` đọc cài đặt model + khóa **của hãng đó** → `buildGenRequest` kiểm tra tỷ lệ / độ dài / thời lượng → `klingGenerate` hoặc `geminiGenerate`: tạo tác vụ, hỏi tiến trình, lấy kết quả.
Tiến trình (`Đã gửi yêu cầu tới Kling AI (…)`, `Đang chờ trong hàng đợi` / `Đang sinh`, `đang tải kết quả`) hiện trong nhật ký **của Agent**. Lỗi (thiếu khóa, khóa bị từ chối, hết hạn mức,
bị chặn chính sách nội dung, quá 15 phút…) hiện bằng tiếng Việt dễ hiểu; **khóa API luôn được che** nếu lỡ có trong nội dung lỗi.

**Kết quả của node Tạo ảnh/video:** `callGenerate` trả về **data URL** đúng loại của node (`data:video/…` cho video,
`data:image/…` cho ảnh; loại lấy từ header của máy chủ nếu đúng loại, không thì nhận dạng theo nội dung file); sai loại hay không phải data URL thì node báo **Có lỗi**
và không lưu gì. Đúng thì bộ chạy lưu vào kho tài nguyên và gắn vào `node.data.result` (`{ assetId, kind }`); kết quả đi theo dự án
(Lưu / Mở / Tải xuống dự án / bản nháp tự lưu), chạy lại thì thay kết quả cũ, chạy lỗi thì giữ kết quả cũ. Nút Tải xuống đọc data URL
qua Blob nên video dung lượng lớn vẫn tải được. File kết quả tối đa 200 MB.

Mọi thông báo nhỏ (toast) vẫn được ghi vào kho nhật ký chung; dòng nào thuộc về một node mang `source` = id node đó.

## Tiến trình

Mỗi node chạy được (Agent, Tạo ảnh/video) có một trong 4 trạng thái: **Chưa chạy / Đang xử lý / Hoàn thành / Có lỗi**.

- **Đang chạy** thì node Agent và node Tạo ảnh/video hiện thêm lớp phủ: **vòng quay + giờ đã chạy `mm:ss` + "Đang xử lý..."** ("Processing..." ở tiếng Anh).
  Giờ tính từ lúc node bắt đầu chạy (`startedAt` trong `lib/runs.ts`, không lưu cùng dự án) và tắt khi xong / lỗi; đồng hồ `aria-hidden`
  (đổi mỗi giây nên không đọc ra), còn vùng trạng thái được đọc một lần. Lớp phủ không nhận chuột nên nút tải / điều khiển video bên dưới vẫn bấm được.
  Node Tạo ảnh/video chưa có kết quả thì ẩn hình minh họa và chữ "Chưa có kết quả" khi đang chạy; đã có kết quả (chạy lại) thì lớp phủ mờ đè lên kết quả cũ.

- Hiện ở **tiêu đề node** (chip, chỉ khi đã chạy), trong **thẻ Agent**, và ở **danh sách Mở dự án**: mỗi dự án có chip tóm tắt
  kèm `xong/tổng` (vd. `Hoàn thành · 3/3`, `Chưa xong · 1/2`). Thứ tự ưu tiên: đang xử lý > có lỗi > xong hết > xong một phần
  (*Chưa xong*) > chưa chạy. **Mọi dự án đều có chip**: dự án chưa có node chạy được (Agent, Tạo ảnh/video) hiện
  *Chưa chạy* không kèm số đếm.
- Trạng thái nằm trong bộ nhớ (không vào lịch sử hoàn tác). Khi **Lưu**, chỉ *Hoàn thành* và *Có lỗi* được lưu cùng dự án
  (`runs`); đang xử lý lúc lưu = bị ngắt, lưu thành chưa chạy. Mở dự án thì khôi phục; tạo / mở dự án khác thì đặt lại.
  Bản nháp tự lưu **không** giữ tiến trình.
- Trạng thái luôn kèm chữ, không chỉ màu (giao diện chỉ có 2 màu): đang xử lý = viền xanh + chấm quay, hoàn thành = nền xanh,
  có lỗi = viền / chữ đậm.
- Node Tạo ảnh/video không tự chạy: **trạng thái của nó do Agent đặt** khi render cho nó (đang xử lý → hoàn thành / có lỗi).
- **Chạy dự án** (▶) chạy lần lượt mọi **Agent**, rồi báo tóm tắt kèm lý do của Agent lỗi đầu tiên (thiếu khóa, thiếu lời nhắc, tỷ lệ không hỗ trợ…).
  **Mỗi node Tạo ảnh/video nhận kết quả đều gửi một tác vụ và bị tính phí.** Chạy theo thứ tự phụ thuộc (Agent sinh ảnh tham chiếu chạy trước Agent nhận nó).

## Đa ngôn ngữ

Giao diện có **tiếng Việt** (mặc định) và **tiếng Anh**; đổi bằng nút quả địa cầu ở thanh phải.

- Lựa chọn lưu ở khóa `lang` trong `localStorage` (đọc đồng bộ như chế độ sáng/tối); cũng đặt `<html lang>` và tiêu đề tab.
- Từ điển nằm ở `src/i18n/`: `vi.ts` là **nguồn của các khóa**, `en.ts` bắt buộc có đủ đúng các khóa đó
  (thiếu hay thừa là lỗi biên dịch); `i18n.test.ts` còn kiểm tra hai bản có cùng tham số `{…}` và khóa số nhiều có đủ `.one` / `.other`.
  **Thêm chữ mới = thêm khóa vào `vi.ts` rồi `en.ts`**, không viết chữ cứng trong component.
- Dùng `t("khóa", { tham_số })` (hoặc `tn` cho số nhiều). Component gọi `useT()` để vẽ lại khi đổi ngôn ngữ; code ngoài component
  (store, run-engine, toast) gọi thẳng `t()`. Bảng nhãn dựng sẵn (`NODE_DEFS`, `RUN_LABELS`, `MODE_LABELS`…) dịch **lúc đọc**
  (getter / `lazyLabels`) — **đừng spread hay sao chép chúng ra object mới ở cấp module**, giá trị sẽ bị chốt theo ngôn ngữ lúc nạp.
- **Mọi thông báo cho người dùng đều theo ngôn ngữ đang chọn, kể cả câu dựng lúc chạy**: lỗi Kling / Gemini, ghi chú điều chỉnh thời lượng /
  chất lượng, dòng "Thông số gửi", lỗi kiểm tra trước khi gọi mạng. Riêng phần **chi tiết do máy chủ trả về** (vd. câu giải thích của hãng
  khi từ chối một tham số) giữ nguyên văn của họ, thường là tiếng Anh. `src/i18n/error-language.test.ts` kiểm tra bản tiếng Anh không lẫn chữ Việt
  (cả từ điển lẫn các lỗi sinh ra lúc chạy); chỉ log cho lập trình viên trong console là tiếng Anh cố định.
- **Không dịch dữ liệu của người dùng**: tên dự án, lời nhắc, tên file, tên model giữ nguyên. Riêng tên mặc định
  chưa ai sửa của dự án **chưa lưu** (`Dự án mới` ↔ `New project`) đổi theo ngôn ngữ và không đánh dấu "chưa lưu".
  Nhật ký đã ghi giữ ngôn ngữ lúc ghi (nhật ký chỉ nằm trong bộ nhớ).
- Ngày giờ ở chân node Ảnh/Video luôn dạng `yyyy-mm-dd HH:mm` (`2026-12-11 14:05`) cho cả hai ngôn ngữ — không đổi theo ngôn ngữ nên không bao giờ nhầm ngày với tháng; tooltip thêm giây. (Danh sách **Mở dự án** vẫn theo định dạng ngày giờ của ngôn ngữ đang chọn.)
- Tên (**Zephyr Flow**, giống nhau ở mọi ngôn ngữ), mô tả và tiêu đề nút của extension dịch qua `public/_locales/{en,vi}/messages.json` (Chrome chọn theo ngôn ngữ trình duyệt;
  `default_locale` là `en`). Phần này **độc lập** với nút đổi ngôn ngữ trong editor.

## Lưu trữ

- **Bản nháp tự lưu** (debounce 0,4 giây): đóng cửa sổ rồi mở lại vẫn còn nguyên, kể cả góc nhìn.
- **Tự lưu dự án** (debounce 3 giây): sau khi bạn ngừng sửa khoảng 3 giây, dự án đang mở tự ghi vào danh sách **Mở dự án** (cùng nơi với nút Lưu; chấm xanh cạnh tên tắt đi).
  Dự án mới **còn trống** (chưa có node nào) thì chưa tạo gì; đóng cửa sổ / chuyển tab cũng ghi ngay. Ghi lỗi thì báo **một lần** (không báo lại mỗi lần thử) và giữ chấm "chưa lưu";
  nút Lưu vẫn dùng được. Sửa tiếp trong lúc đang ghi thì giữ chấm để lượt sau ghi nốt phần mới.
- **Mỗi dự án đã lưu một khóa riêng** `workflow:<id>` trong `chrome.storage.local`: tự lưu chỉ ghi đúng dự án đang mở, không đọc / ghi lại các dự án khác. Bản cũ gom hết trong khóa `workflows`
  được **tự chuyển** sang khóa riêng khi mở danh sách hoặc khi lưu (dự án đã có khóa riêng thì bản mới hơn được giữ).
- **Lưu / Lưu thành / Mở**: lưu thành dự án có tên trong `chrome.storage.local`. Chấm màu xanh cạnh
  tên nghĩa là còn thay đổi chưa Lưu (tự lưu sẽ ghi sau vài giây).
- **Lịch sử đã tạo** (`src/lib/history.ts`): chỉ mục nhỏ ở khóa `historyIndex` (không có dữ liệu ảnh / video: danh sách mở nhanh), dữ liệu thật (data URL) ở khóa riêng `history:<id>` và chỉ đọc khi bấm Xem / Tải xuống / Thêm vào vùng làm việc. **Giữ tối đa 100 kết quả mới nhất**, cũ hơn tự bị xóa kèm dữ liệu. Ghi chỉ mục xếp hàng nối tiếp (hai node nhận kết quả cùng lúc không làm mất mục nào), dữ liệu và chỉ mục ghi trong **một lần `set`**. Ghi ở nền sau khi node đã "xong": lưu lịch sử lỗi chỉ thành **một cảnh báo** trong nhật ký Agent, kết quả vẫn nằm trên node. Chỉ ghi **lượt thành công** (lỗi / dừng không ghi). **Không bao giờ ghi** khóa API, ảnh / video tham chiếu hay URL có chữ ký, chỉ: lời nhắc (cắt ở 4000 ký tự), model, hãng, khung, thời lượng, tên dự án lúc sinh, ảnh xem trước (JPEG ≤160px dựng từ chính kết quả) và kết quả. Lịch sử nằm trong trình duyệt này, không gửi đi đâu và **không đi theo file dự án tải về**.
- **Bản chép workflow** (`src/graph/clipboard.ts`, `src/lib/flow-clipboard.ts`): MỘT khóa `flowClipboard` cho cả máy (không thuộc dự án nào) nên dán được sang dự án / thẻ khác và còn sau khi tải lại. Gồm node, dây nội bộ và ảnh / video của nhóm (có thể nặng, đã có `unlimitedStorage`); mỗi lần sao chép **ghi đè** bản trước. Đọc lại bằng cùng bộ kiểm tra như khi mở dự án (bản hỏng / sai phiên bản bị bỏ; node thiếu dữ liệu ảnh về trống). Khi dán, id ảnh được giữ để các bản dán dùng chung một bản dữ liệu, trừ khi dự án đích đã có id đó với nội dung khác (khi đó cấp id mới, không ghi đè ảnh của dự án đích). **Không bao giờ chứa khóa API.**
- **Chế độ sáng / tối**: lưu ở khóa `theme` trong `localStorage` (không phải `chrome.storage`) để
  `public/theme-init.js` áp đúng màu trước khi trang vẽ lần đầu, không bị nháy sai màu. Chưa chọn thì là tối.
- Ảnh được thu nhỏ về tối đa 2048px (WebP). **Video giới hạn 25 MB** vì đang lưu dạng data URL; muốn
  lớn hơn thì chuyển sang IndexedDB.
- **Khóa API (2 khóa riêng, mỗi hãng một khóa):** khóa Kling ở `klingKey`, khóa Gemini ở `geminiKey`, trong `chrome.storage.local` (không mã hóa — ai dùng được hồ sơ Chrome này
  đều đọc được), không nằm trong bản nháp hay dự án đã lưu. Giao diện không đọc khóa ngược ra, chỉ báo đã có / chưa có (ô nhập hiện dấu chấm che khi đã có khóa); muốn đổi thì nhập khóa mới.
  Khóa Kling **chỉ được gửi tới `api-singapore.klingai.com`**, khóa Gemini **chỉ tới `generativelanguage.googleapis.com`** (header `x-goog-api-key`); không gửi tới máy chủ chứa file kết quả,
  và không vào nhật ký / thông báo / file xuất / URL. **Dữ liệu của bản cũ tự bị xóa khỏi máy khi mở editor** vì không còn dùng ở đâu: khóa Runway (`apiKey`), khóa và địa chỉ của mô hình ngôn ngữ (`llmKey`, `llmSettings`).
- **Cài đặt sinh ảnh/video của máy** (model video): khóa `genSettings` trong `chrome.storage.local`, lưu ngay khi chọn, dùng chung mọi dự án,
  không nằm trong dự án. Nhà cung cấp **suy ra từ model** (không lưu riêng). Giá trị lạ / model đã bỏ khỏi bảng (kể cả model Runway của bản cũ) được đưa về mặc
  định khi đọc; các trường cũ (`audio`…) bị bỏ qua. Khung và thời lượng nằm ở từng **Agent**; chất lượng và model ảnh ở từng **dự án** (xem *Thiết lập của dự án*).

## Logo

![Zephyr Flow](public/icons/icon.svg)

**Chiếc lá đang rơi.** Lá rơi không đi thẳng mà lắc qua lắc lại theo đường zigzag, và zigzag chính là chữ **Z** (Zephyr = ngọn gió nhẹ). Nét Z bắt đầu từ một **node** (Flow = luồng node) rồi dẫn tới chiếc lá, cuống lá nối đúng vào cuối nét Z; lá nghiêng chúc mũi xuống như đang rơi.
Chỉ dùng đúng bảng màu của giao diện (không thêm màu): nền `#0c1118` (`--panel`), viền `#2f4260` (`--line-strong`), nét Z và node `#5ccbff` (`--media`), lá `#4c9aff` (`--accent`), gân lá lấy màu nền. Lá màu xanh dương thay vì xanh lá vì giao diện giữ đúng hai màu cùng họ xanh dương; muốn lá xanh lá thì phải thêm màu thứ ba, đừng làm mà không bàn lại.
Nền tối đặc là một ô vuông bo góc có sẵn nên nhìn rõ trên cả thanh công cụ Chrome sáng lẫn tối.

- Bản gốc là `public/icons/icon.svg` (cũng là favicon của tab editor); `icon-16/32/48/128.png` xuất từ chính file đó bằng trình duyệt (nền trong suốt ở góc bo) và được khai trong `icons` + `action.default_icon` của manifest.
- Bản 16px và 32px **không có viền mảnh và bỏ gân phụ của lá, gân giữa dày hơn** (ở cỡ đó chúng chỉ còn là vệt mờ); từ 48px trở lên có viền và đủ gân. Muốn đổi logo thì sửa SVG rồi xuất lại cả 4 PNG, đừng sửa riêng một cỡ.

## Cấu trúc

| Đường dẫn | Vai trò |
| --- | --- |
| `public/manifest.json`, `public/_locales/` | Khai báo (quyền: `storage`, `unlimitedStorage`; host: `*.klingai.com`, `generativelanguage.googleapis.com`; `optional_host_permissions` chỉ để xin tên miền của video lúc chạy); tên / mô tả dịch qua `_locales`; được chép vào `dist/` |
| `editor.html`, `src/main.tsx` | Điểm vào của trang editor |
| `public/icons/` | Logo: `icon.svg` (bản gốc, cũng là favicon tab editor) và `icon-16/32/48/128.png` cho manifest (xem mục *Logo*) |
| `public/theme-init.js` | Áp chế độ sáng/tối trước khi vẽ lần đầu (file riêng vì Manifest V3 cấm script nội tuyến) |
| `src/background.ts` | Service worker: bấm icon → mở / focus cửa sổ editor |
| `src/ui/icons.tsx` | Bộ icon SVG. Ở hai thanh công cụ icon dùng `fit`: cắt khung nhìn sát nét vẽ (bảng `TIGHT_BOX`, đo bằng ảnh) rồi vẽ đúng **16px bề rộng**, nên mọi nút rộng bằng nhau (cao thấp theo hình). Riêng vài icon nhìn lệch cảm nhận được chỉnh cỡ trong `FIT_WIDTH_BY_ICON` (hiện: 4 mũi tên 21px vì toàn nét mảnh; nút play 14px và mũi tên chọn 15px vì là mảng đặc, trông to hơn các icon khác). Thêm icon vào thanh công cụ thì đo khung của nó, thêm vào `TIGHT_BOX` **và** vào danh sách `TOOLBAR_ICONS` trong `icons.test.ts` (chưa có trong `TIGHT_BOX` thì icon vẫn hiện nhưng quay về khung vuông 24×24, không đều bề rộng) |
| `src/App.tsx` | Ghép UI: khởi động (nạp bản nháp), Lưu/Mở/Đặt lại, phím tắt |
| `src/Canvas.tsx` | `<ReactFlow>`: nối dây, kéo thả node/file, công cụ Chọn/Kéo |
| `src/nodes/` | 4 loại node + `NodeShell` (khung, cổng, tay kéo giãn chiều cao) |
| `src/components/` | Đảo tên dự án (nổi ở đáy, `NameIsland`), công tắc bật/tắt node (`NodePower`), thẻ Agent (`AgentPanel` + `AgentLog`), khung / thời lượng của Agent (`AgentFrame`), khối Nhà cung cấp → Model → Khóa dùng chung ở hộp thoại cài đặt và thẻ Agent (`GenSetup`), mục *Ảnh / video tham chiếu* ngay dưới ô Model, chỉ ở Cài đặt API (`RefSupportNotes`: model đang dùng nhận bao nhiêu ảnh / video + giới hạn của hãng), ô nhập khóa theo hãng (`ApiKeyField`), chip tiến trình (`RunChip`), lớp phủ đang xử lý (`BusyIndicator`), thanh công cụ trái (Thêm node, Chọn, Kéo, Chạy, Hoàn tác, Làm lại, Đặt lại, Sắp xếp, Cài đặt API) + bảng node, thanh icon phải (Dự án mới/Mở/Lưu/Lưu thành, nút ngôn ngữ và sáng/tối ở cuối), hộp thoại **Dự án mới** (`NewWorkflowDialog`), hộp thoại Mở (có nút **Nhân bản** dự án), hộp thoại **Lịch sử đã tạo** (`HistoryDialog`), hộp thoại Cài đặt API (`SettingsDialog`), menu chuột phải: khung dùng chung (`ContextMenu`), menu trên node (`NodeContextMenu`) và menu thêm node ở vùng trống canvas (`PaneContextMenu`), menu chuột phải của node, toast |
| `src/i18n/` | Đa ngôn ngữ: `vi.ts` (khóa gốc) + `en.ts`, `t` / `tn` / `useT` / `lazyLabels` |
| `src/store.ts` | Trạng thái dự án (zustand): nodes/edges/assets/undo-redo/phiên |
| `src/graph/` | Phần thuần, không đụng React: `rules` (luật nối: Ảnh/Video + Lời nhắc → Agent → Tạo ảnh/video), `disabled` (node tắt/bật: `isNodeDisabled`, `withDisabled`), `history`, `clipboard` (Sao chép / Dán workflow, hàm thuần: `buildClip` dựng bản chép tự đủ, `parseClip` đọc lại có kiểm tra, `materialize` cấp id mới và đặt nhóm vào chỗ bấm, dòng đánh dấu `clipMarker`), `snapshot` (lưu cả chiều cao đã kéo và `defaults` của dự án, kẹp/chuẩn hóa khi đọc lại), `layout` (chỗ đặt node mới), `arrange` (sắp xếp tự động), `run-plan` (gom đầu vào của Agent thành kế hoạch render: lời nhắc, các node nhận, số tham chiếu; thứ tự chạy theo phụ thuộc), `defs` (bề rộng theo loại node, kích thước node gọn, chiều cao tối thiểu/tối đa) |
| `src/lib/` | `storage` (bọc `chrome.storage.local`; tên ô chứa khóa theo nhà cung cấp), `draft` (bản nháp tự lưu), `autosave` + `save-project` (tự lưu dự án vào danh sách Mở dự án; ghi dùng chung với nút Lưu), `media` (nhập ảnh/video, hộp thoại chọn file của hệ điều hành), `paste-media` (dán URL ảnh / video vào canvas: đích dán, ảnh tải về hay lưu URL video, toast), `ref-allow` (kiểm model trước khi thêm video: hàm thuần `renderModesFor` / `videoRefVerdict`, `checkVideoRef` đọc đồ thị và cài đặt thật), `ref-support` (model nào nhận ảnh / video tham chiếu, để mục trong Cài đặt nói đúng theo model), `ref-videos` (kiểm URL video tham chiếu, nhãn `host/đường dẫn`), `ref-clips` (video gửi trực tiếp cho Gemini Omni: nhận dạng định dạng, tải / đọc, đo thời lượng, kiểm giới hạn, base64; nhận `ClipDeps` giả để test), `image-url` (ảnh bằng URL: xin quyền tên miền, tải về, đổi mã lỗi thành câu báo; nhận `ImageUrlDeps` giả để test), `host-access` (xin quyền đúng tên miền của video lúc chạy), `duration` (định dạng thời lượng), `export` (xuất dự án ra file JSON), `history` (Lịch sử đã tạo: chỉ mục + dữ liệu riêng, tối đa 100, ghi xếp hàng), `history-format` (tên file tải về, dung lượng), `thumbnail` (ảnh xem trước JPEG từ ảnh / khung đầu của video; lỗi thì trả null), `workflow-copy` (tên bản sao không trùng + dựng bản sao dự án), `flow-clipboard` (Sao chép / Dán workflow: ghi bản chép vào storage + dòng đánh dấu vào clipboard hệ điều hành, dán vào dự án đang mở, theo dõi xem có gì để dán), `time` (ngày giờ thêm file), `theme` (sáng/tối), `logs` (kho nhật ký, lọc theo node, tách token JSON), `runs` (tiến trình node / dự án), `run-engine` (chạy Agent: kiểm tra hết rồi render cho từng node nhận; chỉ Agent chạy; node nhận không có mục Chạy), `providers` (danh sách nhà cung cấp sinh ảnh/video: Kling AI, Google Gemini), `gen-models` (bảng model đã kiểm chứng — mỗi model thuộc một nhà cung cấp, kèm tỷ lệ / thời lượng / độ phân giải riêng —, thiết lập sinh của dự án, dựng yêu cầu **trung lập** và kiểm tra trước khi gọi mạng), `gen-client` (phần dùng chung của các client sinh: lỗi, che khóa, gọi HTTP, tải kết quả không kèm khóa, nhận dạng loại file), `kling` / `gemini` (adapter: đổi yêu cầu trung lập sang dạng API của hãng, tạo tác vụ, hỏi tiến trình, lấy kết quả; nhận `fetch` / đồng hồ giả để test), `key-mask` (chuỗi che khóa trong ô nhập), `provider` (nối cài đặt + khóa: `callGenerate` chọn adapter và **khóa theo hãng của model**) |
| `src/styles.css` | Giao diện: tối (mặc định) và sáng. **Chỉ 2 màu, cùng họ xanh dương** — `--accent` (nhấn, chọn, nút chính) và `--media` (xanh trời, riêng ảnh/video); còn lại là trắng/đen/xám. **Ngoại lệ duy nhất là mục Xóa trong menu chuột phải: màu đỏ** (`--danger`, sáng hơn ở nền tối để đủ tương phản). Toàn bộ màu là biến CSS ở đầu file, chế độ sáng chỉ ghi đè biến qua `data-theme="light"`; kèm ghi đè theme React Flow |

## Kiểm thử

```bash
bun run typecheck
bun test          # unit test cho src/graph (luật nối, undo/redo, sanitize, bố trí, kế hoạch chạy) và src/lib (nhật ký, thời gian,
                  # bảng model + dựng yêu cầu, client Kling / Gemini với fetch và đồng hồ giả, bộ chạy node…)
```

Phần giao diện (kéo thả, nối dây, pan/zoom, chọn khung, lưu/khôi phục bản nháp, cả luồng Lời nhắc → Agent → Tạo ảnh/video với Kling **giả**: thẻ Agent tự điền từ Cài đặt API và hai nơi cập nhật theo nhau, tạo tác vụ → hỏi tiến
trình → tải kết quả → hiện video + nút Tải xuống, thiếu khóa / lời nhắc trống / chưa nối Agent thì không gọi mạng, khóa không lọt vào giao diện, không có địa chỉ nào khác ngoài Kling bị gọi) đã được thử trên
Chromium thật bằng Playwright nạp `dist/`; các kịch bản đó chưa nằm trong repo này. **Chưa có lần gọi Kling hay Gemini thật nào** (cần khóa và tốn tiền).

## Ghi chú về React Flow 13 (đã vấp)

- `onNodesChange` / `onEdgesChange` nhận một **`NodeChangeset` / `EdgeChangeset`** (không còn là mảng)
  và không còn `applyNodeChanges`; dùng `changes.applyTo(nodes)` (trả mảng mới, bất biến).
- Prop ép giao diện tối là **`forceColorMode`** (không phải `colorMode`).
- CSS của React Flow nằm trong `@layer xyflow`, nên CSS ngoài layer luôn thắng — ghi đè biến `--xy-*`
  trong `styles.css` mà không cần tăng độ ưu tiên.
- **Không bật `fitView` khi canvas còn trống**: nó xếp hàng đợi và chạy ngay khi node đầu tiên xuất
  hiện, làm canvas tự dịch mỗi lần thả node đầu. `Canvas.tsx` chỉ bật khi lúc mở đã có node.
- `nodeTypes` phải là hằng ở cấp module, nếu không React Flow cảnh báo và dựng lại node mỗi lần render.
- Giữ nguyên dòng ghi công "React Flow" ở góc dưới trái (`attributionPosition`), không ẩn đi.

## Debug

- Cửa sổ editor: chuột phải → Inspect
- Service worker: ở thẻ extension trong `chrome://extensions`, bấm link "service worker"
- Xóa sạch dữ liệu đã lưu: `chrome.storage.local.clear()` trong console của cửa sổ editor
