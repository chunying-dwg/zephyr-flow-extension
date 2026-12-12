// Dán URL ảnh / video thẳng vào canvas (Ctrl/⌘ + V), thay cho hộp thoại "Thêm ảnh / video" đã bỏ.
//  - Chữ vừa dán phải là MỘT URL (một dòng, có `scheme://`); không phải URL thì bỏ qua để Ctrl+V không bị cướp (ô nhập vẫn tự xử lý).
//  - Đích: đúng một node Ảnh/Video đang chọn VÀ còn trống thì điền vào đó; còn lại tạo node Ảnh/Video mới trong vùng đang nhìn thấy.
//    Node đang có nội dung không bị ghi đè (muốn thay thì dùng "Đổi file" hoặc xóa rồi dán), vì dán nhầm lên node đang chọn là chuyện dễ xảy ra.
//  - Video (đuôi .mp4 / .mov / .webm …): chỉ lưu URL, không tải về (Kling chỉ nhận URL; Gemini Omni được extension tải lúc chạy).
//    Còn lại: tải ảnh về, thu nhỏ rồi lưu trong dự án (xem `loadImageFromUrl`). Máy chủ trả về `video/*` cho link không có đuôi thì chuyển sang lưu URL video.
//  - Video chỉ được thêm khi model sẽ nhận nó nhận video tham chiếu (xem `ref-allow.ts`); không thì báo lỗi, không tạo node, không ghi đè node đang chọn.
// Mọi thông báo chỉ nêu tên miền, không bao giờ nêu cả URL (có thể mang chữ ký).
// Phần phụ thuộc mạng / model nhận qua `PasteDeps` để kiểm thử bằng bản giả.

import { t } from "../i18n"
import { useWorkflow } from "../store"
import { toast } from "../ui/toast"
import { mergeGen, refVideoVia, resolveProjectGen } from "./gen-models"
import { ImageUrlError, describeImageUrlError, loadImageFromUrl } from "./image-url"
import { checkVideoRef, describeVideoRefusal, type VideoRefCheck } from "./ref-allow"
import { modelsInUse } from "./ref-support"
import { hasKlingVideoExtension, parseRefVideoUrl, type VideoUrlProblem } from "./ref-videos"
import { loadGenSettings } from "./storage"

/** Lý do không dùng được URL (không có "empty": chữ trống thì không phải URL, `readPastedUrl` trả null). */
export type PastedUrl = { ok: true; url: string } | { ok: false; reason: Exclude<VideoUrlProblem, "empty"> }

/**
 * Chữ dán vào có phải URL không. `null` = không phải (nhiều dòng, có khoảng trắng, không có `scheme://`): bỏ qua, không báo lỗi.
 * Đã có dạng URL mà không dùng được (scheme lạ, có user:pass@, quá dài…) thì trả về lý do để báo.
 */
export function readPastedUrl(text: string): PastedUrl | null {
  const trimmed = text.trim()
  if (trimmed === "" || /\s/.test(trimmed)) return null
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) return null
  const parsed = parseRefVideoUrl(trimmed)
  if (parsed.ok) return parsed
  return { ok: false, reason: parsed.reason === "empty" ? "invalid" : parsed.reason }
}

/** Đường dẫn có đuôi video thường gặp không (bỏ query / fragment). Chỉ là gợi ý để khỏi tải cả video về chỉ để biết nó không phải ảnh. */
export function looksLikeVideoUrl(url: string): boolean {
  try {
    return /\.(mp4|mov|m4v|webm|mkv|avi)$/i.test(new URL(url).pathname)
  } catch {
    return false
  }
}

/** id node Ảnh/Video đang được chọn (đúng một node) và còn trống; không thì undefined. */
export function emptySelectedMediaId(): string | undefined {
  const selected = useWorkflow.getState().nodes.filter((node) => node.selected)
  const only = selected.length === 1 ? selected[0] : undefined
  if (only?.type !== "media") return undefined
  return only.data.assetId || only.data.url ? undefined : only.id
}

