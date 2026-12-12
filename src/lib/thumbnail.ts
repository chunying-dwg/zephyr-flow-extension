// Ảnh xem trước nhỏ của một kết quả (ảnh: thu nhỏ; video: khung hình đầu) để danh sách Lịch sử có hình mà không phải đọc cả video.
// Việc này chỉ là phần thêm: không dựng được (không có DOM, định dạng lạ, quá hạn) thì trả null và lịch sử vẫn lưu bình thường.

import type { MediaKind } from "../types"

/** Cạnh dài nhất của ảnh xem trước (px). */
export const THUMB_MAX = 160
const THUMB_QUALITY = 0.72
const THUMB_TIMEOUT_MS = 5000

/** Kích thước sau khi thu nhỏ vừa trong khung `max` × `max` (giữ tỷ lệ, không phóng to, không bao giờ 0). */
export function fitSize(
  width: number,
  height: number,
  max: number = THUMB_MAX
): { width: number; height: number } {
  if (!(width > 0) || !(height > 0)) return { width: 1, height: 1 }
  const scale = Math.min(1, max / Math.max(width, height))
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function drawToJpeg(source: CanvasImageSource, width: number, height: number): string | null {
  const size = fitSize(width, height)
  const canvas = document.createElement("canvas")
  canvas.width = size.width
  canvas.height = size.height
  const context = canvas.getContext("2d")
  if (!context) return null
  context.drawImage(source, 0, 0, size.width, size.height)
  const url = canvas.toDataURL("image/jpeg", THUMB_QUALITY)
  return url.startsWith("data:image/") ? url : null
}

async function imageThumb(blob: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(blob)
  try {
    return drawToJpeg(bitmap, bitmap.width, bitmap.height)
  } finally {
    bitmap.close()
  }
}

function once(target: HTMLVideoElement, event: string): Promise<void> {
  return new Promise((resolve, reject) => {
    target.addEventListener(event, () => resolve(), { once: true })
    target.addEventListener("error", () => reject(new Error("video")), { once: true })
  })
}

async function videoThumb(blob: Blob): Promise<string | null> {
  const url = URL.createObjectURL(blob)
  const video = document.createElement("video")
  try {
    video.muted = true
    video.preload = "auto"
    video.src = url
    await once(video, "loadeddata")
    // Khung hình đầu thường đen: lấy một chút sau đó nếu tua được (WebM ghi trực tiếp có thể không khai thời lượng; khi đó dùng khung hiện có).
    if (Number.isFinite(video.duration) && video.duration > 0.2) {
      const seeked = once(video, "seeked")
      video.currentTime = Math.min(0.2, video.duration / 2)
      await seeked
    }
    return drawToJpeg(video, video.videoWidth, video.videoHeight)
  } finally {
    video.removeAttribute("src")
    video.load()
    URL.revokeObjectURL(url)
  }
}

/** null khi không dựng được. Không bao giờ ném lỗi và không chờ quá THUMB_TIMEOUT_MS. */
export async function makeThumbnail(dataUrl: string, kind: MediaKind): Promise<string | null> {
  if (typeof document === "undefined") return null
  const work = (async () => {
    const blob = await (await fetch(dataUrl)).blob()
    return kind === "image" ? imageThumb(blob) : videoThumb(blob)
  })()
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), THUMB_TIMEOUT_MS))
  try {
    return await Promise.race([work, timeout])
  } catch {
    return null
  } finally {
    // Công việc chạy tiếp sau khi quá hạn không được gây lỗi chưa bắt.
    work.catch(() => undefined)
  }
}
