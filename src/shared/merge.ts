/** Merging: which action the Checks card offers, and the words of the Merge dialog. Plain functions, without a window. */
import { checksOf, verdictOf, type About } from './checks'
import { wordsOf, type Words } from './words'

/** `merge` merges now. `when-ready` asks GitLab to merge when the pipeline passes. */
export type MergeAction = 'merge' | 'when-ready'

/** The one action of the Checks card, or none: GitLab would refuse, or it is not needed. */
export function mergeAction(about: About & { state: string }): MergeAction | undefined {
  const { merge, state } = about
  if (about.draft || state !== 'opened' || merge.canMerge === false || merge.autoMerge) return
  const verdict = verdictOf(about)
  if (verdict.kind === 'ready') return 'merge'
  if (verdict.kind === 'blocked' && verdict.reason === 'running') return 'when-ready'
}

/** "Send failed parcels again. Pipeline passed, no approval needed, no open threads, no conflicts." */
export function mergeSentence(title: string, about: About, { target, openThreads }: { target: string; openThreads: number }, service: Words = wordsOf.gitlab): string {
  const heads = checksOf(about, { target, openThreads, waitsOnYou: false }, service).map((c, i) => (i ? c.head[0].toLowerCase() + c.head.slice(1) : c.head))
  const end = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`)
  return `${end(title.trim())} ${heads.join(', ')}.`
}

/** The words when the head commit changed between the look of the user and the merge. */
export const newerCommit = 'There is a newer commit. Read it first.'
