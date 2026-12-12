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
  maxRefVideosFor,
  mergeGen,
  modelsSupportingRatio,
  parseDuration,
  parseGenSettings,
  ratioProblem,
  refVideoVia,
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

  test("ảnh tham chiếu: quá số ảnh tối đa của model → báo trước, chưa gọi mạng (Kling 10, Nano Banana 14, Gemini Omni 6)", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `image_${i + 1}`, base64: "AAAA", mime: "image/png" as const }))
    expect(() => buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs: many(11) }, settings())).toThrow(
      /tối đa 10 ảnh tham chiếu/
    )
    expect(buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs: many(10) }, settings()).refs).toHaveLength(10)

    for (const imageModel of ["gemini-nano-banana-3", "gemini-3.1-flash-image", "gemini-3-pro-image"]) {
      const config = settings({ imageModel, imageQuality: "" })
      expect(() => buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs: many(15) }, config)).toThrow(
        /tối đa 14 ảnh tham chiếu/
      )
      expect(buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refs: many(14) }, config).refs).toHaveLength(14)
    }

    const omni = settings({ videoModel: GEMINI_VIDEO })
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: many(7) }, omni)).toThrow(
      /tối đa 6 ảnh tham chiếu/
    )
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: many(6) }, omni).refs).toHaveLength(6)
  })

  test("ảnh tham chiếu của Gemini: tổng dung lượng quá 15MB → báo trước (Kling không có giới hạn tổng này)", () => {
    // 4 triệu ký tự base64 ≈ 3MB mỗi ảnh; 6 ảnh ≈ 18MB > 15MB.
    const big = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `image_${i + 1}`, base64: "A".repeat(4_000_000), mime: "image/jpeg" as const }))
    const omni = settings({ videoModel: GEMINI_VIDEO })
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: big(6) }, omni)).toThrow(
      /tổng tối đa 15MB/
    )
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: big(4) }, omni).refs).toHaveLength(4)
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: big(6) }, settings()).refs).toHaveLength(6)
  })

  test("video tham chiếu bằng URL: đi vào `refVideos` (không vào body); describeGenRequest nêu số video, không lộ URL", () => {
    const refVideos = [{ id: "video_1", url: "https://cdn.example.com/a.mp4?sig=BIMAT" }]
    const built = buildGenRequest({ mode: "video", ratio: "3:4", duration: 5, prompt: "x", refVideos }, settings())
    expect(built.refVideos).toEqual(refVideos)
    expect(JSON.stringify(built.body)).not.toContain("BIMAT")
    const line = describeGenRequest(built)
    expect(line).toBe("Kling 4.0 · 3:4 · 5 giây · 1 video tham chiếu")
    expect(line).not.toContain("BIMAT")
    expect(buildGenRequest({ mode: "video", ratio: "3:4", duration: 5, prompt: "x" }, settings()).refVideos).toEqual([])
  })

  test("video tham chiếu bằng URL: model không nhận URL (Omni gửi trực tiếp, Kling Tạo ảnh) hoặc quá 5 video → báo trước, chưa gọi mạng", () => {
    const one = [{ id: "video_1", url: "https://cdn.example.com/a.mp4" }]
    expect(() =>
      buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refVideos: one }, settings({ videoModel: GEMINI_VIDEO }))
    ).toThrow(/Chưa nối video tham chiếu cho Gemini Omni 1.2 Flash/)
    expect(() => buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refVideos: one }, settings())).toThrow(
      GenInputError
    )
    const six = Array.from({ length: 6 }, (_, i) => ({ id: `video_${i + 1}`, url: `https://cdn.example.com/${i}.mp4` }))
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refVideos: six }, settings())).toThrow(
      /tối đa 5 video tham chiếu/
    )
    expect(
      buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refVideos: six.slice(0, 5) }, settings()).refVideos
    ).toHaveLength(5)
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

