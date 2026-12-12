// Nhân bản một dự án đã lưu: bản sao có id mới và tên không trùng, mang theo toàn bộ node, dây, ảnh / video (cả kết quả đã sinh) và tiến trình.
// Khóa API không nằm trong dự án (cất riêng) nên không bao giờ đi theo bản sao.

import type { SavedWorkflow } from "./storage"

const escapeRegExp = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

/**
 * Tên cho bản sao: "Tên (bản sao)", rồi "Tên (bản sao 2)", "(bản sao 3)"… cho tới khi không trùng tên nào đang có.
 * Nhân bản một bản sao thì không chồng thêm hậu tố ("Tên (bản sao)" → "Tên (bản sao 2)", không phải "Tên (bản sao) (bản sao)").
 */
export function copyName(name: string, taken: readonly string[], suffix: string): string {
  const stripped = new RegExp(`^(.*?) \\(${escapeRegExp(suffix)}(?: \\d+)?\\)$`).exec(name.trim())
  const base = (stripped?.[1] ?? name).trim() || name
  const used = new Set(taken)
  for (let n = 1; ; n += 1) {
    const candidate = n === 1 ? `${base} (${suffix})` : `${base} (${suffix} ${n})`
    if (!used.has(candidate)) return candidate
  }
}

/** Bản sao của `source` (chưa ghi vào kho): id mới, tên không trùng với `existing`, `updatedAt` = `now` để lên đầu danh sách. */
export function duplicateWorkflow(
  source: SavedWorkflow,
  existing: readonly SavedWorkflow[],
  suffix: string,
  id: string,
  now: number
): SavedWorkflow {
  return {
    id,
    name: copyName(
      source.name,
      existing.map((workflow) => workflow.name),
      suffix
    ),
    updatedAt: now,
    snapshot: structuredClone(source.snapshot),
    assets: { ...source.assets },
    runs: { ...source.runs },
  }
}
