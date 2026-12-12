// Client Kling AI (https://kling.ai/document-api, đọc 2026-12-11): tạo tác vụ sinh ảnh/video, hỏi trạng thái cho tới khi xong, tải kết quả về dưới dạng data URL.
//
// Điểm cần nhớ (đều theo tài liệu Kling, kiểu thiết kế hiện hành "API Key"):
//  - Máy chủ: https://api-singapore.klingai.com (dành cho máy chủ ngoài Trung Quốc). Xác thực: `Authorization: Bearer <API key>`.
//  - Model nằm trong ĐƯỜNG DẪN (`/text-to-video/kling-4.0`, `/image-generation/kling-4.0`), không có trường `model_name`.
//  - Mọi phản hồi là `{ code, message, request_id, data }`; `code` khác 0 là lỗi (bảng mã lỗi trong tài liệu). Tạo xong chỉ trả `data.id`.
//  - Kết quả lấy bằng `GET /tasks?task_ids=<id>`: `data[0].status` ∈ submitted | processing | succeeded | failed, URL ở `data[0].outputs[].url`
//    (loại `video` hoặc `image`, có chống hotlink, giữ 30 ngày nên phải tải về lưu ngay). Lệnh hỏi trạng thái không tốn lượt chạy đồng thời.
//  - Ảnh tham chiếu (`refer_image`, đọc 2026-12-12): video đi qua `POST /omni-video/<model>` (KHÔNG phải /text-to-video) với mảng `contents`
//    [{type:"prompt",text}, {type:"refer_image",url:<base64 trần>,id:"image_1"}…] + `settings` như text-to-video; ảnh đi cùng `/image-generation/<model>`
//    (mảng `contents` có sẵn). Tạo tác vụ và hỏi trạng thái dùng chung `data.id` và `GET /tasks`, nên phần sau không đổi. Không có ảnh thì vẫn đi
//    đường text-to-video như trước.
//  - Video tham chiếu (`feature_video`, đọc 2026-12-12): cũng đi qua `/omni-video/<model>`, chỉ nhận URL công khai (`url`, không có Base64) kèm `id`
//    (`video_1`…, lời nhắc gọi bằng `@video_1`); đặt SAU các ảnh trong `contents`. Có video đầu vào thì Kling tính phí theo tổng thời lượng vào + ra.
//  - Khóa chỉ đi trong header `Authorization` của các lệnh gọi tới máy chủ Kling; không bao giờ vào URL, thông báo lỗi hay nhật ký.
//    Ảnh tham chiếu (base64) cũng chỉ đi trong thân lệnh tạo tác vụ, không vào nhật ký.

import { t } from "../i18n"
import { isRecord, type MediaKind } from "../types"
import {
  CancelledError,
  GenError,
  MAX_POLL_FAILURES,
  MAX_WAIT_MS,
  POLL_MS,
  clip,
  defaultDeps,
  detailOf,
  download,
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

export const KLING_BASE = "https://api-singapore.klingai.com"
const PROVIDER = "kling" as const
const NAME = providerLabel(PROVIDER)

function authHeaders(apiKey: string): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" }
}

/** Đường dẫn và thân JSON của lệnh tạo tác vụ, đổi từ yêu cầu trung lập sang schema của Kling. */
export function klingCreate(request: GenRequest, kind: MediaKind): { path: string; body: Record<string, unknown> } {
  const { spec, body, refs, refVideos } = request
  const settings: Record<string, unknown> = { aspect_ratio: body.ratio }
  if (typeof body.resolution === "string") settings.resolution = body.resolution
  const contents = [
    { type: "prompt", text: body.promptText },
    ...refs.map((ref) => ({ type: "refer_image", url: ref.base64, id: ref.id })),
    ...refVideos.map((video) => ({ type: "feature_video", url: video.url, id: video.id })),
  ]
  if (kind === "video") {
    if (typeof body.duration === "number") settings.duration = body.duration
    if (refs.length > 0 || refVideos.length > 0) return { path: `/omni-video/${spec.id}`, body: { contents, settings } }
    return { path: `/text-to-video/${spec.id}`, body: { prompt: body.promptText, settings } }
  }
  return { path: `/image-generation/${spec.id}`, body: { contents, settings } }
}

/** Mã lỗi của Kling (bảng "Error codes" trong tài liệu) → thông báo đã dịch. Mã lạ vẫn hiện nguyên mã và lời máy chủ nêu. */
export function klingCodeError(code: number, message: string, status: number, apiKey: string): GenError {
  const detail = clip(redact(message, apiKey))
  if (code >= 1000 && code <= 1004) return new GenError(t("kling.err.auth", { code }))
  if (code >= 1100 && code <= 1102) return new GenError(t("kling.err.account", { code, detail }))
  if (code === 1103) return new GenError(t("kling.err.forbidden", { code, detail }))
  if (code === 1200 || code === 1201) return new GenError(t("gen.http.badRequest", { provider: NAME, detail }))
  if (code === 1300 || code === 1301) return new GenError(t("kling.err.policy", { code }))
  if (code === 1302 || code === 1303) return new GenError(t("kling.err.limit", { code, detail }), true)
  if (code === 1304 || code === 1305) return new GenError(t("kling.err.ip", { code }))
  if (code === 5000 || code === 5001 || code === 5002) return new GenError(t("kling.err.server", { code, detail }), true)
  return new GenError(t("gen.http.unexpected", { provider: NAME, status: `${status}/${code}`, detail }), status >= 500)
}

