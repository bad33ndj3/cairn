import { stepsOf } from './reading-order'
import type { Problem } from './types'
import { pauseAfter } from './watch'
import { wordsOf, type Words } from './words'

/** The groups of the overview, in the order that decides: a merge request is in the first one that fits. */
export const groups = ['review', 'yours', 'author'] as const
export type Group = (typeof groups)[number]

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

/**
 * What the list says about the reading order in a description: how many steps have level high, and the commit that it was written for.
 * Without `high` there is no order. That is not "low".
 */
export function orderOf(description: string): { high?: number; orderHead?: string } {
  const { levels, head } = stepsOf(description) ?? {}
  return levels?.length ? { high: levels.filter((level) => level === 'high').length, ...(head && { orderHead: head }) } : {}
}

/** Does the merge request fit every word? Title, number, project and author count. */
export function fits(item: { title: string; ref: { project: string; iid: number }; author: { name: string; username: string } }, words: string, service: Words = wordsOf.gitlab): boolean {
  const text = `${item.title} ${service.sign}${item.ref.iid} ${item.ref.iid} ${item.ref.project} ${item.author.name} ${item.author.username}`.toLowerCase()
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
export const shortRef = (ref: { project: string; iid: number }, service: Words = wordsOf.gitlab) => `${ref.project.split('/').pop()}${service.sign}${ref.iid}`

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
export function projectsOf(items: { ref: { project: string }; group: Group; draft: boolean }[]): { name: string; need: number }[] {
  const need = new Map<string, number>()
  for (const item of items) need.set(item.ref.project, (need.get(item.ref.project) ?? 0) + (needsYou(item) ? 1 : 0))
  return [...need].map(([name, n]) => ({ name, need: n })).sort((a, b) => a.name.localeCompare(b.name))
}

/** Your review or your own merge request, and not a draft. "Waiting for the author" does not need you. */
export const needsYou = (item: { group: Group; draft: boolean }) => !item.draft && item.group !== 'author'

/** The parts of the list, from top to bottom. A merge request is in one of them, by its status and by whose turn it is. */
export const sections = ['ready', 'yours', 'review', 'others', 'bots', 'drafts'] as const
export type Section = (typeof sections)[number]
export const sectionNames: Record<Section, string> = {
  ready: 'Ready to merge',
  yours: 'Yours to fix',
  review: 'Waiting for your review',
  others: 'Waiting for others',
  bots: 'Updates from bots',
  drafts: 'Drafts',
}

/** GitLab has no word for it in these lists, so the name says it: `renovate-bot`, `dependabot[bot]`, `project_12_bot_a1b2`. */
export const isBot = (person: { username: string }) => /(^|[^a-z])bot($|[^a-z])|^(renovate|dependabot)/i.test(person.username)

type Placed = { group: Group; draft: boolean; updated: string; author: { username: string }; next: string; viewed?: number; files?: number }

/** `status` is undefined while cairn asks for it, and null when GitLab has nothing to say. */
export function sectionOf(item: Placed, status: Status | null | undefined): Section {
  if (item.draft) return 'drafts'
  if (status === 'ready') return 'ready'
  // Null: GitLab blocks the merge for a reason that cairn has no word for. Better one look too many.
  if (item.group === 'yours') return stuck(status) || status === 'threads' || status === null ? 'yours' : 'others'
  if (item.group === 'author') return 'others'
  return isBot(item.author) ? 'bots' : 'review'
}
const stuck = (status: Status | null | undefined) => status === 'pipeline-failed' || status === 'conflict'

/**
 * Lower stands higher. A review that the user began comes first, the one with the fewest files left on top.
 * A failed pipeline or a conflict comes after all that are fine: it still waits for the review, but it is not the best one to start with.
 */
function weight(item: Placed, section: Section, status: Status | null | undefined): number {
  if (section === 'yours') return status ? statuses.indexOf(status) : statuses.length
  if (section !== 'review' && section !== 'bots') return 0
  const unread = 1_000_000
  const left = item.next.startsWith('Look at') ? -1 : item.next.startsWith('Continue') ? (item.files ?? 0) - (item.viewed ?? 0) : unread
  return left + (stuck(status) ? 10 * unread : 0)
}

/** Every merge request with its section, as they stand on the screen. In a section, what waits longest comes first. */
export function arrange<T extends Placed>(items: T[], statusOf: (item: T) => Status | null | undefined): { item: T; section: Section }[] {
  return items
    .map((item) => {
      const status = statusOf(item)
      const section = sectionOf(item, status)
      return { item, section, at: sections.indexOf(section), weight: weight(item, section, status) }
    })
    .sort((a, b) => a.at - b.at || a.weight - b.weight || (a.item.updated < b.item.updated ? -1 : a.item.updated > b.item.updated ? 1 : 0))
    .map(({ item, section }) => ({ item, section }))
}

/** How long ago, for a column that the eye compares: also after a week in days, not as a date. */
export function waited(iso: string, now = Date.now()): { text: string; long: boolean } {
  const days = Math.floor((now - Date.parse(iso)) / 86_400_000)
  return { text: days >= 7 && days < 100 ? `${days} d ago` : ago(iso, now), long: days >= 7 }
}

/** The heading above the list. */
export const needWordsOf = ({ thing }: Words) => (n: number) => (n === 0 ? `No ${thing} needs you` : n === 1 ? `1 ${thing} needs you` : `${n} ${thing}s need you`)
export const needWords = needWordsOf(wordsOf.gitlab)

/** The line above the list. GitLab that does not answer, or asks to wait, keeps the last list with its age, such as "3 min ago". */
export function listLine(problem: Problem, age: string | undefined, { name }: Words = wordsOf.gitlab): { text: string; quiet: boolean } {
  const first = problem.kind === 'offline' ? `${name} does not answer.` : problem.kind === 'too-many' ? `${name} asks cairn to wait.` : undefined
  if (!first) return { text: `The list could not be loaded. ${problem.message}`, quiet: false }
  return { text: `${first} ${age ? `The list is from ${age}. ` : ''}cairn tries again by itself.`, quiet: true }
}

/** After this many failed checks in a row: a wait that grows, and never shorter than GitLab asked. In ms. */
export const retryIn = (fails: number, problem: Pick<Problem, 'wait'>) => Math.max(pauseAfter(fails), (problem.wait ?? 0) * 1000)
