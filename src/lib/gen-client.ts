// Phần dùng chung của các client sinh ảnh/video (kling.ts, gemini.ts): lỗi, phụ thuộc môi trường để kiểm thử, gửi yêu cầu, tải kết quả.
// Chỉ dùng API chính thức với khóa của người dùng. Không tự động hóa giao diện web của dịch vụ nào.
// Khóa chỉ đi trong header của lệnh gọi tới máy chủ của đúng nhà cung cấp; không bao giờ vào URL, thông báo lỗi hay nhật ký.

import { t } from "../i18n"
import { isRecord, type MediaKind } from "../types"
import { providerLabel, type ProviderId } from "./providers"

/** Hỏi trạng thái tác vụ không dày hơn mức này (Kling không nêu giới hạn tần suất; 5 giây là mức an toàn cho một tác vụ). */
export const POLL_MS = 5_000
/** Chờ tối đa chừng này rồi bỏ cuộc (tác vụ vẫn có thể xong ở phía nhà cung cấp). Video hay bị xếp hàng nên để rộng. */
export const MAX_WAIT_MS = 15 * 60_000
/** Số lần hỏi trạng thái hỏng liên tiếp (mạng chập chờn, 5xx, 429) chịu được trước khi bỏ cuộc. */
export const MAX_POLL_FAILURES = 3
/** Kết quả lớn hơn mức này không nạp vào bộ nhớ / kho lưu của extension. */
export const MAX_RESULT_BYTES = 200 * 1024 * 1024

export class GenError extends Error {
  /** Lỗi tạm thời (mạng chập chờn, 5xx, 429): lúc đang hỏi trạng thái thì hỏi lại thay vì bỏ cuộc. */
  readonly transient: boolean

  constructor(message: string, transient = false) {
    super(message)
    this.name = "GenError"
    this.transient = transient
  }
}

/**
 * Người dùng bấm Dừng. KHÔNG phải lỗi: chỉ là ta thôi không chờ nữa. Nhà cung cấp không có lệnh hủy nào được dùng ở đây, nên nếu yêu cầu đã tới họ
 * (`submitted`) thì tác vụ có thể vẫn chạy ở phía họ và vẫn tính phí; `taskId` (nếu đã có) để người dùng tra lại bên họ.
 */
export class CancelledError extends Error {
  readonly provider: ProviderId | undefined
  readonly taskId: string | undefined
  /** Yêu cầu tạo đã được gửi đi (có thể đã tới nhà cung cấp) trước khi dừng. */
  readonly submitted: boolean

  constructor(info: { provider?: ProviderId; taskId?: string; submitted?: boolean } = {}) {
    super("cancelled")
    this.name = "CancelledError"
    this.provider = info.provider
    this.taskId = info.taskId
    this.submitted = info.submitted ?? false
  }
}

export function isCancelled(error: unknown): error is CancelledError {
  return error instanceof CancelledError
}

/** Đã bấm Dừng thì ném `CancelledError` ngay (gọi ở các điểm an toàn giữa hai bước). */
export function throwIfCancelled(signal: AbortSignal | undefined): void {
  if (signal?.aborted) throw new CancelledError()
}

/** `init` kèm `signal` (nếu có): không đặt khóa `signal` khi không có, vì `exactOptionalPropertyTypes` không cho `undefined`. */
export function withSignal(init: RequestInit, signal: AbortSignal | undefined): RequestInit {
  return signal ? { ...init, signal } : init
}

/** Phần phụ thuộc môi trường, tách ra để kiểm thử bằng fetch giả và đồng hồ giả. `sleep` bị đánh thức sớm (ném `CancelledError`) khi `signal` báo dừng. */
export type GenDeps = {
  fetch: (url: string, init?: RequestInit) => Promise<Response>
  sleep: (ms: number, signal?: AbortSignal) => Promise<void>
  now: () => number
}

export const defaultDeps: GenDeps = {
  fetch: (url, init) => fetch(url, init),
  sleep: (ms, signal) =>
    new Promise((resolve, reject) => {
      if (signal?.aborted) {
        reject(new CancelledError())
        return
      }
      const onAbort = () => {
        clearTimeout(timer)
        reject(new CancelledError())
      }
      const timer = setTimeout(() => {
        signal?.removeEventListener("abort", onAbort)
        resolve()
      }, ms)
      signal?.addEventListener("abort", onAbort, { once: true })
    }),
  now: () => Date.now(),
}

export type GenHooks = {
  /** Báo tiến độ (vd. "Đang sinh") cho nhật ký của node. `detail` là dữ liệu kèm theo, nếu có. */
  onProgress?: (message: string, detail?: unknown) => void
  /** Báo dừng: các lệnh gọi mạng và đoạn chờ giữa các lần hỏi trạng thái dừng ngay, và lượt sinh ném `CancelledError`. */
  signal?: AbortSignal
}

export type GenResult = { dataUrl: string }

/** Xóa mọi chỗ lộ khóa khỏi một chuỗi sắp hiển thị (phòng khi máy chủ phản chiếu lại header). */
export function redact(text: string, apiKey: string): string {
  return apiKey.length >= 8 ? text.split(apiKey).join("***") : text
}

export function clip(text: string, max = 300): string {
  const flat = text.replace(/\s+/g, " ").trim()
  return flat.length > max ? `${flat.slice(0, max)}…` : flat
}

