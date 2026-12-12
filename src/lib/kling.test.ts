import { describe, expect, test } from "bun:test"
import { t } from "../i18n"
import { CancelledError, MAX_POLL_FAILURES, MAX_WAIT_MS, POLL_MS, GenError, type GenDeps } from "./gen-client"
import { DEFAULT_GEN_CONFIG, buildGenRequest } from "./gen-models"
import { KLING_BASE, klingCodeError, klingCreate, klingGenerate } from "./kling"

const KEY = "key_SECRET_0123456789"
const MP4 = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0])
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

const videoRequest = buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "một con mèo" }, DEFAULT_GEN_CONFIG)
const imageRequest = buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "một con mèo" }, DEFAULT_GEN_CONFIG)

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
const envelope = (code: number, message: string, data: unknown, status = 200) =>
  json({ code, message, request_id: "req-1", data }, status)

type Call = { url: string; init: RequestInit | undefined }

/** Môi trường giả: fetch trả lần lượt các phản hồi đã dặn, đồng hồ chạy theo sleep. */
function fakeDeps(replies: (Response | Error | (() => Response))[]): { deps: GenDeps; calls: Call[]; slept: number[] } {
  const calls: Call[] = []
  const slept: number[] = []
  let clock = 0
  const queue = [...replies]
  const deps: GenDeps = {
    fetch: (url, init) => {
      calls.push({ url, init })
      const next = queue.shift()
      if (next === undefined) return Promise.reject(new Error("hết phản hồi giả"))
      if (next instanceof Error) return Promise.reject(next)
      return Promise.resolve(typeof next === "function" ? next() : next)
    },
    sleep: (ms) => {
      slept.push(ms)
      clock += ms
      return Promise.resolve()
    },
    now: () => clock,
  }
  return { deps, calls, slept }
}

const created = () => envelope(0, "success", { id: "task-1", status: "submitted", create_time: 1, update_time: 1 })
const task = (status: string, extra: Record<string, unknown> = {}) =>
  envelope(0, "success", [{ id: "task-1", status, ...extra }])
const file = (bytes: Uint8Array, type: string) => () => new Response(bytes, { headers: { "Content-Type": type } })
const done = (type: "video" | "image", url = "https://cdn.example.com/out") =>
  task("succeeded", { outputs: [{ type, url, watermark_url: "https://cdn.example.com/wm" }] })

