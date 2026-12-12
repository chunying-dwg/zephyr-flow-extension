// Trạng thái workflow (zustand). React Flow chạy ở chế độ "controlled": nodes/edges nằm ở đây,
// React Flow báo thay đổi qua onNodesChange / onEdgesChange.
//
// Undo/redo: `commit()` chốt trạng thái hiện tại thành một mốc. Chỉ gọi ở cuối một thao tác
// (thả node, nối dây, xóa, thêm, rời ô nhập) — KHÔNG gọi giữa lúc kéo hay gõ từng phím.

import {
  addEdge,
  type Connection,
  type EdgeChangeset,
  type NodeChangeset,
  type XYPosition,
} from "@xyflow/react"
import { create } from "zustand"
import { arrange } from "./graph/arrange"
import { newId, nodeWidth } from "./graph/defs"
import type { Placed } from "./graph/clipboard"
import { withDisabled } from "./graph/disabled"
import {
  createHistory,
  currentEntry,
  pushHistory,
  redoHistory,
  undoHistory,
  type History,
} from "./graph/history"
import { ESTIMATED_HEIGHT } from "./graph/layout"
import { canConnect, edgeKind, type ConnectResult } from "./graph/rules"
import { t, useLang, type Lang } from "./i18n"
import { videoUrlLabel } from "./lib/ref-videos"
import {
  decorateEdges,
  sanitizeSnapshot,
  serializeSnapshot,
  toSnapshot,
  type Snapshot,
} from "./graph/snapshot"
import {
  DEFAULT_AGENT_DATA,
  DEFAULT_PROJECT,
  type AppEdge,
  type AppNode,
  type DataOf,
  type MediaKind,
  type MediaNodeData,
  type NodeKind,
  type ProjectDefaults,
} from "./types"

/** Tên dự án khi chưa đặt: theo ngôn ngữ đang chọn (hoặc `lang` chỉ định). Tên đã lưu của người dùng không bị dịch. */
export function defaultName(lang?: Lang): string {
  return t("project.defaultName", undefined, lang)
}

/** Bản nhân bản lệch xuống phải để nhìn thấy đó là một node mới, không chồng khít lên bản gốc. */
const CLONE_OFFSET = 40

/** Dự án đang mở. `id` = null khi chưa từng bấm Lưu. */
export type Session = { id: string | null; name: string; dirty: boolean }
/** Ảnh/video dạng data URL, tách khỏi graph để mốc undo không phải copy file. */
export type Assets = Record<string, string>

export type LoadPayload = { snapshot: Snapshot; assets: Assets; session: Session }

type WorkflowState = {
  nodes: AppNode[]
  edges: AppEdge[]
  assets: Assets
  /** Tăng mỗi khi tập ảnh/video đổi — để bản nháp biết có cần ghi lại phần nặng không. */
  assetsRev: number
  session: Session
  /** Mặc định của dự án (định dạng, thiết lập sinh) — node Tạo ảnh/video mới lấy định dạng theo. */
  defaults: ProjectDefaults
  history: History

  onNodesChange: (changes: NodeChangeset<AppNode>) => void
  onEdgesChange: (changes: EdgeChangeset<AppEdge>) => void
  connect: (connection: Connection) => ConnectResult
  addNode: (kind: NodeKind, position: XYPosition, commit?: boolean) => AppNode
  removeNodes: (ids: string[]) => void
  updateNodeData: <K extends NodeKind>(id: string, kind: K, patch: Partial<DataOf[K]>) => void
  attachMedia: (id: string, media: { dataUrl: string; kind: MediaKind; name: string }) => void
  /** Gắn video tham chiếu bằng URL công khai (đã qua `parseRefVideoUrl`) vào node Ảnh/Video, thay nội dung cũ. */
  attachVideoUrl: (id: string, url: string) => void
  /** Xóa nội dung node Ảnh/Video (ảnh, video hoặc URL) về trạng thái trống. */
  clearMedia: (id: string) => void
  /** Lưu ảnh/video vừa sinh vào node Tạo ảnh/video (thay kết quả cũ nếu có). */
  attachResult: (id: string, result: { dataUrl: string; kind: MediaKind }) => void
  selectAll: () => void
  /** Chọn đúng các node này (bỏ chọn mọi thứ khác). */
  selectOnly: (ids: string[]) => void
  /** Tắt (`true`) / bật (`false`) các node này; ghi một mốc undo. Trả về số node thực sự đổi trạng thái. */
  setNodesDisabled: (ids: string[], disabled: boolean) => number
  /** Nhân bản node (kèm dây nối giữa chính chúng). Trả về id các node mới, đã được chọn. */
  cloneNodes: (ids: string[]) => string[]
  /**
   * Đặt nhóm node đã dán (id mới, xem `materialize`) vào dự án: bỏ chọn cái cũ, chọn nhóm mới, thêm ảnh/video chưa có; ghi một mốc undo.
   * Trả về id các node mới.
   */
  pasteNodes: (placed: Placed) => string[]
  /** Xếp lại toàn bộ node theo chiều dây nối. Trả về true nếu có node đổi chỗ. */
  arrangeNodes: () => boolean
  commit: () => void
  undo: () => void
  redo: () => void
  clear: () => void
  load: (payload: LoadPayload) => void
  rename: (name: string) => void
  /** `dirty` = true khi người dùng vẫn đang sửa trong lúc ghi (tự lưu): bản vừa ghi chưa phải bản mới nhất. */
  markSaved: (id: string, name: string, dirty?: boolean) => void
  serialize: () => { snapshot: Snapshot; assets: Assets }
}

