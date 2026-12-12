import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import { DEFAULT_PROJECT, type AppEdge, type AppNode } from "../types"
import { DEFAULT_GEN_SETTINGS } from "./gen-models"

// Nhà cung cấp và kho khóa thật không dùng được trong test: thay bằng bản giả điều khiển được.
type Job = {
  node: string
  mode: "image" | "video"
  ratio: string
  duration: number
  prompt: string
  refs?: { id: string; base64: string }[]
}
function okReply(job: Job): Promise<string> {
  return Promise.resolve(job.mode === "video" ? "data:video/mp4;base64,AAAA" : "data:image/png;base64,AAAA")
}
let generateReply: (job: Job) => Promise<string> = okReply
let genSettings = DEFAULT_GEN_SETTINGS
const ALL_KEYS = { kling: true, gemini: true }
let keys = ALL_KEYS
let generateCalls: Job[] = []
mock.module("./provider", () => ({
  callGenerate: (request: Job) => {
    generateCalls.push(request)
    return generateReply(request)
  },
}))
mock.module("./storage", () => ({
  hasApiKey: (slot: keyof typeof ALL_KEYS) => Promise.resolve(keys[slot]),
  loadGenSettings: () => Promise.resolve(genSettings),
}))

const { runNode, runProject } = await import("./run-engine")
const { useWorkflow } = await import("../store")
const { useRuns } = await import("./runs")
const { useLogs } = await import("./logs")

const at = { x: 0, y: 0 }

const generateNode = (id: string, mode: "image" | "video") => ({
  id,
  type: "generate" as const,
  position: at,
  data: { mode },
})
const promptNode = (id: string, text: string) => ({ id, type: "prompt" as const, position: at, data: { text } })
// Khung và thời lượng là của từng Agent (không còn thiết lập chung của dự án).
const agentNode = (id = "a1", ratio: "16:9" | "1:1" = "16:9", duration = 10) => ({
  id,
  type: "agent" as const,
  position: at,
  data: { ratio, duration },
})
const mediaNode = (id: string) => ({
  id,
  type: "media" as const,
  position: at,
  data: { assetId: "asset-1", kind: "image" as const, name: "f.png" },
})
const edgeOf = (source: string, target: string, targetHandle: string) => ({
  id: `${source}-${target}-${targetHandle}`,
  source,
  sourceHandle: "out",
  target,
  targetHandle,
})

function setFlow(flow: { nodes: AppNode[]; edges: AppEdge[]; assets?: Record<string, string> }) {
  const { assets = {}, ...graph } = flow
  useWorkflow.setState({ ...graph, assets, assetsRev: 0 })
}

// Bun không có createImageBitmap: bản giả trả kích thước do test đặt (chỉ dùng cho ảnh JPEG/PNG sẵn có, không cần canvas).
const globals = globalThis as Record<string, unknown>
let bitmapSize = { width: 800, height: 600 }
const PNG_URL = "data:image/png;base64,iVBORw0KGgo="
const PNG_BASE64 = "iVBORw0KGgo="

/** Lời nhắc → Agent → node Tạo ảnh/video: luồng cố định của editor. */
function connect(text: string, mode: "image" | "video" = "video") {
  setFlow({
    nodes: [promptNode("p1", text), agentNode(), generateNode("g1", mode)],
    edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text")],
  })
}

afterEach(() => {
  delete globals.createImageBitmap
})

beforeEach(() => {
  bitmapSize = { width: 800, height: 600 }
  globals.createImageBitmap = () => Promise.resolve({ ...bitmapSize, close: () => undefined })
  useWorkflow.setState({ defaults: DEFAULT_PROJECT })
  connect("một con mèo")
  useRuns.getState().reset()
  useLogs.getState().clear()
  genSettings = DEFAULT_GEN_SETTINGS
  keys = ALL_KEYS
  generateCalls = []
  generateReply = okReply
})

function resultOf(id = "g1") {
  const node = useWorkflow.getState().nodes.find((n) => n.id === id)
  return node?.type === "generate" ? node.data.result : undefined
}

