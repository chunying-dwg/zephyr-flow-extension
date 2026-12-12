// Video tham chiếu gửi cho Kling (Agent → /omni-video/kling-4.0, mục `contents[].type = "feature_video"`).
//
// Theo tài liệu Kling (https://kling.ai/document-api/api/video/4-0/video-omni, đọc 2026-12-12): video tham chiếu CHỈ nhận qua URL (`url`), không có Base64
// như ảnh; .mp4 / .mov, ≤ 300MB, mỗi video và tổng thời lượng 3–30 giây, mỗi cạnh 700–4553px, 24–60 fps, tối đa 5 video. Vì file trong extension là file
// cục bộ nên video tham chiếu được thêm bằng URL công khai (do người dùng tự đưa video lên chỗ họ kiểm soát), không tải file lên.
// Extension KHÔNG tải URL về và KHÔNG kiểm tra nội dung video (không biết thời lượng / kích thước): Kling kiểm tra lúc nhận.
//
// URL có thể mang chữ ký (S3 presigned…) nên nhật ký, thông báo và thẻ Agent chỉ hiện `host + đường dẫn` (không có query, không có fragment).
// Phần thuần để test được.

import type { RefItem } from "../graph/run-plan"

/** Số video tham chiếu tối đa một lượt (không có "video character Element"; xem tài liệu Kling). */
export const MAX_REF_VIDEOS = 5
/** Độ dài URL tối đa chấp nhận (URL presigned dài hơn 1000 ký tự vẫn gặp; 2048 là mức các trình duyệt / máy chủ thường chịu được). */
export const MAX_VIDEO_URL_LENGTH = 2048

/** Tên video thứ `n` (đếm từ 1) để lời nhắc nhắc tới: `@video_1`. */
export function refVideoId(n: number): string {
  return `video_${n}`
}

export type VideoUrlProblem = "empty" | "invalid" | "scheme" | "credentials" | "long"

/** Kiểm URL người dùng dán. Đúng thì trả URL đã chuẩn hóa (`URL.href`); sai thì nêu lý do. Chỉ nhận http / https, không nhận user:pass@. */
export function parseRefVideoUrl(
  input: string
): { ok: true; url: string } | { ok: false; reason: VideoUrlProblem } {
  const text = input.trim()
  if (text === "") return { ok: false, reason: "empty" }
  if (text.length > MAX_VIDEO_URL_LENGTH) return { ok: false, reason: "long" }
  let parsed: URL
  try {
    parsed = new URL(text)
  } catch {
    return { ok: false, reason: "invalid" }
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return { ok: false, reason: "scheme" }
  if (parsed.hostname === "") return { ok: false, reason: "invalid" }
  if (parsed.username !== "" || parsed.password !== "") return { ok: false, reason: "credentials" }
  return { ok: true, url: parsed.href }
}

const MAX_LABEL = 64

/** `host/đường/dẫn` của URL (bỏ query và fragment, vì có thể mang chữ ký). Dài quá thì cắt giữa. URL hỏng trả về chuỗi rỗng. */
export function videoUrlLabel(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return ""
  }
  const path = parsed.pathname === "/" ? "" : parsed.pathname
  const label = `${parsed.host}${path}`
  if (label.length <= MAX_LABEL) return label
  return `${label.slice(0, MAX_LABEL - 24)}…${label.slice(-23)}`
}

/** Đường dẫn của URL có đuôi .mp4 / .mov (hai định dạng Kling nhận) không. Chỉ là gợi ý: link không đuôi vẫn có thể trỏ tới đúng file. */
export function hasKlingVideoExtension(url: string): boolean {
  try {
    return /\.(mp4|mov)$/i.test(new URL(url).pathname)
  } catch {
    return false
  }
}

/** `@video_1 (host/đường/dẫn), @video_2 (…)` cho nhật ký và thẻ Agent. */
export function describeRefVideos(videos: readonly RefItem[]): string {
  return videos.map((item, i) => `@${refVideoId(i + 1)} (${item.name || videoUrlLabel(item.url ?? "")})`).join(", ")
}
