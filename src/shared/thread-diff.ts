import { onOtherOldText } from './refs'
import type { ThreadPlace, VersionId } from './types'

type Line = { hunk: number; old?: number; new?: number; text: string }

/** Keep GitLab's line numbers, including unchanged context shared by the two sides. */
export function patchLines(diff: string) {
  const lines: Line[] = []
  let hunk = 0
  let old = 0
  let next = 0
  for (const raw of diff.split('\n')) {
    if (raw.startsWith('@@')) {
      const match = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(raw)
      if (!match) break
      hunk++
      old = Number(match[1])
      next = Number(match[2])
    } else if ((old || next) && /^[ +\-]/.test(raw)) {
      lines.push({ hunk, old: raw[0] === '+' ? undefined : old++, new: raw[0] === '-' ? undefined : next++, text: raw.slice(1) })
    }
  }
  return lines
}

/** Include the other half of a replacement, with a bounded preview around the anchor. */
export function threadDiff(lines: Line[], at: ThreadPlace, now: VersionId) {
  if (at.type !== 'text' || at.head !== now.head || onOtherOldText(at, now)) return []
  const index = lines.findIndex((line) => line[at.side] === at.end)
  if (index < 0) return []
  return lines.slice(Math.max(0, index - 3), index + 2).filter((line) => line.hunk === lines[index].hunk)
}
