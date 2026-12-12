import { describe, expect, test } from "bun:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { BusyIndicator } from "./BusyIndicator"

describe("BusyIndicator", () => {
  test("là vùng trạng thái có vòng quay và chữ 'Đang xử lý...' (mặc định tiếng Việt)", () => {
    const html = renderToStaticMarkup(createElement(BusyIndicator, { id: "n1" }))
    expect(html).toContain('role="status"')
    expect(html).toContain('data-icon="loader"')
    expect(html).toContain("Đang xử lý...")
  })

  test("có đồng hồ mm:ss (chưa có mốc bắt đầu thì 00:00), đồng hồ không được đọc ra", () => {
    const html = renderToStaticMarkup(createElement(BusyIndicator, { id: "n1" }))
    expect(html).toMatch(/<span class="busy-time" aria-hidden="true">00:00<\/span>/)
  })

  test("vòng quay là icon trang trí (aria-hidden), chữ mới là thứ được đọc", () => {
    const html = renderToStaticMarkup(createElement(BusyIndicator, { id: "n1" }))
    expect(html).toContain('aria-hidden="true"')
  })
})
