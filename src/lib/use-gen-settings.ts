// Cài đặt sinh của máy (model video) cho giao diện React: đọc từ kho, tự cập nhật khi đổi ở nơi khác.
// Dùng chung ở thẻ Agent (nhà cung cấp / model / khung / thời lượng) và hộp thoại Cài đặt API: cùng MỘT dữ liệu trong chrome.storage.local.

import { useEffect, useState, type Dispatch, type SetStateAction } from "react"
import { t } from "../i18n"
import { toast } from "../ui/toast"
import { DEFAULT_GEN_SETTINGS, type GenSettings } from "./gen-models"
import { GEN_SETTINGS, loadGenSettings } from "./storage"

/**
 * `null` = đang đọc kho. Cài đặt có thể vừa đổi ở nơi khác (hộp thoại Cài đặt, thẻ Agent, cửa sổ khác): nghe thay đổi của kho, và đọc lại
 * mỗi khi cửa sổ lấy lại tiêu điểm (phòng khi lỡ mất một lần thay đổi). `source` = id node để thông báo lỗi hiện ở nhật ký của node đó.
 */
export function useGenSettings(source?: string): [GenSettings | null, Dispatch<SetStateAction<GenSettings | null>>] {
  const [gen, setGen] = useState<GenSettings | null>(null)

  useEffect(() => {
    let alive = true
    const refresh = () => {
      loadGenSettings()
        .then((settings) => alive && setGen(settings))
        .catch((error: unknown) => {
          if (!alive) return
          setGen((current) => current ?? DEFAULT_GEN_SETTINGS)
          toast(
            t("settings.readFail", { error: error instanceof Error ? error.message : String(error) }),
            "error",
            undefined,
            source
          )
        })
    }
    refresh()
    const onChanged = (changes: Record<string, unknown>, area: string) => {
      if (area === "local" && GEN_SETTINGS in changes) refresh()
    }
    chrome.storage.onChanged.addListener(onChanged)
    window.addEventListener("focus", refresh)
    return () => {
      alive = false
      chrome.storage.onChanged.removeListener(onChanged)
      window.removeEventListener("focus", refresh)
    }
  }, [source])

  return [gen, setGen]
}
