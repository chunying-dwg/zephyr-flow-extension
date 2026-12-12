// Chạy node: đổi trạng thái (Đang xử lý → Hoàn thành / Có lỗi), ghi nhật ký của node, gọi nhà cung cấp.
// Mỗi node chỉ chạy một lượt tại một thời điểm; bấm Chạy lúc đang xử lý thì bỏ qua.
// Dừng (`cancelRun` / `cancelAllRuns`): mỗi lượt chạy của Agent giữ một `AbortController`; bấm Dừng thì lượt đó thôi chờ ở chỗ đang đứng (lệnh gọi mạng, đoạn
// chờ giữa hai lần hỏi trạng thái, tải video tham chiếu) và Agent về "Chưa chạy" (dừng không phải lỗi). Hãng KHÔNG được báo hủy: tác vụ đã gửi có thể vẫn chạy
// ở phía họ và vẫn tính phí, nên nhật ký nói rõ điều đó kèm mã tác vụ.
//
//   Agent          → là nơi RENDER: ghép lời nhắc từ các node Lời nhắc nối vào, rồi gọi API của hãng sở hữu model
//                    (Kling AI / Google Gemini) cho từng node Tạo ảnh/video mà nó nối tới; mỗi node nhận một kết quả riêng.
//                    Ảnh tham chiếu nối vào Agent được gửi kèm cho model nhận được (`maxRefImages`: Kling và Gemini). Video tham chiếu: Kling nhận URL công khai (hãng tự tải);
//                    Gemini Omni thì extension tự tải / đọc video (URL hoặc file trong dự án), kiểm thời lượng rồi nhúng trực tiếp (xem ref-clips.ts).
//   Tạo ảnh/video  → là nơi NHẬN kết quả: không có lượt chạy riêng (không có "Chạy" ở menu), chỉ hiện tiến trình do Agent đặt.

import { isNodeDisabled } from "../graph/disabled"
import { agentsOf, planAgentRun, runOrder, splitRefs, type AgentPlan, type AgentTargetNode } from "../graph/run-plan"
import { t } from "../i18n"
import { useWorkflow } from "../store"
import type { RefClip, RefImage, RefVideo } from "../types"
import { toast } from "../ui/toast"
import { buildGenRequest, maxRefVideosFor, mergeGen, refVideoVia, resolveProjectGen, type GenConfig, type GenModelSpec } from "./gen-models"
import { isCancelled, throwIfCancelled, type CancelledError } from "./gen-client"
import { HostAccessError, ensureHostAccess } from "./host-access"
import { recordGeneration, type HistoryInput } from "./history"
import { log } from "./logs"
import { callGenerate } from "./provider"
import { providerLabel, type ProviderId } from "./providers"
import {
  MAX_REF_BYTES,
  MIN_REF_SIDE,
  RefImageError,
  describeRefImages,
  prepareRefImage,
  refImageId,
  unmentionedRefs,
} from "./ref-images"
import { RefClipError, clipLabel, describeClips, prepareRefClip, type ClipSource } from "./ref-clips"
import { describeRefVideos, hasKlingVideoExtension, refVideoId, videoUrlLabel } from "./ref-videos"
import { isResultDataUrl } from "./result"
import { useRuns } from "./runs"
import { hasApiKey, loadGenSettings } from "./storage"
import { makeThumbnail } from "./thumbnail"

/** Lỗi do thiếu điều kiện chạy (chưa nối, chưa có khóa…): báo cho người dùng, không phải lỗi hệ thống. */
class MissingInput extends Error {}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Kết quả một lượt chạy: `skipped` = không chạy (không phải node chạy được, hoặc đang xử lý); `cancelled` = người dùng bấm Dừng. */
export type RunOutcome = "done" | "error" | "skipped" | "cancelled"

/** `reason` có khi chạy không thành công: đúng câu đã báo ở toast của node đó. */
export type RunResult = { outcome: RunOutcome; reason?: string }

