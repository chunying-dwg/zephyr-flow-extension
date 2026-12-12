import { ReactFlowProvider, useReactFlow, type Viewport } from "@xyflow/react"
import { useCallback, useEffect, useRef, useState } from "react"
import { AgentPanel } from "./components/AgentPanel"
import { Canvas } from "./Canvas"
import { OpenDialog } from "./components/OpenDialog"
import { SettingsDialog } from "./components/SettingsDialog"
import { Toast } from "./components/Toast"
import { FileToolbar } from "./components/FileToolbar"
import { Toolbar, type Tool } from "./components/Toolbar"
import { NameIsland } from "./components/NameIsland"
import { NewWorkflowDialog, type NewWorkflowInput } from "./components/NewWorkflowDialog"
import { newId, nodeWidth } from "./graph/defs"
import { ESTIMATED_HEIGHT, findFreeSpot } from "./graph/layout"
import { useT } from "./i18n"
import { startProjectAutosave } from "./lib/autosave"
import { flushDraft, markAssetsSaved, startDraftAutosave } from "./lib/draft"
import { isContextLost, reportContextLost } from "./lib/extension-context"
import { saveProject } from "./lib/save-project"
import { log } from "./lib/logs"
import { PROGRESS_LABELS, progressOf, useRuns, type RunStatus } from "./lib/runs"
import { runNode, runProject } from "./lib/run-engine"
import { loadDraft, removeLegacyKeys, type SavedWorkflow } from "./lib/storage"
import { defaultName, useWorkflow, type LoadPayload } from "./store"
import type { AppNode, NodeKind } from "./types"
import { toast } from "./ui/toast"

/** Lề (px màn hình) chừa cho hai thanh công cụ trái/phải, đảo tên ở đáy và các nút điều khiển. */
// right = bề rộng thanh icon bên phải (52px + lề 16px) + khe nhỏ; lớn hơn nữa thì hàng đầu không đủ chỗ cho 3 node.
// top = chừa chỗ cho tiêu đề node (nằm ngoài, cao 28px phía trên thẻ node); bottom = đảo tên (cao 44px + lề 16px).
const VIEW_INSET = { left: 100, top: 48, right: 76, bottom: 72 }

