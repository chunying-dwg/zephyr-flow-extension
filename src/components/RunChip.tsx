import { useCurrentLang } from "../i18n"
import { PROGRESS_LABELS, type ProjectProgress, type RunStatus } from "../lib/runs"

type Props = {
  status: RunStatus | ProjectProgress["status"]
  /** Chữ kèm theo sau nhãn, vd. "2/3". */
  detail?: string
}

// Trạng thái luôn có chữ (không chỉ màu), dấu chấm chỉ là điểm nhấn: đang xử lý quay tròn, hoàn thành đặc.
export function RunChip({ status, detail }: Props) {
  useCurrentLang() // PROGRESS_LABELS dịch lúc đọc: cần vẽ lại khi đổi ngôn ngữ
  return (
    <span className={`run-chip run-chip--${status}`}>
      <span className="run-dot" aria-hidden="true" />
      {PROGRESS_LABELS[status]}
      {detail ? <span className="run-detail">{detail}</span> : null}
    </span>
  )
}
