// Model sinh ảnh / video của từng nhà cung cấp và cách đổi "lời nhắc + tỷ lệ của dự án" thành một yêu cầu trung lập. Toàn hàm thuần.
//
// Mỗi model thuộc đúng một nhà cung cấp (khóa API riêng, xem providers.ts). Yêu cầu ở đây là dạng TRUNG LẬP ({model, promptText, ratio,
// duration, resolution}); kling.ts / gemini.ts đổi nó sang dạng của từng API.
// CHỈ liệt kê model và giá trị tham số đã đối chiếu với tài liệu chính thức của hãng (Kling: https://kling.ai/document-api, Gemini:
// https://aistudio.google.com/docs, đọc 2026-12-11). Đừng thêm ID hay đổi giá trị theo trí nhớ: mỗi model có bộ tỷ lệ / thời lượng riêng,
// sai chỉ lộ ra khi API từ chối lúc chạy (và có model còn tính phí rồi mới báo lỗi). Thêm model mới = thêm một dòng ở đây + đọc đúng schema của nó.

import { t, type MsgKey } from "../i18n"
import { isRecord, RATIOS, type MediaKind, type ProjectGen, type Ratio, type RefClip, type RefImage, type RefVideo } from "../types"
import { base64Bytes, refsTotalBytes } from "./ref-images"
import type { ProviderId } from "./providers"

/** Một giá trị cho tham số chất lượng (độ phân giải) của model. Nhãn: chữ cố định (`label`) hoặc khóa dịch (`labelKey`). */
export type TierOption = { value: string; label?: string; labelKey?: MsgKey }

/**
 * Tham số chất lượng RIÊNG của model: độ phân giải (`resolution` của Kling và Gemini video, `image_size` của Gemini ảnh).
 * Bỏ trống thì không gửi và model dùng mặc định của nó. Tốn phí khác nhau theo mức (xem bảng giá của hãng).
 */
export type GenTier = { options: readonly TierOption[] }

export type GenModelSpec = {
  /** ID model đúng như tài liệu hãng viết (Kling: nằm trong đường dẫn; Gemini: trường `model`). */
  id: string
  label: string
  provider: ProviderId
  kind: MediaKind
  /** Độ dài tối đa của lời nhắc (đơn vị UTF-16, đúng cách đếm của `String.length`); `null` = tài liệu không nêu giới hạn. */
  maxPrompt: number | null
  /** Tỷ lệ của dự án → giá trị gửi lên. Tỷ lệ không có trong bảng = model không hỗ trợ. */
  ratios: Partial<Record<Ratio, string>>
  /** Chỉ video: các thời lượng (giây) cho chọn; đều nằm trong khoảng API cho phép. */
  durations?: readonly number[]
  defaultDuration?: number
  /** Tham số chất lượng riêng của model (xem `GenTier`). Không có = model không có tùy chọn chất lượng. */
  tier?: GenTier
  /** Số ảnh tham chiếu tối đa một lượt gửi được (theo tài liệu hãng). Không có = model chưa được nối để nhận ảnh tham chiếu. */
  maxRefImages?: number
  /** Số video tham chiếu tối đa một lượt gửi được (mức cao nhất; xem `maxRefVideosByDuration` nếu còn phụ thuộc thời lượng đầu ra). Không có = model chưa được nối để nhận video tham chiếu. */
  maxRefVideos?: number
  /** Cách gửi video tham chiếu: `url` (mặc định; hãng tự tải URL công khai, như Kling) hoặc `inline` (extension tải / đọc video rồi nhúng base64 vào thân yêu cầu, như Gemini Omni). */
  refVideoVia?: "url" | "inline"
  /** Thời lượng tối đa (giây) của MỖI video tham chiếu gửi trực tiếp (`inline`). */
  maxRefVideoSeconds?: number
  /** Số video tham chiếu tối đa theo thời lượng video đầu ra: mục đầu tiên có `upTo` ≥ thời lượng đầu ra thì dùng `max`. Không có = luôn `maxRefVideos`. */
  maxRefVideosByDuration?: readonly { upTo: number; max: number }[]
  /** Tổng dung lượng (byte, đã giải mã) tối đa của mọi ảnh VÀ video tham chiếu gửi trực tiếp trong một lượt. Chỉ đặt cho hãng gửi trực tiếp trong thân yêu cầu (Gemini). */
  maxRefBytes?: number
  /** Khóa dịch của đoạn giới hạn riêng của hãng cho ảnh / video tham chiếu (hiện trong Cài đặt API, mục Ảnh / video tham chiếu). Chỉ đặt cho loại model nhận. */
  refLimits?: { image?: MsgKey; video?: MsgKey }
}

