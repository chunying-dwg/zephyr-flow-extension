// Model nào nhận ảnh / video tham chiếu: dữ liệu để mục "Ảnh / video tham chiếu" trong Cài đặt API nói đúng theo model đang dùng (thay vì luôn nói về Kling).
// Nguồn sự thật là `GenModelSpec.maxRefImages` / `maxRefVideos` (cùng chỗ `buildGenRequest` kiểm lúc chạy), không lặp lại ở đây.

import type { MsgKey } from "../i18n"
import { findModel, type GenConfig, type GenModelSpec } from "./gen-models"

export type RefSupportKind = "both" | "images" | "videos" | "none"

export type RefSupport = {
  /** Số ảnh tham chiếu tối đa model nhận (0 = không nhận). */
  images: number
  /** Số video tham chiếu tối đa model nhận (0 = không nhận). */
  videos: number
  kind: RefSupportKind
}

export function refSupportOf(spec: GenModelSpec): RefSupport {
  const images = spec.maxRefImages ?? 0
  const videos = spec.maxRefVideos ?? 0
  const kind: RefSupportKind = images > 0 && videos > 0 ? "both" : images > 0 ? "images" : videos > 0 ? "videos" : "none"
  return { images, videos, kind }
}

/** Hai model sẽ dùng khi chạy: model video của máy và model ảnh của dự án (một Agent có thể nối tới cả hai loại node nhận). */
export function modelsInUse(config: GenConfig): { video: GenModelSpec | undefined; image: GenModelSpec | undefined } {
  return { video: findModel("video", config.videoModel), image: findModel("image", config.imageModel) }
}

/** Khóa dịch của các đoạn giới hạn theo hãng, chỉ từ model THỰC SỰ nhận loại này; bỏ trùng (hai model cùng hãng nói chung một đoạn). */
export function limitKeys(models: readonly (GenModelSpec | undefined)[], type: "image" | "video"): MsgKey[] {
  const keys: MsgKey[] = []
  for (const spec of models) {
    if (!spec) continue
    const accepts = type === "image" ? (spec.maxRefImages ?? 0) > 0 : (spec.maxRefVideos ?? 0) > 0
    const key = spec.refLimits?.[type]
    if (accepts && key && !keys.includes(key)) keys.push(key)
  }
  return keys
}
