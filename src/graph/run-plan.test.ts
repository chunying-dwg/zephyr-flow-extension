import { describe, expect, test } from "bun:test"
import type { AgentNode, AppEdge, AppNode, GenerateNode } from "../types"
import { agentsOf, frameRatioOf, planAgentRun, runOrder, splitRefs } from "./run-plan"

const at = { x: 0, y: 0 }

function media(id: string, kind: "image" | "video" | null, assetId: string | null): AppNode {
  return { id, type: "media", position: at, data: { assetId, kind, name: "f" } }
}
function urlVideo(id: string, url: string): AppNode {
  return { id, type: "media", position: at, data: { assetId: null, kind: "video", name: "cdn.example.com/a.mp4", url } }
}
function prompt(id: string, text: string): AppNode {
  return { id, type: "prompt", position: at, data: { text } }
}
function generate(id: string, mode: "image" | "video" = "image", result?: GenerateNode["data"]["result"]): AppNode {
  return { id, type: "generate", position: at, data: { mode, ...(result ? { result } : {}) } }
}
function agent(id: string, ratio: "1:1" | "16:9" = "1:1", duration = 10): AgentNode {
  return { id, type: "agent", position: at, data: { ratio, duration } }
}
function edge(source: string, target: string, targetHandle: string): AppEdge {
  return {
    id: `${source}-${target}-${targetHandle}`,
    source,
    sourceHandle: "out",
    target,
    targetHandle,
  }
}

describe("planAgentRun", () => {
  test("không phải Agent hoặc không tồn tại → null", () => {
    const nodes = [generate("g"), agent("a")]
    expect(planAgentRun(nodes, [], "g")).toBeNull()
    expect(planAgentRun(nodes, [], "nope")).toBeNull()
  })

  test("Agent trơn: chưa có lời nhắc, chưa có node nhận, chưa có tham chiếu; khung và thời lượng là của chính Agent", () => {
    expect(planAgentRun([agent("a", "16:9", 5)], [], "a")).toEqual({
      node: "a",
      ratio: "16:9",
      duration: 5,
      prompt: "",
      promptNodes: 0,
      targets: [],
      refs: 0,
      refItems: [],
      skipped: 0,
    })
  })

  test("lời nhắc = chữ của các node Lời nhắc nối vào, cắt khoảng trắng, cách nhau một dòng trống, đoạn trùng chỉ giữ một", () => {
    const nodes = [
      agent("a"),
      prompt("p1", "  con mèo "),
      prompt("p2", "trên mái nhà"),
      prompt("p3", "con mèo"),
      prompt("blank", "   "),
    ]
    const edges = [
      edge("p1", "a", "text"),
      edge("p2", "a", "text"),
      edge("p3", "a", "text"),
      edge("blank", "a", "text"),
    ]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.prompt).toBe("con mèo\n\ntrên mái nhà")
    // node để trống vẫn được đếm là đã nối (để báo "đang để trống" thay vì "chưa nối").
    expect(plan?.promptNodes).toBe(4)
  })

  test("chỉ có node Lời nhắc trống: promptNodes > 0 nhưng prompt rỗng", () => {
    const plan = planAgentRun([agent("a"), prompt("p", "  ")], [edge("p", "a", "text")], "a")
    expect(plan?.prompt).toBe("")
    expect(plan?.promptNodes).toBe(1)
  })

  test("một node Lời nhắc nối hai lần chỉ được tính một lần", () => {
    const nodes = [agent("a"), prompt("p", "x")]
    const edges = [edge("p", "a", "text"), { ...edge("p", "a", "text"), id: "dup" }]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.promptNodes).toBe(1)
    expect(plan?.prompt).toBe("x")
  })

  test("node nhận = các node Tạo ảnh/video mà Agent nối tới, theo thứ tự dây, mang định dạng của chính node đó (khung là của Agent)", () => {
    const nodes = [agent("a", "16:9"), generate("g1", "video"), generate("g2", "image")]
    const edges = [edge("a", "g2", "text"), edge("a", "g1", "text"), { ...edge("a", "g2", "text"), id: "dup" }]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.targets).toEqual([
      { id: "g2", mode: "image" },
      { id: "g1", mode: "video" },
    ])
    expect(plan?.ratio).toBe("16:9")
  })

  test("mỗi Agent có khung và thời lượng riêng, không ảnh hưởng nhau", () => {
    const nodes = [agent("a", "16:9", 5), agent("b", "1:1", 20)]
    expect(planAgentRun(nodes, [], "a")).toMatchObject({ ratio: "16:9", duration: 5 })
    expect(planAgentRun(nodes, [], "b")).toMatchObject({ ratio: "1:1", duration: 20 })
  })

  test("đếm ảnh/video tham chiếu có nội dung (chưa gửi đi); node trống và kết quả chưa sinh thì không tính", () => {
    const nodes = [
      agent("a"),
      media("m1", "image", "x"),
      media("m2", "video", "y"),
      media("empty", null, null),
      generate("done", "image", { assetId: "gen1", kind: "image" }),
      generate("fresh"),
    ]
    const edges = [
      edge("m1", "a", "refs"),
      edge("m2", "a", "refs"),
      edge("empty", "a", "refs"),
      edge("done", "a", "refs"),
      edge("fresh", "a", "refs"),
    ]
    expect(planAgentRun(nodes, edges, "a")?.refs).toBe(3)
  })

  test("refItems giữ thứ tự dây, mỗi node nguồn một lần (nối trùng không đếm hai); tách ảnh / video theo loại", () => {
    const nodes = [
      agent("a"),
      media("m1", "image", "x"),
      media("m2", "video", "y"),
      generate("done", "image", { assetId: "gen1", kind: "image" }),
    ]
    const edges = [
      edge("done", "a", "refs"),
      edge("m1", "a", "refs"),
      edge("m2", "a", "refs"),
      { ...edge("m1", "a", "refs"), id: "again" },
    ]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.refs).toBe(3)
    expect(plan?.refItems.map((item) => [item.node, item.assetId, item.kind])).toEqual([
      ["done", "gen1", "image"],
      ["m1", "x", "image"],
      ["m2", "y", "video"],
    ])
    const split = splitRefs(plan?.refItems ?? [])
    expect(split.images.map((item) => item.node)).toEqual(["done", "m1"])
    expect(split.videos.map((item) => item.node)).toEqual(["m2"])
  })

  test("video bằng URL (không có file) được tính là tham chiếu gửi được; splitRefs tách video có URL khỏi video tải từ máy", () => {
    const url = "https://cdn.example.com/a.mp4?sig=S"
    const nodes = [agent("a"), media("m1", "image", "x"), media("local", "video", "y"), urlVideo("u1", url), media("empty", null, null)]
    const edges = [edge("m1", "a", "refs"), edge("local", "a", "refs"), edge("u1", "a", "refs"), edge("empty", "a", "refs")]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.refs).toBe(3)
    const split = splitRefs(plan?.refItems ?? [])
    expect(split.images.map((item) => item.node)).toEqual(["m1"])
    expect(split.videos.map((item) => item.node)).toEqual(["local", "u1"])
    expect(split.remoteVideos.map((item) => [item.node, item.assetId, item.url])).toEqual([["u1", null, url]])
    expect(split.localVideos.map((item) => item.node)).toEqual(["local"])
  })

  test("node video có URL rỗng hoặc node ảnh mang `url` thì không thành video URL", () => {
    const nodes: AppNode[] = [
      agent("a"),
      { id: "blank", type: "media", position: at, data: { assetId: null, kind: "video", name: "", url: "" } },
      { id: "img", type: "media", position: at, data: { assetId: "z", kind: "image", name: "f", url: "https://x.com/a.mp4" } },
    ]
    const edges = [edge("blank", "a", "refs"), edge("img", "a", "refs")]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.refItems.map((item) => [item.node, item.kind, item.url])).toEqual([["img", "image", undefined]])
  })

  test("chỉ tính dây của chính Agent đó", () => {
    const nodes = [agent("a"), agent("b"), prompt("p", "x"), generate("g")]
    const edges = [edge("p", "b", "text"), edge("b", "g", "text")]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.prompt).toBe("")
    expect(plan?.targets).toEqual([])
  })
})

