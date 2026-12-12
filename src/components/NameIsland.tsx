import { MODE_LABELS } from "../graph/defs"
import { useT } from "../i18n"
import { findModel, resolveProjectGen, tierValueLabel } from "../lib/gen-models"
import { useWorkflow } from "../store"

/**
 * "Đảo" nhỏ nổi ở đáy vùng làm việc: tên dự án (sửa tại chỗ), thiết lập của dự án (định dạng, model ảnh, chất lượng; chọn lúc tạo,
 * không đổi được sau đó) và chấm báo có thay đổi chưa lưu. Khung và thời lượng không ở đây: mỗi Agent có riêng.
 */
export function NameIsland() {
  const t = useT()
  const session = useWorkflow((s) => s.session)
  const defaults = useWorkflow((s) => s.defaults)
  const rename = useWorkflow((s) => s.rename)
  const gen = resolveProjectGen(defaults.gen)
  // Đảo phải gọn: chỉ hiện định dạng và chất lượng người dùng đã chọn; đầy đủ (kể cả model ảnh) nằm ở tooltip.
  const shown: string[] = [MODE_LABELS[defaults.mode]]
  const detail: string[] = []
  if (defaults.mode === "video") {
    if (gen.videoResolution) shown.push(tierValueLabel(gen.videoResolution))
  } else {
    detail.push(findModel("image", gen.imageModel)?.label ?? gen.imageModel)
    if (gen.imageQuality) shown.push(tierValueLabel(gen.imageQuality))
  }
  const title = [t("project.metaTitle"), [...shown, ...detail].join(" · ")].join("\n")

  return (
    <div className="island">
      <input
        className="workflow-name"
        type="text"
        value={session.name}
        maxLength={80}
        spellCheck={false}
        aria-label={t("project.name")}
        onChange={(e) => rename(e.target.value)}
      />
      <span className="island-meta" title={title}>
        {shown.join(" · ")}
      </span>
      {session.dirty ? <span className="dirty-dot" title={t("project.dirty")} /> : null}
    </div>
  )
}
