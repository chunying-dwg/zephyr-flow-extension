// "Sao chép workflow" / "Dán workflow": nối phần thuần (graph/clipboard.ts) với storage của extension, clipboard hệ điều hành và thông báo.
//
//  - Dữ liệu thật (node, dây, ảnh/video) nằm trong chrome.storage.local, MỘT ô cho cả máy: dán được sang dự án / thẻ khác và còn sau khi tải lại.
//  - Clipboard hệ điều hành chỉ nhận một dòng chữ đánh dấu (xem `clipMarker`); Ctrl/⌘+V nhận ra extension có bản chép nhờ dòng đó.
//    Ghi được hay không tùy trình duyệt cho phép lúc đó; không ghi được thì bản chép vẫn nằm trong storage và vẫn dán được bằng menu chuột phải.
//  - Số node của bản chép hiện có (`useClipMeta`) để menu ở vùng trống chỉ hiện "Dán workflow" khi có gì để dán.

import type { XYPosition } from "@xyflow/react"
import { create } from "zustand"
import { buildClip, clipMarker, clipSize, materialize, parseClip } from "../graph/clipboard"
import { t, tn } from "../i18n"
import { useWorkflow } from "../store"
import { toast } from "../ui/toast"
import { FLOW_CLIPBOARD, loadFlowClip, saveFlowClip } from "./storage"

/** Số node của bản chép đang có (0 = chưa chép gì). */
export const useClipMeta = create<{ nodes: number }>(() => ({ nodes: 0 }))

/** Đọc bản chép có sẵn lúc mở trang, rồi theo dõi thay đổi từ thẻ khác. Trả về hàm gỡ theo dõi. */
export function watchClipMeta(): () => void {
  let alive = true
  void loadFlowClip().then(
    (clip) => {
      if (alive) useClipMeta.setState({ nodes: clip?.nodes.length ?? 0 })
    },
    () => undefined // không đọc được thì coi như chưa có gì để dán
  )
  function onChanged(changes: Record<string, chrome.storage.StorageChange>, area: string) {
    const change = changes[FLOW_CLIPBOARD]
    if (area !== "local" || change === undefined) return
    useClipMeta.setState({ nodes: parseClip(change.newValue)?.nodes.length ?? 0 })
  }
  chrome.storage.onChanged.addListener(onChanged)
  return () => {
    alive = false
    chrome.storage.onChanged.removeListener(onChanged)
  }
}

/**
 * Chép các node `ids` (cùng dây nối giữa chúng và ảnh/video của chúng). Trả về số node đã chép, 0 nếu không có gì để chép hoặc lưu thất bại
 * (đã báo cho người dùng).
 */
export async function copyNodes(ids: readonly string[]): Promise<number> {
  const { nodes, edges, assets } = useWorkflow.getState()
  const clip = buildClip(nodes, edges, assets, ids, Date.now())
  if (clip === null) return 0
  try {
    await saveFlowClip(clip)
  } catch (error) {
    toast(
      t("clip.copyFail", { error: error instanceof Error ? error.message : String(error) }),
      "error"
    )
    return 0
  }
  const count = clip.nodes.length
  useClipMeta.setState({ nodes: count })
  let marked = true
  try {
    await navigator.clipboard.writeText(clipMarker(clip))
  } catch {
    marked = false
  }
  toast(`${tn("clip.copied", count)} ${t(marked ? "clip.pasteHint" : "clip.noShortcut")}`)
  return count
}

/**
 * Dán bản chép gần nhất. `where` nhận kích thước cả nhóm và trả về góc trên-trái (toạ độ canvas) để đặt; gọi SAU khi đã đọc xong storage
 * nên thấy đúng các node hiện có. Trả về số node đã dán, 0 nếu chưa chép gì.
 */
export async function pasteNodes(
  where: (size: { width: number; height: number }) => XYPosition
): Promise<number> {
  let clip
  try {
    clip = await loadFlowClip()
  } catch (error) {
    toast(
      t("clip.pasteFail", { error: error instanceof Error ? error.message : String(error) }),
      "error"
    )
    return 0
  }
  if (clip === null) {
    useClipMeta.setState({ nodes: 0 })
    toast(t("clip.empty"), "warn")
    return 0
  }
  const state = useWorkflow.getState()
  const placed = materialize(clip, state.assets, where(clipSize(clip)))
  const made = state.pasteNodes(placed)
  toast(tn("clip.pasted", made.length))
  return made.length
}
