import { beforeEach, describe, expect, test } from "bun:test"
import type { AppNode } from "../types"
import { parseRuns, persistedRuns, progressOf, summarizeProgress, useRuns } from "./runs"

const at = { x: 0, y: 0 }
const agent = (id: string): AppNode => ({ id, type: "agent", position: at, data: { instruction: "", model: "" } })
const generate = (id: string): AppNode => ({
  id,
  type: "generate",
  position: at,
  data: { mode: "image", ratio: "1:1" },
})
const prompt = (id: string): AppNode => ({ id, type: "prompt", position: at, data: { text: "" } })

describe("summarizeProgress", () => {
  test("không có node chạy được → chưa chạy, 0/0", () => {
    expect(summarizeProgress([])).toEqual({ status: "idle", done: 0, total: 0 })
  })

  test("xong hết → Hoàn thành", () => {
    expect(summarizeProgress(["done", "done"])).toEqual({ status: "done", done: 2, total: 2 })
  })

  test("đang chạy thắng mọi trạng thái khác, kể cả lỗi", () => {
    expect(summarizeProgress(["done", "error", "running", "idle"]).status).toBe("running")
  })

  test("có lỗi (không còn node nào đang chạy) → Có lỗi, vẫn đếm số node đã xong", () => {
    expect(summarizeProgress(["done", "error", "idle"])).toEqual({ status: "error", done: 1, total: 3 })
  })

  test("xong một phần, phần còn lại chưa chạy → partial; chưa gì cả → idle", () => {
    expect(summarizeProgress(["done", "idle"]).status).toBe("partial")
    expect(summarizeProgress(["idle", "idle"])).toEqual({ status: "idle", done: 0, total: 2 })
  })
})

describe("progressOf / persistedRuns", () => {
  const nodes = [agent("a"), generate("g"), prompt("p")]

  test("chỉ tính node chạy được; node chưa có trong bảng là chưa chạy", () => {
    expect(progressOf(nodes, { a: "done" })).toEqual({ status: "partial", done: 1, total: 2 })
    expect(progressOf([prompt("p")], {})).toEqual({ status: "idle", done: 0, total: 0 })
  })

  test("node đang tắt không tính vào tiến trình", () => {
    const off = (n: AppNode): AppNode => ({ ...n, data: { ...n.data, disabled: true } }) as AppNode
    expect(progressOf([off(agent("a")), generate("g")], { g: "done" })).toEqual({ status: "done", done: 1, total: 1 })
    expect(progressOf([off(agent("a")), off(generate("g"))], {})).toEqual({ status: "idle", done: 0, total: 0 })
  })

  test("node Tạo ảnh/video mà mọi Agent nối vào đều tắt cũng không tính (không Agent nào ra kết quả cho nó); còn một Agent bật thì vẫn tính", () => {
    const off = (n: AppNode): AppNode => ({ ...n, data: { ...n.data, disabled: true } }) as AppNode
    const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target, sourceHandle: "out", targetHandle: "text" })
    const allOff = [off(agent("a1")), agent("a2"), generate("g1"), generate("g2")]
    // g1 chỉ nối a1 (tắt) → bỏ; g2 nối a2 (bật) → tính; a2 tính.
    expect(progressOf(allOff, { a2: "done", g2: "done" }, [edge("a1", "g1"), edge("a2", "g2")])).toEqual({ status: "done", done: 2, total: 2 })
    // g1 nối cả a1 (tắt) lẫn a2 (bật) → còn tính.
    expect(progressOf(allOff, {}, [edge("a1", "g1"), edge("a2", "g1"), edge("a2", "g2")]).total).toBe(3)
    // Không truyền dây thì chỉ loại node tắt.
    expect(progressOf(allOff, {}).total).toBe(3)
  })

  test("chỉ lưu done / error của node còn tồn tại; running và node đã xóa bị bỏ", () => {
    expect(
      persistedRuns(nodes, { a: "running", g: "error", p: "done", gone: "done" })
    ).toEqual({ g: "error" })
    expect(persistedRuns(nodes, { a: "done", g: "done" })).toEqual({ a: "done", g: "done" })
  })
})

describe("parseRuns", () => {
  test("giữ done/error, bỏ giá trị lạ và dữ liệu không phải object", () => {
    expect(parseRuns({ a: "done", b: "error", c: "running", d: 1, e: null })).toEqual({
      a: "done",
      b: "error",
    })
    expect(parseRuns(null)).toEqual({})
    expect(parseRuns([])).toEqual({})
    expect(parseRuns("done")).toEqual({})
  })
})

describe("kho tiến trình", () => {
  beforeEach(() => useRuns.getState().reset())

  test("set đổi đúng một node; reset thay toàn bộ và không giữ tham chiếu vào đối số", () => {
    useRuns.getState().set("a", "running")
    useRuns.getState().set("b", "done")
    expect(useRuns.getState().statuses).toEqual({ a: "running", b: "done" })
    const next = { c: "error" as const }
    useRuns.getState().reset(next)
    expect(useRuns.getState().statuses).toEqual({ c: "error" })
    expect(useRuns.getState().statuses).not.toBe(next)
    useRuns.getState().reset()
    expect(useRuns.getState().statuses).toEqual({})
  })
})

describe("useRuns.startedAt (mốc bắt đầu chạy)", () => {
  beforeEach(() => useRuns.getState().reset())

  test("đặt running thì ghi mốc; đặt lại running khi đang chạy giữ mốc cũ", async () => {
    useRuns.getState().set("a", "running")
    const first = useRuns.getState().startedAt.a
    expect(typeof first).toBe("number")
    await new Promise((resolve) => setTimeout(resolve, 5))
    useRuns.getState().set("a", "running")
    expect(useRuns.getState().startedAt.a).toBe(first)
  })

  test("xong / lỗi / idle thì bỏ mốc; mốc của node khác không bị đụng", () => {
    useRuns.getState().set("a", "running")
    useRuns.getState().set("b", "running")
    useRuns.getState().set("a", "done")
    expect(useRuns.getState().startedAt.a).toBeUndefined()
    expect(useRuns.getState().startedAt.b).toBeDefined()
    useRuns.getState().set("b", "error")
    expect(useRuns.getState().startedAt).toEqual({})
  })

  test("reset (mở / tạo dự án khác) xóa hết mốc", () => {
    useRuns.getState().set("a", "running")
    useRuns.getState().reset({ z: "done" })
    expect(useRuns.getState().startedAt).toEqual({})
    expect(useRuns.getState().statuses).toEqual({ z: "done" })
  })
})
