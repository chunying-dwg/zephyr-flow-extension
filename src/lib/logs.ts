// Nhật ký của editor: kho log trong bộ nhớ (không lưu qua lần mở sau) + các hàm thuần để lọc, định dạng.
// Mọi thông báo `toast()` cũng được ghi vào đây; chỗ nào có dữ liệu kèm theo thì truyền `detail` (hiện dạng JSON).
// Dòng nào thuộc về một node (vd. một Agent) thì mang `source` = id node đó, để thẻ của node chỉ hiện dòng của nó.

import { create } from "zustand"
import { lazyLabels, t } from "../i18n"

export type LogLevel = "info" | "warn" | "error"

/** `detail` đã là chuỗi JSON (đã cắt chuỗi quá dài) để mục log bất biến và sao chép/hiển thị không phải xử lý lại. */
export type LogEntry = {
  id: number
  time: number
  level: LogLevel
  message: string
  detail?: string
  /** id node sinh ra dòng này; dòng chung của editor thì không có. */
  source?: string
}

/** Giữ tối đa chừng này dòng; quá thì bỏ dòng cũ nhất. */
export const MAX_LOGS = 500
/** Chuỗi dài hơn mức này trong `detail` bị cắt — tránh vô tình đổ cả data URL của ảnh/video vào nhật ký. */
export const MAX_DETAIL_STRING = 160

export const LEVEL_LABELS: Record<LogLevel, string> = lazyLabels({
  info: "log.level.info",
  warn: "log.level.warn",
  error: "log.level.error",
})

export function stringifyDetail(value: unknown): string | undefined {
  if (value === undefined) return undefined
  try {
    return JSON.stringify(
      value,
      (_key, v: unknown) =>
        typeof v === "string" && v.length > MAX_DETAIL_STRING
          ? `${v.slice(0, MAX_DETAIL_STRING)}… (${t("log.chars", { n: v.length })})`
          : v,
      2
    )
  } catch {
    // Vòng tham chiếu, BigInt…: vẫn ghi được một dòng thay vì làm hỏng chỗ đang gọi.
    return String(value)
  }
}

export function appendLog(
  entries: readonly LogEntry[],
  entry: LogEntry,
  max: number = MAX_LOGS
): LogEntry[] {
  const next = [...entries, entry]
  return next.length > max ? next.slice(next.length - max) : next
}

/** Chỉ các dòng của một node. */
export function logsOfSource(entries: readonly LogEntry[], source: string): LogEntry[] {
  return entries.filter((entry) => entry.source === source)
}

function pad2(n: number): string {
  return String(n).padStart(2, "0")
}

/** Giờ địa phương dạng HH:mm:ss. */
export function formatClock(ms: number): string {
  const d = new Date(ms)
  return `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`
}

/** Văn bản thuần để dán đi nơi khác (nút sao chép). */
export function formatLogText(entries: readonly LogEntry[]): string {
  return entries
    .map((entry) => {
      const head = `${formatClock(entry.time)} ${LEVEL_LABELS[entry.level]} ${entry.message}`
      return entry.detail ? `${head}\n${entry.detail}` : head
    })
    .join("\n")
}

// ───────── Tô màu JSON ─────────

export type JsonTokenKind = "key" | "string" | "number" | "literal" | "punct" | "space"
export type JsonToken = { kind: JsonTokenKind; text: string }

const JSON_TOKEN =
  /("(?:\\.|[^"\\])*")(\s*:)?|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|\b(true|false|null)\b|([{}[\],:])|(\s+)|([\s\S])/g

/** Tách văn bản JSON đã `stringify` thành các đoạn để tô màu. Ghép lại các `text` luôn ra đúng văn bản gốc. */
export function tokenizeJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = []
  for (const match of text.matchAll(JSON_TOKEN)) {
    const [, str, colon, num, literal, punct, space, other] = match
    if (str !== undefined) {
      if (colon !== undefined) {
        tokens.push({ kind: "key", text: str }, { kind: "punct", text: colon })
      } else {
        tokens.push({ kind: "string", text: str })
      }
    } else if (num !== undefined) tokens.push({ kind: "number", text: num })
    else if (literal !== undefined) tokens.push({ kind: "literal", text: literal })
    else if (punct !== undefined) tokens.push({ kind: "punct", text: punct })
    else if (space !== undefined) tokens.push({ kind: "space", text: space })
    else if (other !== undefined) tokens.push({ kind: "punct", text: other })
  }
  return tokens
}

// ───────── Kho ─────────

type LogState = {
  entries: LogEntry[]
  add: (level: LogLevel, message: string, detail?: unknown, source?: string) => void
  clear: () => void
}

let nextId = 1

export const useLogs = create<LogState>()((set) => ({
  entries: [],
  add: (level, message, detail, source) => {
    const entry: LogEntry = { id: nextId++, time: Date.now(), level, message }
    const text = stringifyDetail(detail)
    if (text !== undefined) entry.detail = text
    if (source !== undefined) entry.source = source
    set((s) => ({ entries: appendLog(s.entries, entry) }))
  },
  clear: () => set({ entries: [] }),
}))

/** Dùng được ngoài component (store, handler…). */
export const log = {
  info: (message: string, detail?: unknown, source?: string) =>
    useLogs.getState().add("info", message, detail, source),
  warn: (message: string, detail?: unknown, source?: string) =>
    useLogs.getState().add("warn", message, detail, source),
  error: (message: string, detail?: unknown, source?: string) =>
    useLogs.getState().add("error", message, detail, source),
}
