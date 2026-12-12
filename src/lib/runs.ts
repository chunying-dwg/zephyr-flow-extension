// Tiến trình chạy của từng node (Agent, Tạo ảnh/video) và tóm tắt cho cả dự án.
// Trạng thái nằm trong bộ nhớ, tách khỏi graph để mốc undo không dính vào; chỉ "Hoàn thành" và "Có lỗi" được lưu cùng dự án.

import { create } from "zustand"
import { lazyLabels } from "../i18n"
import { agentsOf } from "../graph/run-plan"
import { isRecord, type AppEdge, type AppNode } from "../types"

export type RunStatus = "idle" | "running" | "done" | "error"

export const RUN_LABELS: Record<RunStatus, string> = lazyLabels({
  idle: "run.idle",
  running: "run.running",
  done: "run.done",
  error: "run.error",
})

/** Loại node có thể chạy (có tiến trình). Prompt và Ảnh/Video chỉ là dữ liệu đầu vào. */
export function isRunnable(node: { type?: string | undefined }): boolean {
  return node.type === "agent" || node.type === "generate"
}

export type ProjectProgress = {
  /** `partial` = một phần đã xong, phần còn lại chưa chạy (không có node nào đang chạy hay lỗi). */
  status: RunStatus | "partial"
  done: number
  total: number
}

// Không spread RUN_LABELS: spread chốt giá trị theo ngôn ngữ lúc nạp module (xem i18n/index.ts).
export const PROGRESS_LABELS: Record<ProjectProgress["status"], string> = lazyLabels({
  idle: "run.idle",
  running: "run.running",
  done: "run.done",
  error: "run.error",
  partial: "run.partial",
})

/** Tóm tắt tiến trình dự án từ trạng thái các node chạy được: đang chạy > có lỗi > xong hết > xong một phần > chưa chạy. */
export function summarizeProgress(statuses: readonly RunStatus[]): ProjectProgress {
  const total = statuses.length
  const done = statuses.filter((s) => s === "done").length
  if (statuses.includes("running")) return { status: "running", done, total }
  if (statuses.includes("error")) return { status: "error", done, total }
  if (total > 0 && done === total) return { status: "done", done, total }
  if (done > 0) return { status: "partial", done, total }
  return { status: "idle", done, total }
}

/**
 * Tiến trình của một danh sách node, theo bảng trạng thái (node chưa có trong bảng = chưa chạy).
 * Node đang tắt không chạy nên không tính; node Tạo ảnh/video mà MỌI Agent nối vào nó đều đang tắt cũng không tính (không Agent nào sẽ ra kết quả cho nó,
 * tính vào thì tiến trình không bao giờ tới "Hoàn thành"). Cần `edges` để biết node nào nối với Agent nào; không truyền thì chỉ loại node tắt.
 */
export function progressOf(
  nodes: readonly AppNode[],
  statuses: Readonly<Record<string, RunStatus>>,
  edges: readonly AppEdge[] = []
): ProjectProgress {
  const counted = nodes.filter((n) => {
    if (!isRunnable(n) || n.data.disabled === true) return false
    if (n.type !== "generate") return true
    const feeders = agentsOf(nodes, edges, n.id)
    return feeders.length === 0 || feeders.some((id) => nodes.find((a) => a.id === id)?.data.disabled !== true)
  })
  return summarizeProgress(counted.map((n) => statuses[n.id] ?? "idle"))
}

/** Phần được lưu cùng dự án: chỉ node còn tồn tại và đã có kết quả (xong / lỗi). Đang chạy lúc lưu = bị ngắt, coi như chưa chạy. */
export function persistedRuns(
  nodes: readonly AppNode[],
  statuses: Readonly<Record<string, RunStatus>>
): Record<string, RunStatus> {
  const kept: Record<string, RunStatus> = {}
  for (const node of nodes) {
    const status = statuses[node.id]
    if (isRunnable(node) && (status === "done" || status === "error")) kept[node.id] = status
  }
  return kept
}

/** Đọc lại phần đã lưu: dữ liệu lạ hoặc hỏng thì bỏ. */
export function parseRuns(raw: unknown): Record<string, RunStatus> {
  const runs: Record<string, RunStatus> = {}
  if (!isRecord(raw)) return runs
  for (const [id, status] of Object.entries(raw)) {
    if (status === "done" || status === "error") runs[id] = status
  }
  return runs
}

type RunsState = {
  statuses: Record<string, RunStatus>
  /** Mốc (ms) node bắt đầu chạy, để hiện thời gian đã trôi qua. Chỉ có khi đang chạy; không lưu cùng dự án. */
  startedAt: Record<string, number>
  set: (id: string, status: RunStatus) => void
  /** Thay toàn bộ (mở / tạo dự án khác). */
  reset: (statuses?: Record<string, RunStatus>) => void
}

export const useRuns = create<RunsState>()((set) => ({
  statuses: {},
  startedAt: {},
  set: (id, status) =>
    set((s) => {
      const startedAt = { ...s.startedAt }
      // Đang chạy rồi mà được đặt "running" lần nữa thì giữ mốc cũ (đồng hồ không quay về 0).
      if (status === "running") startedAt[id] ??= Date.now()
      else delete startedAt[id]
      return { statuses: { ...s.statuses, [id]: status }, startedAt }
    }),
  reset: (statuses = {}) => set({ statuses: { ...statuses }, startedAt: {} }),
}))

/** Mốc bắt đầu chạy của một node (ms), `undefined` nếu không đang chạy. */
export function useRunStartedAt(id: string): number | undefined {
  return useRuns((s) => s.startedAt[id])
}

/** Hook chọn trạng thái của một node. Trả về chuỗi nguyên thủy nên không render lặp. */
export function useRunStatus(id: string): RunStatus {
  return useRuns((s) => s.statuses[id] ?? "idle")
}
