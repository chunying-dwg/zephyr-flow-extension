import { describe, expect, test } from "bun:test"
import type { AppEdge, AppNode, MediaKind } from "../types"
import { DEFAULT_GEN_CONFIG } from "./gen-models"
import { describeVideoRefusal, renderModesFor, videoRefVerdict } from "./ref-allow"

const at = { x: 0, y: 0 }
const media = (id: string): AppNode => ({ id, type: "media", position: at, data: { assetId: null, kind: null, name: "" } })
const agent = (id: string, disabled = false): AppNode =>
  ({ id, type: "agent", position: at, data: { ratio: "3:4", duration: 5, ...(disabled ? { disabled: true } : {}) } }) as AppNode
const gen = (id: string, mode: MediaKind, disabled = false): AppNode =>
  ({ id, type: "generate", position: at, data: { mode, ...(disabled ? { disabled: true } : {}) } }) as AppNode
const edge = (source: string, target: string, targetHandle?: string): AppEdge => ({
  id: `${source}-${target}`,
  source,
  target,
  ...(targetHandle ? { targetHandle } : {}),
})

describe("renderModesFor", () => {
  test("đã nối media → Agent (cổng refs) → node Tạo ảnh/video: chỉ tính các node Agent đó nối tới", () => {
    const nodes = [media("m"), agent("a"), gen("g-img", "image"), gen("g-vid", "video"), agent("b"), gen("g-other", "video")]
    const edges = [edge("m", "a", "refs"), edge("a", "g-img"), edge("b", "g-other")]
    expect(renderModesFor(nodes, edges, "m", "video")).toEqual(["image"])
  })

  test("Agent nhận video tắt / node nhận đang tắt: coi như không có; không còn gì thì quay về mọi node Tạo ảnh/video đang bật", () => {
    const nodes = [media("m"), agent("a", true), gen("g-img", "image"), gen("g-vid", "video"), gen("g-off", "video", true)]
    const edges = [edge("m", "a", "refs"), edge("a", "g-img")]
    expect(renderModesFor(nodes, edges, "m", "video")).toEqual(["image", "video"])
  })

  test("chưa nối: mọi node Tạo ảnh/video đang bật (không trùng); node tắt không tính", () => {
    const nodes = [media("m"), gen("g1", "image"), gen("g2", "image"), gen("g3", "video", true)]
    expect(renderModesFor(nodes, [], "m", "video")).toEqual(["image"])
    expect(renderModesFor(nodes, [], undefined, "video")).toEqual(["image"])
  })

  test("dự án chưa có node Tạo ảnh/video nào: lấy định dạng mặc định của dự án", () => {
    expect(renderModesFor([media("m")], [], "m", "image")).toEqual(["image"])
    expect(renderModesFor([media("m")], [], "m", "video")).toEqual(["video"])
  })

  test("dây nối vào cổng khác (text) không được coi là cổng tham chiếu", () => {
    const nodes = [media("m"), agent("a"), gen("g-img", "image"), gen("g-vid", "video")]
    expect(renderModesFor(nodes, [edge("m", "a", "text"), edge("a", "g-img")], "m", "video")).toEqual(["image", "video"])
  })
})

describe("videoRefVerdict", () => {
  const config = { ...DEFAULT_GEN_CONFIG }

  test("chế độ ảnh: mọi model ảnh hiện có đều không nhận video → từ chối, nêu tên model", () => {
    for (const imageModel of ["kling-4.0", "gemini-nano-banana-3", "gemini-3.1-flash-image", "gemini-3-pro-image"]) {
      const verdict = videoRefVerdict({ ...config, imageModel }, ["image"])
      expect(verdict.ok).toBe(false)
    }
    const verdict = videoRefVerdict({ ...config, imageModel: "gemini-nano-banana-3" }, ["image"])
    expect(verdict).toEqual({ ok: false, models: [{ kind: "image", label: "Nano Banana 3" }] })
  })

  test("chế độ video: Kling và Gemini Omni đều nhận video → cho phép", () => {
    expect(videoRefVerdict({ ...config, videoModel: "kling-4.0" }, ["video"])).toEqual({ ok: true })
    expect(videoRefVerdict({ ...config, videoModel: "gemini-omni-1.2-flash" }, ["video"])).toEqual({ ok: true })
  })

  test("chỉ cần MỘT chế độ tới được model nhận video là đủ (ảnh + video → cho phép)", () => {
    expect(videoRefVerdict({ ...config, imageModel: "gemini-nano-banana-3" }, ["image", "video"])).toEqual({ ok: true })
  })

  test("model lạ (id không có trong danh sách): không chặn, để lúc chạy báo", () => {
    expect(videoRefVerdict({ ...config, imageModel: "model-khong-co" }, ["image"])).toEqual({ ok: true })
    expect(videoRefVerdict({ ...config, videoModel: "model-khong-co" }, ["video"])).toEqual({ ok: true })
  })

  test("không có chế độ nào: không chặn", () => {
    expect(videoRefVerdict(config, [])).toEqual({ ok: true })
  })
})

describe("describeVideoRefusal", () => {
  test("nêu tên model và loại; không có gì khác", () => {
    const text = describeVideoRefusal({ ok: false, models: [{ kind: "image", label: "Nano Banana 3" }, { kind: "image", label: "Kling Image 4.0" }] })
    expect(text).toContain("Nano Banana 3 (Ảnh)")
    expect(text).toContain("Kling Image 4.0 (Ảnh)")
    expect(text).not.toContain("{models}")
  })
})
