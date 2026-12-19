import { linePairs, splitLines, type Change } from './lines'
import type { ChangedFile, ReadingPlace, Side } from './types'

/** What cairn shows for a file. Everything except `lines` is a file without a useful diff. */
export type CodeView = 'lines' | 'binary' | 'too-large' | 'generated' | 'moved' | 'mode'

const locks = new Set([
  'package-lock.json', 'npm-shrinkwrap.json', 'yarn.lock', 'pnpm-lock.yaml', 'bun.lock', 'deno.lock', 'go.sum', 'go.work.sum', 'Cargo.lock', 'composer.lock',
  'Gemfile.lock', 'poetry.lock', 'uv.lock', 'pdm.lock', 'Pipfile.lock', 'flake.lock', 'packages.lock.json', 'pubspec.lock', 'Podfile.lock', 'mix.lock', 'gradle.lockfile',
])

export function viewOf(file: ChangedFile): CodeView {
  if (/^Binary files .* differ\s*$/.test(file.diff)) return 'binary'
  if (file.tooLarge) return 'too-large'
  if (!file.diff && file.noLines) return 'moved'
  if (!file.diff && file.modes) return 'mode'
  return file.generated || locks.has(file.newPath.split('/').pop()!) ? 'generated' : 'lines'
}

export const countLines = (changes: Change[]) => changes.reduce((sum, c) => ({ added: sum.added + c.newCount, removed: sum.removed + c.oldCount }), { added: 0, removed: 0 })

type Same = { type: 'same'; old: number; new: number; count: number }
/** Lines that follow each other in both versions. */
export type Hunk = { old: number; oldCount: number; new: number; newCount: number; parts: (Same | ({ type: 'change' } & Change))[] }
/** Unchanged lines that are not on the page. */
export type Gap = { old: number; new: number; count: number }
/** The first and the last line, in the new version. */
export type Range = [number, number]

const around = 3
const step = 10
export const linesAround = (start: number, end: number): Range => [start - around, end + around]

/**
 * Decides which lines are on the page: each change with three lines around it, and the lines in `shown`.
 * `gaps[i]` is what is left out before hunk `i`. The last one is what is left out at the end.
 */
export function hunksOf(changes: Change[], oldTotal: number, newTotal: number, shown: Range[]): { hunks: Hunk[]; gaps: (Gap | undefined)[] } {
  const hunks: Hunk[] = []
  const gaps: (Gap | undefined)[] = []
  let open: Hunk | undefined
  let gap: Gap | undefined
  const add = (part: Hunk['parts'][number]) => {
    if (!open) {
      hunks.push((open = { old: part.old, oldCount: 0, new: part.new, newCount: 0, parts: [] }))
      gaps.push(gap)
      gap = undefined
    }
    open.parts.push(part)
    open.oldCount += part.type === 'same' ? part.count : part.oldCount
    open.newCount += part.type === 'same' ? part.count : part.newCount
  }
  const wanted = [...shown].sort((a, b) => a[0] - b[0])
  let at = 0
  for (let i = 0; i <= changes.length; i++) {
    const before = changes[i - 1]
    const next = changes[i]
    const first = before ? before.new + before.newCount : 1
    const last = next ? next.new - 1 : newTotal
    const shift = (before ? before.old + before.oldCount : 1) - first
    if (last >= first) {
      const parts: Range[] = []
      if (before) parts.push([first, first + around - 1])
      while (at < wanted.length && wanted[at][1] < first) at++
      for (let w = at; w < wanted.length && wanted[w][0] <= last; w++) parts.push(wanted[w])
      if (next) parts.push([last - around + 1, last])
      parts.sort((a, b) => a[0] - b[0])
      let from = first
      for (const [a, b] of parts) {
        const start = Math.max(a, from)
        const end = Math.min(b, last)
        if (end < start) continue
        // One hidden line takes as much room as the button that shows it.
        const begin = start - from <= 1 ? from : start
        if (begin > from) {
          open = undefined
          gap = { old: from + shift, new: from, count: begin - from }
        }
        add({ type: 'same', old: begin + shift, new: begin, count: end - begin + 1 })
        from = end + 1
      }
      if (from === last && open) add({ type: 'same', old: from + shift, new: from, count: 1 })
      else if (from <= last) {
        open = undefined
        gap = { old: from + shift, new: from, count: last - from + 1 }
      }
    }
    if (next) add({ type: 'change', ...next })
  }
  return { hunks, gaps: [...gaps, gap] }
}

/** The lines to add when the user asks for more. `above` and `below` are seen from the change next to the gap. */
export function showMore(gap: Gap, where: 'above' | 'below' | 'all'): Range {
  const last = gap.new + gap.count - 1
  if (where === 'above') return [Math.max(gap.new, last - step + 1), last]
  return [gap.new, where === 'all' ? last : Math.min(last, gap.new + step - 1)]
}

