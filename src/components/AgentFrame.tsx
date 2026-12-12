// Khung (tỷ lệ) và thời lượng video của MỘT Agent (thẻ Agent), dạng ô chọn xổ xuống. Mỗi Agent có riêng, không còn thiết lập chung
// cho cả dự án: mọi node Tạo ảnh/video mà Agent này nối tới nhận đúng khung đó; thời lượng chỉ dùng cho node Tạo video.

import { useId } from "react"
import { planAgentRun } from "../graph/run-plan"
import { useT } from "../i18n"
import { fitDuration, findModel, ratioProblem, resolveProjectGen, type GenModelSpec } from "../lib/gen-models"
import { useGenSettings } from "../lib/use-gen-settings"
import { useWorkflow } from "../store"
import { Icon } from "../ui/icons"
import { isRatio, RATIOS, type Ratio } from "../types"

type Props = { id: string }

/** Model đang dùng cho từng loại node mà Agent này nối tới (video: model video của máy; ảnh: model ảnh của dự án). */
function targetSpecs(modes: readonly ("image" | "video")[], videoModel: string | undefined, imageModel: string): GenModelSpec[] {
  const specs: GenModelSpec[] = []
  for (const mode of new Set(modes)) {
    const spec = mode === "video" ? (videoModel === undefined ? undefined : findModel("video", videoModel)) : findModel("image", imageModel)
    if (spec) specs.push(spec)
  }
  return specs
}

export function AgentFrame({ id }: Props) {
  const t = useT()
  const uid = useId()
  const [settings] = useGenSettings(id)
  const nodes = useWorkflow((s) => s.nodes)
  const edges = useWorkflow((s) => s.edges)
  const defaultsGen = useWorkflow((s) => s.defaults.gen)
  const updateNodeData = useWorkflow((s) => s.updateNodeData)
  const commit = useWorkflow((s) => s.commit)
  const plan = planAgentRun(nodes, edges, id)
  if (!plan) return null

  const videoSpec = settings === null ? undefined : findModel("video", settings.videoModel)
  const imageModel = resolveProjectGen(defaultsGen).imageModel
  // Khung có dùng được hay không phụ thuộc model của các node Agent nối tới; chưa nối node nào thì chưa có gì để kiểm (lúc chạy vẫn kiểm).
  const specs = targetSpecs(
    plan.targets.map((target) => target.mode),
    settings?.videoModel,
    imageModel
  )
  const problems = specs.flatMap((spec) => {
    const problem = ratioProblem(spec, plan.ratio)
    return problem ? [problem] : []
  })
  const hasVideoTarget = plan.targets.some((target) => target.mode === "video")

  function setData(patch: { ratio?: Ratio; duration?: number }) {
    updateNodeData(id, "agent", patch)
    commit()
  }

  const durations = videoSpec?.durations
  const shownDuration = videoSpec ? fitDuration(videoSpec, plan.duration) : plan.duration

  return (
    <div className="agent-frame">
      <div className="agent-frame-row">
        <div className="agent-frame-field">
          <label className="field-label" htmlFor={`${uid}-ratio`}>
            {t("agent.ratio")}
          </label>
          <div className="select-wrap">
            <select
              id={`${uid}-ratio`}
              className="field field--select"
              value={plan.ratio}
              onChange={(e) => {
                if (isRatio(e.target.value)) setData({ ratio: e.target.value })
              }}
            >
              {RATIOS.map((value) => {
                // Khung model không hỗ trợ vẫn chọn được (có cảnh báo ngay bên dưới); chỉ đánh dấu cho dễ thấy.
                const off = specs.some((spec) => spec.ratios[value] === undefined)
                return (
                  <option key={value} value={value}>
                    {off ? `${value} · ${t("agent.ratioOffTag")}` : value}
                  </option>
                )
              })}
            </select>
            <span className="select-caret">
              <Icon name="caretDown" />
            </span>
          </div>
        </div>
        {durations ? (
          <div className="agent-frame-field">
            <label className="field-label" htmlFor={`${uid}-duration`}>
              {t("agent.duration")}
            </label>
            <div className="select-wrap">
              <select
                id={`${uid}-duration`}
                className="field field--select"
                value={shownDuration}
                onChange={(e) => {
                  const next = durations.find((n) => String(n) === e.target.value)
                  if (next !== undefined) setData({ duration: next })
                }}
              >
                {durations.map((n) => (
                  <option key={n} value={n}>
                    {t("gen.seconds", { n })}
                  </option>
                ))}
              </select>
              <span className="select-caret">
                <Icon name="caretDown" />
              </span>
            </div>
          </div>
        ) : null}
      </div>
      {problems.map((problem) => (
        <p key={problem.model} className="field-note field-note--alert" role="status">
          {t("agent.ratioUnsupported", {
            model: problem.model,
            supported: problem.supported,
            ratio: plan.ratio,
            list: problem.others,
          })}
        </p>
      ))}
      {durations ? <p className="field-note">{hasVideoTarget ? t("agent.durationNote") : t("agent.durationNoVideo")}</p> : null}
    </div>
  )
}
