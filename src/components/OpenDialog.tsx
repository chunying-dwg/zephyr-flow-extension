import { useEffect, useRef, useState } from "react"
import { flushSync } from "react-dom"
import { newId } from "../graph/defs"
import { LOCALES, useLang, useT } from "../i18n"
import { buildExport, downloadJson, exportFileName } from "../lib/export"
import { progressOf } from "../lib/runs"
import { deleteWorkflow, listWorkflows, saveWorkflow, type SavedWorkflow } from "../lib/storage"
import { duplicateWorkflow } from "../lib/workflow-copy"
import { Icon } from "../ui/icons"
import { toast } from "../ui/toast"
import { RunChip } from "./RunChip"

type Props = {
  open: boolean
  onClose: () => void
  onOpenWorkflow: (workflow: SavedWorkflow) => void
  onNew: () => void
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export function OpenDialog({ open, onClose, onOpenWorkflow, onNew }: Props) {
  const t = useT()
  const lang = useLang((s) => s.lang)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [workflows, setWorkflows] = useState<SavedWorkflow[]>([])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (open && !dialog.open) {
      listWorkflows()
        .then((list) => {
          // Vẽ danh sách xong rồi mới mở, nếu không hộp thoại hiện "chưa có workflow" một khung hình.
          flushSync(() => setWorkflows(list))
          dialog.showModal()
        })
        .catch((error: unknown) => {
          toast(t("open.listFail", { error: errorMessage(error) }), "error")
          onClose()
        })
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open, onClose])

  async function handleDelete(workflow: SavedWorkflow) {
    if (!confirm(t("open.deleteConfirm", { name: workflow.name }))) return
    try {
      await deleteWorkflow(workflow.id)
      setWorkflows(await listWorkflows())
    } catch (error) {
      toast(t("common.deleteFailed", { error: errorMessage(error) }), "error")
    }
  }

  // Nhân bản: bản sao có id mới và tên không trùng, mang theo cả ảnh / video và kết quả đã tạo; không đụng tới bản gốc.
  async function handleCopy(workflow: SavedWorkflow) {
    try {
      const copy = duplicateWorkflow(workflow, await listWorkflows(), t("open.copySuffix"), newId("w"), Date.now())
      await saveWorkflow(copy)
      setWorkflows(await listWorkflows())
      toast(t("open.copied", { name: copy.name }), "info")
    } catch (error) {
      toast(t("open.copyFail", { error: errorMessage(error) }), "error")
    }
  }

  function handleDownload(workflow: SavedWorkflow) {
    const fileName = exportFileName(workflow.name)
    try {
      downloadJson(fileName, buildExport(workflow))
      toast(t("common.downloaded", { file: fileName }), "info")
    } catch (error) {
      toast(t("common.downloadFailed", { error: errorMessage(error) }), "error")
    }
  }

  return (
    <dialog ref={dialogRef} className="dialog dialog--open" onClose={onClose}>
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2>
            <Icon name="open" />
            {t("open.title")}
          </h2>
          <button type="button" className="btn" onClick={onNew}>
            <Icon name="newFile" />
            {t("new.title")}
          </button>
        </header>
        <ul className="workflow-list">
          {workflows.length === 0 ? (
            <li className="workflow-empty">{t("open.empty")}</li>
          ) : (
            workflows.map((workflow) => {
              // Mọi dự án đều có tiến trình: chưa có node nào chạy được (Agent, Tạo ảnh/video) thì là "Chưa chạy" và không có số đếm.
              const progress = progressOf(workflow.snapshot.nodes, workflow.runs, workflow.snapshot.edges)
              return (
              <li key={workflow.id} className="workflow-item">
                <div className="workflow-info">
                  <strong>{workflow.name}</strong>
                  <span>{new Date(workflow.updatedAt).toLocaleString(LOCALES[lang])}</span>
                </div>
                <RunChip
                  status={progress.status}
                  {...(progress.total > 0 ? { detail: `${progress.done}/${progress.total}` } : {})}
                />
                <button
                  type="button"
                  className="btn btn--accent"
                  onClick={() => onOpenWorkflow(workflow)}
                >
                  <Icon name="open" />
                  {t("common.open")}
                </button>
                <button
                  type="button"
                  className="btn"
                  title={t("open.copyTitle")}
                  onClick={() => void handleCopy(workflow)}
                >
                  <Icon name="copy" />
                  {t("open.copy")}
                </button>
                <button type="button" className="btn" onClick={() => handleDownload(workflow)}>
                  <Icon name="download" />
                  {t("common.download")}
                </button>
                <button type="button" className="btn" onClick={() => void handleDelete(workflow)}>
                  <Icon name="trash" />
                  {t("common.delete")}
                </button>
              </li>
              )
            })
          )}
        </ul>
        <footer className="dialog-foot">
          <button type="button" className="btn btn--solid" onClick={onClose}>
            <Icon name="close" />
            {t("common.close")}
          </button>
        </footer>
      </div>
    </dialog>
  )
}
