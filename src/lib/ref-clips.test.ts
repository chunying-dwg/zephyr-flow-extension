import { afterEach, describe, expect, test } from "bun:test"
import { CancelledError } from "./gen-client"
import { RefClipError, browserClipDeps, clipLabel, clipMime, clipProblem, describeClips, prepareRefClip, type ClipDeps } from "./ref-clips"

const LIMITS = { maxSeconds: 3, maxBytes: 15 * 1024 * 1024 }
const BYTES = new Uint8Array([1, 2, 3, 4, 5, 6])
const BASE64 = "AQIDBAUG"

/** Bản giả của mạng / <video> / FileReader: không cần trình duyệt. */
function fakeDeps(patch: Partial<ClipDeps> & { seconds?: number; type?: string } = {}): ClipDeps & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    download:
      patch.download ??
      (async (url) => {
        calls.push(`download:${url}`)
        return { blob: new Blob([BYTES], { type: patch.type ?? "video/mp4" }), type: patch.type ?? "video/mp4" }
      }),
    duration:
      patch.duration ??
      (async () => {
        calls.push("duration")
        return patch.seconds ?? 2
      }),
    toBase64:
      patch.toBase64 ??
      (async () => {
        calls.push("toBase64")
        return BASE64
      }),
  }
}

async function failure(promise: Promise<unknown>): Promise<RefClipError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof RefClipError) return error
    throw error
  }
  throw new Error("expected RefClipError")
}

describe("clipMime", () => {
  test("đổi sang tên MIME của Gemini API (video/quicktime → video/mov, x-ms-wmv → wmv, x-msvideo → avi)", () => {
    expect(clipMime("video/mp4")).toBe("video/mp4")
    expect(clipMime("video/quicktime")).toBe("video/mov")
    expect(clipMime("video/x-ms-wmv")).toBe("video/wmv")
    expect(clipMime("video/x-msvideo")).toBe("video/avi")
    expect(clipMime("video/webm")).toBe("video/webm")
    expect(clipMime("VIDEO/MP4; codecs=avc1")).toBe("video/mp4")
  })

  test("máy chủ khai kiểu chung chung thì dựa vào đuôi đường dẫn; không có đuôi hợp lệ thì null", () => {
    expect(clipMime("application/octet-stream", "/clips/a.MP4")).toBe("video/mp4")
    expect(clipMime("", "/a.mov")).toBe("video/mov")
    expect(clipMime("binary/octet-stream", "/a.webm")).toBe("video/webm")
    expect(clipMime("application/octet-stream", "/a")).toBeNull()
    expect(clipMime("application/octet-stream", "/a.txt")).toBeNull()
  })

  test("kiểu cụ thể nhưng không phải video được nhận thì null (đuôi file không cứu được)", () => {
    expect(clipMime("text/html", "/a.mp4")).toBeNull()
    expect(clipMime("video/x-matroska", "/a.mkv")).toBeNull()
    expect(clipMime("image/png")).toBeNull()
  })
})

describe("clipProblem", () => {
  test("chặt: đúng mức tối đa thì được, hơn dù một chút cũng bị chặn; dung lượng được xét trước", () => {
    expect(clipProblem(3, 100, LIMITS)).toBeNull()
    expect(clipProblem(3.001, 100, LIMITS)).toBe("long")
    expect(clipProblem(1, LIMITS.maxBytes, LIMITS)).toBeNull()
    expect(clipProblem(1, LIMITS.maxBytes + 1, LIMITS)).toBe("big")
    expect(clipProblem(9, LIMITS.maxBytes + 1, LIMITS)).toBe("big")
  })
})

