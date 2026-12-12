// Thiết lập sinh ảnh/video: Nhà cung cấp → Model video → Khóa API của hãng đó (kèm khóa của hãng model ảnh nếu khác hãng).
// Dùng chung ở thẻ Agent và hộp thoại Cài đặt API (phần giải thích ảnh / video tham chiếu chỉ ở Cài đặt): cùng MỘT dữ liệu (`genSettings` và các khóa trong chrome.storage.local),
// nên lưu ở nơi nào thì nơi kia tự cập nhật theo (nghe `chrome.storage.onChanged`).

import { useId, useState } from "react"
import { useT } from "../i18n"
import {
  VIDEO_MODELS,
  findModel,
  resolveProjectGen,
  supportedRatios,
  type GenSettings,
} from "../lib/gen-models"
import { PROVIDERS, isProviderId, providerLabel, type ProviderId } from "../lib/providers"
import { saveGenSettings } from "../lib/storage"
import { useGenSettings } from "../lib/use-gen-settings"
import { useWorkflow } from "../store"
import { Icon } from "../ui/icons"
import { toast } from "../ui/toast"
import { ApiKeyField } from "./ApiKeyField"
import { RefSupportNotes } from "./RefSupportNotes"

type Props = {
  /** id node để thông báo hiện ở nhật ký của node đó; bỏ trống thì là thông báo chung. */
  source?: string
  /** Hiện mục "Ảnh / video tham chiếu" (model nhận gì) dưới ô Model: chỉ ở hộp thoại Cài đặt API; thẻ Agent giữ gọn nên không hiện. */
  refNotes?: boolean
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function GenSetup({ source, refNotes = false }: Props) {
  const t = useT()
  const providerId = useId()
  const modelId = useId()
  const [gen, setGen] = useGenSettings(source)
  const projectGen = useWorkflow((s) => s.defaults.gen)
  // Các chú thích dài (lưu khóa ở đâu, tính phí thế nào, dùng chung với Cài đặt API) gập lại cho gọn; bấm "Xem thêm" để đọc.
  const [more, setMore] = useState(false)

  if (gen === null) return null

  // Nhà cung cấp và model video là cài đặt của máy: lưu ngay khi đổi (không cần bấm Lưu như khóa).
  // Chất lượng và model ảnh là của từng dự án (chọn lúc tạo dự án); khung và thời lượng là của từng Agent (thẻ Agent, mục Khung / Thời lượng).
  function updateGen(patch: Partial<GenSettings>) {
    if (gen === null) return
    const next = { ...gen, ...patch }
    setGen(next)
    saveGenSettings(next).catch((error: unknown) => {
      toast(t("common.saveFailed", { error: errorMessage(error) }), "error", undefined, source)
    })
  }

  const videoSpec = findModel("video", gen.videoModel)
  const provider: ProviderId = videoSpec?.provider ?? PROVIDERS[0]?.id ?? "kling"
  const providerModels = VIDEO_MODELS.filter((spec) => spec.provider === provider)
  const imageSpec = findModel("image", resolveProjectGen(projectGen).imageModel)

  // Đổi nhà cung cấp thì model video chuyển sang model đầu tiên của hãng đó (model cũ không thuộc hãng mới).
  function handleProvider(next: string) {
    if (!isProviderId(next) || next === provider) return
    const first = VIDEO_MODELS.find((spec) => spec.provider === next)
    if (first) updateGen({ videoModel: first.id })
  }

  return (
    <div className="gen-setup">
      <label className="field-label" htmlFor={providerId}>
        {t("settings.gen.provider")}
      </label>
      <div className="select-wrap">
        <select
          id={providerId}
          className="field field--select"
          value={provider}
          onChange={(e) => handleProvider(e.target.value)}
        >
          {PROVIDERS.map((info) => (
            <option key={info.id} value={info.id}>
              {info.label}
            </option>
          ))}
        </select>
        <span className="select-caret">
          <Icon name="caretDown" />
        </span>
      </div>
      <label className="field-label gen-setup-gap" htmlFor={modelId}>
        {t("settings.gen.videoModel")}
      </label>
      <div className="select-wrap">
        <select
          id={modelId}
          className="field field--select"
          value={gen.videoModel}
          onChange={(e) => updateGen({ videoModel: e.target.value })}
        >
          {providerModels.map((spec) => (
            <option key={spec.id} value={spec.id}>
              {spec.label}
            </option>
          ))}
        </select>
        <span className="select-caret">
          <Icon name="caretDown" />
        </span>
      </div>
      {videoSpec ? (
        <p className="field-note">
          ID: {videoSpec.id} · {t("settings.gen.ratios", { list: supportedRatios(videoSpec).join(", ") })}
        </p>
      ) : null}
      {/* Chọn Model xong thì nói luôn model đó (và model ảnh của dự án) nhận ảnh / video tham chiếu thế nào. */}
      {refNotes ? <RefSupportNotes video={videoSpec} image={imageSpec} /> : null}
      <ApiKeyField key={provider} slot={provider} showNote={more} {...(source ? { source } : {})} />
      {imageSpec ? (
        <>
          <p className="field-note">
            {t("settings.gen.imageModel", { model: imageSpec.label, provider: providerLabel(imageSpec.provider) })}
          </p>
          {imageSpec.provider !== provider ? (
            <ApiKeyField key={imageSpec.provider} slot={imageSpec.provider} showNote={more} {...(source ? { source } : {})} />
          ) : null}
        </>
      ) : null}
      {more ? <p className="field-note">{t("settings.gen.note")}</p> : null}
      <button type="button" className="link-btn" aria-expanded={more} onClick={() => setMore((open) => !open)}>
        {more ? t("common.less") : t("common.more")}
      </button>
    </div>
  )
}
