import { describe, expect, test } from "bun:test"
import type { RefItem } from "../graph/run-plan"
import {
  MAX_REF_BYTES,
  base64Bytes,
  describeRefImages,
  refImageId,
  refImageProblem,
  refsTotalBytes,
  splitDataUrl,
  unmentionedRefs,
} from "./ref-images"

describe("refImageId", () => {
  test("đếm từ 1: image_1, image_2…", () => {
    expect(refImageId(1)).toBe("image_1")
    expect(refImageId(10)).toBe("image_10")
  })
})

describe("splitDataUrl", () => {
  test("tách mime và base64 trần (không còn tiền tố)", () => {
    expect(splitDataUrl("data:image/png;base64,iVBORw0KGgo=")).toEqual({ mime: "image/png", base64: "iVBORw0KGgo=" })
    expect(splitDataUrl("data:IMAGE/JPEG;base64,/9j/4AAQ")).toEqual({ mime: "image/jpeg", base64: "/9j/4AAQ" })
  })

  test("không phải data URL base64 thì null", () => {
    expect(splitDataUrl("https://example.com/a.png")).toBeNull()
    expect(splitDataUrl("data:image/png,rawtext")).toBeNull()
    expect(splitDataUrl("data:;base64,AAAA")).toBeNull()
    expect(splitDataUrl("")).toBeNull()
  })
})

describe("base64Bytes", () => {
  test("số byte sau khi giải mã, kể cả phần đệm =", () => {
    expect(base64Bytes("")).toBe(0)
    expect(base64Bytes("QQ==")).toBe(1) // "A"
    expect(base64Bytes("QUI=")).toBe(2) // "AB"
    expect(base64Bytes("QUJD")).toBe(3) // "ABC"
    expect(base64Bytes(btoa("x".repeat(1000)))).toBe(1000)
  })
})

describe("refImageProblem (giới hạn của Kling: ≤30MB, mỗi cạnh ≥300px, tỷ lệ 2:5…5:2)", () => {
  test("đúng biên thì dùng được", () => {
    expect(refImageProblem(300, 300, 1000)).toBeNull()
    expect(refImageProblem(1000, 400, 1000)).toBeNull() // đúng 5:2
    expect(refImageProblem(400, 1000, 1000)).toBeNull() // đúng 2:5
    expect(refImageProblem(2048, 1536, MAX_REF_BYTES)).toBeNull()
  })

  test("quá nhỏ, sai tỷ lệ, quá nặng", () => {
    expect(refImageProblem(299, 800, 1000)).toBe("small")
    expect(refImageProblem(800, 299, 1000)).toBe("small")
    expect(refImageProblem(1001, 400, 1000)).toBe("ratio")
    expect(refImageProblem(400, 1001, 1000)).toBe("ratio")
    expect(refImageProblem(800, 600, MAX_REF_BYTES + 1)).toBe("big")
  })
})

describe("unmentionedRefs", () => {
  test("trả về những tên chưa được nhắc dạng @tên", () => {
    expect(unmentionedRefs("giữ mặt của @image_1, nền theo @image_2", ["image_1", "image_2"])).toEqual([])
    expect(unmentionedRefs("giữ mặt của @image_1", ["image_1", "image_2"])).toEqual(["image_2"])
    expect(unmentionedRefs("không nhắc gì", ["image_1"])).toEqual(["image_1"])
  })

  test("@image_1 không tính là nhắc tới @image_10 (và ngược lại); thiếu @ thì không tính", () => {
    expect(unmentionedRefs("dùng @image_10", ["image_1", "image_10"])).toEqual(["image_1"])
    expect(unmentionedRefs("dùng @image_1", ["image_1", "image_10"])).toEqual(["image_10"])
    expect(unmentionedRefs("dùng image_1", ["image_1"])).toEqual(["image_1"])
  })
})

describe("describeRefImages", () => {
  const item = (node: string, name: string): RefItem => ({ node, assetId: node, kind: "image", name })
  test("@tên (tên file), kết quả đã sinh (không có tên file) dùng tên thay thế", () => {
    expect(describeRefImages([item("a", "mèo.png"), item("b", "")], "kết quả đã sinh")).toBe(
      "@image_1 (mèo.png), @image_2 (kết quả đã sinh)"
    )
    expect(describeRefImages([], "x")).toBe("")
  })
})

describe("refsTotalBytes", () => {
  test("cộng số byte đã giải mã của từng ảnh; không có ảnh = 0", () => {
    expect(refsTotalBytes([])).toBe(0)
    // "AAAA" = 3 byte, "AAA=" = 2 byte.
    expect(refsTotalBytes([{ base64: "AAAA" }, { base64: "AAA=" }])).toBe(5)
  })
})
