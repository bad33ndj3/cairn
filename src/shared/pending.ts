import { withoutCommands } from './body'
import { pathOf } from './order'
import { bodyOf, toPlace } from './threads'
import type { ChangedFile, Decision, Draft, Seen, Snapshot, Thread } from './types'
import { wordsOf, type Words } from './words'

/**
 * Pending comments are private drafts in GitLab, with a copy here.
 * These rules say what to do when the two are not the same. They never lose words of the user.
 */

/** A draft as GitLab has it. `placed` is false when GitLab cannot find its line. */
export type RemoteDraft = { id: number; body: string; resolve: boolean; threadId?: string; position?: any; placed: boolean }

/** A draft as it is stored. The screens do not get the fields below. */
export type StoredDraft = Draft & {
  /** The place in the words of GitLab. Made once, for the version the user read. */
  position?: object
  filePosition?: object
  /** The draft in GitLab, with the last words that GitLab had. */
  remote?: { id: number; body: string; resolve: boolean }
  /** These words went to GitLab, and no answer came yet. */
  tried?: string
  /** The words are the whole text in GitLab. cairn adds no quote and no name of a file. */
  whole?: boolean
  /** The user deleted it, and GitLab may not know that yet. */
  gone?: boolean
}

/** The base of the version that the lines belong to. A text that an older cairn stored, or that came from GitLab, only has it in its place. */
export const baseOf = (d: StoredDraft): string | undefined => d.base ?? toPlace(d.position ?? d.filePosition)?.base

/** The exact text that GitLab must have for this pending comment. */
export function bodyFor(d: StoredDraft) {
  if (!d.whole) return bodyOf(d, d.asFile === true)
  return d.text === d.remote?.body ? d.text : withoutCommands(d.text).trim()
}

/** cairn gives GitLab these words when the user opens the merge request or sends the review. So they must be of that user. */
export const goesAlong = (d: StoredDraft) => !d.gone && (d.pending ? d.tried !== undefined || bodyFor(d) !== d.remote?.body : d.kind === 'summary' && !!d.text.trim())
/** The same words, not a part of the review. Nothing sends them before the user clicks Send or Add. */
export function asText(d: StoredDraft): StoredDraft {
  const { pending, remote, tried, refused, whole, ...text } = d
  return { ...text, ...(d.kind === 'summary' && { kind: 'general' }) }
}

/** Takes over words that were typed in GitLab. The quote above them stays apart when it is still there. */
function withBody(d: StoredDraft, body: string): StoredDraft {
  const above = d.whole ? '' : bodyOf({ ...d, text: '' }, d.asFile === true)
  const text = body.slice(above.length)
  if (!d.whole && body.startsWith(above) && bodyOf({ ...d, text }, d.asFile === true) === body) return { ...d, text }
  return { ...d, text: body, whole: true, quote: undefined }
}

const samePlace = (a: any, b: any) =>
  ['position_type', 'new_path', 'old_path', 'head_sha', 'new_line', 'old_line'].every((k) => (a?.[k] ?? null) === (b?.[k] ?? null))

const isSame = (d: StoredDraft, r: RemoteDraft) =>
  r.body === (d.tried ?? bodyFor(d)) && (d.kind === 'reply' ? r.threadId === d.threadId : !r.threadId && (d.kind === 'general' ? !toPlace(r.position)?.newPath : samePlace(d.asFile ? d.filePosition : d.position, r.position)))

/** Only GitLab keeps a pending comment as a private draft of its own, so this is always about GitLab. */
export const placeRefused = `${wordsOf.gitlab.name} cannot place a comment on these lines.`
/** GitLab stores a draft at almost any place. It only says with a missing line code that it can never be sent. */
export const noPlace = (r: RemoteDraft) => !r.placed && toPlace(r.position)?.type === 'text'

/** A draft that the user made in GitLab, or with cairn on another computer. */
function imported(r: RemoteDraft, files: ChangedFile[]): StoredDraft {
  const own = { id: `gitlab-${r.id}`, text: r.body, whole: true, state: 'draft' as const, pending: true }
  if (r.threadId) return { ...own, kind: 'reply', threadId: r.threadId }
  const p = toPlace(r.position)
  if (!p?.newPath) return { ...own, kind: 'general' }
  const file = files.find((f) => f.newPath === p.newPath) ?? files.find((f) => f.oldPath === p.oldPath)
  return { ...own, kind: 'thread', path: file ? pathOf(file) : p.newPath, side: p.side, start: p.start, end: p.end, head: p.head, ...(p.type === 'file' ? { asFile: true, filePosition: r.position } : { position: r.position }) }
}

