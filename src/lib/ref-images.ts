// Ảnh tham chiếu gửi cho Kling (Agent → /omni-video/kling-4.0 hoặc /image-generation/kling-4.0, mục `contents[].type = "refer_image"`).
//
// Giới hạn theo tài liệu Kling (https://kling.ai/document-api, đọc 2026-12-12):
//  - Định dạng .jpg/.jpeg/.png, mỗi file ≤ 30MB, mỗi cạnh ≥ 300px, tỷ lệ cạnh trong khoảng 2:5 … 5:2, tối đa 10 ảnh.
//  - `url` nhận URL công khai HOẶC Base64; tài liệu KHÔNG nêu có kèm tiền tố `data:...;base64,` hay không. Ở đây gửi base64 TRẦN (không tiền tố),
//    đúng nghĩa "valid Base64". Nếu Kling từ chối (mã 1201) thì lỗi báo ngay lúc tạo tác vụ, chưa có tác vụ nào nên chưa tốn units.
//  - Video tham chiếu chỉ nhận qua URL công khai, mà file trong extension là file cục bộ → chưa gửi được.
//
// Gemini (Nano Banana / Omni) nhận ảnh theo `input` dạng mảng khối `{type:"image", data, mime_type}`; tài liệu không nêu cạnh tối thiểu hay tỷ lệ cho ảnh tham chiếu
// nên các giới hạn trên của Kling CHỈ áp khi có node Kling nhận ảnh (`strict`); dung lượng tổng của Gemini kiểm ở gen-models.ts (`maxRefBytes`).
//
// Ảnh trong extension được lưu dạng WebP (xem media.ts) mà Kling không nhận WebP: phải đổi sang JPEG (không trong suốt) hoặc PNG (có trong suốt).
// Dùng chung một bản JPEG/PNG cho cả hai hãng (Gemini nhận cả WebP nhưng một bản chung đỡ phải chuẩn bị hai lần).
// Phần thuần (kiểm giới hạn, đặt tên, tách data URL) tách riêng để test được; phần giải mã / đổi định dạng cần trình duyệt.

import type { RefItem } from "../graph/run-plan"
import type { RefMime } from "../types"

export const MAX_REF_IMAGES = 10
export const MAX_REF_BYTES = 30 * 1024 * 1024
export const MIN_REF_SIDE = 300
const MIN_ASPECT = 2 / 5
const MAX_ASPECT = 5 / 2
const JPEG_QUALITY = 0.92

/** Tên ảnh thứ `n` (đếm từ 1) để lời nhắc nhắc tới: `@image_1`. */
export function refImageId(n: number): string {
  return `image_${n}`
}

/** Tách data URL dạng `data:<mime>;base64,<dữ liệu>`; không đúng dạng đó thì null. */
export function splitDataUrl(dataUrl: string): { mime: string; base64: string } | null {
  const comma = dataUrl.indexOf(",")
  if (!dataUrl.startsWith("data:") || comma < 0) return null
  const head = dataUrl.slice(5, comma)
  if (!head.endsWith(";base64")) return null
  const mime = head.slice(0, -";base64".length).toLowerCase()
  return mime ? { mime, base64: dataUrl.slice(comma + 1) } : null
}

/** Số byte của dữ liệu sau khi giải mã base64 (không cần giải mã thật). */
export function base64Bytes(base64: string): number {
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding)
}

/** Tổng số byte (đã giải mã) của các ảnh tham chiếu: để kiểm giới hạn dung lượng cả yêu cầu của Gemini. */
export function refsTotalBytes(refs: readonly { base64: string }[]): number {
  return refs.reduce((sum, ref) => sum + base64Bytes(ref.base64), 0)
}

export type RefProblem = "big" | "small" | "ratio"

/** Ảnh có vi phạm giới hạn của Kling không (kích thước tính bằng pixel, dung lượng bằng byte). null = dùng được. */
export function refImageProblem(width: number, height: number, bytes: number): RefProblem | null {
  if (bytes > MAX_REF_BYTES) return "big"
  if (width < MIN_REF_SIDE || height < MIN_REF_SIDE) return "small"
  const aspect = width / height
  if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) return "ratio"
  return null
}

/** Những tên trong `ids` mà lời nhắc chưa nhắc tới dạng `@tên` (`@image_1` không tính là nhắc tới `@image_10`). */
export function unmentionedRefs(prompt: string, ids: readonly string[]): string[] {
  return ids.filter((id) => !new RegExp(`@${id}(?![A-Za-z0-9_])`).test(prompt))
}

/** `@image_1 (tên file), @image_2 (…)` cho nhật ký và thẻ Agent; kết quả đã sinh không có tên file nên dùng `fallbackName`. */
export function describeRefImages(images: readonly RefItem[], fallbackName: string): string {
  return images.map((item, i) => `@${refImageId(i + 1)} (${item.name || fallbackName})`).join(", ")
}

export class RefImageError extends Error {
  constructor(
    readonly reason: "decode" | RefProblem,
    readonly width = 0,
    readonly height = 0
  ) {
    super(`ref image: ${reason}`)
    this.name = "RefImageError"
  }
}

export function base64ToBlob(base64: string, mime: string): Blob {
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

function hasTransparency(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) if ((data[i] ?? 255) < 255) return true
  return false
}

/**
 * Chuẩn bị một ảnh để gửi: JPEG/PNG sẵn có thì giữ nguyên byte; định dạng khác (WebP do media.ts lưu) thì vẽ lại và mã hóa thành PNG nếu có vùng trong suốt,
 * còn không thì JPEG (nhỏ hơn nhiều: thân yêu cầu chứa base64 của cả 10 ảnh, tài liệu không nêu giới hạn dung lượng thân yêu cầu).
 * Ném `RefImageError` nếu không đọc được, hoặc (khi `strict`, mặc định) vi phạm giới hạn của Kling. `strict = false` khi chỉ có Gemini nhận ảnh:
 * không kiểm cạnh tối thiểu / tỷ lệ / dung lượng từng ảnh (tài liệu Gemini không nêu; tổng dung lượng kiểm ở `buildGenRequest`). Cần trình duyệt (createImageBitmap + canvas).
 */
export async function prepareRefImage(
  dataUrl: string,
  strict = true
): Promise<{ base64: string; mime: RefMime; width: number; height: number }> {
  const parts = splitDataUrl(dataUrl)
  if (!parts) throw new RefImageError("decode")
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(base64ToBlob(parts.base64, parts.mime))
  } catch {
    throw new RefImageError("decode")
  }
  try {
    const { width, height } = bitmap
    if (parts.mime === "image/jpeg" || parts.mime === "image/png") {
      const problem = strict ? refImageProblem(width, height, base64Bytes(parts.base64)) : null
      if (problem) throw new RefImageError(problem, width, height)
      return { base64: parts.base64, mime: parts.mime, width, height }
    }
    const canvas = document.createElement("canvas")
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext("2d", { willReadFrequently: true })
    if (!ctx) throw new RefImageError("decode", width, height)
    ctx.drawImage(bitmap, 0, 0)
    const transparent = hasTransparency(ctx.getImageData(0, 0, width, height).data)
    const mime: RefMime = transparent ? "image/png" : "image/jpeg"
    const converted = splitDataUrl(canvas.toDataURL(mime, JPEG_QUALITY))
    if (!converted) throw new RefImageError("decode", width, height)
    const problem = strict ? refImageProblem(width, height, base64Bytes(converted.base64)) : null
    if (problem) throw new RefImageError(problem, width, height)
    return { base64: converted.base64, mime, width, height }
  } finally {
    bitmap.close()
  }
}
