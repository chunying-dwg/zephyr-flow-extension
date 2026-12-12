// Chế độ sáng / tối. Lựa chọn nằm ở localStorage (không phải chrome.storage) để `public/theme-init.js`
// đọc được đồng bộ trước khi trang vẽ lần đầu, tránh nháy sai màu. Chưa chọn thì mặc định là tối.
// Nếu đổi khóa lưu hoặc giá trị ở đây thì phải đổi cả theme-init.js.

import { create } from "zustand"

export type Theme = "dark" | "light"

export const THEME_KEY = "theme"

function readStoredTheme(): Theme {
  try {
    return localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark"
  } catch {
    return "dark"
  }
}

function applyTheme(theme: Theme): void {
  document.documentElement.dataset.theme = theme
}

type ThemeState = {
  theme: Theme
  toggleTheme: () => void
}

export const useTheme = create<ThemeState>((set, get) => ({
  theme: readStoredTheme(),
  toggleTheme: () => {
    const theme: Theme = get().theme === "dark" ? "light" : "dark"
    applyTheme(theme)
    try {
      localStorage.setItem(THEME_KEY, theme)
    } catch {
      // Không lưu được (bị chặn storage) thì lần mở sau quay về mặc định, nhưng phiên này vẫn đổi được.
    }
    set({ theme })
  },
}))

// Đồng bộ thuộc tính ngay khi module nạp, phòng khi theme-init.js không chạy.
applyTheme(useTheme.getState().theme)
