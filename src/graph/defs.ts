import { lazyLabels, t, type MsgKey } from "../i18n"
import type { MediaKind, NodeKind, PortType } from "../types"

/**
 * `type` quyết định nối được với cổng nào; `look` (nếu có) chỉ đổi cách vẽ cổng và dây (icon + màu).
 * Cổng Agent → Tạo ảnh/video mang văn bản (lời nhắc) nhưng hiện icon ảnh/video: đó là đường dẫn tới kết quả ảnh/video.
 */
export type PortDef = { id: string; type: PortType; label: string; look?: PortType }

export type NodeDef = {
  label: string
  description: string
  icon: "image" | "text" | "agent" | "sparkle"
  /** Node gọn: chỉ một biểu tượng lớn, kích thước cố định (COMPACT_SIZE), không kéo giãn; nội dung chỉnh ở thẻ bên phải. */
  compact?: boolean
  inputs: readonly PortDef[]
  outputs: readonly PortDef[]
}

/** Node thường cùng một bề rộng; chỉ chiều cao là kéo giãn được (tay kéo ở mép dưới). */
export const NODE_WIDTH = 300
/** Cạnh của node gọn (vuông). */
export const COMPACT_SIZE = 132

/** Bề rộng của một loại node: node gọn hẹp hơn node thường. */
export function nodeWidth(kind: NodeKind): number {
  return NODE_DEFS[kind].compact ? COMPACT_SIZE : NODE_WIDTH
}

/** Góc trên-trái của node mới khi thả / chọn "thêm node" tại điểm `origin` (toạ độ canvas): căn giữa theo chiều ngang, tiêu đề nằm dưới con trỏ. */
export function spotUnderPointer(kind: NodeKind, origin: { x: number; y: number }): { x: number; y: number } {
  return { x: origin.x - nodeWidth(kind) / 2, y: origin.y - 24 }
}

/** Chiều cao tối thiểu khi kéo: nhỏ hơn nữa thì nội dung bị cắt. Gần bằng chiều cao tự nhiên của node. */
export const NODE_MIN_HEIGHT: Record<NodeKind, number> = {
  media: 140,
  prompt: 120,
  agent: COMPACT_SIZE,
  generate: 190,
}
export const NODE_MAX_HEIGHT = 1600

/** Định dạng đầu ra (Ảnh / Video): dùng chung cho node Tạo ảnh/video, hộp thoại tạo dự án và nhãn ở đảo tên. */
export const MODE_OPTIONS: ReadonlyArray<{ value: MediaKind; label: string }> = [
  {
    value: "image",
    get label() {
      return t("mode.image")
    },
  },
  {
    value: "video",
    get label() {
      return t("mode.video")
    },
  },
]
export const MODE_LABELS: Record<MediaKind, string> = lazyLabels({ image: "mode.image", video: "mode.video" })

export const PORT_TYPE_LABELS: Record<PortType, string> = lazyLabels({ media: "port.media", text: "port.text" })

// Nhãn và mô tả là getter: dịch theo ngôn ngữ lúc đọc. Đừng spread / sao chép các object này ở cấp module.
function port(id: string, type: PortType, labelKey: MsgKey, look?: PortType): PortDef {
  return {
    id,
    type,
    get label() {
      return t(labelKey)
    },
    ...(look ? { look } : {}),
  }
}

function nodeDef(
  labelKey: MsgKey,
  descKey: MsgKey,
  rest: Omit<NodeDef, "label" | "description">
): NodeDef {
  return {
    get label() {
      return t(labelKey)
    },
    get description() {
      return t(descKey)
    },
    ...rest,
  }
}

export const NODE_DEFS: Record<NodeKind, NodeDef> = {
  media: nodeDef("node.media.label", "node.media.desc", {
    icon: "image",
    inputs: [],
    outputs: [port("out", "media", "port.media")],
  }),
  prompt: nodeDef("node.prompt.label", "node.prompt.desc", {
    icon: "text",
    inputs: [],
    outputs: [port("out", "text", "port.text")],
  }),
  agent: nodeDef("node.agent.label", "node.agent.desc", {
    icon: "agent",
    compact: true,
    inputs: [port("refs", "media", "port.agent.refs"), port("text", "text", "port.agent.text")],
    outputs: [port("out", "text", "port.agent.out", "media")],
  }),
  generate: nodeDef("node.generate.label", "node.generate.desc", {
    icon: "sparkle",
    inputs: [port("text", "text", "port.generate.text", "media")],
    outputs: [port("out", "media", "port.generate.out")],
  }),
}

export function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().slice(0, 8)}`
}
