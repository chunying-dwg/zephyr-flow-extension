import { describe, expect, test } from "bun:test"
import { DEFAULT_AGENT_DATA, RATIOS } from "../types"
import {
  DEFAULT_GEN_CONFIG,
  DEFAULT_GEN_SETTINGS,
  DEFAULT_PROJECT_GEN,
  GenInputError,
  IMAGE_MODELS,
  VIDEO_MODELS,
  buildGenRequest,
  describeGenRequest,
  findModel,
  mergeGen,
  modelsSupportingRatio,
  parseDuration,
  parseGenSettings,
  ratioProblem,
  resolveProjectGen,
  supportedRatios,
  tierValueLabel,
  type GenConfig,
} from "./gen-models"
import { PROVIDER_IDS } from "./providers"

const settings = (patch: Partial<GenConfig> = {}): GenConfig => ({ ...DEFAULT_GEN_CONFIG, ...patch })
const GEMINI_VIDEO = "gemini-omni-1.2-flash"

describe("bảng model", () => {
  const all = [...VIDEO_MODELS, ...IMAGE_MODELS]

  test("ID không trùng nhau trong cùng loại (Kling dùng chung ID `kling-4.0` cho video và ảnh vì ID nằm trong đường dẫn)", () => {
    for (const list of [VIDEO_MODELS, IMAGE_MODELS]) {
      expect(new Set(list.map((m) => m.id)).size).toBe(list.length)
    }
  })

  test("mỗi model thuộc một nhà cung cấp có thật, và đúng loại của danh sách chứa nó", () => {
    for (const spec of all) expect(PROVIDER_IDS as readonly string[]).toContain(spec.provider)
    expect(VIDEO_MODELS.every((m) => m.kind === "video")).toBe(true)
    expect(IMAGE_MODELS.every((m) => m.kind === "image")).toBe(true)
  })

  test("model nào cũng có ít nhất một tỷ lệ, và giá trị gửi lên không rỗng", () => {
    for (const spec of all) {
      const ratios = supportedRatios(spec)
      expect(ratios.length, spec.id).toBeGreaterThan(0)
      for (const ratio of ratios) expect(spec.ratios[ratio]?.length ?? 0, spec.id).toBeGreaterThan(0)
    }
  })

  test("video: có thời lượng, và thời lượng mặc định nằm trong danh sách cho chọn", () => {
    for (const spec of VIDEO_MODELS) {
      expect(spec.durations?.length ?? 0, spec.id).toBeGreaterThan(0)
      expect(spec.durations, spec.id).toContain(spec.defaultDuration as number)
    }
    for (const spec of IMAGE_MODELS) expect(spec.durations, spec.id).toBeUndefined()
  })

  test("Kling nằm đầu và nhận đủ mọi tỷ lệ của dự án; model mặc định của máy là model video đầu tiên", () => {
    expect(VIDEO_MODELS[0]?.provider).toBe("kling")
    expect(IMAGE_MODELS[0]?.provider).toBe("kling")
    expect(DEFAULT_GEN_SETTINGS.videoModel).toBe(VIDEO_MODELS[0]?.id as string)
    for (const spec of [VIDEO_MODELS[0], IMAGE_MODELS[0]]) expect(supportedRatios(spec as never)).toEqual([...RATIOS])
  })

  test("giới hạn lời nhắc: Kling theo tài liệu, Gemini không nêu (null) nên không chặn", () => {
    expect(findModel("video", "kling-4.0")?.maxPrompt).toBe(11000)
    expect(findModel("image", "kling-4.0")?.maxPrompt).toBe(10000)
    expect(findModel("video", GEMINI_VIDEO)?.maxPrompt).toBeNull()
  })
})

describe("tham số chất lượng (độ phân giải) của model", () => {
  test("mọi model có tùy chọn; giá trị không rỗng, không trùng nhau trong cùng model", () => {
    for (const spec of [...VIDEO_MODELS, ...IMAGE_MODELS]) {
      const values = spec.tier?.options.map((o) => o.value) ?? []
      expect(values.length, spec.id).toBeGreaterThan(0)
      expect(values.every((v) => v.length > 0)).toBe(true)
      expect(new Set(values).size).toBe(values.length)
    }
  })

  test("tierValueLabel: nhãn dễ đọc (4k → 4K, 720p giữ nguyên), giá trị lạ trả về nguyên văn", () => {
    expect(tierValueLabel("4k")).toBe("4K")
    expect(tierValueLabel("720p")).toBe("720p")
    expect(tierValueLabel("không có")).toBe("không có")
  })
})