const ALL_ASPECTS = {
  "1:1": "1:1",
  "16:9": "16:9",
  "9:16": "9:16",
  "4:3": "4:3",
  "3:4": "3:4",
} as const

/** Danh sách độ phân giải của một model; nhãn viết hoa chữ K (2k → 2K), giữ nguyên chữ p (720p). */
const RES = (...values: string[]): GenTier => ({
  options: values.map((value) => ({ value, label: value.replace(/k$/, "K") })),
})

/**
 * Gemini gửi ảnh tham chiếu trực tiếp (base64) trong thân yêu cầu. Tài liệu hãng nêu giới hạn 20MB cho cả yêu cầu khi gửi trực tiếp (các trang khác nêu số lớn
 * hơn, không thống nhất) nên lấy số thấp để báo trước thay vì để hãng từ chối: base64 phình thêm 1/3 nên dữ liệu ảnh tối đa 15MB ≈ 20MB trong thân yêu cầu.
 */
const GEMINI_MAX_REF_BYTES = 15 * 1024 * 1024

export const VIDEO_MODELS: readonly GenModelSpec[] = [
  {
    id: "kling-4.0",
    label: "Kling 4.0",
    provider: "kling",
    kind: "video",
    maxPrompt: 11000,
    ratios: ALL_ASPECTS,
    durations: [3, 5, 8, 10, 15, 20, 30],
    defaultDuration: 10,
    tier: RES("720p", "1080p", "4k"),
    maxRefImages: 10,
    maxRefVideos: 5,
    refLimits: { image: "refs.limits.klingImage", video: "refs.limits.klingVideo" },
  },
  {
    id: "gemini-omni-1.2-flash",
    label: "Gemini Omni 1.2 Flash",
    provider: "gemini",
    kind: "video",
    maxPrompt: null,
    ratios: { "16:9": "16:9", "9:16": "9:16" },
    durations: [3, 5, 8, 10, 15],
    defaultDuration: 10,
    tier: RES("360p", "720p", "1080p", "4k"),
    maxRefImages: 6,
    maxRefVideos: 3,
    refVideoVia: "inline",
    maxRefVideoSeconds: 3,
    // Tài liệu Omni: video đầu ra 3–10 giây nhận tối đa 3 video tham chiếu, 11–15 giây chỉ 1; mỗi video tối đa 3 giây.
    maxRefVideosByDuration: [
      { upTo: 10, max: 3 },
      { upTo: 15, max: 1 },
    ],
    maxRefBytes: GEMINI_MAX_REF_BYTES,
    refLimits: { image: "refs.limits.geminiOmniImage", video: "refs.limits.geminiOmniVideo" },
  },
]

