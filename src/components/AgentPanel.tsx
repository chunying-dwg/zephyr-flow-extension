// Thẻ nổi bên phải, mở khi bấm vào một node Agent. Agent là nơi render: thẻ cho chọn Nhà cung cấp → Model → Khóa (cùng dữ liệu với
// Cài đặt API), tóm tắt những gì Agent sẽ gửi đi và tới đâu, và hiện tiến trình + nhật ký của riêng Agent đó.

import { useEffect } from "react"
import { isNodeDisabled } from "../graph/disabled"
import { planAgentRun, splitRefs } from "../graph/run-plan"
import { useT } from "../i18n"
import { findModel, refVideoVia } from "../lib/gen-models"
import { clipLabel } from "../lib/ref-clips"
import { describeRefImages } from "../lib/ref-images"
import { describeRefVideos } from "../lib/ref-videos"
import { cancelRun } from "../lib/run-engine"
import { RUN_LABELS, useRunStatus } from "../lib/runs"
import { useGenSettings } from "../lib/use-gen-settings"
import { useWorkflow } from "../store"
import { Icon } from "../ui/icons"
import { AgentLog } from "./AgentLog"
import { AgentFrame } from "./AgentFrame"
import { GenSetup } from "./GenSetup"
import { NodePower } from "./NodePower"
import { RunChip } from "./RunChip"

type Props = { id: string; onClose: () => void }

/** Agent sẽ gửi gì và tới đâu, theo các dây đang nối (cập nhật ngay khi nối / bỏ dây hay sửa lời nhắc). */
function AgentSummary({ id }: { id: string }) {
  const t = useT()
  const nodes = useWorkflow((s) => s.nodes)
  const edges = useWorkflow((s) => s.edges)
  const [gen] = useGenSettings(id)
  const plan = planAgentRun(nodes, edges, id)
  if (!plan) return null

  const targets = plan.targets
    .map((target) => `${t(target.mode === "video" ? "mode.video" : "mode.image")} ${plan.ratio}`)
    .join(", ")
  const prompts =
    plan.promptNodes === 0
      ? t("agent.sum.noPrompts")
      : plan.prompt === ""
        ? t("agent.sum.emptyPrompts")
        : t("agent.sum.prompts", { n: plan.promptNodes })

  const { images, videos, remoteVideos, localVideos } = splitRefs(plan.refItems)
  // Model video gửi video trực tiếp (Gemini Omni): mọi video (URL lẫn file) gửi được, theo thứ tự nối. Chưa đọc xong cài đặt thì nói như Kling.
  const videoSpec = gen === null ? undefined : findModel("video", gen.videoModel)
  const videosInline = videoSpec !== undefined && refVideoVia(videoSpec) === "inline"
  const fallbackName = t("agent.sum.refResult")

  return (
    <ul className="agent-summary">
      <li>{prompts}</li>
      <li>{plan.targets.length === 0 ? t("agent.sum.noTargets") : t("agent.sum.targets", { list: targets })}</li>
      {images.length > 0 ? (
        <li>{t("agent.sum.refImages", { list: describeRefImages(images, t("agent.sum.refResult")) })}</li>
      ) : null}
      {videosInline && videos.length > 0 ? (
        <li>
          {t("agent.sum.refClipList", {
            list: videos.map((item, i) => `${i + 1} (${clipLabel(item, fallbackName)})`).join(", "),
          })}
        </li>
      ) : null}
      {!videosInline && remoteVideos.length > 0 ? (
        <li>{t("agent.sum.refVideoList", { list: describeRefVideos(remoteVideos) })}</li>
      ) : null}
      {!videosInline && localVideos.length > 0 ? <li>{t("agent.sum.refVideosLocal", { n: localVideos.length })}</li> : null}
      {plan.skipped > 0 ? <li>{t("agent.sum.skippedOff", { n: plan.skipped })}</li> : null}
    </ul>
  )
}

export function AgentPanel({ id, onClose }: Props) {
  const t = useT()
  const exists = useWorkflow((s) => s.nodes.some((n) => n.id === id && n.type === "agent"))
  const status = useRunStatus(id)
  const disabled = useWorkflow((s) => isNodeDisabled(s.nodes.find((n) => n.id === id)))

  // Node bị xóa (kể cả bằng undo) thì thẻ không còn gì để hiện.
  useEffect(() => {
    if (!exists) onClose()
  }, [exists, onClose])

  if (!exists) return null

  return (
    <aside
      className="agent-panel"
      aria-label={t("agent.panel")}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose()
      }}
    >
      <header className="agent-panel-head">
        <Icon name="agent" />
        <h2>Agent</h2>
        <span role="status" aria-label={t("agent.status", { status: RUN_LABELS[status] })}>
          <RunChip status={status} />
        </span>
        {status === "running" ? (
          <button
            type="button"
            className="tool agent-panel-stop"
            title={t("generate.stopTitle")}
            aria-label={t("menu.stop")}
            onClick={() => cancelRun(id)}
          >
            <Icon name="stop" />
          </button>
        ) : null}
        <NodePower id={id} />
        <button
          type="button"
          className="tool agent-panel-close"
          title={t("common.close")}
          aria-label={t("common.close")}
          onClick={onClose}
        >
          <Icon name="close" />
        </button>
      </header>
      {/* Cài đặt + nhật ký cùng nằm trong một thân cuộn được: cửa sổ thấp thì kéo xuống tới nhật ký, cao thì nhật ký giãn ra lấp chỗ trống. */}
      <div className="agent-panel-body">
        <div className="agent-settings">
          {disabled ? (
            <p className="agent-off-note" role="status">
              {t("agent.off.note")}
            </p>
          ) : null}
          <GenSetup source={id} />
          <AgentFrame id={id} />
          <AgentSummary id={id} />
        </div>
        <AgentLog source={id} />
      </div>
    </aside>
  )
}
