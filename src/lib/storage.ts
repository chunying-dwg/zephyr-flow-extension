// Lưu trữ trong chrome.storage.local (có quyền unlimitedStorage).
//   draft         — bản nháp tự lưu: tên, graph, góc nhìn (nhỏ, ghi thường xuyên)
//   draftAssets   — ảnh/video của bản nháp (nặng, chỉ ghi khi danh sách file đổi)
//   workflow:<id> — mỗi dự án đã lưu một khóa riêng (kèm ảnh/video). Tự lưu ghi thường xuyên nên chỉ ghi đúng dự án đang mở,
//                   không đọc / ghi lại các dự án khác. Bản cũ gom hết trong khóa `workflows` (một map): được chuyển sang khi chạm tới.
//
// Mọi thứ đọc ra đều là `unknown` rồi được kiểm tra lại: dữ liệu có thể do phiên bản cũ ghi.

import type { Viewport } from "@xyflow/react"
import { parseClip, type FlowClip } from "../graph/clipboard"
import { sanitizeSnapshot, type Snapshot } from "../graph/snapshot"
import { defaultName, type Assets, type Session } from "../store"
import { isRecord } from "../types"
import { parseGenSettings, type GenSettings } from "./gen-models"
import type { ProviderId } from "./providers"
import { parseRuns, type RunStatus } from "./runs"

const DRAFT = "draft"
const DRAFT_ASSETS = "draftAssets"
/** Khóa gom mọi dự án của bản cũ (map id → dự án); chỉ còn để đọc và chuyển sang khóa riêng từng dự án. */
const LEGACY_WORKFLOWS = "workflows"
const WORKFLOW_PREFIX = "workflow:"
const workflowKey = (id: string): string => `${WORKFLOW_PREFIX}${id}`
// Khoá API nằm riêng, không bao giờ đi vào bản nháp hay workflow đã lưu (vì có thể được chia sẻ/xuất).
// Mỗi nhà cung cấp một ô khóa riêng, độc lập nhau: `kling`, `gemini` (node Agent dùng khóa của hãng sở hữu model đã chọn).
export type KeySlot = ProviderId
const KEY_NAMES: Readonly<Record<KeySlot, string>> = { kling: "klingKey", gemini: "geminiKey" }
/** Tên khóa trong chrome.storage.local của một ô (để giao diện nghe `chrome.storage.onChanged`; KHÔNG dùng để đọc giá trị). */
export function keyStorageName(slot: KeySlot): string {
  return KEY_NAMES[slot]
}
/**
 * Dữ liệu của các bản cũ không còn dùng ở đâu nên xóa khỏi máy: khóa Runway (`apiKey`, đã bỏ hẳn Runway), khóa và địa chỉ của
 * mô hình ngôn ngữ (`llmKey`, `llmSettings`; Agent không còn gọi LLM).
 */
export function removeLegacyKeys(): Promise<void> {
  return chrome.storage.local.remove(["apiKey", "llmKey", "llmSettings"])
}
// Model sinh ảnh/video người dùng chọn: cài đặt của máy này như khóa, không nằm trong dự án hay file xuất.
/** Tên khóa trong chrome.storage.local (để giao diện nghe `chrome.storage.onChanged` và tự cập nhật khi đổi ở nơi khác). */
export const GEN_SETTINGS = "genSettings"

export type SavedWorkflow = {
  id: string
  name: string
  updatedAt: number
  snapshot: Snapshot
  assets: Assets
  /** Tiến trình các node đã có kết quả (xong / lỗi) lúc bấm Lưu; bản cũ không có. */
  runs: Record<string, RunStatus>
}

export type Draft = {
  session: Session
  viewport: Viewport | null
  snapshot: Snapshot
  assets: Assets
}

export type DraftMeta = {
  id: string | null
  name: string
  dirty: boolean
  viewport: Viewport
  snapshot: Snapshot
}

function parseAssets(raw: unknown): Assets {
  const assets: Assets = {}
  if (!isRecord(raw)) return assets
  for (const [id, url] of Object.entries(raw)) {
    if (typeof url === "string") assets[id] = url
  }
  return assets
}

function parseViewport(raw: unknown): Viewport | null {
  if (!isRecord(raw)) return null
  const { x, y, zoom } = raw
  if (typeof x !== "number" || typeof y !== "number" || typeof zoom !== "number") return null
  return { x, y, zoom }
}

function parseWorkflow(raw: unknown): SavedWorkflow | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null
  return {
    id: raw.id,
    name: typeof raw.name === "string" && raw.name ? raw.name : defaultName(),
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : 0,
    snapshot: sanitizeSnapshot(raw.snapshot),
    assets: parseAssets(raw.assets),
    runs: parseRuns(raw.runs),
  }
}

export async function loadDraft(): Promise<Draft | null> {
  const stored: Record<string, unknown> = await chrome.storage.local.get([DRAFT, DRAFT_ASSETS])
  const meta = stored[DRAFT]
  if (!isRecord(meta)) return null
  return {
    session: {
      id: typeof meta.id === "string" ? meta.id : null,
      name: typeof meta.name === "string" && meta.name ? meta.name : defaultName(),
      dirty: meta.dirty === true,
    },
    viewport: parseViewport(meta.viewport),
    snapshot: sanitizeSnapshot(meta.snapshot),
    assets: parseAssets(stored[DRAFT_ASSETS]),
  }
}

