# Mô tả cho trang giới thiệu extension (ô "Mô tả", giới hạn 16.000 ký tự)

Dán thuần văn bản, không dùng HTML. Dùng bản tiếng Anh cho ngôn ngữ mặc định của mục (manifest đặt `default_locale` là `en`). Nếu muốn thêm bản địa hóa tiếng Việt thì thêm ngôn ngữ Vietnamese trong dashboard rồi dán bản tiếng Việt vào đó.

Danh mục (ô "Loại"): Tools (Công cụ). Phương án phụ: Art & Design (Nghệ thuật và thiết kế). "Productivity" không còn trong danh sách hiện hành.
Biểu tượng cửa hàng: `public/icons/icon-128.png` (128×128).

---

## English (default language)

Zephyr Flow is a visual node editor for generating images and videos with AI. Instead of typing one prompt at a time, you connect nodes on a canvas and run the whole flow.

How it works
• Prompt nodes hold your text. Media nodes hold reference images or videos.
• Connect them to an Agent. The Agent is where the work is rendered: pick the provider (Kling AI or Google Gemini), the model, the aspect ratio and the duration.
• Connect the Agent to an Image or Video node, which receives the result.
• Run one Agent or all of them, and stop a run at any time.

Features
• Reference images and videos, added from a file or by pasting a link.
• Several projects, saved automatically on your computer. Duplicate a project in one click.
• Generation history: reopen and download your last 100 results.
• Select a group of nodes, copy it, and paste it into the same or another project.
• Turn single nodes off without deleting them. Right-click menus on the canvas and on nodes.
• Light and dark theme. Vietnamese and English interface.

Bring your own API key
Zephyr Flow does not include any generation service. You enter your own Kling AI and/or Google Gemini API key, and those providers bill the usage to your account. Stopping a run in Zephyr Flow stops waiting for the result, but a task the provider has already started may still be billed.

Privacy
Your API keys, projects and generated media stay in your browser on your computer. There is no Zephyr Flow server, no analytics and no ads. Requests go straight from your browser to Kling AI or Google, and only when you press Run. When you add a reference by link, the browser asks you once to allow that website.

Zephyr Flow is an independent tool. It is not affiliated with, endorsed by or sponsored by Kling AI or Google. Kling and Gemini are trademarks of their respective owners.

---

## Tiếng Việt (bản địa hóa)

Zephyr Flow là trình soạn thảo node trực quan để tạo ảnh và video bằng AI. Thay vì gõ từng lời nhắc một, bạn nối các node trên một khung vẽ rồi chạy cả luồng.

Cách hoạt động
• Node Lời nhắc chứa văn bản của bạn. Node Ảnh/video chứa ảnh hoặc video tham chiếu.
• Nối chúng vào một Agent. Agent là nơi thực hiện việc tạo: chọn nhà cung cấp (Kling AI hoặc Google Gemini), model, khung hình và thời lượng.
• Nối Agent tới node Tạo ảnh hoặc Tạo video để nhận kết quả.
• Chạy một Agent hoặc tất cả, và dừng bất cứ lúc nào.

Tính năng
• Ảnh và video tham chiếu, thêm từ tệp hoặc bằng cách dán liên kết.
• Nhiều dự án, tự lưu ngay trên máy của bạn. Nhân bản dự án chỉ với một lần bấm.
• Lịch sử đã tạo: mở lại và tải xuống 100 kết quả gần nhất.
• Chọn một nhóm node, sao chép và dán vào cùng dự án hoặc dự án khác.
• Tắt từng node mà không cần xóa. Menu chuột phải trên khung vẽ và trên node.
• Giao diện sáng/tối, tiếng Việt và tiếng Anh.

Dùng khóa API của riêng bạn
Zephyr Flow không kèm dịch vụ tạo ảnh/video nào. Bạn tự nhập khóa API Kling AI và/hoặc Google Gemini của mình, và các nhà cung cấp đó tính phí sử dụng vào tài khoản của bạn. Bấm Dừng trong Zephyr Flow chỉ là ngừng chờ kết quả; tác vụ mà nhà cung cấp đã bắt đầu vẫn có thể bị tính phí.

Quyền riêng tư
Khóa API, dự án và ảnh/video đã tạo của bạn nằm trong trình duyệt trên máy của bạn. Không có máy chủ Zephyr Flow, không phân tích, không quảng cáo. Yêu cầu đi thẳng từ trình duyệt tới Kling AI hoặc Google, và chỉ khi bạn bấm Chạy. Khi bạn thêm tham chiếu bằng liên kết, trình duyệt sẽ hỏi bạn một lần để cho phép website đó.

Zephyr Flow là công cụ độc lập, không liên kết, không được bảo trợ hay xác nhận bởi Kling AI hoặc Google. Kling và Gemini là nhãn hiệu của chủ sở hữu tương ứng.
