import type { NodeProps } from "@xyflow/react"
import { useT } from "../i18n"
import { useWorkflow } from "../store"
import type { PromptNode } from "../types"
import { NodeShell } from "./NodeShell"

export function PromptNodeView({ id, data }: NodeProps<PromptNode>) {
  const t = useT()
  const updateNodeData = useWorkflow((s) => s.updateNodeData)
  const commit = useWorkflow((s) => s.commit)

  return (
    <NodeShell kind="prompt" id={id}>
      {/* nodrag: bôi đen chữ không kéo node. nowheel: cuộn trong ô thay vì zoom/pan canvas. */}
      <textarea
        className="nodrag nowheel"
        rows={5}
        value={data.text}
        placeholder={t("prompt.placeholder")}
        spellCheck={false}
        aria-label={t("node.prompt.label")}
        onChange={(e) => updateNodeData(id, "prompt", { text: e.target.value })}
        onBlur={commit}
      />
    </NodeShell>
  )
}
