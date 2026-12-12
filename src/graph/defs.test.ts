import { describe, expect, test } from "bun:test"
import { COMPACT_SIZE, NODE_WIDTH, nodeWidth, spotUnderPointer } from "./defs"

describe("spotUnderPointer", () => {
  test("node thường: căn giữa theo bề rộng 300, tiêu đề (24px từ mép trên) nằm dưới con trỏ", () => {
    expect(NODE_WIDTH).toBe(300)
    expect(spotUnderPointer("prompt", { x: 500, y: 400 })).toEqual({ x: 350, y: 376 })
    expect(spotUnderPointer("media", { x: 0, y: 0 })).toEqual({ x: -150, y: -24 })
  })

  test("node gọn (Agent) hẹp hơn nên căn giữa theo bề rộng của nó", () => {
    expect(spotUnderPointer("agent", { x: 500, y: 400 })).toEqual({ x: 500 - COMPACT_SIZE / 2, y: 376 })
    expect(spotUnderPointer("agent", { x: 500, y: 400 }).x).toBe(500 - nodeWidth("agent") / 2)
  })

  test("không sửa toạ độ truyền vào", () => {
    const origin = { x: 10, y: 20 }
    spotUnderPointer("generate", origin)
    expect(origin).toEqual({ x: 10, y: 20 })
  })
})
