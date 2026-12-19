import { diffArrays } from 'diff'

/**
 * One changed part, without the lines around it.
 * `old` and `new` are the first line numbers, also when that side has no lines.
 */
export type Change = { old: number; oldCount: number; new: number; newCount: number }

/**
 * A line as GitLab knows it. An unchanged line has both numbers.
 * `oldPos` and `newPos` are the counters of GitLab at this line. It uses them in the id of a line.
 */
export type Pair = { old: number | null; new: number | null; oldPos: number; newPos: number }

/** The lines as Git counts them: only a line feed ends a line. */
export function splitLines(text: string) {
  const lines = text.split('\n')
  if (lines[lines.length - 1] === '') lines.pop()
  return lines
}

/** Reads the changed parts from a diff of GitLab. */
export function changesFromDiff(diff: string): Change[] {
  const changes: Change[] = []
  let [old, now, oldLeft, newLeft] = [0, 0, 0, 0]
  let open: Change | undefined
  for (const line of diff.split('\n')) {
    if (oldLeft <= 0 && newLeft <= 0) {
      const head = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line)
      open = undefined
      if (!head) continue
      oldLeft = Number(head[2] ?? 1)
      newLeft = Number(head[4] ?? 1)
      // With no lines on a side, Git names the line before.
      old = Number(head[1]) + (oldLeft ? 0 : 1)
      now = Number(head[3]) + (newLeft ? 0 : 1)
      continue
    }
    const sign = line[0]
    if (sign === '\\') continue
    if (sign === '-') {
      if (!open || open.newCount) changes.push((open = { old, oldCount: 0, new: now, newCount: 0 }))
      open.oldCount++
      old++
      oldLeft--
    } else if (sign === '+') {
      if (!open) changes.push((open = { old, oldCount: 0, new: now, newCount: 0 }))
      open.newCount++
      now++
      newLeft--
    } else {
      open = undefined
      old++
      now++
      oldLeft--
      newLeft--
    }
  }
  return changes
}

/** Compares two texts ourselves, for a file without a diff. */
export function changesFromTexts(before: string, after: string): Change[] {
  const a = splitLines(before)
  const b = splitLines(after)
  // Git sees a missing line feed at the end as another line.
  if (a.length && !before.endsWith('\n')) a[a.length - 1] += '\n'
  if (b.length && !after.endsWith('\n')) b[b.length - 1] += '\n'
  let top = 0
  while (top < a.length && top < b.length && a[top] === b[top]) top++
  let tail = 0
  while (tail < a.length - top && tail < b.length - top && a[a.length - 1 - tail] === b[b.length - 1 - tail]) tail++
  const parts = diffArrays(a.slice(top, a.length - tail), b.slice(top, b.length - tail), { timeout: 2000 })
  if (!parts) return [{ old: top + 1, oldCount: a.length - top - tail, new: top + 1, newCount: b.length - top - tail }]
  const changes: Change[] = []
  let [old, now] = [top + 1, top + 1]
  let open: Change | undefined
  for (const part of parts) {
    const n = part.value.length
    if (!part.added && !part.removed) {
      open = undefined
      old += n
      now += n
      continue
    }
    if (!open) changes.push((open = { old, oldCount: 0, new: now, newCount: 0 }))
    if (part.removed) {
      open.oldCount += n
      old += n
    } else {
      open.newCount += n
      now += n
    }
  }
  return slideDown(changes, a, b)
}

/** Git moves a block of only new or only removed lines as far down as it can. Do the same. */
function slideDown(changes: Change[], a: string[], b: string[]): Change[] {
  for (let i = changes.length - 1; i >= 0; i--) {
    const c = changes[i]
    const next = changes[i + 1]
    const [lines, start, count] = c.oldCount === 0 ? ([b, 'new', c.newCount] as const) : ([a, 'old', c.oldCount] as const)
    if (c.oldCount && c.newCount) continue
    while (c[start] - 1 + count < lines.length && (!next || c[start] + count < next[start]) && lines[c[start] - 1] === lines[c[start] - 1 + count]) {
      c.old++
      c.new++
    }
  }
  return changes
}

/** Finds the numbers of a line on both sides. */
export function linePairs(changes: Change[]) {
  const last = (side: 'old' | 'new', line: number) => {
    let [low, high] = [0, changes.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (changes[middle][side] <= line) low = middle + 1
      else high = middle
    }
    return changes[low - 1] as Change | undefined
  }
  return {
    atNew(line: number): Pair {
      const c = last('new', line)
      if (!c) return { old: line, new: line, oldPos: line, newPos: line }
      if (line < c.new + c.newCount) return { old: null, new: line, oldPos: c.old + c.oldCount, newPos: line }
      const old = line - (c.new + c.newCount) + c.old + c.oldCount
      return { old, new: line, oldPos: old, newPos: line }
    },
    atOld(line: number): Pair {
      const c = last('old', line)
      if (!c) return { old: line, new: line, oldPos: line, newPos: line }
      if (line < c.old + c.oldCount) return { old: line, new: null, oldPos: line, newPos: c.new }
      const now = line - (c.old + c.oldCount) + c.new + c.newCount
      return { old: line, new: now, oldPos: line, newPos: now }
    },
  }
}

/** The new line nearest to an old one. Lines that took its place count one by one. */
export function nearNew(changes: Change[], line: number): number {
  const c = changes.find((c) => c.old <= line && line < c.old + c.oldCount)
  return c ? c.new + Math.min(line - c.old, Math.max(c.newCount - 1, 0)) : linePairs(changes).atOld(line).newPos
}

/** Where these lines of one version stand in the other. Undefined when one of them changed. */
export function moveLines(changes: Change[], start: number, end: number): { start: number; end: number } | undefined {
  const pairs = linePairs(changes)
  const [a, b] = [pairs.atOld(start).new, pairs.atOld(end).new]
  if (a === null || b === null || b - a !== end - start) return
  // Nothing may have changed in between.
  if (changes.some((c) => c.old + c.oldCount > start && c.old <= end && !(c.oldCount === 0 && c.old <= start))) return
  return { start: a, end: b }
}
