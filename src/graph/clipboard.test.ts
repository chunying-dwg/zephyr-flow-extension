import { describe, expect, test } from "bun:test"
import type { AppEdge, AppNode } from "../types"
import {
  assetIdOf,
  buildClip,
  clipMarker,
  clipSize,
  materialize,
  parseClip,
  readClipMarker,
  type FlowClip,
} from "./clipboard"

const IMG = "data:image/png;base64,AAAA"
const IMG2 = "data:image/png;base64,BBBB"
const VID = "data:video/mp4;base64,CCCC"

const prompt = (id: string, x: number, y: number, text = "mèo"): AppNode => ({
  id,
  type: "prompt",
  position: { x, y },
  data: { text },
})
const agent = (id: string, x: number, y: number): AppNode => ({
  id,
  type: "agent",
  position: { x, y },
  data: { ratio: "9:16", duration: 5 },
})
const media = (id: string, x: number, y: number, assetId: string | null = null): AppNode => ({
  id,
  type: "media",
  position: { x, y },
  data: { assetId, kind: assetId === null ? null : "image", name: assetId === null ? "" : "a.png" },
})
const generate = (id: string, x: number, y: number, assetId?: string): AppNode => ({
  id,
  type: "generate",
  position: { x, y },
  data:
    assetId === undefined
      ? { mode: "image" }
      : { mode: "image", result: { assetId, kind: "image" } },
})
const link = (
  id: string,
  source: string,
  target: string,
  targetHandle: string,
  sourceHandle = "out"
): AppEdge => ({
  id,
  source,
  target,
  sourceHandle,
  targetHandle,
})

// prompt p ─text→ agent a ─out→ generate g ;  media m ─refs→ a   (m có ảnh A1, g có kết quả A2)
const nodes: AppNode[] = [
  prompt("p", 0, 0),
  media("m", 0, 300, "A1"),
  agent("a", 400, 100),
  generate("g", 800, 100, "A2"),
  prompt("x", 2000, 2000, "ngoài nhóm"),
]
const edges: AppEdge[] = [
  link("e1", "p", "a", "text"),
  link("e2", "m", "a", "refs"),
  link("e3", "a", "g", "text"),
  link("e4", "x", "a", "text"),
]
const assets = { A1: IMG, A2: IMG2, UNUSED: VID }

function clipOf(ids: string[]): FlowClip {
  const clip = buildClip(nodes, edges, assets, ids, 1000)
  if (!clip) throw new Error("không dựng được bản chép")
  return clip
}

describe("buildClip", () => {
  test("không node nào khớp thì không có gì để chép", () => {
    expect(buildClip(nodes, edges, assets, [], 1)).toBeNull()
    expect(buildClip(nodes, edges, assets, ["không-có"], 1)).toBeNull()
  })

  test("chỉ giữ node được chọn và DÂY NỘI BỘ (cả hai đầu trong nhóm); dây ra ngoài nhóm bị bỏ", () => {
    const clip = clipOf(["p", "m", "a", "g"])
    expect(clip.nodes.map((n) => n.id)).toEqual(["p", "m", "a", "g"])
    expect(clip.edges.map((e) => e.id)).toEqual(["e1", "e2", "e3"]) // e4 đi từ node "x" ngoài nhóm
  })

  test("chọn một phần thì dây nối sang node không được chọn bị bỏ", () => {
    const clip = clipOf(["p", "a"])
    expect(clip.edges.map((e) => e.id)).toEqual(["e1"])
  })

  test("chỉ mang theo ảnh/video mà nhóm đang dùng (ảnh của node Ảnh/Video và kết quả của node Tạo ảnh/video)", () => {
    expect(clipOf(["p", "m", "a", "g"]).assets).toEqual({ A1: IMG, A2: IMG2 })
    expect(clipOf(["m"]).assets).toEqual({ A1: IMG })
    expect(clipOf(["p", "a"]).assets).toEqual({})
  })

  test("không mang theo trường của React Flow (selected, measured…) và không đổi dữ liệu gốc", () => {
    const selected = nodes.map((n) => ({
      ...n,
      selected: true,
      measured: { width: 300, height: 200 },
    }))
    const clip = buildClip(selected, edges, assets, ["p", "a"], 1)
    expect(JSON.stringify(clip)).not.toContain("measured")
    expect(JSON.stringify(clip)).not.toContain("selected")
    expect(selected[0]?.selected).toBe(true)
  })

  test("giữ trạng thái tắt của node", () => {
    const off: AppNode = {
      id: "o",
      type: "prompt",
      position: { x: 0, y: 0 },
      data: { text: "t", disabled: true },
    }
    const clip = buildClip([off], [], {}, ["o"], 1)
    expect(clip?.nodes[0]?.data).toEqual({ text: "t", disabled: true })
  })
})