/** Cài đặt của máy (model video) + thiết lập sinh của dự án đang mở (chất lượng, model ảnh). Khung và thời lượng là của từng Agent. */
async function loadGenConfig(): Promise<GenConfig> {
  const settings = await loadGenSettings()
  return mergeGen(settings, resolveProjectGen(useWorkflow.getState().defaults.gen))
}

/** Lý do một ảnh tham chiếu không dùng được, dịch sẵn để ghép vào `engine.refImageBad`. */
function refReason(error: RefImageError): string {
  if (error.reason === "big") return t("ref.big", { mb: MAX_REF_BYTES / 1024 / 1024 })
  if (error.reason === "small") return t("ref.small", { min: MIN_REF_SIDE, w: error.width, h: error.height })
  if (error.reason === "ratio") return t("ref.ratio", { w: error.width, h: error.height })
  return t("ref.decode")
}

/**
 * Chuẩn bị các ảnh tham chiếu của Agent (đổi sang JPEG/PNG) MỘT lần cho mọi node nhận. `strict` = có node Kling nhận ảnh: lúc đó kiểm giới hạn của Kling
 * (cạnh tối thiểu, tỷ lệ, dung lượng); chỉ Gemini nhận thì không kiểm các giới hạn đó (tài liệu Gemini không nêu; tổng dung lượng kiểm ở `buildGenRequest`).
 * Ảnh nào không dùng được thì dừng ngay, trước khi gọi mạng: không tốn gì. Tên `@image_n` đếm theo thứ tự dây, chỉ trong các ảnh.
 */
async function prepareRefImages(plan: AgentPlan, strict: boolean): Promise<RefImage[]> {
  const assets = useWorkflow.getState().assets
  const fallbackName = t("agent.sum.refResult")
  const prepared: RefImage[] = []
  for (const [index, item] of splitRefs(plan.refItems).images.entries()) {
    const id = refImageId(index + 1)
    const name = item.name || fallbackName
    const dataUrl = item.assetId === null ? undefined : assets[item.assetId]
    if (dataUrl === undefined || !isResultDataUrl(dataUrl, "image")) {
      throw new MissingInput(t("engine.refImageBad", { id, name, reason: t("ref.decode") }))
    }
    try {
      const image = await prepareRefImage(dataUrl, strict)
      prepared.push({ id, base64: image.base64, mime: image.mime })
    } catch (error) {
      if (error instanceof RefImageError) {
        throw new MissingInput(t("engine.refImageBad", { id, name, reason: refReason(error) }))
      }
      throw error
    }
  }
  return prepared
}

/** Lý do một video tham chiếu gửi trực tiếp không dùng được, dịch sẵn để ghép vào `engine.refClipBad`. */
function clipReason(error: RefClipError, spec: GenModelSpec, maxBytes: number): string {
  const { detail } = error
  if (error.reason === "long") {
    return t("clip.long", { seconds: (detail.seconds ?? 0).toFixed(2), max: spec.maxRefVideoSeconds ?? 0 })
  }
  if (error.reason === "big") {
    return t("clip.big", { mb: ((detail.bytes ?? 0) / 1024 / 1024).toFixed(1), max: Math.floor(maxBytes / 1024 / 1024) })
  }
  if (error.reason === "type") return t("clip.type", { type: detail.type || "?" })
  if (error.reason === "status") return t("clip.status", { status: detail.status ?? 0 })
  if (error.reason === "timeout") return t("clip.timeout")
  if (error.reason === "network") return t("clip.network")
  return t("clip.decode")
}

/**
 * Chuẩn bị các video tham chiếu cho model gửi video TRỰC TIẾP (Gemini Omni), theo thứ tự dây, MỘT lần cho mọi node nhận: kiểm số lượng (theo thời lượng
 * video đầu ra), xin quyền truy cập tên miền của các URL, rồi tải / đọc từng video, đo thời lượng và kiểm giới hạn. Video nào không dùng được thì dừng ngay,
 * trước khi gọi API tính phí: không tốn gì. Chỉ ghi `host/đường/dẫn` (URL có thể mang chữ ký), không bao giờ ghi dữ liệu video.
 */
