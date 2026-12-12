// Vùng vẽ React Flow: nối dây, kéo thả node từ bảng node, thả file ảnh/video thành node mới.

import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  SelectionMode,
  useReactFlow,
  type Connection,
  type FinalConnectionState,
  type Viewport,
  type XYPosition,
} from "@xyflow/react"
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react"
import { NodeContextMenu } from "./components/NodeContextMenu"
import { PaneContextMenu } from "./components/PaneContextMenu"
import type { Tool } from "./components/Toolbar"
import { NODE_WIDTH, spotUnderPointer } from "./graph/defs"
import { canConnect, type EdgeLike } from "./graph/rules"
import { t, useCurrentLang, type Lang, type MsgKey } from "./i18n"
import { scheduleDraft, bindViewport } from "./lib/draft"
import { importMediaFile, mediaKindOf } from "./lib/media"
import { useTheme } from "./lib/theme"
import { nodeTypes } from "./nodes"
import { useWorkflow } from "./store"
import { NODE_MIME, isNodeKind, type AppNode } from "./types"
import { confirmDeleteNodes } from "./ui/confirm"
import { toast } from "./ui/toast"

type Props = {
  tool: Tool
  /** Góc nhìn đã lưu trong bản nháp. null = vừa khít với các node đang có. */
  initialViewport: Viewport | null
  /** Chạy từ menu chuột phải của một node Agent / Tạo ảnh/video. */
  onRunNode: (id: string) => void
  /** Bấm vào node (không giữ Shift/Ctrl/⌘ để chọn nhiều). */
  onNodeActivate: (node: AppNode) => void
}

// Menu trên node (áp dụng cho `ids`) hoặc menu ở vùng trống (thêm node tại `origin`, toạ độ canvas).
type MenuState = { x: number; y: number } & ({ kind: "node"; ids: string[] } | { kind: "pane"; origin: XYPosition })

const FIT_VIEW_OPTIONS = { padding: 0.2, maxZoom: 1 }

const DIRECTION_KEYS: Record<string, MsgKey> = {
  up: "flow.dir.up",
  down: "flow.dir.down",
  left: "flow.dir.left",
  right: "flow.dir.right",
}

// Chú thích mặc định của React Flow là tiếng Anh; dựng lại theo ngôn ngữ đang chọn để tooltip và trình đọc màn hình khớp giao diện.
function ariaLabelsFor(lang: Lang) {
  return {
    "node.a11yDescription.default": t("flow.nodeDefault", undefined, lang),
    "node.a11yDescription.keyboardDisabled": t("flow.nodeNoKeyboard", undefined, lang),
    "node.a11yDescription.ariaLiveMessage": ({ direction, x, y }: { direction: string; x: number; y: number }) => {
      const key = DIRECTION_KEYS[direction]
      return t("flow.nodeMoved", { direction: key ? t(key, undefined, lang) : direction, x, y }, lang)
    },
    "edge.a11yDescription.default": t("flow.edge", undefined, lang),
    "controls.ariaLabel": t("flow.controls", undefined, lang),
    "controls.zoomIn.ariaLabel": t("flow.zoomIn", undefined, lang),
    "controls.zoomOut.ariaLabel": t("flow.zoomOut", undefined, lang),
    "controls.fitView.ariaLabel": t("flow.fitView", undefined, lang),
    "controls.interactive.ariaLabel": t("flow.interactive", undefined, lang),
    "minimap.ariaLabel": t("flow.minimap", undefined, lang),
    "handle.ariaLabel": t("flow.handle", undefined, lang),
  }
}
const DELETE_KEYS = ["Backspace", "Delete"]

/** Phím Delete: hỏi trước khi xóa node (xóa riêng dây nối thì không hỏi, nối lại được ngay). */
async function confirmBeforeDelete({ nodes }: { nodes: readonly unknown[] }): Promise<boolean> {
  return nodes.length === 0 || confirmDeleteNodes(nodes.length)
}
const MULTI_SELECT_KEYS = ["Shift", "Meta", "Control"]
const SECONDARY_BUTTONS = [1, 2]
/** Kéo nút phải quá khoảng này (px) là di chuyển canvas, không mở menu khi nhả chuột. */
const RIGHT_DRAG_PX = 4

function hasPayload(e: DragEvent): boolean {
  const types = e.dataTransfer.types
  return types.includes(NODE_MIME) || types.includes("Files")
}

