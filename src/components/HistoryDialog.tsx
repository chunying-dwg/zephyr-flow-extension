// Lịch sử ảnh / video đã tạo: mỗi kết quả nhận về từ nhà cung cấp được giữ lại (xem `lib/history.ts`), mở lại ở đây để xem, tải xuống,
// chép lời nhắc hoặc đưa vào dự án đang mở. Danh sách chỉ đọc phần chỉ mục nhỏ; dữ liệu thật (ảnh / video, có thể hàng chục MB) chỉ đọc khi bấm.

import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { LOCALES, tn, useLang, useT } from "../i18n"
import { downloadDataUrl } from "../lib/export"
import {
  clearHistory,
  deleteHistory,
  listHistory,
  loadHistoryData,
  MAX_HISTORY,
  totalSize,
  type HistoryMeta,
} from "../lib/history"
import { formatDataSize, historyFileName } from "../lib/history-format"
import type { MediaKind } from "../types"
import { Icon } from "../ui/icons"
import { toast } from "../ui/toast"

type Props = {
  open: boolean
  onClose: () => void
  /** Đưa kết quả vào dự án đang mở (tạo node Ảnh/Video mới). */
  onAddToCanvas: (media: { dataUrl: string; kind: MediaKind; name: string }) => void
}

type Preview =
  | { id: string; status: "loading" }
  | { id: string; status: "missing" }
  | { id: string; status: "ready"; kind: MediaKind; url: string }

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function HistoryDialog({ open, onClose, onAddToCanvas }: Props) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [entries, setEntries] = useState<HistoryMeta[]>([])
  const [preview, setPreview] = useState<Preview | null>(null)
  // Blob URL đang dùng để xem: phải thu hồi khi đổi / đóng, nếu không video lớn nằm trong bộ nhớ tới khi đóng tab.
  const previewUrl = useRef<string | null>(null)
  // Mỗi lần đổi / đóng xem tăng một nấc: kết quả đọc muộn của lần bấm cũ thì bỏ.
  const previewSeq = useRef(0)

  function closePreview() {
    previewSeq.current += 1
    if (previewUrl.current !== null) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = null
    setPreview(null)
  }

  useEffect(
    () => () => {
      if (previewUrl.current !== null) URL.revokeObjectURL(previewUrl.current)
    },
    []
  )

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      listHistory()
        .then((list) => {
          // Vẽ danh sách xong rồi mới mở, nếu không hộp thoại hiện "chưa có gì" một khung hình.
          flushSync(() => setEntries(list))
          dialog.showModal()
        })
        .catch((error: unknown) => {
          toast(t("history.listFail", { error: errorMessage(error) }), "error")
          onClose()
        })
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open, onClose])

  async function refresh() {
    setEntries(await listHistory())
  }

  async function handleView(entry: HistoryMeta) {
    if (preview?.id === entry.id) {
      closePreview()
      return
    }
    closePreview()
    const seq = previewSeq.current
    setPreview({ id: entry.id, status: "loading" })
    try {
      const dataUrl = await loadHistoryData(entry.id)
      if (seq !== previewSeq.current) return
      if (dataUrl === null) {
        setPreview({ id: entry.id, status: "missing" })
        return
      }
      // Blob URL thay vì data URL: video hàng chục MB phát nhẹ hơn nhiều khi không phải giải mã cả chuỗi base64 trong thẻ.
      const blob = await (await fetch(dataUrl)).blob()
      if (seq !== previewSeq.current) return
      const url = URL.createObjectURL(blob)
      previewUrl.current = url
      setPreview({ id: entry.id, status: "ready", kind: entry.kind, url })
    } catch (error) {
      if (seq !== previewSeq.current) return
      setPreview(null)
      toast(t("history.loadFail", { error: errorMessage(error) }), "error")
    }
  }

  async function handleDownload(entry: HistoryMeta) {
    try {
      const dataUrl = await loadHistoryData(entry.id)
      if (dataUrl === null) {
        toast(t("history.missing"), "error")
        return
      }
      const fileName = historyFileName(entry, dataUrl)
      await downloadDataUrl(fileName, dataUrl)
      toast(t("common.downloaded", { file: fileName }), "info")
    } catch (error) {
      toast(t("common.downloadFailed", { error: errorMessage(error) }), "error")
    }
  }

  async function handleAdd(entry: HistoryMeta) {
    try {
      const dataUrl = await loadHistoryData(entry.id)
      if (dataUrl === null) {
        toast(t("history.missing"), "error")
        return
      }
      onAddToCanvas({ dataUrl, kind: entry.kind, name: historyFileName(entry, dataUrl) })
      toast(t("history.added"), "info")
      onClose()
    } catch (error) {
      toast(t("history.loadFail", { error: errorMessage(error) }), "error")
    }
  }

  async function handleCopyPrompt(entry: HistoryMeta) {
    try {
      await navigator.clipboard.writeText(entry.prompt)
      toast(t("history.promptCopied"), "info")
    } catch (error) {
      toast(t("history.copyFail", { error: errorMessage(error) }), "error")
    }
  }

  async function handleDelete(entry: HistoryMeta) {
    if (!confirm(t("history.deleteConfirm"))) return
    try {
      if (preview?.id === entry.id) closePreview()
      await deleteHistory(entry.id)
      await refresh()
    } catch (error) {
      toast(t("common.deleteFailed", { error: errorMessage(error) }), "error")
    }
  }

  async function handleClear() {
    if (!confirm(t("history.clearConfirm", { n: entries.length }))) return
    try {
      closePreview()
      await clearHistory()
      await refresh()
    } catch (error) {
      toast(t("common.deleteFailed", { error: errorMessage(error) }), "error")
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="dialog dialog--history"
      onClose={() => {
        closePreview()
        onClose()
      }}
    >
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2>
            <Icon name="history" />
            {t("history.title")}
          </h2>
          {entries.length > 0 ? (
            <span className="history-summary">
              {tn("history.summary", entries.length, { size: formatDataSize(totalSize(entries)) })}
            </span>
          ) : null}
        </header>
        <ul className="workflow-list history-list">
          {entries.length === 0 ? (
            <li className="workflow-empty">{t("history.empty")}</li>
          ) : (
            entries.map((entry) => (
              <li key={entry.id} className="history-item">
                <div className="history-row">
                  <div className="history-thumb">
                    {entry.thumb !== null ? (
                      <img src={entry.thumb} alt="" />
                    ) : (
                      <Icon name={entry.kind === "video" ? "play" : "image"} />
                    )}
                  </div>
                  <div className="history-info">
                    <p className="history-prompt" title={entry.prompt}>
                      {entry.prompt === "" ? t("history.noPrompt") : entry.prompt}
                    </p>
                    <div className="history-chips">
                      <span className="history-chip">{t(`history.kind.${entry.kind}`)}</span>
                      <span className="history-chip">{entry.model}</span>
                      <span className="history-chip">{entry.ratio}</span>
                      {entry.duration !== null ? (
                        <span className="history-chip">
                          {t("gen.seconds", { n: entry.duration })}
                        </span>
                      ) : null}
                    </div>
                    <span className="history-meta">
                      {[
                        new Date(entry.at).toLocaleString(LOCALES[lang]),
                        entry.project,
                        formatDataSize(entry.size),
                      ]
                        .filter((part) => part !== "")
                        .join(" · ")}
                    </span>
                  </div>
                </div>
                <div className="history-actions">
                  <button
                    type="button"
                    className="btn btn--accent"
                    onClick={() => void handleView(entry)}
                  >
                    <Icon name={preview?.id === entry.id ? "eyeOff" : "eye"} />
                    {preview?.id === entry.id ? t("history.hide") : t("history.view")}
                  </button>
                  <button type="button" className="btn" onClick={() => void handleDownload(entry)}>
                    <Icon name="download" />
                    {t("common.download")}
                  </button>
                  <button
                    type="button"
                    className="btn"
                    title={t("history.addToCanvasTitle")}
                    onClick={() => void handleAdd(entry)}
                  >
                    <Icon name="plus" />
                    {t("history.addToCanvas")}
                  </button>
                  {entry.prompt !== "" ? (
                    <button
                      type="button"
                      className="btn"
                      onClick={() => void handleCopyPrompt(entry)}
                    >
                      <Icon name="copy" />
                      {t("history.copyPrompt")}
                    </button>
                  ) : null}
                  <button type="button" className="btn" onClick={() => void handleDelete(entry)}>
                    <Icon name="trash" />
                    {t("common.delete")}
                  </button>
                </div>
                {preview?.id === entry.id ? (
                  <div className="history-preview">
                    {preview.status === "loading" ? <span>{t("history.loading")}</span> : null}
                    {preview.status === "missing" ? <span>{t("history.missing")}</span> : null}
                    {preview.status === "ready" && preview.kind === "image" ? (
                      <img src={preview.url} alt="" />
                    ) : null}
                    {preview.status === "ready" && preview.kind === "video" ? (
                      <video src={preview.url} controls playsInline />
                    ) : null}
                  </div>
                ) : null}
              </li>
            ))
          )}
        </ul>
        <footer className="dialog-foot">
          <span className="history-keep">
            {t("history.keepNote", { max: MAX_HISTORY })}
          </span>
          {entries.length > 0 ? (
            <button type="button" className="btn" onClick={() => void handleClear()}>
              <Icon name="trash" />
              {t("history.clear")}
            </button>
          ) : null}
          <button type="button" className="btn btn--solid" onClick={onClose}>
            <Icon name="close" />
            {t("common.close")}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