describe("klingCreate (đổi yêu cầu trung lập sang schema Kling)", () => {
  test("video: model nằm trong đường dẫn, thân có prompt + settings(aspect_ratio, duration); không có model_name", () => {
    const { path, body } = klingCreate(videoRequest, "video")
    expect(path).toBe("/text-to-video/kling-4.0")
    expect(body).toEqual({ prompt: "một con mèo", settings: { aspect_ratio: "16:9", duration: 10 } })
    expect(JSON.stringify(body)).not.toContain("model")
  })

  test("video có ảnh tham chiếu: đi đường /omni-video, thân là contents [prompt, refer_image…] + settings; không còn prompt ở cấp trên", () => {
    const built = buildGenRequest(
      {
        mode: "video",
        ratio: "3:4",
        duration: 5,
        prompt: "giữ mặt của @image_1",
        refs: [
          { id: "image_1", base64: "AAAA" },
          { id: "image_2", base64: "BBBB" },
        ],
      },
      { ...DEFAULT_GEN_CONFIG, videoResolution: "720p" }
    )
    const { path, body } = klingCreate(built, "video")
    expect(path).toBe("/omni-video/kling-4.0")
    expect(body).toEqual({
      contents: [
        { type: "prompt", text: "giữ mặt của @image_1" },
        { type: "refer_image", url: "AAAA", id: "image_1" },
        { type: "refer_image", url: "BBBB", id: "image_2" },
      ],
      settings: { aspect_ratio: "3:4", duration: 5, resolution: "720p" },
    })
  })

  test("video có video tham chiếu bằng URL: /omni-video, feature_video (url + id) đặt SAU prompt và ảnh", () => {
    const url = "https://cdn.example.com/clips/a.mp4?X-Amz-Signature=abc"
    const built = buildGenRequest(
      {
        mode: "video",
        ratio: "16:9",
        duration: 5,
        prompt: "theo @image_1 và @video_1",
        refs: [{ id: "image_1", base64: "AAAA" }],
        refVideos: [
          { id: "video_1", url },
          { id: "video_2", url: "https://cdn.example.com/b.mov" },
        ],
      },
      { ...DEFAULT_GEN_CONFIG, videoResolution: "720p" }
    )
    expect(klingCreate(built, "video")).toEqual({
      path: "/omni-video/kling-4.0",
      body: {
        contents: [
          { type: "prompt", text: "theo @image_1 và @video_1" },
          { type: "refer_image", url: "AAAA", id: "image_1" },
          { type: "feature_video", url, id: "video_1" },
          { type: "feature_video", url: "https://cdn.example.com/b.mov", id: "video_2" },
        ],
        settings: { aspect_ratio: "16:9", duration: 5, resolution: "720p" },
      },
    })
  })

  test("chỉ có video tham chiếu (không ảnh) vẫn đi /omni-video; không có gì thì vẫn /text-to-video", () => {
    const onlyVideo = buildGenRequest(
      {
        mode: "video",
        ratio: "16:9",
        duration: 5,
        prompt: "x",
        refVideos: [{ id: "video_1", url: "https://cdn.example.com/a.mp4" }],
      },
      DEFAULT_GEN_CONFIG
    )
    const { path, body } = klingCreate(onlyVideo, "video")
    expect(path).toBe("/omni-video/kling-4.0")
    expect(JSON.stringify(body)).not.toContain("refer_image")
    expect(klingCreate(videoRequest, "video").path).toBe("/text-to-video/kling-4.0")
  })

  test("ảnh có ảnh tham chiếu: vẫn /image-generation, refer_image nối sau prompt; không ảnh thì contents chỉ có prompt", () => {
    const withRef = buildGenRequest(
      { mode: "image", ratio: "1:1", duration: 10, prompt: "poster theo @dog", refs: [{ id: "image_1", base64: "CCCC" }] },
      DEFAULT_GEN_CONFIG
    )
    expect(klingCreate(withRef, "image")).toEqual({
      path: "/image-generation/kling-4.0",
      body: {
        contents: [
          { type: "prompt", text: "poster theo @dog" },
          { type: "refer_image", url: "CCCC", id: "image_1" },
        ],
        settings: { aspect_ratio: "1:1" },
      },
    })
    expect(klingCreate(imageRequest, "image").body).toEqual({
      contents: [{ type: "prompt", text: "một con mèo" }],
      settings: { aspect_ratio: "1:1" },
    })
  })

  test("video: độ phân giải đã chọn đi vào settings.resolution", () => {
    const built = buildGenRequest(
      { mode: "video", ratio: "9:16", duration: 5, prompt: "x" },
      { ...DEFAULT_GEN_CONFIG, videoResolution: "720p" }
    )
    expect(klingCreate(built, "video").body).toEqual({
      prompt: "x",
      settings: { aspect_ratio: "9:16", duration: 5, resolution: "720p" },
    })
  })

  test("ảnh: đường dẫn image-generation, lời nhắc nằm trong contents, không có duration", () => {
    const built = buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x" }, { ...DEFAULT_GEN_CONFIG, imageQuality: "4k" })
    expect(klingCreate(built, "image")).toEqual({
      path: "/image-generation/kling-4.0",
      body: { contents: [{ type: "prompt", text: "x" }], settings: { aspect_ratio: "1:1", resolution: "4k" } },
    })
  })
})

