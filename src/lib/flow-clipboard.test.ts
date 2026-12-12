import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { FLOW_CLIPBOARD } from "./storage"
import { readClipMarker } from "../graph/clipboard"
import { useWorkflow } from "../store"
import type { AppEdge, AppNode } from "../types"
import { useToast } from "../ui/toast"
import { copyNodes, pasteNodes, useClipMeta } from "./flow-clipboard"

// chrome.storage.local giả, trong bộ nhớ.
let store: Record<string, unknown> = {}
const local = {
  get: (keys: string | string[] | null) => {
    if (keys === null) return Promise.resolve({ ...store })
    const wanted = Array.isArray(keys) ? keys : [keys]
    const out: Record<string, unknown> = {}
    for (const key of wanted) if (key in store) out[key] = store[key]
    return Promise.resolve(out)
  },
  set: (entries: Record<string, unknown>) => {
    // Như storage thật: những gì ghi vào là bản sao qua JSON, không phải chính object đang dùng.
    for (const [key, value] of Object.entries(entries))
      store[key] = JSON.parse(JSON.stringify(value))
    return Promise.resolve()
  },
}

let written: string[] = []
let clipboardWorks = true

beforeEach(() => {
  store = {}
  written = []
  clipboardWorks = true
  Object.assign(globalThis, { chrome: { storage: { local } } })
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      clipboard: {
        writeText: (text: string) => {
          if (!clipboardWorks) return Promise.reject(new Error("không được phép"))
          written.push(text)
          return Promise.resolve()
        },
      },
    },
  })
  useClipMeta.setState({ nodes: 0 })
})
afterEach(() => {
  delete (globalThis as Record<string, unknown>).chrome
})

const IMG = "data:image/png;base64,AAAA"
const SESSION = { id: null, name: "Dự án", dirty: false }

const nodes: AppNode[] = [
  { id: "p", type: "prompt", position: { x: 100, y: 100 }, data: { text: "mèo" } },
  {
    id: "m",
    type: "media",
    position: { x: 100, y: 400 },
    data: { assetId: "A1", kind: "image", name: "a.png" },
  },
  { id: "a", type: "agent", position: { x: 500, y: 200 }, data: { ratio: "9:16", duration: 5 } },
  { id: "g", type: "generate", position: { x: 900, y: 200 }, data: { mode: "image" } },
]
const edges: AppEdge[] = [
  { id: "e1", source: "p", target: "a", sourceHandle: "out", targetHandle: "text" },
  { id: "e2", source: "m", target: "a", sourceHandle: "out", targetHandle: "refs" },
  { id: "e3", source: "a", target: "g", sourceHandle: "out", targetHandle: "text" },
]

function openProject(
  projectNodes: AppNode[],
  projectEdges: AppEdge[],
  assets: Record<string, string>
): void {
  useWorkflow
    .getState()
    .load({ snapshot: { nodes: projectNodes, edges: projectEdges }, assets, session: SESSION })
}

const lastToast = (): string => useToast.getState().message ?? ""

