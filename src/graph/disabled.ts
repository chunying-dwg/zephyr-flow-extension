// Node đang TẮT (`data.disabled`): khi chạy dự án nó được coi như không có (xem `NodeFlags` ở types.ts). Hàm thuần.

import type { AppNode } from "../types"

/** Node này đang tắt? (`undefined` = không có node, coi như không tắt.) */
export function isNodeDisabled(node: AppNode | undefined): boolean {
  return node?.data.disabled === true
}

/** Tập id các node đang tắt. */
export function disabledIds(nodes: readonly AppNode[]): Set<string> {
  return new Set(nodes.filter(isNodeDisabled).map((n) => n.id))
}

/**
 * Bản sao của node với cờ tắt đặt theo `disabled`. Bật lại thì BỎ hẳn trường (không để `disabled: false`), nên node đang bật luôn giống hệt node chưa từng bị tắt
 * (bản lưu và mốc undo không khác nhau chỉ vì từng bật/tắt).
 */
export function withDisabled(node: AppNode, disabled: boolean): AppNode {
  if (isNodeDisabled(node) === disabled) return node
  if (disabled) return { ...node, data: { ...node.data, disabled: true } } as AppNode
  const { disabled: _off, ...rest } = node.data
  // Ép kiểu có chủ đích: `rest` là `data` của chính loại node này bỏ đi một trường tùy chọn; TypeScript không giữ được liên hệ đó qua union.
  return { ...node, data: rest } as AppNode
}
