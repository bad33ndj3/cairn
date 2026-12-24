import { keyOf } from './link'
import { stepLevels } from './reading-order'
import type { OverviewItem, Problem } from './types'
import { pauseAfter } from './watch'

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

/** Between two checks of the list by itself. */
export const listEvery = 5 * 60_000

/** Made once: making it for every date took a third of a millisecond, and a list has a date in every row. */
const day = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
/** A short time since then, such as "12 s ago" or "7 h ago". Older than a week gives the date. */
export function ago(iso: string, now = Date.now()): string {
  const then = Date.parse(iso)
  if (Number.isNaN(then)) return ''
  const seconds = Math.max(0, Math.round((now - then) / 1000))
  if (seconds < 60) return `${seconds} s ago`
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min ago`
  if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h ago`
  if (seconds < 7 * 86_400) return `${Math.floor(seconds / 86_400)} d ago`
  return day.format(then)
}

/** The short name of a merge request, as GitLab writes it: `web!30`. */
export const shortRef = (ref: { project: string; iid: number }) => `${ref.project.split('/').pop()}!${ref.iid}`

/** What GitLab says about one merge request on its own: the list of merge requests does not know the pipeline. */
export type Facts = {
  /** The latest pipeline, in the words of GitLab, such as `failed`, `running` or `success`. Empty without a pipeline. */
  pipeline: string
  conflict: boolean
  /** In the words of GitLab, such as `mergeable` or `not_approved`. GitLab names one reason only, so the other fields say more. */
  merge: string
  /** False when GitLab blocks the merge on threads that are not resolved. */
  threadsResolved: boolean
  draft: boolean
}

/** One status per row. The order decides, as in RULES.md: the first that fits. */
export const statuses = ['ready', 'pipeline-failed', 'conflict', 'approval', 'threads', 'running', 'draft'] as const
export type Status = (typeof statuses)[number]

export const statusWords: Record<Status, string> = {
  ready: 'Ready to merge',
  'pipeline-failed': 'Pipeline failed',
  conflict: 'Conflict',
  approval: 'Waiting for approval',
  threads: 'Open threads',
  running: 'Pipeline running',
  draft: 'Draft',
}

const running = new Set(['created', 'waiting_for_resource', 'preparing', 'pending', 'running', 'scheduled'])

/** Undefined: nothing to say, such as a merge request that GitLab is still checking. */
export function statusOf(f: Facts): Status | undefined {
  const fits: Record<Status, boolean> = {
    ready: f.merge === 'mergeable',
    'pipeline-failed': f.pipeline === 'failed',
    conflict: f.conflict || f.merge === 'conflict',
    approval: f.merge === 'not_approved',
    threads: !f.threadsResolved || f.merge === 'discussions_not_resolved',
    running: running.has(f.pipeline) || f.merge === 'ci_still_running',
    draft: f.draft || f.merge === 'draft_status',
  }
  return statuses.find((s) => fits[s])
}

/** The four filters above the list, in a fixed order. Blocked is a failed pipeline or a conflict. */
export const filters = [
  { id: 'ready', name: 'Ready to merge', has: ['ready'] },
  { id: 'blocked', name: 'Blocked', has: ['pipeline-failed', 'conflict'] },
  { id: 'approval', name: 'Waiting for approval', has: ['approval'] },
  { id: 'threads', name: 'Open threads', has: ['threads'] },
] as const satisfies readonly { id: string; name: string; has: readonly Status[] }[]
export type Filter = (typeof filters)[number]['id']

/** How many merge requests each filter would show. A filter with none still counts: zero stays visible. */
export function countFilters(found: (Status | undefined)[]): Record<Filter, number> {
  const counts = Object.fromEntries(filters.map((f) => [f.id, 0])) as Record<Filter, number>
  for (const status of found) for (const f of filters) if (status && (f.has as readonly Status[]).includes(status)) counts[f.id]++
  return counts
}

export const scopes = ['all', 'review', 'mine'] as const
export type Scope = (typeof scopes)[number]
export const scopeNames: Record<Scope, string> = { all: 'All', review: 'To review', mine: 'Mine' }
/** To review: where the user is a reviewer, also when the author has to act. Mine: the user's own. */
export const inScope = (scope: Scope, group: Group) => scope === 'all' || (scope === 'mine') === (group === 'yours')

/** The projects of the list with how many merge requests need the user in each, by name. One project needs no picker. */
export function projectsOf<T extends { ref: { project: string }; group: Group; draft: boolean }>(items: T[], needs: (item: T) => boolean = needsYou): { name: string; need: number }[] {
  const need = new Map<string, number>()
  for (const item of items) need.set(item.ref.project, (need.get(item.ref.project) ?? 0) + (needs(item) ? 1 : 0))
  return [...need].map(([name, n]) => ({ name, need: n })).sort((a, b) => a.name.localeCompare(b.name))
}

/** Your review or your own merge request, and not a draft. "Waiting for the author" does not need you. */
export const needsYou = (item: { group: Group; draft: boolean }) => !item.draft && item.group !== 'author'

/** The heading above the list. */
export const needWords = (n: number) => (n === 0 ? 'No merge request needs you' : n === 1 ? '1 merge request needs you' : `${n} merge requests need you`)

/** The line above the list. GitLab that does not answer, or asks to wait, keeps the last list with its age, such as "3 min ago". */
export function listLine(problem: Problem, age: string | undefined): { text: string; quiet: boolean } {
  const first = problem.kind === 'offline' ? 'GitLab does not answer.' : problem.kind === 'too-many' ? 'GitLab asks cairn to wait.' : undefined
  if (!first) return { text: `The list could not be loaded. ${problem.message}`, quiet: false }
  return { text: `${first} ${age ? `The list is from ${age}. ` : ''}cairn tries again by itself.`, quiet: true }
}