export const IMAGE_MODELS: readonly GenModelSpec[] = [
  {
    id: "kling-4.0",
    label: "Kling Image 4.0",
    provider: "kling",
    kind: "image",
    maxPrompt: 10000,
    ratios: ALL_ASPECTS,
    tier: RES("2k", "4k", "8k"),
    maxRefImages: 10,
    refLimits: { image: "refs.limits.klingImage" },
  },
  {
    id: "gemini-nano-banana-3",
    label: "Nano Banana 3",
    provider: "gemini",
    kind: "image",
    maxPrompt: null,
    ratios: ALL_ASPECTS,
    tier: RES("1K", "2K", "4K", "8K"),
    maxRefImages: 14,
    maxRefBytes: GEMINI_MAX_REF_BYTES,
    refLimits: { image: "refs.limits.nanoBananaImage" },
  },
  {
    id: "gemini-3.1-flash-image",
    label: "Nano Banana 2",
    provider: "gemini",
    kind: "image",
    maxPrompt: null,
    ratios: ALL_ASPECTS,
    tier: RES("1K", "2K", "4K"),
    maxRefImages: 14,
    maxRefBytes: GEMINI_MAX_REF_BYTES,
    refLimits: { image: "refs.limits.nanoBananaImage" },
  },
  {
    id: "gemini-3-pro-image",
    label: "Nano Banana Pro",
    provider: "gemini",
    kind: "image",
    maxPrompt: null,
    ratios: ALL_ASPECTS,
    tier: RES("1K", "2K", "4K"),
    maxRefImages: 14,
    maxRefBytes: GEMINI_MAX_REF_BYTES,
    refLimits: { image: "refs.limits.nanoBananaProImage" },
  },
]

export function modelsOf(kind: MediaKind): readonly GenModelSpec[] {
  return kind === "video" ? VIDEO_MODELS : IMAGE_MODELS
}

export function findModel(kind: MediaKind, id: string): GenModelSpec | undefined {
  return modelsOf(kind).find((spec) => spec.id === id)
}

/** Lựa chọn của máy này (không phải của dự án): lưu riêng như khóa API, không nằm trong dự án hay file xuất. */
export type GenSettings = {
  videoModel: string
}

const FIRST_VIDEO = VIDEO_MODELS[0] as GenModelSpec
const FIRST_IMAGE = IMAGE_MODELS[0] as GenModelSpec

/** Mặc định: model đầu danh sách (Kling) cho cả video lẫn ảnh; Kling nhận đủ 5 tỷ lệ của dự án (mặc định của dự án là 3:4). */
export const DEFAULT_GEN_SETTINGS: GenSettings = {
  videoModel: FIRST_VIDEO.id,
}

/** Thiết lập sinh ban đầu của dự án mới (và của dự án cũ chưa có `gen`): mặc định riêng của từng model, không gửi tham số chất lượng. */
export const DEFAULT_PROJECT_GEN: ProjectGen = {
  videoResolution: "",
  imageModel: FIRST_IMAGE.id,
  imageQuality: "",
}

/** Mọi thứ cần để dựng một yêu cầu: cài đặt của máy + thiết lập của dự án đang mở. */
export type GenConfig = GenSettings & ProjectGen

export const DEFAULT_GEN_CONFIG: GenConfig = { ...DEFAULT_GEN_SETTINGS, ...DEFAULT_PROJECT_GEN }

export function mergeGen(settings: GenSettings, gen: ProjectGen): GenConfig {
  return { ...settings, ...gen }
}

/** Đọc thời lượng (giây) từ dữ liệu không tin cậy: số nguyên dương hợp lý, không thì `undefined` (người gọi tự chọn mặc định). */
export function parseDuration(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isInteger(raw) && raw > 0 && raw <= 3600 ? raw : undefined
}

/** Đưa thời lượng về một giá trị model đó cho phép (đổi model thì thời lượng cũ có thể không còn hợp lệ). */
export function fitDuration(spec: GenModelSpec, duration: number): number {
  const allowed = spec.durations ?? []
  if (allowed.includes(duration)) return duration
  return spec.defaultDuration ?? allowed[0] ?? duration
}

