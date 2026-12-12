import { describe, expect, test } from "bun:test"
import { arrange, type ArrangeNode } from "./arrange"

function node(id: string, x = 0, y = 0, width = 240, height = 200): ArrangeNode {
  return { id, x, y, width, height }
}

function overlaps(a: ArrangeNode, b: ArrangeNode, pos: Map<string, { x: number; y: number }>) {
  const pa = pos.get(a.id)
  const pb = pos.get(b.id)
  if (!pa || !pb) throw new Error("thiếu vị trí")
  return (
    pa.x < pb.x + b.width &&
    pa.x + a.width > pb.x &&
    pa.y < pb.y + b.height &&
    pa.y + a.height > pb.y
  )
}

function at(pos: Map<string, { x: number; y: number }>, id: string) {
  const p = pos.get(id)
  if (!p) throw new Error(`thiếu ${id}`)
  return p
}

describe("arrange", () => {
  test("không có node thì trả về rỗng", () => {
    expect(arrange([], []).size).toBe(0)
  })

  test("một node giữ nguyên góc trên-trái", () => {
    const pos = arrange([node("a", 120, 70)], [])
    expect(at(pos, "a")).toEqual({ x: 120, y: 70 })
  })

  test("node nhận dây từ node khác nằm ở cột bên phải, cách đủ chỗ cho cổng nối", () => {
    const nodes = [node("a", 500, 500), node("b", 0, 0)]
    const pos = arrange(nodes, [{ source: "a", target: "b" }])
    expect(at(pos, "b").x).toBeGreaterThanOrEqual(at(pos, "a").x + 240 + 80)
  })

  test("chuỗi a → b → c xếp thành ba cột tăng dần", () => {
    const nodes = [node("c"), node("a"), node("b")]
    const pos = arrange(nodes, [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
    ])
    expect(at(pos, "a").x).toBeLessThan(at(pos, "b").x)
    expect(at(pos, "b").x).toBeLessThan(at(pos, "c").x)
  })

  test("node có nhiều đường tới thì lấy đường dài nhất", () => {
    // a → c trực tiếp, nhưng a → b → c dài hơn: c phải nằm sau b.
    const nodes = [node("a"), node("b"), node("c")]
    const pos = arrange(nodes, [
      { source: "a", target: "c" },
      { source: "a", target: "b" },
      { source: "b", target: "c" },
    ])
    expect(at(pos, "c").x).toBeGreaterThan(at(pos, "b").x)
  })

  test("không có hai node nào chồng nhau", () => {
    const nodes = [
      node("p1", 0, 0, 280, 190),
      node("m1", 10, 10, 240, 200),
      node("m2", 20, 20, 240, 200),
      node("g", 30, 30, 300, 360),
      node("lone", 40, 40, 240, 200),
    ]
    const pos = arrange(nodes, [
      { source: "m1", target: "g" },
      { source: "m2", target: "g" },
      { source: "p1", target: "g" },
    ])
    for (const a of nodes) {
      for (const b of nodes) {
        if (a.id < b.id) expect(overlaps(a, b, pos)).toBe(false)
      }
    }
  })

  test("cột ít node hơn được căn giữa theo cột cao nhất", () => {
    const nodes = [
      node("m1", 0, 0, 240, 200),
      node("m2", 0, 300, 240, 200),
      node("g", 0, 0, 300, 360),
    ]
    const pos = arrange(nodes, [
      { source: "m1", target: "g" },
      { source: "m2", target: "g" },
    ])
    // Cột nguồn cao 200 + 56 + 200 = 456; g cao 360 nên lệch xuống (456 - 360) / 2 = 48.
    expect(at(pos, "g").y - at(pos, "m1").y).toBe(48)
  })

  test("giữ thứ tự trên-dưới theo dây nối để bớt chéo nhau", () => {
    // Hai cặp song song; người dùng đang đặt chúng lệch thứ tự so với nhau.
    const nodes = [node("a1", 0, 0), node("a2", 0, 400), node("b1", 600, 400), node("b2", 600, 0)]
    const pos = arrange(nodes, [
      { source: "a1", target: "b1" },
      { source: "a2", target: "b2" },
    ])
    // a1 ở trên a2 (theo vị trí cũ) nên b1 (nối với a1) phải ở trên b2.
    expect(at(pos, "b1").y).toBeLessThan(at(pos, "b2").y)
  })

  test("node lẻ (không có dây) xuống cuối cột đầu", () => {
    const nodes = [node("lone", 0, 0), node("a", 0, 100), node("b", 0, 200)]
    const pos = arrange(nodes, [{ source: "a", target: "b" }])
    expect(at(pos, "lone").x).toBe(at(pos, "a").x)
    expect(at(pos, "lone").y).toBeGreaterThan(at(pos, "a").y)
  })

  test("dây trỏ tới node không tồn tại hoặc nối vào chính nó thì bị bỏ qua", () => {
    const nodes = [node("a"), node("b")]
    const pos = arrange(nodes, [
      { source: "a", target: "ghost" },
      { source: "b", target: "b" },
    ])
    expect(pos.size).toBe(2)
  })

  test("dây tạo vòng không làm treo và vẫn đặt đủ mọi node", () => {
    const nodes = [node("a"), node("b"), node("c")]
    const pos = arrange(nodes, [
      { source: "a", target: "b" },
      { source: "b", target: "c" },
      { source: "c", target: "b" },
    ])
    expect(pos.size).toBe(3)
  })

  test("chạy lần hai trên kết quả cho đúng vị trí cũ (ổn định)", () => {
    const nodes = [node("m1", 5, 9), node("m2", 70, 300), node("g", 400, 120, 300, 360)]
    const edges = [
      { source: "m1", target: "g" },
      { source: "m2", target: "g" },
    ]
    const first = arrange(nodes, edges)
    const moved = nodes.map((n) => ({ ...n, ...at(first, n.id) }))
    const second = arrange(moved, edges)
    for (const n of nodes) expect(at(second, n.id)).toEqual(at(first, n.id))
  })
})
