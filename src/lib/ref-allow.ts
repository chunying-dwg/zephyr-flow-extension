// Chặn thêm VIDEO vào node Ảnh/Video khi model sẽ nhận nó không nhận video tham chiếu (ví dụ model ảnh Nano Banana / Kling Image).
// Không chặn thì người dùng thêm xong, nối dây, bấm Chạy rồi mới nghe "chưa nối video tham chiếu" (xem `buildGenRequest`), tốn thời gian chứ không tốn phí.
//
// Video của node này có thể tới model nào:
//  1. Node đã nối vào cổng tham chiếu của Agent mà Agent đó có nối tới node Tạo ảnh/video → các node nhận đó.
//  2. Chưa nối (node mới thả / dán vào) → mọi node Tạo ảnh/video đang bật của dự án.
//  3. Dự án chưa có node Tạo ảnh/video nào → định dạng mặc định của dự án (`defaults.mode`), vì node Tạo ảnh/video mới sẽ lấy theo đó.
// Mỗi chế độ ứng với MỘT model: video → model video của máy, ảnh → model ảnh của dự án (cùng cách engine chọn lúc chạy).
// Chỉ chặn khi KHÔNG model nào trong số đó nhận video; model lạ (id không có trong danh sách) thì không chặn, để lúc chạy báo "model không có trong danh sách".
// Hàm thuần ở trên, phần đọc cài đặt / đồ thị thật ở `checkVideoRef`.

import { isNodeDisabled } from "../graph/disabled"
import { t } from "../i18n"
import { useWorkflow } from "../store"
import type { AppEdge, AppNode, MediaKind } from "../types"
import { findModel, mergeGen, resolveProjectGen, type GenConfig } from "./gen-models"
import { refSupportOf } from "./ref-support"
import { loadGenSettings } from "./storage"

export type RefusedModel = { kind: MediaKind; label: string }

export type VideoRefVerdict = { ok: true } | { ok: false; models: RefusedModel[] }

/** Hàm kiểm tra (đổi được khi kiểm thử). `mediaId` = node sắp nhận video; chưa có node (đang tạo mới) thì bỏ trống. */
export type VideoRefCheck = (mediaId?: string) => Promise<VideoRefVerdict>

/** Các chế độ (ảnh / video) của node Tạo ảnh/video mà video của node `mediaId` có thể tới; không trùng, theo thứ tự gặp. Xem đầu file. */
export function renderModesFor(
  nodes: readonly AppNode[],
  edges: readonly AppEdge[],
  mediaId: string | undefined,
  defaultMode: MediaKind
): MediaKind[] {
  const unique = (modes: Iterable<MediaKind>): MediaKind[] => [...new Set(modes)]
  const enabledGenerate = nodes.filter((n) => n.type === "generate" && !isNodeDisabled(n))

  if (mediaId !== undefined) {
    const agents = new Set(
      edges
        .filter((e) => e.source === mediaId && e.targetHandle === "refs")
        .map((e) => e.target)
        .filter((id) => {
          const node = nodes.find((n) => n.id === id)
          return node?.type === "agent" && !isNodeDisabled(node)
        })
    )
    const fed: MediaKind[] = []
    for (const edge of edges) {
      if (!agents.has(edge.source)) continue
      const target = enabledGenerate.find((n) => n.id === edge.target)
      if (target?.type === "generate") fed.push(target.data.mode)
    }
    if (fed.length > 0) return unique(fed)
  }

  const all = enabledGenerate.flatMap((n) => (n.type === "generate" ? [n.data.mode] : []))
  return all.length > 0 ? unique(all) : [defaultMode]
}

/** Video có thêm được không, nếu nó sẽ tới các model ứng với `modes`? Không thêm được khi mọi model đã biết đều không nhận video. */
export function videoRefVerdict(config: GenConfig, modes: readonly MediaKind[]): VideoRefVerdict {
  const refused: RefusedModel[] = []
  for (const kind of modes) {
    const spec = findModel(kind, kind === "video" ? config.videoModel : config.imageModel)
    if (spec === undefined) return { ok: true } // model lạ: để lúc chạy báo, không chặn nhầm
    if (refSupportOf(spec).videos > 0) return { ok: true }
    refused.push({ kind, label: spec.label })
  }
  return refused.length > 0 ? { ok: false, models: refused } : { ok: true }
}

/** Câu báo lỗi: nêu tên model từ chối và hai cách đi tiếp. Không chứa gì khác ngoài tên model. */
export function describeVideoRefusal(verdict: Extract<VideoRefVerdict, { ok: false }>): string {
  const models = verdict.models.map((m) => `${m.label} (${t(`mode.${m.kind}`)})`).join(", ")
  return t("media.video.refused", { models })
}

/** Kiểm tra với dữ liệu thật: nối dây và model của dự án đang mở + model video của máy. Không đọc được cài đặt thì coi như được (không chặn nhầm). */
export const checkVideoRef: VideoRefCheck = async (mediaId) => {
  try {
    const { nodes, edges, defaults } = useWorkflow.getState()
    const config = mergeGen(await loadGenSettings(), resolveProjectGen(defaults.gen))
    return videoRefVerdict(config, renderModesFor(nodes, edges, mediaId, defaults.mode))
  } catch {
    return { ok: true }
  }
}
