// Thanh công cụ bên trái + bảng node (kéo thả hoặc bấm để thêm).

import { useEffect, useRef, useState, type DragEvent } from "react"
import { NODE_DEFS } from "../graph/defs"
import { canRedo, canUndo } from "../graph/history"
import { useT, type MsgKey } from "../i18n"
import { cancelAllRuns } from "../lib/run-engine"
import { useRuns } from "../lib/runs"
import { useWorkflow } from "../store"
import { NODE_KINDS, NODE_MIME, type NodeKind } from "../types"
import { Icon, type IconName } from "../ui/icons"

export type Tool = "select" | "pan"

type Props = {
  tool: Tool
  onToolChange: (tool: Tool) => void
  onAddNode: (kind: NodeKind) => void
  onRun: () => void
  onArrange: () => void
  onReset: () => void
  onOpenSettings: () => void
}

const TOOLS: ReadonlyArray<{ tool: Tool; icon: IconName; titleKey: MsgKey }> = [
  { tool: "select", icon: "pointer", titleKey: "toolbar.select" },
  { tool: "pan", icon: "hand", titleKey: "toolbar.pan" },
]

export function Toolbar({
  tool,
  onToolChange,
  onAddNode,
  onRun,
  onArrange,
  onReset,
  onOpenSettings,
}: Props) {
  const t = useT()
  const [paletteOpen, setPaletteOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const undoable = useWorkflow((s) => canUndo(s.history))
  const redoable = useWorkflow((s) => canRedo(s.history))
  // Đang có node chạy thì nút Chạy dự án thành Dừng tất cả. Selector trả về boolean nguyên thủy nên không render lặp.
  const running = useRuns((s) => Object.values(s.statuses).includes("running"))
  const undo = useWorkflow((s) => s.undo)
  const redo = useWorkflow((s) => s.redo)

  // Bấm ra ngoài hoặc nhấn Esc thì đóng bảng node.
  useEffect(() => {
    if (!paletteOpen) return
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && wrapRef.current?.contains(e.target)) return
      setPaletteOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPaletteOpen(false)
    }
    document.addEventListener("pointerdown", onPointerDown)
    document.addEventListener("keydown", onKeyDown)
    return () => {
      document.removeEventListener("pointerdown", onPointerDown)
      document.removeEventListener("keydown", onKeyDown)
    }
  }, [paletteOpen])

  function handleDragStart(e: DragEvent<HTMLButtonElement>, kind: NodeKind) {
    e.dataTransfer.setData(NODE_MIME, kind)
    e.dataTransfer.effectAllowed = "copy"
  }

  return (
    <div ref={wrapRef}>
      <nav className="toolbar" aria-label={t("toolbar.aria")}>
        <button
          type="button"
          className={`tool tool--primary${paletteOpen ? " is-active" : ""}`}
          title={t("toolbar.add")}
          aria-label={t("toolbar.add")}
          aria-expanded={paletteOpen}
          onClick={() => setPaletteOpen((open) => !open)}
        >
          <Icon name="plus" fit />
        </button>
        {TOOLS.map((item) => (
          <button
            key={item.tool}
            type="button"
            className={`tool${tool === item.tool ? " is-active" : ""}`}
            title={t(item.titleKey)}
            aria-label={t(item.titleKey)}
            aria-pressed={tool === item.tool}
            onClick={() => onToolChange(item.tool)}
          >
            <Icon name={item.icon} fit />
          </button>
        ))}
        {running ? (
          <button
            type="button"
            className="tool tool--stop"
            title={t("toolbar.stop")}
            aria-label={t("toolbar.stop")}
            onClick={() => cancelAllRuns()}
          >
            <Icon name="stop" fit />
          </button>
        ) : (
          <button
            type="button"
            className="tool tool--run"
            title={t("toolbar.run")}
            aria-label={t("toolbar.run")}
            onClick={onRun}
          >
            <Icon name="play" fit />
          </button>
        )}
        <span className="tool-sep" role="separator" />
        <button
          type="button"
          className="tool"
          title={t("toolbar.undoTitle")}
          aria-label={t("toolbar.undo")}
          disabled={!undoable}
          onClick={undo}
        >
          <Icon name="undo" fit />
        </button>
        <button
          type="button"
          className="tool"
          title={t("toolbar.redoTitle")}
          aria-label={t("toolbar.redo")}
          disabled={!redoable}
          onClick={redo}
        >
          <Icon name="redo" fit />
        </button>
        <button
          type="button"
          className="tool"
          title={t("file.resetTitle")}
          aria-label={t("file.reset")}
          onClick={onReset}
        >
          <Icon name="reset" fit />
        </button>
        <span className="tool-sep" role="separator" />
        <button
          type="button"
          className="tool"
          title={t("toolbar.arrange")}
          aria-label={t("toolbar.arrange")}
          onClick={onArrange}
        >
          <Icon name="arrange" fit />
        </button>
        <button
          type="button"
          className="tool"
          title={t("settings.title")}
          aria-label={t("settings.title")}
          onClick={onOpenSettings}
        >
          <Icon name="key" fit />
        </button>
      </nav>

      {paletteOpen ? (
        <div className="palette">
          <p className="palette-title">{t("palette.title")}</p>
          <div className="palette-list">
            {NODE_KINDS.map((kind) => {
              const def = NODE_DEFS[kind]
              return (
                <button
                  key={kind}
                  type="button"
                  className={`palette-item palette-item--${kind}`}
                  draggable
                  onDragStart={(e) => handleDragStart(e, kind)}
                  // Đóng bảng sau khi thả (đóng ngay lúc dragstart sẽ huỷ cú kéo).
                  onDragEnd={() => setPaletteOpen(false)}
                  onClick={() => {
                    onAddNode(kind)
                    setPaletteOpen(false)
                  }}
                >
                  <Icon name={def.icon} />
                  <span className="palette-text">
                    <strong>{def.label}</strong>
                    <small>{def.description}</small>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      ) : null}
    </div>
  )
}
