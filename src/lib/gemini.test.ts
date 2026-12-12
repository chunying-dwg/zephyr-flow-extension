import { describe, expect, test } from "bun:test"
import { t } from "../i18n"
import { CancelledError, MAX_POLL_FAILURES, POLL_MS, type GenDeps } from "./gen-client"
import { DEFAULT_GEN_CONFIG, buildGenRequest } from "./gen-models"
import { GEMINI_BASE, GEMINI_IMAGE_REVISION, GEMINI_VIDEO_REF_TASK, geminiCreate, geminiGenerate } from "./gemini"

const KEY = "key_SECRET_0123456789"
const B64 = "AAAA" // 3 byte 0
const video = (extra: Record<string, unknown> = {}, duration = 10) =>
  buildGenRequest({ mode: "video", ratio: "9:16", duration, prompt: "một con mèo" }, { ...DEFAULT_GEN_CONFIG, videoModel: "gemini-omni-1.2-flash", ...extra })
const image = (extra: Record<string, unknown> = {}) =>
  buildGenRequest({ mode: "image", ratio: "16:9", duration: 10, prompt: "một con mèo" }, { ...DEFAULT_GEN_CONFIG, imageModel: "gemini-nano-banana-3", ...extra })

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
const output = (type: "video" | "image", mime: string, data = B64) => ({
  id: "v1_abc",
  object: "interaction",
  status: "completed",
  steps: [
    { type: "user_input", content: [{ type: "text", text: "x" }] },
    { type: "thought" },
    { type: "model_output", content: [{ type, mime_type: mime, data }] },
  ],
})

type Call = { url: string; init: RequestInit | undefined }
function fakeDeps(replies: (Response | Error)[]): { deps: GenDeps; calls: Call[]; slept: number[] } {
  const calls: Call[] = []
  const slept: number[] = []
  let clock = 0
  const queue = [...replies]
  return {
    calls,
    slept,
    deps: {
      fetch: (url, init) => {
        calls.push({ url, init })
        const next = queue.shift()
        if (next === undefined) return Promise.reject(new Error("hết phản hồi giả"))
        return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
      },
      sleep: (ms) => {
        slept.push(ms)
        clock += ms
        return Promise.resolve()
      },
      now: () => clock,
    },
  }
}

describe("geminiCreate (đổi yêu cầu trung lập sang schema Interactions)", () => {
  test("video: model + input là chuỗi + response_format(type, aspect_ratio, duration dạng '10s')", () => {
    expect(geminiCreate(video(), "video")).toEqual({
      model: "gemini-omni-1.2-flash",
      input: "một con mèo",
      response_format: { type: "video", aspect_ratio: "9:16", duration: "10s" },
    })
  })

  test("video: độ phân giải đã chọn đi vào response_format.resolution; thời lượng theo Agent", () => {
    const built = video({ videoResolution: "1080p" }, 5)
    expect(geminiCreate(built, "video").response_format).toEqual({
      type: "video",
      aspect_ratio: "9:16",
      duration: "5s",
      resolution: "1080p",
    })
  })

  test("ảnh: response_format(type image, aspect_ratio, image_size); không có thời lượng", () => {
    expect(geminiCreate(image({ imageQuality: "2K" }), "image")).toEqual({
      model: "gemini-nano-banana-3",
      input: "một con mèo",
      response_format: { type: "image", aspect_ratio: "16:9", image_size: "2K" },
    })
  })
})

