// Hộp xác nhận cho mọi thao tác xóa. Dùng chung để câu chữ giống nhau ở mọi chỗ xóa node
// (menu chuột phải, phím Delete); các chỗ xóa khác (dự án, khóa API, toàn bộ node) tự hỏi bằng câu riêng.

import { t } from "../i18n"

export function confirmDeleteNodes(count: number): boolean {
  return confirm(count === 1 ? t("confirm.deleteNode") : t("confirm.deleteNodes", { n: count }))
}
