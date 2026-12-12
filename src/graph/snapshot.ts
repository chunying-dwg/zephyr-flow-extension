// Chuyển qua lại giữa state của React Flow và dạng "phẳng" để lưu / làm mốc undo.
// Chỉ giữ trường của mình; các trường React Flow tự thêm (selected, measured, dragging…) bị bỏ.

import {
  DEFAULT_AGENT_DATA,
  DEFAULT_PROJECT,
  isNodeKind,
  isRatio,
  isRecord,
  type AppEdge,
  type AppNode,
  type GenerateResult,
  type MediaKind,
  type ProjectDefaults,
  type Ratio,
} from "../types"
import { parseDuration, resolveProjectGen } from "../lib/gen-models"
import { parseRefVideoUrl } from "../lib/ref-videos"
import { NODE_DEFS, NODE_MAX_HEIGHT, NODE_MIN_HEIGHT } from "./defs"
import { canConnect, edgeKind } from "./rules"

/** `defaults` chỉ có khi dự án được tạo / lưu từ bản có hộp thoại "Dự án mới"; bản cũ không có. */
export type Snapshot = { nodes: AppNode[]; edges: AppEdge[]; defaults?: ProjectDefaults }

function stripNode(node: AppNode): AppNode {
  const position = { x: node.position.x, y: node.position.y }
  // Chỉ node đã bị kéo giãn mới có `height`; node chưa kéo thì tự co theo nội dung nên không lưu gì.
  const size = typeof node.height === "number" ? { height: node.height } : {}
  switch (node.type) {
    case "media":
      return { id: node.id, type: "media", position, ...size, data: { ...node.data } }
    case "prompt":
      return { id: node.id, type: "prompt", position, ...size, data: { ...node.data } }
    case "agent":
      return { id: node.id, type: "agent", position, ...size, data: { ...node.data } }
    case "generate":
      return { id: node.id, type: "generate", position, ...size, data: { ...node.data } }
  }
}

export function toSnapshot(
  nodes: readonly AppNode[],
  edges: readonly AppEdge[],
  defaults?: ProjectDefaults
): Snapshot {
  return {
    ...(defaults ? { defaults: writeDefaults(defaults) } : {}),
    nodes: nodes.map(stripNode),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      targetHandle: e.targetHandle ?? null,
    })),
  }
}

export function serializeSnapshot(snapshot: Snapshot): string {
  return JSON.stringify(snapshot)
}

/** Gắn class màu theo kiểu dữ liệu của dây (media / text). */
export function decorateEdges(nodes: readonly AppNode[], edges: readonly AppEdge[]): AppEdge[] {
  return edges.map((edge) => {
    const kind = edgeKind(nodes, edge)
    return kind ? { ...edge, className: `edge--${kind}` } : edge
  })
}

function asMediaKind(value: unknown): MediaKind | null {
  return value === "image" || value === "video" ? value : null
}

/** Chiều cao đã kéo giãn; giá trị hỏng / ngoài khoảng cho phép thì kẹp lại (hoặc bỏ, để node tự co). */
function readHeight(value: unknown, kind: AppNode["type"]): { height: number } | Record<string, never> {
  if (NODE_DEFS[kind].compact) return {} // node gọn có kích thước cố định: bản lưu cũ có chiều cao thì bỏ
  if (typeof value !== "number" || !Number.isFinite(value)) return {}
  const height = Math.min(NODE_MAX_HEIGHT, Math.max(NODE_MIN_HEIGHT[kind], Math.round(value)))
  return { height }
}

/** Kết quả đã sinh của node Tạo ảnh/video; thiếu hoặc hỏng thì coi như chưa sinh. */
function readResult(raw: unknown): { result: GenerateResult } | Record<string, never> {
  if (!isRecord(raw) || typeof raw.assetId !== "string") return {}
  const kind = asMediaKind(raw.kind)
  return kind ? { result: { assetId: raw.assetId, kind } } : {}
}

/**
 * Bản lưu cũ giữ khung / thời lượng ở dự án (`defaults.ratio`, `defaults.gen.videoDuration`) và khung ở từng node Tạo ảnh/video.
 * Từ khi mỗi Agent có riêng, giá trị cũ được chuyển sang Agent khi đọc để không đổi kết quả của dự án đã có:
 * khung = khung của node Tạo ảnh/video đầu tiên Agent nối tới (không có thì khung của dự án), thời lượng = của dự án.
 */
type Legacy = { ratioOf: ReadonlyMap<string, Ratio>; ratio: Ratio | undefined; duration: number | undefined }

function readLegacy(raw: unknown, rawNodes: readonly unknown[]): Legacy {
  const defaults = isRecord(raw) && isRecord(raw.defaults) ? raw.defaults : {}
  const generateRatio = new Map<string, Ratio>()
  for (const item of rawNodes) {
    if (isRecord(item) && item.type === "generate" && typeof item.id === "string" && isRecord(item.data) && isRatio(item.data.ratio)) {
      generateRatio.set(item.id, item.data.ratio)
    }
  }
  const ratioOf = new Map<string, Ratio>()
  const rawEdges = isRecord(raw) && Array.isArray(raw.edges) ? raw.edges : []
  for (const edge of rawEdges) {
    if (!isRecord(edge) || typeof edge.source !== "string" || typeof edge.target !== "string") continue
    const ratio = generateRatio.get(edge.target)
    if (ratio !== undefined && !ratioOf.has(edge.source)) ratioOf.set(edge.source, ratio)
  }
  return {
    ratioOf,
    ratio: isRatio(defaults.ratio) ? defaults.ratio : undefined,
    duration: isRecord(defaults.gen) ? parseDuration(defaults.gen.videoDuration) : undefined,
  }
}