/** Cách model gửi video tham chiếu; `null` = chưa nối để nhận video. */
export function refVideoVia(spec: GenModelSpec): "url" | "inline" | null {
  return (spec.maxRefVideos ?? 0) > 0 ? (spec.refVideoVia ?? "url") : null
}

/** Số video tham chiếu model nhận được khi video đầu ra dài `duration` giây (có model giảm số này khi video đầu ra dài hơn). */
export function maxRefVideosFor(spec: GenModelSpec, duration: number): number {
  const base = spec.maxRefVideos ?? 0
  const steps = spec.maxRefVideosByDuration
  if (!steps || steps.length === 0) return base
  const step = steps.find((entry) => duration <= entry.upTo)
  return Math.min(base, step ? step.max : Math.min(...steps.map((entry) => entry.max)))
}

export function tierOption(spec: GenModelSpec, value: string): TierOption | undefined {
  return spec.tier?.options.find((option) => option.value === value)
}

/** Chữ hiển thị của một giá trị chất lượng. */
export function tierLabel(option: TierOption): string {
  if (option.labelKey) return t(option.labelKey)
  return option.label ?? option.value
}

/** Nhãn của một giá trị chất lượng khi không biết model nào (tìm trong mọi model); không thấy thì trả nguyên giá trị. */
export function tierValueLabel(value: string): string {
  for (const spec of [...VIDEO_MODELS, ...IMAGE_MODELS]) {
    const option = tierOption(spec, value)
    if (option) return tierLabel(option)
  }
  return value
}

/** Đọc cài đặt của máy từ kho (unknown): ID lạ (kể cả model của dịch vụ đã bỏ), kiểu sai đều rơi về mặc định. Trường của bản cũ bị bỏ. */
export function parseGenSettings(raw: unknown): GenSettings {
  const source = isRecord(raw) ? raw : {}
  const video =
    typeof source.videoModel === "string" ? findModel("video", source.videoModel) : undefined
  return { videoModel: (video ?? FIRST_VIDEO).id }
}

/**
 * Đọc thiết lập sinh của dự án (từ bản lưu hoặc hộp thoại): thiếu hay lạ thì dùng mặc định. Chất lượng của model ảnh phải thuộc model ảnh
 * đã chọn (đổi model thì chất lượng cũ bị bỏ). Chất lượng của video để nguyên: nó phụ thuộc model video của máy, kiểm lúc dựng yêu cầu.
 */
export function resolveProjectGen(raw: unknown): ProjectGen {
  const source = isRecord(raw) ? raw : {}
  const image =
    (typeof source.imageModel === "string" ? findModel("image", source.imageModel) : undefined) ?? FIRST_IMAGE
  const quality = typeof source.imageQuality === "string" ? source.imageQuality : ""
  const resolution = typeof source.videoResolution === "string" ? source.videoResolution : ""
  return {
    videoResolution: resolution.length <= 32 ? resolution : "",
    imageModel: image.id,
    imageQuality: tierOption(image, quality) ? quality : "",
  }
}

/**
 * Yêu cầu TRUNG LẬP: kling.ts / gemini.ts đổi sang dạng của từng API. Chỉ chứa trường đã được tài liệu xác nhận cho model đó:
 * `model`, `promptText`, `ratio` (giá trị theo bảng `ratios`), và `duration` (giây, chỉ video) / `resolution` nếu có.
 * `adjusted`: những chỗ thiết lập của dự án không khớp model đang dùng nên bị đổi / bỏ (đã dịch, để ghi vào nhật ký).
 */
export type GenRequest = {
  spec: GenModelSpec
  body: Record<string, string | number | boolean>
  adjusted: string[]
  /** Ảnh tham chiếu kèm theo (rỗng = chỉ lời nhắc). Nằm ngoài `body` để không lọt vào nhật ký cùng các thông số gửi. */
  refs: RefImage[]
  /** Video tham chiếu bằng URL kèm theo (rỗng = không có). Cũng nằm ngoài `body`: URL có thể mang chữ ký nên không ghi vào nhật ký. */
  refVideos: RefVideo[]
  /** Video tham chiếu gửi trực tiếp (base64) kèm theo (rỗng = không có). Nằm ngoài `body` như ảnh: dữ liệu không bao giờ vào nhật ký. */
  refClips: RefClip[]
}

