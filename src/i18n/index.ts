// Đa ngôn ngữ Việt / Anh.
//
// - `t(key, params)` đọc ngôn ngữ hiện tại tại thời điểm gọi, nên dùng được cả ngoài component (store, run-engine, toast…).
// - Component phải đăng ký theo dõi ngôn ngữ (`useT()` hoặc `useLang()`) để vẽ lại khi người dùng đổi.
// - Bảng nhãn dựng sẵn (RUN_LABELS, NODE_DEFS…) dùng getter / `lazyLabels`: đọc lúc nào dịch lúc đó.
//   ĐỪNG spread hay sao chép chúng ra object mới ở cấp module — giá trị sẽ bị chốt theo ngôn ngữ lúc nạp.
// - Dữ liệu lưu của người dùng (tên dự án, lời nhắc…) không bao giờ bị dịch. Các dòng nhật ký đã ghi giữ nguyên
//   ngôn ngữ lúc ghi (nhật ký chỉ nằm trong bộ nhớ, không lưu qua lần mở sau).
//
// Lựa chọn nằm ở localStorage (đồng bộ, như chế độ sáng/tối). Chưa chọn thì mặc định tiếng Việt.

import { create } from "zustand"
import { en } from "./en"
import { vi, type Messages, type MsgKey } from "./vi"

export type { MsgKey }
export type Lang = "vi" | "en"

export const LANGS: readonly Lang[] = ["vi", "en"]
export const LANG_KEY = "lang"
export const DEFAULT_LANG: Lang = "vi"

const DICTIONARIES: Record<Lang, Messages> = { vi, en }

/** Mã locale cho `toLocaleString` và thuộc tính `lang` của trang. */
export const LOCALES: Record<Lang, string> = { vi: "vi-VN", en: "en-US" }

function isLang(value: unknown): value is Lang {
  return value === "vi" || value === "en"
}

function readStoredLang(): Lang {
  try {
    const stored = localStorage.getItem(LANG_KEY)
    return isLang(stored) ? stored : DEFAULT_LANG
  } catch {
    // Không có localStorage (bị chặn, hoặc chạy ngoài trình duyệt như khi test).
    return DEFAULT_LANG
  }
}

/** Cập nhật `<html lang>` và tiêu đề tab theo ngôn ngữ (bỏ qua khi không có DOM). */
function applyLang(lang: Lang): void {
  if (typeof document === "undefined") return
  document.documentElement.lang = lang
  document.title = DICTIONARIES[lang]["app.title"]
}

type LangState = {
  lang: Lang
  setLang: (lang: Lang) => void
  toggleLang: () => void
}

export const useLang = create<LangState>((set, get) => ({
  lang: readStoredLang(),
  setLang: (lang) => {
    if (lang === get().lang) return
    applyLang(lang)
    try {
      localStorage.setItem(LANG_KEY, lang)
    } catch {
      // Không lưu được thì lần mở sau quay về mặc định, nhưng phiên này vẫn đổi được.
    }
    set({ lang })
  },
  toggleLang: () => get().setLang(get().lang === "vi" ? "en" : "vi"),
}))

applyLang(useLang.getState().lang)

export function currentLang(): Lang {
  return useLang.getState().lang
}

export type Params = Readonly<Record<string, string | number>>

function interpolate(template: string, params: Params | undefined): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name]
    return value === undefined ? whole : String(value)
  })
}

/** Dịch một khóa theo ngôn ngữ hiện tại, thay `{tên}` bằng giá trị trong `params`. */
export function t(key: MsgKey, params?: Params, lang: Lang = currentLang()): string {
  return interpolate(DICTIONARIES[lang][key], params)
}

/** Khóa số nhiều: mỗi `base` có `base.one` và `base.other`. `n` tự được đưa vào `params`. */
type PluralBase = { [K in MsgKey]: K extends `${infer B}.other` ? B : never }[MsgKey]

export function tn(
  base: PluralBase,
  n: number,
  params?: Params,
  lang: Lang = currentLang()
): string {
  // Tiếng Anh tách số ít (đúng 1); tiếng Việt không chia số nhưng vẫn có đủ hai khóa để hai bản cùng hình dạng.
  const form = n === 1 ? "one" : "other"
  // `${base}.${form}` luôn là khóa hợp lệ: i18n.test.ts kiểm tra mọi `.other` đều có `.one` đi kèm.
  return t(`${base}.${form}` as MsgKey, { n, ...params }, lang)
}

/** Hàm dịch gắn với ngôn ngữ hiện tại; gọi trong component để vẽ lại khi đổi ngôn ngữ. */
export function useT(): typeof t {
  useLang((s) => s.lang)
  return t
}

/** Chỉ để đăng ký theo dõi (component dùng nhãn dựng sẵn mà không gọi `t` trực tiếp). Trả về ngôn ngữ hiện tại. */
export function useCurrentLang(): Lang {
  return useLang((s) => s.lang)
}

/**
 * Bảng nhãn `Record<K, string>` dịch theo ngôn ngữ lúc đọc: `LABELS[key]` luôn ra chữ của ngôn ngữ hiện tại.
 */
export function lazyLabels<K extends string>(keys: Readonly<Record<K, MsgKey>>): Record<K, string> {
  // Object rỗng được lấp đủ mọi khóa K ngay bên dưới (bằng getter), nên ép kiểu ở đây là an toàn.
  const labels = {} as Record<K, string>
  for (const name of Object.keys(keys) as K[]) {
    Object.defineProperty(labels, name, { enumerable: true, get: () => t(keys[name]) })
  }
  return labels
}