export type CodeRow = {
  kind: 'same' | 'added' | 'removed'
  /** An unchanged line is known by its new number. */
  side: Side
  old: number | null
  new: number | null
  text: string
  /** Rows with the same number stand beside each other in the side-by-side layout. */
  pair: number
}

/** All rows in reading order, also the ones that are not drawn now. */
export function rowsOf(hunks: Hunk[], before: string[], after: string[]): CodeRow[] {
  const rows: CodeRow[] = []
  let pair = 0
  for (const { parts } of hunks)
    for (const part of parts) {
      if (part.type === 'same') {
        for (let i = 0; i < part.count; i++) rows.push({ kind: 'same', side: 'new', old: part.old + i, new: part.new + i, text: after[part.new + i - 1] ?? '', pair: pair++ })
        continue
      }
      for (let i = 0; i < part.oldCount; i++) rows.push({ kind: 'removed', side: 'old', old: part.old + i, new: null, text: before[part.old + i - 1] ?? '', pair: pair + i })
      for (let i = 0; i < part.newCount; i++) rows.push({ kind: 'added', side: 'new', old: null, new: part.new + i, text: after[part.new + i - 1] ?? '', pair: pair + i })
      pair += Math.max(part.oldCount, part.newCount)
    }
  return rows
}

/** The same hunks in the words of Git, for a library that reads those. */
export function patchOf(path: string, hunks: Hunk[], before: string, after: string): string {
  const texts = { old: splitLines(before), new: splitLines(after) }
  const open = { old: before !== '' && !before.endsWith('\n'), new: after !== '' && !after.endsWith('\n') }
  const out = [`--- a/${path}`, `+++ b/${path}`]
  const line = (sign: string, side: Side, n: number) => {
    out.push(sign + (texts[side][n - 1] ?? ''))
    if (open[side] && n === texts[side].length) out.push('\\ No newline at end of file')
  }
  for (const h of hunks) {
    // With no lines on a side, Git names the line before.
    out.push(`@@ -${h.oldCount ? h.old : h.old - 1},${h.oldCount} +${h.newCount ? h.new : h.new - 1},${h.newCount} @@`)
    for (const part of h.parts) {
      if (part.type === 'same') for (let i = 0; i < part.count; i++) line(' ', 'new', part.new + i)
      else {
        for (let i = 0; i < part.oldCount; i++) line('-', 'old', part.old + i)
        for (let i = 0; i < part.newCount; i++) line('+', 'new', part.new + i)
      }
    }
  }
  return out.join('\n') + '\n'
}

/**
 * The lines of a comment, for the rows that the user chose. GitLab keeps them in one version.
 * Without a side: the version that has all the rows. If none has, the new one.
 */
export function pickLines(rows: CodeRow[], from: number, to: number, side?: Side): { side: Side; start: number; end: number } | undefined {
  const all = rows.slice(Math.min(from, to), Math.max(from, to) + 1)
  const own = side ?? (all.every((r) => r.new !== null) || !all.every((r) => r.old !== null) ? 'new' : 'old')
  let numbers = all.flatMap((r) => r[own] ?? [])
  // Hidden lines in between would come along unseen. Then only the part where the user stopped counts.
  const jump = numbers.findLastIndex((n, i) => i > 0 && n !== numbers[i - 1] + 1)
  const first = numbers.findIndex((n, i) => i > 0 && n !== numbers[i - 1] + 1)
  if (jump > 0) numbers = to >= from ? numbers.slice(jump) : numbers.slice(0, first)
  return numbers.length ? { side: own, start: numbers[0], end: numbers[numbers.length - 1] } : undefined
}

/** The line of a saved place. The text may have moved since the last visit, so look for the same words. */
export function findLine(lines: string[], place: ReadingPlace): ReadingPlace | undefined {
  if (!lines.length) return
  const line = Math.min(Math.max(place.startLine, 1), lines.length)
  if (lines[line - 1].startsWith(place.quote, place.textOffset)) return { ...place, startLine: line, endLine: line }
  const near = place.quote.trim() ? lines.flatMap((text, i) => (text.includes(place.quote) ? [i + 1] : [])).sort((a, b) => Math.abs(a - line) - Math.abs(b - line))[0] : undefined
  return { ...place, startLine: near ?? line, endLine: near ?? line, textOffset: near ? lines[near - 1].indexOf(place.quote) : 0 }
}

/** The lines of a thread or a place as lines of the new version, to put them on the page. Nothing for removed lines: those are always there. */
export function asNewLines(changes: Change[], side: Side, start: number, end: number): Range | undefined {
  if (side === 'new') return [start, end]
  const pairs = linePairs(changes)
  const [a, b] = [pairs.atOld(start).new, pairs.atOld(end).new]
  return a === null && b === null ? undefined : [a ?? b!, b ?? a!]
}