describe("parseGenSettings (cài đặt của máy: model video)", () => {
  test("dữ liệu hỏng hoặc thiếu → mặc định", () => {
    expect(parseGenSettings(undefined)).toEqual(DEFAULT_GEN_SETTINGS)
    expect(parseGenSettings("x")).toEqual(DEFAULT_GEN_SETTINGS)
    expect(parseGenSettings({ videoModel: 5 })).toEqual(DEFAULT_GEN_SETTINGS)
  })

  test("model lạ (vd. model Runway của bản cũ, hay model đã gỡ) → rơi về model video mặc định", () => {
    expect(parseGenSettings({ videoModel: "hailuo3" }).videoModel).toBe(DEFAULT_GEN_SETTINGS.videoModel)
    expect(parseGenSettings({ videoModel: GEMINI_VIDEO }).videoModel).toBe(GEMINI_VIDEO)
  })

  test("trường của bản cũ (âm thanh, thời lượng, model ảnh) bị bỏ", () => {
    expect(parseGenSettings({ videoModel: GEMINI_VIDEO, videoAudio: false, videoDuration: 8, imageModel: "x" })).toEqual({
      videoModel: GEMINI_VIDEO,
    })
  })
})

describe("resolveProjectGen (thiết lập sinh của dự án)", () => {
  test("thiếu hoặc hỏng → mặc định (không gửi tham số chất lượng)", () => {
    expect(resolveProjectGen(undefined)).toEqual(DEFAULT_PROJECT_GEN)
    expect(resolveProjectGen("x")).toEqual(DEFAULT_PROJECT_GEN)
    expect(DEFAULT_PROJECT_GEN.videoResolution).toBe("")
    expect(DEFAULT_PROJECT_GEN.imageQuality).toBe("")
  })

  test("giữ giá trị hợp lệ", () => {
    const gen = { videoResolution: "720p", imageModel: "gemini-nano-banana-3", imageQuality: "2K" }
    expect(resolveProjectGen(gen)).toEqual(gen)
  })

  test("model ảnh lạ (vd. gpt_image_2 của Runway) → model ảnh mặc định", () => {
    expect(resolveProjectGen({ imageModel: "gpt_image_2" }).imageModel).toBe(DEFAULT_PROJECT_GEN.imageModel)
  })

  test("thiết lập của dự án không còn giữ thời lượng (mỗi Agent có riêng); bản lưu cũ có `videoDuration` thì bị bỏ", () => {
    expect(resolveProjectGen({ videoDuration: 15 })).toEqual(DEFAULT_PROJECT_GEN)
    expect("videoDuration" in DEFAULT_PROJECT_GEN).toBe(false)
  })

  test("parseDuration: chỉ nhận số nguyên dương hợp lý", () => {
    expect(parseDuration(8)).toBe(8)
    for (const bad of [0, -3, 2.5, "10", null, undefined, 99999]) expect(parseDuration(bad)).toBeUndefined()
  })

  test("thời lượng mặc định của Agent mới = thời lượng mặc định của model video đầu danh sách", () => {
    expect(DEFAULT_AGENT_DATA.duration).toBe(VIDEO_MODELS[0]?.defaultDuration)
  })

  test("chất lượng ảnh phải thuộc model ảnh đã chọn, nếu không thì bỏ", () => {
    expect(resolveProjectGen({ imageModel: "kling-4.0", imageQuality: "4k" }).imageQuality).toBe("4k")
    expect(resolveProjectGen({ imageModel: "kling-4.0", imageQuality: "8K" }).imageQuality).toBe("")
    expect(resolveProjectGen({ imageModel: "gemini-nano-banana-3", imageQuality: "8K" }).imageQuality).toBe("8K")
    expect(resolveProjectGen({ imageModel: "gemini-3-pro-image", imageQuality: "8K" }).imageQuality).toBe("")
  })

  test("chất lượng video giữ nguyên (phụ thuộc model video của máy, kiểm lúc dựng yêu cầu); chuỗi quá dài bị bỏ", () => {
    expect(resolveProjectGen({ videoResolution: "1080p" }).videoResolution).toBe("1080p")
    expect(resolveProjectGen({ videoResolution: "x".repeat(40) }).videoResolution).toBe("")
  })

  test("mergeGen ghép cài đặt của máy với thiết lập của dự án", () => {
    expect(mergeGen(DEFAULT_GEN_SETTINGS, DEFAULT_PROJECT_GEN)).toEqual(DEFAULT_GEN_CONFIG)
  })
})

