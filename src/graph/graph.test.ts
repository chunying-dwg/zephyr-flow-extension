import { describe, expect, test } from "bun:test"
import { DEFAULT_AGENT_DATA, DEFAULT_PROJECT, type AppEdge, type AppNode } from "../types"
import {
  canRedo,
  canUndo,
  createHistory,
  currentEntry,
  pushHistory,
  redoHistory,
  undoHistory,
} from "./history"
import { canConnect, edgeKind, portTypeOf } from "./rules"
import { NODE_MAX_HEIGHT, NODE_MIN_HEIGHT } from "./defs"
import { decorateEdges, sanitizeSnapshot, toSnapshot } from "./snapshot"

const at = { x: 0, y: 0 }
const media = (id: string): AppNode => ({
  id,
  type: "media",
  position: at,
  data: { assetId: null, kind: null, name: "" },
})
const prompt = (id: string): AppNode => ({ id, type: "prompt", position: at, data: { text: "" } })
const agent = (id: string): AppNode => ({ id, type: "agent", position: at, data: { ...DEFAULT_AGENT_DATA } })
const generate = (id: string): AppNode => ({
  id,
  type: "generate",
  position: at,
  data: { mode: "image" },
})
const edge = (id: string, source: string, target: string, targetHandle: string): AppEdge => ({
  id,
  source,
  target,
  sourceHandle: "out",
  targetHandle,
})
const link = (source: string, target: string, targetHandle: string) => ({
  source,
  target,
  sourceHandle: "out",
  targetHandle,
})