/** `assets` = null nghĩa là không đổi, khỏi ghi lại phần nặng. */
export function saveDraft(meta: DraftMeta, assets: Assets | null): Promise<void> {
  const entries: Record<string, unknown> = { [DRAFT]: meta }
  if (assets) entries[DRAFT_ASSETS] = assets
  return chrome.storage.local.set(entries)
}

/**
 * Chuyển các dự án của bản cũ (khóa `workflows`) sang khóa riêng từng dự án rồi xóa khóa cũ. Dự án đã có khóa riêng thì không bị ghi đè
 * (nếu lần chuyển trước dừng giữa chừng, bản mới hơn còn nguyên). Không có khóa cũ = không làm gì.
 */
async function migrateLegacyWorkflows(): Promise<void> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(LEGACY_WORKFLOWS)
  const legacy = stored[LEGACY_WORKFLOWS]
  if (!isRecord(legacy)) return
  const ids = Object.keys(legacy)
  const existing: Record<string, unknown> = await chrome.storage.local.get(ids.map(workflowKey))
  const entries: Record<string, unknown> = {}
  for (const id of ids) if (!(workflowKey(id) in existing)) entries[workflowKey(id)] = legacy[id]
  if (Object.keys(entries).length > 0) await chrome.storage.local.set(entries)
  await chrome.storage.local.remove(LEGACY_WORKFLOWS)
}

// Lưu / xóa chạy thường xuyên: chỉ kiểm tra khóa cũ một lần mỗi lần mở editor (lỗi thì lần sau thử lại).
let migration: Promise<void> | null = null
function ensureMigrated(): Promise<void> {
  migration ??= migrateLegacyWorkflows().catch((error: unknown) => {
    migration = null
    throw error
  })
  return migration
}

export async function listWorkflows(): Promise<SavedWorkflow[]> {
  await migrateLegacyWorkflows() // mở danh sách là hiếm: kiểm tra lại, phòng khi khóa cũ vừa được ghi từ bản khác
  const stored: Record<string, unknown> = await chrome.storage.local.get(null)
  const list: SavedWorkflow[] = []
  for (const [key, raw] of Object.entries(stored)) {
    if (!key.startsWith(WORKFLOW_PREFIX)) continue
    const workflow = parseWorkflow(raw)
    if (workflow) list.push(workflow)
  }
  return list.sort((a, b) => b.updatedAt - a.updatedAt)
}

/** Chỉ ghi đúng dự án này (không đọc / ghi lại các dự án khác): tự lưu gọi hàm này thường xuyên. */
export async function saveWorkflow(workflow: SavedWorkflow): Promise<void> {
  await ensureMigrated()
  await chrome.storage.local.set({ [workflowKey(workflow.id)]: workflow })
}

export async function deleteWorkflow(id: string): Promise<void> {
  await ensureMigrated()
  await chrome.storage.local.remove(workflowKey(id))
}

// Lưu ý: chrome.storage.local không mã hoá — ai dùng được hồ sơ Chrome này đều đọc được khoá.

export async function hasApiKey(slot: KeySlot): Promise<boolean> {
  return (await readApiKey(slot)) !== null
}

export function saveApiKey(slot: KeySlot, key: string): Promise<void> {
  return chrome.storage.local.set({ [KEY_NAMES[slot]]: key })
}

export function clearApiKey(slot: KeySlot): Promise<void> {
  return chrome.storage.local.remove(KEY_NAMES[slot])
}

/**
 * Đọc khóa để gắn vào yêu cầu gửi nhà cung cấp. CHỈ dành cho `provider.ts`: giao diện tuyệt đối không đọc khóa ngược ra
 * (chỉ hỏi `hasApiKey`), và giá trị này không được đưa vào log, toast, dự án hay file xuất.
 */
export async function readApiKey(slot: KeySlot): Promise<string | null> {
  const name = KEY_NAMES[slot]
  const stored: Record<string, unknown> = await chrome.storage.local.get(name)
  const key = stored[name]
  return typeof key === "string" && key.length > 0 ? key : null
}

export async function loadGenSettings(): Promise<GenSettings> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(GEN_SETTINGS)
  return parseGenSettings(stored[GEN_SETTINGS])
}

export function saveGenSettings(settings: GenSettings): Promise<void> {
  return chrome.storage.local.set({ [GEN_SETTINGS]: settings })
}

// Bản chép của "Sao chép workflow": MỘT ô duy nhất của cả máy (không thuộc dự án nào), nên dán được sang dự án / thẻ khác và còn sau khi tải lại.
// Có thể chứa ảnh/video của các node đã chép (unlimitedStorage lo phần dung lượng). Không bao giờ chứa khóa API: chỉ node, dây và ảnh/video của nhóm.
/** Tên khóa trong chrome.storage.local (để giao diện nghe `chrome.storage.onChanged` và biết có gì để dán không). */
export const FLOW_CLIPBOARD = "flowClipboard"

export function saveFlowClip(clip: FlowClip): Promise<void> {
  return chrome.storage.local.set({ [FLOW_CLIPBOARD]: clip })
}

export async function loadFlowClip(): Promise<FlowClip | null> {
  const stored: Record<string, unknown> = await chrome.storage.local.get(FLOW_CLIPBOARD)
  return parseClip(stored[FLOW_CLIPBOARD])
}
