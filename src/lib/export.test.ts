import { describe, expect, test } from "bun:test"
import { buildExport, EXPORT_FORMAT, EXPORT_VERSION, exportFileName } from "./export"
import type { SavedWorkflow } from "./storage"

const workflow: SavedWorkflow = {
  id: "w1",
  name: "Quy trình mới",
  updatedAt: 1_700_000_000_000,
  snapshot: { nodes: [], edges: [] },
  assets: { a1: "data:image/png;base64,AAAA" },
  runs: { n1: "done" },
}

describe("buildExport", () => {
  test("có đánh dấu định dạng và phiên bản", () => {
    const out = buildExport(workflow, 5)
    expect(out.format).toBe(EXPORT_FORMAT)
    expect(out.version).toBe(EXPORT_VERSION)
    expect(out.exportedAt).toBe(5)
  })

  test("mang theo tên, graph, ảnh/video và tiến trình", () => {
    const out = buildExport(workflow, 5)
    expect(out.name).toBe("Quy trình mới")
    expect(out.updatedAt).toBe(workflow.updatedAt)
    expect(out.snapshot).toEqual(workflow.snapshot)
    expect(out.assets).toEqual(workflow.assets)
    expect(out.runs).toEqual(workflow.runs)
  })

  test("chỉ có các trường định sẵn: không rò id nội bộ hay khoá API", () => {
    const polluted = { ...workflow, apiKey: "sk-secret", token: "t" } as SavedWorkflow
    const out = buildExport(polluted, 5)
    expect(Object.keys(out).sort()).toEqual(
      ["assets", "exportedAt", "format", "name", "runs", "snapshot", "updatedAt", "version"].sort()
    )
    expect(JSON.stringify(out)).not.toContain("sk-secret")
  })
})

describe("exportFileName", () => {
  test("giữ chữ có dấu và thêm đuôi .json", () => {
    expect(exportFileName("Quy trình mới")).toBe("Quy trình mới.json")
  })

  test("thay ký tự không hợp lệ bằng dấu gạch dưới", () => {
    expect(exportFileName('A/B:C*D?"E"<F>|G')).toBe("A_B_C_D__E__F__G.json")
  })

  test("bỏ khoảng trắng, dấu chấm, gạch dưới thừa ở hai đầu và gộp khoảng trắng giữa", () => {
    expect(exportFileName("  ..Dự   án  ..  ")).toBe("Dự án.json")
  })

  test("tên rỗng hoặc chỉ toàn ký tự cấm thì dùng 'project'", () => {
    expect(exportFileName("")).toBe("project.json")
    expect(exportFileName("???")).toBe("project.json")
    expect(exportFileName(" . ")).toBe("project.json")
  })

  test("tên dành riêng của Windows được thêm dấu gạch dưới", () => {
    expect(exportFileName("CON")).toBe("_CON.json")
    expect(exportFileName("lpt1")).toBe("_lpt1.json")
    expect(exportFileName("console")).toBe("console.json")
  })

  test("cắt tên quá dài và không để lại dấu cách ở cuối", () => {
    const name = exportFileName(`${"a".repeat(79)} bbbb`)
    expect(name).toBe(`${"a".repeat(79)}.json`)
    expect(exportFileName("x".repeat(200)).length).toBe(80 + ".json".length)
  })

  test("chuẩn hóa dấu tổ hợp về NFC", () => {
    const decomposed = "Tú"
    expect(exportFileName(decomposed)).toBe("Tú.json")
  })
})