async function prepareRefClips(
  items: readonly { assetId: string | null; url?: string; name: string }[],
  spec: GenModelSpec,
  duration: number,
  agentId: string,
  signal: AbortSignal
): Promise<{ clips: RefClip[]; labels: string[] }> {
  const max = maxRefVideosFor(spec, duration)
  if (items.length > max) {
    throw new MissingInput(t("gen.refVideosTooManyFor", { model: spec.label, max, n: items.length, duration }))
  }
  const limits = { maxSeconds: spec.maxRefVideoSeconds ?? 0, maxBytes: spec.maxRefBytes ?? 0 }
  const urls = items.flatMap((item) => (item.url === undefined ? [] : [item.url]))
  try {
    await ensureHostAccess(urls)
  } catch (error) {
    if (error instanceof HostAccessError) {
      throw new MissingInput(t("engine.refClipHostAccess", { hosts: error.hosts.join(", ") }))
    }
    throw error
  }
  throwIfCancelled(signal)
  log.info(t("engine.refClipsFetching", { n: items.length, model: spec.label }), undefined, agentId)
  const assets = useWorkflow.getState().assets
  const fallbackName = t("agent.sum.refResult")
  const clips: RefClip[] = []
  const labels: string[] = []
  for (const [index, item] of items.entries()) {
    throwIfCancelled(signal)
    const n = index + 1
    const name = clipLabel(item, fallbackName)
    let source: ClipSource
    if (item.url !== undefined) {
      source = { kind: "url", url: item.url }
    } else {
      const dataUrl = item.assetId === null ? undefined : assets[item.assetId]
      if (dataUrl === undefined || !isResultDataUrl(dataUrl, "video")) {
        throw new MissingInput(t("engine.refClipBad", { n, name, reason: t("clip.decode") }))
      }
      source = { kind: "data", dataUrl }
    }
    try {
      const clip = await prepareRefClip(source, limits, undefined, signal)
      clips.push({ id: `video_${n}`, base64: clip.base64, mime: clip.mime, seconds: clip.seconds, bytes: clip.bytes })
      labels.push(name)
    } catch (error) {
      if (error instanceof RefClipError) {
        throw new MissingInput(t("engine.refClipBad", { n, name, reason: clipReason(error, spec, limits.maxBytes) }))
      }
      throw error
    }
  }
  return { clips, labels }
}

/**
 * Render cho mọi node Tạo ảnh/video mà một Agent nối tới. Kiểm tra TẤT CẢ trước khi gọi mạng lần nào
 * (lời nhắc, model, tỷ lệ, khóa của từng hãng) để không tốn tiền cho một lượt chắc chắn thất bại sau khi lượt đầu đã chạy.
 * Gặp lỗi ở một node thì dừng, không chạy tiếp các node sau.
 */