/**
 * What GitLab has now, next to what is stored here.
 * `put` and `drop` are for the store. `erase` are drafts to delete in GitLab first.
 */
export function reconcile(local: StoredDraft[], remote: RemoteDraft[], files: ChangedFile[]) {
  const put: StoredDraft[] = []
  const drop: string[] = []
  const erase: { id: string; remote: number }[] = []
  const free = new Map(remote.map((r) => [r.id, r]))
  const now = new Map(free)
  for (const d of local) if (d.remote) free.delete(d.remote.id)
  const link = (d: StoredDraft, r: RemoteDraft): StoredDraft => {
    const { tried, ...rest } = d
    const refused = noPlace(r) ? placeRefused : rest.refused === placeRefused ? undefined : rest.refused
    return { ...rest, remote: { id: r.id, body: r.body, resolve: r.resolve }, ...((refused || d.refused) && { refused }) }
  }
  const keep = (before: StoredDraft, after: StoredDraft) => JSON.stringify(before) !== JSON.stringify(after) && put.push(after)
  for (const d of local) {
    if (!d.pending && !d.gone) continue
    let there = d.remote && now.get(d.remote.id)
    if (!d.remote) {
      there = [...free.values()].find((r) => isSame(d, r))
      if (there) {
        free.delete(there.id)
        if (d.gone) erase.push({ id: d.id, remote: there.id })
        else put.push(link(d, there))
      } else if (d.gone) drop.push(d.id)
      continue
    }
    if (d.gone) {
      if (there) erase.push({ id: d.id, remote: there.id })
      else drop.push(d.id)
      continue
    }
    const changed = bodyFor(d) !== d.remote.body
    if (!there) {
      if (changed) put.push({ ...d, remote: undefined })
      else drop.push(d.id)
    } else if (there.body === d.remote.body) keep(d, link(d, there))
    else if (changed) {
      // Two texts, and nobody knows which one the user wants. The list shows both.
      put.push({ ...d, remote: undefined })
      free.set(there.id, there)
    } else put.push(link(withBody(d, there.body), there))
  }
  for (const r of free.values()) put.push(link(imported(r, files), r))
  return { put, drop, erase }
}

/** GitLab opens a resolved thread again for a pending answer, unless the answer also resolves it. */
export function resolves(d: StoredDraft, threads: Thread[]) {
  const thread = d.kind === 'reply' ? threads.find((t) => t.id === d.threadId) : undefined
  return (thread?.resolvable && thread.resolved) || (d.whole === true && d.remote?.resolve === true)
}

/** What GitLab still has to do for a pending comment. */
export function toPush(d: StoredDraft, threads: Thread[]): 'create' | 'update' | 'replace' | undefined {
  if (!d.pending || d.gone || !d.text.trim()) return
  if (!d.remote) return 'create'
  if (d.remote.resolve !== resolves(d, threads)) return 'replace'
  return bodyFor(d) === d.remote.body ? undefined : 'update'
}

/** GitLab has exactly these words, at a place where it can show them. */
export const isReady = (d: StoredDraft) => !!d.remote && !d.refused && bodyFor(d) === d.remote.body

/** Is the list still the one that the user looked at? */
export const sameList = (pending: Draft[], seen: Seen[]) =>
  pending.length === seen.length && pending.every((d) => seen.some((x) => x.id === d.id && x.text === d.text))

/** For each decision: why it cannot be chosen. */
export function choices(s: Snapshot, pending: number, summary: string, service: Words = wordsOf.gitlab): Record<Decision, string | undefined> {
  const { standing } = s
  const comment = pending || summary.trim() ? undefined : 'There is nothing to send: no pending comment and no summary.'
  const no =
    s.state !== 'opened' ? `This ${service.thing} is not open.`
    : !standing ? `${service.name} did not say what you are allowed to do. Click Refresh.`
    : standing.mayApprove ? undefined
    : s.me.id === s.author.id ? 'This project does not let the author approve or request changes.'
    : 'You are not allowed to approve in this project. Request changes needs the same right.'
  return { comment, approve: no ?? (standing!.approved ? 'You already approved this.' : undefined), request: no }
}
