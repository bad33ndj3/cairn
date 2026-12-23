import { diffArrays, diffWords, diffWordsWithSpace } from 'diff'
import type { Block } from './blocks'
import type { Side } from './types'

export type Row = {
  block: Block
  change: 'same' | 'new' | 'changed' | 'removed'
  old?: Block
  /** Only for a spec file that is compared with the current spec. The old text is then not a part of this file. */
  spec?: {
    /** This block stands only in the current spec. Its lines are lines of another file. */
    elsewhere: boolean
    /** The block of this file that it belongs to. A comment goes there. */
    home: Block
    /** Hidden until the user opens the row with this name. */
    under?: string
    note?: string
  }
}

/** The block of a row that has lines in this side of the file. */
export function blockOn(row: Row, side: Side): Block | undefined {
  if (row.spec) return side === 'new' && !row.spec.elsewhere ? row.block : undefined
  if (side === 'new') return row.change === 'removed' ? undefined : row.block
  return row.change === 'removed' ? row.block : row.old
}

const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []

/** From 0 (nothing in common) to 1 (the same words). */
export function similarity(a: string[], b: string[]) {
  if (!a.length && !b.length) return 1
  const count = new Map<string, number>()
  for (const word of a) count.set(word, (count.get(word) ?? 0) + 1)
  let same = 0
  for (const word of b) {
    const left = count.get(word) ?? 0
    if (left) {
      same++
      count.set(word, left - 1)
    }
  }
  return (2 * same) / (a.length + b.length)
}

/** Equal blocks are matched first, then blocks that look alike. */
export function compareBlocks(before: Block[], after: Block[]): Row[] {
  let top = 0
  while (top < before.length && top < after.length && before[top].key === after[top].key) top++
  let tail = 0
  while (tail < before.length - top && tail < after.length - top && before[before.length - 1 - tail].key === after[after.length - 1 - tail].key) tail++
  const a = before.slice(top, before.length - tail)
  const b = after.slice(top, after.length - tail)
  const parts = diffArrays(a.map((x) => x.key), b.map((x) => x.key), { timeout: 2000 }) ?? [
    { value: a, removed: true, added: false },
    { value: b, removed: false, added: true },
  ]
  const same = (o: number, n: number): Row => ({ block: after[n], change: 'same', old: before[o] })
  const rows: Row[] = Array.from({ length: top }, (_, i) => same(i, i))
  let [i, j] = [0, 0]
  let [gone, fresh]: [Block[], Block[]] = [[], []]
  const flush = () => {
    rows.push(...pairUp(gone, fresh))
    gone = []
    fresh = []
  }
  for (const part of parts) {
    const n = part.value.length
    if (part.removed) gone.push(...a.slice(i, (i += n)))
    else if (part.added) fresh.push(...b.slice(j, (j += n)))
    else {
      flush()
      for (let k = 0; k < n; k++) rows.push(same(top + i + k, top + j + k))
      i += n
      j += n
    }
  }
  flush()
  for (let k = tail; k > 0; k--) rows.push(same(before.length - k, after.length - k))
  return rows
}

const alike = 0.4

/** Finds which removed block became which new block, without changing the order. */
function pairUp(gone: Block[], fresh: Block[]): Row[] {
  const removed = (block: Block): Row => ({ block, change: 'removed' })
  const added = (block: Block): Row => ({ block, change: 'new' })
  if (!gone.length) return fresh.map(added)
  if (!fresh.length) return gone.map(removed)
  const [a, b] = [gone.map((x) => words(x.text)), fresh.map((x) => words(x.text))]
  const score = (i: number, j: number) => {
    if (gone[i].node.type !== fresh[j].node.type || gone[i].hidden !== fresh[j].hidden) return 0
    const s = similarity(a[i], b[j])
    return s >= alike ? s : 0
  }
  const rows: Row[] = []
  // For a very large part, look only a little ahead. The result is less neat, but quick.
  if (gone.length * fresh.length > 250_000) {
    let i = 0
    fresh.forEach((block, j) => {
      let found = -1
      for (let k = i; k < Math.min(gone.length, i + 20) && found < 0; k++) if (score(k, j)) found = k
      if (found < 0) return rows.push(added(block))
      while (i < found) rows.push(removed(gone[i++]))
      return rows.push({ block, change: 'changed', old: gone[i++] })
    })
    while (i < gone.length) rows.push(removed(gone[i++]))
    return rows
  }
  // best[i][j] is the highest total score for the blocks from i and j on.
  const wide = fresh.length + 1
  const best = new Float64Array((gone.length + 1) * wide)
  const scores = new Float64Array(gone.length * fresh.length)
  for (let i = gone.length - 1; i >= 0; i--)
    for (let j = fresh.length - 1; j >= 0; j--) {
      const s = (scores[i * fresh.length + j] = score(i, j))
      best[i * wide + j] = Math.max(best[(i + 1) * wide + j], best[i * wide + j + 1], s ? s + best[(i + 1) * wide + j + 1] : 0)
    }
  let [i, j] = [0, 0]
  while (i < gone.length || j < fresh.length) {
    const s = i < gone.length && j < fresh.length ? scores[i * fresh.length + j] : 0
    if (s && best[i * wide + j] === s + best[(i + 1) * wide + j + 1]) rows.push({ block: fresh[j++], change: 'changed', old: gone[i++] })
    else if (i < gone.length && (j >= fresh.length || best[i * wide + j] === best[(i + 1) * wide + j])) rows.push(removed(gone[i++]))
    else rows.push(added(fresh[j++]))
  }
  return rows
}

export type Words = { text: string; change: 'same' | 'new' | 'removed' }

/** The old and the new words of one block. Spaces and line breaks only count in code. */
export function compareWords(before: string, after: string, code = false): Words[] {
  const parts = (code ? diffWordsWithSpace : diffWords)(before, after, { timeout: 1000 })
  if (!parts) return [{ text: before, change: 'removed' }, { text: after, change: 'new' }]
  return parts.map((p) => ({ text: p.value, change: p.added ? 'new' : p.removed ? 'removed' : 'same' }))
}
