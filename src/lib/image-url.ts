// Ảnh từ URL: người dùng dán link ảnh vào canvas (xem `paste-media.ts`) → extension tải ảnh về, thu nhỏ (cùng đường mã hóa với ảnh chọn từ máy) và lưu trong dự án.
// Khác URL video của Kling (chỉ gửi URL đi, extension không tải), ảnh ở đây THỰC SỰ được tải về nên cần quyền truy cập tên miền (xem host-access.ts):
// Chrome hỏi một lần cho mỗi tên miền, ngay sau khi bấm nút tải.
// URL có thể mang chữ ký (S3 presigned…) nên mọi thông báo chỉ nêu tên miền, không bao giờ nêu cả URL. Không gửi cookie, không lộ trang nguồn (xem `download` trong ref-clips.ts).
// Phần phụ thuộc môi trường (mạng, quyền, canvas) nhận qua `ImageUrlDeps` để kiểm thử bằng bản giả.

import { t } from "../i18n"
import type { MediaKind } from "../types"
import { HostAccessError, ensureHostAccess } from "./host-access"
import { fileToMedia } from "./media"
import { RefClipError, browserClipDeps } from "./ref-clips"
import { parseRefVideoUrl } from "./ref-videos"

/** Ảnh tải về tối đa (byte). Máy chủ nói lớn hơn thì không tải; ảnh sau đó vẫn được thu nhỏ còn 2048px như ảnh từ máy. */
export const MAX_IMAGE_DOWNLOAD_BYTES = 25 * 1024 * 1024

/** Cùng luật với URL video: chỉ http / https, không có user:pass@, tối đa 2048 ký tự. */
export const parseImageUrl = parseRefVideoUrl

export type ImageUrlFailure = "status" | "network" | "timeout" | "big" | "notImage" | "decode" | "denied"

/** Không tải / đọc được ảnh. `detail` mang số liệu để dựng câu báo lỗi (không bao giờ mang cả URL). */
export class ImageUrlError extends Error {
  constructor(
    readonly reason: ImageUrlFailure,
    readonly detail: { status?: number; host?: string; video?: boolean } = {}
  ) {
    super(`image url: ${reason}`)
    this.name = "ImageUrlError"
  }
}

/** Tên ảnh = đoạn cuối của đường dẫn (bỏ query / fragment, giải mã %); không có thì dùng tên miền. */
export function imageNameFromUrl(url: string): string {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return "image"
  }
  const last = parsed.pathname.split("/").filter(Boolean).pop() ?? ""
  let name = last
  try {
    name = decodeURIComponent(last)
  } catch {
    // Dãy % hỏng: giữ nguyên đoạn gốc.
  }
  return (name || parsed.host).slice(0, 80)
}

/**
 * Content-Type máy chủ khai có phải ảnh không: `image` = đúng ảnh; `unknown` = không khai hoặc khai kiểu chung chung (nhiều chỗ lưu ảnh
 * trả `application/octet-stream`) nên để trình duyệt thử giải mã; `other` = chắc chắn không phải ảnh (trang web, JSON…).
 */
export function imageTypeVerdict(type: string): "image" | "unknown" | "other" {
  const main = type.split(";")[0]?.trim().toLowerCase() ?? ""
  if (main.startsWith("image/")) return "image"
  if (main === "" || main === "application/octet-stream" || main === "binary/octet-stream") return "unknown"
  return "other"
}

export type ImageUrlDeps = {
  download: (url: string, maxBytes: number) => Promise<{ blob: Blob; type: string }>
  /** Giải mã + thu nhỏ + mã hóa (cùng đường với ảnh chọn từ máy). */
  toMedia: (file: File) => Promise<{ dataUrl: string; kind: MediaKind }>
  ensureAccess: (urls: string[]) => Promise<void>
}

export const browserImageDeps: ImageUrlDeps = {
  download: browserClipDeps.download,
  toMedia: fileToMedia,
  ensureAccess: (urls) => ensureHostAccess(urls),
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ""
  }
}

/** Xin quyền (nếu cần), tải ảnh về rồi đổi thành data URL đã thu nhỏ. Ném `ImageUrlError`. Không gắn vào node (người gọi làm). */
export async function loadImageFromUrl(
  url: string,
  deps: ImageUrlDeps = browserImageDeps
): Promise<{ dataUrl: string; name: string }> {
  const host = hostOf(url)
  try {
    await deps.ensureAccess([url])
  } catch (error) {
    if (error instanceof HostAccessError) throw new ImageUrlError("denied", { host })
    throw error
  }

  let downloaded: { blob: Blob; type: string }
  try {
    downloaded = await deps.download(url, MAX_IMAGE_DOWNLOAD_BYTES)
  } catch (error) {
    if (error instanceof RefClipError) {
      if (error.reason === "status") throw new ImageUrlError("status", { status: error.detail.status ?? 0, host })
      if (error.reason === "timeout" || error.reason === "big") throw new ImageUrlError(error.reason, { host })
      throw new ImageUrlError("network", { host })
    }
    throw error
  }

  const verdict = imageTypeVerdict(downloaded.type)
  // `video: true` để người dán biết link này là video (không phải trang web) và chuyển sang lưu URL video.
  if (verdict === "other") throw new ImageUrlError("notImage", { host, video: downloaded.type.trim().toLowerCase().startsWith("video/") })
  const name = imageNameFromUrl(url)
  // Kiểu "chung chung" thì gắn tạm image/png để đi qua đường nhập ảnh; việc giải mã thật sự mới quyết định có phải ảnh không.
  const type = verdict === "image" ? (downloaded.type.split(";")[0] ?? "image/png").trim() : "image/png"
  try {
    const media = await deps.toMedia(new File([downloaded.blob], name, { type }))
    if (media.kind !== "image") throw new ImageUrlError("decode", { host })
    return { dataUrl: media.dataUrl, name }
  } catch (error) {
    if (error instanceof ImageUrlError) throw error
    throw new ImageUrlError("decode", { host })
  }
}

/** Câu báo lỗi (theo ngôn ngữ hiện tại) cho người dùng; lỗi lạ thì nói chung chung (không in nội dung lỗi vì có thể chứa URL). */
export function describeImageUrlError(error: unknown): string {
  if (!(error instanceof ImageUrlError)) return t("media.imageUrl.network", { host: "" })
  return t(`media.imageUrl.${error.reason}`, {
    host: error.detail.host ?? "",
    status: error.detail.status ?? 0,
    mb: MAX_IMAGE_DOWNLOAD_BYTES / 1024 / 1024,
  })
}