/** After this many failed checks in a row: a wait that grows, and never shorter than GitLab asked. In ms. */
export const retryIn = (fails: number, problem: Pick<Problem, 'wait'>) => Math.max(pauseAfter(fails), (problem.wait ?? 0) * 1000)

/**
 * What the user does next, in the order of the screen: what is nearest to done comes first. A merge request is in the first one that fits.
 * `checking` and `drafts` are not actions: GitLab did not say whose turn it is yet, and a draft is not ready.
 */
export const places = ['continue', 'merge', 'fix', 'read', 'bots', 'wait', 'checking', 'drafts'] as const
export type Place = (typeof places)[number]

/** The name of a group, and one sentence that says what is in it and in which order. */
export const placeWords: Record<Place, { name: string; why: string }> = {
  continue: { name: 'Continue', why: 'You started these. Least left first.' },
  merge: { name: 'Merge', why: 'Yours first, then the oldest.' },
  fix: { name: 'Fix yours', why: 'Your own, blocked. Oldest first.' },
  read: { name: 'Start reading', why: 'New to you. Smallest first.' },
  bots: { name: 'Updates', why: 'Made by a machine. Oldest first.' },
  wait: { name: 'Wait', why: 'Someone else goes first. Oldest first.' },
  checking: { name: 'Checking', why: 'cairn asks GitLab whose turn it is.' },
  drafts: { name: 'Drafts', why: 'Not ready yet.' },
}

/** GitLab does not say in the lists who is a machine. Its own tokens and the known update robots have it in their username. */
export const isBot = (person: { username: string }) => /(^|[-_.])bot($|[-_.\d])|^(dependabot|renovate)/i.test(person.username)

const blocked = new Set<Status>(['pipeline-failed', 'conflict'])
type Known = Pick<OverviewItem, 'group' | 'draft' | 'checking' | 'author' | 'viewed' | 'newCommits'>

/** `status` is null when GitLab has nothing to say, and undefined when it did not answer. `settled`: no more answers come. */
export function placeOf(item: Known, status: Status | null | undefined, settled: boolean): Place {
  if (item.draft) return 'drafts'
  if (item.checking) return 'checking'
  if (item.group === 'author') return 'wait'
  if (item.group === 'yours') {
    if (status === undefined && !settled) return 'checking'
    if (status === 'ready') return 'merge'
    return status && (blocked.has(status) || status === 'threads') ? 'fix' : 'wait'
  }
  if (item.viewed || item.newCommits) return 'continue'
  if (isBot(item.author)) return 'bots'
  if (status === 'ready') return 'merge'
  return status && blocked.has(status) ? 'wait' : 'read'
}

/** The order inside a group. The one that did not change for the longest time wins when the rest is the same. */
const rank = (place: Place, item: OverviewItem) =>
  place === 'continue' ? (item.files ?? 0) - (item.viewed ?? 0)
    : place === 'merge' ? (item.group === 'yours' ? 0 : 1)
      : place === 'read' ? (item.files ?? item.size ?? Infinity)
        : 0

export type Slot = { key: string; place: Place; item: OverviewItem }
export function arrange(items: OverviewItem[], states: Record<string, Status | null>, settled: boolean): Slot[] {
  return items
    .map((item) => ({ key: keyOf(item.ref), place: placeOf(item, states[keyOf(item.ref)], settled), item }))
    .map((slot) => ({ slot, first: places.indexOf(slot.place), then: rank(slot.place, slot.item) }))
    .sort((a, b) => a.first - b.first || (a.then === b.then ? 0 : a.then - b.then) || (a.slot.item.updated < b.slot.item.updated ? -1 : a.slot.item.updated > b.slot.item.updated ? 1 : 0))
    .map(({ slot }) => slot)
}

/** What a new order would change on the screen. A row that only moves inside its group does not count. */
export function changesOf(shown: Slot[], next: Slot[]): { moved: number; added: number } {
  const places = new Map(shown.map((slot) => [slot.key, slot.place]))
  const known = next.filter((slot) => places.has(slot.key))
  return { moved: known.filter((slot) => places.get(slot.key) !== slot.place).length, added: next.length - known.length }
}

/** What there is to read, when it is not the user's own: "2 files left", "3 new commits" or "14 files". */
export function workWords(item: Pick<OverviewItem, 'group' | 'viewed' | 'files' | 'size' | 'newCommits'>): string {
  const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`
  if (item.group === 'yours') return ''
  if (item.newCommits) return count(item.newCommits, 'new commit')
  const files = item.files ?? item.size
  if (files === undefined) return ''
  if (!item.viewed) return count(files, 'file')
  return item.viewed < files ? `${count(files - item.viewed, 'file')} left` : 'All files viewed'
}

/** How long nothing changed, short enough for a column: "41 min", "2 h", "20 d". */
export function age(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.floor((now - Date.parse(iso)) / 60_000))
  if (Number.isNaN(minutes)) return ''
  if (minutes < 60) return `${minutes} min`
  return minutes < 1440 ? `${Math.floor(minutes / 60)} h` : `${Math.floor(minutes / 1440)} d`
}

/** The kind at the start of a title, such as `fix(parcels): `. It is the same on many rows, so it can stand back. */
export const kindOf = (title: string) => /^(?:build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(?:\([^)]*\))?!?: /.exec(title)?.[0] ?? ''
