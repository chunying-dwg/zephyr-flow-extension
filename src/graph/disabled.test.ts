import { beforeEach, describe, expect, test } from "bun:test"
import { useWorkflow } from "../store"
import type { AppNode } from "../types"
import { disabledIds, isNodeDisabled, withDisabled } from "./disabled"
import { sanitizeSnapshot, serializeSnapshot, toSnapshot } from "./snapshot"

const at = { x: 0, y: 0 }
const prompt = (id: string, disabled?: boolean): AppNode => ({ id, type: "prompt", position: at, data: { text: "mèo", ...(disabled ? { disabled } : {}) } })
const agent = (id: string): AppNode => ({ id, type: "agent", position: at, data: { ratio: "1:1", duration: 5 } })
const generate = (id: string): AppNode => ({ id, type: "generate", position: at, data: { mode: "image" } })
const media = (id: string): AppNode => ({ id, type: "media", position: at, data: { assetId: null, kind: null, name: "" } })

describe("isNodeDisabled / disabledIds / withDisabled", () => {
  test("node không có trường `disabled` là đang bật; không có node cũng không phải node tắt", () => {
    expect(isNodeDisabled(prompt("p"))).toBe(false)
    expect(isNodeDisabled(undefined)).toBe(false)
    expect(isNodeDisabled(prompt("p", true))).toBe(true)
  })

  test("disabledIds chỉ gom node đang tắt", () => {
    expect([...disabledIds([prompt("p1", true), prompt("p2"), agent("a")])]).toEqual(["p1"])
  })

  test("tắt thêm trường, bật lại thì BỎ hẳn trường (không để `disabled: false`) nên giống hệt node chưa từng tắt", () => {
    const original = prompt("p")
    const off = withDisabled(original, true)
    expect(off.data).toEqual({ text: "mèo", disabled: true })
    const on = withDisabled(off, false)
    expect(on.data).toEqual({ text: "mèo" })
    expect("disabled" in on.data).toBe(false)
    expect(JSON.stringify(on)).toBe(JSON.stringify(original))
  })

  test("đã ở đúng trạng thái thì trả về chính node đó (không tạo bản sao)", () => {
    const on = prompt("p")
    const off = prompt("p", true)
    expect(withDisabled(on, false)).toBe(on)
    expect(withDisabled(off, true)).toBe(off)
  })

  test("không đụng dữ liệu khác của node (Agent giữ khung và thời lượng, Tạo ảnh/video giữ kết quả)", () => {
    const g: AppNode = { id: "g", type: "generate", position: at, data: { mode: "video", result: { assetId: "a1", kind: "video" } } }
    expect(withDisabled(g, true).data).toEqual({ mode: "video", result: { assetId: "a1", kind: "video" }, disabled: true })
    expect(withDisabled(agent("a"), true).data).toEqual({ ratio: "1:1", duration: 5, disabled: true })
  })
})

describe("lưu / đọc cờ tắt", () => {
  const nodes: AppNode[] = [prompt("p", true), agent("a"), generate("g"), media("m")].map((n) => (n.id === "a" || n.id === "g" ? withDisabled(n, true) : n))

  test("cờ tắt đi qua toSnapshot → JSON → sanitize ở cả bốn loại node; node đang bật không có trường", () => {
    const loaded = sanitizeSnapshot(JSON.parse(serializeSnapshot(toSnapshot(nodes, []))))
    expect(loaded.nodes.map((n) => [n.id, n.data.disabled])).toEqual([["p", true], ["a", true], ["g", true], ["m", undefined]])
    expect(loaded.nodes.every((n) => n.data.disabled === undefined || n.data.disabled === true)).toBe(true)
    expect("disabled" in (loaded.nodes[3]?.data ?? {})).toBe(false)
  })

  test("giá trị hỏng (false, chuỗi, số) đọc thành đang bật, không ghi trường", () => {
    const raw = {
      nodes: [
        { id: "p1", type: "prompt", position: at, data: { text: "x", disabled: false } },
        { id: "p2", type: "prompt", position: at, data: { text: "x", disabled: "true" } },
        { id: "p3", type: "prompt", position: at, data: { text: "x", disabled: 1 } },
      ],
      edges: [],
    }
    const loaded = sanitizeSnapshot(raw)
    expect(loaded.nodes.map((n) => "disabled" in n.data)).toEqual([false, false, false])
  })
})

describe("store.setNodesDisabled", () => {
  beforeEach(() => {
    useWorkflow.setState({ nodes: [prompt("p1"), prompt("p2"), agent("a")], edges: [] })
    useWorkflow.getState().commit()
  })

  test("tắt rồi bật lại; trả về số node thực sự đổi; bật lại node đang bật thì không đổi gì", () => {
    const { setNodesDisabled } = useWorkflow.getState()
    expect(setNodesDisabled(["p1", "a"], true)).toBe(2)
    expect(useWorkflow.getState().nodes.map((n) => n.data.disabled)).toEqual([true, undefined, true])
    expect(setNodesDisabled(["p1"], true)).toBe(0)
    expect(setNodesDisabled(["p1", "a", "p2"], false)).toBe(2)
    expect(useWorkflow.getState().nodes.every((n) => !("disabled" in n.data))).toBe(true)
  })

  test("id không tồn tại bị bỏ qua", () => {
    expect(useWorkflow.getState().setNodesDisabled(["nope"], true)).toBe(0)
  })

  test("mỗi lần đổi là một mốc undo: hoàn tác bật lại, làm lại tắt lại", () => {
    const { setNodesDisabled, undo, redo } = useWorkflow.getState()
    setNodesDisabled(["p1"], true)
    expect(useWorkflow.getState().nodes[0]?.data.disabled).toBe(true)
    undo()
    expect(useWorkflow.getState().nodes[0]?.data.disabled).toBeUndefined()
    redo()
    expect(useWorkflow.getState().nodes[0]?.data.disabled).toBe(true)
  })

  test("không đổi gì thì không tạo mốc undo và không đánh dấu chưa lưu", () => {
    useWorkflow.setState((s) => ({ session: { ...s.session, dirty: false } }))
    const before = useWorkflow.getState().history
    useWorkflow.getState().setNodesDisabled(["p1"], false)
    expect(useWorkflow.getState().history).toBe(before)
    expect(useWorkflow.getState().session.dirty).toBe(false)
  })

  test("nhân bản node tắt thì bản sao cũng tắt (đúng bản gốc)", () => {
    useWorkflow.getState().setNodesDisabled(["p1"], true)
    const [copy] = useWorkflow.getState().cloneNodes(["p1"])
    const node = useWorkflow.getState().nodes.find((n) => n.id === copy)
    expect(node?.data.disabled).toBe(true)
  })
})
