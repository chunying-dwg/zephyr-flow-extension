// Chạy node: đổi trạng thái (Đang xử lý → Hoàn thành / Có lỗi), ghi nhật ký của node, gọi nhà cung cấp.
// Mỗi node chỉ chạy một lượt tại một thời điểm; bấm Chạy lúc đang xử lý thì bỏ qua.
//
//   Agent          → là nơi RENDER: ghép lời nhắc từ các node Lời nhắc nối vào, rồi gọi API của hãng sở hữu model
//                    (Kling AI / Google Gemini) cho từng node Tạo ảnh/video mà nó nối tới; mỗi node nhận một kết quả riêng.
//                    Ảnh tham chiếu nối vào Agent được gửi kèm cho model nhận được (`maxRefImages`); video tham chiếu chưa gửi được.
//   Tạo ảnh/video  → là nơi NHẬN kết quả: không có lượt chạy riêng (không có "Chạy" ở menu), chỉ hiện tiến trình do Agent đặt.

import { planAgentRun, runOrder, splitRefs, type AgentPlan, type AgentTargetNode } from "../graph/run-plan"
import { t } from "../i18n"
import { useWorkflow } from "../store"
import type { RefImage } from "../types"
import { toast } from "../ui/toast"
import { buildGenRequest, mergeGen, resolveProjectGen, type GenConfig } from "./gen-models"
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
import { isResultDataUrl } from "./result"
import { useRuns } from "./runs"
import { hasApiKey, loadGenSettings } from "./storage"

/** Lỗi do thiếu điều kiện chạy (chưa nối, chưa có khóa…): báo cho người dùng, không phải lỗi hệ thống. */
class MissingInput extends Error {}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** Kết quả một lượt chạy: `skipped` = không chạy (không phải node chạy được, hoặc đang xử lý). */
export type RunOutcome = "done" | "error" | "skipped"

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
 * Chuẩn bị các ảnh tham chiếu của Agent (đổi sang JPEG/PNG, kiểm giới hạn của Kling) MỘT lần cho mọi node nhận.
 * Ảnh nào không dùng được thì dừng ngay, trước khi gọi mạng: không tốn gì. Tên `@image_n` đếm theo thứ tự dây, chỉ trong các ảnh.
 */
async function prepareRefImages(plan: AgentPlan): Promise<RefImage[]> {
  const assets = useWorkflow.getState().assets
  const fallbackName = t("agent.sum.refResult")
  const prepared: RefImage[] = []
  for (const [index, item] of splitRefs(plan.refItems).images.entries()) {
    const id = refImageId(index + 1)
    const name = item.name || fallbackName
    const dataUrl = assets[item.assetId]
    if (dataUrl === undefined || !isResultDataUrl(dataUrl, "image")) {
      throw new MissingInput(t("engine.refImageBad", { id, name, reason: t("ref.decode") }))
    }
    try {
      prepared.push({ id, base64: (await prepareRefImage(dataUrl)).base64 })
    } catch (error) {
      if (error instanceof RefImageError) {
        throw new MissingInput(t("engine.refImageBad", { id, name, reason: refReason(error) }))
      }
      throw error
    }
  }
  return prepared
}

/**
 * Render cho mọi node Tạo ảnh/video mà một Agent nối tới. Kiểm tra TẤT CẢ trước khi gọi mạng lần nào
 * (lời nhắc, model, tỷ lệ, khóa của từng hãng) để không tốn tiền cho một lượt chắc chắn thất bại sau khi lượt đầu đã chạy.
 * Gặp lỗi ở một node thì dừng, không chạy tiếp các node sau.
 */
