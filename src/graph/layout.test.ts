import { describe, expect, test } from "bun:test"
import { findFreeSpot, type Rect } from "./layout"

const AREA = { x: 100, y: 80, width: 1000 }
const SIZE = { width: 300, height: 200 }
// Mỗi bên node có cổng nhô ra ≈ 40px (cách 10px + rộng 30px) nên khe giữa hai node phải ≥ 80px.
const PORT_REACH_BOTH_SIDES = 80

describe("findFreeSpot", () => {
  test("canvas trống thì đặt ở góc vùng", () => {
    expect(findFreeSpot(AREA, SIZE, [])).toEqual({ x: 100, y: 80 })
  })

  test("góc đã có node thì đặt sang bên phải, không chồng", () => {
    const taken: Rect[] = [{ x: 100, y: 80, width: 300, height: 200 }]
    const spot = findFreeSpot(AREA, SIZE, taken)
    expect(spot.y).toBe(80)
    expect(spot.x).toBeGreaterThanOrEqual(100 + 300)
  })

  test("khe ngang giữa hai node đủ chỗ cho cổng của cả hai (cổng ra không đè cổng vào)", () => {
    const taken: Rect[] = [{ x: 100, y: 80, width: 300, height: 200 }]
    const spot = findFreeSpot(AREA, SIZE, taken)
    expect(spot.x - (100 + 300)).toBeGreaterThanOrEqual(PORT_REACH_BOTH_SIDES)
  })

  test("hết chỗ trên hàng thì xuống hàng kế", () => {
    // cols = floor((1000 + 96) / 396) = 2 → hai ô đầu bị chiếm hết
    const taken: Rect[] = [0, 1].map((i) => ({
      x: 100 + i * 396,
      y: 80,
      width: 300,
      height: 200,
    }))
    const spot = findFreeSpot(AREA, SIZE, taken)
    expect(spot).toEqual({ x: 100, y: 80 + 256 })
  })

  test("node cũ rộng hơn vẫn được tránh (chồng một phần cũng tính là chiếm)", () => {
    const taken: Rect[] = [{ x: 100, y: 80, width: 500, height: 100 }]
    const spot = findFreeSpot(AREA, SIZE, taken)
    const placed: Rect = { ...spot, ...SIZE }
    const overlaps =
      placed.x < 600 &&
      placed.x + placed.width > 100 &&
      placed.y < 180 &&
      placed.y + placed.height > 80
    expect(overlaps).toBe(false)
  })

  test("vùng hẹp hơn một ô vẫn có ít nhất một cột", () => {
    expect(findFreeSpot({ x: 0, y: 0, width: 50 }, SIZE, [])).toEqual({ x: 0, y: 0 })
  })

  test("kín hết chỗ thì trả về góc vùng", () => {
    const taken: Rect[] = [{ x: -10_000, y: -10_000, width: 100_000, height: 100_000 }]
    expect(findFreeSpot(AREA, SIZE, taken)).toEqual({ x: 100, y: 80 })
  })
})