describe("geminiCreate: ảnh tham chiếu", () => {
  const refs = [
    { id: "image_1", base64: "QUJD", mime: "image/jpeg" as const },
    { id: "image_2", base64: "REVG", mime: "image/png" as const },
  ]

  test("có ảnh: `input` là mảng khối phẳng, ảnh trước (đúng thứ tự nối) rồi lời nhắc; base64 trần kèm mime_type", () => {
    const built = buildGenRequest(
      { mode: "image", ratio: "16:9", duration: 10, prompt: "ghép hai ảnh", refs },
      { ...DEFAULT_GEN_CONFIG, imageModel: "gemini-nano-banana-3" }
    )
    expect(geminiCreate(built, "image").input).toEqual([
      { type: "image", data: "QUJD", mime_type: "image/jpeg" },
      { type: "image", data: "REVG", mime_type: "image/png" },
      { type: "text", text: "ghép hai ảnh" },
    ])
  })

  test("Omni (video) cũng nhận ảnh theo cùng dạng; không ảnh thì `input` vẫn là chuỗi lời nhắc", () => {
    const withRefs = buildGenRequest(
      { mode: "video", ratio: "9:16", duration: 5, prompt: "mèo chạy", refs: refs.slice(0, 1) },
      { ...DEFAULT_GEN_CONFIG, videoModel: "gemini-omni-1.2-flash" }
    )
    expect(geminiCreate(withRefs, "video").input).toEqual([
      { type: "image", data: "QUJD", mime_type: "image/jpeg" },
      { type: "text", text: "mèo chạy" },
    ])
    expect(geminiCreate(video(), "video").input).toBe("một con mèo")
  })

  test("gửi đi: thân yêu cầu chứa ảnh, nhưng tiến trình / lỗi không chứa base64 và khóa không ở trong thân", async () => {
    const built = buildGenRequest(
      { mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs },
      { ...DEFAULT_GEN_CONFIG, imageModel: "gemini-3-pro-image" }
    )
    const { deps, calls } = fakeDeps([json(output("image", "image/png"))])
    const messages: string[] = []
    const result = await geminiGenerate(built, "image", KEY, { onProgress: (m) => messages.push(m) }, deps)
    expect(result.dataUrl.startsWith("data:image/png")).toBe(true)
    const sent = String(calls[0]?.init?.body)
    expect(sent).toContain("QUJD")
    expect(sent).not.toContain(KEY)
    expect(messages.join("\n")).not.toContain("QUJD")
    expect(messages.join("\n")).not.toContain(KEY)
  })
})

describe("geminiGenerate", () => {
  test("video: một lệnh POST, khóa nằm ở header x-goog-api-key (không ở URL), nhận video inline thành data URL", async () => {
    const { deps, calls } = fakeDeps([json(output("video", "video/mp4"))])
    const result = await geminiGenerate(video(), "video", KEY, {}, deps)
    expect(result.dataUrl).toBe(`data:video/mp4;base64,${B64}`)
    expect(calls).toHaveLength(1)
    expect(calls[0]?.url).toBe(`${GEMINI_BASE}/interactions`)
    expect(calls[0]?.url).not.toContain(KEY)
    expect(calls[0]?.init?.method).toBe("POST")
    const headers = calls[0]?.init?.headers as Record<string, string>
    expect(headers["x-goog-api-key"]).toBe(KEY)
    expect(headers["Content-Type"]).toBe("application/json")
    expect("Api-Revision" in headers).toBe(false) // ví dụ video trong tài liệu không gửi header này
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual(geminiCreate(video(), "video"))
  })

  test("ảnh: gửi kèm Api-Revision đúng như ví dụ trong tài liệu, nhận ảnh inline", async () => {
    const { deps, calls } = fakeDeps([json(output("image", "image/png"))])
    const result = await geminiGenerate(image(), "image", KEY, {}, deps)
    expect(result.dataUrl).toBe(`data:image/png;base64,${B64}`)
    expect((calls[0]?.init?.headers as Record<string, string>)["Api-Revision"]).toBe(GEMINI_IMAGE_REVISION)
  })

  test("báo tiến độ có tên hãng + model, không chứa khóa", async () => {
    const { deps } = fakeDeps([json(output("video", "video/mp4"))])
    const messages: string[] = []
    await geminiGenerate(video(), "video", KEY, { onProgress: (m) => messages.push(m) }, deps)
    expect(messages.some((m) => m.includes("Google Gemini") && m.includes("Gemini Omni 1.2 Flash"))).toBe(true)
    expect(messages.join("\n")).not.toContain(KEY)
  })

  test("chưa xong (in_progress) → hỏi lại GET /interactions/{id} cho tới khi completed", async () => {
    const { deps, calls, slept } = fakeDeps([
      json({ id: "v1_abc", status: "in_progress" }),
      json({ id: "v1_abc", status: "in_progress" }),
      json(output("video", "video/mp4")),
    ])
    const result = await geminiGenerate(video(), "video", KEY, {}, deps)
    expect(result.dataUrl.startsWith("data:video/mp4")).toBe(true)
    expect(calls[1]?.url).toBe(`${GEMINI_BASE}/interactions/v1_abc`)
    expect(calls[1]?.init?.method).toBeUndefined()
    expect(slept).toEqual([POLL_MS, POLL_MS])
  })

  test("lỗi tạm thời lúc hỏi lại thì hỏi tiếp; quá ngưỡng thì bỏ cuộc", async () => {
    const ok = fakeDeps([json({ id: "v1_abc", status: "in_progress" }), json({}, 503), json(output("video", "video/mp4"))])
    expect((await geminiGenerate(video(), "video", KEY, {}, ok.deps)).dataUrl.startsWith("data:video")).toBe(true)

    const bad = fakeDeps([
      json({ id: "v1_abc", status: "in_progress" }),
      ...Array.from({ length: MAX_POLL_FAILURES + 1 }, () => json({}, 503)),
    ])
    await expect(geminiGenerate(video(), "video", KEY, {}, bad.deps)).rejects.toThrow("503")
  })

  test("chọn khối media đầu tiên đúng loại; bỏ qua khối khác loại", async () => {
    const body = {
      status: "completed",
      steps: [{ type: "model_output", content: [{ type: "text", text: "hi" }, { type: "image", mime_type: "image/png", data: "BBBB" }] }],
    }
    const { deps } = fakeDeps([json(body)])
    expect((await geminiGenerate(image(), "image", KEY, {}, deps)).dataUrl).toBe("data:image/png;base64,BBBB")
  })
})