/** `{ url }` nếu `data` có URL video tham chiếu hợp lệ, không thì `{}` (để gộp vào data của node, tuân `exactOptionalPropertyTypes`). */
function readVideoUrl(data: Record<string, unknown>): { url: string } | Record<string, never> {
  if (asMediaKind(data.kind) !== "video" || typeof data.url !== "string") return {}
  const parsed = parseRefVideoUrl(data.url)
  return parsed.ok ? { url: parsed.url } : {}
}

/** `{ disabled: true }` nếu node đang tắt; mọi giá trị khác (thiếu, `false`, lạ) = đang bật, không ghi gì. */
function readDisabled(data: Record<string, unknown>): { disabled: true } | Record<string, never> {
  return data.disabled === true ? { disabled: true } : {}
}

function readNode(raw: unknown, legacy: Legacy): AppNode | null {
  if (!isRecord(raw) || typeof raw.id !== "string" || !isNodeKind(raw.type)) return null
  const pos = isRecord(raw.position) ? raw.position : {}
  const position = { x: Number(pos.x) || 0, y: Number(pos.y) || 0 }
  const data = isRecord(raw.data) ? raw.data : {}
  const size = readHeight(raw.height, raw.type)

  switch (raw.type) {
    case "media":
      return {
        id: raw.id,
        type: "media",
        position,
        ...size,
        data: {
          assetId: typeof data.assetId === "string" ? data.assetId : null,
          kind: asMediaKind(data.kind),
          name: typeof data.name === "string" ? data.name : "",
          ...(typeof data.addedAt === "number" && Number.isFinite(data.addedAt)
            ? { addedAt: data.addedAt }
            : {}),
          // URL video tham chiếu: chỉ giữ khi hợp lệ (http / https, không user:pass@) và node là video; dữ liệu lạ thì bỏ.
          ...readVideoUrl(data),
          ...readDisabled(data),
        },
      }
    case "prompt":
      return {
        id: raw.id,
        type: "prompt",
        position,
        ...size,
        data: { text: typeof data.text === "string" ? data.text : "", ...readDisabled(data) },
      }
    case "agent":
      return {
        id: raw.id,
        type: "agent",
        position,
        ...size,
        // Bản lưu cũ có chỉ dẫn / model / lời nhắc đã soạn của Agent-LLM: không còn dùng, bỏ khi đọc.
        data: {
          ratio: isRatio(data.ratio)
            ? data.ratio
            : (legacy.ratioOf.get(raw.id) ?? legacy.ratio ?? DEFAULT_AGENT_DATA.ratio),
          duration: parseDuration(data.duration) ?? legacy.duration ?? DEFAULT_AGENT_DATA.duration,
          ...readDisabled(data),
        },
      }
    case "generate":
      return {
        id: raw.id,
        type: "generate",
        position,
        ...size,
        data: {
          mode: asMediaKind(data.mode) ?? "image",
          ...readResult(data.result),
          ...readDisabled(data),
        },
      }
  }
}

function writeDefaults(defaults: ProjectDefaults): ProjectDefaults {
  return {
    mode: defaults.mode,
    ...(defaults.gen ? { gen: { ...defaults.gen } } : {}),
  }
}

function readDefaults(raw: unknown): ProjectDefaults | undefined {
  if (!isRecord(raw)) return undefined
  return {
    mode: asMediaKind(raw.mode) ?? DEFAULT_PROJECT.mode,
    // Bản lưu cũ không có `gen`: để trống, lúc chạy dùng mặc định của từng model (không bịa giá trị vào bản lưu).
    ...(isRecord(raw.gen) ? { gen: resolveProjectGen(raw.gen) } : {}),
  }
}

/** Dữ liệu đọc từ storage có thể cũ hoặc hỏng — bỏ node lạ, dây treo hoặc sai luật nối, bù giá trị mặc định. */
export function sanitizeSnapshot(raw: unknown): Snapshot {
  const rawNodes = isRecord(raw) && Array.isArray(raw.nodes) ? raw.nodes : []
  const legacy = readLegacy(raw, rawNodes)
  const nodes: AppNode[] = []
  for (const item of rawNodes) {
    const node = readNode(item, legacy)
    if (node) nodes.push(node)
  }

  const ids = new Set(nodes.map((n) => n.id))
  const rawEdges = isRecord(raw) && Array.isArray(raw.edges) ? raw.edges : []
  const edges: AppEdge[] = []
  for (const item of rawEdges) {
    if (!isRecord(item)) continue
    const { id, source, target } = item
    if (typeof id !== "string" || typeof source !== "string" || typeof target !== "string") continue
    if (!ids.has(source) || !ids.has(target)) continue
    const edge: AppEdge = {
      id,
      source,
      target,
      sourceHandle: typeof item.sourceHandle === "string" ? item.sourceHandle : null,
      targetHandle: typeof item.targetHandle === "string" ? item.targetHandle : null,
    }
    // Bản lưu cũ có thể còn dây không còn được phép (nối thẳng Lời nhắc → Tạo ảnh/video, cổng tham chiếu
    // đã bỏ…): React Flow báo lỗi với cổng không tồn tại, nên bỏ cùng một luật với lúc người dùng nối dây.
    if (!canConnect(nodes, edges, edge).ok) continue
    edges.push(edge)
  }
  const defaults = isRecord(raw) ? readDefaults(raw.defaults) : undefined
  return { nodes, edges, ...(defaults ? { defaults } : {}) }
}
