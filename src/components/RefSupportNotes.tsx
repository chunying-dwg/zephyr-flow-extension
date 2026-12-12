// Giải thích "model này nhận ảnh / video tham chiếu thế nào": hiện ngay dưới ô chọn Model trong hộp thoại Cài đặt API (xem GenSetup, `refNotes`); thẻ Agent không hiện mục này.
// Nói theo MODEL ĐANG DÙNG (model video của máy + model ảnh của dự án): mỗi model nhận khác nhau, nên nêu từng model nhận gì
// và chỉ hiện giới hạn của hãng khi model đó thật sự nhận loại ấy (xem `lib/ref-support.ts`).

import { useT } from "../i18n"
import type { GenModelSpec } from "../lib/gen-models"
import { limitKeys, refSupportOf } from "../lib/ref-support"

type Translate = ReturnType<typeof useT>

/** Một dòng "Model video · Kling 4.0: nhận tối đa …": vạch xanh (cảnh báo) khi model chưa nhận gì hoặc chưa rõ. */
function ModelLine({
  kindLabel,
  spec,
  t,
}: {
  kindLabel: string
  spec: GenModelSpec | undefined
  t: Translate
}) {
  const support = spec ? refSupportOf(spec) : undefined
  const text = t("refs.modelLine", {
    kind: kindLabel,
    model: spec?.label ?? "?",
    support: support
      ? t(`refs.support.${support.kind}`, { images: support.images, videos: support.videos })
      : t("refs.modelUnknown"),
  })
  const warn = !support || support.kind === "none"
  return (
    <p
      className={warn ? "field-note field-note--alert" : "field-note"}
      data-support={support?.kind ?? "unknown"}
    >
      {text}
    </p>
  )
}

type Props = {
  video: GenModelSpec | undefined
  image: GenModelSpec | undefined
}

export function RefSupportNotes({ video, image }: Props) {
  const t = useT()
  const models = [video, image]
  const imageLimits = limitKeys(models, "image")
  const videoLimits = limitKeys(models, "video")
  return (
    <section className="ref-notes" aria-label={t("refs.title")}>
      <p className="field-label ref-notes-title">{t("refs.title")}</p>
      <p className="field-note">{t("refs.intro")}</p>
      <div className="ref-models">
        <ModelLine kindLabel={t("refs.modelVideo")} spec={video} t={t} />
        <ModelLine kindLabel={t("refs.modelImage")} spec={image} t={t} />
      </div>
      {imageLimits.length > 0 ? (
        <div className="ref-limits" data-kind="image">
          <p className="ref-limits-head">{t("mode.image")}</p>
          {imageLimits.map((key) => (
            <p key={key} className="field-note">
              {t(key)}
            </p>
          ))}
        </div>
      ) : null}
      {videoLimits.length > 0 ? (
        <div className="ref-limits" data-kind="video">
          <p className="ref-limits-head">{t("mode.video")}</p>
          {videoLimits.map((key) => (
            <p key={key} className="field-note">
              {t(key)}
            </p>
          ))}
        </div>
      ) : null}
    </section>
  )
}
