// Video tham chiếu gửi TRỰC TIẾP cho Gemini Omni (nhúng base64 trong thân yêu cầu), khác Kling (chỉ nhận URL, hãng tự tải).
//
// Theo tài liệu Gemini Omni (https://aistudio.google.com/docs/omni, đọc 2026-12-12): video tham chiếu chỉ dùng khi tạo video MỚI, mỗi video tối đa 3 giây,
// tối đa 3 video nếu video đầu ra dài 3–10 giây và 1 video nếu 11–15 giây, tiếng trong video bị bỏ qua, không dùng URL YouTube. Video gửi bằng Files API hoặc
// base64 (`{type:"video", mime_type, data}`); tài liệu KHÔNG nêu rằng URL https công khai được nhận, nên extension tải video về rồi nhúng, không gửi URL.
// Tài liệu không nêu dung lượng tối đa của video nhúng (trang khác nêu 20MB cho cả yêu cầu): dùng chung mức 15MB của ảnh (`maxRefBytes`).
//
// Nguồn video: URL công khai (tải về bằng fetch, cần quyền truy cập tên miền: xem host-access.ts) hoặc file đã có trong dự án (data URL, không cần mạng).
// Mọi thứ đều được kiểm TRƯỚC khi gọi API tính phí: định dạng, dung lượng, thời lượng (đo bằng chính trình duyệt).
// URL có thể mang chữ ký nên lỗi và nhật ký chỉ nêu `host/đường/dẫn`; dữ liệu video không bao giờ vào nhật ký.
// Phần thuần (nhận dạng định dạng, kiểm giới hạn) tách riêng để test được; phần tải / đo / mã hóa nhận qua `ClipDeps` (bản thật dùng fetch, <video>, FileReader).

import type { RefClipMime } from "../types"
import { CancelledError } from "./gen-client"
import { base64Bytes, base64ToBlob, splitDataUrl } from "./ref-images"
import { videoUrlLabel } from "./ref-videos"

export type ClipSource = { kind: "url"; url: string } | { kind: "data"; dataUrl: string }
export type ClipLimits = { maxSeconds: number; maxBytes: number }
export type PreparedClip = { base64: string; mime: RefClipMime; seconds: number; bytes: number }

/** Tên MIME theo danh sách của Gemini API (video/mov chứ không phải video/quicktime). Trình duyệt báo `video/quicktime` cho file .mov. */
const MIME_ALIASES: Record<string, RefClipMime> = {
  "video/mp4": "video/mp4",
  "video/webm": "video/webm",
  "video/quicktime": "video/mov",
  "video/mov": "video/mov",
  "video/mpeg": "video/mpeg",
  "video/mpg": "video/mpg",
  "video/x-msvideo": "video/avi",
  "video/avi": "video/avi",
  "video/x-flv": "video/x-flv",
  "video/x-ms-wmv": "video/wmv",
  "video/wmv": "video/wmv",
  "video/3gpp": "video/3gpp",
}
const EXTENSION_MIME: Record<string, RefClipMime> = {
  mp4: "video/mp4",
  m4v: "video/mp4",
  webm: "video/webm",
  mov: "video/mov",
  mpeg: "video/mpeg",
  mpg: "video/mpg",
  avi: "video/avi",
  flv: "video/x-flv",
  wmv: "video/wmv",
  "3gp": "video/3gpp",
  "3gpp": "video/3gpp",
}
/** Kiểu máy chủ hay trả cho file video khi không khai đúng: lúc đó nhìn đuôi file. */
const GENERIC_TYPES = new Set([
  "",
  "application/octet-stream",
  "binary/octet-stream",
  "application/x-binary",
])

/** Định dạng gửi cho Gemini: từ kiểu máy chủ / trình duyệt khai (bỏ phần `; codecs=…`), kiểu chung chung thì dựa vào đuôi đường dẫn. Không nhận ra thì null. */
export function clipMime(declared: string | null | undefined, path = ""): RefClipMime | null {
  const type = (declared ?? "").split(";")[0]?.trim().toLowerCase() ?? ""
  const known = MIME_ALIASES[type]
  if (known) return known
  if (!GENERIC_TYPES.has(type)) return null
  const ext = /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase()
  return ext ? (EXTENSION_MIME[ext] ?? null) : null
}

export type ClipFailure = "status" | "network" | "timeout" | "big" | "type" | "decode" | "long"

