import { createContext, useContext, useSyncExternalStore } from 'react'
import type { ReadingOrder } from '../shared/reading-order'
import { onOtherOldText } from '../shared/refs'
import type { Decision, Draft, Finished, Problem, Result, Snapshot, Thread, VersionId } from '../shared/types'
import type { Pinned } from './Pin'
import type { TextContext } from './render'

export type NewDraft = Pick<Draft, 'kind'> & Partial<Omit<Draft, 'id' | 'text' | 'state' | 'sent'>>

/** A card on a page to go to. */
export type Card = { thread: string; /** This comment in the thread. */ note?: number } | { draft: string }
/** Where to go on a page: a card, or a line of the new text. A line of a deleted file is old text. */
export type Target = Card | { line: number; side?: 'old' }
export const selectorOf = (at: Card) => ('thread' in at ? `[data-thread="${CSS.escape(at.thread)}"]` : `[data-draft="${CSS.escape(at.draft)}"]`)
/** What to bring on the screen: the card, or the one comment in it that a link names. */
export const spotIn = (card: HTMLElement, at?: Target) => (at && 'thread' in at && at.note && card.querySelector<HTMLElement>(`[data-note="${at.note}"]`)) || card
/** The comment that a link names. A resolved thread with it starts open. */
export const NoteContext = createContext<number | undefined>(undefined)
export type Editing = { id: string; inList: boolean }

/** What every part of the review can use. */
export type ReviewActions = {
  snapshot: Snapshot
  /** The files in the order to read them. `reasonsFor(order, path, lines)` gives what a view of a file shows. */
  order: ReadingOrder
  drafts: Draft[]
  /** The answers of the user in a thread that are not sent yet. The same list as long as nothing in it changed. */
  answersIn(thread: string): Draft[]
  /** The words as they are now. They change with every key, so they are not in `drafts`. */
  words(id: string): string
  /** Opens a field to write in. With the same place twice, it goes back to the first field. */
  begin(draft: NewDraft): void
  /** Stores the words. It gives a problem when that does not work. */
  write(id: string, text: string, more?: Partial<Draft>): Promise<Problem | undefined>
  remove(id: string): void
  send(id: string, asFile: boolean): Promise<Problem | undefined>
  /** Makes it a part of the review, or stores the new words of a pending comment. */
  add(id: string, asFile: boolean): Promise<Problem | undefined>
  /** The pending comment that the user changes now. It can stand at its place and in the list, and opens in one of them. */
  editing?: Editing
  edit(editing: Editing): void
  finish(decision: Decision, anyway: boolean): Promise<Result<Finished>>
  resolve(thread: Thread, resolved: boolean): Promise<Problem | undefined>
  /** Is this the field that just opened? Then it takes the focus. Only true once. */
  takesFocus(id: string): boolean
  openPage(path: string | undefined, at?: Card): void
  /** Goes to a line of the new text. The user can go back. */
  goToLine(path: string, line: number): void
  /** Puts it on the clipboard, and says `said` when that worked. It asks GitLab nothing. */
  copy(text: string, said: string): Promise<boolean>
  /** The text that stays above the code. */
  pinned: Pinned
  text: Omit<TextContext, 'definitions'>
}

export const ReviewContext = createContext<ReviewActions>(undefined as never)
export const useReview = () => useContext(ReviewContext)

/** The same actions for a card of a long list. The context itself is new after every change, and that would draw every card again. */
export type LiveReview = { now(): ReviewActions; subscribe(listener: () => void): () => void }
export const LiveContext = createContext<LiveReview>(undefined as never)
export const useLive = () => useContext(LiveContext)
/** Draws again only when this part changed. `pick` gives the same value as long as it did not. */
export function useLivePart<T>(pick: (review: ReviewActions) => T): T {
  const live = useLive()
  return useSyncExternalStore(live.subscribe, () => pick(live.now()))
}

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
/** "10:42" today, "12 Dec 2026 10:42" on another day. */
export function when(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toDateString() === new Date().toDateString() ? clock.format(date) : `${day.format(date)} ${clock.format(date)}`
}
const ofThen = ' of the version it was written on'
/** A thread whose lines are not in this version. */
export const outdatedName = (lines?: string) => `Outdated thread${lines ? `, ${lines}${ofThen}` : ''}`
/** Goes after the number of a line, where the texts are not at hand to find the number of now. */
export const ofVersion = (at: Parameters<typeof onOtherOldText>[0], now: VersionId) => (onOtherOldText(at, now) ? ofThen : '')
/** A comment on the whole file has no lines. */
export const lineName = (start: number, end: number) => (!start ? 'the whole file' : start === end ? `line ${start}` : `lines ${start} to ${end}`)
