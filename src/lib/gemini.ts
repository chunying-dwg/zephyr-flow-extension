// Client Google Gemini API (https://aistudio.google.com/docs, đọc 2026-12-11): sinh video (Gemini Omni) và ảnh (Nano Banana) qua Interactions API.
//
// Điểm cần nhớ (theo tài liệu):
//  - Một endpoint cho cả hai: `POST https://generativelanguage.googleapis.com/v1beta/interactions`, thân `{ model, input, response_format }`.
//    Veo và Imagen đã ngừng trên Gemini API nên KHÔNG có trong danh sách model.
//  - Khóa gửi bằng header `x-goog-api-key` (tài liệu cũng cho `?key=` trên URL, nhưng đặt khóa lên URL dễ lọt vào log nên không dùng).
//  - Kết quả nằm ngay trong phản hồi: `steps[]` có bước `type: "model_output"`, `content[]` chứa khối `type: "video" | "image"` kèm `data` (base64)
//    và `mime_type`. Tài liệu chỉ nói video quá 4 MB nên dùng `delivery: "uri"`; ở đây dùng giao nhận trực tiếp (inline) nên video quá lớn có thể bị
//    từ chối: lỗi đó hiện nguyên văn lời máy chủ.
//  - Nếu phản hồi chưa `completed` (`in_progress`) thì hỏi lại `GET /v1beta/interactions/{id}` cho tới khi xong.
//  - Ảnh: tài liệu ghi kèm header `Api-Revision: 2026-05-20` trong mọi ví dụ REST của ảnh (không có trong ví dụ video), nên chỉ gửi cho ảnh.
//  - Khóa chỉ đi trong header của lệnh gọi tới generativelanguage.googleapis.com; không bao giờ vào URL, thông báo lỗi hay nhật ký.

import { t } from "../i18n"
import { isRecord, type MediaKind } from "../types"
import {
  GenError,
  MAX_POLL_FAILURES,
  MAX_RESULT_BYTES,
  MAX_WAIT_MS,
  POLL_MS,
  clip,
  defaultDeps,
  httpError,
  redact,
  send,
  type GenDeps,
  type GenHooks,
  type GenResult,
} from "./gen-client"
import type { GenRequest } from "./gen-models"
import { providerLabel } from "./providers"

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"
export const GEMINI_IMAGE_REVISION = "2026-05-20"
const PROVIDER = "gemini" as const
const NAME = providerLabel(PROVIDER)

function headers(apiKey: string, kind: MediaKind): Record<string, string> {
  const base: Record<string, string> = { "x-goog-api-key": apiKey, "Content-Type": "application/json" }
  if (kind === "image") base["Api-Revision"] = GEMINI_IMAGE_REVISION
  return base
}

/** Thân JSON của lệnh tạo, đổi từ yêu cầu trung lập sang schema Interactions của Gemini. */
export function geminiCreate(request: GenRequest, kind: MediaKind): Record<string, unknown> {
  const { spec, body } = request
  const format: Record<string, unknown> = { type: kind, aspect_ratio: body.ratio }
  if (kind === "video") {
    if (typeof body.resolution === "string") format.resolution = body.resolution
    if (typeof body.duration === "number") format.duration = `${body.duration}s`
  } else if (typeof body.resolution === "string") {
    format.image_size = body.resolution
  }
  return { model: spec.id, input: body.promptText, response_format: format }
}

type Interaction = {
  id: string | undefined
  status: string | undefined
  errors: string[]
  media: { mime: string; data: string } | undefined
}