/** Đầu vào chưa đủ điều kiện gửi (lời nhắc quá dài, model không hỗ trợ tỷ lệ): báo trước khi gọi mạng, chưa tốn gì. */
export class GenInputError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "GenInputError"
  }
}

export function supportedRatios(spec: GenModelSpec): Ratio[] {
  return RATIOS.filter((ratio) => spec.ratios[ratio] !== undefined)
}

/**
 * Model đang dùng không hỗ trợ tỷ lệ `ratio` thì trả về thông tin để báo người dùng (tên model, các tỷ lệ model đó hỗ trợ, và các
 * model khác có tỷ lệ này); không thì `null`. Hướng sửa đầu tiên là đổi tỷ lệ — người dùng có thể đã gắn với model này —
 * nên thông báo nêu các tỷ lệ dùng được trước, đổi model chỉ là hướng thứ hai.
 */
export function ratioProblem(
  spec: GenModelSpec | undefined,
  ratio: Ratio
): { model: string; supported: string; others: string } | null {
  if (!spec || spec.ratios[ratio] !== undefined) return null
  return {
    model: spec.label,
    supported: supportedRatios(spec).join(", "),
    others: modelsSupportingRatio(spec.kind, ratio).map((m) => m.label).join(", "),
  }
}

/** Các model của loại `kind` có hỗ trợ tỷ lệ `ratio` (để gợi ý đổi sang model nào khi model đang chọn không hỗ trợ). */
export function modelsSupportingRatio(kind: MediaKind, ratio: Ratio): GenModelSpec[] {
  return (kind === "video" ? VIDEO_MODELS : IMAGE_MODELS).filter((spec) => spec.ratios[ratio] !== undefined)
}

/** Thêm tham số chất lượng vào thân yêu cầu nếu người dùng đã chọn và model đó hỗ trợ đúng giá trị; không thì bỏ và ghi lại lý do. */
function applyTier(spec: GenModelSpec, value: string, body: GenRequest["body"], adjusted: string[]): void {
  if (value === "") return
  if (spec.tier && tierOption(spec, value)) {
    body.resolution = value
    return
  }
  adjusted.push(t("gen.tierDropped", { model: spec.label, value: tierValueLabel(value) }))
}