/** Một video không dùng được. `detail` mang số liệu để dựng câu báo lỗi (mã HTTP, thời lượng đo được, kiểu file…). */
export class RefClipError extends Error {
  constructor(
    readonly reason: ClipFailure,
    readonly detail: { status?: number; seconds?: number; bytes?: number; type?: string } = {}
  ) {
    super(`ref clip: ${reason}`)
    this.name = "RefClipError"
  }
}

/** Video vượt giới hạn không (thời lượng tính bằng giây, dung lượng bằng byte). Chặt: dài hơn mức tối đa dù chỉ một chút cũng bị chặn. null = dùng được. */
export function clipProblem(
  seconds: number,
  bytes: number,
  limits: ClipLimits
): "long" | "big" | null {
  if (bytes > limits.maxBytes) return "big"
  if (seconds > limits.maxSeconds) return "long"
  return null
}

/** Phần phụ thuộc môi trường (mạng, <video>, FileReader), tách ra để kiểm thử bằng bản giả. */
export type ClipDeps = {
  /** Tải URL về; ném `RefClipError` (status / network / timeout / big). `type` là Content-Type máy chủ khai. Bấm Dừng (`signal`) thì ném `CancelledError`. */
  download: (url: string, maxBytes: number, signal?: AbortSignal) => Promise<{ blob: Blob; type: string }>
  /** Thời lượng (giây) do trình duyệt đọc được; ném nếu không đọc được. */
  duration: (blob: Blob) => Promise<number>
  toBase64: (blob: Blob) => Promise<string>
}

const DOWNLOAD_TIMEOUT_MS = 60_000
const METADATA_TIMEOUT_MS = 15_000

async function download(url: string, maxBytes: number, signal?: AbortSignal): Promise<{ blob: Blob; type: string }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), DOWNLOAD_TIMEOUT_MS)
  // Bấm Dừng thì ngắt luôn lượt tải; phân biệt với hết giờ bằng `signal.aborted` (của người dùng) so với `controller.signal.aborted` (của cả hai).
  const onStop = () => controller.abort()
  signal?.addEventListener("abort", onStop, { once: true })
  if (signal?.aborted) controller.abort()
  try {
    let response: Response
    try {
      // Không gửi cookie / thông tin đăng nhập và không lộ trang nguồn: video do người dùng tự đưa lên chỗ họ kiểm soát.
      response = await fetch(url, {
        signal: controller.signal,
        credentials: "omit",
        referrerPolicy: "no-referrer",
        cache: "no-store",
      })
    } catch {
      if (signal?.aborted) throw new CancelledError()
      throw new RefClipError(controller.signal.aborted ? "timeout" : "network")
    }
    if (!response.ok) throw new RefClipError("status", { status: response.status })
    const type = response.headers.get("content-type") ?? ""
    const declared = Number(response.headers.get("content-length"))
    if (Number.isFinite(declared) && declared > maxBytes)
      throw new RefClipError("big", { bytes: declared })
    if (!response.body) {
      const blob = await response.blob()
      if (blob.size > maxBytes) throw new RefClipError("big", { bytes: blob.size })
      return { blob, type }
    }
    // Đọc từng khúc và dừng ngay khi vượt mức (máy chủ có thể không khai Content-Length).
    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let received = 0
    for (;;) {
      let step: ReadableStreamReadResult<Uint8Array>
      try {
        step = await reader.read()
      } catch {
        if (signal?.aborted) throw new CancelledError()
        throw new RefClipError(controller.signal.aborted ? "timeout" : "network")
      }
      if (step.done) break
      received += step.value.byteLength
      if (received > maxBytes) {
        controller.abort()
        throw new RefClipError("big", { bytes: received })
      }
      chunks.push(step.value)
    }
    return { blob: new Blob(chunks as BlobPart[], { type }), type }
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener("abort", onStop)
  }
}