describe("parseClip", () => {
  test("đọc lại đúng thứ đã dựng, kể cả khi đi qua JSON (như khi lưu rồi đọc từ storage)", () => {
    const clip = clipOf(["p", "m", "a", "g"])
    const back = parseClip(JSON.parse(JSON.stringify(clip)))
    expect(back).toEqual(clip)
  })

  test("dữ liệu lạ / sai phiên bản / không có node thì null", () => {
    const clip = clipOf(["p"])
    expect(parseClip(null)).toBeNull()
    expect(parseClip("chữ")).toBeNull()
    expect(parseClip({ ...clip, version: 2 })).toBeNull()
    expect(parseClip({ ...clip, id: "" })).toBeNull()
    expect(parseClip({ ...clip, at: "hôm qua" })).toBeNull()
    expect(parseClip({ ...clip, nodes: [] })).toBeNull()
    expect(
      parseClip({ ...clip, nodes: [{ id: "q", type: "lạ", position: { x: 0, y: 0 }, data: {} }] })
    ).toBeNull()
  })

  test("bỏ dây treo (một đầu không còn node) và dây sai luật nối", () => {
    const clip = clipOf(["p", "a"])
    const dangling = [
      ...clip.edges,
      link("e9", "p", "không-có", "text"),
      link("e8", "a", "p", "text"),
    ]
    expect(parseClip({ ...clip, edges: dangling })?.edges.map((e) => e.id)).toEqual(["e1"])
  })

  test("node Ảnh/Video thiếu dữ liệu ảnh thì về trống; node Tạo ảnh/video thiếu dữ liệu thì mất kết quả (không dán ra khung hỏng)", () => {
    const clip = clipOf(["m", "g"])
    const missing = parseClip({ ...clip, assets: {} })
    const m = missing?.nodes.find((n) => n.id === "m")
    const g = missing?.nodes.find((n) => n.id === "g")
    expect(m?.type === "media" && m.data).toEqual({ assetId: null, kind: null, name: "" })
    expect(g?.type === "generate" && g.data).toEqual({ mode: "image" })
    expect(missing?.assets).toEqual({})
  })

  test("dữ liệu ảnh không phải data URL thì bị bỏ; ảnh không node nào dùng không được giữ", () => {
    const clip = clipOf(["m"])
    const bad = parseClip({ ...clip, assets: { A1: "https://example.test/a.png", JUNK: IMG } })
    expect(bad?.assets).toEqual({})
    const extra = parseClip({ ...clip, assets: { A1: IMG, JUNK: IMG2 } })
    expect(extra?.assets).toEqual({ A1: IMG })
  })

  test("video bằng URL (không có file) không bị coi là thiếu dữ liệu", () => {
    const video: AppNode = {
      id: "v",
      type: "media",
      position: { x: 0, y: 0 },
      data: {
        assetId: null,
        kind: "video",
        name: "clip.mp4",
        url: "https://clips.example.test/a.mp4",
      },
    }
    const clip = buildClip([video], [], {}, ["v"], 1)
    const back = parseClip(JSON.parse(JSON.stringify(clip)))
    const node = back?.nodes[0]
    expect(node?.type === "media" && node.data.url).toBe("https://clips.example.test/a.mp4")
  })
})