async function renderTargets(agentId: string, label: string): Promise<void> {
  const { nodes, edges } = useWorkflow.getState()
  const plan = planAgentRun(nodes, edges, agentId)
  if (!plan) throw new MissingInput(t("engine.noPlan"))

  const targets: AgentTargetNode[] = plan.targets
  log.info(
    t("engine.start", { label }),
    { targets: targets.length, prompts: plan.promptNodes, refs: plan.refs },
    agentId
  )
  if (targets.length === 0) throw new MissingInput(t("engine.agentNoTarget"))
  if (plan.promptNodes === 0) throw new MissingInput(t("engine.needPrompt"))
  if (!plan.prompt) throw new MissingInput(t("engine.promptEmpty"))

  const config = await loadGenConfig()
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
  // Video tham chiếu chưa gửi được (Kling chỉ nhận video qua URL công khai, mà file ở đây là file cục bộ).
  const { images: refImageItems, videos: refVideoItems } = splitRefs(plan.refItems)
  if (refVideoItems.length > 0) log.warn(t("engine.refVideosIgnored", { n: refVideoItems.length }), undefined, agentId)
  const acceptsRefs = (job: (typeof jobs)[number]) => (job.request.spec.maxRefImages ?? 0) > 0
  if (refImageItems.length > 0) {
    const noSupport = new Set(jobs.filter((job) => !acceptsRefs(job)).map((job) => job.request.spec.label))
    for (const model of noSupport) {
      log.warn(t("engine.refsNoSupport", { model, n: refImageItems.length }), undefined, agentId)
    }
  }
  const refImages = refImageItems.length > 0 && jobs.some(acceptsRefs) ? await prepareRefImages(plan) : []
  for (const job of jobs) {
    // Kiểm số lượng ảnh theo từng model trước khi gọi mạng lần nào (dựng thử yêu cầu có kèm ảnh; model không nhận ảnh thì bỏ qua).
    if (!acceptsRefs(job)) continue
    buildGenRequest(
      { mode: job.target.mode, ratio: plan.ratio, duration: plan.duration, prompt: plan.prompt, refs: refImages },
      config
    )
  }
  if (refImages.length > 0) {
    const list = describeRefImages(refImageItems, t("agent.sum.refResult"))
    log.info(t("engine.refsSent", { n: refImages.length, list }), undefined, agentId)
    const missing = unmentionedRefs(plan.prompt, refImages.map((ref) => ref.id))
    if (missing.length > 0) {
      log.info(t("engine.refsUnmentioned", { list: missing.map((id) => `@${id}`).join(", ") }), undefined, agentId)
    }
  }

  const runs = useRuns.getState()
  const free = jobs.filter((job) => runs.statuses[job.target.id] !== "running")
  const busy = jobs.length - free.length
  if (busy > 0) log.warn(t("engine.targetBusy", { n: busy }), undefined, agentId)
  if (free.length === 0) throw new MissingInput(t("engine.targetBusyAll"))

  for (const job of free) {
    const { target } = job
    const refs = acceptsRefs(job) ? refImages : []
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
        },
        config,
        { onProgress: (message, detail) => log.info(message, detail, agentId) }
      )
      if (!isResultDataUrl(dataUrl, target.mode)) throw new Error(t("engine.badResult"))
      useWorkflow.getState().attachResult(target.id, { dataUrl, kind: target.mode })
      useRuns.getState().set(target.id, "done")
    } catch (error) {
      useRuns.getState().set(target.id, "error")
      throw error
    }
  }
}

/** Chạy một Agent. Trạng thái, nhật ký, toast lỗi đều ở Agent. */
async function runAgent(id: string): Promise<RunResult> {
  const runs = useRuns.getState()
  if (runs.statuses[id] === "running") return { outcome: "skipped" }

  const label = t("node.agent.label")
  runs.set(id, "running")
  try {
    await renderTargets(id, label)
    useRuns.getState().set(id, "done")
    log.info(t("engine.done", { label }), undefined, id)
    return { outcome: "done" }
  } catch (error) {
    useRuns.getState().set(id, "error")
    const reason = t("engine.failed", { label, message: describe(error) })
    log.warn(reason, undefined, id)
    toast(reason, "error", undefined, id)
    return { outcome: "error", reason }
  }
}

/** Chạy một node. Chỉ Agent chạy được; node Tạo ảnh/video chỉ nhận kết quả từ Agent nên không có lượt chạy riêng. */
export async function runNode(id: string): Promise<RunResult> {
  const node = useWorkflow.getState().nodes.find((n) => n.id === id)
  if (node?.type !== "agent") return { outcome: "skipped" }
  return runAgent(id)
}

/**
 * Chạy lần lượt mọi Agent của dự án (Agent sinh ra kết quả làm ảnh tham chiếu chạy trước Agent nhận nó).
 * Node Tạo ảnh/video chỉ nhận kết quả nên không tự chạy. Trả về kết quả từng Agent, theo thứ tự đã chạy.
 */
export async function runProject(): Promise<RunResult[]> {
  const { nodes, edges } = useWorkflow.getState()
  const results: RunResult[] = []
  for (const id of runOrder(nodes, edges)) results.push(await runNode(id))
  return results
}
