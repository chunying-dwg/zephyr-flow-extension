// Gom đầu vào của node Agent thành "kế hoạch render". Hàm thuần.
//
// Luồng: Lời nhắc (+ Ảnh/Video tham chiếu) → Agent → Tạo ảnh/video.
//   - Agent là nơi RENDER: ghép lời nhắc từ các node Lời nhắc nối vào, rồi gọi API của hãng sở hữu model (Kling AI / Google Gemini).
//   - node Tạo ảnh/video chỉ NHẬN kết quả: mỗi node Tạo ảnh/video mà Agent nối tới nhận một kết quả riêng (một lượt gọi API mỗi node).

import { DEFAULT_AGENT_DATA, type AppEdge, type AppNode, type MediaKind, type RefImage, type Ratio } from "../types"

/** Yêu cầu sinh cho MỘT node Tạo ảnh/video: định dạng của chính node đó, khung + thời lượng + lời nhắc của Agent. */
export type RunRequest = {
  /** id node Tạo ảnh/video sẽ nhận kết quả. */
  node: string
  mode: MediaKind
  ratio: Ratio
  /** Giây; chỉ dùng khi `mode` là video. */
  duration: number
  prompt: string
  /** Ảnh tham chiếu đã chuẩn bị (chỉ khi model của node này nhận được; xem `GenModelSpec.maxRefImages`). */
  refs?: RefImage[]
}

/** Một ảnh/video tham chiếu có nội dung nối vào cổng tham chiếu của Agent. `kind` null = bản lưu cũ không ghi loại (coi như ảnh). */
export type RefItem = {
  /** id node nguồn (node Ảnh/Video hoặc node Tạo ảnh/video đã có kết quả). */
  node: string
  assetId: string
  kind: MediaKind | null
  /** Tên file của node Ảnh/Video; rỗng với kết quả đã sinh. */
  name: string
}

/** Tách tham chiếu theo loại, giữ thứ tự dây: ảnh đánh số `@image_1…` theo đúng thứ tự này. Video không được gửi (Kling chỉ nhận video qua URL công khai). */
export function splitRefs(items: readonly RefItem[]): { images: RefItem[]; videos: RefItem[] } {
  return {
    images: items.filter((item) => item.kind !== "video"),
    videos: items.filter((item) => item.kind === "video"),
  }
}

/** Một node Tạo ảnh/video mà Agent nối tới (khung và thời lượng là của Agent, xem `AgentPlan`). */
export type AgentTargetNode = { id: string; mode: MediaKind }

export type AgentPlan = {
  node: string
  /** Khung (tỷ lệ) của Agent: mọi node Tạo ảnh/video nó nối tới nhận đúng khung này. */
  ratio: Ratio
  /** Thời lượng video (giây) của Agent. */
  duration: number
  /** Lời nhắc sẽ gửi đi: chữ của mọi node Lời nhắc nối vào cổng văn bản (theo thứ tự dây), cách nhau một dòng trống (đoạn trùng chỉ giữ một). Rỗng = chưa có chữ nào. */
  prompt: string
  /** Số node Lời nhắc nối vào (không trùng, kể cả node đang để trống). */
  promptNodes: number
  /** Các node Tạo ảnh/video nhận kết quả (theo thứ tự dây, không trùng). */
  targets: AgentTargetNode[]
  /** Số ảnh / video tham chiếu có nội dung nối vào cổng tham chiếu (= `refItems.length`). */
  refs: number
  /** Các tham chiếu có nội dung theo thứ tự dây, không trùng node. Chỉ ảnh được gửi đi (xem `splitRefs`). */
  refItems: RefItem[]
}

