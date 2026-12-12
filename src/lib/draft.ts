// Bản nháp tự lưu: đóng cửa sổ rồi mở lại vẫn còn nguyên workflow và góc nhìn.

import type { Viewport } from "@xyflow/react"
import { toSnapshot } from "../graph/snapshot"
import { useWorkflow } from "../store"
import { isContextLost, reportContextLost } from "./extension-context"
import { saveDraft } from "./storage"

const DELAY_MS = 400

let readViewport: (() => Viewport) | null = null
let timer: ReturnType<typeof setTimeout> | undefined
let savedAssetsRev = -1

/** Canvas gắn hàm đọc góc nhìn vào đây. Chưa gắn thì chưa ghi gì (tránh ghi đè bản nháp chưa nạp). */
export function bindViewport(getter: (() => Viewport) | null): void {
  readViewport = getter
}

/** Sau khi nạp bản nháp: phần ảnh/video đang có trong store đã nằm sẵn trong storage. */
export function markAssetsSaved(rev: number): void {
  savedAssetsRev = rev
}

export function scheduleDraft(): void {
  clearTimeout(timer)
  timer = setTimeout(() => void flushDraft(), DELAY_MS)
}

export async function flushDraft(): Promise<void> {
  clearTimeout(timer)
  const viewport = readViewport?.()
  if (!viewport) return

  const state = useWorkflow.getState()
  const rev = state.assetsRev
  // Ảnh/video nặng: chỉ ghi lại khi tập file thay đổi, không ghi mỗi lần kéo canvas.
  const assets = rev === savedAssetsRev ? null : state.assets
  try {
    await saveDraft(
      {
        id: state.session.id,
        name: state.session.name,
        dirty: state.session.dirty,
        viewport,
        snapshot: toSnapshot(state.nodes, state.edges, state.defaults),
      },
      assets
    )
    if (assets) savedAssetsRev = rev
  } catch (error) {
    // Cửa sổ mở từ trước khi extension được cập nhật: không ghi được gì nữa, báo người dùng thay vì chỉ ghi vào trang lỗi.
    if (isContextLost(error)) {
      reportContextLost()
      return
    }
    console.error("Could not save the draft", error)
  }
}

/** Bắt đầu theo dõi store để tự lưu. Trả về hàm dọn dẹp. */
export function startDraftAutosave(): () => void {
  const unsubscribe = useWorkflow.subscribe((state, prev) => {
    if (
      state.nodes === prev.nodes &&
      state.edges === prev.edges &&
      state.session === prev.session &&
      state.defaults === prev.defaults
    )
      return
    scheduleDraft()
  })
  const flushNow = () => void flushDraft()
  const onVisibility = () => {
    if (document.visibilityState === "hidden") flushNow()
  }
  window.addEventListener("pagehide", flushNow)
  document.addEventListener("visibilitychange", onVisibility)
  return () => {
    unsubscribe()
    window.removeEventListener("pagehide", flushNow)
    document.removeEventListener("visibilitychange", onVisibility)
    clearTimeout(timer)
  }
}
