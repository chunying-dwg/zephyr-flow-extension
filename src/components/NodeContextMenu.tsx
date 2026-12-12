// Menu chuột phải trên node: Nhân bản, Xóa; thêm Chạy (node Agent, Tạo ảnh/video) hoặc Đổi file / Chọn file (node Ảnh/Video).
// Tác động lên đúng các node được truyền vào `ids` (một node, hoặc cả nhóm đang chọn).

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import { useT } from "../i18n"
import { pickMediaFile } from "../lib/media"
import { useWorkflow } from "../store"
import { confirmDeleteNodes } from "../ui/confirm"
import { Icon, type IconName } from "../ui/icons"

type Props = {
  /** Toạ độ màn hình của chỗ bấm chuột phải. */
  x: number
  y: number
  ids: readonly string[]
  onClose: () => void
  onRun: (id: string) => void
}

type Item = {
  key: string
  label: string
  icon: IconName
  variant?: "run" | "danger"
  separatorBefore?: boolean
  onSelect: () => void
}

const EDGE_MARGIN = 8

export function NodeContextMenu({ x, y, ids, onClose, onRun }: Props) {
  const t = useT()
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x, y })
  // "Chạy" và "Đổi file" chỉ có nghĩa với một node; chọn nhiều node thì không hiện.
  // Selector trả về chuỗi (không phải object mới mỗi lần) để zustand không render lặp.
  const singleId = ids.length === 1 ? ids[0] : undefined
  const mode = useWorkflow((s): "run" | "pick-empty" | "pick-filled" | null => {
    const node = singleId === undefined ? undefined : s.nodes.find((n) => n.id === singleId)
    if (!node) return null
    // Chỉ Agent (nơi render) có "Chạy"; node Tạo ảnh/video chỉ nhận kết quả nên không có.
    if (node.type === "agent") return "run"
    if (node.type === "media") return node.data.assetId ? "pick-filled" : "pick-empty"
    return null
  })

  // Giữ menu trong cửa sổ: chỗ bấm sát mép phải/dưới thì mở ngược vào trong.
  useLayoutEffect(() => {
    const menu = ref.current
    if (!menu) return
    const { width, height } = menu.getBoundingClientRect()
    setPosition({
      x: Math.max(EDGE_MARGIN, Math.min(x, window.innerWidth - width - EDGE_MARGIN)),
      y: Math.max(EDGE_MARGIN, Math.min(y, window.innerHeight - height - EDGE_MARGIN)),
    })
  }, [x, y])

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus()
  }, [])

  // Bấm ra ngoài, Esc, cuộn/zoom, đổi cỡ cửa sổ hoặc mất focus thì đóng.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (e.target instanceof Node && ref.current?.contains(e.target)) return
      onClose()
    }
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onClose()
    }
    window.addEventListener("pointerdown", onPointerDown, true)
    window.addEventListener("keydown", onKeyDown)
    window.addEventListener("wheel", onClose, { passive: true })
    window.addEventListener("resize", onClose)
    window.addEventListener("blur", onClose)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true)
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("wheel", onClose)
      window.removeEventListener("resize", onClose)
      window.removeEventListener("blur", onClose)
    }
  }, [onClose])

  const many = ids.length > 1
  const leading: Item[] =
    singleId === undefined
      ? []
      : mode === "run"
        ? [
            {
              key: "run",
              label: t("menu.run"),
              icon: "play",
              variant: "run",
              onSelect: () => onRun(singleId),
            },
          ]
        : mode === "pick-empty" || mode === "pick-filled"
          ? [
              {
                key: "pick-file",
                label: t(mode === "pick-filled" ? "menu.replaceFile" : "menu.pickFile"),
                icon: "image",
                onSelect: () => pickMediaFile(singleId),
              },
            ]
          : []
  const items: Item[] = [
    ...leading,
    {
      key: "clone",
      label: many ? t("menu.cloneMany", { n: ids.length }) : t("menu.clone"),
      icon: "copy",
      separatorBefore: leading.length > 0,
      onSelect: () => void useWorkflow.getState().cloneNodes([...ids]),
    },
    {
      key: "delete",
      label: many ? t("menu.deleteMany", { n: ids.length }) : t("menu.delete"),
      icon: "trash",
      variant: "danger",
      onSelect: () => {
        if (confirmDeleteNodes(ids.length)) useWorkflow.getState().removeNodes([...ids])
      },
    },
  ]

  // Mũi tên lên/xuống, Home/End di chuyển giữa các mục (Enter/Space bấm mục đang focus).
  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(
      ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []
    )
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    const target =
      e.key === "ArrowDown"
        ? buttons[(at + 1) % buttons.length]
        : e.key === "ArrowUp"
          ? buttons[(at - 1 + buttons.length) % buttons.length]
          : e.key === "Home"
            ? buttons[0]
            : e.key === "End"
              ? buttons[buttons.length - 1]
              : undefined
    if (!target) return
    e.preventDefault()
    target.focus()
  }

  return (
    <div
      ref={ref}
      className="menu"
      role="menu"
      aria-label={t("menu.aria")}
      style={{ left: position.x, top: position.y }}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {items.map((item) => (
        <div key={item.key} role="none">
          {item.separatorBefore ? <div className="menu-sep" role="separator" /> : null}
          <button
            type="button"
            role="menuitem"
            className={`menu-item${item.variant ? ` menu-item--${item.variant}` : ""}`}
            onClick={() => {
              onClose()
              item.onSelect()
            }}
          >
            <Icon name={item.icon} />
            {item.label}
          </button>
        </div>
      ))}
    </div>
  )
}