/** Đọc phản hồi của Kling: HTTP lỗi hoặc `code` ≠ 0 thì ném lỗi đã dịch; không thì trả `data`. */
async function readEnvelope(response: Response, apiKey: string): Promise<unknown> {
  const text = await response.text().catch(() => "")
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch {
    json = undefined
  }
  if (isRecord(json) && typeof json.code === "number") {
    if (json.code !== 0) {
      throw klingCodeError(json.code, typeof json.message === "string" ? json.message : detailOf(text), response.status, apiKey)
    }
    return json.data
  }
  if (!response.ok) throw httpError(PROVIDER, response.status, text, apiKey)
  throw new GenError(t("gen.badResponse", { provider: NAME }))
}

type Task = { id: string | undefined; status: string; message: string | undefined; outputs: { type: string; url: string }[] }

function parseTask(data: unknown, taskId: string): Task {
  const list = Array.isArray(data) ? data : []
  const item = list.find((entry) => isRecord(entry) && entry.id === taskId) ?? list[0]
  if (!isRecord(item) || typeof item.status !== "string") throw new GenError(t("gen.badResponse", { provider: NAME }))
  const outputs = Array.isArray(item.outputs)
    ? item.outputs.flatMap((output): { type: string; url: string }[] =>
        isRecord(output) && typeof output.type === "string" && typeof output.url === "string" && output.url
          ? [{ type: output.type, url: output.url }]
          : []
      )
    : []
  return {
    id: typeof item.id === "string" ? item.id : undefined,
    status: item.status,
    message: typeof item.message === "string" && item.message ? item.message : undefined,
    outputs,
  }
}

/**
 * Chạy trọn một lượt: tạo tác vụ → chờ xong → tải kết quả. Ném `GenError` với thông báo đã dịch, không bao giờ chứa khóa.
 * Bấm Dừng (`hooks.signal`) thì ném `CancelledError` kèm mã tác vụ nếu đã có: Kling KHÔNG bị báo hủy (không dùng lệnh hủy nào), nên tác vụ có thể vẫn chạy ở phía họ.
 */
export async function klingGenerate(
  request: GenRequest,
  kind: MediaKind,
  apiKey: string,
  hooks: GenHooks = {},
  deps: GenDeps = defaultDeps
): Promise<GenResult> {
  const state = { taskId: "", submitted: false }
  try {
    return await runTask(request, kind, apiKey, hooks, deps, state)
  } catch (error) {
    // Đã bấm Dừng thì mọi lỗi sinh ra lúc đó (kể cả đọc thân phản hồi bị ngắt giữa chừng) đều là hệ quả của việc dừng, không phải lỗi thật.
    if (!isCancelled(error) && hooks.signal?.aborted !== true) throw error
    throw new CancelledError({ provider: PROVIDER, ...(state.taskId ? { taskId: state.taskId } : {}), submitted: state.submitted })
  }
}

async function runTask(
  request: GenRequest,
  kind: MediaKind,
  apiKey: string,
  hooks: GenHooks,
  deps: GenDeps,
  state: { taskId: string; submitted: boolean }
): Promise<GenResult> {
  const report = hooks.onProgress ?? (() => undefined)
  const { signal } = hooks
  const { path, body } = klingCreate(request, kind)

  throwIfCancelled(signal)
  state.submitted = true // từ lúc gọi fetch, yêu cầu có thể đã tới Kling dù ta dừng ngay sau đó
  const created = await send(
    deps,
    PROVIDER,
    `${KLING_BASE}${path}`,
    withSignal({ method: "POST", headers: authHeaders(apiKey), body: JSON.stringify(body) }, signal),
    apiKey
  )
  const createdData = await readEnvelope(created, apiKey)
  const taskId = isRecord(createdData) && typeof createdData.id === "string" ? createdData.id : ""
  if (!taskId) throw new GenError(t("gen.badResponse", { provider: NAME }))
  state.taskId = taskId
  report(t("gen.sent", { provider: NAME, model: request.spec.label }), { taskId, model: request.spec.id })

  const started = deps.now()
  let lastLine = ""
  let failures = 0
  for (;;) {
    throwIfCancelled(signal)
    if (deps.now() - started > MAX_WAIT_MS) {
      throw new GenError(
        t("gen.timeout", { minutes: Math.round(MAX_WAIT_MS / 60_000), id: taskId, provider: NAME })
      )
    }
    await deps.sleep(POLL_MS, signal)

    let task: Task
    try {
      const polled = await send(
        deps,
        PROVIDER,
        `${KLING_BASE}/tasks?task_ids=${encodeURIComponent(taskId)}`,
        withSignal({ headers: authHeaders(apiKey) }, signal),
        apiKey
      )
      task = parseTask(await readEnvelope(polled, apiKey), taskId)
    } catch (error) {
      failures += 1
      if (error instanceof GenError && error.transient && failures <= MAX_POLL_FAILURES) continue
      throw error
    }
    failures = 0

    if (task.status === "succeeded") {
      const output = task.outputs.find((o) => o.type === kind)
      if (!output) throw new GenError(t("gen.badResponse", { provider: NAME }))
      report(t("gen.downloading"))
      return { dataUrl: await download(deps, PROVIDER, output.url, kind, apiKey, signal) }
    }
    if (task.status === "failed") {
      throw new GenError(t("kling.fail", { detail: task.message ? clip(redact(task.message, apiKey)) : "-" }))
    }

    const line = t(task.status === "processing" ? "gen.status.running" : "gen.status.pending")
    if (line !== lastLine) {
      lastLine = line
      report(line)
    }
  }
}
