import { useEffect, useState } from "react"
import { useT } from "../i18n"
import { formatElapsed } from "../lib/duration"
import { cancelRun } from "../lib/run-engine"
import { useRunStartedAt } from "../lib/runs"
import { Icon } from "../ui/icons"

/** Số giây đã trôi qua kể từ `startedAt`, cập nhật mỗi giây. Chưa có mốc thì là 0. */
function useElapsedSeconds(startedAt: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [startedAt])
  return startedAt === undefined ? 0 : Math.max(0, Math.floor((now - startedAt) / 1000))
}

// Vòng quay + thời gian đã chạy + chữ "Đang xử lý..." phủ lên node đang chạy. Là vùng trạng thái (role="status") để trình đọc màn hình
// đọc được; đồng hồ để aria-hidden vì đổi mỗi giây (đọc liên tục thì không nghe được gì khác). Lớp phủ không nhận chuột
// (pointer-events: none ở CSS) nên không che nút tải / điều khiển video bên dưới; riêng nút Dừng nhận chuột (`.busy-stop`).
export function BusyIndicator({ id }: { id: string }) {
  const t = useT()
  const elapsed = useElapsedSeconds(useRunStartedAt(id))
  return (
    <div className="busy" role="status">
      <span className="busy-spin">
        <Icon name="loader" />
      </span>
      <span className="busy-time" aria-hidden="true">
        {formatElapsed(elapsed)}
      </span>
      <span className="busy-text">{t("generate.busy")}</span>
      {/* Dừng lượt chạy đang tạo ra node này (Agent: của chính nó; Tạo ảnh/video: Agent đang cấp kết quả cho nó). `nodrag nopan`: bấm nút không kéo node / canvas. */}
      <button
        type="button"
        className="busy-stop nodrag nopan"
        title={t("generate.stopTitle")}
        onClick={() => cancelRun(id)}
      >
        <Icon name="stop" />
        {t("generate.stop")}
      </button>
    </div>
  )
}
