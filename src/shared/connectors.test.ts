import { describe, expect, test } from 'vitest'
import { connectors, type Link } from './connectors'

const room = { from: 100, to: 140 }
/** The parts of a line, as [x1, y1, x2, y2]. */
const parts = (path: string) => {
  const [x, y, , a, b, c] = [...path.matchAll(/-?[\d.]+/g)].map(Number).toSpliced(2, 0, 0)
  return b === undefined ? [[x, y, a, y]] : [[x, y, a, y], [a, y, a, b], [a, b, c, b]]
}
/** True when two lines share more than a point. */
const onTop = (one: string, other: string) =>
  parts(one).some(([a, b, c, d]) => parts(other).some(([e, f, g, h]) => {
    if (b === d && f === h) return Math.abs(b - f) < 1 && Math.min(c, g) - Math.max(a, e) > 1
    if (a === c && e === g) return Math.abs(a - e) < 1 && Math.min(d, h) - Math.max(b, f) > 1
    return false
  }))
const crossing = (one: string, other: string) =>
  parts(one).some(([a, b, c, d]) => parts(other).some(([e, f, g, h]) => b === d && e === g && e > a && e < c && b > Math.min(f, h) && b < Math.max(f, h)))
const link = (block: number, card: number, rest: Partial<Link> = {}): Link => ({ block: { top: block, bottom: block + 36 }, card: { top: card, bottom: card + 100 }, ...rest })

describe('a line from the block to its card', () => {
  test('is straight when the card is level with its block', () => {
    expect(connectors([link(0, 0)], room)).toEqual(['M100 18H140'])
    expect(connectors([link(12, 0)], room)).toEqual(['M100 30H140'])
  })
  test('has corners when the card moved down', () => {
    expect(connectors([link(0, 300)], room)).toEqual(['M100 18H134V318H140'])
  })
  test('stays inside a low block and a low card', () => {
    expect(connectors([{ block: { top: 0, bottom: 10 }, card: { top: 50, bottom: 60 } }], room)).toEqual(['M100 5H134V55H140'])
  })
  test('lines of several cards do not lie on top of each other, and do not cross', () => {
    // Three cards at one block, and the cards of the next blocks moved down.
    const links = [link(0, 0), link(0, 108), link(0, 216), link(40, 324), link(80, 432), link(700, 700)]
    const lines = connectors(links, room)
    for (const [i, one] of lines.entries()) for (const other of lines.slice(i + 1)) {
      expect(onTop(one, other), `${one} and ${other}`).toBe(false)
      expect(crossing(one, other) || crossing(other, one), `${one} and ${other}`).toBe(false)
    }
    expect(lines[5]).toBe('M100 718H140')
  })
  test('a long row of moved cards never uses the same lane twice at one height, and stays in the room', () => {
    const lines = connectors(Array.from({ length: 40 }, (_, i) => link(i * 40, i * 108)), room)
    for (const [i, one] of lines.entries()) {
      for (const other of lines.slice(i + 1)) expect(onTop(one, other), `${one} and ${other}`).toBe(false)
      for (const [x1, , x2] of parts(one)) expect(x1 >= 100 && x2 <= 140).toBe(true)
    }
  })
})