describe("materialize", () => {
  const origin = { x: 5000, y: 6000 }

  test("id mới toàn bộ cho node và dây; dây nối đúng các node MỚI; số lượng giữ nguyên", () => {
    const clip = clipOf(["p", "m", "a", "g"])
    const placed = materialize(clip, {}, origin)
    expect(placed.nodes).toHaveLength(4)
    expect(placed.edges).toHaveLength(3)
    const oldIds = new Set([...clip.nodes.map((n) => n.id), ...clip.edges.map((e) => e.id)])
    for (const item of [...placed.nodes, ...placed.edges]) expect(oldIds.has(item.id)).toBe(false)
    const newNodeIds = new Set(placed.nodes.map((n) => n.id))
    for (const edge of placed.edges) {
      expect(newNodeIds.has(edge.source)).toBe(true)
      expect(newNodeIds.has(edge.target)).toBe(true)
    }
    // Dây vẫn nối đúng cặp loại node: prompt→agent, media→agent, agent→generate.
    const typeOf = new Map(placed.nodes.map((n) => [n.id, n.type]))
    expect(
      placed.edges
        .map((e) => `${typeOf.get(e.source)}>${typeOf.get(e.target)}:${e.targetHandle}`)
        .sort()
    ).toEqual(["agent>generate:text", "media>agent:refs", "prompt>agent:text"])
  })

  test("góc trên-trái của nhóm nằm đúng tại `origin`, khoảng cách giữa các node giữ nguyên", () => {
    const clip = clipOf(["p", "m", "a", "g"])
    const placed = materialize(clip, {}, origin)
    const xs = placed.nodes.map((n) => n.position.x)
    const ys = placed.nodes.map((n) => n.position.y)
    expect(Math.min(...xs)).toBe(origin.x)
    expect(Math.min(...ys)).toBe(origin.y)
    const a = placed.nodes.find((n) => n.type === "agent")
    const p = placed.nodes.find((n) => n.type === "prompt")
    expect(a && p && a.position.x - p.position.x).toBe(400)
    expect(a && p && a.position.y - p.position.y).toBe(100)
  })

  test("mọi node mới đều đang được chọn; bản chép gốc không bị đổi", () => {
    const clip = clipOf(["p", "a"])
    const before = JSON.stringify(clip)
    const placed = materialize(clip, {}, origin)
    expect(placed.nodes.every((n) => n.selected === true)).toBe(true)
    expect(JSON.stringify(clip)).toBe(before)
  })

  test("dán hai lần cho ra hai bộ id khác nhau (không bao giờ trùng nhau hay trùng node có sẵn)", () => {
    const clip = clipOf(["p", "m", "a", "g"])
    const one = materialize(clip, {}, origin)
    const two = materialize(clip, {}, origin)
    const all = [...one.nodes, ...two.nodes, ...one.edges, ...two.edges].map((x) => x.id)
    expect(new Set(all).size).toBe(all.length)
  })

  test("ảnh/video: dự án đích chưa có thì thêm với id cũ; đã có đúng nội dung đó thì dùng chung, không thêm lại", () => {
    const clip = clipOf(["m", "g"])
    const fresh = materialize(clip, {}, origin)
    expect(fresh.assets).toEqual({ A1: IMG, A2: IMG2 })
    const again = materialize(clip, { A1: IMG, A2: IMG2 }, origin)
    expect(again.assets).toEqual({})
    const media = again.nodes.find((n) => n.type === "media")
    expect(media && assetIdOf(media)).toBe("A1")
  })

  test("id ảnh trùng nhưng nội dung khác trong dự án đích thì cấp id mới, không ghi đè ảnh của dự án đích", () => {
    const clip = clipOf(["m", "g"])
    const placed = materialize(clip, { A1: "data:image/png;base64,KHAC" }, origin)
    const media = placed.nodes.find((n) => n.type === "media")
    const newId = media && assetIdOf(media)
    expect(newId).not.toBeNull()
    expect(newId).not.toBe("A1")
    expect(placed.assets[newId ?? ""]).toBe(IMG)
    expect(placed.assets.A1).toBeUndefined() // ảnh có sẵn của dự án đích không nằm trong phần thêm
    const gen = placed.nodes.find((n) => n.type === "generate")
    expect(gen && assetIdOf(gen)).toBe("A2") // ảnh còn lại không trùng nên giữ id
  })

  test("nhóm chỉ có một node cũng dán được", () => {
    const placed = materialize(clipOf(["p"]), {}, origin)
    expect(placed.nodes).toHaveLength(1)
    expect(placed.edges).toHaveLength(0)
    expect(placed.nodes[0]?.position).toEqual(origin)
  })
})

describe("clipSize", () => {
  test("bao trọn cả nhóm: từ mép trái node đầu tới mép phải node cuối, từ mép trên tới mép dưới (ước lượng)", () => {
    const size = clipSize({ nodes: [prompt("a", 100, 50), prompt("b", 700, 400)] })
    expect(size.width).toBe(700 + 300 - 100)
    expect(size.height).toBeGreaterThan(350) // ≥ chênh lệch toạ độ y + chiều cao của node dưới
  })

  test("node đã kéo giãn thì dùng chiều cao đã lưu", () => {
    const tall: AppNode = { ...prompt("a", 0, 0), height: 900 }
    expect(clipSize({ nodes: [tall] }).height).toBe(900)
  })
})

describe("clipMarker / readClipMarker", () => {
  test("chữ đánh dấu đọc ngược ra đúng id; chỉ chứa id và số node, không có nội dung", () => {
    const clip = clipOf(["p", "m", "a", "g"])
    const marker = clipMarker(clip)
    expect(marker).toBe(`[Zephyr Flow workflow:${clip.id} · 4 nodes]`)
    expect(readClipMarker(marker)).toBe(clip.id)
    expect(readClipMarker(`  ${marker}\n`)).toBe(clip.id)
    expect(marker).not.toContain("mèo")
    expect(clipMarker(clipOf(["p"]))).toContain("· 1 node]")
  })

  test("chữ thường, URL, chữ giống nhưng có thêm gì đó thì không phải dấu hiệu", () => {
    expect(readClipMarker("")).toBeNull()
    expect(readClipMarker("https://example.test/a.png")).toBeNull()
    expect(readClipMarker("[Zephyr Flow workflow:c_1 · 3 nodes] kèm thêm")).toBeNull()
    expect(readClipMarker("trước [Zephyr Flow workflow:c_1 · 3 nodes]")).toBeNull()
    expect(readClipMarker("[Zephyr Flow workflow: · 3 nodes]")).toBeNull()
  })
})
