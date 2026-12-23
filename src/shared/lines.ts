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

/** The new text, from the old text and a diff of GitLab. Undefined when the diff is not about this old text. */
export function textFromDiff(before: string, diff: string): string | undefined {
  const old = before.split('\n')
  const lines: string[] = []
  let [at, oldLeft, newLeft, ends] = [0, 0, 0, true]
  let last = ''
  for (const line of diff.split('\n')) {
    const [sign, own] = [line[0], line.slice(1)]
    if (oldLeft <= 0 && newLeft <= 0 && sign !== '\\') {
      const head = /^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/.exec(line)
      if (!head) continue
      oldLeft = Number(head[2] ?? 1)
      newLeft = Number(head[3] ?? 1)
      const from = Number(head[1]) - (oldLeft ? 1 : 0)
      if (from < at || from > old.length) return
      lines.push(...old.slice(at, from))
      at = from
      continue
    }
    // "No newline at end of file" is about the line before it.
    if (sign === '\\') {
      if (last !== '-') ends = false
      continue
    }
    last = sign ?? ' '
    if (sign !== '+') {
      if (old[at++] !== own) return
      oldLeft--
    }
    if (sign !== '-') {
      lines.push(own)
      newLeft--
    }
  }
  if (oldLeft > 0 || newLeft > 0) return
  // The rest of the old text ends with its own line feed, or without one.
  if (at < splitLines(before).length) return [...lines, ...old.slice(at)].join('\n')
  return lines.length ? lines.join('\n') + (ends ? '\n' : '') : ''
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
  const changes: Change[] = []
  let [old, now] = [top + 1, top + 1]
  let open: Change | undefined
  const take = (parts: { count: number; added: boolean; removed: boolean }[]) => {
    for (const { count, added, removed } of parts) {
      if (!added && !removed) {
        open = undefined
        old += count
        now += count
        continue
      }
      if (!open) changes.push((open = { old, oldCount: 0, new: now, newCount: 0 }))
      if (removed) {
        open.oldCount += count
        old += count
      } else {
        open.newCount += count
        now += count
      }
    }
  }
  for (const piece of pieces(a, b, top, a.length - tail, top, b.length - tail)) {
    const [x, y] = [a.slice(piece.a, piece.aEnd), b.slice(piece.b, piece.bEnd)]
    // Without an equal line, or too different to compare, all of this piece is new.
    const lines = new Set(x)
    const parts = x.length && y.length && y.some((line) => lines.has(line)) ? diffArrays(x, y, { timeout: 2000 }) : undefined
    take(parts?.map((p) => ({ count: p.value.length, added: !!p.added, removed: !!p.removed })) ?? [{ count: x.length, added: false, removed: true }, { count: y.length, added: true, removed: false }].filter((p) => p.count))
    if (piece.same) take([{ count: piece.same, added: false, removed: false }])
  }
  return slideDown(changes, a, b)
}

/** More lines than this, both sides together, are compared in pieces. */
const inPieces = 10_000

type Piece = { a: number; aEnd: number; b: number; bEnd: number; /** Equal lines after this piece. */ same: number }
/**
 * Comparing takes time for every line times every change, so a very large text gets split first. A line that stands once in each version
 * is a sure pair. The longest row of pairs in the same order is what both versions share, and only what stands between them is compared.
 */
function pieces(a: string[], b: string[], from: number, to: number, fromB: number, toB: number): Piece[] {
  if (to - from + toB - fromB <= inPieces) return [{ a: from, aEnd: to, b: fromB, bEnd: toB, same: 0 }]
  const places = (lines: string[], start: number, end: number) => {
    const found = new Map<string, number>()
    for (let i = start; i < end; i++) found.set(lines[i], found.has(lines[i]) ? -1 : i)
    return found
  }
  const [inA, inB] = [places(a, from, to), places(b, fromB, toB)]
  const pairs: { a: number; b: number; before?: number }[] = []
  // `ends[n]` is the pair that ends the row of n + 1 pairs with the lowest place in b.
  const ends: number[] = []
  for (let i = from; i < to; i++) {
    const at = inA.get(a[i]) === i ? inB.get(a[i]) : undefined
    if (at === undefined || at < 0) continue
    let [low, high] = [0, ends.length]
    while (low < high) {
      const middle = (low + high) >> 1
      if (pairs[ends[middle]].b < at) low = middle + 1
      else high = middle
    }
    pairs.push({ a: i, b: at, before: ends[low - 1] })
    ends[low] = pairs.length - 1
  }
  const row: { a: number; b: number }[] = []
  for (let i: number | undefined = ends[ends.length - 1]; i !== undefined; i = pairs[i].before) row.push(pairs[i])
  row.reverse()
  const all: Piece[] = []
  let [x, y] = [from, fromB]
  for (const pair of [...row, { a: to, b: toB }]) {
    // Equal lines around a pair belong to it, also when they stand more than once.
    const last = all[all.length - 1]
    if (last && pair.a === x && pair.b === y && pair.a < to) {
      last.same++
      ;[x, y] = [pair.a + 1, pair.b + 1]
      continue
    }
    const end = pair.a < to
    all.push({ a: x, aEnd: pair.a, b: y, bEnd: pair.b, same: end ? 1 : 0 })
    ;[x, y] = [pair.a + 1, pair.b + 1]
  }
  return all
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
