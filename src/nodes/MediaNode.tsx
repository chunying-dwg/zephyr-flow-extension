import type { NodeProps } from "@xyflow/react"
import { useState, type DragEvent, type KeyboardEvent } from "react"
import { useT } from "../i18n"
import { formatDuration } from "../lib/duration"
import { importMediaFile, pickMediaFile } from "../lib/media"
import { formatAddedAt, formatFullDateTime } from "../lib/time"
import { useWorkflow } from "../store"
import type { MediaNode } from "../types"
import { Icon } from "../ui/icons"
import { NodeShell } from "./NodeShell"

export function MediaNodeView({ id, data }: NodeProps<MediaNode>) {
  const t = useT()
  const url = useWorkflow((s) => (data.assetId ? s.assets[data.assetId] : undefined))
  const [over, setOver] = useState(false)
  // Độ dài video đo được, gắn với assetId để đổi file thì tự coi là chưa biết (không cần effect reset).
  const [measured, setMeasured] = useState<{ assetId: string; seconds: number } | null>(null)
  const seconds =
    data.assetId !== null && measured?.assetId === data.assetId ? measured.seconds : null

  // Bấm vào ô trống mở hộp thoại chọn file của hệ điều hành (URL thì dán vào canvas bằng Ctrl/⌘ + V, xem `paste-media.ts`).
  const pickFile = () => pickMediaFile(id)

  // Video tham chiếu bằng URL công khai (không có file): hiện thẻ liên kết thay cho khung xem trước.
  const remoteUrl = data.kind === "video" && data.url ? data.url : undefined

  function syncDuration(video: HTMLVideoElement) {
    if (data.assetId === null) return
    if (Number.isFinite(video.duration)) {
      setMeasured({ assetId: data.assetId, seconds: video.duration })
      // Đã tua tới cuối để tính độ dài (bên dưới) thì trả về đầu.
      if (video.duration > 0 && video.currentTime >= video.duration) video.currentTime = 0
    } else {
      // webm quay màn hình thường không ghi độ dài (Infinity): tua một cú rất xa để trình duyệt tự tính,
      // khi đó durationchange bắn lại với giá trị thật.
      video.currentTime = 1e101
    }
  }

  function handleDragOver(e: DragEvent<HTMLDivElement>) {
    if (!e.dataTransfer.types.includes("Files")) return
    e.preventDefault()
    e.stopPropagation() // không để canvas coi đây là cú thả tạo node mới
    setOver(true)
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    setOver(false)
    const file = e.dataTransfer.files[0]
    if (!file) return
    e.preventDefault()
    e.stopPropagation()
    void importMediaFile(id, file)
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault()
      pickFile()
    }
  }

  const addedLabel = formatAddedAt(data.addedAt)
  const empty = !url && !remoteUrl
  const className = ["dropzone", url || remoteUrl ? "dropzone--filled" : "", over ? "dropzone--over" : ""]
    .filter(Boolean)
    .join(" ")

  return (
    <NodeShell kind="media" id={id}>
      <div
        className={className}
        onDragOver={handleDragOver}
        onDragLeave={() => setOver(false)}
        onDrop={handleDrop}
        {...(empty
          ? { role: "button", tabIndex: 0, onClick: pickFile, onKeyDown: handleKeyDown }
          : {})}
      >
        {remoteUrl ? (
          <span className="remote-video">
            <span className="dropzone-icon">
              <Icon name="link" />
            </span>
            <span className="remote-video-label">{t("media.url.label")}</span>
            <span className="remote-video-name" title={data.name}>
              {data.name}
            </span>
          </span>
        ) : url && data.kind === "video" ? (
          <video
            className="nodrag"
            src={url}
            controls
            loop
            muted
            playsInline
            onLoadedMetadata={(e) => syncDuration(e.currentTarget)}
            onDurationChange={(e) => syncDuration(e.currentTarget)}
          />
        ) : url ? (
          <img src={url} alt={data.name || t("mode.image")} draggable={false} />
        ) : (
          <span className="dropzone-hint">
            <span className="dropzone-icon">
              <Icon name="upload" />
            </span>
            {t("media.dropHint")}
          </span>
        )}
      </div>

      {remoteUrl ? (
        <div className="media-row">
          <span className="media-name" title={data.name}>
            {t("media.url.label")}
          </span>
          <span className="media-meta">
            {addedLabel !== null && data.addedAt !== undefined ? (
              <time
                className="media-time"
                dateTime={new Date(data.addedAt).toISOString()}
                title={t("media.addedAt", { time: formatFullDateTime(data.addedAt) })}
              >
                {addedLabel}
              </time>
            ) : null}
            <button
              type="button"
              className="url-clear nodrag"
              title={t("media.url.clear")}
              aria-label={t("media.url.clear")}
              onClick={() => useWorkflow.getState().clearMedia(id)}
            >
              <Icon name="close" />
            </button>
          </span>
        </div>
      ) : null}

      {url ? (
        <div className="media-row">
          <span className="media-name" title={data.name}>
            {data.name || t(data.kind === "video" ? "mode.video" : "mode.image")}
          </span>
          <span className="media-meta">
            {data.kind === "video" ? (
              <span className="media-time" title={t("media.duration")}>
                {formatDuration(seconds)}
              </span>
            ) : null}
            {addedLabel !== null && data.addedAt !== undefined ? (
              <time
                className="media-time"
                dateTime={new Date(data.addedAt).toISOString()}
                title={t("media.addedAt", { time: formatFullDateTime(data.addedAt) })}
              >
                {addedLabel}
              </time>
            ) : null}
          </span>
        </div>
      ) : null}
    </NodeShell>
  )
}