describe("buildGenRequest", () => {
  test("video Kling: thân trung lập gồm model, lời nhắc đã cắt khoảng trắng, tỷ lệ, thời lượng; chưa chọn chất lượng thì không có resolution", () => {
    const built = buildGenRequest({ mode: "video", ratio: "3:4", duration: 10, prompt: "  một con mèo  " }, settings())
    expect(built.spec.provider).toBe("kling")
    expect(built.body).toEqual({ model: "kling-4.0", promptText: "một con mèo", ratio: "3:4", duration: 10 })
    expect(built.adjusted).toEqual([])
  })

  test("thời lượng lấy từ yêu cầu của Agent (không phải của dự án)", () => {
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 20, prompt: "x" }, settings()).body.duration).toBe(20)
  })

  test("thời lượng của Agent mà model không có → dùng thời lượng mặc định của model và ghi chú lại", () => {
    const built = buildGenRequest(
      { mode: "video", ratio: "16:9", duration: 30, prompt: "x" },
      settings({ videoModel: GEMINI_VIDEO })
    )
    expect(built.body.duration).toBe(10)
    expect(built.adjusted).toHaveLength(1)
    expect(built.adjusted[0]).toContain("30")
    expect(built.adjusted[0]).toContain("Gemini Omni 1.2 Flash")
  })

  test("chất lượng đã chọn được gửi dưới tên `resolution`; để trống thì không gửi", () => {
    const video = buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "x" }, settings({ videoResolution: "4k" }))
    expect(video.body.resolution).toBe("4k")
    const image = buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x" }, settings({ imageQuality: "8k" }))
    expect(image.body.resolution).toBe("8k")
    expect("resolution" in buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x" }, settings()).body).toBe(false)
  })

  test("chất lượng video của dự án mà model hiện tại không có → bỏ tham số, không gửi giá trị sai, có ghi chú", () => {
    const built = buildGenRequest(
      { mode: "video", ratio: "16:9", duration: 10, prompt: "x" },
      settings({ videoModel: GEMINI_VIDEO, videoResolution: "2k" })
    )
    expect("resolution" in built.body).toBe(false)
    expect(built.adjusted).toHaveLength(1)
    expect(built.adjusted[0]).toContain("2K") // nhãn của mức “2k” (tierValueLabel)
  })

  test("ảnh: dùng model ảnh của dự án, không có thời lượng", () => {
    const built = buildGenRequest(
      { mode: "image", ratio: "16:9", duration: 10, prompt: "x" },
      settings({ imageModel: "gemini-nano-banana-3", imageQuality: "2K" })
    )
    expect(built.spec.provider).toBe("gemini")
    expect(built.body).toEqual({ model: "gemini-nano-banana-3", promptText: "x", ratio: "16:9", resolution: "2K" })
  })

  test("describeGenRequest: một dòng model · tỷ lệ · thời lượng · chất lượng (không có lời nhắc)", () => {
    const built = buildGenRequest(
      { mode: "video", ratio: "9:16", duration: 5, prompt: "bí mật" },
      settings({ videoResolution: "1080p" })
    )
    const line = describeGenRequest(built)
    expect(line).toBe("Kling 4.0 · 9:16 · 5 giây · 1080p")
    expect(line).not.toContain("bí mật")
  })

  test("ảnh tham chiếu: đi vào `refs` (không vào body, để không lọt vào nhật ký); describeGenRequest nêu số ảnh", () => {
    const refs = [
      { id: "image_1", base64: "AAAA" },
      { id: "image_2", base64: "BBBB" },
    ]
    const built = buildGenRequest({ mode: "video", ratio: "3:4", duration: 5, prompt: "x", refs }, settings())
    expect(built.refs).toEqual(refs)
    expect(JSON.stringify(built.body)).not.toContain("AAAA")
    expect(describeGenRequest(built)).toBe("Kling 4.0 · 3:4 · 5 giây · 2 ảnh tham chiếu")
    expect(buildGenRequest({ mode: "video", ratio: "3:4", duration: 5, prompt: "x" }, settings()).refs).toEqual([])
  })

  test("ảnh tham chiếu: model chưa nối nhận ảnh (Gemini) hoặc quá số ảnh tối đa → báo trước, chưa gọi mạng", () => {
    const ref = { id: "image_1", base64: "AAAA" }
    expect(() =>
      buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: [ref] }, settings({ videoModel: GEMINI_VIDEO }))
    ).toThrow(GenInputError)
    const eleven = Array.from({ length: 11 }, (_, i) => ({ id: `image_${i + 1}`, base64: "AAAA" }))
    expect(() => buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs: eleven }, settings())).toThrow(
      /tối đa 10 ảnh tham chiếu/
    )
    const ten = eleven.slice(0, 10)
    expect(buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs: ten }, settings()).refs).toHaveLength(10)
  })

  test("tỷ lệ model không hỗ trợ → báo trước (kèm danh sách hỗ trợ và model khác dùng được), chưa gọi mạng", () => {
    let message = ""
    try {
      buildGenRequest({ mode: "video", ratio: "3:4", duration: 10, prompt: "x" }, settings({ videoModel: GEMINI_VIDEO }))
    } catch (error) {
      expect(error).toBeInstanceOf(GenInputError)
      message = (error as Error).message
    }
    expect(message).toContain("Gemini Omni 1.2 Flash")
    expect(message).toContain("16:9, 9:16")
    expect(message).toContain("3:4")
    expect(message).toContain("Kling 4.0")
  })

  test("lời nhắc vượt giới hạn của model → báo lỗi, ghi rõ độ dài và giới hạn; model không nêu giới hạn thì không chặn", () => {
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "a".repeat(11001) }, settings())).toThrow(GenInputError)
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "a".repeat(11000) }, settings())).not.toThrow()
    expect(() =>
      buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "a".repeat(50000) }, settings({ videoModel: GEMINI_VIDEO }))
    ).not.toThrow()
    try {
      buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "a".repeat(10001) }, settings())
    } catch (error) {
      expect((error as Error).message).toContain("10001")
      expect((error as Error).message).toContain("10000")
    }
  })

  test("model đã lưu không còn trong danh sách → báo lỗi rõ ràng", () => {
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "x" }, settings({ videoModel: "hailuo3" }))).toThrow(
      /hailuo3/
    )
  })
})

