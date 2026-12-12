// Chỗ duy nhất gọi API thật, và là nơi duy nhất đọc khóa ra khỏi storage.
// Sinh ảnh/video gọi thẳng API của hãng sở hữu model (Kling AI, Google Gemini; xem kling.ts, gemini.ts, gen-models.ts). Mỗi hãng một khóa riêng.

import type { RunRequest } from "../graph/run-plan"
import { t } from "../i18n"
import { buildGenRequest, describeGenRequest, type GenConfig } from "./gen-models"
import { throwIfCancelled, type GenHooks, type GenResult } from "./gen-client"
import { geminiGenerate } from "./gemini"
import { klingGenerate } from "./kling"
import { providerLabel } from "./providers"
import { readApiKey } from "./storage"

/**
 * Sinh ảnh/video cho MỘT node Tạo ảnh/video (do Agent gọi). Trả về data URL đúng loại `request.mode`.
 * `config` = cài đặt của máy + thiết lập sinh của dự án đang mở (người gọi ghép sẵn).
 * Kiểm tra lời nhắc / tỷ lệ trước khi gọi mạng, nên đầu vào sai không tốn credit.
 */
export async function callGenerate(
  request: RunRequest,
  config: GenConfig,
  hooks: GenHooks = {}
): Promise<string> {
  // Dựng yêu cầu trước (đầu vào sai thì báo ngay), rồi mới đòi khóa của hãng sở hữu model đã chọn.
  const generated = buildGenRequest(
    {
      mode: request.mode,
      ratio: request.ratio,
      duration: request.duration,
      prompt: request.prompt,
      ...(request.refs ? { refs: request.refs } : {}),
      ...(request.refVideos ? { refVideos: request.refVideos } : {}),
      ...(request.refClips ? { refClips: request.refClips } : {}),
    },
    config
  )
  const provider = generated.spec.provider
  const apiKey = await readApiKey(provider)
  if (!apiKey) throw new Error(t("engine.needKey", { provider: providerLabel(provider) }))
  throwIfCancelled(hooks.signal) // đọc khóa là bước chờ cuối trước khi tốn phí: dừng được ở đây thì chưa gửi gì
  // Ghi rõ thông số thật sự gửi đi (và chỗ nào bị chỉnh cho hợp model) trước khi tốn credit.
  const report = hooks.onProgress
  if (report) {
    for (const note of generated.adjusted) report(note)
    const { promptText: _prompt, ...sent } = generated.body
    // Chỉ ghi TÊN các ảnh / video tham chiếu (image_1…, video_1…), không bao giờ ghi dữ liệu base64 hay URL (URL có thể mang chữ ký).
    const detail = {
      ...sent,
      ...(generated.refs.length > 0 ? { refs: generated.refs.map((ref) => ref.id) } : {}),
      ...(generated.refVideos.length > 0 ? { refVideos: generated.refVideos.map((video) => video.id) } : {}),
      ...(generated.refClips.length > 0 ? { refClips: generated.refClips.map((clip) => clip.id) } : {}),
    }
    report(t("gen.using", { params: describeGenRequest(generated) }), detail)
  }
  const generate: (...args: [typeof generated, typeof request.mode, string, GenHooks]) => Promise<GenResult> =
    provider === "kling" ? klingGenerate : geminiGenerate
  const { dataUrl } = await generate(generated, request.mode, apiKey, hooks)
  return dataUrl
}
