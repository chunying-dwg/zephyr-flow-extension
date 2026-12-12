import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test"
import { DEFAULT_PROJECT, type AppEdge, type AppNode } from "../types"
import { CancelledError } from "./gen-client"
import { DEFAULT_GEN_SETTINGS } from "./gen-models"

// Nhà cung cấp và kho khóa thật không dùng được trong test: thay bằng bản giả điều khiển được.
type Job = {
  node: string
  mode: "image" | "video"
  ratio: string
  duration: number
  prompt: string
  refs?: { id: string; base64: string; mime: string }[]
  refVideos?: { id: string; url: string }[]
  refClips?: { id: string; base64: string; mime: string; seconds: number; bytes: number }[]
}
function okReply(job: Job): Promise<string> {
  return Promise.resolve(job.mode === "video" ? "data:video/mp4;base64,AAAA" : "data:image/png;base64,AAAA")
}
type Hooks = { onProgress?: (message: string, detail?: string) => void; signal?: AbortSignal }
let generateReply: (job: Job, hooks: Hooks) => Promise<string> = okReply
let genSettings = DEFAULT_GEN_SETTINGS
const ALL_KEYS = { kling: true, gemini: true }
let keys = ALL_KEYS
let generateCalls: Job[] = []
mock.module("./provider", () => ({
  callGenerate: (request: Job, _config: unknown, hooks: Hooks = {}) => {
    generateCalls.push(request)
    return generateReply(request, hooks)
  },
}))
// Lịch sử và ảnh xem trước: bản giả ghi lại lần gọi (kho chrome.storage thật không có trong test).
type HistoryCall = { dataUrl: string; kind: string; prompt: string; model: string; provider: string; ratio: string; duration: number | null; project: string; thumb: string | null }
let historyCalls: HistoryCall[] = []
let historyReply: () => Promise<unknown> = () => Promise.resolve({})
mock.module("./history", () => ({
  recordGeneration: (input: HistoryCall) => {
    historyCalls.push(input)
    return historyReply()
  },
}))
mock.module("./thumbnail", () => ({ makeThumbnail: () => Promise.resolve("data:image/jpeg;base64,THUMB") }))
mock.module("./storage", () => ({
  hasApiKey: (slot: keyof typeof ALL_KEYS) => Promise.resolve(keys[slot]),
  loadGenSettings: () => Promise.resolve(genSettings),
}))

const { cancelAllRuns, cancelRun, flushHistory, runNode, runProject } = await import("./run-engine")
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

// Video gửi trực tiếp (Gemini Omni) cần mạng, thẻ <video> và quyền tên miền: thay bằng bản giả đặt qua biến toàn cục rồi trả lại như cũ sau mỗi test.
const realFetch = globalThis.fetch
const realCreateObjectURL = URL.createObjectURL
const realRevokeObjectURL = URL.revokeObjectURL
let fetchCalls: { url: string; init: RequestInit | undefined }[] = []
let clipSeconds = 2
let clipReply: () => Response = () => new Response(new Uint8Array([1, 2, 3, 4, 5, 6]), { headers: { "content-type": "video/mp4" } })
/** Thẻ <video> giả: đặt `src` xong thì báo đã đọc metadata với thời lượng `clipSeconds`. */
function fakeVideoElement() {
  const video: {
    duration: number
    preload: string
    muted: boolean
    onloadedmetadata: (() => void) | null
    onerror: (() => void) | null
    load: () => void
    removeAttribute: (name: string) => void
    src?: string
  } = { duration: clipSeconds, preload: "", muted: false, onloadedmetadata: null, onerror: null, load: () => undefined, removeAttribute: () => undefined }
  return new Proxy(video, {
    set(target, key, value) {
      Reflect.set(target, key, value)
      if (key === "src") queueMicrotask(() => target.onloadedmetadata?.())
      return true
    },
  })
}
function installClipGlobals() {
  fetchCalls = []
  clipSeconds = 2
  clipReply = () => new Response(new Uint8Array([1, 2, 3, 4, 5, 6]), { headers: { "content-type": "video/mp4" } })
  globals.fetch = (url: string, init?: RequestInit) => {
    fetchCalls.push({ url: String(url), init })
    return Promise.resolve(clipReply())
  }
  globals.document = { createElement: () => fakeVideoElement() }
  URL.createObjectURL = () => "blob:fake"
  URL.revokeObjectURL = () => undefined
}

