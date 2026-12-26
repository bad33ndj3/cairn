/** Reads a spec file of an OpenSpec change like OpenSpec itself does, and compares it with the current spec. */
import type { Block } from './blocks'
import { compareBlocks, type Row } from './compare'

/** The spec that a spec file of a change is about. Undefined for every other file. */
export function currentSpecOf(path: string): string | undefined {
  const match = /^((?:.*\/)?openspec)\/changes\/(?:archive\/[^/]+|(?!archive\/)[^/]+)\/specs\/(.+\/spec\.md)$/.exec(path)
  return match ? `${match[1]}/specs/${match[2]}` : undefined
}

type Lines = { text: string; code: boolean }[]

/** The lines of a text, with their place in a block of code. Names in code are only examples. */
function linesOf(text: string): Lines {
  let fence: { sign: string; length: number } | undefined
  return text.split('\n').map((line) => {
    const own = line.replace(/\r$/, '')
    const [, signs, rest] = /^\s*(`{3,}|~{3,})(.*)$/.exec(own) ?? []
    if (fence) {
      if (signs?.[0] === fence.sign && signs.length >= fence.length && !rest.trim()) fence = undefined
      return { text: own, code: true }
    }
    if (!signs || (signs[0] === '`' && rest.includes('`'))) return { text: own, code: false }
    fence = { sign: signs[0], length: signs.length }
    return { text: own, code: true }
  })
}

// These patterns read lines from other people, of any length. So each part of a line has one way to match, and `s` lets a dot be any sign.
/** A heading can end with a row of `#`. That is not part of the name. */
const nameOf = (text: string) => text.replace(/(?<![ \t])[ \t]+#+[ \t]*$/, '').trim()
const section = (line: string) => /^##\s+(.+)$/s.exec(line)?.[1]
const requirement = (line: string) => /^###\s*Requirement:\s*(.+)$/is.exec(line)?.[1]
/** In a list, the heading of a requirement can stand between backticks. The first one goes in the pattern, the last one here. */
const openEnd = (line: string) => line.trimEnd().replace(/`$/, '')
const renamed = (line: string) => /^\s*(?:[-*+]\s*)?(FROM|TO):\s*`?###\s*Requirement:\s*(.+)$/is.exec(openEnd(line)) ?? []
const removed = (line: string) => /^\s*[-*+]\s*`?###\s*Requirement:\s*(.+)$/is.exec(openEnd(line))?.[1]

type Kind = 'added' | 'modified' | 'removed'
/** A requirement and its first and last line. `bullet`: only the name, in a list. */
type Entry = { kind: Kind; name: string; start: number; end: number; bullet?: boolean }
type Rename = { from: string; to: string; line: number }

function readDelta(text: string) {
  const entries: Entry[] = []
  const renames: Rename[] = []
  let [kind, found]: [Kind | 'renamed' | undefined, boolean] = [undefined, false]
  let entry: Entry | undefined
  let from: string | undefined
  for (const [i, line] of linesOf(text).entries()) {
    const title = line.code ? undefined : section(line.text)
    if (title) {
      kind = /^(added|modified|removed|renamed) requirements$/i.exec(nameOf(title))?.[1].toLowerCase() as typeof kind
      found ||= !!kind
      entry = from = undefined
      continue
    }
    if (!kind || line.code) {
      if (entry) entry.end = i + 1
      continue
    }
    if (kind === 'renamed') {
      const [, word, name] = renamed(line.text)
      if (!word) continue
      if (word.toUpperCase() === 'FROM') from = nameOf(name)
      else if (from !== undefined) {
        renames.push({ from, to: nameOf(name), line: i + 1 })
        from = undefined
      }
      continue
    }
    const name = requirement(line.text)
    const bullet = name || kind !== 'removed' ? undefined : removed(line.text)
    if (name || bullet) {
      const next: Entry = { kind, name: nameOf((name ?? bullet)!), start: i + 1, end: i + 1, ...(bullet && { bullet: true }) }
      entries.push(next)
      entry = bullet ? undefined : next
    } else if (entry) entry.end = i + 1
  }
  return { entries, renames, found }
}

/** Does this text say what changes in a spec? */
export const isDelta = (text: string) => readDelta(text).found

/** The requirements of a current spec, by name. Only the part "Requirements" counts. */
function readCurrent(text: string) {
  const found = new Map<string, { start: number; end: number }>()
  let [inside, done] = [false, false]
  let entry: { start: number; end: number } | undefined
  for (const [i, line] of linesOf(text).entries()) {
    if (!line.code && section(line.text)) {
      done ||= inside
      inside = !done && /^requirements$/i.test(nameOf(section(line.text)!))
      entry = undefined
    }
    if (!inside) continue
    const name = line.code ? undefined : requirement(line.text)
    if (name) found.set(nameOf(name), (entry = { start: i + 1, end: i + 1 }))
    else if (entry) entry.end = i + 1
  }
  return found
}

const missing = 'The current requirement was not found.'

/**
 * Every block of the changed file is in the rows once and in order, with its own lines.
 * Blocks of the current spec stand between them. They are only there to read: their lines mean nothing in this file.
 */
export function compareSpec(text: string, blocks: Block[], currentText = '', currentBlocks: Block[] = []): Row[] {
  const { entries, renames } = readDelta(text)
  const now = readCurrent(currentText)
  const within = (list: Block[], { start, end }: { start: number; end: number }) => list.filter((b) => b.start >= start && b.start <= end)
  const current = (name: string) => (now.has(name) ? within(currentBlocks, now.get(name)!) : undefined)
  const own = (block: Block, change: Row['change'] = 'same', note?: string, old?: Block): Row => ({ block, change, ...(old && { old }), spec: { elsewhere: false, home: block, ...(note && { note }) } })
  /** One requirement can be named more than once, so its blocks get an id for each place. */
  const other = (block: Block, home: Block, under?: string): Row => ({ block: { ...block, id: `${home.id}-${block.id}` }, change: 'removed', spec: { elsewhere: true, home, ...(under && { under }) } })

  function rowsOf(entry: Entry): Row[] {
    const list = within(blocks, entry)
    const [head, ...body] = list
    if (entry.kind === 'added') return list.map((b) => own(b, 'new'))
    const rename = entry.kind === 'modified' ? renames.find((r) => r.to === entry.name && now.has(r.from)) : undefined
    const before = current(rename?.from ?? entry.name)
    if (entry.kind === 'removed')
      return [own(head, 'removed', before ? 'Removed.' : `Removed. ${missing}`), ...(before ?? []).slice(1).map((b) => other(b, head, head.id)), ...body.map((b) => own(b))]
    if (!before) return list.map((b, i) => own(b, 'same', i ? undefined : missing))
    const first = rename ? own(head, 'changed', `Renamed. The old name is “${rename.from}”.`, before[0]) : own(head)
    return [first, ...compareBlocks(before.slice(1), body).map((r) => (r.change === 'removed' ? other(r.block, head) : own(r.block, r.change, undefined, r.change === 'changed' ? r.old : undefined)))]
  }

  const rows: Row[] = []
  for (let i = 0; i < blocks.length; ) {
    const block = blocks[i]
    const entry = entries.find((e) => e.start === block.start)
    const rename = renames.find((r) => r.line >= block.start && r.line <= block.end)
    if (entry) {
      const list = rowsOf(entry)
      rows.push(...list)
      i += list.filter((r) => !r.spec!.elsewhere).length
      continue
    }
    if (rename) {
      const changes = entries.some((e) => e.kind === 'modified' && e.name === rename.to)
      const note = now.has(rename.from) ? (changes ? 'Renamed. The text changes too, see MODIFIED.' : 'Renamed. The text stays the same.') : now.has(rename.to) ? 'Renamed. The current spec already has the new name.' : `Renamed. ${missing}`
      rows.push(own(block, 'changed', note))
    } else rows.push(own(block))
    i++
  }
  return rows
}
