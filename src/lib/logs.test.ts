import { beforeEach, describe, expect, test } from "bun:test"
import {
  MAX_DETAIL_STRING,
  appendLog,
  formatClock,
  formatLogText,
  log,
  logsOfSource,
  stringifyDetail,
  tokenizeJson,
  useLogs,
  type LogEntry,
} from "./logs"

function entry(
  id: number,
  level: LogEntry["level"],
  message = `m${id}`,
  detail?: string
): LogEntry {
  const base: LogEntry = { id, time: new Date(2026, 0, 2, 3, 4, 5).getTime(), level, message }
  if (detail !== undefined) base.detail = detail
  return base
}

describe("appendLog", () => {
  test("thêm vào cuối và không sửa mảng cũ", () => {
    const before = [entry(1, "info")]
    const after = appendLog(before, entry(2, "warn"))
    expect(after.map((e) => e.id)).toEqual([1, 2])
    expect(before).toHaveLength(1)
  })

  test("quá giới hạn thì bỏ dòng cũ nhất", () => {
    let list: LogEntry[] = []
    for (let i = 1; i <= 7; i++) list = appendLog(list, entry(i, "info"), 5)
    expect(list.map((e) => e.id)).toEqual([3, 4, 5, 6, 7])
  })
})

describe("logsOfSource", () => {
  const list: LogEntry[] = [
    { ...entry(1, "info"), source: "a" },
    entry(2, "error"),
    { ...entry(3, "warn"), source: "b" },
    { ...entry(4, "error"), source: "a" },
  ]

  test("chỉ giữ dòng của đúng node, theo thứ tự; dòng chung không lọt vào", () => {
    expect(logsOfSource(list, "a").map((e) => e.id)).toEqual([1, 4])
    expect(logsOfSource(list, "b").map((e) => e.id)).toEqual([3])
    expect(logsOfSource(list, "zzz")).toEqual([])
  })
})

describe("stringifyDetail", () => {
  test("undefined → undefined; giá trị thường → JSON thụt lề 2", () => {
    expect(stringifyDetail(undefined)).toBeUndefined()
    expect(stringifyDetail({ a: 1 })).toBe('{\n  "a": 1\n}')
  })

  test("cắt chuỗi quá dài (không đổ nguyên data URL vào nhật ký)", () => {
    const text = stringifyDetail({ data: "x".repeat(MAX_DETAIL_STRING + 500) }) ?? ""
    expect(text.length).toBeLessThan(MAX_DETAIL_STRING + 100)
    expect(text).toContain(`(${MAX_DETAIL_STRING + 500} ký tự)`)
  })

  test("vòng tham chiếu không ném lỗi", () => {
    const loop: Record<string, unknown> = {}
    loop.self = loop
    expect(typeof stringifyDetail(loop)).toBe("string")
  })
})

describe("formatClock / formatLogText", () => {
  test("giờ địa phương HH:mm:ss, có đệm số 0", () => {
    expect(formatClock(new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe("03:04:05")
  })

  test("văn bản sao chép: một dòng mỗi mục, detail nằm ngay dưới", () => {
    const text = formatLogText([
      entry(1, "info", "Đã lưu"),
      entry(2, "error", "Hỏng", '{\n  "a": 1\n}'),
    ])
    expect(text).toBe('03:04:05 THÔNG TIN Đã lưu\n03:04:05 LỖI Hỏng\n{\n  "a": 1\n}')
  })
})

describe("tokenizeJson", () => {
  const sample =
    stringifyDetail({ name: 'a "b"', n: -1.5e3, ok: true, none: null, list: [1, "x"] }) ?? ""

  test("ghép lại các đoạn ra đúng văn bản gốc", () => {
    expect(
      tokenizeJson(sample)
        .map((t) => t.text)
        .join("")
    ).toBe(sample)
  })

  test("phân biệt khóa và giá trị chuỗi, số, true/false/null", () => {
    const tokens = tokenizeJson(sample).filter((t) => t.kind !== "space" && t.kind !== "punct")
    expect(tokens).toEqual([
      { kind: "key", text: '"name"' },
      { kind: "string", text: '"a \\"b\\""' },
      { kind: "key", text: '"n"' },
      { kind: "number", text: "-1500" },
      { kind: "key", text: '"ok"' },
      { kind: "literal", text: "true" },
      { kind: "key", text: '"none"' },
      { kind: "literal", text: "null" },
      { kind: "key", text: '"list"' },
      { kind: "number", text: "1" },
      { kind: "string", text: '"x"' },
    ])
  })

  test("chữ trong chuỗi không bị coi là số/literal; ký tự lạ không làm mất văn bản", () => {
    const text = '{"s": "true 12 null"} ??'
    const tokens = tokenizeJson(text)
    expect(tokens.map((t) => t.text).join("")).toBe(text)
    expect(tokens.filter((t) => t.kind === "literal" || t.kind === "number")).toHaveLength(0)
  })
})

describe("kho nhật ký", () => {
  beforeEach(() => useLogs.setState({ entries: [] }))

  test("log.* ghi đúng mức, thời gian và detail", () => {
    log.info("a")
    log.warn("b", { x: 1 })
    log.error("c")
    const { entries } = useLogs.getState()
    expect(entries.map((e) => e.level)).toEqual(["info", "warn", "error"])
    expect(entries[1]?.detail).toBe('{\n  "x": 1\n}')
    expect(entries[0]?.detail).toBeUndefined()
    expect(new Set(entries.map((e) => e.id)).size).toBe(3)
  })

  test("source chỉ được gắn khi truyền vào", () => {
    log.info("chung")
    log.error("của agent", undefined, "n_1")
    const { entries } = useLogs.getState()
    expect(entries[0]).not.toHaveProperty("source")
    expect(entries[1]?.source).toBe("n_1")
    expect(logsOfSource(entries, "n_1").map((e) => e.message)).toEqual(["của agent"])
  })

  test("clear xóa hết", () => {
    log.info("a")
    useLogs.getState().clear()
    expect(useLogs.getState().entries).toHaveLength(0)
  })
})