/** Lấy câu lỗi người đọc được từ thân phản hồi lỗi (JSON `{message}` / `{error: "…"}` / `{error: {message}}` hoặc văn bản thô). */
export function detailOf(body: string): string {
  try {
    const json: unknown = JSON.parse(body)
    if (isRecord(json)) {
      const nested = json.error
      if (isRecord(nested) && typeof nested.message === "string" && nested.message) return nested.message
      for (const field of ["message", "error", "detail"]) {
        const value = json[field]
        if (typeof value === "string" && value) return value
      }
    }
  } catch {
    // Không phải JSON: dùng nguyên văn bên dưới.
  }
  return body
}

/** Lỗi HTTP chung (khi nhà cung cấp không có mã lỗi riêng trong thân). */
export function httpError(provider: ProviderId, status: number, body: string, apiKey: string): GenError {
  const name = providerLabel(provider)
  const detail = clip(redact(detailOf(body), apiKey))
  const transient = status >= 500 || status === 429
  if (status === 401 || status === 403) return new GenError(t("gen.http.auth", { provider: name, status }))
  if (status === 429) return new GenError(t("gen.http.rateLimit", { provider: name, detail }), transient)
  if (status === 400) return new GenError(t("gen.http.badRequest", { provider: name, detail }))
  return new GenError(t("gen.http.unexpected", { provider: name, status, detail }), transient)
}

export async function send(
  deps: GenDeps,
  provider: ProviderId,
  url: string,
  init: RequestInit,
  apiKey: string
): Promise<Response> {
  try {
    return await deps.fetch(url, init)
  } catch (error) {
    // Bấm Dừng làm fetch ném AbortError: không phải lỗi mạng, không được hiện như lỗi.
    if (init.signal?.aborted) throw new CancelledError()
    // fetch chỉ ném khi không tới được máy chủ (mất mạng, thiếu quyền host sau khi cập nhật extension, bị chặn).
    const cause = error instanceof Error ? error.message : String(error)
    throw new GenError(
      t("gen.network", { provider: providerLabel(provider), error: clip(redact(cause, apiKey)) }),
      true
    )
  }
}

// ── Nhận dạng loại file qua vài byte đầu: CDN có thể trả `binary/octet-stream` thay vì đúng MIME.
export function sniffMime(bytes: Uint8Array): string | undefined {
  const at = (i: number) => bytes[i] ?? -1
  const ascii = (from: number, text: string) =>
    [...text].every((ch, i) => at(from + i) === ch.charCodeAt(0))
  if (at(0) === 0x89 && ascii(1, "PNG")) return "image/png"
  if (at(0) === 0xff && at(1) === 0xd8 && at(2) === 0xff) return "image/jpeg"
  if (ascii(0, "RIFF") && ascii(8, "WEBP")) return "image/webp"
  if (ascii(0, "GIF8")) return "image/gif"
  if (ascii(4, "ftyp")) return ascii(8, "qt") ? "video/quicktime" : "video/mp4"
  if (at(0) === 0x1a && at(1) === 0x45 && at(2) === 0xdf && at(3) === 0xa3) return "video/webm"
  return undefined
}

export function bytesToDataUrl(bytes: Uint8Array, mime: string): string {
  // Nối theo từng đoạn: String.fromCharCode(...mảng lớn) làm tràn ngăn xếp.
  const CHUNK = 0x8000
  let binary = ""
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK))
  }
  return `data:${mime};base64,${btoa(binary)}`
}

/** Tải kết quả (URL do nhà cung cấp trả về, KHÔNG gửi khóa kèm) và đổi sang data URL đúng loại `kind`. */
export async function download(
  deps: GenDeps,
  provider: ProviderId,
  url: string,
  kind: MediaKind,
  apiKey: string,
  signal?: AbortSignal
): Promise<string> {
  const host = hostOf(url)
  let response: Response
  try {
    response = await deps.fetch(url, withSignal({ credentials: "omit", referrerPolicy: "no-referrer" }, signal))
  } catch (error) {
    if (signal?.aborted) throw new CancelledError()
    const cause = error instanceof Error ? error.message : String(error)
    throw new GenError(t("gen.downloadBlocked", { host, error: clip(redact(cause, apiKey)) }))
  }
  if (!response.ok) throw new GenError(t("gen.downloadFailed", { host, status: response.status }))

  const declared = Number(response.headers.get("content-length"))
  if (Number.isFinite(declared) && declared > MAX_RESULT_BYTES) throw new GenError(t("gen.tooLarge"))
  let bytes: Uint8Array
  try {
    bytes = new Uint8Array(await response.arrayBuffer())
  } catch (error) {
    if (signal?.aborted) throw new CancelledError()
    throw error
  }
  if (bytes.byteLength > MAX_RESULT_BYTES) throw new GenError(t("gen.tooLarge"))
  return toDataUrl(bytes, (response.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "", kind)
}

/** Byte → data URL đúng loại `kind`: tin MIME khai báo nếu đúng loại, không thì nhận dạng qua byte đầu. */
export function toDataUrl(bytes: Uint8Array, declaredMime: string, kind: MediaKind): string {
  const mime = declaredMime.startsWith(`${kind}/`) ? declaredMime : sniffMime(bytes)
  if (!mime || !mime.startsWith(`${kind}/`)) throw new GenError(t("engine.badResult"))
  return bytesToDataUrl(bytes, mime)
}

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return "?"
  }
}
