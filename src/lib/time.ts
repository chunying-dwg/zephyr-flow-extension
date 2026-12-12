const pad = (n: number) => String(n).padStart(2, "0")

/** "2026-12-11" (yyyy-mm-dd, giờ địa phương). Cùng một dạng cho mọi ngôn ngữ nên cũng không bao giờ nhầm ngày với tháng. */
function isoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function clock(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * Ngày giờ hiện ở chân node: "2026-12-11 14:05" (yyyy-mm-dd HH:mm, luôn có ngày và năm).
 * Chưa có / không hợp lệ thì trả về null (không hiện gì).
 */
export function formatAddedAt(ms: number | undefined): string | null {
  if (ms === undefined || !Number.isFinite(ms)) return null
  const date = new Date(ms)
  return `${isoDate(date)} ${clock(date)}`
}

/** Dạng đầy đủ cho tooltip, thêm giây: "2026-12-11 14:05:09". */
export function formatFullDateTime(ms: number): string {
  const date = new Date(ms)
  return `${isoDate(date)} ${clock(date)}:${pad(date.getSeconds())}`
}
