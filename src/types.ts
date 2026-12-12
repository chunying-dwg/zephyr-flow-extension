import type { Edge, Node } from "@xyflow/react"

export const NODE_KINDS = ["media", "prompt", "agent", "generate"] as const
export type NodeKind = (typeof NODE_KINDS)[number]

export const RATIOS = ["1:1", "16:9", "9:16", "4:3", "3:4"] as const
export type Ratio = (typeof RATIOS)[number]

export type MediaKind = "image" | "video"

/**
 * Thiết lập sinh ảnh/video của cả dự án, chọn lúc tạo (không đổi được sau đó). Giá trị rỗng ở hai trường chất lượng nghĩa là
 * "không gửi tham số đó, để model dùng mặc định của nó". Model video KHÔNG nằm ở đây mà ở cài đặt của máy; khung (tỷ lệ) và
 * thời lượng video cũng không: mỗi Agent có riêng (xem `AgentNodeData`).
 */
export type ProjectGen = {
  /** Giá trị tham số chất lượng của model video (vd. `2k`); chỉ một số model có. */
  videoResolution: string
  imageModel: string
  /** Giá trị tham số chất lượng của model ảnh (vd. `high`); chỉ một số model có. */
  imageQuality: string
}

/**
 * Cài đặt cả dự án, chọn lúc tạo: định dạng là giá trị ban đầu của mọi node Tạo ảnh/video thêm vào sau;
 * `gen` là thiết lập sinh dùng cho mọi node của dự án. Bản lưu cũ chưa có `gen` thì dùng mặc định của từng model.
 * Khung và thời lượng KHÔNG ở đây: bản lưu cũ có `ratio` / `gen.videoDuration` thì được chuyển sang từng Agent khi đọc.
 */
export type ProjectDefaults = { mode: MediaKind; gen?: ProjectGen }
/** Mặc định của dự án mới (và dự án đầu tiên khi mở lần đầu, hoặc bản lưu không có `defaults`). */
export const DEFAULT_PROJECT: ProjectDefaults = { mode: "image" }

/** Kiểu cổng: chỉ nối được cổng cùng kiểu. `media` = ảnh hoặc video. */
export type PortType = "media" | "text"

/**
 * Trường chung của `data` mọi loại node. `disabled` = node đang TẮT: khi chạy dự án nó được coi như không có trong dự án (dây và nội dung vẫn giữ nguyên):
 * Lời nhắc / Ảnh / Video tắt thì không được gửi đi, Tạo ảnh/video tắt thì không nhận kết quả, Agent tắt thì không chạy.
 * Chỉ có khi `true`: node đang bật thì không có trường này (bản lưu cũ cũng vậy).
 */
export type NodeFlags = { disabled?: boolean }

export type MediaNodeData = NodeFlags & {
  assetId: string | null
  kind: MediaKind | null
  name: string
  /** Lúc file được thêm vào node (ms từ epoch). Bản lưu cũ không có trường này. */
  addedAt?: number
  /**
   * URL công khai của VIDEO tham chiếu (`kind` là "video", `assetId` là null). Kling chỉ nhận video qua URL (nó tự tải); Gemini Omni thì extension tải URL này
   * về rồi gửi trực tiếp. `name` là `host/đường/dẫn` của URL (không query) để hiện và ghi nhật ký. Video tải từ máy (`assetId`) chỉ gửi được cho model nhận video
   * trực tiếp (Gemini Omni); với Kling thì chỉ để xem.
   */
  url?: string
}
export type PromptNodeData = NodeFlags & { text: string }
/**
 * Agent: nơi render. Nhà cung cấp, model và khóa chọn ở thẻ Agent / Cài đặt API (là của máy, không nằm trong dự án);
 * khung (tỷ lệ) và thời lượng video là của TỪNG Agent: mọi node Tạo ảnh/video mà Agent này nối tới nhận đúng khung đó.
 */
