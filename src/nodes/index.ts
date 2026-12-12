import { AgentNodeView } from "./AgentNode"
import { GenerateNodeView } from "./GenerateNode"
import { MediaNodeView } from "./MediaNode"
import { PromptNodeView } from "./PromptNode"

// Phải là hằng ở cấp module: React Flow cảnh báo nếu `nodeTypes` đổi tham chiếu mỗi lần render.
export const nodeTypes = {
  media: MediaNodeView,
  prompt: PromptNodeView,
  agent: AgentNodeView,
  generate: GenerateNodeView,
}
