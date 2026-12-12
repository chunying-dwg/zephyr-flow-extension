import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { createHistory } from "../graph/history"
import { serializeSnapshot } from "../graph/snapshot"
import { defaultName, useWorkflow } from "../store"
import { useToast } from "../ui/toast"
import { DEFAULT_PROJECT } from "../types"
import { autosaveNow, startProjectAutosave } from "./autosave"
import { resetContextLostNotice } from "./extension-context"
import type { SavedWorkflow } from "./storage"

// Không mock module (bun giữ mock toàn cục, sẽ rò sang file test khác): dùng chrome.storage.local giả, đủ để thấy dự án nào được ghi.
let store: Record<string, unknown> = {}
let writes: string[] = []
let beforeWrite: () => Promise<void> | void = () => undefined
let failWith: Error | null = null

function fakeLocal() {
  return {
    get: (keys: string | string[] | null) => {
      if (keys === null) return Promise.resolve({ ...store })
      const out: Record<string, unknown> = {}
      for (const key of Array.isArray(keys) ? keys : [keys]) if (key in store) out[key] = store[key]
      return Promise.resolve(out)
    },
    set: async (entries: Record<string, unknown>) => {
      await beforeWrite()
      if (failWith) throw failWith
      writes.push(...Object.keys(entries))
      Object.assign(store, entries)
    },
    remove: (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) delete store[key]
      return Promise.resolve()
    },
  }
}

const savedProjects = (): SavedWorkflow[] =>
  Object.entries(store)
    .filter(([key]) => key.startsWith("workflow:"))
    .map(([, value]) => value as SavedWorkflow)

// startProjectAutosave nghe window/document: bản tối thiểu, chỉ trong lúc test (để không đổi cách các test khác nhìn thấy môi trường).
const globals = globalThis as Record<string, unknown>
const target = () => ({ visibilityState: "visible", addEventListener: () => undefined, removeEventListener: () => undefined })

const at = { x: 0, y: 0 }
let toastCount = 0
let unsubscribeToast: () => void = () => undefined
let stop: () => void = () => undefined

function reset(session: { id: string | null; name: string; dirty: boolean }) {
  useWorkflow.setState({
    nodes: [],
    edges: [],
    assets: {},
    session,
    defaults: DEFAULT_PROJECT,
    history: createHistory(serializeSnapshot({ nodes: [], edges: [] })),
  })
}

beforeEach(() => {
  store = {}
  writes = []
  beforeWrite = () => undefined
  failWith = null
  toastCount = 0
  resetContextLostNotice()
  globals.chrome = { storage: { local: fakeLocal() } }
  globals.window = target()
  globals.document = target()
  unsubscribeToast = useToast.subscribe(() => void (toastCount += 1))
  reset({ id: null, name: "Dự án thử", dirty: false })
  stop = startProjectAutosave() // dọn bộ hẹn giờ sau mỗi test: lượt tự lưu 3 giây không được chạy sang test khác
})

afterEach(() => {
  stop()
  unsubscribeToast()
  delete globals.window
  delete globals.document
  delete globals.chrome
})

