import type { Words } from './compare'

/** The words of a unit. With old and new words mixed, both sides are read apart. */
export type UnitText = string | Words[]
/** A piece of a page with a name that stays, such as a block, a line or a thread. */
export type Unit = { key: string; text: UnitText; counted?: { find: RegExp; hits: number } }
/** A match: its unit, and which one it is in there. A number on the page would change with every new comment. */
export type Match = { key: string; k: number }
/** `start` and `end` count in the words of one side. */
export type Hit = { view: 'new' | 'old'; start: number; end: number }

/** Upper and lower case are the same, and a space is also a line break. Undefined when there is nothing to look for. */
export function matcher(words: string): RegExp | undefined {
  if (!words.trim()) return
  return new RegExp(words.split(/\s+/).map((w) => w.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&')).join('\\s+'), 'giu')
}

const inView = (part: Words, view: Hit['view']) => part.change !== (view === 'new' ? 'removed' : 'new')

/** First the matches in the new words, then the ones that need an old word. The rest of the old words is the same text. */
export function hitsIn(text: UnitText, find: RegExp): Hit[] {
  const parts: Words[] = typeof text === 'string' ? [{ text, change: 'same' }] : text
  const side = (view: Hit['view']) =>
    [...parts.filter((p) => inView(p, view)).map((p) => p.text).join('').matchAll(find)].map((m): Hit => ({ view, start: m.index, end: m.index + m[0].length }))
  const hits = side('new')
  if (!parts.some((p) => p.change === 'removed')) return hits
  return [...hits, ...side('old').filter((h) => partsOf(parts, h).some((p) => parts[p.index].change === 'removed'))]
}

/** The parts that a match stands on, with the characters in each. */
export function partsOf(parts: Words[], { view, start, end }: Hit): { index: number; from: number; to: number }[] {
  const found = []
  let at = 0
  for (const [index, part] of parts.entries()) {
    if (!inView(part, view)) continue
    const [from, to] = [Math.max(start - at, 0), Math.min(end - at, part.text.length)]
    if (from < to) found.push({ index, from, to })
    at += part.text.length
    if (at >= end) break
  }
  return found
}

/** All matches. Each unit remembers its number, so a page that changes a little is not read again. */
export function countUnits(units: Unit[], find: RegExp): number {
  let total = 0
  for (const unit of units) {
    if (unit.counted?.find !== find) unit.counted = { find, hits: typeof unit.text === 'string' ? (unit.text.match(find)?.length ?? 0) : hitsIn(unit.text, find).length }
    total += unit.counted.hits
  }
  return total
}

/** The number of a match on the page, from 1. The units are counted before. */
export function numberOf(units: Unit[], match: Match): number | undefined {
  let before = 0
  for (const unit of units) {
    if (unit.key === match.key) return match.k < unit.counted!.hits ? before + match.k + 1 : undefined
    before += unit.counted!.hits
  }
}

export function matchAt(units: Unit[], number: number): Match | undefined {
  let left = number - 1
  for (const unit of units) {
    if (left < unit.counted!.hits) return { key: unit.key, k: left }
    left -= unit.counted!.hits
  }
}

/** The number of the first match at or after a place. After the end it starts again. */
export function firstFrom(units: Unit[], find: RegExp, place: { key: string; start: number } | undefined): number {
  const at = units.findIndex((u) => u.key === place?.key)
  if (at < 0) return 1
  const before = units.slice(0, at).reduce((sum, u) => sum + u.counted!.hits, 0)
  const own = hitsIn(units[at].text, find).findIndex((h) => h.start >= place!.start)
  if (own >= 0) return before + own + 1
  const next = before + units[at].counted!.hits + 1
  return units.slice(at + 1).some((u) => u.counted!.hits) ? next : 1
}
