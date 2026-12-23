import { describe, expect, test } from 'vitest'
import { contours, heightMap, round, tile, trailAt, type Line } from './height-map'
import * as made from './height-map.made'

const lines = contours()
/** The heights of the lines that cross the upright line at `x`, from top to bottom. */
function cut(x: number): { y: number; metres: number }[] {
  const found: { y: number; metres: number }[] = []
  for (const line of lines) {
    const points = line.closed ? [...line.points, line.points[0]] : line.points
    for (let i = 1; i < points.length; i++) {
      const [ax, ay] = points[i - 1]
      const [bx, by] = points[i]
      if (ax === bx || (ax - x) * (bx - x) > 0 || bx === x) continue
      found.push({ y: ay + ((by - ay) * (x - ax)) / (bx - ax), metres: line.metres })
    }
  }
  return found.sort((a, b) => a.y - b.y || a.metres - b.metres)
}

describe('The height map in the band', () => {
  test('equal height steps, and every fifth line is an index line', () => {
    expect(lines.length).toBeGreaterThan(20)
    for (const line of lines) {
      expect(line.metres % 20).toBe(0)
      expect(line.index).toBe(line.metres % 100 === 0)
    }
    const plain = lines.filter((l) => !l.index).length
    expect(lines.length - plain).toBeGreaterThan(3)
    expect(plain).toBeGreaterThan(3 * (lines.length - plain))
  })

  test('lines never cross: two lines next to each other are one step apart, or the same height', () => {
    let pairs = 0
    for (let x = 0.5; x < tile; x += 13) {
      const here = cut(x)
      for (let i = 1; i < here.length; i++, pairs++) expect(Math.abs(here[i].metres - here[i - 1].metres)).toBeLessThanOrEqual(20)
    }
    expect(pairs).toBeGreaterThan(400)
  })

  test('the end of a round joins its start: every line leaves the tile where it comes in, with the same bend', () => {
    // On the edge itself, and a few px to both sides of it.
    for (const dx of [-8.5, -3.5, 0.5, 3.5, 8.5]) {
      const left = cut(dx)
      const right = cut(tile + dx)
      expect(left.length).toBeGreaterThan(1)
      expect(right.map((c) => c.metres)).toEqual(left.map((c) => c.metres))
      for (const [i, c] of left.entries()) expect(right[i].y).toBeCloseTo(c.y, 6)
    }
  })

  test('calm: the map slides between 5 and 7 px per second', () => {
    expect(tile / round).toBeGreaterThan(5)
    expect(tile / round).toBeLessThan(7)
  })

  test('one landscape with closed rings around the tops', () => {
    const rings = (line: Line) => line.closed && line.points.every(([, y]) => y > 0 && y < 44)
    expect(lines.filter(rings).length).toBeGreaterThanOrEqual(6)
  })

  test('the picture that the app draws is the newest one: after a change to the land, run node scripts/height-map.mjs', () => {
    expect({ ...made }).toEqual({ tile, round, ...heightMap() })
  })

  test('the picture is the same every time, with a trail, two cairns on it and the two highest tops', () => {
    const map = heightMap()
    expect(heightMap()).toEqual(map)
    expect(map.lines).toMatch(/^M[-\d. ]+[LQ]/)
    expect(map.index.length).toBeGreaterThan(1000)
    expect(trailAt(0)).toBeCloseTo(trailAt(tile), 6)
    expect(map.cairns).toHaveLength(2)
    for (const [x, y] of map.cairns) {
      expect(y).toBeCloseTo(trailAt(x), 6)
      expect(y).toBeGreaterThan(12)
      expect(y).toBeLessThan(40)
    }
    expect(map.summits).toHaveLength(2)
    for (const top of map.summits) {
      expect(top.at[1]).toBeGreaterThan(8)
      expect(top.at[1]).toBeLessThan(36)
      // Higher than the highest line around it, and less than one step above it.
      const around = Math.max(...cut(top.at[0] + 0.5).map((c) => c.metres))
      expect(top.metres).toBeGreaterThan(around)
      expect(top.metres).toBeLessThan(around + 20)
    }
  })
})
