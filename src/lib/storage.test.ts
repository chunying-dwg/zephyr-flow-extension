import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import type { SavedWorkflow } from "./storage"

// chrome.storage.local giả, trong bộ nhớ: đủ cho get (khóa / mảng khóa / null), set, remove; ghi lại các lần set để biết khóa nào bị ghi.
let store: Record<string, unknown> = {}
let setCalls: string[][] = []
const local = {
  get: (keys: string | string[] | null) => {
    if (keys === null) return Promise.resolve({ ...store })
    const wanted = Array.isArray(keys) ? keys : [keys]
    const out: Record<string, unknown> = {}
    for (const key of wanted) if (key in store) out[key] = store[key]
    return Promise.resolve(out)
  },
  set: (entries: Record<string, unknown>) => {
    setCalls.push(Object.keys(entries))
    Object.assign(store, entries)
    return Promise.resolve()
  },
  remove: (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key]
    return Promise.resolve()
  },
}
import { deleteWorkflow, listWorkflows, saveWorkflow } from "./storage"

const workflow = (id: string, updatedAt: number, name = id): SavedWorkflow => ({
  id,
  name,
  updatedAt,
  snapshot: { nodes: [], edges: [] },
  assets: {},
  runs: {},
})

beforeEach(() => {
  store = {}
  setCalls = []
  Object.assign(globalThis, { chrome: { storage: { local } } })
})

afterEach(() => {
  delete (globalThis as Record<string, unknown>).chrome
})

describe("dự án đã lưu: mỗi dự án một khóa riêng", () => {
  test("lưu chỉ ghi đúng khóa của dự án đó, không đụng dự án khác (tự lưu gọi hàm này thường xuyên)", async () => {
    store["workflow:other"] = workflow("other", 1)
    await saveWorkflow(workflow("w1", 5))
    const written = setCalls.flat()
    expect(written).toEqual(["workflow:w1"])
    expect(store["workflow:other"]).toEqual(workflow("other", 1))
  })

  test("lưu lại cùng id thì ghi đè đúng dự án đó", async () => {
    await saveWorkflow(workflow("w1", 5, "cũ"))
    await saveWorkflow(workflow("w1", 9, "mới"))
    const list = await listWorkflows()
    expect(list.map((w) => [w.id, w.name])).toEqual([["w1", "mới"]])
  })

  test("danh sách: mới nhất trước, bỏ qua khóa không phải dự án (bản nháp, khóa API…)", async () => {
    store["workflow:a"] = workflow("a", 1)
    store["workflow:b"] = workflow("b", 3)
    store["draft"] = { name: "nháp" }
    store["klingKey"] = "bí mật"
    const list = await listWorkflows()
    expect(list.map((w) => w.id)).toEqual(["b", "a"])
  })

  test("xóa chỉ bỏ đúng một dự án", async () => {
    store["workflow:a"] = workflow("a", 1)
    store["workflow:b"] = workflow("b", 3)
    await deleteWorkflow("a")
    expect(Object.keys(store)).toEqual(["workflow:b"])
  })
})

describe("chuyển dự án của bản cũ (khóa `workflows` gom hết) sang khóa riêng", () => {
  test("mọi dự án cũ xuất hiện trong danh sách, khóa cũ bị xóa", async () => {
    store["workflows"] = { x: workflow("x", 2), y: workflow("y", 4) }
    const list = await listWorkflows()
    expect(list.map((w) => w.id)).toEqual(["y", "x"])
    expect("workflows" in store).toBe(false)
    expect(Object.keys(store).sort()).toEqual(["workflow:x", "workflow:y"])
  })

  test("dự án đã có khóa riêng (bản mới hơn từ lần chuyển dở dang) không bị bản cũ ghi đè", async () => {
    store["workflows"] = { x: workflow("x", 2, "bản cũ"), y: workflow("y", 4) }
    store["workflow:x"] = workflow("x", 9, "bản mới")
    const list = await listWorkflows()
    expect(list.find((w) => w.id === "x")?.name).toBe("bản mới")
    expect("workflows" in store).toBe(false)
  })

  test("không có khóa cũ thì không ghi gì", async () => {
    store["workflow:a"] = workflow("a", 1)
    await listWorkflows()
    expect(setCalls).toEqual([])
  })
})