afterEach(() => {
  delete globals.createImageBitmap
  globals.fetch = realFetch
  delete globals.document
  delete globals.chrome
  URL.createObjectURL = realCreateObjectURL
  URL.revokeObjectURL = realRevokeObjectURL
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
  historyCalls = []
  historyReply = () => Promise.resolve({})
  installClipGlobals()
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
    expect(generateCalls[0]?.refs).toEqual([{ id: "image_1", base64: PNG_BASE64, mime: "image/png" }])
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

  test("video tải từ máy chưa gửi được (Kling chỉ nhận URL): cảnh báo ở Agent, vẫn render bằng lời nhắc văn bản", async () => {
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
    expect(generateCalls[0]?.refVideos).toBeUndefined()
    expect(logsOf("a1", "warn").some((e) => e.message.includes("Video tải từ máy (1) chưa được gửi"))).toBe(true)
  })

  // ── Video tham chiếu bằng URL công khai (feature_video)
  const urlVideo = (id: string, url: string) => ({
    id,
    type: "media" as const,
    position: at,
    data: { assetId: null, kind: "video" as const, name: "cdn.example.com/clips/a.mp4", url },
  })
  const SIGNED = "https://cdn.example.com/clips/a.mp4?X-Amz-Signature=SECRETSIG&X-Amz-Expires=300"
  const videoFlow = (prompt = "theo @video_1", mode: "image" | "video" = "video", urls: string[] = [SIGNED]) =>
    setFlow({
      nodes: [
        promptNode("p1", prompt),
        ...urls.map((url, i) => urlVideo(`v${i + 1}`, url)),
        agentNode(),
        generateNode("g1", mode),
      ],
      edges: [
        edgeOf("p1", "a1", "text"),
        ...urls.map((_, i) => edgeOf(`v${i + 1}`, "a1", "refs")),
        edgeOf("a1", "g1", "text"),
      ],
    })

  test("video có URL được gửi kèm: refVideos [{id: video_1, url}] đủ URL; nhật ký chỉ ghi host/đường dẫn (không query / chữ ký)", async () => {
    videoFlow()
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refVideos).toEqual([{ id: "video_1", url: SIGNED }])
    expect(generateCalls[0]?.refs).toBeUndefined()
    const sent = logsOf("a1", "info").find((e) => e.message.includes("video tham chiếu (1)"))
    expect(sent?.message).toContain("@video_1 (cdn.example.com/clips/a.mp4)")
    const everything = JSON.stringify(useLogs.getState().entries)
    expect(everything).not.toContain("SECRETSIG")
    expect(everything).not.toContain("X-Amz")
    expect(logsOf("a1", "warn")).toHaveLength(0)
  })

  test("có video tham chiếu: nhật ký nhắc Kling tính phí theo tổng thời lượng video vào + ra", async () => {
    videoFlow()
    await runNode("a1")
    expect(logsOf("a1", "info").some((e) => e.message.includes("tổng thời lượng video vào + video ra"))).toBe(true)
  })

  test("lời nhắc chưa nhắc @video_1: ghi chú (không chặn)", async () => {
    videoFlow("một con mèo")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(logsOf("a1", "info").some((e) => e.message.includes("chưa nhắc tới") && e.message.includes("@video_1"))).toBe(true)
  })

  test("URL không có đuôi .mp4 / .mov: cảnh báo nhưng vẫn gửi", async () => {
    videoFlow("theo @video_1", "video", ["https://cdn.example.com/watch?id=1"])
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refVideos).toHaveLength(1)
    expect(logsOf("a1", "warn").some((e) => e.message.includes("video_1") && e.message.includes(".mp4"))).toBe(true)
  })

  test("ảnh + video URL cùng lúc: ảnh image_n, video video_n, đều gửi", async () => {
    setFlow({
      nodes: [promptNode("p1", "@image_1 và @video_1"), mediaNode("m1"), urlVideo("v1", SIGNED), agentNode(), generateNode("g1", "video")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("m1", "a1", "refs"), edgeOf("v1", "a1", "refs"), edgeOf("a1", "g1", "text")],
      assets: { "asset-1": PNG_URL },
    })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toEqual([{ id: "image_1", base64: PNG_BASE64, mime: "image/png" }])
    expect(generateCalls[0]?.refVideos).toEqual([{ id: "video_1", url: SIGNED }])
    expect(logsOf("a1", "warn")).toHaveLength(0)
  })

  test("node nhận là Tạo ảnh: video tham chiếu không dùng được cho model ảnh, cảnh báo, không gửi", async () => {
    videoFlow("poster", "image")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refVideos).toBeUndefined()
    expect(logsOf("a1", "warn").some((e) => e.message.includes("Chưa nối video tham chiếu cho"))).toBe(true)
  })

  // ── Video tham chiếu gửi trực tiếp (Gemini Omni): extension tải / đọc video, đo thời lượng, rồi nhúng base64
  const omniVideo = () => {
    genSettings = { ...DEFAULT_GEN_SETTINGS, videoModel: "gemini-omni-1.2-flash" }
  }
  const CLIP_BASE64 = "AQIDBAUG"

  test("Omni + video URL: extension tải về (không cookie, không referrer), gửi refClips base64 + thời lượng đã đo; KHÔNG gửi URL; nhật ký chỉ host/đường dẫn", async () => {
    omniVideo()
    clipSeconds = 2.4
    videoFlow("dùng video làm tham chiếu")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(fetchCalls).toHaveLength(1)
    expect(fetchCalls[0]?.url).toBe(SIGNED)
    expect(fetchCalls[0]?.init?.credentials).toBe("omit")
    expect(fetchCalls[0]?.init?.referrerPolicy).toBe("no-referrer")
    expect(generateCalls[0]?.refClips).toEqual([{ id: "video_1", base64: CLIP_BASE64, mime: "video/mp4", seconds: 2.4, bytes: 6 }])
    expect(generateCalls[0]?.refVideos).toBeUndefined()
    const logs = JSON.stringify(useLogs.getState().entries)
    expect(logs).toContain("cdn.example.com/clips/a.mp4")
    expect(logs).not.toContain("SECRETSIG")
    expect(logs).not.toContain(CLIP_BASE64)
    const sent = logsOf("a1", "info").find((e) => e.message.includes("Gemini Omni 1.2 Flash (1)"))
    expect(sent?.message).toContain("1 (cdn.example.com/clips/a.mp4 · 2.4 giây")
    expect(logsOf("a1", "warn")).toHaveLength(0)
  })

  test("Omni + video từ máy (file trong dự án): gửi được, không tải mạng, không cảnh báo “chưa được gửi”", async () => {
    omniVideo()
    setFlow({
      nodes: [
        promptNode("p1", "mèo"),
        { ...mediaNode("m1"), data: { assetId: "asset-1", kind: "video" as const, name: "v.mp4" } },
        agentNode(),
        generateNode("g1", "video"),
      ],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("m1", "a1", "refs"), edgeOf("a1", "g1", "text")],
      assets: { "asset-1": `data:video/mp4;base64,${CLIP_BASE64}` },
    })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(fetchCalls).toHaveLength(0)
    expect(generateCalls[0]?.refClips).toEqual([{ id: "video_1", base64: CLIP_BASE64, mime: "video/mp4", seconds: 2, bytes: 6 }])
    expect(logsOf("a1", "warn")).toHaveLength(0)
  })

  test("Omni + video dài hơn 3 giây: dừng TRƯỚC khi gọi API, nêu thời lượng đo được và tên video (không có query / chữ ký)", async () => {
    omniVideo()
    clipSeconds = 4.2
    videoFlow()
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("dài 4.20 giây")
    expect(run.reason).toContain("cdn.example.com/clips/a.mp4")
    expect(run.reason).not.toContain("SECRETSIG")
    expect(generateCalls).toHaveLength(0)
    expect(status("g1")).not.toBe("running")
  })

  test("Omni: quá 3 video khi video đầu ra 10 giây → dừng trước khi tải bất cứ video nào", async () => {
    omniVideo()
    videoFlow("x", "video", Array.from({ length: 4 }, (_, i) => `https://cdn.example.com/${i}.mp4`))
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("tối đa 3 video tham chiếu khi video đầu ra dài 10 giây")
    expect(fetchCalls).toHaveLength(0)
    expect(generateCalls).toHaveLength(0)
  })

  test("Omni: video đầu ra 15 giây chỉ nhận 1 video tham chiếu", async () => {
    omniVideo()
    setFlow({
      nodes: [promptNode("p1", "x"), urlVideo("v1", SIGNED), urlVideo("v2", "https://cdn.example.com/b.mp4"), agentNode("a1", "16:9", 15), generateNode("g1", "video")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("v1", "a1", "refs"), edgeOf("v2", "a1", "refs"), edgeOf("a1", "g1", "text")],
    })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("tối đa 1 video tham chiếu khi video đầu ra dài 15 giây")
    expect(generateCalls).toHaveLength(0)
  })

  test("Omni: hai video → cả hai gửi theo thứ tự nối, kèm cảnh báo của Google về nhiều video", async () => {
    omniVideo()
    videoFlow("x", "video", ["https://cdn.example.com/a.mp4", "https://cdn.example.com/b.mp4"])
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refClips?.map((c) => c.id)).toEqual(["video_1", "video_2"])
    expect(fetchCalls.map((c) => c.url)).toEqual(["https://cdn.example.com/a.mp4", "https://cdn.example.com/b.mp4"])
    expect(logsOf("a1", "warn").some((e) => e.message.includes("nhiều video tham chiếu"))).toBe(true)
  })

  test("Omni + ảnh + video cùng lúc: ảnh vào refs, video vào refClips, không nhắc cú pháp @tên của Kling", async () => {
    omniVideo()
    setFlow({
      nodes: [promptNode("p1", "ghép"), mediaNode("m1"), urlVideo("v1", SIGNED), agentNode(), generateNode("g1", "video")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("m1", "a1", "refs"), edgeOf("v1", "a1", "refs"), edgeOf("a1", "g1", "text")],
      assets: { "asset-1": PNG_URL },
    })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toHaveLength(1)
    expect(generateCalls[0]?.refClips).toHaveLength(1)
    expect(logsOf("a1", "info").some((e) => e.message.includes("Kling tự suy ra"))).toBe(false)
  })

  test("Omni: máy chủ video trả lỗi 404 / không phải video / mạng lỗi → dừng trước khi gọi API, nêu lý do", async () => {
    omniVideo()
    videoFlow()
    clipReply = () => new Response("không có", { status: 404 })
    const notFound = await runNode("a1")
    expect(notFound.reason).toContain("mã lỗi 404")
    clipReply = () => new Response("<html>", { headers: { "content-type": "text/html" } })
    useRuns.getState().reset()
    const html = await runNode("a1")
    expect(html.reason).toContain("định dạng “text/html” chưa được nhận")
    globals.fetch = () => Promise.reject(new TypeError("Failed to fetch"))
    useRuns.getState().reset()
    const network = await runNode("a1")
    expect(network.reason).toContain("không tải được")
    expect(generateCalls).toHaveLength(0)
  })

  test("Omni: chưa có quyền tên miền và bị từ chối → dừng, nêu tên miền (không có chữ ký), không tải, không gọi API", async () => {
    omniVideo()
    globals.chrome = { permissions: { contains: () => Promise.resolve(false), request: () => Promise.resolve(false) } }
    videoFlow()
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("Chưa có quyền tải video từ cdn.example.com")
    expect(run.reason).not.toContain("SECRETSIG")
    expect(fetchCalls).toHaveLength(0)
    expect(generateCalls).toHaveLength(0)
  })

  test("Omni: đã có quyền tên miền thì không hỏi lại", async () => {
    omniVideo()
    let requests = 0
    globals.chrome = {
      permissions: {
        contains: () => Promise.resolve(true),
        request: () => {
          requests += 1
          return Promise.resolve(true)
        },
      },
    }
    videoFlow()
    expect((await runNode("a1")).outcome).toBe("done")
    expect(requests).toBe(0)
  })

  test("Kling không tải video (tự tải URL): không xin quyền tên miền, không động tới mạng", async () => {
    let asked = 0
    globals.chrome = {
      permissions: {
        contains: () => {
          asked += 1
          return Promise.resolve(false)
        },
        request: () => Promise.resolve(false),
      },
    }
    videoFlow()
    expect((await runNode("a1")).outcome).toBe("done")
    expect(asked).toBe(0)
    expect(fetchCalls).toHaveLength(0)
    expect(generateCalls[0]?.refClips).toBeUndefined()
  })

  test("quá 5 video: dừng trước khi gọi mạng, nêu số lượng", async () => {
    videoFlow(
      "x",
      "video",
      Array.from({ length: 6 }, (_, i) => `https://cdn.example.com/${i}.mp4`)
    )
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("tối đa 5 video tham chiếu")
    expect(generateCalls).toHaveLength(0)
  })

  test("Gemini Omni nhận ảnh tham chiếu: gửi kèm (kèm mime), không cảnh báo, không nhắc cú pháp @tên của Kling", async () => {
    genSettings = { ...DEFAULT_GEN_SETTINGS, videoModel: "gemini-omni-1.2-flash" }
    refFlow({ "asset-1": PNG_URL }, "mèo chạy")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toEqual([{ id: "image_1", base64: PNG_BASE64, mime: "image/png" }])
    expect(logsOf("a1", "warn")).toHaveLength(0)
    const infos = logsOf("a1", "info").map((e) => e.message)
    expect(infos.some((m) => m.includes("Kling tự suy ra"))).toBe(false)
    // Gemini không có @tên: nói rõ nhận ảnh theo thứ tự nối và gợi ý nhắc bằng lời.
    expect(infos.some((m) => m.includes("Gemini nhận ảnh tham chiếu theo thứ tự nối (1 (f.png))"))).toBe(true)
    expect(JSON.stringify(useLogs.getState().entries)).not.toContain(PNG_BASE64)
  })

  test("chỉ Gemini nhận ảnh: không áp giới hạn cạnh / tỷ lệ của Kling (ảnh 200×900 vẫn gửi); có node Kling thì vẫn dừng", async () => {
    genSettings = { ...DEFAULT_GEN_SETTINGS, videoModel: "gemini-omni-1.2-flash" }
    bitmapSize = { width: 200, height: 900 }
    refFlow({ "asset-1": PNG_URL }, "mèo chạy")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toHaveLength(1)

    // Cùng ảnh đó nhưng đổi model video về Kling (mặc định): Kling cũng nhận ảnh → áp giới hạn của Kling.
    useRuns.getState().reset()
    generateCalls = []
    genSettings = DEFAULT_GEN_SETTINGS
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("300px")
    expect(generateCalls).toHaveLength(0)
  })

  test("Nano Banana nhận ảnh khi node nhận là Tạo ảnh; Kling + Gemini cùng nhận thì ảnh chung và áp giới hạn của Kling", async () => {
    useWorkflow.setState({ defaults: { ...DEFAULT_PROJECT, gen: { imageModel: "gemini-nano-banana-3" } } })
    refFlow({ "asset-1": PNG_URL }, "poster", "image")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]).toMatchObject({ mode: "image", refs: [{ id: "image_1", base64: PNG_BASE64, mime: "image/png" }] })
    expect(logsOf("a1", "warn")).toHaveLength(0)

    // Video (Kling) + ảnh (Nano Banana) từ cùng một Agent: ảnh nhỏ 200×900 bị chặn vì Kling cũng nhận.
    useRuns.getState().reset()
    generateCalls = []
    bitmapSize = { width: 200, height: 900 }
    setFlow({
      nodes: [promptNode("p1", "mèo"), mediaNode("m1"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [
        edgeOf("p1", "a1", "text"),
        edgeOf("m1", "a1", "refs"),
        edgeOf("a1", "g1", "text"),
        edgeOf("a1", "g2", "text"),
      ],
      assets: { "asset-1": PNG_URL },
    })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("300px")
    expect(generateCalls).toHaveLength(0)
  })

  test("Gemini nhận tối đa 6 ảnh (Omni): 7 ảnh thì dừng trước khi gọi mạng", async () => {
    genSettings = { ...DEFAULT_GEN_SETTINGS, videoModel: "gemini-omni-1.2-flash" }
    const nodes = [promptNode("p1", "x"), agentNode(), generateNode("g1", "video")]
    const edges = [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text")]
    const assets: Record<string, string> = {}
    for (let i = 1; i <= 7; i += 1) {
      nodes.push({ ...mediaNode(`m${i}`), data: { assetId: `asset-${i}`, kind: "image" as const, name: `f${i}.png` } })
      edges.push(edgeOf(`m${i}`, "a1", "refs"))
      assets[`asset-${i}`] = PNG_URL
    }
    setFlow({ nodes, edges, assets })
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("tối đa 6 ảnh tham chiếu")
    expect(generateCalls).toHaveLength(0)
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
    expect(generateCalls[0]).toMatchObject({ mode: "image", refs: [{ id: "image_1", base64: PNG_BASE64, mime: "image/png" }] })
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

// Node đang tắt = coi như không có khi chạy.
const turnOff = (...ids: string[]) => useWorkflow.getState().setNodesDisabled(ids, true)

describe("node đang tắt", () => {
  test("Agent tắt: bấm Chạy bị từ chối có lý do, không gọi mạng, không đổi trạng thái", async () => {
    turnOff("a1")
    const run = await runNode("a1")
    expect(run.outcome).toBe("skipped")
    expect(run.reason).toContain("đang tắt")
    expect(generateCalls).toHaveLength(0)
    expect(status("a1")).toBe("idle")
    expect(logsOf("a1", "warn").map((e) => e.message).join("|")).toContain("đang tắt")
  })

  test("bật lại thì Agent chạy bình thường", async () => {
    turnOff("a1")
    useWorkflow.getState().setNodesDisabled(["a1"], false)
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls).toHaveLength(1)
  })

  test("Lời nhắc tắt không được gửi: chỉ còn lời nhắc đang bật, nhật ký nói đã bỏ qua mấy node", async () => {
    setFlow({
      nodes: [promptNode("p1", "một con mèo"), promptNode("p2", "trên mái nhà"), agentNode(), generateNode("g1", "video")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("p2", "a1", "text"), edgeOf("a1", "g1", "text")],
    })
    turnOff("p2")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.prompt).toBe("một con mèo")
    expect(logsOf("a1", "info").map((e) => e.message).join("|")).toContain("Bỏ qua 1 node đang tắt")
  })

  test("mọi Lời nhắc đều tắt: Agent báo thiếu lời nhắc, không gọi mạng", async () => {
    turnOff("p1")
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("lời nhắc")
    expect(generateCalls).toHaveLength(0)
  })

  test("node Tạo ảnh/video tắt không nhận kết quả: chỉ sinh cho node còn bật", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    turnOff("g1")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls.map((c) => c.node)).toEqual(["g2"])
    expect(resultOf("g1")).toBeUndefined()
    expect(status("g1")).toBe("idle")
  })

  test("mọi node nhận đều tắt: Agent báo chưa có node nhận, không gọi mạng", async () => {
    turnOff("g1")
    const run = await runNode("a1")
    expect(run.outcome).toBe("error")
    expect(run.reason).toContain("Tạo ảnh/video")
    expect(generateCalls).toHaveLength(0)
  })

  test("Ảnh tham chiếu tắt không được gửi", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), mediaNode("m1"), agentNode(), generateNode("g1", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("m1", "a1", "refs"), edgeOf("a1", "g1", "text")],
      assets: { "asset-1": PNG_URL },
    })
    turnOff("m1")
    expect((await runNode("a1")).outcome).toBe("done")
    expect(generateCalls[0]?.refs).toBeUndefined()
  })

  test("runProject bỏ qua Agent tắt (không lỗi, không gọi mạng cho nó) và vẫn chạy các Agent bật", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode("a1"), generateNode("g1", "video"), promptNode("p2", "chó"), agentNode("a2"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("p2", "a2", "text"), edgeOf("a2", "g2", "text")],
    })
    turnOff("a1")
    const results = await runProject()
    expect(results.map((r) => r.outcome)).toEqual(["done"])
    expect(generateCalls.map((c) => c.node)).toEqual(["g2"])
    expect(status("a1")).toBe("idle")
    expect(status("g1")).toBe("idle")
  })

  test("mọi Agent đều tắt thì runProject không chạy gì", async () => {
    turnOff("a1")
    expect(await runProject()).toEqual([])
    expect(generateCalls).toHaveLength(0)
  })
})

