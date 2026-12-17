import { blocksAt } from './blocks'
import { commentBody, fileCommentBody, holdsQuote, readMarker } from './body'
import type { Row } from './compare'
import { pathOf } from './order'
import type { ChangedFile, Draft, Note, Person, Side, Thread, ThreadPlace } from './types'

const number = (value: unknown) => (typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : 0)
const text = (value: unknown) => (typeof value === 'string' ? value : '')

export const toPerson = (a: any): Person => ({ id: number(a?.id), name: text(a?.name) || text(a?.username) || 'Unknown', username: text(a?.username) })

function toPlace(p: any): ThreadPlace | undefined {
  if (!p || typeof p !== 'object') return
  const at = { oldPath: text(p.old_path) || text(p.new_path), newPath: text(p.new_path) || text(p.old_path), head: text(p.head_sha) }
  const side: Side = number(p.new_line) ? 'new' : 'old'
  const end = number(side === 'new' ? p.new_line : p.old_line)
  if (p.position_type !== 'text' || !end) return { type: 'file', ...at, side: 'new', start: 0, end: 0 }
  const from = p.line_range?.start
  const start = number(side === 'new' ? from?.new_line : from?.old_line) || end
  return { type: 'text', ...at, side, start: Math.min(start, end), end }
}

/** Reads a discussion of GitLab. Undefined when it only tells what happened, such as "added 1 commit". */
export function toThread(d: any): Thread | undefined {
  const notes: Note[] = (Array.isArray(d?.notes) ? d.notes : [])
    .filter((n: any) => !n.system)
    .map((n: any) => ({ id: number(n.id), author: toPerson(n.author), body: text(n.body), created: text(n.created_at) }))
  if (!notes.length) return
  const first = d.notes.find((n: any) => !n.system)
  const resolvable = d.notes.some((n: any) => n.resolvable)
  const place = toPlace(first.position)
  return {
    id: text(d.id),
    resolvable,
    resolved: resolvable && d.notes.every((n: any) => !n.resolvable || n.resolved),
    resolvedBy: text(d.notes.find((n: any) => n.resolved_by)?.resolved_by?.name) || undefined,
    notes,
    ...(place && { place }),
  }
}

export const isOpen = (thread: Thread) => thread.resolvable && !thread.resolved

/** Gives every thread exactly one home: the conversation, or one file. */
export function threadsByFile(threads: Thread[], files: ChangedFile[]) {
  const general: Thread[] = []
  /** On a file that is no longer in the merge request. */
  const elsewhere: Thread[] = []
  const byFile = new Map<string, Thread[]>()
  for (const thread of threads) {
    const p = thread.place
    if (!p) {
      general.push(thread)
      continue
    }
    const file = files.find((f) => f.newPath === p.newPath) ?? files.find((f) => f.oldPath === p.oldPath)
    if (!file) {
      elsewhere.push(thread)
      continue
    }
    const path = pathOf(file)
    byFile.set(path, [...(byFile.get(path) ?? []), thread])
  }
  return { general, elsewhere, byFile }
}

/** Why a thread stands above the page, and not beside its text. */
export type TopReason = 'file' | 'other-version' | 'lines-changed'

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
    const block = side === 'new' ? (row.change === 'removed' ? undefined : row.block) : row.change === 'removed' ? row.block : row.old
    return block ? [{ id: row.block.id, start: block.start, end: block.end, hidden: block.hidden }] : []
  })
  return blocksAt(list, start, end).map((b) => b.id)
}

/**
 * Finds the blocks of each thread. It never drops one:
 * a thread without a sure place stands above the page, with the reason.
 */
export function placeThreads(threads: Thread[], rows: Row[], head: string, source: { old?: string; new?: string }): Placed[] {
  const lines = { old: source.old?.split('\n') ?? [], new: source.new?.split('\n') ?? [] }
  return [...threads].sort(oldest).map((thread): Placed => {
    const p = thread.place!
    const above = (top: TopReason, at = p): Placed => ({ thread, rows: [], side: at.side, start: at.start, end: at.end, top })
    if (p.type === 'file') {
      const marker = readMarker(thread.notes[0].body)
      if (!marker) return above('file')
      const at = { ...p, start: marker.start, end: marker.end }
      // The same words must still be there. A new commit can move the lines, and anyone can write a marker.
      const side = (['new', 'old'] as const).find(
        (s) => marker.end <= lines[s].length && holdsQuote(lines[s].slice(marker.start - 1, marker.end).join('\n'), marker.quote),
      )
      const found = side ? rowsAt(rows, side, marker.start, marker.end) : []
      return found.length ? { thread, rows: found, side: side!, start: marker.start, end: marker.end } : above('lines-changed', at)
    }
    if (p.head !== head) return above('other-version')
    const found = p.end <= lines[p.side].length ? rowsAt(rows, p.side, p.start, p.end) : []
    return found.length ? { thread, rows: found, side: p.side, start: p.start, end: p.end } : above('lines-changed')
  })
}

/** The exact text that leaves this computer. */
export function bodyOf(draft: Draft, asFile: boolean) {
  if (draft.kind !== 'thread') return commentBody(draft.text)
  return asFile ? fileCommentBody(draft.text, draft.path!, draft.start!, draft.end!, draft.quote ?? '') : commentBody(draft.text, draft.quote)
}

const same = (a: string, b: string) => a.replace(/\r\n?/g, '\n').trim() === b.replace(/\r\n?/g, '\n').trim()

/** Looks for a comment that was sent, when the answer of GitLab never came. */
export function findArrived(threads: Thread[], draft: Draft, me: Person): Note | undefined {
  const { sent } = draft
  if (!sent) return
  for (const thread of threads)
    for (const [i, note] of thread.notes.entries()) {
      if (note.id <= sent.afterNote || note.author.id !== me.id || !same(note.body, sent.body)) continue
      if (draft.kind === 'reply' ? i > 0 : i === 0 && !!thread.place === (draft.kind === 'thread')) return note
    }
}

export const lastNote = (threads: Thread[]) => threads.reduce((max, t) => t.notes.reduce((m, n) => Math.max(m, n.id), max), 0)

/**
 * While the user reads an old version, GitLab already gives places in the new version.
 * Known threads stay where they are. Answers and states are taken over.
 */
export function keepPlaces(shown: Thread[], latest: Thread[]): Thread[] {
  const places = new Map(shown.map((t) => [t.id, t.place]))
  return latest.map((t) => (places.has(t.id) ? { ...t, place: places.get(t.id) } : t))
}
