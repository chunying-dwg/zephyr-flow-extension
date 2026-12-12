import { create } from "zustand"
import { log, type LogLevel } from "../lib/logs"

const VISIBLE_MS = 3200

type ToastState = {
  message: string
  visible: boolean
  show: (message: string) => void
}

let timer: ReturnType<typeof setTimeout> | undefined

export const useToast = create<ToastState>()((set) => ({
  message: "",
  visible: false,
  show: (message) => {
    clearTimeout(timer)
    set({ message, visible: true })
    timer = setTimeout(() => set({ visible: false }), VISIBLE_MS)
  },
}))

/**
 * Hiện thông báo ngắn và ghi luôn vào nhật ký (cùng mức; `detail` là dữ liệu kèm theo, hiện dạng JSON;
 * `source` là id node nếu thông báo thuộc về một node, vd. một Agent).
 * Dùng được ngoài component (store, handler…).
 */
export function toast(message: string, level: LogLevel = "info", detail?: unknown, source?: string): void {
  useToast.getState().show(message)
  log[level](message, detail, source)
}
