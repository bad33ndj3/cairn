import { stepLevels } from './reading-order'

/** The groups of the overview, in the order that decides: a merge request is in the first one that fits. */
export const groups = ['review', 'yours', 'author'] as const
export type Group = (typeof groups)[number]

export const groupNames: Record<Group, string> = {
  review: 'Waiting for your review',
  yours: 'Your merge requests',
  author: 'Waiting for the author',
}

/** What GitLab and the store of cairn know about one merge request, for the user. */
export type Standing = {
  reviewer: boolean
  mine: boolean
  /** The state of the user as a reviewer, in the words of GitLab. */
  state?: string
  head: string
  /** The head of the version that the user reviewed last in cairn. */
  reviewedHead?: string
}

const done = new Set(['reviewed', 'requested_changes'])

/** Undefined: nothing to do for the user. A state that cairn does not know counts as "your review", so nothing disappears. */
export function groupOf(s: Standing): Group | undefined {
  if (s.reviewer) {
    if (s.state === 'approved') return
    if (!s.state || !done.has(s.state)) return 'review'
    if (s.reviewedHead && s.reviewedHead !== s.head) return 'review'
    return 'author'
  }
  if (s.mine) return 'yours'
}

export type Progress = { newCommits?: number; viewed?: number; files?: number; opened: boolean; mergeable?: boolean }

/** What the user can do next, in words. */
export function nextStep(group: Group, p: Progress): string {
  if (group === 'yours') return p.mergeable ? 'Merge' : 'Open'
  if (group === 'author') return 'Open'
  if (p.newCommits) return `Look at ${p.newCommits} new ${p.newCommits === 1 ? 'commit' : 'commits'}`
  if (!p.opened) return 'Start reading'
  if (p.files !== undefined && p.viewed !== undefined && p.viewed < p.files) {
    const left = p.files - p.viewed
    return `Continue, ${left} ${left === 1 ? 'file' : 'files'} left`
  }
  return 'Continue'
}

/** The number of steps with level high in the reading order. Undefined without a reading order: that is not "low". */
export function highSteps(description: string): number | undefined {
  const levels = stepLevels(description)
  return levels?.length ? levels.filter((level) => level === 'high').length : undefined
}

/** Does the merge request fit every word? Title, number, project and author count. */
export function fits(item: { title: string; ref: { project: string; iid: number }; author: { name: string; username: string } }, words: string): boolean {
  const text = `${item.title} !${item.ref.iid} ${item.ref.iid} ${item.ref.project} ${item.author.name} ${item.author.username}`.toLowerCase()
  return words.toLowerCase().split(/\s+/).filter(Boolean).every((word) => text.includes(word))
}
