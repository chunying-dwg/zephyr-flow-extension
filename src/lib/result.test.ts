import { describe, expect, test } from "bun:test"
import { isResultDataUrl, resultExtension, resultFileName } from "./result"

describe("isResultDataUrl", () => {
  test("chỉ nhận data URL đúng loại đã chọn", () => {
    expect(isResultDataUrl("data:video/mp4;base64,AAAA", "video")).toBe(true)
    expect(isResultDataUrl("data:image/png;base64,AAAA", "image")).toBe(true)
    expect(isResultDataUrl("data:image/png;base64,AAAA", "video")).toBe(false)
    expect(isResultDataUrl("data:video/mp4;base64,AAAA", "image")).toBe(false)
  })

  test("từ chối thứ không phải data URL ảnh/video", () => {
    expect(isResultDataUrl("https://example.com/a.mp4", "video")).toBe(false)
    expect(isResultDataUrl("data:text/html;base64,AAAA", "video")).toBe(false)
    expect(isResultDataUrl("javascript:alert(1)", "image")).toBe(false)
    expect(isResultDataUrl("", "image")).toBe(false)
  })
})

describe("resultExtension", () => {
  test("đuôi theo kiểu MIME đã biết", () => {
    expect(resultExtension("data:video/mp4;base64,AA")).toBe("mp4")
    expect(resultExtension("data:video/webm;base64,AA")).toBe("webm")
    expect(resultExtension("data:video/quicktime;base64,AA")).toBe("mov")
    expect(resultExtension("data:image/jpeg;base64,AA")).toBe("jpg")
    expect(resultExtension("data:image/png;base64,AA")).toBe("png")
  })

  test("không phân biệt hoa thường, bỏ phần tham số sau dấu ;", () => {
    expect(resultExtension("data:VIDEO/MP4;codecs=avc1;base64,AA")).toBe("mp4")
  })

  test("kiểu lạ: lấy phần sau dấu / nếu an toàn, không thì 'bin'", () => {
    expect(resultExtension("data:video/ogg;base64,AA")).toBe("ogg")
    expect(resultExtension("data:image/svg+xml;base64,AA")).toBe("bin")
    expect(resultExtension("data:application/octet-stream;base64,AA")).toBe("bin")
    expect(resultExtension("not a data url")).toBe("bin")
  })
})

describe("resultFileName", () => {
  test("tên dự án, số thứ tự node, đuôi theo dữ liệu", () => {
    expect(resultFileName("Dự án mới", 2, "data:video/mp4;base64,AA")).toBe("Dự án mới-2.mp4")
  })

  test("tên dự án có ký tự cấm vẫn ra tên file hợp lệ", () => {
    expect(resultFileName('A/B: "x"', 1, "data:image/png;base64,AA")).toBe("A_B_ _x-1.png")
  })

  test("tên dự án rỗng thì dùng 'project'", () => {
    expect(resultFileName("", 1, "data:video/webm;base64,AA")).toBe("project-1.webm")
  })
})
