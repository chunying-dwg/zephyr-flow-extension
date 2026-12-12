import type { NodeProps } from "@xyflow/react"
import type { CSSProperties } from "react"
import { useT } from "../i18n"
import { frameRatioOf } from "../graph/run-plan"
import { BusyIndicator } from "../components/BusyIndicator"
import { downloadDataUrl } from "../lib/export"
import { resultFileName } from "../lib/result"
import { useRunStatus } from "../lib/runs"
import { useWorkflow } from "../store"
import type { GenerateNode } from "../types"
import { Icon } from "../ui/icons"
import { toast } from "../ui/toast"
import { NodeShell } from "./NodeShell"
import { PreviewArt } from "./PreviewArt"

/** "16:9" → { aspectRatio: "16 / 9", --ratio: 1.777… } (`--ratio` để CSS tính khung vừa khít khi node bị kéo giãn). */
function ratioStyle(ratio: string): CSSProperties {
  const [w = 1, h = 1] = ratio.split(":").map(Number)
  // Biến CSS tự đặt không có trong kiểu CSSProperties của React nên cần ép kiểu.
  return { aspectRatio: `${w} / ${h}`, "--ratio": w / h } as CSSProperties
}

// Định dạng do dự án quy định (chọn lúc tạo dự án) và không có ô chọn riêng. Khung (tỷ lệ) là của Agent nối vào node: đổi ở thẻ Agent.
export function GenerateNodeView({ id, data }: NodeProps<GenerateNode>) {
  const t = useT()
  const result = data.result
  const running = useRunStatus(id) === "running"
  const url = useWorkflow((s) => (result ? s.assets[result.assetId] : undefined))
  const projectName = useWorkflow((s) => s.session.name)
  const ratio = useWorkflow((s) => frameRatioOf(s.nodes, s.edges, id))
  // Số thứ tự trong các node Tạo ảnh/video, dùng đặt tên file tải về (cùng cách đánh số với tiêu đề node).
  const index = useWorkflow((s) => s.nodes.filter((n) => n.type === "generate").findIndex((n) => n.id === id) + 1)

  async function handleDownload() {
    if (!url) return
    const fileName = resultFileName(projectName, index, url)
    try {
      await downloadDataUrl(fileName, url)
      toast(t("common.downloaded", { file: fileName }), "info", undefined, id)
    } catch (error) {
      toast(t("common.downloadFailed", { error: error instanceof Error ? error.message : String(error) }), "error", undefined, id)
    }
  }

  return (
    <NodeShell kind="generate" id={id}>
      <div className="preview-box">
        {result && url ? (
          // Đã sinh xong: hiện kết quả, kèm nút tải ở góc phải trên (ảnh lẫn video).
          <div className="preview preview--result" style={ratioStyle(ratio)}>
            {result.kind === "video" ? (
              <video className="nodrag" src={url} controls loop playsInline />
            ) : (
              <img src={url} alt={t("mode.image")} draggable={false} />
            )}
            <button
              type="button"
              className="result-download nodrag"
              title={t("common.download")}
              aria-label={t("common.download")}
              onClick={() => void handleDownload()}
            >
              <Icon name="download" />
            </button>
            {running ? <BusyIndicator id={id} /> : null}
          </div>
        ) : (
          <div className="preview" style={ratioStyle(ratio)}>
            {/* Đang chạy: chỉ còn lớp phủ chờ (hình minh họa + "Chưa có kết quả" nằm sau sẽ làm rối). */}
            {running ? (
              <BusyIndicator id={id} />
            ) : (
              <>
                <PreviewArt mode={data.mode} />
                <span>{t("generate.empty")}</span>
              </>
            )}
          </div>
        )}
      </div>
    </NodeShell>
  )
}
