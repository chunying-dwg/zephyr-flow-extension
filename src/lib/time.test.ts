import { describe, expect, test } from "bun:test"
import { formatAddedAt, formatFullDateTime } from "./time"

// Dựng bằng giờ địa phương (giống cách hàm đọc) nên kết quả không phụ thuộc múi giờ máy chạy test.
const at = (y: number, mo: number, d: number, h: number, mi: number, s = 0) =>
  new Date(y, mo - 1, d, h, mi, s).getTime()

describe("formatAddedAt", () => {
  test("yyyy-mm-dd HH:mm, có đệm số 0", () => {
    expect(formatAddedAt(at(2026, 12, 11, 14, 5))).toBe("2026-12-11 14:05")
    expect(formatAddedAt(at(2026, 1, 2, 9, 7))).toBe("2026-01-02 09:07")
    expect(formatAddedAt(at(2026, 12, 11, 0, 0))).toBe("2026-12-11 00:00")
    expect(formatAddedAt(at(2026, 12, 11, 23, 59))).toBe("2026-12-11 23:59")
  })

  test("luôn có năm, kể cả năm khác", () => {
    expect(formatAddedAt(at(2025, 12, 11, 14, 5))).toBe("2025-12-11 14:05")
  })

  test("chưa có hoặc không hợp lệ thì không hiện gì", () => {
    expect(formatAddedAt(undefined)).toBeNull()
    expect(formatAddedAt(Number.NaN)).toBeNull()
    expect(formatAddedAt(Number.POSITIVE_INFINITY)).toBeNull()
  })
})

describe("formatFullDateTime", () => {
  test("yyyy-mm-dd HH:mm:ss (thêm giây cho tooltip)", () => {
    expect(formatFullDateTime(at(2026, 3, 4, 7, 8, 9))).toBe("2026-03-04 07:08:09")
  })
})
