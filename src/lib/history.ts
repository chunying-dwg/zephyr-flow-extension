// Lịch sử các ảnh / video đã sinh. Mỗi kết quả nhận về được giữ lại ở đây dù sau đó node bị chạy lại, xóa hay dự án bị xóa.
//
//   historyIndex   — danh sách nhỏ (không có dữ liệu ảnh / video): mở hộp thoại Lịch sử chỉ đọc khóa này
//   history:<id>   — dữ liệu thật (data URL) của từng kết quả, đọc khi cần xem / tải / dùng lại
//
// Tách hai phần vì video là base64 hàng chục MB: đọc cả lô chỉ để liệt kê thì chậm và tốn bộ nhớ.
// Chỉ giữ MAX_HISTORY kết quả mới nhất (cũ hơn bị xóa kèm dữ liệu). Không bao giờ lưu khóa API, ảnh / video tham chiếu hay URL có chữ ký:
// chỉ lời nhắc, model, khung, thời lượng, tên dự án lúc sinh và chính kết quả.

import { newId } from "../graph/defs"
import { isRecord, type MediaKind } from "../types"
import { isProviderId, type ProviderId } from "./providers"

export const HISTORY_INDEX = "historyIndex"
const HISTORY_PREFIX = "history:"
export const MAX_HISTORY = 100
/** Lời nhắc rất dài vẫn được giữ nguyên trong lịch sử, nhưng cắt ở mức này để chỉ mục không phình. */
const MAX_PROMPT_LENGTH = 4000

const dataKey = (id: string): string => `${HISTORY_PREFIX}${id}`

export type HistoryMeta = {
  id: string
  /** Thời điểm nhận kết quả (ms). */
  at: number
  kind: MediaKind
  prompt: string
  /** Tên model lúc sinh (ví dụ "Kling 4.0"). */
  model: string
  provider: ProviderId
  ratio: string
  /** Giây; ảnh thì null. */
  duration: number | null
  /** Tên dự án lúc sinh (dự án có thể đã đổi tên / bị xóa từ đó). */
  project: string
  /** Kích thước dữ liệu (ký tự của data URL) để hiện dung lượng; không phải số byte chính xác. */
  size: number
  /** Ảnh nhỏ xem trước (data URL) hoặc null nếu không dựng được. */
  thumb: string | null
}

export type HistoryInput = {
  dataUrl: string
  kind: MediaKind
  prompt: string
  model: string
  provider: ProviderId
  ratio: string
  duration: number | null
  project: string
  thumb: string | null
}

function parseMeta(raw: unknown): HistoryMeta | null {
  if (!isRecord(raw)) return null
  const { id, at, kind, prompt, model, provider, ratio, duration, project, size, thumb } = raw
  if (typeof id !== "string" || id === "" || typeof at !== "number") return null
  if (kind !== "image" && kind !== "video") return null
  if (
    typeof prompt !== "string" ||
    typeof model !== "string" ||
    typeof ratio !== "string" ||
    typeof project !== "string"
  )
    return null
  if (!isProviderId(provider)) return null
  return {
    id,
    at,
    kind,
    prompt,
    model,
    provider,
    ratio,
    duration: typeof duration === "number" && Number.isFinite(duration) ? duration : null,
    project,
    size: typeof size === "number" && size >= 0 ? size : 0,
    thumb: typeof thumb === "string" && thumb.startsWith("data:image/") ? thumb : null,
  }
}

/** Đọc chỉ mục (dữ liệu có thể do phiên bản khác ghi): bỏ mục hỏng, mới nhất lên đầu. */
export function parseHistoryIndex(raw: unknown): HistoryMeta[] {
  if (!Array.isArray(raw)) return []
  const list: HistoryMeta[] = []
  const seen = new Set<string>()
  for (const item of raw as unknown[]) {
    const meta = parseMeta(item)
    if (!meta || seen.has(meta.id)) continue
    seen.add(meta.id)
    list.push(meta)
  }
  return list.sort((a, b) => b.at - a.at)
}

/** Giữ `max` mục mới nhất; phần còn lại bị bỏ (kèm dữ liệu). `list` phải đã xếp mới nhất lên đầu. */
export function trimHistory(
  list: readonly HistoryMeta[],
  max: number = MAX_HISTORY
): { kept: HistoryMeta[]; dropped: HistoryMeta[] } {
  return { kept: list.slice(0, max), dropped: list.slice(max) }
}

async function readIndex(): Promise<HistoryMeta[]> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(HISTORY_INDEX)
  return parseHistoryIndex(stored[HISTORY_INDEX])
}

// Ghi chỉ mục là đọc – sửa – ghi: hai kết quả về cùng lúc (nhiều node nhận) mà không xếp hàng thì một mục bị mất.
let queue: Promise<unknown> = Promise.resolve()
function serialized<T>(task: () => Promise<T>): Promise<T> {
  const run = queue.then(task, task)
  queue = run.catch(() => undefined)
  return run
}

/** Thêm một kết quả vào lịch sử. Ném lỗi nếu ghi không được (người gọi phải bắt: lưu lịch sử không được làm hỏng lượt chạy). */
export function recordGeneration(
  input: HistoryInput,
  now: number = Date.now()
): Promise<HistoryMeta> {
  return serialized(async () => {
    const { dataUrl, prompt, ...rest } = input
    const meta: HistoryMeta = {
      ...rest,
      id: newId("h"),
      at: now,
      prompt: prompt.length > MAX_PROMPT_LENGTH ? prompt.slice(0, MAX_PROMPT_LENGTH) : prompt,
      size: dataUrl.length,
    }
    const { kept, dropped } = trimHistory([meta, ...(await readIndex())])
    // Dữ liệu và chỉ mục ghi cùng một lần: không để chỉ mục trỏ tới dữ liệu chưa có.
    await chrome.storage.local.set({ [dataKey(meta.id)]: dataUrl, [HISTORY_INDEX]: kept })
    if (dropped.length > 0)
      await chrome.storage.local.remove(dropped.map((entry) => dataKey(entry.id)))
    return meta
  })
}

export function listHistory(): Promise<HistoryMeta[]> {
  return serialized(readIndex)
}

/** Dữ liệu thật (data URL) của một mục; null nếu không còn. */
export async function loadHistoryData(id: string): Promise<string | null> {
  const key = dataKey(id)
  const stored: Record<string, unknown> = await chrome.storage.local.get(key)
  const value = stored[key]
  return typeof value === "string" && value.startsWith("data:") ? value : null
}

export function deleteHistory(id: string): Promise<void> {
  return serialized(async () => {
    const list = await readIndex()
    await chrome.storage.local.set({ [HISTORY_INDEX]: list.filter((entry) => entry.id !== id) })
    await chrome.storage.local.remove(dataKey(id))
  })
}

export function clearHistory(): Promise<void> {
  return serialized(async () => {
    const list = await readIndex()
    await chrome.storage.local.remove([HISTORY_INDEX, ...list.map((entry) => dataKey(entry.id))])
  })
}

/** Tổng dung lượng gần đúng (ký tự data URL) của cả lịch sử. */
export function totalSize(list: readonly HistoryMeta[]): number {
  return list.reduce((sum, entry) => sum + entry.size, 0)
}
