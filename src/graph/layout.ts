// Chọn chỗ đặt cho node mới (khi bấm nút thêm) sao cho không chồng lên node đã có.
// Hàm thuần, không phụ thuộc React Flow, để test được.

import type { NodeKind } from "../types"

/** Chiều cao ước lượng khi node chưa được đo (node mới chưa kịp render). */
export const ESTIMATED_HEIGHT: Record<NodeKind, number> = {
  media: 440,
  prompt: 190,
  agent: 132,
  generate: 300,
}

export type Rect = { x: number; y: number; width: number; height: number }
export type Size = { width: number; height: number }
/** Vùng được phép đặt: góc trên-trái và bề rộng (đơn vị toạ độ flow). */
export type Area = { x: number; y: number; width: number }

// Cổng nối nằm ngoài node (cách 10px + rộng 30px ≈ 40px mỗi bên) và không tính vào kích thước node,
// nên khoảng cách ngang giữa hai node phải ≥ 2 × 40px, nếu không cổng ra của node này đè lên cổng vào
// của node kế bên. Chiều dọc không có cổng nhưng tiêu đề nằm ngoài, ngay trên thẻ node
// (cao 22px + cách 6px = 28px), nên khe dọc phải chừa được chỗ cho tiêu đề của node bên dưới.
const GAP_X = 96
const GAP_Y = 56
// Ngưỡng coi là "chạm" nhỏ hơn bước lưới một chút để sai số số thực không làm ô liền kề bị loại.
const CLEARANCE_X = GAP_X - 8
const CLEARANCE_Y = GAP_Y / 2
const MAX_TRIES = 60

function intersects(a: Rect, b: Rect): boolean {
  return (
    a.x < b.x + b.width + CLEARANCE_X &&
    a.x + a.width + CLEARANCE_X > b.x &&
    a.y < b.y + b.height + CLEARANCE_Y &&
    a.y + a.height + CLEARANCE_Y > b.y
  )
}

/**
 * Duyệt các ô lưới từ trái sang phải, hết hàng thì xuống hàng, lấy ô đầu tiên còn trống.
 * Hết chỗ thì trả về góc vùng (chấp nhận chồng còn hơn không đặt được).
 */
export function findFreeSpot(
  area: Area,
  size: Size,
  taken: readonly Rect[]
): { x: number; y: number } {
  const stepX = size.width + GAP_X
  const stepY = size.height + GAP_Y
  const cols = Math.max(1, Math.floor((area.width + GAP_X) / stepX))

  for (let i = 0; i < MAX_TRIES; i++) {
    const candidate: Rect = {
      x: area.x + (i % cols) * stepX,
      y: area.y + Math.floor(i / cols) * stepY,
      ...size,
    }
    if (!taken.some((rect) => intersects(candidate, rect))) {
      return { x: candidate.x, y: candidate.y }
    }
  }
  return { x: area.x, y: area.y }
}
