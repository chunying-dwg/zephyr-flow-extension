import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { useWorkflow } from "../store"
import type { AppNode } from "../types"
import { useToast } from "../ui/toast"
import { ImageUrlError } from "./image-url"
import { addMediaFromUrl, emptySelectedMediaId, looksLikeVideoUrl, pasteText, readPastedUrl, type PasteDeps } from "./paste-media"

const at = { x: 0, y: 0 }
const media = (id: string, over: Partial<Extract<AppNode, { type: "media" }>["data"]> = {}, selected = false): AppNode => ({
  id,
  type: "media",
  position: at,
  selected,
  data: { assetId: null, kind: null, name: "", ...over },
})
const prompt = (id: string, selected = false): AppNode => ({ id, type: "prompt", position: at, selected, data: { text: "mèo" } })

const IMG = "https://cdn.example.test/a/cat.png?X-Amz-Signature=SECRET"
const VID = "https://clips.example.test/v/clip.mp4?sig=SECRET"

function setNodes(nodes: AppNode[]) {
  useWorkflow.setState({ nodes, edges: [], assets: {} })
}

/** Bản giả: ghi lại lời gọi, không chạm mạng / chrome. */
function fakeDeps(over: Partial<PasteDeps> = {}): PasteDeps & { loaded: string[] } {
  const loaded: string[] = []
  return {
    loaded,
    loadImage: async (url) => {
      loaded.push(url)
      return { dataUrl: "data:image/webp;base64,AAAA", name: "cat.png" }
    },
    videoSentInline: async () => false,
    checkVideo: async () => ({ ok: true }),
    ...over,
  }
}

function mediaNodes(): Extract<AppNode, { type: "media" }>[] {
  return useWorkflow.getState().nodes.filter((n): n is Extract<AppNode, { type: "media" }> => n.type === "media")
}

beforeEach(() => setNodes([]))
afterEach(() => useToast.setState({ message: "", visible: false }))

describe("readPastedUrl", () => {
  test("một URL http(s) trên một dòng: nhận, chuẩn hóa, bỏ khoảng trắng hai đầu", () => {
    expect(readPastedUrl("  https://cdn.example.test/a.png \n")).toEqual({ ok: true, url: "https://cdn.example.test/a.png" })
    expect(readPastedUrl("http://a.test")).toEqual({ ok: true, url: "http://a.test/" })
  })

  test("không phải URL (chữ thường, nhiều dòng, có khoảng trắng, không có scheme://): null, để việc dán cho chỗ khác", () => {
    for (const text of ["", "   ", "xin chào", "cdn.example.test/a.png", "https://a.test/x https://b.test/y", "https://a.test/x\nhttps://b.test/y", "javascript:alert(1)", "data:image/png;base64,AAAA"]) {
      expect(readPastedUrl(text)).toBeNull()
    }
  })

  test("đã có dạng URL nhưng không dùng được thì nêu lý do", () => {
    expect(readPastedUrl("ftp://a.test/x.png")).toEqual({ ok: false, reason: "scheme" })
    expect(readPastedUrl("https://user:pw@a.test/x.png")).toEqual({ ok: false, reason: "credentials" })
    expect(readPastedUrl(`https://a.test/${"x".repeat(2100)}`)).toEqual({ ok: false, reason: "long" })
  })
})

describe("looksLikeVideoUrl", () => {
  test("đuôi video (bỏ query / fragment, không phân biệt hoa thường)", () => {
    for (const url of [VID, "https://a.test/x.MOV", "https://a.test/x.webm#t=3", "https://a.test/x.m4v", "https://a.test/x.mkv", "https://a.test/x.avi"]) {
      expect(looksLikeVideoUrl(url)).toBe(true)
    }
  })

  test("ảnh, không đuôi, đuôi nằm ở query thì không", () => {
    for (const url of [IMG, "https://a.test/watch", "https://a.test/x.png?file=clip.mp4", "not a url"]) {
      expect(looksLikeVideoUrl(url)).toBe(false)
    }
  })
})