describe("canConnect", () => {
  // Một luồng: Ảnh/Video + Lời nhắc → Agent (nơi render) → Tạo ảnh/video (nơi nhận kết quả).
  const nodes = [media("m"), prompt("p"), agent("a1"), agent("a2"), generate("g1"), generate("g2")]

  test("luồng chuẩn: Ảnh/Video → Agent.refs, Lời nhắc → Agent.text, Agent → Tạo ảnh/video", () => {
    expect(canConnect(nodes, [], link("m", "a1", "refs")).ok).toBe(true)
    expect(canConnect(nodes, [], link("p", "a1", "text")).ok).toBe(true)
    expect(canConnect(nodes, [], link("a1", "g1", "text")).ok).toBe(true)
  })

  test("sai kiểu cổng bị từ chối, có lý do", () => {
    const wrong = canConnect(nodes, [], link("p", "a1", "refs"))
    expect(wrong.ok).toBe(false)
    expect(wrong.ok === false && wrong.reason).toContain("Không nối")
    expect(canConnect(nodes, [], link("m", "a1", "text")).ok).toBe(false)
  })

  test("Tạo ảnh/video chỉ nhận dây từ Agent: Lời nhắc, Ảnh/Video, Tạo ảnh/video nối thẳng vào đều bị từ chối", () => {
    const prompt = canConnect(nodes, [], link("p", "g1", "text"))
    expect(prompt.ok).toBe(false)
    expect(prompt.ok === false && prompt.reason).toBe("Tạo ảnh/video chỉ nhận dây từ Agent")
    // Ảnh/Video và kết quả của Tạo ảnh/video khác còn sai cả kiểu cổng (ảnh/video vào cổng văn bản).
    expect(canConnect(nodes, [], link("m", "g1", "text")).ok).toBe(false)
    expect(canConnect(nodes, [], link("g2", "g1", "text")).ok).toBe(false)
  })

  test("mỗi Tạo ảnh/video nhận kết quả từ đúng một Agent (hai Agent tốn hai lượt sinh mà chỉ giữ một kết quả)", () => {
    const second = canConnect(nodes, [edge("e", "a1", "g1", "text")], link("a2", "g1", "text"))
    expect(second.ok).toBe(false)
    expect(second.ok === false && second.reason).toBe("Tạo ảnh/video chỉ nhận kết quả từ một Agent")
    // Một Agent thì nối được tới nhiều node Tạo ảnh/video.
    expect(canConnect(nodes, [edge("e", "a1", "g1", "text")], link("a1", "g2", "text")).ok).toBe(true)
  })

  test("Tạo ảnh/video không còn cổng tham chiếu", () => {
    expect(canConnect(nodes, [], link("m", "g1", "refs")).ok).toBe(false)
    expect(canConnect(nodes, [], link("a1", "g1", "refs")).ok).toBe(false)
  })

  test("Agent chỉ nối ra Tạo ảnh/video: không nối sang Agent khác", () => {
    const toAgent = canConnect(nodes, [], link("a1", "a2", "text"))
    expect(toAgent.ok).toBe(false)
    expect(toAgent.ok === false && toAgent.reason).toBe("Agent chỉ nối tới Tạo ảnh/video")
    // Dây Agent → Tạo ảnh/video mang văn bản nhưng được vẽ như dây ảnh/video (cổng có `look: "media"`).
    expect(edgeKind(nodes, edge("e", "a1", "g1", "text"))).toBe("media")
    expect(portTypeOf(nodes, "a1", "out", "out")).toBe("text")
    expect(portTypeOf(nodes, "g1", "text", "in")).toBe("text")
  })

  test("kết quả Tạo ảnh/video làm ảnh/video tham chiếu cho Agent được; không vào cổng văn bản", () => {
    expect(canConnect(nodes, [], link("g1", "a1", "refs")).ok).toBe(true)
    expect(canConnect(nodes, [], link("g1", "a1", "text")).ok).toBe(false)
  })

  test("chặn tự nối, nối trùng và vòng lặp", () => {
    expect(canConnect(nodes, [], link("a1", "a1", "refs")).ok).toBe(false)

    const edges = [edge("e1", "m", "a1", "refs")]
    expect(canConnect(nodes, edges, link("m", "a1", "refs")).ok).toBe(false)

    // Agent → Tạo ảnh/video, rồi kết quả lại làm tham chiếu cho chính Agent đó: vòng lặp.
    const loop = canConnect(nodes, [edge("e2", "a1", "g1", "text")], link("g1", "a1", "refs"))
    expect(loop.ok).toBe(false)
    expect(loop.ok === false && loop.reason).toContain("vòng lặp")
  })

  test("cổng vào của Agent nhận được nhiều dây (nhiều ảnh/video tham chiếu, nhiều Lời nhắc)", () => {
    const more = [...nodes, media("m2"), prompt("p2")]
    expect(canConnect(more, [edge("e1", "m", "a1", "refs")], link("m2", "a1", "refs")).ok).toBe(true)
    expect(canConnect(more, [edge("e2", "p", "a1", "text")], link("p2", "a1", "text")).ok).toBe(true)
  })

  test("node hoặc cổng không tồn tại", () => {
    expect(canConnect(nodes, [], link("ghost", "a1", "refs")).ok).toBe(false)
    expect(canConnect(nodes, [], link("m", "a1", "khong-co")).ok).toBe(false)
  })

  test("edgeKind trả về kiểu của cổng ra", () => {
    expect(edgeKind(nodes, edge("e", "p", "a1", "text"))).toBe("text")
    expect(edgeKind(nodes, edge("e", "m", "a1", "refs"))).toBe("media")
  })
})

describe("history", () => {
  test("push / undo / redo", () => {
    let h = createHistory("a")
    h = pushHistory(h, "b")
    h = pushHistory(h, "c")
    expect(currentEntry(h)).toBe("c")

    const u1 = undoHistory(h)
    expect(u1 && currentEntry(u1)).toBe("b")
    const u2 = u1 && undoHistory(u1)
    expect(u2 && currentEntry(u2)).toBe("a")
    expect(u2 && undoHistory(u2)).toBeNull()

    const r = u2 && redoHistory(u2)
    expect(r && currentEntry(r)).toBe("b")
  })

  test("push cùng nội dung thì không tạo mốc", () => {
    const h = createHistory("a")
    expect(pushHistory(h, "a")).toBe(h)
  })

  test("làm việc mới sau undo xóa nhánh redo", () => {
    let h = pushHistory(createHistory("a"), "b")
    const back = undoHistory(h)
    expect(back).not.toBeNull()
    h = back ?? h
    expect(canRedo(h)).toBe(true)
    h = pushHistory(h, "x")
    expect(canRedo(h)).toBe(false)
    expect(canUndo(h)).toBe(true)
  })

  test("giới hạn số mốc", () => {
    let h = createHistory("0")
    for (let i = 1; i <= 10; i++) h = pushHistory(h, String(i), 5)
    expect(h.entries).toHaveLength(5)
    expect(currentEntry(h)).toBe("10")
  })
})