// Dừng (hủy tiến trình): mô phỏng một lời gọi sinh đang chờ hãng — chỉ kết thúc khi tín hiệu báo dừng, giống `kling.ts` / `gemini.ts` thật.
function hangUntilStopped(info: { provider?: "kling" | "gemini"; taskId?: string; submitted?: boolean } = { provider: "kling", taskId: "task-9", submitted: true }) {
  generateReply = (_job, hooks) =>
    new Promise<string>((_resolve, reject) => {
      hooks.signal?.addEventListener("abort", () => reject(new CancelledError({ ...info, submitted: info.submitted ?? false })))
    })
}
async function until(condition: () => boolean) {
  for (let i = 0; i < 200 && !condition(); i += 1) await new Promise((resolve) => setTimeout(resolve, 0))
  expect(condition()).toBe(true)
}
const messagesOf = (source: string) => logsOf(source).map((e) => e.message).join("|")

describe("dừng tiến trình (cancelRun / cancelAllRuns)", () => {
  test("bấm Dừng khi đang chờ hãng: Agent và node nhận về 'Chưa chạy', không có lỗi, kết quả cũ không bị đè", async () => {
    hangUntilStopped()
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    expect(status("a1")).toBe("running")
    expect(status("g1")).toBe("running")
    expect(cancelRun("a1")).toBe(true)
    const run = await running
    expect(run.outcome).toBe("cancelled")
    expect(status("a1")).toBe("idle")
    expect(status("g1")).toBe("idle")
    expect(resultOf()).toBeUndefined()
    expect(logsOf("a1", "error")).toHaveLength(0)
    expect(messagesOf("a1")).toContain("đã dừng")
  })

  test("yêu cầu đã tới hãng: nhật ký nói thật là có thể vẫn tính phí và nêu mã tác vụ", async () => {
    hangUntilStopped({ provider: "kling", taskId: "task-9", submitted: true })
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    await running
    const warns = logsOf("a1", "warn").map((e) => e.message).join("|")
    expect(warns).toContain("task-9")
    expect(warns).toContain("tính phí")
  })

  test("đã gửi nhưng chưa có mã tác vụ: vẫn cảnh báo có thể bị tính phí (không bịa mã)", async () => {
    hangUntilStopped({ provider: "kling", submitted: true })
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    await running
    expect(logsOf("a1", "warn").map((e) => e.message).join("|")).toContain("tính phí")
  })

  test("dừng trước khi yêu cầu rời máy: không cảnh báo tính phí (chưa tốn gì)", async () => {
    hangUntilStopped({ provider: "kling", submitted: false })
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    await running
    expect(logsOf("a1", "warn")).toHaveLength(0)
    expect(messagesOf("a1")).toContain("đã dừng")
  })

  test("tín hiệu dừng được truyền xuống nhà cung cấp, và bị hủy đúng lúc bấm", async () => {
    let seen: AbortSignal | undefined
    generateReply = (_job, hooks) => {
      seen = hooks.signal
      return new Promise<string>((_resolve, reject) => hooks.signal?.addEventListener("abort", () => reject(new CancelledError())))
    }
    const running = runNode("a1")
    await until(() => seen !== undefined)
    expect(seen?.aborted).toBe(false)
    cancelRun("a1")
    expect(seen?.aborted).toBe(true)
    await running
  })

  test("lỗi bất kỳ xảy ra SAU khi bấm Dừng vẫn là dừng, không hiện thành 'Có lỗi'", async () => {
    generateReply = (_job, hooks) =>
      new Promise<string>((_resolve, reject) => hooks.signal?.addEventListener("abort", () => reject(new Error("The operation was aborted."))))
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    expect((await running).outcome).toBe("cancelled")
    expect(status("a1")).toBe("idle")
    expect(status("g1")).toBe("idle")
    expect(logsOf("a1", "error")).toHaveLength(0)
  })

  test("lỗi thật (không bấm Dừng) vẫn là lỗi như cũ", async () => {
    generateReply = () => Promise.reject(new Error("máy chủ từ chối"))
    expect((await runNode("a1")).outcome).toBe("error")
    expect(status("a1")).toBe("error")
    expect(status("g1")).toBe("error")
  })

  test("bấm Dừng ở node Tạo ảnh/video thì dừng Agent đang cấp kết quả cho nó", async () => {
    hangUntilStopped()
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    expect(cancelRun("g1")).toBe(true)
    expect((await running).outcome).toBe("cancelled")
    expect(status("a1")).toBe("idle")
  })

  test("không có gì đang chạy thì cancelRun trả false và không làm gì; node không phải Agent/Tạo ảnh cũng vậy", async () => {
    expect(cancelRun("a1")).toBe(false)
    expect(cancelRun("g1")).toBe(false)
    expect(cancelRun("p1")).toBe(false)
    expect(cancelRun("không-có-node")).toBe(false)
    expect(cancelAllRuns()).toBe(0)
  })

  test("nhiều node nhận: dừng giữa chừng thì node sau không chạy (không tốn thêm)", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    hangUntilStopped()
    const running = runNode("a1")
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    expect((await running).outcome).toBe("cancelled")
    expect(generateCalls.map((c) => c.node)).toEqual(["g1"])
    expect(status("g2")).toBe("idle")
  })

  test("nhiều node nhận: kết quả đã nhận trước lúc dừng được giữ nguyên", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    generateReply = (job, hooks) =>
      job.node === "g1"
        ? okReply(job)
        : new Promise<string>((_resolve, reject) => hooks.signal?.addEventListener("abort", () => reject(new CancelledError())))
    const running = runNode("a1")
    await until(() => generateCalls.length === 2)
    cancelRun("a1")
    expect((await running).outcome).toBe("cancelled")
    expect(resultOf("g1")?.kind).toBe("video")
    expect(status("g1")).toBe("done")
    expect(status("g2")).toBe("idle")
    expect(resultOf("g2")).toBeUndefined()
  })

  test("sau khi dừng, chạy lại bình thường (bộ điều khiển cũ đã được dọn)", async () => {
    hangUntilStopped()
    const first = runNode("a1")
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    await first
    generateReply = okReply
    expect((await runNode("a1")).outcome).toBe("done")
    expect(status("g1")).toBe("done")
    expect(cancelRun("a1")).toBe(false)
  })

  test("Dừng tất cả khi đang chạy dự án: Agent hiện tại dừng, Agent sau không chạy, kết quả trả về chỉ có phần đã chạy", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode("a1"), generateNode("g1", "video"), promptNode("p2", "chó"), agentNode("a2"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("p2", "a2", "text"), edgeOf("a2", "g2", "text")],
    })
    hangUntilStopped()
    const project = runProject()
    await until(() => generateCalls.length === 1)
    expect(cancelAllRuns()).toBe(1)
    const results = await project
    expect(results.map((r) => r.outcome)).toEqual(["cancelled"])
    expect(generateCalls.map((c) => c.node)).toEqual(["g1"])
    expect(status("a2")).toBe("idle")
    expect(status("g2")).toBe("idle")
  })

  test("Dừng tất cả xong thì lượt 'Chạy dự án' kế tiếp chạy được bình thường (cờ dừng không dính lại)", async () => {
    hangUntilStopped()
    const project = runProject()
    await until(() => generateCalls.length === 1)
    cancelAllRuns()
    await project
    generateReply = okReply
    expect((await runProject()).map((r) => r.outcome)).toEqual(["done"])
  })

  test("Dừng một Agent giữa chừng cũng dừng cả dự án (các Agent sau thường cần kết quả của nó)", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode("a1"), generateNode("g1", "video"), promptNode("p2", "chó"), agentNode("a2"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("p2", "a2", "text"), edgeOf("a2", "g2", "text")],
    })
    hangUntilStopped()
    const project = runProject()
    await until(() => generateCalls.length === 1)
    cancelRun("a1")
    expect((await project).map((r) => r.outcome)).toEqual(["cancelled"])
    expect(generateCalls).toHaveLength(1)
  })

  test("Dừng tất cả khi không chạy gì: trả 0 và không để lại cờ dừng cho lượt sau", async () => {
    expect(cancelAllRuns()).toBe(0)
    expect((await runProject()).map((r) => r.outcome)).toEqual(["done"])
  })
})