describe("emptySelectedMediaId", () => {
  test("đúng một node Ảnh/Video được chọn và còn trống: trả id", () => {
    setNodes([media("m1", {}, true), media("m2")])
    expect(emptySelectedMediaId()).toBe("m1")
  })

  test("node đã có ảnh / URL video, không chọn gì, chọn nhiều node, hoặc chọn node loại khác: undefined", () => {
    setNodes([media("m1", { assetId: "a1", kind: "image", name: "x" }, true)])
    expect(emptySelectedMediaId()).toBeUndefined()
    setNodes([media("m1", { kind: "video", name: "h/p", url: VID }, true)])
    expect(emptySelectedMediaId()).toBeUndefined()
    setNodes([media("m1")])
    expect(emptySelectedMediaId()).toBeUndefined()
    setNodes([media("m1", {}, true), media("m2", {}, true)])
    expect(emptySelectedMediaId()).toBeUndefined()
    setNodes([prompt("p1", true), media("m1")])
    expect(emptySelectedMediaId()).toBeUndefined()
  })
})

describe("addMediaFromUrl: ảnh", () => {
  test("node Ảnh/Video trống đang chọn: điền vào đó, không tạo node mới", async () => {
    setNodes([media("m1", {}, true)])
    const deps = fakeDeps()
    let created = 0
    await addMediaFromUrl(IMG, () => (created++, "new"), deps)
    expect(created).toBe(0)
    expect(deps.loaded).toEqual([IMG])
    const [node] = mediaNodes()
    expect([node?.id, node?.data.kind, node?.data.name]).toEqual(["m1", "image", "cat.png"])
    expect(Object.values(useWorkflow.getState().assets)).toEqual(["data:image/webp;base64,AAAA"])
  })

  test("không có node đích: tạo node mới SAU khi tải xong và điền vào đó", async () => {
    const deps = fakeDeps()
    await addMediaFromUrl(IMG, () => useWorkflow.getState().addNode("media", at).id, deps)
    const nodes = mediaNodes()
    expect(nodes).toHaveLength(1)
    expect(nodes[0]?.data.kind).toBe("image")
  })

  test("node đang chọn đã có nội dung: không ghi đè, tạo node mới", async () => {
    setNodes([media("m1", { assetId: "a1", kind: "image", name: "cũ" }, true)])
    await addMediaFromUrl(IMG, () => useWorkflow.getState().addNode("media", at).id, fakeDeps())
    const nodes = mediaNodes()
    expect(nodes).toHaveLength(2)
    expect(nodes.find((n) => n.id === "m1")?.data.name).toBe("cũ")
  })

  test("tải lỗi: báo bằng toast chỉ có tên miền (không có URL / chữ ký), không tạo node", async () => {
    const deps = fakeDeps({ loadImage: async () => { throw new ImageUrlError("status", { status: 403, host: "cdn.example.test" }) } })
    let created = 0
    await addMediaFromUrl(IMG, () => (created++, "new"), deps)
    expect(created).toBe(0)
    expect(mediaNodes()).toHaveLength(0)
    const message = useToast.getState().message
    expect(message).toContain("cdn.example.test")
    expect(message).not.toContain("SECRET")
  })

  test("node đích bị xóa trong lúc tải: ảnh vẫn được giữ trong node mới", async () => {
    setNodes([media("m1", {}, true)])
    const deps = fakeDeps({
      loadImage: async () => {
        setNodes([])
        return { dataUrl: "data:image/webp;base64,BBBB", name: "cat.png" }
      },
    })
    await addMediaFromUrl(IMG, () => useWorkflow.getState().addNode("media", at).id, deps)
    expect(mediaNodes().map((n) => n.data.kind)).toEqual(["image"])
  })

  test("link không đuôi nhưng máy chủ trả video/*: chuyển sang lưu URL video", async () => {
    const deps = fakeDeps({ loadImage: async () => { throw new ImageUrlError("notImage", { host: "clips.example.test", video: true }) } })
    await addMediaFromUrl("https://clips.example.test/watch/123", () => useWorkflow.getState().addNode("media", at).id, deps)
    const [node] = mediaNodes()
    expect([node?.data.kind, node?.data.url]).toEqual(["video", "https://clips.example.test/watch/123"])
  })
})

