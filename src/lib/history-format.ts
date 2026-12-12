// Chữ hiển thị / tên file cho một mục trong Lịch sử (hàm thuần, kiểm thử riêng).

import { fileNameBase } from "./export"
import type { HistoryMeta } from "./history"
import { resultExtension } from "./result"

const pad = (n: number, width = 2): string => String(n).padStart(width, "0")

/** `20261212-153045` theo giờ máy: nhìn tên file là biết sinh lúc nào, và hai kết quả khác giây không trùng tên. */
export function timestampForFile(at: number): string {
  const d = new Date(at)
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

/** "Tên dự án-20261212-153045.mp4": tên dự án lúc sinh + thời điểm + đuôi theo dữ liệu thật. */
export function historyFileName(entry: Pick<HistoryMeta, "project" | "at">, dataUrl: string): string {
  return `${fileNameBase(entry.project)}-${timestampForFile(entry.at)}.${resultExtension(dataUrl)}`
}

/**
 * Dung lượng để đọc từ số ký tự của data URL (≈ 4/3 số byte thật nên quy đổi ngược): dưới 1MB ghi KB, từ 1MB ghi MB một chữ số thập phân.
 * Chỉ là ước lượng, nên người dùng thấy chữ "khoảng" ở chỗ hiển thị.
 */
export function formatDataSize(dataUrlLength: number): string {
  const bytes = Math.round((Math.max(0, dataUrlLength) * 3) / 4)
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}
