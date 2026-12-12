// Lịch sử undo/redo bất biến. Mỗi mốc là một chuỗi JSON của graph (không chứa ảnh/video —
// ảnh/video nằm ở `assets`, nên mỗi bước undo không phải copy file).

export const MAX_HISTORY = 100

export type History = { entries: readonly string[]; index: number }

export function createHistory(initial: string): History {
  return { entries: [initial], index: 0 }
}

/** Thêm mốc mới. Không khác mốc hiện tại thì trả về đúng đối tượng cũ. */
export function pushHistory(history: History, snapshot: string, max = MAX_HISTORY): History {
  if (history.entries[history.index] === snapshot) return history
  const entries = [...history.entries.slice(0, history.index + 1), snapshot].slice(-max)
  return { entries, index: entries.length - 1 }
}

export function undoHistory(history: History): History | null {
  return history.index > 0 ? { ...history, index: history.index - 1 } : null
}

export function redoHistory(history: History): History | null {
  return history.index < history.entries.length - 1
    ? { ...history, index: history.index + 1 }
    : null
}

export function currentEntry(history: History): string {
  return history.entries[history.index] ?? ""
}

export function canUndo(history: History): boolean {
  return history.index > 0
}

export function canRedo(history: History): boolean {
  return history.index < history.entries.length - 1
}