async function renderTargets(agentId: string, label: string, signal: AbortSignal): Promise<void> {
  const { nodes, edges } = useWorkflow.getState()
  const plan = planAgentRun(nodes, edges, agentId)
  if (!plan) throw new MissingInput(t("engine.noPlan"))

  const targets: AgentTargetNode[] = plan.targets
  log.info(
    t("engine.start", { label }),
    { targets: targets.length, prompts: plan.promptNodes, refs: plan.refs },
    agentId
  )
  // Node đang tắt coi như không có: nói rõ đã bỏ qua bao nhiêu để người dùng hiểu vì sao lời nhắc / đích / tham chiếu "biến mất".
  if (plan.skipped > 0) log.info(t("engine.skippedOff", { n: plan.skipped }), undefined, agentId)
  if (targets.length === 0) throw new MissingInput(t("engine.agentNoTarget"))
  if (plan.promptNodes === 0) throw new MissingInput(t("engine.needPrompt"))
  if (!plan.prompt) throw new MissingInput(t("engine.promptEmpty"))

  const config = await loadGenConfig()
  throwIfCancelled(signal)
  const jobs = targets.map((target) => ({
    target,
    request: buildGenRequest(
      { mode: target.mode, ratio: plan.ratio, duration: plan.duration, prompt: plan.prompt },
      config
    ),
  }))
  const providers = new Set<ProviderId>(jobs.map((job) => job.request.spec.provider))
  for (const provider of providers) {
    if (!(await hasApiKey(provider))) {
      throw new MissingInput(t("engine.needKey", { provider: providerLabel(provider) }))
    }
  }

  // Ảnh tham chiếu: gửi cho model nhận được (`maxRefImages`), model khác chạy bằng lời nhắc văn bản và nói rõ trong nhật ký.
  // Video tham chiếu: model nhận URL (Kling) chỉ gửi được video có URL công khai, video tải từ máy thì không; model gửi trực tiếp (Gemini Omni) dùng được cả hai,
  // vì extension tự tải / đọc video rồi nhúng.
  const { images: refImageItems, videos: videoItems, remoteVideos, localVideos } = splitRefs(plan.refItems)
  type Job = (typeof jobs)[number]
  const viaOf = (job: Job) => refVideoVia(job.request.spec)
  const acceptsRefs = (job: Job) => (job.request.spec.maxRefImages ?? 0) > 0
  const acceptsVideos = (job: Job) => viaOf(job) !== null
  const sendsUrl = (job: Job) => viaOf(job) === "url"
  const sendsClips = (job: Job) => viaOf(job) === "inline"
  if (localVideos.length > 0 && !jobs.some(sendsClips)) {
    log.warn(t("engine.refVideosLocal", { n: localVideos.length }), undefined, agentId)
  }
  if (remoteVideos.length > 0) {
    const noVideo = new Set(jobs.filter((job) => !acceptsVideos(job)).map((job) => job.request.spec.label))
    for (const model of noVideo) {
      log.warn(t("engine.refVideosNoSupport", { model, n: remoteVideos.length }), undefined, agentId)
    }
  }
  const refVideos: RefVideo[] = remoteVideos.map((item, index) => ({ id: refVideoId(index + 1), url: item.url }))
  if (refImageItems.length > 0) {
    const noSupport = new Set(jobs.filter((job) => !acceptsRefs(job)).map((job) => job.request.spec.label))
    for (const model of noSupport) {
      log.warn(t("engine.refsNoSupport", { model, n: refImageItems.length }), undefined, agentId)
    }
  }
  const klingSends = jobs.some((job) => job.request.spec.provider === "kling" && (acceptsRefs(job) || sendsUrl(job)))
  const refImages = refImageItems.length > 0 && jobs.some(acceptsRefs) ? await prepareRefImages(plan, klingSends) : []
  // Video gửi trực tiếp: chuẩn bị (tải, đo, kiểm) trước khi gọi API tính phí; mọi node nhận video theo cách này dùng chung một bản.
  const clipJob = jobs.find(sendsClips)
  let refClips: RefClip[] = []
  let clipLabels: string[] = []
  if (clipJob && videoItems.length > 0) {
    const duration = clipJob.request.body.duration
    const prepared = await prepareRefClips(
      videoItems,
      clipJob.request.spec,
      typeof duration === "number" ? duration : plan.duration,
      agentId,
      signal
    )
    refClips = prepared.clips
    clipLabels = prepared.labels
  }
  for (const job of jobs) {
    // Kiểm số lượng / dung lượng theo từng model trước khi gọi mạng lần nào (dựng thử yêu cầu có kèm tham chiếu; model không nhận loại nào thì bỏ loại đó).
    if (!acceptsRefs(job) && !acceptsVideos(job)) continue
    buildGenRequest(
      {
        mode: job.target.mode,
        ratio: plan.ratio,
        duration: plan.duration,
        prompt: plan.prompt,
        refs: acceptsRefs(job) ? refImages : [],
        refVideos: sendsUrl(job) ? refVideos : [],
        refClips: sendsClips(job) ? refClips : [],
      },
      config
    )
  }
  const videosSent = refVideos.length > 0 && jobs.some(sendsUrl)
  if (refImages.length > 0) {
    const list = describeRefImages(refImageItems, t("agent.sum.refResult"))
    log.info(t("engine.refsSent", { n: refImages.length, list }), undefined, agentId)
  }
  if (videosSent) {
    // Chỉ hiện `host/đường/dẫn` (URL có thể mang chữ ký). Kling tính phí video đầu vào nên nhắc trước khi tốn units.
    log.info(t("engine.refVideosSent", { n: refVideos.length, list: describeRefVideos(remoteVideos) }), undefined, agentId)
    log.info(t("engine.refVideosCost"), undefined, agentId)
    for (const [index, item] of remoteVideos.entries()) {
      if (!hasKlingVideoExtension(item.url)) {
        log.warn(t("engine.refVideoExt", { id: refVideoId(index + 1), name: item.name || videoUrlLabel(item.url) }), undefined, agentId)
      }
    }
  }
  if (refClips.length > 0 && clipJob) {
    const list = describeClips(
      refClips.map((clip, index) => ({ label: clipLabels[index] ?? "", seconds: clip.seconds, bytes: clip.bytes })),
      (seconds) => t("gen.seconds", { n: seconds.toFixed(1) })
    )
    log.info(t("engine.refClipsSent", { n: refClips.length, model: clipJob.request.spec.label, list }), undefined, agentId)
    if (refClips.length > 1) log.warn(t("engine.refClipsMulti"), undefined, agentId)
  }
  // `@tên` là cú pháp của Kling: chỉ nhắc chuyện "chưa nhắc tới @tên" khi có node Kling nhận. Gemini không có cú pháp đó (nhận ảnh / video theo thứ tự nối), nói riêng.
  const sentIds = [...refImages.map((ref) => ref.id), ...(videosSent ? refVideos.map((video) => video.id) : [])]
  if (sentIds.length > 0 && klingSends) {
    const missing = unmentionedRefs(plan.prompt, sentIds)
    if (missing.length > 0) {
      log.info(t("engine.refsUnmentioned", { list: missing.map((id) => `@${id}`).join(", ") }), undefined, agentId)
    }
  }
  if (refImages.length > 0 && jobs.some((job) => job.request.spec.provider === "gemini" && acceptsRefs(job))) {
    const list = refImageItems.map((item, index) => `${index + 1} (${item.name || t("agent.sum.refResult")})`).join(", ")
    log.info(t("engine.refsGeminiOrder", { list }), undefined, agentId)
  }

  const runs = useRuns.getState()
  const free = jobs.filter((job) => runs.statuses[job.target.id] !== "running")
  const busy = jobs.length - free.length
  if (busy > 0) log.warn(t("engine.targetBusy", { n: busy }), undefined, agentId)
  if (free.length === 0) throw new MissingInput(t("engine.targetBusyAll"))

  for (const job of free) {
    // Dừng giữa hai node: node này chưa gọi API nên chưa tốn gì; các node sau cũng không chạy.
    throwIfCancelled(signal)
    const { target } = job
    const refs = acceptsRefs(job) ? refImages : []
    const videos = sendsUrl(job) ? refVideos : []
    const clips = sendsClips(job) ? refClips : []
    useRuns.getState().set(target.id, "running")
    try {
      const dataUrl = await callGenerate(
        {
          node: target.id,
          mode: target.mode,
          ratio: plan.ratio,
          duration: plan.duration,
          prompt: plan.prompt,
          ...(refs.length > 0 ? { refs } : {}),
          ...(videos.length > 0 ? { refVideos: videos } : {}),
          ...(clips.length > 0 ? { refClips: clips } : {}),
        },
        config,
        { onProgress: (message, detail) => log.info(message, detail, agentId), signal }
      )
      if (!isResultDataUrl(dataUrl, target.mode)) throw new Error(t("engine.badResult"))
      useWorkflow.getState().attachResult(target.id, { dataUrl, kind: target.mode })
      useRuns.getState().set(target.id, "done")
      keepInHistory(agentId, {
        dataUrl,
        kind: target.mode,
        prompt: plan.prompt,
        model: job.request.spec.label,
        provider: job.request.spec.provider,
        ratio: plan.ratio,
        // Thời lượng đã gửi (có thể khác lựa chọn nếu model không có đúng mức đó); ảnh không có.
        duration: target.mode === "video" ? (typeof job.request.body.duration === "number" ? job.request.body.duration : plan.duration) : null,
        project: useWorkflow.getState().session.name,
      })
    } catch (error) {
      // Dừng thì node nhận về "Chưa chạy" (kết quả cũ nếu có vẫn giữ); lỗi thật mới là "Có lỗi".
      useRuns.getState().set(target.id, isCancelled(error) || signal.aborted ? "idle" : "error")
      throw error
    }
  }
}