describe("addMediaFromUrl: video", () => {
  test("đuôi video: chỉ lưu URL (không tải), node chỉ giữ host/đường dẫn làm tên (không có chữ ký)", async () => {
    const deps = fakeDeps()
    await addMediaFromUrl(VID, () => useWorkflow.getState().addNode("media", at).id, deps)
    expect(deps.loaded).toEqual([])
    const [node] = mediaNodes()
    expect([node?.data.kind, node?.data.assetId, node?.data.url]).toEqual(["video", null, VID])
    expect(node?.data.name).toBe("clips.example.test/v/clip.mp4")
    expect(node?.data.name).not.toContain("SECRET")
  })

  test("đuôi .webm: nhắc Kling chỉ nhận .mp4 / .mov, trừ khi model video gửi trực tiếp (Gemini Omni)", async () => {
    const url = "https://clips.example.test/v/clip.webm"
    await addMediaFromUrl(url, () => useWorkflow.getState().addNode("media", at).id, fakeDeps())
    expect(useToast.getState().message).toContain(".mp4")
    useToast.setState({ message: "", visible: false })
    await addMediaFromUrl(url, () => useWorkflow.getState().addNode("media", at).id, fakeDeps({ videoSentInline: async () => true }))
    expect(useToast.getState().message).toBe("")
  })

  test("đuôi .mp4 thì không nhắc gì", async () => {
    await addMediaFromUrl(VID, () => useWorkflow.getState().addNode("media", at).id, fakeDeps())
    expect(useToast.getState().message).toBe("")
  })

  test("model sẽ nhận không nhận video: báo lỗi nêu tên model, không tạo node, không ghi đè node đang chọn", async () => {
    const refuse: PasteDeps["checkVideo"] = async () => ({ ok: false, models: [{ kind: "image", label: "Nano Banana 3" }] })
    // Không có node đích: không tạo node rỗng.
    await addMediaFromUrl(VID, () => useWorkflow.getState().addNode("media", at).id, fakeDeps({ checkVideo: refuse }))
    expect(mediaNodes()).toHaveLength(0)
    expect(useToast.getState().message).toContain("Nano Banana 3")
    expect(useToast.getState().message).not.toContain("SECRET")
    // Có node trống đang chọn: node vẫn trống.
    useToast.setState({ message: "", visible: false })
    setNodes([media("m1", {}, true)])
    await addMediaFromUrl(VID, () => useWorkflow.getState().addNode("media", at).id, fakeDeps({ checkVideo: refuse }))
    expect(mediaNodes().map((n) => [n.id, n.data.kind, n.data.url])).toEqual([["m1", null, undefined]])
  })

  test("hỏi model với đúng node đích (node trống đang chọn) hoặc undefined (sắp tạo node mới); ảnh thì không hỏi", async () => {
    const asked: (string | undefined)[] = []
    const checkVideo: PasteDeps["checkVideo"] = async (id) => {
      asked.push(id)
      return { ok: true }
    }
    setNodes([media("m1", {}, true)])
    await addMediaFromUrl(VID, () => useWorkflow.getState().addNode("media", at).id, fakeDeps({ checkVideo }))
    setNodes([])
    await addMediaFromUrl(VID, () => useWorkflow.getState().addNode("media", at).id, fakeDeps({ checkVideo }))
    await addMediaFromUrl(IMG, () => useWorkflow.getState().addNode("media", at).id, fakeDeps({ checkVideo }))
    expect(asked).toEqual(["m1", undefined])
  })

  test("link không đuôi mà máy chủ trả video/*: cũng bị hỏi model, bị từ chối thì không tạo node", async () => {
    const deps = fakeDeps({
      loadImage: async () => {
        throw new ImageUrlError("notImage", { video: true })
      },
      checkVideo: async () => ({ ok: false, models: [{ kind: "image", label: "Nano Banana 3" }] }),
    })
    await addMediaFromUrl("https://cdn.example.test/stream/abc", () => useWorkflow.getState().addNode("media", at).id, deps)
    expect(mediaNodes()).toHaveLength(0)
    expect(useToast.getState().message).toContain("Nano Banana 3")
  })
})

describe("pasteText", () => {
  test("không phải URL: trả false và không đụng gì (Ctrl+V vẫn thuộc về chỗ khác)", () => {
    const deps = fakeDeps()
    expect(pasteText("xin chào", () => "new", deps)).toBe(false)
    expect(deps.loaded).toEqual([])
    expect(useToast.getState().message).toBe("")
  })

  test("URL dùng được: trả true và bắt đầu tải; URL hỏng: trả true kèm toast lỗi (không tải)", async () => {
    const deps = fakeDeps()
    expect(pasteText(IMG, () => useWorkflow.getState().addNode("media", at).id, deps)).toBe(true)
    await Promise.resolve()
    expect(deps.loaded).toEqual([IMG])

    useToast.setState({ message: "", visible: false })
    expect(pasteText("ftp://a.test/x.png", () => "new", deps)).toBe(true)
    expect(useToast.getState().message).toContain("http")
    expect(deps.loaded).toEqual([IMG])
  })
})
