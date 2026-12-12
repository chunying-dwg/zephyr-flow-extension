// Cài đặt API. Thứ tự: Nhà cung cấp → Model → Khóa của chính hãng đó (cùng khối với thẻ Agent: xem GenSetup).
// Khóa chỉ được ghi vào chrome.storage.local và không bao giờ được đọc ngược vào giao diện: ô khóa chỉ hỏi "đã có khóa chưa",
// muốn đổi thì nhập khóa mới. Mọi thứ trong hộp thoại tự lưu khi đổi (khóa có nút Lưu khóa riêng), nên hộp thoại chỉ có nút Đóng.

import { useEffect, useId, useRef } from "react"
import { useT } from "../i18n"
import { Icon } from "../ui/icons"
import { GenSetup } from "./GenSetup"

type Props = {
  open: boolean
  onClose: () => void
}

export function SettingsDialog({ open, onClose }: Props) {
  const t = useT()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    else if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog ref={dialogRef} className="dialog" onClose={onClose}>
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2>
            <Icon name="key" />
            {t("settings.title")}
          </h2>
        </header>
        <div className="dialog-body">
          <section className="settings-gen" aria-labelledby={`${titleId}-title`}>
            <h3 id={`${titleId}-title`} className="settings-gen-title">
              {t("settings.gen.title")}
            </h3>
            {/* Chỉ dựng khi mở: mỗi lần mở là một lần đọc lại cài đặt mới nhất. */}
            {open ? <GenSetup refNotes /> : null}
          </section>
        </div>
        <footer className="dialog-foot">
          <button type="button" className="btn" onClick={onClose}>
            <Icon name="close" />
            {t("common.close")}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
