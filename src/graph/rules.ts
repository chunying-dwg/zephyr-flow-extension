// Luật nối dây — hàm thuần để cả `isValidConnection` của React Flow, store và test dùng chung.

import { t } from "../i18n"
import { isNodeKind, type PortType } from "../types"
import { NODE_DEFS, PORT_TYPE_LABELS, type PortDef } from "./defs"

export type NodeLike = { id: string; type?: string | undefined }
export type EdgeLike = {
  source: string
  target: string
  sourceHandle?: string | null | undefined
  targetHandle?: string | null | undefined
}

export type ConnectResult = { ok: true } | { ok: false; reason: string }

function portOf(
  nodes: readonly NodeLike[],
  nodeId: string,
  handleId: string | null | undefined,
  direction: "in" | "out"
): PortDef | null {
  const node = nodes.find((n) => n.id === nodeId)
  if (!node || !isNodeKind(node.type)) return null
  const def = NODE_DEFS[node.type]
  const ports = direction === "out" ? def.outputs : def.inputs
  return ports.find((p) => p.id === handleId) ?? null
}

/** Kiểu của một cổng: `out` = cổng ra (source), `in` = cổng vào (target). */
export function portTypeOf(
  nodes: readonly NodeLike[],
  nodeId: string,
  handleId: string | null | undefined,
  direction: "in" | "out"
): PortType | null {
  return portOf(nodes, nodeId, handleId, direction)?.type ?? null
}

function kindOf(nodes: readonly NodeLike[], nodeId: string) {
  const type = nodes.find((n) => n.id === nodeId)?.type
  return isNodeKind(type) ? type : null
}

/** Đi theo chiều mũi tên từ `start`; có gặp `target` không. */
function reaches(edges: readonly EdgeLike[], start: string, target: string): boolean {
  const seen = new Set<string>()
  const stack = [start]
  while (stack.length > 0) {
    const id = stack.pop()
    if (id === undefined) break
    if (id === target) return true
    if (seen.has(id)) continue
    seen.add(id)
    for (const edge of edges) {
      if (edge.source === id) stack.push(edge.target)
    }
  }
  return false
}

export function canConnect(
  nodes: readonly NodeLike[],
  edges: readonly EdgeLike[],
  link: EdgeLike
): ConnectResult {
  if (link.source === link.target) return { ok: false, reason: t("rule.self") }

  const from = portTypeOf(nodes, link.source, link.sourceHandle, "out")
  const to = portTypeOf(nodes, link.target, link.targetHandle, "in")
  if (!from || !to) return { ok: false, reason: t("rule.badPort") }
  if (from !== to) {
    return {
      ok: false,
      reason: t("rule.typeMismatch", { from: PORT_TYPE_LABELS[from], to: PORT_TYPE_LABELS[to] }),
    }
  }

  // Luồng cố định: Ảnh/Video + Lời nhắc → Agent (nơi render) → Tạo ảnh/video (nơi nhận kết quả). Agent nhận từ Ảnh/Video, Lời nhắc
  // (và kết quả của Tạo ảnh/video); Tạo ảnh/video chỉ nhận từ Agent; Agent chỉ nối ra Tạo ảnh/video.
  const sourceKind = kindOf(nodes, link.source)
  const targetKind = kindOf(nodes, link.target)
  if (targetKind === "generate" && sourceKind !== "agent") {
    return { ok: false, reason: t("rule.generateFromAgent") }
  }
  if (sourceKind === "agent" && targetKind !== "generate") {
    return { ok: false, reason: t("rule.agentToGenerate") }
  }

  const duplicate = edges.some(
    (e) =>
      e.source === link.source &&
      e.target === link.target &&
      (e.sourceHandle ?? null) === (link.sourceHandle ?? null) &&
      (e.targetHandle ?? null) === (link.targetHandle ?? null)
  )
  if (duplicate) return { ok: false, reason: t("rule.duplicate") }
  // Một node Tạo ảnh/video là một kết quả: chỉ một Agent render cho nó (hai Agent sẽ tốn hai lượt sinh mà chỉ giữ một kết quả).
  if (targetKind === "generate" && edges.some((e) => e.target === link.target)) {
    return { ok: false, reason: t("rule.generateOneAgent") }
  }
  if (reaches(edges, link.target, link.source))
    return { ok: false, reason: t("rule.cycle") }
  return { ok: true }
}

/** Kiểu hiển thị của một dây, dùng để tô màu: theo `look` của cổng ra nếu có, không thì theo kiểu dữ liệu. */
export function edgeKind(nodes: readonly NodeLike[], edge: EdgeLike): PortType | null {
  const port = portOf(nodes, edge.source, edge.sourceHandle, "out")
  return port ? (port.look ?? port.type) : null
}
