import type { OverviewItem, Person } from './types'

/** A title in its parts. Together they still say what the author wrote; a title without these parts is only `words`. */
export type TitleParts = {
  /** The start before the colon, such as `feat(billing)`, `ci` or `AI`. */
  kind?: string
  /** The part of `kind` between the brackets. */
  scope?: string
  /** What a person remembers. */
  words: string
  /** The number of the ticket, such as `OPS-152`. */
  ticket?: string
}

const ticketFirst = /^\[?([A-Z]{2,}[A-Z0-9]*-\d+)(?:\]\s*:?|\s*:|\s+-)\s+(?=\S)/
const ticketLast = /\s+[([]([A-Z]{2,}[A-Z0-9]*-\d+)[)\]]\s*$/
/** One word, with or without a scope, and then a colon. "Two words: more" is a normal sentence. */
const start = /^([\w./-]{1,20})(?:\(([^()]{1,40})\))?(!?):\s+(?=\S)/

export function splitTitle(title: string): TitleParts {
  let words = title.trim()
  let ticket: string | undefined
  const take = (pattern: RegExp) => {
    const found = ticket ? null : pattern.exec(words)
    if (!found) return
    ticket = found[1]
    words = words.replace(pattern, '')
  }
  take(ticketFirst)
  const found = start.exec(words)
  if (found) words = words.slice(found[0].length)
  take(ticketFirst)
  take(ticketLast)
  return {
    ...(found && { kind: found[1] + (found[2] ? `(${found[2]})` : '') + found[3] }),
    ...(found?.[2] && { scope: found[2] }),
    words, ...(ticket && { ticket }),
  }
}

/** The types of a conventional commit say how, not what about: two rows with only `feat:` are not one subject. */
const types = new Set(['build', 'chore', 'ci', 'docs', 'feat', 'fix', 'perf', 'refactor', 'revert', 'style', 'test'])
const subjectOf = ({ kind, scope }: TitleParts) => (scope ?? (kind && !types.has(kind.replace('!', '')) ? kind : undefined))?.toLowerCase()

/** A program that opens merge requests, by its name: GitLab does not say it in the list that cairn asks. */
export const isMachine = (person: Pick<Person, 'name' | 'username'>) => [person.name, person.username].some((name) => /(?:^|[^a-z])(?:bot|renovate|dependabot)(?:$|[^a-z])/i.test(name))

export type Row = { item: OverviewItem; parts: TitleParts; /** It has the subject of the row above it. */ same: boolean; /** At least two rows have this subject. */ together: boolean }
export type Block = { author: Person; machine: boolean; rows: Row[] }

/**
 * The rows of one author stand together, and in there the rows of one subject. Otherwise the order stays: a block stands where its first row stood.
 * Machine updates come after the work of people.
 */
export function blocksOf(items: OverviewItem[]): Block[] {
  const blocks = new Map<number, { author: Person; subjects: Map<string, { item: OverviewItem; parts: TitleParts }[]> }>()
  items.forEach((item, i) => {
    const parts = splitTitle(item.title)
    let block = blocks.get(item.author.id)
    if (!block) blocks.set(item.author.id, (block = { author: item.author, subjects: new Map() }))
    // Without a subject, a row stands on its own.
    const subject = subjectOf(parts) ?? ` ${i}`
    block.subjects.set(subject, [...(block.subjects.get(subject) ?? []), { item, parts }])
  })
  return [...blocks.values()]
    .map(({ author, subjects }) => ({
      author, machine: isMachine(author),
      rows: [...subjects.values()].flatMap((rows) => rows.map((row, i) => ({ ...row, same: i > 0, together: rows.length > 1 }))),
    }))
    .sort((a, b) => Number(a.machine) - Number(b.machine))
}

/** The items as the blocks show them, from top to bottom. */
export const inBlocks = (items: OverviewItem[]) => blocksOf(items).flatMap((block) => block.rows.map((row) => row.item))

/** How long ago, as short as it can be: "41 min", "5 h", "20 d". Days go on after a week, so two rows compare without counting dates. */
export function since(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (Number.isNaN(minutes)) return ''
  return minutes < 1 ? 'now' : minutes < 60 ? `${minutes} min` : minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`
}
/** Older than a week. */
export const isOld = (iso: string, now = Date.now()) => now - Date.parse(iso) > 7 * 86_400_000
