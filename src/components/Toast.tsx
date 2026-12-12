import { useToast } from "../ui/toast"

export function Toast() {
  const message = useToast((s) => s.message)
  const visible = useToast((s) => s.visible)
  return (
    <div className={`toast${visible ? " is-visible" : ""}`} role="status" aria-live="polite">
      {message}
    </div>
  )
}
