import { afterEach, describe, expect, test } from "bun:test"
import { DEFAULT_GEN_CONFIG, buildGenRequest, describeGenRequest, type GenConfig } from "../lib/gen-models"
import { klingGenerate } from "../lib/kling"
import { geminiGenerate } from "../lib/gemini"
import type { GenDeps } from "../lib/gen-client"
import { en } from "./en"
import { useLang } from "./index"

// Thông báo lỗi / ghi chú cho người dùng phải theo ngôn ngữ đang chọn (Việt / Anh), kể cả những câu dựng lúc chạy
// (lỗi Kling / Gemini, ghi chú điều chỉnh thời lượng / chất lượng). Phần `detail` do máy chủ trả về thì giữ nguyên.

afterEach(() => useLang.getState().setLang("vi"))

const VIETNAMESE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i
const KEY = "key_SECRET_0123456789"

describe("từ điển tiếng Anh", () => {
  test("không câu nào lẫn chữ tiếng Việt (trừ tên ngôn ngữ ở nút đổi ngôn ngữ)", () => {
    const leaked = Object.entries(en).filter(([key, value]) => key !== "file.language" && VIETNAMESE.test(value))
    expect(leaked).toEqual([])
  })
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

function fakeDeps(replies: (Response | Error)[]): GenDeps {
  const queue = [...replies]
  let clock = 0
  return {
    fetch: () => {
      const next = queue.shift()
      if (next === undefined) return Promise.reject(new Error("no more replies"))
      return next instanceof Error ? Promise.reject(next) : Promise.resolve(next)
    },
    sleep: (ms) => {
      clock += ms
      return Promise.resolve()
    },
    now: () => clock,
  }
}

async function messageOf(promise: Promise<unknown>): Promise<string> {
  try {
    await promise
  } catch (error) {
    return (error as Error).message
  }
  throw new Error("lẽ ra phải lỗi")
}

const request = buildGenRequest({ mode: "video", ratio: "16:9", prompt: "a cat" }, DEFAULT_GEN_CONFIG)
const geminiRequest = buildGenRequest(
  { mode: "video", ratio: "16:9", prompt: "a cat" },
  { ...DEFAULT_GEN_CONFIG, videoModel: "gemini-omni-1.2-flash" }
)
const klingEnvelope = (code: number, message = "x", data: unknown = null, status = 200) =>
  json({ code, message, request_id: "r", data }, status)
const klingCreated = () => klingEnvelope(0, "ok", { id: "task-1", status: "submitted" })
const klingTask = (status: string, extra: Record<string, unknown> = {}) =>
  klingEnvelope(0, "ok", [{ id: "task-1", status, ...extra }])

/** Mọi lỗi của Kling / Gemini mà người dùng có thể thấy, mỗi lỗi một kịch bản. */
function providerFailures(): Promise<string>[] {
  const kling = (replies: (Response | Error)[]) => messageOf(klingGenerate(request, "video", KEY, {}, fakeDeps(replies)))
  const gemini = (replies: (Response | Error)[]) =>
    messageOf(geminiGenerate(geminiRequest, "video", KEY, {}, fakeDeps(replies)))
  return [
    kling([klingEnvelope(1002, "bad", null, 401)]),
    kling([klingEnvelope(1102, "no pack", null, 429)]),
    kling([klingEnvelope(1103, "forbidden", null, 403)]),
    kling([klingEnvelope(1201, "bad ratio", null, 400)]),
    kling([klingEnvelope(1301, "policy", null, 400)]),
    kling([klingEnvelope(1303, "busy", null, 429)]),
    kling([klingEnvelope(1305, "ip", null, 403)]),
    kling([klingEnvelope(5001, "down", null, 503)]),
    kling([klingEnvelope(9999, "odd", null, 418)]),
    kling([new TypeError("Failed to fetch")]),
    kling([klingCreated(), klingTask("failed", { message: "blocked" })]),
    kling([klingCreated(), klingTask("succeeded", { outputs: [{ type: "video", url: "https://cdn.example/x.mp4" }] }), new TypeError("Failed to fetch")]),
    kling([json({ nope: true })]),
    gemini([json({ error: { code: 400, message: "bad", status: "INVALID_ARGUMENT" } }, 400)]),
    gemini([json({ error: { message: "key" } }, 403)]),
    gemini([json({ error: { message: "quota" } }, 429), json({ error: { message: "quota" } }, 429)]),
    gemini([json({ status: "failed", errors: [{ code: 1, message: "blocked" }] })]),
    gemini([json({ status: "completed", steps: [] })]),
  ]
}

describe("lỗi của nhà cung cấp theo ngôn ngữ đang chọn", () => {
  test("tiếng Anh: không có chữ tiếng Việt nào", async () => {
    useLang.getState().setLang("en")
    const messages = await Promise.all(providerFailures())
    for (const message of messages) expect(VIETNAMESE.test(message), message).toBe(false)
  })

  test("tiếng Việt: các câu đó là tiếng Việt (để bài kiểm tra tiếng Anh không rỗng nghĩa)", async () => {
    useLang.getState().setLang("vi")
    const messages = await Promise.all(providerFailures())
    expect(messages.filter((m) => VIETNAMESE.test(m)).length).toBeGreaterThanOrEqual(12)
  })

  test("khóa API không lọt vào thông báo ở cả hai ngôn ngữ", async () => {
    for (const lang of ["en", "vi"] as const) {
      useLang.getState().setLang(lang)
      const leaks = [
        messageOf(klingGenerate(request, "video", KEY, {}, fakeDeps([klingEnvelope(1201, `bad ${KEY}`, null, 400)]))),
        messageOf(klingGenerate(request, "video", KEY, {}, fakeDeps([klingCreated(), klingTask("failed", { message: `bad ${KEY}` })]))),
        messageOf(geminiGenerate(geminiRequest, "video", KEY, {}, fakeDeps([json({ error: { message: `bad ${KEY}` } }, 400)]))),
        messageOf(geminiGenerate(geminiRequest, "video", KEY, {}, fakeDeps([json({ status: "failed", errors: [{ message: `bad ${KEY}` }] })]))),
        messageOf(klingGenerate(request, "video", KEY, {}, fakeDeps([new TypeError(`fetch failed for ${KEY}`)]))),
      ]
      for (const message of await Promise.all(leaks)) expect(message).not.toContain(KEY)
    }
  })
})

describe("thông báo kiểm tra trước khi gọi mạng theo ngôn ngữ đang chọn", () => {
  const cases: Record<string, () => string[]> = {
    "ghi chú điều chỉnh + dòng thông số": () => {
      const gemini: GenConfig = { ...DEFAULT_GEN_CONFIG, videoModel: "gemini-omni-1.2-flash", videoDuration: 30, videoResolution: "2k" }
      const built = buildGenRequest({ mode: "video", ratio: "16:9", prompt: "x" }, gemini)
      return [...built.adjusted, describeGenRequest(built)]
    },
    "ảnh: chất lượng model không có": () =>
      buildGenRequest({ mode: "image", ratio: "1:1", prompt: "x" }, { ...DEFAULT_GEN_CONFIG, imageQuality: "low" }).adjusted,
    "tỷ lệ không hỗ trợ": () => [errorOf(() => buildGenRequest({ mode: "video", ratio: "3:4", prompt: "x" }, { ...DEFAULT_GEN_CONFIG, videoModel: "gemini-omni-1.2-flash" }))],
    "lời nhắc quá dài": () => [errorOf(() => buildGenRequest({ mode: "video", ratio: "16:9", prompt: "a".repeat(12000) }, DEFAULT_GEN_CONFIG))],
    "model không có trong danh sách": () => [errorOf(() => buildGenRequest({ mode: "video", ratio: "16:9", prompt: "x" }, { ...DEFAULT_GEN_CONFIG, videoModel: "cu" }))],
  }

  function errorOf(fn: () => unknown): string {
    try {
      fn()
    } catch (error) {
      return (error as Error).message
    }
    throw new Error("lẽ ra phải lỗi")
  }

  for (const [name, make] of Object.entries(cases)) {
    test(`${name}: tiếng Anh không lẫn tiếng Việt, tiếng Việt thì có`, () => {
      useLang.getState().setLang("en")
      const english = make()
      for (const message of english) expect(VIETNAMESE.test(message), message).toBe(false)
      useLang.getState().setLang("vi")
      expect(make().some((m) => VIETNAMESE.test(m)) || name.includes("thông số")).toBe(true)
    })
  }
})
