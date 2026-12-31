/** The header of a merge request: whose turn it is, a branch name cut in the middle, and the changed lines. Plain functions, without a window. */
import { isOpen } from './threads'
import type { ChangedFile, Person, Thread } from './types'
import { wordsOf, type Words } from './words'

export type Tone = 'attention' | 'success' | 'muted'
export type TurnKind = 'you' | 'author' | 'approved' | 'mine' | 'draft' | 'merged' | 'closed'
export type Turn = { kind: TurnKind; text: string; tone: Tone }

/** What the review knows about the merge request and the user. */
export type TurnFacts = {
  /** In the words of GitLab: `opened`, `merged`, `closed` or `locked`. */
  state: string
  draft: boolean
  /** The user is the author. */
  mine: boolean
  /** The name of the author. */
  author: string
  approved: boolean
  requested: boolean
  /** The user sent a review in this window. */
  sent: boolean
  /** GitLab knows an earlier decision of the user. */
  reviewed: boolean
  /** New since the last review of the user: 0 commits means the author only changed earlier commits. Undefined when nothing is new, or not known yet. */
  news?: { commits: number }
  /** A newer version arrived while the user reads. */
  newer: boolean
  filesLeft: number
  pending: number
  /** Own merge request: open threads where someone else wrote last. Else: threads of the user with an answer or changed lines. */
  threads: number
  /** The Checks card says it is ready to merge. */
  ready?: boolean
}

const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`

/** One sentence that says whose turn it is. The first case that fits wins. */
export function turnOf(f: TurnFacts, service: Words = wordsOf.gitlab): Turn {
  const read = 'You can still read and comment.'
  if (f.state === 'merged') return { kind: 'merged', text: `Merged. ${read}`, tone: 'success' }
  if (f.state !== 'opened') return { kind: 'closed', text: `Closed without merging. ${read}`, tone: 'muted' }
  if (f.mine) {
    if (f.threads) return { kind: 'mine', text: `Your turn: answer ${count(f.threads, 'thread')}`, tone: 'attention' }
    if (f.draft) return { kind: 'mine', text: `Your draft. Mark it as ready in ${service.name} when it is done.`, tone: 'muted' }
    if (f.ready) return { kind: 'mine', text: 'Ready to merge', tone: 'success' }
    return { kind: 'mine', text: `Your ${service.thing}. Waiting for the reviewers.`, tone: 'muted' }
  }
  const you = (text: string): Turn => ({ kind: 'you', text: `Your turn: ${text}`, tone: 'attention' })
  if (f.newer) return you('new commits came while you read')
  if (f.approved) return { kind: 'approved', text: 'You approved this', tone: 'success' }
  if (f.draft) return { kind: 'draft', text: `Draft. ${f.author} is still working on it.`, tone: 'muted' }
  if (f.news) return you(f.news.commits ? `${count(f.news.commits, 'new commit')} since your review` : `${f.author} changed earlier commits since your review`)
  if (f.threads) return you(`${f.threads} of your threads ${f.threads === 1 ? 'has' : 'have'} an answer`)
  const decided = f.requested ? 'You requested changes.' : f.sent ? 'You sent your comments.' : f.reviewed ? 'You reviewed this.' : undefined
  if (decided) return { kind: 'author', text: `${decided} Waiting for ${f.author}.`, tone: 'muted' }
  const pending = f.pending ? count(f.pending, 'pending comment') : ''
  if (f.filesLeft) return you(`${count(f.filesLeft, 'file')} left${pending && `, ${pending}`}`)
  return you(pending ? `send your review, ${pending}` : 'finish your review')
}

/** Open threads on the user's own merge request where someone else wrote last. */
export const unanswered = (threads: Thread[], me: Person) => threads.filter((t) => isOpen(t) && t.notes[t.notes.length - 1].author.id !== me.id).length

/** The design cuts a branch name at 44 characters. */
export const branchLength = 44

/** Keeps the start and the end, which tell branches apart, around one `…`. */
export function cutMiddle(text: string, max = branchLength): string {
  if (text.length <= max) return text
  const head = Math.ceil((max - 1) / 2)
  return `${text.slice(0, head)}…${text.slice(text.length - (max - 1 - head))}`
}

/** The added and removed lines of all diffs. Undefined when GitLab left out a file or a diff: then the numbers would be too low. */
export function lineCounts(files: ChangedFile[], complete: boolean): { added: number; removed: number } | undefined {
  if (!complete || files.some((f) => f.tooLarge)) return
  let added = 0
  let removed = 0
  for (const f of files) {
    let inHunk = false
    for (const line of f.diff.split('\n')) {
      if (line.startsWith('@@')) inHunk = true
      else if (!inHunk) continue
      else if (line.startsWith('+')) added++
      else if (line.startsWith('-')) removed++
    }
  }
  return { added, removed }
}