describe("gợi ý khi tỷ lệ không được hỗ trợ", () => {
  test("modelsSupportingRatio: 3:4 chỉ có Kling (video); 9:16 có cả Kling và Gemini Omni", () => {
    expect(modelsSupportingRatio("video", "3:4").map((m) => m.provider)).toEqual(["kling"])
    expect(modelsSupportingRatio("video", "9:16").map((m) => m.provider)).toEqual(["kling", "gemini"])
  })

  test("mọi tỷ lệ đều có ít nhất một model video và một model ảnh (gợi ý không bao giờ rỗng)", () => {
    for (const ratio of RATIOS) {
      expect(modelsSupportingRatio("video", ratio).length, ratio).toBeGreaterThan(0)
      expect(modelsSupportingRatio("image", ratio).length, ratio).toBeGreaterThan(0)
    }
  })

  test("ratioProblem: nêu tên model, các tỷ lệ dùng được và model khác có tỷ lệ này; không vướng thì null", () => {
    const gemini = findModel("video", GEMINI_VIDEO)
    expect(ratioProblem(gemini, "16:9")).toBeNull()
    expect(ratioProblem(undefined, "3:4")).toBeNull()
    expect(ratioProblem(gemini, "3:4")).toEqual({
      model: "Gemini Omni 1.2 Flash",
      supported: "16:9, 9:16",
      others: "Kling 4.0",
    })
  })
})