/** Phím tắt không được cướp phím khi người dùng đang gõ. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type BootState = { status: "loading" } | { status: "ready"; viewport: Viewport | null }

function Editor() {
  const t = useT() // t dùng được trong các callback bên dưới: nó đọc ngôn ngữ hiện tại lúc gọi
  const { screenToFlowPosition, fitView, getViewport, setViewport } = useReactFlow()
  const [boot, setBoot] = useState<BootState>({ status: "loading" })
  const [tool, setTool] = useState<Tool>("select")
  const [openDialog, setOpenDialog] = useState(false)
  const [newDialog, setNewDialog] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // Agent đang mở thẻ chi tiết (null = đóng).
  const [agentId, setAgentId] = useState<string | null>(null)
  const stageRef = useRef<HTMLElement>(null)
  const nodeCount = useWorkflow((s) => s.nodes.length)

  // Nạp bản nháp rồi mới bật tự lưu — bật trước sẽ ghi đè bản nháp bằng canvas trống.
  useEffect(() => {
    let cancelled = false
    let stopAutosave: (() => void) | undefined

    // Bản cũ dùng Runway; khóa đó không còn dùng ở đâu nên xóa khỏi máy (không chặn việc mở editor nếu xóa lỗi).
    removeLegacyKeys().catch(() => undefined)

    loadDraft()
      .then((draft) => {
        if (cancelled) return
        if (draft) {
          useWorkflow.getState().load({
            snapshot: draft.snapshot,
            assets: draft.assets,
            session: draft.session,
          })
          const { nodes, edges } = useWorkflow.getState()
          log.info(t("app.draftRestored", { name: draft.session.name }), { nodes: nodes.length, edges: edges.length })
        }
        markAssetsSaved(useWorkflow.getState().assetsRev)
        const stopDraft = startDraftAutosave()
        const stopProject = startProjectAutosave()
        stopAutosave = () => {
          stopDraft()
          stopProject()
        }
        setBoot({ status: "ready", viewport: draft?.viewport ?? null })
      })
      .catch((error: unknown) => {
        if (cancelled) return
        toast(t("app.draftFail", { error: errorMessage(error) }), "error")
        setBoot({ status: "ready", viewport: null })
      })

    return () => {
      cancelled = true
      stopAutosave?.()
    }
  }, [])

  const fitSoon = useCallback(() => {
    setTimeout(() => void fitView({ padding: 0.2, maxZoom: 1 }), 0)
  }, [fitView])

  // Đặt node mới vào chỗ trống đầu tiên trong vùng đang nhìn thấy (lưới, từ trái sang phải).
  const addNodeInView = useCallback(
    (kind: NodeKind) => {
      // Tính theo khung vùng làm việc (không phải cả cửa sổ), vì vùng này có thể không trùng với cửa sổ.
      const stage = stageRef.current?.getBoundingClientRect()
      const stageLeft = stage?.left ?? 0
      const stageTop = stage?.top ?? 0
      const stageRight = stage?.right ?? window.innerWidth
      const stageBottom = stage?.bottom ?? window.innerHeight
      const topLeft = screenToFlowPosition({ x: stageLeft + VIEW_INSET.left, y: stageTop + VIEW_INSET.top })
      const bottomRight = screenToFlowPosition({
        x: stageRight - VIEW_INSET.right,
        y: stageBottom - VIEW_INSET.bottom,
      })
      const { nodes, addNode } = useWorkflow.getState()
      const taken = nodes.map((node) => ({
        x: node.position.x,
        y: node.position.y,
        width: node.measured?.width ?? nodeWidth(node.type),
        height: node.measured?.height ?? node.height ?? ESTIMATED_HEIGHT[node.type],
      }))
      const spot = findFreeSpot(
        { x: topLeft.x, y: topLeft.y, width: bottomRight.x - topLeft.x },
        { width: nodeWidth(kind), height: ESTIMATED_HEIGHT[kind] },
        taken
      )
      addNode(kind, spot)
    },
    [screenToFlowPosition]
  )

  const confirmDiscard = useCallback((): boolean => {
    return !useWorkflow.getState().session.dirty || confirm(t("app.confirmDiscard"))
  }, [])

  const loadPayload = useCallback(
    (payload: LoadPayload, runs?: Record<string, RunStatus>) => {
      useWorkflow.getState().load(payload)
      // Sang dự án khác: tiến trình và thẻ Agent của dự án cũ không còn ý nghĩa.
      useRuns.getState().reset(runs)
      setAgentId(null)
      fitSoon()
    },
    [fitSoon]
  )

  const persist = useCallback(async (id: string, name: string) => {
    try {
      await saveProject(id, name)
      void flushDraft()
      toast(t("app.saved", { name }))
    } catch (error) {
      if (isContextLost(error)) reportContextLost()
      else toast(t("common.saveFailed", { error: errorMessage(error) }), "error")
    }
  }, [])

  const save = useCallback(() => {
    const { session } = useWorkflow.getState()
    void persist(session.id ?? newId("w"), session.name.trim() || defaultName())
  }, [persist])

  const saveAs = useCallback(() => {
    const { session } = useWorkflow.getState()
    const input = prompt(t("app.saveAsPrompt"), session.name)
    if (input === null) return
    void persist(newId("w"), input.trim() || defaultName())
  }, [persist])

  const reset = useCallback(() => {
    if (useWorkflow.getState().nodes.length === 0) return
    if (!confirm(t("app.resetConfirm"))) return
    useWorkflow.getState().clear()
  }, [])

  const openWorkflow = useCallback(
    (workflow: SavedWorkflow) => {
      if (!confirmDiscard()) return
      setOpenDialog(false)
      log.info(t("app.opened", { name: workflow.name }), {
        nodes: workflow.snapshot.nodes.length,
        edges: workflow.snapshot.edges.length,
      })
      loadPayload(
        {
          snapshot: workflow.snapshot,
          assets: workflow.assets,
          session: { id: workflow.id, name: workflow.name, dirty: false },
        },
        workflow.runs
      )
    },
    [confirmDiscard, loadPayload]
  )

  // Mở hộp thoại tạo mới (đóng hộp thoại Mở nếu đang mở). Hỏi bỏ thay đổi chưa lưu khi bấm Tạo, không phải lúc mở.
  const openNewDialog = useCallback(() => {
    setOpenDialog(false)
    setNewDialog(true)
  }, [])

  const createWorkflow = useCallback(
    ({ name, mode, gen }: NewWorkflowInput) => {
      if (!confirmDiscard()) return
      setNewDialog(false)
      log.info(t("app.created", { name }), { mode, ...gen })
      loadPayload({
        snapshot: { nodes: [], edges: [], defaults: { mode, gen } },
        assets: {},
        session: { id: null, name, dirty: false },
      })
    },
    [confirmDiscard, loadPayload]
  )

  const arrangeNodes = useCallback(() => {
    if (useWorkflow.getState().nodes.length === 0) {
      toast(t("app.arrangeEmpty"))
      return
    }
    if (!useWorkflow.getState().arrangeNodes()) {
      toast(t("app.arrangeDone"))
      return
    }
    setTimeout(() => void fitView({ padding: 0.2, maxZoom: 1, duration: 250 }), 0)
  }, [fitView])

  // Chạy một node. Agent thì mở luôn thẻ chi tiết để thấy nhật ký chạy.
  const handleRunNode = useCallback((id: string) => {
    if (useWorkflow.getState().nodes.some((n) => n.id === id && n.type === "agent")) setAgentId(id)
    void runNode(id)
  }, [])

  const run = useCallback(async () => {
    const { nodes } = useWorkflow.getState()
    const agentNodes = nodes.filter((n) => n.type === "agent").length
    const generateNodes = nodes.filter((n) => n.type === "generate").length
    // Chỉ Agent tự chạy (node Tạo ảnh/video chỉ nhận kết quả): không có Agent thì không có gì để chạy, nói rõ thay vì báo "Chưa chạy 0/n".
    if (agentNodes === 0) {
      toast(t("app.runNone"))
      return
    }
    log.info(t("app.runLog"), { agentNodes, generateNodes })
    const results = await runProject()
    const progress = progressOf(useWorkflow.getState().nodes, useRuns.getState().statuses)
    const summary = t("app.runSummary", {
      status: PROGRESS_LABELS[progress.status],
      done: progress.done,
      total: progress.total,
    })
    // Toast tổng kết thế chỗ toast của từng node, nên phải mang theo lý do của node lỗi đầu tiên
    // (thiếu khóa, thiếu model, chưa nối API…) — nếu không người dùng chỉ thấy "Có lỗi" mà không biết sửa gì.
    const failure = results.find((result) => result.reason)
    toast(failure ? `${summary}. ${failure.reason}` : summary, progress.status === "done" ? "info" : "warn")
  }, [])

  const handleNodeActivate = useCallback((node: AppNode) => {
    if (node.type === "agent") setAgentId(node.id)
  }, [])

  // Thẻ Agent che mất phần bên phải vùng làm việc: node vừa bấm nằm dưới thẻ thì dịch canvas sang trái cho thấy lại.
  useEffect(() => {
    if (agentId === null) return
    const frame = requestAnimationFrame(() => {
      const nodeEl = document.querySelector(`.react-flow__node[data-id="${agentId}"]`)
      const panelEl = document.querySelector(".agent-panel")
      const stage = stageRef.current?.getBoundingClientRect()
      if (!nodeEl || !panelEl || !stage) return
      const node = nodeEl.getBoundingClientRect()
      const panelLeft = panelEl.getBoundingClientRect().left
      const MARGIN = 24
      if (node.right + MARGIN <= panelLeft) return
      // Dịch vừa đủ để node ra khỏi thẻ, nhưng không đẩy node ra sau thanh công cụ bên trái.
      const dx = Math.max(panelLeft - MARGIN - node.right, stage.left + VIEW_INSET.left - node.left)
      if (dx >= 0) return
      const view = getViewport()
      void setViewport({ ...view, x: view.x + dx }, { duration: 200 })
    })
    return () => cancelAnimationFrame(frame)
  }, [agentId, getViewport, setViewport])

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (isTyping(e.target)) return
      const mod = e.metaKey || e.ctrlKey
      const key = e.key.toLowerCase()
      const state = useWorkflow.getState()

      if (mod && key === "z") {
        e.preventDefault()
        if (e.shiftKey) state.redo()
        else state.undo()
      } else if (mod && key === "y") {
        e.preventDefault()
        state.redo()
      } else if (mod && key === "a") {
        e.preventDefault()
        state.selectAll()
      } else if (mod && key === "s") {
        e.preventDefault()
        if (e.shiftKey) saveAs()
        else save()
      } else if (!mod && !e.altKey && key === "v") {
        setTool("select")
      } else if (!mod && !e.altKey && key === "h") {
        setTool("pan")
      }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  }, [save, saveAs])

  return (
    <div className="app">
      <main ref={stageRef} className="stage">
        {boot.status === "ready" ? <Canvas
            tool={tool}
            initialViewport={boot.viewport}
            onRunNode={handleRunNode}
            onNodeActivate={handleNodeActivate}
          /> : null}
        <Toolbar
          tool={tool}
          onToolChange={setTool}
          onAddNode={addNodeInView}
          onRun={() => void run()}
          onArrange={arrangeNodes}
          onReset={reset}
          onOpenSettings={() => setSettingsOpen(true)}
        />
        <FileToolbar
          onNew={openNewDialog}
          onOpen={() => setOpenDialog(true)}
          onSave={save}
          onSaveAs={saveAs}
        />
        <NameIsland />
        {agentId !== null ? <AgentPanel key={agentId} id={agentId} onClose={() => setAgentId(null)} /> : null}
        {boot.status === "ready" && nodeCount === 0 ? (
          <div className="empty-hint">
            <strong>{t("app.emptyTitle")}</strong>
            <span>{t("app.emptyHint")}</span>
          </div>
        ) : null}
      </main>
      <OpenDialog
        open={openDialog}
        onClose={() => setOpenDialog(false)}
        onOpenWorkflow={openWorkflow}
        onNew={openNewDialog}
      />
      <NewWorkflowDialog
        open={newDialog}
        onClose={() => setNewDialog(false)}
        onCreate={createWorkflow}
      />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} />
      <Toast />
    </div>
  )
}

export function App() {
  return (
    <ReactFlowProvider>
      <Editor />
    </ReactFlowProvider>
  )
}
