// Khung chung của mọi node: tiêu đề, thân, và các cổng nối (Handle của React Flow).
// Cổng là nút tròn có icon theo kiểu dữ liệu; tên cổng hiện thành tooltip khi rê chuột / kéo dây.

import {
  Handle,
  NodeResizeControl,
  Position,
  ResizeControlVariant,
  useConnection,
  useNodeConnections,
  type HandleType,
} from "@xyflow/react"
import type { ReactNode } from "react"
import { NODE_DEFS, NODE_MAX_HEIGHT, NODE_MIN_HEIGHT, nodeWidth, type PortDef } from "../graph/defs"
import { isNodeDisabled } from "../graph/disabled"
import { canConnect } from "../graph/rules"
import { NodePower } from "../components/NodePower"
import { RunChip } from "../components/RunChip"
import { useCurrentLang, useT } from "../i18n"
import { isRunnable, useRunStatus } from "../lib/runs"
import { useWorkflow } from "../store"
import type { NodeKind, PortType } from "../types"
import { Icon, type IconName } from "../ui/icons"

const PORT_ICON: Record<PortType, IconName> = { media: "media", text: "text" }

type ShellProps = { kind: NodeKind; id: string; children: ReactNode }

export function NodeShell({ kind, id, children }: ShellProps) {
  useCurrentLang() // nhãn node và cổng dịch lúc đọc
  const def = NODE_DEFS[kind]
  const commit = useWorkflow((s) => s.commit)
  // Node đã bị kéo giãn thì có chiều cao cố định: nội dung phải lấp đầy khung thay vì tự co.
  const sized = useWorkflow((s) => s.nodes.find((n) => n.id === id)?.height !== undefined)
  const status = useRunStatus(id)
  // Số thứ tự trong các node cùng loại của dự án (theo thứ tự node, từ 1). Suy ra từ danh sách nên không lưu gì thêm:
  // xóa / hoàn tác / nhân bản tự đánh số lại.
  const index = useWorkflow((s) => s.nodes.filter((n) => n.type === kind).findIndex((n) => n.id === id) + 1)
  const disabled = useWorkflow((s) => isNodeDisabled(s.nodes.find((n) => n.id === id)))
  const t = useT()
  const compact = def.compact === true
  const showChip = isRunnable({ type: kind }) && status !== "idle"

  return (
    <div
      className={`node node--${kind}${compact ? " node--compact" : ""}${sized ? " node--sized" : ""}${disabled ? " node--off" : ""}`}
      style={{ width: nodeWidth(kind) }}
    >
      {/* Chỉ hiện chip khi đã chạy (không dán "Chưa chạy" lên mọi node); chỉ node chạy được mới có tiến trình. Node tắt hiện chip "Đã tắt" thế chỗ chip tiến trình.
          Node gọn không có tên / biểu tượng ở đầu (biểu tượng nằm ngay thân node): đầu chỉ còn số thứ tự và chip. */}
      {compact ? (
        <div className="node-head node-head--chip">
          <span className="node-index">{index}</span>
          <span className="node-head-gap" />
          {disabled ? <span className="off-chip">{t("node.off.chip")}</span> : showChip ? <RunChip status={status} /> : null}
          <NodePower id={id} />
        </div>
      ) : (
        <div className="node-head">
          <Icon name={def.icon} />
          <span className="node-title">{def.label}</span>
          <span className="node-index">{index}</span>
          <span className="node-head-gap" />
          {disabled ? <span className="off-chip">{t("node.off.chip")}</span> : showChip ? <RunChip status={status} /> : null}
          <NodePower id={id} />
        </div>
      )}
      <div className="node-body">{children}</div>
      {/* Chỉ kéo theo chiều dọc: bề rộng cố định. Mốc undo chốt khi thả tay. Node gọn có kích thước cố định. */}
      {compact ? null : (
        <NodeResizeControl
          nodeId={id}
          variant={ResizeControlVariant.Line}
          position="bottom"
          resizeDirection="vertical"
          minHeight={NODE_MIN_HEIGHT[kind]}
          maxHeight={NODE_MAX_HEIGHT}
          className="node-resizer"
          onResizeEnd={commit}
        />
      )}
      {def.inputs.length > 0 ? (
        <div className="port-col port-col--in">
          {def.inputs.map((port) => (
            <PortHandle key={port.id} nodeId={id} port={port} side="in" />
          ))}
        </div>
      ) : null}
      {def.outputs.length > 0 ? (
        <div className="port-col port-col--out">
          {def.outputs.map((port) => (
            <PortHandle key={port.id} nodeId={id} port={port} side="out" />
          ))}
        </div>
      ) : null}
    </div>
  )
}

type DragState = "origin" | "valid" | "invalid"

/** Khi đang kéo dây từ `key` (nodeId|type|handleId): cổng này nối được không. */
function dragStateOf(
  key: string,
  self: { nodeId: string; handleType: HandleType; handleId: string }
): DragState {
  const [fromNode = "", fromType = "", fromHandle = ""] = key.split("|")
  if (fromNode === self.nodeId && fromType === self.handleType && fromHandle === self.handleId) {
    return "origin"
  }
  if (fromType === self.handleType) return "invalid" // ra↔ra hoặc vào↔vào

  const from = { nodeId: fromNode, handleId: fromHandle }
  const to = { nodeId: self.nodeId, handleId: self.handleId }
  const [source, target] = fromType === "source" ? [from, to] : [to, from]
  const { nodes, edges } = useWorkflow.getState()
  const result = canConnect(nodes, edges, {
    source: source.nodeId,
    sourceHandle: source.handleId,
    target: target.nodeId,
    targetHandle: target.handleId,
  })
  return result.ok ? "valid" : "invalid"
}

type PortHandleProps = { nodeId: string; port: PortDef; side: "in" | "out" }

function PortHandle({ nodeId, port, side }: PortHandleProps) {
  const handleType: HandleType = side === "in" ? "target" : "source"
  const connected = useNodeConnections({ handleType, handleId: port.id }).length > 0
  // Chuỗi nguyên thủy để chỉ render lại khi bắt đầu/kết thúc kéo, không phải mỗi lần chuột nhúc nhích.
  const dragFrom = useConnection((c) =>
    c.inProgress ? `${c.fromHandle.nodeId}|${c.fromHandle.type}|${c.fromHandle.id ?? ""}` : null
  )
  const drag = dragFrom ? dragStateOf(dragFrom, { nodeId, handleType, handleId: port.id }) : null

  const look = port.look ?? port.type
  const className = [
    "port",
    `port--${look}`,
    `port--${side}`,
    connected ? "port--connected" : "",
    drag === "valid" ? "port--valid" : "",
    drag === "invalid" ? "port--dim" : "",
  ]
    .filter(Boolean)
    .join(" ")

  return (
    <Handle
      id={port.id}
      type={handleType}
      position={side === "in" ? Position.Left : Position.Right}
      className={className}
      // Không có chữ trên cổng nên tên cổng đi vào aria-label (đọc màn hình) và data-label (tooltip CSS).
      // `aria-label` trên <div> không có role sẽ bị bỏ qua, nên cần role.
      role="img"
      aria-label={port.label}
      data-label={port.label}
    >
      <Icon name={PORT_ICON[look]} />
    </Handle>
  )
}