/** Lượt ghi lịch sử đang chạy nền (để test chờ được; chạy thật không cần chờ). */
const historyWrites = new Set<Promise<void>>()

/**
 * Giữ kết quả vừa nhận vào Lịch sử, chạy nền: dựng ảnh xem trước có thể mất vài giây với video, không được làm chậm trạng thái "Hoàn thành".
 * Lưu lịch sử hỏng (hết chỗ, kho lỗi) chỉ là cảnh báo trong nhật ký của Agent; kết quả vẫn nằm trên node.
 */
function keepInHistory(agentId: string, input: Omit<HistoryInput, "thumb">): void {
  const write = (async () => {
    try {
      const thumb = await makeThumbnail(input.dataUrl, input.kind)
      await recordGeneration({ ...input, thumb })
    } catch (error) {
      log.warn(t("engine.historyFail", { error: describe(error) }), undefined, agentId)
    }
  })()
  historyWrites.add(write)
  void write.finally(() => historyWrites.delete(write))
}

/** Chờ các lượt ghi lịch sử đang chạy nền xong (dùng trong test). */
export async function flushHistory(): Promise<void> {
  await Promise.all([...historyWrites])
}

/** Mỗi Agent đang chạy giữ một bộ điều khiển để bấm Dừng; xóa khi lượt chạy kết thúc (dù thế nào). */
const controllers = new Map<string, AbortController>()
/** `runProject` đang chạy / đã được yêu cầu dừng: để Dừng tất cả cũng chặn cả Agent kế tiếp chưa kịp bắt đầu. */
let projectActive = false
let projectStopped = false

