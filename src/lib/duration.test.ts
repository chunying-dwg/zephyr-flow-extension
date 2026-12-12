import { describe, expect, test } from "bun:test"
import { formatDuration, formatElapsed } from "./duration"

describe("formatDuration", () => {
  test("dưới 1 phút", () => {
    expect(formatDuration(0)).toBe("0:00")
    expect(formatDuration(3)).toBe("0:03")
    expect(formatDuration(59)).toBe("0:59")
  })

  test("làm tròn đến giây, tràn sang phút thì sang phút", () => {
    expect(formatDuration(2.4)).toBe("0:02")
    expect(formatDuration(2.6)).toBe("0:03")
    expect(formatDuration(59.6)).toBe("1:00")
  })

  test("phút và giờ", () => {
    expect(formatDuration(61)).toBe("1:01")
    expect(formatDuration(754)).toBe("12:34")
    expect(formatDuration(3600)).toBe("1:00:00")
    expect(formatDuration(3725)).toBe("1:02:05")
  })

  test("chưa biết hoặc không hợp lệ", () => {
    expect(formatDuration(null)).toBe("–:–")
    expect(formatDuration(Number.NaN)).toBe("–:–")
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe("–:–")
    expect(formatDuration(-1)).toBe("–:–")
  })
})

describe("formatElapsed", () => {
  test("mm:ss luôn đủ hai chữ số ở phút", () => {
    expect(formatElapsed(0)).toBe("00:00")
    expect(formatElapsed(3)).toBe("00:03")
    expect(formatElapsed(75)).toBe("01:15")
    expect(formatElapsed(599)).toBe("09:59")
  })

  test("từ 1 giờ thì h:mm:ss; phần thập phân bị cắt, không làm tròn lên", () => {
    expect(formatElapsed(3600)).toBe("1:00:00")
    expect(formatElapsed(3723.9)).toBe("1:02:03")
    expect(formatElapsed(2.9)).toBe("00:02")
  })

  test("số âm / NaN / vô cực coi là 0", () => {
    expect(formatElapsed(-5)).toBe("00:00")
    expect(formatElapsed(Number.NaN)).toBe("00:00")
    expect(formatElapsed(Number.POSITIVE_INFINITY)).toBe("00:00")
  })
})
