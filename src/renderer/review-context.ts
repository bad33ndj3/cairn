import { createContext, useContext } from 'react'
import type { ReadingOrder } from '../shared/reading-order'
import type { Draft, Problem, Snapshot, Thread } from '../shared/types'
import type { TextContext } from './render'

export type NewDraft = Pick<Draft, 'kind'> & Partial<Omit<Draft, 'id' | 'text' | 'state' | 'sent'>>

/** What every part of the review can use. */
export type ReviewActions = {
  snapshot: Snapshot
  /** The files in the order to read them. `reasonsFor(order, path, lines)` gives what a view of a file shows. */
  order: ReadingOrder
  drafts: Draft[]
  /** The words as they are now. They change with every key, so they are not in `drafts`. */
  words(id: string): string
  /** Opens a field to write in. With the same place twice, it goes back to the first field. */
  begin(draft: NewDraft): void
  /** Stores the words. It gives a problem when that does not work. */
  write(id: string, text: string, more?: Partial<Draft>): Promise<Problem | undefined>
  remove(id: string): void
  send(id: string, asFile: boolean): Promise<Problem | undefined>
  resolve(thread: Thread, resolved: boolean): Promise<Problem | undefined>
  /** Is this the field that just opened? Then it takes the focus. Only true once. */
  takesFocus(id: string): boolean
  openPage(path: string | undefined, thread?: string): void
  text: Omit<TextContext, 'definitions'>
}

export const ReviewContext = createContext<ReviewActions>(undefined as never)
export const useReview = () => useContext(ReviewContext)

const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const clock = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' })
/** "10:42" today, "12 Dec 2026 10:42" on another day. */
export function when(iso: string) {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toDateString() === new Date().toDateString() ? clock.format(date) : `${day.format(date)} ${clock.format(date)}`
}
export const lineName = (start: number, end: number) => (start === end ? `line ${start}` : `lines ${start} to ${end}`)