function createNode(kind: NodeKind, position: XYPosition, defaults: ProjectDefaults): AppNode {
  const id = newId("n")
  switch (kind) {
    case "media":
      return { id, type: "media", position, data: { assetId: null, kind: null, name: "" } }
    case "prompt":
      return { id, type: "prompt", position, data: { text: "" } }
    case "agent":
      return { id, type: "agent", position, data: { ...DEFAULT_AGENT_DATA } }
    case "generate":
      return { id, type: "generate", position, data: { mode: defaults.mode } }
  }
}

function mergeData<K extends NodeKind>(node: AppNode, patch: Partial<DataOf[K]>): AppNode {
  // Ép kiểu có chủ đích: caller đã kiểm tra `node.type === kind` và `patch` cùng kiểu với data
  // của kind đó; TypeScript không tự suy ra được mối liên hệ giữa hai điều này qua union.
  return { ...node, data: { ...node.data, ...patch } } as AppNode
}

/** Thay hẳn `data` của một node Ảnh/Video (khác `updateNodeData`: không gộp, nên bỏ được trường cũ như `url`). */
function replaceMediaData(
  set: (fn: (s: WorkflowState) => Partial<WorkflowState>) => void,
  id: string,
  data: MediaNodeData
): void {
  set((s) => ({
    nodes: s.nodes.map((n) => (n.id === id && n.type === "media" ? { ...n, data } : n)),
    session: markDirty(s.session),
  }))
}

function markDirty(session: Session): Session {
  return session.dirty ? session : { ...session, dirty: true }
}

const EMPTY_SNAPSHOT = serializeSnapshot({ nodes: [], edges: [] })

/** Dựng lại nodes/edges từ một mốc lịch sử. */
function restore(history: History): Pick<WorkflowState, "history" | "nodes" | "edges"> {
  const snapshot = sanitizeSnapshot(JSON.parse(currentEntry(history)))
  return { history, nodes: snapshot.nodes, edges: decorateEdges(snapshot.nodes, snapshot.edges) }
}

