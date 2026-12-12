import { beforeEach, describe, expect, test } from "bun:test"
import { useWorkflow } from "../store"
import { DEFAULT_AGENT_DATA, DEFAULT_PROJECT } from "../types"
import { createHistory } from "./history"
import { serializeSnapshot } from "./snapshot"

const at = { x: 0, y: 0 }

beforeEach(() => {
  useWorkflow.setState({
    nodes: [],
    edges: [],
    defaults: DEFAULT_PROJECT,
    history: createHistory(serializeSnapshot({ nodes: [], edges: [] })),
  })
})

describe("khung và thời lượng đặt riêng từng Agent", () => {
  test("Agent mới có khung / thời lượng mặc định; node Tạo ảnh/video mới chỉ có định dạng (không có khung riêng)", () => {
    const agent = useWorkflow.getState().addNode("agent", at)
    const generate = useWorkflow.getState().addNode("generate", at)
    expect(agent.data).toEqual(DEFAULT_AGENT_DATA)
    expect(generate.data).toEqual({ mode: DEFAULT_PROJECT.mode })
  })

  test("mỗi Agent mới là một bản sao riêng: sửa Agent này không đổi Agent kia", () => {
    const a = useWorkflow.getState().addNode("agent", at)
    const b = useWorkflow.getState().addNode("agent", at)
    useWorkflow.getState().updateNodeData(a.id, "agent", { ratio: "16:9", duration: 5 })
    const nodes = useWorkflow.getState().nodes
    expect(nodes.find((n) => n.id === a.id)?.data).toEqual({ ratio: "16:9", duration: 5 })
    expect(nodes.find((n) => n.id === b.id)?.data).toEqual(DEFAULT_AGENT_DATA)
    expect(DEFAULT_AGENT_DATA).toEqual({ ratio: "9:16", duration: 10 })
  })

  test("đổi khung là một bước undo / redo (Ctrl+Z trả khung cũ về)", () => {
    const a = useWorkflow.getState().addNode("agent", at)
    useWorkflow.getState().updateNodeData(a.id, "agent", { ratio: "16:9" })
    useWorkflow.getState().commit()
    const ratio = () => {
      const node = useWorkflow.getState().nodes.find((n) => n.id === a.id)
      return node?.type === "agent" ? node.data.ratio : undefined
    }
    expect(ratio()).toBe("16:9")
    useWorkflow.getState().undo()
    expect(ratio()).toBe(DEFAULT_AGENT_DATA.ratio)
    useWorkflow.getState().redo()
    expect(ratio()).toBe("16:9")
  })

  test("khung và thời lượng nằm trong bản để lưu cùng node Agent, không nằm ở mặc định của dự án", () => {
    const a = useWorkflow.getState().addNode("agent", at)
    useWorkflow.getState().updateNodeData(a.id, "agent", { ratio: "1:1", duration: 20 })
    const { snapshot } = useWorkflow.getState().serialize()
    expect(snapshot.nodes.find((n) => n.id === a.id)?.data).toEqual({ ratio: "1:1", duration: 20 })
    expect(JSON.stringify(snapshot.defaults)).not.toMatch(/ratio|duration/i)
  })
})
