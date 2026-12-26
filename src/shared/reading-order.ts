import { orderFiles, pathOf } from './order'
import type { ChangedFile } from './types'

/**
 * The reading order that the author, or the agent of the author, wrote in the description.
 * Everyone who can edit the description can write it. So every line is read once, with patterns that cannot become slow.
 */

export const levels = ['high', 'medium', 'low', 'skip'] as const
export type Level = (typeof levels)[number]
export type Lines = { start: number; end: number }
/** `lines` is empty when the reason is about the whole file. */
export type Reason = { level: Level; text: string; lines: Lines[] }
export type Heading = { number: number; name: string; reason: string }
export type OrderedFile = { heading?: Heading; shared?: boolean; file: ChangedFile; number: number; level?: Level; reasons: Reason[] }

/** `heading`: no file of the list stands under it. */
export type SkipReason = 'format' | 'heading' | 'level' | 'reason' | 'not-changed' | 'too-many'
/**
 * `step` is its place in the list. GitLab shows that number too, whatever is written. A heading has the number of the step after it.
 * `words` is what was written there, because the block is not in the description that cairn shows.
 */
export type SkippedStep = { step: number; why: SkipReason; words: string; heading?: string; path?: string; level?: string }
export type OrderWarning = 'two-blocks' | 'empty' | 'unfinished' | 'version' | 'no-commit'

export type ReadingOrder = {
  /** `cairn` means that there was no block that could be used. */
  from: 'description' | 'cairn'
  files: OrderedFile[]
  skipped: SkippedStep[]
  warnings: OrderWarning[]
  /** The commit that the block was written for. */
  head?: string
}

// More than this on one file does not help anyone, and could make the screen slow.
const most = { reasons: 20, ranges: 20, text: 1000 }
const cut = (text: string, length = most.text) => (text.length > length ? `${text.slice(0, length)}…` : text)

export const startLine = (head: string, version: 1 | 2 = 1) => `<!-- cairn:v${version} head=${head} -->`
export const endLine = '<!-- /cairn -->'

type Block = { version: number; head?: string; lines: string[]; finished: boolean; from: number; to: number }

function readStart(line: string) {
  if (!line.startsWith('<!-- cairn:v', line.search(/[^ ]|$/)) || /^ {4}/.test(line)) return
  const text = line.trim()
  const version = /^<!-- cairn:v(\d{1,6})(?= |-->)/.exec(text)
  if (!version || !text.endsWith('-->')) return
  const head = text.slice(0, 300).split(' ').find((part) => part.startsWith('head='))?.slice(5).toLowerCase()
  return { version: Number(version[1]), head: head && /^[0-9a-f]{7,64}$/.test(head) ? head : undefined }
}
const canRead = ({ version, finished }: Block) => (version === 1 || version === 2) && finished
const isEnd = (line: string) => line.trim() === endLine

/** Finds every block. An example between code fences is not a block. `from` and `to` are places in the text. */
export function findBlocks(description: string): Block[] {
  const lines = description.split('\n')
  const at: number[] = [0]
  for (const line of lines) at.push(at[at.length - 1] + line.length + 1)
  const place = (line: number) => Math.min(at[line], description.length)

  const scan = (lastFence: number): Block[] | number => {
    const blocks: Block[] = []
    let fence: { sign: string; line: number } | undefined
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      const sign = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
      if (fence) {
        if (sign?.startsWith(fence.sign) && line.trim() === sign) fence = undefined
        continue
      }
      if (sign && i < lastFence && !(sign[0] === '`' && line.trim().slice(sign.length).includes('`'))) {
        fence = { sign, line: i }
        continue
      }
      const start = readStart(line)
      if (!start) continue
      let end = i + 1
      while (end < lines.length && !isEnd(lines[end]) && !readStart(lines[end])) end++
      const finished = end < lines.length && isEnd(lines[end])
      blocks.push({ ...start, finished, lines: finished ? lines.slice(i + 1, end) : [], from: place(i), to: place(finished ? end + 1 : i + 1) })
      if (finished) i = end
    }
    return fence ? fence.line : blocks
  }
  // A fence that never closes must not hide the block. Then no fence counts from that line on.
  const first = scan(Infinity)
  return typeof first === 'number' ? (scan(first) as Block[]) : first
}

/** The description without the reading order. Any other block stays, such as a second one or one without an end: cairn shows its words nowhere else. */
export function withoutCairnBlock(description: string) {
  const [block] = findBlocks(description)
  return (block && canRead(block) ? description.slice(0, block.from) + description.slice(block.to) : description).trim()
}