describe("snapshot", () => {
  test("toSnapshot bỏ các trường React Flow tự thêm", () => {
    const messy = {
      ...media("m"),
      selected: true,
      measured: { width: 1, height: 2 },
      dragging: true,
    }
    const snap = toSnapshot([messy], [])
    expect(snap.nodes[0]).toEqual(media("m"))
  })

  test("decorateEdges gắn class theo kiểu dữ liệu", () => {
    const nodes = [prompt("p"), generate("g")]
    const [decorated] = decorateEdges(nodes, [edge("e", "p", "g", "text")])
    expect(decorated?.className).toBe("edge--text")
  })

  test("sanitize bỏ node lạ và dây treo, bù dữ liệu mặc định", () => {
    const snap = sanitizeSnapshot({
      nodes: [
        { id: "a", type: "media", position: { x: 1, y: 2 } },
        { id: "b", type: "khong-co", position: { x: 0, y: 0 } },
        {
          id: "c",
          type: "generate",
          position: { x: 0, y: 0 },
          data: { ratio: "bậy bạ", mode: "video" },
        },
        { id: "d", type: "agent", position: { x: 0, y: 0 } },
      ],
      edges: [
        { id: "e1", source: "a", target: "b" },
        // Cổng tham chiếu của Tạo ảnh/video đã bỏ: dây cũ vào đó bị bỏ chứ không để React Flow báo lỗi.
        { id: "e2", source: "a", target: "c", sourceHandle: "out", targetHandle: "refs" },
        { id: "e3", source: "a", target: "d", sourceHandle: "out", targetHandle: "refs" },
        { source: "a", target: "c" },
      ],
    })
    expect(snap.nodes.map((n) => n.id)).toEqual(["a", "c", "d"])
    expect(snap.nodes[0]?.data).toEqual({ assetId: null, kind: null, name: "" })
    // Khung của node Tạo ảnh/video không còn lưu ở node (là của Agent nối vào nó): trường `ratio` cũ bị bỏ.
    expect(snap.nodes[1]?.data).toEqual({ mode: "video" })
    expect(snap.edges.map((e) => e.id)).toEqual(["e3"])
  })

  test("kết quả đã sinh của node Tạo ảnh/video được giữ qua lưu / đọc; hỏng thì coi như chưa sinh", () => {
    const gen = (result: unknown) =>
      sanitizeSnapshot({
        nodes: [{ id: "g", type: "generate", position: at, data: { mode: "video", ratio: "16:9", result } }],
        edges: [],
      }).nodes[0]?.data
    expect(gen({ assetId: "a1", kind: "video" })).toEqual({
      mode: "video",
      result: { assetId: "a1", kind: "video" },
    })
    expect(gen({ assetId: "a1", kind: "audio" })).toEqual({ mode: "video" })
    expect(gen({ assetId: 5, kind: "video" })).toEqual({ mode: "video" })
    expect(gen("a1")).toEqual({ mode: "video" })
    expect(gen(undefined)).toEqual({ mode: "video" })
    // vòng lưu → đọc không làm mất kết quả, và trường lạ trong `result` bị bỏ
    const saved = toSnapshot(
      [{ id: "g", type: "generate", position: at, data: { mode: "image", result: { assetId: "a9", kind: "image" } } }],
      [],
    )
    expect(sanitizeSnapshot(JSON.parse(JSON.stringify(saved))).nodes[0]?.data).toEqual({
      mode: "image",
      result: { assetId: "a9", kind: "image" },
    })
  })

  test("sanitize bỏ dây sai luật nối (Lời nhắc → Tạo ảnh/video của bản cũ, Agent → Agent, dây trùng, vòng lặp, Agent thứ hai)", () => {
    const snap = sanitizeSnapshot({
      nodes: [
        { id: "p", type: "prompt", position: at },
        { id: "a1", type: "agent", position: at },
        { id: "a2", type: "agent", position: at },
        { id: "g", type: "generate", position: at },
      ],
      edges: [
        { id: "ok1", source: "p", target: "a1", sourceHandle: "out", targetHandle: "text" },
        { id: "ok2", source: "a1", target: "g", sourceHandle: "out", targetHandle: "text" },
        { id: "direct", source: "p", target: "g", sourceHandle: "out", targetHandle: "text" },
        { id: "second", source: "a2", target: "g", sourceHandle: "out", targetHandle: "text" },
        { id: "chain", source: "a1", target: "a2", sourceHandle: "out", targetHandle: "text" },
        { id: "dup", source: "p", target: "a1", sourceHandle: "out", targetHandle: "text" },
        { id: "loop", source: "g", target: "a1", sourceHandle: "out", targetHandle: "refs" },
      ],
    })
    expect(snap.edges.map((e) => e.id)).toEqual(["ok1", "ok2"])
  })

  test("Agent giữ khung và thời lượng của riêng nó; dữ liệu của Agent-LLM bản cũ (chỉ dẫn, model, lời nhắc đã soạn) bị bỏ", () => {
    expect(toSnapshot([agent("a")], []).nodes[0]).toEqual(agent("a"))
    const read = (data: unknown) =>
      sanitizeSnapshot({ nodes: [{ id: "a", type: "agent", position: at, data }], edges: [] }).nodes[0]?.data
    const old = { instruction: "tóm tắt ảnh", model: "tên-model", output: { text: "A cat", key: "0a1b2c3d" } }
    for (const data of [undefined, null, 5, {}, old]) expect(read(data)).toEqual(DEFAULT_AGENT_DATA)
    expect(read({ ratio: "16:9", duration: 5 })).toEqual({ ratio: "16:9", duration: 5 })
    // Giá trị hỏng rơi về mặc định từng trường, không kéo trường kia theo.
    expect(read({ ratio: "bậy bạ", duration: 5 })).toEqual({ ratio: DEFAULT_AGENT_DATA.ratio, duration: 5 })
    for (const bad of [0, -3, 2.5, "10", null, 99999]) expect(read({ ratio: "1:1", duration: bad })).toEqual({ ratio: "1:1", duration: DEFAULT_AGENT_DATA.duration })
    // Không để dữ liệu cũ (kể cả địa chỉ / model LLM) rò sang bản lưu mới.
    expect(JSON.stringify(toSnapshot(sanitizeSnapshot({ nodes: [{ id: "a", type: "agent", position: at, data: old }], edges: [] }).nodes, []))).not.toContain("tên-model")
  })

  describe("bản lưu cũ (khung / thời lượng nằm ở dự án và ở node Tạo ảnh/video) được chuyển sang từng Agent", () => {
    const oldFlow = (defaults: unknown, genRatio: unknown) => ({
      defaults,
      nodes: [
        { id: "a1", type: "agent", position: at, data: {} },
        { id: "a2", type: "agent", position: at, data: {} },
        { id: "g1", type: "generate", position: at, data: { mode: "video", ratio: genRatio } },
      ],
      edges: [{ id: "e1", source: "a1", target: "g1", sourceHandle: "out", targetHandle: "text" }],
    })
    const agents = (raw: unknown) => {
      const snap = sanitizeSnapshot(raw)
      return snap.nodes.filter((n) => n.type === "agent").map((n) => n.data)
    }

    test("Agent lấy khung của node Tạo ảnh/video nó nối tới, thời lượng của dự án; Agent chưa nối lấy khung của dự án", () => {
      const raw = oldFlow({ mode: "video", ratio: "16:9", gen: { videoDuration: 8 } }, "9:16")
      expect(agents(raw)).toEqual([
        { ratio: "9:16", duration: 8 },
        { ratio: "16:9", duration: 8 },
      ])
    })

    test("không có `defaults` và node Tạo ảnh/video chưa nối → mặc định của Agent mới", () => {
      const raw = { ...oldFlow(undefined, "1:1"), edges: [] }
      expect(agents(raw)).toEqual([DEFAULT_AGENT_DATA, DEFAULT_AGENT_DATA])
    })

    test("khung trong bản lưu mới của chính Agent thắng giá trị cũ", () => {
      const raw = oldFlow({ mode: "video", ratio: "16:9", gen: { videoDuration: 8 } }, "9:16")
      const first = raw.nodes[0]
      if (first) first.data = { ratio: "1:1", duration: 20 }
      expect(agents(raw)[0]).toEqual({ ratio: "1:1", duration: 20 })
    })

    test("sau khi đọc, khung và thời lượng không còn nằm ở dự án hay node Tạo ảnh/video", () => {
      const snap = sanitizeSnapshot(oldFlow({ mode: "video", ratio: "16:9", gen: { videoDuration: 8, imageModel: "kling-4.0" } }, "9:16"))
      expect(JSON.stringify(snap.defaults)).not.toContain("ratio")
      expect(JSON.stringify(snap.defaults)).not.toContain("videoDuration")
      expect(snap.nodes.find((n) => n.id === "g1")?.data).toEqual({ mode: "video" })
    })
  })

  test("chiều cao đã kéo giãn được lưu; node chưa kéo thì không có trường height", () => {
    const [stretched, plain] = toSnapshot([{ ...prompt("p"), height: 250, resizing: false }, prompt("q")], []).nodes
    expect(stretched?.height).toBe(250)
    expect(stretched).not.toHaveProperty("resizing")
    expect(plain).not.toHaveProperty("height")
  })

  test("sanitize đọc lại chiều cao, làm tròn và kẹp trong khoảng cho phép", () => {
    const read = (type: string, height: unknown) =>
      sanitizeSnapshot({ nodes: [{ id: "n", type, position: at, height }], edges: [] }).nodes[0]?.height
    expect(read("prompt", 250.4)).toBe(250)
    expect(read("media", 1)).toBe(NODE_MIN_HEIGHT.media)
    expect(read("generate", 5)).toBe(NODE_MIN_HEIGHT.generate)
    // Node gọn (Agent) có kích thước cố định: chiều cao trong bản lưu cũ bị bỏ.
    expect(read("agent", 300)).toBeUndefined()
    expect(read("generate", 99999)).toBe(NODE_MAX_HEIGHT)
    // Giá trị hỏng thì bỏ (node tự co theo nội dung) chứ không đoán.
    expect(read("prompt", "cao")).toBeUndefined()
    expect(read("prompt", Number.NaN)).toBeUndefined()
    expect(read("prompt", null)).toBeUndefined()
  })

  test("sanitize giữ giờ thêm file của node media; bản cũ / giá trị hỏng thì không có trường này", () => {
    const read = (addedAt: unknown) =>
      sanitizeSnapshot({
        nodes: [{ id: "m", type: "media", position: at, data: { assetId: "a", kind: "image", name: "x", addedAt } }],
        edges: [],
      }).nodes[0]?.data
    expect(read(1_700_000_000_000)).toMatchObject({ addedAt: 1_700_000_000_000 })
    expect(read(undefined)).not.toHaveProperty("addedAt")
    expect(read("hôm qua")).not.toHaveProperty("addedAt")
    expect(read(Number.NaN)).not.toHaveProperty("addedAt")
  })

  test("sanitize giữ URL video tham chiếu hợp lệ; URL hỏng / sai scheme / có user:pass / node không phải video thì bỏ `url`", () => {
    const read = (kind: string, url: unknown) =>
      sanitizeSnapshot({
        nodes: [{ id: "m", type: "media", position: at, data: { assetId: null, kind, name: "host/a.mp4", url } }],
        edges: [],
      }).nodes[0]?.data
    const good = "https://cdn.example.com/a.mp4?X-Amz-Signature=abc"
    expect(read("video", good)).toMatchObject({ assetId: null, kind: "video", url: good })
    expect(read("video", "javascript:alert(1)")).not.toHaveProperty("url")
    expect(read("video", "file:///tmp/a.mp4")).not.toHaveProperty("url")
    expect(read("video", "https://u:p@example.com/a.mp4")).not.toHaveProperty("url")
    expect(read("video", "không phải url")).not.toHaveProperty("url")
    expect(read("video", 123)).not.toHaveProperty("url")
    expect(read("image", good)).not.toHaveProperty("url")
  })

  test("URL video tham chiếu đi qua toSnapshot → JSON → sanitize còn nguyên", () => {
    const url = "https://cdn.example.com/a.mp4?sig=1"
    const node: AppNode = {
      id: "m",
      type: "media",
      position: at,
      data: { assetId: null, kind: "video", name: "cdn.example.com/a.mp4", url },
    }
    const saved = JSON.parse(JSON.stringify(toSnapshot([node], [])))
    expect(sanitizeSnapshot(saved).nodes[0]?.data).toEqual({ assetId: null, kind: "video", name: "cdn.example.com/a.mp4", url })
  })

  test("mặc định của dự án (định dạng) được lưu và đọc lại", () => {
    const withDefaults = toSnapshot([], [], { mode: "video" })
    expect(withDefaults.defaults).toEqual({ mode: "video" })
    // Bản chưa có hộp thoại "Dự án mới" thì không có trường này (không bịa giá trị).
    expect(toSnapshot([], [])).not.toHaveProperty("defaults")
    expect(sanitizeSnapshot(withDefaults).defaults).toEqual({ mode: "video" })
    expect(sanitizeSnapshot({ nodes: [], edges: [] })).not.toHaveProperty("defaults")
  })

  test("thiết lập sinh của dự án (chất lượng, model ảnh) được lưu và đọc lại; thiếu `gen` thì không bịa", () => {
    const gen = { videoResolution: "720p", imageModel: "gemini-nano-banana-3", imageQuality: "2K" }
    const snapshot = toSnapshot([], [], { mode: "video", gen })
    expect(snapshot.defaults).toEqual({ mode: "video", gen })
    expect(sanitizeSnapshot(snapshot).defaults).toEqual({ mode: "video", gen })
    // Bản lưu cũ không có `gen` giữ nguyên như vậy (lúc chạy dùng mặc định của model).
    expect(sanitizeSnapshot({ nodes: [], edges: [], defaults: { mode: "image", ratio: "1:1" } }).defaults).toEqual({
      mode: "image",
    })
    // `gen` hỏng: giá trị xấu rơi về mặc định, chất lượng không thuộc model ảnh bị bỏ.
    const bad = sanitizeSnapshot({
      nodes: [],
      edges: [],
      defaults: { mode: "video", gen: { imageModel: "gen4_image", imageQuality: "high" } },
    }).defaults
    // Model ảnh của dịch vụ đã bỏ (gen4_image, thời Runway) → về mặc định; chất lượng cũ không thuộc model mới nên bị bỏ.
    expect(bad?.gen).toEqual({ videoResolution: "", imageModel: "kling-4.0", imageQuality: "" })
  })

  test("dự án mới mặc định là Ảnh; dữ liệu lưu thiếu giá trị cũng đọc thành Ảnh", () => {
    expect(DEFAULT_PROJECT).toEqual({ mode: "image" })
    expect(sanitizeSnapshot({ nodes: [], edges: [], defaults: {} }).defaults).toEqual(DEFAULT_PROJECT)
  })

  test("sanitize bù giá trị hỏng trong mặc định của dự án, bỏ hẳn nếu không phải object", () => {
    const read = (defaults: unknown) => sanitizeSnapshot({ nodes: [], edges: [], defaults }).defaults
    expect(read({ mode: 5 })).toEqual({ mode: "image" })
    expect(read({ mode: "video", ratio: "9:16" })).toEqual({ mode: "video" })
    expect(read("video")).toBeUndefined()
    expect(read(null)).toBeUndefined()
  })

  test("đầu vào rác trả về graph rỗng", () => {
    expect(sanitizeSnapshot(null)).toEqual({ nodes: [], edges: [] })
    expect(sanitizeSnapshot({ nodes: "x", edges: 3 })).toEqual({ nodes: [], edges: [] })
  })
})
