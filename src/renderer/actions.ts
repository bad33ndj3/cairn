// What cairn can do, in one list. The Keys panel shows its keys, and Search anything offers the actions that a screen can do now.
import { createContext, use, useLayoutEffect, useRef } from 'react'
import type { MrRef, VersionId } from '../shared/types'
import { capital, type Words } from '../shared/words'

export type ActionId =
  | 'next-change' | 'viewed-next' | 'next-thread' | 'comment' | 'pin' | 'pinned' | 'back' | 'old-text' | 'find'
  | 'finish' | 'open-in-gitlab' | 'refresh' | 'conversation' | 'merge-requests' | 'keys'

/** A line of the Keys panel. With `action`, it is also something to choose in Search anything. */
export type KeyLine = { keys: string[]; about: string; action?: { id: ActionId; name: string } }

export const keyLines = ({ thing }: Words): KeyLine[] => [
  { keys: ['j', 'k'], about: 'Next or previous block or line. In code also the arrows.' },
  { keys: ['Shift', 'j', 'k'], about: 'Choose more blocks or lines (also Shift and click)' },
  { keys: ['←', '→'], about: 'Old or new version, side by side' },
  { keys: ['n'], about: 'Next change', action: { id: 'next-change', name: 'Next change' } },
  { keys: ['v'], about: 'This file, or every file with the same edit, is viewed. Go to the next one.', action: { id: 'viewed-next', name: 'Viewed, next' } },
  { keys: ['t'], about: 'Next thread of yours with an answer or changed lines', action: { id: 'next-thread', name: 'Next thread' } },
  { keys: ['c'], about: 'Comment on the block or line, the chosen ones or the selected text', action: { id: 'comment', name: 'Comment' } },
  { keys: ['p'], about: 'Pin this sentence, requirement or scenario above the code. Again: unpin. In code: go to the pinned text.', action: { id: 'pin', name: 'Pin this text above the code' } },
  { keys: ['b'], about: 'Back to the page you came from', action: { id: 'back', name: 'Back' } },
  { keys: ['Tab'], about: 'From a block or line to its comments' },
  { keys: ['o'], about: 'Show or hide all old text of a document', action: { id: 'old-text', name: 'Show or hide old text' } },
  { keys: ['Cmd', 'f'], about: 'Find on this page. Then Enter or Cmd+g for the next match, with Shift for the previous one.', action: { id: 'find', name: 'Find on this page' } },
  { keys: ['Cmd', 'k'], about: `Search anything: an action, a ${thing}, a file or words in all changed files` },
  { keys: ['Cmd', 'Enter'], about: 'Add the comment to your review' },
  { keys: ['Cmd', 'Shift', 'Enter'], about: 'Send this one comment now' },
  { keys: ['Esc'], about: 'Close the field. Your text stays.' },
]

/** Only while the experiment "Tabs" is on. */
export const tabKeyLines: KeyLine[] = [
  { keys: ['Ctrl', 'Tab'], about: 'Next tab. With Shift the previous one.' },
  { keys: ['Cmd', 'w'], about: 'Close this tab. Your texts stay.' },
]

export const treeKeyLines: KeyLine[] = [
  { keys: ['↓', '↑'], about: 'Next or previous row' },
  { keys: ['→'], about: 'Open a folder, or go into it' },
  { keys: ['←'], about: 'Close a folder, or go to the folder above' },
  { keys: ['Home', 'End'], about: 'First or last row' },
  { keys: ['Enter', 'Space'], about: 'Open the file, or open or close the folder' },
]

export const diagramKeyLines: KeyLine[] = [
  { keys: ['→', '←'], about: 'Next or previous part' },
  { keys: ['Home', 'End'], about: 'First or last part' },
  { keys: ['Enter', 'Space'], about: 'Comment on the part' },
]

/** What the buttons do. They have no key. */
const buttons = ({ name, thing }: Words): { id: ActionId; name: string }[] => [
  { id: 'pinned', name: 'Go to the pinned text' },
  { id: 'finish', name: 'Finish review' },
  { id: 'open-in-gitlab', name: `Open in ${name}` },
  { id: 'refresh', name: 'Refresh' },
  { id: 'conversation', name: 'Conversation' },
  { id: 'merge-requests', name: capital(`${thing}s`) },
  { id: 'keys', name: 'Keys' },
]

export type Action = { id: string; name: string; keys: string[] }
/** Every action, in the order of the window. */
const actionList = (service: Words): (Action & { id: ActionId })[] => [...keyLines(service).flatMap((l) => (l.action ? [{ ...l.action, keys: l.keys }] : [])), ...buttons(service).map((b) => ({ ...b, keys: [] }))]

/** The open merge request, for the files and the text in it. */
export type OpenReview = {
  ref: MrRef
  at: VersionId
  files: { path: string; viewed: boolean; deleted: boolean }[]
  /** GitLab does not list every file. */
  incomplete: boolean
  openFile(path: string): void
  /** The user will probably open this file next, so cairn can read it already. */
  aim(path: string | undefined): void
  /** Opens a file at a line, with the Cmd+F bar on these words. */
  openLine(path: string, line: number, deleted: boolean, words: string): void
}

/** A choice of the app itself. `words`: what a user would also type. */
export type Extra = { id: string; name: string; words: string; run(): void }

/** What a screen offers while it is on the screen. */
export type Offer = {
  actions?: Partial<Record<ActionId, (() => void) | false | undefined>>
  review?: OpenReview
  /** Only found by typing, so that an empty field stays calm. */
  extras?(): Extra[]
}

const offers: { current: Offer }[] = []
/** A screen that another one covers offers nothing. */
export const Covered = createContext(false)

/** Offers the things of a screen while it is there. The newest screen goes first. */
export function useOffer(offer: Offer) {
  const covered = use(Covered)
  const own = useRef(offer)
  own.current = covered ? {} : offer
  useLayoutEffect(() => {
    const entry = own
    offers.unshift(entry)
    return () => void offers.splice(offers.indexOf(entry), 1)
  }, [])
}

/** The actions that can be done now, with what they do. */
export function available(service: Words): (Action & { words?: string; run(): void })[] {
  const own = actionList(service).flatMap((a) => {
    const run = offers.map((o) => o.current.actions?.[a.id]).find((r) => typeof r === 'function')
    return run ? [{ ...a, run }] : []
  })
  return [...own, ...offers.flatMap((o) => o.current.extras?.() ?? []).map((e) => ({ ...e, keys: [] }))]
}
export const openReview = () => offers.map((o) => o.current.review).find(Boolean)