function logsOf(source: string, level?: "info" | "warn" | "error") {
  return useLogs.getState().entries.filter((e) => e.source === source && (level ? e.level === level : true))
}

const status = (id: string) => useRuns.getState().statuses[id] ?? "idle"

describe("runNode (Agent là nơi render)", () => {
  test("gọi nhà cung cấp cho node Tạo ảnh/video nối ra, với định dạng của node đó và khung + thời lượng của Agent, rồi lưu kết quả vào node", async () => {
    const run = await runNode("a1")
    expect(run.outcome).toBe("done")
    expect(generateCalls).toEqual([{ node: "g1", mode: "video", ratio: "16:9", duration: 10, prompt: "một con mèo" }])
    const result = resultOf()
    expect(result?.kind).toBe("video")
    expect(result && useWorkflow.getState().assets[result.assetId]).toBe("data:video/mp4;base64,AAAA")
    expect(status("a1")).toBe("done")
    expect(status("g1")).toBe("done")
  })

  test("nhật ký ghi ở Agent: bắt đầu → hoàn thành", async () => {
    await runNode("a1")
    const messages = logsOf("a1").map((e) => e.message)
    expect(messages[0]).toContain("bắt đầu")
    expect(messages[messages.length - 1]).toContain("hoàn thành")
  })

  test("kết quả đi vào bản để lưu (không bị dọn như tài nguyên thừa); Agent không lưu dữ liệu nào", async () => {
    await runNode("a1")
    const { snapshot, assets } = useWorkflow.getState().serialize()
    const node = snapshot.nodes.find((n) => n.id === "g1")
    const assetId = node?.type === "generate" ? node.data.result?.assetId : undefined
    expect(assetId && assets[assetId]).toBe("data:video/mp4;base64,AAAA")
    expect(snapshot.nodes.find((n) => n.id === "a1")?.data).toEqual({ ratio: "16:9", duration: 10 })
  })

  test("ghép lời nhắc của nhiều node Lời nhắc (cắt khoảng trắng, đoạn trùng chỉ giữ một)", async () => {
    setFlow({
      nodes: [promptNode("p1", " một con mèo "), promptNode("p2", "trên mái nhà"), promptNode("p3", "một con mèo"), agentNode(), generateNode("g1", "video")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("p2", "a1", "text"), edgeOf("p3", "a1", "text"), edgeOf("a1", "g1", "text")],
    })
    await runNode("a1")
    expect(generateCalls[0]?.prompt).toBe("một con mèo\n\ntrên mái nhà")
  })

  test("một Agent nối tới nhiều node Tạo ảnh/video: mỗi node nhận một kết quả riêng theo định dạng của nó, cùng khung của Agent, theo thứ tự dây", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g2", "text"), edgeOf("a1", "g1", "text")],
    })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls.map((c) => [c.node, c.mode, c.ratio])).toEqual([
      ["g2", "image", "16:9"],
      ["g1", "video", "16:9"],
    ])
    expect(resultOf("g1")?.kind).toBe("video")
    expect(resultOf("g2")?.kind).toBe("image")
  })

  test("khung và thời lượng đặt riêng từng Agent: hai Agent trong cùng một dự án gửi hai yêu cầu khác nhau", async () => {
    setFlow({
      nodes: [
        promptNode("p1", "mèo"),
        promptNode("p2", "chó"),
        agentNode("a1", "16:9", 5),
        agentNode("a2", "1:1", 15),
        generateNode("g1", "video"),
        generateNode("g2", "video"),
      ],
      edges: [
        edgeOf("p1", "a1", "text"),
        edgeOf("p2", "a2", "text"),
        edgeOf("a1", "g1", "text"),
        edgeOf("a2", "g2", "text"),
      ],
    })
    const results = await runProject()
    expect(results.map((r) => r.outcome)).toEqual(["done", "done"])
    expect(generateCalls.map((c) => [c.node, c.ratio, c.duration])).toEqual([
      ["g1", "16:9", 5],
      ["g2", "1:1", 15],
    ])
  })

  test("chưa nối node Lời nhắc nào → báo lỗi, không gọi mạng, node Tạo ảnh/video không đổi trạng thái", async () => {
    setFlow({ nodes: [agentNode(), generateNode("g1", "video")], edges: [edgeOf("a1", "g1", "text")] })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("nối node Lời nhắc")
    expect(generateCalls).toHaveLength(0)
    expect(status("a1")).toBe("error")
    expect(status("g1")).toBe("idle")
  })

  test("node Lời nhắc nối vào để trống → báo lỗi, không gọi mạng", async () => {
    connect("   ")
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("để trống")
    expect(generateCalls).toHaveLength(0)
  })

  test("chưa nối tới node Tạo ảnh/video nào → báo lỗi, không gọi mạng", async () => {
    setFlow({ nodes: [promptNode("p1", "mèo"), agentNode()], edges: [edgeOf("p1", "a1", "text")] })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("chưa nối tới node Tạo ảnh/video")
    expect(generateCalls).toHaveLength(0)
  })

  test("thiếu khóa của hãng sở hữu model → báo lỗi nêu tên hãng, không gọi mạng", async () => {
    keys = { kling: false, gemini: true }
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("Kling AI")
    expect(generateCalls).toHaveLength(0)
    expect(status("g1")).toBe("idle")
  })

  test("kiểm tra HẾT các node đích trước khi gọi mạng: node thứ hai thiếu khóa thì node thứ nhất cũng không chạy (khỏi tốn tiền)", async () => {
    // Video dùng Kling (có khóa); model ảnh của dự án là Nano Banana (Gemini) mà chưa có khóa Gemini.
    useWorkflow.setState({ defaults: { ...DEFAULT_PROJECT, gen: { imageModel: "gemini-nano-banana-3" } } })
    keys = { kling: true, gemini: false }
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("Google Gemini")
    expect(generateCalls).toHaveLength(0)
  })

  test("lời nhắc vượt giới hạn của model → báo lỗi trước khi gọi mạng", async () => {
    connect("a".repeat(12000))
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(generateCalls).toHaveLength(0)
  })

  test("lỗi ở một node đích thì dừng: node đó báo lỗi, các node sau không chạy", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    generateReply = () => Promise.reject(new Error("máy chủ từ chối"))
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("máy chủ từ chối")
    expect(generateCalls).toHaveLength(1)
    expect(status("a1")).toBe("error")
    expect(status("g1")).toBe("error")
    expect(status("g2")).toBe("idle")
    expect(resultOf("g1")).toBeUndefined()
  })

  test("trả về sai loại (ảnh cho node video) → báo lỗi, không lưu gì", async () => {
    generateReply = () => Promise.resolve("data:image/png;base64,AAAA")
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(resultOf()).toBeUndefined()
    expect(status("g1")).toBe("error")
  })

  test("node nhận đang xử lý thì bỏ qua nó; còn node khác vẫn được render", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    useRuns.getState().set("g1", "running")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls.map((c) => c.node)).toEqual(["g2"])
    expect(status("g1")).toBe("running")
    expect(logsOf("a1", "warn").length).toBeGreaterThan(0)
  })

  test("mọi node nhận đều đang xử lý → báo lỗi, không gọi mạng", async () => {
    useRuns.getState().set("g1", "running")
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(generateCalls).toHaveLength(0)
  })

  test("Agent đang chạy thì bấm Chạy lần nữa bị bỏ qua", async () => {
    useRuns.getState().set("a1", "running")
    expect((await runNode("a1")).outcome).toBe("skipped")
    expect(generateCalls).toHaveLength(0)
  })

  const refFlow = (assets: Record<string, string>, prompt = "mèo theo @image_1", mode: "image" | "video" = "video") =>
    setFlow({
      nodes: [promptNode("p1", prompt), mediaNode("m1"), agentNode(), generateNode("g1", mode)],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("m1", "a1", "refs"), edgeOf("a1", "g1", "text")],
      assets,
    })

  test("ảnh tham chiếu được gửi kèm: base64 trần (không tiền tố data:), đặt tên image_1; nhật ký ghi tên ảnh, không ghi dữ liệu", async () => {
    refFlow({ "asset-1": PNG_URL })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toEqual([{ id: "image_1", base64: PNG_BASE64 }])
    expect(logsOf("a1", "warn")).toHaveLength(0)
    const sent = logsOf("a1", "info").find((e) => e.message.includes("ảnh tham chiếu"))
    expect(sent?.message).toContain("@image_1 (f.png)")
    expect(JSON.stringify(useLogs.getState().entries)).not.toContain(PNG_BASE64)
  })

  test("lời nhắc chưa nhắc tới @image_n thì ghi chú ở nhật ký (không chặn); nhắc rồi thì không ghi", async () => {
    refFlow({ "asset-1": PNG_URL }, "một con mèo")
    await runNode("a1")
    expect(logsOf("a1", "info").some((e) => e.message.includes("chưa nhắc tới @image_1"))).toBe(true)
    expect(generateCalls[0]?.refs).toHaveLength(1)

    useLogs.getState().clear()
    refFlow({ "asset-1": PNG_URL })
    await runNode("a1")
    expect(logsOf("a1", "info").some((e) => e.message.includes("chưa nhắc tới"))).toBe(false)
  })

  test("video tham chiếu chưa gửi được: cảnh báo ở Agent, vẫn render bằng lời nhắc văn bản", async () => {
    setFlow({
      nodes: [
        promptNode("p1", "mèo"),
        { ...mediaNode("m1"), data: { assetId: "asset-1", kind: "video" as const, name: "v.mp4" } },
        agentNode(),
        generateNode("g1", "video"),
      ],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("m1", "a1", "refs"), edgeOf("a1", "g1", "text")],
      assets: { "asset-1": "data:video/mp4;base64,AAAA" },
    })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.prompt).toBe("mèo")
    expect(generateCalls[0]?.refs).toBeUndefined()
    expect(logsOf("a1", "warn").some((e) => e.message.includes("Video tham chiếu (1) chưa được gửi"))).toBe(true)
  })

  test("model không nhận ảnh tham chiếu (Gemini): cảnh báo nêu tên model, vẫn render bằng lời nhắc văn bản, không gửi ảnh", async () => {
    genSettings = { ...DEFAULT_GEN_SETTINGS, videoModel: "gemini-omni-1.2-flash" }
    refFlow({ "asset-1": PNG_URL })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toBeUndefined()
    expect(logsOf("a1", "warn").some((e) => e.message.includes("Gemini Omni 1.2 Flash chưa nhận ảnh tham chiếu"))).toBe(true)
  })

  test("ảnh tham chiếu không dùng được (quá nhỏ / sai tỷ lệ / không đọc được): dừng trước khi gọi mạng, nêu @tên và tên file", async () => {
    refFlow({ "asset-1": PNG_URL })
    bitmapSize = { width: 200, height: 900 }
    let run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("@image_1 (f.png)")
    expect(run.reason).toContain("300px")
    expect(run.reason).toContain("200×900")

    useRuns.getState().reset()
    bitmapSize = { width: 3000, height: 600 }
    run = await runNode("a1")
    expect(run.reason).toContain("2:5 đến 5:2")

    useRuns.getState().reset()
    globals.createImageBitmap = () => Promise.reject(new Error("bad"))
    run = await runNode("a1")
    expect(run.reason).toContain("không đọc được ảnh")

    useRuns.getState().reset()
    refFlow({})
    run = await runNode("a1")
    expect(run.reason).toContain("không đọc được ảnh")
    expect(generateCalls).toHaveLength(0)
    expect(status("g1")).toBe("idle")
  })

  test("quá 10 ảnh tham chiếu: dừng trước khi gọi mạng", async () => {
    const ids = Array.from({ length: 11 }, (_, i) => `m${i}`)
    setFlow({
      nodes: [promptNode("p1", "mèo"), ...ids.map((id) => ({ ...mediaNode(id), data: { assetId: `a-${id}`, kind: "image" as const, name: `${id}.png` } })), agentNode(), generateNode("g1", "video")],
      edges: [edgeOf("p1", "a1", "text"), ...ids.map((id) => edgeOf(id, "a1", "refs")), edgeOf("a1", "g1", "text")],
      assets: Object.fromEntries(ids.map((id) => [`a-${id}`, PNG_URL])),
    })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("tối đa 10 ảnh tham chiếu")
    expect(run.reason).toContain("11")
    expect(generateCalls).toHaveLength(0)
  })

  test("ảnh tham chiếu cũng đi kèm khi node nhận là Tạo ảnh", async () => {
    refFlow({ "asset-1": PNG_URL }, "poster theo @image_1", "image")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]).toMatchObject({ mode: "image", refs: [{ id: "image_1", base64: PNG_BASE64 }] })
  })

  test("không có ảnh/video tham chiếu thì không có cảnh báo", async () => {
    await runNode("a1")
    expect(logsOf("a1", "warn")).toHaveLength(0)
  })
})