export function planAgentRun(
  nodes: readonly AppNode[],
  edges: readonly AppEdge[],
  id: string
): AgentPlan | null {
  const node = nodes.find((n) => n.id === id)
  if (!node || node.type !== "agent") return null

  const byId = new Map(nodes.map((n) => [n.id, n]))
  const promptNodes = new Set<string>()
  const prompts = new Set<string>()
  const targets: AgentTargetNode[] = []
  const refItems: RefItem[] = []
  const refNodes = new Set<string>()

  for (const edge of edges) {
    if (edge.source === id) {
      const target = byId.get(edge.target)
      if (target?.type === "generate" && !targets.some((t) => t.id === target.id)) {
        targets.push({ id: target.id, mode: target.data.mode })
      }
      continue
    }
    if (edge.target !== id) continue
    const source = byId.get(edge.source)
    if (!source) continue

    if (edge.targetHandle === "text") {
      if (source.type !== "prompt" || promptNodes.has(source.id)) continue
      promptNodes.add(source.id)
      const text = source.data.text.trim()
      if (text) prompts.add(text)
    } else if (edge.targetHandle === "refs") {
      // Ảnh/video của node Ảnh/Video, hoặc kết quả đã sinh của node Tạo ảnh/video (chưa sinh thì chưa có gì để gửi).
      if (refNodes.has(source.id)) continue
      if (source.type === "media" && source.data.assetId !== null) {
        refNodes.add(source.id)
        refItems.push({ node: source.id, assetId: source.data.assetId, kind: source.data.kind, name: source.data.name })
      } else if (source.type === "generate" && source.data.result) {
        refNodes.add(source.id)
        refItems.push({ node: source.id, assetId: source.data.result.assetId, kind: source.data.result.kind, name: "" })
      }
    }
  }

  return {
    node: id,
    ratio: node.data.ratio,
    duration: node.data.duration,
    prompt: [...prompts].join("\n\n"),
    promptNodes: promptNodes.size,
    targets,
    refs: refItems.length,
    refItems,
  }
}

/** Khung (tỷ lệ) của một node Tạo ảnh/video = khung của Agent nối vào nó; chưa nối Agent nào thì khung mặc định của Agent mới. */
export function frameRatioOf(nodes: readonly AppNode[], edges: readonly AppEdge[], id: string): Ratio {
  const agent = agentsOf(nodes, edges, id)[0]
  const node = agent === undefined ? undefined : nodes.find((n) => n.id === agent)
  return node?.type === "agent" ? node.data.ratio : DEFAULT_AGENT_DATA.ratio
}

/** Các node Agent nối vào cổng của một node Tạo ảnh/video (theo thứ tự dây, không trùng). */
export function agentsOf(nodes: readonly AppNode[], edges: readonly AppEdge[], id: string): string[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const agents: string[] = []
  for (const edge of edges) {
    if (edge.target !== id) continue
    const source = byId.get(edge.source)
    if (source?.type === "agent" && !agents.includes(source.id)) agents.push(source.id)
  }
  return agents
}

/**
 * Thứ tự chạy cả dự án: chỉ các node Agent (node Tạo ảnh/video nhận kết quả từ Agent nên không tự chạy); Agent nguồn luôn chạy trước
 * Agent nhận (kết quả của node Tạo ảnh/video có thể làm ảnh tham chiếu cho một Agent sau).
 * Trong cùng một lớp giữ thứ tự node của dự án. Có vòng lặp thì bỏ qua cạnh gây vòng thay vì lặp vô hạn.
 */
export function runOrder(nodes: readonly AppNode[], edges: readonly AppEdge[]): string[] {
  const runnable = new Set(nodes.filter((n) => n.type === "agent").map((n) => n.id))
  const incoming = new Map<string, string[]>()
  for (const node of nodes) incoming.set(node.id, [])
  for (const edge of edges) incoming.get(edge.target)?.push(edge.source)

  const order: string[] = []
  const state = new Map<string, "visiting" | "done">()
  function visit(id: string): void {
    if (state.has(id)) return
    state.set(id, "visiting")
    for (const source of incoming.get(id) ?? []) visit(source)
    state.set(id, "done")
    if (runnable.has(id)) order.push(id)
  }
  for (const node of nodes) visit(node.id)
  return order
}
