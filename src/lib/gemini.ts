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
//  - Ảnh tham chiếu: `input` thành mảng khối phẳng `[{type:"image", data (base64 TRẦN), mime_type}, …, {type:"text", text}]` (ảnh trước, lời nhắc sau, đúng thứ tự
//    các ví dụ ảnh nhiều đầu vào của Nano Banana và của Omni). Chỉ có lời nhắc thì `input` vẫn là chuỗi như trước. Gemini KHÔNG có cú pháp `@tên`: tài liệu dặn
//    mô tả vai trò từng ảnh bằng lời theo vị trí ("ảnh đầu tiên", "ảnh thứ hai"), nên thứ tự gửi = thứ tự nối dây. Lời nhắc của người dùng giữ nguyên, không tự sửa.
//    Tối đa: Nano Banana 14 ảnh (Pro: 6 vật thể + 5 nhân vật + 3 phong cách; còn lại: 10 vật thể + 4 nhân vật), Omni 6 ảnh.
//  - Video tham chiếu (CHỈ Omni, chỉ khi tạo video mới): khối `{type:"video", data (base64 TRẦN), mime_type}` đặt giữa các khối ảnh và khối chữ (mọi ví dụ của tài liệu đều để media
//    trước, chữ sau). Tài liệu KHÔNG có ví dụ nào về video tham chiếu khi tạo video mới (chỉ có sửa / kéo dài video), và nói rõ video kèm lời nhắc có thể bị hiểu là sửa / kéo dài,
//    nên khi có video tham chiếu thì đặt `generation_config.video_config.task = "reference_to_video"` (giá trị tài liệu liệt kê, mô tả là "tạo video từ media tham chiếu").
//    Tài liệu khuyên thử không đặt `task` trước; ở đây đặt vì không thể thử thật mà không tốn tiền, và hiểu nhầm thành "sửa video" còn tệ hơn. Ảnh đơn thuần không đặt `task`.
//    Video tối đa 3 giây mỗi cái, 3 video nếu video đầu ra 3–10 giây (1 video nếu 11–15 giây): kiểm trước ở gen-models.ts / ref-clips.ts.
//  - Khóa chỉ đi trong header của lệnh gọi tới generativelanguage.googleapis.com; không bao giờ vào URL, thông báo lỗi hay nhật ký.

import { t } from "../i18n"
import { isRecord, type MediaKind } from "../types"
import {
  CancelledError,
  GenError,
  MAX_POLL_FAILURES,
  MAX_RESULT_BYTES,
  MAX_WAIT_MS,
  POLL_MS,
  clip,
  defaultDeps,
  httpError,
  isCancelled,
  redact,
  send,
  throwIfCancelled,
  withSignal,
  type GenDeps,
  type GenHooks,
  type GenResult,
} from "./gen-client"
import type { GenRequest } from "./gen-models"
import { providerLabel } from "./providers"

export const GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta"
/** Chế độ tạo khi có video tham chiếu (`generation_config.video_config.task`); xem chú thích đầu file. */
export const GEMINI_VIDEO_REF_TASK = "reference_to_video"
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
  const payload: Record<string, unknown> = { model: spec.id, input: geminiInput(request), response_format: format }
  if (kind === "video" && request.refClips.length > 0) {
    payload.generation_config = { video_config: { task: GEMINI_VIDEO_REF_TASK } }
  }
  return payload
}

/** `input` của lệnh tạo: chuỗi lời nhắc, hoặc (có tham chiếu) mảng khối ảnh, rồi khối video, rồi khối chữ. Dữ liệu ảnh / video chỉ nằm trong thân yêu cầu, không ở đâu khác. */
function geminiInput(request: GenRequest): string | Record<string, unknown>[] {
  const prompt = String(request.body.promptText)
  if (request.refs.length === 0 && request.refClips.length === 0) return prompt
  return [
    ...request.refs.map((ref) => ({ type: "image", data: ref.base64, mime_type: ref.mime })),
    ...request.refClips.map((clip) => ({ type: "video", data: clip.base64, mime_type: clip.mime })),
    { type: "text", text: prompt },
  ]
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

/**
 * Chạy trọn một lượt: gửi yêu cầu → (hỏi lại nếu chưa xong) → đọc media trong phản hồi. Ném `GenError` đã dịch, không bao giờ chứa khóa.
 * Bấm Dừng (`hooks.signal`) thì ném `CancelledError`: yêu cầu đã gửi đi có thể vẫn được Gemini xử lý và tính phí.
 */
export async function geminiGenerate(
  request: GenRequest,
  kind: MediaKind,
  apiKey: string,
  hooks: GenHooks = {},
  deps: GenDeps = defaultDeps
): Promise<GenResult> {
  const state = { taskId: "", submitted: false }
  try {
    return await runInteraction(request, kind, apiKey, hooks, deps, state)
  } catch (error) {
    // Đã bấm Dừng thì mọi lỗi sinh ra lúc đó (kể cả đọc thân phản hồi bị ngắt giữa chừng) đều là hệ quả của việc dừng, không phải lỗi thật.
    if (!isCancelled(error) && hooks.signal?.aborted !== true) throw error
    throw new CancelledError({ provider: PROVIDER, ...(state.taskId ? { taskId: state.taskId } : {}), submitted: state.submitted })
  }
}

async function runInteraction(
  request: GenRequest,
  kind: MediaKind,
  apiKey: string,
  hooks: GenHooks,
  deps: GenDeps,
  state: { taskId: string; submitted: boolean }
): Promise<GenResult> {
  const report = hooks.onProgress ?? (() => undefined)
  const { signal } = hooks
  report(t("gen.sent", { provider: NAME, model: request.spec.label }), { model: request.spec.id })

  throwIfCancelled(signal)
  state.submitted = true // từ lúc gọi fetch, yêu cầu có thể đã tới Gemini dù ta dừng ngay sau đó
  const created = await send(
    deps,
    PROVIDER,
    `${GEMINI_BASE}/interactions`,
    withSignal({ method: "POST", headers: headers(apiKey, kind), body: JSON.stringify(geminiCreate(request, kind)) }, signal),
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
    state.taskId = id
    throwIfCancelled(signal)
    if (deps.now() - started > MAX_WAIT_MS) {
      throw new GenError(t("gen.timeout", { minutes: Math.round(MAX_WAIT_MS / 60_000), id, provider: NAME }))
    }
    if (!waiting) {
      waiting = true
      report(t("gen.status.running"))
    }
    await deps.sleep(POLL_MS, signal)
    try {
      const polled = await send(
        deps,
        PROVIDER,
        `${GEMINI_BASE}/interactions/${encodeURIComponent(id)}`,
        withSignal({ headers: headers(apiKey, kind) }, signal),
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