describe("agentsOf", () => {
  test("các Agent nối vào một node Tạo ảnh/video, theo thứ tự dây, không trùng", () => {
    const nodes = [generate("g"), agent("a1"), agent("a2"), prompt("p", "x")]
    const edges = [
      edge("a2", "g", "text"),
      edge("a1", "g", "text"),
      { ...edge("a2", "g", "text"), id: "dup" },
      edge("p", "g", "text"),
    ]
    expect(agentsOf(nodes, edges, "g")).toEqual(["a2", "a1"])
  })

  test("không có Agent nối vào → danh sách rỗng", () => {
    expect(agentsOf([generate("g"), agent("a")], [], "g")).toEqual([])
  })
})

describe("frameRatioOf", () => {
  test("khung của node Tạo ảnh/video = khung của Agent nối vào nó", () => {
    const nodes = [generate("g"), agent("a", "16:9")]
    expect(frameRatioOf(nodes, [edge("a", "g", "text")], "g")).toBe("16:9")
  })

  test("đổi khung của Agent thì khung của node nhận đổi theo (không lưu riêng ở node nhận)", () => {
    const edges = [edge("a", "g", "text")]
    expect(frameRatioOf([generate("g"), agent("a", "1:1")], edges, "g")).toBe("1:1")
    expect(frameRatioOf([generate("g"), agent("a", "16:9")], edges, "g")).toBe("16:9")
  })

  test("chưa nối Agent nào → khung mặc định của Agent mới (9:16)", () => {
    expect(frameRatioOf([generate("g")], [], "g")).toBe("9:16")
  })
})