export const useWorkflow = create<WorkflowState>()((set, get) => ({
  nodes: [],
  edges: [],
  assets: {},
  assetsRev: 0,
  session: { id: null, name: defaultName(), dirty: false },
  defaults: DEFAULT_PROJECT,
  history: createHistory(EMPTY_SNAPSHOT),

  // React Flow 13: onNodesChange nhận một NodeChangeset (không còn là mảng); applyTo trả mảng mới.
  onNodesChange: (changes) => set((s) => ({ nodes: changes.applyTo(s.nodes) })),
  onEdgesChange: (changes) => set((s) => ({ edges: changes.applyTo(s.edges) })),

  connect: (connection) => {
    const { nodes, edges } = get()
    const result = canConnect(nodes, edges, connection)
    if (!result.ok) return result
    const kind = edgeKind(nodes, connection)
    const edge: AppEdge = {
      id: newId("e"),
      source: connection.source,
      target: connection.target,
      sourceHandle: connection.sourceHandle,
      targetHandle: connection.targetHandle,
      ...(kind ? { className: `edge--${kind}` } : {}),
    }
    set({ edges: addEdge(edge, edges) })
    get().commit()
    return result
  },

  addNode: (kind, position, commit = true) => {
    const node: AppNode = { ...createNode(kind, position, get().defaults), selected: true }
    set((s) => ({
      nodes: [...s.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), node],
      edges: s.edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
    }))
    if (commit) get().commit()
    return node
  },

  removeNodes: (ids) => {
    const gone = new Set(ids)
    set((s) => ({
      nodes: s.nodes.filter((n) => !gone.has(n.id)),
      edges: s.edges.filter((e) => !gone.has(e.source) && !gone.has(e.target)),
    }))
    get().commit()
  },

  updateNodeData: (id, kind, patch) =>
    set((s) => ({
      nodes: s.nodes.map((n) =>
        n.id === id && n.type === kind ? mergeData<typeof kind>(n, patch) : n
      ),
      session: markDirty(s.session),
    })),

  attachMedia: (id, media) => {
    const assetId = newId("a")
    set((s) => ({ assets: { ...s.assets, [assetId]: media.dataUrl }, assetsRev: s.assetsRev + 1 }))
    // Thay cả `data` (không gộp): đổi sang file thì URL cũ phải mất, nếu không node mang cả hai.
    replaceMediaData(set, id, { assetId, kind: media.kind, name: media.name, addedAt: Date.now() })
    get().commit()
  },

  attachVideoUrl: (id, url) => {
    replaceMediaData(set, id, { assetId: null, kind: "video", name: videoUrlLabel(url), url, addedAt: Date.now() })
    get().commit()
  },

  clearMedia: (id) => {
    replaceMediaData(set, id, { assetId: null, kind: null, name: "" })
    get().commit()
  },

  attachResult: (id, result) => {
    const assetId = newId("a")
    set((s) => ({ assets: { ...s.assets, [assetId]: result.dataUrl }, assetsRev: s.assetsRev + 1 }))
    get().updateNodeData(id, "generate", { result: { assetId, kind: result.kind } })
    get().commit()
  },

  selectAll: () => set((s) => ({ nodes: s.nodes.map((n) => ({ ...n, selected: true })) })),

  selectOnly: (ids) => {
    const keep = new Set(ids)
    set((s) => ({
      nodes: s.nodes.map((n) => ((n.selected ?? false) === keep.has(n.id) ? n : { ...n, selected: keep.has(n.id) })),
      edges: s.edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
    }))
  },

  setNodesDisabled: (ids, disabled) => {
    const picked = new Set(ids)
    let changed = 0
    const nodes = get().nodes.map((n) => {
      if (!picked.has(n.id)) return n
      const next = withDisabled(n, disabled)
      if (next !== n) changed += 1
      return next
    })
    if (changed === 0) return 0
    set({ nodes })
    get().commit()
    return changed
  },

  cloneNodes: (ids) => {
    const { nodes, edges } = get()
    const picked = nodes.filter((n) => ids.includes(n.id))
    if (picked.length === 0) return []

    const idMap = new Map(picked.map((n) => [n.id, newId("n")]))
    const copies: AppNode[] = toSnapshot(picked, []).nodes.flatMap((n) => {
      const id = idMap.get(n.id)
      if (!id) return []
      const position = { x: n.position.x + CLONE_OFFSET, y: n.position.y + CLONE_OFFSET }
      return [{ ...n, id, position, selected: true }]
    })
    // Dây nối giữa hai node cùng được nhân bản thì nhân bản theo; dây ra ngoài nhóm thì bỏ.
    const innerEdges = toSnapshot([], edges).edges.flatMap((e) => {
      const source = idMap.get(e.source)
      const target = idMap.get(e.target)
      return source && target ? [{ ...e, id: newId("e"), source, target }] : []
    })

    set((s) => ({
      nodes: [...s.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies],
      edges: [
        ...s.edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
        ...decorateEdges(copies, innerEdges),
      ],
    }))
    get().commit()
    return copies.map((n) => n.id)
  },

  pasteNodes: ({ nodes: copies, edges: innerEdges, assets: added }) => {
    if (copies.length === 0) return []
    const hasNew = Object.keys(added).length > 0
    set((s) => ({
      nodes: [...s.nodes.map((n) => (n.selected ? { ...n, selected: false } : n)), ...copies],
      edges: [
        ...s.edges.map((e) => (e.selected ? { ...e, selected: false } : e)),
        ...decorateEdges(copies, innerEdges),
      ],
      ...(hasNew ? { assets: { ...s.assets, ...added }, assetsRev: s.assetsRev + 1 } : {}),
    }))
    get().commit()
    return copies.map((n) => n.id)
  },

  arrangeNodes: () => {
    const { nodes, edges } = get()
    const positions = arrange(
      nodes.map((n) => ({
        id: n.id,
        x: n.position.x,
        y: n.position.y,
        // Chưa đo (vừa tạo, chưa render) thì dùng kích thước ước lượng.
        width: n.measured?.width ?? nodeWidth(n.type),
        height: n.measured?.height ?? n.height ?? ESTIMATED_HEIGHT[n.type],
      })),
      edges
    )
    let moved = false
    const next = nodes.map((n) => {
      const to = positions.get(n.id)
      if (!to || (to.x === n.position.x && to.y === n.position.y)) return n
      moved = true
      return { ...n, position: to }
    })
    if (!moved) return false
    set({ nodes: next })
    get().commit()
    return true
  },

  commit: () =>
    set((s) => {
      const history = pushHistory(s.history, serializeSnapshot(toSnapshot(s.nodes, s.edges)))
      if (history === s.history) return s
      return { history, session: markDirty(s.session) }
    }),

  undo: () => {
    const history = undoHistory(get().history)
    if (history) set((s) => ({ ...restore(history), session: markDirty(s.session) }))
  },

  redo: () => {
    const history = redoHistory(get().history)
    if (history) set((s) => ({ ...restore(history), session: markDirty(s.session) }))
  },

  clear: () => {
    set({ nodes: [], edges: [] })
    get().commit()
  },

  load: ({ snapshot, assets, session }) => {
    const edges = decorateEdges(snapshot.nodes, snapshot.edges)
    set((s) => ({
      nodes: snapshot.nodes,
      edges,
      assets: { ...assets },
      assetsRev: s.assetsRev + 1,
      session,
      defaults: snapshot.defaults ?? DEFAULT_PROJECT,
      history: createHistory(serializeSnapshot(toSnapshot(snapshot.nodes, edges))),
    }))
  },

  rename: (name) => set((s) => ({ session: { ...s.session, name, dirty: true } })),

  markSaved: (id, name, dirty = false) => set({ session: { id, name, dirty } }),

  /** Bản để lưu: graph + chỉ những ảnh/video còn được node nào đó dùng. */
  serialize: () => {
    const { nodes, edges, assets, defaults } = get()
    const used: Assets = {}
    for (const node of nodes) {
      // Ảnh/video của node Ảnh/Video và kết quả đã sinh của node Tạo ảnh/video: cùng nằm trong kho `assets`.
      const assetId =
        node.type === "media" ? node.data.assetId : node.type === "generate" ? (node.data.result?.assetId ?? null) : null
      if (!assetId) continue
      const url = assets[assetId]
      if (url) used[assetId] = url
    }
    return { snapshot: toSnapshot(nodes, edges, defaults), assets: used }
  },
}))

// Đổi ngôn ngữ thì dự án CHƯA LƯU vẫn mang tên mặc định của ngôn ngữ cũ ("Dự án mới") được đổi theo ("New project").
// Chỉ đụng khi đúng là tên mặc định chưa ai sửa; tên người dùng tự đặt giữ nguyên, và không đánh dấu "chưa lưu".
useLang.subscribe((state, prev) => {
  if (state.lang === prev.lang) return
  const { session } = useWorkflow.getState()
  if (session.id === null && session.name === defaultName(prev.lang)) {
    useWorkflow.setState({ session: { ...session, name: defaultName(state.lang) } })
  }
})
