import { describe, expect, test } from "bun:test"
import { copyName, duplicateWorkflow } from "./workflow-copy"
import type { SavedWorkflow } from "./storage"

describe("copyName", () => {
  test("lần đầu: thêm '(bản sao)'", () => {
    expect(copyName("Phim mèo", ["Phim mèo"], "bản sao")).toBe("Phim mèo (bản sao)")
  })

  test("đã có bản sao thì đánh số tiếp, không đè tên nào", () => {
    expect(copyName("A", ["A", "A (bản sao)"], "bản sao")).toBe("A (bản sao 2)")
    expect(copyName("A", ["A", "A (bản sao)", "A (bản sao 2)", "A (bản sao 3)"], "bản sao")).toBe("A (bản sao 4)")
  })

  test("nhân bản một bản sao: không chồng hậu tố", () => {
    expect(copyName("A (bản sao)", ["A", "A (bản sao)"], "bản sao")).toBe("A (bản sao 2)")
    expect(copyName("A (bản sao 2)", ["A", "A (bản sao)", "A (bản sao 2)"], "bản sao")).toBe("A (bản sao 3)")
  })

  test("tên có ký tự đặc biệt của biểu thức chính quy vẫn đúng", () => {
    expect(copyName("Dự án (v1.0) [x]+", ["Dự án (v1.0) [x]+"], "copy")).toBe("Dự án (v1.0) [x]+ (copy)")
    expect(copyName("a", [], "bản (sao)")).toBe("a (bản (sao))")
    expect(copyName("a (bản (sao))", [], "bản (sao)")).toBe("a (bản (sao))")
  })

  test("khoảng trắng thừa ở đầu / cuối tên được gọt, không lọt vào tên bản sao", () => {
    expect(copyName("  A  ", [], "copy")).toBe("A (copy)")
    expect(copyName(" (copy)", [], "copy")).toBe("(copy) (copy)")
  })
})

describe("duplicateWorkflow", () => {
  const source: SavedWorkflow = {
    id: "w_old",
    name: "Phim",
    updatedAt: 5,
    snapshot: { nodes: [{ id: "p1", type: "prompt", position: { x: 1, y: 2 }, data: { text: "mèo" } }], edges: [] },
    assets: { a_1: "data:image/png;base64,AAAA" },
    runs: { g1: "done" },
  }

  test("id mới, tên không trùng, updatedAt = bây giờ; nội dung, ảnh / video và tiến trình đi theo", () => {
    const copy = duplicateWorkflow(source, [source], "bản sao", "w_new", 99)
    expect(copy.id).toBe("w_new")
    expect(copy.name).toBe("Phim (bản sao)")
    expect(copy.updatedAt).toBe(99)
    expect(copy.snapshot).toEqual(source.snapshot)
    expect(copy.assets).toEqual(source.assets)
    expect(copy.runs).toEqual(source.runs)
  })

  test("bản sao độc lập với bản gốc: sửa bên này không đổi bên kia", () => {
    const copy = duplicateWorkflow(source, [source], "bản sao", "w_new", 99)
    expect(copy.snapshot).not.toBe(source.snapshot)
    expect(copy.snapshot.nodes[0]).not.toBe(source.snapshot.nodes[0])
    copy.assets.a_2 = "data:image/png;base64,BBBB"
    copy.runs.g2 = "error"
    expect(Object.keys(source.assets)).toEqual(["a_1"])
    expect(Object.keys(source.runs)).toEqual(["g1"])
    expect(source.id).toBe("w_old")
  })
})
