import { blocksAt } from './blocks'
import { commentBody, fileCommentBody, holdsQuote, quoteLine, readMarker } from './body'
import { blockOn, type Row } from './compare'
import { moveLines } from './lines'
import { pathOf } from './order'
import { sameRefs } from './refs'
import { lookup } from './table'
import type { ChangedFile, Draft, FileText, Note, Person, Side, Thread, ThreadPlace } from './types'

const number = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0)
const text = (value: unknown) => (typeof value === 'string' ? value : '')

// What GitLab says about a discussion. Nobody checked it yet, so a field can be missing or hold something else.
type GitLabPerson = { id?: unknown; name?: unknown; username?: unknown }
type GitLabLine = { type?: unknown; old_line?: unknown; new_line?: unknown }
type GitLabPlace = GitLabLine & {
  position_type?: unknown
  old_path?: unknown
  new_path?: unknown
  base_sha?: unknown
  head_sha?: unknown
  line_range?: { start?: GitLabLine | null; end?: GitLabLine | null } | null
}
type GitLabNote = {
  id?: unknown
  body?: unknown
  created_at?: unknown
  author?: GitLabPerson | null
  system?: unknown
  resolvable?: unknown
  resolved?: unknown
  resolved_by?: GitLabPerson | null
  position?: GitLabPlace | null
}
type GitLabDiscussion = { id?: unknown; notes?: GitLabNote[] | null }

export const toPerson = (a: GitLabPerson | null | undefined): Person => ({ id: number(a?.id), name: text(a?.name) || text(a?.username) || 'Unknown', username: text(a?.username) })

export function toPlace(p: GitLabPlace | null | undefined): ThreadPlace | undefined {
  if (!p || typeof p !== 'object') return
  const at = { oldPath: text(p.old_path) || text(p.new_path), newPath: text(p.new_path) || text(p.old_path), head: text(p.head_sha), ...(!!p.base_sha && { base: text(p.base_sha) }) }
  const from = p.line_range?.start
  // Lines that start at a removed line and end at an unchanged one only stand together in the old version.
  // Lines between two unchanged ones can hold removed lines too. Then the types tell that they are old.
  const old = number(p.old_line) && number(from?.old_line) && (!number(from?.new_line) || (from?.type === 'old' && p.line_range?.end?.type === 'old'))
  const side: Side = number(p.new_line) && !old ? 'new' : 'old'
  const end = number(side === 'new' ? p.new_line : p.old_line)
  if (p.position_type !== 'text' || !end) return { type: 'file', ...at, side: 'new', start: 0, end: 0 }
  const start = number(side === 'new' ? from?.new_line : from?.old_line) || end
  return { type: 'text', ...at, side, start: Math.min(start, end), end }
}