describe("klingGenerate: luồng thành công", () => {
  test("có ảnh tham chiếu: tạo tác vụ qua /omni-video, hỏi trạng thái và tải kết quả y như thường; dữ liệu ảnh không lọt vào thông báo tiến trình", async () => {
    const withRef = buildGenRequest(
      { mode: "video", ratio: "16:9", duration: 10, prompt: "theo @image_1", refs: [{ id: "image_1", base64: "SECRETIMAGEDATA" }] },
      DEFAULT_GEN_CONFIG
    )
    const { deps, calls } = fakeDeps([created(), done("video", "https://cdn.example.com/out.mp4"), file(MP4, "video/mp4")()])
    const messages: string[] = []
    const result = await klingGenerate(withRef, "video", KEY, { onProgress: (m, detail) => messages.push(m, JSON.stringify(detail ?? {})) }, deps)
    expect(result.dataUrl.startsWith("data:video/mp4;base64,")).toBe(true)
    expect(calls[0]?.url).toBe(`${KLING_BASE}/omni-video/kling-4.0`)
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      contents: [
        { type: "prompt", text: "theo @image_1" },
        { type: "refer_image", url: "SECRETIMAGEDATA", id: "image_1" },
      ],
      settings: { aspect_ratio: "16:9", duration: 10 },
    })
    expect(calls[1]?.url).toBe(`${KLING_BASE}/tasks?task_ids=task-1`)
    expect(messages.join("\n")).not.toContain("SECRETIMAGEDATA")
  })

  test("tạo tác vụ → hỏi trạng thái → tải kết quả → data URL video", async () => {
    const { deps, calls, slept } = fakeDeps([
      created(),
      task("submitted"),
      task("processing"),
      done("video", "https://cdn.example.com/out.mp4?sig=abc"),
      file(MP4, "binary/octet-stream")(),
    ])
    const messages: string[] = []
    const result = await klingGenerate(videoRequest, "video", KEY, { onProgress: (m) => messages.push(m) }, deps)
    expect(result.dataUrl.startsWith("data:video/mp4;base64,")).toBe(true)

    const create = calls[0]
    expect(create?.url).toBe(`${KLING_BASE}/text-to-video/kling-4.0`)
    expect(create?.init?.method).toBe("POST")
    const headers = create?.init?.headers as Record<string, string>
    expect(headers.Authorization).toBe(`Bearer ${KEY}`)
    expect(headers["Content-Type"]).toBe("application/json")
    expect(JSON.parse(String(create?.init?.body))).toEqual(klingCreate(videoRequest, "video").body)

    expect(calls[1]?.url).toBe(`${KLING_BASE}/tasks?task_ids=task-1`)
    expect((calls[1]?.init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${KEY}`)
    expect(slept).toEqual([POLL_MS, POLL_MS, POLL_MS])

    // Tải kết quả: dùng `url` (không phải watermark_url), KHÔNG kèm khóa.
    const download = calls[4]
    expect(download?.url).toBe("https://cdn.example.com/out.mp4?sig=abc")
    expect(JSON.stringify(download?.init ?? {})).not.toContain(KEY)
    expect(download?.init?.headers).toBeUndefined()

    expect(messages.some((m) => m.includes("Kling AI"))).toBe(true)
    expect(messages.join("\n")).not.toContain(KEY)
  })

  test("ảnh: đi đường image-generation, lấy đầu ra loại image", async () => {
    const { deps, calls } = fakeDeps([created(), done("image"), file(PNG, "application/octet-stream")()])
    const result = await klingGenerate(imageRequest, "image", KEY, {}, deps)
    expect(calls[0]?.url).toBe(`${KLING_BASE}/image-generation/kling-4.0`)
    expect(result.dataUrl.startsWith("data:image/png;base64,")).toBe(true)
  })

  test("phản hồi hỏi trạng thái có nhiều tác vụ: chọn đúng tác vụ theo id", async () => {
    const other = { id: "task-2", status: "failed", message: "của tác vụ khác" }
    const { deps } = fakeDeps([
      created(),
      envelope(0, "ok", [other, { id: "task-1", status: "succeeded", outputs: [{ type: "video", url: "https://cdn.example.com/v" }] }]),
      file(MP4, "video/mp4")(),
    ])
    expect((await klingGenerate(videoRequest, "video", KEY, {}, deps)).dataUrl.startsWith("data:video/mp4")).toBe(true)
  })
})

describe("klingGenerate: lỗi", () => {
  const run = (replies: (Response | Error | (() => Response))[]) => {
    const { deps, calls } = fakeDeps(replies)
    return { promise: klingGenerate(videoRequest, "video", KEY, {}, deps), calls }
  }
  const messageOf = (replies: (Response | Error | (() => Response))[]) =>
    run(replies).promise.then(
      () => "",
      (e: Error) => e.message
    )

  test("mã lỗi của Kling (HTTP kèm code): xác thực, tài khoản, nội dung, giới hạn, IP, máy chủ", async () => {
    expect(await messageOf([envelope(1002, "Authorization is invalid", null, 401)])).toContain("Kling AI")
    expect(await messageOf([envelope(1002, "Authorization is invalid", null, 401)])).toContain("1002")
    expect(await messageOf([envelope(1102, "pack exhausted", null, 429)])).toContain("pack exhausted")
    expect(await messageOf([envelope(1301, "policy", null, 400)])).toContain("1301")
    expect(await messageOf([envelope(1303, "parallel task over resource pack limit", null, 429)])).toContain("parallel task over")
    expect(await messageOf([envelope(1305, "ip", null, 403)])).toContain("1305")
    expect(await messageOf([envelope(1201, "aspect_ratio is invalid", null, 400)])).toContain("aspect_ratio is invalid")
  })

  test("lỗi mà máy chủ phản chiếu khóa lại: thông báo đã che khóa", async () => {
    const message = await messageOf([envelope(1201, `bad ${KEY}`, null, 400)])
    expect(message).toContain("bad ***")
    expect(message).not.toContain(KEY)
  })

  test("HTTP lỗi không có thân Kling (cổng, proxy) → lỗi HTTP chung", async () => {
    expect(await messageOf([new Response("Bad gateway", { status: 502 })])).toContain("502")
  })

  test("không kết nối được lúc tạo → lỗi mạng và KHÔNG thử lại (tránh tạo trùng tác vụ tính phí)", async () => {
    const { promise, calls } = run([new TypeError("Failed to fetch")])
    await expect(promise).rejects.toBeInstanceOf(GenError)
    expect(calls).toHaveLength(1)
  })

  test("phản hồi tạo thiếu id hoặc không đúng định dạng → báo định dạng lạ", async () => {
    expect(await messageOf([envelope(0, "ok", {})])).toContain(t("gen.badResponse", { provider: "Kling AI" }))
    expect(await messageOf([json({ nope: true })])).toContain(t("gen.badResponse", { provider: "Kling AI" }))
  })

  test("tác vụ failed → nêu lý do máy chủ báo", async () => {
    const message = await messageOf([created(), task("failed", { message: "content blocked" })])
    expect(message).toContain("content blocked")
  })

  test("succeeded nhưng không có đầu ra đúng loại → báo định dạng lạ (ảnh cho node video cũng vậy)", async () => {
    expect(await messageOf([created(), task("succeeded", { outputs: [] })])).toContain("Kling AI")
    expect(await messageOf([created(), done("image")])).toContain("Kling AI")
  })

  test("tải kết quả lỗi → báo tên miền; kết quả không phải video → lỗi loại", async () => {
    expect(await messageOf([created(), done("video"), new Response("no", { status: 403 })])).toContain("cdn.example.com")
    expect(await messageOf([created(), done("video"), file(PNG, "image/png")()])).toBe(t("engine.badResult"))
  })
})

describe("klingGenerate: hỏi trạng thái", () => {
  test("lỗi tạm thời (5001, mạng) trong lúc chờ thì hỏi lại, rồi vẫn thành công", async () => {
    const { deps, calls } = fakeDeps([
      created(),
      envelope(5001, "unavailable", null, 503),
      new TypeError("Failed to fetch"),
      done("video"),
      file(MP4, "video/mp4")(),
    ])
    expect((await klingGenerate(videoRequest, "video", KEY, {}, deps)).dataUrl.startsWith("data:video/mp4")).toBe(true)
    expect(calls).toHaveLength(5)
  })

  test("lỗi tạm thời liên tiếp quá ngưỡng → bỏ cuộc", async () => {
    const replies = [created(), ...Array.from({ length: MAX_POLL_FAILURES + 1 }, () => envelope(5001, "down", null, 503))]
    const { deps, calls } = fakeDeps(replies)
    await expect(klingGenerate(videoRequest, "video", KEY, {}, deps)).rejects.toThrow("5001")
    expect(calls).toHaveLength(1 + MAX_POLL_FAILURES + 1)
  })

  test("lỗi không tạm thời (khóa hết hạn lúc hỏi) thì dừng ngay, không hỏi lại", async () => {
    const { deps, calls } = fakeDeps([created(), envelope(1004, "expired", null, 401), task("succeeded")])
    await expect(klingGenerate(videoRequest, "video", KEY, {}, deps)).rejects.toThrow("1004")
    expect(calls).toHaveLength(2)
  })

  test("chờ quá lâu → bỏ cuộc, thông báo kèm mã tác vụ (tác vụ vẫn có thể chạy xong ở Kling)", async () => {
    const polls = Array.from({ length: Math.ceil(MAX_WAIT_MS / POLL_MS) + 2 }, () => task("processing"))
    const { deps } = fakeDeps([created(), ...polls])
    const error = await klingGenerate(videoRequest, "video", KEY, {}, deps).catch((e: Error) => e.message)
    expect(error).toContain("task-1")
    expect(error).toContain("Kling AI")
  })
})

describe("klingGenerate: dừng", () => {
  /** Môi trường giả như `fakeDeps`, nhưng `sleep` bị đánh thức khi tín hiệu báo dừng (giống bản thật) và gọi `onSleep` để test bấm dừng đúng lúc. */
  function stoppable(replies: Response[], onSleep: (n: number) => void) {
    const base = fakeDeps(replies)
    let sleeps = 0
    const deps: GenDeps = {
      ...base.deps,
      sleep: (ms, signal) => {
        sleeps += 1
        onSleep(sleeps)
        if (signal?.aborted) return Promise.reject(new CancelledError())
        return base.deps.sleep(ms, signal)
      },
    }
    return { deps, calls: base.calls }
  }

  test("bấm dừng lúc đang chờ kết quả → CancelledError mang mã tác vụ + hãng; không hỏi thêm, không tải gì", async () => {
    const controller = new AbortController()
    const { deps, calls } = stoppable([created(), task("processing"), done("video")], (n) => {
      if (n === 2) controller.abort() // lần chờ thứ hai (sau một lần hỏi thấy "processing")
    })
    const error = await klingGenerate(videoRequest, "video", KEY, { signal: controller.signal }, deps).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CancelledError)
    const stopped = error as CancelledError
    expect(stopped.taskId).toBe("task-1")
    expect(stopped.provider).toBe("kling")
    expect(stopped.submitted).toBe(true)
    expect(calls).toHaveLength(2) // tạo + một lần hỏi; không hỏi tiếp, không tải
  })

  test("đã dừng trước khi gửi → chưa gọi mạng lần nào, submitted = false", async () => {
    const controller = new AbortController()
    controller.abort()
    const { deps, calls } = fakeDeps([created()])
    const error = await klingGenerate(videoRequest, "video", KEY, { signal: controller.signal }, deps).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CancelledError)
    expect((error as CancelledError).submitted).toBe(false)
    expect((error as CancelledError).taskId).toBeUndefined()
    expect(calls).toHaveLength(0)
  })

  test("bấm dừng lúc đang gửi lệnh tạo → submitted = true nhưng chưa có mã tác vụ (yêu cầu có thể đã tới Kling)", async () => {
    const controller = new AbortController()
    const deps: GenDeps = {
      fetch: () => {
        controller.abort()
        return Promise.reject(new DOMException("aborted", "AbortError"))
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
    }
    const error = await klingGenerate(videoRequest, "video", KEY, { signal: controller.signal }, deps).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(CancelledError)
    expect((error as CancelledError).submitted).toBe(true)
    expect((error as CancelledError).taskId).toBeUndefined()
  })

  test("signal được truyền cho cả lệnh tạo lẫn lệnh hỏi trạng thái; khóa không lọt vào thông tin dừng", async () => {
    const controller = new AbortController()
    const { deps, calls } = fakeDeps([created(), done("video"), file(MP4, "video/mp4")()])
    await klingGenerate(videoRequest, "video", KEY, { signal: controller.signal }, deps)
    expect(calls.map((c) => c.init?.signal)).toEqual([controller.signal, controller.signal, controller.signal])
    expect(JSON.stringify(new CancelledError({ provider: "kling", taskId: "task-1", submitted: true }))).not.toContain(KEY)
  })

  test("không có signal thì chạy y như trước (không đặt khóa signal)", async () => {
    const { deps, calls } = fakeDeps([created(), done("video"), file(MP4, "video/mp4")()])
    await klingGenerate(videoRequest, "video", KEY, {}, deps)
    expect(calls.every((c) => c.init === undefined || !("signal" in c.init))).toBe(true)
  })
})

describe("klingCodeError", () => {
  test("mã lạ vẫn hiện nguyên mã và lời máy chủ; 5xx là tạm thời, 1303/1302 là tạm thời, còn lại thì không", () => {
    expect(klingCodeError(4242, "weird", 418, KEY).message).toContain("418/4242")
    expect(klingCodeError(4242, "weird", 418, KEY).transient).toBe(false)
    expect(klingCodeError(1302, "x", 429, KEY).transient).toBe(true)
    expect(klingCodeError(1303, "x", 429, KEY).transient).toBe(true)
    expect(klingCodeError(5002, "x", 504, KEY).transient).toBe(true)
    expect(klingCodeError(1000, "x", 401, KEY).transient).toBe(false)
  })
})