describe("prepareRefClip", () => {
  test("URL: tải về, nhận dạng định dạng, đo thời lượng, mã hóa base64; trả đủ thông tin", async () => {
    const deps = fakeDeps({ seconds: 2.4 })
    const clip = await prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4?sig=X" }, LIMITS, deps)
    expect(clip).toEqual({ base64: BASE64, mime: "video/mp4", seconds: 2.4, bytes: BYTES.byteLength })
    expect(deps.calls).toEqual(["download:https://cdn.example.com/a.mp4?sig=X", "duration", "toBase64"])
  })

  test("URL trả kiểu chung chung: nhận dạng theo đuôi đường dẫn (không tính query)", async () => {
    const deps = fakeDeps({ type: "application/octet-stream" })
    const clip = await prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mov?x=1" }, LIMITS, deps)
    expect(clip.mime).toBe("video/mov")
  })

  test("URL trả HTML / định dạng không nhận → lỗi type kèm kiểu đã thấy, chưa đo thời lượng", async () => {
    const deps = fakeDeps({ type: "text/html; charset=utf-8" })
    const error = await failure(prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, LIMITS, deps))
    expect(error.reason).toBe("type")
    expect(error.detail.type).toBe("text/html")
    expect(deps.calls).not.toContain("duration")
  })

  test("video dài hơn mức tối đa → lỗi long kèm thời lượng đo được, chưa mã hóa base64", async () => {
    const deps = fakeDeps({ seconds: 4.2 })
    const error = await failure(prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, LIMITS, deps))
    expect(error.reason).toBe("long")
    expect(error.detail.seconds).toBe(4.2)
    expect(deps.calls).not.toContain("toBase64")
  })

  test("đúng 3 giây thì dùng được", async () => {
    const clip = await prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, LIMITS, fakeDeps({ seconds: 3 }))
    expect(clip.seconds).toBe(3)
  })

  test("không đọc được thời lượng (lỗi, 0, vô hạn, NaN) → lỗi decode", async () => {
    const failing = fakeDeps({
      duration: async () => {
        throw new Error("decode")
      },
    })
    expect((await failure(prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, LIMITS, failing))).reason).toBe("decode")
    for (const seconds of [0, Number.POSITIVE_INFINITY, Number.NaN]) {
      const error = await failure(prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, LIMITS, fakeDeps({ seconds })))
      expect(error.reason).toBe("decode")
    }
  })

  test("lỗi từ bước tải (mã HTTP, mạng, quá hạn, quá nặng) đi thẳng ra, không bị nuốt", async () => {
    for (const reason of ["status", "network", "timeout", "big"] as const) {
      const deps = fakeDeps({
        download: async () => {
          throw new RefClipError(reason, { status: 404 })
        },
      })
      const error = await failure(prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, LIMITS, deps))
      expect(error.reason).toBe(reason)
    }
  })

  test("tải về nặng hơn mức cho phép → lỗi big", async () => {
    const deps = fakeDeps({
      download: async () => ({ blob: new Blob([BYTES]), type: "video/mp4" }),
    })
    const error = await failure(prepareRefClip({ kind: "url", url: "https://cdn.example.com/a.mp4" }, { ...LIMITS, maxBytes: 3 }, deps))
    expect(error.reason).toBe("big")
    expect(error.detail.bytes).toBe(BYTES.byteLength)
  })

  test("file trong dự án (data URL): không tải mạng, dùng lại base64 có sẵn, định dạng từ data URL", async () => {
    const deps = fakeDeps({ seconds: 1 })
    const clip = await prepareRefClip({ kind: "data", dataUrl: `data:video/quicktime;base64,${BASE64}` }, LIMITS, deps)
    expect(clip).toEqual({ base64: BASE64, mime: "video/mov", seconds: 1, bytes: BYTES.byteLength })
    expect(deps.calls).toEqual(["duration"])
  })

  test("file trong dự án: quá nặng thì chặn trước khi giải mã; không phải data URL / định dạng lạ → decode / type", async () => {
    const tooBig = await failure(prepareRefClip({ kind: "data", dataUrl: `data:video/mp4;base64,${BASE64}` }, { ...LIMITS, maxBytes: 2 }, fakeDeps()))
    expect(tooBig.reason).toBe("big")
    const notData = await failure(prepareRefClip({ kind: "data", dataUrl: "khong-phai-data-url" }, LIMITS, fakeDeps()))
    expect(notData.reason).toBe("decode")
    const odd = await failure(prepareRefClip({ kind: "data", dataUrl: `data:video/x-matroska;base64,${BASE64}` }, LIMITS, fakeDeps()))
    expect(odd.reason).toBe("type")
  })
})

