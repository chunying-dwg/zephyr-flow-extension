// Hộp thoại tạo dự án mới: đặt tên, định dạng (Ảnh / Video), và thiết lập sinh (chất lượng, model ảnh) ngay từ đầu.
// Định dạng là mặc định của node Tạo ảnh/video thêm vào sau; chất lượng / model ảnh áp cho cả dự án, chỉ chọn được lúc tạo.
// Khung (tỷ lệ) và thời lượng video KHÔNG ở đây: mỗi Agent có riêng (thẻ Agent).
// Model video nằm ở cài đặt của máy: hộp thoại đọc model video đó để chỉ đưa ra chất lượng nó hỗ trợ.

import { useEffect, useId, useRef, useState, type FormEvent } from "react"
import { flushSync } from "react-dom"
import { MODE_OPTIONS } from "../graph/defs"
import { useT } from "../i18n"
import {
  DEFAULT_GEN_SETTINGS,
  DEFAULT_PROJECT_GEN,
  IMAGE_MODELS,
  findModel,
  tierLabel,
  tierOption,
  type GenSettings,
} from "../lib/gen-models"
import { loadGenSettings } from "../lib/storage"
import { defaultName } from "../store"
import { DEFAULT_PROJECT, type MediaKind, type ProjectGen } from "../types"
import { Icon } from "../ui/icons"

export type NewWorkflowInput = { name: string; mode: MediaKind; gen: ProjectGen }

type Choice = { value: string; label: string }