/** Cổng kéo ra từ đâu thì là source, cổng thả vào là target (kéo ngược thì đảo lại). */
function linkOf(state: FinalConnectionState): EdgeLike | null {
  const { fromHandle, toHandle } = state
  if (!fromHandle || !toHandle) return null
  const [source, target] =
    fromHandle.type === "source" ? [fromHandle, toHandle] : [toHandle, fromHandle]
  return {
    source: source.nodeId,
    sourceHandle: source.id ?? null,
    target: target.nodeId,
    targetHandle: target.id ?? null,
  }
}

export function Canvas({ tool, initialViewport, onRunNode, onNodeActivate }: Props) {
  const { screenToFlowPosition, getViewport } = useReactFlow()
  const theme = useTheme((s) => s.theme)
  const lang = useCurrentLang()
  const nodes = useWorkflow((s) => s.nodes)
  const edges = useWorkflow((s) => s.edges)
  // Id các node đang tắt, dưới dạng chuỗi để chỉ tính lại dây khi tập này đổi (không phải mỗi lần kéo node).
  const offKey = useWorkflow((s) => s.nodes.filter((n) => n.data.disabled === true).map((n) => n.id).join("|"))
  const onNodesChange = useWorkflow((s) => s.onNodesChange)
  const onEdgesChange = useWorkflow((s) => s.onEdgesChange)
  const connect = useWorkflow((s) => s.connect)
  const commit = useWorkflow((s) => s.commit)
  const addNode = useWorkflow((s) => s.addNode)
  const removeNodes = useWorkflow((s) => s.removeNodes)

  // Dây chạm node tắt vẽ mờ (class `edge--off`): không còn dữ liệu chảy qua. Chỉ là cách vẽ, không đụng dữ liệu dây.
  const shownEdges = useMemo(() => {
    if (offKey === "") return edges
    const off = new Set(offKey.split("|"))
    return edges.map((e) => (off.has(e.source) || off.has(e.target) ? { ...e, className: `${e.className ?? ""} edge--off`.trim() } : e))
  }, [edges, offKey])

  const [menu, setMenu] = useState<MenuState | null>(null)
  const closeMenu = useCallback(() => setMenu(null), [])

  useEffect(() => {
    bindViewport(getViewport)
    return () => bindViewport(null)
  }, [getViewport])

  const isValidConnection = useCallback((link: EdgeLike) => {
    const { nodes: currentNodes, edges: currentEdges } = useWorkflow.getState()
    return canConnect(currentNodes, currentEdges, link).ok
  }, [])

  function handleConnect(connection: Connection) {
    const result = connect(connection)
    if (!result.ok) toast(result.reason, "warn")
  }

  // Thả dây lên một cổng nhưng bị từ chối → nói lý do, thay vì lặng lẽ không làm gì.
  function handleConnectEnd(_event: MouseEvent | TouchEvent, state: FinalConnectionState) {
    if (state.isValid !== false) return
    const link = linkOf(state)
    if (!link) return
    const result = canConnect(nodes, edges, link)
    if (!result.ok) toast(result.reason, "warn")
  }

  function handleNodeContextMenu(event: ReactMouseEvent, node: AppNode) {
    // Bấm chuột phải trong ô nhập thì để trình duyệt hiện menu gốc (copy / dán…).
    if (event.target instanceof Element && event.target.closest("textarea, input, select")) return
    event.preventDefault()
    const { nodes: current, selectOnly } = useWorkflow.getState()
    const selectedIds = current.filter((n) => n.selected).map((n) => n.id)
    // Node nằm trong nhóm đang chọn thì menu áp dụng cho cả nhóm; không thì chọn riêng node này.
    const ids = node.selected && selectedIds.length > 1 ? selectedIds : [node.id]
    if (!node.selected) selectOnly([node.id])
    setMenu({ kind: "node", x: event.clientX, y: event.clientY, ids })
  }

  // Chuột phải vào VÙNG TRỐNG (đúng lớp nền, không phải node / dây / nút điều khiển) → menu thêm node tại chỗ bấm.
  // Phải bắt ở khung ngoài: kéo bằng nút phải đang là thao tác di chuyển canvas nên React Flow tự nuốt `onPaneContextMenu`.
  const rightDown = useRef<{ x: number; y: number } | null>(null)

  function handleCanvasContextMenu(event: ReactMouseEvent) {
    if (!(event.target instanceof Element) || !event.target.classList.contains("react-flow__pane")) return
    event.preventDefault()
    // Nút phải vừa kéo canvas (Windows / Linux báo contextmenu lúc nhả chuột) thì đó là di chuyển, không phải mở menu.
    const down = rightDown.current
    rightDown.current = null
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > RIGHT_DRAG_PX) return
    setMenu({ kind: "pane", x: event.clientX, y: event.clientY, origin: screenToFlowPosition({ x: event.clientX, y: event.clientY }) })
  }

  // Chuột phải vào khung nét đứt bao quanh nhóm node đang chọn (kể cả khoảng trống giữa các node trong khung) → menu áp dụng cho cả nhóm.
  // Không có hàm này thì trình duyệt hiện menu gốc ("Quay lại / Tải lại / In…") và không có đường nào sao chép nhóm.
  function handleSelectionContextMenu(event: ReactMouseEvent, selected: AppNode[]) {
    if (event.target instanceof Element && event.target.closest("textarea, input, select")) return
    event.preventDefault()
    const down = rightDown.current
    rightDown.current = null
    if (down && Math.hypot(event.clientX - down.x, event.clientY - down.y) > RIGHT_DRAG_PX) return
    if (selected.length === 0) return
    setMenu({ kind: "node", x: event.clientX, y: event.clientY, ids: selected.map((n) => n.id) })
  }

  function handleCanvasPointerDown(event: ReactPointerEvent) {
    rightDown.current = event.button === 2 ? { x: event.clientX, y: event.clientY } : null
  }

  function handleNodeClick(event: ReactMouseEvent, node: AppNode) {
    // Shift/Ctrl/⌘ + bấm là chọn nhiều node, không phải mở thẻ chi tiết.
    if (event.shiftKey || event.metaKey || event.ctrlKey) return
    onNodeActivate(node)
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (!hasPayload(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = "copy"
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    const origin = screenToFlowPosition({ x: e.clientX, y: e.clientY })

    const kind = e.dataTransfer.getData(NODE_MIME)
    if (isNodeKind(kind)) {
      e.preventDefault()
      addNode(kind, spotUnderPointer(kind, origin))
      return
    }

    const files = Array.from(e.dataTransfer.files).filter((file) => mediaKindOf(file) !== null)
    if (files.length === 0) return
    e.preventDefault()
    const width = NODE_WIDTH
    files.forEach((file, index) => {
      const position: XYPosition = {
        x: origin.x - width / 2 + index * 28,
        y: origin.y - 24 + index * 28,
      }
      const node = addNode("media", position, false)
      void importMediaFile(node.id, file).then((ok) => {
        if (!ok) removeNodes([node.id]) // file hỏng thì bỏ luôn node rỗng vừa tạo
      })
    })
  }

  // Chốt một lần lúc mở. Không được để `fitView` bật khi canvas còn trống: React Flow xếp nó vào
  // hàng đợi và chạy ngay khi node đầu tiên xuất hiện, làm canvas tự dịch mỗi lần thả node đầu.
  const [hadNodesOnOpen] = useState(() => useWorkflow.getState().nodes.length > 0)
  const viewportProps = initialViewport
    ? { defaultViewport: initialViewport }
    : hadNodesOnOpen
      ? { fitView: true, fitViewOptions: FIT_VIEW_OPTIONS }
      : {}

  return (
    <>
      <ReactFlow
        className={`canvas canvas--${tool}`}
        nodes={nodes}
        edges={shownEdges}
        nodeTypes={nodeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={handleConnect}
        onConnectEnd={handleConnectEnd}
        isValidConnection={isValidConnection}
        onNodeDragStop={commit}
        onSelectionDragStop={commit}
        onBeforeDelete={confirmBeforeDelete}
        onDelete={commit}
        onNodeContextMenu={handleNodeContextMenu}
        onSelectionContextMenu={handleSelectionContextMenu}
        onContextMenu={handleCanvasContextMenu}
        onPointerDownCapture={handleCanvasPointerDown}
        onNodeClick={handleNodeClick}
        onMove={closeMenu}
        onMoveEnd={scheduleDraft}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        forceColorMode={theme}
        ariaLabelConfig={ariaLabelsFor(lang)}
        minZoom={0.25}
        maxZoom={2}
        panOnScroll
        panOnDrag={tool === "pan" ? true : SECONDARY_BUTTONS}
        selectionOnDrag={tool === "select"}
        selectionMode={SelectionMode.Partial}
        deleteKeyCode={DELETE_KEYS}
        multiSelectionKeyCode={MULTI_SELECT_KEYS}
        nodeDragThreshold={3}
        connectionRadius={24}
        attributionPosition="bottom-left"
        {...viewportProps}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.2} />
        <Controls position="bottom-right" showInteractive={false} />
      </ReactFlow>
      {menu?.kind === "node" ? (
        <NodeContextMenu x={menu.x} y={menu.y} ids={menu.ids} onClose={closeMenu} onRun={onRunNode} />
      ) : null}
      {menu?.kind === "pane" ? <PaneContextMenu x={menu.x} y={menu.y} origin={menu.origin} onClose={closeMenu} /> : null}
    </>
  )
}