export type PasteDeps = {
  loadImage: typeof loadImageFromUrl
  /** Model video đang dùng gửi nội dung video trực tiếp (Gemini Omni) thay vì URL (Kling)? Chưa rõ thì false. */
  videoSentInline: () => Promise<boolean>
  /** Video có thêm được vào node này không, theo model sẽ nhận nó (xem `ref-allow.ts`)? */
  checkVideo: VideoRefCheck
}

async function videoSentInline(): Promise<boolean> {
  try {
    // Model video là cài đặt của máy, model ảnh là của dự án đang mở (cùng cách `GenSetup` gộp).
    const settings = await loadGenSettings()
    const config = mergeGen(settings, resolveProjectGen(useWorkflow.getState().defaults.gen))
    const video = modelsInUse(config).video
    return video ? refVideoVia(video) === "inline" : false
  } catch {
    return false // không đọc được cài đặt thì coi như chưa rõ: nhắc về đuôi file cho chắc
  }
}

export const browserPasteDeps: PasteDeps = { loadImage: loadImageFromUrl, videoSentInline, checkVideo: checkVideoRef }

function hostOf(url: string): string {
  try {
    return new URL(url).host
  } catch {
    return ""
  }
}

/**
 * Thêm ảnh / video từ URL vào node (xem đầu file). `createNode` tạo node Ảnh/Video mới và trả về id; chỉ gọi khi thật sự cần node mới
 * (tải ảnh xong, không tạo node rồi bỏ đó nếu tải lỗi).
 */
export async function addMediaFromUrl(
  url: string,
  createNode: () => string,
  deps: PasteDeps = browserPasteDeps
): Promise<void> {
  const target = emptySelectedMediaId()
  // Đích có thể đã bị xóa trong lúc tải: khi đó tạo node mới thay vì mất ảnh.
  const place = (attach: (id: string) => void): string => {
    const live =
      target !== undefined &&
      useWorkflow.getState().nodes.some((node) => node.id === target && node.type === "media")
    const id = live ? target : createNode()
    attach(id)
    return id
  }

  async function placeVideo(): Promise<void> {
    // Hỏi model trước khi tạo node: bị từ chối thì không để lại node rỗng, cũng không ghi đè node đang chọn.
    const verdict = await deps.checkVideo(target)
    if (!verdict.ok) {
      toast(describeVideoRefusal(verdict), "error", undefined, target)
      return
    }
    const id = place((nodeId) => useWorkflow.getState().attachVideoUrl(nodeId, url))
    // Gợi ý đuôi .mp4 / .mov là của Kling; model gửi video trực tiếp nhận dạng định dạng lúc tải về.
    if (!hasKlingVideoExtension(url) && !(await deps.videoSentInline()))
      toast(t("media.url.noExt"), "info", undefined, id)
  }

  if (looksLikeVideoUrl(url)) {
    await placeVideo()
    return
  }

  toast(t("media.imageUrl.fetching", { host: hostOf(url) }), "info")
  try {
    const loaded = await deps.loadImage(url)
    place((id) =>
      useWorkflow
        .getState()
        .attachMedia(id, { dataUrl: loaded.dataUrl, kind: "image", name: loaded.name })
    )
  } catch (error) {
    if (
      error instanceof ImageUrlError &&
      error.reason === "notImage" &&
      error.detail.video === true
    ) {
      await placeVideo()
      return
    }
    toast(describeImageUrlError(error), "error")
  }
}

/**
 * Xử lý chữ vừa dán. Trả về true nếu đó là URL (đã nhận việc: người gọi nên chặn hành vi mặc định của sự kiện dán),
 * false nếu không phải URL (không đụng gì). Việc tải chạy nền, lỗi được báo bằng toast.
 */
export function pasteText(
  text: string,
  createNode: () => string,
  deps: PasteDeps = browserPasteDeps
): boolean {
  const parsed = readPastedUrl(text)
  if (parsed === null) return false
  if (!parsed.ok) {
    toast(t(`media.url.${parsed.reason}`), "error")
    return true
  }
  void addMediaFromUrl(parsed.url, createNode, deps)
  return true
}
