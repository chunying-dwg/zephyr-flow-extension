// Ghi dự án đang mở vào danh sách dự án đã lưu. Dùng chung cho nút Lưu (Ctrl+S, Lưu thành…) và tự lưu.

import { persistedRuns, useRuns } from "./runs"
import { saveWorkflow } from "./storage"
import { useWorkflow } from "../store"

/**
 * Ghi dự án hiện tại dưới `id` / `name` rồi đánh dấu đã lưu. Người dùng vẫn đang sửa trong lúc ghi (ghi ảnh/video có thể mất vài giây)
 * thì bản vừa ghi không còn là bản mới nhất: giữ cờ "chưa lưu" để lượt tự lưu sau ghi nốt phần mới. Ném lỗi nếu ghi không được.
 */
export async function saveProject(id: string, name: string): Promise<void> {
  const before = useWorkflow.getState()
  const { snapshot, assets } = before.serialize()
  const runs = persistedRuns(before.nodes, useRuns.getState().statuses)
  await saveWorkflow({ id, name, updatedAt: Date.now(), snapshot, assets, runs })
  const after = useWorkflow.getState()
  const editedMeanwhile =
    after.nodes !== before.nodes ||
    after.edges !== before.edges ||
    after.defaults !== before.defaults ||
    after.session.name !== before.session.name
  after.markSaved(id, name, editedMeanwhile)
}