const linesChanged = /^changed this (line|file) in \[?version /

/** Reads a discussion of GitLab. Undefined when it only tells what happened, such as "added 1 commit". */
export function toThread(d: GitLabDiscussion | null | undefined): Thread | undefined {
  const all = Array.isArray(d?.notes) ? d.notes : []
  const notes: Note[] = all
    .filter((n) => !n.system)
    .map((n) => ({ id: number(n.id), author: toPerson(n.author), body: text(n.body), created: text(n.created_at) }))
  const first = all.find((n) => !n.system)
  if (!first) return
  const resolvable = all.some((n) => n.resolvable)
  const place = toPlace(first.position)
  const changed = Math.max(0, ...all.filter((n) => n.system && linesChanged.test(text(n.body))).map((n) => number(n.id)))
  return {
    id: text(d?.id),
    resolvable,
    resolved: resolvable && all.every((n) => !n.resolvable || n.resolved),
    resolvedBy: text(all.find((n) => n.resolved_by)?.resolved_by?.name) || undefined,
    notes,
    ...(place && { place }),
    ...(changed && { changed }),
  }
}

export const isOpen = (thread: Thread) => thread.resolvable && !thread.resolved

/** Gives every thread exactly one home: the conversation, or one file. */
export function threadsByFile(threads: Thread[], files: ChangedFile[]) {
  const general: Thread[] = []
  /** On a file that is no longer in the merge request. */
  const elsewhere: Thread[] = []
  const byFile = new Map<string, Thread[]>()
  // The first file with a path, as a search through the list finds it. A review can have hundreds of files and threads.
  const [byNew, byOld] = [new Map<string, ChangedFile>(), new Map<string, ChangedFile>()]
  for (const file of files) {
    if (!byNew.has(file.newPath)) byNew.set(file.newPath, file)
    if (!byOld.has(file.oldPath)) byOld.set(file.oldPath, file)
  }
  for (const thread of threads) {
    const p = thread.place
    if (!p) {
      general.push(thread)
      continue
    }
    const file = byNew.get(p.newPath) ?? byOld.get(p.oldPath)
    if (!file) {
      elsewhere.push(thread)
      continue
    }
    const path = pathOf(file)
    const own = byFile.get(path)
    if (own) own.push(thread)
    else byFile.set(path, [thread])
  }
  return { general, elsewhere, byFile }
}

/** Why a thread stands above the page, and not beside its text. */
export type TopReason = 'file' | 'other-version' | 'lines-changed' | 'old-text'

export type Placed = {
  thread: Thread
  /** The blocks it belongs to. Empty when it stands above the page. */
  rows: string[]
  side: Side
  start: number
  end: number
  top?: TopReason
}

const oldest = (a: Thread, b: Thread) => a.notes[0].id - b.notes[0].id

/** The rows that belong to lines of one side. */
export function rowsAt(rows: Row[], side: Side, start: number, end: number): string[] {
  const list = rows.flatMap((row) => {
    const block = blockOn(row, side)
    return block ? [{ id: row.block.id, start: block.start, end: block.end, hidden: block.hidden }] : []
  })
  return blocksAt(list, start, end).map((b) => b.id)
}

/**
 * The other versions that comments on this file were written on. Without their texts a comment has no place on the page.
 * Per head commit, the path of the file there. `head` is the version on screen, and `path` is the name that a draft has.
 */
export function otherVersions(head: string, file: ChangedFile, path: string, threads: Thread[], drafts: Draft[]) {
  const found = new Map<string, string>()
  for (const { place: p } of threads) if (p && p.head !== head && (p.newPath === file.newPath || p.oldPath === file.oldPath)) found.set(p.head, p.newPath)
  for (const d of drafts) if (d.path === path && d.head && d.head !== head) found.set(d.head, path)
  return found
}

/** Where lines of one version are in the version on screen. A text instead of lines says why they have no place. */
export function linesNow(head: string, source: FileText, at: { side: Side; start: number; end: number; head: string }) {
  let { start, end } = at
  // The old text on screen is the one that the user reviewed. GitLab only has lines for the text of the target branch.
  if (at.side === 'old' && source.reviewed) return 'old-text' as const
  if (at.head !== head) {
    // Written on another version. It only keeps its place when those lines are still the same.
    const changes = at.side === 'new' ? lookup(source.since, at.head) : undefined
    const moved = changes && moveLines(changes, start, end)
    if (!moved) return 'other-version' as const
    ;({ start, end } = moved)
  }
  if (end > (source[at.side]?.split('\n').length ?? 0)) return 'lines-changed' as const
  return { start, end }
}

/** Where lines of one version stand on this page. A text instead of a place says why there is none. */
export function placeAt(rows: Row[], head: string, source: FileText, at: { side: Side; start: number; end: number; head: string }) {
  // A spec is compared with another file. Its own old text is not on the page.
  if (at.side === 'old' && rows.some((r) => r.spec)) return 'old-text' as const
  const now = linesNow(head, source, at)
  if (typeof now === 'string') return now
  const found = rowsAt(rows, at.side, now.start, now.end)
  return found.length ? { rows: found, ...now } : ('lines-changed' as const)
}

type Found = { rows: string[]; start: number; end: number } | TopReason

/**
 * Finds the place of each thread. It never drops one:
 * a thread without a sure place stands above the page, with the reason.
 */
function placeAll(threads: Thread[], source: FileText, find: (at: { side: Side; start: number; end: number; head: string }) => Found, seen: (rows: string[], side: Side) => string): Placed[] {
  return [...threads].sort(oldest).map((thread): Placed => {
    const p = thread.place!
    const marker = p.type === 'file' ? readMarker(thread.notes[0].body) : undefined
    if (p.type === 'file' && !marker) return { thread, rows: [], side: p.side, start: 0, end: 0, top: 'file' }
    const { start, end } = marker ?? p
    const look = (side: Side): Placed => {
      const above = (top: TopReason): Placed => ({ thread, rows: [], side, start, end, top })
      const at = find({ side, start, end, head: p.head })
      if (typeof at === 'string') return above(at)
      if (marker) {
        // Anyone can write a marker. The words of its quote must be there, in the source or as a reader sees them.
        const lines = source[side]!.split('\n').slice(at.start - 1, at.end)
        if (!holdsQuote(lines.join('\n'), marker.quote) && !holdsQuote(seen(at.rows, side), marker.quote)) return above('lines-changed')
      }
      return { thread, side, ...at }
    }
    if (!marker) return look(p.side)
    // A marker does not say which version it is about. Its words are in one of them. A deleted file only has old lines.
    if (source.new === undefined) return look('old')
    const exact = (p: Placed) => !p.top && quoteLine(source[p.side]!.split('\n').slice(p.start - 1, p.end).join('\n')) === quoteLine(marker.quote)
    const now = look('new')
    if (source.old === undefined || exact(now)) return now
    const was = look('old')
    return exact(was) || (now.top && !was.top) ? was : now
  })
}

/** The place of each thread on a page with blocks. */
export const placeThreads = (threads: Thread[], rows: Row[], head: string, source: FileText): Placed[] =>
  placeAll(threads, source, (at) => placeAt(rows, head, source, at), (found, side) => rows.filter((r) => found.includes((r.spec?.home ?? r.block).id)).map((r) => (side === 'old' && r.old ? r.old : r.block).text).join('\n'))

/** The place of each thread in a file that is shown line by line. */
export const placeOnLines = (threads: Thread[], head: string, source: FileText): Placed[] =>
  placeAll(threads, source, (at) => {
    const now = linesNow(head, source, at)
    return typeof now === 'string' ? now : { rows: [], ...now }
  }, () => '')

/** The exact text that leaves this computer. */
export function bodyOf(draft: Draft, asFile: boolean) {
  if (draft.kind !== 'thread') return commentBody(draft.text)
  return asFile ? fileCommentBody(draft.text, draft.path!, draft.start!, draft.end!, draft.quote ?? '') : commentBody(draft.text, draft.quote)
}

const same = (a: string, b: string) => a.replace(/\r\n?/g, '\n').trim() === b.replace(/\r\n?/g, '\n').trim()

/**
 * Is this the place that a comment was sent to? `sent` is the place in the words of GitLab. It is not the place that the user chose:
 * GitLab gives an unchanged line of the old text back as a line of the new text.
 * In another version GitLab can move the lines. Then only the file tells.
 */
function sentTo(sent: object | undefined, now: ThreadPlace) {
  const at = toPlace(sent)
  if (!at || at.type !== now.type || (at.newPath !== now.newPath && at.oldPath !== now.oldPath)) return false
  return !sameRefs(at, now) || (at.side === now.side && at.start === now.start && at.end === now.end)
}

/** Looks for a comment that was sent, when the answer of GitLab never came. The same words elsewhere are another comment. */
export function findArrived(threads: Thread[], draft: Draft & { position?: object; filePosition?: object }, me: Person): Note | undefined {
  const { sent } = draft
  if (!sent) return
  const isPlace = ({ id, place }: Thread) =>
    draft.kind === 'reply' ? id === draft.threadId : draft.kind === 'thread' ? !!place && sentTo(sent.position ?? (place.type === 'file' ? draft.filePosition : draft.position), place) : !place
  for (const thread of threads.filter(isPlace))
    for (const [i, note] of thread.notes.entries())
      if (note.id > sent.afterNote && note.author.id === me.id && same(note.body, sent.body) && i > 0 === (draft.kind === 'reply')) return note
}

export const lastNote = (threads: Thread[]) => threads.reduce((max, t) => t.notes.reduce((m, n) => Math.max(m, n.id), max), 0)

/**
 * While the user reads an old version, GitLab already gives places in the new version.
 * Known threads stay where they are. Answers and states are taken over.
 */
export function keepPlaces(shown: Thread[], latest: Thread[]): Thread[] {
  const before = new Map(shown.map((t) => [t.id, t]))
  return latest.map((t) => {
    const b = before.get(t.id)
    return b ? { ...t, place: b.place, changed: b.changed } : t
  })
}

/** Is this thread on more than one line of the new text? */
export const hasRange = (p: ThreadPlace) => p.side === 'new' && p.start < p.end
