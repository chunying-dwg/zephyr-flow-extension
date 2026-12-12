import { describe, expect, test } from "bun:test"
import { t } from "../i18n"
import {
  CancelledError,
  GenError,
  MAX_RESULT_BYTES,
  bytesToDataUrl,
  clip,
  defaultDeps,
  detailOf,
  download,
  httpError,
  isCancelled,
  redact,
  send,
  sniffMime,
  throwIfCancelled,
  withSignal,
  type GenDeps,
} from "./gen-client"

const KEY = "key_SECRET_0123456789"
const MP4 = Uint8Array.from([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0])
const ascii = (text: string) => Uint8Array.from(text, (c) => c.charCodeAt(0))
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0])

function depsReplying(reply: Response | Error): { deps: GenDeps; calls: { url: string; init: RequestInit | undefined }[] } {
  const calls: { url: string; init: RequestInit | undefined }[] = []
  return {
    calls,
    deps: {
      fetch: (url, init) => {
        calls.push({ url, init })
        return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply)
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
    },
  }
}

describe("tiện ích chung", () => {
  test("redact che khóa dài, bỏ qua chuỗi khóa quá ngắn (tránh che nhầm)", () => {
    expect(redact(`lỗi ${KEY} xảy ra`, KEY)).toBe("lỗi *** xảy ra")
    expect(redact("abc abc", "abc")).toBe("abc abc")
  })

  test("clip gộp khoảng trắng và cắt đoạn dài", () => {
    expect(clip("a  \n b")).toBe("a b")
    expect(clip("x".repeat(400)).length).toBe(301)
  })

  test("detailOf đọc {message}, {error: chuỗi}, {error: {message}} (Google) hoặc văn bản thô", () => {
    expect(detailOf(JSON.stringify({ message: "m" }))).toBe("m")
    expect(detailOf(JSON.stringify({ error: "e" }))).toBe("e")
    expect(detailOf(JSON.stringify({ error: { code: 400, message: "g" } }))).toBe("g")
    expect(detailOf("không phải JSON")).toBe("không phải JSON")
  })

  test("sniffMime nhận ra PNG / JPEG / WebP / GIF / MP4 / QuickTime / WebM, lạ thì undefined", () => {
    expect(sniffMime(PNG)).toBe("image/png")
    expect(sniffMime(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg")
    expect(sniffMime(ascii("RIFF\0\0\0\0WEBP"))).toBe("image/webp")
    expect(sniffMime(ascii("GIF89a"))).toBe("image/gif")
    expect(sniffMime(MP4)).toBe("video/mp4")
    expect(sniffMime(Uint8Array.from([0, 0, 0, 20, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74]))).toBe("video/quicktime")
    expect(sniffMime(Uint8Array.from([0x1a, 0x45, 0xdf, 0xa3]))).toBe("video/webm")
    expect(sniffMime(Uint8Array.from([1, 2, 3, 4]))).toBeUndefined()
  })

  test("bytesToDataUrl mã hóa đúng và không tràn ngăn xếp với file lớn", () => {
    expect(bytesToDataUrl(Uint8Array.from([104, 105]), "text/plain")).toBe("data:text/plain;base64,aGk=")
    expect(bytesToDataUrl(new Uint8Array(1_000_000), "video/mp4").length).toBeGreaterThan(1_000_000)
  })
})

describe("httpError", () => {
  test("401/403 → khóa bị từ chối, nêu tên hãng, không có chữ khóa", () => {
    const error = httpError("kling", 401, JSON.stringify({ message: `Invalid ${KEY}` }), KEY)
    expect(error.message).toContain("Kling AI")
    expect(error.message).toContain("401")
    expect(error.message).not.toContain(KEY)
    expect(error.transient).toBe(false)
  })

  test("429 và 5xx là lỗi tạm thời; 400 hiện lý do đã che khóa", () => {
    expect(httpError("gemini", 429, "{}", KEY).transient).toBe(true)
    expect(httpError("gemini", 503, "down", KEY).transient).toBe(true)
    const bad = httpError("gemini", 400, JSON.stringify({ error: { message: `bad ${KEY}` } }), KEY)
    expect(bad.transient).toBe(false)
    expect(bad.message).toContain("bad ***")
    expect(bad.message).not.toContain(KEY)
  })
})

describe("download", () => {
  test("tải URL kết quả: không kèm khóa, không cookie, không referrer; nhận đúng loại dù CDN khai octet-stream", async () => {
    const { deps, calls } = depsReplying(new Response(MP4, { headers: { "Content-Type": "binary/octet-stream" } }))
    const url = await download(deps, "kling", "https://cdn.example.com/out.mp4?sig=abc", "video", KEY)
    expect(url.startsWith("data:video/mp4;base64,")).toBe(true)
    expect(calls[0]?.url).toBe("https://cdn.example.com/out.mp4?sig=abc")
    expect(calls[0]?.init?.headers).toBeUndefined()
    expect(calls[0]?.init?.credentials).toBe("omit")
    expect(calls[0]?.init?.referrerPolicy).toBe("no-referrer")
    expect(JSON.stringify(calls[0]?.init ?? {})).not.toContain(KEY)
  })

  test("CDN khai đúng MIME thì dùng MIME đó", async () => {
    const { deps } = depsReplying(new Response(PNG, { headers: { "Content-Type": "image/png; charset=binary" } }))
    expect((await download(deps, "kling", "https://cdn.example.com/x", "image", KEY)).startsWith("data:image/png;base64,")).toBe(true)
  })

  test("sai loại (ảnh cho node video, hoặc HTML) → lỗi, không trả data URL", async () => {
    for (const bytes of [PNG, Uint8Array.from([60, 104, 116, 109, 108, 62])]) {
      const { deps } = depsReplying(new Response(bytes, { headers: { "Content-Type": "text/html" } }))
      await expect(download(deps, "kling", "https://cdn.example.com/x", "video", KEY)).rejects.toThrow(t("engine.badResult"))
    }
  })

  test("HTTP lỗi → báo máy chủ và mã; không tới được máy chủ → báo tên miền và gợi ý cấp quyền, đã che khóa", async () => {
    const http = depsReplying(new Response("nope", { status: 403 }))
    const httpMessage = await download(http.deps, "kling", "https://cdn.example.com/x", "video", KEY).catch((e: Error) => e.message)
    expect(httpMessage).toContain("cdn.example.com")
    expect(httpMessage).toContain("403")

    const net = depsReplying(new TypeError(`Failed to fetch ${KEY}`))
    const netError = await download(net.deps, "kling", "https://cdn.example.com/x", "video", KEY).catch((e: unknown) => e)
    expect(netError).toBeInstanceOf(GenError)
    expect((netError as Error).message).toContain("cdn.example.com")
    expect((netError as Error).message).not.toContain(KEY)
  })

  test("kết quả quá lớn (theo content-length) bị từ chối trước khi đọc", async () => {
    const { deps } = depsReplying(
      new Response(MP4, { headers: { "Content-Type": "video/mp4", "Content-Length": String(MAX_RESULT_BYTES + 1) } })
    )
    await expect(download(deps, "kling", "https://cdn.example.com/x", "video", KEY)).rejects.toThrow(t("gen.tooLarge"))
  })
})

describe("dừng (AbortSignal)", () => {
  test("throwIfCancelled: chỉ ném khi tín hiệu đã báo dừng; không có tín hiệu thì không làm gì", () => {
    expect(() => throwIfCancelled(undefined)).not.toThrow()
    expect(() => throwIfCancelled(new AbortController().signal)).not.toThrow()
    const stopped = new AbortController()
    stopped.abort()
    expect(() => throwIfCancelled(stopped.signal)).toThrow(CancelledError)
    expect(isCancelled(new CancelledError())).toBe(true)
    expect(isCancelled(new GenError("x"))).toBe(false)
  })

  test("withSignal: không có tín hiệu thì không đặt khóa signal (exactOptionalPropertyTypes), có thì đặt", () => {
    expect("signal" in withSignal({ method: "GET" }, undefined)).toBe(false)
    const controller = new AbortController()
    expect(withSignal({ method: "GET" }, controller.signal).signal).toBe(controller.signal)
  })

  test("sleep: bấm dừng thì đánh thức NGAY (không chờ hết giờ) và ném CancelledError; đã dừng sẵn thì ném luôn", async () => {
    const controller = new AbortController()
    const started = Date.now()
    const waiting = defaultDeps.sleep(60_000, controller.signal)
    controller.abort()
    await expect(waiting).rejects.toBeInstanceOf(CancelledError)
    expect(Date.now() - started).toBeLessThan(1000)
    await expect(defaultDeps.sleep(60_000, controller.signal)).rejects.toBeInstanceOf(CancelledError)
  })

  test("sleep: không dừng thì chờ đủ rồi trả về như cũ", async () => {
    await expect(defaultDeps.sleep(5, new AbortController().signal)).resolves.toBeUndefined()
    await expect(defaultDeps.sleep(5)).resolves.toBeUndefined()
  })

  test("send: fetch bị ngắt vì bấm dừng → CancelledError, KHÔNG phải lỗi mạng", async () => {
    const controller = new AbortController()
    const deps: GenDeps = {
      fetch: () => {
        controller.abort()
        return Promise.reject(new DOMException("The operation was aborted.", "AbortError"))
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
    }
    await expect(send(deps, "kling", "https://x.test/a", { signal: controller.signal }, KEY)).rejects.toBeInstanceOf(CancelledError)
    // Không bấm dừng mà fetch hỏng thì vẫn là lỗi mạng như trước.
    const broken: GenDeps = { ...deps, fetch: () => Promise.reject(new TypeError("Failed to fetch")) }
    await expect(send(broken, "kling", "https://x.test/a", {}, KEY)).rejects.toBeInstanceOf(GenError)
  })

  test("download: truyền signal cho fetch; bị ngắt vì bấm dừng → CancelledError", async () => {
    const controller = new AbortController()
    const seen: (AbortSignal | null | undefined)[] = []
    const deps: GenDeps = {
      fetch: (_url, init) => {
        seen.push(init?.signal)
        controller.abort()
        return Promise.reject(new DOMException("aborted", "AbortError"))
      },
      sleep: () => Promise.resolve(),
      now: () => 0,
    }
    await expect(download(deps, "kling", "https://cdn.example.com/out", "video", KEY, controller.signal)).rejects.toBeInstanceOf(CancelledError)
    expect(seen[0]).toBe(controller.signal)
  })
})