export function buildGenRequest(
  job: {
    mode: MediaKind
    ratio: Ratio
    duration: number
    prompt: string
    refs?: readonly RefImage[]
    refVideos?: readonly RefVideo[]
    refClips?: readonly RefClip[]
  },
  config: GenConfig
): GenRequest {
  const id = job.mode === "video" ? config.videoModel : config.imageModel
  const spec = findModel(job.mode, id)
  if (!spec) throw new GenInputError(t("gen.unknownModel", { model: id }))

  const prompt = job.prompt.trim()
  if (spec.maxPrompt !== null && prompt.length > spec.maxPrompt) {
    throw new GenInputError(
      t("gen.promptTooLong", { n: prompt.length, max: spec.maxPrompt, model: spec.label })
    )
  }
  const ratio = spec.ratios[job.ratio]
  if (ratio === undefined) {
    const others = modelsSupportingRatio(spec.kind, job.ratio).map((m) => m.label).join(", ")
    throw new GenInputError(
      `${t("gen.ratioUnsupported", {
        model: spec.label,
        ratio: job.ratio,
        list: supportedRatios(spec).join(", "),
      })}. ${t("gen.ratioAlternatives", { ratio: job.ratio, list: others })}`
    )
  }

  // Thời lượng đầu ra thật sự gửi đi (có thể bị đưa về giá trị model cho phép): số video tham chiếu tối đa phụ thuộc vào nó.
  const outDuration = spec.kind === "video" ? fitDuration(spec, job.duration) : undefined
  const refs = [...(job.refs ?? [])]
  const refClips = [...(job.refClips ?? [])]
  if (refs.length > 0) {
    const max = spec.maxRefImages ?? 0
    if (max === 0) throw new GenInputError(t("gen.refsUnsupported", { model: spec.label }))
    if (refs.length > max) throw new GenInputError(t("gen.refsTooMany", { model: spec.label, max, n: refs.length }))
  }
  // Dung lượng gửi trực tiếp tính chung ảnh + video (cùng nằm trong một thân yêu cầu).
  const total = refsTotalBytes(refs) + refClips.reduce((sum, clip) => sum + base64Bytes(clip.base64), 0)
  if (spec.maxRefBytes !== undefined && total > spec.maxRefBytes) {
    throw new GenInputError(
      t("gen.refsTooBig", {
        model: spec.label,
        max: Math.floor(spec.maxRefBytes / 1024 / 1024),
        mb: (total / 1024 / 1024).toFixed(1),
      })
    )
  }
  const refVideos = [...(job.refVideos ?? [])]
  const via = refVideoVia(spec)
  if (refVideos.length > 0) {
    if (via !== "url") throw new GenInputError(t("gen.refVideosUnsupported", { model: spec.label }))
    const max = spec.maxRefVideos ?? 0
    if (refVideos.length > max) {
      throw new GenInputError(t("gen.refVideosTooMany", { model: spec.label, max, n: refVideos.length }))
    }
  }
  if (refClips.length > 0) {
    if (via !== "inline") throw new GenInputError(t("gen.refVideosUnsupported", { model: spec.label }))
    const max = maxRefVideosFor(spec, outDuration ?? job.duration)
    if (refClips.length > max) {
      throw new GenInputError(
        t("gen.refVideosTooManyFor", { model: spec.label, max, n: refClips.length, duration: outDuration ?? job.duration })
      )
    }
    const limit = spec.maxRefVideoSeconds
    const tooLong = limit === undefined ? undefined : refClips.find((clip) => clip.seconds > limit)
    if (tooLong && limit !== undefined) {
      throw new GenInputError(t("gen.refClipTooLong", { model: spec.label, seconds: tooLong.seconds.toFixed(2), max: limit }))
    }
  }

  const body: GenRequest["body"] = { model: spec.id, promptText: prompt, ratio }
  const adjusted: string[] = []
  if (spec.kind === "video" && outDuration !== undefined) {
    const duration = outDuration
    if (duration !== job.duration) {
      adjusted.push(t("gen.durationAdjusted", { model: spec.label, from: job.duration, to: duration }))
    }
    body.duration = duration
    applyTier(spec, config.videoResolution, body, adjusted)
  } else {
    applyTier(spec, config.imageQuality, body, adjusted)
  }
  return { spec, body, adjusted, refs, refVideos, refClips }
}

/** Một dòng cho nhật ký: model + các thông số thật sự được gửi (không kèm lời nhắc). */
export function describeGenRequest(request: GenRequest): string {
  const { spec, body } = request
  const parts: string[] = [spec.label, String(body.ratio)]
  if (typeof body.duration === "number") parts.push(t("gen.seconds", { n: body.duration }))
  if (request.refs.length > 0) parts.push(t("gen.refsN", { n: request.refs.length }))
  if (request.refVideos.length > 0) parts.push(t("gen.refVideosN", { n: request.refVideos.length }))
  if (request.refClips.length > 0) parts.push(t("gen.refVideosN", { n: request.refClips.length }))
  const chosen = body.resolution
  if (typeof chosen === "string") {
    const option = tierOption(spec, chosen)
    parts.push(option ? tierLabel(option) : chosen)
  }
  return parts.join(" · ")
}