describe("runNode (node Tạo ảnh/video chỉ nhận kết quả, không có lượt chạy riêng)", () => {
  test("bấm Chạy ở node nhận bị bỏ qua: không chạy Agent nối vào nó, không gọi mạng", async () => {
    const run = await runNode("g1")
    expect(run.outcome).toBe("skipped")
    expect(generateCalls).toHaveLength(0)
    expect(status("a1")).toBe("idle")
    expect(status("g1")).toBe("idle")
  })

  test("node không chạy được (Lời nhắc, Ảnh/Video) hoặc không tồn tại → bỏ qua", async () => {
    expect((await runNode("p1")).outcome).toBe("skipped")
    expect((await runNode("nope")).outcome).toBe("skipped")
  })
})

describe("runProject", () => {
  test("chạy từng Agent; node Tạo ảnh/video không tự chạy nên mỗi node nhận đúng một lượt sinh", async () => {
    const results = await runProject()
    expect(results.map((r) => r.outcome)).toEqual(["done"])
    expect(generateCalls).toHaveLength(1)
    expect(status("a1")).toBe("done")
    expect(status("g1")).toBe("done")
  })

  test("chuỗi Agent → Tạo ảnh → Agent → Tạo video: Agent sinh ảnh tham chiếu chạy trước", async () => {
    setFlow({
      nodes: [
        generateNode("v", "video"),
        agentNode("a2"),
        generateNode("i", "image"),
        agentNode("a1"),
        promptNode("p1", "ảnh"),
        promptNode("p2", "video"),
      ],
      edges: [
        edgeOf("p1", "a1", "text"),
        edgeOf("a1", "i", "text"),
        edgeOf("i", "a2", "refs"),
        edgeOf("p2", "a2", "text"),
        edgeOf("a2", "v", "text"),
      ],
    })
    const results = await runProject()
    expect(results.map((r) => r.outcome)).toEqual(["done", "done"])
    expect(generateCalls.map((c) => c.node)).toEqual(["i", "v"])
  })

  test("một Agent lỗi không chặn Agent khác; kết quả trả về theo thứ tự đã chạy, kèm lý do của Agent lỗi", async () => {
    setFlow({
      nodes: [
        agentNode("a1"),
        generateNode("g1", "video"),
        promptNode("p2", "mèo"),
        agentNode("a2"),
        generateNode("g2", "image"),
      ],
      // a1 chưa nối node Lời nhắc nào nên lỗi; a2 đầy đủ.
      edges: [edgeOf("a1", "g1", "text"), edgeOf("p2", "a2", "text"), edgeOf("a2", "g2", "text")],
    })
    const results = await runProject()
    expect(results.map((r) => r.outcome)).toEqual(["error", "done"])
    expect(results[0]?.reason).toContain("nối node Lời nhắc")
    expect(generateCalls.map((c) => c.node)).toEqual(["g2"])
  })

  test("không có Agent nào thì không chạy gì", async () => {
    setFlow({ nodes: [promptNode("p1", "mèo"), generateNode("g1", "video")], edges: [] })
    expect(await runProject()).toEqual([])
    expect(generateCalls).toHaveLength(0)
  })
})
