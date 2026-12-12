// Kết quả ảnh/video do nhà cung cấp trả về (data URL) cho node Tạo ảnh/video.

import type { MediaKind } from "../types"
import { fileNameBase } from "./export"

/** Đúng loại đã chọn cho node (ảnh hay video) thì mới nhận; bất cứ thứ gì khác là lỗi chứ không được lưu vào dự án. */
export function isResultDataUrl(url: string, kind: MediaKind): boolean {
  return url.startsWith(`data:${kind}/`)
}

const EXTENSIONS: Readonly<Record<string, string>> = {
  "video/mp4": "mp4",
  "video/webm": "webm",
  "video/quicktime": "mov",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
}

/** Đuôi file theo kiểu MIME trong data URL; kiểu lạ thì lấy phần sau dấu `/` nếu an toàn, không thì "bin". */
export function resultExtension(dataUrl: string): string {
  const mime = /^data:([^;,]+)/.exec(dataUrl)?.[1]?.toLowerCase() ?? ""
  const known = EXTENSIONS[mime]
  if (known) return known
  const subtype = /^(?:image|video)\/([a-z0-9]+)$/.exec(mime)?.[1]
  return subtype ?? "bin"
}

/** "Dự án mới-1.mp4": tên dự án, số thứ tự của node Tạo ảnh/video, đuôi theo dữ liệu thật. */
export function resultFileName(projectName: string, index: number, dataUrl: string): string {
  return `${fileNameBase(projectName)}-${index}.${resultExtension(dataUrl)}`
}
