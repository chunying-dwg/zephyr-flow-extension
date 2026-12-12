// Menu chuột phải ở VÙNG TRỐNG của canvas: thêm một node (Lời nhắc, Ảnh/Video, Agent, Tạo ảnh/video) đúng chỗ vừa bấm, hoặc dán nhóm node đã sao chép.
// Cùng danh sách loại node với bảng "Thêm node" ở thanh trái (NODE_KINDS / NODE_DEFS); khác là node đặt tại điểm bấm thay vì giữa khung nhìn.

import { tn, useT } from "../i18n"
import { NODE_DEFS, spotUnderPointer } from "../graph/defs"
import { pasteNodes, useClipMeta } from "../lib/flow-clipboard"
import { useWorkflow } from "../store"
import { NODE_KINDS } from "../types"
import { ContextMenu, type MenuItem } from "./ContextMenu"

type Props = {
  /** Toạ độ màn hình của chỗ bấm chuột phải (đặt menu). */
  x: number
  y: number
  /** Toạ độ canvas của chỗ bấm (đặt node mới). */
  origin: { x: number; y: number }
  onClose: () => void
}

export function PaneContextMenu({ x, y, origin, onClose }: Props) {
  const t = useT()
  // Có bản chép (Sao chép workflow) thì cho dán đúng chỗ vừa bấm: góc trên-trái của nhóm đặt tại điểm bấm.
  const copied = useClipMeta((s) => s.nodes)
  const items: MenuItem[] = [
    ...NODE_KINDS.map((kind) => ({
      key: kind,
      label: NODE_DEFS[kind].label,
      icon: NODE_DEFS[kind].icon,
      onSelect: () => void useWorkflow.getState().addNode(kind, spotUnderPointer(kind, origin)),
    })),
    ...(copied > 0
      ? [
          {
            key: "paste",
            label: tn("menu.paste", copied),
            icon: "paste" as const,
            separatorBefore: true,
            onSelect: () => void pasteNodes(() => origin),
          },
        ]
      : []),
  ]
  return <ContextMenu x={x} y={y} label={t("toolbar.add")} title={t("menu.addHere")} items={items} onClose={onClose} />
}
