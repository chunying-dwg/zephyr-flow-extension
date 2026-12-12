# Zephyr Flow — trình soạn dự án (Workflow Editor)

Chrome extension (Manifest V3) mở một cửa sổ **trình soạn dự án dạng node** (workflow) để dựng chuỗi sinh
ảnh / video bằng kéo thả. Giao diện dùng [React Flow](https://reactflow.dev) (`@xyflow/react` 13) +
React 19 + zustand, build bằng Vite.

> Trạng thái (v0.9.2): **đã nối API sinh ảnh/video của từng hãng, bằng khóa của chính bạn. Không còn mô hình ngôn ngữ (LLM) nào.**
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
  ⚠️ Tài liệu Kling **không nêu tên miền của máy chủ chứa file kết quả**; mẫu `*.klingai.com` là phỏng đoán hợp lý, chưa kiểm chứng. Nếu tải kết quả bị chặn, lỗi sẽ **nêu đúng tên miền**
  (`Không tải được kết quả từ …`) để bổ sung vào manifest.
- **Ảnh tham chiếu (Kling):** ảnh nối vào cổng tham chiếu của Agent được gửi kèm (`refer_image`): video đi qua `POST /omni-video/kling-4.0`, ảnh qua `/image-generation/kling-4.0`; tối đa 10 ảnh.
  Ảnh trong extension lưu dạng WebP mà Kling chỉ nhận JPEG/PNG nên được đổi lúc chạy (PNG nếu có vùng trong suốt, còn lại JPEG), gửi **base64 trần** (tài liệu Kling không nêu có tiền tố `data:` hay không; nếu bị từ chối, Kling báo lỗi 1201
  ngay lúc tạo tác vụ nên chưa tốn units). Mỗi ảnh có tên `@image_1`, `@image_2`… theo thứ tự dây (thẻ Agent liệt kê); **extension không sửa lời nhắc của bạn** — muốn chỉ rõ vai trò thì tự viết `@image_1` vào node Lời nhắc
  (không nhắc thì Kling tự suy ra, nhật ký có ghi chú). Kiểm trước khi gọi mạng: mỗi cạnh ≥ 300px, tỷ lệ 2:5…5:2, ≤ 30MB, ≤ 10 ảnh; ảnh không đạt thì dừng và nêu rõ `@tên` + tên file.
  Phí ảnh tham chiếu theo bảng giá của Kling (video: không tính riêng; ảnh: 0.8 units / ảnh tham chiếu). Gemini chưa nối nhận ảnh tham chiếu: chỉ lời nhắc được gửi và nhật ký có cảnh báo.
- **Chưa làm:** **video** tham chiếu chưa gửi được (Kling chỉ nhận video qua URL công khai, mà file ở đây là file cục bộ; Agent ghi cảnh báo vào nhật ký);
  chưa có image-to-video theo khung đầu/cuối, các model cũ của Kling (3.0, 2.x…) hay model Gemini khác; chưa có hãng khác (OpenAI, Luma, Runway…). Nhà cung cấp và model video là cài đặt chung của máy (không theo từng dự án).

## 4 loại node

| Node | Cổng vào | Cổng ra | Dùng để |
| --- | --- | --- | --- |
| **Ảnh/Video** | — | Ảnh/Video | Giữ ảnh hoặc video tham chiếu. **Khung mặc định tỉ lệ 3:4 (đứng)**; ảnh/video nằm gọn trong khung (không cắt, không méo), kéo giãn node thì khung đổi theo chiều cao đã kéo (kéo thả file vào node, hoặc bấm để chọn; đã có file thì chuột phải → **Đổi file**). Chân node nằm **ngoài khung**, ngay dưới mép dưới, chữ nhỏ (8px): tên file góc trái; góc phải là ngày giờ thêm file (`yyyy-mm-dd HH:mm`, ví dụ `2026-12-11 16:32`; rê chuột để xem thêm giây), video có thêm thời lượng (m:ss) đứng trước: `0:03 · 2026-12-11 16:32`. Đổi file thì giờ tính lại; node lưu từ bản cũ chưa có giờ thì không hiện |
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
- `Ảnh/Video` → cổng ảnh/video tham chiếu của `Agent`: **ảnh** được gửi kèm (xem *Ảnh tham chiếu*), **video** chưa gửi được (xem *Chưa làm*).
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
| Xóa node | Chọn rồi `Delete` / `Backspace`, hoặc bấm chuột phải vào node → **Xóa**. **Luôn hỏi xác nhận** (nêu số node đang xóa); hoàn tác được. Xóa riêng dây nối thì không hỏi |
| Nhân bản node | Bấm chuột phải vào node → **Nhân bản** (đang chọn nhiều node thì nhân bản cả nhóm, kèm dây nối giữa chúng) |
| Chọn / đổi file của node Ảnh/Video | Bấm vào ô trống của node, hoặc bấm chuột phải vào node → **Chọn file** (node trống) / **Đổi file** (node đã có file) |
| Chạy một node | Bấm chuột phải vào node **Agent** → **Chạy** (node **Tạo ảnh/video** là nơi nhận kết quả nên **không có mục Chạy**). Chạy **Agent** = render cho **mọi** node Tạo ảnh/video nối ra từ nó (Agent tự mở thẻ để xem nhật ký). Đang xử lý mà bấm Chạy nữa thì bỏ qua |
| Mở thẻ Agent | **Bấm vào node Agent** (không giữ `Shift`/`Ctrl`/`⌘`): thẻ nổi bên phải với Nhà cung cấp → Model → Khóa (cùng dữ liệu với Cài đặt API), **Khung (tỷ lệ)** và **Thời lượng video** của riêng Agent này (hai ô chọn xổ xuống), tóm tắt dây nối và nhật ký. Đóng bằng nút × hoặc `Esc`; bấm node khác không đóng thẻ |
| Chọn nhiều | Kéo khung trên nền trống (công cụ **Chọn**), hoặc `Shift` + bấm |
| Di chuyển vùng làm việc | Cuộn bánh xe / 2 ngón, công cụ **✥** (`H`), giữ `Space` rồi kéo, hoặc kéo bằng chuột giữa |
| Zoom | `Ctrl/⌘` + cuộn, hoặc nút **− +** |
| Vừa khung nhìn | Nút ⤢ góc dưới phải |
| Hoàn tác / làm lại | `Ctrl/⌘ + Z`, `Ctrl/⌘ + Shift + Z` (hoặc `Ctrl + Y`) |
| Chọn tất cả | `Ctrl/⌘ + A` |
| Đổi công cụ | `V` = Chọn, `H` = Kéo vùng làm việc |
| Lưu / Lưu thành | `Ctrl/⌘ + S` / `Ctrl/⌘ + Shift + S` (không bắt buộc: dự án cũng tự lưu sau khoảng 3 giây ngừng sửa, xem mục *Lưu trữ*) |
| Sắp xếp tự động | Nút dưới nhóm Hoàn tác/Làm lại/Đặt lại: xếp node thành cột từ trái sang phải theo chiều dây nối, hết chồng nhau; hoàn tác được (`Ctrl/⌘ + Z`) |
| Cài đặt API | Nút chìa khóa. **Nhà cung cấp** (Kling AI / Google Gemini) → **Model video** → **khóa riêng của hãng đó** (nhập / thay / xóa); cùng khối với thẻ Agent. Mọi thay đổi **lưu ngay**, không có nút Lưu; hộp thoại cao hơn màn hình thì phần thân cuộn được, nút Đóng luôn thấy (xem mục *Sinh ảnh / video*, *Agent* và *Lưu trữ*) |
| Dự án mới / Mở / Lưu / Lưu thành | Thanh icon dọc ở góc trên bên phải (rê chuột để xem tên) |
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
- **Tóm tắt dây nối**: số node Lời nhắc nối vào (hoặc "đang để trống" / "chưa nối"), các node Tạo ảnh/video sẽ nhận kết quả (vd. `Video 3:4`), và các ảnh tham chiếu với tên `@image_n` (cùng cảnh báo nếu có video tham chiếu chưa gửi được).
- **Nhật ký** của riêng Agent đó (dòng `giờ · nội dung`, JSON kèm theo tô màu; nút sao chép; tự cuộn xuống dòng mới
  trừ khi bạn đang cuộn lên đọc). Chỉ giữ trong bộ nhớ, tối đa 500 dòng cho cả editor, **không lưu** qua lần mở sau.
  Chuỗi dài trong JSON bị cắt (160 ký tự) để không đổ nguyên data URL vào nhật ký.

### Cách chạy

- **Chạy Agent** (chuột phải → Chạy): `planAgentRun` (`src/graph/run-plan.ts`) ghép lời nhắc và liệt kê node nhận; `renderTargets` (`src/lib/run-engine.ts`) **kiểm tra HẾT trước khi gọi mạng
  lần nào** — có node Lời nhắc, có chữ, có node nhận, mỗi node nhận dựng được yêu cầu (model / tỷ lệ / độ dài lời nhắc hợp lệ) và có khóa của hãng sở hữu từng model — rồi gọi `callGenerate`
  (`src/lib/provider.ts`) lần lượt từng node nhận: đúng **một lượt gọi cho mỗi node**, không tự gửi lại. Cấu hình sai thì dừng ở bước kiểm tra, chưa tốn đồng nào.
- **Lỗi ở một node nhận thì dừng**: node đó báo *Có lỗi*, các node sau chưa chạy, Agent báo kèm lý do. Node nhận đang xử lý thì bị bỏ qua (có cảnh báo trong nhật ký).
- **Node Tạo ảnh/video không có mục Chạy**: nó là nơi nhận kết quả; muốn chạy lại thì chạy Agent nối vào nó (render cho mọi node Agent đó nối tới).
- **Chạy dự án (▶)** chạy lần lượt mọi Agent theo thứ tự phụ thuộc (Agent sinh ảnh dùng làm tham chiếu cho Agent sau thì chạy trước); node Tạo ảnh/video không tự chạy riêng nên không bị tính phí hai lần.
  Một Agent lỗi không chặn Agent khác.
- **Video tham chiếu chưa được gửi đi** (xem *Chưa làm*): chạy vẫn tiếp tục, nhật ký của Agent có cảnh báo nêu số lượng. Ảnh tham chiếu được gửi theo mục *Ảnh tham chiếu*.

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

## Cấu trúc

| Đường dẫn | Vai trò |
| --- | --- |
| `public/manifest.json`, `public/_locales/` | Khai báo (quyền: `storage`, `unlimitedStorage`; host: `*.klingai.com`, `generativelanguage.googleapis.com`); tên / mô tả dịch qua `_locales`; được chép vào `dist/` |
| `editor.html`, `src/main.tsx` | Điểm vào của trang editor |
| `public/theme-init.js` | Áp chế độ sáng/tối trước khi vẽ lần đầu (file riêng vì Manifest V3 cấm script nội tuyến) |
| `src/background.ts` | Service worker: bấm icon → mở / focus cửa sổ editor |
| `src/ui/icons.tsx` | Bộ icon SVG. Ở hai thanh công cụ icon dùng `fit`: cắt khung nhìn sát nét vẽ (bảng `TIGHT_BOX`, đo bằng ảnh) rồi vẽ đúng **16px bề rộng**, nên mọi nút rộng bằng nhau (cao thấp theo hình). Riêng vài icon nhìn lệch cảm nhận được chỉnh cỡ trong `FIT_WIDTH_BY_ICON` (hiện: 4 mũi tên 21px vì toàn nét mảnh; nút play 14px và mũi tên chọn 15px vì là mảng đặc, trông to hơn các icon khác). Thêm icon vào thanh công cụ thì đo khung của nó, thêm vào `TIGHT_BOX` **và** vào danh sách `TOOLBAR_ICONS` trong `icons.test.ts` (chưa có trong `TIGHT_BOX` thì icon vẫn hiện nhưng quay về khung vuông 24×24, không đều bề rộng) |
| `src/App.tsx` | Ghép UI: khởi động (nạp bản nháp), Lưu/Mở/Đặt lại, phím tắt |
| `src/Canvas.tsx` | `<ReactFlow>`: nối dây, kéo thả node/file, công cụ Chọn/Kéo |
| `src/nodes/` | 4 loại node + `NodeShell` (khung, cổng, tay kéo giãn chiều cao) |
| `src/components/` | Đảo tên dự án (nổi ở đáy, `NameIsland`), thẻ Agent (`AgentPanel` + `AgentLog`), khung / thời lượng của Agent (`AgentFrame`), khối Nhà cung cấp → Model → Khóa dùng chung ở hộp thoại cài đặt và thẻ Agent (`GenSetup`), ô nhập khóa theo hãng (`ApiKeyField`), chip tiến trình (`RunChip`), lớp phủ đang xử lý (`BusyIndicator`), thanh công cụ trái (Thêm node, Chọn, Kéo, Chạy, Hoàn tác, Làm lại, Đặt lại, Sắp xếp, Cài đặt API) + bảng node, thanh icon phải (Dự án mới/Mở/Lưu/Lưu thành, nút ngôn ngữ và sáng/tối ở cuối), hộp thoại **Dự án mới** (`NewWorkflowDialog`), hộp thoại Mở, hộp thoại Cài đặt API (`SettingsDialog`), menu chuột phải của node, toast |
| `src/i18n/` | Đa ngôn ngữ: `vi.ts` (khóa gốc) + `en.ts`, `t` / `tn` / `useT` / `lazyLabels` |
| `src/store.ts` | Trạng thái dự án (zustand): nodes/edges/assets/undo-redo/phiên |
| `src/graph/` | Phần thuần, không đụng React: `rules` (luật nối: Ảnh/Video + Lời nhắc → Agent → Tạo ảnh/video), `history`, `snapshot` (lưu cả chiều cao đã kéo và `defaults` của dự án, kẹp/chuẩn hóa khi đọc lại), `layout` (chỗ đặt node mới), `arrange` (sắp xếp tự động), `run-plan` (gom đầu vào của Agent thành kế hoạch render: lời nhắc, các node nhận, số tham chiếu; thứ tự chạy theo phụ thuộc), `defs` (bề rộng theo loại node, kích thước node gọn, chiều cao tối thiểu/tối đa) |
| `src/lib/` | `storage` (bọc `chrome.storage.local`; tên ô chứa khóa theo nhà cung cấp), `draft` (bản nháp tự lưu), `autosave` + `save-project` (tự lưu dự án vào danh sách Mở dự án; ghi dùng chung với nút Lưu), `media` (nhập ảnh/video, hộp thoại chọn file), `duration` (định dạng thời lượng), `export` (xuất dự án ra file JSON), `time` (ngày giờ thêm file), `theme` (sáng/tối), `logs` (kho nhật ký, lọc theo node, tách token JSON), `runs` (tiến trình node / dự án), `run-engine` (chạy Agent: kiểm tra hết rồi render cho từng node nhận; chỉ Agent chạy; node nhận không có mục Chạy), `providers` (danh sách nhà cung cấp sinh ảnh/video: Kling AI, Google Gemini), `gen-models` (bảng model đã kiểm chứng — mỗi model thuộc một nhà cung cấp, kèm tỷ lệ / thời lượng / độ phân giải riêng —, thiết lập sinh của dự án, dựng yêu cầu **trung lập** và kiểm tra trước khi gọi mạng), `gen-client` (phần dùng chung của các client sinh: lỗi, che khóa, gọi HTTP, tải kết quả không kèm khóa, nhận dạng loại file), `kling` / `gemini` (adapter: đổi yêu cầu trung lập sang dạng API của hãng, tạo tác vụ, hỏi tiến trình, lấy kết quả; nhận `fetch` / đồng hồ giả để test), `key-mask` (chuỗi che khóa trong ô nhập), `provider` (nối cài đặt + khóa: `callGenerate` chọn adapter và **khóa theo hãng của model**) |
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
