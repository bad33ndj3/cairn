/**
 * The picture in the band: a strip of an invented hiking map. CSS slides it sideways.
 * The app does not run this file. `scripts/height-map.mjs` writes the picture to `height-map.made.ts`, and the app reads that.
 */

/** The land repeats after this many px, so the end of a round joins its start. */
export const tile = 1040
/** One round: the map slides one tile in this many seconds. This is the only place that says how fast it goes. */
export const round = 180
/** The strip is as high as the band. The land goes on a little above and below it. */
const strip = 44
const top = -6
const bottom = strip + 6
/** One height line for every 20 m. Every fifth one is an index line, as on a real map. */
const metresPerLine = 20
const indexEvery = 5
const seaLevel = 1500

export type Point = [number, number]
export type Line = { metres: number; index: boolean; closed: boolean; points: Point[] }
export type Mark = { at: Point; metres: number }
export type HeightMap = {
  /** Path data of the plain height lines and of the index lines. */
  lines: string
  index: string
  /** The dashed trail, and where a cairn stands on it. */
  trail: string
  cairns: Point[]
  /** The highest tops, with their height in metres. */
  summits: Mark[]
  /** Path data of the stones of all cairns, and of the small triangles on the tops. */
  stones: string
  peaks: string
}

/** A hill, or a hollow when `h` is below zero. Each side has its own width, so one side can be steep. */
type Hill = { x: number; y: number; west: number; east: number; north: number; south: number; h: number }
const hills: Hill[] = [
  { x: 120, y: 20, west: 52, east: 78, north: 11, south: 22, h: 1.05 },
  { x: 292, y: 30, west: 46, east: 50, north: 17, south: 12, h: 0.66 },
  { x: 455, y: 60, west: 90, east: 80, north: 36, south: 30, h: -0.5 },
  { x: 610, y: 18, west: 64, east: 96, north: 11, south: 25, h: 1.2 },
  { x: 815, y: 29, west: 50, east: 46, north: 17, south: 13, h: 0.7 },
  { x: 950, y: -16, west: 95, east: 90, north: 30, south: 34, h: -0.5 },
  { x: 990, y: 64, west: 120, east: 110, north: 30, south: 30, h: 0.55 },
  { x: 430, y: -24, west: 130, east: 120, north: 30, south: 26, h: 0.5 },
]
/** Small waves on top, so no line is a clean ellipse. Whole numbers of waves per tile keep the join. */
const waves = [
  { n: 3, slant: 0.05, shift: 0.7, a: 0.07 },
  { n: 7, slant: -0.09, shift: 2.1, a: 0.045 },
  { n: 11, slant: 0.13, shift: 4.4, a: 0.03 },
  { n: 17, slant: -0.07, shift: 1.2, a: 0.018 },
]
const turn = 2 * Math.PI
/** How many height lines one unit of `land` is. */
const linesPerUnit = 8

/** The height of the land at a place, in units. */
function land(x: number, y: number): number {
  let v = 0
  for (const hill of hills) {
    const dy = y - hill.y
    const ns = (dy / (dy < 0 ? hill.north : hill.south)) ** 2
    for (let w = -1; w <= 1; w++) {
      const dx = x - hill.x + w * tile
      v += hill.h * Math.exp(-((dx / (dx < 0 ? hill.west : hill.east)) ** 2) - ns)
    }
  }
  for (const wave of waves) v += wave.a * Math.sin((turn * wave.n * x) / tile + wave.slant * y + wave.shift)
  return v
}
const metresAt = (x: number, y: number) => seaLevel + land(x, y) * linesPerUnit * metresPerLine

/**
 * The height lines of one tile. A line that leaves the tile on the right comes back in on the left at the same height.
 * Each line goes on a few px past both edges, where it is the same curve as in the next tile. So two tiles join without a bend.
 */
export const overlap = 12
export function contours(): Line[] {
  const gx = 4
  const gy = 2
  const nx = tile / gx
  const extra = overlap / gx
  const ny = (bottom - top) / gy
  const grid: number[][] = []
  let low = Infinity
  let high = -Infinity
  for (let j = 0; j <= ny; j++) {
    grid.push([])
    for (let i = 0; i <= nx + 2 * extra; i++) {
      // Past the edge the land of the next tile starts: the same land again.
      const v = land(((i - extra + nx) % nx) * gx, top + j * gy) * linesPerUnit
      grid[j].push(v)
      low = Math.min(low, v)
      high = Math.max(high, v)
    }
  }
  const lines: Line[] = []
  for (let level = Math.ceil(low); level <= Math.floor(high); level++) {
    // Never exactly on a grid point: then a line has one clear side.
    const at = level + 1e-4
    const place = new Map<string, Point>()
    const next = new Map<string, string[]>()
    const link = (a: string, b: string) => {
      for (const [m, n] of [[a, b], [b, a]]) next.set(m, [...(next.get(m) ?? []), n])
    }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx + 2 * extra; i++) {
      const a = grid[j][i], b = grid[j][i + 1], c = grid[j + 1][i + 1], d = grid[j + 1][i]
      const kind = (a > at ? 8 : 0) | (b > at ? 4 : 0) | (c > at ? 2 : 0) | (d > at ? 1 : 0)
      if (kind === 0 || kind === 15) continue
      const x = (i - extra) * gx, y = top + j * gy
      const part = (m: number, n: number) => (at - m) / (n - m)
      const N = `h${i},${j}`, S = `h${i},${j + 1}`, W = `v${i},${j}`, E = `v${i + 1},${j}`
      place.set(N, [x + gx * part(a, b), y])
      place.set(S, [x + gx * part(d, c), y + gy])
      place.set(W, [x, y + gy * part(a, d)])
      place.set(E, [x + gx, y + gy * part(b, c)])
      const middleHigh = (a + b + c + d) / 4 > at
      const pairs: Record<number, [string, string][]> = {
        1: [[W, S]], 2: [[S, E]], 3: [[W, E]], 4: [[N, E]], 6: [[N, S]], 7: [[N, W]], 8: [[N, W]], 9: [[N, S]], 11: [[N, E]], 12: [[W, E]], 13: [[S, E]], 14: [[W, S]],
        5: middleHigh ? [[N, W], [S, E]] : [[N, E], [W, S]],
        10: middleHigh ? [[N, E], [W, S]] : [[N, W], [S, E]],
      }
      for (const [m, n] of pairs[kind]) link(m, n)
    }
    const seen = new Set<string>()
    const walk = (start: string) => {
      const keys = [start]
      seen.add(start)
      for (let here = start; ;) {
        const to = next.get(here)!.find((k) => !seen.has(k))
        if (!to) break
        seen.add(to)
        keys.push(to)
        here = to
      }
      return keys.map((k) => place.get(k)!)
    }
    const line = (points: Point[], closed: boolean) => lines.push({ metres: seaLevel + level * metresPerLine, index: level % indexEvery === 0, closed, points })
    for (const [key, list] of next) if (list.length === 1 && !seen.has(key)) line(walk(key), false)
    for (const key of next.keys()) if (!seen.has(key)) line(walk(key), true)
  }
  return lines
}