describe("geminiGenerate: lỗi", () => {
  const messageOf = (replies: (Response | Error)[], request = video(), kind: "video" | "image" = "video") =>
    geminiGenerate(request, kind, KEY, {}, fakeDeps(replies).deps).then(
      () => "",
      (e: Error) => e.message
    )

  test("HTTP lỗi dạng Google { error: { message } }: hiện lý do, che khóa", async () => {
    const message = await messageOf([json({ error: { code: 400, message: `bad ${KEY}`, status: "INVALID_ARGUMENT" } }, 400)])
    expect(message).toContain("Google Gemini")
    expect(message).toContain("bad ***")
    expect(message).not.toContain(KEY)
  })

  test("401/403 → khóa bị từ chối; 429 → giới hạn; mạng → lỗi mạng (không thử lại lúc tạo)", async () => {
    expect(await messageOf([json({ error: { message: "x" } }, 403)])).toContain("403")
    expect(await messageOf([json({ error: { message: "quota" } }, 429)])).toContain("429")
    const net = fakeDeps([new TypeError("Failed to fetch")])
    await expect(geminiGenerate(video(), "video", KEY, {}, net.deps)).rejects.toThrow("Google Gemini")
    expect(net.calls).toHaveLength(1)
  })

  test("trạng thái failed → nêu lý do trong errors; cancelled / incomplete cũng là lỗi", async () => {
    expect(await messageOf([json({ status: "failed", errors: [{ code: 3, message: "blocked by safety" }] })])).toContain("blocked by safety")
    expect(await messageOf([json({ status: "cancelled" })])).toContain("cancelled")
  })

  test("hoàn thành nhưng không có media đúng loại → nói rõ có thể do bộ lọc an toàn (video / ảnh)", async () => {
    expect(await messageOf([json({ status: "completed", steps: [] })])).toBe(t("gen.noVideo", { provider: "Google Gemini" }))
    expect(await messageOf([json({ status: "completed", steps: [] })], image(), "image")).toBe(t("gen.noImage", { provider: "Google Gemini" }))
  })

  test("media sai loại (MIME ảnh cho node video) → lỗi loại; phản hồi lạ → báo định dạng lạ", async () => {
    expect(await messageOf([json(output("video", "image/png"))])).toBe(t("engine.badResult"))
    expect(await messageOf([new Response("[]", { status: 200 })])).toContain("Google Gemini")
  })

  test("chưa xong mà không có id để hỏi lại → báo định dạng lạ", async () => {
    expect(await messageOf([json({ status: "in_progress" })])).toContain("Google Gemini")
  })
})

