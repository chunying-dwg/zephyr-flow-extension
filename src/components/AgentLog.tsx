// Nhật ký của riêng một Agent (các dòng có `source` = id node). Tự cuộn xuống dòng mới nhất,
// trừ khi người dùng đã cuộn lên đọc dòng cũ.

import { useEffect, useRef, useState } from "react"
import { tn, useT } from "../i18n"
import {
  LEVEL_LABELS,
  formatClock,
  formatLogText,
  tokenizeJson,
  useLogs,
  logsOfSource,
  type LogEntry,
} from "../lib/logs"
import { Icon } from "../ui/icons"

/** Cách đáy chừng này (px) vẫn coi là đang bám đáy. */
const STICK_DISTANCE = 24

function LogLine({ entry }: { entry: LogEntry }) {
  return (
    <div className={`alog alog--${entry.level}`}>
      <div className="alog-row">
        <time className="alog-time">{formatClock(entry.time)}</time>
        {entry.level === "info" ? null : (
          <span className="alog-level">{LEVEL_LABELS[entry.level]}</span>
        )}
        <span className="alog-msg">{entry.message}</span>
      </div>
      {entry.detail ? (
        <pre className="alog-json">
          {tokenizeJson(entry.detail).map((token, i) => (
            <span key={i} className={`tok tok--${token.kind}`}>
              {token.text}
            </span>
          ))}
        </pre>
      ) : null}
    </div>
  )
}

export function AgentLog({ source }: { source: string }) {
  const t = useT()
  const entries = useLogs((s) => s.entries)
  const lines = logsOfSource(entries, source)
  const scrollRef = useRef<HTMLDivElement>(null)
  const stick = useRef(true)
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null)

  useEffect(() => {
    const el = scrollRef.current
    if (el && stick.current) el.scrollTop = el.scrollHeight
  }, [lines.length])

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(null), 1600)
    return () => clearTimeout(timer)
  }, [copied])

  function handleScroll() {
    const el = scrollRef.current
    if (!el) return
    stick.current = el.scrollHeight - el.scrollTop - el.clientHeight <= STICK_DISTANCE
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formatLogText(lines))
      setCopied("ok")
    } catch {
      setCopied("fail")
    }
  }

  return (
    <section className="agent-log" aria-label={t("log.region")}>
      <header className="agent-log-head">
        <h3>{t("log.title")}</h3>
        <span className="agent-log-count">{tn("log.count", lines.length)}</span>
        {copied ? <span className="agent-log-copied">{copied === "ok" ? t("log.copied") : t("log.copyFail")}</span> : null}
        <button
          type="button"
          className="tool agent-log-copy"
          title={t("log.copy")}
          aria-label={t("log.copy")}
          disabled={lines.length === 0}
          onClick={() => void handleCopy()}
        >
          <Icon name="copy" />
        </button>
      </header>
      <div ref={scrollRef} className="agent-log-scroll" role="log" tabIndex={0} onScroll={handleScroll}>
        {lines.length === 0 ? (
          <p className="agent-log-empty">{t("log.empty")}</p>
        ) : (
          lines.map((entry) => <LogLine key={entry.id} entry={entry} />)
        )}
      </div>
    </section>
  )
}