describe("video tham chiếu gửi trực tiếp (Gemini Omni)", () => {
  const omni = settings({ videoModel: GEMINI_VIDEO })
  const omniSpec = findModel("video", GEMINI_VIDEO)!
  const clip = (n: number, seconds = 2, base64 = "QUJD") => ({ id: `video_${n}`, base64, mime: "video/mp4" as const, seconds, bytes: 3 })

  test("cách gửi: Kling = URL, Omni = trực tiếp, model ảnh = chưa nối", () => {
    expect(refVideoVia(findModel("video", "kling-4.0")!)).toBe("url")
    expect(refVideoVia(omniSpec)).toBe("inline")
    expect(refVideoVia(findModel("image", "kling-4.0")!)).toBeNull()
    expect(refVideoVia(findModel("image", "gemini-nano-banana-3")!)).toBeNull()
  })

  test("số video tối đa theo thời lượng video đầu ra: 3–10 giây được 3, 11–15 giây chỉ 1 (đúng tài liệu Omni)", () => {
    for (const seconds of [3, 5, 8, 10]) expect(maxRefVideosFor(omniSpec, seconds)).toBe(3)
    expect(maxRefVideosFor(omniSpec, 15)).toBe(1)
    // Kling không phụ thuộc thời lượng.
    expect(maxRefVideosFor(findModel("video", "kling-4.0")!, 30)).toBe(5)
    // Model không nhận video thì 0.
    expect(maxRefVideosFor(findModel("image", "kling-4.0")!, 10)).toBe(0)
  })

  test("video gửi trực tiếp đi vào `refClips` (không vào body, không vào refVideos); describeGenRequest nêu số video, không lộ dữ liệu", () => {
    const built = buildGenRequest(
      { mode: "video", ratio: "16:9", duration: 5, prompt: "x", refClips: [clip(1, 2, "DULIEUBIMAT")] },
      omni
    )
    expect(built.refClips).toHaveLength(1)
    expect(built.refVideos).toEqual([])
    expect(JSON.stringify(built.body)).not.toContain("DULIEUBIMAT")
    const line = describeGenRequest(built)
    expect(line).toContain("1 video tham chiếu")
    expect(line).not.toContain("DULIEUBIMAT")
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x" }, omni).refClips).toEqual([])
  })

  test("quá 3 video khi video đầu ra 10 giây, quá 1 video khi 15 giây → báo trước kèm thời lượng", () => {
    const four = [1, 2, 3, 4].map((n) => clip(n))
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "x", refClips: four }, omni)).toThrow(
      /tối đa 3 video tham chiếu khi video đầu ra dài 10 giây/
    )
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 10, prompt: "x", refClips: four.slice(0, 3) }, omni).refClips).toHaveLength(3)
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 15, prompt: "x", refClips: four.slice(0, 2) }, omni)).toThrow(
      /tối đa 1 video tham chiếu khi video đầu ra dài 15 giây/
    )
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 15, prompt: "x", refClips: four.slice(0, 1) }, omni).refClips).toHaveLength(1)
  })

  test("thời lượng đầu ra bị đưa về giá trị model cho phép thì số video tối đa theo giá trị đã chỉnh", () => {
    // 30 giây không có ở Omni → mặc định 10 giây → được 3 video.
    const three = [1, 2, 3].map((n) => clip(n))
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 30, prompt: "x", refClips: three }, omni).refClips).toHaveLength(3)
  })

  test("video tham chiếu dài hơn 3 giây → báo trước (phòng khi bước chuẩn bị bị bỏ qua)", () => {
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refClips: [clip(1, 3.2)] }, omni)).toThrow(
      /dài 3.20 giây, tối đa 3 giây/
    )
    expect(buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refClips: [clip(1, 3)] }, omni).refClips).toHaveLength(1)
  })

  test("dung lượng gửi trực tiếp tính chung ảnh + video: vượt 15MB → báo trước", () => {
    const mb = (n: number) => "A".repeat(Math.ceil((n * 1024 * 1024 * 4) / 3))
    const image = { id: "image_1", base64: mb(10), mime: "image/png" as const }
    expect(() =>
      buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: [image], refClips: [clip(1, 2, mb(6))] }, omni)
    ).toThrow(/tổng tối đa 15MB/)
    expect(
      buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refs: [image], refClips: [clip(1, 2, mb(4))] }, omni).refClips
    ).toHaveLength(1)
  })

  test("Kling (nhận URL) và model ảnh không nhận video gửi trực tiếp", () => {
    expect(() => buildGenRequest({ mode: "video", ratio: "16:9", duration: 5, prompt: "x", refClips: [clip(1)] }, settings())).toThrow(
      /Chưa nối video tham chiếu cho Kling 4.0/
    )
    expect(() => buildGenRequest({ mode: "image", ratio: "1:1", duration: 10, prompt: "x", refClips: [clip(1)] }, settings())).toThrow(GenInputError)
  })
})
