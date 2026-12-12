import { beforeEach, describe, expect, test } from "bun:test"
import { useToast } from "../ui/toast"
import { isContextLost, reportContextLost, resetContextLostNotice } from "./extension-context"

describe("isContextLost", () => {
  test("nhận đúng lỗi trình duyệt ném khi extension đã bị cập nhật / reload", () => {
    expect(isContextLost(new Error("Extension context invalidated."))).toBe(true)
    expect(isContextLost(new Error("Error: Extension context invalidated"))).toBe(true)
  })

  test("lỗi khác (đầy ổ, hết hạn mức…) và giá trị không phải lỗi thì không phải", () => {
    expect(isContextLost(new Error("QUOTA_BYTES quota exceeded"))).toBe(false)
    expect(isContextLost("Extension context invalidated")).toBe(false)
    expect(isContextLost(undefined)).toBe(false)
  })
})

describe("reportContextLost", () => {
  beforeEach(resetContextLostNotice)

  test("hiện thông báo nói rõ phải đóng cửa sổ và mở lại editor; trong khoảng chờ không nhắc lại, hết khoảng chờ thì nhắc tiếp", () => {
    const base = 1_000_000
    expect(reportContextLost(base)).toBe(true)
    expect(useToast.getState().message).toContain("mở lại")
    expect(reportContextLost(base + 9_999)).toBe(false)
    expect(reportContextLost(base + 10_000)).toBe(true)
  })
})