describe("autosaveNow", () => {
  test("không có thay đổi chưa lưu thì không ghi gì", async () => {
    useWorkflow.getState().addNode("prompt", at)
    useWorkflow.setState((s) => ({ session: { ...s.session, dirty: false } }))
    await autosaveNow()
    expect(writes).toEqual([])
  })

  test("dự án mới còn trống (chưa có node nào) thì chưa tạo dự án trong danh sách", async () => {
    useWorkflow.setState((s) => ({ session: { ...s.session, dirty: true } }))
    await autosaveNow()
    expect(writes).toEqual([])
  })

  test("dự án mới có node: tạo dự án trong danh sách, đánh dấu đã lưu; các lần sau ghi đè đúng dự án đó (không đẻ thêm bản)", async () => {
    useWorkflow.getState().addNode("prompt", at)
    await autosaveNow()
    const first = savedProjects()
    expect(first).toHaveLength(1)
    expect(first[0]?.name).toBe("Dự án thử")
    expect(first[0]?.snapshot.nodes).toHaveLength(1)
    const id = first[0]?.id ?? ""
    expect(useWorkflow.getState().session).toEqual({ id, name: "Dự án thử", dirty: false })

    useWorkflow.getState().addNode("agent", at)
    await autosaveNow()
    const second = savedProjects()
    expect(second).toHaveLength(1) // vẫn một dự án
    expect(second[0]?.id).toBe(id)
    expect(second[0]?.snapshot.nodes).toHaveLength(2)
  })

  test("tên trống thì dùng tên mặc định, không lưu dự án không tên", async () => {
    reset({ id: null, name: "   ", dirty: false })
    useWorkflow.getState().addNode("prompt", at)
    await autosaveNow()
    expect(savedProjects()[0]?.name).toBe(defaultName())
  })

  test("dự án đã có id (đã từng lưu) thì lưu dù đang trống: xóa hết node cũng là một thay đổi cần lưu", async () => {
    reset({ id: "w-cu", name: "Bản đã lưu", dirty: true })
    await autosaveNow()
    expect(savedProjects().map((w) => w.id)).toEqual(["w-cu"])
    expect(useWorkflow.getState().session.dirty).toBe(false)
  })

  test("sửa tiếp trong lúc đang ghi: giữ cờ 'chưa lưu' để lượt sau ghi nốt phần mới", async () => {
    useWorkflow.getState().addNode("prompt", at)
    beforeWrite = () => {
      useWorkflow.getState().addNode("agent", at)
    }
    await autosaveNow()
    expect(savedProjects()[0]?.snapshot.nodes).toHaveLength(1) // bản ghi là bản lúc bắt đầu
    expect(useWorkflow.getState().nodes).toHaveLength(2)
    expect(useWorkflow.getState().session.dirty).toBe(true)

    beforeWrite = () => undefined
    await autosaveNow()
    expect(savedProjects()[0]?.snapshot.nodes).toHaveLength(2)
    expect(useWorkflow.getState().session.dirty).toBe(false)
  })

  test("đang ghi dở thì lượt thứ hai không ghi chồng", async () => {
    useWorkflow.getState().addNode("prompt", at)
    let release: () => void = () => undefined
    beforeWrite = () => new Promise<void>((resolve) => void (release = resolve))
    const first = autosaveNow()
    await Promise.resolve()
    await autosaveNow() // đang ghi dở: chỉ hẹn lại
    expect(writes).toEqual([])
    release()
    await first
    expect(writes).toHaveLength(1)
  })

  test("cửa sổ mở từ trước khi extension cập nhật (context invalidated): báo rõ phải mở lại editor thay vì lỗi chung, vẫn giữ cờ 'chưa lưu'", async () => {
    useWorkflow.getState().addNode("prompt", at)
    failWith = new Error("Extension context invalidated.")
    await autosaveNow()
    expect(toastCount).toBe(1)
    expect(useToast.getState().message).toContain("mở lại editor")
    expect(useToast.getState().message).not.toContain("Extension context invalidated")
    expect(useWorkflow.getState().session.dirty).toBe(true)
    expect(savedProjects()).toHaveLength(0)
  })

  // Để cuối cùng và tự dọn: cờ "đã báo lỗi" nằm trong module, chỉ được xóa khi một lần lưu thành công.
  test("ghi lỗi: báo một lần (không báo lại mỗi lần thử), vẫn giữ cờ 'chưa lưu'; lưu được lại thì lỗi mới được báo lại", async () => {
    try {
      useWorkflow.getState().addNode("prompt", at)
      failWith = new Error("đầy ổ")
      await autosaveNow()
      await autosaveNow()
      expect(toastCount).toBe(1)
      expect(useToast.getState().message).toContain("đầy ổ")
      expect(useWorkflow.getState().session.dirty).toBe(true)

      failWith = null
      await autosaveNow()
      expect(savedProjects()).toHaveLength(1)
      expect(useWorkflow.getState().session.dirty).toBe(false)

      useWorkflow.getState().addNode("agent", at)
      failWith = new Error("lại đầy")
      await autosaveNow()
      expect(toastCount).toBe(2)
      expect(useToast.getState().message).toContain("lại đầy")
    } finally {
      failWith = null
      await autosaveNow() // lưu thành công để xóa cờ báo lỗi, không ảnh hưởng test khác
    }
  })
})
