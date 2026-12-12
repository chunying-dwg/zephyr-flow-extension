import { describe, expect, test } from "bun:test"
import { HostAccessError } from "./host-access"
import {
  ImageUrlError,
  MAX_IMAGE_DOWNLOAD_BYTES,
  describeImageUrlError,
  imageNameFromUrl,
  imageTypeVerdict,
  loadImageFromUrl,
  parseImageUrl,
  type ImageUrlDeps,
} from "./image-url"
import { RefClipError } from "./ref-clips"

const URL_OK = "https://cdn.example.test/folder/my%20photo.jpg?X-Amz-Signature=SECRET"

function deps(over: Partial<ImageUrlDeps> = {}): ImageUrlDeps & { calls: string[] } {
  const calls: string[] = []
  return {
    calls,
    ensureAccess: async () => void calls.push("access"),
    download: async () => {
      calls.push("download")
      return { blob: new Blob(["x"], { type: "image/jpeg" }), type: "image/jpeg" }
    },
    toMedia: async () => {
      calls.push("toMedia")
      return { dataUrl: "data:image/webp;base64,AAAA", kind: "image" }
    },
    ...over,
  }
}

async function reasonOf(promise: Promise<unknown>): Promise<ImageUrlError> {
  try {
    await promise
  } catch (error) {
    if (error instanceof ImageUrlError) return error
    throw error
  }
  throw new Error("expected ImageUrlError")
}

describe("parseImageUrl", () => {
  test("cùng luật với URL video: chỉ http / https, không user:pass@, có giới hạn độ dài", () => {
    expect(parseImageUrl("  https://a.test/x.png ")).toEqual({ ok: true, url: "https://a.test/x.png" })
    expect(parseImageUrl("")).toEqual({ ok: false, reason: "empty" })
    expect(parseImageUrl("ftp://a.test/x.png")).toEqual({ ok: false, reason: "scheme" })
    expect(parseImageUrl("https://u:p@a.test/x.png")).toEqual({ ok: false, reason: "credentials" })
    expect(parseImageUrl("không phải url")).toEqual({ ok: false, reason: "invalid" })
  })
})

describe("imageNameFromUrl", () => {
  test("đoạn cuối của đường dẫn, bỏ query và giải mã %", () => {
    expect(imageNameFromUrl(URL_OK)).toBe("my photo.jpg")
  })
  test("không có đường dẫn thì dùng tên miền; dãy % hỏng giữ nguyên; tên quá dài bị cắt", () => {
    expect(imageNameFromUrl("https://cdn.example.test/")).toBe("cdn.example.test")
    expect(imageNameFromUrl("https://a.test/%E0%A4%A.png")).toBe("%E0%A4%A.png")
    expect(imageNameFromUrl(`https://a.test/${"a".repeat(200)}.png`).length).toBe(80)
    expect(imageNameFromUrl("not a url")).toBe("image")
  })
})

describe("imageTypeVerdict", () => {
  test("image/* là ảnh; không khai hoặc kiểu chung chung thì để trình duyệt thử giải mã; còn lại không phải ảnh", () => {
    expect(imageTypeVerdict("image/png")).toBe("image")
    expect(imageTypeVerdict("IMAGE/WebP; charset=binary")).toBe("image")
    expect(imageTypeVerdict("")).toBe("unknown")
    expect(imageTypeVerdict("application/octet-stream")).toBe("unknown")
    expect(imageTypeVerdict("binary/octet-stream")).toBe("unknown")
    expect(imageTypeVerdict("text/html; charset=utf-8")).toBe("other")
    expect(imageTypeVerdict("application/json")).toBe("other")
  })
})