describe("lịch sử đã gen", () => {
  test("kết quả video nhận về được ghi vào lịch sử với lời nhắc, model, khung, thời lượng, tên dự án và ảnh xem trước", async () => {
    useWorkflow.setState({ session: { id: null, name: "Phim mèo", dirty: false } })
    expect((await runNode("a1")).outcome).toBe("done")
    await flushHistory()
    expect(historyCalls).toHaveLength(1)
    expect(historyCalls[0]).toMatchObject({
      kind: "video",
      prompt: "một con mèo",
      model: "Kling 4.0",
      provider: "kling",
      ratio: "16:9",
      duration: 10,
      project: "Phim mèo",
      dataUrl: "data:video/mp4;base64,AAAA",
      thumb: "data:image/jpeg;base64,THUMB",
    })
  })

  test("ảnh: thời lượng là null", async () => {
    connect("một con mèo", "image")
    await runNode("a1")
    await flushHistory()
    expect(historyCalls[0]).toMatchObject({ kind: "image", duration: null })
  })

  test("nhiều node nhận: mỗi kết quả một mục lịch sử", async () => {
    setFlow({
      nodes: [promptNode("p1", "mèo"), agentNode(), generateNode("g1", "video"), generateNode("g2", "image")],
      edges: [edgeOf("p1", "a1", "text"), edgeOf("a1", "g1", "text"), edgeOf("a1", "g2", "text")],
    })
    await runNode("a1")
    await flushHistory()
    expect(historyCalls.map((c) => c.kind).sort()).toEqual(["image", "video"])
  })

  test("lưu lịch sử hỏng: lượt chạy vẫn hoàn thành, kết quả vẫn gắn vào node, chỉ có cảnh báo trong nhật ký", async () => {
    historyReply = () => Promise.reject(new Error("QUOTA_BYTES"))
    expect((await runNode("a1")).outcome).toBe("done")
    await flushHistory()
    expect(status("a1")).toBe("done")
    expect(resultOf()?.kind).toBe("video")
    expect(logsOf("a1", "warn").map((e) => e.message).join("|")).toContain("Lịch sử")
    expect(logsOf("a1", "error")).toHaveLength(0)
  })

  test("lỗi sinh hoặc bấm Dừng: không ghi gì vào lịch sử", async () => {
    generateReply = () => Promise.reject(new Error("máy chủ từ chối"))
    await runNode("a1")
    generateReply = (_job, hooks) => new Promise<string>((_resolve, reject) => hooks.signal?.addEventListener("abort", () => reject(new CancelledError())))
    const running = runNode("a1")
    await until(() => generateCalls.length === 2)
    cancelRun("a1")
    await running
    await flushHistory()
    expect(historyCalls).toHaveLength(0)
  })

  test("ghi lịch sử chạy nền: trạng thái Hoàn thành không phải chờ ghi xong", async () => {
    let finish: (value: unknown) => void = () => undefined
    historyReply = () => new Promise((resolve) => { finish = resolve })
    expect((await runNode("a1")).outcome).toBe("done")
    expect(status("a1")).toBe("done")
    finish({})
    await flushHistory()
  })
})
