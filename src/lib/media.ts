// Nhập file người dùng kéo vào node Image/Video hoặc chọn bằng hộp thoại chọn file của hệ điều hành (bấm ô trống / "Chọn file" ở menu chuột phải).
// URL dán vào canvas đi đường khác (xem `paste-media.ts`).
//  - Ảnh: thu nhỏ rồi mã hóa lại để graph và storage không phình to.
//    2048px là đủ làm ảnh tham chiếu; nếu sau này cần ảnh gốc thì nâng MAX_IMAGE_SIZE.
//  - Video từ máy: giữ nguyên để xem trong dự án, nhưng chặn file quá lớn vì đang lưu dạng data URL trong chrome.storage.
//    Muốn nâng giới hạn thì chuyển sang IndexedDB (lưu Blob) thay vì tăng MAX_VIDEO_BYTES.
//    ⚠️ Kling chỉ nhận video tham chiếu qua URL công khai (xem `attachVideoUrl`) nên video từ máy KHÔNG được gửi đi.

import { t } from "../i18n"
import { useWorkflow } from "../store"
import type { MediaKind } from "../types"
import { toast } from "../ui/toast"
import { checkVideoRef, describeVideoRefusal, type VideoRefCheck } from "./ref-allow"

const MAX_IMAGE_SIZE = 2048
const MAX_VIDEO_BYTES = 25 * 1024 * 1024

export function mediaKindOf(file: File): MediaKind | null {
  if (file.type.startsWith("image/")) return "image"
  if (file.type.startsWith("video/")) return "video"
  return null
}

export async function fileToMedia(file: File): Promise<{ dataUrl: string; kind: MediaKind }> {
  const kind = mediaKindOf(file)
  if (kind === "image") return { dataUrl: await encodeImage(file), kind }
  if (kind === "video") {
    if (file.size > MAX_VIDEO_BYTES) {
      throw new Error(t("media.tooBig", { mb: MAX_VIDEO_BYTES / 1024 / 1024 }))
    }
    return { dataUrl: await readAsDataUrl(file), kind }
  }
  throw new Error(t("media.unsupported"))
}

async function encodeImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, MAX_IMAGE_SIZE / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = canvas.getContext("2d")
    if (!ctx) throw new Error(t("media.imageFail"))
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    // WebP giữ được kênh alpha (PNG trong suốt) mà vẫn nhỏ hơn PNG nhiều.
    return canvas.toDataURL("image/webp", 0.92)
  } finally {
    bitmap.close()
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error(t("media.readFail")))
    reader.readAsDataURL(file)
  })
}

/**
 * Gắn file vào node Image/Video. Trả về false (kèm toast) nếu không đọc được, hoặc nếu là video mà model sẽ nhận nó không nhận video tham chiếu
 * (xem `ref-allow.ts`; `checkVideo` đổi được để kiểm thử).
 */
export async function importMediaFile(nodeId: string, file: File, checkVideo: VideoRefCheck = checkVideoRef): Promise<boolean> {
  try {
    if (mediaKindOf(file) === "video") {
      const verdict = await checkVideo(nodeId)
      if (!verdict.ok) {
        toast(describeVideoRefusal(verdict), "error", undefined, nodeId)
        return false
      }
    }
    const media = await fileToMedia(file)
    useWorkflow.getState().attachMedia(nodeId, { ...media, name: file.name })
    return true
  } catch (error) {
    toast(error instanceof Error ? error.message : t("media.readFailThis"), "error")
    return false
  }
}

/** Loại file hộp thoại chọn file hiển thị: ảnh và video (node Ảnh/Video nhận cả hai). */
export const MEDIA_ACCEPT = "image/*,video/*"

/**
 * Mở hộp thoại chọn file của hệ điều hành rồi gắn vào node. Do ô trống của node và mục "Chọn file" / "Đổi file" ở menu chuột phải gọi,
 * nên không cần giữ một <input> ẩn trong từng node. `accept` giới hạn loại file (mặc định `MEDIA_ACCEPT`).
 * `onDone` chỉ chạy khi file đã gắn vào node (chọn xong và đọc được), không chạy khi người dùng hủy.
 * Input phải nằm trong DOM tới khi có kết quả; không thì trình duyệt có thể dọn nó trước khi
 * sự kiện change bắn ra.
 */
export function pickMediaFile(nodeId: string, accept: string = MEDIA_ACCEPT, onDone?: () => void): void {
  const input = document.createElement("input")
  input.type = "file"
  input.accept = accept
  input.hidden = true
  const cleanup = () => input.remove()
  input.addEventListener("change", () => {
    const file = input.files?.[0]
    cleanup()
    if (!file) return
    void importMediaFile(nodeId, file).then((ok) => {
      if (ok) onDone?.()
    })
  })
  input.addEventListener("cancel", cleanup)
  document.body.append(input)
  input.click()
}
