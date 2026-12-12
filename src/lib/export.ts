// Tải một dự án đã lưu về máy dưới dạng file JSON.
//
// File chỉ chứa đúng những gì thuộc về dự án (tên, graph, ảnh/video, tiến trình). Khoá API KHÔNG BAO GIỜ đi vào đây:
// nó nằm riêng trong chrome.storage.local và không có trong `SavedWorkflow`; `export.test.ts` khoá danh sách trường
// để thêm trường mới vào bản xuất phải là một quyết định có chủ ý.

import type { SavedWorkflow } from "./storage"

export const EXPORT_FORMAT = "workflow-editor"
export const EXPORT_VERSION = 1

export type ExportedProject = {
  format: typeof EXPORT_FORMAT
  version: typeof EXPORT_VERSION
  exportedAt: number
  name: string
  updatedAt: number
  snapshot: SavedWorkflow["snapshot"]
  assets: SavedWorkflow["assets"]
  runs: SavedWorkflow["runs"]
}

export function buildExport(workflow: SavedWorkflow, now: number = Date.now()): ExportedProject {
  return {
    format: EXPORT_FORMAT,
    version: EXPORT_VERSION,
    exportedAt: now,
    name: workflow.name,
    updatedAt: workflow.updatedAt,
    snapshot: workflow.snapshot,
    assets: workflow.assets,
    runs: workflow.runs,
  }
}

const MAX_BASE_LENGTH = 80
// Ký tự mà Windows / macOS / Linux không cho đặt trong tên file (kèm ký tự điều khiển).
// eslint-disable-next-line no-control-regex -- cố ý khớp ký tự điều khiển
const FORBIDDEN_CHARS = /[\\/:*?"<>|\u0000-\u001f\u007f]/g
const RESERVED_NAMES = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i

/** Phần tên (chưa có đuôi) an toàn để đặt cho file: giữ nguyên chữ có dấu, chỉ thay ký tự không hợp lệ; không bao giờ rỗng. */
export function fileNameBase(projectName: string): string {
  let base = projectName
    .normalize("NFC")
    .replace(FORBIDDEN_CHARS, "_")
    .replace(/\s+/g, " ")
    // Windows không chấp nhận tên kết thúc bằng dấu chấm / khoảng trắng; bỏ luôn dấu gạch dưới thừa ở hai đầu.
    .replace(/^[\s._]+|[\s._]+$/g, "")
  if (base.length > MAX_BASE_LENGTH) base = base.slice(0, MAX_BASE_LENGTH).replace(/[\s._]+$/g, "")
  if (!base) base = "project"
  if (RESERVED_NAMES.test(base)) base = `_${base}`
  return base
}

/** Tên file từ tên dự án; luôn có đuôi `.json`. */
export function exportFileName(projectName: string): string {
  return `${fileNameBase(projectName)}.json`
}

/** Bấm một thẻ <a download> tạm trên Blob: không cần thêm quyền `downloads` cho extension. */
export function downloadBlob(fileName: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement("a")
  link.href = url
  link.download = fileName
  document.body.append(link)
  link.click()
  link.remove()
  // Trình duyệt đã nhận xong khi click trả về; thu hồi muộn một chút cho chắc.
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

export function downloadJson(fileName: string, data: unknown): void {
  downloadBlob(fileName, new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }))
}

/**
 * Tải một ảnh/video đang giữ dưới dạng data URL. Đi qua Blob chứ không gắn thẳng data URL vào `href`: Chrome từ chối
 * điều hướng tới data URL lớn (video dễ vượt mức đó), còn Blob thì không giới hạn.
 */
export async function downloadDataUrl(fileName: string, dataUrl: string): Promise<void> {
  const response = await fetch(dataUrl)
  downloadBlob(fileName, await response.blob())
}
