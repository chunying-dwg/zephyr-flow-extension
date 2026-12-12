// Tự lưu dự án: sau khi người dùng ngừng sửa vài giây thì ghi vào danh sách dự án đã lưu, không cần bấm Lưu.
// Khác với bản nháp (draft.ts: giữ phiên làm việc để mở lại đúng chỗ, ghi rất thường xuyên): đây là chính dự án trong danh sách "Mở dự án".
// Dự án mới chưa từng lưu được tạo ra ở lần tự lưu đầu tiên (khi đã có ít nhất một node); các lần sau ghi đè đúng dự án đó.

import { newId } from "../graph/defs"
import { t } from "../i18n"
import { defaultName, useWorkflow } from "../store"
import { toast } from "../ui/toast"
import { isContextLost, reportContextLost } from "./extension-context"
import { saveProject } from "./save-project"

/** Đủ dài để không ghi giữa lúc đang gõ / kéo, đủ ngắn để đóng cửa sổ ngay sau đó cũng ít khi mất gì (bản nháp vẫn giữ phiên làm việc). */
export const AUTOSAVE_DELAY_MS = 3000

let timer: ReturnType<typeof setTimeout> | undefined
let saving = false
// Báo lỗi một lần cho tới khi lưu được lại: ổ đầy mà cứ ba giây hiện một thông báo thì không ai làm việc được.
let failureShown = false

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function schedule(): void {
  clearTimeout(timer)
  timer = setTimeout(() => void autosaveNow(), AUTOSAVE_DELAY_MS)
}

/** Tự lưu ngay nếu có thay đổi chưa lưu (dự án mới còn trống thì chưa có gì để lưu). Đang ghi dở thì hẹn lại, không ghi chồng. */
export async function autosaveNow(): Promise<void> {
  clearTimeout(timer)
  const { session, nodes } = useWorkflow.getState()
  if (!session.dirty || (session.id === null && nodes.length === 0)) return
  if (saving) {
    schedule()
    return
  }
  saving = true
  try {
    await saveProject(session.id ?? newId("w"), session.name.trim() || defaultName())
    failureShown = false
  } catch (error) {
    if (isContextLost(error)) {
      // Có bộ giới hạn tần suất riêng, và không phải "lỗi ghi" thường: không đụng tới cờ failureShown.
      reportContextLost()
    } else {
      if (!failureShown) toast(t("app.autosaveFailed", { error: errorMessage(error) }), "error")
      failureShown = true
    }
  } finally {
    saving = false
  }
}

/** Bắt đầu theo dõi store để tự lưu. Trả về hàm dọn dẹp. */
export function startProjectAutosave(): () => void {
  const unsubscribe = useWorkflow.subscribe((state, prev) => {
    if (!state.session.dirty) return
    if (
      state.nodes === prev.nodes &&
      state.edges === prev.edges &&
      state.defaults === prev.defaults &&
      state.session === prev.session
    )
      return
    schedule()
  })
  // Bản nháp khôi phục lúc mở có thể còn thay đổi chưa lưu từ lần trước: lưu luôn, không đợi sửa thêm.
  if (useWorkflow.getState().session.dirty) schedule()
  const flushNow = () => void autosaveNow()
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
