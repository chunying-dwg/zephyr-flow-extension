// Sắp xếp tự động: xếp node thành các cột từ trái sang phải theo chiều dây nối.
// Hàm thuần, không phụ thuộc React Flow, để test được.
//
//   cột 0 = node không nhận dây vào (nguồn)  →  cột k = đường dài nhất từ nguồn tới node đó
//
// Trong mỗi cột, node được xếp theo trung bình vị trí của các node nối vào nó ở cột trước
// (giảm dây chéo nhau), rồi căn giữa cả cột theo cột cao nhất.

export type ArrangeNode = { id: string; x: number; y: number; width: number; height: number }
export type ArrangeEdge = { source: string; target: string }
export type Position = { x: number; y: number }

// Cổng nối nhô ra ≈ 40px mỗi bên nên khe ngang phải ≥ 80px; để rộng hơn một chút cho dây nhìn rõ.
const COLUMN_GAP = 140
// Tiêu đề node nằm ngoài, cao 28px phía trên thẻ node: khe dọc phải chừa chỗ cho nó.
const ROW_GAP = 56

/**
 * Số cột (hạng) của từng node theo đường dài nhất từ nguồn. Dây tạo vòng (không xảy ra vì
 * `canConnect` chặn, nhưng dữ liệu cũ có thể có) bị bỏ qua thay vì làm treo thuật toán.
 */
function computeRanks(ids: readonly string[], edges: readonly ArrangeEdge[]): Map<string, number> {
  const known = new Set(ids)
  const incoming = new Map<string, number>(ids.map((id) => [id, 0]))
  const outgoing = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const { source, target } of edges) {
    if (!known.has(source) || !known.has(target) || source === target) continue
    outgoing.get(source)?.push(target)
    incoming.set(target, (incoming.get(target) ?? 0) + 1)
  }

  const ranks = new Map<string, number>(ids.map((id) => [id, 0]))
  const queue = ids.filter((id) => incoming.get(id) === 0)
  for (let head = 0; head < queue.length; head++) {
    const id = queue[head]
    if (id === undefined) break
    const rank = ranks.get(id) ?? 0
    for (const next of outgoing.get(id) ?? []) {
      ranks.set(next, Math.max(ranks.get(next) ?? 0, rank + 1))
      const left = (incoming.get(next) ?? 0) - 1
      incoming.set(next, left)
      if (left === 0) queue.push(next)
    }
  }
  return ranks
}

function average(values: readonly number[]): number | null {
  if (values.length === 0) return null
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

/**
 * Trả về vị trí mới (góc trên-trái) của mọi node. Cả bố cục giữ nguyên góc trên-trái của hộp
 * bao hiện tại để không "nhảy" đi chỗ khác.
 */
export function arrange(
  nodes: readonly ArrangeNode[],
  edges: readonly ArrangeEdge[]
): Map<string, Position> {
  const result = new Map<string, Position>()
  if (nodes.length === 0) return result

  const originX = Math.min(...nodes.map((n) => n.x))
  const originY = Math.min(...nodes.map((n) => n.y))
  const ranks = computeRanks(
    nodes.map((n) => n.id),
    edges
  )

  const connected = new Set<string>()
  for (const { source, target } of edges) {
    connected.add(source)
    connected.add(target)
  }

  // Giữ thứ tự người dùng đang xếp (trên xuống dưới) làm điểm xuất phát; node lẻ (không có dây) xuống cuối cột.
  const byPosition = [...nodes].sort((a, b) => a.y - b.y || a.x - b.x)
  const columns: ArrangeNode[][] = []
  for (const node of byPosition) {
    const rank = ranks.get(node.id) ?? 0
    const column = columns[rank] ?? []
    column.push(node)
    columns[rank] = column
  }

  // Thứ tự trong cột: theo trung bình hàng của các node nối vào, tính từ cột trái sang phải.
  const rowOf = new Map<string, number>()
  columns.forEach((column, rank) => {
    if (!column) return
    const parents = new Map<string, number[]>()
    for (const { source, target } of edges) {
      const row = rowOf.get(source)
      if (row === undefined) continue
      parents.set(target, [...(parents.get(target) ?? []), row])
    }
    const keyed = column.map((node, index) => ({
      node,
      index,
      isolated: !connected.has(node.id),
      key: average(parents.get(node.id) ?? []),
    }))
    keyed.sort((a, b) => {
      if (a.isolated !== b.isolated) return a.isolated ? 1 : -1
      if (a.key !== null && b.key !== null && a.key !== b.key) return a.key - b.key
      return a.index - b.index
    })
    column.splice(0, column.length, ...keyed.map((entry) => entry.node))
    column.forEach((node, row) => rowOf.set(node.id, row))
    columns[rank] = column
  })

  const heights = columns.map((column) =>
    column ? column.reduce((sum, n) => sum + n.height, 0) + ROW_GAP * (column.length - 1) : 0
  )
  const tallest = Math.max(...heights)

  let x = originX
  columns.forEach((column, rank) => {
    if (!column || column.length === 0) return
    let y = originY + (tallest - (heights[rank] ?? 0)) / 2
    for (const node of column) {
      result.set(node.id, { x, y })
      y += node.height + ROW_GAP
    }
    x += Math.max(...column.map((n) => n.width)) + COLUMN_GAP
  })

  return result
}
