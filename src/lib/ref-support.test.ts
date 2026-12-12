import { describe, expect, test } from "bun:test"
import { DEFAULT_GEN_CONFIG, IMAGE_MODELS, VIDEO_MODELS, findModel } from "./gen-models"
import { limitKeys, modelsInUse, refSupportOf } from "./ref-support"

const KLING_VIDEO = findModel("video", "kling-4.0")!
const KLING_IMAGE = findModel("image", "kling-4.0")!
const GEMINI_VIDEO = findModel("video", "gemini-omni-1.2-flash")!
const GEMINI_IMAGE = findModel("image", "gemini-nano-banana-3")!

describe("refSupportOf", () => {
  test("Kling 4.0 (video) nhận ảnh và video; Kling Image chỉ nhận ảnh; Omni nhận 6 ảnh + 3 video; Nano Banana chỉ ảnh (14)", () => {
    expect(refSupportOf(KLING_VIDEO)).toEqual({ images: 10, videos: 5, kind: "both" })
    expect(refSupportOf(KLING_IMAGE)).toEqual({ images: 10, videos: 0, kind: "images" })
    expect(refSupportOf(GEMINI_VIDEO)).toEqual({ images: 6, videos: 3, kind: "both" })
    expect(refSupportOf(GEMINI_IMAGE)).toEqual({ images: 14, videos: 0, kind: "images" })
    expect(refSupportOf(findModel("image", "gemini-3-pro-image")!)).toEqual({ images: 14, videos: 0, kind: "images" })
  })

  test("khớp với `buildGenRequest`: số tối đa đọc cùng một trường của bảng model", () => {
    for (const spec of [...VIDEO_MODELS, ...IMAGE_MODELS]) {
      const support = refSupportOf(spec)
      expect(support.images).toBe(spec.maxRefImages ?? 0)
      expect(support.videos).toBe(spec.maxRefVideos ?? 0)
    }
  })
})

describe("modelsInUse", () => {
  test("lấy model video của máy và model ảnh của dự án từ cấu hình", () => {
    const models = modelsInUse(DEFAULT_GEN_CONFIG)
    expect(models.video?.id).toBe(DEFAULT_GEN_CONFIG.videoModel)
    expect(models.image?.id).toBe(DEFAULT_GEN_CONFIG.imageModel)
    expect(
      modelsInUse({
        ...DEFAULT_GEN_CONFIG,
        videoModel: "gemini-omni-1.2-flash",
        imageModel: "gemini-nano-banana-3",
      })
    ).toEqual({
      video: GEMINI_VIDEO,
      image: GEMINI_IMAGE,
    })
  })

  test("model không có trong bảng → undefined (không đoán)", () => {
    expect(modelsInUse({ ...DEFAULT_GEN_CONFIG, videoModel: "khong-co" }).video).toBeUndefined()
  })
})

describe("limitKeys", () => {
  test("hai model Kling cùng nói một đoạn giới hạn ảnh (bỏ trùng); giới hạn video chỉ từ model nhận video", () => {
    expect(limitKeys([KLING_VIDEO, KLING_IMAGE], "image")).toEqual([
      "refs.limits.klingImage",
    ])
    expect(limitKeys([KLING_VIDEO, KLING_IMAGE], "video")).toEqual([
      "refs.limits.klingVideo",
    ])
  })

  test("model không nhận loại đó thì không đóng góp giới hạn (Kling Image không nhận video)", () => {
    expect(limitKeys([KLING_IMAGE], "video")).toEqual([])
    expect(limitKeys([GEMINI_VIDEO, GEMINI_IMAGE], "video")).toEqual(["refs.limits.geminiOmniVideo"])
    expect(limitKeys([GEMINI_IMAGE], "video")).toEqual([])
    expect(limitKeys([undefined, GEMINI_IMAGE], "video")).toEqual([])
  })

  test("Gemini: mỗi model nói đúng đoạn giới hạn ảnh của mình (Omni, Nano Banana 3 / 2, Pro)", () => {
    expect(limitKeys([GEMINI_VIDEO, GEMINI_IMAGE], "image")).toEqual([
      "refs.limits.geminiOmniImage",
      "refs.limits.nanoBananaImage",
    ])
    // Nano Banana 3 và 2 cùng một đoạn (bỏ trùng); Pro có phân bổ riêng.
    expect(limitKeys([GEMINI_IMAGE, findModel("image", "gemini-3.1-flash-image")], "image")).toEqual([
      "refs.limits.nanoBananaImage",
    ])
    expect(limitKeys([findModel("image", "gemini-3-pro-image")], "image")).toEqual([
      "refs.limits.nanoBananaProImage",
    ])
  })

  test("trộn Gemini video + Kling Image: hiện giới hạn ảnh của cả hai hãng, giới hạn video chỉ của Omni", () => {
    expect(limitKeys([GEMINI_VIDEO, KLING_IMAGE], "image")).toEqual([
      "refs.limits.geminiOmniImage",
      "refs.limits.klingImage",
    ])
    expect(limitKeys([GEMINI_VIDEO, KLING_IMAGE], "video")).toEqual(["refs.limits.geminiOmniVideo"])
  })
})