/** Undefined when the text after the last colon is not about lines. An empty list means: lines that cannot exist. */
function readLines(tail: string): Lines[] | undefined {
  if (!/^[\d,-]+$/.test(tail)) return
  const parts = tail.split(',')
  if (parts.length > most.ranges) return []
  const ranges = parts.map((part) => /^(\d{1,7})(?:-(\d{1,7}))?$/.exec(part)).map((m) => m && { start: Number(m[1]), end: Number(m[2] ?? m[1]) })
  return ranges.every((r) => r && r.start > 0 && r.end >= r.start) ? (ranges as Lines[]) : []
}

type Step = { level: Level; name: string; text: string }

function readStep(line: string, heading?: Heading): Step | Omit<SkippedStep, 'step' | 'words'> {
  const match = /^ {0,3}\d{1,9}[.)][ \t]+\*\*([^*]+)\*\*[ \t]+`([^`]+)`(.*)$/.exec(line)
  if (!match) return { why: 'format' }
  const [, word, name, rest] = match
  const level = word.trim().toLowerCase() as Level
  const path = name.slice(0, 300)
  if (!levels.includes(level)) return { why: 'level', path, level: word.trim().slice(0, 40) }
  const text = /^[ \t]*:(.*)$/.exec(rest)?.[1].trim()
  if (!rest && heading) return { level, name, text: '' }
  if (!text) return { why: 'reason', path }
  return { level, name, text: cut(text) }
}

/** The lines that fold the block on GitLab, and its name above it. They say nothing about the order. */
const isFrame = (line: string) => /^ {0,3}(?:<details>|<\/details>|(?:<details>)?<summary> *reading order *<\/summary>|#{1,6} +reading order)$/i.test(line)

/** Every line that is not a frame, so no words of the author get lost. A v2 heading applies up to the next heading. Only an explicit reason can replace a file reason. */
function* entries(block: Block) {
  let heading: Heading | undefined
  let number = 0
  let section = 0
  for (const raw of block.lines) {
    const line = raw.trimEnd()
    const words = cut(line.trim())
    if (!line) continue
    if (/^ {0,3}#{1,6} /.test(line)) {
      if (block.version === 2) heading = undefined
      if (isFrame(line)) continue
      if (block.version !== 2 || !/^ {0,3}### /.test(line)) {
        yield { number: number + 1, words, step: { why: 'heading' as const } }
        continue
      }
      const title = line.trim().slice(4)
      const at = title.indexOf(':')
      const name = at > 0 && title.slice(0, at).trim()
      const reason = title.slice(at + 1).trim()
      if (name && reason) heading = { number: ++section, name: cut(name, 300), reason: cut(reason) }
      yield heading ? { number: number + 1, words, heading } : { number: ++number, words, step: { why: 'format' as const } }
      continue
    }
    if (!isFrame(line)) yield { number: ++number, words, step: readStep(line, heading), heading }
  }
}

/** Puts the files in the order of the description, or in our own order when there is none. */
export function readingOrder(description: string, files: ChangedFile[]): ReadingOrder {
  const [block, ...more] = findBlocks(description)
  const own = (warnings: OrderWarning[], skipped: SkippedStep[] = []): ReadingOrder => ({
    from: 'cairn',
    files: orderFiles(files).map((file, i) => ({ file, number: i + 1, reasons: [] })),
    skipped,
    warnings,
  })
  if (!block) return own([])
  const warnings: OrderWarning[] = more.length ? ['two-blocks'] : []
  if (block.version !== 1 && block.version !== 2) return own(['version', ...warnings])
  if (!block.finished) return own(['unfinished', ...warnings])

  const byNew = new Map(files.map((f) => [f.newPath, f]))
  const byOld = new Map(files.map((f) => [f.oldPath, f]))
  const find = (path: string) => byNew.get(path) ?? byOld.get(path)

  const listed = new Map<ChangedFile, Omit<OrderedFile, 'number'> & { level: Level }>()
  const skipped: SkippedStep[] = []
  type Entry = { words: string; file: ChangedFile; step: Step; reason: Reason; number: number; heading?: Heading }
  const parsed: Entry[] = []
  const invalid = new Map<Heading, SkippedStep>()
  /** The lines of each heading, with its own line first. */
  const written = new Map<Heading, { step: number; lines: string[] }>()
  const used = new Set<Heading>()
  for (const { number, words, step, heading } of entries(block)) {
    if (heading && !step) written.set(heading, { step: number, lines: [words] })
    if (!step) continue
    if (heading) written.get(heading)!.lines.push(words)
    if ('why' in step) {
      skipped.push({ step: number, ...step, words })
      continue
    }
    const colon = step.name.lastIndexOf(':')
    const lines = colon > 0 ? readLines(step.name.slice(colon + 1)) : undefined
    let file = find(lines ? step.name.slice(0, colon) : step.name)
    // A file can really be called `notes:12`.
    const whole = !file && lines ? find(step.name) : undefined
    file ??= whole
    if (!file) {
      if (heading && invalid.has(heading)) continue
      const missing: SkippedStep = { step: number, ...(heading && { heading: heading.name }), why: 'not-changed', path: (lines ? step.name.slice(0, colon) : step.name).slice(0, 300), words }
      if (heading) invalid.set(heading, missing)
      skipped.push(missing)
      continue
    }
    const reason: Reason = { level: step.level, text: step.text || heading!.reason, lines: whole ? [] : (lines ?? []) }
    parsed.push({ words, file, step, reason, number, heading })
  }
  // Partition each section before numbering, so the list and Viewed, next agree.
  for (const [heading, rows] of Map.groupBy(parsed, (item) => item.heading)) {
    if (heading && invalid.has(heading)) continue
    if (heading) rows.sort((a, b) => Number(!a.step.text) - Number(!b.step.text))
    for (const { words, file, step, reason, number } of rows) {
      const known = listed.get(file)
      if (heading && (!known || (!step.text && known.reasons.length < most.reasons))) used.add(heading)
      if (!known) listed.set(file, { file, level: step.level, reasons: [reason], ...(heading && { heading, shared: !step.text }) })
      else if (known.reasons.length >= most.reasons) skipped.push({ step: number, why: 'too-many', path: pathOf(file), words })
      else {
        known.reasons.push(reason)
        if (levels.indexOf(step.level) < levels.indexOf(known.level)) known.level = step.level
      }
    }
  }
  for (const [heading, { step, lines }] of written) {
    if (used.has(heading)) continue
    const missing = invalid.get(heading)
    // The reasons of its other files are not used either.
    if (missing) missing.words = cut(lines.join('\n'), 10 * most.text)
    else skipped.push({ step, why: 'heading', words: lines[0] })
  }
  if (!listed.size) return own(['empty', ...warnings], skipped)
  if (!block.head) warnings.push('no-commit')
  const rest = orderFiles(files.filter((f) => !listed.has(f))).map((file) => ({ file, reasons: [] }))
  return {
    from: 'description',
    files: [...listed.values(), ...rest].map((f, i) => ({ ...f, number: i + 1 })),
    skipped,
    warnings,
    head: block.head,
  }
}

/** The level of each usable step and the commit of the order, without looking at the files. Undefined when there is no block that can be used. */
export function stepsOf(description: string): { levels: Level[]; head?: string } | undefined {
  const [block] = findBlocks(description)
  if (!block || !canRead(block)) return
  return { levels: [...entries(block)].flatMap(({ step }) => (!step || 'why' in step ? [] : [step.level])), head: block.head }
}
export const stepLevels = (description: string) => stepsOf(description)?.levels

/**
 * Where the reasons of one file belong. Every view of a file can use this.
 * `lineCount` is the number of lines in the new version. Leave it out when the view cannot point at lines.
 * A reason about lines that do not exist stands at the top.
 */
export function reasonsFor(order: ReadingOrder, path: string, lineCount = 0) {
  const top: Reason[] = []
  const beside: (Lines & { reason: Reason })[] = []
  const entry = order.files.find((f) => pathOf(f.file) === path)
  for (const reason of entry?.reasons ?? []) {
    const there = entry!.file.kind === 'deleted' ? [] : reason.lines.filter((l) => l.end <= lineCount)
    if (there.length) beside.push(...there.map((l) => ({ ...l, reason })))
    else top.push(reason)
  }
  return { level: entry?.level, top, beside }
}

export const sameCommit = (a: string, b: string) => a.length >= 7 && b.length >= 7 && (a.startsWith(b) || b.startsWith(a))

export type Outdated = { commit: string; newer: number } | { commit: string; gone: boolean }

/**
 * Was the order written for another commit? `commits` has the newest one first.
 * Without that list, only the difference is known.
 */
export function outdated(order: ReadingOrder, latest: string, commits?: string[]): Outdated | undefined {
  if (!order.head || sameCommit(order.head, latest)) return
  const newer = commits?.findIndex((c) => sameCommit(c, order.head!)) ?? -1
  return newer >= 0 ? { commit: order.head, newer } : { commit: order.head, gone: !!commits }
}