/**
 * Dừng lượt chạy liên quan tới một node: Agent thì lượt của chính nó; node Tạo ảnh/video thì các Agent đang chạy cấp kết quả cho nó.
 * Trả về `true` nếu có lượt nào được yêu cầu dừng. Việc dừng xong hẳn (trạng thái, nhật ký) diễn ra ngay sau đó, ở `runAgent`.
 */
export function cancelRun(id: string): boolean {
  const { nodes, edges } = useWorkflow.getState()
  const node = nodes.find((n) => n.id === id)
  const agentIds = node?.type === "agent" ? [id] : node?.type === "generate" ? agentsOf(nodes, edges, id) : []
  let any = false
  for (const agentId of agentIds) {
    const controller = controllers.get(agentId)
    if (controller && !controller.signal.aborted) {
      controller.abort()
      any = true
    }
  }
  return any
}

/** Dừng mọi lượt chạy đang có, và không chạy tiếp Agent nào của lượt "Chạy dự án" đang diễn ra. Trả về số lượt đã yêu cầu dừng. */
export function cancelAllRuns(): number {
  if (projectActive) projectStopped = true
  let count = 0
  for (const controller of controllers.values()) {
    if (!controller.signal.aborted) {
      controller.abort()
      count += 1
    }
  }
  return count
}