/** Đọc một Interaction: trạng thái, lỗi (nếu có) và khối media đầu tiên đúng loại `kind` trong các bước `model_output`. */
function parseInteraction(raw: unknown, kind: MediaKind): Interaction {
  if (!isRecord(raw)) throw new GenError(t("gen.badResponse", { provider: NAME }))
  const errors = Array.isArray(raw.errors)
    ? raw.errors.flatMap((entry): string[] =>
        isRecord(entry) && typeof entry.message === "string" ? [entry.message] : []
      )
    : []
  let media: Interaction["media"]
  const steps = Array.isArray(raw.steps) ? raw.steps : []
  for (const step of steps) {
    if (!isRecord(step) || step.type !== "model_output" || !Array.isArray(step.content)) continue
    for (const block of step.content) {
      if (
        isRecord(block) &&
        block.type === kind &&
        typeof block.data === "string" &&
        block.data &&
        typeof block.mime_type === "string"
      ) {
        media = { mime: block.mime_type.toLowerCase(), data: block.data }
        break
      }
    }
    if (media) break
  }
  return {
    id: typeof raw.id === "string" ? raw.id : undefined,
    status: typeof raw.status === "string" ? raw.status : undefined,
    errors,
    media,
  }
}

function toDataUrl(media: NonNullable<Interaction["media"]>, kind: MediaKind): string {
  if (!media.mime.startsWith(`${kind}/`)) throw new GenError(t("engine.badResult"))
  // base64 → byte gấp 3/4: chặn trước khi nhét vào bộ nhớ / kho lưu.
  if (media.data.length * 0.75 > MAX_RESULT_BYTES) throw new GenError(t("gen.tooLarge"))
  return `data:${media.mime};base64,${media.data}`
}

/** Chạy trọn một lượt: gửi yêu cầu → (hỏi lại nếu chưa xong) → đọc media trong phản hồi. Ném `GenError` đã dịch, không bao giờ chứa khóa. */
export async function geminiGenerate(
  request: GenRequest,
  kind: MediaKind,
  apiKey: string,
  hooks: GenHooks = {},
  deps: GenDeps = defaultDeps
): Promise<GenResult> {
  const report = hooks.onProgress ?? (() => undefined)
  report(t("gen.sent", { provider: NAME, model: request.spec.label }), { model: request.spec.id })

  const created = await send(
    deps,
    PROVIDER,
    `${GEMINI_BASE}/interactions`,
    { method: "POST", headers: headers(apiKey, kind), body: JSON.stringify(geminiCreate(request, kind)) },
    apiKey
  )
  if (!created.ok) throw httpError(PROVIDER, created.status, await created.text().catch(() => ""), apiKey)
  let current = parseInteraction(await created.json().catch(() => undefined), kind)

  const started = deps.now()
  let failures = 0
  let waiting = false
  for (;;) {
    if (current.status === "failed" || current.status === "cancelled" || current.status === "incomplete") {
      const detail = current.errors.length > 0 ? clip(redact(current.errors.join("; "), apiKey)) : current.status
      throw new GenError(t("gemini.fail", { detail }))
    }
    if (current.media) return { dataUrl: toDataUrl(current.media, kind) }
    if (current.status === "completed") throw new GenError(t(kind === "video" ? "gen.noVideo" : "gen.noImage", { provider: NAME }))

    // Chưa xong: hỏi lại chính interaction này.
    const id = current.id
    if (!id) throw new GenError(t("gen.badResponse", { provider: NAME }))
    if (deps.now() - started > MAX_WAIT_MS) {
      throw new GenError(t("gen.timeout", { minutes: Math.round(MAX_WAIT_MS / 60_000), id, provider: NAME }))
    }
    if (!waiting) {
      waiting = true
      report(t("gen.status.running"))
    }
    await deps.sleep(POLL_MS)
    try {
      const polled = await send(
        deps,
        PROVIDER,
        `${GEMINI_BASE}/interactions/${encodeURIComponent(id)}`,
        { headers: headers(apiKey, kind) },
        apiKey
      )
      if (!polled.ok) throw httpError(PROVIDER, polled.status, await polled.text().catch(() => ""), apiKey)
      current = parseInteraction(await polled.json().catch(() => undefined), kind)
    } catch (error) {
      failures += 1
      if (error instanceof GenError && error.transient && failures <= MAX_POLL_FAILURES) continue
      throw error
    }
    failures = 0
  }
}