const n1 = (v: number) => String(Math.round(v * 10) / 10)
const say = (p: Point) => `${n1(p[0])} ${n1(p[1])}`
const middle = (a: Point, b: Point): Point => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/** A smooth line through the points. An open line starts and ends exactly on its first and last point. */
export function smooth(points: Point[], closed: boolean): string {
  if (points.length < 3) return `M${say(points[0])}L${say(points[points.length - 1])}`
  const last = points.length - 1
  if (closed) {
    let d = `M${say(middle(points[last], points[0]))}`
    for (let i = 0; i <= last; i++) d += `Q${say(points[i])} ${say(middle(points[i], points[(i + 1) % points.length]))}`
    return d + 'Z'
  }
  let d = `M${say(points[0])}L${say(middle(points[0], points[1]))}`
  for (let i = 1; i < last; i++) d += `Q${say(points[i])} ${say(middle(points[i], points[i + 1]))}`
  return d + `L${say(points[last])}`
}

/** The trail goes around the tops, over the low places between them. It ends where it starts, so the tiles join. */
const waypoints: Point[] = [[0, 24], [122, 36], [205, 27], [288, 12], [455, 21], [616, 37], [715, 26], [814, 11], [950, 27], [tile, 24]]
/** Where the trail is at `x`. */
export function trailAt(x: number): number {
  const i = waypoints.findIndex((p) => p[0] > x)
  const [ax, ay] = waypoints[i - 1] ?? waypoints[waypoints.length - 2]
  const [bx, by] = waypoints[i] ?? waypoints[waypoints.length - 1]
  return ay + ((by - ay) * (1 - Math.cos((Math.PI * (x - ax)) / (bx - ax)))) / 2
}
/** Two cairns stand on the trail, each on a low place between two tops. */
const cairnsAt = [205, 715]
/** Only the highest tops get a mark and a number. */
const marked = 2

export function heightMap(): HeightMap {
  const all = contours()
  // A ring smaller than a few px is a dot, not a line.
  const drawn = all.filter((l) => l.points.length > (l.closed ? 5 : 2))
  const path = (index: boolean) => drawn.filter((l) => l.index === index).map((l) => smooth(l.points, l.closed)).join('')

  // The tops: places higher than everything around them, well inside the strip.
  const tops: Mark[] = []
  for (let x = 0; x < tile; x += 2) for (let y = 9; y <= strip - 9; y++) {
    const here = land(x, y)
    let isTop = true
    for (let dx = -6; dx <= 6 && isTop; dx += 2) for (let dy = -4; dy <= 4; dy += 2) if ((dx || dy) && land(x + dx, y + dy) > here) { isTop = false; break }
    if (isTop && !tops.some((s) => Math.abs(s.at[0] - x) < 40)) tops.push({ at: [x, y], metres: Math.round(metresAt(x, y)) })
  }
  const summits = tops.sort((a, b) => b.metres - a.metres).slice(0, marked)

  const trailPoints: Point[] = []
  for (let x = 0; x <= tile; x += 8) trailPoints.push([x, trailAt(x)])
  const cairns = cairnsAt.map((x): Point => [x, trailAt(x)])
  // A cairn: three flat stones on each other, the widest below.
  const stone = (x: number, y: number, rx: number, ry: number) => `M${n1(x - rx)} ${n1(y)}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0Z`
  const stones = cairns.map(([x, y]) => stone(x + 0.3, y - 1.8, 4.6, 1.8) + stone(x - 0.5, y - 5, 3.3, 1.5) + stone(x + 0.3, y - 7.6, 2.1, 1.2)).join('')
  const peaks = summits.map(({ at: [x, y] }) => `M${x - 3} ${y + 2.5}l3 -5.5 3 5.5Z`).join('')
  return { lines: path(false), index: path(true), trail: smooth(trailPoints, false), cairns, summits, stones, peaks }
}
