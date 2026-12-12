// Ô nhập khóa API dùng trong thẻ Agent và hộp thoại cài đặt (một ô cho mỗi nhà cung cấp). Khóa nằm ở chrome.storage.local (dùng chung mọi node),
// không nằm trong dự án hay bản nháp, và không bao giờ được đọc ngược vào giao diện: chỉ hỏi "đã có khóa chưa".
//
// Không dùng <form> vì ô này nằm trong form của hộp thoại cài đặt (form lồng nhau không hợp lệ): Enter được xử lý riêng.

import { useEffect, useId, useState, type KeyboardEvent } from "react"
import { useT } from "../i18n"
import { KEY_MASK } from "../lib/key-mask"
import { providerLabel } from "../lib/providers"
import { clearApiKey, hasApiKey, keyStorageName, saveApiKey, type KeySlot } from "../lib/storage"
import { Icon } from "../ui/icons"
import { toast } from "../ui/toast"

type Labels = { title: string; note: string; clearConfirm: string }

/** Chữ của ô khóa: mọi hãng dùng chung một mẫu, thay tên hãng vào. */
function labelsOf(slot: KeySlot, t: ReturnType<typeof useT>): Labels {
  const provider = providerLabel(slot)
  return {
    title: t("key.title", { provider }),
    note: t("key.provider.note", { provider }),
    clearConfirm: t("key.provider.clearConfirm", { provider }),
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

type Props = {
  slot: KeySlot
  /** id node để thông báo hiện ở nhật ký của node đó; bỏ trống thì là thông báo chung. */
  source?: string
  /** Hiện chú thích dưới ô khóa (lưu ở đâu, tính phí thế nào). Mặc định hiện; thẻ Agent gập lại sau nút "Xem thêm". */
  showNote?: boolean
}

export function ApiKeyField({ slot, source, showNote = true }: Props) {
  const t = useT()
  const text = labelsOf(slot, t)
  const inputId = useId()
  const [stored, setStored] = useState<boolean | null>(null)
  const [value, setValue] = useState("")
  const [reveal, setReveal] = useState(false)
  const [busy, setBusy] = useState(false)

  // Khóa có thể vừa được lưu/xóa ở nơi khác (hộp thoại Cài đặt, thẻ Agent, cửa sổ khác): nghe thay đổi của kho để ô tự cập nhật ngay,
  // và đọc lại mỗi khi cửa sổ lấy lại tiêu điểm (phòng khi lỡ mất một lần thay đổi).
  useEffect(() => {
    let alive = true
    const refresh = () => {
      hasApiKey(slot)
        .then((has) => alive && setStored(has))
        .catch(() => alive && setStored(false))
    }
    refresh()
    const name = keyStorageName(slot)
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && name in changes) refresh()
    }
    chrome.storage.onChanged.addListener(onChanged)
    window.addEventListener("focus", refresh)
    return () => {
      alive = false
      chrome.storage.onChanged.removeListener(onChanged)
      window.removeEventListener("focus", refresh)
    }
  }, [slot])

  async function handleSave() {
    const key = value.trim()
    if (!key || busy) return
    setBusy(true)
    try {
      await saveApiKey(slot, key)
      setStored(true)
      setValue("")
      setReveal(false)
      toast(t("key.saved"), "info", undefined, source)
    } catch (error) {
      toast(t("common.saveFailed", { error: errorMessage(error) }), "error", undefined, source)
    } finally {
      setBusy(false)
    }
  }

  async function handleClear() {
    if (!confirm(text.clearConfirm)) return
    setBusy(true)
    try {
      await clearApiKey(slot)
      setStored(false)
      toast(t("key.cleared"), "info", undefined, source)
    } catch (error) {
      toast(t("common.deleteFailed", { error: errorMessage(error) }), "error", undefined, source)
    } finally {
      setBusy(false)
    }
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return
    // Enter ở đây là lưu khóa, không phải gửi form của hộp thoại cài đặt chứa nó.
    e.preventDefault()
    void handleSave()
  }

  return (
    <div className="agent-field">
      <div className="agent-field-head">
        <label className="field-label" htmlFor={inputId}>
          {text.title}
        </label>
        <span className={`key-status${stored ? " is-set" : ""}`}>
          {stored === null ? t("key.checking") : stored ? t("key.set") : t("key.unset")}
        </span>
      </div>
      <div className="field-row">
        <input
          id={inputId}
          className="field"
          type={reveal ? "text" : "password"}
          value={value}
          placeholder={stored ? KEY_MASK : t("key.phNew")}
          title={stored ? t("key.phReplace") : t("key.phNew")}
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
        />
        <button
          type="button"
          className="btn"
          aria-pressed={reveal}
          onClick={() => setReveal((shown) => !shown)}
        >
          <Icon name={reveal ? "eyeOff" : "eye"} />
          {reveal ? t("common.hide") : t("common.show")}
        </button>
      </div>
      <div className="agent-field-actions">
        <button
          type="button"
          className="btn btn--accent"
          disabled={busy || !value.trim()}
          onClick={() => void handleSave()}
        >
          <Icon name="save" />
          {t("key.save")}
        </button>
        <button
          type="button"
          className="btn"
          disabled={!stored || busy}
          onClick={() => void handleClear()}
        >
          <Icon name="trash" />
          {t("key.clear")}
        </button>
      </div>
      {showNote ? <p className="field-note">{text.note}</p> : null}
    </div>
  )
}
