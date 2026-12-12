import { describe, expect, test } from "bun:test"
import type { RefItem } from "../graph/run-plan"
import {
  MAX_VIDEO_URL_LENGTH,
  describeRefVideos,
  hasKlingVideoExtension,
  parseRefVideoUrl,
  refVideoId,
  videoUrlLabel,
} from "./ref-videos"

describe("parseRefVideoUrl", () => {
  test("https / http hợp lệ: trả URL đã chuẩn hóa, giữ nguyên query (chữ ký)", () => {
    const signed = "https://cdn.example.com/a.mp4?X-Amz-Signature=abc&X-Amz-Expires=300"
    expect(parseRefVideoUrl(`  ${signed}  `)).toEqual({ ok: true, url: signed })
    expect(parseRefVideoUrl("http://example.com/v.mov")).toEqual({ ok: true, url: "http://example.com/v.mov" })
  })

  test("rỗng / toàn khoảng trắng → empty", () => {
    expect(parseRefVideoUrl("")).toEqual({ ok: false, reason: "empty" })
    expect(parseRefVideoUrl("   ")).toEqual({ ok: false, reason: "empty" })
  })

  test("không phải URL (thiếu scheme, chữ thường) → invalid", () => {
    expect(parseRefVideoUrl("example.com/a.mp4")).toEqual({ ok: false, reason: "invalid" })
    expect(parseRefVideoUrl("không phải link")).toEqual({ ok: false, reason: "invalid" })
  })

  test("scheme khác http/https (file, javascript, data, ftp) → scheme", () => {
    for (const url of ["file:///tmp/a.mp4", "javascript:alert(1)", "data:video/mp4;base64,AAAA", "ftp://example.com/a.mp4"]) {
      expect(parseRefVideoUrl(url), url).toEqual({ ok: false, reason: "scheme" })
    }
  })

  test("có user:pass@ → credentials (không nhận thông tin đăng nhập nhúng trong URL)", () => {
    expect(parseRefVideoUrl("https://user:secret@example.com/a.mp4")).toEqual({ ok: false, reason: "credentials" })
    expect(parseRefVideoUrl("https://user@example.com/a.mp4")).toEqual({ ok: false, reason: "credentials" })
  })

  test("dài quá giới hạn → long", () => {
    const url = `https://example.com/${"a".repeat(MAX_VIDEO_URL_LENGTH)}.mp4`
    expect(parseRefVideoUrl(url)).toEqual({ ok: false, reason: "long" })
  })
})

describe("videoUrlLabel", () => {
  test("host + đường dẫn, bỏ query và fragment (có thể mang chữ ký)", () => {
    expect(videoUrlLabel("https://cdn.example.com/clips/a.mp4?sig=SECRET#t=3")).toBe("cdn.example.com/clips/a.mp4")
    expect(videoUrlLabel("https://example.com:8080/")).toBe("example.com:8080")
  })

  test("dài quá thì cắt giữa, vẫn giữ đầu (host) và đuôi (tên file)", () => {
    const label = videoUrlLabel(`https://cdn.example.com/${"folder/".repeat(20)}final-cut.mp4`)
    expect(label.length).toBeLessThanOrEqual(64)
    expect(label.startsWith("cdn.example.com/")).toBe(true)
    expect(label.endsWith("final-cut.mp4")).toBe(true)
    expect(label).toContain("…")
  })

  test("URL hỏng → chuỗi rỗng", () => {
    expect(videoUrlLabel("không phải url")).toBe("")
  })
})

describe("hasKlingVideoExtension", () => {
  test(".mp4 / .mov (không phân biệt hoa thường, bỏ qua query) → true", () => {
    expect(hasKlingVideoExtension("https://x.com/a.mp4")).toBe(true)
    expect(hasKlingVideoExtension("https://x.com/a.MOV?sig=1")).toBe(true)
  })

  test("đuôi khác hoặc không có đuôi → false (chỉ là gợi ý)", () => {
    expect(hasKlingVideoExtension("https://x.com/a.webm")).toBe(false)
    expect(hasKlingVideoExtension("https://x.com/watch?v=1.mp4")).toBe(false)
    expect(hasKlingVideoExtension("không phải url")).toBe(false)
  })
})

describe("refVideoId / describeRefVideos", () => {
  test("đặt tên video_n từ 1", () => {
    expect(refVideoId(1)).toBe("video_1")
    expect(refVideoId(5)).toBe("video_5")
  })

  test("liệt kê @video_n kèm nhãn; thiếu tên thì lấy nhãn từ URL; không lộ query", () => {
    const items: RefItem[] = [
      { node: "n1", assetId: null, url: "https://a.com/x.mp4?sig=S1", kind: "video", name: "a.com/x.mp4" },
      { node: "n2", assetId: null, url: "https://b.com/y.mov?sig=S2", kind: "video", name: "" },
    ]
    const text = describeRefVideos(items)
    expect(text).toBe("@video_1 (a.com/x.mp4), @video_2 (b.com/y.mov)")
    expect(text).not.toContain("S1")
    expect(text).not.toContain("S2")
  })
})