/** Nhật ký + thông báo khi một lượt chạy đã dừng, kèm cảnh báo nếu yêu cầu đã tới hãng (họ vẫn có thể xử lý và tính phí). */
function reportCancelled(id: string, label: string, error: unknown): void {
  toast(t("engine.cancelled", { label }), "info", undefined, id)
  const info: CancelledError | undefined = isCancelled(error) ? error : undefined
  if (info?.provider === undefined) return
  const provider = providerLabel(info.provider)
  if (info.taskId !== undefined) log.warn(t("engine.cancelledTask", { provider, id: info.taskId }), undefined, id)
  else if (info.submitted) log.warn(t("engine.cancelledSent", { provider }), undefined, id)
}

/** Chạy một Agent. Trạng thái, nhật ký, toast lỗi đều ở Agent. */
async function runAgent(id: string): Promise<RunResult> {
  const runs = useRuns.getState()
  if (runs.statuses[id] === "running") return { outcome: "skipped" }

  const label = t("node.agent.label")
  const controller = new AbortController()
  controllers.set(id, controller)
  runs.set(id, "running")
  try {
    await renderTargets(id, label, controller.signal)
    useRuns.getState().set(id, "done")
    log.info(t("engine.done", { label }), undefined, id)
    return { outcome: "done" }
  } catch (error) {
    // Đã bấm Dừng: mọi lỗi sinh ra lúc đó đều là hệ quả của việc dừng. Agent về "Chưa chạy", không báo lỗi.
    if (isCancelled(error) || controller.signal.aborted) {
      useRuns.getState().set(id, "idle")
      reportCancelled(id, label, error)
      return { outcome: "cancelled" }
    }
    useRuns.getState().set(id, "error")
    const reason = t("engine.failed", { label, message: describe(error) })
    log.warn(reason, undefined, id)
    toast(reason, "error", undefined, id)
    return { outcome: "error", reason }
  } finally {
    controllers.delete(id)
  }
}

/** Chạy một node. Chỉ Agent chạy được; node Tạo ảnh/video chỉ nhận kết quả từ Agent nên không có lượt chạy riêng. */
export async function runNode(id: string): Promise<RunResult> {
  const node = useWorkflow.getState().nodes.find((n) => n.id === id)
  if (node?.type !== "agent") return { outcome: "skipped" }
  // Agent đang tắt thì không chạy: nói rõ lý do (không im lặng, kẻo bấm Chạy mà không thấy gì). Chạy cả dự án đã loại Agent tắt từ `runOrder`.
  if (isNodeDisabled(node)) {
    const reason = t("engine.nodeOff")
    log.warn(reason, undefined, id)
    toast(reason, "warn", undefined, id)
    return { outcome: "skipped", reason }
  }
  return runAgent(id)
}

/**
 * Chạy lần lượt mọi Agent của dự án (Agent sinh ra kết quả làm ảnh tham chiếu chạy trước Agent nhận nó).
 * Node Tạo ảnh/video chỉ nhận kết quả nên không tự chạy. Trả về kết quả từng Agent, theo thứ tự đã chạy.
 */
export async function runProject(): Promise<RunResult[]> {
  const { nodes, edges } = useWorkflow.getState()
  const results: RunResult[] = []
  projectActive = true
  projectStopped = false
  try {
    for (const id of runOrder(nodes, edges)) {
      if (projectStopped) break
      const result = await runNode(id)
      results.push(result)
      // Dừng một Agent giữa chừng thì dừng cả dự án: các Agent sau thường cần kết quả của nó.
      if (result.outcome === "cancelled") break
    }
  } finally {
    projectActive = false
    projectStopped = false
  }
  return results
}
