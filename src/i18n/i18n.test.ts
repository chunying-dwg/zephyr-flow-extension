import { afterEach, describe, expect, test } from "bun:test"
import { NODE_DEFS, MODE_LABELS, PORT_TYPE_LABELS } from "../graph/defs"
import { canConnect } from "../graph/rules"
import { LEVEL_LABELS } from "../lib/logs"
import { PROGRESS_LABELS, RUN_LABELS } from "../lib/runs"
import { formatAddedAt, formatFullDateTime } from "../lib/time"
import { currentLang, t, tn, useLang, type MsgKey } from "./index"
import { en } from "./en"
import { vi } from "./vi"

afterEach(() => useLang.getState().setLang("vi"))

const placeholders = (text: string): string[] =>
  [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "").sort()

describe("từ điển", () => {
  const keys = Object.keys(vi) as MsgKey[]

  test("tiếng Anh có đúng các khóa của tiếng Việt", () => {
    expect(Object.keys(en).sort()).toEqual([...keys].sort())
  })

  test("không bản dịch nào để trống", () => {
    for (const key of keys) {
      expect(vi[key].trim() === "", `vi ${key}`).toBe(false)
      expect(en[key].trim() === "", `en ${key}`).toBe(false)
    }
  })

  test("hai bản có cùng tham số {…} ở mọi khóa", () => {
    for (const key of keys) {
      expect(placeholders(en[key]), key).toEqual(placeholders(vi[key]))
    }
  })

  test("khóa số nhiều có đủ .one và .other", () => {
    const others = keys.filter((k) => k.endsWith(".other"))
    expect(others.length).toBeGreaterThan(0)
    for (const key of others) expect(keys).toContain(key.replace(/\.other$/, ".one") as MsgKey)
  })
})

describe("t / tn", () => {
  test("mặc định là tiếng Việt và thay tham số", () => {
    expect(currentLang()).toBe("vi")
    expect(t("app.saved", { name: "A" })).toBe("Đã lưu “A”")
  })

  test("đổi ngôn ngữ thì đổi chữ", () => {
    useLang.getState().setLang("en")
    expect(currentLang()).toBe("en")
    expect(t("app.saved", { name: "A" })).toBe("Saved “A”")
  })

  test("tham số thiếu thì giữ nguyên {tên}", () => {
    expect(t("app.saved")).toBe("Đã lưu “{name}”")
  })

  test("ngôn ngữ chỉ định riêng không phụ thuộc ngôn ngữ hiện tại", () => {
    expect(t("project.defaultName", undefined, "en")).toBe("New project")
    expect(t("project.defaultName", undefined, "vi")).toBe("Dự án mới")
  })

  test("số nhiều tiếng Anh tách số ít, tiếng Việt giữ nguyên", () => {
    expect(tn("log.count", 1, undefined, "en")).toBe("1 line")
    expect(tn("log.count", 2, undefined, "en")).toBe("2 lines")
    expect(tn("log.count", 0, undefined, "en")).toBe("0 lines")
    expect(tn("log.count", 1, undefined, "vi")).toBe("1 dòng")
    expect(tn("log.count", 5, undefined, "vi")).toBe("5 dòng")
  })

  test("setLang cùng giá trị thì không đổi gì", () => {
    useLang.getState().setLang("vi")
    expect(currentLang()).toBe("vi")
  })

  test("toggleLang đổi qua lại", () => {
    useLang.getState().toggleLang()
    expect(currentLang()).toBe("en")
    useLang.getState().toggleLang()
    expect(currentLang()).toBe("vi")
  })
})

describe("nhãn dựng sẵn dịch theo ngôn ngữ lúc đọc", () => {
  test("trạng thái chạy, tiến trình, mức nhật ký, định dạng, kiểu cổng", () => {
    expect(RUN_LABELS.done).toBe("Hoàn thành")
    expect(PROGRESS_LABELS.partial).toBe("Chưa xong")
    expect(LEVEL_LABELS.error).toBe("LỖI")
    expect(MODE_LABELS.image).toBe("Ảnh")
    expect(PORT_TYPE_LABELS.text).toBe("Văn bản")
    useLang.getState().setLang("en")
    expect(RUN_LABELS.done).toBe("Done")
    expect(PROGRESS_LABELS.partial).toBe("Incomplete")
    expect(PROGRESS_LABELS.idle).toBe("Not run")
    expect(LEVEL_LABELS.error).toBe("ERROR")
    expect(MODE_LABELS.image).toBe("Image")
    expect(PORT_TYPE_LABELS.text).toBe("Text")
  })

  test("node và cổng", () => {
    expect(NODE_DEFS.generate.label).toBe("Tạo ảnh/video")
    expect(NODE_DEFS.agent.outputs[0]?.label).toBe("Kết quả")
    useLang.getState().setLang("en")
    expect(NODE_DEFS.generate.label).toBe("Generate image/video")
    expect(NODE_DEFS.agent.description).toContain("Generate image/video")
    expect(NODE_DEFS.agent.outputs[0]?.label).toBe("Result")
    // Chỉ đổi chữ: kiểu dữ liệu và cách vẽ của cổng không đổi theo ngôn ngữ.
    expect(NODE_DEFS.agent.outputs[0]).toMatchObject({ id: "out", type: "text", look: "media" })
  })

  test("lý do từ chối nối dây đổi theo ngôn ngữ", () => {
    const nodes = [
      { id: "a1", type: "agent" },
      { id: "a2", type: "agent" },
    ]
    const link = { source: "a1", sourceHandle: "out", target: "a2", targetHandle: "text" }
    expect(canConnect(nodes, [], link)).toEqual({ ok: false, reason: "Agent chỉ nối tới Tạo ảnh/video" })
    useLang.getState().setLang("en")
    expect(canConnect(nodes, [], link).ok).toBe(false)
    const en = canConnect(nodes, [], link)
    expect(en.ok === false && en.reason).not.toBe("Agent chỉ nối tới Tạo ảnh/video")
  })
})

describe("định dạng ngày giờ không phụ thuộc ngôn ngữ", () => {
  const at = new Date(2026, 11, 11, 14, 5, 9).getTime() // 2026-12-11 14:05:09 (giờ địa phương)

  test("tiếng Việt và tiếng Anh đều yyyy-mm-dd", () => {
    for (const lang of ["vi", "en"] as const) {
      useLang.getState().setLang(lang)
      expect(formatAddedAt(at)).toBe("2026-12-11 14:05")
      expect(formatFullDateTime(at)).toBe("2026-12-11 14:05:09")
    }
  })
})
