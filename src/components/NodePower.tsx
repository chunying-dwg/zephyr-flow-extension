// Nút bật/tắt một node (công tắc). Node tắt được coi như không có khi chạy dự án (xem `NodeFlags` ở types.ts); dây và nội dung giữ nguyên.
// Dùng ở đầu node và ở đầu thẻ Agent; menu chuột phải cũng có mục tương ứng.

import { isNodeDisabled } from "../graph/disabled"
import { useT } from "../i18n"
import { useWorkflow } from "../store"
import { Icon } from "../ui/icons"

type Props = { id: string; className?: string }

export function NodePower({ id, className }: Props) {
  const t = useT()
  const disabled = useWorkflow((s) => isNodeDisabled(s.nodes.find((n) => n.id === id)))
  const title = t(disabled ? "node.power.onTitle" : "node.power.offTitle")
  return (
    <button
      type="button"
      // nodrag: bấm nút không kéo node. Chặn nổi bọt để bấm nút không đồng thời chọn node / mở thẻ Agent.
      className={`node-power nodrag${disabled ? " is-off" : ""}${className ? ` ${className}` : ""}`}
      role="switch"
      aria-checked={!disabled}
      aria-label={t("node.power.label")}
      title={title}
      onClick={(e) => {
        e.stopPropagation()
        useWorkflow.getState().setNodesDisabled([id], !disabled)
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Icon name="power" />
    </button>
  )
}
