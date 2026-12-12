// Menu chuột phải trên node: Tắt/Bật, Nhân bản, Xóa; thêm Chạy (node Agent, Tạo ảnh/video) hoặc Đổi file / Chọn file (node Ảnh/Video).
// Tác động lên đúng các node được truyền vào `ids` (một node, hoặc cả nhóm đang chọn). Khung menu: xem ContextMenu.

import { tn, useT } from "../i18n"
import { copyNodes } from "../lib/flow-clipboard"
import { pickMediaFile } from "../lib/media"
import { cancelRun } from "../lib/run-engine"
import { useRuns } from "../lib/runs"
import { useWorkflow } from "../store"
import { confirmDeleteNodes } from "../ui/confirm"
import { ContextMenu, type MenuItem } from "./ContextMenu"

type Props = {
  /** Toạ độ màn hình của chỗ bấm chuột phải. */
  x: number
  y: number
  ids: readonly string[]
  onClose: () => void
  onRun: (id: string) => void
}

export function NodeContextMenu({ x, y, ids, onClose, onRun }: Props) {
  const t = useT()
  // "Chạy" và "Đổi file" chỉ có nghĩa với một node; chọn nhiều node thì không hiện.
  // Selector trả về chuỗi (không phải object mới mỗi lần) để zustand không render lặp.
  const singleId = ids.length === 1 ? ids[0] : undefined
  const mode = useWorkflow((s): "run" | "pick-empty" | "pick-filled" | null => {
    const node = singleId === undefined ? undefined : s.nodes.find((n) => n.id === singleId)
    if (!node) return null
    // Chỉ Agent (nơi render) có "Chạy"; node Tạo ảnh/video chỉ nhận kết quả nên không có.
    if (node.type === "agent") return "run"
    // Có nội dung = ảnh/video trong kho (assetId) hoặc video bằng URL (không có file nên assetId là null).
    if (node.type === "media") return node.data.assetId || node.data.url ? "pick-filled" : "pick-empty"
    return null
  })

  // Node đang chạy (Agent, hoặc node Tạo ảnh/video đang nhận kết quả) thì có "Dừng" thay cho "Chạy".
  const running = useRuns((s) => singleId !== undefined && s.statuses[singleId] === "running")
  const many = ids.length > 1
  // Chọn nhiều node: còn node đang bật thì "Tắt" cả nhóm; đã tắt hết thì "Bật" cả nhóm. Selector trả về boolean nguyên thủy.
  const turnOff = useWorkflow((s) => s.nodes.some((n) => ids.includes(n.id) && n.data.disabled !== true))
  const leading: MenuItem[] =
    singleId === undefined
      ? []
      : running
        ? [
            {
              key: "stop",
              label: t("menu.stop"),
              icon: "stop",
              onSelect: () => void cancelRun(singleId),
            },
          ]
        : mode === "run"
        ? [
            {
              key: "run",
              label: t("menu.run"),
              icon: "play",
              variant: "run",
              onSelect: () => onRun(singleId),
            },
          ]
        : mode === "pick-empty" || mode === "pick-filled"
          ? [
              {
                key: "pick-file",
                label: t(mode === "pick-filled" ? "menu.replaceFile" : "menu.pickFile"),
                icon: "image",
                onSelect: () => pickMediaFile(singleId),
              },
            ]
          : []
  const items: MenuItem[] = [
    ...leading,
    {
      key: "toggle",
      label: turnOff
        ? many
          ? t("menu.disableMany", { n: ids.length })
          : t("menu.disable")
        : many
          ? t("menu.enableMany", { n: ids.length })
          : t("menu.enable"),
      icon: "power",
      separatorBefore: leading.length > 0,
      onSelect: () => void useWorkflow.getState().setNodesDisabled([...ids], turnOff),
    },
    {
      key: "clone",
      label: many ? t("menu.cloneMany", { n: ids.length }) : t("menu.clone"),
      icon: "copy",
      onSelect: () => void useWorkflow.getState().cloneNodes([...ids]),
    },
    {
      key: "copy",
      label: tn("menu.copy", ids.length),
      icon: "copy",
      onSelect: () => void copyNodes(ids),
    },
    {
      key: "delete",
      label: many ? t("menu.deleteMany", { n: ids.length }) : t("menu.delete"),
      icon: "trash",
      variant: "danger",
      onSelect: () => {
        if (confirmDeleteNodes(ids.length)) useWorkflow.getState().removeNodes([...ids])
      },
    },
  ]

  return <ContextMenu x={x} y={y} label={t("menu.aria")} items={items} onClose={onClose} />
}