describe("Sao chép workflow", () => {
  test("ghi bản chép vào storage (một ô) và một dòng đánh dấu vào clipboard hệ điều hành; node vẫn nguyên", async () => {
    openProject(nodes, edges, { A1: IMG })
    const count = await copyNodes(["p", "m", "a"])
    expect(count).toBe(3)
    expect(Object.keys(store)).toEqual([FLOW_CLIPBOARD])
    expect(useClipMeta.getState().nodes).toBe(3)
    expect(written).toHaveLength(1)
    expect(readClipMarker(written[0] ?? "")).not.toBeNull()
    expect(written[0]).not.toContain("mèo") // clipboard hệ điều hành chỉ có id và số node, không có nội dung
    expect(useWorkflow.getState().nodes).toHaveLength(4)
    expect(lastToast()).toContain("Ctrl/⌘+V")
  })

  test("không có node nào được chọn thì không ghi gì", async () => {
    openProject(nodes, edges, {})
    expect(await copyNodes([])).toBe(0)
    expect(store).toEqual({})
    expect(written).toEqual([])
  })

  test("clipboard hệ điều hành không ghi được thì bản chép vẫn nằm trong storage và thông báo nói Ctrl/⌘+V không dùng được", async () => {
    openProject(nodes, edges, { A1: IMG })
    clipboardWorks = false
    expect(await copyNodes(["p"])).toBe(1)
    expect(FLOW_CLIPBOARD in store).toBe(true)
    expect(useClipMeta.getState().nodes).toBe(1)
    expect(lastToast()).toContain("không dùng được")
  })

  test("khóa API không bao giờ lọt vào bản chép", async () => {
    store.klingKey = "KHOA-BI-MAT-KLING"
    store.geminiKey = "KHOA-BI-MAT-GEMINI"
    openProject(nodes, edges, { A1: IMG })
    await copyNodes(["p", "m", "a", "g"])
    const saved = JSON.stringify(store[FLOW_CLIPBOARD])
    expect(saved).not.toContain("KHOA-BI-MAT")
    expect(written.join("")).not.toContain("KHOA-BI-MAT")
  })
})

describe("Dán workflow", () => {
  test("chưa chép gì thì báo và không đổi gì", async () => {
    openProject([], [], {})
    expect(await pasteNodes(() => ({ x: 0, y: 0 }))).toBe(0)
    expect(useWorkflow.getState().nodes).toHaveLength(0)
    expect(lastToast()).toContain("Chưa sao chép")
  })

  test("dán sang DỰ ÁN KHÁC: node và dây mới (id mới, đúng chỗ), ảnh đi theo, node được chọn, một bước undo", async () => {
    openProject(nodes, edges, { A1: IMG })
    await copyNodes(["p", "m", "a", "g"])

    openProject(
      [{ id: "z", type: "prompt", position: { x: 0, y: 0 }, data: { text: "dự án khác" } }],
      [],
      {}
    )
    const made = await pasteNodes((size) => {
      expect(size.width).toBeGreaterThan(0)
      return { x: 2000, y: 3000 }
    })
    expect(made).toBe(4)

    const state = useWorkflow.getState()
    expect(state.nodes).toHaveLength(5)
    expect(state.edges).toHaveLength(3)
    const pasted = state.nodes.filter((n) => n.id !== "z")
    expect(pasted.every((n) => n.selected === true)).toBe(true)
    expect(state.nodes.find((n) => n.id === "z")?.selected).toBeFalsy()
    expect(pasted.some((n) => ["p", "m", "a", "g"].includes(n.id))).toBe(false) // id mới
    expect(Math.min(...pasted.map((n) => n.position.x))).toBe(2000)
    expect(Math.min(...pasted.map((n) => n.position.y))).toBe(3000)
    expect(state.assets.A1).toBe(IMG)
    const ids = new Set(pasted.map((n) => n.id))
    expect(state.edges.every((e) => ids.has(e.source) && ids.has(e.target))).toBe(true)
    expect(lastToast()).toContain("Đã dán 4 node")

    state.undo()
    expect(useWorkflow.getState().nodes.map((n) => n.id)).toEqual(["z"])
  })

  test("dán nhiều lần: mỗi lần một bộ node mới, bản chép trong storage không mất", async () => {
    openProject(nodes, edges, { A1: IMG })
    await copyNodes(["p", "a"])
    await pasteNodes(() => ({ x: 1000, y: 0 }))
    await pasteNodes(() => ({ x: 1000, y: 800 }))
    const state = useWorkflow.getState()
    expect(state.nodes).toHaveLength(8)
    expect(new Set(state.nodes.map((n) => n.id)).size).toBe(8)
    expect(FLOW_CLIPBOARD in store).toBe(true)
  })

  test("bản chép hỏng trong storage thì coi như chưa có gì", async () => {
    store[FLOW_CLIPBOARD] = { version: 99, nodes: "hỏng" }
    openProject([], [], {})
    expect(await pasteNodes(() => ({ x: 0, y: 0 }))).toBe(0)
    expect(useClipMeta.getState().nodes).toBe(0)
  })
})
