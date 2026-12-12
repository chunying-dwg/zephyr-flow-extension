import { describe, expect, test } from "bun:test"
import { THUMB_MAX, fitSize, makeThumbnail } from "./thumbnail"

describe("fitSize", () => {
  test("thu nhỏ giữ tỷ lệ, cạnh dài nhất bằng mức tối đa", () => {
    expect(fitSize(1280, 720)).toEqual({ width: THUMB_MAX, height: 90 })
    expect(fitSize(720, 1280)).toEqual({ width: 90, height: THUMB_MAX })
    expect(fitSize(1000, 1000)).toEqual({ width: THUMB_MAX, height: THUMB_MAX })
  })

  test("ảnh đã nhỏ hơn thì không phóng to", () => {
    expect(fitSize(80, 40)).toEqual({ width: 80, height: 40 })
  })

  test("kích thước hỏng / bằng 0 / quá dẹt không ra 0 hay NaN", () => {
    expect(fitSize(0, 100)).toEqual({ width: 1, height: 1 })
    expect(fitSize(Number.NaN, 100)).toEqual({ width: 1, height: 1 })
    expect(fitSize(10_000, 1)).toEqual({ width: THUMB_MAX, height: 1 })
  })
})

describe("makeThumbnail", () => {
  test("không có DOM (không phải trang editor): trả null chứ không ném lỗi", async () => {
    expect(await makeThumbnail("data:image/png;base64,AAAA", "image")).toBeNull()
    expect(await makeThumbnail("data:video/mp4;base64,AAAA", "video")).toBeNull()
  })
})
