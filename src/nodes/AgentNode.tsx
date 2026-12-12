import type { NodeProps } from "@xyflow/react"
import { BusyIndicator } from "../components/BusyIndicator"
import { useRunStatus } from "../lib/runs"
import type { AgentNode } from "../types"
import { Icon } from "../ui/icons"
import { NodeShell } from "./NodeShell"

/** Node gọn: chỉ biểu tượng chip AI lớn. Chỉ dẫn, model, khóa API và nhật ký nằm ở thẻ bên phải (bấm vào node để mở). */
export function AgentNodeView({ id }: NodeProps<AgentNode>) {
  const running = useRunStatus(id) === "running"
  return (
    <NodeShell kind="agent" id={id}>
      <div className={`agent-chip${running ? " is-busy" : ""}`} role="img" aria-label="Agent" title="Agent">
        <Icon name="agent" />
      </div>
      {/* Anh em của chip (không nằm trong role="img", vì con của role="img" bị trình đọc màn hình bỏ qua). */}
      {running ? <BusyIndicator id={id} /> : null}
    </NodeShell>
  )
}
