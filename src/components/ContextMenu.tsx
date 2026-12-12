// Khung menu chuột phải dùng chung (menu trên node và menu ở vùng trống của canvas): đặt vị trí trong cửa sổ,
// đóng khi bấm ra ngoài / Esc / cuộn / đổi cỡ cửa sổ / mất focus, di chuyển giữa các mục bằng bàn phím.

import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react"
import { Icon, type IconName } from "../ui/icons"

export type MenuItem = {
  key: string
  label: string
  icon: IconName
  variant?: "run" | "danger"
  separatorBefore?: boolean
  onSelect: () => void
}

type Props = {
  /** Toạ độ màn hình của chỗ bấm chuột phải. */
  x: number
  y: number
  /** Nhãn đọc của menu (aria-label). */
  label: string
  /** Dòng tiêu đề nhìn thấy được ở đầu menu (không phải một mục). */
  title?: string
  items: readonly MenuItem[]
  onClose: () => void
}

const EDGE_MARGIN = 8

export function ContextMenu({ x, y, label, title, items, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ x, y })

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
  // Cuộn bắt ở pha capture: React Flow chặn wheel ngay trên canvas (để dịch / zoom), nên bắt ở pha nổi bọt thì menu không bao giờ đóng khi cuộn trên canvas.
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
    window.addEventListener("wheel", onClose, { passive: true, capture: true })
    window.addEventListener("resize", onClose)
    window.addEventListener("blur", onClose)
    return () => {
      window.removeEventListener("pointerdown", onPointerDown, true)
      window.removeEventListener("keydown", onKeyDown)
      window.removeEventListener("wheel", onClose, { capture: true })
      window.removeEventListener("resize", onClose)
      window.removeEventListener("blur", onClose)
    }
  }, [onClose])

  // Mũi tên lên/xuống, Home/End di chuyển giữa các mục (Enter/Space bấm mục đang focus).
  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const buttons = Array.from(ref.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])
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
      aria-label={label}
      style={{ left: position.x, top: position.y }}
      onKeyDown={handleKeyDown}
      onContextMenu={(e) => e.preventDefault()}
    >
      {title ? (
        <p className="menu-title" aria-hidden="true">
          {title}
        </p>
      ) : null}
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