describe("loadImageFromUrl", () => {
  test("xin quyền → tải → mã hóa; trả data URL và tên ảnh (không mang query)", async () => {
    const d = deps()
    const loaded = await loadImageFromUrl(URL_OK, d)
    expect(loaded).toEqual({ dataUrl: "data:image/webp;base64,AAAA", name: "my photo.jpg" })
    expect(d.calls).toEqual(["access", "download", "toMedia"])
  })

  test("tải với mức tối đa 25MB", async () => {
    let seen = 0
    await loadImageFromUrl(URL_OK, deps({ download: async (_u, max) => ((seen = max), { blob: new Blob(["x"]), type: "image/png" }) }))
    expect(seen).toBe(MAX_IMAGE_DOWNLOAD_BYTES)
    expect(MAX_IMAGE_DOWNLOAD_BYTES).toBe(25 * 1024 * 1024)
  })

  test("không được cấp quyền: báo denied kèm tên miền, KHÔNG tải", async () => {
    const d = deps({ ensureAccess: async () => { throw new HostAccessError(["cdn.example.test"]) } })
    const error = await reasonOf(loadImageFromUrl(URL_OK, d))
    expect(error.reason).toBe("denied")
    expect(error.detail.host).toBe("cdn.example.test")
    expect(d.calls).toEqual([])
  })

  test("lỗi tải: status / timeout / big / network được đổi thành mã riêng; không mang URL", async () => {
    const failWith = (e: RefClipError) => deps({ download: async () => { throw e } })
    const status = await reasonOf(loadImageFromUrl(URL_OK, failWith(new RefClipError("status", { status: 403 }))))
    expect([status.reason, status.detail.status, status.detail.host]).toEqual(["status", 403, "cdn.example.test"])
    expect((await reasonOf(loadImageFromUrl(URL_OK, failWith(new RefClipError("timeout"))))).reason).toBe("timeout")
    expect((await reasonOf(loadImageFromUrl(URL_OK, failWith(new RefClipError("big", { bytes: 99 }))))).reason).toBe("big")
    expect((await reasonOf(loadImageFromUrl(URL_OK, failWith(new RefClipError("network"))))).reason).toBe("network")
    for (const e of [status]) expect(JSON.stringify(e.detail)).not.toContain("SECRET")
  })

  test("máy chủ trả trang web / JSON (không phải ảnh): báo notImage, không giải mã", async () => {
    const d = deps({ download: async () => ({ blob: new Blob(["<html>"]), type: "text/html; charset=utf-8" }) })
    const error = await reasonOf(loadImageFromUrl(URL_OK, d))
    expect(error.reason).toBe("notImage")
    expect(error.detail.video).toBe(false)
    expect(d.calls).toEqual(["access"])
  })

  test("máy chủ trả video/*: vẫn là notImage nhưng đánh dấu `video` để người dán chuyển sang lưu URL video", async () => {
    const d = deps({ download: async () => ({ blob: new Blob(["x"]), type: "Video/MP4" }) })
    const error = await reasonOf(loadImageFromUrl(URL_OK, d))
    expect([error.reason, error.detail.video]).toEqual(["notImage", true])
  })

  test("không khai kiểu (octet-stream): vẫn thử giải mã; giải mã được thì dùng", async () => {
    const d = deps({ download: async () => ({ blob: new Blob(["x"]), type: "application/octet-stream" }) })
    expect((await loadImageFromUrl(URL_OK, d)).name).toBe("my photo.jpg")
    expect(d.calls).toEqual(["access", "toMedia"])
  })

  test("giải mã hỏng: báo decode (không lộ nội dung lỗi gốc)", async () => {
    const d = deps({ toMedia: async () => { throw new Error(`createImageBitmap failed for ${URL_OK}`) } })
    const error = await reasonOf(loadImageFromUrl(URL_OK, d))
    expect(error.reason).toBe("decode")
    expect(error.message).not.toContain("SECRET")
  })

  test("kết quả không phải ảnh (kind video) cũng bị từ chối", async () => {
    const d = deps({ toMedia: async () => ({ dataUrl: "data:video/mp4;base64,AA", kind: "video" }) })
    expect((await reasonOf(loadImageFromUrl(URL_OK, d))).reason).toBe("decode")
  })
})

describe("describeImageUrlError", () => {
  test("câu báo lỗi nêu tên miền / mã lỗi / dung lượng, không bao giờ nêu cả URL", () => {
    const msg = describeImageUrlError(new ImageUrlError("status", { status: 404, host: "cdn.example.test" }))
    expect(msg).toContain("cdn.example.test")
    expect(msg).toContain("404")
    expect(describeImageUrlError(new ImageUrlError("big"))).toContain("25")
    expect(describeImageUrlError(new ImageUrlError("denied", { host: "cdn.example.test" }))).toContain("cdn.example.test")
    expect(describeImageUrlError(new Error(`boom ${URL_OK}`))).not.toContain("SECRET")
  })
})