export type AgentNodeData = NodeFlags & {
  ratio: Ratio
  /** Giây, chỉ dùng cho node Tạo video. Model video đang chọn không có giá trị này thì lúc chạy được đưa về giá trị hợp lệ gần nhất (có ghi nhật ký). */
  duration: number
}
/**
 * Khung và thời lượng của một Agent mới (cũng là giá trị khi đọc bản lưu thiếu / hỏng, và khung của node Tạo ảnh/video chưa nối Agent nào).
 * Khung mặc định là 9:16 (đứng) và khung của node Ảnh/Video cũng là 9:16 (`.dropzone` trong styles.css): hai khung này đi cùng nhau.
 * 10 giây là mặc định của cả hai model video hiện có.
 */
export const DEFAULT_AGENT_DATA: AgentNodeData = { ratio: "9:16", duration: 10 }
/**
 * Một ảnh tham chiếu đã chuẩn bị để gửi: `id` là tên để lời nhắc nhắc tới (`@image_1`); `base64` là dữ liệu JPEG/PNG TRẦN
 * (không có tiền tố `data:...;base64,`) và tuyệt đối không được ghi vào nhật ký, thông báo hay file xuất.
 * `mime` là định dạng thật của `base64` (Kling không cần, Gemini bắt buộc khai `mime_type` cho từng ảnh).
 */
export type RefMime = "image/jpeg" | "image/png"
export type RefImage = { id: string; base64: string; mime: RefMime }
/** Một video tham chiếu gửi bằng URL công khai: `id` là tên để lời nhắc nhắc tới (`@video_1`). URL có thể mang chữ ký nên không ghi vào nhật ký. */
export type RefVideo = { id: string; url: string }
/**
 * Một video tham chiếu gửi TRỰC TIẾP trong thân yêu cầu (Gemini Omni): extension tự tải / đọc video, đo thời lượng rồi nhúng base64.
 * `base64` là dữ liệu trần (không có tiền tố `data:`) và tuyệt đối không được ghi vào nhật ký, thông báo hay file xuất; `id` (`video_1`…) chỉ để nhật ký nêu tên
 * (Gemini không có cú pháp `@tên`). `seconds` là thời lượng đã đo, `bytes` là số byte sau khi giải mã.
 */
export type RefClipMime =
  | "video/mp4"
  | "video/mpeg"
  | "video/mpg"
  | "video/mov"
  | "video/avi"
  | "video/x-flv"
  | "video/webm"
  | "video/wmv"
  | "video/3gpp"
export type RefClip = { id: string; base64: string; mime: RefClipMime; seconds: number; bytes: number }
/** Ảnh/video đã sinh của node Tạo ảnh/video: nằm trong kho `assets` như file của node Ảnh/Video. Chưa sinh thì không có. */
export type GenerateResult = { assetId: string; kind: MediaKind }
/** Node nhận kết quả: không có khung riêng, khung là của Agent nối vào nó (xem `frameRatioOf`). */
export type GenerateNodeData = NodeFlags & { mode: MediaKind; result?: GenerateResult }

export type DataOf = {
  media: MediaNodeData
  prompt: PromptNodeData
  agent: AgentNodeData
  generate: GenerateNodeData
}

export type MediaNode = Node<MediaNodeData, "media">
export type PromptNode = Node<PromptNodeData, "prompt">
export type AgentNode = Node<AgentNodeData, "agent">
export type GenerateNode = Node<GenerateNodeData, "generate">
export type AppNode = MediaNode | PromptNode | AgentNode | GenerateNode
export type AppEdge = Edge

/** MIME tự đặt cho cú kéo từ bảng node vào canvas. */
export const NODE_MIME = "application/x-workflow-node"

export function isNodeKind(value: unknown): value is NodeKind {
  return typeof value === "string" && (NODE_KINDS as readonly string[]).includes(value)
}

export function isRatio(value: unknown): value is Ratio {
  return typeof value === "string" && (RATIOS as readonly string[]).includes(value)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}