describe("runOrder", () => {
  test("chỉ gồm Agent (node Tạo ảnh/video chỉ nhận kết quả nên không tự chạy)", () => {
    const nodes = [generate("g"), prompt("p", "x"), agent("a"), media("m", "image", "i")]
    const edges = [edge("p", "a", "text"), edge("a", "g", "text")]
    expect(runOrder(nodes, edges)).toEqual(["a"])
  })

  test("không có dây thì giữ thứ tự node của dự án", () => {
    const nodes = [agent("a2"), generate("g"), agent("a1")]
    expect(runOrder(nodes, [])).toEqual(["a2", "a1"])
  })

  test("chuỗi Agent → Tạo ảnh → Agent → Tạo video: Agent sinh ảnh tham chiếu luôn chạy trước Agent nhận nó", () => {
    const nodes = [generate("v", "video"), agent("a2"), generate("i"), agent("a1")]
    const edges = [edge("a1", "i", "text"), edge("i", "a2", "refs"), edge("a2", "v", "text")]
    expect(runOrder(nodes, edges)).toEqual(["a1", "a2"])
  })

  test("có vòng lặp thì không treo và vẫn trả về mọi Agent đúng một lần", () => {
    const nodes = [agent("a"), generate("g")]
    const edges = [edge("a", "g", "text"), edge("g", "a", "refs")]
    expect(runOrder(nodes, edges)).toEqual(["a"])
  })
})

// Node đang tắt = coi như không có: dây và nội dung vẫn còn, nhưng kế hoạch chạy bỏ qua nó.
function off(node: AppNode): AppNode {
  return { ...node, data: { ...node.data, disabled: true } } as AppNode
}

describe("node đang tắt", () => {
  test("Lời nhắc tắt không được gửi và không tính vào số node Lời nhắc; được đếm là đã bỏ qua", () => {
    const nodes = [agent("a"), prompt("p1", "con mèo"), off(prompt("p2", "trên mái nhà"))]
    const plan = planAgentRun(nodes, [edge("p1", "a", "text"), edge("p2", "a", "text")], "a")
    expect(plan?.prompt).toBe("con mèo")
    expect(plan?.promptNodes).toBe(1)
    expect(plan?.skipped).toBe(1)
  })

  test("mọi Lời nhắc đều tắt: Agent không còn lời nhắc nào", () => {
    const nodes = [agent("a"), off(prompt("p1", "con mèo"))]
    const plan = planAgentRun(nodes, [edge("p1", "a", "text")], "a")
    expect(plan?.promptNodes).toBe(0)
    expect(plan?.prompt).toBe("")
    expect(plan?.skipped).toBe(1)
  })

  test("Ảnh/Video tham chiếu tắt (file, URL) và kết quả đã sinh của node Tạo ảnh/video tắt đều không được gửi", () => {
    const nodes = [
      agent("a"),
      media("m1", "image", "asset-1"),
      off(media("m2", "image", "asset-2")),
      off(urlVideo("m3", "https://cdn.example.com/a.mp4")),
      off(generate("g0", "image", { assetId: "asset-3", kind: "image" })),
    ]
    const edges = [edge("m1", "a", "refs"), edge("m2", "a", "refs"), edge("m3", "a", "refs"), edge("g0", "a", "refs")]
    const plan = planAgentRun(nodes, edges, "a")
    expect(plan?.refItems.map((item) => item.node)).toEqual(["m1"])
    expect(plan?.refs).toBe(1)
    expect(plan?.skipped).toBe(3)
  })

  test("node Tạo ảnh/video tắt không nhận kết quả: không nằm trong đích; còn đích bật thì vẫn có", () => {
    const nodes = [agent("a"), generate("g1"), off(generate("g2", "video"))]
    const plan = planAgentRun(nodes, [edge("a", "g1", "text"), edge("a", "g2", "text")], "a")
    expect(plan?.targets).toEqual([{ id: "g1", mode: "image" }])
    expect(plan?.skipped).toBe(1)
  })

  test("không có node tắt thì skipped là 0; một node tắt nối hai dây chỉ đếm một lần", () => {
    const nodes = [agent("a"), prompt("p1", "mèo")]
    expect(planAgentRun(nodes, [edge("p1", "a", "text")], "a")?.skipped).toBe(0)
    const dup = [agent("a"), off(media("m1", "image", "asset-1"))]
    expect(planAgentRun(dup, [edge("m1", "a", "refs"), edge("m1", "a", "refs")], "a")?.skipped).toBe(1)
  })

  test("runOrder không có Agent tắt", () => {
    const nodes = [agent("a1"), off(agent("a2")), agent("a3")]
    expect(runOrder(nodes, [])).toEqual(["a1", "a3"])
  })

  test("runOrder: dây chạm node tắt không tạo thứ tự (Agent A → Tạo ảnh tắt → Agent B: B không chờ A)", () => {
    const nodes = [agent("b"), off(generate("g")), agent("a")]
    const edges = [edge("a", "g", "text"), edge("g", "b", "refs")]
    expect(runOrder(nodes, edges)).toEqual(["b", "a"]) // theo thứ tự node của dự án, vì không còn ràng buộc
    // Còn bật thì A phải chạy trước B.
    expect(runOrder([agent("b"), generate("g"), agent("a")], edges)).toEqual(["a", "b"])
  })
})