describe("nhãn và mô tả", () => {
  test("clipLabel: URL → host/đường dẫn (không query / chữ ký), file → tên file, không có gì → dự phòng", () => {
    expect(clipLabel({ url: "https://cdn.example.com/clips/a.mp4?X-Amz-Signature=BIMAT", name: "" }, "kết quả")).toBe("cdn.example.com/clips/a.mp4")
    expect(clipLabel({ name: "v.mp4" }, "kết quả")).toBe("v.mp4")
    expect(clipLabel({ name: "" }, "kết quả")).toBe("kết quả")
  })

  test("describeClips: số thứ tự theo thứ tự nối, thời lượng và dung lượng (dưới 1MB ghi KB); không có dữ liệu video", () => {
    const text = describeClips(
      [
        { label: "cdn.example.com/a.mp4", seconds: 2.44, bytes: 1.5 * 1024 * 1024 },
        { label: "v.mp4", seconds: 1, bytes: 512 * 1024 },
      ],
      (s) => `${s.toFixed(1)} giây`
    )
    expect(text).toBe("1 (cdn.example.com/a.mp4 · 2.4 giây · 1.5MB), 2 (v.mp4 · 1.0 giây · 512KB)")
  })
})

describe("dừng (AbortSignal) khi chuẩn bị video tham chiếu", () => {
  const realFetch = globalThis.fetch
  afterEach(() => {
    globalThis.fetch = realFetch
  })
  const URL_SOURCE = { kind: "url" as const, url: "https://cdn.example.com/a.mp4" }

  test("prepareRefClip truyền tín hiệu dừng cho bước tải", async () => {
    const controller = new AbortController()
    const seen: (AbortSignal | undefined)[] = []
    const deps = fakeDeps({
      download: async (_url, _max, signal) => {
        seen.push(signal)
        return { blob: new Blob([BYTES]), type: "video/mp4" }
      },
    })
    await prepareRefClip(URL_SOURCE, LIMITS, deps, controller.signal)
    expect(seen[0]).toBe(controller.signal)
  })

  test("bấm Dừng lúc đang chờ máy chủ trả lời: CancelledError (không phải lỗi mạng / quá hạn)", async () => {
    const controller = new AbortController()
    globalThis.fetch = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")))
      })) as typeof fetch
    const pending = browserClipDeps.download("https://cdn.example.com/a.mp4", LIMITS.maxBytes, controller.signal)
    controller.abort()
    await expect(pending).rejects.toBeInstanceOf(CancelledError)
  })

  test("bấm Dừng lúc đang đọc dở nội dung video: CancelledError", async () => {
    const controller = new AbortController()
    globalThis.fetch = ((_url: string, init?: RequestInit) =>
      Promise.resolve(
        new Response(
          new ReadableStream<Uint8Array>({
            start(stream) {
              init?.signal?.addEventListener("abort", () => stream.error(new Error("aborted")))
            },
          }),
          { headers: { "content-type": "video/mp4" } }
        )
      )) as typeof fetch
    const pending = browserClipDeps.download("https://cdn.example.com/a.mp4", LIMITS.maxBytes, controller.signal)
    await new Promise((resolve) => setTimeout(resolve, 0))
    controller.abort()
    await expect(pending).rejects.toBeInstanceOf(CancelledError)
  })

  test("đã dừng sẵn trước khi tải: CancelledError", async () => {
    const controller = new AbortController()
    controller.abort()
    globalThis.fetch = ((_url: string, init?: RequestInit) =>
      init?.signal?.aborted ? Promise.reject(new DOMException("aborted", "AbortError")) : Promise.resolve(new Response("x"))) as typeof fetch
    await expect(browserClipDeps.download("https://cdn.example.com/a.mp4", LIMITS.maxBytes, controller.signal)).rejects.toBeInstanceOf(CancelledError)
  })

  test("không bấm Dừng mà mạng hỏng thì vẫn là lỗi mạng như cũ", async () => {
    globalThis.fetch = (() => Promise.reject(new TypeError("Failed to fetch"))) as typeof fetch
    const error = await failure(browserClipDeps.download("https://cdn.example.com/a.mp4", LIMITS.maxBytes, new AbortController().signal))
    expect(error.reason).toBe("network")
  })
})
