// Sao chép / dán một nhóm node (kèm dây nối giữa chính chúng và ảnh/video của chúng). Toàn hàm thuần, không đụng React Flow hay storage.
//
//  - `buildClip`: từ các node đang chọn dựng một "bản chép" tự đủ: node, dây NỘI BỘ (cả hai đầu nằm trong nhóm) và đúng những ảnh/video nhóm đang dùng.
//    Dây ra ngoài nhóm bị bỏ. Không mang theo gì ngoài dữ liệu của node: khóa API nằm ở chỗ khác và không bao giờ đi vào đây.
//  - `parseClip`: đọc lại từ storage (dữ liệu có thể do bản khác ghi hoặc hỏng) bằng cùng bộ kiểm tra như khi mở dự án.
//  - `materialize`: biến bản chép thành node / dây MỚI để đặt vào một dự án (id mới toàn bộ, đặt góc trên-trái của nhóm tại `origin`),
//    nên dán nhiều lần hay dán sang dự án khác đều không đụng id có sẵn. Ảnh/video giữ id cũ để nhiều bản dán dùng chung một bản dữ liệu,
//    trừ khi dự án đích đã có id đó với nội dung khác (hiếm, nhưng ghi đè ảnh người khác là lỗi không báo gì) thì đổi sang id mới.
//  - Dòng chữ đánh dấu (`clipMarker`) là thứ duy nhất được ghi vào bộ nhớ tạm của hệ điều hành: Ctrl/⌘+V nhận ra bản chép nhờ nó.
//    Dữ liệu thật nằm trong storage của extension, nên dán được sang dự án / thẻ khác mà không phải nhét ảnh, video vào clipboard của hệ điều hành.

import { isRecord, type AppEdge, type AppNode } from "../types"
import { NODE_WIDTH, newId, nodeWidth } from "./defs"
import { ESTIMATED_HEIGHT } from "./layout"
import { sanitizeSnapshot, toSnapshot } from "./snapshot"

/** Ảnh/video dạng data URL theo id (cùng dạng với kho của dự án). */
export type ClipAssets = Record<string, string>

export const CLIP_VERSION = 1

export type FlowClip = {
  version: typeof CLIP_VERSION
  id: string
  /** Thời điểm sao chép (ms). */
  at: number
  nodes: AppNode[]
  edges: AppEdge[]
  assets: ClipAssets
}

export type Placed = {
  nodes: AppNode[]
  edges: AppEdge[]
  /** Chỉ phần ảnh/video MỚI cần thêm vào kho của dự án đích (đã có sẵn, cùng nội dung thì không nằm ở đây). */
  assets: ClipAssets
}

/** Id ảnh/video mà node đang dùng: ảnh/video của node Ảnh/Video, hoặc kết quả đã sinh của node Tạo ảnh/video. */
export function assetIdOf(node: AppNode): string | null {
  if (node.type === "media") return node.data.assetId
  if (node.type === "generate") return node.data.result?.assetId ?? null
  return null
}

/** Cùng node nhưng trỏ sang `assetId` khác (hoặc bỏ liên kết khi `to` = null). Node không dùng ảnh/video thì giữ nguyên. */
function withAsset(node: AppNode, to: string | null): AppNode {
  if (node.type === "media") {
    if (to !== null) return { ...node, data: { ...node.data, assetId: to } }
    // Mất dữ liệu ảnh/video: node về trống. Video bằng URL (không có file) không thuộc trường hợp này nên không bị đụng.
    const { url: _url, ...rest } = node.data
    return { ...node, data: { ...rest, assetId: null, kind: null, name: "" } }
  }
  if (node.type === "generate") {
    if (to !== null && node.data.result)
      return { ...node, data: { ...node.data, result: { ...node.data.result, assetId: to } } }
    const { result: _result, ...rest } = node.data
    return { ...node, data: rest }
  }
  return node
}

/**
 * Dựng bản chép từ các node `ids`. Trả về null nếu không node nào khớp (không có gì để chép).
 * `assets` là kho của dự án đang mở; chỉ phần nhóm dùng được đưa vào bản chép.
 */
export function buildClip(
  nodes: readonly AppNode[],
  edges: readonly AppEdge[],
  assets: Readonly<Record<string, string>>,
  ids: readonly string[],
  now: number
): FlowClip | null {
  const picked = new Set(ids)
  const chosen = nodes.filter((n) => picked.has(n.id))
  if (chosen.length === 0) return null
  const inner = edges.filter((e) => picked.has(e.source) && picked.has(e.target))
  const snapshot = toSnapshot(chosen, inner)
  const used: ClipAssets = {}
  for (const node of snapshot.nodes) {
    const assetId = assetIdOf(node)
    const data = assetId === null ? undefined : assets[assetId]
    if (assetId !== null && data !== undefined) used[assetId] = data
  }
  return {
    version: CLIP_VERSION,
    id: newId("c"),
    at: now,
    nodes: snapshot.nodes,
    edges: snapshot.edges,
    assets: used,
  }
}

