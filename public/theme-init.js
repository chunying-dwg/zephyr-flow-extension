// Chạy trước khi trang vẽ lần đầu để áp đúng chế độ sáng/tối (xem src/lib/theme.ts).
// Là file riêng vì Manifest V3 cấm script nội tuyến.
try {
  document.documentElement.dataset.theme =
    localStorage.getItem("theme") === "light" ? "light" : "dark"
} catch {
  document.documentElement.dataset.theme = "dark"
}