describe("geminiCreate: video tham chiếu (Omni)", () => {
  const omni = { ...DEFAULT_GEN_CONFIG, videoModel: "gemini-omni-1.2-flash" }
  const image = { id: "image_1", base64: "QUJD", mime: "image/jpeg" as const }
  const clipA = { id: "video_1", base64: "VklERU8x", mime: "video/mp4" as const, seconds: 2, bytes: 6 }
  const clipB = { id: "video_2", base64: "VklERU8y", mime: "video/mov" as const, seconds: 1.5, bytes: 6 }

  test("`input`: ảnh, rồi video, rồi lời nhắc (media trước, chữ sau); video là base64 trần kèm mime_type theo danh sách của Gemini API", () => {
    const built = buildGenRequest(
      { mode: "video", ratio: "16:9", duration: 5, prompt: "dùng video làm tham chiếu chuyển động", refs: [image], refClips: [clipA, clipB] },
      omni
    )
    expect(geminiCreate(built, "video").input).toEqual([
      { type: "image", data: "QUJD", mime_type: "image/jpeg" },
      { type: "video", data: "VklERU8x", mime_type: "video/mp4" },
      { type: "video", data: "VklERU8y", mime_type: "video/mov" },
      { type: "text", text: "dùng video làm tham chiếu chuyển động" },
    ])
  })

  test("có video tham chiếu thì đặt generation_config.video_config.task = reference_to_video; chỉ ảnh hoặc không có gì thì không có generation_config", () => {
    const withClip = buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refClips: [clipA] }, omni)
    expect(GEMINI_VIDEO_REF_TASK).toBe("reference_to_video")
    expect(geminiCreate(withClip, "video").generation_config).toEqual({ video_config: { task: "reference_to_video" } })
    const onlyImage = buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: [image] }, omni)
    expect("generation_config" in geminiCreate(onlyImage, "video")).toBe(false)
    expect("generation_config" in geminiCreate(video(), "video")).toBe(false)
  })

  test("response_format không đổi khi có video (tỷ lệ, thời lượng dạng chuỗi “5s”)", () => {
    const built = buildGenRequest({ mode: "video", ratio: "9:16", duration: 5, prompt: "x", refClips: [clipA] }, omni)
    expect(geminiCreate(built, "video").response_format).toEqual({ type: "video", aspect_ratio: "9:16", duration: "5s" })
  })

  test("gửi đi: thân yêu cầu chứa video nhưng tiến trình / lỗi không chứa base64 của video, khóa không ở trong thân", async () => {
    const built = buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refClips: [clipA] }, omni)
    const { deps, calls } = fakeDeps([json(output("video", "video/mp4"))])
    const messages: string[] = []
    await geminiGenerate(built, "video", KEY, { onProgress: (m) => messages.push(m) }, deps)
    const sent = String(calls[0]?.init?.body)
    expect(sent).toContain("VklERU8x")
    expect(sent).toContain("reference_to_video")
    expect(sent).not.toContain(KEY)
    expect(messages.join("\n")).not.toContain("VklERU8x")
  })
})

describe("geminiGenerate: dừng", () => {
  test("đã dừng trước khi gửi → chưa gọi mạng, submitted = false", async () => {
    const controller = new AbortController()
    controller.abort()
    const { deps, calls } = fakeDeps([json(output("video", "video/mp4"))])
    const error = await geminiGenerate(video(), "video", KEY, { signal: controller.signal }, deps).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CancelledError)
    expect((error as CancelledError).submitted).toBe(false)
    expect((error as CancelledError).provider).toBe("gemini")
    expect(calls).toHaveLength(0)
  })

  test("bấm dừng lúc đang chờ interaction chưa xong → CancelledError mang mã interaction; không hỏi thêm", async () => {
    const controller = new AbortController()
    const base = fakeDeps([json({ id: "v1_abc", status: "in_progress" }), json(output("video", "video/mp4"))])
    const deps: GenDeps = {
      ...base.deps,
      sleep: (_ms, signal) => {
        controller.abort()
        return signal?.aborted ? Promise.reject(new CancelledError()) : Promise.resolve()
      },
    }
    const error = await geminiGenerate(video(), "video", KEY, { signal: controller.signal }, deps).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CancelledError)
    expect((error as CancelledError).taskId).toBe("v1_abc")
    expect((error as CancelledError).submitted).toBe(true)
    expect(base.calls).toHaveLength(1)
  })

  test("signal được truyền cho lệnh gửi", async () => {
    const controller = new AbortController()
    const { deps, calls } = fakeDeps([json(output("video", "video/mp4"))])
    await geminiGenerate(video(), "video", KEY, { signal: controller.signal }, deps)
    expect(calls[0]?.init?.signal).toBe(controller.signal)
  })
})
