import { describe, expect, test } from "bun:test"
import { HostAccessError, ensureHostAccess, originPattern, originPatterns, type PermissionsApi } from "./host-access"

function fakeApi(opts: { has?: boolean; grant?: boolean; throwOnContains?: boolean; throwOnRequest?: boolean }) {
  const calls: string[] = []
  const api: PermissionsApi = {
    contains: async (query) => {
      calls.push(`contains:${query.origins.join(",")}`)
      if (opts.throwOnContains) throw new Error("bad pattern")
      return opts.has ?? false
    },
    request: async (query) => {
      calls.push(`request:${query.origins.join(",")}`)
      if (opts.throwOnRequest) throw new Error("This function must be called during a user gesture")
      return opts.grant ?? false
    },
  }
  return { api, calls }
}

describe("originPattern(s)", () => {
  test("mẫu quyền theo tên miền (có cổng nếu URL có), bỏ đường dẫn / query; URL hỏng hoặc không phải http(s) thì null", () => {
    expect(originPattern("https://cdn.example.com/clips/a.mp4?X-Amz-Signature=BIMAT")).toBe("https://cdn.example.com/*")
    expect(originPattern("http://localhost:8080/a.mp4")).toBe("http://localhost:8080/*")
    expect(originPattern("ftp://example.com/a.mp4")).toBeNull()
    expect(originPattern("khong-phai-url")).toBeNull()
  })

  test("danh sách: bỏ trùng, giữ thứ tự, bỏ URL không dùng được", () => {
    expect(
      originPatterns(["https://a.example.com/1.mp4", "https://b.example.com/2.mp4", "https://a.example.com/3.mp4", "x"])
    ).toEqual(["https://a.example.com/*", "https://b.example.com/*"])
  })
})

describe("ensureHostAccess", () => {
  test("đã có quyền: không xin lại", async () => {
    const { api, calls } = fakeApi({ has: true })
    await ensureHostAccess(["https://cdn.example.com/a.mp4"], api)
    expect(calls).toEqual(["contains:https://cdn.example.com/*"])
  })

  test("chưa có: xin MỘT lần cho mọi tên miền còn thiếu; được cấp thì xong", async () => {
    const { api, calls } = fakeApi({ has: false, grant: true })
    await ensureHostAccess(["https://a.example.com/1.mp4", "https://b.example.com/2.mp4"], api)
    expect(calls).toEqual([
      "contains:https://a.example.com/*,https://b.example.com/*",
      "request:https://a.example.com/*,https://b.example.com/*",
    ])
  })

  test("bị từ chối → HostAccessError nêu tên miền (không có đường dẫn / chữ ký)", async () => {
    const { api } = fakeApi({ has: false, grant: false })
    let caught: unknown
    try {
      await ensureHostAccess(["https://cdn.example.com:8443/a.mp4?sig=BIMAT"], api)
    } catch (error) {
      caught = error
    }
    expect(caught).toBeInstanceOf(HostAccessError)
    expect((caught as HostAccessError).hosts).toEqual(["cdn.example.com:8443"])
    expect((caught as Error).message).not.toContain("BIMAT")
  })

  test("không xin được (ngoài thao tác của người dùng) cũng là HostAccessError; kiểm tra quyền lỗi thì vẫn thử xin", async () => {
    await expect(ensureHostAccess(["https://cdn.example.com/a.mp4"], fakeApi({ throwOnRequest: true }).api)).rejects.toBeInstanceOf(HostAccessError)
    const { api, calls } = fakeApi({ throwOnContains: true, grant: true })
    await ensureHostAccess(["https://cdn.example.com/a.mp4"], api)
    expect(calls[1]).toBe("request:https://cdn.example.com/*")
  })

  test("không có URL nào cần quyền, hoặc không có API quyền (ngoài extension): bỏ qua, không lỗi", async () => {
    const { api, calls } = fakeApi({})
    await ensureHostAccess([], api)
    await ensureHostAccess(["khong-phai-url"], api)
    expect(calls).toEqual([])
    await ensureHostAccess(["https://cdn.example.com/a.mp4"], undefined)
  })
})
