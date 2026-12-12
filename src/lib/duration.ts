/** Thời lượng dạng m:ss (hoặc h:mm:ss từ 1 giờ). Chưa biết / không hợp lệ thì trả về "–:–". */
export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return "–:–"
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const ss = String(s).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`
}

/** Thời gian đã trôi qua dạng mm:ss (hoặc h:mm:ss từ 1 giờ), luôn đủ hai chữ số ở phút: "00:03". Số âm / không hợp lệ coi là 0. */
export function formatElapsed(seconds: number): string {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const mm = String(m).padStart(2, "0")
  const ss = String(total % 60).padStart(2, "0")
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
