// Thanh icon dọc ở góc trên bên phải: tạo mới / mở / lưu / lưu thành dự án, và dưới cùng là
// nút đổi ngôn ngữ (Việt / Anh) và chế độ sáng / tối. Cùng kiểu với thanh công cụ bên trái; tên nút nằm ở title (rê chuột) và aria-label.

import { useLang, useT } from "../i18n"
import { useTheme } from "../lib/theme"
import { Icon, type IconName } from "../ui/icons"

type Props = {
  onNew: () => void
  onOpen: () => void
  onSave: () => void
  onSaveAs: () => void
  onHistory: () => void
}

type Action = {
  key: string
  icon: IconName
  label: string
  title: string
  /** Chữ nhỏ ở góc nút (mã ngôn ngữ đang dùng). */
  badge?: string
  primary?: boolean
  separatorBefore?: boolean
  onClick: () => void
}

export function FileToolbar({ onNew, onOpen, onSave, onSaveAs, onHistory }: Props) {
  const t = useT()
  const theme = useTheme((s) => s.theme)
  const toggleTheme = useTheme((s) => s.toggleTheme)
  const lang = useLang((s) => s.lang)
  const toggleLang = useLang((s) => s.toggleLang)
  const themeLabel = t(theme === "dark" ? "file.toLight" : "file.toDark")

  const actions: Action[] = [
    {
      key: "new",
      icon: "newFile",
      label: t("file.new"),
      title: t("file.newTitle"),
      onClick: onNew,
    },
    { key: "open", icon: "open", label: t("file.open"), title: t("file.open"), onClick: onOpen },
    {
      key: "save",
      icon: "save",
      label: t("file.save"),
      title: t("file.saveTitle"),
      primary: true,
      onClick: onSave,
    },
    {
      key: "saveAs",
      icon: "saveAs",
      label: t("file.saveAs"),
      title: t("file.saveAsTitle"),
      onClick: onSaveAs,
    },
    {
      key: "history",
      icon: "history",
      label: t("file.history"),
      title: t("file.historyTitle"),
      onClick: onHistory,
    },
    {
      key: "language",
      icon: "globe",
      label: t("file.language"),
      title: t("file.language"),
      badge: lang.toUpperCase(),
      separatorBefore: true,
      onClick: toggleLang,
    },
    {
      key: "theme",
      // Đang tối thì hiện mặt trời (bấm để sáng), đang sáng thì hiện mặt trăng.
      icon: theme === "dark" ? "sun" : "moon",
      label: themeLabel,
      title: themeLabel,
      onClick: toggleTheme,
    },
  ]

  return (
    <nav className="toolbar toolbar--right" aria-label={t("file.aria")}>
      {actions.map((action) => (
        <div key={action.key} className="toolbar-item">
          {action.separatorBefore ? <span className="tool-sep" role="separator" /> : null}
          <button
            type="button"
            className={`tool${action.primary ? " tool--primary" : ""}`}
            title={action.title}
            aria-label={action.label}
            onClick={action.onClick}
          >
            <Icon name={action.icon} fit />
            {action.badge ? <span className="tool-badge">{action.badge}</span> : null}
          </button>
        </div>
      ))}
    </nav>
  )
}