/** Nhóm nút chọn một (cùng kiểu với nhóm Tỷ lệ, không có hình chữ nhật thu nhỏ). */
function SegGroup(props: {
  legend: string
  name: string
  value: string
  choices: readonly Choice[]
  onChange: (value: string) => void
}) {
  return (
    <fieldset className="seg-group">
      <legend className="field-label">{props.legend}</legend>
      <div className="seg">
        {props.choices.map((choice) => (
          <label key={choice.value} className="seg-item">
            <input
              type="radio"
              name={props.name}
              value={choice.value}
              checked={props.value === choice.value}
              onChange={() => props.onChange(choice.value)}
            />
            <span>{choice.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}

type Props = {
  open: boolean
  onClose: () => void
  onCreate: (input: NewWorkflowInput) => void
}

export function NewWorkflowDialog({ open, onClose, onCreate }: Props) {
  const t = useT()
  const dialogRef = useRef<HTMLDialogElement>(null)
  const nameRef = useRef<HTMLInputElement>(null)
  const id = useId()
  const [name, setName] = useState(defaultName)
  const [mode, setMode] = useState<MediaKind>(DEFAULT_PROJECT.mode)
  const [gen, setGen] = useState<ProjectGen>(DEFAULT_PROJECT_GEN)
  // Cài đặt của máy (model video đang chọn): quyết định chất lượng video nào được đưa ra.
  const [settings, setSettings] = useState<GenSettings>(DEFAULT_GEN_SETTINGS)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (!open) {
      if (dialog.open) dialog.close()
      return
    }
    if (dialog.open) return
    // Mỗi lần mở là một lần tạo mới: trả về giá trị ban đầu, vẽ xong rồi mới mở (khỏi nháy giá trị cũ).
    // Đọc model video của máy trước; không đọc được thì vẫn cho tạo dự án (dùng mặc định).
    let cancelled = false
    loadGenSettings()
      .catch(() => DEFAULT_GEN_SETTINGS)
      .then((loaded) => {
        if (cancelled || dialog.open) return
        flushSync(() => {
          setName(defaultName())
          setMode(DEFAULT_PROJECT.mode)
          setSettings(loaded)
          setGen(DEFAULT_PROJECT_GEN)
        })
        dialog.showModal()
        nameRef.current?.select() // gõ là thay luôn tên mặc định
      })
    return () => {
      cancelled = true
    }
  }, [open])

  const videoSpec = findModel("video", settings.videoModel)
  const imageSpec = findModel("image", gen.imageModel)

  function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    // Chỉ lưu giá trị mà model đang chọn thật sự có (đổi model sau đó thì lúc chạy có ghi chú điều chỉnh).
    const checked: ProjectGen = {
      ...gen,
      videoResolution: videoSpec && tierOption(videoSpec, gen.videoResolution) ? gen.videoResolution : "",
      imageQuality: imageSpec && tierOption(imageSpec, gen.imageQuality) ? gen.imageQuality : "",
    }
    onCreate({ name: name.trim() || defaultName(), mode, gen: checked })
  }

  const tierChoices = (spec: typeof videoSpec): Choice[] =>
    spec?.tier
      ? [
          { value: "", label: t("new.qualityDefault") },
          ...spec.tier.options.map((option) => ({ value: option.value, label: tierLabel(option) })),
        ]
      : []

  return (
    <dialog ref={dialogRef} className="dialog dialog--new" onClose={onClose}>
      <form className="dialog-inner" onSubmit={handleSubmit}>
        <header className="dialog-head">
          <h2>
            <Icon name="newFile" />
            {t("new.title")}
          </h2>
        </header>
        <div className="dialog-body dialog-body--form">
          <label className="field-label" htmlFor={`${id}-name`}>
            {t("project.name")}
          </label>
          <input
            ref={nameRef}
            id={`${id}-name`}
            className="field field--text"
            type="text"
            value={name}
            maxLength={80}
            spellCheck={false}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />

          <fieldset className="seg-group">
            <legend className="field-label">{t("new.format")}</legend>
            <div className="seg">
              {MODE_OPTIONS.map((option) => (
                <label key={option.value} className="seg-item">
                  <input
                    type="radio"
                    name={`${id}-mode`}
                    value={option.value}
                    checked={mode === option.value}
                    onChange={() => setMode(option.value)}
                  />
                  <span>{option.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {mode === "video" ? (
            <>
              {videoSpec?.tier ? (
                <>
                  <SegGroup
                    legend={t("new.qualityVideo")}
                    name={`${id}-vres`}
                    value={gen.videoResolution}
                    choices={tierChoices(videoSpec)}
                    onChange={(value) => setGen((g) => ({ ...g, videoResolution: value }))}
                  />
                  <p className="field-note">{t("new.qualityCost")}</p>
                </>
              ) : videoSpec ? (
                <p className="field-note">{t("new.qualityNone", { model: videoSpec.label })}</p>
              ) : null}
              {videoSpec ? (
                <p className="field-note">{t("new.videoModelNote", { model: videoSpec.label })}</p>
              ) : null}
            </>
          ) : (
            <>
              <SegGroup
                legend={t("new.imageModel")}
                name={`${id}-imodel`}
                value={gen.imageModel}
                choices={IMAGE_MODELS.map((spec) => ({ value: spec.id, label: spec.label }))}
                onChange={(value) => setGen((g) => ({ ...g, imageModel: value, imageQuality: "" }))}
              />
              {imageSpec?.tier ? (
                <>
                  <SegGroup
                    legend={t("new.qualityImage")}
                    name={`${id}-iquality`}
                    value={gen.imageQuality}
                    choices={tierChoices(imageSpec)}
                    onChange={(value) => setGen((g) => ({ ...g, imageQuality: value }))}
                  />
                  <p className="field-note">{t("new.qualityCost")}</p>
                </>
              ) : imageSpec ? (
                <p className="field-note">{t("new.qualityNone", { model: imageSpec.label })}</p>
              ) : null}
            </>
          )}

          <p className="field-note">
            {t("new.note")}
          </p>
        </div>
        <footer className="dialog-foot">
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={onClose}>
              <Icon name="close" />
              {t("common.cancel")}
            </button>
            <button type="submit" className="btn btn--accent">
              <Icon name="plus" />
              {t("new.create")}
            </button>
          </div>
        </footer>
      </form>
    </dialog>
  )
}
