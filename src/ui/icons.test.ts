import { describe, expect, test } from "bun:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { FIT_WIDTH, FIT_WIDTH_BY_ICON, fitWidthOf, Icon, TIGHT_BOX, type IconName } from "./icons"

// Các icon nằm trong nút của thanh công cụ (trái + phải): phải có khung sát nét vẽ để vẽ cùng bề rộng.
const TOOLBAR_ICONS: readonly IconName[] = [
  "plus", "pointer", "hand", "play", "stop", "undo", "redo", "arrange", "key",
  "newFile", "open", "save", "saveAs", "history", "reset", "globe", "sun", "moon",
]

describe("Icon fit (bề rộng bằng nhau)", () => {
  test("mọi icon của thanh công cụ có khung sát nét vẽ nằm trong ô 24×24", () => {
    for (const name of TOOLBAR_ICONS) {
      const box = TIGHT_BOX[name]
      expect(box, name).toBeDefined()
      const [x, y, w, h] = box ?? [0, 0, 0, 0]
      expect(w, name).toBeGreaterThan(0)
      expect(h, name).toBeGreaterThan(0)
      expect(x, name).toBeGreaterThanOrEqual(0)
      expect(y, name).toBeGreaterThanOrEqual(0)
      expect(x + w, name).toBeLessThanOrEqual(24)
      expect(y + h, name).toBeLessThanOrEqual(24)
    }
  })

  test("fit: mọi icon cùng bề rộng (trừ icon được chỉnh riêng), chiều cao theo tỉ lệ của khung", () => {
    for (const name of TOOLBAR_ICONS) {
      const html = renderToStaticMarkup(createElement(Icon, { name, fit: true }))
      expect(html, name).toContain(`width="${fitWidthOf(name)}"`)
      const [x, y, w, h] = TIGHT_BOX[name] ?? [0, 0, 0, 0]
      expect(html, name).toContain(`viewBox="${x} ${y} ${w} ${h}"`)
      const height = Number(/height="([\d.]+)"/.exec(html)?.[1])
      expect(Math.abs(height - (fitWidthOf(name) * h) / w), name).toBeLessThan(0.01)
    }
  })

  test("chỉ chỉnh riêng vài icon, và cỡ chỉnh vẫn hợp lý trong nút 38px", () => {
    for (const [name, width] of Object.entries(FIT_WIDTH_BY_ICON)) {
      expect(width, name).not.toBe(FIT_WIDTH) // bằng mặc định thì không cần khai báo
      expect(width, name).toBeGreaterThanOrEqual(10)
      expect(width, name).toBeLessThanOrEqual(26) // chừa lề trong nút 38px
    }
    expect(Object.keys(FIT_WIDTH_BY_ICON).length).toBeLessThanOrEqual(3)
  })

  test("không có fit: vẫn là khung vuông 24×24 như cũ", () => {
    const html = renderToStaticMarkup(createElement(Icon, { name: "plus" }))
    expect(html).toContain('viewBox="0 0 24 24"')
    expect(html).not.toContain("width=")
  })
})
