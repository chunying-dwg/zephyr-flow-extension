// Cửa sổ editor mở từ TRƯỚC khi extension được cập nhật / reload không còn nối được với extension: mọi lệnh chrome.storage.* trong cửa sổ đó
// đều ném "Extension context invalidated". Bản nháp, tự lưu và nút Lưu đều thất bại, mà người dùng vẫn gõ tiếp như bình thường:
// phải nói rõ cho họ biết (đóng cửa sổ này và mở lại editor), không chỉ ghi lỗi vào trang lỗi của chrome://extensions.

import { t } from "../i18n"
import { toast } from "../ui/toast"

/** Có đúng là lỗi mất kết nối với extension không (nhận bằng nội dung lỗi: đó là thứ duy nhất trình duyệt cho biết). */
export function isContextLost(error: unknown): boolean {
  return error instanceof Error && /extension context invalidated/i.test(error.message)
}

/** Mỗi lần sửa là một lần ghi thất bại: nhắc tối đa một lần mỗi chừng này thời gian để không phủ kín màn hình bằng thông báo. */
const NOTICE_INTERVAL_MS = 10_000
let lastNotice = Number.NEGATIVE_INFINITY

/** Xóa mốc "lần nhắc gần nhất": để test không phụ thuộc thứ tự chạy (mốc nằm trong module, dùng chung giữa các file test). */
export function resetContextLostNotice(): void {
  lastNotice = Number.NEGATIVE_INFINITY
}

/** Báo cửa sổ này đã mất kết nối với extension (có giới hạn tần suất). Trả về true nếu lần gọi này có hiện thông báo. */
export function reportContextLost(now: number = Date.now()): boolean {
  if (now - lastNotice < NOTICE_INTERVAL_MS) return false
  lastNotice = now
  toast(t("app.contextLost"), "error")
  return true
}
