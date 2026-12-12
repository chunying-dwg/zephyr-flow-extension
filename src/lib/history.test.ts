import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import {
  HISTORY_INDEX,
  MAX_HISTORY,
  clearHistory,
  deleteHistory,
  listHistory,
  loadHistoryData,
  parseHistoryIndex,
  recordGeneration,
  totalSize,
  trimHistory,
  type HistoryInput,
  type HistoryMeta,
} from "./history"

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
    Object.assign(store, entries)
    return Promise.resolve()
  },
  remove: (keys: string | string[]) => {
    for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key]
    return Promise.resolve()
  },
}

beforeEach(() => {
  store = {}
  Object.assign(globalThis, { chrome: { storage: { local } } })
})
afterEach(() => {
  delete (globalThis as Record<string, unknown>).chrome
})

const input = (patch: Partial<HistoryInput> = {}): HistoryInput => ({
  dataUrl: "data:video/mp4;base64,AAAA",
  kind: "video",
  prompt: "một con mèo",
  model: "Kling 4.0",
  provider: "kling",
  ratio: "9:16",
  duration: 5,
  project: "Dự án 1",
  thumb: null,
  ...patch,
})

describe("recordGeneration / listHistory", () => {
  test("ghi một kết quả: có trong lịch sử, dữ liệu đọc lại đúng, chỉ mục KHÔNG chứa dữ liệu", async () => {
    const meta = await recordGeneration(input(), 1000)
    expect(meta.at).toBe(1000)
    expect(meta.size).toBe("data:video/mp4;base64,AAAA".length)
    const list = await listHistory()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({
      kind: "video",
      prompt: "một con mèo",
      model: "Kling 4.0",
      provider: "kling",
      ratio: "9:16",
      duration: 5,
      project: "Dự án 1",
    })
    expect(await loadHistoryData(meta.id)).toBe("data:video/mp4;base64,AAAA")
    expect(JSON.stringify(store[HISTORY_INDEX])).not.toContain("base64,AAAA")
  })

  test("mới nhất lên đầu", async () => {
    await recordGeneration(input({ prompt: "cũ" }), 1)
    await recordGeneration(input({ prompt: "mới" }), 2)
    expect((await listHistory()).map((e) => e.prompt)).toEqual(["mới", "cũ"])
  })

  test("hai kết quả về cùng lúc: cả hai đều còn (ghi chỉ mục xếp hàng, không ghi đè nhau)", async () => {
    await Promise.all([
      recordGeneration(input({ prompt: "a" }), 1),
      recordGeneration(input({ prompt: "b" }), 2),
      recordGeneration(input({ prompt: "c" }), 3),
    ])
    expect((await listHistory()).map((e) => e.prompt).sort()).toEqual(["a", "b", "c"])
  })

  test(`quá ${MAX_HISTORY} mục: bỏ mục cũ nhất kèm dữ liệu, giữ mục mới`, async () => {
    const first = await recordGeneration(input({ prompt: "đầu tiên" }), 0)
    for (let i = 1; i <= MAX_HISTORY; i += 1)
      await recordGeneration(input({ prompt: `mục ${i}` }), i)
    const list = await listHistory()
    expect(list).toHaveLength(MAX_HISTORY)
    expect(list.some((e) => e.id === first.id)).toBe(false)
    expect(await loadHistoryData(first.id)).toBeNull()
    expect(list[0]?.prompt).toBe(`mục ${MAX_HISTORY}`)
    // Không còn khóa dữ liệu mồ côi nào ngoài các mục trong chỉ mục.
    expect(Object.keys(store).filter((k) => k.startsWith("history:"))).toHaveLength(MAX_HISTORY)
  })

  test("lời nhắc quá dài bị cắt trong chỉ mục", async () => {
    const meta = await recordGeneration(input({ prompt: "x".repeat(10_000) }), 1)
    expect(meta.prompt.length).toBe(4000)
  })

  test("ảnh: thời lượng null được giữ; ảnh xem trước giữ nguyên", async () => {
    await recordGeneration(
      input({
        kind: "image",
        dataUrl: "data:image/png;base64,BBBB",
        duration: null,
        thumb: "data:image/jpeg;base64,CCCC",
      }),
      1
    )
    const [entry] = await listHistory()
    expect(entry?.duration).toBeNull()
    expect(entry?.thumb).toBe("data:image/jpeg;base64,CCCC")
  })
})

describe("deleteHistory / clearHistory", () => {
  test("xóa một mục: mất khỏi chỉ mục và mất dữ liệu; mục khác nguyên", async () => {
    const a = await recordGeneration(input({ prompt: "a" }), 1)
    const b = await recordGeneration(input({ prompt: "b" }), 2)
    await deleteHistory(a.id)
    expect((await listHistory()).map((e) => e.id)).toEqual([b.id])
    expect(await loadHistoryData(a.id)).toBeNull()
    expect(await loadHistoryData(b.id)).not.toBeNull()
  })

  test("xóa hết: sạch cả chỉ mục lẫn dữ liệu; các khóa khác (khóa API, dự án) không bị đụng", async () => {
    store.klingKey = "kl_secret"
    store["workflow:w1"] = { id: "w1" }
    await recordGeneration(input(), 1)
    await recordGeneration(input(), 2)
    await clearHistory()
    expect(await listHistory()).toEqual([])
    expect(Object.keys(store).filter((k) => k.startsWith("history"))).toEqual([])
    expect(store.klingKey).toBe("kl_secret")
    expect(store["workflow:w1"]).toEqual({ id: "w1" })
  })
})

describe("parseHistoryIndex / trimHistory / totalSize", () => {
  const good: HistoryMeta = {
    id: "h1",
    at: 5,
    kind: "image",
    prompt: "p",
    model: "m",
    provider: "gemini",
    ratio: "1:1",
    duration: null,
    project: "d",
    size: 10,
    thumb: null,
  }

  test("bỏ mục hỏng, trùng id, kiểu lạ; không phải mảng thì rỗng", () => {
    expect(parseHistoryIndex("rác")).toEqual([])
    expect(parseHistoryIndex(null)).toEqual([])
    const list = parseHistoryIndex([
      good,
      good,
      { ...good, id: "h2", kind: "audio" },
      { ...good, id: "h3", provider: "runway" },
      { id: 1 },
      null,
      { ...good, id: "h4", at: 9, thumb: "javascript:alert(1)", duration: "x" },
    ])
    expect(list.map((e) => e.id)).toEqual(["h4", "h1"])
    // Ảnh xem trước chỉ nhận data URL ảnh; thời lượng không phải số thì bỏ.
    expect(list[0]?.thumb).toBeNull()
    expect(list[0]?.duration).toBeNull()
  })

  test("trimHistory chia đúng mới / cũ", () => {
    const list = [3, 2, 1].map((at) => ({ ...good, id: `h${at}`, at }))
    const { kept, dropped } = trimHistory(list, 2)
    expect(kept.map((e) => e.id)).toEqual(["h3", "h2"])
    expect(dropped.map((e) => e.id)).toEqual(["h1"])
  })

  test("totalSize cộng dung lượng từng mục", () => {
    expect(totalSize([good, { ...good, id: "h2", size: 5 }])).toBe(15)
    expect(totalSize([])).toBe(0)
  })
})
