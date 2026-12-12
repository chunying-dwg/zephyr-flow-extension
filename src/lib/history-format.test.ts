import { describe, expect, test } from "bun:test"
import { formatDataSize, historyFileName, timestampForFile } from "./history-format"

describe("timestampForFile", () => {
  test("giờ máy, đủ số 0 đệm", () => {
    expect(timestampForFile(new Date(2026, 0, 2, 3, 4, 5).getTime())).toBe("20260102-030405")
    expect(timestampForFile(new Date(2026, 11, 12, 15, 30, 45).getTime())).toBe("20261212-153045")
  })
})

describe("historyFileName", () => {
  const at = new Date(2026, 11, 12, 15, 30, 45).getTime()

  test("tên dự án + thời điểm + đuôi theo loại dữ liệu", () => {
    expect(historyFileName({ project: "Phim mèo", at }, "data:video/mp4;base64,AAAA")).toBe("Phim mèo-20261212-153045.mp4")
    expect(historyFileName({ project: "Phim mèo", at }, "data:image/png;base64,AAAA")).toBe("Phim mèo-20261212-153045.png")
  })

  test("ký tự cấm trong tên dự án bị thay, tên rỗng vẫn có tên", () => {
    expect(historyFileName({ project: "a/b:c", at }, "data:image/jpeg;base64,AA")).toBe("a_b_c-20261212-153045.jpg")
    expect(historyFileName({ project: "", at }, "data:image/webp;base64,AA")).toBe("project-20261212-153045.webp")
  })
})

describe("formatDataSize", () => {
  test("ước lượng byte từ số ký tự base64 (×3/4)", () => {
    expect(formatDataSize(0)).toBe("1 KB")
    expect(formatDataSize(4096)).toBe("3 KB")
    expect(formatDataSize(1_398_102)).toBe("1.0 MB")
    expect(formatDataSize(50 * 1024 * 1024 * (4 / 3))).toBe("50.0 MB")
  })

  test("số âm không ra chữ vô nghĩa", () => {
    expect(formatDataSize(-5)).toBe("1 KB")
  })
})