/** Đọc thời lượng bằng thẻ <video> (chỉ đọc metadata, không phát). Video WebM ghi từ MediaRecorder báo thời lượng vô hạn nên phải tua tới cuối để Chrome tự tính. */
function readDuration(blob: Blob): Promise<number> {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video")
    const objectUrl = URL.createObjectURL(blob)
    let settled = false
    const finish = (settle: () => void) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      video.removeAttribute("src")
      video.load()
      URL.revokeObjectURL(objectUrl)
      settle()
    }
    const timer = setTimeout(
      () => finish(() => reject(new Error("metadata timeout"))),
      METADATA_TIMEOUT_MS
    )
    video.preload = "metadata"
    video.muted = true
    video.onerror = () => finish(() => reject(new Error("decode")))
    video.onloadedmetadata = () => {
      if (Number.isFinite(video.duration)) {
        const seconds = video.duration
        finish(() => resolve(seconds))
        return
      }
      video.ondurationchange = () => {
        if (!Number.isFinite(video.duration)) return
        const seconds = video.duration
        finish(() => resolve(seconds))
      }
      video.currentTime = Number.MAX_SAFE_INTEGER
    }
    video.src = objectUrl
  })
}

/** base64 TRẦN (không tiền tố `data:`) của blob. Đổi theo khúc để không vượt giới hạn số đối số của `String.fromCharCode`. */
async function toBase64(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const CHUNK = 0x8000
  let binary = ""
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK))
  }
  return btoa(binary)
}

export const browserClipDeps: ClipDeps = { download, duration: readDuration, toBase64 }

/**
 * Chuẩn bị MỘT video tham chiếu: lấy dữ liệu (tải URL hoặc dùng file trong dự án), nhận dạng định dạng, đo thời lượng, kiểm giới hạn, mã hóa base64.
 * Ném `RefClipError` nếu không dùng được. Mọi kiểm tra xong trước khi gọi API nên video không đạt thì chưa tốn gì.
 */
export async function prepareRefClip(
  source: ClipSource,
  limits: ClipLimits,
  deps: ClipDeps = browserClipDeps,
  signal?: AbortSignal
): Promise<PreparedClip> {
  let blob: Blob
  let mime: RefClipMime | null
  let base64: string | undefined
  if (source.kind === "url") {
    const downloaded = await deps.download(source.url, limits.maxBytes, signal)
    blob = downloaded.blob
    let path = ""
    try {
      path = new URL(source.url).pathname
    } catch {
      // URL đã được kiểm lúc thêm vào; hỏng thì chỉ mất việc đoán theo đuôi file.
    }
    mime = clipMime(downloaded.type, path)
    if (!mime) throw new RefClipError("type", { type: downloaded.type.split(";")[0]?.trim() ?? "" })
  } else {
    const parts = splitDataUrl(source.dataUrl)
    if (!parts) throw new RefClipError("decode")
    const bytes = base64Bytes(parts.base64)
    if (bytes > limits.maxBytes) throw new RefClipError("big", { bytes })
    mime = clipMime(parts.mime)
    if (!mime) throw new RefClipError("type", { type: parts.mime })
    base64 = parts.base64
    blob = base64ToBlob(parts.base64, parts.mime)
  }
  if (blob.size > limits.maxBytes) throw new RefClipError("big", { bytes: blob.size })

  let seconds: number
  try {
    seconds = await deps.duration(blob)
  } catch {
    throw new RefClipError("decode")
  }
  if (!Number.isFinite(seconds) || seconds <= 0) throw new RefClipError("decode")
  if (clipProblem(seconds, blob.size, limits) === "long")
    throw new RefClipError("long", { seconds })

  try {
    base64 ??= await deps.toBase64(blob)
  } catch {
    throw new RefClipError("decode")
  }
  return { base64, mime, seconds, bytes: blob.size }
}

/** Tên video để hiện: URL thì `host/đường/dẫn` (không query), file thì tên file; không có gì thì `fallback`. */
export function clipLabel(item: { url?: string; name: string }, fallback: string): string {
  if (item.url !== undefined) return videoUrlLabel(item.url) || fallback
  return item.name || fallback
}

/** Dung lượng để đọc: dưới 1MB thì ghi bằng KB (video 3 giây thường nhỏ, "0.0MB" thì vô nghĩa). */
function formatSize(bytes: number): string {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))}KB` : `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

/** `1 (host/đường/dẫn · 2.4 giây · 1.2MB), 2 (…)` cho nhật ký: số thứ tự theo thứ tự nối (Gemini không có cú pháp `@tên`). `formatSeconds` dựng chữ "2.4 giây" đã dịch. */
export function describeClips(
  clips: readonly { label: string; seconds: number; bytes: number }[],
  formatSeconds: (seconds: number) => string
): string {
  return clips.map((clip, i) => `${i + 1} (${clip.label} · ${formatSeconds(clip.seconds)} · ${formatSize(clip.bytes)})`).join(", ")
}