/** Đọc bản chép từ dữ liệu không tin cậy; hỏng / rỗng thì null. Node thiếu dữ liệu ảnh/video được đưa về trống thay vì dán ra một khung hỏng. */
export function parseClip(raw: unknown): FlowClip | null {
  if (!isRecord(raw) || raw.version !== CLIP_VERSION) return null
  if (
    typeof raw.id !== "string" ||
    raw.id === "" ||
    typeof raw.at !== "number" ||
    !Number.isFinite(raw.at)
  )
    return null
  const snapshot = sanitizeSnapshot({ nodes: raw.nodes, edges: raw.edges })
  if (snapshot.nodes.length === 0) return null

  const rawAssets = isRecord(raw.assets) ? raw.assets : {}
  const assets: ClipAssets = {}
  const nodes = snapshot.nodes.map((node) => {
    const assetId = assetIdOf(node)
    if (assetId === null) return node
    const data = rawAssets[assetId]
    if (typeof data !== "string" || !data.startsWith("data:")) return withAsset(node, null)
    assets[assetId] = data
    return node
  })
  return { version: CLIP_VERSION, id: raw.id, at: raw.at, nodes, edges: snapshot.edges, assets }
}

/** Kích thước ước lượng của cả nhóm (toạ độ canvas) để tìm chỗ trống đủ rộng; node đã kéo giãn thì dùng chiều cao đã lưu. */
export function clipSize(clip: Pick<FlowClip, "nodes">): { width: number; height: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const node of clip.nodes) {
    minX = Math.min(minX, node.position.x)
    minY = Math.min(minY, node.position.y)
    maxX = Math.max(maxX, node.position.x + nodeWidth(node.type))
    maxY = Math.max(maxY, node.position.y + (node.height ?? ESTIMATED_HEIGHT[node.type]))
  }
  if (!Number.isFinite(minX)) return { width: NODE_WIDTH, height: ESTIMATED_HEIGHT.media }
  return { width: maxX - minX, height: maxY - minY }
}

/**
 * Node / dây mới để đặt vào dự án có kho `existing`: id mới toàn bộ, nhóm dời sao cho góc trên-trái nằm tại `origin`,
 * các node mới đều đang được chọn (để kéo đi hoặc xóa luôn cả nhóm nếu dán nhầm chỗ).
 */
export function materialize(
  clip: FlowClip,
  existing: Readonly<Record<string, string>>,
  origin: { x: number; y: number }
): Placed {
  const minX = Math.min(...clip.nodes.map((n) => n.position.x))
  const minY = Math.min(...clip.nodes.map((n) => n.position.y))
  const dx = origin.x - minX
  const dy = origin.y - minY

  // Ảnh/video: giữ id nếu dự án đích chưa có hoặc đã có đúng nội dung đó; id trùng mà nội dung khác thì cấp id mới.
  const assetIds = new Map<string, string>()
  const added: ClipAssets = {}
  for (const [id, data] of Object.entries(clip.assets)) {
    const have = existing[id]
    if (have === undefined) {
      assetIds.set(id, id)
      added[id] = data
    } else if (have === data) {
      assetIds.set(id, id)
    } else {
      const fresh = newId("a")
      assetIds.set(id, fresh)
      added[fresh] = data
    }
  }

  const nodeIds = new Map(clip.nodes.map((n) => [n.id, newId("n")]))
  const nodes: AppNode[] = clip.nodes.flatMap((node) => {
    const id = nodeIds.get(node.id)
    if (id === undefined) return []
    const old = assetIdOf(node)
    const moved: AppNode = {
      ...node,
      id,
      position: { x: node.position.x + dx, y: node.position.y + dy },
      selected: true,
    }
    return [old === null ? moved : withAsset(moved, assetIds.get(old) ?? null)]
  })
  const edges: AppEdge[] = clip.edges.flatMap((edge) => {
    const source = nodeIds.get(edge.source)
    const target = nodeIds.get(edge.target)
    return source !== undefined && target !== undefined
      ? [{ ...edge, id: newId("e"), source, target }]
      : []
  })
  return { nodes, edges, assets: added }
}

// ── Dòng chữ đánh dấu trong bộ nhớ tạm của hệ điều hành ──────────────────────────────────────────

const MARKER = /^\[Zephyr Flow workflow:([A-Za-z0-9_-]+) · \d+ nodes?\]$/

/** Chữ ghi vào clipboard hệ điều hành khi sao chép: dán vào chỗ khác (ô ghi chú…) vẫn đọc được là gì. Chỉ có id và số node, không có nội dung. */
export function clipMarker(clip: Pick<FlowClip, "id" | "nodes">): string {
  const n = clip.nodes.length
  return `[Zephyr Flow workflow:${clip.id} · ${n} ${n === 1 ? "node" : "nodes"}]`
}

/** id bản chép nếu `text` đúng là dòng đánh dấu của extension; không phải thì null (Ctrl+V khi đó xử lý như chữ thường). */
export function readClipMarker(text: string): string | null {
  const match = MARKER.exec(text.trim())
  return match?.[1] ?? null
}
